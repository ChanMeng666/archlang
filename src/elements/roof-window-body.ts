/**
 * What `roof_window` reads and works out (`src/elements/roof-window.ts` says what one is). Apart from the
 * definition for the reason `roof-body.ts` gives.
 *
 * Step meter (`chargeSteps`): as the header of `src/elements/roof-window.ts` says, charged before the search.
 */

import type { Point, RoofWindowNode } from "../ast.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { RRoof, RRoofSurface, RRoofWindow } from "../ir.js";
import { heightRangeDiagnostic, isDrawableHeight, isPlacedHeight } from "../datum.js";
import { chargeSteps } from "../expr.js";
import { RING_READS_PER_STEP, pointInPolygon, polygonsOverlap } from "../geometry/polygon.js";
import { atDblDig, fmtMessage } from "../num-format.js";
import { KEYWORDS, STATEMENT_STARTS } from "../grammar/tokens.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { isClause } from "../clause-order.js";
import { faceOrder } from "./roof-edges.js";
import { parseWallStatus } from "../wall-clauses.js";

/** How often a window reads a ring at most: its host and face found, the plane's two passes, the fit. */
const PASSES = 5;

/**
 * How near the floor, mm, a sill worked out from a plane is the floor: {@link insideFace}'s tolerance. A window
 * whose lower edge meets the floor comes out a few 1e-13 mm either side of 0, and a sill below 0 is refused.
 */
const FLOOR_EPS = 1e-6;

/** The words a statement starts with, or a `roof` statement goes on with: none is a roof's id. */
const STATEMENT_WORDS: ReadonlySet<string> = new Set([...KEYWORDS.element, ...STATEMENT_STARTS, "overhang", "polygon"]);

/** What a `roof` clause that reads one of {@link STATEMENT_WORDS} as its id most likely was: the next statement. */
const CLAUSE_HINT =
  "`roof` after a window's sizes takes the id of the roof it sits in (`roof roof_1`), on the next line too: give the id or delete the word, and start a `roof` statement on a line of its own";

/** The declared exterior faces of a roof: its `roof` surfaces (a lining's `ceiling` patches are not). */
const facesOf = (r: RRoof): RRoofSurface[] => (r.surfaces ?? []).filter((s) => s.kind === "roof");

/**
 * Whether the window's footprint (centre `c`, up-slope `u` and level `v` half-extents `hu`, `hv`) lies
 * inside the face ring `ring`, its boundary counting as inside, given that `c` is in the face: no face
 * edge enters the open footprint. The footprint is then all on one side of the ring, the centre's, on a
 * face that is not convex too (a notch as wide as the window has edges across it).
 */
export function insideFace(ring: readonly Point[], c: Point, u: Point, v: Point, hu: number, hv: number): boolean {
  const eps = 1e-6;
  const local = (p: Point) => [(p.x - c.x) * u.x + (p.y - c.y) * u.y, (p.x - c.x) * v.x + (p.y - c.y) * v.y];
  return !ring.some((p, i) => {
    const a = local(p);
    const b = local(ring[(i + 1) % ring.length]!);
    // Clip the edge to the open rectangle, one axis at a time (`t` runs from 0 at `a` to 1 at `b`).
    let lo = 0;
    let hi = 1;
    for (const [k, h] of [
      [0, hu - eps],
      [1, hv - eps],
    ] as const) {
      const d = b[k]! - a[k]!;
      if (d === 0) {
        if (Math.abs(a[k]!) >= h) return false;
        continue;
      }
      const [s, t] = [(-h - a[k]!) / d, (h - a[k]!) / d];
      lo = Math.max(lo, Math.min(s, t));
      hi = Math.min(hi, Math.max(s, t));
    }
    return lo < hi;
  });
}

/** A footprint's corners in one order: clockwise on the page (y down), its least-y, then least-x, corner first. */
function footprintOrder(pts: readonly Point[]): Point[] {
  return faceOrder(pts).map((i) => pts[i]!);
}

