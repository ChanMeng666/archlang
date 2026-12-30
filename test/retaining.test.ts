/**
 * `wall … retaining left|right` (BW15.4, issue #1106; owner ruling RM-D205): an annotation of the side
 * earth lies on, `left` or `right` of the wall's drawn direction. Its only effects are `describe()`
 * echoing the side, `E_RETAINING_SIDE` refusing a marker with no side or on a `between`/`around` wall,
 * and (BW15.5) a soil band on that side (design `docs/plans/product-roadmap/design/terrain-and-retaining.md`
 * §3.4, §4, §5 law 3). No lint reads it, which the law below holds over the corpus with the clause
 * inserted on every wall written by points; the band itself is `test/retaining-band.test.ts`'s.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, ERROR_CATALOG, format, lint } from "../src/index.js";
import { doorSwing, segmentsOfWall } from "../src/geometry.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { KEYWORDS, RETAINING_SIDES, UNRESERVED_KEYWORDS } from "../src/grammar/tokens.js";
import type { RWall } from "../src/ir.js";
import { parse } from "../src/parser.js";
import { planToJson } from "../src/plan-json.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { corpusFiles, REPO_ROOT } from "./helpers/corpus.js";

type Point = { x: number; y: number };
type Side = (typeof RETAINING_SIDES)[number];
interface Summary {
  retaining?: { id: string; side: Side }[];
  heights?: unknown;
  rooms: { id: string; floor_polygon: Point[] }[];
  levels?: Summary[];
  [k: string]: unknown;
}

const plan = (body: string): string => `plan "R" {\n  units mm\n${body}\n}\n`;
const summary = (src: string): Summary => describe(src) as unknown as Summary;
const diagnosticsOf = (src: string) => compile(src, { noCache: true }).diagnostics;
const pagesOf = (src: string): string[] => {
  const o = compile(src, { noCache: true });
  return o.pages ? o.pages.map((p) => p.svg) : [o.svg];
};
const wallsOf = (src: string): RWall[] => resolvePlan(src).ir!.walls;

/** The drawn-direction convention, stated independently of the compiler: walking from `a` to `b`
 *  on a page whose y points down, the right hand points along (−dy, dx). */
const rightNormal = (a: Point, b: Point): Point => {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { x: -(b.y - a.y) / len, y: (b.x - a.x) / len };
};
/** A point `d` mm off the middle of segment a→b, on the named side of its drawn direction. */
const probe = (a: Point, b: Point, side: Side, d = 500): Point => {
  const n = rightNormal(a, b);
  const k = side === "right" ? d : -d;
  return { x: (a.x + b.x) / 2 + n.x * k, y: (a.y + b.y) / 2 + n.y * k };
};

suite("retaining: what `describe()` echoes", () => {
  it("lists only marked walls with their written sides and leaves `heights` absent", () => {
    const src = plan(
      [
        "  wall id=s exterior thickness 300 retaining right { (0,0) (8000,0) (8000,4000) (0,4000) close }",
        "  wall id=p partition thickness 100 { (5000,0) (5000,4000) }",
        "  wall id=g garden thickness 250 status new retaining left { (0,6000) (8000,6000) }",
        '  room id=a at (0,0) size 8000x4000 label "Hall" uses hall',
        "  door id=d at (2500,4000) width 900 wall s",
      ].join("\n"),
    );
    expect(diagnosticsOf(src)).toEqual([]);
    const d = summary(src);
    expect(d.retaining).toEqual([
      { id: "s", side: "right" },
      { id: "g", side: "left" },
    ]);
    // A marker opens no `heights` block: it is no vertical clause.
    expect(d.heights).toBeUndefined();
  });

  it("is per storey, and absent on a storey whose walls write none", () => {
    const shell = "{ (0,0) (6000,0) (6000,4000) (0,4000) close }";
    const src = plan(
      [
        "  level 0 {",
        `    wall id=s exterior thickness 300 retaining left ${shell}`,
        '    room id=a at (0,0) size 6000x4000 label "Hall" uses hall',
        "  }",
        "  level 1 {",
        `    wall id=s exterior thickness 300 ${shell}`,
        '    room id=b at (0,0) size 6000x4000 label "Loft" uses storage',
        "  }",
      ].join("\n"),
    );
    const d = summary(src);
    expect(d.levels!.map((l) => l.retaining)).toEqual([[{ id: "s", side: "left" }], undefined]);
  });
});

