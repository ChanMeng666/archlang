/** Witnesses for the release gate's JSON Schema comparisons, independent of npm and dist/. */
import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";
import { expect, it } from "vitest";
// @ts-expect-error — the release script has no declarations.
import { compareJsonSchemas, compareMcpTools, formatFinding } from "../scripts/compat-check.mjs";

const str = { type: "string" };
const ajv = new Ajv2020({ strict: false });
const diff = (before: object, after: object): string[] =>
  compareJsonSchemas(before, after, { surface: "plan-schema", name: "test" }).map(formatFinding);

/** One document proves both the break and the strict widening in the reverse direction. */
function rejects(before: object, after: object, witness: unknown) {
  expect(ajv.validate(before, witness)).toBe(true);
  expect(ajv.validate(after, witness)).toBe(false);
}

function tightening(before: object, after: object, witness: unknown, path: string) {
  rejects(before, after, witness);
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
  rejects({}, { anyOf: [a, b] }, {});
  expect(diff({}, { anyOf: [a, b] })).toEqual([expect.stringContaining("/anyOf")]);
  expect(diff({ anyOf: [a, b] }, {})).toEqual([expect.stringContaining("removed anyOf")]);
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
  tightening({}, { dependentSchemas: { a: { not: { required: ["b"] } } } }, { a: 1, b: 2 }, "cannot prove");
});

it("keeps type restrictions when a union replaces a type or a type replaces a union", () => {
  const union = { anyOf: [str, { type: "number" }] };
  rejects(union, str, 42);
  expect(diff(union, str)).toEqual([expect.stringContaining("type"), expect.stringContaining("removed anyOf")]);
  expect(diff(str, union)).toEqual([]);
  for (const [wrap, witness, path] of [
    [(s: object | true) => ({ items: s }), [1], "/items/anyOf"],
    [(s: object | true) => ({ properties: { item: s } }), { item: 1 }, "/item/anyOf"],
  ] as const) {
    const choice = wrap({ anyOf: [str] });
    rejects(wrap(true), choice, witness);
    expect(diff(wrap(true), choice)).toEqual([expect.stringContaining(path)]);
    expect(diff(choice, wrap(true))).toEqual([expect.stringContaining(`removed anyOf: test ${path}`)]);
  }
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

it.each(["oneOf", "allOf", "$ref", "not"])("reports replacing the room anyOf with %s", (key) => {
  // Isolate the shape rule from the unrelated exclusion on floor finishes.
  const plan = JSON.parse(readFileSync("schemas/plan.schema.json", "utf8"));
  const { type, properties, anyOf } = plan.properties.rooms.items;
  const room = { type, properties };
  const schema = (items: object) => ({
    $defs: { polygon: anyOf[1] },
    properties: { rooms: { type: "array", items } },
  });
  const replacement = key === "$ref" ? "#/$defs/polygon" : key === "not" ? anyOf[0] : anyOf;
  const before = schema({ ...room, anyOf });
  const after = schema({ ...room, [key]: replacement });
  const rect = { x: 0, y: 0, width: 4, height: 3 };
  const polygon = [
    { x: 0, y: 0 },
    { x: 4, y: 0 },
    { x: 0, y: 3 },
  ];
  rejects(before, after, { rooms: [key === "oneOf" ? { ...rect, polygon } : rect] });
  expect(diff(before, after)).toEqual([
    expect.stringContaining(`changed ${key}: test /rooms/items`),
    expect.stringContaining("removed anyOf: test /rooms/items/anyOf"),
  ]);
});

it.each([
  ["changed pattern", { pattern: "^a$" }, { pattern: "^a(?:b)?$" }, "ab"],
  ["removed anyOf", { anyOf: [str] }, {}, 1],
  ["changed type", str, { anyOf: [str, { type: "number" }] }, 1],
  ["removed property", { anyOf: [{ properties: { a: str } }] }, { anyOf: [{ properties: {} }] }, { a: 1 }],
] as const)("keeps the MCP output check for %s", (kind, before, after, witness) => {
  rejects(after, before, witness);
  const tool = (value: object) => ({ draw: { inputSchema: {}, outputSchema: { properties: { value } } } });
  const findings = compareMcpTools(tool(before), tool(after)).map(formatFinding);
  expect(findings).toEqual([expect.stringContaining(`${kind}: draw /outputSchema/value`)]);
});

it("retains the published MCP output branch count even for a redundant branch", () => {
  const tool = (anyOf: object[]) => ({ draw: { inputSchema: {}, outputSchema: { anyOf } } });
  expect(compareMcpTools(tool([str, str]), tool([str])).map(formatFinding)).toEqual([
    expect.stringContaining("fewer anyOf branches: draw /outputSchema"),
  ]);
});

it("still accepts wider MCP inputs and additive output fields in an existing branch", () => {
  const before = { inputSchema: { pattern: "^a$" }, outputSchema: { anyOf: [{ properties: { value: str } }] } };
  const after = {
    inputSchema: { pattern: "^a(?:b)?$" },
    outputSchema: { anyOf: [{ properties: { value: str, extra: str } }] },
  };
  expect(compareMcpTools({ draw: before }, { draw: after })).toEqual([]);
});

it.each([
  ["if", { if: { type: "string" }, else: false }, { if: { type: "number" }, else: false }, "a"],
  ["not", {}, { not: str }, "a"],
  ["not", { not: { minimum: 2 } }, { not: { minimum: 1 } }, 1],
  ["allOf", {}, { allOf: [str] }, 1],
  ["oneOf", {}, { oneOf: [str] }, 1],
  ["$ref", { $defs: { s: str } }, { $defs: { s: str }, $ref: "#/$defs/s" }, 1],
  ["const", { enum: [1, 2] }, { const: 1 }, 2],
  ["items", {}, { items: false }, [1]],
  ["uniqueItems", {}, { uniqueItems: true }, [1, 1]],
] as const)("names the changed %s constraint", (key, before, after, witness) => {
  rejects(before, after, witness);
  expect(diff(before, after)).toEqual([expect.stringContaining(`changed ${key}: test /`)]);
  expect(diff(after, structuredClone(after))).toEqual([]);
});

it.each(["then", "else"])("names the changed %s branch", (key) => {
  const before = { if: str };
  const after = { ...before, [key]: false };
  rejects(before, after, key === "then" ? "a" : 1);
  expect(diff(before, after)).toEqual([expect.stringContaining(`changed ${key}: test /`)]);
});
