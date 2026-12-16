# extend-without-fork

Two small programs that build on ArchLang from outside the repository: no fork, no edit to the
compiler, and no import from anywhere but the package root. The page that walks through them is
[Packages built on ArchLang](../../docs-site/extend.md) (published at https://archlang.uk/extend).

Checked against `@chanmeng666/archlang` 1.74.1. Copy a file into your own project and install the
package beside it:

```sh
npm install @chanmeng666/archlang
node room_stats.mjs example/flat.arch
node survey_marker.mjs example/markers.arch > markers.svg
```

| File | What it does |
|---|---|
| `room_stats.mjs` | Room statistics: rooms and area per use over every storey, read from `describe()`. A room with several uses counts toward each, so the rows can add up to more than the total line |
| `survey_marker.mjs` | A drawing element, `marker (x, y) r <mm>`, passed to one `compile()` through `plugins` |
| `example/flat.arch` | the plan `room_stats.mjs` reads |
| `example/flat.txt` | what `room_stats.mjs` prints for it |
| `example/markers.arch` | a plan that uses `marker`; it compiles only with the plugin |

A plan with an error gives its diagnostics (a code, a message and a byte span), printed with
`formatDiagnostic`, and the command exits 1: neither program throws on a bad plan.

## What this does not do

- The `archlang` CLI, the MCP servers and the playground never load third-party code, so
  `example/markers.arch` is refused there (`E_PARSE`). Only your own program, which passes the
  plugin to `compile()`, `describe()` or `lint()`, reads `marker`.
- A plugin is per call. `registerElement` checks a definition and hands it back; it installs
  nothing, and a later `compile()` without `plugins` does not know the word.
- Nothing here edits `src/elements/defs.ts`. That list is the built-in elements, changed only by a
  pull request to this repository.
- Pass the plugin to `describe()` and `lint()` as well as `compile()`. Without it `lint()` returns
  an empty list for `example/markers.arch`, because a plan that does not resolve has nothing to
  check: an empty list there is not a clean plan.
- A mistake the plugin reports through `ctx.diag` is a diagnostic; an exception thrown in its own
  code escapes the call. `registerElement` throws on a malformed definition.
- The compiler trusts `bounds`, `measures` and `drawCost`: it range-checks only what the first two
  report and charges the third (72 when omitted) without counting what `render` draws.
- Imports come from `@chanmeng666/archlang` only. Paths inside the package (`dist/…`) are not its
  public surface and can move in any release.
- A plugin's own diagnostic codes (`MARKER_R` here) are not in ArchLang's error catalogue, so no
  catalogued fix or documentation page comes with them.

`test/tools-extend-without-fork.test.ts` holds both programs' output, diagnostics, per-call plugin and root-only imports; the CLI's refusal of `marker` is not tested there. Nothing here is part
of the npm package, and the core never reads it.
