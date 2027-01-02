/**
 * A mirrored `place` draws the mirror-image SYMBOL.
 *
 * The defect was silent: `place … mirror` reflected a fixture's footprint, its owning room
 * and its derived quarter-turn, and left the drawing inside that footprint alone, so a
 * mirrored wing drew a LEFT-handed `sofa_l` in a right-handed room with every number
 * correct. Nothing could fail, because no test asked what the mirrored instance DREW.
 *
 * So every case here asks by CONSEQUENCE, on compiled Scenes, and in both directions:
 *
 *  - a handed symbol placed mirrored draws the reflection of the plain one (and, crucially,
 *    is NOT the plain one);
 *  - a symbol with a vertical mirror axis placed mirrored is **byte-identical** to the plain
 *    one — the flip must not perturb a symbol that has no handedness;
 *  - both axes (`mirror x`, `mirror y`) and a double mirror, which composes back to the
 *    identity because a frame is exact and composable.
 *
 * ## The pairing trick every case is built on
 *
 * `place c() as a at (0,0)` and `place c() as a at (W,0) mirror x` land a W-wide component
 * on **the same box**: the reflection about the instance's own origin maps local `[0,W]` to
 * `[−W,0]`, and the translation puts it back. So for a component whose walls and room are
 * themselves symmetric about that midline, the two plans differ in exactly one thing — the
 * handedness of the drawn symbol — and the whole SVG can be compared byte-for-byte with no
 * node bookkeeping at all. `mirror y` gets the same treatment about `(0,H)`.
 */

import { resolve } from "../src/resolve-full.js";
import { describe, expect, it } from "vitest";
import { compile, describe as describeSource } from "../src/index.js";
import { fixtureGlyph } from "../src/elements/fixtures-glyphs.js";
import { CANONICAL_FIXTURES } from "../src/elements/fixture-families.js";
import { marksEqual, mirrorNode } from "../src/elements/glyph-chirality.js";
import { defaultFootprint, fixtureSpec } from "../src/fixtures-catalog.js";
import { DEFAULT_THEME } from "../src/theme.js";
import { rotateNode } from "../src/elements/furniture.js";
import { parse } from "../src/parser.js";
import { toScene } from "../src/scene-plain.js";
import type { RenderSizes, SceneNode } from "../src/scene.js";
import { mapSceneNode } from "../src/elements/glyph-lib.js";
import { pathExtentPoints } from "./helpers/glyph-extent.js";
import { GRID_ON_MAIN } from "./handedness-grid-baseline.js";
import {
  GRID_SIDES,
  SURVEY_FOOTPRINTS,
  SURVEY_OFFSETS,
  surveyGrid,
  surveyHandedness,
} from "./helpers/handedness-survey.js";
import { settleWorkerRpc } from "./helpers/event-loop.js";

/** Real pen sizes, taken from a real scene rather than invented — as the glyph suites do. */
const SIZES: RenderSizes = toScene(
  resolve(parse(`plan "G" { units mm room id=r at (0,0) size 6000x5000 label "R" }`).plan!).ir,
).sizes;

/** The component box every paired plan uses: symmetric walls, one centred fixture. */
const W = 4000;
const H = 4000;

/**
 * A plan holding ONE instance of a one-fixture component, either plain or mirrored onto the
 * same box. `size` is given explicitly so nothing depends on a catalogued footprint.
 *
 * The fixture is CENTRED in the component box, which is what makes the pairing exact: the
 * reflection maps the box onto itself and the centred footprint onto itself, so the two
 * plans agree about every coordinate in the drawing and can only disagree about the marks
 * INSIDE that footprint. Place the piece off-centre and the reflection moves it — a real
 * difference, but not the one under test.
 */
function paired(category: string, mirror: "" | "x" | "y", size = "2600x1600", rotate = 0, label = ""): string {
  const [w, h] = size.split("x").map(Number) as [number, number];
  const at = mirror === "x" ? `(${W},0)` : mirror === "y" ? `(0,${H})` : "(0,0)";
  const clause = mirror ? ` mirror ${mirror}` : "";
  const turn = rotate ? ` rotate ${rotate}` : "";
  const text = label ? ` label "${label}"` : "";
  return `plan "chirality" {
  component c() {
    wall id=w exterior thickness 200 { (0,0) (${W},0) (${W},${H}) (0,${H}) close }
    room id=r at (0,0) size ${W}x${H} label "Room"
    furniture ${category} at (${(W - w) / 2},${(H - h) / 2}) size ${size}${turn}${text} in r
  }
  place c() as a at ${at}${clause}
}`;
}

/** The centred footprint `paired` puts a `w x h` piece on, in plan coordinates. */
const centred = (w: number, h: number) => ({ cx: W / 2, cy: H / 2, x: (W - w) / 2, y: (H - h) / 2 });

function svgOf(src: string): string {
  const out = compile(src);
  expect(out.errors, `compile errors: ${out.errors.join(" | ")}`).toEqual([]);
  return out.svg;
}

