/**
 * Free dimensions left behind by a shortened wall (card RM9.368): an OFFLINE comparison of one plan
 * before and after an edit. It suggests what to review; it is not a lint rule, changes no source and
 * defines no protocol between drafts.
 *
 * A written `dim (x,y)->(x,y)` measures two coordinates, so after `wall id=w` is shortened it still
 * reads correctly from where the wall used to end. One draft alone cannot show that: the evidence is
 * what the endpoint stood on BEFORE. So an endpoint is judged only when, in the before draft, it lies
 * on the drawn end cap of exactly one wall with a written id, in the dimension's own storey and
 * instance, and nothing else there could be what it measures. It is reported when that same end has
 * moved along its wall and the endpoint has not. Distance to the nearest line is never evidence, and
 * a line that crosses the old point in the after draft never clears a finding.
 *
 * Everything else is listed as NOT JUDGED with a reason ({@link Reason}). A missing before draft, a
 * draft that does not resolve and a crossed step budget are statuses of their own ({@link Status}),
 * so silence is never read as a pass. Two neighbouring defects are the compiler's own findings and
 * are quoted under their own kind, never merged with this one: a number that contradicts its
 * coordinates (`W_DIM_TEXT_MISMATCH`) and a `dim faces|clear` that found no wall (`W_DIM_NO_WALL`).
 *
 * Coordinates are plan coordinates: inside a `place`d component the source writes local ones.
 *
 * Run: `npx tsx scripts/probe-free-dims.ts <before.arch> <after.arch> [--json]`.
 * Exit 0: compared (read the suggestions and the not-judged list). 2: not compared. 3: usage.
 */

import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { resolvePlan } from "../src/analyze.js";
import type { Point } from "../src/ast.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { offsetToLineCol, type Diagnostic, type Span } from "../src/diagnostics.js";
import { chargeSteps, withStepMeter } from "../src/expr.js";
import { add, length, mul, normal, sub, unit } from "../src/geometry.js";
import { distPointToArc } from "../src/geometry/arc.js";
import { PointInterner, wallBand } from "../src/geometry/band.js";
import type { RDim, ResolvedElement, ResolvedPlan, RWall } from "../src/ir.js";
import { lint } from "../src/lint.js";
import { fmt3 } from "../src/num-format.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import type { World } from "../src/world.js";
import { isDirectRun } from "./direct-run.js";

export type Status = "compared" | "no-baseline" | "before-unresolved" | "after-unresolved" | "over-budget";

/** Why an endpoint was not judged. */
export type Reason =
  /** The before draft has no wall end cap of this storey and instance under the endpoint. */
  | "no-wall-end"
  /** Something else in the before draft passes there too, so the author's intent is not decidable. */
  | "ambiguous-before"
  /** The only end cap there belongs to another instance (or to the plan around this one). */
  | "other-instance"
  /** The wall has no written id to follow into the after draft. */
  | "wall-id-not-written"
  /** The dimension runs square to the wall, so it does not measure where the wall ends. */
  | "square-to-wall"
  /** No wall with this id stands in the same storey and instance of the after draft. */
  | "wall-gone"
  /** Same id, but more than one end moved along its own line: which end is which is a guess. */
  | "wall-reshaped"
  /** No dimension of the after draft pairs uniquely with this one. */
  | "dim-unpaired"
  /** The wall end moved and so did the endpoint, but not to the same place. */
  | "endpoint-elsewhere";

export interface Source {
  /** The imported file the span is measured in; absent for the draft itself. */
  file?: string;
  span?: Span;
  line?: number;
  col?: number;
}

interface Where {
  /** The storey number; `null` in a plan with no `level`. */
  level: number | null;
  /** The `place … as` path; absent at the root. */
  instance?: string;
  endpoint: "from" | "to";
  at: Point;
}

