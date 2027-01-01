/**
 * One reading of a room's outdoor name (card RM9.901): `庭院`, `天井`, `采光井`, `露台` and `Light well`
 * are open to the sky wherever `Courtyard` is: the site keeps, the exterior ring check, the rooms the gross
 * internal area leaves out, the WoFlV area and the headroom overlay. Names that can also mean a room with a
 * roof keep the reading they had, and an authored `uses` always decides.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { divided } from "./tables/ring-by-roof-plans.js";

type P = [number, number];
/** A frame for a whole plan, written out as numbers: what `place` would turn or reflect. */
type Frame = (p: P) => P;
const FRAMES: readonly (readonly [string, Frame, boolean])[] = [
  ["as written", (p) => p, false],
  ["every ring written backwards", (p) => p, true],
  ["turned a quarter", ([x, y]) => [-y, x], false],
  ["mirrored", ([x, y]) => [-x, y], false],
  ["mirrored, turned and written backwards", ([x, y]) => [y, x], true],
];
const pts = (at: Frame, back: boolean, ps: readonly P[]): string => {
  const out = ps.map(at).map(([x, y]) => `(${x},${y})`);
  return (back ? out.reverse() : out).join(" ");
};
const box = (x0: number, y0: number, x1: number, y1: number): P[] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
];
const plan = (...lines: string[]): string => `plan "P" {\n  units mm\n${lines.join("\n")}\n}\n`;

/** Names with one meaning, outdoors. The first is the English word that always read so. */
const OPEN = [
  "Courtyard",
  "庭院",
  "天井",
  "采光井",
  "露台",
  "内庭院2",
  "主卧露台",
  "北 露台 2",
  "封闭庭院",
  "封庭院",
  "封闭天井",
  "封天井",
  "未封露台",
  "未封闭露台",
  "未封天井",
  "未封庭院",
  "未封阳台",
  "未封闭阳台",
  "未 封阳台",
  "没封阳台",
  "没有封阳台",
  "无封阳台",
  "绿化带庭院",
  "绿带庭院",
  "林带庭院",
  "地带庭院",
  "热带庭院",
  "亚热带 庭院",
  "庭院带水池",
  "庭院 带水池",
  "庭院不带顶",
  "带泳池的露台",
  "带泳池的 露台",
  "南侧带水池的庭院",
  "带屋顶花园的庭院",
  "不带顶的露台",
  "沿海地带庭院",
  "大连 露台",
  "连廊露台",
  "2楼露台",
  "2号庭院",
  "天井二",
  "Light well",
  "Lightwell",
  "Inner LIGHT-well 2",
];
/** Names that can have a roof, or are not the room's own noun. */
const ROOFED = [
  "中庭",
  "阳台",
  "南阳台",
  "Porch",
  "Court",
  "Food court",
  "封闭露台",
  "封露台",
  "2号封露台",
  "封阳台",
  "封 阳台",
  "封南阳台",
  "封窗阳台",
  "封顶露台",
  "主卧带露台",
  "主卧带 露台",
  "主卧 带 露台",
  "客厅带庭院",
  "主卧带热带庭院",
  "Bedroom带露台",
  "带露台的主卧",
  "带顶的露台",
  "带顶的 露台",
  "带玻璃顶的庭院",
  "天井带玻璃顶",
  "客厅连露台",
  "客厅 连着露台",
  "主卧不带露台",
  "室内庭院",
  "室内 采光井",
  "Indoor light well",
  "庭院灯",
  "露台厨房",
  "小庭院房",
  "Light well room",
  "Light stair well",
  "Well",
];

/** A 10 × 12 m house on a 20 × 30 m lot, with a ring of exterior wall standing free inside it. */
const walled = (name: string, at: Frame = (p) => p, back = false, more = ""): string => {
  const ring = (...b: [number, number, number, number]) =>
    `  wall exterior thickness 200 { ${pts(at, back, box(...b))} close }`;
  return plan(
    `  site { boundary ${pts(at, back, box(0, 0, 20000, 30000))} }`,
    ring(5000, 8000, 15000, 20000),
    ring(8000, 12000, 12000, 16000),
    `  room id=r polygon ${pts(at, back, box(8000, 12000, 12000, 16000))} ${name}${more}`,
    "  keep site coverage max 50%",
    "  keep site far max 1",
  );
};
const label = (s: string): string => `label "${s}"`;
/** Outer faces 10.2 × 12.2 m; the court's inner faces 3.8 × 3.8 m; a 600 m² lot. */
const HOUSE_M2 = 10.2 * 12.2;
const COURT_M2 = 3.8 * 3.8;
const keeps = (src: string) =>
  describePlan(src).keeps!.map((k) => ({ measured: k.measured, courts: k.courts_left_out }));
