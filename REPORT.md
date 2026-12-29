# ArchLang editor investigation, round 35

I tested core 1.83.0 and the 0.69.0 language server from `10a7d3bc9083014d91edd401111dfebcfe036de6` on Linux with Node 24.22.3. All examples here are original. From the repository root run

```sh
npm ci
npm run build
npm run vscode:build:only
node report/probes.mjs
```

Each entry links the complete minimal input. Offsets are zero-based, half-open UTF-16 intervals in those files, with the final newline removed. The probes launch the packaged server over stdio. P1 means a silent change to the authored plan, P2 a broken operation or a wrong edit needing repair, P3 misleading information. I grouped symptoms by cause before ranking. Card numbers below refer to [cards.md](docs/plans/product-roadmap/cards.md) at the tested revision.

## Confirmed findings

### F01 · P1 · A component joins an unrelated storey's variable to its only caller

[levels.arch](report/cases/levels.arch) • `node report/probes.mjs levels` • `node dist/cli.js describe report/cases/levels.arch --json`

On the `n` in the component, go to definition returns `[75,76)` in level 0. Rename to `v` edits `[[75,76],[103,104],[130,131],[48,49]]`. Both versions compile. Areas stay at 6 and 12 m² and both SVG and describe compare equal. A semantic comparison alone misses **two extra edits**.

Only level 1 calls `c()`. Its 4000 × 3000 room proves it uses the 4000 declaration at `[130,131)`. Level 0 draws its own 2000 × 3000 room and never calls the component. The only edits needed are `[130,131)` and `[48,49)`. Applying just those also yields `errors=[]`, `equalSVG=true`, `equalDescribe=true`.

In `src/lsp-scope.ts`, `resolveNames.read` chooses the first storey binding for a late read and joins every other one by name. `src/lsp.ts` uses that choice in `definition` and the group in `renameBinding`. No matching card found. RM9.560 covers sibling scopes and shadowing. The two-storey test in `test/lsp-rename.test.ts` has **both** storeys call the component.

## Known limits and existing decisions

### K01 · P1 impact · Reusing a built-in function name changes floor area

[capture.arch](report/cases/capture.arch) • `node report/probes.mjs capture`

Rename `f` to `abs`. Actual edits are `[[17,18],[64,65]]`, errors are `[[],[]]`, areas are `[[6],[9]]`, and both comparisons return false. Originally `abs(2000) = 2000` and `f(2000) = 3000`. After the edit the unchanged first call also adds 1000. The requested invariant would require a refusal to preserve 6 m².

`src/lsp.ts` → `renameBinding` checks whether the sites are still names, leaving capture to the author. RM9.560 explicitly retains renaming to a name in use. See also “a name already in use is the author's call” in `test/lsp-rename.test.ts`. This is a concrete cost of that policy.

### K02 · P2 · No workspace definition for a named import

[main.arch](report/cases/main.arch) + [lib.arch](report/cases/lib.arch) • `node report/probes.mjs imports` • `node dist/cli.js describe report/cases/main.arch --json`

With both files open, the call returns `definition=null` and the server publishes `E_IMPORT_NOT_FOUND,E_UNKNOWN_COMPONENT,W_EMPTY_PLAN`. Definition in the library itself gives `[21,22)`. A world containing the library gives `errors=[]`. The CLI reports `"ok": true` and a 6 m² room. The only imported `c` is the component at `lib.arch[21,22)`, the target under the requested workspace behavior.

`editors/vscode/src/server.ts` → `withDoc` supplies one document. `createHandlers.definition` in `editors/vscode/src/handlers.ts` always returns the requesting URI and `src/lsp.ts` → `definition` takes no world. Exact duplicate of [LS.2](docs/backlog.md#ls2--the-editor-does-not-resolve-import--todo), explicitly separated by RM9.53. The extension README says “The editor checks the open file without resolving `import`.”

### K03 · P2 · Find All References is unavailable

[capture.arch](report/cases/capture.arch) • `node report/probes.mjs references`

The initialize result omits `referencesProvider`. A direct `textDocument/references` request returns `-32601 Unhandled method textDocument/references`. For `f` with `includeDeclaration=true` the requested result would contain two locations, declaration `[17,18)` and call `[64,65)`. Rename independently returns these two sites.

`SERVER_CAPABILITIES` and `createHandlers` in `editors/vscode/src/handlers.ts` have no references entry. `editors/vscode/src/server.ts` registers no `onReferences`. No matching card found. RM9.53 covers definition and rename. Find All References is absent from the README feature list, so this is a capability gap.
