/**
 * Lint for the furniture relations (ADR 0029 §6): a declared `clear front|sides|left|right <mm>` that
 * measures short, and the undeclared seat check of plan-soundness PS2.11 — a chair at a table
 * or desk whose front faces away from it.
 *
 * Both read the geometry `src/furniture-relation.ts` states once: the front ray `facing`
 * derives a turn from, and the clear-zone measure `describe()` reports.
 * Move hints use the step meter for bounded work when checking the proposed footprint.
 */

import { outlinesUnread, partIn } from "../outline-steps.js";
import { orientationMatters } from "../../fixtures-catalog.js";
import { requiresWall } from "../../fixtures-catalog-facts.js";
import { keepsLandings } from "./clearances.js";
import { keepsExits } from "./doors.js";
import { clipSteps, pieceMid } from "../../outline-reads.js";
import { an } from "../../article.js";
import { applyVec } from "../../algebra/d4-letters.js";
import { actOnQuarterTurn, inverse } from "../../algebra/d4-ops.js";
import { CLEAR_ZONES, type Point } from "../../ast.js";
import { pointInRoomBox } from "../../analyze.js";
import { rectOf } from "../../analyze/size-rect.js";
import { rectInRoomBox, outlineInRoomBox } from "../../analyze/room-kind-checks.js";
import type { Diagnostic } from "../../diagnostics.js";
import { frontPhrase } from "../../elements/back-line.js";
import { backsOf } from "../../piece-faces.js";
import { canonicalFixture, seatDrawingFamilies } from "../../elements/fixture-families.js";
import { drawnSeatLanes } from "../../elements/furniture-frame.js";
import { sofaLRunDepth } from "../../elements/glyphs-living.js";
import { chargeSteps, numberSpelling } from "../../expr.js";
import {
  type ClearCorner,
  clearCorners,
  type CornerMeasure,
  measureCorner,
  obstacleOf,
} from "../../furniture-corners.js";
import type { WallSegment } from "../../geometry.js";
import {
  cross3,
  pointInPolygon,
  polygonSignedArea2,
  polygonsOverlap,
  rectRing,
  VERTEX_EPS,
} from "../../geometry/polygon.js";
import { polygonsOverlapCost } from "../../geometry/polygon-extra.js";
import { type BBox, mergedLength, overlap1d } from "../../geometry/rect.js";
import {
  type Axis,
  type DeclaredObstacle,
  clearWorldOf,
  type DeclaredWorld,
  facingTurn,
  TURNS,
  type Turn,
  frontOf,
  frontRayHit,
  outlineRaySteps,
  measureClear,
  ownSideEdge,
} from "../../furniture-relation.js";
import { seatingOf } from "../../elements/seating.js";
import type { RFurniture } from "../../ir.js";
import { measureBehind } from "../../seating-clear.js";
import { cite } from "../rule-ref.js";
import { furnitureNames, keepStateOfIr, prefixedElements } from "../../ir/side-tables.js";
import { refsOf } from "../../keep.js";
import { wallRef } from "../../wall-ref.js";
import type { LintContext, LintRule } from "../context.js";
import { doorStatement } from "../door-statements.js";
import type { Hosted } from "../element-phrases.js";
import { deficitMm, pasted } from "../measure.js";
import { citeValues, obstacleCited } from "../values-ref.js";
import { pairAllowance, type StoreyAllowance, storeyAllowance } from "../storey-allowance.js";
import { PAIR_WARNING_STEPS } from "../pair-steps.js";
import { pairReads } from "../pair-steps.js";
import { type LintWork, newLintWork } from "../work.js";
import { drawStorey } from "../plan-steps.js";
import { filePairSkips, fixtureBackToRoom, fixtureFloating, offsetSearch, SEPARATE_SEATS } from "./furniture.js";
import { onRun } from "./openings.js";
import { solidFurniture } from "../../fixture-layers.js";
import { maxOf, minOf, pushAll } from "../../many.js";
import { echoLabel, echoName, pieceName } from "../../element-name.js";

/** The room a piece is in, as a person names it: its declared room, else the room whose floor
 *  holds its centre; `""` when none does. */
export function inRoomPhrase(f: RFurniture, ctx: LintContext, forHint = false): string {
  const room =
    (f.room !== undefined ? ctx.rooms.find((r) => r.id === f.room) : undefined) ??
    ctx.rooms.find((r) => {
      const box = ctx.roomRects.get(r.id);
      return box !== undefined && pointInRoomBox(pieceMid(f), box);
    });
  // A message names an unlabelled room by what it is; a hint by its id, the handle to edit by.
  return room ? ` in ${echoLabel(room) ?? (forHint ? room.id : ctx.nameOf(room))}` : "";
}

/** The seated island a warning about its stools is of, by the id its author gave it: two islands may share a label.
 *  An id the compiler made up stays out of a message (PS2.22). */
const seatedName = (f: RFurniture): string => (f._idAuthored === true ? `island "${echoName(f.id)}"` : "the island");

/** What stands in a clear zone, in prose (no id) and in a hint (with one). */
function obstaclePhrase(o: DeclaredObstacle, ctx: LintContext): { prose: string; hint: string } {
  switch (o.kind) {
    case "furniture":
      return { prose: `the ${pieceName(o.piece)}`, hint: `"${o.piece.id}"` };
    case "wall":
      return { prose: `${an(o.seg.category)} wall`, hint: wallRef(ctx.ir.walls, o.seg) };
    case "swing":
      return { prose: "a door's swing", hint: `the swing of door "${o.door.id}"` };
    case "column":
      return { prose: "a column", hint: `column "${o.column.id}"` };
  }
}

/** Round a move up to whole grid steps so snapping preserves the requested clearance. */
const gridMove = (by: number, grid: number): number => (grid > 0 ? Math.ceil(by / grid - 1e-9) * grid : by);

/** Where `piece` stands moved `distance` along `u`, when it can be written so and is clear there, in its room. */
function movedTo(
  ctx: LintContext,
  piece: RFurniture,
  u: Axis,
  distance: number,
  clear: ReturnType<typeof offsetSearch>["clear"],
): BBox | undefined {
  if (piece._placement !== undefined && piece._placement !== "absolute") return;
  // An island and its stools move together, and only the one piece would be tried here.
  if (piece._seat || piece._seating) return;
  const fr = rectOf(piece);
  const moved = { ...fr, x: fr.x + u.x * distance, y: fr.y + u.y * distance };
  const room = piece.room && ctx.roomRects.get(piece.room);
  if (room) {
    if (room.poly) chargeSteps(8 * room.poly.length);
    if (!rectInRoomBox(moved, room)) return;
  }
  if (clear(moved, piece)) return moved;
}

/** Check the proposed move in the declaring piece's frame, including a possible grid snap. */
function moveBackHint(
  ctx: LintContext,
  f: RFurniture,
  piece: RFurniture,
  by: number,
  world: DeclaredWorld,
  clear: ReturnType<typeof offsetSearch>["clear"],
): string | undefined {
  const { u } = frontOf(rectOf(f), f.rotate ?? 0);
  const distance = gridMove(by, ctx.ir.grid);
  if (canMove(ctx, piece, { x: -u.x, y: -u.y } as Axis, distance, world, clear))
    return `Move "${piece.id}" back ${pasted(distance)} mm toward the back of "${f.id}".`;
}

/** Pays from the step meter the caller runs under. */
const METERED: StoreyAllowance = {
  refused: new Set(),
  take(steps) {
    chargeSteps(steps);
    return true;
  },
};

/** Has every zone and corner `g` declares its depth in `world`, and the floor behind its stools? */
const zonesFree = (g: RFurniture, world: DeclaredWorld): boolean =>
  CLEAR_ZONES.every((zone) => {
    const depth = g._clear?.[zone];
    return depth === undefined || measureClear(g, zone, depth, world, METERED, METERED)!.measured >= depth;
  }) &&
  clearCorners(g).every((c) => measureCorner(c, g, world, METERED)!.short === 0) &&
  (g._seating?.behind === undefined || measureBehind(g, world, METERED)!.measured > g._seating.behind - VERTEX_EPS);

