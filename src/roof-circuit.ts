/**
 * The closed circuit of walls a roof follows (`wall (a,b,…)`): read from a written list, proposed when the plan
 * has one, and carried through a frame. Only a plan that writes `roof` runs it (`src/elements/roof-body.ts`).
 * The step meter charges the references, two possible walks and segment
 * records before allocation. The polygon check charges every pair before the scan.
 */
import type { Point, RoofNode } from "./ast.js";
import type { RWall, RoofWallRing } from "./ir/types.js";
import type { ResolveCtx, TransformCtx } from "./registry.js";
import { noteDoorway } from "./wall-clauses.js";
import { ringTurns } from "./elements/roof-edges.js";
import { chargeSteps } from "./expr.js";
import { wallHasArc } from "./geometry.js";
import { polygonSelfIntersects } from "./geometry/polygon.js";
import { noteIdUse } from "./id-spans.js";
import { fmtMessage } from "./num-format.js";
import { end, indexRoofWalls, openExterior, same, shortWallId } from "./roof-ring.js";

export function transformRing(ring: RoofWallRing, t: TransformCtx): RoofWallRing {
  chargeSteps(ring.ids.length + 2 * ring.points.length);
  const names = new Map<string, string>();
  const prefix = t.nsId("").length;
  for (const id of ring.ids) {
    chargeSteps(prefix + id.length);
    names.set(id, t.nsId(id));
  }
  return {
    ids: [...names.values()],
    points: ring.points.map((p) => t.point(p)),
    segments: ring.segments.map((s) => ({ ...s, wallId: names.get(s.wallId)! })),
  };
}

const xy = (p: Point) => `(${fmtMessage(p.x)},${fmtMessage(p.y)})`;

/**
 * Only suggest the whole set of standing exterior paths. Start along the first one as
 * written. In a simple circuit there is exactly one unused continuation at every join.
 * A fork would have to revisit a point, which the ordinary circuit check rejects.
 * The caller reserves 8192 advice steps. The quadratic charge alone bounds the search
 * to 89 paths, and 256 characters including commas keeps every quoted id whole.
 */
export function suggestedRing(all: readonly RWall[]): RoofWallRing | null {
  chargeSteps(all.length);
  const paths = all.filter((w) => w.category === "exterior" && w.status !== "demolish");
  const n = paths.length;
  if (n < 2) return null;
  // Prepay up to n-1 searches of n entries and two items per swap.
  chargeSteps(n * n + n);
  return listedRing(paths);
}

/** At most two walks. Keep the longer matching prefix for a useful failure at the far join. `gone`: the roof comes
 *  out, so its walls may too. */
export function listedRing(
  refs: NonNullable<RoofNode["walls"]> | RWall[],
  ctx?: ResolveCtx,
  gone = false,
): RoofWallRing | null {
  chargeSteps(3 * refs.length);
  const byId = ctx && (ctx.roofWallIndex?.() ?? indexRoofWalls(ctx.walls));
  const walls: RWall[] = [];
  const seen = new Map<string, number>();
  const fail = (i: number, message: string, code: "E_ROOF_WALL" | "E_ROOF_CURVED" = "E_ROOF_WALL") => {
    ctx?.diag({ severity: "error", code, span: refs[i]!.span, message });
    return null;
  };
  // A proposed list has no source references, diagnostics or effect on the wall index.
  if (ctx) for (const { id, span } of refs) noteIdUse("wall", id, span);
  let length = refs.length - 1; // commas in a proposed list
  for (const [i, ref] of refs.entries()) {
    const { id } = ref;
    chargeSteps(id.length + 1);
    const w = "points" in ref ? ref : byId?.get(id);
    // A compound keyword like right-of lexes on its own but not after an instance prefix.
    if (!ctx) {
      length += id.length;
      chargeSteps(id.length);
      if (!w?._idAuthored || length > 256 || (id.includes(".") && id.includes("-"))) return null;
    }
    const name = `Wall "${shortWallId(id)}"`;
    if (seen.has(id)) return fail(i, `${name} repeats member ${seen.get(id)! + 1}.`);
    if (!w) return fail(i, `${name} is missing on this storey.`);
    if (!openExterior(w, gone))
      return fail(i, `${name} must be ${gone ? "an open exterior wall" : "a standing open exterior wall"}.`);
    chargeSteps(w.points.length);
    if (ctx) noteDoorway(w.points, Infinity);
    if (wallHasArc(w)) return fail(i, `${name} has an arc. Use \`roof polygon …\`.`, "E_ROOF_CURVED");
    seen.set(id, i);
    walls.push(w);
  }
  const walk = (reverse: boolean) => {
    chargeSteps(walls.length);
    const reversed = [reverse];
    const first = end(walls[0]!, reverse);
    let p = end(walls[0]!, !reverse);
    for (let i = 1; i < walls.length; i++) {
      // Only a trial can reorder the private copy. A written list must join as given.
      if (!ctx) {
        const j = walls.findIndex((w, j) => j >= i && (same(p, end(w, false)) || same(p, end(w, true))));
        if (j > i) [walls[i], walls[j]] = [walls[j]!, walls[i]!];
      }
      const w = walls[i]!;
      const back = !same(p, end(w, false));
      if (back && !same(p, end(w, true))) return { i, p, q: end(w, false) };
      reversed.push(back);
      p = end(w, !back);
    }
    return same(p, first) ? { reversed } : { i: walls.length, p, q: first };
  };
  let path = walk(false);
  if (!path.reversed) {
    if (!ctx) return null;
    const other = walk(true);
    if (other.reversed || other.i > path.i) path = other;
  }
  if (!path.reversed) {
    const { i, p, q } = path;
    const j = i % walls.length;
    return fail(
      j,
      `Roof walls "${shortWallId(walls[i - 1]!.id)}" and "${shortWallId(walls[j]!.id)}" do not meet at ${xy(p)} and ${xy(q)}. Check endpoints and order.`,
    );
  }
  const points: Point[] = [],
    segments: RoofWallRing["segments"] = [];
  for (const [i, w] of walls.entries()) {
    const reversed = path.reversed[i]!;
    chargeSteps(2 * w.points.length);
    for (let j = 1; j < w.points.length; j++) {
      const a = w.points[reversed ? w.points.length - j : j - 1]!;
      const b = w.points[reversed ? w.points.length - j - 1 : j]!;
      if (same(a, b)) continue;
      points.push(a);
      segments.push({ wallId: w.id, thickness: w.thickness, reversed });
    }
  }
  const pair = (i: number, j: number, why: string) => {
    const a = segments[i]!.wallId,
      b = segments[j]!.wallId;
    return fail(seen.get(b)!, `Roof walls "${shortWallId(a)}" and "${shortWallId(b)}" ${why}`);
  };
  const n = points.length;
  if (n < 3) return pair(0, n - 1, "need at least three corners.");
  const turns = ringTurns(points);
  let corners = 0;
  for (let i = 0; i < n; i++) {
    if (turns[i]) {
      corners++;
      continue;
    }
    const j = (i + n - 1) % n;
    const a = points[j]!,
      b = points[i]!,
      c = points[(i + 1) % n]!;
    if ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y) < 0) return pair(j, i, "double back.");
    if (segments[j]!.thickness !== segments[i]!.thickness) return pair(j, i, "need equal thickness on a straight run.");
  }
  let a = 0,
    b = n - 1;
  if (
    corners < 3 ||
    polygonSelfIntersects(points, (i, j) => {
      a = i;
      b = j;
    })
  )
    return pair(a, b, "do not form a simple loop.");
  return { ids: walls.map((w) => w.id), points, segments };
}
