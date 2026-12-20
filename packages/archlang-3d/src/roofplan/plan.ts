/**
 * A roof plan of a Scene3D as data (card DS23, `docs/plans/drawing-set/design/roof-plan.md`): what is seen from
 * above of the roofs the plan declares. No style, no annotation and no drawing.
 *
 * Seen from above every declared roof plane is a plan polygon whose height is an affine function of the point, so
 * what hides what is a plan problem (§ 5): a point of a line is hidden when it lies strictly inside another
 * surface's polygon (on its edge is not inside) and that surface stands more than {@link HIDE_UM} higher there.
 * Only the planes of different roofs, and a wall's own top (a wall whose `height` the plan writes) and a plane,
 * are compared; two planes of one roof only share edges. Heights are absolute: the storey's elevation plus the
 * plane's own `z`. A roof without planes (an outline) hides nothing and nothing hides it.
 *
 * Every length is whole micrometres on the Scene3D's axes; heights are on its z (above the lowest storey's floor;
 * ±0 is the drawing's). A position comes from the shape (an edge's stretch, a declared line), never from a box.
 */
import { MAX_VIEW_LOOKS } from "../section/draw.js";
import type { Level, Pt, Roof, RoofDatumSource, RoofEdge, Scene3D, Um } from "../scene3d/types.js";
import {
  type Box,
  boxesMeet,
  boxOf,
  cutsOf,
  type Height,
  heightAt,
  heightOf,
  insideSpans,
  MIN_PIECE_UM,
  pointAt,
  rest,
  type Span,
  sideOf,
  signedArea2,
  unionOf,
} from "./geometry.js";

/** How much higher (µm) a surface must stand over a point to hide it (§ 5); two flush roofs hide nothing. */
export const HIDE_UM = 1;

/** A roof: its storey (`Level.level`), its place among that storey's `roofs`, and its id (two storeys may share one). */
export interface RoofRef {
  level: number;
  roof: number;
  id: string;
}
/** A wall whose own `height` the plan writes: its storey and id. */
export interface WallRef {
  level: number;
  id: string;
}

/** What a visible stretch of a roof plane's edge is (§ 4): its outline (`eave`, `verge`, `high`, `wall`) or a ridge. */
export type RoofLineKind = "eave" | "verge" | "high" | "wall" | "ridge";

/** A visible stretch of a declared plane's edge (edge `edge` of plane `plane`), with its height at each end. */
export interface RoofLine {
  kind: RoofLineKind;
  roof: RoofRef;
  plane: number;
  edge: number;
  a: Pt;
  b: Pt;
  za: Um;
  zb: Um;
}

/** An edge two planes of one roof share that this plan does not draw: an `edges` roof's (card DS23's third step). */
export interface JoinNotDrawn {
  roof: RoofRef;
  plane: number;
  edge: number;
  /** `ridge` when its two ends are level, else `hip`. */
  kind: "ridge" | "hip";
  a: Pt;
  b: Pt;
}

/** The fall of one visible plane (§ 4.3): its pitch, worked out from the plane, and where its arrow goes. */
export interface RoofFace {
  roof: RoofRef;
  plane: number;
  /** `atan(|∇z|)` in degrees, to one decimal. */
  pitch: number;
  /** `|∇z|`, the rise per unit of run. */
  slope: number;
  /** The uphill direction in plan, a unit vector; absent on a level plane. */
  up?: [number, number];
  /**
   * The arrow, pointing downhill: its head the middle of the longest visible stretch of the plane's eaves, its tail
   * up the slope from it by half of `reach`, the plane's depth along that line that is seen. A drawing may shorten
   * it from the tail; both ends lie on the visible part of this plane.
   */
  arrow?: { head: Pt; tail: Pt; reach: Um };
  /** Why there is no arrow: a level plane, no stretch of eaves seen, or no depth seen past it. */
  noArrow?: "level" | "no-eaves-seen" | "no-depth-seen";
}

/** A height to write (§ 4.4), on the Scene3D's z, at a point of the line it belongs to. */
export interface LevelMark {
  kind: "ridge" | "eaves" | "high" | "wall-top";
  z: Um;
  at: Pt;
  roof?: RoofRef;
  plane?: number;
  wall?: WallRef;
  /** The eaves' `datum.source` (`wall-face`: the author's `eaves`, measured at the outer wall face). */
  source?: RoofDatumSource;
}

