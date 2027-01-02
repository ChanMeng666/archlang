/**
 * Opening measurements in the author's frame. The embed loads this with other
 * measurements only when requested. Ordinary positions never enter this path.
 * The step meter pays for wall points, meeting intervals and printed spans.
 * @budget Prepay at most two moves and one width against the run, host and neighbours.
 */
import type { PositionAdvice } from "./attach-pos-fix.js";
import type { AttachPos, OpeningAttach, Point } from "./ast.js";
import { inDecimals, isDecimal, onDecimals } from "./decimal-reading.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { sizesToMatch } from "./door-sizes.js";
import { echoName } from "./element-name.js";
import { chargeSteps, numberSpelling, standingWalls, tryChargeAdvice } from "./expr.js";
import { ownStatement } from "./fix-producers.js";
import type { WallSegment } from "./geometry.js";
import { measureJambs } from "./geometry/opening-jambs.js";
import { alongHost, clearAt, keepOuts, panelOf } from "./host-spot.js";
import type { OpeningRelation } from "./ir.js";
import { MODEL_RANGE_MM, plainDigits, snapToGrid } from "./num-format.js";
import { collectJambNames, onRun, placedCut } from "./opening-anchor.js";
import { noteIdUse } from "./id-spans.js";
import { near as suggestions } from "./near-name.js";
import { doorWideEnough, isBypass, JUNCTION_EPS, sameSeg, standingJunctionSpans } from "./opening-junctions.js";
import {
  hostedDatumDistance,
  jambProbes,
  judgeLanding,
  meetingWalls,
  type OnRun,
  type RelationCtx,
  type Run,
  standsAlone,
  wallPoints,
} from "./opening-run.js";
import { COLUMN_HINT, COLUMNS_UNREAD_HINT, standsBeside } from "./opening-refusals.js";

// One lazy reader for the playground: what an error suggests loads with the measurement.
export { near } from "./near-name.js";

// The playground loads what only a plan with a `roof` runs with the same reader, and puts a forwarder in its
// place for each name here (`playground/src/opening-reader.ts`): each one other files take from these four.
export * from "./elements/roof-body.js";
export * from "./elements/roof-window-body.js";
// So does what only a plan written in feet and inches runs (RM9.945).
export * from "./written-reading.js";
// And what only `dims auto` runs, where an arc joined to a straight wall has to tell a side of the building.
export { readArcs } from "./facade-arcs.js";
export { faceOrder } from "./elements/roof-edges.js";
export { axisRectangle, planeOf, zAt } from "./geometry/roof-plane.js";
// And why an opening placed by relation is refused (EMBED-SLIM7): what `opening-relation.ts` and `attach.ts` call.
export {
  cornerOnWall,
  pairReadRefusal,
  edgeChoices,
  refusePick,
  placeCorner,
  refuseApart,
  refuseAxisLabels,
  refuseOnRun,
  refuseOverlap,
  refusePosition,
  refuseUnseen,
} from "./opening-refusals.js";
// So do the place a refused `against wall` piece is offered, and a retaining wall's soil (EMBED-SLIM7).
export { besideRoom } from "./elements/furniture-beside.js";
export { bandsOf } from "./elements/soil-band-cuts.js";
// And what only an island's `seating` clause, a shower's `drain channel` or a tall cabinet's `sections` runs.
export * from "./elements/seating.js";
export * from "./elements/shower-drain.js";
export {
  backClauses,
  backLineCost,
  bentBacks,
  bentFaces,
  drawBackLine,
  drawnAlong,
  frontPhrase,
  frontsOfBack,
  placeBackLine,
  readBackLine,
  resolveBackLine,
  standingArms,
  standingFronts,
  turnedLine,
  setInto,
  worktopsFirst,
} from "./elements/back-line.js";
export * from "./elements/cabinet-sections.js";

type Offset = Extract<AttachPos, { kind: "from" }>;
type Kind = "door" | "window" | "opening";

export interface JambReading {
  hook: number;
  gap: number;
  direction: 1 | -1;
  run: Run;
  word: string;
  face: boolean;
  opening?: string;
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
  if (!(g >= 0 && g <= MODEL_RANGE_MM)) return;
  const factor = r.unit === "cm" ? 10 : r.unit === "m" ? 1000 : 1;
  const value = r.unit && (g / factor) * factor === g ? plainDigits(g / factor) + r.unit : plainDigits(g);
  return `${value} from ${r.face ? "face " : ""}${r.word} to jamb`;
}

