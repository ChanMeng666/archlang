/**
 * Where a door that slides stands under `--doors plan` (product-roadmap card RM9.145):
 * its leaves at the door's own `open`, each on the track the plan draws it on. The core draws these
 * kinds in `src/elements/door-panels.ts` and exports no geometry for them, so the travel is restated
 * here and held to the core's drawing by test (`test/doors-slide.test.ts` reads the drawn panels).
 *
 * - `barn`: the leaf hangs on its `swing` face, clear of the wall, a tenth longer than the doorway,
 *   and parks past the jamb on its `slide` side;
 * - `pocket`: the leaf runs into the wall past that jamb, so an open one is hidden in it;
 * - `slide both` (barn or pocket): two leaves of half the width, each past its own jamb. A barn
 *   pair's extra length lies at the jambs, so the closed pair meets at the centre;
 * - `sliding`, `glazed_sliding`: two panels on two tracks inside the doorway, one fixed and one
 *   moving behind it, so half the doorway is the most that is clear.
 *
 * A `glazed_sliding` door with `slide both` has four panels, which are not posed yet: it stays closed.
 *
 * Along the wall every length is the plan's. Across it the plan's panels are a share of the wall's
 * thickness, drawn to be read; the leaf here is the package's own 40 mm, and the two bypass panels
 * share the 40 mm slot the lining leaves for a leaf. `bifold` and `garage` do not slide past
 * anything and have no pose here.
 */
import type { Opening, Polygon, Pt } from "../scene3d/types.js";
import { slab2d } from "./extrude.js";
import { roundUm } from "../units.js";
import { frameJambs, leafDepth, OPENING_DETAIL } from "./openings.js";

const MM = 1000;

/** One bypass panel's thickness (mm): two of them and a 4 mm gap fill the lining's 40 mm slot. */
export const BYPASS_LEAF_MM = 18;
/** A bypass panel's track off the wall's centreline (mm). */
const BYPASS_OFFSET_MM = OPENING_DETAIL.slot / 2 - BYPASS_LEAF_MM / 2;

/** The share of its wall's thickness a glazed door's panels are drawn with in the plan, the core's `PANELS_DEEP`. */
const PANELS_DEEP = 0.6;

/** One leaf as it stands: its two ends on its own centreline (in the wall's direction) and its thickness, µm. */
export interface SlidLeaf {
  a: Pt;
  b: Pt;
  depth: number;
}

/**
 * The leaves of a sliding door at its `open`, the one toward the wall's start first for a pair and the
 * fixed one first for a bypass; `null` when the door has no such pose (another kind, the four panels of a
 * `glazed_sliding` pair, or a Scene3D without `open`). `host` is the host wall's thickness, µm.
 */
export function slidLeaves(o: Opening, host: number): SlidLeaf[] | null {
  // The plan's panels at a written `frame` are those of a wall whose panels would be as deep as it (`door-panels.ts`).
  const thickness = Math.min(host, o.frame ? o.frame.depth / PANELS_DEEP : host);
  const { open } = o;
  const [j0, j1] = frameJambs(o);
  const w = Math.hypot(j1[0] - j0[0], j1[1] - j0[1]);
  if (open === undefined || !(w > 0)) return null;
  const [ux, uy] = [(j1[0] - j0[0]) / w, (j1[1] - j0[1]) / w];
  // `u` along the wall from its first jamb, `v` across it toward the core's `+normal` (`openings.ts`).
  const at = (u: number, v: number): Pt => [roundUm(j0[0] + u * ux - v * uy), roundUm(j0[1] + u * uy + v * ux)];
  const leaf = (u: number, half: number, v: number, depth: number): SlidLeaf => ({
    a: at(u - half, v),
    b: at(u + half, v),
    depth,
  });
  const way = o.slide === "right" ? 1 : -1;
  // At a written `frame` the panels are as deep as it, within their own sizes; the plan draws them so too.
  const full = leafDepth(o);
  const scale = full / (OPENING_DETAIL.slot * MM);

  if (o.doorKind === "glazed_sliding" && o.slide === "both") return null;
  if (o.doorKind === "sliding" || o.doorKind === "glazed_sliding") {
    const len = 0.55 * w;
    // The fixed panel's track is `slide` times the wall's normal, which a reflection reverses.
    const v = (o.mirror ? -way : way) * BYPASS_OFFSET_MM * MM * scale;
    const rest = way * (w / 2 - len / 2);
    return [
      leaf(w / 2 + rest, len / 2, v, BYPASS_LEAF_MM * MM * scale),
      leaf(w / 2 - rest + way * (w - len) * open, len / 2, -v, BYPASS_LEAF_MM * MM * scale),
    ];
  }
  if (o.doorKind !== "barn" && o.doorKind !== "pocket") return null;

  const single = (centre: number, width: number, dir: number, lap: number): SlidLeaf => {
    const u = centre + dir * width * open;
    if (o.doorKind === "pocket")
      return leaf(u, Math.max(width / 2 - 0.05 * thickness, width / 4), 0, Math.min(full, Math.round(thickness / 2)));
    // As far off the wall as drawn, and never into a neighbour's casing on a thin wall.
    const gap = Math.max(0.1 * thickness, OPENING_DETAIL.casingProud(thickness / MM) * MM);
    const v = (o.swing === "out" ? -1 : 1) * (thickness / 2 + gap + full / 2);
    return leaf(u + dir * lap, 0.55 * width, v, full);
  };
  if (o.slide !== "both") return [single(w / 2, w, way, 0)];
  return [single(w / 4, w / 2, -1, 0.025 * w), single((3 * w) / 4, w / 2, 1, 0.025 * w)];
}

/** A plan outline and the heights it stands between, µm. */
export type SlidPiece = readonly [plan: Polygon, z0: number, z1: number];

/**
 * A `glazed_sliding` panel: one lite in a frame as deep as the panel, a stile at each end the full
 * height and a rail between them at the foot and the head, every piece meeting the next face to face
 * as in the closed door (card SR0b). `member` is the frame's face width and `glass` the lite's
 * thickness, µm.
 */
export function glazedPanel(
  { a, b, depth }: SlidLeaf,
  z0: number,
  z1: number,
  member: number,
  glass: number,
): { frame: SlidPiece[]; glass: SlidPiece[] } {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const m = Math.min(member, len / 4, (z1 - z0) / 4);
  const on = (d: number): Pt => [roundUm(a[0] + ((b[0] - a[0]) / len) * d), roundUm(a[1] + ((b[1] - a[1]) / len) * d)];
  const [p, q] = [on(m), on(len - m)];
  const [lo, hi] = [Math.round(z0 + m), Math.round(z1 - m)];
  return {
    frame: [
      [slab2d(a, p, depth), z0, z1],
      [slab2d(q, b, depth), z0, z1],
      [slab2d(p, q, depth), z0, lo],
      [slab2d(p, q, depth), hi, z1],
    ],
    glass: [[slab2d(p, q, glass), lo, hi]],
  };
}
