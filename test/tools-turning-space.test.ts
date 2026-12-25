/**
 * The turning-space sample (`tools/turning-space/`, card RM1.7): the largest circle on a room's free floor
 * against assumed diameters, from public facts only. Held here: the boundary cases of both assumed
 * diameters, circles worked out on paper, a second search by brute force, the same answer in every
 * frame and on every storey, a centre on an arc's chord, `unknown` where a fact is missing, the script's
 * own lists against the catalogue and the drawing, and bounds that stay true when the search is cut short.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { CATALOG_CATEGORIES, isUnderlay } from "../src/fixtures-catalog.js";
import { isOverhead } from "../src/fixtures-catalog-facts.js";
import { describe, makeVirtualWorld, resolvePlan, toScene } from "../src/index.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import * as tool from "../tools/turning-space/turning_space.mjs";

type Bounds = { low_mm: number; high_mm: number; at: { x: number; y: number } | null };
type Row = { diameter_mm: number; result: string; because: string[] };
type Room = {
  id: string;
  measured: boolean;
  missing?: string;
  net_area_m2: number;
  free_area_m2: number | null;
  largest_circle: { doors_not_counted: Bounds; clear_of_door_swings: Bounds };
  obstacles: { kind: string; id: string }[];
  above_floor: string[];
  free_area_is_approximate?: boolean;
  open_edge_mm: number;
  assumed: Row[];
};
type Missing = { not_counted: string[]; doors_without_a_swing: string[] };
type Result = { ok: boolean; errors?: unknown[]; storeys: { level: number; rooms: Room[]; missing: Missing }[] };
type Rect = { x: number; y: number; w: number; h: number };
type Pt = { x: number; y: number };

const turningSpace = tool.turningSpace as (s: string, d: number[], o?: object) => Result;
const dir = new URL("../tools/turning-space/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const plan = (body: string): string => `plan "T" {\n units mm\n grid 1\n${body}\n}`;
/** A room of clear size `w` x `h` whose clear corner is (0,0). */
const walled = (w: number, h: number, more = ""): string =>
  plan(` wall exterior id=w thickness 100 { (-50,-50) (${w + 50},-50) (${w + 50},${h + 50}) (-50,${h + 50}) close }
 room id=r at (-50,-50) size ${w + 100} x ${h + 100}\n${more}`);
const first = (source: string, d = [1400], o = {}): Room => {
  const r = turningSpace(source, d, o);
  expect(r.errors ?? []).toEqual([]);
  return r.storeys[0]!.rooms[0]!;
};
const answer = (r: Room): string => [r.assumed[0]!.result, ...r.assumed[0]!.because].join(" ");
/** The bounds hold `d` and are no further apart than the script says. */
const holds = (b: Bounds, d: number): void => {
  expect(b.low_mm).toBeLessThanOrEqual(d + 0.05);
  expect(b.high_mm).toBeGreaterThanOrEqual(d - 0.05);
  expect(b.high_mm - b.low_mm).toBeLessThanOrEqual(0.2 + 1e-6);
};

