/**
 * An oracle for the roof plan (card DS23, `docs/plans/drawing-set/design/roof-plan.md` § 9) that shares no code
 * with `src/roofplan/`: it reads the core's own roof surfaces (`resolvePlan`, millimetres, never the Scene3D's
 * micrometre planes), with its own point-in-polygon (a ray cast) and its own plane through three of a surface's
 * points. Only the tops of walls with their own height, which the core gives as no surface, and the building's
 * outer wall rings are read off the Scene3D as data.
 *
 * - Every drawn roof line, sampled every 50 mm, lies on an edge of some surface, and no surface stands higher
 *   there with the point strictly inside it.
 * - Every stretch of a surface's edge that is not drawn has a higher surface over its middle, or another surface's
 *   edge as high or higher along it (the one line drawn once).
 * - Every arrow lies on its plane with its tail above its head, pointing straight down the slope; every pitch is
 *   the core plane's, to one decimal; every eaves level is the core's `datum.z`, on its `datum.line`; every mark
 *   lies on its own plane (a wall top's on its wall's ring), a ridge's at the higher end's height.
 * - A roof with interior samples is `hidden` exactly when every point of a 50 mm grid inside each of its planes has a higher surface over it,
 *   and something is named as hiding it.
 * - The outer wall face, sampled every 50 mm, is drawn exactly where no other wall ring lies just outside it and no
 *   drawn wall top runs along it, `under` exactly where a roof's outline holds the point just inside the building.
 * - Two roofs whose planes both cover a grid point have a meeting whose extent holds every point their outlines
 *   share, and whose `above` says which stands higher at some of them. Two that the core ends at valleys share none.
 */
import { resolvePlan, roofValleys, type World } from "@chanmeng666/archlang";
import type { Scene3D } from "../src/index.js";
import type { RoofPlan } from "../src/roofplan/plan.js";

/** How near (µm) a point must be to an edge to be on it: the Scene3D rounds every vertex to a micrometre. */
const ON = 2;
/** How much higher (µm) a surface may stand without hiding: the plan's 1 µm, and 1 µm of that rounding. */
const TOL = 2;
const STEP = 50_000;

type P = [number, number];
interface Surface {
  /** `<level>#<roof>`, the roof's storey and its place among that storey's roofs; a wall top's is `wall:<level>:<id>`. */
  key: string;
  plane: number;
  rings: P[][];
  z: (x: number, y: number) => number;
  /** For a plane: its heights at its ring's vertices (absolute µm), which edges lie on its roof's outline, and its roof's datum. */
  at?: number[];
  outline?: boolean[];
  datum?: { z: number; line?: [P, P] };
  slope?: [number, number];
  /** The roofs the core joins this one's roof to (`roofValleys`), by key. */
  joined?: ReadonlySet<string>;
  /** The lines the core calls valleys of this roof. */
  valleys?: ReadonlyArray<[P, P]>;
}

const near = (p: P, a: P, b: P): number => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const edges = (r: readonly P[]): Array<[P, P]> => r.map((p, i) => [p, r[(i + 1) % r.length] as P]);
const onRing = (p: P, r: readonly P[]): boolean => edges(r).some(([a, b]) => near(p, a, b) <= ON);
/** A ray to +x, counting the edges it crosses. */
function within(p: P, r: readonly P[]): boolean {
  let odd = false;
  for (const [a, b] of edges(r))
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) odd = !odd;
  return odd;
}
/** Strictly inside a surface (its holes cut out), farther than {@link ON} from every edge. */
const strictlyIn = (p: P, s: Surface): boolean =>
  s.rings.every((r) => !onRing(p, r)) && within(p, s.rings[0] as P[]) && s.rings.slice(1).every((r) => !within(p, r));
const onEdgeOf = (p: P, s: Surface): boolean => s.rings.some((r) => onRing(p, r));

