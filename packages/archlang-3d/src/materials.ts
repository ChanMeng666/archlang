/**
 * Material slots (visual-assets card V1): the ONE palette both the GLB writer (`glb/write.ts`) and
 * the replay viewer (`replay/mount.ts`) read, so a piece's oak or ceramic is the same colour in
 * both. A T0 part names its slot (`Part.mat`, `mesh/t0.ts`); its shell carries it (`Shell.slot`);
 * a node with slotted shells is still ONE node under its key (`furniture:<id>`), drawn as one
 * primitive (GLB, material `fixture:<slot>`) or one mesh (viewer) per slot.
 *
 * `body` is the untagged part: it carries no slot and keeps its kind's own colour, so a piece that
 * names no slot is drawn exactly as before. Browser-safe and pure: no clock, no random source.
 */
import type { RFence, ROutdoor, RRoom } from "@chanmeng666/archlang";
import type { Shell } from "./mesh/types.js";

/** The closed set of slots, in the order a node's primitives (GLB) and meshes (viewer) are written. */
export const MATERIAL_SLOTS = [
  "body",
  "wood",
  "wood_dark",
  "fabric",
  "cushion",
  "linen",
  "wool",
  "ceramic",
  "stone",
  "metal",
  "glass",
  "appliance",
  "screen",
  "paint",
  "rubber",
  "foliage",
  "bark",
  "soil",
  "water",
] as const;

export type MaterialSlot = (typeof MATERIAL_SLOTS)[number];

export interface SlotMaterial {
  /** Base colour, sRGB `#rrggbb`: the viewer's colour, and the GLB's after `linearRgb`. */
  srgb: string;
  /** 1 = opaque; below 1 the GLB writes `alphaMode: BLEND` and the viewer draws it translucent. */
  alpha: number;
  /** glTF metallic-roughness factors (the viewer's Lambert shading reads neither). */
  metallic: number;
  roughness: number;
}

const m = (srgb: string, roughness: number, metallic = 0, alpha = 1): SlotMaterial => ({
  srgb,
  alpha,
  metallic,
  roughness,
});

/**
 * Light oak and walnut sit beside muted eucalyptus upholstery. Warm linen, cool porcelain
 * and darker brushed steel separate the bed, basin and fittings under the same daylight.
 */
export const PALETTE: Readonly<Record<Exclude<MaterialSlot, "body">, SlotMaterial>> = {
  wood: m("#c6a785", 0.75),
  wood_dark: m("#7b5b44", 0.7),
  fabric: m("#617d7b", 0.95),
  cushion: m("#809794", 0.95),
  linen: m("#faf4e7", 0.9),
  wool: m("#a7ac98", 1),
  ceramic: m("#f2f7f8", 0.25),
  stone: m("#d8d4cc", 0.45),
  metal: m("#818f99", 0.35, 1),
  glass: m("#c9dee6", 0.05, 0, 0.35),
  appliance: m("#dcdcd8", 0.35),
  screen: m("#2e3033", 0.2),
  paint: m("#a9b1a2", 0.6),
  rubber: m("#3b3b3b", 0.9),
  foliage: m("#8c9b78", 0.9),
  bark: m("#6f5b49", 0.9),
  soil: m("#5f4b3b", 1),
  water: m("#a3c6d0", 0.1, 0, 0.7),
};

/** The slot a stair is built in (card X3): oak treads. The core gives a stair no material, so
 *  this is a drafting default, ledgered (`stair-material-default`). */
export const STAIR_MATERIAL = "wood" satisfies Exclude<MaterialSlot, "body">;

/** The slot a stair's handrails, balusters and newels are built in (card RM8.6): walnut, so the
 *  balustrade reads against the oak treads. A drafting default, ledgered (`stair-rail-material-default`). */
export const STAIR_RAIL_MATERIAL = "wood_dark" satisfies Exclude<MaterialSlot, "body">;

/** A door's oak: its leaf, and the lining and casing of every doorway (card RM8.6). */
const DOOR_OAK = m("#c2a27e", 0.7);
/** A window frame's dark bronze: its frame, and the reveal lining that continues it (card RM8.6). */
const FRAME_BRONZE = m("#55534f", 0.5);
/** Warm-grey concrete: the floor slabs, and the plinth assumed under a hanging stair (card RM9.502). */
const CONCRETE = m("#bdb6ab", 0.9);
/** Pale glass: a window's pane and a glazed door's panels (card SR0b). */
const GLASS = m("#bcd6e0", 0.05, 0, 0.4);