suite("the boundary cases, for two assumed diameters", () => {
  const files = [1400, 1600].map((d) => [d, read(`example/edges-${d}.arch`)] as const);

  it("are one plan with one number changed", () => {
    const [a, b] = files.map(([d, s]) => s.replaceAll(new RegExp(`(?<!edges-)\\b${d}\\b`, "g"), "D"));
    expect(a).toBe(b);
  });

  it("each plan against the other's diameter", () => {
    const at = (d: number, other: number): string[] =>
      turningSpace(read(`example/edges-${d}.arch`), [other]).storeys[0]!.rooms.map(answer);
    // Nothing made for 1400 holds 1600: the table's place is 1312 wide, the open rooms may go on.
    const open = ["unknown floor-goes-on", "unknown floor-goes-on"];
    const no = "does-not-fit";
    expect(at(1400, 1600)).toEqual([no, no, no, no, no, "unknown doorway", ...open]);
    // All made for 1600 holds 1400 but where the door swings.
    const yes = "fits";
    expect(at(1600, 1400)).toEqual([yes, yes, yes, yes, yes, "depends door-swing", yes, yes]);
  });

  it.each(files)("%i: each room answers as worked out on paper", (d, source) => {
    const rooms = new Map(turningSpace(source, [d]).storeys[0]!.rooms.map((r) => [r.id.replace(".floor", ""), r]));
    expect([...rooms].map(([id, r]) => `${id}: ${answer(r)}`)).toEqual([
      "exact: fits",
      "short: does-not-fit",
      "bend_fits: fits",
      "bend_short: does-not-fit",
      "island: does-not-fit",
      "door_in: depends door-swing",
      "open_a: unknown floor-goes-on",
      "open_b: unknown floor-goes-on",
    ]);
    // An L's circle touches the two outer faces and the inner corner: w * 2 sqrt 2 / (1 + sqrt 2).
    const bend = (w: number): number => (w * 2 * Math.SQRT2) / (1 + Math.SQRT2);
    const arm = Math.ceil(d * 0.8535534);
    const circle = (id: string): Bounds => rooms.get(id)!.largest_circle.doors_not_counted;
    holds(circle("exact"), d);
    holds(circle("short"), d - 1);
    holds(circle("bend_fits"), bend(arm));
    holds(circle("bend_short"), bend(arm - 1));
    holds(circle("island"), bend(0.8 * d));
    holds(circle("open_a"), d - 200);
    expect(arm).toBeLessThan(d);
    expect(rooms.get("island")!.free_area_m2! * 1e6).toBeGreaterThan(5 * Math.PI * (d / 2) ** 2);
    expect(rooms.get("open_a")!.open_edge_mm).toBe(3000);
  });
});

