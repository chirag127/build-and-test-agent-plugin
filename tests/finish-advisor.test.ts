// Behavior tests for the finish advisor hook, as units and as a spawned process.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  currentTurn,
  decide,
  declaresUntested,
  hasCheckRun,
  isCheckCommand,
  isPassReport,
  isWaived,
  maxRoundsFrom,
  parseTranscript,
  parseWaivers,
  reportVerdict,
  run,
  statePath,
} from '../hooks/scripts/finish-advisor.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const script = path.join(root, 'hooks', 'scripts', 'finish-advisor.ts');
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'finish-advisor-test-'));
after(() => fs.rmSync(tmpRoot, { recursive: true, force: true }));

let seq = 0;
const prompt = (text: string) => ({ type: 'user', uuid: `p${++seq}`, message: { role: 'user', content: text } });
const use = (id: string, name: string, input: Record<string, unknown>) => ({
  type: 'assistant',
  uuid: `a${++seq}`,
  message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] },
});
const result = (id: string, content: unknown) => ({
  type: 'user',
  uuid: `r${++seq}`,
  message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] },
});
const say = (text: string) => ({
  type: 'assistant',
  uuid: `a${++seq}`,
  message: { role: 'assistant', content: [{ type: 'text', text }] },
});

function jsonl(entries: unknown[]): string {
  return `${entries.map(e => JSON.stringify(e)).join('\n')}\n`;
}

function workspace() {
  const dir = fs.mkdtempSync(path.join(tmpRoot, 'ws-'));
  const project = path.join(dir, 'project');
  const data = path.join(dir, 'data');
  fs.mkdirSync(project, { recursive: true });
  return { dir, project, data };
}

function stopInput(transcript: string, project: string, extra: Record<string, unknown> = {}) {
  return JSON.stringify({
    session_id: 'sess-1',
    transcript_path: transcript,
    cwd: project,
    hook_event_name: 'Stop',
    stop_hook_active: false,
    last_assistant_message: 'Done.',
    background_tasks: [],
    ...extra,
  });
}

function envFor(data: string, project: string, extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  return { CLAUDE_PLUGIN_DATA: data, CLAUDE_PROJECT_DIR: project, AK_FINISH_ADVISOR_SETTLE_MS: '0', ...extra };
}

const editOnly = (project: string) => [
  prompt('add a feature'),
  use('t1', 'Edit', { file_path: path.join(project, 'src', 'a.ts') }),
  result('t1', 'ok'),
  say('Done.'),
];

test('parseTranscript skips a partly written last line', () => {
  const text = `${JSON.stringify(prompt('hi'))}\n{"type":"assis`;
  assert.equal(parseTranscript(text).length, 1);
});

test('currentTurn starts at the last real prompt and joins results', () => {
  const entries = parseTranscript(
    jsonl([
      prompt('first'),
      use('x', 'Write', { file_path: 'old.ts' }),
      result('x', 'ok'),
      prompt('second'),
      use('y', 'Bash', { command: 'npm test' }),
      result('y', [{ type: 'text', text: 'pass 3' }]),
    ]),
  );
  const turn = currentTurn(entries);
  assert.equal(turn.calls.length, 1);
  assert.equal(turn.calls[0]?.name, 'Bash');
  assert.equal(turn.calls[0]?.result, 'pass 3');
});

test('currentTurn ignores sidechain and meta entries', () => {
  const entries = parseTranscript(
    jsonl([
      prompt('task'),
      use('e', 'Edit', { file_path: 'a.ts' }),
      { ...prompt('subagent prompt'), isSidechain: true },
      { ...prompt('caveat'), isMeta: true },
    ]),
  );
  assert.equal(currentTurn(entries).calls.length, 1);
});

