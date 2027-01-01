/** #2613, with the report's measured offsets converted to seven explicit axes. */
import { expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { openingRows } from "../src/sheet-table-nodes.js";
import { planToJson } from "../src/plan-json/to-json.js";
import { planFromJson } from "../src/plan-json/emit.js";
import { axisOriginal as original, axisSurvey as survey, axisTwin as twin } from "./helpers/haus-plans.js";

it("recovers the hall, six-corner kitchen and optional bath, leaving the endpoints in place", () => {
  const d = describe(survey);
  expect(d.ok).toBe(true);
  expect(d.bbox_outer).toEqual({ w: 7520, h: 8000 });
  expect(d.rooms).toEqual(describe(twin).rooms);
  expect(d.rooms.map((r) => [r.id, r.area_m2, r.net_area_m2])).toEqual([
    ["flur", 9.81, 6.99],
    ["kueche", 35.58, 29.02],
    ["bad", 4.33, 2.62],
  ]);
  expect(d.rooms[1]!.floor_polygon).toHaveLength(6);
  expect(d.totals).toMatchObject({ floor_area_m2: 49.72, net_floor_area_m2: 38.63 });
  expect(d.doors.map((r) => r.between)).toEqual([
    ["flur", "kueche"],
    ["exterior", "flur"],
  ]);
  const moved = survey.replace("(1000,3000)", "(3300,4100)");
  expect(describe(moved).rooms).toEqual(d.rooms);
  const two = describe(survey.replace("room id=bad", "# room id=bad"));
  expect(two.rooms.map((r) => r.id)).toEqual(["flur", "kueche"]);
  expect(two.totals).toMatchObject({ floor_area_m2: 45.39, net_floor_area_m2: 36.01 });
});

it("distinguishes the original report from the corrected 10 mm strip", () => {
  expect(
    describe(original)
      .rooms.slice(0, 2)
      .map((r) => r.net_area_m2),
  ).toEqual([6.99, 28.96]);
  expect(describe(original.replaceAll("7270", "7280")).rooms[1]?.net_area_m2).toBe(29.02);
});

it("does not stretch the bath partition to earn a dimension tick", () => {
  for (const end of [6790, 6860]) {
    const at = (s: string) => s.replace("6790", String(end));
    const out = compile(at(survey));
    expect(out.errors).toEqual([]);
    expect(out.svg).toBe(compile(at(twin)).svg);
    expect(describe(at(survey)).rooms.map((r) => r.net_area_m2)).toEqual([6.99, 29.02, 2.62]);
    const text = out.scene!.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim] : []));
    function spans(test: (p: { x: number; y: number }) => boolean, key: "x" | "y") {
      return text
        .filter((t) => test(t.at))
        .sort((a, b) => a.at[key] - b.at[key])
        .map((t) => Number(t.value));
    }
    expect(spans((p) => p.y < 0, "x")).toEqual([720, 3800, 210, 2130, 660]);
    expect(spans((p) => p.y > 8000, "x")).toEqual([720, 6140, 660]);
    expect(spans((p) => p.x < 0, "y")).toEqual([720, 1840, 200, 4520, 720]);
    expect(spans((p) => p.x > 7520, "y")).toEqual(end === 6790 ? [720, 6560, 720] : [720, 1230, 200, 5130, 720]);
  }
});

it("keeps the junction and access warnings and checks daylight without flagging the inferred bath", () => {
  const warnings = lint(survey).map((d) => d.code);
  expect(warnings).toContain("W_OPENING_AT_JUNCTION");
  expect(warnings).toContain("W_ROOM_DISCONNECTED");
  expect(warnings).not.toContain("W_ROOM_NOT_ENCLOSED");
  expect(warnings).toContain("W_HABITABLE_NO_WINDOW");
  const lit = survey.replace("    column", "    window on w_aussenkueche at 2000 width 900\n    column");
  expect(describe(lit).windows[0]?.room).toBe("kueche");
  expect(lint(lit).map((d) => d.code)).not.toContain("W_HABITABLE_NO_WINDOW");
  const { ir, diagnostics } = resolvePlan(lit);
  if (!ir) throw new Error(JSON.stringify(diagnostics));
  expect(openingRows(ir.elements).map((o) => o.rooms)).toEqual(["Flur / Küche", "exterior / Flur", "Küche"]);
});

it("round trips the outlines in Plan JSON without claiming a reversible recipe", () => {
  const { json } = planToJson(survey);
  expect(json?.rooms[1]).toMatchObject({ area: 35.58, polygon: describe(twin).rooms[1]!.floor_polygon });
  const { source } = planFromJson(json);
  expect(source).toContain("at (360,360) size 4265x2300");
  expect(source).toContain("polygon (4625,2050)");
  expect(source).not.toContain("from walls");
  expect(describe(source!).rooms).toEqual(describe(twin).rooms);
});
