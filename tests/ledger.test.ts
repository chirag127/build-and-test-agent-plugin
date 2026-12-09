// Behavior tests for skills/build-feature-task-by-task/scripts/ledger.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  formatRuling,
  nextRound,
  readEntries,
  resolveDir,
  roundAction,
  run,
} from '../skills/build-feature-task-by-task/scripts/ledger.ts';
import { root } from './helpers.ts';

const script = path.join(root, 'skills/build-feature-task-by-task/scripts/ledger.ts');

function tempDir(t: { after: (fn: () => void) => void }): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledger-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test('resolveDir prefers --dir, then --data, then CLAUDE_PLUGIN_DATA, then temp', () => {
  const env = { CLAUDE_PLUGIN_DATA: '/env-data' };
  assert.equal(resolveDir('/explicit', '/data', env), '/explicit');
  assert.equal(resolveDir(undefined, '/data', env), path.join('/data', 'ledgers'));
  assert.equal(resolveDir(undefined, undefined, env), path.join('/env-data', 'ledgers'));
  assert.equal(resolveDir(undefined, undefined, {}), path.join(os.tmpdir(), 'ak-build-and-test', 'ledgers'));
});

test('resolveDir ignores empty and unsubstituted placeholders', () => {
  // An unsubstituted placeholder, built in two parts so it is not a template string.
  const placeholder = `$${'{CLAUDE_PLUGIN_DATA}'}`;
  const env = { CLAUDE_PLUGIN_DATA: placeholder };
  assert.equal(resolveDir('', placeholder, env), path.join(os.tmpdir(), 'ak-build-and-test', 'ledgers'));
  assert.equal(resolveDir('  ', '/data', {}), path.join('/data', 'ledgers'));
});

test('fix rounds: 1-3 resume, 4-5 fresh-stronger, 6+ park', () => {
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(roundAction), [
    'resume',
    'resume',
    'resume',
    'fresh-stronger',
    'fresh-stronger',
    'park',
    'park',
  ]);
  assert.deepEqual(nextRound([], 't1'), { round: 1, action: 'resume' });
});

test('rounds are counted per task', t => {
  const dir = tempDir(t);
  const base = ['--plan', 'p', '--dir', dir];
  const actions: string[] = [];
  for (let i = 0; i < 6; i++) actions.push(JSON.parse(run(['round', ...base, '--task', 'a'])).action);
  assert.deepEqual(actions, ['resume', 'resume', 'resume', 'fresh-stronger', 'fresh-stronger', 'park']);
  assert.equal(JSON.parse(run(['round', ...base, '--task', 'b'])).round, 1);
});

test('formatRuling builds the ruling line and rejects blanks', () => {
  assert.equal(
    formatRuling(' skip retry ', 'upstream retries', 'duplicates'),
    'Ruling: skip retry - upstream retries - duplicates',
  );
  assert.throws(() => formatRuling('x', ' ', 'y'), /--why/);
});

test('init, task, ruling and show work end to end', t => {
  const dir = tempDir(t);
  const base = ['--plan', 'auth-rework', '--dir', dir];
  let clock = 0;
  const now = () => `2026-01-01T00:00:0${clock++}Z`;
  assert.match(run(['init', ...base, '--note', 'spec'], {}, now), /^created: /);
  assert.match(run(['init', ...base], {}, now), /^exists: /);
  run(['task', ...base, '--task', 't1', '--status', 'dispatched'], {}, now);
  run(['task', ...base, '--task', 't1', '--status', 'complete'], {}, now);
  run(['task', ...base, '--task', 't2', '--status', 'BLOCKED'], {}, now);
  run(['ruling', ...base, '--task', 't2', '--decision', 'park', '--why', 'needs key', '--cost', 'late'], {}, now);
  const shown = run(['show', ...base], {}, now);
  assert.match(shown, /\| t1 \| complete \| 0 \|/);
  assert.match(shown, /\| t2 \| BLOCKED \| 0 \|/);
  assert.match(shown, /- \[t2\] Ruling: park - needs key - late/);
  const entries = readEntries(path.join(dir, 'auth-rework.jsonl'));
  assert.equal(entries.length, 5);
  assert.equal(entries[0].at, '2026-01-01T00:00:00Z');
});

test('invalid input is rejected', t => {
  const dir = tempDir(t);
  assert.throws(() => run(['show', '--plan', '../escape', '--dir', dir]), /invalid plan name/);
  assert.throws(
    () => run(['task', '--plan', 'p', '--dir', dir, '--task', 't', '--status', 'nope']),
    /invalid --status/,
  );
  assert.throws(() => run(['task', '--plan', 'p', '--dir', dir, '--status', 'DONE']), /missing --task/);
  assert.throws(() => run(['bogus', '--plan', 'p', '--dir', dir]), /unknown command/);
  assert.throws(() => run(['show']), /missing --plan/);
});

test('a corrupt ledger line reports its line number', t => {
  const dir = tempDir(t);
  fs.writeFileSync(path.join(dir, 'p.jsonl'), '{"at":"x","kind":"init"}\nnot json\n');
  assert.throws(() => run(['show', '--plan', 'p', '--dir', dir]), /p\.jsonl:2: line is not valid JSON/);
});

test('CLI writes under CLAUDE_PLUGIN_DATA and exits 2 on errors', t => {
  const data = tempDir(t);
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: data };
  const ok = spawnSync(process.execPath, [script, 'path', '--plan', 'p'], { env, encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stderr);
  assert.equal(ok.stdout.trim(), path.join(data, 'ledgers', 'p.jsonl'));
  const bad = spawnSync(process.execPath, [script, 'show'], { env, encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /ledger: missing --plan/);
});

test('CLI prints its output when reached through a junction or symlink', t => {
  const data = tempDir(t);
  const link = path.join(tempDir(t), 'plugin-link');
  fs.symlinkSync(root, link, process.platform === 'win32' ? 'junction' : 'dir');
  // Remove the link itself first, so cleanup can never reach the plugin files.
  t.after(() => fs.rmSync(link, { force: true }));
  const linked = path.join(link, 'skills/build-feature-task-by-task/scripts/ledger.ts');
  const env = { ...process.env, CLAUDE_PLUGIN_DATA: data };
  const out = spawnSync(process.execPath, [linked, 'path', '--plan', 'p'], { env, encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(out.stdout.trim(), path.join(data, 'ledgers', 'p.jsonl'));
});
