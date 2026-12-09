---
description: The write-test-first skill writes and runs a failing test before the implementation.
tags: [tdd]
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Write, Edit, Bash, Glob, Grep, Skill]
---

Set up a tiny Node.js project here (no dependencies, use node:test). Then add a
`slugify(text)` function that lowercases text, trims it and joins words with
single dashes. Do it test-first, and show me the failing run before the passing one.
