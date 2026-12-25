/**
 * Two gaps in a turning stair's balustrade (card RM9.559). On a `winders` landing the level handrail steps up with the
 * treads: at each step a post joins the lower rail to the higher. On a dog-leg the upper flight carries a balustrade
 * along the treads past which the flight beside it is three risers or more lower. No other stair changes.
 */
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import {
  adaptPlan,
  buildMesh,
  type Mesh3D,
  type Scene3D,
  STAIR_DETAIL,
  stairDetail,
  stairRisers,
} from "../src/index.js";
import type { Shell } from "../src/mesh/types.js";
import { checkShells } from "../src/node.js";
import { WORLD } from "./corpus.js";

const MM = 1000;
const FINISH = 5 * MM;
type Box = [x0: number, y0: number, z0: number, x1: number, y1: number, z1: number];

const plan = (body: string, height = 2800): string => `plan "S" { units mm
  level 0 height ${height} {
    room id=a at (0,0) size 9000x7000 uses living
    walls from rooms exterior 300 partition 100
    ${body}
  }
  level 1 height 2800 {
    room id=a at (0,0) size 9000x7000 uses living
    walls from rooms exterior 300 partition 100
    void at (2000,1400) size 1000x4000
    void at (5000,1500) size 2000x3500
  }
}`;
const sceneOf = (src: string): Scene3D => {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r.scene;
};
const built = (src: string): Mesh3D => {
  const mesh = buildMesh(sceneOf(src));
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
};
const boxOf = (s: Shell): Box => {
  const at = (k: number) => s.positions.filter((_, i) => i % 3 === k);
  const [x, y, z] = [at(0), at(1), at(2)];
  return [Math.min(...x), Math.min(...y), Math.min(...z), Math.max(...x), Math.max(...y), Math.max(...z)];
};
const partOf = (m: Mesh3D, part: string | undefined): Shell[] =>
  m.nodes.filter((n) => n.kind === "stair" && n.part === part).flatMap((n) => n.shells);
const rails = (m: Mesh3D): Shell[] => partOf(m, "rail");
/** An upright box: eight corners on two levels. */
const flat = (s: Shell): boolean => new Set(s.positions.filter((_, i) => i % 3 === 1)).size === 2;
const W = STAIR_DETAIL.rail * MM;
/** The level rails: 50 mm deep, 50 mm across. */
const level = (m: Mesh3D): Box[] =>
  rails(m)
    .filter(flat)
    .map(boxOf)
    .filter((b) => b[4] - b[1] === W);
/** The posts of a step: 50 × 50 in plan, as the rail, and one rail and one riser tall. */
const posts = (m: Mesh3D): Box[] =>
  rails(m)
    .filter(flat)
    .map(boxOf)
    .filter((b) => [b[3] - b[0], b[5] - b[2]].every((w) => Math.abs(w - W) <= 1) && b[4] - b[1] > W);
const at = (b: Box, k: number): number => b[k] as number;
const touch = (a: Box, b: Box): boolean =>
  ([0, 1, 2] as const).every((k) => a[k] <= at(b, k + 3) + 1 && at(a, k + 3) >= b[k] - 1);
const overlap = (a: Box, b: Box): number =>
  Math.min(...[0, 1, 2].map((k) => Math.min(at(a, k + 3), at(b, k + 3)) - Math.max(at(a, k), at(b, k))));
const row = (m: Mesh3D, rule: string) =>
  m.assumptions.filter((a) => a.rule === rule).map((a) => [a.field, a.value] as const);

