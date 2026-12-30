/**
 * The site in 3D (product-roadmap card RM8.3, backlog VA.2): each `outdoor` surface a thin slab and
 * each `fence` a low-poly solid per style, built from the Scene3D's `outdoor` and `fences` (the
 * core's `ROutdoor` and `RFence`, read as they are). What the plan does not state is a labelled
 * default in the ledger (ADR 0030 decision 5): the slab's thickness, each kind's colour, each
 * style's height, colour and profile.
 *
 * Heights, per storey at its elevation `e` (µm). They hold for a plan that writes no `site { ground }`.
 * With one, on the storeys at the ground, what lies or stands clear of the building, of a deck and of a
 * balcony is at the ground's height and not at `e` (card RM9.427, `site-ground.ts`: which surfaces, and
 * where one is cut; `fencePieces`'s `standing`: which posts and rails).
 * - an outdoor surface is [e − 50 mm, e]: its top is the storey's floor level, the top of the
 *   building's slab, so a garden lies flush with the ground floor's slab and a balcony with its own
 *   storey's (the floor finish stands 5 mm above both). A surface never lies in the plane of a face
 *   it overlaps by more than 1 cm² (`build.ts`): over the slab it is lifted one step (0.5 mm,
 *   `FLOOR_LIFT_UM`, V-GEO-05's) above the slab's top, over an earlier surface one step above that
 *   one, and a step more while its top would meet a floor's bottom or top; ledgered
 *   `outdoor-overlap-lift`. A balcony's railing stands on its slab along each side the core rails
 *   (`rail`, derived or authored): posts where the core draws its post ticks, a handrail and a
 *   bottom rail, and balusters between, [top, top + 1100 mm] (`balconyRailPieces`);
 * - a fence stands on the floor level, [e, e + its style's height], a post on every tick the core
 *   draws (`fencePosts`); a fence with no run of positive length is not built (`fence-no-run`).
 *
 * Its colour is the core's own (ADR 0031's seam: `DEFAULT_THEME` from the core's public exports):
 * the tint the drawing fills the kind with (`GROUND_TINT`), laid on `GROUND_WASH` times
 * (`groundColour`), except where the 3D preview tells kinds apart that the drawing tells apart by
 * hatch alone (`GROUND_SPLITS`). Never from a `label`. The colour rides on the node
 * (`extras.colour`), so the viewer and the GLB writer read it without the core.
 *
 * Every coordinate is a whole micrometre; every repeat count (posts, pickets) a clamped function of
 * the segment's own length, so two equal fences build equally wherever they stand.
 */
import { DEFAULT_THEME } from "@chanmeng666/archlang";
import { FENCE_PALETTE, GROUND_SPLITS, GROUND_TINT, GROUND_WASH, type GroundTint } from "../materials.js";
import type { Fence, Polygon, Pt } from "../scene3d/types.js";
import { slab2d } from "./extrude.js";
import { footUnder, type StoreyGround } from "./site-ground.js";
import { maxOf, minOf } from "../many.js";

/** An outdoor surface's slab, mm: thin, its top at the storey's floor level. */
export const OUTDOOR_MM = 50;

/** A fence's height by style, mm: drafting defaults (a front-garden picket, a pool panel, a post-and-rail). */
export const FENCE_HEIGHT_MM: Readonly<Record<string, number>> = { picket: 1000, panel: 1800, post: 1100 };

/**
 * The core's post spacing per style, mm (`POST_PITCH`, `src/elements/fence.ts`, not exported): it
 * rounds the run to whole µm before dividing by pitch, clamping to 1…60 divisions, with a tick at
 * each division and one at an open fence's far end. The 3D posts stand exactly on those ticks
 * (`fencePosts`); `test/outdoor.test.ts` holds them to the ticks the core draws, across the corpus.
 */
export const CORE_POST_PITCH_MM: Readonly<Record<string, number>> = { picket: 600, panel: 1800, post: 1800 };
/** The core's clamp on a run's divisions (`MIN_POSTS`, `MAX_POSTS`). */
export const CORE_POSTS_PER_RUN = [1, 60] as const;

/**
 * Each style's profile, mm: what stands along a run. A square post stands on every tick the core
 * draws (`CORE_POST_PITCH_MM`); a picket fence adds two rails and its pickets, a panel fence one board
 * the whole height, a post-and-rail fence one rail along the top: the core draws the three as dense
 * ticks, a double line and posts on a single rail.
 */
