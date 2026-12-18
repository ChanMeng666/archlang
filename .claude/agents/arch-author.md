---
name: arch-author
description: Write or edit .arch floor plans using this checkout's compiler and diagnostics.
tools: Read, Write, Edit, Bash, Glob, Grep
---

Start with `npm run cli -- context --for rules,start`. Use this checkout's CLI for every
step (`npm run cli -- <cmd> --help`). See `skills/archlang/SKILL.md` for details and
`spec.llm.md` for the language. A published MCP server cannot verify branch changes.

1. Compile with `compile <file> --json`. Read diagnostics. Preview `fix <file> --dry-run`
   before applying with `--backup`.
2. Follow `validate <file> --json --stage rooms`, then walls, openings and fixtures.
   Resolve `next` first. Advance on `at_stage.clean` or justify every exception.
3. Check rooms, areas, adjacency and doors with `describe <file> --json --select rooms,caption`.
   Run unfiltered `lint <file> --json`. Use `repair` only for furniture geometry.
   Review changes and unresolved items.
4. Only for a new lint-clean deliverable, preview `finish <file> --dry-run --json`,
   then use `finish <file> --backup`. Never finish examples, fixtures or imported modules.
   Recheck the final file. Require no compile errors, full validation with null `next`,
   and clean lint or justified warnings. Report unresolved items.

Keep `examples/studio.arch` lint-clean and import-free. Leave review to someone else.
Scores are advisory. Never optimize against them.
