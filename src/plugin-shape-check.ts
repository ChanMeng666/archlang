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

import { an } from "./article.js";
import { COMPASS_DIRECTIONS, FENCE_STYLES, OUTDOOR_KINDS, ROUTE_KINDS, VERTICAL_DIRS } from "./ast.js";
import { DOOR_ENUMS } from "./grammar/tokens.js";
import { KNOWN_MATERIALS } from "./hatches.js";
import { type Entry, stampProvenance } from "./ir/expand.js";
import { needsDoorRun } from "./ir/groups.js";
import { checkedWalls, frozenPluginElements, isPluginElement, stampDerived, thawed } from "./ir/side-tables.js";
import type { ResolvedElement } from "./ir/types.js";
import { readsFrom } from "./analyze/statement-names.js";
import { isPluginStatement } from "./while-deprecation.js";
import { statementReads } from "./cursor-reads.js";
import type { Diagnostic, Span } from "./diagnostics.js";
import { chargeSteps, currentStepSite, stepSite } from "./expr.js";
import { type Frame, type TransformRefusal, tryTransformElement } from "./frame.js";
import { BUILTIN_REGISTRY, pluginDefOf, type ElementDef, type Registry } from "./registry.js";
import { markCompilerContext } from "./plugin-context.js";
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
  return `A plugin resolved this statement to ${an(`\`${kind}\``)} without the fields the core reads for one: ${list} ${verb} missing or hold${each.length === 1 ? "s" : ""} the wrong kind of value. The element is left out of the plan`;
}

/** `el` as the core may write on it: a frozen plugin element that `e` gives a field to is copied
 *  (RM9.311), and every other one stays the plugin's own object, which it may look itself up by.
 *  `rewalled`: the built-in `rewall` runs on it. The writes are those of the resolve loop in
 *  `resolveBody` (`src/ir.ts`): zone, file, `_placement` (`markPlacement`), `_idAuthored`, a derived rail,
 *  the host for a swinging door on a wall with arcs, and what `settleLanding` writes on a landing door. */
function stampable<T extends ResolvedElement>(el: T, e: Entry, rewalled: boolean): T {
  const k = el.kind;
  const written =
    e.zone !== undefined ||
    e.file !== undefined ||
    k === "wall" ||
    k === "room" ||
    k === "furniture" ||
    ((k === "door" || k === "window" || k === "opening") && (e.idAuthored || el._placement !== "relational")) ||
    (k === "door" && (el._landing !== undefined || needsDoorRun(el))) ||
    (k === "outdoor" && (e.idAuthored || (rewalled && el.railDerived)));
  return written ? thawed(el) : el;
}

/**
 * `el` marked as a plugin's shape (`_plugin`, RM9.287). Its object is the plugin's: an extensible
 * one is marked in place; a frozen or sealed one is listed beside the IR instead
 * (`frozenPluginElements`). One the core has a field of its own to write on is a writable copy by
 * then (`stampable`, RM9.311).
 */
function markedPlugin<T extends ResolvedElement>(el: T): T {
  if (Object.isExtensible(el)) el._plugin = true;
  else frozenPluginElements.add(el);
  return el;
}

/** Only a plugin can omit its transform or inherit one that cannot read its shape. */
function transformRefusal(f: Frame, kind: string, t: TransformRefusal): Diagnostic {
  const message = `Element kind "${kind}" in component "${f.component}" cannot be placed: its plugin ElementDef has no transform()`;
  const refusal = stampProvenance(
    {
      severity: "error",
      message:
        t === "none"
          ? message
          : `${message}, and the built-in "${kind}" transform() it inherits could not read the plugin's resolved shape — the plugin must define its own transform()`,
      code: "E_INSTANCE_NO_TRANSFORM",
      span: f.span,
    },
    f,
    f.file,
  );
  // The primary span IS the `place` statement, so the "placed here" related span
  // `stampProvenance` appends would only repeat it. Dropped for this code alone:
  // every other placed diagnostic points INTO the instance and keeps its pointer out.
  const extra = refusal.relatedSpans?.filter((r) => r.span.start !== f.span?.start || r.span.end !== f.span?.end);
  if (extra?.length) refusal.relatedSpans = extra;
  else delete refusal.relatedSpans;
  return refusal;
}