const openCourt = Array(2).fill({
  measured: Number(((HOUSE_M2 - COURT_M2) / 600).toFixed(6)),
  courts: [{ rooms: ["r"], area_m2: 14.44 }],
});
const floor = Array(2).fill({ measured: Number((HOUSE_M2 / 600).toFixed(6)), courts: undefined });

/** A closed house, and a run of exterior wall round three sides of a room beside it. */
const beside = (name: string, at: Frame = (p) => p, back = false, more = ""): string =>
  plan(
    `  wall exterior thickness 200 { ${pts(at, back, box(0, 0, 6000, 4000))} close }`,
    `  room id=a polygon ${pts(at, back, box(0, 0, 6000, 4000))} uses living`,
    `  wall exterior thickness 100 { ${pts(at, back, [
      [6000, 0],
      [9000, 0],
      [9000, 4000],
      [7000, 4000],
    ])} }`,
    `  room id=r polygon ${pts(at, back, box(6000, 0, 9000, 4000))} ${name}${more}`,
  );
const shell = (src: string) => {
  const totals = describePlan(src).totals;
  return {
    warned: lint(src).filter((d) => d.code === "W_EXTERIOR_RING_OPEN").length,
    leavesOut: totals.gross_internal_area_leaves_out,
    gia: totals.gross_internal_area_m2,
    floor: totals.floor_area_m2,
  };
};
const noShell = { warned: 0, leavesOut: undefined, gia: 22.04, floor: 36 };
const anOpenShell = { warned: 1, leavesOut: ["r"], gia: 22.04, floor: 36 };

/** An attic under a lined roof, and a room beside it that no roof covers. */
const attic = (name: string, wing = ""): string =>
  plan(
    "  wall exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }",
    `  room id=r at (-100,-100) size 6200x4200 ${name}`,
    wing,
    "  roof overhang 500 ridge y pitch 45 eaves 600 ceiling 500",
  );
const withheld = (src: string) => describePlan(src, { facts: ["woflv"] }).woflv!.rooms[0]!.withheld_by;
const undrawn = (src: string): number =>
  compile(src, { overlays: ["headroom"] }).diagnostics.filter((d) => d.code === "W_HEADROOM_NOT_DRAWN").length;
const wing = (name: string): string => `  room id=w at (6100,-100) size 3000x4200 ${name}`;

/** Is a bedroom lit by its one glazed door, onto the room? */
const lit = (name: string): boolean =>
  !lint(
    plan(
      "  room id=bed at (0,0) size 4000x3000 uses bedroom",
      `  room id=r at (4000,0) size 2000x3000 ${name}`,
      "  wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (0,3000) close }",
      "  wall id=p partition thickness 100 { (4000,0) (4000,3000) }",
      "  door on bed.left at center width 900",
      "  door glazed_sliding on p at center width 1200",
    ),
  ).some((d) => d.code === "W_BEDROOM_NO_WINDOW");
/** Ambiguous names: daylight alone reads them as outdoors. */
const LIGHT_ALONE = ["阳台", "南阳台", "Porch", "Court"];

