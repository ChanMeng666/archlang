/**
 * What card RM9.322 left of the four-slope roof in 3D: a straight wall whose word changes part-way is cut at the
 * change, a point in the middle of a straight wall changes nothing where the word stays, and the chimney, roof
 * window and roof plan cases the review of RM9.313 found without a test. Expected numbers are worked out here from
 * the plan's own (wall centreline, thickness, overhang, pitch), never read back from the mesh.
 */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D, type Pt, type RoofPlane } from "../src/index.js";
import { checkShells } from "../src/node.js";
import { drawRoofPlan } from "../src/roofplan/draw.js";
import { roofPlan } from "../src/roofplan/plan.js";
import { area, facing, heightAt } from "./probe.js";
import { measureRoof } from "./roof-opening-probe.js";

type P = readonly [number, number];
const MM = 1000;
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);

function built(source: string) {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  for (const n of mesh.nodes) for (const s of n.shells) expect(s.positions.every(Number.isInteger), n.key).toBe(true);
  return { scene: r.scene, mesh, warnings: r.warnings };
}
const planesOf = (source: string, level = 0): RoofPlane[] => built(source).scene.levels[level]?.roofs[0]?.planes ?? [];
const pts = (ring: readonly P[]): string => ring.map(([x, y]) => `(${x},${y})`).join(" ");

/** Whether a board of `part` lies over the plan point `p` (mm). */
function boarded(mesh: Mesh3D, part: "verge" | "fascia", p: P): boolean {
  const faces = mesh.nodes
    .filter((n) => n.kind === "roof" && n.part === part)
    .flatMap((n) => n.shells.flatMap((s) => facing(s, true)));
  return faces.some((f) => heightAt(f, [p[0] * MM, p[1] * MM], true) > -Infinity);
}

