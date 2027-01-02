/**
 * Door rules: obstructed swing arcs, blocked walk-through landings,
 * sub-passable widths, a pocket panel with nowhere to go, and a jamb that leaves
 * too little wall at a corner — in that (pinned) order via `rules/index.ts`.
 *
 * Step meter (`MAX_EVAL_STEPS`): checking a move of furniture against the exits charges each door, room, exit and piece
 * it reads ({@link keepsExits}); the caller holds the meter.
 */

import { isDerivedWall } from "../../wall-ref.js";
import { openingName, wallNamed, wallPhrase } from "../element-phrases.js";
import { relationText } from "../../opening-relation.js";
import { det } from "../../algebra/d4-ops.js";
import { CLI_NAME } from "../../command-name.js";
import { type AccessEdge, EXTERIOR_NODE, pointInRoomBox } from "../../analyze.js";
import { onFace, openingSides } from "../../analyze/connectors.js";
import { rectOf } from "../../analyze/size-rect.js";
import { chargeSteps } from "../../expr.js";
import { activeLeafWidth } from "../../analyze/connector-checks.js";
import { edgeIds } from "../../analyze/edge-ids.js";
import { CLEAR_ZONES } from "../../ast.js";
import type { Point } from "../../ast.js";
import type { Diagnostic } from "../../diagnostics.js";
import { fixesFrom } from "../../fix-producers.js";
import { doorHingeFlipFix, pocketRunFix } from "../../lint-fix-producers.js";
import { doorLeaves, doorSwing, mixedJambs, type DoorLike, type DoorSwing, wallFaceProbes } from "../../geometry.js";
import { distToPolygonEdge, pointInPolygon, VERTEX_EPS } from "../../geometry/polygon.js";
import {
  sectorIntersectsRect,
  swingGapToPolygon,
  isDoubleDoorPair,
  swingGap,
  swingsCollide,
  swingsCollideAsIndependent,
  swingMeetsPolygon,
} from "../../geometry/swing-overlap.js";
import { nearby } from "../../analyze/room-index.js";
import { type GridBox, overlapIndex } from "../../geometry/grid-index.js";
import { type BBox, rectsOverlap } from "../../geometry/rect.js";
import {
  bowOf,
  DOORWAY_WIDTH_MM,
  doorLandingRect,
  narrowsExit,
  onCentreSide,
  openingBlock,
  openSpan,
  spanAxis,
  wayOutWidth,
  withBow,
} from "../../geometry/door-rects.js";
import type { RDoor, ResolvedPlan, RFurniture } from "../../ir.js";
import type { LintContext, LintRule } from "../context.js";
import { doorStatement } from "../door-statements.js";
import { provenForAll } from "../fix-for-all.js";
import { storeyOf } from "../stair-redraw.js";
import { entranceInputs, entranceWays } from "../../analyze/entrance.js";
import { solidFurniture } from "../../fixture-layers.js";
import { clearCorners, measureCorner } from "../../furniture-corners.js";
import { clearWorldOf, type DeclaredWorld, measureClear } from "../../furniture-relation.js";
import { approachGapMm, deficitMm, distPointToRect, mm, shortfall } from "../measure.js";
import { fmt2, fmt3, fmtMessage, fmtWritten } from "../../num-format.js";
import { cite } from "../rule-ref.js";
import { tightestCorner } from "../door-nib.js";
import { passableDoorWidthMm, slidesClear } from "../passable-door.js";
import { sizesToMatch } from "../../door-sizes.js";
import { inLineRunOf } from "../in-line-run.js";
import { opensInMiddle } from "../../analyze/door-pair-spans.js";
import { isBypass, POCKET_RUN_DEFAULTS, pocketRunNeed } from "../../opening-junctions.js";
import { approachColumns, type ColumnHit, leafColumns } from "../standing-columns.js";
import { leafBarriers } from "../leaf-barriers.js";
import { sameStanding } from "../run-standing.js";
import { pairReads } from "../pair-steps.js";
import { pairAllowance, type StoreyAllowance } from "../storey-allowance.js";
import { leavesSweepStair, stairReads } from "./stairs.js";
import { approachUnsure, blockedApproach } from "../clearance-measure.js";
import { outlinesUnread, partIn, partsAlong } from "../outline-steps.js";
import { jambsFit } from "../../geometry/arc.js";
import { junctionLookup, keepouts, moveUnit, type OnRun, onRun, openingsOnRuns } from "./openings.js";
import { pieceName } from "../../element-name.js";
import { islandOf, sameIsland } from "../../seating-stools.js";

/** A second cause on the same door shares the first report's remedy. Keep this beside
 *  the diagnostic so it survives lint's copies without changing the public JSON. */
export const additionalSwingFindings = new WeakSet<Diagnostic>();

/**
 * A door whose swing arc is blocked by furniture, a column or another door's swing.
 *
 * A clearance-only warning gives the gap to the swept leaf and the clearance requested.
 * For contact, the message states the clear radius the swing needs, what it actually has, and the
 * shortfall ({@link deficitMm}: rounded so the three numbers agree). The hints name another hinge
 * side, another swing side and a door with no swinging leaf only when the door so changed is proved
 * clean ({@link doorChanges}); with no such hinge or swing they say so. Only the hinge flip is carried as a
 * machine-applicable {@link doorHingeFlipFix}. The "narrow the door" remedy quotes the widest
 * narrower leaf whose recomputed swing (hinge moved, since narrowing keeps `at`) is clear of
 * everything ({@link widestClearingWidth}), **refuses itself** when that width is under the
 * narrowest one the ruleset passes ({@link passableDoorWidthMm}: shrinking a door below that
 * does not solve the conflict, it relocates it into `W_DOOR_CLEARANCE` or
 * `W_PATH_TOO_NARROW`), and is left out when no narrower leaf clears.
 *
 * A door on a stair landing (`door … on <stair>.landing`) swings above the floor: it is compared with no
 * furniture, and only with the doors of its own landing. A leaf that meets its in plan at another level is a
 * `landing-door` skip. A column stands the height of its storey, so such a leaf is compared with those.
 *
 * A column counts by its part outside the walls, and only where the leaf shares area with it: one
 * beside the hinge, flush with the open leaf, is clear ({@link leafColumns}, card RM9.469). A plan
 * does not say whether it can move, so no hint offers that.
 *
 * Read last, where nothing else stops the leaf: a wall of the room it opens into, and the track and panels of a
 * sliding door ({@link leafBarriers}, card RM9.1014).
 */
export const swingObstructed: LintRule = {
  name: "swing-obstructed",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_SWING_OBSTRUCTED"],
  check(ctx: LintContext): Diagnostic[] {
    const { ir, doors, furniture, rules, at } = ctx;
    const out: Diagnostic[] = [];
    // Keep the first obstruction per door, and the first pair a column would otherwise hide.
    const swings: Array<{ d: RDoor; s: DoorSwing }> = [];
    for (const d of doors) for (const s of doorLeaves(d)) swings.push({ d, s });
    const clr = rules.swingClearanceMm;
    // swingsCollide first rejects hinges farther apart than both radii plus clearance.
    // Pad both discs for rounding. The exact test, including its double-leaf exception, stays last.
    const disc = ({ hinge: { x, y }, radius }: DoorSwing, pad: number) => {
      const r = radius + pad + 1;
      return { minX: x - r, minY: y - r, maxX: x + r, maxY: y + r };
    };
    const nearSwing = nearby(swings.map(({ s }) => disc(s, 0)));
    const candidates = (s: DoorSwing) => nearSwing(disc(s, Math.max(0, clr)));
    const apart = (a: (typeof swings)[number], b: (typeof swings)[number]): boolean =>
      !sameStanding(a.d, b.d) && swingsCollide(a.s, b.s, clr);
    if (swings.some((a) => a.d.on && candidates(a.s).some((j) => apart(a, swings[j]!)))) ctx.skip("landing-door");
    const min = passableDoorWidthMm(rules);
    const warned = new Set<RDoor>();
    const standing = leafColumns(ctx);
    const barriers = leafBarriers(ctx);
    // Read for every leaf before a remedy is tried: the two share one allowance, and a warning comes first.
    const onColumns = swings.map(({ s }) => standing.hits(s));
    const extra = pairAllowance(ctx.building.planSteps);
    const footprints = pairAllowance(ctx.building.planSteps, 0);
    // The earlier door owns the pair. When its first leaf meets a column, check its other
    // leaf too, since the ordinary first-obstruction pass will not reach that leaf.
    const collision = (i: number, behindColumn: boolean) => {
      const { d, s } = swings[i]!;
      // The extra pass behind a column has its own per-pair allowance. Keep even its
      // partial charges at the cutoff by leaving that metered scan intact.
      const hits = behindColumn ? undefined : candidates(s);
      for (let k = hits ? 0 : i + 1; k < (hits ?? swings).length; k++) {
        const j = hits ? hits[k]! : k;
        if (j <= i) continue;
        if (behindColumn && !extra.take(1)) {
          ctx.skip(extra.stop === "budget" ? "column-budget" : "plan-budget");
          return null;
        }
        const o = swings[j]!;
        if (o.d === d || !sameStanding(d, o.d) || !swingsCollide(s, o.s, clr)) continue;
        const gap = Math.hypot(s.hinge.x - o.s.hinge.x, s.hinge.y - o.s.hinge.y);
        const m = deficitMm(s.radius + o.s.radius + clr, gap);
        return {
          door: o.d,
          cause: `the swing of ${openingName(ctx, o.d)} overlaps it — the hinges are ${m.available} mm apart where the two leaves need ${m.required} mm (${m.short} mm short)`,
        };
      }
      return null;
    };
    /** What the pieces `hits` and the columns `posts` take from leaf `s`, as prose. */
    const obstruction = (
      s: DoorSwing,
      hits: readonly { f: RFurniture; gap: number }[],
      posts: readonly ColumnHit[],
    ) => {
      let missedPiece = false;
      let missedColumn = false;
      let clearanceOnly = true;
      // Keep the original list verbatim for contact. In a mixed list each
      // entry needs its own datum, since a gap is measured from the leaf.
      const each = [
        ...hits.map(({ f, gap }) => {
          const r = rectOf(f);
          if (gap > VERTEX_EPS) missedPiece = true;
          const distance = f.poly
            ? pointInPolygon(s.hinge.x, s.hinge.y, f.poly)
              ? 0
              : distToPolygonEdge(s.hinge, f.poly)
            : distPointToRect(s.hinge, r);
          return { name: `"${pieceName(f)}"`, distance, gap };
        }),
        ...posts.map((p, k) => {
          const gap = clr > 0 ? swingGap(s, p.rect) : 0;
          if (gap > VERTEX_EPS) missedColumn = true;
          return { name: k === 0 ? "a column" : "another column", distance: p.distance, gap };
        }),
      ];
      const describe = ({ name, distance, gap }: (typeof each)[number], first: boolean): string => {
        if (gap > VERTEX_EPS) {
          const have = gap < 0.01 ? "less than 0.01" : fmt2(gap);
          // A rounded gap must not read as if it met the requirement.
          const shown = Number(have) >= clr ? `less than ${fmtMessage(clr)}` : have;
          return `the leaf does not touch ${name} (closest gap ${shown} mm)`;
        }
        clearanceOnly = false;
        const m = deficitMm(s.radius + clr, distance);
        return first || missedPiece || missedColumn
          ? `the swing needs ${m.required} mm of clear radius but ${name} is ${m.available} mm from the hinge (${m.short} mm short)`
          : `${name} is ${m.available} mm (${m.short} mm short)`;
      };
      const first = describe(each[0]!, true);
      const rest = each.slice(1).map((e) => describe(e, false));
      const more =
        rest.length === 0
          ? ""
          : rest.length === 1
            ? ` and ${rest[0]}`
            : `, ${rest.slice(0, -1).join(", ")} and ${rest[rest.length - 1]}`;
      let cause = first + more;
      if (missedPiece || missedColumn) cause += `. The profile requires ${fmtMessage(clr)} mm of clearance`;
      return { cause, missedPiece, missedColumn, clearanceOnly };
    };
    for (let i = 0; i < swings.length; i++) {
      const { d, s } = swings[i]!;
      if (warned.has(d)) continue;
      /** The measured cause, as prose. */
      let cause: string | null = null;
      /** The other door whose swing is the cause, for the hint: its id is nowhere in the message. */
      let otherDoor: RDoor | null = null;
      // Every piece the leaf meets, in the plan's element order (the order `ctx.furniture` keeps,
      // source order): the first is worded exactly as when it is the only one (RM-D332), the rest
      // follow it, so a host can see the problem grow when the leaf meets one more piece.
      const near = d.on ? [] : furniture;
      const meetingGap = (sw: DoorSwing, f: RFurniture, measure = false): number | null => {
        const box = rectOf(f);
        if (!f.poly) return sectorIntersectsRect(sw, box, clr) ? (measure && clr > 0 ? swingGap(sw, box) : 0) : null;
        if (swingGap(sw, box) > clr || !footprints.take(12 * f.poly.length)) return null;
        const gap = swingGapToPolygon(sw, f.poly);
        return gap === 0 || gap + VERTEX_EPS < clr ? gap : null;
      };
      const hits: Array<{ f: RFurniture; gap: number }> = [];
      for (const f of near) {
        if (footprints.stop) break;
        const gap = meetingGap(s, f, true);
        if (footprints.stop) break;
        if (gap !== null) hits.push({ f, gap });
      }
      const posts = onColumns[i]!;
      const met = hits.length + posts.length > 0 ? obstruction(s, hits, posts) : null;
      const { missedPiece = false, missedColumn = false, clearanceOnly = false } = met ?? {};
      if (met) cause = met.cause;
      else {
        const pair = collision(i, false);
        if (pair) {
          otherDoor = pair.door;
          cause = pair.cause;
        }
      }
      const barrier = cause ? null : barriers.hit(d, s);
      if (barrier) {
        const m = deficitMm(s.radius, barrier.room);
        const room =
          barrier.room === 0
            ? "right in front of its hinge"
            : `where there is room for ${m.available} mm (${m.short} mm short)`;
        const what = barrier.door
          ? `runs into the track and panel of ${openingName(ctx, barrier.door)}, a \`${barrier.door.doorKind}\` door`
          : `would pass through ${wallNamed(ctx, barrier.wall!)}`;
        cause = `the leaf is ${m.required} mm long and ${what}, ${room}`;
        otherDoor = barrier.door ?? null;
      }
      if (!cause) continue;
      warned.add(d);
      const double = d.doorKind === "double";
      /** Is this narrowed leaf provably clear of every piece and every OTHER door's swing —
       *  including doors earlier in the list, which this rule does not warn about but
       *  which a remedy could newly collide with? It is read as an
       *  independent door ({@link swingsCollideAsIndependent}): it has left any latch it
       *  shared, and a double door it would form with a third door at one exact width is a
       *  coincidence the bisection must not land on. */
      const offColumns = standing.clears(d.at, 2 * d.width, 2 + Math.ceil(Math.log2(Math.max(2, d.width))));
      const clears = (sw: DoorSwing | null): boolean =>
        sw !== null &&
        !near.some((f) => footprints.stop || meetingGap(sw, f) !== null) &&
        !footprints.stop &&
        offColumns(sw) &&
        barriers.clears(d, sw, true) &&
        swings.every((o) => o.d === d || !sameStanding(d, o.d) || !swingsCollideAsIndependent(sw, o.s, clr));
      // Every other change is held to the whole proof ({@link doorChanges}): only one that is clean is named.
      const changes = doorChanges(ctx);
      const hang = changes.hanging(d);
      const bare = changes.leafless(d);
      const hereOnly = hang.hereOnly ? HERE_ONLY : "";
      const leafless = bare.change;
      // A `double` door's narrowing is not the single leaf's bisection.
      const narrowTo = double ? null : widestClearingWidth(d, ir.grid, clears);
      const narrowing = narrowTo !== null && narrowTo >= min ? changes.narrowed(d, narrowTo) : undefined;
      const narrowed = narrowing?.on ?? false;
      // A derived host has no id to write (ADR 0028 §3): a relational door keeps its own words.
      const derived = d.host !== null && isDerivedWall(ir.walls, d.host);
      const place = d._relation ? relationText(d._relation) : derived ? "at (x,y)" : "on <wall> at <pos>";
      const placeWidth = d._relation ? fmt3(d.width) : "<mm>";
      // Repair runs with zero swing clearance. It cannot promise a shift for a near miss, and it never moves an outline.
      const seats = [...new Set(hits.flatMap(({ f }) => (f._seat ? [`"${f.id}"`] : [])))];
      const along = seats.length > 0 ? ` (a stool moves with its island, ${seats.join(" or ")})` : "";
      const movePiece = missedPiece
        ? `, or move the furniture at least ${fmtMessage(clr)} mm from the swing${along}`
        : barrier || (posts.length > 0 && hits.length === 0)
          ? ""
          : along || hits.some(({ f }) => f.poly)
            ? `, or the obstruction${along}`
            : `, or the obstruction — \`${CLI_NAME} repair\` computes the smallest clearing shift`;
      const hung = hang.hinge || hang.swing || hang.both;
      const unhung = hung ? [] : [noHangingFound("the door", double, hang, bare)];
      // Named by the property that solves THIS warning (a panel that sweeps nothing) and by a statement
      // the author can paste.
      const noLeaf = leafless
        ? [
            `${hung ? "Or hang" : "Hang"} no swinging leaf at all — a \`${leafless.kind}\` door sweeps nothing${leafless.kind === "pocket" ? ", and the wall has room for its panel" : ""} (\`${leaflessStatement(d, leafless, place, placeWidth)}\`).`,
          ]
        : [];
      const diag: Diagnostic = {
        severity: "warning",
        code: "W_SWING_OBSTRUCTED",
        ...at(d, undefined, otherDoor?.id),
        message: `${clearanceOnly ? "Door swing clearance" : "Door swing is obstructed"} — ${cause}.`,
        hints: [
          ...(hang.hinge
            ? [
                `Hang the leaf on the other jamb — \`hinge ${hang.toHinge}\` (this clears it${hang.hereOnly ? " on this storey only" : ""}).`,
              ]
            : []),
          ...(hang.swing ? [`Open it to the other side of the wall — \`swing ${hang.toSwing}\`${hereOnly}.`] : []),
          ...(hang.both
            ? [
                `Hang the leaf on the other jamb and open it to the other side of the wall — \`hinge ${hang.toHinge} swing ${hang.toSwing}\`${hereOnly}.`,
              ]
            : []),
          ...(hung ? [] : [...noLeaf, ...(leafless ? unhung : [])]),
          // Along a wall that faces it, the next place has as little room.
          ...(barrier?.wall
            ? [`Make more room in front of the door: the wall the leaf meets is \`${barrier.wall.wallId}\`.`]
            : [`Move the door along its wall (${d._relation ? "the position in " : ""}\`${place}\`)${movePiece}.`]),
          ...(leafless ? [] : unhung),
          // Only a width strictly under the door's own, recomputed and proved clear, is
          // quoted; with no such width (not even 1 mm) the hint is left out.
          ...(narrowTo === null || (narrowTo >= min && !narrowed)
            ? []
            : [
                narrowTo >= min
                  ? `${narrowTold(d, narrowTo)}${narrowed === "here" ? HERE_ONLY : ""}, which still clears the ${mm(min)} mm minimum.`
                  : `Narrowing the door is not a fix here — the leaf would have to drop to ${mm(narrowTo)} mm, under the ${mm(min)} mm minimum passable width.`,
              ]),
          ...(narrowing?.clash && narrowTo !== null
            ? [
                `Narrowing the door${d.leaf === undefined ? "" : "'s `leaf`"} to ${mm(narrowTo)} mm clears this too, but ${notTogether(narrowing.clash)}`,
              ]
            : []),
          ...(hung ? noLeaf : []),
          "If no leaf is wanted here, make it a leafless `opening` instead.",
          // The other door is named in the message by the rooms it joins; two doors between the
          // same rooms are told apart here, by id.
          ...(otherDoor === null
            ? []
            : [`The door whose ${barrier ? "track or panel" : "swing"} it meets is \`${otherDoor.id}\`.`]),
          ...(posts.length === 0
            ? []
            : [
                `${missedColumn ? "Check the clearance around" : "The leaf meets"} ${posts.length === 1 ? "column" : "columns"} ${posts.map((p) => `\`${p.column.id}\``).join(", ")}: whether a column can move is not in the plan.`,
              ]),
        ],
        ...(hang.hinge && !hang.hereOnly ? fixesFrom(doorHingeFlipFix(d, hang.toHinge)) : {}),
      };
      if (hang.storeys && hang.all) provenForAll.add(diag);
      // RM1.6b: a clearance of 0 asks nothing of the ruleset: the leaf meets the piece itself.
      out.push(clr > 0 && !barrier ? cite(rules, "swingClearanceMm", diag) : diag);
      if (barrier) continue;
      // The pair was found first: the door's other leaf can meet a column that is no part of it.
      const other = swings[i + 1];
      if (otherDoor !== null && other?.d === d) {
        const beside = onColumns[i + 1]!;
        if (beside.length > 0) {
          const ids = beside.map((p) => `\`${p.column.id}\``).join(", ");
          const { cause: what, clearanceOnly: misses } = obstruction(other.s, [], beside);
          const more: Diagnostic = {
            severity: "warning",
            code: "W_SWING_OBSTRUCTED",
            ...at(d),
            message: `${misses ? "Door swing clearance" : "Door swing is obstructed"} — ${what}.`,
            hints: [
              `Move the door along its wall: its other leaf meets ${beside.length === 1 ? "column" : "columns"} ${ids}, and whether a column can move is not in the plan.`,
            ],
          };
          additionalSwingFindings.add(more);
          out.push(clr > 0 ? cite(rules, "swingClearanceMm", more) : more);
        }
        continue;
      }
      if (posts.length === 0 || extra.stop) continue;
      const pair = collision(i, true) ?? (swings[i + 1]?.d === d && !extra.stop ? collision(i + 1, true) : null);
      if (pair) {
        // The remedies above were checked against both causes. Never offer the same edit twice.
        const clash: Diagnostic = {
          severity: "warning",
          code: "W_SWING_OBSTRUCTED",
          ...at(d, undefined, pair.door.id),
          message: `Door swing is obstructed — ${pair.cause}.`,
          hints: [`Move one of the two doors. The door whose swing it meets is \`${pair.door.id}\`.`],
        };
        additionalSwingFindings.add(clash);
        out.push(clr > 0 ? cite(rules, "swingClearanceMm", clash) : clash);
      }
    }
    if (swings.length > 0) standing.file();
    if (swings.length > 0) barriers.file();
    for (const stop of footprints.refused) ctx.skip(stop === "budget" ? "furniture-budget" : stop);
    return out;
  },
};