/** The plane through three of the points: the first, the farthest from it, the farthest from the line through both. */
function threePoint(r: readonly P[], z: readonly number[]): { z: Surface["z"]; slope: [number, number] } {
  const d = (i: number, j: number): number =>
    Math.hypot((r[i] as P)[0] - (r[j] as P)[0], (r[i] as P)[1] - (r[j] as P)[1]);
  let j = 1;
  for (let k = 1; k < r.length; k++) if (d(0, k) > d(0, j)) j = k;
  let k3 = -1;
  let best = -1;
  for (let k = 1; k < r.length; k++) {
    const away = near(r[k] as P, r[0] as P, r[j] as P);
    if (k !== j && away > best) [k3, best] = [k, away];
  }
  const [a, b, c] = [r[0] as P, r[j] as P, r[k3] as P];
  const [za, zb, zc] = [z[0] as number, z[j] as number, z[k3] as number];
  // z = gx·x + gy·y + h through a, b and c, by Cramer's rule on the differences from a.
  const [ux, uy, uz] = [b[0] - a[0], b[1] - a[1], zb - za];
  const [vx, vy, vz] = [c[0] - a[0], c[1] - a[1], zc - za];
  const det = ux * vy - uy * vx;
  const gx = (uz * vy - uy * vz) / det;
  const gy = (ux * vz - uz * vx) / det;
  return { z: (x, y) => za + gx * (x - a[0]) + gy * (y - a[1]), slope: [gx, gy] };
}

/** The core's roof planes of every storey, in micrometres and absolute heights, and the Scene3D's wall tops. */
/** A roof's outline, every roof's whether it declares planes or not. */
interface Outline {
  key: string;
  ring: P[];
}
/** What the oracle reads: the surfaces, every roof's outline, and the building's outer wall rings. */
export interface Read {
  surfaces: Surface[];
  outlines: Outline[];
  footprints: P[][];
  windows: Array<{ face: Surface; ring: P[] }>;
}

export function surfacesOf(source: string, world: World, scene: Scene3D): Read {
  const res = resolvePlan(source, { world });
  const storeys =
    res.levels.length > 0 ? res.levels.map((l) => ({ level: l.level, ir: l.ir })) : [{ level: 1, ir: res.ir }];
  const out: Surface[] = [];
  const outlines: Outline[] = [];
  const windows: Read["windows"] = [];
  for (const { level, ir } of storeys) {
    if (!ir) continue;
    const up = ir.elevation * 1000;
    const roofs = ir.elements.filter((e) => e.kind === "roof");
    const { surfaces: joined, meetings } = roofValleys(ir);
    const keyOf = (r: (typeof roofs)[number]): string => `${level}#${roofs.indexOf(r)}`;
    roofs.forEach((roof, n) => {
      if (roof.kind !== "roof") return;
      const outline = roof.ring.map((p): P => [p.x * 1000, p.y * 1000]);
      const beside = new Set(
        meetings.flatMap((m) => (m.main === roof ? [keyOf(m.wing)] : m.wing === roof ? [keyOf(m.main)] : [])),
      );
      outlines.push({ key: `${level}#${n}`, ring: outline });
      (joined.get(roof) ?? roof.surfaces ?? [])
        .filter((s) => s.kind === "roof")
        .forEach((s, plane) => {
          const ring = s.ring.map((p): P => [p.x * 1000, p.y * 1000]);
          const at = s.z.map((v) => up + v * 1000);
          const { z, slope } = threePoint(ring, at);
          out.push({
            key: `${level}#${n}`,
            joined: beside,
            valleys: meetings
              .filter((m) => m.main === roof || m.wing === roof)
              .flatMap((m) => m.valleys.map((v) => v.line.map((p): P => [p.x * 1000, p.y * 1000]) as [P, P])),
            plane,
            rings: [ring],
            z,
            at,
            outline: edges(ring).map(([a, b]) =>
              edges(outline).some(
                ([c, d]) =>
                  (near(a, c, d) <= ON && near(b, c, d) <= ON) ||
                  // A joined wing's eaves hold their outline edge and run on past it.
                  (joined.has(roof) && near(c, a, b) <= ON && near(d, a, b) <= ON),
              ),
            ),
            datum: {
              z: up + s.datum.z * 1000,
              ...(s.datum.line ? { line: s.datum.line.map((p): P => [p.x * 1000, p.y * 1000]) as [P, P] } : {}),
            },
            slope,
          });
        });
    });
    for (const w of ir.elements) {
      if (w.kind !== "roof_window" || !w.footprint.length) continue;
      const key = `${level}#${roofs.findIndex((r) => r.id === w.roof)}`;
      const ring = w.footprint.map((p): P => [p.x * 1000, p.y * 1000]);
      const face = out.find((s) => s.key === key && ring.every((p) => strictlyIn(p, s) || onEdgeOf(p, s)));
      if (!face) throw new Error(`no core plane for ${w.id}`);
      windows.push({ face, ring });
    }
  }
  for (const l of scene.levels)
    for (const w of l.walls) {
      if (!w.heightAuthored) continue;
      const top = l.elevation + w.height;
      for (const f of w.footprint)
        out.push({ key: `wall:${l.level}:${w.id}`, plane: 0, rings: [f.outer, ...(f.holes ?? [])], z: () => top });
    }
  return { surfaces: out, outlines, windows, footprints: scene.levels.flatMap((l) => l.footprint) };
}

