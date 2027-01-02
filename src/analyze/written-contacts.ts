/**
 * Where a room meets the face of a wall, by the lengths as written (RM9.839, RM9.945).
 *
 * An imperial literal rounds to a whole millimetre on its own (`src/num-format.ts`), so a wall and
 * a room that meet in inches can be drawn a millimetre or more apart: `16in` centred on `8ft` ends
 * at 2641, a room from `8ft8in` starts at 2642. No tolerance tells that from a real gap. Here the
 * same source is resolved once more with every imperial literal as its exact decimal. An edge that
 * meets a wall's face there, and is drawn too far from it to count, is read as standing on the face
 * drawn. `let`s, parameters, loops, sums and `place` frames need no case of their own: the resolver
 * evaluates them.
 *
 * {@link WrittenRoom} says it twice: `shape` is the floor moved onto those faces, for what reads the
 * finished plan (`roomBox`, the opening schedule), and `gaps` how far off each wall the drawn edge is,
 * for what the resolver itself places (`src/written-faces.ts`). The drawing and every printed size
 * stay the rounded ones. A contact already read from the drawing is never taken away. A plan with no
 * imperial literal (Plan JSON and `fmt` write millimetres) never gets here.
 *
 * A condition can choose another branch under the exact lengths. So a room and a wall are compared
 * only with what the same statement made, and only where rounding explains the difference, by two
 * proofs. The plan as drawn is resolved again with every choice the exact reading made (`withChoices`,
 * `src/expr.ts`): an element that comes out elsewhere than it is drawn owes its place to a choice. And
 * with every literal half way between its rounded and its exact value, a sum or product lands half way
 * too ({@link onTheWay}), where a grid snap, which is no choice of the source's, lands on one side.
 *
 * Pure. Each resolution and each {@link contactsOf} counts on from the last on the one step meter
 * of the plan, and all of them are noted (`writtenRoomsOf`, `src/written-reading.ts`). Past it the drawn reading stands.
 */

import type { Point } from "../ast.js";
import { chargeSteps } from "../expr.js";
import { segmentsOfWall, type WallSegment } from "../geometry.js";
import { costedOverlapIndex } from "../geometry/grid-index.js";
import { polygonEdges, VERTEX_EPS } from "../geometry/polygon.js";
import { type Arc, arcAngleOffset, arcContainsRay, arcOffset, arcPointAt } from "../geometry/arc.js";
import type { Edge } from "../geometry/band.js";
import { subArc } from "../geometry/intersect.js";
import { ringOfEdges, roomEdges, roomExtent, roomRing, type RoomShape } from "../geometry/room-ring.js";
import type { PlanResolution, ResolvedPlan, RRoom, RWall } from "../ir.js";
import { type WrittenRoom, type WrittenRooms, segKey } from "../written-faces.js";
import { lex } from "../lexer.js";
import { maxOf, pushAll } from "../many.js";
import { imperialToMm } from "../num-format.js";
import type { World } from "../world.js";
import { DEFAULT_TOL, wallReach } from "./rooms.js";

/** How an imperial literal is read instead of rounded: exactly, or half way between the two. */
export type Reading = "exact" | "half-rounded";

/** Millimetres, as a decimal, of `12ft6in`, `12ft` or `6in`. */
function decimalMm(literal: string, reading: Reading): string {
  const [, ft = "", inches = ""] = /^(?:([\d.]+)ft)?(?:([\d.]+)in)?$/.exec(literal)!;
  const places = maxOf([ft, inches].map((s) => s.split(".")[1]?.length ?? 0));
  const scaled = (s: string): bigint => {
    const [whole = "", part = ""] = s.split(".");
    return BigInt(whole + part.padEnd(places, "0"));
  };
  // Scaled by 10^(places + 2), where half of a whole number is whole.
  let mm = (12n * scaled(ft) + scaled(inches)) * 2540n;
  if (reading === "half-rounded") mm = (mm + BigInt(imperialToMm(ft, inches)) * 10n ** BigInt(places + 2)) / 2n;
  const digits = String(mm).padStart(places + 3, "0");
  return `${digits.slice(0, -places - 2)}.${digits.slice(-places - 2)}mm`;
}

/** The offset in the original of each token of a rewritten source, by its offset there. */
type Origins = ReadonlyMap<number, number>;

