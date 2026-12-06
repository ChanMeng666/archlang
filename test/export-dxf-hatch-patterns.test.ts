/**
 * DXF pattern hatches (card RM4.3b). Every non-solid HATCH carries its pattern's definition lines
 * (78 and 53/43/44/45/46/79/49), so a reader with no pattern library draws it; its coarsest line
 * family repeats exactly where the SVG pattern's tile does (the scale, 41, read from the same
 * `hatchGap` the SVG uses and the definition's own spacing); and it carries its own lineweight
 * (370), the pen the SVG strokes the pattern with, on paper. A solid fill carries none of these.
 */

import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { DXF_LINEWEIGHTS, dxfLineweight, toDxf } from "../src/export/dxf.js";
import {
  dxfPatternDef,
  dxfPatternLines,
  dxfPatternName,
  dxfPatternScale,
  FLOOR_PATTERNS,
  GROUND_MATERIALS,
  type HatchSpec,
  hatchId,
  hatchOf,
  hatchPenMm,
  hatchPeriodMm,
  hatchTileSize,
  isSolidFill,
  KNOWN_MATERIALS,
  patternSpacing,
} from "../src/hatches.js";
import { compile } from "../src/index.js";
import { fmt4 } from "../src/num-format.js";
import { sizesAtScale } from "../src/sheet.js";
import type { World } from "../src/world.js";
import { exampleNames } from "./helpers/corpus.js";
import { dxfEntities } from "./helpers/dxf.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, "..");

type AnyScene = NonNullable<ReturnType<typeof compile>["scene"]>;

/** Every material the hatch library draws with a pattern (all but the solid fill). */
const PATTERNED = [...KNOWN_MATERIALS, ...GROUND_MATERIALS, ...FLOOR_PATTERNS].filter((m) => !isSolidFill(m));

/** The `thin` pen on paper, the one every layer lineweight is read from (`layerPenMm`). */
const PAPER_THIN = sizesAtScale(1, 1).thin;

interface WrittenLine {
  angle: number;
  offset: [number, number];
  dashes: number;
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
  lines: WrittenLine[];
}