/** What is said of a change that ends the finding on this storey and leaves another storey its own. */
const HERE_ONLY = " (this clears it on this storey only)";

/** What is said of a change that is clean alone and does not go with one offered before it. */
const notTogether = (door: string): string =>
  `not together with the change offered for ${door}: change one of the two, then check the plan again.`;

/** What a hint says when no other hinge or swing side came out clean: that none was found, only where each was
 *  tried, or why they were not. */
function noHangingFound(door: string, double: boolean, hang: HangingRemedies, bare: LeaflessRemedy): string {
  // Where the statement draws doors on several storeys, the one in the way may stand on another.
  const where = hang.storeys ? " on any storey its statement draws a door on" : "";
  const sides = double ? "`swing`" : "`hinge` or `swing`";
  // What was not checked, in one list with the kinds when no kind came out clean either.
  // A curved wall takes no kind that slides, so there the kinds are not spoken of.
  const noKind = bare.change !== undefined || bare.curved === true;
  const changes = noKind ? sides : double ? "`swing` or kind of door" : "`hinge`, `swing` or kind of door";
  const short = "the check ran out of steps (see the lint coverage report)";
  if (hang.unchecked) return `Not every other ${changes} was checked for ${door}: ${short}.`;
  // A kind that was not tried is not spoken of.
  const kinds = bare.pocketOnly ? "A `pocket` door" : "A `pocket` or `sliding` door";
  const clash = hang.clash ?? bare.clash;
  if (clash) {
    // Clean alone: never "none was found".
    const what = hang.clash ? `Another ${sides}` : kinds;
    return `${what} clears this for ${door}, but ${notTogether(clash)}`;
  }
  if (bare.unchecked)
    return `No other ${sides} for ${door} was found that clears this without a new warning${where}. ${kinds} was not checked: ${short}.`;
  return `No other ${sides} for ${door}${noKind || bare.pocketOnly ? "" : ", nor a `sliding` door,"} was found that clears this without a new warning${where}.`;
}

/** What a bypass door is called in a message. */
export const bypassName = (kind: string | undefined): string =>
  kind === "sliding" ? "a sliding door" : "a glazed sliding door";

/**
 * The widest leaf strictly narrower than `d`'s own whose RECOMPUTED swing `clears` proves
 * clear, or `null` when no narrower leaf would.
 *
 * Only widths the author can actually get are candidates: on a `grid` the resolver snaps a
 * door's width to the module (`door.ts`), so a quoted 849 mm on `grid 50` would resolve to
 * 850 and not clear; the candidates are the grid's multiples (whole millimetres without
 * one). Narrowing keeps the door's `at`, so the hinge moves toward it by half the change;
 * the recomputed `doorSwing` accounts for that exactly, where `gap − radius − clearance` did
 * not. A narrower leaf's quarter-disc lies inside the wider one's (the radius shrinks by Δ
 * while the hinge moves Δ/2 along the closed leaf, and the cone's vectors sum inside the
 * cone), and so does its disc grown by the swing clearance (radius `r − Δ + c` about a hinge
 * Δ/2 away, inside `r + c`). {@link swingsCollideAsIndependent} decides exactly on those
 * shapes, so a leaf nested in one clear of every other swing is clear of them too: being
 * clear is monotone in the width and a bisection finds the widest (`test/swing-exact.test.ts`
 * checks it against every width). That is why the caller does not grant the double-door
 * exemption here: with it, a narrowed leaf that happens to share a latch with a third door
 * is clear at that one width while the widths around it collide, and the bisection could
 * quote it. With positive clearance, the gap from a piece to the sector cannot decrease
 * as the sector shrinks. The zero-clearance furniture test retains its original heuristic.
 * The width returned is one that was TESTED,
 * never an extrapolation, and every narrower one is nested inside it — which is what the
 * hint's "or less" rests on.
 */
export function widestClearingWidth(
  d: DoorLike,
  grid: number,
  clears: (s: DoorSwing | null) => boolean,
): number | null {
  // A door that writes `leaf` narrows that, in whole millimetres: it never goes to the grid.
  const own = d.leaf !== undefined;
  const step = grid > 0 && !own ? grid : 1;
  const ok = (k: number): boolean => clears(doorSwing(own ? { ...d, leaf: k } : { ...d, width: k * step }));
  let lo = 1;
  let hi = Math.ceil((d.leaf ?? d.width) / step) - 1;
  if (hi < lo || !ok(lo)) return null;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ok(mid)) lo = mid;
    else hi = mid - 1;
  }
  return lo * step;
}

/** The sizes that have to come down with a door narrowed to `to`, its `leaf` where it writes one, else its `width`. */
const narrowedSizes = (d: RDoor, to: number): string =>
  sizesToMatch(d, d.leaf === undefined ? { width: to } : { leaf: to });

/** The sizes of a swinging leaf that `d` writes, quoted: no kind without one takes them. */
const sizeWords = (d: RDoor): string[] => [
  ...(d.leaf !== undefined ? ["`leaf`"] : []),
  ...(d.clearOpening !== undefined ? ["`clear opening`"] : []),
];

