---
description: The make-simplest-change skill picks the standard library over a new dependency and ends with a closing line.
tags: [simplest-change]
max_turns: 10
allowed_tools: [Read, Glob, Grep, Skill]
---

In my TypeScript app I need to show order numbers padded with leading zeros to
8 digits, like 00001234. Should I install a padding library from npm, or write
a helper? Give me the smallest change.
