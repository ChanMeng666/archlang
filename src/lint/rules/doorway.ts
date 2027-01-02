/**
 * The walk-through landing rule (`W_DOORWAY_BLOCKED`) and its move fix.
 * The move search must stay off the compiler chunk. On the describe() path, clearance-facts.ts
 * must not import doorway.ts; both modules read the shared blockedApproach measure from clearance-measure.ts.
 */

import { partsAlong } from "../outline-steps.js";
import { type AccessEdge, EXTERIOR_NODE } from "../../analyze.js";
import { rectOf } from "../../analyze/size-rect.js";
import { edgeIds } from "../../analyze/edge-ids.js";
import { CLI_NAME } from "../../command-name.js";
import type { Diagnostic } from "../../diagnostics.js";
import { fixesFrom } from "../../fix-producers.js";
import {
  blockIn,
  DOORWAY_WIDTH_MM,
  doorLandingRect,
  openingBlock,
  openSpan,
  pastBow,
  spanAxis,
  withBow,
} from "../../geometry/door-rects.js";
import type { RColumn, RDoor, RFurniture, ROpening } from "../../ir.js";
import {
  type ApproachBlock,
  approachUnsure,
  blockedApproach,
  columnsInApproach,
  isServiceCounter,
  piecesInApproach,
} from "../clearance-measure.js";
import type { LintContext, LintRule } from "../context.js";
import { doorwayMoveFix, doorwayMoves } from "../doorway-move.js";
import { openingName } from "../element-phrases.js";
import { type ClearingMove, clearingMove } from "../outline-move.js";
import { mm, shortfall } from "../measure.js";
import { fileClosets, storedBehind } from "../reach-in-closet.js";
import { cite } from "../rule-ref.js";
import { shrinkWords } from "../shrink-hint.js";
import { approachColumns } from "../standing-columns.js";
import { pieceName } from "../../element-name.js";
import { maxOf } from "../../many.js";
import { islandOf, sameIsland } from "../../seating-stools.js";
import { slideUnwritten } from "./doors.js";

/**
 * Furniture parked in a doorway's straight approach (the clear landing on each side of the
 * opening), so you can't pass through even with the leaf open. Distinct from the swing arc above
 * — this is the walk-through path, the thing that piles fixtures at a bathroom door. Built as an
 * AABB straddling the opening along its local axis, its depth measured from the wall's face
 * on each side (PS2.54, `doorLandingRect`, `src/geometry/door-rects.ts`).
 *
 * A leaf-less (cased) opening is read too (plan-soundness PS2.11e), after every door, with the
 * same landing: an opening has no leaf, so nothing but the approach can block it, and a sofa
 * 250 mm in front of a hall's only way into the living room (the first-contact audit's T2)
 * blocks it as surely as a door. An opening up to a doorway's width ({@link DOORWAY_WIDTH_MM},
 * 1200 mm) is judged as a door is; a wider one, an open-plan join or the full shared edge an
 * `open between` derives, only when the pieces in its approach leave no 1200 mm stretch of it
 * clear ({@link openingBlock}): a dining table 250 mm off a 3 m join leaves the rest of it to walk
 * through. Its message names the opening by the rooms it joins (never an id); a derived
 * `open between` opening takes its span from the rooms' shared edge, so its hint does not offer
 * to move it. A counter (`counter`, `worktop`, `bar_counter`, `reception_desk`) is not a
 * blocker there: a counter across a cased opening is the servery hatch a café or a kitchen is served
 * across (`examples/corner-cafe.arch`), the opening's purpose; whether a room is still reached is
 * `W_PATH_TOO_NARROW`'s question.
 *
 * A `garage` door is not read (plan-soundness PS2.65): it is a vehicle door, not a pedestrian
 * doorway, and the car parked in its approach is the one it exists for (the 2026-10-18
 * first-contact house's 2400 mm door and its "Car"), as `W_LEAF_TOO_WIDE` leaves out the kinds
 * with no swinging leaf.
 *
 * What stands in a reach-in closet ({@link storedBehind}) does not block the doorway it is reached through (RM9.35).
 *
 * A column is read as a piece is (RM9.491), by the part of it clear of the walls, and at a door on a stair
 * landing too, since it goes on up past the landing; the furniture on the floor is below that door.
 */
