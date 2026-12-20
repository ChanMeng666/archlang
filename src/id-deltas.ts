/**
 * Shared comparison of resolved elements. Never change a resolver id or a lock key.
 * The step meter pays for pairing, declaration and storey indexes and shared candidate lists
 * before allocation.
 */
import type { ComponentDef, PlanNode, Statement } from "./ast.js";
import type { StatementIndex } from "./analyze/depends.js";
import { statementBodies } from "./cursor.js";
import { chargeSteps, withStepMeter } from "./expr.js";
import type { ResolvedElement, ResolvedLevel, ResolvedPlan, RFurniture, ROpening, RWall } from "./ir.js";

/** The `_` fields the core stamps on a resolved element of any kind (zone, file, instance,
 *  placement, authorship, the error value): its bookkeeping, never a plugin's value. */
const CORE_STAMPS: ReadonlySet<string> = new Set([
  "_zone",
  "_file",
  "_instance",
  "_component",
  "_placement",
  "_idAuthored",
  "_unplaced",
  "_errorValue",
  "_plugin",
]);
const isSpan = (v: unknown): boolean =>
  v !== null &&
  typeof v === "object" &&
  Object.keys(v).length === 2 &&
  typeof (v as { start?: unknown }).start === "number" &&
  typeof (v as { end?: unknown }).end === "number";

/**
 * Drop what is not semantic: spans, source lines and every internal `_` field. A plugin's
 * resolved element (`plugin`, AF27) is its author's shape, so only the core's own bookkeeping
 * goes: a `span`/`…Span` key whose value is a span, and the {@link CORE_STAMPS}. Every other
 * field is a value (a `clearSpan` of 400, a `_w`), and a `Map` or `Set` is kept by its entries.
 */
function stripped(v: unknown, plugin = false): unknown {
  if (Array.isArray(v)) return v.map((x) => stripped(x, plugin));
  if (plugin && v instanceof Map)
    return { "\u0000map": [...v].map(([k, x]) => [stripped(k, true), stripped(x, true)]) };
  if (plugin && v instanceof Set) return { "\u0000set": [...v].map((x) => stripped(x, true)) };
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      const drop = plugin
        ? ((k === "span" || k.endsWith("Span")) && isSpan(val)) || CORE_STAMPS.has(k)
        : k === "span" || k === "line" || k.endsWith("Span") || k.startsWith("_");
      if (!drop) out[k] = stripped(val, plugin);
    }
    return out;
  }
  return v;
}
export const keyOf = (v: unknown, plugin = false): string => JSON.stringify(stripped(v, plugin)) ?? "";

/** Whether the author wrote `e`'s id: the resolver's flag where it records one (rooms and
 *  walls always; doors, windows and furniture only when written), a derived opening's clause,
 *  else the `id=` on the statement it came from. A derived wall never has one. */
export function idWritten(e: ResolvedElement | RWall, index: StatementIndex | undefined): boolean {
  const flag = (e as { _idAuthored?: boolean })._idAuthored;
  if (flag !== undefined) return flag;
  if (e.kind === "door" || e.kind === "window" || e.kind === "furniture" || e.kind === "walls") return false;
  if (e.kind === "wall") return false;
  const d = e.kind === "opening" ? (e as ROpening)._derived : undefined;
  if (d) return d.idAuthored;
  const s = index?.statement(e.span, e._file) as { id?: unknown } | undefined;
  return typeof s?.id === "string" && s.id !== "";
}

interface FurnitureSide {
  plan?: PlanNode;
  bodies: Map<string, RFurniture | RWall>;
  fp: Map<string, string>;
  stmt: Map<string, string>;
  pluginKinds: Set<string>;
}

type LoopSites = { signal: unknown } | { value: { a: Map<string, FurnitureLoop>; b: Map<string, FurnitureLoop> } };

interface FurnitureLoop {
  header: number;
  bindings: number;
}

/** Intern both enclosing ranges and their local definitions across the two plans.
 * Nested loops refer to their parent by number. Spans locate a site within one plan only. */
