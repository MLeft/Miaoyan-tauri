import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = mkdtempSync(join(tmpdir(), 'miaoyan-cli-'));
const library = join(root, 'library');
mkdirSync(library, { recursive: true });
writeFileSync(join(library, 'Alpha.md'), '# Alpha\nneedle');
writeFileSync(join(root, 'config.json'), JSON.stringify({ storage_path: library }));
const run = (...args) => spawnSync(process.execPath, ['scripts/miao.mjs', ...args], {
  cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, MIAOYAN_CONFIG: join(root, 'config.json') },
});

test('list, search, cat and new operate on the configured library', () => {
  assert.match(run('list').stdout, /Alpha\.md/);
  assert.match(run('search', 'needle').stdout, /Alpha/);
  assert.match(run('cat', 'Alpha').stdout, /needle/);
  const created = run('new', 'Beta', 'hello');
  assert.equal(created.status, 0, created.stderr);
  assert.ok(existsSync(join(library, 'Beta.md')));
  assert.equal(readFileSync(join(library, 'Beta.md'), 'utf8'), 'hello');
});

test('missing library fails clearly', () => {
  const result = spawnSync(process.execPath, ['scripts/miao.mjs', 'list'], {
    cwd: process.cwd(), encoding: 'utf8', env: { ...process.env, MIAOYAN_CONFIG: join(root, 'nope.json') },
  });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /config not found/);
});