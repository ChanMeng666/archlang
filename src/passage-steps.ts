/**
 * Connecting steps: `steps risers <n> going <mm>` on a `door`, an `opening`, or
 * `open between`. The two rooms give the direction and the height, so there is no
 * `drop`. The flight is as wide as the passage and stands in the lower room, depth
 * `(risers - 1) × going`. `risers` is 2 to 64, as outdoor steps are: one riser has
 * no tread, and no `steps` written is a single threshold.
 *
 * Charges the step meter only when a passage wrote the clause, or when a room wrote
 * `floor_offset` (a threshold between two floors is then a fact of the passage).
 */

import type { DoorNode, OpeningNode, Point } from "./ast.js";
import { isClause, type TailClause } from "./clause-order.js";
import type { Span } from "./diagnostics.js";
import { evaluateIn } from "./evaluator.js";
import type { Expr } from "./expr.js";
import { chargeSteps } from "./expr.js";
import { MAX_STEP_RISERS } from "./elements/outdoor-steps.js";
import { floorOffsetOf } from "./floor-offset.js";
import { normal, segmentDirAt, wallFaceProbes } from "./geometry.js";
import { pointInPolygon } from "./geometry/polygon.js";
import { roomRing } from "./geometry/room-ring.js";
import type { RDoor, ROpening, RRoom, ResolvedElement } from "./ir/types.js";
import { fmtMessage, MODEL_RANGE_MM } from "./num-format.js";
import type { ParseCtx, RenderCtx, ResolveCtx } from "./registry.js";
import type { SceneNode } from "./scene.js";
import { weightWidth } from "./scene.js";
import { PLAIN_SHEET_TEXT } from "./sheet-text.js";
import { inkWidth, textWidth } from "./text-metrics.js";
import { arrowHead } from "./elements/glyph-lib.js";
import { pushAll } from "./many.js";

/** Written `steps risers <n> going <mm>`. */
export interface PassageStepsNode {
  risers: Expr;
  going: Expr;
  span: Span;
}

/** Evaluated steps, before the rooms are known. */
export interface PassageStepsWritten {
  risers: number;
  going: number;
}

/** A passage between two rooms at different floors. */
export interface RPassage {
  kind: "steps" | "threshold";
  lower: string;
  higher: string;
  /** Absolute floor difference, mm. */
  rise: number;
  /** Each room's `floor_offset`, lower then higher. */
  offsets: [number, number];
  risers?: number;
  going?: number;
  /** Midpoint of the passage on the lower room's wall face. */
  face: Point;
  /** Unit vector into the lower room. */
  into: Point;
  /** Unit vector along the wall. */
  along: Point;
  width: number;
}

type PassageHost = RDoor | ROpening;

const onLine = (ctx: ParseCtx): boolean => ctx.peek().line === ctx.peek(-1).line;

/**
 * `steps risers <n> going <mm>` on a passage line. The word is read only on that
 * line and never before `=` or `(`, so a binding or a call of that name stays itself.
 */
export function passageStepsClause(ctx: ParseCtx, rank: number, node: { steps?: PassageStepsNode }): TailClause {
  return {
    word: "steps",
    rank,
    at: () => isClause(ctx, "steps"),
    read(keep) {
      const kw = ctx.next();
      const fail = (msg: string): never =>
        onLine(ctx) ? ctx.fail(msg, ctx.peek()) : ctx.failAt(msg, ctx.spanFrom(kw.start));
      const value = (name: "risers" | "going"): Expr => {
        if (!isClause(ctx, name))
          fail(`Expected \`${name}\`: \`steps\` is written \`steps risers <n> going <mm>\`, on the passage's line`);
        ctx.next();
        return ctx.parseExpr();
      };
      const risers = value("risers");
      const going = value("going");
      if (!keep) return;
      node.steps = { risers, going, span: ctx.spanFrom(kw.start) };
    },
  };
}

