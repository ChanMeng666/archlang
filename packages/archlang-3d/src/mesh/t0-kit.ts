/**
 * The T0 kit (visual-assets V2, V5, V6): the part type every generator returns and the few helpers
 * the generators share, kept apart from `t0.ts` so the batch modules (`t0-living.ts`,
 * `t0-utility.ts`) and `t0.ts` itself read them without an import cycle. Local frame and units:
 * `t0.ts`.
 *
 * The idea of a cushion built from superellipses and progressively inset sections comes from
 * sand3d, programs/tufted_chair.py (Apache-2.0). The tables and mesh construction here are ours.
 */
import * as core from "@chanmeng666/archlang";
import type { MaterialSlot } from "../materials.js";

/** A section's shape inside its box. A plain box needs no fields. */
export interface SectionShape {
  /** The ellipse inscribed in the box (a 16-gon). */
  round?: boolean;
  /** Inscribed superellipse exponent. 4 is softer, 6 squarer. Takes precedence over round and radius. */
  squareness?: 4 | 6;
  /** Rounded corners of this radius (mm; clamped to half the shorter side): quarter arcs. */
  radius?: number;
  /**
   * An explicit polygon, each point a FRACTION of the box ([0, 1] on each axis, from its low
   * corner; a point outside throws): a chaise's curve, a leaning cushion. It should touch all four
   * sides of the box. It overrides the other shapes.
   */
  profile?: ReadonlyArray<readonly [number, number]>;
}

/** A ring about the centre of the part. Offsets are millimetres in its local frame. */
interface LoftRing {
  /** Fraction of the rise. The last ring is always at the top. */
  height?: number;
  /** Fractions of the original width and depth. Depth defaults to the width fraction. */
  width: number;
  depth?: number;
  dx?: number;
  dz?: number;
}

/**
 * One part, millimetres, local frame: the box `x0..x1` × `y0..y1` (above the floor) × `z0..z1`.
 * Its section lies across the extrusion: plan (x, z) when vertical, (z, y) for `axis: "x"`,
 * (x, y) for `axis: "z"`.
 */
export interface Part extends SectionShape {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
  /** Its material slot; omitted = `body` (the furniture kind's own colour). */
  mat?: MaterialSlot;
  /** Extruded sideways: along the width (`x`: a bolster, a rail) or the depth (`z`: an arm). */
  axis?: "x" | "z";
  /** Holes through a vertical part's plan section (a worktop around its sink); a sideways part with holes throws. */
  holes?: Array<SectionShape & { x0: number; x1: number; z0: number; z1: number }>;
  /**
   * Vertical, no holes or profile. Join successive sections by quads and cap both ends.
   * A named first ring starts from the full box at the bottom: [{ width: 0.7 }] is a straight
   * taper. The original [height, scale] rows still repeat the first scale at the bottom, so a
   * dome can widen above its foot. A ring including its offsets must fit the box.
   * A final ring with both scales zero closes to a single vertex.
   */
  loft?: ReadonlyArray<readonly [height: number, scale: number] | LoftRing>;
}

/**
 * One T0 family as a batch module declares it: the catalogue names it answers to (every alias of
 * the core's family row), its ledgered height (the tallest point, mm), the underside of a
 * wall-hung piece (`mountMm`: nothing is drawn below it and it is never carried down to the
 * floor), its material slots in `MATERIAL_SLOTS` order, whether it is handed, and its generator.
 */
export interface T0Family {
  names: readonly string[];
  heightMm: number;
  mountMm?: number;
  /**
   * Hung by its TOP at `heightMm`, its underside a function of its size (a television: a 16:9
   * panel from its width). Nothing is carried down to the floor; the mesh builder ledgers each
   * piece's own underside, never one figure for the family.
   */
  hungFromTop?: true;
  materials: readonly Exclude<MaterialSlot, "body">[];
  /**
   * The piece is NOT its own mirror image across its width (an L-sofa's return, a chaise's one
   * arm, a grand piano's bent side). The core draws each of these families handed too, so the
   * model gains no hand the drawing lacks; a reflected piece (its own `mirror`, or a reflecting
   * `place`) is built reflected (`Furniture.mirror`).
   *
   * A function says at which sizes the piece is handed, for a family the core reads off its own
   * long axis (`axisPt`, glyphs-outdoor.ts): a bicycle laid along its width has its front at the
   * right, one stood along its depth is symmetric across its width (card V7). At every other size
   * the generator is mirror-symmetric, so a reflection of it changes nothing.
   */
  handed?: true | ((W: number, D: number) => boolean);
  /**
   * A further default of the family the model is built with, ledgered per category beside its
   * height (`furniture-height-t0`): a pool's water level at grade (product-roadmap RM8.9). Most
   * families have none.
   */
  defaults?: ReadonlyArray<{ readonly field: string; readonly value: number; readonly rule: string }>;
  /** Built on the seats the core draws for it (`seated`). */
  seated?: true;
  /** `null` only for a `seated` family beside a core that cannot say where the seats are. */
  gen: (W: number, D: number) => Part[] | null;
}

