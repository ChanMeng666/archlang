---
description: Add a tool to the ArchLang MCP server (stdio shim and hosted Worker) and register it in every place a tool is listed
disable-model-invocation: true
---

# Add an MCP tool

Area rules: `.claude/rules/mcp.md`. The shim ships through a version bump; the core change it
wraps, if any, lands first (`.claude/commands/release-check.md`).

## Steps, in dependency order

1. **The tool**. Call `register(name, { title, annotations: { ...TOOL_ANNOTATIONS, title },
   description, inputSchema }, handler)` in `registerTools` (`packages/mcp/src/tools.ts`).
   Pass a raw Zod shape with descriptions. Mark an argument optional unless the call needs it.
   The shared registration checks top-level names before stripping unused fields. Keep the shape
   independent of request data. If a host needs a different shape, give it a separate schema
   cache key and test both variants in `packages/mcp/test/registration.test.ts`.
   Wrap plan handlers in `hashingGuarded` for `source_hash` and the input checks, and other
   handlers in `guarded`. Compile with `compile(source, { noCache: true })`. Return `json({ ok, … })`
   or `failed(kind, { … })` with `arguments`, `source`, `environment` or `internal`. Register once
   for stdio and the Worker. Check descriptions with `packages/mcp/test/instructions.test.ts`
   (no ADR numbers, repo file names or bare `arch <cmd>`).
2. **The handshake**: when the tool belongs in the author loop, add it to `INSTRUCTIONS`
   (`packages/mcp/src/tools.ts`) at the position `skills/archlang/SKILL.md`'s loop gives it. Red when the
   order disagrees: `instructions.test.ts`.
3. **The hosted allow-list**: add the name to `KNOWN_TOOLS` (`packages/mcp-worker/src/app.ts`). Red
   without it: `packages/mcp-worker/test/worker.test.ts` ("lists the stdio tool set plus read_me").
   A tool with an argument that carries text is capped like `source` (`packages/mcp-worker/src/limits.ts`).
4. **The pinned lists in the shim's tests**: the sorted name list in `packages/mcp/test/server.test.ts`,
   the `{ name, params }` row in `packages/mcp/test/fuzz.test.ts` (and its "N tools" comment), and the
   tool count in `packages/mcp/test/mcpb-manifest.test.ts`. The MCPB manifest itself is derived from
   `tools/list`, never typed. Red without them: those three files.
5. **A test of the tool**: a case in `packages/mcp/test/tools.test.ts` for a firing call, a clean call
   and a malformed argument, through the real `Client` in `packages/mcp/test/helpers.ts`.
6. **The tables people read**: a row in `packages/mcp/README.md` § Tools and in `docs-site/mcp.md`
   § "What the tools do". Red without it: `packages/mcp/test/docs-tool-table.test.ts`, which compares
   both tables with `tools/list` and names the missing or extra tool. A command the tool wraps that has a CLI twin keeps the two in step
   (`.claude/commands/new-cli-flag.md`).
7. **Compatibility**: the tool's `inputSchema`/`outputSchema` are compared with the last published shim
   (`scripts/compat-check.mjs`, `test/release-compat.test.ts`, additive-only). A new tool passes; later,
   arguments are only added, optional. CI runs it with the registry reachable.
8. **No version bump on the feature PR**: the release PR's `npm run release:pin` bumps the shim
   (`.claude/rules/mcp.md` § Lockstep).
9. **`CHANGELOG.md`**: an `### Added` line under `[Unreleased]`; `npm run gen:all` if a generated
   block names the tool list.
10. **Prove it**: call the tool through the in-memory `Client` (the `tools.test.ts` case), then
    `npm run check:quick`, push, and read the PR's CI. The hosted Worker's behaviour is exercised by
    its own suite and by `scripts/smoke.mjs --site mcp` after a deploy.