/** The window's host, footprint, sill and head; `resolve` adds the `status`. */
function placedWindow(n: RoofWindowNode, ctx: ResolveCtx): RRoofWindow {
  const id = ctx.id;
  const at = ctx.snapPt(ctx.evalPt(n.at));
  const wv = evaluateIn(ctx, n.width);
  const width = ctx.snap(wv) || wv;
  const length = evaluateIn(ctx, n.length);
  // A refused window keeps its statement's facts but no footprint: it draws and bounds nothing.
  const refused: RRoofWindow = {
    kind: "roof_window",
    id,
    at,
    width,
    length,
    roof: "",
    footprint: [],
    sill: 0,
    head: 0,
    span: n.span,
  };
  // The two codes as `{ code }` literals, so the catalog's source check finds them raised.
  const FACE = { code: "E_ROOF_WINDOW_FACE" } as const;
  const HOST = { code: "E_ROOF_WINDOW_HOST" } as const;
  const fail = ({ code }: typeof FACE | typeof HOST, why: string, span = n.span, hint?: string): RRoofWindow => {
    ctx.diag({
      severity: "error",
      code,
      message: `Roof window "${id}" ${why}`,
      ...(span ? { span } : {}),
      ...(hint ? { hints: [hint] } : {}),
    });
    return refused;
  };
  const roofs = (ctx.group?.() ?? []).filter((e): e is RRoof => e.kind === "roof");
  const reads = roofs.reduce((k, r) => facesOf(r).reduce((m, s) => m + s.ring.length, k + r.ring.length), 0);
  chargeSteps(1 + Math.ceil((PASSES * reads) / RING_READS_PER_STEP));
  if (!(width > 0 && length > 0))
    return fail(
      FACE,
      `has a \`width\` of ${fmtMessage(width)} and a \`length\` of ${fmtMessage(length)} mm: both must be greater than 0 to give it a footprint`,
    );
  // A window that comes out (`status demolish`) sits in a roof that is there today, never in a `new`
  // one; every other window keeps off a roof that comes out.
  const leaving = n.status === "demolish";
  const barred = (r: RRoof) => r.status === (leaving ? "new" : "demolish");
  const WHY = leaving
    ? "which is marked `status new`: a `status demolish` window comes out of a roof that is there today"
    : "which is marked `status demolish`: only a `status demolish` window sits in a roof coming out";
  const NO_PLANES = "which declares no planes: a roof window sits in a `ridge`, `rise` or `edges` plane";
  let host: RRoof | undefined;
  if (n.roof !== undefined) {
    host = roofs.find((r) => r.id === n.roof);
    // Only its own group's roofs (`ResolveCtx.group`): each `place`d copy is a group of its own, and a file called
    // without `place` belongs to the plan.
    if (!host)
      return fail(
        HOST,
        `names roof "${n.roof}", which is not a roof of the plan or placed file it belongs to, on this storey`,
        n.roofSpan,
        STATEMENT_WORDS.has(n.roof) ? CLAUSE_HINT : undefined,
      );
    if (barred(host)) return fail(HOST, `names roof "${n.roof}", ${WHY}`, n.roofSpan);
    if (host._refused) return refused;
    if (facesOf(host).length === 0) return fail(HOST, `names roof "${n.roof}", ${NO_PLANES}`, n.roofSpan);
  } else {
    // Every roof over `at`: by its faces, or by its outline when it declares none.
    const over = roofs.filter((r) => {
      const faces = facesOf(r);
      return (faces.length > 0 ? faces : [r]).some((s) => pointInPolygon(at.x, at.y, s.ring));
    });
    // A window that comes out belongs to the roof that comes out with it, where one lies over `at`.
    const out = leaving ? over.filter((r) => r.status === "demolish") : [];
    const hosts = out.length > 0 ? out : over.filter((r) => !barred(r));
    const under = hosts.filter((r) => facesOf(r).length > 0);
    if (under.length > 1)
      return fail(
        HOST,
        `stands under ${under.length} roofs (${under.map((r) => `"${r.id}"`).join(", ")}): name one with \`roof <id>\``,
      );
    host = under[0];
    if (!host) {
      // A roof the window may well sit in was refused: that error is the one to read, and it says why there is no
      // plane here. Where the outline was refused too, whether the roof lay over `at` is not known.
      if (roofs.some((r) => r._refused && !barred(r) && (r._refused === "outline" || over.includes(r)))) return refused;
      const near = hosts[0] ?? over[0];
      return fail(
        HOST,
        near
          ? `stands under roof "${near.id}", ${hosts[0] ? NO_PLANES : WHY}`
          : "stands under no roof with declared planes of the plan or placed file it belongs to, on this storey",
      );
    }
  }
  const face = facesOf(host).find((s) => pointInPolygon(at.x, at.y, s.ring));
  const plane = face && planeOf(face);
  if (!face || !plane) return fail(FACE, `stands outside the declared faces of roof "${host.id}"`);
  const g = Math.hypot(plane.gx, plane.gy);
  if (!(g > 0)) return fail(FACE, `stands on a level face of roof "${host.id}", which has no slope`);
  // Up the slope `u`, along the level line `v`; the footprint's depth is the length foreshortened.
  const u = { x: plane.gx / g, y: plane.gy / g };
  const v = { x: -u.y, y: u.x };
  const cos = 1 / Math.hypot(1, g);
  const sin = g * cos;
  const hu = (length * cos) / 2;
  const hv = width / 2;
  const corner = (a: number, b: number): Point => ({
    x: atDblDig(at.x + a * hu * u.x + b * hv * v.x),
    y: atDblDig(at.y + a * hu * u.y + b * hv * v.y),
  });
  const footprint = footprintOrder([corner(-1, -1), corner(-1, 1), corner(1, 1), corner(1, -1)]);
  if (!insideFace(face.ring, at, u, v, hu, hv))
    return fail(
      FACE,
      `does not fit in one face of roof "${host.id}": its footprint crosses a ridge or a hip, or leaves the outline`,
    );
  const dormers = host.dormers ?? [];
  chargeSteps(dormers.length);
  if (dormers.some((d) => polygonsOverlap(footprint, d.surfaces[0]!.ring, 1e-6)))
    return fail(
      FACE,
      `stands where a \`dormer\` of roof "${host.id}" is: the face ends at the dormer, whose own roof takes no window yet`,
    );
  const z = zAt(plane, at);
  const low = atDblDig(z - (length / 2) * sin);
  const sill = Math.abs(low) < FLOOR_EPS ? 0 : low;
  const head = atDblDig(z + (length / 2) * sin);
  for (const [w, h, ok] of [
    ["sill", sill, isPlacedHeight(sill)],
    ["head", head, isDrawableHeight(head)],
  ] as const)
    if (!ok) {
      ctx.diag({ ...heightRangeDiagnostic(`Roof window "${id}"`, w, h), ...(n.span ? { span: n.span } : {}) });
      return refused;
    }
  return { ...refused, roof: host.id, footprint, sill, head };
}