suite("retaining: the side is read against the drawn direction (right = `swing in`)", () => {
  // The page side `right` names for a wall drawn each way, derived by hand: y points down the page.
  const DIRECTIONS: Array<[string, Point, Point, "below" | "above" | "left of" | "right of"]> = [
    ["+x", { x: 0, y: 0 }, { x: 4000, y: 0 }, "below"],
    ["−x", { x: 4000, y: 0 }, { x: 0, y: 0 }, "above"],
    ["+y", { x: 0, y: 0 }, { x: 0, y: 4000 }, "left of"],
    ["−y", { x: 0, y: 4000 }, { x: 0, y: 0 }, "right of"],
  ];
  /** Where `p` lies from `centre` on the page, by its larger offset. */
  const pageSide = (centre: Point, p: Point): string => {
    const dx = p.x - centre.x;
    const dy = p.y - centre.y;
    if (Math.abs(dy) > Math.abs(dx)) return dy > 0 ? "below" : "above";
    return dx < 0 ? "left of" : "right of";
  };

  it.each(DIRECTIONS)("a wall drawn %s", (_name, a, b, rightIs) => {
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    // The convention's oracle agrees with the hand-derived page side, and `left` is the other one.
    expect(pageSide(mid, probe(a, b, "right"))).toBe(rightIs);
    expect(pageSide(mid, probe(a, b, "left"))).not.toBe(rightIs);
    for (const side of RETAINING_SIDES) {
      const src = plan(`  wall id=w garden thickness 200 retaining ${side} { (${a.x},${a.y}) (${b.x},${b.y}) }`);
      expect(diagnosticsOf(src)).toEqual([]);
      expect(summary(src).retaining).toEqual([{ id: "w", side }]);
    }
    // `right` is the side the compiler's own `swing in` leaf opens to on the same wall.
    const w = wallsOf(plan(`  wall id=w garden thickness 200 retaining right { (${a.x},${a.y}) (${b.x},${b.y}) }`))[0]!;
    const leaf = doorSwing({
      at: mid,
      width: 900,
      hinge: "left",
      swing: "in",
      host: { a: w.points[0]!, b: w.points[1]!, thickness: w.thickness },
    })!;
    expect(pageSide(mid, leaf.leafEnd)).toBe(rightIs);
  });

  it("a closed wall drawn clockwise on the page: `right` is inside on every edge, as `swing in` is", () => {
    const ring = [
      { x: 0, y: 0 },
      { x: 6000, y: 0 },
      { x: 6000, y: 4000 },
      { x: 0, y: 4000 },
    ];
    const pts = ring.map((p) => `(${p.x},${p.y})`).join(" ");
    for (const side of RETAINING_SIDES) {
      const src = plan(`  wall id=s exterior thickness 300 retaining ${side} { ${pts} close }`);
      expect(summary(src).retaining).toEqual([{ id: "s", side }]);
    }
    const w = wallsOf(plan(`  wall id=s exterior thickness 300 retaining right { ${pts} close }`))[0]!;
    expect(w.closed).toBe(true);
    for (let i = 0; i < ring.length; i++) {
      const a = w.points[i]!;
      const b = w.points[(i + 1) % ring.length]!;
      expect(pointInPolygon(probe(a, b, "right").x, probe(a, b, "right").y, ring), `edge ${i}`).toBe(true);
      expect(pointInPolygon(probe(a, b, "left").x, probe(a, b, "left").y, ring), `edge ${i}`).toBe(false);
      const leaf = doorSwing({
        at: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        width: 900,
        hinge: "left",
        swing: "in",
        host: { a, b, thickness: w.thickness },
      })!;
      expect(pointInPolygon(leaf.leafEnd.x, leaf.leafEnd.y, ring), `edge ${i}`).toBe(true);
    }
  });

  it("a placed component reports the side the earth is on after its frame: mirrored, the other word", () => {
    // In the component the earth is the room `soil`, on the right of the wall drawn +x.
    const src = plan(
      [
        "  component bank() {",
        "    wall id=w garden thickness 200 retaining right { (0,0) (4000,0) }",
        '    room id=soil at (0,0) size 4000x2000 label "Soil" uses storage',
        "  }",
        "  place bank() as plain at (0,0)",
        "  place bank() as turned at (10000,0) rotate 90",
        "  place bank() as mx at (0,10000) mirror x",
        "  place bank() as my at (10000,10000) mirror y",
        "  place bank() as tmy at (20000,10000) rotate 90 mirror y",
      ].join("\n"),
    );
    expect(diagnosticsOf(src).filter((x) => x.severity === "error")).toEqual([]);
    const d = summary(src);
    expect(d.retaining).toEqual([
      { id: "plain.w", side: "right" },
      { id: "turned.w", side: "right" },
      { id: "mx.w", side: "left" },
      { id: "my.w", side: "left" },
      { id: "tmy.w", side: "left" },
    ]);
    // Whatever the frame, the reported side of the placed wall's drawn direction is where the
    // placed `soil` room is: the earth stays on the same face of the same wall.
    const walls = new Map(wallsOf(src).map((w) => [w.id, w]));
    const rooms = new Map(d.rooms.map((r) => [r.id, r.floor_polygon]));
    for (const { id, side } of d.retaining!) {
      const w = walls.get(id)!;
      const soil = rooms.get(id.replace(/\.w$/, ".soil"))!;
      const p = probe(w.points[0]!, w.points[1]!, side);
      expect(pointInPolygon(p.x, p.y, soil), id).toBe(true);
      const q = probe(w.points[0]!, w.points[1]!, side === "left" ? "right" : "left");
      expect(pointInPolygon(q.x, q.y, soil), id).toBe(false);
    }
  });
});

