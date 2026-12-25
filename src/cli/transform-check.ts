/**
 * The check `transform --scale` makes before it writes (card RM9.7): the plan and the scaled plan are
 * both resolved, storey by storey, and compared element by element. Nothing here reads which numbers
 * were rewritten, so a number scaled by mistake, or left by mistake, shows as geometry that is not the
 * old geometry times `k`.
 *
 * - A room, an outdoor surface, a void and a written wall, fence or route: every corner is the old one
 *   times `k`, within the tolerance (half the `grid`, or 0.5 mm in a plan without one). The largest
 *   distance found is reported as measured, on these and on what is placed below.
 * - Coordinates that were equal are still equal, over all storeys: edges that met still meet.
 * - A door, a window, an opening, a piece of furniture, a column, a stair, an elevator and an escalator
 *   keep their sizes; one written by coordinates is placed by its near edge, its middle or its far edge
 *   at the old place times `k`, on each axis. A stair of flights moves as one piece.
 * - A void over a stair is the stair's size before and after, and lies over it; any other void over a
 *   stair is refused by name.
 * - A wall keeps its thickness and height.
 * - With `--keep`, the comparison above is made on the plan scaled whole, with nothing kept, and the
 *   kept result is then checked for what it promises ({@link compareKept}): an element named by
 *   `--keep` is unchanged on every storey it is on, and a kept `let` evaluates to the same value. What
 *   a kept value sizes, and what stands beside that, is not the old plan times `k` and is not compared.
 *
 * Not compared: roofs, dimensions, section marks and anything else derived from the above, and where
 * a piece of furniture or an opening that is placed by a relation (in a room, on a wall) lands: its
 * size, its room and its wall are.
 *
 * Cost: two resolves, then one pass over the elements of every storey; every map is keyed by a
 * coordinate or an id. A void is compared with the stairs of the plan (voids × stairs).
 */

import type { Statement } from "../ast.js";
import { evalExpr, type Env, type Value, withStepMeter } from "../expr.js";
import { parse, resolvePlan } from "../index.js";
import type { ResolvedElement, ResolvedPlan } from "../ir/types.js";
import type { World } from "../world.js";
import { footprint, sameFootprint } from "./transform.js";

export type CheckRefusalReason =
  | "not-uniform"
  | "fixed-changed"
  | "stair-void"
  | "keep-changed"
  | "keep-unknown"
  | "comparison-failed";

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
  /** The farthest any compared coordinate is from the old one times the factor, in mm. */
  max_error_mm: number;
  /** What is allowed of an outline (a room, a wall, a void): half the plan's `grid`, or 0.5 mm without one. */
  tolerance_mm: number;
  /**
   * What is allowed of a thing of a size that stays, placed by coordinates: the same, and in a plan with
   * a `grid` the factor times it more, because the compiler had put the old one on the grid.
   */
  placed_tolerance_mm: number;
}

/** Two coordinates this close are one. */
const SAME = 1e-6;

interface Storey {
  level: number | undefined;
  ir: ResolvedPlan;
}

class Refused extends Error {
  constructor(readonly refusal: CheckRefusal) {
    super(refusal.error);
  }
}

const mm = (n: number): string => String(Math.round(n * 1000) / 1000);

function storeysOf(source: string, world: World | undefined): Storey[] | undefined {
  const r = resolvePlan(source, world ? { world } : {});
  if (r.diagnostics.some((d) => d.severity === "error")) return undefined;
  if (r.levels.length > 0) return r.levels.map((l) => ({ level: l.level, ir: l.ir }));
  return r.ir ? [{ level: undefined, ir: r.ir }] : undefined;
}

/** Every element of a storey once: the statements' elements, then the walls a statement derived. */
function elementsOf(ir: ResolvedPlan): ResolvedElement[] {
  const seen = new Set<ResolvedElement>(ir.elements);
  return [...ir.elements, ...ir.walls.filter((w) => !seen.has(w))];
}