/** A stretch of the building's outer wall face (§ 4.5): `under` a roof (dashed) or with no roof written over it. */
export interface WallFaceLine {
  a: Pt;
  b: Pt;
  under: boolean;
}
/** A visible stretch of the top of a wall that stands through the roofs (§ 4.6). */
export interface WallTopLine {
  wall: WallRef;
  a: Pt;
  b: Pt;
  z: Um;
}
/** An edge of a roof that declares no planes: its outline, drawn whole. */
export interface OutlineLine {
  roof: RoofRef;
  edge: number;
  a: Pt;
  b: Pt;
}

/** Two roofs with planes whose outlines overlap: where (a box of the overlap), and which hides some of the other. */
export interface RoofMeeting {
  roofs: [RoofRef, RoofRef];
  box: Box;
  above: "first" | "second" | "both" | "neither";
}

export interface RoofPlan {
  lines: RoofLine[];
  joinsNotDrawn: JoinNotDrawn[];
  faces: RoofFace[];
  marks: LevelMark[];
  wallFaces: WallFaceLine[];
  wallTops: WallTopLine[];
  outlines: OutlineLine[];
  /** Roofs with planes of which nothing is seen, each with the roofs that hide some of it. */
  hidden: Array<{ roof: RoofRef; by: RoofRef[] }>;
  meetings: RoofMeeting[];
  /** Roofs that declare no planes: outline only. */
  outlineOnly: RoofRef[];
  /** Some of the outer wall face lies under no roof. */
  noRoofWritten: boolean;
  /** What the plan cost, in looks (§ 8), counted before any stretch was worked out. */
  looks: number;
}
export interface RoofPlanTooLarge {
  tooLarge: true;
  looks: number;
  limit: number;
}

/** A surface that can hide: a declared plane, or the top of a wall with its own height. */
interface Hider {
  /** Its place among the hiders: of two level lines that are one in plan, the first is drawn. */
  order: number;
  /** Its roof's place in `roofs` (planes), absent for a wall top. */
  roof?: number;
  plane?: number;
  wall?: WallRef;
  /** Outer ring first; a wall top's holes after it. */
  rings: Pt[][];
  height: Height;
  /** Its rings' box, a plane's with its declared line in it. */
  box: Box;
  /** For a plane: its heights at its ring's vertices, its edge words and its declared datum, heights absolute. */
  z?: Um[];
  edges?: RoofEdge[];
  datum?: { z: Um; line?: [Pt, Pt]; source: RoofDatumSource };
}

interface RoofSlot {
  ref: RoofRef;
  roof: Roof;
  level: Level;
}

const ringLength = (h: { rings: Pt[][] }): number => h.rings.reduce((s, r) => s + r.length, 0);
/**
 * What testing one segment against rings of `n` edges in all costs: `n` to find where it crosses them, and at most
 * `2n + 1` stretches, each placed against the `n` edges.
 */
const segmentCost = (n: number): number => n + (2 * n + 1) * n;
/** The same where a stretch may also be laid along an edge it shares, against the `n` edges once more. */
const sharedCost = (n: number): number => n + (2 * n + 1) * 2 * n;

const comparable = (a: Hider, b: Hider): boolean =>
  a !== b &&
  (a.wall !== undefined || b.wall !== undefined ? a.wall === undefined || b.wall === undefined : a.roof !== b.roof);

function slotsOf(scene: Scene3D): RoofSlot[] {
  return scene.levels.flatMap((level) =>
    level.roofs.map((roof, i) => ({ ref: { level: level.level, roof: i, id: roof.id }, roof, level })),
  );
}

function hidersOf(scene: Scene3D, slots: readonly RoofSlot[]): Hider[] {
  const out: Hider[] = [];
  slots.forEach((s, k) => {
    (s.roof.planes ?? []).forEach((p, j) => {
      const z = p.z.map((v) => v + s.level.elevation);
      const height = heightOf(p.ring, z);
      if (!height) return;
      const line = p.datum?.line;
      out.push({
        order: out.length,
        roof: k,
        plane: j,
        rings: [p.ring],
        height,
        box: boxOf(line ? [p.ring, line] : [p.ring]),
        z,
        edges: p.edges,
        ...(p.datum ? { datum: { ...p.datum, z: p.datum.z + s.level.elevation } } : {}),
      });
    });
  });
  for (const level of scene.levels)
    for (const w of level.walls) {
      if (!w.heightAuthored) continue;
      for (const f of w.footprint) {
        const rings = [f.outer, ...(f.holes ?? [])];
        out.push({
          order: out.length,
          wall: { level: level.level, id: w.id },
          rings,
          height: { gx: 0, gy: 0, c: level.elevation + w.height },
          box: boxOf(rings),
        });
      }
    }
  return out;
}

