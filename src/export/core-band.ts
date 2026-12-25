/**
 * Is a drawn band a load-bearing wall's core, for the DXF and the ASCII plan.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */

import { CORE_BAND_LAYER, DEMOLISHED_BAND_LAYER } from "../elements/wall-core-band.js";
import type { SceneNode } from "../scene.js";

/** Is the node a core band's? What a backend that does not draw the band skips. */
export const isCoreBand = (n: Pick<SceneNode, "layerName">): boolean =>
  n.layerName === CORE_BAND_LAYER || n.layerName === DEMOLISHED_BAND_LAYER;
