/**
 * Where an opening's frame stands in the thickness of its wall (card RM9.1112, design
 * `docs/plans/product-roadmap/design/opening-depth.md`): `reveal outside|inside|<room> <mm>`, the distance from that
 * face of the wall to the near side of the frame, and `frame <mm>`, the frame's depth across the wall.
 *
 * The face is read once the storey stands ({@link settleReveals}), after every component is placed and every opening
 * is on its wall's line, by the very probes that place the sill ({@link openingSides} over {@link floorBoxes}): a
 * window measured from `outside` has its sill on that face, whichever way its wall runs and however it was mirrored.
 *
 * Step meter (`MAX_EVAL_STEPS`, `src/expr.ts`): an opening that writes `reveal` pays one step per element of the storey
 * for the floors, once a storey, then one per floor at each probe and the edges of those it may stand on, before the reading. An opening that
 * writes neither clause pays nothing.
 */

import { isOnHost, onFace, openingSides } from "../analyze/connectors.js";
import type { RoomBox } from "../analyze/rooms.js";
import type { WindowNode } from "../ast.js";
import { failExpected, isClause, type TailClause } from "../clause-order.js";
import type { Diagnostic } from "../diagnostics.js";
import { evaluateIn } from "../evaluator.js";
import { chargeSteps, currentStepSite, elementSite, type Expr, stepSite } from "../expr.js";
import type { WallSegment } from "../geometry.js";
import { VERTEX_EPS } from "../geometry/polygon.js";
import { pointInRect } from "../geometry/rect.js";
import { noteIdUse, pendRefSpan } from "../id-spans.js";
import type { ResolvedElement, RWindow } from "../ir.js";
import { carryPrefix } from "../ir/side-tables.js";
import { fmtMessage } from "../num-format.js";
import { floorBoxes } from "../opening-schedule.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";

/** A frame's depth where the statement writes none, mm: the 3D preview's own (`FRAME_DEPTH_MM`, archlang-3d). */
export const FRAME_DEPTH = 60;
/** The two faces named by the building; any other word after `reveal` is a room's id. */
export const REVEAL_FACES: readonly string[] = ["outside", "inside"];
/** Under this, mm, a distance and a frame fit: the lengths of a message are printed to it. */
const FIT_MM = 0.001;

export type RevealClauses = Pick<WindowNode, "reveal" | "revealSpan" | "frame" | "frameSpan">;

/** What a statement wrote, then, once the storey stands, where that puts the frame. */
export interface Reveal {
  /** The face as written, `outside`, `inside` or a room's id; absent where only `frame` is written. */
  from?: string;
  /** From that face to the frame's near side, mm. */
  mm?: number;
  /** The frame's depth across the wall, mm. */
  frame: number;
  /** `frame` was written, and so is drawn. */
  drawn?: true;
  /** The frame's centre off the wall's centreline along its normal, mm. Absent until settled. */
  off?: number;
}

/** The two clauses, each read only on the line of the word before it, its value on that line too. */
export function revealClauses(ctx: ParseCtx, out: RevealClauses, rank: number): TailClause[] {
  const sameLine = (): boolean => ctx.peek().line === ctx.peek(-1).line && ctx.peek().type !== "eof";
  const at = (word: string) => () => isClause(ctx, word) && !ctx.isStatementStart(word);
  const length = (after: string): Expr => {
    if (!sameLine()) ctx.fail(`Expected a length after \`${after}\`, on the same line`, ctx.peek(-1));
    return ctx.parseExpr();
  };
  return [
    {
      word: "reveal",
      rank,
      at: at("reveal"),
      read(keep) {
        const { start } = ctx.next();
        if (!sameLine() || ctx.peek().type !== "ident")
          failExpected(
            ctx,
            "Expected `outside`, `inside` or a room's id after `reveal`: the face of the wall the distance is measured from",
            REVEAL_FACES,
            { t: sameLine() ? ctx.peek() : ctx.peek(-1) },
          );
        const face = ctx.eatIdent();
        const mm = length(`reveal ${face.value}`);
        if (!keep) return;
        if (!REVEAL_FACES.includes(face.value)) pendRefSpan("reveal", face);
        out.reveal = { from: face.value, mm };
        out.revealSpan = { start, end: ctx.peek(-1).end };
      },
    },
    {
      word: "frame",
      rank: rank + 1,
      at: at("frame"),
      read(keep) {
        const { start } = ctx.next();
        const v = length("frame");
        if (!keep) return;
        out.frame = v;
        out.frameSpan = { start, end: ctx.peek(-1).end };
      },
    },
  ];
}

