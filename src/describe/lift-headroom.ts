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
 * above, and its top is read instead. Where a room of the storey above
 * stands over the area, its floor bounds the roofs and linings of this one (C5 of the sloped-ceilings design).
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
import { standingRoof } from "../elements/standing-roof.js";
import { chargeSteps } from "../expr.js";
import { clipToConvex, polygonBounds, VERTEX_EPS } from "../geometry/polygon.js";
import { planeOf, zAt } from "../geometry/roof-plane.js";
import { roomRing } from "../geometry/room-ring.js";
import { ringArea2 } from "../geometry/slab-area.js";
import type { ResolvedPlan, RDoor, RRoofSurface } from "../ir.js";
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

/** One face over a storey's floor: its ring, its box and its height at a point, mm above that floor. */
interface Face {
  ring: readonly Point[];
  box: ReturnType<typeof polygonBounds>;
  lined: boolean;
  z(p: Point): number;
}

/** A height over the area, and what it was measured to. */
interface Top {
  z: number;
  to: NonNullable<LiftHeadroom["headroom_to"]>;
  unlined?: true;
}

function faceOf(ring: readonly Point[], z: readonly number[], lined: boolean): Face[] {
  charge(6 * ring.length);
  const plane = planeOf({ ring, z } as RRoofSurface);
  return plane ? [{ ring, box: polygonBounds(ring), lined, z: (p) => zAt(plane, p) }] : [];
}

/** The standing roofs written on a storey, each face as the roofs beside it and its dormers leave it. */
function ownFaces(ir: ResolvedPlan): { pitched: Face[]; flat: Face[] } {
  chargeSteps(ir.elements.length);
  const roofs = ir.elements.filter(standingRoof);
  const { surfaces } = roofs.some((r) => r.surfaces) ? joinRoofs(roofs, ir.walls) : { surfaces: undefined };
  return {
    pitched: roofs.flatMap((r) =>
      (surfaces?.get(r) ?? r.surfaces ?? []).flatMap((s) => faceOf(s.ring, s.z, s.kind === "ceiling")),
    ),
    flat: roofs.flatMap(({ ring, eaves }) =>
      eaves === undefined
        ? []
        : faceOf(
            ring,
            ring.map(() => eaves),
            false,
          ),
    ),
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

/** The parts of `faces` over `floor`: what only touches it is not over it. */
function partsOver(faces: readonly Face[], floor: Floor): { face: Face; ring: Point[] }[] {
  charge(faces.length);
  const b = polygonBounds(floor.ring);
  return faces.flatMap((face) => {
    const { box } = face;
    if (box.x >= b.x + b.w || b.x >= box.x + box.w || box.y >= b.y + b.h || b.y >= box.y + box.h) return [];
    const ring = clipToConvex(face.ring, floor.ring, charge);
    return ring.length >= 3 && sizeOf(ring) > floor.noise ? [{ face, ring }] : [];
  });
}

/** Whether `parts` together leave none of `floor` out; those that lie over one another count once. */
function coverAll(parts: readonly { ring: Point[] }[], floor: Floor): boolean {
  if (parts.length === 0) return false;
  const whole = sizeOf(floor.ring);
  if (parts.some(({ ring }) => sizeOf(ring) >= whole - floor.noise)) return true;
  const { x, w } = polygonBounds(floor.ring);
  const left = [0];
  const cut = edges(
    floor.ring,
    parts.map((p) => [p.ring]),
    false,
  );
  area(cut, parts.length + 1, x, x + w, [], () => 0, left);
  return left[0]! <= floor.noise;
}

/** The lowest of `faces` over `floor`: `none` where no face is over it, `part` where some of it has none. */
function lowest(faces: readonly Face[], floor: Floor): Top | "none" | "part" {
  const all = partsOver(faces, floor);
  if (all.length === 0) return "none";
  const lined = all.filter((p) => p.face.lined);
  const under = coverAll(lined, floor);
  if (!under && !coverAll(all, floor)) return "part";
  // A roof's outer face is nowhere below its lining, so beside a lining over part of the area the roof may be read
  // over all of it.
  const best: Top = { z: Number.POSITIVE_INFINITY, to: "ceiling" };
  for (const { face, ring } of under ? lined : all) {
    charge(ring.length);
    for (const p of ring) {
      const z = face.z(floor.on(p));
      if (z >= best.z) continue;
      best.z = z;
      best.to = face.lined ? "ceiling" : "roof";
    }
  }
  return under ? best : { ...best, unlined: true };
}

/** Whether a room of the storey above stands over `floor`. */
function roomAbove(above: ResolvedPlan | undefined, floor: Floor): boolean {
  if (!above) return false;
  chargeSteps(above.elements.length);
  const b = polygonBounds(floor.ring);
  return above.elements.some((e) => {
    if (e.kind !== "room") return false;
    const { at, size } = e;
    if (at.x >= b.x + b.w || b.x >= at.x + size.w || at.y >= b.y + b.h || b.y >= at.y + size.h) return false;
    const ring = clipToConvex(roomRing(e), floor.ring, charge);
    return ring.length >= 3 && sizeOf(ring) > floor.noise;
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
  const clear = level(ceilingOf(ir)?.clearHeight, "clear");
  let own: ReturnType<typeof ownFaces> | undefined;
  let layers: ReturnType<typeof layersDown> | undefined;

  /** What is above where no pitched roof is: the clear height, else the wall or a flat roof behind it. */
  const plain = (door: RDoor, floor: Floor): Top | "part" | undefined => {
    if (clear) return clear;
    chargeSteps(ir.walls.length);
    const wall = ir.walls.find((w) => w.id === door.host!.wallId);
    const roof = lowest(own!.flat, floor);
    if (roof === "part") return roof;
    const written = wall && (wall._heightAuthored || ir._heightWritten) ? wall.height : undefined;
    return lower(level(written, "wall"), roof === "none" ? undefined : roof);
  };

  return (door) => {
    const floor = panelFloor(door);
    own ??= ownFaces(ir);
    let top: Top | "none" | "part" | undefined = lowest(own.pitched, floor);
    if (top === "none" && i > 0) {
      layers ??= layersDown(storeys.slice(0, i + 1), carried(i));
      const { over, unread } = ceilingOver(layers, floor.ring);
      const faces = over.flatMap((c) =>
        surfacesOver(c).surfaces.flatMap((s) => s.patches.flatMap((p) => faceOf(p.ring, p.z, s.lined))),
      );
      top = unread ? "part" : lowest(faces, floor);
      // The storey's own flat ceiling is under a roof carried up to it, as the clear heights read it.
      if (typeof top === "object") top = lower(top, clear);
    }
    if (top === "none") top = plain(door, floor);
    if (top === "part") return { headroom_omitted: "partly-covered" };
    if (top && roomAbove(storeys[i + 1], floor))
      top = lower(top, clear ?? level(ir._heightWritten ? ir.storeyHeight : undefined, "wall"));
    if (!top) return { headroom_omitted: "no-height" };
    return {
      headroom_mm: atMicron(top.z - door.head!),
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
