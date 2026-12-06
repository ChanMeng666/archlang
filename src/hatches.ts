/**
 * Material hatch patterns — a small named hatch *library*. Each material maps to
 * an SVG `<pattern>` builder (for the SVG backend), a natural rotation, and a
 * predefined DXF HATCH pattern name (so the hatch survives to CAD as a real
 * `HATCH` entity, not just boundary lines).
 *
 * Zero-dependency and deterministic. `poche` is the default (a 45° hatch);
 * the rest are selectable via `wall <kind> thickness N material <name> { … }`,
 * optionally scaled/rotated with `material <name> scale <s> angle <a>`. Patterns
 * are monochrome (base + line colours) so they stay theme-driven.
 *
 * A {@link HatchSpec} (material + scale + angle) is the data the Scene carries;
 * `scale` multiplies the tile size and `angle` is added to the pattern's natural
 * rotation. The default spec (`scale 1`, `angle 0`) renders byte-identically to
 * the unparameterised hatch.
 */

import { EXTRA_THIN_RATIO } from "./scene.js";

export interface HatchCtx {
  fmt: (n: number) => string;
  /** Hatch module size in user units (derives from refDim). */
  gap: number;
  /** A thin stroke width. */
  thin: number;
  base: string;
  line: string;
  /** Tile-size multiplier (DSL `scale`; default 1). */
  scale: number;
  /** Extra rotation in degrees added to the pattern's natural angle (DSL `angle`; default 0). */
  angle: number;
}

/** Builds the inner markup of a `<pattern>` (id + attributes are added by caller). */
export type HatchDef = (id: string, c: HatchCtx) => string;

export const KNOWN_MATERIALS = ["poche", "concrete", "brick", "insulation", "tile", "none"] as const;
export type Material = (typeof KNOWN_MATERIALS)[number];
export const DEFAULT_MATERIAL: Material = "poche";

/**
 * The GROUND materials — the patterns `outdoor <kind>` fills with.
 *
 * A separate list from {@link KNOWN_MATERIALS} on purpose, and the separation is the
 * design decision worth stating here:
 *
 *  - **`wall … material grass` stays a `W_UNKNOWN_MATERIAL`.** {@link isKnownMaterial} is
 *    still the wall's accept-set and still reads `KNOWN_MATERIALS` alone, so the wall
 *    grammar line in `spec.llm.md` — which INTERPOLATES that array — does not silently
 *    grow nine words a wall has no use for. A ground pattern is chosen by the `outdoor`
 *    kind, never spelled by the author, so it needs no accept-set of its own.
 *  - **Both lists share ONE {@link META} table**, because everything downstream of the
 *    choice is identical: {@link hatchPattern} builds the SVG pattern, {@link
 *    dxfPatternName} names the CAD hatch, {@link patternId} keys the `url(#…)` reference.
 *    Sharing the table is what keeps a ground fill from being a second, parallel hatch
 *    system that the legend and the DXF export would each have to learn about separately.
 *
 * Pattern ids are keyed exactly as a wall's are, and {@link hatchId} ignores
 * {@link HatchSpec.ink}, so the two lists MUST stay disjoint: a ground word in the wall list
 * would share its `<pattern>` with the ground, which would then take the walls' poché base and
 * their `style wall { fill | hatch }` ink. Pinned by `test/room-floor.test.ts`.
 */
export const GROUND_MATERIALS = [
  "grass",
  "planting",
  "paving",
  "deck",
  "gravel",
  "water",
  "tarmac",
  "sand",
  "soil",
] as const;
/** One ground-surface hatch material. */
export type GroundMaterial = (typeof GROUND_MATERIALS)[number];

/**
 * The floor-only patterns (card RM8.7): a room's `floor` takes them, and nothing else does. Not
 * in {@link KNOWN_MATERIALS}, so `wall … material stone` stays refused and the wall's spec line
 * keeps its length; not in {@link GROUND_MATERIALS}, which is "the fill of some `outdoor` kind"
 * and is counted as such. They share the one {@link META} table, and like a ground pattern they
 * paint no base.
 */
export const FLOOR_PATTERNS = ["timber", "carpeting", "stone"] as const;
/** One floor-only pattern. */
export type FloorPattern = (typeof FLOOR_PATTERNS)[number];

/**
 * The patterns `room … floor` takes, from the three lists above. A pattern and not a colour: it is
 * monochrome and theme-driven, reaches DXF as a `HATCH` and has a legend row. The words of
 * {@link KNOWN_MATERIALS} here are drawn with no base ({@link HatchSpec.bare}), so a tiled room
 * does not take the tint of a wall; a ground or floor-only pattern paints no base anyway.
 */
export const FLOOR_MATERIALS = ["tile", "paving", "deck", "concrete", ...FLOOR_PATTERNS] as const;
/** One `room … floor` pattern. */
export type FloorMaterial = (typeof FLOOR_MATERIALS)[number];

/** A concrete hatch request: which pattern, scaled and rotated how. */
export interface HatchSpec {
  material: string;
  scale: number;
  angle: number;
  /** A floor's: the wall pattern of this name, drawn with no base. Absent on every other spec. */
  bare?: true;
  /** A wall's under `style wall { fill | hatch }`: the base and line its pattern is drawn in, in place
   *  of the drawing's. No wall pattern id is shared with a ground or floor pattern, so the walls'
   *  `<pattern>` (and the legend swatch reusing it) takes the walls' ink and nothing else does. */
  ink?: { base: string; line: string };
}

/**
 * The SVG `<pattern>` element id (and `url(#…)` reference) for a hatch spec. The
 * default (`scale 1`, `angle 0`) keeps the bare ids (`poche`, `hatch-brick`) so
 * existing output is unchanged; a scaled/rotated spec gets a deterministic suffix.
 */