/** `a`, `a or b`, `a, b or c`. */
const orList = (words: readonly string[]): string =>
  words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} or ${words[words.length - 1]}`;

/** What a hint says to narrow a door's leaf to: its `width`, or its own `leaf` where it writes one. */
const narrowTold = (d: RDoor, to: number): string =>
  `Narrow the door${d.leaf === undefined ? "" : "'s `leaf`"} to ${mm(to)} mm or less${narrowedSizes(d, to)}`;

/** What the author would write instead: a clause of the door's own statement, as it is WRITTEN (a mirrored
 *  `place` draws the opposite `swing`), or the kind of a door with no swinging leaf. */
interface DoorChange {
  hinge?: RDoor["hinge"];
  swing?: RDoor["swing"];
  width?: number;
  kind?: "sliding" | "pocket" | "double";
  slide?: "left" | "right";
}

/** The steps one pair of leaves, or a leaf and a piece, costs to compare in full once near each other
 *  (2 to 4 microseconds against the 140 ns a step is calibrated to). A count. */
const NEAR_STEPS = 28;

/** The hinge and swing changes a hint may name, simplest first, and what to write for each. */
interface HangingRemedies {
  hinge: boolean;
  swing: boolean;
  both: boolean;
  /** The other `hinge`, and the other `swing` as written. */
  toHinge: RDoor["hinge"];
  toSwing: RDoor["swing"];
  /** Set when one of them was not checked: `false` above then says nothing about it. */
  unchecked?: true;
  /** The door, as a message names it, whose own offered change one of them does not go with ({@link DoorChanges}). */
  clash?: string;
  /** Set when the statement draws doors on other storeys too: each was read with the change. */
  storeys?: true;
  /** Set when each change named ends the finding on this storey and leaves another storey its own. */
  hereOnly?: true;
  /** Set when the other hinge leaves no door the statement draws obstructed, on any storey. */
  all?: true;
}

/** A door with no swinging leaf, when one is clean; `unchecked` when a kind was not checked, `curved` when the
 *  wall is not straight and none was tried. */
interface LeaflessRemedy {
  curved?: true;
  /** Set when one panel of a sliding door would leave too little to pass, so only `pocket` was tried. */
  pocketOnly?: true;
  change?: DoorChange;
  unchecked?: true;
  clash?: string;
}

/** The one place `W_SWING_OBSTRUCTED`, `W_LEAF_ACROSS_DOORWAY` and `W_LEAF_TOO_WIDE` ask whether a door is clean once changed.
 *  What it answers yes to is offered, and a later door is offered only what goes with everything offered before it
 *  (card RM9.581): each change is tried on the plan as it is, and two that are clean alone can meet once both are made. */
interface DoorChanges {
  /** The other jamb and the other side of the wall; both together only when neither alone is clean. A change must
   *  end the finding asked about: `d`'s obstructed swing, or its leaf across `doorway` when one is given. */
  hanging(d: RDoor, doorway?: RDoor): HangingRemedies;
  /** `pocket` where the wall has room for the panel, else `sliding`, else none. */
  leafless(d: RDoor, doorway?: RDoor): LeaflessRemedy;
  /** Is the door clean at this width, on every storey its statement draws a door on or only `here`? */
  narrowed(d: RDoor, width: number): { on: "every" | "here" | false; clash?: string };
  /** Does a pair of leaves `width` wide bring none of the doors `d`'s statement draws a new finding? Not offered yet. */
  paired(d: RDoor, width: number): { clean: boolean; clash?: string };
  /** `change` is named in a hint about `d`. */
  offer(d: RDoor, change: DoorChange): void;
  /** Every door `d`'s statement draws, by storey. */
  groups(d: RDoor): readonly DoorGroup[] | Short;
}

/** What a change that brings no new finding leaves of the old ones: the doors whose swing is still obstructed,
 *  and the doorways each door's leaf still parks across. */
interface Remaining {
  obstructed: Set<RDoor>;
  across: Map<RDoor, Set<RDoor>>;
}

/** The steps making one changed door and its leaves costs. A count. */
const REHANG_STEPS = 4;

/** The doors one statement draws on one storey, and that storey. */
interface DoorGroup {
  ctx: LintContext;
  doors: readonly RDoor[];
}

/** One storey's doors, read once for every change tried on them. */
interface StoreyDoors {
  group(key: string | RDoor): readonly RDoor[] | undefined;
  /** Try `change` on doors of one statement: what it leaves, or `false` when it brings a new finding. Every read is
   *  taken off `allowance`. */
  tryOn(group: readonly RDoor[], change: DoorChange, allowance: StoreyAllowance): Remaining | false | "budget";
  /** The doors of every other statement near enough to one of `key`'s for a changed leaf of either to matter. */
  near(key: string | RDoor, allowance: StoreyAllowance): ReadonlyMap<string | RDoor, readonly RDoor[]> | "budget";
  /** Once `key`'s doors have `change` and `others` theirs, does a leaf of one meet a leaf of the other or park across
   *  its doorway, where it does not with one of the two changes made alone? The first door of `others` that does, or null. */
  meeting(
    key: string | RDoor,
    change: DoorChange,
    others: readonly RDoor[],
    theirs: DoorChange,
    allowance: StoreyAllowance,
  ): RDoor | null | "budget";
}

/** The steps the checks of one storey's doors take, and the statements a count cut short there: not tried again. */
interface DoorPurse {
  allowance: StoreyAllowance;
  cut: Set<string | RDoor>;
}

/** One storey in a `lint()` run: what was answered of its doors, and its own steps. Whichever storey asks, the
 *  storey that is READ pays, so none runs short for the others (card RM9.551). */
interface StoreyRun {
  /** By statement and change. */
  answers: Map<string | RDoor, Map<string, Remaining | false>>;
  /** The two rules that ask for another hanging share one; the pair of leaves has its own. */
  hang: DoorPurse;
  pair: DoorPurse;
  /** Its doors, read for another storey's hint ({@link storeyOf}). */
  doors?: StoreyDoors;
}

/** The storey a count ran short on, and which, when a rule must say so for itself. */
interface Short {
  on: ResolvedPlan;
  reasons: Array<"hint-budget" | "plan-budget">;
}

/** What a change leaves, over every storey the statement draws a door on: the storeys where a door of it is still
 *  obstructed or still parks across a doorway. */
interface Everywhere {
  obstructed: Set<ResolvedPlan>;
  across: Set<ResolvedPlan>;
}

/** What one `lint()` run has found out about its door statements: a statement drawn on ten storeys is read once on
 *  each, not once for every storey that asks. Keyed by the run's own work counters, as the redrawn stairs are. */
interface DoorRun {
  storeys: Map<ResolvedPlan, StoreyRun>;
  /** By statement and change: the one answer for all its storeys, whichever asked first. */
  everywhere: Map<string | RDoor, Map<string, Everywhere | false | Short>>;
  /** Do a statement's doors, on every storey, fit their walls at a width ({@link pairWidths})? */
  fits: Map<string | RDoor, Map<number, boolean | Short>>;
  /** What the hints name so far on any storey, by statement, each change once. */
  offers: Map<string | RDoor, Map<string, DoorChange>>;
  /** By statement and change: the door of an earlier offer it does not go with. */
  clashes: Map<string | RDoor, Map<string, RDoor>>;
  /** By storey, statement and change: how many of a near statement's offers it was read against. */
  joint: Map<ResolvedPlan, Map<string | RDoor, Map<string, Map<string | RDoor, number>>>>;
}
const RUNS = new WeakMap<object, DoorRun>();
function runOf(ctx: LintContext): DoorRun {
  const run = RUNS.get(ctx.work) ?? {
    storeys: new Map(),
    everywhere: new Map(),
    fits: new Map(),
    offers: new Map(),
    clashes: new Map(),
    joint: new Map(),
  };
  RUNS.set(ctx.work, run);
  return run;
}
function storeyRun(run: DoorRun, { ir, building }: LintContext): StoreyRun {
  const purse = (): DoorPurse => ({ allowance: pairAllowance(building.planSteps), cut: new Set() });
  const s = run.storeys.get(ir) ?? { answers: new Map(), hang: purse(), pair: purse() };
  run.storeys.set(ir, s);
  return s;
}

/** Why a check of `at`'s doors was cut short. A storey's columns have a count of their own, which only that
 *  storey's rules report. */
function shortOn(at: LintContext, { allowance }: DoorPurse): Short {
  return {
    on: at.ir,
    reasons: [...allowance.refused].map((stop) => (stop === "budget" ? "hint-budget" : stop)),
  };
}
/** File, for the storey that asked, that a change was not checked. */
function fileShort(ctx: LintContext, { on, reasons }: Short): void {
  for (const reason of reasons) ctx.skip(reason);
  if (reasons.length === 0 && on !== ctx.ir) ctx.skip("hint-budget");
}

/** The entry of `m` under `k`, made when there is none. */
function entryOf<K, L, V>(m: Map<K, Map<L, V>>, k: K): Map<L, V> {
  const e = m.get(k) ?? new Map<L, V>();
  m.set(k, e);
  return e;
}

/** What reading another storey costs before a door of it is changed: its elements and wall openings are gone
 *  through, and every room is asked about each door's two sides. */
const storeyReads = ({ ir, doors, rooms, openings }: LintContext): number =>
  4 * ir.elements.length + 2 * (doors.length + openings.length) * rooms.length;

const CHANGES = new WeakMap<LintContext, DoorChanges>();

/** The swing as WRITTEN: `door.transform` flips `swing` under a reflecting frame, so a mirrored instance's
 *  plan-space swing is the opposite of its source clause. The same step takes a written one to the plan. */
function throughFrame(ctx: LintContext, d: RDoor, swing: RDoor["swing"]): RDoor["swing"] {
  const g = ctx.frameOf(d);
  return g !== null && det(g) < 0 ? (swing === "in" ? "out" : "in") : swing;
}

const nameOf = (c: DoorChange): string => [c.hinge, c.swing, c.width, c.kind, c.slide].join("|");

const keyOf = (d: RDoor): string | RDoor => doorStatement(d) ?? d;

/**
 * What would a changed door raise (card RM9.552)? One check for both rules, so that neither recommends what the
 * other reports. Each reading is held against the door as it is today, so a warning the plan already has is never
 * taken for a new one. A change is clean when it ends the finding asked about and
 *
 *  - no leaf it leaves newly meets furniture, a column, another door's swing or a stair;
 *  - no such leaf newly parks across another doorway;
 *  - no other door's leaf is newly reported across this doorway (a pair whose swings collide is
 *    `W_SWING_OBSTRUCTED`'s alone, so moving one leaf away can uncover the other);
 *  - a deeper clear floor asked inside an exit (the pull side, under `accessibility-advisory`) is clear too;
 *  - a door that shares its latch jamb with another (two leaves written by hand, {@link isDoubleDoorPair}) still
 *    does: once parted, the two are doors with no pier between them, which is `W_OPENING_OVERLAP`;
 *  - no declared `clear` zone of a piece that has its depth today is cut short by a leaf;
 *  - and a pocket panel has its run of wall.
 *
 * It must also go with every change offered before it in the run, whichever door and rule that was for: with both
 * made, no leaf of the two doors meets the other's or parks across its doorway. What else a change is read against
 * (pieces, columns, stairs, clear space) stays where it is, so two doors at a time are all there is to compare.
 *
 * One statement can draw many doors (a loop, a component placed twice), and an edit changes them all: they are
 * tried together, and the answer is kept per statement. A statement that draws doors on other storeys too is
 * tried on each of them against what stands there: the first storey the change is not clean on ends it. A change
 * past a count has no answer.
 *
 * Every read is taken off an allowance before it is made ({@link pairAllowance}), and it is the allowance of the
 * storey that is read ({@link StoreyRun}), whichever storey asks. Past it nothing more is offered for the
 * statement on any storey, and the rule files `hint-budget` (`plan-budget` when the plan's total was short). The
 * two rules share one allowance; the pair of leaves (`purse`) takes nothing from theirs.
 */
function doorChanges(ctx: LintContext, purse: "hang" | "pair" = "hang"): DoorChanges {
  const made = purse === "hang" ? CHANGES.get(ctx) : undefined;
  if (made) return made;
  const run = runOf(ctx);
  const here = storeyDoors(ctx);

  /** The other storeys `d`'s statement draws a door on. */
  const elsewhere = (d: RDoor): LintContext[] => {
    const levels = ctx.building.sharedDoors?.get(doorStatement(d) ?? "") ?? [];
    return levels.flatMap((level) => (level === ctx.ir.level ? [] : (storeyOf(ctx, level) ?? [])));
  };

  /** The doors of storey `at`, or undefined when its count is short of reading them. */
  const doorsOf = (at: LintContext, storey: StoreyRun): StoreyDoors | undefined => {
    if (at === ctx) return here;
    if (!storey.doors && storey[purse].allowance.take(pairReads(storeyReads(at)))) storey.doors = storeyDoors(at);
    return storey.doors;
  };

  /** What `change` leaves on the doors `d`'s statement draws on one storey, from the run's answers or tried now. */
  const leftOn = (at: LintContext, d: RDoor, change: DoorChange): Remaining | false | Short => {
    const k = keyOf(d);
    const storey = storeyRun(run, at);
    const known = entryOf(storey.answers, k);
    const name = nameOf(change);
    const answer = known.get(name);
    if (answer !== undefined) return answer;
    const { allowance, cut } = storey[purse];
    // Past the count nothing is made ready for a check that cannot be paid for.
    if (allowance.refused.size > 0 || cut.has(k)) return shortOn(at, storey[purse]);
    const read = doorsOf(at, storey);
    const left = read ? read.tryOn(read.group(k) ?? [d], change, allowance) : "budget";
    if (left === "budget") {
      cut.add(k);
      return shortOn(at, storey[purse]);
    }
    known.set(name, left);
    return left;
  };
  /** What `change` leaves over every storey `d`'s statement draws a door on; `false` when it brings a new finding on
   *  any of them. This storey is read first. */
  const leftEverywhere = (d: RDoor, change: DoorChange): Everywhere | false | Short => {
    const known = entryOf(run.everywhere, keyOf(d));
    const name = nameOf(change);
    const read = (): Everywhere | false | Short => {
      const all: Everywhere = { obstructed: new Set(), across: new Set() };
      for (const at of [ctx, ...elsewhere(d)]) {
        const left = leftOn(at, d, change);
        if (left === false || "reasons" in left) return left;
        if (left.obstructed.size > 0) all.obstructed.add(at.ir);
        if (left.across.size > 0) all.across.add(at.ir);
      }
      return all;
    };
    const all = known.get(name) ?? read();
    known.set(name, all);
    if (all !== false && "reasons" in all) fileShort(ctx, all);
    return all;
  };
  /** The door of an offer `change` does not go with, on any storey `d`'s statement draws a door on, or null. Only
   *  the offers of doors near by are read, each once whichever door of the statement asks. */
  const clashOf = (d: RDoor, change: DoorChange): RDoor | null | Short => {
    const k = keyOf(d);
    const name = nameOf(change);
    const clashes = entryOf(run.clashes, k);
    const known = clashes.get(name);
    if (known) return known;
    if (run.offers.size - (run.offers.has(k) ? 1 : 0) === 0) return null;
    for (const at of [ctx, ...elsewhere(d)]) {
      const storey = storeyRun(run, at);
      const { allowance } = storey[purse];
      const read = doorsOf(at, storey);
      const near = read ? read.near(k, allowance) : "budget";
      if (!read || near === "budget") return shortOn(at, storey[purse]);
      const seen = entryOf(entryOf(run.joint, at.ir), k);
      const upTo = seen.get(name) ?? new Map<string | RDoor, number>();
      seen.set(name, upTo);
      for (const [other, doors] of near) {
        const offers = run.offers.get(other);
        if (!offers || offers.size === upTo.get(other)) continue;
        for (const theirs of [...offers.values()].slice(upTo.get(other) ?? 0)) {
          const met = read.meeting(k, change, doors, theirs, allowance);
          if (met === "budget") return shortOn(at, storey[purse]);
          if (met) {
            clashes.set(name, met);
            return met;
          }
        }
        upTo.set(other, offers.size);
      }
    }
    return null;
  };
  const offer = (d: RDoor, change: DoorChange): void => {
    const offers = entryOf(run.offers, keyOf(d));
    if (!offers.has(nameOf(change))) offers.set(nameOf(change), change);
  };

  /** Reads answers, keeping why one was not given. */
  const asking = (d: RDoor, doorway?: RDoor) => {
    const seen: { unchecked?: true; clash?: string } = {};
    /** Does the change end the finding for `d`: with the other storeys clean of it too (`every`), or on this one
     *  only (`here`)? `all` when no door the statement draws is left with it. */
    const ends = (change: DoorChange): { on: "every" | "here" | false; all: boolean } => {
      const none = { on: false, all: false } as const;
      const all = leftEverywhere(d, change);
      if (all === false) return none;
      if ("reasons" in all) {
        seen.unchecked = true;
        return none;
      }
      const mine = leftOn(ctx, d, change) as Remaining;
      if (doorway ? mine.across.get(d)?.has(doorway) : mine.obstructed.has(d)) return none;
      const clash = clashOf(d, change);
      if (clash !== null) {
        if ("reasons" in clash) {
          fileShort(ctx, clash);
          seen.unchecked = true;
        } else seen.clash ??= openingName(ctx, clash);
        return none;
      }
      const still = doorway ? all.across : all.obstructed;
      return { on: still.size > (still.has(ctx.ir) ? 1 : 0) ? "here" : "every", all: still.size === 0 };
    };
    return { seen, ends };
  };

  const changes: DoorChanges = {
    hanging(d, doorway) {
      const { seen, ends } = asking(d, doorway);
      const toHinge = d.hinge === "left" ? "right" : "left";
      const toSwing = throughFrame(ctx, d, d.swing) === "in" ? "out" : "in";
      // A `double` door has a leaf on each jamb, so it has no other jamb to hang one on.
      const single = d.doorKind !== "double";
      const hinge = single ? ends({ hinge: toHinge }) : null;
      const swing = ends({ swing: toSwing }).on;
      const flip = hinge?.on ?? false;
      const both = single && flip !== "every" && swing !== "every" && ends({ hinge: toHinge, swing: toSwing }).on;
      // One that leaves another storey its warning is named only where no other clears them all.
      const every = [flip, swing, both].includes("every");
      const named = (on: "every" | "here" | false): boolean => (every ? on === "every" : on !== false);
      const names = { hinge: named(flip), swing: named(swing), both: named(both) && !named(flip) && !named(swing) };
      if (names.hinge) offer(d, { hinge: toHinge });
      if (names.swing) offer(d, { swing: toSwing });
      if (names.both) offer(d, { hinge: toHinge, swing: toSwing });
      return {
        ...names,
        toHinge,
        toSwing,
        ...seen,
        ...(ctx.building.sharedDoors?.has(doorStatement(d) ?? "") ? { storeys: true } : {}),
        ...(every || !(flip || swing || both) ? {} : { hereOnly: true }),
        ...(hinge?.all ? { all: true } : {}),
      };
    },
    leafless(d, doorway) {
      // A panel that slides needs a straight wall (`E_DOOR_KIND_CURVED`).
      if (!d.host || d.host.arc) return { curved: true };
      const { seen, ends } = asking(d, doorway);
      const slides = slidesClear(d.width, ctx.rules);
      const tries: DoorChange[] = [
        { kind: "pocket", slide: "left" },
        { kind: "pocket", slide: "right" },
        // Half of a sliding door stays shut, so a doorway this narrow would only trade one warning for another.
        ...(slides ? [{ kind: "sliding" } as const] : []),
      ];
      const change = tries.find((c) => ends(c).on !== false);
      if (!change) return slides ? seen : { ...seen, pocketOnly: true };
      offer(d, change);
      return { change };
    },
    narrowed(d, width) {
      const { seen, ends } = asking(d);
      const { on } = ends({ width });
      if (on) offer(d, { width });
      return { on, ...(seen.clash ? { clash: seen.clash } : {}) };
    },
    paired(d, width) {
      if (d.host?.arc && !jambsFit(d.host.arc, width, d.host.thickness, d.jambs)) return { clean: false };
      const change: DoorChange = { kind: "double", width };
      const left = leftEverywhere(d, change);
      if (left === false || "reasons" in left) return { clean: false };
      const clash = clashOf(d, change);
      if (clash === null) return { clean: true };
      if (!("reasons" in clash)) return { clean: false, clash: openingName(ctx, clash) };
      fileShort(ctx, clash);
      return { clean: false };
    },
    offer,
    groups(d) {
      const k = keyOf(d);
      const groups: DoorGroup[] = [{ ctx, doors: here.group(k) ?? [d] }];
      for (const at of elsewhere(d)) {
        const storey = storeyRun(run, at);
        // The answers may have been the storey's own to ask, so the doors are looked for, not taken from what was read.
        if (!storey.doors && !storey[purse].allowance.take(pairReads(at.doors.length)))
          return shortOn(at, storey[purse]);
        groups.push({ ctx: at, doors: storey.doors?.group(k) ?? at.doors.filter((e) => keyOf(e) === k) });
      }
      return groups;
    },
  };
  if (purse === "hang") CHANGES.set(ctx, changes);
  return changes;
}

/** The doors of one storey and what stands round them, for {@link doorChanges}. */
function storeyDoors(ctx: LintContext): StoreyDoors {
  const { doors, furniture, rules, rooms, roomRects } = ctx;
  const clr = rules.swingClearanceMm;
  const depth = rules.doorwayLandingMm;
  const standing = leafColumns(ctx);
  const barriers = leafBarriers(ctx);
  const edgeOf = edgesByDoor(ctx);
  const roomIds = new Set(rooms.map((r) => r.id));
  const rects = furniture.map(rectOf);
  const besideLeaf = (s: DoorSwing): RFurniture[] =>
    furniture.filter((_, i) => distPointToRect(s.hinge, rects[i]!) <= s.radius + clr + VERTEX_EPS);
  /** What {@link leafMeets} costs for these pieces: an outline is read edge by edge. */
  const leafSteps = (pieces: readonly RFurniture[]): number =>
    pieces.reduce((n, f) => n + NEAR_STEPS + 12 * (f.poly?.length ?? 0), 0);
  const leafMeets = (s: DoorSwing, f: RFurniture): boolean =>
    sectorIntersectsRect(s, rectOf(f), clr) && (!f.poly || swingMeetsPolygon(s, f.poly, clr));
  // The edges read to find a door's exit, where a ruleset asks two depths of one ({@link exitNewlyBlocked}).
  const exits =
    rules.exitApproachMm !== null && (rules.exitApproachPullMm ?? rules.exitApproachMm) !== rules.exitApproachMm
      ? ctx.access().edges.length
      : 0;
  const leaves = new Map(doors.map((d) => [d, doorLeaves(d)] as const));
  const groups = new Map<string | RDoor, RDoor[]>();
  for (const d of doors) {
    const k = keyOf(d);
    const g = groups.get(k);
    if (g) g.push(d);
    else groups.set(k, [d]);
  }

  /** Does `W_LEAF_ACROSS_DOORWAY` report a leaf of `a` across `b`'s doorway? */
  const across = (a: RDoor, as: readonly DoorSwing[], b: RDoor, bs: readonly DoorSwing[]): boolean => {
    const ea = edgeOf.get(a.id);
    const eb = edgeOf.get(b.id);
    if (!ea || !eb || !spanAxis(a, depth) || !sameStanding(a, b)) return false;
    return as.some((s) => {
      const hit = leafOverApproach(s, b, depth);
      return (
        hit !== null &&
        hit.free < Math.min(b.width, rules.minDoorWidthMm) &&
        !bs.some((o) => swingsCollide(s, o, clr)) &&
        roomParkedIn(ea, eb, hit.mid, roomRects, roomIds) !== undefined
      );
    });
  };

  // A mixed cut can put a hinge farther than half the nominal width
  // from the centre. Leave those pairs to the metered exact test.
  const meets = (a: RDoor, r: number, b: RDoor, t: number): boolean =>
    Math.hypot(a.at.x - b.at.x, a.at.y - b.at.y) <= r + t ||
    !!(a.host && mixedJambs.has(a.host)) ||
    !!(b.host && mixedJambs.has(b.host));

  const collide = (as: readonly DoorSwing[], bs: readonly DoorSwing[]): boolean =>
    as.some((s) => bs.some((t) => swingsCollide(s, t, clr)));

  const obstructions = new Map<RDoor, boolean>();
  /** Does a leaf of the door as it is meet a piece, a column, a wall or a sliding door? */
  const obstructedNow = (d: RDoor, allowance: StoreyAllowance): boolean | "budget" => {
    const known = obstructions.get(d);
    if (known !== undefined) return known;
    const own = leaves.get(d)!;
    if (!allowance.take(NEAR_STEPS * own.length + pairReads(8 * own.length * rects.length))) return "budget";
    let met = false;
    for (const s of own) {
      const beside = d.on ? [] : besideLeaf(s);
      if (!allowance.take(leafSteps(beside))) return "budget";
      met ||= beside.some((f) => leafMeets(s, f));
      if (met) break;
      if (standing.clears(s.hinge, s.radius, 1)(s) && barriers.clears(d, s)) continue;
      if (standing.short() || barriers.short()) return "budget";
      met = true;
    }
    obstructions.set(d, met);
    return met;
  };

  // The zones `W_FURN_CLEAR_FRONT` and `W_FURN_CLEAR_SIDES` read, and what each measures against as it is.
  const zones = furniture.flatMap((f) =>
    CLEAR_ZONES.flatMap((zone) => {
      const depthMm = f._clear?.[zone];
      if (depthMm === undefined) return [];
      // Short of its depth, in this world; `undefined` when the steps ran out.
      const read = (world: DeclaredWorld, allowance: StoreyAllowance): boolean | undefined => {
        const m = measureClear(f, zone, depthMm, world, allowance, allowance);
        return m && !m.columnsOmitted ? m.measured < depthMm : undefined;
      };
      return [{ read, short: undefined as boolean | undefined }];
    }),
  );
  for (const f of furniture)
    for (const corner of clearCorners(f))
      zones.push({
        read: (world, allowance) => {
          const m = measureCorner(corner, f, world, allowance);
          return m ? m.short > 0 : undefined;
        },
        short: undefined,
      });
  let world: ReturnType<typeof clearWorldOf> | undefined;
  /** Do these leaves cut short a declared clear zone that has its depth today? */
  const clearNewlyShort = (door: RDoor, mine: readonly DoorSwing[], allowance: StoreyAllowance): boolean | "budget" => {
    const alone = { furniture: [], segments: [], columns: [], swings: mine.map((swing) => ({ door, swing })) };
    for (const z of zones) {
      const cut = z.read(alone, allowance);
      if (cut === undefined) return "budget";
      if (!cut) continue;
      if (z.short === undefined) {
        world ??= clearWorldOf(furniture, ctx.ir.walls, doors, ctx.columns);
        z.short = z.read(world, allowance);
        if (z.short === undefined) return "budget";
      }
      if (!z.short) return true;
    }
    return false;
  };

  /** Does `d` so changed bring no finding it does not have today? What stays of its own is written to `left`. */
  const harmless = (
    d: RDoor,
    now: ReadonlyMap<RDoor, { alt: RDoor; leaves: DoorSwing[] }>,
    left: Remaining,
    allowance: StoreyAllowance,
  ): boolean | "budget" => {
    const { alt, leaves: mine } = now.get(d)!;
    if (alt.doorKind === "pocket") {
      if (!allowance.take(pairReads(ctx.ir.walls.length + 4 * ctx.wallOpenings.length))) return "budget";
      if (!pocketFits(ctx, alt)) return false;
    }
    // Each door is read once for each leaf, and each piece.
    if (!allowance.take(pairReads(4 * (mine.length + 1) * doors.length + 8 * mine.length * rects.length)))
      return "budget";
    const near: RDoor[] = [];
    let theirLeaves = 0;
    for (const o of doors) {
      if (o === d) continue;
      const theirs = leaves.get(o)!;
      // As far as a leaf of either can reach the other's leaf or its approach.
      const reach = depth + (d.host?.thickness ?? 0) + (o.host?.thickness ?? 0) + clr;
      if (theirs.length + mine.length > 0 && meets(d, 1.5 * d.width + reach, o, 1.5 * o.width)) {
        near.push(o);
        theirLeaves += Math.max(1, theirs.length);
      }
    }
    const pieces = alt.on
      ? []
      : furniture.filter((_, i) =>
          mine.some((s) => distPointToRect(s.hinge, rects[i]!) <= s.radius + clr + VERTEX_EPS),
        );
    if (!allowance.take(mine.length * leafSteps(pieces) + NEAR_STEPS * (2 + mine.length) * theirLeaves))
      return "budget";
    let obstructed = mine.some((s) => pieces.some((f) => leafMeets(s, f)));
    for (const s of mine) {
      if (obstructed) break;
      if (standing.clears(s.hinge, s.radius, 1)(s) && barriers.clears(alt, s)) continue;
      if (standing.short() || barriers.short()) return "budget";
      obstructed = true;
    }
    if (obstructed) {
      const already = obstructedNow(d, allowance);
      if (already !== true) return already;
    }
    const still = new Set<RDoor>();
    const old = leaves.get(d)!;
    const latch = doorSwing(d);
    const newLatch = doorSwing(alt);
    for (const o of near) {
      const were = leaves.get(o)!;
      const theirs = now.get(o)?.leaves ?? were;
      const other = now.get(o)?.alt ?? o;
      const beside = doorSwing(o);
      if (latch && beside && isDoubleDoorPair(latch, beside)) {
        const newBeside = doorSwing(other);
        if (!newLatch || !newBeside || !isDoubleDoorPair(newLatch, newBeside)) return false;
      }
      const clash = sameStanding(alt, o) && collide(mine, theirs);
      const parked = across(alt, mine, other, theirs);
      const parkedOn = across(other, theirs, alt, mine);
      if (!clash && !parked && !parkedOn) continue;
      // The same three, of the two doors as they are.
      if (!allowance.take(NEAR_STEPS * (2 + old.length) * Math.max(1, were.length))) return "budget";
      if (clash && !collide(old, were)) return false;
      if (parked && !across(d, old, o, were)) return false;
      if (parkedOn && !across(o, were, d, old)) return false;
      if (clash) obstructed = true;
      if (parked) still.add(o);
    }
    if (mine.length > 0 && ctx.verticals.length > 0) {
      if (!allowance.take(NEAR_STEPS * (mine.length + old.length) * stairReads(ctx))) return "budget";
      if (leavesSweepStair(ctx, alt, mine, old)) return false;
    }
    if (mine.length > 0 && !alt.on) {
      const shorter = clearNewlyShort(alt, mine, allowance);
      if (shorter !== false) return shorter === true ? false : shorter;
    }
    if (exits > 0) {
      // The furniture is read twice, for the door as it is and as it would be.
      if (!allowance.take(pairReads(exits + 12 * rects.length))) return "budget";
      if (exitNewlyBlocked(ctx, d, alt)) return false;
    }
    if (obstructed) left.obstructed.add(d);
    if (still.size > 0) left.across.set(d, still);
    return true;
  };

  const tryOn = (
    group: readonly RDoor[],
    change: DoorChange,
    allowance: StoreyAllowance,
  ): Remaining | false | "budget" => {
    if (!allowance.take(REHANG_STEPS * group.length)) return "budget";
    const now = new Map(
      group.map((e) => {
        const alt = changed(ctx, e, change);
        return [e, { alt, leaves: doorLeaves(alt) }] as const;
      }),
    );
    const left: Remaining = { obstructed: new Set(), across: new Map() };
    for (const e of group) {
      const answer = harmless(e, now, left, allowance);
      if (answer !== true) return answer;
    }
    return left;
  };
  const widest = doors.reduce((w, d) => Math.max(w, d.width), leastPair(ctx));
  const thickest = doors.reduce((t, d) => Math.max(t, d.host?.thickness ?? 0), 0);
  const beside = new Map<string | RDoor, ReadonlyMap<string | RDoor, readonly RDoor[]>>();
  const near: StoreyDoors["near"] = (k, allowance) => {
    const known = beside.get(k);
    if (known) return known;
    const group = groups.get(k) ?? [];
    if (!allowance.take(1 + pairReads(2 * group.length * doors.length))) return "budget";
    // As far as {@link harmless} reads two doors, each as wide as a hint may make it.
    const reach = 3 * widest + depth + 2 * thickest + clr;
    const found = new Map<string | RDoor, RDoor[]>();
    for (const o of doors) {
      if (!group.some((d) => meets(d, reach, o, 0))) continue;
      const other = keyOf(o);
      if (other === k) continue;
      const g = found.get(other);
      if (g) g.push(o);
      else found.set(other, [o]);
    }
    beside.set(k, found);
    return found;
  };
  const rehung = new Map<RDoor, Map<string, { alt: RDoor; leaves: DoorSwing[] }>>();
  const rehang = (d: RDoor, change: DoorChange) => {
    const known = entryOf(rehung, d);
    const made = known.get(nameOf(change));
    if (made) return made;
    const alt = changed(ctx, d, change);
    const next = { alt, leaves: doorLeaves(alt) };
    known.set(nameOf(change), next);
    return next;
  };
  type Hung = { alt: RDoor; leaves: readonly DoorSwing[] };
  /** What two doors so hung raise about each other: their leaves meet, and either's parks across the other. */
  const between = (a: Hung, b: Hung): boolean[] => [
    sameStanding(a.alt, b.alt) && collide(a.leaves, b.leaves),
    across(a.alt, a.leaves, b.alt, b.leaves),
    across(b.alt, b.leaves, a.alt, a.leaves),
  ];
  const meeting: StoreyDoors["meeting"] = (k, change, others, theirs, allowance) => {
    const group = groups.get(k) ?? [];
    if (!allowance.take(pairReads(8 * group.length * others.length))) return "budget";
    for (const o of others)
      for (const d of group) {
        const reach = depth + (d.host?.thickness ?? 0) + (o.host?.thickness ?? 0) + clr;
        const r = 1.5 * Math.max(d.width, change.width ?? 0) + reach;
        if (!meets(d, r, o, 1.5 * Math.max(o.width, theirs.width ?? 0))) continue;
        if (!allowance.take(2 * REHANG_STEPS)) return "budget";
        const [a, b] = [rehang(d, change), rehang(o, theirs)];
        const [mine, other] = [a.leaves.length, b.leaves.length];
        if (mine + other === 0) continue;
        if (!allowance.take(NEAR_STEPS * (mine * other + mine + other))) return "budget";
        const both = between(a, b);
        if (!both.includes(true)) continue;
        // One that is there with either change made alone is the plan's own already, and neither change was
        // offered to end it. One that either change ends, and that is back with both made, is a clash.
        const [d0, o0] = [d, o].map((e) => ({ alt: e, leaves: leaves.get(e)! }));
        if (!allowance.take(NEAR_STEPS * (mine + 1) * (o0!.leaves.length + 1))) return "budget";
        if (!allowance.take(NEAR_STEPS * (d0!.leaves.length + 1) * (other + 1))) return "budget";
        const [one, two] = [between(a, o0!), between(d0!, b)];
        if (both.some((met, i) => met && !(one[i] && two[i]))) return o;
      }
    return null;
  };
  return { group: (k) => groups.get(k), tryOn, near, meeting };
}

/** The least width of a pair of leaves that passes a person through one, on the plan's grid. */
function leastPair(ctx: LintContext): number {
  const grid = ctx.ir.grid > 0 ? ctx.ir.grid : 1;
  return Math.ceil((2 * passableDoorWidthMm(ctx.rules)) / grid) * grid;
}

/** `d` as it would resolve with the change written. */
function changed(ctx: LintContext, d: RDoor, c: DoorChange): RDoor {
  return {
    ...d,
    ...(c.hinge ? { hinge: c.hinge } : {}),
    ...(c.swing ? { swing: throughFrame(ctx, d, c.swing) } : {}),
    ...(c.width !== undefined ? (c.kind || d.leaf === undefined ? { width: c.width } : { leaf: c.width }) : {}),
    // Another kind is written without the sizes of this one's leaf; a narrower leaf, with what fits it.
    ...(c.kind ? { leaf: undefined } : {}),
    ...(c.kind || (c.width !== undefined && narrowedSizes(d, c.width) !== "") ? { clearOpening: undefined } : {}),
    ...(c.kind === "double" ? { doorKind: c.kind } : c.kind ? { doorKind: c.kind, slide: c.slide ?? "left" } : {}),
  };
}

/** The statement for a door with no swinging leaf, as far as the plan's facts give it: its written `id`, `head`
 *  and landing kept. `place` is its placement and `width` its width, as the hint's caller words them. */
function leaflessStatement(d: RDoor, c: DoorChange, place: string, width: string): string {
  return [
    `door ${c.kind}`,
    ...(d._idAuthored === true ? [`id=${localId(d)}`] : []),
    `${place} width ${width}`,
    ...(c.slide === "right" ? ["slide right"] : []),
    ...(d._head !== undefined ? [`head ${fmt3(d._head)}`] : []),
    ...(d.on ? [`on ${localId({ id: d.on.stair, _instance: d._instance })}.landing ${d.on.landing}`] : []),
  ].join(" ");
}

/** An id as its own source writes it: without the path of the `place` that drew it. */
const localId = (el: { id: string; _instance?: string }): string =>
  el._instance !== undefined && el.id.startsWith(`${el._instance}.`) ? el.id.slice(el._instance.length + 1) : el.id;

/** The access edge of every door and opening, by id. */
const edgesByDoor = (ctx: LintContext): Map<string, AccessEdge> =>
  new Map(ctx.access().edges.flatMap((e) => edgeIds(e).map((id) => [id, e] as const)));

/** The room both doors open onto that a leaf parks in, by the mid-point of its run in the approach. */
const roomParkedIn = (
  ea: AccessEdge,
  eb: AccessEdge,
  mid: Point,
  boxes: LintContext["roomRects"],
  known: { has(id: string): boolean },
): string | undefined => {
  const id = ea.between.find((r) => {
    const box = boxes.get(r);
    return r !== EXTERIOR_NODE && eb.between.includes(r) && box !== undefined && pointInRoomBox(mid, box);
  });
  return id !== undefined && known.has(id) ? id : undefined;
};

/** Has the wall room for this pocket door's panel, as {@link pocketRun} measures it? */
function pocketFits(ctx: LintContext, d: RDoor): boolean {
  const seg = d.host;
  if (!seg) return false;
  const openings = ctx.ir.walls.find((w) => w.id === seg.wallId)?.openings ?? [];
  return (
    pocketRunMm(d, seg, openings, d.slide === "right" ? "right" : "left") >=
    pocketRunNeed(d.width, ctx.rules.pocketRunClearanceMm)
  );
}

/** A run just shy of fitting must not read as a whole millimetre short, or as a fit. */
function pocketDeficit(need: number, have: number) {
  const gap = need - have;
  if (gap >= 1) return deficitMm(need, have);
  const short = fmt3(gap);
  return {
    required: fmtWritten(need),
    available: fmtWritten(have),
    short: short === "0" || short === "1" ? "less than 1" : short,
  };
}

/**
 * A `pocket` door with nowhere for its panel to go.
 *
 * The panel disappears into a cavity inside the host wall, so the wall must continue
 * past the slide-side jamb by at least the door's own width plus end clearance. The run
 * is measured from that jamb, along the slide direction, to the end of the HOST SEGMENT
 * (a panel does not turn a corner) — and is then truncated at the near edge of any other
 * opening that falls inside it, because a panel cannot slide through a window either.
 * That truncation is the one thing this rule does that the reference it is modelled on
 * (planscript-rust `pocket_door_wall_run`, which counts wall length alone) does not.
 *
 * The threshold is `width + max(pocketRunClearanceMm, width × 5%)` — a deliberate
 * divergence from that reference's flat `×1.05`; the reasoning is written down beside
 * `pocketRunClearanceMm` in the ruleset and in the catalog entry, not left as drift.
 *
 * Of the four remedies only ONE is carried as a machine-applicable fix — reversing the
 * slide, and only after the reversed run is recomputed and proved to satisfy. "Narrow
 * it" is a hint on principle, never a fix: rewriting the author's stated width to
 * satisfy the checker is constraint laundering, and it would walk into
 * `W_DOOR_CLEARANCE` besides.
 *
 * Skipped on a curved host — a straight cavity has no meaning there, and the resolver
 * has already refused that plan with `E_DOOR_KIND_CURVED`.
 */
export const pocketRun: LintRule = {
  name: "pocket-run",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_POCKET_RUN"],
  check(ctx: LintContext): Diagnostic[] {
    const { doors, ir, rules, at, skip } = ctx;
    const out: Diagnostic[] = [];
    for (const d of doors) {
      if (d.doorKind !== "pocket") continue;
      const seg = d.host;
      if (!seg) continue;
      if (seg.arc) {
        skip("unsupported-host-geometry");
        continue;
      }
      const wall = ir.walls.find((w) => w.id === seg.wallId);
      const openings = wall ? wall.openings : [];
      // A `slide both` pair (card RM9.144) runs a leaf of `width/2` past EACH jamb: one warning per
      // short side, naming it, and no reversal fix, since both sides are needed.
      const pair = d.slide === "both";
      const leafW = pair ? d.width / 2 : d.width;
      const need = pocketRunNeed(leafW, rules.pocketRunClearanceMm);
      for (const side of pair
        ? (["left", "right"] as const)
        : [d.slide === "right" ? ("right" as const) : ("left" as const)]) {
        const have = pocketRunMm(d, seg, openings, side);
        if (have >= need) continue;
        // Only offer the reverse when it is PROVED to work — never as a guess.
        const reversed = side === "left" ? "right" : "left";
        const reverse = pair ? 0 : pocketRunMm(d, seg, openings, reversed);
        const reverseFits = !pair && reverse >= need;
        const run = pocketDeficit(need, have);
        const move = "Or move the door along its wall (`on <wall> at <pos>`) so the pocket lands on solid wall.";
        const lengthen = "Or lengthen the wall past the jamb by the shortfall.";
        const diag: Diagnostic = {
          severity: "warning",
          code: "W_POCKET_RUN",
          ...at(d),
          message: `Pocket door has nowhere to slide${pair ? ` its ${side} leaf` : ""} — it needs ${run.required} mm of clear wall past the ${side} jamb but only ${run.available} mm is available on ${wallNamed(ctx, seg)} (${run.short} mm short).`,
          hints: pair
            ? [move, lengthen, "Or use one leaf: `slide left` or `slide right`."]
            : [
                reverseFits
                  ? `Slide it the other way — \`slide ${reversed}\` (that run is long enough).`
                  : reverse === have
                    ? `Both runs are ${run.short} mm short. The ${reversed} side cannot help because that run is no longer than the ${side} run.`
                    : `The ${side} run is ${run.short} mm short and the ${reversed} run is ${pocketDeficit(need, reverse).short} mm short.`,
                move,
                lengthen,
                "Narrowing the door is not offered as a fix: it rewrites the width you asked for to satisfy the check, and would head toward `W_DOOR_CLEARANCE`.",
              ],
          ...(reverseFits ? fixesFrom(pocketRunFix(d, reversed)) : {}),
        };
        // The ruleset's clearance is the number only where it, not the 5 % of the leaf, sets the run.
        out.push(
          rules.pocketRunClearanceMm >= leafW * POCKET_RUN_DEFAULTS.ratio
            ? cite(rules, "pocketRunClearanceMm", diag)
            : diag,
        );
      }
    }
    return out;
  },
};

