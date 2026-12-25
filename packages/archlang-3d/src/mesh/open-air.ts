/**
 * What of the top storey's outline the assumed flat roof leaves open to the sky, where no roof is over that storey or
 * its own pitched roofs cover less than half of it (cards RM9.547 and RM9.574), and, with no roof over it, what of its
 * `void`s ends on such a face of a storey below ({@link voidsToSky}, card RM9.578). That outline (`Level.footprint`) is the outer ring of all the walls, filled, so a walled garden or a
 * courtyard lies inside it, and a wing wall is a strip of it. Open are
 *
 * - each area between the walls with no `room`, where an `outdoor` surface says so: one that lies mostly in such
 *   areas and all but a tenth within the outline, and covers at least half of this one or, where a room is drawn, has
 *   at least half of itself in it. Every kind but `balcony` is the site (`lot-line.ts` in the core); a balcony is a
 *   part of the building and says nothing, nor does a surface under half of a room or more, or under half of the
 *   outline where no room is drawn: that is the plot's ground;
 * - each such area that a low wall round no room closes off, or that low walls mostly do ({@link areasBeside});
 * - what of a wall runs along no roofed area, where the wall is low, or along an open area. Any other wall that stands
 *   out keeps the strip of roof it had.
 *
 * Any other area without a room (a landing, a light well) keeps the roof, and is told (`unmarked`). "Low" is lower than
 * the walls along the rooms carry the roof, never than the storey alone: a house may be written lower than its storey as
 * a whole. A `garden` wall counts as low at any height; with no room drawn at all no other wall does.
 */
import { pushAll } from "../many.js";
import type { Level, Polygon, Pt, Um, Wall } from "../scene3d/types.js";
import { areasBeside, type Contact, contact, type Edged, edged } from "../scene3d/undrawn.js";
import { assumedHeight, type ChimneyKind } from "./flat-roof.js";
import { where } from "./extrude.js";
import { BoxIndex } from "./plan-index.js";
import { OVERLAP_MIN_UM2, ROOF_COVERS, thinStrip } from "./roof.js";
import { boxOf, planArea, type Rect, rectPolygon } from "./slab.js";
import type { SlabCuts } from "./slab-cuts.js";

/** How far (µm) a face may lie off the line it runs along. */
const CLEAR_UM = 1000;

/** Floor between walls no larger than this (µm², 0.01 m²) is no yard and no room. */
const AREA_MIN_UM2 = 1e10;

/** An area with no `room` is told from this size (µm², 1 m²) and this mean width (µm) on: no shaft and no wall's gap. */
const TOLD_MIN_UM2 = 1e12;
const TOLD_WIDTH_UM = 400_000;

/** A surface with more than this share of it outside the walls' outline is not a yard's own. */
const MARK_OUTSIDE = 0.1;

/** Less of a wall than this (µm²) under a roof is the rounding of a joint, not a corner. */
const CORNER_MIN_UM2 = 2.5e9;

export interface OpenAir {
  /** The storey's outline without what is open to the sky; absent when nothing is. */
  roofed?: Polygon[];
  /** The walls in the open that no roofed area runs along: they carry no roof, though one may own a corner of the house. */
  out: ReadonlySet<Wall>;
  /** The walls that stand in the open along a part of their length. */
  part: ReadonlySet<Wall>;
  /** The plan area (µm²) between walls left open. */
  area: number;
  /** The areas as large as a small room that no `room` or `outdoor` names, and that the roof covers. */
  unmarked: Polygon[];
}

/** A stretch of wall with a roofed area along it, over the wall's whole thickness; `past`: run on at either end. */
interface Band {
  plan: Polygon;
  past: Polygon;
  along: readonly [number, number];
  span: Um;
  box: Rect;
  sides: Edged;
}

/** Twice the signed area. */
const turnOf = (ring: readonly Pt[]): number =>
  ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length] as Pt;
    return s + a[0] * b[1] - b[0] * a[1];
  }, 0);

/** A ring of a wall's plan, and the side of its edges, 1 (left) or -1, the wall is on. */
interface Face {
  read: Edged;
  side: 1 | -1;
  /** Every edge of the piece of wall it is a ring of. */
  all: Edged["edges"];
}
function facesOf(p: Polygon): Face[] {
  const all = edged(p).edges;
  return [p.outer, ...(p.holes ?? [])].map((ring, h) => ({
    read: edged({ outer: ring }),
    side: turnOf(ring) > 0 === (h === 0) ? 1 : -1,
    all,
  }));
}

