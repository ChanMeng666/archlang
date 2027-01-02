/**
 * Card RM9.950: a long room or ground name, or a long `dim … text`, never runs off the page.
 *
 * {@link keepOnPage} runs once per storey, after every pass that places text. A page whose edge cuts no
 * text is laid out as it always was, byte for byte. A text the edge cuts is set again at the size it has,
 * in the fewest lines that find a place wholly on the page and clear of every text, line, symbol and wall:
 *
 *  - a **name**, its area figure with it, on its own ground first, then on open paper beside it, where it
 *    is nearer its own ground than any other. A pinned name keeps its point and only wraps, and one pinned off the page stays. A name led off
 *    its floor (card AL3b) stays where its leader ends;
 *  - a **written dimension** slides along its own line, whose middle stays beside the text, and its further
 *    lines stack away from that line.
 *
 * Any other text, and one with no such place, stays and becomes {@link SceneNode.marginInk}: the margins
 * grow to hold it, which may only move the drawing across its sheet. Where the page then outgrows its
 * paper the pipeline says so (`W_DRAWING_OVERFLOW`), naming the text. The pass repeats, since a margin moves
 * the page; its last round holds every text past the drawing's margins, so it ends with none cut.
 *
 * A line ends at a space, or beside a full-width character, which needs none: never before closing
 * punctuation nor after an opening bracket.
 *
 * `drawScene` calls it, through its renderers, only when the edge cuts a text, so the playground loads it
 * only for such a plan.
 *
 * Bounded by a count, never time ({@link MAX_EDGE_WORK}, shared out by storey): each character of a form
 * tried, each place, each index cell a place covers, and each vertex read against it. Past it nothing more
 * moves and the margins hold the rest.
 */
import { innerProduct, midpointOf, pointAt, translated } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { outdoorRing } from "./elements/outdoor.js";
import { normal, sub, unit } from "./geometry.js";
import { GridIndex } from "./geometry/grid-index.js";
import { distPointToSegment, pointInPolygon } from "./geometry/polygon.js";
import type { BBox } from "./geometry/rect.js";
import { echoName } from "./element-name.js";
import { roomRing } from "./geometry/room-ring.js";
import type { ResolvedElement, ResolvedPlan } from "./ir.js";
import { type DrawnLeader, type ElementNodes, segmentEntersRing, shapesOf } from "./label-fit.js";
import { wallQuads } from "./label-placement.js";
import type { SceneNode, ScenePrim } from "./scene.js";
import {
  balancedLines,
  type Box,
  emptyBox,
  grow,
  inkExtent,
  LABEL_LINE_PITCH,
  textBox,
  textLeaves,
} from "./text-layout.js";
import { inkWidth, WIDE } from "./text-metrics.js";

type TextPrim = Extract<ScenePrim, { t: "text" }>;

/** The units one plan's storeys may spend between them. */
export const MAX_EDGE_WORK = 600_000;
/** The line counts tried, in order. */
const LINES = [1, 2, 3, 4, 5, 6, 8, 10, 13, 17, 22, 30];
/** How many places are tried along each axis, and along a dimension's line. */
const STEPS = 24;
/** How far off its own ground a name may stand, in its font size. */
const BESIDE = 4;
/** Rounds that look for places, before one that only grows the margins. */
const ROUNDS = 4;
/** The index's cells along the page's longer side. */
const CELLS = 32;
/** The texts one message names. */
const NAMED = 3;

/** The page as the nodes now lay it out. */
export interface Laid {
  page: BBox;
  /** The laid-out content, which the page always holds. */
  content: BBox;
  /** Where the bottom chrome starts, which no text is moved into. */
  below: number;
}

/** A break a line may end at without a space: taken out again once the lines are cut. */
const MARK = "\u0001";

/** `value` in `n` lines, or `null` when it has fewer pieces. */
export function wrapped(value: string, n: number): string[] | null {
  const open = value
    .replace(new RegExp(`[（「『《【〈〔]*${WIDE.source}`, "g"), `${MARK} $&`)
    .replace(new RegExp(`${WIDE.source}(?=\\w)`, "g"), `$&${MARK} `);
  return balancedLines(open, n)?.map((l) => l.replaceAll(`${MARK} `, "").replaceAll(MARK, "")) ?? null;
}