export function patternId(material: string, scale = 1, angle = 0): string {
  const base = material === "poche" ? "poche" : `hatch-${material}`;
  if (scale === 1 && angle === 0) return base;
  const tag = (n: number): string => String(n).replace(/-/g, "n").replace(/\./g, "_");
  return `${base}-s${tag(scale)}-a${tag(angle)}`;
}

/** The `<pattern>` id a spec is drawn with: a bare spec's differs, so a wall of one name keeps its own. */
export function hatchId(h: HatchSpec): string {
  const id = patternId(h.material, h.scale, h.angle);
  return h.bare ? `${id}-floor` : id;
}

/** The hatch spec a room's `floor` fills with. */
export function floorHatch(material: FloorMaterial): HatchSpec {
  return { material, scale: 1, angle: 0, ...(isKnownMaterial(material) ? { bare: true as const } : {}) };
}

/** The distinct `floor` patterns of a set of rooms, in first-appearance order. */
export function floorMaterialsUsed(rooms: readonly { floor?: FloorMaterial }[]): FloorMaterial[] {
  const out: FloorMaterial[] = [];
  for (const r of rooms) if (r.floor !== undefined && !out.includes(r.floor)) out.push(r.floor);
  return out;
}

/** The hatch spec a wall fills with (material + scale + angle). */
export function hatchOf(w: { material: string; hatchScale: number; hatchAngle: number }): HatchSpec {
  return { material: w.material, scale: w.hatchScale, angle: w.hatchAngle };
}

/**
 * The fill a `status new` wall draws with (card SR7.32): one solid region in the wall pen,
 * whatever the wall's material, beside the existing walls' lighter poché and the demolished walls'
 * dashed outline (`lowerWallSet`), so a remodel reads the way a renovation set does: new work
 * solid, existing fabric toned, demolition dashed. `none` is the solid pattern. The DXF keeps each
 * new wall's own material on `A-WALL-NEWW` (`classifyWallSet`'s `materials`, `src/export/dxf.ts`).
 */
export const NEW_WORK_FILL: Readonly<HatchSpec> = { material: "none", scale: 1, angle: 0 };

/** Is the wall `status new` (drawn solid, {@link NEW_WORK_FILL})? */
export const isNewWork = (w: { status?: string }): boolean => w.status === "new";

/**
 * The walls of a set whose material the drawing hatches: all but the `status new` ones, which
 * draw {@link NEW_WORK_FILL}. Their hatches are the set's `hatchesUsed` (the fill groups, the
 * `<pattern>`s and the legend's material rows). The same array when no wall is new.
 */
export function hatchedWalls<W extends { status?: string }>(walls: readonly W[]): readonly W[] {
  return walls.some(isNewWork) ? walls.filter((w) => !isNewWork(w)) : walls;
}

/** Stable grouping key for a hatch spec (walls sharing it union together). */
export function hatchKey(h: HatchSpec): string {
  return `${h.material}|${h.scale}|${h.angle}${h.bare ? "|floor" : ""}`;
}

/**
 * Distinct hatch specs present, in a stable (key-sorted) order.
 *
 * Lives here rather than in `scene-build.ts` because two very different callers need the
 * same list: the wall lowering groups by it, and the LEGEND draws one row per entry — and
 * the sheet fit rule (`resolve()`, before any Scene exists) has to know how many rows that
 * will be. One derivation, three readers.
 */
export function hatchesUsed(
  walls: readonly { material: string; hatchScale: number; hatchAngle: number }[],
  ground: readonly string[] = [],
  floors: readonly FloorMaterial[] = [],
  ink?: HatchSpec["ink"],
): HatchSpec[] {
  const seen = new Map<string, HatchSpec>();
  for (const w of walls) {
    const h: HatchSpec = ink ? { ...hatchOf(w), ink } : hatchOf(w);
    const k = hatchKey(h);
    if (!seen.has(k)) seen.set(k, h);
  }
  // Ground materials always take the DEFAULT scale/angle — there is no authorable
  // `scale`/`angle` on an `outdoor` statement — so they are appended as bare specs. The
  // parameter defaults to empty, which is what makes every caller that passes none (and
  // every plan with no `outdoor`) produce a byte-identical list: same entries, same sort key.
  for (const material of ground) {
    const h: HatchSpec = { material, scale: 1, angle: 0 };
    const k = hatchKey(h);
    if (!seen.has(k)) seen.set(k, h);
  }
  for (const material of floors) {
    const h = floorHatch(material);
    const k = hatchKey(h);
    if (!seen.has(k)) seen.set(k, h);
  }
  return [...seen.values()].sort((a, b) => (hatchKey(a) < hatchKey(b) ? -1 : 1));
}

/**
 * A built-in pattern's SVG builder: {@link HatchDef} given the pattern's `period` and the width of
 * its `pen`, so the drawing and the DXF read both from one place ({@link HatchMeta}).
 */
type MetaBuild = (id: string, c: HatchCtx, k: number, pen: number) => string;

/** Pattern metadata per material: natural rotation, DXF pattern name, period, pen, SVG builder. */
interface HatchMeta {
  /** Natural rotation (deg) baked into the SVG pattern before the user `angle`. */
  natural: number;
  /** Predefined DXF HATCH pattern name (group code 2), recognized by CAD apps; its definition is
   *  the {@link ACAD_ISO_PATTERNS} row of that name. */
  dxfPattern: string;
  /**
   * The pattern's repeat in hatch modules: the builder draws its tile (or, for `deck`, its board
   * pitch) as `c.gap * period * c.scale`. The DXF hatch is scaled so that the coarsest line family
   * of its definition repeats at exactly this distance ({@link dxfPatternScale}).
   */
  period: number;
  /**
   * The width the builder strokes the pattern's lines with, from the drawing's `thin` pen (a dot
   * pattern: the width its dots are sized from). The DXF hatch's own lineweight is this width on
   * paper ({@link hatchPenMm}).
   */
  pen: (thin: number) => number;
  build: MetaBuild;
}

