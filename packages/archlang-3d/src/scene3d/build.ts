/**
 * Resolved storeys → Scene3D v1. A mapping of the core's resolved facts into micrometres and
 * plan-aligned records: no geometry is built here beyond the core's own (wall ownership through
 * `joinWallSet`; arcs tessellated to a chord tolerance, `curves.ts`). Every value the plan did not state goes to the
 * assumption ledger.
 *
 * Reads only fields the exported IR types document; underscore-prefixed fields are not part of
 * the core's promise (ADR 0031) and are never read (`test/contract.test.ts`).
 */
import { version } from "../../package.json";
import * as core from "@chanmeng666/archlang";
import {
  doorLeaves,
  doorSwing,
  type EdgeLoop,
  entryEdges,
  type RColumn,
  type RDoor,
  type ResolvedElement,
  type ResolvedPlan,
  type RFence,
  type RFurniture,
  type ROpening,
  type ROutdoor,
  type RRoof,
  type RRoofSurface,
  type RRoom,
  type RStair,
  type RStairPiece,
  type RVoid,
  type RWall,
  type RWindow,
} from "@chanmeng666/archlang";
import { DEFAULT_CURVE_TOL_MM, floorCircleRing, floorRingOfEdges, tessellateLine, tessellateLoops } from "../curves.js";
import { windowSides } from "../mesh/openings.js";
import { SlabCuts } from "../mesh/slab-cuts.js";
import { assetFor, handedAt, isHandedAsset, seatingUnread } from "../mesh/t0.js";
import { um, umPoint, roundUm } from "../units.js";
import {
  type Beside,
  type GoneWall,
  inRing,
  measureJoints,
  type MixedHeightJoint,
  ownershipBeside,
  type Point,
  wallOwnership,
} from "../walls/ownership.js";
import { roofJoints } from "../walls/roof-joints.js";
import { DormerAllowance, dormersOmitted, NO_PLANES } from "./dormers.js";
import { freeWalls } from "./free-walls.js";
import { groundLevelsOf, groundZOf, zeroOf } from "./ground.js";
import { carryPolygons, shareWalls, type WrittenRoofs } from "./polygon-carry.js";
import { terrainOf } from "./terrain.js";
import { planesUnder, roofOf, withoutDormers } from "./roof.js";
import type { Dormered, RoofValleys } from "./roof-valleys.js";
import { fits } from "./validate.js";
import { fitLandingDoors, openLandingDoors } from "./landing-doors.js";
import { FLOOR_OVERLAP_MIN_UM2, floorLifts, floorOverlaps, overlapArea, overlapWith } from "./overlap.js";
import type {
  Assumption,
  Axis,
  BackLine,
  Box,
  CarriedRoof,
  Fence,
  Floor,
  Furniture,
  SeatedSide,
  Level,
  Opening,
  Outdoor,
  OutdoorSteps,
  Polygon,
  Pt,
  Ring3,
  Roof,
  Scene3D,
  Side,
  Source,
  Stair,
  StairFlight,
  VoidRail,
  Um,
  Wall,
} from "./types.js";
import { maxOf, minOf, pushAll } from "../many.js";

/** The package's own version, stamped into `meta.tool`. */
export const ARCHLANG_3D_VERSION = version;

/**
 * The fields of the core's `CarriedRoof` read here. Declared, not imported: the published types must
 * check beside a core older than that export (`MIN_CORE`, proved by `prove:pack`).
 */
export interface CarriedRoofFact {
  roof: RRoof;
  /** The index of the storey that writes the roof, and of the one it is carried onto. */
  from: number;
  onto: number;
  /** How far the roof's heights are lowered, mm. */
  drop: number;
  /** The centreline box it covers, mm. */
  box: readonly [number, number, number, number];
}

/** The fields of the core's `HeadroomFacts` read here, declared for the same reason. */
export interface HeadroomVerdicts {
  rooms: readonly { id: string; bands?: object; omitted?: string }[];
}

/** A resolved storey: its number, name and IR. */
export interface Storey {
  level: number;
  name?: string;
  ir: ResolvedPlan;
}

export interface BuildOptions {
  /** The core version the plan was resolved with, stamped into `meta.tool.archlang`. */
  coreVersion: string;
  /** Largest sagitta (mm) of an arc's chords; default {@link DEFAULT_CURVE_TOL_MM}. */
  curveTolMm?: number;
  /**
   * Per storey (in `storeys` order), the ids of the furniture the plan reflects, or `null` where
   * that is unknown; read only for a handed asset (`T0_HANDED`). Omitted: unknown everywhere, so a
   * handed piece stands as a grey box. `adaptPlan` fills it from the core's Plan JSON.
   */
  mirrored?: ReadonlyArray<ReadonlySet<string> | null>;
  /**
   * Per storey (in `storeys` order), the ids of the doors a `place` reflects, or `null` where that is
   * unknown (card RM9.145); read only for a `sliding` or `glazed_sliding` door, whose panels swap
   * tracks. Omitted: unknown everywhere, so such a door carries no `open` and stays closed under
   * `--doors plan`. `adaptPlan` fills it.
   */
  mirroredDoors?: ReadonlyArray<ReadonlySet<string> | null>;
  /**
   * Per storey (in `storeys` order), the ids of the windows that write `reveal` or `frame`, or `null` where that is
   * unknown (card RM9.1112): neither clause is built, and `assumptions` says so. Omitted: the plan writes neither.
   * `adaptPlan` fills it from the core's Plan JSON.
   */
  revealed?: ReadonlyArray<ReadonlySet<string> | null>;
  /**
   * The storey the plan's `datum level <n>` names, whose floor is ±0 for `site { ground }`
   * (`meta.groundZ`). Omitted: ±0 is the lowest storey's floor, as in the core. `adaptPlan` fills
   * it from the core's parsed plan.
   */
  datumLevel?: number;
  /**
   * Per storey (in `storeys` order), its own `level … slab` in mm, or `undefined` where the plan
   * writes none (card RM6.1b): `Level.slab`, the thickness the mesh lays. Omitted: no storey writes
   * one, and every slab is the default. `adaptPlan` fills it from the core's `describe()`.
   */
  slabs?: ReadonlyArray<number | undefined>;
  /**
   * Whether the plan writes this wall's own `height` (card RM9.77): `Wall.heightAuthored`. Omitted: a
   * wall whose height is not its storey's. `adaptPlan` fills it from the core's parsed plan.
   */
  heightAuthored?: (w: RWall, storeyHeight: number) => boolean;
  /**
   * Per storey (in `storeys` order), by id, how far its `dir up` stair climbs: the core's `stairClimbs`
   * (card RM9.576). Absent (a core without it, or a bare call): every stair climbs to the next storey.
   */
  climbs?: ReadonlyArray<ReadonlyMap<string, { to: number; rise: number }>>;
  /**
   * The core's roofs carried onto a storey above their own (card RM9.77, `carriedRoofs` over `storeys`):
   * `Level.carried`. Omitted: none is, as on a core too old to say. `adaptPlan` fills it.
   */
  carried?: readonly CarriedRoofFact[];
  /**
   * What the parsed plan says of its roofs (card RM9.420), for a `roof polygon` with planes over a storey above.
   * Omitted: none acts there. `adaptPlan` fills it.
   */
  writtenRoofs?: WrittenRoofs;
  /**
   * Per storey, the core's `roofValleys` (card RM9.314): where a wing's roof meets the main one, and both roofs'
   * planes as the meeting leaves them. Omitted: every roof is as declared. `adaptPlan` fills it.
   */
  valleys?: ReadonlyArray<RoofValleys | undefined>;
  /**
   * The core's `dormeredSurfaces` (card RM9.430): a roof's planes as its wall dormers leave them. Omitted: no dormer
   * is built. `adaptPlan` fills it.
   */
  dormered?: Dormered;
  /**
   * Per storey (in `storeys` order), the wall each `roof overhang` follows, by the roof's id (card RM9.417):
   * `Roof.wall`. Omitted: not known, and a flat roof lies as a `roof polygon` does. `adaptPlan` fills it from
   * the core's `describe()`.
   */
  roofWalls?: ReadonlyArray<ReadonlyMap<string, string>>;
  /** Ordered support lists from the same depends rows as roofWalls. */
  roofWallLists?: ReadonlyArray<ReadonlyMap<string, string[]>>;
  /**
   * Per storey (in `storeys` order), what the core says of the height of each surface's `steps`, by the surface's
   * id (card RM9.432). Omitted: not known, and steps are built flat. `adaptPlan` fills it from `describe()`.
   */
  steps?: ReadonlyArray<ReadonlyMap<string, StepsFact>>;
  /**
   * Per storey (in `storeys` order), the seated side of each island that has one, by the island's id (card RM9.957).
   * Omitted: not known, and an island has no stools. `adaptPlan` fills it from `describe()`.
   */
  seated?: ReadonlyArray<ReadonlyMap<string, SeatedSide>>;
  /**
   * Per storey (in `storeys` order), the back line of each worktop that turns a corner, by the piece's id (card
   * RM9.1130). Omitted: not known, and such a worktop is a plain block of its outline. `adaptPlan` fills it from
   * `describe()`.
   */
  bent?: ReadonlyArray<ReadonlyMap<string, BackLine>>;
  /**
   * Per storey (in `storeys` order), the ids of the showers that write `drain channel`. Omitted: none. `adaptPlan` fills
   * it from `describe()`.
   */
  drained?: ReadonlyArray<ReadonlySet<string>>;
  /** Per storey, the core's room verdicts when an outline stands between a roof and a room. */
  headroom?: readonly (HeadroomVerdicts | undefined)[];
}