describe("a straight wall whose word changes part-way (RM9.322)", () => {
  // The card's plan: the back wall is written in two parts, 2000 mm against the house and 4000 mm free.
  // Centreline 0..6000 × 0..2000, 200 thick, 400 of overhang: the outline is 500 outside the centreline.
  const WALL: readonly P[] = [
    [0, 0],
    [2000, 0],
    [6000, 0],
    [6000, 2000],
    [0, 2000],
  ];
  const TURNS: ReadonlyArray<readonly [string, (p: P) => P]> = [
    ["as written", (p) => p],
    ["mirrored", ([x, y]) => [6000 - x, y]],
    ["a quarter turn", ([x, y]) => [-y, x]],
    ["mirrored and turned", ([x, y]) => [y, x]],
  ];
  const house = (to: (p: P) => P, words: string, wrap = (body: string) => body): string => `plan "Lean-to" {
  units mm
  ${wrap(`wall id=w exterior thickness 200 { ${pts(WALL.map(to))} close }
  roof overhang 400 wall w edges ${words} pitch 30`)}
}`;
  /** The word of the plane edge whose ends are `a` and `b` (mm), either way round. */
  const wordOn = (plane: RoofPlane, a: P, b: P): string | undefined => {
    const at = (p: P, q: Pt): boolean => p[0] * MM === q[0] && p[1] * MM === q[1];
    const k = plane.ring.findIndex((p, i) => {
      const q = plane.ring[(i + 1) % plane.ring.length] as Pt;
      return (at(a, p) && at(b, q)) || (at(b, p) && at(a, q));
    });
    return k < 0 ? undefined : plane.edges[k];
  };

  for (const [name, to] of TURNS)
    it(`\`wall\` then \`verge\`, ${name}: each part keeps its word, and only the free part gets a board`, () => {
      const { scene, mesh } = built(house(to, "wall verge verge eave verge"));
      const planes = scene.levels[0]?.roofs[0]?.planes ?? [];
      expect(planes).toHaveLength(1);
      const plane = planes[0] as RoofPlane;
      // One corner more than the four the core's face has: where the word changes, on the outline.
      expect(plane.ring).toHaveLength(5);
      const [corner, change, far] = [to([-500, -500]), to([2000, -500]), to([6500, -500])];
      expect(wordOn(plane, corner, change)).toBe("wall");
      expect(wordOn(plane, change, far)).toBe("verge");
      // The added corner is on the plane: its height is the two ends' in proportion (2500 of 7000 along a level edge).
      const k = plane.ring.findIndex((p) => p[0] === change[0] * MM && p[1] === change[1] * MM);
      const ends = [corner, far].map(
        (e) => plane.z[plane.ring.findIndex((p) => p[0] === e[0] * MM && p[1] === e[1] * MM)],
      );
      expect(plane.z[k]).toBe(ends[0]);
      expect(plane.z[k]).toBe(ends[1]);
      // The board is 25 mm deep, inside the outline: 10 mm in from the back edge, 1000 mm and 4000 mm along.
      expect(boarded(mesh, "verge", to([1000, -490]))).toBe(false);
      expect(boarded(mesh, "verge", to([4000, -490]))).toBe(true);
      // The other three sides as before: two verges and the fascia.
      expect(boarded(mesh, "verge", to([-490, 1000]))).toBe(true);
      expect(boarded(mesh, "verge", to([6490, 1000]))).toBe(true);
      expect(boarded(mesh, "fascia", to([3000, 2490]))).toBe(true);
    });

  it("`verge` then `wall`: the same cut, the words the other way round", () => {
    const { scene, mesh } = built(house((p) => p, "verge wall verge eave verge"));
    const plane = scene.levels[0]?.roofs[0]?.planes?.[0] as RoofPlane;
    expect(wordOn(plane, [-500, -500], [2000, -500])).toBe("verge");
    expect(wordOn(plane, [2000, -500], [6500, -500])).toBe("wall");
    expect(boarded(mesh, "verge", [1000, -490])).toBe(true);
    expect(boarded(mesh, "verge", [4000, -490])).toBe(false);
  });

  it("the same word on both parts adds no corner: the plane is the one a wall without the point gives", () => {
    const straight = `plan "Lean-to" {
  units mm
  wall id=w exterior thickness 200 { ${pts(WALL.filter((_, i) => i !== 1))} close }
  roof overhang 400 wall w edges verge verge eave verge pitch 30
}`;
    for (const word of ["verge", "wall"] as const) {
      const split = planesOf(house((p) => p, `${word} ${word} verge eave verge`));
      expect(split).toEqual(planesOf(straight.replace("edges verge", `edges ${word}`)));
      expect(split[0]?.ring).toHaveLength(4);
    }
  });

  it("the outline written as a polygon gives the same corners and words", () => {
    const polygon = `plan "Lean-to" {
  units mm
  wall id=w exterior thickness 200 { ${pts(WALL)} close }
  roof polygon (-500,-500) (2000,-500) (6500,-500) (6500,2500) (-500,2500) edges wall verge verge eave verge pitch 30
}`;
    const [byWall, byPoints] = [planesOf(house((p) => p, "wall verge verge eave verge")), planesOf(polygon)];
    expect(byWall.map((p) => [p.ring, p.edges])).toEqual(byPoints.map((p) => [p.ring, p.edges]));
  });

  it("on an upper storey too", () => {
    const upper = house(
      (p) => p,
      "wall verge verge eave verge",
      (body) => `level 1 "G" height 2700 { wall id=g exterior thickness 200 { ${pts(WALL)} close } }
  level 2 "U" height 2700 { ${body} }`,
    );
    const plane = planesOf(upper, 1)[0] as RoofPlane;
    expect(wordOn(plane, [-500, -500], [2000, -500])).toBe("wall");
    expect(wordOn(plane, [2000, -500], [6500, -500])).toBe("verge");
  });

  it("carried onto the storey above, the roof is still built with the cut", () => {
    // The high side of one slope, part `wall` and part `verge`; the attic above reads the same roof.
    const { scene, mesh } = built(`plan "Carried" {
  units mm
  level 1 "G" height 2570 {
    wall id=s exterior thickness 400 { (0,0) (9000,0) (9000,7000) (4000,7000) (0,7000) close }
    roof overhang 400 wall s edges eave verge wall verge verge pitch 37 eaves 1250 ceiling 1340
  }
  level 2 "A" height 2400 {
    room id=attic at (0,0) size 9000x7000 uses bedroom
  }
}`);
    expect(scene.levels[1]?.carried).toHaveLength(1);
    const plane = scene.levels[0]?.roofs[0]?.planes?.[0] as RoofPlane;
    // Outline 600 outside the centreline: the high side runs from x = 9600 back to −600, and changes at x = 4000.
    expect(wordOn(plane, [9600, 7600], [4000, 7600])).toBe("wall");
    expect(wordOn(plane, [4000, 7600], [-600, 7600])).toBe("verge");
    expect(boarded(mesh, "verge", [7000, 7590])).toBe(false);
    expect(boarded(mesh, "verge", [2000, 7590])).toBe(true);
  });
});