/** `patternTransform="rotate(...)"` for a pattern's natural + user angle (omitted at 0°). */
function xform(natural: number, c: HatchCtx): string {
  const a = natural + c.angle;
  return a === 0 ? "" : ` patternTransform="rotate(${c.fmt(a)})"`;
}

/**
 * The FROZEN scatters the ground patterns are drawn from — every position, size and lean a
 * FRACTION of the tile (or of the module), measured once and fixed here.
 *
 * There is no `Math.random()` anywhere in `src/` and there is not going to be one — a
 * random scatter would make `compile()` non-deterministic, which is the project's first
 * invariant. A fixed table buys the same visual irregularity with none of that: the tile
 * still reads as scattered stone, mulch or turf, because at the size a hatch is drawn the eye
 * does not find the tiling, and the bytes are identical on every run and every machine.
 *
 * Every mark stays inside its own tile (no position closer to an edge than the mark's own
 * reach), so nothing is cut off at a tile seam.
 */

/** `gravel`: `[x, y, r]` — a stone, an open ring of radius `r` modules. */
const GRAVEL_STONES: readonly (readonly [number, number, number])[] = [
  [0.14, 0.18, 0.2],
  [0.45, 0.12, 0.14],
  [0.76, 0.22, 0.24],
  [0.3, 0.42, 0.16],
  [0.62, 0.48, 0.21],
  [0.88, 0.56, 0.15],
  [0.12, 0.7, 0.23],
  [0.42, 0.78, 0.18],
  [0.7, 0.86, 0.14],
  [0.9, 0.88, 0.12],
];

/** `gravel`: `[x, y]` — the grit between the stones, a fine dot each. */
const GRAVEL_GRIT: readonly (readonly [number, number])[] = [
  [0.29, 0.25],
  [0.6, 0.3],
  [0.46, 0.6],
  [0.8, 0.7],
  [0.22, 0.9],
  [0.94, 0.36],
];

/** `grass`: `[x, y, lean, size]` — one tuft each; the lean and size vary so no two match. */
const GRASS_TUFTS: readonly (readonly [number, number, number, number])[] = [
  [0.16, 0.3, 0.1, 1],
  [0.66, 0.2, -0.12, 0.85],
  [0.42, 0.66, 0.04, 0.95],
  [0.86, 0.78, -0.06, 0.8],
];

/** `planting`: `[x, y, len, angle°]` — a bark chip (a short stroke `len` modules long), or a crumb (`len` 0, a dot). */
const MULCH_CHIPS: readonly (readonly [number, number, number, number])[] = [
  [0.12, 0.14, 0.36, 20],
  [0.42, 0.1, 0, 0],
  [0.7, 0.18, 0.3, -35],
  [0.9, 0.42, 0, 0],
  [0.26, 0.4, 0, 0],
  [0.54, 0.46, 0.4, 70],
  [0.12, 0.66, 0.28, -60],
  [0.4, 0.82, 0, 0],
  [0.72, 0.72, 0.34, 10],
  [0.88, 0.9, 0, 0],
];

/** `deck`: the butt-joint position of each of the tile's four board rows, as a fraction of its length. */
const DECK_JOINTS: readonly number[] = [0.15, 0.65, 0.4, 0.9];

/** `tarmac`: `[x, y]` — the fine aggregate speckle. */
const TARMAC_SPECKS: readonly (readonly [number, number])[] = [
  [0.18, 0.62],
  [0.46, 0.2],
  [0.8, 0.44],
  [0.62, 0.86],
  [0.3, 0.32],
];

/** `sand`: `[x, y, coarse]` — a grain each, fine (0) or coarse (1); fourteen to a 2-module tile. */
const SAND_GRAINS: readonly (readonly [number, number, 0 | 1])[] = [
  [0.08, 0.12, 0],
  [0.35, 0.06, 1],
  [0.62, 0.15, 0],
  [0.88, 0.09, 1],
  [0.2, 0.36, 1],
  [0.5, 0.32, 0],
  [0.78, 0.4, 0],
  [0.06, 0.6, 0],
  [0.38, 0.58, 1],
  [0.66, 0.66, 1],
  [0.92, 0.56, 0],
  [0.24, 0.86, 0],
  [0.54, 0.9, 1],
  [0.82, 0.84, 0],
];

/**
 * `stone`: the three courses of a coursed rubble floor, bottom to top — each its height in modules
 * and its vertical joints as fractions of the tile's width. The heights differ, and no joint lines
 * up with one in the course above or below (the top course's sit apart from the bottom one's too,
 * across the tile seam), which is what tells it from `paving`'s grid and a wall's `brick` bond.
 */
const STONE_COURSES: readonly (readonly [number, readonly number[]])[] = [
  [0.9, [0.12, 0.47, 0.8]],
  [1.25, [0.3, 0.66]],
  [0.85, [0.04, 0.38, 0.72]],
];

/**
 * `timber`: one herringbone repeat, as the blocks that meet its tile — `[x, y, w, h]` in units of a
 * block's short side `a` (a block is `a × 4a`, half a module by two). A herringbone is a lattice of
 * one horizontal and one vertical block (`H = [0,4]×[0,1]`, `V = [0,1]×[1,5]`), stepped by `(1, 1)`
 * along the stair and by `(4, −4)` across it; `4·(1,1) ± (4,−4)` are `(8, 0)` and `(0, 8)`, so the
 * pattern repeats on an 8a square, the tile. Every block that touches the closed tile is listed: the
 * `<pattern>` clips each to the tile and the neighbouring tile draws the rest, so a block edge on a
 * seam is drawn by both and reads as one line. Built once on first use, from integers alone.
 */
