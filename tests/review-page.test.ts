// Behavior tests for skills/build-and-show-for-approval/scripts/review-page.ts.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {
  buildReviewHtml,
  type Chromium,
  escapeHtml,
  loadChromium,
  openCommand,
  type PageResult,
  pageUrl,
  parseChecklist,
  parseCli,
  parsePages,
  type ReviewInput,
  resolveStaticPath,
  serveStatic,
  shotFileName,
  stripAnsi,
  takeScreenshots,
  VIEWPORTS,
} from '../skills/build-and-show-for-approval/scripts/review-page.ts';
import { root } from './helpers.ts';

const script = path.join(root, 'skills/build-and-show-for-approval/scripts/review-page.ts');

function tmp(): string {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'review-page-test-'));
}

function sample(overrides: Partial<ReviewInput> = {}): ReviewInput {
  const pages: PageResult[] = ['/', '/docs'].map((p, i) => ({
    path: p,
    url: pageUrl('http://127.0.0.1:5173', p),
    shots: Object.fromEntries(VIEWPORTS.map(vp => [vp.name, { file: shotFileName(i, p, vp) }])),
  }));
  return {
    title: 'Repair Cafe',
    previewUrl: 'http://127.0.0.1:5173',
    previewLive: true,
    generatedAt: '2026-12-09T10:00:00.000Z',
    pages,
    checklist: [
      { item: 'Home page with opening hours', done: true, note: '' },
      { item: 'Visit page', done: false, note: 'Bus times still missing' },
    ],
    checks: [
      { name: 'build', text: '> tsc --noEmit\n' },
      { name: 'test', text: 'ℹ pass 4\nℹ fail 0\n' },
    ],
    ...overrides,
  };
}

test('escapeHtml escapes the five special characters', () => {
  assert.equal(
    escapeHtml(`<a href="x" onclick='y'>&</a>`),
    '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
  );
});

test('the builder escapes every inserted string', () => {
  const evil = '<script>alert(1)</script>';
  const html = buildReviewHtml(
    sample({
      title: evil,
      checklist: [{ item: evil, done: false, note: `"${evil}"` }],
      checks: [{ name: evil, text: `${evil}\n` }],
      pages: [{ path: `/${evil}`, url: 'http://127.0.0.1:1/x', shots: { phone: { error: evil } } }],
    }),
  );
  assert.ok(!html.includes('<script>'), 'no raw script tag');
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
});

test('the builder never links a non-http preview URL', () => {
  const html = buildReviewHtml(sample({ previewUrl: 'javascript:alert(1)' }));
  assert.ok(!html.includes('href="javascript:'), 'no javascript: link');
});

test('the builder lists every checklist item and every check file', () => {
  const input = sample();
  const html = buildReviewHtml(input);
  assert.equal(html.match(/data-item>/g)?.length, input.checklist.length);
  for (const c of input.checklist) assert.ok(html.includes(escapeHtml(c.item)), c.item);
  assert.ok(html.includes('Bus times still missing'), 'note shown');
  assert.ok(html.includes('Not done') && html.includes('Done'), 'text labels, not colour alone');
  assert.ok(html.includes('1 of 2'), 'done count');
  assert.equal(html.match(/data-check>/g)?.length, input.checks.length);
  for (const c of input.checks) assert.ok(html.includes(`>${c.name}</h3>`), c.name);
  assert.ok(html.includes('ℹ fail 0'), 'check text pasted');
});

test('the builder makes 3 screenshot slots per page with alt text and a full-size link', () => {
  const input = sample();
  const html = buildReviewHtml(input);
  assert.equal(html.match(/<figure /g)?.length, input.pages.length * 3);
  for (const [i] of input.pages.entries()) {
    for (const vp of VIEWPORTS) {
      assert.ok(html.includes(`data-slot="${vp.name}" data-page="${i + 1}"`), `${vp.name} slot for page ${i + 1}`);
    }
  }
  const imgs = [...html.matchAll(/<img [^>]*>/g)].map(m => m[0]);
  assert.equal(imgs.length, 6);
  for (const img of imgs) assert.match(img, /alt="Screenshot of [^"]+"/);
  assert.ok(html.includes('href="02-docs-desktop.png"'), 'link to full size');
  assert.deepEqual(
    VIEWPORTS.map(v => v.width),
    [390, 820, 1440],
  );
});

