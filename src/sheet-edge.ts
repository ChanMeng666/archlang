/**
 * Card RM9.950: a long room or ground name, or a long `dim … text`, never runs off the page.
 *
 * {@link keepOnPage} runs once per storey, after every pass that places text. A page whose edge cuts no
 * text is laid out as it always was, byte for byte. A text the edge cuts is set again at the size it has,
 * in the fewest lines that find a place wholly on the page and clear of every text, line, symbol and wall,
 * and of the page's own marks (the north arrow, and the band of the scale bar, title block and tables):
 *
 *  - a **name**, its area figure with it, on its own ground first, then on open paper beside it, on no other
 *    ground and nearer its own than any other. A room inside another, or on a lawn, is nearer that one
 *    wherever its name goes. So its name, on open paper or on the lawn, is led: a line to a dot on its own
 *    floor, which crosses only the walls of the rooms it leaves. A ground's name is never led. A pinned name
 *    keeps its point and only wraps, and one pinned off the page stays. A name the label fit led (card AL3b)
 *    stays where its leader ends;
 *  - a **written dimension** slides along its own line, whose middle stays beside the text, or crosses to its
 *    other side, and its further lines stack away from that line. It stays nearer that line than any other
 *    dimension's, and never between it and another one close beside it.
 *
 * Any other text, and one with no such place, stays and becomes {@link SceneNode.marginInk}: the margins
 * grow to hold it, which may only move the drawing across its sheet. Where the page is then larger than its
 * paper the pipeline says so (`W_DRAWING_OVERFLOW`), naming the text. The pass repeats, since a margin moves
 * the page; its last round holds every text past the drawing's margins, so it ends with none cut.
 *
 * A line ends at a space, or beside a full-width character, which needs none: always between whole characters
 * (`clusterEnd`), never before closing punctuation nor after an opening bracket.
 *
 * `drawScene` calls it, through its renderers, only when the edge cuts a text, so the playground loads it
 * only for such a plan.
 *
 * Bounded by a count, never time ({@link MAX_EDGE_WORK}, shared out by storey), charged before the work it
 * counts: building the index and each query of it (`costedOverlapIndex`), each form's characters, each place,
 * and each pair of sides read one against another. Past it nothing more moves and the margins hold the rest.
 */
import { innerProduct, midpointOf, pointAt, translated } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { outdoorRing } from "./elements/outdoor.js";
import { normal, sub, unit } from "./geometry.js";
import { costedOverlapIndex } from "./geometry/grid-index.js";
import { distPointToSegment, pointInPolygon } from "./geometry/polygon.js";
import type { BBox } from "./geometry/rect.js";
import { echoName } from "./element-name.js";
import { roomRing } from "./geometry/room-ring.js";
import type { RDim, ResolvedElement, ResolvedPlan } from "./ir.js";
import {
  ARC_STEPS,
  type DrawnLeader,
  type ElementNodes,
  LEADER_DOT,
  leaderNodes,
  segmentEntersRing,
  shapesOf,
} from "./label-fit.js";
import { wallQuads } from "./label-placement.js";
import { pushAll } from "./many.js";
import type { SceneNode, ScenePrim } from "./scene.js";
import {
  balancedLines,
  type Box,
  boxesMeet,
  emptyBox,
  grow,
  inkExtent,
  LABEL_LINE_PITCH,
  textBox,
  textLeaves,
} from "./text-layout.js";
import { clusterEnd, hasWide, inkWidth } from "./text-metrics.js";

type TextPrim = Extract<ScenePrim, { t: "text" }>;

/** The units one plan's storeys may spend between them. */
export const MAX_EDGE_WORK = 600_000;
/** The line counts tried, in order. */
const LINES = [1, 2, 3, 4, 5, 6, 8, 10, 13, 17, 22, 30];
/** How many places are tried along each axis, and along a dimension's line. */
const STEPS = 24;
/** In the text's size: how far off its own ground a name may stand, and how near another dimension's line is beside it. */
const BESIDE = 4;
/** Rounds that look for places, before one that only grows the margins. */
const ROUNDS = 4;
/** The cells along the page's longer side: no thing is indexed smaller, so an arc's chords make the index no finer. */
const CELLS = 16;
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