/**
 * The building's own materials (visual-assets V9), by Mesh3D kind, and `<kind>:<part>` where a
 * part differs (a window's or a glazed door's frame and glass, a demolished wall's ghost): the light replay's colours
 * and, through `linearRgb`, the GLB's. Soft daylight on a refined model: warm-white walls on a
 * warm-grey concrete slab, oak doors, slim dark-bronze window frames, pale glass. A floor takes its
 * finish's colour (`FINISH_PALETTE`), never a kind colour.
 */
export const KIND_PALETTE = {
  slab: CONCRETE,
  column: m("#e6e1d8", 0.85),
  wall: m("#fffdf8", 0.9),
  door: DOOR_OAK,
  "window:frame": FRAME_BRONZE,
  "window:glass": GLASS,
  // A `glazed_sliding` door's frame and glass (card SR0b): the windows' own bronze and glass.
  "door:frame": FRAME_BRONZE,
  "door:glass": GLASS,
  // The trim (card RM8.6): a window's reveal in its frame's bronze, its exterior sill in the pale
  // stone and its interior board in the oak of the palette; a cased opening's lining and casing in
  // the doors' oak (a door's own lining and casing are `door`). Drafting defaults, ledgered once per
  // Mesh3D as `trim-material-default` from `TRIM_MATERIAL`.
  "window:reveal": FRAME_BRONZE,
  "window:sill": PALETTE.stone,
  "window:board": PALETTE.wood,
  "opening:lining": DOOR_OAK,
  "opening:casing": DOOR_OAK,
  opening: m("#e6e1d8", 0.85),
  furniture: m("#d6cec1", 0.9),
  roof: m("#9c958a", 0.9),
  // A roof window (card RM9.282): the walls' windows' own bronze and glass.
  "roof:frame": FRAME_BRONZE,
  "roof:glass": GLASS,
  "wall:demolish": m("#c8553d", 0.9, 0, 0.3),
  // A stair (card X3): the core gives it no material, so the ledgered default (`STAIR_MATERIAL`,
  // `stair-material-default`): that slot's own entry, never a second copy of its colour.
  stair: PALETTE[STAIR_MATERIAL],
  "stair:rail": PALETTE[STAIR_RAIL_MATERIAL],
  "stair:plinth": CONCRETE,
} as const satisfies Readonly<Record<string, SlotMaterial>>;

export type KindMaterial = keyof typeof KIND_PALETTE;

/**
 * The glass among {@link KIND_PALETTE}'s entries: a window's pane and a glazed door's lites (card
 * SR0b), and a roof window's. The replay draws a wall window's or a door's translucent and edgeless
 * (`mount.ts`) and leaves a roof window's out (`payload.ts`); the GLB writes each in its alpha (`BLEND`).
 */
export const GLASS_KEYS: ReadonlySet<KindMaterial> = new Set<KindMaterial>([
  "window:glass",
  "door:glass",
  "roof:glass",
]);

/**
 * What each trim part (card RM8.6) is built in, as the ledger records it (`trim-material-default`,
 * review m1 on PR #729): the material its node is written in (`KIND_PALETTE` entry) and that
 * entry's colour. A door's lining and casing are its leaf's oak.
 */
export const TRIM_MATERIAL = {
  "door:lining": { material: "door", srgb: KIND_PALETTE.door.srgb },
  "door:casing": { material: "door", srgb: KIND_PALETTE.door.srgb },
  "opening:lining": { material: "opening:lining", srgb: KIND_PALETTE["opening:lining"].srgb },
  "opening:casing": { material: "opening:casing", srgb: KIND_PALETTE["opening:casing"].srgb },
  "window:reveal": { material: "window:reveal", srgb: KIND_PALETTE["window:reveal"].srgb },
  "window:sill": { material: "window:sill", srgb: KIND_PALETTE["window:sill"].srgb },
  "window:board": { material: "window:board", srgb: KIND_PALETTE["window:board"].srgb },
} as const;

/**
 * The replay's colour for a wall's cut top (its cap, the faces at its full height): the poché of a
 * plan, read as the section through a model whose roof is lifted off. A display convention of the
 * viewer, not a material: the GLB has no cap.
 */
