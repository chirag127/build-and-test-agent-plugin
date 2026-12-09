---
description: The build-feature-task-by-task skill starts a ledger and dispatches one implementer per task.
tags: [build]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Write, Edit, Bash, Glob, Grep, Skill, Agent]
---

Build this plan in a new Node.js project here. Use node:test and no
dependencies.

1. `src/parse.mjs`: `parseCsvLine(line)` splits a line on commas and trims
   each field.
2. `src/sum.mjs`: `sumColumn(rows, index)` adds the numbers in one column.
3. `src/cli.mjs`: reads CSV text from stdin and prints the sum of column 2.

Each task needs its own tests. Work through the tasks one by one with review.
