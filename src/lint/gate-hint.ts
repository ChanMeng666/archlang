/** The hint for a gate drawn beside a fence and not on it (RM1.3e), shared by the rules that name closed ground. */

import type { StoreyGround } from "../analyze.js";
import { fmt0 } from "../num-format.js";

/** The most gates one hint names. */
const MOST = 3;

/** "move … onto the fence's line, " for each gate beside the closed grounds `ids` that stands off it, or "". */
export function moveGates(ground: StoreyGround, ids: ReadonlySet<string>): string {
  const off = [...new Set([...ids].flatMap((id) => ground.gatesOff(id)))];
  if (off.length === 0) return "";
  const named = off
    .slice(0, MOST)
    .map(
      ({ gate, mm }) =>
        `\`${gate.category}\` at (${fmt0(gate.at.x)},${fmt0(gate.at.y)}) (its back edge stands ${fmt0(mm)} mm off the line)`,
    )
    .join(", ");
  return `move the ${named} onto the fence, or `;
}
