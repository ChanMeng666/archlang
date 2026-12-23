/**
 * The core's declared roof planes as Scene3D records (card RM9.77;
 * `docs/plans/product-roadmap/design/pitched-roofs-3d-preview.md`, decided by RM-D197). A roof that
 * declares its planes (`roof … ridge`, `rise` or `edges`) arrives with `RRoof.surfaces`, the core's
 * own planes: each `roof` one is carried over vertex by vertex, rounded once to micrometres and never
 * moved, so two planes that share a ridge or a hip in the core share it here. A pitch is never
 * inferred (R1): a roof without planes stays the flat one. A `ceiling` surface is the interior
 * lining, which the preview does not show (R4); its absence is ledgered.
 *
 * Where a wing's roof meets the main one (card RM9.314) the planes are the core's joined ones (`roofValleys`):
 * the wing's run on to the valleys and the main roof is open between them. No line is worked out here.
 */
import type { RoofSeam, RoofValleys, RRoof, RWall } from "@chanmeng666/archlang";
import { um, umPoint } from "../units.js";
import type { Assumption, Roof, RoofDatum, RoofEdge, RoofPlane, Source } from "./types.js";

/** How near (mm) a plane's edge lies to an outline edge to be it: the core computes both from the same numbers. */
const NEAR_MM = 0.01;

interface P {
  x: number;
  y: number;
}
type Surface = NonNullable<RRoof["surfaces"]>[number];

const distanceToSegment = (p: P, a: P, b: P): number => {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = dx * dx + dy * dy;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2)) : 0;
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
};

/**
 * The outline edge that the plane edge a–b lies on, or -1. Usually both its ends lie on one. The core
 * joins outline edges that run on in one line (a straight wall written with a point in its middle), so a
 * plane's edge may also cover several: then they cover all of its length, and the one over its middle answers.
 */
function outlineEdge(a: P, b: P, ring: readonly P[]): number {
  const next = (k: number): P => ring[(k + 1) % ring.length] as P;
  const one = ring.findIndex(
    (p, k) => distanceToSegment(a, p, next(k)) <= NEAR_MM && distanceToSegment(b, p, next(k)) <= NEAR_MM,
  );
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (one >= 0 || len <= NEAR_MM) return one;
  const along = (p: P): number => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len;
  const off = (p: P): number => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len;
  let covered = 0;
  let middle = -1;
  ring.forEach((p, k) => {
    const q = next(k);
    if (off(p) > NEAR_MM || off(q) > NEAR_MM) return;
    const from = Math.max(0, Math.min(along(p), along(q)));
    const to = Math.min(len, Math.max(along(p), along(q)));
    if (to <= from) return;
    covered += to - from;
    if (middle < 0 && from <= len / 2 && len / 2 <= to) middle = k;
  });
  return covered >= len - 2 * NEAR_MM ? middle : -1;
}

const onSeam = (a: P, b: P, seams: readonly RoofSeam[]): boolean =>
  seams.some(({ line: [p, q] }) => distanceToSegment(a, p, q) <= NEAR_MM && distanceToSegment(b, p, q) <= NEAR_MM);

/** The outline edge that a joined wing's edge `a`-`b` runs on from, past the outline's end, or -1. */
function prolongedEdge(a: P, b: P, ring: readonly P[]): number {
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (len <= NEAR_MM) return -1;
  const off = (p: P): number => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len;
  const along = (p: P): number => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len;
  return ring.findIndex((p, k) => {
    const q = ring[(k + 1) % ring.length] as P;
    if (off(p) > NEAR_MM || off(q) > NEAR_MM) return false;
    return Math.min(len, Math.max(along(p), along(q))) - Math.max(0, Math.min(along(p), along(q))) > NEAR_MM;
  });
}

/**
 * What the edge from vertex `i` to the next is. With `edges`, the word the plan writes on the outline
 * edge it lies on; else read off the plane: a level edge at its foot is the `eave`, a level one above
 * it `high` (a mono-pitch's upper side), a sloping one a `verge`. An edge the plane shares with
 * another (a ridge or a hip) is a `join`: it lies on no outline edge. On a roof in a meeting the seams come first.
 */
function edgeOf(s: Surface, i: number, r: RRoof, met: Seams | undefined): RoofEdge {
  const n = s.ring.length;
  const j = (i + 1) % n;
  const [a, b] = [s.ring[i] as P, s.ring[j] as P];
  if (met && onSeam(a, b, met.valleys)) return "valley";
  if (met && onSeam(a, b, met.cheeks)) return "cheek";
  const at = outlineEdge(a, b, r.ring);
  const on = at < 0 && met ? prolongedEdge(a, b, r.ring) : at;
  if (on < 0) return "join";
  const word = r.edges?.[on];
  if (word) return word;
  const [za, zb] = [s.z[i] as number, s.z[j] as number];
  if (Math.abs(za - zb) > NEAR_MM) return "verge";
  return za - Math.min(...s.z) > NEAR_MM ? "high" : "eave";
}

