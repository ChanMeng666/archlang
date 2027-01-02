/**
 * The check `transform --scale` makes before it writes (card RM9.7): the plan and the text about to be
 * written are both resolved, storey by storey, and compared element by element. Nothing here reads which
 * numbers were rewritten.
 *
 * **It refuses what it does not know.** Every public field of every resolved element, and of the plan
 * itself, is walked. A number is compared by the rule its kind and path have in {@link RULES}, or it is on
 * the list of what is not compared ({@link NOT_COMPARED}, each with its reason, printed with every
 * answer); a number with neither is refused by name (`unregistered`), and so is a kind with no row. A
 * text or a flag must be unchanged.
 *
 * The rules:
 * - `coord`: a corner of an outline (room, outdoor surface, void, wall, fence, route, furniture `polygon` and `back`). It is the old one
 *   times `k` within the tolerance, and coordinates that were equal are still equal, over all storeys.
 * - `point`: a coordinate of something drawn at a point (a dimension, a section mark, an axis, an arc's
 *   centre, a label, a placed instance, the site boundary): the old one times `k` within the tolerance.
 * - `len`: a radius: the old one times `k` within the tolerance.
 * - `same`: a size that stays (a thickness, a width, a height, an angle, a count).
 * - by the kind's own comparison: a room's far edges and a round room's four extreme points; where a
 *   door, a window, an opening, a piece of furniture, a column, a stair, an elevator, an escalator and a
 *   roof window stand; a roof, by its distance from the walls; a void over a stair.
 *
 * The tolerance is half the `grid`, or 0.5 mm without one. For a thing the compiler puts on the grid
 * (what is placed by a written `at`), the old place may itself be half a grid from what was written:
 * only when the written coordinate was off the grid is `k` times half a grid added.
 *
 * Rooms are also compared pair by pair: two that shared a stretch of edge still share one, and two that
 * did not overlap still do not.
 *
 * Cost: two resolves; one pass over the fields of every element of every storey, with maps keyed by
 * coordinate; rooms are swept in order of their left edge, so a pair is looked at only when their boxes
 * touch along x. A void is compared with the stairs of its storey and the one below.
 */

import { unsnappedOpeningAt } from "../opening-relation.js";
import { polygonLabelPoint } from "../geometry/polygon.js";
import { resolvePlan } from "../index.js";
import type { ResolvedElement, ResolvedPlan, RWall } from "../ir/types.js";
import { lex, type Token } from "../lexer.js";
import type { World } from "../world.js";
import { sameFootprint, stairUnder } from "./transform.js";

export type CheckRefusalReason =
  "not-uniform" | "fixed-changed" | "stair-void" | "edge-parted" | "new-overlap" | "unregistered" | "comparison-failed";

export interface CheckRefusal {
  ok: false;
  reason: CheckRefusalReason;
  error: string;
  /** The storey the refusal is about, in a plan with `level` blocks. */
  level?: number;
  /** The element the refusal is about. */
  id?: string;
  /** How far the named coordinate is from where it should be, in mm. */
  off_mm?: number;
}

export interface CheckPassed {
  ok: true;
  /** Storeys compared. */
  storeys: number;
  /** Elements compared. */
  compared: number;
  /** The farthest any compared coordinate is from the old one times the factor, in mm, but for those
   *  {@link wider} counts. */
  max_error_mm: number;
  /** What was allowed: half the plan's `grid`, or 0.5 mm without one. */
  tolerance_mm: number;
  /** What was allowed of a thing placed by a written coordinate that was off the grid. */
  off_grid_tolerance_mm: number;
  /** The elements with a coordinate farther off than `tolerance_mm`, allowed because a size that stays sets how far
   *  it stands from what scales: how many, the farthest and the most that was allowed of one. */
  wider: Array<{ what: string; why: string; count: number; max_error_mm: number; tolerance_mm: number }>;
  /** What this plan holds that was not compared, each with the reason. */
  not_compared: Array<{ what: string; why: string; count: number }>;
}

/** What is never compared, and why. Printed with every answer and named in the command's help. */
export const NOT_COMPARED = [
  {
    what: "furniture placed in a room by an anchor",
    why: "it stands off the faces of the walls, half a wall's thickness from the room's edges: its size and its room are compared, its place is not",
  },
  {
    what: "a window at a corner",
    why: "it ends where two walls meet, so the walls place it: its sizes and its wall are compared",
  },
  {
    what: "the wall segment an opening stands on",
    why: "a copy of the wall, which is compared as a wall; the wall's id is compared",
  },
  {
    what: "a wall's list of openings",
    why: "a copy of the doors, windows and openings, each compared as an element",
  },
  {
    what: "a roof's heights",
    why: "they follow from the pitch, which stays, and the span, which scales",
  },
  {
    what: "a roof window's heights on the slope",
    why: "they follow from the roof's heights",
  },
  {
    what: "the sheet",
    why: "the paper and the drawing scale are fitted to the drawing after it is scaled",
  },
  {
    what: "the site boundary as written",
    why: "its expressions hold the rewritten numbers; the boundary they evaluate to is compared",
  },
  {
    what: "the neighbours of a round room",
    why: "shared edges and overlaps are worked out on straight edges",
  },
  {
    what: "the text of a radius or diameter dimension",
    why: "it is the measurement itself, which scales",
  },
  {
    what: "how a dimension's text is laid out",
    why: "staggering and call-outs are chosen by the room the text has, after scaling",
  },
  {
    what: "the compiler's own notes on an element",
    why: "fields named `_…` and source spans say how a statement was written, not what is drawn",
  },
] as const;

/** What is compared with a wider allowance than the tolerance, and why. Named in the command's help, and printed with
 *  every answer in which something needed it. */
export const WIDER = {
  dim: {
    what: "a dimension placed by what it measures",
    why: "an end on a wall's face is half the wall's thickness from the line that scales, and a wall's thickness stays",
  },
  roof: {
    what: "a roof's outline",
    why: "it stands as far outside the walls as it did, and that distance stays",
  },
  roof_window: {
    what: "a roof window's outline",
    why: "its width and its length stay",
  },
} as const;

const skipOf = (what: (typeof NOT_COMPARED)[number]["what"]): { skip: number } => ({
  skip: NOT_COMPARED.findIndex((n) => n.what === what),
});

type Rule = "coord" | "point" | "len" | "angle" | "same" | "own" | { skip: number };

/** How far an arc's angles may move, in radians: its ends and its centre are compared as points. */
const ANGLE = 1e-3;

/**
 * The rule of every number an element holds, by kind and by path (`points[].x`; a trailing `*` is any
 * path that starts so). `own` marks a path the kind's own comparison reads.
 */
