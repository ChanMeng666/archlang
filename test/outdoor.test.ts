/**
 * The `outdoor` ground-surface layer.
 *
 * What this suite is for, in one line each:
 *
 *  - Every kind parses, resolves and DRAWS — including the `<pattern>` it references,
 *    which is the trap that made the first working draft render every surface invisibly.
 *  - Every measurement comes from the SHAPE: exact shoelace area, a label point inside
 *    the ring, containment by `pointInPolygon`. Never the bounding box (the bbox-derived-position
 *    defect class).
 *  - The separation from `room` is asserted as ABSENCE, not just as presence: a ground
 *    surface must not appear in `rooms[]`, in `totals.floor_area_m2`, in the access
 *    graph or in Plan JSON, and no test that only checks `outdoor[]` would notice if it
 *    did.
 *  - Every refusal the catalog names is reproduced, in both directions.
 */

import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, lint, planToJson, toDxf } from "../src/index.js";
import { renderAscii } from "../src/backends/ascii.js";
import { OUTDOOR_KINDS } from "../src/ast.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { FLOOR_PATTERNS, GROUND_MATERIALS, hatchPattern, hatchTileMm } from "../src/hatches.js";
import { EXTRA_THIN_RATIO } from "../src/scene.js";
import { DEFAULT_THEME, mergeTheme, THEMES } from "../src/theme.js";
import { groundMaterial, groundTintUnder, OUTDOOR_LAYERS } from "../src/elements/outdoor.js";

const plan = (body: string): string => `plan "Ground" {\n  units mm\n${body}\n}\n`;

const BOX = `  wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }`;
const ROOM = `  room id=r1 at (0,0) size 8000x5000 label "Hall" uses living`;
const DOOR = `  door id=d1 on w1 at 30% width 900`;

const errorsOf = (src: string): string[] =>
  compile(src, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => d.code ?? "");

const codesOf = (src: string): string[] => lint(src).map((d) => d.code ?? "");

// ---------------------------------------------------------------------------
// 1 — every kind draws, and every pattern it references exists
// ---------------------------------------------------------------------------

