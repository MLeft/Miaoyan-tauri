import React from 'react';
import { createRoot } from 'react-dom/client';
import { UnifiedTree } from '../src/components/sidebar/UnifiedTree';
import { useNotesStore } from '../src/stores/notes-store';
import { useSettingsStore } from '../src/stores/settings-store';

const rootPath = 'C:/new-subfolder-fixture';
const until = async (predicate, message) => {
  const deadline = performance.now() + 5000;
  while (performance.now() < deadline) {
    if (predicate()) return;
    await new Promise(requestAnimationFrame);
  }
  throw new Error(message);
};
const toWindows = path => path.replace(/\//g, '\\');

export async function openNewSubfolderFixture(withCounts = false) {
  const native = window.__TAURI_INTERNALS__, events = window.__TAURI_EVENT_PLUGIN_INTERNALS__;
  const settings = useSettingsStore.getState(), notes = useNotesStore.getState();
  const calls = [], callbacks = new Map(), listeners = new Map();
  let id = 0;
  const emit = (event, payload) => {
    for (const [listenerId, listener] of listeners) if (listener.event === event) listener.callback({ event, id: listenerId, payload });
  };
  const child = { name: 'Child', path: `${rootPath}/Parent/Child`, children: [], is_root: false };
  const parent = { name: 'Parent', path: `${rootPath}/Parent`, children: [child], is_root: false };
  const extraRoot = { name: 'DownloadsRoot', path: 'C:/downloads-fixture', children: [], is_root: false };
  const notePath = (folder, title) => withCounts ? `${toWindows(folder)}\\${title}` : `${folder}/${title}`;
  const countNotes = withCounts
    ? [
        ...Array.from({ length: 265 }, (_, index) => ({ id: `parent-${index}`, title: `Parent ${index}.md`, path: notePath(parent.path, `Parent ${index}.md`), folder: parent.path, created_at: '', modified_at: '', pinned: false, size: 1, is_encrypted: false })),
        ...Array.from({ length: 2 }, (_, index) => ({ id: `child-${index}`, title: `Child ${index}.md`, path: notePath(child.path, `Child ${index}.md`), folder: child.path, created_at: '', modified_at: '', pinned: false, size: 1, is_encrypted: false })),
        ...Array.from({ length: 2036 }, (_, index) => ({ id: `extra-${index}`, title: `Extra ${index}.md`, path: notePath(extraRoot.path, `Extra ${index}.md`), folder: extraRoot.path, created_at: '', modified_at: '', pinned: false, size: 1, is_encrypted: false })),
      ]
    : [];
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback(callback) { callbacks.set(++id, callback); return id; },
    unregisterCallback(callbackId) { callbacks.delete(callbackId); },
    async invoke(command, args = {}) {
      calls.push({ command, args });
      if (command === 'plugin:event|listen') {
        const listener = ++id;
        listeners.set(listener, { event: args.event, callback: callbacks.get(args.handler) });
        return listener;
      }
      if (command === 'plugin:event|unlisten') { listeners.delete(args.eventId); return; }
      if (command === 'start_scan_session') return 'browser-scan-session';
      if (['invalidate_scan', 'release_scan_lane', 'start_watching', 'write_log', 'write_logs'].includes(command)) return;
      if (command === 'get_all_notes') return countNotes;
      if (command === 'get_projects') return [parent, extraRoot];
      if (command === 'create_folder') return `\\\\?\\${toWindows(args.parentPath)}\\${args.name}`;
      if (command === 'read_directory_snapshot') {
        const path = args.path;
        return { project: { name: path.split(/[\\/]/).pop(), path, children: [], is_root: false }, notes: [] };
      }
      if (command === 'get_notes_metadata') return [];
      if (command === 'detect_cloud_sync') return { status: 'Unavailable', icloud_path: null };
      if (command === 'get_sync_status') return 'unavailable';
      throw new Error(`Unexpected subfolder command: ${command}`);
    },
  };
  useSettingsStore.setState({ config: { ...settings.config, storage_path: rootPath, extra_folders: ['C:/downloads-fixture'], debug_log: false, language: 'en' }, loaded: true, loadError: null, draftConfig: null, saveError: null, saveStatus: 'idle' });
  useNotesStore.setState({ projects: [parent, extraRoot], notes: countNotes, activeFolder: null, expandedFolders: [parent.path, child.path], allNotesExpanded: true, searchQuery: '', searchResults: [] });
  const mount = document.createElement('div');
  mount.style.cssText = `position:fixed;left:0;top:0;width:350px;height:${withCounts ? 12000 : 650}px`;
  document.body.append(mount);
  const root = createRoot(mount);
  window.__newSubfolder = {
    mount, calls,
    emitStructureCreate: path => emit('fs-structure', { kind: 'dir-create', path, from: null, to: null }),
    cleanup: async () => {
      root.unmount(); mount.remove(); await new Promise(requestAnimationFrame);
      useSettingsStore.setState(settings); useNotesStore.setState(notes);
      window.__TAURI_INTERNALS__ = native; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = events;
      delete window.__newSubfolder;
    },
  };
  root.render(React.createElement(UnifiedTree));
  await until(() => mount.textContent.includes('Child'), 'Subfolder fixture did not render');
}

