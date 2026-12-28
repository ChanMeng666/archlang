/**
 * What is built round a pitched roof, in sections and elevations (card RM9.453): the boards that close a dormer's
 * sides, the sloping edge of a floor slab under the roof, and roof windows. The figures are worked out by hand from
 * what each plan writes (`docs/plans/product-roadmap/design/sloped-roof-in-sections.md`, plans D and H), as written,
 * turned and mirrored; the ray check (`section-oracle.ts`) then asks the 3D preview's own triangles.
 */
import { closeSlits } from "../src/section/sloped.js";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DORMER_CASES, dormerCase, turnDormers } from "../../../test/tables/dormer-at-wing-plans.js";
import { TURNS, turnedPlan } from "../../../test/helpers/turned-plan.js";
import { adaptPlan, type DrawnView, drawView, MAX_VIEW_LOOKS, type ViewAsk } from "../src/index.js";
import { type CollectedMesh, collectMesh } from "../src/mesh/build.js";
import type { Solid } from "../src/mesh/solids.js";
import type { Band, Cell, View } from "../src/section/envelope.js";
import { viewLooks } from "../src/section/envelope.js";
import { footHeight, leftOutOf } from "../src/section/foot.js";
import { footedLooks, type Meter } from "../src/section/sloped.js";
import { sectionView, withDetails, withRoofs } from "../src/section/view.js";
import type { Scene3D } from "../src/scene3d/types.js";
import { WORLD } from "./corpus.js";
import { check } from "./section-oracle.js";

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/roofs/${name}.arch`, import.meta.url), "utf8");
const tan = (deg: number): number => Math.tan((deg * Math.PI) / 180);
/** Its rooms as polygons, which `turnedPlan` can turn. */
const corners = (src: string): string =>
  src.replace(/at \((-?\d+),(-?\d+)\) size (\d+)x(\d+)/g, (_, ...n: string[]) => {
    const [x, y, w, h] = n.slice(0, 4).map(Number) as [number, number, number, number];
    return `polygon (${x},${y}) (${x + w},${y}) (${x + w},${y + h}) (${x},${y + h})`;
  });
const [D, H, W] = ["dormer-attic", "gable-attic", "window-gable"].map((n) => corners(fixture(n))) as [
  string,
  string,
  string,
];
type Turn = (x: number, y: number) => readonly [number, number];
const moved = (src: string, turn: Turn): string => turnDormers(turnedPlan(src, turn), turn);

function collected(src: string): { scene: Scene3D; all: CollectedMesh; of: CollectedMesh } {
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  const all = collectMesh(r.scene);
  const of = withDetails(all);
  if (!of) throw new Error("nothing round a roof");
  return { scene: r.scene, all, of };
}
function draw(src: string, ask: ViewAsk): DrawnView {
  const d = drawView(src, ask, { world: WORLD });
  if (!d.ok) throw new Error(`${d.refusal.code}: ${d.refusal.message}`);
  return d;
}
const english = (d: DrawnView): string[] => d.notes.map((n) => n.en);
const mm = (v: number): number => Math.round(v * 1000);

/** Every plan corner (mm) of the solids `keep` takes with the heights of their undersides and tops there, once each. */
function hull(solids: readonly Solid[], keep: (s: Solid) => boolean): Array<[number, number, number, number]> {
  const out = new Map<string, [number, number, number, number]>();
  for (const s of solids.filter(keep))
    for (const [x, y] of s.rings.flat()) {
      const low = s.foot ? footHeight(s.foot, [x, y]) : s.z0;
      const top = s.head ? Math.min(s.z1, footHeight(s.head, [x, y])) : s.z1;
      const had = out.get(`${x} ${y}`);
      out.set(`${x} ${y}`, [
        x / 1000,
        y / 1000,
        Math.min(low / 1000, had?.[2] ?? 1e9),
        Math.max(top / 1000, had?.[3] ?? 0),
      ]);
    }
  return [...out.values()];
}
/** The corner at `(x, y)` mm, to 0.01 mm, or a failure that lists what there is. */
function at(all: ReturnType<typeof hull>, [x, y]: readonly [number, number]): { low: number; top: number } {
  const c = all.find((h) => Math.hypot(h[0] - x, h[1] - y) < 0.01);
  if (!c) throw new Error(`no corner at ${x}, ${y} among ${all.map((h) => `${h[0]},${h[1]}`).join(" ")}`);
  return { low: c[2], top: c[3] };
}
/** The cells over (u, z), mm: where a cell's sides run between its two ends. */
function cellsAt(bands: readonly Band[], u: number, z: number): Cell[] {
  const b = bands.find((q) => q.z0 < mm(z) && mm(z) < q.z1);
  if (!b) return [];
  const f = (mm(z) - b.z0) / (b.z1 - b.z0);
  const side = (c: Cell, k: "u0" | "u1"): number => c[k] + ((c.top ?? c)[k] - c[k]) * f;
  return b.cells.filter((c) => side(c, "u0") < mm(u) && mm(u) < side(c, "u1"));
}

describe("a dormer's two sides (plan D)", () => {
  // The main roof: 1720 at the outer face (y −150), 40° up. The dormer: 2800 there, 5° up. Both less 150 under them.
  const main = (y: number): number => 1720 + tan(40) * (y + 150) - 150;
  const over = (y: number): number => 2800 + tan(5) * (y + 150) - 150;
  const tip = (2650 - 1570) / (tan(40) - tan(5)) - 150;

  it.each(TURNS)("stand between the two undersides, %s", (_, turn) => {
    const { of } = collected(moved(D, turn));
    const boards = hull(of.solids, (s) => s.key === "L1/roof:roof_1:cheek");
    expect(tip).toBeCloseTo(1286.91, 2);
    for (const x of [2000, 2025, 5975, 6000]) {
      const [front, back] = [at(boards, turn(x, -150)), at(boards, turn(x, Math.round(tip * 1000) / 1000))];
      expect(front.low).toBeCloseTo(main(-150), 1);
      expect(front.top).toBeCloseTo(over(-150), 1);
      expect(back.low).toBeCloseTo(over(tip), 1);
      expect(back.top).toBeCloseTo(over(tip), 1);
    }
    expect(boards).toHaveLength(8);
  });

  it("close the opening beside the dormer: the west elevation sees a board, not the far side", () => {
    const { of, all } = collected(D);
    const west: View = { kind: "elevation", look: "right" };
    const [now, was] = [of, withRoofs(all) as CollectedMesh].map((o) => sectionView(o, west).bands) as [Band[], Band[]];
    // Over the main roof's top, 1720 at y −150, and under the dormer's underside: from the wall's outer face in, the
    // wall under the dormer ends behind the board (card RM9.584).
    for (const [y, z] of [
      [-100, 2000],
      [100, 2300],
      [200, 2110],
      [400, 2410],
      [600, 2610],
      [700, 2690],
    ] as const) {
      expect(z).toBeGreaterThan(main(y) + 150);
      expect(z).toBeLessThan(over(y));
      expect(cellsAt(now, y, z)).toMatchObject([{ key: "L1/roof:roof_1:cheek", cut: false, d0: 2_000_000 }]);
      expect(cellsAt(was, y, z).filter((c) => c.d0 <= 2_000_000)).toEqual([]);
    }
  });

  it("leave no gap in the north elevation, from the eaves to the ridge", () => {
    const { bands } = sectionView(collected(D).of, { kind: "elevation", look: "down" });
    const from = 1720 - tan(40) * 500;
    const ridge = 1720 + tan(40) * 3650;
    for (let z = Math.ceil(from) + 0.5; z < ridge; z += 37)
      for (const x of [-600, 1990, 2010, 2030, 4000, 5970, 5990, 6010, 9600])
        expect(cellsAt(bands, -x, z), `x ${x}, z ${z}`).toHaveLength(1);
  });

  it.each([
    ["as written", 0],
    ["turned a quarter", 1],
    ["mirrored", 4],
  ] as const)("are cut 25 mm thick by a section across them, %s", (_, n) => {
    const turn = (TURNS[n] as (typeof TURNS)[number])[1];
    const { of } = collected(moved(D, turn));
    // The line y 500 of the plan, and how `u` runs along it there.
    const [a, b] = [turn(0, 500), turn(1000, 500)];
    const flat = a[1] === b[1];
    const view: View = { kind: "section", look: flat ? "up" : "left", at: mm(flat ? a[1] : a[0]) };
    const u = (x: number): number => (flat ? turn(x, 500)[0] : -turn(x, 500)[1]);
    const { bands } = sectionView(of, view);
    for (const x of [2001, 2024, 5976, 5999]) {
      const cut = (z: number): boolean =>
        cellsAt(bands, u(x), z).some((c) => c.cut && c.key === "L1/roof:roof_1:cheek");
      expect([main(500) + 1, over(500) - 1].map(cut), `x ${x}`).toEqual([true, true]);
      expect([main(500) - 1, over(500) + 1].map(cut), `x ${x}`).toEqual([false, false]);
    }
    for (const x of [1999, 2026, 5974, 6001]) expect(cellsAt(bands, u(x), 2400).some((c) => c.cut)).toBe(false);
  });

  it("a board that comes to nothing within its thickness is cut to its true end", () => {
    // The dormer 4200 to 5400 inside a wing that is 3000 to 7000 wide: the wing's roof climbs 22° from x 2650 and
    // passes the dormer's underside inside the board on x 4200. The planes' undersides, and the cut on x 4201:
    const wing = (x: number): number => 2800 - 200 * tan(22) - 150 + tan(22) * (x - 2650);
    const own = (y: number): number => 3300 - 150 + tan(5) * (y - 3850);
    const { of } = collected(dormerCase(DORMER_CASES["a narrow dormer inside a wing"] as never));
    const { bands } = sectionView(of, { kind: "section", look: "left", at: 4_201_000 });
    const z = 3204;
    expect(z).toBeGreaterThan(wing(4201));
    const meets = 3850 + (z - 3150) / tan(5);
    const cut = (y: number): boolean => cellsAt(bands, -y, z).some((c) => c.cut && c.key.endsWith(":cheek"));
    expect(own(meets)).toBeCloseTo(z, 6);
    expect([meets - 1, meets + 1, meets + 40, 5700].map(cut)).toEqual([false, true, true, true]);
  });
});

describe("the sloping edge of a floor slab (plan H)", () => {
  // The roof's underside: 1250 at the outer face (y −200), 37° up, less 150. The attic's floor 2570 less its 75 finish.
  const under = (y: number): number => 1250 + tan(37) * (y + 200) - 150;
  const [end, low, high] = [1552, 2350, 2495];
  const full = (high - 1100) / tan(37) - 200;

  it.each(TURNS)("ends at y 1552 under the roof, %s", (_, turn) => {
    const { of } = collected(moved(H, turn));
    const edge = hull(of.solids, (s) => s.kind === "slab" && s.head !== undefined);
    expect(under(end)).toBeCloseTo(2420.23, 2);
    expect(full).toBeCloseTo(1651.23, 2);
    for (const x of [200, 8800])
      for (const back of [false, true]) {
        const y = (v: number): number => (back ? 7000 - v : v);
        const [face, top] = [at(edge, turn(x, y(end))), at(edge, turn(x, y(Math.round(full * 1000) / 1000)))];
        expect(face.low).toBeCloseTo(low, 1);
        expect(face.top).toBeCloseTo(under(end), 1);
        expect(top.top).toBeCloseTo(high, 1);
      }
  });

  it.each([
    ["as written", 0],
    ["turned a quarter", 1],
    ["mirrored", 4],
  ] as const)("is cut by a section across it: an upright end face, then the slope, %s", (_, n) => {
    const turn = (TURNS[n] as (typeof TURNS)[number])[1];
    const [a, b] = [turn(3000, 0), turn(3000, 1000)];
    const flat = a[1] === b[1];
    const view: View = { kind: "section", look: flat ? "up" : "left", at: mm(flat ? a[1] : a[0]) };
    const u = (y: number): number => (flat ? turn(3000, y)[0] : -turn(3000, y)[1]);
    const { bands } = sectionView(collected(moved(H, turn)).of, view);
    const cut = (y: number, z: number): boolean =>
      cellsAt(bands, u(y), z).some((c) => c.cut && c.key === "L3/slab:slab");
    for (const y of [(v: number) => v, (v: number) => 7000 - v]) {
      for (const z of [2351, 2400, 2419]) expect([end - 1, end + 1].map((v) => cut(y(v), z))).toEqual([false, true]);
      const slope = 1600;
      expect([under(slope) - 1, under(slope) + 1].map((z) => cut(y(slope), z))).toEqual([true, false]);
      expect(cut(y(full + 1), high - 0.5)).toBe(true);
    }
  });
});

describe("a roof window", () => {
  // `northLight`: 1000 wide about x 2800; 1600 along a 60° slope is 800 on plan about y 1900. The roof: 2500 at y 0.
  const top = (y: number): number => 2500 + tan(60) * y;

  it.each(TURNS)("has its four corners on the slope, frame and glass, %s", (_, turn) => {
    const { of } = collected(moved(W, turn));
    const part = (name: string) => hull(of.solids, (s) => s.key === `L1/roof:northLight:${name}`);
    const [frame, glass] = [part("frame"), part("glass")];
    for (const [x, y] of [
      [2300, 1500],
      [3300, 1500],
      [3300, 2300],
      [2300, 2300],
    ] as const) {
      const c = at(frame, turn(x, y));
      expect(c.top).toBeCloseTo(top(y), 1);
      expect(c.low).toBeCloseTo(top(y) - 150, 1);
    }
    expect(top(1500)).toBeCloseTo(5098.08, 2);
    expect(top(2300)).toBeCloseTo(6483.72, 2);
    // The frame's 40 mm, halved on plan along the slope.
    for (const [x, y] of [
      [2340, 1520],
      [3260, 1520],
      [3260, 2280],
      [2340, 2280],
    ] as const)
      expect(at(glass, turn(x, y)).top).toBeCloseTo(top(y), 1);
    expect([frame.length, glass.length]).toEqual([8, 4]);
  });

  it("is seen in the slope it stands in and in no other view of the roof", () => {
    const { of } = collected(W);
    const north = sectionView(of, { kind: "elevation", look: "down" }).bands;
    const key = (x: number, z: number) => cellsAt(north, -x, z).map((c) => c.key);
    expect(key(2320, 5800)).toEqual(["L1/roof:northLight:frame"]);
    expect(key(2800, 5800)).toEqual(["L1/roof:northLight:glass"]);
    expect(key(2290, 5800)[0]).toMatch(/^L1\/roof:roof_1/);
    expect(north.flatMap((b) => b.cells).some((c) => c.key.includes("southLight"))).toBe(false);
  });

  it("is cut as a window is, with a thin pen and no fill, in the hole its roof leaves", () => {
    const { bands } = sectionView(collected(W).of, { kind: "section", look: "left", at: 2_800_000 });
    for (const [y, name] of [
      [1510, "frame"],
      [1900, "glass"],
      [2290, "frame"],
    ] as const)
      expect(cellsAt(bands, -y, top(y) - 5)).toMatchObject([
        { cut: true, cls: "secondary", key: `L1/roof:northLight:${name}` },
      ]);
    // Under the pane, 16 thick, and through the hole: nothing is cut.
    expect(cellsAt(bands, -1900, top(1900) - 80).some((c) => c.cut)).toBe(false);
    expect(cellsAt(bands, -1490, top(1490) - 80)).toMatchObject([{ cut: true, cls: "structure" }]);
  });
});

describe("the ray check", () => {
  const views: View[] = (["up", "down", "left", "right"] as const).map((look) => ({ kind: "elevation", look }));
  /** Two sections each way, through what is new: near its middle, and near one end. */
  const sections = (of: CollectedMesh): View[] => {
    const pts = of.solids
      .filter((s) => s.key.includes(":cheek") || (s.kind === "window" && s.whole) || (s.kind === "slab" && s.head))
      .flatMap((s) => s.rings.flat());
    const place = (k: 0 | 1, f: number): number => {
      const v = pts.map((p) => p[k]);
      return Math.round(Math.min(...v) + (Math.max(...v) - Math.min(...v)) * f);
    };
    return [0.037, 0.47].flatMap((f): View[] => [
      { kind: "section", look: "up", at: place(1, f) },
      { kind: "section", look: "left", at: place(0, f) },
    ]);
  };
  const PLANS: Array<readonly [string, string]> = [
    ...["dormer-attic", "gable-attic", "main-and-wing", "window-covered", "window-gable", "window-hip"].map(
      (n) => [n, fixture(n)] as const,
    ),
    ...["window-mono", "window-rotated", "window-wall"].map((n) => [n, fixture(n)] as const),
    ...([1, 4] as const).flatMap((k) => {
      const [name, turn] = TURNS[k] as (typeof TURNS)[number];
      return [
        [`dormer-attic, ${name}`, moved(D, turn)] as const,
        [`gable-attic, ${name}`, moved(H, turn)] as const,
        [`window-gable, ${name}`, moved(W, turn)] as const,
      ];
    }),
    ["a dormer at a wing", dormerCase(DORMER_CASES["a mono-pitch wing"] as never)],
  ];

  it.each(PLANS)(
    "%s: every sight line meets what the 3D preview has there",
    (_, src) => {
      const { scene, of } = collected(src);
      for (const v of [...views, ...sections(of)]) {
        const { bands } = sectionView(of, v);
        const { uniform, aimed } = check(of, v, bands, 60, 1, scene, new Set());
        expect([...uniform.wrong, ...aimed.wrong].slice(0, 3)).toEqual([]);
        expect(uniform.samples + aimed.samples).toBeGreaterThan(500);
      }
    },
    30_000,
  );

  it("finds a board, a pane and a slab's edge that stand wrong or are not there", () => {
    const wrong = (src: string, v: View, spoil: (s: Solid) => Solid[]): number => {
      const { scene, of } = collected(src);
      const { bands } = sectionView({ ...of, solids: of.solids.flatMap(spoil) }, v);
      const { uniform, aimed } = check(of, v, bands, 400, 1, scene, new Set());
      return uniform.wrong.length + aimed.wrong.length;
    };
    const cases = [
      [D, { kind: "elevation", look: "right" }, (s: Solid) => s.key.endsWith(":cheek")],
      [W, { kind: "elevation", look: "down" }, (s: Solid) => s.key.endsWith(":glass")],
      [H, { kind: "section", look: "left", at: 3_000_000 }, (s: Solid) => s.kind === "slab" && s.head !== undefined],
    ] as ReadonlyArray<readonly [string, View, (s: Solid) => boolean]>;
    for (const [src, v, is] of cases) {
      expect(wrong(src, v, (s) => [s])).toBe(0);
      expect(wrong(src, v, (s) => (is(s) ? [] : [s]))).toBeGreaterThan(0);
      const low = (s: Solid): Solid =>
        s.head?.kind === "plane" ? { ...s, head: { ...s.head, z0: s.head.z0 - 40_000, z1: s.head.z1 - 40_000 } } : s;
      expect(wrong(src, v, (s) => (is(s) ? [low(s)] : [s]))).toBeGreaterThan(0);
    }
  }, 30_000);
});

describe("what is left out, and what is said of it", () => {
  const planes = (of: CollectedMesh) => of.solids.filter((s) => s.whole === s.key);

  it("a roof that is left out takes its windows and its dormer's sides with it, and they it not", () => {
    for (const [src, part] of [
      [W, "northLight:glass"],
      [D, "roof_1:cheek"],
    ] as const) {
      const { of } = collected(src);
      const broken = (is: (s: Solid) => boolean): Solid[] =>
        of.solids.map((s) => (is(s) && s.head ? { ...s, head: { ...s.head, to: s.head.from } as Solid["head"] } : s));
      const first = planes(of)[0] as Solid;
      const whole = leftOutOf(broken((s) => s === first));
      const gone = [...(whole?.out ?? [])];
      expect(gone.length).toBe(of.solids.filter((s) => s.whole !== undefined).length);
      expect(whole?.left.map((l) => l.kind)).toEqual(["roof"]);
      expect(whole?.left[0]?.part).toBeUndefined();
      const own = leftOutOf(broken((s) => s.key.endsWith(part)));
      expect([...(own?.out ?? [])].every((s) => s.key.endsWith(part))).toBe(true);
      expect(own?.left.every((l) => l.part)).toBe(true);
      expect(own?.left.length).toBeGreaterThan(0);
    }
  });

  it("where a dormer's sides are drawn and a wing's boards are not, the sheet speaks of the wing's alone", () => {
    const d = draw(dormerCase(DORMER_CASES["a mono-pitch wing"] as never), { kind: "elevation", side: "left" });
    const boards = english(d).filter((n) => n.includes("boards"));
    expect(boards).toEqual(["Not drawn: the boards that close the sides of a wing's eaves (roofs: 1)."]);
    expect(d.svg).toContain("未画封住翼部檐口侧面的板（1 处屋面）。");
  });

  it("a plan with none of the three has nothing of this", () => {
    for (const name of [
      "gable-cottage",
      "veranda",
      "mono-canopy",
      "hip-25",
      "hip-covered",
      "polygon-attic",
      "parapet",
    ]) {
      const r = adaptPlan(fixture(name), { world: WORLD });
      if (!r.ok) throw new Error(r.refusal.code);
      expect(withDetails(collectMesh(r.scene)), name).toBeUndefined();
    }
  });
});

describe("the most a view may take", () => {
  /** `n` gabled houses in a row, each with a roof window. */
  const row = (n: number): string => `plan "Row" { units mm
  level 0 "G" height 2700 {
${Array.from({ length: n }, (_, i) => {
  const x = i * 12000;
  return `    wall id=h${i} exterior thickness 300 { (${x},0) (${x + 9000},0) (${x + 9000},7000) (${x},7000) close }
    room id=r${i} at (${x},0) size 9000x7000
    roof overhang 400 wall h${i} ridge x pitch ${36 + i * 1.5} eaves ${1700 + i * 30}
    roof_window id=w${i} at (${x + 4500},5500) width 800 length 900 roof roof_${i + 1}`;
}).join("\n")}
  }
}`;

  it("over it with the windows and under it without, the roofs are drawn and the windows said not to be", () => {
    const { of, all } = collected(row(4));
    const v: View = { kind: "elevation", look: "down" };
    expect(viewLooks(of.solids, v, MAX_VIEW_LOOKS)).toBeGreaterThan(MAX_VIEW_LOOKS);
    expect(viewLooks((withRoofs(all) as CollectedMesh).solids, v, MAX_VIEW_LOOKS)).toBeLessThanOrEqual(MAX_VIEW_LOOKS);
    const said = english(draw(row(4), { kind: "elevation", side: "top" }));
    expect(said[0]).toBe("Pitched roofs are drawn solid at an assumed thickness of 150 mm, measured upright.");
    expect(said).toContain("Not drawn: roof windows (4).");
    // The ledger gives the reason, and only where there is something to give it for.
    const why = (n: number) =>
      draw(row(n), { kind: "elevation", side: "top" }).assumptions.filter(
        (a) => a.rule === "section-roof-details-over-limit",
      );
    expect(why(4)).toMatchObject([
      { field: "round_roofs", value: { omitted: "too many sloping parts", limit: MAX_VIEW_LOOKS } },
    ]);
    expect(why(1)).toEqual([]);
    expect(said.filter((n) => n.includes("pitched roofs ("))).toEqual([]);
    expect(english(draw(row(1), { kind: "elevation", side: "top" })).filter((n) => /roof window/i.test(n))).toEqual([]);
  }, 30_000);

  it("the count is never below the work done, band by band", () => {
    for (const src of [D, H, W, fixture("window-rotated")]) {
      const { of } = collected(src);
      for (const v of [
        { kind: "elevation", look: "down" },
        { kind: "elevation", look: "right" },
        { kind: "section", look: "left", at: 2_800_000 },
        { kind: "section", look: "up", at: 1_600_000 },
      ] as View[]) {
        const meter: Required<Meter> = { work: 0, bands: [] };
        const counted = footedLooks(of.solids, v, Number.POSITIVE_INFINITY, meter);
        expect(meter.bands.length).toBeGreaterThan(5);
        for (const b of meter.bands) {
          expect(b.events).toBeLessThanOrEqual(b.pairs);
          expect(b.work).toBeLessThanOrEqual(b.counted);
        }
        expect(meter.work).toBeLessThanOrEqual(counted);
      }
    }
  }, 30_000);
});

describe("two solids that share a sloping plane leave no slit between them (card RM9.608)", { timeout: 30_000 }, () => {
  /** The lines of the drawing itself, in mm on the sheet: `[x0, y0, x1, y1]`. */
  const drawn = (svg: string): number[][] =>
    [...svg.matchAll(/<path class="(?:edge|outline)" d="([^"]+)"/g)].flatMap(([, d]) =>
      [...(d as string).matchAll(/M([\d.]+) ([\d.]+)([LHV])([\d.]+)(?: ([\d.]+))?/g)].map((m) => {
        const [x, y, a, b] = [Number(m[1]), Number(m[2]), Number(m[4]), Number(m[5])];
        return [x, y, m[3] === "V" ? x : a, m[3] === "L" ? b : m[3] === "V" ? a : y];
      }),
    );
  // `D`: a dormer up, x 2000 to 6000, over the attic. Its side boards end at the underside of its own roof.
  const variants = [
    [40, 2800, 5],
    [30, 2700, 3],
    [30, 2700, 5],
    [35, 2850, 3],
    [35, 2900, 8],
    [45, 2850, 5],
  ] as const;
  it.each(variants)("main roof %i degrees, dormer eaves %i, dormer roof %i degrees", (pitch, eaves, fall) => {
    const src = D.replace("pitch 40", `pitch ${pitch}`).replace("eaves 2800 pitch 5", `eaves ${eaves} pitch ${fall}`);
    let slopes = 0;
    const upsideDown = TURNS.find(([name]) => name === "mirrored top to bottom")?.[1] as Turn;
    for (const of of [src, moved(src, upsideDown)])
      for (const side of ["left", "right"] as const) {
        const lines = drawn(draw(of, { kind: "elevation", side }).svg);
        const twice = lines.filter((l, n) =>
          lines.slice(n + 1).some((m) => l.every((v, k) => Math.abs(v - (m[k] as number)) < 0.02)),
        );
        expect(twice).toEqual([]);
        // A dot: a line under 0.02 mm long on the sheet.
        expect(
          lines.filter(
            ([a, b, c, d]) => Math.hypot((a as number) - (c as number), (b as number) - (d as number)) < 0.02,
          ),
        ).toEqual([]);
        slopes += lines.filter(([a, b, c, d]) => a !== c && b !== d).length;
      }
    // The roofs themselves are still there: two eaves, two verges and the dormer's own, four times over.
    expect(slopes).toBeGreaterThanOrEqual(28);
  });
});

describe("a slit closed under a very low roof leaves no dot (card RM9.623)", () => {
  // Along a plane that falls 0.3 degrees 2 µm of height is 382 µm of the view, more than a jog may be long.
  const variants = [
    [20, 2850, 0.3],
    [20, 2900, 0.3],
    [40, 2800, 0.2],
  ] as const;
  it.each(variants)("main roof %i degrees, dormer eaves %i, dormer roof %d degrees", (pitch, eaves, fall) => {
    const src = D.replace("pitch 40", `pitch ${pitch}`).replace("eaves 2800 pitch 5", `eaves ${eaves} pitch ${fall}`);
    let level = 0;
    for (const [name, turn] of TURNS) {
      const { of } = collected(moved(src, turn));
      for (const look of ["up", "down", "left", "right"] as const) {
        const { lines: all } = sectionView(of, { kind: "elevation", look });
        // Nor is a sloping line a micrometre high left of the two roundings (card RM9.666): there were eight.
        expect(
          all.filter((l) => l.z0 !== l.z1 && l.u0 !== l.u1 && l.z1 - l.z0 <= 2 && Math.abs(l.u1 - l.u0) < 1000),
          `${name}, ${look}`,
        ).toEqual([]);
        const lines = all.filter((l) => l.z0 === l.z1);
        // Under 1 mm in the house: 0.02 mm on the sheet at 1:50.
        expect(
          lines.filter((l) => l.u1 - l.u0 < 1000),
          `${name}, ${look}`,
        ).toEqual([]);
        level += lines.length;
      }
    }
    // The eaves, ridges, sills and floors are still there.
    expect(level).toBeGreaterThan(8 * 20);
  });

  it("a real line whose ends are a micrometre apart in height stays", () => {
    // A roof turned 10 degrees: its eaves are nearly 12 m long, and run on a slit's height in a band that moves.
    const r = adaptPlan(fixture("hip-10"), { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.code);
    const of = withRoofs(collectMesh(r.scene)) as CollectedMesh;
    for (const look of ["up", "right"] as const) {
      const { lines } = sectionView(of, { kind: "elevation", look });
      const level = lines.filter((l) => l.z1 - l.z0 <= 2 && l.u1 - l.u0 > 2_000_000);
      expect(level.length, look).toBeGreaterThan(1);
    }
  });
});

describe("the slits of one band (card RM9.608)", () => {
  it("says what each closing passed over, at the foot and at the top (card RM9.623)", () => {
    const row = (...us: Array<[number, number]>) => us.map(([u0, u1], solid) => ({ u0, u1, solid, face: null }));
    const { shut } = closeSlits(
      row([0, 500], [501, 502], [503, 900], [1000, 1100]),
      row([100, 600], [601, 602], [603, 1000], [1100, 1200]),
      100,
    );
    expect(shut).toEqual({ foot: [[500, 503]], top: [[600, 603]] });
  });
  // Every side moves 100 µm along the view while it rises 100: a cell is as high as it is wide.
  const cells = (...us: Array<[number, number]>) => {
    const pieces = us.map(([u0, u1], solid) => ({ u0, u1, solid, face: null }));
    return closeSlits(
      pieces,
      pieces.map((p) => ({ ...p, u0: p.u0 + 100, u1: p.u1 + 100 })),
      100,
    ).pieces.map(({ u0, u1, solid }) => [u0, u1, solid]);
  };
  it("a cell or a gap 2 µm high goes, and one of 3 stays", () => {
    expect(cells([0, 500], [502, 900])).toEqual([
      [0, 500, 0],
      [500, 900, 1],
    ]);
    expect(cells([0, 500], [500, 502], [502, 900])).toEqual([
      [0, 500, 0],
      [500, 900, 2],
    ]);
    expect(cells([0, 500], [503, 900])).toEqual([
      [0, 500, 0],
      [503, 900, 1],
    ]);
    expect(cells([0, 500], [500, 503], [503, 900])).toHaveLength(3);
  });
  it("thin cells in a row, with gaps between them or not, leave nothing open", () => {
    for (const row of [
      [
        [0, 500],
        [500, 502],
        [502, 504],
        [504, 900],
      ],
      [
        [0, 500],
        [501, 502],
        [503, 504],
        [505, 900],
      ],
      [
        [0, 500],
        [500, 502],
        [502, 504],
        [504, 506],
        [506, 508],
        [508, 510],
        [510, 900],
      ],
      [
        [0, 500],
        [501, 503],
        [503, 900],
      ],
    ] as Array<Array<[number, number]>>) {
      const left = cells(...row);
      expect([left[0]?.[0], left[left.length - 1]?.[1]]).toEqual([0, 900]);
      left.slice(1).forEach(([u0], n) => {
        expect(u0).toBe(left[n]?.[1]);
      });
    }
  });
  it("sky wider than a slit stays, with a thin cell beside it or not", () => {
    expect(cells([0, 500], [500, 502], [600, 900])).toEqual([
      [0, 500, 0],
      [600, 900, 2],
    ]);
    expect(cells([0, 500], [600, 602], [602, 900])).toEqual([
      [0, 500, 0],
      [600, 900, 2],
    ]);
    expect(cells([0, 500], [600, 900])).toEqual([
      [0, 500, 0],
      [600, 900, 1],
    ]);
  });
});