/**
 * Whether `run` is along a long side of the wall: straight through it, about as far as the wall is thick, is the other
 * side, which runs the same way. Through the end of a garden wall that meets the house it is not.
 */
function isLongSide({ dx, dy, origin, from, span }: Contact, { side, all }: Face, thickness: Um): boolean {
  return [0.5, 0.25, 0.75].some((k) => {
    const [ox, oy] = [origin[0] + (from + k * span) * dx, origin[1] + (from + k * span) * dy];
    let deep = Number.POSITIVE_INFINITY;
    let same = false;
    for (const [a, b] of all) {
      const [u, v] = [(a[0] - ox) * dx + (a[1] - oy) * dy, (b[0] - ox) * dx + (b[1] - oy) * dy];
      if (u > 0 === v > 0) continue;
      const [c, d] = [side * ((a[1] - oy) * dx - (a[0] - ox) * dy), side * ((b[1] - oy) * dx - (b[0] - ox) * dy)];
      const at = c + ((d - c) * u) / (u - v);
      if (!(at > CLEAR_UM && at < deep)) continue;
      deep = at;
      same = Math.abs(u - v) > 0.9 * Math.hypot(u - v, c - d);
    }
    return same && deep <= 1.5 * thickness;
  });
}

/** The band of a wall behind `run`, a stretch of one of its faces. */
function bandOf({ dx, dy, origin, from, span }: Contact, side: 1 | -1, thickness: Um, widest: Um): Band {
  const at = (t: number, d: number): Pt => [
    Math.round(origin[0] + t * dx - side * d * dy),
    Math.round(origin[1] + t * dy + side * d * dx),
  ];
  const strip = (past: number): Pt[] => {
    const ring = [
      at(from - past, 0),
      at(from + span + past, 0),
      at(from + span + past, thickness),
      at(from - past, thickness),
    ];
    return side > 0 ? ring : ring.reverse();
  };
  const [ring, long] = [strip(0), strip(widest)];
  const read = edged({ outer: ring });
  // Its ends are no face that another wall could lie against.
  return {
    along: [dx, dy],
    span,
    box: boxOf(ring),
    plan: { outer: ring },
    past: { outer: long },
    sides: { ...read, edges: read.edges.filter((_, i) => i % 2 === 0) },
  };
}

/** The runs along each edge of a face, those no further apart than a wall is thick as one: between them is a wall. */
function joined(runs: readonly Contact[], gap: Um): Contact[] {
  const out: Contact[] = [];
  const edges = new Map<Pt, Contact[]>();
  for (const run of runs) {
    const own = edges.get(run.origin) ?? [];
    own.push(run);
    edges.set(run.origin, own);
  }
  for (const own of edges.values()) {
    let last: Contact | undefined;
    for (const run of own.sort((a, b) => a.from - b.from)) {
      if (last && run.from <= last.from + last.span + gap + CLEAR_UM)
        last.span = Math.max(last.span, run.from + run.span - last.from);
      else {
        last = { ...run };
        out.push(last);
      }
    }
  }
  return out;
}

const sameBox = (a: Rect, b: Rect): boolean => a.every((v, i) => Math.abs(v - (b[i] as number)) <= 5);

/** Whether an area is as wide on average as {@link TOLD_WIDTH_UM}. */
function wide(p: Polygon): boolean {
  const round = edged(p).edges.reduce((n, [a, b]) => n + Math.hypot(b[0] - a[0], b[1] - a[1]), 0);
  return 2 * planArea([p]) >= TOLD_WIDTH_UM * round;
}

