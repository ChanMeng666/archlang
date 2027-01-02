/** `opening [id=] at (x,y) width N [wall ref] [head <mm>]` — a leaf-less cased opening: a gap in
 *  the host wall (no door leaf, no glazing) that still connects the two spaces. The clauses
 *  after the placement come in any order (`src/clause-order.ts`). */

import { doorwayJambs, readDoorwayWidth } from "./curved-jambs.js";
import { noteIdUse } from "../id-spans.js";
import type { OpeningNode } from "../ast.js";
import { evaluateIn } from "../evaluator.js";
import type { ElementDef, ParseCtx, ResolveCtx, TransformCtx } from "../registry.js";
import type { CadPart, SceneNode } from "../scene.js";
import { cadTurnOf } from "../scene.js";
import type { ROpening } from "../ir.js";
import { distPointToWallSegment, onWallReach, segmentDirAt } from "../geometry.js";
import {
  leadOf,
  parseAttachTarget,
  percentOf,
  placedBy,
  resolveOpeningLead,
  strayWallClause,
  wallClause,
} from "../attach.js";
import { fixesFrom, noteOpeningLines, offWallFix, settleOffWall, openingWidthFix } from "../fix-producers.js";
import { canAttach, offWallHint, reprint } from "./reprint.js";
import { openingCover, passageCover } from "./glyph-lib.js";
import { noteSquare, noteWidth, parseSnapLength } from "../ir/silent-accepts.js";
import {
  heightsInOrder,
  hostWallHeight,
  type OpeningHeightClauses,
  openingHeightClauses,
  resolveOpeningHeights,
} from "../datum.js";
import { missingClause, readClauses } from "../clause-order.js";

/**
 * A cased opening's (unpainted) cover: on a curved host, when `curved`, the cut's sector
 * (`openingCover`); else, and on every straight host, the rectangle along the tangent, which is what
 * the annotation passes read for an opening on a curve (`annotationFootprint`, card ARC-W1).
 */
function drawOpening(op: ROpening, curved: boolean): SceneNode[] {
  const seg = op.host;
  if (!seg) return [];
  // No head/lintel line. A cased opening used to draw one dashed line at each wall
  // face, a convention borrowed from a drawing where the wall was NOT severed. With a
  // real hole in the poché those two lines re-bridge the gap the joinery just opened,
  // which is the opposite of what the passage means — so they are gone, with no
  // opt-in.
  return [
    {
      layer: "openings",
      prim: passageCover(seg, op, segmentDirAt(seg, op.at), curved),
      paint: { fill: "none" },
    },
  ];
}

