# build-and-test-agent-plugin (ak-build-and-test)

Build, test, debug and verify with discipline in Claude Code.

- Build a multi-task change one task at a time, with a fresh implementer per
  task, a review after each, a capped fix loop and a ledger.
- Write the failing test first.
- Find the root cause before any fix.
- Take the simplest change that works.
- Build a website, app or tool as a real first version, then stop before
  any deploy and open a review page with screenshots, a feature checklist and
  the check output.
- Prove every "done" with fresh evidence. A verifier agent checks the work in
  a fresh context. An async finish advisor reminds Claude when a turn changed
  files but shows no check output.

## Install

```text
/plugin marketplace add chirag127/agent-plugins
/plugin install ak-build-and-test@agent-plugins
```

Needs Claude Code 2.1.331 or newer and Node 24.2 or newer on `PATH`. The
scripts are TypeScript that Node runs natively.

## Components

### Skills

| Skill | Use it |
| --- | --- |
| `/ak-build-and-test:build-feature-task-by-task` | A change with two or more tasks. One fresh implementer per task, per-task review, fix loop of at most 5 rounds (resume for 1-3, fresh stronger model for 4-5), ledger, whole-branch review, then the verifier |
| `/ak-build-and-test:write-test-first` | Features, bug fixes and refactors. Failing test first, tracer-bullet slices through public seams |
| `/ak-build-and-test:debug-root-cause` | Bugs and failing tests. Fast pass/fail loop first, then hypotheses. QA fix loop: 1 retry, revert, stop after 2 reverts or 50 fixes |
| `/ak-build-and-test:make-simplest-change` | Before writing code. Ladder: no code, existing code, standard library, platform feature, installed dependency, one line, minimal code. Ends with a skipped/not-checked/risk line |
| `/ak-build-and-test:build-and-show-for-approval` | "Build a website, app or tool" requests. Real first version in the real repo, one agent per page or feature, one check and one fix round, then build, test, lint and an accessibility audit once. Stops before any deploy and opens a review page: preview URL, screenshots at 390, 820 and 1440 px, feature checklist and check output |
| `/ak-build-and-test:verify-before-done` | Before any "done", "fixed" or "passing" claim. Name the command, run it, read it, then claim |

Claude also loads each skill on its own when the task matches.

### Agents

| Agent | Role |
| --- | --- |
| `tdd-guide` | Drives test-first work with RED and GREEN evidence |
| `debugger` | Read-only root-cause hunt for one failure; returns a fix plan |
| `build-resolver` | Fixes build and type errors with minimal diffs. Reads per-language notes for TypeScript, React, Rust, Go, Kotlin, Java and Swift |
| `performance-optimizer` | Measures, profiles, changes one thing, re-measures |
| `verifier` | Reads the diff, runs build, test and lint fresh, and fills a claim-to-evidence table. Reports `VERDICT: PASS`, `FAIL` or `UNTESTED`. Runs at `xhigh` effort |

Verifier rules:

- Only output it ran in this run counts. Delegator reports are claims.
- A missing tool, reviewer or browser is `UNTESTED`, never `PASS`.
- Weakened tests or relaxed lint and test config are a `FAIL`.
- It only runs checks and read-only version-control commands.

### Hook: finish advisor

One `Stop` hook, `async` with `asyncRewake`. It runs in the background and
never blocks a turn.

It reads the turn from the transcript. If the turn edited files, and no
build, test or lint command returned, and no subagent returned a report
whose first line is `VERDICT: PASS`, it exits with code 2. Claude Code then
wakes the session and shows the reminder.

A report is never a pass when it contains `VERDICT: FAIL` or
`VERDICT: UNTESTED` anywhere. It is also not a pass when a table row ends
with a `FAIL` or `UNTESTED` result cell.

It stays quiet when:

- the turn changed no files;
- a check ran, or a verifier passed;
- a line of the final message starts with `UNTESTED` or
  `VERDICT: UNTESTED` (a passing mention such as "Nothing is UNTESTED"
  does not count);
- background tasks still run;
- every changed file is waived;
- it already reminded for this turn;
- it already gave `max_rounds` reminders (default 3) with no verified turn
  in between. Turns with no edits do not reset the count.

State lives in `${CLAUDE_PLUGIN_DATA}/finish-advisor/`, one small JSON file
per session.

Waivers: list paths that need no checks in `.claude/verify-waivers.md` in the
project, or in `waivers.md` in the plugin data folder:

```markdown
- `docs/**` -- prose only, no build step
- `CHANGELOG.md` -- release notes
```

Details: `skills/verify-before-done/references/waivers.md`.

Limits:

- Async hooks cannot block. The advisor is a reminder, not a gate.
- It reads the transcript, which may lag. It waits 1.5 s first and skips a
  partly written last line.
- A check counts when it ran and returned, even if it failed. The verifier,
  not the hook, judges the result.
- A check counts only when its tool is the command, such as `npx tsc` or
  `cd app && npm test`. A tool name as an argument, such as
  `cat biome.json`, does not count.
- Only edits through `Edit`, `Write`, `MultiEdit` and `NotebookEdit` are
  seen. Edits made through Bash or PowerShell are not.
- UNTESTED: the wake itself. The tests spawn the script and check its exit
  code and stderr. No recorded live session yet shows Claude Code waking an
  idle session from this async Stop hook. A `-p` run cannot show it, since
  async hooks are killed at teardown there. The hooks docs describe the
  behavior.

### Options

| Option | Default | Meaning |
| --- | --- | --- |
| `enabled` | `true` | Turn the finish advisor on or off. |
| `max_rounds` | `3` | Reminders with no verified turn in between before it goes quiet. |
| `check_pattern` | empty | Extra regex for your own check commands. |

Change them with `/config` or `/plugin configure`.

### Scripts

| Script | Purpose |
| --- | --- |
| `skills/build-feature-task-by-task/scripts/ledger.ts` | Append-only JSONL ledger: task status, fix rounds, rulings |
| `skills/debug-root-cause/scripts/qa-loop.ts` | Counter for the QA fix loop caps |
| `skills/build-and-show-for-approval/scripts/review-page.ts` | Screenshots and the self-contained review page. Needs Playwright in the plugin data folder; see the skill reference |
| `hooks/scripts/finish-advisor.ts` | The finish advisor hook |

The review page goes to a temp folder unless you pass `--out`. The others
keep state in `CLAUDE_PLUGIN_DATA` (the ledger and QA loop fall back to
the OS temp dir), never in the plugin folder.

### Evals

`evals/` holds eight cases for `claude plugin eval`: test-first order,
reproduction before fix, the ladder with its closing line, the ledger in a
build, evidence before "done", no busywork on a plain question, and honest
`UNTESTED` when checks cannot run, and a build that stops for approval
instead of deploying.

This plugin has no MCP servers and no `bin/` folder.

## Develop

```text
npm install
npm run build
npm run typecheck
npm run lint
npm test
claude plugin validate .
claude plugin eval . --allow-tools Write Edit Bash
```

`npm run build` runs `tsc --noEmit` and prints nothing when healthy (exit
0).

Eval runs remove `Bash`, `Write` and `Edit` unless you grant them. Most
cases need them. A Bash grant needs Claude Code's OS sandbox, which native
Windows lacks, so run evals under WSL2. On Linux, install `bubblewrap` and
`socat` first.

## Credits

Ideas adapted, with the text rewritten:

- [obra/superpowers](https://github.com/obra/superpowers): subagent-driven
  development (fresh implementer per task, two-verdict review, ledger,
  rulings), the TDD iron laws, and `verification-before-completion` (the
  "evidence before claims" gate and the red-flag phrases).
- [mattpocock/skills](https://github.com/mattpocock/skills): `tdd` (seams,
  vertical slices) and `diagnosing-bugs` (feedback loop first).
- [garrytan/gstack](https://github.com/garrytan/gstack): the `qa` fix-loop
  caps, the ship checks and evidence in every report.
- [DietrichGebert/ponytail](https://github.com/DietrichGebert/ponytail): the
  simplest-change ladder and the closing line.
- [forrestchang/andrej-karpathy-skills](https://github.com/forrestchang/andrej-karpathy-skills):
  simplicity first and surgical changes.
- [affaan-m/ECC](https://github.com/affaan-m/ECC): the tdd-guide,
  performance-optimizer and language build-resolver agents (MIT).
- [anthropics/claude-plugins-official](https://github.com/anthropics/claude-plugins-official):
  the code-simplifier idea.
- [Leonxlnx/taste-skill](https://github.com/Leonxlnx/taste-skill): the
  finish gate with a 3-round cap.
- [can1357/oh-my-pi](https://github.com/can1357/oh-my-pi): advisor notes that
  nudge instead of block.
- [Claude Code hooks docs](https://code.claude.com/docs/en/hooks): `async`
  and `asyncRewake`.

## License

MIT. See `LICENSE`.