/** Evaluate a written clause. A refused value is dropped and the diagnostic names it. */
export function resolvePassageSteps(
  n: { steps?: PassageStepsNode; span?: Span },
  what: string,
  ctx: ResolveCtx,
): PassageStepsWritten | undefined {
  const s = n.steps;
  if (!s) return undefined;
  const refuse = (why: string): undefined => {
    ctx.diag({
      severity: "error",
      code: "E_PASSAGE_STEPS",
      message: `${what}: ${why}`,
      span: s.span,
    });
    return undefined;
  };
  const risers = evaluateIn(ctx, s.risers);
  if (!Number.isInteger(risers) || risers < 2 || risers > MAX_STEP_RISERS)
    return refuse(`\`risers\` is a whole number from 2 to ${MAX_STEP_RISERS} (found ${fmtMessage(risers)})`);
  const going = evaluateIn(ctx, s.going);
  if (!(going > 0) || !Number.isFinite(going))
    return refuse(`\`going\`, the depth of one tread, must be positive (found ${fmtMessage(going)} mm)`);
  if (going > MODEL_RANGE_MM) return refuse(`\`going\` ${fmtMessage(going)} mm is outside the modelling range`);
  return { risers, going };
}

/** How far the steps reach into the lower room. One riser has no tread. */
export const passageRun = (s: { risers: number; going: number }): number => (s.risers - 1) * s.going;

const roomAt = (rooms: readonly RRoom[], p: Point): RRoom | undefined => {
  for (const r of rooms) {
    if (r._unplaced) continue;
    if (pointInPolygon(p.x, p.y, roomRing(r))) return r;
  }
  return undefined;
};

const named = (rooms: readonly RRoom[], id: string): RRoom | undefined => rooms.find((r) => r.id === id);

/**
 * Place written steps, and record a threshold where two floors meet with none.
 * Mutates the passage elements in place. A refused clause is dropped.
 */
export function settlePassages(
  elements: ResolvedElement[],
  diagnostics: { push(d: import("./diagnostics.js").Diagnostic): void } | null,
): void {
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  const authored = rooms.some((r) => r.floorOffset !== undefined);
  const passages = elements.filter((e): e is PassageHost => e.kind === "door" || e.kind === "opening");
  if (!authored && !passages.some((p) => p.steps !== undefined)) return;
  chargeSteps(rooms.length + passages.length);
  const report = diagnostics !== null;
  for (const p of passages) settleOne(p, rooms, diagnostics ?? { push() {} }, report);
}

function settleOne(
  p: PassageHost,
  rooms: readonly RRoom[],
  diagnostics: { push(d: import("./diagnostics.js").Diagnostic): void },
  report: boolean,
): void {
  const written = p.steps;
  const host = p.host;
  const refuse = (message: string): void => {
    if (report)
      diagnostics.push({
        severity: "error",
        code: "E_PASSAGE_STEPS",
        message,
        span: p.span,
      });
    if (report) delete p.steps;
    delete p.passage;
  };
  if (!host) {
    if (written)
      refuse(`${p.kind === "door" ? "Door" : "Opening"} "${p.id}": \`steps\` need a host wall between two rooms`);
    return;
  }
  const probe = wallFaceProbes(host, p.at, host.thickness / 2 + 1);
  const plus = roomAt(rooms, probe.plus);
  const minus = roomAt(rooms, probe.minus);
  const pair = roomsOf(p, rooms, plus, minus);
  if (!pair) {
    if (written)
      refuse(
        `${p.kind === "door" ? "Door" : "Opening"} "${p.id}": \`steps\` join two rooms of this storey; an exterior door uses outdoor \`steps\``,
      );
    return;
  }
  const [a, b] = pair;
  const fa = floorOffsetOf(a);
  const fb = floorOffsetOf(b);
  if (fa === fb) {
    if (written)
      refuse(
        `${p.kind === "door" ? "Door" : "Opening"} "${p.id}": \`steps\` join rooms at different floors, and "${a.id}" and "${b.id}" stand at the same floor`,
      );
    return;
  }
  const lower = fa < fb ? a : b;
  const higher = fa < fb ? b : a;
  const rise = Math.abs(fb - fa);
  const dir = segmentDirAt(host, p.at);
  const n = normal(dir);
  const lowerPlus = roomAt(rooms, probe.plus)?.id === lower.id;
  const into: Point = lowerPlus ? { x: n.x, y: n.y } : { x: -n.x, y: -n.y };
  const face: Point = {
    x: p.at.x + into.x * (host.thickness / 2),
    y: p.at.y + into.y * (host.thickness / 2),
  };
  p.passage = {
    kind: written ? "steps" : "threshold",
    lower: lower.id,
    higher: higher.id,
    rise,
    offsets: [floorOffsetOf(lower), floorOffsetOf(higher)],
    ...(written ? { risers: written.risers, going: written.going } : {}),
    face,
    into,
    along: { x: dir.x, y: dir.y },
    width: p.width,
  };
}