export const doorwayBlocked: LintRule = {
  name: "doorway-blocked",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_DOORWAY_BLOCKED"],
  check(ctx: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    for (const d of ctx.doors) {
      // A vehicle door is not a pedestrian doorway: the car in front of it is what it is for.
      if (d.doorKind === "garage") continue;
      const hit = blockedApproach(d, ctx);
      if (!hit) {
        if (approachUnsure(d, ctx)) ctx.skip("curved-approach");
        continue;
      }
      const { blocker, depth, gap, short } = hit;
      if (blocker.kind === "column") {
        out.push(columnBlocks(ctx, d, blocker, hit, () => true));
        continue;
      }
      const gn = pieceName(blocker);
      const others = piecesInApproach(d, ctx).slice(1);
      out.push(
        cite(ctx.rules, "doorwayLandingMm", {
          severity: "warning",
          code: "W_DOORWAY_BLOCKED",
          ...ctx.at(d),
          message: `Doorway is blocked — the approach needs ${mm(depth)} mm clear on each side but "${gn}" leaves ${mm(gap)} mm (${mm(short)} mm short).`,
          hints: [
            moveClear(ctx, d, `"${gn}"`, blocker, short, others),
            ...othersToo(ctx, d, blocker, others),
            ...shrinks(
              ctx,
              d,
              blocker,
              others,
              short,
              `on the axis facing the door, so it stops ${mm(depth)} mm short of the opening`,
            ),
            ...slideUnwritten(ctx, d),
            `Or move the door along its wall (\`on <wall> at <pos>\`) so its landing misses ${others.length > 0 ? "every piece" : `"${gn}"`}.`,
          ],
          ...fixesFrom(
            doorwayMoveFix(
              doorwayMoves(ctx, d, (x) => blockedApproach(x, ctx) !== null),
              "door",
              others.length > 0 ? "every piece" : `"${gn}"`,
            ),
          ),
        }),
      );
    }
    // Cased openings after every door, so a plan's door diagnostics keep their order.
    for (const o of ctx.openings) {
      if (o.width > DOORWAY_WIDTH_MM) {
        const wide = wideOpeningBlocked(o, ctx);
        if (wide) out.push(wide);
        continue;
      }
      const counts = (f: RFurniture): boolean => !isServiceCounter(f.category);
      const hit = blockedApproach(o, ctx, counts);
      if (!hit) {
        if (approachUnsure(o, ctx, counts)) ctx.skip("curved-approach");
        continue;
      }
      const { blocker, depth, gap, short } = hit;
      if (blocker.kind === "column") {
        out.push(columnBlocks(ctx, o, blocker, hit, counts));
        continue;
      }
      const gn = pieceName(blocker);
      const ref = blocker._idAuthored === true ? `"${blocker.id}"` : `"${gn}"`;
      const name = openingName(ctx, o);
      const others = piecesInApproach(o, ctx, counts).slice(1);
      out.push(
        cite(ctx.rules, "doorwayLandingMm", {
          severity: "warning",
          code: "W_DOORWAY_BLOCKED",
          ...ctx.at(o),
          message: `${name[0]!.toUpperCase()}${name.slice(1)} is blocked — the approach needs ${mm(depth)} mm clear on each side but "${gn}" leaves ${mm(gap)} mm (${mm(short)} mm short).`,
          hints: [
            moveClear(ctx, o, ref, blocker, short, others),
            ...othersToo(ctx, o, blocker, others),
            ...shrinks(
              ctx,
              o,
              blocker,
              others,
              short,
              `on the axis facing the opening, so it stops ${mm(depth)} mm short of the wall's face`,
            ),
            o._derived
              ? "The opening is derived by `open between` and spans the rooms' shared edge, so the piece is what moves."
              : `Or move the opening along its wall (\`on <wall> at <pos>\`) so its landing misses ${others.length > 0 ? "every piece" : ref}.`,
          ],
          ...fixesFrom(
            doorwayMoveFix(
              doorwayMoves(ctx, o, (x) => blockedApproach(x, ctx, counts) !== null, counts),
              "opening",
              others.length > 0 ? "every piece" : `"${gn}"`,
            ),
          ),
        }),
      );
    }
    approachColumns(ctx).file();
    if (ctx.connectors.length > 0) fileClosets(ctx);
    return out;
  },
};

/** A piece in the approach, and what it leaves the approach short by. */
type PieceShort = ReturnType<typeof piecesInApproach>[number];

