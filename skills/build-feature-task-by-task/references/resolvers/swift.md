# Swift build notes

Read this when `swift build`, an Xcode build or SPM resolution fails.

## Platform limits

- `xcodebuild`, `xcrun`, `simctl` and code signing exist only on macOS.
- Swift on Linux or Windows may provide `swift build`, `swift test` and
  `swift package`. Apple UI frameworks do not build there.
- When a needed tool is missing, say `UNTESTED: <tool> not available`. Still
  read the supplied log and propose a fix, marked unverified.

## Diagnose

```bash
swift build 2>&1
swift package resolve 2>&1
swift package show-dependencies 2>&1
swift test 2>&1
swiftlint lint --quiet 2>&1   # only if installed
```

## Common fixes

| Error | Fix |
| --- | --- |
| `cannot find type 'X' in scope` | Add `import Module` or fix the name |
| `type 'X' does not conform to protocol 'Y'` | Implement the requirements |
| `expression is 'async' but is not marked with 'await'` | Add `await` |
| `non-sendable type 'X' passed in implicitly asynchronous call` | Add real `Sendable` conformance or restructure |
| `actor-isolated property cannot be referenced from non-isolated context` | Add `await`, make the caller `async`, or use `nonisolated` |
| `cannot assign to property: 'X' is a 'let' constant` | Change to `var` or restructure |

## SPM

- Read `Package.resolved` for pinned versions.
- Check `swift --version` against `swift-tools-version` in `Package.swift`.
- `swift package reset` and `swift package update <Name>` change pins. Use
  them only when needed, and report it.

## Rules

- Never add `// swiftlint:disable` or relax `.swiftlint.yml`.
- Never force-unwrap to silence optionals. Use `guard let`.
- Never use `@unchecked Sendable` without checking thread safety.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
