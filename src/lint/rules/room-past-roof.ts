/**
 * `W_ROOM_PAST_ROOF`: a room's floor runs past the line where the roof of a storey below meets this
 * storey's finished floor (the design `docs/plans/product-roadmap/design/roof-across-storeys.md`, § "The
 * warning and its fix"). Past that line the roof is under the floor. Only another roof can give headroom.
 *
 * **What is read.** The carried record the clear-height facts read (`src/analyze/carried-roof.ts`), handed
 * over by the building context, so the line here and the 0.00 m line of `describe --facts headroom` and the
 * `headroom` overlay are one line, also where a wing's roof runs into that one (`withWings`). A room is judged by the roofs that record gives it (`carriedOver`): its own
 * storey's roof, when one is over it, settles it and nothing is reported. The warning names each line with
 * floor more than 1 mm past it outside the other roofs' footprints (`runsPast`). A valley has no line.
 * A room with a curved edge, and one two roofs are carried over, is a coverage skip.
 *
 * **The fix** moves the room's edge to the line, rounded into the room: the next whole millimetre, or the
 * next multiple of the plan's `grid`. It moves nothing but the room ({@link isRead}), and {@link fixOf} lists
 * what else refuses it; when in doubt there is none, and the message and the hint still give every coordinate.
 * It keeps the default rules quiet, not every profile's: the smaller room may fall under an area or a width a
 * residential-advisory profile asks for.
 *
 * Work is charged to a step meter of the storey's own before it runs. Past it the rooms not yet read are not
 * judged (a coverage skip); the warnings already found stand. What the fixes leave empty is measured last, in the
 * steps that are left: a check that does not fit withholds its fixes and nothing else.
 */

import { noteAnalysisSteps } from "../../analysis-steps.js";
import { rectOf } from "../../analyze/size-rect.js";
import { isWetRoom } from "../../analyze/room-uses.js";
import type { CarriedRoof, DormerBay, FloorLine, PlanBox } from "../../analyze/carried-roof.js";
import {
  carriedOver,
  ringWithin as within,
  roofedOver,
  runsPast,
  SLIVER,
  stripUpTo as beyond,
} from "../../analyze/carried-roof.js";
import { area, edges } from "../../analyze/charged-slabs.js";
import { charge } from "../../analyze/ring-charge.js";
import type { ExprPoint, InstanceNode, Point, RoomNode, Statement } from "../../ast.js";
import type { Diagnostic, FixEdit, FixSuggestion, Span } from "../../diagnostics.js";
import { chargeSteps, type Expr, MAX_EVAL_STEPS } from "../../expr.js";
import {
  effectiveVertices,
  pointInPolygon,
  polygonArea,
  polygonSelfIntersects,
  rectRing,
  RING_READS_PER_STEP,
} from "../../geometry/polygon.js";
import type { BBox } from "../../geometry/rect.js";
import { roomRing } from "../../geometry/room-ring.js";
import { ringArea2 } from "../../geometry/slab-area.js";
import { numericEdit, wordSpanOf } from "../../id-spans.js";
import type { RRoom } from "../../ir.js";
import { capFirst } from "../../naming.js";
import { fmt2, fmt3, snapToGrid } from "../../num-format.js";
import { pluginDefOf } from "../../registry.js";
import { piecesOf } from "../../vertical.js";
import type { FloorUnderRoofs, LintContext, LintRule, RoofsAbove } from "../context.js";
import { meterStorey } from "../storey-steps.js";
import { landingDepth } from "../stair-facts.js";
import { cutsLeavingUnassigned } from "./enclosure.js";
import { roomAreaFloor } from "./per-room.js";
import { maxOf, minOf } from "../../many.js";

/** Float noise on a coordinate, mm. */
const NOISE = 1e-6;

/** A line a room runs past, with the roof it belongs to and the coordinate its edge moves to. */
interface Past {
  roof: CarriedRoof;
  line: FloorLine;
  /** Original pieces of a single edge. Each keeps its own far side for area checks. */
  pieces?: FloorLine[];
  to: number;
}

/** The roofs the rule reads: the floor they leave with no headroom, and the storey each is written on. */
type Read = FloorUnderRoofs & Pick<RoofsAbove, "levelOf">;

const areaOf = (ring: readonly Point[]): number => Math.abs(ringArea2(ring)) / 2;

const boxOf = (ps: readonly Point[]): PlanBox => {
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  return [minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)];
};