/** Does a `keep` measure `piece`? Its target is a name in the instance whose body wrote it. */
function isKept(ctx: LintContext, piece: RFurniture): boolean {
  return (keepStateOfIr.get(ctx.ir)?.results ?? []).some((k) => {
    const refs = refsOf(k.node);
    chargeSteps(1 + refs.length);
    const own = k.instance !== undefined ? `${k.instance}.` : "";
    return refs.some((r) => r.t === "el" && own + r.id === piece.id);
  });
}

/** Does an edit of the statement of `group`, a piece or an island with its stools, move that and nothing else? Not
 *  where a `facing` would have to turn or a `keep` measures it, nor where the statement draws another piece too. */
export function movesAlone(ctx: LintContext, group: readonly RFurniture[]): boolean {
  const piece = group[0]!._seat?.of ?? group[0]!;
  chargeSteps(3 * ctx.furniture.length);
  const statement = doorStatement(piece);
  return !(
    piece._facing !== undefined ||
    ctx.building.sharedDoors?.has(statement ?? "") ||
    ctx.furniture.some(
      (g) =>
        g._facing === piece.id || (!group.includes(g) && statement !== undefined && doorStatement(g) === statement),
    ) ||
    isKept(ctx, piece)
  );
}

/** `piece` moved by `by`, for a check of where it would stand. */
export function shifted(piece: RFurniture, by: Point): RFurniture {
  const to = ({ x, y }: Point): Point => ({ x: x + by.x, y: y + by.y });
  if (piece.poly) chargeSteps(piece.poly.length);
  return { ...piece, at: to(piece.at), ...(piece.poly ? { poly: piece.poly.map(to) } : {}) };
}

/** Does `group`, moved to `there`, stand in no zone someone keeps clear, and have its own free? */
function keepsZones(
  ctx: LintContext,
  group: readonly RFurniture[],
  there: readonly RFurniture[],
  world: DeclaredWorld,
): boolean {
  chargeSteps(ctx.furniture.length);
  const declares = (g: RFurniture): boolean => g._clear !== undefined || g._seating?.behind !== undefined;
  const alone = { tops: world.tops, furniture: solidFurniture(there), segments: [], swings: [], columns: [] };
  return (
    ctx.furniture.every((g) => !declares(g) || group.includes(g) || zonesFree(g, alone)) &&
    (!there.some(declares) ||
      there.every((g) => zonesFree(g, { ...world, furniture: world.furniture.filter((o) => !group.includes(o)) })))
  );
}

/** With `group` moved to `there`, do the seat rules find nothing they do not find now? */
function keepsSeats(ctx: LintContext, group: readonly RFurniture[], there: readonly RFurniture[]): boolean {
  const reads = (f: RFurniture, ...sets: ReadonlySet<string>[]): boolean =>
    sets.some((set) => set.has(canonicalFixture(f.category) ?? ""));
  if (!group.some((f) => reads(f, SEATS, TABLES, SEPARATE_SEATS, SEAT_HOSTS, LOUNGE_SEATS))) return true;
  const { furniture, rooms, wallSegs } = ctx;
  chargeSteps(furniture.length);
  const seats = furniture.filter((f) => reads(f, SEATS, SEPARATE_SEATS, LOUNGE_SEATS)).length;
  if (seats === 0) return true;
  const corners = furniture.reduce((n, f) => n + (f.poly?.length ?? 4), 0);
  const edges = rooms.reduce((n, r) => n + (r.poly?.length ?? 4), 0);
  // Both readings: each seat beside each piece and wall, and the room of each.
  chargeSteps(2 * (seats * (corners + wallSegs.length) + pairReads(corners * edges)) + ctx.ir.elements.length);
  const found = (pieces: RFurniture[]): string[] => {
    const at = { ...ctx, furniture: pieces, skip: () => {}, work: newLintWork() };
    at.building = { ...ctx.building, planSteps: undefined };
    return [seatFacingAway, seatFacingWall, seatDrawnTwice].flatMap((rule) =>
      rule.check(at).map((d) => `${d.code} ${d.file ?? ""} ${d.span?.start} ${d.message}`),
    );
  };
  const after = found(furniture.map((f) => there[group.indexOf(f)] ?? f));
  if (after.length === 0) return true;
  const now = new Set(found(furniture));
  return after.every((d) => now.has(d));
}

/** With `group` moved to `there`, does each piece that had its back to a wall still have it? */
function keepsBacks(ctx: LintContext, group: readonly RFurniture[], there: readonly RFurniture[]): boolean {
  const corners = ctx.rooms.reduce((n, r) => n + (r.poly?.length ?? 0), 0);
  return group.every((f, i) => {
    if ((f.poly && !f._back) || !(requiresWall(f.category) || orientationMatters(f.category))) return true;
    chargeSteps(backsOf(f).length * (4 * pairReads(4 * ctx.wallSegs.length + corners) + ctx.wallSegs.length));
    const found = (piece: RFurniture): string[] => {
      const at = { ...ctx, furniture: [piece], skip: () => {}, work: newLintWork() };
      at.building = { ...ctx.building, planSteps: undefined };
      return [fixtureFloating, fixtureBackToRoom].flatMap((rule) => rule.check(at).map((d) => d.code!));
    };
    const after = found(there[i]!);
    if (after.length === 0) return true;
    const now = found(f);
    return after.every((code) => now.includes(code));
  });
}

/** The landings of a storey's hobs, indexed once for all the moves tried there. */
const LANDINGS = new WeakMap<LintContext, ReturnType<typeof keepsLandings>>();

/** With `group` moved to `there`, which {@link placementClear} finds free, do the rules it does not read find nothing
 *  new either: the zones, the seats, a fixture's wall, the floor inside an exit and the worktop beside a hob? */
export function bringsNone(
  ctx: LintContext,
  group: readonly RFurniture[],
  there: readonly RFurniture[],
  world: DeclaredWorld,
): boolean {
  const lands = LANDINGS.get(ctx) ?? keepsLandings(ctx);
  LANDINGS.set(ctx, lands);
  return (
    keepsZones(ctx, group, there, world) &&
    keepsSeats(ctx, group, there) &&
    keepsBacks(ctx, group, there) &&
    keepsExits(ctx, group, there) &&
    group.every((f, i) => lands(f, there[i]!)) &&
    // An outline that went unread beside a hob is not known to leave it its worktop.
    !outlinesUnread(ctx)
  );
}

/** Can `piece` be moved so, by an edit of its own statement that changes nothing else? Not into a wall, a piece,
 *  out of the room that holds it or into a zone someone keeps clear, its own included; not where a seat would
 *  turn its back; and only where {@link movesAlone}. */
function canMove(
  ctx: LintContext,
  piece: RFurniture,
  u: Axis,
  distance: number,
  world: DeclaredWorld,
  clear: ReturnType<typeof offsetSearch>["clear"],
): boolean {
  chargeSteps(ctx.rooms.length);
  if (!movesAlone(ctx, [piece])) return false;
  const moved = movedTo(ctx, piece, u, distance, clear);
  if (!moved) return false;
  // The whole footprint, not its centre: on an open side there is no wall to stop it.
  let held = ctx.rooms.length === 0;
  for (const { id } of ctx.rooms) {
    const box = ctx.roomRects.get(id);
    if (!box) continue;
    chargeSteps(2 * (box.poly?.length ?? 4));
    const inside = rectInRoomBox(rectOf(piece), box, VERTEX_EPS);
    if (inside !== rectInRoomBox(moved, box, VERTEX_EPS)) return false;
    held ||= inside;
  }
  if (!held) return false;
  const there = [shifted(piece, { x: u.x * distance, y: u.y * distance })];
  return bringsNone(ctx, [piece], there, world);
}

/** A move along `u` on the page, as a hint says it. */
const moveWords = (u: Axis): string =>
  u.x !== 0 ? (u.x > 0 ? "right" : "left") : u.y > 0 ? "down the page" : "up the page";

