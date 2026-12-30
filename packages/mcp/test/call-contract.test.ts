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

const room = 'plan "P" { room id=a at (0,0) size 3000x3000 }';

it("counts fixture schedule rows omitted by room, including unassigned fixtures", async () => {
  const client = await connect();
  for (const placement of ["at (500,500)", "in b centered"]) {
    const source = `plan "P" {
      room id=a at (0,0) size 3000x3000
      room id=b at (3000,0) size 3000x3000
      furniture wc ${placement}
      schedule fixtures
    }`;
    const args = { source, select: "schedule_fixtures" };
    expect((await call(client, "describe", args)).schedule_fixtures).toHaveLength(1);
    expect(await call(client, "describe", { ...args, room: "a" })).toMatchObject({
      ok: true,
      schedule_fixtures: [],
      scope: { omitted: { schedule_fixtures: 1 }, not_narrowed: [] },
    });
  }
});
