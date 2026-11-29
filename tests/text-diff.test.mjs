import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const load = createTypeScriptLoader({ invoke: async () => undefined, setTimeout, clearTimeout, window: new EventTarget() });
const { diffLines } = load(fileURLToPath(new URL('../src/services/text-diff.ts', import.meta.url)));

test('reports added and removed lines with line numbers', () => {
  const result = diffLines('one\ntwo\nthree', 'one\nTWO\nthree\nfour');
  assert.equal(result.added, 2);
  assert.equal(result.removed, 1);
  assert.deepEqual(Array.from(result.lines, line => line.kind), ['same', 'remove', 'add', 'same', 'add']);
  assert.equal(result.lines[1].oldLine, 2);
  assert.equal(result.lines[2].newLine, 2);
});

test('identical text has no changes', () => {
  const result = diffLines('a\nb', 'a\nb');
  assert.equal(result.added, 0);
  assert.equal(result.removed, 0);
  assert.ok(result.lines.every(line => line.kind === 'same'));
});
