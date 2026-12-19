/**
 * An independent check of the band envelope (card DS13): rays along the view direction through the
 * Mesh3D's TRIANGLES, compared with the view's cells at the same point. It shares nothing with
 * `src/section/`: not the solids, not their polygons, not the view's sign (`rightOf` is read off a
 * compass rose, below). `section.test.ts` runs it over the corpus, and plants faults it must find.
 */
import type { CollectedMesh } from "../src/mesh/build.js";
import type { Shell } from "../src/index.js";
import type { Foot, Solid } from "../src/mesh/solids.js";
import type { Band, Cell, Look, SolidClass, View } from "../src/section/envelope.js";

/** Standing on the sheet and looking `up` it, the right hand points right; and so on round. */
const RIGHT_OF: Record<Look, "right" | "left" | "up" | "down"> = {
  up: "right",
  right: "down",
  down: "left",
  left: "up",
};
/** A plan point's coordinate toward a side of the sheet (plan y runs down it). */
const toward = (side: "up" | "down" | "left" | "right", x: number, y: number): number =>
  side === "right" ? x : side === "left" ? -x : side === "down" ? y : -y;

const CLASS: Record<string, SolidClass> = {
  wall: "structure",
  column: "structure",
  slab: "structure",
  roof: "structure",
  door: "secondary",
  window: "secondary",
  opening: "secondary",
  outdoor: "site",
  fence: "site",
};
const ORDER: readonly SolidClass[] = ["structure", "secondary", "site"];

/** One closed shell in the view's axes: its triangles `[u, z, d] × 3` and the box they fill. */
interface Body {
  key: string;
  cls: SolidClass;
  tris: number[][];
  u: [number, number];
  z: [number, number];
  /** Nothing of it is asked about from here up: what of its node a view leaves out under a slope. */
  stop: number;
  /** A footed solid's sloping edges (`solidBodies`). */
  tracks?: Track[];
  /** A plane foot's sloping triangles, exact all over (a fan's are exact at its readings alone). */
  sloping?: number[][];
  /** A fan's body: exact at its readings alone (`solidBodies`). */
  fan?: boolean;
}

function bodiesOf({ mesh, leftOut }: Pick<CollectedMesh, "mesh" | "leftOut">, view: View): Body[] {
  const right = RIGHT_OF[view.look];
  const plane = view.kind === "elevation" ? 0 : toward(view.look, view.at, view.at);
  return mesh.nodes.flatMap((n) => {
    const cls = CLASS[n.kind];
    if (!cls || n.extras.status === "demolish" || (n.kind === "roof" && n.extras.form !== "flat")) return [];
    const stop = leftOut.find((l) => l.key === n.key && l.why === "under-slope")?.from ?? Infinity;
    return n.shells.map((s): Body => {
      const at = (i: number): [number, number, number] => {
        const [x, up, y] = s.positions.slice(3 * i, 3 * i + 3) as [number, number, number];
        return [toward(right, x, y), up, toward(view.look, x, y) - plane];
      };
      const tris: number[][] = [];
      const [u, z]: [[number, number], [number, number]] = [
        [Infinity, -Infinity],
        [Infinity, -Infinity],
      ];
      for (let t = 0; t < s.indices.length; t += 3) {
        const tri = s.indices.slice(t, t + 3).flatMap(at);
        tris.push(tri);
        for (const k of [0, 3, 6]) {
          u[0] = Math.min(u[0], tri[k] as number);
          u[1] = Math.max(u[1], tri[k] as number);
          z[0] = Math.min(z[0], tri[k + 1] as number);
          z[1] = Math.max(z[1], tri[k + 1] as number);
        }
      }
      return { key: n.key, cls, tris, u, z, stop };
    });
  });
}

/** The depths at which the sight line through `(u, z)` passes a body's surface. */
function hits(b: Body, u: number, z: number): number[] {
  if (u < b.u[0] || u > b.u[1] || z < b.z[0] || z > b.z[1] || z >= b.stop) return [];
  const out: number[] = [];
  for (const t of b.tris) {
    const [au, az, ad, bu, bz, bd, cu, cz, cd] = t as [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ];
    const den = (bu - au) * (cz - az) - (cu - au) * (bz - az);
    if (den === 0) continue;
    const p = ((u - au) * (cz - az) - (cu - au) * (z - az)) / den;
    const q = ((bu - au) * (z - az) - (u - au) * (bz - az)) / den;
    if (p < 0 || q < 0 || p + q > 1) continue;
    out.push(ad + p * (bd - ad) + q * (cd - ad));
  }
  return out;
}

export interface Report {
  samples: number;
  /** Points not asked about: a cell's edge is nearer than its rounding. */
  skipped: number;
  wrong: string[];
}

/** mulberry32: a fixed sequence for a fixed seed. */
function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How near (µm) a cell's edge a point may not lie: breakpoints within 2 µm are one, and each is rounded. */
const EDGE_UM = 4;