export interface FenceProfile {
  post: number;
  /** Boards along the run: [depth across it, bottom, top], mm above the base. */
  rails: ReadonlyArray<readonly [number, number, number]>;
  /** Pickets: [width along the run, depth across it, pitch], mm, or none. */
  pickets?: readonly [number, number, number];
}

export const FENCE_PROFILES: Readonly<Record<string, FenceProfile>> = {
  picket: {
    post: 80,
    rails: [
      [20, 150, 220],
      [20, 700, 770],
    ],
    pickets: [70, 20, 140],
  },
  panel: { post: 100, rails: [[40, 0, 1800]] },
  post: { post: 100, rails: [[60, 1040, 1100]] },
};

/** The most pickets one run takes, whatever its length. */
export const MAX_FENCE_REPEAT = 400;

const MM = 1000;
/** A kind's tint, or `paving` for a kind this package does not know (a hand-made Scene3D). */
export const tintOf = (surface: string): GroundTint | undefined => GROUND_TINT[surface as keyof typeof GROUND_TINT];

/** The theme's tint laid on `GROUND_WASH` times over its paper (`materials.ts`). */
export function groundColour(tint: GroundTint, theme = DEFAULT_THEME): string {
  const ch = (hex: string, i: number): number => Number.parseInt(hex.slice(i, i + 2), 16);
  const bg = theme.bg;
  const wash = theme[tint];
  const out = [1, 3, 5].map((i) => {
    const v = ch(bg, i) - GROUND_WASH * (ch(bg, i) - ch(wash, i));
    return Math.max(0, Math.min(255, v)).toString(16).padStart(2, "0");
  });
  return `#${out.join("")}`;
}

/** A surface's 3D colour and where it came from (the ledger's rule). */
export function outdoorColour(surface: string): { srgb: string; rule: "outdoor-colour-theme" | "outdoor-colour-3d" } {
  const split = GROUND_SPLITS[surface as keyof typeof GROUND_SPLITS];
  if (split) return { srgb: split.srgb, rule: "outdoor-colour-3d" };
  return { srgb: groundColour(tintOf(surface) ?? "paving"), rule: "outdoor-colour-theme" };
}

/** A fence's colour (its style's, or a picket's for a style this package does not know). */
export const fenceColour = (style: string): string =>
  (FENCE_PALETTE[style as keyof typeof FENCE_PALETTE] ?? FENCE_PALETTE.picket).srgb;

/** The point a fraction `f` along a→b, rounded to whole micrometres. */
const at = (a: Pt, b: Pt, f: number): Pt => [
  Math.round(a[0] + (b[0] - a[0]) * f),
  Math.round(a[1] + (b[1] - a[1]) * f),
];

/** Match the core's postIntervals: count on whole micrometres, place on the original run. */
const postIntervals = (lenUm: number, pitchMm: number, [lo, hi]: readonly [number, number]): number =>
  Math.max(lo, Math.min(hi, Math.round(Math.round(lenUm) / (MM * pitchMm))));

/** The core's `postCount`: a run's divisions for a style (`CORE_POST_PITCH_MM`). */
export function corePostCount(lenUm: number, style: string): number {
  const pitch = CORE_POST_PITCH_MM[style] ?? (CORE_POST_PITCH_MM.picket as number);
  return postIntervals(lenUm, pitch, CORE_POSTS_PER_RUN);
}

/**
 * A fence's runs as the core draws them (`fenceSegments`, then `render`): consecutive points, plus
 * the closing run of a closed fence of three points or more, zero-length runs left out; and whether
 * the runs close into a ring (then the last run's far end is the first run's start, and an open
 * fence's last run takes a post at its far end).
 */
export function fenceRuns(f: Pick<Fence, "points" | "closed">): { runs: Array<[Pt, Pt]>; ring: boolean } {
  const pts = f.points;
  const all: Array<[Pt, Pt]> = [];
  for (let i = 0; i + 1 < pts.length; i++) all.push([pts[i] as Pt, pts[i + 1] as Pt]);
  if (f.closed && pts.length > 2) all.push([pts[pts.length - 1] as Pt, pts[0] as Pt]);
  const runs = all.filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 0);
  return { runs, ring: f.closed && pts.length > 2 && runs.length > 1 };
}