function roomsOf(
  p: PassageHost,
  rooms: readonly RRoom[],
  plus: RRoom | undefined,
  minus: RRoom | undefined,
): [RRoom, RRoom] | undefined {
  const derived = p.kind === "opening" ? p._derived?.between : undefined;
  const namedPair =
    derived ??
    (p._relation?.between ? ([p._relation.between[0], p._relation.between[1]] as [string, string]) : undefined);
  if (namedPair) {
    const a = named(rooms, namedPair[0]);
    const b = named(rooms, namedPair[1]);
    if (a && b) return [a, b];
  }
  if (plus && minus && plus.id !== minus.id) return [plus, minus];
  return undefined;
}

/** Corners of the steps footprint, empty when there is no flight to draw. */
export function passageRing(p: PassageHost): Point[] {
  const g = p.passage;
  if (g?.kind !== "steps" || g.risers === undefined || g.going === undefined) return [];
  const run = passageRun({ risers: g.risers, going: g.going });
  if (!(run > 0) || !(g.width > 0)) return [];
  const hw = g.width / 2;
  const a = { x: g.face.x - g.along.x * hw, y: g.face.y - g.along.y * hw };
  const b = { x: g.face.x + g.along.x * hw, y: g.face.y + g.along.y * hw };
  const c = { x: b.x + g.into.x * run, y: b.y + g.into.y * run };
  const d = { x: a.x + g.into.x * run, y: a.y + g.into.y * run };
  return [a, b, c, d];
}

/** Lengths the footprint corners do not carry. */
export function passageMeasures(p: PassageHost): number[] {
  const g = p.passage;
  if (g?.kind !== "steps" || g.risers === undefined || g.going === undefined) return [];
  return [passageRun({ risers: g.risers, going: g.going }), g.going, g.rise];
}

/** Upper bound on the primitives one passage's steps draw. */
export function passageDrawCost(p: { passage?: RPassage; steps?: PassageStepsWritten }): number {
  if (p.passage?.kind === "steps" && p.passage.risers !== undefined) return p.passage.risers + 6;
  if (p.steps) return p.steps.risers + 6;
  return 0;
}

/** How many primitives the passage-steps pass may emit. */
export function passageStepsUnits(ir: {
  elements: readonly { kind: string; steps?: PassageStepsWritten; passage?: RPassage }[];
}): number {
  let n = 0;
  for (const e of ir.elements) {
    if (e.kind !== "door" && e.kind !== "opening") continue;
    n += passageDrawCost(e);
  }
  return n;
}

/**
 * Riser lines and an UP/DN arrow in the lower room. No height is printed.
 * A threshold draws nothing here: the change-of-level line already marks it.
 */