const keyOf = (r: { level: number; roof: number }): string => `${r.level}#${r.roof}`;
const pointsAlong = (a: P, b: P): P[] => {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const n = Math.max(1, Math.floor(len / STEP));
  return Array.from({ length: n }, (_, i) => {
    const t = len < STEP ? 0.5 : (STEP / 2 + i * STEP) / len;
    return [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])] as P;
  });
};

const CHECKS = ["lines", "undrawn", "arrows", "pitches", "eaves", "marks", "hidden", "wallFaces", "meetings"] as const;
type Check = (typeof CHECKS)[number];
export interface Verdict {
  /** How many points or records each check looked at. */
  counts: Record<Check, number>;
  wrong: Record<Check, string[]>;
}

/** Whether a point of surface `self`'s own height `h` is the highest there: nothing strictly over it stands higher. */
const highest = (p: P, h: number, all: readonly Surface[], self?: Surface): boolean =>
  !all.some((s) => s !== self && strictlyIn(p, s) && s.z(p[0], p[1]) > h + TOL);

/** Classify the core's interior edges in millimetres, reading their own vertex heights. */
function ridgeHeight(s: Surface, i: number): number | undefined {
  if (!s.at || s.outline?.[i]) return undefined;
  const ring = s.rings[0] as P[];
  const j = (i + 1) % ring.length;
  const [a, b] = [ring[i] as P, ring[j] as P];
  const heights = [Math.round(s.at[i] as number), Math.round(s.at[j] as number)];
  const run = Math.hypot(b[0] - a[0], b[1] - a[1]) / 1000;
  const difference = (Math.max(...heights) - Math.min(...heights)) / 1000;
  if (difference > 1 || (difference > 0 && run < 1)) return undefined;
  return Math.max(...heights);
}

type Detail = ["hip" | "ridge" | "roof-window", P, P];

/** The sheet's expected joins and windows from the core. An interior edge must have a second
 * incident plane, of its own roof or, at a valley, of another that is as high there. Where the other is higher or
 * lower the edge is a cheek or an eave run on, and no join. Split at other roofs' boundaries and height crossings and inspect each interval
 * by a vertical ray. Keep adjoining visible intervals together. */