/** Where the core draws a fence's ticks, so where its posts stand (µm, the plan point, its run). */
export function fencePosts(f: Pick<Fence, "points" | "closed" | "style">): Array<{ at: Pt; run: [Pt, Pt] }> {
  const { runs, ring } = fenceRuns(f);
  const out: Array<{ at: Pt; run: [Pt, Pt] }> = [];
  runs.forEach(([a, b], i) => {
    const n = corePostCount(Math.hypot(b[0] - a[0], b[1] - a[1]), f.style);
    for (let k = 0; k < n; k++) out.push({ at: at(a, b, k / n), run: [a, b] });
    if (i === runs.length - 1 && !ring) out.push({ at: b, run: [a, b] });
  });
  return out;
}

/** How many pickets the run `a`→`b` has. */
const picketsOn = (a: Pt, b: Pt, pitch: number): number =>
  Math.max(1, Math.min(MAX_FENCE_REPEAT, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (pitch * MM))));

/** How many posts and pickets {@link fencePieces} stands along `f`. */
export function fenceUprights(f: Pick<Fence, "points" | "closed" | "style">, profile: FenceProfile): number {
  const { runs, ring } = fenceRuns(f);
  const pitch = profile.pickets?.[2];
  return runs.reduce(
    (n, [a, b]) =>
      n +
      corePostCount(Math.hypot(b[0] - a[0], b[1] - a[1]), f.style) +
      (pitch === undefined ? 0 : picketsOn(a, b, pitch)),
    ring || runs.length === 0 ? 0 : 1,
  );
}

/**
 * A fence's plan pieces, each with its [bottom, top] in mm above its base: a post on every tick the
 * core draws (`fencePosts`), and per run its rails and its pickets, each a box aligned with the run.
 * A fence with no run of positive length has no piece. `standing` says where it leaves the floor for the
 * ground (card RM9.427): a post and a picket stand on what is under their centre ({@link footUnder}), a rail is
 * cut at the change, and each piece on the ground then has its `foot`, the ground's height at the run's two ends
 * (a post's twice).
 */
export function fencePieces(
  f: Pick<Fence, "points" | "closed" | "style">,
  profile: FenceProfile,
  height: number,
  standing?: Pick<StoreyGround, "at" | "zAt" | "stretches">,
): Array<{
  poly: Polygon;
  z: readonly [number, number];
  foot?: readonly [number, number];
}> {
  const out: Array<{ poly: Polygon; z: readonly [number, number]; foot?: readonly [number, number] }> = [];
  const upright = (c: Pt, poly: Polygon): { poly: Polygon; foot?: readonly [number, number] } => {
    const z = standing && footUnder(standing, c, poly);
    return z === undefined ? { poly } : { poly, foot: [z, z] };
  };
  // A box `w` long along the run a→b, `d` deep across it, centred on `c`.
  const box = (c: Pt, [a, b]: [Pt, Pt], w: number, d: number): Polygon => {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const ux = (b[0] - a[0]) / len;
    const uy = (b[1] - a[1]) / len;
    const p = (s: number): Pt => [Math.round(c[0] + ux * s), Math.round(c[1] + uy * s)];
    return slab2d(p(-w / 2), p(w / 2), d);
  };
  for (const p of fencePosts(f))
    out.push({ z: [0, height], ...upright(p.at, box(p.at, p.run, profile.post * MM, profile.post * MM)) });
  for (const [a, b] of fenceRuns(f).runs) {
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const stretches = standing?.stretches(a, b) ?? [{ a, b, foot: undefined }];
    for (const [depth, z0, z1] of profile.rails)
      for (const s of stretches)
        out.push({
          poly: slab2d(s.a, s.b, depth * MM),
          z: [Math.min(z0, height), Math.min(z1, height)],
          ...(s.foot ? { foot: s.foot } : {}),
        });
    if (profile.pickets) {
      const [w, d, pitch] = profile.pickets;
      const m = picketsOn(a, b, pitch);
      const pw = Math.min(w * MM, len / m);
      for (let j = 0; j < m; j++) {
        const c = at(a, b, (j + 0.5) / m);
        out.push({ z: [0, height], ...upright(c, box(c, [a, b], pw, d * MM)) });
      }
    }
  }
  return out;
}

/**
 * A balcony's railing, mm: drafting defaults, ledgered (`outdoor-rail-height-default`,
 * `outdoor-rail-profile-default`). 1100 mm is the guard height Approved Document K (2013) table 3.1
 * asks on an external balcony; balusters 110 apart leave 90 mm, under its 100 mm sphere (3.2).
 */
export const BALCONY_RAIL_HEIGHT_MM = 1100;
export const BALCONY_RAIL_PROFILE: FenceProfile = {
  post: 60,
  rails: [
    [60, 1040, 1100],
    [40, 100, 140],
  ],
  pickets: [20, 20, 110],
};

