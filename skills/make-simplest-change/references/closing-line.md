# Closing line

End every reply about a change with one line in this form:

```text
Skipped: <what you chose not to do>. Not checked: <what you did not verify>. Risk: <what could go wrong, or "none known">.
```

## Examples

```text
Skipped: no new dependency; used padStart. Not checked: Node 14 support. Risk: none known.
```

```text
Skipped: did not refactor the old parser. Not checked: Windows paths with spaces. Risk: CRLF input may still split wrong.
```

## Rules

- Be specific. "Not checked: edge cases" says nothing.
- "Not checked" lists real gaps in your verification, such as a platform,
  input or test you did not run.
- Never write "Risk: none" when you skipped a check that could fail.
- Keep it one line. Put longer caveats in the body.