suite("retaining: the refusals (E_RETAINING_SIDE), reported and never thrown", () => {
  const WALL = "  wall id=w garden thickness 250";
  const POINTS = "{ (0,0) (6000,0) }";
  const AFTER = '  room id=z at (20000,0) size 3000x3000 label "After" uses hall';

  const refusal = (src: string, clause: string) => {
    const ds = diagnosticsOf(src);
    expect(ds.map((x) => x.code)).toEqual(["E_RETAINING_SIDE"]);
    // The CLI supplies the catalogue remedy as `fix`. The diagnostic carries no hints.
    expect(ds[0]!.hints).toBeUndefined();
    const at = src.indexOf(clause);
    expect(ds[0]!.span).toEqual({ start: at, end: at + clause.length });
    return ds[0]!;
  };
  /** The statements the parse kept: the wall and everything after the clause. */
  const kept = (src: string) => parse(src, BUILTIN_REGISTRY).plan!.body.map((s) => s.kind);

  it("`retaining` with no side: the span is the word, and the wall and what follows still parse", () => {
    const src = plan(`${WALL} retaining ${POINTS}\n${AFTER}`);
    const d = refusal(src, "retaining");
    expect(d.message).toContain("`left` or `right`");
    expect(kept(src)).toEqual(["wall", "room"]);
    expect(parse(src, BUILTIN_REGISTRY).plan!.body[0]).not.toHaveProperty("retaining");
  });

  it("`retaining` with a word that is no side: the span covers both, the word is not read as the body", () => {
    const src = plan(`${WALL} retaining up ${POINTS}\n${AFTER}`);
    expect(refusal(src, "retaining up").message).toContain("not `up`");
    expect(kept(src)).toEqual(["wall", "room"]);
  });

  it("`retaining` ending its line: the next line's body is the wall's, not swallowed", () => {
    const src = plan(`${WALL} retaining\n    ${POINTS}\n${AFTER}`);
    refusal(src, "retaining");
    expect(kept(src)).toEqual(["wall", "room"]);
  });

  it.each(["between a and b", "around [a b]"])(
    "on a `%s` wall: refused, the catalogue saying to write points",
    (form) => {
      const rooms = "  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 4000x3000";
      const src = plan(`${rooms}\n  wall id=p partition thickness 100 retaining left ${form}\n${AFTER}`);
      const d = refusal(src, "retaining left");
      expect(d.message).toContain(`\`${form.split(" ")[0]}\``);
      expect(ERROR_CATALOG.E_RETAINING_SIDE!.fix).toContain("by its points");
      expect(kept(src)).toEqual(["room", "room", "wall", "room"]);
      expect(parse(src, BUILTIN_REGISTRY).plan!.body[2]).not.toHaveProperty("retaining");
    },
  );

  it("a missing side on a pairwise wall is one refusal, not two", () => {
    const rooms = "  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 4000x3000";
    refusal(plan(`${rooms}\n  wall id=p partition thickness 100 retaining between a and b`), "retaining");
  });
});