/** `r`'s keys in one order, the absent ones left out. */
export const revealInOrder = (r: RevealClauses): RevealClauses => ({
  ...(r.reveal ? { reveal: r.reveal, revealSpan: r.revealSpan } : {}),
  ...(r.frame !== undefined ? { frame: r.frame, frameSpan: r.frameSpan } : {}),
});

/** The clauses as numbers; nothing where neither is written. */
export function resolveReveal(n: WindowNode, ctx: ResolveCtx): { _reveal?: Reveal } {
  const { reveal: r, frame } = n;
  if (!r && frame === undefined) return {};
  if (r && !REVEAL_FACES.includes(r.from)) noteIdUse("room", r.from, n, "reveal");
  return {
    _reveal: {
      ...(r ? { from: r.from, mm: evaluateIn(ctx, r.mm) } : {}),
      frame: frame !== undefined ? evaluateIn(ctx, frame) : FRAME_DEPTH,
      ...(frame !== undefined ? { drawn: true as const } : {}),
    },
  };
}

/** A placed instance's: the room it names is the instance's own, and takes its prefix. */
export const placedReveal = (r: Reveal, nsId: (id: string) => string): Reveal =>
  r.from === undefined || REVEAL_FACES.includes(r.from) ? r : { ...r, from: nsId(r.from) };

/** The clauses as they print, each number as in a message: `reveal outside 100 frame 70`. */
export const revealText = ({ from, mm, frame, drawn }: Omit<Reveal, "off">): string =>
  [
    ...(from === undefined ? [] : [`reveal ${from} ${fmtMessage(mm ?? 0)}`]),
    ...(drawn ? [`frame ${fmtMessage(frame)}`] : []),
  ].join(" ");

/** Do two windows at one corner say the same of their frames? Their glass meets only then. */
export const sameReveal = (a: Reveal | undefined, b: Reveal | undefined): boolean =>
  a?.from === b?.from && a?.mm === b?.mm && a?.frame === b?.frame && a?.drawn === b?.drawn;

/** The clause that wrote `o`'s distance or frame, in its statement. */
type Spans = Pick<RevealClauses, "revealSpan" | "frameSpan">;

/** The storey's reading of one opening's clauses on its wall: where the frame's centre stands, or why it cannot. */
export interface RevealReader {
  settle(
    o: RWindow,
    host: WallSegment,
    spans: Spans | undefined,
  ): { off: number } | { refused: Diagnostic; side?: true };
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
): { refit: (o: RWindow, host: WallSegment) => Reveal | undefined } | undefined {
  const written = new Map<ResolvedElement, Reveal>();
  let reader: RevealReader | undefined;
  let gone: boolean | undefined;
  const site = currentStepSite();
  const read = (o: RWindow, r: Reveal, host: WallSegment, quiet: boolean): Reveal | undefined => {
    elementSite(o);
    reader ??= revealReader(elements);
    const got = reader.settle({ ...o, _reveal: r }, host, hooks.spans(o));
    stepSite(site?.span, site?.file, site?.frame);
    if ("off" in got) return { ...r, off: got.off };
    if (quiet) return undefined;
    if (got.side) gone ??= hooks.roomsGone || elements.some(noFloor);
    if (!got.side || !gone) hooks.report(o, got.refused);
    return undefined;
  };
  for (const [i, el] of elements.entries()) {
    if (el.kind !== "window" || !el._reveal || !el.host || !isOnHost(el)) continue;
    const { _reveal: r, ...rest } = el;
    const settled = read(el, r, el.host, hooks.later(el.host));
    const own = carryPrefix(el, { ...rest, ...(settled ? { _reveal: settled } : {}) } as RWindow);
    elements[i] = own;
    written.set(own, r);
    hooks.copied(el, own);
  }
  if (written.size === 0) return undefined;
  return {
    refit: (o, host) => {
      const r = written.get(o);
      return r && read(o, r, host, false);
    },
  };
}

/** A room that has its own error about its size, and so no floor to read a side from. */
const noFloor = (e: ResolvedElement): boolean =>
  e.kind === "room" && (e._errorValue === true || !(e.size.w > 0 && e.size.h > 0));