function ask(bodies: readonly Body[], bands: readonly Band[], view: View, u: number, z: number, into: Report): void {
  const band = bands.find((b) => z > b.z0 && z < b.z1);
  if (band?.cells.some((c) => c.top)) {
    askLeaning(bodies, band, view, u, z, into);
    return;
  }
  const cells = band?.cells ?? [];
  if (cells.some((c) => Math.abs(c.u0 - u) < EDGE_UM || Math.abs(c.u1 - u) < EDGE_UM)) {
    into.skipped++;
    return;
  }
  into.samples++;
  const got: Cell | undefined = cells.find((c) => c.u0 < u && u < c.u1);
  const inside: Body[] = [];
  const seen: Array<{ d: number; b: Body }> = [];
  for (const b of bodies) {
    const beyond = hits(b, u, z).filter((d) => view.kind === "elevation" || d >= 0);
    if (view.kind === "section" && beyond.length % 2 === 1) inside.push(b);
    for (const d of beyond) seen.push({ d, b });
  }
  const say = (why: string): void => {
    into.wrong.push(`${view.kind} ${view.look} (${u}, ${z}): ${why}, got ${JSON.stringify(got ?? null)}`);
  };
  if (inside.length > 0) {
    const cls = ORDER.find((c) => inside.some((b) => b.cls === c));
    if (!got?.cut) say(`inside ${inside[0]?.key}`);
    else if (got.cls !== cls || !inside.some((b) => b.key === got.key && b.cls === cls)) say(`cut as ${cls}`);
    return;
  }
  if (seen.length === 0) {
    if (got) say("nothing there");
    return;
  }
  const near = Math.min(...seen.map((s) => s.d));
  if (!got || got.cut) {
    say(`a face at ${near}`);
    return;
  }
  const slope = (got.d1 - got.d0) / (got.u1 - got.u0);
  const off = 3 + 3 * Math.abs(slope);
  const depth = got.d0 + slope * (u - got.u0);
  if (Math.abs(depth - near) > off) say(`nearest at ${near}, not ${depth}`);
  else if (!seen.some((s) => s.d <= near + 2 * off && s.b.key === got.key && s.b.cls === got.cls))
    say(`nearest is ${seen.find((s) => s.d === near)?.b.key}`);
}

/**
 * `ask` in a band a sloping foot moves: each cell is the trapezoid from its foot to its `top`, its face the segment
 * between its two ends at that height. A point nearer a cell's side than the rounding, measured square to the
 * side, is not asked about.
 */
function askLeaning(bodies: readonly Body[], band: Band, view: View, u: number, z: number, into: Report): void {
  const f = (z - band.z0) / (band.z1 - band.z0);
  const at = (c: Cell) => {
    const t = c.top ?? c;
    const lerp = (a: number, b: number): number => a + (b - a) * f;
    return { u0: lerp(c.u0, t.u0), u1: lerp(c.u1, t.u1), d0: lerp(c.d0, t.d0), d1: lerp(c.d1, t.d1) };
  };
  const h = band.z1 - band.z0;
  const near = (a: number, b: number): boolean => {
    // The side from (a, z0) to (b, z1), and the point's distance from it, square to it.
    const off = (u - a - ((b - a) * (z - band.z0)) / h) * h;
    return Math.abs(off) < EDGE_UM * Math.hypot(h, b - a);
  };
  if (band.cells.some((c) => near(c.u0, (c.top ?? c).u0) || near(c.u1, (c.top ?? c).u1))) {
    into.skipped++;
    return;
  }
  into.samples++;
  const cell = band.cells.find((c) => {
    const x = at(c);
    return x.u0 < u && u < x.u1;
  });
  const got = cell ? { ...cell, ...at(cell) } : undefined;
  const inside: Body[] = [];
  const seen: Array<{ d: number; b: Body }> = [];
  for (const b of bodies) {
    const beyond = hits(b, u, z).filter((d) => view.kind === "elevation" || d >= 0);
    if (view.kind === "section" && beyond.length % 2 === 1) inside.push(b);
    for (const d of beyond) seen.push({ d, b });
  }
  const say = (why: string): void => {
    into.wrong.push(`${view.kind} ${view.look} (${u}, ${z}): ${why}, got ${JSON.stringify(got ?? null)}`);
  };
  if (inside.length > 0) {
    const cls = ORDER.find((c) => inside.some((b) => b.cls === c));
    if (!got?.cut) say(`inside ${inside[0]?.key}`);
    else if (got.cls !== cls || !inside.some((b) => b.key === got.key && b.cls === cls)) say(`cut as ${cls}`);
    return;
  }
  if (seen.length === 0) {
    if (got) say("nothing there");
    return;
  }
  const nearest = Math.min(...seen.map((s) => s.d));
  if (!got || got.cut) {
    say(`a face at ${nearest}`);
    return;
  }
  const slope = got.u1 === got.u0 ? 0 : (got.d1 - got.d0) / (got.u1 - got.u0);
  const off = 3 + 3 * Math.abs(slope);
  const depth = got.d0 + slope * (u - got.u0);
  if (Math.abs(depth - nearest) > off) say(`nearest at ${nearest}, not ${depth}`);
  else if (!seen.some((s) => s.d <= nearest + 2 * off && s.b.key === got.key && s.b.cls === got.cls))
    say(`nearest is ${seen.find((s) => s.d === nearest)?.b.key}`);
}

