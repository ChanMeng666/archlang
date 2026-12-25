/**
 * The lining under a pitched roof, and the sides of what opens it, in a section (card RM9.315). The figures are worked
 * out by hand from what each plan writes; the sheet is read back in millimetres from its own cut lines.
 */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type DrawnView, drawView, MAX_VIEW_LOOKS, type ViewAsk } from "../src/index.js";
import { WORLD } from "./corpus.js";

const counted = vi.hoisted(() => ({ as: undefined as number | undefined }));
afterEach(() => {
  counted.as = undefined;
});
vi.mock("../src/section/envelope.js", async (original) => {
  const real = await original<typeof import("../src/section/envelope.js")>();
  return { ...real, viewLooks: (...a: Parameters<typeof real.viewLooks>) => counted.as ?? real.viewLooks(...a) };
});

const TAN = Math.tan((26 * Math.PI) / 180);
const COS = Math.cos((26 * Math.PI) / 180);

function draw(src: string, ask: ViewAsk = { kind: "section" }): DrawnView {
  const d = drawView(src, ask, { world: WORLD });
  if (!d.ok) throw new Error(`${d.refusal.code}: ${d.refusal.message}`);
  return d;
}
type Seg = [number, number, number, number];
function segs(svg: string, name: string): Seg[] {
  const d = new RegExp(`class="${name}" d="([^"]*)"`).exec(svg)?.[1] ?? "";
  const out: Seg[] = [];
  let [x, y] = [0, 0];
  for (const [, c, a, b] of d.matchAll(/([MLHV])(-?[\d.]+)(?: (-?[\d.]+))?/g)) {
    const [p, q] = c === "H" ? [Number(a), y] : c === "V" ? [x, Number(a)] : [Number(a), Number(b)];
    if (c !== "M") out.push([x, y, p, q]);
    [x, y] = [p, q];
  }
  return out;
}
/** The lining's lines in mm, each from its lesser end: `u` from the cut's left end, `z` from its lowest line at `foot`. */
function lining(d: DrawnView, left: number, foot: number): Seg[] {
  const cut = segs(d.svg, "cut");
  const by = Number(d.sheet.scale.slice(2));
  const x0 = Math.min(...cut.flatMap((s) => [s[0], s[2]]));
  const y1 = Math.max(...cut.flatMap((s) => [s[1], s[3]]));
  return segs(d.svg, "lining").map(([a, b, c, e]) => {
    const [p, q] = [
      [left + (a - x0) * by, foot + (y1 - b) * by],
      [left + (c - x0) * by, foot + (y1 - e) * by],
    ] as const;
    return p[0] < q[0] - 0.1 || (p[0] <= q[0] + 0.1 && p[1] < q[1]) ? [...p, ...q] : [...q, ...p];
  });
}
/** Whether the lines are these and no others, to 0.2 mm: a sheet's figures are 0.05 mm of the building. */
function same(found: readonly Seg[], want: readonly Seg[]): void {
  const sorted = (s: readonly Seg[]): Seg[] =>
    [...s].sort((a, b) => Math.round(a[0] - b[0]) || Math.round(a[1] - b[1]) || a[2] - b[2]);
  const [f, w] = [sorted(found), sorted(want)];
  const text = JSON.stringify(f.map((s) => s.map((v) => Math.round(v * 10) / 10)));
  expect(f.length, text).toBe(w.length);
  f.forEach((s, i) => {
    s.forEach((v, k) => {
      expect(Math.abs(v - (w[i] as Seg)[k]!), `${text} line ${i}`).toBeLessThan(0.2);
    });
  });
}
const ofLining = (d: DrawnView) => d.assumptions.filter((a) => /^section-roof-(lining|window-reveal)/.test(a.rule));

