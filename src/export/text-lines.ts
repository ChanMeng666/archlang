/** The lines of a text as a file that places each line by itself draws them (`dxf.ts`, `pdf.ts`). */
import { pointAt } from "../algebra/coordinates.js";
import type { Point } from "../ast.js";
import { textLines } from "../text-layout.js";

/**
 * `textLines`, each at its own point on the sheet. That function stacks a wrapped text's lines unturned, as the
 * SVG wants them: one `transform` there turns them together. Here each line turns about its own point, so the
 * point is turned about the text's first (card RM9.950). An unturned text's lines are `textLines`' own.
 */
export function placedLines(prim: Parameters<typeof textLines>[0]): ReturnType<typeof textLines> {
  const lines = textLines(prim);
  if (!prim.rotate || !prim.block) return lines;
  const turn = (prim.rotate * Math.PI) / 180;
  const at = (p: Point): Point => {
    const across = p.y - prim.at.y;
    return pointAt(prim.at.x - Math.sin(turn) * across, prim.at.y + Math.cos(turn) * across);
  };
  return lines.map((l) => ({ ...l, at: at(l.at) }));
}