function furnitureNodes(src: string): SceneNode[] {
  const out = compile(src);
  expect(out.errors, `compile errors: ${out.errors.join(" | ")}`).toEqual([]);
  return out.scene!.nodes.filter((n) => n.layer === "furniture");
}

describe("a mirrored `place` draws the mirror-image symbol", () => {
  it("`sofa_l` mirrored about x draws the reflection of the plain one, not a copy of it", () => {
    const plain = furnitureNodes(paired("sofa_l", ""));
    const flipped = furnitureNodes(paired("sofa_l", "x"));
    expect(plain.length).toBeGreaterThan(3);
    // The two instances occupy the SAME box, so the axis is the shared footprint centre:
    // the piece is 2600 wide at x = 700.
    const axis = centred(2600, 1600).cx;
    // The mirrored instance draws exactly what reflecting the plain one draws …
    expect(
      marksEqual(
        flipped,
        plain.map((n) => mirrorNode(n, axis)),
      ),
    ).toBe(true);
    // … and that is a DIFFERENT drawing, which is the half the old code got wrong: before
    // this fix `flipped` was `plain`, and the first assertion alone would have passed for a
    // symmetric symbol.
    expect(marksEqual(flipped, plain)).toBe(false);
  });

  it("`mirror y` is handled too — the same reflection, a different derived quarter-turn", () => {
    const plain = furnitureNodes(paired("sofa_l", ""));
    const flipped = furnitureNodes(paired("sofa_l", "y"));
    // `M = R(m)·Fx` for every reflecting frame, so `mirror y` is `R(180)` composed with the
    // SAME glyph reflection: reflect about the footprint's vertical centre, then turn 180°
    // about its centre — which is a reflection about the HORIZONTAL centre line.
    const flipY = (n: SceneNode): SceneNode =>
      rotate180(mirrorNode(n, centred(2600, 1600).cx), centred(2600, 1600).cx, centred(2600, 1600).cy);
    expect(marksEqual(flipped, plain.map(flipY))).toBe(true);
    expect(marksEqual(flipped, plain)).toBe(false);
  });

  it("a double mirror composes back to the identity, byte-for-byte", () => {
    // `place` inside a component body: the outer instance reflects, the inner one reflects
    // again, and the composed frame has `det = +1`. A frame is exact and composable, so the
    // drawing must be the one the un-mirrored nesting produces — not merely equivalent.
    const nest = (outer: string, inner: string): string => `plan "nest" {
  component leaf() {
    furniture sofa_l at (700,1200) size 2600x1600
  }
  component mid() {
    wall id=w exterior thickness 200 { (0,0) (${W},0) (${W},${H}) (0,${H}) close }
    place leaf() as l at ${inner ? `(${W},0)` : "(0,0)"}${inner}
  }
  place mid() as m at ${outer ? `(${W},0)` : "(0,0)"}${outer}
}`;
    expect(svgOf(nest(" mirror x", " mirror x"))).toBe(svgOf(nest("", "")));
    // …and one reflection alone is still a reflection (so the pin above is not vacuous).
    expect(svgOf(nest(" mirror x", ""))).not.toBe(svgOf(nest("", "")));
  });

  it("an AUTHORED placement clause and a handed symbol reflect together", () => {
    // The pairing fixture for the derived-position round-trip fix, which drops `_authored` in
    // the same arm of `transformGeometry` this change writes `_mirror` in. Two handed
    // facts meet the reflection here and get OPPOSITE answers, and only a plan that
    // carries BOTH can show they do not interfere:
    //
    //   * the placement CLAUSE (`in r anchor top-right`) names a corner of the instance's
    //     OWN room, which the reflection renames — so the piece must land at the mirrored
    //     corner, resolved in the local frame and carried across as a coordinate;
    //   * the drawn SYMBOL (`desk`, handed) must be the mirror image of the plain one.
    //
    // Neither branch can produce this fixture alone, which is exactly why it lives here:
    // a clean auto-merge is not evidence, and this is what would fail if one answer were
    // ever applied to the other's fact.
    const src = (m: "" | " mirror x"): string => `plan "cross" {
  component c() {
    wall id=w exterior thickness 200 { (0,0) (${W},0) (${W},${H}) (0,${H}) close }
    room id=r at (0,0) size ${W}x${H} label "Room"
    furniture id=d desk in r anchor top-right inset 300 size 1400x700
  }
  place c() as a at ${m ? `(${W},0)` : "(0,0)"}${m}
}`;
    const plain = furnitureNodes(src(""));
    const flipped = furnitureNodes(src(" mirror x"));
    // POSITION: `anchor top-right` puts the plain piece at x 2300..3700 and the mirrored
    // one at 300..1700 — the reflected corner, not the same one.
    expect(spanX(plain)).toEqual([2300, 3700]);
    expect(spanX(flipped)).toEqual([300, 1700]);
    // SYMBOL: translate the plain drawing onto the mirrored footprint, then reflect it.
    const onto = plain.map((n) => translateX(n, -2000));
    expect(
      marksEqual(
        flipped,
        onto.map((n) => mirrorNode(n, (300 + 1700) / 2)),
      ),
    ).toBe(true);
    // …and NOT merely moved, which is what the defect looked like.
    expect(marksEqual(flipped, onto)).toBe(false);
  });
});