export const clamp = (x: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, x));

/**
 * `v` held to 1/64 mm: a box measure under a profile whose points are multiples of 1/64 of the box
 * (a chair's side view, a mailbox's tunnel), so every point is exact and lands on its mirror
 * partner's negation even at a micrometre rounding tie.
 */
export const snap64 = (v: number): number => Math.round(v * 64) / 64;

/** The most doors a run is divided into, as the core caps a symbol's divisions (bounded output). */
export const MAX_DOORS = 64;

/** A part on the box `x0..x1` × `z0..z1` × `y0..y1` in slot `mat`, with any further fields. */
export const P = (
  mat: MaterialSlot,
  x0: number,
  x1: number,
  z0: number,
  z1: number,
  y0: number,
  y1: number,
  more: Partial<Part> = {},
): Part => ({ x0, x1, z0, z1, y0, y1, mat, ...more });

/** A part thinner than this (mm) on any axis is left out: a detail the footprint has no room for. */
const MIN_PART_MM = 1;

/**
 * `p` clipped to the footprint (half-extents `hw`, `hd`) and to the heights `y0..y1`, or `null` when the
 * clip leaves it thinner than `MIN_PART_MM`. Symmetric about x = 0, so a mirrored pair stays one.
 */
export function clipPart(p: Part, hw: number, hd: number, y0: number, y1: number): Part | null {
  const q: Part = {
    ...p,
    x0: Math.max(p.x0, -hw),
    x1: Math.min(p.x1, hw),
    z0: Math.max(p.z0, -hd),
    z1: Math.min(p.z1, hd),
    y0: Math.max(p.y0, y0),
    y1: Math.min(p.y1, y1),
  };
  return q.x1 - q.x0 >= MIN_PART_MM && q.z1 - q.z0 >= MIN_PART_MM && q.y1 - q.y0 >= MIN_PART_MM ? q : null;
}

/**
 * `n` intervals across `[-half, half]`, `gap` apart, symmetric by construction: interval `n-1-k`
 * is interval `k` negated exactly, so a row of doors or cushions is its own mirror image.
 */
export function span(n: number, half: number, gap: number): Array<[number, number]> {
  const each = (2 * half - (n - 1) * gap) / n;
  const out: Array<[number, number]> = new Array(n);
  for (let k = 0; k < Math.floor(n / 2); k++) {
    const a = -half + k * (each + gap);
    const b = a + each;
    out[k] = [a, b];
    out[n - 1 - k] = [-b, -a];
  }
  if (n % 2 === 1) out[(n - 1) / 2] = [-each / 2, each / 2];
  return out;
}

/** The part and its mirror across the width (x → −x), exact. */
export function pair(p: Part): Part[] {
  const other = { ...p, x0: -p.x1, x1: -p.x0 };
  if (p.loft) other.loft = p.loft.map((r) => ("dx" in r && r.dx ? { ...r, dx: -r.dx } : r));
  return [p, other];
}

/** Inset of the flat face from the slab edge, also the clearance for anything resting on it. */
export const bevelRun = (w: number, d: number): number => Math.min(7, w / 8, d / 8);

/** Ease the upper edge of a slab with a 45° bevel. On narrow pieces leave at least 3/4 flat. */
export function bevel(w: number, d: number, thickness: number, radius: number): Pick<Part, "loft" | "radius"> {
  const run = bevelRun(w, d);
  return {
    radius,
    loft: [
      { height: 1 - run / thickness, width: 1 },
      { width: 1 - (2 * run) / w, depth: 1 - (2 * run) / d },
    ],
  };
}

