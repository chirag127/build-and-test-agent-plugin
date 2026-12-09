# Feedback loop

## Ways to build one

Roughly in order of preference:

1. A failing test at the seam that reaches the bug (unit, integration or
   end to end).
2. A `curl` or HTTP script against a running dev server.
3. A CLI call with a fixture input, diffed against a known-good output.
4. A headless browser script that asserts on the DOM, console or network.
5. A replay of a captured trace: a saved request, payload or event log.
6. A throwaway harness that runs one subsystem with mocked dependencies.
7. A property or fuzz loop over many random inputs.
8. A bisection script for `git bisect run`.
9. A differential loop that runs old and new versions on the same input.
10. A scripted human-in-the-loop check, as a last resort.

## Tighten it

- **Faster**: cut setup, run one file, use a smaller fixture.
- **Sharper**: assert the exact symptom, not "did not crash".
- **Deterministic**: pin the clock, seed randomness, isolate the file system,
  stub the network.

## Flaky bugs

Aim for a higher reproduction rate, not a perfect one. Repeat the trigger,
run in parallel, add load, or widen timing windows. Report the rate, such as
"fails 7 of 20 runs".

## Scratch files

Keep loop scripts and captures in the OS temp dir, not the repo. Delete them
when done, unless the loop becomes the regression test.
