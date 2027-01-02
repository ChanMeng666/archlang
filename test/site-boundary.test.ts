/**
 * The `site { … boundary … }` lot line.
 *
 * `site` is otherwise a block that draws NOTHING and moves nothing, and that law
 * is pinned by `test/site.test.ts`. `boundary` is the first field that breaks it — it
 * draws a property line and it grows the page — so the first thing this suite establishes
 * is that the law still holds for every `site` block that does not use it.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan } from "../src/index.js";
import { format } from "../src/format.js";

const BOX = `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }`;
const ROOM = `  room id=r1 at (0,0) size 8000x5000 label "Hall" uses living`;

const plan = (site: string, body = `${BOX}\n${ROOM}`): string =>
  `plan "Lot" {\n  units mm\n  north up\n${site}${body}\n}\n`;

const errorsOf = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");

const LOT = `  site {\n    street south\n    boundary (-4000,-4000) (14000,-4000) (14000,11000) (-4000,11000)\n  }\n`;
const NO_LOT = `  site {\n    street south\n  }\n`;

// ---------------------------------------------------------------------------
// 1 — the draws-nothing law is intact
// ---------------------------------------------------------------------------

describe("site boundary — a `site` without one still draws and describes exactly as before", () => {
  it("adding `street`/`hemisphere` alone changes not one byte of the SVG", () => {
    const without = compile(plan(""), { noCache: true }).svg;
    const with_ = compile(plan(NO_LOT), { noCache: true }).svg;
    expect(with_).toBe(without);
  });

  it("…and reports no lot facts", () => {
    const s = describePlan(plan(NO_LOT));
    expect(s.site).toBeDefined();
    expect(s.site!).not.toHaveProperty("lot_area_m2");
    expect(s.site!).not.toHaveProperty("lot_bbox");
  });

  it("the five direction names are untouched by a boundary", () => {
    const a = describePlan(plan(NO_LOT)).site!;
    const b = describePlan(plan(LOT)).site!;
    for (const k of ["street", "back", "equator_side", "sunrise_side", "sunset_side", "hemisphere"] as const) {
      expect(b[k], k).toBe(a[k]);
    }
  });
});

// ---------------------------------------------------------------------------
// 2 — it draws, as a property line
// ---------------------------------------------------------------------------

describe("site boundary — the drawing", () => {
  it("lands on the C-PROP CAD layer", () => {
    expect(compile(plan(LOT), { noCache: true }).svg).toContain('<g id="C-PROP"');
    expect(compile(plan(NO_LOT), { noCache: true }).svg).not.toContain("C-PROP");
  });

  it("draws as a dash-DOT line, not as a plain dash", () => {
    const svg = compile(plan(LOT), { noCache: true }).svg;
    const group = /<g id="C-PROP"[\s\S]*?<\/g>/.exec(svg)![0];
    const dash = /stroke-dasharray="([^"]+)"/.exec(group)![1]!;
    // The `center` line type resolves to a four-number long-short-short pattern; a plain
    // `dashed` would be two. That difference IS the property-line convention.
    expect(dash.split(" ")).toHaveLength(4);
  });

  it("every other drawn layer is byte-identical — the lot line is purely additive", () => {
    // Taken on a `paper` plan, where the render sizes come from the SHEET, so nothing
    // rescales and the claim is exact. Without that the page grows and every stroke moves,
    // which would hide a real change inside a size difference.
    const sheet = `  paper A2 landscape\n  scale 1:100\n`;
    const layers = (svg: string): Map<string, string> =>
      new Map([...svg.matchAll(/<g id="([^"]+)"[\s\S]*?<\/g>/g)].map((m) => [m[1]!, m[0]!]));
    const a = layers(compile(plan(sheet + NO_LOT), { noCache: true }).svg);
    const b = layers(compile(plan(sheet + LOT), { noCache: true }).svg);
    expect([...b.keys()].filter((k) => !a.has(k))).toEqual(["C-PROP"]);
    for (const [name, group] of a) expect(b.get(name), `layer ${name} moved`).toBe(group);
  });

  it("joins the page bounds — a lot larger than the building grows the drawing", () => {
    const vb = (src: string): string => /viewBox="([^"]+)"/.exec(compile(src, { noCache: true }).svg)![1]!;
    expect(vb(plan(LOT))).not.toBe(vb(plan(NO_LOT)));
  });

  it("renders deterministically", () => {
    expect(compile(plan(LOT), { noCache: true }).svg).toBe(compile(plan(LOT), { noCache: true }).svg);
  });
});

// ---------------------------------------------------------------------------
// 2b — on a multi-storey plan, the pages with ground draw it (SR7.2)
// ---------------------------------------------------------------------------

describe("site boundary — a multi-storey plan draws the lot on the storeys with ground", () => {
  // The lot is plan-level, but every drawn statement of a multi-storey plan sits in a `level`:
  // the lot line goes with the ground (`fence`, `outdoor` but a balcony), and to the lowest storey when no
  // storey has any.
  const storeys = (site: string, sheet = ""): string =>
    `plan "Lot" {\n  units mm\n  north up\n${sheet}${site}` +
    `  level 1 "Ground" {\n  ${BOX}\n  ${ROOM}\n  }\n` +
    `  level 2 "First" {\n  ${BOX}\n  ${ROOM}\n  }\n}\n`;
  const pagesOf = (src: string): string[] => {
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return out.pages!.map((p) => p.svg);
  };
  /** Which levels' pages draw the lot line, as `L<n>`. */
  const lotPages = (src: string): string[] => {
    const out = compile(src, { noCache: true });
    expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return out.pages!.filter((p) => p.svg.includes('<g id="C-PROP"')).map((p) => `L${p.level}`);
  };
  const LAWN = `  outdoor id=g lawn at (0,6000) size 8000x3000`;
  const FENCE = `  fence post { (0,6000) (8000,6000) }`;
  /** A plan of the given storeys, in the order written: `[level, extra statement]`. */
  const building = (levels: [number, string][]): string =>
    `plan "Lot" {\n  units mm\n  north up\n${LOT}` +
    levels.map(([n, extra]) => `  level ${n} "L${n}" {\n  ${BOX}\n  ${ROOM}\n  ${extra}\n  }\n`).join("") +
    "}\n";

  it("a basement below the garden storey: the lot is drawn with the garden, not on the basement", () => {
    expect(
      lotPages(
        building([
          [-1, ""],
          [1, LAWN],
        ]),
      ),
    ).toEqual(["L1"]);
  });

  it("level 0 below a level 1 with the garden: the lot is on level 1", () => {
    expect(
      lotPages(
        building([
          [0, ""],
          [1, LAWN],
        ]),
      ),
    ).toEqual(["L1"]);
  });

  it("levels declared out of order: the rule reads the storeys, not the source order", () => {
    expect(
      lotPages(
        building([
          [2, ""],
          [1, LAWN],
        ]),
      ),
    ).toEqual(["L1"]);
    expect(
      lotPages(
        building([
          [2, LAWN],
          [1, ""],
        ]),
      ),
    ).toEqual(["L2"]);
  });

  it("no ground anywhere: the lowest storey alone, whatever order the levels are written in", () => {
    expect(
      lotPages(
        building([
          [1, ""],
          [2, ""],
        ]),
      ),
    ).toEqual(["L1"]);
    expect(
      lotPages(
        building([
          [3, ""],
          [1, ""],
          [2, ""],
        ]),
      ),
    ).toEqual(["L1"]);
    expect(
      lotPages(
        building([
          [1, ""],
          [-2, ""],
        ]),
      ),
    ).toEqual(["L-2"]);
  });

  it("ground on two storeys (a garden and a fenced terrace): both draw the lot", () => {
    expect(
      lotPages(
        building([
          [1, LAWN],
          [2, FENCE],
        ]),
      ),
    ).toEqual(["L1", "L2"]);
  });

  // An `outdoor balcony` is part of the storey that carries it, not the site: it is no ground.
  const BALCONY = `  outdoor id=b balcony at (0,5100) size 3000x900`;

  it("a storey whose only outdoor surface is a balcony does not draw the lot", () => {
    expect(
      lotPages(
        building([
          [1, LAWN],
          [2, BALCONY],
        ]),
      ),
    ).toEqual(["L1"]);
    // No ground anywhere, the balcony included: the lowest storey, as with no outdoor at all.
    expect(
      lotPages(
        building([
          [1, ""],
          [2, BALCONY],
        ]),
      ),
    ).toEqual(["L1"]);
  });

  it("a balcony and a lawn on the same storey: the lawn is ground, so that storey draws the lot", () => {
    expect(
      lotPages(
        building([
          [1, ""],
          [2, `${BALCONY}\n  ${LAWN}`],
        ]),
      ),
    ).toEqual(["L2"]);
  });

  describe("a drawn size is held to the range on the drawing that draws it", () => {
    // A 30 km lot and no paper, so every size scales with each page's own extent: a hatch
    // `scale` of 30000 leaves the range on a page framed by the lot, not on one framed by a house.
    const BIG =
      `  site {\n    street south\n` +
      `    boundary (-15000000,-15000000) (15000000,-15000000) (15000000,15000000) (-15000000,15000000)\n  }\n`;
    const BRICK =
      "wall id=w2 exterior thickness 200 material brick scale 30000 { (0,0) (8000,0) (8000,5000) (0,5000) close }";
    const twoStoreys = (upper: string): string =>
      `plan "Lot" {\n  units mm\n  north up\n${BIG}` +
      `  level 1 "Ground" {\n  ${BOX}\n  ${ROOM}\n  ${LAWN}\n  }\n` +
      `  level 2 "First" {\n    ${BRICK}\n  ${upper}\n  }\n}\n`;
    const refusedOn = (src: string): (number | undefined)[] =>
      compile(src, { noCache: true })
        .diagnostics.filter((d) => d.code === "E_OUT_OF_RANGE")
        .map((d) => d.level);

    it("a storey whose page draws no lot line is not refused for the lot's size", () => {
      expect(refusedOn(twoStoreys(""))).toEqual([]);
    });

    it("the same storey with ground on it draws the lot, and is refused", () => {
      expect(refusedOn(twoStoreys(LAWN))).toEqual([2]);
    });
  });

  for (const [name, sheet] of [
    ["without a paper", ""],
    ["on a paper", `  paper A2 landscape\n  scale 1:100\n`],
  ] as const) {
    it(`${name}: the lowest page draws the lot line and is framed by it`, () => {
      const [withLot] = pagesOf(storeys(LOT, sheet));
      const [without] = pagesOf(storeys(NO_LOT, sheet));
      expect(withLot).toContain('<g id="C-PROP"');
      const vb = (svg: string): string => /viewBox="([^"]+)"/.exec(svg)![1]!;
      if (sheet === "") expect(vb(withLot!)).not.toBe(vb(without!));
    });

    it(`${name}: a page without the lot is byte-identical to the same page with no lot at all`, () => {
      // No lot line, and no frame taken from it: the page is laid out on its own storey.
      const withLot = pagesOf(storeys(LOT, sheet))[1]!;
      expect(withLot).not.toContain("C-PROP");
      expect(withLot).toBe(pagesOf(storeys(NO_LOT, sheet))[1]!);
    });
  }

  it("describe() still reports the lot on every storey: the datum is the plan's, only the drawing moved", () => {
    const s = describePlan(storeys(LOT)) as unknown as { levels: { site?: { lot_area_m2?: number } }[] };
    expect(s.levels.map((l) => l.site?.lot_area_m2)).toEqual([270, 270]);
  });
});

