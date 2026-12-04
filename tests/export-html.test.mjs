import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const load = createTypeScriptLoader({ invoke: async () => undefined, setTimeout, clearTimeout, window: new EventTarget() });
const { buildExportHtml, stripDuplicateTitle } = load(fileURLToPath(new URL('../src/services/export-html.ts', import.meta.url)));

test('exports keep content and code fonts independent', () => {
  const html = buildExportHtml({
    title: 'Note', body: '<pre><code>x</code></pre>',
    assets: { css: ['code { font-family: var(--code-text-font); }'], scripts: [] },
    themeCss: ':root { --bg-color: #fff; }', fontFamily: 'Georgia', codeFontFamily: 'Courier New', fontSize: 16,
  });
  assert.match(html, /--text-font:\s*"Georgia"/);
  assert.match(html, /--code-text-font:\s*"Courier New"/);
});

test('strips only the title that duplicates the document name', () => {
  assert.equal(stripDuplicateTitle('<h1>Note</h1><p>x</p>', 'Note'), '<p>x</p>');
  assert.equal(stripDuplicateTitle('<h1>Intro</h1><p>x</p>', 'Note'), '<h1>Intro</h1><p>x</p>');
});

test('builds a self-contained document with one title and no CDN base', () => {
  const html = buildExportHtml({
    title: 'Note', body: '<h1>Note</h1><p>Hello</p>',
    assets: { css: ['body { color: red; }'], scripts: ['window.__export = 1;'] },
    themeCss: ':root { --bg-color: #fff; }', fontFamily: 'TsangerJinKai02', fontSize: 16,
  });
  assert.equal((html.match(/<h1/g) || []).length, 1);
  assert.match(html, /id="write"/);
  assert.doesNotMatch(html, /cdn\.miaoyan\.app/);
  assert.match(html, /--bg-color: #fff/);
});
