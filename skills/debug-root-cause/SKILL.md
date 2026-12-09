---
name: debug-root-cause
description: Find the root cause of a bug, crash or failing test before fixing it. Build a fast pass/fail loop first, then test hypotheses. Caps QA fix loops.
---

# Debug

Rule: no fix before a root cause, and no root cause before a feedback loop.

## Phase 1: build the feedback loop

This phase matters most. A tight pass/fail signal that goes red on this exact
bug does most of the work.

Done when you can name one command you have already run that is:

- red on the bug,
- deterministic,
- fast (seconds),
- runnable unattended.

Ways to build one, in order of preference, and how to tighten it:
[references/feedback-loop.md](references/feedback-loop.md).

If no loop is possible, stop. List what you tried and ask for access, a
redacted artifact (log, HAR, payload) or permission to add instrumentation.

## Phase 2: find the root cause

1. Write down hypotheses. Rank them by likelihood and cost to test.
2. Test one at a time with the loop: a log line, a breakpoint, a minimal
   experiment, `git bisect run`.
3. Eliminate or confirm each with evidence. Do not stop at the first
   plausible cause.
4. Separate the root cause from its symptoms.

For step debugging through a debug adapter, see
[references/dap.md](references/dap.md).

## Phase 3: fix

1. Turn the loop into a regression test that fails now (see the write-test-first skill).
2. Make the smallest fix for the root cause.
3. Run the loop, the new test and the full suite.
4. Remove temporary instrumentation.

## Many issues: the QA fix loop

When a QA pass finds several issues, fix them one by one under hard caps: a
failed fix gets 1 retry, then it is reverted and deferred. Stop after 2
reverts or 50 fixes. Track it with the counter script:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/qa-loop.ts" start  --name <loop> --data "${CLAUDE_PLUGIN_DATA}"
node "${CLAUDE_SKILL_DIR}/scripts/qa-loop.ts" fix    --name <loop> --data "${CLAUDE_PLUGIN_DATA}" --id <issue>
node "${CLAUDE_SKILL_DIR}/scripts/qa-loop.ts" result --name <loop> --data "${CLAUDE_PLUGIN_DATA}" --id <issue> --outcome pass
node "${CLAUDE_SKILL_DIR}/scripts/qa-loop.ts" status --name <loop> --data "${CLAUDE_PLUGIN_DATA}"
```

Run `fix` before each fix or retry, and `result` after each re-test. A
second `start` keeps the counts; `--force` resets them. Reuse these exact
paths: the reference file is not expanded, and the Bash tool does not set
these variables. Full rules: [references/qa-fix-loop.md](references/qa-fix-loop.md).

## Delegate

For a single failure whose logs would flood the conversation, hand it to the
`debugger` agent. It returns the root cause and a fix plan; it does not edit
files.

## Redaction

Replace every secret with `<REDACTED>` in commands and output you show.
Quote only the lines that carry the signal.