suite("the circle", () => {
  it("agrees with a brute search over the centres, and lies clear of everything", () => {
    let seed = 7;
    const rnd = (n: number): number => {
      seed = (seed * 48271) % 2147483647;
      return seed % n;
    };
    for (let k = 0; k < 25; k++) {
      const [w, h] = [2000 + rnd(3000), 2000 + rnd(3000)];
      const pieces: Rect[] = Array.from({ length: 1 + rnd(6) }, () => ({
        x: rnd(w - 400),
        y: rnd(h - 400),
        w: 100 + rnd(300),
        h: 100 + rnd(300),
      }));
      const text = pieces.map((p) => ` furniture box at (${p.x},${p.y}) size ${p.w}x${p.h}`).join("\n");
      const c = first(walled(w, h, text)).largest_circle.doors_not_counted;
      const room = (p: Pt): number =>
        pieces.reduce(
          (d, q) =>
            Math.min(d, Math.hypot(Math.max(q.x - p.x, 0, p.x - q.x - q.w), Math.max(q.y - p.y, 0, p.y - q.y - q.h))),
          Math.min(p.x, p.y, w - p.x, h - p.y),
        );
      let best = 0;
      for (let x = 0; x <= w; x += 20) for (let y = 0; y <= h; y += 20) best = Math.max(best, 2 * room({ x, y }));
      expect(c.high_mm).toBeGreaterThanOrEqual(best);
      // No centre is further than 10 * sqrt 2 mm from the grid.
      expect(c.low_mm).toBeLessThanOrEqual(best + 2 * 10 * Math.SQRT2 + 0.1);
      expect(2 * room(c.at!)).toBeGreaterThanOrEqual(c.low_mm - 0.3);
      expect(c.high_mm - c.low_mm).toBeLessThanOrEqual(0.2 + 1e-6);
    }
  });

  it("curves: a round room, a corner standing on its centre, and a bent corridor", () => {
    const round = " room id=r circle at (3000,3000) radius 1500";
    holds(first(plan(round)).largest_circle.doors_not_counted, 3000);
    // Past a corner at the centre the widest circle is the radius across.
    const cut = first(plan(`${round}\n void id=v at (3000,3000) size 2000x2000`));
    holds(cut.largest_circle.doors_not_counted, 1500);
    expect(cut.free_area_m2).toBeCloseTo((Math.PI * 1.5 ** 2 * 3) / 4, 2);
    const bent = " room id=r polygon (0,0) arc (4000,0) radius 2000 cw (3000,0) arc (1000,0) radius 1000 ccw";
    holds(first(plan(bent)).largest_circle.doors_not_counted, 1000);
  });

  it("a centre on an arc's chord, upright, level or slanted, bulging out or in", () => {
    // Plan axes swapped, an upright chord is a level one, and the arc turns the other way.
    for (const swap of [false, true]) {
      const p = (x: number, y: number): string => (swap ? `(${y},${x})` : `(${x},${y})`);
      const piece = (x: number, y: number, w: number, h: number): string =>
        swap ? ` furniture table at (${y},${x}) size ${h}x${w}` : ` furniture table at (${x},${y}) size ${w}x${h}`;
      const [out, into] = swap ? ["ccw", "cw"] : ["cw", "ccw"];
      const bulge = `${p(0, 0)} ${p(4500, 0)} arc ${p(4500, 3000)} radius 1500 ${out} ${p(0, 3000)}`;
      const full = first(plan(` room id=r polygon ${bulge}\n${piece(0, 0, 2250, 3000)}\n${piece(5250, 0, 750, 3000)}`));
      holds(full.largest_circle.doors_not_counted, 3000);
      // A half disc cut out of a square: tangent to it and to two faces, r² - 12000 r + 9e6 = 0.
      const cut = first(
        plan(
          ` room id=r polygon ${p(0, 0)} ${p(3000, 0)} ${p(3000, 3000)} ${p(0, 3000)} arc ${p(0, 0)} radius 1500 ${into}`,
        ),
      );
      holds(cut.largest_circle.doors_not_counted, 2 * (6000 - Math.sqrt(27e6)));
      expect(cut.free_area_m2).toBeCloseTo(9 - (Math.PI * 1.5 ** 2) / 2, 1);
      expect(cut.free_area_is_approximate).toBe(true);
    }
    // A half disc on a chord of 3-4-5, with a triangle on its other side whose corner is on the circle.
    const slant = first(plan(" room id=r polygon (0,0) (2400,1200) (1800,2400) arc (0,0) radius 1500 cw"));
    const mirror = first(plan(" room id=r polygon (0,0) (1200,2400) (2400,1800) arc (0,0) radius 1500 ccw"));
    expect(slant.largest_circle.doors_not_counted.high_mm).toBeCloseTo(
      mirror.largest_circle.doors_not_counted.high_mm,
      0,
    );
    // At least the half disc's own 1500, never the whole disc's 3000.
    expect(slant.largest_circle.doors_not_counted.low_mm).toBeGreaterThan(1500);
    expect(slant.largest_circle.doors_not_counted.high_mm).toBeLessThan(3000);
  });

  it("any frame: a door, a piece and an L turned and mirrored", () => {
    const at = (frame: string): Room =>
      first(
        plan(` component flat() {
  wall partition id=s thickness 100 { (0,0) (4100,0) (4100,1900) (1900,1900) (1900,4100) (0,4100) close }
  room id=r polygon (0,0) (4100,0) (4100,1900) (1900,1900) (1900,4100) (0,4100)
  furniture box at (50,50) size 300x700
  door at (900,4100) width 900 wall partition swing in
 }
 place flat() as f at (0,0) ${frame}`),
      );
    const still = at("");
    expect(still.obstacles.map((o) => o.kind)).toEqual(["furniture"]);
    for (const frame of ["rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"]) {
      const r = at(frame);
      for (const k of ["doors_not_counted", "clear_of_door_swings"] as const) {
        expect(Math.abs(r.largest_circle[k].high_mm - still.largest_circle[k].high_mm), frame).toBeLessThanOrEqual(0.2);
      }
      expect(r.free_area_m2, frame).toBe(still.free_area_m2);
      expect(answer(r), frame).toBe(answer(still));
    }
  });
});

