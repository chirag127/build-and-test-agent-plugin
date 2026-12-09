// ak-build-and-test finish advisor.
// An async Stop hook with asyncRewake. When a turn changed files but shows no
// fresh build, test or lint run and no verifier PASS, it exits 2. Claude Code
// then wakes the session and shows the stderr text as a reminder.
// It never blocks: it runs in the background and only advises.

import fs from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

export interface StopInput {
  session_id?: string;
  transcript_path?: string;
  cwd?: string;
  hook_event_name?: string;
  stop_hook_active?: boolean;
  last_assistant_message?: string;
  background_tasks?: unknown[];
}

interface Block {
  type?: string;
  id?: string;
  name?: string;
  input?: Record<string, unknown>;
  tool_use_id?: string;
  content?: unknown;
  text?: string;
  is_error?: boolean;
}

interface Entry {
  type?: string;
  uuid?: string;
  isSidechain?: boolean;
  isMeta?: boolean;
  message?: { role?: string; content?: unknown };
}

export interface ToolCall {
  id: string;
  name: string;
  input: Record<string, unknown>;
  result?: string;
  isError: boolean;
}

export interface Turn {
  startId: string;
  calls: ToolCall[];
}

export interface Waiver {
  glob: string;
  reason: string;
}

export interface AdvisorState {
  rounds: number;
  lastTurn: string;
}

export type Decision =
  | { action: 'wake'; message: string; state: AdvisorState }
  | { action: 'quiet'; reason: string; state: AdvisorState };

export const EDIT_TOOLS = new Set(['Edit', 'Write', 'MultiEdit', 'NotebookEdit']);
export const SHELL_TOOLS = new Set(['Bash', 'PowerShell']);
export const AGENT_TOOLS = new Set(['Agent', 'Task']);
export const DEFAULT_MAX_ROUNDS = 3;

/**
 * Commands that count as a build, test, lint or type check.
 * Each pattern is anchored: it runs on one simple command after
 * normalizeSegment, so a tool name only counts in command position,
 * never as an argument or a file name (`cat biome.json` is not a check).
 */
export const CHECK_PATTERNS: RegExp[] = [
  /^(npm|pnpm|yarn|bun)\s+(run\s+)?(test|lint|typecheck|type-check|build|check|verify)\b/,
  /^node\s+(\S+\s+)*--test\b/,
  /^(tsc|biome|eslint|ruff|pytest|mypy|pyright|vitest|jest|mocha|stylelint|shellcheck|golangci-lint)(?=\s|$)/,
  /^markdownlint(-cli2)?(?=\s|$)/,
  /^cargo\s+(test|build|check|clippy|nextest)\b/,
  /^go\s+(test|build|vet)\b/,
  /^(make|just|task)\s+(test|lint|check|build|verify)\b/,
  /^gradlew?\s+(\S+\s+)*(test|check|build)\b/,
  /^mvnw?\s+(\S+\s+)*(test|verify|package)\b/,
  /^dotnet\s+(test|build)\b/,
  /^swift\s+(test|build)\b/,
  /^(python3?|py)\s+-m\s+(pytest|unittest|mypy|ruff)\b/,
  /^claude\s+plugin\s+(validate|eval)\b/,
];