/** The seams of one roof's meetings: its valleys, and as the main roof its cheeks. */
interface Seams {
  valleys: RoofSeam[];
  cheeks: RoofSeam[];
}

function planeOf(s: Surface, r: RRoof, met: Seams | undefined): RoofPlane | undefined {
  const at = s.ring.map(umPoint);
  // Two vertices that round to one micrometre point are one: the edge between them has no length.
  const keep = at.flatMap((p, i) => {
    const q = at[(i + 1) % at.length] as readonly [number, number];
    return p[0] === q[0] && p[1] === q[1] ? [] : [i];
  });
  if (keep.length < 3) return undefined;
  const plane: RoofPlane = {
    ring: keep.map((i) => at[i] as [number, number]),
    z: keep.map((i) => um(s.z[i] as number)),
    edges: keep.map((i) => edgeOf(s, i, r, met)),
  };
  const datum = datumOf(s);
  if (datum) plane.datum = datum;
  return plane;
}

/** The core's stated height of a plane and the line it stands on, in micrometres; `source` as the core names it. */
function datumOf(s: Surface): RoofDatum | undefined {
  // `datum` and `source` are required on the core's type; a core that wrote neither gives none here.
  const d = (s as Partial<Surface>).datum;
  if (!d || typeof d.z !== "number" || typeof s.source !== "string") return undefined;
  return d.line
    ? { z: um(d.z), line: [umPoint(d.line[0]), umPoint(d.line[1])], source: s.source }
    : { z: um(d.z), source: s.source };
}

/** A closed ring's edges as unit directions and outward offsets, straight runs joined; wound one way. */
function facesOf(ring: readonly P[]): Array<{ p: P; d: P }> {
  const area = ring.reduce((s, a, i) => {
    const b = ring[(i + 1) % ring.length] as P;
    return s + a.x * b.y - b.x * a.y;
  }, 0);
  const pts = area < 0 ? [...ring].reverse() : ring;
  const faces = pts.flatMap((p, i) => {
    const q = pts[(i + 1) % pts.length] as P;
    const len = Math.hypot(q.x - p.x, q.y - p.y);
    return len > NEAR_MM ? [{ p, d: { x: (q.x - p.x) / len, y: (q.y - p.y) / len } }] : [];
  });
  return faces.filter((f, i) => !sameWay(f.d, (faces[(i + faces.length - 1) % faces.length] as { d: P }).d));
}

const sameWay = (a: P, b: P): boolean => Math.abs(a.x * b.y - a.y * b.x) < 1e-6 && a.x * b.x + a.y * b.y > 0;

/** How far outside `wall`'s faces `roof`'s lie, when it is one distance all the way round; else `undefined`. */
function gapRound(roof: ReturnType<typeof facesOf>, wall: ReturnType<typeof facesOf>): number | undefined {
  const n = roof.length;
  if (n < 3 || wall.length !== n) return undefined;
  for (let s = 0; s < n; s++) {
    let gap: number | undefined;
    let fits = true;
    for (let k = 0; k < n && fits; k++) {
      const a = roof[k] as { p: P; d: P };
      const b = wall[(k + s) % n] as { p: P; d: P };
      // Counter-clockwise in plan numbers: the outside is to the right of each edge.
      const at = (a.p.x - b.p.x) * b.d.y - (a.p.y - b.p.y) * b.d.x;
      gap ??= at;
      fits = sameWay(a.d, b.d) && at >= -NEAR_MM && Math.abs(at - gap) <= NEAR_MM;
    }
    if (fits) return gap;
  }
  return undefined;
}

/**
 * The closed wall a flat roof's outline (card RM9.417), or a joined wing's, is offset from. The core keeps the wall a `roof
 * overhang` names to itself, so it is read off the two rings, which the core makes parallel; of two walls
 * the outline is parallel to (one inside the other) it is the nearer.
 */
export function wallUnder(r: RRoof, walls: readonly RWall[]): string | undefined {
  const outline = facesOf(r.ring);
  let best: { id: string; gap: number } | undefined;
  for (const w of walls) {
    if (!w.closed || w.arcs?.some(Boolean)) continue;
    const gap = gapRound(outline, facesOf(w.points));
    if (gap !== undefined && (!best || gap < best.gap)) best = { id: w.id, gap };
  }
  return best?.id;
}

/** A roof's planes as the plan declares them, whatever wing meets it. */
const declaredPlanes = (r: RRoof): RoofPlane[] =>
  (r.surfaces ?? []).flatMap((s) => (s.kind === "roof" ? (planeOf(s, r, undefined) ?? []) : []));

/**
 * A main roof's planes open only under the wings of `kept`, for a storey the other wings joined to it are not carried
 * onto (card RM9.314): where one of those stood, the face runs down to its eave again. The planes as declared when a
 * wing's part does not lie between two cheeks, so that its foot on the eave is not known.
 */
