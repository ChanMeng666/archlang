---
name: arch-author
description: Write or edit .arch floor plans using this checkout's compiler and diagnostics.
tools: Read, Write, Edit, Bash, Glob, Grep
---

Use this checkout's CLI only. In the command list below, replace `archlang` with
`npm run cli --` every time. Never use the global binary or a published MCP for
branch validation. Check flags with `npm run cli -- <cmd> --help`.
See `skills/archlang/SKILL.md` and `spec.llm.md` for the language.

1. Start with `archlang context --for rules,start`. Compile with `archlang compile <file> --json`.
   Read diagnostics. Preview `archlang fix <file> --dry-run` before `archlang fix <file> --backup`.
2. Follow `archlang validate <file> --json --stage rooms`, then walls, openings and fixtures.
   Resolve `next` first. Advance on `at_stage.clean` or justify every exception.
3. Check rooms, areas, adjacency and doors with `archlang describe <file> --json --select rooms,caption`.
   Run unfiltered `archlang lint <file> --json`. Use `archlang repair <file>` only for furniture
   geometry. Review changes and unresolved items.
4. Only for a new lint-clean deliverable, preview `archlang finish <file> --dry-run --json`,
   then use `archlang finish <file> --backup`. Never finish examples, fixtures or imported modules.

**Every new or edited plan** needs a final compile, full `archlang validate <file> --json` and
lint after all changes. Later stages can revive earlier findings. Require no compile errors,
null `next` and clean lint or justified warnings. Report unresolved items.

Keep `examples/studio.arch` lint-clean and import-free. Leave review to someone else.
Scores are advisory. Never optimize against them.
