---
name: make-simplest-change
description: Pick the smallest change that solves the problem. Climb the ladder from no code to minimal code, then end with a skipped, not checked and risk line.
---

# Simplest change

The best code is the code you never wrote. Use this before writing any new
code, and when a change feels bigger than the problem.

## First, understand

- Restate the problem in one sentence.
- Trace the real code path. Do not guess at the flow.
- State your assumptions. If a requirement is unclear, say so before coding.

## Climb the ladder

Stop at the first rung that holds. Details and examples:
[references/ladder.md](references/ladder.md).

1. Does this need to exist at all?
2. Is it already in this codebase?
3. Does the standard library do it?
4. Is it a native platform feature?
5. Does an installed dependency do it?
6. Can it be one line?
7. Only then, the minimum code that works, plus one small test if it has
   logic.

## Stay surgical

- Touch only what the request needs.
- Match the existing style, even when you would write it differently.
- Mention unrelated dead code or problems; do not fix them silently.
- No speculative options, abstractions or "for later" hooks.

## Close every reply

End with one line that says what you skipped, what you did not check, and
any risk. Format: [references/closing-line.md](references/closing-line.md).