export function measureOpening(pos: Offset, kind: Kind, width: number, ctx: RelationCtx, what: string) {
  const emit = ctx.diag;
  const label = echoName(what, 80);
  const named = (d: Diagnostic) => (d.message.startsWith(what) ? d : { ...d, message: `${label} — ${d.message}` });
  const written = pos.jamb!;
  const { gapSpan, span, face, opening } = written;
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
  const error = (message: string, code = "E_OPENING_DATUM", where = span, hints?: string[] | "") => {
    ctx.diag({ severity: "error", code, message, span: where, ...(hints ? { hints } : {}) });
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
    if (width > MODEL_RANGE_MM || gap > MODEL_RANGE_MM)
      return error(
        "Width or gap exceeds the model range.",
        "E_OUT_OF_RANGE",
        width > MODEL_RANGE_MM ? ctx.widthSpan : gapSpan,
      );
    if (gap < 0) return error("The gap cannot be negative.", "E_OPENING_DATUM", gapSpan);
    const grid = ctx.grid;
    const tick = (v: number) => (grid && isDecimal(grid) ? decimal(v) : v);
    const snap = (n: number) => tick(onDecimals(snapToGrid(n, grid)));
    const w = snap(width);
    if (grid && w !== width)
      return error(
        `The grid changes width ${plainDigits(width)} to ${plainDigits(w)} mm.`,
        "E_OPENING_DATUM",
        ctx.widthSpan,
      );
    let anchor: ReturnType<typeof placedCut>;
    if (opening) {
      // The index points at the live entries. Read the placed cut first. A
      // miss also pays for the declaration read, without another group scan.
      chargeSteps(1);
      const entry = ctx.jambs?.get(opening);
      const cut = placedCut(entry);
      const name = opening.length <= 80 ? `\`${opening}\`` : "…";
      if ("datum" in pos.from) noteIdUse("jamb", opening, pos.from.span);
      const probe = jambProbes.get(pos);
      if (probe && ctx.jambs) collectJambNames(probe, ctx.jambs, run, bodies);
      if (!cut) {
        chargeSteps(1);
        if (opening.includes(".")) return error(`Use an opening in this group and storey, not ${name}.`);
        if (entry === undefined) {
          const near = suggestions()?.hint(opening, ctx.jambs ?? [], ([id, e]) =>
            // A door is placed before any window, so none of theirs could be written here.
            e?.idAuthored && placedCut(e) && !(kind === "door" && e.node.kind === "window") ? [id] : [],
          );
          return error(`Unknown opening ${name} in this group and storey.`, "E_UNKNOWN_REF", span, near && [near]);
        }
        if (kind === "door" && entry?.node.kind === "window")
          return error(
            `Doors are placed before windows, so a door cannot measure from window ${name}. Measure the window from the door, or write the door's distance from start or end.`,
          );
        return error(
          `Use a unique, explicitly named opening already placed in this group and storey. ${name} is unavailable.`,
        );
      }
      anchor = cut;
      const c = run.vertical ? cut.at.y : cut.at.x;
      const half = cut.width / 2;
      if (!onRun(cut, run)) return error(`Opening ${name} must lie wholly on this run.`);
      mark = tick(c + direction * half);
    }
    chargeSteps(4 * ctx.walls.length + bodies.length + 1);
    const walls = standingWalls(ctx.walls);
    const points = wallPoints(walls);
    chargeSteps(8 * points);
    const local = { ...ctx, walls };
    const { segs, voided } = meetingWalls(local);
    const result = measureJambs({
      run,
      bodies,
      mark,
      direction,
      gap,
      width,
      from: face ? "face" : "mark",
      standing: segs.filter((s) => !voided.has(s.wallId)),
      meetings: (host) => standingJunctionSpans(host, segs, voided),
    });
    const segment = anchor?.host;
    if (segment && !(result.ok && sameSeg(segment, result.host))) {
      chargeSteps(bodies.length);
      if (result.ok || !bodies.some((s) => sameSeg(segment, s)))
        return error("Both openings must be on the same straight wall segment.");
    }
    const point = (c: number): Point => (run.vertical ? { x: run.c, y: c } : { x: c, y: run.c });
    const axis = run.vertical ? "y" : "x";
    const flush = kind === "opening";
    const origin = "word" in pos.from ? word : "room edge";
    const from = (face ? "face " : "") + word;
    const markText = word.length <= 80 ? from : "…";
    // A face combines snapped wall coordinates and half a thickness. Recover
    // that sum before checking the centre, never round a written gap.
    const hook = "hook" in result ? (face ? tick(result.hook) : result.hook) : mark;
    const end = direction === 1 ? run.r1 : run.r0;
    const roundTo = (n: number, round = Math.floor) => (grid ? tick(round(n / grid) * grid) : n);
    const reading = { hook, gap, direction, word, unit, ...written };
    const raw = hook + direction * (gap + width / 2);
    const centre = isDecimal(hook) && isDecimal(gap) && isDecimal(width) ? tick(raw) : raw;
    // Even when the far jamb falls outside the run, its last nib
    // limits any smaller width we can offer from this near jamb.
    const landing =
      relation && (result.ok || result.reason === "span-outside-run")
        ? judgeLanding(centre, width, bodies, run, !!relation.edge, flush, local)
        : undefined;
    const fault = landing?.fault;
    const reject = (message: string, code = "E_OPENING_DATUM") => {
      const offerMark = !result.ok && code === "E_OPENING_DATUM";
      const d: Diagnostic = { severity: "error", code, message, span: offerMark ? span : gapSpan };
      if (!editable || !ctx.diagWithOpenings) ctx.diag(d);
      else
        ctx.diagWithOpenings(named(d), (others, inInstance) => {
          if (inInstance || !tryChargeAdvice(32 + 10 * points + 4 * others.length)) return;
          const host = result.ok ? result.host : bodies.length === 1 ? bodies[0] : undefined;
          if (!host) return;
          const owner = walls.find((w) => w.id === host.wallId);
          if (!owner || owner._derived?.open || (relation?.edge && host.category !== "exterior")) return;
          const hints: string[] = [];
          // With a column in front of every place, the place is given all the same, and says so.
          let columns = true;
          let unread = false;
          const check = (c: number, width: number, useFace = face) => {
            if (
              !tryChargeAdvice(32 + 16 * points + 4 * others.length + bodies.length) ||
              (grid && (snap(c) !== c || snap(width) !== width))
            )
              return;
            const text = jambText({ ...reading, face: useFace }, c, width);
            const lo = c - width / 2,
              hi = c + width / 2;
            if (!text || lo < run.r0 - JUNCTION_EPS || hi > run.r1 + JUNCTION_EPS) return;
            const t = alongHost(host, point(c));
            const more = standsBeside({ ...ctx.leaf, at: point(c), width, host }, kind, segs, ctx, columns);
            unread ||= !more;
            if (
              t === undefined ||
              !more ||
              !clearAt(t, width / 2, [
                ...keepOuts(host, segs, voided, kind === "door", others, panelOf({ ...ctx.leaf, width })),
                ...more,
              ])
            )
              return;
            if (
              bodies.length > 1 &&
              (!relation?.edge ||
                bodies.some(
                  (s) =>
                    s !== host &&
                    Math.max(s.a[axis], s.b[axis]) > lo + JUNCTION_EPS &&
                    Math.min(s.a[axis], s.b[axis]) < hi - JUNCTION_EPS,
                ))
            )
              return;
            return `at ${text}`;
          };
          const note = () => (columns ? "" : unread ? COLUMNS_UNREAD_HINT : COLUMN_HINT);
          const move = (c: number) => {
            const text = check(c, width);
            if (text) hints.push(`Try \`${text}\`.${note()}`);
          };
          const moves = () => {
            if (offerMark) {
              const text = check(centre, width, false);
              if (text) hints.push(`From the ${origin} itself, use \`${text}\`.${note()}`);
            } else if (code === "E_ATTACH_POS_RANGE") {
              move(tick(end - (direction * width) / 2));
            } else if (grid && snap(centre) !== centre) {
              move(roundTo(centre));
              move(roundTo(centre, Math.ceil));
            } else if (fault && tryChargeAdvice(1 + fault.fit.js.length)) {
              const { fit, junction: j } = fault;
              move(roundTo((j ? j.lo - fit.need : fit.R1) - width / 2));
              move(roundTo((j ? j.hi + fit.need : fit.R0) + width / 2, Math.ceil));
            }
          };
          const narrower = () => {
            if (offerMark || code === "E_ATTACH_POS_RANGE" || (grid && snap(centre) !== centre) || !fault) return;
            const { fit } = fault;
            const near = hook + direction * gap;
            let cap = direction * ((direction === 1 ? fit.R1 : fit.R0) - near);
            for (const x of fit.js) {
              const distance = direction * ((direction === 1 ? x.lo : x.hi) - near);
              if (distance > 0) cap = Math.min(cap, distance - (flush ? 0 : fit.need));
            }
            cap = roundTo(cap);
            const bypass = kind === "door" && isBypass(ctx.leaf?.doorKind);
            const fits = cap > 0 && cap < width && (!bypass || doorWideEnough({ ...ctx.leaf, width: cap }));
            const text = fits && check(tick(near + (direction * cap) / 2), cap);
            if (text)
              hints.push(
                `At \`${text}\` the widest fit is \`width ${plainDigits(cap)}\`${ctx.doorSizes ? sizesToMatch(ctx.doorSizes, { width: cap }) : ""}.${note()}`,
              );
          };
          const passes = (ctx as PositionAdvice).hasColumns?.() ? [true, false] : [true];
          for (const offer of [moves, narrower])
            for (const pass of passes) {
              if (hints.length) break;
              columns = pass;
              offer();
            }
          return { hints };
        });
      return null;
    };
    if (!result.ok) {
      switch (result.reason) {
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
            message: `The wall faces are ${plainDigits(min.at - run.r0)} and ${plainDigits(max.at - run.r0)} mm from the start. Measure from the start if known.`,
          });
          return null;
        }
        case "span-outside-run": {
          if (relation) return reject(`Width ${plainDigits(width)} does not fit.`, "E_OPENING_NIB");
          const largest = direction * (end - hook) - width;
          return reject(
            largest < 0
              ? "The opening does not fit."
              : `With width ${plainDigits(width)}, the largest gap from ${markText} is ${plainDigits(largest)}.`,
            "E_ATTACH_POS_RANGE",
          );
        }
        case "missing-support":
          return reject("No wall continues from this mark along the run.");
        case "ambiguous-support":
          return reject("Several walls continue from this mark along the run. Name one wall.");
        case "missing-body":
        case "multiple-bodies":
          return error(
            "The opening must fit on one wall.",
            result.reason === "missing-body" ? "E_OPENING_NO_SHARED_WALL" : "E_OPENING_HOST_AMBIGUOUS",
          );
        default:
          return reject(
            result.reason === "unsupported-meeting"
              ? `The wall at this ${origin} gives no square face.`
              : `There is no perpendicular wall at this ${origin}.`,
          );
      }
    }
    if (landing) {
      if (!landing.host) return error("The opening must fit on one wall.", "E_OPENING_HOST_AMBIGUOUS");
      if (landing.why === "open") return error("This boundary is already open.", "E_WALL_BETWEEN_OPEN");
      if (landing.why === "partition") return error("This edge needs an exterior wall.", "E_OPENING_NO_SHARED_WALL");
    }
    const distance = () => `The gap from ${markText} is ${plainDigits(gap)} mm`;
    if (grid && snap(centre) !== centre)
      return reject(`${distance()} and would snap to ${plainDigits(gapAt(reading, snap(centre), width))} mm.`);
    if (fault) {
      const far = fault.junction && direction * (fault.junction.lo - centre) > 0;
      const why =
        fault.nib === undefined
          ? "A wall stands inside the opening."
          : `That leaves ${plainDigits(fault.nib)} mm at the ${far ? "far" : "near"} jamb. Keep at least ${plainDigits(fault.fit.need)} mm.`;
      return reject(`${distance()}. ${why}`, "E_OPENING_NIB");
    }
    if (relation && !standsAlone(pos.value)) relation._atValue = `${plainDigits(gap)} from ${from} to jamb`;
    // A move of this cut alone would move its dependants as well. Like
    // _idAuthored, this stamp is on a resolved, explicitly named opening.
    if (anchor) anchor._jambAnchor = true;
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
      named(word.length <= 80 ? d : { severity: "error", code: d.code, span: d.span, message: "Unknown room edge." }),
    wall(attach: OpeningAttach, segs: readonly WallSegment[], total: number, raw: number) {
      const s = segs[0];
      const vertical = !!s && s.a.x === s.b.x;
      if (segs.length !== 1 || !s || s.arc || (!vertical && s.a.y !== s.b.y))
        return error("Use one horizontal or vertical segment, a straight room edge, a room pair or the centre.");
      const axis = vertical ? "y" : "x";
      const a = s.a[axis],
        b = s.b[axis];
      const run = { vertical, c: vertical ? s.a.x : s.a.y, r0: Math.min(a, b), r1: Math.max(a, b) };
      if (opening) return place(run, segs, a, a < b === word.endsWith(".end") ? 1 : -1, raw);
      const origin = hostedDatumDistance(attach, segs, total, 0, ctx, what);
      if (origin === null) return null;
      const forward = a < b;
      return place(run, segs, a + (forward ? origin : -origin), forward !== (word === "end") ? 1 : -1, raw);
    },
    run(run: Run, bodies: readonly WallSegment[], placed: OnRun, relation: OpeningRelation) {
      const end = placed.anchor.end;
      const result = place(run, bodies, run[end], end === "r0" ? 1 : -1, placed.v!, relation);
      return result && { ...result, relation };
    },
  };
}