/** What two boxes share; with no depth or width, inside out, where they share nothing. */
const meet = (a: PlanBox, b: PlanBox): PlanBox => [
  Math.max(a[0], b[0]),
  Math.max(a[1], b[1]),
  Math.min(a[2], b[2]),
  Math.min(a[3], b[3]),
];

const touch = (a: PlanBox, b: PlanBox): boolean => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3];

/** Where an edge on `line` goes: the first multiple of `step` with headroom. */
function roundedIn({ at, up }: Pick<FloorLine, "at" | "up">, step: number): number {
  return (up > 0 ? Math.ceil((at - NOISE) / step) : Math.floor((at + NOISE) / step)) * step;
}

/** `ring` with every vertex past a line moved onto its rounded coordinate. */
function cutBack(ring: readonly Point[], past: readonly Past[]): Point[] {
  return ring.map(({ x, y }) => {
    const q = { x, y };
    for (const { line, to } of past) if (line.up * (q[line.axis] - to) < 0) q[line.axis] = to;
    return q;
  });
}

/** The number an author wrote, or undefined for anything computed. */
function written(e: Expr): number | undefined {
  if (e.t === "num") return e.value;
  if (e.t !== "unary" || e.op === "!" || e.e.t !== "num") return undefined;
  return e.op === "-" ? -e.e.value : e.e.value;
}

/** The statement `room` was written as, when it stands in the storey's own body or a `zone` of it. */
function statementOf(body: readonly Statement[], span: Span): RoomNode | undefined {
  chargeSteps(1 + body.length);
  for (const s of body) {
    if (s.kind === "room" && s.span?.start === span.start && s.span.end === span.end) return s;
    const inner = s.kind === "zone" ? statementOf(s.body, span) : undefined;
    if (inner) return inner;
  }
  return undefined;
}

/**
 * Whether anything the storey writes but `own` reads where the room `id` is: a name that is the room's, alone
 * or as a part of a dotted one (`<room>.<edge>`), in a placement, a datum or a `keep`, or `walls from rooms`,
 * which follows every room. A quoted text names nothing, nor does a room's `uses`. A bare call draws in the
 * storey's own ids, so the component it calls is read too, and those that one calls bare, each name looked up
 * as the call itself looks it up (a whole file's own components first). One nothing calls bare is not read.
 */
function isRead({ building: { statements, components }, runtime }: LintContext, own: RoomNode, id: string): boolean {
  type Scope = typeof components;
  const todo: [unknown, Scope][] = [];
  const add = (x: unknown, scope: Scope): void => {
    chargeSteps(1);
    todo.push([x, scope]);
  };
  // A component is read once for each map its calls may be looked up in.
  const read = new Map<unknown, Set<Scope>>();
  for (const s of statements!) add(s, components);
  while (todo.length > 0) {
    const [v, scope] = todo.pop()!;
    if (typeof v === "string") {
      chargeSteps(Math.ceil(v.length / RING_READS_PER_STEP));
      if (v.split(".").includes(id)) return true;
    } else if (typeof v === "object" && v !== null) {
      const { kind } = v as Partial<Statement>;
      // An opaque resolver may read ctx.rooms without naming any room in its statement.
      if (runtime && kind) {
        chargeSteps(1);
        const plugin = pluginDefOf(runtime.registry, kind);
        if (plugin && !plugin.reads) return true;
      }
      if (v === own) continue;
      if (kind === "walls") return true;
      if (kind === "instance") {
        const called = scope?.get((v as InstanceNode).name);
        const from = called?.scope ?? scope;
        const seen = read.get(called) ?? new Set<Scope>();
        if (called && !seen.has(from)) {
          read.set(called, seen.add(from));
          for (const s of called.body) add(s, from);
        }
      }
      const text = (v as Partial<Expr>).t === "str";
      for (const key in v) {
        const x = (v as Record<string, unknown>)[key];
        if (text && key === "parts") {
          for (const p of x as unknown[]) if (typeof p !== "string") add(p, scope);
        } else if (key !== "uses") add(x, scope);
      }
    }
  }
  return false;
}

/** Whether a door, window, opening, stair, void or piece of furniture stands in one of `boxes` or on its edge, a
 *  stair with its landing's depth around it. */
