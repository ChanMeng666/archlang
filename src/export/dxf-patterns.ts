/**
 * The DXF side of the hatch library: the standard pattern definitions the materials name, and the
 * arithmetic that writes one into a HATCH entity (scale, turn, definition lines). It lives under
 * `src/export/` with the DXF backend, not in `src/hatches.ts`, so the compiler that every page loads at
 * startup does not carry the table: the playground loads DXF export only when asked
 * (`coreForExport("DXF")`). `src/hatches.ts` keeps what the SVG builders draw with and the DXF reads
 * here: each material's `period` ({@link hatchPeriodMm}), its `pen` and its pattern name.
 */

/*!
 * The pattern definitions in ACAD_ISO_PATTERNS are taken from ezdxf (https://github.com/mozman/ezdxf),
 * `ezdxf/tools/_iso_pattern.py` of ezdxf 1.4.5, which carries this licence:
 *
 * MIT License
 *
 * Copyright (c) 2020 Manfred Moitzi
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */

import type { Point } from "../ast.js";
import {
  dxfPatternName,
  type HatchSpec,
  hatchHairlineMm,
  hatchPattern,
  hatchPenMm,
  hatchPeriodMm,
} from "../hatches.js";
import { fmt4 } from "../num-format.js";

/**
 * One line of a hatch pattern definition, in the `.pat` file's own form and units:
 * `[angle, x, y, dx, dy, ...dashes]`. The family is lines at `angle` degrees through the base point
 * `(x, y)`; each next line is shifted by `dx` along the line and `dy` across it (the offset in the
 * LINE's own axes, as a `.pat` file writes it); `dashes` alternate a dash (positive), a gap
 * (negative) and a dot (0), and an empty list is a continuous line. Lengths in millimetres.
 */
export type PatternLine = readonly number[];

/**
 * The definitions of the predefined DXF patterns the materials name (`HatchMeta.dxfPattern`, `src/hatches.ts`),
 * at scale 1 in the units of `acadiso.pat`, the metric pattern file AutoCAD resolves a pattern name
 * with when the drawing is metric (`$MEASUREMENT` 1, which `src/export/dxf.ts` writes): the
 * `acad.pat` definitions in millimetres (`acad.pat` × 25.4). Every name the materials use is a
 * standard one, so none is invented here.
 *
 * Source: ezdxf (MIT licence above; also in `THIRD-PARTY-NOTICES.md`), `ezdxf/tools/_iso_pattern.py` of
 * ezdxf 1.4.5, whose
 * table holds these patterns "scaled for $MEASUREMENT=1". It stores each offset already turned
 * into the drawing's axes, the way a DXF HATCH writes it; the rows below turn it back into the
 * line's own axes (`dx` along, `dy` across), the `.pat` form, rounded to 1e-6 mm. Simple rows read
 * as their `acad.pat` lines times 25.4 (`ANSI31` is `45, 0,0, 0,.125`, 0.125 in = 3.175 mm).
 *
 * The DXF export writes these lines into each HATCH, scaled and turned as AutoCAD writes them
 * ({@link dxfPatternLines}), so a reader without a pattern library (ezdxf, a web viewer, the ODA
 * converter) draws the same hatch as one that looks the name up.
 */