/**
 * Where two upright faces cross in plan, off the triangles: an even scatter of points is blind to a
 * crossing missed (the research's §4.3), so points are aimed beside each one.
 */
function crossings(bodies: readonly Body[]): Array<{ u: number; z: number; d: number }> {
  interface Edge {
    a: [number, number];
    b: [number, number];
    z: [number, number];
  }
  const edges: Edge[] = bodies.flatMap((b) => {
    const known = new Set<string>();
    return b.tris.flatMap((t) => {
      const ps = [0, 3, 6].map((k): [number, number] => [t[k] as number, t[k + 2] as number]);
      ps.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
      const [a, m, c] = ps as [[number, number], [number, number], [number, number]];
      // An upright face: its three corners lie on one plan line.
      if ((m[0] - a[0]) * (c[1] - a[1]) !== (m[1] - a[1]) * (c[0] - a[0]) || a[0] === c[0]) return [];
      const name = `${a},${c}`;
      if (known.has(name)) return [];
      known.add(name);
      return [{ a, b: c, z: [b.z[0], Math.min(b.z[1], b.stop)] }];
    });
  });
  edges.sort((p, q) => p.a[0] - q.a[0]);
  const out: Array<{ u: number; z: number; d: number }> = [];
  edges.forEach((e, i) => {
    for (let j = i + 1; j < edges.length; j++) {
      const f = edges[j] as Edge;
      if (f.a[0] >= e.b[0]) break;
      if (e.a[1] === e.b[1] && f.a[1] === f.b[1]) continue;
      const [z0, z1] = [Math.max(e.z[0], f.z[0]), Math.min(e.z[1], f.z[1])];
      if (z0 >= z1) continue;
      const on = (g: Edge, u: number): number => g.a[1] + ((g.b[1] - g.a[1]) * (u - g.a[0])) / (g.b[0] - g.a[0]);
      const [a, b] = [f.a[0], Math.min(e.b[0], f.b[0])];
      const [da, db] = [on(e, a) - on(f, a), on(e, b) - on(f, b)];
      // A true crossing, not two ends that round to one point.
      if (Math.abs(da) < 5 || Math.abs(db) < 5 || da > 0 === db > 0) continue;
      const u = a + ((b - a) * da) / (da - db);
      out.push({ u, z: (z0 + z1) / 2, d: on(e, u) });
    }
  });
  return out;
}

export interface Checked {
  uniform: Report;
  aimed: Report;
  /** The crossings that are the nearest thing on their sight line, so a view that misses one is wrong. */
  crossings: number;
  /** The sloping edges points were aimed beside (`checkSolids`, where a solid has a foot). */
  slopes?: number;
  /** The seen lines where a plane foot's soffit meets another body's face, points aimed beside each. */
  meets?: number;
}

/** Ask `bands` about `count` points over the whole view, and about points beside every crossing seen. */
export function check(
  of: Pick<CollectedMesh, "mesh" | "leftOut">,
  view: View,
  bands: readonly Band[],
  count: number,
  seed = 1,
): Checked {
  return run(bodiesOf(of, view), view, bands, count, seed);
}

/**
 * `check` for hand-made solids (card DS15), some with a sloping foot: the bodies are the check's own closed
 * solids built from each `Solid` and its `Foot` (`solidBodies`), never the mesh's open treads. Points are aimed
 * as well on both sides of every sloping edge. `heights`: ask the even scatter only just above these (a fan's
 * readings, where § 9.3 has the drawing exact).
 */
export function checkSolids(
  solids: readonly Solid[],
  view: View,
  bands: readonly Band[],
  count: number,
  seed = 1,
  heights?: readonly number[],
): Checked {
  return run(solidBodies(solids, view), view, bands, count, seed, heights);
}

