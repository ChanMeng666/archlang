/**
 * The headroom facts of a door that writes `lift` (card RM9.340): from the head of the opening to the lowest point of
 * what is above the open panel, over the whole area the panel takes, not only at the door. The area is the rectangle
 * the plan draws (`overheadPanel`, `src/elements/door-panels.ts`), or for `lift vertical` the line of the inner wall face.
 *
 * What is above, the first the plan states: a declared lining, the outer face of a pitched roof (`unlined`: an upper
 * limit), the storey's clear height, the height of the door's wall where it or the storey's is written. Roofs are read
 * as the clear heights read them: a wing's and a dormer's run in (`joinRoofs`), and on an upper storey the roof of
 * a storey below that is carried up over the area (`src/analyze/carried-roof.ts`). A flat roof is no ceiling of its
 * own, but where its written top (`eaves`) is below the wall's, behind a parapet, the wall's height is not what is
 * above, and its top is read instead. A room above bounds this storey's roofs and linings only where
 * its floor still covers some of the panel after its voids are cut (C5 of the sloped-ceilings design).
 * A height nobody wrote is never read: neither the eaves left out nor a floor above at a default height.
 *
 * Whose roof: past its own building's walls a roof is an eaves, and it is left out where another building's roof or
 * outline stands over the floor ({@link Site}). Over floor with no roof of its own it is what is above.
 *
 * Every face is a plane, so its lowest point over the area is a corner of the part it covers; nothing is sampled.
 * One step meter for the whole `describe()`, lowest storey first, charged before each read: past it a door says
 * `budget`. A plan with no such door reads nothing. Handed to the summary with the opt-in facts
 * (`src/describe/opt-in-facts.ts`), so the playground's `describe` does not carry the roof readers.
 */

import type { Point } from "../ast.js";
import { carrier, ceilingOver, layersDown, surfacesOver } from "../analyze/carried-roof.js";
import { area, edges } from "../analyze/charged-slabs.js";
import { charge } from "../analyze/ring-charge.js";
import { joinRoofs } from "../analyze/roof-valleys.js";
import { atMicron } from "../datum.js";
import { convexParts } from "../elements/roof-body.js";
import { standingRoof } from "../elements/standing-roof.js";
import { chargeSteps } from "../expr.js";
import {
  clipHalfPlane,
  clipToConvex,
  polygonBounds,
  polygonSignedArea2,
  rectRing,
  VERTEX_EPS,
} from "../geometry/polygon.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { roomRing } from "../geometry/room-ring.js";
import { ringArea2 } from "../geometry/slab-area.js";
import { headAboveStorey } from "../opening-floor.js";
import type { ResolvedPlan, RDoor, RRoof, RRoofSurface } from "../ir.js";
import { ceilingOf } from "../ir/side-table-reads.js";
import { analysisMeter } from "./analysis-meter.js";
import { panelFrame } from "./lift-depth.js";
import type { DoorSummary } from "./types.js";

/** The keys these facts add to `lift`. */
export type LiftHeadroom = Pick<
  NonNullable<DoorSummary["lift"]>,
  "headroom_mm" | "headroom_to" | "unlined" | "headroom_omitted"
>;

/** How deep the line of a `vertical` door's wall face is read, mm: enough to have an area, too little to show in a figure. */
const LINE_MM = 1e-3;

type Box = ReturnType<typeof polygonBounds>;

/** The floor one roof is the roof of: inside the wall ring it follows, or under all of a `roof polygon`. */
interface Ground {
  ring: readonly Point[];
  box: Box;
  /** A `roof polygon`: no part of it is past its own floor. */
  whole?: true;
  /** The same in convex pieces, cut once, when asked for. */
  pieces?: { ring: readonly Point[]; box: Box }[];
}

/** The building a roof stands on: the roofs that run into one another are of one. */
interface Site {
  /** The floor of each of its roofs. */
  own: Ground[];
  /** Every roof's floor on the storey, and whose it is. Past its own floor a roof is an eaves, and gives way to these. */
  all: readonly { site: Site; ground: Ground }[];
  /** One of its roofs has eaves nobody wrote: how far another runs over that one's floor is not known. */
  guess?: boolean;
  /** Where nothing of it is read past: a carried roof, to the outer faces of its walls. */
  within?: readonly Point[];
}

/** One face over a storey's floor: its ring, its box and its height at a point, mm above that floor. */
interface Face {
  ring: readonly Point[];
  box: Box;
  lined: boolean;
  /** Its height, or how far it reaches, comes from an eaves height nobody wrote. */
  unwritten: boolean;
  /** Its roof's own floor, and its building's. */
  ground: Ground;
  site: Site;
  z(p: Point): number;
}

