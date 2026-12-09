# Implementer brief

Write one brief per task. Give the implementer everything it needs and
nothing it does not. It has no access to your conversation.

## Template

```text
Task: <task id> - <one-line goal>

Context
- Repo: <path>. Read its AGENTS.md (or CLAUDE.md) first.
- Base commit: <sha>. Work on the current branch. Do not create branches.
- Files you own: <list>. Do not edit other files.
- Interfaces you touch: <signatures, types, endpoints, copied verbatim>.

Requirements (binding, copied from the spec)
1. <requirement>
2. <requirement>

Constraints
- Write a failing test first, then the code (see the write-test-first skill).
- Never skip, delete or weaken a test. Never relax lint or type config.
- Use the repo's own build, test and lint commands: <commands>.
- Scratch files go in the OS temp dir, not the repo.
- Do not spawn subagents for this task.

Done when
- <measurable check, for example: "npm test passes, including the new test X">

Report
- Write the full report to <temp path>/<task id>-report.md.
- Return only: status (DONE | DONE_WITH_CONCERNS | NEEDS_CONTEXT | BLOCKED),
  changed files, commands run with their real output tail, open concerns.
```

## Rules for the controller

- One task per brief. No history from earlier tasks.
- Copy binding values (names, limits, formats) word for word.
- Name the check that proves the task is done.
- State the model alias in the dispatch. An omitted model inherits the
  session's model.
- Keep the brief in a file when it is long, and point to it.