describe("an outdoor name reads alike everywhere", () => {
  it.each(OPEN)("%s is open to the sky", (name) => {
    expect(keeps(walled(label(name)))).toEqual(openCourt);
    expect(shell(beside(label(name)))).toEqual(noShell);
    expect(withheld(attic(label(name)))).toEqual(["open-air"]);
    expect(undrawn(attic(label("Attic"), wing(label(name))))).toBe(0);
    expect(lit(label(name))).toBe(true);
  });

  it.each(ROOFED)("%s keeps its roof", (name) => {
    expect(keeps(walled(label(name)))).toEqual(floor);
    expect(shell(beside(label(name)))).toEqual(anOpenShell);
    expect(withheld(attic(label(name)))).not.toContain("open-air");
    expect(undrawn(attic(label("Attic"), wing(label(name))))).toBe(1);
    expect(lit(label(name))).toBe(LIGHT_ALONE.includes(name));
  });

  it.each(["Enclosed terrace", "Indoor pool", "Winter garden", "Closed balcony", "Glazed terrace", "Glazed verandah"])(
    "%s keeps the reading the areas always gave it",
    (name) => {
      expect(keeps(walled(label(name)))).toEqual(openCourt);
      expect(shell(beside(label(name)))).toEqual(noShell);
    },
  );

  it.each(FRAMES)("%s", (_frame, at, back) => {
    for (const name of ["Courtyard", "庭院", "天井", "Light well"]) {
      expect(keeps(walled(label(name), at, back)), name).toEqual(openCourt);
      expect(shell(beside(label(name), at, back)), name).toEqual(noShell);
    }
    expect(keeps(walled(label("中庭"), at, back))).toEqual(floor);
    expect(shell(beside(label("中庭"), at, back))).toEqual(anOpenShell);
  });
});

describe("what decides before the name", () => {
  it.each(["庭院", "天井", "露台", "Light well"])("`uses` on %s", (name) => {
    expect(keeps(walled(label(name), undefined, false, " uses hall"))).toEqual(floor);
    expect(shell(beside(label(name), undefined, false, " uses hall"))).toEqual(anOpenShell);
    expect(withheld(attic(`${label(name)} uses hall`))).toBeUndefined();
    expect(undrawn(attic(label("Attic"), wing(`${label(name)} uses hall`)))).toBe(1);
  });

  it("the id is read only without a label", () => {
    const named = (src: string) => src.replaceAll("id=r ", "id=light_well ");
    expect(keeps(named(walled("")))[0]!.measured).toBe(openCourt[0].measured);
    expect(shell(named(beside(""))).warned).toBe(0);
    expect(shell(named(beside('label ""'))).warned).toBe(0);
    expect(keeps(named(walled(label("Store"))))).toEqual(floor);
  });
});

