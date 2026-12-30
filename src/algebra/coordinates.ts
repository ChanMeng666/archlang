/** Shared point and rectangle constructions in model coordinates. */
import type { Point } from "../ast.js";
import type { Expr } from "../expr.js";

/** Preserve literal axis directions and unevaluated dimension coordinates. */
export const pointAt = <T extends number | Expr>(x: T, y: T) => ({ x, y });
export const rectangle = (x: number, y: number, w: number, h: number) => ({ x, y, w, h });
export const distanceBetween = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
export const translated = (p: Point, direction: Point, distance: number): Point => ({
  x: p.x + direction.x * distance,
  y: p.y + direction.y * distance,
});
export const innerProduct = (a: Point, b: Point): number => a.x * b.x + a.y * b.y;
export const determinant = (a: Point, b: Point): number => a.x * b.y - a.y * b.x;
export const difference = (a: Point, b: Point): Point => ({ x: a.x - b.x, y: a.y - b.y });
export const midpointOf = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
