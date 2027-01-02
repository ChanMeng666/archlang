/**
 * Where an opening's frame stands in the thickness of its wall (card RM9.1112, design
 * `docs/plans/product-roadmap/design/opening-depth.md`): `reveal outside|inside|<room> <mm>`, the distance from that
 * face of the wall to the near side of the frame, and `frame <mm>`, the frame's depth across the wall.
 *
 * What is read, resolved and printed of the two clauses; the face of the wall is read by `src/opening-reveal.ts`, once
 * the storey stands.
 */

import type { DoorNode, WindowNode } from "../ast.js";
import { failExpected, isClause, type TailClause } from "../clause-order.js";
import { evaluateIn } from "../evaluator.js";
import type { Expr } from "../expr.js";
import { noteIdUse, pendRefSpan } from "../id-spans.js";
import { fmtMessage } from "../num-format.js";
import type { ResolvedElement } from "../ir.js";
import type { ParseCtx, ResolveCtx } from "../registry.js";

/** A written frame's width along the wall, mm: the 3D preview's `FRAME_WIDTH_MM`. */
const FRAME_WIDTH_MM = 40;
/** How much of the wall's length each jamb of a written frame takes: at most a tenth of the opening. */
export const frameFace = (width: number): number => Math.min(FRAME_WIDTH_MM, width / 10);
/** A frame's depth where the statement writes none, mm: the 3D preview's own (`FRAME_DEPTH_MM`, archlang-3d). */
export const FRAME_DEPTH = 60;
/** The two faces named by the building; any other word after `reveal` is a room's id. */
export const REVEAL_FACES: readonly string[] = ["outside", "inside"];
export type RevealClauses = Pick<WindowNode, "reveal" | "revealSpan" | "frame" | "frameSpan" | "bothSpan">;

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

/**
 * Where the frame of a resolved window or door stands in the thickness of its wall, mm: its middle `offset` off the
 * wall's centreline, along the wall's normal (the side `swing in` opens to), and its `depth`. `undefined` where the
 * statement writes neither `reveal` nor `frame`, or one that was refused: the opening then stands in the middle.
 */
export function openingFrame(el: ResolvedElement): { offset: number; depth: number } | undefined {
  const r = el.kind === "window" || el.kind === "door" ? el._reveal : undefined;
  return r?.off === undefined ? undefined : { offset: r.off, depth: r.frame };
}

/** The two clauses, each read only on the line of the word before it, its value on that line too. */
export function revealClauses(ctx: ParseCtx, out: RevealClauses, rank: number): TailClause[] {
  const sameLine = (): boolean => ctx.peek().line === ctx.peek(-1).line && ctx.peek().type !== "eof";
  const at = (word: string) => () => isClause(ctx, word) && !ctx.isStatementStart(word);
  const length = (after: string): Expr => {
    if (!sameLine()) ctx.fail(`Expected a length after \`${after}\`, on the same line`, ctx.peek(-1));
    return ctx.parseExpr();
  };
  /** Keep one clause's span, and the two together where nothing stands between them. */
  const written = (own: "revealSpan" | "frameSpan", start: number, before: number): void => {
    const end = ctx.peek(-1).end;
    out[own] = { start, end };
    const other = out[own === "frameSpan" ? "revealSpan" : "frameSpan"];
    if (other?.end === before) out.bothSpan = { start: other.start, end };
  };
  return [
    {
      word: "reveal",
      rank,
      at: at("reveal"),
      read(keep) {
        const before = ctx.peek(-1).end;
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
        written("revealSpan", start, before);
      },
    },
    {
      word: "frame",
      rank: rank + 1,
      at: at("frame"),
      read(keep) {
        const before = ctx.peek(-1).end;
        const { start } = ctx.next();
        const v = length("frame");
        if (!keep) return;
        out.frame = v;
        written("frameSpan", start, before);
      },
    },
  ];
}

/** `r`'s keys in one order, the absent ones left out. */
export const revealInOrder = (r: RevealClauses): RevealClauses => ({
  ...(r.reveal ? { reveal: r.reveal, revealSpan: r.revealSpan } : {}),
  ...(r.frame !== undefined ? { frame: r.frame, frameSpan: r.frameSpan } : {}),
  ...(r.bothSpan ? { bothSpan: r.bothSpan } : {}),
});

/** The clauses as numbers; nothing where neither is written. */
export function resolveReveal(n: WindowNode | DoorNode, ctx: ResolveCtx): { _reveal?: Reveal } {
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

/** The clauses of one opening before and after an edit, for `impact` and `diff`. */
export const revealChange = (was: string, is: string): string => `frame in the wall: ${was} → ${is}`;
