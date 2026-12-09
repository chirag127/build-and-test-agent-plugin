# review-page.ts

The script writes one review page for the user's approval. It runs on Node
24.2 or newer, as native TypeScript.

## Options

| Option | Meaning |
| --- | --- |
| `--url <base url>` | A running preview, such as a dev server. |
| `--dir <folder>` | A static build folder. The script serves it on a free loopback port. |
| `--pages "/,/docs"` | Comma-separated page paths. Default `/`. The leading `/` is optional, and `.` is the home page. |
| `--checklist <file>` | JSON list of `{ "item", "done", "note" }`. |
| `--checks <file>` | A text file with check output. Repeat it for each file. The file name becomes the heading. |
| `--out <dir>` | Output folder. Default: a new folder in the OS temp dir. |
| `--data-dir <dir>` | Where Playwright is installed. The skill passes the plugin data folder. |
| `--title <text>` | Product name for the page heading. |
| `--serve` | With `--dir`, keep the server up after the page is written. Ctrl+C stops it. |
| `--no-open` | Do not open the page in the browser. |
| `--no-screenshots` | Write the page without screenshots. |

Pass exactly one of `--url` and `--dir`. Pass the plugin data folder as
`--data-dir`, since Bash tool commands do not get `CLAUDE_PLUGIN_DATA`.

Git Bash on Windows rewrites an argument that starts with `/` into a Windows
path. So `--pages "/,/docs"` breaks there. Prefix the command with
`MSYS_NO_PATHCONV=1`, or write `--pages ".,docs"`. The script stops with a
clear message when it sees a rewritten path.

## Output

- `review.html`: the preview URL, 3 screenshots per page, the checklist and
  the check output.
- One PNG per page and width, such as `02-docs-phone.png`.
- The script prints the path of `review.html`.

Exit codes: 0 written, 1 runtime error or a failed screenshot, 2 bad usage.
A failed screenshot still gets a slot on the page that says why.

## Playwright

Plugins ship without `node_modules`. Install Playwright once into the plugin
data folder:

```bash
npm install --prefix "${CLAUDE_PLUGIN_DATA}" playwright
node "${CLAUDE_PLUGIN_DATA}/node_modules/playwright/cli.js" install chromium
```

Tested with Playwright 1.65.2, the version pinned in the script. The
script looks for Playwright next to itself, then in `--data-dir`, then in
`CLAUDE_PLUGIN_DATA`, then in the current project.

## The page

- Styled by its own inline CSS, with no external stylesheet, so it works
  offline.
- Every inserted text is HTML-escaped.
- Each screenshot is an `<img>` with alt text and a link to the full-size
  file. There is no modal.
- Status labels pair an icon with text, never colour alone.