export async function openFolderCountFixture() {
  await openNewSubfolderFixture(true);
}

export async function verifyFolderCountAlignment() {
  const f = window.__newSubfolder;
  const findRow = name => [...f.mount.querySelectorAll('div.cursor-pointer')]
    .find(element => element.style.height === '30px' && element.innerText.trim().startsWith(name));
  await until(() => ['All Notes', 'Parent', 'Child', 'DownloadsRoot'].every(name => {
    const row = findRow(name);
    return row && /\d+/.test(row.innerText);
  }), 'Folder count rows did not render');
  const rows = ['All Notes', 'Parent', 'Child', 'DownloadsRoot'].map(name => {
    const row = findRow(name);
    const count = [...row.querySelectorAll('span')].find(element => /^\d+$/.test(element.textContent.trim()));
    if (!count) throw new Error(`Folder count missing: ${name}`);
    return { name, text: count.textContent.trim(), rect: count.getBoundingClientRect() };
  });
  if (rows.map(row => row.text).join(',') !== '2303,267,2,2036') throw new Error(`Unexpected recursive folder counts: ${JSON.stringify(rows)}`);
  const rights = rows.map(row => row.rect.right);
  const widths = rows.map(row => row.rect.width);
  if (Math.max(...rights) - Math.min(...rights) > 0.5) throw new Error(`Folder counts are not right-aligned across normal and extra roots: ${JSON.stringify(rows.map(row => ({ name: row.name, right: row.rect.right, width: row.rect.width })))}`);
  if (Math.max(...widths) - Math.min(...widths) > 0.5) throw new Error(`Folder count column width is not stable: ${JSON.stringify(rows.map(row => ({ name: row.name, width: row.rect.width })))}`);
  return { passed: true, counts: rows.map(row => row.text), rightAligned: true, stableCountColumn: true };
}

export async function verifyFolderTreeSorting() {
  const f = window.__newSubfolder;
  const projects = [
    { name: 'Zulu', path: `${rootPath}/Zulu`, modified_at: '2026-03-01T00:00:00Z', children: [], is_root: false },
    { name: 'Alpha', path: `${rootPath}/Alpha`, modified_at: '2026-01-01T00:00:00Z', children: [], is_root: false },
    { name: 'Mike', path: `${rootPath}/Mike`, modified_at: '2026-02-01T00:00:00Z', children: [], is_root: false },
  ];
  useNotesStore.setState({ projects, expandedFolders: projects.map(project => project.path), allNotesExpanded: true });
  const names = ['Zulu', 'Alpha', 'Mike'];
  const order = () => [...f.mount.querySelectorAll('div.cursor-pointer')]
    .filter(element => element.style.height === '30px')
    .map(element => ({ name: element.innerText.trim().split('\n')[0], top: element.getBoundingClientRect().top }))
    .filter(row => names.includes(row.name))
    .sort((left, right) => left.top - right.top)
    .map(row => row.name);
  const settings = useSettingsStore.getState();
  useSettingsStore.setState({ config: { ...settings.config, folder_sort: 'name' } });
  await until(() => order().join(',') === 'Alpha,Mike,Zulu', `Folder name sorting failed: ${JSON.stringify(order())}`);
  useSettingsStore.setState({ config: { ...settings.config, folder_sort: 'modified' } });
  await until(() => order().join(',') === 'Zulu,Mike,Alpha', `Folder time sorting failed: ${JSON.stringify(order())}`);
  return { passed: true, nameOrder: 'Alpha,Mike,Zulu', modifiedOrder: 'Zulu,Mike,Alpha' };
}

const nestedUnderChild = () => {
  const projects = useNotesStore.getState().projects;
  if (projects.some(project => project.name === 'New Folder' && project.path !== `${rootPath}/Parent/Child/New Folder`)) return false;
  const parent = projects.find(project => project.name === 'Parent');
  const child = parent?.children.find(project => project.name === 'Child');
  return !!child?.children.some(project => project.name === 'New Folder');
};