export const WALL_CAP_SRGB = "#777169";

/**
 * The light theme and GLB share building colours. The dark (blueprint) theme is viewer-only.
 * `edge` colours the outlines and `cap` the top of a cut wall.
 */
export const THEMES = {
  light: {
    background: "#f7f5f0",
    edge: "#817b73",
    cap: WALL_CAP_SRGB,
    colors: Object.fromEntries(Object.entries(KIND_PALETTE).map(([k, v]) => [k, v.srgb])) as Record<string, string>,
  },
  dark: {
    background: "#0f2235",
    edge: "#90b0c8",
    cap: "#b7d3e6",
    colors: {
      slab: "#20384f",
      floor: "#12355c",
      column: "#3b5b78",
      wall: "#2e4d6a",
      roof: "#14283c",
      door: "#7aa6c9",
      "window:frame": "#5d86a8",
      "window:glass": "#86c5ee",
      "door:frame": "#5d86a8",
      "door:glass": "#86c5ee",
      "roof:frame": "#5d86a8",
      "roof:glass": "#86c5ee",
      // The trim and the balustrade (card RM8.6): a reveal as its frame, a sill and a board as a
      // door, a cased opening's trim as a door, a handrail as a window frame.
      "window:reveal": "#5d86a8",
      "window:sill": "#7aa6c9",
      "window:board": "#7aa6c9",
      "opening:lining": "#7aa6c9",
      "opening:casing": "#7aa6c9",
      "stair:rail": "#3b5b78",
      "stair:plinth": "#20384f",
      "wall:demolish": "#e07a5f",
      furniture: "#3f6a8f",
      stair: "#5d86a8",
    } as Record<string, string>,
  },
} as const;

/**
 * The replay's lights (visual-assets V9): directions are world vectors (X plan x, Y up, Z plan y)
 * toward the light; the end camera looks from azimuth −32° (`END_AZIMUTH`), so the key, from the
 * west and a little south, lights one of the two wall faces it sees and leaves the other in the
 * sky's half-light. No shadow maps: on SwiftShader a 2048² PCF map for the key cost ~55% more per
 * frame (1600 × 900, measured for V9), over the card's ~30% budget.
 */
export const LIGHT = {
  sky: 0xf8fbff,
  ground: 0xd9d2c7,
  hemi: 1.68,
  keyColour: 0xfffaf2,
  key: 2.35,
  keyFrom: [-1, 1.65, 0.18] as [number, number, number],
  fillColour: 0xe4ecf5,
  fill: 0.55,
  fillFrom: [0.85, 0.66, -0.7] as [number, number, number],
} as const;

/**
 * The floor finishes a room's floor is laid in (visual-assets V9): colour only, no texture. The first
 * three are the ones {@link FLOOR_FINISH_RULES} chooses from; the rest are laid only where the plan's
 * author wrote the word (`room … floor <word>`, card RM8.7, {@link FLOOR_WORD_FINISH}). Appended, so a
 * GLB's `floor:<finish>` materials keep their names and order.
 */
export const FLOOR_FINISHES = [
  "timber",
  "tile",
  "neutral",
  "carpeting",
  "stone",
  "deck",
  "paving",
  "concrete",
] as const;
export type FloorFinish = (typeof FLOOR_FINISHES)[number];

/**
 * Light oak boards, pale stone tile, and the neutral finish a room whose use is unknown keeps; then
 * the authored words (card RM8.7, design `docs/plans/product-roadmap/design/visual-language.md` §3.4):
 * fitted carpet in the palette's wool and a stone floor in its stone (the materials the `rendered`
 * drawing washes those floors in, V-D2), a timber deck in its oak (as an `outdoor deck`'s), paving in
 * the colour an `outdoor paving` is built in (the default theme's `paving` tint laid on
 * `GROUND_WASH` times; written out here so this module, which the viewer bundles, keeps reading no
 * core value, and `packages/archlang-3d/test/finish.test.ts` holds it to `groundColour("paving")`),
 * and a polished concrete grey of its own.
 */
export const FINISH_PALETTE: Readonly<Record<FloorFinish, SlotMaterial>> = {
  timber: m("#d7b995", 0.6),
  tile: m("#d5d6d6", 0.35),
  neutral: m("#d2cec4", 0.9),
  carpeting: PALETTE.wool,
  stone: PALETTE.stone,
  deck: PALETTE.wood,
  paving: m("#ab9f87", 0.85),
  concrete: m("#c9c5be", 0.6),
};

