// Behavior tests for skills/debug-root-cause/scripts/qa-loop.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  applyFix,
  applyResult,
  emptyState,
  MAX_FIXES,
  resolveDir,
  run,
} from '../skills/debug-root-cause/scripts/qa-loop.ts';
import { root } from './helpers.ts';

const script = path.join(root, 'skills/debug-root-cause/scripts/qa-loop.ts');

test('a passing fix is kept', () => {
  const s = emptyState();
  assert.equal(applyFix(s, 'A').action, 'apply');
  const v = applyResult(s, 'A', 'pass');
  assert.equal(v.action, 'keep');
  assert.equal(s.items.A.status, 'fixed');
  assert.equal(applyFix(s, 'A').action, 'skip');
});

test('a failed fix gets one retry, then a revert', () => {
  const s = emptyState();
  applyFix(s, 'A');
  assert.equal(applyResult(s, 'A', 'fail').action, 'retry');
  assert.equal(applyFix(s, 'A').action, 'apply');
  const v = applyResult(s, 'A', 'fail');
  assert.equal(v.action, 'revert');
  assert.equal(v.checkpoint, true);
  assert.equal(v.stop, false);
  assert.equal(s.items.A.status, 'deferred');
  assert.equal(s.reverts, 1);
});

test('the loop stops after 2 reverts', () => {
  const s = emptyState();
  for (const id of ['A', 'B']) {
    applyFix(s, id);
    applyResult(s, id, 'fail');
    applyFix(s, id);
    applyResult(s, id, 'fail');
  }
  assert.equal(s.reverts, 2);
  assert.ok(s.stopped);
  const v = applyFix(s, 'C');
  assert.equal(v.action, 'stop');
  assert.equal(v.stop, true);
});

test('the hard cap is 50 fixes', () => {
  const s = emptyState();
  for (let i = 0; i < MAX_FIXES; i++) {
    assert.equal(applyFix(s, `I${i}`).action, 'apply');
    applyResult(s, `I${i}`, 'pass');
  }
  assert.equal(MAX_FIXES, 50);
  const v = applyFix(s, 'extra');
  assert.equal(v.action, 'stop');
  assert.match(v.reason, /50 fixes/);
});

test('ids named like Object.prototype members are tracked like any other id', t => {
  for (const id of ['constructor', 'toString', 'hasOwnProperty']) {
    const s = emptyState();
    assert.equal(applyFix(s, id).action, 'apply', id);
    assert.equal(applyResult(s, id, 'pass').action, 'keep', id);
    assert.equal(s.items[id]?.status, 'fixed', id);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-loop-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = ['--name', 'qa', '--dir', dir];
  run(['start', ...base]);
  assert.equal(JSON.parse(run(['fix', ...base, '--id', 'constructor'])).action, 'apply');
  assert.equal(JSON.parse(run(['result', ...base, '--id', 'constructor', '--outcome', 'fail'])).action, 'retry');
  assert.deepEqual(JSON.parse(run(['status', ...base])).open, ['constructor']);
});

test('a failed fix at the hard cap is reverted, not left open', () => {
  const s = emptyState();
  for (let i = 0; i < MAX_FIXES - 1; i++) {
    applyFix(s, `I${i}`);
    applyResult(s, `I${i}`, 'pass');
  }
  assert.equal(applyFix(s, 'last').action, 'apply');
  const v = applyResult(s, 'last', 'fail');
  assert.equal(v.action, 'revert', 'no retry is possible at the cap');
  assert.equal(v.stop, true);
  assert.equal(s.items.last?.status, 'deferred');
  assert.equal(applyFix(s, 'last').action, 'stop');
});

test('a failed fix that waits for its retry is reverted when the cap stops the loop', () => {
  const s = emptyState();
  applyFix(s, 'A');
  assert.equal(applyResult(s, 'A', 'fail').action, 'retry');
  for (let i = 1; i < MAX_FIXES; i++) {
    applyFix(s, `I${i}`);
    applyResult(s, `I${i}`, 'pass');
  }
  const v = applyFix(s, 'A');
  assert.equal(v.action, 'revert');
  assert.equal(v.stop, true);
  assert.match(v.reason, /50 fixes/);
  assert.equal(s.items.A?.status, 'deferred');
  assert.equal(applyFix(s, 'A').action, 'stop', 'the revert is asked for once');
});

test('a failed fix that waits for its retry is reverted when 2 reverts stop the loop', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-loop-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = ['--name', 'qa', '--dir', dir];
  const call = (...args: string[]) => JSON.parse(run([...args, ...base]));
  call('start');
  call('fix', '--id', 'A');
  assert.equal(call('result', '--id', 'A', '--outcome', 'fail').action, 'retry');
  call('fix', '--id', 'B');
  call('result', '--id', 'B', '--outcome', 'fail');
  call('fix', '--id', 'B');
  call('result', '--id', 'B', '--outcome', 'fail');
  call('fix', '--id', 'C');
  call('result', '--id', 'C', '--outcome', 'fail');
  call('fix', '--id', 'C');
  const last = call('result', '--id', 'C', '--outcome', 'fail');
  assert.equal(last.action, 'revert');
  assert.equal(last.stop, true);
  assert.deepEqual(last.revert, ['A'], 'the caller is told to revert A too');
  assert.equal(call('fix', '--id', 'A').action, 'stop');
  const status = call('status');
  assert.deepEqual(status.deferred, ['A', 'B', 'C']);
  assert.deepEqual(status.open, []);
});