interface Resolution {
  /** The context each plugin resolves in. */
  ctx: object;
  registry: Registry;
  dropped: Set<Entry>;
  refusedIds: Map<string, string>;
  quietIds: string[];
  planId(e: Entry): string;
  report(d: Diagnostic): Diagnostic;
  activate(e: Entry | undefined): void;
}

/** What each of these kinds is drawn by, which its resolver passes on unread. Only what cannot be drawn
 *  is refused: a stair's `dir` that is no word of the grammar is drawn as it is written. */
const DRAWN_BY: Partial<Record<string, readonly [field: string, usable: (v: unknown) => boolean]>> = {
  stair: ["dir", (v) => typeof v === "string"],
  escalator: ["dir", (v) => typeof v === "string"],
  outdoor: ["surface", (v) => OUTDOOR_KINDS.includes(v as never)],
  section: ["name", (v) => typeof v === "string"],
  route: ["points", (v) => Array.isArray(v) && !v.includes(undefined)],
  fence: ["points", (v) => Array.isArray(v) && !v.includes(undefined)],
};

/** The field the drawing of `s` is made by, where `s` holds nothing usable there. */
export function undrawable(s: { kind: string }): string | undefined {
  const [field, usable] = DRAWN_BY[s.kind] ?? [];
  return field && !usable!((s as Record<string, unknown>)[field]) ? field : undefined;
}

