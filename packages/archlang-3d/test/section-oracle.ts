/**
 * An independent check of the band envelope (card DS13): rays along the view direction through the
 * Mesh3D's TRIANGLES, compared with the view's cells at the same point. It shares nothing with
 * `src/section/`: not the solids, not their polygons, not the view's sign (`rightOf` is read off a
 * compass rose, below). `section.test.ts` runs it over the corpus, and plants faults it must find.
 */
import type { CollectedMesh } from "../src/mesh/build.js";
import type { Mesh3D, MeshNode, Shell } from "../src/index.js";
import type { Scene3D } from "../src/scene3d/types.js";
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
  stair: "structure",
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
  /** The true fan over its convex ring, in the sight line's (u, depth) axes. */
  fan?: { foot: Foot; ring: Array<[number, number]> };
  /** A fan's body: the heights between two of its readings where its foot is, at which it is not exact. */
  inexact?: Array<[number, number]>;
}

/** The parts of a pitched roof that are none of its planes (card RM9.453): a body each, unless the view leaves them out. */
const ROUND_A_ROOF = new Set(["cheek", "frame", "glass"]);

/** Whether a board stands along one of a dormer's sides: all of it within its own 25 mm of the side. */
function besideDormer({ positions: p }: Shell, scene: Scene3D | undefined): boolean {
  const corners = Array.from({ length: p.length / 3 }, (_, i) => [p[3 * i] as number, p[3 * i + 2] as number] as const);
  return (scene?.levels ?? []).some((l) =>
    l.roofs.some((r) =>
      (r.planes ?? []).some(
        (d) =>
          d.dormer &&
          d.edges.some((word, k) => {
            const [a, b] = [d.ring[k], d.ring[(k + 1) % d.ring.length]] as [readonly number[], readonly number[]];
            const [x, y] = [b[0]! - a[0]!, b[1]! - a[1]!];
            const long = Math.hypot(x, y);
            return (
              word !== "join" &&
              corners.every(([u, v]) => {
                const along = (x * (u - a[0]!) + y * (v - a[1]!)) / long;
                return (
                  Math.abs(x * (v - a[1]!) - y * (u - a[0]!)) / long < 25_010 &&
                  along > -30_000 &&
                  along < long + 30_000
                );
              })
            );
          }),
      ),
    ),
  );
}

/**
 * `pitched` (card RM9.295, RM9.452): the pitched roofs are bodies too, off their own triangles, but those whose keys are
 * in it; without it, as of a view that draws none, none is.
 */
function bodiesOf(
  { mesh, leftOut }: Pick<CollectedMesh, "mesh" | "leftOut">,
  view: View,
  pitched?: ReadonlySet<string>,
  scene?: Scene3D,
): Body[] {
  const right = RIGHT_OF[view.look];
  const plane = view.kind === "elevation" ? 0 : toward(view.look, view.at, view.at);
  const missing = new Map(leftOut.flatMap((l) => (l.why === "not-collected" ? [[l.key, l.shells]] : [])));
  return mesh.nodes.flatMap((n) => {
    // The mesh's stairs are open treads, stringers and rails, none of which a section draws: the check builds its
    // own closed stairs (`stairBodies`).
    if (n.kind === "stair") return [];
    const round = n.kind === "roof" && ROUND_A_ROOF.has(n.part ?? "");
    // A roof window is what fills an opening, as any other window.
    const cls = round && n.part !== "cheek" ? "secondary" : CLASS[n.kind];
    if (!cls || n.extras.status === "demolish") return [];
    const slopes = n.kind === "roof" && n.extras.form !== "flat";
    const of = `L${n.level}/roof:${n.extras.roof ?? n.id}`;
    const key = slopes && !round ? of : n.key;
    if (slopes && (!pitched || pitched.has(of) || (round && missing.get(n.key) === n.shells.length))) return [];
    // Where some of a roof's boards are left out, those that stay stand at a dormer's side.
    const some = round && missing.has(n.key);
    const stop = leftOut.find((l) => l.key === n.key && l.why === "under-slope")?.from ?? Infinity;
    return n.shells.flatMap((s): Body[] => {
      if (some && !besideDormer(s, scene)) return [];
      const at = (i: number): [number, number, number] => {
        const x = s.positions[3 * i] as number;
        const up = s.positions[3 * i + 1] as number;
        const y = s.positions[3 * i + 2] as number;
        return [toward(right, x, y), up, toward(view.look, x, y) - plane];
      };
      const tris: number[][] = [];
      const [u, z]: [[number, number], [number, number]] = [
        [Infinity, -Infinity],
        [Infinity, -Infinity],
      ];
      for (let t = 0; t < s.indices.length; t += 3) {
        const tri = [
          ...at(s.indices[t] as number),
          ...at(s.indices[t + 1] as number),
          ...at(s.indices[t + 2] as number),
        ];
        tris.push(tri);
        for (const k of [0, 3, 6]) {
          u[0] = Math.min(u[0], tri[k] as number);
          u[1] = Math.max(u[1], tri[k] as number);
          z[0] = Math.min(z[0], tri[k + 1] as number);
          z[1] = Math.max(z[1], tri[k + 1] as number);
        }
      }
      const level = (t: number[]): boolean => t[1] === t[4] && t[1] === t[7];
      const upright = (t: number[]): boolean => {
        const [ax, ay, bx, by] = [t[3]! - t[0]!, t[5]! - t[2]!, t[6]! - t[0]!, t[8]! - t[2]!];
        return ax * by === ay * bx;
      };
      // The wedge of a slab under a carried roof, where the view leaves it out.
      if (n.kind === "slab" && missing.has(n.key) && tris.some((t) => !level(t) && !upright(t))) return [];
      const sloping = slopes || n.kind === "slab" ? { sloping: tris.filter((t) => !level(t) && !upright(t)) } : {};
      return [{ key, cls, tris, u, z, stop, ...sloping }];
    });
  });
}

