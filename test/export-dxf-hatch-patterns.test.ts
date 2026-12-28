/**
 * DXF pattern hatches (cards RM4.3b, RM4.3e, RM4.3f). A non-solid HATCH carries its pattern's definition
 * lines (78 and 53/43/44/45/46/79/49), so a reader with no pattern library draws it, unless a line
 * would hold a length past the modelling range: then it goes by name and scale alone, which AutoCAD
 * draws from its pattern file and ezdxf and the ODA converter do not draw at all. Each written line is
 * the pattern's definition scaled by 41, turned by 52 and laid from the fill's origin, moved to where
 * the SVG tile draws its first line (decking and paving start half a repeat in); the coarsest
 * line family repeats exactly where the SVG pattern does (the scale read from the same `hatchGap` and
 * period the SVG draws with, over the definition's own spacing), or every `k`th time, `k` the smallest
 * whole number with which the hatch draws at most `MAX_HATCH_SEGMENTS` short lines (card RM4.3e: the
 * most Autodesk Viewer takes, halved); and it carries its own lineweight (370), the pen the SVG strokes
 * the pattern with, on paper, or the hairline for a pattern the SVG draws with dots alone. A solid fill
 * carries none of these, and no written length leaves the modelling range.
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DXF_LINEWEIGHTS, dxfLineweight, toDxf } from "../src/export/dxf.js";
import {
  dxfPatternDef,
  dxfPatternLines,
  dxfPatternPhase,
  dxfPatternScale,
  hatchSegments,
  MAX_HATCH_SEGMENTS,
  patternSpacing,
} from "../src/export/dxf-patterns.js";
import {
  FLOOR_PATTERNS,
  GROUND_MATERIALS,
  type HatchSpec,
  hatchId,
  hatchOf,
  hatchPattern,
  hatchTileSize,
  KNOWN_MATERIALS,
} from "../src/hatches.js";
import { dxfPatternName, hatchHairlineMm, hatchPenMm, hatchPeriodMm, isSolidFill } from "../src/export/hatch-facts.js";
import { compile } from "../src/index.js";
import { fmt4, MODEL_RANGE_MM } from "../src/num-format.js";
import type { Point } from "../src/ast.js";
import type { CadTurn, SceneNode, ScenePart } from "../src/scene.js";
import { sizesAtScale } from "../src/sheet.js";
import type { World } from "../src/world.js";
import { exampleNames } from "./helpers/corpus.js";
import { dxfEntities } from "./helpers/dxf.js";
import { SHOWCASE_PLANS } from "./helpers/showcase-plans.js";
import { worldFor } from "./helpers/world.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

type AnyScene = NonNullable<ReturnType<typeof compile>["scene"]>;

/** Every material the hatch library draws with a pattern (all but the solid fill). */
const PATTERNED = [...KNOWN_MATERIALS, ...GROUND_MATERIALS, ...FLOOR_PATTERNS].filter((m) => !isSolidFill(m));

/** The `thin` pen on paper, the one every layer lineweight is read from (`layerPenMm`). */
const PAPER_THIN = sizesAtScale(1, 1).thin;

/** One definition line as written: 53, 43/44, 45/46 and every 49. */
interface Line {
  angle: number;
  base: [number, number];
  offset: [number, number];
  dashes: number[];
}

/** A HATCH entity as written: its pattern name, fill flag, 370, 41, 52, 78 and definition lines. */
interface WrittenHatch {
  layer: string;
  name: string;
  solid: boolean;
  lineweight?: number;
  scale?: number;
  angle?: number;
  count?: number;
  lines: Line[];
  /** The boundary's vertices, every loop, as written (10/20 after the path count, 91). */
  loops: Point[][];
}

/** The HATCH entities of a DXF section (ENTITIES, or BLOCKS for those inside a block), by group code. */
function hatchesOf(dxf: string, section = "ENTITIES"): WrittenHatch[] {
  return dxfEntities(dxf, section)
    .filter((e) => e.type === "HATCH")
    .map((e) => {
      const h: WrittenHatch = { layer: e.layer, name: "", solid: false, lines: [], loops: [] };
      let defs = false;
      let paths = false;
      for (const [c, v] of e.body) {
        const n = Number(v);
        if (defs) {
          const line = h.lines.at(-1);
          if (c === 53)
            h.lines.push({ angle: n, base: [Number.NaN, Number.NaN], offset: [Number.NaN, Number.NaN], dashes: [] });
          else if (c === 43 && line) line.base[0] = n;
          else if (c === 44 && line) line.base[1] = n;
          else if (c === 45 && line) line.offset[0] = n;
          else if (c === 46 && line) line.offset[1] = n;
          else if (c === 49 && line) line.dashes.push(n);
          else if (c !== 79) defs = false;
          if (defs) continue;
        }
        if (c === 91) paths = true;
        else if (c === 75) paths = false;
        else if (paths && c === 93) h.loops.push([]);
        else if (paths && c === 10) h.loops.at(-1)!.push({ x: n, y: Number.NaN });
        else if (paths && c === 20) h.loops.at(-1)!.at(-1)!.y = n;
        if (c === 2) h.name = v;
        else if (c === 70) h.solid = n === 1;
        else if (c === 370) h.lineweight = n;
        else if (c === 41) h.scale = n;
        else if (c === 52) h.angle = n;
        else if (c === 78) {
          h.count = n;
          defs = true;
        }
      }
      return h;
    });
}

