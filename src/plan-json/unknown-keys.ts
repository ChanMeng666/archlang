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
import { DOOR_KIND_CLAUSES, type DoorKind, WINDOW_KIND_HINGED, type WindowKind } from "../grammar/tokens.js";
import { KEY_MAX, printed, type Validator } from "./from-json.js";
import { PLAN_JSON_SCHEMA } from "./schema.js";

/** The most keys named, one line each however many rows repeat the key; one more line counts the rest. */
export const UNKNOWN_KEY_LINES = 20;

/** The parts of a JSON Schema node this reads. */
interface Shape {
  type?: string;
  description?: string;
  additionalProperties?: unknown;
  properties?: Record<string, Shape>;
  required?: readonly string[];
  items?: Shape;
  oneOf?: readonly Shape[];
  anyOf?: readonly Shape[];
  $ref?: string;
}

/**
 * Words that are not misspellings of the key they stand for, by the array (or `plan`, the root) they
 * are written in: `[the key it stands for, how to write it when the key alone does not say]`. Following a
 * hint must leave a plan that compiles and says what was written, so {@link aliasOf} reads the row too.
 */
export const MEANT: Readonly<Record<string, Readonly<Record<string, readonly [key: string, text?: string]>>>> = {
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
    type: ["kind"], // of a door or a window, once `kind` is there: `aliasOf`
    side: ["hinge"], // or `slide`, by the kind: `sideOf`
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

const nil = (v: unknown): boolean => v === undefined || v === null;

/** Produced by `planToJson` and ignored on input, by the schema's own words: read past, never offered. */
const outputOnly = (s: Shape): boolean => s.description?.startsWith("Output-only") ?? false;

/** Treat a null optional property as absent. Follow only the schema's bounded depth, leaving
 * unknown data, required values and array entries (notably a straight edge's null arc) alone.
 * Copy only containers on a changed path, never edit the caller's document. */
export function omitNullOptions(json: unknown): unknown {
  const root = PLAN_JSON_SCHEMA as unknown as Shape;
  const visit = (value: unknown, schema: Shape): unknown => {
    if (typeof value !== "object" || value === null) return value;
    const shape = schema.$ref ? root.properties![schema.$ref.slice("#/properties/".length)]! : schema;
    if (outputOnly(shape)) return value;
    if (Array.isArray(value)) {
      if (!shape.items) return value;
      let copy: unknown[] | undefined;
      for (let i = 0; i < value.length; i++) {
        // A hole, which `forEach` steps over, is refused as the `null` JSON writes for it, and the list
        // is read no further. A room's `arcs` may hold `null`, and read a hole as one already.
        if (!(i in value) && !shape.items.anyOf?.some((s) => s.type === "null"))
          return [...(copy ?? value).slice(0, i), null];
        const next = visit(value[i], shape.items);
        if (next !== value[i]) {
          copy ??= value.slice();
          copy[i] = next;
        }
      }
      return copy ?? value;
    }
    if (!isObj(value)) return value;
    const object = shape.properties ? shape : (shape.oneOf ?? shape.anyOf)?.find((s) => s.properties);
    const props = object?.properties;
    if (!object || !props) return value;
    let copy: Record<string, unknown> | undefined;
    for (const key of Object.keys(value)) {
      if (!Object.hasOwn(props, key)) continue;
      const v = value[key];
      if (v === null && !object.required?.includes(key)) {
        copy ??= { ...value };
        delete copy[key];
      } else if (typeof v === "object" && v !== null) {
        const next = visit(v, props[key]!);
        if (next !== v) {
          copy ??= { ...value };
          copy[key] = next;
        }
      }
    }
    return copy ?? value;
  };
  return visit(json, root);
}

/** The words whose hint stands though the key they lead to is written: the two sides of a rectangle go together. */
const STANDS: ReadonlySet<string> = new Set(["size", "depth"]);

/** A list or an object, which can take more than it has. A component's row arrays are a `$ref` to the root's. */
const holdsMore = (s: Shape): boolean => s.$ref !== undefined || s.type === "array" || s.type === "object";

/** Whether `row` already has a value at `to` that a rename would replace. */
const taken = (row: Record<string, unknown>, to: string, props: Record<string, Shape>): boolean =>
  Object.hasOwn(row, to) && !holdsMore(props[to]!);

/** The clause a `side` is of, by what the opening is: a leaf hangs on one, a panel slides to one; "" where neither does. */
function sideOf(row: Record<string, unknown>): string {
  const word = (table: object, v: unknown): boolean => typeof v === "string" && Object.hasOwn(table, v);
  // Apply the proposed `type` rename first: it supplies the opening kind, or the subtype if `kind` is there.
  const hasKind = Object.hasOwn(row, "kind");
  const kind = hasKind ? row.kind : row.type;
  const written = kind === "window" ? row.window_kind : row.door_kind;
  const sort = written ?? (hasKind ? row.type : undefined);
  if (kind === "window") return word(WINDOW_KIND_HINGED, sort) && WINDOW_KIND_HINGED[sort as WindowKind] ? "hinge" : "";
  if (kind !== undefined && kind !== "door") return "";
  const takes = DOOR_KIND_CLAUSES[word(DOOR_KIND_CLAUSES, sort) ? (sort as DoorKind) : "hinged"];
  return takes.hinge ? "hinge" : takes.slide ? "slide" : "";
}

/** What a word of {@link MEANT} leads to in this `row`; undefined when `key` is no such word, "" when nothing fits. */
function aliasOf(
  key: string,
  family: string,
  row: Record<string, unknown>,
): readonly [to: string, text?: string] | undefined {
  const words = MEANT[family];
  if (!words || !Object.hasOwn(words, key)) return undefined;
  if (family === "openings" && key === "side") return [sideOf(row)];
  // `kind` says door, window or cased opening. Once it is there, `type` is which kind of door or window.
  if (family === "openings" && key === "type" && Object.hasOwn(row, "kind")) {
    if (row.type === row.kind) return [""];
    return [row.kind === "door" ? "door_kind" : row.kind === "window" ? "window_kind" : ""];
  }
  return words[key];
}

/**
 * Push one `W_JSON_UNKNOWN_KEY` per unknown key of each kind of row to `val`, in document order. A key
 * the validator already refused at that path is not said twice. A row marked `instance` is not read at
 * all (it is made again from its component), nor is anything output-only, so neither is walked.
 */
export function noteUnknownKeys(json: unknown, val: Validator): void {
  const root = PLAN_JSON_SCHEMA as unknown as Shape;
  const found: Array<{ path: string; note: string; more: number }> = [];
  /** The lines so far by the row shape they were found in, then by hint and key: a hint is for rows alike. */
  const seen = new Map<Shape, Map<string, { more: number }>>();
  /** The near spelling of each key searched for: one search a key, and only while there is a line to print. */
  const near = new Map<Shape, Map<string, string>>();
  /** The keys that got no line, by shape: each counts once, however many rows repeat it. */
  const unlisted = new Map<Shape, Set<string>>();
  const at = <V>(m: Map<Shape, V>, shape: Shape, make: () => V): V => {
    const has = m.get(shape) ?? make();
    m.set(shape, has);
    return has;
  };

  const note = (shape: Shape, family: string, key: string, path: string, row: Record<string, unknown>): void => {
    const props = shape.properties!;
    const full = found.length >= UNKNOWN_KEY_LINES;
    let aim = key.length > KEY_MAX ? ([""] as const) : aliasOf(key, family, row);
    if (!aim) {
      const words = at(near, shape, () => new Map<string, string>());
      let word = words.get(key);
      if (word === undefined && !full) {
        const candidates = Object.keys(props).filter((k) => !outputOnly(props[k]!));
        word = spelling(key, candidates)?.word ?? "";
        words.set(key, word);
      }
      aim = [word ?? ""];
    }
    const [to, text] = aim;
    const hint =
      !Object.hasOwn(props, to) || (taken(row, to, props) && !STANDS.has(key))
        ? ""
        : `; did you mean ${text ?? `\`${to}\``}?`;
    const lines = at(seen, shape, () => new Map<string, { more: number }>());
    const line = lines.get(`${hint}\0${key}`);
    if (line) line.more++;
    else if (full) at(unlisted, shape, () => new Set<string>()).add(key);
    else {
      const first = { path: `${path}/${printed(key)}`, note: hint, more: 0 };
      lines.set(`${hint}\0${key}`, first);
      found.push(first);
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
      const known = Object.hasOwn(props, key) && !(family === "furniture" && key === "depth" && nil(value.back));
      if (known) visit(value[key], props[key]!, key === "body" ? "plan" : key, `${path}/${key}`);
      // `$schema` is how an editor finds the schema of a JSON file: it says nothing about the plan.
      else if (!val.refused.has(`${path}/${key}`) && !(path === "" && key === "$schema"))
        note(shape, family, key, path, value);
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
  let uncounted = 0;
  for (const keys of unlisted.values()) uncounted += keys.size;
  if (uncounted > 0)
    val.push(warn(`plan JSON : ${uncounted} more unknown key${uncounted === 1 ? "" : "s"}, ignored and not listed`));
}
