/**
 * Card RM9.713: no `dims auto` number, wall-thickness figure or opening tag stays printed over another
 * number, a room's name or (a thickness figure) a wall while there is clear paper beside it.
 *
 * {@link settleAnnotations} runs once per storey, after every label pass, on the boxes as drawn. A
 * storey where nothing clashes is not touched, so it keeps its bytes. {@link Sheet.under} is the
 * one test: the drawing moves what it finds, and `W_ANNOTATION_OVERLAP` reports what it still finds.
 *
 * ## What moves, in order
 *
 * The one with the least freedom goes first, and a later kind makes room for an earlier one:
 *
 *  1. a **chain number**, off another number: the shortest span first. It changes row, the nearest to its
 *     dimension line first, and slides only so far that its centre stays over its own span, never with a wall
 *     between it and its line, and never nearer another line along it than its own;
 *  2. a **wall-thickness figure**, off a number or a wall: along its wall, then to the wall's other side,
 *     then to another straight wall of that thickness on the same axis, the nearest first. Never onto a
 *     dimension or axis line: the band of a facade's chain is the chain's. Left with no place, it stays, and
 *     a chain number under it moves instead, as under a tag;
 *  3. an **opening tag**, off a number, a room's or ground surface's name or another tag: to the clear place
 *     nearest its opening, never with a wall between the two or nearer another opening (one of the other
 *     kind, only for want of a better place). Tags printed over one another are set out afresh with every tag
 *     of the same walls, in the order their openings stand.
 *
 * Room names do not move here: their own passes are done. Nor does the number of a `dim` the author wrote.
 * Ties go by position, never by the order the statements are written in.
 *
 * A place is taken only when it is clear of EVERYTHING drawn, so a move never makes a new clash. First
 * within what the drawing already reaches, which moves no page; what is left may then reach further, if
 * the page still fits its paper. A text no clear place is found for stays where it was and is reported.
 *
 * Bounded by a count, never time ({@link MAX_SETTLE_WORK}, shared out by storey): one unit per thing
 * read and per vertex tested, charged before the read. Past it nothing more moves.
 *
 * Handed to the drawing as `place`, beside the sheet renderers (`SCENE_RENDERERS` says why it is not one). The
 * playground's page always loads it, in a chunk of its own; the embed page only for a source with `dims` in it or
 * one that needs the renderers.
 */

import { midpointOf, pointAt, translated } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { dimTextPrim } from "./elements/dim.js";
import type { WallSegment } from "./geometry.js";
import { add, doorLeaves, normal, segmentDirAt, segmentsOfWall, sub, unit } from "./geometry.js";
import { cellsFilled, GridIndex } from "./geometry/grid-index.js";
import { clippedArea, distPointToSegment } from "./geometry/polygon.js";
import {
  drawnView,
  type RDim,
  type RDoor,
  type ResolvedElement,
  type ResolvedPlan,
  type ROpening,
  type RWindow,
} from "./ir.js";
import { type ElementNodes, sectorOf, segmentEntersRing, shapesOf } from "./label-fit.js";
import { COLLIDE_MIN, underLabels, wallQuads } from "./label-placement.js";
import { openBoundaryIds } from "./opening-junctions.js";
import { maxOf, pushAll } from "./many.js";
import { taggable, tagOf } from "./opening-schedule.js";
import type { RenderSizes, SceneNode, ScenePrim } from "./scene.js";
import { sheetText } from "./sheet-text.js";
import { type Box, boxesMeet, emptyBox, grow, inkExtent, textBox } from "./text-layout.js";

/** The reads and vertices one plan's storeys may spend between them, for the drawing and again for the lint. */
export const MAX_SETTLE_WORK = 2_000_000;

/** How tall a digit draws, in its font size, with a little air: what a number's box is read at. */
const DIGIT = 0.76;
/** The clear width a moved number keeps, in its font size: half at each end. */
const AIR = 0.5;
/** A chain number's rows either side of its line, in dimension fonts: the first, and the step to the next. */
const ROW = 0.7;
const ROW_STEP = 0.9;
const ROWS = 4;
/** Two thicknesses this near, mm, are one: far under what a figure prints. */
const SAME = 1e-3;
/** How many walls of its thickness a figure tries, and how many stations along each. */
const RUNS = 8;
const STATIONS = 24;
/** A tag's places: steps of half a font, this far along the wall past its jamb place and off the face. */
const TAG_ALONG = 6;
const TAG_OFF = 14;

