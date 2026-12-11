/**
 * A fault inside a tool comes back as an `internal` failure (card RM9.18), never as the SDK's bare
 * error text: `{ ok:false, error_kind:"internal", error, diagnostics:[] }`, flagged `isError`. The
 * core's `compile` is mocked to throw for one sentinel source, since no real input makes it throw
 * (a user-source fault is a diagnostic); every other source compiles as usual.
 */
import { describe, expect, it, vi } from "vitest";
import { connect, payload, TWO_ROOMS } from "./helpers.js";

const THROWS = 'plan "Throws" {\n}\n';

vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    compile: (source: string, options?: Parameters<typeof core.compile>[1]) => {
      if (source === THROWS) throw new Error("simulated fault inside compile");
      return core.compile(source, options);
    },
  };
});

describe("a fault inside a tool", () => {
  it("compile reports it as an internal failure, flagged isError, and keeps serving", async () => {
    const client = await connect();
    const result = (await client.callTool({ name: "compile", arguments: { source: THROWS } })) as {
      isError?: boolean;
    };
    expect(result.isError).toBe(true);
    expect(payload(result)).toMatchObject({
      ok: false,
      error_kind: "internal",
      error: "simulated fault inside compile",
      diagnostics: [],
    });
    const after = payload(await client.callTool({ name: "compile", arguments: { source: TWO_ROOMS } }));
    expect(after.ok).toBe(true);
  });
});