/** What {@link keepOnPage} reads of the drawing. */
export interface EdgeInput<T extends Laid> {
  ir: ResolvedPlan;
  nodes: SceneNode[];
  /** The plan's elements, then the dimensions `dims auto` drew. */
  drawn: readonly ElementNodes[];
  autoDims: readonly ElementNodes[];
  /** The names already led; one led here is added. */
  leaders: DrawnLeader[];
  first: T;
  /** Lay the page out from `nodes` as they stand. */
  lay: () => T;
  /** The north arrow's ink on that page, where it keeps off `texts`; none when it is hidden. */
  arrow: (laid: T, texts: readonly ScenePrim[]) => BBox | undefined;
  /** A leader's stroke width. */
  thin: number;
}

const OPENING = /[([{（［｛「『《【〈〔“‘]$/;
const CLOSING = /^[)\]}）］｝」』》】〉〕”’、，。．；：！？・…ー々,.;:!?%％℃]/;
/** A break a line may end at without a space: taken out again once the lines are cut. */
const MARK = "\u0001";

/** `value` in `n` lines, or `null` when it has fewer pieces. */
export function wrapped(value: string, n: number): string[] | null {
  let open = "";
  let last = " ";
  for (let i = 0; i < value.length; ) {
    const end = clusterEnd(value, i);
    const next = value.slice(i, end);
    const free = last !== " " && next !== " " && (hasWide(last) || hasWide(next));
    if (free && !OPENING.test(last) && !CLOSING.test(next)) open += `${MARK} `;
    open += next;
    last = next;
    i = end;
  }
  return balancedLines(open, n)?.map((l) => l.replaceAll(`${MARK} `, "").replaceAll(MARK, "")) ?? null;
}

const boxOf = (ring: readonly Point[]): Box => {
  const b = emptyBox();
  for (const p of ring) grow(b, p);
  return b;
};
/** What a text covers, with a little air. */
const quad = (p: TextPrim): Point[] => textBox({ ...p, size: p.size * 1.2 }, inkExtent(p).w + p.size * 0.4).rect;
/** Does any part of `ring`, a line or a closed shape, lie in the text's box `q`, or `q` in it? */
const meets = (q: readonly Point[], ring: readonly Point[]): boolean =>
  crossed(ring, q) || (ring.length > 2 && pointInPolygon(q[0]!.x, q[0]!.y, ring));
/** Does any side of `ring` run into the text's box `q`? */
const crossed = (ring: readonly Point[], q: readonly Point[]): boolean =>
  ring.some((a, i) => segmentEntersRing(a, ring[(i + 1) % ring.length]!, q));
const shifted = (p: Point, by: Point): Point => pointAt(p.x + by.x, p.y + by.y);
const awayFrom = (c: Point, ring: readonly Point[]): number =>
  ring.reduce((d, a, i) => Math.min(d, distPointToSegment(c, a, ring[(i + 1) % ring.length]!)), Infinity);
/** No point of the ring `b` bounds is nearer `c` than this. */
const awayFromBox = (c: Point, b: Box): number =>
  Math.hypot(Math.max(b.minX - c.x, c.x - b.maxX, 0), Math.max(b.minY - c.y, c.y - b.maxY, 0));
const boxRing = ({ x, y, w, h }: BBox): Point[] => [
  pointAt(x, y),
  pointAt(x + w, y),
  pointAt(x + w, y + h),
  pointAt(x, y + h),
];
/** The line from `a` to `b` as a strip `wide` across. */
const strip = (a: Point, b: Point, wide: number): Point[] => {
  const off = normal(unit(sub(b, a)));
  const edge = (p: Point, side: number): Point => translated(p, off, (side * wide) / 2);
  return [edge(a, 1), edge(b, 1), edge(b, -1), edge(a, -1)];
};

/** A room or a surface, and its nodes. */
interface Ground extends ElementNodes {
  ring: readonly Point[];
  box: Box;
}

/** Thrown when the count is spent, before the work it was asked to pay for. */
const SPENT = new Error("sheet-edge");

/**
 * Move or wrap what the edge of `first`'s page cuts, `nodes` changed in place, node for node, and a leader's
 * line and dot added after them. Returns the last layout, the texts moved or held here, which the north arrow
 * keeps off, and the warning to give if that page is larger than its paper.
 */