/** The same for an edit of `piece`: a placed component is written in a frame of its own, which `place` may turn or mirror. */
function editWords(ctx: LintContext, piece: RFurniture, u: Axis): string | undefined {
  const g = ctx.frameOf(piece);
  if (!g) return;
  const own = applyVec(inverse(g), u) as Axis;
  return !g.f && g.k === 0
    ? moveWords(u)
    : `${moveWords(own).replace(" the page", "")} in component "${piece._component}"`;
}

/** Where each zone is, in a warning. */
const ZONE_PHRASE = { front: "in front", sides: "at each side", left: "on its left", right: "on its right" } as const;

/**
 * A declared `clear front|sides|left|right <mm>` or `clear corners` (ADR 0029 §4) that measures short: a
 * solid piece, a wall body, a door swing or a column stands inside the zone the author asked to keep
 * free. Fires only on a piece that declares a zone, so no plan without one can see it.
 */
export const furnClearDeclared: LintRule = {
  name: "furn-clear-declared",
  family: "furniture",
  layer: "validity",
  category: "correctness",
  stage: "fixtures",
  codes: ["W_FURN_CLEAR_FRONT", "W_FURN_CLEAR_SIDES"],
  check(ctx: LintContext): Diagnostic[] {
    const { furniture, ir, doors, columns, at } = ctx;
    if (!furniture.some((f) => f._clear || f._seating?.behind !== undefined)) return [];
    const world = clearWorldOf(furniture, ir.walls, doors, columns);
    if (world.columns.length < columns.length) ctx.skip("unsized-column");
    const out: Diagnostic[] = [];
    const allowance = storeyAllowance(ctx.building.planSteps);
    // What a zone is measured against besides the columns, which `allowance` pays for.
    const pairs = pairAllowance(ctx.building.planSteps);
    let search: ReturnType<typeof offsetSearch> | undefined;
    let spent = 0;
    let stopped = false;
    zones: for (const f of furniture) {
      const c = f._clear;
      if (!c) continue;
      /** What the front and the sides warn of: the corner between them does not name it again. */
      const named = new Set<object>();
      for (const zone of CLEAR_ZONES) {
        const declared = c[zone];
        if (declared === undefined) continue;
        const m = measureClear(f, zone, declared, world, allowance, pairs);
        if (!m) break zones;
        if (m.measured >= declared || m.by === null) continue;
        if (m.by.kind !== "own") named.add(obstacleOf(m.by));
        const which = m.front === undefined ? undefined : frontPhrase(f, m.front);
        if (m.by.kind === "own") {
          const { required, available, short } = deficitMm(declared, m.measured);
          const found: Diagnostic = {
            severity: "warning",
            code: "W_FURN_CLEAR_FRONT",
            ...at(f),
            message: `The ${pieceName(f)}${inRoomPhrase(f, ctx)} needs ${required} mm clear in front, but its own opposite arm leaves ${available} mm (${short} mm short).`,
            hints: [
              `Move the points of its \`back\` so that the two arms stand ${pasted(gridMove(Number(short), ir.grid))} mm further apart, or lower \`clear front\` on "${f.id}" if less will do.`,
              `The depth is measured from ${which}.`,
            ],
          };
          out.push(citeValues(found, { subject: f, measured: available, limit: required, residual: short, other: f }));
          continue;
        }
        const o = obstaclePhrase(m.by, ctx);
        const past = m.pastWithin;
        let why = "";
        const hints: string[] = [];
        if (past && m.by.kind === "furniture") {
          const { piece } = m.by;
          const literal = past.source?.t === "num" ? (numberSpelling(past.source) ?? pasted(past.within)) : undefined;
          const limit = literal ? `\`within ${literal}\`` : "the `within` limit";
          why = ` \`${piece.category}\` is allowed there, but this one reaches past ${limit}.`;
          if (!stopped) {
            const move = drawStorey(ctx.building.planSteps, spent, () => {
              search ??= offsetSearch(ctx);
              return moveBackHint(ctx, f, piece, past.move(chargeSteps), world, search.clear);
            });
            spent += move.spent;
            if (move.stop) {
              stopped = true;
              ctx.skip("hint-budget");
            } else if (move.value) hints.push(move.value);
          }
          const entry = `allow ${past.kind}`;
          const reach = pasted(past.reach);
          hints.push(
            literal
              ? `On "${f.id}", change \`${entry} within ${literal}\` to \`${entry} within ${reach}\`.`
              : `On "${f.id}", raise the \`within\` value for \`${entry}\` to ${reach} mm.`,
          );
        }
        // The piece's own left is not the page's once it is turned or mirrored.
        const edge = zone === "left" || zone === "right" ? ownSideEdge(f, zone) : zone;
        const { required, available, short } = deficitMm(declared, m.measured);
        const distance = pasted(gridMove(Number(short), ir.grid));
        const found: Diagnostic = {
          severity: "warning",
          ...(zone === "front" ? { code: "W_FURN_CLEAR_FRONT" } : { code: "W_FURN_CLEAR_SIDES" }),
          ...at(f),
          message: `The ${pieceName(f)}${inRoomPhrase(f, ctx)} needs ${required} mm clear ${ZONE_PHRASE[zone]}, but ${o.prose} leaves ${available} mm (${short} mm short).${why}`,
          hints: [
            ...hints,
            // Whether a column can move is not in the plan, so only the piece is offered.
            `Move ${m.by.kind === "column" ? `"${f.id}" ${distance} mm further from ${o.hint}` : `${o.hint} or "${f.id}" ${distance} mm apart`}, or lower \`clear ${zone}\` on "${f.id}" if less will do.`,
            ...(edge === zone ? [] : [`The ${zone} of "${f.id}" is its ${edge} edge on the page.`]),
            ...(which === undefined ? [] : [`The depth is measured from ${which}.`]),
          ],
        };
        const other = obstacleCited(ir.walls, m.by);
        const side = zone === "front" ? undefined : m.edge === ownSideEdge(f, "left") ? "left" : "right";
        out.push(citeValues(found, { subject: f, measured: available, limit: required, residual: short, side, other }));
      }
      let worst: (CornerMeasure & { corner: ClearCorner }) | undefined;
      for (const corner of clearCorners(f)) {
        const m = measureCorner(corner, f, world, pairs, named);
        if (!m) break zones;
        if (m.short > (worst?.short ?? 0)) worst = { ...m, corner };
      }
      if (worst?.by && worst.way) {
        const { by, way, corner } = worst;
        const o = obstaclePhrase(by, ctx);
        // Whole millimetres, up: what is moved by this has left the corner.
        const short = Math.max(1, Math.ceil(worst.short - VERTEX_EPS));
        const distance = pasted(gridMove(short, ir.grid));
        const overlap = `${short}`;
        const [side, ahead] = [pasted(corner.beside.depth), pasted(corner.ahead.depth)];
        // Only one direction is enough. A move is offered once it is known to fit; whether a wall, a door or a
        // column can move is not in the plan, so for those only the piece is.
        const move = (piece: RFurniture, back: boolean): string | undefined => {
          if (stopped) return;
          const u = back ? ({ x: -way.x, y: -way.y } as Axis) : way;
          const words = editWords(ctx, piece, u);
          if (words === undefined) return;
          const fit = drawStorey(ctx.building.planSteps, spent, () => {
            search ??= offsetSearch(ctx);
            return canMove(ctx, piece, u, gridMove(short, ir.grid), world, search.clear);
          });
          spent += fit.spent;
          if (fit.stop) {
            stopped = true;
            ctx.skip("hint-budget");
          } else if (fit.value)
            return `Move "${piece.id}" ${distance} mm ${words}${back ? `, away from ${o.hint}` : ""}`;
        };
        const hint =
          (by.kind === "furniture" ? move(by.piece, false) : undefined) ??
          move(f, true) ??
          `Free that corner of ${o.hint}, whose shortest way out is ${distance} mm ${moveWords(way)}`;
        const found: Diagnostic = {
          severity: "warning",
          code: "W_FURN_CLEAR_SIDES",
          ...at(f),
          message: `The ${pieceName(f)}${inRoomPhrase(f, ctx)} needs the ${side} by ${ahead} mm corner between its front and its ${corner.side} clear, but ${o.prose} is ${overlap} mm inside it.`,
          hints: [`${hint}, or drop \`clear corners\` on "${f.id}" if that corner may be used.`],
        };
        out.push(citeValues(found, { subject: f, overlap, side: corner.side, other: obstacleCited(ir.walls, by) }));
      }
    }
    for (const f of furniture) {
      const declared = f._seating?.behind;
      if (declared === undefined) continue;
      const m = pairs.stop ? null : measureBehind(f, world, pairs);
      if (!m) break;
      if (m.by === null || m.measured > declared - VERTEX_EPS) continue;
      const { by } = m;
      const o = obstaclePhrase(by, ctx);
      const who =
        by.kind === "wall"
          ? "The wall"
          : by.kind === "furniture"
            ? `The ${pieceName(by.piece)}`
            : by.kind === "swing"
              ? "A door's swing"
              : "A column";
      // To the nearest millimetre, but never the depth asked for.
      const left = Math.min(Math.round(m.measured), Math.ceil(declared - VERTEX_EPS) - 1);
      const short = pasted(Math.max(1, Math.ceil(declared - m.measured - VERTEX_EPS)));
      const [measured, limit] = [pasted(left), pasted(declared)];
      const found: Diagnostic = {
        severity: "warning",
        code: "W_FURN_CLEAR_FRONT",
        ...at({ ...f, span: f._seating!.span }),
        message: `${who} leaves ${measured} mm behind the stools. You asked for ${limit} mm at ${seatedName(f)}.`,
        hints: [
          `Move ${by.kind === "column" ? `"${f.id}" further from ${o.hint}` : `${o.hint} or "${f.id}" further apart`}${m.measured > 0 ? `, ${short} mm straight out from that side` : ""}, or lower \`clear behind\` if less will do.`,
        ],
      };
      out.push(citeValues(found, { subject: f, measured, limit, other: obstacleCited(ir.walls, by) }));
    }
    for (const stop of allowance.refused) ctx.skip(stop === "budget" ? "front-budget" : stop);
    filePairSkips(ctx.skip, pairs);
    return out;
  },
};