/**
 * The sofa's body (V3) with arms `arm` wide and `seats` cushions (by default one per 0.62 depths of
 * seat, `[1, 4]`, as the plan's `drawSofa`): the sofa, the loveseat (two) and the armchair (one,
 * broader arms) are one construction, as `seatBody` makes them one drawing in the core.
 */
export function upholstered(W: number, D: number, arm: number, seats?: number): Part[] {
  const [hw, hd] = [W / 2, D / 2];
  const back = clamp(D * 0.18, 110, 220);
  const legH = 80;
  const seat = 250;
  const inner = hw - arm;
  const n = seats ?? clamp(Math.round((2 * inner) / (0.62 * Math.min(D, 1000))), 1, 4);
  const cushions = span(n, inner - 6, 12);
  const backCush = clamp((hd * 2 - back) * 0.24, 90, 200);
  // Across the middle 20/32 of the arm, its n=4 underside rises by at most
  // 1/64 of its height (arm top minus legH), from the lowest chord of the section.
  // Keep the feet under that span even on wide arms, and bury their tops by extending 10 mm.
  const bearing = (arm * 20) / 32;
  const leg = Math.min(40, bearing);
  const inset = clamp(30, (arm - bearing) / 2, (arm - leg) / 2);
  const legs = [-hd + 30, hd - 30 - leg].flatMap((z) =>
    pair(P("wood_dark", -hw + inset, -hw + inset + leg, z, z + leg, 0, legH + 10, { loft: [{ width: 0.76 }] })),
  );
  return [
    ...legs,
    P("fabric", -inner, inner, -hd, hd - 40, legH, seat),
    ...pair(P("fabric", -hw, -inner, -hd, hd, legH, 620, { axis: "z", squareness: 4 })),
    P("fabric", -inner, inner, -hd, -hd + back, legH, 800, { axis: "x", radius: Math.min(back * 0.45, 70) }),
    ...cushions.map(([a, b]) =>
      P("cushion", a, b, -hd + back + 4, hd - 4, seat, seat + 180, { axis: "x", squareness: 4 }),
    ),
    ...cushions.map(([a, b]) =>
      P("cushion", a, b, -hd + back, -hd + back + backCush, seat + 180, 760, {
        axis: "x",
        profile: BACK_CUSHION,
      }),
    ),
  ];
}

/** A back cushion's section (z, y): leaning back from its seat, its top rounded over. */
export const BACK_CUSHION: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [0.55, 0.96],
  [0.35, 1],
  [0, 0.9],
];

/**
 * A chair seen side-on (V7), fractions of its box, multiples of 1/64 (so a mirrored chair's points
 * land on its partner's): u from its back (0) to its front (1), v from the floor (0) to its top
 * (1): the back post rising from the floor, the seat at 29/64–34/64 of the height, the front leg.
 * Extruded across the chair's width it is a sled-base chair: the two leg panels, the seat, the back.
 */
export const SIDE_CHAIR: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [6 / 64, 0],
  [6 / 64, 29 / 64],
  [58 / 64, 29 / 64],
  [58 / 64, 0],
  [1, 0],
  [1, 34 / 64],
  [6 / 64, 34 / 64],
  [6 / 64, 1],
  [0, 1],
];

/** Where a chair's back is: toward −z (it faces +z), +z, −x or +x. */
export type ChairBack = "-z" | "+z" | "-x" | "+x";

/**
 * The side-view polygon `profile` (u from the back) set in the box `x0..x1` × `z0..z1` × `y0..y1`
 * with its back toward `back`: extruded across the chair's own width (`axis`), the profile flipped
 * end for end when the back is on the box's high side. A chair at `-x` and one at `+x` built on
 * mirrored boxes are each other's reflection.
 */
export function sideways(
  mat: MaterialSlot,
  box: { x0: number; x1: number; z0: number; z1: number },
  y0: number,
  y1: number,
  back: ChairBack,
  profile: ReadonlyArray<readonly [number, number]>,
): Part {
  const flip = back === "+z" || back === "+x";
  return P(mat, box.x0, box.x1, box.z0, box.z1, y0, y1, {
    axis: back === "-z" || back === "+z" ? "x" : "z",
    profile: flip ? profile.map(([u, v]): readonly [number, number] => [1 - u, v]) : profile,
  });
}

/** What the core says a symbol that draws its own seats draws (`SymbolSeating`). Not a name of this package's. */
type Plan = NonNullable<ReturnType<typeof core.symbolSeating>>;

