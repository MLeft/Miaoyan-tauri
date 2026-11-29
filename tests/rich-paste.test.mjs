import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { parseHTML } from 'linkedom';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const { document, window } = parseHTML('<html><body></body></html>');
globalThis.document = document;
globalThis.window = window;
const load = createTypeScriptLoader({ invoke: async () => undefined, setTimeout, clearTimeout, window });
const { richClipboardMarkdown } = load(fileURLToPath(new URL('../src/services/rich-paste.ts', import.meta.url)));

test('converts headings, emphasis, links and lists', () => {
  const markdown = richClipboardMarkdown('<h2>Title</h2><p><strong>bold</strong> <a href="https://x.com">link</a></p><ul><li>one</li></ul>');
  assert.equal(markdown, '## Title\n\n**bold** [link](https://x.com)\n\n- one');
});

test('ignores plain inline HTML and empty content', () => {
  assert.equal(richClipboardMarkdown('<span>plain</span>'), null);
  assert.equal(richClipboardMarkdown(''), null);
  assert.equal(richClipboardMarkdown(undefined), null);
});