/**
 * Stools closer together than a person needs: an island's `seating` gives each stool an equal stretch of
 * its side, and under `seatPlaceWidthMm` (600 mm) of it people sit elbow to elbow. Read before rounding, and a figure
 * that rounds up to the one asked for is printed below it. Under 400 mm the stools overlap and the plan does not compile.
 */
export const seatSpacing: LintRule = {
  name: "seat-spacing",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_SEAT_SPACING"],
  check(ctx: LintContext): Diagnostic[] {
    const need = ctx.rules.seatPlaceWidthMm;
    if (need === null) return [];
    const out: Diagnostic[] = [];
    for (const f of ctx.furniture) {
      const s = f._seating;
      if (!s) continue;
      const { length } = seatingOf(f)!;
      const each = length / s.stools;
      if (each >= need - VERTEX_EPS) continue;
      const fits = Math.floor((length + VERTEX_EPS) / need);
      const per = Math.min(Math.round(each), Math.ceil(need) - 1);
      const one = s.stools === 1;
      const [measured, limit] = [pasted(per), pasted(need)];
      const found = cite(ctx.rules, "seatPlaceWidthMm", {
        severity: "warning",
        code: "W_SEAT_SPACING",
        ...ctx.at({ ...f, span: s.stoolsSpan }),
        message: `${s.stools} ${one ? "stool" : "stools"} on this ${pasted(Math.min(Math.round(length), Math.ceil(need * s.stools) - 1))} mm edge of ${seatedName(f)} ${one ? "leaves" : "leave"} ${measured} mm per person. Allowing ${limit} mm${one ? "" : " each"} would take ${pasted(need * s.stools)} mm.`,
        hints: [fits > 0 ? `Try \`stools ${fits}\`, or choose a longer edge.` : "Choose a longer edge."],
      });
      out.push(citeValues(found, { subject: f, measured, limit }));
    }
    return out;
  },
};

/** The seats PS2.11 judges: chairs that are sat at a table, by family (aliases included).
 *  `W_TABLE_NO_SEAT` reads them too (`src/lint/rules/room-contents.ts`). */
export const SEATS: ReadonlySet<string> = new Set(["chair", "office_chair", "outdoor_chair"]);
/** What a seat is sat at: tables and desks, by family. */
const TABLES: ReadonlySet<string> = new Set([
  "table",
  "dining_table",
  "meeting_table",
  "outdoor_table",
  "desk",
  "reception_desk",
  // The visual-assets tranche (V8): a desk pod is desks, and a picnic table is sat at.
  "workstation",
  "picnic_table",
]);

/** The two seat rules share a storey's completed lookups. New lint contexts, including
 *  those for a proposed edit, read their own geometry and pay their own steps. */
const seatRoomCache = new WeakMap<LintContext, Map<RFurniture, string | null>>();

/** Read a footprint once per piece. A failed charge must never look like "in no room".
 *  A rectangle test visits each edge for four corners and four possible crossings. */
function seatRooms(ctx: LintContext, pairs: StoreyAllowance) {
  const rooms = seatRoomCache.get(ctx) ?? new Map<RFurniture, string | null>();
  seatRoomCache.set(ctx, rooms);
  return (f: RFurniture): string | null | undefined => {
    if (rooms.has(f)) return rooms.get(f);
    const fr = rectOf(f);
    for (const r of ctx.rooms) {
      if (!pairs.take(pairReads(8 * (r.poly?.length ?? 4)))) return undefined;
      const box = ctx.roomRects.get(r.id);
      const on =
        box !== undefined &&
        (f.poly ? outlineInRoomBox(f.poly, box, (reads) => pairs.take(pairReads(reads))) : rectInRoomBox(fr, box));
      if (on === undefined) return undefined;
      if (on) {
        rooms.set(f, r.id);
        return r.id;
      }
    }
    rooms.set(f, null);
    return null;
  };
}

/** The island whose placed stool the written seat `s` shares floor with, if any. */
function onPlacedStool(s: RFurniture, placed: readonly RFurniture[], pairs: StoreyAllowance): RFurniture | undefined {
  if (placed.length === 0 || !pairs.take(pairReads(placed.length))) return;
  const box = rectOf(s);
  for (const p of placed) {
    const other = rectOf(p);
    if (!boxesOverlap(box, other)) continue;
    const [a, b] = [s.poly ?? rectRing(box), p.poly ?? rectRing(other)];
    if (!pairs.take(a.length + b.length + polygonsOverlapCost(a, b, VERTEX_EPS))) return;
    if (polygonsOverlap(a, b, VERTEX_EPS)) return p._seat!.of;
  }
}

/** The room name in a warning can require a declared-id scan and a point test in every room. */
function seatWarning(ctx: LintContext, pairs: StoreyAllowance): boolean {
  if (!pairs.take(PAIR_WARNING_STEPS + pairReads(ctx.rooms.length))) return false;
  return pairs.take(pairReads(ctx.rooms.reduce((n, r) => n + 1 + (r.poly?.length ?? 4), 0)));
}

/** How far the seat must grow on all sides to touch the table, including a single point.
 *  A segment and a rectangle separate on a page axis or the segment normal. On that normal
 *  the growing corner nearest the line closes the gap. A seat entirely inside has no gap. */