function furnitureLoops(plan: PlanNode | undefined, keys: Map<string, number>) {
  const sites = new Map<string, FurnitureLoop>();
  const intern = (key: string) => {
    const id = keys.get(key) ?? keys.size + 1;
    keys.set(key, id);
    return id;
  };
  const walk = (body: readonly Statement[], file: string | undefined, parent?: FurnitureLoop) => {
    chargeSteps(body.length);
    for (const s of body) {
      let loop = parent;
      if (s.kind === "for") {
        const span = "span" in s.iter ? s.iter.span : undefined;
        chargeSteps(1 + s.body.length + (span ? span.end - span.start : 0));
        const header = intern(JSON.stringify([parent?.header, s.varName, keyOf(s.iter)]));
        const locals: unknown[] = [];
        for (const def of s.body) {
          if (def.kind !== "let" && def.kind !== "assign") continue;
          chargeSteps(def.span ? def.span.end - def.span.start + 1 : 1);
          locals.push([def.kind, def.name, stripped(def.value)]);
        }
        loop = { header, bindings: intern(JSON.stringify([parent?.bindings, header, locals])) };
      }
      if (s.kind === "furniture" && s.span && loop) sites.set(JSON.stringify([file, s.span.start]), loop);
      for (const b of statementBodies(s)) walk(b, file, loop);
    }
  };
  const seen = new Set<ComponentDef>();
  const components = (scope: PlanNode["components"] | undefined) => {
    for (const c of scope?.values() ?? []) {
      chargeSteps(1);
      if (seen.has(c)) continue;
      seen.add(c);
      walk(c.body, c.file);
      components(c.scope);
    }
  };
  if (plan) {
    walk(plan.body, undefined);
    components(plan.components);
  }
  return sites;
}

/**
 * Pair the furniture that has no written id, whose automatic ids renumber when a statement is
 * added or removed. Only the private fingerprint maps change. The evidence, strongest first, within one
 * instance and category:
 *
 * 1. **The statement.** A single matching site on each side gives expansion order, so a
 *    parameter that moves a whole row moves every piece of it, even by its own pitch. When one
 *    statement in a loop makes another number of them, the first ones pair. Not when the pieces of
 *    the smaller side all have an equal one: those were listed in another order, came or went.
 * 2. **The same piece**, every resolved field equal (equal copies cancel as a multiset).
 * 3. **The same id, written on one side only.**
 * 4. **Looks and position**, each where it is unique on both sides. Looks (footprint, turn, label)
 *    win when they account for every piece left on both sides: two that swapped places. Else
 *    position, when it accounts for the smaller side. Else only a pair the two do not dispute.
 * 5. **The only piece left** on both sides, unless the two carry different labels.
 *
 * What is left is reported as removed and added: automatic numbers alone never choose a partner.
 * Every pass is one walk over the pieces, so O(E) map lookups in all.
 */
