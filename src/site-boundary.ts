/**
 * The lot line a `site { boundary … }` draws. Apart from `src/site.ts` (card RM9.500), the
 * orientation facts no drawing reads.
 */

import type { Point } from "./ast.js";
import type { RenderSizes, SceneNode } from "./scene.js";
import { weightWidth } from "./scene.js";
import type { Theme } from "./theme.js";

/**
 * The CAD layer a `site { boundary … }` property line lands on — the AIA/NCS civil layer
 * for a property boundary.
 *
 * Exported because `src/label-placement.ts` must skip it, for exactly the reason it skips
 * `A-ROOF`: a lot line ENCLOSES the whole site, so its bounding box buries every label in
 * the plan and the relocation pass would shove all of them at once. It is also nothing a
 * name can collide with — a property line is a legal datum, not drawn fabric.
 */
export const PROPERTY_LAYER = "C-PROP";

/**
 * The lot line as Scene nodes: one closed dash-dot polygon on {@link PROPERTY_LAYER}.
 *
 * `center` is the drafting line type for a datum — the same convention the positioning
 * axes use — and it is the reason a property line reads as a property line rather than
 * as an oddly-placed wall. The `paint.dash` pair beside it is not redundant: the SVG
 * backend follows `lineType` and resolves the full four-number dash-dot pattern, while
 * the PDF backend follows `paint.dash`, whose primitive is a single on/off PAIR. So the
 * PDF gets the closest two-number rendering of the same intent, and the two exports agree
 * about what kind of line this is even though one of them cannot draw a dot.
 *
 * Lives here, beside the rest of the site layer, for the same reason `axesNodes` lives in
 * `axes.ts`: a plan-level datum is not an element, so it has no `ElementDef` to render it,
 * and `scene-build.ts` should not be where a second drawing convention is written down.
 */
export function siteBoundaryNodes(ring: readonly Point[], theme: Theme, sizes: RenderSizes): SceneNode[] {
  if (ring.length < 3) return [];
  const u = sizes.thin;
  return [
    {
      layer: "annotations",
      layerName: PROPERTY_LAYER,
      prim: { t: "polygon", pts: ring.map((p) => ({ ...p })) },
      lineType: "center",
      lineWeight: "thin",
      paint: {
        fill: "none",
        stroke: theme.annotationMuted,
        width: weightWidth("thin", sizes),
        dash: [u * 12, u * 3],
      },
    },
  ];
}