function isHeld(ctx: LintContext, boxes: readonly PlanBox[]): boolean {
  const hit = (b: PlanBox): boolean => boxes.some((q) => touch(q, b));
  const ofRect = ({ x, y, w, h }: BBox): PlanBox => [x, y, x + w, y + h];
  const openings = [...ctx.connectors, ...ctx.windows];
  chargeSteps(boxes.length * (openings.length + ctx.verticals.length + ctx.voids.length + ctx.furniture.length));
  return (
    openings.some(({ at, width, host }) => {
      // Its width along the wall, and across it as far as it still counts as an opening of the room's edge.
      const across = (host?.thickness ?? 0) / 2 + ctx.rules.tolMm;
      const len = host && !host.arc ? Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y) : 0;
      const [dx, dy] = len > 0 ? [(host!.b.x - host!.a.x) / len, (host!.b.y - host!.a.y) / len] : [1, 1];
      const [a, c] = len > 0 ? [width / 2, across] : [width / 2 + across, 0];
      const [x, y] = [Math.abs(dx) * a + Math.abs(dy) * c, Math.abs(dy) * a + Math.abs(dx) * c];
      return hit([at.x - x, at.y - y, at.x + x, at.y + y]);
    }) ||
    ctx.verticals.some((v) => {
      const pieces = piecesOf(v);
      chargeSteps(boxes.length * pieces.length);
      return pieces.some((r) => {
        // A landing is measured on the room's floor, so a stair also keeps its landing's depth of it.
        const d = v.kind === "stair" ? landingDepth(Math.min(r.w, r.h), ctx) : 0;
        return hit(ofRect({ x: r.x - d, y: r.y - d, w: r.w + 2 * d, h: r.h + 2 * d }));
      });
    }) ||
    ctx.voids.some((v) => hit(ofRect(rectOf(v)))) ||
    ctx.furniture.some((f) => hit(ofRect(rectOf(f))))
  );
}

/** Whether the floor left inside an edge that moved to a line is under `min` deep there. `ring` has square corners. */
function isShallow(ring: readonly Point[], past: readonly Past[], min: number): boolean {
  charge(past.length * ring.length * ring.length);
  return past.some(({ line: { axis, up }, to }) => {
    const o = axis === "y" ? "x" : "y";
    const edges = ring
      .map((a, i) => [a, ring[(i + 1) % ring.length]!] as const)
      .filter(([a, b]) => a[axis] === b[axis]);
    const moved = edges.filter(([a]) => a[axis] === to);
    return edges.some(([a, b]) => {
      const deep = up * (a[axis] - to);
      return (
        deep > 0 &&
        deep < min &&
        moved.some(
          ([p, q]) =>
            Math.min(Math.max(a[o], b[o]), Math.max(p[o], q[o])) > Math.max(Math.min(a[o], b[o]), Math.min(p[o], q[o])),
        )
      );
    });
  });
}

/**
 * The edit that ends `room` on its lines, or undefined where one edit is not enough or might cost something else.
 * Refused: a room imported, placed by a component, in a loop or a strip, against another room, or with a
 * coordinate that is not a written number; an edge neither along x nor along y; a room two roofs stand over, or
 * one whose removed floor is not all in this roof's strip past the line (it runs on past the roof, or into a
 * valley, or another roof stands over some of it, {@link roofedOver}); a result that is no single ring, is under the clear path
 * (`minPathClearWidthMm`) deep or under its use's least area, loses its pinned label, or, on a coarse `grid`,
 * leaves floor someone could stand on; a bath or WC, which needs a wall on its new edge; anything
 * standing on the removed floor ({@link isHeld}); and a room something else takes its position from
 * ({@link isRead}). What the storey's fixes leave empty together is asked once they are all known
 * ({@link offerFixes}).
 */