describe("a symbol with no handedness is not perturbed", () => {
  // `table` and `bench` are the load-bearing pair: `bench` is the ONLY fixture in
  // `examples/museum-wing.arch`, the mirrored-`place` flagship, so this law is what keeps
  // that golden exactly where it is.
  //
  // The `mirror y` half compares against an unmirrored instance carrying `rotate 180`,
  // which is the quarter-turn `transformDeg` derives for that frame. That turn is NOT part
  // of this change and re-spells a symmetric drawing on its own (a 180° turn maps a
  // rectangle onto itself with its points in a different order), so comparing against the
  // unturned plain instance would measure the pre-existing rotation, not the chirality flip.
  for (const [category, size] of [
    ["table", "1600x900"],
    ["bench", "1800x600"],
    ["wc", "400x700"],
    ["shower", "900x900"],
    // The kitchen's three that a redraw must keep symmetric — `describe --facts symmetry` reads
    // handedness, so a stove, a sink or an oven that turned handed would move a semantic fact on
    // every plan with mirrored kitchens. Each at its catalogued footprint and at the thresholds
    // where its drawing changes (the sink's drainers and second bowl, the oven's hob).
    ["stove", "600x600"],
    ["stove", "900x600"],
    ["kitchen_sink", "800x600"],
    ["kitchen_sink", "1100x600"],
    ["kitchen_sink", "1200x600"],
    ["kitchen_sink", "1800x600"],
    ["oven", "600x600"],
    ["oven", "960x600"],
    ["oven", "1000x600"],
  ] as const) {
    it(`a mirrored \`${category}\` (${size}) is byte-identical to the plain one`, () => {
      expect(svgOf(paired(category, "x", size))).toBe(svgOf(paired(category, "", size)));
      expect(svgOf(paired(category, "y", size))).toBe(svgOf(paired(category, "", size, 180)));
    });
  }

  it("an UNCATALOGUED word keeps the labelled rectangle, mirrored or not", () => {
    // The fallback is a rectangle with a centred label — symmetric by construction, and
    // deliberately outside the mirroring branch, so this is a pin on the branch's placement
    // as much as on the drawing.
    expect(svgOf(paired("hammock", "x", "2000x800"))).toBe(svgOf(paired("hammock", "", "2000x800")));
  });

  it("an uncatalogued word's label, upright or turned, is the same mirrored or not (card AL4)", () => {
    // Text is never mirrored: a label turned along a tall piece reads bottom to top on the piece and
    // on its reflection alike, so neither axis gives the fallback a hand. Under `mirror y` the frame
    // derives `rotate 180`, and the label is the same as on the plain piece turned so.
    for (const size of ["2000x800", "300x1400"]) {
      const plain = svgOf(paired("hammock", "", size, 0, "Hammock"));
      expect(plain).toContain(">Hammock<");
      expect(svgOf(paired("hammock", "x", size, 0, "Hammock"))).toBe(plain);
      expect(svgOf(paired("hammock", "y", size, 0, "Hammock"))).toBe(
        svgOf(paired("hammock", "", size, 180, "Hammock")),
      );
    }
    // The pins above are not vacuous: the tall piece's label is the turned one.
    expect(svgOf(paired("hammock", "", "300x1400", 0, "Hammock"))).toContain('transform="rotate(-90 ');
  });

  it("the pairing trick really does put the two instances on the same box", () => {
    // Without this, every byte-identity case above could pass by drawing nothing anyone can
    // see. A plan with no fixture at all must be byte-identical either way — and a plan
    // with a HANDED one must not be, which is the case above.
    const bare = (m: string, at: string): string => `plan "bare" {
  component c() { wall id=w exterior thickness 200 { (0,0) (${W},0) (${W},${H}) (0,${H}) close } }
  place c() as a at ${at}${m}
}`;
    expect(svgOf(bare(" mirror x", `(${W},0)`))).toBe(svgOf(bare("", "(0,0)")));
  });

  it("a HANDED symbol is not byte-identical under either axis — the pins above are not vacuous", () => {
    expect(svgOf(paired("sofa_l", "x"))).not.toBe(svgOf(paired("sofa_l", "")));
    expect(svgOf(paired("sofa_l", "y"))).not.toBe(svgOf(paired("sofa_l", "", "2600x1600", 180)));
  });
});

/**
 * A `wall … retaining` soil band (BW15.5) is no glyph: it gains no handedness and carries none, it
 * follows its wall. Placed mirrored, the band mirrors with the geometry and stays on the face the
 * earth is on (design `docs/plans/product-roadmap/design/terrain-and-retaining.md` § 3.4), on the same
 * pairing trick as above: the wall runs along the box's top edge, the earth (room `soil`) below it.
 */