export interface Suggestion extends Where {
  /** The dimension statement in the AFTER draft; `endpoint` names its end there. */
  source: Source;
  wall: string;
  wallSource: Source;
  /** Where the wall end's point under this endpoint was, and where it is now. */
  was: Point;
  now: Point;
  delta: { dx: number; dy: number; distance: number };
  /** What the dimension measures as written, and with this endpoint at {@link now}. */
  spanMm: number;
  spanIfMovedMm: number;
  /** The box to look at: both points, one wall thickness around. */
  region: { minX: number; minY: number; maxX: number; maxY: number };
  /** What passes through the old point in the after draft. Told to the reader; it clears nothing. */
  nowThere: string[];
}

export interface NotJudged extends Where {
  /** Measured in the BEFORE draft. */
  source: Source;
  reason: Reason;
  /** The walls or elements the reason is about. */
  about: string[];
}

/** A compiler finding on the after draft that is a different defect. */
export interface OtherFinding {
  kind: "number-contradicts-coordinates" | "face-projection-failed";
  code: string;
  message: string;
  level?: number;
  source: Source;
}

export interface FreeDimsReport {
  status: Status;
  /** Why the drafts were not compared. */
  detail?: string;
  suggestions: Suggestion[];
  notJudged: NotJudged[];
  /** Endpoints whose wall end did not move, and endpoints that moved with it. */
  held: number;
  followed: number;
  /** Free dimensions of the after draft with no counterpart before: nothing is known about them. */
  newDims: number;
  other: OtherFinding[];
}

/** One lattice step (0.001 mm): how far a printed coordinate may stand from an exact oblique corner. */
const LATTICE_MM = 0.001;
const same = (a: Point, b: Point): boolean => length(sub(a, b)) <= LATTICE_MM;
const round = (n: number): number => Math.round(n * 1000) / 1000 + 0;
const roundPoint = (p: Point): Point => ({ x: round(p.x), y: round(p.y) });
const key = (p: Point): string => `${fmt3(p.x)},${fmt3(p.y)}`;

function onSegment(p: Point, a: Point, b: Point): boolean {
  const d = sub(b, a);
  const len = length(d);
  if (!(len > 0)) return same(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * d.x + (p.y - a.y) * d.y) / (len * len)));
  return same(p, add(a, mul(d, t)));
}

const parallel = (u: Point, v: Point): boolean => Math.abs(u.x * v.y - u.y * v.x) <= 1e-9;
const square = (u: Point, v: Point): boolean => Math.abs(u.x * v.x + u.y * v.y) <= 1e-9;

/** A dimension whose two coordinates the author wrote: not `faces|clear`, not `radius|diameter`,
 *  not a chain `dims auto` made (those never enter the IR). */
function isFree(e: ResolvedElement): e is RDim {
  return (
    e.kind === "dim" &&
    e._swapText !== undefined &&
    !/^dim (?:faces|clear)\b/.test(e._swapText) &&
    length(sub(e.to, e.from)) > 0
  );
}

interface Cap {
  wall: RWall;
  which: "start" | "end";
  /** Out of the wall, along its last segment. */
  out: Point;
  a: Point;
  b: Point;
}

/** The two end caps of an open, straight-edged wall, each found on the band the drawing fills. */
function capsOf(wall: RWall): Cap[] {
  const pts = wall.points;
  if (wall.closed || pts.length < 2 || wall.arcs?.some(Boolean)) return [];
  chargeSteps(pts.length);
  const edges = wallBand(wall, new PointInterner()).flat();
  const caps: Cap[] = [];
  for (const which of ["start", "end"] as const) {
    const tip = which === "start" ? pts[0]! : pts[pts.length - 1]!;
    const next = which === "start" ? pts[1]! : pts[pts.length - 2]!;
    const out = unit(sub(tip, next));
    const half = wall.thickness / 2;
    const mid = add(tip, mul(out, half));
    const a = add(mid, mul(normal(out), half));
    const b = add(mid, mul(normal(out), -half));
    // A wall drawn back to its own first point is a ring: its band has no such edge.
    const drawn = edges.some(
      (e) => e.t === "line" && ((same(e.a, a) && same(e.b, b)) || (same(e.a, b) && same(e.b, a))),
    );
    if (drawn) caps.push({ wall, which, out, a, b });
  }
  return caps;
}

