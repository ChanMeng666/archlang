/** Shared MCP input schemas and bounded work when checking argument names. */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { spelling } from "@chanmeng666/archlang";
import { expect, it, vi } from "vitest";
import { z } from "zod";
import { registerTools } from "../src/tools.js";
import { call, connect } from "./helpers.js";

vi.mock("@chanmeng666/archlang", async (original) => {
  const core = await original<typeof import("@chanmeng666/archlang")>();
  return { ...core, spelling: vi.fn(core.spelling) };
});
vi.mock("zod", async (original) => {
  const lib = await original<typeof import("zod")>();
  return { ...lib, z: { ...lib.z, toJSONSchema: vi.fn(lib.z.toJSONSchema) } };
});

it("shares only the published schemas across requests for each host", () => {
  const register = (pngUnavailable: boolean) => {
    const server = new McpServer({ name: "test", version: "1" });
    registerTools(server, { pngUnavailable, loadLinks: () => Promise.reject(new Error("unused")) });
  };
  register(true);
  expect(z.toJSONSchema).toHaveBeenCalledTimes(18);
  register(true);
  expect(z.toJSONSchema).toHaveBeenCalledTimes(18);
  register(false);
  expect(z.toJSONSchema).toHaveBeenCalledTimes(19);
  register(false);
  expect(z.toJSONSchema).toHaveBeenCalledTimes(19);
});

it("checks extra argument names with bounded work", async () => {
  const client = await connect();
  const args = { source: 'plan "P" { room at (0,0) size 3000x3000 }', strict: false };
  const fields = Object.fromEntries(Array.from({ length: 64 }, (_, i) => ["meta" + i, i]));
  vi.mocked(spelling).mockClear();
  expect(await call(client, "validate", { ...args, ...fields })).toMatchObject({
    ok: true,
    ignored_arguments_omitted: 44,
  });
  expect(spelling).toHaveBeenCalledTimes(64);
  vi.mocked(spelling).mockClear();
  expect(await call(client, "validate", { ...args, ...fields, another: 1 })).toMatchObject({
    ok: false,
    error_kind: "arguments",
    error: expect.stringContaining("64"),
  });
  expect(spelling).toHaveBeenCalledTimes(64);
  expect(await call(client, "edit", { source: args.source, ...fields, another: 1 })).toMatchObject({
    ok: false,
    error_kind: "arguments",
    reason: "too-many-arguments",
    written: false,
  });
  vi.mocked(spelling).mockClear();
  expect(await call(client, "validate", { ...args, ["x".repeat(60000)]: false })).toMatchObject({ ok: true });
  expect(spelling).not.toHaveBeenCalled();
  await client.close();
});
