# AGENTS.md

Instructions for agents working on this repo.

## What this is

`ak-build-and-test`, a Claude Code plugin. Scripts are TypeScript run
natively by Node 24.2 or newer.

## Layout

- `.claude-plugin/plugin.json`: manifest and `userConfig`.
- `skills/<name>/SKILL.md`: six skills, details in `references/`.
- `agents/*.md`: five agents, including `verifier`.
- `hooks/hooks.json`: one Stop hook, `async` and `asyncRewake`.
- `hooks/scripts/finish-advisor.ts`: the hook script.
- `skills/*/scripts/*.ts`: the ledger, QA loop and review page scripts.
- `tests/*.test.ts`: `node:test` structure and behavior tests.
- `evals/<case>/`: `claude plugin eval` cases.
- `.gitattributes`: LF for all text files. Biome expects LF, so keep it.

## Commands

| Job | Command |
| --- | --- |
| Install | `npm install` |
| Build | `npm run build` |
| Type-check | `npm run typecheck` |
| Lint | `npm run lint` |
| Test | `npm test` |
| Validate plugin | `claude plugin validate .` |
| Evals | `claude plugin eval . --allow-tools Write Edit Bash` |

Evals: runs remove `Bash`, `Write` and `Edit` unless you grant them with
`--allow-tools`. Most cases need them. A Bash grant needs Claude Code's OS
sandbox. Native Windows has no sandbox backend, so run evals under WSL2. On
Linux, install `bubblewrap` and `socat` first. Evals call the model and cost
tokens. They are not part of `npm test`.

Privacy check: the structure test reads private terms from a local,
gitignored `.private-terms.txt`, or from the file named by
`AK_PRIVATE_TERMS_FILE`. One term per line, `#` for comments, `/regex/` for
a pattern. Without a list, that one test skips. Never commit the list.

Healthy output:

```text
> npm run build
> tsc --noEmit
(no output, exit 0)

> npm run typecheck
> tsc --noEmit
(no output, exit 0)

> npm run lint
Checked 13 files in 40ms. No fixes applied.

> npm test
ℹ fail 0
ℹ skipped 1   (the private-term check, when no local list exists)

> claude plugin validate .
Validation passed
```

## Rules

- Every hook entry is `"async": true`. No blocking hooks, no
  `permissions.deny`.
- Skill names start with a verb and say their goal. Rename the folder and the
  frontmatter `name` together.
- Skill descriptions are one line under 200 characters. Agent descriptions
  stay under 300. The structure test checks both.
- Agent frontmatter uses only fields plugins support. Model values are
  aliases: `inherit`, `sonnet`, `opus`, `haiku`.
- State goes in `CLAUDE_PLUGIN_DATA` (or the OS temp dir for the ledger and
  QA loop), never the plugin folder.
- No `bin/`, no plugin-root `CLAUDE.md`.
- The repo is public. No private paths, names, hosts or keys.
- Never skip or weaken a test to get a pass.
- Short sentences in all docs.