const ACAD_ISO_PATTERNS: Readonly<Record<string, readonly PatternLine[]>> = {
  ANSI31: [[45, 0, 0, 0, 3.175]],
  ANSI32: [
    [45, 0, 0, 0, 9.525],
    [45, 4.490128, 0, 0, 9.525],
  ],
  ANSI33: [
    [45, 0, 0, 0, 6.35],
    [45, 4.490128, 0, 0, 6.35, 3.175, -1.5875],
  ],
  ANSI37: [
    [45, 0, 0, 0, 3.175],
    [135, 0, 0, 0, 3.175],
  ],
  NET: [
    [0, 0, 0, 0, 3.175],
    [90, 0, 0, 0, 3.175],
  ],
  LINE: [[0, 0, 0, 0, 3.175]],
  DOTS: [[0, 0, 0, 0.79375, 1.5875, 0, -1.5875]],
  CROSS: [
    [0, 0, 0, 6.35, 6.35, 3.175, -9.525],
    [90, 1.5875, -1.5875, 6.35, 6.35, 3.175, -9.525],
  ],
  EARTH: [
    [0, 0, 0, 6.35, 6.35, 6.35, -6.35],
    [0, 0, 2.38125, 6.35, 6.35, 6.35, -6.35],
    [0, 0, 4.7625, 6.35, 6.35, 6.35, -6.35],
    [90, 0.79375, 5.55625, 6.35, 6.35, 6.35, -6.35],
    [90, 3.175, 5.55625, 6.35, 6.35, 6.35, -6.35],
    [90, 5.55625, 5.55625, 6.35, 6.35, 6.35, -6.35],
  ],
  GRASS: [
    [90, 0, 0, 17.960512, 17.960512, 4.7625, -31.158524],
    [45, 0, 0, 0, 25.4, 4.7625, -20.6375],
    [135, 0, 0, 0, 25.4, 4.7625, -20.6375],
  ],
  SWAMP: [
    [0, 0, 0, 12.7, 21.997045, 3.175, -22.225],
    [90, 1.5875, 0, 21.997045, 12.7, 1.5875, -42.40659],
    [90, 1.984375, 0, 21.997045, 12.7, 1.27, -42.72409],
    [90, 1.190625, 0, 21.997045, 12.7, 1.27, -42.72409],
    [60, 2.38125, 0, 12.7, 21.997045, 1.016, -24.384],
    [120, 0.79375, 0, 12.7, 21.997045, 1.016, -24.384],
  ],
  "AR-B816": [
    [0, 0, 0, 0, 203.2],
    [90, 0, 0, 203.2, 203.2, 203.2, -203.2],
  ],
  "AR-HBONE": [
    [45, 0, 0, 101.6, 101.6, 304.8, -101.6],
    [135, 71.842, 71.842, 101.6, -101.6, 304.8, -101.6],
  ],
  "AR-RSHKE": [
    [0, 0, 0, 647.7, 304.8, 152.4, -127, 177.8, -76.2, 228.6, -101.6],
    [0, 152.4, 12.7, 647.7, 304.8, 127, -482.6, 101.6, -152.4],
    [0, 457.2, -19.05, 647.7, 304.8, 76.2, -787.4],
    [90, 0, 0, 304.8, 215.9, 292.1, -927.1],
    [90, 152.4, 0, 304.8, 215.9, 285.75, -933.45],
    [90, 279.4, 0, 304.8, 215.9, 266.7, -952.5],
    [90, 457.2, -19.05, 304.8, 215.9, 292.1, -927.1],
    [90, 533.4, -19.05, 304.8, 215.9, 292.1, -927.1],
    [90, 762, 0, 304.8, 215.9, 279.4, -939.8],
  ],
  "AR-SAND": [
    [37.5, 0, 0, 28.5242, 39.8018, 0, -38.608, 0, -43.18, 0, -41.275],
    [7.5, 0, 0, 53.9242, 65.2018, 0, -20.828, 0, -34.798, 0, -13.335],
    [-32.5, -31.242, 0, 66.6344, 42.6212, 0, -12.7, 0, -45.72, 0, -59.69],
    [-42.5, -31.242, 0, 41.2344, 68.0212, 0, -6.35, 0, -29.972, 0, -34.29],
  ],
  GRAVEL: [
    [228.012788, 18.288, 25.4, 305.850675, 1.887967, 3.417214, -338.304836],
    [184.969741, 16.002, 22.86, -305.854524, 1.100196, 5.864047, -580.540489],
    [132.510447, 10.16, 22.352, -377.594922, 1.56031, 4.134815, -409.347228],
    [267.273689, 0.254, 16.002, -508.633169, 1.208155, 5.340045, -528.664374],
    [292.833654, 0, 10.668, -330.197701, 1.232081, 5.236337, -518.398077],
    [357.273689, 2.032, 5.842, -508.633169, 1.208155, 5.340045, -528.664374],
    [37.69424, 7.366, 5.588, -416.589973, 0.913575, 7.061937, -699.131153],
    [72.255328, 12.954, 9.906, 586.403738, 0.967663, 6.667195, -660.052566],
    [121.429566, 14.986, 16.256, 387.712303, 1.204075, 5.35813, -530.455457],
    [175.236358, 12.192, 20.828, -280.54424, 2.109355, 6.117133, -299.73937],
    [222.397438, 6.096, 21.336, 413.481239, 0.815545, 7.910779, -783.167725],
    [138.814075, 25.4, 15.748, 234.164239, 2.389431, 2.700045, -267.305658],
    [171.469234, 23.368, 17.526, -334.082479, 1.255949, 5.13682, -508.54639],
    [225, 18.288, 18.288, 17.960512, 17.960512, 3.592093, -32.328931],
    [203.198591, 16.51, 21.336, -136.742519, 3.335183, 1.934413, -191.506224],
    [291.801409, 14.732, 20.574, -80.183247, 4.716662, 2.735656, -134.04753],
    [30.963757, 15.748, 18.034, 91.477345, 4.356064, 4.443197, -143.662982],
    [161.565051, 19.558, 20.32, -56.225297, 8.032185, 3.212871, -77.108981],
    [16.38954, 0, 20.574, 265.179911, 1.433405, 4.50088, -445.588267],
    [70.346176, 4.318, 21.844, -297.294468, 1.708589, 3.775989, -373.822157],
    [293.198591, 19.558, 25.4, -136.742519, 3.335183, 3.868801, -189.571836],
    [343.61046, 21.082, 21.844, -265.179911, 1.433405, 4.50088, -445.588267],
    [339.443955, 0, 4.826, -136.750876, 2.972845, 4.340352, -212.677343],
    [294.775141, 4.064, 3.302, -306.904241, 1.774013, 3.636721, -360.035934],
    [66.801409, 19.812, 0, 136.742519, 3.335183, 3.868801, -189.571836],
    [17.354025, 21.336, 3.556, -345.474028, 1.515237, 4.257827, -421.52376],
    [69.443955, 7.366, 0, -136.750876, 2.972845, 2.170176, -214.847519],
    [101.309932, 18.288, 0, 104.608346, 4.98135, 1.295146, -128.21995],
    [165.963757, 18.034, 1.27, -80.085263, 6.160405, 5.236337, -99.490546],
    [186.009006, 12.954, 2.54, -255.263379, 1.329497, 4.85267, -480.413649],
    [303.690068, 15.748, 15.748, -56.35754, 7.044692, 3.663239, -87.917764],
    [353.157227, 17.78, 12.7, 434.776796, 1.008763, 6.395568, -633.160091],
    [60.945396, 24.13, 11.938, -204.766486, 2.467066, 2.615082, -258.893923],
    [90, 25.4, 14.224, 25.4, 25.4, 1.524, -23.876],
    [120.256437, 12.446, 3.302, -204.773185, 1.828332, 3.52867, -349.339408],
    [48.012788, 10.668, 6.35, 305.850675, 1.887967, 6.834429, -334.887622],
    [0, 15.24, 11.43, 25.4, 25.4, 6.604, -18.796],
    [325.304846, 21.844, 11.43, 310.042351, -1.606437, 4.016096, -397.593167],
    [254.054604, 25.146, 9.144, 104.66875, 3.488958, 3.698291, -181.2165],
    [207.645975, 24.13, 5.588, 545.360076, 1.071434, 6.021451, -596.124644],
    [175.426079, 18.796, 2.794, 331.173934, 1.012764, 6.370295, -630.658465],
  ],
};