/** A height over the area, and what it was measured to. */
interface Top {
  z: number;
  to: NonNullable<LiftHeadroom["headroom_to"]>;
  unlined?: true;
}

function faceOf(
  ring: readonly Point[],
  z: readonly number[],
  of: Pick<Face, "lined" | "unwritten" | "ground" | "site">,
): Face[] {
  charge(6 * ring.length);
  const plane = planeOf({ ring, z } as RRoofSurface);
  return plane ? [{ ...of, ring, box: polygonBounds(ring), z: (p) => zAt(plane, p) }] : [];
}

const groundOf = (ring: readonly Point[]): Ground => ({ ring, box: polygonBounds(ring) });

function piecesOf(ground: Ground): NonNullable<Ground["pieces"]> {
  const { ring } = ground;
  if (!ground.pieces) {
    charge(6 * ring.length);
    // The ears are cut from a ring that turns clockwise on the page.
    ground.pieces = convexParts(polygonSignedArea2(ring) > 0 ? ring : [...ring].reverse()).map(groundOf);
  }
  return ground.pieces;
}

/** The standing roofs written on a storey, each face as the roofs beside it and its dormers leave it. */
function ownFaces(ir: ResolvedPlan): { pitched: Face[]; flat: Face[] } {
  chargeSteps(ir.elements.length);
  const roofs = ir.elements.filter(standingRoof);
  const joined = roofs.some((r) => r.surfaces) ? joinRoofs(roofs, ir.walls) : undefined;
  charge(ir.walls.length + 2 * roofs.reduce((n, r) => n + r.ring.length, 0));
  const walls = new Map(ir.walls.map((w) => [w.id, w.points]));
  const grounds = new Map(
    roofs.map((r): [RRoof, Ground] => {
      if (r._wallRing) charge(2 * r._wallRing.points.length);
      const own = r._wallRing?.points ?? (r._follows === undefined ? undefined : walls.get(r._follows));
      return [r, own ? groundOf(own) : { ...groundOf(r.ring), whole: true }];
    }),
  );
  // The eaves left out are the storey's height: a figure only where that is written.
  const guessed = (r: RRoof): boolean => !ir._heightWritten && !!r.surfaces?.some((s) => s.source === "storey");
  const all: { site: Site; ground: Ground }[] = [];
  const sites = new Map<RRoof, Site>(roofs.map((r) => [r, { own: [grounds.get(r)!], all, guess: guessed(r) }]));
  // One roof run into another is over the other's floor there, so the two are one building's.
  const members = new Map<Site, RRoof[]>(roofs.map((r) => [sites.get(r)!, [r]]));
  for (const { main, wing } of joined?.meetings ?? []) {
    let [a, b] = [sites.get(main)!, sites.get(wing)!];
    if (a === b) continue;
    if (members.get(a)!.length < members.get(b)!.length) [a, b] = [b, a];
    const moved = members.get(b)!;
    charge(2 * moved.length);
    a.guess ||= b.guess;
    for (const r of moved) {
      sites.set(r, a);
      a.own.push(grounds.get(r)!);
      members.get(a)!.push(r);
    }
  }
  for (const r of roofs) all.push({ site: sites.get(r)!, ground: grounds.get(r)! });
  return {
    pitched: roofs.flatMap((r) => {
      const of = { ground: grounds.get(r)!, site: sites.get(r)! };
      const own = r.surfaces ?? [];
      charge(own.length);
      // A dormer of a roof with such eaves ends where the unknown plane is, and so does its lining, unless the roof has
      // one of its own for it to end at.
      const guess = guessed(r);
      const bare = !own.some((s) => s.kind === "ceiling");
      return (joined?.surfaces.get(r) ?? own).flatMap((s) => {
        const lined = s.kind === "ceiling";
        return faceOf(s.ring, s.z, { lined, unwritten: guess && (!lined || bare), ...of });
      });
    }),
    flat: roofs.flatMap((r) => {
      const { ring, eaves } = r;
      if (eaves === undefined) return [];
      const z = ring.map(() => eaves);
      return faceOf(ring, z, { lined: false, unwritten: false, ground: grounds.get(r)!, site: sites.get(r)! });
    }),
  };
}

/** The plan area an open panel is read over. */
interface Floor {
  ring: Point[];
  /** Less area than this is rounding, mm². */
  noise: number;
  /** Where the height at a corner is read: there, but for a line on the line itself. */
  on(p: Point): Point;
}

