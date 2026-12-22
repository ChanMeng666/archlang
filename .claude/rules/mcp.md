---
paths:
  - "packages/mcp/**"
  - "packages/mcp-worker/**"
---

# Working on the MCP shim and the hosted Worker

A new tool, and every list that names a tool (each pinned by a test): `.claude/commands/new-mcp-tool.md`.

- **One registry, two transports.** Tools are defined once in `registerTools`
  (`packages/mcp/src/tools.ts`), which the stdio server and the Worker both call; the Worker adds
  only `read_me` and the viewer. A tool compiles with `compile(source, { noCache: true })` and
  returns an error result for bad arguments, never a throw.
- **Tool schemas are additive-only against the last published shim** (`scripts/compat-check.mjs`, run in
  the suite by `test/release-compat.test.ts`; it needs the npm registry and fails under `CI` offline). A
  removed or retyped argument needs a `BREAKING: mcp-schemas: item` line under `[Unreleased]` and a
  major; add arguments as optional.
- **Lockstep.** A `packages/mcp` change ships only with a version bump in `package.json` and both
  `server.json` version fields, made by the release PR's `npm run release:pin`, never by hand on a
  feature PR; the core dependency range stays `^<core version>` (`packages/mcp/test/lockstep.test.ts`).
  The shim's baked resources refresh only on a bump, and a shim must still load on a core older than
  its release (`older-core.test.ts`).
- **Registry identity**: the `io.github.ChanMeng666/*` namespace is case-sensitive and identity-checked against the
  npm package's `mcpName`, and `server.json`'s `description` is capped at 100 characters
  (`packages/mcp/test/lockstep.test.ts`).
- **The hosted caps count bytes, messages and requests, never a clock**, and are checked before any
  compile work (`packages/mcp-worker/src/limits.ts`); `wrangler.jsonc` and a test hold the rate
  bindings to the same numbers. The precise abuse guard is a zone WAF rule the repository cannot
  show (`docs/agents/orchestration.md`). A new argument that carries text is capped like `source`.