/** The building's outer wall rings, every storey's, in storey order. */
const footprintsOf = (scene: Scene3D): Pt[][] => scene.levels.flatMap((l) => l.footprint);

/** The ring tested against a wall-face ring: another footprint, a roof's outline, or a wall top's ring. */
interface FaceCandidates {
  others: number[];
  roofs: number[];
  tops: Pt[][];
}

/**
 * What the roof plan costs (§ 8), before any stretch is worked out: every box compared, then, for each pair whose
 * boxes meet, each segment tested against the other's rings ({@link segmentCost}). When the boxes alone are past
 * `limit`, it stops there and compares none.
 */
function looksOf(
  hiders: readonly Hider[],
  faces: readonly Pt[][],
  slots: readonly RoofSlot[],
  limit: number,
): { looks: number; cand: number[][]; faceCand: FaceCandidates[]; meet: Array<[number, number]> } {
  const tops = hiders.filter((h) => h.wall).flatMap((h) => h.rings);
  const planed = slots.flatMap((s, k) => (s.roof.planes ? [k] : []));
  const P = hiders.length;
  const G = faces.length;
  let looks = P * (P - 1) + G * (G - 1 + slots.length + tops.length) + (planed.length * (planed.length - 1)) / 2;
  const cand: number[][] = [];
  const faceCand: FaceCandidates[] = [];
  const meet: Array<[number, number]> = [];
  if (looks > limit) return { looks, cand, faceCand, meet };
  hiders.forEach((a) => {
    const mine = hiders.flatMap((b, j) => (comparable(a, b) && boxesMeet(a.box, b.box) ? [j] : []));
    cand.push(mine);
    // Its edges, and a plane's declared line and arrow, each against every candidate; the arrow against its own ring.
    const subjects = ringLength(a) + (a.wall ? 0 : 2);
    for (const j of mine) looks += subjects * segmentCost(ringLength(hiders[j] as Hider));
    if (!a.wall) looks += segmentCost((a.rings[0] as Pt[]).length);
  });
  const roofBoxes = slots.map((s) => boxOf([s.roof.ring]));
  const topBoxes = tops.map((r) => boxOf([r]));
  faces.forEach((ring, i) => {
    const box = boxOf([ring]);
    const c: FaceCandidates = {
      others: faces.flatMap((r, j) => (j !== i && boxesMeet(box, boxOf([r])) ? [j] : [])),
      roofs: slots.flatMap((_, k) => (boxesMeet(box, roofBoxes[k] as Box) ? [k] : [])),
      tops: tops.filter((_, k) => boxesMeet(box, topBoxes[k] as Box)),
    };
    faceCand.push(c);
    const S =
      c.others.reduce((s, j) => s + (faces[j] as Pt[]).length, 0) +
      c.roofs.reduce((s, k) => s + (slots[k] as RoofSlot).roof.ring.length, 0) +
      c.tops.reduce((s, r) => s + r.length, 0);
    looks += ring.length * sharedCost(S);
  });
  for (let x = 0; x < planed.length; x++)
    for (let y = x + 1; y < planed.length; y++) {
      const [i, j] = [planed[x] as number, planed[y] as number];
      if (!boxesMeet(roofBoxes[i] as Box, roofBoxes[j] as Box)) continue;
      meet.push([i, j]);
      const [ri, rj] = [(slots[i] as RoofSlot).roof.ring, (slots[j] as RoofSlot).roof.ring];
      looks += ri.length * sharedCost(rj.length) + rj.length * sharedCost(ri.length);
    }
  return { looks, cand, faceCand, meet };
}

/** The roof plan's cost in looks (§ 8), the count a drawing is refused on; past `limit` on its boxes alone, the boxes' count. */
export function roofPlanLooks(scene: Scene3D, limit = Number.POSITIVE_INFINITY): number {
  const slots = slotsOf(scene);
  return looksOf(hidersOf(scene, slots), footprintsOf(scene), slots, limit).looks;
}

/**
 * The stretches of `a`→`b` strictly inside `h` (its rings a polygon with holes, outer first), and those that run
 * along one of its edges.
 */
