/**
 * `walls from rooms exterior <t_ext> partition <t_int> [{ except <room> … }]` — derive the
 * whole wall set of a group from its rooms (ADR 0028 §3, plan decision D5).
 *
 * One statement per group (the root storey, or one `place`d component). It reads the rooms
 * the group itself declares, never a descendant's (ADR 0016), and derives the exterior ring
 * on the outline of their union (a second, counter-clockwise ring round a courtyard covered
 * exactly by `outdoor` surfaces; nothing round a hole covered by a `void`) and one partition
 * on every shared edge run of two rooms. A room is a rectangle or a rectilinear polygon; any
 * other room is refused or left out. The derivation itself is `src/room-tiling.ts`; this module
 * turns its runs into walls and its refusals into diagnostics naming the rooms.
 *
 * The statement draws nothing itself. Its derived walls join the group's wall list the moment
 * it resolves (`ElementDef.yieldsWalls`, which also moves the group's resolve order: rooms,
 * the hole covers, the authored walls, then this statement, then the openings), and from
 * there `ResolvedPlan.walls`: they are drawn, hosted on, measured and reported like any wall,
 * but they are never `elements`, have no author-facing id, and carry `_derived`.
 *
 * An authored wall lying exactly on a derived line wins over the shared span (coexistence);
 * the drop is reported in `describe().derived_walls[]`.
 *
 * Where a room of the group was sized from `clear` (ADR 0037), each of its four edges is held to
 * the walls standing on it, and the pieces it reads are charged to the step meter before the read.
 */