/**
 * The finish an authored `floor` word lays (card RM8.7): the plan says what the floor is, so the
 * default by `uses` ({@link floorFinish}) is not consulted and nothing is ledgered for it. Keyed by
 * the core's own `RRoom["floor"]`, so a word the core adds fails the typecheck here. The words are
 * read off the public `RRoom` (ADR 0031's seam, `scene3d/build.ts`), never from a label.
 */
export const FLOOR_WORD_FINISH: Readonly<Record<NonNullable<RRoom["floor"]>, FloorFinish>> = {
  tile: "tile",
  paving: "paving",
  deck: "deck",
  concrete: "concrete",
  timber: "timber",
  carpeting: "carpeting",
  stone: "stone",
};

/** The finish an authored `floor` word lays, or `undefined` for a word this package does not know. */
export function wordFinish(word: string | undefined): FloorFinish | undefined {
  return word !== undefined && Object.hasOwn(FLOOR_WORD_FINISH, word)
    ? FLOOR_WORD_FINISH[word as keyof typeof FLOOR_WORD_FINISH]
    : undefined;
}

/**
 * A room's floor finish from its declared `uses` (the core's use kinds, read off the plan by
 * `adaptPlan`), first rule that names one of them: a wet room is tiled whatever else it is (`bath
 * wc`, `utility wc`); a room lived in, slept or worked in, or walked through is timber (an open
 * `living kitchen` keeps its boards); a kitchen or an entry on its own is tiled; anything else (a
 * garage, a store, a room without `uses`) keeps the neutral finish. A drafting default, ledgered per
 * floor as `floor-finish-default` (ADR 0030 decision 5); never read from a label.
 */
export const FLOOR_FINISH_RULES: ReadonlyArray<readonly [FloorFinish, readonly string[]]> = [
  ["tile", ["bath", "wc", "utility"]],
  ["timber", ["living", "dining", "bedroom", "office", "hall", "circulation"]],
  ["tile", ["kitchen", "entry"]],
];

/** The finish {@link FLOOR_FINISH_RULES} gives a room with these `uses`. */
export function floorFinish(uses: readonly string[] | undefined): FloorFinish {
  for (const [finish, kinds] of FLOOR_FINISH_RULES) if (uses?.some((u) => kinds.includes(u))) return finish;
  return "neutral";
}

/**
 * The core's ground tints (`Theme.lawn`, `Theme.paving`, `Theme.water`), one of which each `outdoor`
 * kind is filled with in the drawing: the `tint` column of the core's `GROUND` table
 * (`src/elements/outdoor.ts`), which the core does not export. Keyed by the core's own kind type, so
 * a kind the core adds fails the typecheck here; `test/outdoor.test.ts` holds every row to the fill
 * the core really draws (product-roadmap card RM8.3).
 */
export type GroundTint = "lawn" | "paving" | "water";
export const GROUND_TINT: Readonly<Record<ROutdoor["surface"], GroundTint>> = {
  lawn: "lawn",
  planting: "lawn",
  paving: "paving",
  deck: "paving",
  gravel: "paving",
  water: "water",
  driveway: "paving",
  patio: "paving",
  balcony: "paving",
  sand: "paving",
  soil: "paving",
};

/**
 * A drawing tint is a pale wash laid under a hatch; a 3D surface has no hatch, so it carries its
 * colour alone. Its 3D colour is the wash laid on this many times over the theme's paper (`bg`):
 * each channel `bg − k·(bg − tint)`, clamped to 0…255 (`groundColour`, `mesh/outdoor.ts`). With the
 * default theme: lawn #99b76f, paving #ab9f87, water #699fc3. A drafting default, ledgered per kind
 * (`outdoor-colour-theme`).
 */
export const GROUND_WASH = 6;

/**
 * The site's own materials, which no fixture is made of: a light gravel, a tarmac drive and a pale
 * sand (card RM8.7). Apart from `PALETTE` on purpose: `PALETTE`'s keys are the material slots, which
 * equal the core's `FIXTURE_MATERIALS` (`test/material-vocabulary.test.ts`), and a ground is no
 * fixture's material.
 */
