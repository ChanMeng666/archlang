/**
 * A door on a stair landing (core card RM9.478, `door … on <stair>.landing`, issue #2261) before the
 * model opens it through the floor above (RM9.481): it stands at its landing's height, stops at its own
 * storey's wall top, and the ledger and the sheet of a section say so.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, type Assumption, buildMesh, drawView, type Scene3D, validateScene3D } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { WORLD } from "./corpus.js";

const RULE = "landing-door-stops-at-storey-top";
const CORE = (
  dir: string,
): string => `wall id=n exterior thickness 300 { (4000,150) (11000,150) (11000,8000) (4000,8000) close }
    room id=r at (4150,300) size 6700x7550 label "Flur" uses hall
    stair id=st6 dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }`;
const house = (door: string, height = 2350): string => `plan "H" {
  units mm
  datum level 0
  level -1 "KG" height ${height} {
    ${CORE("up")}
    ${door}
  }
  level 0 "EG" height 2800 {
    ${CORE("down")}
    void id=v at (8300,300) size 2260x3260
  }
}`;
const DOOR = "door id=front on n at 5430 width 1010 on st6.landing swing inward";
const sceneOf = (src: string): Scene3D => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  return r.scene;
};
const rows = (ledger: readonly Assumption[]) => ledger.filter((a) => a.rule === RULE);

describe("a door on a stair landing", () => {
  it("is ledgered once as drawn low, with its heights", () => {
    const scene = sceneOf(house(DOOR));
    expect(rows(scene.meta.assumptions)).toEqual([
      {
        kind: "door",
        id: "front",
        field: "head_mm(L-1)",
        value: {
          drawn_low: "on a stair landing: its opening and leaf stop under the storey above",
          sill_mm: 1084.615,
          head_mm: 3184.615,
          wall_mm: 2350,
        },
        provenance: "derived",
        rule: RULE,
      },
    ]);
    const mesh = buildMesh(scene);
    expect(rows(mesh.assumptions)).toHaveLength(1);
    expect(checkShells(mesh).failures).toEqual([]);
  });

  it("stands on the landing and under the slab above, and the wall above it stays closed", () => {
    const mesh = buildMesh(sceneOf(house(DOOR)));
    const ys = mesh.nodes
      .filter((n) => n.kind === "door" && n.id === "front")
      .flatMap((n) => n.shells.flatMap((s) => (s ? s.positions.filter((_, i) => i % 3 === 1) : [])));
    expect(Math.min(...ys)).toBe(1_084_615);
    expect(Math.max(...ys)).toBe(2_150_000);
    const upper = sceneOf(house(DOOR)).levels[1]!;
    expect(upper.openings).toEqual([]);
  });

  it("is no row for a door on the floor, nor for one whose head is under its own wall's top", () => {
    expect(rows(sceneOf(house(DOOR.replaceAll(" on st6.landing", ""))).meta.assumptions)).toEqual([]);
    expect(rows(sceneOf(house(`${DOOR} head 1200`)).meta.assumptions)).toEqual([]);
  });

  it("is told on the sheet of an elevation", () => {
    const said = (door: string): string => {
      const r = drawView(house(door), { kind: "elevation", side: "top" }, { world: WORLD });
      if (!r.ok) throw new Error(JSON.stringify(r));
      return r.svg;
    };
    const line = "Doors on a stair landing drawn too low, stopping under the storey above: 1.";
    const text = (svg: string): string => svg.replaceAll("&#39;", "'").replaceAll("&apos;", "'");
    expect(text(said(DOOR))).toContain(line);
    expect(text(said(DOOR.replaceAll(" on st6.landing", "")))).not.toContain("stair landing");
  });
});