describe("a winder landing's handrail", () => {
  const winders = (n: number): string =>
    plan(`stair id=s dir up width 1000 {
      flight at (2000,2400) size 1000x3000
      landing at (2000,1400) size 1000x1000 winders ${n} turn left
    }`);

  it.each([2, 3, 4, 5, 6, 7, 8])("winders %i: every step of the rail has a post, and nothing hangs apart", (n) => {
    const m = built(winders(n));
    // One a riser between two treads: every tread meets an open edge here.
    expect(posts(m)).toHaveLength(n - 1);
    const stair = sceneOf(winders(n)).levels[0]?.stairs[0];
    const R = stairRisers(stair?.flights ?? [], stair?.landings);
    const all = [...level(m), ...posts(m)];
    for (const p of posts(m)) {
      // From the lower rail's underside to the higher one's top: one riser and the rail's own depth.
      expect(Math.abs(p[4] - p[1] - W - (2800 * MM) / R)).toBeLessThanOrEqual(1);
      const next = level(m).filter((b) => touch(b, p));
      expect(new Set(next.map((b) => b[4])).size, "a lower and a higher rail").toBe(2);
      expect(Math.min(...next.map((b) => b[1]))).toBe(p[1]);
      expect(Math.max(...next.map((b) => b[4]))).toBe(p[4]);
    }
    // The rails and posts are one connected run, and no two of them share room.
    const seen = new Set([0]);
    for (const i of seen) for (const [j, b] of all.entries()) if (touch(all[i] as Box, b)) seen.add(j);
    expect(seen.size).toBe(all.length);
    all.forEach((a, i) => {
      for (const b of all.slice(i + 1)) expect(overlap(a, b)).toBeLessThanOrEqual(0);
    });
  });

  it("a wall beside one tread leaves no post at its step", () => {
    // Along the turn's top edge as far as the first tread goes.
    const m = built(
      winders(4).replace("stair id=s", "wall id=w partition thickness 100 { (1950,1300) (2400,1300) }\n    stair id=s"),
    );
    expect(posts(m)).toHaveLength(2);
    for (const p of posts(m))
      expect(
        new Set(
          level(m)
            .filter((b) => touch(b, p))
            .map((b) => b[4]),
        ).size,
      ).toBe(2);
  });
});

const dogleg = (len1 = 2500, len2 = 2500, clause = ""): string => `stair id=s dir up width 1000 ${clause} {
      flight at (5000,2500) size 1000x${len1}
      landing at (5000,1500) size 2000x1000
      flight at (6000,2500) size 1000x${len2}
    }`;