const ring = (r: readonly Point[]): Ring3 => r.map(umPoint);

// A parallel chord can land exactly on a half micrometre. Computing it as
// sin(theta +/- asin(width / diameter)) puts reflected points a few ulps
// either side of the tie. Restore that tie before the one integer rounding.
function chordPoint(p: Point): Pt {
  const coord = (v: number) => {
    const half = Math.floor(v * 1000) + 0.5;
    return Math.abs(v * 1000 - half) < 1e-7 ? roundUm(half) : um(v);
  };
  return [coord(p.x), coord(p.y)];
}

const source = (e: { kind: string; id: string; span?: { start: number; end: number } }): Source =>
  e.span ? { kind: e.kind, id: e.id, span: [e.span.start, e.span.end] } : { kind: e.kind, id: e.id };

const rectRing = (at: Point, size: { w: number; h: number }): Point[] => [
  { x: at.x, y: at.y },
  { x: at.x + size.w, y: at.y },
  { x: at.x + size.w, y: at.y + size.h },
  { x: at.x, y: at.y + size.h },
];

const polygon = (outer: readonly Point[], holes: readonly Point[][] = [], point = umPoint): Polygon =>
  holes.length > 0 ? { outer: outer.map(point), holes: holes.map((h) => h.map(point)) } : { outer: outer.map(point) };

const box = (e: RColumn | RVoid | RStair): Box => ({
  id: e.id,
  source: source(e),
  at: umPoint(e.at),
  size: { w: um(e.size.w), h: um(e.size.h) },
});

function floorOf(r: RRoom, tol: number): Floor {
  // A circle first: the core also carries it as a fixed 48-gon `poly` for the drawing, and the
  // exact circle is what the chord tolerance discretises.
  // An arc-edged ring (core card ARC2) the same way: its exact `edges` (a public `RRoom` field),
  // each arc to the chord tolerance, never the core's fixed-step `poly`. Both at ABSOLUTE angles (card
  // SR8.1, `floorCircleRing`/`floorRingOfEdges`), so a round room and the arc room along it share
  // every vertex and their floors meet without overlap. A core without the field
  // carries no arc ring, so the fallback below is that core's whole answer; the field is read
  // through a widened type so the package still type-checks against a core older than it (`MIN_CORE`).
  const edges = (r as RRoom & { edges?: EdgeLoop }).edges;
  const outer = r.circle
    ? floorCircleRing(r.circle.c, r.circle.r, tol)
    : edges
      ? floorRingOfEdges(edges, tol)
      : (r.poly ?? rectRing(r.at, r.size));
  return {
    id: r.id,
    source: source(r),
    polygon: polygon(outer),
    ...(r.uses?.length ? { uses: [...r.uses] } : {}),
    // The author's `floor` word (card RM8.7): a public, non-underscore field of `RRoom` (ADR 0031).
    // `floor boards` is timber laid straight: the preview lays the timber finish;
    // the board layout stays the plan drawing's.
    ...(r.floor !== undefined ? { pattern: r.floor } : r.boards !== undefined ? { pattern: "timber" } : {}),
  };
}

/** What is set into a worktop. */
const IN_WORKTOP = new Set(["t0:kitchen_sink", "t0:stove", "t0:cooktop"]);

/** The rectangles a worktop drawn from its back line covers, its corner squares with each: one a segment. */
function armsOf({ points, depth, side }: BackLine): Array<[x0: Um, y0: Um, x1: Um, y1: Um]> {
  const s = side === "left" ? depth : -depth;
  return points.slice(1).map((b, i) => {
    const a = points[i] as Pt;
    const [dx, dy] = [-Math.sign(b[1] - a[1]) * s, Math.sign(b[0] - a[0]) * s];
    return [
      Math.min(a[0], b[0], a[0] + dx),
      Math.min(a[1], b[1], a[1] + dy),
      Math.max(a[0], b[0], a[0] + dx),
      Math.max(a[1], b[1], a[1] + dy),
    ];
  });
}

/**
 * The sinks and hobs that stand wholly in one run of a worktop that turns a corner, each with the first such worktop.
 * Every one of the first is asked of each segment of the others, five at most; the core's limit on a plan's elements
 * (`E_ELEMENT_LIMIT`) bounds both counts.
 */
function inWorktops(furniture: readonly Furniture[]): Array<[Furniture, Furniture]> {
  const tops = furniture.flatMap((f) => (f.back ? [[f, armsOf(f.back)] as const] : []));
  if (tops.length === 0) return [];
  return furniture.flatMap((f): Array<[Furniture, Furniture]> => {
    if (!IN_WORKTOP.has(f.asset)) return [];
    const [x, y, w, d] = [f.centre[0], f.centre[1], f.size.w / 2, f.size.d / 2];
    const top = tops.find(([, arms]) =>
      arms.some(([x0, y0, x1, y1]) => x - w >= x0 && x + w <= x1 && y - d >= y0 && y + d <= y1),
    );
    return top ? [[f, top[0]]] : [];
  });
}

/**
 * A piece of furniture. A handed asset (`T0_HANDED`) needs the plan's reflection of the piece: it
 * carries `mirror` when `mirrored` (this storey's reflected ids, from the core's Plan JSON) holds
 * it, and when that fact is unknown (`null`: the core could not project the plan) it stands as a
 * grey box, ledgered, rather than show a hand the drawing may not.
 */
function furnitureOf(
  f: RFurniture,
  mirrored: ReadonlySet<string> | null,
  ledger: Assumption[],
  seating: SeatedSide | undefined,
  line: BackLine | undefined,
): Furniture {
  const rotate = f.rotate ?? 0;
  // Under 1 mm deep no part of a cabinet is left (`bentCounter`), and a piece is never left out: its outline stands.
  const back = line && line.depth >= um(1) ? line : undefined;
  let asset = seating ? "t0:island" : f.poly && !back ? "greybox" : assetFor(f.category);
  const unread = seating
    ? false
    : f.poly
      ? !back && "furniture-polygon-as-outline-block"
      : seatingUnread(asset) && "furniture-seats-not-read";
  if (unread) {
    asset = "greybox";
    ledger.push({
      kind: "furniture",
      id: f.id,
      field: "asset",
      value: "greybox",
      provenance: "default",
      rule: unread,
    });
  }
  // Handed at THIS piece's size (its own width and depth: the plan box turned back), so a bicycle
  // stood along its depth, symmetric there, is never greyed for want of its reflection (red-team
  // N3, PR #463).
  const turned = Math.abs(rotate % 180) === 90;
  const [w, d] = turned ? [f.size.h, f.size.w] : [f.size.w, f.size.h];
  const handed = isHandedAsset(asset) && handedAt(asset.slice("t0:".length), w, d);
  if (handed && mirrored === null) {
    asset = "greybox";
    ledger.push({
      kind: "furniture",
      id: f.id,
      field: "asset",
      value: "greybox",
      provenance: "default",
      rule: "furniture-handed-mirror-unknown",
    });
  }
  return {
    id: f.id,
    source: source(f),
    category: f.category,
    ...(f.room ? { room: f.room } : {}),
    centre: umPoint({ x: f.at.x + f.size.w / 2, y: f.at.y + f.size.h / 2 }),
    size: { w: um(f.size.w), d: um(f.size.h) },
    yawDeg: rotate === 0 ? 0 : -rotate,
    asset,
    ...(handed && mirrored?.has(f.id) ? { mirror: true as const } : {}),
    ...(f.poly && !seating ? { outline: f.poly.map(umPoint) } : {}),
    ...(back ? { back } : {}),
    ...(seating ? { seating: { top: (f.poly ?? rectRing(f.at, f.size)).map(umPoint), ...seating } } : {}),
    ...(f.sections
      ? {
          sections: {
            height: um(f.sections.height),
            items: f.sections.items.map(({ kind, height }) => ({ kind, height: um(height) })),
          },
        }
      : {}),
  };
}

