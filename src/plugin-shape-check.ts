/**
 * The resolved shape a plugin's result must have when it names a built-in kind (RM9.287, RM-D331).
 *
 * A plugin's `resolve` (a new kind, or a built-in kind replaced: `pluginDefOf`) may return an
 * element whose `kind` is a built-in one. The core then reads that element as the built-in kind:
 * the resolver files a wall's `points` and a room's `size`, lint measures a piece's `size`, and the
 * built-in `bounds`/`measures` the plugin inherits read their own fields in the range and drawing
 * budget checks. A result missing one of those fields used to surface as a `TypeError` from deep
 * inside the core. It is now checked once, where resolution meets (`src/ir.ts`), and refused as
 * `E_PLUGIN_SHAPE`, a `Diagnostic` at the statement; the element is dropped, never thrown on.
 *
 * {@link PLUGIN_SHAPES} lists, per kind, the fields its resolved type (`src/ir/types.ts`) declares
 * required, each with the value test the core needs. `test/plugin-shape.test.ts` derives that set
 * from the types with the TypeScript checker and holds this table to it, so it is never retyped
 * out of step. Optional fields are not checked: the core guards them already.
 *
 * The fifteen kinds of {@link PLUGIN_SHAPES} (ruling RM-D331) are always checked. `column`, `dim`,
 * `route` and `roof_window` ({@link MEASURED_SHAPES}, RM9.311) are checked whole when the def that
 * measures the kind keeps the built-in `bounds`. A def with its own `bounds` may resolve a `column`
 * to another shape (a round one: `at` and `r`, no `size`; one resolved to its centre) and leave out a
 * route's kind: both are tested uses (`test/plugins.test.ts`, `test/transform-seam.test.ts`,
 * `test/lock-relabel.test.ts`) that stay accepted ({@link ALWAYS_READ}).
 *
 * An array field and a hosted opening's `host` are read to their entries' own fields (RM9.311): a
 * wall's `openings`, the walls, rows and openings a `walls` derived, a host's `a` and `b`. A
 * built-in `resolve` never meets this check: it runs on plugin results only, so the default output
 * cannot move.
 *
 * The resolver never imports this file: it takes {@link PLUGIN_CHECKS} as an argument, as it takes the
 * site keeps' reader (`src/resolve-full.ts`), so the playground's compile, which takes no plugins,
 * does not carry the tables (card RM9.598, `src/compile-path.ts`). `hasColumnBox` is in `plugin-shape.ts`.
 */

import { COMPASS_DIRECTIONS, FENCE_STYLES, OUTDOOR_KINDS, ROUTE_KINDS, VERTICAL_DIRS } from "./ast.js";
import { DOOR_ENUMS } from "./grammar/tokens.js";
import { KNOWN_MATERIALS } from "./hatches.js";
import type { Entry } from "./ir/expand.js";
import { thawed } from "./ir/side-tables.js";
import type { ResolvedElement } from "./ir/types.js";
import { isObject, isPoint, isSize } from "./plugin-shape.js";

type FieldType =
  | "number"
  | "string"
  | "boolean"
  | "point"
  | "points"
  | "size"
  | "strings"
  | "holes"
  | "walls"
  | "rows"
  | "openings"
  | "host"
  | "point-or-null";

/** A field type or the exact words the language admits for it. */
export type ShapeTest = FieldType | readonly string[];

/** A required field per checked built-in kind (`id` and `kind` included), with its value test. */
export const PLUGIN_SHAPES: Readonly<Record<string, Readonly<Record<string, ShapeTest>>>> = {
  wall: {
    id: "string",
    category: "string",
    thickness: "number",
    material: KNOWN_MATERIALS,
    hatchScale: "number",
    hatchAngle: "number",
    points: "points",
    closed: "boolean",
    height: "number",
    openings: "holes",
  },
  walls: {
    id: "string",
    exterior: "number",
    partition: "number",
    except: "strings",
    _derivedWalls: "walls",
    _derivedRows: "rows",
    _derivedOpenings: "openings",
  },
  room: { id: "string", at: "point", size: "size" },
  door: {
    id: "string",
    at: "point",
    width: "number",
    hinge: DOOR_ENUMS.hinge,
    swing: DOOR_ENUMS.swing,
    host: "host",
    head: "number",
  },
  window: { id: "string", at: "point", width: "number", host: "host", sill: "number", head: "number" },
  opening: { id: "string", at: "point", width: "number", host: "host", head: "number" },
  furniture: { id: "string", category: "string", at: "point", size: "size" },
  stair: { id: "string", at: "point", size: "size", dir: VERTICAL_DIRS, width: "number" },
  roof: { id: "string", ring: "points" },
  void: { id: "string", at: "point", size: "size" },
  outdoor: { id: "string", surface: OUTDOOR_KINDS, at: "point", size: "size" },
  fence: { id: "string", style: FENCE_STYLES, points: "points", closed: "boolean" },
  section: {
    id: "string",
    name: "string",
    from: "point",
    to: "point",
    look: COMPASS_DIRECTIONS,
    toward: "point-or-null",
  },
  elevator: { id: "string", at: "point", size: "size" },
  escalator: { id: "string", at: "point", size: "size", dir: VERTICAL_DIRS },
};