test('isCheckCommand knows common build, test and lint commands', () => {
  for (const cmd of [
    'npm test',
    'npm run lint',
    'pnpm typecheck',
    'node --test tests/*.test.ts',
    'timeout 600 npm test',
    'npx tsc --noEmit',
    'cargo test',
    'go vet ./...',
    'python -m pytest -q',
    './gradlew build',
    'claude plugin validate .',
    'cd sub && npm test',
    'git status; tsc --noEmit',
    'timeout 600 npm test 2>&1 | tail -5',
    'CI=1 npx vitest run',
    'pnpm exec biome check .',
    'uv run pytest -q',
    'poetry run mypy src',
    './node_modules/.bin/eslint .',
    'npx -y markdownlint-cli2 "**/*.md"',
    'npm ci || cargo build',
  ]) {
    assert.ok(isCheckCommand(cmd), cmd);
  }
  for (const cmd of [
    'git status',
    'ls -la',
    'cat package.json',
    'npm install',
    'cat biome.json',
    'git diff -- biome.json',
    'git diff -- tsconfig.json',
    'npm install -D eslint',
    'cat jest.config.js',
    'cat pytest.ini',
    'rg pytest src',
    'echo tsc',
    'git show HEAD:ruff.toml',
    'echo "run npm test later"',
    'git commit -m "fix; npm test"',
  ]) {
    assert.ok(!isCheckCommand(cmd), cmd);
  }
  assert.ok(isCheckCommand('./scripts/ci.sh', /ci\.sh/));
});

test('a check without a result does not count', () => {
  const turn = currentTurn(parseTranscript(jsonl([prompt('x'), use('b', 'Bash', { command: 'npm test' })])));
  assert.equal(hasCheckRun(turn), false);
});

test('parseWaivers needs a glob and a reason', () => {
  const w = parseWaivers('- `docs/**` -- prose only\n- CHANGELOG.md -- notes\n- nothing-here\n* `*.txt` --   \n');
  assert.deepEqual(w, [
    { glob: 'docs/**', reason: 'prose only' },
    { glob: 'CHANGELOG.md', reason: 'notes' },
  ]);
});

test('isWaived matches relative and absolute paths', () => {
  const project = path.join(tmpRoot, 'proj');
  const waivers = parseWaivers('- `docs/**` -- prose');
  assert.ok(isWaived(path.join(project, 'docs', 'a', 'b.md'), project, waivers));
  assert.ok(isWaived('docs/x.md', project, waivers));
  assert.ok(!isWaived(path.join(project, 'src', 'x.ts'), project, waivers));
});

test('maxRoundsFrom falls back to 3 for bad values', () => {
  assert.equal(maxRoundsFrom(undefined), 3);
  assert.equal(maxRoundsFrom('0'), 3);
  assert.equal(maxRoundsFrom('abc'), 3);
  assert.equal(maxRoundsFrom('5'), 5);
});

test('decide wakes once per turn and stops at the cap', () => {
  const project = path.join(tmpRoot, 'p2');
  const base = {
    lastMessage: 'Done.',
    projectDir: project,
    waivers: [],
    maxRounds: 3,
    backgroundTasks: 0,
  };
  const turnA = currentTurn(parseTranscript(jsonl(editOnly(project))));
  const first = decide({ ...base, turn: turnA, state: { rounds: 0, lastTurn: '' } });
  assert.equal(first.action, 'wake');
  const again = decide({ ...base, turn: turnA, state: first.state });
  assert.equal(again.action, 'quiet');
  assert.equal(again.action === 'quiet' && again.reason, 'already-reminded');
  const capped = decide({ ...base, turn: turnA, state: { rounds: 3, lastTurn: 'other' } });
  assert.equal(capped.action === 'quiet' && capped.reason, 'round-cap');
});

test('decide resets the round count after a verified turn', () => {
  const project = path.join(tmpRoot, 'p3');
  const turn = currentTurn(
    parseTranscript(
      jsonl([
        prompt('x'),
        use('e', 'Write', { file_path: path.join(project, 'a.ts') }),
        result('e', 'ok'),
        use('v', 'Agent', { subagent_type: 'ak-build-and-test:verifier', prompt: 'check' }),
        result('v', [{ type: 'text', text: 'VERDICT: PASS\n| 1 | tests | npm test exit 0 | PASS |' }]),
      ]),
    ),
  );
  const d = decide({
    turn,
    lastMessage: '',
    projectDir: project,
    waivers: [],
    state: { rounds: 2, lastTurn: 'old' },
    maxRounds: 3,
    backgroundTasks: 0,
  });
  assert.equal(d.action === 'quiet' && d.reason, 'verifier-pass');
  assert.equal(d.state.rounds, 0);
});

