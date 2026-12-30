/**
 * A fault inside a tool comes back as an `internal` failure (card RM9.18), never as the SDK's bare
 * error text: `{ ok:false, error_kind:"internal", error, diagnostics:[] }`, flagged `isError`. The
 * core's `compile` is mocked to throw for sentinel sources, since no real input makes it throw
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
      if (source.startsWith("fault:")) throw new Error(source.slice("fault:".length));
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

for (const [message, expected] of [
  ["could not open '/home/private/local file.arch'", "could not open 'local file.arch'"],
  [
    "ENOENT: no such file or directory, open '/x/Roboto-Regular.ttf'",
    "ENOENT: no such file or directory, open 'Roboto-Regular.ttf'",
  ],
  [
    "EACCES: permission denied, open 'C:\\Users\\alice\\Roboto-Regular.ttf'",
    "EACCES: permission denied, open 'Roboto-Regular.ttf'",
  ],
  ["Unexpected token '/'", "Unexpected token '/'"],
  ["scandir 'C:\\Users\\alice'", "scandir 'a local path'"],
  ["open file:///home/private/Local Font.ttf", "open Local Font.ttf"],
  ["load 'file:///home/private/a.js' from '/home/private/b.js'", "load 'a.js'"],
  ["expected input/output or a / b", "expected input/output or a / b"],
] as const) {
  it(`keeps the tool error reason in ${expected}`, async () => {
    const client = await connect();
    const result = await call(client, "compile", { source: "fault:" + message });
    expect(result).toMatchObject({ ok: false, error_kind: "internal", error: expected });
    expect(JSON.stringify(result)).not.toMatch(/private|alice/);
    await client.close();
  });
}

it("keeps the renderer error reason and file name without the directory", async () => {
  const client = await connect();
  const result = await call(client, "compile", { source: TWO_ROOMS, format: "png" });
  expect(result).toMatchObject({ ok: false, error_kind: "internal", error: "cannot render file.ttf" });
  expect(JSON.stringify(result)).not.toContain("private");
  await client.close();
});