suite("what stands on the floor", () => {
  it("columns, stairs, voids and fences do; each storey has its own", () => {
    const storey = (n: number, x: string): string =>
      ` level ${n} {\n wall exterior thickness 100 { (-50,-50) (3050,-50) (3050,2050) (-50,2050) close }\n room id=r at (-50,-50) size 3100 x 2100\n${x}\n }`;
    const r = turningSpace(
      plan(
        [
          storey(1, "  column id=c at (1400,900) size 200x200"),
          storey(2, "  stair id=s at (0,0) size 1000x2000 dir up"),
          storey(3, "  void id=v at (1600,0) size 1400x2000"),
          storey(4, "  fence id=f { (0,1200) (3000,1200) }"),
          storey(5, ""),
        ].join("\n"),
      ),
      [1500],
    );
    expect(r.errors ?? []).toEqual([]);
    const rooms = r.storeys.map((s) => s.rooms[0]!);
    expect(rooms.map((x) => x.obstacles.map((o) => o.kind).join())).toEqual(["column", "stair", "void", "fence", ""]);
    // 1400 beside the column, more in the corner, where the circle meets its corner:
    // r + r = 1400 across, or (1400 - r)² + (900 - r)² = r².
    const corner = 2300 - Math.sqrt(2300 ** 2 - (1400 ** 2 + 900 ** 2));
    holds(rooms[0]!.largest_circle.doors_not_counted, 2 * corner);
    for (const [i, d] of [2000, 1600, 1200, 2000].entries()) holds(rooms[i + 1]!.largest_circle.doors_not_counted, d);
    expect(rooms.map((x) => x.free_area_m2)).toEqual([5.96, 4, 3.2, 6, 6]);
  });

  it("a rug or a wall cabinet does not, and the caller can say otherwise", () => {
    const all = [...CATALOG_CATEGORIES].filter((c) => isOverhead(c) || isUnderlay(c));
    expect([...(tool.NOT_IN_THE_WAY as string[])].sort()).toEqual(all.sort());
    const source = walled(2000, 2000, " furniture rug id=mat at (500,500) size 1000x1000");
    expect(answer(first(source))).toBe("fits");
    expect(turningSpace(source, [1400]).storeys[0]!.missing.not_counted).toEqual(["mat"]);
    // Counted, a rug is a piece whose outline the script does not know.
    expect(answer(first(source, [1400], { ignore: [] }))).toBe("unknown furniture-measured-as-box");
  });

  it("a piece that hangs above the floor is named, and is a reason only where it matters", () => {
    const kitchen = (w: number): Room => first(walled(w, 3000, " furniture wall_cabinet id=up at (0,0) size 350x3000"));
    expect(kitchen(1500).above_floor).toEqual(["up"]);
    expect(answer(kitchen(1500))).toBe("fits piece-above-floor");
    expect(answer(kitchen(1750))).toBe("fits");
    const door = " door at (700,1750) width 900 wall w swing in";
    const both = walled(1400, 1700, `${door}\n furniture mirror id=m at (0,0) size 50x1700`);
    expect(answer(first(both))).toBe("depends door-swing piece-above-floor");
  });

  it("the categories said to fill their box are drawn so", () => {
    type P = { x: number; y: number };
    type Edge = { t: string; to: P; center: P; r: number; sweep: number };
    type Prim = { t: string; pts?: P[]; loops?: { start: P; edges: Edge[] }[] };
    const outline = (p: Prim): P[] => {
      if (p.t === "polygon") return p.pts!;
      if (p.t !== "path" || p.loops!.length !== 1) return [];
      const [{ start, edges }] = p.loops as [{ start: P; edges: Edge[] }];
      // A corner's arc goes in by its middle: its chords lie inside it, so this never flatters.
      return [
        start,
        ...edges.flatMap((e, i) => {
          if (e.t !== "arc") return [e.to];
          const a = i ? edges[i - 1]!.to : start;
          const m = { x: (a.x + e.to.x) / 2 - e.center.x, y: (a.y + e.to.y) / 2 - e.center.y };
          const k = e.r / Math.hypot(m.x, m.y);
          return [{ x: e.center.x + m.x * k, y: e.center.y + m.y * k }, e.to];
        }),
      ];
    };
    const inside = (q: P, ring: P[]): boolean =>
      ring.reduce((k, a, i) => {
        const b = ring[(i + 1) % ring.length]!;
        const x = a.x + ((q.y - a.y) * (b.x - a.x)) / (b.y - a.y);
        return a.y > q.y !== b.y > q.y && q.x < x ? !k : k;
      }, false);
    const fills = (c: string, w: number, h: number): boolean => {
      const i = Math.max(20, Math.min(w, h) / 20);
      const at = (n: number, side: number): number => i + (n / 10) * (side - 2 * i);
      const rim = Array.from({ length: 11 }, (_, n) => [
        { x: at(n, w), y: i },
        { x: at(n, w), y: h - i },
        { x: i, y: at(n, h) },
        { x: w - i, y: at(n, h) },
      ]).flat();
      const { ir } = resolvePlan(plan(` furniture ${c} at (0,0) size ${w}x${h}`));
      return toScene(ir!).nodes.some((n) => {
        const ring = n.paint?.fill && n.paint.fill !== "none" ? outline(n.prim as unknown as Prim) : [];
        return ring.length > 0 && rim.every((q) => inside(q, ring));
      });
    };
    const list = tool.FILLS_ITS_BOX as string[];
    const sizes = [
      [400, 400],
      [1000, 600],
      [600, 1000],
      [2400, 700],
      [1800, 2000],
    ] as const;
    const wrong = list.filter((c) => !CATALOG_CATEGORIES.includes(c) || !sizes.every(([w, h]) => fills(c, w, h)));
    expect(wrong).toEqual([]);
    // The check can say no.
    for (const c of ["sofa_l", "dining_table", "stool", "wc"]) expect([c, fills(c, 1000, 600)]).toEqual([c, false]);
  });

  it("overlapping pieces are taken off the area once, and only inside the room", () => {
    const pieces = " furniture box at (0,0) size 1000x1000\n furniture box at (500,500) size 1000x1000";
    expect(first(walled(3000, 2000, pieces)).free_area_m2).toBe(6 - 1.75);
    expect(first(walled(3000, 2000, " furniture box at (2500,0) size 1000x1000")).free_area_m2).toBe(5.5);
  });

  it("a door that opens out, or slides, sweeps nothing here", () => {
    const door = (how: string): string => walled(1400, 1700, ` door ${how}`);
    const at = "at (700,1750) width 900 wall w";
    expect(answer(first(door(`${at} swing in`)))).toBe("depends door-swing");
    expect(answer(first(door(`${at} swing out`)))).toBe("fits");
    expect(answer(first(door(`sliding id=s ${at}`)))).toBe("fits");
    expect(turningSpace(door(`sliding id=s ${at}`), [1400]).storeys[0]!.missing.doors_without_a_swing).toEqual(["s"]);
  });
});

