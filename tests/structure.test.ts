// Structure tests: manifest, layout, skill and agent frontmatter, links, hooks, evals and privacy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { frontmatter, read, root, walk } from './helpers.ts';

/** Local, gitignored list of private terms. Never commit it. */
const PRIVATE_TERMS = '.private-terms.txt';
/** Env var that names a private term list kept outside the repo. */
const PRIVATE_TERMS_ENV = 'AK_PRIVATE_TERMS_FILE';

function privateTermsFile(): string | undefined {
  const fromEnv = process.env[PRIVATE_TERMS_ENV]?.trim();
  if (fromEnv) {
    assert.ok(fs.existsSync(fromEnv), `${PRIVATE_TERMS_ENV} points at missing ${fromEnv}`);
    return fromEnv;
  }
  const local = path.join(root, PRIVATE_TERMS);
  return fs.existsSync(local) ? local : undefined;
}

/**
 * One term per line. `#` starts a comment line. `/body/` is a regular
 * expression. Any other line matches as a whole word, any case, with any
 * whitespace between words.
 */
function parseTerms(text: string): RegExp[] {
  const out: RegExp[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const re = /^\/(.+)\/$/.exec(line);
    if (re) {
      out.push(new RegExp(re[1], 'i'));
      continue;
    }
    const body = line
      .split(/\s+/)
      .map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
      .join('\\s+');
    out.push(new RegExp(`(?<![a-z0-9])${body}(?![a-z0-9])`, 'i'));
  }
  return out;
}

const files = walk();
const skills = files.filter(f => /^skills\/[^/]+\/SKILL\.md$/.test(f));
const agents = files.filter(f => /^agents\/.+\.md$/.test(f));

const SKILL_FIELDS = new Set([
  'name',
  'description',
  'when_to_use',
  'argument-hint',
  'arguments',
  'disable-model-invocation',
  'user-invocable',
  'allowed-tools',
  'disallowed-tools',
  'model',
  'effort',
  'context',
  'agent',
  'background',
  'hooks',
  'paths',
  'shell',
  'metadata',
  'license',
  'compatibility',
]);

// Fields Claude Code supports in plugin agents (plugins/components docs).
const AGENT_FIELDS = new Set([
  'name',
  'description',
  'model',
  'effort',
  'maxTurns',
  'autoCompactWindow',
  'tools',
  'disallowedTools',
  'skills',
  'memory',
  'background',
  'omitClaudeMd',
  'isolation',
  'color',
  'experimental',
]);

/** Skill descriptions stay one short line. */
const MAX_SKILL_DESCRIPTION = 200;
const MAX_AGENT_DESCRIPTION = 300;
const MODEL_ALIASES = new Set(['inherit', 'opus', 'sonnet', 'haiku']);
const COLORS = new Set(['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'pink', 'cyan']);
const GRADER_TYPES = /^(regex|tool_used|tool_order|file_exists|llm|baseline)$/;

const EXPECTED_SKILLS = [
  'build-and-show-for-approval',
  'build-feature-task-by-task',
  'debug-root-cause',
  'make-simplest-change',
  'write-test-first',
  'verify-before-done',
];
const EXPECTED_AGENTS = ['build-resolver', 'debugger', 'performance-optimizer', 'tdd-guide', 'verifier'];

test('plugin.json has the required metadata', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
  assert.equal(manifest.name, 'ak-build-and-test');
  assert.equal(manifest.version, '0.3.0');
  assert.equal(manifest.license, 'MIT');
  assert.equal(manifest.author.name, 'chirag127');
  assert.equal(manifest.repository, 'https://github.com/chirag127/build-and-test-agent-plugin');
  assert.ok(manifest.description.length > 0);
  assert.ok(Array.isArray(manifest.keywords) && manifest.keywords.length > 0);
  for (const dep of manifest.dependencies ?? []) {
    assert.equal(typeof dep, 'string');
    assert.ok(!dep.includes('@'), `dependency ${dep} must stay in the same marketplace`);
  }
});

test('plugin.json userConfig options have type, title and description', () => {
  const manifest = JSON.parse(read('.claude-plugin/plugin.json'));
  const config = manifest.userConfig as Record<string, Record<string, unknown>>;
  assert.ok(config && Object.keys(config).length > 0, 'userConfig present');
  for (const [key, option] of Object.entries(config)) {
    assert.match(key, /^[A-Za-z_]\w*$/);
    for (const field of ['type', 'title', 'description']) assert.ok(option[field], `${key}.${field}`);
  }
  assert.deepEqual(Object.keys(config).sort(), ['check_pattern', 'enabled', 'max_rounds']);
});

test('package.json name and version match the plugin', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.name, 'build-and-test-agent-plugin');
  assert.equal(pkg.version, JSON.parse(read('.claude-plugin/plugin.json')).version);
});

