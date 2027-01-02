/**
 * Which face of its wall a window's or a door's `reveal` names, and so where its frame stands (card RM9.1112; the clauses:
 * `src/elements/reveal.ts`).
 *
 * The face is read once the storey stands ({@link settleReveals}), after every component is placed and every opening
 * is on its wall's line, by the very probes that place the sill ({@link openingSides} over {@link floorBoxes}): a
 * window measured from `outside` has its sill on that face, whichever way its wall runs and however it was mirrored.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): an opening that writes `reveal` pays one step per element of the storey
 * for the floors, once a storey, then one per floor at each probe and the edges of those it may stand on, before the
 * reading. One that is refused pays the same for each room of the storey, to name those beside it. An opening that
 * writes neither clause pays nothing.
 */

import { isOnHost, onFace, openingSides } from "./analyze/connectors.js";
import type { RoomBox } from "./analyze/rooms.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { FRAME_DEPTH, type Reveal, type RevealClauses, REVEAL_FACES } from "./elements/reveal.js";
import { chargeSteps, currentStepSite, elementSite, stepSite } from "./expr.js";
import type { WallSegment } from "./geometry.js";
import { VERTEX_EPS } from "./geometry/polygon.js";
import { pointInRect } from "./geometry/rect.js";
import type { RDoor, ResolvedElement, RWindow } from "./ir.js";
import { carryPrefix } from "./ir/side-tables.js";
import { pushAll } from "./many.js";
import { fmtMessage } from "./num-format.js";
import { floorBoxes } from "./opening-schedule.js";

/** Under this, mm, a distance and a frame fit: the lengths of a message are printed to it. */
const FIT_MM = 0.001;

/** What takes the clauses. */
type Framed = RWindow | RDoor;

/** The clauses that wrote an opening's distance and frame, in its statement. */
type Spans = Pick<RevealClauses, "revealSpan" | "frameSpan" | "bothSpan">;

/** Why a frame cannot stand where its clauses say; `side` where it is the face that could not be read. */
interface Refused {
  refused: Diagnostic;
  side?: true;
}

/**
 * Put every frame of the storey where its statement says. An opening whose clause cannot be read is drawn in the
 * middle, as one that writes none, and `report` is told why, unless `later` says its wall is one that goes (its
 * clauses are read again on the wall that takes it, by `refit`).
 */
export function settleReveals(
  elements: ResolvedElement[],
  hooks: {
    spans: (el: ResolvedElement) => Spans | undefined;
    copied: (from: ResolvedElement, to: ResolvedElement) => void;
    report: (el: ResolvedElement, d: Diagnostic) => void;
    later: (host: WallSegment) => boolean;
    /** A room of the storey was refused: which side has floor cannot be told, and that room's own error is the one to read. */
    roomsGone: boolean;
  },
):
  | { writes: (el: ResolvedElement) => boolean; refit: (o: Framed, host: WallSegment) => Reveal | undefined }
  | undefined {
  const written = new Map<ResolvedElement, Reveal>();
  let settle: ReturnType<typeof revealReader> | undefined;
  let gone: boolean | undefined;
  const site = currentStepSite();
  const read = (o: Framed, r: Reveal, host: WallSegment, quiet: boolean): Reveal | undefined => {
    elementSite(o);
    settle ??= revealReader(elements);
    const got = settle(o, r, host, hooks.spans(o));
    stepSite(site?.span, site?.file, site?.frame);
    if ("off" in got) return { ...r, off: got.off };
    if (quiet) return undefined;
    if (got.side) gone ??= hooks.roomsGone || elements.some(noFloor);
    if (!got.side || !gone) hooks.report(o, got.refused);
    return undefined;
  };
  for (const [i, el] of elements.entries()) {
    if ((el.kind !== "window" && el.kind !== "door") || !el._reveal || !el.host || !isOnHost(el)) continue;
    const { _reveal: r, ...rest } = el;
    const settled = read(el, r, el.host, hooks.later(el.host));
    const own = carryPrefix(el, { ...rest, ...(settled ? { _reveal: settled } : {}) } as Framed);
    elements[i] = own;
    written.set(own, r);
    hooks.copied(el, own);
  }
  if (written.size === 0) return undefined;
  return {
    writes: (el) => written.has(el),
    refit: (o, host) => {
      const r = written.get(o);
      return r && read(o, r, host, false);
    },
  };
}