import {
  type Point,
  type RelDir,
  ROOM_EDGES,
  type RoomEdge,
  type WallsFromRoomsNode,
  type WallsPairClause,
  type WallsPairRoom,
} from "../ast.js";
import type { Diagnostic, Span } from "../diagnostics.js";
import type { Expr } from "../expr.js";
import { evaluateIn } from "../evaluator.js";
import { chargeSteps } from "../expr.js";
import { clearInputOf, type WallsToCome } from "../room-clear.js";
import type { ElementDef, ParseCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { DerivedWallRow, ROpening, ROutdoor, RRoom, RVoid, RWall, RWallsFromRooms } from "../ir.js";
import { parseAttachPos } from "../attach.js";
import { exprToSource } from "../expr-source.js";
import { DEFAULT_MATERIAL } from "../hatches.js";
import { segmentsOfWall } from "../geometry.js";
import { fmt3 as numStr } from "../num-format.js";
import { noteSquare, noteThickness } from "../ir/silent-accepts.js";
import { JUNCTION_NIB_DEFAULTS } from "../opening-junctions.js";
import { attachPosStr } from "../statement-print.js";
import {
  deriveWallsFromRooms,
  rectilinear,
  pickAt,
  ringParts,
  type RunPick,
  type TileCover,
  type TilePair,
  type TileRoom,
  type TileWallSeg,
} from "../room-tiling.js";
import { failExpected } from "../clause-order.js";
import { TOKEN_TEXT } from "../grammar/tokens.js";
import { opening } from "./opening.js";
import { parseWallStatus, wall } from "./wall.js";

/** The words that lead a clause of the statement's body. */
const BODY_CLAUSES = ["except", "open", "between"] as const;

export const wallsFromRooms: ElementDef = {
  kind: "walls",
  keyword: "walls",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): WallsFromRoomsNode {
    const kw = ctx.eatKeyword("walls");
    ctx.eatKeyword("from");
    ctx.eatKeyword("rooms");
    ctx.eatKeyword("exterior");
    const exteriorStart = ctx.peek().start;
    const exterior = ctx.parseExpr();
    const exteriorSpan = ctx.spanFrom(exteriorStart);
    ctx.eatKeyword("partition");
    const partitionStart = ctx.peek().start;
    const partition = ctx.parseExpr();
    const partitionSpan = ctx.spanFrom(partitionStart);
    // `status <s>` (preview-and-remodel B3a): every wall the statement derives takes it.
    const status = parseWallStatus(ctx);
    const except: WallsFromRoomsNode["except"] = [];
    let pairs: WallsPairClause[] | undefined;
    if (ctx.isType("lcurly")) {
      ctx.next();
      while (!ctx.isType("rcurly") && !ctx.isType("eof")) {
        if (ctx.isKeyword("except")) {
          const ex = ctx.next();
          if (!ctx.isType("ident") || (BODY_CLAUSES as readonly string[]).includes(ctx.peek().value)) {
            ctx.fail("`except` needs at least one room id", ex);
          }
          while (ctx.isType("ident") && !(BODY_CLAUSES as readonly string[]).includes(ctx.peek().value)) {
            const t = ctx.next();
            except.push({ id: t.value, span: { start: t.start, end: t.end } });
          }
          continue;
        }
        if (ctx.isKeyword("open") || ctx.isKeyword("between")) {
          if (pairs === undefined) pairs = [];
          pairs.push(parsePair(ctx));
          continue;
        }
        const t = ctx.peek();
        failExpected(
          ctx,
          `Expected "except", "open" or "between" in the \`walls from rooms\` body but found ${t.type === "eof" ? "end of input" : `"${t.value}"`}`,
          [...BODY_CLAUSES, TOKEN_TEXT.rcurly],
          { t, near: BODY_CLAUSES },
        );
      }
      ctx.eat("rcurly");
    }
    return {
      kind: "walls",
      id: "",
      exterior,
      exteriorSpan,
      partition,
      partitionSpan,
      except,
      ...(pairs ? { pairs } : {}),
      ...(status !== undefined ? { status } : {}),
      line: kw.line,
    };
  },

  idPrefix: () => "walls",

  resolve(node, ctx: ResolveCtx): RWallsFromRooms {
    const n = node as WallsFromRoomsNode;
    /** The thickness refusals, each the root of what the statement then fails to derive (RM9.4). */
    const thin: Diagnostic[] = [];
    const thick = (
      e: WallsFromRoomsNode["exterior"],
      what: string,
      valueSpan: Span | undefined,
      span = n.span,
    ): number => {
      const v = evaluateIn(ctx, e);
      const t = ctx.snap(v) || v;
      if (!(t > 0)) {
        const d: Diagnostic = {
          severity: "error",
          message: `\`walls from rooms\` needs a positive ${what} thickness`,
          code: "E_WALL_THICKNESS",
          span,
        };
        ctx.diag(d);
        thin.push(d);
      }
      noteSquare(ctx, "`walls from rooms`", `the ${what} thickness of \`walls from rooms\``, e, v, valueSpan ?? span);
      noteThickness(ctx, "`walls from rooms`", v, t, valueSpan ?? span, what);
      return t;
    };
    const tExt = thick(n.exterior, "exterior", n.exteriorSpan);
    const tInt = thick(n.partition, "partition", n.partitionSpan);
    const out: RWallsFromRooms = {
      kind: "walls",
      id: ctx.id,
      exterior: tExt,
      partition: tInt,
      except: n.except.map((x) => x.id),
      _derivedWalls: [],
      _derivedRows: [],
      _derivedOpenings: [],
      span: n.span,
      ...(n.status !== undefined ? { status: n.status } : {}),
    };
    const own = ctx.group?.() ?? [];
    if (own.some((e) => e.kind === "walls")) {
      ctx.diag({
        severity: "error",
        message:
          "A group may hold one `walls from rooms` statement: the first one already derives every wall of these rooms, so this one derives nothing",
        code: "E_WALLS_FROM_ROOMS_DUP",
        span: n.span,
      });
      return out;
    }
    const rooms = own.filter((e): e is RRoom => e.kind === "room" && e._unplaced !== true);
    const roomIds = new Set(rooms.map((r) => r.id));
    // A room that read the error value (AF3) is dropped: like a refused ring below, it is out
    // of the set quietly, named by an `except` or a clause without a word, and leaves no gap
    // that is reported. So is a room whose plugin result was refused (`E_PLUGIN_SHAPE`), which only
    // the group's rooms list holds. Empty on a plan that holds no such room.
    const gone = ctx.rooms.flatMap((r) => (r._errorValue && r._instance === undefined ? [r.id] : []));
    for (const x of n.except) {
      if (roomIds.has(x.id) || gone.includes(x.id)) continue;
      ctx.diag({
        severity: "error",
        message: `\`except ${x.id}\` names no room written beside it: \`walls from rooms\` derives from the rooms of the plan or component it is written in, so only those can be left out`,
        code: "E_WALL_BETWEEN_ROOM",
        span: x.span,
      });
    }
    const excluded = new Set(n.except.map((x) => x.id));
    refuseExceptedClear(rooms, excluded, ctx);
    // A rectilinear room that reported its own ring has no floor to derive from, so it is out of
    // the set, quietly: the plan already says why, and the gap it leaves is that error, not a
    // second one. A slanted ring stays in, and is refused as any slanted polygon is.
    const broken = new Set([
      ...rooms.filter((r) => r._ringRefused && !excluded.has(r.id) && rectilinear(r.poly!)).map((r) => r.id),
      ...gone,
    ]);
    const { pairs, clauses, bad } = resolvePairs(n, rooms, excluded, broken, ctx);
    if (pairs.length > 0) {
      out.pairs = pairs.map((p, k) =>
        p.kind === "open"
          ? {
              kind: "open",
              between: [p.a, p.b],
              ...(clauses[k]!.kind === "open" && clauses[k]!.id ? { id: clauses[k]!.id!.id } : {}),
              ...(p.width !== undefined ? { width: p.width } : {}),
            }
          : { kind: "thickness", between: [p.a, p.b], thickness: p.thickness },
      );
    }
    if (!(tExt > 0) || !(tInt > 0)) {
      // No wall is derived, for any room the statement does not leave out (not one it duplicates:
      // that one returned above).
      const kept = new Set(rooms.flatMap((r) => (excluded.has(r.id) ? [] : [r.id])));
      for (const d of thin) ctx.derivationRefused?.(d, kept);
      return out;
    }
    const set: TileRoom[] = rooms.filter((r) => !excluded.has(r.id) && !broken.has(r.id)).map(tileRoom);
    if (set.length === 0) {
      if (broken.size > 0) return out;
      ctx.diag({
        severity: "error",
        message:
          rooms.length === 0
            ? "`walls from rooms` has no room to derive walls from: no room is written beside it in this plan or component"
            : "`walls from rooms` has no room to derive walls from: `except` leaves out every room written beside it",
        code: "E_WALLS_FROM_NO_ROOMS",
        span: n.span,
      });
      return out;
    }
    const covers: TileCover[] = own.flatMap((e): TileCover[] => {
      if (e.kind === "void") return [coverOfVoid(e)];
      if (e.kind === "outdoor") return [coverOfOutdoor(e)];
      return [];
    });
    const authored: TileWallSeg[] = own.flatMap((e) =>
      e.kind === "wall"
        ? segmentsOfWall(e).flatMap((s) => (s.arc ? [] : [{ a: s.a, b: s.b, wallId: e.id, thickness: e.thickness }]))
        : [],
    );
    const res = deriveWallsFromRooms(set, covers, authored, tInt, ctx.elementBudget, { tExt, pairs });
    if (!res.ok) {
      let derives: Set<string> | undefined;
      const sized = rooms.flatMap((x) => (clearInputOf(x) !== undefined && !excluded.has(x.id) ? [`"${x.id}"`] : []));
      const clearNote =
        sized.length === 0
          ? undefined
          : `${sized.length === 1 ? `Room ${sized[0]} is` : `${sized.length} rooms (${sized.slice(0, 4).join(", ")}${sized.length > 4 ? ", …" : ""}) are`} sized from \`clear\`, which takes an edge no placement names to carry the exterior wall: where such an edge meets another room, write \`faces <edge> partition\` on the room, or its centreline size is half the difference of the two thicknesses too large.`;
      for (const r of res.refusals) {
        if (broken.size > 0 && r.code === "E_ROOMS_NOT_TILING") continue;
        const clause = r.clause === undefined ? undefined : clauses[r.clause]!;
        const onEdge = r.picks ? openOneEdge(r.picks, r.clause!, clauses, pairs, tExt, tInt, ctx) : [];
        const d: Diagnostic = {
          severity: "error",
          ...refusalText(r, onEdge),
          code: r.code,
          span: clause?.span ?? n.span,
        };
        // Rooms sized from `clear` (ADR 0037) that took the wrong wall on an edge come out half the
        // difference too large, which reads as an overlap or a gap: say where to look.
        if ((r.code === "E_ROOMS_OVERLAP" || r.code === "E_ROOMS_NOT_TILING") && clearNote !== undefined)
          d.hints = [...(d.hints ?? []), clearNote];
        ctx.diag(d);
        // The root of each opening the statement leaves with no wall (RM9.4): one set per statement.
        derives ??= new Set(set.map((x) => x.id));
        ctx.derivationRefused?.(d, derives, r.overlaps && new Set(r.overlaps));
      }
      return out;
    }
    // A clause the statement refused above (a room it cannot name, a pair named twice, a
    // thickness or width that is not positive) derives nothing: the plan is already an error.
    if (bad) return out;
    for (const spec of res.walls) {
      out._derivedRows.push({
        from: "rooms",
        name: spec.name,
        ...(spec.between ? { between: spec.between } : {}),
        ...(spec.dropped.length > 0 ? { dropped: spec.dropped } : {}),
      });
      for (const piece of spec.pieces) {
        const w: RWall = {
          kind: "wall",
          id: piece.name,
          category: spec.role,
          thickness: spec.role === "exterior" ? tExt : (spec.thickness ?? tInt),
          material: DEFAULT_MATERIAL,
          hatchScale: 1,
          hatchAngle: 0,
          height: ctx.storeyHeight,
          points: piece.points,
          closed: piece.closed,
          openings: [],
          span: n.span,
          ...(n.status !== undefined ? { status: n.status } : {}),
          _idAuthored: false,
          _derived: {
            from: "rooms",
            ...(spec.ring ? { ring: spec.ring } : {}),
            ...(spec.between ? { between: spec.between } : {}),
            ...(spec.open
              ? {
                  open: {
                    span: clauses[spec.open.clause]!.span,
                    ...(spec.open.whole ? { whole: true as const } : {}),
                  },
                }
              : {}),
          },
        };
        out._derivedWalls.push(w);
        // The opening an `open between` clause voids the run with: hosted on the run (whole,
        // since an authored wall on an open run is refused), across its clear span.
        if (spec.open && piece.name === spec.name) {
          const clause = clauses[spec.open.clause] as Extract<WallsPairClause, { kind: "open" }>;
          out._derivedOpenings.push({
            kind: "opening",
            id: clause.id?.id ?? `${spec.name}:open`,
            at: spec.open.at,
            width: spec.open.width,
            host: segmentsOfWall(w)[0]!,
            head: w.height,
            span: clause.span,
            _derived: {
              from: "rooms",
              between: spec.between!,
              idAuthored: clause.id !== undefined,
              written: [clause.a.id, clause.b.id],
            },
          });
        }
      }
    }
    checkClearRooms(rooms, excluded, out._derivedWalls, authored, tInt, ctx);
    return out;
  },

  /** The thicknesses the statement will derive with, as {@link thick} and `resolvePairs` read them. */
  wallsToCome(node, read, snap): WallsToCome {
    const n = node as WallsFromRoomsNode;
    chargeSteps(2 + (n.pairs?.length ?? 0));
    const t = (e: Expr): number => {
      const v = read(e);
      return snap(v) || v;
    };
    return {
      exterior: t(n.exterior),
      partition: t(n.partition),
      pairs: (n.pairs ?? []).flatMap((c) =>
        c.kind === "thickness" ? [{ a: c.a.id, b: c.b.id, thickness: t(c.thickness) }] : [],
      ),
    };
  },

  /** The openings `open between` derives: ordinary openings, entered in the plan's elements
   *  right after the statement (`ElementDef.yieldsElements`). */
  yieldsElements: (resolved) => (resolved as RWallsFromRooms)._derivedOpenings,
  authoredChildIds: (node) =>
    ((node as WallsFromRoomsNode).pairs ?? []).flatMap((c) => (c.kind === "open" && c.id ? [c.id] : [])),

  /** An authored door, window or opening hosted by position on the span an `open between`
   *  clause voids would close what the clause opened: refused, on the clause
   *  (`E_WALL_BETWEEN_OPEN`). One beside it, on the partition a `width` leaves, is fine. */
  auditGroup(resolved, own, diag): void {
    const s = resolved as RWallsFromRooms;
    if (s._derivedOpenings.length === 0) return;
    const byWall = new Map(s._derivedOpenings.map((o) => [o.host!.wallId, o]));
    for (const e of own) {
      if (e.kind !== "door" && e.kind !== "window" && e.kind !== "opening") continue;
      const o = e.host ? byWall.get(e.host.wallId) : undefined;
      if (!o) continue;
      // Only over the voided span: the partition a `width` leaves beside it is ordinary wall,
      // and a jamb touching the opening's is allowed (positive overlap, exactly).
      const vertical = o.host!.a.x === o.host!.b.x;
      const along = (p: Point): number => (vertical ? p.y : p.x);
      const lo = Math.max(along(o.at) - o.width / 2, along(e.at) - e.width / 2);
      const hi = Math.min(along(o.at) + o.width / 2, along(e.at) + e.width / 2);
      if (!(hi > lo)) continue;
      const [a, b] = o._derived!.between;
      diag({
        severity: "error",
        message: `\`walls from rooms\` cannot open the pair: ${e.kind} "${e.id}" stands on the edge "${a}" and "${b}" share, which the clause declares open`,
        code: "E_WALL_BETWEEN_OPEN",
        span: o.span,
        // Reported at the statement's own span, so the opening's is offered only from the same file (AF1).
        ...(e.span && e._file === s._file
          ? { relatedSpans: [{ span: e.span, message: `the ${e.kind} on the open edge` }] }
          : {}),
        hints: [
          `Remove the ${e.kind} (the edge is already open), or remove the \`open between\` clause and keep the wall with the ${e.kind} in it.`,
        ],
      });
    }
  },

  yieldsWalls: (resolved) => (resolved as RWallsFromRooms)._derivedWalls,
  dependsOn: ["void", "outdoor"],
  // `A|B`, `exterior#2` and the `~n` runs cannot be spelled by an identifier; `exterior` can.
  reservedIds: ["exterior"],

  /** Every derived wall's drawn band: the page must contain what the walls draw. */
  bounds(resolved): Point[] {
    return (resolved as RWallsFromRooms)._derivedWalls.flatMap((w) => wall.bounds(w));
  },

  /** The two thicknesses and every derived wall's own measures. */
  measures(resolved): number[] {
    const s = resolved as RWallsFromRooms;
    return [s.exterior, s.partition, ...s._derivedWalls.flatMap((w) => wall.measures!(w))];
  },

  /** Each derived wall as a wall costs (`wall.drawCost`, 2); the statement draws nothing else. */
  drawCost: (resolved) => 2 * (resolved as RWallsFromRooms)._derivedWalls.length,

  /** Nothing: the derived walls are drawn with every other wall, from `ResolvedPlan.walls`. */
  render: () => [],

  /** The frame's action: each derived wall rides as a wall, its name namespaced. */
  transform(resolved, t: TransformCtx): RWallsFromRooms {
    const s = resolved as RWallsFromRooms;
    const f = t.frame as { prefix?: string; component?: string };
    return {
      ...s,
      id: t.id,
      _derivedWalls: s._derivedWalls.map((w) => {
        const moved = wall.transform!(w, { ...t, id: t.nsId(w.id) }) as RWall;
        // The rooms it stands between are named as the plan names them (`west.a`).
        if (w._derived?.between) {
          moved._derived = { ...w._derived, between: [t.nsId(w._derived.between[0]), t.nsId(w._derived.between[1])] };
        }
        if (f.prefix !== undefined) moved._instance = f.prefix;
        if (f.component !== undefined) moved._component = f.component;
        return moved;
      }),
      _derivedRows: s._derivedRows.map((r): DerivedWallRow => {
        const row: DerivedWallRow = { ...r, name: t.nsId(r.name) };
        if (r.between) row.between = [t.nsId(r.between[0]), t.nsId(r.between[1])];
        if (r.dropped) {
          row.dropped = r.dropped.map((d) => {
            const a = t.point({ x: d.x1, y: d.y1 });
            const b = t.point({ x: d.x2, y: d.y2 });
            return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, by: t.nsId(d.by) };
          });
        }
        return row;
      }),
      _derivedOpenings: s._derivedOpenings.map((o) => {
        const moved = opening.transform!(o, { ...t, id: t.nsId(o.id) }) as ROpening;
        moved._derived = { ...o._derived!, between: [t.nsId(o._derived!.between[0]), t.nsId(o._derived!.between[1])] };
        if (f.prefix !== undefined) moved._instance = f.prefix;
        if (f.component !== undefined) moved._component = f.component;
        return moved;
      }),
    };
  },
};