test('a self-review checkpoint comes every 5 fixes', () => {
  const s = emptyState();
  const marks: boolean[] = [];
  for (let i = 1; i <= 10; i++) {
    marks.push(applyFix(s, `I${i}`).checkpoint);
    applyResult(s, `I${i}`, 'pass');
  }
  assert.deepEqual(marks.map((m, i) => (m ? i + 1 : 0)).filter(Boolean), [5, 10]);
});

test('a second fix waits for the first result, and a result needs a fix', () => {
  const s = emptyState();
  applyFix(s, 'A');
  assert.equal(applyFix(s, 'A').action, 'skip');
  assert.equal(s.fixes, 1);
  assert.throws(() => applyResult(s, 'B', 'pass'), /no pending fix/);
  applyResult(s, 'A', 'pass');
  assert.throws(() => applyResult(s, 'A', 'pass'), /no pending fix/);
});

test('resolveDir uses --data or CLAUDE_PLUGIN_DATA, never placeholders', () => {
  assert.equal(resolveDir(undefined, '/d', {}), path.join('/d', 'qa-loops'));
  assert.equal(resolveDir(undefined, undefined, { CLAUDE_PLUGIN_DATA: '/e' }), path.join('/e', 'qa-loops'));
  assert.equal(
    resolveDir(undefined, `$${'{CLAUDE_PLUGIN_DATA}'}`, {}),
    path.join(os.tmpdir(), 'ak-build-and-test', 'qa-loops'),
  );
});

test('run persists state across calls', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-loop-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = ['--name', 'qa', '--dir', dir];
  run(['start', ...base]);
  assert.equal(JSON.parse(run(['fix', ...base, '--id', 'X'])).action, 'apply');
  assert.equal(JSON.parse(run(['result', ...base, '--id', 'X', '--outcome', 'fail'])).action, 'retry');
  run(['fix', ...base, '--id', 'X']);
  run(['result', ...base, '--id', 'X', '--outcome', 'fail']);
  const status = JSON.parse(run(['status', ...base]));
  assert.deepEqual(status, { fixes: 2, reverts: 1, stopped: null, fixed: [], deferred: ['X'], open: [] });
  assert.throws(() => run(['result', ...base, '--id', 'X', '--outcome', 'maybe']), /pass or fail/);
  assert.throws(() => run(['fix', '--name', '../x', '--dir', dir, '--id', 'X']), /invalid --name/);
});

test('start keeps an existing loop unless --force is given', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-loop-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = ['--name', 'qa', '--dir', dir];
  assert.equal(JSON.parse(run(['start', ...base])).started, path.join(dir, 'qa.json'));
  run(['fix', ...base, '--id', 'A']);
  const again = JSON.parse(run(['start', ...base]));
  assert.equal(again.exists, path.join(dir, 'qa.json'));
  assert.equal(again.started, undefined);
  assert.equal(again.fixes, 1);
  assert.equal(JSON.parse(run(['status', ...base])).fixes, 1);
  assert.equal(JSON.parse(run(['start', ...base, '--force'])).started, path.join(dir, 'qa.json'));
  assert.equal(JSON.parse(run(['status', ...base])).fixes, 0);
});

test('CLI exits 2 on errors', () => {
  const bad = spawnSync(process.execPath, [script, 'status'], { encoding: 'utf8' });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /qa-loop: missing --name/);
});

test('CLI prints its output when reached through a junction or symlink', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qa-loop-link-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const link = path.join(dir, 'plugin-link');
  fs.symlinkSync(root, link, process.platform === 'win32' ? 'junction' : 'dir');
  // Remove the link itself first, so cleanup can never reach the plugin files.
  t.after(() => fs.rmSync(link, { force: true }));
  const linked = path.join(link, 'skills/debug-root-cause/scripts/qa-loop.ts');
  const state = path.join(dir, 'state');
  const out = spawnSync(process.execPath, [linked, 'start', '--name', 'qa', '--dir', state], { encoding: 'utf8' });
  assert.equal(out.status, 0, out.stderr);
  assert.equal(JSON.parse(out.stdout).started, path.join(state, 'qa.json'));
});