const boxOf = (ring: readonly Point[]): Box => {
  const b = emptyBox();
  for (const p of ring) grow(b, p);
  return b;
};
/** What a text covers, with a little air. */
const quad = (p: TextPrim): Point[] => textBox({ ...p, size: p.size * 1.2 }, inkExtent(p).w + p.size * 0.4).rect;
/** Does any part of `ring` lie in the text's box `q`, or `q` in it? */
const meets = (q: readonly Point[], ring: readonly Point[]): boolean =>
  ring.some((a, i) => segmentEntersRing(a, ring[(i + 1) % ring.length]!, q)) ||
  (ring.length > 2 && pointInPolygon(q[0]!.x, q[0]!.y, ring));
const shifted = (p: Point, by: Point): Point => pointAt(p.x + by.x, p.y + by.y);
const awayFrom = (c: Point, ring: readonly Point[]): number =>
  ring.reduce((d, a, i) => Math.min(d, distPointToSegment(c, a, ring[(i + 1) % ring.length]!)), Infinity);

/** One drawn thing: a line (two points), or a closed shape. */
interface Thing {
  ring: readonly Point[];
  /** The node it is drawn by (none for a wall) and what it drew there: a text that has moved on is no longer here. */
  at: number;
  prim?: ScenePrim;
}

/**
 * Move or wrap what the edge of `first`'s page cuts, `nodes` changed in place, node for node. `lay` lays the
 * page out from `nodes` as they stand. Returns the last layout, and the warning to give if that page is
 * larger than its paper: none when no text made it larger.
 */
