/**
 * `compile(src, { plainFurniture: true })` (#2836): every piece of furniture as its plain box, for a
 * program that draws its own symbols over the plan.
 *
 * The laws, over every shipped plan (`examples/**`, the showcase set and its imports included):
 * - **Opt-in, byte for byte.** `false` draws what the option absent draws, every storey, in the SVG and
 *   the DXF. The corpus pins (`byte-identity-baseline.ts`) hold that default to its measured digests.
 * - **One box a piece.** A piece draws its outline first, at the corners its size, place and turn give,
 *   and nothing else but its label and its stools.
 * - **Nothing hidden.** A piece whose symbol is an outline over what stands in it is an outline here too.
 * - **The front can be found.** The outline's first two points are the ends of the piece's back, at
 *   every turn, and `describe()` gives that turn.
 * - **Blind summaries.** `describe()` and `lint()` take no such option, and the Scene memo keeps no
 *   Scene drawn with it.
 */
import { readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { dashedPattern } from "../src/elements/glyph-lib.js";
import { fixtureGlyph, FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { toPdf } from "../src/export/pdf.js";
import { clearCache, compile, describe as describePlan, lint, toDxf } from "../src/index.js";
import { resolvePlan } from "../src/resolve-full.js";
import { sceneMemoStats } from "../src/scene-memo.js";
import { memoScene } from "../src/scene-memo-read.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { DEFAULT_THEME } from "../src/theme.js";
import { REPO_ROOT, walkFiles } from "./helpers/corpus.js";
import { worldFor as worldIn } from "./helpers/world.js";

const EXAMPLES = join(REPO_ROOT, "examples");
const PLANS = walkFiles(EXAMPLES).filter((f) => !relative(EXAMPLES, f).split(/[\\/]/).includes("lib"));

const pagesOf = (r: ReturnType<typeof compile>) =>
  r.pages ? r.pages.map((p) => ({ svg: p.svg, scene: p.scene! })) : [{ svg: r.svg, scene: r.scene! }];

const plain = (src: string, more: object = {}) =>
  compile(src, { noCache: true, plainFurniture: true, annotate: true, ...more });

/** The nodes of each piece by id, from an annotated Scene. */
function piecesOf(src: string, more: object = {}) {
  const r = plain(src, more);
  expect(r.errors).toEqual([]);
  const by = new Map<string, NonNullable<typeof r.scene>["nodes"]>();
  for (const { scene } of pagesOf(r))
    for (const n of scene.nodes)
      if (n.elementKind === "furniture") by.set(n.elementId!, [...(by.get(n.elementId!) ?? []), n]);
  return by;
}

const plan = (body: string): string => `plan "p" {
  units mm
  room id=r at (0,0) size 8000x6000 label "Living"
  ${body}
}`;

/** Every word of the catalogue, one a cell, each with the same clauses. */
const catalogue = (clauses: string): string => `plan "p" {
  units mm
  ${FIXTURE_CATEGORIES.map(
    (c, i) => `furniture id=p_${c} ${c} at (${(i % 20) * 2500},${Math.floor(i / 20) * 2500}) ${clauses}`,
  ).join("\n  ")}
}`;

suite("plainFurniture: each piece as its plain box", () => {
  it("covers the shipped corpus, furnished plans among it", () => {
    expect(PLANS.length).toBeGreaterThanOrEqual(60);
    const src = readFileSync(join(EXAMPLES, "studio.arch"), "utf8");
    expect(piecesOf(src).size).toBe(describePlan(src).furniture!.length);
    expect(piecesOf(src).size).toBeGreaterThan(3);
  });

  for (const file of PLANS) {
    const name = relative(EXAMPLES, file).split("\\").join("/");
    it(`${name}: opt-in to the byte, and boxes only`, () => {
      const src = readFileSync(file, "utf8");
      const world = worldIn(dirname(file));
      const full = pagesOf(compile(src, { world, noCache: true }));
      const off = pagesOf(compile(src, { world, noCache: true, plainFurniture: false }));
      expect(off.map((d) => d.svg)).toEqual(full.map((d) => d.svg));
      expect(off.map((d) => toDxf(d.scene))).toEqual(full.map((d) => toDxf(d.scene)));
      for (const [id, nodes] of piecesOf(src, { world })) {
        const kinds = nodes.map((n) => n.prim.t);
        expect(kinds[0], id).toBe("polygon");
        expect(
          kinds.every((k) => k === "polygon" || k === "text"),
          id,
        ).toBe(true);
      }
    });
  }

  it("draws the rectangle at its size, place and turn, back edge first", () => {
    const at = { x: 1000, y: 2000 };
    const [w, h] = [1600, 600];
    const corners = {
      0: [at, { x: at.x + w, y: at.y }],
      90: [
        { x: at.x + w, y: at.y },
        { x: at.x + w, y: at.y + h },
      ],
      180: [
        { x: at.x + w, y: at.y + h },
        { x: at.x, y: at.y + h },
      ],
      270: [{ x: at.x, y: at.y + h }, at],
    };
    for (const [turn, back] of Object.entries(corners))
      for (const mirror of ["", " mirror"]) {
        const src = plan(`furniture id=f wardrobe at (1000,2000) size 1600x600 rotate ${turn}${mirror}`);
        const [box, ...rest] = piecesOf(src).get("f")!;
        expect(rest).toEqual([]);
        const pts = box!.prim.t === "polygon" ? box!.prim.pts : [];
        expect(pts).toHaveLength(4);
        const near = (p: { x: number; y: number }, q: { x: number; y: number }) =>
          Math.hypot(p.x - q.x, p.y - q.y) < 1e-6;
        // A reflection keeps the back where it is, so its ends are the same.
        expect(
          back.every((p, i) => near(pts[i]!, p)),
          `rotate ${turn}${mirror}`,
        ).toBe(true);
        expect(describePlan(src).furniture![0]!.rotate ?? 0).toBe(Number(turn));
      }
  });

  it("keeps a written polygon, its label and its pens as they are", () => {
    const src = plan(
      'furniture id=f sofa polygon (1000,1000) (3600,1000) (3600,1900) (1900,1900) (1900,2600) (1000,2600) label "Sofa"',
    );
    const drawn = (o: object) => compile(src, { noCache: true, ...o }).svg;
    expect(drawn({ plainFurniture: true })).toBe(drawn({}));
  });

  it("draws a written label where it fits, which the symbol never does", () => {
    const src = plan(
      'furniture id=a wardrobe at (1000,1000) size 1800x600 label "W1"\n  furniture id=b wardrobe at (4000,1000) size 300x300 label "Wardrobe for coats"',
    );
    const by = piecesOf(src);
    expect(by.get("a")!.map((n) => (n.prim.t === "text" ? n.prim.value : n.prim.t))).toEqual(["polygon", "W1"]);
    expect(by.get("b")!.map((n) => n.prim.t)).toEqual(["polygon"]);
    expect(compile(src, { noCache: true }).svg).not.toContain(">W1<");
  });

  it("leaves what is above the cut plane dashed and a rug unfilled, so neither hides what it overlaps", () => {
    const src = plan(
      "furniture id=sink sink at (1000,0) size 800x600\n  furniture id=up upper_cabinet at (1000,0) size 800x350\n  furniture id=rug rug at (3000,2000) size 2000x1500",
    );
    const by = piecesOf(src);
    const sizes = plain(src).scene!.sizes;
    expect(by.get("sink")![0]!.paint.fill).toBe(DEFAULT_THEME.furnitureFill);
    expect(by.get("up")![0]!.paint).toMatchObject({ fill: "none", dash: dashedPattern(sizes) });
    expect(by.get("up")![0]!.lineType).toBe("dashed");
    expect(by.get("rug")![0]!.paint.fill).toBe("none");
    expect(by.get("rug")![0]!.lineType).toBeUndefined();
  });

  it("draws an island's stools as boxes, on the floor the checks read", () => {
    for (const shape of ["at (1200,1500) size 2400x1000", "polygon (1200,1500) (3600,1500) (3600,2500) (1200,2500)"]) {
      const side = shape.startsWith("at") ? "bottom" : "edge from (3600,2500) to (1200,2500)";
      const nodes = piecesOf(plan(`furniture id=i island ${shape} seating ${side} stools 3 overhang 300`)).get("i")!;
      expect(nodes.map((n) => n.prim.t)).toEqual(["polygon", "polygon", "polygon", "polygon"]);
      for (const n of nodes.slice(1)) {
        const ys = n.prim.t === "polygon" ? n.prim.pts.map((p) => p.y) : [];
        expect(Math.min(...ys)).toBeCloseTo(2500);
      }
    }
  });

  it("lists no furniture in `legend all`, whose symbols it does not draw", () => {
    const src = plan("furniture wardrobe at (1000,1000) size 1600x600\n  legend all");
    expect(compile(src, { noCache: true }).svg).toMatch(/wardrobe/i);
    expect(compile(src, { noCache: true, plainFurniture: true }).svg).not.toMatch(/wardrobe/i);
    // With nothing else to explain there is no panel; what is not furniture stays in it.
    expect(compile(src, { noCache: true, plainFurniture: true }).svg).not.toMatch(/legend/i);
    const tiled = src.replace('label "Living"', 'label "Living" floor tile');
    const listed = compile(tiled, { noCache: true, plainFurniture: true });
    expect(listed.errors).toEqual([]);
    expect(listed.svg).toMatch(/>legend</i);
    expect(listed.svg).not.toMatch(/wardrobe/i);
  });

  it("gives DXF a turned block a piece, and leaves a lettered one flat; the PDF draws it", async () => {
    const src = plan(
      'furniture wardrobe at (1000,1000) size 1600x600\n  furniture wardrobe at (4000,1000) size 600x1600 rotate 90\n  furniture desk at (1000,4000) size 600x1400 rotate 270 label "Desk"',
    );
    const scene = compile(src, { noCache: true, plainFurniture: true }).scene!;
    const dxf = toDxf(scene);
    // One definition serves both wardrobes: the second is the first, turned.
    expect(dxf).toContain("FURN-WARDROBE-1600X600");
    expect(dxf).not.toContain("FURN-WARDROBE-1600X600-2");
    expect(dxf).not.toContain("FURN-DESK");
    expect(dxf).toContain("Desk");
    const [boxes, symbols] = [await toPdf(scene), await toPdf(compile(src, { noCache: true }).scene!)];
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.length).toBeLessThan(symbols.length);
  });

  it("has no fill where the symbol's own outline has none, for every word of the catalogue", () => {
    // The symbol is the other side of the comparison, so a new hollow family is caught here. The mirror and
    // the L-sofa are filled as symbols: a mirror hangs above the floor, and an L's box has an empty corner.
    const hollowBox = new Set(["mirror", "sofa_l", "corner_sofa"]);
    const sizes = compile(plan(""), { noCache: true }).scene!.sizes;
    const by = piecesOf(catalogue("size 900x900"));
    let hollow = 0;
    for (const c of FIXTURE_CATEGORIES) {
      const own = fixtureGlyph(c, { x: 0, y: 0, w: 900, h: 900 }, DEFAULT_THEME, sizes)![0]!;
      const unfilled = own.paint.fill === "none" || hollowBox.has(c);
      if (unfilled) hollow++;
      expect(by.get(`p_${c}`)![0]!.paint.fill, c).toBe(unfilled ? "none" : DEFAULT_THEME.furnitureFill);
    }
    expect(hollow).toBeGreaterThanOrEqual(20);
  });

  for (const [word, size] of [
    ["pergola", "2800x2000"],
    ["gazebo", "2800x2800"],
    ["greenhouse", "2800x2000"],
    ["sofa_l", "2600x1600"],
    ["corner_sofa", "2600x1600"],
  ] as const)
    it(`a ${word} hides neither what stands in it nor the paving, whichever is written first`, () => {
      const around = `furniture id=around ${word} at (1000,1000) size ${size}`;
      const inside = "furniture id=inside coffee_table at (2300,2000) size 500x500";
      const paving = "outdoor id=deck patio at (500,500) size 4000x4000";
      for (const lines of [
        [paving, around, inside],
        [paving, inside, around],
      ]) {
        const nodes = plain(plan(lines.join("\n  "))).scene!.nodes;
        const isOf = (id: string) => nodes.filter((n) => n.elementId === id);
        expect(isOf("inside")[0]!.paint.fill).toBe(DEFAULT_THEME.furnitureFill);
        expect(isOf("deck").length).toBeGreaterThan(0);
        expect(isOf("around").map((n) => [n.prim.t, n.paint.fill, n.lineType])).toEqual([
          ["polygon", "none", undefined],
        ]);
      }
    });

  it("stays within the drawing estimate, its label and its stools counted", () => {
    const def = BUILTIN_REGISTRY.byKind.get("furniture")!;
    const check = (src: string, pieces: number) => {
      const by = piecesOf(src);
      const els = resolvePlan(src).ir!.elements.filter((e) => e.kind === "furniture");
      expect(els).toHaveLength(pieces);
      for (const el of els) expect(by.get(el.id)!.length, el.id).toBeLessThanOrEqual(def.drawCost!(el));
      return [...by.values()];
    };
    const count = FIXTURE_CATEGORIES.length;
    for (const shape of ["size 2000x2000", "size 2200x1400 rotate 90", "size 60x60"]) {
      const drawn = check(catalogue(`${shape} label "A"`), count);
      // The label is drawn, so it is counted: every piece but those too small for one.
      if (!shape.includes("60x60")) expect(drawn.every((n) => n.at(-1)!.prim.t === "text")).toBe(true);
    }
    for (const stools of [1, 2, 3])
      for (const shape of [
        "at (1200,1500) size 2400x1000 seating bottom",
        "polygon (1200,1500) (3600,1500) (3600,2500) (1200,2500) seating edge from (3600,2500) to (1200,2500)",
      ]) {
        const src = plan(`furniture id=i island ${shape} stools ${stools} overhang 300 label "Bar"`);
        // Its box, its label and a box a stool.
        expect(check(src, 1)[0]).toHaveLength(2 + stools);
      }
  });

  it("describe() and lint() are blind to it, and the compile cache keeps the two drawings apart", () => {
    const src = plan("furniture id=f wardrobe at (1000,1000) size 1600x600");
    clearCache();
    const before = JSON.stringify([describePlan(src), lint(src)]); // asks for the annotated Scene's key
    const full = compile(src).svg;
    const only = compile(src, { plainFurniture: true }).svg;
    expect(only).not.toBe(full);
    expect(compile(src).svg).toBe(full);
    expect(compile(src, { plainFurniture: true }).svg).toBe(only);
    expect(JSON.stringify([describePlan(src), lint(src)])).toBe(before);
    clearCache();
  });

  it("the Scene memo never keeps its Scene, so lint() is never handed one", () => {
    const src = plan("furniture id=f bed at (1000,1000) size 1500x2000");
    clearCache();
    lint(plan("")); // asks for the annotated Scene's key, for any plan
    const kept = sceneMemoStats().size;
    compile(src, { noCache: true, annotate: true, plainFurniture: true });
    expect(sceneMemoStats().size).toBe(kept);
    const { ir } = resolvePlan(src);
    const served = memoScene(ir!, { annotate: true });
    expect(
      served.nodes.filter((n) => n.elementKind === "furniture").length,
      "lint's Scene has the symbol",
    ).toBeGreaterThan(1);
    clearCache();
  });
});