// ---------------------------------------------------------------------------
// 3 — it measures
// ---------------------------------------------------------------------------

describe("site boundary — the lot facts", () => {
  it("reports the EXACT shoelace area, in m² to 2 dp", () => {
    // 18 m x 15 m.
    expect(describePlan(plan(LOT)).site!.lot_area_m2).toBe(270);
  });

  it("a splayed lot is measured by its ring, not by its bounding box", () => {
    // A right triangle 12 m x 9 m = 54 m²; its bounding box is 108.
    const site = `  site {\n    street north\n    boundary (0,0) (12000,0) (0,9000)\n  }\n`;
    const s = describePlan(plan(site)).site!;
    expect(s.lot_area_m2).toBe(54);
    expect(s.lot_bbox).toEqual({ x: 0, y: 0, w: 12000, h: 9000 });
  });

  it("a concave (flag) lot is measured exactly too", () => {
    // An L: a 10x10 square with a 6x6 bite out — 100 - 36 = 64 m².
    const site =
      `  site {\n    street north\n` +
      `    boundary (0,0) (10000,0) (10000,4000) (4000,4000) (4000,10000) (0,10000)\n  }\n`;
    expect(describePlan(plan(site)).site!.lot_area_m2).toBe(64);
  });

  it("the fields come in either order inside the block", () => {
    const a = `  site {\n    street south\n    boundary (0,0) (9000,0) (9000,9000)\n  }\n`;
    const b = `  site {\n    boundary (0,0) (9000,0) (9000,9000)\n    street south\n  }\n`;
    expect(JSON.stringify(describePlan(plan(a)).site)).toBe(JSON.stringify(describePlan(plan(b)).site));
  });
});