describe("a retaining wall's soil band mirrors with its wall", () => {
  const bank = (mirror: "" | "x" | "y"): string => {
    const at = mirror === "x" ? `(${W},0)` : mirror === "y" ? `(0,${H})` : "(0,0)";
    return `plan "chirality" {
  component c() {
    wall id=w garden thickness 200 retaining right { (0,0) (${W},0) }
    room id=soil at (0,0) size ${W}x2000 label "Soil"
  }
  place c() as a at ${at}${mirror ? ` mirror ${mirror}` : ""}
}`;
  };
  const band = (src: string) => {
    const out = compile(src);
    expect(out.errors, `compile errors: ${out.errors.join(" | ")}`).toEqual([]);
    const rings = out.scene!.nodes.flatMap((n) =>
      n.layerName === "L-PLNT" && n.prim.t === "hatch" ? [n.prim.region[0]!] : [],
    );
    expect(rings).toHaveLength(1);
    return rings[0]!.map((p) => `${p.x},${p.y}`).sort();
  };

  it("`mirror x` onto the same box draws the same band (its ring, as a set of points)", () => {
    expect(band(bank("x"))).toEqual(band(bank("")));
  });

  it("`mirror y` draws the plain band reflected: below the wall becomes above it, over the soil", () => {
    const reflected = band(bank(""))
      .map((s) => s.split(",").map(Number) as [number, number])
      .map(([x, y]) => `${x},${H - y}`)
      .sort();
    expect(band(bank("y"))).toEqual(reflected);
    expect(band(bank("y"))).not.toEqual(band(bank("")));
  });
});

describe("mirrorNode", () => {
  it("reverses an arc's sweep — a reflection reverses orientation", () => {
    const node: SceneNode = {
      layer: "furniture",
      prim: { t: "arc", center: { x: 100, y: 50 }, r: 20, start: { x: 120, y: 50 }, end: { x: 100, y: 70 }, sweep: 1 },
      paint: { stroke: "#000", width: 1 },
    };
    const m = mirrorNode(node, 100);
    expect(m.prim).toEqual({
      t: "arc",
      center: { x: 100, y: 50 },
      r: 20,
      start: { x: 80, y: 50 },
      end: { x: 100, y: 70 },
      sweep: 0,
    });
  });

  it("is an involution on the primitives a glyph draws", () => {
    const nodes = fixtureGlyph("sofa_l", { x: 0, y: 0, w: 2600, h: 1600 }, DEFAULT_THEME, SIZES)!;
    const twice = nodes.map((n) => mirrorNode(mirrorNode(n, 1300), 1300));
    expect(marksEqual(twice, nodes)).toBe(true);
  });
});

describe("the handedness survey", () => {
  /**
   * The families whose plan symbol has NO vertical mirror axis at its catalogued footprint,
   * measured by reflecting the drawing rather than read off a flag. `sofa_l` is the one
   * originally reported; the others are what looking rather than assuming turned up.
   *
   * `shrub` and `bbq` left the list with the outdoor redraw, each for a reason in its drawing:
   * the shrub is now a cloud of eight equal lobes on the D4 bearings (it was an irregular cloud),
   * and the barbecue a gas grill with a shelf EACH side (it had one, on the right).
   *
   * This is a RECORD of the survey, not the mechanism — `mirrorGlyph` derives handedness per
   * drawing, per footprint, so nothing reads this list. Redraw a symbol and it may move: that
   * is a finding to explain (did the redraw gain or lose a handed detail?) before it is a
   * line to edit.
   */
  const HANDED = [
    "bathtub",
    "bed",
    "double_bed",
    "desk",
    "island",
    "washer",
    "sofa_l",
    "piano",
    "bicycle",
    "motorcycle",
    "mailbox",
    "ev_charger",
    "mirror",
    "microwave",
    "chaise",
    "reception_desk",
  ];

  const handedAt = (category: string, w: number, h: number): boolean => {
    const nodes = fixtureGlyph(category, { x: 0, y: 0, w, h }, DEFAULT_THEME, SIZES);
    if (!nodes) throw new Error(`no glyph for ${category}`);
    return !marksEqual(
      nodes,
      nodes.map((n) => mirrorNode(n, w / 2)),
    );
  };

  it("exactly the recorded families are handed at their catalogued footprint", () => {
    const found = CANONICAL_FIXTURES.filter((c) => {
      const fp = defaultFootprint(c);
      return handedAt(c, fp?.along ?? 1000, fp?.depth ?? 600);
    });
    expect(found).toEqual(HANDED);
  });

  it("handedness is a property of the DRAWING, not of the family — which is why it is derived", () => {
    // Some families are handed at one aspect ratio and symmetric at another, because their
    // detail is tiled and the tile COUNT comes from the footprint. A per-family flag cannot
    // express that; asking the drawing can. This is the case that settled the design, so it
    // is pinned rather than described. (`hedge` was one: its scallops alternated in size, so
    // an even count was handed. It is now one band of uniform scallops, symmetric at every
    // aspect — `test/glyphs-outdoor.test.ts` holds it there.)
    for (const c of ["counter", "upper_cabinet"]) {
      expect(handedAt(c, 1000, 600), `${c} @ 1000x600`).toBe(false);
      expect(handedAt(c, 2000, 500), `${c} @ 2000x500`).toBe(true);
    }
    expect(handedAt("fridge", 600, 1000)).toBe(false);
    expect(handedAt("fridge", 1000, 600)).toBe(true);
  });
});

