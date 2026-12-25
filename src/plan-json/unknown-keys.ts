/**
 * The keys of a Plan JSON document that no reader knows (card RM9.548): each is named by
 * `W_JSON_UNKNOWN_KEY`, with the key that was most likely meant, and is ignored as it always was.
 *
 * Invariant: what counts as known is read off {@link PLAN_JSON_SCHEMA}, never retyped. One visit per
 * value the schema describes, no deeper than the schema; at most {@link UNKNOWN_KEY_LINES} lines and
 * one that counts the rest, so the spelling search runs a bounded number of times on short names. It
 * charges nothing to the step meter, as the validator it follows does.
 */

import type { Diagnostic } from "../diagnostics.js";
import { spelling } from "../expr.js";
import type { Validator } from "./from-json.js";
import { PLAN_JSON_SCHEMA } from "./schema.js";

/** The most keys named, one line each however many rows repeat the key; one more line counts the rest. */
export const UNKNOWN_KEY_LINES = 20;

/** The longest key quoted or searched for a near spelling: no key of the schema is half as long. */
const KEY_MAX = 60;

/** The parts of a JSON Schema node this reads. */
interface Shape {
  type?: string;
  description?: string;
  additionalProperties?: unknown;
  properties?: Record<string, Shape>;
  items?: Shape;
  oneOf?: readonly Shape[];
  anyOf?: readonly Shape[];
  $ref?: string;
}

/**
 * Words that are not misspellings of the key they stand for, by the array (or `plan`, the root) they
 * are written in: `[the key it stands for, how to write it when the key alone does not say]`.
 */
const MEANT: Readonly<Record<string, Readonly<Record<string, readonly [key: string, text?: string]>>>> = {
  plan: {
    door: ["openings", '`openings`, each door a row with `"kind": "door"`'],
    doors: ["openings", '`openings`, each door a row with `"kind": "door"`'],
    window: ["openings", '`openings`, each window a row with `"kind": "window"`'],
    windows: ["openings", '`openings`, each window a row with `"kind": "window"`'],
    name: ["plan"],
    fixtures: ["furniture"],
    dimensions: ["dims"],
  },
  rooms: {
    name: ["label"],
    title: ["label"],
    type: ["room_type"],
    kind: ["room_type"],
    points: ["polygon"],
    at: ["x", "`x` and `y`"],
    position: ["x", "`x` and `y`"],
    size: ["width", "`width` and `height`"],
    w: ["width"],
    h: ["height"],
    depth: ["height"],
  },
  walls: {
    from: ["points"],
    to: ["points"],
    start: ["points"],
    end: ["points"],
    type: ["category"],
    kind: ["category"],
    width: ["thickness"],
    thick: ["thickness"],
  },
  openings: {
    type: ["kind"],
    at: ["on", "`on` with `wall` and `at`, or `x` and `y`"],
    position: ["on", "`on` with `wall` and `at`, or `x` and `y`"],
    between: ["relation", "`relation` with `between` and `at`"],
    edge: ["relation", "`relation` with `edge` and `at`"],
    w: ["width"],
  },
  furniture: {
    type: ["category"],
    kind: ["category"],
    name: ["label"],
    at: ["x", "`x` and `y`"],
    position: ["x", "`x` and `y`"],
    size: ["width", "`width` and `height`"],
    w: ["width"],
    h: ["height"],
    depth: ["height"],
    rotation: ["rotate"],
  },
  dims: { start: ["from"], end: ["to"], label: ["text"] },
  columns: {
    at: ["x", "`x` and `y`"],
    size: ["width", "`width` and `height`"],
    w: ["width"],
    h: ["height"],
    depth: ["height"],
  },
  outdoor: { type: ["kind"], name: ["label"], points: ["polygon"], w: ["width"], h: ["height"], depth: ["height"] },
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Produced by `planToJson` and ignored on input, by the schema's own words: read past, never offered. */
const outputOnly = (s: Shape): boolean => s.description?.startsWith("Output-only") ?? false;

/** What `key` was most likely meant to be, as the message says it; "" when nothing is near. */
function meant(key: string, family: string, props: Record<string, Shape>): string {
  if (key.length > KEY_MAX) return "";
  const words = MEANT[family];
  const row = words && Object.hasOwn(words, key) ? words[key] : undefined;
  if (row && Object.hasOwn(props, row[0])) return `; did you mean ${row[1] ?? `\`${row[0]}\``}?`;
  const near = spelling(
    key,
    Object.keys(props).filter((k) => !outputOnly(props[k]!)),
  );
  return near ? `; did you mean \`${near.word}\`?` : "";
}