function against(a: Pt, b: Pt, h: Hider): { inside: Span[]; along: Span[] } {
  const ts =
    h.rings.length === 1
      ? cutsOf(a, b, h.rings[0] as Pt[])
      : [...new Set(h.rings.flatMap((r) => cutsOf(a, b, r)))].sort((x, y) => x - y);
  const inside: Span[] = [];
  const along: Span[] = [];
  const add = (out: Span[], t0: number, t1: number): void => {
    const last = out[out.length - 1];
    if (last && last[1] === t0) last[1] = t1;
    else out.push([t0, t1]);
  };
  for (let k = 0; k + 1 < ts.length; k++) {
    const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
    const m = (t0 + t1) / 2;
    const [x, y] = [a[0] + m * (b[0] - a[0]), a[1] + m * (b[1] - a[1])];
    const sides = h.rings.map((r) => sideOf(r, x, y));
    if (sides.some((s) => s === 0)) add(along, t0, t1);
    else if (sides[0] === 1 && sides.slice(1).every((s) => s === -1)) add(inside, t0, t1);
  }
  return { inside, along };
}

/** Where along `a`→`b` (heights `za`, `zb`) surface `h` stands more than `by` higher: one stretch or none. */
function higherSpan(a: Pt, b: Pt, za: number, zb: number, h: Height, by: number): Span | undefined {
  const f0 = heightAt(h, a[0], a[1]) - za - by;
  const f1 = heightAt(h, b[0], b[1]) - zb - by;
  if (f0 > 0 && f1 > 0) return [0, 1];
  if (f0 <= 0 && f1 <= 0) return undefined;
  const t = f0 / (f0 - f1);
  return f0 > 0 ? [0, t] : [t, 1];
}

const meet = (spans: readonly Span[], up: Span | undefined, out: Span[]): boolean => {
  let any = false;
  if (!up) return any;
  for (const [t0, t1] of spans) {
    const [s0, s1] = [Math.max(t0, up[0]), Math.min(t1, up[1])];
    if (s1 > s0) {
      out.push([s0, s1]);
      any = true;
    }
  }
  return any;
};

/**
 * The stretches of a segment of surface `self` hidden by the candidates, and which of them hid any. Inside a
 * candidate, it hides where it stands more than {@link HIDE_UM} higher. Along a candidate's edge the two lines are
 * one line in plan, drawn once (§ 4.1, § 5): the higher keeps it, and where they are level within
 * {@link HIDE_UM}, the first surface.
 */
function hiddenOf(
  a: Pt,
  b: Pt,
  za: number,
  zb: number,
  self: Hider,
  by: readonly Hider[],
): { spans: Span[]; hit: Hider[] } {
  const spans: Span[] = [];
  const hit: Hider[] = [];
  for (const h of by) {
    const { inside, along } = against(a, b, h);
    const under = meet(inside, higherSpan(a, b, za, zb, h.height, HIDE_UM), spans);
    const beside = meet(along, higherSpan(a, b, za, zb, h.height, h.order < self.order ? -HIDE_UM : HIDE_UM), spans);
    if (under || beside) hit.push(h);
  }
  return { spans: unionOf(spans), hit };
}

const lengthOf = (a: Pt, b: Pt): number => Math.hypot(b[0] - a[0], b[1] - a[1]);

/** The stretches of `a`→`b` left seen, as parameters, each at least {@link MIN_PIECE_UM} long. */
function seenOf(a: Pt, b: Pt, hidden: readonly Span[]): Span[] {
  const len = lengthOf(a, b);
  return len > 0 ? rest(hidden, MIN_PIECE_UM / len) : [];
}

/** The middle of the longest stretch, in whole micrometres; `undefined` when there is none. */
function middleOfLongest(a: Pt, b: Pt, seen: readonly Span[]): Pt | undefined {
  let best: Span | undefined;
  for (const s of seen) if (!best || s[1] - s[0] > best[1] - best[0]) best = s;
  return best ? pointAt(a, b, (best[0] + best[1]) / 2) : undefined;
}

const zAlong = (za: number, zb: number, t: number): Um =>
  t === 0 ? za : t === 1 ? zb : Math.round(za + t * (zb - za));

/** The degrees of a slope, to one decimal. */
const pitchOf = (slope: number): number => Math.round(((Math.atan(slope) * 180) / Math.PI) * 10) / 10;