/**
 * The EXTENDED handedness survey, pinned against `main`.
 *
 * Measured on `main` @ 22bce44 (v1.38.0 + agent docs) — the checkout every visual-polish branch
 * forks from — with `npx tsx test/helpers/handedness-survey.ts <a git archive of it>`, and re-measured
 * there with the TIE-ROBUST key this branch ships (that extract with only `glyph-chirality.ts`'s
 * key changed: `fmt4` after a 1e-7 mm nudge off the `x.xxxx5` rounding ties), so main and the
 * tip are read by the same instrument; on main the table came out identical to the first
 * measurement, cell for cell. The survey runs `analyze/symmetry.ts`'s own predicate (`marksEqual` against the glyph's mirror image, at
 * unit pens, the rect placed at `cx − w/2`) over every family x seven footprints x three
 * absolute positions. A row is `SURVEY_FOOTPRINTS` in order — catalogue, square, portrait 1:3,
 * landscape 3:1, 640, 777, 555x900 — each as three characters for `at (0,0)`, `(100,100)`,
 * `(1000,1000)`: `H` handed, `.` not.
 *
 * THE RULE (visual-polish programme): a family may never GAIN handedness at a cell where `main`
 * was symmetric — a redraw that does has put an asymmetric mark (or an ulp-dependent structure)
 * into a symmetric symbol, which flips `describe --facts symmetry` and mirrored-`place` bytes. A
 * family MAY lose handedness only by being listed in {@link LOST_HANDEDNESS} with the reason its
 * old handed mark was decorative. Never re-measure this table to green the test.
 */