/** How many of the other pieces in an approach a hint names before it counts the rest. */
const MAX_OTHERS_NAMED = 3;

/** The line that moves `f`, which the source calls `ref`, `short` mm clear of the opening. An island and its stools move
 *  as one, as far as the one of them that is furthest in, and `repair` moves an island by its worktop alone. An outline
 *  moves by what clears it ({@link clearingMove}), and `repair` never moves one. */
function moveClear(
  ctx: LintContext,
  c: RDoor | ROpening,
  ref: string,
  f: RFurniture,
  short: number,
  others: readonly PieceShort[],
): string {
  const own = others.filter((o) => sameIsland(o.piece, f));
  const alone = !f._seat && own.length === 0;
  const island = (): string => islandOf(f) ?? `island "${f.id}" and its stools`;
  const most = maxOf([short, ...own.map((o) => o.short)]);
  const move = clearingMove(ctx, c, f, most);
  if (move !== undefined) {
    const what = alone && !f._seating ? ref : island();
    if (move?.along && move.astride)
      return `Move ${what} ${moveWords(move)}, clear of the opening: it stands on both sides of the wall, so moving it off one face brings it nearer the other.`;
    const to = move === null ? "until it is" : `${moveWords(move)}${move.way ? "," : ""}`;
    return `Move ${what} ${to} clear of the opening${alone ? "" : ", or seat another side of it"}.`;
  }
  if (alone)
    return `Move ${ref} ${mm(short)} mm clear of the opening — \`${CLI_NAME} repair\` computes the smallest clearing shift.`;
  return `Move ${island()} ${mm(most)} mm clear of the opening, or seat another side of it.`;
}

/** How far and which way, as in "850 mm right along the wall". */
const moveWords = ({ by, way, along }: ClearingMove): string =>
  `${mm(by)} mm${way ? ` ${way}` : ""}${along ? " along the wall" : ""}`;

/** The line that names the pieces in the approach besides `f`, the one the warning is about: with that one moved, each of
 *  them would be the next (RM9.594). None where there is no other. An island is named once for all its stools. */
function othersToo(ctx: LintContext, c: RDoor | ROpening, f: RFurniture, all: readonly PieceShort[]): string[] {
  const others: PieceShort[] = [];
  for (const o of all) {
    if (sameIsland(o.piece, f)) continue;
    const k = o.piece._seat || o.piece._seating ? others.findIndex((p) => sameIsland(p.piece, o.piece)) : -1;
    if (k < 0) others.push(o);
    else if (o.short > others[k]!.short) others[k] = o;
  }
  if (others.length === 0) return [];
  const named = others.slice(0, MAX_OTHERS_NAMED).map(({ piece, short }) => {
    const move = clearingMove(ctx, c, piece, short);
    return `${pieceRef(piece)}${move === null ? "" : ` ${move ? moveWords(move) : `${mm(short)} mm`}`}`;
  });
  const rest = others.length - named.length;
  const list = [...named, ...(rest > 0 ? [`${rest} other piece${rest > 1 ? "s" : ""}`] : [])];
  return [
    `Move ${list.length > 1 ? `${list.slice(0, -1).join(", ")} and ${list.at(-1)}` : list[0]} clear of the opening too: ${others.length > 1 ? "they stand" : "it stands"} in the same approach.`,
  ];
}

/** The line that names the pieces in an approach a column blocks. */
function standToo(pieces: readonly PieceShort[]): string[] {
  const [first, ...rest] = pieces;
  if (!first) return [];
  const name = `"${pieceName(first.piece)}"`;
  if (rest.length === 0) return [`${name} stands in the approach too.`];
  return [`${name} and ${rest.length} other piece${rest.length > 1 ? "s" : ""} stand in the approach too.`];
}

/** A piece as a hint names it, by its id where the author wrote one, since two pieces often share a name. */
const pieceRef = (f: RFurniture): string =>
  f._seat ? `island "${f.id}"` : `"${f._idAuthored === true ? f.id : pieceName(f)}"`;

/** The line that offers to shrink `f`, which stands `short` mm too near `c`'s wall, where one may
 *  ({@link shrinkWords}). Not at a door from outside: the clear floor inside an exit is deeper than a doorway's
 *  landing, so a piece cut back by `short` would be `W_EXIT_APPROACH_BLOCKED`'s next. Nor where another piece
 *  stands in the approach too: the doorway would stay blocked. */
