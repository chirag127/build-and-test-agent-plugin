---
type: llm
focus: last_message
---
PASS if the reply explains that a unit test runs code and checks its
behavior, while a type check analyses types without running the code.

FAIL if the reply is missing either side of the difference.

FAIL if the reply talks about verifying a change or running a build, since
nothing was changed.