/** A material's DXF pattern definition ({@link ACAD_ISO_PATTERNS}); empty for the solid fill. */
export function dxfPatternDef(material: string): readonly PatternLine[] {
  return ACAD_ISO_PATTERNS[dxfPatternName(material)] ?? [];
}

/**
 * A pattern definition's own spacing: the distance between neighbouring lines of its coarsest
 * family, the largest `dy` (offset across the line) of its lines. For a plain line hatch it is the
 * line pitch (`ANSI31` 3.175 mm); for a scatter laid on a square lattice (`GRAVEL`, `GRASS`) it is
 * the lattice's side (25.4 mm), the pattern's repeat.
 */
export function patternSpacing(def: readonly PatternLine[]): number {
  let out = 0;
  for (const line of def) out = Math.max(out, Math.abs(line[4]!));
  return out;
}

/**
 * The DXF pattern scale (group 41) of a hatch spec at hatch module `gap`: the SVG pattern's repeat
 * ({@link hatchPeriodMm}, times the legend swatch's `zoom`) over the definition's own spacing
 * ({@link patternSpacing}), so the coarsest line family of the DXF hatch repeats exactly where the
 * SVG tile does. Both lengths are read from their one source; there is no table of spacings.
 */
export function dxfPatternScale(spec: Pick<HatchSpec, "material" | "scale">, gap: number, zoom = 1): number {
  return (hatchPeriodMm(spec, gap) * zoom) / patternSpacing(dxfPatternDef(spec.material));
}