test('a verifier FAIL is not evidence', () => {
  const project = path.join(tmpRoot, 'p4');
  const turn = currentTurn(
    parseTranscript(
      jsonl([
        prompt('x'),
        use('e', 'Edit', { file_path: path.join(project, 'a.ts') }),
        result('e', 'ok'),
        use('v', 'Agent', { subagent_type: 'verifier' }),
        result('v', 'VERDICT: FAIL'),
      ]),
    ),
  );
  const d = decide({
    turn,
    lastMessage: 'All good',
    projectDir: project,
    waivers: [],
    state: { rounds: 0, lastTurn: '' },
    maxRounds: 3,
    backgroundTasks: 0,
  });
  assert.equal(d.action, 'wake');
});

const verifierTurn = (project: string, report: string) =>
  currentTurn(
    parseTranscript(
      jsonl([
        prompt('x'),
        use('e', 'Edit', { file_path: path.join(project, 'src', 'a.ts') }),
        result('e', 'ok'),
        use('v', 'Agent', { subagent_type: 'ak-build-and-test:verifier' }),
        result('v', [{ type: 'text', text: report }]),
      ]),
    ),
  );

const FAIL_THEN_PASS = 'VERDICT: FAIL\nLint fails. It becomes VERDICT: PASS once src/a.ts:3 is fixed.';

test('a FAIL report that later mentions VERDICT: PASS is not a pass', () => {
  const project = path.join(tmpRoot, 'p6');
  const d = decide({
    turn: verifierTurn(project, FAIL_THEN_PASS),
    lastMessage: 'Done.',
    projectDir: project,
    waivers: [],
    state: { rounds: 1, lastTurn: 'old' },
    maxRounds: 3,
    backgroundTasks: 0,
  });
  assert.equal(d.action, 'wake');
  assert.equal(d.state.rounds, 2);
});

test('reportVerdict reads only the first non-empty line', () => {
  assert.equal(reportVerdict('\n\nVERDICT: PASS\n| 1 | ok |'), 'PASS');
  assert.equal(reportVerdict('**VERDICT: PASS**'), 'PASS');
  assert.equal(reportVerdict(FAIL_THEN_PASS), 'FAIL');
  assert.equal(reportVerdict('VERDICT: UNTESTED\nno browser'), 'UNTESTED');
  assert.equal(reportVerdict('Summary first.\nVERDICT: PASS'), undefined);
  assert.equal(isPassReport('VERDICT: PASS\nAll rows pass.'), true);
  assert.equal(isPassReport(FAIL_THEN_PASS), false);
  assert.equal(isPassReport('Summary first.\nVERDICT: PASS'), false);
  assert.equal(isPassReport('VERDICT: PASS\nRow 3 was VERDICT: FAIL before the fix.'), false);
});

test('a PASS report with a FAIL or UNTESTED table row is not a pass', () => {
  assert.equal(isPassReport('VERDICT: PASS\n| 1 | Lint is clean | npm run lint exit 1 | FAIL |'), false);
  assert.equal(isPassReport('VERDICT: PASS\n| 1 | Security reviewed | No reviewer ran | UNTESTED |'), false);
  assert.equal(isPassReport('VERDICT: PASS\n| 1 | Lint | exit 1 | **FAIL** |\n'), false);
  assert.equal(
    isPassReport('VERDICT: PASS\r\n| 1 | Tests | exit 0 | PASS |\r\n| 2 | Lint | exit 1 | FAIL |\r\n'),
    false,
  );
  assert.equal(isPassReport('VERDICT: PASS\n| # | Claim | Evidence | Result |\n| 1 | Tests | exit 0 | PASS |'), true);
  assert.equal(isPassReport('VERDICT: PASS\n| 1 | No FAIL rows left | grep FAIL: none | PASS |'), true);
});

test('decide: a PASS report with a FAIL row still wakes', () => {
  const project = path.join(tmpRoot, 'p8');
  const d = decide({
    turn: verifierTurn(project, 'VERDICT: PASS\n| 1 | Lint is clean | npm run lint exit 1 | FAIL |'),
    lastMessage: 'Done.',
    projectDir: project,
    waivers: [],
    state: { rounds: 0, lastTurn: '' },
    maxRounds: 3,
    backgroundTasks: 0,
  });
  assert.equal(d.action, 'wake');
});