/** The distance between neighbouring lines of a written family, measured across them. */
function across(l: Line): number {
  const t = (l.angle * Math.PI) / 180;
  return Math.abs(-Math.sin(t) * l.offset[0] + Math.cos(t) * l.offset[1]);
}

/** A written hatch's spacing: its coarsest family's. */
const writtenSpacing = (h: WrittenHatch): number => Math.max(...h.lines.map(across));

/** A patterned fill a scene draws, and what its DXF hatch must hold. */
interface Fill {
  name: string;
  material: string;
  /** The SVG pattern's repeat in drawing units (a legend swatch's zoom included). */
  spacing: number;
  /** The DXF pattern scale that repeat asks for. */
  scale: number;
  /** The file's turn, degrees counter-clockwise (the SVG turns clockwise on screen). */
  turn: number;
  /** The pattern origin in the file's y-up axes. */
  origin: [number, number];
}

const norm = (deg: number): number => ((deg % 360) + 360) % 360;

/**
 * The pen a pattern HATCH's lines print at, read off the SVG builder's markup: its stroke pen, or the
 * hairline when it strokes nothing (dots alone).
 */
function svgPatternPenMm(material: string, thin: number): number {
  const tile = hatchPattern({ material, scale: 1, angle: 0 }, { fmt: String, gap: 1, thin, base: "", line: "" });
  return tile.includes("stroke-width") ? hatchPenMm(material, thin) : hatchHairlineMm(thin);
}

function fillOf(spec: Pick<HatchSpec, "material" | "scale" | "angle">, gap: number, zoom = 1, origin?: Point): Fill {
  const at = origin ?? { x: 0, y: 0 };
  const phase = dxfPatternPhase(spec, gap, zoom);
  const spacing = hatchPeriodMm(spec, gap) * zoom;
  return {
    name: dxfPatternName(spec.material),
    material: spec.material,
    spacing,
    scale: spacing / patternSpacing(dxfPatternDef(spec.material)),
    turn: norm(-spec.angle),
    origin: [at.x + phase.x, -(at.y + phase.y)],
  };
}

/**
 * Every patterned fill a scene draws: the hatch primitives (a legend swatch's `origin` and `zoom`
 * included), and each wall's own material (a `status new` wall is drawn solid but keeps its
 * material's hatch in the file).
 */
function fillsOf(scene: AnyScene): Fill[] {
  const gap = scene.sizes.hatchGap;
  const out: Fill[] = [];
  for (const n of scene.nodes) {
    if (n.prim.t === "hatch" && !isSolidFill(n.prim.material))
      out.push(fillOf(n.prim, gap, n.prim.zoom, n.prim.origin));
  }
  for (const w of scene.walls ?? []) if (!isSolidFill(w.material)) out.push(fillOf(hatchOf(w), gap));
  return out;
}

const rot = (deg: number, x: number, y: number): [number, number] => {
  const t = (deg * Math.PI) / 180;
  return [x * Math.cos(t) - y * Math.sin(t), x * Math.sin(t) + y * Math.cos(t)];
};

/**
 * The lines a fill's HATCH must hold, from the raw definition and nothing the writer computes: each
 * row `[a, x, y, dx, dy, ...dashes]` scaled by the fill's scale, turned by its turn about the pattern
 * origin, the offset taken in the drawing's axes (`dx` along the line, `dy` across it), then put into
 * a block's frame when the hatch stands in one.
 */
function expectedLines(f: Fill, frame?: { at: Point; turn: CadTurn }): Line[] {
  return dxfPatternDef(f.material).map(([a, x, y, dx, dy, ...dashes]) => {
    const angle = norm(a! + f.turn);
    const b = rot(f.turn, x! * f.scale, y! * f.scale);
    let base: [number, number] = [f.origin[0] + b[0], f.origin[1] + b[1]];
    let offset = rot(angle, dx! * f.scale, dy! * f.scale);
    let lineAngle = angle;
    if (frame) {
      base = rot(-frame.turn, base[0] - frame.at.x, base[1] + frame.at.y);
      offset = rot(-frame.turn, offset[0], offset[1]);
      lineAngle = norm(angle - frame.turn);
    }
    return { angle: lineAngle, base, offset, dashes: dashes.map((d) => d * f.scale) };
  });
}

/** Equal within what four printed decimals allow. */
const near = (a: number, b: number, rel = 1e-9): boolean => Math.abs(a - b) <= 2e-4 + rel * Math.abs(b);
const nearAngle = (a: number, b: number): boolean => Math.abs(((a - b + 540) % 360) - 180) <= 2e-4;
const inRange = (v: number): boolean => Math.abs(v) <= MODEL_RANGE_MM;

