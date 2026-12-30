/**
 * Opening measurements in the author's frame. The embed loads this with other
 * measurements only when requested. Ordinary positions never enter this path.
 * The step meter pays for wall points, meeting intervals and printed spans.
 * @budget Prepay at most two moves and one width against the run, host and neighbours.
 */
import type { AttachPos, OpeningAttach, Point } from "./ast.js";
import { inDecimals, isDecimal, onDecimals } from "./decimal-reading.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, numberSpelling, standingWalls, tryChargeAdvice } from "./expr.js";
import { ownStatement } from "./fix-producers.js";
import type { WallSegment } from "./geometry.js";
import { measureJambs } from "./geometry/opening-jambs.js";
import { alongHost, clearAt, keepOuts, panelOf } from "./host-spot.js";
import type { OpeningRelation } from "./ir.js";
import { MODEL_RANGE_MM, plainDigits, snapToGrid } from "./num-format.js";
import { JUNCTION_EPS, standingJunctionSpans } from "./opening-junctions.js";
import {
  hostedDatumDistance,
  judgeLanding,
  meetingWalls,
  type nibFault,
  type OnRun,
  type RelationCtx,
  type Run,
  standsAlone,
  wallPoints,
} from "./opening-relation.js";

type Offset = Extract<AttachPos, { kind: "from" }>;
type Kind = "door" | "window" | "opening";

export interface JambReading {
  hook: number;
  gap: number;
  direction: 1 | -1;
  run: Run;
  word: string;
  face: boolean;
  gapSpan: Span;
  span: Span;
  faceWallIds: ReadonlySet<string>;
  supportWallId?: string;
  unit?: string;
  editable: boolean;
}

// Recover a sum of exact decimal terms even on a plan whose wall
// coordinates do not trigger the full decimal retry.
const decimal = (n: number) => inDecimals(() => onDecimals(n)) ?? n;

function gapAt(r: Pick<JambReading, "direction" | "hook">, c: number, width: number) {
  const gap = r.direction * (c - r.hook) - width / 2;
  return isDecimal(c) && isDecimal(r.hook) && isDecimal(width) ? decimal(gap) : gap;
}

/** The inverse of measureJambs for a move in local coordinates. */
export function jambText(
  r: Pick<JambReading, "hook" | "direction" | "word" | "face" | "unit">,
  c: number,
  width: number,
) {
  const g = gapAt(r, c, width);
  if (g < 0 || g > MODEL_RANGE_MM || r.word.length > 80 || !Number.isFinite(g)) return;
  const factor = r.unit === "cm" ? 10 : r.unit === "m" ? 1000 : 1;
  const value = r.unit && (g / factor) * factor === g ? plainDigits(g / factor) + r.unit : plainDigits(g);
  return `${value} from ${r.face ? "face " : ""}${r.word} to jamb`;
}