/** `src` with each imperial literal written in decimal millimetres. A `site datum`, which takes
 *  three decimals at most and places no wall, keeps its rounded reading. */
function rewritten(src: string, reading: Reading): { text: string; origins?: Origins } {
  const { tokens, imperial } = lex(src);
  if (!imperial) return { text: src };
  const origins = new Map<number, number>();
  let out = "";
  let from = 0;
  tokens.forEach((t, i) => {
    origins.set(out.length + t.start - from, t.start);
    if ((t.type !== "number" && t.type !== "dimension") || tokens[i - 1]?.value === "datum") return;
    const sides = t.value.split("x");
    if (!sides.some((s) => /(?:ft|in)$/.test(s))) return;
    out += src.slice(from, t.start) + sides.map((s) => (/(?:ft|in)$/.test(s) ? decimalMm(s, reading) : s)).join("x");
    from = t.end;
  });
  return { text: out + src.slice(from), origins };
}

/** `world`, its modules read through `map`. Each member is called on `world` itself, which may be
 *  frozen or keep private fields, and one it lacks stays absent. */
export const worldOver = (world: World, map: (src: string, path: string) => string = (src) => src): World => ({
  ...(world.entry === undefined ? {} : { entry: world.entry }),
  ...(world.isEntry ? { isEntry: (path: string) => world.isEntry!(path) } : {}),
  ...(world.refusal ? { refusal: (path: string) => world.refusal!(path) } : {}),
  ...(world.now ? { now: () => world.now!() } : {}),
  read: (path) => {
    const src = world.read(path);
    return src === null ? null : map(src, path);
  },
});

/** Where an element was written: its file, its statement's offset there and its instance. */
type OriginOf = (e: RRoom | RWall) => string;

const originIn =
  (files: ReadonlyMap<string | undefined, Origins>): OriginOf =>
  (e) => {
    const at = e.span?.start;
    return JSON.stringify([e._file, at === undefined ? at : (files.get(e._file)?.get(at) ?? at), e._instance]);
  };
const ORIGIN = originIn(new Map());

/** A plan's source and world under `reading`, and where each of its elements was written. */
export function readingOf(src: string, world: World, reading: Reading) {
  const files = new Map<string | undefined, Origins>();
  const read = (text: string, file?: string): string => {
    const r = rewritten(text, reading);
    if (r.origins) files.set(file, r.origins);
    return r.text;
  };
  return { text: read(src), world: worldOver(world, read), origin: originIn(files) };
}

/** A resolution under another reading. */
export interface Twin {
  res: PlanResolution;
  origin: OriginOf;
}

interface Line {
  a: Point;
  /** Unit direction. */
  u: Point;
  len: number;
}

function lineOf(a: Point, b: Point): Line {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  return { a, u: { x: (b.x - a.x) / len, y: (b.y - a.y) / len }, len };
}

/** `p` along and across a line, the latter positive on its (-y, x) side. */
const along = (l: Line, p: Point): number => (p.x - l.a.x) * l.u.x + (p.y - l.a.y) * l.u.y;
const across = (l: Line, p: Point): number => (p.y - l.a.y) * l.u.x - (p.x - l.a.x) * l.u.y;

/** Do two written runs lie along each other for a positive length? */
function alongside(l: Line, a: Point, b: Point): boolean {
  if (Math.abs(across(l, a) - across(l, b)) > VERTEX_EPS) return false;
  const [s, t] = [along(l, a), along(l, b)];
  return Math.min(l.len, Math.max(s, t)) - Math.max(0, Math.min(s, t)) > VERTEX_EPS;
}

/** A run of a room's boundary, and how far across itself it moves. An arc is given where it goes. */
interface Piece {
  edge: Edge;
  move: number;
  /** On a side shared with another room: its straight neighbours do not take it along. */
  held?: boolean;
}

/** The point `move` across a line from `p`. */
const beside = (l: Line, p: Point, move: number): Point =>
  move ? { x: p.x - l.u.y * move, y: p.y + l.u.x * move } : p;

/**
 * The boundary once every piece has moved. Two straight pieces meet where their lines cross; where
 * they run on in one line, or one is an arc, the boundary steps from the one to the other.
 */