type TextPrim = Extract<ScenePrim, { t: "text" }>;
type Opening = RDoor | RWindow;

/** What a drawn thing is, for what it may clash with. */
type Kind = "chain" | "thickness" | "number" | "tag" | "label" | "wall" | "ink" | "line" | "opening";

/** One drawn thing: its ring (a line: its two ends), its extent, and the area a clash is measured against. */
interface Item {
  kind: Kind;
  ring: readonly Point[];
  /** A name's box at its estimated width, which the lint reads a number against: no number moves into it. */
  wide?: readonly Point[];
  box: Box;
  area: number;
  /** The node it is drawn by; for a tag, its frame's, whose text is the next one. */
  at: number;
  /** The text it prints. */
  value?: string;
  /** The room or ground surface a label names. */
  owner?: string;
  /** The `dims auto` dimension it prints, or (a line) is drawn with. */
  dm?: RDim;
  /** The opening a tag names, or that stands here (kind `opening`: its span in the wall, no ink). */
  opening?: Opening | ROpening;
  /** Taken off the sheet while its crowd is set out again. */
  lifted?: boolean;
  /** An axis line, which a chain number may stand across. */
  axis?: boolean;
  /** An axis or a dimension line, which a number beside it reads as: not a witness line, tick or leader. */
  rail?: boolean;
}

/** A text still printed over something, and everything under it. */
export interface Clash {
  text: Item;
  over: Item[];
}

const MOVES: readonly Kind[] = ["chain", "thickness", "tag"];
const NUMBERS: readonly Kind[] = ["chain", "number"];
/** What each kind may not be printed over. A later kind gives way to an earlier one, so it lists it. */
export const CLASHES: Readonly<Partial<Record<Kind, readonly Kind[]>>> = {
  chain: NUMBERS,
  thickness: [...NUMBERS, "thickness", "wall"],
  tag: [...NUMBERS, "thickness", "label", "tag"],
};

function boxOf(ring: readonly Point[]): Box {
  const b = emptyBox();
  for (const p of ring) grow(b, p);
  return b;
}

const extent = (b: Box): number => Math.abs(b.maxX - b.minX) + Math.abs(b.maxY - b.minY);

/** A number's ring: the width (and `air` font sizes more) and the height its digits draw. */
const numberRing = (prim: TextPrim, air = 0): Point[] =>
  textBox({ ...prim, size: prim.size * DIGIT }, inkExtent(prim).w + air * prim.size).rect;

/** What `dims auto` drew `dm` as. A chain span alone has an offset; a curve call-out starts with its symbol. */
const kindOfDim = (dm: RDim): Kind => (dm.offset !== 0 ? "chain" : /^\d/.test(dm.text ?? "") ? "thickness" : "number");

/** The number `dm` draws, where the storey settled it. */
export const dimNumber = (dm: RDim, sizes: RenderSizes, mm: (n: number) => string): TextPrim => {
  const prim = dimTextPrim(dm, sizes, mm);
  return dm.textAt ? { ...prim, at: dm.textAt } : prim;
};

const keyOf = (p: TextPrim): string => `${p.at.x} ${p.at.y} ${p.value}`;

/** Is a figure's number written between the two faces it measures? It is when they are far enough apart for it. */
function between(t: Item): boolean {
  const { from, to } = t.dm!;
  const c = pointAt((t.box.minX + t.box.maxX) / 2, (t.box.minY + t.box.maxY) / 2);
  const d = sub(to, from);
  const along = (c.x - from.x) * d.x + (c.y - from.y) * d.y;
  return along > 0 && along < d.x * d.x + d.y * d.y;
}

const isOpening = (e: ResolvedElement): e is Opening | ROpening =>
  e.kind === "door" || e.kind === "window" || e.kind === "opening";

/**
 * Is `line` a witness line or tick the chain number of `t` may stand across: of its own chain, or a further
 * chain's in line with an end of `t`, where its own witness line is? In a tight row a number is wider than
 * its span and has nowhere else to stand. The lines of any other dimension it keeps off.
 */