/** An element without where it is written and without what the compiler keeps for itself. */
function shape(el: unknown): string {
  return JSON.stringify(el, (key, value) =>
    key === "span" || key.startsWith("_") || key.endsWith("Span") ? undefined : value,
  );
}

/**
 * The values of the top-level `let`s named, by evaluating the top-level bindings in order under the
 * evaluator's own step budget (`MAX_EVAL_STEPS`); past it, nothing is known of any of them.
 */
function letValues(source: string, names: readonly string[]): Map<string, string> {
  const run = withStepMeter(0, () => evaluateLets(source, names));
  return "value" in run ? run.value : new Map<string, string>();
}

function evaluateLets(source: string, names: readonly string[]): Map<string, string> {
  const out = new Map<string, string>();
  const { plan } = parse(source);
  if (!plan) return out;
  const env: Env = new Map<string, Value>();
  let failed = false;
  const fail = (): void => {
    failed = true;
  };
  const text = (v: Value): string =>
    JSON.stringify(v, (key, value) => (key === "closure" || key === "span" ? undefined : value));
  for (const s of plan.body as readonly Statement[]) {
    if (s.kind !== "let" && s.kind !== "assign") continue;
    failed = false;
    let v: Value;
    try {
      v = evalExpr(s.value, env, fail);
    } catch {
      continue;
    }
    if (v.t === "fn") v.closure.set(s.name, v);
    env.set(s.name, v);
    if (names.includes(s.name)) out.set(s.name, failed ? "" : text(v));
  }
  return out;
}

/**
 * What `--keep` names is unchanged from `before` to `after`: an element on every storey it is on, a
 * top-level `let` in what it evaluates to.
 */
export function compareKept(
  before: string,
  after: string,
  keepIds: readonly string[],
  keepLets: readonly string[],
  world?: World,
): { ok: true } | CheckRefusal {
  const [valuesWas, valuesNow] = [letValues(before, keepLets), letValues(after, keepLets)];
  for (const name of keepLets) {
    const [a, b] = [valuesWas.get(name), valuesNow.get(name)];
    if (a === undefined || a === "" || a !== b)
      return {
        ok: false,
        reason: "keep-changed",
        id: name,
        error:
          a === undefined || a === ""
            ? `--keep ${name}: its value cannot be worked out apart from the drawing, so nothing shows it stays`
            : `--keep ${name}: its value would change from ${a} to ${b ?? "nothing"}`,
      };
  }
  if (keepIds.length === 0) return { ok: true };
  const [was, now] = [storeysOf(before, world), storeysOf(after, world)];
  if (!was || !now || was.length !== now.length)
    return { ok: false, reason: "comparison-failed", error: "the two plans could not be compared storey by storey" };
  const kept = new Set(keepIds);
  const found = new Set<string>();
  for (const [n, storey] of was.entries()) {
    const where = storey.level === undefined ? "" : `level ${storey.level}: `;
    const [a, b] = [elementsOf(storey.ir), elementsOf(now[n]!.ir)];
    for (const el of a) {
      if (!kept.has(el.id)) continue;
      found.add(el.id);
      const to = b.find((other) => other.kind === el.kind && other.id === el.id);
      if (!to || shape(el) !== shape(to))
        return {
          ok: false,
          reason: "keep-changed",
          id: el.id,
          ...(storey.level === undefined ? {} : { level: storey.level }),
          error: `${where}${el.kind} "${el.id}", named by --keep, would change: it is placed or sized by something that scales`,
        };
    }
  }
  for (const id of keepIds)
    if (!found.has(id))
      return {
        ok: false,
        reason: "keep-unknown",
        id,
        error: `--keep ${id} names no element of any storey of the compiled plan`,
      };
  return { ok: true };
}

/**
 * Compare the plan `before` with `after`, the plan scaled whole by `k` (with nothing kept: a kept value
 * makes what it sizes, and what stands beside that, something other than the old plan times `k`).
 */
