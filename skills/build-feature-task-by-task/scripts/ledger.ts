// Build ledger for the build-feature-task-by-task skill. One JSONL file per plan.
// The ledger survives context compaction. With `git log` it is the recovery map.
// Usage: node ledger.ts <init|task|ruling|round|show|path> --plan <name> [options]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseArgs } from 'node:util';

/** Fix-loop rounds 1..RESUME_ROUNDS resume the same implementer. */
export const RESUME_ROUNDS = 3;
/** Rounds RESUME_ROUNDS+1..MAX_ROUNDS start a fresh, stronger implementer. Later rounds park. */
export const MAX_ROUNDS = 5;

export const STATUSES = [
  'todo',
  'dispatched',
  'DONE',
  'DONE_WITH_CONCERNS',
  'NEEDS_CONTEXT',
  'BLOCKED',
  'review-clean',
  'review-findings',
  'parked',
  'complete',
] as const;
export type Status = (typeof STATUSES)[number];
export type RoundAction = 'resume' | 'fresh-stronger' | 'park';

export interface Entry {
  at: string;
  kind: 'init' | 'task' | 'ruling' | 'round';
  task?: string;
  status?: Status;
  text?: string;
  round?: number;
  action?: RoundAction;
}

const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/;

function usable(value: string | undefined): string | undefined {
  // Empty, or an unsubstituted ${VAR} placeholder, means the host did not fill it in.
  return value?.trim() && !value.includes('${') ? value : undefined;
}

/** Ledger directory: --dir, else <--data>/ledgers, else CLAUDE_PLUGIN_DATA/ledgers, else the OS temp dir. */
export function resolveDir(
  dir: string | undefined,
  data: string | undefined,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const explicit = usable(dir);
  if (explicit) return explicit;
  const base = usable(data) ?? usable(env.CLAUDE_PLUGIN_DATA);
  if (base) return path.join(base, 'ledgers');
  return path.join(os.tmpdir(), 'ak-build-and-test', 'ledgers');
}

export function checkName(kind: string, value: string): string {
  if (!NAME.test(value))
    throw new Error(`invalid ${kind} "${value}": use 1-80 letters, digits, dot, dash or underscore`);
  return value;
}

export function ledgerPath(dir: string, plan: string): string {
  return path.join(dir, `${checkName('plan name', plan)}.jsonl`);
}

export function readEntries(file: string): Entry[] {
  if (!fs.existsSync(file)) return [];
  const out: Entry[] = [];
  const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
  lines.forEach((line, i) => {
    if (!line.trim()) return;
    try {
      out.push(JSON.parse(line) as Entry);
    } catch {
      throw new Error(`${file}:${i + 1}: line is not valid JSON`);
    }
  });
  return out;
}

export function appendEntry(file: string, entry: Entry): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, `${JSON.stringify(entry)}\n`);
}

export function roundAction(round: number): RoundAction {
  if (round <= RESUME_ROUNDS) return 'resume';
  if (round <= MAX_ROUNDS) return 'fresh-stronger';
  return 'park';
}

export function nextRound(entries: Entry[], task: string): { round: number; action: RoundAction } {
  const done = entries.filter(e => e.kind === 'round' && e.task === task).length;
  const round = done + 1;
  return { round, action: roundAction(round) };
}

export function formatRuling(decision: string, why: string, cost: string): string {
  const parts = { decision, why, cost };
  for (const [key, value] of Object.entries(parts)) {
    if (!value.trim()) throw new Error(`ruling needs a non-empty --${key}`);
  }
  return `Ruling: ${decision.trim()} - ${why.trim()} - ${cost.trim()}`;
}

export interface TaskView {
  task: string;
  status: Status;
  rounds: number;
}