function run(
  bodies: readonly Body[],
  view: View,
  bands: readonly Band[],
  count: number,
  seed: number,
  heights?: readonly number[],
): Checked {
  const report = (): Report => ({ samples: 0, skipped: 0, wrong: [] });
  const out: Checked = { uniform: report(), aimed: report(), crossings: 0 };
  const least = (f: (b: Body) => number): number => bodies.reduce((m, b) => Math.min(m, f(b)), Infinity);
  const most = (f: (b: Body) => number): number => bodies.reduce((m, b) => Math.max(m, f(b)), -Infinity);
  const [u0, u1] = [least((b) => b.u[0]), most((b) => b.u[1])];
  const [z0, z1] = [least((b) => b.z[0]), most((b) => b.z[1])];
  const rnd = random(seed);
  // Off every whole micrometre, so no sight line runs along an edge.
  const off = (v: number): number => Math.floor(v) + 0.5;
  const go = (u: number, z: number, into: Report): void => ask(bodies, bands, view, off(u), off(z) + 0.25, into);
  // At a reading itself, a hair above it: a fan's edges there move several micrometres a micrometre of height,
  // and between readings the drawing is straight (§ 9.3) where the check's own body is not.
  const reading = (u: number, h: number, into: Report): void => ask(bodies, bands, view, off(u), h + 1 / 1024, into);
  if (heights)
    for (let i = 0; i < count; i++) {
      const u = u0 + (u1 - u0) * rnd();
      reading(u, heights[Math.floor(rnd() * heights.length)] as number, out.uniform);
    }
  else for (let i = 0; i < count; i++) go(u0 + (u1 - u0) * rnd(), z0 + (z1 - z0) * rnd(), out.uniform);
  for (const c of crossings(bodies)) {
    if (view.kind === "section" && c.d < 0) continue;
    const nearest = Math.min(
      ...bodies.flatMap((b) => hits(b, off(c.u), off(c.z) + 0.25)).filter((d) => view.kind === "elevation" || d >= 0),
    );
    if (nearest < c.d - 50) continue;
    out.crossings++;
    for (const by of [8, 60, 400, 2500]) for (const side of [-1, 1]) go(c.u + side * by, c.z, out.aimed);
  }
  if (bodies.some((b) => b.tracks)) out.slopes = 0;
  for (const b of bodies)
    for (const t of b.tracks ?? []) {
      out.slopes = (out.slopes as number) + 1;
      const [du, dz] = [t.b[0] - t.a[0], t.b[1] - t.a[1]];
      const len = Math.hypot(du, dz);
      for (const by of [8, 60, 400, 2500])
        for (const side of [-1, 1]) {
          if (!t.exact) {
            // A fan's edge: exact only at its two readings, and asked about there, beside it along the view.
            for (const [u, z] of [t.a, t.b]) reading(u + side * by, z, out.aimed);
            continue;
          }
          // Square to the edge, a quarter, half and three quarters along it.
          for (const s of [0.25, 0.5, 0.75])
            go(t.a[0] + du * s - (side * by * dz) / len, t.a[1] + dz * s + (side * by * du) / len, out.aimed);
        }
    }
  // Where a sloping face meets another body's face: their line of meeting, seen, is where the view changes.
  if (bodies.some((b) => b.sloping)) out.meets = 0;
  for (const b of bodies)
    for (const t of b.sloping ?? [])
      for (const other of bodies) {
        // A fan's body is exact at its readings alone, and the line where it is met runs between them.
        if (other === b || other.fan) continue;
        for (const s of other.tris) {
          const seg = meeting(t, s);
          if (!seg) continue;
          const [p, q] = seg as [[number, number, number], [number, number, number]];
          const [du, dz] = [q[0] - p[0], q[1] - p[1]];
          const len = Math.hypot(du, dz);
          if (len < 1) continue;
          let seen = false;
          for (let i = 0; i < 8; i++) {
            const k = (i + 0.5) / 8;
            const [u, z, d] = [p[0] + du * k, p[1] + dz * k, p[2] + (q[2] - p[2]) * k];
            if (view.kind === "section" && d < 0) continue;
            const ds = bodies.flatMap((x) => hits(x, off(u), off(z) + 0.25));
            const nearest = Math.min(...ds.filter((x) => view.kind === "elevation" || x >= 0));
            if (nearest < d - 50) continue;
            seen = true;
            for (const by of [8, 60, 400, 2500])
              for (const side of [-1, 1]) go(u - (side * by * dz) / len, z + (side * by * du) / len, out.aimed);
          }
          if (seen) out.meets = (out.meets as number) + 1;
        }
      }
  return out;
}

/** The segment two triangles `[u, z, d] × 3` share, if they cross; `undefined` where they only touch or miss. */
function meeting(t: readonly number[], s: readonly number[]): [number[], number[]] | undefined {
  const pt = (x: readonly number[], i: number): number[] => [
    x[3 * i] as number,
    x[3 * i + 1] as number,
    x[3 * i + 2] as number,
  ];
  const sub = (a: number[], b: number[]): number[] => [a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!];
  const cross = (a: number[], b: number[]): number[] => [
    a[1]! * b[2]! - a[2]! * b[1]!,
    a[2]! * b[0]! - a[0]! * b[2]!,
    a[0]! * b[1]! - a[1]! * b[0]!,
  ];
  const dot = (a: number[], b: number[]): number => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
  const T = [0, 1, 2].map((i) => pt(t, i));
  const S = [0, 1, 2].map((i) => pt(s, i));
  const normal = (x: number[][]): number[] => cross(sub(x[1]!, x[0]!), sub(x[2]!, x[0]!));
  const [nt, ns] = [normal(T), normal(S)];
  const dir = cross(nt, ns);
  if (Math.hypot(dir[0]!, dir[1]!, dir[2]!) < 1e-9 * Math.hypot(...nt) * Math.hypot(...ns)) return undefined;
  /** Where triangle `x` crosses the plane through `o` square to `n`: two points, or none. */
  const cut = (x: number[][], n: number[], o: number[]): number[][] | undefined => {
    const ds = x.map((p) => dot(n, sub(p, o)));
    const out: number[][] = [];
    x.forEach((p, i) => {
      const j = (i + 1) % 3;
      const [a, b] = [ds[i]!, ds[j]!];
      if (a === 0) out.push(p);
      if ((a < 0 && b > 0) || (a > 0 && b < 0)) {
        const k = a / (a - b);
        const q = x[j]!;
        out.push([p[0]! + (q[0]! - p[0]!) * k, p[1]! + (q[1]! - p[1]!) * k, p[2]! + (q[2]! - p[2]!) * k]);
      }
    });
    return out.length >= 2 ? out.slice(0, 2) : undefined;
  };
  const [a, b] = [cut(T, ns, S[0]!), cut(S, nt, T[0]!)];
  if (!a || !b) return undefined;
  const along = (p: number[]): number => dot(dir, p);
  const [a0, a1] = [along(a[0]!), along(a[1]!)];
  const [lo, hi] = [
    Math.max(Math.min(a0, a1), Math.min(along(b[0]!), along(b[1]!))),
    Math.min(Math.max(a0, a1), Math.max(along(b[0]!), along(b[1]!))),
  ];
  if (!(lo < hi) || a0 === a1) return undefined;
  const on = (v: number): number[] => {
    const k = (v - a0) / (a1 - a0);
    return [0, 1, 2].map((i) => a[0]![i]! + (a[1]![i]! - a[0]![i]!) * k);
  };
  return [on(lo), on(hi)];
}