/** One storey, 8 by 6 m, a 26 degree gable over it; `cut` a section, `turned` the same with x and y swapped. */
const house = (cut: string, more = "", ceiling = "ceiling 2400", turned = false): string => {
  const src = `plan "House" { units mm
    ${cut}
    level 0 "G" height 2600 {
      wall id=w exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      room id=r at (150,150) size 7700x5700
      roof overhang 400 ridge x pitch 26 eaves 2600 ${ceiling}
      ${more} } }`;
  return turned
    ? src
        .replace(/\((-?\d+),(-?\d+)\)/g, "($2,$1)")
        .replace("7700x5700", "5700x7700")
        .replace("ridge x", "ridge y")
    : src;
};
const WINDOW = "roof_window id=rw at (3000,1500) width 680 length 1180";
/** The outer face and the lining at `y`, on the slope up from y −150. */
const outer = (y: number): number => 2600 + (y + 150) * TAN;
const inner = (y: number): number => 2400 + (y - 150) * TAN;
/** Where the line square to the slope from the room side of the roof at `y` meets the lining. */
const landing = (y: number): [number, number] => {
  const at = y + (outer(y) - 150 - inner(y)) * COS * COS * TAN;
  return [at, inner(at)];
};

describe("a section across the ridge", () => {
  const half = (1180 * COS) / 2;
  const [sill, head] = [1500 - half, 1500 + half];
  const ACROSS = "section A (3000,-2000)->(3000,8000) look";

  it.each([
    ["looking down the ridge", house(`${ACROSS} east`, WINDOW)],
    ["the plan turned", house(`${ACROSS.replace(/$/, "")} south`, WINDOW, undefined, true)],
  ])("the window's sides are square to the slope and end on the lining, %s", (_, src) => {
    const d = draw(src);
    expect(2 * half).toBeCloseTo(1060.58, 2);
    expect(outer(1500) - outer(sill)).toBeCloseTo(258.64, 2);
    const [low, high] = [landing(sill), landing(head)];
    const u = lining(d, -550, -200);
    // A sheet seen the other way runs the other way: read from its right-hand end it is the same.
    const mirrored = u.some((s) => s[0] > 4000 && Math.abs(s[2] - s[0]) < 200);
    const flip = ([a, b, c, e]: Seg): Seg => {
      const [p, q] = [6000 - c, 6000 - a];
      return [p, e, q, b];
    };
    same(mirrored ? u.map(flip) : u, [
      [150, 2400, ...low],
      [...high, 3000, inner(3000)],
      [3000, inner(3000), 5850, 2400],
      [sill, outer(sill) - 150, ...low],
      [head, outer(head) - 150, ...high],
    ]);
    expect(ofLining(d).map((a) => a.rule)).toEqual(["section-roof-lining-line", "section-roof-window-reveal-default"]);
    expect(d.notes.map((n) => n.en)).toContain("The sides of a roof window's opening are assumed square to the slope.");
  });

  it("the upper side goes down to a level collar where the window reaches over it", () => {
    const d = draw(house(`${ACROSS} east`, WINDOW, "ceiling 2400 flat 3000"));
    const collar = 150 + 600 / TAN;
    const from = outer(head) - 150;
    const low = landing(sill);
    const high = [head + (from - 3000) * TAN, 3000] as const;
    same(lining(d, -550, -200), [
      [150, 2400, ...low],
      [...high, 6000 - collar, 3000],
      [6000 - collar, 3000, 5850, 2400],
      [sill, outer(sill) - 150, ...low],
      [head, from, ...high],
    ]);
  });

  it("with no window, or cut beside it, the lining is unbroken", () => {
    const want: Seg[] = [
      [150, 2400, 3000, inner(3000)],
      [3000, inner(3000), 5850, 2400],
    ];
    same(lining(draw(house(`${ACROSS} east`)), -550, -200), want);
    same(lining(draw(house(`${ACROSS.replaceAll("3000,", "5000,")} east`, WINDOW)), -550, -200), want);
  });
});