type Line = { a: Point; b: Point };
/** Something drawn that a dimension could measure to: its straight lines, and a test for its curves. */
interface Rival {
  name: string;
  el?: ResolvedElement;
  lines: Line[];
  onCurve?: (p: Point) => boolean;
}

const chain = (pts: readonly Point[], closed: boolean): Line[] =>
  pts.slice(closed ? 0 : 1).map((p, i) => ({ a: closed ? p : pts[i]!, b: closed ? pts[(i + 1) % pts.length]! : p }));

function rivalsOf(ir: ResolvedPlan): Rival[] {
  const drawn = ir.drawn ?? ir;
  const out: Rival[] = [];
  for (const w of drawn.walls) {
    chargeSteps(1 + w.points.length);
    const edges = wallBand(w, new PointInterner()).flat();
    const arcs = [...(w.arcs ?? []), ...edges.map((e) => (e.t === "arc" ? e.arc : undefined))].filter((a) => !!a);
    out.push({
      name: `wall "${w.id}"`,
      el: w,
      // The faces, and the centreline, which is as fair a thing to dimension to.
      lines: [
        ...edges.flatMap((e) => (e.t === "line" ? [{ a: e.a, b: e.b }] : [])),
        ...chain(w.points, w.closed).filter((_, i) => !w.arcs?.[i]),
      ],
      onCurve: (p) => arcs.some((arc) => distPointToArc(p, arc) <= LATTICE_MM),
    });
  }
  for (const e of drawn.elements) {
    if (e.kind === "wall" || e.kind === "dim") continue;
    const name = `${e.kind} "${e.id}"`;
    if (e.kind === "door" || e.kind === "window" || e.kind === "opening") {
      if (!e.host) continue;
      const u = unit(sub(e.host.b, e.host.a));
      const across = mul(normal(u), e.host.thickness / 2);
      const jambs = [-1, 1].map((s) => add(e.at, mul(u, (s * e.width) / 2)));
      out.push({ name, el: e, lines: jambs.map((j) => ({ a: sub(j, across), b: add(j, across) })) });
      continue;
    }
    const ring =
      e.kind === "roof" ? e.ring : e.kind === "room" || e.kind === "void" || e.kind === "outdoor" ? e.poly : undefined;
    if (ring || e.kind === "fence") {
      const pts = ring ?? (e.kind === "fence" ? e.points : []);
      chargeSteps(1 + pts.length);
      out.push({ name, el: e, lines: chain(pts, e.kind !== "fence" || e.closed) });
      continue;
    }
    // Any other element: the box around it. A box can only WITHHOLD a judgement, never place one.
    const pts = BUILTIN_REGISTRY.byKind.get(e.kind)?.bounds(e) ?? [];
    chargeSteps(1 + pts.length);
    if (pts.length === 0) continue;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (const p of pts)
      [x0, y0, x1, y1] = [Math.min(x0, p.x), Math.min(y0, p.y), Math.max(x1, p.x), Math.max(y1, p.y)];
    const box = [
      { x: x0, y: y0 },
      { x: x1, y: y0 },
      { x: x1, y: y1 },
      { x: x0, y: y1 },
    ];
    out.push({ name, el: e, lines: chain(box, true) });
  }
  if (ir.siteBoundary) out.push({ name: "the site boundary", lines: chain(ir.siteBoundary, true) });
  return out;
}

/**
 * What passes through `p` and could be what a dimension running along `dir` measures there. A line
 * PARALLEL to the dimension fixes no station on it, so it is no rival.
 */