/** What the core's `describe()` says of one surface's steps: their height, or why there is none. */
export type StepsFact = Pick<OutdoorSteps, "drop" | "from" | "startUnknown" | "omitted">;

function outdoorOf(o: ROutdoor, facts: ReadonlyMap<string, StepsFact> | undefined): Outdoor {
  const { steps } = o;
  return {
    id: o.id,
    source: source(o),
    surface: o.surface,
    polygon: polygon(o.poly ?? rectRing(o.at, o.size)),
    ...(o.rail?.length ? { rail: [...o.rail] } : {}),
    ...(steps
      ? {
          steps: {
            dir: steps.dir,
            side: steps.side,
            risers: steps.risers,
            run: um((steps.risers - 1) * steps.going),
            ...(facts?.get(o.id) ?? { omitted: "not-read" as const }),
          },
        }
      : {}),
  };
}

/** The rectangle's sides in the core's edge order (`edgesOf`, `src/elements/void.ts`): edges 0 to 3. */
const VOID_SIDES = ["top", "right", "bottom", "left"] as const;

/**
 * A railed void's railing (card RM9.134), read from the core: the rectangle's railed sides
 * (`RVoid.rail`) or the ring's railed edges (`RVoid.railEdges`) on its own outline, never its box.
 * `undefined` when it rails nothing.
 */
function voidRailOf(v: RVoid): VoidRail | undefined {
  const edges = v.poly
    ? [...new Set(v.railEdges ?? [])].filter((k) => Number.isInteger(k) && k >= 0 && k < (v.poly?.length ?? 0))
    : VOID_SIDES.flatMap((side, k) => (((v.rail ?? []) as readonly string[]).includes(side) ? [k] : []));
  if (edges.length === 0) return undefined;
  return {
    id: v.id,
    source: source(v),
    ring: ring(v.poly ?? rectRing(v.at, v.size)),
    edges: edges.sort((a, b) => a - b),
  };
}

const fenceOf = (f: RFence): Fence => ({
  id: f.id,
  source: source(f),
  style: f.style,
  points: f.points.map(umPoint),
  closed: f.closed,
});

const OPPOSITE: Readonly<Record<Side, Side>> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/**
 * A stair's flights in climbing order, each with the edge its climb starts from and the tread
 * divisions the plan draws on it, read from the core and never re-derived: a turning stair's
 * `flights` (each `tail`, the edge it is entered by on THIS storey) and `landings`, or a straight
 * stair's own rectangle and `entryEdges` (the core's tail, which a `place` frame has carried). On a
 * `dir down` stop the tail is the flight's head, so the climb's foot is the opposite edge. The
 * count is the core's `treadCount` of the run (the side the tail runs along, as the drawing reads
 * it) and of the `risers` the flight writes, if any, so the treads stand on the drawing's tread lines. `undefined` when the core does not export
 * `treadCount` (a core before the amendment of 2026-11-06 to ADR 0031): no stair is built then.
 */
function stairPieces(s: RStair, ledger: Assumption[]): Pick<Stair, "flights" | "landings"> | undefined {
  const treadCount = (core as Partial<typeof core>).treadCount;
  if (typeof treadCount !== "function") return undefined;
  const flight = (at: Point, size: { w: number; h: number }, tail: Side, risers?: number): StairFlight => ({
    at: umPoint(at),
    size: { w: um(size.w), h: um(size.h) },
    foot: s.dir === "up" ? tail : OPPOSITE[tail],
    treads: treadCount(tail === "top" || tail === "bottom" ? size.h : size.w, risers),
  });
  if (s.flights && s.landings) {
    const flights = s.flights;
    return {
      flights: flights.map((f) => flight(f.at, f.size, f.tail, f.risers)),
      landings: s.landings.map((l, i) => {
        const winders = winderRings(s.id, i, l, flights[i], flights[i + 1], ledger);
        return {
          at: umPoint(l.at),
          size: { w: um(l.size.w), h: um(l.size.h) },
          ...(winders ? { winders } : {}),
          ...(l.exit ? { exit: l.exit } : {}),
        };
      }),
    };
  }
  const tail = entryEdges(s)[0];
  return tail ? { flights: [flight(s.at, s.size, tail)], landings: [] } : undefined;
}

const stairOf = (s: RStair, ledger: Assumption[]): Stair => ({
  id: s.id,
  source: source(s),
  box: box(s),
  dir: s.dir,
  width: um(s.width),
  ...stairPieces(s, ledger),
  ...(s.rail ? { rail: [...s.rail] } : {}),
});

/** A straight line the core draws (mm, plan axes). */
type Segment = readonly [Point, Point];

const rectOf = (p: RStairPiece): { x: number; y: number; w: number; h: number } => ({
  x: p.at.x,
  y: p.at.y,
  w: p.size.w,
  h: p.size.h,
});

/** Where a flight after `l` would stand, on the winders a stair ends on: the line of its `exit`, no depth. */
function pastExit(l: RStairPiece, exit: Side): ReturnType<typeof rectOf> {
  const { x, y, w, h } = rectOf(l);
  if (exit === "top" || exit === "bottom") return { x, y: exit === "top" ? y : y + h, w, h: 0 };
  return { x: exit === "left" ? x : x + w, y, w: 0, h };
}

/**
 * Landing `i` of stair `id` as its tapered treads (card RM1.2g), between the flights `before` and
 * `after` it (or, with an `exit`, that side), cut on the lines the plan's glyph draws across it: the core's own `winderTreads` (a
 * public export, pure and bounded, at most `MAX_WINDERS - 1` lines; no storey is drawn for them).
 * `undefined` on a level landing. A `winders` landing whose lines this cannot read (a core without
 * `winderTreads`, or lines that are not `n - 1` from one inner corner) is built level and ledgered
 * `stair-winders-not-read`, so the preview never quietly drops the steps the plan states.
 */
function winderRings(
  id: string,
  i: number,
  l: RStairPiece,
  before: RStairPiece | undefined,
  after: RStairPiece | undefined,
  ledger: Assumption[],
): Pt[][] | undefined {
  if (l.winders === undefined) return undefined;
  const lines = (core as Partial<typeof core>).winderTreads;
  const past = after ? rectOf(after) : l.exit && pastExit(l, l.exit);
  const rings =
    typeof lines === "function" && before && past ? treadRings(l, before, lines(l, rectOf(before), past)) : undefined;
  if (!rings)
    ledger.push({
      kind: "stair",
      id,
      field: `winders(landing ${i + 1})`,
      value: "level",
      provenance: "default",
      rule: "stair-winders-not-read",
    });
  return rings;
}

/** How near two drawn coordinates (mm) must be to be one: the drawing computes both from the same numbers. */
const NEAR_MM = 1e-6;

