# Claim-to-evidence table

Build one row per claim. A claim is anything the report says is true: "tests
pass", "the bug is fixed", "the page has no horizontal scroll".

## Format

| # | Claim | Evidence (command or file:line) | Result |
| --- | --- | --- | --- |
| 1 | Unit tests pass | `npm test`: exit 0, 42 passed, 0 failed | PASS |
| 2 | Types check | `npm run typecheck`: exit 0, no output | PASS |
| 3 | Lint is clean | `npm run lint`: exit 1, `src/a.ts:12` unused import | FAIL |
| 4 | Bug 17 is fixed | `tests/bug17.test.ts:8` fails before, passes after | PASS |
| 5 | No check was weakened | `git diff -- biome.json tsconfig.json`: no change | PASS |
| 6 | Security reviewed | No reviewer ran | UNTESTED |

## What counts as evidence

- Output of a command run fresh in this turn, read in full, with its exit
  code.
- A `file:line` you read in this turn that shows the change.
- A diff hunk from version control.
- A screenshot or page check taken in this turn, for UI claims.

## What does not count

- Output from an earlier turn or another session.
- A log someone pasted.
- Another agent's "all green" without its command output.
- "It should work", "I'm confident", or a partial run such as one test file
  when the claim covers the suite.

## Results

- `PASS`: the evidence proves the claim.
- `FAIL`: the evidence disproves it. Give `file:line` and the error.
- `UNTESTED`: the claim could not be checked. Give the reason: tool missing,
  no reviewer, no browser, command needs a login. UNTESTED is never PASS.

## Verdict

- Every row PASS: `VERDICT: PASS`.
- Any row FAIL: `VERDICT: FAIL`.
- Otherwise, with any row UNTESTED: `VERDICT: UNTESTED`.