function fixOf(
  ctx: LintContext,
  room: RRoom,
  ring: readonly Point[],
  past: readonly Past[],
  over: readonly CarriedRoof[],
  roofs: Read,
): Pick<Offer, "next" | "fix"> | undefined {
  const { statements } = ctx.building;
  const { rules } = ctx;
  if (!statements || !room.span || room._file !== undefined || room._instance !== undefined) return undefined;
  const [roof] = over;
  if (over.length !== 1 || !roof || isWetRoom(room)) return undefined;
  if (ring.some((p, i) => p.x !== ring[(i + 1) % ring.length]!.x && p.y !== ring[(i + 1) % ring.length]!.y))
    return undefined;

  // The ring that would be left, and what goes.
  charge(4 * ring.length);
  const next = effectiveVertices(cutBack(ring, past));
  if (next.length < 4 || polygonSelfIntersects(next)) return undefined;
  const all = boxOf(ring);
  const gone: PlanBox[] = [];
  let [taken, band] = [0, 0];
  for (const { line, to, pieces } of past) {
    const k = line.axis === "y" ? 1 : 0;
    const cut: PlanBox = [...all];
    cut[line.up > 0 ? k + 2 : k] = to;
    const off = within(ring, cut);
    const takenAlong = (part: FloorLine) =>
      part.runs.reduce((t, r) => t + areaOf(within(ring, beyond(roof, part, r, to))), 0);
    if (pieces) charge(pieces.length);
    const inStrip = pieces ? pieces.reduce((sum, part) => sum + takenAlong(part), 0) : takenAlong(line);
    if (Math.abs(areaOf(off) - inStrip) > SLIVER) return undefined;
    gone.push(boxOf(off));
    taken += inStrip;
    cut[line.up > 0 ? k : k + 2] = line.at;
    const rounded = areaOf(within(ring, cut));
    if (rounded > SLIVER && Math.abs(to - line.at) >= rules.minStandableMm) return undefined;
    band += rounded;
  }
  const left = polygonArea(next);
  if (Math.abs(areaOf(ring) - taken - left) > SLIVER) return undefined;
  if (band >= rules.minUnassignedM2 * 1e6 && band >= (1 - rules.minFaceCoverRatio) * areaOf(ring)) return undefined;
  if (isShallow(next, past, rules.minPathClearWidthMm)) return undefined;
  if (left < (roomAreaFloor(room, rules)?.m2 ?? 0) * 1e6) return undefined;
  if (room.labelAt && !pointInPolygon(room.labelAt.x, room.labelAt.y, next)) return undefined;
  if (isHeld(ctx, gone) || gone.some((b) => roofedOver(roofs.layers, roof, b))) return undefined;

  // Only the floor this edit takes must count as assigned. A dormer on the far side is irrelevant.
  // Check the exact cuts too: roofedOver allows a touch, including at the rounded edge.
  charge(gone.length * roof.strips.length);
  for (const box of gone) {
    for (const b of roof.strips) {
      const cuts = roofs.past.get(b);
      // Covered in full, or nothing known of it: the floor taken there would be in no room.
      if (!cuts || cuts === "covered") {
        if (areaOf(within(ring, meet(box, b))) > SLIVER) return undefined;
      } else {
        charge(cuts.length);
        if (cuts.some((cut) => areaOf(within(cut, box)) > SLIVER)) return undefined;
      }
    }
  }

  const node = statementOf(statements, room.span);
  if (!node || isRead(ctx, node, room.id.split(".").at(-1)!)) return undefined;
  const edits = editsOf(ctx, room, node, past);
  if (!edits) return undefined;
  return {
    next,
    fix: {
      title: `end the room at ${targets(past)}, under the roof`,
      applicability: "machine-applicable",
      fixId: "room-past-roof",
      edits,
    },
  };
}

/** The room's statement rewritten, or undefined when a coordinate of it is computed or prints inexactly. */
function editsOf(ctx: LintContext, room: RRoom, node: RoomNode, past: readonly Past[]): FixEdit[] | undefined {
  const { grid } = ctx.ir;
  const snap = (v: number): number => snapToGrid(v, grid);
  // As written and as drawn: a number that is read otherwise is not one to rewrite.
  const same = (e: Expr, drawn: number): boolean => {
    const v = written(e);
    return v !== undefined && snap(v) === drawn;
  };
  const print = (...ns: number[]): string[] | undefined => {
    const out = ns.map((n) => fmt3(n));
    return out.every((s, i) => Number(s) === ns[i]) ? out : undefined;
  };
  const edits: FixEdit[] = [];
  const move = (p: ExprPoint, from: Point, to: Point): boolean => {
    const span = wordSpanOf(p);
    if (!same(p.x, from.x) || !same(p.y, from.y) || !span) return false;
    if (from.x === to.x && from.y === to.y) return true;
    const [x, y] = print(to.x, to.y) ?? [];
    if (x === undefined) return false;
    edits.push({ span, newText: `(${x},${y})` });
    return true;
  };
  if (node.polygon) {
    if (!room.poly || room.poly.length !== node.polygon.length) return undefined;
    const to = cutBack(room.poly, past);
    const spans = node.polygon.map(wordSpanOf);
    const at = (p: Point, q: Point): boolean => p.x === q.x && p.y === q.y;
    const last = to.length - 1;
    return node.polygon.every((p, i) => {
      if (!move(p, room.poly![i]!, to[i]!)) return false;
      // Two corners of a step past the line come to one point, which is written once.
      if (i > 0 && (at(to[i]!, to[i - 1]!) || (i === last && at(to[i]!, to[0]!)))) {
        const { start, end } = spans[i]!;
        const before = spans[i - 1]!.end;
        if (edits.at(-1)?.span === spans[i]) edits.pop();
        edits.push({ span: { start: start - before === 1 ? before : start, end }, newText: "" });
      }
      return true;
    })
      ? edits
      : undefined;
  }
  const { at, size, sizeSpan } = node;
  const { w, h } = room.size;
  if (!at || !size || !sizeSpan || !same(size.w, w) || !same(size.h, h)) return undefined;
  const [a, b] = cutBack([room.at, { x: room.at.x + w, y: room.at.y + h }], past) as [Point, Point];
  const text = print(b.x - a.x, b.y - a.y);
  if (!text || !move(at, room.at, a)) return undefined;
  return [...edits, numericEdit(sizeSpan, text.join("x"))];
}