export function passageStepsNodes(ir: { elements: readonly ResolvedElement[] }, ctx: RenderCtx): SceneNode[] {
  const nodes: SceneNode[] = [];
  for (const e of ir.elements) {
    if (e.kind !== "door" && e.kind !== "opening") continue;
    const p = e as PassageHost;
    if (p.passage?.kind !== "steps" || p.passage.risers === undefined || p.passage.going === undefined) continue;
    pushAll(nodes, drawFlight(p, ctx));
  }
  return nodes;
}

function drawFlight(p: PassageHost, ctx: RenderCtx): SceneNode[] {
  const g = p.passage!;
  const risers = g.risers!;
  const going = g.going!;
  const { theme, sizes } = ctx;
  const half = g.width / 2;
  const run = passageRun({ risers, going });
  const at = (a: number, c: number): Point => ({
    x: g.face.x + g.into.x * a + g.along.x * c,
    y: g.face.y + g.into.y * a + g.along.y * c,
  });
  const line = (a: Point, b: Point, weight: "thin" | "extraThin"): SceneNode => ({
    layer: "openings",
    prim: { t: "line", a, b },
    lineWeight: weight,
    paint: { fill: "none", stroke: theme.annotation, width: weightWidth(weight, sizes) },
  });
  const nodes: SceneNode[] = [];
  if (run > 0) {
    nodes.push(line(at(0, -half), at(run, -half), "extraThin"), line(at(0, half), at(run, half), "extraThin"));
  }
  for (let i = 0; i < risers; i++) {
    const depth = Math.min(i * going, run);
    nodes.push(line(at(depth, -half), at(depth, half), "thin"));
  }
  // UP points toward the higher room. The word sits in the lower room, past the flight.
  const word = (ctx.text ?? PLAIN_SHEET_TEXT).word("up");
  const size = sizes.furnFont;
  const reach = Math.max(textWidth(word, size), inkWidth(word, size)) / 2 + size * 0.25;
  const tipAt = at(0, 0);
  const tailAt = at(Math.max(run, going) * 0.55, 0);
  const barb = Math.min(half * 0.5, Math.max(run, going) * 0.25, going * 0.5);
  const towardHigher: Point = { x: -g.into.x, y: -g.into.y };
  const [tip, one, two] = arrowHead(tipAt, towardHigher, Math.max(barb, 40), Math.max(barb, 40) * 0.6) as [
    Point,
    Point,
    Point,
  ];
  nodes.push(line(tailAt, tip, "thin"), line(tip, one, "thin"), line(tip, two, "thin"), {
    layer: "furniture",
    prim: {
      t: "text",
      at: at(Math.max(run, going) + reach, 0),
      value: word,
      size,
      anchor: "middle",
      baseline: "central",
    },
    paint: { fill: theme.annotation },
  });
  return nodes;
}

/** Carry a resolved passage through a `place` frame. */
export function transformPassage(p: PassageHost, t: { point(pt: Point): Point; nsId(id: string): string }): void {
  const g = p.passage;
  if (!g) return;
  const face = t.point(g.face);
  const intoTip = t.point({ x: g.face.x + g.into.x, y: g.face.y + g.into.y });
  const alongTip = t.point({ x: g.face.x + g.along.x, y: g.face.y + g.along.y });
  p.passage = {
    ...g,
    lower: t.nsId(g.lower),
    higher: t.nsId(g.higher),
    face,
    into: { x: intoTip.x - face.x, y: intoTip.y - face.y },
    along: { x: alongTip.x - face.x, y: alongTip.y - face.y },
  };
}

/** Attach evaluated steps to a door or opening resolve result. */
export function withWrittenSteps<T extends PassageHost>(el: T, n: DoorNode | OpeningNode, ctx: ResolveCtx): T {
  const steps = resolvePassageSteps(n, `${n.kind === "door" ? "Door" : "Opening"} "${el.id}"`, ctx);
  if (steps) el.steps = steps;
  return el;
}