/** The core's railing pitch (`railRun`, `src/elements/glyph-lib.ts`): nominal 1200 mm, 2 to 24 divisions. */
export const CORE_RAIL_PITCH_MM = 1200;
export const CORE_RAIL_POSTS = [2, 24] as const;

/** A railed side's slab edge, in the core's page order (`edgeEndpoints`), and its outward normal. */
function railEdge(poly: Polygon, side: string): { a: Pt; b: Pt; n: Pt } | undefined {
  const xs = poly.outer.map((p) => p[0]);
  const ys = poly.outer.map((p) => p[1]);
  const [x0, x1, y0, y1] = [minOf(xs), maxOf(xs), minOf(ys), maxOf(ys)];
  switch (side) {
    case "top":
      return { a: [x0, y0], b: [x1, y0], n: [0, -1] };
    case "bottom":
      return { a: [x0, y1], b: [x1, y1], n: [0, 1] };
    case "left":
      return { a: [x0, y0], b: [x0, y1], n: [-1, 0] };
    case "right":
      return { a: [x1, y0], b: [x1, y1], n: [1, 0] };
    default:
      return undefined;
  }
}

/** One railed slab edge as {@link railPieces} reads it: its ends, its outward unit normal, and how far the
 *  run's start and end move in along it (negative: out past the corner). */
interface RailEdge3 {
  a: Pt;
  b: Pt;
  n: Pt;
  from: number;
  to: number;
  /**
   * Stretches whose posts, balusters and lower rails are left out, µm along the edge from `a`
   * (ascending, apart); absent or empty: none.
   */
  gaps?: ReadonlyArray<readonly [number, number]>;
  /** Stretches the top rail (the profile's first rail) is broken over, likewise; within `gaps`. */
  topGaps?: ReadonlyArray<readonly [number, number]>;
}

/**
 * One edge's run [`from`, `to`] (µm along the edge from `a`) less its `gaps`, for {@link railPieces}:
 * the pieces left, each a post clear of every gap; the tick posts inside a piece (the same points as
 * an edge without gaps, so a neighbour shares its corner post), a post at each end a gap made, and
 * the profile's lower rails and balusters per piece. The top rail (the profile's first rail) spans
 * the whole run less its `topGaps`, ending exactly at each.
 */
