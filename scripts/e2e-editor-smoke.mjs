#!/usr/bin/env node
/**
 * Real-app editor smoke test. Requires `npm run tauri dev` with
 * WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=9223.
 * It only uses the disposable __QA_TOC__.md note and never saves settings.
 */
const endpoint = process.env.MIAOYAN_CDP || 'http://127.0.0.1:9223';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

const targets = await (await fetch(`${endpoint}/json/list`)).json();
const page = targets.find(t => t.type === 'page' && t.url.includes('1420')) || targets.find(t => t.type === 'page');
if (!page) throw new Error(`MiaoYan dev page not found at ${endpoint}`);

const ws = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
let id = 0;
const pending = new Map();
const contexts = [];
const failures = [];
ws.onmessage = event => {
  const message = JSON.parse(event.data);
  if (message.id && pending.has(message.id)) { pending.get(message.id)(message); pending.delete(message.id); }
  if (message.method === 'Runtime.executionContextCreated') contexts.push(message.params.context);
};
const send = (method, params = {}) => new Promise(resolve => {
  const requestId = ++id;
  pending.set(requestId, resolve);
  ws.send(JSON.stringify({ id: requestId, method, params }));
});
const evaluate = async expression => {
  const result = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  if (result.result?.exceptionDetails) throw new Error(result.result.exceptionDetails.exception?.description || 'evaluate failed');
  return result.result?.result?.value;
};
const check = (name, condition, detail = '') => {
  if (condition) console.log(`PASS ${name}`);
  else { failures.push(`${name}${detail ? `: ${detail}` : ''}`); console.log(`FAIL ${name}${detail ? `: ${detail}` : ''}`); }
};
const clickTitle = title => evaluate(`(() => { const b=[...document.querySelectorAll('button')].find(b => (b.title||'').includes(${JSON.stringify(title)})); b?.click(); return !!b; })()`);

await send('Page.enable');
await send('Runtime.enable');
await pause(500);

check('app-titlebar', await evaluate("!!document.querySelector('.app-titlebar')"));
check('sidebar', await evaluate("!!document.querySelector('.app-sidebar')"));
check('caption-divider', await evaluate("!!document.querySelector('.window-caption-divider')"));

// Open disposable QA note (created by the test plan; skip gracefully if absent).
const openedNote = await evaluate(`(() => {
  const s=[...document.querySelectorAll('span.truncate')].find(x => x.textContent.trim()==='__QA_TOC__.md');
  s?.parentElement?.click(); return !!s;
})()`);
if (!openedNote) {
  failures.push('QA note __QA_TOC__.md missing; create it from docs/testing/EDITOR_USAGE_TEST_PLAN.md');
} else {
  await pause(900);
  const tabCount = await evaluate("document.querySelectorAll('.app-tabstrip [class*=group]').length");
  check('tab-open', tabCount >= 1, `tabs=${tabCount}`);

  // Preview + TOC
  await clickTitle('预览'); await pause(700);
  await clickTitle('目录'); await pause(400);
  check('toc-panel', await evaluate("document.body.innerText.includes('TOC QA') || document.body.innerText.includes('Section 1')"));
  const tocHeading = await evaluate("[...document.querySelectorAll('button')].some(b => b.textContent.trim()==='Section 35')");
  check('toc-heading-list', tocHeading);
  if (tocHeading) {
    await evaluate("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Section 35')?.click()");
    await pause(1400);
    const frame = (await send('Page.getFrameTree')).result.frameTree.childFrames?.find(f => f.frame.url.includes('/preview-app.html'))?.frame;
    const ctx = contexts.find(c => c.auxData?.frameId === frame?.id && c.auxData?.isDefault)?.id;
    const scroll = ctx ? await evaluate(`({ y: Math.round(scrollY) })`, ctx) : { y: 0 };
    // evaluate() above does not take a context; use Runtime.evaluate directly for the frame.
    const frameResult = ctx ? await send('Runtime.evaluate', { expression: 'Math.round(scrollY)', contextId: ctx, returnByValue: true }) : null;
    check('toc-scrolls-preview', (frameResult?.result?.result?.value ?? scroll.y) > 100, JSON.stringify(frameResult?.result?.result?.value ?? scroll));
    const activeToc = await evaluate(`document.querySelector('button[aria-current="location"]')?.textContent.trim() || null`);
    check('toc-active-item', activeToc === 'Section 35', String(activeToc));
    const annotationRight = await evaluate(`(() => { const b=document.querySelector('button[title="开启批注模式"]'); return b?.style.right || null; })()`);
    check('annotation-clears-toc', annotationRight === '248px' || annotationRight === null, String(annotationRight));
  }
  // TOC Esc
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await pause(300);
  check('toc-escape-closes', await evaluate("![...document.querySelectorAll('button')].some(b => b.textContent.trim()==='Section 40')"));

  // Settings opens and Esc closes with focus restore.
  await clickTitle('设置'); await pause(500);
  const dialogOpen = await evaluate("!!document.querySelector('[role=dialog]')");
  check('settings-opens', dialogOpen);
  if (dialogOpen) {
    await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await pause(300);
    check('settings-escape-closes', await evaluate("!document.querySelector('[role=dialog]')"));
  }

  // Export menu lists PDF/HTML/Markdown without opening a save dialog.
  await clickTitle('导出'); await pause(300);
  const exportItems = await evaluate("[...document.querySelectorAll('button')].map(b=>b.textContent.trim()).filter(t=>['PDF','HTML','Markdown'].includes(t))");
  check('export-menu', exportItems.length >= 3, JSON.stringify(exportItems));
  await evaluate("document.querySelector('.fixed.inset-0.z-40')?.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}))"); await pause(200);

  // Trash opens and closes.
  const trashButton = await evaluate("!![...document.querySelectorAll('.app-sidebar button')].find(b => (b.title||'').includes('回收站') || (b.title||'').includes('Trash'))");
  check('trash-button', trashButton);
  if (trashButton) {
    await evaluate("[...document.querySelectorAll('.app-sidebar button')].find(b => (b.title||'').includes('回收站') || (b.title||'').includes('Trash'))?.click()"); await pause(350);
    check('trash-dialog', await evaluate("document.body.innerText.includes('回收站') || document.body.innerText.includes('Trash')"));
    await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await pause(250);
  }

  // Presentation uses local assets; Esc exits.
  await clickTitle('演示'); await pause(900);
  check('presentation-iframe', await evaluate("!!document.querySelector('iframe[title=presentation]')"));
  await evaluate("window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))"); await pause(350);
  check('presentation-closes', await evaluate("!document.querySelector('iframe[title=presentation]')"));

  // Close only the disposable tab.
  await send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, modifiers: 2 });
  await send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'w', code: 'KeyW', windowsVirtualKeyCode: 87, modifiers: 2 });
  await pause(300);
}

console.log(JSON.stringify({ passed: failures.length === 0, failures }, null, 2));
ws.close();
process.exitCode = failures.length ? 1 : 0;