export function pairFurniture(A: FurnitureSide, B: FurnitureSide, cached?: LoopSites) {
  // Pay for all linear passes, copies and re-keying first. Each side holds at most
  // MAX_ELEMENTS authored bodies, well within MAX_EVAL_STEPS.
  const reserved = withStepMeter(0, () => chargeSteps(1 + 128 * (A.bodies.size + B.bodies.size)));
  if ("signal" in reserved) return undefined;

  // Only the remaining budget can go to loop headers. If that index is too expensive,
  // retain the paid-for geometry comparison and collision-safe ids, without guessing order.
  const loops =
    cached ??
    withStepMeter(reserved.used, () => {
      // Pay for the extra statement pass over both sides before creating its indexes.
      chargeSteps(1 + 16 * (A.bodies.size + B.bodies.size));
      const keys = new Map<string, number>();
      return { a: furnitureLoops(A.plan, keys), b: furnitureLoops(B.plan, keys) };
    });
  const statement = (side: FurnitureSide, f: RFurniture, pass: keyof FurnitureLoop): string | undefined => {
    if ("signal" in loops) return undefined;
    const text = side.stmt.get(f.id);
    if (text === undefined) return undefined;
    const loop = (side === A ? loops.value.a : loops.value.b).get(JSON.stringify([f._file, f.span?.start]));
    if (!loop && pass === "bindings") return undefined;
    return JSON.stringify([f._file, loop?.[pass], text]);
  };
  const bucket = <T>(m: Map<string, T[]>, k: string, v: T): void => {
    const xs = m.get(k);
    if (xs) xs.push(v);
    else m.set(k, [v]);
  };
  const written = (side: FurnitureSide, id: string): RFurniture | undefined => {
    const e = side.bodies.get(id);
    return e?.kind === "furniture" && e._idAuthored ? e : undefined;
  };
  const place = (f: RFurniture): string => JSON.stringify([f._instance, f.category]);
  const groups = new Map<string, { a: RFurniture[]; b: RFurniture[] }>();
  // The usual fingerprint without the positional id, and with the handedness; a plugin's
  // furniture keeps every own field, as `readSide` fingerprinted it (AF27).
  const unnamed = (side: FurnitureSide, f: RFurniture): void => {
    side.fp.set(f.id, keyOf({ ...f, id: undefined, mirror: f._mirror }, side.pluginKinds.has(f.kind)));
  };
  for (const side of [A, B]) {
    for (const f of side.bodies.values()) {
      if (f.kind !== "furniture" || f._idAuthored) continue;
      unnamed(side, f);
      let g = groups.get(place(f));
      if (!g) {
        g = { a: [], b: [] };
        groups.set(place(f), g);
      }
      (side === A ? g.a : g.b).push(f);
    }
  }
  const partner = new Map<RFurniture, RFurniture>();
  const taken = new Set<RFurniture>();
  const pair = (a: RFurniture, b: RFurniture): void => {
    partner.set(a, b);
    taken.add(b);
  };
  const free = (g: { a: RFurniture[]; b: RFurniture[] }) => ({
    a: g.a.filter((f) => !partner.has(f)),
    b: g.b.filter((f) => !taken.has(f)),
  });
  const pairEqual = (as: RFurniture[], bs: RFurniture[]): void => {
    const by = new Map<string, RFurniture[]>();
    for (const b of [...bs].reverse()) bucket(by, B.fp.get(b.id)!, b);
    for (const a of as) {
      const b = by.get(A.fp.get(a.id)!)?.pop();
      if (b) pair(a, b);
    }
  };
  /** How many of `as` have an equal piece of their own in `bs`. */
  const equalCount = (as: RFurniture[], bs: RFurniture[]): number => {
    const spare = new Map<string, number>();
    for (const b of bs) spare.set(B.fp.get(b.id)!, (spare.get(B.fp.get(b.id)!) ?? 0) + 1);
    let n = 0;
    for (const a of as) {
      const left = spare.get(A.fp.get(a.id)!) ?? 0;
      if (left > 0) n++;
      spare.set(A.fp.get(a.id)!, left - 1);
    }
    return n;
  };
  const oneStatement = (fs: RFurniture[]): boolean => fs.every((f) => f.span?.start === fs[0]!.span?.start);
  /** The pieces whose `of` is unique on each side and the same on both. */
  const uniquePairs = (g: { a: RFurniture[]; b: RFurniture[] }, of: (f: RFurniture) => string) => {
    const index = (fs: RFurniture[]): Map<string, RFurniture[]> => {
      const by = new Map<string, RFurniture[]>();
      for (const f of fs) bucket(by, of(f), f);
      return by;
    };
    const bs = index(g.b);
    const out = new Map<RFurniture, RFurniture>();
    for (const [k, as] of index(g.a)) {
      const b = bs.get(k);
      if (as.length === 1 && b?.length === 1) out.set(as[0]!, b[0]!);
    }
    return out;
  };
  const pairStatements = (g: { a: RFurniture[]; b: RFurniture[] }, pass: keyof FurnitureLoop) => {
    const stmts = new Map<string, RFurniture[]>();
    for (const b of g.b) {
      const s = statement(B, b, pass);
      if (s !== undefined) bucket(stmts, s, b);
    }
    const before = new Map<string, RFurniture[]>();
    for (const a of g.a) {
      const s = statement(A, a, pass);
      if (s !== undefined && stmts.has(s)) bucket(before, s, a);
    }
    for (const [s, as] of before) {
      const bs = stmts.get(s)!;
      // Distinct sites have no shared expansion order, even with the same piece count.
      if (!oneStatement(as) || !oneStatement(bs)) continue;
      // A reordered list, addition or deletion alone moved no piece.
      if (equalCount(as, bs) === Math.min(as.length, bs.length)) {
        pairEqual(as, bs);
        continue;
      }
      for (let i = 0; i < Math.min(as.length, bs.length); i++) pair(as[i]!, bs[i]!);
    }
  };
  for (const g of groups.values()) {
    // Distinguish equal headers by their local definitions first. A definition
    // can itself be edited, so retry the remaining sites by header alone.
    if (!("signal" in loops)) {
      pairStatements(g, "bindings");
      pairStatements(free(g), "header");
    }
    let left = free(g);
    pairEqual(left.a, left.b);
    left = free(g);
    for (const a of left.a) {
      const b = written(B, a.id);
      if (!b || place(a) !== place(b)) continue;
      pair(a, b);
      unnamed(B, b);
    }
    for (const b of left.b) {
      const a = written(A, b.id);
      if (!a || place(a) !== place(b)) continue;
      pair(a, b);
      unnamed(A, a);
    }

    // Both readings are made before either is believed. Pieces exchanged are told by their looks, but
    // only when that accounts for every piece; else a piece that stands where one stood is that one.
    left = free(g);
    const all = Math.min(left.a.length, left.b.length);
    const byLook = uniquePairs(left, (f) => JSON.stringify([f.size, f.rotate, f._mirror, f.label]));
    const byPlace = uniquePairs(left, (f) => JSON.stringify(f.at));
    const whole = left.a.length === left.b.length && byLook.size === all ? byLook : byPlace;
    if (whole.size === all) for (const [a, b] of whole) pair(a, b);
    else {
      const placeOf = new Map([...byPlace].map(([a, b]) => [b, a]));
      const lookOf = new Map([...byLook].map(([a, b]) => [b, a]));
      for (const a of left.a) {
        const b = byPlace.get(a) ?? byLook.get(a);
        if (!b || (byLook.get(a) ?? b) !== b) continue;
        if ((placeOf.get(b) ?? a) === a && (lookOf.get(b) ?? a) === a) pair(a, b);
      }
      const last = free(g);
      const [a, b] = [last.a[0], last.b[0]];
      if (last.a.length === 1 && last.b.length === 1 && !(a!.label && b!.label && a!.label !== b!.label)) pair(a!, b!);
    }
  }

  return { partner, groups, written, loops };
}

