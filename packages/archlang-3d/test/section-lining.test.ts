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

  const jambs = ["east", "west", "south", "north"].flatMap((look) => [2660, 3340].map((jamb) => ({ look, jamb })));
  it.each(jambs)("cuts the lining and frame on the same side of the $jamb mm jamb looking $look", ({ look, jamb }) => {
    const turned = look === "south" || look === "north";
    // From the viewer the near jamb belongs to the uncut roof, the far one to the opening.
    const forward = look === "east" || look === "south";
    for (const x of [jamb - 1, jamb, jamb + 1]) {
      const cut = forward ? x > 2660 && x <= 3340 : x >= 2660 && x < 3340;
      const d = draw(house(`${ACROSS.replaceAll("3000,", `${x},`)} ${look}`, WINDOW, undefined, turned));
      expect(segs(d.svg, "cut-secondary").length > 0, String(x)).toBe(cut);
      const lines = lining(d, -550, -200);
      expect(lines, String(x)).toHaveLength(cut ? 5 : 2);
      expect(ofLining(d).some((a) => a.rule === "section-roof-window-reveal-default")).toBe(cut);
      if (!cut) {
        same(lines, [
          [150, 2400, 3000, inner(3000)],
          [3000, inner(3000), 5850, 2400],
        ]);
      }
    }
  });

  it.each([
    { look: "east", x: 2260, cut: false },
    { look: "east", x: 2940, cut: true },
    { look: "west", x: 2260, cut: true },
    { look: "west", x: 2940, cut: false },
  ])("cuts a wing roof's lining with the frame at x=$x looking $look", ({ look, x, cut }) => {
    const fixture = readFileSync(new URL("./fixtures/roofs/main-and-wing.arch", import.meta.url), "utf8");
    const window = "roof_window id=rw at (2600,5200) width 680 length 1000";
    const main = fixture
      .slice(0, fixture.indexOf("  level 3"))
      .replace("roof overhang 350", `${window}\n    roof overhang 400`);
    const section = `section A (${x},-2000)->(${x},14000) look ${look}`;
    const d = draw(`${main.replace("north up", section)} }`);
    // Only the roof window contributes sloping frame edges. The wall windows stand upright.
    const frame = segs(d.svg, "cut-secondary").filter(([a, b, c, e]) => a !== c && b !== e);
    expect(frame).toHaveLength(cut ? 2 : 0);
    // The flat collar and two slopes are joined. A cut splits one slope and adds two sides.
    const lines = lining(d, 3790, -250);
    expect(lines, String(x)).toHaveLength(cut ? 6 : 3);
    expect(ofLining(d).some((a) => a.rule === "section-roof-window-reveal-default")).toBe(cut);
    const centre = look === "east" ? 5200 : 2 * 8170 - 5200;
    expect(lines.some(([a, , b]) => a < centre && centre < b)).toBe(!cut);
  });

  // RM9.765. The wing leaves a sideways rise of 1.21 µm in 10 m on the rounded main plane.
  // Looking west the cut includes x=4410 and excludes x=5090. Looking east reverses the two.
  // Swapping both plan axes puts the same two jambs at y=4410 and y=5090 looking north.
  it.each([
    { look: "west", at: 4410, cut: true },
    { look: "west", at: 5090, cut: false },
    { look: "east", at: 4410, cut: false },
    { look: "east", at: 5090, cut: true },
    { look: "north", at: 4410, cut: true },
    { look: "north", at: 5090, cut: false },
  ])("follows the jamb of the clipped 42 degree roof at $at mm looking $look", ({ look, at, cut }) => {
    const wing = `plan "Wing" {
      section A (${at},-2000)->(${at},14000) look ${look}
      level 2 height 2570 slab 250 clear 2240 {
        wall id=main exterior thickness 420 { (4000,4400) (11500,4400) (11500,11940) (4000,11940) close }
        wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }
        roof overhang 400 wall main ridge x pitch 42 eaves 1250 ceiling 1340 flat 2240
        roof overhang 400 wall wing ridge y pitch 22 eaves 2553 ceiling 2100 flat 2240
        roof_window id=rw at (4750,5200) width 680 length 1000
      }
    }`;
    const d = draw(
      look === "north"
        ? wing
            .replaceAll(/\((-?\d+),(-?\d+)\)/g, "($2,$1)")
            .replaceAll("wall main ridge x", "wall main ridge y")
            .replaceAll("wall wing ridge y", "wall wing ridge x")
        : wing,
    );
    expect(segs(d.svg, "cut-secondary")).toHaveLength(cut ? 2 : 0);
    const lines = lining(d, 3790, -250);
    // Only the west view reverses the horizontal axis. The lower side meets the slope, the upper side the collar.
    const alongSlope = look === "west" ? lines.map(([a, b, c, e]): Seg => [16340 - c, e, 16340 - a, b]) : lines;
    const pitch = (42 * Math.PI) / 180;
    const t = Math.tan(pitch);
    const collar = 4610 + 900 / t;
    const sill = 5200 - 500 * Math.cos(pitch);
    const head = 5200 + 500 * Math.cos(pitch);
    const under = (y: number) => 1250 - 150 + (y - 4190) * t;
    const inner = (y: number) => 1340 + (y - 4610) * t;
    const low = sill + ((under(sill) - inner(sill)) * t) / (1 + t * t);
    const high = head + (under(head) - 2240) * t;
    const want: Seg[] = [
      [4610, 1340, cut ? low : collar, cut ? inner(low) : 2240],
      [cut ? high : collar, 2240, 16340 - collar, 2240],
      [16340 - collar, 2240, 11730, 1340],
    ];
    if (cut) want.push([sill, under(sill), low, inner(low)], [head, under(head), high, 2240]);
    same(alongSlope, want);
    expect(ofLining(d).some((a) => a.rule === "section-roof-window-reveal-default")).toBe(cut);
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

  it.each(["north", "south"])("opens a lining in the roof thickness only at a cut frame looking %s", (look) => {
    // At 60 degrees the 1180 mm frame projects to 590 mm. The lining lies inside the 150 mm roof.
    for (const y of [1205, 1795]) {
      const cut = look === "north" ? y === 1205 : y === 1795;
      const src = house(along(y).replace("north", look), WINDOW, "ceiling 3050").replace("pitch 26", "pitch 60");
      const d = draw(src);
      expect(segs(d.svg, "cut-secondary").length > 0, String(y)).toBe(cut);
      const z = 3050 + (y - 150) * Math.sqrt(3);
      const x = look === "north" ? 3000 : 5000;
      same(
        lining(d, -550, -200),
        cut
          ? [
              [150, z, x - 340, z],
              [x + 340, z, 7850, z],
            ]
          : [[150, z, 7850, z]],
      );
    }
  });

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

describe("what stands in the way of an opening (review of #2387)", () => {
  const T37 = Math.tan((37 * Math.PI) / 180);
  const two = (cut: string, hatch: string, more = ""): string => `plan "Two" { units mm
    ${cut}
    level 0 "G" height 2570 {
      wall id=w exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      room id=r at (200,200) size 8600x6600
      roof overhang 400 ridge x pitch 37 eaves 1250 ceiling 1150 flat 2240
      ${more} }
    level 1 "Attic" height 1500 slab 220 { room id=a at (200,1700) size 8600x3600 ${hatch} } }`;
  const opening = (a: number, b: number): Seg[] => [
    [200, 2240, a, 2240],
    [b, 2240, 8800, 2240],
    [a, 2240, a, 2350],
    [b, 2240, b, 2350],
  ];

  it.each([
    ["a polygon", "void id=v polygon (3000,3000) (4400,3000) (4400,3400) (3700,3400) (3700,3900) (3000,3900)", 4400],
    ["two that touch", "void id=v at (3000,3000) size 700x900 void id=u at (3700,3000) size 500x900", 4200],
    ["two that overlap", "void id=v at (3000,3000) size 700x900 void id=u at (3400,3100) size 1100x700", 4500],
  ])("%s of a void is one opening, with no side inside it", (_, hatch, to) => {
    const d = draw(two("section A (-1000,3300)->(10000,3300) look north", hatch));
    same(lining(d, -600, -200), opening(3000, to));
  });

  it("a window half over the attic floor opens the lining as far as that floor's edge", () => {
    const d = draw(
      two("section A (2000,-1000)->(2000,8000) look east", "", "roof_window id=rw at (2000,1500) width 680 length 900"),
    );
    const sill = 1500 - (900 * Math.cos(Math.atan(T37))) / 2;
    const [from, slope] = [1250 + (sill + 200) * T37 - 150, (y: number): number => 1150 + (y - 200) * T37];
    const y = sill + ((from - slope(sill)) * T37) / (1 + T37 * T37);
    const [flat, edge] = [200 + 1090 / T37, 1700 + 110 * T37];
    same(lining(d, -600, -200), [
      [200, 1150, y, slope(y)],
      [sill, from, y, slope(y)],
      [1700, 2350, edge, 2240],
      [edge, 2240, 7000 - flat, 2240],
      [7000 - flat, 2240, 6800, 1150],
    ]);
    expect(ofLining(d).map((a) => a.rule)).toEqual(["section-roof-lining-line", "section-roof-window-reveal-default"]);
  });

  it.each([
    [200, 2460, 2660],
    [3340, 5460, 3340],
  ])("a floor from x %i, %i long, that ends flush with a window's side leaves that side", (from, long, at) => {
    const window = "roof_window id=rw at (3000,1800) width 680 length 900";
    const src = two("section A (-1000,1800)->(10000,1800) look north", "", window);
    const d = draw(src.replace("at (200,1700) size 8600x3600", `at (${from},1700) size ${long}x3600`));
    const top = 1250 + 2000 * T37 - 150;
    const other = 6000 - at;
    same(lining(d, -600, -200), [
      [200, 2240, 2660, 2240],
      [3340, 2240, 8800, 2240],
      [other, 2240, other, top],
      // The floor's edge, from 2350 to 2570, is the cut's own line there.
      [at, 2240, at, 2350],
      [at, 2570, at, top],
    ]);
  });

  it("a wall across the way bounds the opening and closes nothing", () => {
    const half = (1180 * COS) / 2;
    const wall = "wall id=p partition thickness 100 { (150,2100) (7850,2100) }";
    const d = draw(house("section A (3000,-2000)->(3000,8000) look east", `${WINDOW}\n${wall}`));
    const head = outer(1500 + half) - 150;
    same(lining(d, -550, -200), [
      [150, 2400, ...landing(1500 - half)],
      [1500 - half, outer(1500 - half) - 150, ...landing(1500 - half)],
      [1500 + half, head, 2050, head - (550 - half) / TAN],
      [2150, inner(2150), 3000, inner(3000)],
      [3000, inner(3000), 5850, 2400],
    ]);
  });

  it.each([
    [2610, 2560, 3340, 3340],
    [2700, 2650, 3340, 3340],
    [3390, 2660, 3440, 2660],
    [3300, 2660, 3350, 2660],
  ])("a wall centred on x %i, flush with a side or over it, leaves the other side", (x, a, b, side) => {
    const wall = `wall id=p partition thickness 100 { (${x},150) (${x},5850) }`;
    const d = draw(house("section A (-1000,1500)->(9000,1500) look north", `${WINDOW}\n${wall}`));
    const z = inner(1500);
    same(lining(d, -550, -200), [
      [150, z, a, z],
      [b, z, 7850, z],
      [side, z, side, outer(1500) - 150],
    ]);
  });
});

describe("other roofs", () => {
  const roof = (name: string, cut: string): string =>
    readFileSync(new URL(`./fixtures/roofs/${name}.arch`, import.meta.url), "utf8").replace(
      "units mm",
      `units mm\n  section A ${cut} look north`,
    );

  it("a dormer's own lining is joined to the main one by its two sides", () => {
    const low = 1500 + 450 * Math.tan((40 * Math.PI) / 180);
    same(lining(draw(roof("dormer-attic", "(-1000,600)->(10000,600)")), -650, -200), [
      [150, low, 2000, low],
      [6000, low, 8850, low],
      [2000, 2400, 6000, 2400],
      [2000, low, 2000, 2400],
      [6000, low, 6000, 2400],
    ]);
  });

  it("a dormer's side boards are not the roof's thickness; one with no lining is told of", () => {
    const cut = roof("dormer-attic", "(-1000,600)->(10000,600)");
    const low = cut.replace("pitch 5 ceiling 2400", "pitch 5 ceiling 2350");
    const bare = cut.replace("pitch 5 ceiling 2400", "pitch 5");
    expect(new Set([cut, low, bare]).size).toBe(3);
    for (const src of [cut, low]) expect(ofLining(draw(src)).map((a) => a.rule)).toEqual(["section-roof-lining-line"]);
    expect(ofLining(draw(bare)).map((a) => a.rule)).toEqual([
      "section-roof-lining-line",
      "section-roof-lining-dormer-open",
    ]);
    // Cut beside the dormer, the lining is whole.
    const past = bare.replace("(-1000,600)->(10000,600) look north", "(1000,-1000)->(1000,8000) look east");
    expect(ofLining(draw(past)).map((a) => a.rule)).toEqual(["section-roof-lining-line"]);
  });

  it("so is a wing's, where it stands above the main one", () => {
    const main = 1340 + 390 * Math.tan((37 * Math.PI) / 180);
    const t = Math.tan((20 * Math.PI) / 180);
    const side = 2100 - 210 * t;
    same(lining(draw(roof("main-and-wing", "(-1000,5000)->(13000,5000)")), -610, -250), [
      [210, main, 4320, main],
      [4480, main, 5900, main],
      [5900, main, 5900, side],
      [5900, side, 6110 + 140 / t, 2240],
      [6110 + 140 / t, 2240, 11_290 - 140 / t, 2240],
      [11_290 - 140 / t, 2240, 11_290, 2100],
    ]);
  });

  it("a single pitch is one line, opened by its window", () => {
    const t = Math.tan((20 * Math.PI) / 180);
    const half = (1180 * Math.cos((20 * Math.PI) / 180)) / 2;
    const [face, line] = [(y: number) => 2600 + (6150 - y) * t, (y: number) => 2400 + (5850 - y) * t];
    const down = (y: number): [number, number] => {
      const to = y - ((face(y) - 150 - line(y)) * t) / (1 + t * t);
      return [to, line(to)];
    };
    const src = house("section A (3000,-2000)->(3000,8000) look east", WINDOW).replace(
      "ridge x pitch 26",
      "rise up pitch 20",
    );
    const [head, sill] = [1500 - half, 1500 + half];
    same(lining(draw(src), -550, -200), [
      [150, line(150), ...down(head)],
      [...down(sill), 5850, 2400],
      [...down(head), head, face(head) - 150],
      [...down(sill), sill, face(sill) - 150],
    ]);
  });
});

describe("the ledger", () => {
  it("says where the lining is higher than the roof's underside as drawn", () => {
    const cut = "section A (-1000,1500)->(9000,1500) look north";
    const rows = (ceiling: string) =>
      draw(house(cut, "", ceiling)).assumptions.filter((a) => a.rule === "section-roof-lining-in-roof");
    expect(rows("ceiling 2650")).toMatchObject([{ value: { roofs: ["L0/roof_1"], drawn_thickness_mm: 150 } }]);
    expect(rows("ceiling 2400")).toEqual([]);
  });

  it("the frame's row says no reveal is built only where the sheet draws none", () => {
    const frame = (cut: string) =>
      draw(house(cut, WINDOW)).assumptions.find((a) => a.rule === "roof-window-frame-default")?.value;
    expect(frame("section A (3000,-2000)->(3000,8000) look east")).not.toHaveProperty("reveal");
    expect(frame("section A (6000,-2000)->(6000,8000) look east")).toHaveProperty("reveal", "not modelled");
    // With a second window beyond the cut, the row says which reveals are drawn.
    const second = `${WINDOW}\nroof_window id=far at (6000,4500) width 680 length 1180`;
    const both = draw(house("section A (-1000,1500)->(9000,1500) look north", second)).assumptions;
    expect(both.find((a) => a.rule === "roof-window-frame-default")?.value).toHaveProperty("reveal", {
      drawn: ["L0/rw"],
      others: "not modelled",
    });
  });

  it("the lining of one storey leaves the row of another's, whose roof has the same id", () => {
    const wing = (
      id: string,
      x: number,
    ): string => `wall id=${id} exterior thickness 300 { (${x},0) (${x + 4000},0) (${x + 4000},6000) (${x},6000) close }
      room id=r${id} at (${x + 150},150) size 3700x5700`;
    const src = (cut: number): string => `plan "Ids" { units mm
      section A (${cut},-2000)->(${cut},8000) look east
      level 0 "G" height 2600 { ${wing("a", 0)} ${wing("b", 8000)}
        roof overhang 200 wall b ridge x pitch 26 eaves 2600 ceiling 2400 }
      level 1 "U" height 2600 { ${wing("c", 0)}
        roof overhang 200 wall c ridge x pitch 26 eaves 2600 ceiling 2400 } }`;
    for (const [cut, drawn] of [
      [10_000, "L0/roof_1"],
      [2000, "L1/roof_1"],
    ] as const) {
      const d = draw(src(cut));
      expect(d.assumptions.filter((a) => a.rule === "roof-lining-not-shown")).toHaveLength(1);
      expect(ofLining(d)).toMatchObject([{ value: { roofs: [drawn] } }]);
    }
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