export async function createSubfolderUnderChild() {
  const f = window.__newSubfolder;
  const row = [...f.mount.querySelectorAll('div')].find(element => element.textContent.trim().startsWith('Child') && element.className.includes('group'));
  if (!row) throw new Error('Nested folder row missing');
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 160 }));
  await until(() => document.body.innerText.includes('New Subfolder'), 'Folder context menu did not open');
  if (useNotesStore.getState().lastFolder !== `${rootPath}/Parent/Child`) throw new Error('Folder interaction did not record the shortcut target');
  if (useNotesStore.getState().creationParent() !== `${rootPath}/Parent/Child`) throw new Error('Shortcut parent ignored the selected folder');
  const item = [...document.querySelectorAll('div')].find(element => element.textContent.trim() === 'New Subfolder');
  if (!item) throw new Error('New Subfolder item missing');
  item.click();
  await until(() => f.calls.some(call => call.command === 'create_folder'), 'create_folder was not invoked');
  const call = f.calls.find(call => call.command === 'create_folder');
  if (call.args.parentPath !== `${rootPath}/Parent/Child`) throw new Error(`Subfolder used the wrong parent: ${call.args.parentPath}`);
  if (call.args.name !== 'New Folder') throw new Error(`Subfolder did not use the inline default name: ${call.args.name}`);
  await until(() => nestedUnderChild(), 'New folder was not inserted under its parent');
  const inline = [...f.mount.querySelectorAll('input')].find(input => input.value === 'New Folder');
  if (!inline) throw new Error('New folder did not enter inline rename');
  // Native watcher reports the created directory right after the IPC returns.
  f.emitStructureCreate(`\\\\?\\${toWindows(rootPath)}\\Parent\\Child\\New Folder`);
  await new Promise(resolve => setTimeout(resolve, 400));
  if (f.calls.some(call => call.command === 'read_directory_snapshot')) {
    if (!nestedUnderChild()) throw new Error('Directory refresh moved the new folder out of its parent');
  }
  return { passed: true, parent: call.args.parentPath, insertedUnderParent: true, watcherRefreshKeepsNesting: true, defaultName: call.args.name };
}
export async function createSubfolderUnderExtraRoot() {
  const f = window.__newSubfolder;
  const row = [...f.mount.querySelectorAll('div')].find(element => element.textContent.trim().startsWith('DownloadsRoot') && element.className.includes('group'));
  if (!row) throw new Error('Extra-root folder row missing');
  row.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 120, clientY: 200 }));
  await until(() => document.body.innerText.includes('New Subfolder'), 'Extra-root context menu did not open');
  const item = [...document.querySelectorAll('div')].find(element => element.textContent.trim() === 'New Subfolder');
  item.click();
  await until(() => f.calls.some(call => call.command === 'create_folder'), 'Extra-root create_folder was not invoked');
  const call = f.calls.filter(call => call.command === 'create_folder').at(-1);
  if (call.args.parentPath !== 'C:/downloads-fixture') throw new Error(`Extra-root subfolder used the wrong parent: ${call.args.parentPath}`);
  if (call.args.name !== 'New Folder') throw new Error(`Extra-root did not use the inline default name: ${call.args.name}`);
  await until(() => {
    const projects = useNotesStore.getState().projects;
    const root = projects.find(project => project.name === 'DownloadsRoot');
    return !!root?.children.some(project => project.name === 'New Folder');
  }, 'Extra-root child was not inserted beneath its root');
  f.emitStructureCreate(`\\\\?\\C:\\downloads-fixture\\New Folder`);
  await new Promise(resolve => setTimeout(resolve, 400));
  const projects = useNotesStore.getState().projects;
  if (projects.some(project => project.name === 'New Folder' && project.path !== 'C:/downloads-fixture/New Folder')) throw new Error('Extra-root child leaked to the top level');
  return { passed: true, parent: call.args.parentPath, nestedUnderExtraRoot: true, defaultName: call.args.name };
}

const contextRoot = 'C:/context-menu-fixture';
const contextFolder = { name: 'Fixture Folder', path: contextRoot, children: [], is_root: true };
const contextNotes = ['Alpha.md', 'Beta.md'].map((title, index) => ({
  id: `context-note-${index}`,
  title,
  path: `${contextRoot}/${title}`,
  folder: contextRoot,
  created_at: '2026-12-03T00:00:00Z',
  modified_at: '2026-12-03T00:00:00Z',
  pinned: false,
  size: 10,
  is_encrypted: false,
}));

