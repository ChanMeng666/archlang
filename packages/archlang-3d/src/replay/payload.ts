/**
 * The replay's data (card A3), browser-safe: `replayPayload(mesh, opts)` is what a replay carries
 * for `mesh`, whether the single-file HTML inlines it (`html.ts`, Node) or the playground's 3D
 * preview tab builds it in the browser (card A5) and mounts it with `mountReplay`.
 */
import { type FloorFinish, FLOOR_FINISHES, GROUND_PLANE, type MaterialSlot, slotGroups } from "../materials.js";
import type { Mesh3D, MeshNode } from "../mesh/types.js";
import { prism, rect } from "../mesh/extrude.js";
import { cutUnder } from "../mesh/slab.js";
import { boxOfNodes, endElevation } from "./camera.js";
import type { ReplayFacts } from "./strip.js";
import { explodeLifts, type ReplayEvent, storeysOf, timeline } from "./timeline.js";

export interface ReplayNode {
  key: string;
  kind: string;
  part?: string;
  /**
   * The combined view's exploded storeys: how far (mm) the node is lifted while the storeys rise;
   * absent = 0. It settles to 0 by the end (`settledLift`).
   */
  lift?: number;
  /** Flat `[x, y, z, …]` in micrometres, exporters' axes (X plan x, Y up, Z plan y). */
  positions: number[];
  indices: number[];
  /**
   * A T0 piece's material slots (visual-assets V1): consecutive runs of `indices`, in order, each
   * drawn in its slot's colour (`materials.ts`; `body` is the kind's own). Absent on every node
   * without a slotted shell, which is then drawn exactly as before.
   */
  groups?: Array<{ slot: MaterialSlot; count: number }>;
  /** A floor's finish (visual-assets V9, `extras.finish`), drawn in its colour; absent on every other node. */
  finish?: FloorFinish;
  /**
   * An outdoor surface's or a fence's colour (card RM8.3, `extras.colour`, sRGB `#rrggbb`), the one
   * the GLB writes too; absent on every other node.
   */
  colour?: string;
  /**
   * The height (µm, on the positions' Y) at which the part of a wall under the slab above stops (card
   * RM9.206, `extras.top_under_slab_mm`): its level faces looking up there are a cut top, as the faces
   * at the wall's full height are. Absent on every other node.
   */
  cutTop?: number;
}

export interface ReplayPayload {
  title: string;
  theme: "light" | "dark";
  width: number;
  height: number;
  seconds: number;
  /** The core's own drawing of the plan (light theme) and its viewBox in plan millimetres. */
  svg: string;
  viewBox: [number, number, number, number];
  /** The end camera's elevation in degrees (`endElevation`). */
  elevation: number;
  /** The metrics strip's numbers (card G4); with none, no strip is painted. */
  facts?: ReplayFacts;
  nodes: ReplayNode[];
  /**
   * The roofs (card RM9.77, ruling RM-D197): the Mesh3D's hidden nodes, drawn only while the viewer
   * shows them (`ViewControl.showRoof`, the toolbar's "Roof"). They are kept out of `nodes`, so the
   * frames, the cameras' framing and the event table are the same with them as without. Absent when
   * the view has none.
   */
  roofs?: ReplayNode[];
  /** Start with the roofs shown (`archlang3d view --roof`); absent: hidden until the viewer shows them. */
  roofShown?: true;
  events: ReplayEvent[];
  /**
   * The ground plane's height (card RM8.3, `GROUND_PLANE`): the top of the lowest storey's slab, its
   * floor level, in micrometres. Absent when that storey has no slab: then no ground is drawn.
   *
   * On a plan that writes `site { ground <mm> }` (card RM9.427) it is that height, and where something is
   * built or dug below it, `area` is the plane's own triangles, open there (positions as a node's), reaching
   * the same margin past everything drawn.
   */
  ground?: { y: number; area?: { positions: number[]; indices: number[] } };
  /**
   * For offline generation only (`renderReplay`'s `supersample`, product-roadmap card RM8.2): each
   * frame is the mean of k × k renders, a whole number from 1 to 4. Absent (1) everywhere else:
   * `replayPayload` never sets it, and a live 3D preview takes one sample a frame. A host that sets
   * it in a live page draws every frame k × k times, outside the viewer's frame-time budget.
   */
  supersample?: number;
}

