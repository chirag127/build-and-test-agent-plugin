---
name: verify-before-done
description: Verify work before saying it is done or fixed. Run build, test and lint fresh, map each claim to evidence, and report PASS, FAIL or UNTESTED.
---

# Verify before you claim

Evidence before claims, always. Do not say work is done, fixed or passing
until fresh output from this turn proves it.

## The gate

1. Name the command that proves each claim.
2. Run it fresh and in full.
3. Read the whole output: exit code, pass and fail counts, errors.
4. Check that the output really proves the claim.
5. Only then make the claim, and quote the evidence.

Skip a step and the claim is a guess.

## How to verify

- Find the commands in the repo's `AGENTS.md`, `README.md` or manifest.
- Run build, test and lint. Paste the real output tail of each.
- Read the diff (`git status`, `git diff`) and check that no test or check
  config was weakened.
- For a change you wrote, also delegate to the `verifier` agent
  (`ak-build-and-test:verifier`).
  It checks in a fresh context and returns a claim-to-evidence table.
- If a check cannot run, start a line with `UNTESTED` and say why. Never turn a missing check
  into PASS.

## Report

End with the verdict and the evidence:

- `PASS`: every claim has fresh evidence.
- `FAIL`: a check failed. Fix it, then verify again.
- `UNTESTED`: nothing failed, but a check could not run. Name it.

## References

- `references/evidence-table.md`: the table format and what counts as
  evidence. Read it when you build a report.
- `references/waivers.md`: how to tell the finish advisor that some paths
  need no checks. Read it when the advisor reminds you about files such as
  docs.

## Red flags

"Should work", "probably", "seems to", "Done!" and trusting another agent's
success report without running the check yourself.