suite("retaining: the words", () => {
  it("is a contextual attribute word, and `left`/`right` were already words", () => {
    expect(KEYWORDS.attribute).toContain("retaining");
    expect(UNRESERVED_KEYWORDS).toContain("retaining");
    for (const side of RETAINING_SIDES) expect(KEYWORDS.enum).toContain(side);
  });

  it("`room id=retaining`, `let retaining = 1` and a thickness read from it still parse", () => {
    const src = plan(
      [
        "  let retaining = 1",
        "  wall id=s exterior thickness retaining * 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
        '  room id=retaining at (0,0) size 6000x4000 label "Hall" uses hall',
      ].join("\n"),
    );
    expect(diagnosticsOf(src)).toEqual([]);
    expect(summary(src).rooms.map((r) => r.id)).toEqual(["retaining"]);
    expect(summary(src).retaining).toBeUndefined();
  });
});

suite("retaining: the printer and Plan JSON", () => {
  it("accepts either order, keeps the first marker and recovers at a missing side", () => {
    const wall = (head: string) => plan(`  wall id=g garden thickness 250 ${head} { (0,0) (8000,0) }`);
    for (const status of ["existing", "new", "demolish"]) {
      const src = wall(`retaining left load_bearing status ${status}`);
      expect(diagnosticsOf(src)).toEqual([]);
      const ir = resolvePlan(src).ir!;
      expect((ir.drawn ?? ir).walls[0]).toMatchObject({ status, retaining: "left", loadBearing: true });
      expect(ir.walls).toHaveLength(status === "demolish" ? 0 : 1);
      expect(format(src)).toContain(`status ${status} retaining left`);
      expect(format(format(src))).toBe(format(src));
      expect(pagesOf(src)).toEqual(pagesOf(wall(`status ${status} retaining left load_bearing`)));
    }
    for (const extra of ["retaining right", "status demolish"]) {
      const src = wall(`retaining left status new ${extra}`);
      const [dup] = diagnosticsOf(src);
      expect(dup?.code).toBe("E_DUP_CLAUSE");
      expect(src.slice(dup!.span!.start, dup!.span!.end)).toBe(extra);
      expect(diagnosticsOf(src.replace(extra, ""))).toEqual([]);
    }
    expect(diagnosticsOf(wall("retaining status new")).map((d) => d.code)).toEqual(["E_RETAINING_SIDE"]);
  });

  it("`fmt` prints it after `status`, and a second `fmt` changes nothing", () => {
    const src = plan(
      "  wall id=g garden thickness 250 height 1200 status new retaining left { (0,0) (8000,0) }\n" +
        "  wall id=h garden thickness 250 retaining right { (0,2000) (8000,2000) }",
    );
    const out = format(src);
    expect(out).toContain("wall id=g garden thickness 250 height 1200 status new retaining left {");
    expect(out).toContain("wall id=h garden thickness 250 retaining right {");
    expect(format(out)).toBe(out);
    expect(summary(out).retaining).toEqual(summary(src).retaining);
  });

  it("Plan JSON has no field for it, and names it in its `dropped` rows", () => {
    const src = plan(
      "  wall id=g garden thickness 250 retaining left { (0,0) (8000,0) }\n" +
        "  wall id=h garden thickness 250 retaining right { (0,2000) (8000,2000) }",
    );
    const r = planToJson(src);
    expect(r.dropped?.filter((x) => x.clause === "wall retaining")).toEqual([
      { clause: "wall retaining", count: 2, ids: ["g", "h"] },
    ]);
    expect(JSON.stringify(r.json)).not.toContain("retaining");
  });
});

