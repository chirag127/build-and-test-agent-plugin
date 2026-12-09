# Ledger

The ledger is an append-only JSON Lines file, one per plan. It records task
status, fix rounds and rulings. Conversation memory does not survive
compaction; the ledger does.

## Location

The script picks the first of:

1. `--dir <path>`
2. `--data <path>`, then `<path>/ledgers/`. Pass the data path that the
   build-feature-task-by-task SKILL.md shows, already filled in.
3. `CLAUDE_PLUGIN_DATA/ledgers/` from the environment. The Bash tool does
   not set it, so do not rely on it there.
4. `<OS temp dir>/ak-build-and-test/ledgers/`.

Always pass the same `--data` path. A call without it can land in the temp
folder, in a different ledger from `init`.

It never writes inside the plugin folder, because that folder changes on
every update. Plan and task names allow letters, digits, `.`, `-` and `_`
only (1-80 characters).

## Commands

This file is not expanded, and the Bash tool does not set the plugin path
variables. Set `L` to the script path and `D` to the data path that the
build-feature-task-by-task SKILL.md shows, filled in:

```bash
L="<script path from SKILL.md>"
D="<data path from SKILL.md>"
node "$L" init   --plan auth-rework --data "$D" --note "spec: docs/auth.md"
node "$L" task   --plan auth-rework --data "$D" --task t1 --status dispatched
node "$L" task   --plan auth-rework --data "$D" --task t1 --status DONE
node "$L" round  --plan auth-rework --data "$D" --task t1 --note "F2 missing null check"
node "$L" ruling --plan auth-rework --data "$D" --task t1 --decision "..." --why "..." --cost "..."
node "$L" show   --plan auth-rework --data "$D"
node "$L" path   --plan auth-rework --data "$D"
```

Statuses: `todo`, `dispatched`, `DONE`, `DONE_WITH_CONCERNS`,
`NEEDS_CONTEXT`, `BLOCKED`, `review-clean`, `review-findings`, `parked`,
`complete`.

`round` prints JSON such as
`{"task":"t1","round":4,"maxRounds":5,"action":"fresh-stronger",...}`.

`show` prints a Markdown table of tasks with their latest status and round
count, then every ruling.

Errors exit with code 2 and a message on stderr.

## After compaction

Run `show`, then `git log --oneline <base>..HEAD`. Resume from the first task
that is not `complete` or `parked`.
