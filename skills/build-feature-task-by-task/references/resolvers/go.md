# Go build notes

Read this when `go build`, `go vet`, `staticcheck` or `golangci-lint` fails.

## Diagnose

Run in order. Skip a linter that is not installed and say so.

```bash
go build ./...
go vet ./...
staticcheck ./...      # only if installed
golangci-lint run      # only if installed
go mod verify
```

Loop: parse the first error, read the file and its callers, apply the
smallest fix, re-run `go build`, then `go vet`, then `go test ./...`.

## Common fixes

| Error | Fix |
| --- | --- |
| `undefined: X` | Add the import or fix the casing |
| `cannot use X as type Y` | Convert, take the address, or dereference |
| `X does not implement Y` | Add the method with the correct receiver |
| `import cycle not allowed` | Move shared types to a lower package; report if architectural |
| `declared and not used` | Remove it; use `_` only when the value must be discarded |
| `multiple-value in single-value context` | `v, err := f()` and handle `err` |
| `cannot assign to struct field in map` | Copy, modify, reassign; or use a pointer map |

## Modules

- `go mod why -m <module>` shows why a module is needed.
- `go mod tidy` only when every needed module is already available.
- No `go get` or `go install` to add a dependency. Report what is needed.
- Never run `go clean -modcache`.

## Rules

- Never add `//nolint` or build tags to silence an error.
- Never change exported signatures unless the error requires it.
- Never relax `.golangci.yml` or vet flags.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