/**
 * Law 3: with the marker, `lint()` and the diagnostics are those of the same source with the clause
 * overwritten by spaces (UTF-16 offsets hold), `describe()` differs only by its `retaining` key, and the
 * drawing gains only the soil band (BW15.5). Swept over the shipped corpus with the clause inserted on
 * every wall written by points, alternating the side.
 *
 * The band widens the wall's `bounds()`, so a drawing whose page follows its extent moves: the page,
 * and on a sheet every mark placed from the extent (north arrow, scale bar, title block, grid axes).
 * The drawing is therefore compared on a pinned sheet (`paper A3 landscape`, `scale 1:100`, so every
 * size is the ordinary one) with a lawn laid 1 m round the marked drawing's own extent on every
 * storey, which fixes that extent for both sources. Then the blanked SVG is the marked one, line for
 * line and byte for byte, less the band's two elements per edge (and any planting groups they alone
 * open); the `<defs>` line less the `soil` pattern and the band's own knock-out masks is the blanked
 * one byte for byte, every other pattern and mask included. The one renaming allowed is the masks' id
 * hash: an id is an FNV-1a hash of every mask's content (`knockoutMasks`, `src/backends/svg.ts`), so a
 * band mask renames the others while their content stays byte-equal, which this compares. The ADR 0032
 * and SR-D10 exceptions would let a drafting-layer lint rule or a sheet-fit verdict move; over this
 * corpus none does, so the assertions are exact, and a change that moves one fails here and must be
 * listed. The band count is exact too (RM9.113): one band per edge of every marked wall that stands
 * (a demolished wall draws none, RM-D210).
 */
