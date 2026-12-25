/**
 * Mesh3D v0: the ONE triangulation the viewer and the GLB both read (archlang-3d amendment v0.7;
 * principle 1 of the preview-and-remodel programme). Built from a Scene3D alone, deterministically:
 * same Scene3D, same bytes.
 *
 * Axes are the exporters' (glTF): X = plan x, Y = up, Z = plan y, so a plan with y down becomes a
 * right-handed, Y-up scene; the mapping is fixed here once (plan §3.4). Every coordinate is an
 * integer number of micrometres. Triangles wind counter-clockwise seen from outside (outward
 * normals), and every shell is closed.
 */
import type { MaterialSlot } from "../materials.js";
import type { Assumption, Um } from "../scene3d/types.js";

/** The authoring stage a node belongs to (the replay's order, decision D3). */
export type Stage = "brief" | "rooms" | "walls" | "openings" | "fixtures" | "drafting";

/** One closed triangle shell: `positions` is flat `[x, y, z, …]` (µm), `indices` are triangles. */
export interface Shell {
  positions: number[];
  indices: number[];
  /** A T0 part's material slot (`materials.ts`); absent = `body`, the node kind's own colour. */
  slot?: Exclude<MaterialSlot, "body">;
}

export type NodeKind =
  | "slab"
  | "floor"
  | "column"
  | "wall"
  | "door"
  | "window"
  | "opening"
  | "furniture"
  | "roof"
  | "stair"
  | "outdoor"
  | "fence";

/**
 * An element's id as a node's name spells it (card RM8.6c). The name is `<kind>:<id>[:<part>]` under its storey's
 * node, so a `:`, a `/` or a space in the id (a passage the core names after its two rooms, `a|b:open`) is written
 * as `%` and its hex code there (`a|b%3Aopen`); `%` itself too, so no two ids share a name. Every other id is
 * written as it is.
 */
export const nameOf = (id: string): string => id.replace(/[%:/\s]/g, (c) => encodeURIComponent(c));

export interface MeshNode {
  /** `L<level>/<kind>:<id>[:<part>]`, the id as `nameOf` writes it, unique in the mesh (plan §3.6). */
  key: string;
  level: number;
  kind: NodeKind;
  id: string;
  part?: string;
  stage: Stage;
  /** Order inside its stage group when the replay raises it: source order. */
  order: number;
  /** Hidden by default in the viewer (the roof, decision D3). */
  hidden?: boolean;
  /** Facts carried for a consumer (category, host, door kind, provenance …). */
  extras: Record<string, string | number | boolean>;
  shells: Shell[];
}

export interface Mesh3D {
  version: 0;
  kind: "mesh3d";
  name: string;
  /** The Scene3D ledger plus every default the mesh stage added. */
  assumptions: Assumption[];
  /** Lower levels whose batch of landing thresholds could not be cleared
   * in this build. Omitted when all requested cuts succeeded. */
  blockedLandings?: Record<number, true>;
  /**
   * The levels whose slab goes by `Level.footprint` though the scene gives a `house`: the terrain that would have taken
   * the walls round no room down was not built (card RM9.557). Absent when there is none.
   */
  wholeSlabs?: number[];
  /**
   * The declared outdoor ground (card RM9.427), only for a plan that writes `site { ground <mm> }`: its height
   * (µm, the shells' Y). No node is built of it: the viewer's ground plane lies there. Where something is
   * built or dug below it, `area` is that plane's triangles, open there (none when it could not be opened).
   * On a `terrain` it is open there too (card RM9.428); one with no flat ground beside it has a plane of no
   * triangles at its lowest height, so the viewer draws none: the ground is the triangles' node.
   */
  ground?: { z: Um; area?: { positions: number[]; indices: number[] } };
  /** In canonical order: level, then kind, then id, then part. */
  nodes: MeshNode[];
}