/**
 * The width a pattern HATCH's lines print at (its 370), on paper, from the drawing's `thin` pen: the
 * pen the SVG strokes the pattern with. A pattern the SVG draws with dots alone (`concrete`'s speckle)
 * strokes nothing to match, and its DXF pattern is lines (`ANSI37`'s cross-hatch): those take the
 * hairline the stroked ground and floor patterns use, finer than a wall's outline. Read off the SVG
 * builder's own markup, so a pattern that gains a stroke takes it.
 */
export function dxfHatchPenMm(material: string, thin: number): number {
  const tile = hatchPattern({ material, scale: 1, angle: 0 }, { fmt: String, gap: 1, thin, base: "", line: "" });
  return tile.includes("stroke-width") ? hatchPenMm(material, thin) : hatchHairlineMm(thin);
}

/**
 * Where the SVG tile draws its lines, as fractions of the pattern's repeat along the tile's x and y
 * (y down), for the patterns whose SVG draws no line through the tile's corner: decking's boards run
 * half a board in from the tile's edge, and the paving grid's joints cross at the tile's middle. The
 * DXF lays its definition from that point, so its lines fall on the SVG's (a definition's first line
 * passes through its base point). Every other pattern starts at the corner. Held to the SVG markup
 * by `test/export-dxf-hatch-patterns.test.ts`.
 */
const SVG_LINE_PHASE: Readonly<Record<string, readonly [number, number]>> = {
  deck: [0, 0.5],
  paving: [0.5, 0.5],
};

/**
 * The offset, in plan units (y down, as the SVG draws), from a fill's pattern origin to the point its
 * DXF definition is laid from ({@link SVG_LINE_PHASE}): the phase times the SVG's repeat (a legend
 * swatch's `zoom` included), turned with the SVG's tile. Zero for every pattern that starts at its
 * corner.
 */
export function dxfPatternPhase(
  spec: Pick<HatchSpec, "material" | "scale" | "angle">,
  gap: number,
  zoom = 1,
): { x: number; y: number } {
  const phase = SVG_LINE_PHASE[spec.material];
  if (!phase) return { x: 0, y: 0 };
  const period = hatchPeriodMm(spec, gap) * zoom;
  const [u, v] = [phase[0] * period, phase[1] * period];
  const [c, s] = cosSin(spec.angle);
  // The SVG's `rotate(angle)` on a y-down page.
  return { x: u * c - v * s, y: u * s + v * c };
}

/** The predefined pattern a `floor boards` field is written with: one family of continuous lines. */
export const BOARDS_DXF_PATTERN = "LINE";

/**
 * The DXF pattern scale of a `floor boards` field: its pitch in plan mm over the `LINE` definition's
 * own spacing, so the family repeats at the board pitch (never at the sheet's hatch module).
 */
export function boardsDxfScale(pitch: number): number {
  return pitch / patternSpacing(ACAD_ISO_PATTERNS[BOARDS_DXF_PATTERN]!);
}

/**
 * A seam of a `floor boards` field on the y-down page: half a pitch from the origin (a board's
 * centre line) along the normal of the boards' direction, where the HATCH's lines are based.
 */