function revealReader(elements: readonly ResolvedElement[]): RevealReader {
  let all: RoomBox[] | undefined;
  const floors = (): RoomBox[] => {
    if (!all) {
      chargeSteps(elements.length);
      all = floorBoxes(elements);
    }
    return all;
  };
  let byId: Map<string, ResolvedElement[]> | undefined;
  const roomsCalled = (id: string): RoomBox[] => {
    if (!byId) {
      chargeSteps(elements.length);
      byId = new Map();
      for (const e of elements)
        if (e.kind === "room") {
          const same = byId.get(e.id);
          if (same) same.push(e);
          else byId.set(e.id, [e]);
        }
    }
    return floorBoxes(byId.get(id) ?? []);
  };
  /** The side of `host` `boxes` stand on, seen from `o`: 1 along the normal, −1 against it, 0 on neither or on both. */
  const sideOf = (host: WallSegment, o: RWindow, boxes: readonly RoomBox[]): { side: 1 | -1 | 0; both: boolean } => {
    const { plus, minus } = openingSides(host, o.at, (p, exact) => {
      chargeSteps(boxes.length);
      return boxes.some((b) => pointInRect(p.x, p.y, b, VERTEX_EPS) && onFace(p, b, exact, chargeSteps));
    });
    return { side: plus === minus ? 0 : plus ? 1 : -1, both: plus && minus };
  };
  /** The rooms the opening's own statement can name, each on one side of the wall. */
  const beside = (host: WallSegment, o: RWindow): string[] => {
    const prefix = o._instance === undefined ? "" : `${o._instance}.`;
    const ids: string[] = [];
    for (const e of elements) {
      if (e.kind !== "room" || !e.id.startsWith(prefix)) continue;
      const own = e.id.slice(prefix.length);
      if (!REVEAL_FACES.includes(own) && !ids.includes(own) && sideOf(host, o, roomsCalled(e.id)).side !== 0)
        ids.push(own);
    }
    return ids;
  };

  return {
    settle(o, host, spans) {
      const r = o._reveal!;
      const t = host.thickness;
      const mm = r.mm ?? 0;
      const refuse = (
        code: "E_REVEAL_SIDE" | "E_REVEAL_DEPTH" | "E_UNKNOWN_REF",
        message: string,
        hint: string,
        span = spans?.revealSpan ?? spans?.frameSpan ?? o.span,
      ): { refused: Diagnostic; side?: true } => ({
        ...(code === "E_REVEAL_DEPTH" ? {} : { side: true as const }),
        refused: {
          severity: "error",
          code,
          message: `Window "${o.id}" ${message}`,
          ...(span ? { span } : {}),
          hints: [hint],
        },
      });
      const local = (id: string): string =>
        o._instance !== undefined && id.startsWith(`${o._instance}.`) ? id.slice(o._instance.length + 1) : id;
      const face = r.from === undefined ? "outside" : local(r.from);

      if (!(r.frame > 0 && r.frame <= t + FIT_MM)) {
        const room = mm > 0 && mm < t ? t - mm : t;
        return refuse(
          "E_REVEAL_DEPTH",
          r.drawn
            ? `has a frame ${fmtMessage(r.frame)} mm deep in a wall ${fmtMessage(t)} mm thick`
            : `stands in a wall ${fmtMessage(t)} mm thick, and a frame is taken as ${FRAME_DEPTH} mm deep where none is written`,
          `Write a \`frame\` of more than 0 and at most ${fmtMessage(room)}, such as \`frame ${fmtMessage(room)}\`.`,
          spans?.frameSpan,
        );
      }
      if (!(mm >= 0 && mm + r.frame <= t + FIT_MM)) {
        const most = fmtMessage(Math.max(0, t - r.frame));
        return refuse(
          "E_REVEAL_DEPTH",
          `does not fit its wall: a distance of ${fmtMessage(mm)} mm and a frame of ${fmtMessage(r.frame)} mm, in a wall ${fmtMessage(t)} mm thick`,
          `Write a distance from 0 to ${most}, such as \`reveal ${face} ${most}\`.`,
        );
      }
      if (r.from === undefined) return { off: 0 };

      const named = !REVEAL_FACES.includes(r.from);
      const own = named ? roomsCalled(r.from) : floors();
      const { side, both } = sideOf(host, o, own);
      if (side === 0) {
        const rooms = beside(host, o).map((id) => `\`reveal ${id} ${fmtMessage(mm)}\``);
        const hint =
          rooms.length > 0
            ? `Name the face by the room on that side: ${rooms.join(" or ")}.`
            : `No room here stands on one side of the wall alone, so leave \`reveal\` out: \`frame ${fmtMessage(r.frame)}\` puts the frame in the middle of the wall.`;
        if (named && own.length === 0)
          return refuse(
            "E_UNKNOWN_REF",
            `is measured from "${face}", which is not a room this plan or component can see`,
            hint,
          );
        return refuse(
          "E_REVEAL_SIDE",
          named
            ? `is measured from "${face}", which ${both ? "stands on both sides of" : "does not border"} its wall`
            : `is measured from the ${face} of its wall, which has floor on ${both ? "both sides" : "neither side"}`,
          hint,
        );
      }
      const toward = side * (r.from === "outside" ? -1 : 1);
      return { off: toward * (t / 2 - mm - r.frame / 2) };
    },
  };
}