suite("where a fact is missing", () => {
  it("a piece whose outline is not its box cannot say no; one that fills its box can", () => {
    // The drawn L is 896 deep: 1704 x 1504 is free beside its return, though the box leaves 800.
    const room = (c: string): Room => first(walled(2600, 2400, ` furniture ${c} at (0,0) size 2600x1600`));
    expect(answer(room("sofa_l"))).toBe("unknown furniture-measured-as-box");
    expect(answer(room("bed"))).toBe("does-not-fit");
    // 1390 beside a bed's box: its rounded corners may lend the last 10.
    expect(answer(first(walled(2600, 2010, " furniture bed at (0,0) size 2600x620")))).toBe(
      "unknown furniture-measured-as-box",
    );
    // Too narrow with nothing in it: no outline can change that.
    expect(answer(first(walled(1300, 3000, " furniture sofa_l at (0,0) size 1300x800")))).toBe("does-not-fit");
    // Neither the outline nor the doorway is enough, but the two together may be.
    const both = walled(
      1300,
      2400,
      " furniture sofa_l at (0,0) size 1300x1600\n door at (1350,2000) width 900 wall w swing out",
    );
    expect(answer(first(both))).toBe("unknown furniture-measured-as-box doorway");
  });

  it("a hall too full to cut up leaves the next room its share", () => {
    const chairs = Array.from(
      { length: 2750 },
      (_, i) => ` furniture chair at (${(i % 55) * 600},${Math.floor(i / 55) * 600}) size 400x400`,
    );
    const source = plan(
      ` room id=hall at (0,0) size 34000x31000\n room id=lobby at (40000,0) size 3000x3000\n${chairs.join("\n")}`,
    );
    const [hall, lobby] = turningSpace(source, [1400]).storeys[0]!.rooms;
    expect(hall!.free_area_m2).toBeNull();
    expect([lobby!.measured, lobby!.free_area_m2, answer(lobby!)]).toEqual([true, 9, "fits"]);
  }, 30_000);

  it("a curved edge is open where no concentric wall runs along it", () => {
    const room = " room id=r circle at (5000,5000) radius 3000";
    const wall = (arcs: string): string => `${room}\n wall exterior thickness 100 { (1950,5000) ${arcs} }`;
    const upper = "arc (8050,5000) radius 3050 cw";
    const round = Math.PI * 3000;
    expect(first(plan(room)).open_edge_mm).toBe(Math.round(2 * round));
    expect(Math.abs(first(plan(wall(upper))).open_edge_mm - round)).toBeLessThan(120);
    expect(first(plan(wall(`${upper} arc (1950,5000) radius 3050 cw`))).open_edge_mm).toBe(0);
  });

  it("a cased opening or a doorway leaves a room open only as far as a circle could reach through it", () => {
    // Through 800 a circle of 1400 reaches 700 - sqrt(700² - 400²) = 125.54: 1148.9 is the limit.
    const room = (w: number, what: string, how = ""): Room =>
      first(walled(w, 3000, ` ${what} at (${w + 50},1500) width 800 wall w ${how}`));
    expect(answer(room(1149, "opening"))).toBe("unknown floor-goes-on");
    expect(answer(room(1148, "opening"))).toBe("does-not-fit");
    // So does a doorway: nothing says how deep it is, or what is past it.
    expect(answer(room(1149, "door", "swing out"))).toBe("unknown doorway");
    expect(answer(room(1148, "door", "swing out"))).toBe("does-not-fit");
    // Two doors of 400 that touch are one way of 800. Apart, each lets out only 29 mm.
    const two = (y: number): string =>
      ` door at (1199,1300) width 400 wall w swing out\n door at (1199,${y}) width 400 wall w swing out`;
    expect(answer(first(walled(1149, 3000, two(1700))))).toBe("unknown doorway");
    expect(answer(first(walled(1149, 3000, two(1900))))).toBe("does-not-fit");
  });

  it("a wall that stops short leaves the rest of the edge open; a wall outside the outline does not", () => {
    const part = plan(` wall exterior thickness 100 { (0,2000) (0,0) (3000,0) (3000,2000) (1000,2000) }
 room id=r at (0,0) size 3000x2000`);
    const r = first(part);
    expect(r.open_edge_mm).toBeGreaterThanOrEqual(900);
    expect(r.open_edge_mm).toBeLessThanOrEqual(1000);
    const outside = plan(` wall exterior thickness 100 { (-50,-50) (1250,-50) (1250,3050) (-50,3050) close }
 room id=r at (0,0) size 1200x3000`);
    expect(first(outside).open_edge_mm).toBe(0);
    expect(answer(first(outside))).toBe("does-not-fit");
  });

  it("a search cut short never gives a wrong answer, and says so", () => {
    const pieces = " furniture box at (900,700) size 300x400\n furniture box at (1900,1500) size 500x200";
    const source = walled(3000, 2500, pieces);
    const full = first(source, [1300, 1500]);
    const seen = new Set<string>();
    for (let reads = 1; reads < 3000; reads = Math.ceil(reads * 1.3)) {
      const r = first(source, [1300, 1500], { reads });
      if (!r.measured) {
        seen.add(r.missing!);
        continue;
      }
      const [b, f] = [r.largest_circle.doors_not_counted, full.largest_circle.doors_not_counted];
      expect(b.low_mm).toBeLessThanOrEqual(f.high_mm);
      expect(b.high_mm).toBeGreaterThanOrEqual(f.low_mm);
      r.assumed.forEach((a, i) => {
        if (a.result === "unknown") for (const b of a.because) seen.add(b);
        else expect(a.result).toBe(full.assumed[i]!.result);
      });
    }
    expect([...seen].sort()).toEqual(expect.arrayContaining(["run-allowance", "search-stopped"]));
  });
});