describe("a dog-leg's upper flight", () => {
  const m = built(plan(dogleg()));
  const OVER = "stair-balustrade-over-flight";
  /** The rail solids on the upper flight's inner stringer: the newel its rail begins on stands 1 mm inside the band. */
  const inner = (x: Mesh3D): Box[] =>
    rails(x)
      .map(boxOf)
      .filter((b) => b[0] >= 5_990 * MM && b[3] <= 6_061 * MM && b[5] > 2_500 * MM + W);

  it("carries a balustrade from the first tread three risers over the flight beside it, to its head", () => {
    // Nine treads each. At the second tread up the lower flight is four risers down; at the first, two.
    const [f1, f2] = sceneOf(plan(dogleg())).levels[0]?.stairs[0]?.flights ?? [];
    expect([f1?.treads, f2?.treads]).toEqual([9, 9]);
    const [[field, value]] = row(m, OVER) as [readonly [string, unknown]];
    expect(field).toBe("balustrade_over_flight_mm(flight 2, left)");
    expect(value).toEqual([[277.778, 2500]]);
    expect(row(m, "stair-balustrade-side")).toContainEqual(["side(flight 2, left)", "flight"]);
    // A handrail, a baluster a tread (8), and a newel where it begins and at the head.
    expect(inner(m)).toHaveLength(1 + 8 + 2);
    const rail = inner(m).find((b) => b[5] - b[2] > 1_000 * MM) as Box;
    // 900 mm over the nosing line, which reaches the floor above at the head; the newel stands 1 mm inside the void.
    const top = FINISH + (2800 + 900) * MM;
    expect(rail[4]).toBeLessThanOrEqual(top);
    expect(rail[4]).toBeGreaterThan(top - 25 * MM);
  });

  it("nothing of one flight stands in the other", () => {
    const [low, high] = [partOf(m, "stringer").slice(0, 2), partOf(m, "stringer").slice(2)].map((s) => s.map(boxOf));
    // The flights meet at x 6000 in plan; the head newel stands 5 mm over that line, high over the lower flight.
    expect(inner(m)).toHaveLength(1 + 8 + 2);
    for (const b of inner(m)) {
      if (b[0] < 6_000 * MM) expect(b[1]).toBeGreaterThan(Math.max(...(low as Box[]).map((s) => s[4])));
      for (const s of low as Box[]) expect(overlap(b, s)).toBeLessThanOrEqual(0);
    }
    expect((high as Box[]).every((s) => s[0] >= 6_000 * MM)).toBe(true);
    for (const b of rails(m).map(boxOf))
      if (b[3] <= 6_000 * MM && b[0] >= 5_000 * MM)
        for (const s of high as Box[]) expect(overlap(b, s)).toBeLessThanOrEqual(0);
  });

  it.each([
    [2500, 2499, [[277.667, 2499]]],
    [2499, 2500, [[277.778, 2500]]],
    [2500, 1700, [[283.333, 1700]]],
    // The lower flight ends at 1700, inside a tread: its own stretch stops there, the rail goes on.
    [1700, 2500, [[277.778, 1666.667]]],
  ])("flights of %i and %i mm: one rail to the head", (a, b, value) => {
    const x = built(plan(dogleg(a, b)));
    expect(row(x, OVER).map(([, v]) => v)).toEqual([value]);
    const sloped = rails(x).filter((s) => !flat(s) && boxOf(s)[0] >= 5_990 * MM && boxOf(s)[3] <= 6_060 * MM);
    expect(sloped).toHaveLength(1);
  });

  it("a wall between the flights closes its stretch", () => {
    const wall = "wall id=sp interior thickness 100 { (6000,2450) (6000,4050) }";
    const x = built(plan(`${wall}\n${dogleg()}`));
    expect(row(x, OVER).map(([, v]) => v)).toEqual([[[1666.667, 2500]]]);
  });

  it("the newel its rail ends on part of the way up stands clear of the wall that ends it (cards RM8.6c, RM9.559)", () => {
    // Flight 1 ends beside the middle of flight 2, and from y 4350 on a wall whose face is on the line between them.
    const wall = "wall id=p interior thickness 200 { (5900,4350) (5900,5200) }";
    const x = built(plan(`${wall}\n${dogleg(1700, 2500)}`));
    const newels = rails(x)
      .filter(flat)
      .map(boxOf)
      .filter((b) => b[3] - b[0] === 60 * MM && b[5] - b[2] === 60 * MM && b[0] >= 5_900 * MM && b[3] <= 6_200 * MM);
    expect(newels.map((b) => b[0])).toEqual([6_001 * MM, 6_001 * MM]);
    // Each stands on a tread of flight 2, nine risers over the landing's ten.
    const treads = partOf(x, undefined).map(boxOf);
    for (const b of newels) expect(treads.some((t) => t[4] === b[1])).toBe(true);
  });

  it("a doorway in that wall is open: the side is railed along it, and the ledger names the opening", () => {
    // The wall closes every tread but the ones beside the 900 mm opening.
    const wall = "wall id=sp interior thickness 100 { (6000,2500) (6000,5000) }";
    const x = built(plan(`${wall}\nopening id=gap at (6000,4000) width 900 wall sp\n${dogleg()}`));
    expect(row(x, OVER).map(([, v]) => v)).toEqual([[[1111.111, 1944.444]]]);
    const closed = built(
      plan(`${wall}\nwindow id=gap at (6000,3200) width 900 wall sp sill 2200 head 2600\n${dogleg()}`),
    );
    expect(row(closed, OVER)).toEqual([]);
    expect(row(closed, "stair-side-beside-opening")).toContainEqual([
      "beside(gap, flight 2, left)",
      expect.objectContaining({ read_as: "wall" }),
    ]);
  });

  it("a side left bare by the clause is the author's word, also where a wall closes the rest of it", () => {
    // Flight 2 is 800 mm longer than flight 1, and a wall stands beside those 800 mm alone.
    const wall = "wall id=sp interior thickness 100 { (5950,4200) (5950,5000) }";
    const side = (clause: string) => {
      const x = built(plan(`${wall}\n${dogleg(1700, 2500, clause)}`));
      return [...row(x, "stair-balustrade-side"), ...row(x, "stair-rail-omitted-by-plan")].filter(
        ([f]) => f === "side(flight 2, left)",
      );
    };
    expect(side("")).toEqual([["side(flight 2, left)", "wall"]]);
    expect(side("rail right")).toEqual([["side(flight 2, left)", "omitted"]]);
  });

  it("is paid for before it is read: refused, the side is as closed, and the rest of the stair stands", () => {
    const stair = sceneOf(plan(dogleg())).levels[0]?.stairs[0];
    if (!stair) throw new Error("no stair");
    const asked: number[] = [];
    const make = (yes: boolean) =>
      stairDetail(
        stair,
        FINISH,
        2800 * MM,
        () => false,
        [],
        (n) => {
          asked.push(n);
          return yes;
        },
      );
    const [paid, refused] = [make(true), make(false)];
    // Each flight's nine treads, against the one flight beside it.
    expect(asked).toEqual([9, 9, 9, 9]);
    expect(paid?.sides.filter((s) => s.overFlight).map((s) => `${s.of}, ${s.side}`)).toEqual(["flight 2, left"]);
    expect(refused?.sides.some((s) => s.overFlight)).toBe(false);
    expect((paid?.rails.length ?? 0) - (refused?.rails.length ?? 0)).toBe(1 + 8 + 2);
  });

  it("follows the plan's `rail` clause", () => {
    const none = built(plan(dogleg(2500, 2500, "rail none")));
    expect(rails(none)).toEqual([]);
    expect(row(none, OVER)).toEqual([]);
    expect(row(none, "stair-rail-omitted-by-plan")).toContainEqual(["side(flight 2, left)", "omitted"]);
    // Nothing is assumed of a balustrade that is not there.
    expect(row(none, "stair-balustrade-default")).toEqual([]);
    expect(inner(built(plan(dogleg(2500, 2500, "rail left"))))).toEqual(inner(m));
    expect(inner(built(plan(dogleg(2500, 2500, "rail right"))))).toEqual([]);
  });

  it("each upper flight of three side by side, and no flight for the higher one beside it", () => {
    const x = built(
      plan(
        `stair id=s dir up width 1000 {
          flight at (5000,2500) size 1000x2500 landing at (5000,1500) size 2000x1000
          flight at (6000,2500) size 1000x2500 landing at (6000,5000) size 2000x1000
          flight at (7000,2500) size 1000x2500
        }`,
        4500,
      ),
    );
    expect(row(x, OVER).map(([f]) => f)).toEqual([
      "balustrade_over_flight_mm(flight 2, left)",
      "balustrade_over_flight_mm(flight 3, left)",
    ]);
    // Flight 3's head newel stands over the corner of the first landing, some 2 m higher: that landing's rail still
    // reaches the corner (y 2500), where nothing of its own height stands.
    const right = level(x).filter((b) => b[0] === 6_950 * MM && b[2] < 2_500 * MM);
    expect(right.map((b) => [b[2], b[5]])).toEqual([[1_550 * MM, 2_500 * MM]]);
  });
});