type Level = number | null;
type Delta = {
  level: Level;
  kind: string;
  before: string;
  /** The old spelling now denotes a different element, even if the original survives. */
  reused?: true;
} & (
  | { status: "matched"; after: string }
  | { status: "removed"; after: null }
  /** An array, or the zero-based index of the earlier row holding this group’s array. */
  | { status: "undecided"; after: null; candidates: string[] | number }
);

/** On exhaustion discard even the partial answer. No missing row may then imply stability. */
export type IdDeltas = Delta[] | { status: "undecided"; reason: "budget" };

interface Draft {
  ir: ResolvedPlan | null;
  levels: readonly ResolvedLevel[];
  index?: StatementIndex;
  plan?: PlanNode;
}

interface Fact {
  e: ResolvedElement;
  written: boolean;
  scope: string;
  shape: string;
  statement: string;
  site?: number;
  label: string;
}

/** Compare declaration sites in source order, including calls, loop headers and
 * component bodies. A span locates a site on its own side only. A scalar edit can
 * preserve expansion order. A permutation of a list cannot use that shortcut. */
function declarations(plan: PlanNode | undefined) {
  const sites = new Map<Statement, number>();
  const rows: { text: string; head?: unknown }[] = [];
  const parameters: string[] = [];
  const walk = (body: readonly Statement[]) => {
    chargeSteps(4 * body.length);
    for (const s of body) {
      chargeSteps(1 + (s.span ? s.span.end - s.span.start : 0));
      const children = statementBodies(s);
      const head = stripped(
        children.length ? Object.fromEntries(Object.entries(s).filter(([, v]) => !children.includes(v))) : s,
      );
      const text = JSON.stringify(head);
      sites.set(s, rows.length);
      rows.push({ text, head });
      if ((s.kind === "let" || s.kind === "assign") && s.value.t !== "arr") parameters.push(text);
      for (const list of children) {
        rows.push({ text: "[" });
        walk(list);
        rows.push({ text: "]" });
      }
    }
  };
  const seen = new Set<ComponentDef>();
  const components = (scope: PlanNode["components"] | undefined) => {
    for (const [name, c] of scope ?? []) {
      chargeSteps(1 + name.length + c.params.length);
      if (seen.has(c)) continue;
      seen.add(c);
      rows.push({ text: keyOf([name, c.file, c.params]) });
      walk(c.body);
      components(c.scope);
    }
  };
  if (plan) {
    walk(plan.body);
    components(plan.components);
  }
  return { rows, sites, parameters };
}