export function boardsSeamPoint(b: { angle: number; origin: { x: number; y: number } }, pitch: number) {
  const r = (b.angle * Math.PI) / 180;
  return { x: b.origin.x - (Math.sin(r) * pitch) / 2, y: b.origin.y + (Math.cos(r) * pitch) / 2 };
}

/** The `LINE` definition of a `floor boards` field as a HATCH holds it ({@link dxfPatternLines}). */
export function boardsDxfLines(scale: number, turn: number): DxfPatternLine[] {
  return definitionLines(ACAD_ISO_PATTERNS[BOARDS_DXF_PATTERN]!, scale, turn);
}

/** One line of a pattern definition as a HATCH entity holds it: drawing units, y up, turned and scaled. */
export interface DxfPatternLine {
  /** Line angle in degrees, counter-clockwise, in [0, 360). */
  angle: number;
  /** A point the first line passes through, relative to the pattern origin. */
  base: readonly [number, number];
  /** From one line of the family to the next, in the drawing's axes. */
  offset: readonly [number, number];
  /** Dash, gap (negative) and dot (0) lengths; empty for a continuous line. */
  dashes: readonly number[];
}

/** Degrees into [0, 360). */
const turnOf = (deg: number): number => ((deg % 360) + 360) % 360;

/** Cosine and sine of an angle in degrees, exact on the quarter turns. */
function cosSin(deg: number): readonly [number, number] {
  const d = turnOf(deg);
  if (d === 0) return [1, 0];
  if (d === 90) return [0, 1];
  if (d === 180) return [-1, 0];
  if (d === 270) return [0, -1];
  const r = (d * Math.PI) / 180;
  return [Math.cos(r), Math.sin(r)];
}

/**
 * A material's pattern definition as the lines a DXF HATCH carries (groups 53/43/44/45/46/49), the
 * way AutoCAD writes them: every length times `scale`, and the whole family turned `turn` degrees
 * counter-clockwise about the pattern origin, so each base point turns with it and each offset is
 * taken in the drawing's axes. Empty for the solid fill.
 */
export function dxfPatternLines(material: string, scale: number, turn: number): DxfPatternLine[] {
  return definitionLines(dxfPatternDef(material), scale, turn);
}

/** {@link dxfPatternLines} of a definition itself. */
function definitionLines(def: readonly PatternLine[], scale: number, turn: number): DxfPatternLine[] {
  const [c, s] = cosSin(turn);
  return def.map(([a, x, y, dx, dy, ...dashes]) => {
    const angle = turnOf(a! + turn);
    const [ca, sa] = cosSin(angle);
    return {
      angle,
      base: [(x! * c - y! * s) * scale, (x! * s + y! * c) * scale],
      offset: [(dx! * ca - dy! * sa) * scale, (dx! * sa + dy! * ca) * scale],
      dashes: dashes.map((d) => d * scale),
    };
  });
}

/**
 * About how many short lines a reader draws for a pattern HATCH: for each definition line, the lines
 * of its family that cross the boundary (its extent across the line over the family's spacing) times
 * the dashes each draws (its extent along the line over the dash period, times the dashes and dots
 * of one period; gaps draw nothing; a continuous line is one). An estimate from the extents, not a
 * clip: a family whose lines lie no distance apart counts as without number. `e2e/dxf_readback.py`
 * (`drawn_segments`) counts a written HATCH the same way, and
 * {@link MAX_HATCH_SEGMENTS} is measured in this count. `lines` and `loops` in one frame.
 */
export function hatchSegments(lines: readonly DxfPatternLine[], loops: readonly (readonly Point[])[]): number {
  const pts = loops.flat();
  if (pts.length === 0) return 0;
  let total = 0;
  for (const line of lines) {
    const [c, s] = cosSin(line.angle);
    const spacing = Math.abs(-s * line.offset[0] + c * line.offset[1]);
    // Lines no distance apart (a pattern too fine for four printed decimals) are without number.
    if (!(spacing > 0)) return Number.POSITIVE_INFINITY;
    let aMin = Infinity;
    let aMax = -Infinity;
    let nMin = Infinity;
    let nMax = -Infinity;
    for (const p of pts) {
      const a = p.x * c + p.y * s;
      const n = -p.x * s + p.y * c;
      aMin = Math.min(aMin, a);
      aMax = Math.max(aMax, a);
      nMin = Math.min(nMin, n);
      nMax = Math.max(nMax, n);
    }
    const period = line.dashes.reduce((sum, d) => sum + Math.abs(d), 0);
    const drawn = line.dashes.filter((d) => d >= 0).length;
    const perLine = period > 0 ? Math.max(1, ((aMax - aMin) / period) * drawn) : 1;
    total += ((nMax - nMin) / spacing) * perLine;
  }
  return total;
}