/** `open [id=<name>] between <A> and <B> [width <mm>]` or `between <A> and <B> thickness <mm>`. */
function parsePair(ctx: ParseCtx): WallsPairClause {
  const first = ctx.peek();
  let id: { id: string; span: { start: number; end: number } } | undefined;
  const open = ctx.isKeyword("open");
  if (open) {
    ctx.next();
    const name = ctx.parseIdOpt();
    if (name) {
      const t = ctx.peek(-1);
      id = { id: name, span: { start: t.start, end: t.end } };
    }
  }
  ctx.eatKeyword("between");
  const room = (): WallsPairRoom => {
    const t = ctx.eatIdent();
    return { id: t.value, span: { start: t.start, end: t.end } };
  };
  const a = room();
  ctx.eatKeyword("and");
  const b = room();
  const span = (): { start: number; end: number } => ({ start: first.start, end: ctx.peek(-1).end });
  if (open) {
    let width: Expr | undefined;
    const eatWidth = (): void => {
      if (width !== undefined || !ctx.isKeyword("width")) return;
      ctx.next();
      width = ctx.parseExpr();
    };
    /** `open … at …`: what the author wants exists, as a statement. It quotes their own words. */
    const positioned = (): void => {
      if (!ctx.isKeyword("at")) return;
      const at = ctx.next();
      const { pos } = parseAttachPos(ctx);
      eatWidth();
      const name = id ? `id=${id.id} ` : "";
      const wide = width === undefined ? "<mm>" : exprToSource(width);
      // What the statement it quotes can stand on: a plain length reads from the run's start, as
      // on a wall, and a percentage or a corner names nothing `between` can read.
      const said =
        pos.kind === "mm"
          ? `${attachPosStr(pos)} from start`
          : pos.kind === "percent" || pos.kind === "corner"
            ? "<mm> from start"
            : attachPosStr(pos);
      ctx.fail(
        `\`open between\` takes no position: it voids the boundary across its clear span, or a \`width\` centred on it. For an opening placed along a wall that stays, remove the clause and write \`opening ${name}between ${a.id} and ${b.id} at ${said} width ${wide}\` after the statement`,
        at,
      );
    };
    positioned();
    eatWidth();
    positioned();
    return { kind: "open", ...(id ? { id } : {}), a, b, ...(width ? { width } : {}), span: span() };
  }
  ctx.eatKeyword("thickness");
  const thickness = ctx.parseExpr();
  return { kind: "thickness", a, b, thickness, span: span() };
}