const HANDED_ON_MAIN: Readonly<Record<string, string>> = {
  wc: "... ... ... ... ... ... ...",
  basin: "... ... ... ... ... ... ...",
  shower: "... ... ... ... ... ... ...",
  bathtub: "HHH HHH HHH HHH HHH HHH HHH",
  kitchen_sink: "... ... ... ... ... ... ...",
  counter: "... ... ... ... ... ... ...",
  stove: "... ... ... ... ... ... ...",
  fridge: "... ... ... HHH ... ... ...",
  bed: "HHH HHH HHH HHH HHH HHH HHH",
  double_bed: "HHH HHH HHH HHH HHH HHH HHH",
  nightstand: "... ... ... ... ... ... ...",
  wardrobe: "... ... ... ... ... ... ...",
  sofa: "... ... ... ... ... ... ...",
  armchair: "... ... ... ... ... ... ...",
  coffee_table: "... ... ... ... ... ... ...",
  tv_unit: "... ... ... ... ... ... ...",
  table: "... ... ... ... ... ... ...",
  dining_table: "... ... ... ... ... ... ...",
  chair: "... ... ... ... ... ... ...",
  stool: "... ... ... ... ... ... ...",
  bench: "... ... ... ... ... ... ...",
  desk: "HHH HHH HHH HHH HHH HHH HHH",
  office_chair: "... ... ... ... ... ... ...",
  bookshelf: "... ... ... ... ... ... ...",
  oven: "... ... ... ... ... ... ...",
  dishwasher: "... ... ... ... ... ... ...",
  island: "HHH HHH HHH HHH HHH HHH HHH",
  upper_cabinet: "... ... ... ... ... ... ...",
  washer: "HHH HHH HHH HHH HHH HHH HHH",
  dryer: "... ... ... ... ... ... ...",
  plant: "... ... ... ... ... ... ...",
  car: "... ... ... ... ... ... ...",
  rug: "... ... ... ... ... ... ...",
  sofa_l: "HHH HHH HHH HHH HHH HHH HHH",
  piano: "HHH HHH HHH HHH HHH HHH HHH",
  sun_lounger: "... ... ... ... ... ... ...",
  tree: "... ... ... ... ... ... ...",
  conifer: "... ... ... ... ... ... ...",
  shrub: "HHH HHH HHH HHH HHH HHH HHH",
  hedge: "... ... ... HHH ... ... ...",
  bbq: "HHH HHH HHH HHH HHH HHH HHH",
  outdoor_table: "... ... ... ... ... ... ...",
  outdoor_chair: "... ... ... ... ... ... ...",
  umbrella: "... ... ... ... ... ... ...",
  bicycle: "HHH HHH HHH HHH HHH HHH HHH",
  motorcycle: "HHH HHH ... HHH HHH HHH ...",
  hot_tub: "... ... ... ... ... ... ...",
  swing: "... ... ... ... ... ... ...",
  trampoline: "... ... ... ... ... ... ...",
  bin: "... ... ... ... ... ... ...",
  mailbox: "HHH HHH HHH HHH HHH HHH HHH",
  ev_charger: "HHH HHH HHH HHH HHH HHH HHH",
  pergola: "... ... ... ... ... ... ...",
  sandpit: "... ... ... ... ... ... ...",
  fire_pit: "... ... ... ... ... ... ...",
  shed: "... ... ... ... ... ... ...",
  clothesline: "... ... ... ... ... ... ...",
  bidet: "... ... ... ... ... ... ...",
  urinal: "... ... ... ... ... ... ...",
  laundry_sink: "... ... ... ... ... ... ...",
  water_heater: "... ... ... ... ... ... ...",
  mirror: "HHH HHH HHH HHH HHH HHH HHH",
  range_hood: "... ... ... ... ... ... ...",
  microwave: "HHH HHH HHH HHH HHH HHH HHH",
  bar_counter: "... ... ... ... ... ... ...",
  bunk_bed: "... ... ... ... ... ... ...",
  crib: "... ... ... ... ... ... ...",
  dresser: "... ... ... ... ... ... ...",
  vanity: "... ... ... ... ... ... ...",
  fireplace: "... ... ... ... ... ... ...",
  radiator: "... ... ... ... ... ... ...",
  sideboard: "... ... ... ... ... ... ...",
  loveseat: "... ... ... ... ... ... ...",
  chaise: "HHH HHH HHH HHH HHH HHH HHH",
  tv: "... ... ... ... ... ... ...",
  coat_rack: "... ... ... ... ... ... ...",
  shoe_cabinet: "HHH HHH HHH HHH HHH HHH HHH",
  meeting_table: "... ... ... ... ... ... ...",
  reception_desk: "HHH HHH HHH HHH HHH HHH HHH",
  filing_cabinet: "... ... ... ... ... ... ...",
  locker: "... ... ... ... ... ... ...",
  pool_table: "... ... ... ... ... ... ...",
  treadmill: "... ... ... ... ... ... ...",
  // The visual-assets tranche (V8): these families did not exist on `main`, so their rows were
  // measured on the branch that added them, with the same survey and key, and every cell is
  // symmetric. They pin the new symbols as unhanded: the rule below then holds them there.
  floor_lamp: "... ... ... ... ... ... ...",
  side_table: "... ... ... ... ... ... ...",
  console_table: "... ... ... ... ... ... ...",
  ottoman: "... ... ... ... ... ... ...",
  bean_bag: "... ... ... ... ... ... ...",
  pantry: "... ... ... ... ... ... ...",
  towel_rail: "... ... ... ... ... ... ...",
  palm: "... ... ... ... ... ... ...",
  flower_bed: "... ... ... ... ... ... ...",
  boulder: "... ... ... ... ... ... ...",
  picnic_table: "... ... ... ... ... ... ...",
  slide: "... ... ... ... ... ... ...",
  bollard: "... ... ... ... ... ... ...",
  bike_rack: "... ... ... ... ... ... ...",
  raised_bed: "... ... ... ... ... ... ...",
  whiteboard: "... ... ... ... ... ... ...",
  printer: "... ... ... ... ... ... ...",
  server_rack: "... ... ... ... ... ... ...",
  hospital_bed: "... ... ... ... ... ... ...",
  workstation: "... ... ... ... ... ... ...",
  // The new-families batch (product-roadmap RM8.9): measured on the branch that added them, with
  // the same survey and key; every cell is symmetric, so the rule below holds them unhanded.
  wall_ac: "... ... ... ... ... ... ...",
  condenser: "... ... ... ... ... ... ...",
  chest_freezer: "... ... ... ... ... ... ...",
  wine_fridge: "... ... ... ... ... ... ...",
  display_cabinet: "... ... ... ... ... ... ...",
  folding_screen: "... ... ... ... ... ... ...",
  daybed: "... ... ... ... ... ... ...",
  pool: "... ... ... ... ... ... ...",
  garden_gate: "... ... ... ... ... ... ...",
  gazebo: "... ... ... ... ... ... ...",
  greenhouse: "... ... ... ... ... ... ...",
  wall_art: "... ... ... ... ... ... ...",
  climber: "... ... ... ... ... ... ...",
  bamboo: "... ... ... ... ... ... ...",
  potted_tree: "... ... ... ... ... ... ...",
  stepping_stones: "... ... ... ... ... ... ...",
  squat_wc: "... ... ... ... ... ... ...",
};

/**
 * Families allowed to have LOST handedness relative to {@link HANDED_ON_MAIN}, each with the
 * reason its old handed mark was decorative rather than meaningful.
 */
const LOST_HANDEDNESS: Readonly<Record<string, string>> = {
  shoe_cabinet:
    "its one-way tilt diagonals were decoration that read as cross-bracing; the redraw is carcass, splits and centred pulls",
  shrub: "its irregular cloud (bearings 12°, 58°, … — lumps for texture) is now eight equal lobes on the D4 bearings",
  hedge:
    "its scallops alternated in size, so an even count per face (the 3:1 run) was handed; now uniform scallops on one closed band",
  bbq: "its one side shelf, on the right, was arbitrary; now a gas grill with a shelf each side",
  bicycle:
    "stood on end, its old diamond frame sat off the long axis; from above every tube is on the centre line, so it no longer does",
};

