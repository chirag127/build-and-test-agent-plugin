# React build notes

Read this when a React build fails (Vite, webpack, Next.js, CRA, Parcel,
esbuild, Bun, Rsbuild). Pure TypeScript errors with no JSX go to
[typescript.md](typescript.md).

## Detect the build system

Stop at the first match: `next.config.*` (Next.js), `vite.config.*` (Vite),
`rsbuild.config.*` (Rsbuild), `react-scripts` in `package.json` (CRA),
`webpack.config.*` (webpack), `.parcelrc` (Parcel), `bunfig.toml` (Bun).

## Diagnose

- Run the repo's build script and capture full output.
- Type-check separately: `npm run typecheck --if-present`.
- Call a bundler only through `node_modules/.bin/`.

## Common failures

- `'React' is not defined`: set `"jsx": "react-jsx"` or add the import.
- `JSX element type 'X' does not have any construct or call signatures`:
  default vs named import mismatch.
- `Module '"react"' has no exported member 'X'`: `@types/react` major does
  not match `react`.
- `Unexpected token '<'`: the JSX transform is missing from the bundler.
- Next.js `needs useState`: add `"use client"` as the first line, or move the
  hook into a client child.
- `Can't resolve 'fs'` in a client file: move the server-only import to the
  server side.
- `Invalid hook call`: React is duplicated. `npm ls react` must show one copy.

## Hydration mismatches

1. `Date.now()`, `Math.random()`, `toLocaleString()` in render: move to
   `useEffect`, render a placeholder first.
2. `window`, `document`, `localStorage` in render: gate with `useEffect`.
3. CSS-in-JS without SSR setup.
4. Invalid nesting such as `<div>` in `<p>`.

## Rules

- Never disable type-checking or lint rules to get a pass.
- `react` and `react-dom` move as a pair. A major jump is a separate change.
- Do not add colour literals or px font sizes while fixing CSS.

Adapted from ECC v2.2.3 (github.com/affaan-m/ECC, commit 4adeee6, MIT).