function moved(pieces: Piece[]): Edge[] {
  const n = pieces.length;
  const lines = pieces.map(({ edge: e }) => (e.t === "line" ? lineOf(e.a, e.b) : undefined));
  const startOf = ({ edge: e }: Piece): Point => (e.t === "line" ? e.a : e.arc.a);
  const turn = (i: number): number => {
    const [p, q] = [lines[(i + n - 1) % n]?.u, lines[i]?.u];
    return p && q ? p.x * q.y - p.y * q.x : Number.NaN;
  };
  const straight = (i: number): boolean => Math.abs(turn(i)) < 1e-9;
  // A vertex half way along a straight side moves with the whole of it, whichever part was found.
  const follow = (i: number, from: number): void => {
    if (!pieces[i]!.held && !pieces[from]!.held && !pieces[i]!.move) pieces[i]!.move = pieces[from]!.move;
  };
  for (let k = 0; k < 2 * n; k++) {
    const i = k % n;
    if (straight(i)) follow(i, (i + n - 1) % n);
    const j = n - 1 - i;
    if (straight((j + 1) % n)) follow(j, (j + 1) % n);
  }
  /** Where the piece before vertex `i` ends, and where the one after it starts. */
  const joints = pieces.map((piece, i): [Point, Point] => {
    const before = pieces[(i + n - 1) % n]!;
    const [l, m] = [lines[(i + n - 1) % n], lines[i]];
    const p = startOf(piece);
    const [s, t] = [before.move, piece.move];
    const det = turn(i);
    if (l && m && !(Math.abs(det) < 1e-9)) {
      if (!s && !t) return [p, p];
      const q = { x: p.x + (s * m.u.x - t * l.u.x) / det, y: p.y + (s * m.u.y - t * l.u.y) / det };
      return [q, q];
    }
    return [
      l ? beside(l, p, s) : (before.edge as Extract<Edge, { t: "arc" }>).arc.b,
      m ? beside(m, p, t) : startOf(piece),
    ];
  });
  const out: Edge[] = [];
  pieces.forEach(({ edge }, i) => {
    const [end, start] = joints[i]!;
    if (end.x !== start.x || end.y !== start.y) out.push({ t: "line", a: end, b: start });
    out.push(edge.t === "line" ? { t: "line", a: start, b: joints[(i + 1) % n]![0] } : edge);
  });
  return out;
}

/** A stretch of a side, and how far across itself the face of a wall moves it. Lengths along the side, mm. */
interface Run {
  lo: number;
  hi: number;
  move: number;
}

/**
 * A side `len` long cut where the walls along it start and end. Where several run, the one that moves it
 * furthest counts, and of two the one written first, whichever way the side is walked.
 */
function cutAt(len: number, runs: readonly Run[]): Run[] {
  chargeSteps(4 * (runs.length + 1) ** 2);
  const ends = [0, len, ...runs.flatMap((r) => [r.lo, r.hi])].filter((t) => t >= 0 && t <= len).sort((a, b) => a - b);
  const out: Run[] = [];
  let lo = 0;
  for (const hi of ends) {
    if (hi - lo <= VERTEX_EPS) continue;
    const at = (lo + hi) / 2;
    const move = runs.reduce((m, r) => (r.lo < at && at < r.hi && Math.abs(r.move) > Math.abs(m) ? r.move : m), 0);
    const last = out[out.length - 1];
    if (last?.move === move) last.hi = hi;
    else out.push({ lo, hi, move });
    lo = hi;
  }
  if (out.length) out[out.length - 1]!.hi = len;
  return out;
}

/** The statements' results on one storey: its rooms, and its wall runs with their walls. */
function partsOf(ir: ResolvedPlan) {
  const rooms = ir.elements.filter((e): e is RRoom => e.kind === "room");
  const segs = ir.walls.flatMap((w) => segmentsOfWall(w).map((s) => ({ s, w })));
  chargeSteps(8 * (rooms.length + segs.length));
  return { rooms, segs };
}

/** Is a length half way, where the literals are, between its drawn and its written value? */
const onTheWay = (drawn: number, exact: number, half: number): boolean =>
  Math.abs(half - (drawn + exact) / 2) <= Math.abs(drawn - exact) / 4 + 0.01;

