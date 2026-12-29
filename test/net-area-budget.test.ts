/**
 * U.22 / PS0.15: net internal area is held to a total per storey read (`MAX_NET_PLAN_WORK`,
 * `src/analyze/net-area-memo.ts`), not only to a per-room cap.
 *
 * One room's measurement was capped, but nothing capped rooms times that: rooms each just under
 * the per-room probe cap cost `describe()` linear time in rooms, each one about a second. Now one
 * meter per storey read (`describe()`'s per-storey summary, `lint()` per storey, each storey
 * `compile()` draws) is charged each room's counts BEFORE the work they pay for; past the total
 * the figure is omitted, as a room past its own cap omits it. Counts, never time: every number
 * pinned here is a count.
 */
import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { clearCache, compile, describe as describePlan, lint, lintCoverage, roomSchedule } from "../src/index.js";
import { MAX_NET_PROBE_WORK, netAreaBands, netAreaDetail, netAreaPairWork } from "../src/analyze/net-area.js";
import { MAX_NET_PLAN_WORK, takeNetAreaUses } from "../src/analyze/net-area-memo.js";
import { roomNetPerimeter, wallFaceLengths } from "../src/analyze/quantities.js";
import type { RRoom } from "../src/ir.js";
import type { Scene } from "../src/scene.js";
import { exampleNames } from "./helpers/corpus.js";
import { worldFor } from "./helpers/world.js";

/**
 * One storey of `n` comb rooms side by side, `Comb 0` … `Comb n-1`, each crossing the same `s`
 * partitions with `t` teeth: every room is under both of its own caps, and each costs about 18
 * million units (PS0.15's adversary, kept far enough apart that the resolver's overlap charge does
 * not stop it first).
 */
function combStorey(n: number, s = 45, t = 60): string {
  const cw = 4000;
  const w = 2000 + n * cw;
  const h = 1000 + s * 300 + 1000;
  const o = [`wall exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }`];
  for (let i = 0; i < s; i++)
    o.push(`wall partition thickness 20 { (500,${1000 + i * 300}) (${w - 500},${1000 + i * 300}) }`);
  const p = (cw - 400) / t;
  for (let k = 0; k < n; k++) {
    const x = 1000 + k * cw;
    const pts: Array<[number, number]> = [[x, 400]];
    for (let j = 0; j < t; j++) {
      const x0 = Math.round(x + 100 + j * p);
      const x1 = Math.round(x + 100 + j * p + p / 2);
      pts.push([x0, 400], [x0, h - 500], [x1, h - 500], [x1, 400]);
    }
    pts.push([x + cw - 200, 400], [x + cw - 200, 300], [x, 300]);
    o.push(`room id=c${k} polygon ${pts.map(([a, b]) => `(${a},${b})`).join(" ")} label "Comb ${k}" uses storage`);
  }
  return o.join("\n  ");
}

const combs = (n: number, schedule = false): string =>
  `plan "combs" {\n  ${schedule ? "schedule rooms\n  " : ""}${combStorey(n)}\n}`;

/** Three combs on the ground floor, one upstairs, scheduled. */
const TWO_STOREYS = `plan "combs" {
  schedule rooms
  level 1 "Ground" {
  ${combStorey(3)}
  }
  level 2 "Upper" {
  ${combStorey(1)}
  }
}`;

const N = 8;
const SRC = combs(N);
/** Measured when written: each comb's own counts, both under its per-room caps. */
const PER_ROOM = { curves: 432, work: 18_418_752 };
const PAIRS = netAreaPairWork(PER_ROOM.curves);
/** What a storey whose third comb is refused charges: two rooms whole, the third's pair tests. */
const SPENT = { used: 2 * (PAIRS + PER_ROOM.work) + PAIRS, closed: true };

/** The ROOM SCHEDULE's NET AREA cell per row, by name, read off the drawn Scene. */
function drawnNet(scene: Scene | undefined): Record<string, string> {
  const texts = (scene?.nodes ?? []).flatMap((n) => (n.prim.t === "text" ? [String(n.prim.value)] : []));
  const out: Record<string, string> = {};
  texts.forEach((t, i) => {
    // A schedule row: its name, its area to 2 dp, then its net area (or `-`).
    if (/^Comb \d$/.test(t) && /^\d+\.\d\d$/.test(texts[i + 1] ?? "")) out[t] = texts[i + 2]!;
  });
  return out;
}

