# The ladder

Climb from the top. Stop at the first rung that solves the problem.

| Rung | Question | Example |
| --- | --- | --- |
| 1. No code | Does this need to exist? | A config flag already turns the behaviour off |
| 2. Existing code | Is it already in this codebase? | A `formatDate` helper exists in `src/utils/` |
| 3. Standard library | Does the standard library do it? | `String.prototype.padStart`, `structuredClone`, Python `itertools` |
| 4. Platform feature | Is it a native platform feature? | `<dialog>`, CSS `:has()`, `AbortSignal.timeout`, `fetch` |
| 5. Installed dependency | Does a dependency already in the lockfile do it? | `zod` is installed; use it instead of a hand validator |
| 6. One line | Can it be one line? | `items.filter(Boolean)` |
| 7. Minimal code | The minimum that works | A 10-line function plus one test |

## How to check each rung

- **Rung 2**: search the codebase for the verb and the noun (`grep -ri
  "slug"`), and read the nearest utils folder.
- **Rung 3 and 4**: check the docs for your runtime version. A feature must
  be available in the version the project supports.
- **Rung 5**: read `package.json`, `pyproject.toml`, `go.mod` or
  `Cargo.toml`. Adding a new dependency is not on this rung; it is a
  decision for the user.

## When to go past rung 7

Never by default. Write more only when the user asked for it, or the
minimum does not meet a stated requirement. Say which requirement.

Adapted from ponytail (github.com/DietrichGebert/ponytail) and the
Karpathy-inspired guidelines (github.com/forrestchang/andrej-karpathy-skills).