/**
 * Clear wall (mm) a pocket panel has to slide into: from the `side` jamb, along the
 * host segment, to whichever comes first — the end of the segment, or the near edge of
 * another opening on the same wall. Never negative.
 *
 * Signed-projection arithmetic along the wall direction, so it is orientation-agnostic:
 * ArchLang's y-down convention (the reference is y-up) inverts nothing here, and none of
 * that project's handed outside-normal machinery is needed, because a slide direction is
 * defined along traversal — exactly as `hinge` is — not against an outward face.
 */
function pocketRunMm(
  d: RDoor,
  seg: { a: { x: number; y: number }; b: { x: number; y: number }; thickness: number },
  openings: ReadonlyArray<{ at: { x: number; y: number }; width: number }>,
  side: "left" | "right",
): number {
  const vx = seg.b.x - seg.a.x;
  const vy = seg.b.y - seg.a.y;
  const len = Math.hypot(vx, vy);
  if (len === 0) return 0;
  const ux = vx / len;
  const uy = vy / len;
  // +1 slides toward the segment's end, -1 toward its start — the same reading of
  // `left`/`right` the renderer and `hinge` use.
  const sd = side === "right" ? 1 : -1;
  const jx = d.at.x + ux * sd * (d.width / 2);
  const jy = d.at.y + uy * sd * (d.width / 2);
  const reach = (px: number, py: number): number => ((px - jx) * ux + (py - jy) * uy) * sd;
  let run = Math.max(0, sd > 0 ? reach(seg.b.x, seg.b.y) : reach(seg.a.x, seg.a.y));
  for (const o of openings) {
    // The door itself, and anything on a different segment of the same polyline.
    const perp = Math.abs((o.at.x - seg.a.x) * uy - (o.at.y - seg.a.y) * ux);
    if (perp > Math.max(seg.thickness, 1)) continue;
    const near = reach(o.at.x, o.at.y) - o.width / 2;
    if (near <= 0) continue; // behind the jamb, or the door's own opening
    run = Math.min(run, near);
  }
  return Math.max(0, run);
}

