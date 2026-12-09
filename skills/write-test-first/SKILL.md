---
name: write-test-first
description: Test-first work for features, bug fixes and refactors. Write one failing test, see it fail for the right reason, then write the smallest code to pass.
---

# Test-driven development

## Iron laws

1. No production code without a failing test first.
2. See the test fail, and fail for the expected reason. A typo, import error
   or broken setup is not RED.
3. Write only enough code to pass that test.
4. Never skip, delete, weaken or `.only` a test to get a pass. Never relax
   lint, type or coverage config.
5. If a test fails, fix the code, not the test. Change the test only when it
   is provably wrong, and say why.

## Before the first test

- Find the repo's own test, build and lint commands. Check the tool exists.
- Read nearby tests. Follow their framework, layout, naming and helpers.
- List the public seams you will test: the boundaries where behaviour is
  visible without reaching inside. For each, note what it catches and what it
  misses.
- State a measurable target, such as "new test `parses empty input` passes
  and the full suite is green".

## The loop

One seam, one test, one minimal change per cycle. Work in vertical slices
(tracer bullets), not all tests first. See
[references/tracer-bullets.md](references/tracer-bullets.md).

1. **RED**: write one test that describes the next behaviour.
2. Run it. Paste the failure output.
3. **GREEN**: write the smallest change that passes. Do not edit the RED test.
4. Run the test, then the full suite. Paste the pass output.
5. Next slice.

Refactor in a separate step, with the suite green before and after.

## Bug fixes

Write a test that reproduces the bug first. Run it and confirm it fails
because of the bug. Commit that test on its own when commits are wanted. Then
fix the code without editing the test.

## Good tests

- Check behaviour through public interfaces, so they survive refactoring.
- Take expected values from an independent source (the spec, a known-good
  value), never computed the way the code computes them.
- Mock only real boundaries: network, clock, randomness, third-party APIs.
- Stay independent of each other and of run order.
- Cover edge cases: empty, null, boundaries, error paths, large input,
  Unicode and special characters.

## When RED is impossible

If the behaviour already exists or the harness is broken, stop and report it.
Do not write code without RED.

For a long test-first task, hand it to the `tdd-guide` agent.
