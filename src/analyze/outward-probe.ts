/** Ground and egress need the outside of a doorway. Opening schedules only
 * read its contacts, so these probes stay off the playground compiler path. */
import { pointAt } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { wallFaceProbes } from "../geometry.js";
import { type AccessConnector, landingOnPlus, onFace, faceProbe, thickHost } from "./connectors.js";
import { DEFAULT_TOL, type RoomBox } from "./rooms.js";

type Doorway = Pick<AccessConnector, "host" | "at" | "_foot" | "openRun">;

/** Decide the indoor side close to a thick face, falling back to the
 * original samples if the two sides look alike. Only the floor reading
 * moves. Test ground, slabs and courtyard regions at the original points.
 * A reader returns false or undefined for bare ground. */
export function doorwaySides<T>(c: Doorway, floor: (p: Point, exact: boolean) => T, tol = DEFAULT_TOL) {
  const host = c.host!;
  const far = wallFaceProbes(host, c.at, Math.max(host.thickness, 1));
  if (!c.openRun && thickHost(c, tol)) {
    const near = wallFaceProbes(host, c.at, faceProbe(c, tol).dist);
    const onPlus = floor(near.plus, !!host.arc);
    const onMinus = floor(near.minus, !!host.arc);
    // The outside point itself must also be bare. A room can start in
    // the gap between the near sample and the ground sample.
    if (!!onPlus !== !!onMinus)
      return {
        ...far,
        onPlus: onPlus || floor(far.plus, !!host.arc),
        onMinus: onMinus || floor(far.minus, !!host.arc),
        near: true,
      };
  }
  return { ...far, onPlus: floor(far.plus, false), onMinus: floor(far.minus, false), near: false };
}

/**
 * The point just outside connector `c` and the unit direction outward: one host-wall thickness off
 * the wall's centreline at the connector's centre, on the face with no floor (`onFloor`). A door on a
 * stair landing leaves by the face away from the landing, whether or not a room is drawn under it.
 * `null` when the outward side cannot be told (floor on both faces, or on neither; floor behind a
 * landing door's wall) or `c` has no host. The one answer behind the water, balcony, roof and street
 * probes.
 */
export function outwardProbe(
  c: Doorway,
  onFloor: (p: Point, exact: boolean) => boolean,
  tol = DEFAULT_TOL,
): { p: Point; n: Point } | null {
  if (!c.host) return null;
  return outsideOf(c, doorwaySides(c, onFloor, tol));
}

export function outsideOf(c: Doorway, { n, plus, minus, onPlus, onMinus }: ReturnType<typeof doorwaySides<boolean>>) {
  if (!c.host) return null;
  const inPlus = c._foot ? landingOnPlus(c.at, c.host, c._foot) : onPlus;
  if (c._foot ? (inPlus ? onMinus : onPlus) : onPlus === onMinus) return null;
  return inPlus ? { p: minus, n: pointAt(-n.x, -n.y) } : { p: plus, n };
}

/** The same floor test for ground hazards, enclosed courts and street-facing doors. */
export function outsideRooms(
  c: Pick<AccessConnector, "host" | "at" | "_foot">,
  rooms: ReadonlyMap<string, RoomBox>,
  tol?: number,
) {
  return outwardProbe(
    c,
    (p, exact) => {
      for (const box of rooms.values()) if (onFace(p, box, exact)) return true;
      return false;
    },
    tol,
  );
}