function outlineGap(r: BBox, poly: Point[], boxGap: number): number {
  const cx = r.x + r.w / 2;
  const cy = r.y + r.h / 2;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const x = Math.max(Math.min(p.x, q.x) - (r.x + r.w), r.x - Math.max(p.x, q.x));
    const y = Math.max(Math.min(p.y, q.y) - (r.y + r.h), r.y - Math.max(p.y, q.y));
    const normal = Math.abs(dx * (cy - p.y) - dy * (cx - p.x));
    const radius = (Math.abs(dx) * r.h + Math.abs(dy) * r.w) / 2;
    const gap = Math.max(0, x, y, (normal - radius) / (Math.abs(dx) + Math.abs(dy)));
    if (gap <= boxGap) return boxGap;
    best = Math.min(best, gap);
  }
  return boxGap === 0 && pointInPolygon(cx, cy, poly, 0) ? 0 : best;
}

/** The ray has no width. Test entry through an edge or a vertex, including at the far end.
 *  Orient the transverse coordinate by the winding so an entering edge goes from + to −.
 *  At a convex vertex the forward direction must be inside both edges, at a reflex one either. */
function facesOutline(rect: BBox, turn: number, reach: number, poly: Point[]): boolean {
  const { o, u } = frontOf(rect, turn);
  const winding = Math.sign(polygonSignedArea2(poly));
  const along = (p: Point) => u.x * (p.x - o.x) + u.y * (p.y - o.y);
  const side = (p: Point) => winding * (u.x * (p.y - o.y) - u.y * (p.x - o.x));
  let inside = false;
  let onEdge = false;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i]!;
    const q = poly[(i + 1) % poly.length]!;
    const a = side(p);
    const b = side(q);
    if (a === 0) {
      const d = along(p);
      if (d === 0 || (b === 0 && d * along(q) < 0)) onEdge = true;
      if (d >= 0 && d <= reach) {
        const prev = poly[(i + poly.length - 1) % poly.length]!;
        const incoming = side(prev) > 0;
        const outgoing = b < 0;
        if (winding * cross3(prev, p, q) < 0 ? incoming || outgoing : incoming && outgoing) return true;
      }
    }
    // Half-open crossings also tell whether the ray starts inside.
    if (a > 0 !== b > 0) {
      // Interpolate the difference so a constant distance stays exact at the reach.
      const start = along(p);
      const d = start + (along(q) - start) * (a / (a - b));
      if (d > 0) inside = !inside;
      if (d === 0) onEdge = true;
      if (a > 0 && b < 0 && d >= 0 && d <= reach) return true;
    }
  }
  return inside && !onEdge;
}

/** The larger of the two axis gaps between two rectangles (0 when they overlap on both). */
function gapMm(a: Pick<RFurniture, "at" | "size">, b: Pick<RFurniture, "at" | "size">): number {
  const dx = Math.max(b.at.x - (a.at.x + a.size.w), a.at.x - (b.at.x + b.size.w), 0);
  const dy = Math.max(b.at.y - (a.at.y + a.size.h), a.at.y - (b.at.y + b.size.h), 0);
  return Math.max(dx, dy);
}

/**
 * A chair at a table or desk whose front faces away from it (plan-soundness PS2.11, ADR 0029
 * §6). A seat is at a table when the two footprints are within `seatTableReachMm` of each
 * other on both axes; it warns when its front ray (the ray `facing` reads) enters no such table
 * within that reach. Seat and table must lie in the same room (or both in none). A seat that
 * declares `facing` states its own turn and is never judged.
 * Hint only: the author picks the table, so there is no machine-applicable fix.
 */
export const seatFacingAway: LintRule = {
  name: "seat-facing-away",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_SEAT_FACING_AWAY"],
  check(ctx: LintContext): Diagnostic[] {
    const { furniture, rules, at, frameOf } = ctx;
    const reach = rules.seatTableReachMm;
    if (reach === null) return [];
    const tables = furniture.filter((f) => TABLES.has(canonicalFixture(f.category) ?? ""));
    if (tables.length === 0) return [];
    // A seat is at a table only in the same room, so a table behind a partition is never the one
    // a chair is sat at.
    const pairs = pairAllowance(ctx.building.planSteps);
    const roomOf = seatRooms(ctx, pairs);
    const out: Diagnostic[] = [];
    seats: for (const s of furniture) {
      if (s.poly || s._facing !== undefined || !SEATS.has(canonicalFixture(s.category) ?? "")) continue;
      const home = roomOf(s);
      if (home === undefined || !pairs.take(pairReads(tables.length))) break;
      const rect = rectOf(s);
      let nearest: RFurniture | undefined;
      let best = Infinity;
      for (const t of tables) {
        let gap = gapMm(s, t);
        if (gap > reach) continue;
        if (t.poly) {
          // Keep the existing reservation for both outline reads, before either scan.
          if (!pairs.take(2 * clipSteps(t.poly))) break seats;
          gap = outlineGap(rect, t.poly, gap);
          if (gap > reach) continue;
        }
        const room = roomOf(t);
        if (room === undefined) break seats;
        if (room !== home) continue;
        if (!pairs.take(1)) break seats;
        const faces = t.poly
          ? facesOutline(rect, s.rotate ?? 0, reach, t.poly)
          : (frontRayHit(rect, s.rotate ?? 0, rectOf(t)) ?? Infinity) <= reach;
        if (faces) continue seats;
        if (gap < best) {
          nearest = t;
          best = gap;
        }
      }
      if (!nearest) continue;
      if (!seatWarning(ctx, pairs)) break;
      let aim: Turn | null;
      if (nearest.poly) {
        // The turn `facing` itself would derive, read off the outline and never its box (HUNT-59,
        // item 2): the one turn whose front ray enters the table within reach is the nearest of all.
        // Four passes of the ring, which is what the one clip reserved here costs.
        if (!pairs.take(clipSteps(nearest.poly))) break;
        const poly = nearest.poly;
        const toward = TURNS.filter((t) => facesOutline(rect, t, reach, poly));
        aim = toward.length === 1 ? toward[0]! : null;
        if (toward.length > 1) {
          // Several arms within reach: `facing` takes the nearest, unless two are equally near.
          if (!pairs.take(outlineRaySteps(poly.length))) break;
          const res = facingTurn(rect, poly);
          aim = res.kind === "turn" ? res.turn : null;
        }
      } else {
        const res = facingTurn(rect, rectOf(nearest));
        aim = res.kind === "turn" ? res.turn : null;
      }
      const sameGroup = s._instance === nearest._instance;
      const localId =
        s._instance !== undefined && nearest.id.startsWith(`${s._instance}.`)
          ? nearest.id.slice(s._instance.length + 1)
          : nearest.id;
      const g = frameOf(s);
      const turn = aim !== null && g !== null ? actOnQuarterTurn(inverse(g), aim) : null;
      // A table with an auto id is named first: `facing` on an auto id would break the moment an
      // earlier piece is named, and naming one renumbers every later auto id (ADR 0029 §6).
      const facingClause =
        nearest._idAuthored === true
          ? `add \`facing ${localId}\``
          : `name the ${pieceName(nearest)} (\`id=\`) and add \`facing <its id>\``;
      const hint =
        sameGroup && aim !== null
          ? `On "${s.id}", ${facingClause} (it turns to \`rotate ${turn ?? aim}\`).`
          : turn !== null
            ? `Turn "${s.id}" to face "${nearest.id}" (\`rotate ${turn}\`).`
            : `Move "${s.id}" so its front lines up with "${nearest.id}", then ${facingClause}.`;
      out.push({
        severity: "warning",
        code: "W_SEAT_FACING_AWAY",
        ...at(s),
        message: `${an(pieceName(s), "A")}${inRoomPhrase(s, ctx)} faces away from the ${pieceName(nearest)} beside it.`,
        hints: [hint],
      });
    }
    filePairSkips(ctx.skip, pairs);
    return out;
  },
};

/** Read the same catalogue as the drawer before looking for nearby seats. */
const SEAT_HOSTS: ReadonlySet<string> = new Set(seatDrawingFamilies());

/** A piece that draws the same place without its own seats, named in `W_SEAT_DRAWN_TWICE`'s hint. */
const SEATLESS: Readonly<Record<string, string>> = {
  dining_table: "table",
  meeting_table: "table",
  workstation: "desk",
  // Not `counter`, which needs a wall behind it and the clear floor where the stools stand, nor `island`,
  // which draws a hob when it is long (`islandFitting`).
  bar_counter: "table",
};