/** Lint under a net-area ruleset whose storage floor every comb is under, so every room reports. */
const NET_RULES = { roomAreaMeasure: "net", minRoomAreaByUseM2: { storage: 1000 } } as const;

suite("net area: one total per storey read (U.22, PS0.15)", () => {
  it("each comb is under its own caps, so only the total can stop the sum", () => {
    const { ir } = resolvePlan(SRC);
    const bands = netAreaBands(ir!.walls);
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    expect(rooms).toHaveLength(N);
    for (const r of rooms) expect(netAreaDetail(r, bands)).toMatchObject({ ok: true, ...PER_ROOM });
    expect(PER_ROOM.work).toBeLessThan(MAX_NET_PROBE_WORK);
    // Two rooms fit (pairs + walk each), the third does not.
    expect(2 * (PAIRS + PER_ROOM.work)).toBeLessThanOrEqual(MAX_NET_PLAN_WORK);
    expect(3 * (PAIRS + PER_ROOM.work)).toBeGreaterThan(MAX_NET_PLAN_WORK);
  }, 30_000);

  it("describe() measures the rooms that fit, in element order, and omits the rest", () => {
    clearCache();
    takeNetAreaUses();
    const s = describePlan(SRC);
    expect(s.rooms.filter((r) => r.net_area_m2 !== undefined).map((r) => r.id)).toEqual(["c0", "c1"]);
    expect("net_floor_area_m2" in s.totals).toBe(false);
    // One meter (the storey's summary): the two rooms' charges, then the third's pair tests.
    expect(takeNetAreaUses()).toEqual([SPENT]);
  }, 60_000);

  it("a memo warmed outside any total decides exactly as a cold one", () => {
    clearCache();
    const cold = JSON.stringify(describePlan(SRC));
    // Warm EVERY room's figure on the path no total holds (the public `roomSchedule` with walls):
    // the rooms the total refuses in describe() are measured and memoised here.
    const { ir } = resolvePlan(SRC);
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    const warm = roomSchedule(rooms, undefined, ir!.walls).rows;
    expect(warm.filter((r) => r.net_area_m2 !== undefined)).toHaveLength(N);
    // Every room is now a memo hit, and a hit replays the counts its miss charged: the same rooms
    // are refused, and the summary is byte for byte the cold one.
    expect(JSON.stringify(describePlan(SRC))).toBe(cold);
  }, 30_000);

  it("the schedule, the drawn table and lint's net reading omit the same rooms describe() omits", () => {
    const src = combs(4, true);
    const s = describePlan(src);
    expect(s.rooms.map((r) => r.net_area_m2 !== undefined)).toEqual([true, true, false, false]);
    expect(s.schedule!.map((r) => r.net_area_m2)).toEqual(s.rooms.map((r) => r.net_area_m2));
    // The drawn ROOM SCHEDULE prints `-` in exactly those rows.
    expect(drawnNet(compile(src, { noCache: true }).scene)).toEqual({
      "Comb 0": "25.04",
      "Comb 1": "25.04",
      "Comb 2": "-",
      "Comb 3": "-",
    });
    const labels = compile(src).scene!.nodes.filter((n) => n.layer === "labels" && n.prim.t === "text");
    expect(labels.flatMap(({ prim }) => (prim.t === "text" && prim.value.includes("m²") ? [prim.value] : []))).toEqual([
      "25.0 m²",
      "25.0 m²",
      "26.7 m²*",
      "26.7 m²*",
    ]);
    // Lint reads net floor where describe() reports it, and the drawn area, saying why, elsewhere.
    const small = lint(src, { ruleset: NET_RULES }).filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(small.map((d) => d.message.includes("of net floor"))).toEqual([true, true, false, false]);
    expect(small.slice(2).every((d) => d.hints!.some((h) => h.includes("this storey may cost")))).toBe(true);
    expect(small.some((d) => d.hints!.some((h) => h.includes("too much wall geometry")))).toBe(false);
    // The coverage report names the budget, apart from a room's own cap.
    const rooms = lintCoverage(src, { ruleset: NET_RULES })!.families.find((f) => f.family === "rooms")!;
    expect(rooms.skipped?.find((k) => k.reason === "net-area-budget")?.roomIds).toEqual(["c2", "c3"]);
    expect(rooms.skipped?.some((k) => k.reason === "net-area-cap")).toBe(false);
  }, 30_000);

  it("two storeys: each has its own total, and describe(), the drawing and lint agree storey by storey", () => {
    takeNetAreaUses();
    const s = describePlan(TWO_STOREYS);
    const nets = s.levels!.map((l) => l.rooms.map((r) => r.net_area_m2));
    // The ground floor's third comb is refused; upstairs is a total of its own.
    expect(nets).toEqual([[25.04, 25.04, undefined], [25.04]]);
    expect(s.levels![1]!.schedule!.map((r) => r.net_area_m2)).toEqual([25.04]);
    // One meter per storey summarised (the top level repeats the lowest).
    expect(takeNetAreaUses()).toEqual([SPENT, { used: PAIRS + PER_ROOM.work, closed: false }, SPENT]);
    const pages = compile(TWO_STOREYS, { noCache: true }).pages!;
    expect(drawnNet(pages[0]!.scene)).toEqual({ "Comb 0": "25.04", "Comb 1": "25.04", "Comb 2": "-" });
    expect(drawnNet(pages[1]!.scene)).toEqual({ "Comb 0": "25.04" });
    const small = lint(TWO_STOREYS, { ruleset: NET_RULES }).filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(small.map((d) => [d.level, d.message.includes("of net floor")])).toEqual([
      [1, true],
      [1, true],
      [1, false],
      [2, true],
    ]);
  }, 30_000);

  it("the takeoff's wall faces are charged to the storey's total, after every room (RM1.3d)", () => {
    // One comb leaves room: the faces are measured, and the quantities meter is charged the
    // comb's area, its net perimeter and the faces' own counts (pair tests, then the walk), each
    // recorded here by handing the same functions a counting admit.
    const one = combs(1);
    const { ir } = resolvePlan(one);
    const bands = netAreaBands(ir!.walls);
    const comb = ir!.elements.find((e): e is RRoom => e.kind === "room")!;
    const count = (log: number[]) => (u: number) => {
      log.push(u);
      return true;
    };
    const perimeter: number[] = [];
    const faces: number[] = [];
    expect(roomNetPerimeter(comb, bands, count(perimeter))).toBeGreaterThan(0);
    expect(wallFaceLengths(ir!.walls, count(faces)).ok).toBe(true);
    expect(faces).toHaveLength(2);
    const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
    takeNetAreaUses();
    const q1 = describePlan(one, { facts: ["quantities"] }).quantities!;
    expect(q1.faces_omitted).toBeUndefined();
    expect(q1.walls.every((w) => w.length_face_mm !== undefined)).toBe(true);
    expect(takeNetAreaUses()).toContainEqual({
      used: PAIRS + PER_ROOM.work + sum(perimeter) + sum(faces),
      closed: false,
    });

    // Three combs: the third comb's area closes the meter, so the faces, asked last, are refused,
    // and the rooms keep exactly the figures `rooms[]` reports.
    clearCache();
    const s3 = describePlan(combs(3), { facts: ["quantities"] });
    const q3 = s3.quantities!;
    expect(q3.faces_omitted).toBe("plan-budget");
    expect(q3.walls.map((w) => w.length_face_mm)).toEqual(q3.walls.map(() => undefined));
    expect(q3.rooms.map((r) => r.area_net_m2 !== undefined)).toEqual([true, true, false]);
    expect(s3.rooms.map((r) => r.net_area_m2 !== undefined)).toEqual([true, true, false]);
  }, 30_000);

  it("keeps the last affordable set of off-grid wall faces", () => {
    const src = `plan "W" {
for i in 0..708 { wall exterior thickness 100 { (0, 500*i+0.00001) (2000, 500*i+0.00001) } }
}`;
    const walls = resolvePlan(src).ir!.walls;
    expect(walls).toHaveLength(708);
    const paid: number[] = [];
    const result = wallFaceLengths(walls.slice(0, 707), (work) => {
      paid.push(work);
      return true;
    });
    expect(paid).toEqual([3997378, 19993960]);
    expect(result).toEqual({ ok: true, byWall: Array(707).fill(4200) });
    expect(wallFaceLengths(walls)).toEqual({ ok: false, reason: "too-much-work" });
  });

  it("a storey past the faces' own cap says so before it asks the storey's total for anything (RM1.3f)", () => {
    // 820 four-edged walls: 3,280 curves, whose walk costs over 20 million at one piece a curve.
    const walls = (n: number) => {
      const rows = Array.from(
        { length: n },
        (_, i) => `  wall partition thickness 100 { (0,${i * 300}) (2000,${i * 300}) }`,
      );
      return resolvePlan(`plan "W" {\n  units mm\n${rows.join("\n")}\n}`).ir!.walls;
    };
    const asked: number[] = [];
    const refuse = (u: number) => {
      asked.push(u);
      return false;
    };
    expect(wallFaceLengths(walls(820), refuse)).toEqual({ ok: false, reason: "too-much-work" });
    expect(asked).toEqual([]);
    // Under the cap, the total is asked first, as before.
    expect(wallFaceLengths(walls(700), refuse)).toEqual({ ok: false, reason: "plan-budget" });
    expect(asked).toEqual([(2800 * 2799) / 2]);
  }, 30_000);

  it("the card's own adversary: 200 overlapping rooms each meeting ~1,920 curves (U.22)", () => {
    // U.22's plan: every room covers the same floor of 480 short partitions, so each meets 1,932
    // curves (its 4, the exterior band's 8, 480 partition bands' 4 each), under MAX_NET_CURVES,
    // and its probe work is under MAX_NET_PROBE_WORK. Unmetered, describe() measured all 200
    // (about 4.2 s, linear in rooms); metered, it measures the rooms that fit and omits the rest.
    const o = ["wall exterior thickness 200 { (0,0) (25000,0) (25000,21000) (0,21000) close }"];
    for (let i = 0; i < 24; i++)
      for (let j = 0; j < 20; j++) {
        const x = 500 + i * 1000;
        const y = 500 + j * 1000;
        o.push(`wall partition thickness 20 { (${x},${y}) (${x + 500},${y}) }`);
      }
    for (let k = 0; k < 200; k++)
      o.push(`room id=r${k} at (${100 + k},100) size ${24000 - 2 * k} x 20000 label "R${k}"`);
    const src = `plan "u22" {\n  ${o.join("\n  ")}\n}`;
    const { ir } = resolvePlan(src);
    const bands = netAreaBands(ir!.walls);
    const rooms = ir!.elements.filter((e): e is RRoom => e.kind === "room");
    expect(rooms).toHaveLength(200);
    // Measured when written: the first room's counts, under both of its own caps.
    const ONE = { curves: 1932, work: 9_339_264 };
    for (const r of rooms.slice(0, 3)) expect(netAreaDetail(r, bands)).toMatchObject({ ok: true, ...ONE });
    expect(ONE.work).toBeLessThan(MAX_NET_PROBE_WORK);
    const pairs = netAreaPairWork(ONE.curves);
    clearCache();
    takeNetAreaUses();
    const s = describePlan(src);
    // Three rooms fit; the fourth's pair tests close the meter, so no later room is measured.
    expect(s.rooms.filter((r) => r.net_area_m2 !== undefined).map((r) => r.id)).toEqual(["r0", "r1", "r2"]);
    expect("net_floor_area_m2" in s.totals).toBe(false);
    const used = 3 * (pairs + ONE.work) + pairs;
    expect(used).toBeLessThanOrEqual(MAX_NET_PLAN_WORK);
    expect(takeNetAreaUses()).toEqual([{ used, closed: true }]);
  });

  it("unscheduled stamps spend one building allowance even when each storey alone fits", () => {
    const source = readFileSync("test/fixtures/star30.arch", "utf8");
    const body = source.slice(source.indexOf("units mm") + "units mm".length, source.lastIndexOf("}"));
    const upperBody = `room at (-5000,0) size 1000x1000 label "Entry"\n${body}`;
    const stacked = `plan "Stack" { level 2 { ${upperBody} } level 1 { ${body} } }`;
    const stamps = (s: Scene) =>
      s.nodes.flatMap(({ layer, prim }) =>
        layer === "labels" && prim.t === "text" && prim.value.includes("m²") ? [prim.value] : [],
      );
    const expected = stamps(compile(source).scene!);
    const pages = compile(stacked, { noCache: true }).pages!;
    expect(expected).toHaveLength(31);
    expect(stamps(pages[0]!.scene)).toEqual(expected);
    const upper = stamps(pages[1]!.scene);
    const firstOmitted = upper.findIndex((text) => text.endsWith("*"));
    expect(firstOmitted).toBe(1);
    expect(upper).toHaveLength(expected.length + 1);
    expect(upper.slice(0, firstOmitted)).toEqual(["1.0 m²"]);
    expect(upper.slice(firstOmitted).every((text) => text.endsWith("*"))).toBe(true);
    expect(compile(stacked, { noCache: true }).pages!.map((p) => stamps(p.scene))).toEqual(
      pages.map((p) => stamps(p.scene)),
    );
  });

  it("the corpus's heaviest plans stay far inside the total (counts pinned when written)", () => {
    // `test/fixtures/star30.arch` is the corpus maximum over every corpus directory (measured
    // when written, examples through eval plans and the defect corpus): 272,216 units.
    const PINNED: Record<string, number> = {
      "test/fixtures/star30.arch": 272_216,
    };
    for (const [file, used] of Object.entries(PINNED)) {
      takeNetAreaUses();
      describePlan(readFileSync(file, "utf8"));
      expect(takeNetAreaUses()).toEqual([{ used, closed: false }]);
      expect(used * 100).toBeLessThan(MAX_NET_PLAN_WORK);
    }
  });

  it("the takeoff's meter (areas, net perimeters, wall faces) stays far inside the total too (RM1.3d)", () => {
    // `describe()` with quantities finishes two meters per storey: the summary's (as above), then
    // the quantities read's, which is also charged every net perimeter and the wall faces. Measured
    // when written over the same corpus directories: star30 is the maximum (729,052 units, of which
    // the faces are 184,620), and `examples/clinic.arch` the largest shipped example (443,028).
    const PINNED: Record<string, [number, number]> = {
      "test/fixtures/star30.arch": [272_216, 729_052],
      "examples/clinic.arch": [182_976, 443_028],
    };
    for (const [file, [summary, takeoff]] of Object.entries(PINNED)) {
      takeNetAreaUses();
      describePlan(readFileSync(file, "utf8"), { facts: ["quantities"] });
      expect(takeNetAreaUses()).toEqual([
        { used: summary, closed: false },
        { used: takeoff, closed: false },
      ]);
      expect(takeoff * 50).toBeLessThan(MAX_NET_PLAN_WORK);
    }
  });

  it("no shipped example is heavier than the pinned largest one, and none closes its meter (RM1.3f)", () => {
    // The pin above names `clinic.arch` the largest shipped example; swept here, so a heavier example
    // added later cannot leave that margin pinned on a plan that no longer is.
    const heaviest = exampleNames().map((f) => {
      takeNetAreaUses();
      const src = readFileSync(`examples/${f}`, "utf8");
      describePlan(src, { world: worldFor("examples"), facts: ["quantities"] });
      const uses = takeNetAreaUses();
      expect(
        uses.filter((u) => u.closed),
        f,
      ).toEqual([]);
      return { f, used: Math.max(0, ...uses.map((u) => u.used)) };
    });
    expect(heaviest.length).toBeGreaterThan(20);
    heaviest.sort((a, b) => b.used - a.used);
    expect(heaviest[0]).toEqual({ f: "clinic.arch", used: 443_028 });
  }, 60_000);
});
