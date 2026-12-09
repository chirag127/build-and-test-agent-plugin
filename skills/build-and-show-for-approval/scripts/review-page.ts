// Review page for the build-and-show-for-approval skill.
// Takes a screenshot of each page at phone, tablet and desktop width. Then writes one
// self-contained HTML page with the preview URL, the feature checklist and the check output.
// Usage:
//   node review-page.ts (--url <base url> | --dir <static folder>) [--pages "/,/docs"]
//     [--checklist <file.json>] [--checks <file>]... [--out <dir>] [--data-dir <dir>]
//     [--title <text>] [--serve] [--no-open] [--no-screenshots]
// Exit codes: 0 written, 1 runtime error or a failed screenshot, 2 bad usage.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

export const PLAYWRIGHT_VERSION = '1.65.2';
const FONTS_CSS = 'https://fonts.googleapis.com/css2?family=Atkinson+Hyperlegible:wght@400;700&display=swap';
const GOTO_TIMEOUT_MS = 30_000;

export type ViewportName = 'phone' | 'tablet' | 'desktop';

export interface Viewport {
  name: ViewportName;
  label: string;
  width: number;
  height: number;
}

export const VIEWPORTS: readonly Viewport[] = [
  { name: 'phone', label: 'Phone', width: 390, height: 844 },
  { name: 'tablet', label: 'Tablet', width: 820, height: 1180 },
  { name: 'desktop', label: 'Desktop', width: 1440, height: 900 },
];

export interface ChecklistItem {
  item: string;
  done: boolean;
  note: string;
}

export interface CheckFile {
  name: string;
  text: string;
}

export interface ShotResult {
  /** File name of the PNG, relative to the review page. */
  file?: string;
  /** Why the shot is missing, or a warning about a shot that was taken. */
  error?: string;
}

export interface PageResult {
  path: string;
  url: string;
  shots: Partial<Record<ViewportName, ShotResult>>;
}

export interface ReviewInput {
  title: string;
  previewUrl: string;
  /** True when the preview stays up after the script ends (--url, or --dir with --serve). */
  previewLive: boolean;
  generatedAt: string;
  pages: PageResult[];
  checklist: ChecklistItem[];
  checks: CheckFile[];
}

export class UsageError extends Error {}
class HelpRequest extends Error {}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escape text for HTML element content and quoted attribute values. */
export function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, c => ESCAPES[c] ?? c);
}

/** An http(s) URL, escaped for an attribute. Anything else becomes an inert `#`. */
function safeHref(url: string): string {
  return /^https?:\/\//i.test(url) ? escapeHtml(url) : '#';
}