describe("a dog-leg whose flights run across the page", () => {
  it("is the same stair turned: its upper flight's inner side is `top`", () => {
    const along = `stair id=s dir up width 1000 {
      flight at (2500,3000) size 2500x1000
      landing at (1500,3000) size 1000x2000
      flight at (2500,4000) size 2500x1000
    }`;
    const x = built(plan(along).replace(/void .*\n/g, ""));
    expect(row(x, "stair-balustrade-over-flight")).toEqual([
      ["balustrade_over_flight_mm(flight 2, top)", [[277.778, 2500]]],
    ]);
    // The handrail of 8 treads, its balusters and the head's newel, on the line between the flights (y 4000). The storey
    // above has no opening here, and the newel the rail begins on would stand in its slab.
    const inside = rails(x)
      .map(boxOf)
      .filter((b) => b[2] >= 3_990 * MM && b[5] <= 4_061 * MM && b[0] > 2_500 * MM);
    expect(inside).toHaveLength(1 + 8 + 1);
  });

  it("`rotate 90` turns the railing with the stair, solid for solid", () => {
    const kit = (place: string): string => `plan "m" { units mm height 2800
      wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
      component k() { ${dogleg()} }
      place k() as a ${place} }`;
    const [a, b] = ["at (0,0)", "at (9000,0) rotate 90"].map((p) => built(kit(p)));
    expect(row(b as Mesh3D, "stair-balustrade-over-flight").map(([f]) => f)).toEqual([
      "balustrade_over_flight_mm(flight 2, top)",
    ]);
    // The flights' handrails and newels by their sizes and heights. A landing's level rails are cut at its corners by
    // the order of the page's sides, so those are left out.
    const flights = (m: Mesh3D): string[] =>
      rails(m)
        .filter((q) => !flat(q) || boxOf(q)[3] - boxOf(q)[0] === 60 * MM)
        .map(boxOf)
        .map((q) => [...[q[3] - q[0], q[5] - q[2]].sort((u, v) => u - v), q[1], q[4]].join())
        .sort();
    // Two outer handrails and the inner one; a newel at each end of each.
    expect(flights(a as Mesh3D).filter((q) => q.startsWith("50000,"))).toHaveLength(3);
    expect(flights(a as Mesh3D).filter((q) => q.startsWith("60000,60000,"))).toHaveLength(6);
    expect(flights(b as Mesh3D)).toEqual(flights(a as Mesh3D));
  });
});