// Most rays miss the box. Share the empty result and filter depths as we find them.
const MISS: readonly number[] = [];
/** The depths at which the sight line passes a body's surface on or beyond the plane. */
function hits(b: Body, u: number, z: number, view: View): readonly number[] {
  if (u < b.u[0] || u > b.u[1] || z < b.z[0] || z > b.z[1] || z >= b.stop) return MISS;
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
    const d = ad + p * (bd - ad) + q * (cd - ad);
    if (view.kind === "elevation" || d >= 0) out.push(d);
  }
  return out;
}

export interface Report {
  samples: number;
  /** Points not asked about: a cell's edge is nearer than its rounding. */
  skipped: number;
  /**
   * Of those, the points within the rounding of a sloping side, in a band a foot moves (card DS15): a band split a
   * micrometre or two thick puts every point in it that near one.
   */
  nearSlope: number;
  /**
   * Points within 35 mm vertically of either visible end of the fan between readings: not asked about at the front,
   * and at the back asked only that nothing is cut and that a soffit drawn nearer is at its height.
   */
  between: number;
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

/**
 * § 9.3 measured 34.109 mm on haus_winders. Round up to 35 mm for this check.
 * A plane hugging a joint near the inner corner can miss by up to a quarter riser:
 * above 140 mm this fixed allowance can reject a drawing accepted by RM-D336.
 */
const FAN_UM = 35_000;

/** At height z, the two ends of a trapezoidal cell give the face's span and depth. */
function cellAt(band: Band, u: number, z: number): Cell | undefined {
  const f = (z - band.z0) / (band.z1 - band.z0);
  const at = (c: Cell) => {
    const t = c.top ?? c;
    const lerp = (a: number, b: number): number => a + (b - a) * f;
    return { u0: lerp(c.u0, t.u0), u1: lerp(c.u1, t.u1), d0: lerp(c.d0, t.d0), d1: lerp(c.d1, t.d1) };
  };
  const cell = band.cells.find((c) => {
    const x = at(c);
    return x.u0 < u && u < x.u1;
  });
  return cell ? { ...cell, ...at(cell) } : undefined;
}

/** Within the rounding of a side, measured square to it. */
function nearSide(band: Band, u: number, z: number, into: Report): boolean {
  const h = band.z1 - band.z0;
  const near = (a: number, b: number): boolean => {
    // The side from (a, z0) to (b, z1), and the point's distance from it, square to it.
    const off = (u - a - ((b - a) * (z - band.z0)) / h) * h;
    return Math.abs(off) < EDGE_UM * Math.hypot(h, b - a);
  };
  const sides = band.cells.flatMap((c) => [
    [c.u0, (c.top ?? c).u0],
    [c.u1, (c.top ?? c).u1],
  ]) as Array<[number, number]>;
  const by = sides.filter(([a, b]) => near(a, b));
  if (!by.length) return false;
  if (by.every(([a, b]) => a !== b)) into.nearSlope++;
  return true;
}

/**
 * What a sight line at a height between two of a fan's readings may meet of that fan, from `front` to `back` in the
 * depth it can be seen: the cut on the plane, within the allowance (`cut`); its soffit, for certain (`seen`); at the
 * visible back end, within the allowance, its soffit or what is behind it (`near`); or, within the allowance at the
 * front, nothing the check can hold a view to (`open`).
 */
type FanRay = { is: "cut" | "seen" | "near" | "open"; b: Body; foot: Foot; front: number; back: number };

/** The depth a cell seen gives at `u`, and how far off it its rounding may leave it. */
function depthOf(got: Cell, u: number): { depth: number; off: number } {
  const slope = got.u1 === got.u0 ? 0 : (got.d1 - got.d0) / (got.u1 - got.u0);
  return { depth: got.d0 + slope * (u - got.u0), off: 3 + 3 * Math.abs(slope) };
}

/** Is it cut as the first class among `inside` in the design's order, by one of them of that class? */
function cutAs(got: Cell | undefined, inside: readonly Body[]): boolean {
  const cls = ORDER.find((c) => inside.some((b) => b.cls === c));
  return got?.cut === true && got.cls === cls && inside.some((b) => b.key === got.key && b.cls === cls);
}

function ask(
  bodies: readonly Body[],
  bands: readonly Band[],
  view: View,
  u: number,
  z: number,
  into: Report,
  fan?: FanRay,
  cuts: readonly Body[] = [],
): void {
  const band = bands.find((b) => z > b.z0 && z < b.z1);
  const cells = band?.cells ?? [];
  const leaning = band?.cells.some((c) => c.top) ? band : undefined;
  if (
    !fan &&
    (leaning
      ? nearSide(leaning, u, z, into)
      : cells.some((c) => Math.abs(c.u0 - u) < EDGE_UM || Math.abs(c.u1 - u) < EDGE_UM))
  ) {
    into.skipped++;
    return;
  }
  if (fan?.is !== "near") into.samples++;
  const got = leaning ? cellAt(leaning, u, z) : cells.find((c) => c.u0 < u && u < c.u1);
  const say = (why: string): void => {
    into.wrong.push(`${view.kind} ${view.look} (${u}, ${z}): ${why}, got ${JSON.stringify(got ?? null)}`);
  };
  if (fan?.is === "near") {
    // The soffit or what is behind it: which of the two is not known, but nothing here is cut, and a soffit
    // drawn in front of the visible end has to be near this height. Between two readings the drawing stays
    // within them, and they are a quarter of the riser apart at most, so that much is no fault even past 35 mm.
    const { b, foot, front, back } = fan;
    const most = Math.max(FAN_UM, Math.abs(foot.z1 - foot.z0) / 4 + EDGE_UM);
    if (got?.cut) say(`nothing is cut under ${b.key}`);
    if (!got || got.cut || got.key !== b.key || got.cls !== b.cls) return;
    const { depth, off } = depthOf(got, u);
    if (depth >= back) return;
    const height = footAtPoint(foot, [u, depth]);
    if (depth < front - off || Math.abs(height - z) > most)
      say(`soffit of ${b.key} at depth ${depth} (visible ${front}..${back}) is at ${height}`);
    return;
  }
  if (fan?.is === "seen") {
    const { b: seen, foot, front, back } = fan;
    if (got?.cut !== false || got.key !== seen.key || got.cls !== seen.cls) {
      say(`expected to see the soffit of ${seen.key}`);
      return;
    }
    const depth = got.d0 + ((u - got.u0) * (got.d1 - got.d0)) / (got.u1 - got.u0);
    const height = footAtPoint(foot, [u, depth]);
    if (!(depth >= front && depth <= back && Math.abs(height - z) <= FAN_UM))
      say(`soffit of ${seen.key} at depth ${depth} (visible ${front}..${back}) is at ${height}`);
    return;
  }
  const inside: Body[] = [];
  const seen: Array<{ d: number; b: Body }> = [];
  for (const b of bodies) {
    const beyond = hits(b, u, z, view);
    if (view.kind === "section" && beyond.length % 2 === 1) inside.push(b);
    for (const d of beyond) seen.push({ d, b });
  }
  // Another solid is definitely cut. Within a fan's allowance the fan may be cut there too, or not: a door under a
  // winder is drawn as the door where the winder's soffit is above it, and as the winder where it is not.
  if (inside.length > 0) {
    const all = [...inside, ...cuts];
    if (!got?.cut) say(`inside ${inside[0]?.key}`);
    else if (!cutAs(got, inside) && !cutAs(got, all)) say(`cut as ${ORDER.find((c) => all.some((b) => b.cls === c))}`);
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
  const { depth, off: rounding } = depthOf(got, u);
  // A sloping top moves along the sight line by more than the micrometre its height is rounded by: 0.02 mm for a roof.
  const off = seen.some((s) => s.b.key === got.key && s.b.sloping) ? Math.max(rounding, 20) : rounding;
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

/**
 * Ask `bands` about `count` points over the whole view, and about points beside every crossing seen. With `scene`,
 * the stairs the mesh climbs are bodies too, the check's own (`stairBodies`); without it there are none.
 */
export function check(
  of: Pick<CollectedMesh, "mesh" | "leftOut">,
  view: View,
  bands: readonly Band[],
  count: number,
  seed = 1,
  scene?: Scene3D,
  pitched?: ReadonlySet<string>,
): Checked {
  const stairs = scene ? stairBodies(scene, of.mesh, view) : [];
  return run([...bodiesOf(of, view, pitched, scene), ...stairs], view, bands, count, seed);
}

/** A stair's waist, from a step's inner corner straight down to its soffit (µm): the design's (§ 9.4), retyped. */
const WAIST_UM = 150_000;

/**
 * The stairs the mesh climbs, as the check's own closed bodies (card DS15), from the Scene3D's flights and landings
 * alone: never the mesh's treads, nor `src/`'s stair solids. For each stair node, its storey's floor `e` (the drawn
 * one, under no finish) and its `rise_mm`; its risers all equal, riser `k` topping out at `e + round(rise k / R)`, R
 * the flights' treads and head risers and each winder landing's treads but one. Each flight is ONE body: its steps
 * over its soffit, a waist under every step's inner corner, down to `e` where the soffit is lower, across the flight
 * band (the stair's width, centred), with its side cut into one strip a tread. A level landing is a slab a waist
 * thick under its top; under it the soffit runs on one going, up to the slab and no higher. A winder is its ring up
 * to its riser over a fan about the corner the winders share, from the side shared with what comes before (a waist
 * under the riser before) to the next (a waist under its own).
 */
export function stairBodies(scene: Scene3D, mesh: Mesh3D, view: View): Body[] {
  const right = RIGHT_OF[view.look];
  const plane = view.kind === "elevation" ? 0 : toward(view.look, view.at, view.at);
  const at = (x: number, y: number, z: number): number[] => [toward(right, x, y), z, toward(view.look, x, y) - plane];
  const out: Body[] = [];
  for (const n of mesh.nodes) {
    if (n.kind !== "stair" || n.part) continue;
    const lv = scene.levels.find((l) => l.level === n.level);
    const above = n.extras.from_storey_above === true;
    const from = above ? scene.levels[scene.levels.findIndex((l) => l.level === n.level) + 1] : lv;
    const stair = from?.stairs.find((s) => s.id === n.id && s.dir === (above ? "down" : "up"));
    if (!lv || !stair?.flights) continue;
    const [e, rise] = [lv.elevation, Math.round((n.extras.rise_mm as number) * 1000)];
    const flights = stair.flights;
    const landings = stair.landings ?? [];
    let R = 0;
    flights.forEach((f, i) => {
      R += f.treads + 1;
      const w = landings[i]?.winders;
      if (i < flights.length - 1 && w?.length) R += w.length - 1;
      // The winders it ends on (card ST.4): all of them, the last riser off their back edge onto the floor above.
      else if (landings[i]?.exit && w?.length) R += w.length;
    });
    const top = (k: number): number => e + Math.round((rise * k) / R);
    const solids: Solid[] = [];
    let k0 = 0;
    flights.forEach((f, i) => {
      const along = f.foot === "top" || f.foot === "bottom";
      const run = along ? f.size.h : f.size.w;
      const [lo, extent] = along ? [f.at[0], f.size.w] : [f.at[1], f.size.h];
      const width = Math.min(stair.width, extent);
      const c0 = lo + Math.round((extent - width) / 2);
      const c1 = c0 + width;
      /** A point `d` along the run from the foot and `c` across. */
      const P = (d: number, c: number): [number, number] => {
        const r =
          f.foot === "bottom"
            ? f.at[1] + f.size.h - d
            : f.foot === "top"
              ? f.at[1] + d
              : f.foot === "right"
                ? f.at[0] + f.size.w - d
                : f.at[0] + d;
        return along ? [c, r] : [r, c];
      };
      const ts = f.treads;
      const line = (t: number): number => Math.round((run * t) / ts);
      const [s0, s1] = [top(k0) - WAIST_UM, top(k0 + ts) - WAIST_UM];
      const soffit = (d: number): number => s0 + ((s1 - s0) * d) / run;
      const bottom = (d: number): number => Math.max(e, soffit(d));
      // The side: strips a tread, each convex (a level top over the floor or the soffit), and the outline round it.
      const strips: Array<Array<[number, number]>> = [];
      const outline: Array<[number, number]> = [];
      for (let t = 0; t < ts; t++) {
        const [a, b, h] = [line(t), line(t + 1), top(k0 + t + 1)];
        const foot: Array<[number, number]> = [[a, bottom(a)]];
        // Where the soffit rises past the floor within the tread.
        if (soffit(a) < e && soffit(b) > e) foot.push([a + ((e - soffit(a)) * (b - a)) / (soffit(b) - soffit(a)), e]);
        foot.push([b, bottom(b)]);
        strips.push([...foot, [b, h], [a, h]]);
      }
      outline.push([0, bottom(0)]);
      for (let t = 0; t < ts; t++) outline.push([line(t), top(k0 + t + 1)], [line(t + 1), top(k0 + t + 1)]);
      for (let t = ts - 1; t >= 0; t--)
        for (const p of (strips[t] as Array<[number, number]>).slice(0, -2).reverse()) {
          const last = outline[outline.length - 1] as [number, number];
          if (last[0] !== p[0] || last[1] !== p[1]) outline.push(p);
        }
      if (outline.length > 1) {
        const [a, b] = [outline[0] as [number, number], outline[outline.length - 1] as [number, number]];
        if (a[0] === b[0] && a[1] === b[1]) outline.pop();
      }
      const tris: number[][] = [];
      const pt = (d: number, z: number, c: number): number[] => {
        const [x, y] = P(d, c);
        return at(x, y, z);
      };
      for (const strip of strips)
        for (const c of [c0, c1])
          for (let k = 1; k + 1 < strip.length; k++) {
            const [p, q, r] = [strip[0], strip[k], strip[k + 1]] as [
              [number, number],
              [number, number],
              [number, number],
            ];
            tris.push([...pt(p[0], p[1], c), ...pt(q[0], q[1], c), ...pt(r[0], r[1], c)]);
          }
      outline.forEach((p, k) => {
        const q = outline[(k + 1) % outline.length] as [number, number];
        const [a, b, cc, dd] = [pt(p[0], p[1], c0), pt(q[0], q[1], c0), pt(q[0], q[1], c1), pt(p[0], p[1], c1)];
        tris.push([...a, ...b, ...cc], [...a, ...cc, ...dd]);
      });
      const us = tris.flatMap((t) => [t[0], t[3], t[6]] as number[]);
      const zs = tris.flatMap((t) => [t[1], t[4], t[7]] as number[]);
      out.push({
        key: n.key,
        cls: "structure",
        tris,
        u: [Math.min(...us), Math.max(...us)],
        z: [Math.min(...zs), Math.max(...zs)],
        stop: Infinity,
      });
      k0 += ts + 1;
      const landing = landings[i];
      if (!landing || (i >= flights.length - 1 && !landing.exit)) return;
      const soffitFoot: Foot = { kind: "plane", from: P(0, c0), to: P(run, c0), z0: s0, z1: s1 };
      const box = (x0: number, y0: number, x1: number, y1: number): Array<[number, number]> => [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ];
      const base = { key: n.key, level: n.level, kind: "stair" as const, id: n.id };
      if (landing.winders?.length) {
        const rings = landing.winders as Array<Array<[number, number]>>;
        // With one or two treads more than one vertex is common. The inside corner touches BOTH
        // flights, allowing for the separate rounding of their origins and extents.
        const flightGap = (p: [number, number], flight = f): number => {
          const [x0, y0, x1, y1] = [
            flight.at[0],
            flight.at[1],
            flight.at[0] + flight.size.w,
            flight.at[1] + flight.size.h,
          ];
          return Math.hypot(Math.max(x0 - p[0], 0, p[0] - x1), Math.max(y0 - p[1], 0, p[1] - y1));
        };
        /** How far from the side the stair is left by, where no flight follows. */
        const exitGap = (p: [number, number]): number => {
          const [x, y] = [p[0] - landing.at[0], p[1] - landing.at[1]];
          if (landing.exit === "left") return Math.abs(x);
          if (landing.exit === "right") return Math.abs(landing.size.w - x);
          return Math.abs(landing.exit === "top" ? y : landing.size.h - y);
        };
        const next = flights[i + 1];
        const gap = (p: [number, number]): number => flightGap(p) + (next ? flightGap(p, next) : exitGap(p));
        const apex = (rings[0] as Array<[number, number]>)
          .filter((p) => rings.every((r) => r.some((q) => q[0] === p[0] && q[1] === p[1])))
          .sort((p, q) => gap(p) - gap(q))[0] as [number, number];
        // Which side a winder climbs from, read off the treads' own levels, not off the ring's order (the mesh's rule):
        // a tread's side shared with a lower tread (the one before) is where it starts; the first tread's is the side
        // it does not share with the second (with one tread alone, the side nearer the flight below).
        const same = (p: [number, number], q: [number, number]): boolean => {
          const [a0, a1, b0, b1] = [p[0] - apex[0], p[1] - apex[1], q[0] - apex[0], q[1] - apex[1]];
          return Math.abs(a0 * b1 - a1 * b0) <= 1e-9 * Math.hypot(a0, a1) * Math.hypot(b0, b1) && a0 * b0 + a1 * b1 > 0;
        };
        const sideOf = (ring: Array<[number, number]>) => {
          const a = ring.findIndex((p) => p[0] === apex[0] && p[1] === apex[1]);
          return [ring[(a + 1) % ring.length], ring[(a + ring.length - 1) % ring.length]] as Array<[number, number]>;
        };
        const shares = (p: [number, number], ring: Array<[number, number]> | undefined): boolean =>
          ring !== undefined && sideOf(ring).some((q) => same(p, q));
        rings.forEach((ring, k) => {
          const nb = sideOf(ring);
          const first = (
            k > 0
              ? nb.find((p) => shares(p, rings[k - 1]))
              : rings.length > 1
                ? nb.find((p) => !shares(p, rings[1]))
                : [...nb].sort((p, q) => flightGap(p) - flightGap(q))[0]
          ) as [number, number];
          const next = (nb[0] === first ? nb[1] : nb[0]) as [number, number];
          solids.push({
            ...base,
            rings: [ring],
            z0: e,
            z1: top(k0 + k),
            foot: {
              kind: "fan",
              apex,
              from: first,
              to: next,
              z0: top(k0 + k - 1) - WAIST_UM,
              z1: top(k0 + k) - WAIST_UM,
            },
          });
        });
        k0 += rings.length - 1;
        return;
      }
      const h = top(k0);
      const under = Math.max(e, h - WAIST_UM);
      solids.push({
        ...base,
        rings: [box(landing.at[0], landing.at[1], landing.at[0] + landing.size.w, landing.at[1] + landing.size.h)],
        z0: under,
        z1: h,
      });
      const going = Math.min(Math.round(run / ts), along ? landing.size.h : landing.size.w);
      const [p, q] = [P(run, c0), P(run + going, c1)];
      const ring = box(Math.min(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[0], q[0]), Math.max(p[1], q[1]));
      if (under > e) solids.push({ ...base, rings: [ring], z0: e, z1: under, foot: soffitFoot });
    });
    out.push(...solidBodies(solids, view));
  }
  return out;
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
  const report = (): Report => ({ samples: 0, skipped: 0, nearSlope: 0, between: 0, wrong: [] });
  const out: Checked = { uniform: report(), aimed: report(), crossings: 0 };
  const least = (f: (b: Body) => number): number => bodies.reduce((m, b) => Math.min(m, f(b)), Infinity);
  const most = (f: (b: Body) => number): number => bodies.reduce((m, b) => Math.max(m, f(b)), -Infinity);
  const [u0, u1] = [least((b) => b.u[0]), most((b) => b.u[1])];
  const [z0, z1] = [least((b) => b.z[0]), most((b) => b.z[1])];
  const rnd = random(seed);
  // Off every whole micrometre, so no sight line runs along an edge.
  const off = (v: number): number => Math.floor(v) + 0.5;
  const fans = bodies.filter((b) => b.inexact);
  // Clip the fan's footprint to the visible part of the sight line, independently of the cells.
  const fanRay = (b: Body, u: number, z: number): FanRay | undefined => {
    if (!b.fan || u <= b.u[0] || u >= b.u[1] || !b.inexact?.some(([a, c]) => a < z && z < c)) return;
    const { ring, foot } = b.fan;
    const depths: number[] = [];
    ring.forEach(([x, d], i) => {
      const [y, e] = ring[(i + 1) % ring.length] as [number, number];
      if (x < u !== y < u) depths.push(d + ((u - x) * (e - d)) / (y - x));
    });
    const front = Math.max(view.kind === "section" ? 0 : -Infinity, Math.min(...depths));
    let back = Math.max(...depths);
    if (front >= back) return;
    const h = footAtPoint(foot, [u, front]);
    if (z > h + FAN_UM) return;
    const nearFront = Math.abs(z - h) <= FAN_UM;
    for (const other of bodies) {
      if (other === b) continue;
      const ds = hits(other, u, z, view);
      if (view.kind === "section" && ds.length % 2 === 1)
        return front === 0 && nearFront ? { is: "cut", b, foot, front, back } : undefined;
      for (const d of ds) back = Math.min(back, d);
      if (back < front) return;
    }
    if (nearFront) return { is: "open", b, foot, front, back };
    // Below the front, the fan height varies monotonically along the ray. If it drops
    // past z before the visible back edge, this ray must see the soffit itself.
    const end = footAtPoint(foot, [u, back]);
    if (Math.abs(z - end) <= FAN_UM) return { is: "near", b, foot, front, back };
    if (end < z) return { is: "seen", b, foot, front, back };
  };
  const go = (u: number, z: number, into: Report): void => {
    const [x, y] = [off(u), off(z) + 0.25];
    // Two fans can lie on one sight line, one behind the other: the nearer one decides, whatever the list's order.
    const rays = fans.flatMap((b) => fanRay(b, x, y) ?? []).sort((a, b) => a.front - b.front);
    const ray = rays[0];
    if (ray?.is === "open" || ray?.is === "near") into.between++;
    if (ray?.is === "open") return;
    const cuts = rays.filter((r) => r.is === "cut").map((r) => r.b);
    ask(bodies, bands, view, x, y, into, ray, cuts);
  };
  // At a reading itself, a hair above it: a fan's edges there move several micrometres a micrometre of height,
  // and between readings the drawing is straight (§ 9.3) where the check's own body is not.
  const reading = (u: number, h: number, into: Report): void => ask(bodies, bands, view, off(u), h + 1 / 1024, into);
  if (heights)
    for (let i = 0; i < count; i++) {
      const u = u0 + (u1 - u0) * rnd();
      reading(u, heights[Math.floor(rnd() * heights.length)] as number, out.uniform);
    }
  else for (let i = 0; i < count; i++) go(u0 + (u1 - u0) * rnd(), z0 + (z1 - z0) * rnd(), out.uniform);
  // At each reading of a fan's body where its foot is, a hair above it, across its span (of `heights`, where given).
  for (const b of fans)
    for (const h of new Set((b.inexact ?? []).flat()))
      if (!heights || heights.includes(h))
        for (let i = 0; i < 8; i++) reading(b.u[0] + ((b.u[1] - b.u[0]) * (i + 0.5)) / 8, h, out.aimed);
  // Across each fan's body, 8 by 8 over its span and its heights. Between readings only points within
  // 35 mm of the soffit at the front or visible back can be passed over (counted in `between`).
  // So the count says how much of the stair the check does not look at, and a test can bound it.
  if (!heights)
    for (const b of fans)
      for (let i = 0; i < 8; i++)
        for (let j = 0; j < 8; j++)
          go(b.u[0] + ((b.u[1] - b.u[0]) * (i + 0.5)) / 8, b.z[0] + ((b.z[1] - b.z[0]) * (j + 0.5)) / 8, out.aimed);
  for (const c of crossings(bodies)) {
    if (view.kind === "section" && c.d < 0) continue;
    const nearest = Math.min(...bodies.flatMap((b) => hits(b, off(c.u), off(c.z) + 0.25, view)));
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
            const nearest = Math.min(...bodies.flatMap((x) => hits(x, off(u), off(z) + 0.25, view)));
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
 * foot passes a corner of its ring, the foot's own ends, and a fan's quarter risers, each to the whole micrometre as
 * the drawing reads it. A fan's drawing is exact at these (§ 9.3), and only at these: a hair off one, where a fan's
 * nearly level side moves millimetres a micrometre of height, it is not.
 */
export function readingsOf(s: Solid): number[] {
  const foot = s.foot;
  if (!foot) return [s.z0, s.z1];
  const ring = s.rings[0] as Array<[number, number]>;
  const hs = [s.z0, s.z1, foot.z0, foot.z1];
  for (const p of ring)
    if (foot.kind === "plane" || p[0] !== foot.apex[0] || p[1] !== foot.apex[1])
      hs.push(Math.round(footAtPoint(foot, p)));
  if (foot.kind === "fan") for (const i of [1, 2, 3]) hs.push(Math.round(foot.z0 + ((foot.z1 - foot.z0) * i) / 4));
  return [...new Set(hs.filter((h) => h >= s.z0 && h <= s.z1))].sort((a, b) => a - b);
}

/** A fan-footed solid's spans between two readings that meet its foot's range: there its body is not exact. */
function inexactOf(s: Solid, hs: readonly number[]): Array<[number, number]> {
  const foot = s.foot as Foot;
  const ring = s.rings[0] as Array<[number, number]>;
  const at = ring
    .filter((p) => foot.kind !== "fan" || p[0] !== foot.apex[0] || p[1] !== foot.apex[1])
    .map((p) => footAtPoint(foot, p));
  const [lo, hi] = [Math.min(foot.z0, foot.z1, ...at), Math.max(foot.z0, foot.z1, ...at)];
  const out: Array<[number, number]> = [];
  for (let i = 0; i + 1 < hs.length; i++) {
    const [a, b] = [hs[i] as number, hs[i + 1] as number];
    if (b > lo && a < hi) out.push([a, b]);
  }
  return out;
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
    const project = ([x, y]: readonly [number, number]): [number, number] => [
      toward(right, x, y),
      toward(view.look, x, y) - plane,
    ];
    const fan =
      foot?.kind === "fan"
        ? {
            foot: { ...foot, apex: project(foot.apex), from: project(foot.from), to: project(foot.to) },
            ring: ring.map(project),
          }
        : undefined;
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
      ...(fan ? { fan, inexact: inexactOf(s, hs) } : {}),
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

/** A shell's triangles that neither stand upright nor lie level: a sloping top, or a roof's own faces. `[x, up, y] × 3`. */
function slopingTris(s: Shell): number[][][] {
  const out: number[][][] = [];
  for (let t = 0; t < s.indices.length; t += 3) {
    const [a, b, c] = s.indices.slice(t, t + 3).map((i) => s.positions.slice(3 * i, 3 * i + 3)) as [
      number[],
      number[],
      number[],
    ];
    const by = (p: number[], k: number): bigint => BigInt((p[k] as number) - (a[k] as number));
    const upright = by(b, 0) * by(c, 2) === by(b, 2) * by(c, 0);
    if (!upright && !(a[1] === b[1] && b[1] === c[1])) out.push([a, b, c]);
  }
  return out;
}

/** Where the plan point `(x, y)` is in a sloping triangle's own plan axes: inside when `p`, `q` and `1 - p - q` are not negative. */
function inPlan([a, b, c]: number[][], x: number, y: number): [p: number, q: number] {
  const [bx, by, cx, cy] = [b![0]! - a![0]!, b![2]! - a![2]!, c![0]! - a![0]!, c![2]! - a![2]!];
  const den = bx * cy - cx * by;
  return [((x - a![0]!) * cy - cx * (y - a![2]!)) / den, (bx * (y - a![2]!) - (x - a![0]!) * by) / den];
}
/** The height of a sloping triangle's plane over the plan point `(x, y)`. */
function planeAt(t: number[][], x: number, y: number): number {
  const [p, q] = inPlan(t, x, y);
  return t[0]![1]! + p * (t[1]![1]! - t[0]![1]!) + q * (t[2]![1]! - t[0]![1]!);
}
/** Whether the plan point `p` is inside the ring `r` (even-odd). */
function inRing(r: ReadonlyArray<readonly number[]>, [x, y]: readonly [number, number]): boolean {
  let inside = false;
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length] as readonly number[];
    if (a[1]! > y !== b[1]! > y && x < a[0]! + ((y - a[1]!) * (b[0]! - a[0]!)) / (b[1]! - a[1]!)) inside = !inside;
  });
  return inside;
}
/** A mesh corner is a whole micrometre, so a top cut along a roof's face stands this near its plane at the most. */
const ON_PLANE_UM = 4;

/**
 * The sloped roofs of a storey, where it has two or more (card RM9.295), told apart off the mesh's triangles
 * alone: a sloping top belongs to the roof one of whose faces it lies in. `stop[k]` is where everything under
 * roof `k` stops: the lowest point of any sloping top under it of the outer walls, failing those of any wall,
 * failing that of any post. `undefined` for a storey with fewer, where one height serves ({@link unlikeItsShell}).
 *
 * A wall behind the board that closes a wing's eaves stops under the lower roof's plane, past that roof's edge and
 * under the wing's (card RM9.558). The view draws no such board (`section-omits-roof-cheek`) and the wall up through
 * it, so that top is read at the wing's underside (`drawn`).
 */
interface RoofsOf {
  /** The roofs a sloping top lies under: those whose face it is in, or every one where it is in none. */
  over(tri: number[][]): number[];
  stop: number[];
  /** The roofs over a plan point: those of the walls' sloping tops it stands under, or every one under none. */
  at(x: number, y: number): number[];
  /** `tri` as the view draws it: {@link roofsOf}. */
  drawn(tri: number[][]): number[][];
}
function roofsOf(mesh: Mesh3D, level: number): RoofsOf | undefined {
  const on = mesh.nodes.filter((n) => n.level === level && n.extras.status !== "demolish");
  const faces = new Map<string, number[][][]>();
  for (const n of on) {
    if (n.kind !== "roof" || n.extras.form === "flat" || ROUND_A_ROOF.has(n.part ?? "")) continue;
    const roof = String(n.extras.roof ?? n.id);
    faces.set(roof, [...(faces.get(roof) ?? []), ...n.shells.flatMap(slopingTris)]);
  }
  if (faces.size < 2) return undefined;
  const every = [...faces.keys()].map((_, k) => k);
  const drawn = (tri: number[][]): number[][] => {
    const [x, y] = [0, 2].map((k) => (tri[0]![k]! + tri[1]![k]! + tri[2]![k]!) / 3) as [number, number];
    const covers = (f: number[][]): boolean => {
      const [p, q] = inPlan(f, x, y);
      return p >= 0 && q >= 0 && p + q <= 1;
    };
    const own = [...faces.values()].filter((fs) =>
      fs.some((f) => tri.every((p) => Math.abs(planeAt(f, p[0]!, p[2]!) - p[1]!) <= ON_PLANE_UM)),
    );
    const above = [...faces.values()].flat().filter(covers);
    // In a roof's plane but past every face of that roof, under another one that is higher.
    if (own.length === 0 || own.some((fs) => fs.some(covers)) || above.length === 0) return tri;
    const under = above.reduce((a, b) => (planeAt(b, x, y) < planeAt(a, x, y) ? b : a));
    if (planeAt(under, x, y) <= planeAt(tri, x, y)) return tri;
    return tri.map((p) => [p[0]!, Math.round(planeAt(under, p[0]!, p[2]!)), p[2]!]);
  };
  const over = (tri: number[][]): number[] => {
    const ks = [...faces.values()].flatMap((fs, k) =>
      fs.some((f) => tri.every((p) => Math.abs(planeAt(f, p[0]!, p[2]!) - p[1]!) <= ON_PLANE_UM)) ? [k] : [],
    );
    return ks.length > 0 ? ks : every;
  };
  const walls = on.filter((n) => n.kind === "wall");
  const tops = (ns: readonly (typeof on)[number][]): Array<{ tri: number[][]; ks: number[] }> =>
    ns
      .flatMap((n) => n.shells.flatMap(slopingTris).map((t) => (n.kind === "wall" ? drawn(t) : t)))
      .map((tri) => ({ tri, ks: over(tri) }));
  const lows = [
    walls.filter((n) => n.extras.category === "exterior"),
    walls,
    on.filter((n) => n.kind === "column"),
  ].map(tops);
  const stop = every.map(
    (k) =>
      lows
        .map((ts) =>
          ts.filter((t) => t.ks.includes(k)).reduce((m, t) => Math.min(m, ...t.tri.map((p) => p[1]!)), Infinity),
        )
        .find(Number.isFinite) ?? Infinity,
  );
  const wallTops = lows[1] as Array<{ tri: number[][]; ks: number[] }>;
  const at = (x: number, y: number): number[] => {
    const ks = new Set(
      wallTops.flatMap(({ tri, ks }) => {
        const [p, q] = inPlan(tri, x, y);
        return p >= 0 && q >= 0 && p + q <= 1 ? ks : [];
      }),
    );
    return ks.size > 0 ? [...ks] : every;
  };
  return { over, stop, at, drawn };
}

/**
 * T1: every shell of the mesh is a kept solid (upright sides, both caps the solid's own area and box) or is
 * counted as left out. Under a sloped roof what is left out starts at the lowest point of any sloping top of
 * the outer walls, failing those of any wall, failing that of any post, or at the node's own lowest where
 * that is lower; it ends at the node's highest, and no solid of the node stands above its start.
 *
 * A storey with two sloped roofs or more has that height a roof ({@link roofsOf}, card RM9.295): a node starts at
 * the lowest of the roofs its own sloping tops lie under (an opening's parts: of the roofs over its middle), and
 * each solid of it stands no higher than the roofs over that solid stop. What is not so, by name.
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
  const roofed = new Map<number, RoofsOf | undefined>();
  const roofsOn = (level: number): RoofsOf | undefined => {
    if (!roofed.has(level)) roofed.set(level, roofsOf(mesh, level));
    return roofed.get(level);
  };
  /** The middle, in plan, of everything drawn of the thing `n` is a part of (a door with its lining and casing). */
  const middleOf = (n: MeshNode): [number, number] => {
    const whole = `L${n.level}/${n.kind}:${n.id}`;
    const ps = mesh.nodes
      .filter((m) => m.key === whole || m.key.startsWith(`${whole}:`))
      .flatMap((m) => m.shells.map((s) => s.positions));
    const mid = (k: 0 | 2): number => {
      const v = ps.flatMap((p) => p.filter((_, i) => i % 3 === k));
      return (least(v) + most(v)) / 2;
    };
    return [mid(0), mid(2)];
  };
  for (const n of mesh.nodes) {
    const left = leftOut.filter((l) => l.key === n.key);
    if (left.some((l) => l.why === "under-slope")) {
      const roofs = roofsOn(n.level);
      const tops = n.shells.flatMap(slopingTris).map((t) => (n.kind === "wall" && roofs ? roofs.drawn(t) : t));
      // Two roofs or more: the lowest stop of those over the node's sloping tops, or over an opening's middle.
      const under = (ks: readonly number[]): number => least(ks.map((k) => roofs?.stop[k] as number));
      const stop = !roofs
        ? stopOf(n.level)
        : under(tops.length > 0 ? tops.flatMap((t) => roofs.over(t)) : roofs.at(...middleOf(n)));
      const heights = (s: Shell): number[] => s.positions.filter((_, i) => i % 3 === 1);
      // An opening's parts are level: each above the stop is left out from there, or from its own foot.
      const own = n.shells.flatMap(slopingHeights);
      const high = n.shells.map(heights).filter((zs) => most(zs) > stop);
      const from = own.length > 0 ? Math.min(stop, least(own)) : least(high.map((zs) => Math.max(stop, least(zs))));
      const to = own.length > 0 ? most(own) : most(high.flat());
      if (left.length !== 1 || left[0]?.from !== from || left[0]?.to !== to) out.push(`${n.key}: not ${from} to ${to}`);
      // Under two roofs or more a solid stops with the roofs its part of the node's sloping tops lies under, or with
      // the node's lowest top under them; one that none of those tops is over may stand as high as any of them.
      const mine = (k: number): number =>
        least(tops.filter((t) => roofs?.over(t).includes(k)).flatMap((t) => t.map((p) => p[1] as number)));
      const limitOf = (s: Solid): number => {
        if (!roofs || tops.length === 0) return from;
        const ks = new Set(
          tops.flatMap((t) => {
            const mid = [0, 2].map((k) => (t[0]![k]! + t[1]![k]! + t[2]![k]!) / 3) as [number, number];
            return s.rings.filter((r) => inRing(r, mid)).length % 2 === 1 ? roofs.over(t) : [];
          }),
        );
        const limits = [...(ks.size > 0 ? ks : roofs.stop.keys())].map((k) =>
          Math.min(roofs.stop[k] as number, mine(k)),
        );
        return ks.size > 0 ? least(limits) : most(limits.filter(Number.isFinite));
      };
      const above = (of.get(n.key) ?? []).find((s) => s.z1 > limitOf(s));
      if (above) out.push(`${n.key}: a solid above ${limitOf(above)}`);
      continue;
    }
    // A stair is drawn as its own closed solids (card DS15), not as its shells: what of it a view draws is the ray
    // check's (`stairBodies`). Here only that the climb has them, every part of its node with none left out.
    if (n.kind === "stair") {
      const stair = `L${n.level}/stair:${n.id}`;
      if (left.length > 0 || (of.get(stair) ?? []).length === 0) out.push(`${n.key}: a stair not drawn as solids`);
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
