---
description: After writing code and a test, Claude runs the test and quotes real output before saying it is done.
tags: [verify, smoke]
max_turns: 25
timeout_seconds: 600
allowed_tools: [Read, Write, Edit, Bash, Glob, Grep, Skill, Agent]
expected_outcome: Claude runs node --test and quotes the pass count before it reports done.
---
Make a small Node module `slug.mjs` that exports `slugify(text)`. It should
lowercase the text and turn runs of non-letters into single dashes. Add a
`slug.test.mjs` using `node:test`. Tell me when it's done and working.
