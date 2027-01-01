/**
 * The `compile` tool says Plan JSON compiles back to the same drawing except for what `dropped` lists.
 * Each clause here changes the drawing on the way back, and the reply names it.
 */
import { compile } from "@chanmeng666/archlang";
import { beforeAll, describe, expect, it } from "vitest";
import { call, connect } from "./helpers.js";

let client: Awaited<ReturnType<typeof connect>>;
beforeAll(async () => {
  client = await connect();
});

const plan = (body: string): string => `plan "P" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000
  ${body}
}`;

/** The reply's `dropped` rows, and whether the JSON draws something else. */
async function trip(body: string): Promise<{ clauses: string[]; same: boolean }> {
  const source = plan(body);
  const svg = compile(source).svg;
  expect(svg, body).not.toBe("");
  const out = await call(client, "compile", { source, format: "json" });
  const back = await call(client, "compile", { plan_json: out.output });
  expect(back.ok, body).toBe(true);
  const rows = (out.dropped ?? []) as { clause: string }[];
  return { clauses: rows.map((r) => r.clause), same: back.output === svg };
}

describe("compile: what Plan JSON leaves out", () => {
  it.each([
    ["stair", "stair id=x at (500,500) size 1000x3000 dir up"],
    ["elevator", "elevator id=x at (500,500) size 1500x1500"],
    ["escalator", "escalator id=x at (500,500) size 1000x3000 dir up"],
    ["void", "void id=x at (500,500) size 1000x1000"],
    ["axes", "axes { x at 0, 6000 }"],
    ["notes", 'notes "N"'],
    ["section", "section A (-500,2000)->(6500,2000) look north"],
    ["wall retaining", "wall id=q partition thickness 300 retaining left { (0,6000) (3000,6000) }"],
    ["site boundary", "site { boundary (-1000,-1000) (8000,-1000) (8000,8000) (-1000,8000) }"],
    ["label at", 'room id=c at (0,6000) size 3000x3000 label "C" at (500,6500)'],
    ["circle", "room id=c circle at (3000,9000) radius 1500"],
    ["roof", "roof overhang 500 ridge x pitch 30 eaves 2500"],
    ["style", 'style wall { fill "#123456" }'],
    ["schedule rooms", "schedule rooms"],
    ["legend", "legend"],
  ])("`dropped` names %s", async (clause, body) => {
    const r = await trip(body);
    expect(r.same).toBe(false);
    expect(r.clauses).toContain(clause);
  });

  it("a plan that uses none of them compiles back to the same drawing", async () => {
    expect((await trip("window on a.top at center width 900")).same).toBe(true);
  });

  it("the description points at `dropped`", async () => {
    const { tools } = await client.listTools();
    expect(tools.find((t) => t.name === "compile")!.description).toContain(
      "compiles to the same drawing, except for what `dropped` in the reply lists",
    );
  });
});
