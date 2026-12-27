import type { Scene } from "../../src/scene.js";
import { textLines } from "../../src/text-layout.js";

const WIDE = "W".repeat(40);
/** Words too wide for any place the line of wall thicknesses may stand (card RM9.621). */
const NO_PLACE = ` sheet text { wall_thickness "${WIDE}" exterior "${WIDE}" interior "${WIDE}" }\n`;

/**
 * `src` with no place for the line of words that stands in for the thickness figures on a floor, so
 * the figures are drawn where they were before the line existed. Only words of the sheet are changed: the
 * building, its chains and every label are the plan's own.
 */
export const noLine = (src: string): string => src.replace(/^plan\b[^{]*\{/m, (head) => head + NO_PLACE);

/** The plan {@link noLine} was given. */
export const lined = (src: string): string => src.replace(NO_PLACE, "");

/** The rows of that line as drawn; none where the figures stayed. */
export function thicknessLine(scene: Scene): string[] {
  const line = scene.nodes.find((n) => n.layer === "dims" && n.marginInk);
  return line?.prim.t === "text" ? textLines(line.prim).map((l) => l.value) : [];
}
