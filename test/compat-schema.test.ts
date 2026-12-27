/** Witnesses for the release gate's JSON Schema comparisons, independent of npm and dist/. */
import Ajv2020 from "ajv/dist/2020.js";
import { expect, it } from "vitest";
// @ts-expect-error — the release script has no declarations.
import { compareJsonSchemas, formatFinding } from "../scripts/compat-check.mjs";

const ajv = new Ajv2020({ strict: false });
const diff = (before: object, after: object): string[] =>
  compareJsonSchemas(before, after, { surface: "plan-schema", name: "test" }).map(formatFinding);

/** One document proves both the break and the strict widening in the reverse direction. */
function tightening(before: object, after: object, witness: unknown, path: string) {
  expect(ajv.validate(before, witness)).toBe(true);
  expect(ajv.validate(after, witness)).toBe(false);
  expect(diff(before, after)).toEqual([expect.stringContaining(path)]);
  expect(diff(after, before)).toEqual([]);
}

it("checks dependentRequired per trigger, including a new trigger and an added dependent", () => {
  const first = { dependentRequired: { a: ["b"] } };
  tightening({}, first, { a: 0 }, "/dependentRequired/a/b");
  tightening(first, { dependentRequired: { a: ["c", "b"] } }, { a: 0, b: 0 }, "/dependentRequired/a/c");
  expect(diff({ required: ["b"] }, { required: ["b"], ...first })).toEqual([]);
});

it("checks the schema applied to the whole object when the trigger is present", () => {
  const first = { dependentSchemas: { a: { required: ["b"] } } };
  tightening({}, first, { a: 0 }, "/dependentSchemas/a");
  const bound = (minimum: number) => ({ dependentSchemas: { a: { properties: { b: { minimum } } } } });
  tightening(bound(1), bound(2), { a: 0, b: 1 }, "/dependentSchemas/a");
  tightening(first, { dependentSchemas: { a: false } }, { a: 0, b: 1 }, "/dependentSchemas/a");
  expect(diff({}, { dependentSchemas: { a: true } })).toEqual([]);
  expect(diff({}, { dependentSchemas: { a: { required: ["a"] } } })).toEqual([]);
});

it("a dependency on a previously forbidden key cannot affect an old document", () => {
  const old = { properties: { a: {} }, additionalProperties: false };
  const next = {
    ...old,
    properties: { a: {}, b: {} },
    dependentRequired: { b: ["a"] },
    dependentSchemas: { b: false },
  };
  expect(diff(old, next)).toEqual([]);
  tightening(
    { ...old, patternProperties: { "^b": {} } },
    { ...old, patternProperties: { "^b": {} }, dependentRequired: { b: ["a"] } },
    { b: 1 },
    "/dependentRequired/b/a",
  );
});

it("a new anyOf must cover old inputs, regardless of branch order", () => {
  const a = { required: ["a"] };
  const b = { required: ["b"] };
  tightening({}, { anyOf: [a, b] }, {}, "/anyOf");
  tightening({ anyOf: [a, b] }, { anyOf: [b] }, { a: 1 }, "/anyOf");
  expect(diff(a, { anyOf: [b, a] })).toEqual([]);
  expect(diff({ anyOf: [a, b] }, { anyOf: [b, a] })).toEqual([]);
  expect(diff({}, { anyOf: [false, {}] })).toEqual([]);
  tightening({ anyOf: [true] }, { anyOf: [false] }, 1, "/anyOf");
});

it("recognises optional decimal parts on either side of a ratio without accepting a required one", () => {
  const ratio = (pattern: RegExp) => ({ properties: { scale: { type: "string", pattern: pattern.source } } });
  const whole = ratio(/^\d+:\d+$/);
  const decimal = ratio(/^\d+(?:\.\d+)?:\d+(?:\.\d+)?$/);
  tightening(decimal, whole, { scale: "1.5:75.75" }, "/scale");
  const half = ratio(/^\d+:\d+(?:\.\d+)?$/);
  tightening(half, whole, { scale: "1:50.5" }, "/scale");
  tightening(decimal, half, { scale: "1.5:75" }, "/scale");
  expect(diff(whole, ratio(/^\d+:\d+\.\d+$/))).toEqual([expect.stringContaining("changed pattern")]);
});

it("explains uncertain changes instead of assuming that they widen", () => {
  const old = { pattern: "^(?!ab)" };
  const next = { pattern: "^(?!a(?:b)?)" };
  expect(ajv.validate(old, "a")).toBe(true);
  expect(ajv.validate(next, "a")).toBe(false);
  expect(diff(old, next)).toEqual([expect.stringContaining("cannot prove")]);
  expect(diff({}, { anyOf: [{ not: { const: 3 } }] })).toEqual([expect.stringContaining("cannot prove")]);
  expect(diff({}, { dependentSchemas: { a: { if: { required: ["b"] }, then: false } } })).toEqual([
    expect.stringContaining("cannot prove"),
  ]);
});

it("keeps type restrictions when a union replaces a type or a type replaces a union", () => {
  const str = { type: "string" };
  const union = { anyOf: [str, { type: "number" }] };
  tightening(union, str, 42, "type");
  tightening({ items: true }, { items: { anyOf: [str] } }, [1], "/items/anyOf");
  tightening({ properties: { item: true } }, { properties: { item: { anyOf: [str] } } }, { item: 1 }, "/item/anyOf");
});

it("a wider pattern under not, oneOf or a capped contains can take inputs away", () => {
  const a = { pattern: "^a$" };
  const ab = { pattern: "^a(?:b)?$" };
  for (const [nest, witness] of [
    [(s: object) => ({ not: s }), "ab"],
    [(s: object) => ({ oneOf: [s, { const: "ab" }] }), "ab"],
    [(s: object) => ({ contains: s, maxContains: 1 }), ["a", "ab"]],
  ] as const) {
    expect(ajv.validate(nest(a), witness)).toBe(true);
    expect(ajv.validate(nest(ab), witness)).toBe(false);
    expect(diff(nest(a), nest(ab))).toEqual([expect.stringContaining("cannot prove")]);
  }
});
