import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { createTypeScriptLoader } from './helpers/load-typescript.mjs';

const load = createTypeScriptLoader({ invoke: async () => undefined, setTimeout, clearTimeout, window: new EventTarget() });
const { formatNoteDate } = load(fileURLToPath(new URL('../src/services/date-format.ts', import.meta.url)));
const now = new Date('2026-11-29T12:00:00');

test('uses time for today, relative yesterday and date otherwise', () => {
  assert.match(formatNoteDate('2026-11-29T09:30:00', 'en', now), /09:30/);
  assert.equal(formatNoteDate('2026-11-28T09:30:00', 'en', now), 'yesterday');
  assert.match(formatNoteDate('2026-03-02T09:30:00', 'en', now), /Mar/);
  assert.match(formatNoteDate('2024-03-02T09:30:00', 'en', now), /2024/);
});

test('invalid dates render empty', () => {
  assert.equal(formatNoteDate('not a date', 'en', now), '');
});