/** Do two boxes share floor (a positive overlap on both axes, past float noise)? */
const boxesOverlap = (a: BBox, b: BBox): boolean =>
  overlap1d(a.x, a.x + a.w, b.x, b.x + b.w) > FLOAT_EPS_MM && overlap1d(a.y, a.y + a.h, b.y, b.y + b.h) > FLOAT_EPS_MM;

/**
 * `W_SEAT_DRAWN_TWICE` (showcase card SR7.8): a chair, office chair, outdoor chair or stool stands
 * on a seat that another piece's symbol already draws as part of itself, or within
 * `seatTableReachMm` behind it, where a second seat pulled up to the same place stands
 * (`seatTableReachMm: null` turns the rule off, as it does `W_SEAT_FACING_AWAY`). Which pieces
 * draw seats, and where, is read off the seat layout each family's drawer places its seats by
 * (`familySeats`, through `drawnSeatLanes`; the lint never runs a drawer): a `dining_table`'s and
 * a `meeting_table`'s chairs, a `workstation`'s desk chairs, a `reception_desk`'s staff chair and a
 * `bar_counter`'s stools. Seat and piece must lie in the same room (or both in none). A seat at a
 * side the symbol draws none on (a desk pod's end, a bar's back) is never reported. Flagged
 * `readsFurniture`: a quoted `W_ROOM_MISSING_DEFINING` hint that pastes a `dining_table` beside
 * chairs already standing would raise it (`test/fixtures/hint-paste-gained-codes.json`).
 *
 * The fix deletes the seat's statement, offered only when that statement places this one piece
 * (not a loop, not a `place`d component) and nothing can name the seat: its id is not authored
 * (an authored id is a name `facing`, a `keep` or a hint may use) and no piece faces it or
 * a later auto-numbered piece in the same group. A possible collision with an id checked
 * later also withholds the edit. It is `maybe-incorrect`: drawing the place with a piece that
 * draws no seat (a `table`) and keeping the chairs is as good an answer.
 */