/** A room written by its clear size that `except` leaves out: no wall will stand on its edges. */
function refuseExceptedClear(rooms: readonly RRoom[], excluded: ReadonlySet<string>, ctx: ResolveCtx): void {
  if (excluded.size === 0) return;
  for (const r of rooms) {
    const c = excluded.has(r.id) ? clearInputOf(r) : undefined;
    if (c === undefined) continue;
    ctx.diag({
      severity: "error",
      code: "E_ROOM_CLEAR",
      message: `Room "${r.id}" is written by its clear size, but \`except ${r.id}\` leaves it out of \`walls from rooms\`, so no derived wall stands on its edges and the clear size was measured to nothing`,
      span: c.span,
      hints: ["Write the room's centreline `size`, or take it out of `except`."],
    });
  }
}

/** The placement word that makes `edge` the one a room shares with the room it names. */
const PLACED_AGAINST: Readonly<Record<RoomEdge, RelDir>> = {
  left: "right-of",
  right: "left-of",
  top: "below",
  bottom: "above",
};

/** One wall piece lying on a room's edge, as {@link checkClearRooms} reads it. */
interface EdgePiece {
  lo: number;
  hi: number;
  thickness: number;
  /** `exterior` or `partition` for a derived wall; undefined for an authored one. */
  as?: string;
  /** The rooms a derived partition stands between, or the authored wall's id. */
  between?: readonly [string, string];
  wallId: string;
}