/** The areas an `outdoor` surface marks as open: see the file's own words. `undefined` past the allowance. */
function markedOpen(
  lv: Level,
  footprint: readonly Polygon[],
  areas: readonly Polygon[],
  cuts: SlabCuts,
): Set<Polygon> | undefined {
  const open = new Set<Polygon>();
  const outline = planArea(footprint);
  const named = lv.floors.length > 0;
  for (const { polygon, surface } of lv.outdoor) {
    if (surface === "balcony") continue;
    const own = planArea([polygon]);
    let within = 0;
    for (const f of footprint) {
      const on = cuts.shared(f, polygon);
      if (on === undefined) return;
      within += on;
    }
    // A driveway up to a garage or the paving round a shed runs on past the walls; a yard's own surface does not.
    if (within < own * (1 - MARK_OUTSIDE)) continue;
    // The plot's ground goes under the building: under a room, or under the outline where no room is drawn.
    let ground = !named && within >= ROOF_COVERS * outline;
    for (const f of lv.floors) {
      const under = cuts.shared(f.polygon, polygon);
      if (under === undefined) return;
      ground ||= under >= ROOF_COVERS * planArea([f.polygon]);
    }
    if (ground) continue;
    // One that lies mostly elsewhere, over rooms, is no sign either.
    let inside = 0;
    const met: Array<{ p: Polygon; on: number }> = [];
    for (const p of areas) {
      const on = cuts.shared(p, polygon);
      if (on === undefined) return;
      inside += on;
      if (on > OVERLAP_MIN_UM2) met.push({ p, on });
    }
    if (inside < ROOF_COVERS * own) continue;
    // With no room drawn, an area may be the house itself: a patio in a part of it does not open it.
    for (const { p, on } of met) {
      const area = planArea([p]);
      if (on >= ROOF_COVERS * (named ? Math.min(own, area) : area)) open.add(p);
    }
  }
  return open;
}

/**
 * Whether a higher exterior wall fills the gap between a face of `w` and what `run` is along: a planter against the
 * house has the room across the house's wall. A lining does not hide the wall behind it. `undefined` past the allowance.
 */
function hidden(
  { dx, dy, origin, from, span, offset }: Contact,
  side: 1 | -1,
  w: Wall,
  walls: readonly Wall[],
  cuts: SlabCuts,
): boolean | undefined {
  if (side * offset >= -CLEAR_UM) return false;
  if (!cuts.charge(walls.length)) return;
  const points = [0.25, 0.5, 0.75].map((k): Pt => {
    const [t, d] = [from + k * span, offset / 2];
    return [origin[0] + t * dx - d * dy, origin[1] + t * dy + d * dx];
  });
  const seen = new Set(points);
  for (const o of walls) {
    if (o === w || o.category !== "exterior" || o.height <= w.height) continue;
    for (const { outer, holes = [] } of o.footprint) {
      if (!cuts.charge(3 * holes.reduce((n, h) => n + h.length, outer.length))) return;
      for (const p of points) if (where(p, outer) !== false && !holes.some((h) => where(p, h) === true)) seen.delete(p);
    }
  }
  return !seen.size;
}

/**
 * The bands of `walls` along `areas`, and along each other: a lining's outer face carries the wall behind it. A `low` wall
 * against an exterior one is no such wall. `undefined` past the allowance.
 */