/** The roof plan of `scene`, or the count that refuses it when it is past `limit` (nothing is worked out then). */
export function roofPlan(scene: Scene3D, limit = MAX_VIEW_LOOKS): RoofPlan | RoofPlanTooLarge {
  const slots = slotsOf(scene);
  const hiders = hidersOf(scene, slots);
  const faces = footprintsOf(scene);
  const counted = looksOf(hiders, faces, slots, limit);
  if (counted.looks > limit) return { tooLarge: true, looks: counted.looks, limit };
  const { cand, faceCand, meet } = counted;

  const lines: RoofLine[] = [];
  const joinsNotDrawn: JoinNotDrawn[] = [];
  const roofFaces: RoofFace[] = [];
  const marks: LevelMark[] = [];
  const wallTops: WallTopLine[] = [];
  /** `hits[i]`: the roofs that hid some of roof `i`'s lines. */
  const hits = slots.map(() => new Set<number>());
  const seenAny = slots.map(() => false);

  hiders.forEach((h, i) => {
    const by = (cand[i] as number[]).map((j) => hiders[j] as Hider);
    if (h.wall) {
      // A wall's top: each of its rings' edges, level at its top.
      const z = h.height.c;
      let best: { at: Pt; len: number } | undefined;
      for (const ring of h.rings)
        ring.forEach((a, e) => {
          const b = ring[(e + 1) % ring.length] as Pt;
          const seen = seenOf(a, b, hiddenOf(a, b, z, z, h, by).spans);
          for (const [t0, t1] of seen) {
            wallTops.push({ wall: h.wall as WallRef, a: pointAt(a, b, t0), b: pointAt(a, b, t1), z });
            const len = (t1 - t0) * lengthOf(a, b);
            if (!best || len > best.len) best = { at: pointAt(a, b, (t0 + t1) / 2), len };
          }
        });
      if (best) marks.push({ kind: "wall-top", z, at: best.at, wall: h.wall });
      return;
    }
    const k = h.roof as number;
    const slot = slots[k] as RoofSlot;
    const ring = h.rings[0] as Pt[];
    const z = h.z as Um[];
    const words = h.edges as RoofEdge[];
    let planeSeen = false;
    let eaves: { at: Pt; len: number } | undefined;
    ring.forEach((a, e) => {
      const b = ring[(e + 1) % ring.length] as Pt;
      const [za, zb] = [z[e] as number, z[(e + 1) % ring.length] as number];
      const { spans, hit } = hiddenOf(a, b, za, zb, h, by);
      for (const x of hit) if (x.roof !== undefined) hits[k]?.add(x.roof);
      const seen = seenOf(a, b, spans);
      if (seen.length > 0) planeSeen = true;
      const word = words[e] as RoofEdge;
      if (word === "eave")
        for (const [t0, t1] of seen) {
          const len = (t1 - t0) * lengthOf(a, b);
          if (!eaves || len > eaves.len) eaves = { at: pointAt(a, b, (t0 + t1) / 2), len };
        }
      // An edge two planes share is drawn once, from the first of them.
      if (word === "join" && twinBefore(slot.roof, h.plane as number, a, b)) return;
      const kind: RoofLineKind | "hip" = word === "join" ? (za === zb ? "ridge" : "hip") : word;
      if (word === "join" && (slot.roof.form === "edges" || kind === "hip")) {
        joinsNotDrawn.push({ roof: slot.ref, plane: h.plane as number, edge: e, kind: kind as "ridge" | "hip", a, b });
        return;
      }
      for (const [t0, t1] of seen)
        lines.push({
          kind: kind as RoofLineKind,
          roof: slot.ref,
          plane: h.plane as number,
          edge: e,
          a: pointAt(a, b, t0),
          b: pointAt(a, b, t1),
          za: zAlong(za, zb, t0),
          zb: zAlong(za, zb, t1),
        });
      if (kind === "ridge" || kind === "high") {
        const at = middleOfLongest(a, b, seen);
        if (at) marks.push({ kind, z: za, at, roof: slot.ref, plane: h.plane as number });
      }
    });
    if (!planeSeen) return;
    seenAny[k] = true;
    // The eaves' height where the plan states it, at the middle of the longest stretch of its line that is seen.
    const d = h.datum;
    if (d?.line) {
      const [a, b] = d.line;
      const at = middleOfLongest(a, b, seenOf(a, b, hiddenOf(a, b, d.z, d.z, h, by).spans));
      if (at) marks.push({ kind: "eaves", z: d.z, at, roof: slot.ref, plane: h.plane as number, source: d.source });
    }
    roofFaces.push(faceOf(h, slot.ref, eaves?.at, by));
  });

  const hidden = slots.flatMap((s, k) =>
    s.roof.planes && !seenAny[k]
      ? [
          {
            roof: s.ref,
            by: [...(hits[k] as Set<number>)].sort((x, y) => x - y).map((j) => (slots[j] as RoofSlot).ref),
          },
        ]
      : [],
  );
  const meetings = meet.flatMap(([i, j]): RoofMeeting[] => {
    const box = overlapBox((slots[i] as RoofSlot).roof.ring, (slots[j] as RoofSlot).roof.ring);
    if (!box) return [];
    const [iHidesJ, jHidesI] = [hits[j]?.has(i) ?? false, hits[i]?.has(j) ?? false];
    const above = iHidesJ && jHidesI ? "both" : iHidesJ ? "first" : jHidesI ? "second" : "neither";
    return [{ roofs: [(slots[i] as RoofSlot).ref, (slots[j] as RoofSlot).ref], box, above }];
  });
  const outlines: OutlineLine[] = [];
  const outlineOnly: RoofRef[] = [];
  for (const s of slots) {
    if (s.roof.planes) continue;
    outlineOnly.push(s.ref);
    s.roof.ring.forEach((a, e) => {
      outlines.push({ roof: s.ref, edge: e, a, b: s.roof.ring[(e + 1) % s.roof.ring.length] as Pt });
    });
  }
  const wallFaces = wallFacesOf(faces, faceCand, slots);
  return {
    lines,
    joinsNotDrawn,
    faces: roofFaces,
    marks,
    wallFaces,
    wallTops,
    outlines,
    hidden,
    meetings,
    outlineOnly,
    noRoofWritten: wallFaces.some((f) => !f.under),
    looks: counted.looks,
  };
}