/**
 * Hold each `clear` room's assumptions to the walls that now stand (ADR 0037 §3): every edge must
 * carry one wall along its whole length, of the class and thickness the room's size was worked
 * from. An edge that does not is `E_ROOM_CLEAR_EDGE`, naming the edge, what was assumed, what
 * stands there and the clause that would agree with it. It reports only: nothing is moved or
 * re-derived. Runs only where a room of the group was written with `clear`: one pass over the
 * walls' segments to index them by line, then each such room's four edges read the pieces on
 * their own line, every pass charged before it runs.
 */
function checkClearRooms(
  rooms: readonly RRoom[],
  excluded: ReadonlySet<string>,
  derived: readonly RWall[],
  authored: readonly TileWallSeg[],
  tInt: number,
  ctx: ResolveCtx,
): void {
  if (!rooms.some((r) => clearInputOf(r) !== undefined)) return;
  chargeSteps(rooms.length + authored.length);
  for (const w of derived) chargeSteps(w.points.length + 1);
  const pieces: Array<Omit<EdgePiece, "lo" | "hi"> & { a: Point; b: Point }> = [
    ...derived.flatMap((w) =>
      segmentsOfWall(w).map((sg) => ({
        a: sg.a,
        b: sg.b,
        thickness: w.thickness,
        as: w.category,
        wallId: w.id,
        ...(w._derived?.between ? { between: w._derived.between } : {}),
      })),
    ),
    ...authored.map((sg) => ({ a: sg.a, b: sg.b, thickness: sg.thickness ?? 0, wallId: sg.wallId })),
  ];
  // The axis-parallel pieces by the line they lie on, so an edge reads only its own line's.
  const byLine = new Map<string, typeof pieces>();
  for (const p of pieces) {
    const key = p.a.x === p.b.x ? `v${p.a.x}` : p.a.y === p.b.y ? `h${p.a.y}` : undefined;
    if (key === undefined) continue;
    const at = byLine.get(key);
    if (at === undefined) byLine.set(key, [p]);
    else at.push(p);
  }
  for (const r of rooms) {
    const c = clearInputOf(r);
    if (c === undefined || excluded.has(r.id)) continue;
    const x1 = r.at.x + r.size.w;
    const y1 = r.at.y + r.size.h;
    for (const edge of ROOM_EDGES) {
      const vertical = edge === "left" || edge === "right";
      const line = edge === "left" ? r.at.x : edge === "right" ? x1 : edge === "top" ? r.at.y : y1;
      const [lo0, hi0] = vertical ? [r.at.y, y1] : [r.at.x, x1];
      const lying = byLine.get(`${vertical ? "v" : "h"}${line}`) ?? [];
      // One read of each piece on the line, and a sort of those on the edge.
      chargeSteps(1 + 2 * lying.length);
      const on: EdgePiece[] = [];
      for (const p of lying) {
        const [u, v] = vertical ? [p.a.y, p.b.y] : [p.a.x, p.b.x];
        const lo = Math.max(lo0, Math.min(u, v));
        const hi = Math.min(hi0, Math.max(u, v));
        if (hi > lo) on.push({ ...p, lo, hi });
      }
      on.sort((p, q) => p.lo - q.lo);
      let reach = lo0;
      for (const p of on) if (p.lo <= reach) reach = Math.max(reach, p.hi);
      const whole = on.length > 0 && reach >= hi0;
      const first = on[0];
      const one = whole && on.every((p) => p.as === first!.as && p.thickness === first!.thickness);
      const took = c.edges[edge];
      if (one && first!.thickness === took.thickness && (first!.as === undefined || first!.as === took.as)) continue;
      const other = (p: EdgePiece): string | undefined => p.between?.find((x) => x !== r.id);
      const name = (p: EdgePiece): string =>
        p.as === undefined
          ? `the authored wall "${p.wallId}" of ${numStr(p.thickness)} mm`
          : p.as === "exterior"
            ? `the exterior wall of ${numStr(p.thickness)} mm`
            : `a partition of ${numStr(p.thickness)} mm${other(p) ? ` shared with "${other(p)}"` : ""}`;
      const why =
        took.by === "placement"
          ? "the edge its placement names"
          : took.by === "neighbour"
            ? "an edge another room is placed against"
            : took.by === "faces"
              ? `\`faces ${edge} ${took.as}\``
              : "the default for an edge no placement names";
      let found: string;
      let hint: string;
      const bySize = `write room "${r.id}" by its centreline \`size\``;
      if (on.length === 0) {
        found = "no wall stands there";
        hint = `A clear size is measured to a wall on every edge: ${bySize}.`;
      } else if (!one) {
        const parts = [...new Set(on.map(name))];
        if (!whole) parts.push("a stretch with no wall");
        found = `the edge is not one wall along its whole length: it meets ${parts.join(", ")}`;
        hint = `A clear size is measured to one wall on each edge: ${bySize}, or split the room where the wall changes.`;
      } else {
        const p = first!;
        found = `${p.as === undefined ? "" : "`walls from rooms` derives "}${name(p)}${p.as === undefined ? " stands" : ""} there, so the clear size is ${numStr(Math.abs(p.thickness - took.thickness) / 2)} mm off`;
        if (p.as === undefined) {
          hint = `A clear size reads only the thicknesses of \`walls from rooms\`: ${bySize}, or give the wall "${p.wallId}" the thickness the statement would.`;
        } else if (p.as === "partition" && p.thickness !== tInt) {
          const o = other(p);
          hint = `That partition has its own thickness (\`between … thickness\`), which a clear size reads only for the room its placement names: place "${r.id}" \`${PLACED_AGAINST[edge]} ${o ?? "<room>"}\`, or ${bySize}.`;
        } else {
          hint =
            took.by === "faces"
              ? `Change the clause to \`faces ${edge} ${p.as}\`, or delete it if that is the edge's default.`
              : `Write \`faces ${edge} ${p.as}\` on room "${r.id}": its centreline size then changes by ${numStr(Math.abs(p.thickness - took.thickness) / 2)} mm, so a room placed beside it with \`at\` moves by as much.`;
        }
      }
      ctx.diag({
        severity: "error",
        code: "E_ROOM_CLEAR_EDGE",
        message: `Room "${r.id}" was sized from \`clear\` taking its ${edge} edge to carry ${took.as === "exterior" ? "the exterior wall" : "a partition"} of ${numStr(took.thickness)} mm (${why}), but ${found}. Nothing was moved`,
        span: took.span ?? c.span,
        hints: [hint],
      });
    }
  }
}