function ownLine(t: RDim, line: Item): boolean {
  if (!line.dm || kindOfDim(line.dm) !== "chain") return false;
  const along = unit(sub(t.to, t.from));
  const n = normal(along);
  const m = normal(unit(sub(line.dm.to, line.dm.from)));
  if (Math.abs(n.x * m.y - n.y * m.x) > 1e-3) return false;
  const rows = sub(translated(line.dm.from, m, line.dm.offset), translated(t.from, n, t.offset));
  if (Math.abs(rows.x * n.x + rows.y * n.y) < 1) return true;
  const mid = midpointOf(line.ring[0]!, line.ring[1]!);
  return [t.from, t.to].some((p) => Math.abs((mid.x - p.x) * along.x + (mid.y - p.y) * along.y) < 1);
}

/** An opening's two jambs, on its wall's centreline. */
function spanOf(o: Opening | ROpening, host: WallSegment): [Point, Point] {
  const dir = segmentDirAt(host, o.at);
  return [translated(o.at, dir, -o.width / 2), translated(o.at, dir, o.width / 2)];
}

/** The storey as drawn, indexed. */
export class Sheet {
  readonly items: Item[] = [];
  private grid!: GridIndex<Item>;
  private work = 0;
  constructor(
    readonly ir: ResolvedPlan,
    readonly nodes: readonly SceneNode[],
    dims: readonly RDim[],
    readonly sizes: RenderSizes,
    times = 1,
  ) {
    this.budget = (times * MAX_SETTLE_WORK) / (ir._storeyCount ?? 1);
    const { mm } = sheetText(ir.sheetText?.entries);
    // `dims auto` draws last, so read from the end: a written `dim` with the same number there is not one of its.
    const auto = new Map<string, RDim[]>();
    for (const dm of dims) {
      const key = keyOf(dimNumber(dm, sizes, mm));
      const same = auto.get(key);
      if (same) same.push(dm);
      else auto.set(key, [dm]);
    }
    const drawnBy = new Map<number, RDim>();
    for (let i = nodes.length - 1; i >= 0 && auto.size > 0; i--) {
      const { prim, layer } = nodes[i]!;
      const dm = layer === "dims" && prim.t === "text" && auto.get(keyOf(prim))?.pop();
      if (dm) drawnBy.set(i, dm);
    }
    const { doors, windows } = ir.openingSchedule ? taggable(ir.elements) : { doors: [], windows: [] };
    const tags: [Opening, string][] = [
      ...doors.map((d, i): [Opening, string] => [d, tagOf("D", i, doors.length)]),
      ...windows.map((w, i): [Opening, string] => [w, tagOf("W", i, windows.length)]),
    ];
    // The tags are drawn in this order, a frame then its text, ahead of the sheet tables' own texts.
    let tag = 0;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i]!;
      const { prim } = n;
      if (n.layer === "annotations") {
        const text = nodes[i + 1]?.prim;
        const next = tags[tag];
        if (next && text?.t === "text" && text.value.split(" ")[0] === next[1]) {
          const ring = shapesOf(prim)[0];
          if (ring) {
            this.add({ kind: "tag", ring, at: i, value: text.value, opening: next[0] });
            tag++;
            i++;
          }
        }
        continue;
      }
      if (prim.t === "line") {
        if (n.layer === "floor" || n.layer === "wallFace") continue;
        const axis = n.layer === "axes";
        // A dimension draws its witness lines if it has any, its line, two ticks, then its number.
        let text = i;
        if (n.layer === "dims") while (nodes[text]?.layer === "dims" && nodes[text]!.prim.t === "line") text++;
        const rail = axis || (text === i + 3 && nodes[text]?.layer === "dims" && nodes[text]!.prim.t === "text");
        this.add({ kind: "line", ring: [prim.a, prim.b], at: i, axis, rail, dm: drawnBy.get(text) });
        this.lines.set(i, this.items[this.items.length - 1]!);
      } else if (prim.t === "text") {
        if (n.layer === "dims") {
          const dm = drawnBy.get(i);
          this.add({ kind: dm ? kindOfDim(dm) : "number", ring: numberRing(prim), at: i, value: prim.value, dm });
        } else {
          const ring = textBox(prim, inkExtent(prim).w).rect;
          const kind = n.layer === "labels" ? "label" : "ink";
          this.add({ kind, ring, wide: textBox(prim).rect, at: i, value: prim.value });
        }
      } else if (!underLabels(n)) for (const ring of shapesOf(prim)) this.add({ kind: "ink", ring, at: i });
    }
    const shown = drawnView(ir);
    for (const ring of wallQuads(shown)) this.add({ kind: "wall", ring, at: -1 });
    for (const el of ir.elements) {
      if (el.kind === "door")
        for (const leaf of doorLeaves(el)) this.add({ kind: "ink", ring: sectorOf(leaf), at: -1 });
      if (ir.openingSchedule && isOpening(el) && el.host)
        this.add({ kind: "opening", ring: spanOf(el, el.host), at: -1, opening: el });
    }
  }
  private readonly budget: number;
  /** The line items, by the node each is drawn by. */
  readonly lines = new Map<number, Item>();

  private add(i: Omit<Item, "box" | "area">): void {
    const box = boxOf(i.wide ? [...i.ring, ...i.wide] : i.ring);
    this.items.push({ ...i, box, area: i.value === undefined ? 0 : clippedArea(i.ring, i.ring) });
  }

  /** Index `items` once; `false` when the storey is past the count. */
  index(items: readonly Item[] = this.items): boolean {
    if (!this.pay(this.items.length)) return false;
    let sum = 0;
    for (const i of items) sum += extent(i.box);
    this.grid = new GridIndex(Math.max(1, sum / (2 * items.length || 1)));
    for (const i of items) if (!this.insert(i)) return false;
    return true;
  }
  private insert(i: Item): boolean {
    if (!this.pay(cellsFilled(i.box, this.grid.cellSize))) return false;
    this.grid.insert(i.box, i);
    return true;
  }
  get spent(): boolean {
    return this.work > this.budget;
  }
  pay(n: number): boolean {
    this.work += n;
    return !this.spent;
  }

  /** Everything whose extent meets `box` but `self`; moved items are read where they now stand. */
  near(box: Box, self: Item): Item[] {
    const found = new Set<Item>();
    const pay = (reads: number): boolean => this.pay(reads);
    if (!this.grid.takesFallback(box) && !pay(this.grid.rangeCells(box))) return [];
    this.grid.forEachBucket(
      box,
      (bucket) => {
        if (pay(bucket.length))
          for (const i of bucket) if (i !== self && !i.lifted && boxesMeet(i.box, box)) found.add(i);
      },
      pay,
    );
    return [...found];
  }

  /** What `text` is printed over, past the 2 % the label passes and the lint read a text by. */
  under(text: Item): Item[] {
    const against = CLASHES[text.kind]!;
    return this.near(text.box, text).filter((o) => {
      if (!against.includes(o.kind)) return false;
      // A thick wall's figure stands between its own faces, on the wall it measures.
      if (o.kind === "wall" && between(text)) return false;
      this.pay(text.ring.length * o.ring.length);
      // A tag's frame is opaque: what counts is how much of the text under it is gone.
      const whole = o.kind === "wall" ? text.area : Math.min(text.area, o.area);
      return clippedArea(o.ring, text.ring) > COLLIDE_MIN * whole;
    });
  }

  /** Is the place clear of everything drawn, and within `reach`? */
  clear(text: Item, { ring: stands, air = stands, body = stands }: Try, reach: Box | undefined): boolean {
    const box = boxOf([...air, ...body]);
    const inside = text.kind === "thickness" && between(text);
    if (reach && (box.minX < reach.minX || box.minY < reach.minY || box.maxX > reach.maxX || box.maxY > reach.maxY))
      return false;
    return !this.near(box, text).some((o) => {
      // A figure's own line and ticks go with it.
      if (text.kind === "thickness" && o.kind === "line" && o.at < text.at && o.at >= text.at - 3) return false;
      if (o.kind === "opening" || (inside && o.kind === "wall")) return false;
      const ring = o.kind === "ink" || o.kind === "label" ? body : air;
      this.pay(ring.length * o.ring.length);
      if (o.kind !== "line") return clippedArea(o.ring, ring) > 0 || (!!o.wide && clippedArea(o.wide, ring) > 0);
      // A chain number stands across its own witness lines and ticks, and across the axes.
      if (text.kind === "chain" && (o.axis || ownLine(text.dm!, o))) {
        const along = unit(sub(text.dm!.to, text.dm!.from));
        const d = unit(sub(o.ring[1]!, o.ring[0]!));
        if (Math.abs(along.x * d.x + along.y * d.y) < 0.999) return false;
      }
      return segmentEntersRing(o.ring[0]!, o.ring[1]!, ring);
    });
  }

  /** Move `item` onto `ring`. The index keeps a copy at each place, so an old one is a near miss, never a hit. */
  move(item: Item, ring: readonly Point[]): void {
    item.ring = ring;
    item.box = boxOf(ring);
    this.insert(item);
  }

  /** Does anything `rival` picks, two points each, stand as near to `at` as `own` mm? */
  outdone(at: Point, own: number, self: Item, rival: (o: Item) => boolean): boolean {
    const r = own + 1;
    return this.near({ minX: at.x - r, minY: at.y - r, maxX: at.x + r, maxY: at.y + r }, self).some(
      (o) => rival(o) && coarse(distPointToSegment(at, o.ring[0]!, o.ring[1]!)) <= coarse(own),
    );
  }

  /** Does a wall stand between `a` and `b`? */
  walled(a: Point, b: Point, self: Item): boolean {
    return this.near(boxOf([a, b]), self).some((o) => {
      if (o.kind !== "wall") return false;
      this.pay(o.ring.length);
      return segmentEntersRing(a, b, o.ring);
    });
  }
}