// ---------------------------------------------------------------------------
// 4 — the two refusals
// ---------------------------------------------------------------------------

describe("site boundary — refuses rather than approximating", () => {
  it("E_SITE_BOUNDARY_DEGENERATE on an all-collinear ring", () => {
    const site = `  site {\n    street north\n    boundary (0,0) (5000,0) (10000,0)\n  }\n`;
    expect(errorsOf(plan(site))).toContain("E_SITE_BOUNDARY_DEGENERATE");
  });

  it("E_SITE_BOUNDARY_SELF_INTERSECT on a bow-tie", () => {
    const site = `  site {\n    street north\n    boundary (0,0) (10000,10000) (10000,0) (0,10000)\n  }\n`;
    expect(errorsOf(plan(site))).toContain("E_SITE_BOUNDARY_SELF_INTERSECT");
  });

  it("a refused ring draws NOTHING — no half-valid property line reaches the sheet", () => {
    const site = `  site {\n    street north\n    boundary (0,0) (10000,10000) (10000,0) (0,10000)\n  }\n`;
    expect(compile(plan(site), { noCache: true }).svg).not.toContain("C-PROP");
  });

  it("fewer than three points is a parse error, before any of that", () => {
    const site = `  site {\n    street north\n    boundary (0,0) (9000,0)\n  }\n`;
    const d = compile(plan(site), { noCache: true }).diagnostics;
    expect(d.some((x) => /at least 3 points/.test(x.message))).toBe(true);
  });

  it("an unknown site field still names all three available ones", () => {
    const site = `  site {\n    street north\n    bounds (0,0) (9000,0) (9000,9000)\n  }\n`;
    const d = compile(plan(site), { noCache: true }).diagnostics;
    expect(d.some((x) => /available: street, hemisphere, boundary/.test(x.message))).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// A plan that draws only its lot line is not empty (RM9.1047)
// ---------------------------------------------------------------------------

describe("site boundary — `W_EMPTY_PLAN` is said only where no element, lot line or axes draw (RM9.1047)", () => {
  const RING = "boundary (0,0) (25000,0) (25000,-20000) (0,-20000)";
  const run = (body: string) => compile(`plan "lot" {\n${body}\n}`, { noCache: true });
  /** Each diagnostic's code, with its storey where it has one. */
  const codes = (body: string): string[] =>
    run(body).diagnostics.map((d) => (d.level === undefined ? `${d.code}` : `${d.code}@${d.level}`));
  /** The levels whose page draws the lot line. */
  const lotOn = (body: string): number[] =>
    run(body)
      .pages!.filter((p) => p.svg.includes('<g id="C-PROP"'))
      .map((p) => p.level);

  it.each([
    ["the lot alone", `site { ${RING} }`],
    ["with a street", `site { street north ${RING} }`],
    ["with every other field", `site { street north hemisphere south ${RING} ground -300 datum 1000 "X" }`],
    ["a triangle, mirrored and turned", "site { boundary (0,0) (0,9000) (-7000,3000) }"],
    ["written as expressions", "let w = 9000\nsite { boundary (0,0) (w,0) (w,w) (0,w) }"],
    ["on a sheet", `paper A3\nscale 1:200\nsite { ${RING} }`],
  ])("%s: it draws, and nothing is reported", (_name, body) => {
    expect(run(body).svg).toContain('<g id="C-PROP"');
    expect(codes(body)).toEqual([]);
  });

  it.each([
    ["no site", ""],
    ["`street`", "site { street north }"],
    ["`hemisphere`", "site { hemisphere south }"],
    ["`ground`", "site { ground -300 }"],
    ["`datum`", 'site { datum 1000 "X" }'],
    ["`terrain`", "site { terrain { tri (0,0,0) (5000,0,0) (0,5000,0) } }"],
  ])("%s alone draws nothing, and is still reported", (_name, body) => {
    expect(run(body).svg).toBe(run("").svg);
    expect(codes(body)).toEqual(["W_EMPTY_PLAN"]);
  });

  it.each([
    ["a shown route", "route ped (0,0) (5000,0)\nshow route ped"],
    ["notes", 'notes "Check on site"'],
  ])("%s alone draws, is still reported, and is not said to draw nothing", (_name, body) => {
    const out = run(body);
    expect(out.svg).not.toBe(run("").svg);
    expect(out.diagnostics.map((d) => `${d.code} ${d.message}`)).toEqual([
      "W_EMPTY_PLAN Plan draws no element, lot line or axes (a shown route and notes do not count)",
    ]);
  });

  it("on a single-storey plan, a refused lot line is its own error alone", () => {
    expect(codes("site { boundary (0,0) (1000,0) (2000,0) }")).toEqual(["E_SITE_BOUNDARY_DEGENERATE"]);
    expect(codes("site { boundary (0,0) (900,900) (900,0) (0,900) }")).toEqual(["E_SITE_BOUNDARY_SELF_INTERSECT"]);
  });

  it("of several storeys, an empty one is reported unless its page draws the lot line", () => {
    const room = "room id=a at (0,-4000) size 3000x3000";
    const lawn = "outdoor lawn at (0,-4000) size 3000x3000";
    const site = `site { ${RING} }\n`;
    const one = `${site}level 1 "G" { }`;
    expect([lotOn(one), codes(one)]).toEqual([[1], []]);
    const both = `${site}level 1 "G" { }\nlevel 2 "F" { }`;
    expect([lotOn(both), codes(both)]).toEqual([[1], ["W_EMPTY_PLAN@2"]]);
    const swapped = `${site}level 2 "F" { }\nlevel 1 "G" { }`;
    expect([lotOn(swapped), codes(swapped)]).toEqual([[1], ["W_EMPTY_PLAN@2"]]);
    const above = `${site}level 1 "G" { ${room} }\nlevel 2 "F" { }`;
    expect([lotOn(above), codes(above)]).toEqual([[1], ["W_EMPTY_PLAN@2"]]);
    // The lot goes with the ground, so the empty basement's page is blank.
    const basement = `${site}level -1 "B" { }\nlevel 1 "G" { ${lawn} }`;
    expect([lotOn(basement), codes(basement)]).toEqual([[1], ["W_EMPTY_PLAN@-1"]]);
  });

  it("positioning axes draw too", () => {
    const blank = run("").svg;
    const axes = "axes { x at 0, 5000 y at 0, 4000 }";
    expect(run(axes).svg).not.toBe(blank);
    expect(codes(axes)).toEqual([]);
    expect(codes(`${axes}\nlevel 1 "G" { }\nlevel 2 "F" { }`)).toEqual([]);
    expect(run("axes { }").svg).toBe(blank);
    expect(codes("axes { }")).toEqual(["W_EMPTY_PLAN"]);
  });
});

// ---------------------------------------------------------------------------
// 5 — `arch fmt`
// ---------------------------------------------------------------------------

describe("site boundary — `arch fmt` round-trips it", () => {
  it("re-emits the ring, and dropping it would be a semantic change", () => {
    const src = plan(LOT);
    const once = format(src);
    expect(once).toContain("boundary (");
    expect(format(once)).toBe(once);
    expect(compile(once, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    expect(JSON.stringify(describePlan(once))).toBe(JSON.stringify(describePlan(src)));
  });

  it("a `site` with no boundary does not grow one", () => {
    expect(format(plan(NO_LOT))).not.toContain("boundary");
  });
});
