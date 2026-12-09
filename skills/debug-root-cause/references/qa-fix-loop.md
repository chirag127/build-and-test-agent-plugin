# QA fix loop

Use this when a QA or test pass reports several issues and you fix them in
one run.

## Rules

| Rule | Value |
| --- | --- |
| Retries per failed fix | 1 |
| After the retry also fails | Revert this run's fix, keep the regression evidence, defer the issue |
| Stop after | 2 reverts |
| Hard cap | 50 fixes per run |
| Self-review | Every 5 fixes and after any revert |

- One issue per fix. Commit each fix with its regression test. Never bundle
  unrelated fixes.
- Revert only this run's change. Never discard the user's changes.
- At a self-review, check: are fixes sprawling, touching unrelated files, or
  only low severity? If so, stop and report.

## Counter script

The script keeps the counts in a JSON file under the plugin data folder (or
the OS temp dir) and tells you what to do next.

This file is not expanded, and the Bash tool does not set the plugin path
variables. Set `Q` to the script path and `D` to the data path that the
debug-root-cause SKILL.md shows, filled in. Pass the same `--data` on every call, or
the counts land in another file and the caps are lost.

```bash
Q="<script path from SKILL.md>"
D="<data path from SKILL.md>"
node "$Q" start  --name qa-run --data "$D"   # keeps an existing loop; --force resets it
node "$Q" fix    --name qa-run --data "$D" --id ISSUE-001      # before each fix or retry
node "$Q" result --name qa-run --data "$D" --id ISSUE-001 --outcome fail
node "$Q" status --name qa-run --data "$D"
```

Each `fix` and `result` prints JSON with `action`:

| Action | Meaning |
| --- | --- |
| `apply` | Go ahead with the fix |
| `skip` | The issue is already fixed or deferred, or waits for a result |
| `keep` | The fix passed; commit it |
| `retry` | The fix failed; one more try is allowed |
| `revert` | Revert the fix and defer the issue |
| `stop` | A cap was reached; stop and report |

`checkpoint: true` means run the self-review now. `stop: true` means end the
loop after the current action.

A stop leaves no failed fix behind. When a cap stops the loop, an issue whose
fix failed and waits for its retry gets no retry. The script defers it:

- If it is the issue you asked about, the action is `revert`.
- Other such issues are listed in `revert`, for example `"revert": ["A"]`.
  Revert their failed fixes too.

At the cap, a failed fix also returns `revert`, not `retry`.

`status` lists `fixed`, `deferred` and `open` issues. An `open` issue still
waits for a result. Record it before you report.

## Report

List fixed issues with their commits, deferred issues with the evidence, any
open issues, and why the loop stopped.

Adapted from gstack qa (github.com/garrytan/gstack, MIT).