export function keepOnPage<T extends Laid>(
  ir: ResolvedPlan,
  nodes: SceneNode[],
  drawn: readonly ElementNodes[],
  leaders: readonly DrawnLeader[],
  first: T,
  lay: () => T,
): { laid: T; warning?: string } {
  const stuck: string[] = [];
  let work = MAX_EDGE_WORK / (ir._storeyCount ?? 1);
  const cell = Math.max(first.page.w, first.page.h) / CELLS;
  let things: GridIndex<Thing> | undefined;
  const add = (ring: readonly Point[], at: number): void =>
    things!.insert(boxOf(ring), { ring, at, prim: nodes[at]?.prim });
  const grounds: { el: ResolvedElement; ring: readonly Point[] }[] = [];
  for (const { el } of drawn)
    if (el.kind === "room" || el.kind === "outdoor")
      grounds.push({ el, ring: el.kind === "room" ? roomRing(el) : outdoorRing(el) });
  const index = (): void => {
    things = new GridIndex(cell);
    nodes.forEach(({ prim, layer, paint }, i) => {
      if (layer === "wallFill" || layer === "wallFace") return;
      const edges = (ring: readonly Point[], open = 0): void => {
        for (let k = open; k < ring.length; k++) add([ring.at(k - 1)!, ring[k]!], i);
      };
      if (prim.t === "text") add(quad(prim), i);
      else if (prim.t === "line") add([prim.a, prim.b], i);
      else if (prim.t === "arc") {
        const { center, r, start, end, sweep } = prim;
        const swing: ScenePrim = { t: "path", loops: [{ start, edges: [{ t: "arc", center, r, to: end, sweep }] }] };
        for (const run of shapesOf(swing)) edges(run, 1);
      } else {
        const filled = paint.fill !== undefined && paint.fill !== "none";
        // A floor or ground is no obstacle ({@link reads} tells one from another), its drawn edge is. So is an
        // outline's own line, not what it holds: the lot's holds the whole drawing.
        if (layer !== "floor" && filled) for (const ring of shapesOf(prim)) add(ring, i);
        else if (paint.stroke !== undefined && paint.stroke !== "none") for (const ring of shapesOf(prim)) edges(ring);
      }
    });
    for (const ring of wallQuads(ir)) add(ring, -1);
  };
  /** Is `q` clear of everything drawn but the nodes `from` to `to`? */
  const clear = (q: readonly Point[], from: number, to: number): boolean => {
    const b = boxOf(q);
    work -= ((b.maxX - b.minX) / cell + 2) * ((b.maxY - b.minY) / cell + 2);
    let free = work >= 0;
    if (free)
      things!.forEach(b, (t) => {
        if (!free) return;
        work -= t.ring.length;
        free = work >= 0 && ((t.at >= from && t.at < to) || nodes[t.at]?.prim !== t.prim || !meets(q, t.ring));
      });
    return free;
  };

  /** Set the texts of one element again, at the first clear place; `false` when there is none. */
  const place = ({ el, from, to }: ElementNodes, at: number[], { page, below }: Laid): boolean => {
    const [name, ...rest] = at.map((i) => nodes[i]!.prim) as [TextPrim, ...TextPrim[]];
    const { size } = name;
    const pitch = size * LABEL_LINE_PITCH;
    const own = grounds.find((g) => g.el === el)?.ring;
    if ((!own && el.kind !== "dim") || leaders.some((l) => l.room === el.id)) return false;
    // More ink than the page has room for, in any form.
    if (inkWidth(name.value, size) * pitch > page.w * page.h) return false;
    const pinned = el.kind === "room" && el.labelAt !== undefined;
    const sheet = {
      minX: page.x + size,
      minY: page.y + size,
      maxX: page.x + page.w - size,
      maxY: Math.min(page.y + page.h - size, below),
    };

    /** Does a name there read as its own ground's: on it, or off every other and nearer it than any? */
    const reads = (quads: readonly Point[][], home: boolean): boolean => {
      if (!own || pinned) return true;
      if (home ? !quads.every((q) => q.every((p) => pointInPolygon(p.x, p.y, own))) : quads.some((q) => meets(q, own)))
        return false;
      const c = midpointOf(quads[0]![0]!, quads[0]![2]!);
      const d = awayFrom(c, own);
      return grounds.every(({ el: o, ring }) => {
        work -= ring.length + own.length;
        if (work < 0) return false;
        if (o === el) return true;
        // A ground that holds the whole of this one lies under it: a lawn with the house on it.
        if (own.every((p) => pointInPolygon(p.x, p.y, ring))) return true;
        return !quads.some((q) => meets(q, ring)) && (home || awayFrom(c, ring) > d);
      });
    };

    for (const home of own && !pinned ? [true, false] : [true])
      for (const n of LINES) {
        work -= name.value.length;
        if (work < 0) return false;
        const lines = n > 1 ? wrapped(name.value, n) : [name.value];
        if (!lines) break;
        const { block, ...one } = name;
        const drop = ((lines.length - (block?.lines.length ?? 1)) * pitch) / 2;
        // The texts in this form where the name now stands, and what they cover.
        const prims: TextPrim[] = [
          { ...one, ...(lines.length > 1 ? { block: { lines, pitch } } : {}) },
          ...rest.map((r) => ({ ...r, at: pointAt(r.at.x, r.at.y + drop) })),
        ];
        const quads = prims.map(quad);
        const b = boxOf(quads.flat());
        // How far to move them.
        const moves: { by: Point; far: number; flipped?: boolean }[] = [];
        if (el.kind === "dim") {
          const turn = ((name.rotate ?? 0) * Math.PI) / 180;
          const along = pointAt(Math.cos(turn), Math.sin(turn));
          const across = normal(along);
          const mid = translated(midpointOf(el.from, el.to), normal(unit(sub(el.to, el.from))), el.offset);
          const off = sub(name.at, mid);
          const was = innerProduct(off, along);
          const near = innerProduct(off, across) < 0 ? -1 : 1;
          const half = inkExtent(prims[0]!).w / 2;
          for (const side of [near, -near])
            for (let k = -STEPS; k <= STEPS; k++) {
              const s = (half * k) / STEPS;
              const foot = translated(mid, across, side * (size * 0.7 + ((lines.length - 1) * pitch) / 2));
              // The other side of the line costs more than any slide along it.
              const far = Math.abs(s - was) + (side === near ? 0 : 2 * half);
              moves.push({ by: sub(translated(foot, along, s), name.at), far, flipped: side !== near });
            }
        } else if (pinned) moves.push({ by: pointAt(0, 0), far: 0 });
        else {
          const ground = boxOf(own!);
          const range = (lo: "minX" | "minY", hi: "maxX" | "maxY"): number[] => {
            const reach = home ? 0 : BESIDE * size + b[hi] - b[lo];
            const from = Math.max(sheet[lo], ground[lo] - reach) - b[lo];
            const to = Math.min(sheet[hi], ground[hi] + reach) - b[hi];
            if (from > to) return [];
            const steps = Array.from({ length: STEPS + 1 }, (_, k) => from + ((to - from) * k) / STEPS);
            return [Math.min(Math.max(0, from), to), ...steps];
          };
          const ys = range("minY", "maxY");
          for (const x of range("minX", "maxX"))
            for (const y of ys) moves.push({ by: pointAt(x, y), far: Math.hypot(x, y) });
        }
        for (const { by, flipped } of moves.sort((p, q) => p.far - q.far)) {
          if (--work < 0) return false;
          if (b.minX + by.x < sheet.minX || b.maxX + by.x > sheet.maxX) continue;
          if (b.minY + by.y < sheet.minY || b.maxY + by.y > sheet.maxY) continue;
          const there = quads.map((q) => q.map((p) => shifted(p, by)));
          // A dimension's own extension lines run to the side its text is not on.
          const [f, t] = flipped ? [at[0]!, at[0]! + 1] : [from, to];
          if (!there.every((q) => clear(q, f, t)) || !reads(there, home)) continue;
          at.forEach((i, k) => {
            nodes[i] = { ...nodes[i]!, prim: { ...prims[k]!, at: shifted(prims[k]!.at, by) } };
            add(there[k]!, i);
          });
          return true;
        }
      }
    return false;
  };

  // A name its author pinned off the page is no long text: `W_ROOM_LABEL_OUTSIDE` has told them, and it stays.
  const { x, y, w, h } = first.page;
  const off = new Set<number>();
  for (const { el, from, to } of drawn) {
    const p = el.kind === "room" ? el.labelAt : undefined;
    if (p && (p.x < x || p.y < y || p.x > x + w || p.y > y + h)) for (let i = from; i < to; i++) off.add(i);
  }

  let laid = first;
  const moved = new Set<number>();
  for (let round = 0; ; round++) {
    const cut = new Set<number>();
    nodes.forEach(({ prim, marginInk }, i) => {
      if (marginInk || off.has(i)) return;
      const edge = round < ROUNDS ? laid.page : laid.content;
      // The bottom chrome comes up once a text above it has moved away: one moved earlier stays clear of it.
      const deep = moved.has(i) ? Math.min(edge.h, laid.below - edge.y) : edge.h;
      if (textLeaves(prim, { ...edge, h: deep })) cut.add(i);
    });
    if (cut.size === 0 || round > ROUNDS) break;
    if (round < ROUNDS) {
      if (!things) index();
      for (const e of drawn) {
        const at: number[] = [];
        let any = false;
        for (let i = e.from; i < e.to; i++) {
          const { prim, layer } = nodes[i]!;
          if (prim.t === "text" && (layer === "labels" || layer === "dims")) at.push(i);
          any ||= cut.has(i);
        }
        if (any && at.length > 0 && work > 0 && place(e, at, laid))
          for (const i of at) {
            cut.delete(i);
            moved.add(i);
          }
      }
    }
    for (const i of cut) {
      const n = nodes[i]!;
      if (textLeaves(n.prim, laid.page)) stuck.push((n.prim as TextPrim).value);
      nodes[i] = { ...n, marginInk: true };
    }
    laid = lay();
  }
  if (stuck.length === 0 || !(laid.page.w > w || laid.page.h > h)) return { laid };
  const named = stuck.slice(0, NAMED).map((t) => `"${echoName(t, 60)}"`);
  const more = stuck.length > NAMED ? ` and ${stuck.length - NAMED} more` : "";
  return {
    laid,
    warning:
      `The page grew past its paper to hold ${named.join(", ")}${more}: no clear place for that text was found on ` +
      `the sheet at its size. Shorten it, or use a larger sheet.`,
  };
}