/** Door too narrow to pass comfortably. */
export const doorClearance: LintRule = {
  name: "door-clearance",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_DOOR_CLEARANCE"],
  check({ doors, rules, at }: LintContext): Diagnostic[] {
    const out: Diagnostic[] = [];
    for (const d of doors) {
      // A `double` door is passed through one leaf (ADA 2010 404.2.3), so its leaf is judged; a bypass door, one panel.
      const leaf = activeLeafWidth(d);
      if (leaf >= rules.minDoorWidthMm) continue;
      if (d.leaf !== undefined) {
        const pair = d.doorKind === "double";
        const least = (pair ? 2 : 1) * rules.minDoorWidthMm;
        out.push(
          cite(rules, "minDoorWidthMm", {
            severity: "warning",
            code: "W_DOOR_CLEARANCE",
            ...at(d),
            message: `Door has ${pair ? "two leaves, each" : "a leaf"} ${mm(leaf)} mm wide (under the ${rules.minDoorWidthMm} mm minimum nominal width)${pair ? ": a person passes through one leaf" : ""}.`,
            hints: [
              `Write \`leaf ${mm(rules.minDoorWidthMm)}\` or more${d.width < least ? `, in a \`width\` of at least ${mm(least)} mm` : ""}.`,
            ],
          }),
        );
        continue;
      }
      if (isBypass(d.doorKind)) {
        const four = opensInMiddle(d);
        out.push(
          cite(rules, "minDoorWidthMm", {
            severity: "warning",
            code: "W_DOOR_CLEARANCE",
            ...at(d),
            message: `Door is ${bypassName(d.doorKind)} that leaves ${mm(leaf)} mm to walk through (under the ${rules.minDoorWidthMm} mm minimum nominal width): ${four ? "the middle two of its four panels move" : "one panel of two moves"}.`,
            hints: [
              `Widen it to at least ${mm(2 * rules.minDoorWidthMm)} mm, ${four ? `half of it ${rules.minDoorWidthMm} mm` : `two ${rules.minDoorWidthMm} mm panels`}.`,
            ],
          }),
        );
        continue;
      }
      if (d.doorKind === "double") {
        out.push(
          cite(rules, "minDoorWidthMm", {
            severity: "warning",
            code: "W_DOOR_CLEARANCE",
            ...at(d),
            message: `Door is a double door whose leaves are each ${mm(leaf)} mm wide (under the ${rules.minDoorWidthMm} mm minimum nominal width): a person passes through one leaf.`,
            hints: [`Widen it to at least ${mm(2 * rules.minDoorWidthMm)} mm, two ${rules.minDoorWidthMm} mm leaves.`],
          }),
        );
        continue;
      }
      out.push(
        cite(rules, "minDoorWidthMm", {
          severity: "warning",
          code: "W_DOOR_CLEARANCE",
          ...at(d),
          message: `Door is ${fmtMessage(d.width)} mm wide (under the ${rules.minDoorWidthMm} mm minimum nominal width).`,
          hints: [`Widen it to at least ${rules.minDoorWidthMm} mm.`],
        }),
      );
    }
    return out;
  },
};

/**
 * A door whose jamb leaves less wall between it and a **corner** than the wall is thick.
 *
 * The drawing is not wrong — the nib is drawn and mitred into the neighbouring run. What
 * is wrong is the plan: at page scale a sliver of wall shorter than the wall's own
 * thickness stops reading as *wall continuing to the corner* and starts reading as a
 * chamfer on the corner, which is easy to mis-diagnose as a rendering defect when it is
 * the geometry the author asked for (ADR 0018).
 *
 * ## Why the threshold is the wall's own thickness
 *
 * The wall's thickness is the only length in the drawing intrinsic to the wall being
 * measured, so a rule stated in it needs no new absolute constant and is scale-free — a
 * 100 mm partition asks for a 100 mm nib and a 400 mm shell asks for 400. It is also the
 * dimension the defect is *about*: a piece of wall whose length along the run is under
 * its own across-run depth is drawn deeper than it is long, and the mitre at the corner
 * removes material from its outer face on top of that. Architecturally it is the same
 * line: the returned face of such a nib has nowhere to carry the frame and architrave a
 * door jamb is fixed to. The reference probe lands where the framing says it should — a 227 mm nib on a 250 mm wall, 23 mm short.
 *
 * {@link LintRuleset.minCornerNibRatio} scales it for a project that wants to be stricter
 * or laxer; it is one-limbed on purpose. `W_POCKET_RUN` needs its second, absolute limb
 * because it compares a wall run against the DOOR's width, which can be small enough to
 * make a pure ratio meaningless. Here both sides of the comparison belong to the same
 * wall, so there is no narrow-door pathology to guard and a second constant would be
 * invented rather than evidenced.
 *
 * ## What counts as a corner
 *
 * The host segment's run has to **end** at that point and the wall has to **go somewhere
 * else** from it. So: some other segment (this wall's next edge, or a separate wall
 * meeting it) leaves the point, and none leaves it within `COLLINEAR_TURN_RAD` (`src/corner-nib.ts`) of
 * straight on. That excludes the three shapes that are not corners and would otherwise be
 * false positives — a wall's free END (nothing to mitre into; a stub at a wall's end is a
 * different shape and, if it is worth a rule, a different rule), a redundant COLLINEAR
 * vertex, and a **tangent** arc/straight junction, where the curve hands over to the
 * straight run with no turn at all and the material simply continues. A partition teeing
 * into a wall that carries straight past it is likewise not a corner, for the same reason:
 * nothing is mitred, so nothing reads as a chamfer.
 *
 * ## On a curve
 *
 * Parallel jambs leave the shortest nib at the narrow face. Measure the arc to
 * the corner there, then convert the move back to centreline station units.
 *
 * Kind-independent: a jamb is a jamb, whether the leaf swings, slides, folds or parks
 * overhead. No machine-applicable fix is offered — every remedy rewrites a number the
 * author chose (the door's position, the wall's extent, the leaf's width), and there is no
 * second reading of the plan that satisfies the check without changing the design.
 * Deliberately scoped to doors: a window nib is a different
 * detail with no frame to hang, and widening this rule to openings needs its own evidence.
 */
export const doorNearCorner: LintRule = {
  name: "door-near-corner",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_DOOR_NEAR_CORNER"],
  check(ctx: LintContext): Diagnostic[] {
    const { ir, doors, wallSegs, rules, at } = ctx;
    const out: Diagnostic[] = [];
    for (const d of doors) {
      const seg = d.host;
      if (!seg) continue;
      const need = seg.thickness * rules.minCornerNibRatio;
      // The corners of the door's whole straight run: an in-line vertex is no corner, and the
      // run's end past it may be (`src/lint/in-line-run.ts`).
      const view = inLineRunOf(ctx, seg);
      const worst = tightestCorner(d, view.run, wallSegs, need, view.owns);
      if (!worst) continue;
      const short = shortfall(need, worst.have);
      const move =
        seg.arc && d.jambs === "parallel"
          ? Math.ceil((need - worst.have) / (1 - seg.thickness / (2 * seg.arc.r)) / (ir.grid || 1)) * (ir.grid || 1)
          : short;
      out.push(
        cite(rules, "minCornerNibRatio", {
          severity: "warning",
          code: "W_DOOR_NEAR_CORNER",
          ...at(d),
          message:
            `Door leaves too little wall at a corner — the nib between its jamb and the corner at ` +
            `(${mm(worst.corner.x)}, ${mm(worst.corner.y)}) of ${wallPhrase(seg)} should be at least ` +
            `${mm(need)} mm, the wall's own thickness, but measures ${mm(worst.have)} mm ` +
            `(${mm(short)} mm short).`,
          hints: [
            d._relation
              ? `Move the door ${mm(move)} mm further from that corner along the wall: the position in \`${relationText(d._relation)}\` is the one number to change.`
              : isDerivedWall(ir.walls, seg)
                ? `Move the door ${mm(move)} mm further from that corner along the wall: its \`at (x,y)\` is the one position to change.`
                : `Move the door ${mm(move)} mm further from that corner — \`on ${seg.wallId} at <pos>\` measures along the run, so the position is the one number to change.`,
            isDerivedWall(ir.walls, seg)
              ? "Or move the rooms so the corner moves away from the jamb: the wall is derived from them."
              : `Or lengthen wall "${seg.wallId}" past the door, so the corner moves away from the jamb instead.`,
            "Narrowing the leaf would also close the gap and is deliberately NOT offered as a fix: rewriting the width you asked for to satisfy a checker is constraint laundering, and it heads toward `W_DOOR_CLEARANCE`.",
          ],
        }),
      );
    }
    return out;
  },
};

/**
 * Door–door interference (plan-soundness PS2.11d): a hinged door whose OPEN leaf, parked where
 * it is drawn (hinge to the fully open tip, `doorSwing`'s `hinge`→`leafEnd`), stands across
 * another door's approach in the room the two share, so one door must be shut to use the
 * other (the first-contact audits' A1, K4, NH5, RA6).
 *
 * The approach is the other door's opening span (jamb to jamb) by `doorwayLandingMm` (300; 450
 * under `accessibility-advisory`) into the room, measured from the FACE of its host wall on the
 * side the leaf is on. That is the depth `W_DOORWAY_BLOCKED` keeps clear, but not its datum:
 * `doorLandingRect` (`src/geometry/rect.ts`) measures its landing from the wall's CENTRELINE.
 * Read from the centreline, the audits' A1 and NH5 (a leaf 250 mm in front of a 100 mm wall's
 * face) would sit exactly on the zone's edge; a person standing in a doorway stands past the
 * face, so the face is the datum here (card PS2.54 unifies the two). The leaf's run inside that zone casts a shadow on the span; what is left is
 * the longest stretch of the span the leaf does not cover. The rule fires when that is under
 * `min(the other door's width, minDoorWidthMm)`: the leaf leaves less of the doorway free than
 * a passable door (or, for a door already narrower than that, any less than its own width). A
 * leaf parked flat against the wall beside a doorway, or standing on its jamb line, covers none
 * of it. Both doors must open onto the room the leaf parks in (the access graph's `between`,
 * the mid-point of the leaf's run in the zone on that room's floor), so a leaf behind a
 * partition never counts.
 *
 * Not `W_SWING_OBSTRUCTED`: that rule compares the two leaves' swept quarter-discs, and a pair
 * whose swings collide is its report, never this one's. This one compares the parked leaf with
 * the other doorway's approach, which no swing test sees (a sliding or pocket door has no
 * swing and still has a doorway). Both doors need the same usable local axis as
 * their own landing. If either lacks one, `W_DOORWAY_BLOCKED` files the coverage skip.
 * Leaf-less openings are not judged (PS2.11e extends `W_DOORWAY_BLOCKED` to them),
 * and a door on a stair landing is compared only
 * with the others on it, one at another level being a `landing-door` skip. No fix: which door moves, or which way
 * a leaf turns, is a design decision (ADR 0005).
 */
export const leafAcrossDoorway: LintRule = {
  name: "leaf-across-doorway",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_LEAF_ACROSS_DOORWAY"],
  check(ctx: LintContext): Diagnostic[] {
    const { doors, rules, rooms, roomRects, at } = ctx;
    // Each door's leaves, once (`doorLeaves` is pure): read below per leaf and per pair.
    const leaves = doors.map((d) => doorLeaves(d));
    // Every leaf, a `double` door's two in order: one warning per pair of doors.
    const swings: Array<{ d: RDoor; s: DoorSwing }> = [];
    doors.forEach((d, i) => {
      for (const s of leaves[i]!) swings.push({ d, s });
    });
    if (swings.length === 0 || doors.length < 2) return [];
    const warned = new Set<string>();
    const edgeOf = edgesByDoor(ctx);
    const roomById = new Map(rooms.map((r) => [r.id, r] as const));
    const depth = rules.doorwayLandingMm;
    // Only a leaf that reaches door b's approach zone can stand in it (`leafOverApproach` clips the
    // leaf to that zone and is null otherwise), so each leaf is measured against the doors whose
    // zone box its own box meets, in door order: the same pairs a full scan warns on, in its
    // order, for any finite ruleset (a non-finite depth makes every zone box match every leaf).
    const approachOf = leafApproachIndex(doors, (id) => edgeOf.has(id), depth);
    const out: Diagnostic[] = [];
    for (const { d: a, s: sa } of swings) {
      const ea = edgeOf.get(a.id);
      if (!ea || !spanAxis(a, depth)) continue;
      for (const bi of approachOf(sa)) {
        const b = doors[bi]!;
        if (b === a || warned.has(`${a.id}|${b.id}`)) continue;
        const eb = edgeOf.get(b.id);
        if (!eb) continue;
        ctx.work.leafDoorPairs++;
        const hit = leafOverApproach(sa, b, depth);
        // Read once: the width limb below, and which key the warning names.
        const minDoor = rules.minDoorWidthMm;
        const need = Math.min(b.width, minDoor);
        if (!hit) {
          const past = leafPastBow(sa, b, depth);
          if (
            past &&
            past.free < need &&
            !leaves[bi]!.some((sb) => swingsCollide(sa, sb, rules.swingClearanceMm)) &&
            roomParkedIn(ea, eb, past.mid, roomRects, roomById) !== undefined
          )
            ctx.skip("curved-approach");
          continue;
        }
        if (hit.free >= need) continue;
        // Asked last, of a pair the rule would report: a clash of swings costs many times the clip above
        // (card RM9.521).
        if (leaves[bi]!.some((sb) => swingsCollide(sa, sb, rules.swingClearanceMm))) continue;
        const shared = roomParkedIn(ea, eb, hit.mid, roomRects, roomById);
        const room = shared === undefined ? undefined : roomById.get(shared);
        if (room === undefined) continue;
        if (!sameStanding(a, b)) {
          ctx.skip("landing-door", room);
          continue;
        }
        // A message names the room by what it is; a hint by its quoted label or id.
        const to = (e: AccessEdge, forHint = false): string => {
          const other = e.between[0] === room.id ? e.between[1] : e.between[0];
          const r = roomById.get(other);
          if (r === undefined) return "the door from outside";
          return `the door to ${forHint ? `"${ctx.labelOf(r)}"` : ctx.nameOf(r)}`;
        };
        // Named only when door a so changed is clean, of this doorway and of everything else.
        const hang = doorChanges(ctx).hanging(a, b);
        const bare = doorChanges(ctx).leafless(a, b);
        const leafless = bare.change;
        // A door is quoted by id only when the author wrote one (ADR 0029 §6): an assigned id
        // renumbers the moment an earlier door is named. Otherwise by the rooms it joins.
        // Two doors from the same room to the same place read alike; the second is "the other".
        const toA = to(ea);
        const toB = to(eb) === toA ? toA.replace(/^the door/, "the other door") : to(eb);
        const toAh = to(ea, true);
        const toBh = to(eb, true) === toAh ? toAh.replace(/^the door/, "the other door") : to(eb, true);
        const refA = a._idAuthored === true ? `door "${a.id}"` : toAh;
        const refB = b._idAuthored === true ? `door "${b.id}"` : toBh;
        warned.add(`${a.id}|${b.id}`);
        const hereOnly = hang.hereOnly ? HERE_ONLY : "";
        const turned = hang.both
          ? `Hang ${refA} on its other jamb and open it to the other side of its wall (flip its \`hinge\` and its \`swing\`)${hereOnly}.`
          : hang.hinge
            ? `Hang ${refA} on its other jamb (flip its \`hinge\`), which parks the leaf clear of this doorway${hang.swing ? ", or open it to the other side of its wall (flip its `swing`)" : ""}${hereOnly}.`
            : hang.swing
              ? `Open ${refA} to the other side of its wall (flip its \`swing\`)${hereOnly}.`
              : null;
        const unhung = noHangingFound(refA, a.doorKind === "double", hang, bare);
        const noLeaf = leafless
          ? [
              `${turned ? "Or make" : "Make"} ${refA} a \`${leafless.kind}\` door (${leafless.slide === "right" ? "with `slide right`, " : ""}without ${orList([...(a.doorKind === "double" ? [] : ["`hinge`"]), "`swing`", ...sizeWords(a)])}), which parks no leaf in the room${leafless.kind === "pocket" ? "; the wall has room for its panel" : ""}.`,
            ]
          : [];
        const diag: Diagnostic = {
          severity: "warning",
          code: "W_LEAF_ACROSS_DOORWAY",
          ...at(a, undefined, b.id),
          message:
            `In ${ctx.nameOf(room)}, the open leaf of ${toA} parks ${mm(hit.depth)} mm in front of ${toB} ` +
            `and leaves ${mm(hit.free)} mm of its ${mm(b.width)} mm doorway clear (${mm(need)} mm needed), ` +
            "so one door must be shut to use the other.",
          hints: [
            ...(turned ? [turned] : leafless ? [...noLeaf, unhung] : []),
            `${turned || leafless ? "Or move" : "Move"} ${refA} or ${refB} along its wall until the open leaf stands at least ${mm(depth)} mm clear of the doorway's face, or beside it.`,
            ...(turned ? noLeaf : leafless ? [] : [unhung]),
          ],
        };
        // RM1.6b: the warning needs BOTH the approach depth (`doorwayLandingMm`, which puts the leaf
        // in front of the doorway) and the clear width (`need`). The depth is always the ruleset's;
        // the width is the ruleset's `minDoorWidthMm` unless the doorway is narrower. A doorway
        // narrower than that needs only its own width, so the depth is the one number that decided
        // it, and is cited; otherwise two ruleset numbers held it at once, and none is cited.
        out.push(b.width < minDoor ? cite(rules, "doorwayLandingMm", diag) : diag);
      }
    }
    return out;
  },
};

/**
 * Where the parked leaf of `s` stands in door `b`'s approach, or `null` when it does not:
 * `depth` is the leaf's nearest approach to `b`'s wall face (mm), `free` the longest stretch of
 * `b`'s span (jamb to jamb) the leaf's shadow leaves uncovered, `mid` the mid-point of the
 * leaf's run inside the zone (the room probe). The zone is closed on the face and the jambs and
 * open at `depth` (a leaf exactly `depth` from the face stands outside it). `null` for a door
 * without a usable local axis. A leaf on a nearly axial curve can still be slightly tilted.
 *
 * @internal Exported for `test/lint-index-superset.test.ts` (the exhaustive predicate).
 */
export function leafOverApproach(
  s: DoorSwing,
  b: Pick<RDoor, "at" | "width" | "host">,
  depth: number,
  past = 0,
): { depth: number; free: number; mid: Point } | null {
  const seg = b.host;
  const axis = spanAxis(b, depth);
  if (!seg || !axis) return null;
  const horiz = axis === "x";
  // Into b's frame: u along its wall, w across it (signed, from the centreline).
  const toUW = (p: Point): { u: number; w: number } =>
    horiz ? { u: p.x, w: p.y - b.at.y } : { u: p.y, w: p.x - b.at.x };
  const fromUW = (u: number, w: number): Point => (horiz ? { x: u, y: w + b.at.y } : { x: w + b.at.x, y: u });
  const p = toUW(s.hinge);
  const q = toUW(s.leafEnd);
  const u0 = (horiz ? b.at.x : b.at.y) - b.width / 2;
  const u1 = u0 + b.width;
  const half = seg.thickness / 2;
  let best: { depth: number; free: number; mid: Point } | null = null;
  for (const side of [1, -1] as const) {
    // Distance from the face on this side: v = side·w − half; the zone is v ∈ [0, depth).
    const clip = clipToBox(p.u, side * p.w - half, q.u, side * q.w - half, u0, u1, 0, depth + past);
    if (clip === null) continue;
    const [ua, va, ub, vb] = clip;
    const near = Math.min(va, vb);
    if (near >= depth + past) continue;
    const free = Math.max(Math.min(ua, ub) - u0, u1 - Math.max(ua, ub));
    const mid = fromUW((ua + ub) / 2, side * ((va + vb) / 2 + half));
    if (best === null || free < best.free) best = { depth: near, free, mid };
  }
  return best;
}

/** Where a leaf clear of `b`'s approach stands just past it on the centre's side of a tight curve, whose face is
 *  nearer at the jambs than at the middle ({@link bowOf}): whether it is in the way is then not measured. */
function leafPastBow(s: DoorSwing, b: RDoor, depth: number): ReturnType<typeof leafOverApproach> {
  const bow = bowOf(b);
  const hit = bow > 0 ? leafOverApproach(s, b, depth, bow) : null;
  return hit && onCentreSide(b, spanAxis(b, depth)!, hit.mid) ? hit : null;
}

/**
 * A box holding door `b`'s approach zone on BOTH faces of its wall (the zones
 * {@link leafOverApproach} clips a leaf to: the span jamb to jamb, by `depth` off each face, so
 * within `half + depth` of the centreline), padded by `pad` ({@link ZONE_BOX_PAD_MM}); `null` for a door
 * without a usable local axis, which no leaf is measured against. A leaf whose box misses it cannot
 * stand in either zone. A filter only: the clip decides.
 */
function approachBox(b: RDoor, depth: number, pad: number): GridBox | null {
  const seg = b.host;
  const axis = spanAxis(b, depth);
  if (!seg || !axis) return null;
  const reach = seg.thickness / 2 + depth + bowOf(b) + pad;
  const lo = (axis === "x" ? b.at.x : b.at.y) - b.width / 2 - pad;
  const hi = lo + b.width + 2 * pad;
  return axis === "x"
    ? { minX: lo, maxX: hi, minY: b.at.y - reach, maxY: b.at.y + reach }
    : { minX: b.at.x - reach, maxX: b.at.x + reach, minY: lo, maxY: hi };
}

/** The bounding box of the segment `p`→`q`. */
const segmentBox = (p: Point, q: Point): GridBox => ({
  minX: Math.min(p.x, q.x),
  maxX: Math.max(p.x, q.x),
  minY: Math.min(p.y, q.y),
  maxY: Math.max(p.y, q.y),
});

/** How far (mm) {@link approachBox} pads its zone box: far above the float dust of the clip's
 *  frame change, so the filter can never drop a leaf the clip would keep. Exported for the
 *  superset test (`test/lint-index-superset.test.ts`), which shows a pad 2 mm smaller does. */
export const ZONE_BOX_PAD_MM = 1;

/**
 * The doors `W_LEAF_ACROSS_DOORWAY` measures a leaf against: the positions in `doors` of every
 * door that has an access edge (`hasEdge`) and whose {@link approachBox} meets the leaf's box, in
 * ascending order. `pad` is {@link ZONE_BOX_PAD_MM} in the rule; a test passes a smaller one.
 *
 * @internal Exported for `test/lint-index-superset.test.ts`, with {@link leafOverApproach}.
 */
export function leafApproachIndex(
  doors: readonly RDoor[],
  hasEdge: (doorId: string) => boolean,
  depth: number,
  pad: number = ZONE_BOX_PAD_MM,
): (leaf: DoorSwing) => number[] {
  const query = overlapIndex(doors.map((b) => (hasEdge(b.id) ? approachBox(b, depth, pad) : null)));
  return (leaf) => query(segmentBox(leaf.hinge, leaf.leafEnd));
}

/** Clip a parked leaf to a closed approach box, keeping both endpoints on the leaf. */
function clipToBox(
  ua: number,
  va: number,
  ub: number,
  vb: number,
  u0: number,
  u1: number,
  v0: number,
  v1: number,
): [number, number, number, number] | null {
  const ul = Math.max(Math.min(ua, ub), u0);
  const uh = Math.min(Math.max(ua, ub), u1);
  const vl = Math.max(Math.min(va, vb), v0);
  const vh = Math.min(Math.max(va, vb), v1);
  if (ul > uh || vl > vh) return null;
  if (ua === ub || va === vb) return [ul, vl, uh, vh];
  // On a curve the two coordinate intervals can overlap the box at different points.
  // Intersect their fractions along the leaf before measuring the uncovered width.
  const du = ub - ua;
  const dv = vb - va;
  const start = Math.max(((du > 0 ? ul : uh) - ua) / du, ((dv > 0 ? vl : vh) - va) / dv);
  const end = Math.min(((du > 0 ? uh : ul) - ua) / du, ((dv > 0 ? vh : vl) - va) / dv);
  return start > end ? null : [ua + start * du, va + start * dv, ua + end * du, va + end * dv];
}

/**
 * The width to make a too-wide hinged door a `double` one, or `null` where the hint should not offer it
 * (RM9.553). A person passes through one leaf, so each is at least {@link passableDoorWidthMm}: a 1300 mm door
 * is a pair only at 1520. The pair may bring no new finding ({@link doorChanges}, on an allowance of its own),
 * and where it must grow, every door the statement draws has to fit its wall ({@link keepouts}) and keep its
 * approach clear, on each storey it draws one on.
 */
function pairWidths(ctx: LintContext): (d: RDoor) => { width?: number; clash?: string } {
  const least = leastPair(ctx);
  let changes: DoorChanges | undefined;
  const run = runOf(ctx);
  const runs = new Map<LintContext, { all: OnRun[]; junctions: ReturnType<typeof junctionLookup> }>();
  /** Does every door of `group`, one storey's, still fit its wall, and its approach stay clear, all of them `width`
   *  wide? The storey they are on pays. */
  const fits = ({ ctx: at, doors: group }: DoorGroup, width: number): boolean | Short => {
    if (group.some((e) => e.host?.arc && !jambsFit(e.host.arc, width, e.host.thickness, e.jambs))) return false;
    if (group.every((e) => e.width >= width)) return true;
    // Each door reads every opening for the other leaf of its pair and for its keep-outs, before and after, the
    // walls for their corners, and every piece for its approach, before and after.
    const reads = 6 * at.wallOpenings.length + 2 * at.wallSegs.length + 2 * at.furniture.length;
    const { pair } = storeyRun(run, at);
    if (!pair.allowance.take(pairReads(group.length * reads + at.ir.elements.length))) return shortOn(at, pair);
    const { all, junctions } = runs.get(at) ?? { all: openingsOnRuns(at), junctions: junctionLookup(at) };
    runs.set(at, { all, junctions });
    const wider = new Map(group.map((e) => [e as OnRun["el"], { ...e, width }] as const));
    // The statement's doors grow together, so each is read against the others as wide as they will be.
    const then = all.map((o) => {
      const el = wider.get(o.el);
      // Reproject the chord at the inner radius. Its arc does not grow linearly with width.
      if (el && o.seg.arc) return onRun(el, o.order, o.seg)!;
      const by = el ? (el.width - o.el.width) / 2 : 0;
      return el ? { ...o, el, lo: o.lo - by, hi: o.hi + by } : o;
    });
    const met = (o: OnRun, on: readonly OnRun[]): boolean[] =>
      keepouts(at, o, moveUnit(o, on), on, junctions(o)).map((k) => k.lo < o.hi - 1e-6 && k.hi > o.lo + 1e-6);
    const fit = group.every((e) => {
      const i = all.findIndex((o) => o.el === e);
      if (i < 0) return false;
      const now = met(all[i]!, all);
      if (met(then[i]!, then).some((m, k) => m && !now[k])) return false;
      return (
        (blockedApproach({ ...e, width, doorKind: "double" }, at) === null &&
          !approachUnsure({ ...e, width, doorKind: "double" }, at) &&
          !outlinesUnread(at)) ||
        blockedApproach(e, at) !== null
      );
    });
    // Columns not read there leave an approach unknown, not clear: this storey's are filed by their own rule.
    return at === ctx || !approachColumns(at).unread() ? fit : { on: at.ir, reasons: ["hint-budget"] };
  };
  /** The same of every storey's group. */
  const fitsEverywhere = (d: RDoor, width: number, { groups }: DoorChanges): boolean | Short => {
    const all = groups(d);
    if ("reasons" in all) return all;
    for (const group of all) {
      const fit = group.doors.length > 0 && fits(group, width);
      if (fit !== true) return fit;
    }
    return true;
  };
  return (d) => {
    changes ??= doorChanges(ctx, "pair");
    const width = Math.max(d.width, least);
    const { clean, clash } = changes.paired(d, width);
    if (!clean && clash === undefined) return {};
    const known = entryOf(run.fits, keyOf(d));
    const fit = known.get(width) ?? fitsEverywhere(d, width, changes);
    known.set(width, fit);
    if (typeof fit === "object") fileShort(ctx, fit);
    if (fit !== true) return {};
    // Room for it on every wall, so the other door is the one thing in its way.
    if (clash !== undefined) return { clash };
    changes.offer(d, { kind: "double", width });
    return { width };
  };
}

/**
 * A swinging leaf wider than {@link LintRuleset.maxHingedLeafMm} (plan-soundness PS2.11e): a
 * `door` with no kind (or `hinged`) is one leaf its full `width` wide, hung on one jamb; a
 * `double` door is two, each half the width. A leaf over 1219 mm (48 in) is heavier and wider
 * than any door is made to swing. Source: the International Building Code (the 2018 text; other
 * editions not read: `src/lint/provenance.ts`) 1010.1.1, "The maximum width of a swinging door leaf shall be 48 inches (1219 mm) nominal",
 * larger doors being, its commentary says, difficult to handle and not typically fire tested
 * [S]. A wide doorway is a `double` door, a sliding, folding or pocket door, or a cased opening,
 * and the hint offers them with the width each needs. A `sliding`, `glazed_sliding`, `barn`,
 * `bifold`, `pocket` or `garage` door has no swinging leaf and is never judged. No fix: which kind
 * the doorway becomes is a design decision.
 */
export const leafTooWide: LintRule = {
  name: "leaf-too-wide",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "openings",
  codes: ["W_LEAF_TOO_WIDE"],
  check(ctx: LintContext): Diagnostic[] {
    const max = ctx.rules.maxHingedLeafMm;
    if (max === null) return [];
    // A quoted width is rounded DOWN to the plan's grid (the resolver snaps a written width to it,
    // as `clearingWidth` rounds up), so the width the hint gives is one that clears the warning.
    const grid = ctx.ir.grid;
    const atMost = (w: number): number => (grid > 0 ? Math.floor(w / grid) * grid : Math.floor(w));
    const out: Diagnostic[] = [];
    const pairWidth = pairWidths(ctx);
    for (const d of ctx.doors) {
      const kind = d.doorKind ?? "hinged";
      if (kind !== "hinged" && kind !== "double") continue;
      const leaf = activeLeafWidth(d);
      if (leaf <= max) continue;
      const name = openingName(ctx, d);
      const ref = d._idAuthored === true ? `door "${d.id}"` : name;
      // No other kind takes the sizes of a swinging leaf.
      const own = sizeWords(d);
      const without = own.length > 0 ? ` with no ${orList(own)}` : "";
      const panels = d.host?.arc
        ? "use "
        : `make it a ${slidesClear(d.width, ctx.rules) ? "`sliding` or " : ""}\`bifold\` door${without}, or `;
      const { width: pair = null, clash } =
        kind === "double" || d.leaf !== undefined || d.clearOpening !== undefined ? {} : pairWidth(d);
      const what =
        kind === "double"
          ? `a double door whose leaves are each ${mm(leaf)} mm wide`
          : `one hinged leaf ${mm(leaf)} mm wide`;
      out.push(
        cite(ctx.rules, "maxHingedLeafMm", {
          severity: "warning",
          code: "W_LEAF_TOO_WIDE",
          ...ctx.at(d),
          message: `${name[0]!.toUpperCase()}${name.slice(1)} is ${what}; a swinging leaf is at most ${mm(max)} mm (${mm(leaf - max)} mm over), wider than a door is made to hang and swing.`,
          hints: [
            d.leaf !== undefined
              ? `Narrow the \`leaf\` of ${ref} to ${mm(Math.floor(max))} mm or less${narrowedSizes(d, Math.floor(max))}, or ${panels}a cased \`opening\` if it needs no door.`
              : kind === "double"
                ? `Narrow ${ref} to ${mm(atMost(2 * max))} mm or less (\`width ${mm(atMost(2 * max))}\`)${narrowedSizes(d, atMost(2 * max))}, or keep the width and ${panels}a cased \`opening\` if it needs no door.`
                : `${pair === null ? `Narrow ${ref} to` : `Make ${ref} a pair of leaves, \`door double … width ${mm(pair)}\` (each leaf ${mm(pair / 2)} mm${pair / 2 > max ? `, still over ${mm(max)}: narrow it to ${mm(atMost(2 * max))} mm or less too` : pair > d.width ? ", the least that passes a person" : ""}) with no \`hinge\`, or narrow it to`} ${mm(atMost(max))} mm or less${narrowedSizes(d, atMost(max))}, or ${panels}a cased \`opening\` if it needs no door.`,
            ...(clash ? [`A pair of leaves would do for ${ref} alone, but ${notTogether(clash)}`] : []),
          ],
        }),
      );
    }
    return out;
  },
};

