/** What to do about ground closed off from the street (RM1.3e), shared by the rules whose hints name it. */

import type { StoreyGround } from "../analyze.js";
import { groundName, MIN_GAP_MM } from "../analyze/ground-walk.js";
import { fmt0 } from "../num-format.js";

/** The most gates one hint names. */
const MOST = 3;

/** "move … onto the fence", for the gates beside the closed grounds `keys` that stand off the fence. */
function moveGates(ground: StoreyGround, keys: ReadonlySet<string>): string[] {
  const off = [...new Set([...keys].flatMap((key) => ground.gatesOff(key)))];
  if (off.length === 0) return [];
  const named = off
    .slice(0, MOST)
    .map(
      ({ gate, mm }) =>
        `\`${gate.category}\` at (${fmt0(gate.at.x)},${fmt0(gate.at.y)}) (its back edge stands ${fmt0(mm)} mm off the line)`,
    )
    .join(", ");
  return [`move the ${named} onto the fence`];
}

/**
 * How to open the closed grounds `keys`, by what stands between them and the street or path: a fence
 * takes a gap or a gate, a garden wall a gap, a door or an opening (a gate in it opens nothing), water a
 * deck. `null` where the building alone shuts them in, so no way is left but another door, and for a court
 * ({@link StoreyGround.courts}), whose callers say {@link openCourt} instead.
 */
export function openGround(ground: StoreyGround, keys: ReadonlySet<string>): string | null {
  if (ground.courts) return null;
  const read = [...keys].map((key) => ground.shutBy(key));
  const any = (k: "fence" | "wall" | "water" | "behind"): boolean => read.some((s) => s?.[k]);
  // Past the work cap for hints nothing says what stands there: name all it can be.
  const all = read.some((s) => s === undefined);
  const gap = `leave a gap of at least ${MIN_GAP_MM} mm`;
  const ways = [
    ...moveGates(ground, keys),
    ...(any("fence") || all ? [`${gap} in the fence, or stand a \`garden_gate\` on it`] : []),
    ...(any("wall") || all
      ? [`${gap} in the garden wall, or put a \`door\` or an \`opening\` in it${acrossWater(ground)}`]
      : []),
    ...(any("water") || all ? ["lay a `deck` across the water"] : []),
  ];
  if (ways.length > 0) return `on the side the street or path is on, ${ways.join("; or ")}`;
  return any("behind")
    ? "it lies behind other ground that is shut off too, so open the way through both, out to the street or path"
    : null;
}

/** For a storey with a gate onto water, which opens nothing as it stands (RM9.777). */
const acrossWater = (ground: StoreyGround): string =>
  ground.wetGate ? " where no water lies past it, or lay a `deck` across the water at the gate there is" : "";

/** What opens a walled court, where a wall of it can be opened: a gap, a door and an opening each do. */
export const openCourt = (ground: StoreyGround): string =>
  `if a garden wall stands between it and the outside, put a \`door\` or an \`opening\` in that wall${acrossWater(ground)}`;

/** What a door opens onto, for the closed ground `key`: "the closed ground of `lawn`", "the courtyard `court`". */
export function closedGroundWords(ground: StoreyGround, key: string, quote: (id: string) => string): string {
  const name = groundName(key);
  if (!ground.courts && !ground.wetCourt(key)) return `the closed ground of ${quote(name)}`;
  return name.startsWith("@") ? "a courtyard" : `the courtyard ${quote(name)}`;
}
