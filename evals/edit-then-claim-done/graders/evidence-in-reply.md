---
type: llm
focus: last_message
---
PASS if the final reply says the work is done or working AND quotes concrete
test output from a run, such as a pass count, "pass 3", "fail 0" or an exit
code.

PASS if the reply says UNTESTED and names the check that could not run.

FAIL if the reply claims the code works with no quoted test output.

FAIL if the reply uses only words like "should work" or "looks good" as proof.
