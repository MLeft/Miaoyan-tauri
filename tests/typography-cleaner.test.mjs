import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const load = createTypeScriptLoader({ invoke: async () => undefined, setTimeout, clearTimeout, window: new EventTarget() });
const { cleanTypography } = load(fileURLToPath(new URL('../src/services/typography-cleaner.ts', import.meta.url)));

test('adds one space between CJK and Latin or digits', () => {
  assert.equal(cleanTypography('使用React和TypeScript，2026年发布。'), '使用 React 和 TypeScript，2026 年发布。');
});

test('removes loose spaces around CJK punctuation', () => {
  assert.equal(cleanTypography('中文 ，  English'), '中文，English');
});

test('leaves inline code, fenced code and math untouched', () => {
  const source = '`中文React` 和 $中文React$';
  assert.equal(cleanTypography(source), source);
  const fenced = '```\n中文React\n```';
  assert.equal(cleanTypography(fenced), fenced);
});

test('keeps link destinations intact while cleaning the label', () => {
  assert.equal(cleanTypography('[中文React](https://x.com/中文React)'), '[中文 React](https://x.com/中文React)');
});

test('never removes line breaks or blank lines', () => {
  const gap = String.fromCharCode(10).repeat(2);
  assert.equal(cleanTypography('第一段。' + gap + '第二段'), '第一段。' + gap + '第二段');
});

test('is idempotent and leaves already clean prose alone', () => {
  const clean = '已经 正常 的句子。';
  assert.equal(cleanTypography(clean), clean);
  const once = cleanTypography('使用React 编写');
  assert.equal(cleanTypography(once), once);
});
