/**
 * What the core itself asks of a plugin's resolved element: whether a `column` has the built-in's
 * rectangle, and the value tests that reads. The full check of a plugin's result
 * (`E_PLUGIN_SHAPE`) is `plugin-shape-check.ts`, which no drawing without plugins reads (card RM9.598).
 */

export const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
export const isPoint = (v: unknown): boolean => isObject(v) && typeof v.x === "number" && typeof v.y === "number";
export const isSize = (v: unknown): boolean => isObject(v) && typeof v.w === "number" && typeof v.h === "number";

/** Has this resolved column the built-in's rectangle? Not when a plugin that measures and draws its
 *  own (a round one) resolved it to another shape: that column has no box any fact can read. */
export const hasColumnBox = (c: { at?: unknown; size?: unknown }): boolean => isPoint(c.at) && isSize(c.size);