/** `f` with its repeat `k` times the SVG's. */
const times = (f: Fill, k: number): Fill => ({ ...f, scale: f.scale * k, spacing: f.spacing * k });

/**
 * The short lines `f`'s hatch draws over `h`'s boundary with its repeat `k` times the SVG's, counted
 * on the definition (not on what was written), in the frame the boundary is written in.
 */
const segmentsAt = (h: WrittenHatch, f: Fill, k: number, frame?: { at: Point; turn: CadTurn }): number => {
  // As the file prints them: four decimals on the angle, the offset and every dash.
  const printed = (v: number): number => Number(fmt4(v));
  const lines = expectedLines(times(f, k), frame).map((l) => ({
    angle: printed(l.angle),
    base: l.base,
    offset: [printed(l.offset[0]), printed(l.offset[1])] as const,
    dashes: l.dashes.map(printed),
  }));
  return hatchSegments(lines, h.loops);
};

/**
 * Why a written hatch is not `f`'s, or null when it is (lines, 78, 41, 52 and 370). Its repeat is the
 * SVG's times `k`, the smallest whole number with which it draws at most `MAX_HATCH_SEGMENTS` short
 * lines (card RM4.3e): 1 for every hatch a web viewer takes as it is.
 */
function mismatch(h: WrittenHatch, f: Fill, frame?: { at: Point; turn: CadTurn }): string | null {
  if (h.name !== f.name) return "another pattern";
  const k = Math.round((h.scale ?? Number.NaN) / f.scale);
  if (!(k >= 1) || !near(h.scale!, f.scale * k, 1e-6)) return `scale ${h.scale}, not a whole multiple of ${f.scale}`;
  if (segmentsAt(h, f, k, frame) > MAX_HATCH_SEGMENTS) {
    return `${Math.round(segmentsAt(h, f, k, frame))} short lines at ${k} × the SVG's repeat, past ${MAX_HATCH_SEGMENTS}`;
  }
  if (k > 1 && segmentsAt(h, f, k - 1, frame) <= MAX_HATCH_SEGMENTS)
    return `${k} × the SVG's repeat, ${k - 1} would do`;
  return sameHatch(h, times(f, k), frame);
}

/** Why a written hatch is not `f`'s at `f`'s own scale, or null when it is. */
function sameHatch(h: WrittenHatch, f: Fill, frame?: { at: Point; turn: CadTurn }): string | null {
  const lw = h.lineweight ?? Number.NaN;
  if (!DXF_LINEWEIGHTS.includes(lw) || dxfLineweight(svgPatternPenMm(f.material, PAPER_THIN)) !== lw) {
    return `lineweight ${h.lineweight}, its pen's ${dxfLineweight(svgPatternPenMm(f.material, PAPER_THIN))}`;
  }
  if (!nearAngle(h.angle ?? Number.NaN, norm(f.turn - (frame?.turn ?? 0)))) return `angle ${h.angle}`;
  if (!near(h.scale ?? Number.NaN, f.scale, 1e-6)) return `scale ${h.scale}, not ${f.scale}`;
  const want = expectedLines(f, frame);
  const fits = want.every((l) => [...l.base, ...l.offset, ...l.dashes].every(inRange));
  if (h.count !== h.lines.length) return `78 is ${h.count}, ${h.lines.length} lines written`;
  if (!fits) return h.lines.length === 0 ? null : "a line leaves the modelling range and was still written";
  if (h.lines.length !== want.length) return `${h.lines.length} lines, the definition has ${want.length}`;
  for (let i = 0; i < want.length; i++) {
    const w = want[i]!;
    const g = h.lines[i]!;
    const same =
      nearAngle(g.angle, w.angle) &&
      g.base.every((v, k) => near(v, w.base[k]!)) &&
      g.offset.every((v, k) => near(v, w.offset[k]!)) &&
      g.dashes.length === w.dashes.length &&
      g.dashes.every((v, k) => near(v, w.dashes[k]!));
    if (!same) return `line ${i} is ${JSON.stringify(g)}, the definition gives ${JSON.stringify(w)}`;
  }
  if (!near(writtenSpacing(h), f.spacing, 1e-6)) return `spacing ${writtenSpacing(h)}, the SVG's ${f.spacing}`;
  return null;
}

/**
 * Why a DXF's hatches do not hold to the card, one line per fault; empty when they do. Each pattern
 * HATCH must be one of the scene's fills of its name (matched by material and period, not by name:
 * `AR-SAND` serves `sand` and `tarmac` at different repeats), line for line. A solid HATCH carries
 * no pattern data.
 */
function hatchProblems(hatches: readonly WrittenHatch[], fills: readonly Fill[]): string[] {
  const out: string[] = [];
  for (const h of hatches) {
    const at = `${h.layer} ${h.name}`;
    if (h.solid) {
      if (h.lineweight !== undefined || h.count !== undefined || h.scale !== undefined) {
        out.push(`${at}: a solid fill carries pattern data`);
      }
      continue;
    }
    const mine = fills.filter((f) => f.name === h.name);
    if (mine.length === 0) {
      out.push(`${at}: no fill of the scene names this pattern`);
      continue;
    }
    // One matching fill proves this hatch. On failure still report every mismatch.
    const why: string[] = [];
    const matched = mine.some((f) => {
      const problem = mismatch(h, f);
      if (problem === null) return true;
      why.push(problem);
      return false;
    });
    if (!matched) out.push(`${at}: ${why.join(" | ")}`);
  }
  return out;
}