export const SITE_PALETTE = {
  gravel: m("#cbc3b4", 0.95),
  tarmac: m("#8c8984", 0.85),
  sand: m("#dcc9a3", 0.95),
} as const satisfies Readonly<Record<string, SlotMaterial>>;

/**
 * The kinds the 3D preview tells apart where the drawing does it by hatch alone (one `paving` tint
 * covers eight kinds, one `lawn` tint two; with no hatch they would be one colour): a planted bed in
 * the palette's foliage, a timber deck in its oak, gravel and a tarmac drive in their own greys, sand
 * in its own pale buff and bare soil in the palette's soil (the earth of a sandpit or a planter, card
 * RM8.7). Every other kind keeps its theme colour; a patio is paving in the core's own words and a
 * balcony a plain slab. Ledgered per kind (`outdoor-colour-3d`).
 */
export const GROUND_SPLITS: Readonly<Partial<Record<ROutdoor["surface"], SlotMaterial>>> = {
  planting: PALETTE.foliage,
  deck: PALETTE.wood,
  gravel: SITE_PALETTE.gravel,
  driveway: SITE_PALETTE.tarmac,
  sand: SITE_PALETTE.sand,
  soil: PALETTE.soil,
};

/** The GLB roughness of a ground surface in its theme colour, by tint (the viewer reads none). */
export const GROUND_ROUGHNESS: Readonly<Record<GroundTint, number>> = { lawn: 0.95, paving: 0.85, water: 0.1 };

/**
 * A fence's colour by style (the core draws a fence in line ink only): white-painted pickets, a
 * timber panel in the palette's oak, posts and rail in its walnut. Ledgered per style
 * (`fence-colour-default`).
 */
export const FENCE_PALETTE: Readonly<Record<RFence["style"], SlotMaterial>> = {
  picket: m("#eeebe4", 0.8),
  panel: PALETTE.wood,
  post: PALETTE.wood_dark,
};

/**
 * A balcony's railing's material (backlog VA.2): the post-and-rail fence's entry whole, its colour
 * and its roughness (`FENCE_PALETTE.post`; the core draws the railing in line ink only). Ledgered
 * `outdoor-rail-colour-default`; the GLB writes it as `fence:balcony`.
 */
export const BALCONY_RAIL_PALETTE: SlotMaterial = FENCE_PALETTE.post;

/**
 * The ground plane the replay draws round the building (card RM8.3): in the viewer only, never in
 * the Mesh3D or the GLB, which hold only what the plan's elements build. Its top is the lowest
 * storey's floor level (its slab's top), so a garden's surfaces lie flush in it; it reaches
 * `marginMm` past everything drawn on every side. `light` and `dark` are its colours under the two
 * replay themes. Ledgered in every Mesh3D (`ground-plane-viewer-only`) so a reader of the file
 * knows the preview shows a ground the file does not contain.
 */
/** The file keeps the original bare ground colour (RM9.428). Only the light viewer distinguishes it below. */
export const TERRAIN_COLOUR = "#e2ddd3";
/** That node's part, no element of the plan has it: the camera frames the building and its surfaces, not the hill. */
export const TERRAIN_PART = "ground";
export const GROUND_PLANE = { light: "#e2ddd3", dark: "#16293d", marginMm: 6000 } as const;

/**
 * An `outdoor` or `fence` colour under a replay theme: its own on the light theme; on the dark one,
 * 60% of the way to `toward` (the theme's floor colour).
 */
export function siteColour(own: string, theme: "light" | "dark", toward: string): string {
  return theme === "light" ? own : tint(own, toward, 0.4);
}

/** Keep the plot visible even where the bare ground meets the viewer's plane at the same height (RM9.466). */
export function replaySiteColour(
  node: { kind: string; part?: string; colour?: string },
  theme: "light" | "dark",
): string | undefined {
  if (!node.colour) return undefined;
  if (theme === "light" && node.kind === "outdoor" && node.part === TERRAIN_PART) return "#cbbba5";
  return siteColour(node.colour, theme, THEMES.dark.colors.floor!);
}