/** The rectangle the open panel lies over, or the strip along the wall face for a panel that lies over none. */
function panelFloor(door: RDoor): Floor {
  const { d, n } = panelFrame(door);
  const near = door.host!.thickness / 2;
  const far = near + (door.lift!.depth || LINE_MM);
  const at = (u: number, v: number): Point => ({
    x: door.at.x + d.x * u + n.x * v,
    y: door.at.y + d.y * u + n.y * v,
  });
  const half = door.width / 2;
  const on = (p: Point): Point => {
    const past = (p.x - door.at.x) * n.x + (p.y - door.at.y) * n.y - near;
    return { x: p.x - n.x * past, y: p.y - n.y * past };
  };
  return {
    ring: [at(-half, near), at(half, near), at(half, far), at(-half, far)],
    noise: VERTEX_EPS * 2 * (door.width + door.lift!.depth),
    on: door.lift!.depth > 0 ? (p) => p : on,
  };
}

const sizeOf = (ring: readonly Point[]): number => Math.abs(ringArea2(ring)) / 2;

const apart = (a: Box, b: Box): boolean => a.x >= b.x + b.w || b.x >= a.x + a.w || a.y >= b.y + b.h || b.y >= a.y + a.h;

/** One face's part over the floor read. */
interface Part {
  face: Face;
  ring: Point[];
  /** {@link Face.unwritten}, or how far the face runs over a floor not its own is. */
  unwritten: boolean;
}

/** `ring` cut by the convex `piece`: what is in it, and what is not. */
function split(ring: Point[], piece: readonly Point[]): { inside: Point[]; rest: Point[][] } {
  const turn = polygonSignedArea2(piece) > 0 ? 1 : -1;
  const rest: Point[][] = [];
  let inside = ring;
  for (const [i, a] of piece.entries()) {
    const b = piece[(i + 1) % piece.length]!;
    charge(2 * inside.length + 2);
    const past = (p: Point): number => turn * ((b.y - a.y) * (p.x - a.x) - (b.x - a.x) * (p.y - a.y));
    rest.push(clipHalfPlane(inside, past));
    inside = clipHalfPlane(inside, (p) => -past(p));
  }
  return { inside, rest };
}

/**
 * What of `ring`, a part of a face, its building's roof is over: all of it but the eaves over the floor of another
 * building's roof. Eaves over floor no other roof is the roof of are what is above there.
 */
function kept(ring: Point[], { ground, site }: Face, noise: number): Point[][] {
  if (ground.whole) return [ring];
  charge(site.all.length);
  const at = polygonBounds(ring);
  const near = site.all.filter((o) => o.site !== site && !apart(o.ground.box, at));
  if (near.length === 0) return [ring];
  const out: Point[][] = [];
  let rest = [ring];
  const take = (grounds: readonly Ground[], keep: boolean): void => {
    for (const other of grounds) {
      charge(1);
      if (apart(other.box, at)) continue;
      const pieces = piecesOf(other);
      charge(pieces.length);
      for (const piece of pieces) {
        if (apart(piece.box, at)) continue;
        rest = rest.flatMap((r) => {
          const cut = split(r, piece.ring);
          if (keep) out.push(cut.inside);
          return cut.rest.filter((q) => q.length >= 3 && sizeOf(q) > noise);
        });
      }
    }
  };
  take(site.own, true);
  if (rest.length > 0)
    take(
      near.map((o) => o.ground),
      false,
    );
  return [...out, ...rest];
}

/** Whether all of `ring` is over `ground`. */
const isOver = (ring: Point[], ground: Ground, noise: number): boolean =>
  piecesOf(ground).reduce((n, p) => n - sizeOf(clipToConvex(ring, p.ring, charge)), sizeOf(ring)) <= noise;

/** The parts of `faces` over `floor`: what only touches it is not over it. */
function partsOver(faces: readonly Face[], floor: Floor): Part[] {
  charge(faces.length);
  const b = polygonBounds(floor.ring);
  const some = (ring: readonly Point[]): boolean => ring.length >= 3 && sizeOf(ring) > floor.noise;
  return faces.flatMap((face) => {
    if (apart(face.box, b)) return [];
    const { ground, lined, site } = face;
    let over = clipToConvex(face.ring, floor.ring, charge);
    if (site.within) over = clipToConvex(over, site.within, charge);
    if (!some(over)) return [];
    return kept(over, face, floor.noise)
      .filter(some)
      .map((ring) => ({
        face,
        ring,
        unwritten: face.unwritten || (!!site.guess && !lined && !isOver(ring, ground, floor.noise)),
      }));
  });
}