/** Every material, a wall material turned and scaled, a legend (its swatches re-frame the ground tiles). */
const EVERY_PATTERN = `plan "Patterns" {
  paper A2 landscape
  scale 1:100
  wall id=shell exterior thickness 300 material concrete { (0,0) (12000,0) (12000,8000) (0,8000) close }
  wall id=p1 partition thickness 150 { (3000,0) (3000,8000) }
  wall id=p2 partition thickness 150 material brick scale 1.5 angle 30 { (6000,0) (6000,8000) }
  wall id=p3 partition thickness 150 material insulation angle 90 { (9000,0) (9000,8000) }
  wall id=p4 partition thickness 150 material tile { (0,4000) (3000,4000) }
  wall id=p5 partition thickness 150 material poche scale 2 angle 15 { (3000,4000) (6000,4000) }
  wall id=p6 partition thickness 150 material none { (6000,4000) (9000,4000) }
  room id=r1 at (0,0) size 3000x4000 label "Tile" floor tile
  room id=r2 at (3000,0) size 3000x4000 label "Paving" floor paving
  room id=r3 at (6000,0) size 3000x4000 label "Deck" floor deck
  room id=r4 at (9000,0) size 3000x4000 label "Concrete" floor concrete
  room id=r5 at (0,4000) size 3000x4000 label "Timber" floor timber
  room id=r6 at (3000,4000) size 3000x4000 label "Carpet" floor carpeting
  room id=r7 at (6000,4000) size 3000x4000 label "Stone" floor stone
  outdoor lawn at (-6000,-6000) size 2000x2000
  outdoor planting at (-4000,-6000) size 2000x2000
  outdoor paving at (-2000,-6000) size 2000x2000
  outdoor deck at (0,-6000) size 2000x2000
  outdoor gravel at (2000,-6000) size 2000x2000
  outdoor water at (4000,-6000) size 2000x2000
  outdoor driveway at (6000,-6000) size 2000x2000
  outdoor sand at (8000,-6000) size 2000x2000
  outdoor soil at (10000,-6000) size 2000x2000
  legend
}`;

/** No paper, and ground twenty kilometres across: `GRAVEL`'s longest gap is about 31 of its tiles. */
const HUGE_GRAVEL = `plan "Quarry" {
  outdoor gravel at (0,0) size 20000000x20000000
  outdoor sand at (0,20000000) size 20000000x1000000
}`;

/** Every shipped plan, each with a World over its own folder so the plans that `import` are covered. */
const PLANS: Array<[string, string, World]> = [
  ["every pattern", EVERY_PATTERN, worldFor(join(ROOT, "examples"))],
  ["huge gravel", HUGE_GRAVEL, worldFor(join(ROOT, "examples"))],
  ...exampleNames().map((f): [string, string, World] => [
    f,
    readFileSync(join(ROOT, "examples", f), "utf8"),
    worldFor(join(ROOT, "examples")),
  ]),
  ...SHOWCASE_PLANS.map((p): [string, string, World] => [
    p,
    readFileSync(join(ROOT, p), "utf8"),
    worldFor(dirname(join(ROOT, p))),
  ]),
];

function scenesOf(src: string, world: World): AnyScene[] {
  const r = compile(src, { noCache: true, world });
  expect(r.errors).toEqual([]);
  return r.pages ? r.pages.map((p) => p.scene) : [r.scene!];
}

const everyScene = (): AnyScene => scenesOf(EVERY_PATTERN, worldFor(join(ROOT, "examples")))[0]!;