describe("a section along the slope's level line", () => {
  const along = (y: number): string => `section A (-1000,${y})->(9000,${y}) look north`;
  const half = (1180 * COS) / 2;
  /** The height at which the side through the roof's underside at `y0` meets the cut at `y`. */
  const crossing = (y0: number, y: number): number => outer(y0) - 150 - (y - y0) / TAN;

  it("through the window: its two sides are plumb and the lining stops at each", () => {
    const z = inner(1500);
    same(lining(draw(house(along(1500), WINDOW)), -550, -200), [
      [150, z, 2660, z],
      [3340, z, 7850, z],
      [2660, z, 2660, outer(1500) - 150],
      [3340, z, 3340, outer(1500) - 150],
    ]);
  });

  it("past its head: the opening shows closed over, by the upper side", () => {
    const [y, z] = [2060, inner(2060)];
    const top = crossing(1500 + half, y);
    same(lining(draw(house(along(y), WINDOW)), -550, -200), [
      [150, z, 2660, z],
      [3340, z, 7850, z],
      [2660, z, 2660, top],
      [3340, z, 3340, top],
      [2660, top, 3340, top],
    ]);
  });

  it("just over its sill: the lower side shuts it off above an unbroken lining", () => {
    const [y, z] = [990, inner(990)];
    const foot = crossing(1500 - half, y);
    same(lining(draw(house(along(y), WINDOW)), -550, -200), [
      [150, z, 7850, z],
      [2660, foot, 3340, foot],
      [2660, foot, 2660, outer(y) - 150],
      [3340, foot, 3340, outer(y) - 150],
    ]);
  });

  it("a partition up to the roof interrupts it", () => {
    const z = inner(1500);
    const wall = "wall id=p partition thickness 100 { (5000,150) (5000,5850) }";
    same(lining(draw(house(along(1500), wall)), -550, -200), [
      [150, z, 4950, z],
      [5050, z, 7850, z],
    ]);
  });
});

describe("two storeys", () => {
  const plan = (
    cut: string,
    more = "",
    hatch = "void id=v at (3000,3000) size 700x900",
  ): string => `plan "Two" { units mm
    ${cut}
    level 0 "G" height 2570 {
      wall id=w exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      room id=r at (200,200) size 8600x6600
      roof overhang 400 ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240
      ${more} }
    level 1 "Attic" height 1500 slab 220 { room id=a at (200,1700) size 8600x3600 ${hatch} } }`;
  const along = (y: number): string => `section A (-1000,${y})->(10000,${y}) look north`;

  it("a hatch in the attic floor opens the level lining, its sides down from the slab", () => {
    same(lining(draw(plan(along(3300))), -600, -200), [
      [200, 2240, 3000, 2240],
      [3700, 2240, 8800, 2240],
      [3000, 2240, 3000, 2350],
      [3700, 2240, 3700, 2350],
    ]);
    same(lining(draw(plan(along(4200))), -600, -200), [[200, 2240, 8800, 2240]]);
  });

  it("a window the attic floor cuts off from the lining opens nothing, and the ledger says so", () => {
    const d = draw(plan(along(1700), "roof_window id=rw at (2000,1500) width 680 length 900", ""));
    same(lining(d, -600, -200), [[200, 2240, 8800, 2240]]);
    expect(ofLining(d)).toMatchObject([
      { rule: "section-roof-lining-line" },
      { rule: "section-roof-window-reveal-barred", value: { windows: ["L0/rw"] } },
    ]);
  });

  it("a chimney goes up through it: no line in the flue", () => {
    const src = readFileSync(new URL("./fixtures/roofs/gable-attic.arch", import.meta.url), "utf8");
    const d = draw(src.replace("north up", "north up\n  section A (-1000,4500)->(10000,4500) look north"));
    const z = 2240;
    same(lining(d, -600, -250), [
      [200, z, 4140, z],
      [4860, z, 8800, z],
    ]);
  });
});

describe("what stays as it was", () => {
  it("a roof with no lining, and an elevation of one with it", () => {
    const cut = "section A (3000,-2000)->(3000,8000) look east";
    const [bare, side] = [draw(house(cut, WINDOW, "")), draw(house(cut, WINDOW), { kind: "elevation", side: "left" })];
    for (const d of [bare, side]) {
      expect(d.svg).not.toContain("lining");
      expect(ofLining(d)).toEqual([]);
    }
    // The preview's own row stands on a sheet that draws none, and goes on the one that does.
    const told = (d: DrawnView): number => d.assumptions.filter((a) => a.rule === "roof-lining-not-shown").length;
    expect([told(side), told(draw(house(cut, WINDOW)))]).toEqual([1, 0]);
  });

  it("past the view's limit the sheet is drawn without the lining and says so", () => {
    counted.as = MAX_VIEW_LOOKS;
    const d = draw(house("section A (3000,-2000)->(3000,8000) look east", WINDOW));
    expect(segs(d.svg, "lining")).toEqual([]);
    expect(ofLining(d)).toMatchObject([{ rule: "section-roof-lining-over-limit", value: { limit: MAX_VIEW_LOOKS } }]);
    expect(d.notes.map((n) => n.en)).toContain("This view has too many parts for the roof lining to be drawn.");
  });
});