const ARC: ReadonlyArray<readonly [string, Rule]> = [
  ["a.x", "point"],
  ["a.y", "point"],
  ["b.x", "point"],
  ["b.y", "point"],
  ["center.x", "point"],
  ["center.y", "point"],
  ["r", "len"],
  ["start", "angle"],
  ["sweep", "angle"],
];
const arc = (prefix: string): Array<readonly [string, Rule]> => ARC.map(([path, rule]) => [`${prefix}.${path}`, rule]);
const BOX: ReadonlyArray<readonly [string, Rule]> = [
  ["at.x", "own"],
  ["at.y", "own"],
  ["size.w", "own"],
  ["size.h", "own"],
];
const OPENING: ReadonlyArray<readonly [string, Rule]> = [
  ["at.x", "own"],
  ["at.y", "own"],
  ["width", "own"],
  ["head", "same"],
  ["sill", "same"],
  ["open", "same"],
  ["lift.*", "same"],
  ["leaf", "same"],
  ["clearOpening", "same"],
  ["on.landing", "same"],
  ["host.*", skipOf("the wall segment an opening stands on")],
];
const SIZED: ReadonlyArray<readonly [string, Rule]> = [
  ["at.x", "own"],
  ["at.y", "own"],
  ["size.w", "same"],
  ["size.h", "same"],
];

export const RULES: Readonly<Record<string, ReadonlyArray<readonly [string, Rule]>>> = {
  room: [
    ...BOX,
    ["poly[].x", "coord"],
    ["poly[].y", "coord"],
    ["circle.c.x", "own"],
    ["circle.c.y", "own"],
    ["circle.r", "own"],
    ["edges[].a.x", "coord"],
    ["edges[].a.y", "coord"],
    ["edges[].b.x", "coord"],
    ["edges[].b.y", "coord"],
    ...arc("edges[].arc"),
    ["labelAt.x", "own"],
    ["labelAt.y", "own"],
    ["boards.*", "same"],
    ["floorOffset", "same"],
  ],
  outdoor: [...BOX, ["poly[].x", "coord"], ["poly[].y", "coord"], ["steps.*", "same"]],
  void: [
    ...BOX,
    ["poly[].x", "own"],
    ["poly[].y", "own"],
    ["parts[].at.x", "own"],
    ["parts[].at.y", "own"],
    ["parts[].size.w", "own"],
    ["parts[].size.h", "own"],
    ["railEdges[]", "same"],
  ],
  wall: [
    ["points[].x", "coord"],
    ["points[].y", "coord"],
    ...arc("arcs[]"),
    ["thickness", "same"],
    ["height", "same"],
    ["hatchScale", "same"],
    ["hatchAngle", "same"],
    ["openings[].*", skipOf("a wall's list of openings")],
  ],
  fence: [
    ["points[].x", "coord"],
    ["points[].y", "coord"],
  ],
  route: [
    ["points[].x", "coord"],
    ["points[].y", "coord"],
  ],
  door: OPENING,
  window: OPENING,
  opening: OPENING,
  furniture: [...SIZED, ["rotate", "same"], ["poly[].x", "coord"], ["poly[].y", "coord"]],
  column: SIZED,
  elevator: SIZED,
  escalator: SIZED,
  stair: [...BOX, ["width", "same"], ["flights[].*", "own"], ["landings[].*", "own"]],
  roof: [["*", "own"]],
  roof_window: [
    ["at.x", "own"],
    ["at.y", "own"],
    ["width", "same"],
    ["length", "same"],
    ["footprint[].x", "own"],
    ["footprint[].y", "own"],
    ["sill", skipOf("a roof window's heights on the slope")],
    ["head", skipOf("a roof window's heights on the slope")],
  ],
  dim: [
    ["from.x", "own"],
    ["from.y", "own"],
    ["to.x", "own"],
    ["to.y", "own"],
    ["witness.*", "own"],
    ["offset", "same"],
    ["text", "own"],
    ["stagger", skipOf("how a dimension's text is laid out")],
    ["calloutFrom", skipOf("how a dimension's text is laid out")],
    ["textAt", skipOf("how a dimension's text is laid out")],
  ],
  section: [
    ["from.x", "point"],
    ["from.y", "point"],
    ["to.x", "point"],
    ["to.y", "point"],
    ["toward.x", "point"],
    ["toward.y", "point"],
  ],
  walls: [
    ["exterior", "same"],
    ["partition", "same"],
    ["pairs[].width", "same"],
  ],
};

/** A piece of furniture drawn by its outline: its corners are written coordinates, so the whole piece scales. */
const OUTLINED_FURNITURE: ReadonlyArray<readonly [string, Rule]> = [
  ...BOX,
  ["poly[].x", "coord"],
  ["poly[].y", "coord"],
];

/** A piece drawn from its back line: the line scales and the depth stays, so the box and the corners in front are worked
 *  out from the two, and only the line and the depth are compared. */
const BACK_LINE_FURNITURE: ReadonlyArray<readonly [string, Rule]> = [
  ...BOX,
  ["rotate", "same"],
  ["poly[].x", "own"],
  ["poly[].y", "own"],
];

/** The kinds of element the comparison has a row for. A kind without one is refused. */
export const COMPARED_KINDS: readonly string[] = Object.keys(RULES);

/** The rule of every number the plan itself holds, outside its elements. */
const PLAN_RULES: ReadonlyArray<readonly [string, Rule]> = [
  ["grid", "same"],
  ["scale", skipOf("the sheet")],
  ["level", "same"],
  ["elevation", "same"],
  ["storeyHeight", "same"],
  ["north.deg", "same"],
  ["theme.*", "same"],
  ["styles.*", "same"],
  ["title.*", "same"],
  ["sheetText.*", "same"],
  ["site.line", "same"],
  ["site.boundary[].*", skipOf("the site boundary as written")],
  ["siteBoundary[].x", "point"],
  ["siteBoundary[].y", "point"],
  ["axes[].pos", "own"],
  ["instances[].at.x", "point"],
  ["instances[].at.y", "point"],
  ["instances[].rotate", "same"],
  ["sheet.*", skipOf("the sheet")],
];

function ruleOf(rules: ReadonlyArray<readonly [string, Rule]> | undefined, path: string): Rule | undefined {
  for (const [pattern, rule] of rules ?? [])
    if (pattern === path || (pattern.endsWith("*") && path.startsWith(pattern.slice(0, -1)))) return rule;
  return undefined;
}

/** Two coordinates this close are one. */
const SAME = 1e-6;
/** A stretch of edge shorter than this, or an overlap narrower, is none. */
const TOUCH = 1e-3;

interface Storey {
  level: number | undefined;
  ir: ResolvedPlan;
}