const lengthsOfSeg = ({ a, b, thickness, arc }: WallSegment): number[] => [
  ...[a, b].flatMap((p) => [p.x, p.y]),
  thickness,
  ...(arc ? [arc.center.x, arc.center.y, arc.r] : []),
];
const lengthsOfRoom = (r: RRoom): number[] =>
  r.circle
    ? [r.circle.c.x, r.circle.c.y, r.circle.r]
    : r.edges
      ? r.edges.flatMap((e) => (e.t === "line" ? [e.a.x, e.a.y] : [e.arc.a.x, e.arc.a.y, e.arc.r]))
      : roomRing(r).flatMap((p) => [p.x, p.y]);

const explained = (drawn: number[], exact: number[], half: number[]): boolean =>
  drawn.length === exact.length &&
  drawn.length === half.length &&
  drawn.every((v, i) => onTheWay(v, exact[i]!, half[i]!));

/** One storey under another reading, and where each of its elements was written. */
interface StoreyTwin {
  ir: ResolvedPlan;
  origin: OriginOf;
}

/**
 * The rooms of one storey to read on a wall's face, by id. `written` is the exact twin of `ir`. What is
 * returned without the two proofs may still be a choice, not rounding: `half` is the twin half way to
 * it, and `chosen` the plan as drawn with the exact twin's choices.
 */