const rank = (t: Item): number => MOVES.indexOf(t.kind);
/** A position or length with its last bits dropped, so a translated plan is read in the same order. */
const coarse = (v: number): number => Math.round(v * 1e3);

/** The texts that may move, in the order they do. */
export function movers(sheet: Sheet): Item[] {
  const span = (t: Item): number => (t.dm ? coarse(Math.hypot(t.dm.to.x - t.dm.from.x, t.dm.to.y - t.dm.from.y)) : 0);
  // What it measures, not the row its number is in, so a chain is read alike whichever way it runs.
  const by =
    (k: "x" | "y") =>
    (t: Item): number =>
      coarse(t.dm ? t.dm.from[k] + t.dm.to[k] : t.ring[0]![k]);
  return sheet.items
    .filter((t) => rank(t) >= 0)
    .sort((p, q) => rank(p) - rank(q) || span(p) - span(q) || by("x")(p) - by("x")(q) || by("y")(p) - by("y")(q));
}

/** A place to try: where the text stands there, and the nodes and dimension that draw it. */
interface Try {
  ring: readonly Point[];
  /** What must be clear there, where that is more: two numbers end to end read as one. */
  air?: readonly Point[];
  /** What must be clear there of a symbol or a name: the whole font size, as the lint reads a number on one. */
  body?: readonly Point[];
  /** Would it read as something else's there? Asked only of a clear place: it costs more than the rest. */
  astray?: () => boolean;
  take: () => void;
}