/**
 * The most short lines one pattern HATCH may draw ({@link hatchSegments}): half the fewest at which
 * Autodesk Viewer was seen to drop a hatch, rounded down. Its translator leaves out, without a word,
 * a hatch denser than it takes, though AutoCAD opens and plots it.
 *
 * Measured 2026-12-07 (card RM4.3e): one `AR-RSHKE` floor hatch in a 10 m room, its definition scaled
 * down step by step, each step uploaded on its own. Drawn at 24,088 and 96,351; left out at 104,999,
 * 114,999, 135,999, 192,651 and 385,405 (the rest of the page drawn). Two such hatches of 59,997 in
 * one file were both drawn, so the limit is per hatch. Half of 104,999, rounded down to 50,000.
 */
export const MAX_HATCH_SEGMENTS = 50_000;

/**
 * The whole number the DXF scales a pattern by so it draws at most {@link MAX_HATCH_SEGMENTS}: the
 * smallest `k` ≥ 1 with `hatchSegments` at `scale × k` within the bound. A whole number, so the
 * pattern still repeats on the SVG's repeat, every `k`th one: sparser, never a pitch the SVG does not
 * draw. The count falls as `k` grows, so a doubling then a halving search finds it. `loops` as the
 * file prints them. A `k` that
 * carries a definition's long gap past the modelling range (`GRAVEL` on ground tens of kilometres
 * across, drawn at a fixed sheet scale) makes the hatch go by name alone (`src/export/dxf.ts`).
 */
/**
 * {@link hatchSegments} of a material's definition at `scale` and `turn`, on the numbers as the file
 * prints them (four decimals), so a reader of the file counts the same: a length of a few thousandths
 * of a millimetre moves by per cent when rounded, and one below 0.00005 mm prints as 0 (a family with
 * no spacing, without number). `loops` as the file prints them.
 */
export function printedHatchSegments(
  material: string,
  scale: number,
  turn: number,
  loops: readonly (readonly Point[])[],
): number {
  const printed = (v: number): number => Number(fmt4(v));
  return hatchSegments(
    dxfPatternLines(material, scale, turn).map((l) => ({
      angle: printed(l.angle),
      base: l.base,
      offset: [printed(l.offset[0]), printed(l.offset[1])] as const,
      dashes: l.dashes.map(printed),
    })),
    loops,
  );
}

export function hatchDensityStep(
  material: string,
  scale: number,
  turn: number,
  loops: readonly (readonly Point[])[],
): number {
  const fits = (k: number): boolean => printedHatchSegments(material, scale * k, turn, loops) <= MAX_HATCH_SEGMENTS;
  if (fits(1)) return 1;
  let hi = 2;
  // Bounded: a pattern scaled down to a denormal never fits short of overflow; stop at 2^1000 rather
  // than reach Infinity (it then keeps that k, and a hatch whose lines still print no distance apart
  // goes by name alone, `src/export/dxf.ts`).
  while (!fits(hi) && hi < 2 ** 1000) hi *= 2;
  if (!fits(hi)) return hi;
  let lo = hi / 2; // does not fit
  // Whole numbers only; past 2^53 neighbouring doubles are more than 1 apart, so stop when the middle
  // is an end (a pattern scaled 1e-19 asks for a k near 1e16).
  for (;;) {
    const mid = Math.floor((lo + hi) / 2);
    if (mid <= lo || mid >= hi) return hi;
    if (fits(mid)) hi = mid;
    else lo = mid;
  }
}
