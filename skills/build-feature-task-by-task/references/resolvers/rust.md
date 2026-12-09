# Rust build notes

Read this when `cargo build`, `cargo check` or `cargo clippy` fails.

## Diagnose

```bash
cargo check 2>&1
cargo clippy -- -D warnings 2>&1
cargo fmt --check 2>&1
cargo tree --duplicates 2>&1
```

`cargo fmt --check` is read-only. Do not run `cargo fmt` or
`cargo clippy --fix` in forks or vendored code. Use `rustc --explain E0502`
for unknown error codes.

## Common fixes

| Error | Fix |
| --- | --- |
| `cannot borrow as mutable` | End the immutable borrow first, or use `Cell`/`RefCell` |
| `does not live long enough` | Widen scope, return an owned type, or add a lifetime |
| `cannot move out of` | `.clone()`, `std::mem::take`, or take ownership |
| `mismatched types` | `.into()`, `From`, or fix the signature |
| `trait X is not implemented for Y` | Add `#[derive(...)]` or implement it |
| `no method named X` | Bring the trait into scope with `use` |
| `unresolved import` | Fix the `use` path, or add the crate to `Cargo.toml` |
| `future is not Send` | Drop or scope the non-Send value before `.await` |

## Cargo

- `cargo tree -i <crate>` shows who depends on a crate.
- `cargo update -p <crate>` needs the network. Use it only for a named crate,
  and report it. Never run a bare `cargo update` without approval.
- Do not bump `edition`, `rust-version` or the toolchain file without
  approval.

## Rules

- Never add `#[allow(...)]` or relax clippy config to get a pass.
- Never use `unsafe` to work around the borrow checker.
- Never add `.unwrap()` to silence a type error. Propagate with `?`.
- Never `#[ignore]` or weaken a test.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