const listOf = (xs: readonly string[]): string =>
  xs.length < 2 ? (xs[0] ?? "") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;

/** Where the room's edges would go: `y 1552 and y 5448`. */
const targets = (past: readonly Past[]): string => listOf(past.map(({ line, to }) => `${line.axis} ${fmt3(to)}`));

/** A line as a message gives it: `y 1551.7 (x 0 to 9000)`. */
function lineWords({ axis, at, runs }: FloorLine): string {
  const along = listOf(runs.map(([u, v]) => `${fmt2(u)} to ${fmt2(v)}`));
  return `${axis} ${fmt2(at)} (${axis === "y" ? "x" : "y"} ${along})`;
}

/** A finding and the fix it may be given: its place among the findings, and the ring the fix leaves its room. */
interface Offer {
  at: number;
  room: RRoom;
  next: readonly Point[];
  fix: FixSuggestion;
}

/**
 * The advice to a room whose floor with headroom is mostly under wall dormers of these roofs, past the main roof's line:
 * ending it at that line would take that floor away. Undefined where the floor `left` past the lines is the larger; where
 * a wing runs in, `left` has the floor under the dormers in it too.
 */
function underDormers(ring: readonly Point[], past: readonly Past[], left: number, step: number): string | undefined {
  const all = boxOf(ring);
  let floor = 0;
  let sure = true;
  const stretches: { roof: CarriedRoof; bay: DormerBay; words: string }[] = [];
  for (const roof of new Set(past.map((p) => p.roof))) {
    charge(4 * (roof.bays?.length ?? 0));
    for (const bay of roof.bays ?? []) {
      const over = areaOf(within(ring, bay.box));
      if (over <= SLIVER) continue;
      floor += over;
      charge(4 * (roof.gaps?.length ?? 0));
      sure &&= !roof.gaps?.some((g) => {
        const m = meet(g, bay.box);
        return m[0] < m[2] && m[1] < m[3];
      });
      const j = bay.axis === "y" ? 0 : 1;
      stretches.push({ roof, bay, words: `${j ? "y" : "x"} ${fmt2(bay.box[j])} to ${fmt2(bay.box[j + 2]!)}` });
    }
  }
  const [first] = stretches;
  if (past.some((p) => p.line.winged)) left -= floor;
  if (!first || floor <= left) return undefined;
  const have = sure ? "has headroom" : "can have headroom";
  const which = left > SLIVER ? `Most of the room's floor that ${have}` : `The only floor of the room that ${have}`;
  const under = `${which} is under ${stretches.length > 1 ? "dormers" : "a dormer"} of that roof, ${listOf(stretches.map((s) => s.words))}`;
  if (stretches.length > 1)
    return `${under}: draw each of those parts as a room of its own, ended at the dormer's sides.`;
  const { axis, up, box } = first.bay;
  const [j, o] = axis === "y" ? ([0, "x"] as const) : ([1, "y"] as const);
  const [a, b] = [box[j]!, box[j + 2]!];
  const ends: string[] = [];
  if (all[j]! < a - NOISE) ends.push(`${o} ${fmt3(roundedIn({ at: a, up: 1 }, step))}`);
  if (all[j + 2]! > b + NOISE) ends.push(`${o} ${fmt3(roundedIn({ at: b, up: -1 }, step))}`);
  // A line that crosses the dormer's own stretch, as its own or the far eave's, is still one to end at. A wing's lines
  // are its sides too, so one along the slope counts only between the dormer's.
  const lines = past.filter(
    ({ roof, line }) =>
      roof === first.roof &&
      (line.axis !== axis
        ? !line.winged || (line.at > a + NOISE && line.at < b - NOISE)
        : (line.up !== up && !line.winged) || line.runs.some(([u, v]) => u < b && a < v)),
  );
  const at = listOf([...ends, ...lines.map(({ line, to }) => `${line.axis} ${fmt3(to)}`)]);
  return `${under}: end the room at ${at}.`;
}