type Sites = ReturnType<typeof declarations>;

function editEvidence(a: Sites, b: Sites) {
  const parameters = a.parameters.length !== b.parameters.length || a.parameters.some((x, i) => x !== b.parameters[i]);
  if (a.rows.length !== b.rows.length) return { parameters, stable: false };
  let index = -1;
  for (let i = 0; i < a.rows.length; i++) {
    if (a.rows[i]!.text === b.rows[i]!.text) continue;
    if (index >= 0) return { parameters, stable: false };
    index = i;
  }
  if (index < 0) return { parameters, stable: true };
  const numeric = (head: unknown) => {
    const values: number[] = [];
    let list = false;
    const skeleton = JSON.stringify(head, (_, v) => {
      if (v?.t === "arr") list = true;
      if (v?.t !== "num") return v;
      values.push(v.value);
      return null;
    });
    return { skeleton, values, list };
  };
  const x = a.rows[index]!.head,
    y = b.rows[index]!.head;
  if (!x || !y) return { parameters, stable: false };
  const before = numeric(x),
    after = numeric(y);
  const stable =
    before.skeleton === after.skeleton &&
    (!before.list || before.values.filter((v, i) => v !== after.values[i]).length === 1);
  return { parameters, stable };
}

function floors(side: Draft) {
  const plans = new Map<Level, ResolvedPlan>();
  if (!side.levels.length && side.ir) plans.set(null, side.ir);
  for (const l of side.levels) plans.set(l.level, l.ir);
  return plans;
}

/** Read the original elements, never the keys impact remapped for its own comparison.
 * A wall's cutouts and an opening's host can contain OTHER automatic ids. Neither
 * describes the object itself. Retain a plugin's own fields, including its label. */
function inventory(sites: Sites, ir: ResolvedPlan | undefined, index: StatementIndex | undefined) {
  const byId = new Map<string, Fact>();
  const furniture: FurnitureSide = { bodies: new Map(), fp: new Map(), stmt: new Map(), pluginKinds: new Set() };
  const add = (e: ResolvedElement) => {
    if (
      e.kind === "walls" ||
      (e.kind === "wall" && e._derived) ||
      (e.kind === "opening" && e._derived && !e._derived.idAuthored)
    )
      return;
    const plugin = index?.plugin(e.kind) === true;
    const s = index?.statement(e.span, e._file);
    chargeSteps(e.id.length + (e.span ? e.span.end - e.span.start : 0));
    const statement = s ? keyOf(s) : undefined;
    if (e.kind === "furniture") {
      furniture.bodies.set(e.id, e);
      if (plugin) furniture.pluginKinds.add(e.kind);
      if (statement) furniture.stmt.set(e.id, statement);
    }
    const scope = JSON.stringify([
      e.kind,
      e._instance,
      e.kind === "furniture" || e.kind === "wall" ? e.category : undefined,
    ]);
    const value: Record<string, unknown> = { ...e, id: undefined };
    if (!plugin) {
      delete value.label;
      if (e.kind === "wall") delete value.openings;
      if (e.kind === "door" || e.kind === "window" || e.kind === "opening") delete value.host;
      if (e.kind === "furniture") value.mirror = e._mirror;
    }
    const shape = scope + keyOf(value, plugin);
    const label = "label" in e && e.label ? JSON.stringify([scope, e.label]) : "";
    byId.set(e.id, {
      e,
      scope,
      shape,
      label,
      written: idWritten(e, index),
      statement: JSON.stringify([scope, e._file, statement]),
      site: s && sites.sites.get(s),
    });
  };
  if (ir) {
    for (const e of ir.elements) if (e.kind !== "wall") add(e);
    for (const w of ir.walls) add(w);
  }
  chargeSteps(ir?.instances?.length ?? 0);
  return { byId, furniture, present: !!ir, instances: new Set(ir?.instances?.map((i) => i.name)) };
}

