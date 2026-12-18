---
description: Add a flag to an `arch` command and register it in every place a flag is listed
disable-model-invocation: true
---

# Add a CLI flag

A step with no failing check is a gap: say so in the PR. Area rules: `.claude/rules/cli.md`.

## Steps, in dependency order

1. **Parser entry**: a `FLAG_KEYS` row in `src/cli/io.ts` (long flag, key on `Flags`, kind) and the
   key on the `Flags` interface; a short alias takes a second row. Red without it:
   `test/cli-help.test.ts` (parse table equals the manifest, both ways) and `tsc`.
2. **Manifest entry** in `src/manifest.ts` on every command that takes it (share a `ManifestFlag`
   constant, as `EXPECTED_HASH_FLAG` does), `arg` for a value-taking flag, a one-line `description`,
   and an `examples[]` entry when usage changes. Help renders from it. Red: `test/cli-help.test.ts`;
   wrong commands: `test/cli-manifest.test.ts` (which commands take which global flags).
3. **Behaviour** in the command module under `src/cli/`, through `CliIo` only (`io.stdout`,
   `io.stderr`, `io.env`, `io.cwd()`), because a bare `process.*` goes red in
   `test/cli-io-seam.test.ts`. A flag acting before any command is handled once in `src/cli.ts` (as
   `--import-root` is). A new exit code goes in `EXIT` and the manifest's exit-code table; every exit
   goes through `exitFlushed()`.
4. **A test that exercises it** through `runArch` (`test/helpers/cli.ts`), then point the flag's row in
   `test/tables/cli-flags-exercised.ts` at that file. Red: `test/cli-flag-matrix.test.ts` (each
   manifest pair needs a path or a `TODO: <reason>` row; the TODO count only goes down).
5. **A new diagnostic code** it raises: a catalogue entry with a firing example
   (`src/error-catalog/<family>.ts`; `test/error-catalog-examples.test.ts`).
6. **MCP parity**: when a tool should accept it too (a write-back guard, an import root), add the
   argument in `packages/mcp/src/tools.ts` and the README table (`.claude/rules/mcp.md`). No test pairs
   them, so say in the PR that you checked. A tool argument is additive and optional (compat gate).
7. **Hand-written docs** that show `arch <command> --flag` are listed in `DOCS` in
   `test/docs-flags.test.ts`, or the gate never reads them.
8. **Regenerate**: `npm run gen:all` (`docs/cli-reference.md`, `llms-full.txt`, `spec.llm.md`'s CLI
   block, `src/context-size.ts`). `spec.llm.md` has a 30,000-unit cap (`docs/agents/gotchas.md`).
9. **`CHANGELOG.md`**: an `### Added` line under `[Unreleased]`.
10. **Prove it through the CLI** on a plan that uses the flag and one that does not (that one must
    not move), then `npm run check:quick`, push, and read the PR's CI.