describe("outdoor — every kind parses, resolves and renders", () => {
  for (const kind of OUTDOOR_KINDS) {
    it(`${kind} draws as a rectangle`, () => {
      const { svg, diagnostics } = compile(plan(`  outdoor id=g ${kind} at (0,0) size 6000x4000`), { noCache: true });
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(svg).toContain("<svg");
      const s = describePlan(plan(`  outdoor id=g ${kind} at (0,0) size 6000x4000`));
      expect(s.outdoor).toHaveLength(1);
      expect(s.outdoor![0]!.kind).toBe(kind);
    });
  }

  it("every kind but `balcony` also takes the polygon spelling", () => {
    for (const kind of OUTDOOR_KINDS.filter((k) => k !== "balcony")) {
      const src = plan(`  outdoor id=g ${kind} polygon (0,0) (6000,0) (6000,4000) (2000,4000)`);
      expect(errorsOf(src), kind).toEqual([]);
    }
  });

  /**
   * THE dangling-`url(#…)` trap, stated as a law rather than as a spot check.
   *
   * A `hatch` primitive carries its pattern REFERENCE in the paint and the pattern
   * itself is emitted from `Scene.hatches` — two lists that are built in different
   * places. The first working draft of this feature had the reference and not the
   * pattern, so every ground surface rendered as a completely invisible shape with a
   * perfectly valid `<pattern>` sitting unused in the `<defs>`. Nothing about the
   * compile said so: no diagnostic, no exception, a plausible-looking SVG.
   *
   * So the assertion is set containment in the direction that matters — every id
   * REFERENCED is DEFINED — over a plan using every kind at once.
   */
  it("every `url(#…)` a ground fill references is defined in the SVG defs", () => {
    const body = OUTDOOR_KINDS.map((k, i) => `  outdoor ${k} at (${i * 7000},0) size 6000x4000`).join("\n");
    const { svg } = compile(plan(BOX + "\n" + body), { noCache: true });
    const defined = new Set([...svg.matchAll(/<pattern id="([^"]+)"/g)].map((m) => m[1]!));
    const referenced = new Set([...svg.matchAll(/url\(#([^)]+)\)/g)].map((m) => m[1]!));
    expect(referenced.size).toBeGreaterThan(1);
    for (const id of referenced) expect(defined, `url(#${id}) is referenced but never defined`).toContain(id);
  });

  it("the hatch pattern is SCALE-AWARE — the same drawing at two scales tiles the same on the sheet", () => {
    // The whole point of `c.gap * k * c.scale`. `hatchGap` derives from the sheet
    // millimetre times the denominator, so the pattern's tile in PLAN units must be
    // exactly twice as big at 1:200 as at 1:100 — i.e. the same size on the paper.
    const at = (denom: number): number => {
      const src = `plan "S" {\n  units mm\n  paper A3 landscape\n  scale 1:${denom}\n${BOX}\n${ROOM}\n  outdoor lawn at (-2000,-2000) size 12000x9000\n}\n`;
      const svg = compile(src, { noCache: true }).svg;
      const m = /<pattern id="hatch-grass" patternUnits="userSpaceOnUse" width="([\d.]+)"/.exec(svg);
      return Number(m![1]);
    };
    expect(at(200)).toBeCloseTo(at(100) * 2, 6);
  });

  it("draws on the ground CAD layers, and a balcony on the floor-plate one", () => {
    const src = plan(`  outdoor lawn at (0,0) size 4000x4000\n  outdoor paving at (5000,0) size 4000x4000`);
    const svg = compile(src, { noCache: true }).svg;
    expect(svg).toContain('<g id="L-PLNT"');
    expect(svg).toContain('<g id="L-SITE"');
    const bal = compile(plan(`${BOX}\n  outdoor balcony at (0,5200) size 4000x1600`), { noCache: true }).svg;
    expect(bal).toContain('<g id="A-FLOR-BALC"');
  });

  it("the DXF export carries the same layer names and a real HATCH entity", () => {
    const src = plan(`  outdoor lawn at (0,0) size 4000x4000`);
    const { scene } = compile(src, { noCache: true });
    const dxf = toDxf(scene!);
    expect(dxf).toContain("L-PLNT");
    expect(dxf).toContain("HATCH");
    // The DXF pattern NAME comes from the same META table the SVG builder does.
    expect(dxf).toContain("GRASS");
  });

  it("the ASCII backend renders a ground plan without throwing", () => {
    const { scene } = compile(plan(`${BOX}\n${ROOM}\n  outdoor lawn at (-2000,-2000) size 12000x9000`), {
      noCache: true,
    });
    expect(() => renderAscii(scene!)).not.toThrow();
    expect(renderAscii(scene!).length).toBeGreaterThan(0);
  });

  /**
   * The ASCII backend identifies a room STRUCTURALLY — a polygon on the `floor` pass —
   * and names it with the first weighted `labels` text inside its box. That was exact
   * while rooms were the only thing on that pass, and a ground surface put three polygons
   * there.
   *
   * The damage was not confined to the ground. A lawn drawn round a house is one polygon
   * whose box contains the whole building, so it printed its own name three times AND
   * every room's box contained the lawn's label anchor, so `Living` and `Kitchen` were
   * both overwritten with `Garden`; an unlabelled surface stamped its element id
   * (`gravel_7`) on the drawing; and a fence was reduced to a stray `F` in the middle of
   * the garden, which reads as furniture that is not there.
   *
   * The assertion is therefore about what a ground plan does NOT contain, which is the
   * only form that would have caught it.
   */
  it("the ASCII plan names its ROOMS, and the ground appears in it not at all", () => {
    const src = plan(
      `${BOX}\n  room id=liv at (0,0) size 4000x5000 label "Living" uses living\n` +
        `  room id=kit at (4000,0) size 4000x5000 label "Kitchen" uses kitchen\n` +
        `  outdoor lawn at (-6000,-6000) size 20000x17000 label "Garden"\n` +
        `  outdoor gravel at (-5000,-5000) size 3000x3000\n` +
        `  fence post { (-6000,-6000) (14000,-6000) }`,
    );
    const { scene } = compile(src, { noCache: true, annotate: true });
    const txt = renderAscii(scene!);
    expect(txt).toContain("Living");
    expect(txt).toContain("Kitchen");
    // The ground draws walls, openings, room names and labelled furniture — and it is
    // none of those.
    expect(txt).not.toContain("Garden");
    expect(txt).not.toMatch(/gravel/);
    expect(txt).not.toMatch(/\bF\b/);
  });
});

// ---------------------------------------------------------------------------
// 2 — measurement comes from the shape, never from the box
// ---------------------------------------------------------------------------

describe("outdoor — area and the label point come from the SHAPE", () => {
  it("a rectangle's area is w x h in m², 2 dp", () => {
    const s = describePlan(plan(`  outdoor id=g lawn at (0,0) size 6000x4500`));
    expect(s.outdoor![0]!.area_m2).toBe(27);
  });

  it("a ring's area is the EXACT shoelace, not its bounding box", () => {
    // An L: an 8x6 box with a 4x3 bite out of the bottom-right. Box = 48 m², true = 36.
    const src = plan(`  outdoor id=g paving polygon (0,0) (8000,0) (8000,3000) (4000,3000) (4000,6000) (0,6000)`);
    const o = describePlan(src).outdoor![0]!;
    expect(o.area_m2).toBe(36);
    // …and the bbox is reported, correctly, as the box — so a consumer can tell the two
    // apart. A test that only checked the area would pass if `bbox` were the area's source.
    expect(o.bbox).toEqual({ x: 0, y: 0, w: 8000, h: 6000 });
  });

  it("a CONCAVE ring's drawn label sits INSIDE its own surface", () => {
    // A U whose centroid falls in the notch — the shape that catches a centroid-based
    // label point. The drawn text must land on the surface it names.
    const ring: Array<[number, number]> = [
      [0, 0],
      [9000, 0],
      [9000, 9000],
      [6000, 9000],
      [6000, 3000],
      [3000, 3000],
      [3000, 9000],
      [0, 9000],
    ];
    const src = plan(`  outdoor id=g deck polygon ${ring.map(([x, y]) => `(${x},${y})`).join(" ")} label "Terrace"`);
    const svg = compile(src, { noCache: true }).svg;
    const m = /<text x="([\d.-]+)" y="([\d.-]+)"[^>]*>Terrace<\/text>/.exec(svg);
    expect(m, "the label was not drawn").not.toBeNull();
    const pts = ring.map(([x, y]) => ({ x, y }));
    expect(pointInPolygon(Number(m![1]), Number(m![2]), pts)).toBe(true);
  });

  it("an unlabelled surface draws neither a name nor an area", () => {
    const withLabel = compile(plan(`  outdoor lawn at (0,0) size 6000x4000 label "G"`), { noCache: true }).svg;
    const without = compile(plan(`  outdoor lawn at (0,0) size 6000x4000`), { noCache: true }).svg;
    expect(withLabel).toContain("24.0 m²");
    expect(without).not.toContain("m²");
  });
});

// ---------------------------------------------------------------------------
// 3 — the balcony railing
// ---------------------------------------------------------------------------

describe("outdoor balcony — the railing is derived from the walls", () => {
  /** A balcony hung off the bottom facade of the standard 8x5 box. */
  const against = (): string => plan(`${BOX}\n${ROOM}\n  outdoor id=b balcony at (2000,5000) size 3000x1500`);

  it("a balcony against a wall rails its three FREE edges", () => {
    const rail = describePlan(against()).outdoor![0]!.rail;
    expect(rail).toEqual(["bottom", "left", "right"]);
  });

  it("a balcony drawn to the outer face keeps the wall where the grid rounds it off, as the reference says (RM9.138)", () => {
    const rail = (grid: number, balcony: string) =>
      describePlan(
        `plan "T" {\n  units mm\n  grid ${grid}\n  wall id=w1 exterior thickness 250 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  outdoor id=b balcony at ${balcony}\n}`,
      ).outdoor![0]!.rail;
    const free = ["bottom", "left", "right"];
    expect(rail(50, "(1000,4125) size 4000x1500")).toEqual(free);
    expect(rail(50, "(1000,4151) size 4000x1500")).toEqual(free);
    // The slack is half a step and no more: drawn at 4200, the next step out, it is clear of the wall.
    expect(rail(50, "(1000,4176) size 4000x1500")).toEqual(["top", ...free]);
    expect(rail(25, "(1000,4150) size 4000x1500")).toEqual(["top", ...free]);
    // The same balcony off the grid's way: a grid the face stands on, the edges written, the centreline.
    expect(rail(25, "(1000,4125) size 4000x1500")).toEqual(free);
    expect(rail(50, "(1000,4125) size 4000x1500 rail bottom left right")).toEqual(free);
    expect(rail(50, "(1000,4000) size 4000x1500")).toEqual(free);
    // On the far side of the building the size counts too. Written to end on the face at -125: -1650 + 1500 is
    // drawn 25 mm clear of the wall, -1600 + 1500 inside it.
    expect(rail(50, "(1000,-1640) size 4000x1515")).toEqual(["top", "left", "right"]);
    expect(rail(50, "(1000,-1625) size 4000x1500")).toEqual(["top", "left", "right"]);
  });

  it("the slack never exceeds half the wall's thickness, so a coarse grid reads no gap as a wall (RM9.138)", () => {
    // A 100 mm wall on a 600 grid: half a step is 300, half the wall 50, so the reach is 100 off the centreline.
    const rail = (y: number, turned = false) => {
      const [w, b] = turned
        ? ["(0,0) (0,6000)", `(${y},600) size 1200x2400`]
        : ["(0,0) (6000,0)", `(600,${y}) size 2400x1200`];
      return describePlan(
        `plan "T" {\n  units mm\n  grid 600\n  wall id=w exterior thickness 100 { ${w} }\n  outdoor id=b balcony at ${b}\n}`,
      ).outdoor![0]!.rail;
    };
    expect(rail(0)).toEqual(["bottom", "left", "right"]);
    expect(rail(0, true)).toEqual(["top", "bottom", "right"]);
    // Drawn at 600, a step off the wall.
    expect(rail(310)).toEqual(["top", "bottom", "left", "right"]);
    // A slanting wall passes 300 above the balcony's top at its middle: a gap, though half a step is 300 too.
    const slant = `plan "T" {\n  units mm\n  grid 600\n  wall id=w exterior thickness 100 { (0,0) (3600,600) }\n  outdoor id=b balcony at (600,600) size 2400x1200\n}`;
    expect(describePlan(slant).outdoor![0]!.rail).toEqual(["top", "bottom", "left", "right"]);
    // A wall under half a step thick, position and size both rounded off it.
    const thin = `plan "T" {\n  units mm\n  grid 50\n  wall id=w exterior thickness 20 { (0,0) (6000,0) }\n  outdoor id=b balcony at (1000,-1530) size 4000x1520\n}`;
    expect(describePlan(thin).outdoor![0]!.rail).toEqual(["top", "bottom", "left", "right"]);
  });

  it("the grid's slack is only for an edge with a wall running along it (RM9.138)", () => {
    const rail = (thickness: number, ring: string, balcony: string) =>
      describePlan(
        `plan "T" {\n  units mm\n  grid 100\n  wall id=w exterior thickness ${thickness} { ${ring} close }\n  outdoor id=b balcony at ${balcony}\n}`,
      ).outdoor![0]!.rail;
    const wide = "(0,0) (6000,0) (6000,4000) (0,4000)";
    // 300 deep: the middle of each open end is 150 off the wall it meets square on, inside the slack's reach of 200.
    expect(rail(200, wide, "(1000,-300) size 3000x300")).toEqual(["top", "left", "right"]);
    expect(rail(200, wide, "(1000,4000) size 3000x300")).toEqual(["bottom", "left", "right"]);
    // The same a quarter turn on.
    expect(rail(200, "(0,0) (0,6000) (-4000,6000) (-4000,0)", "(0,1000) size 300x3000")).toEqual([
      "top",
      "bottom",
      "right",
    ]);
    // Past the building's corner: the edge's middle is 200 beyond the wall's end.
    const narrow = "(0,0) (3000,0) (3000,4000) (0,4000)";
    expect(rail(300, narrow, "(1700,-1500) size 3000x1500")).toEqual(["top", "bottom", "left", "right"]);
    // With its middle over the wall's very end it is against the wall, rounded off the face or not.
    expect(rail(300, narrow, "(1500,-1500) size 3000x1500")).toEqual(["top", "left", "right"]);
    expect(rail(300, narrow, "(1500,-1700) size 3000x1500")).toEqual(["top", "left", "right"]);
    expect(rail(300, narrow, "(1600,-1700) size 3000x1500")).toEqual(["top", "bottom", "left", "right"]);
  });

  it("a free-standing balcony rails all four", () => {
    const src = plan(`${BOX}\n${ROOM}\n  outdoor id=b balcony at (20000,20000) size 3000x1500`);
    expect(describePlan(src).outdoor![0]!.rail).toEqual(["top", "bottom", "left", "right"]);
  });

  it("with no walls at all, every edge is free", () => {
    const src = plan(`  outdoor id=b balcony at (0,0) size 3000x1500`);
    expect(describePlan(src).outdoor![0]!.rail).toEqual(["top", "bottom", "left", "right"]);
  });

  it("`rail <edges>` overrides the derivation outright", () => {
    const src = against().replace("size 3000x1500", "size 3000x1500 rail top");
    expect(describePlan(src).outdoor![0]!.rail).toEqual(["top"]);
  });

  it("points a bare balcony rail at the clause, leaving the following room alone", () => {
    const src = plan(`  outdoor balcony at (2000,5000) size 3000x1500 rail\n${ROOM}`);
    const d = compile(src).diagnostics.find((x) => x.code === "E_PARSE")!;
    expect(src.slice(d.span!.start, d.span!.end)).toBe("rail");
    expect([d.expected, d.expectedAt]).toEqual([undefined, undefined]);
    expect(errorsOf(src.replace("rail", "rail top"))).toEqual([]);
  });

  it("`rail all` and `rail none` are the two whole-rectangle answers", () => {
    const all = against().replace("size 3000x1500", "size 3000x1500 rail all");
    const none = against().replace("size 3000x1500", "size 3000x1500 rail none");
    expect(describePlan(all).outdoor![0]!.rail).toEqual(["top", "bottom", "left", "right"]);
    // An empty list is a REAL answer, distinct from the key being absent — which is why
    // `rail: []` must survive into the summary rather than being spread away.
    expect(describePlan(none).outdoor![0]!.rail).toEqual([]);
    expect(describePlan(none).outdoor![0]!).toHaveProperty("rail");
  });

  it("edge words are canonicalised, so order in the source cannot change the drawing", () => {
    const a = against().replace("size 3000x1500", "size 3000x1500 rail right top");
    const b = against().replace("size 3000x1500", "size 3000x1500 rail top right");
    expect(describePlan(a).outdoor![0]!.rail).toEqual(describePlan(b).outdoor![0]!.rail);
    expect(compile(a, { noCache: true }).svg).toBe(compile(b, { noCache: true }).svg);
  });

  it("no other kind reports a `rail` key at all", () => {
    // Absence, not emptiness: "railings do not apply to a deck" is a different fact from
    // "this deck has no railing".
    const s = describePlan(plan(`  outdoor id=g deck at (0,0) size 4000x3000`));
    expect(s.outdoor![0]!).not.toHaveProperty("rail");
  });

  it("a railed balcony draws more nodes than an unrailed one", () => {
    const railed = compile(against().replace("size 3000x1500", "size 3000x1500 rail all"), { noCache: true }).svg;
    const bare = compile(against().replace("size 3000x1500", "size 3000x1500 rail none"), { noCache: true }).svg;
    expect(railed.length).toBeGreaterThan(bare.length);
  });
});

// ---------------------------------------------------------------------------
// 4 — a ground surface is NOT a room, asserted as absence
// ---------------------------------------------------------------------------

describe("outdoor — the separation from `room` is total", () => {
  const bare = plan(`${BOX}\n${ROOM}\n${DOOR}`);
  const withGround = plan(
    `${BOX}\n${ROOM}\n${DOOR}\n  outdoor lawn at (-6000,-6000) size 22000x18000 label "Garden"\n  outdoor balcony at (2000,5000) size 3000x1500`,
  );

  it("adds nothing to `rooms[]`, `totals.rooms` or `totals.floor_area_m2`", () => {
    const a = describePlan(bare);
    const b = describePlan(withGround);
    expect(b.rooms).toEqual(a.rooms);
    expect(b.totals.rooms).toBe(a.totals.rooms);
    expect(b.totals.floor_area_m2).toBe(a.totals.floor_area_m2);
  });

  it("totals its own area in its own key, present only when ground exists", () => {
    expect(describePlan(bare).totals).not.toHaveProperty("outdoor_area_m2");
    // 22 x 18 = 396, plus the 4.5 m² balcony.
    expect(describePlan(withGround).totals.outdoor_area_m2).toBe(400.5);
  });

  it("adds nothing to the access graph, the input graph or circulation", () => {
    const a = describePlan(bare);
    const b = describePlan(withGround);
    expect(b.access).toEqual(a.access);
    expect(b.input_graph).toEqual(a.input_graph);
    expect(JSON.stringify(b.circulation)).toBe(JSON.stringify(a.circulation));
  });

  it("does not enter the drawn `schedule rooms` table", () => {
    const sched = (src: string) => describePlan(src.replace("units mm", "units mm\n  schedule rooms")).schedule;
    expect(sched(withGround)).toEqual(sched(bare));
  });

  it("adds only its own `outdoor` key to `planToJson`, and not one byte elsewhere", () => {
    // Plan JSON carries the ground since RM3.1 (PS0.21) in a key of its own; it is still no
    // room, no area and no access fact, so with that key taken out the document is unchanged.
    const a = planToJson(bare);
    const b = planToJson(withGround);
    expect(a.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(b.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(b.json?.outdoor).toHaveLength(2);
    const { outdoor: _ground, ...rest } = b.json!;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(a.json));
  });

  it("the `outdoor` key itself is absent from a plan that declares none", () => {
    expect(describePlan(bare)).not.toHaveProperty("outdoor");
    expect(describePlan(withGround).outdoor).toHaveLength(2);
  });
});

// ---------------------------------------------------------------------------
// 5 — the legend
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// 4b — the ground patterns themselves
// ---------------------------------------------------------------------------

describe("outdoor — the ground hatches are the drawing's finest, palest layer", () => {
  /** A hatch context with round numbers and an exact formatter, so the markup can be read back. */
  const ctx = { fmt: (n: number) => String(n), gap: 100, thin: 18, base: "#base", line: "#line" };
  const pattern = (m: string): string => hatchPattern({ material: m, scale: 1, angle: 0 }, ctx);
  /** The finest pen, by the same arithmetic `weightWidth("extraThin", …)` uses. */
  const hairline = (ctx.thin * EXTRA_THIN_RATIO[0]) / EXTRA_THIN_RATIO[1];

  it("strokes every ground pattern at the extraThin hairline, and paints no background", () => {
    // The hairline is DERIVED from the pen ramp, never a literal: move the ramp and the ground
    // follows. A background rectangle would cover the tint the surface draws under its hatch.
    // The floor-only patterns (card RM8.7) are held to the same: they lie over the room's floor.
    for (const m of [...GROUND_MATERIALS, ...FLOOR_PATTERNS]) {
      const svg = pattern(m);
      expect(svg, `${m} paints no background`).not.toContain("<rect");
      const widths = [...svg.matchAll(/stroke-width="([^"]+)"/g)].map((x) => Number(x[1]));
      for (const w of widths) expect(w, `${m} stroke`).toBeCloseTo(hairline, 9);
      // …and every dot is no heavier than a hairline across.
      const radii = [...svg.matchAll(/<circle [^>]*r="([^"]+)" fill="#line"/g)].map((x) => Number(x[1]));
      for (const r of radii) expect(2 * r, `${m} dot`).toBeLessThanOrEqual(2 * hairline + 1e-9);
    }
  });

  it("keeps every mark inside its own tile, so a tile seam cuts nothing", () => {
    // Water is an exception by construction: its waves run edge to edge, ending exactly where
    // the next tile's begin, which is what makes them continuous. So is `timber`: a herringbone
    // block crosses the seam, and each tile draws the part the clip leaves it (`hatches.ts`).
    for (const m of [...GROUND_MATERIALS, ...FLOOR_PATTERNS].filter((g) => g !== "water" && g !== "timber")) {
      const svg = pattern(m);
      const tile = /^<pattern [^>]*?width="([^"]*)" height="([^"]*)"/.exec(svg)!;
      const [w, h] = [Number(tile[1]), Number(tile[2])];
      const inside = (x: number, y: number, what: string): void => {
        expect(x, `${m} ${what} x`).toBeGreaterThanOrEqual(-1e-9);
        expect(x, `${m} ${what} x`).toBeLessThanOrEqual(w + 1e-9);
        expect(y, `${m} ${what} y`).toBeGreaterThanOrEqual(-1e-9);
        expect(y, `${m} ${what} y`).toBeLessThanOrEqual(h + 1e-9);
      };
      for (const c of svg.matchAll(/<circle cx="([^"]+)" cy="([^"]+)" r="([^"]+)"/g)) {
        const [x, y, r] = [Number(c[1]), Number(c[2]), Number(c[3])];
        inside(x - r, y - r, "circle");
        inside(x + r, y + r, "circle");
      }
      for (const l of svg.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)) {
        inside(Number(l[1]), Number(l[2]), "line");
        inside(Number(l[3]), Number(l[4]), "line");
      }
      for (const d of svg.matchAll(/<path d="([^"]+)"/g)) {
        for (const p of d[1]!.matchAll(/[ML]([-\d.e]+),([-\d.e]+)/g)) inside(Number(p[1]), Number(p[2]), "path");
      }
    }
  });

  it("sizes the module patterns to the drawing: a 600 mm slab and a 150 mm board at 1:100", () => {
    // On a sheet the hatch module is 1.2 sheet-mm × the denominator — 120 mm of plan at 1:100.
    expect(hatchTileMm({ material: "paving", scale: 1, angle: 0 }, 120)).toBeCloseTo(600, 9);
    const deck = pattern("deck");
    // Four boards a tile: the long joints are 1.25 modules apart.
    const ys = [...deck.matchAll(/M0,([\d.]+) L/g)].map((x) => Number(x[1]));
    expect(ys).toHaveLength(4);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeCloseTo(ctx.gap * 1.25, 9);
  });
});

describe("outdoor — the legend gains a row per ground material used", () => {
  const legendRows = (src: string): string[] => {
    const svg = compile(src, { noCache: true }).svg;
    const band = svg.slice(svg.indexOf("LEGEND"));
    return [...band.matchAll(/>([a-z_]+)<\/text>/g)].map((m) => m[1]!);
  };

  it("one row per DISTINCT material, and `patio` shares `paving`'s", () => {
    const src = `plan "L" {\n  units mm\n  paper A2 landscape\n  scale 1:100\n  legend\n${BOX}\n${ROOM}\n  outdoor lawn at (-4000,-4000) size 4000x4000\n  outdoor paving at (9000,0) size 4000x4000\n  outdoor patio at (9000,5000) size 4000x4000\n}\n`;
    const rows = legendRows(src);
    expect(rows).toContain("grass");
    expect(rows).toContain("paving");
    // `patio` and `paving` ARE one material, so they are one row — the legend names
    // materials, not places.
    expect(rows.filter((r) => r === "paving")).toHaveLength(1);
  });

  it("a plan with no ground has no ground rows", () => {
    const src = `plan "L" {\n  units mm\n  paper A2 landscape\n  scale 1:100\n  legend\n${BOX}\n${ROOM}\n}\n`;
    const rows = legendRows(src);
    expect(rows).toContain("poche");
    expect(rows).not.toContain("grass");
  });

  it("frames each GROUND swatch on its pattern's own marks, and leaves wall swatches and the plan alone", () => {
    // A ground tile is bigger than a swatch, so a swatch anchored at the drawing origin showed
    // whatever happened to fall in it — the paving swatch missed both 600 mm joints. Each ground
    // swatch now carries an `origin` (and, where its tile is shrunk, a `zoom`) that puts a chosen
    // point of the tile at the swatch centre; a wall swatch and every surface on the plan carry
    // neither, so their bytes are what they were.
    const kinds = ["lawn", "planting", "paving", "deck", "gravel", "water", "driveway", "sand", "soil"];
    const body = kinds.map((k, i) => `  outdoor ${k} at (${i * 5000},9000) size 4000x3000`).join("\n");
    const src = `plan "L" {\n  units mm\n  paper A1 landscape\n  scale 1:100\n  legend\n${BOX}\n${ROOM}\n${body}\n}\n`;
    const { scene, svg } = compile(src, { noCache: true });
    const hatches = scene!.nodes.filter((n) => n.prim.t === "hatch");
    const swatches = hatches.filter((n) => n.layer === "annotations");
    const onPlan = hatches.filter((n) => n.layer !== "annotations");
    expect(swatches.length).toBe(GROUND_MATERIALS.length + 1);
    for (const n of onPlan) {
      const p = n.prim as Extract<typeof n.prim, { t: "hatch" }>;
      expect(p.origin, `${p.material} on the plan`).toBeUndefined();
      expect(p.zoom, `${p.material} on the plan`).toBeUndefined();
    }
    for (const n of swatches) {
      const p = n.prim as Extract<typeof n.prim, { t: "hatch" }>;
      if (p.material === "poche") {
        expect(p.origin).toBeUndefined();
        expect(p.zoom).toBeUndefined();
        continue;
      }
      expect(p.origin, `${p.material} swatch is re-framed`).toBeDefined();
      // The paving swatch puts its tile CENTRE — where both joints cross — at the swatch centre.
      if (p.material === "paving") {
        const box = p.region[0]!;
        const cx = (Math.min(...box.map((q) => q.x)) + Math.max(...box.map((q) => q.x))) / 2;
        const cy = (Math.min(...box.map((q) => q.y)) + Math.max(...box.map((q) => q.y))) / 2;
        const tile = hatchTileMm({ material: "paving", scale: 1, angle: 0 }, scene!.sizes.hatchGap);
        expect(p.origin!.x + (p.zoom ?? 1) * (tile / 2)).toBeCloseTo(cx, 6);
        expect(p.origin!.y + (p.zoom ?? 1) * (tile / 2)).toBeCloseTo(cy, 6);
      }
    }
    // The SVG re-frames exactly the ground swatches, one per material, by a transform on their own path.
    expect((svg.match(/<path d="[^"]*" transform="translate\(/g) ?? []).length).toBe(GROUND_MATERIALS.length);
  });

  it("a scatter swatch (turf, gravel, tarmac) holds six to twelve of its pattern's marks", () => {
    // A legend swatch reads as its material only by showing several marks: at the plan's own
    // tile size the turf swatch held two tufts, the gravel three marks and the tarmac four
    // specks. The marks are read off the `<pattern>` markup the drawing emits (a circle's
    // centre; a tuft's middle blade's foot), tiled from the swatch's own `origin` at its own
    // `zoom`, and counted where the centre falls inside the swatch box.
    const SCATTER = ["grass", "gravel", "tarmac"] as const;
    const marksOf = (material: string, gap: number): { pts: [number, number][]; w: number; h: number } => {
      const markup = hatchPattern({ material, scale: 1, angle: 0 }, { fmt: String, gap, thin: 1, base: "", line: "" });
      const tile = /^<pattern [^>]*?width="([^"]*)" height="([^"]*)"/.exec(markup)!;
      const pts: [number, number][] = [];
      for (const m of markup.matchAll(/<circle cx="([^"]+)" cy="([^"]+)"/g)) pts.push([Number(m[1]), Number(m[2])]);
      for (const m of markup.matchAll(/<path d="M[^ ]+ L[^ ]+ M([^,]+),([^ ]+) /g))
        pts.push([Number(m[1]), Number(m[2])]);
      return { pts, w: Number(tile[1]), h: Number(tile[2]) };
    };
    const body = `  outdoor lawn at (0,9000) size 4000x3000\n  outdoor gravel at (5000,9000) size 4000x3000\n  outdoor driveway at (10000,9000) size 4000x3000`;
    for (const sheet of ["  paper A1 landscape\n  scale 1:100\n", "  paper A2 landscape\n  scale 1:50\n", ""]) {
      const src = `plan "L" {\n  units mm\n${sheet}  legend\n${BOX}\n${ROOM}\n${body}\n}\n`;
      const { scene } = compile(src, { noCache: true });
      const gap = scene!.sizes.hatchGap;
      const counted: string[] = [];
      for (const n of scene!.nodes) {
        if (n.prim.t !== "hatch" || n.layer !== "annotations") continue;
        const p = n.prim;
        if (!(SCATTER as readonly string[]).includes(p.material)) continue;
        const { pts, w, h } = marksOf(p.material, gap);
        // The control: the reader found this pattern's marks at all (a tile of none counts none).
        expect(pts.length, `${p.material} marks per tile`).toBeGreaterThanOrEqual(4);
        const zoom = p.zoom ?? 1;
        const xs = p.region[0]!.map((q) => q.x);
        const ys = p.region[0]!.map((q) => q.y);
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        let inside = 0;
        for (let k = Math.floor((x0 - p.origin!.x) / (zoom * w)) - 1; (k - 1) * zoom * w + p.origin!.x < x1; k++) {
          for (let l = Math.floor((y0 - p.origin!.y) / (zoom * h)) - 1; (l - 1) * zoom * h + p.origin!.y < y1; l++) {
            for (const [px, py] of pts) {
              const x = p.origin!.x + zoom * (px + k * w);
              const y = p.origin!.y + zoom * (py + l * h);
              if (x > x0 && x < x1 && y > y0 && y < y1) inside++;
            }
          }
        }
        const where = `${p.material} swatch, ${sheet ? sheet.trim().replace(/\s+/g, " ") : "no sheet"}`;
        expect(inside, where).toBeGreaterThanOrEqual(6);
        expect(inside, where).toBeLessThanOrEqual(12);
        counted.push(p.material);
      }
      expect(counted.sort()).toEqual([...SCATTER]);
    }
  });
});

// ---------------------------------------------------------------------------
// 6 — the refusals, in both directions
// ---------------------------------------------------------------------------

describe("outdoor — refuses rather than approximating", () => {
  it("E_OUTDOOR_SIZE on a non-positive extent, and not on a positive one", () => {
    expect(errorsOf(plan(`  outdoor lawn at (0,0) size 0x4000`))).toContain("E_OUTDOOR_SIZE");
    expect(errorsOf(plan(`  outdoor lawn at (0,0) size 4000x0`))).toContain("E_OUTDOOR_SIZE");
    expect(errorsOf(plan(`  outdoor lawn at (0,0) size 4000x4000`))).toEqual([]);
  });

  it("E_OUTDOOR_POLY_DEGENERATE on a collinear ring", () => {
    expect(errorsOf(plan(`  outdoor paving polygon (0,0) (2000,0) (4000,0)`))).toContain("E_OUTDOOR_POLY_DEGENERATE");
  });

  it("E_OUTDOOR_POLY_SELF_INTERSECT on a bow-tie", () => {
    expect(errorsOf(plan(`  outdoor deck polygon (0,0) (4000,4000) (4000,0) (0,4000)`))).toContain(
      "E_OUTDOOR_POLY_SELF_INTERSECT",
    );
  });

  it("a polygonal BALCONY is refused, by name, rather than railed wrong", () => {
    // Deferred deliberately: the rail derivation and the frame transform are both written
    // on four named edges, and a ring has none.
    expect(errorsOf(plan(`  outdoor balcony polygon (0,0) (4000,0) (4000,3000) (0,3000)`))).toContain(
      "E_OUTDOOR_POLY_DEGENERATE",
    );
  });

  it("E_OUTDOOR_RAIL on a kind with no railing — refused, never ignored", () => {
    expect(errorsOf(plan(`  outdoor deck at (0,0) size 4000x3000 rail all`))).toContain("E_OUTDOOR_RAIL");
    expect(errorsOf(plan(`  outdoor balcony at (0,0) size 4000x3000 rail all`))).toEqual([]);
  });

  it("an unknown kind is a parse error naming the closed set", () => {
    const d = compile(plan(`  outdoor meadow at (0,0) size 4000x3000`), { noCache: true }).diagnostics;
    expect(d.some((x) => /Unknown outdoor kind "meadow"/.test(x.message))).toBe(true);
    // The list grew by two words (card RM8.7), so a mistyped kind's text moved, and nothing else did:
    // pinned whole, with the hint a near word earns.
    const sandy = compile(plan(`  outdoor sandy at (0,0) size 4000x3000`), { noCache: true }).diagnostics;
    expect(sandy.map((x) => x.message)).toContain(
      'Unknown outdoor kind "sandy" — did you mean "sand"? (available: lawn, planting, paving, deck, gravel, water, driveway, patio, balcony, sand, soil)',
    );
  });

  it("sand and soil (card RM8.7): their own hatch over the paving tint, on their own CAD layers", () => {
    const src = (k: string) => plan(`  outdoor id=g ${k} at (0,0) size 4000x3000`);
    for (const [kind, layer, dxf] of [
      ["sand", "L-SITE", "AR-SAND"],
      ["soil", "L-PLNT", "EARTH"],
    ] as const) {
      const out = compile(src(kind), { noCache: true });
      expect(out.errors, kind).toEqual([]);
      expect(out.svg, kind).toContain(`<pattern id="hatch-${kind}"`);
      expect(out.svg, kind).toContain(`url(#hatch-${kind})`);
      const tint = out.scene!.nodes.find(
        (n) => n.layer !== "annotations" && n.prim.t === "polygon" && n.paint?.fill === DEFAULT_THEME.paving,
      );
      expect(tint, `${kind} sits on the paving tint`).toBeDefined();
      const dxfText = toDxf(out.scene!);
      expect(dxfText, kind).toContain(dxf);
      expect(dxfText, kind).toContain(layer);
    }
  });

  // Card RM8.7b: the legend swatch is drawn on the tint the surface is, read off the same `GROUND` row.
  const legendPlan = (pre: string, body: string) =>
    plan(`${pre}  paper A2 landscape\n  scale 1:100\n  legend\n${BOX}\n${ROOM}\n${body}`);
  /** The legend swatch of `material` and the node drawn just before it (its tint, when it has one). */
  const swatchOf = (src: string, material: string) => {
    const { scene, svg } = compile(src, { noCache: true });
    const nodes = scene!.nodes;
    const i = nodes.findIndex((n) => n.layer === "annotations" && n.prim.t === "hatch" && n.prim.material === material);
    const surface = nodes.find(
      (n) => n.layer === "floor" && OUTDOOR_LAYERS.includes(n.layerName ?? "") && n.prim.t === "polygon",
    );
    return { svg, nodes, swatch: nodes[i], under: i > 0 ? nodes[i - 1] : undefined, surface };
  };

  it("only `sand` and `soil` keep their tint in a stand-in, and every theme gives it (the GROUND table pins it)", () => {
    const keeping = OUTDOOR_KINDS.filter((k) => {
      const m = groundMaterial(k);
      return m !== null && groundTintUnder(DEFAULT_THEME, m) !== undefined;
    });
    expect(keeping).toEqual(["sand", "soil"]);
    for (const [name, layer] of Object.entries(THEMES)) {
      const t = mergeTheme(layer);
      for (const k of keeping) expect(groundTintUnder(t, groundMaterial(k)!), `${k} under ${name}`).toBe(t.paving);
    }
    expect(groundTintUnder(DEFAULT_THEME, "poche"), "a wall material is no ground").toBeUndefined();
  });

  for (const kind of ["sand", "soil"] as const) {
    it(`${kind}: its legend swatch is drawn on the surface's tint, under \`rendered\` and the default`, () => {
      for (const [pre, theme] of [
        ["  theme rendered\n", mergeTheme(THEMES.rendered)],
        ["", DEFAULT_THEME],
      ] as const) {
        const src = legendPlan(pre, `  outdoor ${kind} at (0,6000) size 4000x3000`);
        const { nodes, swatch, under, surface } = swatchOf(src, groundMaterial(kind)!);
        const tint = groundTintUnder(theme, groundMaterial(kind)!);
        expect(tint, kind).toBe(theme.paving);
        expect(swatch, `${kind} has a legend row`).toBeDefined();
        // The SVG plan paints that tint under the pattern under this theme too.
        expect(surface?.paint.fill, "the swatch's tint is the surface's own").toBe(tint);
        // The swatch's frame takes the tint and is drawn under the pattern.
        expect(under?.layer).toBe("annotations");
        expect(under?.prim.t).toBe("polygon");
        expect(under?.paint.fill).toBe(tint);
        expect(under?.paint.stroke).toBe(theme.annotation);
        const box = swatch!.prim.t === "hatch" ? swatch!.prim.region[0] : [];
        expect(under!.prim.t === "polygon" && under!.prim.pts).toEqual(box);
        // One loop on the swatch's box, so a DXF gets the frame once, not a fill-only copy under it.
        const onBox = nodes.filter((n) => n.prim.t === "polygon" && JSON.stringify(n.prim.pts) === JSON.stringify(box));
        expect(onBox).toHaveLength(1);
      }
    });
  }

  it("an older kind's swatch draws no tint under it (byte identity), and `style outdoor` tints the swatch too", () => {
    for (const kind of ["lawn", "paving", "gravel"] as const) {
      const { swatch, under } = swatchOf(
        legendPlan("  theme rendered\n", `  outdoor ${kind} at (0,6000) size 4000x3000`),
        groundMaterial(kind)!,
      );
      expect(swatch, kind).toBeDefined();
      expect(under?.prim.t, kind).not.toBe("polygon");
      expect(groundTintUnder(mergeTheme(THEMES.rendered), groundMaterial(kind)!), kind).toBeUndefined();
    }
    const styled = legendPlan('  style outdoor { fill: "#e8e0d0" }\n', "  outdoor sand at (0,6000) size 4000x3000");
    const { under, surface } = swatchOf(styled, "sand");
    expect(surface?.paint.fill).toBe("#e8e0d0");
    expect(under?.paint.fill).toBe("#e8e0d0");
  });
});

// ---------------------------------------------------------------------------
// 7 — the two lint rules, each with a counterexample
// ---------------------------------------------------------------------------

describe("outdoor — W_OUTDOOR_OVERLAPS_ROOM", () => {
  it("fires when a surface is laid over a room's floor", () => {
    expect(codesOf(plan(`${BOX}\n${ROOM}\n  outdoor paving at (1000,1000) size 3000x2000`))).toContain(
      "W_OUTDOOR_OVERLAPS_ROOM",
    );
  });

  it("does NOT fire on a surface that merely abuts the building", () => {
    // A patio flush against the house shares the room's edge exactly, which is the case
    // an area threshold was going to exist to forgive — and the exact predicate already
    // does, because `polygonsOverlap` needs INTERIOR overlap.
    expect(codesOf(plan(`${BOX}\n${ROOM}\n  outdoor paving at (0,5000) size 8000x3000`))).not.toContain(
      "W_OUTDOOR_OVERLAPS_ROOM",
    );
  });

  it("does NOT fire on a surface well clear of the building", () => {
    expect(codesOf(plan(`${BOX}\n${ROOM}\n  outdoor lawn at (12000,0) size 6000x6000`))).not.toContain(
      "W_OUTDOOR_OVERLAPS_ROOM",
    );
  });

  it("is exact on a CONCAVE room — a surface in the notch is not on the floor", () => {
    // The room is a U; the surface sits in the bite, which its BOUNDING BOX contains and
    // its floor does not. A bbox answer here would be a plain lie.
    const u = `  room id=u polygon (0,0) (9000,0) (9000,9000) (6000,9000) (6000,3000) (3000,3000) (3000,9000) (0,9000) label "U"`;
    expect(codesOf(plan(`${u}\n  outdoor paving at (3500,4000) size 2000x4000`))).not.toContain(
      "W_OUTDOOR_OVERLAPS_ROOM",
    );
    // …and it still fires on the same plan when the surface is moved onto a real limb.
    expect(codesOf(plan(`${u}\n  outdoor paving at (500,1000) size 2000x4000`))).toContain("W_OUTDOOR_OVERLAPS_ROOM");
  });

  it("reports a surface over many rooms ONCE", () => {
    const two = `  room id=a at (0,0) size 4000x4000\n  room id=b at (4000,0) size 4000x4000`;
    const hits = codesOf(plan(`${two}\n  outdoor lawn at (0,0) size 8000x4000`)).filter(
      (c) => c === "W_OUTDOOR_OVERLAPS_ROOM",
    );
    expect(hits).toHaveLength(1);
  });
});

describe("outdoor — W_BALCONY_NO_DOOR", () => {
  it.each(["door", "window"])("uses the %s host thickness even with a thicker wall elsewhere", (kind) => {
    const check = (gap: number, thickness: number, turn: string) => {
      const src = plan(`  component A() {
    wall id=w exterior thickness ${thickness} { (0,0) (4000,0) }
    ${kind} on w at 2000 width 900
    outdoor balcony at (0,${gap}) size 4000x1500
    wall partition thickness 600 { (9000,0) (10000,0) }
  }
  place A() as a at (0,0) ${turn}`);
      expect(describePlan(src).ok).toBe(true);
      return lint(src).filter((d) => d.code === "W_BALCONY_NO_DOOR");
    };
    for (const turn of ["", "rotate 90 mirror x"]) {
      expect(check(500, 100, turn)[0]?.message).toContain("within 100 mm");
      expect(check(101, 100, turn)).toHaveLength(1);
      expect(check(100, 100, turn)).toEqual([]);
      expect(check(500, 500, turn)).toEqual([]);
    }
  });

  it("describes mixed host thicknesses without quoting a shared distance or a distant window", () => {
    const src = plan(`  wall id=thin exterior thickness 100 { (0,0) (4000,0) }
  window fixed on thin at 2000 width 900
  outdoor balcony at (0,500) size 4000x1500
  wall id=thick exterior thickness 600 { (9000,0) (13000,0) }
  door on thick at 2000 width 900`);
    expect(describePlan(src).ok).toBe(true);
    expect(lint(src).find((d) => d.code === "W_BALCONY_NO_DOOR")?.message).toContain(
      "no door or window within one wall thickness",
    );
    const farther = src.replace("(0,500)", "(0,700)");
    expect(describePlan(farther).ok).toBe(true);
    expect(lint(farther).find((d) => d.code === "W_BALCONY_NO_DOOR")?.message).toContain(
      "no door or window within 600 mm",
    );
  });

  it("fires on a balcony with no opening within reach", () => {
    expect(codesOf(plan(`${BOX}\n${ROOM}\n  outdoor balcony at (0,9000) size 4000x1600`))).toContain(
      "W_BALCONY_NO_DOOR",
    );
  });

  it("does NOT fire when a door serves it", () => {
    // The door sits at 30% along the ring of the 8x5 box — on the bottom facade — and the
    // balcony hangs off exactly that facade.
    const src = plan(
      `${BOX}\n${ROOM}\n  door id=d on w1 at 75% width 900\n  outdoor balcony at (0,5000) size 4000x1600`,
    );
    expect(codesOf(src)).not.toContain("W_BALCONY_NO_DOOR");
  });

  it("a WINDOW serves it too — a full-height window is a normal way out", () => {
    const src = plan(
      `${BOX}\n${ROOM}\n  window id=win on w1 at 75% width 1600\n  outdoor balcony at (0,5000) size 4000x1600`,
    );
    expect(codesOf(src)).not.toContain("W_BALCONY_NO_DOOR");
  });

  describe("a window the plan says stops above the floor", () => {
    // The window is 800 mm into the south facade's span, in front of the balcony.
    const withWindow = (clauses: string, extra = ""): string =>
      plan(
        `${BOX}\n${ROOM}\n  window id=win on w1 at 75% width 1600${clauses}\n${extra}\n  outdoor id=bal balcony at (0,5000) size 4000x1600`,
      );
    const of = (src: string) => lint(src).filter((d) => d.code === "W_BALCONY_NO_DOOR");

    it("no `sill` clause counts: the 900 mm is the default, and the plan has not said", () => {
      expect(of(withWindow(""))).toEqual([]);
      expect(of(withWindow(" head 2400"))).toEqual([]);
    });

    it("`sill 0` counts: it is a floor-length window", () => {
      expect(of(withWindow(" sill 0"))).toEqual([]);
      expect(of(withWindow(" sill 0 head 2400"))).toEqual([]);
    });

    it("an authored sill above the floor does not, even at the default's own 900", () => {
      for (const [clause, at] of [
        [" sill 900", "900"],
        [" sill 1", "1"],
        [" sill 300 head 2400", "300"],
      ] as const) {
        const [d, ...rest] = of(withWindow(clause));
        expect(rest).toEqual([]);
        expect(d?.message).toBe(
          `The balcony off "Hall" has no door within 200 mm of any of its edges, and the window there has its sill at ${at} mm, so there is no way onto it. Add a door, or bring the window down to the floor.`,
        );
        expect(d?.hints).toEqual([
          "The balcony is `bal`. Add a `door` on the wall it hangs off, or write `sill 0` on window `win`.",
        ]);
      }
    });

    it("the hint at its word: `sill 0`, or a door, clears it", () => {
      expect(of(withWindow(" sill 0"))).toEqual([]);
      expect(of(withWindow(" sill 900", "  door id=d on w1 at 70% width 800"))).toEqual([]);
    });

    it("one window that reaches the floor is enough, and a door beside a high window still serves", () => {
      expect(of(withWindow(" sill 900", "  window id=low on w1 at 70% width 800 sill 0"))).toEqual([]);
      expect(of(withWindow(" sill 900", "  door id=d on w1 at 70% width 800"))).toEqual([]);
    });

    it("two high windows: the lowest is given, and an unnamed window is named by its width", () => {
      const src = withWindow(" sill 1200", "  window on w1 at 70% width 800 sill 900");
      const [d] = of(src);
      expect(d?.message).toContain("the lowest of the 2 windows there has its sill at 900 mm");
      expect(d?.hints?.[0]).toContain("write `sill 0` on window `win` or the 800 mm window");
    });

    it("the sill survives `place`: an authored one stays authored in an instance", () => {
      const src = plan(`  component bay() {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
    room id=r at (0,0) size 8000x5000 label "Hall" uses living
    window id=win on w at 75% width 1600 sill 900
    outdoor id=bal balcony at (0,5000) size 4000x1600
  }
  place bay() as a at (0,0) rotate 90`);
      expect(of(src)).toHaveLength(1);
      expect(of(src)[0]?.message).toContain("has its sill at 900 mm");
    });
  });

  it("cannot fire on any other kind", () => {
    for (const k of OUTDOOR_KINDS.filter((x) => x !== "balcony")) {
      expect(codesOf(plan(`${BOX}\n${ROOM}\n  outdoor ${k} at (0,9000) size 4000x1600`)), k).not.toContain(
        "W_BALCONY_NO_DOOR",
      );
    }
  });
});

// ---------------------------------------------------------------------------
// 8 — `arch fmt` round-trips every clause
// ---------------------------------------------------------------------------

describe("outdoor — `arch fmt` returns the same plan", () => {
  const roundTrips = async (body: string): Promise<void> => {
    const { format } = await import("../src/format.js");
    const src = plan(body);
    const once = format(src);
    // Idempotent (a fmt of a fmt is a fixed point) …
    expect(format(once)).toBe(once);
    // …and semantically identical, which is the claim that matters: a dropped clause makes `fmt` silently return a DIFFERENT drawing.
    expect(compile(once, { noCache: true }).svg).toBe(compile(src, { noCache: true }).svg);
    expect(JSON.stringify(describePlan(once))).toBe(JSON.stringify(describePlan(src)));
  };

  it("the rectangle spelling, with a label", () => roundTrips(`  outdoor id=g lawn at (0,0) size 6000x4000 label "G"`));
  it("the ring spelling", () => roundTrips(`  outdoor paving polygon (0,0) (6000,0) (6000,3000) (2000,3000)`));
  it("an authored rail list", () => roundTrips(`${BOX}\n  outdoor balcony at (0,5200) size 4000x1600 rail top left`));
  it("`rail none` — the clause that must NOT be dropped", () =>
    roundTrips(`${BOX}\n  outdoor balcony at (0,5200) size 4000x1600 rail none`));
  it("a DERIVED rail is not printed as if it were authored", async () => {
    const { format } = await import("../src/format.js");
    // The source wrote no `rail`, so the formatted source must not grow one — printing
    // the derived set would freeze it against later edits to the walls it came from.
    const src = plan(`${BOX}\n  outdoor balcony at (0,5200) size 4000x1600`);
    expect(format(src)).not.toMatch(/\brail\b/);
  });
});
