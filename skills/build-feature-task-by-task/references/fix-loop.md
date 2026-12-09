# Fix loop

A task enters the fix loop when its review reports any of these:

- a spec-compliance failure,
- a CRITICAL or WARN finding,
- a gap that you confirmed yourself.

## Rounds

Ask the ledger for the next round. It counts rounds per task and tells you
what to do. Run the `round` command from step 7 of the build-feature-task-by-task SKILL.md. Use
the script and data paths shown there, already filled in. This file is not
expanded, so `<ledger>` and `<data>` below stand for those paths:

```bash
node "<ledger>" round --plan <plan> --data "<data>" --task <id> --note "<finding ids>"
```

Use the same `<data>` path as `init`. Otherwise the rounds land in another
ledger and the cap is lost.

| Round | Action |
| --- | --- |
| 1-3 | `resume`: resume the same implementer with the findings |
| 4-5 | `fresh-stronger`: start a fresh implementer on `opus` with a new brief, the findings and what failed before |
| 6+ | `park`: stop fixing; record a ruling for each open finding |

Each round ends with a scoped re-review of only the new diff and the
findings it claims to fix.

## Breaker

Stop the loop early and park when:

- the same finding comes back twice with the same root cause,
- a fix creates more findings than it closes,
- the fix needs a design change outside the task.

## Parking

A parked finding gets a ruling:

```text
Ruling: <decision> - <why> - <cost if wrong>
```

Example: `Ruling: ship without retry on 503 - upstream retries already - duplicate requests if upstream stops retrying`.

Then mark the task `parked` or `complete` and move on. List parked findings
in the final report.
