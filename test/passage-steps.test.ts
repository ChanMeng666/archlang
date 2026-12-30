/**
 * `steps risers <n> going <mm>` on a door, an opening, and `open between` (#2693).
 * Expected numbers are worked by hand from the plan beside them.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint, planFromJson, planToJson } from "../src/index.js";
import { resolvePlan } from "../src/index.js";
import type { ROpening } from "../src/ir.js";

const plan = (body: string): string => `plan "S" {\n  units mm\n${body}\n}\n`;

const HOUSE = plan(
  `  height 3200
  room id=living at (0,0) size 4000x4500 label "Living"
  room id=kitchen right-of living gap 0 size 3000x4500 label "Kitchen" floor_offset 300
  walls from rooms exterior 150 partition 100
  opening id=pass between living and kitchen at center width 1600 steps risers 2 going 300
  door id=front on living.bottom at center width 900 swing into living`,
);

suite("passage steps parse and resolve", () => {
  it("reads steps on an opening, a door, and open between", () => {
    for (const body of [
      `  room id=a at (0,0) size 4000x4000
  room id=b right-of a gap 0 size 3000x4000 floor_offset 300
  walls from rooms exterior 150 partition 100
  opening id=p between a and b at center width 1200 steps risers 2 going 300`,
      `  room id=a at (0,0) size 4000x4000
  room id=b right-of a gap 0 size 3000x4000 floor_offset 300
  walls from rooms exterior 150 partition 100
  door id=p between a and b at center width 900 steps risers 2 going 280`,
      `  room id=a at (0,0) size 4000x4000
  room id=b right-of a gap 0 size 3000x4000 floor_offset 300
  walls from rooms exterior 150 partition 100 { open between a and b width 1200 steps risers 2 going 300 }`,
    ]) {
      const r = compile(plan(body), { noCache: true });
      expect(r.errors, body).toEqual([]);
    }
  });

  it("places a two-riser flight in the lower room", () => {
    const ir = resolvePlan(HOUSE).ir!;
    const pass = ir.elements.find((e): e is ROpening => e.kind === "opening" && e.id === "pass")!;
    expect(pass.steps).toEqual({ risers: 2, going: 300 });
    expect(pass.passage?.kind).toBe("steps");
    expect(pass.passage?.lower).toBe("living");
    expect(pass.passage?.higher).toBe("kitchen");
    expect(pass.passage?.rise).toBe(300);
    expect(pass.passage?.offsets).toEqual([0, 300]);
  });

  it("reports a threshold when the floors differ and no steps are written", () => {
    const src = plan(
      `  room id=living at (0,0) size 4000x4500
  room id=kitchen right-of living gap 0 size 3000x4500 floor_offset 300
  walls from rooms exterior 150 partition 100
  opening id=pass between living and kitchen at center width 1600`,
    );
    const pass = resolvePlan(src).ir!.elements.find((e): e is ROpening => e.id === "pass")!;
    expect(pass.steps).toBeUndefined();
    expect(pass.passage?.kind).toBe("threshold");
    expect(pass.passage?.rise).toBe(300);
  });

  it("refuses steps on a passage whose floors are the same", () => {
    const src = plan(
      `  room id=a at (0,0) size 3000x3000
  room id=b right-of a gap 0 size 3000x3000
  walls from rooms exterior 150 partition 100
  opening between a and b at center width 1200 steps risers 2 going 300`,
    );
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_PASSAGE_STEPS");
  });

  it("refuses risers outside 2 to 64", () => {
    const src = plan(
      `  room id=a at (0,0) size 3000x3000
  room id=b right-of a gap 0 size 3000x3000 floor_offset 300
  walls from rooms exterior 150 partition 100
  opening between a and b at center width 1200 steps risers 0 going 300`,
    );
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_PASSAGE_STEPS");
  });
});

suite("passage steps facts, print, drawing", () => {
  it("adds a transition on the access edge and leaves reachability", () => {
    const d = describe(HOUSE);
    const edge = d.access.edges.find((e) => e.doorId === "pass")!;
    expect(edge.transition).toEqual({
      kind: "steps",
      floors: [0, 300],
      difference: 300,
      risers: 2,
      going: 300,
    });
    expect(d.access.rooms.find((r) => r.id === "kitchen")!.reachable).toBe(true);
  });

  it("round-trips through fmt and Plan JSON", () => {
    const printed = format(HOUSE);
    expect(printed).toContain("steps risers 2 going 300");
    const json = planToJson(HOUSE).json!;
    const opening = json.openings.find((o) => o.id === "pass")!;
    expect(opening.steps).toEqual({ risers: 2, going: 300 });
    const back = planFromJson(json);
    expect(back.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(back.source).toContain("steps risers 2 going 300");
  });

  it("draws riser lines", () => {
    const svg = compile(HOUSE, { noCache: true }).svg ?? "";
    expect(svg).toContain("UP");
    const plain = compile(HOUSE.replace(" steps risers 2 going 300", ""), { noCache: true }).svg ?? "";
    expect(plain).not.toContain(">UP<");
  });
});

suite("passage steps lint", () => {
  it("warns when a 300 mm difference has no steps", () => {
    const src = HOUSE.replace(" steps risers 2 going 300", "");
    expect(lint(src).map((d) => d.code)).toContain("W_PASSAGE_NO_STEPS");
  });

  it("refuses one riser, which has no tread", () => {
    const src = HOUSE.replace("risers 2", "risers 1");
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("E_PASSAGE_STEPS");
  });

  it("warns when the flight leaves the lower room", () => {
    const src = plan(
      `  room id=a at (0,0) size 4000x700
  room id=b at (0,700) size 4000x3000 floor_offset 300
  walls from rooms exterior 150 partition 100
  opening id=p between a and b at center width 1200 steps risers 2 going 900`,
    );
    expect(lint(src).map((d) => d.code)).toContain("W_PASSAGE_STEPS_NO_FIT");
  });

  it("warns under accessibility-advisory when the raised room has no step-free route", () => {
    const src = plan(
      `  room id=living at (0,0) size 4000x4500
  room id=kitchen right-of living gap 0 size 3000x4500 floor_offset 300
  walls from rooms exterior 150 partition 100
  door id=front on living.bottom at center width 900 swing into living
  opening id=pass between living and kitchen at center width 1600 steps risers 2 going 300`,
    );
    expect(lint(src).map((d) => d.code)).not.toContain("W_ROOM_NO_STEP_FREE_ROUTE");
    expect(lint(src, { profile: "accessibility-advisory" }).map((d) => d.code)).toContain("W_ROOM_NO_STEP_FREE_ROUTE");
  });

  it("does not warn on the examples", () => {
    expect(
      lint(HOUSE.replace(" floor_offset 300", "").replace(" steps risers 2 going 300", "")).map((d) => d.code),
    ).not.toContain("W_PASSAGE_NO_STEPS");
  });
});
