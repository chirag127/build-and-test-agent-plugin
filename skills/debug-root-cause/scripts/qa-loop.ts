// QA fix-loop counter for the debug-root-cause skill.
// Rules: a failed fix gets 1 retry, then it is reverted and deferred.
// The loop stops after 2 reverts or 50 fixes. Every 5 fixes and after any revert, self-review.
// Usage: node qa-loop.ts <start|fix|result|status> --name <loop> [--id <issue>] [--outcome pass|fail] [--force]
// `start` keeps an existing loop and its counts; pass --force to reset it on purpose.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

export const MAX_FIXES = 50;
export const MAX_REVERTS = 2;
export const RETRIES = 1;
export const CHECKPOINT_EVERY = 5;

export interface Item {
  attempts: number;
  failures: number;
  status: 'open' | 'fixed' | 'deferred';
}

export interface State {
  fixes: number;
  reverts: number;
  stopped: string | null;
  items: Record<string, Item>;
}

export type Action = 'apply' | 'skip' | 'keep' | 'retry' | 'revert' | 'stop';

export interface Verdict {
  action: Action;
  stop: boolean;
  checkpoint: boolean;
  reason: string;
  fixes: number;
  reverts: number;
  /** Other issues whose failed fix must be reverted now, because the loop stopped before their retry. */
  revert?: string[];
}

export function emptyState(): State {
  return { fixes: 0, reverts: 0, stopped: null, items: {} };
}

/** Own items only, so ids such as `constructor` or `toString` never hit Object.prototype. */
function getItem(state: State, id: string): Item | undefined {
  return Object.hasOwn(state.items, id) ? state.items[id] : undefined;
}

function verdict(state: State, action: Action, reason: string, checkpoint = false): Verdict {
  return {
    action,
    stop: state.stopped !== null,
    checkpoint,
    reason,
    fixes: state.fixes,
    reverts: state.reverts,
  };
}

/**
 * Once the loop stops, an open issue whose last fix failed can never get its
 * retry. Defer it and count the revert, so its failed fix is undone and it
 * shows up in the report. Returns the ids it deferred.
 */
function settle(state: State): string[] {
  const out: string[] = [];
  for (const [id, item] of Object.entries(state.items)) {
    if (item.status === 'open' && item.failures > 0 && item.attempts === item.failures) {
      item.status = 'deferred';
      state.reverts += 1;
      out.push(id);
    }
  }
  return out;
}

function stopVerdict(state: State, id: string): Verdict {
  const stopped = state.stopped ?? '';
  const pending = settle(state);
  if (pending.length === 0) return verdict(state, 'stop', stopped);
  const others = pending.filter(p => p !== id);
  const v = pending.includes(id)
    ? verdict(state, 'revert', `${stopped}; revert this run's failed fix for ${id}, keep the evidence, defer it`, true)
    : verdict(state, 'stop', `${stopped}; revert this run's failed fix for ${others.join(', ')}, then stop`, true);
  if (others.length > 0) v.revert = others;
  return v;
}

/** Call before applying a fix (a first try or a retry) for issue `id`. */
export function applyFix(state: State, id: string): Verdict {
  if (!state.stopped && state.fixes >= MAX_FIXES) state.stopped = `hard cap of ${MAX_FIXES} fixes reached`;
  if (state.stopped) return stopVerdict(state, id);
  const item = getItem(state, id) ?? { attempts: 0, failures: 0, status: 'open' };
  state.items[id] = item;
  if (item.status !== 'open') return verdict(state, 'skip', `issue ${id} is already ${item.status}`);
  if (item.attempts > item.failures) {
    return verdict(state, 'skip', `issue ${id} has a fix awaiting its result; record the result first`);
  }
  item.attempts += 1;
  state.fixes += 1;
  const checkpoint = state.fixes % CHECKPOINT_EVERY === 0;
  return verdict(state, 'apply', `fix ${state.fixes}/${MAX_FIXES} for issue ${id}`, checkpoint);
}