/**
 * The tapered treads of a `winders <n>` landing (card RM1.2g), in climbing order, each its plan
 * ring (µm), cut out of the landing by the lines the core draws across it (`winderTreads`), never
 * re-derived: those `n - 1` lines fan from the landing's inner corner, the corner of the side the
 * flight `before` stands against (the side the climb enters by), to the two sides that corner does
 * not lie on. Ordered by their angle from the entry side, tread `k` is the corner, the end of line
 * `k - 1` (of the entry side for the first), the landing's far corner when the two ends lie on
 * different sides, and the end of line `k` (of the exit side for the last). `undefined` on a level
 * landing, and where the lines are not exactly `n - 1` from one such corner: that landing is then
 * built level ({@link winderRings} ledgers it). Exported for its test only (`test/stair.test.ts`).
 */
export function treadRings(l: RStairPiece, before: RStairPiece, lines: readonly Segment[]): Pt[][] | undefined {
  const n = l.winders;
  if (n === undefined) return undefined;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= NEAR_MM;
  const [x0, y0] = [l.at.x, l.at.y];
  const [x1, y1] = [x0 + l.size.w, y0 + l.size.h];
  const inside = (p: Point): boolean =>
    p.x >= x0 - NEAR_MM && p.x <= x1 + NEAR_MM && p.y >= y0 - NEAR_MM && p.y <= y1 + NEAR_MM;
  const [bx0, by0, bx1, by1] = [before.at.x, before.at.y, before.at.x + before.size.w, before.at.y + before.size.h];
  /** Whether the flight before stands against the side from `(ax, ay)` to `(bx, by)` (one axis fixed). */
  const against = (ax: number, ay: number, bx: number, by: number): boolean =>
    ay === by
      ? (near(by0, ay) || near(by1, ay)) && bx0 < Math.max(ax, bx) - NEAR_MM && bx1 > Math.min(ax, bx) + NEAR_MM
      : (near(bx0, ax) || near(bx1, ax)) && by0 < Math.max(ay, by) - NEAR_MM && by1 > Math.min(ay, by) + NEAR_MM;
  const fans = (
    [
      [x0, y0],
      [x1, y0],
      [x1, y1],
      [x0, y1],
    ] as const
  ).flatMap(([cx, cy]) => {
    // The sides this corner does not lie on: `x = ox` and `y = oy`.
    const [ox, oy] = [near(cx, x0) ? x1 : x0, near(cy, y0) ? y1 : y0];
    // The entry side through it: along x (the side `y = cy`) or along y (`x = cx`), or neither.
    const alongX = against(cx, cy, ox, cy);
    if (!alongX && !against(cx, cy, cx, oy)) return [];
    const ends = lines.flatMap(([a, b]): Point[] => {
      for (const [p, q] of [
        [a, b],
        [b, a],
      ] as const)
        if (near(p.x, cx) && near(p.y, cy) && inside(q) && (near(q.x, ox) || near(q.y, oy))) return [q];
      return [];
    });
    return ends.length === n - 1 ? [{ c: { x: cx, y: cy }, ox, oy, alongX, ends }] : [];
  });
  const fan = fans[0];
  if (fans.length !== 1 || !fan) return undefined;
  const { c, ox, oy, alongX } = fan;
  const entry: Point = alongX ? { x: ox, y: c.y } : { x: c.x, y: oy };
  const exit: Point = alongX ? { x: c.x, y: oy } : { x: ox, y: c.y };
  const [ux, uy] = [entry.x - c.x, entry.y - c.y];
  /** The angle at the corner from the entry side to `p`, within the quarter turn. */
  const angle = (p: Point): number => {
    const [vx, vy] = [p.x - c.x, p.y - c.y];
    return Math.atan2(Math.abs(ux * vy - uy * vx), ux * vx + uy * vy);
  };
  const ends = [entry, ...[...fan.ends].sort((a, b) => angle(a) - angle(b)), exit];
  const onX = (p: Point): boolean => near(p.x, ox);
  const onY = (p: Point): boolean => near(p.y, oy);
  return Array.from({ length: n }, (_, k) => {
    const [a, b] = [ends[k] as Point, ends[k + 1] as Point];
    const far = !(onX(a) && onX(b)) && !(onY(a) && onY(b));
    return [c, a, ...(far ? [{ x: ox, y: oy }] : []), b].map(umPoint);
  });
}

/** A corner window reaches past the end of its straight host to the outer face of the
 * perpendicular host. The joinery subtracts both rectangles from the body, but their
 * common block must belong to the sill and lintel only once. Give each cut its side
 * of the diagonal, so the panes and trim use the same mitre as the wall. */
function cornerWindows() {
  type End = { cut: Ring3; axis: 0 | 1; end: number; inside: number };
  const ends = new Map<string, End>();
  return (w: RWindow, cut: Ring3): void => {
    const host = w.host;
    if (!host || host.arc || cut.length !== 4) return;
    const { a, b } = host;
    const axis = a.y === b.y ? 0 : a.x === b.x ? 1 : undefined;
    if (axis === undefined) return;
    const along = axis === 0 ? "x" : "y";
    for (const c of [a, b]) {
      const distance = c[along] - w.at[along];
      if (Math.abs(distance) >= w.width / 2) continue;
      const face = w.at[along] + (Math.sign(distance) * w.width) / 2;
      const end = um(face);
      const inside = um(2 * c[along] - face);
      const key = `${um(c.x)},${um(c.y)}:${w.sill}:${w.head}`;
      const other = ends.get(key);
      if (!other) {
        ends.set(key, { cut, axis, end, inside });
        continue;
      }
      if (axis === other.axis) continue;
      // Only match two windows which reach each other's outer face exactly.
      const x = axis === 0 ? { cut, end, inside } : other;
      const y = axis === 1 ? { cut, end, inside } : other;
      const outer = ([u, v]: Pt) => u === x.end && v === y.end;
      if (!x.cut.some(outer) || !y.cut.some(outer)) continue;
      const i = x.cut.findIndex(([u, v]) => u === x.end && v === y.inside);
      const j = y.cut.findIndex(([u, v]) => u === x.inside && v === y.end);
      if (i < 0 || j < 0) continue;
      x.cut[i] = [x.inside, y.inside];
      y.cut[j] = [x.inside, y.inside];
      ends.delete(key);
    }
  };
}