/** Wrappers that come before the real command and are skipped. */
const COMMAND_PREFIXES: RegExp[] = [
  /^[({!]\s*/,
  /^(?:if|then|do|else|elif|while|until|time|nice|command|exec|env|sudo)\s+/,
  /^[A-Za-z_]\w*=(?:"[^"]*"|'[^']*'|\S*)\s+/,
  /^timeout\s+(?:-\S+\s+)*\d+(?:\.\d+)?[smhd]?\s+/,
  /^(?:npx|bunx|pnpx)\s+(?:-\S+\s+)*/,
  /^(?:npm|pnpm|yarn)\s+(?:exec|dlx)\s+(?:--\s+)?/,
  /^bun\s+x\s+/,
  /^(?:uv|poetry|pipenv)\s+run\s+(?:--\s+)?/,
];

/** Splits a shell line into simple commands on `&&`, `||`, `;`, `|`, `&` and newlines, outside quotes. */
export function commandSegments(command: string): string[] {
  const out: string[] = [];
  let current = '';
  let quote = '';
  for (let i = 0; i < command.length; i++) {
    const ch = command[i] as string;
    if (quote) {
      current += ch;
      if (ch === quote) quote = '';
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === ';' || ch === '|' || ch === '&' || ch === '\n' || ch === '\r') {
      out.push(current);
      current = '';
      if ((ch === '|' || ch === '&') && command[i + 1] === ch) i++;
    } else {
      current += ch;
    }
  }
  out.push(current);
  return out.map(s => s.trim()).filter(Boolean);
}

/**
 * Strips wrappers (env assignments, timeout, npx and similar runners) and
 * reduces the first word to its bare name, so `./node_modules/.bin/tsc.cmd -p .`
 * becomes `tsc -p .`.
 */
export function normalizeSegment(segment: string): string {
  let s = segment.trim();
  for (let changed = true; changed; ) {
    changed = false;
    for (const prefix of COMMAND_PREFIXES) {
      const next = s.replace(prefix, '');
      if (next !== s) {
        s = next.trim();
        changed = true;
      }
    }
  }
  const m = /^(?:"([^"]*)"|'([^']*)'|(\S+))(.*)$/s.exec(s);
  if (!m) return s;
  const word = m[1] ?? m[2] ?? m[3] ?? '';
  const base = (word.split(/[\\/]/).pop() ?? word).replace(/\.(cmd|exe|bat|ps1)$/i, '');
  return `${base}${m[4] ?? ''}`;
}

/** Markdown that may come before a verdict or an UNTESTED line: quotes, bullets, headings, bold, code. */
const LINE_LEAD = String.raw`^[\s>*#\x60_-]*`;
const VERDICT_LINE = new RegExp(`${LINE_LEAD}VERDICT:\\s*(PASS|FAIL|UNTESTED)\\b`);
const NOT_PASS_ANYWHERE = /VERDICT:\s*(FAIL|UNTESTED)\b/;
/** A claim-to-evidence table row whose last cell (the Result) is FAIL or UNTESTED. */
const NOT_PASS_ROW = /^\s*\|.*\|\s*[*_`]*(FAIL|UNTESTED)[*_`]*\s*\|\s*$/m;
const UNTESTED_LINE = new RegExp(`${LINE_LEAD}(?:VERDICT:\\s*)?UNTESTED\\b`, 'm');

/**
 * The verdict of a verifier report. The report format puts it on the first
 * non-empty line, so a later mention of `VERDICT: PASS` never counts.
 */
export function reportVerdict(report: string): 'PASS' | 'FAIL' | 'UNTESTED' | undefined {
  const first = report.split(/\r?\n/).find(line => line.trim()) ?? '';
  return VERDICT_LINE.exec(first)?.[1] as 'PASS' | 'FAIL' | 'UNTESTED' | undefined;
}

/**
 * True only when the first line says PASS, no FAIL or UNTESTED verdict appears
 * anywhere, and no table row ends with a FAIL or UNTESTED result.
 */
export function isPassReport(report: string): boolean {
  return reportVerdict(report) === 'PASS' && !NOT_PASS_ANYWHERE.test(report) && !NOT_PASS_ROW.test(report);
}

/**
 * True when the message declares UNTESTED: a line that starts with `UNTESTED`
 * or `VERDICT: UNTESTED`. A passing mention such as "Nothing is UNTESTED." does not count.
 */
export function declaresUntested(message: string): boolean {
  return UNTESTED_LINE.test(message);
}

/** Parses JSONL. A partly written last line is skipped, since the transcript may lag. */
export function parseTranscript(text: string): Entry[] {
  const out: Entry[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const value: unknown = JSON.parse(line);
      if (value && typeof value === 'object') out.push(value as Entry);
    } catch {
      // Incomplete line while Claude Code is still writing. Ignore it.
    }
  }
  return out;
}

function blocks(content: unknown): Block[] {
  if (!Array.isArray(content)) return [];
  return content.filter((b): b is Block => typeof b === 'object' && b !== null);
}

/** A real user prompt: a main-thread user entry that is not only tool results. */
export function isPrompt(entry: Entry): boolean {
  if (entry.type !== 'user' || entry.isSidechain || entry.isMeta) return false;
  const content = entry.message?.content;
  if (typeof content === 'string') return true;
  const list = blocks(content);
  return list.length > 0 && !list.some(b => b.type === 'tool_result');
}

function resultText(content: unknown): string {
  if (typeof content === 'string') return content;
  return blocks(content)
    .map(b => (typeof b.text === 'string' ? b.text : ''))
    .join('\n');
}