/** Whether an earlier plane of the roof has the edge `a`–`b` too (either way round). */
function twinBefore(roof: Roof, plane: number, a: Pt, b: Pt): boolean {
  const same = (p: Pt, q: Pt): boolean => p[0] === q[0] && p[1] === q[1];
  return (roof.planes ?? []).slice(0, plane).some((p) =>
    p.ring.some((c, i) => {
      const d = p.ring[(i + 1) % p.ring.length] as Pt;
      return (same(c, a) && same(d, b)) || (same(c, b) && same(d, a));
    }),
  );
}

/** A plane's pitch, worked out from the plane, and its arrow from the middle of its longest visible eaves. */
function faceOf(h: Hider, roof: RoofRef, eaves: Pt | undefined, by: readonly Hider[]): RoofFace {
  const { gx, gy } = h.height;
  const slope = Math.hypot(gx, gy);
  const face: RoofFace = { roof, plane: h.plane as number, pitch: pitchOf(slope), slope };
  if (slope === 0) return { ...face, noArrow: "level" };
  const up: [number, number] = [gx / slope, gy / slope];
  face.up = up;
  if (!eaves) return { ...face, noArrow: "no-eaves-seen" };
  // Up the slope from the eaves, as far as the plane goes before it first leaves it, and as far as that is seen.
  const ring = h.rings[0] as Pt[];
  const [x0, y0, x1, y1] = boxOf([ring]);
  const far = Math.hypot(x1 - x0, y1 - y0) + 1;
  const end: Pt = [Math.round(eaves[0] + up[0] * far), Math.round(eaves[1] + up[1] * far)];
  const first = insideSpans(eaves, end, ring)[0];
  if (!first || first[0] * far > MIN_PIECE_UM) return { ...face, noArrow: "no-depth-seen" };
  const out = pointAt(eaves, end, first[1]);
  const zOf = (p: Pt): number => heightAt(h.height, p[0], p[1]);
  const seen = seenOf(eaves, out, hiddenOf(eaves, out, zOf(eaves), zOf(out), h, by).spans)[0];
  if (!seen || seen[0] > 0) return { ...face, noArrow: "no-depth-seen" };
  const reach = Math.round(seen[1] * lengthOf(eaves, out));
  return { ...face, arrow: { head: eaves, tail: pointAt(eaves, out, seen[1] / 2), reach } };
}

