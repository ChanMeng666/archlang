---
paths:
  - "scripts/**"
  - "src/grammar/**"
  - "src/error-catalog.ts"
  - "src/error-catalog/**"
  - "spec.llm.md"
  - "llms-full.txt"
  - "llms-full.mcp.txt"
  - "skills/archlang/SKILL.md"
  - "schemas/**"
  - "grammars/**"
  - "editors/*.json"
  - "docs/error-codes.md"
  - "docs/cli-reference.md"
  - "src/context-size.ts"
---

# Generators and generated artifacts

- The artifact → generator list is `GENERATORS` in `scripts/generators.ts` (read by `check:drift`;
  `gen:generated-artifacts` renders it for the hook); `npm run gen:all` runs every generator in
  order. Never hand-edit an artifact (hook rule `generated-edit` refuses an Edit/Write of one or of
  `dist/`; escape `ARCHLANG_ALLOW_GENERATED_EDIT=1` in the shell that starts Claude Code): edit its
  source and run its `gen:*`. `editors/language-configuration.json` is committed by hand, not
  generated.
- An artifact that moved with no matching source edit is uncommitted drift or a nondeterministic
  generator: find which, never commit the mystery.
- Derive every language fact from `KEYWORDS`/`RULES`/`buildManifest()`, never retype it, and fail
  when a source entry has no rendering.
- `packages/font-cjk/*.otf` is generated outside the drift gate (`npm run gen:font-cjk`) and pinned by
  its `.sha256`; never hand-edit it.