/** What {@link settleAnnotations} moves things in. */
interface Settling {
  sheet: Sheet;
  nodes: SceneNode[];
  /** The nodes of each `dims auto` dimension, as it stands. */
  entryOf: Map<ResolvedElement, ElementNodes>;
  mm: (n: number) => string;
}

const shiftRing = (ring: readonly Point[], by: Point): Point[] => ring.map((p) => add(p, by));

/** `t` is drawn by `moved` from now on. */
function hold(s: Settling, t: Item, entry: ElementNodes, moved: RDim): void {
  entry.el = moved;
  t.dm = moved;
  s.entryOf.set(moved, entry);
}

/** A chain number's places: its rows, nearest its line first, then each row slid along its own span. */
function* chainPlaces(s: Settling, t: Item): Generator<Try> {
  const { sizes } = s.sheet;
  const dm = t.dm!;
  const run = sub(dm.to, dm.from);
  const along = unit(run);
  const n = normal(along);
  const mid = translated(midpointOf(dm.from, dm.to), n, dm.offset);
  const entry = s.entryOf.get(dm);
  if (!entry) return;
  /** Another dimension or axis line along this one, not in line with it. */
  const rival = (o: Item): boolean => {
    if (!o.rail) return false;
    const d = unit(sub(o.ring[1]!, o.ring[0]!));
    const off = sub(o.ring[0]!, mid);
    return Math.abs(d.x * n.x + d.y * n.y) < 1e-3 && Math.abs(off.x * n.x + off.y * n.y) > 1;
  };
  const home = (dm.offset < 0 ? -1 : 1) * (dm.stagger ? -1 : 1);
  for (const slide of [0, 0.25, -0.25, 0.45, -0.45])
    for (let k = 0; k <= ROWS; k++)
      for (const side of [home, -home]) {
        const own = (ROW + k * ROW_STEP) * sizes.dimFont;
        const foot = translated(mid, run, slide);
        const textAt = translated(foot, n, side * own);
        const moved: RDim = { ...dm, textAt };
        const prim = dimNumber(moved, sizes, s.mm);
        yield {
          // Behind a wall, or nearer another line along it, a number reads as something else's.
          astray: () => s.sheet.walled(foot, textAt, t) || s.sheet.outdone(textAt, own, t, rival),
          ring: numberRing(prim),
          air: numberRing(prim, AIR),
          body: textBox(prim).rect,
          take: () => {
            hold(s, t, entry, moved);
            s.nodes[t.at] = { ...s.nodes[t.at]!, prim };
          },
        };
      }
}