/** Tool calls since the last user prompt, with their results joined in. */
export function currentTurn(entries: Entry[]): Turn {
  let start = -1;
  for (let i = entries.length - 1; i >= 0; i--) {
    if (isPrompt(entries[i] as Entry)) {
      start = i;
      break;
    }
  }
  const startId = start >= 0 ? (entries[start]?.uuid ?? `index-${start}`) : 'start';
  const calls: ToolCall[] = [];
  const byId = new Map<string, ToolCall>();
  for (const entry of entries.slice(start + 1)) {
    if (entry.isSidechain) continue;
    for (const b of blocks(entry.message?.content)) {
      if (entry.type === 'assistant' && b.type === 'tool_use' && typeof b.name === 'string') {
        const call: ToolCall = { id: b.id ?? '', name: b.name, input: b.input ?? {}, isError: false };
        calls.push(call);
        if (call.id) byId.set(call.id, call);
      } else if (entry.type === 'user' && b.type === 'tool_result' && b.tool_use_id) {
        const call = byId.get(b.tool_use_id);
        if (call) {
          call.result = resultText(b.content);
          call.isError = b.is_error === true;
        }
      }
    }
  }
  return { startId, calls };
}

export function editedFiles(turn: Turn): string[] {
  const files = new Set<string>();
  for (const call of turn.calls) {
    if (!EDIT_TOOLS.has(call.name)) continue;
    const file = call.input.file_path ?? call.input.notebook_path;
    if (typeof file === 'string' && file) files.add(file);
  }
  return [...files];
}

export function isCheckCommand(command: string, extra?: RegExp): boolean {
  if (extra?.test(command)) return true;
  return commandSegments(command)
    .map(normalizeSegment)
    .some(segment => CHECK_PATTERNS.some(p => p.test(segment)));
}

/** True when a check command ran in this turn and produced a result. */
export function hasCheckRun(turn: Turn, extra?: RegExp): boolean {
  return turn.calls.some(
    c =>
      SHELL_TOOLS.has(c.name) &&
      c.result !== undefined &&
      typeof c.input.command === 'string' &&
      isCheckCommand(c.input.command, extra),
  );
}

/** True when a subagent (such as ak-build-and-test:verifier) returned a report whose first line is VERDICT: PASS. */
export function hasVerifierPass(turn: Turn): boolean {
  return turn.calls.some(c => AGENT_TOOLS.has(c.name) && c.result !== undefined && isPassReport(c.result));
}