function rivalsAt(p: Point, dir: Point, rivals: Rival[], ir: ResolvedPlan, except?: RWall): string[] {
  const names: string[] = [];
  for (const r of rivals) {
    if (r.el === except && except) continue;
    chargeSteps(1 + r.lines.length);
    const hit = r.lines.some((l) => onSegment(p, l.a, l.b) && !parallel(unit(sub(l.b, l.a)), dir));
    if (hit || r.onCurve?.(p)) names.push(r.name);
  }
  for (const ax of ir.axes ?? []) {
    chargeSteps(1);
    const off = ax.axis === "x" ? p.x - ax.pos : p.y - ax.pos;
    const along = ax.axis === "x" ? { x: 0, y: 1 } : { x: 1, y: 0 };
    if (Math.abs(off) <= LATTICE_MM && !parallel(along, dir)) names.push(`axis ${ax.label}`);
  }
  return names;
}

/**
 * How far one end of a wall moved along its own line between the drafts: `0` for an end that held,
 * `null` when it cannot be told which end is which. Every other vertex must be where it was, in the
 * written order or the reverse of it (the author may have swapped the two ends).
 */
function endShift(before: RWall, after: RWall, which: "start" | "end"): number | null {
  if (after.closed || after.arcs?.some(Boolean)) return null;
  if (after.points.length !== before.points.length || after.thickness !== before.thickness) return null;
  const old = before.points;
  const last = old.length - 1;
  chargeSteps(2 * old.length);
  for (const pts of [after.points, [...after.points].reverse()]) {
    const moved = old.flatMap((p, i) => (same(p, pts[i]!) ? [] : [i]));
    if (moved.length === 0) return 0;
    if (moved.length > 1 || (moved[0] !== 0 && moved[0] !== last)) continue;
    const i = moved[0]!;
    const pivot = old[i === 0 ? 1 : last - 1]!;
    const dir = unit(sub(old[i]!, pivot));
    const run = sub(pts[i]!, pivot);
    const alongRun = run.x * dir.x + run.y * dir.y;
    if (!(alongRun > 0) || !same(pts[i]!, add(pivot, mul(dir, alongRun)))) continue;
    return i === (which === "start" ? 0 : last) ? alongRun - length(sub(old[i]!, pivot)) : 0;
  }
  return null;
}

/** Pair the storey's free dimensions across the drafts. A pair is made only where it is unique on
 *  both sides; positional ids are never evidence (RM2.2). */
function pairDims(before: RDim[], after: RDim[]): Map<RDim, RDim> {
  const pairs = new Map<RDim, RDim>();
  const taken = new Set<RDim>();
  const scope = (d: RDim): string => `${d._instance ?? ""}\n${d._component ?? ""}`;
  const ends = (d: RDim): string => [key(d.from), key(d.to)].sort().join(";");
  const pass = (keys: (d: RDim) => string[]): void => {
    const index = (dims: RDim[]): Map<string, RDim[]> => {
      const m = new Map<string, RDim[]>();
      for (const d of dims) {
        for (const k of keys(d)) {
          chargeSteps(1);
          const list = m.get(k);
          if (list) list.push(d);
          else m.set(k, [d]);
        }
      }
      return m;
    };
    const a = index(before.filter((d) => !pairs.has(d)));
    const b = index(after.filter((d) => !taken.has(d)));
    // A dimension that pairs two ways through its two ends is not unique either.
    const found = new Map<RDim, Set<RDim>>();
    const back = new Map<RDim, Set<RDim>>();
    for (const [k, list] of a) {
      const other = b.get(k);
      if (!other) continue;
      for (const d of list) {
        for (const o of other) {
          chargeSteps(1);
          if (!found.has(d)) found.set(d, new Set());
          if (!back.has(o)) back.set(o, new Set());
          found.get(d)!.add(o);
          back.get(o)!.add(d);
        }
      }
    }
    for (const [d, os] of found) {
      const [o] = os;
      if (os.size !== 1 || back.get(o!)!.size !== 1) continue;
      pairs.set(d, o!);
      taken.add(o!);
    }
  };
  // Untouched; then the same two points with another offset or text (or the ends swapped); then one
  // end kept, the other moved by hand.
  pass((d) => [`${scope(d)}\n${ends(d)}\n${fmt3(d.offset)}\n${d.text ?? ""}`]);
  pass((d) => [`${scope(d)}\n${ends(d)}`]);
  pass((d) => [d.from, d.to].map((p) => `${scope(d)}\n${key(p)}\n${fmt3(Math.abs(d.offset))}`));
  return pairs;
}