let herringbone: readonly (readonly [number, number, number, number])[] | undefined;
function herringboneBlocks(): readonly (readonly [number, number, number, number])[] {
  if (herringbone) return herringbone;
  const out: [number, number, number, number][] = [];
  for (let j = -2; j <= 2; j++) {
    for (let i = -14; i <= 18; i++) {
      const x = i + 4 * j;
      const y = i - 4 * j;
      for (const b of [
        [x, y, 4, 1],
        [x, y + 1, 1, 4],
      ] as [number, number, number, number][]) {
        if (b[0] <= 8 && b[0] + b[2] >= 0 && b[1] <= 8 && b[1] + b[3] >= 0) out.push(b);
      }
    }
  }
  herringbone = out;
  return out;
}

/**
 * The ground patterns' pen: the drawing's FINEST, the `extraThin` width `weightWidth` gives
 * (`thin × EXTRA_THIN_RATIO`, 0.13 mm on a sheet — the ISO 128 floor), by the same arithmetic,
 * so the ground texture is drawn exactly at the bottom of the pen ramp the symbols use and
 * tracks it if the ramp moves. Ground is the finest, palest layer of the drawing (below the
 * symbol detail), and no ground stroke is finer than this, because below it a line stops
 * reproducing in print.
 */
const hairline = (thin: number): number => (thin * EXTRA_THIN_RATIO[0]) / EXTRA_THIN_RATIO[1];

/**
 * Pattern metadata for every material, wall and ground alike.
 *
 * ## The one rule that separates the two halves
 *
 * A WALL pattern paints its tile with `c.base` first: poché is an opaque fill and the
 * base colour is half of what makes it read as solid. A GROUND pattern paints **no
 * background rectangle at all** — it is drawn OVER a flat tint polygon the element emits
 * (`src/elements/outdoor.ts`), so the tint carries the colour and the pattern carries
 * only the texture. Painting a base here would cover the tint and flatten every ground
 * surface to one colour.
 *
 * ## Scale-awareness is not optional
 *
 * Every dimension below is `c.gap * k * c.scale`, and `c.gap` is `sizes.hatchGap`, which
 * derives from the drawing's `refDim` (or, on a `paper` plan, from the sheet millimetre
 * times the scale denominator). So a pattern is the same size ON THE SHEET at 1:50 and at
 * 1:200, which is the whole point of a drafting hatch. The competitor this feature was
 * scoped from ships `patternUnits="userSpaceOnUse"` with FIXED pixel sizes, and its
 * hatches therefore dissolve or clot as the drawing scale changes — do not copy that. The
 * model is ifc-lite's scale-proportional spacing, and `c.gap` is our version of it.
 */
