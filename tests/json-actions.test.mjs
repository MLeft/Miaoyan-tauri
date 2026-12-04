import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const source = fileURLToPath(new URL('../src/services/json-actions.ts', import.meta.url));
const load = createTypeScriptLoader({});
const {
  formatJson, minifyJson, sortJsonKeys, escapeJsonText, unescapeJsonText,
  removeJsonComments, jsonParseError,
} = load.functions(source, [
  'formatJson', 'minifyJson', 'sortJsonKeys', 'escapeJsonText', 'unescapeJsonText',
  'removeJsonComments', 'jsonParseError', 'parse', 'eolOf', 'withLineEndings',
  'stringifyDocument', 'sortedValue',
]);

test('formatJson formats with four spaces and preserves CRLF and a trailing newline', () => {
  assert.equal(formatJson('{"b":1,"a":[2,3]}\r\n'), '{\r\n    "b": 1,\r\n    "a": [\r\n        2,\r\n        3\r\n    ]\r\n}\r\n');
  assert.equal(formatJson('{"b":1}'), '{\n    "b": 1\n}');
});

test('minifyJson removes insignificant whitespace', () => {
  assert.equal(minifyJson('{\n  "b": 1,\n  "a": [2, 3]\n}'), '{"b":1,"a":[2,3]}');
});

test('sortJsonKeys recursively sorts object keys while preserving array order', () => {
  assert.equal(sortJsonKeys('{"z":1,"a":{"d":4,"b":2},"list":[{"y":1,"x":2},3]}', 'asc'),
    '{\n    "a": {\n        "b": 2,\n        "d": 4\n    },\n    "list": [\n        {\n            "x": 2,\n            "y": 1\n        },\n        3\n    ],\n    "z": 1\n}');
  assert.equal(sortJsonKeys('{"a":1,"z":2}', 'desc'), '{\n    "z": 2,\n    "a": 1\n}');
});

test('escape and unescape round-trip the complete document', () => {
  const sourceText = '{\n  "path": "https://example.com/a"\n}';
  const escaped = escapeJsonText(sourceText);
  assert.equal(escaped, JSON.stringify(sourceText));
  assert.equal(unescapeJsonText(escaped), sourceText);
});

test('unescapeJsonText rejects non-string JSON', () => {
  assert.throws(() => unescapeJsonText('{"a":1}'), /不是可去转义/);
});

test('removeJsonComments keeps comment-like text inside strings and preserves line positions', () => {
  const input = '{\n  "url": "https://example.com/a//b",\n  // remove me\n  "block": /* remove\n  me */ true\n}';
  assert.equal(removeJsonComments(input), '{\n  "url": "https://example.com/a//b",\n  \n  "block": \n true\n}');
  assert.equal(JSON.parse(removeJsonComments(input)).url, 'https://example.com/a//b');
});

test('invalid JSON returns a readable parse error without touching content', () => {
  assert.match(jsonParseError('{\n  "a":\n}'), /^JSON 错误：/);
  assert.match(jsonParseError('{"a":}'), /^JSON 错误：/);
  assert.equal(jsonParseError('{"a":1}'), '');
  assert.throws(() => formatJson('{"a":}'), /JSON/);
});