/**
 * The statement's pair clauses, checked and evaluated in source order: each must name two
 * rectangular or rectilinear rooms of the derivation (`E_WALL_BETWEEN_ROOM`, on the name) and no
 * pair twice (`E_WALL_BETWEEN_DUP`, on the later clause); a thickness is judged as a wall's is
 * (`E_WALL_THICKNESS`), a width as an opening's (`E_OPENING_WIDTH`). Returns the clauses that
 * passed, as the derivation reads them, beside their source clauses; `bad` when any failed.
 */
function resolvePairs(
  n: WallsFromRoomsNode,
  rooms: readonly RRoom[],
  excluded: ReadonlySet<string>,
  broken: ReadonlySet<string>,
  ctx: ResolveCtx,
): { pairs: TilePair[]; clauses: WallsPairClause[]; bad: boolean } {
  const pairs: TilePair[] = [];
  const clauses: WallsPairClause[] = [];
  let bad = false;
  const byId = new Map(rooms.map((r) => [r.id, r]));
  // Decided once per room: a clause may name one many times.
  const slanted = n.pairs
    ? new Set(rooms.filter((r) => r.poly && !r.circle && !rectilinear(r.poly)).map((r) => r.id))
    : null;
  const seen = new Set<string>();
  for (const c of n.pairs ?? []) {
    let ok = true;
    const word = c.kind === "open" ? "open between" : "between";
    for (const x of [c.a, c.b]) {
      // Refused already, on the room: the clause cannot act, and has nothing to add.
      if (broken.has(x.id)) {
        ok = false;
        continue;
      }
      const r = byId.get(x.id);
      const why = !r
        ? "names no room written beside it: a clause names rooms of the plan or component the statement is written in"
        : r.circle || slanted?.has(x.id)
          ? `is a ${r.circle ? "circle room" : r.edges ? "polygon room with an arc edge" : "polygon room with an edge that is neither horizontal nor vertical"}: only rectangular and rectilinear rooms share an edge run`
          : excluded.has(x.id)
            ? "is left out by `except`, so no wall is derived round it"
            : undefined;
      if (why === undefined) continue;
      ok = false;
      ctx.diag({
        severity: "error",
        message: `\`${word} ${c.a.id} and ${c.b.id}\` cannot name "${x.id}": it ${why}`,
        code: "E_WALL_BETWEEN_ROOM",
        span: x.span,
      });
    }
    const key = JSON.stringify([c.a.id, c.b.id].sort());
    if (seen.has(key)) {
      ok = false;
      ctx.diag({
        severity: "error",
        message: `"${c.a.id}" and "${c.b.id}" are already named by an earlier clause of this \`walls from rooms\`: a pair takes one clause, \`open between\` or \`between … thickness\``,
        code: "E_WALL_BETWEEN_DUP",
        span: c.span,
      });
    }
    seen.add(key);
    if (c.kind === "thickness") {
      const v = evaluateIn(ctx, c.thickness);
      const t = ctx.snap(v) || v;
      if (!(t > 0)) {
        ok = false;
        ctx.diag({
          severity: "error",
          message: `\`between ${c.a.id} and ${c.b.id} thickness\` needs a positive thickness`,
          code: "E_WALL_THICKNESS",
          span: c.span,
        });
      }
      if (ok) pairs.push({ kind: "thickness", a: c.a.id, b: c.b.id, thickness: t });
    } else {
      let width: number | undefined;
      if (c.width) {
        const v = evaluateIn(ctx, c.width);
        width = ctx.snap(v) || v;
        if (!(width > 0)) {
          ok = false;
          ctx.diag({
            severity: "error",
            message: `\`open between ${c.a.id} and ${c.b.id} width\` needs a positive width`,
            code: "E_OPENING_WIDTH",
            span: c.span,
          });
        }
      }
      if (ok) pairs.push({ kind: "open", a: c.a.id, b: c.b.id, ...(width !== undefined ? { width } : {}) });
    }
    if (ok) clauses.push(c);
    else bad = true;
  }
  return { pairs, clauses, bad };
}