export const seatDrawnTwice: LintRule = {
  name: "seat-drawn-twice",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_SEAT_DRAWN_TWICE"],
  readsFurniture: true,
  check(ctx: LintContext): Diagnostic[] {
    const { rules, at } = ctx;
    const reach = rules.seatTableReachMm;
    if (reach === null) return [];
    const furniture = ctx.furniture.filter((f) => !f._seat);
    // The stools an island places: a seat is on one when the two share floor, whichever room either is in.
    const placed = ctx.furniture.slice(furniture.length);
    const seats = furniture.filter((f) => SEPARATE_SEATS.has(canonicalFixture(f.category) ?? ""));
    if (seats.length === 0) return [];
    const pairs = pairAllowance(ctx.building.planSteps);
    const roomOf = seatRooms(ctx, pairs);
    // Only a piece within reach of some seat is drawn to read its seats; its room is read once.
    const hosts: { piece: RFurniture; lanes: BBox[]; room: string | null }[] = [];
    let laneReads = 0;
    for (const f of furniture) {
      if (!SEAT_HOSTS.has(canonicalFixture(f.category) ?? "")) continue;
      // A near seat usually ends this scan at once. Only pay for the seats reached.
      const near = seats.some((s) => !pairs.take(1) || gapMm(s, f) <= reach);
      if (pairs.stop) break;
      if (!near) continue;
      const lanes = drawnSeatLanes(f, reach);
      if (!lanes.length) continue;
      const room = roomOf(f);
      if (room === undefined) break;
      hosts.push({ piece: f, lanes, room });
      laneReads += 1 + lanes.length;
    }
    const any = hosts.length > 0 || placed.length > 0;
    if (pairs.stop || (any && !pairs.take(pairReads(2 * furniture.length)))) {
      filePairSkips(ctx.skip, pairs);
      return [];
    }
    if (!any) return [];
    // assignIds numbers all furniture together in expansion order, independently inside each
    // place. Deleting an earlier piece shifts even a different category's automatic id.
    const faced = new Set<string>();
    const spanKey = (f: RFurniture): string => `${f._file ?? ""}:${f.span?.start}:${f.span?.end}`;
    const onlyAt = new Map<string, number>(); // -1 for a statement that places several pieces
    for (const [i, f] of furniture.entries()) {
      if (f._facing !== undefined) faced.add(f._facing);
      const key = spanKey(f);
      onlyAt.set(key, onlyAt.has(key) ? -1 : i);
    }
    // A caller can accept several deletions together. Bound each automatic number by
    // removing every eligible earlier seat, before testing which actually overlap.
    const ranges = new Map<string, { low: number; high: number; index: number }[]>();
    const names = furnitureNames.get(ctx.ir);
    let lastTarget = -1;
    let lastConflict = -1;
    let ordinal = 0;
    const checkName = (id: string): void => {
      // assignIds appends underscores to get past names already taken. A name
      // written *after* the shifted piece would instead raise E_DUP_ID.
      const suffix = /_([1-9]\d*)_*$/.exec(id);
      if (!suffix) return;
      const prior = ranges.get(id.slice(0, suffix.index));
      if (!prior) return;
      if (id.endsWith("_")) {
        // A trailing underscore is reachable only if the shorter name was taken.
        if (names && !names.taken.has(id.slice(0, -1))) return;
      }
      const number = Number(suffix[1]);
      // Both ends are nondecreasing. Only the last range starting at or below
      // this number can extend the prefix of seats whose fixes we must withhold.
      if (!pairs.take(pairReads(Math.ceil(Math.log2(prior.length + 1))))) return;
      let lo = 0;
      let hi = prior.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (prior[mid]!.low <= number) lo = mid + 1;
        else hi = mid;
      }
      const hit = prior[lo - 1];
      if (hit && number <= hit.high) lastConflict = Math.max(lastConflict, hit.index);
    };
    let removable = 0;
    for (const [i, f] of furniture.entries()) {
      if (f._instance !== undefined) continue;
      ordinal++;
      if (f._idAuthored) {
        checkName(f.id);
        if (pairs.stop) break;
        continue;
      }
      if (removable) {
        const prior = ranges.get(f.category) ?? [];
        prior.push({ low: ordinal - removable, high: ordinal - 1, index: i });
        ranges.set(f.category, prior);
      }
      if (faced.has(f.id)) lastTarget = i;
      else if (
        !prefixedElements.has(f) &&
        onlyAt.get(spanKey(f)) === i &&
        SEPARATE_SEATS.has(canonicalFixture(f.category) ?? "")
      )
        removable++;
    }
    // Earlier claims only force a suffix. Later explicit claims, including
    // `walls from rooms { open id=... }`, would instead fail compilation.
    if (ranges.size && names && !pairs.stop && pairs.take(pairReads(names.later.length))) {
      for (const id of names.later) {
        checkName(id);
        if (pairs.stop) break;
      }
    }
    if (pairs.stop) {
      filePairSkips(ctx.skip, pairs);
      return [];
    }
    const out: Diagnostic[] = [];
    for (const s of seats) {
      const rect = rectOf(s);
      const home = roomOf(s);
      if (home === undefined || !pairs.take(pairReads(laneReads))) break;
      let host = hosts.find(
        (h) => h.room === home && h.lanes.some((l) => boxesOverlap(l, rect) && (!s.poly || partIn(ctx, s, l))),
      )?.piece;
      const seated = host ? undefined : onPlacedStool(s, placed, pairs);
      if (pairs.stop) break;
      host ??= seated;
      if (host === undefined) continue;
      if (!seatWarning(ctx, pairs)) break;
      const family = canonicalFixture(host.category) ?? host.category;
      const where = at(s);
      const index = onlyAt.get(spanKey(s))!;
      const single = s._instance === undefined && index >= 0;
      const prefixes = prefixedElements.get(s);
      const referenced = faced.has(s.id) || (single && index < lastTarget);
      const conflict = single && index < lastConflict;
      const sole =
        where.span !== undefined && single && s._idAuthored !== true && !prefixes && !referenced && !conflict;
      const plain = SEATLESS[family];
      out.push({
        severity: "warning",
        code: "W_SEAT_DRAWN_TWICE",
        ...where,
        message: `${an(pieceName(s), "A")}${inRoomPhrase(s, ctx)} stands on a seat the ${pieceName(host)} already ${seated ? "has: its `seating` places a stool there" : "draws: its symbol draws its own seats"}, so the plan shows two.`,
        hints: [
          referenced
            ? faced.has(s.id)
              ? "Another piece faces this seat. Redirect its `facing` clause before deleting the seat."
              : "Deleting this seat renumbers a later piece. Give that piece an explicit id and update its `facing` references first."
            : conflict
              ? "Deleting seats here could duplicate an id. Give the later automatically numbered piece a unique id first."
              : `Delete "${s.id}"${prefixes ? ` and its expect prefix${prefixes.length > 1 ? "es" : ""}` : ""}: ${seated ? `the \`seating\` of "${host.id}" places its stools itself` : `${an(`\`${family}\``)} draws its seats inside its own footprint, which is the whole zone, seats included`}.`,
          ...(plain
            ? [
                `Or keep the separate seats and write the ${pieceName(host)} as ${an(`\`${plain}\``)}, which draws no seat of its own.`,
              ]
            : []),
        ],
        ...(sole
          ? {
              fixes: [
                {
                  title: `delete the ${s.category}: the ${host.category} draws this seat`,
                  applicability: "maybe-incorrect" as const,
                  fixId: "seat-drawn-twice",
                  edits: [{ span: where.span!, newText: "" }],
                },
              ],
            }
          : {}),
      });
    }
    filePairSkips(ctx.skip, pairs);
    return out;
  },
};

/** The lounge seats `W_SEAT_FACING_WALL` judges, by family (aliases included: `couch`,
 *  `corner_sofa`, `sofa_2`). A chair is not one: `W_SEAT_FACING_AWAY` judges it at its table. */
const LOUNGE_SEATS: ReadonlySet<string> = new Set(["sofa", "sofa_l", "loveseat", "armchair"]);

/** Float noise a front-to-face comparison absorbs: a millionth of a millimetre, never a gap of floor. */
const FLOAT_EPS_MM = 1e-6;

/** Is `category` a lounge seat `W_SEAT_FACING_WALL` judges ({@link LOUNGE_SEATS}, aliases included)? */
export const isLoungeSeat = (category: string): boolean => LOUNGE_SEATS.has(canonicalFixture(category) ?? "");

/** What {@link seatFronts} reads of a piece: `repair` asks it of a footprint it has moved. */
export type SeatPiece = Pick<RFurniture, "category" | "at" | "size" | "rotate" | "_mirror">;

/**
 * The spans of each straight wall LINE that are no wall to sit against, keyed by {@link lineKey},
 * as along-axis `[lo, hi]` coordinates: every door and cased opening on its host ({@link onRun}),
 * an `open between` opening included. Keyed by the host's centreline, not the host segment, so a
 * cut applies to every collinear segment on that line: a run drawn as one segment or as two meeting
 * under the opening is read alike. A window is not one: the wall stands below its sill.
 */
export type WallCuts = ReadonlyMap<string, readonly (readonly [number, number])[]>;

/** The key of an axis-aligned straight segment's centreline in {@link WallCuts}, or null for any other. */
function lineKey(s: Pick<WallSegment, "a" | "b" | "arc">): string | null {
  if (s.arc) return null;
  if (Math.abs(s.a.y - s.b.y) < FLOAT_EPS_MM) return `h${(s.a.y + s.b.y) / 2}`;
  if (Math.abs(s.a.x - s.b.x) < FLOAT_EPS_MM) return `v${(s.a.x + s.b.x) / 2}`;
  return null;
}

/** {@link WallCuts} of a storey's elements. */
export function wallCutsOf(elements: readonly { kind: string }[]): WallCuts {
  const cuts = new Map<string, [number, number][]>();
  elements.forEach((e, i) => {
    if (e.kind !== "door" && e.kind !== "opening") return;
    const r = onRun(e as Hosted, i);
    const key = r ? lineKey(r.seg) : null;
    if (!r || key === null) return;
    const { a, b } = r.seg;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= 0) return;
    // Along the segment's own axis: `lineKey` admits axis-aligned segments only.
    const horizontal = key.startsWith("h");
    const p0 = horizontal ? a.x : a.y;
    const dir = (horizontal ? b.x - a.x : b.y - a.y) / len;
    const ends = [p0 + r.lo * dir, p0 + r.hi * dir];
    const span: [number, number] = [minOf(ends), maxOf(ends)];
    const list = cuts.get(key);
    if (list) list.push(span);
    else cuts.set(key, [span]);
  });
  return cuts;
}

/** `[lo, hi]` with every cut taken out of it: the pieces left, in order. Each cut walked is charged. */
function minusCuts(
  lo: number,
  hi: number,
  cuts: readonly (readonly [number, number])[] | undefined,
  work?: LintWork,
): [number, number][] {
  let parts: [number, number][] = [[lo, hi]];
  if (work) work.seatWallTests += cuts?.length ?? 0;
  for (const [clo, chi] of cuts ?? []) {
    const next: [number, number][] = [];
    for (const [plo, phi] of parts) {
      if (chi <= plo || clo >= phi) {
        next.push([plo, phi]);
        continue;
      }
      if (clo > plo) next.push([plo, clo]);
      if (chi < phi) next.push([chi, phi]);
    }
    parts = next;
  }
  return parts;
}

/** One drawn seat front of a piece: a run on a fixed axis, and the side (`out`, +1 or −1 along
 *  that axis) a sitter's legs go. `axis: "h"` is a horizontal edge at `y = at`. */
interface SeatFront {
  axis: "h" | "v";
  at: number;
  lo: number;
  hi: number;
  out: 1 | -1;
}

/**
 * The drawn fronts of a lounge seat, in plan. Every seat is drawn back-on-top and quarter-turned
 * clockwise about its footprint centre (`furniture.render`); a `mirror` reflects it about its own
 * vertical centre line before the turn. A sofa, loveseat or armchair has one front, the edge
 * opposite its back. An L-sofa has two, the inner edges of the L, {@link sofaLRunDepth} in from
 * the back edge and from the return's back: its open quadrant is floor, so its box's edge is no
 * front (`drawSofaL`). Exact on resolved coordinates: a quarter-turn only swaps and negates.
 */
function seatFronts(f: SeatPiece): SeatFront[] {
  const k = ((f.rotate ?? 0) / 90) % 4;
  const cx = f.at.x + f.size.w / 2;
  const cy = f.at.y + f.size.h / 2;
  const pw = k % 2 === 1 ? f.size.h : f.size.w;
  const ph = k % 2 === 1 ? f.size.w : f.size.h;
  // The drawing frame, relative to the centre: the back edge at y = −ph/2, the front at +ph/2.
  const left = -pw / 2;
  const right = pw / 2;
  const top = -ph / 2;
  const bottom = ph / 2;
  // [x0, y0, x1, y1, nx, ny] in the drawing frame, centre-relative.
  let runs: Array<[number, number, number, number, number, number]>;
  if (canonicalFixture(f.category) === "sofa_l") {
    const d = sofaLRunDepth(pw, ph);
    runs = f._mirror
      ? [
          [left, top + d, right - d, top + d, 0, 1],
          [right - d, top + d, right - d, bottom, -1, 0],
        ]
      : [
          [left + d, top + d, right, top + d, 0, 1],
          [left + d, top + d, left + d, bottom, 1, 0],
        ];
  } else runs = [[left, bottom, right, bottom, 0, 1]];
  // A clockwise quarter-turn on the sheet (+y down): (x, y) → (−y, x).
  const turn = (x: number, y: number): [number, number] => {
    let p: [number, number] = [x, y];
    for (let i = 0; i < k; i++) p = [-p[1], p[0]];
    return p;
  };
  return runs.map(([ax, ay, bx, by, nx, ny]): SeatFront => {
    const [px, py] = turn(ax, ay);
    const [qx, qy] = turn(bx, by);
    const [ux, uy] = turn(nx, ny);
    return ux === 0
      ? { axis: "h", at: cy + py, lo: cx + Math.min(px, qx), hi: cx + Math.max(px, qx), out: uy > 0 ? 1 : -1 }
      : { axis: "v", at: cx + px, lo: cy + Math.min(py, qy), hi: cy + Math.max(py, qy), out: ux > 0 ? 1 : -1 };
  });
}

/**
 * Is a seat front against a wall face, with no floor between it and a wall solid? A straight wall
 * parallel to the front counts when its solid reaches the front line from the sitter's side (its
 * near face at or behind the line, its far face beyond it) and, merged, such walls cover at least
 * half the front's run, the share a backed edge needs (`isAgainstWall`). No tolerance: a front
 * any distance off the face has floor in front of it, and `fixtureWallTolMm` (200 mm by default)
 * is far too wide for "against". An arc never counts, as for a backed edge, and neither does a
 * door or a cased opening in the wall ({@link WallCuts}): there is floor through it. Each (front,
 * wall segment) test is charged to `work.seatWallTests`, arcs included, and so is each cut walked
 * on a segment that reaches the front ({@link minusCuts}). The comparisons allow
 * {@link FLOAT_EPS_MM} of float noise, a millionth of a millimetre, which no grid can write.
 * Returns the segment covering most of the front, or null.
 */
function frontAgainstWall(
  front: SeatFront,
  segs: readonly WallSegment[],
  cuts: WallCuts,
  work?: LintWork,
): WallSegment | null {
  const len = front.hi - front.lo;
  if (len <= 0) return null;
  if (work) work.seatWallTests += segs.length;
  const line = front.out * front.at;
  const covered: Array<[number, number]> = [];
  let best: { s: WallSegment; along: number } | null = null;
  for (const s of segs) {
    if (s.arc) continue;
    const horizontal = Math.abs(s.a.y - s.b.y) < 1e-6;
    const vertical = Math.abs(s.a.x - s.b.x) < 1e-6;
    if (front.axis === "h" ? !horizontal : !vertical) continue;
    const c = front.out * (front.axis === "h" ? (s.a.y + s.b.y) / 2 : (s.a.x + s.b.x) / 2);
    const half = s.thickness / 2;
    // FLOAT_EPS_MM absorbs float noise only (an L-sofa's `D` is 0.56 x 1600 = 896.0000000000001), never a gap.
    if (!(c - half <= line + FLOAT_EPS_MM && line < c + half - FLOAT_EPS_MM)) continue;
    const slo = front.axis === "h" ? Math.min(s.a.x, s.b.x) : Math.min(s.a.y, s.b.y);
    const shi = front.axis === "h" ? Math.max(s.a.x, s.b.x) : Math.max(s.a.y, s.b.y);
    if (overlap1d(slo, shi, front.lo, front.hi) <= 0) continue;
    const key = lineKey(s);
    const parts = minusCuts(
      Math.max(slo, front.lo),
      Math.min(shi, front.hi),
      key === null ? undefined : cuts.get(key),
      work,
    );
    pushAll(covered, parts);
    const along = mergedLength(parts);
    if (along > 0 && (best === null || along > best.along)) best = { s, along };
  }
  return best !== null && mergedLength(covered) >= len * 0.5 ? best.s : null;
}

/**
 * The wall segment a lounge seat's drawn front is against ({@link seatFronts},
 * {@link frontAgainstWall}), or null: `W_SEAT_FACING_WALL`'s question, and repair's for a seat it
 * has moved (ruling RM-D80).
 */
export function seatFrontWall(
  f: SeatPiece,
  segs: readonly WallSegment[],
  cuts: WallCuts,
  work?: LintWork,
): WallSegment | null {
  for (const front of seatFronts(f)) {
    const s = frontAgainstWall(front, segs, cuts, work);
    if (s !== null) return s;
  }
  return null;
}

/**
 * `W_SEAT_FACING_WALL` (product roadmap RM9.6, coverage class CV08; plan-soundness PS2.32): a
 * sofa, L-sofa, loveseat or armchair ({@link LOUNGE_SEATS}) whose drawn front is against a wall
 * face, with no floor between ({@link seatFronts}, {@link frontAgainstWall}): nobody can sit on
 * it. The front is read off the drawn turn (`rotate 0` puts the back to the north), never off the
 * box or off which side is nearer a wall. A seat's back to the room is not judged: seating is
 * arranged, and a sofa backing into the room is a room-divider layout (`src/fixtures-catalog.ts`).
 * No distance: the 600 mm version of PS2.32 has no read source. One warning per seat, at the
 * seat. No machine fix: half a turn may put the seat's front on another piece, so the hint names
 * the turn and the author decides.
 */
export const seatFacingWall: LintRule = {
  name: "seat-facing-wall",
  family: "furniture",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_SEAT_FACING_WALL"],
  check(ctx: LintContext): Diagnostic[] {
    const { furniture, wallSegs, at, frameOf, work } = ctx;
    // A seat drawn by its outline has no front.
    const seats = furniture.filter((f) => !f.poly && isLoungeSeat(f.category));
    if (seats.length === 0) return [];
    const cuts = wallCutsOf(ctx.ir.elements);
    const out: Diagnostic[] = [];
    for (const f of seats) {
      const family = canonicalFixture(f.category) ?? "";
      if (seatFrontWall(f, wallSegs, cuts, work) === null) continue;
      const name = pieceName(f);
      // An auto id is never quoted: naming any earlier piece renumbers it (ADR 0029 §6).
      const which = f._idAuthored === true ? `"${f.id}"` : `the ${name}`;
      const g = frameOf(f);
      // Half a turn puts the back where the front was, on that wall. Not offered for an L-sofa
      // (its fronts are inside its box), a piece whose turn `facing` states, or one placed
      // `against` a wall or a room edge, whose turn is derived (`E_FURN_AGAINST` refuses a
      // `rotate` there; a placed component's piece keeps `_againstWall`/`_relation`, not
      // `_authored`); pulled back into a placed component's frame.
      const derived =
        f._authored?.mode === "against" ||
        f._authored?.mode === "against-edge" ||
        f._againstWall !== undefined ||
        f._relation !== undefined;
      const turnable = family !== "sofa_l" && f._facing === undefined && !derived && g !== null;
      // The room phrase scans the storey's rooms once per reported seat (lesson bl: counted work).
      work.seatWallTests += ctx.rooms.length;
      const rot = f.rotate ?? 0;
      const local = (deg: number): number => actOnQuarterTurn(inverse(g!), deg % 360);
      // A sofa or loveseat drawn deeper than it is wide is a row of seats stretched along its
      // depth: half a turn keeps it so, and a quarter turn puts a long side to its back. (An
      // armchair is about square either way.)
      const deep = family !== "armchair" && (rot % 180 === 0 ? f.size.h > f.size.w : f.size.w > f.size.h);
      const quarter = turnable && deep ? [local(rot + 90), local(rot + 270)].sort((a, b) => a - b) : null;
      out.push({
        severity: "warning",
        code: "W_SEAT_FACING_WALL",
        ...at(f),
        message: `${an(name, "A")}${inRoomPhrase(f, ctx)} has its front against a wall, with no floor in front of it to sit down from.`,
        hints: [
          quarter !== null
            ? `Turn ${which} a quarter turn (\`rotate ${quarter[0]}\` or \`rotate ${quarter[1]}\`, whichever puts its back on a wall): it is drawn deeper than it is wide, so a long side is its back. Or move it off the wall.`
            : turnable
              ? `Turn ${which} to \`rotate ${local(rot + 180)}\` so its back is on that wall and it faces the room, or move it off the wall.`
              : `Move ${which} so its front faces open floor (\`rotate 0\` puts its back to the north).`,
        ],
      });
    }
    return out;
  },
};