function gappedRun(o: {
  a: Pt;
  p: (q: Pt, s: number) => Pt;
  run: [Pt, Pt];
  from: number;
  to: number;
  len: number;
  div: number;
  c: number;
  gaps: ReadonlyArray<readonly [number, number]>;
  topGaps: ReadonlyArray<readonly [number, number]>;
  posts: Map<string, { at: Pt; run: [Pt, Pt] }>;
  out: Array<{ poly: Polygon; z: readonly [number, number] }>;
  profile: FenceProfile;
  height: number;
  u: Pt;
}): void {
  const { a, p, run, from, to, len, div, c, gaps, topGaps, posts, out, profile, height, u } = o;
  // The top rail: the run less its top gaps, each piece ending where a gap begins or ends.
  const top = profile.rails[0];
  if (top) {
    let s0 = from;
    let cut0 = false;
    const piece = (s1: number, e1: number, cs: boolean, ce: boolean): void => {
      if (e1 <= s1) return;
      const r0 = cs ? p(a, s1) : at(run[0], run[1], 0);
      const r1 = ce ? p(a, e1) : at(run[0], run[1], 1);
      out.push({ poly: slab2d(r0, r1, top[0] * MM), z: [Math.min(top[1], height), Math.min(top[2], height)] });
    };
    for (const [g0, g1] of topGaps) {
      if (g1 <= s0) continue;
      if (g0 >= to) break;
      piece(s0, g0, cut0, true);
      s0 = Math.max(s0, g1);
      cut0 = true;
    }
    piece(s0, to, cut0, false);
  }
  // The pieces: [start, end] along the edge, and whether each end is a gap's (a post of its own).
  const pieces: Array<{ s: number; e: number; sCut: boolean; eCut: boolean }> = [];
  let s = from;
  let sCut = false;
  for (const [g0, g1] of gaps) {
    if (g1 + c <= s) continue;
    if (g0 - c >= to) break;
    const e = g0 - c;
    if (e - s >= 2 * c) pieces.push({ s, e, sCut, eCut: true });
    if (g1 + c > s) {
      s = g1 + c;
      sCut = true;
    }
  }
  if (to - s >= (sCut ? 2 * c : 0) && to > s) pieces.push({ s, e: to, sCut, eCut: false });
  const add = (q: Pt): void => {
    const key = `${q[0]},${q[1]}`;
    if (!posts.has(key)) posts.set(key, { at: q, run });
  };
  for (let k = 0; k <= div; k++) {
    const t = from + (len * k) / div;
    // A tick post stands where a piece holds it whole, and clear of a post a gap made.
    if (pieces.some((q) => t >= q.s + (q.sCut ? 2 * c : 0) && t <= q.e - (q.eCut ? 2 * c : 0)))
      add(at(run[0], run[1], k / div));
  }
  for (const q of pieces) {
    const r0 = q.sCut ? p(a, q.s) : at(run[0], run[1], 0);
    const r1 = q.eCut ? p(a, q.e) : at(run[0], run[1], 1);
    if (q.sCut) add(r0);
    if (q.eCut) add(r1);
    const lenq = q.e - q.s;
    for (const [depth, z0, z1] of profile.rails.slice(1))
      out.push({ poly: slab2d(r0, r1, depth * MM), z: [Math.min(z0, height), Math.min(z1, height)] });
    if (profile.pickets) {
      const [w, d, pitch] = profile.pickets;
      const bottomTop = Math.min(profile.rails[1]?.[2] ?? 0, height);
      const topBottom = Math.min(profile.rails[0]?.[1] ?? height, height);
      const m = Math.max(1, Math.min(MAX_FENCE_REPEAT, Math.ceil(lenq / (pitch * MM))));
      for (let j = 1; j < m; j++) {
        const g = at(r0, r1, j / m);
        const box = slab2d(
          [Math.round(g[0] - (u[0] * w * MM) / 2), Math.round(g[1] - (u[1] * w * MM) / 2)],
          [Math.round(g[0] + (u[0] * w * MM) / 2), Math.round(g[1] + (u[1] * w * MM) / 2)],
          d * MM,
        );
        out.push({ poly: box, z: [bottomTop, topBottom] });
      }
    }
  }
}

/**
 * A railing as plan pieces, each with its [bottom, top] in mm above its foot: per edge a run half a
 * post inside the slab edge (against its outward normal `n`), its ends moved by `from` and `to`; a
 * post on each tick the core draws (`railRun`: the whole edge's length over 1200 mm, 2 to 24
 * divisions), spread over the run, so each stands within half a post of its tick, one post per
 * point two runs share; the profile's rails along the run and its balusters between. An edge no
 * longer than a post builds nothing. On an edge with `gaps` the posts, balusters and lower rails
 * stand in the pieces of its run the gaps leave, each a post clear of a gap: a piece ends with a post
 * whose face is the gap's end, keeps the tick posts that stand inside it, and takes its own lower
 * rails and balusters; a piece too short for two posts apart is left out. The top rail runs on over
 * the gaps, the whole run, broken only over `topGaps`.
 */