/** The end of `after` that is `which` of `before`, matched by position, never by its name. */
function pairedEnd(before: RDim, which: "from" | "to", after: RDim): "from" | "to" {
  const other = which === "from" ? "to" : "from";
  if (same(before[which], after[which]) || same(before[other], after[other])) return which;
  return other;
}

function sourceOf(el: { span?: Span; _file?: string }, text: string): Source {
  const at = el.span && el._file === undefined ? offsetToLineCol(text, el.span.start) : undefined;
  return {
    ...(el._file !== undefined ? { file: el._file } : {}),
    ...(el.span ? { span: { start: el.span.start, end: el.span.end } } : {}),
    ...(at ? { line: at.line, col: at.col } : {}),
  };
}

interface Draft {
  text: string;
  storeys: Map<number | null, ResolvedPlan>;
  diagnostics: Diagnostic[];
}

function resolveDraft(text: string, world?: World): Draft {
  const res = resolvePlan(text, world ? { world } : {});
  const storeys = new Map<number | null, ResolvedPlan>();
  if (res.levels.length === 0 && res.ir) storeys.set(null, res.ir);
  for (const l of res.levels) storeys.set(l.level, l.ir);
  return { text, storeys, diagnostics: res.diagnostics };
}

function reviewStorey(
  level: number | null,
  before: ResolvedPlan,
  after: ResolvedPlan | undefined,
  text: { before: string; after: string },
  out: FreeDimsReport,
): void {
  const oldDims = before.elements.filter(isFree);
  const newDims = after?.elements.filter(isFree) ?? [];
  const pairs = pairDims(oldDims, newDims);
  out.newDims += newDims.length - pairs.size;
  if (oldDims.length === 0) return;
  const caps = before.walls.flatMap(capsOf);
  const rivals = rivalsOf(before);
  const rivalsAfter = after ? rivalsOf(after) : [];
  for (const dm of oldDims) {
    const dir = unit(sub(dm.to, dm.from));
    for (const endpoint of ["from", "to"] as const) {
      const p = dm[endpoint];
      const skip = (reason: Reason, about: string[] = []): void => {
        out.notJudged.push({
          level,
          ...(dm._instance !== undefined ? { instance: dm._instance } : {}),
          endpoint,
          at: roundPoint(p),
          source: sourceOf(dm, text.before),
          reason,
          about,
        });
      };
      chargeSteps(caps.length);
      const under = caps.filter((c) => onSegment(p, c.a, c.b));
      if (under.length === 0) {
        skip("no-wall-end");
        continue;
      }
      const cap = under[0]!;
      const { wall } = cap;
      const names = [`wall "${wall.id}"`];
      if (square(cap.out, dir)) {
        skip("square-to-wall", names);
        continue;
      }
      const others = rivalsAt(p, dir, rivals, before, wall);
      if (under.length > 1 || others.length > 0) {
        skip("ambiguous-before", [...new Set([...under.map((c) => `wall "${c.wall.id}"`), ...others])]);
        continue;
      }
      if (wall._instance !== dm._instance) {
        skip("other-instance", names);
        continue;
      }
      if (wall._idAuthored !== true) {
        skip("wall-id-not-written", names);
        continue;
      }
      const twin = after?.walls.filter(
        (w) =>
          w.id === wall.id &&
          w._idAuthored === true &&
          w._instance === wall._instance &&
          w._component === wall._component,
      );
      if (!after || twin?.length !== 1) {
        skip("wall-gone", names);
        continue;
      }
      const wallNow = twin[0]!;
      const shift = endShift(wall, wallNow, cap.which);
      if (shift === null) {
        skip("wall-reshaped", names);
        continue;
      }
      if (Math.abs(shift) <= LATTICE_MM) {
        out.held++;
        continue;
      }
      const now = pairs.get(dm);
      if (!now) {
        skip("dim-unpaired", names);
        continue;
      }
      const end = pairedEnd(dm, endpoint, now);
      const goal = add(p, mul(cap.out, shift));
      if (same(now[end], goal)) {
        out.followed++;
        continue;
      }
      if (!same(now[end], p)) {
        skip("endpoint-elsewhere", names);
        continue;
      }
      const far = now[end === "from" ? "to" : "from"];
      const pad = wall.thickness;
      out.suggestions.push({
        level,
        ...(now._instance !== undefined ? { instance: now._instance } : {}),
        endpoint: end,
        at: roundPoint(p),
        source: sourceOf(now, text.after),
        wall: wall.id,
        wallSource: sourceOf(wallNow, text.after),
        was: roundPoint(p),
        now: roundPoint(goal),
        delta: { dx: round(goal.x - p.x), dy: round(goal.y - p.y), distance: round(Math.abs(shift)) },
        spanMm: round(length(sub(far, p))),
        spanIfMovedMm: round(length(sub(far, goal))),
        region: {
          minX: round(Math.min(p.x, goal.x) - pad),
          minY: round(Math.min(p.y, goal.y) - pad),
          maxX: round(Math.max(p.x, goal.x) + pad),
          maxY: round(Math.max(p.y, goal.y) + pad),
        },
        nowThere: rivalsAt(p, dir, rivalsAfter, after, wallNow),
      });
    }
  }
}

