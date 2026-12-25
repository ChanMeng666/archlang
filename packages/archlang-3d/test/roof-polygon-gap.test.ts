/**
 * Roof polygons that leave a narrow gap over a room (card RM9.505, #2065, reported by SunboX): the roofs are then not
 * read for that room, and `roof-polygon-gap` says which ones, how wide the gap is and where. The model does not move.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh, validateScene3D } from "../src/index.js";
import * as polygonGaps from "../src/scene3d/polygon-gaps.js";
import type { Assumption } from "../src/scene3d/types.js";
import { orientations } from "./attic-plans.js";
import { WORLD } from "./corpus.js";

const GAP = "roof-polygon-gap";
const READ = "roof-over-storey-above";
const UNREAD = "roof-over-storey-above-not-read";
type Move = (x: number, y: number) => readonly [number, number];
type Gap = { room?: string; undrawn?: number; storey: number; roofs: string[]; width_mm: number; at_mm: number[] };

/** SunboX's attic-two-polygons.arch. `corner` is where the main roof's valley ends in the east. */
const two = (corner = "(9400,5404)"): string => `plan "One attic room under two roof polygons" {
  units mm
  level 1 "Upper floor" height 2600 {
    wall id=shell exterior thickness 400 { (0,4000) (4000,4000) (4000,0) (9000,0) (9000,11000) (0,11000) close }
    room id=main polygon (0,4000) (9000,4000) (9000,11000) (0,11000) label "Main"
    room id=wing polygon (4000,0) (9000,0) (9000,4000) (4000,4000) label "Wing"
    door id=front on shell at 2000 width 1000
    opening id=o1 on shell at 6000 width 900
    roof polygon (-400,3600) (3600,3600) (3600,5404) (6500,7039) ${corner} (9400,11400) (-400,11400) edges eave verge verge verge verge eave verge pitch 37 eaves 1100
    roof polygon (3600,-400) (9400,-400) (9400,5404) (6500,7039) (3600,5404) edges verge eave verge verge eave pitch 22 eaves 2520
  }
  level 2 "Attic" height 1900 {
    wall id=gw exterior thickness 400 { (0,5400) (0,9600) }
    wall id=ge exterior thickness 400 { (9000,5400) (9000,9600) }
    room id=attic polygon (200,5400) (8800,5400) (8800,9600) (200,9600) label "Attic"
  }
}`;

const moved = (src: string, to: Move): string =>
  src.replace(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x, y) => {
    const [u, v] = to(Number(x), Number(y));
    return `(${Number(u.toFixed(3))},${Number(v.toFixed(3))})`;
  });

function built(src: string) {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  const of = (rule: string): Assumption[] => mesh.assumptions.filter((a) => a.rule === rule);
  return { scene: r.scene, mesh, of, gaps: of(GAP).map((a) => a.value as Gap) };
}

/** An attic x 0…9000, y 1500…5500 under strips that rise from y -650, each `[from, to]` along x. */
const slope = (
  x0: number,
  x1: number,
  y0 = -650,
  y1 = 7650,
  eaves = y0 === -650 && y1 === 7650 ? 1300 : 3000,
): string => `roof polygon (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) ridge x pitch 40 eaves ${eaves}`;
const attic = (
  roofs: readonly string[],
  rooms = 'room id=attic polygon (0,1500) (9000,1500) (9000,5500) (0,5500) label "Attic"',
): string => `plan "Attic" {
  units mm
  level 1 "Upper floor" height 2600 {
    wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=main polygon (0,0) (9000,0) (9000,7000) (0,7000) label "Upper floor" uses living
    door id=front on shell at 1500 width 1000
    ${roofs.join("\n    ")}
  }
  level 2 "Attic" height 1900 {
    ${rooms}
    wall id=west exterior thickness 300 { (0,1500) (0,5500) }
    wall id=east exterior thickness 300 { (9000,1500) (9000,5500) }
  }
}`;

// The gap is a wedge from (6500,7039) to the corner. Over the room it is widest at the room's edge, x 8800: there
// `off` × 2300 / 2900 upright, and square to the valley that times its cosine.
const across = (off: number): number => ((off * 2300) / 2900) * (2900 / Math.hypot(2900, 1635 - off / 2));

