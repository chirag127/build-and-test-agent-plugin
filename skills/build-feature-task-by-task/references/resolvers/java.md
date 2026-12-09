# Java build notes

Read this when a Maven or Gradle compile, dependency or annotation-processor
step fails.

## Start

- Find the build file: `pom.xml`, `build.gradle` or `build.gradle.kts`.
- Grep it for `spring-boot` or `quarkus` to pick the framework rules.
- Use the wrapper first: `./mvnw` or `./gradlew` (`mvnw.cmd`, `gradlew.bat`
  on Windows).
- Scope work to the failing module: Maven `-pl <module> -am`, Gradle
  `:<module>:build`.
- Ask before slow or network-heavy steps: a full `clean install`, `-U`,
  `--refresh-dependencies`, native builds.

## Diagnose

- Maven: `mvnw -q compile`, then `mvnw -q test`.
- Gradle: `gradlew build`.
- Dependencies: `mvnw dependency:tree -Dverbose`, or
  `gradlew dependencyInsight --dependency <name> --configuration runtimeClasspath`.
- Annotation processors: check Lombok or MapStruct sit in
  `annotationProcessorPaths` or `annotationProcessor`.

## Common fixes

- `cannot find symbol`: add the import, fix the typo, or add the dependency.
- `incompatible types`: fix the type; cast only when correct.
- `package X does not exist`: add the missing dependency.
- `Source option X is no longer supported`: align `maven.compiler.release`
  or the toolchain with the installed JDK.
- Spring `No qualifying bean`: add the stereotype, fix the scan package, check
  `@Profile`.
- Spring `Failed to configure a DataSource`: add the driver or test config.
- Quarkus `UnsatisfiedResolutionException`: add the CDI scope or the missing
  extension.
- Quarkus `ConfigurationException: SRCFG*`: fix the config key.

## Rules

- No `@SuppressWarnings` without approval.
- `-DskipTests` may isolate a compile error, but the final check runs tests.
- Never relax Checkstyle, SpotBugs or `-Werror`.
- Do not edit `~/.m2/settings.xml` or credentials.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