/** A thickness figure's places: along its wall, its other side, then the other walls of its thickness on that axis. */
function* thicknessPlaces(s: Settling, t: Item): Generator<Try> {
  const { ir, sizes } = s.sheet;
  const dm = t.dm!;
  const entry = s.entryOf.get(dm);
  if (!entry) return;
  const across = sub(dm.to, dm.from);
  const thick = Math.hypot(across.x, across.y);
  const centre = midpointOf(dm.from, dm.to);
  const level = Math.abs(across.y) > Math.abs(across.x);
  const open = openBoundaryIds(ir.walls);
  const runs: WallSegment[] = [];
  if (!s.sheet.pay(ir.walls.length)) return;
  for (const w of ir.walls) {
    // The figure's length comes back from two face points, so it is the wall's only to the last bits.
    if (open.has(w.id) || Math.abs(w.thickness - thick) > SAME) continue;
    if (!s.sheet.pay(w.points.length)) return;
    for (const g of segmentsOfWall(w))
      if (!g.arc && (level ? g.a.y === g.b.y : g.a.x === g.b.x))
        // Read one way whichever way the wall is written.
        runs.push(g.a.x > g.b.x || g.a.y > g.b.y ? { ...g, a: g.b, b: g.a } : g);
  }
  // The wall it is on first, then the nearest to where it stands; a tie by position.
  const off = (w: WallSegment): number => coarse(distPointToSegment(centre, w.a, w.b));
  runs.sort(
    (p, q) => off(p) - off(q) || coarse(p.a.x + p.b.x - q.a.x - q.b.x) || coarse(p.a.y + p.b.y - q.a.y - q.b.y),
  );
  const openings = ir.elements.filter(isOpening);
  runs.splice(RUNS);
  for (const run of runs) {
    const len = Math.hypot(run.b.x - run.a.x, run.b.y - run.a.y);
    const dir = unit(sub(run.b, run.a));
    const step = Math.max(len / STATIONS, sizes.dimFont / 2);
    const from = (centre.x - run.a.x) * dir.x + (centre.y - run.a.y) * dir.y;
    // The spans an opening takes, each with half a number's height beside it.
    const gap = (sizes.dimFont * DIGIT) / 2;
    if (!s.sheet.pay(openings.length)) return;
    const cuts = openings
      .filter((o) => o.host?.wallId === run.wallId && o.host.index === run.index)
      .map((o) => {
        const c = (o.at.x - run.a.x) * dir.x + (o.at.y - run.a.y) * dir.y;
        return { lo: c - o.width / 2 - gap, hi: c + o.width / 2 + gap };
      });
    // From the station the figure has (on a wall it is not on, the nearest one there), outwards, with both
    // ends of every clear stretch: in a tight wall only an end of one may be clear.
    const first = Math.min(Math.max(from, 0), len);
    const stations = Array.from(
      { length: 2 * STATIONS + 1 },
      (_, k) => first + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * step,
    );
    pushAll(stations, [gap, len - gap, ...cuts.flatMap((c) => [c.lo, c.hi])]);
    if (!s.sheet.pay(stations.length * (cuts.length + 1))) return;
    stations.sort((p, q) => coarse(Math.abs(p - first) - Math.abs(q - first)) || p - q);
    const free = stations.filter((v) => v >= gap && v <= len - gap && !cuts.some((c) => v > c.lo && v < c.hi));
    for (const calloutFrom of [dm.calloutFrom === true, dm.calloutFrom !== true])
      for (const v of free) {
        const by = sub(translated(run.a, dir, v), centre);
        const moved: RDim = { ...dm, from: add(dm.from, by), to: add(dm.to, by), calloutFrom };
        const prim = dimNumber(moved, sizes, s.mm);
        yield {
          ring: numberRing(prim),
          air: numberRing(prim, AIR),
          body: textBox(prim).rect,
          take: () => {
            hold(s, t, entry, moved);
            for (let i = entry.from; i < entry.to; i++) {
              const node = s.nodes[i]!;
              const p = node.prim;
              if (p.t !== "line") continue;
              const [a, b] = [add(p.a, by), add(p.b, by)];
              s.nodes[i] = { ...node, prim: { ...p, a, b } };
              // What moves after it keeps off the line and ticks where they now are.
              const line = s.sheet.lines.get(i);
              if (line) s.sheet.move(line, [a, b]);
            }
            s.nodes[t.at] = { ...s.nodes[t.at]!, prim };
          },
        };
      }
  }
}