interface Pt {
  x: number;
  y: number;
}

class Refused extends Error {
  constructor(readonly refusal: CheckRefusal) {
    super(refusal.error);
  }
}

const mm = (n: number): string => String(Math.round(n * 1000) / 1000);
const hidden = (key: string): boolean => key === "span" || key.startsWith("_") || key.endsWith("Span");

function storeysOf(source: string, world: World | undefined): Storey[] | undefined {
  const r = resolvePlan(source, world ? { world } : {});
  if (r.diagnostics.some((d) => d.severity === "error")) return undefined;
  if (r.levels.length > 0) return r.levels.map((l) => ({ level: l.level, ir: l.ir }));
  return r.ir ? [{ level: undefined, ir: r.ir }] : undefined;
}

/** Every element of a storey once: the statements' elements, the walls a statement derived, and the demolished ones that are only drawn. */
function elementsOf(ir: ResolvedPlan): ResolvedElement[] {
  const seen = new Set<ResolvedElement>();
  const out: ResolvedElement[] = [];
  for (const list of [ir.elements, ir.walls, ir.drawn?.elements ?? [], ir.drawn?.walls ?? []])
    for (const el of list)
      if (!seen.has(el)) {
        seen.add(el);
        out.push(el);
      }
  return out;
}

// ── straight outlines: shared edges and overlaps ──────────────────────────────────────────────

/** The corners of a room or an outdoor surface with straight edges; nothing for a round one. */
function outline(el: ResolvedElement): Pt[] | undefined {
  if (el.kind !== "room" && el.kind !== "outdoor") return undefined;
  if (el.kind === "room" && el.circle) return undefined;
  if (el.poly) return el.poly;
  const { x, y } = el.at;
  return [
    { x, y },
    { x: x + el.size.w, y },
    { x: x + el.size.w, y: y + el.size.h },
    { x, y: y + el.size.h },
  ];
}

/** How long a stretch two segments share on one line; 0 when they are not on one line. */
function sharedStretch(a: Pt, b: Pt, c: Pt, d: Pt): number {
  const [ux, uy] = [b.x - a.x, b.y - a.y];
  const length = Math.hypot(ux, uy);
  if (length < TOUCH) return 0;
  const off = (p: Pt): number => Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux) / length;
  if (off(c) > TOUCH || off(d) > TOUCH) return 0;
  const along = (p: Pt): number => ((p.x - a.x) * ux + (p.y - a.y) * uy) / length;
  const [lo, hi] = [Math.min(along(c), along(d)), Math.max(along(c), along(d))];
  return Math.min(length, hi) - Math.max(0, lo);
}

function shareEdge(p: readonly Pt[], q: readonly Pt[]): boolean {
  for (let i = 0; i < p.length; i++)
    for (let j = 0; j < q.length; j++)
      if (sharedStretch(p[i]!, p[(i + 1) % p.length]!, q[j]!, q[(j + 1) % q.length]!) > TOUCH) return true;
  return false;
}

/** Whether `p` is inside the ring, not on its boundary. */
function strictlyInside(p: Pt, ring: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0; i < ring.length; i++) {
    const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
    const [ux, uy] = [b.x - a.x, b.y - a.y];
    const length = Math.hypot(ux, uy);
    if (length < SAME) continue;
    const off = Math.abs((p.x - a.x) * uy - (p.y - a.y) * ux) / length;
    const along = ((p.x - a.x) * ux + (p.y - a.y) * uy) / length;
    if (off <= TOUCH && along >= -TOUCH && along <= length + TOUCH) return false;
    if (a.y > p.y !== b.y > p.y && p.x < a.x + ((p.y - a.y) * ux) / uy) inside = !inside;
  }
  return inside;
}

/** Whether two segments cross at a point inside both. */
function cross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const side = (p: Pt, q: Pt, r: Pt): number => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
  const [d1, d2, d3, d4] = [side(c, d, a), side(c, d, b), side(a, b, c), side(a, b, d)];
  const apart = (m: number, n: number): boolean => (m > TOUCH && n < -TOUCH) || (m < -TOUCH && n > TOUCH);
  return apart(d1, d2) && apart(d3, d4);
}

/** Twice the signed area: its sign is the side of its edges a ring's floor is on. */
function turn(ring: readonly Pt[]): number {
  const o = ring[0]!;
  let area = 0;
  for (let i = 1; i + 1 < ring.length; i++) {
    const [a, b] = [ring[i]!, ring[i + 1]!];
    area += (a.x - o.x) * (b.y - o.y) - (b.x - o.x) * (a.y - o.y);
  }
  return area;
}

const middle = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

/** Whether two outlines share floor: edges that cross, a corner or an edge's middle of one inside the other, one
 *  inside the other whole, or a stretch of edge they share with the floor of both on one side of it (two rooms of
 *  one depth, one a little way into the other: no edge crosses, and no corner is inside). */
function overlap(p: readonly Pt[], q: readonly Pt[]): boolean {
  const turns = turn(p) * turn(q);
  for (let i = 0; i < p.length; i++)
    for (let j = 0; j < q.length; j++) {
      const [a, b, c, d] = [p[i]!, p[(i + 1) % p.length]!, q[j]!, q[(j + 1) % q.length]!];
      if (cross(a, b, c, d)) return true;
      const along = (b.x - a.x) * (d.x - c.x) + (b.y - a.y) * (d.y - c.y);
      if (along * turns > 0 && sharedStretch(a, b, c, d) > TOUCH) return true;
    }
  const reaches = (ring: readonly Pt[], other: readonly Pt[]): boolean =>
    ring.some((c, i) => strictlyInside(c, other) || strictlyInside(middle(c, ring[(i + 1) % ring.length]!), other));
  if (reaches(p, q) || reaches(q, p)) return true;
  return strictlyInside(polygonLabelPoint(p), q) || strictlyInside(polygonLabelPoint(q), p);
}

/** The pairs of outlines whose boxes touch along x, each once, as `i < j` of the elements' order. */
function pairs(rings: ReadonlyArray<Pt[] | undefined>): Set<string> {
  const boxes: Array<{ i: number; lo: number; hi: number }> = [];
  rings.forEach((ring, i) => {
    if (!ring) return;
    let [lo, hi] = [Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY];
    for (const c of ring) {
      lo = Math.min(lo, c.x);
      hi = Math.max(hi, c.x);
    }
    boxes.push({ i, lo, hi });
  });
  boxes.sort((a, b) => a.lo - b.lo);
  const out = new Set<string>();
  for (let a = 0; a < boxes.length; a++)
    for (let b = a + 1; b < boxes.length && boxes[b]!.lo <= boxes[a]!.hi + TOUCH; b++)
      out.add(`${Math.min(boxes[a]!.i, boxes[b]!.i)}:${Math.max(boxes[a]!.i, boxes[b]!.i)}`);
  return out;
}