/** One exterior exit's clear-floor strip, as {@link exitApproachBlocked} measures it. */
export interface ExitApproachStrip {
  door: RDoor;
  /** The room it opens into. */
  room: string;
  strip: BBox;
  depth: number;
  /** The wall's centreline across the door, its half thickness, and whether it runs along x. */
  line: number;
  half: number;
  horiz: boolean;
  /** The floor just past the strip that a tight curve brings within `depth` of the face at the jambs. */
  past: BBox | null;
}

/**
 * The strip inside every exterior exit {@link exitApproachBlocked} reads (none inside a door on a stair
 * landing, which no furniture on the floor stands before), `push` deep on the push
 * side and `pull` on the pull side (the doc there). Skips are filed on `ctx` as the rule files
 * them; `finish`'s furnish stage keeps the same strips clear (`src/furnish.ts`).
 */
export function exitApproachStrips(ctx: LintContext, push: number, pull: number): ExitApproachStrip[] {
  const access = ctx.access();
  if (!access.hasEntrance) {
    if (ctx.rooms.length > 0) ctx.skip("no-entrance");
    return [];
  }
  const doors = new Map(ctx.doors.map((d) => [d.id, d]));
  const out: ExitApproachStrip[] = [];
  // Each leaf of a pair is approached on its own side of the wall, so each has its own strip.
  const ways = entranceWays(access, entranceInputs(ctx.ir, ctx.roomRects)).flatMap((w) =>
    edgeIds(w).map((id) => ({ w, d: doors.get(id) })),
  );
  for (const { w, d } of ways) {
    if (w.kind !== "door" || !d || w.balcony) continue;
    const strip = exitStripOf(ctx, d, w.room, push, pull);
    if (strip) out.push(strip);
  }
  return out;
}