/** A room that has its own error about its size, and so no floor to read a side from. */
const noFloor = (e: ResolvedElement): boolean =>
  e.kind === "room" && (e._errorValue === true || !(e.size.w > 0 && e.size.h > 0));

/** The storey's reading of one opening's clauses on its wall: where the frame's centre stands, or why it cannot. */
function revealReader(elements: readonly ResolvedElement[]) {
  let all: RoomBox[] | undefined;
  const floors = (): RoomBox[] => {
    if (!all) {
      chargeSteps(elements.length);
      all = floorBoxes(elements);
    }
    return all;
  };
  /** The floors of the rooms of each id, listed once a storey. */
  let byId: Map<string, RoomBox[]> | undefined;
  const rooms = (): Map<string, RoomBox[]> => {
    if (byId) return byId;
    chargeSteps(elements.length);
    byId = new Map();
    for (const e of elements) {
      if (e.kind !== "room") continue;
      const same = byId.get(e.id);
      if (same) pushAll(same, floorBoxes([e]));
      else byId.set(e.id, floorBoxes([e]));
    }
    return byId;
  };
  /** The side of `host` `boxes` stand on, seen from `o`: 1 along the normal, −1 against it, 0 on neither or on both. */
  const sideOf = (host: WallSegment, o: Framed, boxes: readonly RoomBox[]): { side: 1 | -1 | 0; both: boolean } => {
    const { plus, minus } = openingSides(host, o.at, (p, exact) => {
      chargeSteps(boxes.length);
      return boxes.some((b) => pointInRect(p.x, p.y, b, VERTEX_EPS) && onFace(p, b, exact, chargeSteps));
    });
    return { side: plus === minus ? 0 : plus ? 1 : -1, both: plus && minus };
  };
  /** The rooms the opening's own statement can name, each on one side of the wall. */
  const beside = (host: WallSegment, o: Framed): string[] => {
    const prefix = o._instance === undefined ? "" : `${o._instance}.`;
    chargeSteps(rooms().size);
    const ids: string[] = [];
    for (const [id, boxes] of rooms()) {
      if (!id.startsWith(prefix)) continue;
      const own = id.slice(prefix.length);
      if (!REVEAL_FACES.includes(own) && sideOf(host, o, boxes).side !== 0) ids.push(own);
    }
    return ids;
  };

  return (o: Framed, r: Reveal, host: WallSegment, spans: Spans | undefined): { off: number } | Refused => {
    const t = host.thickness;
    const mm = r.mm ?? 0;
    const frameFits = r.frame > 0 && r.frame <= t + FIT_MM;
    const fits = frameFits && mm >= 0 && mm + r.frame <= t + FIT_MM;
    if (r.from === undefined && fits) return { off: 0 };

    const { from } = r;
    const named = from !== undefined && !REVEAL_FACES.includes(from);
    const own = named ? (rooms().get(from) ?? []) : floors();
    const { side, both } = from === undefined ? { side: 1 as const, both: false } : sideOf(host, o, own);
    if (fits && side !== 0) return { off: side * (from === "outside" ? -1 : 1) * (t / 2 - mm - r.frame / 2) };

    // What can be written instead is offered whole, each text to stand where the error's span is: with a distance, a
    // frame and a face that are all good, so that none of them is the next error.
    const local = from !== undefined && o._instance !== undefined && from.startsWith(`${o._instance}.`);
    const face = from === undefined ? "" : local ? from.slice(o._instance!.length + 1) : from;
    const offer = (rest: string): string =>
      (from === undefined ? [] : side === 0 ? beside(host, o) : [face])
        .map((f) => `\`reveal ${f} ${rest}\``)
        .join(" or ");
    const refused = (d: Pick<Diagnostic, "code" | "message">, hint: string, span: Span | undefined): Diagnostic => ({
      severity: "error",
      ...d,
      message: `${o.kind === "door" ? "Door" : "Window"} "${o.id}" ${d.message}`,
      ...((span ?? o.span) ? { span: span ?? o.span } : {}),
      hints: [hint],
    });
    const wall = fmtMessage(t);
    /** With no room to name the face by, the frame goes to the middle: where `frame` is written already, by itself. */
    const middle = (depth: number): string =>
      r.drawn && depth === r.frame
        ? "No room here stands on one side of the wall alone, so take the `reveal` clause out: the frame then stands in the middle of the wall."
        : `No room here stands on one side of the wall alone, so write \`frame ${fmtMessage(depth)}\` with no \`reveal\`: the frame then stands in the middle of the wall.`;

    if (!frameFits) {
      // The frame alone, where what is left of the wall can hold one; else both clauses anew.
      const room = t - mm;
      const alone = from === undefined || (side !== 0 && mm >= 0 && room >= Math.min(1, t));
      // Written side by side they are one text to replace; with another clause between them, two.
      const apart = !alone && r.drawn && !spans?.bothSpan;
      const anew = alone ? "" : offer(apart ? "0" : `0 frame ${wall}`);
      const d = {
        code: "E_REVEAL_DEPTH",
        message: r.drawn
          ? `has a frame ${fmtMessage(r.frame)} mm deep in a wall ${wall} mm thick`
          : `stands in a wall ${wall} mm thick, and a frame is taken as ${FRAME_DEPTH} mm deep where none is written`,
      };
      if (!alone)
        return {
          refused: refused(
            d,
            !anew
              ? middle(t)
              : apart
                ? `Write both clauses anew, such as ${anew} here and \`frame ${wall}\` where the frame is written.`
                : `Write both clauses anew, such as ${anew}.`,
            !anew && apart ? spans?.frameSpan : (spans?.bothSpan ?? spans?.revealSpan),
          ),
        };
      const most = fmtMessage(room);
      const hint = r.drawn
        ? `Write a \`frame\` of more than 0 and at most ${most}, such as \`frame ${most}\`.`
        : `Write a \`frame\` of at most ${most} beside it, such as \`reveal ${face} ${fmtMessage(mm)} frame ${most}\`.`;
      return { refused: refused(d, hint, r.drawn ? spans?.frameSpan : spans?.revealSpan) };
    }
    if (!fits) {
      const most = fmtMessage(Math.max(0, t - r.frame));
      const anew = offer(most);
      const d = {
        code: "E_REVEAL_DEPTH",
        message: `does not fit its wall: a distance of ${fmtMessage(mm)} mm and a frame of ${fmtMessage(r.frame)} mm, in a wall ${wall} mm thick`,
      };
      return {
        refused: refused(
          d,
          anew ? `Write a distance from 0 to ${most}, such as ${anew}.` : middle(r.frame),
          spans?.revealSpan,
        ),
      };
    }
    const beyond = offer(fmtMessage(mm));
    const hint = beyond ? `Name the face by the room on that side: ${beyond}.` : middle(r.frame);
    const d =
      named && own.length === 0
        ? {
            code: "E_UNKNOWN_REF",
            message: `is measured from "${face}", which is not a room this plan or component can see`,
          }
        : {
            code: "E_REVEAL_SIDE",
            message: named
              ? `is measured from "${face}", which ${both ? "stands on both sides of" : "does not border"} its wall`
              : `is measured from the ${face} of its wall, which has floor on ${both ? "both sides" : "neither side"}`,
          };
    return { side: true, refused: refused(d, hint, spans?.revealSpan) };
  };
}