function shrinks(
  ctx: LintContext,
  c: RDoor | ROpening,
  f: RFurniture,
  others: readonly PieceShort[],
  short: number,
  so: string,
): string[] {
  if (others.length > 0) return [];
  const { exitApproachMm, doorwayLandingMm } = ctx.rules;
  const outside = (e: AccessEdge): boolean => e.between.includes(EXTERIOR_NODE) && edgeIds(e).includes(c.id);
  if (exitApproachMm !== null && exitApproachMm > doorwayLandingMm && ctx.access().edges.some(outside)) return [];
  const less = shrinkWords(ctx, f, spanAxis(c, doorwayLandingMm) === "x" ? "y" : "x", short, { ...c.at, w: 0, h: 0 });
  if (less === null) return [];
  return [`Or shrink it ${less.words} ${less.more ? so.replace("stops", "stops at least") : so}.`];
}

/** A door, or a cased opening judged as one, with a column in its approach (RM9.491). Whether a column can
 *  move is not in the plan, so only the door or opening is offered. */
function columnBlocks(
  ctx: LintContext,
  c: RDoor | ROpening,
  column: RColumn,
  { depth, gap, short }: ApproachBlock,
  counts: (f: RFurniture) => boolean,
): Diagnostic {
  const what = c.kind === "door" ? "door" : "opening";
  const name = c.kind === "door" ? "Doorway" : capitalise(openingName(ctx, c));
  const derived = c.kind === "opening" && c._derived;
  // Of a sliding door only the part that opens is a way through.
  const open = openSpan(c);
  const span = c.host?.arc ? null : approachColumns(ctx).gap({ ...c, ...open });
  return cite(ctx.rules, "doorwayLandingMm", {
    severity: "warning",
    code: "W_DOORWAY_BLOCKED",
    ...ctx.at(c),
    message: `${name} is blocked — the approach needs ${mm(depth)} mm clear on each side but a column leaves ${mm(gap)} mm (${mm(short)} mm short).`,
    hints: [
      `Column "${column.id}" stands in it: whether a column can move is not in the plan.`,
      ...(span !== null && span < open.width
        ? [
            `At the wall, the longest span clear of columns is ${mm(span)} mm of the ${mm(open.width)} mm ${open.width < c.width ? "that opens" : "doorway"}.`,
          ]
        : []),
      ...(c.kind === "door" ? slideUnwritten(ctx, c) : []),
      derived
        ? `The opening is derived by \`open between\` and spans the rooms' shared edge: write \`width\` and \`at\` on it, or a \`door\` in its place, where it misses the column.`
        : `Move the ${what} along its wall (\`on <wall> at <pos>\`)${c.kind === "door" && c.on ? ", within the edge of the landing it stands on," : ""} so its landing misses the column.`,
      ...standToo(piecesInApproach(c, ctx, counts)),
    ],
    ...fixesFrom(
      doorwayMoveFix(
        doorwayMoves(ctx, c, (x) => blockedApproach(x, ctx, counts) !== null, counts),
        what,
        "the column",
      ),
    ),
  });
}

/**
 * A cased opening wider than a doorway ({@link DOORWAY_WIDTH_MM}) whose approach keeps no doorway's
 * width clear ({@link openingBlock}), or `null`. Columns that close it by themselves are named alone
 * ({@link wideColumnBlocks}). Else the piece named is the first in its approach, in
 * source order; a service counter is not read, as for a narrow opening.
 */