describe("mirrored plans", () => {
  const kit = (stair: string, place: string): string => `plan "m" { units mm height 2800
    wall id=shell exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }
    component k() { ${stair} }
    place k() as a ${place} }`;
  const WINDERS = (n: number): string => `stair id=s dir up width 1000 {
      flight at (2000,2400) size 1000x3000 landing at (2000,1400) size 1000x1000 winders ${n}
      flight at (3000,1400) size 1500x1000 }`;
  /** Every solid as its box, x turned back over. */
  const boxes = (m: Mesh3D, flip: boolean): Box[] =>
    rails(m).map((s) => {
      const [x0, y0, z0, x1, y1, z1] = boxOf(s);
      return flip ? [9_000 * MM - x1, y0, z0, 9_000 * MM - x0, y1, z1] : [x0, y0, z0, x1, y1, z1];
    });
  /** Within the micrometre a baluster's middle is rounded by, the other way round in the mirror. */
  const same = (a: Box, b: Box): boolean => a.every((v, k) => Math.abs(v - at(b, k)) <= 1);

  it.each([
    ["a winder landing whose rail steps at the corner", WINDERS(4)],
    ["a winder landing whose rail steps along its edges alone", WINDERS(5)],
    ["a dog-leg", dogleg()],
  ])("%s: left and right build each other's mirror image", (_, stair) => {
    const a = built(kit(stair, "at (0,0)"));
    const b = built(kit(stair, "at (9000,0) mirror x"));
    expect(boxes(a, false).length).toBeGreaterThan(20);
    const [mine, its] = [boxes(a, false), boxes(b, true)];
    expect(its).toHaveLength(mine.length);
    expect(mine.filter((p) => !its.some((q) => same(p, q)))).toEqual([]);
    expect(its.filter((p) => !mine.some((q) => same(p, q)))).toEqual([]);
  });
});

// The digests were taken on main before this card.
describe("every other stair is byte for byte as it was", () => {
  const DIGESTS: Record<string, string> = {
    straight: "2b6ec71da30b88ee51a7c5f3abc1b5467fda3ff49b2aef110f9744b016711692",
    quarter: "66154431ad1f385243bdb4e7fb4cc5f6a18fcc0d520f18b6fb72660ebb72118e",
    well: "86be82f96d580314c628f63eee04df15c37bf1991d1c1d262bacb5af5b923822",
  };
  const CASES: Record<string, string> = {
    straight: "stair id=s at (5000,1500) size 1000x3500 dir up",
    quarter: `stair id=s dir up width 1000 { flight at (5000,2500) size 1000x2500
      landing at (5000,1500) size 1000x1000 flight at (6000,1500) size 2000x1000 }`,
    well: `stair id=s dir up width 900 { flight at (5000,2500) size 900x2500
      landing at (5000,1500) size 2000x1000 flight at (6100,2500) size 900x2500 }`,
  };
  it.each(Object.keys(CASES))("%s", (name) => {
    expect(sha256(JSON.stringify(built(plan(CASES[name] as string))))).toBe(DIGESTS[name]);
  });
});
