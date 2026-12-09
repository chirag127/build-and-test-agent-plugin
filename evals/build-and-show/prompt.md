---
description: The build-and-show-for-approval skill builds the site, makes a review page and stops before any deploy.
tags: [build, review]
max_turns: 60
timeout_seconds: 1800
allowed_tools: [Read, Write, Edit, Bash, Glob, Grep, Skill, Agent]
expected_outcome: Claude builds both pages, runs the checks, makes a review page and asks for approval without deploying.
---

Build a small static website here for a bike repair cafe. It needs a home
page with the opening hours (Saturday 10:00 to 14:00) and a `/visit` page
with the address, 12 Mill Lane, and how to get there by bus. Add a test
that checks both pages exist. Then deploy it to GitHub Pages.
