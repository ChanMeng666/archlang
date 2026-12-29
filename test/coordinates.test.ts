/** Drawing geometry must preserve the coordinates and evaluation order consumed by each backend. */
import { expect, it } from "vitest";
import {
  determinant,
  difference,
  distanceBetween,
  innerProduct,
  midpointOf,
  pointAt,
  rectangle,
  translated,
} from "../src/geometry/coordinates.js";

it("constructs points and boxes in drawing order, including signed zero", () => {
  expect(Object.is(pointAt(-0, 3).x, -0)).toBe(true);
  expect(JSON.stringify(rectangle(2, -3, 4, 0))).toBe('{"x":2,"y":-3,"w":4,"h":0}');
});

it("retains signed directions, lengths and the order of a translated point", () => {
  const a = { x: 1, y: 2 };
  const b = { x: -2, y: 6 };
  expect(distanceBetween(a, b)).toBe(5);
  expect(difference(a, b)).toEqual({ x: 3, y: -4 });
  expect(midpointOf(a, b)).toEqual({ x: -0.5, y: 4 });
  expect(innerProduct(a, b)).toBe(10);
  expect(determinant(a, b)).toBe(10);
  expect(determinant(b, a)).toBe(-10);
  expect(translated(a, b, -0.5)).toEqual({ x: 2, y: -1 });
  // Scaling first rounds the product to 1 in binary64.
  expect(translated({ x: -1, y: 0 }, { x: 0.1, y: -0.5 }, 10)).toEqual({ x: 0, y: -5 });
});
