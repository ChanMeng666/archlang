/** Shared comparison of resolved elements. Never change a resolver id or a lock key. */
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
  | { status: "undecided"; after: null; candidates: string[] }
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
  statement?: string;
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
function inventory(ir: ResolvedPlan | undefined, index: StatementIndex | undefined) {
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
    byId.set(e.id, { e, scope, shape, written: idWritten(e, index), statement });
  };
  if (ir) {
    for (const e of ir.elements) if (e.kind !== "wall") add(e);
    for (const w of ir.walls) add(w);
  }
  return { byId, furniture };
}

type Inventory = ReturnType<typeof inventory>;
type Pairs = NonNullable<ReturnType<typeof pairFurniture>>;

function buckets(facts: Iterable<Fact>, key: "shape" | "scope") {
  const groups = new Map<string, Fact[]>();
  for (const f of facts) {
    const group = groups.get(f[key]);
    if (group) group.push(f);
    else groups.set(f[key], [f]);
  }
  return groups;
}

function samePosition(a: ResolvedElement, b: ResolvedElement) {
  if (a.kind === "wall" && b.kind === "wall") return keyOf([a.points, a.arcs]) === keyOf([b.points, b.arcs]);
  if (a.kind === "room" && b.kind === "room" && (a.poly || b.poly)) return keyOf(a.poly) === keyOf(b.poly);
  return (
    "at" in a &&
    "at" in b &&
    a.at &&
    b.at &&
    typeof a.at.x === "number" &&
    typeof a.at.y === "number" &&
    a.at.x === b.at.x &&
    a.at.y === b.at.y
  );
}

/** An explicit id retained on both sides is reserved before considering an anonymous
 * object. A different written id cannot take over its authority. For furniture, even
 * a unique equal body must agree with the existing pairing. Multiset cancellation,
 * expansion order and a sole remaining piece alone cannot establish identity. */
function compareLevel(level: Level, a: Inventory, b: Inventory, pairs: Pairs, out: Delta[]) {
  const free = (here: Inventory, there: Inventory) =>
    [...here.byId.values()].filter((f) => !f.written || !there.byId.get(f.e.id)?.written);
  const from = buckets(free(a, b), "shape");
  const available = free(b, a);
  const to = buckets(available, "shape");
  const anonymousShapes = new Set(available.filter((f) => !f.written).map((f) => f.shape));
  const unmatched: Fact[] = [];
  const claimed = new Set<Fact>();
  for (const [shape, group] of from) {
    const targets = to.get(shape) ?? [];
    // No change to this whole set of spellings. No need to assign identities to copies.
    if (group.length === targets.length && group.every((f) => b.byId.get(f.e.id)?.shape === shape)) {
      for (const t of targets) claimed.add(t);
      continue;
    }
    const f = group[0]!;
    const t = targets[0];
    // A whole row can move by its own pitch. In that case an adjacent piece stands
    // where this one stood, but the unchanged statement still drives this piece.
    if (group.length === 1 && targets.length <= 1 && f.e.kind === "furniture") {
      const paired = pairs.partner.get(f.e);
      if (paired?.id === f.e.id && f.statement && f.statement === b.byId.get(paired.id)?.statement) continue;
    }
    if (
      group.length === 1 &&
      targets.length === 1 &&
      t &&
      !f.written &&
      (f.e.kind !== "furniture" || t.written || pairs.partner.get(f.e) === t.e)
    ) {
      claimed.add(t);
      out.push({
        level,
        kind: f.e.kind,
        before: f.e.id,
        status: "matched",
        after: t.e.id,
        ...(b.byId.has(f.e.id) ? { reused: true } : {}),
      });
    } else {
      for (const old of group) unmatched.push(old);
    }
  }
  const left = buckets(
    available.filter((f) => !claimed.has(f)),
    "scope",
  );
  for (const f of unmatched) {
    const before = f.e.id;
    const slot = b.byId.get(before);
    const equal = to.get(f.shape);
    const choices = equal ?? left.get(f.scope) ?? [];
    // A parameter or an instance transform can move the entire declaration in place.
    // An equal body at a different address takes precedence over this observation.
    if (
      !equal &&
      from.get(f.shape)!.length === 1 &&
      slot &&
      !claimed.has(slot) &&
      slot.scope === f.scope &&
      slot.written === f.written
    ) {
      if (f.statement && f.statement === slot.statement) continue;
      // An in-place resize or a change of swing does not reassign an address.
      // Only use this to suppress noise, never to choose a new id.
      if (samePosition(f.e, slot.e)) continue;
    }
    if (f.written && !anonymousShapes.has(f.shape)) continue;
    const row = { level, kind: f.e.kind, before };
    if (!choices.length) {
      out.push({ ...row, status: "removed", after: null, ...(slot ? { reused: true } : {}) });
      continue;
    }
    // An ambiguous group can be quadratic on the wire. Pay for each list, its
    // strings in both JSON and text, and the sort before materialising the list.
    chargeSteps(choices.length * (2 + Math.ceil(Math.log2(choices.length))));
    for (const c of choices) chargeSteps(2 * c.e.id.length);
    const candidates = choices.map((c) => c.e.id).sort();
    out.push({
      ...row,
      status: "undecided",
      after: null,
      candidates,
      ...(slot && !candidates.includes(before) ? { reused: true } : {}),
    });
  }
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
      const old = inventory(x, a.index);
      const next = inventory(y, b.index);
      old.furniture.plan = a.plan;
      next.furniture.plan = b.plan;
      const pairs: Pairs | undefined = main ? primary : pairFurniture(old.furniture, next.furniture, loops);
      if (!pairs || "signal" in pairs.loops) return exhausted;
      loops = pairs.loops;
      compareLevel(level, old, next, pairs, out);
    }
    return out.length
      ? out.sort((x, y) => (x.level ?? 0) - (y.level ?? 0) || (x.before < y.before ? -1 : x.before > y.before ? 1 : 0))
      : undefined;
  });
  return "signal" in result ? exhausted : result.value;
}