export function visibleDetails(read: Read): Detail[] {
  const result: Detail[] = [];
  for (const s of read.surfaces) {
    if (!s.at) continue;
    const others = read.surfaces.filter((o) => o.key !== s.key);
    const candidates: Array<[...Detail, Surface?]> = [];
    // Sample the intervals between corners of adjacent panes. A point on a
    // host edge belongs to the roof, one on a previous outline to that pane.
    const prior: P[][] = [
      s.rings[0] as P[],
      ...result.flatMap(([kind, a, b]) => (kind === "roof-window" ? [[a, b]] : [])),
    ];
    for (const w of read.windows) {
      if (w.face !== s) continue;
      for (const [a, b] of edges(w.ring)) {
        const length = (p: P) => Math.hypot(p[0] - a[0], p[1] - a[1]);
        const cuts = [a, ...prior.flat().filter((p) => near(p, a, b) <= ON), b].sort((p, q) => length(p) - length(q));
        let start: P | undefined;
        for (let i = 1; i < cuts.length; i++) {
          const left = cuts[i - 1] as P,
            right = cuts[i] as P;
          if (length(right) - length(left) <= ON) continue;
          const sample: P = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
          if (!prior.some((r) => onRing(sample, r))) start ??= left;
          else if (start) {
            candidates.push(["roof-window", start, left]);
            start = undefined;
          }
        }
        if (start) candidates.push(["roof-window", start, b]);
      }
      prior.push(w.ring);
    }
    for (const [i, [a, b]] of edges(s.rings[0] as P[]).entries()) {
      if (s.outline?.[i]) continue;
      const kind = ridgeHeight(s, i) === undefined ? "hip" : "ridge";
      const middle: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const twin = read.surfaces.find((o) => o !== s && o.key === s.key && onEdgeOf(middle, o));
      if (!twin) {
        // Only a roof the core joins to this one can stand on its interior edge.
        const across = others.filter((o) => o.at && s.joined?.has(o.key) && onEdgeOf(middle, o));
        const level = across.find((o) => Math.abs(o.z(...middle) - s.z(...middle)) <= TOL);
        // On a line the core calls a valley the two are equally high, or the core's planes are wrong.
        if (!level && s.valleys?.some(([p, q]) => near(a, p, q) <= ON && near(b, p, q) <= ON))
          throw new Error(`a valley between two heights at ${middle}`);
        if (level) {
          if (read.surfaces.indexOf(s) < read.surfaces.indexOf(level)) candidates.push([kind, a, b, level]);
        } else if (!across.length) throw new Error(`unpaired edge at ${middle}`);
        continue;
      }
      if (twin.plane < s.plane) continue;
      candidates.push([kind, a, b]);
    }
    for (const [kind, a, b, partner] of candidates) {
      const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
      const point = (t: number): P => [a[0] + dx * t, a[1] + dy * t];
      const cuts = new Set([0, 1]);
      for (const o of others) {
        for (const [u, v] of o.rings.flatMap(edges)) {
          const cross = (p: P) => (p[0] - u[0]) * (v[1] - u[1]) - (p[1] - u[1]) * (v[0] - u[0]);
          // Parallel edges give no crossing. Cut at both ends of any common stretch.
          if (cross(a) === 0 && cross(b) === 0) {
            for (const [x, y] of [u, v]) {
              const at = ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy);
              if (at > 0 && at < 1) cuts.add(at);
            }
            continue;
          }
          const t = cross(a) / (cross(a) - cross(b));
          if (t > 0 && t < 1 && near(point(t), u, v) <= ON) cuts.add(t);
        }
        // Along a common edge ownership changes at equality, inside at 1 µm above.
        for (const margin of [0, 1]) {
          const gap = (p: P) => o.z(...p) - s.z(...p) - margin;
          const t = gap(a) / (gap(a) - gap(b));
          if (t > 0 && t < 1) cuts.add(t);
        }
      }
      // A cut a rounding off an end leaves a piece shorter than any line is known to.
      const add = (p: P, q: P): void => {
        if (Math.hypot(q[0] - p[0], q[1] - p[1]) > ON) result.push([kind, p, q]);
      };
      let start: P | undefined;
      let prev = 0;
      for (const t of [...cuts].sort((x, y) => x - y)) {
        if (!t) continue;
        const p = point((prev + t) / 2);
        const z = s.z(...p);
        const lost = others.some(
          (o) =>
            o !== partner &&
            onEdgeOf(p, o) &&
            (o.z(...p) > z || (o.z(...p) === z && read.surfaces.indexOf(o) < read.surfaces.indexOf(s))),
        );
        if (!lost && highest(p, z, others)) start ??= point(prev);
        else if (start) {
          add(start, point(prev));
          start = undefined;
        }
        prev = t;
      }
      if (start) add(start, b);
    }
  }
  return result;
}

