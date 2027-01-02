/**
 * Curved walls on a side whose straight facade the probe did not settle, for `dims auto` (`src/facade.ts`): where
 * the arcs put that side (RM9.910, RM9.1008), the bays the walls themselves draw, and the corners at the ends of an
 * arc that curves in (RM9.1016, RM9.1028). The playground loads this file with the opening reader the first time a
 * plan needs it (`playground/src/opening-reader.ts`), so `facade.ts` keeps what every plan runs. Pure; charges the
 * step meter: none.
 */

import { distanceBetween, pointAt, translated } from "./algebra/coordinates.js";
import type { Point } from "./ast.js";
import { arcKey, bayLines, baysAmong, type BayLines } from "./facade-bays.js";
import type { Chain, FacadeProfile, ProfileSeg, Run, Side } from "./facade.js";
import type { ResolvedPlan, RRoom } from "./ir.js";
import type { Bounds } from "./geometry.js";
import {
  type Arc,
  arcContainsRay,
  arcExtremes,
  arcOpeningSpan,
  arcTangentAt,
  jambHalf,
  spanArc,
} from "./geometry/arc.js";
import { type EdgeLoop, edgeEnd, edgeMid, edgeStart, loopBBox, loopWinding, pointKey } from "./geometry/band.js";
import { boxesMeet } from "./geometry/grid-index.js";
import { roomEdges, roomExtent } from "./geometry/room-ring.js";

/** The line a bay springs from, and half the thickest wall on it. */
interface Facade {
  line: number;
  half: number;
}

/** What the arcs say of the sides they stand on. */
interface ArcSides {
  /** The bays among the rooms' own arcs ({@link bayLines}). */
  lines: BayLines;
  /** Does an arc on this side belong to a bay? */
  bay(side: Side): boolean;
  /** The outer face of the facade beside the bay this arc is part of, on the side it projects from. */
  face(arc: Arc, side: Side): number | undefined;
  /**
   * The walls that can be this side's outline, when the one the probe `found` cannot be, or it found none. A partition
   * on the chord of a bay is no facade, however thick. Every other wall keeps its place, such as a partition round an
   * extension on the same side. `undefined`: read the side as it is. `null`: past the limit, so nothing is known.
   */
  standing(side: Side, found: ProfileSeg | null): ProfileSeg[] | null | undefined;
  /** The corners at the ends of the arcs of an outline that curve in from this side. */
  corners(edges: EdgeLoop, side: Side): Point[];
}

/** Round-off at a shared face, in mm. */
const CONTACT_EPS = 1e-6;

const BOUND = { bottom: "maxY", top: "minY", left: "minX", right: "maxX" } as const;
const out = (side: Side): 1 | -1 => (side === "bottom" || side === "right" ? 1 : -1);
const flat = (side: Side): boolean => side === "bottom" || side === "top";

/** The circle an arc runs on. A wall's arc and its two faces share the centre. */
const circleKey = ({ center, r }: Pick<Arc, "center" | "r">): string => `${pointKey(center)};${Math.round(r * 1e3)}`;

/**
 * The two corners a run's far end is drawn with. Curved ends are not mitred to the next wall
 * (`geometry/corners.ts`), so each wall keeps a square cap. `wallBand` has moved a straight face out to
 * its cap already. An arc's face stops at the radius, and its cap runs on by half the wall along the tangent.
 */
function capCorners(run: Run): Point[] {
  return [run.faces, run.back!.faces].map((faces, i) => {
    const e = i ? faces[0]! : faces.at(-1)!;
    const p = i ? edgeStart(e) : edgeEnd(e);
    if (e.t === "line" || !(e.arc.r > 0)) return p;
    // Out of the run: along the travel of this direction, against that of the other.
    const t = arcTangentAt(e.arc, p);
    return translated(p, t, ((i ? -1 : 1) * run.wall.thickness) / 2);
  });
}

