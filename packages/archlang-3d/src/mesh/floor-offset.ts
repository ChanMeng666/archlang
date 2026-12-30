/**
 * Mesh of a storey whose rooms do not share one finished floor.
 *
 * A plan with no `floorOffset` on any floor never enters these paths: the slab,
 * the walls and the openings stay the prisms they were. Where a room is offset,
 * its finish and the slab under it move by that offset and keep the slab's
 * thickness; a wall starts at the lowest floor beside it, split along its length
 * where that floor changes; passage steps stand in the lower room.
 */
import { cutUnder, inRing, lessVoids, rectPolygon, rectsOf, rectilinear, type Rect } from "./slab.js";
import type { Assumption, Floor, Level, Opening, Polygon, Pt, Um, Wall } from "../scene3d/types.js";
import type { Shell } from "./types.js";
import { maxOf, minOf, pushAll } from "../many.js";

const MM = 1000;

export const storeyHasOffsets = (lv: Pick<Level, "floors">): boolean =>
  lv.floors.some((f) => (f.floorOffset ?? 0) !== 0);

export const floorRise = (f: Pick<Floor, "floorOffset"> | undefined): Um => f?.floorOffset ?? 0;

export const openingRise = (o: Pick<Opening, "floorOffset">): Um => o.floorOffset ?? 0;

/** The room whose floor holds `p`, if any. */
export function roomAt(lv: Pick<Level, "floors">, p: Pt): Floor | undefined {
  return lv.floors.find((f) => inRing(p, f.polygon.outer));
}

export function roomRiseAt(lv: Pick<Level, "floors">, p: Pt): Um {
  return floorRise(roomAt(lv, p));
}

/** Lowest floor beside this wall piece, µm over the storey. */
export function wallPieceFoot(lv: Level, w: Wall, poly: Polygon): Um {
  if (!storeyHasOffsets(lv)) return 0;
  const beside = roomsBesideWall(lv, w, poly);
  if (beside.length === 0) return 0;
  return minOf(beside.map((f) => floorRise(f)));
}

/** Lowest floor beside the whole wall. */
export function wallFoot(lv: Level, w: Wall): Um {
  if (!storeyHasOffsets(lv)) return 0;
  let foot = 0;
  let any = false;
  for (const poly of w.footprint) {
    const beside = roomsBesideWall(lv, w, poly);
    if (beside.length === 0) continue;
    const here = minOf(beside.map((f) => floorRise(f)));
    foot = any ? Math.min(foot, here) : here;
    any = true;
  }
  return any ? foot : 0;
}

function roomsBesideWall(lv: Level, w: Wall, poly: Polygon): Floor[] {
  const hits: Floor[] = [];
  const ring = poly.outer;
  if (ring.length === 0) return hits;
  const cx = ring.reduce((s, p) => s + p[0], 0) / ring.length;
  const cy = ring.reduce((s, p) => s + p[1], 0) / ring.length;
  const reach = w.thickness / 2 + 40 * MM;
  const probes: Pt[] = [[Math.round(cx), Math.round(cy)]];
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] as Pt;
    const b = ring[(i + 1) % ring.length] as Pt;
    const mx = (a[0] + b[0]) / 2;
    const my = (a[1] + b[1]) / 2;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = (-dy / len) * reach;
    const ny = (dx / len) * reach;
    probes.push([Math.round(mx + nx), Math.round(my + ny)], [Math.round(mx - nx), Math.round(my - ny)]);
  }
  for (const p of probes) {
    const room = roomAt(lv, p);
    if (room && !hits.some((h) => h.id === room.id)) hits.push(room);
  }
  return hits;
}

/** Regions a wall beside `room` can occupy: the room dilated by the wall's thickness. */
function besideRoom(room: Floor, thickness: Um): Polygon[] {
  // Half the wall, plus a little: the room ring sits on the wall centreline, so this
  // reaches the wall beside the room and stops short of the next room's wall.
  const pad = thickness / 2 + 20 * MM;
  const ring = room.polygon.outer;
  if (rectilinear(ring)) {
    return rectsOf(ring).map((r) => rectPolygon(expand(r, pad)));
  }
  const xs = ring.map((p) => p[0]);
  const ys = ring.map((p) => p[1]);
  return [rectPolygon(expand([minOf(xs), minOf(ys), maxOf(xs), maxOf(ys)], pad))];
}

const expand = (r: Rect, pad: number): Rect => [r[0] - pad, r[1] - pad, r[2] + pad, r[3] + pad];

/**
 * A wall polygon split where the floors beside it change. Lower rooms claim
 * first, so a partition starts at the lower floor. A piece no room claims keeps
 * the storey floor.
 */