/**
 * The line every surface that shows the preview carries (public-surfaces PS-D12, owner ruling
 * PS-D11, `docs/plans/public-surfaces/3d.md` §2; it replaced decision D5's label). `PREVIEW_LEAD`
 * is its first sentence, which a host may set in bold. The plan's full line adds "You can also
 * download it as a validated GLB." where a surface offers the download.
 *
 * What "checked against the plan" means, as the line says it: every 3D element comes from the
 * plan's elements (each Scene3D record carries the `source` naming its plan element, required by
 * the schema, V-SCH-01 in `check/verify.ts`; the slab and a default roof come from the storey's
 * rooms and walls; V-GLTF-02 holds the GLB's nodes to the Mesh3D's, each named `<kind>:<id>`), and
 * every solid is closed (V-GEO-02, `openEdges` in `check/verify.ts`: every shell closed,
 * consistently wound, of positive volume). `build` writes nothing when a check fails.
 */
export const PREVIEW_LEAD = "Same source, plan and 3D preview.";
export const PREVIEW_LABEL =
  "Same source, plan and 3D preview. The 3D preview is extruded from the same .arch file by the separate archlang-3d package, and checked against the plan: every 3D element comes from the plan's elements, and every solid is closed.";
/**
 * The limits line, always near a 3D view (PS-D12). It states what the package builds today
 * (`3d.md` §3): change it when the package changes.
 */
export const PREVIEW_LIMITS =
  "3D preview: walls, openings, floors, stairs, furniture, outdoor surfaces and fences in plain colours; the ground is the viewer's, not part of the building and not in the file; the viewer hides the roof until you show it, and it is pitched where the plan declares its slopes; no sections, elevations or BIM.";
/** The page that says what the 3D preview shows and does not (the docs site's `/3d`). */
export const PREVIEW_ABOUT_URL = "https://archlang.uk/3d";

/**
 * The words that tell which storey a notice is about in the combined view (card RM8.10): `L2 ·`.
 * One function for the replay HTML and the playground, from the warning's own `level`.
 */
export function noticeLevelLabel(level: number): string {
  return `L${level} ·`;
}

export interface ReplayOptions {
  title: string;
  /**
   * The core's drawing of the storey phase 1 draws, light theme: `compile(source).svg` (page 1) for
   * the combined view, the storey's own `compile(source).pages[i].svg` for a storey view.
   */
  svg: string;
  width?: number;
  height?: number;
  seconds?: number;
  /** Exports only: the sites stay light (D11, ADR 0014). */
  theme?: "light" | "dark";
  /** Start with the roof shown (card RM9.77); by default it is hidden until the viewer shows it. */
  roof?: boolean;
  /** The metrics strip's numbers (`replayFacts`); omit for a replay without the strip (card G4). */
  facts?: ReplayFacts;
}

/** The `viewBox` of an SVG document, in its user units (plan millimetres for the core's drawing). */
export function viewBoxOf(svg: string): [number, number, number, number] {
  const m = /viewBox="([-\d.\s]+)"/.exec(svg);
  const v = (m?.[1] ?? "").trim().split(/\s+/).map(Number);
  if (v.length !== 4 || v.some((x) => !Number.isFinite(x))) throw new Error("the drawing has no numeric viewBox");
  return v as [number, number, number, number];
}

/**
 * The data a replay HTML carries for `mesh`: pass `viewMesh(mesh, view)` for one view. A mesh of
 * more than one storey is the combined view: its storeys are exploded (`explodeLifts`) while they
 * rise and come down to their real heights by the end (`stateAt`'s `settle`), and the end camera
 * looks down at 45° (`endElevation`).
 */