/** One storey's walls and openings, through the core's joinery. */
function wallsAndOpenings(
  ir: ResolvedPlan,
  byId: ReadonlyMap<string, ResolvedElement>,
  tol: number,
  authored: (w: RWall) => { heightAuthored?: true },
  mirroredDoors: ReadonlySet<string> | null,
  sample: ((p: Point) => void) | undefined,
  most: number | undefined,
): { walls: Wall[]; openings: Opening[]; footprint: Ring3[] } & Pick<Beside, "gone" | "outlineOf" | "exactOutline"> {
  const {
    standing: own,
    exactOutline,
    gone,
    outlineOf,
  } = ownershipBeside(
    ir.walls,
    (ir.drawn?.walls ?? []).filter((w) => w.status === "demolish"),
    (loops) => tessellateLoops(loops, tol, sample),
    (loops) => tessellateLoops(loops, tol),
    most,
  );
  const mitre = cornerWindows();
  const cutsOf = new Map<number, string[]>();
  // All owners of a shared vertex (including a straight neighbour and
  // the storey outline) must round the same half-micrometre tie alike.
  let wallPoint = umPoint;
  const openings: Opening[] = [];
  for (const cut of own.cuts) {
    const host = ir.walls[cut.wall];
    const op = cut.opening;
    const id = op.ownerId;
    if (!host || !id) continue;
    const el = byId.get(id);
    const kind =
      op.kind ?? (el?.kind === "door" || el?.kind === "window" || el?.kind === "opening" ? el.kind : "opening");
    const outer = tessellateLoops([cut.loop], tol, sample)[0] ?? [];
    // The core registers every opening with a sill (a window's own, 0 for a door or a cased
    // opening) and a head; an opening without them would be dropped here, which the corpus test
    // turns red by counting the scene's openings against the joinery's cuts.
    const sill = op.sill;
    const head = op.head ?? (el && "head" in el ? (el as RDoor | RWindow | ROpening).head : undefined);
    if (sill === undefined || head === undefined) continue;
    const door = el?.kind === "door" ? (el as RDoor) : undefined;
    const hosted = el as RDoor | RWindow | ROpening | undefined;
    const at = inCut(op.at, hosted?.host ?? null, cut.loop);
    const point = op.jambs === "parallel" ? chordPoint : umPoint;
    if (op.jambs === "parallel") wallPoint = chordPoint;
    const jambs = jambsOf(at, op.width, hosted?.host ?? null, op.jambs);
    const leaves = door
      ? doorLeaves(at === op.at ? door : { ...door, at }).map(
          (l) => [point(l.hinge), point(l.farJamb), point(l.leafEnd)] as [Pt, Pt, Pt],
        )
      : [];
    const slot = outer.map(point);
    if (el?.kind === "window") mitre(el, slot);
    openings.push({
      id,
      source: el ? source(el) : { kind, id },
      kind,
      ...(door?.doorKind ? { doorKind: door.doorKind } : door ? { doorKind: "hinged" as const } : {}),
      ...(door?.on ? { on: { ...door.on } } : {}),
      host: host.id,
      cut: slot,
      centre: umPoint(at),
      jambs,
      // Radial is the existing window representation. Only serialize the override
      // or a compound cut which needs its host circle as well.
      // So is a straight host's cut that runs on along a curve: its jambs are parallel, whatever its outline.
      ...(op.jambs === "parallel" || (cut.loop.length > 4 && !hosted?.host?.arc)
        ? { jambForm: "parallel" as const }
        : {}),
      ...(op.jambs === "radial" && hosted?.host?.arc && cut.loop.length > 4
        ? { jambForm: op.jambs, hostCircle: { c: umPoint(hosted.host.arc.center), r: um(hosted.host.arc.r) } }
        : {}),
      ...(leaves.length > 0 ? { leaves } : {}),
      width: um(op.width),
      sill: um(sill),
      head: um(head),
      ...(door ? { hinge: door.hinge, swing: door.swing } : {}),
      ...(door?.slide ? { slide: door.slide } : {}),
      ...(door ? slidOpen(door, mirroredDoors) : {}),
      ...(door?.lift ? { lift: liftOf(door.lift, um(head) - um(sill)) } : {}),
    });
    cutsOf.set(cut.wall, [...(cutsOf.get(cut.wall) ?? []), id]);
  }
  const walls: Wall[] = own.owned.map((o) => ({
    id: o.wall.id,
    source: source(o.wall),
    category: o.wall.category,
    material: o.wall.material,
    footprint: o.pieces.map((p) => polygon(p.outer, p.holes, wallPoint)),
    body: o.body.map((p) => polygon(p.outer, p.holes, wallPoint)),
    height: um(o.wall.height),
    ...authored(o.wall),
    thickness: um(o.wall.thickness),
    cuts: cutsOf.get(o.index) ?? [],
  }));
  return { walls, openings, footprint: own.outline.map((r) => r.map(wallPoint)), gone, outlineOf, exactOutline };
}

/**
 * The storey's `status demolish` walls, from the plan as drawn (B3a's `ir.drawn`), solid, hosting
 * nothing. Each is TRIMMED to the standing walls (red-team round 1): the ghosts are joined with the
 * standing walls, standing walls listed first, so at a junction the joinery's own rule gives the
 * corner to the thicker wall and a thickness tie to the standing one, and a ghost butting a standing
 * wall stops at its face instead of standing in its openings. The standing walls' own ownership (H1)
 * is computed apart (`ownershipBeside`) and stays the plan after the demolition: a demolished wall
 * never takes a share of a standing one, and only cuts a round one's curve where it ends in it. A ghost THICKER than a standing wall it meets would keep
 * that corner; what it then overlaps of any standing wall is measured and ledgered
 * (`wall-demolish-overlap`), never guessed away.
 */
function demolishedOf(
  gone: readonly GoneWall[],
  standing: readonly Wall[],
  ledger: Assumption[],
  authored: (w: RWall) => { heightAuthored?: true },
): Wall[] {
  const shared = overlapWith();
  return gone.flatMap((o) => {
    const pieces = o.pieces.map((p) => polygon(p.outer, p.holes));
    // Wholly inside thicker standing walls: nothing of it is left to show.
    if (pieces.length === 0) return [];
    const overlap = pieces.reduce(
      (s, p) => s + standing.reduce((t, w) => t + w.footprint.reduce((u, q) => u + shared(p, q), 0), 0),
      0,
    );
    if (overlap > FLOOR_OVERLAP_MIN_UM2) {
      ledger.push({
        kind: "wall",
        id: o.wall.id,
        field: "status",
        value: `ghost overlaps a thinner standing wall by ${Math.round(overlap / 1e6)} mm²`,
        provenance: "default",
        rule: "wall-demolish-overlap",
      });
    }
    return [
      {
        id: o.wall.id,
        source: source(o.wall),
        category: o.wall.category,
        material: o.wall.material,
        footprint: pieces,
        body: o.body.map((p) => polygon(p.outer, p.holes)),
        height: um(o.wall.height),
        ...authored(o.wall),
        thickness: um(o.wall.thickness),
        cuts: [],
      },
    ];
  });
}

/**
 * Where a `garage` door's open panel goes (card RM9.340), the core's figures on the µm grid. What reaches into the room is
 * kept and the rest of the panel's `height` rises, so the two always add up to it, also on a `lift vertical` with no
 * written `head`, where the core gives no `rises`. Core 1.79.0
 * and earlier have no `lift`, and none is written.
 */
function liftOf(lift: NonNullable<RDoor["lift"]>, height: number): NonNullable<Opening["lift"]> {
  const depth = Math.max(0, Math.min(height, um(lift.depth)));
  return { rises: height - depth, depth };
}

/** The kinds with two panels on two tracks, whose tracks a reflection swaps. */
export const isBypass = (d: RDoor): boolean => d.doorKind === "sliding" || d.doorKind === "glazed_sliding";

/** How far a door that slides is drawn open, and whether a `place` reflects it (`Opening.open`, `mirror`). */
function slidOpen(d: RDoor, mirrored: ReadonlySet<string> | null): Pick<Opening, "open" | "mirror"> {
  if (d.open === undefined) return {};
  if (d.doorKind === "barn" || d.doorKind === "pocket") return { open: d.open };
  if (!isBypass(d) || mirrored === null) return {};
  return { open: d.open, ...(mirrored.has(d.id) ? { mirror: true as const } : {}) };
}

/**
 * `at` moved across a straight host into the middle of its cut: the core cuts the wall on the wall's own
 * line for an opening written a little beside it (card RM8.8d), and what fills the hole stands in the hole.
 * Read off the cut, so a core that cut round the opening's own point still agrees with itself. The same
 * point back when it is there already.
 */
function inCut(at: Point, host: RDoor["host"], loop: EdgeLoop): Point {
  if (!host || host.arc || loop.length === 0) return at;
  const [dx, dy] = [host.b.x - host.a.x, host.b.y - host.a.y];
  const len = Math.hypot(dx, dy);
  if (!(len > 0)) return at;
  const [nx, ny] = [-dy / len, dx / len];
  const across = loop.map((e) => {
    const p = e.t === "arc" ? e.arc.a : e.a;
    return (p.x - at.x) * nx + (p.y - at.y) * ny;
  });
  // A cut that runs on past the host's end, along a curve, is centred on the host's line (core card RM9.666a).
  const v = loop.length > 4 ? (host.a.x - at.x) * nx + (host.a.y - at.y) * ny : (minOf(across) + maxOf(across)) / 2;
  // Half the core's fusing distance, as the core itself reads "on the line" (`ON_LINE_MM`).
  return Math.abs(v) <= 0.0075 ? at : { x: at.x + nx * v, y: at.y + ny * v };
}

/**
 * An opening's two jambs on its host's centreline: the core's own chord through the doorway (on a
 * curved host the two ends of the joinery's cut, where the core draws the jambs and hangs a door's
 * leaves: core card ARC1b), read through `doorSwing` with a probe door of the opening's width, so the
 * 3D package never re-derives a wall direction.
 */
function jambsOf(at: Point, width: number, host: RDoor["host"], jambs?: RDoor["jambs"]): [Pt, Pt] {
  const s = host ? doorSwing({ at, width, hinge: "left", swing: "in", host, jambs }) : null;
  const point = jambs === "parallel" ? chordPoint : umPoint;
  return s ? [point(s.hinge), point(s.farJamb)] : [umPoint(at), umPoint(at)];
}