/** The plugin hooks of one resolution. All storeys and calls keep separate reports. */
function forPlan({ ctx, registry, dropped, refusedIds, quietIds, planId, report, activate }: Resolution) {
  markCompilerContext(ctx);
  /** Each plugin result refused, by statement and fault (RM9.311): the one report it has, and how
   *  many more elements of that statement it stands for. */
  const shapeReports = new Map<string, { d: Diagnostic; more: number }>();
  /** Refuse the plugin result of `e` (RM9.287, RM-D331): report it, once per statement and fault, and
   *  leave the element out of the plan, as a `place` leaves out what it cannot carry. `follows`: it
   *  read the error value (AF3), whose report is the root cause, so there is no second one. */
  const refuseShape = (e: Entry, kind: string, gaps: readonly ShapeGap[], follows: boolean): void => {
    dropped.add(e);
    refusedIds.set(planId(e), e.node.kind === "room" ? "room" : kind);
    if (follows) {
      quietIds.push(planId(e));
      return;
    }
    const span = e.node.span;
    const message = pluginShapeMessage(kind, gaps);
    const key = JSON.stringify([e.file, span, message]);
    const held = shapeReports.get(key);
    if (held) held.more++;
    else {
      const d = report({ severity: "error", code: "E_PLUGIN_SHAPE", message, span });
      shapeReports.set(key, { d, more: 0 });
    }
  };
  /** Does the def that measures `kind` keep the built-in `bounds`, which reads the built-in's fields? */
  const keepsBuiltinBounds = (kind: string): boolean =>
    registry.byKind.get(kind)?.bounds === BUILTIN_REGISTRY.byKind.get(kind)?.bounds;

  const registered = (kind: string) => registry.byKind.has(kind);
  // Hosts need walls during resolution. Keep precisely the list checked here.
  // Other children are derived only once their parent is in its final position.
  const checkWalls = (el: ResolvedElement, e: Entry, source = el): ShapeGap[] | null => {
    const owner = registry.byKind.get(e.node.kind);
    const deriver = owner?.yieldsWalls ? owner : registry.byKind.get(el.kind);
    if (deriver?.yieldsWalls && deriver.yieldsWalls !== BUILTIN_REGISTRY.byKind.get(deriver.kind)?.yieldsWalls) {
      const list = deriver.yieldsWalls(source) ?? [];
      const gaps = hookGaps("yieldsWalls", list, chargeSteps, keepsBuiltinBounds, registered);
      if (gaps) return gaps;
      checkedWalls.set(el, list);
    }
    return null;
  };

  const carry = (f: Frame, local: ResolvedElement, e: Entry) => {
    // A nearer ancestor may already have refused this descendant in its frame.
    if (dropped.has(e)) return "none" as const;
    const def = registry.byKind.get(local.kind);
    const plugin = def?.transform && def.transform !== BUILTIN_REGISTRY.byKind.get(local.kind)?.transform;
    const reject = (gaps: ShapeGap[]) => {
      activate(e);
      stepSite(e.node.span, e.file, e.frame);
      refuseShape(e, local.kind, gaps, !!e.poisoned);
      activate(undefined);
      return false;
    };
    const out = tryTransformElement(
      f,
      local,
      def,
      plugin
        ? (v) => {
            const gaps = hookGaps("transform", v, chargeSteps, keepsBuiltinBounds, registered);
            return !gaps || reject(gaps);
          }
        : undefined,
    );
    if (typeof out !== "string" && registry !== BUILTIN_REGISTRY) {
      const gaps = checkWalls(out, e);
      if (gaps) {
        reject(gaps);
        return "none" as const;
      }
    }
    return out;
  };

  /** Registry copies and render wrappers still use the built-in axis conversion. */
  function refuseFace(e: Entry, span: Span): boolean {
    if (pluginDefOf(registry, "wall") === undefined) return false;
    dropped.add(e);
    refusedIds.set(planId(e), "wall");
    report({
      severity: "error",
      code: "E_WALL_FACE",
      message: "A measured face requires the built-in wall resolver. Write the centreline instead.",
      span,
    });
    return true;
  }

  /** One lazy wall list per kind and group, shared by aliases that settle before hosting. */
  const forKind = (def: ElementDef, early: () => boolean, group: () => readonly ResolvedElement[]) => {
    let wallInputs: readonly ResolvedElement[] | undefined;
    return (
      r: ResolvedElement,
      e: Entry,
      byRefusal: () => boolean,
    ): { element: ResolvedElement } | { refused: string; own: boolean } => {
      const plugin = pluginDefOf(registry, def.kind);
      if (plugin || def !== BUILTIN_REGISTRY.byKind.get(def.kind)) {
        // A plugin result that names a built-in kind must carry the fields the core reads for
        // it (RM9.287, RM-D331): one missing is refused here, at the statement, and the element
        // is left out of the plan. `ctx.group()` never sees it. A refused wall or room is
        // recorded as one, so what names it or stands on it follows its report (RM9.311).
        const shape = plugin ? pluginShapeGaps(r, def.kind, chargeSteps, keepsBuiltinBounds) : null;
        if (!shape && plugin) {
          const rewalled = early() && def.rewall === BUILTIN_REGISTRY.byKind.get("outdoor")!.rewall;
          r = markedPlugin(stampable(r, e, rewalled));
        }
        // Openings need a declared provider's walls now. Prepare only those
        // walls on a copy, using one prepaid dependency list for this pass.
        // The original still settles, with diagnostics, against the whole group.
        const alias = !shape && r.kind !== def.kind;
        let source = r;
        if (alias && def.yieldsWalls && def.settle) {
          wallInputs ??= group();
          source = { ...r };
          def.settle(source, wallInputs, () => undefined);
        }
        // A hook supplied only by the returned kind is not a host dependency.
        // It can wait for the ordinary, whole-group settle pass.
        const gaps = shape ?? (alias && def.settle && !def.yieldsWalls ? null : checkWalls(r, e, source));
        if (gaps !== null) {
          const named = typeof r === "object" && r !== null && typeof r.kind === "string" ? r.kind : def.kind;
          // A result built from the error value (AF3) already has the evaluator's report.
          // Avoid a second report for it. A result that read only what another refusal
          // left out still has a plugin fault of its own to report.
          const own = byRefusal();
          refuseShape(e, named, gaps, !own);
          return { refused: named, own };
        }
      }
      return { element: r };
    };
  };

  function settled(el: ResolvedElement, e: Entry): void {
    const gaps = checkWalls(el, e);
    if (gaps) refuseShape(e, el.kind, gaps, !!e.poisoned);
  }

  function carried(t: ResolvedElement, local: ResolvedElement, e: Entry): ResolvedElement {
    // A plugin's own `transform` may build a new object rather than spread `el`: what it
    // returns is still the plugin's shape, so it keeps the mark (RM9.287).
    const carriedEl = t !== local && isPluginElement(local) ? markedPlugin(t) : t;

    // The walls it derives carry their stamps through a built-in `transform`; a plugin's hook may
    // have handed back the frozen ones it holds, unstamped (RM9.311).
    const own = registry.byKind.get(e.node.kind);
    if (own?.yieldsWalls && isPluginElement(local)) stampDerived(own, carriedEl, e);
    return carriedEl;
  }

  function children(
    def: ElementDef | undefined,
    el: ResolvedElement,
    e: Entry,
    kids: readonly ResolvedElement[],
    poisoned: Set<ResolvedElement>,
  ): boolean {
    // A built-in statement a plugin built without what its drawing is made by: the plan cannot be
    // drawn, and `withPluginInput` (`src/plugin-input.ts`) says so at the statement.
    const field = isPluginStatement(e.node) && !pluginDefOf(registry, e.node.kind) ? undrawable(e.node) : undefined;
    if (field) throw new TypeError(`no ${field}`);
    if (def?.yieldsElements && def.yieldsElements !== BUILTIN_REGISTRY.byKind.get(el.kind)?.yieldsElements) {
      const saved = currentStepSite();
      stepSite(e.node.span, e.file, e.frame);
      const gaps = hookGaps("yieldsElements", kids, chargeSteps, keepsBuiltinBounds, registered);
      if (gaps) {
        activate(e);
        refuseShape(e, el.kind, gaps, !!e.poisoned);
        activate(undefined);
        // The parent may already have supplied walls. Drop them and hosted openings in 3b.
        poisoned.add(el);
      }
      stepSite(saved?.span, saved?.file, saved?.frame);
      if (gaps) return false;
    }
    // What a plugin def yields is the plugin's shape too (RM9.287).
    if (kids.length > 0 && pluginDefOf(registry, el.kind) !== undefined) for (const k of kids) markedPlugin(k);
    return true;
  }

  /** A plugin owns its whole statement (AF27). Only a wrapper retaining the built-in
   * resolve can fall through to the ordinary element reader. */
  function declaredReads(elements: readonly ResolvedElement[], walls: readonly ResolvedElement[]) {
    const present = new Set([...elements, ...walls].map((x) => x.id));
    for (const id of refusedIds.keys()) present.add(id);
    return (e: Entry, inst: string | undefined): string[] | undefined => {
      const plugin = pluginDefOf(registry, e.node.kind);
      if (!plugin) return isPluginStatement(e.node) && !statementReads(e.node) ? [] : undefined;
      const reads = readsFrom(e.node, statementReads(e.node, plugin), plugin);
      const ids = [...(reads?.ids ?? [])].map((id) => (inst ? `${inst}.${id}` : id));
      // A declaration naming even one missing element or wall proves nothing.
      return ids.some((id) => !present.has(id)) ? [] : ids;
    };
  }

  /** Filter the built-in reads after namespacing. Listed roof walls occupy a
   * contiguous range in both lists, before any other host. */
  function filterReads(e: Entry, out: string[], own: string[], listedStart: number, listedCount: number): string[] {
    const n = e.node as {
      attach?: { wall?: string };
      wall?: string;
      against?: { wall?: string };
      curve?: { ref: string };
      roof?: string;
      facing?: { target: string };
    };
    // A refused element named where its kind cannot stand (a bed `in` a lift) was never what
    // the statement read: what is wrong there is reported.
    return out.filter((id, i) => {
      const kind = refusedIds.get(id);
      if (kind === "wall" && i >= listedStart && i < listedStart + listedCount) return true;
      const slots =
        kind === "wall" ? [n.attach?.wall, n.wall, n.against?.wall, n.curve?.ref] : kind === "roof" ? [n.roof] : [];
      return kind === undefined || kind === "room" || [...slots, n.facing?.target].includes(own[i]);
    });
  }

  function finish() {
    // One report per statement and fault (RM9.311) says how many more elements it stands for.
    for (const { d, more } of shapeReports.values())
      if (more > 0)
        d.message += `. The same goes for ${more} more ${more === 1 ? "element" : "elements"} of this statement`;
  }
  return {
    forKind,
    refuseFace,
    carry,
    carried,
    children,
    settled,
    finish,
    transformRefusal,
    declaredReads,
    filterReads,
  };
}

/** Handed in at all entry points that accept plugins (`ResolveExtras.pluginChecks`, `src/ir.ts`). */
export const PLUGIN_CHECKS = { forPlan };
export type PluginChecks = typeof PLUGIN_CHECKS;

/** The functions every element definition has, and those checked only when given: what `registerElement`
 *  (`src/registry-register.ts`) and the reader of the `plugins` option (`src/plugin-input.ts`) ask. */
export const ELEMENT_METHODS = ["parse", "idPrefix", "resolve", "bounds", "render"] as const;
export const OPTIONAL_METHODS = ["transform", "measures", "drawCost", "reads"] as const;