describe("a valley rounded to whole or half millimetres (#2065)", () => {
  it.each([
    ["(9400,5404.5)", 0.5],
    ["(9400,5405)", 1],
  ])("names the gap that the corner %s opens", (corner, off) => {
    const { of, gaps } = built(two(corner));
    expect(of(READ)).toEqual([]);
    expect(of(UNREAD)).toHaveLength(2);
    expect(of(GAP)).toMatchObject([{ kind: "roof", field: "gap(L2)", provenance: "derived" }]);
    expect(gaps).toMatchObject([{ room: "attic", storey: 1, roofs: ["roof_1", "roof_2"] }]);
    expect(Math.abs((gaps[0]?.width_mm as number) - across(off))).toBeLessThan(0.01);
    // The valley is at y 5404 + 600 × 1635 / 2900 there.
    expect(Math.abs((gaps[0]?.at_mm[0] as number) - 8800)).toBeLessThan(1);
    expect(Math.abs((gaps[0]?.at_mm[1] as number) - 5742.5)).toBeLessThan(1);
  });

  it("says nothing once the corner meets the valley, or laps it", () => {
    for (const corner of ["(9400,5404)", "(9400,5403)"]) {
      const { of, gaps } = built(two(corner));
      expect(gaps, corner).toEqual([]);
      expect(of(READ), corner).toHaveLength(2);
    }
  });

  const [cos, sin] = [Math.cos((37 * Math.PI) / 180), Math.sin((37 * Math.PI) / 180)];
  const turns: ReadonlyArray<readonly [string, Move]> = [
    ...orientations,
    ["turned 37°", (x, y) => [x * cos - y * sin, x * sin + y * cos]],
  ];
  it.each(turns)("gives the same width, and the place with the plan, %s", (_, to) => {
    const { gaps } = built(moved(two("(9400,5405)"), to));
    expect(gaps).toMatchObject([{ room: "attic", roofs: ["roof_1", "roof_2"] }]);
    expect(Math.abs((gaps[0]?.width_mm as number) - across(1))).toBeLessThan(0.01);
    const [x, y] = to(8800, 5742.5);
    expect(Math.hypot((gaps[0]?.at_mm[0] as number) - x, (gaps[0]?.at_mm[1] as number) - y)).toBeLessThan(1);
  });
});

