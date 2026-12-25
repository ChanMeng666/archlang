/**
 * What the DXF export reads of a material's hatch.
 * Apart because the playground takes whole files (`src/compile-path.ts`, `src/describe-path.ts`), and no first render reads this.
 */
import { type HatchSpec, hairline, META } from "../hatches.js";

/** The hairline pen the ground and floor patterns stroke with, from the drawing's `thin` pen. */
export const hatchHairlineMm = hairline;

/** Predefined DXF HATCH pattern name for a material (assumed known). */
export function dxfPatternName(material: string): string {
  return META[material]!.dxfPattern;
}

/** Whether a material is a solid (unpatterned) fill — drives the DXF solid flag. */
export function isSolidFill(material: string): boolean {
  return material === "none";
}

/**
 * The repeat of a hatch spec's pattern at hatch module `gap`, in drawing units: the very product
 * its SVG builder draws its tile (or board pitch) with, `gap * period * scale`, in that order.
 */
export function hatchPeriodMm(spec: Pick<HatchSpec, "material" | "scale">, gap: number): number {
  return gap * META[spec.material]!.period * spec.scale;
}

/** The width a material's pattern lines are drawn with, from the drawing's `thin` pen ({@link HatchMeta.pen}). */
export function hatchPenMm(material: string, thin: number): number {
  return META[material]!.pen(thin);
}