type Inventory = ReturnType<typeof inventory>;
type Pairs = NonNullable<ReturnType<typeof pairFurniture>>;

function buckets(facts: Iterable<Fact>, key: "shape" | "scope" | "statement" | "label") {
  const groups = new Map<string, Fact[]>();
  for (const f of facts) {
    const group = groups.get(f[key]);
    if (group) group.push(f);
    else groups.set(f[key], [f]);
  }
  return groups;
}

/** Omit an old id only on positive evidence of continuity at that id. Match
 * only on uncontradicted evidence, remove only after comparison rules out all
 * successors, and report every other old id as undecided.
 *
 * First prove a single numeric edit preserved the expansion of every site.
 * Otherwise require a unique equal body, with no competing declaration or
 * parameter move. Furniture must also agree with the existing impact pairs. */
function compareLevel(
  level: Level,
  a: Inventory,
  b: Inventory,
  pairs: Pairs,
  out: Delta[],
  edit: ReturnType<typeof editEvidence>,
) {
  const stable =
    edit.stable &&
    a.byId.size === b.byId.size &&
    [...a.byId.values()].every((f) => {
      const slot = b.byId.get(f.e.id);
      return (
        slot && slot.scope === f.scope && slot.written === f.written && f.site !== undefined && f.site === slot.site
      );
    });
  if (stable) {
    // A labelled object jumping past another labelled peer can also be a
    // replacement reusing the name. Preserve that doubt on a direct edit.
    const order = (side: Inventory) =>
      [...side.byId.values()]
        .flatMap(({ e, scope }) =>
          "label" in e && e.label && "at" in e && e.at ? [{ scope, id: e.id, x: e.at.x, y: e.at.y }] : [],
        )
        .sort((x, y) => (x.scope < y.scope ? -1 : x.scope > y.scope ? 1 : x.x - y.x || x.y - y.y));
    if (edit.parameters) return;
    const after = order(b);
    if (order(a).every((x, i) => after[i]?.id === x.id)) return;
  }
  const free = (here: Inventory, there: Inventory) =>
    [...here.byId.values()].filter((f) => !f.written || !there.byId.get(f.e.id)?.written);
  const old = free(a, b),
    available = free(b, a);
  const from = buckets(old, "shape"),
    to = buckets(available, "shape");
  const source = buckets(old, "statement"),
    target = buckets(available, "statement");
  const oldLabels = buckets(old, "label"),
    newLabels = buckets(available, "label");
  const beforeScopes = buckets(old, "scope"),
    afterScopes = buckets(available, "scope");
  const claimed = new Set<Fact>();
  const pending: Fact[] = [];
  for (const [scope, as] of beforeScopes) {
    const bs = afterScopes.get(scope) ?? [];
    // Partial overlap after a shift (with or without a deletion) can put a
    // neighbour at exactly the old location. Account for the whole smaller side.
    const included = (xs: Fact[], other: Map<string, Fact[]>, own: Map<string, Fact[]>) =>
      xs.every((f) => (other.get(f.shape)?.length ?? 0) >= own.get(f.shape)!.length);
    // A parameter edit in another scope cannot displace a whole unchanged set of unique declarations.
    const intact =
      as.length === bs.length &&
      as.every((f) => {
        const slot = b.byId.get(f.e.id);
        return slot?.shape === f.shape && slot.statement === f.statement && source.get(f.statement)?.length === 1;
      });
    const complete = as.length <= bs.length ? included(as, to, from) : included(bs, from, to);
    for (const f of as) {
      const before = f.e.id;
      const equal = to.get(f.shape);
      const t = equal?.[0];
      // A label may change, but a surviving name pointing elsewhere conflicts
      // with a body match. Neither the name nor the geometry wins that dispute.
      const agrees =
        t &&
        (f.label === t.label || ((!f.label || !newLabels.has(f.label)) && (!t.label || !oldLabels.has(t.label)))) &&
        (f.statement === t.statement || (!target.has(f.statement) && !source.has(t.statement)));
      if (
        !f.written &&
        t &&
        agrees &&
        from.get(f.shape)!.length === 1 &&
        equal?.length === 1 &&
        (!edit.parameters || intact) &&
        (complete ||
          (before === t.e.id &&
            f.statement === t.statement &&
            source.get(f.statement)?.length === 1 &&
            target.get(t.statement)?.length === 1)) &&
        (f.e.kind !== "furniture" || t.written || pairs.partner.get(f.e) === t.e)
      ) {
        claimed.add(t);
        if (before !== t.e.id)
          out.push({
            level,
            kind: f.e.kind,
            before,
            status: "matched",
            after: t.e.id,
            ...(b.byId.has(before) ? { reused: true } : {}),
          });
      } else pending.push(f);
    }
  }

  const left = buckets(
    available.filter((f) => !claimed.has(f)),
    "scope",
  );
  const lists = new Map<Fact[], string[]>();
  for (const f of pending) {
    const before = f.e.id;
    const row = { level, kind: f.e.kind, before };
    const slot = b.byId.get(before);
    const missing = !b.present || (f.e._instance && !b.instances.has(f.e._instance));
    const equal = to.get(f.shape);
    const choices = equal ?? left.get(f.scope);
    if (!choices) {
      if (missing) out.push({ ...row, status: "undecided", after: null, candidates: [] });
      else out.push({ ...row, status: "removed", after: null, ...(slot ? { reused: true } : {}) });
      continue;
    }
    let candidates = lists.get(choices);
    if (!candidates) {
      chargeSteps(choices.length * (2 + Math.ceil(Math.log2(choices.length))));
      for (const c of choices) chargeSteps(2 * c.e.id.length);
      candidates = choices.map((c) => c.e.id).sort();
      lists.set(choices, candidates);
    }
    const reused =
      slot && (claimed.has(slot) || slot.scope !== f.scope || (equal && slot.shape !== f.shape && !edit.parameters));
    out.push({ ...row, status: "undecided", after: null, candidates, ...(reused ? { reused: true } : {}) });
  }
}