describe("more word changes on one wall, and a slanted wall (RM9.322, review)", () => {
  const house = (ring: string, words: string): string => `plan "Lean-to" {
  units mm
  wall id=w exterior thickness 200 { ${ring} close }
  roof overhang 400 wall w edges ${words} pitch 30
}`;
  /** The words of the plane's edges that lie between consecutive `stops` (µm), in the order of `stops`. */
  const wordsAlong = (plane: RoofPlane, stops: readonly Pt[]): Array<string | undefined> =>
    stops.slice(1).map((b, k) => {
      const a = stops[k] as Pt;
      const near = (p: Pt, q: Pt): boolean => Math.abs(p[0] - q[0]) <= 1 && Math.abs(p[1] - q[1]) <= 1;
      const i = plane.ring.findIndex((p, j) => {
        const q = plane.ring[(j + 1) % plane.ring.length] as Pt;
        return (near(p, a) && near(q, b)) || (near(p, b) && near(q, a));
      });
      return i < 0 ? undefined : plane.edges[i];
    });

  it("three changes along one wall: four parts, each with its word and its board", () => {
    // The back wall in four parts: 0..1000 against the house, 1000..2500 free, 2500..4000 against it, 4000..6000 free.
    const { scene, mesh } = built(
      house("(0,0) (1000,0) (2500,0) (4000,0) (6000,0) (6000,2000) (0,2000)", "wall verge wall verge verge eave verge"),
    );
    const plane = scene.levels[0]?.roofs[0]?.planes?.[0] as RoofPlane;
    expect(plane.ring).toHaveLength(7);
    const stops: Pt[] = [-500, 1000, 2500, 4000, 6500].map((x) => [x * MM, -500 * MM]);
    expect(wordsAlong(plane, stops)).toEqual(["wall", "verge", "wall", "verge"]);
    expect([500, 1750, 3250, 5000].map((x) => boarded(mesh, "verge", [x, -490]))).toEqual([false, true, false, true]);
  });

  it("a change on a slanted wall: the corner is the wall's point moved out square to it", () => {
    // The wall from (0,0) to (6000,3000) is written in two parts at (2000,1000). Its outward normal is (1,−2)/√5,
    // and the outline is 500 out along it: the corner of the change is at (2000,1000) + 500 · (1,−2)/√5.
    const { scene, mesh } = built(
      house("(0,0) (2000,1000) (6000,3000) (5000,5000) (-1000,2000)", "wall verge verge eave verge"),
    );
    const plane = scene.levels[0]?.roofs[0]?.planes?.[0] as RoofPlane;
    expect(plane.ring).toHaveLength(5);
    const out = (x: number, y: number): Pt => [
      Math.round((x + 500 / Math.sqrt(5)) * MM),
      Math.round((y - 1000 / Math.sqrt(5)) * MM),
    ];
    const change = out(2000, 1000);
    const k = plane.ring.findIndex((p) => Math.abs(p[0] - change[0]) <= 1 && Math.abs(p[1] - change[1]) <= 1);
    expect(k).toBeGreaterThanOrEqual(0);
    // Its neighbours along the wall's line are the outline's two corners there: one part `wall`, one `verge`.
    const n = plane.ring.length;
    const [before, after] = [plane.ring[(k + n - 1) % n] as Pt, plane.ring[(k + 1) % n] as Pt];
    const onLine = (p: Pt): boolean => Math.abs((p[0] - change[0]) * 1 - (p[1] - change[1]) * 2) <= 4;
    expect(onLine(before) && onLine(after)).toBe(true);
    const lower = before[0] < after[0] ? before : after;
    const upper = before[0] < after[0] ? after : before;
    expect(wordsAlong(plane, [lower, change, upper])).toEqual(["wall", "verge"]);
    // The high side is level: the new corner is as high as the two ends.
    expect(plane.z[k]).toBe(plane.z[(k + 1) % n]);
    expect(plane.z[k]).toBe(plane.z[(k + n - 1) % n]);
    // 10 mm in from the outline (490 out from the wall's line), a quarter and three quarters of the way along.
    const inFrom = (x: number, y: number): P => [x + 490 / Math.sqrt(5), y - 980 / Math.sqrt(5)];
    expect(boarded(mesh, "verge", inFrom(1000, 500))).toBe(false);
    expect(boarded(mesh, "verge", inFrom(4000, 2000))).toBe(true);
  });
});