describe("DXF pattern hatches: definition lines, the SVG's spacing, the pattern pen", () => {
  it("every patterned material names a standard pattern whose definition is held, with a spacing", () => {
    for (const m of PATTERNED) {
      const def = dxfPatternDef(m);
      expect(def.length, m).toBeGreaterThan(0);
      expect(patternSpacing(def), m).toBeGreaterThan(0);
      for (const line of def) expect(line.length, `${m} ${line.join(",")}`).toBeGreaterThanOrEqual(5);
    }
    expect(dxfPatternDef("none")).toEqual([]);
    // Read off the definition, not retyped: ANSI31 is `45, 0,0, 0,.125` in inches, 3.175 mm.
    expect(patternSpacing(dxfPatternDef("poche"))).toBe(3.175);
  });

  it("the period is the SVG builder's own: its drawn tile is a whole number of periods", () => {
    for (const m of PATTERNED) {
      for (const scale of [1, 2.5]) {
        const gap = 7;
        // `hatchTileSize` reads the tile off the markup the SVG builder emits, through an exact formatter.
        const tile = hatchTileSize({ material: m, scale, angle: 0 }, gap);
        const period = hatchPeriodMm({ material: m, scale }, gap);
        const n = tile.h / period;
        expect(
          Math.abs(n - Math.round(n)),
          `${m} scale ${scale}: tile height ${tile.h}, period ${period}`,
        ).toBeLessThan(1e-9);
        expect(Math.round(n), m).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it("the SVG strokes each pattern with the pen its DXF hatch's lineweight is read from", () => {
    const r = compile(EVERY_PATTERN, { noCache: true });
    const scene = r.scene!;
    const svg = r.svg;
    let checked = 0;
    for (const spec of scene.hatches) {
      if (isSolidFill(spec.material)) continue;
      const at = svg.indexOf(`<pattern id="${hatchId(spec)}"`);
      expect(at, hatchId(spec)).toBeGreaterThanOrEqual(0);
      const body = svg.slice(at, svg.indexOf("</pattern>", at));
      const sw = /stroke-width="([^"]+)"/.exec(body);
      if (!sw) continue; // a dot pattern strokes nothing; its dots are sized from the pen
      expect(Number(sw[1]), spec.material).toBeCloseTo(hatchPenMm(spec.material, scene.sizes.thin), 2);
      checked++;
    }
    expect(checked).toBeGreaterThan(5);
  });

  it("the checker fails on a hatch with wrong lines, spacing, dashes, origin, pen or a solid with pattern data", () => {
    const scene = everyScene();
    const dxf = toDxf(scene);
    const fills = fillsOf(scene);
    expect(hatchProblems(hatchesOf(dxf), fills)).toEqual([]);
    // A legend swatch's re-framed ground hatch: its lines do not start at the plan origin.
    const swatch = /\n53\n[^\n]+\n43\n(-?[1-9][^\n]*)\n44\n/.exec(dxf);
    expect(swatch, "a hatch laid from a swatch origin").not.toBeNull();
    const plants: Array<[string, string]> = [
      [
        "no definition lines",
        dxf.replace(/\n78\n1\n53\n[^\n]+\n43\n[^\n]+\n44\n[^\n]+\n45\n[^\n]+\n46\n[^\n]+\n79\n0\n/, "\n78\n0\n"),
      ],
      [
        "a wider spacing",
        dxf.replace(
          /(\n78\n1\n53\n[^\n]+\n43\n[^\n]+\n44\n[^\n]+\n45\n[^\n]+\n46\n)([^\n]+)\n/,
          (_m, a: string, v: string) => `${a}${Number(v) * 1.01}\n`,
        ),
      ],
      ["an unscaled dash", dxf.replace(/\n79\n2\n49\n[^\n]+\n/, "\n79\n2\n49\n3.175\n")],
      ["a base point moved", dxf.replace(swatch![0], swatch![0].replace(`\n43\n${swatch![1]}\n`, "\n43\n0\n"))],
      [
        "the layer's pen",
        dxf.replace(/(\n0\nHATCH\n5\n[0-9A-F]+\n330\n[0-9A-F]+\n100\nAcDbEntity\n8\n[^\n]+\n370\n)\d+\n/, "$150\n"),
      ],
      ["a scale of 1", dxf.replace(/(\n52\n[^\n]+\n41\n)[^\n]+\n/, "$11\n")],
      [
        "a solid with a pen",
        dxf.replace(
          /(\n0\nHATCH\n5\n[0-9A-F]+\n330\n[0-9A-F]+\n100\nAcDbEntity\n8\n[^\n]+\n)(100\nAcDbHatch\n(?:[^\n]+\n){13}SOLID\n)/,
          "$1370\n13\n$2",
        ),
      ],
    ];
    for (const [name, text] of plants) {
      expect(text, name).not.toBe(dxf);
      expect(hatchProblems(hatchesOf(text), fills), name).not.toEqual([]);
    }
  });

  for (const [name, src, world] of PLANS) {
    it(`${name}: every pattern HATCH of every storey is its fill's definition, at the SVG's spacing, with its pen`, () => {
      for (const scene of scenesOf(src, world)) {
        const fills = fillsOf(scene);
        for (const dxf of [toDxf(scene), toDxf({ ...scene })]) {
          const hatches = hatchesOf(dxf);
          expect(hatchProblems(hatches, fills), name).toEqual([]);
          // And no fill is lost: every patterned fill the scene draws is a HATCH holding its lines.
          const written = hatches.filter((h) => !h.solid);
          for (const f of fills) {
            expect(
              written.some((h) => mismatch(h, f) === null),
              `${name}: ${f.material} at ${f.spacing}`,
            ).toBe(true);
          }
        }
      }
    });
  }

  it("no length a HATCH writes leaves the modelling range: a line that would is written by name and scale alone", () => {
    const scene = scenesOf(HUGE_GRAVEL, worldFor(join(ROOT, "examples")))[0]!;
    const dxf = toDxf(scene);
    const gravel = hatchesOf(dxf).find((h) => h.name === "GRAVEL")!;
    // Its definition at this scale would write a gap of about 4e7 mm, past the 2^25 mm range.
    const f = fillsOf(scene).find((x) => x.material === "gravel")!;
    const want = expectedLines(f).flatMap((l) => [...l.base, ...l.offset, ...l.dashes]);
    expect(want.some((v) => !inRange(v))).toBe(true);
    expect(gravel.count).toBe(0);
    expect(gravel.lines).toEqual([]);
    // By name and scale alone, the scale still the SVG's repeat times the smallest k within the bound.
    expect(mismatch(gravel, f)).toBeNull();
    // Sand's definition still fits, so its lines are written.
    expect(hatchesOf(dxf).find((h) => h.name === "AR-SAND")!.lines.length).toBe(4);
    // Every number in every HATCH is in range.
    for (const e of dxfEntities(dxf).filter((x) => x.type === "HATCH")) {
      for (const [c, v] of e.body)
        if ([41, 43, 44, 45, 46, 49].includes(c))
          expect(Math.abs(Number(v)), `${c}`).toBeLessThanOrEqual(MODEL_RANGE_MM);
    }
  });

  it("anchors and shrinks the lawn tile only in its legend swatch", () => {
    const { scene, errors } = compile(`plan "Grass" {
  paper A3 landscape
  scale 1:100
  outdoor lawn at (0,0) size 6000x4000
  legend
}`);
    expect(errors).toEqual([]);
    const hatches = hatchesOf(toDxf(scene!));
    expect(hatches.map((h) => [h.layer, h.name])).toEqual([
      ["L-PLNT", "GRASS"],
      ["A-ANNO", "GRASS"],
    ]);
    // At 1:100 the lawn repeats every 720 mm. The swatch centres a 0.32 × 720
    // tile on (-16250,14790), so the anchor lies 115.2 mm up and left of it.
    // GRASS repeats every 25.4 mm at unit scale, with a 4.7625 mm first dash.
    const [lawn, swatch] = hatches;
    expect(lawn!.scale).toBe(28.3465);
    expect(lawn!.lines[0]).toMatchObject({ base: [0, 0], dashes: [135, -883.2338] });
    expect(swatch!.scale).toBe(9.0709);
    expect(swatch!.lines[0]).toMatchObject({
      base: [-16365.2, -14674.8],
      offset: [-162.9174, 162.9174],
      dashes: [43.2, -282.6348],
    });
  });

  it("a hatch inside a block is written in the block's frame: turned, and its origin moved with it", () => {
    const base = compile(`plan "B" { wall w thickness 200 { (0,0) (4000,0) } }`, { noCache: true }).scene!;
    const template = base.nodes.find((n) => n.prim.t === "hatch")!;
    const prim = { ...template.prim, material: "brick", scale: 1, angle: 30, origin: { x: 500, y: 300 }, zoom: 0.5 };
    const node = { ...template, prim } as SceneNode;
    const frame = { at: { x: 1000, y: 2000 }, turn: 90 as CadTurn };
    const scene = { ...base, walls: undefined, nodes: [...base.nodes, node] };
    const part: ScenePart = {
      t: "block",
      name: "TEST-HATCH",
      at: frame.at,
      turn: frame.turn,
      from: base.nodes.length,
      to: base.nodes.length + 1,
    };
    Object.defineProperty(scene, "parts", { value: [part] });
    const dxf = toDxf(scene);
    const inBlock = hatchesOf(dxf, "BLOCKS");
    expect(inBlock).toHaveLength(1);
    const f = fillOf(prim, base.sizes.hatchGap, 0.5, prim.origin);
    expect(mismatch(inBlock[0]!, f, frame)).toBeNull();
    // Read in the plan's frame instead, it is not the definition: the frame matters.
    expect(mismatch(inBlock[0]!, f)).not.toBeNull();
  });

  it("a turned material turns the other way in the file: the SVG turns clockwise on screen, the DXF's y is up", () => {
    const one = (clause: string): WrittenHatch =>
      hatchesOf(toDxf(compile(`plan "T" { wall w thickness 400${clause} { (0,0) (4000,0) } }`).scene!))[0]!;
    // Poché's SVG lines are vertical in a tile turned 45° clockwise, so ANSI31's 45° lines on the
    // y-up file; `angle 30` turns the tile 30° further clockwise: 15° in the file, hatch angle 330.
    const plain = one("");
    expect(plain.angle).toBe(0);
    expect(plain.lines.map((l) => l.angle)).toEqual([45]);
    const turned = one(" material poche angle 30");
    expect(turned.angle).toBe(330);
    expect(turned.lines.map((l) => l.angle)).toEqual([15]);
  });

  it("writes the lines AutoCAD does: the definition scaled by 41 and turned by 52, offsets in the drawing's axes", () => {
    const scale = dxfPatternScale({ material: "brick", scale: 1 }, 10);
    // ANSI32 repeats every 9.525 mm; the brick tile is 1.4 modules high: 14 mm at a 10 mm module.
    expect(scale * 9.525).toBeCloseTo(14, 12);
    const lines = dxfPatternLines("brick", scale, 90);
    expect(lines.map((l) => l.angle)).toEqual([135, 135]);
    // The second line's base (0.1768 in along x) turns a quarter turn with the family.
    expect(fmt4(lines[1]!.base[0])).toBe("0");
    expect(Number(fmt4(lines[1]!.base[1]))).toBeCloseTo(4.490128 * scale, 3);
    // Its offset is 14 mm across a 135° line: (-sin 135°, cos 135°) x 14.
    expect(lines[0]!.offset[0]).toBeCloseTo(-Math.SQRT1_2 * 14, 9);
    expect(lines[0]!.offset[1]).toBeCloseTo(-Math.SQRT1_2 * 14, 9);
  });

  it("counts the short lines a hatch draws: its families across the boundary, the dashes along each", () => {
    const square = [
      [
        { x: 0, y: 0 },
        { x: 1000, y: 0 },
        { x: 1000, y: 1000 },
        { x: 0, y: 1000 },
      ],
    ];
    // ANSI31 at scale 1: one continuous 45° family 3.175 mm apart, across the square's diagonal.
    const poche = dxfPatternLines("poche", 1, 0);
    expect(hatchSegments(poche, square)).toBeCloseTo((1000 * Math.SQRT2) / 3.175, 9);
    // A dashed family: one dash in each 406.4 mm period (a dash and a gap), the gap draws nothing.
    const dashed = [{ angle: 0, base: [0, 0] as const, offset: [0, 10] as const, dashes: [203.2, -203.2] }];
    expect(hatchSegments(dashed, square)).toBeCloseTo((1000 / 10) * (1000 / 406.4), 9);
    // A dot is drawn; a family shorter than one period still draws one.
    const dots = [{ angle: 0, base: [0, 0] as const, offset: [0, 10] as const, dashes: [0, -5000] }];
    expect(hatchSegments(dots, square)).toBeCloseTo(100, 9);
    expect(hatchSegments(poche, [])).toBe(0);
    // Lines no distance apart (a pattern too fine to print) are without number, never none.
    const flat = [{ angle: 0, base: [0, 0] as const, offset: [5, 0] as const, dashes: [] }];
    expect(hatchSegments(flat, square)).toBe(Number.POSITIVE_INFINITY);
  });

  it("a hatch past the bound is scaled by the smallest whole number; the checker fails on k = 1 and on k + 1", () => {
    // A stone floor fifty metres square on a sheet at 1:100, so the hatch module is the sheet's (with no
    // paper it grows with the drawing): far more than a web viewer takes at the SVG's repeat.
    const scene = compile(
      `plan "Hall" {
  paper A0 landscape
  scale 1:100
  wall id=w exterior thickness 300 { (0,0) (50000,0) (50000,50000) (0,50000) close }
  room id=r at (0,0) size 50000x50000 label "Hall" floor stone
}`,
      { noCache: true },
    ).scene!;
    const dxf = toDxf(scene);
    const fills = fillsOf(scene);
    const hatches = hatchesOf(dxf);
    expect(hatchProblems(hatches, fills)).toEqual([]);
    const stone = hatches.find((h) => h.name === "AR-RSHKE")!;
    const f = fills.find((x) => x.material === "stone")!;
    const k = Math.round(stone.scale! / f.scale);
    expect(k).toBeGreaterThan(1);
    expect(segmentsAt(stone, f, 1)).toBeGreaterThan(MAX_HATCH_SEGMENTS);
    expect(segmentsAt(stone, f, k)).toBeLessThanOrEqual(MAX_HATCH_SEGMENTS);
    expect(writtenSpacing(stone)).toBeCloseTo(f.spacing * k, 3);
    // The writer's own HATCH, rescaled by `by`: its scale (41) and every length of its lines.
    const rescaled = (by: number): string => {
      const lines = dxf.split("\n");
      const at = lines.findIndex((v, i) => v === "AR-RSHKE" && lines[i - 1] === "2");
      for (let i = at + 1; i + 1 < lines.length && lines[i] !== "0"; i += 2) {
        if (["41", "43", "44", "45", "46", "49"].includes(lines[i]!)) lines[i + 1] = fmt4(Number(lines[i + 1]) * by);
      }
      return lines.join("\n");
    };
    for (const [name, text] of [
      ["the SVG's repeat, past the bound", rescaled(1 / k)],
      ["one step sparser than needed", rescaled((k + 1) / k)],
    ] as const) {
      expect(text, name).not.toBe(dxf);
      expect(hatchProblems(hatchesOf(text), fills), name).not.toEqual([]);
    }
  });

  it("the density search returns for a pattern scaled down past what a double counts in whole numbers", () => {
    // A brick wall at scale 1e-19 asks for a k near 1e16, past 2^53: the halving search still stops.
    const scene = compile(
      `plan "T" { wall id=w exterior thickness 200 material brick scale 0.0000000000000000001 { (0,0) (3000,0) } }`,
      { noCache: true },
    ).scene!;
    const brick = hatchesOf(toDxf(scene)).find((h) => h.name === "ANSI32")!;
    const f = fillsOf(scene).find((x) => x.material === "brick")!;
    // Its k (read back through four printed decimals, so to about 0.1 %) is past 2^53, within the bound,
    // and half of it is not.
    const k = brick.scale! / f.scale;
    expect(k).toBeGreaterThan(2 ** 53);
    expect(segmentsAt(brick, f, k)).toBeLessThanOrEqual(MAX_HATCH_SEGMENTS * 1.01);
    expect(segmentsAt(brick, f, k / 2)).toBeGreaterThan(MAX_HATCH_SEGMENTS);
  });

  it("a k that carries a definition's long gap past the range makes the hatch go by name alone", () => {
    // Gravel thirty kilometres square drawn at 1:1000 on a sheet: k is large, and GRAVEL's longest gap
    // (about 31 tiles) times the scale leaves the modelling range; at k = 1 it would not.
    const src = `plan "Quarry" {
  paper A0 landscape
  scale 1:1000
  outdoor gravel at (0,0) size 30000000x30000000
}`;
    const scene = compile(src, { noCache: true }).scene!;
    const gravel = hatchesOf(toDxf(scene)).find((h) => h.name === "GRAVEL")!;
    const f = fillsOf(scene).find((x) => x.material === "gravel")!;
    expect(
      expectedLines(f)
        .flatMap((l) => [...l.offset, ...l.dashes])
        .every(inRange),
    ).toBe(true);
    expect(gravel.count).toBe(0);
    expect(mismatch(gravel, f)).toBeNull();
    expect(Math.round(gravel.scale! / f.scale)).toBeGreaterThan(1);
  });

  it("keeps wall tile dimensions, ink and rotation in SVG attribute order", () => {
    const base = { fmt: String, gap: 10, thin: 2, base: "white", line: "black" };
    expect(hatchPattern({ material: "poche", scale: 2, angle: -45 }, base)).toBe(
      '<pattern id="poche-s2-an45" patternUnits="userSpaceOnUse" width="20" height="20">' +
        '<rect width="20" height="20" fill="white"/>' +
        '<line x1="0" y1="0" x2="0" y2="20" stroke="black" stroke-width="1.4"/></pattern>',
    );
    expect(hatchPattern({ material: "brick", scale: 1, angle: 30 }, base)).toMatch(
      /^<pattern id="hatch-brick-s1-a30" patternUnits="userSpaceOnUse" width="30" height="14" patternTransform="rotate\(30\)">/,
    );
  });

  it("decking and paving are laid from where the SVG tile draws its lines, turned with it", () => {
    const gap = 10;
    for (const material of ["deck", "paving"]) {
      const period = hatchPeriodMm({ material, scale: 1 }, gap);
      const tile = hatchPattern({ material, scale: 1, angle: 0 }, { fmt: String, gap, thin: 1, base: "", line: "" });
      const at = dxfPatternPhase({ material, scale: 1, angle: 0 }, gap);
      // The SVG draws a full-width horizontal line at the phase's y (a `<line>` or a path's `M0,y L…`).
      const y = String(at.y);
      expect(tile.includes(`y1="${y}"`) || tile.includes(`M0,${y} `) || tile.includes(`"M0,${y}`), material).toBe(true);
      expect(at.y).toBeCloseTo(period / 2, 9);
      // Turned a quarter: the offset turns with the tile (the SVG's `rotate` on a y-down page).
      const turned = dxfPatternPhase({ material, scale: 1, angle: 90 }, gap);
      expect(turned.x).toBeCloseTo(-at.y, 9);
      expect(turned.y).toBeCloseTo(at.x, 9);
    }
    // Paving's vertical joints too.
    const paving = dxfPatternPhase({ material: "paving", scale: 1, angle: 0 }, gap);
    const tile = hatchPattern(
      { material: "paving", scale: 1, angle: 0 },
      { fmt: String, gap, thin: 1, base: "", line: "" },
    );
    expect(tile).toContain(`x1="${paving.x}"`);
    // Every other pattern starts at its corner.
    for (const m of PATTERNED.filter((x) => x !== "deck" && x !== "paving")) {
      expect(dxfPatternPhase({ material: m, scale: 1, angle: 30 }, gap), m).toEqual({ x: 0, y: 0 });
    }
  });

  it("a pattern drawn with dots alone prints its CAD lines at the hairline, not the thin pen", () => {
    const thin = PAPER_THIN;
    const dotted = PATTERNED.filter(
      (m) =>
        !hatchPattern({ material: m, scale: 1, angle: 0 }, { fmt: String, gap: 1, thin, base: "", line: "" }).includes(
          "stroke-width",
        ),
    );
    expect(dotted).toContain("concrete");
    for (const m of dotted) expect(svgPatternPenMm(m, thin), m).toBe(hatchHairlineMm(thin));
    // Concrete's ANSI37 cross-hatch prints at 0.13 mm, finer than a wall's 0.50 mm outline.
    const dxf = toDxf(compile(`plan "C" { wall w thickness 300 material concrete { (0,0) (4000,0) } }`).scene!);
    expect(hatchesOf(dxf).find((h) => h.name === "ANSI37")!.lineweight).toBe(13);
  });
});