/** The floor of `ring` in none of `boxes`. */
function floorOutside(ring: readonly Point[], boxes: readonly PlanBox[]): number {
  const all = boxOf(ring);
  charge(4 * boxes.length);
  const strips = boxes
    .filter((b) => touch(all, b))
    .map((b) => rectRing({ x: b[0], y: b[1], w: b[2] - b[0], h: b[3] - b[1] }));
  const left = [0];
  area(
    edges(
      ring,
      strips.map((r) => [r]),
      false,
    ),
    strips.length + 1,
    all[0],
    all[2],
    [],
    () => 0,
    left,
  );
  return left[0]!;
}

/**
 * Of the lines a room runs past, those to name. Several bound one strip where a wing runs in, and a room need not
 * reach them all: one it does not go more than 1 mm to the headroom's side of is left out where those it does cross bound
 * all the floor it has past that one.
 */
function crossed(ring: readonly Point[], past: Past[]): Past[] {
  if (past.length < 2 || !past.some((p) => p.line.winged)) return past;
  const across = new Map(
    past.map((p) => {
      const { axis, at, up, runs, winged } = p.line;
      // The second millimetre: a room may reach 1 mm over a line on this side too.
      const [lo, hi] = [Math.min(at + up, at + 2 * up), Math.max(at + up, at + 2 * up)];
      const beside = ([u, v]: [number, number]): PlanBox => (axis === "y" ? [u, lo, v, hi] : [lo, u, hi, v]);
      return [p, !winged || runs.some((r) => areaOf(within(ring, beside(r))) > SLIVER)] as const;
    }),
  );
  const stripsOf = ({ roof, line }: Past): PlanBox[] => {
    charge(4 * line.runs.length);
    return line.runs.map((r) => beyond(roof, line, r, line.at));
  };
  const bounded = past.flatMap((p) => (across.get(p) ? stripsOf(p) : []));
  return past.filter(
    (p) =>
      across.get(p) ||
      stripsOf(p).some((b) => {
        const floor = within(ring, b);
        return areaOf(floor) > SLIVER && floorOutside(floor, bounded) > SLIVER;
      }),
  );
}

/** wingedOf splits a line by the opposite edges of its strips. Keep those
 * depths for the proof, but move the room edge and count the cut only once. */
function roomEdges(past: readonly Past[]): readonly Past[] {
  if (past.length < 2) return past;
  charge(past.length);
  if (!past.some((p) => p.line.far !== undefined)) return past;
  charge(5 * past.length);
  const byRoof = new Map<CarriedRoof, Map<string, Past>>();
  const out: Past[] = [];
  for (const p of past) {
    const { roof, line } = p;
    let by = byRoof.get(roof);
    if (!by) {
      by = new Map();
      byRoof.set(roof, by);
    }
    const key = `${line.axis}|${line.up}|${line.at}`;
    const edge = by.get(key);
    if (!edge) {
      const first = { ...p };
      by.set(key, first);
      out.push(first);
    } else {
      edge.pieces ??= [edge.line];
      edge.pieces.push(line);
    }
  }
  for (const edge of out) {
    if (!edge.pieces) continue;
    const n = edge.pieces.reduce((sum, p) => sum + p.runs.length, 0);
    charge(n * (5 + Math.ceil(Math.log2(n + 1))));
    const runs: FloorLine["runs"] = [];
    for (const [a, b] of edge.pieces.flatMap((p) => p.runs).sort((a, b) => a[0] - b[0])) {
      const last = runs.at(-1);
      if (last && a <= last[1]) last[1] = Math.max(last[1], b);
      else runs.push([a, b]);
    }
    edge.line = { ...edge.line, runs };
  }
  return out;
}