test('declaresUntested needs a real declaration, not a mention', () => {
  assert.equal(declaresUntested('UNTESTED: no test runner here.'), true);
  assert.equal(declaresUntested('Changed a.ts.\nUNTESTED: lint, biome is not installed.'), true);
  assert.equal(declaresUntested('- UNTESTED: no browser'), true);
  assert.equal(declaresUntested('VERDICT: UNTESTED'), true);
  assert.equal(declaresUntested('Done. Nothing is UNTESTED.'), false);
  assert.equal(declaresUntested('All checks ran, so no step is UNTESTED.'), false);
});

test('decide: a mention of UNTESTED does not silence the advisor or reset the count', () => {
  const project = path.join(tmpRoot, 'p7');
  const turn = currentTurn(parseTranscript(jsonl(editOnly(project))));
  const d = decide({
    turn,
    lastMessage: 'Done. Nothing is UNTESTED.',
    projectDir: project,
    waivers: [],
    state: { rounds: 2, lastTurn: 'old' },
    maxRounds: 3,
    backgroundTasks: 0,
  });
  assert.equal(d.action, 'wake');
  assert.equal(d.state.rounds, 3);
});

function spawnHook(input: string, env: NodeJS.ProcessEnv) {
  const clean: NodeJS.ProcessEnv = {};
  for (const [k, v] of Object.entries(process.env)) {
    if (!k.startsWith('CLAUDE_')) clean[k] = v;
  }
  return spawnSync(process.execPath, [script], { input, env: { ...clean, ...env }, encoding: 'utf8', timeout: 30000 });
}

test('hook process: an unverified edit exits 2 with a reminder and saves state in CLAUDE_PLUGIN_DATA', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  const r = spawnHook(stopInput(transcript, project), envFor(data, project));
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /ak-build-and-test finish advisor \(reminder 1 of 3\)/);
  assert.match(r.stderr, /src\/a\.ts/);
  assert.match(r.stderr, /UNTESTED/);
  const state = JSON.parse(fs.readFileSync(statePath(data, 'sess-1'), 'utf8'));
  assert.equal(state.rounds, 1);
  assert.equal(fs.existsSync(path.join(root, 'finish-advisor')), false);
  const second = spawnHook(stopInput(transcript, project), envFor(data, project));
  assert.equal(second.status, 0, 'the same turn is reminded only once');
});

test('hook process: a check run in the turn keeps it quiet', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(
    transcript,
    jsonl([
      ...editOnly(project).slice(0, 3),
      use('b', 'Bash', { command: 'npm test' }),
      result('b', 'tests 12, pass 12, fail 0'),
      say('Tests pass.'),
    ]),
  );
  const r = spawnHook(stopInput(transcript, project), envFor(data, project));
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stderr, '');
});

test('hook process: reading a check config file is not a check run', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(
    transcript,
    jsonl([
      prompt('tighten lint'),
      use('e', 'Edit', { file_path: path.join(project, 'biome.json') }),
      result('e', 'ok'),
      use('b', 'Bash', { command: 'cat biome.json' }),
      result('b', '{ "linter": { "enabled": true } }'),
      say('Done.'),
    ]),
  );
  const r = spawnHook(stopInput(transcript, project), envFor(data, project));
  assert.equal(r.status, 2, r.stderr);
  assert.match(r.stderr, /biome\.json/);
});

test('decide: no-edit turns keep the reminder count; only a verified turn resets it', () => {
  const project = path.join(tmpRoot, 'p5');
  const base = { lastMessage: 'Done.', projectDir: project, waivers: [], maxRounds: 3, backgroundTasks: 0 };
  const noEdit = currentTurn(parseTranscript(jsonl([prompt('question'), say('Answer.')])));
  const kept = decide({ ...base, turn: noEdit, state: { rounds: 2, lastTurn: 'old' } });
  assert.equal(kept.action === 'quiet' && kept.reason, 'no-edits');
  assert.equal(kept.state.rounds, 2);
});

test('hook process: a turn with no edits stays quiet', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl([prompt('what is this repo?'), say('A plugin.')]));
  const r = spawnHook(stopInput(transcript, project), envFor(data, project));
  assert.equal(r.status, 0);
  assert.equal(fs.existsSync(statePath(data, 'sess-1')), false);
});

test('hook process: an UNTESTED statement keeps it quiet', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  const input = stopInput(transcript, project, { last_assistant_message: 'UNTESTED: no test runner here.' });
  assert.equal(spawnHook(input, envFor(data, project)).status, 0);
});

