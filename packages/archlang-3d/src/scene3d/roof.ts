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
 * the wing's run on to the valleys and the main roof is open between them. A wall dormer (card RM9.430) is one more
 * plane of its roof, after the others, in the notch the core leaves for it (`dormeredSurfaces`). No line is worked
 * out here.
 */
import type { RRoof, RRoofDormer } from "@chanmeng666/archlang";
import { um, umPoint } from "../units.js";
import type { Dormered, RoofValleys, Surface } from "./roof-valleys.js";
import type { Assumption, Pt, Roof, RoofDatum, RoofEdge, RoofPlane, Source } from "./types.js";
import { minOf, pushAll } from "../many.js";

/** How near (mm) a plane's edge lies to an outline edge to be it: the core computes both from the same numbers. */
const NEAR_MM = 0.01;

interface P {
  x: number;
  y: number;
}
/** A line two planes meet in, or one stands over the other along. */
interface Seam {
  line: readonly [P, P];
}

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

const onSeam = (a: P, b: P, seams: readonly Seam[]): boolean =>
  seams.some(({ line: [p, q] }) => distanceToSegment(a, p, q) <= NEAR_MM && distanceToSegment(b, p, q) <= NEAR_MM);

/** The dormer whose roof `s` is, whole or a piece a wing's roof leaves of it: the core keeps the datum on each. */
const dormerOf = (r: RRoof, s: Surface): RRoofDormer | undefined =>
  r.dormers?.find((d) => (d.surfaces[0] as Surface).datum === s.datum);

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
  const dormer = dormerOf(r, s) !== undefined;
  if (met && onSeam(a, b, dormer ? met.over : met.cheeks)) return "cheek";
  // A dormer's own sides, and the main plane's beside its eaves, are free edges.
  if (met?.sides && onSeam(a, b, met.sides)) return "verge";
  if (dormer) return "eave";
  const at = outlineEdge(a, b, r.ring);
  const on = at < 0 && met?.wing ? prolongedEdge(a, b, r.ring) : at;
  if (on < 0) return "join";
  const word = r.edges?.[on];
  if (word) return word;
  const [za, zb] = [s.z[i] as number, s.z[j] as number];
  if (Math.abs(za - zb) > NEAR_MM) return "verge";
  return za - minOf(s.z) > NEAR_MM ? "high" : "eave";
}

/**
 * The seams of one roof's meetings (`wing`: it has one with another roof) and of its dormers: its valleys, and the
 * cheeks another plane stands above it along. `over`: those of them a wing stands above, a dormer too. `sides`: the
 * dormers' whole sides, from their eaves to their valleys.
 */
interface Seams {
  valleys: Seam[];
  cheeks: Seam[];
  over: Seam[];
  sides?: Seam[];
  wing: boolean;
}

/** `met` with the seams of the dormers `r` has. */
function withDormerSeams(met: Seams | undefined, r: RRoof): Seams {
  const dormers = r.dormers ?? [];
  const sidesOf = ({ surfaces, valley }: RRoofDormer): Seam[] => {
    const ring = (surfaces[0] as Surface).ring;
    const ends = ring.map((p) => valley.some((v) => distanceToSegment(p, v, v) <= NEAR_MM));
    return ring.flatMap((a, k) => {
      const j = (k + 1) % ring.length;
      return ends[k] === ends[j] ? [] : [{ line: [a, ring[j] as P] }];
    });
  };
  return {
    valleys: [...(met?.valleys ?? []), ...dormers.map((d) => ({ line: d.valley }))],
    cheeks: [...(met?.cheeks ?? []), ...dormers.flatMap((d) => d.cheeks)],
    over: met?.over ?? [],
    sides: dormers.flatMap(sidesOf),
    wing: met?.wing ?? false,
  };
}