/** Waiver lines look like: - `docs/**` -- docs only, no checks */
export function parseWaivers(text: string): Waiver[] {
  const out: Waiver[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*[-*]\s+`?([^`\s]+)`?\s+--\s+(\S.*)$/.exec(line);
    if (m?.[1] && m[2]) out.push({ glob: m[1], reason: m[2].trim() });
  }
  return out;
}

function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}

export function isWaived(file: string, projectDir: string, waivers: Waiver[]): boolean {
  const abs = toPosix(path.resolve(projectDir, file));
  const rel = toPosix(path.relative(projectDir, path.resolve(projectDir, file)));
  const candidates = rel.startsWith('..') ? [abs] : [rel, abs];
  return waivers.some(w => candidates.some(c => path.posix.matchesGlob(c, toPosix(w.glob))));
}

export interface DecideArgs {
  turn: Turn;
  lastMessage: string;
  projectDir: string;
  waivers: Waiver[];
  state: AdvisorState;
  maxRounds: number;
  extraPattern?: RegExp;
  backgroundTasks: number;
}

export function decide(a: DecideArgs): Decision {
  const keep = a.state;
  const files = editedFiles(a.turn);
  if (files.length === 0) return { action: 'quiet', reason: 'no-edits', state: keep };
  const reset = { rounds: 0, lastTurn: a.turn.startId };
  if (hasVerifierPass(a.turn)) return { action: 'quiet', reason: 'verifier-pass', state: reset };
  if (hasCheckRun(a.turn, a.extraPattern)) return { action: 'quiet', reason: 'check-run', state: reset };
  if (declaresUntested(a.lastMessage)) return { action: 'quiet', reason: 'untested-declared', state: reset };
  if (a.backgroundTasks > 0) return { action: 'quiet', reason: 'background-tasks', state: keep };
  const open = files.filter(f => !isWaived(f, a.projectDir, a.waivers));
  if (open.length === 0) return { action: 'quiet', reason: 'waived', state: keep };
  if (a.state.lastTurn === a.turn.startId && a.state.rounds > 0) {
    return { action: 'quiet', reason: 'already-reminded', state: keep };
  }
  if (a.state.rounds >= a.maxRounds) return { action: 'quiet', reason: 'round-cap', state: keep };
  const round = a.state.rounds + 1;
  const shown = open
    .slice(0, 5)
    .map(f => toPosix(path.relative(a.projectDir, path.resolve(a.projectDir, f))))
    .join(', ');
  const more = open.length > 5 ? ` and ${open.length - 5} more` : '';
  const message = [
    `ak-build-and-test finish advisor (reminder ${round} of ${a.maxRounds}).`,
    `This turn changed ${open.length} file(s): ${shown}${more}.`,
    'It shows no fresh build, test or lint run and no verifier VERDICT: PASS.',
    "Before you call the work done, run the repo's checks and quote the real output,",
    'or delegate to the ak-build-and-test:verifier agent.',
    'If a check cannot run, start a line with UNTESTED and say why.',
    'To waive paths, list them in .claude/verify-waivers.md (see the ak-build-and-test:verify-before-done skill).',
  ].join('\n');
  return { action: 'wake', message, state: { rounds: round, lastTurn: a.turn.startId } };
}

export function readWaivers(files: string[]): Waiver[] {
  const out: Waiver[] = [];
  for (const file of files) {
    if (fs.existsSync(file)) out.push(...parseWaivers(fs.readFileSync(file, 'utf8')));
  }
  return out;
}

export function statePath(dataDir: string, sessionId: string): string {
  const safe = sessionId.replace(/[^A-Za-z0-9_-]/g, '-') || 'unknown';
  return path.join(dataDir, 'finish-advisor', `${safe}.json`);
}

export function readState(file: string): AdvisorState {
  if (!fs.existsSync(file)) return { rounds: 0, lastTurn: '' };
  const value = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<AdvisorState>;
  return {
    rounds: typeof value.rounds === 'number' ? value.rounds : 0,
    lastTurn: typeof value.lastTurn === 'string' ? value.lastTurn : '',
  };
}

export function maxRoundsFrom(value: string | undefined): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 1 ? n : DEFAULT_MAX_ROUNDS;
}

async function readStdin(): Promise<string> {
  const chunks: Buffer[] = [];
  for await (const chunk of process.stdin) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString('utf8');
}

/** Returns the process exit code: 0 quiet, 1 error, 2 wake. */
export async function run(raw: string, env: NodeJS.ProcessEnv): Promise<{ code: number; stderr: string }> {
  if (env.CLAUDE_PLUGIN_OPTION_ENABLED === 'false') return { code: 0, stderr: '' };
  let input: StopInput;
  try {
    input = JSON.parse(raw) as StopInput;
  } catch (err) {
    return { code: 1, stderr: `ak-build-and-test finish advisor: hook input is not JSON: ${String(err)}\n` };
  }
  const dataDir = env.CLAUDE_PLUGIN_DATA;
  if (!dataDir) return { code: 1, stderr: 'ak-build-and-test finish advisor: CLAUDE_PLUGIN_DATA is not set.\n' };
  let extraPattern: RegExp | undefined;
  const pattern = env.CLAUDE_PLUGIN_OPTION_CHECK_PATTERN;
  if (pattern) {
    try {
      extraPattern = new RegExp(pattern);
    } catch (err) {
      return {
        code: 1,
        stderr: `ak-build-and-test finish advisor: check_pattern is not a valid regex: ${String(err)}\n`,
      };
    }
  }
  const settle = Number(env.AK_FINISH_ADVISOR_SETTLE_MS ?? '1500');
  if (settle > 0) await sleep(settle);
  const transcript = input.transcript_path;
  if (!transcript || !fs.existsSync(transcript)) return { code: 0, stderr: '' };
  const turn = currentTurn(parseTranscript(fs.readFileSync(transcript, 'utf8')));
  const projectDir = env.CLAUDE_PROJECT_DIR || input.cwd || process.cwd();
  const waivers = readWaivers([
    path.join(projectDir, '.claude', 'verify-waivers.md'),
    path.join(dataDir, 'waivers.md'),
  ]);
  const file = statePath(dataDir, input.session_id ?? 'unknown');
  const state = readState(file);
  const decision = decide({
    turn,
    lastMessage: input.last_assistant_message ?? '',
    projectDir,
    waivers,
    state,
    maxRounds: maxRoundsFrom(env.CLAUDE_PLUGIN_OPTION_MAX_ROUNDS),
    extraPattern,
    backgroundTasks: Array.isArray(input.background_tasks) ? input.background_tasks.length : 0,
  });
  if (decision.state.rounds !== state.rounds || decision.state.lastTurn !== state.lastTurn) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(decision.state));
  }
  if (decision.action === 'wake') return { code: 2, stderr: `${decision.message}\n` };
  return { code: 0, stderr: '' };
}

if (import.meta.main) {
  const raw = await readStdin();
  try {
    const { code, stderr } = await run(raw, process.env);
    if (stderr) process.stderr.write(stderr);
    process.exitCode = code;
  } catch (err) {
    process.stderr.write(
      `ak-build-and-test finish advisor failed: ${err instanceof Error ? err.message : String(err)}\n`,
    );
    process.exitCode = 1;
  }
}