test('planned layout exists', () => {
  const expected = [
    ...EXPECTED_AGENTS.map(a => `agents/${a}.md`),
    ...EXPECTED_SKILLS.map(s => `skills/${s}/SKILL.md`),
    'skills/build-feature-task-by-task/references/implementer-brief.md',
    'skills/build-feature-task-by-task/references/fix-loop.md',
    'skills/build-feature-task-by-task/references/ledger.md',
    ...['typescript', 'react', 'rust', 'go', 'kotlin', 'java', 'swift'].map(
      l => `skills/build-feature-task-by-task/references/resolvers/${l}.md`,
    ),
    'skills/write-test-first/references/tracer-bullets.md',
    'skills/debug-root-cause/references/feedback-loop.md',
    'skills/debug-root-cause/references/qa-fix-loop.md',
    'skills/debug-root-cause/references/dap.md',
    'skills/make-simplest-change/references/ladder.md',
    'skills/make-simplest-change/references/closing-line.md',
    'skills/verify-before-done/references/evidence-table.md',
    'skills/verify-before-done/references/waivers.md',
    'skills/build-and-show-for-approval/references/review-page.md',
    'skills/build-and-show-for-approval/scripts/review-page.ts',
    'hooks/hooks.json',
    'hooks/scripts/finish-advisor.ts',
    'README.md',
    'LICENSE',
    'CHANGELOG.md',
    'AGENTS.md',
    'okf/index.md',
    '.gitignore',
  ];
  for (const rel of expected) assert.ok(files.includes(rel), `missing ${rel}`);
  assert.deepEqual(skills.map(s => s.split('/')[1]).sort(), [...EXPECTED_SKILLS].sort(), 'exact skill set');
  assert.ok(!fs.existsSync(path.join(root, 'bin')), 'no bin/ folder');
  assert.ok(!fs.existsSync(path.join(root, 'CLAUDE.md')), 'no plugin-root CLAUDE.md');
});