export function keepOnPage<T extends Laid>(input: EdgeInput<T>): { laid: T; texts: ScenePrim[]; warning?: string } {
  const { ir, nodes, drawn, autoDims, leaders, first, lay, arrow, thin } = input;
  let work = MAX_EDGE_WORK / (ir._storeyCount ?? 1);
  const pay = (units: number): void => {
    work -= units;
    if (!(work >= 0)) throw SPENT;
  };

  const grounds: Ground[] = [];
  for (const e of drawn) {
    const ring = e.el.kind === "room" ? roomRing(e.el) : e.el.kind === "outdoor" ? outdoorRing(e.el) : undefined;
    if (ring) grounds.push({ ...e, ring, box: boxOf(ring) });
  }
  /** A dimension's line as drawn, and the way its offset runs. */
  const lineOf = (d: RDim) => {
    const out = normal(unit(sub(d.to, d.from)));
    return { el: d as ResolvedElement, a: translated(d.from, out, d.offset), b: translated(d.to, out, d.offset) };
  };
  const dims = [...drawn, ...autoDims].flatMap(({ el }) => (el.kind === "dim" ? [lineOf(el)] : []));

  /** Each drawn line (two points) or closed shape, and the node it is drawn by: none (-1) for a wall. */
  const things: { ring: readonly Point[]; at: number }[] = [];
  let near: ((q: Box) => number[]) | undefined;
  const index = (): void => {
    pay(nodes.length);
    const add = (ring: readonly Point[], at: number): void => void things.push({ ring, at });
    const shapes = (p: ScenePrim): Point[][] => {
      let points = 4 * ARC_STEPS;
      if (p.t === "polygon") points = p.pts.length;
      else if (p.t === "region") points = p.loops.reduce((n, l) => n + l.length, 0);
      else if (p.t === "path") points = p.loops.reduce((n, l) => n + l.edges.length * ARC_STEPS, 0);
      pay(points);
      return shapesOf(p);
    };
    nodes.forEach(({ prim, layer, paint }, i) => {
      if (layer === "wallFill" || layer === "wallFace") return;
      const edges = (ring: readonly Point[], open = 0): void => {
        for (let k = open; k < ring.length; k++) add([ring.at(k - 1)!, ring[k]!], i);
      };
      if (prim.t === "text") add(quad(prim), i);
      else if (prim.t === "line") add([prim.a, prim.b], i);
      else if (prim.t === "arc") {
        const { center, r, start, end, sweep } = prim;
        for (const run of shapes({ t: "path", loops: [{ start, edges: [{ t: "arc", center, r, to: end, sweep }] }] }))
          edges(run, 1);
      } else {
        const filled = paint.fill !== undefined && paint.fill !== "none";
        // A floor or ground is no obstacle ({@link stands} tells one from another), its drawn edge is. So is an
        // outline's own line, not what it holds: the lot's holds the whole drawing.
        if (layer !== "floor" && filled) for (const ring of shapes(prim)) add(ring, i);
        else if (paint.stroke !== undefined && paint.stroke !== "none") for (const ring of shapes(prim)) edges(ring);
      }
    });
    for (const ring of wallQuads(ir)) add(ring, -1);
    const half = Math.max(first.page.w, first.page.h) / CELLS / 2;
    near = costedOverlapIndex(
      things.map(({ ring }) => {
        const b = boxOf(ring);
        const x = Math.max(0, half - (b.maxX - b.minX) / 2);
        const y = Math.max(0, half - (b.maxY - b.minY) / 2);
        return { minX: b.minX - x, minY: b.minY - y, maxX: b.maxX + x, maxY: b.maxY + y };
      }),
      pay,
    );
  };

  /** What each text moved here now covers, by its node: what the index holds of it is no longer there. */
  const moved = new Map<number, readonly Point[]>();
  /** The leaders drawn here, each by the node of the name it leads. */
  const led = new Map<number, { from: Point; dot: Point; r: number; room: string; strip: Point[] }>();
  let mark: Point[] | undefined;
  /** Does `q` meet anything drawn, but for the nodes `skip` names and up to `walls` walls? */
  const blocked = (q: readonly Point[], skip: (at: number) => boolean, walls = 0): boolean => {
    const meet = (ring: readonly Point[]): boolean => {
      pay(q.length * ring.length);
      return meets(q, ring);
    };
    if (mark && meet(mark)) return true;
    pay(moved.size + led.size);
    for (const [i, ring] of moved) if (!skip(i) && meet(ring)) return true;
    for (const [i, l] of led) if (!skip(i) && meet(l.strip)) return true;
    let through = 0;
    return near!(boxOf(q)).some((k) => {
      const { ring, at } = things[k]!;
      return !moved.has(at) && !skip(at) && meet(ring) && (at >= 0 || ++through > walls);
    });
  };

  /** Where a name stood before it moved: on its own floor, where its leader ends. */
  const anchor = new Map<number, Point>();
  /** Set the texts of one element again, at the first clear place; `false` when there is none. */
  const place = ({ el, from, to }: ElementNodes, at: number[], { page, below }: Laid): boolean => {
    const [name, ...rest] = at.map((i) => nodes[i]!.prim) as [TextPrim, ...TextPrim[]];
    const { size } = name;
    const pitch = size * LABEL_LINE_PITCH;
    pay(grounds.length + leaders.length);
    const own = grounds.find((g) => g.el === el);
    if ((!own && el.kind !== "dim") || leaders.some((l) => l.room === el.id)) return false;
    pay(name.value.length);
    const ink = inkWidth(name.value, size);
    // More ink than the page has room for, in any form.
    if (ink * pitch > page.w * page.h) return false;
    const pinned = el.kind === "room" && el.labelAt !== undefined;
    const mine = (i: number): boolean => i >= from && i < to;
    const sheet = {
      minX: page.x + size,
      minY: page.y + size,
      maxX: page.x + page.w - size,
      maxY: Math.min(page.y + page.h - size, below),
    };

    // The grounds that hold the whole of this one lie under it: the lawn a house stands on, the room round a closet.
    const under = new Set<Ground>();
    if (own) {
      pay(grounds.length);
      for (const g of grounds) {
        if (g === own || !boxesMeet(g.box, own.box)) continue;
        pay(own.ring.length * g.ring.length);
        if (own.ring.every((p) => pointInPolygon(p.x, p.y, g.ring))) under.add(g);
      }
    }
    const rooms = [...under].filter((g) => g.el.kind === "room");

    /** Does a name there read as its own ground's: on it, or off every other and nearer it than any? */
    const stands = (quads: readonly Point[][], home: boolean): boolean => {
      if (!own || pinned) return true;
      const box = boxOf(quads.flat());
      const on = (g: Ground): boolean => {
        if (!boxesMeet(box, g.box)) return false;
        pay(quads.length * 4 * g.ring.length);
        return quads.some((q) => meets(q, g.ring));
      };
      if (home) {
        const { minX, minY, maxX, maxY } = own.box;
        if (box.minX < minX || box.minY < minY || box.maxX > maxX || box.maxY > maxY) return false;
        pay(quads.length * 4 * own.ring.length);
        // Inside it, and no side of it runs through a line of the text.
        if (!quads.every((q) => pointInPolygon(q[0]!.x, q[0]!.y, own.ring) && !crossed(own.ring, q))) return false;
      } else if (on(own)) return false;
      const c = midpointOf(quads[0]![0]!, quads[0]![2]!);
      pay(own.ring.length + grounds.length);
      const d = awayFrom(c, own.ring);
      return grounds.every((g) => {
        if (g === own) return true;
        if (under.has(g)) return home || g.el.kind === "outdoor" || !on(g);
        if (on(g)) return false;
        if (home || awayFromBox(c, g.box) > d) return true;
        pay(g.ring.length);
        return awayFrom(c, g.ring) > d;
      });
    };

    /** The leader from a name covering `quads` to a dot on its own floor, or `undefined` when none is clear. */
    const leaderTo = (quads: readonly Point[][]) => {
      const r = size * LEADER_DOT;
      const ring = own!.ring;
      const start = anchor.get(at[0]!) ?? name.at;
      for (const p of [start, ...ring.map((v) => midpointOf(v, start))]) {
        pay(ring.length);
        if (!pointInPolygon(p.x, p.y, ring) || awayFrom(p, ring) < 2 * r) continue;
        // From the nearest point of the text that no other text of the label stands before.
        const line = quads
          .map((q) => {
            const b = boxOf(q);
            const near = (v: number, lo: number, hi: number): number => Math.min(Math.max(v, lo), hi);
            return pointAt(near(p.x, b.minX, b.maxX), near(p.y, b.minY, b.maxY));
          })
          .map((from) => strip(from, p, 2 * r))
          .find((l, k) => !quads.some((q, j) => j !== k && meets(q, l)));
        if (!line) continue;
        // It leaves by one wall of its room and one of each room round it, and crosses no other floor. The
        // edge of a ground it stands on is no obstacle; that ground's name is.
        const skip = (i: number): boolean =>
          mine(i) || (nodes[i]?.prim.t !== "text" && [...under].some((g) => i >= g.from && i < g.to));
        if (blocked(line, skip, 1 + rooms.length)) continue;
        pay(grounds.length);
        const span = boxOf(line);
        const crosses = grounds.some((g) => {
          if (g === own || under.has(g) || !boxesMeet(span, g.box)) return false;
          pay(4 * g.ring.length);
          return meets(line, g.ring);
        });
        if (!crosses) return { from: midpointOf(line[0]!, line[3]!), dot: p, r, room: el.id, strip: line };
      }
      return undefined;
    };

    /** Is a dimension's text centred at `c` nearest its own line, `line`, with no other close beyond it?
     *  `half` is half the text's width along that line, and `deep` half its height across it. */
    if (el.kind === "dim") pay(dims.length);
    const line = el.kind === "dim" ? dims.find((d) => d.el === el)! : undefined;
    const along = line && unit(sub(line.b, line.a));
    const across = along && normal(along);
    const ownLine = (c: Point, half: number, deep: number): boolean => {
      if (!line || !along || !across) return true;
      pay(dims.length);
      const d = distPointToSegment(c, line.a, line.b);
      const s = innerProduct(sub(c, line.a), across);
      return dims.every((o) => {
        if (o === line) return true;
        const [u, v] = [innerProduct(sub(o.a, line.a), across), innerProduct(sub(o.b, line.a), across)];
        const mid = innerProduct(sub(c, line.a), along);
        const [p, q] = [innerProduct(sub(o.a, line.a), along), innerProduct(sub(o.b, line.a), along)];
        const beside = Math.abs(u - v) < 1 && Math.min(p, q) < mid + half && Math.max(p, q) > mid - half;
        // From the text's outer side, and one that runs through the text is beyond its middle.
        const beyond = (u - s) * Math.sign(s);
        return !(beside && beyond > 0 && beyond - deep < BESIDE * size) && distPointToSegment(c, o.a, o.b) > d;
      });
    };

    const forms = new Map<number, string[] | null>();
    const form = (n: number): string[] | null => {
      if (!forms.has(n)) {
        // Cut into its pieces once, then the widest line is searched for.
        if (n > 1) pay(name.value.length * Math.ceil(Math.log2(name.value.length + 1)));
        forms.set(n, n > 1 ? wrapped(name.value, n) : [name.value]);
      }
      return forms.get(n)!;
    };
    for (const home of own && !pinned ? [true, false] : [true])
      for (const n of LINES) {
        // No line of this form is narrower than its share of the ink.
        const room = home && own && !pinned ? own.box.maxX - own.box.minX : Math.hypot(page.w, page.h);
        if (ink / n > room) continue;
        const lines = form(n);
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
        const { w, h } = inkExtent(prims[0]!);
        const half = w / 2;
        if (el.kind === "dim") {
          const turn = ((name.rotate ?? 0) * Math.PI) / 180;
          const run = pointAt(Math.cos(turn), Math.sin(turn));
          const out = normal(run);
          const mid = midpointOf(line!.a, line!.b);
          const off = sub(name.at, mid);
          const was = innerProduct(off, run);
          const side0 = innerProduct(off, out) < 0 ? -1 : 1;
          for (const side of [side0, -side0])
            for (let k = -STEPS; k <= STEPS; k++) {
              const s = (half * k) / STEPS;
              const foot = translated(mid, out, side * (size * 0.7 + ((lines.length - 1) * pitch) / 2));
              // The other side of the line costs more than any slide along it.
              const far = Math.abs(s - was) + (side === side0 ? 0 : 2 * half);
              moves.push({ by: sub(translated(foot, run, s), name.at), far, flipped: side !== side0 });
            }
        } else if (pinned) moves.push({ by: pointAt(0, 0), far: 0 });
        else {
          // Beside a room inside another is past that one's walls.
          const ground = home ? own!.box : boxOf([own!, ...rooms].flatMap((g) => g.ring));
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
        pay(moves.length);
        for (const { by, flipped } of moves.sort((p, q) => p.far - q.far)) {
          if (b.minX + by.x < sheet.minX || b.maxX + by.x > sheet.maxX) continue;
          if (b.minY + by.y < sheet.minY || b.maxY + by.y > sheet.maxY) continue;
          const there = quads.map((q) => q.map((p) => shifted(p, by)));
          if (!stands(there, home) || !ownLine(shifted(prims[0]!.at, by), half, h / 2)) continue;
          // A dimension's own extension lines run to the side its text is not on. A name keeps off its own
          // ground's drawn edge, railing and steps.
          const skip = own || flipped ? (i: number): boolean => at.includes(i) : mine;
          if (there.some((q) => blocked(q, skip))) continue;
          const leader = !home && under.size > 0 ? el.kind === "room" && leaderTo(there) : undefined;
          if (leader === false || (!leader && !home && under.size > 0)) continue;
          if (leader) led.set(at[0]!, leader);
          else led.delete(at[0]!);
          if (!anchor.has(at[0]!)) anchor.set(at[0]!, name.at);
          at.forEach((i, k) => {
            nodes[i] = { ...nodes[i]!, prim: { ...prims[k]!, at: shifted(prims[k]!.at, by) } };
            moved.set(i, there[k]!);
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
  const stuck = new Map<number, string>();
  const texts = (): ScenePrim[] => [
    ...[...moved.keys(), ...stuck.keys()].map((i) => nodes[i]!.prim),
    ...[...led.values()].map((l): ScenePrim => ({ t: "line", a: l.from, b: l.dot })),
  ];
  for (let round = 0; ; round++) {
    const north = arrow(laid, texts());
    mark = north && boxRing(north);
    const cut = new Set<number>();
    nodes.forEach(({ prim, marginInk }, i) => {
      if (marginInk || off.has(i)) return;
      const edge = round < ROUNDS ? laid.page : laid.content;
      // The bottom chrome comes up, and the arrow moves, once a text has moved away: one moved earlier stays clear of both.
      const ring = moved.get(i);
      const deep = ring ? Math.min(edge.h, laid.below - edge.y) : edge.h;
      const hit = (r?: readonly Point[]): boolean => !!r && !!mark && round < ROUNDS && meets(r, mark);
      if (textLeaves(prim, { ...edge, h: deep }) || hit(ring) || hit(led.get(i)?.strip)) cut.add(i);
    });
    if (cut.size === 0 || round > ROUNDS) break;
    if (round < ROUNDS)
      try {
        if (!near) index();
        for (const e of drawn) {
          const at: number[] = [];
          let any = false;
          for (let i = e.from; i < e.to; i++) {
            const { prim, layer } = nodes[i]!;
            if (prim.t === "text" && (layer === "labels" || layer === "dims")) at.push(i);
            any ||= cut.has(i);
          }
          if (any && at.length > 0 && place(e, at, laid)) for (const i of at) cut.delete(i);
        }
      } catch (error) {
        if (error !== SPENT) throw error;
      }
    for (const i of cut) {
      const n = nodes[i]!;
      if (textLeaves(n.prim, laid.page)) stuck.set(i, (n.prim as TextPrim).value);
      nodes[i] = { ...n, marginInk: true };
    }
    laid = lay();
  }
  for (const [i, { from, dot, r, room }] of led) {
    pushAll(nodes, leaderNodes(nodes[i]!, from, dot, r, thin));
    leaders.push({ room, host: "", a: from, b: dot });
  }
  if (stuck.size === 0) return { laid, texts: texts() };
  const quoted = [...stuck.values()].slice(0, NAMED).map((t) => `"${echoName(t, 60)}"`);
  const more = stuck.size > NAMED ? ` and ${stuck.size - NAMED} more` : "";
  return {
    laid,
    texts: texts(),
    warning:
      `The page is larger than its paper, and no clear place was found on the sheet for ${quoted.join(", ")}${more} ` +
      `at its size. Shorten that text, or use a larger sheet.`,
  };
}