/** Terminal colour codes make pasted check output unreadable, so strip them. */
const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;?]*[A-Za-z]`, 'g');

export function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

/**
 * Split `--pages "/,/docs"` into paths. The leading `/` is optional, so `home,docs`
 * style input works too, and `.` means the home page. Each result starts with one `/`.
 */
export function parsePages(raw: string | undefined): string[] {
  const pages = (raw ?? '/')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  if (pages.length === 0) return ['/'];
  const out: string[] = [];
  for (const p of pages) {
    if (/^[A-Za-z]:[\\/]/.test(p)) {
      throw new UsageError(
        `page "${p}" is a Windows path. Git Bash rewrites arguments that start with "/". Prefix the command with MSYS_NO_PATHCONV=1, or drop the leading "/" (".,docs").`,
      );
    }
    if (p.startsWith('//') || /^[a-z][a-z0-9+.-]*:/i.test(p)) {
      throw new UsageError(`page "${p}" must be a path on the preview, such as /docs`);
    }
    out.push(p === '.' ? '/' : p.startsWith('/') ? p : `/${p}`);
  }
  return [...new Set(out)];
}

/** Join a base URL and a page path. The path is taken from the base URL's own path. */
export function pageUrl(base: string, page: string): string {
  return new URL(`${base.replace(/\/+$/, '')}${page}`).href;
}

/** A safe, unique PNG name: `01-docs-phone.png`. */
export function shotFileName(index: number, page: string, viewport: Viewport): string {
  const slug =
    page
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'home';
  return `${String(index + 1).padStart(2, '0')}-${slug}-${viewport.name}.png`;
}

export function parseChecklist(raw: unknown): ChecklistItem[] {
  if (!Array.isArray(raw)) throw new UsageError('checklist must be a JSON array of { "item", "done", "note" }');
  return raw.map((entry, i) => {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      throw new UsageError(`checklist[${i}] must be an object`);
    }
    const { item, done, note } = entry as Record<string, unknown>;
    if (typeof item !== 'string' || !item.trim())
      throw new UsageError(`checklist[${i}].item must be a non-empty string`);
    if (typeof done !== 'boolean') throw new UsageError(`checklist[${i}].done must be true or false`);
    if (note !== undefined && note !== null && typeof note !== 'string') {
      throw new UsageError(`checklist[${i}].note must be a string`);
    }
    return { item: item.trim(), done, note: typeof note === 'string' ? note.trim() : '' };
  });
}

/** Readable UTC time from an ISO string, such as `2026-12-09 14:05 UTC`. */
function readableTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

// Icons from Lucide (ISC license): check, x and triangle-alert. Stroke width 2, 24px.
const ICON_PATHS = {
  check: '<path d="M20 6 9 17l-5-5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  alert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
};

function icon(name: keyof typeof ICON_PATHS): string {
  return `<svg class="icon" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICON_PATHS[name]}</svg>`;
}

/** A status label: icon plus text, never colour alone. */
function status(kind: 'success' | 'error' | 'warning', text: string): string {
  const name = kind === 'success' ? 'check' : kind === 'error' ? 'x' : 'alert';
  return `<span class="status status--${kind}">${icon(name)}<span>${escapeHtml(text)}</span></span>`;
}

// Base tokens and rules for the review page. The page needs no external stylesheet.
const FALLBACK_CSS = `
:root {
  color-scheme: light;
  --color-canvas: #FAF7F0;
  --color-surface: #F1EBDD;
  --color-surface-strong: #E8E0CF;
  --color-text: #1A1713;
  --color-text-muted: #3D372F;
  --color-border: #5C5346;
  --color-primary: #0A3C8C;
  --color-primary-hover: #072B66;
  --color-primary-text: #FFFFFF;
  --color-primary-tint: #E7EDF7;
  --color-visited: #5A2A82;
  --color-success: #095225;
  --color-success-tint: #E4EFE5;
  --color-warning: #6F3800;
  --color-warning-tint: #F6EAD8;
  --color-error: #8A1919;
  --color-error-tint: #F7E6E2;
  --color-focus-inner: #1A1713;
  --color-focus-outer: #FFD21F;
  --color-selection: #0A3C8C;
  --color-selection-text: #FFFFFF;
  --font-body: "Atkinson Hyperlegible", "Noto Sans Devanagari", "Noto Sans Oriya", Verdana, system-ui, sans-serif;
  --font-mono: "Atkinson Hyperlegible Mono", ui-monospace, "Cascadia Mono", Consolas, monospace;
  --text-small: 1.125rem;
  --text-body: 1.25rem;
  --text-h3: 1.5rem;
  --text-h2: 1.875rem;
  --text-h1: 2.375rem;
  --leading-body: 1.7;
  --leading-heading: 1.3;
  --measure: 56ch;
  --page-width: 72rem;
  --space-1: 0.5rem;
  --space-2: 1rem;
  --space-3: 1.5rem;
  --space-4: 2rem;
  --space-6: 3rem;
  --space-8: 4rem;
  --radius: 0.5rem;
  --border-width: 2px;
  --target: 3rem;
}
*, *::before, *::after { box-sizing: border-box; }
body {
  margin: 0;
  background: var(--color-canvas);
  color: var(--color-text);
  font-family: var(--font-body);
  font-size: var(--text-body);
  line-height: var(--leading-body);
  overflow-wrap: break-word;
}
h1, h2, h3 { line-height: var(--leading-heading); font-weight: 700; margin: var(--space-6) 0 var(--space-2); }
h1 { font-size: var(--text-h1); margin-top: 0; }
h2 { font-size: var(--text-h2); }
h3 { font-size: var(--text-h3); }
p { max-width: var(--measure); }
a { color: var(--color-primary); text-decoration: underline; text-underline-offset: 0.2em; }
a:visited { color: var(--color-visited); }
a:hover { color: var(--color-primary-hover); }
:focus-visible {
  outline: 3px solid var(--color-focus-inner);
  outline-offset: 3px;
  box-shadow: 0 0 0 6px var(--color-focus-outer);
}
::selection { background: var(--color-selection); color: var(--color-selection-text); }
.container { width: 100%; max-width: var(--page-width); margin-inline: auto; padding-inline: var(--space-2); }
.page { padding-block: var(--space-6) var(--space-8); }
.skip-link {
  position: absolute;
  left: var(--space-2);
  top: -10rem;
  padding: var(--space-2) var(--space-3);
  background: var(--color-primary);
  color: var(--color-primary-text);
  font-weight: 700;
  border-radius: var(--radius);
}
.skip-link:visited { color: var(--color-primary-text); }
.skip-link:focus { top: var(--space-2); }
.status { display: inline-flex; align-items: center; gap: var(--space-1); font-weight: 700; }
.status--success { color: var(--color-success); }
.status--warning { color: var(--color-warning); }
.status--error { color: var(--color-error); }
.icon { width: 1.5rem; height: 1.5rem; flex: none; }
code, pre { font-family: var(--font-mono); }
`;

// Layout for this page only. Every value comes from a token.
const PAGE_CSS = `
.review-header { padding-block: var(--space-3) 0; }
.review-kicker { margin: 0; }
.review-facts { display: grid; gap: var(--space-2); grid-template-columns: repeat(auto-fit, minmax(min(100%, 16rem), 1fr)); margin: 0; }
.review-facts > div { background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius); padding: var(--space-2) var(--space-3); }
.review-facts dt { font-weight: 700; }
.review-facts dd { margin: 0; overflow-wrap: anywhere; }
.review-toc ul { padding-left: var(--space-3); }
.review-toc li { min-height: var(--target); display: list-item; }
.review-toc a { display: inline-block; min-height: var(--target); padding-block: var(--space-1); }
.screen-set { border-top: var(--border-width) solid var(--color-border); margin-top: var(--space-4); padding-top: var(--space-2); }
.shots { display: grid; gap: var(--space-3); grid-template-columns: repeat(auto-fit, minmax(min(100%, 18rem), 1fr)); align-items: start; }
.shot { margin: 0; }
.shot img { display: block; width: 100%; height: auto; object-fit: cover; object-position: top; border: var(--border-width) solid var(--color-border); border-radius: var(--radius); background: var(--color-surface); }
.shot--phone img { aspect-ratio: 390 / 844; }
.shot--tablet img { aspect-ratio: 820 / 1180; }
.shot--desktop img { aspect-ratio: 1440 / 900; }
.shot figcaption { margin-top: var(--space-1); }
.shot figcaption a { display: inline-block; min-height: var(--target); padding-block: var(--space-1); }
.shot-missing { border: var(--border-width) dashed var(--color-border); border-radius: var(--radius); background: var(--color-surface); padding: var(--space-3); }
.checklist { list-style: none; padding: 0; margin: 0; }
.checklist li { border: var(--border-width) solid var(--color-border); border-radius: var(--radius); padding: var(--space-2) var(--space-3); margin-bottom: var(--space-2); }
.checklist li.is-open { background: var(--color-warning-tint); }
.checklist .item-text { display: block; font-weight: 700; }
.checklist .item-note { margin: var(--space-1) 0 0; color: var(--color-text-muted); }
.check-output { margin: 0; padding: var(--space-2) var(--space-3); background: var(--color-surface); border: var(--border-width) solid var(--color-border); border-radius: var(--radius); font-size: var(--text-small); white-space: pre-wrap; overflow-wrap: anywhere; }
.review-next { background: var(--color-primary-tint); border: var(--border-width) solid var(--color-primary); border-radius: var(--radius); padding: var(--space-3); margin-top: var(--space-6); }
.review-next h2 { margin-top: 0; }
`;

function shotFigure(page: PageResult, pageIndex: number, vp: Viewport): string {
  const shot = page.shots[vp.name] ?? { error: 'No screenshot was taken.' };
  const what = `${vp.label}, ${vp.width} px wide`;
  const head = `<figure class="shot shot--${vp.name}" data-slot="${vp.name}" data-page="${pageIndex + 1}">`;
  if (!shot.file) {
    return `${head}<div class="shot-missing">${status('warning', 'Not captured')}<p>${escapeHtml(shot.error ?? 'No screenshot was taken.')}</p></div><figcaption>${escapeHtml(what)}.</figcaption></figure>`;
  }
  const file = escapeHtml(shot.file);
  const alt = escapeHtml(
    `Screenshot of ${page.path} at ${vp.label.toLowerCase()} width, ${vp.width} px. Top of the page.`,
  );
  const warn = shot.error ? `<p>${status('warning', 'Warning')} ${escapeHtml(shot.error)}</p>` : '';
  return `${head}<img src="${file}" alt="${alt}" width="${vp.width}" height="${vp.height}" loading="lazy">${warn}<figcaption>${escapeHtml(what)}. <a href="${file}">Open the full-size ${escapeHtml(vp.label.toLowerCase())} screenshot of ${escapeHtml(page.path)}</a></figcaption></figure>`;
}

/** The whole review page. Pure: every inserted string is escaped. */
export function buildReviewHtml(input: ReviewInput): string {
  const title = input.title.trim() || 'this build';
  const done = input.checklist.filter(c => c.done).length;
  const open = input.checklist.length - done;

  const previewNote = input.previewLive
    ? 'Open it to click through the build yourself.'
    : 'This address worked while the screenshots were taken. Run the script again with --serve to keep it up.';

  const facts = [
    `<div><dt>Preview</dt><dd><a href="${safeHref(input.previewUrl)}">${escapeHtml(input.previewUrl)}</a><br>${escapeHtml(previewNote)}</dd></div>`,
    `<div><dt>Features done</dt><dd>${done} of ${input.checklist.length}</dd></div>`,
    `<div><dt>Pages shown</dt><dd>${input.pages.length}, each at 3 widths</dd></div>`,
    `<div><dt>Check files</dt><dd>${input.checks.length}</dd></div>`,
    `<div><dt>Made</dt><dd><time datetime="${escapeHtml(input.generatedAt)}">${escapeHtml(readableTime(input.generatedAt))}</time></dd></div>`,
  ].join('\n');

  const screens = input.pages
    .map((page, i) => {
      const id = `page-${i + 1}`;
      const figures = VIEWPORTS.map(vp => shotFigure(page, i, vp)).join('\n');
      return `<section class="screen-set" aria-labelledby="${id}">
