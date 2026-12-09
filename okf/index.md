---
okf_version: "0.3"
type: Index
title: ak-build-and-test knowledge
description: Design notes for the ak-build-and-test plugin - task-by-task build, test-first work, debugging, the simplest-change ladder and verification.
tags: [plugin, build, tdd, debugging, verification, hooks]
license: MIT
---

# ak-build-and-test

## What it is

A Claude Code plugin with six skills (`build-feature-task-by-task`,
`build-and-show-for-approval`,
`write-test-first`, `debug-root-cause`, `make-simplest-change`,
`verify-before-done`), five agents (`tdd-guide`, `debugger`,
`build-resolver`, `performance-optimizer`, `verifier`), one async Stop hook
(the finish advisor) and three helper scripts.

## Decisions

- 2026-12-09: added `build-and-show-for-approval` and `review-page.ts` (user
  decision). It builds the real first version in fast mode, stops before any
  deploy, and opens a self-contained review page. Playwright resolves from
  `--data-dir`, `CLAUDE_PLUGIN_DATA` or the project, with no heavy package
  dependency in this repo.
- 2026-12-09: the former verify plugin merged in (user decision). One plugin
  now covers build, test and verify, so `build-feature-task-by-task` no
  longer needs a
  plugin dependency for its verifier.
- 2026-12-09: skills renamed so each name starts with a verb and says its
  goal. Descriptions are one line under 200 characters.
- One `build-resolver` agent reads per-language notes in
  `skills/build-feature-task-by-task/references/resolvers/` instead of seven
  language agents. This keeps the agent count low across the marketplace.
- Fix loop: at most 5 rounds per task. Rounds 1-3 resume the implementer;
  rounds 4-5 start a fresh one on a stronger model; then park with a ruling.
- QA fix loop caps: 1 retry, revert, stop after 2 reverts, at most 50 fixes,
  self-review every 5 fixes. Taken from gstack `qa`.
- State lives in `CLAUDE_PLUGIN_DATA`. The ledger and QA loop fall back to the
  OS temp dir. The plugin root changes on update, so nothing is written there.
- No `dist/` yet. A generator writes it later, for other agent CLIs.
- Model choices use aliases only: `inherit`, `sonnet`, `opus`, `haiku`.

## Finish advisor

- An async `Stop` hook with `asyncRewake: true`. Exit code 2 wakes Claude
  even when the session is idle, and stderr is shown as a system reminder.
  Async hooks cannot block, so it only advises.
  Source: <https://code.claude.com/docs/en/hooks> (checked 2026-12-09).
- `last_assistant_message` comes from the Stop input. The transcript may lag,
  so the script waits 1.5 s and skips a partly written last line.
- Plugin agents ignore `hooks`, `mcpServers`, `permissionMode` and
  `initialPrompt`, so the verifier sets none of them.
  Source: <https://code.claude.com/docs/en/plugins/components> (checked
  2026-12-09).
- The wake from an async Stop hook is UNTESTED in a live session. Tests only
  spawn the script. A `-p` run cannot prove it, since async hooks are killed
  at teardown there. To record it: run `claude --plugin-dir <dir>`, make one
  unverified Edit, and note the wake, the reminder text and the date here.
- The 3-round cap stops reminder loops. It resets after a verified turn.
- A missing check is `UNTESTED`, never `PASS`.

## Map

- Skills: `skills/<name>/SKILL.md`, details in `references/`.
- Agents: `agents/*.md`.
- Hook: `hooks/hooks.json`, script in `hooks/scripts/finish-advisor.ts`.
- Scripts and tests: `skills/*/scripts/*.ts`, `tests/*.test.ts`.
- Evals: `evals/<case>/prompt.md` and `graders/`.