/** `key` as one step of a printed path: escaped so it stays on one line, and cut when long. */
const printed = (key: string): string =>
  JSON.stringify(key.length > KEY_MAX ? `${key.slice(0, KEY_MAX)}…` : key).slice(1, -1);

/**
 * Push one `W_JSON_UNKNOWN_KEY` per unknown key of each kind of row to `val`, in document order. A key
 * the validator already refused at that path is not said twice. A row marked `instance` is not read at
 * all (it is made again from its component), nor is anything output-only, so neither is walked.
 */
export function noteUnknownKeys(json: unknown, val: Validator): void {
  const root = PLAN_JSON_SCHEMA as unknown as Shape;
  const found: Array<{ path: string; note: string; more: number }> = [];
  /** The lines so far by the row shape they were found in, then by key. */
  const seen = new Map<Shape, Map<string, { more: number }>>();
  let uncounted = 0;

  const note = (shape: Shape, family: string, key: string, path: string): void => {
    const keys = seen.get(shape) ?? new Map<string, { more: number }>();
    seen.set(shape, keys);
    const line = keys.get(key);
    if (line) line.more++;
    else if (found.length >= UNKNOWN_KEY_LINES) uncounted++;
    else {
      const row = { path: `${path}/${printed(key)}`, note: meant(key, family, shape.properties!), more: 0 };
      keys.set(key, row);
      found.push(row);
    }
  };

  const visit = (value: unknown, schema: Shape, family: string, path: string): void => {
    let shape = schema;
    if (shape.$ref) shape = root.properties![shape.$ref.slice("#/properties/".length)]!;
    if (outputOnly(shape)) return;
    if (Array.isArray(value)) {
      if (shape.items) for (let i = 0; i < value.length; i++) visit(value[i], shape.items, family, `${path}/${i}`);
      return;
    }
    if (!isObj(value)) return;
    if (!shape.properties) shape = (shape.oneOf ?? shape.anyOf)?.find((s) => s.properties) ?? shape;
    const props = shape.properties;
    if (!props || (Object.hasOwn(props, "instance") && value.instance !== undefined)) return;
    for (const key of Object.keys(value)) {
      // A component's `body` has the root's own row arrays, so the root's words are its words.
      if (Object.hasOwn(props, key)) visit(value[key], props[key]!, key === "body" ? "plan" : key, `${path}/${key}`);
      // `$schema` is how an editor finds the schema of a JSON file: it says nothing about the plan.
      else if (!val.refused.has(`${path}/${key}`) && !(path === "" && key === "$schema"))
        note(shape, family, key, path);
    }
  };
  visit(json, root, "plan", "");

  const warn = (message: string): Diagnostic => ({ severity: "warning", message, code: "W_JSON_UNKNOWN_KEY" });
  for (const { path, note: hint, more } of found)
    val.push(
      warn(
        `plan JSON ${path}: unknown key, ignored${more > 0 ? ` (and on ${more} more row${more === 1 ? "" : "s"})` : ""}${hint}`,
      ),
    );
  if (uncounted > 0)
    val.push(warn(`plan JSON : ${uncounted} more unknown key${uncounted === 1 ? "" : "s"}, ignored and not listed`));
}