describe("the extended handedness survey, pinned against main", () => {
  const api = { CANONICAL_FIXTURES, fixtureGlyph, marksEqual, mirrorNode, defaultFootprint, DEFAULT_THEME };

  it("covers every family, every footprint and every offset", () => {
    expect(Object.keys(HANDED_ON_MAIN)).toEqual([...CANONICAL_FIXTURES]);
    const cells = SURVEY_FOOTPRINTS.length * SURVEY_OFFSETS.length;
    for (const [c, row] of Object.entries(HANDED_ON_MAIN)) expect(row.replace(/ /g, ""), c).toHaveLength(cells);
  });

  it("no family GAINS handedness where main was symmetric, and none loses it unlisted", () => {
    const now = surveyHandedness(api);
    const gained: string[] = [];
    const lost: string[] = [];
    for (const c of CANONICAL_FIXTURES) {
      const was = HANDED_ON_MAIN[c]!;
      const is = now[c]!;
      for (let i = 0; i < was.length; i++) {
        if (was[i] === "." && is[i] === "H") gained.push(`${c} @ cell ${i}`);
        if (was[i] === "H" && is[i] === "." && !(c in LOST_HANDEDNESS)) lost.push(`${c} @ cell ${i}`);
      }
    }
    expect(gained, "a symmetric family became HANDED — never allowed").toEqual([]);
    expect(lost, "a family lost handedness — list it in LOST_HANDEDNESS with its reason").toEqual([]);
  });

  it("the `symmetric` PILOT families are quarter-turn invariant too, at squares and offsets", () => {
    // The mirror survey above cannot see a quarter-turn defect, and a catalogued `S` family must
    // map onto itself under one. Measured on main with the same sweep, three S families already
    // fail it there — `rug` and `pool_table` (their long-axis detail picks a side on a square)
    // and `shrub` (deliberately irregular) — so this pins only the visual-polish PILOTS.
    const PILOTS = ["sofa", "loveseat", "armchair", "chair", "dining_table", "bed", "double_bed", "wc", "tree"];
    const symmetricPilots = PILOTS.filter((c) => fixtureSpec(c)?.symmetric === true);
    expect(symmetricPilots).toEqual(["dining_table", "tree"]);
    for (const c of symmetricPilots) {
      for (const s of [1, 400, 640, 777, 1000, 1500, 2400]) {
        for (const o of [0, 100, 1000]) {
          const cc = { x: o + s / 2, y: o + s / 2 };
          const nodes = fixtureGlyph(c, { x: cc.x - s / 2, y: cc.y - s / 2, w: s, h: s }, DEFAULT_THEME, SIZES)!;
          for (const deg of [90, 180, 270]) {
            expect(
              marksEqual(
                nodes,
                nodes.map((n) => rotateNode(n, cc, deg)),
              ),
              `${c} ${s}x${s} at ${o} r${deg}`,
            ).toBe(true);
          }
        }
      }
    }
  });

  it("is not vacuous: one asymmetric mark in a symmetric family is seen at every cell", () => {
    const planted = {
      ...api,
      fixtureGlyph: (...args: Parameters<typeof fixtureGlyph>) => {
        const nodes = fixtureGlyph(...args);
        if (args[0] !== "sofa" || !nodes) return nodes;
        const r = args[1];
        // A tick in the left third only — a mark with no mirror partner.
        return [
          ...nodes,
          {
            ...nodes[0]!,
            prim: { t: "line" as const, a: { x: r.x + r.w * 0.2, y: r.y }, b: { x: r.x + r.w * 0.2, y: r.y + r.h } },
          },
        ];
      },
    };
    expect(HANDED_ON_MAIN.sofa).not.toContain("H");
    expect(surveyHandedness(planted).sofa).not.toContain(".");
  });
});

/**
 * The 19 x 19 handedness GRID, pinned against `main` ({@link GRID_ON_MAIN}).
 *
 * The 7-footprint survey above samples too few sizes to see a rounding TIE: integer millimetres
 * times a glyph's three-decimal fraction land exactly on `x.xxxx5` (the sink's drain at 630.13125
 * on 1800 x 555), and before the handedness key was made tie-robust such a mark and its mirror
 * partner rounded to opposite sides, so `kitchen_sink`, `dresser` and `car` read as handed at
 * grid cells where main was symmetric — and `describe --facts symmetry` lost an axis for a plan
 * with a twin pair at mirrored positions (the test at the foot of this block). Every family, every
 * footprint in `GRID_SIDES` squared, at the three offsets: about ten seconds.
 */
