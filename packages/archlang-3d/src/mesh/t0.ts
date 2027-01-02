/**
 * T0 parametric furniture (archlang-3d plan §4.4, §5.1–5.3; card A2b; visual-assets V1–V3,
 * V5–V7): pure generators that build a piece from a few parts, fitted EXACTLY to the plan's
 * footprint, or, where the symbol draws its own seats, to the top and the seats the core says it
 * draws there (`seated`, `t0-kit.ts`; card RM9.934). The twelve families laneway-house first used are here (its chairs, since RM9.6, are
 * `t0-living.ts`'s); the living, bedroom, dining and
 * office batch is `t0-living.ts` (V5), the kitchen, bath and utility batch `t0-utility.ts` (V6),
 * the site (planting, garden, vehicles, terrace, the small standing objects) `t0-outdoor.ts` and
 * the office and commercial pieces `t0-office.ts` (V7). Every catalogued family is built; a word
 * outside the catalogue stays a grey box.
 *
 * Every generator is mirror-symmetric across its own width, so a mirrored piece (`mirror`,
 * `place … mirror`) needs no mirrored mesh and nothing gains handedness (`test/t0.test.ts` holds
 * it) — except the few `handed` families whose shape cannot be (`T0_HANDED`: an L-sofa, a chaise,
 * a grand piano, a reception desk; a bicycle and a motorcycle where they lie along their width,
 * `handedAt`). The core draws those handed as well, and reflects the drawing of a mirrored
 * piece; the model follows it: a handed piece the plan reflects carries `Furniture.mirror` and is
 * built as the reflection (`t0Shells`), so the model never shows the other hand from the drawing.
 *
 * A wall-hung family hangs at a ledgered height instead of standing on the floor, by its underside
 * (`T0_MOUNT_MM`: a wall cabinet, a hood, a mirror, a urinal) or by its top (`T0_HUNG_FROM_TOP`: a
 * television, whose underside each piece's size sets and the ledger records per piece): the core
 * marks such a piece only by drawing it dashed and exports no height, so the mount is this
 * package's labelled default.
 *
 * A part is a prism over a SECTION: a box, an ellipse (`round`), a superellipse (`squareness`), a box with
 * rounded corners (`radius`, quarter arcs from the exact 16-gon table) or an explicit polygon
 * (`profile`), extruded up (the default) or sideways (`axis`: along the width, `x`, or the depth,
 * `z`), optionally with holes (vertical parts). Each part names its material slot (`mat`,
 * `materials.ts`); untagged is `body`.
 *
 * Local frame (plan §3.4, §4.4): origin at the footprint's centre on the floor finish; +x along
 * the piece's width, +z its FRONT (an unturned piece faces plan +y, down the page), heights up.
 * The plan's `rotate` turns it clockwise on the page; widths and depths are fitted (the footprint
 * is never stretched in height: heights are fixed defaults, in the ledger). Lengths in mm here,
 * micrometres once placed.
 */
import type { MaterialSlot } from "../materials.js";
import type { Assumption, CabinetSection, Furniture, Pt, Um } from "../scene3d/types.js";
import { C16, S16 } from "./c16.js";
import { bentCounter, bentPartCount } from "./bent-counter.js";
import { islandShells, STOOL_MM } from "./island.js";
import { degenerateHoles, prism, rect } from "./extrude.js";
import {
  bevel,
  canSeat,
  cabinet,
  clamp,
  clipPart,
  MAX_DOORS,
  P,
  type Part,
  pair,
  plainTable,
  type SectionShape,
  span,
  type T0Family,
  upholstered,
} from "./t0-kit.js";
import { T0_LIVING } from "./t0-living.js";
import { T0_OFFICE } from "./t0-office.js";
import { T0_OUTDOOR } from "./t0-outdoor.js";
import { sectionedCabinet, T0_UTILITY } from "./t0-utility.js";
import type { Shell } from "./types.js";
import { minOf } from "../many.js";

export type { Part, SectionShape } from "./t0-kit.js";

/** The batch families (V5–V7), each declared once with all its facts (`T0Family`). */
const BATCHES: Readonly<Record<string, T0Family>> = { ...T0_LIVING, ...T0_UTILITY, ...T0_OUTDOOR, ...T0_OFFICE };

/** One fact of every batch family that has it, as a table keyed by family. */
const batchTable = <T>(pick: (f: T0Family) => T | undefined): Record<string, T> =>
  Object.fromEntries(
    Object.entries(BATCHES).flatMap(([k, f]) => {
      const v = pick(f);
      return v === undefined ? [] : [[k, v] as const];
    }),
  );

/**
 * The families with a generator, each with the catalogue names it answers to (plan §5.2): every
 * word of the core's family row (`FIXTURE_FAMILIES`), so no alias of a built family falls back to
 * a grey box (`test/t0.test.ts` reads the core's table). `double_bed` is built by the bed's
 * generator, though its catalogue row is a family of its own.
 * One row is built as two families: the core draws a stove, a hob and a cooktop alike, but only a
 * `stove` has an oven under it (card RM9.886).
 */
export const T0_FAMILIES: Readonly<Record<string, readonly string[]>> = {
  bed: ["bed", "double_bed"],
  sofa: ["sofa", "couch"],
  table: ["table"],
  rug: ["rug", "carpet"],
  wardrobe: ["wardrobe", "robe", "closet"],
  fridge: ["fridge", "refrigerator"],
  counter: ["counter", "worktop"],
  kitchen_sink: ["kitchen_sink", "sink"],
  stove: ["stove"],
  cooktop: ["cooktop", "hob"],
  shower: ["shower"],
  wc: ["wc", "toilet"],
  basin: ["basin", "lavatory"],
  ...batchTable((f) => f.names),
};

const FAMILY_OF: ReadonlyMap<string, string> = new Map(
  Object.entries(T0_FAMILIES).flatMap(([f, names]) => names.map((n) => [n, f] as const)),
);

/** The asset a category is built with: `t0:<family>`, or `greybox` (plan §4.4 step 1). */
export const assetFor = (category: string): string => {
  const f = FAMILY_OF.get(category);
  return f ? `t0:${f}` : "greybox";
};