describe("an attic over a four-slope roof: what the ledger says (RM9.322, review)", () => {
  const plan = (upper: string, form = "edges eave eave eave eave"): string => `plan "Attic" {
  units mm
  level 1 "G" height 2600 {
    wall id=s exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    roof overhang 500 wall s ${form} pitch 40 eaves 1720
  }
  level 2 "A" height 2400 {
    ${upper}
  }
}`;
  const RING = "wall id=u exterior thickness 300 { (3000,2500) (6000,2500) (6000,4500) (3000,4500) close }";
  const rows = (m: Mesh3D) => m.assumptions.filter((a) => a.rule.startsWith("roof-over-storey-above"));

  it("with walls on the attic that the roof rises past: one row, not read", () => {
    const { scene, mesh } = built(plan(RING));
    expect(scene.levels[1]?.carried ?? []).toEqual([]);
    expect(rows(mesh)).toEqual([
      {
        kind: "roof",
        id: "roof_1",
        field: "over(L2)",
        value: "not cut to these planes",
        provenance: "default",
        rule: "roof-over-storey-above-not-read",
      },
    ]);
  });

  it("with a room and no walls on the attic: no row", () => {
    const { scene, mesh } = built(plan("room id=attic at (0,0) size 9000x7000 uses bedroom"));
    expect(scene.levels[1]?.carried ?? []).toEqual([]);
    expect(rows(mesh)).toEqual([]);
  });

  it("the same walls under a gable are read, and say so", () => {
    const { scene, mesh } = built(plan(RING, "ridge x"));
    expect(scene.levels[1]?.carried).toHaveLength(1);
    expect(rows(mesh).map((a) => a.rule)).toEqual(["roof-over-storey-above"]);
  });
});

