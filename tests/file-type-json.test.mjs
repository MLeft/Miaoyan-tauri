import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const source = fileURLToPath(new URL('../src/utils/fileType.ts', import.meta.url));
const load = createTypeScriptLoader({});
const { isJsonPath, noteMatchesSearchType } = load.functions(source, ['isJsonPath', 'noteMatchesSearchType']);

test('JSON paths are recognized case-insensitively without matching other extensions', () => {
  assert.equal(isJsonPath('C:/data/config.JSON'), true);
  assert.equal(isJsonPath('config.json.md'), false);
  assert.equal(isJsonPath('config.jsonl'), false);
  assert.equal(isJsonPath('config.json.encrypted'), false);
});

test('JSON files remain visible under all files and are excluded from Markdown filtering', () => {
  assert.equal(noteMatchesSearchType({ path: 'a.json' }, 'all'), true);
  assert.equal(noteMatchesSearchType({ path: 'a.json' }, 'md'), false);
  assert.equal(noteMatchesSearchType({ path: 'a.md' }, 'md'), true);
});