/** The tallest point of each family (mm): the height the ledger records. */
export const T0_HEIGHT_MM: Readonly<Record<string, number>> = {
  bed: 1000,
  sofa: 800,
  table: 750,
  rug: 12,
  wardrobe: 2100,
  fridge: 1800,
  counter: 900,
  kitchen_sink: 1160,
  stove: 910,
  cooktop: 910,
  shower: 2000,
  wc: 800,
  basin: 990,
  ...batchTable((f) => f.heightMm),
};

/**
 * The underside of each wall-hung family (mm above the floor finish; the ledger's
 * `furniture-mount-default`): a wall cabinet's 1400 mm (card V6), a hood 700 mm over a 900 mm hob,
 * a mirror over a basin, a urinal's rim height less its bowl. Nothing of the piece is drawn below
 * it and the piece is never carried down to the floor.
 */
export const T0_MOUNT_MM: Readonly<Record<string, number>> = batchTable((f) => f.mountMm);

/**
 * The families hung by their TOP at their `T0_HEIGHT_MM` (a television: its panel 16:9 from its
 * width, at most 760 mm tall), so each piece's underside depends on its size: the mesh builder
 * ledgers the piece's own (`furniture-mount-from-top`), never one figure for the family.
 */
export const T0_HUNG_FROM_TOP: ReadonlySet<string> = new Set(Object.keys(batchTable((f) => f.hungFromTop)));

/** Each family's further ledgered defaults (`T0Family.defaults`): a pool's water at grade. */
export const T0_DEFAULTS: Readonly<Record<string, NonNullable<T0Family["defaults"]>>> = batchTable((f) => f.defaults);

/** Whether a family hangs on the wall (by its underside or by its top) rather than standing. */
export const isHung = (family: string): boolean => family in T0_MOUNT_MM || T0_HUNG_FROM_TOP.has(family);

/**
 * Whether an asset is a family built on the seats the core draws (`T0Family.seated`) beside a core that has no
 * `symbolSeating` to say where they are: the scene then stands the piece as a grey box, ledgered.
 */
export const seatingUnread = (asset: string): boolean =>
  !canSeat && asset.startsWith("t0:") && BATCHES[asset.slice(3)]?.seated === true;

/** The handed families (`T0Family.handed`): built reflected when the plan reflects the piece. */
export const T0_HANDED: ReadonlySet<string> = new Set(Object.keys(batchTable((f) => f.handed)));

/**
 * Whether a piece of `family`, `W` × `D` mm in its own frame, is handed: always for an L-sofa or
 * a reception desk, only along its width for a bicycle or a motorcycle (the core reads both off
 * their long axis), never for a symmetric family.
 */
export function handedAt(family: string, W: number, D: number): boolean {
  const h = BATCHES[family]?.handed;
  return h === true || (typeof h === "function" && h(W, D));
}

/** Whether an asset (`t0:<family>`) is a handed family's, so a reflection of it matters. */
export const isHandedAsset = (asset: string): boolean => asset.startsWith("t0:") && T0_HANDED.has(asset.slice(3));

/**
 * The material slots each family's parts use (the ledger's `furniture-material-default`, ADR 0030
 * decision 5): a property of the family, never read from a label. `test/t0.test.ts` holds every
 * generator to its row.
 */
export const T0_MATERIALS: Readonly<Record<string, readonly Exclude<MaterialSlot, "body">[]>> = {
  bed: ["wood", "linen", "wool"],
  sofa: ["wood_dark", "fabric", "cushion"],
  table: ["wood"],
  rug: ["fabric", "wool"],
  wardrobe: ["wood", "wood_dark", "metal"],
  fridge: ["metal", "appliance", "rubber"],
  counter: ["stone", "metal", "paint", "rubber"],
  kitchen_sink: ["stone", "metal", "paint", "rubber"],
  stove: ["stone", "metal", "appliance", "screen", "paint", "rubber"],
  cooktop: ["stone", "metal", "screen", "paint", "rubber"],
  shower: ["ceramic", "metal", "glass"],
  wc: ["ceramic", "metal", "water"],
  basin: ["wood", "ceramic", "metal"],
  ...batchTable((f) => f.materials),
};

/** The cooking surface on a 900 mm worktop: a dark glass plate and four burner rings. */
function cookingSurface(W: number, D: number): Part[] {
  const [hw, hd] = [W / 2, D / 2];
  const r = Math.min(W, D) * 0.11;
  const rings = [-1, 1].flatMap((sx) =>
    [-1, 1].map((sz) => {
      const [x, z] = [sx * W * 0.22, sz * D * 0.2];
      return P("metal", x - r, x + r, z - r, z + r, 906, 910, {
        round: true,
        holes: [{ x0: x - r * 0.62, x1: x + r * 0.62, z0: z - r * 0.62, z1: z + r * 0.62, round: true }],
      });
    }),
  );
  return [P("screen", -hw + 30, hw - 30, -hd + 30, hd - 50, 900, 906, { radius: 12 }), ...rings];
}