const OTHER_KINDS: Record<string, OtherFinding["kind"]> = {
  W_DIM_TEXT_MISMATCH: "number-contradicts-coordinates",
  W_DIM_NO_WALL: "face-projection-failed",
};

/** Compare two drafts of one plan. `before` is `null` when there is no earlier draft to compare with. */
export function reviewFreeDims(
  before: string | null,
  after: string,
  opts: { worldBefore?: World; worldAfter?: World } = {},
): FreeDimsReport {
  const empty = (): FreeDimsReport => ({
    status: "compared",
    suggestions: [],
    notJudged: [],
    held: 0,
    followed: 0,
    newDims: 0,
    other: [],
  });
  const stop = (status: Status, detail: string): FreeDimsReport => ({ ...empty(), status, detail });
  if (before === null) return stop("no-baseline", "There is no before draft, so nothing was compared.");
  const a = resolveDraft(before, opts.worldBefore);
  const b = resolveDraft(after, opts.worldAfter);
  for (const [name, d] of [
    ["before", a],
    ["after", b],
  ] as const) {
    const errors = d.diagnostics.filter((x) => x.severity === "error");
    if (errors.length === 0) continue;
    const limit = errors.find((x) => x.code === "E_STEP_LIMIT");
    const first = limit ?? errors[0]!;
    return stop(limit ? "over-budget" : `${name}-unresolved`, `The ${name} draft: ${first.code}: ${first.message}`);
  }
  const run = withStepMeter(0, () => {
    const out = empty();
    for (const [level, ir] of a.storeys) {
      reviewStorey(level, ir, b.storeys.get(level), { before, after }, out);
    }
    for (const [level, ir] of b.storeys) if (!a.storeys.has(level)) out.newDims += ir.elements.filter(isFree).length;
    return out;
  });
  if ("signal" in run) return stop("over-budget", "The comparison ran out of its step budget, so nothing was judged.");
  const found = [...b.diagnostics, ...lint(after, opts.worldAfter ? { world: opts.worldAfter } : {})];
  const seen = new Set<string>();
  for (const d of found) {
    const kind = d.code !== undefined && Object.hasOwn(OTHER_KINDS, d.code) ? OTHER_KINDS[d.code] : undefined;
    const id = JSON.stringify([d.code, d.level, d.file, d.span?.start, d.message]);
    if (!kind || seen.has(id)) continue;
    seen.add(id);
    run.value.other.push({
      kind,
      code: d.code!,
      message: d.message,
      ...(d.level !== undefined ? { level: d.level } : {}),
      source: sourceOf({ span: d.span, _file: d.file }, after),
    });
  }
  return run.value;
}