const META: Record<string, HatchMeta> = {
  poche: {
    natural: 45,
    dxfPattern: "ANSI31",
    period: 1,
    pen: (t) => t * 0.7,
    build: (id, c, k, pen) => {
      const g = c.gap * k * c.scale;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(g)}" height="${c.fmt(g)}"${xform(45, c)}>` +
        `<rect width="${c.fmt(g)}" height="${c.fmt(g)}" fill="${c.base}"/>` +
        `<line x1="0" y1="0" x2="0" y2="${c.fmt(g)}" stroke="${c.line}" stroke-width="${c.fmt(pen)}"/>` +
        `</pattern>`
      );
    },
  },

  // Aggregate speckle.
  concrete: {
    natural: 0,
    dxfPattern: "ANSI37",
    period: 1.6,
    pen: (t) => t,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        `<rect width="${c.fmt(w)}" height="${c.fmt(w)}" fill="${c.base}"/>` +
        `<circle cx="${c.fmt(w * 0.25)}" cy="${c.fmt(w * 0.3)}" r="${c.fmt(pen * 0.9)}" fill="${c.line}"/>` +
        `<circle cx="${c.fmt(w * 0.7)}" cy="${c.fmt(w * 0.62)}" r="${c.fmt(pen * 0.6)}" fill="${c.line}"/>` +
        `<circle cx="${c.fmt(w * 0.45)}" cy="${c.fmt(w * 0.85)}" r="${c.fmt(pen * 0.75)}" fill="${c.line}"/>` +
        `</pattern>`
      );
    },
  },

  // Running-bond brick courses.
  brick: {
    natural: 0,
    dxfPattern: "ANSI32",
    period: 1.4,
    pen: (t) => t * 0.6,
    build: (id, c, k, pen) => {
      const w = c.gap * 3 * c.scale;
      const h = c.gap * k * c.scale;
      const sw = c.fmt(pen);
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(h)}"${xform(0, c)}>` +
        `<rect width="${c.fmt(w)}" height="${c.fmt(h)}" fill="${c.base}"/>` +
        `<line x1="0" y1="${c.fmt(h)}" x2="${c.fmt(w)}" y2="${c.fmt(h)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `<line x1="0" y1="${c.fmt(h / 2)}" x2="${c.fmt(w)}" y2="${c.fmt(h / 2)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `<line x1="${c.fmt(w / 2)}" y1="0" x2="${c.fmt(w / 2)}" y2="${c.fmt(h / 2)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `<line x1="0" y1="${c.fmt(h / 2)}" x2="0" y2="${c.fmt(h)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `<line x1="${c.fmt(w)}" y1="${c.fmt(h / 2)}" x2="${c.fmt(w)}" y2="${c.fmt(h)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `</pattern>`
      );
    },
  },

  // Cross-hatch batting.
  insulation: {
    natural: 0,
    dxfPattern: "ANSI33",
    period: 1.2,
    pen: (t) => t * 0.5,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        `<rect width="${c.fmt(w)}" height="${c.fmt(w)}" fill="${c.base}"/>` +
        `<path d="M0,0 L${c.fmt(w)},${c.fmt(w)} M${c.fmt(w)},0 L0,${c.fmt(w)}" stroke="${c.line}" stroke-width="${c.fmt(pen)}" fill="none"/>` +
        `</pattern>`
      );
    },
  },

  // Square tile grid.
  tile: {
    natural: 0,
    dxfPattern: "NET",
    period: 1.8,
    pen: (t) => t * 0.6,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        `<rect width="${c.fmt(w)}" height="${c.fmt(w)}" fill="${c.base}"/>` +
        `<rect x="0" y="0" width="${c.fmt(w)}" height="${c.fmt(w)}" fill="none" stroke="${c.line}" stroke-width="${c.fmt(pen)}"/>` +
        `</pattern>`
      );
    },
  },

  // Solid fill, no hatch.
  none: {
    natural: 0,
    dxfPattern: "SOLID",
    period: 1,
    pen: () => 0,
    build: (id, c, k) => {
      const g = c.gap * k * c.scale;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(g)}" height="${c.fmt(g)}">` +
        `<rect width="${c.fmt(g)}" height="${c.fmt(g)}" fill="${c.base}"/>` +
        `</pattern>`
      );
    },
  },

  // ---- ground materials ----------------------------------------------
  // None of the nine paints a background rectangle: each is drawn over the flat tint
  // the `outdoor` element emits beneath it. See the META doc comment above. Every stroke is
  // the {@link hairline}, so the ground is the finest layer of the drawing; the patterns
  // differ by what they draw, never by a heavier pen.

  // Turf: a few small tufts, scattered sparsely — the palest ground there is. One tuft =
  // three upright blades rising from a short base, the middle one tallest (the standard turf
  // glyph); the bases are spread so the blades do not meet in a point, which at plan scale
  // reads as an arrowhead rather than as grass. `lean` tilts the tuft and `size` scales it, so
  // no two tufts in the tile are the same mark and the eye does not read the tiling as a grid
  // of repeated icons.
  grass: {
    natural: 0,
    dxfPattern: "GRASS",
    period: 6,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      const sw = c.fmt(pen);
      const tuft = ([fx, fy, lean, size]: readonly [number, number, number, number]): string => {
        const cx = w * fx;
        const cy = w * fy;
        const l = c.gap * 0.6 * c.scale * size;
        const blade = (dx: number, top: number, tip: number): string =>
          `M${c.fmt(cx + l * dx)},${c.fmt(cy)} L${c.fmt(cx + l * (tip + lean))},${c.fmt(cy - l * top)}`;
        return (
          `<path d="${blade(-0.14, 0.7, -0.36)} ${blade(0, 1, 0)} ${blade(0.14, 0.78, 0.34)}"` +
          ` stroke="${c.line}" stroke-width="${sw}" fill="none"/>`
        );
      };
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        GRASS_TUFTS.map(tuft).join("") +
        `</pattern>`
      );
    },
  },

  // Mulch: a stipple of bark chips and crumbs at irregular places and angles — a planting
  // bed reads as a mulched, worked surface, denser than turf.
  planting: {
    natural: 0,
    dxfPattern: "DOTS",
    period: 3.4,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      const hl = pen;
      const marks = MULCH_CHIPS.map(([fx, fy, len, deg]) => {
        const x = w * fx;
        const y = w * fy;
        if (len === 0) return `<circle cx="${c.fmt(x)}" cy="${c.fmt(y)}" r="${c.fmt(hl * 0.9)}" fill="${c.line}"/>`;
        const a = (deg * Math.PI) / 180;
        const dx = (c.gap * c.scale * len * Math.cos(a)) / 2;
        const dy = (c.gap * c.scale * len * Math.sin(a)) / 2;
        return (
          `<line x1="${c.fmt(x - dx)}" y1="${c.fmt(y - dy)}" x2="${c.fmt(x + dx)}" y2="${c.fmt(y + dy)}"` +
          ` stroke="${c.line}" stroke-width="${c.fmt(hl)}"/>`
        );
      }).join("");
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        marks +
        `</pattern>`
      );
    },
  },

  // Slab paving — a square joint grid, five modules a side: a 600 mm slab at 1:100. The two
  // joints run through the tile's CENTRE, so neither is halved by a tile seam.
  paving: {
    natural: 0,
    dxfPattern: "AR-B816",
    period: 5,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      const sw = c.fmt(pen);
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        `<line x1="0" y1="${c.fmt(w / 2)}" x2="${c.fmt(w)}" y2="${c.fmt(w / 2)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `<line x1="${c.fmt(w / 2)}" y1="0" x2="${c.fmt(w / 2)}" y2="${c.fmt(w)}" stroke="${c.line}" stroke-width="${sw}"/>` +
        `</pattern>`
      );
    },
  },

  // Timber decking: parallel boards 1.25 modules wide (a 150 mm board at 1:100) with their
  // butt joints STAGGERED row to row ({@link DECK_JOINTS}) — boards that never end are a
  // ruled page, and joints in a line are a grid. The long lines run the full tile, so the
  // boards are continuous across the surface; the fourth row straddles the tile seam, so its
  // joint is drawn in two halves that meet there.
  deck: {
    natural: 0,
    dxfPattern: "LINE",
    period: 1.25,
    pen: hairline,
    build: (id, c, k, pen) => {
      const p = c.gap * k * c.scale;
      const w = c.gap * 12 * c.scale;
      const h = p * 4;
      const y = (k: number): number => p * (k + 0.5);
      const seg = (x1: number, y1: number, x2: number, y2: number): string =>
        ` M${c.fmt(x1)},${c.fmt(y1)} L${c.fmt(x2)},${c.fmt(y2)}`;
      let d = "";
      for (let k = 0; k < 4; k++) d += seg(0, y(k), w, y(k));
      for (let k = 0; k < 3; k++) d += seg(w * DECK_JOINTS[k]!, y(k), w * DECK_JOINTS[k]!, y(k + 1));
      d += seg(w * DECK_JOINTS[3]!, y(3), w * DECK_JOINTS[3]!, h);
      d += seg(w * DECK_JOINTS[3]!, 0, w * DECK_JOINTS[3]!, y(0));
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(h)}"${xform(0, c)}>` +
        `<path d="${d.slice(1)}" stroke="${c.line}" stroke-width="${c.fmt(pen)}" fill="none"/>` +
        `</pattern>`
      );
    },
  },

  // Loose gravel: stones as small open rings of varied size with fine grit between them, from
  // the FROZEN tables above — never `Math.random()`. Rings, not dots, are what tell stone from
  // the bitumen speckle of `tarmac`.
  gravel: {
    natural: 0,
    dxfPattern: "GRAVEL",
    period: 5,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      const hl = pen;
      const stones = GRAVEL_STONES.map(
        ([fx, fy, fr]) =>
          `<circle cx="${c.fmt(w * fx)}" cy="${c.fmt(w * fy)}" r="${c.fmt(c.gap * c.scale * fr)}" fill="none" stroke="${c.line}" stroke-width="${c.fmt(hl)}"/>`,
      ).join("");
      const grit = GRAVEL_GRIT.map(
        ([fx, fy]) => `<circle cx="${c.fmt(w * fx)}" cy="${c.fmt(w * fy)}" r="${c.fmt(hl * 0.7)}" fill="${c.line}"/>`,
      ).join("");
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        stones +
        grit +
        `</pattern>`
      );
    },
  },

  // Gentle waves — the drafting convention for open water (a pool, a pond). Two low waves a
  // tile, the second half a wavelength out of phase with the first so the surface does not
  // corrugate; each spans the tile exactly in two half-period quadratics, so the line is
  // continuous from tile to tile with no seam.
  water: {
    natural: 0,
    dxfPattern: "SWAMP",
    period: 4,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * 8 * c.scale;
      const h = c.gap * k * c.scale;
      const a = c.gap * 0.5 * c.scale;
      const sw = c.fmt(pen);
      const wave = (y: number, up: 1 | -1): string =>
        `<path d="M0,${c.fmt(y)} q${c.fmt(w * 0.25)},${c.fmt(-a * up)} ${c.fmt(w * 0.5)},0` +
        ` q${c.fmt(w * 0.25)},${c.fmt(a * up)} ${c.fmt(w * 0.5)},0"` +
        ` stroke="${c.line}" stroke-width="${sw}" fill="none"/>`;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(h)}"${xform(0, c)}>` +
        wave(h * 0.25, 1) +
        wave(h * 0.75, -1) +
        `</pattern>`
      );
    },
  },

  // Fine, sparse speckle — bitumen. A driveway is neither slabs nor loose stone.
  tarmac: {
    natural: 0,
    dxfPattern: "AR-SAND",
    period: 2.6,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      const r = c.fmt(pen * 0.6);
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        TARMAC_SPECKS.map(
          ([fx, fy]) => `<circle cx="${c.fmt(w * fx)}" cy="${c.fmt(w * fy)}" r="${r}" fill="${c.line}"/>`,
        ).join("") +
        `</pattern>`
      );
    },
  },

  // Sand: a dense, fine stipple of two grain sizes ({@link SAND_GRAINS}) — denser and finer than
  // `tarmac`'s one-size speckle, and with no ring, which is `gravel`'s.
  sand: {
    natural: 0,
    dxfPattern: "AR-SAND",
    period: 2,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      const hl = pen;
      const r = [c.fmt(hl * 0.5), c.fmt(hl * 0.9)];
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        SAND_GRAINS.map(
          ([fx, fy, k]) => `<circle cx="${c.fmt(w * fx)}" cy="${c.fmt(w * fy)}" r="${r[k]}" fill="${c.line}"/>`,
        ).join("") +
        `</pattern>`
      );
    },
  },

  // Bare soil: three short parallel strokes to a cell, the cells laid in a basket weave (a
  // horizontal group beside a vertical one, chequered) — the drafting convention for earth. Strokes
  // stop short of their cell, so no stroke meets a seam.
  soil: {
    natural: 0,
    dxfPattern: "EARTH",
    period: 1.2,
    pen: hairline,
    build: (id, c, k, pen) => {
      const s = c.gap * k * c.scale;
      const seg = (x1: number, y1: number, x2: number, y2: number): string =>
        ` M${c.fmt(x1)},${c.fmt(y1)} L${c.fmt(x2)},${c.fmt(y2)}`;
      let d = "";
      for (const [cx, cy] of [
        [0, 0],
        [1, 0],
        [0, 1],
        [1, 1],
      ] as const) {
        const across = (cx + cy) % 2 === 0;
        for (const f of [0.25, 0.5, 0.75]) {
          const u = s * (cx + f);
          const v = s * (cy + f);
          d += across ? seg(s * (cx + 0.15), v, s * (cx + 0.85), v) : seg(u, s * (cy + 0.15), u, s * (cy + 0.85));
        }
      }
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(s * 2)}" height="${c.fmt(s * 2)}"${xform(0, c)}>` +
        `<path d="${d.slice(1)}" stroke="${c.line}" stroke-width="${c.fmt(pen)}" fill="none"/>` +
        `</pattern>`
      );
    },
  },

  // ---- floor-only patterns (`FLOOR_PATTERNS`) --------------------------
  // A room's `floor` alone takes these. Like the ground's, none paints a base: the room's own
  // floor polygon carries the colour under it (`roomFill`, or under `rendered` a pale wash of the
  // material, `src/elements/room.ts`), and every stroke is the hairline.

  // Herringbone parquet: blocks half a module by two ({@link herringboneBlocks}), each square to
  // its neighbour, turned 45° so the rows read as the familiar chevrons. `deck` is straight boards.
  timber: {
    natural: 45,
    dxfPattern: "AR-HBONE",
    period: 0.5,
    pen: hairline,
    build: (id, c, k, pen) => {
      const a = c.gap * k * c.scale;
      const d = herringboneBlocks()
        .map(([x, y, w, h]) => `M${c.fmt(a * x)},${c.fmt(a * y)} h${c.fmt(a * w)} v${c.fmt(a * h)} h${c.fmt(-a * w)} Z`)
        .join(" ");
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(a * 8)}" height="${c.fmt(a * 8)}"${xform(45, c)}>` +
        `<path d="${d}" stroke="${c.line}" stroke-width="${c.fmt(pen)}" fill="none"/>` +
        `</pattern>`
      );
    },
  },

  // Fitted carpet: a fine dot on a regular grid, 0.8 of a module apart — the tufting. Regular, so it
  // reads apart from `tarmac`'s scatter; a dot alone, so it reads apart from `planting`'s chips.
  carpeting: {
    natural: 0,
    dxfPattern: "CROSS",
    period: 0.8,
    pen: hairline,
    build: (id, c, k, pen) => {
      const w = c.gap * k * c.scale;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(w)}"${xform(0, c)}>` +
        `<circle cx="${c.fmt(w / 2)}" cy="${c.fmt(w / 2)}" r="${c.fmt(pen * 0.6)}" fill="${c.line}"/>` +
        `</pattern>`
      );
    },
  },

  // Coursed rubble: three courses of unequal height, each with its own staggered vertical joints
  // ({@link STONE_COURSES}). The bed joint on the tile's edge is drawn on both edges, so each half
  // the seam clips meets the other half from the next tile.
  stone: {
    natural: 0,
    dxfPattern: "AR-RSHKE",
    period: 1,
    pen: hairline,
    build: (id, c, k, pen) => {
      const m = c.gap * k * c.scale;
      const w = m * 5;
      const seg = (x1: number, y1: number, x2: number, y2: number): string =>
        ` M${c.fmt(x1)},${c.fmt(y1)} L${c.fmt(x2)},${c.fmt(y2)}`;
      let d = seg(0, 0, w, 0);
      let rise = 0;
      for (const [course, joints] of STONE_COURSES) {
        const y0 = m * rise;
        rise += course;
        const y1 = m * rise;
        d += seg(0, y1, w, y1);
        for (const f of joints) d += seg(w * f, y0, w * f, y1);
      }
      const h = m * rise;
      return (
        `<pattern id="${id}" patternUnits="userSpaceOnUse" width="${c.fmt(w)}" height="${c.fmt(h)}"${xform(0, c)}>` +
        `<path d="${d.slice(1)}" stroke="${c.line}" stroke-width="${c.fmt(pen)}" fill="none"/>` +
        `</pattern>`
      );
    },
  },
};

