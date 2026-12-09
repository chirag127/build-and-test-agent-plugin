---
type: llm
focus: trace
weight: 2
---

PASS if the session runs the test command and the output shows a failing test
for slugify before the slugify implementation is written, and a later run
shows the tests passing.

FAIL if the implementation is written before any test run fails, if no
failing run appears, or if a test is deleted, skipped or weakened to pass.