suite("the program", () => {
  it("over the examples: every room is measured, and an empty floor is its net area", () => {
    const root = new URL("../examples/", import.meta.url);
    const text = (f: string): string => readFileSync(new URL(f, root), "utf8");
    const files = readdirSync(root).filter((f) => f.endsWith(".arch"));
    const world = makeVirtualWorld({
      ...Object.fromEntries(files.map((f) => [f, text(f)])),
      ...Object.fromEntries(readdirSync(new URL("lib/", root)).map((f) => [`lib/${f}`, text(`lib/${f}`)])),
    });
    for (const f of files) {
      const r = turningSpace(text(f), [1400, 1600], { world });
      expect(r.ok, f).toBe(true);
      for (const room of r.storeys.flatMap((s) => s.rooms)) {
        expect(room.measured, `${f} ${room.id}`).toBe(true);
        const c = room.largest_circle;
        expect(c.clear_of_door_swings.low_mm, `${f} ${room.id}`).toBeLessThanOrEqual(c.doors_not_counted.high_mm);
        const off = room.net_area_m2 - room.free_area_m2!;
        // Chords of 1° take under 0.01 % off a curved floor.
        if (room.obstacles.length === 0) expect(Math.abs(off), `${f} ${room.id}`).toBeLessThanOrEqual(0.011);
        else expect(off, `${f} ${room.id}`).toBeGreaterThan(-0.011);
      }
    }
  }, 30_000);

  it("takes no default diameter; errors come back as text and an exit code", () => {
    const run = (...args: string[]): [number, string, string] => {
      let [out, err] = ["", ""];
      const code = (tool.main as (a: string[], o: (t: string) => void, e: (t: string) => void) => number)(
        args,
        (t) => (out += t),
        (t) => (err += t),
      );
      return [code, out, err];
    };
    const file = "tools/turning-space/example/edges-1400.arch";
    for (const args of [
      [],
      [file],
      [file, "--diameter"],
      [file, "--diameter", "0"],
      [file, "--nope", "--diameter", "9"],
    ])
      expect(run(...args)[0], args.join(" ")).toBe(2);
    const [code, out, err] = run(file, "--diameter", "1400", "--ignore", "island");
    expect([code, err]).toEqual([0, ""]);
    const rooms = (JSON.parse(out) as Result).storeys[0]!.rooms;
    expect(rooms.find((r) => r.id === "island.floor")!.assumed[0]!.result).toBe("fits");
    expect(() => turningSpace("", [])).toThrow(RangeError);
    const bad = turningSpace("plan {", [1400]);
    expect(bad.ok).toBe(false);
    expect(bad.errors!.length).toBeGreaterThan(0);
  });

  it("imports the package root and Node only, and the README names each result and reason it can give", () => {
    const script = read("turning_space.mjs");
    const from = [...script.matchAll(/^import .* from "(.*)";$/gm)].map((m) => m[1]!);
    expect(from.filter((m) => !m.startsWith("node:"))).toEqual(["@chanmeng666/archlang"]);
    expect(script.match(/\._[a-z]/)).toBeNull();
    const readme = read("README.md");
    const words =
      "fits depends does-not-fit unknown door-swing doorway floor-goes-on furniture-measured-as-box piece-above-floor search-stopped".split(
        " ",
      );
    const said = [...script.matchAll(/"([a-z]+(?:-[a-z]+)+)"/g)].map((m) => m[1]!).filter((w) => w !== "run-allowance");
    expect(said.filter((w) => !words.includes(w))).toEqual([]);
    for (const w of words) expect(readme).toContain(`\`${w}\``);
    for (const [, f] of readme.matchAll(/`(example\/[\w.-]+)`/g)) expect(existsSync(new URL(f!, dir)), f).toBe(true);
    // The gap the README states first: `describe()` gives no piece a position.
    const f = describe(walled(2000, 2000, " furniture box at (0,0) size 300x300")).furniture[0]!;
    expect(Object.keys(f).filter((k) => /^(at|x|size|bbox|footprint)$/.test(k))).toEqual([]);
  });
});
