/** #2613, with the report's measured offsets converted to seven explicit axes. */
import { expect, it } from "vitest";
import { compile, describe, lint, resolvePlan } from "../src/index.js";
import { openingRows } from "../src/sheet-table-nodes.js";
import { planToJson } from "../src/plan-json/to-json.js";
import { planFromJson } from "../src/plan-json/emit.js";

const survey = `plan "Haus" {
  units mm
  dims auto walls
  north 74
  accTitle "Haus: Erdgeschoß"
  level 1 "Erdgeschoß" {
    wall id=w_aussenflur exterior thickness 720 { (360,360) (7190,360) }
    wall id=w_aussenkuecheflur exterior thickness 660 { (7190,360) (7190,7640) }
    wall id=w_aussenkueche exterior thickness 720 { (360,7640) (7190,7640) }
    wall id=w_aussenterasse exterior thickness 720 { (360,360) (360,7640) }
    wall id=w_kuecheflur partition thickness 200 { (720,2660) (4520,2660) }
    wall id=w_flurbad partition thickness 210 { (4625,720) (4625,2900) }
    wall id=w_kuechebad partition thickness 200 { (4620,2050) (6790,2050) }
    column id=saeule at (3280,4065) size 430x440
    room id=flur from walls at (1000,1000) label "Flur" uses hall
    door on w_kuecheflur at 3220 width 840 swing out hinge near end
    door id=haustuer on w_aussenflur at 3535 width 1010 hinge near end
    room id=kueche from walls at (1000,3000) label "Küche" uses kitchen
    room id=bad from walls at (5000,1000) label "Bad" uses bath
  }
}`;
const twin = survey
  .replace("from walls at (1000,1000)", "at (360,360) size 4265x2300")
  .replace("from walls at (1000,3000)", "polygon (4625,2050) (7190,2050) (7190,7640) (360,7640) (360,2660) (4625,2660)")
  .replace("from walls at (5000,1000)", "at (4625,360) size 2565x1690");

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
  const original = twin
    .replace("at (360,360) size 4265x2300", "at (710,710) size 3820x1860")
    .replace(
      "polygon (4625,2050) (7190,2050) (7190,7640) (360,7640) (360,2660) (4625,2660)",
      "polygon (710,2750) (4625,2750) (4625,2140) (6880,2140) (6880,7270) (710,7270)",
    );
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

it("keeps the junction and access warnings but recognises the closed bath and daylight", () => {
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