/** A sloping edge of a body in the view, `[u, z]` at each end; `exact`: the body is exact all along it. */
interface Track {
  a: [number, number];
  b: [number, number];
  exact: boolean;
}

/**
 * Where a foot is at height `h`, as a function of plan points: below 0 where the foot is under `h` (the solid
 * is there), 0 on its level line, above where it is over `h`. Read off `Foot` alone (§ 9.3: a fan's level lines
 * run through its apex, each at the share its distances from the two sides give).
 */
function underAt(foot: Foot, h: number): (x: number, y: number) => number {
  if (foot.kind === "plane") {
    const [dx, dy] = [foot.to[0] - foot.from[0], foot.to[1] - foot.from[1]];
    const sq = dx * dx + dy * dy;
    return (x, y) => foot.z0 + ((foot.z1 - foot.z0) * ((x - foot.from[0]) * dx + (y - foot.from[1]) * dy)) / sq - h;
  }
  const unit = (p: readonly [number, number]): [number, number] => {
    const [x, y] = [p[0] - foot.apex[0], p[1] - foot.apex[1]];
    const l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  const [a, b] = [unit(foot.from), unit(foot.to)];
  const s = (h - foot.z0) / (foot.z1 - foot.z0);
  const sign = foot.z1 > foot.z0 ? 1 : -1;
  return (x, y) => {
    const [vx, vy] = [x - foot.apex[0], y - foot.apex[1]];
    const [d0, d1] = [Math.abs(a[0] * vy - a[1] * vx), Math.abs(b[0] * vy - b[1] * vx)];
    // The foot's share here is d0 / (d0 + d1); it is under h where that share is on h's near side.
    return sign * ((1 - s) * d0 - s * d1);
  };
}

/** The foot's height at a plan point (not at a fan's apex). */
function footAtPoint(foot: Foot, p: readonly [number, number]): number {
  if (foot.kind === "plane") return underAt(foot, 0)(p[0], p[1]);
  const unit = (q: readonly [number, number]): [number, number] => {
    const [x, y] = [q[0] - foot.apex[0], q[1] - foot.apex[1]];
    const l = Math.hypot(x, y);
    return [x / l, y / l];
  };
  const [a, b] = [unit(foot.from), unit(foot.to)];
  const [vx, vy] = [p[0] - foot.apex[0], p[1] - foot.apex[1]];
  const [d0, d1] = [Math.abs(a[0] * vy - a[1] * vx), Math.abs(b[0] * vy - b[1] * vx)];
  return foot.z0 + ((foot.z1 - foot.z0) * d0) / (d0 + d1);
}

/**
 * The heights at which a footed solid's horizontal section changes its corners: its bottom and top, where the
 * foot passes a corner of its ring, the foot's own ends, and a fan's quarter risers. A fan's drawing is exact at
 * these (§ 9.3).
 */
export function readingsOf(s: Solid): number[] {
  const foot = s.foot;
  if (!foot) return [s.z0, s.z1];
  const ring = s.rings[0] as Array<[number, number]>;
  const hs = [s.z0, s.z1, foot.z0, foot.z1];
  for (const p of ring)
    if (foot.kind === "plane" || p[0] !== foot.apex[0] || p[1] !== foot.apex[1]) hs.push(footAtPoint(foot, p));
  if (foot.kind === "fan") for (const i of [1, 2, 3]) hs.push(foot.z0 + ((foot.z1 - foot.z0) * i) / 4);
  return [...new Set(hs.filter((h) => h >= s.z0 && h <= s.z1))].sort((a, b) => a - b);
}

/**
 * Every solid as a closed body of triangles in the view: between each two of its readings, its section at the
 * lower and at the upper reading joined corner to corner, with a cap at its foot and its top. A plane foot's is
 * exact (its section moves straight); a fan's is exact at the readings. A ring with a hole is not taken.
 */
function solidBodies(solids: readonly Solid[], view: View): Body[] {
  const right = RIGHT_OF[view.look];
  const plane = view.kind === "elevation" ? 0 : toward(view.look, view.at, view.at);
  const at = (x: number, y: number, z: number): [number, number, number] => [
    toward(right, x, y),
    z,
    toward(view.look, x, y) - plane,
  ];
  return solids.map((s): Body => {
    if (s.rings.length !== 1) throw new Error(`${s.key}: the check takes no ring with a hole`);
    const cls = CLASS[s.kind] as SolidClass;
    const ring = s.rings[0] as Array<[number, number]>;
    const foot = s.foot;
    const hs = readingsOf(s);
    type Tag = { ring: number } | { edge: number };
    const tris: number[][] = [];
    const tracks: Track[] = [];
    const tri = (p: number[], q: number[], r: number[]): void => {
      tris.push([...p, ...q, ...r]);
    };
    let first: number[][] | undefined;
    let last: number[][] | undefined;
    for (let n = 0; n + 1 < hs.length; n++) {
      const [ha, hb] = [hs[n] as number, hs[n + 1] as number];
      const under = (h: number) => (foot ? underAt(foot, h) : () => -1);
      const mid = under((ha + hb) / 2);
      const g = ring.map((p) => mid(p[0], p[1]));
      const tags: Tag[] = [];
      ring.forEach((_, i) => {
        const j = (i + 1) % ring.length;
        const [a, b] = [g[i] as number, g[j] as number];
        if (a <= 0) tags.push({ ring: i });
        if ((a < 0 && b > 0) || (a > 0 && b < 0)) tags.push({ edge: i });
      });
      if (tags.length < 3) continue;
      const place = (h: number): number[][] => {
        const f = under(h);
        return tags.map((tag) => {
          if ("ring" in tag) {
            const p = ring[tag.ring] as [number, number];
            return at(p[0], p[1], h);
          }
          const [p, q] = [ring[tag.edge] as [number, number], ring[(tag.edge + 1) % ring.length] as [number, number]];
          const [a, b] = [f(p[0], p[1]), f(q[0], q[1])];
          const t = a === b ? 0 : Math.min(1, Math.max(0, a / (a - b)));
          return at(p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, h);
        });
      };
      const [lo, hi] = [place(ha), place(hb)];
      first ??= lo;
      last = hi;
      lo.forEach((p, k) => {
        const k1 = (k + 1) % lo.length;
        tri(p, lo[k1] as number[], hi[k1] as number[]);
        tri(p, hi[k1] as number[], hi[k] as number[]);
        const q = hi[k] as number[];
        if ("edge" in (tags[k] as Tag) && p[0] !== q[0])
          tracks.push({ a: [p[0] as number, ha], b: [q[0] as number, hb], exact: foot?.kind !== "fan" });
      });
    }
    for (const cap of [first, last])
      if (cap)
        for (let k = 1; k + 1 < cap.length; k++) tri(cap[0] as number[], cap[k] as number[], cap[k + 1] as number[]);
    const us = tris.flatMap((t) => [t[0], t[3], t[6]] as number[]);
    const zs = tris.flatMap((t) => [t[1], t[4], t[7]] as number[]);
    const span = (xs: number[]): [number, number] => [Math.min(...xs), Math.max(...xs)];
    // Sloping: neither upright (its plan is a line) nor level.
    const sloping = tris.filter((t) => {
      const [au, az, ad, bu, bz, bd, cu, cz, cd] = t as [
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
        number,
      ];
      const upright = Math.abs((bu - au) * (cd - ad) - (bd - ad) * (cu - au)) < 1;
      return !upright && !(az === bz && bz === cz);
    });
    return {
      key: s.key,
      cls,
      tris,
      u: span(us),
      z: span(zs),
      stop: Infinity,
      ...(foot ? { tracks } : {}),
      ...(foot?.kind === "fan" ? { fan: true } : {}),
      ...(foot?.kind === "plane" ? { sloping } : {}),
    };
  });
}

/**
 * Five ways an envelope goes wrong, each as the cells it would have given. The check must find every one
 * (`farthest` reads the view from behind: its nearest face is this view's farthest).
 */
/** A cell's top (`Cell.top`, card DS15) turned as `f` turns its foot; none where it has none. */
const turned = (c: Cell, f: (t: NonNullable<Cell["top"]>) => NonNullable<Cell["top"]>): Partial<Cell> =>
  c.top ? { top: f(c.top) } : {};

export const FAULTS = {
  mirrored: (bands: readonly Band[]): Band[] =>
    bands.map((b) => ({
      ...b,
      cells: b.cells
        .map((c) => ({
          ...c,
          u0: -c.u1,
          u1: -c.u0,
          d0: c.d1,
          d1: c.d0,
          ...turned(c, (t) => ({ u0: -t.u1, u1: -t.u0, d0: t.d1, d1: t.d0 })),
        }))
        .reverse(),
    })),
  farthest: (behind: readonly Band[]): Band[] =>
    behind.map((b) => ({
      ...b,
      cells: b.cells
        .map((c) => ({
          ...c,
          u0: -c.u1,
          u1: -c.u0,
          d0: -c.d1,
          d1: -c.d0,
          ...turned(c, (t) => ({ u0: -t.u1, u1: -t.u0, d0: -t.d1, d1: -t.d0 })),
        }))
        .reverse(),
    })),
  /** The crossings of the plane paired from the second on: the gaps are cut and the solids are not. */
  pairedOffByOne: (bands: readonly Band[]): Band[] =>
    bands.map((b) => {
      const cut = b.cells.filter((c) => c.cut);
      return {
        ...b,
        cells: cut.slice(1).map((c, i) => {
          const p = cut[i] as Cell;
          return { ...c, u0: p.u1, u1: c.u0, ...turned(c, (t) => ({ ...t, u0: (p.top ?? p).u1, u1: t.u0 })) };
        }),
      };
    }),
  /** Two faces that cross taken as one, the wider of their two cells over both. */
  crossingMissed: (bands: readonly Band[]): Band[] =>
    bands.map((b) => {
      const cells: Cell[] = [];
      for (const c of b.cells) {
        const p = cells[cells.length - 1];
        // A cell a foot leans is left as it is: the faults of a foot are `SOLID_FAULTS`'.
        if (!p || p.cut || c.cut || p.top || c.top || p.u1 !== c.u0 || p.key === c.key || Math.abs(p.d1 - c.d0) > 2) {
          cells.push(c);
          continue;
        }
        const wide = p.u1 - p.u0 >= c.u1 - c.u0 ? p : c;
        const on = (u: number): number => wide.d0 + ((wide.d1 - wide.d0) * (u - wide.u0)) / (wide.u1 - wide.u0);
        cells[cells.length - 1] = { ...wide, u0: p.u0, u1: c.u1, d0: on(p.u0), d1: on(c.u1) };
      }
      return { ...b, cells };
    }),
  /** `crossingMissed` in a band a foot moves (card DS15): two leaned cells whose faces cross, taken as one. */
  leaningCrossingMissed: (bands: readonly Band[]): Band[] =>
    bands.map((b) => {
      const cells: Cell[] = [];
      for (const c of b.cells) {
        const p = cells[cells.length - 1];
        const [pt, ct] = [p?.top, c.top];
        if (
          !p ||
          !pt ||
          !ct ||
          p.cut ||
          c.cut ||
          p.u1 !== c.u0 ||
          pt.u1 !== ct.u0 ||
          p.key === c.key ||
          Math.abs(p.d1 - c.d0) > 2 ||
          Math.abs(pt.d1 - ct.d0) > 2
        ) {
          cells.push(c);
          continue;
        }
        const wide = p.u1 - p.u0 >= c.u1 - c.u0 ? p : c;
        const top = wide.top as NonNullable<Cell["top"]>;
        const on = (x: { u0: number; u1: number; d0: number; d1: number }, u: number): number =>
          x.u1 === x.u0 ? x.d0 : x.d0 + ((x.d1 - x.d0) * (u - x.u0)) / (x.u1 - x.u0);
        cells[cells.length - 1] = {
          ...wide,
          u0: p.u0,
          u1: c.u1,
          d0: on(wide, p.u0),
          d1: on(wide, c.u1),
          top: { u0: pt.u0, u1: ct.u1, d0: on(top, pt.u0), d1: on(top, ct.u1) },
        };
      }
      return { ...b, cells };
    }),
};

/**
 * Two ways a sloping foot goes wrong (card DS15), each as the solids that would give it; the view drawn from them
 * is checked against the true solids, and the check must find both.
 */
export const SOLID_FAULTS = {
  /** Every soffit slopes the wrong way: the foot's two heights swapped. */
  soffitReversed: (solids: readonly Solid[]): Solid[] =>
    solids.map((s) => (s.foot ? { ...s, foot: { ...s.foot, z0: s.foot.z1, z1: s.foot.z0 } } : s)),
  /** Every footed solid mirrored along its run, about the middle of its foot's run: its ring and its foot. */
  mirroredAlongRun: (solids: readonly Solid[]): Solid[] =>
    solids.map((s) => {
      const f = s.foot;
      if (!f) return s;
      const [ox, oy] = [(f.from[0] + f.to[0]) / 2, (f.from[1] + f.to[1]) / 2];
      const [dx, dy] = [f.to[0] - f.from[0], f.to[1] - f.from[1]];
      const sq = dx * dx + dy * dy;
      const flip = (p: readonly [number, number]): [number, number] => {
        const k = (2 * ((p[0] - ox) * dx + (p[1] - oy) * dy)) / sq;
        return [Math.round(p[0] - k * dx), Math.round(p[1] - k * dy)];
      };
      const rings = s.rings.map((r) => r.map(flip).reverse());
      const foot: Foot =
        f.kind === "plane"
          ? { ...f, from: flip(f.from), to: flip(f.to) }
          : { ...f, apex: flip(f.apex), from: flip(f.from), to: flip(f.to) };
      return { ...s, rings, foot };
    }),
};

/** A shell off its triangles alone: twice the plan area at its top, at its foot, and at any other height or slope. */
function plansOf(s: Shell, z0: number, z1: number): bigint[] {
  const out = [0n, 0n, 0n];
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = s.indices.slice(t, t + 3).map((i) => s.positions.slice(3 * i, 3 * i + 3)) as [
      number[],
      number[],
      number[],
    ];
    const by = (p: number[], k: number): bigint => BigInt((p[k] as number) - (a[k] as number));
    const twice = by(b, 0) * by(c, 2) - by(b, 2) * by(c, 0);
    const all = (z: number): boolean => a[1] === z && b[1] === z && c[1] === z;
    const at = all(z1) ? 0 : all(z0) ? 1 : 2;
    out[at] = (out[at] as bigint) + (twice < 0n ? -twice : twice);
  }
  return out;
}