/**
 * The same for the four kinds RM9.311 added, asked in full where the built-in `bounds` measures them:
 * see the head of this file.
 */
export const MEASURED_SHAPES: Readonly<Record<string, Readonly<Record<string, ShapeTest>>>> = {
  column: { id: "string", at: "point", size: "size" },
  dim: { id: "string", from: "point", to: "point", offset: "number" },
  route: { id: "string", routeKind: ROUTE_KINDS, points: "points" },
  roof_window: {
    id: "string",
    at: "point",
    width: "number",
    length: "number",
    roof: "string",
    footprint: "points",
    sill: "number",
    head: "number",
  },
};

/**
 * Of {@link MEASURED_SHAPES}, what is checked although the def brings its own `bounds`: a `dim` and a
 * `roof_window` whole, and a route's `points`, which the facts, the lint rules and the page fit read
 * off every one. No reader needs a route's kind until the built-in draws it, and a `column` without a
 * rectangle is passed over by the few that measure one (`hasColumnBox`).
 */
const ALWAYS_READ: Readonly<Record<string, Readonly<Record<string, ShapeTest>>>> = {
  dim: MEASURED_SHAPES.dim!,
  roof_window: MEASURED_SHAPES.roof_window!,
  route: { id: "string", points: "points" },
};

/** What each entry of an array field, and a `host`, must hold in turn. */
const HOST: Readonly<Record<string, ShapeTest>> = {
  a: "point",
  b: "point",
  thickness: "number",
  category: "string",
  wallId: "string",
  index: "number",
};
const ENTRY: Readonly<Partial<Record<FieldType, Readonly<Record<string, ShapeTest>>>>> = {
  holes: { at: "point", width: "number" },
  walls: PLUGIN_SHAPES.wall!,
  rows: { from: "string", name: "string" },
  openings: PLUGIN_SHAPES.opening!,
};

/** The words a field's test is named by in the message. */
const WANTS: Readonly<Record<FieldType, string>> = {
  number: "a number",
  string: "a string",
  boolean: "a boolean",
  point: "a point `{ x, y }` of numbers",
  points: "an array of points `{ x, y }`",
  size: "a size `{ w, h }` of numbers",
  strings: "an array of strings",
  holes: "an array of openings `{ at, width }`",
  walls: "an array of resolved walls",
  rows: "an array of rows `{ from, name }`",
  openings: "an array of resolved openings",
  host: "a wall segment or `null`",
  "point-or-null": "a point `{ x, y }` or `null`",
};

/**
 * Where `v`, the value of `field`, first fails `test` (`host.a`, `_derivedWalls[2].points`), or
 * `null` when it passes. A value that is no array, or no object, fails at `field` itself. `charge`
 * pays for an array's entries, and for each entry's own fields, before they are read (the step
 * meter: a plugin may hand back any length). The nesting is fixed: a derived wall's `openings` and
 * a derived opening's `host` are the deepest.
 */
function firstGap(v: unknown, field: string, test: ShapeTest, charge: (n: number) => void): ShapeGap | null {
  if (typeof test !== "string") {
    return (test as readonly unknown[]).includes(v) ? null : { field, wants: `"${test.join('", "')}"` };
  }
  const entry = test === "host" ? undefined : ENTRY[test];
  if (entry !== undefined) {
    if (!Array.isArray(v)) return { field, wants: WANTS[test] };
    charge(v.length);
    for (let i = 0; i < v.length; i++) {
      const at = `${field}[${i}]`;
      const gap = isObject(v[i]) ? fieldGap(v[i], at, entry, charge) : { field: at, wants: "an object" };
      if (gap !== null) return gap;
    }
    return null;
  }
  if (!passes(v, test, charge)) return { field, wants: WANTS[test] };
  return test === "host" && v !== null ? fieldGap(v as Record<string, unknown>, field, HOST, charge) : null;
}

/** The first field of `o` (named under `path`) that `shape` finds wrong, or `null`. */
function fieldGap(
  o: Record<string, unknown>,
  path: string,
  shape: Readonly<Record<string, ShapeTest>>,
  charge: (n: number) => void,
): ShapeGap | null {
  const fields = Object.keys(shape);
  charge(fields.length);
  for (const f of fields) {
    const gap = firstGap(o[f], `${path}.${f}`, shape[f]!, charge);
    if (gap !== null) return gap;
  }
  return null;
}

/** Does `v` pass `test`, one level deep? The array tests of {@link ENTRY} are {@link firstGap}'s. */
function passes(v: unknown, test: FieldType, charge: (n: number) => void): boolean {
  switch (test) {
    case "number":
    case "string":
    case "boolean":
      return typeof v === test;
    case "point":
      return isPoint(v);
    case "point-or-null":
      return v === null || isPoint(v);
    case "size":
      return isSize(v);
    case "host":
      return v === null || isObject(v);
    case "points":
    case "strings":
      if (!Array.isArray(v)) return false;
      charge(v.length);
      for (const item of v) if (test === "points" ? !isPoint(item) : typeof item !== "string") return false;
      return true;
    default:
      return false;
  }
}

