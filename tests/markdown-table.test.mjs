import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const load = createTypeScriptLoader({ invoke: async () => undefined, setTimeout, clearTimeout, window: new EventTarget() });
const table = load(fileURLToPath(new URL('../src/services/markdown-table.ts', import.meta.url)));

const source = ['| Name | Age |', '| --- | ---: |', '| Alice | 30 |', '| 张三 | 7 |'].join('\n');

test('finds a table at a cursor line and parses cells', () => {
  const found = table.tableAt(source, 2);
  assert.ok(found);
  assert.equal(found.startLine, 0);
  assert.equal(found.endLine, 3);
  assert.deepEqual(Array.from(found.rows[0]), ['Name', 'Age']);
  assert.deepEqual(Array.from(found.rows[3]), ['张三', '7']);
  assert.deepEqual(Array.from(found.align), ['none', 'right']);
});

test('formats columns with alignment and double-width CJK', () => {
  const found = table.tableAt(source, 0);
  const formatted = table.formatTable(found);
  assert.equal(formatted, [
    '| Name  | Age |',
    '| ----- | --: |',
    '| Alice |  30 |',
    '| 张三  |   7 |',
  ].join('\n'));
});

test('adds and removes rows and columns', () => {
  const found = table.tableAt(source, 0);
  assert.equal(table.addRow(found, 1).split('\n')[2], '|       |     |');
  assert.equal(table.removeRow(found, 2).split('\n').length, 4);
  assert.equal(table.addColumn(found, 1).split('\n')[0], '| Name  |     | Age |');
  assert.doesNotMatch(table.removeColumn(found, 0), /Name/);
});

test('CRLF input keeps one line per row and escaped pipes stay in a cell', () => {
  const crlf = source.replace(/\n/g, '\r\n');
  const found = table.tableAt(crlf, 2);
  assert.equal(found.rows.length, 4);
  const escaped = table.tableAt(String.raw`| A | B |
| --- | --- |
| x \| y | z |`, 2);
  assert.deepEqual(Array.from(escaped.rows[2]), ['x \\| y', 'z']);
});

test('returns null outside a table', () => {
  assert.equal(table.tableAt('plain text', 0), null);
});