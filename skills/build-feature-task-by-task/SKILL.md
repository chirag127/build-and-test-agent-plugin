---
name: build-feature-task-by-task
description: Build a multi-task change one task at a time, with a fresh implementer, a review and a capped fix loop per task, plus a ledger. Ends with the verifier agent.
---

# Build, one task at a time

Use this when a change splits into two or more tasks, or when a plan exists.
Skip it for a one-file edit; do that directly.

Core idea: fresh subagents, plus a review after each task, plus one final
review, give high quality with fast iteration. A subagent sees only the
context you build for it, never your session history.

## Steps

1. **Ledger first.** Start the ledger before the first dispatch:

   ```bash
   node "${CLAUDE_SKILL_DIR}/scripts/ledger.ts" init --plan <plan> --data "${CLAUDE_PLUGIN_DATA}"
   ```

   The ledger and `git log` are your recovery map after compaction. Format
   and commands: [references/ledger.md](references/ledger.md).

   Paths: this file shows the script and data paths filled in. Reference
   files do not, and the Bash tool does not set these variables. Reuse the
   exact paths from the commands above in every ledger call.
2. **Read the plan and spec.** When they conflict, the spec wins. Scan for
   conflicts between tasks (shared files, ordering) and record each call as a
   ruling.
3. **Split into tasks.** Each task has one goal, its files and a check. Tasks
   that touch the same files run in order. Tasks with disjoint files may run
   in parallel.
4. **Dispatch one fresh implementer per task.** Record the base commit. Write
   the brief from [references/implementer-brief.md](references/implementer-brief.md).
   Copy binding values from the spec word for word. Do not paste history from
   earlier tasks. Mark the task `dispatched`.
5. **Read the status.** The implementer returns `DONE`, `DONE_WITH_CONCERNS`,
   `NEEDS_CONTEXT` or `BLOCKED`, plus a short summary. Anything but `DONE`
   needs your action first: answer the question, add context, or split the
   task.
6. **Review each task in a fresh reviewer.** Give it the diff since the base
   commit, the brief and the report. Ask for two verdicts: spec compliance and
   code quality. The implementer's self-review never counts as either. Do not
   pre-judge findings for the reviewer.
7. **Fix loop.** A spec failure, a CRITICAL or WARN finding, or a confirmed gap
   starts a round. Ask the ledger for each round before you act. It counts
   rounds per task and enforces the 5-round cap:

   ```bash
   node "${CLAUDE_SKILL_DIR}/scripts/ledger.ts" round --plan <plan> --data "${CLAUDE_PLUGIN_DATA}" --task <id> --note "<finding ids>"
   ```

   Follow its `action`: `resume` (rounds 1-3) resumes the same implementer,
   `fresh-stronger` (rounds 4-5) starts a fresh implementer on a stronger
   model, `park` (round 6+) parks the finding with a ruling. Details:
   [references/fix-loop.md](references/fix-loop.md).
8. **Close the task.** When the review is clean, or every open finding is
   parked with a ruling, mark it `complete` in the ledger.
9. **Whole-branch review.** After all tasks, run one review of the full diff
   on `opus` at high effort. Make one fix wave. Then run the `verifier`
   agent (`ak-build-and-test:verifier`) against the original goal. Report
   only after it passes.

## Build breaks

When a build, type-check or compile step fails, hand it to the
`build-resolver` agent. It reads the per-language notes in
`references/resolvers/` (TypeScript, React, Rust, Go, Kotlin, Java, Swift).

## Keep moving

Do not pause between tasks for check-ins. When a call has a sensible default,
record it and go on:

```bash
node "${CLAUDE_SKILL_DIR}/scripts/ledger.ts" ruling --plan <plan> --data "${CLAUDE_PLUGIN_DATA}" \
  --decision "<what>" --why "<why>" --cost "<cost if wrong>"
```

Stop and ask only for: an irreversible or destructive step, a
security-sensitive action, an external side effect such as a push, merge or
publish, or a plan so broken that every path is a guess.

## Model roles

Use model aliases only (`inherit`, `sonnet`, `opus`, `haiku`), never raw IDs.

| Role | Model |
| --- | --- |
| Mechanical task (rename, wiring) | `sonnet` or `inherit` |
| Integration task | `inherit` |
| Fix rounds 4-5, architecture | `opus` |
| Per-task reviewer | `sonnet` or stronger |
| Whole-branch review | `opus`, high effort |

## Excuses that do not hold

| Excuse | Why the step stays |
| --- | --- |
| "Close enough to the spec" | Spec drift compounds across tasks |
| "The fix was small, skip the re-review" | Small fixes break neighbours |
| "Ledger bookkeeping is overhead" | Without it, compaction loses the plan |
| "The implementer already reviewed it" | Self-review misses its own blind spots |
