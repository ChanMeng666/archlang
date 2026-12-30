/**
 * A fault inside a tool comes back as an `internal` failure (card RM9.18), never as the SDK's bare
 * error text: `{ ok:false, error_kind:"internal", error, diagnostics:[] }`, flagged `isError`. The
 * core's `compile` is mocked to throw for one sentinel source, since no real input makes it throw
 * (a user-source fault is a diagnostic); every other source compiles as usual.
 */
import { describe, expect, it, vi } from "vitest";
import { call, connect, payload, TWO_ROOMS } from "./helpers.js";

const THROWS = 'plan "Throws" {\n}\n';

vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    renderPng: async () => {
      throw new Error("cannot render C:\\Users\\private\\file.ttf");
    },
    compile: (source: string, options?: Parameters<typeof core.compile>[1]) => {
      if (source === THROWS) throw new Error("simulated fault inside compile");
      if (source === "fault") throw new Error("could not open '/home/private/local file.arch'");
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

vi.mock("@chanmeng666/archlang/share", () => ({
  get SHARE_INFLATE_CAP_BYTES() {
    throw Object.assign(new Error("Cannot find module '/home/private/share.js' imported from /home/private/tools.js"), {
      code: "ERR_MODULE_NOT_FOUND",
    });
  },
}));

it("reports a missing share module through link without local paths", async () => {
  const client = await connect();
  const result = await call(client, "link", { source: TWO_ROOMS });
  expect(result).toMatchObject({ ok: false, error_kind: "environment", error: expect.stringContaining("share") });
  expect(JSON.stringify(result)).not.toContain("private");
  expect(result).not.toHaveProperty("playground");
});

it("keeps file names in tool and renderer faults without local directories", async () => {
  const client = await connect();
  for (const [args, file] of [
    [{ source: "fault" }, "local file.arch"],
    [{ source: TWO_ROOMS, format: "png" }, "file.ttf"],
  ] as const) {
    const result = await call(client, "compile", args);
    expect(result).toMatchObject({ ok: false, error_kind: "internal", error: expect.stringContaining(file) });
    expect(JSON.stringify(result)).not.toContain("private");
  }
});