/** The heights of the corners of a shell's triangles that neither stand upright nor lie level. */
function slopingHeights(s: Shell): number[] {
  const out: number[] = [];
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = s.indices.slice(t, t + 3).map((i) => s.positions.slice(3 * i, 3 * i + 3)) as [
      number[],
      number[],
      number[],
    ];
    const by = (p: number[], k: number): bigint => BigInt((p[k] as number) - (a[k] as number));
    const upright = by(b, 0) * by(c, 2) === by(b, 2) * by(c, 0);
    if (!upright && !(a[1] === b[1] && b[1] === c[1])) out.push(a[1] as number, b[1] as number, c[1] as number);
  }
  return out;
}

/** Twice the area inside a solid's rings: its outline less its holes. */
const areaOf = (s: Solid): bigint =>
  s.rings.reduce((sum, r, i) => {
    const twice = r.reduce((t, a, k) => {
      const b = r[(k + 1) % r.length] as [number, number];
      return t + BigInt(a[0]) * BigInt(b[1]) - BigInt(b[0]) * BigInt(a[1]);
    }, 0n);
    const size = twice < 0n ? -twice : twice;
    return i === 0 ? size : sum - size;
  }, 0n);

/**
 * T1: every shell of the mesh is a kept solid (upright sides, both caps the solid's own area and box) or is
 * counted as left out. Under a sloped roof (one a storey, in the plans asked about) what is left out starts at
 * the lowest point of any sloping top of the outer walls, failing those of any wall, failing that of any post,
 * or at the node's own lowest where that is lower; it ends at the node's highest, and no solid of the node
 * stands above its start. What is not so, by name.
 */