export function planesUnder(r: RRoof, valleys: RoofValleys, kept: readonly RRoof[]): RoofPlane[] {
  const joined = valleys.surfaces.get(r);
  const own = valleys.meetings.filter((m) => m.main === r);
  const [stay, gone] = [own.filter((m) => kept.includes(m.wing)), own.filter((m) => !kept.includes(m.wing))];
  if (!joined || !stay.length) return declaredPlanes(r);
  const met = { valleys: stay.flatMap((m) => m.valleys), cheeks: stay.flatMap((m) => m.cheeks) };
  const out: RoofPlane[] = [];
  for (const s of joined) {
    if (s.kind !== "roof") continue;
    let surface = s;
    for (const m of gone) {
      const n = surface.ring.length;
      const edge = (k: number): [P, P] => [surface.ring[k % n] as P, surface.ring[(k + 1) % n] as P];
      const part = (k: number): boolean => onSeam(...edge(k), m.valleys) || onSeam(...edge(k), m.cheeks);
      const from = surface.ring.findIndex((_, k) => part(k) && !part(k + n - 1));
      if (from < 0) continue;
      let count = 1;
      while (count < n && part(from + count)) count++;
      if (!onSeam(...edge(from), m.cheeks) || !onSeam(...edge(from + count - 1), m.cheeks)) return declaredPlanes(r);
      const keep = surface.ring.flatMap((_, k) => ((k - from + n) % n > 0 && (k - from + n) % n < count ? [] : [k]));
      surface = { ...surface, ring: keep.map((k) => surface.ring[k] as P), z: keep.map((k) => surface.z[k] as number) };
    }
    const plane = planeOf(surface, r, met);
    if (plane) out.push(plane);
  }
  return out;
}

/** A resolved roof → its Scene3D record: its declared planes, else the flat roof the preview lays. */
export function roofOf(
  r: RRoof,
  source: Source,
  ledger: Assumption[],
  retained?: Surface[],
  walls: readonly RWall[] = [],
  valleys?: RoofValleys,
): Roof {
  const ring = r.ring.map(umPoint);
  const row = (a: Omit<Assumption, "kind" | "id">): void => {
    ledger.push({ kind: "roof", id: r.id, ...a });
  };
  const joined = valleys?.surfaces.get(r);
  const meetings = joined ? (valleys?.meetings ?? []).filter((m) => m.main === r || m.wing === r) : [];
  const met = joined && {
    valleys: meetings.flatMap((m) => m.valleys),
    cheeks: meetings.flatMap((m) => (m.main === r ? m.cheeks : [])),
  };
  const declared = (joined ?? r.surfaces ?? []).filter((s) => s.kind === "roof");
  meetings
    .filter((m) => m.wing === r)
    .flatMap((m) => m.valleys.map((v) => ({ main: m.main.id, v })))
    .forEach(({ main, v }, k) => {
      row({
        field: `valley_${k + 1}`,
        value: { main, line_um: v.line.map(umPoint), z_um: v.wing.map(um) },
        provenance: "derived",
        rule: "roof-valley-from-planes",
      });
    });
  const planes = declared.flatMap((s) => {
    const plane = planeOf(s, r, met);
    if (!plane) return [];
    retained?.push(s);
    return [plane];
  });
  if (planes.length < declared.length)
    row({
      field: "planes_dropped",
      value: declared.length - planes.length,
      provenance: "derived",
      rule: "roof-plane-degenerate",
    });
  if (planes.length === 0) {
    row({ field: "form", value: "flat", provenance: "default", rule: "roof-default-flat" });
    const wall = wallUnder(r, walls);
    return { id: r.id, source, form: "flat", ring, ...(wall ? { wall } : {}), provenance: "default" };
  }
  // The eaves the plan leaves unwritten are the storey's height, at the line the core measures them on.
  const unwritten = declared.some((s) => s.source === "storey");
  if (unwritten)
    row({
      field: "eaves_mm",
      value: (declared.find((s) => s.source === "storey") as Surface).datum.z,
      provenance: "default",
      rule: "roof-eaves-storey-height",
    });
  if ((r.surfaces ?? []).some((s) => s.kind === "ceiling"))
    row({ field: "ceiling", value: "not shown", provenance: "default", rule: "roof-lining-not-shown" });
  // A wing's own wall is where the main wall under its eaves stops being the house's outside.
  const wall = meetings.some((m) => m.wing === r) ? wallUnder(r, walls) : undefined;
  return {
    id: r.id,
    source,
    form: r.edges ? "edges" : declared.some((s) => s.ridge) ? "gable" : "mono",
    ring,
    ...(wall ? { wall } : {}),
    provenance: "authored",
    planes,
    fields: { form: "authored", eaves: unwritten ? "default" : "authored", planes: "derived" },
  };
}
