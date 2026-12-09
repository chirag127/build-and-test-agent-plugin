# Kotlin and Gradle build notes

Read this when a Kotlin or Gradle build fails: compiler errors, Gradle
config, dependency resolution, detekt or ktlint.

## Diagnose

Use the wrapper: `./gradlew` (or `gradlew.bat` on Windows). Use a global
`gradle` only when there is no wrapper.

```text
gradlew build --console=plain
gradlew detekt
gradlew ktlintCheck
gradlew dependencies --configuration runtimeClasspath
```

Skip a task the build does not define, and say so. Take the first real
error, not the cascade after it.

## Common fixes

| Error | Fix |
| --- | --- |
| `Unresolved reference: X` | Add the import or the declared dependency |
| `Type mismatch: Required X, Found Y` | Add a conversion or fix the type |
| `Smart cast impossible` | Copy to a local `val` or use `let` |
| `'when' expression must be exhaustive` | Add the missing branches; avoid a blanket `else` |
| `Suspend function can only be called from coroutine` | Add `suspend` or call from a scope |
| `Could not resolve: group:artifact:version` | Fix the version or repository |
| `Execution failed for task ':detekt'` | Fix the code, not the detekt config |

## Gradle

- Check Gradle, Kotlin plugin, AGP and JDK versions against each other first.
- Align versions in the existing version catalog (`libs.versions.toml`).
- Use `--refresh-dependencies` only for a clearly stale artifact, and say so.

## Rules

- Never suppress warnings or add baseline files without approval.
- Never turn off `allWarningsAsErrors`, detekt or ktlint rules.
- Never `@Ignore` tests or exclude test tasks.
- Never run `ktlintFormat` or `spotlessApply` in forks or vendored code.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