export function contactsOf(
  ir: ResolvedPlan,
  written: StoreyTwin,
  proof?: { half: StoreyTwin; chosen: ResolvedPlan },
): Map<string, WrittenRoom> {
  const out = new Map<string, WrittenRoom>();
  const { rooms, segs } = partsOf(ir);
  const { rooms: exact, segs: exactSegs } = partsOf(written.ir);
  const between = proof && partsOf(proof.half.ir);
  const chosen = proof && partsOf(proof.chosen);
  for (const p of [{ rooms: exact, segs: exactSegs }, between, chosen])
    if (p && (p.rooms.length !== rooms.length || p.segs.length !== segs.length)) return out;
  const same = (a: number[], b: number[]): boolean => a.length === b.length && a.every((v, i) => v === b[i]);
  /** Did one statement make the `k`th room in every reading, and does rounding explain where? */
  const sameRoom = (k: number): boolean => {
    const r = rooms[k]!;
    const from = ORIGIN(r);
    if (r.id !== exact[k]!.id || written.origin(exact[k]!) !== from) return false;
    if (!between || !chosen) return true;
    const [mid, drawn] = [between.rooms[k]!, lengthsOfRoom(r)];
    return (
      ORIGIN(chosen.rooms[k]!) === from &&
      same(lengthsOfRoom(chosen.rooms[k]!), drawn) &&
      proof.half.origin(mid) === from &&
      explained(drawn, lengthsOfRoom(exact[k]!), lengthsOfRoom(mid))
    );
  };
  const sameWall = (i: number): boolean => {
    const { s, w } = segs[i]!;
    const twin = exactSegs[i]!;
    const from = ORIGIN(w);
    if (s.wallId !== twin.s.wallId || w.status === "demolish" || written.origin(twin.w) !== from) return false;
    if (!between || !chosen) return true;
    const [mid, drawn] = [between.segs[i]!, lengthsOfSeg(s)];
    return (
      ORIGIN(chosen.segs[i]!.w) === from &&
      same(lengthsOfSeg(chosen.segs[i]!.s), drawn) &&
      proof.half.origin(mid.w) === from &&
      explained(drawn, lengthsOfSeg(twin.s), lengthsOfSeg(mid.s))
    );
  };

  const walls = costedOverlapIndex(
    exactSegs.map(({ s: { a, b, arc, thickness } }, i) => {
      if (!sameWall(i)) return null;
      const by = thickness / 2 + 1;
      const [p, q] = arc
        ? [
            { x: arc.center.x - arc.r, y: arc.center.y - arc.r },
            { x: arc.center.x + arc.r, y: arc.center.y + arc.r },
          ]
        : [a, b];
      return {
        minX: Math.min(p.x, q.x) - by,
        minY: Math.min(p.y, q.y) - by,
        maxX: Math.max(p.x, q.x) + by,
        maxY: Math.max(p.y, q.y) + by,
      };
    }),
    chargeSteps,
  );
  chargeSteps(rooms.reduce((n, r, i) => n + roomRing(r).length + roomRing(exact[i]!).length, 0));
  const floors = costedOverlapIndex(
    rooms.map((r) => (r._unplaced ? null : roomExtent(r))),
    chargeSteps,
  );
  /** The walls near `box`, drawn and written. */
  const near = (box: RoomShape): Array<[WallSegment, WallSegment]> =>
    walls(roomExtent(box)).map((i) => [segs[i]!.s, exactSegs[i]!.s]);
  /** Is a side of room `k` along a side of another room? Moved off it, it would stop being shared. */
  const isShared = (k: number, side: Line): boolean =>
    floors(roomExtent(rooms[k]!)).some((j) => {
      if (j === k) return false;
      const o = rooms[j]!;
      chargeSteps(roomRing(o).length);
      return polygonEdges(roomRing(o)).some(
        ([p, q]) => Math.abs(across(side, p)) <= VERTEX_EPS && alongside(side, p, q),
      );
    });

  /** The runs of a straight side the faces of `walls` move, and how far off each wall it is drawn. */
  const lineRuns = (
    drawn: Extract<Edge, { t: "line" }>,
    exact: Extract<Edge, { t: "line" }>,
    walls: Array<[WallSegment, WallSegment]>,
    gaps: Map<string, number>,
  ) => {
    const [side, line] = [lineOf(drawn.a, drawn.b), lineOf(exact.a, exact.b)];
    const runs: Run[] = [];
    for (const [s, e] of walls) {
      if (s.arc || e.arc || !alongside(line, e.a, e.b)) continue;
      if (Math.abs(across(line, e.a)) > e.thickness / 2 + VERTEX_EPS) continue;
      // The far end of a run drawn a little off parallel decides.
      const [p, q] = [across(side, s.a), across(side, s.b)];
      const d = Math.abs(p) > Math.abs(q) ? p : q;
      if (Math.abs(d) <= wallReach(s.thickness, DEFAULT_TOL)) continue;
      const move = d - (Math.sign(d) * s.thickness) / 2;
      // No sum of roundings worth reading takes an edge further off a face than the wall's middle.
      if (Math.abs(move) > s.thickness / 2) continue;
      gaps.set(segKey(s.wallId, s.index), Math.abs(move));
      const [lo, hi] = [along(side, s.a), along(side, s.b)].sort((x, y) => x - y) as [number, number];
      runs.push({ lo: Math.max(0, lo), hi: Math.min(side.len, hi), move });
    }
    return { side, runs };
  };

  /** A straight side as the pieces that move: the whole of it, or, where another room shares it, what the walls back. */
  const linePieces = (
    k: number,
    drawn: Extract<Edge, { t: "line" }>,
    exact: Extract<Edge, { t: "line" }>,
    walls: Array<[WallSegment, WallSegment]>,
    gaps: Map<string, number>,
  ): Piece[] => {
    const { side, runs } = lineRuns(drawn, exact, walls, gaps);
    const most = runs.reduce((m, r) => (Math.abs(r.move) > Math.abs(m) ? r.move : m), 0);
    if (!most || !isShared(k, side)) return [{ edge: drawn, move: most }];
    const at = (t: number): Point =>
      t === 0 ? drawn.a : t === side.len ? drawn.b : { x: side.a.x + side.u.x * t, y: side.a.y + side.u.y * t };
    return cutAt(side.len, runs).map(({ lo, hi, move }) => ({
      edge: { t: "line", a: at(lo), b: at(hi) },
      move,
      held: true,
    }));
  };

  /** How far apart the centres of two arcs are. */
  const off = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
  /** An arc edge as its pieces: what a wall's curve runs beside goes onto that wall's drawn face. */
  const arcPieces = (
    drawn: Arc,
    exact: Arc,
    walls: Array<[WallSegment, WallSegment]>,
    gaps: Map<string, number>,
  ): Piece[] => {
    const len = Math.abs(drawn.sweep) * drawn.r;
    const runs: Run[] = [];
    for (const [s, e] of walls) {
      if (!s.arc || !e.arc) continue;
      if (Math.abs(e.arc.r - exact.r) + off(e.arc.center, exact.center) - e.thickness / 2 > VERTEX_EPS) continue;
      const by = s.arc.r - drawn.r;
      const centres = off(s.arc.center, drawn.center);
      if (Math.abs(by) <= wallReach(s.thickness, DEFAULT_TOL, centres)) continue;
      const gap = Math.abs(by) + centres - s.thickness / 2;
      if (gap > s.thickness / 2) continue;
      const wall = s.arc;
      const cuts = [0, len];
      for (const p of [wall.a, wall.b]) cuts.push(Math.min(len, arcAngleOffset(drawn, p) * drawn.r));
      cuts.sort((a, b) => a - b);
      for (let i = 1; i < cuts.length; i++) {
        const [lo, hi] = [cuts[i - 1]!, cuts[i]!];
        if (hi - lo <= VERTEX_EPS || !arcContainsRay(wall, arcPointAt(drawn, (lo + hi) / 2 / len))) continue;
        gaps.set(segKey(s.wallId, s.index), gap);
        runs.push({ lo, hi, move: Math.sign(by) * gap });
      }
    }
    return cutAt(len, runs).map(({ lo, hi, move }) => ({
      edge: { t: "arc", arc: arcOffset(subArc(drawn, lo / len, hi / len), move) },
      move: 0,
    }));
  };

  rooms.forEach((r, k) => {
    const twin = exact[k]!;
    const [sides, twins] = [roomEdges(r), roomEdges(twin)];
    if (r._unplaced || sides.length !== twins.length || !sides.every((e, i) => e.t === twins[i]!.t)) return;
    if (!sameRoom(k)) return;
    const walls = near(twin);
    const gaps = new Map<string, number>();
    chargeSteps(walls.length * sides.length);
    const pieces: Piece[] = [];
    sides.forEach((e, i) => {
      const was = twins[i]!;
      if (e.t === "line" && was.t === "line") pushAll(pieces, linePieces(k, e, was, walls, gaps));
      else if (e.t === "arc" && was.t === "arc") pushAll(pieces, arcPieces(e.arc, was.arc, walls, gaps));
    });
    if (gaps.size === 0) return;
    const loop = moved(pieces);
    const round = r.circle && loop.length === 1 && loop[0]!.t === "arc" ? loop[0]!.arc : undefined;
    const edges = (r.edges || r.circle) && !round ? loop : undefined;
    const poly = ringOfEdges(loop);
    const box = roomExtent({ at: r.at, size: r.size, poly, ...(edges ? { edges } : {}) });
    out.set(r.id, {
      shape: {
        at: { x: box.minX, y: box.minY },
        size: { w: box.maxX - box.minX, h: box.maxY - box.minY },
        ...(r.poly || round || loop.length > sides.length ? { poly } : {}),
        ...(edges ? { edges } : {}),
        ...(round ? { circle: { c: round.center, r: round.r } } : {}),
      },
      gaps,
    });
  });
  return out;
}