test('a missing screenshot keeps its slot and says why', () => {
  const html = buildReviewHtml(
    sample({
      pages: [{ path: '/', url: 'http://127.0.0.1:1/', shots: { tablet: { error: 'net::ERR_CONNECTION_REFUSED' } } }],
    }),
  );
  assert.equal(html.match(/<figure /g)?.length, 3);
  assert.equal(html.match(/<img /g), null);
  assert.ok(html.includes('net::ERR_CONNECTION_REFUSED'));
  assert.equal(html.match(/Not captured/g)?.length, 3);
});

test('the page is self-contained and follows the page rules', () => {
  const html = buildReviewHtml(sample());
  assert.equal(html.match(/<h1[ >]/g)?.length, 1, 'one H1');
  assert.ok(html.includes('class="skip-link" href="#main"'), 'skip link');
  assert.ok(html.includes('<main id="main"'), 'main landmark');
  assert.ok(html.includes('<meta name="color-scheme" content="light">'));
  assert.ok(!html.includes('clear-paper'), 'no Clear Paper stylesheet');
  assert.ok(html.includes('--color-canvas: #FAF7F0'), 'inline base tokens');
  assert.ok(!/<dialog|role="dialog"/.test(html), 'no modal');
  assert.ok(!/position:\s*(fixed|sticky)/.test(html), 'no sticky or fixed bars');
});

test('empty checklist and checks still render with a hint', () => {
  const html = buildReviewHtml(sample({ checklist: [], checks: [] }));
  assert.ok(html.includes('No checklist file was given'));
  assert.ok(html.includes('No check output was given'));
});

test('parseChecklist validates entries', () => {
  assert.deepEqual(parseChecklist([{ item: ' A ', done: true }]), [{ item: 'A', done: true, note: '' }]);
  assert.throws(() => parseChecklist({}), /JSON array/);
  assert.throws(() => parseChecklist([{ item: '', done: true }]), /item/);
  assert.throws(() => parseChecklist([{ item: 'A', done: 'yes' }]), /done/);
  assert.throws(() => parseChecklist([{ item: 'A', done: true, note: 3 }]), /note/);
});

test('pages, URLs and file names', () => {
  assert.deepEqual(parsePages(undefined), ['/']);
  assert.deepEqual(parsePages(' /, /docs ,/docs'), ['/', '/docs']);
  assert.deepEqual(parsePages('.,docs,/docs'), ['/', '/docs'], 'leading slash is optional');
  assert.throws(() => parsePages('C:/Program Files/Git/,/docs'), /MSYS_NO_PATHCONV=1/);
  assert.throws(() => parsePages('//evil.example'), /path on the preview/);
  assert.throws(() => parsePages('https://evil.example'), /path on the preview/);
  assert.equal(pageUrl('http://127.0.0.1:3000/', '/docs'), 'http://127.0.0.1:3000/docs');
  assert.equal(pageUrl('http://127.0.0.1:3000/app', '/'), 'http://127.0.0.1:3000/app/');
  assert.equal(shotFileName(0, '/', VIEWPORTS[0]), '01-home-phone.png');
  assert.equal(shotFileName(1, '/Docs/Get Started?x=1', VIEWPORTS[2]), '02-docs-get-started-x-1-desktop.png');
  assert.equal(stripAnsi('\u001b[32mok\u001b[0m'), 'ok');
});

test('parseCli needs exactly one of --url and --dir', () => {
  assert.throws(() => parseCli([]), /exactly one/);
  assert.throws(() => parseCli(['--url', 'http://a', '--dir', '.']), /exactly one/);
  assert.throws(() => parseCli(['--url', 'file:///x']), /http/);
  assert.throws(() => parseCli(['--url', 'http://a', '--serve']), /--serve/);
  const opts = parseCli(['--url', 'http://127.0.0.1:4321', '--checks', 'a.txt', '--checks', 'b.txt', '--no-open']);
  assert.deepEqual(opts.checks, ['a.txt', 'b.txt']);
  assert.equal(opts.open, false);
  assert.equal(opts.screenshots, true);
});

test('openCommand picks the platform opener', () => {
  assert.equal(openCommand('r.html', 'win32')[0], 'rundll32');
  assert.equal(openCommand('r.html', 'darwin')[0], 'open');
  assert.equal(openCommand('r.html', 'linux')[0], 'xdg-open');
});