for (const rel of skills) {
  test(`skill ${rel} has valid frontmatter`, () => {
    const fm = frontmatter(read(rel));
    assert.ok(fm, 'frontmatter present');
    assert.equal(fm.name, rel.split('/')[1], 'name matches the folder');
    assert.match(fm.name, /^[a-z]+(-[a-z]+)+$/, 'name is kebab-case and says its goal');
    assert.ok(fm.description, 'description present');
    assert.ok(
      fm.description.length < MAX_SKILL_DESCRIPTION,
      `description is ${fm.description.length} chars, limit ${MAX_SKILL_DESCRIPTION}`,
    );
    assert.ok(!fm.description.includes('\n'), 'description is one line');
    for (const key of Object.keys(fm)) assert.ok(SKILL_FIELDS.has(key), `unknown skill field ${key}`);
    assert.ok(!/: | #/.test(fm.description), 'plain YAML description has no ": " or " #"');
    assert.ok(read(rel).split('\n').length < 500, 'SKILL.md under 500 lines');
  });
}

for (const rel of agents) {
  test(`agent ${rel} has valid frontmatter`, () => {
    const fm = frontmatter(read(rel));
    assert.ok(fm, 'frontmatter present');
    assert.equal(fm.name, path.basename(rel, '.md'), 'name matches the file');
    assert.ok(fm.description, 'description present');
    assert.ok(fm.description.length < MAX_AGENT_DESCRIPTION, `description is ${fm.description.length} chars`);
    for (const key of Object.keys(fm)) assert.ok(AGENT_FIELDS.has(key), `unsupported agent field ${key}`);
    for (const ignored of ['hooks', 'mcpServers', 'permissionMode', 'initialPrompt']) {
      assert.equal(fm[ignored], undefined, `plugin agents ignore ${ignored}`);
    }
    assert.ok(!/: | #/.test(fm.description), 'plain YAML description has no ": " or " #"');
    if (fm.model) assert.ok(MODEL_ALIASES.has(fm.model), `model ${fm.model} must be an alias`);
    if (fm.color) assert.ok(COLORS.has(fm.color), `color ${fm.color}`);
  });
}

test('relative links in skills and agents resolve', () => {
  const docs = files.filter(f => /^(skills|agents)\/.+\.md$/.test(f));
  for (const rel of docs) {
    const text = read(rel);
    for (const m of text.matchAll(/\]\(([^)\s#]+)\)/g)) {
      const target = m[1];
      if (/^[a-z]+:/i.test(target)) continue;
      const full = path.resolve(root, path.dirname(rel), target);
      assert.ok(fs.existsSync(full), `${rel} links to missing ${target}`);
    }
    for (const m of text.matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([\w./-]+)/g)) {
      assert.ok(fs.existsSync(path.join(root, m[1])), `${rel} points at missing ${m[1]}`);
    }
    for (const m of text.matchAll(/\$\{CLAUDE_SKILL_DIR\}\/([\w./-]+)/g)) {
      const skillDir = rel.split('/').slice(0, 2).join('/');
      assert.ok(fs.existsSync(path.join(root, skillDir, m[1])), `${rel} points at missing ${m[1]}`);
    }
  }
});

test('every reference file is linked from its SKILL.md', () => {
  const refs = files.filter(f => /^skills\/[^/]+\/references\/[^/]+\.md$/.test(f));
  for (const ref of refs) {
    const skill = ref.split('/')[1];
    const body = read(`skills/${skill}/SKILL.md`);
    const local = ref.split('/').slice(2).join('/');
    assert.ok(body.includes(local), `${ref} is not linked`);
  }
});

test('every resolver note is named in agents/build-resolver.md', () => {
  const notes = files.filter(f => /^skills\/build-feature-task-by-task\/references\/resolvers\/[^/]+\.md$/.test(f));
  assert.ok(notes.length > 0, 'no resolver notes found');
  const agent = read('agents/build-resolver.md');
  for (const note of notes) {
    assert.ok(agent.includes(note), `${note} is not named in agents/build-resolver.md`);
  }
});

test('hooks.json has a wrapper and only async command hooks whose scripts exist', () => {
  const config = JSON.parse(read('hooks/hooks.json'));
  assert.ok(config.hooks && typeof config.hooks === 'object', 'top-level hooks wrapper');
  let count = 0;
  for (const [event, groups] of Object.entries(config.hooks) as Array<
    [string, Array<{ hooks: Array<Record<string, unknown>> }>]
  >) {
    for (const group of groups) {
      for (const hook of group.hooks) {
        count++;
        assert.equal(hook.async, true, `${event} hook is async`);
        assert.equal(hook.type, 'command');
        const args = (hook.args as string[] | undefined) ?? [];
        const prefix = `\${CLAUDE_PLUGIN_ROOT}/`;
        for (const arg of args) {
          if (arg.startsWith(prefix)) {
            const rel = arg.slice(prefix.length);
            assert.ok(fs.existsSync(path.join(root, rel)), `${rel} exists`);
          }
        }
      }
    }
  }
  assert.ok(count > 0, 'at least one hook');
});

test('no permissions.deny and no MCP alwaysLoad anywhere in the plugin config', () => {
  for (const rel of files.filter(f => f.endsWith('.json') && !f.endsWith('package-lock.json'))) {
    const body = read(rel);
    assert.ok(!/"deny"\s*:/.test(body), `${rel} has a deny rule`);
    assert.ok(!/"alwaysLoad"\s*:/.test(body), `${rel} sets alwaysLoad`);
  }
});

test('eval cases have a prompt body and typed graders', () => {
  const cases = [...new Set(files.filter(f => f.startsWith('evals/')).map(f => f.split('/')[1]))];
  assert.ok(cases.length >= 8, 'at least eight eval cases');
  for (const c of cases) {
    assert.ok(files.includes(`evals/${c}/prompt.md`), `${c} has prompt.md`);
    const body = read(`evals/${c}/prompt.md`)
      .replace(/^---[\s\S]*?---/, '')
      .trim();
    assert.ok(body.length > 0, `${c} prompt body`);
    const graders = files.filter(f => f.startsWith(`evals/${c}/graders/`) && f.endsWith('.md'));
    assert.ok(graders.length > 0, `${c} has graders`);
    for (const g of graders) assert.match(frontmatter(read(g))?.type ?? '', GRADER_TYPES, `${g} type`);
  }
});

test('okf/index.md has OKF v0.3 frontmatter', () => {
  const fm = frontmatter(read('okf/index.md'));
  assert.ok(fm, 'frontmatter present');
  assert.equal(fm.okf_version, '0.3');
  for (const key of ['type', 'title', 'description', 'tags']) assert.ok(fm[key], key);
});

const textFiles = files.filter(
  f => !f.endsWith('package-lock.json') && f !== PRIVATE_TERMS && /\.(md|ts|json|txt|yaml|yml)$|^[^.]+$/.test(f),
);

test('removed and renamed plugin names do not appear outside CHANGELOG.md', () => {
  const old =
    /\bak-(verify|okf|memory|workflows|reviewers|format|research|browser|code-intel|notebooks|ops|forge|delegate|prose|security|guard|red-team|git-and-github|jupyter-notebooks|harness-health)\b/;
  for (const rel of textFiles) {
    if (rel === 'CHANGELOG.md' || rel.startsWith('tests/')) continue;
    assert.ok(!old.test(read(rel)), `${rel} names an old or removed plugin`);
  }
});

test('no user paths or personal emails in tracked files', () => {
  const userPath = /[A-Za-z]:[\\/]+Users[\\/]/;
  const email = /[\w.+-]+@[\w-]+\.[\w.]+/g;
  for (const rel of textFiles) {
    const body = read(rel);
    assert.ok(!userPath.test(body), `${rel} has a user path`);
    for (const m of body.matchAll(email)) {
      assert.ok(m[0].endsWith('@users.noreply.github.com'), `${rel} has an email`);
    }
  }
});

// Private terms never live in this public repo. They come from a local,
// gitignored file or a file named by an env var. Without one, the check skips.
test('no private terms in tracked files', t => {
  const source = privateTermsFile();
  if (!source) {
    t.skip(`no private term list (set ${PRIVATE_TERMS_ENV} or create ${PRIVATE_TERMS})`);
    return;
  }
  const patterns = parseTerms(fs.readFileSync(source, 'utf8'));
  assert.ok(patterns.length > 0, `${source} has no terms`);
  for (const rel of textFiles) {
    const body = read(rel);
    patterns.forEach((re, i) => {
      assert.ok(!re.test(body), `${rel} matches private term #${i + 1} of ${source}`);
    });
  }
});

test('frontmatter reads block-scalar descriptions in full', () => {
  const words = Array.from({ length: 80 }, () => 'word');
  const long = words.join(' ');
  const folded = frontmatter(
    `---\nname: x\ndescription: >\n  ${words.slice(0, 40).join(' ')}\n  ${words.slice(40).join(' ')}\nmodel: opus\n---\n`,
  );
  assert.equal(folded?.description, long);
  assert.ok((folded?.description.length ?? 0) >= MAX_AGENT_DESCRIPTION, 'a long folded description fails the limit');
  assert.equal(folded?.model, 'opus', 'the next key still parses');
  const literal = frontmatter('---\ndescription: |-\n  line one\n  line two\n---\n');
  assert.equal(
    literal?.description,
    'line one\nline two',
    'a literal block keeps newlines, so the one-line check fails',
  );
  assert.equal(frontmatter('---\ndescription: "a: b"\n---\n')?.description, 'a: b');
});

test('private term list format', () => {
  const patterns = parseTerms('# comment\n\nfoo bar\n/\\bx-\\d{2}\\b/\n');
  assert.equal(patterns.length, 2);
  assert.ok(patterns[0].test('A FOO BAR here'));
  assert.ok(!patterns[0].test('foobar'));
  assert.ok(patterns[1].test('see x-12 now'));
  assert.ok(!patterns[1].test('x-123'));
  assert.ok(read('.gitignore').split(/\r?\n/).includes(PRIVATE_TERMS), `${PRIVATE_TERMS} is gitignored`);
});