function railPieces(
  edges: readonly RailEdge3[],
  profile: FenceProfile,
  height: number,
): Array<{ poly: Polygon; z: readonly [number, number] }> {
  const out: Array<{ poly: Polygon; z: readonly [number, number] }> = [];
  const c = (profile.post * MM) / 2;
  const posts = new Map<string, { at: Pt; run: [Pt, Pt] }>();
  for (const { a, b, n, from, to, gaps, topGaps } of edges) {
    const len0 = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len0 <= 2 * c) continue;
    const u: Pt = [(b[0] - a[0]) / len0, (b[1] - a[1]) / len0];
    const p = (q: Pt, s: number): Pt => [
      Math.round(q[0] - n[0] * c + u[0] * s),
      Math.round(q[1] - n[1] * c + u[1] * s),
    ];
    const run: [Pt, Pt] = [p(a, from), p(b, -to)];
    const len = len0 - (from + to);
    // The core counts its divisions on the whole edge (`railRun`'s `len`), not on the moved run.
    const div = postIntervals(len0, CORE_RAIL_PITCH_MM, CORE_RAIL_POSTS);
    if (gaps?.length || topGaps?.length) {
      gappedRun({
        a,
        p,
        run,
        from,
        to: len0 - to,
        len,
        div,
        c,
        gaps: gaps ?? [],
        topGaps: topGaps ?? [],
        posts,
        out,
        profile,
        height,
        u,
      });
      continue;
    }
    for (let k = 0; k <= div; k++) {
      const q = at(run[0], run[1], k / div);
      const key = `${q[0]},${q[1]}`;
      if (!posts.has(key)) posts.set(key, { at: q, run });
    }
    for (const [depth, z0, z1] of profile.rails)
      out.push({ poly: slab2d(run[0], run[1], depth * MM), z: [Math.min(z0, height), Math.min(z1, height)] });
    if (profile.pickets) {
      const [w, d, pitch] = profile.pickets;
      // balusters from the bottom rail's top to the handrail's bottom (the profile's first two rails)
      const bottomTop = Math.min(profile.rails[1]?.[2] ?? 0, height);
      const topBottom = Math.min(profile.rails[0]?.[1] ?? height, height);
      const m = Math.max(1, Math.min(MAX_FENCE_REPEAT, Math.ceil(len / (pitch * MM))));
      for (let j = 1; j < m; j++) {
        const q = at(run[0], run[1], j / m);
        const box = slab2d(
          [Math.round(q[0] - (u[0] * w * MM) / 2), Math.round(q[1] - (u[1] * w * MM) / 2)],
          [Math.round(q[0] + (u[0] * w * MM) / 2), Math.round(q[1] + (u[1] * w * MM) / 2)],
          d * MM,
        );
        out.push({ poly: box, z: [bottomTop, topBottom] });
      }
    }
  }
  const post = profile.post * MM;
  for (const { at: q, run } of posts.values()) {
    const len = Math.hypot(run[1][0] - run[0][0], run[1][1] - run[0][1]);
    const ux = (run[1][0] - run[0][0]) / len;
    const uy = (run[1][1] - run[0][1]) / len;
    const e = (s: number): Pt => [Math.round(q[0] + ux * s), Math.round(q[1] + uy * s)];
    out.unshift({ poly: slab2d(e(-post / 2), e(post / 2), post), z: [0, height] });
  }
  return out;
}

/**
 * A balcony's railing as plan pieces, each with its [bottom, top] in mm above the slab's top: per
 * railed side (`rail`, a balcony is rectangle-only) a run half a post inside the slab edge and half a
 * post short of each corner, so two railed sides meet on one corner post; a post on each tick the
 * core draws (`railRun`: the whole side's length over 1200 mm, 2 to 24 divisions), spread over the
 * shortened run, so each stands within half a post of its tick, one post per point where two sides
 * share it; the profile's rails along the run and its balusters between. A side word this package
 * does not know builds nothing.
 */
export function balconyRailPieces(
  poly: Polygon,
  sides: readonly string[],
  profile: FenceProfile = BALCONY_RAIL_PROFILE,
  height: number = BALCONY_RAIL_HEIGHT_MM,
): Array<{ poly: Polygon; z: readonly [number, number] }> {
  const c = (profile.post * MM) / 2;
  const edges = sides.flatMap((side) => {
    const e = railEdge(poly, side);
    return e ? [{ ...e, from: c, to: c }] : [];
  });
  return railPieces(edges, profile, height);
}

/**
 * A floor void's railing (`void … rail`, card RM9.134) as plan pieces, each with its [bottom, top] in
 * mm above the floor level: the balcony's railing on each railed edge of the void's outline, on the
 * side the core draws it, the hole's (`railRun` against the edge's outward normal, which the ring's
 * own winding gives, as `edgesOf` in `src/elements/void.ts` takes it). A run ends half a post short
 * of a corner, except where the next edge is railed too: there it ends where that edge's run does
 * (`cornerShift`: short of a convex corner, past a reflex one; straight on through a straight one),
 * so the two share one corner post. A zero-length edge is stepped over; an edge no longer than a
 * post builds nothing, so its neighbours end as at an edge with no railing.
 *
 * `gapsOf`, when given, is asked per railed edge for the stretches (µm along the edge from its first
 * point) where something else stands in a {@link VoidRailBand}: the room the whole railing may take,
 * whose stretches lose their posts, balusters and lower rails, and, where it found any, the room of
 * the top rail, whose stretches break the top rail (`railPieces`). Runs still meet at their corners
 * as on an edge without gaps, so the top rails join; a corner post stands where neither edge's gap
 * reaches it.
 */