/** Whether `parts` together leave none of `floor` out; those that lie over one another count once. */
function coverAll(parts: readonly { ring: Point[] }[], floor: Floor): boolean {
  if (parts.length === 0) return false;
  const whole = sizeOf(floor.ring);
  if (parts.some(({ ring }) => sizeOf(ring) >= whole - floor.noise)) return true;
  return (
    remaining(
      floor.ring,
      parts.map((p) => [p.ring]),
    ) <= floor.noise
  );
}

/** Exact area of a clipped ring outside the union of cutters, including any disconnected pieces. */
function remaining(ring: Point[], cutters: Point[][][]): number {
  const { x, w } = polygonBounds(ring);
  const left = [0];
  const cut = edges(ring, cutters, false);
  area(cut, cutters.length + 1, x, x + w, [], () => 0, left);
  return left[0]!;
}

/**
 * The lowest of `faces` over `floor`: `none` where no face is over it, `part` where some of it has none, `unwritten`
 * where one of them has no written height and may be the lowest.
 */
function lowest(faces: readonly Face[], floor: Floor): Top | "none" | "part" | "unwritten" {
  const all = partsOver(faces, floor);
  if (all.length === 0) return "none";
  const lined = all.filter((p) => p.face.lined);
  const under = coverAll(lined, floor);
  if (!under && !coverAll(all, floor)) return "part";
  // A roof's outer face is nowhere below its own lining, so where that is over all of the area it hides it, whatever its
  // height. A second roof's is no such thing: it is read beside a lining, and so is the outer face past a lining's end.
  for (const site of new Set(all.filter((p) => p.unwritten).map((p) => p.face.site))) {
    charge(all.length);
    const own = lined.filter((p) => p.face.site === site);
    if (own.some((p) => p.unwritten) || !coverAll(own, floor)) return "unwritten";
  }
  const least = (parts: readonly Part[]): number => {
    let z = Number.POSITIVE_INFINITY;
    for (const { face, ring, unwritten } of parts) {
      if (unwritten) continue;
      charge(ring.length);
      for (const p of ring) z = Math.min(z, face.z(floor.on(p)));
    }
    return z;
  };
  const ceiling = least(lined);
  const roof = least(all.filter((p) => !p.face.lined));
  // Where the two are one height, up to rounding, the lining is what is met.
  const top: Top = roof < ceiling - VERTEX_EPS ? { z: roof, to: "roof" } : { z: ceiling, to: "ceiling" };
  return under && top.to === "ceiling" ? top : { ...top, unlined: true };
}

/** Whether any solid floor of a room above remains over the panel after its voids are cut. */
function roomAbove(above: ResolvedPlan | undefined, floor: Floor): boolean {
  if (!above) return false;
  chargeSteps(2 * above.elements.length);
  const b = polygonBounds(floor.ring);
  const holes: Point[][][] = [];
  for (const e of above.elements) {
    if (e.kind !== "void") continue;
    const box = { ...e.at, ...e.size };
    if (apart(box, b)) continue;
    charge(1 + (e.poly?.length ?? 4));
    holes.push([e.poly ?? rectRing(box)]);
  }
  return above.elements.some((e) => {
    if (e.kind !== "room") return false;
    const { at, size } = e;
    if (apart({ ...at, ...size }, b)) return false;
    const ring = clipToConvex(roomRing(e), floor.ring, charge);
    if (ring.length < 3 || sizeOf(ring) <= floor.noise) return false;
    if (!holes.length) return true;
    chargeSteps(holes.length);
    return remaining(ring, holes) > floor.noise;
  });
}

const level = (z: number | undefined, to: Top["to"]): Top | undefined => (z === undefined ? undefined : { z, to });
const lower = (a: Top | undefined, b: Top | undefined): Top | undefined => (a && b ? (b.z < a.z ? b : a) : (a ?? b));