describe("other gaps", () => {
  it("three roofs: a row for each gap, with the two roofs beside it", () => {
    const { gaps } = built(attic([slope(-650, 3000), slope(3001, 6000), slope(6003, 9650)]));
    expect(gaps.map((g) => [g.roofs, g.width_mm])).toEqual([
      [["roof_2", "roof_3"], 3],
      [["roof_1", "roof_2"], 1],
    ]);
    expect(gaps.map((g) => g.at_mm[0])).toEqual([6001.5, 3000.5]);
  });

  it("three roofs of which two touch: one row, and none for the pair that meets", () => {
    const { gaps } = built(attic([slope(-650, 3000), slope(3000, 6000), slope(6002, 9650)]));
    expect(gaps.map((g) => [g.roofs, g.width_mm])).toEqual([[["roof_2", "roof_3"], 2]]);
  });

  it.each([
    [0.025, []], // 4000 mm long: exactly the 1 cm² a room may stay open by
    [0.03, [0.03]],
    [20, [20]],
    [20.1, []],
    [500, []],
  ])("a gap %s mm wide", (gap, widths) => {
    const { gaps } = built(attic([slope(-650, 4500), slope(4500 + gap, 9650)]));
    expect(gaps.map((g) => g.width_mm)).toEqual(widths);
  });

  it("one polygon a few millimetres short of the room's edge is named with the width (RM9.502)", () => {
    for (const [name, to] of orientations)
      for (const short of [0.5, 5, 20]) {
        const { of, gaps } = built(moved(attic([slope(-650, 9000 - short)]), to));
        expect(gaps, `${name} ${short}`).toMatchObject([{ room: "attic", storey: 1, roofs: ["roof_1"] }]);
        expect(Math.abs((gaps[0]?.width_mm as number) - short), `${name} ${short}`).toBeLessThan(0.01);
        expect(of(READ)).toEqual([]);
      }
    // To the edge it is read, and past 20 mm the room is meant to be open there. A low roof is none of it.
    expect(built(attic([slope(-650, 9000)])).of(READ)).toHaveLength(1);
    expect(built(attic([slope(-650, 9000)])).gaps).toEqual([]);
    expect(built(attic([slope(-650, 8979)])).gaps).toEqual([]);
    expect(built(attic([slope(-650, 8995, -650, 7650, 1300).replace("pitch 40", "pitch 10")])).gaps).toEqual([]);
  });

  it("an open courtyard between the roofs is no gap, alone or with a narrow one beside it", () => {
    const court = [slope(-650, 4000), slope(5000, 9650), slope(4000, 5000, -650, 2500), slope(4000, 5000, 4500, 7650)];
    expect(built(attic(court)).gaps).toEqual([]);
    // Closing the 1 mm would still leave the court open.
    expect(built(attic([slope(-650, 3999), ...court.slice(1)])).gaps).toEqual([]);
    // The same roofs with the court roofed, open by the 1 mm alone: they do rise over the room.
    const roofed = [...court.slice(1), slope(4000, 5000, 2400, 4600)];
    expect(built(attic([slope(-650, 3999), ...roofed])).gaps).toMatchObject([{ width_mm: 1 }]);
    expect(built(attic([slope(-650, 4000), ...roofed])).of(READ).length).toBeGreaterThan(3);
  });

  it("a room with a corner no roof reaches, and a room with no roof over it", () => {
    expect(built(attic([slope(-650, 4500), slope(4501, 8900)])).gaps).toEqual([]);
    const rooms = [
      'room id=attic polygon (0,1500) (4000,1500) (4000,5500) (0,5500) label "Attic"',
      'room id=loft polygon (4000,1500) (9000,1500) (9000,5500) (4000,5500) label "Loft"',
    ].join("\n    ");
    const { gaps, of } = built(attic([slope(-650, 2000), slope(2001, 4000)], rooms));
    expect(gaps).toMatchObject([{ room: "attic", width_mm: 1 }]);
    expect(of(GAP)).toHaveLength(1);
  });

  it("names the gap where the same roofs shape another room", () => {
    const rooms = [
      'room id=attic polygon (0,1500) (4000,1500) (4000,5500) (0,5500) label "Attic"',
      'room id=loft polygon (4000,1500) (9000,1500) (9000,5500) (4000,5500) label "Loft"',
    ].join("\n    ");
    const { gaps, of } = built(attic([slope(-650, 4500), slope(4501, 9650)], rooms));
    expect(of(READ).map((a) => a.id)).toEqual(["roof_1"]);
    expect(gaps).toMatchObject([{ room: "loft", roofs: ["roof_1", "roof_2"], width_mm: 1 }]);
  });

  it("closing it would not help where a roof is too low over the room", () => {
    const low = "roof polygon (4501,-650) (9650,-650) (9650,7650) (4501,7650) ridge x pitch 5 eaves 1300";
    expect(built(attic([slope(-650, 4500), low])).gaps).toEqual([]);
  });

  it("a gap that a third roof covers is none", () => {
    const { gaps, of } = built(attic([slope(-650, 4500), slope(4501, 9650), slope(4000, 5000)]));
    expect(gaps).toEqual([]);
    expect(of(READ)).toHaveLength(3);
  });

  it("follows a gap round a corner, and one all round a roof, by its width and not its length", () => {
    // An island 2 mm clear of the four roofs around it.
    const ring = [slope(-650, 3000), slope(6000, 9650), slope(3000, 6000, -650, 2500), slope(3000, 6000, 4500, 7650)];
    const { gaps } = built(attic([...ring, slope(3002, 5998, 2502, 4498)]));
    expect(gaps).toHaveLength(1);
    expect(gaps[0]?.roofs).toHaveLength(5);
    // In the corners a disc touches both sides of the corner and the island's own corner.
    expect(gaps[0]?.width_mm).toBeCloseTo(2 * 2 * (2 - Math.SQRT2), 1);
  });

  it("a room cut into teeth over the gap has one row for the pair, not one for each tooth", () => {
    const teeth = Array.from({ length: 8 }, (_, i) => {
      const y = 1700 + 400 * i;
      return `(8000,${y}) (3000,${y}) (3000,${y + 100}) (8000,${y + 100})`;
    }).join(" ");
    const room = `room id=attic polygon (0,1500) (8000,1500) ${teeth} (8000,5500) (0,5500) label "Attic"`;
    const { gaps } = built(attic([slope(-650, 4500), slope(4501, 9650)], room));
    expect(gaps).toMatchObject([{ roofs: ["roof_1", "roof_2"], width_mm: 1 }]);
  });

  /** Two slopes that part along a zigzag of `n` teeth, 2 mm apart upright. */
  const zigzag = (n: number, eaves = 1300): string => {
    const seam = (d: number) =>
      Array.from({ length: n - 1 }, (_, i) => [((i + 1) * 9000) / n, (i % 2 ? 3300 : 3700) + d]);
    const roof = (ring: number[][]): string =>
      `roof polygon ${ring.map(([x, y]) => `(${x?.toFixed(3)},${y})`).join(" ")} edges eave ${"verge ".repeat(ring.length - 1)}pitch 40 eaves ${eaves}`;
    const north = [[-650, -650], [9650, -650], [9650, 3500], ...seam(0).reverse(), [-650, 3500]];
    const south = [[9650, 7650], [-650, 7650], [-650, 3502], ...seam(2), [9650, 3502]];
    return attic([roof(north), roof(south)]);
  };

  const withTop = (src: string): string =>
    src.replace(
      /\n}$/,
      `\n  level 3 "Top" height 1000 {\n    room id=top polygon (0,3000) (9000,3000) (9000,4000) (0,4000) label "Top"\n  }\n}`,
    );

  it("a gap of 3 µm along 60 m has a width that is not 0", () => {
    const strip = (x0: number, x1: number, rise: string): string =>
      `roof polygon (${x0},-650) (${x1},-650) (${x1},60650) (${x0},60650) rise ${rise} pitch 40 eaves 1300`;
    const { gaps } = built(`plan "Seam" { units mm
      level 1 "Ground" height 2600 {
        room id=main at (0,0) size 7000x60000
        ${strip(-650, 3500, "right")}
        ${strip(3500.003, 7650, "left")}
      }
      level 2 "Attic" height 1900 {
        room id=attic at (1500,0) size 4000x60000
        wall id=north exterior thickness 300 { (1500,0) (5500,0) }
      }
    }`);
    expect(gaps.map((g) => g.width_mm)).toEqual([0.003]);
  });

  it("slits that meet: the widest disc against an edge, not the slit nor the disc held by corners alone", () => {
    const rises = (x0: number, y0: number, x1: number, y1: number): string => slope(x0, x1, y0, y1, 3000);
    const three = [rises(-650, -650, 9650, 3500), rises(-650, 3501, 4500, 7650), rises(4501, 3501, 9650, 7650)];
    expect(built(attic(three)).gaps.map((g) => g.width_mm)).toEqual([1.25]);
    const cross = [rises(-650, -650, 4500, 3500), rises(4501, -650, 9650, 3500), ...three.slice(1)];
    const [gap] = built(attic(cross)).gaps;
    expect(gap?.width_mm).toBeCloseTo(1, 2);
  });

  it("names floor with no room drawn by its number", () => {
    // Each roof shapes a room of its own, and the floor between the two rooms lies under both.
    const west = 'room id=west_room polygon (0,1500) (3000,1500) (3000,5500) (0,5500) label "West"';
    const east = 'room id=east_room polygon (6000,1500) (9000,1500) (9000,5500) (6000,5500) label "East"';
    const ring = "wall id=ring exterior thickness 300 { (0,1500) (9000,1500) (9000,5500) (0,5500) close }";
    const { gaps } = built(attic([slope(-650, 4500), slope(4501, 9650)], [west, east, ring].join("\n    ")));
    expect(gaps).toMatchObject([{ undrawn: 0, width_mm: 1 }]);
    expect(gaps[0]).not.toHaveProperty("room");
  });

  it("the model is the one built without the search, whether it finds a gap or runs out", () => {
    const model = (src: string) => {
      const { scene, mesh } = built(src);
      return { scene: { ...scene, meta: { ...scene.meta, assumptions: [] } }, nodes: mesh.nodes };
    };
    const plans = [two("(9400,5405)"), zigzag(300)];
    const searched = plans.map(model);
    const none = vi.spyOn(polygonGaps, "tellGaps").mockImplementation(() => {});
    try {
      expect(built(plans[0] as string).gaps).toEqual([]);
      expect(searched).toEqual(plans.map(model));
    } finally {
      none.mockRestore();
    }
  }, 30_000);

  it("past its allowance each storey not searched in full has a row", () => {
    const { of } = built(withTop(zigzag(300, 3300)));
    expect(of(GAP)).toEqual([]);
    expect(of("roof-polygon-gap-allowance").map((a) => a.field)).toEqual(["gap(L2)", "gap(L3)"]);
  }, 30_000);

  it("past its allowance one row says that not every room was looked at", () => {
    expect(built(zigzag(100)).gaps).toMatchObject([{ roofs: ["roof_1", "roof_2"] }]);
    const { of, gaps } = built(zigzag(300));
    expect(gaps).toEqual([]);
    expect(of("roof-polygon-gap-allowance")).toMatchObject([{ field: "gap(L2)" }]);
    expect(of("roof-polygon-carry-allowance")).toEqual([]);
    expect(of(UNREAD)).toHaveLength(2);
  }, 30_000);

  it("a second storey above has its own row", () => {
    const roofs = [slope(-650, 4500), slope(4501, 9650)].map((r) => r.replace("eaves 1300", "eaves 3300"));
    const { of } = built(withTop(attic(roofs)));
    expect(of(GAP).map((a) => [a.field, (a.value as Gap).room])).toEqual([
      ["gap(L2)", "attic"],
      ["gap(L3)", "top"],
    ]);
  });
});
