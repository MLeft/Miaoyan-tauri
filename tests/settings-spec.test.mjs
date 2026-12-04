import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const spec = JSON.parse(readFileSync(fileURLToPath(new URL('../shared/settings-spec.json', import.meta.url)), 'utf8'));

function defaults() {
  const load = createTypeScriptLoader({ invoke: async () => { throw new Error('unexpected invoke'); }, setTimeout, clearTimeout, window: { dispatchEvent() {} } });
  const { useSettingsStore } = load(fileURLToPath(new URL('../src/stores/settings-store.ts', import.meta.url)));
  return useSettingsStore.getState().config;
}

test('font scopes are writable while legacy editor and preview fonts are hidden', () => {
  for (const key of ['ui_font_family', 'content_font_family', 'code_font_family']) {
    assert.ok(spec.mcpWritable.includes(key), `${key} must be writable`);
  }
  for (const key of ['editor_font_family', 'preview_font_family']) {
    assert.ok(!spec.mcpWritable.includes(key), `${key} must be migration-only`);
  }
});

test('numeric and choice rules only reference real settings keys', () => {
  const config = defaults();
  for (const key of [...Object.keys(spec.numeric), ...Object.keys(spec.choices)]) {
    assert.ok(key in config, `unknown settings key: ${key}`);
  }
  for (const key of spec.integer) assert.ok(key in spec.numeric, `integer key without range: ${key}`);
});

test('choice defaults are always allowed values', () => {
  const config = defaults();
  for (const [key, choices] of Object.entries(spec.choices)) {
    assert.ok(choices.length > 0, `${key} has no choices`);
    assert.ok(choices.includes(config[key]), `${key} default is not a valid choice`);
  }
});

test('mcp writable and blocked lists are disjoint and refer to real keys', () => {
  const config = defaults();
  const writable = new Set(spec.mcpWritable);
  for (const key of spec.mcpBlocked) {
    assert.ok(key in config, `unknown blocked key: ${key}`);
    assert.ok(!writable.has(key), `${key} is both writable and blocked`);
  }
  for (const key of spec.mcpWritable) assert.ok(key in config, `unknown writable key: ${key}`);
});