/** The oracle's verdict on a roof plan of the plan the surfaces were read from. */
export function check(rp: RoofPlan, read: Read): Verdict {
  const all = read.surfaces;
  const v: Verdict = {
    counts: Object.fromEntries(CHECKS.map((c) => [c, 0])) as Verdict["counts"],
    wrong: Object.fromEntries(CHECKS.map((c) => [c, []])) as unknown as Verdict["wrong"],
  };
  const planes = all.filter((s) => s.at);
  const planeOf = (r: { level: number; roof: number }, plane: number): Surface | undefined =>
    planes.find((s) => s.key === keyOf(r) && s.plane === plane);

  // Every drawn point (a roof line's, a wall top's) is on an edge of a surface of its own roof or wall, nothing
  // strictly over it stands higher, and no higher surface's edge runs along it (that line is drawn, not this one).
  const drawn: Array<{ a: P; b: P; key: string; what: string }> = [
    ...rp.lines.map((l) => ({ a: l.a, b: l.b, key: keyOf(l.roof), what: `${l.kind} ${keyOf(l.roof)}` })),
    ...rp.wallTops.map((t) => ({
      a: t.a,
      b: t.b,
      key: `wall:${t.wall.level}:${t.wall.id}`,
      what: `top of ${t.wall.id}`,
    })),
  ];
  for (const l of drawn)
    for (const p of pointsAlong(l.a, l.b)) {
      v.counts.lines++;
      const owners = all.filter((s) => s.key === l.key && onEdgeOf(p, s));
      if (owners.length === 0) {
        v.wrong.lines.push(`${l.what} at ${p.map(Math.round)}: on no edge of its own surfaces`);
        continue;
      }
      const h = Math.max(...owners.map((s) => s.z(p[0], p[1])));
      const above = all.some((s) => s.key !== l.key && onEdgeOf(p, s) && s.z(p[0], p[1]) > h + TOL);
      if (!highest(p, h, all) || above) v.wrong.lines.push(`${l.what} at ${p.map(Math.round)}: hidden, yet drawn`);
    }
  const drawnAt = (m: P): boolean => drawn.some((l) => near(m, l.a, l.b) <= ON);

  // Every stretch of an edge left undrawn is hidden: a higher surface over its middle, or another surface's edge,
  // as high or higher, drawn along it.
  for (const s of all)
    s.rings.flatMap(edges).forEach(([a, b], e) => {
      const at = s.at;
      const [za, zb] = at ? [at[e] as number, at[(e + 1) % at.length] as number] : [s.z(a[0], a[1]), s.z(b[0], b[1])];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const covered = drawn
        .filter((l) => l.key === s.key && near(l.a, a, b) <= ON && near(l.b, a, b) <= ON)
        .map((l) =>
          [l.a, l.b]
            .map((q) => ((q[0] - a[0]) * (b[0] - a[0]) + (q[1] - a[1]) * (b[1] - a[1])) / (len * len))
            .sort((x, y) => x - y),
        )
        .sort((x, y) => (x[0] as number) - (y[0] as number));
      let upTo = 0;
      const gaps: Array<[number, number]> = [];
      for (const [t0, t1] of covered as Array<[number, number]>) {
        if ((t0 - upTo) * len > ON) gaps.push([upTo, t0]);
        upTo = Math.max(upTo, t1);
      }
      if ((1 - upTo) * len > ON) gaps.push([upTo, 1]);
      for (const [t0, t1] of gaps) {
        v.counts.undrawn++;
        const t = (t0 + t1) / 2;
        const m: P = [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])];
        const h = za + t * (zb - za);
        // Higher at all (the plan hides from 1 µm; the Scene3D's rounding may take up to 1 µm of that).
        const over = all.some((o) => o.key !== s.key && strictlyIn(m, o) && o.z(m[0], m[1]) > h);
        const along = drawnAt(m) && all.some((o) => o.key !== s.key && onEdgeOf(m, o) && o.z(m[0], m[1]) >= h - TOL);
        if (!over && !along)
          v.wrong.undrawn.push(`${s.key} plane ${s.plane} edge ${e} at ${m.map(Math.round)}: seen, yet not drawn`);
      }
    });

  for (const f of rp.faces) {
    const s = planeOf(f.roof, f.plane);
    if (!s) {
      v.wrong.pitches.push(`${keyOf(f.roof)} plane ${f.plane}: no such core plane`);
      continue;
    }
    // The pitch is the core plane's, to one decimal.
    v.counts.pitches++;
    const [gx, gy] = s.slope as [number, number];
    const want = Math.round((Math.atan(Math.hypot(gx, gy)) * 1800) / Math.PI) / 10;
    if (f.pitch !== want)
      v.wrong.pitches.push(`${keyOf(f.roof)} plane ${f.plane}: pitch ${f.pitch}, the plane's ${want}`);
    if (!f.arrow) continue;
    // The arrow: on its plane and seen, its tail above its head, straight down the slope.
    v.counts.arrows++;
    const { head, tail } = f.arrow;
    const inPlane = (p: P): boolean => within(p, s.rings[0] as P[]) || onEdgeOf(p, s);
    const [zh, zt] = [s.z(head[0], head[1]), s.z(tail[0], tail[1])];
    const [dx, dy] = [head[0] - tail[0], head[1] - tail[1]];
    const cos = -(dx * gx + dy * gy) / (Math.hypot(dx, dy) * Math.hypot(gx, gy));
    const say = `${keyOf(f.roof)} plane ${f.plane} arrow ${JSON.stringify(f.arrow)}`;
    if (!inPlane(head) || !inPlane(tail)) v.wrong.arrows.push(`${say}: off its plane`);
    else if (!(zt > zh)) v.wrong.arrows.push(`${say}: its tail (${zt}) is not above its head (${zh})`);
    else if (!(cos > 0.9999)) v.wrong.arrows.push(`${say}: not down the slope (cos ${cos})`);
    else if (!highest(tail, zt, all, s) || !highest(head, zh, all, s)) v.wrong.arrows.push(`${say}: hidden`);
    else if (onEdgeOf(head, s)) {
      // A tiny arrow on an equal eave can pass both endpoint tests. Sample
      // one grid step into both roofs independently of the reported reach.
      const k = STEP / Math.hypot(gx, gy);
      const p: P = [head[0] + k * gx, head[1] + k * gy];
      if (
        strictlyIn(p, s) &&
        planes.some(
          (o) =>
            o.key !== s.key &&
            onEdgeOf(head, o) &&
            Math.abs(o.z(...head) - zh) <= TOL &&
            strictlyIn(p, o) &&
            o.z(...p) > s.z(...p) + TOL,
        )
      )
        v.wrong.arrows.push(`${say}: shared eave covered uphill`);
    }
  }

  // Each eaves level is the core's datum, written on its line.
  for (const m of rp.marks.filter((k) => k.kind === "eaves")) {
    v.counts.eaves++;
    const s = planeOf(m.roof as { level: number; roof: number }, m.plane as number);
    const d = s?.datum;
    if (!d?.line)
      v.wrong.eaves.push(`${keyOf(m.roof as { level: number; roof: number })}: an eaves level with no declared line`);
    else if (Math.abs(m.z - d.z) > 1)
      v.wrong.eaves.push(
        `${keyOf(m.roof as { level: number; roof: number })} plane ${m.plane}: ${m.z}, declared ${d.z}`,
      );
    else if (near(m.at, d.line[0], d.line[1]) > ON)
      v.wrong.eaves.push(`${keyOf(m.roof as { level: number; roof: number })} plane ${m.plane}: written off its line`);
  }

  // Every mark on its own plane (a wall top's on its wall's ring); a ridge's at the higher end's height.
  for (const m of rp.marks) {
    v.counts.marks++;
    const say = `${m.kind} mark at ${m.at}`;
    if (m.wall) {
      const key = `wall:${m.wall.level}:${m.wall.id}`;
      if (!all.some((s) => s.key === key && onEdgeOf(m.at, s))) v.wrong.marks.push(`${say}: off its wall's top`);
      continue;
    }
    const s = planeOf(m.roof as { level: number; roof: number }, m.plane as number);
    if (!s || !(within(m.at, s.rings[0] as P[]) || onEdgeOf(m.at, s))) v.wrong.marks.push(`${say}: off its plane`);
    else if (m.kind === "ridge") {
      const found = edges(s.rings[0] as P[]).some(([a, b], i) => near(m.at, a, b) <= ON && ridgeHeight(s, i) === m.z);
      if (!found) v.wrong.marks.push(`${say}: no ridge there whose higher end is ${m.z}`);
    } else if (m.kind === "high" && Math.abs(s.z(m.at[0], m.at[1]) - m.z) > TOL)
      v.wrong.marks.push(`${say}: ${m.z}, the plane ${s.z(m.at[0], m.at[1])} there`);
  }

  const keys = [...new Set(planes.map((s) => s.key))];
  // Check the converse too. A shared stroke is no evidence of exposed area.
  for (const key of keys) {
    if (rp.hidden.some((h) => keyOf(h.roof) === key)) continue;
    const others = all.filter((o) => o.key !== key);
    let sampled = false;
    const seen = planes.some(
      (s) =>
        s.key === key &&
        grid(s.rings[0] as P[]).some((p) => {
          sampled = true;
          v.counts.hidden++;
          return highest(p, s.z(...p), others);
        }),
    );
    if (sampled && !seen) v.wrong.hidden.push(`${key}: covered, yet missing from hidden`);
  }
  // A hidden roof: every grid point inside each of its planes has a higher surface over it.
  for (const h of rp.hidden) {
    const key = keyOf(h.roof);
    if (h.by.length === 0) v.wrong.hidden.push(`${key}: hidden by nothing`);
    for (const s of planes.filter((x) => x.key === key))
      for (const p of grid(s.rings[0] as P[])) {
        v.counts.hidden++;
        if (
          highest(
            p,
            s.z(p[0], p[1]),
            all.filter((o) => o.key !== key),
          )
        )
          v.wrong.hidden.push(`${key} plane ${s.plane} at ${p.map(Math.round)}: seen, yet the roof is hidden`);
      }
  }

  // The outer wall face: drawn where no wall ring lies just outside it and no drawn top runs along it.
  const tops = drawn.filter((l) => l.key.startsWith("wall:"));
  for (const ring of read.footprints) {
    const turn = Math.sign(area(ring));
    for (const [a, b] of edges(ring)) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // The normal pointing out of this ring, `PROBE` long.
      const out: P = [((b[1] - a[1]) / len) * turn * PROBE, (-(b[0] - a[0]) / len) * turn * PROBE];
      for (const p of pointsAlong(a, b)) {
        v.counts.wallFaces++;
        const o: P = [p[0] + out[0], p[1] + out[1]];
        const i: P = [p[0] - out[0], p[1] - out[1]];
        const outer = !read.footprints.some((r) => within(o, r) || (r !== ring && within(p, r) && !onRing(p, r)));
        const face = outer && !tops.some((l) => near(p, l.a, l.b) <= ON);
        const got = rp.wallFaces.filter((f) => near(p, f.a, f.b) <= ON);
        const say = `the wall face at ${p.map(Math.round)}`;
        if (face !== got.length > 0) v.wrong.wallFaces.push(`${say}: ${face ? "not drawn" : "drawn"}`);
        const under = read.outlines.some((r) => within(i, r.ring));
        if (got.some((f) => f.under !== under))
          v.wrong.wallFaces.push(`${say}: under ${!under}, its roofs say ${under}`);
      }
    }
  }

  // Two roofs with planes whose outlines share grid points: a meeting holding them, `above` from their heights.
  const heightAt = (key: string, p: P): number =>
    Math.max(
      ...planes
        .filter((s) => s.key === key && (within(p, s.rings[0] as P[]) || onEdgeOf(p, s)))
        .map((s) => s.z(p[0], p[1])),
    );
  for (let x = 0; x < keys.length; x++)
    for (let y = x + 1; y < keys.length; y++) {
      const [k1, k2] = [keys[x] as string, keys[y] as string];
      const [r1, r2] = [read.outlines.find((o) => o.key === k1), read.outlines.find((o) => o.key === k2)];
      if (!r1 || !r2) continue;
      const shared = grid(r1.ring).filter((p) => within(p, r2.ring) && !onRing(p, r2.ring));
      const m = rp.meetings.find((g) => g.roofs.map(keyOf).join() === [k1, k2].join());
      if (shared.length === 0) continue;
      v.counts.meetings += shared.length;
      const inside = (key: string, p: P): boolean => planes.some((s) => s.key === key && strictlyIn(p, s));
      if (!shared.some((p) => inside(k1, p) && inside(k2, p))) {
        if (m) v.wrong.meetings.push(`${k1} and ${k2}: a meeting, though no place is under both`);
        continue;
      }
      if (!m) {
        v.wrong.meetings.push(`${k1} and ${k2}: they overlap, and no meeting says so`);
        continue;
      }
      const [x0, y0, x1, y1] = m.box;
      if (shared.some(([px, py]) => px < x0 - ON || px > x1 + ON || py < y0 - ON || py > y1 + ON))
        v.wrong.meetings.push(`${k1} and ${k2}: the overlap runs outside ${m.box}`);
      const d = shared.map((p) => heightAt(k1, p) - heightAt(k2, p));
      const [first, second] = [d.some((e) => e > TOL), d.some((e) => e < -TOL)];
      const want = first && second ? "both" : first ? "first" : second ? "second" : "neither";
      if (m.above !== want) v.wrong.meetings.push(`${k1} and ${k2}: above ${m.above}, their heights say ${want}`);
    }
  return v;
}