/**
 * The bays the walls themselves draw on one side (RM-D93), for a room that shows no leg of the facade: the straight
 * facade beside each, by the circles of its arcs and of their faces. `lines` says which arcs are bays and the line
 * they spring from, as it does for a room's arcs ({@link baysAmong}). The facade's face is that of the thickest wall
 * on the line. `linked` is the horizontal pass's, which alone collects it. Two passes, over the straight walls and the arcs.
 */
function baysOf(
  profile: FacadeProfile,
  linked: FacadeProfile["linked"],
  side: Side,
  lines: BayLines,
): Map<string, Facade> {
  const bays = new Map<string, Facade>();
  const halves = new Map<number, number>();
  const at = (line: number) => Math.round(line * 1e3);
  for (const s of profile.segs)
    if (!s.m && (s.shell || linked.has(s.wall))) halves.set(at(s.c0), Math.max(s.half, halves.get(at(s.c0)) ?? 0));
  for (const { arc, half } of profile.curves) {
    const line = lines.get(arcKey(arc))?.[BOUND[side]];
    const thickest = line === undefined ? undefined : halves.get(at(line));
    if (line === undefined || thickest === undefined) continue;
    const facade = { line, half: thickest };
    for (const by of [-half, 0, half]) bays.set(circleKey({ center: arc.center, r: arc.r + by }), facade);
  }
  return bays;
}

/**
 * The bays and corners of the `missed` sides. A room no wider than a bay lies beside neither leg of the facade: its probe
 * finds no wall there, or one that closes the bay off, so the arcs are asked for the facade they spring from.
 * `null` past `limit` readings: then nothing is known of these sides.
 */
function arcSides(
  ir: ResolvedPlan,
  rooms: readonly RRoom[],
  missed: readonly Side[],
  { h, v }: { h: FacadeProfile; v: FacadeProfile },
  chains: readonly Chain[],
  limit: number,
): ArcSides | null {
  const arcs = rooms.length ? h.curves.flatMap((c) => (h.linked.has(c.wall) ? [c.arc] : [])) : [];
  const walled = baysAmong(ir, arcs, limit);
  const lines = bayLines(ir, rooms, limit);
  if (!walled || !lines) return null;
  const profile = (side: Side) => (flat(side) ? h : v);
  const bays = new Map(missed.map((s) => [s, baysOf(profile(s), h.linked, s, walled)]));
  const facadeOf = (arc: Arc, side: Side) => bays.get(side)!.get(circleKey(arc));
  const joints = new Map(chains.map((c) => [c.edges, c.joints]));
  return {
    lines,
    bay: (side) => bays.get(side)!.size > 0,
    face(arc, side) {
      const f = facadeOf(arc, side);
      return f && f.line + out(side) * f.half;
    },
    standing(side, found) {
      const all = bays.get(side)!;
      const { segs } = profile(side);
      const facades = [...new Map([...all.values()].map((b) => [`${b.line};${b.half}`, b])).values()];
      if (facades.length * segs.length > limit) return null;
      const onChord = (g: ProfileSeg) =>
        !g.m && !g.shell && !h.linked.has(g.wall) && facades.some((b) => Math.abs(g.c0 - b.line) <= g.half + b.half);
      if (!all.size || (found && !onChord(found))) return undefined;
      const rest = segs.filter((g) => !onChord(g));
      return rest.length < segs.length ? rest : undefined;
    },
    corners(edges, side) {
      const corners: Point[] = [];
      for (const [run, next] of joints.get(edges) ?? [])
        for (const e of [run.faces.at(-1)!, next.faces[0]!]) {
          if (e.t === "line" || facadeOf(e.arc, side)) continue;
          const mid = e.arc.start + e.arc.sweep / 2;
          const bulge = pointAt(Math.cos(mid), Math.sin(mid));
          if (out(side) * (flat(side) ? bulge.y : bulge.x) < -1e-9)
            for (const r of [run, next.back!]) for (const p of capCorners(r)) corners.push(p);
        }
      return corners;
    },
  };
}