describe("a point in the middle of a straight wall, where the word stays (RM9.322)", () => {
  const BOX = "(0,0) (6000,0) (6000,4000) (0,4000)";
  const house = (ring: string, roof: string): string => `plan "Point" {
  units mm
  wall id=w exterior thickness 200 { ${ring} close }
  roof overhang 400 wall w ${roof}
}`;
  // A point on the high side (y = 0), one on a verge (x = 6000) and one on the other verge (x = 0).
  const CASES: ReadonlyArray<readonly [string, string, string, string]> = [
    [
      "a mono-pitch's `high` side and both verges",
      "(0,0) (2000,0) (6000,0) (6000,1000) (6000,4000) (0,4000) (0,2500)",
      "rise up pitch 20 eaves 2500",
      "rise up pitch 20 eaves 2500",
    ],
    [
      "`edges` with one eave: the points on `verge` edges",
      "(0,0) (2000,0) (6000,0) (6000,1000) (6000,4000) (0,4000) (0,2500)",
      "edges verge verge eave verge pitch 20 eaves 2500",
      "edges verge verge verge verge eave verge verge pitch 20 eaves 2500",
    ],
    [
      "four slopes: the points on eaves",
      "(0,0) (2000,0) (6000,0) (6000,1000) (6000,4000) (0,4000) (0,2500)",
      "edges eave eave eave eave pitch 30 eaves 2500",
      "edges eave eave eave eave eave eave eave pitch 30 eaves 2500",
    ],
  ];
  const roofNodes = (m: Mesh3D) => m.nodes.filter((n) => n.kind === "roof").map((n) => [n.key, n.shells]);

  for (const [name, ring, plain, pointed] of CASES) {
    it(`${name}: the planes and the built roof are those of the wall without the points`, () => {
      const [a, b] = [built(house(BOX, plain)), built(house(ring, pointed))];
      const planes = b.scene.levels[0]?.roofs[0]?.planes ?? [];
      expect(planes.length).toBeGreaterThan(0);
      expect(planes).toEqual(a.scene.levels[0]?.roofs[0]?.planes);
      expect(roofNodes(b.mesh)).toEqual(roofNodes(a.mesh));
    });

    it(`${name}: the roof plan with the points is the one without`, () => {
      const [a, b] = [drawRoofPlan(house(BOX, plain)), drawRoofPlan(house(ring, pointed))];
      if (!a.ok || !b.ok) throw new Error("no roof plan");
      expect(b.svg).toBe(a.svg);
      // Everything worked out for the drawing but the count of the work itself, which the wall's points are part of.
      const worked = (source: string) => {
        const rp = roofPlan(built(source).scene);
        if ("invalidJoin" in rp || "tooLarge" in rp) throw new Error("no roof plan");
        const { looks, ...rest } = rp;
        expect(looks).toBeGreaterThan(0);
        return rest;
      };
      expect(worked(house(ring, pointed))).toEqual(worked(house(BOX, plain)));
    }, 30_000);
  }
});

describe("a chimney on the hip of a wall-derived four-slope roof (RM9.322)", () => {
  // Wall centreline 600..7400 × 600..5400, 200 thick, 500 of overhang: the outline is 0..8000 × 0..6000 and the
  // eaves height stands at the outer wall face, 500 in from it.
  const plan = (flue: string): string => `plan "Flue" { units mm height 2700
  wall id=house exterior thickness 200 { (600,600) (7400,600) (7400,5400) (600,5400) close }
  ${flue}
  roof overhang 500 wall house edges eave eave eave eave pitch 30 eaves 2400
}`;
  // A 600 × 500 flue (centrelines), 120 thick, centred on the hip that runs up from the corner (0,0) along x = y.
  const flue = `wall id=ch partition thickness 120 height 5000 { (1200,1250) (1800,1250) (1800,1750) (1200,1750) close }`;
  const heightAt45 = (fromEdge: number): number => 2400 + (fromEdge - 500) * tan(30);

  it("takes its whole outside section out of both slopes and leaves the rest of each", () => {
    const [whole, cut] = [built(plan("")), built(plan(flue))];
    const [before, after] = [measureRoof(whole.mesh), measureRoof(cut.mesh)];
    expect(before.area).toBeCloseTo(8000 * 6000, 3);
    expect(before.area - after.area).toBeCloseTo((600 + 120) * (500 + 120), 3);
    // Inside the flue on either side of the hip: nothing. Just outside its west face (x = 1140): the west slope.
    expect(after.hit(1400, 1600)).toBeUndefined();
    expect(after.hit(1600, 1400)).toBeUndefined();
    expect(after.hit(1139, 1500)).toBeCloseTo(heightAt45(1139), 2);
    // Just outside its north face (y = 1190): the north slope.
    expect(after.hit(1500, 1189)).toBeCloseTo(heightAt45(1189), 2);
    const rules = cut.mesh.assumptions.filter((a) => a.rule.includes("chimney")).map((a) => a.rule);
    expect(rules).toEqual(["roof-opened-for-chimney"]);
  });
});

