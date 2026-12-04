import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { catalog } from '../scripts/theme-catalog.mjs';

test('committed theme catalog matches the TypeScript presets', async () => {
  const asset = JSON.parse(readFileSync(fileURLToPath(new URL('../src-tauri/assets/theme-catalog.json', import.meta.url)), 'utf8'));
  assert.deepEqual(await catalog(), asset);
});

test('built-in themes never own font settings', async () => {
  const data = await catalog();
  for (const theme of data.themes) {
    for (const scope of ['shared', 'light', 'dark']) {
      for (const key of ['--font-sans', '--font-content', '--font-code']) {
        assert.ok(!(key in theme[scope]), `${theme.id} ${scope} must not define ${key}`);
      }
    }
  }
});

test('catalog carries the three built-in themes with full token maps', async () => {
  const data = await catalog();
  assert.deepEqual(data.themes.map(theme => theme.id).sort(), ['apple', 'liquid-glass', 'paper-ink'].sort());
  for (const theme of data.themes) {
    assert.equal(theme.builtIn, true);
    for (const scope of ['shared', 'light', 'dark']) {
      assert.ok(Object.keys(theme[scope]).length > 0, `${theme.id} ${scope} is empty`);
    }
  }
});