/** The core's layout of a seated symbol, or `undefined` beside a core older than that export. */
const seatingOf = (core as Partial<typeof core>).symbolSeating;

/** Whether the core can say where a seated family's seats are: without it the family stands as a grey box. */
export const canSeat = typeof seatingOf === "function";

/**
 * A family whose symbol draws its own seats (card RM9.934): `gen` is given the top and the seats the core
 * draws at that size, and builds on them, so this package holds no second copy of a chair band, a tuck or
 * a seat count. Such a piece fills what the plan draws, which may stop short of the footprint.
 */
export function seated(
  family: string,
  gen: (W: number, D: number, plan: Plan) => Part[],
): Pick<T0Family, "seated" | "gen"> {
  return {
    seated: true,
    gen(W, D) {
      const plan = seatingOf?.(family, { w: W, h: D });
      return plan ? gen(W, D, plan) : null;
    },
  };
}

/** A box in plan, mm, in the local frame. */
export interface PlanBox {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/** The box of something the core draws. */
export const boxOf = (b: Plan["top"]): PlanBox => ({
  x0: b.at.x - b.w / 2,
  x1: b.at.x + b.w / 2,
  z0: b.at.y - b.h / 2,
  z1: b.at.y + b.h / 2,
});

const BACK = { top: "-z", bottom: "+z", left: "-x", right: "+x" } as const;

/** One seat: its box, the part under the top included, and where its back is. */
function seatBox(s: Plan["seats"][number]): { box: PlanBox; back: ChairBack } {
  const box = boxOf(s);
  if (s.back === "top") box.z1 += s.under;
  else if (s.back === "bottom") box.z0 -= s.under;
  else if (s.back === "left") box.x1 += s.under;
  else box.x0 -= s.under;
  return { box, back: BACK[s.back] };
}

/** Every seat the plan draws, each built by `chair` in its box with its back toward `back`. */
export function seats(plan: Plan, chair: (box: PlanBox, back: ChairBack) => Part[]): Part[] {
  return plan.seats.flatMap((s) => {
    const { box, back } = seatBox(s);
    return chair(box, back);
  });
}

/** A chair's seat and back in its side view (u from the back, v up): the shell over its sled. */
const SHELL: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [1, 7 / 64],
  [9 / 64, 7 / 64],
  [9 / 64, 1],
  [0, 1],
];

/** A chair's sled base in its side view (u from the back, v up): two legs and the rail on them. */
const SLED: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [4 / 64, 0],
  [4 / 64, 56 / 64],
  [60 / 64, 56 / 64],
  [60 / 64, 0],
  [1, 0],
  [1, 1],
  [0, 1],
];

/**
 * The chairs round a dining or a meeting table, 820 mm to the top of the back. Up to eight are each a
 * fabric shell on a sled of `sled`; more are one fabric piece each, so the part count stays bounded.
 */
export const tableChairs = (plan: Plan, sled: MaterialSlot): Part[] =>
  seats(plan, (b, back) =>
    plan.seats.length <= 8
      ? [sideways(sled, b, 0, 430, back, SLED), sideways("fabric", b, 400, 820, back, SHELL)]
      : [sideways("fabric", b, 0, 820, back, SIDE_CHAIR)],
  );

/** A plain table `W` × `D` (`drawTable`): the top, four tapered legs and the apron that ties them. */
export function plainTable(W: number, D: number): Part[] {
  const [hw, hd] = [W / 2, D / 2];
  const s = Math.min(W, D);
  const leg = clamp(s * 0.045, 30, 55);
  const ins = clamp(s * 0.05, 20, 70);
  const under = 715;
  const legs = [-hd + ins, hd - ins - leg].flatMap((z) =>
    pair(P("wood", -hw + ins, -hw + ins + leg, z, z + leg, 0, under, { radius: leg * 0.3, loft: [{ width: 0.72 }] })),
  );
  const a = ins + 8;
  // The apron is a 20 mm frame under the top; a table too small to frame an opening has none.
  const apron =
    hw - a - 20 >= 10 && hd - a - 20 >= 10
      ? [
          P("wood", -hw + a, hw - a, -hd + a, hd - a, 640, under, {
            holes: [{ x0: -hw + a + 20, x1: hw - a - 20, z0: -hd + a + 20, z1: hd - a - 20 }],
          }),
        ]
      : [];
  return [P("wood", -hw, hw, -hd, hd, under, 750, bevel(W, D, 750 - under, clamp(s * 0.02, 4, 20))), ...legs, ...apron];
}