/** Expand the first finding with all lines and advice, then try its fix. Each can exhaust the meter. */
function report(
  ctx: LintContext,
  room: RRoom,
  ring: readonly Point[],
  stripsPast: readonly Past[],
  over: readonly CarriedRoof[],
  roofs: Read,
  out: Diagnostic[],
  offers: Offer[],
): void {
  const winged = stripsPast.some((p) => p.line.winged);
  const past = winged ? roomEdges(stripsPast) : stripsPast;
  const levels = [...new Set(past.map((p) => roofs.levelOf(p.roof)))].sort((a, b) => a - b);
  const unlined = past.find((p) => p.roof.unlined && !p.line.lined);
  const several = past.length > 1;
  charge(4 * ring.length);
  const strips = (): PlanBox[] => over.flatMap((c) => c.strips);
  const kept = winged ? floorOutside(ring, strips()) : polygonArea(cutBack(ring, past));
  const some = kept > SLIVER;
  const all = boxOf(ring);
  // Floor past a line that another roof covers may have headroom: then no line of the message says it has none.
  const roofed = stripsPast.some(({ roof, line }) =>
    line.runs.some((r) => roofedOver(roofs.layers, roof, meet(all, beyond(roof, line, r, line.at)))),
  );
  // A wing's line goes on over the wall it shares with the main roof: one coordinate, on both roofs' records.
  const ends = winged
    ? past.filter((p, i) => past.findIndex((q) => q.to === p.to && q.line.axis === p.line.axis) === i)
    : past;
  const them = several ? "them" : "it";
  const { grid } = ctx.ir;
  const whole = past.every(({ roof: { box }, line: { axis, runs } }) =>
    axis === "y" ? runs[0]![0] === box[0] && runs[0]![1] === box[2] : runs[0]![0] === box[1] && runs[0]![1] === box[3],
  );
  const dormers = roofed ? undefined : underDormers(ring, past, some ? kept : 0, grid > 0 ? grid : 1);
  // A stretch left out of a line is where another roof stands, or where a dormer of this one rises through the floor.
  const broken = past.some(
    ({ roof, line }) => line.dormer || roof.bays?.some((b) => b.axis === line.axis && b.up === line.up),
  );
  const beside = winged
    ? `, ${several ? "each along the stretch given for it" : "along the stretch given"}, as a wing's roof runs into this one`
    : !broken
      ? ", along the stretch given; beside it another roof stands against this one"
      : `, ${several ? "each along the stretch given for it, as" : "along the stretch given;"} a dormer of this roof breaks the line${past.some((p) => p.roof.junctions.length > 0) ? " or another roof stands against it" : ""}`;
  const d: Diagnostic = {
    severity: "warning",
    code: "W_ROOM_PAST_ROOF",
    ...ctx.at(room),
    message:
      `${capFirst(ctx.nameOf(room))} runs on past the roof: the ${unlined ? "roof" : "roof's lining"} of level ${listOf(levels.map(String))} ` +
      `meets this floor on ${several ? "the lines" : "the line"} ${listOf(past.map((p) => lineWords(p.line)))}, ` +
      (roofed
        ? `and of the room's floor past ${them} only what the other roof drawn over it covers can have headroom.`
        : `and the room's floor past ${them} has no headroom at all.`),
    hints: [
      dormers ??
        (some
          ? `End the room at ${targets(ends)}, the first ${grid > 0 ? `multiple of \`grid ${fmt3(grid)}\`` : "whole millimetre"} under the roof${whole ? "" : beside}${roofed ? ", except where the other roof covers the floor" : ""}.`
          : roofed
            ? "Keep the part under the other roof and trim the room to that roof's outline."
            : "None of the room is under the roof: take it out, or move it to where the roof is above this floor."),
      roofed && some
        ? "Draw the floor under that other roof as a room of its own, or give this `level` its own `roof` over the whole room: a storey's own roof is read first."
        : "If this storey stands up through the roof below, give this `level` its own `roof`: a storey's own roof is read first.",
      ...(unlined
        ? [
            winged || unlined.roof.dormerLining
              ? "Where a roof declares no ceiling lining above this floor, the line is its outer surface's; a finished lining meets the floor further in."
              : "That roof declares no ceiling lining above this floor, so the line is its outer surface's; a finished lining meets the floor further in.",
          ]
        : []),
    ],
  };
  out[out.length - 1] = d;
  const fix = fixOf(ctx, room, ring, past, over, roofs);
  if (fix) offers.push({ at: out.length - 1, room, ...fix });
}

/**
 * Give the findings their fixes, but for those that would together leave floor `W_FLOOR_UNASSIGNED` reports, or
 * whose check does not fit in the `left` steps ({@link cutsLeavingUnassigned}). Asked after every room is judged,
 * so a costly check takes nothing but its own fixes. The steps spent.
 */
function offerFixes(ctx: LintContext, offers: readonly Offer[], left: number, out: Diagnostic[]): number {
  const { refused, used } = cutsLeavingUnassigned(ctx, new Map(offers.map((o) => [o.room, o.next])), left);
  // Written with its code, which is how the fix inventory reads whose fix this is.
  for (const { at, room, fix } of offers)
    if (!refused.has(room)) out[at] = { ...out[at]!, code: "W_ROOM_PAST_ROOF", fixes: [fix] };
  return used;
}

/** The rooms of the storey against the roofs carried over them, warnings onto `out` as they are found. */
function readRooms(ctx: LintContext, roofs: Read, out: Diagnostic[], offers: Offer[]): void {
  const step = ctx.ir.grid > 0 ? ctx.ir.grid : 1;
  for (const room of ctx.rooms) {
    charge(3 * (room.poly?.length ?? 4));
    const ring = roomRing(room);
    const over = carriedOver(roofs.layers, ring);
    const lines = over.flatMap((roof) =>
      roof.lines.filter((l) => l.runs.length > 0).map((line): Past => ({ roof, line, to: roundedIn(line, step) })),
    );
    if (lines.length === 0) continue;
    if (room.circle || room.edges?.some((e) => e.t === "arc")) {
      ctx.skip("curved-room-under-roof", room);
      continue;
    }
    chargeSteps(over.length * over.length);
    const shared = over.some((a, i) =>
      over.slice(i + 1).some((b) => areaOf(within(ring, meet(a.box, b.box))) > SLIVER),
    );
    if (shared) {
      ctx.skip("overlapping-roofs", room);
      continue;
    }
    const past: Past[] = [];
    for (const p of lines) {
      if (!runsPast(p.roof, p.line, ring, roofs.past)) continue;
      // The next run, the cut-back or the search for another roof can exhaust the meter.
      // Record the first proof now, without assuming anything about headroom under another roof.
      if (!past.length) {
        out.push({
          severity: "warning",
          code: "W_ROOM_PAST_ROOF",
          ...ctx.at(room),
          message: `${capFirst(ctx.nameOf(room))} runs past the line where the roof of level ${roofs.levelOf(p.roof)} meets this floor at ${p.line.axis} ${fmt2(p.line.at)}.`,
          hints: [`Check the floor beyond ${targets([p])} for coverage by another roof before moving the edge.`],
        });
      }
      past.push(p);
    }
    if (past.length > 0) report(ctx, room, ring, crossed(ring, past), over, roofs, out, offers);
  }
}

export const roomPastRoof: LintRule = {
  name: "room-past-roof",
  family: "enclosure",
  layer: "validity",
  category: "suspicious",
  stage: "walls",
  codes: ["W_ROOM_PAST_ROOF"],
  check: (ctx: LintContext): Diagnostic[] => roomPastRoofMetered(ctx, 0),
};

/** {@link roomPastRoof}'s check, the storey's meter starting at `used` steps.
 *
 *  @internal Exported for the budget test, which starts it near the limit. */
export function roomPastRoofMetered(ctx: LintContext, used: number): Diagnostic[] {
  const roofs = ctx.building.roofs?.();
  if (!roofs) return [];
  if (typeof roofs === "string") {
    ctx.skip(roofs === "budget" ? "roof-line-budget" : roofs);
    return [];
  }
  const out: Diagnostic[] = [];
  const offers: Offer[] = [];
  const plan = ctx.building.planSteps;
  const floor = roofs.floor();
  if (floor.stop) ctx.skip(floor.stop === "budget" ? "roof-line-budget" : floor.stop);
  const read: Read = { ...floor, levelOf: roofs.levelOf };
  const run = meterStorey(plan, used, () => readRooms(ctx, read, out, offers));
  // The fixes' check has what this storey has left, or the plan when that is less.
  const left = run.stop ? 0 : Math.min(MAX_EVAL_STEPS - used - run.spent, plan?.left ?? Number.POSITIVE_INFINITY);
  const checked = offerFixes(ctx, offers, left, out);
  if (plan) plan.left -= checked;
  noteAnalysisSteps(checked);
  if (run.stop) ctx.skip(run.stop === "budget" ? "roof-line-budget" : run.stop);
  return out;
}