const pointText = (p: Point): string => `(${fmt3(p.x)},${fmt3(p.y)})`;

/** The report as text. It never says the drafts passed. */
export function renderFreeDims(r: FreeDimsReport): string {
  if (r.status !== "compared") return `NOT COMPARED (${r.status}): ${r.detail}\n`;
  const place = (s: { source: Source; level?: number | null; instance?: string }): string =>
    [
      s.source.file ?? "",
      s.source.line !== undefined ? `line ${s.source.line}:${s.source.col}` : "",
      s.source.span ? `bytes ${s.source.span.start}-${s.source.span.end}` : "",
      s.level !== undefined && s.level !== null ? `level ${s.level}` : "",
      s.instance !== undefined ? `instance ${s.instance}` : "",
    ]
      .filter(Boolean)
      .join(", ");
  const lines = [
    `${r.suggestions.length} endpoint(s) to review, ${r.notJudged.length} not judged, ${r.held} on a wall end that held, ${r.followed} moved with it, ${r.newDims} new dimension(s) not judged.`,
  ];
  for (const s of r.suggestions) {
    lines.push(
      `REVIEW dim ${s.endpoint} ${pointText(s.at)} (${place(s)}): the end of wall "${s.wall}" it stood on is now at ${pointText(s.now)}, ${fmt3(s.delta.distance)} mm away (dx ${fmt3(s.delta.dx)}, dy ${fmt3(s.delta.dy)}). It measures ${fmt3(s.spanMm)} mm; moved along, ${fmt3(s.spanIfMovedMm)} mm. Look at ${pointText({ x: s.region.minX, y: s.region.minY })} to ${pointText({ x: s.region.maxX, y: s.region.maxY })}.${s.nowThere.length > 0 ? ` Now at the old point: ${s.nowThere.join(", ")}.` : ""}`,
    );
  }
  for (const n of r.notJudged) {
    lines.push(
      `NOT JUDGED dim ${n.endpoint} ${pointText(n.at)} (before draft, ${place(n)}): ${n.reason}${n.about.length > 0 ? `: ${n.about.join(", ")}` : ""}`,
    );
  }
  for (const o of r.other) lines.push(`OTHER ${o.kind} ${o.code} (${place(o)}): ${o.message}`);
  return `${lines.join("\n")}\n`;
}

function main(argv: string[]): number {
  const files = argv.filter((a) => a !== "--json");
  if (files.length !== 2 || files.some((f) => f.startsWith("--"))) {
    process.stderr.write("usage: npx tsx scripts/probe-free-dims.ts <before.arch> <after.arch> [--json]\n");
    return 3;
  }
  const [before, after] = files.map((f) => resolve(f)) as [string, string];
  const r = reviewFreeDims(readFileSync(before, "utf8"), readFileSync(after, "utf8"), {
    worldBefore: makeNodeWorld(dirname(before)),
    worldAfter: makeNodeWorld(dirname(after)),
  });
  process.stdout.write(argv.includes("--json") ? `${JSON.stringify(r, null, 2)}\n` : renderFreeDims(r));
  return r.status === "compared" ? 0 : 2;
}

if (isDirectRun(import.meta.url)) process.exitCode = main(process.argv.slice(2));