/** Call after re-testing the fix for issue `id`. */
export function applyResult(state: State, id: string, outcome: 'pass' | 'fail'): Verdict {
  const item = getItem(state, id);
  if (!item || item.attempts <= item.failures || item.status !== 'open') {
    throw new Error(`no pending fix for issue ${id}; call fix first`);
  }
  if (outcome === 'pass') {
    item.status = 'fixed';
    return verdict(state, 'keep', `issue ${id} fixed; commit the fix with its regression test`);
  }
  item.failures += 1;
  // No retry is possible once the loop stopped or the fix cap is used up.
  if (!state.stopped && state.fixes >= MAX_FIXES) state.stopped = `hard cap of ${MAX_FIXES} fixes reached`;
  if (item.failures <= RETRIES && !state.stopped) {
    return verdict(state, 'retry', `issue ${id} failed re-test; ${RETRIES} retry allowed`);
  }
  item.status = 'deferred';
  state.reverts += 1;
  if (!state.stopped && state.reverts >= MAX_REVERTS) state.stopped = `${MAX_REVERTS} reverts reached`;
  if (!state.stopped) {
    return verdict(state, 'revert', `revert this run's fix for ${id}, keep the regression evidence, defer it`, true);
  }
  const others = settle(state);
  const v = verdict(
    state,
    'revert',
    `${state.stopped}; revert this run's fix for ${id}, keep the regression evidence, then stop`,
    true,
  );
  if (others.length > 0) v.revert = others;
  return v;
}

function usable(value: string | undefined): string | undefined {
  // Empty, or an unsubstituted ${VAR} placeholder, means the host did not fill it in.
  return value?.trim() && !value.includes('${') ? value : undefined;
}

/** State directory: --dir, else <--data>/qa-loops, else CLAUDE_PLUGIN_DATA/qa-loops, else the OS temp dir. */
export function resolveDir(
  dir: string | undefined,
  data: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const explicit = usable(dir);
  if (explicit) return explicit;
  const base = usable(data) ?? usable(env.CLAUDE_PLUGIN_DATA);
  if (base) return path.join(base, 'qa-loops');
  return path.join(os.tmpdir(), 'ak-build-and-test', 'qa-loops');
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

function checkName(kind: string, value: string | undefined): string {
  if (!value) throw new Error(`missing --${kind}`);
  if (!NAME.test(value))
    throw new Error(`invalid --${kind} "${value}": use 1-80 letters, digits, dot, dash or underscore`);
  return value;
}

function load(file: string): State {
  if (!fs.existsSync(file)) return emptyState();
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as State;
  } catch {
    throw new Error(`${file}: state is not valid JSON`);
  }
}

function save(file: string, state: State): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(state, null, 2)}\n`);
}

export function run(argv: string[], env: NodeJS.ProcessEnv = process.env): string {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      dir: { type: 'string' },
      data: { type: 'string' },
      id: { type: 'string' },
      outcome: { type: 'string' },
      force: { type: 'boolean' },
    },
  });
  const command = positionals[0];
  const name = checkName('name', values.name);
  const file = path.join(resolveDir(values.dir, values.data, env), `${name}.json`);

  switch (command) {
    case 'start': {
      // A second start (for example after compaction) must not reset the caps.
      if (fs.existsSync(file) && !values.force) {
        const state = load(file);
        return JSON.stringify({ exists: file, fixes: state.fixes, reverts: state.reverts, stopped: state.stopped });
      }
      const state = emptyState();
      save(file, state);
      return JSON.stringify({ started: file, maxFixes: MAX_FIXES, maxReverts: MAX_REVERTS });
    }
    case 'fix': {
      const state = load(file);
      const result = applyFix(state, checkName('id', values.id));
      save(file, state);
      return JSON.stringify(result);
    }
    case 'result': {
      const outcome = values.outcome;
      if (outcome !== 'pass' && outcome !== 'fail') throw new Error('--outcome must be pass or fail');
      const state = load(file);
      const result = applyResult(state, checkName('id', values.id), outcome);
      save(file, state);
      return JSON.stringify(result);
    }
    case 'status': {
      const state = load(file);
      const byStatus = (status: Item['status']) =>
        Object.entries(state.items)
          .filter(([, item]) => item.status === status)
          .map(([id]) => id);
      return JSON.stringify({
        fixes: state.fixes,
        reverts: state.reverts,
        stopped: state.stopped,
        fixed: byStatus('fixed'),
        deferred: byStatus('deferred'),
        open: byStatus('open'),
      });
    }
    default:
      throw new Error(`unknown command "${command ?? ''}": use start, fix, result or status`);
  }
}

// import.meta.main is true when Node runs this file directly, even through a symlink or junction.
if (import.meta.main) {
  try {
    process.stdout.write(`${run(process.argv.slice(2))}\n`);
  } catch (err) {
    process.stderr.write(`qa-loop: ${(err as Error).message}\n`);
    process.exitCode = 2;
  }
}