/** The main plane `s` with a corner where each cheek of a dormer starts, at the wall's outer face: past it the side is open. */
function cornered(s: Surface, r: RRoof): Surface {
  const [ring, z] = [[...s.ring], [...s.z]];
  for (const c of (r.dormers ?? []).flatMap((d) => d.cheeks)) {
    const p = c.line[0];
    if (ring.some((q) => distanceToSegment(q, p, p) <= NEAR_MM)) continue;
    const k = ring.findIndex((a, i) => distanceToSegment(p, a, ring[(i + 1) % ring.length] as P) <= NEAR_MM);
    if (k < 0) continue;
    ring.splice(k + 1, 0, p);
    z.splice(k + 1, 0, c.main[0]);
  }
  return ring.length === s.ring.length ? s : { ...s, ring, z };
}

/** The exterior planes of `surfaces`, `r`'s own as its wings and dormers leave them, and the surface each came from. */
function planesOf(surfaces: readonly Surface[], r: RRoof, met: Seams | undefined): Array<[RoofPlane, Surface]> {
  const standing = surfaces.some((s) => dormerOf(r, s));
  const seams = standing ? withDormerSeams(met, r) : met;
  return surfaces.flatMap((s): Array<[RoofPlane, Surface]> => {
    if (s.kind !== "roof") return [];
    const dormer = dormerOf(r, s) !== undefined;
    const plane = planeOf(standing && !dormer ? cornered(s, r) : s, r, seams);
    if (!plane) return [];
    if (dormer) plane.dormer = true;
    return [[plane, s]];
  });
}

/**
 * `s` with a corner at each outline point in the middle of one of its edges where the written word changes
 * (card RM9.322). The core joins the wall segments that run on in one line before it derives a face of
 * `roof overhang … edges`, so a `wall` that runs on into a `verge` is one face edge; each part gets its own
 * word here. Where the word stays the same nothing is added: the plane is the one a straight wall gives.
 */
function wordCornered(s: Surface, r: RRoof): Surface {
  const words = r.edges;
  // The core refuses an eave that runs straight on into another word, so only `wall` and `verge` can change on a line.
  if (!words?.includes("wall") || !words.includes("verge")) return s;
  const [ring, z]: [P[], number[]] = [[], []];
  const n = s.ring.length;
  for (let i = 0; i < n; i++) {
    const [a, b] = [s.ring[i] as P, s.ring[(i + 1) % n] as P];
    const [za, zb] = [s.z[i] as number, s.z[(i + 1) % n] as number];
    ring.push(a);
    z.push(za);
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    if (len <= NEAR_MM) continue;
    const along = (p: P): number => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / len;
    const off = (p: P): number => Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) / len;
    // The outline edges that lie along a–b, each with the part of a–b it covers.
    const parts = r.ring.flatMap((p, k) => {
      const q = r.ring[(k + 1) % r.ring.length] as P;
      if (off(p) > NEAR_MM || off(q) > NEAR_MM) return [];
      const from = Math.max(0, Math.min(along(p), along(q)));
      const to = Math.min(len, Math.max(along(p), along(q)));
      return to - from > NEAR_MM ? [{ from, to, word: words[k] }] : [];
    });
    parts.sort((u, v) => u.from - v.from);
    parts.forEach((part, k) => {
      const next = parts[k + 1];
      // Only where one part ends as the next begins: across a recess the outline leaves the line, and that is a corner already.
      if (!next || next.word === part.word || Math.abs(next.from - part.to) > NEAR_MM) return;
      if (part.to <= NEAR_MM || part.to >= len - NEAR_MM) return;
      const t = part.to / len;
      ring.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
      z.push(za + t * (zb - za));
    });
  }
  return ring.length === n ? s : { ...s, ring, z };
}

