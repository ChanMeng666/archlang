/**
 * How many parts the furniture of one model is built of, over all its storeys (card RM9.1049). The core bounds what a
 * storey draws, and one piece on the plan is many parts here, so the whole model has a bound of its own. They are counted
 * before any is built. Past the bound every piece with a generator stands as one plain box, or a block of its own outline, from its own underside to its
 * own top (`t0Reach`), and one ledger row says how many and why. All of them, so that two pieces alike look alike
 * wherever the plan writes them. What stands beside them keeps clear of them as ever.
 */
import type { Assumption, Scene3D } from "../scene3d/types.js";
import { t0PartCount, t0Reach } from "./t0.js";

/** The most parts one model's furniture is built of: a count, never a time. */
export const MAX_FURNITURE_PARTS = 100_000;

/** The ledger row of a scene whose furniture is past `most` parts, a plain box being one; `undefined` within them. */
export function pastParts(scene: Scene3D, most = MAX_FURNITURE_PARTS): Assumption | undefined {
  const furniture = scene.levels.flatMap((l) => l.furniture);
  let parts = 0;
  for (const f of furniture) {
    parts += Math.max(1, t0PartCount(f) ?? 1);
    if (parts > most) break; // no need to count the rest
  }
  if (parts <= most) return undefined;
  // A piece that is a grey box anyway keeps its own reason.
  const pieces = furniture.filter((f) => t0Reach(f) !== null).length;
  if (pieces === 0) return undefined;
  return {
    kind: "furniture",
    field: "asset",
    value: { built: "greybox", pieces, reason: "the furniture's parts are past the limit for one model" },
    provenance: "default",
    rule: "furniture-parts-over-limit",
  };
}