/** What {@link readArcs} takes from `sideGeoms`. */
export interface ArcReading {
  ir: ResolvedPlan;
  ext: Bounds;
  rooms: readonly RRoom[];
  missed: readonly Side[];
  /** The line of a side read from an exterior wall thinner than another on that line: it can close off a bay. */
  chords: ReadonlyMap<Side, number>;
  profiles: { h: FacadeProfile; v: FacadeProfile };
  chains: readonly Chain[];
  /** How many readings one storey may take. */
  limit: number;
  /** Where each side stands, and the point of an arc its witness ends on: `null` where nothing is known. Written here. */
  o: Record<Side, number>;
  contact: Partial<Record<Side, Point | null>>;
  outline: (side: Side, profile: FacadeProfile, probe: null) => number;
  probed: (side: Side) => ProfileSeg | null;
  arcRoomSides: (room: RRoom, bays: BayLines) => Bounds;
}

/**
 * Moves the `chords` sides out to the facade beside the bay that their thin wall closes off (RM9.1084): the thickest
 * exterior wall that meets the bay's chord on the same line. The facade is thicker than the chord, so the outline of
 * the building stands there and not on the chord. A wall across the end of the building closes no bay and stays as
 * read, and so does every side past `limit` readings.
 */
function besideChords({ ir, ext, profiles, limit, o }: ArcReading, chords: ReadonlyMap<Side, number>): void {
  const arcs = profiles.h.curves.filter((c) => c.wall.category === "exterior").map((c) => c.arc);
  const lines = baysAmong(ir, arcs, limit);
  if (!lines?.size) return;
  for (const [side, line] of chords) {
    const along = flat(side) ? "x" : "y";
    const [from, to] = flat(side) ? [ext.minX, ext.maxX] : [ext.minY, ext.maxY];
    const bays = arcs.flatMap((arc) => {
      const at = lines.get(arcKey(arc))?.[BOUND[side]];
      if (at === undefined || Math.abs(at - line) > CONTACT_EPS) return [];
      const lo = Math.min(arc.a[along], arc.b[along]);
      const hi = Math.max(arc.a[along], arc.b[along]);
      return Math.min(hi, to) - Math.max(lo, from) > CONTACT_EPS ? [{ lo, hi }] : [];
    });
    const walls = (flat(side) ? profiles.h : profiles.v).segs.filter((s) => s.shell && !s.m && s.c0 === line);
    if (bays.length * walls.length > limit) continue;
    const read = o[side];
    for (const { lo, hi } of bays) {
      const on = walls.filter((s) => s.lo <= hi + s.half && s.hi >= lo - s.half);
      // The wall the side was read from has to stand in front of this bay, not elsewhere on the line.
      if (!on.some((s) => Math.abs(line + out(side) * s.half - read) <= CONTACT_EPS && s.lo < hi && s.hi > lo))
        continue;
      for (const s of on) o[side] = out(side) * Math.max(out(side) * o[side], out(side) * line + s.half);
    }
  }
}