/**
 * A dome's profile, each row `[a height as a fraction of the dome's, its radius there as a fraction
 * of the half-extents]` (once the top of a stacked tier; since RM8.6 a lofted ring, `Part.loft`).
 * The tables (`t0-outdoor.ts`) slice an ellipsoid at equal steps of latitude (15°), so the rings
 * crowd toward the top and the dome rounds over; the radii are cos(mid-latitude), the widest scaled
 * to 1, written out (no engine's `Math.cos` reaches a coordinate).
 */
export type DomeTable = ReadonlyArray<readonly [number, number]>;

/** A mound sitting on the ground: the ellipsoid from 30° below its equator (a shrub). */
export const MOUND: DomeTable = [
  [0.161, 0.932],
  [0.333, 1],
  [0.506, 1],
  [0.667, 0.932],
  [0.805, 0.8],
  [0.911, 0.614],
  [0.977, 0.386],
  [1, 0.132],
];

/** A hemisphere: the ellipsoid from its equator to its top (a bean bag's raised back). */
export const HEMI: DomeTable = [
  [0.259, 1],
  [0.5, 0.932],
  [Math.SQRT1_2, 0.8],
  [0.866, 0.614],
  [0.966, 0.386],
  [1, 0.132],
];

/**
 * The dome `table` from `y0` to `y1` over the half-extents `rx`, `rz`, centred on (`cx`, `cz`): one
 * lofted round part (`Part.loft`, product-roadmap RM8.6), its rings at the table's heights and
 * radii, so the crown, the mound and the bean bag read smooth rather than stacked (backlog VA.1).
 * Every ring is the exact 16-gon about the centre, so a dome on the centre line is its own mirror
 * image and no dome gains a hand.
 */
export function dome(
  mat: MaterialSlot,
  cx: number,
  cz: number,
  rx: number,
  rz: number,
  y0: number,
  y1: number,
  table: DomeTable,
): Part[] {
  return [P(mat, cx - rx, cx + rx, cz - rz, cz + rz, y0, y1, { round: true, loft: table })];
}

/**
 * Plinth, carcass with its fronts and pulls, and worktop: the kitchen run's body (900 mm worktop,
 * 100 mm recessed plinth). `hole` cuts the worktop (a sink); `carcassTop` stops the carcass lower
 * (under a sink's bowl); `fronts: false` leaves the front to the caller (an oven door).
 */
export function cabinet(
  W: number,
  D: number,
  opts: { hole?: Part["holes"]; carcassTop?: number; fronts?: boolean } = {},
): Part[] {
  const [hw, hd] = [W / 2, D / 2];
  const top = 870;
  const fz = hd - 22;
  // The sink leaves at least 60 mm of stone. A quarter millimetre of flat keeps the
  // top ring closed and the joint next to the bevel's own outline at plan scale.
  const run = 6;
  const flat = 0.25;
  const strip = run + flat;
  const joint = D >= strip + 1 ? hd - strip : hd; // keep a full mm of slab on a miniature
  const out: Part[] = [
    P("rubber", -hw, hw, -hd, hd - 70, 0, 100),
    P("paint", -hw, hw, -hd, hd - 40, 100, opts.carcassTop ?? top),
    P("stone", -hw, hw, -hd, joint, top, 900, opts.hole ? { holes: opts.hole } : {}),
  ];
  if (joint < hd) {
    // Keep the back at the joint. Only the front retreats, 6 mm in the final 6 mm of rise.
    out.push(
      P("stone", -hw, hw, joint, hd, top, 900, {
        loft: [
          { height: 1 - run / (900 - top), width: 1 },
          { width: 1, depth: flat / strip, dz: -run / 2 },
        ],
      }),
    );
  }
  if (opts.fronts === false) return out;
  // One door per 600 mm, at most 64, as the core caps a run's divisions.
  const n = clamp(Math.round(W / 600), 1, MAX_DOORS);
  for (const [a, b] of span(n, hw - 2, 4)) {
    out.push(P("paint", a, b, hd - 40, fz, 106, top - 8));
    const pw = Math.min((b - a) * 0.45, 160) / 2;
    const c = (a + b) / 2;
    out.push(P("metal", c - pw, c + pw, fz, hd - 8, top - 60, top - 46, { axis: "x", round: true }));
  }
  return out;
}