/** Whether a stretch of ring `ring`'s edge `p`→`q` at `m` is shared with an edge of `other` whose inside is on the same side. */
function sharedSide(
  ring: readonly Pt[],
  p: Pt,
  q: Pt,
  other: readonly Pt[],
  m: [number, number],
): "same" | "opposite" | "none" {
  const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
  const sa = Math.sign(signedArea2(ring));
  const sb = Math.sign(signedArea2(other));
  for (let i = 0; i < other.length; i++) {
    const c = other[i] as Pt;
    const d = other[(i + 1) % other.length] as Pt;
    const [ex, ey] = [d[0] - c[0], d[1] - c[1]];
    if (dx * ey - dy * ex !== 0) continue;
    if (sideOf([c, d, c], m[0], m[1]) !== 0) continue;
    return (dx * ex + dy * ey) * sa * sb > 0 ? "same" : "opposite";
  }
  return "none";
}

/**
 * The building's outer wall face (§ 4.5): the outer edge of every storey's wall rings taken together. A stretch of a
 * ring inside another is left out; one it shares with another is drawn once, by the first, or not at all where
 * their insides are on its two sides. A stretch on a wall top's ring is the top's. It is `under` a roof where it lies
 * strictly inside any roof's outline, planes or not.
 */
function wallFacesOf(
  faces: readonly Pt[][],
  faceCand: readonly FaceCandidates[],
  slots: readonly RoofSlot[],
): WallFaceLine[] {
  const out: WallFaceLine[] = [];
  faces.forEach((ring, i) => {
    const c = faceCand[i] as FaceCandidates;
    const roofs = c.roofs.map((k) => (slots[k] as RoofSlot).roof.ring);
    const near = c.tops;
    ring.forEach((p, e) => {
      const q = ring[(e + 1) % ring.length] as Pt;
      const ts = [
        ...new Set([...c.others.map((j) => faces[j] as Pt[]), ...roofs, ...near].flatMap((r) => cutsOf(p, q, r))),
      ].sort((x, y) => x - y);
      const len = lengthOf(p, q);
      let open: { t0: number; t1: number; under: boolean } | undefined;
      const close = (): void => {
        if (open && (open.t1 - open.t0) * len >= MIN_PIECE_UM)
          out.push({ a: pointAt(p, q, open.t0), b: pointAt(p, q, open.t1), under: open.under });
        open = undefined;
      };
      for (let k = 0; k + 1 < ts.length; k++) {
        const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
        const tm = (t0 + t1) / 2;
        const m: [number, number] = [p[0] + tm * (q[0] - p[0]), p[1] + tm * (q[1] - p[1])];
        const kept =
          c.others.every((j) => {
            const other = faces[j] as Pt[];
            const side = sideOf(other, m[0], m[1]);
            if (side === 1) return false;
            if (side === -1) return true;
            const shared = sharedSide(ring, p, q, other, m);
            return shared === "none" || (shared === "same" && j > i);
          }) && near.every((r) => sideOf(r, m[0], m[1]) !== 0);
        if (!kept) {
          close();
          continue;
        }
        const under = roofs.some((r) => sideOf(r, m[0], m[1]) === 1);
        if (open && open.under === under && open.t1 === t0) open.t1 = t1;
        else {
          close();
          open = { t0, t1, under };
        }
      }
      close();
    });
  });
  return out;
}

/** A box of where two outlines overlap (their insides share area), or `undefined` when they do not. */
function overlapBox(a: readonly Pt[], b: readonly Pt[]): Box | undefined {
  const points: Pt[] = [];
  let shares = false;
  for (const [ring, other] of [
    [a, b],
    [b, a],
  ] as const)
    ring.forEach((p, e) => {
      const q = ring[(e + 1) % ring.length] as Pt;
      const ts = cutsOf(p, q, other);
      for (let k = 0; k + 1 < ts.length; k++) {
        const [t0, t1] = [ts[k] as number, ts[k + 1] as number];
        const tm = (t0 + t1) / 2;
        const m: [number, number] = [p[0] + tm * (q[0] - p[0]), p[1] + tm * (q[1] - p[1])];
        const side = sideOf(other, m[0], m[1]);
        // Inside the other, or along its edge with both insides on one side: the two share area there.
        if (side === 1 || (side === 0 && sharedSide(ring, p, q, other, m) === "same")) {
          shares = true;
          points.push(pointAt(p, q, t0), pointAt(p, q, t1));
        }
      }
    });
  return shares ? boxOf([points]) : undefined;
}