function tint(own: string, toward: string, retain: number): string {
  const mix = (i: number): string => {
    const a = Number.parseInt(own.slice(i, i + 2), 16);
    const b = Number.parseInt(toward.slice(i, i + 2), 16);
    return Math.round(a * retain + b * (1 - retain))
      .toString(16)
      .padStart(2, "0");
  };
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

/** sRGB `#rrggbb` → linear RGB, each channel rounded to 4 decimals (glTF base colours are linear). */
export function linearRgb(hex: string): [number, number, number] {
  const ch = (i: number): number => {
    const c = Number.parseInt(hex.slice(i, i + 2), 16) / 255;
    const v = c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    return Math.round(v * 1e4) / 1e4;
  };
  return [ch(1), ch(3), ch(5)];
}

/**
 * A slot's viewer colour under a replay theme: the palette itself on the light theme; on the dark
 * (blueprint) theme, 40% of the way from the palette to the theme's furniture colour, so materials
 * stay told apart without leaving the theme. Each channel is one float multiply-add of 0–255
 * integers, rounded to a whole channel value: basic IEEE-754 operations, correctly rounded in
 * every engine, so every engine agrees.
 */
export function slotColour(slot: Exclude<MaterialSlot, "body">, theme: "light" | "dark", furniture: string): string {
  const own = PALETTE[slot].srgb;
  return theme === "light" ? own : tint(own, furniture, 0.6);
}

/**
 * In the dark theme keep timber, neutral flooring and tile on separate steps of lightness.
 * Mix tile towards a grey of the floor tint so it stays distinct from water. Explicit site
 * finishes such as paving keep the same mix inside and outside.
 */
export function finishColour(finish: FloorFinish, theme: "light" | "dark", floor: string): string {
  const own = FINISH_PALETTE[finish].srgb;
  if (theme === "light") return own;
  if (finish === "tile") {
    const channels = [1, 3, 5].map((i) => Number.parseInt(floor.slice(i, i + 2), 16));
    const grey = Math.round(channels.reduce((sum, c) => sum + c, 0) / 3)
      .toString(16)
      .padStart(2, "0");
    return tint(own, `#${grey.repeat(3)}`, 0.47);
  }
  if (finish === "timber") return tint(own, floor, 0.43);
  if (finish === "neutral") return tint(own, floor, 0.44);
  return siteColour(own, theme, floor);
}

/** A node's shells grouped by slot, in `MATERIAL_SLOTS` order (untagged `body` first). */
export function slotGroups(shells: readonly Shell[]): Array<{ slot: MaterialSlot; shells: Shell[] }> {
  const by = new Map<MaterialSlot, Shell[]>();
  for (const s of shells) {
    const k = s.slot ?? "body";
    const g = by.get(k);
    if (g) g.push(s);
    else by.set(k, [s]);
  }
  return MATERIAL_SLOTS.filter((k) => by.has(k)).map((slot) => ({ slot, shells: by.get(slot) as Shell[] }));
}

// Corner normals for the shared material runs. Only the drawing buffers split at a crease.
// The original Shell indices still describe the closed solid.
type Vec = [number, number, number];

const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (v: Vec, length = Math.sqrt(dot(v, v))): Vec => {
  return length ? [v[0] / length, v[1] / length, v[2] / length] : [0, 0, 0];
};
const cross = (a: Vec, b: Vec): Vec => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * Approximate a corner angle by the chord of a quarter of the angle (two half-angle steps).
 * The common scale cancels. Weighting by angle keeps a quad's diagonal from biasing a cylinder
 * towards the face with two incident triangles. No engine-dependent trigonometry in the GLB.
 */
function angleWeight(a: Vec, b: Vec): number {
  const cosine = dot(unit(a), unit(b));
  const half = Math.sqrt(Math.max(0, 2 + 2 * cosine));
  return Math.sqrt(Math.max(0, 2 - Math.sqrt(2 + half)));
}

// A binary grid: each component fits in a float32 exactly. Rounding three components
// changes length by at most sqrt(3) / (2 * 2^20), below glTF-Validator's 0.00674.
const snap = (x: number) => Math.round(x * 1048576) / 1048576 || 0;

/**
 * Split each vertex into fans separated by creases. Only the two ends of a shared, oppositely
 * directed edge can join: a coincident point, another shell or a cap on a tube cannot contribute.
 * Order of triangles and corners is preserved, including the replay's material and door runs.
 * Positions stay in integer µm until the caller chooses the display or export units.
 */
export function shadedGeometry(positions: readonly number[], indices: readonly number[]) {
  const count = indices.length;
  const parent = new Uint32Array(count);
  const faces: Vec[] = [];
  // A batch can contain several shells at different heights. Identify a flat top
  // by adjacent coplanar faces, never by the highest point in the batch.
  // Leave a single quad alone: it can be one strip of a rounded edge.
  // In a larger cap every triangle either touches two coplanar neighbours or
  // touches one that does. Mark the whole group, including the two end ears.
  const first = new Uint32Array(count / 3);
  const caps = new Uint8Array(count / 3);
  const link = (face: number, neighbour: number) => {
    const prior = first[face]!;
    if (!prior) first[face] = neighbour + 1;
    else {
      caps[face] = 1;
      caps[prior - 1] = 1;
      caps[neighbour] = 1;
    }
  };
  const level = ([x, y, z]: Vec) => x === 0 && y > 0 && z === 0;
  const weights = new Float64Array(count);
  const edges = new Map<number, number>();
  const stride = positions.length / 3;
  const next = (i: number) => (i % 3 === 2 ? i - 2 : i + 1);
  const side = (i: number, j: number): Vec => {
    const a = 3 * indices[i]!,
      b = 3 * indices[j]!;
    return [
      positions[b]! - positions[a]!,
      positions[b + 1]! - positions[a + 1]!,
      positions[b + 2]! - positions[a + 2]!,
    ];
  };
  const root = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let t = 0; t < count; t += 3) {
    // A narrow fillet has almost the same corner angle as the broad panel beside it.
    // Weight by triangle area too, so the fillet cannot bow the shading across the panel.
    // The cross product gives twice the area. Its common factor cancels on normalisation.
    const areaVector = cross(side(t, t + 1), side(t, t + 2));
    const twiceArea = Math.sqrt(dot(areaVector, areaVector));
    const normal = unit(areaVector, twiceArea);
    faces.push(normal);
    for (let i = t; i < t + 3; i++) parent[i] = i;
    for (let i = t; i < t + 3; i++) {
      const j = next(i);
      weights[i] = twiceArea * angleWeight(side(i, j), side(i, next(j)));
      const a = indices[i]!,
        b = indices[j]!;
      const other = edges.get(b * stride + a);
      if (other === undefined) {
        edges.set(a * stride + b, i);
        continue;
      }
      edges.delete(b * stride + a);
      // The same 30° crease as the viewer’s outlines. Even the rounded corners of a
      // 45° slab bevel must stay separate from its flat top.
      const adjacent = Math.floor(other / 3);
      if (dot(normal, faces[adjacent]!) > Math.sqrt(3) / 2) {
        if (level(normal) && level(faces[adjacent]!)) {
          link(t / 3, adjacent);
          link(adjacent, t / 3);
        }
        parent[root(i)] = root(next(other));
        parent[root(j)] = root(other);
      }
    }
  }

  const vertices: number[] = [],
    triangles: number[] = [],
    normals: number[] = [];
  const fans = new Map<number, number>();
  const sums: Vec[] = [];
  // Within each smooth fan the coplanar top triangles form one supporting plane.
  // Give that group the full weight at the join: a tangent side must meet it level.
  // This is independent of the cap diagonal and leaves a sharp rim's other fan alone.
  const onCap = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    const fan = root(i);
    let v = fans.get(fan);
    if (v === undefined) {
      v = sums.length;
      fans.set(fan, v);
      const at = indices[i]! * 3;
      vertices.push(positions[at]!, positions[at + 1]!, positions[at + 2]!);
      sums.push([0, 0, 0]);
    }
    triangles.push(v);
    const n = faces[Math.floor(i / 3)]!,
      w = weights[i]!,
      sum = sums[v]!;
    if (caps[Math.floor(i / 3)]) onCap[v] = 1;
    sum[0] += n[0] * w;
    sum[1] += n[1] * w;
    sum[2] += n[2] * w;
  }
  for (let v = 0; v < sums.length; v++) {
    if (onCap[v]) {
      normals.push(0, 1, 0);
      continue;
    }
    const [x, y, z] = unit(sums[v]!);
    if (x || y || z) normals.push(snap(x), snap(y), snap(z));
    else normals.push(0, 1, 0); // A zero-area triangle still needs a unit normal in glTF.
  }
  return { positions: vertices, indices: triangles, normals };
}
