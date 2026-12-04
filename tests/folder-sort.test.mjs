import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const source = fileURLToPath(new URL('../src/services/folder-sort.ts', import.meta.url));
const load = createTypeScriptLoader({});
const { sortProjectTree } = load.functions(source, ['sortProjectTree', 'sortLevel', 'compareName', 'folderTime']);

const folder = (name, modified = '', children = []) => ({ name, path: `C:/library/${name}`, modified_at: modified, is_root: false, children });
const names = list => Array.from(list, item => item.name);

test('folder name sorting is case-insensitive and recursive', () => {
  const tree = [folder('zeta'), folder('Alpha', '', [folder('delta'), folder('Charlie')])];
  const sorted = sortProjectTree(tree, 'name');
  assert.deepEqual(names(sorted), ['Alpha', 'zeta']);
  assert.deepEqual(names(sorted[0].children), ['Charlie', 'delta']);
  assert.deepEqual(names(tree), ['zeta', 'Alpha'], 'input tree was mutated');
});

test('folder time sorting puts newest folders first and uses name for ties', () => {
  const tree = [
    folder('older', '2026-01-01T00:00:00Z'),
    folder('newer', '2026-03-01T00:00:00Z'),
    folder('tie-b', '2026-02-01T00:00:00Z'),
    folder('tie-a', '2026-02-01T00:00:00Z'),
  ];
  assert.deepEqual(names(sortProjectTree(tree, 'modified')), ['newer', 'tie-a', 'tie-b', 'older']);
});

test('folder time sorting recursively sorts children and puts missing dates last', () => {
  const tree = [folder('parent', '', [
    folder('old', '2025-01-01T00:00:00Z'),
    folder('missing'),
    folder('new', '2026-01-01T00:00:00Z'),
  ])];
  assert.deepEqual(names(sortProjectTree(tree, 'modified')[0].children), ['new', 'old', 'missing']);
});