export async function openContextMenuFixture() {
  const native = window.__TAURI_INTERNALS__, events = window.__TAURI_EVENT_PLUGIN_INTERNALS__;
  const settings = useSettingsStore.getState(), notes = useNotesStore.getState();
  const callbacks = new Map();
  let id = 0;
  window.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener() {} };
  window.__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
    transformCallback(callback) { callbacks.set(++id, callback); return id; },
    unregisterCallback(callbackId) { callbacks.delete(callbackId); },
    async invoke(command) {
      if (command === 'plugin:event|listen') return ++id;
      if (command === 'plugin:event|unlisten') return;
      if (command === 'start_scan_session') return 'browser-context-scan';
      if (['invalidate_scan', 'release_scan_lane', 'start_watching', 'write_log', 'write_logs'].includes(command)) return;
      if (command === 'get_all_notes') return contextNotes;
      if (command === 'get_projects') return [contextFolder];
      if (command === 'get_notes_metadata') return [];
      if (command === 'detect_cloud_sync') return { status: 'Unavailable', icloud_path: null };
      if (command === 'get_sync_status') return 'unavailable';
      throw new Error(`Unexpected context-menu command: ${command}`);
    },
  };
  useSettingsStore.setState({
    config: { ...settings.config, storage_path: contextRoot, extra_folders: [], debug_log: false, language: 'en' },
    loaded: true, loadError: null, draftConfig: null, saveError: null, saveStatus: 'idle',
  });
  useNotesStore.setState({
    projects: [contextFolder], notes: contextNotes, activeNote: contextNotes[0], activeFolder: null,
    expandedFolders: [contextRoot], allNotesExpanded: true, searchQuery: '', searchResults: [],
  });
  const mount = document.createElement('div');
  mount.style.cssText = 'position:fixed;left:40px;top:52px;width:280px;height:520px;--surface-filter:blur(22px) saturate(1.45)';
  document.body.append(mount);
  const root = createRoot(mount);
  window.__treeContextMenu = {
    mount,
    cleanup: async () => {
      root.unmount(); mount.remove(); await new Promise(requestAnimationFrame);
      useSettingsStore.setState(settings); useNotesStore.setState(notes);
      window.__TAURI_INTERNALS__ = native; window.__TAURI_EVENT_PLUGIN_INTERNALS__ = events;
      delete window.__treeContextMenu;
    },
  };
  root.render(React.createElement(UnifiedTree));
  await until(() => mount.textContent.includes('Alpha.md') && mount.textContent.includes('Beta.md'), 'Context-menu fixture did not render notes');
}

export async function verifyAllNotesRootIsNotSelected() {
  const f = window.__treeContextMenu;
  const row = [...f.mount.querySelectorAll('div.cursor-pointer')]
    .find(element => element.style.height === '30px' && element.innerText.trim().startsWith('All Notes'));
  if (!row) throw new Error('All Notes root row missing');
  if (row.style.backgroundColor !== 'transparent') {
    throw new Error(`All Notes root starts selected: background=${row.style.backgroundColor || '<empty>'}`);
  }
  row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  await new Promise(requestAnimationFrame);
  if (row.style.backgroundColor !== 'var(--control-hover)') {
    throw new Error(`All Notes root hover feedback missing: background=${row.style.backgroundColor || '<empty>'}`);
  }
  row.dispatchEvent(new MouseEvent('mouseout', { bubbles: true, relatedTarget: document.body }));
  await new Promise(requestAnimationFrame);
  if (row.style.backgroundColor !== 'transparent') {
    throw new Error(`All Notes root stays selected after hover: background=${row.style.backgroundColor || '<empty>'}`);
  }
  return { passed: true, initiallyTransparent: true, hoverFeedback: true, clearsAfterHover: true };
}

export async function verifyContextMenuTargetAndViewportPosition() {
  const f = window.__treeContextMenu;
  const row = (text, exact = true) => [...f.mount.querySelectorAll('div.cursor-pointer')]
    .find(element => element.style.height === '30px' && (exact
      ? element.innerText.trim() === text
      : element.innerText.trim().startsWith(text)));
  const errors = [];
  const inspect = async (text, expectedBackground, point, exact = true) => {
    const target = row(text, exact);
    if (!target) throw new Error(`Context-menu row missing: ${text}`);
    target.dispatchEvent(new MouseEvent('contextmenu', {
      bubbles: true, cancelable: true, button: 2, clientX: point.x, clientY: point.y,
    }));
    await until(() => !!document.querySelector('.app-floating'), 'Context menu did not open');
    await new Promise(requestAnimationFrame);
    if (target.style.backgroundColor !== expectedBackground) {
      errors.push(`${text} background=${target.style.backgroundColor || '<empty>'}, expected=${expectedBackground}`);
    }
    const menu = document.querySelector('.app-floating');
    const rect = menu.getBoundingClientRect();
    if (Math.abs(rect.left - point.x) > 1 || Math.abs(rect.top - point.y) > 1) {
      errors.push(`${text} menu=(${rect.left},${rect.top}), expected=(${point.x},${point.y})`);
    }
    document.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    await until(() => !document.querySelector('.app-floating'), 'Context menu did not close');
  };
  await inspect('Beta.md', 'var(--list-selection-bg)', { x: 140, y: 180 });
  await inspect('Fixture Folder', 'var(--selection-bg)', { x: 150, y: 210 }, false);
  if (errors.length) throw new Error(errors.join('; '));
  return { passed: true, noteHighlighted: true, folderHighlighted: true, menuAnchoredToViewport: true };
}