// ── the comparison ────────────────────────────────────────────────────────────────────────────

export interface CompareOptions {
  world?: World;
  /** For the test of the refusal: a number `[kind, key, value]` added to every element of the kind. */
  extraField?: readonly [string, string, number];
}

/**
 * Compare the plan `before` with `after`, the text about to be written: the plan scaled by `k`.
 */
export function compareScaled(
  before: string,
  after: string,
  k: number,
  options: CompareOptions = {},
): CheckPassed | CheckRefusal {
  const { world, extraField } = options;
  const [was, now] = [storeysOf(before, world), storeysOf(after, world)];
  if (!was || !now || was.length !== now.length)
    return { ok: false, reason: "comparison-failed", error: "the two plans could not be compared storey by storey" };
  const grid = was[0]!.ir.grid;
  const tolerance = grid > 0 ? grid / 2 : 0.5;
  const offGridTolerance = grid > 0 ? tolerance * (1 + k) : tolerance;
  const onGrid = (c: number): boolean => grid <= 0 || Math.abs(c / grid - Math.round(c / grid)) <= SAME;
  const skipped = NOT_COMPARED.map(() => 0);
  const count = (what: (typeof NOT_COMPARED)[number]["what"]): void => {
    skipped[skipOf(what).skip]!++;
  };
  let worst = 0;
  const wider = new Map<keyof typeof WIDER, { count: number; off: number; allowed: number }>();
  let compared = 0;
  let sourceTokens: readonly Token[] | undefined;
  const points = new Map<number, Partial<Pt>>();

  type Written = Partial<Pt> | number | undefined;
  /** Literal axes of a point. Component statements use their own frame. */
  const writtenAt = (el: ResolvedElement, after?: string): Written => {
    if (!el.span || el._instance !== undefined || grid <= 0) return undefined;
    if ("host" in el) {
      const evaluated = unsnappedOpeningAt(el._written ?? el.at);
      if (evaluated) return evaluated;
    }
    sourceTokens ??= lex(before).tokens;
    const tokens = sourceTokens;
    const stop = el.span.end;
    let lo = 0;
    let hi = tokens.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (tokens[mid]!.start < el.span.start) lo = mid + 1;
      else hi = mid;
    }
    let open = after === undefined;
    // The lexer has already converted metric suffixes to mm. Require a delimiter so
    // the first operand of an expression never counts as a literal coordinate.
    const plain = (i: number, end: "comma" | "rparen"): number | undefined => {
      const sign = tokens[i]?.type;
      if (sign === "minus" || sign === "plus") i++;
      const n = tokens[i];
      if (n?.type !== "number" || n.num === undefined || tokens[i + 1]?.type !== end) return undefined;
      return sign === "minus" ? -n.num : n.num;
    };
    for (let t = lo; t + 1 < tokens.length && tokens[t]!.start < el.span.end; t++) {
      const tok = tokens[t]!;
      if (tok.type === "ident" && tok.value === after) open = true;
      if (!open || tok.type !== "ident" || tok.value !== "at") continue;
      if (tokens[t + 1]!.type !== "lparen") return undefined;
      // Find the outer comma once per written point, even inside a loop. A call in
      // the first coordinate can have commas of its own and a literal beside it.
      const cached = points.get(t);
      if (cached) return cached;
      const point: Partial<Pt> = {};
      for (let i = t + 2, depth = 0; i < tokens.length && tokens[i]!.start < stop; i++) {
        const type = tokens[i]!.type;
        if (type === "comma" && depth === 0) {
          point.x = plain(t + 2, "comma");
          point.y = plain(i + 1, "rparen");
          break;
        }
        if (type === "lparen" || type === "lbracket") depth++;
        if (type === "rparen" || type === "rbracket") {
          if (depth === 0) break;
          depth--;
        }
      }
      points.set(t, point);
      return point;
    }
    return undefined;
  };
  /** Whether the statement wrote a place off the grid: then the compiler had moved the old one onto it. */
  const wroteOffGrid = (written: Written, axis: 0 | 1): boolean => {
    const value = typeof written === "number" ? written : axis === 0 ? written?.x : written?.y;
    return value !== undefined && !onGrid(value);
  };

  try {
    // What every coordinate that was `c` on an axis becomes, over all storeys.
    const lines: [Map<number, { to: number; who: string }>, Map<number, { to: number; who: string }>] = [
      new Map(),
      new Map(),
    ];

    was.forEach((storey, n) => {
      const where = storey.level === undefined ? "" : `level ${storey.level}: `;
      const level = storey.level === undefined ? {} : { level: storey.level };
      const [a, b] = [elementsOf(storey.ir), elementsOf(now[n]!.ir)];
      const fail = (reason: CheckRefusalReason, id: string | undefined, error: string, off?: number): Refused =>
        new Refused({
          ok: false,
          reason,
          error: `${where}${error}`,
          ...level,
          ...(id === undefined ? {} : { id }),
          ...(off === undefined ? {} : { off_mm: Number(mm(off)) }),
        });
      if (a.length !== b.length || a.some((el, i) => el.kind !== b[i]!.kind || el.id !== b[i]!.id))
        throw fail("comparison-failed", undefined, "the scaled plan does not hold the same elements in the same order");

      /** The comparisons of one thing, named `who`. */
      const comparer = (who: string, id: string | undefined) => {
        let counted = false;
        const refuse = (reason: CheckRefusalReason, error: string, off?: number): Refused =>
          fail(reason, id, error, off);
        const axisName = (axis: 0 | 1): string => (axis === 0 ? "x" : "y");
        /** A coordinate that scales: within `allowed` of the old one times `k`; `aligned`: equal where it was equal. */
        const scales = (
          c: number,
          d: number,
          axis: 0 | 1,
          what: string,
          aligned: boolean,
          allowed = tolerance,
          loose?: keyof typeof WIDER,
        ): void => {
          const off = Math.abs(d - c * k);
          if (off > allowed + SAME)
            throw refuse(
              "not-uniform",
              `${who} would have ${what} at ${axisName(axis)} = ${mm(d)} mm, ${mm(off)} mm from ${mm(c * k)} mm (the old ${mm(c)} mm × ${k}); at most ${mm(allowed)} mm is allowed`,
              off,
            );
          if (loose === undefined || off <= tolerance + SAME) worst = Math.max(worst, off);
          else {
            const had = wider.get(loose) ?? { count: 0, off: 0, allowed: 0 };
            wider.set(loose, {
              count: had.count + (counted ? 0 : 1),
              off: Math.max(had.off, off),
              allowed: Math.max(had.allowed, allowed),
            });
            counted = true;
          }
          if (!aligned) return;
          const key = Math.round(c / SAME);
          const met = lines[axis].get(key);
          if (!met) lines[axis].set(key, { to: d, who });
          else if (Math.abs(met.to - d) > SAME)
            throw refuse(
              "not-uniform",
              `${who} and ${met.who} both had ${axisName(axis)} = ${mm(c)} mm and would be ${mm(Math.abs(met.to - d))} mm apart (${mm(d)} and ${mm(met.to)} mm): edges that met would leave a gap or overlap`,
              Math.abs(met.to - d),
            );
        };
        const length = (c: number, d: number, what: string, allowed = tolerance): void => {
          const off = Math.abs(d - c * k);
          if (off > allowed + SAME)
            throw refuse(
              "not-uniform",
              `${who} would have ${what} ${mm(d)} mm, ${mm(off)} mm from ${mm(c * k)} mm (the old ${mm(c)} mm × ${k}); at most ${mm(allowed)} mm is allowed`,
              off,
            );
          worst = Math.max(worst, off);
        };
        const stays = (c: unknown, d: unknown, what: string): void => {
          if (c === d) return;
          if (typeof c === "number" && typeof d === "number" && Math.abs(c - d) <= SAME) return;
          throw refuse(
            "fixed-changed",
            `${who} would have its ${what} changed from ${JSON.stringify(c)} to ${JSON.stringify(d)}: ${typeof c === "number" ? "a number that does not scale" : "a text or a setting, which this command never rewrites"}`,
          );
        };
        /**
         * Walk every public field of `p` and `q`. A number is compared by its rule; `own` and a skip leave
         * it to the caller; one with no rule is refused. Anything else must be unchanged.
         */
        const walk = (
          rules: ReadonlyArray<readonly [string, Rule]> | undefined,
          path: string,
          p: unknown,
          q: unknown,
        ): void => {
          const rule = ruleOf(rules, path);
          if (rule !== undefined && typeof rule === "object") {
            skipped[rule.skip]!++;
            return;
          }
          if (rule === "own") return;
          if (p === undefined || p === null || q === undefined || q === null) {
            if ((p ?? null) !== (q ?? null))
              throw refuse(
                "fixed-changed",
                `${who} would ${p === undefined || p === null ? "gain" : "lose"} its ${path}`,
              );
            return;
          }
          if (Array.isArray(p) || Array.isArray(q)) {
            if (!Array.isArray(p) || !Array.isArray(q) || p.length !== q.length)
              throw refuse("fixed-changed", `${who} would not have as many ${path} as it had`);
            p.forEach((item, i) => {
              walk(rules, `${path}[]`, item, q[i]);
            });
            return;
          }
          if (typeof p === "object" && typeof q === "object") {
            const keys = new Set([...Object.keys(p), ...Object.keys(q)]);
            for (const key of keys)
              if (!hidden(key))
                walk(
                  rules,
                  path ? `${path}.${key}` : key,
                  (p as Record<string, unknown>)[key],
                  (q as Record<string, unknown>)[key],
                );
            return;
          }
          if (typeof p !== "number" || typeof q !== "number") {
            stays(p, q, path);
            return;
          }
          if (rule === undefined)
            throw refuse(
              "unregistered",
              `${who} holds a number at \`${path}\` that this command has no rule for: it is not compared, so nothing is written`,
            );
          const axis = path.endsWith(".y") ? 1 : 0;
          if (rule === "same") stays(p, q, path);
          else if (rule === "angle") {
            if (Math.abs(p - q) > ANGLE) stays(p, q, path);
          } else if (rule === "len") length(p, q, `its ${path}`);
          else scales(p, q, axis, `its ${path}`, rule === "coord");
        };
        return { refuse, scales, length, stays, walk };
      };

      // The plan's own fields.
      {
        const c = comparer("the plan", undefined);
        const [p, q] = [storey.ir, now[n]!.ir] as unknown as [Record<string, unknown>, Record<string, unknown>];
        for (const key of new Set([...Object.keys(p), ...Object.keys(q)])) {
          if (hidden(key) || key === "elements" || key === "walls" || key === "drawn") continue;
          c.walk(PLAN_RULES, key, p[key], q[key]);
        }
        const [axesWas, axesNow] = [storey.ir.axes ?? [], now[n]!.ir.axes ?? []];
        axesWas.forEach((axis, i) => {
          const to = axesNow[i];
          if (to)
            comparer(`axis ${axis.label}`, undefined).scales(
              axis.pos,
              to.pos,
              axis.axis === "x" ? 0 : 1,
              "its line",
              false,
            );
        });
      }

      const wallsWas = new Map(a.filter((el): el is RWall => el.kind === "wall").map((w) => [w.id, w]));
      const wallsNow = new Map(b.filter((el): el is RWall => el.kind === "wall").map((w) => [w.id, w]));
      /** The walls' box: what a roof is measured from. */
      const extent = (walls: Iterable<RWall>): [number, number, number, number] | undefined => {
        let box: [number, number, number, number] | undefined;
        for (const w of walls)
          for (const p of w.points)
            box = box
              ? [Math.min(box[0], p.x), Math.min(box[1], p.y), Math.max(box[2], p.x), Math.max(box[3], p.y)]
              : [p.x, p.y, p.x, p.y];
        return box;
      };

      a.forEach((el, i) => {
        const to = b[i]!;
        const who = `${el.kind} "${el.id}"`;
        const c = comparer(who, el.id);
        count("the compiler's own notes on an element");
        const rules =
          el.kind === "furniture" && el._back
            ? BACK_LINE_FURNITURE
            : el.kind === "furniture" && el.poly
              ? OUTLINED_FURNITURE
              : RULES[el.kind];
        if (!rules)
          throw c.refuse(
            "unregistered",
            `${who} is a kind of element this command has no rules for: it is not compared, so nothing is written`,
          );
        compared++;

        /** A thing placed by a written coordinate: `at` is where it was, `written` what its statement said. */
        const placed = (at: number, moved: number, axis: 0 | 1, what: string, written: Written): void => {
          c.scales(at, moved, axis, what, false, wroteOffGrid(written, axis) ? offGridTolerance : tolerance);
        };
        const box = (
          p: { at: Pt; size: { w: number; h: number } },
          q: { at: Pt; size: { w: number; h: number } },
        ): void => {
          c.scales(p.at.x, q.at.x, 0, "its left edge", true);
          c.scales(p.at.y, q.at.y, 1, "its top edge", true);
          c.scales(p.at.x + p.size.w, q.at.x + q.size.w, 0, "its right edge", true);
          c.scales(p.at.y + p.size.h, q.at.y + q.size.h, 1, "its bottom edge", true);
        };
        /** Its near edge, its middle or its far edge is where it was times `k`: for a thing nothing wrote a coordinate for. */
        const anchored = (at: number, moved: number, half: number, axis: 0 | 1): void => {
          let off = Number.POSITIVE_INFINITY;
          for (const h of [-half, 0, half]) off = Math.min(off, Math.abs(moved + h - (at + h) * k));
          if (off > tolerance + SAME)
            throw c.refuse(
              "not-uniform",
              `${who} would be ${mm(off)} mm along ${axis === 0 ? "x" : "y"} from where its edge or its middle was × ${k}; at most ${mm(tolerance)} mm is allowed`,
              off,
            );
          worst = Math.max(worst, off);
        };
        const corner = (p: { at: Pt }, q: { at: Pt }): void => {
          const written = writtenAt(el);
          placed(p.at.x, q.at.x, 0, "its corner", written);
          placed(p.at.y, q.at.y, 1, "its corner", written);
        };
        /** The thickest wall of the storey, halved: how far a wall's face is from its line. */
        const halfWall = (): number => {
          let thickest = 0;
          for (const w of wallsWas.values()) thickest = Math.max(thickest, w.thickness);
          return thickest / 2;
        };

        if (extraField && el.kind === extraField[0]) c.walk(rules, extraField[1], extraField[2], extraField[2]);

        if (el.kind === "void" && to.kind === "void") {
          const stair = stairUnder(el, storey.ir, was[n - 1]?.ir);
          if (stair) {
            if (!sameFootprint(el, stair))
              throw c.refuse(
                "stair-void",
                `void "${el.id}" lies over stair "${stair.id}" and is not its size: a stair keeps its size, so the opening over it cannot be scaled; make the void the stair's size, or scale the two by hand`,
              );
            const moved = stairUnder(to, now[n]!.ir, now[n - 1]?.ir);
            if (!moved || moved.id !== stair.id || !sameFootprint(to, moved))
              throw c.refuse("stair-void", `void "${el.id}" would no longer lie exactly over stair "${stair.id}"`);
          } else if (el.poly && to.poly && el.poly.length === to.poly.length) {
            el.poly.forEach((p, j) => {
              c.scales(p.x, to.poly![j]!.x, 0, `corner ${j + 1}`, true);
              c.scales(p.y, to.poly![j]!.y, 1, `corner ${j + 1}`, true);
            });
          } else {
            box(el, to);
            (el.parts ?? []).forEach((part, j) => {
              const other = to.parts?.[j];
              if (other) box(part, other);
            });
          }
          // The corners are compared above or left to the stair; the walk still asks for the same fields.
          if (!stair && (el.poly?.length !== to.poly?.length || el.parts?.length !== to.parts?.length))
            throw c.refuse("not-uniform", `${who} would not have the same outline`);
        } else if ((el.kind === "room" && to.kind === "room") || (el.kind === "outdoor" && to.kind === "outdoor")) {
          if (el.kind === "room" && to.kind === "room" && el.circle && to.circle) {
            // A round room by its four extreme points.
            for (const sign of [-1, 1]) {
              c.scales(el.circle.c.x + sign * el.circle.r, to.circle.c.x + sign * to.circle.r, 0, "its outline", false);
              c.scales(el.circle.c.y + sign * el.circle.r, to.circle.c.y + sign * to.circle.r, 1, "its outline", false);
            }
            count("the neighbours of a round room");
          } else box(el, to);
          if (el.kind === "room" && to.kind === "room" && el.labelAt && to.labelAt) {
            const written = writtenAt(el, "label");
            placed(el.labelAt.x, to.labelAt.x, 0, "its label", written);
            placed(el.labelAt.y, to.labelAt.y, 1, "its label", written);
          }
        } else if (el.kind === "dim" && to.kind === "dim") {
          // `dim faces` and `dim clear` measure to the faces of the walls, half a thickness from their lines, which stays;
          // a `dim` of a curve or of an instance is placed by what it measures. Any other is held to the tolerance.
          const loose = el._curve !== undefined || el._instance !== undefined || !el.span || el._measure !== undefined;
          const slack = tolerance + (loose ? Math.abs(1 - k) * halfWall() : 0);
          const ends: Array<[Pt | undefined, Pt | undefined, string]> = [
            [el.from, to.from, "its start"],
            [el.to, to.to, "its end"],
            [el.witness?.from, to.witness?.from, "its witness line"],
            [el.witness?.to, to.witness?.to, "its witness line"],
          ];
          for (const [p, q, what] of ends) {
            if (!p || !q) {
              c.stays(p === undefined, q === undefined, "witness line");
              continue;
            }
            c.scales(p.x, q.x, 0, what, false, slack, "dim");
            c.scales(p.y, q.y, 1, what, false, slack, "dim");
          }
          if (el._curve) count("the text of a radius or diameter dimension");
          else c.stays(el.text, to.text, "text");
        } else if (
          (el.kind === "door" && to.kind === "door") ||
          (el.kind === "window" && to.kind === "window") ||
          (el.kind === "opening" && to.kind === "opening")
        ) {
          // An opening `walls from rooms` derived between two rooms is as wide as what they share.
          if ("_derived" in el && el._derived && el.host && to.host) {
            // As wide as the stretch of wall it stands on, less the returns at its ends, which stay.
            const run = (h: { a: Pt; b: Pt }): number => Math.hypot(h.b.x - h.a.x, h.b.y - h.a.y);
            const [returns, returnsNow] = [run(el.host) - el.width, run(to.host) - to.width];
            if (Math.abs(returns - returnsNow) > 2 * tolerance + SAME)
              throw c.refuse(
                "not-uniform",
                `${who} would leave ${mm(returnsNow)} mm of its wall beside it where it left ${mm(returns)} mm`,
              );
          } else c.stays(el.width, to.width, "width");
          if (el.kind === "window" && el._corner) count("a window at a corner");
          else {
            // The middle of the opening, on its wall.
            const written = writtenAt(el);
            placed(el.at.x, to.at.x, 0, "its middle", written);
            placed(el.at.y, to.at.y, 1, "its middle", written);
          }
        } else if (el.kind === "furniture" && to.kind === "furniture" && el._back) {
          const [line, moved] = [el._back, to._back];
          if (line.points.length !== moved?.points.length)
            throw c.refuse("comparison-failed", `${who} would have another number of points on its \`back\` line`);
          line.points.forEach((p, j) => {
            c.scales(p.x, moved.points[j]!.x, 0, `point ${j + 1} of its back line`, true);
            c.scales(p.y, moved.points[j]!.y, 1, `point ${j + 1} of its back line`, true);
          });
          c.stays(line.depth, moved.depth, "depth");
          c.stays(line.side, moved.side, "side");
        } else if (el.kind === "furniture" && to.kind === "furniture" && el.poly) {
          box(el, to);
        } else if (el.kind === "furniture" && to.kind === "furniture") {
          const mode = el._authored?.mode;
          const [mid, midNow] = [
            { x: el.at.x + el.size.w / 2, y: el.at.y + el.size.h / 2 },
            { x: to.at.x + to.size.w / 2, y: to.at.y + to.size.h / 2 },
          ];
          const edge = el._authored?.mode === "against-edge" ? el._authored.edge : undefined;
          if (mode === "anchor" || (mode === undefined && el._placement === "anchored"))
            count("furniture placed in a room by an anchor");
          else if (edge !== undefined) {
            // Against a room's edge: along it, its middle is where it was times `k`; off it, as far as it stood.
            const dot = edge.lastIndexOf(".");
            const [roomId, side] = [edge.slice(0, dot), edge.slice(dot + 1)];
            const find = (list: readonly ResolvedElement[]) => list.find((r) => r.kind === "room" && r.id === roomId);
            const [room, roomNow] = [find(a), find(b)];
            if (
              room?.kind !== "room" ||
              roomNow?.kind !== "room" ||
              room.poly ||
              room.circle ||
              !["left", "right", "top", "bottom"].includes(side)
            )
              throw c.refuse(
                "not-uniform",
                `${who} stands against an edge (${edge}) that cannot be found on both sides`,
              );
            const upright = side === "left" || side === "right";
            const line = (r: typeof room): number =>
              side === "left"
                ? r.at.x
                : side === "right"
                  ? r.at.x + r.size.w
                  : side === "top"
                    ? r.at.y
                    : r.at.y + r.size.h;
            const written = el._authored?.mode === "against-edge" ? el._authored.offset : undefined;
            c.scales(
              upright ? mid.y : mid.x,
              upright ? midNow.y : midNow.x,
              upright ? 1 : 0,
              "its middle, along its edge,",
              false,
              wroteOffGrid(written, 0) ? offGridTolerance : tolerance,
            );
            const [off, offNow] = [
              (upright ? mid.x : mid.y) - line(room),
              (upright ? midNow.x : midNow.y) - line(roomNow),
            ];
            if (Math.abs(off - offNow) > tolerance + SAME)
              throw c.refuse(
                "not-uniform",
                `${who} would stand ${mm(Math.abs(off - offNow))} mm nearer to or farther from the edge it is against`,
              );
          } else if (mode === "against" || el._againstWall !== undefined) {
            // Along its wall its middle is where it was times `k`; off the wall it stands as far as it stood.
            const [wall, wallNow] = [wallsWas.get(el._againstWall ?? ""), wallsNow.get(el._againstWall ?? "")];
            const authored = el._authored?.mode === "against" ? el._authored.segment : undefined;
            const seg = wall ? (authored !== undefined ? { i: authored } : nearestSegment(wall, mid)) : undefined;
            if (!wall || !wallNow || !seg || wall.points.length !== wallNow.points.length || !wall.points[seg.i])
              throw c.refuse("not-uniform", `${who} stands against a wall that cannot be found on both sides`);
            const [p, q] = [wall.points[seg.i]!, wall.points[(seg.i + 1) % wall.points.length]!];
            const [pn, qn] = [wallNow.points[seg.i]!, wallNow.points[(seg.i + 1) % wallNow.points.length]!];
            const run = Math.hypot(q.x - p.x, q.y - p.y) || 1;
            const runNow = Math.hypot(qn.x - pn.x, qn.y - pn.y) || 1;
            // Where its middle is along the wall's direction, measured from the plan's origin, not the wall's start.
            const along = (mid.x * (q.x - p.x) + mid.y * (q.y - p.y)) / run;
            const alongNow = (midNow.x * (qn.x - pn.x) + midNow.y * (qn.y - pn.y)) / runNow;
            const off = Math.abs(((mid.x - p.x) * (q.y - p.y) - (mid.y - p.y) * (q.x - p.x)) / run);
            const offNow = Math.abs(((midNow.x - pn.x) * (qn.y - pn.y) - (midNow.y - pn.y) * (qn.x - pn.x)) / runNow);
            const offset = el._authored?.mode === "against" ? el._authored.offset : undefined;
            c.length(
              along,
              alongNow,
              "its middle, along its wall, at",
              wroteOffGrid(offset, 0) ? offGridTolerance : tolerance,
            );
            if (Math.abs(off - offNow) > tolerance + SAME)
              throw c.refuse(
                "not-uniform",
                `${who} would stand ${mm(Math.abs(off - offNow))} mm nearer to or farther from its wall`,
              );
          } else if (mode === "centered") {
            c.scales(mid.x, midNow.x, 0, "its middle", false);
            c.scales(mid.y, midNow.y, 1, "its middle", false);
          } else if (el._placement === "absolute") corner(el, to);
          else {
            anchored(mid.x, midNow.x, el.size.w / 2, 0);
            anchored(mid.y, midNow.y, el.size.h / 2, 1);
          }
        } else if (
          (el.kind === "column" && to.kind === "column") ||
          (el.kind === "elevator" && to.kind === "elevator") ||
          (el.kind === "escalator" && to.kind === "escalator")
        ) {
          corner(el, to);
        } else if (el.kind === "stair" && to.kind === "stair") {
          c.stays(el.size.w, to.size.w, "width");
          c.stays(el.size.h, to.size.h, "depth");
          const pieces = (s: typeof el): Array<{ at: Pt; size: { w: number; h: number } }> => [
            ...(s.flights ?? []),
            ...(s.landings ?? []),
          ];
          const [p, q] = [pieces(el), pieces(to)];
          if (
            (el.flights?.length ?? -1) !== (to.flights?.length ?? -1) ||
            (el.landings?.length ?? -1) !== (to.landings?.length ?? -1)
          )
            throw c.refuse("not-uniform", `${who} would not have the same pieces`);
          c.walk(
            [["*", "same"]],
            "pieces",
            p.map((piece) => ({ ...piece, at: undefined })),
            q.map((piece) => ({ ...piece, at: undefined })),
          );
          if (p.length === 0) corner(el, to);
          else {
            // The pieces move by one step; one of them is placed at the old place times `k`.
            const step = { x: q[0]!.at.x - p[0]!.at.x, y: q[0]!.at.y - p[0]!.at.y };
            let nearest = Number.POSITIVE_INFINITY;
            p.forEach((piece, j) => {
              const moved = q[j]!;
              const apart = Math.max(
                Math.abs(moved.at.x - piece.at.x - step.x),
                Math.abs(moved.at.y - piece.at.y - step.y),
              );
              if (apart > SAME)
                throw c.refuse(
                  "not-uniform",
                  `the pieces of ${who} would move ${mm(apart)} mm apart: a stair moves as one piece`,
                  apart,
                );
              nearest = Math.min(
                nearest,
                Math.max(Math.abs(moved.at.x - piece.at.x * k), Math.abs(moved.at.y - piece.at.y * k)),
              );
            });
            if (nearest > tolerance + SAME)
              throw c.refuse(
                "not-uniform",
                `no piece of ${who} would be where it was × ${k}: the nearest is ${mm(nearest)} mm off; at most ${mm(tolerance)} mm is allowed`,
                nearest,
              );
            worst = Math.max(worst, nearest);
          }
        } else if (el.kind === "roof" && to.kind === "roof") {
          // A roof stands a fixed distance outside the walls: each side of it is as far from them as it was.
          const [walls, wallsAfter] = [extent(wallsWas.values()), extent(wallsNow.values())];
          const ringBox = (ring: readonly Pt[]): [number, number, number, number] => {
            let out: [number, number, number, number] = [ring[0]!.x, ring[0]!.y, ring[0]!.x, ring[0]!.y];
            for (const p of ring)
              out = [Math.min(out[0], p.x), Math.min(out[1], p.y), Math.max(out[2], p.x), Math.max(out[3], p.y)];
            return out;
          };
          if (el.ring.length !== to.ring.length || el.ring.length === 0)
            throw c.refuse("not-uniform", `${who} would not have the same outline`);
          let reach = 0;
          if (walls && wallsAfter) {
            const [r, rn] = [ringBox(el.ring), ringBox(to.ring)];
            for (let side = 0; side < 4; side++) {
              const [margin, marginNow] = [r[side]! - walls[side]!, rn[side]! - wallsAfter[side]!];
              reach = Math.max(reach, Math.abs(margin));
              if (Math.abs(margin - marginNow) > 2 * tolerance + SAME)
                throw c.refuse(
                  "not-uniform",
                  `${who} would reach ${mm(marginNow)} mm past the walls on one side where it reached ${mm(margin)} mm`,
                  Math.abs(margin - marginNow),
                );
            }
          }
          // Every point of it is the old one times `k`, give or take what that fixed reach makes of it.
          const slack = tolerance + Math.abs(1 - k) * reach;
          const roofWalk = (path: string, p: unknown, q: unknown): void => {
            if (p === undefined || p === null || q === undefined || q === null) {
              c.stays(p ?? null, q ?? null, path);
              return;
            }
            if (Array.isArray(p) && Array.isArray(q)) {
              if (p.length !== q.length)
                throw c.refuse("not-uniform", `${who} would not have as many ${path} as it had`);
              p.forEach((item, j) => {
                roofWalk(`${path}[]`, item, q[j]);
              });
            } else if (typeof p === "object" && typeof q === "object") {
              for (const key of new Set([...Object.keys(p), ...Object.keys(q)]))
                if (!hidden(key))
                  roofWalk(`${path}.${key}`, (p as Record<string, unknown>)[key], (q as Record<string, unknown>)[key]);
            } else if (typeof p === "number" && typeof q === "number") {
              if (path.endsWith(".x") || path.endsWith(".y"))
                c.scales(p, q, path.endsWith(".y") ? 1 : 0, `its ${path}`, false, slack, "roof");
              else count("a roof's heights");
            } else c.stays(p, q, path);
          };
          roofWalk("roof", el, to);
        } else if (el.kind === "roof_window" && to.kind === "roof_window") {
          corner(el, to);
          const slack = tolerance + Math.abs(1 - k) * Math.max(el.width, el.length);
          if (el.footprint.length !== to.footprint.length)
            throw c.refuse("not-uniform", `${who} would not have the same outline`);
          el.footprint.forEach((p, j) => {
            c.scales(p.x, to.footprint[j]!.x, 0, "its outline", false, slack, "roof_window");
            c.scales(p.y, to.footprint[j]!.y, 1, "its outline", false, slack, "roof_window");
          });
        }
        c.walk(rules, "", el, to);
      });

      // Pair by pair: rooms that shared a stretch of edge still share one, and none overlap that did not.
      const [ringsWas, ringsNow] = [a.map(outline), b.map(outline)];
      for (const pair of new Set([...pairs(ringsWas), ...pairs(ringsNow)])) {
        const [i, j] = pair.split(":").map(Number) as [number, number];
        const [p, q, pn, qn] = [ringsWas[i], ringsWas[j], ringsNow[i], ringsNow[j]];
        if (!p || !q || !pn || !qn) continue;
        const names = `${a[i]!.kind} "${a[i]!.id}" and ${a[j]!.kind} "${a[j]!.id}"`;
        if (shareEdge(p, q) && !shareEdge(pn, qn))
          throw fail(
            "edge-parted",
            a[i]!.id,
            `${names} shared an edge and would no longer: one of them is rounded away from the other`,
          );
        if (!overlap(p, q) && overlap(pn, qn))
          throw fail(
            "new-overlap",
            a[i]!.id,
            `${names} did not overlap and would: one of them is rounded into the other`,
          );
      }
    });
  } catch (e) {
    if (e instanceof Refused) return e.refusal;
    throw e;
  }
  return {
    ok: true,
    storeys: was.length,
    compared,
    max_error_mm: Number(mm(worst)),
    tolerance_mm: tolerance,
    off_grid_tolerance_mm: Number(mm(offGridTolerance)),
    wider: [...wider].map(([key, { count, off, allowed }]) => ({
      ...WIDER[key],
      count,
      max_error_mm: Number(mm(off)),
      tolerance_mm: Number(mm(allowed)),
    })),
    not_compared: NOT_COMPARED.map((n, i) => ({ ...n, count: skipped[i]! })).filter((n) => n.count > 0),
  };
}

/** The segment of a wall nearest to a point. */
function nearestSegment(wall: RWall, p: Pt): { i: number } | undefined {
  let best: { i: number; d: number } | undefined;
  const last = wall.closed ? wall.points.length : wall.points.length - 1;
  for (let i = 0; i < last; i++) {
    const [a, b] = [wall.points[i]!, wall.points[(i + 1) % wall.points.length]!];
    const [ux, uy] = [b.x - a.x, b.y - a.y];
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * ux + (p.y - a.y) * uy) / (ux * ux + uy * uy || 1)));
    const d = Math.hypot(p.x - a.x - t * ux, p.y - a.y - t * uy);
    if (!best || d < best.d) best = { i, d };
  }
  return best;
}