/**
 * One line of a hatch pattern definition, in the `.pat` file's own form and units:
 * `[angle, x, y, dx, dy, ...dashes]`. The family is lines at `angle` degrees through the base point
 * `(x, y)`; each next line is shifted by `dx` along the line and `dy` across it (the offset in the
 * LINE's own axes, as a `.pat` file writes it); `dashes` alternate a dash (positive), a gap
 * (negative) and a dot (0), and an empty list is a continuous line. Lengths in millimetres.
 */
export type PatternLine = readonly number[];

/**
 * The definitions of the predefined DXF patterns the materials name ({@link HatchMeta.dxfPattern}),
 * at scale 1 in the units of `acadiso.pat`, the metric pattern file AutoCAD resolves a pattern name
 * with when the drawing is metric (`$MEASUREMENT` 1, which `src/export/dxf.ts` writes): the
 * `acad.pat` definitions in millimetres (`acad.pat` × 25.4). Every name the materials use is a
 * standard one, so none is invented here.
 *
 * Source: ezdxf (MIT licence, Manfred Moitzi), `ezdxf/tools/_iso_pattern.py` of ezdxf 1.4.5, whose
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

/** Is `name` one of the patterns a room's `floor` takes? */
export function isFloorMaterial(name: string): name is FloorMaterial {
  return (FLOOR_MATERIALS as readonly string[]).includes(name);
}