/** One field a plugin result lacks, or holds the wrong kind of value in (a path into it, where the
 *  fault is in an array's entry or a host). */
export interface ShapeGap {
  field: string;
  wants: string;
}

/**
 * The fields a plugin's resolved element lacks for the built-in kind it names, in the table's
 * order, or `null` when it is whole, or names no checked kind. `kind` is the statement's kind,
 * read when the result is not an object at all (then it names no kind of its own). `builtinBounds`
 * says whether the built-in `bounds` measures a kind: {@link MEASURED_SHAPES} is read only then.
 */
export function pluginShapeGaps(
  r: unknown,
  kind: string,
  charge: (n: number) => void,
  builtinBounds: (kind: string) => boolean = () => false,
): ShapeGap[] | null {
  const named = isObject(r) && typeof r.kind === "string" ? r.kind : kind;
  const table = [PLUGIN_SHAPES, builtinBounds(named) ? MEASURED_SHAPES : ALWAYS_READ].find((t) =>
    Object.hasOwn(t, named),
  );
  if (table === undefined) return null;
  const shape = table[named]!;
  const fields = Object.keys(shape);
  charge(fields.length);
  const gaps: ShapeGap[] = [];
  for (const field of fields) {
    const gap = firstGap(isObject(r) ? r[field] : undefined, field, shape[field]!, charge);
    if (gap !== null) gaps.push(gap);
  }
  return gaps.length === 0 ? null : gaps;
}

/** Check a hook before stamping or iterating its result. Stop at the first
 * malformed child. Even sparse arrays pay for their length before any read. */
export function hookGaps(
  hook: "yieldsWalls" | "yieldsElements" | "transform",
  value: unknown,
  charge: (n: number) => void,
  builtinBounds: (kind: string) => boolean,
  registered: (kind: string) => boolean,
): ShapeGap[] | null {
  const single = hook === "transform";
  const list = single ? [value] : value;
  if (!Array.isArray(list)) return [{ field: hook, wants: "an array" }];
  charge(list.length);
  for (let i = 0; i < list.length; i++) {
    const v: unknown = list[i];
    const field = single ? hook : `${hook}[${i}]`;
    if (!isObject(v) || typeof v.kind !== "string" || typeof v.id !== "string")
      return [{ field, wants: "an element with a kind and id" }];
    if (!registered(v.kind)) return [{ field, wants: "a registered element kind" }];
    if (hook === "yieldsWalls" && v.kind !== "wall") return [{ field, wants: "a wall" }];
    const gaps = pluginShapeGaps(v, v.kind, charge, builtinBounds);
    if (gaps) return gaps.map((g) => ({ ...g, field: `${field}.${g.field}` }));
  }
  return null;
}

/** The message `E_PLUGIN_SHAPE` gives, naming the kind and every field that is wrong. */
export function pluginShapeMessage(kind: string, gaps: readonly ShapeGap[]): string {
  const each = gaps.map((g) => `\`${g.field}\` (${g.wants})`);
  const list = each.length === 1 ? each[0]! : `${each.slice(0, -1).join(", ")} and ${each[each.length - 1]!}`;
  const verb = each.length === 1 ? "is" : "are";
  return `A plugin resolved this statement to a \`${kind}\` without the fields the core reads for one: ${list} ${verb} missing or hold${each.length === 1 ? "s" : ""} the wrong kind of value. The element is left out of the plan`;
}

/** `el` as the core may write on it: a frozen plugin element that `e` gives a field to is copied
 *  (RM9.311), and every other one stays the plugin's own object, which it may look itself up by.
 *  `rewalled`: the built-in `rewall` runs on it. The writes are those of the resolve loop in
 *  `resolveBody` (`src/ir.ts`): zone, file, `_placement` (`markPlacement`), `_idAuthored`, a derived rail; and what `settleLanding`
 *  writes on a door on a stair landing. */
function stampable<T extends ResolvedElement>(el: T, e: Entry, rewalled: boolean): T {
  const k = el.kind;
  const written =
    e.zone !== undefined ||
    e.file !== undefined ||
    k === "wall" ||
    k === "room" ||
    k === "furniture" ||
    ((k === "door" || k === "window" || k === "opening") && (e.idAuthored || el._placement !== "relational")) ||
    (k === "door" && el._landing !== undefined) ||
    (k === "outdoor" && (e.idAuthored || (rewalled && el.railDerived)));
  return written ? thawed(el) : el;
}

/** What the resolver is handed to hold a plugin's results to their shape and to write on them (`ResolveExtras.pluginChecks`, `src/ir.ts`). */
export const PLUGIN_CHECKS = { hookGaps, pluginShapeGaps, pluginShapeMessage, stampable };
export type PluginChecks = typeof PLUGIN_CHECKS;