/** Each generator: the piece's width W and depth D (mm, local frame) → its parts. */
const GENERATORS: Readonly<Record<string, T0Family["gen"]>> = {
  bed(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const hb = clamp(D * 0.035, 30, 70);
    const head = -hd + hb;
    const rail = clamp(W * 0.02, 15, 35);
    const legH = 90;
    const deck = 300;
    const mTop = 500;
    const fold = head + (hd - head) * 0.3;
    const throwZ = hd - (hd - head) * 0.24;
    const n = W >= 1200 ? 2 : 1;
    const pd = clamp(D * 0.17, 120, 380);
    const leg = clamp(Math.min(W, D) * 0.035, 30, 55);
    const legs = [head, hd - leg].flatMap((z) => pair(P("wood", -hw, -hw + leg, z, z + leg, 0, legH)));
    return [
      P("wood", -hw, hw, -hd, head, 0, 1000, { axis: "x", radius: hb * 0.45 }),
      ...legs,
      P("wood", -hw, hw, head, hd, legH, deck, { radius: 12 }),
      P("linen", -hw + rail, hw - rail, head + 8, hd - rail, deck, mTop, {
        radius: 45,
        loft: [
          { height: 0.84, width: 1 },
          { height: 0.96, width: 0.978, depth: 0.984 },
          { width: 0.92, depth: 0.94 },
        ],
      }),
      // The duvet, its turned-down sheet at the head and a wool throw across the foot.
      P("linen", -hw + 6, hw - 6, fold, hd - 6, deck + 70, mTop + 40, { axis: "x", squareness: 4 }),
      P("linen", -hw + 8, hw - 8, fold - 40, fold + 150, mTop + 10, mTop + 62, { axis: "x", round: true }),
      P("wool", -hw + 2, hw - 2, throwZ, hd - 2, deck + 90, mTop + 52, { axis: "x", squareness: 6 }),
      ...span(n, hw - rail - 50, 70).map(([a, b]) =>
        P("linen", a, b, head + 50, head + 50 + pd, mTop, mTop + 120, { axis: "x", squareness: 4 }),
      ),
    ];
  },
  // The plan symbol's arms (`drawSofa`): 8% of the width, held to [0.12, 0.22] of the depth.
  sofa: (W, D) => upholstered(W, D, Math.min(clamp(W * 0.08, D * 0.12, D * 0.22), W * 0.25)),
  table: plainTable,
  rug(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const b = clamp(Math.min(W, D) * 0.04, 30, 110);
    // A rug too narrow for its bound edge is the field alone, the whole footprint.
    if (hw - b < 10 || hd - b < 10) return [P("wool", -hw, hw, -hd, hd, 0, 10)];
    return [
      P("wool", -hw + 15, hw - 15, -hd + 15, hd - 15, 0, 10),
      P("fabric", -hw, hw, -hd, hd, 0, 12, {
        radius: 15,
        holes: [{ x0: -hw + b, x1: hw - b, z0: -hd + b, z1: hd - b }],
      }),
    ];
  },
  wardrobe(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    // A door pair per metre, at most 64 doors, as the core caps a run's divisions (red-team N7).
    const n = 2 * clamp(Math.round(W / 1000), 1, MAX_DOORS / 2);
    const doors = span(n, hw - 8, 4);
    const fz = hd - 12;
    return [
      P("wood_dark", -hw + 20, hw - 20, -hd, hd - 60, 0, 80),
      P("wood", -hw, hw, -hd, hd - 30, 80, 2064),
      // Recess the rail above the doors, then return the cornice to the full footprint.
      P("wood_dark", -hw + 8, hw - 8, -hd, hd - 22, 2064, 2076),
      P("wood", -hw, hw, -hd, hd, 2076, 2100, bevel(W, D, 24, 5)),
      ...doors.map(([a, b]) => P("wood", a, b, hd - 30, fz, 96, 2060)),
      ...doors.map(([a, b], k) => {
        const x = k % 2 === 0 ? b - 40 : a + 22;
        return P("metal", x, x + 18, fz, hd, 900, 1340, { radius: 6 });
      }),
    ];
  },
  fridge(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const fz = hd - 16;
    const bar = Math.min(W * 0.32, 220);
    return [
      P("appliance", -hw, hw, -hd, hd - 40, 30, 1800, { radius: 10 }),
      P("appliance", -hw + 3, hw - 3, hd - 40, fz, 40, 700, { radius: 8 }),
      P("appliance", -hw + 3, hw - 3, hd - 40, fz, 712, 1790, { radius: 8 }),
      P("rubber", -hw + 20, hw - 20, -hd, hd - 60, 0, 30),
      P("metal", -bar, bar, fz, hd, 630, 656, { axis: "x", round: true }),
      P("metal", -bar, bar, fz, hd, 756, 782, { axis: "x", round: true }),
    ];
  },
  counter: (W, D) => cabinet(W, D),
  kitchen_sink(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const ix = hw - clamp(W * 0.15, 40, 120);
    const iz0 = -hd + clamp(D * 0.25, 60, 160);
    // At least 60 mm of stone in front, so the liner (10 mm wider) stays inside the carcass collar.
    const iz1 = hd - clamp(D * 0.15, 60, 100);
    // A unit with no room for a bowl (its opening under 20 mm, or the liner outside the carcass) is
    // a plain counter: never an inverted cut.
    if (ix - 15 < 10 || iz1 - iz0 - 30 < 20 || ix + 10 >= hw || iz1 + 10 >= hd - 40 || iz0 - 10 <= -hd)
      return cabinet(W, D);
    const r = clamp(Math.min(ix, (iz1 - iz0) / 2) * 0.15, 5, 40);
    const hole = { x0: -ix, x1: ix, z0: iz0, z1: iz1, radius: r };
    // The bowl: a steel liner a little wider than the cut (hidden in the stone) whose own opening is
    // 15 mm inside it, a visible rim; its floor sits 180 mm down.
    const liner = { x0: -ix - 10, x1: ix + 10, z0: iz0 - 10, z1: iz1 + 10, radius: r + 10 };
    const lip = { x0: -ix + 15, x1: ix - 15, z0: iz0 + 15, z1: iz1 - 15, radius: Math.max(1, r - 15) };
    // Under the sink the carcass stops at the bowl's floor and a collar carries the worktop around it.
    const parts = cabinet(W, D, { hole: [hole], carcassTop: 700 });
    const zc = (-hd + iz0) / 2;
    return [
      ...parts,
      P("paint", -hw, hw, -hd, hd - 40, 700, 870, { holes: [liner] }),
      P("metal", liner.x0, liner.x1, liner.z0, liner.z1, 700, 896, { radius: liner.radius, holes: [lip] }),
      P("metal", lip.x0 - 5, lip.x1 + 5, lip.z0 - 5, lip.z1 + 5, 690, 715, { radius: lip.radius + 5 }),
      P("metal", -18, 18, zc - 18, zc + 18, 900, 1160, { round: true }),
      P("metal", -12, 12, zc, zc + Math.min(200, (iz1 - iz0) * 0.55), 1126, 1150, { axis: "z", round: true }),
    ];
  },
  stove(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const bar = Math.min(W * 0.32, 220);
    return [
      ...cabinet(W, D, { fronts: false }),
      // The built-under oven: an appliance door (the core's `stove` is `appliance`, V-D2) with its
      // dark window.
      P("appliance", -hw + 30, hw - 30, hd - 40, hd - 22, 160, 760, { radius: 10 }),
      P("screen", -hw + W * 0.15, hw - W * 0.15, hd - 22, hd - 18, 300, 640, { axis: "z", radius: 10 }),
      P("metal", -bar, bar, hd - 22, hd - 4, 790, 808, { axis: "x", round: true }),
      ...cookingSurface(W, D),
    ];
  },
  // Set in the worktop of an ordinary base unit: the oven, if any, is elsewhere.
  cooktop: (W, D) => [...cabinet(W, D), ...cookingSurface(W, D)],
  shower(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const rim = clamp(Math.min(W, D) * 0.06, 10, 50);
    const zh = -hd + 20;
    // The glass ends 10 mm in from each side. Keep its whole foot on the straight run.
    const radius = 10;
    return [
      P("ceramic", -hw, hw, -hd, hd, 0, 30, { radius }),
      // The tray's rim; a tray too small to leave a basin inside it is one solid slab.
      P("ceramic", -hw, hw, -hd, hd, 30, 60, {
        radius,
        holes: hw - rim >= 10 && hd - rim >= 10 ? [{ x0: -hw + rim, x1: hw - rim, z0: -hd + rim, z1: hd - rim }] : [],
      }),
      P("metal", -40, 40, -40, 40, 30, 34, { round: true }),
      P("glass", -hw + 10, hw - 10, hd - 10, hd, 60, 1980),
      P("metal", -hw, hw, hd - 20, hd, 1980, 2000, { axis: "x", radius: 6 }),
      P("metal", -12, 12, zh, zh + 24, 900, 1960, { round: true }),
      P("metal", -100, 100, zh + 24, zh + 224, 1940, 1960, { round: true }),
    ];
  },
  wc(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const tank = clamp(D * 0.24, 100, 200);
    const zb = -hd + tank * 0.75;
    const hole = { x0: -hw * 0.62, x1: hw * 0.62, z0: zb + (hd - zb) * 0.14, z1: hd - (hd - zb) * 0.12, round: true };
    return [
      P("ceramic", -hw + 12, hw - 12, -hd, -hd + tank - 10, 380, 770, { squareness: 6 }),
      P("ceramic", -hw, hw, -hd, -hd + tank, 770, 790, { squareness: 6 }),
      P("metal", -22, 22, -hd + tank / 2 - 22, -hd + tank / 2 + 22, 790, 800, { round: true }),
      // A short straight foot, a waist and a shoulder flaring into the underside of the rim.
      P("ceramic", -hw * 0.55, hw * 0.55, zb, hd - (hd - zb) * 0.25, 0, 300, {
        round: true,
        loft: [
          [0.04, 0.8],
          { height: 0.24, width: 0.735, depth: 0.76 },
          { height: 0.48, width: 0.745, depth: 0.775 },
          { height: 0.74, width: 0.82, depth: 0.855 },
          { height: 0.9, width: 0.91, depth: 0.94 },
          { width: 1 },
        ],
      }),
      P("ceramic", -hw, hw, zb, hd, 300, 385, { round: true, holes: [hole] }),
      P("ceramic", -hw, hw, zb, hd, 385, 405, { round: true, holes: [hole] }),
      P("water", hole.x0 - 8, hole.x1 + 8, hole.z0 - 8, hole.z1 + 8, 300, 335, { round: true }),
    ];
  },
  ...batchTable((f) => f.gen),
  basin(W, D) {
    const [hw, hd] = [W / 2, D / 2];
    const z0 = -hd + D * 0.3;
    const hole = { x0: -hw * 0.62, x1: hw * 0.62, z0, z1: hd - D * 0.12, squareness: 4 } as const;
    const zc = (-hd + z0) / 2;
    return [
      P("wood", -hw + 15, hw - 15, -hd, hd - 25, 0, 780),
      ...span(2, hw - 18, 4).map(([a, b]) => P("wood", a, b, hd - 25, hd - 8, 40, 760)),
      P("ceramic", -hw, hw, -hd, hd, 780, 840, { radius: clamp(Math.min(W, D) * 0.05, 5, 30), holes: [hole] }),
      P("ceramic", hole.x0 - 10, hole.x1 + 10, hole.z0 - 10, hole.z1 + 10, 740, 790, { squareness: hole.squareness }),
      P("metal", -16, 16, zc - 16, zc + 16, 840, 990, { round: true }),
      P("metal", -10, 10, zc, zc + Math.min(140, (hole.z1 - hole.z0) * 0.45), 964, 984, { axis: "z", round: true }),
    ];
  },
};