/** The strip inside door `d` of an exit into `roomId` ({@link exitApproachStrips}), or `null` for none. */
function exitStripOf(ctx: LintContext, d: RDoor, roomId: string, push: number, pull: number): ExitApproachStrip | null {
  if (d.doorKind === "garage" || d.on) return null;
  const room = ctx.roomRects.get(roomId);
  const seg = d.host;
  if (!room || !seg) return null;
  // The inside face: the side of the wall whose probe stands on the room's floor.
  const half = seg.thickness / 2;
  let n: Point;
  let inPlus: boolean;
  let inMinus: boolean;
  if (seg.arc) {
    // Read even a thin wall at its face (tolerance zero). A chord can miss the first
    // millimetre of room, so use the true floor edges on both the near and far probes.
    ({ n, plus: inPlus, minus: inMinus } = openingSides(seg, d.at, (p) => onFace(p, room), true, 0));
  } else {
    const probes = wallFaceProbes(seg, d.at, half + 1);
    n = probes.n;
    inPlus = pointInRoomBox(probes.plus, room);
    inMinus = pointInRoomBox(probes.minus, room);
  }
  const kind = d.doorKind ?? "hinged";
  // Swinging `in` puts the leaf on the plus side: the inside is then the pull side.
  const leafed = kind === "hinged" || kind === "double";
  const depth = leafed ? ((d.swing === "in") === inPlus ? pull : push) : Math.max(push, pull);
  const axis = spanAxis(d, depth);
  if (!axis || (seg.arc && inPlus === inMinus)) {
    ctx.skip("unsupported-host-geometry", undefined, undefined, seg);
    return null;
  }
  if (inPlus === inMinus) return null;
  const horiz = axis === "x";
  // +1 when the inside lies toward larger coordinates across the wall, else -1.
  const axisSign = Math.sign(horiz ? n.y : n.x) * (inPlus ? 1 : -1);
  const line = horiz ? d.at.y : d.at.x;
  const face = line + axisSign * half;
  const lo = Math.min(face, face + axisSign * depth);
  // Before the fixed glass of a sliding door nobody leaves: the strip stands before the part that opens (RM9.1103).
  const { at, width } = openSpan(d);
  const strip = horiz
    ? { x: at.x - width / 2, y: lo, w: width, h: depth }
    : { x: lo, y: at.y - width / 2, w: depth, h: width };
  const centre = onCentreSide(d, axis, { x: strip.x + strip.w / 2, y: strip.y + strip.h / 2 });
  const bow = centre ? bowOf(d) : 0;
  const end = axisSign > 0 ? lo + depth : lo - bow;
  const past = bow === 0 ? null : horiz ? { ...strip, y: end, h: bow } : { ...strip, x: end, w: bow };
  return { door: d, room: roomId, strip, depth, line, half, horiz, past };
}

/** What {@link exitApproachBlocked} reports of a strip: the first eligible piece, its nearest gap and the stretch left.
 *  `null` for clear, `undefined` when unread parts leave the answer unknown. Furniture alone
 *  can prove the strip too narrow even then, with its stretch an upper bound. */