/** The reader of one storey's doors; the storey's own faces and those of the storeys below are read once, when asked for. */
function storeyReader(
  storeys: readonly ResolvedPlan[],
  i: number,
  carried: ReturnType<typeof carrier>,
): (door: RDoor) => LiftHeadroom {
  const ir = storeys[i]!;
  const ceiling = ceilingOf(ir);
  const clear = level(ceiling?.clearHeight, "clear");
  let own: ReturnType<typeof ownFaces> | undefined;
  let layers: ReturnType<typeof layersDown> | undefined;

  /** What is above where no pitched roof is: the clear height, else the wall or a flat roof behind it. */
  const plain = (door: RDoor, floor: Floor): Top | "part" | undefined => {
    if (clear) return clear;
    chargeSteps(ir.walls.length);
    const wall = ir.walls.find((w) => w.id === door.host!.wallId);
    // A written top is never "unwritten".
    const roof = lowest(own!.flat, floor) as Top | "none" | "part";
    if (roof === "part") return roof;
    const written = wall && (wall._heightAuthored || ir._heightWritten) ? wall.height : undefined;
    return lower(level(written, "wall"), roof === "none" ? undefined : roof);
  };

  return (door) => {
    const floor = panelFloor(door);
    own ??= ownFaces(ir);
    let top: ReturnType<typeof lowest> | undefined = lowest(own.pitched, floor);
    if (top === "none" && i > 0) {
      layers ??= layersDown(storeys.slice(0, i + 1), carried(i));
      const { over, unread } = ceilingOver(layers, floor.ring);
      // To the outer faces of the walls it covers and no further: its eaves are no roof of this storey.
      const all: { site: Site; ground: Ground }[] = [];
      const faces = over.map((c) => {
        const { surfaces, open } = surfacesOver(c);
        const [x0, y0, x1, y1] = c.box;
        const box = (by: number) => rectRing({ x: x0 - by, y: y0 - by, w: x1 - x0 + 2 * by, h: y1 - y0 + 2 * by });
        const ground = groundOf(box(0));
        const site: Site = {
          own: [ground],
          all,
          within: c.halves
            ? rectRing({
                x: x0 - c.halves[0],
                y: y0 - c.halves[1],
                w: x1 - x0 + c.halves[0] + c.halves[2],
                h: y1 - y0 + c.halves[1] + c.halves[3],
              })
            : box(c.halfWall),
        };
        all.push({ site, ground });
        const read = (ring: readonly Point[], z: readonly number[], lined: boolean) =>
          faceOf(ring, z, { lined, unwritten: false, ground, site });
        return {
          known: surfaces.flatMap((s) => s.patches.flatMap((p) => read(p.ring, p.z, s.lined))),
          // Where another roof stands against this one nothing is known of the height; the 0 there is no figure.
          open: open.flatMap((ring) =>
            read(
              ring,
              ring.map(() => 0),
              false,
            ),
          ),
        };
      });
      const dark =
        unread ||
        partsOver(
          faces.flatMap((c) => c.open),
          floor,
        ).length > 0;
      top = dark
        ? "part"
        : lowest(
            faces.flatMap((c) => c.known),
            floor,
          );
      // Clear headroom written for this storey is under the roof carried up to it, so the lower of the two is
      // read, as the clear heights read them.
      if (typeof top === "object") top = lower(top, clear);
    }
    if (top === "unwritten") top = clear;
    if (top === "none") top = plain(door, floor);
    if (top === "part") return { headroom_omitted: "partly-covered" };
    if (top && roomAbove(storeys[i + 1], floor)) {
      // With no space below the slab, the storey height is not a usable fallback.
      if (ceiling?.omitted === "slab-above-too-thick") return { headroom_omitted: "no-height" };
      const slab = clear ?? level(ir._heightWritten ? ir.storeyHeight : undefined, "wall");
      // Its floor is above, at a height nobody wrote.
      top = slab && lower(top, slab);
    }
    if (!top) return { headroom_omitted: "no-height" };
    return {
      headroom_mm: atMicron(top.z - headAboveStorey(door)),
      headroom_to: top.to,
      ...(top.unlined ? { unlined: true } : {}),
    };
  };
}

/** The headroom of every door of `storeys` (the plan's, lowest first) that writes `lift`. */
export function liftHeadrooms(storeys: readonly ResolvedPlan[]): ReadonlyMap<RDoor, LiftHeadroom> {
  const out = new Map<RDoor, LiftHeadroom>();
  const meter = analysisMeter();
  const carried = carrier(storeys);
  for (const [i, ir] of storeys.entries()) {
    const doors = ir.elements.filter((e): e is RDoor => e.kind === "door" && !!e.lift && !!e.host);
    if (doors.length === 0) continue;
    const read = storeyReader(storeys, i, carried);
    for (const door of doors) {
      // No `head` is written: the default is no figure of the door's (`rises_mm` is absent for the same reason).
      if (door.lift!.rises === undefined) {
        out.set(door, { headroom_omitted: "no-height" });
        continue;
      }
      const run = meter(() => read(door));
      out.set(door, "value" in run ? run.value : { headroom_omitted: "budget" });
    }
  }
  return out;
}