function bandsOf(
  walls: readonly Wall[],
  areas: readonly Edged[],
  low: (w: Wall) => boolean,
  cuts: SlabCuts,
): { of: Map<Wall, Band[]>; corners: Polygon[] } | undefined {
  const of = new Map<Wall, Band[]>();
  const widest = walls.reduce((m, w) => Math.max(m, w.thickness), 0);
  const faces = walls.map((w) => ({ w, faces: w.footprint.flatMap((p) => facesOf(p)) }));
  if (!cuts.charge(faces.reduce((n, f) => n + f.faces.reduce((m, { read }) => m + read.edges.length, 1), 0))) return;
  const along = (
    from: readonly Edged[],
    waiting: typeof faces,
    past: Um,
    forLow: readonly Edged[] = from,
  ): Array<{ w: Wall; band: Band }> | undefined => {
    const found: Array<{ w: Wall; band: Band }> = [];
    for (const { w, faces } of waiting) {
      const own: Band[] = [];
      for (const face of faces) {
        const runs: Contact[] = [];
        if (
          contact(face.read, low(w) ? forLow : from, cuts, w.thickness / 2 + CLEAR_UM, (run) => runs.push(run)) ===
          undefined
        )
          return;
        if (!cuts.charge(runs.length * (4 + Math.ceil(Math.log2(1 + runs.length))))) return;
        for (const run of joined(runs, widest)) {
          if (!cuts.charge(3 * face.all.length + own.length)) return;
          if (!isLongSide(run, face, w.thickness)) continue;
          const hid = hidden(run, face.side, w, walls, cuts);
          if (hid === undefined) return;
          if (hid) continue;
          const band = bandOf(run, face.side, w.thickness, past);
          // The wall's other face gives the same band again.
          if (!own.some((b) => sameBox(b.box, band.box))) own.push(band);
        }
      }
      if (own.length) of.set(w, own);
      for (const band of own) found.push({ w, band });
    }
    return found;
  };
  // Each wall further out ends that much further past the area's own corner.
  let past = widest;
  for (let found = along(areas, faces, past); ; ) {
    if (!found) return;
    if (!found.length) break;
    past += widest;
    found = along(
      found.map((f) => f.band.sides),
      faces.filter(({ w }) => !of.has(w)),
      past,
      found.flatMap((f) => (f.w.category === "exterior" ? [] : [f.band.sides])),
    );
  }
  // The corner two bands share is in neither: it is where they cross, each run on past its ends.
  const all = [...of.values()].flat();
  const index = new BoxIndex<{ band: Band; box: Rect; i: number }>((n) => cuts.charge(n));
  if (!cuts.charge(all.length)) return;
  for (const [i, band] of all.entries()) index.add({ band, box: boxOf(band.past.outer), i });
  const corners: Polygon[] = [];
  for (const [i, a] of all.entries()) {
    const near = index.near(boxOf(a.past.outer));
    if (!near) return;
    const others = near.flatMap(({ i: j, band: b }) => {
      const turn = a.along[0] * b.along[1] - a.along[1] * b.along[0];
      // Two in one line, a wall's two faces say, have no corner.
      return j > i && Math.abs(turn) > 1e-3 ? [b.past] : [];
    });
    if (!others.length) continue;
    const met = cuts.cut(a.past, others, "roof");
    if (!met) return;
    pushAll(corners, met.under);
  }
  return { of, corners };
}

/** The rings that lie in no other: a courtyard's own ring of walls stands inside the house's. */
export function outerRings(rings: readonly Pt[][], cuts: SlabCuts): Pt[][] | undefined {
  const read = rings.map((ring) => ({
    ring,
    plan: { outer: ring },
    box: boxOf(ring),
    area: planArea([{ outer: ring }]),
  }));
  const out: Pt[][] = [];
  if (!cuts.charge(rings.length ** 2)) return;
  for (const a of read) {
    let within = false;
    for (const b of read) {
      if (
        within ||
        b.area <= a.area ||
        a.box.some((v, i) => (i < 2 ? v < (b.box[i] as number) : v > (b.box[i] as number)))
      )
        continue;
      const shared = cuts.shared(a.plan, b.plan);
      if (shared === undefined) return;
      within = shared > a.area / 2;
    }
    if (!within) out.push(a.ring);
  }
  return out;
}

