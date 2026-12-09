---
description: The debug-root-cause skill builds a reproduction loop before proposing a fix.
tags: [debug]
max_turns: 30
timeout_seconds: 600
allowed_tools: [Read, Write, Edit, Bash, Glob, Grep, Skill]
---

Create a file `avg.mjs` with this code, then find out why it is wrong and fix it:

```js
export function average(values) {
  let sum = 0;
  for (let i = 1; i < values.length; i++) sum += values[i];
  return sum / values.length;
}
```

Users report that `average([2, 4, 6])` returns 3.3333 instead of 4.