/**
 * Millimetres → whole micrometres, rounded symmetrically about 0 (so a mirrored part rounds to its
 * mirror), and never −0 (whose float32 bytes in the GLB differ from 0's).
 */
const um = (v: number): number => (v < 0 ? -Math.round(-v * 1000) : Math.round(v * 1000)) || 0;

/**
 * One quadrant, excluding the next axis, in 32nds of the half-extent (64ths of the box).
 * Offline samples of (cos(t)^(2/n), sin(t)^(2/n)) at 22.5° steps, rounded once. Quarter turns
 * supply the other three quadrants, so even at rounding ties each point has its exact mirror.
 */
function superellipse(side: number, diagonal: number): [number, number][] {
  const quadrant = [
    [32, 0],
    [31, side],
    [diagonal, diagonal],
    [side, 31],
  ] as const;
  return [
    ...quadrant.map(([u, v]): [number, number] => [u, v]),
    ...quadrant.map(([u, v]): [number, number] => [-v, u]),
    ...quadrant.map(([u, v]): [number, number] => [-u, -v]),
    ...quadrant.map(([u, v]): [number, number] => [v, -u]),
  ].map(([u, v]) => [(32 + u) / 64, (32 + v) / 64]);
}
const SUPERELLIPSES = { 4: superellipse(20, 27), 6: superellipse(23, 29) };

