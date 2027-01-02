/**
 * The door widths a person still passes: what a hint may ask a door to become, so it never trades one
 * warning for `W_DOOR_CLEARANCE` or `W_PATH_TOO_NARROW`. Read by the door, stair and circulation rules.
 */

import { DEFAULT_CLEAR_ALLOWANCE_MM } from "../analyze.js";
import { connectorClearWidth } from "../analyze/access-graph.js";
import { activeLeafWidth } from "../analyze/connector-checks.js";
import type { LintContext } from "./context.js";

/** Would a `sliding` door in a doorway this wide still let a person through its one open half? */
export const slidesClear = (width: number, rules: LintContext["rules"]): boolean =>
  activeLeafWidth({ width, doorKind: "sliding" }) >= passableDoorWidthMm(rules);

/**
 * The narrowest whole-mm door width the active ruleset passes: it raises neither
 * `W_DOOR_CLEARANCE` (nominal width under `minDoorWidthMm`) nor, as a route's pinch,
 * `W_PATH_TOO_NARROW` (clear width under `minPathClearWidthMm`). The clear width comes from
 * {@link connectorClearWidth} with the allowance the lint's access graph uses, the one
 * deduction every circulation bottleneck is measured with, so the narrowing hint can never
 * trade `W_SWING_OBSTRUCTED` for either. (Default ruleset: 760 mm; `accessibility-advisory`:
 * 960 mm.) Clear width grows with the nominal one, so the upward scan ends.
 */
export function passableDoorWidthMm(rules: LintContext["rules"]): number {
  const passes = (w: number): boolean =>
    w >= rules.minDoorWidthMm &&
    connectorClearWidth("door", w, DEFAULT_CLEAR_ALLOWANCE_MM) >= rules.minPathClearWidthMm;
  let w = Math.max(1, Math.ceil(rules.minDoorWidthMm));
  while (!passes(w)) w++;
  return w;
}