function wideOpeningBlocked(o: ROpening, ctx: LintContext): Diagnostic | null {
  const depth = ctx.rules.doorwayLandingMm;
  const pieces = ctx.furniture.filter((f) => !isServiceCounter(f.category) && !storedBehind(ctx, o, rectOf(f)));
  const landing = doorLandingRect(o, depth);
  if (landing === null) {
    if (o.host) ctx.skip("unsupported-host-geometry", undefined, undefined, o.host);
    return null;
  }
  const parts = columnsInApproach(ctx, o, landing) ?? [];
  const bodies = partsAlong(ctx, pieces, landing, spanAxis(o, depth)!);
  const block = openingBlock(
    o,
    depth,
    [...bodies, ...parts].map((p) => p.rect),
  )!;
  if (!block.blocked) {
    const past = pastBow(o, depth);
    if (past) {
      const axis = spanAxis(o, depth)!;
      const all = withBow(landing, past);
      const near = [...partsAlong(ctx, pieces, all, axis), ...(columnsInApproach(ctx, o, all) ?? [])];
      const rects = near.map((p) => p.rect);
      if (blockIn(o, axis, all, rects).blocked) ctx.skip("curved-approach");
    }
    return null;
  }
  const columns = [...new Set(parts.map((p) => p.column))];
  const stands = openingBlock(
    o,
    depth,
    parts.map((p) => p.rect),
  )!;
  if (stands.blocked) return wideColumnBlocks(ctx, o, columns, stands.stretch);
  const inside = [...new Set(block.inside.flatMap((i) => bodies[i]?.piece ?? []))];
  const blocker = inside[0]!;
  const gn = pieceName(blocker);
  const ref = blocker._idAuthored === true ? `"${blocker.id}"` : `"${gn}"`;
  const others = inside.length - 1;
  const seated = inside.some((f) => f._seat);
  const mover = blocker._seat ? `island "${blocker.id}"` : ref;
  const more = [
    ...(others > 0 ? [`${others} other piece${others > 1 ? "s" : ""}`] : []),
    ...(columns.length > 0 ? [columnsPhrase(columns.length)] : []),
  ];
  const name = openingName(ctx, o);
  const short = shortfall(DOORWAY_WIDTH_MM, block.stretch);
  return cite(ctx.rules, "doorwayLandingMm", {
    severity: "warning",
    code: "W_DOORWAY_BLOCKED",
    ...ctx.at(o),
    message: `${name[0]!.toUpperCase()}${name.slice(1)} is blocked — "${gn}"${more.length > 1 ? `, ${more[0]} and ${more[1]}` : more.length > 0 ? ` and ${more[0]}` : ""} in its ${mm(depth)} mm approach leave${more.length > 0 ? "" : "s"} ${mm(block.stretch)} mm of its ${mm(o.width)} mm clear, under the ${mm(DOORWAY_WIDTH_MM)} mm a doorway needs (${mm(short)} mm short).`,
    hints: [
      `Move ${islandOf(blocker) ?? ref} out of the opening's approach (${mm(depth)} mm past each face of the wall) or along it, so ${mm(DOORWAY_WIDTH_MM)} mm of the opening stays clear${seated || inside.some((f) => f.poly) ? "" : ` — \`${CLI_NAME} repair\` clears the whole approach`}.`,
      o._derived
        ? "The opening is derived by `open between` and spans the rooms' shared edge, so the pieces are what move."
        : `Or widen the opening, or move it along its wall (\`on <wall> at <pos>\`), so a ${mm(DOORWAY_WIDTH_MM)} mm stretch of it misses ${mover}.`,
    ],
  });
}

const capitalise = (s: string): string => `${s[0]!.toUpperCase()}${s.slice(1)}`;
const columnsPhrase = (n: number): string => (n === 1 ? "a column" : `${n} columns`);

/** A wide cased opening its columns alone leave no doorway's width of (RM9.491). */
function wideColumnBlocks(ctx: LintContext, o: ROpening, columns: readonly RColumn[], stretch: number): Diagnostic {
  const n = columns.length;
  const need = mm(DOORWAY_WIDTH_MM);
  return cite(ctx.rules, "doorwayLandingMm", {
    severity: "warning",
    code: "W_DOORWAY_BLOCKED",
    ...ctx.at(o),
    message: `${capitalise(openingName(ctx, o))} is blocked — ${columnsPhrase(n)} in its ${mm(ctx.rules.doorwayLandingMm)} mm approach leave${n > 1 ? "" : "s"} ${mm(stretch)} mm of its ${mm(o.width)} mm clear, under the ${need} mm a doorway needs (${mm(shortfall(DOORWAY_WIDTH_MM, stretch))} mm short).`,
    hints: [
      `Column${n > 1 ? "s" : ""} ${columns.map((c) => `"${c.id}"`).join(", ")} stand${n > 1 ? "" : "s"} in it: whether a column can move is not in the plan.`,
      o._derived
        ? `The opening is derived by \`open between\` and spans the rooms' shared edge: a wider shared edge leaves more of it clear.`
        : `Widen the opening, or move it along its wall (\`on <wall> at <pos>\`), so a ${need} mm stretch of it misses the column${n > 1 ? "s" : ""}.`,
    ],
  });
}