/** The HATCH entities of a DXF's ENTITIES section, read by group code. */
function hatchesOf(dxf: string): WrittenHatch[] {
  return dxfEntities(dxf)
    .filter((e) => e.type === "HATCH")
    .map((e) => {
      const h: WrittenHatch = { layer: e.layer, name: "", solid: false, lines: [] };
      let defs = false;
      for (const [c, v] of e.body) {
        const n = Number(v);
        if (defs) {
          const line = h.lines.at(-1);
          if (c === 53) h.lines.push({ angle: n, offset: [Number.NaN, Number.NaN], dashes: 0 });
          else if (c === 45 && line) line.offset[0] = n;
          else if (c === 46 && line) line.offset[1] = n;
          else if (c === 49 && line) line.dashes++;
          else if (c !== 43 && c !== 44 && c !== 79) defs = false;
          if (defs) continue;
        }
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
function across(l: WrittenLine): number {
  const t = (l.angle * Math.PI) / 180;
  return Math.abs(-Math.sin(t) * l.offset[0] + Math.cos(t) * l.offset[1]);
}

/** A written hatch's spacing: its coarsest family's. */
const writtenSpacing = (h: WrittenHatch): number => Math.max(...h.lines.map(across));

/** What a scene's DXF must hold for one hatch the scene fills with. */
interface Fill {
  name: string;
  material: string;
  /** The SVG pattern's repeat in drawing units (a legend swatch's zoom included). */
  spacing: number;
}

/**
 * Every patterned fill a scene draws, with the SVG repeat its DXF hatch must have: the hatch
 * primitives, and each wall's own material (a `status new` wall is drawn solid but keeps its
 * material's hatch in the file).
 */
function fillsOf(scene: AnyScene): Fill[] {
  const out: Fill[] = [];
  const add = (spec: Pick<HatchSpec, "material" | "scale">, zoom = 1): void => {
    if (isSolidFill(spec.material)) return;
    const spacing = hatchPeriodMm(spec, scene.sizes.hatchGap) * zoom;
    out.push({ name: dxfPatternName(spec.material), material: spec.material, spacing });
  };
  for (const n of scene.nodes) if (n.prim.t === "hatch") add(n.prim, n.prim.zoom);
  for (const w of scene.walls ?? []) add(hatchOf(w));
  return out;
}

/** Equal within what four printed decimals allow. */
const near = (a: number, b: number, rel = 1e-5): boolean => Math.abs(a - b) <= 1e-3 + rel * Math.abs(b);

/**
 * Why a DXF's hatches do not hold to the card, one line per fault; empty when they do. Each
 * pattern HATCH: definition lines, as many as its pattern's definition has and as 78 says; a 370
 * the format allows, the pen of a fill of its name; a spacing equal to the SVG repeat of a fill of
 * its name; a scale (41) that is that spacing over the definition's own. A solid HATCH: none of it.
 */
function hatchProblems(dxf: string, fills: readonly Fill[]): string[] {
  const out: string[] = [];
  for (const h of hatchesOf(dxf)) {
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
    if (h.lines.length === 0) out.push(`${at}: no definition lines`);
    if (h.count !== h.lines.length || !mine.some((f) => dxfPatternDef(f.material).length === h.lines.length)) {
      out.push(`${at}: 78 is ${h.count}, ${h.lines.length} lines written`);
    }
    const lw = h.lineweight ?? Number.NaN;
    if (!DXF_LINEWEIGHTS.includes(lw) || !mine.some((f) => dxfLineweight(hatchPenMm(f.material, PAPER_THIN)) === lw)) {
      out.push(`${at}: lineweight ${h.lineweight} is not its pattern pen's`);
    }
    if (h.lines.length === 0) continue;
    const s = writtenSpacing(h);
    if (!mine.some((f) => near(s, f.spacing))) {
      out.push(`${at}: spacing ${s}, the SVG's ${[...new Set(mine.map((f) => f.spacing))].join(" or ")}`);
    }
    const scale = h.scale ?? Number.NaN;
    if (!mine.some((f) => near(scale * patternSpacing(dxfPatternDef(f.material)), s, 5e-4))) {
      out.push(`${at}: scale ${h.scale} is not its spacing over the definition's own`);
    }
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

/** A World over `examples/` (and the showcase plans' own folder), so plans that `import` are covered. */
const worldOver = (dir: string): World => ({
  read: (p) => {
    try {
      return readFileSync(join(dir, p), "utf8");
    } catch {
      return null;
    }
  },
  now: () => new Date(0),
});

const PLANS: Array<[string, string, World]> = [
  ["every pattern", EVERY_PATTERN, worldOver(join(ROOT, "examples"))],
  ...exampleNames().map((f): [string, string, World] => [
    f,
    readFileSync(join(ROOT, "examples", f), "utf8"),
    worldOver(join(ROOT, "examples")),
  ]),
  ...readdirSync(join(ROOT, "examples", "showcase"))
    .filter((f) => f.endsWith(".arch"))
    .sort()
    .map((f): [string, string, World] => [
      `showcase/${f}`,
      readFileSync(join(ROOT, "examples", "showcase", f), "utf8"),
      worldOver(join(ROOT, "examples", "showcase")),
    ]),
];

function scenesOf(src: string, world: World): AnyScene[] {
  const r = compile(src, { noCache: true, world });
  expect(r.errors).toEqual([]);
  return r.pages ? r.pages.map((p) => p.scene) : [r.scene!];
}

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

  it("the checker fails on a hatch with no lines, the wrong spacing, the wrong pen or pattern data on a solid", () => {
    const scene = scenesOf(EVERY_PATTERN, worldOver(join(ROOT, "examples")))[0]!;
    const dxf = toDxf(scene);
    const fills = fillsOf(scene);
    expect(hatchProblems(dxf, fills)).toEqual([]);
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
      expect(hatchProblems(text, fills), name).not.toEqual([]);
    }
  });

  for (const [name, src, world] of PLANS) {
    it(`${name}: every pattern HATCH of every storey carries its definition, the SVG's spacing and its pen`, () => {
      for (const scene of scenesOf(src, world)) {
        const fills = fillsOf(scene);
        for (const dxf of [toDxf(scene), toDxf({ ...scene })]) {
          expect(hatchProblems(dxf, fills), name).toEqual([]);
          // And no fill is lost: every patterned fill the scene draws is a HATCH of its name and spacing.
          const written = hatchesOf(dxf).filter((h) => !h.solid);
          for (const f of fills) {
            expect(
              written.some((h) => h.name === f.name && near(writtenSpacing(h), f.spacing)),
              `${name}: ${f.material} at ${f.spacing}`,
            ).toBe(true);
          }
        }
      }
    });
  }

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
});