export function unlikeItsShell({ mesh, solids, leftOut }: CollectedMesh): string[] {
  const out: string[] = [];
  const of = new Map<string, Solid[]>();
  for (const s of solids) of.set(s.key, [...(of.get(s.key) ?? []), s]);
  const least = (xs: readonly number[]): number => xs.reduce((a, b) => Math.min(a, b), Infinity);
  const most = (xs: readonly number[]): number => xs.reduce((a, b) => Math.max(a, b), -Infinity);
  const stopOf = (level: number): number => {
    const on = mesh.nodes.filter((n) => n.level === level && n.extras.status !== "demolish");
    const walls = on.filter((n) => n.kind === "wall");
    const lows = [walls.filter((n) => n.extras.category === "exterior"), walls, on.filter((n) => n.kind === "column")];
    return (
      lows.map((ns) => least(ns.flatMap((n) => n.shells.flatMap(slopingHeights)))).find(Number.isFinite) ?? Infinity
    );
  };
  for (const n of mesh.nodes) {
    const left = leftOut.filter((l) => l.key === n.key);
    if (left.some((l) => l.why === "under-slope")) {
      const stop = stopOf(n.level);
      const heights = (s: Shell): number[] => s.positions.filter((_, i) => i % 3 === 1);
      // An opening's parts are level: each above the stop is left out from there, or from its own foot.
      const own = n.shells.flatMap(slopingHeights);
      const high = n.shells.map(heights).filter((zs) => most(zs) > stop);
      const from = own.length > 0 ? Math.min(stop, least(own)) : least(high.map((zs) => Math.max(stop, least(zs))));
      const to = own.length > 0 ? most(own) : most(high.flat());
      if (left.length !== 1 || left[0]?.from !== from || left[0]?.to !== to) out.push(`${n.key}: not ${from} to ${to}`);
      if ((of.get(n.key) ?? []).some((s) => s.z1 > from)) out.push(`${n.key}: a solid above ${from}`);
      continue;
    }
    const mine = of.get(n.key) ?? [];
    const gone = left.reduce((s, l) => s + l.shells, 0);
    if (mine.length + gone !== n.shells.length)
      out.push(`${n.key}: ${mine.length} solids and ${gone} left out of ${n.shells.length}`);
    if (gone > 0) {
      if (mine.length > 0) out.push(`${n.key}: partly left out`);
      continue;
    }
    n.shells.forEach((shell, i) => {
      const s = mine[i];
      if (!s) return;
      const area = areaOf(s);
      const [top, foot, other] = plansOf(shell, s.z0, s.z1);
      const box = (xs: number[]): string =>
        `${xs.reduce((a, b) => Math.min(a, b))},${xs.reduce((a, b) => Math.max(a, b))}`;
      const same = [0, 1].every(
        (k) =>
          box(s.rings.flat().map((p) => p[k] as number)) ===
          box(shell.positions.filter((_, j) => j % 3 === (k === 0 ? 0 : 2))),
      );
      if (top !== area || foot !== area || other !== 0n || !same) out.push(`${n.key} shell ${i}`);
    });
  }
  return out;
}