describe("a roof window in each of four slopes (RM9.322)", () => {
  const plan = (windows: string): string => `plan "Four lights" {
  units mm
  wall id=shell exterior thickness 200 { (500,500) (11500,500) (11500,7500) (500,7500) close }
  roof polygon (0,0) (12000,0) (12000,8000) (0,8000) edges eave eave eave eave pitch 60 eaves 2500
  ${windows}
}`;
  // One over each eave, 1500 mm in from it: 1000 wide along the eave, 1600 up a 60° slope, which is 800 in plan.
  const AT: ReadonlyArray<readonly [string, number, number, P]> = [
    ["n", 6000, 1500, [1000, 800]],
    ["e", 10500, 4000, [800, 1000]],
    ["s", 6000, 6500, [1000, 800]],
    ["w", 1500, 4000, [800, 1000]],
  ];
  const windows = AT.map(([id, x, y]) => `roof_window id=${id} at (${x},${y}) width 1000 length 1600 roof roof_1`);

  it("each opens its own slope, at that slope's height, and nothing else changes", () => {
    const { scene, mesh } = built(plan(windows.join("\n  ")));
    const lights = scene.levels[0]?.roofWindows ?? [];
    expect(lights.map((w) => w.id)).toEqual(["n", "e", "s", "w"]);
    expect(new Set(lights.map((w) => w.plane)).size).toBe(4);
    const planes = scene.levels[0]?.roofs[0]?.planes ?? [];
    let holes = 0;
    for (const [id, x, y, [w, l]] of AT) {
      const light = lights.find((v) => v.id === id);
      const corners = (light?.footprint ?? []) as Pt[];
      // The footprint is the plan rectangle about the written centre.
      expect(corners.map((c) => c[0] / MM).sort((a, b) => a - b)).toEqual([x - w / 2, x - w / 2, x + w / 2, x + w / 2]);
      expect(corners.map((c) => c[1] / MM).sort((a, b) => a - b)).toEqual([y - l / 2, y - l / 2, y + l / 2, y + l / 2]);
      holes += Math.abs(area(corners)) / 1e6;
      // Its plane is the one that rises from the nearest eave: 2500 at the outline, tan 60° per mm in from it.
      const plane = planes[light?.plane ?? -1] as RoofPlane;
      const slab = mesh.nodes.find((n) => n.key === `L1/roof:roof_1:plane-${light?.plane}`);
      for (const c of corners) {
        const fromEdge = Math.min(c[0] / MM, c[1] / MM, 12000 - c[0] / MM, 8000 - c[1] / MM);
        const tops = (slab?.shells ?? []).flatMap((s) =>
          s.positions.flatMap((v, i) =>
            i % 3 === 0 && v === c[0] && s.positions[i + 2] === c[1] ? [s.positions[i + 1] as number] : [],
          ),
        );
        expect(Math.max(...tops) / MM, `${id} corner`).toBeCloseTo(2500 + fromEdge * tan(60), 2);
      }
      expect(plane.edges.filter((e) => e === "eave")).toHaveLength(1);
    }
    expect(holes).toBeCloseTo(4 * 1000 * 800, 3);
    const roofOnly = (m: Mesh3D): Mesh3D => ({ ...m, nodes: m.nodes.filter((n) => n.extras.element === undefined) });
    const without = built(plan(""));
    expect(measureRoof(roofOnly(without.mesh)).area - measureRoof(roofOnly(mesh)).area).toBeCloseTo(holes, 1);
    const rest = (m: Mesh3D) => m.nodes.filter((n) => n.kind !== "roof");
    expect(rest(mesh)).toEqual(rest(without.mesh));
  });

  it("taking one window away leaves the other three slopes as they were", () => {
    const all = built(plan(windows.join("\n  "))).mesh;
    const three = built(plan(windows.slice(1).join("\n  "))).mesh;
    const slabOf = (m: Mesh3D, k: number) => m.nodes.find((n) => n.key === `L1/roof:roof_1:plane-${k}`)?.shells;
    for (const k of [1, 2, 3]) expect(slabOf(three, k)).toEqual(slabOf(all, k));
    expect(slabOf(three, 0)).not.toEqual(slabOf(all, 0));
  });
});