export const opening: ElementDef = {
  kind: "opening",
  keyword: "opening",
  // `set` applies no bare word to this kind: its resolver reads nothing from `ctx.defaults`.
  setWords: {},

  parse(ctx: ParseCtx): OpeningNode {
    const kw = ctx.eatKeyword("opening");
    const id = ctx.parseIdOpt();
    const { at, attach, between } = parseAttachTarget(ctx, true);
    // The clauses after the placement, in any order, each once (`src/clause-order.ts`), laid
    // out after in the old order, so an opening written in that order keeps its tree.
    let width: OpeningNode["width"] | undefined;
    const wall: Pick<OpeningNode, "wall"> = {};
    const heights: OpeningHeightClauses = {};
    readClauses(ctx, "opening", [
      {
        word: "width",
        rank: 1,
        required: true,
        read(keep) {
          ctx.next();
          const v = readDoorwayWidth(ctx, parseSnapLength);
          if (keep) width = v;
        },
      },
      ...(at
        ? [wallClause(ctx, 2, (ref) => (wall.wall = ref))]
        : [strayWallClause(ctx, "opening", placedBy(attach, between))]),
      // The vertical datum: `head` only. A cased opening's sill is the floor.
      ...openingHeightClauses(ctx, heights, { sill: false }, 3),
    ]);
    if (width === undefined) missingClause(ctx, { what: "opening", id, start: kw.start }, "width", "width <mm>");
    const node: OpeningNode = {
      kind: "opening",
      id,
      width,
      line: kw.line,
      ...(at ? { at } : {}),
      ...(attach ? { attach } : {}),
      ...(between ? { between } : {}),
    };
    Object.assign(node, wall, heightsInOrder(heights));
    return noteOpeningLines(node, ctx.peek(-1).line);
  },

  idPrefix: () => "opening",

  resolve(node, ctx: ResolveCtx): ROpening {
    const n = node as OpeningNode;
    noteIdUse("wall", n.wall, n, "wall");
    const id = ctx.id;
    const wv = evaluateIn(ctx, n.width);
    noteSquare(ctx, `Opening "${id}"`, "an opening's width", n.width, wv, n.span);
    const width = ctx.snap(wv) || wv;
    noteWidth(ctx, "Opening", n.width, wv, width, n.span);
    if (width <= 0) {
      ctx.diag({
        severity: "error",
        message: `Opening "${id}" must have a positive width`,
        code: "E_OPENING_WIDTH",
        span: n.span,
        ...fixesFrom(reprint(ctx, n, "width", "width", () => openingWidthFix(n))),
      });
    }
    // A cased opening is drawn FULL HEIGHT unless the author says otherwise, so its `head`
    // default is the host wall's own height rather than a constant — the one opening whose
    // default is a lookup (see `CASED_OPENING_HEAD`, which is only what this evaluates to
    // in a default storey).
    const heights = (host: ReturnType<typeof ctx.hostSegment>): { head: number; _head?: number } => {
      const full = lead?.unplaced?.wall?.height ?? hostWallHeight(host, ctx.walls, ctx.storeyHeight);
      const { sill: _, ...heads } = resolveOpeningHeights(
        ctx,
        `Opening "${id}"`,
        n,
        { sill: 0, head: full },
        host,
        n.span,
        false,
        lead?.unplaced,
      );
      return heads;
    };
    // Attached or relational: the point + host come from the named wall, or from the rooms
    // (ADR 0028 §5); no off-wall check.
    const lead = resolveOpeningLead(n, "opening", width, ctx, `Opening "${id}"`, wv);
    const at = lead ? lead.at : ctx.snapPt(ctx.evalPt(n.at!));
    if (!lead) offWallFix(ctx, n, at, percentOf, reprint, canAttach, offWallHint);
    const host = lead ? lead.host : ctx.hostSegment(at, n.wall);
    const relation = lead?.relation;
    return {
      kind: "opening",
      id,
      at,
      width,
      host,
      ...(!lead &&
      n.wall !== undefined &&
      n.wall !== "partition" &&
      host &&
      distPointToWallSegment(at, host) > onWallReach(host.thickness)
        ? { _hostNamed: true as const }
        : {}),
      ...doorwayJambs(host, width, ctx, n),
      ...heights(host),
      span: n.span,
      ...lead?.measured,
      ...lead?.attached,
      ...(relation ? { _placement: "relational" as const, _relation: relation } : {}),
      ...(lead && host ? leadOf(n, relation !== undefined) : {}),
    };
  },

  settle: settleOffWall,
  bounds: () => [],
  /** Its centre and width (see `door.measures`). */
  measures(resolved): number[] {
    const o = resolved as ROpening;
    return [o.at.x, o.at.y, o.width];
  },

  /** At most 1 primitive (the drawing budget, `MAX_DRAW_UNITS`): the opening cover. */
  drawCost: () => 1,

  render(resolved): SceneNode[] {
    return drawOpening(resolved as ROpening, true);
  },
  /** On a curve, the tangent rectangle: what the label, tag and north-arrow passes read (card ARC-W1). */
  annotationFootprint(resolved): SceneNode[] | undefined {
    const op = resolved as ROpening;
    return op.host && openingCover(op.host, op.at, op.width, op.jambs) ? drawOpening(op, false) : undefined;
  },
  /**
   * A block at the opening's centre, in the frame of its wall, so a CAD file counts and finds the
   * passage as it does a door. The block holds what a flat file holds for it, which is nothing:
   * the jambs are the walls' own ends, and the cover is never painted.
   */
  cadPart(resolved): CadPart | undefined {
    const op = resolved as ROpening;
    if (!op.host) return undefined;
    return { t: "block", name: `OPENING-${op.width}`, at: op.at, turn: cadTurnOf(segmentDirAt(op.host, op.at)) };
  },
  /** The frame's action on a cased opening (`frame.ts`'s `transformElement` calls this). */
  transform(resolved, t: TransformCtx): ROpening {
    const el = resolved as ROpening;
    const { id } = t;
    return { ...el, id, at: t.point(el.at), host: el.host ? t.segment(el.host) : null };
  },
};