/** Is `name` one of the floor-only patterns? */
export function isFloorPattern(name: string): name is FloorPattern {
  return (FLOOR_PATTERNS as readonly string[]).includes(name);
}

/** Is `name` one of the ground materials an `outdoor` surface fills with? */
export function isGroundMaterial(name: string): name is GroundMaterial {
  return (GROUND_MATERIALS as readonly string[]).includes(name);
}

export function isKnownMaterial(name: string): name is Material {
  return (KNOWN_MATERIALS as readonly string[]).includes(name);
}

/** Predefined DXF HATCH pattern name for a material (assumed known). */
export function dxfPatternName(material: string): string {
  return META[material]!.dxfPattern;
}

/** Whether a material is a solid (unpatterned) fill — drives the DXF solid flag. */
export function isSolidFill(material: string): boolean {
  return material === "none";
}

/** Render the `<pattern>` markup for a hatch spec (material assumed known). */
export function hatchPattern(spec: HatchSpec, base: Omit<HatchCtx, "scale" | "angle">): string {
  const meta = META[spec.material]!;
  const ctx = { ...base, ...spec.ink, scale: spec.scale, angle: spec.angle };
  return meta.build(hatchId(spec), spec.bare ? { ...ctx, base: "none" } : ctx, meta.period, meta.pen(ctx.thin));
}

/**
 * The repeat of a hatch spec's pattern at hatch module `gap`, in drawing units: the very product
 * its SVG builder draws its tile (or board pitch) with, `gap * period * scale`, in that order.
 */
export function hatchPeriodMm(spec: Pick<HatchSpec, "material" | "scale">, gap: number): number {
  return gap * META[spec.material]!.period * spec.scale;
}