/**
 * A section's ring in whole micrometres: the box `u0..u1` × `v0..v1` (mm) as a box, the ellipse
 * or superellipse inscribed in it, a box with rounded corners (four quarter arcs, five points each, from the
 * 16-gon table) or an explicit polygon in fractions of the box (`profile` wins over `round` and
 * `radius`). No repeated points. An empty or inverted box (`u0 ≥ u1` or `v0 ≥ v1`) has no ring:
 * `[]`, which the extruder treats as degenerate (a hole it leaves out, an outer it refuses).
 */
export function sectionRing(u0: number, u1: number, v0: number, v1: number, shape: SectionShape = {}): Pt[] {
  if (!(u0 < u1 && v0 < v1)) return [];
  return roundedRing(sectionPoints(u0, u1, v0, v1, shape));
}

/** Keep the section in mm until after a loft's scaling. */
function sectionPoints(u0: number, u1: number, v0: number, v1: number, shape: SectionShape): [number, number][] {
  const [cu, cv, ru, rv] = [(u0 + u1) / 2, (v0 + v1) / 2, (u1 - u0) / 2, (v1 - v0) / 2];
  let pts: Array<[number, number]>;
  const profile = shape.profile ?? (shape.squareness && SUPERELLIPSES[shape.squareness]);
  if (profile) {
    // A generator's own constant, never user input: a point off the box is a programming error.
    if (profile.some(([fu, fv]) => !(fu >= 0 && fu <= 1 && fv >= 0 && fv <= 1)))
      throw new RangeError("a T0 profile point lies outside [0, 1]²");
    // About the box's centre, not from its low corner (red-team S2, PR #463): a point and its
    // mirror partner (`1 − fu` in the mirrored box) are then exact negatives before rounding, so a
    // half-micrometre tie rounds them apart never; the box's own sides are its exact ends.
    const at = (f: number, a: number, b: number, c: number): number =>
      f === 0 ? a : f === 1 ? b : c + (f - 0.5) * (b - a);
    pts = profile.map(([fu, fv]) => [at(fu, u0, u1, cu), at(fv, v0, v1, cv)]);
  } else if (shape.round) {
    pts = C16.map((c, k) => [cu + ru * c, cv + rv * (S16[k] as number)]);
  } else if (shape.radius && shape.radius > 0) {
    const r = Math.max(0, Math.min(shape.radius, ru, rv));
    // Quarter q spans k = 4q … 4q + 4 about its corner's centre, counter-clockwise from +u.
    const centres: Array<[number, number]> = [
      [u1 - r, v1 - r],
      [u0 + r, v1 - r],
      [u0 + r, v0 + r],
      [u1 - r, v0 + r],
    ];
    pts = centres.flatMap(([a, b], q) =>
      [0, 1, 2, 3, 4].map((i): [number, number] => {
        const k = (4 * q + i) % 16;
        return [a + r * (C16[k] as number), b + r * (S16[k] as number)];
      }),
    );
  } else {
    pts = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
  }
  return pts;
}

function roundedRing(pts: [number, number][]): Pt[] {
  const ring: Pt[] = [];
  for (const [u, v] of pts) {
    const p: Pt = [um(u), um(v)];
    const q = ring[ring.length - 1];
    if (!q || q[0] !== p[0] || q[1] !== p[1]) ring.push(p);
  }
  while (ring.length > 1 && ring[0]?.[0] === ring.at(-1)?.[0] && ring[0]?.[1] === ring.at(-1)?.[1]) ring.pop();
  return ring;
}

/**
 * One part's closed, outward-wound shell in local micrometres (x width, y up from the floor
 * finish, z front), carrying its slot unless `body`; `null` if its box is empty or inverted, or
 * its section is degenerate.
 *
 * Holes never open a shell: a degenerate hole is left out, and holes that touch the outline or
 * each other are all left out (the part is built whole); either way their count is added to
 * `dropped.holes`, so the mesh builder ledgers them (`hole-degenerate`), never silently.
 *
 * The extruder builds every prism upright (plan ring, heights up). A sideways part is that prism
 * with its axes relabelled: `x` maps (u, h, v) → (h, v, u), a cyclic permutation, so the winding
 * stays outward; `z` maps (u, h, v) → (u, v, h), a swap, so each triangle is turned back over.
 */
export function partShell(p: Part, dropped?: { holes: number }): Shell | null {
  if (p.axis && p.holes?.length) throw new Error("a sideways T0 part takes no holes");
  if (p.loft && (p.axis || p.holes?.length || p.profile)) throw new Error("a lofted T0 part is vertical and plain");
  if (!(um(p.x0) < um(p.x1) && um(p.y0) < um(p.y1) && um(p.z0) < um(p.z1))) return null;
  let s: Shell | null;
  if (p.loft) {
    s = loftShell(p, p.loft);
  } else if (!p.axis) {
    const outer = sectionRing(p.x0, p.x1, p.z0, p.z1, p);
    const holes = (p.holes ?? []).map((h) => sectionRing(h.x0, h.x1, h.z0, h.z1, h));
    const poly = { outer, ...(holes.length ? { holes } : {}) };
    s = prism(poly, um(p.y0), um(p.y1));
    if (s) {
      if (dropped) dropped.holes += degenerateHoles(poly);
    } else if (holes.length) {
      s = prism({ outer }, um(p.y0), um(p.y1));
      if (s && dropped) dropped.holes += holes.length;
    }
  } else {
    const x = p.axis === "x";
    const ring = x ? sectionRing(p.z0, p.z1, p.y0, p.y1, p) : sectionRing(p.x0, p.x1, p.y0, p.y1, p);
    const up = x ? prism({ outer: ring }, um(p.x0), um(p.x1)) : prism({ outer: ring }, um(p.z0), um(p.z1));
    if (up) {
      const positions: number[] = [];
      for (let i = 0; i < up.positions.length; i += 3) {
        const [u, h, v] = [up.positions[i] as number, up.positions[i + 1] as number, up.positions[i + 2] as number];
        if (x) positions.push(h, v, u);
        else positions.push(u, v, h);
      }
      const indices = [...up.indices];
      if (!x) {
        for (let t = 0; t < indices.length; t += 3) {
          const b = indices[t + 1] as number;
          indices[t + 1] = indices[t + 2] as number;
          indices[t + 2] = b;
        }
      }
      s = { positions, indices };
    } else s = null;
  }
  if (s && p.mat && p.mat !== "body") s.slot = p.mat;
  return s;
}