<h3 id="${id}">Page <code>${escapeHtml(page.path)}</code></h3>
<p><a href="${safeHref(page.url)}">Open ${escapeHtml(page.path)} in the preview</a></p>
<div class="shots">
${figures}
</div>
</section>`;
    })
    .join('\n');

  const checklist =
    input.checklist.length === 0
      ? `<p>${status('warning', 'No checklist')} No checklist file was given. Pass --checklist with a JSON list of features.</p>`
      : `${open > 0 ? `<p>${status('warning', `${open} not done`)} The items that are not done have notes below.</p>` : `<p>${status('success', 'All done')} Every listed feature is done.</p>`}
<ul class="checklist">
${input.checklist
  .map(
    c =>
      `<li class="${c.done ? 'is-done' : 'is-open'}" data-item>${c.done ? status('success', 'Done') : status('error', 'Not done')}<span class="item-text">${escapeHtml(c.item)}</span>${c.note ? `<p class="item-note">${escapeHtml(c.note)}</p>` : ''}</li>`,
  )
  .join('\n')}
</ul>`;

  const checks =
    input.checks.length === 0
      ? `<p>${status('warning', 'No checks')} No check output was given. Pass --checks with the build, test, lint and audit output.</p>`
      : input.checks
          .map(
            (c, i) => `<section aria-labelledby="check-${i + 1}" data-check>