/**
 * A written `level … slab` (mm) in micrometres (card RM6.1b). The core takes any positive value, so
 * one under half a micrometre rounds to 0: it is laid 1 µm thick, the least the Scene3D holds, and
 * ledgered `slab-rounded-up`, never replaced by the 200 mm default (that would guess).
 */
function slabOf(level: number, slab: number, ledger: Assumption[]): Um {
  const v = um(slab);
  if (v >= 1) return v;
  ledger.push({
    kind: "slab",
    id: "slab",
    field: `slab_um(L${level})`,
    value: { written_mm: slab, built_um: 1 },
    provenance: "derived",
    rule: "slab-rounded-up",
  });
  return 1;
}

function levelOf(
  s: Storey,
  standing: readonly RRoof[],
  ledger: Assumption[],
  tol: number,
  mirrored: ReadonlySet<string> | null,
  mirroredDoors: ReadonlySet<string> | null,
  revealed: ReadonlySet<string> | null | undefined,
  slab: number | undefined,
  heightAuthored: BuildOptions["heightAuthored"],
  valleys: RoofValleys | undefined,
  roofWalls: ReadonlyMap<string, string> | undefined,
  roofWallLists: ReadonlyMap<string, string[]> | undefined,
  dormered: Dormered | undefined,
  steps: ReadonlyMap<string, StepsFact> | undefined,
  seated: ReadonlyMap<string, SeatedSide> | undefined,
  bent: ReadonlyMap<string, BackLine> | undefined,
  drained: ReadonlySet<string> | undefined,
  hasAbove: boolean,
  roofed: boolean,
  outlines: Beside["outlineOf"][],
  most: number | undefined,
  sheet?: SheetFacts,
): Level {
  const { ir, level } = s;
  const els = ir.elements;
  // Resolve written passage heads while indexing this storey's elements. The
  // same statement can produce several ids and an id can recur upstairs.
  const byId = new Map(
    els.map((e) => {
      if (sheet && e.kind === "opening" && e.span && sheet.written.has(e.span)) sheet.heads.add(`${level}/${e.id}`);
      return [e.id, e] as const;
    }),
  );
  const of = <K extends ResolvedElement["kind"]>(k: K): Extract<ResolvedElement, { kind: K }>[] =>
    els.filter((e): e is Extract<ResolvedElement, { kind: K }> => e.kind === k);
  const ownHeight = heightAuthored ?? ((w: RWall, storey: number) => w.height !== storey);
  const authored = (w: RWall): { heightAuthored?: true } =>
    ownHeight(w, ir.storeyHeight) ? { heightAuthored: true } : {};
  // Save only the interior chord samples, never the endpoints shared with a straight run.
  // Every chord has one such point. Ownership visits the same arc on several rings.
  const samples: Pt[] = [];
  const seen = new Set<string>();
  const sample =
    (hasAbove || roofed || of("outdoor").length > 0) && tol !== DEFAULT_CURVE_TOL_MM
      ? (p: Point) => {
          const q = umPoint(p);
          const key = q.join(",");
          if (seen.has(key)) return;
          seen.add(key);
          samples.push(q);
        }
      : undefined;
  const { walls, openings, footprint, gone, outlineOf, exactOutline } = wallsAndOpenings(
    ir,
    byId,
    tol,
    authored,
    mirroredDoors,
    sample,
    most,
  );
  outlines.push(outlineOf);
  sheet?.outlines?.push(exactOutline);
  const demolished = demolishedOf(gone, walls, ledger, authored);
  for (const w of demolished) {
    ledger.push({
      kind: "wall",
      id: w.id,
      field: "status",
      value: "demolish",
      provenance: "authored",
      rule: "wall-demolish-ghost",
    });
  }
  const rooms = of("room").map((r) => floorOf(r, tol));
  for (const r of of("room")) {
    if (!r.floorOffset) continue;
    ledger.push({
      kind: "floor",
      id: r.id,
      field: "floor_offset",
      value: `${r.floorOffset} mm, not drawn: the room's floor, doors and windows stand on the storey floor`,
      provenance: "authored",
      rule: "room-floor-offset-omitted",
    });
  }
  for (const w of of("window")) {
    if (revealed === undefined) break;
    if (revealed === null) {
      ledger.push({
        kind: "window",
        id: w.id,
        field: "reveal",
        value:
          "not known whether the window writes `reveal` or `frame`, which are not built: the frame stands in the middle of its wall, at the default depth",
        provenance: "default",
        rule: "window-reveal-unknown",
      });
      continue;
    }
    if (!revealed.has(w.id)) continue;
    ledger.push({
      kind: "window",
      id: w.id,
      field: "reveal",
      value: "`reveal` and `frame` are not built: the frame stands in the middle of its wall, at the default depth",
      provenance: "authored",
      rule: "window-reveal-omitted",
    });
  }
  for (const f of drained?.size ? of("furniture") : []) {
    if (!drained!.has(f.id)) continue;
    ledger.push({
      kind: "furniture",
      id: f.id,
      field: "drain",
      value: "`drain channel` is not built: the shower stands on a tray with a round waste in the middle",
      provenance: "authored",
      rule: "shower-channel-omitted",
    });
  }
  for (const d of of("door")) {
    // The leaves are the core's own, as wide as `leaf` says; the door frame beside them is not built. `clear opening`
    // is read by the checks and draws nothing, so it has no row. An older core writes no `leaf`.
    if (d.leaf === undefined || !(d.leaf * (d.doorKind === "double" ? 2 : 1) < d.width)) continue;
    ledger.push({
      kind: "door",
      id: d.id,
      field: "leaf",
      value: `built ${d.leaf} mm wide, as \`leaf\` says: the opening stays open beside it, where no door frame is built`,
      provenance: "authored",
      rule: "door-leaf-frame-omitted",
    });
  }
  const lifts = floorLifts(rooms, floorOverlaps(rooms));
  const floors = rooms.map((f) => {
    const lift = lifts.get(f.id);
    if (lift === undefined) return f;
    ledger.push({
      kind: "floor",
      id: f.id,
      field: "lift_mm",
      value: lift / 1000,
      provenance: "derived",
      rule: "floor-overlap-lift",
    });
    return { ...f, lift };
  });
  // The core names the roof, not the plane. Locate the centre on the unrounded surfaces
  // retained by roofOf, so a dropped plane never shifts a later window's index.
  const retained = new Map<string, RRoofSurface[]>();
  if (valleys?.budget)
    ledger.push({
      kind: "roof",
      field: `valleys(L${level})`,
      value: "not worked out: the storey is past the core's step budget",
      provenance: "default",
      rule: "roof-valleys-not-read",
    });
  const standingWalls = new Set(walls.map((w) => w.id));
  const roofs = standing.map((r): Roof => {
    const planes: RRoofSurface[] = [];
    retained.set(r.id, planes);
    const wall = roofWalls?.get(r.id);
    const listed = roofWallLists?.get(r.id);
    return roofOf(
      r,
      source(r),
      ledger,
      planes,
      listed ?? (wall && standingWalls.has(wall) ? wall : undefined),
      valleys,
      dormered,
    );
  });
  // Flat polygons and listed roofs need wall lengths for the slab height and gaps (`flat-roof.ts`).
  if (roofs.some((r) => r.form === "flat" && !r.wall))
    walls.forEach((w, i) => {
      const own = ir.walls[i];
      if (own) w.line = tessellateLine(own, tol).map(umPoint);
    });
  const roofWindows = of("roof_window").flatMap((w) => {
    const { id, roof, at, footprint } = w;
    if (!footprint.length) return [];
    // One that comes out of a roof that stays is not there after the work: the roof is whole. The row of a roof
    // that comes out already speaks for the windows in it.
    if ("status" in w && w.status === "demolish") {
      if (retained.has(roof))
        ledger.push({
          kind: "roof_window",
          id,
          field: `status(L${level})`,
          value: "Roof window marked for demolition. It is omitted and the roof is closed there.",
          provenance: "authored",
          rule: "roof-window-demolish-omitted",
        });
      return [];
    }
    const plane = retained.get(roof)?.findIndex((s) => inRing(at, s.ring));
    const host = standing.find((r) => r.id === roof);
    const outline = footprint.map(umPoint);
    // A joined plane ends at the wing: the whole window must lie in what is left of it, not only its centre.
    const joined = host !== undefined && valleys?.surfaces.has(host) === true;
    const left = plane === undefined || plane < 0 ? undefined : roofs.find((r) => r.id === roof)?.planes?.[plane];
    const cut = joined && !(left && fits(outline, left.ring));
    if (cut && host.surfaces?.some((s) => inRing(at, s.ring)))
      ledger.push({
        kind: "roof",
        id: roof,
        field: `window(L${level})`,
        value: { window: id, reason: "it reaches past the line where the wing's roof and the main one meet" },
        provenance: "derived",
        rule: "roof-window-under-wing-omitted",
      });
    return cut || plane === undefined || plane < 0 ? [] : [{ id, roof, plane, footprint: outline }];
  });
  for (const k of ["elevator", "escalator"] as const) {
    for (const e of of(k)) {
      ledger.push({
        kind: k,
        id: e.id,
        field: "geometry",
        value: "omitted",
        provenance: "default",
        rule: "v0-omits-vertical-transport",
      });
    }
  }
  const voidRails = of("void").flatMap((v) => voidRailOf(v) ?? []);
  const result: Level = {
    level: s.level,
    ...(s.name ? { name: s.name } : {}),
    elevation: um(ir.elevation),
    storeyHeight: um(ir.storeyHeight),
    // The storey's own `level … slab` (card RM6.1b); not written, no key.
    ...(slab !== undefined ? { slab: slabOf(s.level, slab, ledger) } : {}),
    footprint,
    ...(samples.length ? { wallArcPoints: samples } : {}),
    floors,
    walls,
    ...(demolished.length > 0 ? { demolished } : {}),
    openings,
    furniture: of("furniture").map((f) => furnitureOf(f, mirrored, ledger, seated?.get(f.id), bent?.get(f.id))),
    stairs: of("stair").map((st) => stairOf(st, ledger)),
    // A core `void … polygon` (an L) carries the rectangles its hole is made of (`parts`): each is
    // one box, ids `<id>#<k>` (unique per collection), `source` still naming the void.
    voids: of("void").flatMap((v) =>
      v.parts ? v.parts.map((p, k) => ({ ...box({ ...v, at: p.at, size: p.size }), id: `${v.id}#${k}` })) : [box(v)],
    ),
    ...(voidRails.length > 0 ? { voidRails } : {}),
    columns: of("column").map(box),
    outdoor: of("outdoor").map((o) => outdoorOf(o, steps)),
    fences: of("fence").map(fenceOf),
    roofs,
    ...(roofWindows.length ? { roofWindows } : {}),
    // The axes the plan declares, in the core's label order (DS12); none declared, none written.
    ...(ir.axes?.length ? { axes: ir.axes.map((a): Axis => ({ axis: a.axis, pos: um(a.pos), label: a.label })) } : {}),
  };
  for (const [piece, top] of inWorktops(result.furniture)) {
    ledger.push({
      kind: "furniture",
      id: piece.id,
      field: "asset",
      value: `built as a unit of its own where it stands in worktop ${top.id}: no hole is cut in that worktop or its cabinets`,
      provenance: "default",
      rule: "worktop-cutout-omitted",
    });
  }
  // The plan's own answer decides which side of a window the floor is on. The mesh has it only
  // from the floors' chords, rounded to whole micrometres, so write the plan's down where the
  // two differ: it then lasts through a Scene3D round trip. An older peer has only the polygon reading.
  // Each window asks over the storey's rooms and voids; the core's limit on a plan's elements
  // (`E_ELEMENT_LIMIT`) bounds both counts, and so their product.
  const read = (core as Partial<typeof core>).windowFloorSide;
  if (read) {
    const meshSide = windowSides(result);
    let sideOf: ReturnType<typeof read> | undefined;
    for (const o of openings) {
      if (o.kind !== "window") continue;
      const w = byId.get(o.id);
      if (w?.kind !== "window" || !w.host) continue;
      // As drawn: 1.89 and 1.90 read `_contact`, the faces an imperial length would meet unrounded, here.
      sideOf ??= read(els.map((r) => (r.kind === "room" ? { ...r, _contact: undefined } : r)));
      const side = sideOf(w);
      if (side !== meshSide(o, um(w.host.thickness))) o.floorSide = side ?? "neither";
    }
  }
  return result;
}

