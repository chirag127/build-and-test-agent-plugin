# Finish advisor waivers

The finish advisor is an async Stop hook. When a turn changed files but shows
no fresh build, test or lint run and no verifier `VERDICT: PASS`, it wakes the
session once with a reminder. It never blocks.

Some changes need no checks, such as notes or a changelog. List them in a
waivers file so the advisor stays quiet for them.

## Where waivers live

- Project: `.claude/verify-waivers.md` in the project root. Commit it if the
  whole team agrees.
- User: `waivers.md` in the plugin data folder
  (`~/.claude/plugins/data/<plugin-id>/waivers.md`). Applies to every project.

## Format

One Markdown list item per waiver: a glob, two dashes, and a reason. The
reason is required. Lines without one are ignored.

```markdown
- `docs/**` -- prose only, no build step
- `CHANGELOG.md` -- release notes
- `**/*.md` -- Markdown has no checks in this repo
```

Globs match the path relative to the project root, with forward slashes.
Absolute globs also work for files outside the project.

## When the advisor stays quiet

- The turn changed no files.
- A build, test, lint or type check command ran in the turn and returned.
- A subagent returned a report whose first non-empty line is
  `VERDICT: PASS`. A later `VERDICT: PASS` does not count. A report that
  contains `VERDICT: FAIL` or `VERDICT: UNTESTED`, or a table row with a
  `FAIL` or `UNTESTED` result, is not a pass.
- A line of the final message starts with `UNTESTED` or
  `VERDICT: UNTESTED` (an honest gap is fine). A mention inside a sentence,
  such as "Lint is UNTESTED because biome is missing.", does not count.
  Write "UNTESTED: lint, biome is missing." instead.
- Background tasks are still running.
- Every changed file matches a waiver.
- It already reminded you for this turn.
- It already gave `max_rounds` reminders (default 3) with no verified turn
  in between (the cap). Only a verified turn resets the count.

## Settings

- `enabled`: turn the advisor off.
- `max_rounds`: the reminder cap, default 3.
- `check_pattern`: a regex for your own check commands.

Change them with `/config` or the plugin's options.