<h3 id="check-${i + 1}">${escapeHtml(c.name)}</h3>
<pre class="check-output"><code>${escapeHtml(c.text.trimEnd()) || '(empty file)'}</code></pre>
</section>`,
          )
          .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>Review ${escapeHtml(title)} before deploy</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="${FONTS_CSS}">
<style>${FALLBACK_CSS}</style>
<style>${PAGE_CSS}</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to main content</a>
<header class="container review-header">
<p class="review-kicker">${status('warning', 'Waiting for your approval')}</p>
</header>
<main id="main" class="container page">
<h1>Review ${escapeHtml(title)} before deploy</h1>
<p>Nothing has been deployed, pushed or published yet. Look at the screens, the feature checklist and the checks. Then approve the deploy, or say what to change.</p>
<section aria-labelledby="summary">
<h2 id="summary">Summary</h2>
<dl class="review-facts">
${facts}
</dl>
<nav class="review-toc" aria-label="On this page">
<ul>
<li><a href="#screens">Screens</a></li>
<li><a href="#checklist">Feature checklist</a></li>
<li><a href="#checks">Checks</a></li>
<li><a href="#next">Next step</a></li>
</ul>
</nav>
</section>
<section aria-labelledby="screens">
<h2 id="screens">Screens</h2>
<p>Each page at phone (390 px), tablet (820 px) and desktop (1440 px) width. The small images show the top of the page. The links open the whole page.</p>
${screens}
</section>
<section aria-labelledby="checklist">
<h2 id="checklist">Feature checklist</h2>
${checklist}
</section>
<section aria-labelledby="checks">
<h2 id="checks">Checks</h2>
${checks}
</section>
<section class="review-next" aria-labelledby="next">
<h2 id="next">Next step</h2>
<p>Reply <strong>approve</strong> to let Claude deploy this version. Or list what to change, and Claude fixes it and makes a new review page.</p>
</section>
</main>
<footer class="container page">
<p>Made by the build-and-show-for-approval skill. Icons from Lucide (ISC license).</p>
</footer>
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Files, server, browser
// ---------------------------------------------------------------------------

export function loadChecklist(file: string): ChecklistItem[] {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (err) {
    throw new UsageError(`cannot read checklist ${file}: ${(err as Error).message}`);
  }
  return parseChecklist(raw);
}

export function loadCheckFile(file: string): CheckFile {
  let text: string;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new UsageError(`cannot read check file ${file}: ${(err as Error).message}`);
  }
  return { name: path.basename(file).replace(/\.[^.]+$/, '') || path.basename(file), text: stripAnsi(text) };
}

const CONTENT_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.wasm': 'application/wasm',
};

export interface StaticServer {
  url: string;
  close(): Promise<void>;
}

/** Map a request path to a file inside `root`, or null. Never leaves `root`. */
export function resolveStaticPath(root: string, urlPath: string): string | null {
  let decoded: string;
  try {
    decoded = decodeURIComponent(urlPath.split('?')[0].split('#')[0]);
  } catch {
    return null;
  }
  if (decoded.includes('\0')) return null;
  const base = path.resolve(root);
  const full = path.resolve(base, `.${path.posix.normalize(`/${decoded}`)}`);
  const rel = path.relative(base, full);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const candidates = [full, path.join(full, 'index.html')];
  if (!path.extname(full)) candidates.push(`${full}.html`);
  for (const c of candidates) {
    try {
      if (fs.statSync(c).isFile()) return c;
    } catch {
      // Not this candidate; try the next one.
    }
  }
  return null;
}

/** Serve a static folder on a free loopback port. */
export function serveStatic(dir: string): Promise<StaticServer> {
  const root = path.resolve(dir);
  const server = http.createServer((req, res) => {
    const file = req.method === 'GET' || req.method === 'HEAD' ? resolveStaticPath(root, req.url ?? '/') : null;
    if (!file) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const type = CONTENT_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('static server has no port'));
        return;
      }
      resolve({
        url: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise<void>(done => {
            server.closeAllConnections();
            server.close(() => done());
          }),
      });
    });
  });
}

interface PwResponse {
  status(): number;
}
interface PwPage {
  goto(url: string, options?: { waitUntil?: 'load' | 'networkidle'; timeout?: number }): Promise<PwResponse | null>;
  screenshot(options: { path: string; fullPage?: boolean }): Promise<unknown>;
}
interface PwContext {
  newPage(): Promise<PwPage>;
  close(): Promise<void>;
}
interface PwBrowser {
  newContext(options?: Record<string, unknown>): Promise<PwContext>;
  close(): Promise<void>;
}
export interface Chromium {
  launch(options?: Record<string, unknown>): Promise<PwBrowser>;
}

/**
 * Load Playwright at run time, from the plugin data folder.
 * Installed plugins get no node_modules, so this looks next to the script, then in
 * `dataDir` (the plugin data folder, passed by --data-dir), then in CLAUDE_PLUGIN_DATA,
 * then in the current project.
 */
export async function loadChromium(dataDir?: string): Promise<Chromium> {
  const bases: string[] = [import.meta.url];
  for (const dir of [dataDir, process.env.CLAUDE_PLUGIN_DATA]) {
    if (dir) bases.push(pathToFileURL(path.join(path.resolve(dir), 'x.js')).href);
  }
  bases.push(pathToFileURL(path.join(process.cwd(), 'x.js')).href);
  const errors: string[] = [];
  for (const base of bases) {
    let resolved: string;
    try {
      resolved = createRequire(base).resolve('playwright');
    } catch (err) {
      errors.push(`${base}: ${(err as Error).message.split('\n')[0]}`);
      continue;
    }
    const pw = await import(pathToFileURL(resolved).href);
    const chromium = (pw.chromium ?? pw.default?.chromium) as Chromium | undefined;
    if (chromium) return chromium;
    errors.push(`${resolved}: no chromium export`);
  }
  throw new Error(
    [
      'review-page needs playwright for the screenshots.',
      `Install once: npm install --prefix "<data-dir>" playwright@${PLAYWRIGHT_VERSION}`,
      'Then: node "<data-dir>/node_modules/playwright/cli.js" install chromium',
      'Then pass --data-dir "<data-dir>". The skill uses the plugin data folder.',
      'Or pass --no-screenshots to write the page without them.',
      `Looked in: ${errors.join(' | ')}`,
    ].join('\n'),
  );
}

/** Take every page at every width. Fills `pages[i].shots` and returns the number of problems. */
export async function takeScreenshots(chromium: Chromium, pages: PageResult[], outDir: string): Promise<number> {
  const browser = await chromium.launch();
  let problems = 0;
  try {
    for (const vp of VIEWPORTS) {
      const context = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        colorScheme: 'light',
        reducedMotion: 'reduce',
      });
      try {
        const tab = await context.newPage();
        for (const [i, page] of pages.entries()) {
          const file = shotFileName(i, page.path, vp);
          try {
            const res = await tab.goto(page.url, { waitUntil: 'load', timeout: GOTO_TIMEOUT_MS });
            await tab.screenshot({ path: path.join(outDir, file), fullPage: true });
            const code = res?.status() ?? 0;
            if (code >= 400) {
              problems++;
              page.shots[vp.name] = { file, error: `The page answered HTTP ${code}.` };
            } else {
              page.shots[vp.name] = { file };
            }
          } catch (err) {
            problems++;
            page.shots[vp.name] = { error: (err as Error).message.split('\n')[0] };
          }
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  return problems;
}

/** The command that opens a file in the default browser. */
export function openCommand(file: string, platform: NodeJS.Platform = process.platform): [string, string[]] {
  if (platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', file]];
  if (platform === 'darwin') return ['open', [file]];
  return ['xdg-open', [file]];
}

function openFile(file: string): void {
  const [cmd, args] = openCommand(file);
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore' });
  child.on('error', err => process.stderr.write(`review-page: could not open the browser: ${err.message}\n`));
  child.unref();
}

// ---------------------------------------------------------------------------
// CLI
// ---------------------------------------------------------------------------

export const USAGE = [
  'Usage: node review-page.ts (--url <base url> | --dir <static folder>) [--pages "/,/docs"]',
  '  [--checklist <file.json>] [--checks <file>]... [--out <dir>] [--data-dir <dir>]',
  '  [--title <text>] [--serve] [--no-open] [--no-screenshots]',
].join('\n');

export interface Options {
  url?: string;
  dir?: string;
  pages: string[];
  checklist?: string;
  checks: string[];
  out?: string;
  dataDir?: string;
  title: string;
  serve: boolean;
  open: boolean;
  screenshots: boolean;
}

export function parseCli(argv: string[]): Options {
  let values: Record<string, string | string[] | boolean | undefined>;
  let positionals: string[];
  try {
    ({ values, positionals } = parseArgs({
      args: argv,
      allowPositionals: true,
      strict: true,
      options: {
        url: { type: 'string' },
        dir: { type: 'string' },
        pages: { type: 'string' },
        checklist: { type: 'string' },
        checks: { type: 'string', multiple: true },
        out: { type: 'string' },
        'data-dir': { type: 'string' },
        title: { type: 'string' },
        serve: { type: 'boolean' },
        'no-open': { type: 'boolean' },
        'no-screenshots': { type: 'boolean' },
        help: { type: 'boolean', short: 'h' },
      },
    }));
  } catch (err) {
    throw new UsageError((err as Error).message);
  }
  if (values.help) throw new HelpRequest();
  if (positionals.length > 0) {
    throw new UsageError(`unexpected argument "${positionals[0]}". Repeat --checks for each file.`);
  }
  const url = typeof values.url === 'string' ? values.url.trim() : undefined;
  const dir = typeof values.dir === 'string' ? values.dir.trim() : undefined;
  if (Boolean(url) === Boolean(dir)) throw new UsageError('pass exactly one of --url or --dir');
  if (url && !/^https?:\/\/[^/\s]+/i.test(url))
    throw new UsageError(`--url must be an http or https URL, got "${url}"`);
  if (dir && !fs.existsSync(dir)) throw new UsageError(`--dir ${dir} does not exist`);
  if (dir && !fs.statSync(dir).isDirectory()) throw new UsageError(`--dir ${dir} is not a folder`);
  if (values.serve && !dir) throw new UsageError('--serve works only with --dir');
  const str = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
  return {
    url,
    dir,
    pages: parsePages(str(values.pages)),
    checklist: str(values.checklist),
    checks: Array.isArray(values.checks) ? values.checks.map(c => c.trim()).filter(Boolean) : [],
    out: str(values.out),
    dataDir: str(values['data-dir']),
    title: str(values.title) ?? 'this build',
    serve: values.serve === true,
    open: values['no-open'] !== true,
    screenshots: values['no-screenshots'] !== true,
  };
}

function waitForStop(): Promise<void> {
  return new Promise(resolve => {
    process.once('SIGINT', resolve);
    process.once('SIGTERM', resolve);
  });
}

export async function main(argv: string[]): Promise<number> {
  let opts: Options;
  try {
    opts = parseCli(argv);
  } catch (err) {
    if (err instanceof HelpRequest) {
      process.stdout.write(`${USAGE}\n`);
      return 0;
    }
    process.stderr.write(`review-page: ${(err as Error).message}\n${USAGE}\n`);
    return 2;
  }

  let server: StaticServer | undefined;
  try {
    const checklist = opts.checklist ? loadChecklist(opts.checklist) : [];
    const checks = opts.checks.map(loadCheckFile);
    const outDir = path.resolve(opts.out ?? fs.mkdtempSync(path.join(os.tmpdir(), 'review-page-')));
    fs.mkdirSync(outDir, { recursive: true });

    if (opts.dir) server = await serveStatic(opts.dir);
    const base = server ? server.url : (opts.url as string);
    const pages: PageResult[] = opts.pages.map(p => ({ path: p, url: pageUrl(base, p), shots: {} }));

    let problems = 0;
    if (opts.screenshots) {
      problems = await takeScreenshots(await loadChromium(opts.dataDir), pages, outDir);
    } else {
      for (const page of pages) {
        for (const vp of VIEWPORTS)
          page.shots[vp.name] = { error: 'Screenshots were turned off with --no-screenshots.' };
      }
    }

    const file = path.join(outDir, 'review.html');
    fs.writeFileSync(
      file,
      buildReviewHtml({
        title: opts.title,
        previewUrl: base,
        previewLive: Boolean(opts.url) || opts.serve,
        generatedAt: new Date().toISOString(),
        pages,
        checklist,
        checks,
      }),
      'utf8',
    );
    process.stdout.write(`${file}\n`);
    if (problems > 0) process.stderr.write(`review-page: ${problems} screenshot problem(s). See the page.\n`);
    if (opts.open) openFile(file);
    if (opts.serve && server) {
      process.stderr.write(`review-page: serving ${server.url}. Press Ctrl+C to stop.\n`);
      await waitForStop();
    }
    return problems > 0 ? 1 : 0;
  } catch (err) {
    process.stderr.write(`review-page: ${(err as Error).message}\n`);
    return 1;
  } finally {
    await server?.close();
  }
}

// import.meta.main is true when Node runs this file directly, even through a symlink or junction.
if (import.meta.main) {
  process.exitCode = await main(process.argv.slice(2));
}
