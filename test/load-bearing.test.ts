/**
 * `wall … load_bearing` (RM9.63, RM-D163): an annotation the author writes on a wall, never a
 * structural check. Its seven acceptance points: the spelling and its diagnostics; the core band the
 * drawing shows; the legend row; the DXF's opt-in layers; the wording; what a marked plan may differ
 * in; and that nothing infers anything from it.
 */
import { describe as suite, expect, it } from "vitest";
import {
  ERROR_CATALOG,
  type Scene,
  type SceneNode,
  compile,
  describe as describePlan,
  format,
  impact,
  lint,
  resolve,
  renderAscii,
  toDxf,
} from "../src/index.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { CASING_RATIO, CORE_BAND_LAYER, CORE_RATIO } from "../src/elements/wall-core-band.js";
import { isCoreBand } from "../src/export/core-band.js";
import { dxfEntities } from "./helpers/dxf.js";
import { loopsOfPrim, paints, windingAt } from "./helpers/prim-inside.js";
import { drawnView } from "../src/ir/sheet.js";
import { PLAIN_SHEET_TEXT } from "../src/sheet-text.js";
import type { RWall } from "../src/ir.js";

const plan = (...lines: string[]): string => `plan "L" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const RING = "{ (0,0) (9000,0) (9000,6000) (0,6000) close }";
/** The same plan with and without the word on each wall that carries `@`. */
const pair = (...lines: string[]): [string, string] => [
  plan(...lines.map((l) => l.replaceAll("@", "load_bearing"))),
  plan(...lines.map((l) => l.replaceAll(" @", ""))),
];
const out = (src: string) => compile(src, { noCache: true });
const errors = (src: string) => out(src).diagnostics.filter((d) => d.severity === "error");
const bandNodes = (scene: Scene): SceneNode[] => scene.nodes.filter(isCoreBand);
/**
 * The band's vertices that are not in the walls' fill (the hatch nodes `of` picks, all of them by
 * default), each read a hair toward the middle of its own loop so one on the fill's edge counts in.
 */
const outsideFill = (
  scene: Scene,
  of: (n: SceneNode) => boolean = (n) => n.layer === "wallFill" && n.prim.t === "hatch",
): string[] => {
  const fills = scene.nodes
    .filter(of)
    .map((n) => ({ t: "region" as const, loops: n.prim.t === "hatch" ? n.prim.region : [] }));
  const out: string[] = [];
  for (const node of bandNodes(scene)) {
    for (const loop of loopsOfPrim(node.prim)) {
      const cx = loop.reduce((n, p) => n + p.x, 0) / loop.length;
      const cy = loop.reduce((n, p) => n + p.y, 0) / loop.length;
      for (const p of loop) {
        const d = Math.hypot(cx - p.x, cy - p.y) || 1;
        const q = { x: p.x + ((cx - p.x) / d) * 0.5, y: p.y + ((cy - p.y) / d) * 0.5 };
        if (!fills.some((f) => paints(f, q))) out.push(`${node.paint.fill} (${p.x.toFixed(1)},${p.y.toFixed(1)})`);
      }
    }
  }
  return out;
};

/** Is the point painted by the casing, and by the core? Each over all the band's nodes of that ink. */
const inBand = (scene: Scene, p: { x: number; y: number }): [boolean, boolean] => {
  const by = (fill: string) => bandNodes(scene).some((n) => n.paint.fill === fill && paints(n.prim, p));
  return [by(scene.theme.bg), by(scene.theme.wallStroke)];
};
/** A ring's box, to a thousandth of a millimetre (the band's half widths are products). */
const box = (pts: { x: number; y: number }[]) => {
  const r = (n: number): number => Math.round(n * 1000) / 1000;
  return {
    minX: r(Math.min(...pts.map((p) => p.x))),
    maxX: r(Math.max(...pts.map((p) => p.x))),
    minY: r(Math.min(...pts.map((p) => p.y))),
    maxY: r(Math.max(...pts.map((p) => p.y))),
  };
};
const wallsOf = (src: string): RWall[] => {
  const ast = parse(src, BUILTIN_REGISTRY);
  return resolve(ast.plan!).ir.walls;
};

suite("load_bearing: the spelling (acceptance 1)", () => {
  const HEADS = [
    "thickness 200 load_bearing",
    "thickness 200 load_bearing material brick height 2400 status new retaining left",
    "thickness 200 material brick scale 2 load_bearing height 2400 status new retaining left",
    "thickness 200 material brick height 2400 load_bearing status new retaining left",
    "thickness 200 material brick height 2400 status new load_bearing retaining left",
    "thickness 200 material brick height 2400 status new retaining left load_bearing",
  ];
  it.each(HEADS)("is read anywhere among the head clauses: %s", (head) => {
    const src = plan(`wall id=w exterior ${head} { (0,0) (4000,0) }`);
    expect(errors(src)).toEqual([]);
    expect(wallsOf(src)[0]!.loadBearing).toBe(true);
  });

  it("is read on a wall written on several lines, and on a pairwise wall", () => {
    const wrapped = plan("wall id=w exterior thickness 200", "  load_bearing", "  { (0,0) (4000,0) }");
    expect(errors(wrapped)).toEqual([]);
    expect(wallsOf(wrapped)[0]!.loadBearing).toBe(true);
    const between = plan(
      "room id=a at (0,0) size 4000x3000",
      "room id=b at (4000,0) size 3000x3000",
      "wall id=w partition thickness 100 load_bearing between a and b",
    );
    expect(errors(between)).toEqual([]);
    expect(wallsOf(between).find((w) => w.id === "w")!.loadBearing).toBe(true);
  });

  it("stays a name everywhere else", () => {
    const src = plan(
      "let load_bearing = 200",
      "wall id=w exterior thickness load_bearing { (0,0) (4000,0) }",
      "room id=load_bearing at (0,0) size 4000x3000",
    );
    expect(errors(src)).toEqual([]);
    expect(wallsOf(src)[0]!.loadBearing).toBeUndefined();
    expect(wallsOf(src)[0]!.thickness).toBe(200);
  });

  it("written twice is E_DUP_CLAUSE on the second, with both spans and the fix, and the wall is still marked", () => {
    const src = plan("wall id=w exterior thickness 200 load_bearing material brick load_bearing { (0,0) (4000,0) }");
    const ds = errors(src);
    expect(ds.map((d) => d.code)).toEqual(["E_DUP_CLAUSE"]);
    expect(ds[0]!.message).toBe("`load_bearing` is written twice on this wall");
    expect(src.slice(ds[0]!.span!.start, ds[0]!.span!.end)).toBe("load_bearing");
    expect(ds[0]!.span!.start).toBe(src.lastIndexOf("load_bearing"));
    expect(ds[0]!.relatedSpans![0]!.span.start).toBe(src.indexOf("load_bearing"));
    expect(ds[0]!.hints).toEqual(["delete one of the two"]);
    expect(ERROR_CATALOG.E_DUP_CLAUSE).toBeDefined();
  });

  it.each([
    ["loadbearing", 'Expected lcurly but found "loadbearing"'],
    ["load_bearin", 'Expected lcurly but found "load_bearin"'],
    ["Load_Bearing", 'Expected lcurly but found "Load_Bearing"'],
  ])("a slip (%s) gets a did-you-mean and a fix that rewrites the word alone", (word, message) => {
    const src = plan(`wall id=w exterior thickness 200 ${word} { (0,0) (4000,0) }`);
    const [d] = errors(src);
    expect([d!.code, d!.message]).toEqual(["E_PARSE", message]);
    expect(d!.hints).toEqual(["did you mean `load_bearing`?"]);
    const edit = d!.fixes![0]!.edits[0]!;
    const fixed = src.slice(0, edit.span.start) + edit.newText + src.slice(edit.span.end);
    expect(fixed).toBe(src.replace(word, "load_bearing"));
    expect(errors(fixed)).toEqual([]);
  });

  it.each(["load-bearing", "load bearing"])("`%s` is refused by name, with the spelling to write", (word) => {
    const src = plan(`wall id=w exterior thickness 200 ${word} { (0,0) (4000,0) }`);
    const [d] = errors(src);
    expect(d!.code).toBe("E_PARSE");
    expect(d!.message).toBe("Write `load_bearing`, with an underscore");
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(word);
    expect(errors(src.replace(word, "load_bearing"))).toEqual([]);
  });

  it.each(["shear", "fire-rated", "fire_rated", "structural", "bearing"])(
    "no other tag is accepted, and none is offered: %s",
    (word) => {
      const src = plan(`wall id=w exterior thickness 200 ${word} { (0,0) (4000,0) }`);
      const [d] = errors(src);
      expect(d!.code).toBe("E_PARSE");
      expect(d!.message).toBe(`Expected lcurly but found "${word.split("-")[0]}"`);
      expect(d!.hints ?? []).toEqual([]);
      expect(d!.fixes ?? []).toEqual([]);
    },
  );

  it("`walls from rooms` takes no such word: its walls have no face an author can name", () => {
    const src = plan("room id=a at (0,0) size 4000x3000", "walls from rooms exterior 200 partition 100 load_bearing");
    expect(errors(src).map((d) => d.code)).toContain("E_PARSE");
  });

  it("`fmt` keeps the word, once, at the end of the head, and is a fixed point", () => {
    const src = plan("wall id=w exterior thickness 200 load_bearing material brick status new { (0,0) (4000,0) }");
    const once = format(src);
    expect(once).toContain("wall id=w exterior thickness 200 material brick status new load_bearing {");
    expect(format(once)).toBe(once);
    expect(wallsOf(once)[0]!.loadBearing).toBe(true);
  });
});

suite("load_bearing: the core band (acceptance 2)", () => {
  it("a marked wall draws a casing in the paper colour, then a core in the wall pen, inside its own solid", () => {
    const { scene } = out(plan("wall id=w exterior thickness 300 load_bearing { (1000,2000) (7000,2000) }"));
    const [casing, core] = bandNodes(scene!);
    expect(bandNodes(scene!)).toHaveLength(2);
    expect([casing!.layer, core!.layer]).toEqual(["wallFace", "wallFace"]);
    expect(casing!.paint.fill).toBe(scene!.theme.bg);
    expect(core!.paint.fill).toBe(scene!.theme.wallStroke);
    // The wall's own band, narrower: a free end stops on the wall's own last point, as
    // the wall does.
    const face = scene!.nodes.find((n) => n.layer === "wallFace" && n.layerName === undefined)!;
    expect(box(loopsOfPrim(face.prim)[0]!)).toEqual({ minX: 1000, maxX: 7000, minY: 1850, maxY: 2150 });
    for (const [node, ratio] of [
      [core!, CORE_RATIO],
      [casing!, CASING_RATIO],
    ] as const) {
      const half = 150 * ratio;
      const b = box(loopsOfPrim(node.prim)[0]!);
      expect(b.minX).toBeCloseTo(1000, 6);
      expect(b.maxX).toBeCloseTo(7000, 6);
      expect(b.minY).toBeCloseTo(2000 - half, 6);
      expect(b.maxY).toBeCloseTo(2000 + half, 6);
    }
  });

  it("is drawn over every wall fill and face, and an unmarked wall draws none", () => {
    const { scene } = out(
      plan(
        "wall id=w exterior thickness 300 load_bearing { (0,0) (6000,0) }",
        "wall id=p partition thickness 100 { (0,3000) (6000,3000) }",
      ),
    );
    const at = (n: SceneNode) => scene!.nodes.indexOf(n);
    const fabric = scene!.nodes.filter((n) => n.layerName === undefined && /^wall/.test(n.layer));
    expect(fabric.length).toBeGreaterThan(0);
    for (const n of bandNodes(scene!)) expect(at(n)).toBeGreaterThan(Math.max(...fabric.map(at)));
    expect(inBand(scene!, { x: 3000, y: 0 })).toEqual([true, true]);
    expect(inBand(scene!, { x: 3000, y: 3000 })).toEqual([false, false]);
  });

  it("stops at each opening's jambs, on a door and on a window", () => {
    const { scene } = out(
      plan(
        "wall id=w exterior thickness 200 load_bearing { (0,0) (8000,0) }",
        "door id=d at (2000,0) width 1000 wall w",
        "window id=g at (6000,0) width 1200 wall w",
      ),
    );
    const on = (x: number) => inBand(scene!, { x, y: 0 });
    for (const x of [100, 1490, 2510, 5390, 6610, 7900]) expect(on(x), `${x}`).toEqual([true, true]);
    for (const x of [1510, 2000, 2490, 5410, 6000, 6590]) expect(on(x), `${x}`).toEqual([false, false]);
  });

  it("turns a corner of its own polyline and closes a ring, as the wall does", () => {
    const { scene } = out(plan(`wall id=w exterior thickness 300 load_bearing ${RING}`));
    const half = 150 * CORE_RATIO;
    // The four corners are filled out to the band's own mitre, and the room inside is clear.
    for (const [x, y] of [
      [0, 0],
      [9000, 0],
      [9000, 6000],
      [0, 6000],
    ] as const) {
      expect(inBand(scene!, { x, y })).toEqual([true, true]);
      expect(inBand(scene!, { x: x === 0 ? -half + 1 : x + half - 1, y: y === 0 ? -half + 1 : y + half - 1 })).toEqual([
        true,
        true,
      ]);
    }
    expect(inBand(scene!, { x: 4500, y: 3000 })).toEqual([false, false]);
    expect(inBand(scene!, { x: 4500, y: half + 1 })).toEqual([true, false]);
  });

  it("a lock on the wall names the word written or taken away (the wall's own words, RM9.491)", () => {
    const wall = (head: string) =>
      plan("room id=g at (0,0) size 9000x6000", `wall id=k ${head} { (4000,0) (4000,6000) }`);
    const head = "partition thickness 100";
    for (const [a, b, detail] of [
      [head, `${head} load_bearing`, "load_bearing none → written"],
      [`${head} load_bearing`, head, "load_bearing written → none"],
    ] as const) {
      const { lock } = impact(wall(a), wall(b), { lock: ["k"] });
      expect(lock!.ok).toBe(false);
      expect(lock!.violations[0]!.detail).toContain(detail);
    }
  });

  // Review 1 (must fix 1): where a straight run meets an arc the two pieces overlapped with
  // opposite turns, and the nonzero rule left the overlap unpainted.
  it.each([
    [
      "cw",
      "wall id=w exterior thickness 300 load_bearing { (0,0) (6000,0) arc (8000,2000) radius 2000 cw (8000,6000) }",
      1,
    ],
    [
      "ccw",
      "wall id=w exterior thickness 300 load_bearing { (0,0) (6000,0) arc (8000,-2000) radius 2000 ccw (8000,-6000) }",
      -1,
    ],
  ])("is painted through the joint of a straight run and a %s arc, and the next one", (_turn, wall, sign) => {
    const { scene, diagnostics } = out(plan(wall));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    for (const p of [
      { x: 6000, y: 0 },
      { x: 5990, y: 30 },
      { x: 5990, y: -30 },
      { x: 6010, y: 30 },
      { x: 6010, y: -30 },
      { x: 8000, y: sign * 2000 },
      { x: 7990, y: sign * 2010 },
      { x: 8030, y: sign * 1990 },
    ]) {
      expect(inBand(scene!, p), JSON.stringify(p)).toEqual([true, true]);
    }
    // One turn everywhere: no point is wound twice or against the rest.
    for (const node of bandNodes(scene!)) {
      for (const p of [
        { x: 3000, y: 0 },
        { x: 6000, y: 0 },
        { x: 8000, y: sign * 4000 },
      ]) {
        expect(Math.abs(windingAt(node.prim, p))).toBe(1);
      }
    }
  });

  it("is painted through that joint in a mirrored component too", () => {
    const src = plan(
      "component bay() {",
      "  wall id=k exterior thickness 300 load_bearing { (0,0) (6000,0) arc (8000,2000) radius 2000 cw (8000,6000) }",
      "}",
      "place bay() as b at (20000,0) mirror x",
    );
    const { scene, diagnostics } = out(src);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // Wherever the mirror puts it: the joint is the middle point of the wall's three, on the face's
    // own loop, and the band is painted there and all around it.
    const face = scene!.nodes.find((n) => n.layer === "wallFace" && n.layerName === undefined)!;
    const b = box(loopsOfPrim(face.prim)[0]!);
    const joints = [14000, 26000].map((x) => ({ x, y: 0 })).filter((p) => p.x > b.minX && p.x < b.maxX);
    expect(joints).toHaveLength(1);
    const j = joints[0]!;
    for (const [dx, dy] of [
      [0, 0],
      [10, 30],
      [10, -30],
      [-10, 30],
      [-10, -30],
    ] as const) {
      expect(inBand(scene!, { x: j.x + dx, y: j.y + dy }), `${dx},${dy}`).toEqual([true, true]);
    }
  });

  // Review 1 (must fix 2): a door across a vertex of the polyline cut only one edge.
  it("is cut by a door that spans a vertex of the wall's polyline, on both edges", () => {
    const { scene, diagnostics } = out(
      plan(
        "wall id=w partition thickness 200 load_bearing { (0,0) (4000,0) (8000,0) }",
        "door id=d at (4200,0) width 900 wall w",
      ),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const on = (x: number) => inBand(scene!, { x, y: 0 });
    for (const x of [3760, 3900, 4000, 4030, 4200, 4640]) expect(on(x), `${x}`).toEqual([false, false]);
    for (const x of [3740, 4660]) expect(on(x), `${x}`).toEqual([true, true]);
  });

  // Review 1 (must fix 3): the band read each wall's own written openings, the face reads the
  // plan's walls and every wall's cuts.
  it("is cut by a door that another wall on the same line carries", () => {
    const { scene, diagnostics } = out(
      plan(
        "wall id=a partition thickness 200 { (0,0) (8000,0) }",
        "wall id=b partition thickness 200 load_bearing { (0,0) (8000,0) }",
        "door id=d at (4000,0) width 900 wall a",
      ),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(inBand(scene!, { x: 4000, y: 0 })).toEqual([false, false]);
    expect(inBand(scene!, { x: 3540, y: 0 })).toEqual([true, true]);
    expect(inBand(scene!, { x: 4460, y: 0 })).toEqual([true, true]);
  });

  it("is cut by a door written where a new wall replaces a demolished one on its line", () => {
    const { scene, diagnostics } = out(
      plan(
        "wall id=o partition thickness 200 status demolish { (0,0) (8000,0) }",
        "wall id=n partition thickness 200 status new load_bearing { (0,0) (8000,0) }",
        "door id=d at (4000,0) width 900",
      ),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    // The face is open there, so the band is too.
    const fill = scene!.nodes.find((n) => n.layer === "wallFill" && n.prim.t === "hatch")!;
    expect(paints({ t: "region", loops: fill.prim.t === "hatch" ? fill.prim.region : [] }, { x: 4000, y: 0 })).toBe(
      false,
    );
    expect(inBand(scene!, { x: 4000, y: 0 })).toEqual([false, false]);
    expect(inBand(scene!, { x: 3000, y: 0 })).toEqual([true, true]);
  });

  // Review 1 (must fix 4): a demolished wall's band lay over the walls that stand, so an
  // unannotated new wall on its line looked annotated.
  it("a demolished wall's band is its core alone, painted before every wall in the SVG and the PDF", () => {
    const src = plan(
      "wall id=o partition thickness 200 status demolish load_bearing { (0,0) (8000,0) }",
      "wall id=n partition thickness 200 status new { (2000,0) (6000,0) }",
    );
    const { scene, diagnostics, svg: drawn } = out(src);
    const svgOf = (_: Scene) => drawn!;
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const band = bandNodes(scene!);
    expect(band).toHaveLength(1);
    expect(band[0]!.layer).toBe("wallFill");
    expect(band[0]!.paint.fill).toBe(scene!.theme.wallStroke);
    // First of every wall node (the PDF paints in this order), on a layer of its own that the SVG
    // therefore writes as a group ahead of the walls' group.
    const at = (n: SceneNode) => scene!.nodes.indexOf(n);
    const walls = scene!.nodes.filter((n) => /^wall/.test(n.layer) && n !== band[0]);
    expect(walls.length).toBeGreaterThanOrEqual(3);
    for (const n of walls) expect(at(n)).toBeGreaterThan(at(band[0]!));
    expect(band[0]!.layerName).not.toBe(CORE_BAND_LAYER);
    const svg = svgOf(scene!);
    const group = (id: string) => svg.indexOf(`<g id="${id}"`);
    expect(group(band[0]!.layerName!)).toBeGreaterThan(-1);
    expect(group(band[0]!.layerName!)).toBeLessThan(group("A-WALL"));
    expect(svg.indexOf("</g>", group(band[0]!.layerName!))).toBeLessThan(group("A-WALL"));
    // The new wall's solid fill covers the band where it stands, and no band is drawn over it.
    const fill = walls.find((n) => n.prim.t === "hatch")!;
    expect(paints({ t: "region", loops: fill.prim.t === "hatch" ? fill.prim.region : [] }, { x: 4000, y: 0 })).toBe(
      true,
    );
    expect(svg).not.toContain(`<g id="${CORE_BAND_LAYER}"`);
  });

  it("an annotated wall that stands keeps casing and core over the faces, beside a demolished annotated one", () => {
    const { scene } = out(
      plan(
        "wall id=o partition thickness 200 status demolish load_bearing { (0,0) (8000,0) }",
        "wall id=n partition thickness 200 load_bearing { (0,3000) (8000,3000) }",
      ),
    );
    expect(bandNodes(scene!).map((n) => [n.layer, n.paint.fill])).toEqual([
      ["wallFill", scene!.theme.wallStroke],
      ["wallFace", scene!.theme.bg],
      ["wallFace", scene!.theme.wallStroke],
    ]);
  });

  // Review 1 (must fix 5): the band followed a 7.5° polyline, which on a large radius leaves the wall.
  it("follows an arc as an arc: on a large radius no chord of it leaves the wall", () => {
    const { scene, diagnostics } = out(
      plan("wall id=w exterior thickness 200 load_bearing { (0,0) arc (40000,0) radius 40000 cw }"),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const face = scene!.nodes.find((n) => n.layer === "wallFace" && n.layerName === undefined)!;
    expect(face.prim.t).toBe("path");
    const arc = face.prim.t === "path" ? face.prim.loops[0]!.edges.find((e) => e.t === "arc") : undefined;
    const centre = arc && arc.t === "arc" ? arc.center : { x: 0, y: 0 };
    for (const [node, ratio] of [
      [bandNodes(scene!)[0]!, CASING_RATIO],
      [bandNodes(scene!)[1]!, CORE_RATIO],
    ] as const) {
      expect(node.prim.t).toBe("path");
      const loop = loopsOfPrim(node.prim)[0]!;
      let worst = 0;
      loop.forEach((p, i) => {
        const q = loop[(i + 1) % loop.length]!;
        // The middle of each drawn chord, and each vertex: how far off the centreline's circle.
        for (const m of [p, { x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 }]) {
          const off = Math.abs(Math.hypot(m.x - centre.x, m.y - centre.y) - 40000);
          // The end caps run past the arc's ends, along its tangent: read the arc's own span.
          if (m.x > 100 && m.x < 39900) worst = Math.max(worst, off);
        }
      });
      expect(worst).toBeLessThanOrEqual(100 * ratio + 0.5);
      expect(worst).toBeGreaterThan(100 * ratio - 0.5);
    }
    // The middle of the centreline's own arc is painted; the middle of its chord is far outside.
    const top = { x: 20000, y: centre.y - Math.sign(centre.y) * 40000 };
    expect(inBand(scene!, top)).toEqual([true, true]);
    expect(inBand(scene!, { x: 20000, y: 0 })).toEqual([false, false]);
  });

  it("a sharp corner stays inside the wall: the band is the wall's own shape, narrower", () => {
    const { scene } = out(plan("wall id=w partition thickness 300 load_bearing { (0,0) (6000,0) (0,600) }"));
    const fill = scene!.nodes.find((n) => n.layer === "wallFill" && n.prim.t === "hatch")!;
    const solid = { t: "region" as const, loops: fill.prim.t === "hatch" ? fill.prim.region : [] };
    for (const node of bandNodes(scene!)) {
      for (const p of loopsOfPrim(node.prim).flat()) {
        // Pulled a hair toward the band's own inside, off the shared boundary.
        expect(paints(solid, { x: p.x - Math.sign(p.x - 3000) * 0.5, y: p.y })).toBe(true);
      }
    }
  });

  // Review 2 (must fix 1): the band took its corners from the annotated walls alone, so where an
  // annotated wall met one that is not, the band left the wall and covered its outline.
  it.each([
    [
      "A: a thick annotated wall ending on a thin one's corner",
      [
        "wall id=a exterior thickness 300 load_bearing { (0,0) (6000,0) }",
        "wall id=b partition thickness 100 { (6000,0) (6000,4000) }",
      ],
    ],
    [
      "B: three ends on one point, two of them annotated",
      [
        "wall id=a partition thickness 300 load_bearing { (6000,0) (0,0) }",
        "wall id=b partition thickness 300 load_bearing { (0,0) (5196,3000) }",
        "wall id=c partition thickness 300 { (0,0) (3000,5196) }",
      ],
    ],
    [
      "C: an annotated wall and a plain one of its thickness at 20 degrees",
      [
        "wall id=a partition thickness 300 load_bearing { (0,0) (6000,0) }",
        "wall id=b partition thickness 300 { (6000,0) (362,2052) }",
      ],
    ],
    [
      "C mirrored: the plain wall first",
      [
        "wall id=b partition thickness 300 { (362,-2052) (6000,0) }",
        "wall id=a partition thickness 300 load_bearing { (6000,0) (0,0) }",
      ],
    ],
  ])("every vertex of the band lies in the walls' fill, %s", (_name, lines) => {
    const { scene, diagnostics } = out(plan(...lines));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(bandNodes(scene!)).toHaveLength(2);
    expect(outsideFill(scene!)).toEqual([]);
  });

  it("at a corner with a plain wall the band ends on the wall's own end face, drawn in by its share", () => {
    // Case A: the thick wall's end stops at the thin wall's outer face, x = 6050, and so its band's
    // casing stops at 6000 + 50 × 0.6 and its core at 6000 + 50 × 0.28, across their whole width.
    const { scene } = out(
      plan(
        "wall id=a exterior thickness 300 load_bearing { (0,0) (6000,0) }",
        "wall id=b partition thickness 100 { (6000,0) (6000,4000) }",
      ),
    );
    const [casing, core] = bandNodes(scene!);
    expect(box(loopsOfPrim(casing!.prim)[0]!).maxX).toBeCloseTo(6000 + 50 * CASING_RATIO, 6);
    expect(box(loopsOfPrim(core!.prim)[0]!).maxX).toBeCloseTo(6000 + 50 * CORE_RATIO, 6);
  });

  // Review 2 (m1): in a remodel the band is joined as the faces are, so it stops with its own fill.
  it.each([
    [
      "a new annotated wall ending square on an existing wall that runs through",
      "wall id=a partition thickness 200 { (0,0) (8000,0) }",
      "wall id=b partition thickness 200 status new load_bearing { (4000,0) (4000,3000) }",
    ],
    [
      "an existing annotated wall ending square on a new wall that runs through",
      "wall id=a partition thickness 200 status new { (0,0) (8000,0) }",
      "wall id=b partition thickness 200 load_bearing { (4000,0) (4000,3000) }",
    ],
    [
      "a new annotated wall in line with an existing one",
      "wall id=a partition thickness 200 { (4000,-4000) (4000,0) }",
      "wall id=b partition thickness 200 status new load_bearing { (4000,0) (4000,3000) }",
    ],
    [
      "an existing annotated wall in line with a new one",
      "wall id=a partition thickness 200 status new { (4000,-4000) (4000,0) }",
      "wall id=b partition thickness 200 load_bearing { (4000,0) (4000,3000) }",
    ],
  ])("the band keeps to its own wall's fill at a remodel joint: %s", (_name, a, b) => {
    const { scene, diagnostics } = out(plan(a, b));
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(bandNodes(scene!)).toHaveLength(2);
    // The annotated wall's own fill is the one the other wall's is not: the solid one, or the hatch.
    const own = (n: SceneNode): boolean =>
      n.layer === "wallFill" &&
      n.prim.t === "hatch" &&
      (n.paint.fill === scene!.theme.wallStroke) === b.includes("status new");
    expect(scene!.nodes.filter(own)).toHaveLength(1);
    expect(outsideFill(scene!, own)).toEqual([]);
    for (const p of bandNodes(scene!).flatMap((n) => loopsOfPrim(n.prim).flat())) expect(p.y).toBeGreaterThanOrEqual(0);
  });

  // Review 1 (item 8), again: a band that is cut away whole leaves no node, and so no legend row.
  it("an annotated wall wholly inside another wall's opening draws no band, and the legend gains no row", () => {
    const [marked, bare] = pair(
      "wall id=a partition thickness 200 { (0,0) (8000,0) }",
      "wall id=b partition thickness 200 @ { (3800,0) (4200,0) }",
      "opening at (4000,0) width 1200 wall a",
      "legend",
    );
    const { scene, diagnostics } = out(marked);
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(bandNodes(scene!)).toEqual([]);
    const words = (sc: Scene) => sc.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));
    expect(words(scene!)).not.toContain("load-bearing (annotation only)");
    expect(JSON.stringify(scene!.nodes)).toBe(JSON.stringify(out(bare).scene!.nodes));
  });

  it("a tight arc draws casing and core together, as soon as the wall itself is drawn", () => {
    const { scene, diagnostics } = out(
      plan("wall id=w exterior thickness 300 load_bearing { (0,0) arc (320,0) radius 160 cw }"),
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(bandNodes(scene!).map((n) => n.paint.fill)).toEqual([scene!.theme.bg, scene!.theme.wallStroke]);
  });

  it("one casing and one core for all the standing walls, so one wall's casing never breaks another's core", () => {
    const { scene } = out(
      plan(
        "wall id=a exterior thickness 300 load_bearing { (0,0) (6000,0) }",
        "wall id=b partition thickness 200 load_bearing { (3000,0) (3000,4000) }",
      ),
    );
    expect(bandNodes(scene!).map((n) => n.paint.fill)).toEqual([scene!.theme.bg, scene!.theme.wallStroke]);
    expect(inBand(scene!, { x: 3000, y: 20 })).toEqual([true, true]);
  });

  it("reads beside `status new`: the wall keeps its own drawing and gains the band", () => {
    const [marked, bare] = pair(
      `wall id=e exterior thickness 300 ${RING}`,
      "wall id=w partition thickness 100 status new @ { (4500,0) (4500,6000) }",
    );
    const a = out(marked).scene!;
    const b = out(bare).scene!;
    expect(bandNodes(a)).toHaveLength(2);
    // Everything the unmarked plan draws is still drawn, node for node.
    expect(a.nodes.filter((n) => !isCoreBand(n))).toEqual(b.nodes);
  });

  it("reads beside `status demolish`: the dashed outline is kept, with the core inside it", () => {
    const [marked, bare] = pair(
      `wall id=e exterior thickness 300 ${RING}`,
      "wall id=w partition thickness 100 status demolish @ { (4500,0) (4500,6000) }",
    );
    const a = out(marked).scene!;
    const b = out(bare).scene!;
    expect(bandNodes(a)).toHaveLength(1);
    expect(a.nodes.filter((n) => !isCoreBand(n))).toEqual(b.nodes);
    expect(paints(bandNodes(a)[0]!.prim, { x: 4500, y: 3000 })).toBe(true);
  });

  it("takes the walls' styled pen", () => {
    const { scene } = out(
      plan('style wall { stroke: "#553311" }', "wall id=w exterior thickness 300 load_bearing { (0,0) (6000,0) }"),
    );
    expect(bandNodes(scene!)[1]!.paint.fill).toBe("#553311");
  });

  it("rides a placed component through a turn and a mirror", () => {
    const src = (how: string) =>
      plan(
        "component bay() {",
        "  wall id=k exterior thickness 200 load_bearing { (0,0) (4000,0) (4000,3000) }",
        "  door id=d at (1000,0) width 900 wall k",
        "}",
        `place bay() as b at (10000,10000) ${how}`,
      );
    const pieces = (how: string) => {
      const o = out(src(how));
      expect(o.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      return bandNodes(o.scene!).map((n) => loopsOfPrim(n.prim).length);
    };
    // Two pieces each way: the door cuts the band in two.
    expect(pieces("")).toEqual([2, 2]);
    expect(pieces("rotate 90")).toEqual([2, 2]);
    expect(pieces("mirror x")).toEqual([2, 2]);
  });

  it("is in the SVG, and never in a DXF", () => {
    const [marked, bare] = pair("wall id=w exterior thickness 300 @ { (0,0) (6000,0) }");
    const a = out(marked);
    const b = out(bare);
    expect(a.svg).not.toBe(b.svg);
    expect(a.svg!.length).toBeGreaterThan(b.svg!.length);
    expect(toDxf(a.scene!)).toBe(toDxf(b.scene!));
    expect(toDxf(a.scene!, { roomAreas: true })).toBe(toDxf(b.scene!, { roomAreas: true }));
  });

  it("a text plan (`-f txt`) is the unmarked plan's: the band is not wall linework", () => {
    const [marked, bare] = pair(
      `wall id=e exterior thickness 300 @ ${RING}`,
      "wall id=s partition thickness 200 @ { (4500,0) (4500,6000) }",
      "door id=d at (4500,1500) width 900 wall s",
      "wall id=x partition thickness 100 status demolish @ { (2000,0) (2000,6000) }",
    );
    expect(renderAscii(out(marked).scene!)).toBe(renderAscii(out(bare).scene!));
  });

  it("its work is the joinery's, counted by the drawing meter: a plan too large is refused, as a count", () => {
    const big = (edges: number, mark: string): string =>
      plan(
        `wall id=w exterior thickness 200 ${mark} { ${Array.from({ length: edges + 1 }, (_, i) => `(${i * 2000},0)`).join(" ")} }`,
        `for i in 0..${edges} { door at (i * 2000 + 1000, 0) width 900 wall w }`,
      );
    expect(errors(big(1900, "")).map((d) => d.code)).toEqual([]);
    expect(errors(big(1900, "load_bearing")).map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    // A tenth of that is drawn: a piece each side of every door.
    const small = out(big(200, "load_bearing"));
    expect(small.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(loopsOfPrim(bandNodes(small.scene!)[1]!.prim)).toHaveLength(201);
  }, 60_000);

  it("its drawing cost bounds the nodes it draws, and an unmarked wall's is unchanged", () => {
    const src = plan(
      "wall id=w exterior thickness 300 load_bearing { (0,0) (6000,0) arc (8000,2000) radius 2000 cw (8000,6000) }",
      "wall id=x partition thickness 100 status demolish load_bearing { (0,5000) (6000,5000) }",
      "wall id=p partition thickness 100 { (0,3000) (6000,3000) }",
    );
    const cost = (w: RWall) => BUILTIN_REGISTRY.byKind.get("wall")!.drawCost!(w);
    const bare = (w: RWall): RWall => {
      const { loadBearing: _mark, ...rest } = w;
      return rest;
    };
    // The storey as drawn, which is what the budget charges: the demolished wall is in it.
    const ast = parse(src, BUILTIN_REGISTRY);
    const drawn = drawnView(resolve(ast.plan!).ir).walls;
    const [w, x, p] = ["w", "x", "p"].map((id) => drawn.find((d) => d.id === id)!);
    expect(cost(w!) - cost(bare(w!))).toBe(2);
    expect(cost(x!) - cost(bare(x!))).toBe(2);
    expect(cost(p!)).toBe(cost(bare(p!)));
    expect(bandNodes(out(src).scene!).length).toBeLessThanOrEqual(4);
  });
});

suite("load_bearing: the legend row (acceptance 3, 5)", () => {
  const texts = (scene: Scene): string[] => scene.nodes.flatMap((n) => (n.prim.t === "text" ? [n.prim.value] : []));

  it("a plan with a marked wall and a `legend` gains one row, worded as an annotation", () => {
    const [marked, bare] = pair(`wall id=w exterior thickness 300 @ ${RING}`, "legend");
    const row = PLAIN_SHEET_TEXT.word("load_bearing");
    expect(row).toBe("load-bearing (annotation only)");
    expect(texts(out(marked).scene!).filter((t) => t === row)).toHaveLength(1);
    expect(texts(out(bare).scene!)).not.toContain(row);
    expect(texts(out(marked).scene!).filter((t) => t !== row)).toEqual(texts(out(bare).scene!));
  });

  it("the row is there when a band is drawn: an opening narrower than its wall leaves the two ends, a demolished wall its core", () => {
    const row = "load-bearing (annotation only)";
    for (const lines of [
      ["wall id=w partition thickness 200 load_bearing { (-100,0) (2100,0) }", "opening at (1000,0) width 2000 wall w"],
      ["wall id=w partition thickness 200 status demolish load_bearing { (0,0) (2000,0) }"],
    ]) {
      const { scene, diagnostics } = out(plan(...lines, "legend"));
      expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      // What the legend says follows what is drawn, one for one.
      expect(bandNodes(scene!).length).toBeGreaterThan(0);
      expect(texts(scene!)).toContain(row);
    }
    // The ends are the wall's own, narrower: the face draws them too, and nothing between them.
    const { scene } = out(
      plan(
        "wall id=w partition thickness 200 load_bearing { (-100,0) (2100,0) }",
        "opening at (1000,0) width 2000 wall w",
      ),
    );
    expect(inBand(scene!, { x: 1000, y: 0 })).toEqual([false, false]);
    expect(inBand(scene!, { x: -10, y: 0 })).toEqual([true, true]);
  });

  it("no `legend`, no row; and the row follows `demolished` and `new`", () => {
    expect(texts(out(plan(`wall id=w exterior thickness 300 load_bearing ${RING}`)).scene!)).not.toContain(
      "load-bearing (annotation only)",
    );
    const all = texts(
      out(
        plan(
          `wall id=w exterior thickness 300 load_bearing ${RING}`,
          "wall id=n partition thickness 100 status new { (3000,0) (3000,6000) }",
          "wall id=o partition thickness 100 status demolish { (6000,0) (6000,6000) }",
          "legend",
        ),
      ).scene!,
    );
    const at = (t: string) => all.indexOf(t);
    expect(at("demolished")).toBeGreaterThan(-1);
    expect(at("new")).toBeGreaterThan(at("demolished"));
    expect(at("load-bearing (annotation only)")).toBeGreaterThan(at("new"));
  });

  it("`sheet text` rewords the row", () => {
    const src = plan(
      `wall id=w exterior thickness 300 load_bearing ${RING}`,
      'sheet text { load_bearing "tragend (nur Kennzeichnung)" }',
      "legend",
    );
    expect(errors(src)).toEqual([]);
    expect(texts(out(src).scene!)).toContain("tragend (nur Kennzeichnung)");
  });

  it("the row's name widens the table, as a route's or a window kind's does", () => {
    const frameWidth = (src: string): number => {
      const xs = out(src)
        .scene!.nodes.filter((n) => n.layer === "annotations")
        .flatMap((n) => (n.prim.t === "polygon" ? n.prim.pts.map((p) => p.x) : []));
      return Math.max(...xs) - Math.min(...xs);
    };
    const [marked, bare] = pair(
      `wall id=w exterior thickness 300 @ ${RING}`,
      "wall id=n partition thickness 100 status new { (3000,0) (3000,6000) }",
      "legend",
    );
    expect(frameWidth(marked)).toBeGreaterThan(frameWidth(bare));
  });
});

suite("load_bearing: the DXF's opt-in layers (acceptance 4)", () => {
  /** The wall layers a file names, each once, in the order it first names them. */
  const layersOf = (dxf: string): string[] => [
    ...new Set(
      dxf
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => l.startsWith("A-WALL")),
    ),
  ];
  const named = (dxf: string, layer: string): number => dxf.split("\n").filter((l) => l.trim() === layer).length;
  const SRC = plan(
    `wall id=e exterior thickness 300 load_bearing ${RING}`,
    "wall id=s partition thickness 200 load_bearing status new { (4500,0) (4500,6000) }",
    "wall id=o partition thickness 100 load_bearing status demolish { (2000,0) (2000,6000) }",
    "wall id=p partition thickness 100 { (0,3000) (2000,3000) }",
    "wall id=q partition thickness 100 status demolish { (7000,0) (7000,6000) }",
  );
  const BARE = SRC.replaceAll(" load_bearing", "");

  it("off by default: the file is the unmarked plan's, byte for byte, and declares no new layer", () => {
    const a = out(SRC).scene!;
    const b = out(BARE).scene!;
    expect(toDxf(a)).toBe(toDxf(b));
    expect(toDxf(a, { loadBearingLayer: false })).toBe(toDxf(b));
    expect(layersOf(toDxf(a)).some((n) => n.includes("LOAD"))).toBe(false);
  });

  it.each([false, true])("keeps an equal junction on the exterior (partition first = %s)", (reverse) => {
    for (const [exterior, partition] of [
      [true, false],
      [false, true],
      [true, true],
    ]) {
      const walls = [
        `wall exterior thickness 200${exterior ? " load_bearing" : ""} { (0,0) (4000,0) }`,
        `wall partition thickness 200${partition ? " load_bearing" : ""} { (2000,0) (2000,3000) }`,
      ];
      const source = plan(...(reverse ? walls.reverse() : walls));
      const scene = out(source).scene!;
      expect(toDxf(scene)).toBe(toDxf(out(source.replaceAll(" load_bearing", "")).scene!));
      const file = toDxf(scene, { loadBearingLayer: true });
      const outer = exterior ? "A-WALL-LOAD" : "A-WALL-EXTR";
      const inner = partition ? "A-WALL-LOAD" : "A-WALL-INTR";
      const entities = dxfEntities(file);
      const hatches = entities
        .filter((e) => e.type === "HATCH")
        .map((e) => [
          e.layer,
          ...e.body
            .filter(([c]) => c === 10 || c === 20)
            .slice(2)
            .map(([, v]) => Number(v)),
        ]);
      // 4000 × 200, including the 200 × 200 junction. The partition stops on the inside face.
      expect(hatches).toEqual([
        [outer, 0, 100, 4000, 100, 4000, -100, 0, -100],
        [inner, 1900, -100, 2100, -100, 2100, -3000, 1900, -3000],
      ]);
      const top = entities.filter(
        (e) => e.type === "LINE" && [20, 21].every((code) => e.body.some(([c, v]) => c === code && v === "100")),
      );
      expect(
        top.map((e) => [e.layer, ...e.body.filter(([c]) => c === 10 || c === 11).map(([, v]) => Number(v))]),
      ).toEqual([[outer, 0, 4000]]);
    }
  });

  it.each([
    ["existing", "A-WALL-LOAD"],
    ["new", "A-WALL-LOAD-NEWW"],
    ["demolish", "A-WALL-LOAD-DEMO"],
  ] as const)("keeps T and cross junctions on the right %s layer", (status, layer) => {
    for (const cross of [false, true]) {
      for (const [width, inner] of [
        [100, 100],
        [200, 200],
        [300, 200],
        [100, 200],
      ] as const) {
        const finish = width === 100 && inner === 100 ? "material brick" : "";
        const shell = `wall exterior thickness ${width} ${finish} status ${status} load_bearing { (0,0) (4000,0) }`;
        const part = `wall partition thickness ${inner} ${finish} status ${status} { (2000,${cross ? -2000 : 0}) (2000,3000) }`;
        for (const source of [plan(shell, part), plan(part, shell)]) {
          const scene = out(source).scene!;
          expect(toDxf(scene)).toBe(toDxf(out(source.replaceAll(" load_bearing", "")).scene!));
          const file = toDxf(scene, { loadBearingLayer: true });
          const entities = dxfEntities(file).filter((e) => e.layer === layer);
          const top = entities
            .filter(
              (e) =>
                e.type === "LINE" && [20, 21].every((c) => e.body.some(([k, v]) => k === c && Number(v) === width / 2)),
            )
            .map((e) => e.body.filter(([c]) => c === 10 || c === 11).map(([, v]) => Number(v)));
          const left = 2000 - inner / 2;
          const right = 2000 + inner / 2;
          // At a cross the outline stops at both sides of the partition, but
          // the shared square of fill still belongs to the thicker wall or the exterior on a tie.
          expect(top).toEqual(
            cross || width < inner
              ? [
                  [0, left],
                  [right, 4000],
                ]
              : [[0, 4000]],
          );
          const hatches = entities.filter((e) => e.type === "HATCH");
          if (status === "demolish") {
            expect(hatches).toEqual([]);
          } else {
            expect(hatches).toHaveLength(1);
            const xs = hatches[0]!.body
              .filter(([c]) => c === 10)
              .slice(1)
              .map(([, v]) => Number(v));
            expect(xs).toEqual(width < inner ? [0, left, left, 0, right, 4000, 4000, right] : [0, 4000, 4000, 0]);
          }
        }
      }
    }
  });

  it("on: each marked wall is filed by its status, and each layer is declared only when used", () => {
    const dxf = toDxf(out(SRC).scene!, { loadBearingLayer: true });
    expect(layersOf(dxf).sort()).toEqual([
      "A-WALL-DEMO",
      "A-WALL-EXTR",
      "A-WALL-INTR",
      "A-WALL-LOAD",
      "A-WALL-LOAD-DEMO",
      "A-WALL-LOAD-NEWW",
    ]);
    const only = toDxf(out(plan(`wall id=e exterior thickness 300 load_bearing ${RING}`)).scene!, {
      loadBearingLayer: true,
    });
    expect(layersOf(only).sort()).toEqual(["A-WALL-EXTR", "A-WALL-INTR", "A-WALL-LOAD"]);
    // The one wall's entities are on the annotation's layer: the envelope's is named by its table
    // row alone, where the default file names it once per entity too.
    const plain = toDxf(out(plan(`wall id=e exterior thickness 300 load_bearing ${RING}`)).scene!);
    expect(named(only, "A-WALL-EXTR")).toBe(1);
    expect(named(only, "A-WALL-LOAD")).toBe(named(plain, "A-WALL-EXTR"));
    expect(named(plain, "A-WALL-LOAD")).toBe(0);
  });

  it("on, a plan with no marked wall is the default file", () => {
    const scene = out(BARE).scene!;
    expect(toDxf(scene, { loadBearingLayer: true })).toBe(toDxf(scene));
  });

  it("on, the same geometry is written: only the layer of the marked walls' entities differs", () => {
    const scene = out(plan(`wall id=e exterior thickness 300 load_bearing ${RING}`)).scene!;
    const on = toDxf(scene, { loadBearingLayer: true });
    const off = toDxf(scene);
    for (const kind of ["LINE", "HATCH", "ARC", "LWPOLYLINE"]) expect(named(on, kind)).toBe(named(off, kind));
    // The same coordinates too: the lines the annotated file adds are its one new layer row's.
    const left = new Map<string, number>();
    for (const l of off.split("\n")) left.set(l, (left.get(l) ?? 0) + 1);
    const extra = on
      .replaceAll("A-WALL-LOAD", "A-WALL-EXTR")
      .split("\n")
      .filter((l) => {
        const n = left.get(l) ?? 0;
        left.set(l, n - 1);
        return n <= 0;
      });
    // One line of the plain file has no twin: the layer table's count of its rows, one more here.
    const untwinned = [...left].filter(([, n]) => n > 0);
    expect(untwinned).toHaveLength(1);
    expect(untwinned[0]![1]).toBe(1);
    expect(extra.length).toBe(on.split("\n").length - off.split("\n").length + 1);
    expect(extra.length).toBeLessThan(40);
  });
});

suite("load_bearing: what a marked plan differs in, and nothing inferred (acceptance 6, 7)", () => {
  const HOUSE = [
    `wall id=e exterior thickness 300 @ ${RING}`,
    "wall id=s partition thickness 200 @ { (4500,0) (4500,6000) }",
    "wall id=o partition thickness 100 status demolish @ { (2000,0) (2000,6000) }",
    'room id=a at (0,0) size 4500x6000 label "Living" uses living',
    'room id=b at (4500,0) size 4500x6000 label "Bed" uses bedroom',
    "door id=d1 at (4500,1500) width 900 wall s",
    "door id=d2 at (2500,0) width 1000 wall e",
    "window id=g at (9000,3000) width 1500 wall e",
  ];

  it("`describe()`, `lint()` and the diagnostics are the unmarked plan's, byte for byte", () => {
    const [marked, bare] = pair(...HOUSE);
    expect(JSON.stringify(describePlan(marked))).toBe(JSON.stringify(describePlan(bare)));
    const strip = (ds: readonly { span?: unknown }[]) => ds.map(({ span: _span, ...rest }) => rest);
    expect(strip(lint(marked))).toEqual(strip(lint(bare)));
    expect(strip(out(marked).diagnostics)).toEqual(strip(out(bare).diagnostics));
    expect(JSON.stringify(lint(marked))).not.toContain("load");
  });

  it("the Scene differs in the band's nodes alone (and each marked wall's flag)", () => {
    const [marked, bare] = pair(...HOUSE);
    const a = out(marked).scene!;
    const b = out(bare).scene!;
    expect(a.nodes.filter((n) => !isCoreBand(n))).toEqual(b.nodes);
    // The demolished wall's core, then one casing and one core for the two walls that stand.
    expect(bandNodes(a).map((n) => n.layer)).toEqual(["wallFill", "wallFace", "wallFace"]);
    expect(JSON.stringify(a.walls!.map(({ loadBearing: _mark, ...w }) => w))).toBe(JSON.stringify(b.walls));
    expect(JSON.stringify({ ...a, nodes: [], walls: [] })).toBe(JSON.stringify({ ...b, nodes: [], walls: [] }));
  });

  it("the SVG differs in the band's elements alone: every line of the unmarked SVG is kept, in order", () => {
    const [marked, bare] = pair(...HOUSE);
    const a = out(marked).svg!.split("\n");
    const b = out(bare).svg!.split("\n");
    let k = 0;
    const added: string[] = [];
    for (const line of a) {
      if (k < b.length && line === b[k]) k++;
      else added.push(line);
    }
    expect(k).toBe(b.length);
    // Two layer groups of the band's own: the demolished wall's core ahead of the walls, and the
    // standing walls' casing and core after them.
    expect(added.map((l) => l.trimStart().slice(0, 5))).toEqual([
      "<g id",
      "<path",
      "</g>",
      "<g id",
      "<path",
      "<path",
      "</g>",
    ]);
    expect(added[0]).toContain(`id="${CORE_BAND_LAYER}-DEMO"`);
    expect(added[3]).toContain(`id="${CORE_BAND_LAYER}"`);
  });

  it("demolishing a marked wall, or stacking one over nothing, reports nothing", () => {
    const remodel = plan(
      `wall id=e exterior thickness 300 load_bearing ${RING}`,
      "wall id=s partition thickness 200 load_bearing status demolish { (4500,0) (4500,6000) }",
      'room id=a at (0,0) size 9000x6000 label "Hall" uses hall',
      "door id=d at (2500,0) width 1000 wall e",
    );
    const bare = remodel.replaceAll(" load_bearing", "");
    const codes = (src: string) => [...out(src).diagnostics, ...lint(src)].map((d) => d.code);
    expect(codes(remodel)).toEqual(codes(bare));
    const storeys = (mark: string) =>
      `plan "S" {\n  units mm\n  level 1 "Ground" {\n    wall id=g exterior thickness 300 ${RING}\n    room id=a at (0,0) size 9000x6000 label "Hall" uses hall\n  }\n  level 2 "Upper" {\n    wall id=u exterior thickness 300 ${RING}\n    wall id=x partition thickness 200${mark} { (3000,0) (3000,6000) }\n    room id=b at (0,0) size 9000x6000 label "Loft" uses bedroom\n  }\n}\n`;
    expect(codes(storeys(" load_bearing"))).toEqual(codes(storeys("")));
  });

  it("no lint rule, `keep` kind or catalogue entry names the annotation as a check", () => {
    for (const [code, entry] of Object.entries(ERROR_CATALOG)) {
      expect(`${code} ${entry.message} ${entry.cause} ${entry.fix}`.toLowerCase()).not.toMatch(/load[_ -]?bearing/);
    }
  });

  it("an edit that only adds the word changes nothing `impact` compares, and says it did not read it", () => {
    const [marked, bare] = pair(...HOUSE);
    const r = impact(bare, marked);
    expect([r.ok, r.changed]).toEqual([true, []]);
    expect(r.coverage.elements.not_read).toContain("wall.load_bearing");
  });
});