function planeOf(surface: Surface, r: RRoof, met: Seams | undefined): RoofPlane | undefined {
  const s = wordCornered(surface, r);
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

/**
 * The side of the plan sheet that a gable's side with the support line `own` faces, away from `other`, the other
 * side's; named as `elevation --side` names them. In a placed plan it is the side of this sheet, whatever word the
 * placed file writes.
 */
export function sheetSide(own: readonly [Pt, Pt], other: readonly [Pt, Pt]): "top" | "right" | "bottom" | "left" {
  const [dx, dy] = ([0, 1] as const).map((k) => own[0][k] + own[1][k] - other[0][k] - other[1][k]) as [number, number];
  if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? "right" : "left";
  return dy > 0 ? "bottom" : "top";
}

/** Do the joined surfaces of `r` have its dormers in, one of them under a wing's roof (card RM9.461)? */
const stoodUnder = (r: RRoof, valleys: RoofValleys | undefined): boolean =>
  valleys?.surfaces.get(r)?.some((s) => dormerOf(r, s)) === true;

/**
 * `valleys` for a roof whose dormers are left out. Where one of them reaches under a wing the two have no planes
 * without it, so every roof joined to it by any chain is as declared; `apart` are those.
 */
export function withoutDormers(
  r: RRoof,
  valleys: RoofValleys | undefined,
): { valleys: RoofValleys | undefined; apart: Set<RRoof> } {
  const apart = new Set<RRoof>();
  if (!valleys || !stoodUnder(r, valleys)) return { valleys, apart };
  const beside = new Map<RRoof, RRoof[]>();
  for (const { main, wing } of valleys.meetings)
    for (const [a, b] of [
      [main, wing],
      [wing, main],
    ] as const)
      beside.set(a, [...(beside.get(a) ?? []), b]);
  const ask = [r];
  for (let one = ask.pop(); one; one = ask.pop()) {
    if (apart.has(one)) continue;
    apart.add(one);
    pushAll(ask, beside.get(one) ?? []);
  }
  return {
    valleys: {
      ...valleys,
      meetings: valleys.meetings.filter((m) => !apart.has(m.main)),
      surfaces: new Map([...valleys.surfaces].filter(([k]) => !apart.has(k))),
    },
    apart,
  };
}

/** Along a cheek: whether the wing stands above the main roof there, or a dormer of that one above the wing. */
const wingAbove = (c: { wing: [number, number]; main: [number, number] }): boolean =>
  c.wing[0] + c.wing[1] > c.main[0] + c.main[1];

/** A roof's planes as the plan declares them, whatever wing meets it. */
const declaredPlanes = (r: RRoof, dormered?: Dormered): RoofPlane[] =>
  planesOf(dormered?.(r) ?? r.surfaces ?? [], r, undefined).map(([p]) => p);

/**
 * A main roof's planes open only under the wings of `kept`, for a storey the other wings joined to it are not carried
 * onto (card RM9.314): where one of those stood, the face runs down to its eave again. The planes as declared when a
 * wing's part does not lie between two cheeks, so that its foot on the eave is not known, or a dormer reaches under one.
 */
export function planesUnder(r: RRoof, valleys: RoofValleys, kept: readonly RRoof[], dormered?: Dormered): RoofPlane[] {
  const met = valleys.surfaces.get(r);
  const joined = met && (dormered?.(r, met) ?? met);
  const own = valleys.meetings.filter((m) => m.main === r);
  const [stay, gone] = [own.filter((m) => kept.includes(m.wing)), own.filter((m) => !kept.includes(m.wing))];
  if (!joined || !stay.length || (gone.length && stoodUnder(r, valleys))) return declaredPlanes(r, dormered);
  const cheeks = stay.flatMap((m) => m.cheeks).filter(wingAbove);
  const seams = { valleys: stay.flatMap((m) => m.valleys), cheeks, over: cheeks, wing: true };
  const out: Surface[] = [];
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
      if (!onSeam(...edge(from), m.cheeks) || !onSeam(...edge(from + count - 1), m.cheeks))
        return declaredPlanes(r, dormered);
      const keep = surface.ring.flatMap((_, k) => ((k - from + n) % n > 0 && (k - from + n) % n < count ? [] : [k]));
      surface = { ...surface, ring: keep.map((k) => surface.ring[k] as P), z: keep.map((k) => surface.z[k] as number) };
    }
    out.push(surface);
  }
  return planesOf(out, r, seams).map(([p]) => p);
}