export function summarize(entries: Entry[]): { tasks: TaskView[]; rulings: string[] } {
  const tasks = new Map<string, TaskView>();
  const rulings: string[] = [];
  for (const e of entries) {
    if (e.kind === 'ruling' && e.text) rulings.push(e.task ? `[${e.task}] ${e.text}` : e.text);
    if (!e.task) continue;
    const view = tasks.get(e.task) ?? { task: e.task, status: 'todo', rounds: 0 };
    if (e.kind === 'task' && e.status) view.status = e.status;
    if (e.kind === 'round') view.rounds += 1;
    tasks.set(e.task, view);
  }
  return { tasks: [...tasks.values()], rulings };
}

export function render(plan: string, entries: Entry[]): string {
  const { tasks, rulings } = summarize(entries);
  const lines = [`# Ledger: ${plan}`, '', '## Tasks', ''];
  if (tasks.length === 0) lines.push('No tasks yet.');
  else {
    lines.push('| Task | Status | Fix rounds |', '| --- | --- | --- |');
    for (const t of tasks) lines.push(`| ${t.task} | ${t.status} | ${t.rounds} |`);
  }
  lines.push('', '## Rulings', '');
  if (rulings.length === 0) lines.push('No rulings yet.');
  else for (const r of rulings) lines.push(`- ${r}`);
  return lines.join('\n');
}

function required(value: string | undefined, flag: string): string {
  if (!value) throw new Error(`missing --${flag}`);
  return value;
}

export function run(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
  now = () => new Date().toISOString(),
): string {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      plan: { type: 'string' },
      dir: { type: 'string' },
      data: { type: 'string' },
      task: { type: 'string' },
      status: { type: 'string' },
      decision: { type: 'string' },
      why: { type: 'string' },
      cost: { type: 'string' },
      note: { type: 'string' },
    },
  });
  const command = positionals[0];
  const plan = required(values.plan, 'plan');
  const file = ledgerPath(resolveDir(values.dir, values.data, env), plan);
  const entries = readEntries(file);

  switch (command) {
    case 'init': {
      if (entries.length > 0) return `exists: ${file}`;
      appendEntry(file, { at: now(), kind: 'init', text: values.note ?? '' });
      return `created: ${file}`;
    }
    case 'task': {
      const task = checkName('task id', required(values.task, 'task'));
      const status = required(values.status, 'status');
      if (!(STATUSES as readonly string[]).includes(status)) {
        throw new Error(`invalid --status "${status}": use one of ${STATUSES.join(', ')}`);
      }
      appendEntry(file, { at: now(), kind: 'task', task, status: status as Status, text: values.note });
      return `task ${task} -> ${status}`;
    }
    case 'ruling': {
      const text = formatRuling(
        required(values.decision, 'decision'),
        required(values.why, 'why'),
        required(values.cost, 'cost'),
      );
      const task = values.task ? checkName('task id', values.task) : undefined;
      appendEntry(file, { at: now(), kind: 'ruling', task, text });
      return text;
    }
    case 'round': {
      const task = checkName('task id', required(values.task, 'task'));
      const { round, action } = nextRound(entries, task);
      appendEntry(file, { at: now(), kind: 'round', task, round, action, text: values.note });
      const advice: Record<RoundAction, string> = {
        resume: 'Resume the same implementer with the findings.',
        'fresh-stronger': 'Start a fresh implementer on a stronger model (opus) with a new brief and the findings.',
        park: 'Round cap reached. Park the open findings and record a ruling.',
      };
      return JSON.stringify({ task, round, maxRounds: MAX_ROUNDS, action, advice: advice[action] });
    }
    case 'show':
      return render(plan, entries);
    case 'path':
      return file;
    default:
      throw new Error(`unknown command "${command ?? ''}": use init, task, ruling, round, show or path`);
  }
}

// import.meta.main is true when Node runs this file directly, even through a symlink or junction.
if (import.meta.main) {
  try {
    process.stdout.write(`${run(process.argv.slice(2))}\n`);
  } catch (err) {
    process.stderr.write(`ledger: ${(err as Error).message}\n`);
    process.exitCode = 2;
  }
}