// The first row owns the list. Later rows refer to its zero-based index in
// the sorted result. Each target occurs in at most one body and one scope list.
function compact(out: Delta[]) {
  if (!out.length) return undefined;
  out.sort((x, y) => (x.level ?? 0) - (y.level ?? 0) || (x.before < y.before ? -1 : x.before > y.before ? 1 : 0));
  const first = new Map<string[], number>();
  out.forEach((row, i) => {
    if (row.status !== "undecided" || !Array.isArray(row.candidates)) return;
    const ref = first.get(row.candidates);
    if (ref === undefined) first.set(row.candidates, i);
    else row.candidates = ref;
  });
  return out;
}

/** One building-wide meter, including every upper floor. Reuse the primary pairs when
 * both primaries are this level, and the same loop index for every other storey.
 * Omit primary for a standalone comparison. Null records that pairing ran out of steps. */
export function idDeltas(a: Draft, b: Draft, primary?: Pairs | null): IdDeltas | undefined {
  const exhausted = { status: "undecided", reason: "budget" } as const;
  if (!a.ir || !b.ir) return undefined;
  if (primary === null || (primary && "signal" in primary.loops)) return exhausted;
  const result = withStepMeter(0, () => {
    chargeSteps(1 + 16 * (a.levels.length + b.levels.length));
    let loops: LoopSites | undefined = primary?.loops;
    const aa = declarations(a.plan),
      bb = declarations(b.plan);
    const edit = editEvidence(aa, bb);
    const before = floors(a);
    const after = floors(b);
    const out: Delta[] = [];
    for (const [level, x] of before) {
      const y = after.get(level);
      const main = primary && x === a.ir && y === b.ir;
      // Reserve all linear passes and sorting, including the pairing work on other floors.
      chargeSteps(
        (main ? 64 : 208) * (x.elements.length + x.walls.length + (y?.elements.length ?? 0) + (y?.walls.length ?? 0)),
      );
      const old = inventory(aa, x, a.index);
      const next = inventory(bb, y, b.index);
      old.furniture.plan = a.plan;
      next.furniture.plan = b.plan;
      const pairs: Pairs | undefined = main ? primary : pairFurniture(old.furniture, next.furniture, loops);
      if (!pairs || "signal" in pairs.loops) return exhausted;
      loops = pairs.loops;
      compareLevel(level, old, next, pairs, out, edit);
    }
    return compact(out);
  });
  return "signal" in result ? exhausted : result.value;
}