/** The width a material's pattern lines are drawn with, from the drawing's `thin` pen ({@link HatchMeta.pen}). */
export function hatchPenMm(material: string, thin: number): number {
  return META[material]!.pen(thin);
}

/** A material's DXF pattern definition ({@link ACAD_ISO_PATTERNS}); empty for the solid fill. */
export function dxfPatternDef(material: string): readonly PatternLine[] {
  return ACAD_ISO_PATTERNS[META[material]!.dxfPattern] ?? [];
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
  const [c, s] = cosSin(turn);
  return dxfPatternDef(material).map(([a, x, y, dx, dy, ...dashes]) => {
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
 * The drawn size of one pattern tile for a hatch spec at hatch module `gap` (the drawing's
 * `sizes.hatchGap`): the larger of the `<pattern>`'s width and height. It is read off the
 * markup {@link hatchPattern} itself emits, through an exact formatter (this is a
 * measurement, never printed), so it is the tile the drawing gets and not a second table of
 * tile factors that could drift from the builders. The resolver holds it to the modelling
 * range; a tile that overflows reads `Infinity` here and is refused there.
 */
export function hatchTileMm(spec: HatchSpec, gap: number): number {
  const t = hatchTileSize(spec, gap);
  return Math.max(t.w, t.h);
}

/**
 * The drawn width and height of one pattern tile for a hatch spec at hatch module `gap`, read
 * off the markup {@link hatchPattern} emits (the same measurement as {@link hatchTileMm}, both
 * extents). `NaN` for a markup with no readable tile.
 */
export function hatchTileSize(spec: HatchSpec, gap: number): { w: number; h: number } {
  const markup = hatchPattern(spec, { fmt: String, gap, thin: 0, base: "", line: "" });
  const m = /^<pattern [^>]*?width="([^"]*)" height="([^"]*)"/.exec(markup);
  if (!m) return { w: Number.NaN, h: Number.NaN };
  return { w: Number(m[1]), h: Number(m[2]) };
}

/**
 * How a LEGEND swatch frames each ground pattern: `focus` is the point of the tile (as fractions
 * of its width and height) put at the swatch's centre, and `zoom` the scale the tile is drawn at
 * inside the swatch.
 *
 * A ground pattern's module is a real-world one (a 600 mm slab, a 150 mm board, turf tufts a
 * few per square metre), so its tile is bigger than a legend swatch, and a swatch that simply
 * shows whatever falls inside it at the drawing's origin is often blank: the slab grid missed
 * both joints. Each row below picks the window that shows the pattern's own marks — the slab
 * joints crossing, two boards and a butt joint — and shrinks the tile only where no window at
 * full size reads as the material (the waves, and the three scatters below). The plan's own
 * surfaces are untouched: this is read by the legend alone, and a wall material is never
 * re-framed.
 *
 * A SCATTER (turf tufts, gravel, the tarmac speckle) reads as its material only by showing
 * several marks, and its `zoom` follows from its own tile. A swatch is 3.267 × 1.7 hatch
 * modules on a sheet (`sheet-tables.ts`: the swatch column less its padding, by 0.6 of a row),
 * so a tile `t` modules square carrying `n` marks puts `n × 5.553 / (zoom × t)²` of them in a
 * swatch, and `zoom = √(n × 5.553 / (t² × N))` shows `N`:
 *
 *   - `gravel`  n = 16, t = 5,   N = 8 → 0.667
 *   - `tarmac`  n = 5,  t = 2.6, N = 8 → 0.717
 *   - `grass`   n = 4,  t = 6,   N = 6 → 0.321 (the fewest that read as turf: a tuft is three
 *     strokes, and at N = 8 they close up into a tick)
 *
 * `test/outdoor.test.ts` counts the marks each swatch holds, on a sheet and off one. The two
 * newer ground scatters and the floor-only patterns (card RM8.7) show their marks at full size —
 * a swatch holds about nineteen `sand` grains, nine `carpeting` dots, four `soil` cells, a run of
 * `timber` blocks — except `stone`, whose 5 × 3-module tile is shrunk to show its three courses.
 */
const GROUND_SWATCH_FRAME: Readonly<
  Record<GroundMaterial | FloorPattern, { zoom: number; focus: readonly [number, number] }>
> = {
  grass: { zoom: 0.32, focus: [0.5, 0.5] },
  planting: { zoom: 1, focus: [0.5, 0.5] },
  paving: { zoom: 1, focus: [0.5, 0.5] },
  deck: { zoom: 1, focus: [0.6, 0.5] },
  gravel: { zoom: 0.67, focus: [0.5, 0.5] },
  water: { zoom: 0.55, focus: [0.5, 0.5] },
  tarmac: { zoom: 0.72, focus: [0.5, 0.5] },
  sand: { zoom: 1, focus: [0.5, 0.5] },
  soil: { zoom: 1, focus: [0.5, 0.5] },
  timber: { zoom: 1, focus: [0.5, 0.5] },
  carpeting: { zoom: 1, focus: [0.5, 0.5] },
  stone: { zoom: 0.6, focus: [0.5, 0.5] },
};

/**
 * The pattern `origin` and `zoom` a legend swatch centred at `centre` fills a ground material or a
 * floor-only pattern with (see {@link GROUND_SWATCH_FRAME}) — or `null` for a wall material, whose
 * swatch keeps the drawing's own anchoring.
 */
export function groundSwatchFrame(
  spec: HatchSpec,
  gap: number,
  centre: { x: number; y: number },
): { origin: { x: number; y: number }; zoom: number } | null {
  if (!isGroundMaterial(spec.material) && !isFloorPattern(spec.material)) return null;
  const f = GROUND_SWATCH_FRAME[spec.material];
  const t = hatchTileSize(spec, gap);
  return {
    origin: { x: centre.x - f.zoom * f.focus[0] * t.w, y: centre.y - f.zoom * f.focus[1] * t.h },
    zoom: f.zoom,
  };
}