function exitBlocker(
  ctx: LintContext,
  { door: d, strip, depth, horiz, line, half }: ExitApproachStrip,
  pieces: readonly RFurniture[],
):
  | {
      piece: RFurniture;
      gap: number;
      /** Nearest part of the same island that moves with the named piece, if any. */
      companionGap: number | undefined;
      stretch: number;
      need: number;
      column: boolean;
      unread: boolean;
    }
  | null
  | undefined {
  const parts = partsAlong(ctx, pieces, strip, horiz ? "x" : "y").filter((p) => rectsOverlap(strip, p.rect));
  const missed = outlinesUnread(ctx);
  if (parts.length === 0) return missed ? undefined : null;
  const inside = parts.map((p) => p.rect);
  const block = openingBlock(d, depth, inside);
  if (!block) return null;
  const columns = approachColumns(ctx);
  const open = openSpan(d);
  const columnGap = columns.gap({ ...d, ...open }, inside);
  if (columns.unread()) columns.file();
  const unread = missed || columns.unread();
  const stretch = Math.min(block.stretch, columnGap ?? open.width);
  // The width that opens, up to a doorway's: a wide garden door keeps a way out while a
  // doorway's width of it is clear, as a wide cased opening does (`openingBlock`).
  const need = wayOutWidth(d);
  if (stretch >= need) return unread ? undefined : null;
  // The sibling's landing, on the inside: a piece in it is `W_DOORWAY_BLOCKED`'s.
  const landing = doorLandingRect(d, ctx.rules.doorwayLandingMm);
  // partsAlong groups the spans of each piece. Check the sibling once per piece.
  let by: RFurniture | undefined;
  let sibling: RFurniture | undefined;
  for (const { piece } of parts) {
    if (piece === sibling) continue;
    if (landing && rectsOverlap(landing, rectOf(piece))) {
      if (partIn(ctx, piece, landing)) {
        sibling = piece;
        continue;
      }
      if (outlinesUnread(ctx)) return undefined;
    }
    by = piece;
    break;
  }
  if (!by) return null;

  // The message measures the named piece. The move also clears its island's other
  // parts. Stools follow all written furniture, so scan the full strip in either case.
  let gap = depth;
  let companionGap: number | undefined;
  for (const { piece, rect } of parts) {
    if (piece !== by && !sameIsland(piece, by)) continue;
    const near = horiz
      ? approachGapMm(line, half, rect.y, rect.y + rect.h, depth)
      : approachGapMm(line, half, rect.x, rect.x + rect.w, depth);
    if (piece === by) gap = Math.min(gap, near);
    else companionGap = Math.min(companionGap ?? depth, near);
  }
  return { piece: by, gap, companionGap, stretch, need, column: stretch < block.stretch, unread };
}

/** Does a strip read as clear stop being so with the floor past it on a tight curve ({@link ExitApproachStrip.past})? */
function exitUnsure(
  ctx: LintContext,
  { door: d, strip, horiz, past }: ExitApproachStrip,
  pieces: readonly RFurniture[],
): boolean {
  if (!past) return false;
  const axis = horiz ? "x" : "y";
  const all = withBow(strip, past);
  const rects = partsAlong(ctx, pieces, all, axis).map((p) => p.rect);
  return narrowsExit(d, axis, all, rects);
}

/** What {@link exitApproachBlocked} makes of a strip: a warning, a `curved-approach` skip or neither; `undefined` when
 *  a piece or a column went unread. */
function exitReading(
  ctx: LintContext,
  strip: ExitApproachStrip,
  pieces: readonly RFurniture[],
): "blocked" | "unsure" | "clear" | undefined {
  const block = exitBlocker(ctx, strip, pieces);
  if (block !== null) return block && "blocked";
  if (exitUnsure(ctx, strip, pieces)) return "unsure";
  return strip.past && outlinesUnread(ctx) ? undefined : "clear";
}

/** The exits a storey's moves are checked against, and the context they are read with, which files nothing. */
const EXITS = new WeakMap<LintContext, { at: LintContext; strips: ExitApproachStrip[] }>();

/** With `group` moved to `there`, does {@link exitApproachBlocked} find no exit blocked that it finds clear now? */
export function keepsExits(ctx: LintContext, group: readonly RFurniture[], there: readonly RFurniture[]): boolean {
  const push = ctx.rules.exitApproachMm;
  if (push === null) return true;
  let exits = EXITS.get(ctx);
  if (!exits) {
    chargeSteps(ctx.doors.length + ctx.openings.length + ctx.rooms.length);
    const at = { ...ctx, skip: () => {} };
    exits = { at, strips: exitApproachStrips(at, push, ctx.rules.exitApproachPullMm ?? push) };
    EXITS.set(ctx, exits);
  }
  const { at, strips } = exits;
  chargeSteps(strips.length * there.length);
  // The floor a tight curve brings nearer at the jambs is read with the strip: on it an exit goes unmeasured.
  const near = strips.filter(({ strip, past }) => {
    const floor = past ? withBow(strip, past) : strip;
    return there.some((g) => rectsOverlap(floor, rectOf(g)));
  });
  if (near.length === 0) return true;
  const curved = near.filter(({ past }) => past).length;
  chargeSteps(2 * (1 + near.length + curved) * ctx.furniture.length);
  const now = solidFurniture(ctx.furniture);
  const moved = solidFurniture(ctx.furniture.map((f) => there[group.indexOf(f)] ?? f));
  return near.every((strip) => {
    const after = exitReading(at, strip, moved);
    if (after === "clear") return true;
    const before = after && exitReading(at, strip, now);
    // What could not be read is not known to be clear.
    if (before === undefined) ctx.skip("hint-budget");
    return before === "blocked" || (before === "unsure" && after === "unsure");
  });
}

/** Would `alt`, a changed `d`, be reported by {@link exitApproachBlocked} where `d` is not? Only a ruleset whose pull
 *  side is deeper than its push side can: a door that swings the other way then owes another depth. */
function exitNewlyBlocked(ctx: LintContext, d: RDoor, alt: RDoor): boolean {
  const push = ctx.rules.exitApproachMm;
  const pull = ctx.rules.exitApproachPullMm ?? push;
  if (push === null || pull === null || pull === push) return false;
  const way = ctx.access().edges.find((e) => e.between.includes(EXTERIOR_NODE) && edgeIds(e).includes(d.id));
  const room = way?.between.find((id) => id !== EXTERIOR_NODE);
  if (room === undefined) return false;
  const pieces = solidFurniture(ctx.furniture);
  const blocked = (x: RDoor) => {
    const strip = exitStripOf(ctx, x, room, push, pull);
    return strip && exitBlocker(ctx, strip, pieces);
  };
  const after = blocked(alt);
  if (after === null) return false;
  const before = blocked(d);
  if (after === undefined || before === undefined) return true; // No unverified change.
  return before === null;
}

/** What {@link slideUnwritten} reads of a storey once: the doors of each statement, the room each exit
 *  {@link exitApproachStrips} reads opens into, the answer for each statement, and the steps all of it may take. */
interface SlideReads {
  drawn: Map<string, RDoor[]>;
  exits: Map<string, string>;
  clears: Map<string, boolean>;
  allowance: StoreyAllowance;
}
const SLIDES = new WeakMap<LintContext, SlideReads | null>();

function slideReads(ctx: LintContext): SlideReads | null {
  let reads = SLIDES.get(ctx);
  if (reads !== undefined) return reads;
  const allowance = pairAllowance(ctx.building.planSteps);
  const access = ctx.access();
  const sides = access.entrances.length * (ctx.rooms.length + ctx.ir.elements.length);
  reads = null;
  if (allowance.take(pairReads(ctx.doors.length + ctx.openings.length + access.edges.length + sides))) {
    const drawn = new Map<string, RDoor[]>();
    for (const d of ctx.doors) {
      const key = doorStatement(d);
      if (key === undefined) continue;
      const same = drawn.get(key);
      if (same) same.push(d);
      else drawn.set(key, [d]);
    }
    const exits = new Map<string, string>();
    for (const w of entranceWays(access, entranceInputs(ctx.ir, ctx.roomRects)))
      if (w.kind === "door" && !w.balcony) for (const id of edgeIds(w)) exits.set(id, w.room);
    reads = { drawn, exits, clears: new Map(), allowance };
  }
  SLIDES.set(ctx, reads);
  return reads;
}

/** Does `slide right` leave every door that `d`'s statement draws clear of `W_DOORWAY_BLOCKED` and
 *  {@link exitApproachBlocked}? Not offered where the statement draws on another storey too. Each statement is read once,
 *  and its doors, each against the furniture, are counted first: short of steps, nothing is offered (`hint-budget`). */
function slideRightClears(ctx: LintContext, d: RDoor): boolean {
  const key = doorStatement(d);
  if (key === undefined || ctx.building.sharedDoors?.has(key)) return false;
  const reads = slideReads(ctx);
  const known = reads?.clears.get(key);
  if (known !== undefined) return known;
  const doors = reads?.drawn.get(key) ?? [];
  if (!reads?.allowance.take(pairReads(doors.length * (1 + 4 * ctx.furniture.length)))) {
    ctx.skip("hint-budget");
    return false;
  }
  const pieces = solidFurniture(ctx.furniture);
  const push = ctx.rules.exitApproachMm;
  const clear = doors.every((door) => {
    const alt: RDoor = { ...door, slide: "right" };
    if (blockedApproach(alt, ctx) !== null || approachUnsure(alt, ctx)) return false;
    const room = reads.exits.get(door.id);
    if (push === null || room === undefined) return true;
    const strip = exitStripOf(ctx, alt, room, push, ctx.rules.exitApproachPullMm ?? push);
    return !strip || exitBlocker(ctx, strip, pieces) === null;
  });
  reads.clears.set(key, clear);
  return clear;
}

/**
 * The line for a blocked `sliding` or `glazed_sliding` door that writes no `slide`: which half opens is then the drawn
 * default, `slide left`, not the author's word. It offers `slide right` only where that ends the finding
 * ({@link slideRightClears}).
 */
export function slideUnwritten(ctx: LintContext, d: RDoor): string[] {
  const at = d._slideSpan;
  if (!isBypass(d.doorKind) || !at || at.end > at.start) return [];
  const drawn = "The door writes no `slide`, so the half that opens is the one drawn by default";
  return [slideRightClears(ctx, d) ? `${drawn}. If it is the other half, write \`slide right\`.` : `${drawn}.`];
}

/**
 * Furniture standing in the clear floor inside an exterior exit (plan-soundness PS2.69).
 *
 * For every door from outside (the storey's entrance edges, `src/analyze/entrance.ts`), less a
 * `garage` door (a vehicle door, as `W_DOORWAY_BLOCKED` reads it, PS2.65) and a door onto an
 * `outdoor balcony` (no way out to the ground), the strip inside the building in front of the
 * doorway: jamb to jamb along the wall, and {@link LintRuleset.exitApproachMm} deep from the
 * wall's inside FACE (the datum of `W_DOORWAY_BLOCKED`'s landing, {@link doorLandingRect}, whose
 * inside half this is). The inside is the face on the room's floor the entrance edge opens into,
 * probed off the wall's shape. A piece counts when its footprint overlaps the strip with positive
 * area (a rug, walked on, never does); the longest stretch of the doorway's span that no counted
 * piece covers ({@link openingBlock}) must be the door's whole width, so a 1200 mm exit wants
 * 1200 mm, up to a doorway's width ({@link DOORWAY_WIDTH_MM}): a 2000 mm garden door keeps a
 * way out while 1200 mm of it is clear, as a wide cased opening does for `W_DOORWAY_BLOCKED`.
 * Of a `sliding` or `glazed_sliding` door all of this is read on the part that opens ({@link openSpan}).
 *
 * Depth: 914 mm by default, the 36 in landing the International Residential Code R311.3 asks on
 * each side of an exterior door, over the door's width (recorded SECOND-HAND, a state's copy of
 * the code text; the ICC
 * viewer was not readable). Under `accessibility-advisory` the 2010 ADA Standards' Table
 * 404.2.4.1 front approach: 1220 mm on the push side (the door swings out, away from the inside)
 * and 1525 mm on the pull side (it swings in) ({@link LintRuleset.exitApproachPullMm}); a door
 * with no leaf to read (a sliding, folding or pocket kind) takes the larger.
 *
 * The sibling rule owns the doorway's own landing: a piece that overlaps `W_DOORWAY_BLOCKED`'s
 * landing (300 mm, 450 under the a11y profile) is that rule's report and is never named here, so
 * one sofa is reported once. It still covers the span it covers, so the width another piece is
 * said to leave is the width really left. No fix: which piece moves, or the door, is the
 * author's call; `repair` does not move a piece for it. Flagged `readsFurniture`: a quoted
 * `W_ROOM_NO_FIXTURE` set was measured to land in front of an exit (`test/lint-fix-texts.test.ts`).
 */
export const exitApproachBlocked: LintRule = {
  name: "exit-approach-blocked",
  family: "doors",
  layer: "validity",
  category: "suspicious",
  stage: "fixtures",
  codes: ["W_EXIT_APPROACH_BLOCKED"],
  // A quoted fixture set can stand in front of an exit (PS2.17's verification re-lints it).
  readsFurniture: true,
  check(ctx: LintContext): Diagnostic[] {
    const push = ctx.rules.exitApproachMm;
    if (push === null) return [];
    const pull = ctx.rules.exitApproachPullMm ?? push;
    // A rug is walked on, not round (the walkability grids' reading): never a blocker.
    const pieces = solidFurniture(ctx.furniture);
    const out: Diagnostic[] = [];
    for (const strip of exitApproachStrips(ctx, push, pull)) {
      const { door: d, depth } = strip;
      const block = exitBlocker(ctx, strip, pieces);
      if (block === null && exitUnsure(ctx, strip, pieces)) ctx.skip("curved-approach");
      if (!block) continue;
      const { need, piece: blocker, gap, companionGap } = block;
      const opens = openSpan(d).width;
      const part = opens < d.width;
      const gn = pieceName(blocker);
      const ref = blocker._idAuthored === true ? `"${blocker.id}"` : `"${gn}"`;
      const name = openingName(ctx, d);
      const doorRef = d._idAuthored === true ? `door "${d.id}"` : name;
      const short = shortfall(depth, Math.min(gap, companionGap ?? gap));
      const mover = islandOf(blocker) ?? (companionGap !== undefined ? `island "${blocker.id}" and its stools` : ref);
      // The pull side's own key only where it set a different depth (a strip's depth is one of the two).
      out.push(
        cite(ctx.rules, depth === push ? "exitApproachMm" : "exitApproachPullMm", {
          severity: "warning",
          code: "W_EXIT_APPROACH_BLOCKED",
          ...ctx.at(d),
          message: `"${gn}" stands ${mm(gap)} mm inside ${name} and${block.column ? ", with the column at the threshold," : ""} leaves ${block.unread ? "at most " : ""}${mm(block.stretch)} mm ${part ? `clear of the ${mm(opens)} mm that opens` : `of its ${mm(d.width)} mm width clear`}: a way out needs ${mm(depth)} mm of clear floor in front of it, ${opens > need ? `${mm(need)} mm wide` : part ? "as wide as the part that opens" : "the door's full width"}.`,
          hints: [
            `Move ${mover} ${mm(short)} mm further from the wall, so it stands ${mm(depth)} mm clear of the doorway, or slide it along the wall clear of ${part ? "the part of the door that opens" : "the door's span"}.`,
            ...(block.column ? ["Check the remaining span between columns at the threshold too."] : []),
            ...slideUnwritten(ctx, d),
            `Or move ${doorRef} along its wall (\`on <wall> at <pos>\`) so the floor in front of it is clear.`,
            `The ${mm(depth)} mm is the clear landing inside an exterior door: the International Residential Code R311.3's 36 in (914 mm) by default; under \`accessibility-advisory\`, the 2010 ADA Standards' Table 404.2.4.1 front approach, 1220 mm on the push side and 1525 mm on the pull side.`,
          ],
        }),
      );
    }
    return out;
  },
};
