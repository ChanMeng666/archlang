---
paths:
  - "examples/**"
---

# Editing the shipped examples

`examples/*.arch` is the corpus every byte-identity law, digest table and docs figure sweeps.
- **Editing any `examples/*.arch` moves many corpus-wide suites** (the `*-digests` and
  `*-byte-identity` suites, snapshots, visual, permalinks, figures, the tiling probe,
  `playground/test/llm-prompt.test.ts`, the corpus counts in `packages/archlang-3d`'s tests); CI
  runs the lot, so read its result and explain each moved golden rather than re-pin it. A new lint
  rule moves a different set: `compose-assoc`, `lint-file-provenance`.
- `hillside-villa`'s prefilled-link budget in the playground test is the tightest constraint on that
  example, because deflate output differs by zlib implementation (pako and zlib-ng measure 26–35
  characters longer than Node/Chromium; the test is skipped on Node 18): trim comments, never plan
  content.
- **A same-length edit to an example still moves its permalink** (`test/readme-permalink.test.ts`):
  hashes read the text, not the geometry. The README's links: `npm run gen:doors`; a hand-written
  doc's: `scripts/gen-permalink.mjs`.
- **A new example moves more than the example tables**: the corpus counts in `packages/archlang-3d`
  (`e2e/glb.e2e.ts`, `e2e/replay.e2e.ts`, `test/adapter-corpus.test.ts`, `test/mesh.test.ts`) and
  the digest rows naming it. CI runs `check:3d`'s two passes as the `check-3d-pass` jobs.
- **Editing `examples/` moves the playground e2e specs** (actions, layout and levels read
  `examples/hillside-villa.arch`) and the docs e2e: CI runs `npm run e2e:playground`; read its
  result on an examples PR.