export function voidRailPieces(
  ring: readonly Pt[],
  railed: readonly number[],
  profile: FenceProfile = BALCONY_RAIL_PROFILE,
  height: number = BALCONY_RAIL_HEIGHT_MM,
  gapsOf?: (band: VoidRailBand) => ReadonlyArray<readonly [number, number]>,
): Array<{ poly: Polygon; z: readonly [number, number] }> {
  const k = ring.length;
  const c = (profile.post * MM) / 2;
  // The shoelace sign: positive is clockwise on the page (y down), as the core's
  // `polygonSignedArea2` reads it.
  let area2 = 0;
  for (let i = 0; i < k; i++) {
    const p = ring[i] as Pt;
    const q = ring[(i + 1) % k] as Pt;
    area2 += p[0] * q[1] - q[0] * p[1];
  }
  const clockwise = area2 > 0;
  const on = new Set(railed);
  const sides = ring.map((a, i) => {
    const b = ring[(i + 1) % k] as Pt;
    const ux = Math.sign(b[0] - a[0]);
    const uy = Math.sign(b[1] - a[1]);
    const n: Pt = clockwise ? [uy, -ux] : [-uy, ux];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    // An edge no longer than a post builds nothing (`railPieces`): unrailed for its neighbours too.
    const built = on.has(i) && len > 2 * c;
    const along = [-2 * c, len + 2 * c] as const;
    const top = profile.rails[0];
    const gaps =
      built && gapsOf ? mergeGaps(gapsOf({ edge: i, a, b, n, along, inward: [0, 2 * c], height: [0, height] })) : [];
    const topGaps =
      built && gapsOf && top && gaps.length > 0
        ? mergeGaps(
            gapsOf({
              edge: i,
              a,
              b,
              n,
              along,
              inward: [c - (top[0] * MM) / 2, c + (top[0] * MM) / 2],
              height: [Math.min(top[1], height), Math.min(top[2], height)],
              top: true,
            }),
          )
        : [];
    return { a, b, n, len, railed: built, gaps, topGaps };
  });
  // How far edge `i`'s run moves in at one end (`step` -1 its start, +1 its end).
  const shift = (i: number, step: 1 | -1): number => {
    const e = sides[i] as (typeof sides)[number];
    for (let j = 1; j < k; j++) {
      const f = sides[(i + step * j + k * k) % k] as (typeof sides)[number];
      if (f.a[0] === f.b[0] && f.a[1] === f.b[1]) continue;
      if (!f.railed) return c;
      const away: Pt = step === 1 ? [f.b[0] - f.a[0], f.b[1] - f.a[1]] : [f.a[0] - f.b[0], f.a[1] - f.b[1]];
      const into = -(away[0] * e.n[0] + away[1] * e.n[1]);
      return into > 0 ? c : into < 0 ? -c : 0;
    }
    return c;
  };
  const edges = sides.flatMap((e, i) =>
    e.railed
      ? [
          {
            a: e.a,
            b: e.b,
            n: e.n,
            from: shift(i, -1),
            to: shift(i, 1),
            ...(e.gaps.length ? { gaps: e.gaps } : {}),
            ...(e.topGaps.length ? { topGaps: e.topGaps } : {}),
          },
        ]
      : [],
  );
  return railPieces(edges, profile, height);
}

/**
 * The room a void's railing may take along one railed edge, for `voidRailPieces`'s `gapsOf`: the
 * edge (its ends and outward normal), and how far along it (µm from `a`, past each corner by two
 * posts, for a run moved past a reflex corner and its post) and how far into the hole (a post's
 * depth) the railing can reach.
 */
export interface VoidRailBand {
  edge: number;
  a: Pt;
  b: Pt;
  n: Pt;
  along: readonly [number, number];
  inward: readonly [number, number];
  /** Mm above the railing's foot: the whole railing's [0, height], or its top rail's. */
  height: readonly [number, number];
  /** The top rail's room (asked only where the whole railing's room has a gap). */
  top?: true;
}

/** Stretches sorted and joined where they meet or overlap. */
function mergeGaps(gaps: ReadonlyArray<readonly [number, number]>): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  for (const [g0, g1] of [...gaps].sort((x, y) => x[0] - y[0] || x[1] - y[1])) {
    const last = out[out.length - 1];
    if (last && g0 <= last[1]) last[1] = Math.max(last[1], g1);
    else out.push([g0, g1]);
  }
  return out;
}

/**
 * The extent along `axis` of where a closed shell and an axis-aligned box meet, or `null` where they
 * do not: every point of the shell's surface inside the box (each triangle clipped to the box's six
 * planes) and every corner of the box inside the shell (ray parity), whose extremes bound the
 * common part along any axis. From the shell's own faces, never its bounding box.
 */