/** A tag's places on a lattice either side of its opening's wall, nearest the opening first. */
function* tagPlaces(s: Settling, t: Item): Generator<Try> {
  const o = t.opening!;
  if (!o.host) return;
  const [jamb, other] = spanOf(o, o.host);
  const frame = s.nodes[t.at]!;
  const text = s.nodes[t.at + 1]!;
  const was = (text.prim as TextPrim).at;
  const fs = s.sheet.sizes.dimFont;
  const dir = segmentDirAt(o.host, o.at);
  const n = normal(dir);
  const reach = (u: Point): number => maxOf(t.ring.map((p) => (p.x - was.x) * u.x + (p.y - was.y) * u.y));
  const half = o.host.thickness / 2;
  const step = fs / 2;
  const wide = Math.ceil((o.width / 2 + reach(dir)) / step) + TAG_ALONG;
  // A wide opening's lattice is coarser, never longer.
  const stride = Math.max(1, Math.ceil(wide / 16));
  const places: { at: Point; face: Point; d: number }[] = [];
  for (const side of [1, -1])
    for (let k = 0; k <= TAG_OFF; k++)
      for (let j = -wide; j <= wide; j += stride) {
        const out = half + fs * 0.2 + reach(n) + k * step;
        places.push({
          at: translated(translated(o.at, n, side * out), dir, j * step),
          face: translated(o.at, n, side * (half + 1)),
          d: coarse(Math.hypot(out, j * step)),
        });
      }
  s.sheet.pay(places.length);
  // A tie goes by position, so neither the way the wall is written nor the old place counts.
  places.sort((p, q) => p.d - q.d || coarse(p.at.y - q.at.y) || coarse(p.at.x - q.at.x));
  for (const strict of [true, false])
    for (const p of places) {
      const by = sub(p.at, was);
      yield {
        // Behind a wall, or nearer another opening, a tag reads as that one's. With no other place it may
        // stand by one of another kind: a door's tag and a window's differ in letter and frame.
        astray: () =>
          s.sheet.walled(p.face, p.at, t) ||
          s.sheet.outdone(
            p.at,
            distPointToSegment(p.at, jamb, other),
            t,
            (i) => i.kind === "opening" && i.opening !== o && (strict || i.opening!.kind === o.kind),
          ),
        ring: shiftRing(t.ring, by),
        take: () => {
          const f = frame.prim;
          const prim: ScenePrim =
            f.t === "circle"
              ? { ...f, center: p.at }
              : f.t === "polygon"
                ? { ...f, pts: f.pts.map((v) => add(v, by)) }
                : f;
          s.nodes[t.at] = { ...frame, prim };
          s.nodes[t.at + 1] = { ...text, prim: { ...(text.prim as TextPrim), at: p.at } };
        },
      };
    }
}