/** {@link ElementDef.parse}. */
export function parseRoofWindow(ctx: ParseCtx): RoofWindowNode {
  const kw = ctx.eatKeyword("roof_window");
  const id = ctx.parseIdOpt();
  ctx.eatKeyword("at");
  const at = ctx.parsePoint();
  ctx.eatKeyword("width");
  const width = ctx.parseExpr();
  ctx.eatKeyword("length");
  const length = ctx.parseExpr();
  const node: RoofWindowNode = { kind: "roof_window", id, at, width, length, line: kw.line };
  // On the window's own line only, and never before `=` or `(`: a `roof` on the next line is a statement.
  if (isClause(ctx, "roof")) {
    const start = ctx.next().start;
    node.roof = ctx.eatIdent().value;
    node.roofSpan = ctx.spanFrom(start);
  }
  // `status existing|demolish|new`, the last clause, on the window's line.
  if (isClause(ctx, "status")) node.status = parseWallStatus(ctx);
  return node;
}

/** {@link ElementDef.resolve}. */
export function resolveRoofWindow(n: RoofWindowNode, ctx: ResolveCtx): RRoofWindow {
  const r = placedWindow(n, ctx);
  return n.status !== undefined ? { ...r, status: n.status } : r;
}

/** The frame's action: the centre and the footprint ride through; the host's id is namespaced. */
export function transformRoofWindow(el: RRoofWindow, t: TransformCtx): RRoofWindow {
  return {
    ...el,
    id: t.id,
    at: t.point(el.at),
    ...(el.roof ? { roof: t.nsId(el.roof) } : {}),
    // A turn moves the footprint's first corner and a mirror reverses it: put back in its order.
    footprint: footprintOrder(el.footprint.map((p) => t.point(p))),
  };
}