/** A room as the derivation reads it. A circle's `poly` is its 48-gon: never read as a ring here. */
function tileRoom(r: RRoom): TileRoom {
  if (r.circle) return { id: r.id, shape: "circle" };
  if (!r.poly) return { id: r.id, rect: { x0: r.at.x, y0: r.at.y, x1: r.at.x + r.size.w, y1: r.at.y + r.size.h } };
  const parts = ringParts(r.poly);
  return parts ? { id: r.id, parts, ring: r.poly } : { id: r.id, shape: r.edges ? "arc" : "polygon" };
}

function coverOfVoid(v: RVoid): TileCover {
  // A `polygon` void covers by its ring, as a polygon `outdoor` does.
  if (v.poly) return { kind: "void", poly: v.poly };
  return { kind: "void", rect: { x0: v.at.x, y0: v.at.y, x1: v.at.x + v.size.w, y1: v.at.y + v.size.h } };
}

function coverOfOutdoor(o: ROutdoor): TileCover {
  if (o.poly) return { kind: "outdoor", poly: o.poly };
  return { kind: "outdoor", rect: { x0: o.at.x, y0: o.at.y, x1: o.at.x + o.size.w, y1: o.at.y + o.size.h } };
}

/**
 * What opens one edge of a pair an `open` clause cannot, one statement per run, ready to paste
 * once the clause is gone. Its width keeps a nib at each end whatever meets the run there: half
 * the thickest wall the statement can derive, plus the nib a relational opening needs, plus what
 * the grid moved its centre by. A statement with no room for that says `width <mm>`.
 */
