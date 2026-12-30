/**
 * Per-room floor offsets on a Scene3D storey. A room that wrote no `floor_offset`
 * has none here, so a plan without the clause stays as it was.
 *
 * Openings keep the sill and head the plan wrote, measured from the floor they
 * stand on. `floorOffset` on an opening is that floor, over the storey's: a
 * window's room, the higher of two interior rooms for a door or a passage, and
 * the room's own floor for an exterior door. A landing door keeps the storey.
 */
import type { RDoor, ROpening, RRoom } from "@chanmeng666/archlang";
import type { Floor, Opening, Pt, Um, Wall } from "./types.js";
import { um, umPoint } from "../units.js";

/** The room's authored offset, µm; absent when the plan wrote none or wrote 0. */
export function floorOffsetOf(r: RRoom): Um | undefined {
  const mm = (r as RRoom & { floorOffset?: number }).floorOffset;
  if (mm === undefined || mm === 0) return undefined;
  return um(mm);
}

const MM = 1000;

/** Even-odd point in a Scene3D ring (`[x, y]` micrometres). */
const inRing = (p: Pt, r: readonly Pt[]): boolean => {
  let c = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i] as Pt;
    const b = r[j] as Pt;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) c = !c;
  }
  return c;
};

/** Rooms a probe from the opening's centre finds, both sides of its wall. */
export function roomsBeside(centre: Pt, jambs: [Pt, Pt], floors: readonly Floor[], thickness: Um): Floor[] {
  const dx = jambs[1][0] - jambs[0][0];
  const dy = jambs[1][1] - jambs[0][1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const hits: Floor[] = [];
  for (const reach of [thickness / 2 + 50 * MM, thickness / 2 + 150 * MM, thickness + 80 * MM]) {
    for (const sign of [1, -1] as const) {
      const p: Pt = [Math.round(centre[0] + nx * sign * reach), Math.round(centre[1] + ny * sign * reach)];
      const room = floors.find((f) => inRing(p, f.polygon.outer));
      if (room && !hits.some((h) => h.id === room.id)) hits.push(room);
    }
    if (hits.length > 0) break;
  }
  return hits;
}

/**
 * The floor an opening's sill and head are measured from, µm over the storey.
 * Absent when that floor is the storey's.
 */
export function openingFloorOf(
  o: Pick<Opening, "kind" | "centre" | "jambs" | "on">,
  floors: readonly Floor[],
  host: Wall | undefined,
): Um | undefined {
  if (o.on) return undefined;
  const beside = roomsBeside(o.centre, o.jambs, floors, host?.thickness ?? 0);
  if (beside.length === 0) return undefined;
  const offs = beside.map((f) => f.floorOffset ?? 0);
  const rise =
    o.kind === "window" || beside.length === 1 ? (offs[0] as number) : Math.max(offs[0] as number, offs[1] as number);
  return rise === 0 ? undefined : rise;
}

/** Interior passage steps the core settled, in Scene3D micrometres. */
export interface PassageFlight {
  risers: number;
  going: Um;
  rise: Um;
  face: Pt;
  into: Pt;
  along: Pt;
  width: Um;
}

export function passageFlightOf(el: RDoor | ROpening | undefined): PassageFlight | undefined {
  if (!el) return undefined;
  const p = (
    el as (RDoor | ROpening) & {
      passage?: {
        kind: string;
        risers?: number;
        going?: number;
        rise: number;
        face: { x: number; y: number };
        into: { x: number; y: number };
        along: { x: number; y: number };
        width: number;
      };
    }
  ).passage;
  if (p?.kind !== "steps" || p.risers === undefined || p.going === undefined) return undefined;
  return {
    risers: p.risers,
    going: um(p.going),
    rise: um(p.rise),
    face: umPoint(p.face),
    into: [p.into.x, p.into.y],
    along: [p.along.x, p.along.y],
    width: um(p.width),
  };
}
