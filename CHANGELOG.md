# Changelog

## 0.2.0

- Merged in `ak-verify` (repo `verify-agent-plugin`). Its parts are renamed
  from `ak-verify:*` to `ak-build-and-test:*`. Its own git history is not
  kept; this entry records the merge.
  - Agent: `verifier`, now `ak-build-and-test:verifier`.
  - Skill: `verify` renamed to `verify-before-done`.
  - Hook: the async Stop finish advisor, with `asyncRewake`, a round cap,
    waivers and state in `CLAUDE_PLUGIN_DATA`.
  - `userConfig`: `enabled`, `max_rounds` and `check_pattern`.
  - Tests and three eval cases: `edit-then-claim-done`, `question-no-files`
    and `untested-honesty`.
- Dropped the dependency on `ak-verify`. The build skill now ends with this
  plugin's own `verifier` agent.
- Skill renames, so each name starts with a verb and says its goal:
  - `build` to `build-feature-task-by-task`.
  - `debug` to `debug-root-cause`.
  - `simplest-change` to `make-simplest-change`.
  - `tdd` to `write-test-first`.
- Skill descriptions are one short line under 200 characters.
- The finish advisor test hook now reads `AK_FINISH_ADVISOR_SETTLE_MS`.
- Node 24.2 or newer, for `path.matchesGlob` in the finish advisor.
- `.gitattributes` keeps every text file LF on checkout. A clone with
  `core.autocrlf=true` no longer fails lint.
- The ledger and QA loop CLIs use `import.meta.main`. Reached through a
  junction or symlink, they no longer print nothing and exit 0.

## 0.1.0

- First release.
- Skills: `build`, `tdd`, `debug`, `simplest-change`.
- Agents: `tdd-guide`, `debugger`, `build-resolver`, `performance-optimizer`.
- Per-language build notes for TypeScript, React, Rust, Go, Kotlin, Java and
  Swift, replacing seven separate resolver agents.
- Scripts: `ledger.ts` (build ledger and fix-round cap) and `qa-loop.ts`
  (QA fix-loop caps).
- Four eval cases.