suite("retaining: an annotation and its band only (design § 5, law 3)", () => {
  /** Insert ` retaining left|right` before the body of every one-line `wall … {` head. */
  const marked = (src: string): { src: string; clauses: string[] } => {
    const clauses: string[] = [];
    const out = src.replace(/^([ \t]*wall\b[^\n{#"]*?)( \{)/gm, (_m, head: string, body: string) => {
      if (/\b(between|around)\b/.test(head)) return head + body;
      const clause = ` retaining ${RETAINING_SIDES[clauses.length % 2]}`;
      clauses.push(clause);
      return head + clause + body;
    });
    return { src: out, clauses };
  };
  const blank = (src: string, clauses: string[]): string => {
    let out = src;
    for (const c of new Set(clauses)) out = out.split(c).join(" ".repeat(c.length));
    return out;
  };
  /** The summary with every `retaining` key taken out, every other key kept in its place. */
  const withoutRetaining = (d: Summary): Summary =>
    Object.fromEntries(
      Object.entries(d)
        .filter(([k]) => k !== "retaining")
        .map(([k, v]) => [k, k === "levels" ? (v as Summary[]).map(withoutRetaining) : v]),
    ) as Summary;
  const markedCount = (d: Summary): number => (d.levels ?? [d]).reduce((n, l) => n + (l.retaining?.length ?? 0), 0);
  /** The edges of every marked wall as drawn, on every storey, less a demolished wall's. */
  const markedEdges = (src: string): number => {
    const r = resolvePlan(src);
    const plans = r.levels.length > 0 ? r.levels.map((l) => l.ir) : r.ir ? [r.ir] : [];
    return plans
      .flatMap((ir) => (ir.drawn ?? ir).walls)
      .filter((w) => w.retaining !== undefined && w.status !== "demolish")
      .reduce((n, w) => n + segmentsOfWall(w).length, 0);
  };
  /** The sheet pinned: any `paper`/`scale` line out, A3 at 1:100 in. */
  const pin = (src: string): string =>
    src
      .replace(/^[ \t]*(paper|scale)\b[^\n]*$/gm, "")
      .replace(/^(plan\b[^\n]*\{)[ \t]*$/m, (l) => `${l}\n  paper A3 landscape\n  scale 1:100`);
  /** A lawn 1 m round `b`, on every storey: the drawing's extent is then the lawn's, marked or not. */
  const enclose = (src: string, b: { minX: number; minY: number; maxX: number; maxY: number }): string => {
    const [x0, y0, x1, y1] = [
      Math.floor(b.minX) - 1000,
      Math.floor(b.minY) - 1000,
      Math.ceil(b.maxX) + 1000,
      Math.ceil(b.maxY) + 1000,
    ];
    const lawn = `\n  outdoor lawn polygon (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1})`;
    return /^[ \t]*level\b[^\n]*\{[ \t]*$/m.test(src)
      ? src.replace(/^([ \t]*level\b[^\n]*\{)[ \t]*$/gm, (l) => l + lawn)
      : src.replace(/^(plan\b[^\n]*\{)[ \t]*$/m, (l) => l + lawn);
  };
  const unhash = (svg: string): string => svg.replace(/-knockout-[0-9a-z]+-[0-9a-z]+-/g, "-knockout-#-");
  /** The `<defs>` line's patterns and masks, each whole. */
  const defsParts = (line: string): string[] =>
    line
      .replace(/^<defs>|<\/defs>$/g, "")
      .split(/(?=<pattern |<mask )/)
      .filter((p) => p.length > 0);
  const idOf = (part: string): string => /^<\w+ id="([^"]+)"/.exec(part)?.[1] ?? "";
  /**
   * The marked page less the band, as the blanked page should read it, and the band's line count. The
   * band's lines are its outline (the soil tint, outdoor stroke) and its pattern fill; the masks they
   * name and the `hatch-soil` pattern leave `<defs>`, and a planting group they alone opened goes.
   */
  const lessBand = (svg: string, theme: { paving: string; outdoorStroke: string }) => {
    const lines = svg.split("\n");
    const outline = `fill="${theme.paving}" stroke="${theme.outdoorStroke}"`;
    const isOutline = (l: string) => l.includes(outline);
    const isFill = (l: string) => l.includes('fill="url(#hatch-soil)"');
    const masks = new Set(
      lines.filter(isFill).flatMap((l) => [...l.matchAll(/mask="url\(#([^)]+)\)"/g)].map((m) => m[1]!)),
    );
    // A band over paving can open a second planting group. Verify every
    // part before removing groups whose entire contents are band pairs.
    const planting = new Set<string>();
    for (const [i, line] of lines.entries()) {
      if (!line.endsWith(' inkscape:label="L-PLNT">')) continue;
      const id = planting.size === 0 ? "L-PLNT" : `L-PLNT-${planting.size + 1}`;
      expect(line).toBe(`<g id="${id}" inkscape:groupmode="layer" inkscape:label="L-PLNT">`);
      expect(lines[i + 1]).not.toBe("</g>");
      planting.add(line);
    }
    const kept = lines.filter((l) => !isOutline(l) && !isFill(l));
    const rest = kept
      .filter((l, i) => !(planting.has(l) && kept[i + 1] === "</g>") && !(l === "</g>" && planting.has(kept[i - 1]!)))
      .map((l) =>
        l.startsWith("<defs>")
          ? `<defs>${defsParts(l)
              .filter((p) => idOf(p) !== "hatch-soil" && !masks.has(idOf(p)))
              .join("")}</defs>`
          : l,
      );
    return {
      text: unhash(rest.join("\n")),
      outlines: lines.filter(isOutline).length,
      fills: lines.filter(isFill).length,
    };
  };

  const FILES = corpusFiles({ dirs: ["examples"] }).filter((f) => !f.includes("/lib/"));

  it.each(FILES)(
    "%s",
    (file) => {
      const original = readFileSync(join(REPO_ROOT, file), "utf8");
      const { src, clauses } = marked(original);
      if (clauses.length === 0) return;
      const blanked = blank(src, clauses);
      expect(blanked.length).toBe(src.length);
      expect(diagnosticsOf(src)).toEqual(diagnosticsOf(blanked));
      expect(JSON.stringify(lint(src))).toBe(JSON.stringify(lint(blanked)));
      const withMark = summary(src);
      const without = summary(blanked);
      expect(JSON.stringify(withoutRetaining(withMark))).toBe(JSON.stringify(without));
      // The law is not vacuous: a plan that resolves reports markers.
      if (withMark.ok !== false) expect(markedCount(withMark)).toBeGreaterThan(0);

      const pre = compile(pin(src), { noCache: true });
      const bounds = (pre.pages ? pre.pages.map((p) => p.scene) : [pre.scene]).flatMap((sc) => (sc ? [sc.bounds] : []));
      const box = {
        minX: Math.min(0, ...bounds.map((b) => b.minX)),
        minY: Math.min(0, ...bounds.map((b) => b.minY)),
        maxX: Math.max(0, ...bounds.map((b) => b.maxX)),
        maxY: Math.max(0, ...bounds.map((b) => b.maxY)),
      };
      const marks = compile(enclose(pin(src), box), { noCache: true });
      const marksSvg = marks.pages ? marks.pages.map((p) => p.svg) : [marks.svg];
      const scenes = marks.pages ? marks.pages.map((p) => p.scene) : [marks.scene];
      const plain = pagesOf(enclose(pin(blanked), box));
      expect(marksSvg.length).toBe(plain.length);
      let bands = 0;
      marksSvg.forEach((svg, k) => {
        const theme = scenes[k]?.theme;
        // A source that does not compile here (an `import` with no world) draws no scene, marked or not.
        if (!theme) {
          expect(svg).toBe(plain[k]);
          return;
        }
        const less = lessBand(svg, theme);
        expect(less.text, `${file} page ${k}: the blanked page, byte for byte, less the band`).toBe(unhash(plain[k]!));
        expect(less.outlines).toBe(less.fills);
        bands += less.fills;
      });
      // Not vacuous: a plan that reports markers draws their bands.
      if (withMark.ok !== false && markedCount(withMark) > 0) expect(bands).toBeGreaterThan(0);
      // And every marked edge draws one (RM9.113 (3)): one band per edge of each marked wall on every
      // storey, a demolished wall's none (RM-D210). A corner closes a band off only on an edge too short
      // to reach past it, at an angle sharper than any corner of this corpus has: no edge here is excused.
      expect(bands, `${file}: one band per marked edge`).toBe(markedEdges(src));
    },
    30_000,
  );

  it("the sweep marks walls in most of the corpus", () => {
    const marks = FILES.map((f) => marked(readFileSync(join(REPO_ROOT, f), "utf8")).clauses.length);
    expect(marks.filter((n) => n > 0).length).toBeGreaterThan(FILES.length / 2);
  });
});