export function compareScaled(before: string, after: string, k: number, world?: World): CheckPassed | CheckRefusal {
  const [was, now] = [storeysOf(before, world), storeysOf(after, world)];
  if (!was || !now || was.length !== now.length)
    return { ok: false, reason: "comparison-failed", error: "the two plans could not be compared storey by storey" };
  const grid = was[0]!.ir.grid;
  const tolerance = grid > 0 ? grid / 2 : 0.5;
  // The compiler puts what is placed by coordinates on the grid, so the old place is up to half a grid
  // from what was written, and that half grid is scaled too.
  const placedTolerance = grid > 0 ? tolerance * (1 + k) : tolerance;
  let worst = 0;
  let compared = 0;

  try {
    // What every coordinate that was `c` on an axis becomes, over all storeys.
    const lines: [Map<number, { to: number; who: string }>, Map<number, { to: number; who: string }>] = [
      new Map(),
      new Map(),
    ];
    const stairsWas = was.flatMap((s) => elementsOf(s.ir).filter((el) => el.kind === "stair"));
    const stairsNow = now.flatMap((s) => elementsOf(s.ir).filter((el) => el.kind === "stair"));

    was.forEach((storey, n) => {
      const where = storey.level === undefined ? "" : `level ${storey.level}: `;
      const level = storey.level === undefined ? {} : { level: storey.level };
      const [a, b] = [elementsOf(storey.ir), elementsOf(now[n]!.ir)];
      const refuse = (reason: CheckRefusalReason, el: ResolvedElement, error: string, off?: number): Refused =>
        new Refused({
          ok: false,
          reason,
          error: `${where}${error}`,
          ...level,
          id: el.id,
          ...(off === undefined ? {} : { off_mm: Number(mm(off)) }),
        });
      if (a.length !== b.length || a.some((el, i) => el.kind !== b[i]!.kind || el.id !== b[i]!.id))
        throw new Refused({
          ok: false,
          reason: "comparison-failed",
          ...level,
          error: `${where}the scaled plan does not hold the same elements in the same order`,
        });

      a.forEach((el, i) => {
        const to = b[i]!;
        const who = `${el.kind} "${el.id}"`;
        /** A coordinate that scales: within the tolerance of the old one times `k`, and equal where it was equal. */
        const scales = (c: number, d: number, axis: 0 | 1, what: string, aligned = true): void => {
          const off = Math.abs(d - c * k);
          if (off > tolerance + SAME)
            throw refuse(
              "not-uniform",
              el,
              `${who} would have ${what} at ${axis === 0 ? "x" : "y"} = ${mm(d)} mm, ${mm(off)} mm from ${mm(c * k)} mm (the old ${mm(c)} mm × ${k}); at most ${mm(tolerance)} mm is allowed`,
              off,
            );
          worst = Math.max(worst, off);
          if (!aligned) return;
          const key = Math.round(c / SAME);
          const met = lines[axis].get(key);
          if (!met) lines[axis].set(key, { to: d, who });
          else if (Math.abs(met.to - d) > SAME)
            throw refuse(
              "not-uniform",
              el,
              `${who} and ${met.who} both had ${axis === 0 ? "x" : "y"} = ${mm(c)} mm and would be ${mm(Math.abs(met.to - d))} mm apart (${mm(d)} and ${mm(met.to)} mm): edges that met would leave a gap or overlap`,
              Math.abs(met.to - d),
            );
        };
        const point = (
          p: { x: number; y: number },
          q: { x: number; y: number },
          what: string,
          aligned = true,
        ): void => {
          scales(p.x, q.x, 0, what, aligned);
          scales(p.y, q.y, 1, what, aligned);
        };
        const points = (
          p: ReadonlyArray<{ x: number; y: number }>,
          q: ReadonlyArray<{ x: number; y: number }>,
        ): void => {
          if (p.length !== q.length)
            throw refuse("not-uniform", el, `${who} would not have the same number of corners`);
          p.forEach((c, j) => {
            point(c, q[j]!, `corner ${j + 1}`);
          });
        };
        const box = (
          p: { at: { x: number; y: number }; size: { w: number; h: number } },
          q: { at: { x: number; y: number }; size: { w: number; h: number } },
        ): void => {
          scales(p.at.x, q.at.x, 0, "its left edge");
          scales(p.at.y, q.at.y, 1, "its top edge");
          scales(p.at.x + p.size.w, q.at.x + q.size.w, 0, "its right edge");
          scales(p.at.y + p.size.h, q.at.y + q.size.h, 1, "its bottom edge");
        };
        /** A value that stays. */
        const stays = (c: number | undefined, d: number | undefined, what: string): void => {
          if (c !== d && !(c !== undefined && d !== undefined && Math.abs(c - d) <= SAME))
            throw refuse(
              "fixed-changed",
              el,
              `${who} would have its ${what} changed from ${c} to ${d}: a ${what} does not scale`,
            );
        };
        /** A thing of a size that stays: its near edge, its middle or its far edge is at the old place times `k`. */
        const placed = (c: number, d: number, half: number, axis: 0 | 1): void => {
          let off = Number.POSITIVE_INFINITY;
          for (const h of [-half, 0, half]) off = Math.min(off, Math.abs(d + h - (c + h) * k));
          if (off > placedTolerance + SAME)
            throw refuse(
              "not-uniform",
              el,
              `${who} would be ${mm(off)} mm along ${axis === 0 ? "x" : "y"} from where its edge or its middle was × ${k}; at most ${mm(placedTolerance)} mm is allowed`,
              off,
            );
          worst = Math.max(worst, off);
        };
        const sized = (
          p: { at: { x: number; y: number }; size: { w: number; h: number } },
          q: { at: { x: number; y: number }; size: { w: number; h: number } },
          anchored: boolean,
        ): void => {
          stays(p.size.w, q.size.w, "width");
          stays(p.size.h, q.size.h, "depth");
          if (!anchored) return;
          placed(p.at.x + p.size.w / 2, q.at.x + q.size.w / 2, p.size.w / 2, 0);
          placed(p.at.y + p.size.h / 2, q.at.y + q.size.h / 2, p.size.h / 2, 1);
        };

        compared++;
        if (el.kind === "wall" && to.kind === "wall") {
          stays(el.thickness, to.thickness, "thickness");
          stays(el.height, to.height, "height");
          // A wall derived from rooms follows them, half its thickness off their edges.
          if (!el._derived) points(el.points, to.points);
        } else if ((el.kind === "fence" && to.kind === "fence") || (el.kind === "route" && to.kind === "route")) {
          points(el.points, to.points);
        } else if ((el.kind === "room" && to.kind === "room") || (el.kind === "outdoor" && to.kind === "outdoor")) {
          if (el.poly && to.poly) points(el.poly, to.poly);
          else if (el.kind === "room" && to.kind === "room" && el.circle && to.circle) {
            point(el.circle.c, to.circle.c, "its centre", false);
            scales(el.circle.r, to.circle.r, 0, "its radius", false);
          } else box(el, to);
        } else if (el.kind === "void" && to.kind === "void") {
          const under = stairsWas.findIndex((s) => overlaps(el, s));
          if (under < 0) {
            if (el.poly && to.poly) points(el.poly, to.poly);
            else box(el, to);
            return;
          }
          const stair = stairsWas[under]!;
          if (!sameFootprint(el, stair))
            throw refuse(
              "stair-void",
              el,
              `void "${el.id}" lies over stair "${stair.id}" and is not its size: a stair keeps its size, so the opening over it cannot be scaled; make the void the stair's size, or scale the two by hand`,
            );
          if (!sameFootprint(to, stairsNow[under]!))
            throw refuse("stair-void", el, `void "${el.id}" would no longer lie exactly over stair "${stair.id}"`);
        } else if (
          (el.kind === "door" && to.kind === "door") ||
          (el.kind === "window" && to.kind === "window") ||
          (el.kind === "opening" && to.kind === "opening")
        ) {
          // An opening `walls from rooms` derived between two rooms is as wide as what they share.
          if (!("_derived" in el && el._derived)) stays(el.width, to.width, "width");
          stays(el.head, to.head, "head");
          if ("sill" in el && "sill" in to) stays(el.sill, to.sill, "sill");
          if (el.host?.wallId !== to.host?.wallId)
            throw refuse("not-uniform", el, `${who} would stand on another wall`);
          if (el.host && el._placement === "absolute") {
            const [dx, dy] = [el.host.b.x - el.host.a.x, el.host.b.y - el.host.a.y];
            const run = Math.hypot(dx, dy) || 1;
            placed(el.at.x, to.at.x, (el.width / 2) * Math.abs(dx / run), 0);
            placed(el.at.y, to.at.y, (el.width / 2) * Math.abs(dy / run), 1);
          }
        } else if (el.kind === "furniture" && to.kind === "furniture") {
          stays(el.rotate, to.rotate, "rotation");
          if (el.room !== to.room) throw refuse("not-uniform", el, `${who} would stand in another room`);
          sized(el, to, el._placement === "absolute");
        } else if (
          (el.kind === "column" && to.kind === "column") ||
          (el.kind === "elevator" && to.kind === "elevator") ||
          (el.kind === "escalator" && to.kind === "escalator")
        ) {
          sized(el, to, true);
        } else if (el.kind === "stair" && to.kind === "stair") {
          const pieces = (s: typeof el): Array<{ at: { x: number; y: number }; size: { w: number; h: number } }> => [
            ...(s.flights ?? []),
            ...(s.landings ?? []),
          ];
          const [p, q] = [pieces(el), pieces(to)];
          if (p.length === 0 || p.length !== q.length) {
            if (p.length !== q.length) throw refuse("not-uniform", el, `${who} would not have the same pieces`);
            sized(el, to, true);
            return;
          }
          // The pieces keep their sizes and move by one step; one of them is placed at the old place times `k`.
          const step = { x: q[0]!.at.x - p[0]!.at.x, y: q[0]!.at.y - p[0]!.at.y };
          let nearest = Number.POSITIVE_INFINITY;
          p.forEach((piece, j) => {
            const moved = q[j]!;
            stays(piece.size.w, moved.size.w, "width");
            stays(piece.size.h, moved.size.h, "depth");
            const apart = Math.max(
              Math.abs(moved.at.x - piece.at.x - step.x),
              Math.abs(moved.at.y - piece.at.y - step.y),
            );
            if (apart > SAME)
              throw refuse(
                "not-uniform",
                el,
                `the pieces of ${who} would move ${mm(apart)} mm apart: a stair moves as one piece`,
                apart,
              );
            nearest = Math.min(
              nearest,
              Math.max(Math.abs(moved.at.x - piece.at.x * k), Math.abs(moved.at.y - piece.at.y * k)),
            );
          });
          if (nearest > placedTolerance + SAME)
            throw refuse(
              "not-uniform",
              el,
              `no piece of ${who} would be where it was × ${k}: the nearest is ${mm(nearest)} mm off; at most ${mm(placedTolerance)} mm is allowed`,
              nearest,
            );
          worst = Math.max(worst, nearest);
        } else compared--;
      });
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
    placed_tolerance_mm: Number(mm(placedTolerance)),
  };
}

/** Whether the boxes of a void and a stair share floor. */
function overlaps(v: ResolvedElement, s: ResolvedElement): boolean {
  if (v.kind !== "void" || s.kind !== "stair") return false;
  const w = Math.min(v.at.x + v.size.w, s.at.x + s.size.w) - Math.max(v.at.x, s.at.x);
  const h = Math.min(v.at.y + v.size.h, s.at.y + s.size.h) - Math.max(v.at.y, s.at.y);
  return w > SAME && h > SAME && footprint(v) > 0;
}
