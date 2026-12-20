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
 * Only the fifteen kinds card RM9.287 measured and ruling RM-D331 names are checked. `column`,
 * `dim`, `route` and `roof_window` are not: a plugin round column (`at` and `r`, no `size`, its own
 * `bounds`) and a column resolved to its centre (`test/plugins.test.ts`,
 * `test/transform-seam.test.ts`) are existing, tested uses that a required `size` would refuse.
 * A shapeless `column` or `dim` that keeps the built-in `bounds` still throws there; that is left
 * on the card. A built-in `resolve` never meets this check: it runs on plugin results only, so the
 * default output cannot move.
 */

/** What one field must hold. */
export type ShapeTest =
  | "number"
  | "string"
  | "boolean"
  | "point"
  | "points"
  | "size"
  | "strings"
  | "array"
  | "host"
  | "point-or-null";

/** A required field per checked built-in kind (`id` and `kind` included), with its value test. */
export const PLUGIN_SHAPES: Readonly<Record<string, Readonly<Record<string, ShapeTest>>>> = {
  wall: {
    id: "string",
    category: "string",
    thickness: "number",
    material: "string",
    hatchScale: "number",
    hatchAngle: "number",
    points: "points",
    closed: "boolean",
    height: "number",
    openings: "array",
  },
  walls: {
    id: "string",
    exterior: "number",
    partition: "number",
    except: "strings",
    _derivedWalls: "array",
    _derivedRows: "array",
    _derivedOpenings: "array",
  },
  room: { id: "string", at: "point", size: "size" },
  door: { id: "string", at: "point", width: "number", hinge: "string", swing: "string", host: "host", head: "number" },
  window: { id: "string", at: "point", width: "number", host: "host", sill: "number", head: "number" },
  opening: { id: "string", at: "point", width: "number", host: "host", head: "number" },
  furniture: { id: "string", category: "string", at: "point", size: "size" },
  stair: { id: "string", at: "point", size: "size", dir: "string", width: "number" },
  roof: { id: "string", ring: "points" },
  void: { id: "string", at: "point", size: "size" },
  outdoor: { id: "string", surface: "string", at: "point", size: "size" },
  fence: { id: "string", style: "string", points: "points", closed: "boolean" },
  section: { id: "string", name: "string", from: "point", to: "point", look: "string", toward: "point-or-null" },
  elevator: { id: "string", at: "point", size: "size" },
  escalator: { id: "string", at: "point", size: "size", dir: "string" },
};

/** The words a field's test is named by in the message. */
const WANTS: Readonly<Record<ShapeTest, string>> = {
  number: "a number",
  string: "a string",
  boolean: "a boolean",
  point: "a point `{ x, y }` of numbers",
  points: "an array of points `{ x, y }`",
  size: "a size `{ w, h }` of numbers",
  strings: "an array of strings",
  array: "an array",
  host: "a wall segment or `null`",
  "point-or-null": "a point `{ x, y }` or `null`",
};

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;
const isPoint = (v: unknown): boolean => isObject(v) && typeof v.x === "number" && typeof v.y === "number";

/**
 * Does `v` pass `test`? `charge` pays for an array's entries before they are read (the step meter:
 * a plugin may hand back any length).
 */
function passes(v: unknown, test: ShapeTest, charge: (n: number) => void): boolean {
  switch (test) {
    case "number":
      return typeof v === "number";
    case "string":
      return typeof v === "string";
    case "boolean":
      return typeof v === "boolean";
    case "point":
      return isPoint(v);
    case "point-or-null":
      return v === null || isPoint(v);
    case "size":
      return isObject(v) && typeof v.w === "number" && typeof v.h === "number";
    case "host":
      return v === null || isObject(v);
    case "array":
      return Array.isArray(v);
    case "points":
      if (!Array.isArray(v)) return false;
      charge(v.length);
      return v.every(isPoint);
    case "strings":
      if (!Array.isArray(v)) return false;
      charge(v.length);
      return v.every((s) => typeof s === "string");
  }
}

/** One field a plugin result lacks, or holds the wrong kind of value in. */
export interface ShapeGap {
  field: string;
  wants: string;
}

/**
 * The fields a plugin's resolved element lacks for the built-in kind it names, in the table's
 * order, or `null` when it is whole, or names no checked kind. `kind` is the statement's kind,
 * read when the result is not an object at all (then it names no kind of its own).
 */
export function pluginShapeGaps(r: unknown, kind: string, charge: (n: number) => void): ShapeGap[] | null {
  const named = isObject(r) && typeof r.kind === "string" ? r.kind : kind;
  const shape = Object.hasOwn(PLUGIN_SHAPES, named) ? PLUGIN_SHAPES[named] : undefined;
  if (shape === undefined) return null;
  const fields = Object.keys(shape);
  charge(fields.length);
  const gaps: ShapeGap[] = [];
  for (const field of fields) {
    const test = shape[field]!;
    if (!isObject(r) || !passes(r[field], test, charge)) gaps.push({ field, wants: WANTS[test] });
  }
  return gaps.length === 0 ? null : gaps;
}

/** The message `E_PLUGIN_SHAPE` gives, naming the kind and every field that is wrong. */
export function pluginShapeMessage(kind: string, gaps: readonly ShapeGap[]): string {
  const each = gaps.map((g) => `\`${g.field}\` (${g.wants})`);
  const list = each.length === 1 ? each[0]! : `${each.slice(0, -1).join(", ")} and ${each[each.length - 1]!}`;
  const verb = each.length === 1 ? "is" : "are";
  return `A plugin resolved this statement to a \`${kind}\` without the fields the core reads for one: ${list} ${verb} missing or hold${each.length === 1 ? "s" : ""} the wrong kind of value. The element is left out of the plan`;
}
