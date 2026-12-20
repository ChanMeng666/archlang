---
paths:
  - "docs/**/*.md"
  - "scripts/templates/*.md"
  - "CONTRIBUTING.md"
---

# Editing Markdown docs
- A bare `|` inside inline code in a table cell breaks the docs build: write `\|`
  (`test/docs-table-pipes.test.ts`).
- A plain `arch` fence on a published page compiles live in the reader's browser; mark fragments and
  error demos `arch static` (`test/docs-fences.test.ts`).
- ADRs are copied flat to the site, so a link from `docs/adr/` to anything outside it is dead: cite
  the path as inline code.
- An ADR is public copy: no ruling or card id, PR/issue number or private path
  (`test/adr-public-copy.test.ts`); write "owner ruling, <date>" and leave the id to git history.
- Agent-facing docs write `archlang <cmd>`, never a bare `arch <cmd>` (coreutils `arch` on Linux, macOS and
  Git Bash; `test/docs-flags.test.ts`).
- Quote a dimension with its convention (centreline `bbox` vs `bbox_outer`) or a tilde; settle it with
  `npm run cli -- describe <file> --json --select bbox,bbox_outer`. Deliberately not gated.
- A docs example never names a new fixture family (`.claude/rules/glyphs.md` § Traps): show it in prose.
- **`docs-site/sync-docs.mjs` copies `docs/*.md` and root artifacts into the site** (gitignored
  there). Edit the repo-root source, never the copy.
- A page's figures are placed by the text of one of its lines (`PAGE_PICTURES`, `docs-site/page-pictures.mjs`).
  When the docs build names a figure after you edit that line or heading, update the row's `at`/`section`.