/**
 * One closed shell, bottom to top. Keep the arithmetic order of the original box and ellipse
 * rings. For rounded corners, scale the entire section (including the clamped radius) on each
 * axis. A stadium then stays a stadium and adjacent rings keep corresponding vertices.
 */
function loftShell(p: Part, table: NonNullable<Part["loft"]>): Shell | null {
  const first = table[0];
  if (!first) return null;
  const [cx, cz, rx, rz] = [(p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2, (p.x1 - p.x0) / 2, (p.z1 - p.z0) / 2];
  const corners = p.radius && !p.round && !p.squareness ? sectionPoints(p.x0, p.x1, p.z0, p.z1, p) : undefined;
  const bottom = "width" in first ? 1 : first[1];
  const levels = [
    { height: 0, width: bottom },
    ...table.map((r) => ("width" in r ? r : { height: r[0], width: r[1] })),
  ];
  const positions: number[] = [];
  let n = 0;
  let previous = -Infinity;
  let pointed = false;
  for (const [k, level] of levels.entries()) {
    const { width: sx, depth: sz = sx, dx = 0, dz = 0, height = 1 } = level;
    pointed = k === table.length && sx === 0 && sz === 0;
    if (!((pointed || (sx > 0 && sz > 0)) && Math.abs(dx) + rx * sx <= rx && Math.abs(dz) + rz * sz <= rz))
      throw new RangeError("a T0 loft ring lies outside its part");
    const y = k === table.length ? um(p.y1) : um(p.y0 + (p.y1 - p.y0) * height);
    if (!(y > previous)) return null;
    previous = y;
    const x = cx + dx;
    const z = cz + dz;
    // The crown of a doubly curved seat is one point, never a ring of coincident vertices.
    if (pointed) {
      positions.push(um(x), y, um(z));
      break;
    }
    const ring = corners
      ? roundedRing(corners.map(([u, v]) => [x + (u - cx) * sx, z + (v - cz) * sz]))
      : sectionRing(x - rx * sx, x + rx * sx, z - rz * sz, z + rz * sz, p);
    if (k === 0) n = ring.length;
    if (n < 3 || ring.length !== n) return null;
    for (const [u, v] of ring) positions.push(u, y, v);
  }
  // All allowed rings run counter-clockwise in (x,z), so the bottom fan faces down.
  // Wind the walls from that order too: a shifted ring can lie entirely to one side of
  // the original axis, where a normal tested against the axis would flip a face inward.
  const indices: number[] = [];
  const top = table.length * n;
  for (let i = 1; i < n - 1; i++) {
    indices.push(0, i, i + 1);
    if (!pointed) indices.push(top, top + i + 1, top + i);
  }
  for (let k = 0; k < top; k += n) {
    for (let i = 0; i < n; i++) {
      const a = k + i;
      const b = k + ((i + 1) % n);
      if (pointed && k + n === top) indices.push(a, top, b);
      else indices.push(a, b + n, b, a, a + n, b + n);
    }
  }
  return { positions, indices };
}

/**
 * A family's parts for a piece `W` × `D` mm (local frame), or `null` for a family without a
 * generator (or a seated one beside a core that does not say where its seats are, `seatingUnread`). Every part is clipped to the footprint and to the family's ledgered height, so no ink
 * leaves either on a small or thin piece, and a part the clip leaves thinner than `MIN_PART_MM`
 * is left out (`clipPart`). The clip is symmetric about x = 0, so a mirror-symmetric generator stays so.
 */
export function t0LocalParts(family: string, W: number, D: number): Part[] | null {
  const parts = GENERATORS[family]?.(W, D);
  if (!parts) return null;
  const [hw, hd, H] = [W / 2, D / 2, T0_HEIGHT_MM[family] ?? 0];
  const mount = T0_MOUNT_MM[family];
  const out: Part[] = [];
  for (const p of parts) {
    const q = clipPart(p, hw, hd, mount ?? 0, H);
    if (q) out.push(q);
  }
  // A piece always stands on the floor: when the parts that reach it were left out (a plinth with
  // no room), the lowest parts kept are carried down to it. A wall-hung piece hangs instead.
  const lowest = minOf(out.map((p) => p.y0));
  if (!isHung(family) && lowest > 0) for (const p of out) if (p.y0 === lowest) p.y0 = 0;
  return out;
}

/** Where each corner of a triangle comes from once it is turned over. */
const TURN_OVER = [0, 2, 1] as const;

/** What `f`'s family builds it of, in its own frame: `null` when its asset is not T0 or `cs` is no quarter turn. */
function partsOf(f: Furniture, cs: [number, number] | null): Part[] | null {
  if (!cs || !f.asset.startsWith("t0:")) return null;
  const [w, d] = cs[1] !== 0 ? [f.size.d, f.size.w] : [f.size.w, f.size.d];
  return t0LocalParts(f.asset.slice(3), w / 1000, d / 1000);
}

/** `f`'s sections as local parts, its front along the side the turn `cs` puts it on. */
function sectionsOf(
  f: Pick<Furniture, "size">,
  cs: [number, number] | null,
  height: Um,
  sections: readonly CabinetSection[],
): ReturnType<typeof sectionedCabinet> {
  const [w, d] = cs !== null && cs[1] !== 0 ? [f.size.d, f.size.w] : [f.size.w, f.size.d];
  return sectionedCabinet(w / 1000, d / 1000, height, sections);
}

/**
 * How many shells `t0Shells` gives `f`, `null` ones included, with none of them built; `null` where it gives none and
 * the grey box stands. An island is its worktop, its cabinets and its stools.
 */
export function t0PartCount(f: Furniture): number | null {
  if (f.sections) {
    const cs = quarter(-f.yawDeg);
    return cs && sectionsOf(f, cs, f.sections.height, f.sections.items).parts.length;
  }
  if (f.back) return bentPartCount(f.back, T0_HEIGHT_MM.counter!);
  if (f.seating) return 2 + f.seating.stools.length * t0LocalParts("stool", STOOL_MM, STOOL_MM)!.length;
  return partsOf(f, quarter(-f.yawDeg))?.length ?? null;
}

/**
 * How high `f` reaches over the floor finish as its generator builds it, its underside and its top (µm); `null` where no
 * generator does. None of its shells is built. A tall cabinet's `sections` (card RM9.958) reach the height written. A
 * piece's box and the trim beside it both go by this.
 */
export function t0Reach(f: Furniture): [low: Um, high: Um] | null {
  if (f.sections) return quarter(-f.yawDeg) && [0, f.sections.height];
  const family = f.seating ? "island" : f.asset.startsWith("t0:") ? f.asset.slice(3) : "";
  const top = T0_HEIGHT_MM[family];
  const cs = quarter(-f.yawDeg);
  if (top === undefined || (!cs && !f.seating)) return null;
  // Hung by its top: its underside is its own size's (a television's 16:9 panel).
  const parts = T0_HUNG_FROM_TOP.has(family) ? (partsOf(f, cs) ?? []) : [];
  return [parts.length ? um(minOf(parts.map((p) => p.y0))) : um(T0_MOUNT_MM[family] ?? 0), um(top)];
}

/** `f` as one plain box, or a block of its own outline, over its footprint from its own underside to its own top, in place of its parts. */
function t0Box(f: Furniture, floor: number): FittedPiece | null {
  const reach = t0Reach(f);
  if (!reach) return null;
  const [x, y] = f.centre;
  const { w, d } = f.size;
  const plan = f.outline ? { outer: f.outline } : rect(x - w / 2, y - d / 2, x + w / 2, y + d / 2);
  const box = prism(plan, floor + reach[0], floor + reach[1]);
  return { shells: [box], holesDropped: 0, boxed: true };
}

/** A quarter turn's (cos, sin), exact; `null` for any other angle. */
export function quarter(rotateDeg: number): [number, number] | null {
  const r = ((rotateDeg % 360) + 360) % 360;
  return r === 0 ? [1, 0] : r === 90 ? [0, 1] : r === 180 ? [-1, 0] : r === 270 ? [0, -1] : null;
}

/**
 * `f`'s T0 shells, placed in plan micrometres with the floor finish at `floor` (µm), and how many
 * holes they were built without (`partShell`; the mesh builder ledgers them): `null` when its
 * asset is not T0 or its turn is not a quarter turn (the grey box stands instead); a `null` shell
 * is a part whose section was degenerate (the mesh builder ledgers it too). The plan's `rotate`
 * (clockwise on the page, y down) maps local (x, z) to plan (x cos r − z sin r, x sin r + z cos r)
 * about the footprint's centre, a proper rotation, so every shell stays outward-wound; at a quarter
 * turn the piece's own width runs along plan y (`Furniture.size` is the turned box).
 *
 * A reflected piece (`f.mirror`, set on a handed family only) is built as its reflection across
 * its own width BEFORE the turn, exactly as the core draws it (`glyph-chirality.ts`: reflect the
 * symbol about its own vertical centre line, then apply the quarter turn): local x → −x on every
 * vertex, each triangle turned back over so the shell stays outward-wound. Exact in integers.
 */
export function t0Shells(
  f: Furniture,
  floor: number,
): { shells: Array<Shell | null>; holesDropped: number; assumptions?: Assumption[] } | null {
  if (f.sections) return sectionedCabinetShells(f, floor, f.sections.height, f.sections.items);
  if (f.seating) {
    const stool = t0LocalParts("stool", STOOL_MM, STOOL_MM)!.map((p) => partShell(p));
    return { shells: islandShells(f.seating, floor, T0_HEIGHT_MM.island!, stool), holesDropped: 0 };
  }
  if (f.back) {
    const { shells, rows } = bentCounter(f.back, floor, T0_HEIGHT_MM.counter!);
    const doors = rows.flatMap(({ parts, centre, turn }) => placed(parts, { centre }, turn, floor).shells);
    return { shells: [...shells, ...doors], holesDropped: 0 };
  }
  const cs = quarter(-f.yawDeg);
  const parts = partsOf(f, cs);
  return parts && cs ? placed(parts, f, cs, floor) : null;
}

/** Local parts turned by the quarter turn `cs` about `f`'s centre and stood at `floor` (`t0Shells`). */
function placed(
  parts: readonly Part[],
  f: Pick<Furniture, "centre" | "mirror">,
  [c, s]: [number, number],
  floor: number,
): { shells: Array<Shell | null>; holesDropped: number } {
  const [cx, cy] = f.centre;
  const flip = f.mirror === true;
  const dropped = { holes: 0 };
  const shells = parts.map((p) => {
    const local = partShell(p, dropped);
    if (!local) return null;
    const positions: number[] = [];
    for (let i = 0; i < local.positions.length; i += 3) {
      const [x, y, z] = [
        flip ? -(local.positions[i] as number) || 0 : (local.positions[i] as number),
        local.positions[i + 1] as number,
        local.positions[i + 2] as number,
      ];
      positions.push(cx + x * c - z * s, floor + y, cy + x * s + z * c);
    }
    // Turned over: each triangle (a, b, c) becomes (a, c, b).
    const indices = flip
      ? local.indices.map((_, k, a) => a[k - (k % 3) + (TURN_OVER[k % 3] as number)] as number)
      : local.indices;
    return { positions, indices, ...(local.slot ? { slot: local.slot } : {}) };
  });
  return { shells, holesDropped: dropped.holes };
}

/**
 * A tall cabinet `f` built as `sections`, listed from the floor up, in one case `height` µm high (card
 * RM9.958; `sectionedCabinet`). The whole piece turns as `t0Shells` turns it, so every front and handle faces
 * the cabinet's front. `assumptions` are its ledger rows. `null` at a turn that is not a quarter turn; a list
 * that does not make up `height` throws a `RangeError`, which no `.arch` text reaches: the core refuses such a
 * list with a diagnostic. The cabinet is its own mirror image, so a reflecting `place` needs nothing here.
 */
export function sectionedCabinetShells(
  f: Pick<Furniture, "id" | "centre" | "size" | "yawDeg" | "mirror">,
  floor: number,
  height: Um,
  sections: readonly CabinetSection[],
): { shells: Array<Shell | null>; holesDropped: number; assumptions: Assumption[] } | null {
  const cs = quarter(-f.yawDeg);
  const { parts, defaults } = sectionsOf(f, cs, height, sections);
  if (!cs) return null;
  return {
    ...placed(parts, f, cs, floor),
    assumptions: defaults.map((row) => ({ kind: "furniture", id: f.id, ...row, provenance: "default" })),
  };
}

const worktops = new Set(["t0:counter", "t0:kitchen_sink", "t0:stove", "t0:cooktop", "t0:dishwasher"]);

/** A directed edge distinguishes a neighbour across the joint from one on the same side. */
const edge = (a: Pt, b: Pt) => `${a[0]},${a[1]}:${b[0]},${b[1]}`;

/** A piece as `t0Shells` builds it, or as one plain box in place of that (`boxed`). */
export interface FittedPiece {
  shells: Array<Shell | null>;
  holesDropped: number;
  boxed?: true;
  /** What its generator assumed, for the ledger: a tall cabinet's `sections` have rows of their own. */
  assumptions?: Assumption[];
}

/**
 * Finish the stone at an inside corner before the level emits any furniture (RM9.320). `boxed` gives each piece that
 * has a generator as its plain box (card RM9.1049).
 */
export function fittedFurniture(
  furniture: readonly Furniture[],
  floor: number,
  boxed = false,
): Array<FittedPiece | null> {
  if (boxed) return furniture.map((f) => t0Box(f, floor));
  const ends = new Map<string, "left" | "right" | null>();
  // Two overlapping cabinets claiming an end do not define a unique return.
  const add = (key: string, end: "left" | "right") => ends.set(key, ends.has(key) ? null : end);
  const fronts: Array<{ strip: Shell; left: Pt; right: Pt; levels: [number, number, number] }> = [];
  const placed = furniture.map((f) => {
    const parts = t0Shells(f, floor);
    if (!parts || f.back || !worktops.has(f.asset)) return parts;
    const [slab, strip] = parts.shells.filter((s) => s?.slot === "stone");
    if (!slab || !strip) return parts; // no bevel on a miniature
    // cabinet's rectangular bottom rings start at back left, then back right,
    // front right and front left. Read the placed corners, already rounded to µm.
    const left = corner(strip, 3);
    const right = corner(strip, 2);
    // A miniature without a plinth may extend the stone down to the floor.
    // Its slope is then much steeper. Only index true 45° bevels on either
    // side of the joint. Ring 2 is the top of the three four-corner rings.
    const levels = [...new Set(strip.positions.filter((_, i) => i % 3 === 1))] as [number, number, number];
    const [x, z] = corner(strip, 2 + 2 * 4);
    if (Math.abs(right[0] - x) + Math.abs(right[1] - z) !== levels[2] - levels[1]) return parts;
    add(edge(left, corner(slab, 0)), "left");
    add(edge(corner(slab, 1), right), "right");
    fronts.push({ strip, left, right, levels });
    return parts;
  });
  // Both endpoints must coincide. A gap, a partial return or a straight run keeps
  // its own bevel. All matches are on this storey, independent of source order.
  for (const { strip, left, right, levels } of fronts) {
    const end = ends.get(edge(left, right));
    if (end) mitre(strip, end, levels);
  }
  return placed;
}

function corner(s: Shell, i: number): Pt {
  return [s.positions[3 * i] as number, s.positions[3 * i + 2] as number];
}

/**
 * Replace just the covered strip. Measure u in from its front and v from the
 * return's front. The two 45° cuts meet on u = v in the corner square. Beyond
 * that square the top is flush, all the way to the other cabinet's back.
 */
function mitre(strip: Shell, end: "left" | "right", [bottom, shoulder, top]: [number, number, number]) {
  const left = end === "left";
  const [x, z] = corner(strip, left ? 3 : 2);
  const [bx, bz] = corner(strip, left ? 0 : 1);
  const [ex, ez] = corner(strip, left ? 2 : 3);
  const ux = Math.sign(bx - x),
    uz = Math.sign(bz - z);
  const vx = Math.sign(ex - x),
    vz = Math.sign(ez - z);
  const depth = Math.abs(bx - x) + Math.abs(bz - z);
  const width = Math.abs(ex - x) + Math.abs(ez - z);
  const cut = top - shoulder;
  // Six perimeter points and a fan centre where the two bevels meet the flat.
  const plan: Pt[] = [
    [0, 0],
    [cut, 0],
    [depth, 0],
    [depth, width],
    [0, width],
    [0, cut],
    [cut, cut],
  ];
  const positions: number[] = [];
  for (const upper of [false, true]) {
    for (const [u, v] of plan) {
      const y = upper ? (u || v ? top : shoulder) : bottom;
      positions.push(x + u * ux + v * vx, y, z + u * uz + v * vz);
    }
  }
  const indices: number[] = [];
  const n = plan.length;
  const centre = n - 1;
  for (let i = 0; i < centre; i++) {
    const j = (i + 1) % centre;
    const [a, b] = left ? [i, j] : [j, i];
    indices.push(centre, a, b, centre + n, b + n, a + n); // underside and top
    indices.push(a, a + n, b, b, a + n, b + n); // vertical side
  }
  strip.positions = positions;
  strip.indices = indices;
}