export function replayPayload(mesh: Mesh3D, opts: ReplayOptions): ReplayPayload {
  const lifts = explodeLifts(mesh);
  /** The lowest height of a node: a wall's is its storey's floor. */
  const footOf = (positions: readonly number[]): number =>
    positions.reduce((low, y, k) => (k % 3 === 1 ? Math.min(low, y) : low), Number.POSITIVE_INFINITY);
  const nodeOf = (n: MeshNode): ReplayNode => {
    const positions: number[] = [];
    const indices: number[] = [];
    const slotted = n.shells.some((s) => s.slot !== undefined);
    // A slotted node's shells go slot by slot (the GLB's primitive order), one index run each.
    const groups = slotted ? slotGroups(n.shells) : [{ slot: "body" as const, shells: n.shells }];
    const runs: Array<{ slot: MaterialSlot; count: number }> = [];
    for (const g of groups) {
      const start = indices.length;
      for (const s of g.shells) {
        const base = positions.length / 3;
        positions.push(...s.positions);
        for (const i of s.indices) indices.push(base + i);
      }
      runs.push({ slot: g.slot, count: indices.length - start });
    }
    const lift = lifts.get(n.level) ?? 0;
    const finish = FLOOR_FINISHES.find((f) => f === n.extras.finish);
    const colour = typeof n.extras.colour === "string" ? n.extras.colour : undefined;
    return {
      key: n.key,
      kind: n.kind,
      ...(n.part ? { part: n.part } : {}),
      ...(lift !== 0 ? { lift } : {}),
      positions,
      indices,
      ...(slotted ? { groups: runs } : {}),
      ...(n.kind === "floor" && finish ? { finish } : {}),
      ...(typeof n.extras.top_under_slab_mm === "number"
        ? { cutTop: footOf(positions) + Math.round(n.extras.top_under_slab_mm * 1000) }
        : {}),
      ...((n.kind === "outdoor" || n.kind === "fence") && colour ? { colour } : {}),
    };
  };
  const roofs = mesh.nodes.filter((n) => n.hidden && n.kind === "roof");
  const nodes = mesh.nodes.filter((n) => !n.hidden).map(nodeOf);
  return {
    title: opts.title,
    theme: opts.theme ?? "light",
    width: opts.width ?? 1920,
    height: opts.height ?? 1080,
    seconds: opts.seconds ?? 15,
    svg: opts.svg,
    viewBox: viewBoxOf(opts.svg),
    elevation: endElevation(storeysOf(mesh).length),
    ...(opts.facts ? { facts: opts.facts } : {}),
    nodes,
    ...(roofs.length > 0 ? { roofs: roofs.map(nodeOf), ...(opts.roof ? { roofShown: true as const } : {}) } : {}),
    events: timeline(mesh),
    ...groundOf(mesh, nodes),
  };
}

/**
 * The ground plane's height (`ReplayPayload.ground`): the top of the slab of the storey the Mesh3D's
 * ledger names (`ground-plane-viewer-only`, the plan's lowest storey). A view of another storey on
 * its own (`viewMesh(mesh, n)`, the playground's storey switcher; review R1, S2) draws no ground: at
 * its own floor level the ground would stand an upper floor (and its balcony) on the earth, and at
 * the lowest storey's it would hang the floor in the air over a ground with nothing on it. A Mesh3D
 * without the row (written before card RM8.3) takes its own lowest storey.
 *
 * A declared ground (`Mesh3D.ground`) gives the height itself, and the plane is open over what is below it.
 */
function groundOf(mesh: Mesh3D, nodes: readonly ReplayNode[]): Pick<ReplayPayload, "ground"> {
  const row = mesh.assumptions.find((a) => a.rule === "ground-plane-viewer-only")?.value as
    | { level?: unknown }
    | undefined;
  const lowest = typeof row?.level === "number" ? row.level : storeysOf(mesh)[0];
  const slab = mesh.nodes.find((n) => n.level === lowest && n.kind === "slab" && !n.hidden);
  if (!slab) return {};
  if (mesh.ground) return declaredGround(mesh.ground, nodes);
  let y = -Infinity;
  for (const s of slab.shells)
    for (let i = 1; i < s.positions.length; i += 3) y = Math.max(y, s.positions[i] as number);
  return Number.isFinite(y) ? { ground: { y } } : {};
}

function declaredGround(
  { z, dug }: NonNullable<Mesh3D["ground"]>,
  nodes: readonly ReplayNode[],
): Pick<ReplayPayload, "ground"> {
  if (dug.length === 0) return { ground: { y: z } };
  // The plane `mount.ts` draws, in whole µm.
  const { lo, hi } = boxOfNodes(nodes, { ghosts: true });
  const m = GROUND_PLANE.marginMm;
  const plane = rect(
    Math.floor((lo[0] - m) * 1000),
    Math.floor((lo[2] - m) * 1000),
    Math.ceil((hi[0] + m) * 1000),
    Math.ceil((hi[2] + m) * 1000),
  );
  const cut = cutUnder(plane, dug);
  // One that cannot be opened would fill the cellar: none is drawn.
  if (!cut) return {};
  const positions: number[] = [];
  const indices: number[] = [];
  for (const piece of cut.clear) {
    const s = prism(piece, z - 1, z);
    if (!s) return {};
    const base = positions.length / 3;
    positions.push(...s.positions);
    // Its top cap alone.
    for (let i = 0; i < s.indices.length; i += 3) {
      const t = s.indices.slice(i, i + 3);
      if (t.every((k) => s.positions[3 * k + 1] === z)) indices.push(...t.map((k) => base + k));
    }
  }
  return { ground: { y: z, area: { positions, indices } } };
}
