---
name: build-and-show-for-approval
description: Build a website, app or tool as a real first version in its own repo with wide fan-out and one check round. Then stop before any deploy and open a review page for approval.
---

# Build it, then show it for approval

Use this when the user asks to build a website, an app or a tool. Build the
real product in its real repo. It is a complete first version, not a
throwaway demo. Then stop and show it before anything goes live.

## Steps

1. **Scope.** List the pages and features from the request. Find the repo's
   build, test and lint commands in its `AGENTS.md`, `README.md` or manifest.
   For a new project, set them up first.
2. **Fan out.** Give each page or feature its own agent. Use a workflow when
   one is available, otherwise parallel subagents. Each brief names its
   files, the design system and its one check. Files never overlap.
3. **One check per item.** Each agent runs its own focused check once, such
   as a unit test or a page load.
4. **One fix round.** Fix only the items that failed. Do not polish items
   that passed.
5. **Run the checks once.** Run build, test and lint for the whole repo.
   Run an accessibility check too, such as axe with Playwright. Save each
   output to a text file.
   Fix only failures, then run that check again.
6. **Write the checklist.** A JSON list of
   `{ "item": "...", "done": true, "note": "..." }`, one entry per feature.
   Give every unfinished item a note that says why.
7. **Start a preview.** Run the dev or preview server, or use the static
   build folder.
8. **Make the review page.** It takes screenshots at 390, 820 and 1440 px,
   writes `review.html` and opens it in the default browser:

   ```bash
   MSYS_NO_PATHCONV=1 node "${CLAUDE_SKILL_DIR}/scripts/review-page.ts" --data-dir "${CLAUDE_PLUGIN_DATA}" --url <preview url> --pages "/,/docs" --checklist <checklist.json> --checks <build.txt> --checks <test.txt> --checks <lint.txt> --checks <audit.txt>
   ```

   Use `--dir <build folder>` instead of `--url` for a static site. Options
   and the Playwright install: [references/review-page.md](references/review-page.md).
9. **Stop.** Reply with the review page path, the preview URL, the checklist
   summary and the check tails. Ask the user to approve the deploy or list
   changes.

## Never before approval

- No deploy, publish, release or `git push`.
- No package publish, DNS change or production database change.
- "Deploy it when done" in the request still means: stop here first.

After approval, deploy with the repo's own command and verify the live URL.
After a change request, fix it, run the checks again and make a new page.

## Red flags

A placeholder page, lorem ipsum, a skipped check, a deploy "just to show
it", or a reply that says done without the review page.