export function splitWallPoly(lv: Level, w: Wall, poly: Polygon): Array<{ poly: Polygon; foot: Um }> {
  if (!storeyHasOffsets(lv)) return [{ poly, foot: 0 }];
  const rooms = [...lv.floors].sort((a, b) => floorRise(a) - floorRise(b) || (a.id < b.id ? -1 : 1));
  let leftover: Polygon[] = [poly];
  const parts: Array<{ poly: Polygon; foot: Um }> = [];
  for (const room of rooms) {
    const region = besideRoom(room, w.thickness);
    const next: Polygon[] = [];
    for (const piece of leftover) {
      const split = cutUnder(piece, region);
      if (!split) {
        next.push(piece);
        continue;
      }
      for (const u of split.under) parts.push({ poly: u, foot: floorRise(room) });
      pushAll(next, split.clear);
    }
    leftover = next;
  }
  for (const piece of leftover) parts.push({ poly: piece, foot: 0 });
  return parts.length > 0 ? parts : [{ poly, foot: wallPieceFoot(lv, w, poly) }];
}

export interface OffsetSlabPiece {
  poly: Polygon;
  bottom: Um;
  top: Um;
}

/**
 * The storey slab split by room. Each room's slab keeps `thickness` and moves
 * with its floor. Wall footprints sit at the lowest floor beside them.
 */
export function offsetSlabPieces(lv: Level, elevation: Um, bottom: Um, ledger: Assumption[]): OffsetSlabPiece[] {
  const thickness = elevation - bottom;
  const out: OffsetSlabPiece[] = [];
  for (const f of lv.floors) {
    const rise = floorRise(f);
    const pieces = f.polygon.holes?.length ? [f.polygon] : lessVoids(f.polygon.outer, lv.voids, `slab:${f.id}`, ledger);
    for (const poly of pieces) out.push({ poly, bottom: bottom + rise, top: elevation + rise });
  }
  for (const w of lv.walls) {
    for (const poly of w.footprint) {
      for (const part of splitWallPoly(lv, w, poly)) {
        const pieces = lessVoids(part.poly.outer, lv.voids, `slab:${w.id}`, ledger);
        for (const p of pieces) out.push({ poly: p, bottom: bottom + part.foot, top: elevation + part.foot });
      }
    }
  }
  // Close the step where two rooms of different floors share an edge and no wall covers it.
  pushAll(out, stepClosers(lv, elevation, thickness));
  return out;
}

function stepClosers(lv: Level, elevation: Um, thickness: Um): OffsetSlabPiece[] {
  const out: OffsetSlabPiece[] = [];
  const floors = lv.floors;
  for (let i = 0; i < floors.length; i++) {
    const a = floors[i] as Floor;
    for (let j = i + 1; j < floors.length; j++) {
      const b = floors[j] as Floor;
      const da = floorRise(a);
      const db = floorRise(b);
      if (da === db) continue;
      const shared = sharedEdges(a.polygon.outer, b.polygon.outer);
      const lower = da < db ? da : db;
      const higher = da < db ? db : da;
      for (const [p, q] of shared) {
        if (wallCovers(lv, p, q)) continue;
        const band = edgeBand(p, q, 20 * MM);
        if (!band) continue;
        out.push({
          poly: band,
          bottom: elevation + lower - thickness,
          top: elevation + higher,
        });
      }
    }
  }
  return out;
}

function sharedEdges(a: readonly Pt[], b: readonly Pt[]): Array<[Pt, Pt]> {
  const out: Array<[Pt, Pt]> = [];
  for (let i = 0; i < a.length; i++) {
    const p = a[i] as Pt;
    const q = a[(i + 1) % a.length] as Pt;
    for (let k = 0; k < b.length; k++) {
      const r = b[k] as Pt;
      const s = b[(k + 1) % b.length] as Pt;
      const hit = overlapSeg(p, q, r, s);
      if (hit) out.push(hit);
    }
  }
  return out;
}

function overlapSeg(a: Pt, b: Pt, c: Pt, d: Pt): [Pt, Pt] | undefined {
  const abx = b[0] - a[0];
  const aby = b[1] - a[1];
  const len = Math.hypot(abx, aby);
  if (len < MM) return undefined;
  const ux = abx / len;
  const uy = aby / len;
  const proj = (p: Pt) => (p[0] - a[0]) * ux + (p[1] - a[1]) * uy;
  const off = (p: Pt) => Math.abs((p[0] - a[0]) * uy - (p[1] - a[1]) * ux);
  if (off(c) > 2 * MM || off(d) > 2 * MM) return undefined;
  const t0 = Math.max(0, Math.min(proj(c), proj(d)));
  const t1 = Math.min(len, Math.max(proj(c), proj(d)));
  if (t1 - t0 < MM) return undefined;
  return [
    [Math.round(a[0] + ux * t0), Math.round(a[1] + uy * t0)],
    [Math.round(a[0] + ux * t1), Math.round(a[1] + uy * t1)],
  ];
}