test('hook process: a FAIL report that mentions VERDICT: PASS still exits 2', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(
    transcript,
    jsonl([
      ...editOnly(project).slice(0, 3),
      use('v', 'Agent', { subagent_type: 'ak-build-and-test:verifier' }),
      result('v', [{ type: 'text', text: FAIL_THEN_PASS }]),
      say('Done.'),
    ]),
  );
  const r = spawnHook(stopInput(transcript, project), envFor(data, project));
  assert.equal(r.status, 2, r.stderr);
});

test('hook process: a final message that only mentions UNTESTED still exits 2', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  const input = stopInput(transcript, project, { last_assistant_message: 'Done. Nothing is UNTESTED.' });
  assert.equal(spawnHook(input, envFor(data, project)).status, 2);
});

test('hook process: project waivers cover the changed files', () => {
  const { dir, project, data } = workspace();
  fs.mkdirSync(path.join(project, '.claude'), { recursive: true });
  fs.writeFileSync(path.join(project, '.claude', 'verify-waivers.md'), '- `src/**` -- generated code\n');
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  assert.equal(spawnHook(stopInput(transcript, project), envFor(data, project)).status, 0);
});

test('hook process: user waivers in the data folder also count', () => {
  const { dir, project, data } = workspace();
  fs.mkdirSync(data, { recursive: true });
  fs.writeFileSync(path.join(data, 'waivers.md'), '- `**/*.ts` -- trust me\n');
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  assert.equal(spawnHook(stopInput(transcript, project), envFor(data, project)).status, 0);
});

test('hook process: background tasks keep it quiet', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  const input = stopInput(transcript, project, { background_tasks: [{ id: 'task-1' }] });
  assert.equal(spawnHook(input, envFor(data, project)).status, 0);
});

test('hook process: disabled through userConfig', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(transcript, jsonl(editOnly(project)));
  const env = envFor(data, project, { CLAUDE_PLUGIN_OPTION_ENABLED: 'false' });
  assert.equal(spawnHook(stopInput(transcript, project), env).status, 0);
});

test('hook process: the cap stops reminders after max_rounds reminders with no verified turn', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  const entries: unknown[] = [];
  const codes: Array<number | null> = [];
  for (let i = 0; i < 3; i++) {
    entries.push(...editOnly(project));
    fs.writeFileSync(transcript, jsonl(entries));
    const env = envFor(data, project, { CLAUDE_PLUGIN_OPTION_MAX_ROUNDS: '2' });
    codes.push(spawnHook(stopInput(transcript, project), env).status);
  }
  assert.deepEqual(codes, [2, 2, 0]);
});

test('hook process: a custom check pattern counts as evidence', () => {
  const { dir, project, data } = workspace();
  const transcript = path.join(dir, 't.jsonl');
  fs.writeFileSync(
    transcript,
    jsonl([...editOnly(project).slice(0, 3), use('b', 'Bash', { command: './ci.sh' }), result('b', 'ok')]),
  );
  const env = envFor(data, project, { CLAUDE_PLUGIN_OPTION_CHECK_PATTERN: 'ci\\.sh' });
  assert.equal(spawnHook(stopInput(transcript, project), env).status, 0);
});

test('hook process: errors are explicit, never a wake', () => {
  const { project, data } = workspace();
  const bad = spawnHook('not json', envFor(data, project));
  assert.equal(bad.status, 1);
  assert.match(bad.stderr, /not JSON/);
  const noData = spawnHook('{}', { CLAUDE_PROJECT_DIR: project, AK_FINISH_ADVISOR_SETTLE_MS: '0' });
  assert.equal(noData.status, 1);
  assert.match(noData.stderr, /CLAUDE_PLUGIN_DATA/);
  const badPattern = spawnHook('{}', envFor(data, project, { CLAUDE_PLUGIN_OPTION_CHECK_PATTERN: '(' }));
  assert.equal(badPattern.status, 1);
  assert.match(badPattern.stderr, /check_pattern/);
});

test('run: a missing transcript stays quiet', async () => {
  const { project, data } = workspace();
  const r = await run(JSON.stringify({ transcript_path: path.join(project, 'none.jsonl') }), envFor(data, project));
  assert.deepEqual(r, { code: 0, stderr: '' });
});