describe("the handedness grid, pinned against main", () => {
  const api = { CANONICAL_FIXTURES, fixtureGlyph, marksEqual, mirrorNode, defaultFootprint, DEFAULT_THEME };
  const cells = SURVEY_OFFSETS.length * GRID_SIDES.length * GRID_SIDES.length;
  const bits = (v: "all" | "none" | readonly string[]): string =>
    v === "all" ? "H".repeat(cells) : v === "none" ? ".".repeat(cells) : v.join("");
  /** `family @ WxH at (o,o)` for every cell where `now` is handed and main was not, and vice versa. */
  const compare = (now: Record<string, "all" | "none" | readonly string[]>) => {
    const gained: string[] = [];
    const lost = new Set<string>();
    for (const c of CANONICAL_FIXTURES) {
      const was = bits(GRID_ON_MAIN[c]!);
      const is = bits(now[c]!);
      for (let i = 0; i < cells; i++) {
        const o = SURVEY_OFFSETS[Math.floor(i / GRID_SIDES.length ** 2)];
        const w = GRID_SIDES[Math.floor(i / GRID_SIDES.length) % GRID_SIDES.length];
        const h = GRID_SIDES[i % GRID_SIDES.length];
        if (was[i] === "." && is[i] === "H") gained.push(`${c} @ ${w}x${h} at ${o}`);
        if (was[i] === "H" && is[i] === ".") lost.add(c);
      }
    }
    return { gained, lost: [...lost].sort() };
  };

  it("covers every family, and every partial entry is a full grid", () => {
    expect(Object.keys(GRID_ON_MAIN)).toEqual([...CANONICAL_FIXTURES]);
    for (const [c, v] of Object.entries(GRID_ON_MAIN)) expect(bits(v), c).toHaveLength(cells);
  });

  it("no family GAINS handedness at any grid cell where main was symmetric; losses are the listed ones", async () => {
    await settleWorkerRpc();
    const { gained, lost } = compare(surveyGrid(api));
    expect(gained, "a symmetric family became HANDED — never allowed").toEqual([]);
    expect(lost).toEqual(Object.keys(LOST_HANDEDNESS).sort());
  }, 120_000);

  it("is not vacuous: a mark off by a hundredth of a millimetre on one side is seen as a gain", () => {
    // A mirror partner one-hundredth of a millimetre out — the shape a rounding tie used to
    // produce, made large enough that no key can absorb it — on the sink alone.
    const planted = {
      ...api,
      CANONICAL_FIXTURES: ["kitchen_sink"],
      fixtureGlyph: (...args: Parameters<typeof fixtureGlyph>) => {
        const nodes = fixtureGlyph(...args);
        if (!nodes) return nodes;
        const r = args[1];
        return [
          ...nodes,
          {
            ...nodes[0]!,
            prim: { t: "circle" as const, center: { x: r.x + r.w * 0.25 + 0.01, y: r.y + r.h / 2 }, r: 1 },
          },
          { ...nodes[0]!, prim: { t: "circle" as const, center: { x: r.x + r.w * 0.75, y: r.y + r.h / 2 }, r: 1 } },
        ];
      },
    };
    const now = surveyGrid(planted);
    expect(bits(now.kitchen_sink!)).not.toContain(".");
  });

  it("a twin pair at mirrored positions keeps its mirror axis (the tie cases, end to end)", () => {
    const plan = (c: string, w: number, h: number, a: number, b: number, y: number): string =>
      [
        'plan "R" {',
        "  units mm",
        '  room id=a at (0,0) size 4000x3000 label "A"',
        '  room id=b at (4000,0) size 4000x3000 label "B"',
        `  furniture ${c} at (${a},${y}) size ${w}x${h}`,
        `  furniture ${c} at (${b},${y}) size ${w}x${h}`,
        "}",
      ].join("\n");
    const full = (src: string) => describeSource(src, { facts: ["symmetry"] }).symmetry?.layers.full;
    for (const src of [
      plan("kitchen_sink", 1800, 555, 1000, 5200, 1000),
      plan("dresser", 1800, 555, 1000, 5200, 1000),
      plan("car", 555, 1000, 0, 7445, 0),
      plan("car", 555, 1000, 100, 7345, 100),
      plan("car", 555, 1000, 1000, 6445, 1000),
    ]) {
      expect(full(src), src).toMatchObject({ group: "D1", axis: "x" });
    }
  });
});

/** The x extent of a node list, for asserting WHERE a clause put the piece. */
function spanX(nodes: readonly SceneNode[]): [number, number] {
  const xs: number[] = [];
  for (const n of nodes) {
    const p = n.prim;
    if (p.t === "polygon") for (const q of p.pts) xs.push(q.x);
    else if (p.t === "line") xs.push(p.a.x, p.b.x);
    else if (p.t === "circle") xs.push(p.center.x - p.r, p.center.x + p.r);
    else if (p.t === "path") for (const q of pathExtentPoints(p)) xs.push(q.x);
  }
  return [Math.min(...xs), Math.max(...xs)];
}

/** Slide a node along x — the plain instance's drawing onto the mirrored footprint. Through the
 *  shared `mapSceneNode`, so every primitive kind a glyph draws (a curved `path` too) moves. */
function translateX(n: SceneNode, dx: number): SceneNode {
  return mapSceneNode(n, (p) => ({ x: p.x + dx, y: p.y }), false);
}

/** A 180° turn about `(cx, cy)` — exact, and only used to spell out what `mirror y` is. */
function rotate180(n: SceneNode, cx: number, cy: number): SceneNode {
  return mapSceneNode(n, (p) => ({ x: 2 * cx - p.x, y: 2 * cy - p.y }), false);
}
