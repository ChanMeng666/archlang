/** CLI and MCP calls with the arguments and replies their clients see. */
import { expect, it } from "vitest";
import { call, connect } from "./helpers.js";

it("fails a requested connection back to the same room, even by another name", async () => {
  const client = await connect();
  const source = `plan "P" {
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=a at (0,0) size 3000x3000
    door on a.top at center width 900
  }`;
  for (const end of ["a", "Room"]) {
    const result = await call(client, "validate", { source, strict: true, graph: { a: [end] } });
    expect(result).toMatchObject({
      ok: false,
      graph: { ok: false, self_connections: ["a"] },
      next: { tier: "intent", message: 'graph: room "a" cannot connect to itself' },
    });
  }
  expect(await call(client, "validate", { source, strict: true, graph: { a: [] } })).toMatchObject({
    ok: true,
    next: null,
  });
});