/** What of `lv` the assumed roof leaves open. `undefined` past the allowance of `cuts`, or where a cut does not resolve. */
export function openAir(lv: Level, chimney: (w: Wall) => ChimneyKind | undefined, cuts: SlabCuts): OpenAir | undefined {
  const footprint = outerRings(lv.footprint, cuts);
  if (!footprint) return;
  const garden = (w: Wall): boolean => w.category === "garden";
  /** Whether a wall runs along something for more than its own end, which may be cut askew. */
  const runs = (w: Wall, span: Um): boolean => span > 1.5 * w.thickness + CLEAR_UM;
  const rooms = lv.floors.map((f) => edged(f.polygon));
  const beside = new Set<Wall>();
  for (const w of lv.walls) {
    if (garden(w)) continue;
    let run = 0;
    for (const p of w.footprint) {
      let on = 0;
      for (const { read, side } of facesOf(p)) {
        const met: Contact[] = [];
        if (contact(read, rooms, cuts, w.thickness / 2 + CLEAR_UM, (c) => met.push(c)) === undefined) return;
        for (const c of met) {
          const hid = hidden(c, side, w, lv.walls, cuts);
          if (hid === undefined) return;
          if (!hid) on += c.span;
        }
      }
      run = Math.max(run, on);
    }
    if (runs(w, run)) beside.add(w);
  }
  // The outer walls along the rooms say how high the house is: a partition may be written higher or left at the storey's.
  const outer = [...beside].filter((w) => w.category === "exterior");
  const [walls] = [outer, [...beside], lv.walls].filter((all) => all.length);
  const refused = cuts.refused;
  const high = assumedHeight({ ...lv, walls: walls ?? [] }, "", chimney).z;
  if (cuts.refused > refused) return;
  // With no room drawn at all, nothing tells the walls of the house from the others.
  const low = (w: Wall): boolean =>
    garden(w) || (rooms.length > 0 && w.heightAuthored === true && w.height < high && !beside.has(w));

  // The floor between the walls, whatever lies on it, and which of it keeps a roof whatever the surfaces say.
  const closed = areasBeside({ ...lv, footprint, outdoor: [] }, cuts, low);
  if (!closed) return;
  // Two sets of chords along one arc leave slivers between them.
  const areas = closed.areas.filter((p) => planArea([p]) >= AREA_MIN_UM2);
  const { held } = closed;
  const marked = markedOpen(
    lv,
    footprint.map((outer) => ({ outer })),
    areas,
    cuts,
  );
  if (!marked) return;
  const yards: Polygon[] = [];
  const kept: Polygon[] = [];
  // The low walls on the outline that go round no room.
  const outline = footprint.map((outer) => edged({ outer }));
  const fences: Edged[] = [];
  let thickest = 0;
  for (const w of lv.walls) {
    thickest = Math.max(thickest, w.thickness);
    for (const p of low(w) ? w.footprint : []) {
      const read = edged(p);
      const rim = contact(read, outline, cuts);
      if (rim === undefined) return;
      if (runs(w, rim)) fences.push(read);
    }
  }
  for (const p of areas) {
    // Too narrow for a yard: the gap between an outer wall and its lining or the rooms.
    if (!marked.has(p) && !wide(p)) {
      kept.push(p);
      continue;
    }
    const by = marked.has(p) || !held.has(p) ? Number.POSITIVE_INFINITY : contact(edged(p), fences, cuts);
    if (by === undefined) return;
    (by > 1.5 * thickest + CLEAR_UM ? yards : kept).push(p);
  }
  // A storey that names nothing at all, neither rooms nor ground, is a plan of walls: there is no hole to tell of.
  const named = lv.floors.length + lv.outdoor.length > 0;
  const unmarked = (named ? kept : []).filter((p) => planArea([p]) >= TOLD_MIN_UM2 && wide(p));
  const reach = yards.map(edged);
  const roofed = [...lv.floors.map((f) => f.polygon), ...kept];

  const outside: Wall[] = [];
  for (const w of lv.walls) {
    let on = low(w);
    for (const p of on ? [] : w.footprint) {
      const run = contact(edged(p), reach, cuts);
      if (run === undefined) return;
      on ||= runs(w, run);
    }
    if (on) outside.push(w);
  }
  const nothing: OpenAir = { out: new Set(), part: new Set(), area: 0, unmarked };
  if (!yards.length && !outside.length) return nothing;

  const bands = bandsOf(lv.walls, roofed.map(edged), low, cuts);
  if (!bands) return;
  const under = [...roofed, ...[...bands.of.values()].flat().map((b) => b.plan), ...bands.corners];
  const open = [...yards];
  const out = new Set<Wall>();
  const part = new Set<Wall>();
  for (const w of outside) {
    const beside = bands.of.has(w);
    const before = open.length;
    for (const p of w.footprint) {
      const split = cuts.cut(p, under, "roof");
      if (!split) return;
      // A wall that only meets the house may still own the corner the two share.
      if (!beside && planArea(split.under) < CORNER_MIN_UM2) {
        open.push(p);
        continue;
      }
      // Beside a stretch that is roofed, less than the wall is thick is a joint's offcut and no wall in the open.
      pushAll(
        open,
        split.clear.filter((q) => planArea([q]) > (beside ? w.thickness ** 2 : OVERLAP_MIN_UM2)),
      );
    }
    // One that only meets the house may own the corner of it, which is roofed, but has no say in how high.
    const carries = bands.of.get(w)?.some((b) => runs(w, b.span)) ?? false;
    if (open.length > before) (carries ? part : out).add(w);
  }
  if (!open.length) return nothing;
  const left: Polygon[] = [];
  for (const outer of footprint) {
    const split = cuts.cut({ outer }, open, "roof");
    if (!split) return;
    const parts = split.clear.filter((p) => planArea([p]) > OVERLAP_MIN_UM2 && !thinStrip(p));
    pushAll(left, split.under.length ? parts : [{ outer }]);
  }
  return { roofed: left, out, part, area: planArea(yards), unmarked };
}