/** Keep the core objects and ids. Carries name the object, windows name its id. */
function standingRoofs({ level, ir }: Storey, ledger: Assumption[]): RRoof[] {
  return ir.elements.filter((e): e is RRoof => {
    if (e.kind !== "roof") return false;
    if (!("status" in e) || e.status !== "demolish") return true;
    ledger.push({
      kind: "roof",
      id: e.id,
      field: `status(L${level})`,
      value: "Roof marked for demolition. The roof and its skylights are omitted.",
      provenance: "authored",
      rule: "roof-demolish-omitted",
    });
    return false;
  });
}

/** Include the receiving floor. A plane lost to rounding is still a declared plane in the core. */
function hasOutline(roofs: readonly RRoof[][], { from, onto }: CarriedRoofFact): boolean {
  return roofs.slice(from + 1, onto + 1).some((rs) => rs.some((r) => !r.surfaces));
}

/** Resolved storeys (lowest first) → a Scene3D v1. */
export function buildScene3D(storeys: readonly Storey[], opts: BuildOptions): Scene3D {
  return assembleScene(storeys, opts);
}

/** Drawing facts read during assembly only. None enters the serialized scene. */
export interface SheetFacts {
  written: Set<object>;
  heads: Set<string>;
  outlines?: (readonly EdgeLoop[])[];
}