function openOneEdge(
  picks: readonly RunPick[],
  k: number,
  clauses: readonly WallsPairClause[],
  pairs: readonly TilePair[],
  tExt: number,
  tInt: number,
  ctx: ResolveCtx,
): string[] {
  const { id, a, b } = clauses[k] as Extract<WallsPairClause, { kind: "open" }>;
  const written = pairs[k]!.kind === "open" ? (pairs[k] as Extract<TilePair, { kind: "open" }>).width : undefined;
  const name = id?.id ?? "o";
  let thickest = Math.max(tExt, tInt);
  for (const p of pairs) if (p.kind === "thickness") thickest = Math.max(thickest, p.thickness);
  const { minJunctionNibMm, junctionNibThicknessRatio } = JUNCTION_NIB_DEFAULTS;
  const nib = Math.max(minJunctionNibMm, tInt * junctionNibThicknessRatio);
  const { grid } = ctx;
  return picks.map((pick) => {
    const { at, off } = pickAt(pick, ctx.snapPt);
    const fits = pick.run.r1 - pick.run.r0 - thickest - 2 * nib - 2 * off;
    const wide = written ?? (grid > 0 ? Math.floor(fits / grid) * grid : fits);
    const width = wide > 0 ? numStr(wide) : "<mm>";
    return pick.from
      ? `opening id=${name} between ${a.id} and ${b.id} at ${at} width ${width}`
      : `opening id=${name} at ${at} width ${width}`;
  });
}

/** A refusal in words: what is refused, the rooms, and what to do. */
function refusalText(
  r: { code: string; rooms: string[]; why: string },
  onEdge: readonly string[],
): { message: string; hints: string[] } {
  switch (r.code) {
    case "E_ROOM_NOT_RECTANGLE":
      return {
        message: `\`walls from rooms\` derives walls from rectangular or rectilinear rooms only: ${r.why}`,
        hints: [
          `Leave the room out with \`except ${r.rooms.join(" ")}\` and draw its walls by hand, or split it into rectangles.`,
        ],
      };
    case "E_ROOMS_OVERLAP":
      return {
        message: `\`walls from rooms\` cannot derive walls between rooms that overlap: ${r.why}`,
        hints: ["Move or resize the rooms so they meet edge to edge; a shared edge becomes the partition."],
      };
    case "E_ROOMS_NOT_TILING":
      return {
        message: `\`walls from rooms\` needs the rooms to tile one connected floor: ${r.why}`,
        hints: [
          "Write the leftover floor (a corridor, a lobby) as a room of its own, so every part of the floor belongs to a room and the rooms meet edge to edge.",
          // Only where a whole part can be left out (RM9.33): `except` mends no hole and no pinch.
          ...(r.why.includes("separate parts")
            ? [
                "If a part stands apart on purpose, leave its rooms out with `{ except <room> }` and draw its walls: `wall … around [<room> …]` and `wall … between <A> and <B>` where every room is a rectangle, else points typed by hand (`{ (x,y) … close }`).",
              ]
            : []),
        ],
      };
    case "E_ELEMENT_LIMIT":
      return {
        message: `Plan expands past its element budget: \`walls from rooms\` derives none, because ${r.why}`,
        hints: [
          "Remove the short authored walls lying on the derived lines, or write those walls by hand without the statement.",
        ],
      };
    case "E_WALL_BETWEEN_NOT_ADJACENT":
      return {
        message: `\`walls from rooms\` cannot apply the clause: ${r.why}`,
        hints: ["Name two rooms that meet along an edge, or remove the clause."],
      };
    case "E_WALL_BETWEEN_OPEN":
      return {
        message: `\`walls from rooms\` cannot open the pair: ${r.why}`,
        hints: [
          "Remove the authored wall (or the door, window or opening on that edge), or remove the `open between` clause and keep the wall.",
        ],
      };
    case "E_OPENING_HOST_AMBIGUOUS":
      return {
        message: `\`walls from rooms\` cannot open the pair: ${r.why}`,
        hints: [
          "If no boundary should stand between them, write the two rooms as one room.",
          ...onEdge.map((s, k) => `To open edge ${k + 1}, remove the clause and write \`${s}\`.`),
        ],
      };
    case "E_WALL_BETWEEN_WIDTH":
      return {
        message: `\`walls from rooms\` cannot derive the opening: ${r.why}`,
        hints: ["Give a `width` no larger than the clear span, or leave `width` out to open the whole clear span."],
      };
    default:
      return {
        message: `\`walls from rooms\` cannot fit a partition on a shared edge shorter than its thickness: ${r.why}`,
        hints: ["Line the rooms' edges up, or make the shared edge at least as long as the partition is thick."],
      };
  }
}
