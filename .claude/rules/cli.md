---
paths:
  - "src/cli.ts"
  - "src/cli/**"
  - "src/manifest.ts"
---

# Working on the `arch` CLI
- Exit codes: `0` ok · `2` user-source error · `1` IO/internal · `3` bad usage · `4` stale source (`--expected-hash`). An undeclared flag or
  unknown verb exits 3 with a did-you-mean — never swallowed as a filename.
- Help is rendered from `src/manifest.ts`; each command declares its exact flags and at least one
  `examples[]` entry, and a drift test pins the manifest against `FLAG_KEYS` (`src/cli/io.ts`).
- `--code`/`--severity`/`--select`/`--room` are DISPLAY filters: `ok` and the exit code come from the
  unfiltered set. Narrowing lives in `src/cli/commands-analyze.ts`, never in `describe()`/`lint()`.
- **Every CLI exit goes through `exitFlushed()` (`src/cli.ts`, reached via `finish()`).** A bare
  `process.exit` after a large stdout write truncates the output on a pipe (Node 22 on Linux cut
  `context --json` at ~145 KB). `test/cli-flush.test.ts` discriminates only on Linux: Windows pipes
  drain in time, so a green local Windows run proves nothing about a new exit path.
- A manifest edit moves `docs/cli-reference.md` and `llms-full.txt`: `npm run gen:all`.
- Commands and helpers write through `CliIo` (`io.stdout`/`stderr`/`readStdin()`/`env`/`cwd()`);
  only `nodeIo()`, the `--install` banner and `makeNodeWorld`'s default root touch the process,
  allow-listed in `test/cli-io-seam.test.ts`. Tests run the CLI with `runArch`
  (`test/helpers/cli.ts`), not a spawn.
- **The PNG backend is Node-only and async**; keep `node:*` imports lazy so the module stays
  browser-safe.
- **CJK text in PDF/PNG**: the face from `@chanmeng666/archlang-font-cjk` is registered only when a
  drawn string needs it, which keeps every non-CJK PDF/PNG byte-identical. Loading it
  unconditionally moves every PDF golden — a finding, not a re-pin.
- A new flag: the checklist is `.claude/commands/new-cli-flag.md` (MCP parity included).
- **Output files go through `src/cli/artifact.ts`**, which never writes through a symbolic link at
  the output path (exit 1, the link left alone; `O_NOFOLLOW`, an `lstat` check on Windows). The one
  exception: the `-o` of `compile`, `preview` (one page), `md`, `import` and `archlang3d build`/`view`,
  typed exactly as `/dev/stdout`, `/dev/stderr` or `/dev/fd/<n>`. A derived output (batch, storey
  pages, `.bak`) and every other command's `-o` or write-back never qualify
  (`test/cli-output-paths.test.ts`; the stream cases run on Linux only).
