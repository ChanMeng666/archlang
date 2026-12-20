/**
 * An oracle for the roof plan (card DS23, `docs/plans/drawing-set/design/roof-plan.md` § 9) that shares no code
 * with `src/roofplan/`: it reads the core's own roof surfaces (`resolvePlan`, millimetres, never the Scene3D's
 * micrometre planes), with its own point-in-polygon (a ray cast) and its own plane through three of a surface's
 * points. Only the tops of walls with their own height, which the core gives as no surface, are read off the
 * Scene3D as data.
 *
 * - Every drawn roof line, sampled every 50 mm, lies on an edge of some surface, and no surface stands higher
 *   there with the point strictly inside it.
 * - Every stretch of a surface's edge that is not drawn has a higher surface over its middle, or another surface's
 *   edge as high or higher along it (the one line drawn once).
 * - Every arrow lies on its plane with its tail above its head, pointing straight down the slope; every pitch is
 *   the core plane's, to one decimal; every eaves level is the core's `datum.z`, on its `datum.line`.
 */
import { resolvePlan, type World } from "@chanmeng666/archlang";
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
  edgesRoof?: boolean;
  datum?: { z: number; line?: [P, P] };
  slope?: [number, number];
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
export function surfacesOf(source: string, world: World, scene: Scene3D): Surface[] {
  const res = resolvePlan(source, { world });
  const storeys =
    res.levels.length > 0 ? res.levels.map((l) => ({ level: l.level, ir: l.ir })) : [{ level: 1, ir: res.ir }];
  const out: Surface[] = [];
  for (const { level, ir } of storeys) {
    if (!ir) continue;
    const up = ir.elevation * 1000;
    const roofs = ir.elements.filter((e) => e.kind === "roof");
    roofs.forEach((roof, n) => {
      if (roof.kind !== "roof") return;
      const outline = roof.ring.map((p): P => [p.x * 1000, p.y * 1000]);
      (roof.surfaces ?? [])
        .filter((s) => s.kind === "roof")
        .forEach((s, plane) => {
          const ring = s.ring.map((p): P => [p.x * 1000, p.y * 1000]);
          const at = s.z.map((v) => up + v * 1000);
          const { z, slope } = threePoint(ring, at);
          out.push({
            key: `${level}#${n}`,
            plane,
            rings: [ring],
            z,
            at,
            outline: edges(ring).map(([a, b]) =>
              edges(outline).some(([c, d]) => near(a, c, d) <= ON && near(b, c, d) <= ON),
            ),
            edgesRoof: roof.edges !== undefined,
            datum: {
              z: up + s.datum.z * 1000,
              ...(s.datum.line ? { line: s.datum.line.map((p): P => [p.x * 1000, p.y * 1000]) as [P, P] } : {}),
            },
            slope,
          });
        });
    });
  }
  for (const l of scene.levels)
    for (const w of l.walls) {
      if (!w.heightAuthored) continue;
      const top = l.elevation + w.height;
      for (const f of w.footprint)
        out.push({ key: `wall:${l.level}:${w.id}`, plane: 0, rings: [f.outer, ...(f.holes ?? [])], z: () => top });
    }
  return out;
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

export interface Verdict {
  /** How many points or records each check looked at. */
  counts: { lines: number; undrawn: number; arrows: number; pitches: number; eaves: number };
  wrong: { lines: string[]; undrawn: string[]; arrows: string[]; pitches: string[]; eaves: string[] };
}

/** Whether a point of surface `self`'s own height `h` is the highest there: nothing strictly over it stands higher. */
const highest = (p: P, h: number, all: readonly Surface[], self?: Surface): boolean =>
  !all.some((s) => s !== self && strictlyIn(p, s) && s.z(p[0], p[1]) > h + TOL);

/** The oracle's verdict on a roof plan of the plan the surfaces were read from. */
export function check(rp: RoofPlan, all: readonly Surface[]): Verdict {
  const v: Verdict = {
    counts: { lines: 0, undrawn: 0, arrows: 0, pitches: 0, eaves: 0 },
    wrong: { lines: [], undrawn: [], arrows: [], pitches: [], eaves: [] },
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
      const joins = at !== undefined && !(s.outline as boolean[])[e];
      const [za, zb] = at ? [at[e] as number, at[(e + 1) % at.length] as number] : [s.z(a[0], a[1]), s.z(b[0], b[1])];
      // An `edges` roof's joins, and any join whose ends are not level (a hip), are not drawn in this step.
      if (joins && (s.edgesRoof || Math.abs(za - zb) > TOL)) return;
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
  return v;
}

/** The four faults § 9 plants, each in a roof plan's data (or, for the hiding, in the Scene3D it is worked from). */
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
};
