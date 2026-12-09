// Shared helpers for the structure tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const SKIP_DIRS = new Set(['node_modules', '.git']);

/** Every file under `dir`, as a path relative to the plugin root with forward slashes. */
export function walk(dir: string = root): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(full));
    else out.push(path.relative(root, full).split(path.sep).join('/'));
  }
  return out;
}

export function read(rel: string): string {
  return fs.readFileSync(path.join(root, rel), 'utf8');
}

/** A YAML block-scalar header: `>` (folded) or `|` (literal), with an optional chomping sign. */
const BLOCK_SCALAR = /^([>|])[+-]?$/;

/**
 * Parses flat `key: value` YAML frontmatter. Returns null when there is none.
 * A block scalar (`key: >` or `key: |`) takes its indented lines: folded ones
 * join with spaces, literal ones keep their newlines. So a long block
 * description is measured in full, never as the 1-character marker.
 */
export function frontmatter(text: string): Record<string, string> | null {
  const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!match) return null;
  const out: Record<string, string> = {};
  const lines = match[1].split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const kv = /^([A-Za-z][\w-]*):\s*(.*)$/.exec(lines[i]);
    if (!kv) continue;
    const value = kv[2].trim();
    const block = BLOCK_SCALAR.exec(value);
    if (!block) {
      out[kv[1]] = value.replace(/^(['"])(.*)\1$/, '$2');
      continue;
    }
    const body: string[] = [];
    while (i + 1 < lines.length && (/^\s+\S/.test(lines[i + 1]) || lines[i + 1].trim() === '')) {
      body.push(lines[++i].trim());
    }
    while (body.length > 0 && body[body.length - 1] === '') body.pop();
    out[kv[1]] = block[1] === '>' ? body.join(' ').replace(/\s+/g, ' ').trim() : body.join('\n');
  }
  return out;
}
