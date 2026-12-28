/**
 * Room lookups and wall descriptions used only while measuring keeps. The resolver caches
 * the lookup per storey and the measures supply the reader, as they do for wall scans.
 * The step meter charges the caller for the storey and this module for the index and queries.
 */
import type { Point } from "./ast.js";
import { nameOrId } from "./element-name.js";
import { chargeSteps } from "./expr.js";
import { cellsFilled, type GridBox, GridIndex } from "./geometry/grid-index.js";
import { pointInPolygon } from "./geometry/polygon.js";
import type { RRoom, ResolvedElement } from "./ir.js";
import { makeNaming, type Naming, type NameableRoom, nameableOf } from "./naming.js";
import { classifyLabelUses } from "./vocabulary.js";

/** A storey's rooms, and how a message names each and a point beside them. */
export interface StoreyRooms {
  naming: Pick<Naming, "phrase" | "placeAt">;
  nameable: ReadonlyMap<string, NameableRoom>;
  /** The room whose floor holds `p`, if any (its own shape, never its bbox, for a polygon). */
  roomAt(p: Point): RRoom | undefined;
  roomById: ReadonlyMap<string, RRoom>;
}

const holdsPoint = (r: RRoom, p: Point): boolean => {
  if (r._unplaced) return false;
  if (r.poly && r.poly.length >= 3) return pointInPolygon(p.x, p.y, r.poly);
  return p.x > r.at.x && p.x < r.at.x + r.size.w && p.y > r.at.y && p.y < r.at.y + r.size.h;
};

/** Read off every element of the storey: charged by the caller. */
export function storeyRooms(elements: readonly ResolvedElement[], level: number | undefined): StoreyRooms {
  const rooms = elements.filter((e): e is RRoom => e.kind === "room");
  const nameable = new Map(
    rooms.map(
      (r) => [r.id, nameableOf(r, r.uses && r.uses.length > 0 ? r.uses : classifyLabelUses(nameOrId(r)).uses)] as const,
    ),
  );
  return {
    naming: makeNaming([...nameable.values()], level),
    nameable,
    roomAt: (p) => rooms.find((r) => holdsPoint(r, p)),
    roomById: new Map(rooms.map((r) => [r.id, r])),
  };
}

/** The same answers for many instances of one storey: each asks about its own few points, so the rooms are
 *  indexed once, and every room a query reads is charged. */
export function indexedRooms(elements: readonly ResolvedElement[], level: number | undefined): StoreyRooms {
  const s = storeyRooms(elements, level);
  const rooms = [...s.roomById.values()].filter((r) => !r._unplaced);
  const boxOf = (r: RRoom): GridBox => ({
    minX: r.at.x,
    minY: r.at.y,
    maxX: r.at.x + r.size.w,
    maxY: r.at.y + r.size.h,
  });
  chargeSteps(rooms.length + 1);
  const boxes = rooms.map(boxOf);
  const extent = boxes.reduce((n, b) => n + (b.maxX - b.minX) + (b.maxY - b.minY), 0);
  const grid = new GridIndex<number>(extent / Math.max(1, 2 * boxes.length));
  for (const [i, b] of boxes.entries()) {
    chargeSteps(cellsFilled(b, grid.cellSize));
    grid.insert(b, i);
  }
  return {
    ...s,
    roomAt: (p) => {
      let first = rooms.length;
      const at = { minX: p.x, minY: p.y, maxX: p.x, maxY: p.y };
      chargeSteps(1);
      grid.forEachBucket(
        at,
        (bucket) => {
          for (const i of bucket) {
            if (i >= first) continue;
            chargeSteps(1 + (rooms[i]!.poly?.length ?? 0));
            if (holdsPoint(rooms[i]!, p)) first = i;
          }
        },
        chargeSteps,
      );
      return rooms[first];
    },
  };
}

/** A straight wall run as the wall namer reads it. */
export interface WallRun {
  a: Point;
  b: Point;
  thickness: number;
  category: string;
}

/**
 * A wall named by what stands on its two faces, for a message that must not quote its id: one
 * probe a little past each face of the run's midpoint (`roomAt` answers with the room there, its
 * id and its phrase, or undefined). A room on each face: "the partition between A and B"; the same room on
 * both (a wall standing inside one room): "the partition in A"; a room on one face: "the exterior
 * wall of A"; none: the kind and where it stands ("the partition in the middle of the plan"). The
 * kind is "partition" for a partition and "<category> wall" for any other category. Shared by the
 * resolver's `keep` messages (ADR 0033); lint words its walls through `lint/element-phrases.ts`.
 */
export function wallRunPhrase(
  s: WallRun,
  roomAt: (p: Point) => { id: string; phrase: string } | undefined,
  placeAt: (p: Point) => string,
): string {
  const kind = s.category === "partition" ? "partition" : `${s.category} wall`;
  const dx = s.b.x - s.a.x;
  const dy = s.b.y - s.a.y;
  const len = Math.hypot(dx, dy);
  const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
  if (len > 0) {
    const off = s.thickness / 2 + 50;
    const a = roomAt({ x: mid.x - (dy / len) * off, y: mid.y + (dx / len) * off });
    const b = roomAt({ x: mid.x + (dy / len) * off, y: mid.y - (dx / len) * off });
    if (a !== undefined && b !== undefined) {
      return a.id === b.id ? `the ${kind} in ${a.phrase}` : `the ${kind} between ${a.phrase} and ${b.phrase}`;
    }
    if (a !== undefined || b !== undefined) return `the ${kind} of ${(a ?? b)!.phrase}`;
  }
  return `the ${kind} ${placeAt(mid)}`;
}
