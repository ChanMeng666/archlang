/** hostile inputs — an exception inside an MCP tool is a finding of the "never throws" law, not an `isError` reply (a crash planted in `compile`). */
import { describe, expect, it, vi } from "vitest";
import { findingKey, observe, runLaws } from "../../../test/helpers/hostile-laws.js";
import { at, HOSTILE, ORIGIN } from "../../../test/tables/hostile-inputs.js";
import { FIXED_NUMBERS } from "../../../test/tables/hostile-move-rules.js";
import { connect, payload } from "./helpers.js";
import { mcpFruitful, readTool } from "./hostile-readers.js";

/**
 * The server turns an exception inside a tool into a reply (`guarded`, `src/tools.ts`):
 * `{ ok: false, error_kind: "internal", … }`, flagged `isError`. Read as data, that is one more
 * refusal, so over the MCP tools the "never throws" law could not fail. `readTool` throws on it.
 * Here the core's `compile()` is made to crash on one row of the table, and the law has to say so.
 */
const CRASHES = HOSTILE.find((r) => r.name === "cjk-names")!.source(at(ORIGIN));

vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    compile: (source: string, options?: Parameters<typeof core.compile>[1]) => {
      if (source === CRASHES) throw new TypeError("planted: compile crashed on this plan");
      return core.compile(source, options);
    },
  };
});

describe("a crash inside an MCP tool", () => {
  it("is what the server reports as an `internal` failure, which reads as a refusal", async () => {
    const client = await connect();
    const raw = await client.callTool({ name: "compile", arguments: { source: CRASHES } });
    expect(payload(raw)).toMatchObject({ ok: false, error_kind: "internal" });
  });

  it("is thrown by the hostile-input reader", async () => {
    const client = await connect();
    await expect(readTool(client, "compile", { source: CRASHES })).rejects.toThrow(
      "the compile tool failed inside: planted: compile crashed on this plan",
    );
    expect((await observe(() => readTool(client, "compile", { source: CRASHES }))).broken).toContain("threw Error");
  });

  it("is the finding `throws` on the row it happens on, and on no other", { timeout: 120_000 }, async () => {
    const client = await connect();
    const run = await runLaws(
      { "mcp compile": (s) => readTool(client, "compile", { source: s }) },
      { noAcross: true, fixed: (n) => String(n) in FIXED_NUMBERS, fruitful: mcpFruitful },
    );
    expect(run.findings.map(findingKey)).toEqual(["mcp compile | cjk-names | throws"]);
    expect(run.answered.get("mcp compile")!.length).toBeGreaterThan(10);
  });
});