export function measureOpening(pos: Offset, kind: Kind, width: number, ctx: RelationCtx, what: string) {
  const emit = ctx.diag;
  const label = what.length > 80 ? what.slice(0, 80) + "…" : what;
  const named = (d: Diagnostic) => (d.message.startsWith(what) ? d : { ...d, message: `${label} — ${d.message}` });
  const written = pos.jamb!;
  const { gapSpan, span, face } = written;
  const word = "word" in pos.from ? pos.from.word : pos.from.datum;
  // Charge repeated strings before relationOf prints the clause, even in a loop.
  chargeSteps(4 * (span.end - gapSpan.start + 32));
  const unit = numberSpelling(pos.value)?.match(/(mm|cm|m)$/)?.[0];
  const editable =
    pos.value.t === "num" &&
    word.length <= 80 &&
    gapSpan.end - gapSpan.start <= 80 &&
    ctx.sameFile?.(undefined) !== false &&
    ownStatement(ctx);
  const error = (message: string, code = "E_OPENING_DATUM", where = span) => {
    ctx.diag({ severity: "error", code, message, span: where });
    return null;
  };
  function place(
    run: Run,
    bodies: readonly WallSegment[],
    mark: number,
    direction: 1 | -1,
    gap: number,
    relation?: OpeningRelation,
  ) {
    if (!(width > 0)) return null; // The element owns the width diagnostic.
    if (width > MODEL_RANGE_MM)
      return error("The opening width exceeds the modelling range.", "E_OUT_OF_RANGE", ctx.widthSpan);
    if (gap < 0) return error("The gap to the near jamb cannot be negative.", "E_OPENING_DATUM", gapSpan);
    if (gap > MODEL_RANGE_MM)
      return error("The gap to the near jamb exceeds the modelling range.", "E_OUT_OF_RANGE", gapSpan);
    const grid = ctx.grid;
    const tick = (v: number) => (grid && isDecimal(grid) ? decimal(v) : v);
    const snap = (n: number) => tick(onDecimals(snapToGrid(n, grid)));
    const w = snap(width);
    if (grid && w !== width)
      return error(
        `The grid changes width ${plainDigits(width)} to ${plainDigits(w)} mm. Use a width on the grid.`,
        "E_OPENING_DATUM",
        ctx.widthSpan,
      );
    chargeSteps(4 * ctx.walls.length + bodies.length + 1);
    const walls = standingWalls(ctx.walls);
    const points = wallPoints(walls);
    chargeSteps(8 * points);
    const all = meetingWalls({ ...ctx, walls });
    const { segs, voided } = all;
    const standing = segs.filter((s) => !voided.has(s.wallId));
    const input = {
      run,
      bodies,
      mark,
      direction,
      gap,
      width,
      standing,
      meetings: (host: WallSegment) => standingJunctionSpans(host, segs, voided),
    };
    const result = measureJambs({ ...input, from: face ? "face" : "mark" });
    const point = (c: number): Point => (run.vertical ? { x: run.c, y: c } : { x: c, y: run.c });
    const axis = run.vertical ? "y" : "x";
    const flush = kind === "opening";
    const origin = word === "end" || word === "start" ? `this ${word}` : "this room edge";
    const from = (face ? "face " : "") + (word.length <= 80 ? word : "…");
    const hook = "hook" in result ? result.hook : mark;
    const end = direction === 1 ? run.r1 : run.r0;
    const reading = { hook, gap, direction, word, unit, ...written };
    const raw = result.ok ? result.centre : hook + direction * (gap + width / 2);
    const centre = isDecimal(hook) && isDecimal(gap) && isDecimal(width) ? tick(raw) : raw;
    const reject = (message: string, code = "E_OPENING_DATUM", where = gapSpan) => {
      const d: Diagnostic = { severity: "error", code, message, span: where };
      if (!editable || !ctx.diagWithOpenings) ctx.diag(d);
      else
        ctx.diagWithOpenings(named(d), (others, inInstance) => {
          if (inInstance || !tryChargeAdvice(32 + 10 * points + 4 * others.length)) return;
          const host = result.ok ? result.host : bodies.length === 1 ? bodies[0] : undefined;
          if (!host) return;
          const owner = walls.find((w) => w.id === host.wallId);
          if (!owner || owner._derived?.open || (relation?.edge && host.category !== "exterior")) return;
          const hints: string[] = [];
          const check = (c: number, width: number, useFace = face) => {
            if (
              !tryChargeAdvice(32 + 16 * points + 4 * others.length + bodies.length) ||
              (grid && (snap(c) !== c || snap(width) !== width))
            )
              return;
            const text = jambText({ ...reading, face: useFace }, c, width);
            if (!text || c - width / 2 < run.r0 - JUNCTION_EPS || c + width / 2 > run.r1 + JUNCTION_EPS) return;
            const at = point(c);
            const outs = keepOuts(host, segs, voided, kind === "door", others, panelOf({ ...ctx.leaf, width }));
            const t = alongHost(host, at);
            if (t === undefined || !clearAt(t, width / 2, outs)) return;
            if (relation) {
              if (!relation.edge && bodies.length !== 1) return;
              const lo = c - width / 2,
                hi = c + width / 2;
              if (
                bodies.some(
                  (s) =>
                    s !== host &&
                    Math.max(s.a[axis], s.b[axis]) > lo + JUNCTION_EPS &&
                    Math.min(s.a[axis], s.b[axis]) < hi - JUNCTION_EPS,
                )
              )
                return;
            }
            return `at ${text}`;
          };
          const move = (c: number) => {
            const text = check(tick(c), width);
            if (text) hints.push(`Try \`${text}\`.`);
          };
          if (!result.ok && (result.reason === "missing-face" || result.reason === "unsupported-meeting")) {
            const text = check(centre, width, false);
            if (text) hints.push(`If you measured from ${origin.replace("this ", "the ")} itself, write \`${text}\`.`);
          } else if (code === "E_ATTACH_POS_RANGE") {
            move(end - (direction * width) / 2);
          } else if (grid && snap(centre) !== centre) {
            move(Math.floor(centre / grid) * grid);
            move(Math.ceil(centre / grid) * grid);
          } else if (fault) {
            const { fit, junction: j } = fault;
            if (!tryChargeAdvice(1 + fit.js.length)) return;
            const lo = j ? j.lo - fit.need : fit.R0;
            const hi = j ? j.hi + fit.need : fit.R1;
            const left = (j ? lo : fit.R1) - width / 2;
            const right = (j ? hi : fit.R0) + width / 2;
            move(grid ? Math.floor(left / grid) * grid : left);
            move(grid ? Math.ceil(right / grid) * grid : right);
            if (!hints.length) {
              const near = hook + direction * gap;
              let cap = direction * ((direction === 1 ? fit.R1 : fit.R0) - near);
              for (const x of fit.js) {
                const distance = direction * ((direction === 1 ? x.lo : x.hi) - near);
                if (distance > 0) cap = Math.min(cap, distance - (flush ? 0 : fit.need));
              }
              if (grid) cap = tick(Math.floor(cap / grid) * grid);
              const text = cap > 0 && cap < width && check(tick(near + (direction * cap) / 2), cap);
              if (text) hints.push(`At \`${text}\` the widest fit is \`width ${plainDigits(cap)}\`.`);
            }
          }
          return { hints };
        });
      return null;
    };
    let fault: ReturnType<typeof nibFault> = null;
    if (!result.ok) {
      switch (result.reason) {
        case "missing-face":
        case "unsupported-meeting":
          return reject(
            result.reason === "missing-face"
              ? `There is no perpendicular wall at ${origin}.`
              : `The wall at ${origin} does not give a square face.`,
            "E_OPENING_DATUM",
            span,
          );
        case "ambiguous-face": {
          const { min, max } = result;
          const relatedSpans = [min, max].flatMap(({ at, wall }) => {
            chargeSteps(walls.length + 1);
            const source = walls.find((w) => w.id === wall.wallId);
            return source?.span && ctx.sameFile?.(source._file) !== false
              ? [{ span: source.span, message: `Face at ${plainDigits(at)} mm` }]
              : [];
          });
          ctx.diag({
            severity: "error",
            code: "E_OPENING_DATUM",
            span,
            relatedSpans,
            message: `The wall faces are ${plainDigits(min.at - run.r0)} and ${plainDigits(max.at - run.r0)} mm from the start. Measure from the run start if you know the distance from that line.`,
          });
          return null;
        }
        case "span-outside-run": {
          if (relation) {
            // A far jamb beyond the run can still have a sound near jamb.
            // Check a smaller width from that same near jamb, including the last nib.
            fault = judgeLanding(centre, width, bodies, run, !!relation.edge, flush, { ...ctx, walls }).fault ?? null;
            return reject(
              `Width ${plainDigits(width)} does not fit here. The full opening must fit on its run.`,
              "E_OPENING_NIB",
            );
          }
          const largest = direction * (end - hook) - width;
          return reject(
            largest < 0
              ? "The full opening cannot fit on this wall."
              : `With width ${plainDigits(width)}, the largest gap from ${from} is ${plainDigits(largest)}.`,
            "E_ATTACH_POS_RANGE",
          );
        }
        case "missing-body":
        case "multiple-bodies":
          return error(
            "The opening must fit on one wall body.",
            result.reason === "missing-body" ? "E_OPENING_NO_SHARED_WALL" : "E_OPENING_HOST_AMBIGUOUS",
          );
        default:
          return error(`There is no single perpendicular wall face at ${origin}.`);
      }
    }
    if (relation) {
      const j = judgeLanding(centre, width, bodies, run, !!relation.edge, flush, { ...ctx, walls });
      if (!j.host) return error("The shared run needs a single wall.", "E_OPENING_HOST_AMBIGUOUS");
      if (j.why === "open") return error("This boundary is already open.", "E_WALL_BETWEEN_OPEN");
      if (j.why === "partition")
        return error("An opening on a room edge needs an exterior wall.", "E_OPENING_NO_SHARED_WALL");
      fault = j.fault ?? null;
    }
    if (grid && snap(centre) !== centre)
      return reject(
        `The requested gap of ${plainDigits(gap)} mm from ${from} would snap to ${plainDigits(gapAt(reading, snap(centre), width))} mm.`,
      );
    if (fault) {
      const far =
        fault.junction && direction * ((direction === 1 ? fault.junction.lo : fault.junction.hi) - centre) > 0;
      const why =
        fault.nib === undefined
          ? "A wall stands inside the opening."
          : `That leaves ${plainDigits(fault.nib)} mm at the ${far ? "far" : "near"} jamb. Keep at least ${plainDigits(fault.fit.need)} mm.`;
      return reject(`The gap from ${from} is ${plainDigits(gap)} mm. ${why}`, "E_OPENING_NIB");
    }
    if (relation && !standsAlone(pos.value))
      relation._atValue = `${plainDigits(gap)} from ${face ? "face " : ""}${word} to jamb`;
    const { host, faceWallIds, supportWallId } = result;
    return {
      at: point(centre),
      host,
      measured: { width, _jamb: { ...reading, run, faceWallIds, supportWallId, editable } },
    };
  }
  return {
    diag: (d: Diagnostic) => emit(named(d)),
    reference: (d: Diagnostic) =>
      named(
        word.length <= 80
          ? d
          : { severity: d.severity, code: d.code, span: d.span, message: "Cannot read this room edge." },
      ),
    wall(attach: OpeningAttach, segs: readonly WallSegment[], total: number, raw: number) {
      const s = segs[0];
      if (segs.length !== 1 || !s)
        return error(
          "This wall has more than one segment. Name a straight room edge or the two rooms it divides, or measure to the centre.",
        );
      const vertical = s.a.x === s.b.x;
      if (s.arc || (!vertical && s.a.y !== s.b.y)) return error("Measure to the centre on a curved or sloping wall.");
      const axis = vertical ? "y" : "x";
      const a = s.a[axis],
        b = s.b[axis];
      const run = { vertical, c: vertical ? s.a.x : s.a.y, r0: Math.min(a, b), r1: Math.max(a, b) };
      const origin = hostedDatumDistance(attach, segs, total, 0, ctx, what);
      if (origin === null) return null;
      const forward = a < b;
      const backwards = "word" in pos.from && word === "end";
      return place(run, segs, a + (forward ? origin : -origin), forward !== backwards ? 1 : -1, raw);
    },
    run(run: Run, bodies: readonly WallSegment[], placed: OnRun, relation: OpeningRelation) {
      const end = placed.anchor.end;
      const result = place(run, bodies, run[end], end === "r0" ? 1 : -1, placed.v!, relation);
      return result && { ...result, relation };
    },
  };
}