const storeysOf = ({ ir, levels }: PlanResolution): ResolvedPlan[] => (levels.length ? levels.map((l) => l.ir) : [ir]);

/**
 * The rooms of `drawn` the written lengths put on a wall's face, by storey, or `undefined` for none.
 * `twinOf` resolves the plan under a reading, and `chosenAs` as it is drawn with the choices the exact
 * reading made; each returns null for a plan that cannot be compared. `metered` runs a comparison, or
 * returns null for one the budget does not hold: no storey is then read so.
 */
export function writtenRooms(
  drawn: PlanResolution,
  twinOf: (reading: Reading) => Twin | null,
  chosenAs: () => PlanResolution | null,
  metered: <T>(compare: () => T) => T | null,
): WrittenRooms | undefined {
  const exact = twinOf("exact");
  if (!exact) return undefined;
  const storeys = storeysOf(drawn);
  const twins = storeysOf(exact.res);
  const read = (half?: Twin, chosen?: PlanResolution): WrittenRooms | undefined => {
    const [halves, choices] = [half && storeysOf(half.res), chosen && storeysOf(chosen)];
    for (const all of [twins, halves, choices]) if (all && all.length !== storeys.length) return undefined;
    const found: WrittenRooms = new Map();
    const done = metered(() => {
      storeys.forEach((ir, i) => {
        const proof =
          half && halves && choices
            ? { half: { ir: halves[i]!, origin: half.origin }, chosen: choices[i]! }
            : undefined;
        const rooms = contactsOf(ir, { ir: twins[i]!, origin: exact.origin }, proof);
        if (rooms.size) found.set(ir.level, rooms);
      });
      return true;
    });
    return done && found.size ? found : undefined;
  };
  // Most plans stop here, with no edge to move and no need of a proof.
  if (!read()) return undefined;
  const chosen = chosenAs();
  const half = chosen && twinOf("half-rounded");
  return half ? read(half, chosen) : undefined;
}
