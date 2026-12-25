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
import {
  CASING_RATIO,
  CORE_BAND_LAYER,
  CORE_RATIO,
  PAIRS_PER_UNIT,
  coreBandCost,
} from "../src/elements/wall-core-band.js";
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
const bandNodes = (scene: Scene): SceneNode[] => scene.nodes.filter((n) => n.layerName === CORE_BAND_LAYER);
const loopsOf = (n: SceneNode) => (n.prim.t === "region" ? n.prim.loops : []);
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
    expect(ds[0]!.message).toBe("`load_bearing` is written twice on this wall: each clause is written once");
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
    expect(d!.message).toBe(`A wall's annotation is spelt \`load_bearing\`, with an underscore, not \`${word}\``);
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
    // A free end is cut square on the wall's end: nothing is carried past it.
    expect(box(loopsOf(core!)[0]!)).toEqual({
      minX: 1000,
      maxX: 7000,
      minY: 2000 - 150 * CORE_RATIO,
      maxY: 2000 + 150 * CORE_RATIO,
    });
    expect(box(loopsOf(casing!)[0]!)).toEqual({
      minX: 1000,
      maxX: 7000,
      minY: 2000 - 150 * CASING_RATIO,
      maxY: 2000 + 150 * CASING_RATIO,
    });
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
    for (const loop of bandNodes(scene!).flatMap(loopsOf)) expect(box(loop).maxY).toBeLessThan(150);
  });

  it("stops at each opening's jambs, on a door and on a window", () => {
    const { scene } = out(
      plan(
        "wall id=w exterior thickness 200 load_bearing { (0,0) (8000,0) }",
        "door id=d at (2000,0) width 1000 wall w",
        "window id=g at (6000,0) width 1200 wall w",
      ),
    );
    const core = bandNodes(scene!)[1]!;
    expect(loopsOf(core).map((l) => [box(l).minX, box(l).maxX])).toEqual([
      [0, 1500],
      [2500, 5400],
      [6600, 8000],
    ]);
  });

  it("fills a corner of its own polyline and closes a ring", () => {
    const { scene } = out(plan(`wall id=w exterior thickness 300 load_bearing ${RING}`));
    const half = 42;
    expect(150 * CORE_RATIO).toBeCloseTo(half, 9);
    const loops = loopsOf(bandNodes(scene!)[1]!);
    expect(loops).toHaveLength(4);
    // Each side reaches half a band past both corners, so the four meet in filled squares.
    expect(box(loops[0]!)).toEqual({ minX: -half, maxX: 9000 + half, minY: -half, maxY: half });
    expect(box(loops[3]!)).toEqual({ minX: -half, maxX: half, minY: -half, maxY: 6000 + half });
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

  it("follows an arc edge, inside the wall's band", () => {
    const { scene } = out(plan("wall id=w exterior thickness 300 load_bearing { (0,0) arc (4000,0) radius 2000 cw }"));
    const loops = loopsOf(bandNodes(scene!)[1]!);
    expect(loops).toHaveLength(1);
    const half = (300 * CORE_RATIO) / 2;
    for (const p of loops[0]!) {
      const r = Math.hypot(p.x - 2000, p.y);
      expect(Math.abs(r - 2000)).toBeLessThanOrEqual(half + 1e-6);
    }
  });

  it("every casing is drawn before any core, so one wall's casing never breaks another's core", () => {
    const { scene } = out(
      plan(
        "wall id=a exterior thickness 300 load_bearing { (0,0) (6000,0) }",
        "wall id=b partition thickness 200 load_bearing { (3000,0) (3000,4000) }",
      ),
    );
    expect(bandNodes(scene!).map((n) => n.paint.fill)).toEqual([
      scene!.theme.bg,
      scene!.theme.bg,
      scene!.theme.wallStroke,
      scene!.theme.wallStroke,
    ]);
  });

  it("reads beside `status new` and `status demolish`: the wall keeps its own drawing and gains the band", () => {
    for (const status of ["new", "demolish"]) {
      const [marked, bare] = pair(
        `wall id=e exterior thickness 300 ${RING}`,
        `wall id=w partition thickness 100 status ${status} @ { (4500,0) (4500,6000) }`,
      );
      const a = out(marked).scene!;
      const b = out(bare).scene!;
      expect(bandNodes(a)).toHaveLength(2);
      // Everything the unmarked plan draws is still drawn, node for node.
      expect(a.nodes.filter((n) => n.layerName !== CORE_BAND_LAYER)).toEqual(b.nodes);
    }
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
    const xs = (how: string) => {
      const o = out(src(how));
      expect(o.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      return bandNodes(o.scene!).map((n) => loopsOf(n).length);
    };
    // Three stretches each way: the edge with the door is cut in two.
    expect(xs("")).toEqual([3, 3]);
    expect(xs("rotate 90")).toEqual([3, 3]);
    expect(xs("mirror x")).toEqual([3, 3]);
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
    );
    expect(renderAscii(out(marked).scene!)).toBe(renderAscii(out(bare).scene!));
  });

  it("the search for each opening's edge is bounded by the drawing budget, as a count", () => {
    // 2,000 edges with a door on each: 4,000,000 (edge, opening) pairs, 250,000 units at 16 a unit,
    // which with the rest of the drawing is over MAX_DRAW_UNITS. Refused before any pair is read.
    const big = (edges: number, mark: string): string =>
      plan(
        `wall id=w exterior thickness 200 ${mark} { ${Array.from({ length: edges + 1 }, (_, i) => `(${i * 2000},0)`).join(" ")} }`,
        `for i in 0..${edges} { door at (i * 2000 + 1000, 0) width 900 wall w }`,
      );
    expect(PAIRS_PER_UNIT).toBe(16);
    expect(errors(big(2000, "load_bearing")).map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    // A tenth of that is drawn: each of the 200 edges in two stretches, one each side of its door.
    const small = out(big(200, "load_bearing"));
    expect(small.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(loopsOf(bandNodes(small.scene!)[1]!)).toHaveLength(400);
  }, 30_000);

  it("its drawing cost bounds what it draws, and an unmarked wall's is unchanged", () => {
    const src = plan(
      "wall id=w exterior thickness 300 load_bearing { (0,0) (6000,0) arc (8000,2000) radius 2000 cw (8000,6000) }",
      "door id=d at (2000,0) width 1000 wall w",
      "wall id=p partition thickness 100 { (0,3000) (6000,3000) }",
    );
    const [w, p] = wallsOf(src);
    const drawn = bandNodes(out(src).scene!).reduce((n, node) => n + 1 + loopsOf(node).flat().length, 0);
    expect(coreBandCost(w!)).toBeGreaterThanOrEqual(drawn);
    expect(coreBandCost(p!)).toBe(0);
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
    expect(a.nodes.filter((n) => n.layerName !== CORE_BAND_LAYER)).toEqual(b.nodes);
    expect(bandNodes(a)).toHaveLength(6);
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
    // The band's own layer group: its opening tag, three casings, three cores, its closing tag.
    expect(added.map((l) => l.trimStart().slice(0, 5))).toEqual([
      "<g id",
      "<path",
      "<path",
      "<path",
      "<path",
      "<path",
      "<path",
      "</g>",
    ]);
    expect(added[0]).toContain(`id="${CORE_BAND_LAYER}"`);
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