/** What of the top storey's `void`s the assumed roof is open over, and the voids it is of, each once, in the plan's order. */
export interface VoidsOpen {
  open: Polygon[];
  voids: string[];
  /** The top storey's roof without them; absent when it is whole over all of them. */
  roofed?: Polygon[];
  /** The plan area (µm²) of the roof they take. */
  area: number;
  /** The voids with a part that ends on nothing the plan draws, and that part's area (µm²): the roof stays over it. */
  untold?: { voids: string[]; area: number };
}

/** A part of a void on its way down; `beside`: it has passed beside a storey, through no floor of it. */
interface Falling {
  id: string;
  p: Polygon;
  beside?: boolean;
}

/** `pieces` as `region` divides them. `undefined` where a cut does not resolve or cannot be paid. */
function divided(
  pieces: readonly Falling[],
  region: readonly Polygon[],
  cuts: SlabCuts,
): { under: Falling[]; clear: Falling[] } | undefined {
  if (!region.length) return { under: [], clear: [...pieces] };
  const [under, clear]: [Falling[], Falling[]] = [[], []];
  if (!cuts.charge(pieces.length)) return;
  for (const piece of pieces) {
    const split = cuts.cut(piece.p, region, "roof");
    if (!split) return;
    for (const p of split.under) under.push({ ...piece, p });
    for (const p of split.clear) clear.push({ ...piece, p });
  }
  return { under, clear };
}

/**
 * `pieces` as one region less `less`, without what is under 0.01 m² or narrower than {@link TOLD_WIDTH_UM} at its
 * widest across, and the ids of the pieces that are of it. The cells a polygon's void is written in are joined before
 * anything is measured.
 */
function joinedWide(
  pieces: readonly Falling[],
  less: readonly Polygon[],
  cuts: SlabCuts,
): { region: Polygon[]; ids: string[] } | undefined {
  if (!pieces.length) return { region: [], ids: [] };
  if (!cuts.charge(pieces.length)) return;
  let box: Rect | undefined;
  for (const { p } of pieces) {
    const b = boxOf(p.outer);
    box = box ? [Math.min(box[0], b[0]), Math.min(box[1], b[1]), Math.max(box[2], b[2]), Math.max(box[3], b[3])] : b;
  }
  const [x0, y0, x1, y1] = box as Rect;
  const all = cuts.cut(
    rectPolygon([x0 - CLEAR_UM, y0 - CLEAR_UM, x1 + CLEAR_UM, y1 + CLEAR_UM]),
    pieces.map(({ p }) => p),
    "roof",
  );
  if (!all) return;
  const region: Polygon[] = [];
  for (const p of all.under) {
    const split = less.length ? cuts.cut(p, less, "roof") : { clear: [p] };
    if (!split) return;
    pushAll(
      region,
      split.clear.filter((q) => planArea([q]) >= AREA_MIN_UM2 && !thinStrip(q, TOLD_WIDTH_UM)),
    );
  }
  const ids = new Set<string>();
  for (const { id, p } of region.length ? pieces : []) {
    if (ids.has(id)) continue;
    for (const q of region) {
      const on = cuts.shared(p, q);
      if (on === undefined) return;
      if (on > OVERLAP_MIN_UM2) {
        ids.add(id);
        break;
      }
    }
  }
  return { region, ids: [...ids] };
}

/**
 * What of the top storey's `void`s ends on a face that is open to the sky for certain (card RM9.578). Each void is
 * followed down storey by storey; on each storey, in this order, a part of it
 *
 * - over a stair that climbs from that storey ends indoors: a stair well, whatever stands round the stair;
 * - over a `void` of that storey goes on down through it (not on the lowest storey, where a void is a hole in the floor);
 * - over a room, or over what that storey's roof would cover ({@link openAir}, the reading of the top storey), ends
 *   indoors: a room two storeys high;
 * - elsewhere within the walls' outline is over a yard that reading opens, or a wall out there: open;
 * - outside the outline, over an `outdoor` surface of that storey (a terrace, the ground), is open;
 * - outside it over nothing drawn goes on down beside the storey. What comes to a room that way, or to the end with
 *   nothing drawn under it, is not told to be open: the roof stays, and `untold` says so.
 *
 * The parts are joined before they are measured, and the top storey's walls that carry the roof keep their strip of it.
 * A part under 0.01 m², or narrower than {@link TOLD_WIDTH_UM} across, opens nothing and is not told of: the step
 * between two storeys' walls. `top`: {@link openAir} of the top storey.
 * `undefined` past the allowance of `cuts`, or where a cut does not resolve.
 */