/**
 * A resolved roof → its Scene3D record: its declared planes, else the flat roof the preview lays, with the
 * `wall` its `overhang` follows where the core names one (`Roof.wall`).
 */
export function roofOf(
  r: RRoof,
  source: Source,
  ledger: Assumption[],
  retained?: Surface[],
  wall?: string | string[],
  valleys?: RoofValleys,
  dormered?: Dormered,
): Roof {
  const ring = r.ring.map(umPoint);
  const row = (a: Omit<Assumption, "kind" | "id">): void => {
    ledger.push({ kind: "roof", id: r.id, ...a });
  };
  const joined = valleys?.surfaces.get(r);
  const meetings = joined ? (valleys?.meetings ?? []).filter((m) => m.main === r || m.wing === r) : [];
  const met = joined && {
    valleys: meetings.flatMap((m) => m.valleys),
    cheeks: meetings.flatMap((m) => m.cheeks.filter((c) => wingAbove(c) === (m.main === r))),
    over: meetings.flatMap((m) => (m.main === r ? m.cheeks.filter(wingAbove) : [])),
    wing: true,
  };
  const standing = joined ?? r.surfaces ?? [];
  const declared = standing.filter((s) => s.kind === "roof");
  const built = r.dormers ? (dormered?.(r, standing) ?? standing) : standing;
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
  const made = planesOf(built, r, met);
  if (retained)
    pushAll(
      retained,
      made.map(([, s]) => s),
    );
  const planes = made.map(([p]) => p);
  const asked = built.filter((s) => s.kind === "roof").length;
  if (planes.length < asked)
    row({
      field: "planes_dropped",
      value: asked - planes.length,
      provenance: "derived",
      rule: "roof-plane-degenerate",
    });
  if (planes.length === 0) {
    const flat = {
      id: r.id,
      source,
      form: "flat" as const,
      ring,
      ...(Array.isArray(wall) ? { walls: wall } : wall ? { wall } : {}),
    };
    // A height the plan writes says the roof is level; the core's own field, absent on a core before card RM9.464.
    if (r.eaves !== undefined) {
      row({
        field: "form",
        value: { form: "flat", top_mm: r.eaves },
        provenance: "authored",
        rule: "roof-flat-written",
      });
      return { ...flat, provenance: "authored", top: Math.max(1, um(r.eaves)) };
    }
    row({ field: "form", value: "flat", provenance: "default", rule: "roof-default-flat" });
    return { ...flat, provenance: "default" };
  }
  // The eaves the plan leaves unwritten are the storey's height, at the line the core measures them on.
  // A gable's side can write its own (card RM9.207): then the row names the side that does not.
  const unwritten = declared.find((s) => s.source === "storey");
  const other = unwritten && declared.find((s) => s.source !== "storey");
  const [line, across] = [unwritten, other].map((s) => s?.datum.line?.map(umPoint) as [Pt, Pt] | undefined);
  if (unwritten)
    row({
      field: "eaves_mm",
      value: line && across ? { side: sheetSide(line, across), height_mm: unwritten.datum.z } : unwritten.datum.z,
      provenance: "default",
      rule: "roof-eaves-storey-height",
    });
  if ((r.surfaces ?? []).some((s) => s.kind === "ceiling"))
    row({ field: "ceiling", value: "not shown", provenance: "default", rule: "roof-lining-not-shown" });
  // A wing's own wall is where the main wall under its eaves stops being the house's outside.
  const own = meetings.some((m) => m.wing === r) ? wall : undefined;
  return {
    id: r.id,
    source,
    form: r.edges ? "edges" : declared.some((s) => s.ridge) ? "gable" : "mono",
    ring,
    ...(Array.isArray(wall) ? { walls: wall } : typeof own === "string" ? { wall: own } : {}),
    provenance: "authored",
    planes,
    fields: { form: "authored", eaves: unwritten ? "default" : "authored", planes: "derived" },
  };
}