export function extentInBox(
  shell: { positions: readonly number[]; indices: readonly number[] },
  lo: readonly [number, number, number],
  hi: readonly [number, number, number],
  axis: 0 | 1 | 2,
): [number, number] | null {
  const P = shell.positions;
  const I = shell.indices;
  const v = (i: number): [number, number, number] => [
    P[3 * i] as number,
    P[3 * i + 1] as number,
    P[3 * i + 2] as number,
  ];
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (let t = 0; t < I.length; t += 3) {
    let poly = [v(I[t] as number), v(I[t + 1] as number), v(I[t + 2] as number)];
    for (let k = 0; k < 3 && poly.length > 0; k++) {
      for (const [bound, keep] of [
        [lo[k] as number, 1],
        [hi[k] as number, -1],
      ] as const) {
        const next: Array<[number, number, number]> = [];
        for (let i = 0; i < poly.length; i++) {
          const p = poly[i] as [number, number, number];
          const q = poly[(i + 1) % poly.length] as [number, number, number];
          const dp = ((p[k] as number) - bound) * keep;
          const dq = ((q[k] as number) - bound) * keep;
          if (dp >= 0) next.push(p);
          if (dp >= 0 !== dq >= 0) {
            const f = dp / (dp - dq);
            next.push([p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f, p[2] + (q[2] - p[2]) * f]);
          }
        }
        poly = next;
        if (poly.length === 0) break;
      }
    }
    for (const p of poly) {
      min = Math.min(min, p[axis]);
      max = Math.max(max, p[axis]);
    }
  }
  for (let m = 0; m < 8; m++) {
    const q: [number, number, number] = [
      (m & 1 ? hi[0] : lo[0]) as number,
      (m & 2 ? hi[1] : lo[1]) as number,
      (m & 4 ? hi[2] : lo[2]) as number,
    ];
    if (insideShell(q, P, I)) {
      min = Math.min(min, q[axis]);
      max = Math.max(max, q[axis]);
    }
  }
  return min <= max ? [min, max] : null;
}

/** Whether `q` lies inside a closed shell: the parity of a fixed, skewed ray's crossings. */
function insideShell(q: readonly [number, number, number], P: readonly number[], I: readonly number[]): boolean {
  const d = [1, 0.000_123_457, 0.000_234_567] as const;
  let hits = 0;
  for (let t = 0; t < I.length; t += 3) {
    const a = 3 * (I[t] as number);
    const b = 3 * (I[t + 1] as number);
    const c = 3 * (I[t + 2] as number);
    const e1 = [
      (P[b] as number) - (P[a] as number),
      (P[b + 1] as number) - (P[a + 1] as number),
      (P[b + 2] as number) - (P[a + 2] as number),
    ];
    const e2 = [
      (P[c] as number) - (P[a] as number),
      (P[c + 1] as number) - (P[a + 1] as number),
      (P[c + 2] as number) - (P[a + 2] as number),
    ];
    const h = [
      d[1] * (e2[2] as number) - d[2] * (e2[1] as number),
      d[2] * (e2[0] as number) - d[0] * (e2[2] as number),
      d[0] * (e2[1] as number) - d[1] * (e2[0] as number),
    ];
    const det =
      (e1[0] as number) * (h[0] as number) +
      (e1[1] as number) * (h[1] as number) +
      (e1[2] as number) * (h[2] as number);
    if (det === 0) continue;
    const f = 1 / det;
    const s = [q[0] - (P[a] as number), q[1] - (P[a + 1] as number), q[2] - (P[a + 2] as number)];
    const u =
      f *
      ((s[0] as number) * (h[0] as number) + (s[1] as number) * (h[1] as number) + (s[2] as number) * (h[2] as number));
    if (u < 0 || u > 1) continue;
    const w = [
      (s[1] as number) * (e1[2] as number) - (s[2] as number) * (e1[1] as number),
      (s[2] as number) * (e1[0] as number) - (s[0] as number) * (e1[2] as number),
      (s[0] as number) * (e1[1] as number) - (s[1] as number) * (e1[0] as number),
    ];
    const vv = f * (d[0] * (w[0] as number) + d[1] * (w[1] as number) + d[2] * (w[2] as number));
    if (vv < 0 || u + vv > 1) continue;
    if (
      f *
        ((e2[0] as number) * (w[0] as number) +
          (e2[1] as number) * (w[1] as number) +
          (e2[2] as number) * (w[2] as number)) >
      0
    )
      hits++;
  }
  return hits % 2 === 1;
}