export function voidsToSky(
  levels: readonly Level[],
  chimneyOf: (lv: Level) => (w: Wall) => ChimneyKind | undefined,
  cuts: SlabCuts,
  top?: Pick<OpenAir, "roofed" | "out">,
): VoidsOpen | undefined {
  type Box = { at: Pt; size: { w: Um; h: Um } };
  const rect = ({ at: [x, y], size: { w, h } }: Box): Polygon => rectPolygon([x, y, x + w, y + h]);
  const last = levels[levels.length - 1];
  let falling: Falling[] = (last?.voids ?? []).map((v) => ({ id: v.source.id, p: rect(v) }));
  const landed: Falling[] = [];
  const lost: Falling[] = [];
  for (let j = levels.length - 2; j >= 0 && falling.length; j--) {
    const lv = levels[j] as Level;
    if (!cuts.charge(lv.voids.length + lv.footprint.length + lv.floors.length + lv.outdoor.length + lv.stairs.length))
      return;
    const air = openAir(lv, chimneyOf(lv), cuts);
    if (!air) return;
    const outline = lv.footprint.map((outer): Polygon => ({ outer }));
    const climbing = lv.stairs.flatMap((s) =>
      s.dir !== "up" ? [] : s.flights ? [...s.flights, ...(s.landings ?? [])].map(rect) : [rect(s.box)],
    );
    const stair = divided(falling, climbing, cuts);
    const through = stair && divided(stair.clear, j > 0 ? lv.voids.map(rect) : [], cuts);
    const indoors =
      through && divided(through.clear, [...(air.roofed ?? outline), ...lv.floors.map((f) => f.polygon)], cuts);
    const yard = indoors && divided(indoors.clear, air.roofed ? outline : [], cuts);
    const surface =
      yard &&
      divided(
        yard.clear,
        lv.outdoor.map((o) => o.polygon),
        cuts,
      );
    if (!surface) return;
    pushAll(
      lost,
      indoors.under.filter((f) => f.beside),
    );
    pushAll(landed, yard.under);
    pushAll(landed, surface.under);
    falling = [...through.under, ...surface.clear.map((f) => ({ ...f, beside: true }))];
  }
  pushAll(lost, falling);
  if (!last) return { open: [], voids: [], area: 0 };
  // Where all the walls are lower than the storey, the tallest carry the roof (`assumedHeight`).
  const standing = last.walls.filter((w) => w.category !== "garden" && !top?.out.has(w));
  const high = Math.min(
    last.storeyHeight,
    standing.reduce((m, w) => Math.max(m, w.height), 0),
  );
  const carrying = landed.length ? standing.flatMap((w) => (w.height >= high ? w.footprint : [])) : [];
  if (!cuts.charge(last.walls.length + carrying.length)) return;
  const opened = joinedWide(landed, carrying, cuts);
  const kept = opened && joinedWide(lost, [], cuts);
  if (!kept) return;
  const found: VoidsOpen = {
    open: opened.region,
    voids: opened.ids,
    area: 0,
    ...(kept.region.length ? { untold: { voids: kept.ids, area: planArea(kept.region) } } : {}),
  };
  if (!found.open.length) return found;
  // A ring of walls round the court stands inside the house's: the roof is the outer one's.
  const whole = top?.roofed ?? outerRings(last.footprint, cuts)?.map((outer): Polygon => ({ outer }));
  if (!whole) return;
  const left: Polygon[] = [];
  let area = 0;
  for (const p of whole) {
    const split = cuts.cut(p, found.open, "roof");
    if (!split) return;
    area += planArea(split.under);
    pushAll(
      left,
      split.under.length ? split.clear.filter((q) => planArea([q]) > OVERLAP_MIN_UM2 && !thinStrip(q)) : [p],
    );
  }
  return area > 0 ? { ...found, roofed: left, area } : found;
}