/**
 * Move every clashing text of the storey to a clear place, in the order the module header gives.
 * `nodes` is changed in place, node for node (none is added or removed); so is the `el` of a moved
 * dimension's entry in `entries`, what the lint and the exports read it by. `page` is the page those
 * nodes need now, which may not outgrow the `paper`, if there is one.
 */
export function settleAnnotations(
  ir: ResolvedPlan,
  nodes: SceneNode[],
  entries: ElementNodes[],
  sizes: RenderSizes,
  paper: { w: number; h: number } | false | undefined,
  page: () => { w: number; h: number },
): void {
  const sheet = new Sheet(
    ir,
    nodes,
    entries.map((e) => e.el as RDim),
    sizes,
  );
  const order = movers(sheet);
  if (order.length === 0 || !sheet.index()) return;
  if (!sheet.pay(entries.length)) return;
  const s: Settling = {
    sheet,
    nodes,
    entryOf: new Map(entries.map((e) => [e.el, e])),
    mm: sheetText(ir.sheetText?.entries).mm,
  };
  const reach = emptyBox();
  for (const i of sheet.items)
    for (const p of [pointAt(i.box.minX, i.box.minY), pointAt(i.box.maxX, i.box.maxY)]) grow(reach, p);
  const place = (t: Item, within?: Box): boolean => {
    const places = t.kind === "chain" ? chainPlaces : t.kind === "thickness" ? thicknessPlaces : tagPlaces;
    for (const p of places(s, t)) {
      const ok = sheet.clear(t, p, within) && !p.astray?.();
      if (sheet.spent) return false;
      if (!ok) continue;
      p.take();
      sheet.move(t, p.ring);
      return true;
    }
    return false;
  };
  const tags = order.filter((t) => t.kind === "tag");
  tags.sort((p, q) => coarse(p.opening!.at.y - q.opening!.at.y) || coarse(p.opening!.at.x - q.opening!.at.x));
  const hostOf = (t: Item): string => `${t.opening!.host?.wallId}#${t.opening!.host?.index}`;
  /** Set out afresh every tag of the walls where one tag is over another: all of them, or none. */
  const setOut = (within?: Box): void => {
    const walls = new Set<string>();
    for (const t of tags) for (const o of sheet.under(t)) if (o.kind === "tag") walls.add(hostOf(t)).add(hostOf(o));
    const crowd = tags.filter((t) => walls.has(hostOf(t)));
    if (crowd.length === 0 || sheet.spent) return;
    const before = crowd.map((t) => ({ t, ring: t.ring, drawn: [nodes[t.at]!, nodes[t.at + 1]!] as const }));
    for (const t of crowd) t.lifted = true;
    const all = crowd.every((t) => {
      const ok = place(t, within);
      if (ok) t.lifted = false;
      return ok;
    });
    for (const { t, ring, drawn } of before) {
      t.lifted = false;
      if (all) continue;
      sheet.move(t, ring);
      [nodes[t.at], nodes[t.at + 1]] = drawn;
    }
  };
  const settle = (within?: Box): boolean => {
    let left = false;
    let tagged = false;
    for (const t of order) {
      if (t.kind === "tag" && !tagged) {
        tagged = true;
        setOut(within);
      }
      let over = sheet.under(t);
      if (over.length > 0 && !place(t, within)) {
        // Between two chains a figure or a tag has nowhere to go; a chain number under it may.
        if (t.kind !== "chain") for (const o of over) if (o.kind === "chain" && place(o, within)) over = sheet.under(t);
        left ||= over.length > 0;
      }
      if (sheet.spent) return false;
    }
    return left;
  };
  if (!settle(reach)) return;
  const kept = [...nodes];
  const els = entries.map((e) => e.el);
  settle();
  if (!paper || nodes.every((n, i) => n === kept[i])) return;
  const { w, h } = page();
  if (w <= paper.w && h <= paper.h) return;
  for (let i = 0; i < nodes.length; i++) nodes[i] = kept[i]!;
  entries.forEach((e, i) => {
    e.el = els[i]!;
  });
}