function wallCovers(lv: Level, p: Pt, q: Pt): boolean {
  const mid: Pt = [Math.round((p[0] + q[0]) / 2), Math.round((p[1] + q[1]) / 2)];
  return lv.walls.some((w) => w.footprint.some((f) => inRing(mid, f.outer) || nearRing(mid, f.outer, w.thickness)));
}

function nearRing(p: Pt, ring: readonly Pt[], reach: Um): boolean {
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] as Pt;
    const b = ring[(i + 1) % ring.length] as Pt;
    if (distToSeg(p, a, b) <= reach) return true;
  }
  return false;
}

function distToSeg(p: Pt, a: Pt, b: Pt): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

function edgeBand(p: Pt, q: Pt, half: Um): Polygon | null {
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const len = Math.hypot(dx, dy);
  if (len < MM) return null;
  const nx = Math.round((-dy / len) * half);
  const ny = Math.round((dx / len) * half);
  return {
    outer: [
      [p[0] + nx, p[1] + ny],
      [q[0] + nx, q[1] + ny],
      [q[0] - nx, q[1] - ny],
      [p[0] - nx, p[1] - ny],
    ],
  };
}

/** Rooms beside an opening, by probing both sides of its wall. */
export function roomsBesideOpening(lv: Level, o: Opening): string[] {
  const host = lv.walls.find((w) => w.id === o.host);
  const dx = o.jambs[1][0] - o.jambs[0][0];
  const dy = o.jambs[1][1] - o.jambs[0][1];
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const reach = (host?.thickness ?? 0) / 2 + 50 * MM;
  const ids: string[] = [];
  for (const sign of [1, -1] as const) {
    const p: Pt = [Math.round(o.centre[0] + nx * sign * reach), Math.round(o.centre[1] + ny * sign * reach)];
    const room = roomAt(lv, p);
    if (room && !ids.includes(room.id)) ids.push(room.id);
  }
  return ids;
}

/** Treads of a passage flight, in the lower room. One riser is a threshold and builds none. */
export function passageTreads(o: Opening, elevation: Um, lowerRise: Um): Array<{ poly: Polygon; z0: Um; z1: Um }> {
  const s = o.steps;
  if (!s || s.risers < 2) return [];
  const out: Array<{ poly: Polygon; z0: Um; z1: Um }> = [];
  const half = s.width / 2;
  const riseEach = s.rise / s.risers;
  for (let k = 1; k < s.risers; k++) {
    const d0 = (k - 1) * s.going;
    const d1 = k * s.going;
    const a = along(s.face, s.along, -half);
    const b = along(s.face, s.along, half);
    const c = along(b, s.into, d1);
    const d = along(a, s.into, d1);
    const e0 = along(a, s.into, d0);
    const e1 = along(b, s.into, d0);
    const poly: Polygon = {
      outer: [e0, e1, c, d].map(([x, y]) => [Math.round(x), Math.round(y)] as Pt),
    };
    const top = elevation + lowerRise + Math.round(riseEach * k);
    out.push({ poly, z0: elevation + lowerRise, z1: top });
  }
  return out;
}

const along = (p: Pt, v: Pt, d: number): Pt => [p[0] + v[0] * d, p[1] + v[1] * d];

/** Lowest room floor of the storey, µm over its elevation; 0 when none is sunken. */
export function lowestRoomRise(lv: Pick<Level, "floors" | "elevation">): Um {
  let low = 0;
  for (const f of lv.floors) low = Math.min(low, floorRise(f));
  return low;
}

export function raiseOpening(o: Opening): Opening {
  const rise = openingRise(o);
  return rise === 0 ? o : { ...o, sill: o.sill + rise, head: o.head + rise };
}

export function withRaisedOpenings<T extends Pick<Level, "openings">>(lv: T): T {
  if (!lv.openings.some((o) => openingRise(o) !== 0)) return lv;
  return { ...lv, openings: lv.openings.map(raiseOpening) };
}

/** Distinct room-floor heights of a storey, for a section's level marks. */
export function roomFloorMarks(lv: Level): Array<{ z: Um; name: string }> {
  const by = new Map<Um, string[]>();
  for (const f of lv.floors) {
    const rise = floorRise(f);
    if (rise === 0) continue;
    const ids = by.get(rise) ?? [];
    ids.push(f.id);
    by.set(rise, ids);
  }
  return [...by.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([rise, ids]) => ({ z: lv.elevation + rise, name: ids.join(" ") }));
}

export function offsetSlabShells(
  pieces: readonly OffsetSlabPiece[],
  prism: (poly: Polygon, z0: Um, z1: Um) => Shell | null,
): Array<Shell | null> {
  return pieces.map((p) => prism(p.poly, p.bottom, p.top));
}