/** How far (µm) off a wall face the oracle looks for what lies outside or inside it. */
const PROBE = 10;
/** Twice a ring's signed area (the shoelace). */
const area = (r: readonly P[]): number => edges(r).reduce((s, [a, b]) => s + a[0] * b[1] - b[0] * a[1], 0);
/** The points of a `STEP` grid strictly inside a ring, farther than {@link ON} from its edges. */
function grid(r: readonly P[]): P[] {
  const xs = r.map((p) => p[0]);
  const ys = r.map((p) => p[1]);
  const out: P[] = [];
  for (let x = Math.min(...xs) + STEP / 2; x < Math.max(...xs); x += STEP)
    for (let y = Math.min(...ys) + STEP / 2; y < Math.max(...ys); y += STEP)
      if (within([x, y], r) && !onRing([x, y], r)) out.push([x, y]);
  return out;
}

/**
 * The four faults § 9 plants, each in a roof plan's data (or, for the hiding, in the Scene3D it is worked from), and
 * one for each check the review of the first step added.
 */
export const FAULTS = {
  /** Every arrow turned round: its head where its tail was. */
  arrowsReversed: (rp: RoofPlan): RoofPlan => ({
    ...rp,
    faces: rp.faces.map((f) => (f.arrow ? { ...f, arrow: { ...f.arrow, head: f.arrow.tail, tail: f.arrow.head } } : f)),
  }),
  /**
   * Hiding by the order of writing, not by height: each roof lifted far above those written before it, so the roof
   * written last hides the rest wherever it lies over them. Its lines replace the plan's.
   */
  liftedByOrder: (scene: Scene3D): Scene3D => {
    let k = 0;
    return {
      ...scene,
      levels: scene.levels.map((l) => ({
        ...l,
        roofs: l.roofs.map((r) => {
          const lift = 100_000_000 * k++;
          return r.planes ? { ...r, planes: r.planes.map((p) => ({ ...p, z: p.z.map((z) => z + lift) })) } : r;
        }),
      })),
    };
  },
  /** Each eaves level taken at the outer edge of the overhang (the plane's lowest point), not the declared line. */
  eavesAtTheEdge: (rp: RoofPlan, scene: Scene3D): RoofPlan => ({
    ...rp,
    marks: rp.marks.map((m) => {
      if (m.kind !== "eaves" || !m.roof) return m;
      const level = scene.levels.find((l) => l.level === m.roof?.level);
      const plane = level?.roofs[m.roof.roof]?.planes?.[m.plane as number];
      return plane && level ? { ...m, z: level.elevation + Math.min(...plane.z) } : m;
    }),
  }),
  /** The pitch worked out from the slope along x alone: a `ridge x` roof reads 0°. */
  pitchAlongXOnly: (rp: RoofPlan): RoofPlan => ({
    ...rp,
    faces: rp.faces.map((f) => ({
      ...f,
      pitch: Math.round((Math.atan(f.slope * Math.abs(f.up?.[0] ?? 0)) * 1800) / Math.PI) / 10,
    })),
  }),
  /** A roof seen from above said to be hidden, by the roof written after it. */
  seenRoofHidden: (rp: RoofPlan, roof: RoofPlan["hidden"][number]["roof"]): RoofPlan => ({
    ...rp,
    hidden: [...rp.hidden, { roof, by: [{ roof: { ...roof, roof: roof.roof + 1 } }] }],
  }),
  /** Every stretch of the outer wall face said to be under a roof where it is not, and the other way round. */
  wallFacesFlipped: (rp: RoofPlan): RoofPlan => ({
    ...rp,
    wallFaces: rp.wallFaces.map((f) => ({ ...f, under: !f.under })),
  }),
  /** Every meeting's two roofs swapped in its `above`. */
  meetingsSwapped: (rp: RoofPlan): RoofPlan => ({
    ...rp,
    meetings: rp.meetings.map((m) => ({
      ...m,
      above: m.above === "first" ? "second" : m.above === "second" ? "first" : m.above,
    })),
  }),
  /** Every mark written 100 m east of where it belongs. */
  marksMoved: (rp: RoofPlan): RoofPlan => ({
    ...rp,
    marks: rp.marks.map((m) => ({ ...m, at: [m.at[0] + 100_000_000, m.at[1]] })),
  }),
};