/** Moves the `missed` sides, whose straight facade is not known to stand beside their arcs, out to what the arcs say. */
export function readArcs(reading: ArcReading): void {
  const { ir, ext, rooms, missed, chords, profiles, chains, limit, o, contact, outline, probed, arcRoomSides } =
    reading;
  if (chords.size) besideChords(reading, chords);
  const { h } = profiles;
  // Without an outline or a run that holds an arc, a missed side stands as read.
  if (!missed.length || !(h.rings.length || chains.length)) return;
  const hasRooms = rooms.length > 0;
  const arcs = arcSides(ir, rooms, missed, profiles, chains, limit);
  if (!arcs) {
    for (const s of missed) contact[s] = null;
    return;
  }
  // The sides where nothing is known of the outline past the limit, whatever is read below.
  const lost: Side[] = [];
  for (const s of missed) {
    const profile = flat(s) ? h : profiles.v;
    const segs = arcs.standing(s, probed(s));
    if (segs) o[s] = outline(s, { ...profile, segs }, null);
    else if (segs === null) lost.push(s);
  }
  // Only rooms on an unresolved boundary can supply it. Reserve the
  // ring/room comparisons and winding reads before doing the work.
  let cost = 0;
  const boundary = rooms.flatMap((r) => {
    const b = roomExtent(r);
    // A room that is the bay itself is measured to the line the bay springs from.
    const sides = missed.filter((s) =>
      [b, ...(arcs.bay(s) ? [arcRoomSides(r, arcs.lines)] : [])].some(
        (x) => Math.abs(x[BOUND[s]] - ext[BOUND[s]]) <= 1e-9,
      ),
    );
    if (!sides.length) return [];
    const edges = roomEdges(r);
    cost += 2 * edges.length;
    return [{ b, sides, edges }];
  });
  let left = limit;
  // Bridges close the winding test only. Only actual arcs supply witnesses.
  const open: EdgeLoop[] = [];
  for (const { edges, closed, straight } of chains) {
    if (!closed) {
      if (hasRooms && !boxesMeet(loopBBox(edges), ext)) continue;
      open.push([...edges]);
      // A lone open arc cannot establish a ring on its own.
      if (!straight) continue;
    }
    edges.push({ t: "line", a: edgeEnd(edges.at(-1)!), b: edgeStart(edges[0]!) });
    h.rings.push(edges);
  }
  for (const edges of h.rings) {
    left -= boundary.length + edges.length * cost;
    if (left < 0) {
      for (const s of missed) contact[s] = null;
      break;
    }
    const sides = new Set(hasRooms ? [] : missed);
    if (hasRooms) {
      const box = loopBBox(edges);
      for (const r of boundary)
        if (
          boxesMeet(r.b, box) &&
          r.edges.some((e) => loopWinding(edges, edgeStart(e)) || loopWinding(edges, edgeMid(e)))
        )
          for (const s of r.sides) sides.add(s);
      if (!sides.size) continue;
    }
    for (const s of sides) {
      const reach = (p: Point) => {
        const at = p[flat(s) ? "y" : "x"];
        if (out(s) * (at - o[s]) <= 1e-9) return;
        o[s] = at;
        contact[s] = p;
      };
      for (const e of edges) {
        if (e.t !== "arc") continue;
        // Beside a bay the straight facade ends the chain, with an ordinary witness (RM-D93).
        const face = arcs.face(e.arc, s);
        if (face === undefined) for (const p of arcExtremes(e.arc)) reach(p);
        else if (out(s) * (face - o[s]) > 1e-9) {
          o[s] = face;
          delete contact[s];
        }
      }
      // Where the outline curves in from this side, the corners at the arc's ends are what stands furthest out.
      for (const p of arcs.corners(edges, s)) reach(p);
    }
  }
  // An open run matters only on sides where it could extend the outline.
  // A bay reaches past its straight legs, and that does not extend the outline.
  for (const s of missed) {
    const far = (e: EdgeLoop[number]) => (e.t === "arc" ? arcs.face(e.arc, s) : undefined) ?? loopBBox([e])[BOUND[s]];
    if (open.some((edges) => edges.some((e) => out(s) * (far(e) - o[s]) > CONTACT_EPS))) contact[s] = null;
  }
  // A window redraws the outside face. A door or a cased opening
  // removes it, so omit a span whose actual witness is in that cut.
  for (const el of ir.elements) {
    if ((el.kind !== "door" && el.kind !== "opening") || !el.host?.arc) continue;
    const arc = el.host.arc;
    for (const s of missed) {
      const p = contact[s];
      if (!p) continue;
      const r = distanceBetween(p, arc.center);
      if (
        Math.abs(r - arc.r) <= el.host.thickness / 2 + CONTACT_EPS &&
        arcContainsRay(spanArc(arcOpeningSpan(arc, el.at, el.width, jambHalf(arc, el.width, el.jambs, r)), r), p)
      )
        contact[s] = null;
    }
  }
  for (const s of lost) contact[s] = null;
}