describe("the plans round it", () => {
  it("a court on the upper storey alone is taken out of that storey", () => {
    const ring = (b: P[]) => `    wall exterior thickness 200 { ${pts((p) => p, false, b)} close }`;
    const house = ring(box(5000, 8000, 15000, 20000));
    const src = (name: string) =>
      plan(
        "  site { boundary (0,0) (20000,0) (20000,30000) (0,30000) }",
        `  level 0 {\n${house}\n  }`,
        `  level 1 {\n${house}\n${ring(box(8000, 12000, 12000, 16000))}`,
        `    room id=r at (8000,12000) size 4000x4000 ${label(name)}\n  }`,
        "  keep site far max 1",
      );
    const far = (name: string) => describePlan(src(name)).keeps![0]!;
    expect(far("露台").measured).toBe(Number(((2 * HOUSE_M2 - COURT_M2) / 600).toFixed(6)));
    expect(far("露台").courts_left_out).toEqual([{ level: 1, rooms: ["r"], area_m2: 14.44 }]);
    expect(far("中庭").measured).toBe(Number(((2 * HOUSE_M2) / 600).toFixed(6)));
  });

  it("one component placed as drawn and mirrored gives two courts", () => {
    const src = (name: string) =>
      plan(
        "  component Home() {",
        "    wall exterior thickness 200 { (0,0) (10000,0) (10000,12000) (0,12000) close }",
        "    wall exterior thickness 200 { (2000,4000) (6000,4000) (6000,8000) (2000,8000) close }",
        `    room id=r at (2000,4000) size 4000x4000 ${label(name)}`,
        "  }",
        "  site { boundary (-1000,-1000) (31000,-1000) (31000,20000) (-1000,20000) }",
        "  place Home() as a at (0,0)",
        "  place Home() as b at (25000,0) mirror x",
        "  keep site coverage max 50%",
      );
    const [k] = describePlan(src("天井")).keeps!;
    expect(k!.courts_left_out).toHaveLength(2);
    expect(k!.measured).toBe(Number(((2 * (HOUSE_M2 - COURT_M2)) / 672).toFixed(6)));
    expect(describePlan(src("中庭")).keeps![0]!.courts_left_out).toBeUndefined();
  });

  it("the keep's advice on an empty ring, followed with either kind of room, settles the keep", () => {
    for (const [, at, back] of FRAMES) {
      const src = walled(label("庭院"), at, back);
      const empty = src.replace(/ {2}room .*\n/, "");
      const before = describePlan(empty).keeps![0]!;
      expect(before.unknown).toEqual(["ring-inside-building-unread"]);
      const hints = compile(empty.replace("max 50%", "max 1% hard")).diagnostics.flatMap((d) => d.hints ?? []);
      expect(hints.join("\n")).toContain("A room in one says what it is: an open-air one a court, any other floor.");
      for (const followed of [src, walled(label("Store"), at, back)])
        expect(describePlan(followed).keeps![0]).toMatchObject({ holds: true });
      expect(describePlan(src).keeps![0]!.unknown).toBeUndefined();
    }
  });

  it("the wall the ring warning asks for closes a shell that opens onto a court", () => {
    for (const [, at, back] of FRAMES)
      for (const name of ["庭院", "天井", "Light well"]) {
        const src = plan(
          `  wall exterior thickness 200 { ${pts(at, back, [
            [6000, 4000],
            [9000, 4000],
            [9000, 0],
            [0, 0],
            [0, 4000],
            [3000, 4000],
          ])} }`,
          `  room id=a polygon ${pts(at, back, box(0, 0, 9000, 4000))} uses living`,
          `  room id=r polygon ${pts(at, back, box(3000, 4000, 6000, 6000))} ${label(name)}`,
        );
        const [d, ...rest] = lint(src).filter((x) => x.code === "W_EXTERIOR_RING_OPEN");
        expect(rest).toEqual([]);
        const bridge = /`(wall exterior [^`]+)`/.exec(d!.hints![0]!)![1]!;
        const closed = src.replace("  room id=a", `  ${bridge}\n  room id=a`);
        expect(compile(closed).errors).toEqual([]);
        expect(shell(closed)).toMatchObject({ warned: 0, leavesOut: undefined, gia: 33.44 });
      }
  });

  it("a court over the gap between two attic rooms is open ground there, as a deck is", () => {
    const warned = (name: string): number =>
      shell(divided(true, `room id=r at (4000,2900) size 1000x1100 ${name}`)).warned;
    for (const name of ["Courtyard", "庭院", "露台", "Light well"]) expect(warned(label(name)), name).toBe(1);
    for (const name of [label("中庭"), label("阳台"), `${label("露台")} uses hall`]) expect(warned(name), name).toBe(0);
    // The wall its hint quotes, drawn on that storey, closes the gap.
    const court = `room id=r at (4000,2900) size 1000x1100 ${label("庭院")}`;
    const [d] = lint(divided(true, court)).filter((x) => x.code === "W_EXTERIOR_RING_OPEN");
    const bridge = /`(wall exterior [^`]+)`/.exec(d!.hints![0]!)![1]!;
    const closed = divided(true, `${bridge}\n    ${court}`);
    expect(compile(closed).errors).toEqual([]);
    expect(shell(closed).warned).toBe(0);
  });

  it("a room with no roof over it gains no headroom warning for a slab or a curve", () => {
    const circle = (name: string) =>
      plan(
        "  wall exterior thickness 200 { (-100,-100) (6100,-100) (6100,4100) (-100,4100) close }",
        '  room id=a at (-100,-100) size 6200x4200 label "Attic"',
        `  room id=w circle at (7600,2000) radius 1000 ${name}`,
        "  roof overhang 500 ridge y pitch 45 eaves 600",
      );
    const slab = (name: string) =>
      plan(
        "  level 1 height 1900 {",
        "    wall exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }",
        "    room id=a at (-150,-150) size 5300x4800",
        `    room id=w at (6000,2000) size 1500x1500 ${name}`,
        "    roof overhang 400 ridge y pitch 45 eaves 600 ceiling 800",
        "  }",
        "  level 2 height 2500 slab 1901 {",
        "    wall exterior thickness 300 { (-150,-150) (5150,-150) (5150,4650) (-150,4650) close }",
        "    room id=b at (-150,-150) size 5300x4800",
        "  }",
      );
    for (const draw of [circle, slab])
      expect([label("Store"), label("庭院"), label("Courtyard")].map((n) => undrawn(draw(n)))).toEqual([2, 1, 1]);
  });
});