/** Collect adapter warnings during assembly so they use the same roof cuts as the walls. */
export function assembleScene(
  storeys: readonly Storey[],
  opts: BuildOptions & { readHeadroom?: () => BuildOptions["headroom"]; sheet?: SheetFacts },
  joints?: Array<MixedHeightJoint & { level: number }>,
): Scene3D {
  const first = storeys[0];
  if (!first) throw new Error("buildScene3D needs at least one storey");
  const tol = opts.curveTolMm ?? DEFAULT_CURVE_TOL_MM;
  const ledger: Assumption[] = [
    { kind: "door", field: "pose", value: "closed", provenance: "default", rule: "door-pose-closed" },
    {
      kind: "curve",
      field: "tolerance_mm",
      value: tol,
      provenance: opts.curveTolMm === undefined ? "default" : "user-param",
      rule: "curve-tol",
    },
  ];
  const standing = storeys.map((s) => standingRoofs(s, ledger));
  const allowance = opts.dormered && new DormerAllowance(opts.dormered);
  const written = (first.ir.site ?? first.ir.siteWithoutStreet)?.terrain !== undefined;
  /** Each storey's outline of some of its walls, for `house`. */
  const outlines: Beside["outlineOf"][] = [];
  const levels = storeys.map((s, i) =>
    levelOf(
      s,
      standing[i]!,
      ledger,
      tol,
      opts.mirrored?.[i] ?? null,
      opts.mirroredDoors?.[i] ?? null,
      opts.revealed?.[i],
      opts.slabs?.[i],
      opts.heightAuthored,
      opts.valleys?.[i],
      opts.roofWalls?.[i],
      opts.roofWallLists?.[i],
      allowance?.surfaces,
      opts.steps?.[i],
      opts.seated?.[i],
      opts.bent?.[i],
      opts.drained?.[i],
      i + 1 < storeys.length,
      standing.some((roofs) => roofs.length > 0),
      outlines,
      written ? 0 : undefined,
      opts.sheet,
    ),
  );
  // How far each stair climbs is the core's reading (card RM9.576), by the first stair of an id on a storey. Written
  // where it passes a storey: one that arrives on the next is what a stair without the fact is taken for, so a
  // building whose stairs stop on every storey they pass is the Scene3D it was.
  levels.forEach((lv, i) => {
    const next = storeys[i + 1]?.level;
    for (const [id, c] of opts.climbs?.[i] ?? []) {
      const stair = c.to === next ? undefined : lv.stairs.find((t) => t.id === id);
      if (stair?.dir === "up") stair.climb = { to: c.to, rise: um(c.rise) };
    }
  });
  // The roof allowances must see the additional wall pieces and upper slots too.
  const carriedOnto = (at: number): Polygon[] =>
    (opts.carried ?? [])
      .filter((c) => c.onto === at)
      .flatMap((c) => levels[c.from]?.roofs[standing[c.from]?.indexOf(c.roof) ?? -1]?.planes ?? [])
      .map((p) => ({ outer: p.ring }));
  openLandingDoors(levels, storeys, ledger, carriedOnto);
  let headroom = opts.headroom;
  const carriedOf = new Map<CarriedRoof, CarriedRoofFact>();
  // The core settles rooms before it rounds heights for print. Use that verdict, never
  // infer containment from the rounded Scene3D outlines or from the surviving planes.
  for (const c of opts.carried ?? []) {
    const [from, onto] = [storeys[c.from], levels[c.onto]];
    const roof = standing[c.from]?.indexOf(c.roof) ?? -1;
    if (!from || !onto || roof < 0 || !levels[c.from]?.roofs[roof]?.planes) continue;
    const box = c.box.map(um) as [number, number, number, number];
    const outlinedRooms: string[] = [];
    if (hasOutline(standing, c)) {
      // Ask only once and only if a standing outline can mask a carry.
      headroom ??= opts.readHeadroom?.() ?? [];
      // Without room facts (including a bare buildScene3D call), retain the old fallback.
      const rooms = headroom[c.onto]?.rooms;
      if (!rooms) continue;
      const [x, y, u, v] = box;
      const plan: Polygon = {
        outer: [
          [x, y],
          [u, y],
          [u, v],
          [x, v],
        ],
      };
      const facts = new Map(rooms.map((r) => [r.id, r]));
      let read = false;
      for (const f of onto.floors) {
        if (overlapArea(f.polygon, plan) <= FLOOR_OVERLAP_MIN_UM2) continue;
        const fact = facts.get(f.id);
        if (fact?.omitted === "roof-outline") outlinedRooms.push(f.id);
        else if (fact?.bands && fact.omitted === undefined) read = true;
        else {
          // Only a measured room or an explicit outline settles this question.
          // Any other omission (or missing fact) vetoes this carry, in either room order.
          read = false;
          break;
        }
      }
      if (!read) continue;
    }
    const record: CarriedRoof = {
      level: from.level,
      roof,
      drop: um(c.drop),
      ...(outlinedRooms.length ? { outlinedRooms } : {}),
      box,
    };
    if (onto.carried) onto.carried.push(record);
    else onto.carried = [record];
    carriedOf.set(record, c);
  }
  const told =
    !opts.writtenRoofs ||
    carryPolygons(
      levels,
      standing,
      opts.writtenRoofs,
      (record, roof, from, onto) => {
        const { drop, box } = record;
        carriedOf.set(record, { roof, from, onto, drop, box });
      },
      ledger,
    );
  if (!told)
    ledger.push({
      kind: "roof",
      field: "carried",
      value: "no `roof polygon` acts on a storey above: comparing them with the rooms takes more than the allowance",
      provenance: "derived",
      rule: "roof-polygon-carry-allowance",
    });
  // A roof's dormers are built all together or not at all, whichever storeys read them.
  const withDormers = new Set<RRoof>();
  const storeyValleys = [...(opts.valleys ?? [])];
  standing.forEach((roofs, i) => {
    const lv = levels[i] as Level;
    roofs.forEach((r, k) => {
      const roof = lv.roofs[k] as Roof;
      if (!r.dormers || !roof.planes) return;
      const over = levels.filter((l) => l.carried?.some((c) => c.level === lv.level && c.roof === k));
      const top = lv.elevation + maxOf(roof.planes.flatMap((p) => p.z));
      const past = levels.filter((l) => l.elevation > lv.elevation && l.elevation < top && !over.includes(l));
      const reason = allowance ? allowance.refusal(r, roof, lv, over, past) : NO_PLANES;
      if (reason === undefined) {
        withDormers.add(r);
        pushAll(ledger, allowance!.rows(r));
        return;
      }
      ledger.push(dormersOmitted(r, reason));
      const { valleys, apart } = withoutDormers(r, storeyValleys[i]);
      storeyValleys[i] = valleys;
      roof.planes = roofOf(r, roof.source, [], undefined, roof.walls ?? roof.wall, valleys).planes;
      // The roofs joined to one with a dormer under a wing are apart again, and no row says they have a valley.
      for (const o of apart) {
        const beside = lv.roofs[roofs.indexOf(o)];
        if (!beside || o === r) continue;
        // One whose turn is still to come keeps its dormers until it is asked about.
        const dormered = withDormers.has(o) || roofs.indexOf(o) > k ? opts.dormered : undefined;
        beside.planes = roofOf(o, beside.source, [], undefined, beside.walls ?? beside.wall, valleys, dormered).planes;
        for (let n = ledger.length - 1; n >= 0; n--)
          if (ledger[n]?.rule === "roof-valley-from-planes" && ledger[n]?.id === o.id) ledger.splice(n, 1);
      }
    });
  });
  // Where a wing takes the main roof's place, the storey above stands under the wing. When the core does not carry
  // the wing up there too, nothing else would stop its walls: the main roof is read there as if that wing were not.
  for (const [record, c] of carriedOf) {
    const beside = [...carriedOf.values()].filter((o) => o.from === c.from && o.onto === c.onto).map((o) => o.roof);
    const wings = (storeyValleys[c.from]?.meetings ?? []).filter((m) => m.main === c.roof).map((m) => m.wing);
    const found = storeyValleys[c.from];
    if (found && wings.some((w) => !beside.includes(w)))
      record.planes = planesUnder(c.roof, found, beside, withDormers.has(c.roof) ? opts.dormered : undefined);
  }
  shareWalls(levels, standing, opts.writtenRoofs, ledger);
  const jointCuts = new SlabCuts(tol);
  levels.forEach((lv, i) => {
    const walls = (storeys[i] as Storey).ir.walls;
    const measure = roofJoints(lv, levels, walls, tol, ledger, jointCuts);
    fitLandingDoors(lv, levels[i - 1], levels);
    if (joints)
      for (const joint of measureJoints(wallOwnership(walls), measure)) joints.push({ ...joint, level: lv.level });
  });
  const groundZ = groundZOf(first.ir, levels, opts.datumLevel, ledger);
  const groundLevels = groundLevelsOf(first.ir, levels, opts.datumLevel, groundZ);
  const apart = new SlabCuts(tol);
  const offFloor = (lv: Level): boolean => !!groundLevels?.includes(lv.level) && groundZ !== lv.elevation;
  levels.forEach((lv, i) => {
    if (!written && !offFloor(lv)) return;
    const free = freeWalls(lv, apart);
    // A storey's walls are in the plan's order, one for one.
    if (free.size === 0) return;
    const kept = (storeys[i] as Storey).ir.walls.filter((_, k) => !free.has(lv.walls[k] as Wall));
    // Cut where the walls themselves are, so the slab stays flush with a round wall that a garden wall ends in.
    lv.house = (outlines[i] as Beside["outlineOf"])(kept).map(ring);
  });
  const heights = { zero: zeroOf(levels, opts.datumLevel), ground: groundZ, written: groundLevels !== undefined };
  const terrain = terrainOf(first.ir.site ?? first.ir.siteWithoutStreet, levels, opts.datumLevel, heights, ledger);
  // The terrain decides which storeys it is at, or is too large. The slab of any other goes by its whole footprint.
  for (const lv of levels) if (!offFloor(lv) && !terrain?.levels.includes(lv.level)) delete lv.house;
  return {
    version: 1,
    kind: "scene3d",
    meta: {
      name: first.ir.name,
      units: "mm",
      tool: { archlang3d: ARCHLANG_3D_VERSION, archlang: opts.coreVersion },
      north: typeof first.ir.north === "object" ? first.ir.north.deg : first.ir.north,
      ...(first.ir.siteBoundary ? { siteBoundary: ring(first.ir.siteBoundary) } : {}),
      groundZ,
      ...(groundLevels ? { groundLevels } : {}),
      ...(terrain ? { terrain } : {}),
      params: { curveTolMm: tol },
      assumptions: ledger,
    },
    levels,
  };
}
