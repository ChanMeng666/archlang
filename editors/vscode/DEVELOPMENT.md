# ArchLang VS Code extension: development notes

Developer notes. The Marketplace README is `README.md` (user-facing); this file is not packaged.

The extension keeps LSP dependencies here and bundles the workspace's ESM core.
The server adapts its language services to the protocol. The client starts the
server over IPC when an `arch` document opens.

## Layout

- `src/extension.ts` starts the language client for file-backed `.arch` documents and
  synchronizes the `archlang.lint.enabled` setting.
- `src/server.ts` negotiates diagnostic capabilities, tracks open documents and wires
  requests to `src/handlers.ts`. The handlers provide hover, completion, go to definition,
  rename, document formatting, signature help and quick fixes for compiler and lint diagnostics. An explicit code action
  request that allows `refactor.rewrite` can also turn repeated statements into a `for` loop.
  Hovering over a wall's `face left` or `face right` shows the measured edge relative to the direction of travel.
  On a door, window or cased opening, completion offers `face` and `to jamb` after a length and `from`.
  Completion probes the placement pass for `.start` and `.end`. Go to definition and rename follow the
  opening id in a measured reference and leave its suffix intact.
  Hover explains which jamb the length reaches and how that differs from selecting a hinge.
  The core follows component calls and placements from each storey for definition
  and rename. A possible call in a recovered statement can block a partial
  rename without supplying a definition. The handler shows the core's refusal
  reason. Resolved ids in label expressions use the same reference index as
  ids outside strings. Recovery uses the completion scope for unfinished reads.
  The core supplies completion and hover text for `zone` and `strip`.
  After `allow` in a furniture clearance, the core filters the fixture catalogue by the
  parser and resolver exclusions and the families already named in that zone.
  The handler replaces the whole kind using the core's identifier span and `insertText`.
  In a room shape slot the core offers `from walls at` with a complete point. Rename follows bindings used in that point.
  Zone completions use the core's `insertText` for both a partial word and an empty slot.
  The core checks the statement start so a room named `zone` on a continuation line keeps its room completions.
  For room completions, the handler uses the core's identifier span and
  looks past comments and line breaks for `against` or `on`. It keeps only
  suffixes in `ROOM_EDGES` or `COMPASS_DIRECTIONS`. Reference
  completion hides declarations in `if false` branches outside the cursor's path
  and excludes the first room after `between … and`. Declaration
  details count CR, LF and CRLF as the document does. For Format
  Document the server calls `formatChecked(text, { preserveLineEndings: true })`.
  The core preserves LF, CRLF or CR and matches mixed endings on a best-effort basis.
  The server compares the result with the document and skips the edit when
  `lineEndingConflict` signals that restoring CR would split a literal. A source with
  CR and no LF uses CR for line comments and diagnostic positions. These cases run
  in `test/handlers.test.ts`.
- `src/problems.ts` publishes diagnostics with the version of the text checked and
  clears them on close. `src/diagnostics.ts` maps compiler diagnostics and optional
  default lint warnings to LSP ranges, including hints and related locations.
  A matched `expect` warning has severity `Hint` and the Expected label. The core's
  `displayExpectationReason` formats the bounded excerpt. An empty result keeps the label.
  Matches carry no fix data and are excluded from cached and explicitly requested quick fixes.
  Clients advertising `codeDescriptionSupport` get links to the error catalog.
  With `dataSupport`, `Diagnostic.data.fixes` carries local fix alternatives, including
  applicability and half-open UTF-16 edit offsets into that version of the document.
  Each publication allows 1,024 alternatives and edits combined and 32,768 UTF-16
  units of titles, fix ids and replacement text. A rejected group consumes neither
  allowance. The server advertises `quickfix` and `refactor.rewrite`. Lint actions
  have a separate allowance of the same size per selection, including the repeated
  diagnostic messages and hints. Automatic quick fixes reuse lint results for the
  current document version and ignore client-supplied fixes. The server supports `--stdio` so
  `test/stdio.test.ts` can check publications and requests against the built bundle.
- `src/markdown.ts` — the Markdown-preview plugin: a markdown-it fence rule for `arch`
  fences (pure, compile injected). `extension.ts` exposes it as `extendMarkdownIt` on the
  object `activate` returns, which is what `contributes.markdown.markdownItPlugins` makes
  VS Code call. `activate` is async: it `import()`s the ESM-only core (its exports map has
  only an `import` condition, so `require` cannot reach it) before returning. The Markdown
  preview activates the extension too, so the language server starts only once an `arch`
  document is open. Every SVG id is prefixed per fence so two plans on one page do not share
  patterns. An optional `level=` selects a page of the compiled result. The first flag wins,
  quoted titles are ignored, and an invalid or missing storey uses the diagnostic panel.
  Styles: `markdown-preview.css`. Tests: `test/markdown.test.ts`.
- `dist/core.mjs` — the core, bundled ONCE by `esbuild.mjs`; `dist/extension.js` and
  `dist/server.js` leave it external and load it by `import()`.

## Build & run

```bash
npm run build                         # build the core (dist/) first
npm install --prefix editors/vscode   # installs LSP deps + links the core
npm run build --prefix editors/vscode # tsc -> editors/vscode/dist/
```

Then press **F5** in VS Code with `editors/vscode` open to launch an Extension
Development Host, and open any `.arch` file: keywords highlight and compiler
errors/warnings appear inline (squiggles + Problems panel).

> Packaging note: `contributes.languages`/`grammars` reference the grammar and
> language-configuration in `../`. For `vsce package`, copy those two files into
> this folder (or adjust the paths) so they're included in the `.vsix`.

## Publishing (Marketplace and Open VSX)

The namespace `ChanMeng` is verified (EclipseFdn/open-vsx.org#14189) and `archlang` is live there.
Publishing is the `publish-openvsx.yml` workflow, started by the release tag (dispatch it on the tag to retry). It packages this
folder once and publishes the `.vsix` to the VS Code Marketplace (`vsce publish --oidc`) and to Open
VSX (`ovsx publish --trusted-publishing`), so no token exists anywhere; each store skips a version it
already has. Both stores trust that workflow file by name: the Marketplace publisher `ChanMeng`
(Trusted Publishing: owner `ChanMeng666`, repository `archlang`, workflow `publish-openvsx.yml`) and
Open VSX (Settings → Trusted publishers: repository `ChanMeng666/archlang`, workflow
`publish-openvsx.yml`). An auth failure means redo that registration, never add a `VSCE_PAT` or
`OVSX_PAT` secret.
