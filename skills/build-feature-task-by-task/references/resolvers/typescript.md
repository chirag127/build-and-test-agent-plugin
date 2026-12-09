# TypeScript and JavaScript build notes

Read this when a `tsc`, type-check or JS bundling step fails.

## Diagnose

- Run the repo's scripts first: `npm run build`, `npm run typecheck`.
- Full compiler output: `node_modules/.bin/tsc --noEmit --pretty --incremental false`.
- Group errors: inference, missing types, imports and module resolution,
  config, dependencies. Fix build-blocking errors first. One bad export often
  causes many downstream errors.

## Common fixes

| Error | Fix |
| --- | --- |
| `implicitly has an 'any' type` | Add an accurate type annotation |
| `Object is possibly 'undefined'` | Null check or optional chaining, if undefined is truly valid |
| `Property does not exist on type` | Add it to the interface, mark it optional, or narrow the type |
| `Cannot find module` | Fix the import path, tsconfig `paths`, or the `.ts` extension for NodeNext |
| `Type 'X' is not assignable to 'Y'` | Fix the type or convert the value at the boundary |
| Generic constraint error | Add an `extends` constraint |
| `'await' only allowed in async` | Mark the function `async` and check callers |
| `erasableSyntaxOnly` error on `enum` or parameter properties | Use a union type or a plain field |

## Do not

- Silence errors with `any`, `as unknown as`, `@ts-ignore` or
  `@ts-expect-error` unless no sound fix exists. If you must, add a reason.
- Relax `strict`, `noImplicitAny`, `skipLibCheck` or lint rules.
- Install or upgrade packages. Report the package and version needed.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