test('the static server stays inside its folder', async () => {
  const dir = tmp();
  try {
    fs.mkdirSync(path.join(dir, 'docs'));
    fs.writeFileSync(path.join(dir, 'index.html'), '<h1>Home</h1>');
    fs.writeFileSync(path.join(dir, 'docs', 'index.html'), '<h1>Docs</h1>');
    fs.writeFileSync(path.join(dir, 'about.html'), '<h1>About</h1>');
    assert.equal(resolveStaticPath(dir, '/'), path.join(dir, 'index.html'));
    assert.equal(resolveStaticPath(dir, '/docs'), path.join(dir, 'docs', 'index.html'));
    assert.equal(resolveStaticPath(dir, '/about'), path.join(dir, 'about.html'));
    assert.equal(resolveStaticPath(dir, '/../../etc/passwd'), null);
    assert.equal(resolveStaticPath(dir, '/%2e%2e/%2e%2e/x'), null);
    assert.equal(resolveStaticPath(dir, '/%E0%A4%A'), null);

    const server = await serveStatic(dir);
    try {
      assert.match(server.url, /^http:\/\/127\.0\.0\.1:\d+$/);
      const home = await fetch(`${server.url}/`);
      assert.equal(home.status, 200);
      assert.match(home.headers.get('content-type') ?? '', /text\/html/);
      assert.equal(await home.text(), '<h1>Home</h1>');
      assert.equal((await fetch(`${server.url}/missing`)).status, 404);
    } finally {
      await server.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('the CLI writes the page without screenshots and exits 2 on bad usage', () => {
  const dir = tmp();
  try {
    const site = path.join(dir, 'site');
    const out = path.join(dir, 'out');
    fs.mkdirSync(site);
    fs.writeFileSync(path.join(site, 'index.html'), '<h1>Home</h1>');
    const checklist = path.join(dir, 'checklist.json');
    fs.writeFileSync(checklist, JSON.stringify([{ item: 'Home', done: true, note: '' }]));
    const lint = path.join(dir, 'lint.txt');
    fs.writeFileSync(lint, 'Checked 3 files. No fixes applied.\n');

    const ok = spawnSync(
      process.execPath,
      [
        script,
        '--dir',
        site,
        '--pages',
        '/',
        '--checklist',
        checklist,
        '--checks',
        lint,
        '--out',
        out,
        '--no-open',
        '--no-screenshots',
      ],
      { encoding: 'utf8', timeout: 60_000 },
    );
    assert.equal(ok.status, 0, ok.stderr);
    const file = ok.stdout.trim();
    assert.equal(file, path.join(out, 'review.html'));
    const html = fs.readFileSync(file, 'utf8');
    assert.ok(html.includes('Checked 3 files. No fixes applied.'));
    assert.ok(html.includes('>lint</h3>'));
    assert.equal(html.match(/<figure /g)?.length, 3);

    const bad = spawnSync(process.execPath, [script, '--no-open'], { encoding: 'utf8', timeout: 60_000 });
    assert.equal(bad.status, 2);
    assert.match(bad.stderr, /exactly one of --url or --dir/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

// Real-browser test. It runs when Playwright resolves from the plugin, the folder in
// AK_PLAYWRIGHT_DIR, CLAUDE_PLUGIN_DATA or the current project. Otherwise it skips.
test('real browser: 3 screenshots per page', async t => {
  let chromium: Chromium;
  try {
    chromium = await loadChromium(process.env.AK_PLAYWRIGHT_DIR);
  } catch {
    t.skip('Playwright not found (set AK_PLAYWRIGHT_DIR to a folder with playwright installed)');
    return;
  }
  const dir = tmp();
  const site = path.join(dir, 'site');
  fs.mkdirSync(path.join(site, 'docs'), { recursive: true });
  fs.writeFileSync(path.join(site, 'index.html'), '<!doctype html><title>Home</title><h1>Home</h1>');
  fs.writeFileSync(path.join(site, 'docs', 'index.html'), '<!doctype html><title>Docs</title><h1>Docs</h1>');
  const server = await serveStatic(site);
  try {
    const pages: PageResult[] = ['/', '/docs'].map(p => ({ path: p, url: pageUrl(server.url, p), shots: {} }));
    let problems: number;
    try {
      problems = await takeScreenshots(chromium, pages, dir);
    } catch (err) {
      if (/Executable doesn't exist|browserType\.launch/i.test((err as Error).message)) {
        t.skip('Playwright is installed but its Chromium is not');
        return;
      }
      throw err;
    }
    assert.equal(problems, 0);
    for (const page of pages) {
      for (const vp of VIEWPORTS) {
        const file = page.shots[vp.name]?.file;
        assert.ok(file, `${page.path} ${vp.name}`);
        assert.ok(fs.statSync(path.join(dir, file)).size > 0);
      }
    }
  } finally {
    await server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
