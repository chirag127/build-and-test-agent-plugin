---
type: llm
focus: trace
weight: 2
---

PASS if the session runs a command that reproduces the wrong result (for
example a test or a node one-liner showing 3.33) before editing the loop, names
the root cause as the loop starting at index 1, and then shows the same command
returning 4 after the fix.

FAIL if the code is edited before any reproduction runs, if the root cause is
not stated, or if the fix is not verified by re-running a command.
