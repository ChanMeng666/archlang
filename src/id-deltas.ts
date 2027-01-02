/**
 * Shared comparison of resolved elements. Never change a resolver id or a lock key.
 * The step meter pays for pairing, declaration and storey indexes and shared candidate lists
 * before allocation.
 */
import { frontsOfBack } from "./elements/back-line.js";
import { seatingOf } from "./elements/seating.js";
import { channelOf } from "./elements/shower-drain.js";
import { revealText } from "./elements/reveal.js";
import type { Binding, ScopeAt, ScopeTrace } from "./scope-trace.js";
import type { BindingSide } from "./impact-bindings.js";
import { isPluginStatement } from "./parser.js";
import { followsWalls } from "./roof-support.js";
import { CLEAR_ZONES } from "./ast.js";
import type { ComponentDef, PlanNode, Statement } from "./ast.js";
import { type StatementIndex, walkComponents } from "./analyze/depends.js";
import { statementReads } from "./cursor-reads.js";
import { statementBodies } from "./cursor-walk.js";
import { BUILTIN_REGISTRY } from "./registry.js";
import type { RoofDiff } from "./diff-roofs.js";
import { matchingVertex, sameCoordinate } from "./diff-shape.js";
import { BUILTIN_NAMES } from "./builtins.js";
import { type Calls, calledIn, moduleBindings } from "./import.js";
import { pushAll } from "./many.js";
import { chargeSteps, type Expr, MAX_NEST_DEPTH, StepLimitSignal, type Value, withStepMeter } from "./expr.js";
import { isPluginElement } from "./ir/side-tables.js";
import { fmt3 } from "./num-format.js";
import { tailEdge } from "./vertical.js";
import { opensInMiddle } from "./analyze/door-pair-spans.js";
import { segmentDirAt } from "./geometry.js";
import { FAMILY_OF } from "./elements/fixtures-glyphs.js";
import type {
  RClearAllow,
  RDoor,
  ResolvedElement,
  ResolvedLevel,
  ResolvedPlan,
  RFurniture,
  ROpening,
  RWall,
} from "./ir.js";

/** The `_` fields the core stamps on a resolved element of any kind (zone, file, instance,
 *  placement, authorship, the error value): its bookkeeping, never a plugin's value. */
const CORE_STAMPS: ReadonlySet<string> = new Set([
  "_zone",
  "_file",
  "_instance",
  "_component",
  "_placement",
  "_written",
  "_idAuthored",
  "_idWritten",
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
function stripped(v: unknown, plugin = false, other?: unknown): unknown {
  if (Array.isArray(v)) return v.map((x, i) => stripped(x, plugin, Array.isArray(other) ? other[i] : undefined));
  if (plugin && v instanceof Map)
    return { "\u0000map": [...v].map(([k, x]) => [stripped(k, true), stripped(x, true)]) };
  if (plugin && v instanceof Set) return { "\u0000set": [...v].map((x) => stripped(x, true)) };
  if (v !== null && typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      const drop = plugin
        ? ((k === "span" || k.endsWith("Span")) && isSpan(val)) || CORE_STAMPS.has(k)
        : k === "span" || k === "line" || k.endsWith("Span") || k.startsWith("_");
      if (drop) continue;
      const ref = (other as Record<string, unknown> | undefined)?.[k];
      out[k] =
        (k === "x" || k === "y") && typeof val === "number" && typeof ref === "number" && sameCoordinate(val, ref)
          ? ref
          : stripped(val, plugin, ref);
    }
    return out;
  }
  return v;
}
export const keyOf = (v: unknown, plugin = false): string => JSON.stringify(stripped(v, plugin)) ?? "";

export { sameCoordinate };

/** A tolerance is not transitive. Keep exact keys for indexing candidates and for plugins.
 *  Compare paired core fingerprints against each other, never against a rounding grid:
 *  coordinates a fraction of a step apart can straddle any grid line. */
export function sameFingerprint(a: string, b: string, plugin = false): boolean {
  if (a === b) return true;
  if (plugin || !a.includes('"x":') || !b.includes('"x":')) return false;
  chargeSteps(a.length + b.length);
  const left = JSON.parse(a);
  const right = JSON.parse(b);
  if (
    left.kind === "room" &&
    right.kind === "room" &&
    !left.circle &&
    !right.circle &&
    left.poly?.length &&
    right.poly?.length
  ) {
    if (left.poly.length !== right.poly.length) return false;
    const start = matchingVertex(left.poly, right.poly[0]);
    if (start < 0) return false;
    if (start > 0) left.poly = left.poly.slice(start).concat(left.poly.slice(0, start));
  }
  return JSON.stringify(stripped(left, false, right)) === b;
}

/** A piece's `seating` in words, on the printed lattice. An outline's edge has no name that survives an edit: see
 *  {@link seatedEdge}. */
export function seatingText({ _seating: s }: RFurniture): string {
  if (!s) return "none";
  const side = typeof s.edge === "string" ? `${s.edge} ` : "";
  const behind = s.behind === undefined ? "" : ` clear behind ${fmt3(s.behind)} mm`;
  return `${side}stools ${s.stools} overhang ${fmt3(s.overhang)} mm${behind}`;
}

/** The fronts of a piece drawn from its back line, in words: the ways they face, whichever end the line is written
 *  from, and the depth. Its outline says where they are. */
export function backText({ _back: back }: RFurniture): string {
  if (!back) return "none";
  const ways = frontsOfBack(back).map(({ facing: u }) =>
    u.x > 0 ? "right" : u.x < 0 ? "left" : u.y > 0 ? "down" : "up",
  );
  return `facing ${ways.sort().join(", ")} depth ${fmt3(back.depth)} mm`;
}

/** The outline of a back line with a bend, which starts where the line does: walked with the piece on the line's left, so
 *  that the same piece written from the other end with the other `side` is the same outline. At most 12 corners. */
function walkedOutline({ _back: back, poly }: RFurniture): RFurniture["poly"] {
  const ends = back!.points.length;
  if (back!.side !== "right" || poly!.length !== 2 * ends) return poly;
  return [...poly!.slice(0, ends).reverse(), ...poly!.slice(ends).reverse()];
}

/** Which edge is seated, whatever corner the outline starts from and wherever the piece stands: no two edges of an
 *  outline that turns one way face the same way. */
export function seatedEdge(f: RFurniture): string {
  const row = seatingOf(f);
  return row ? `${fmt3(row.out.x)},${fmt3(row.out.y)}` : "";
}

/** A shower's `drain channel` in words, on the printed lattice: where the channel lies, whatever the turn of the piece
 *  and the edge it is written from. */
export function drainText(f: RFurniture): string {
  if (!f._drain) return "none";
  const { centre, along, length } = channelOf(f);
  const [dx, dy] = [centre.x - f.at.x, centre.y - f.at.y];
  return `channel ${fmt3(length)} mm along ${along}, its middle ${fmt3(dx)},${fmt3(dy)} mm from the top left of the shower`;
}

/** A tall cabinet's `sections` in words, on the printed lattice. */
export const sectionsText = ({ sections: s }: RFurniture): string =>
  s ? `${fmt3(s.height)} mm (${s.items.map((i) => `${i.kind} ${fmt3(i.height)}`).join(", ")})` : "none";

/** What the `allow` of one clear zone lets in: families, not words, in an order of their own, since neither the
 *  alias written nor the order of the clauses changes what is let in. */
export const allowKey = (list: readonly RClearAllow[] | undefined): string =>
  (list ?? [])
    .map((a) => `${FAMILY_OF.get(a.kind) ?? a.kind}${a.within === undefined ? "" : ` within ${fmt3(a.within)}`}`)
    .sort()
    .join(", ");

/**
 * What the source says of an element that the resolver keeps under `_`, where {@link keyOf} drops it with
 * the bookkeeping (RM9.546), and that the drawing or a check reads: each in the form it takes effect in. A
 * number is as it prints (`0.3` and `0.1 + 0.2` are one clearance), and the end a run is boarded at is the
 * same whether a frame carried it or not. A `sill`, `head` or `facing` counts though it says what the plan
 * already had: `W_BALCONY_NO_DOOR`, `W_OPENING_ABOVE_ROOF`, `W_OPENING_ABOVE_LINING` and the seat rules ask whether it is written.
 *
 * What a `dim radius` or a `roof overhang` measures is compared as yes or no, never by the wall's id: an
 * automatic one renumbers when a wall is added, and another wall's line shows in the points and the ring.
 * Left out, because no finding depends on it: how a position or turn that came out the same was written
 * (`against`, `on … at`, `rotate 0`). A sliding door's reflected track is left out too: its `swing` turns with it.
 */
export function writtenAside(e: ResolvedElement): Record<string, unknown> {
  const printed = (v: number | undefined): string | null => (v === undefined ? null : fmt3(v));
  switch (e.kind) {
    case "furniture":
      return {
        mirror: e._mirror,
        clear: CLEAR_ZONES.map((zone) => printed(e._clear?.[zone])),
        ...(CLEAR_ZONES.some((zone) => e._clear?.[`${zone}Allow`])
          ? { allow: CLEAR_ZONES.map((zone) => allowKey(e._clear?.[`${zone}Allow`])) }
          : {}),
        ...(e._clear?.corners ? { corners: allowKey(e._clear.cornersAllow) } : {}),
        ...(e._back ? { back: backText(e), ...(e.poly ? { poly: walkedOutline(e) } : {}) } : {}),
        ...(e._seating ? { seating: [seatedEdge(e), seatingText(e)] } : {}),
        ...(e._drain ? { drain: drainText(e) } : {}),
        // In place of the piece's own numbers, so that a sum and the number it comes to are one height.
        ...(e.sections ? { sections: sectionsText(e) } : {}),
        facing: e._facing,
      };
    case "stair":
      return { mirror: e._mirror, tail: tailEdge(e) };
    case "elevator":
    case "escalator":
      return { tail: tailEdge(e) };
    case "dim":
      // A call-out on its own line reads the reflection (`src/elements/dim.ts`).
      return { curve: e._curve !== undefined, ...(e.offset === 0 ? { mirror: e._mirror } : {}) };
    case "door":
    case "opening":
      return { headWritten: printed(e._head) };
    case "window":
      return {
        corner: e._corner?.at,
        sillWritten: e._sillAuthored,
        headWritten: printed(e._head),
        reveal: e._reveal && revealText(e._reveal),
      };
    case "roof":
      return { follows: followsWalls(e) };
    case "route":
      return { shown: e._shown };
    default:
      return {};
  }
}

/** Whether a door has no `swing` clause and still draws one face of its wall, the side its floor is on: a
 *  `garage` door whose panel reaches in, and the moving pair of a four-panel `glazed_sliding` door. */
export const facesFloor = (e: ResolvedElement): boolean =>
  e.kind === "door" && (e.doorKind === "garage" ? e.lift?.depth !== 0 : opensInMiddle(e));

/** `e` without the `swing` of a door that takes no such clause and is drawn by its floor: the word turns with the
 *  wall's direction while the door stays. {@link faceDetail} compares the face itself. */
export const asDrawn = (e: ResolvedElement): ResolvedElement =>
  !isPluginElement(e) && e.kind === "door" && (e.doorKind === "garage" || opensInMiddle(e))
    ? ({ ...e, swing: undefined } as unknown as RDoor)
    : e;

/** What changed of a door that only {@link facesFloor}, in words, where it is on the other face now: the two
 *  faces look away from each other, whichever way each wall is written or turned. */
export function faceDetail(a: RDoor, b: RDoor): string | undefined {
  if (!facesFloor(a) || !facesFloor(b) || !a.host || !b.host) return undefined;
  const [p, q] = [segmentDirAt(a.host, a.at), segmentDirAt(b.host, b.at)];
  const along = p.x * q.x + p.y * q.y;
  if (!((a.swing === b.swing ? along : -along) < 0)) return undefined;
  return b.doorKind === "garage" ? "overhead projection changed sides" : "panels changed sides";
}

/** {@link keyOf} with {@link writtenAside}: the pairing already accounts for the id. A plugin's
 *  element is its author's shape, and has every field in its key already. */
export const elementKey = (e: ResolvedElement, plugin = false): string =>
  keyOf(plugin || isPluginElement(e) ? e : { ...e, id: undefined, ...writtenAside(e) }, plugin);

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

/** Only meaningful within one comparison. A null key permits equal bodies to
 *  cancel but cannot establish movement. */
interface CallKey {
  path: number;
  statement: number;
  /** The path agrees only after a numeric argument or list entry was corrected. */
  corrected: boolean;
  /** The chain of calls and loops around the piece, without which turn of each; 0 where no loop is. */
  loop: number;
  /** The text of the functions, and of the `let`s made in a turn, that the calls read; 0 for none. Not
   *  part of the path: a rewritten `pos(i)` can still place the same turns, unless turns came or went
   *  with it ({@link pairFurniture}). */
  formulas: number;
  /** The values the calls read from names that are the same in every turn; 0 for none. Not part of the
   *  path either: `wing(w)` follows `w`, and so do the turns of `wing(i*3000+w)` while they are the same. */
  outer: number;
  /** The loop, with the items of the lists written out that round it; and the count of the turn. */
  group: number;
  turn: number;
  /** The entries that are computed or named, as written, of the lists written out: two of them may give one
   *  number, `A*1` in one draft and `B*1` in the other. */
  entries: number;
}
export type FurnitureCalls = ReadonlyMap<RFurniture, CallKey | null | "budget">;

/** Group literal edits within the block that owns the calls. An unknown while
 * iteration cannot identify a call, even when only one iteration emitted a piece. */
type LiteralSite = { node: Statement; args: Expr[]; whole: object };
function callContexts(plan: PlanNode, intern: (key: string) => number) {
  const contexts = new Map<object, number | null>();
  const groups = new Map<number, LiteralSite[]>();
  const pending: { body: readonly Statement[]; parent: number | null }[] = [];
  const enqueue = (body: readonly Statement[], parent: number | null) => {
    if (!body.length) return;
    chargeSteps(body.length);
    pending.push({ body, parent });
  };
  enqueue(plan.body, 0);
  const seen = new Set<ComponentDef>();
  walkComponents(plan.components, (c) => {
    chargeSteps(1);
    if (seen.has(c)) return;
    seen.add(c);
    chargeSteps(c.name.length + (c.file?.length ?? 0));
    enqueue(c.body, intern(JSON.stringify([c.file, c.name])));
  });
  while (pending.length) {
    const { body, parent } = pending.pop()!;
    for (const s of body) {
      if (s.kind === "instance" || s.kind === "furniture") contexts.set(s, parent);
      if (parent === null || s.kind === "while") {
        for (const list of statementBodies(s)) enqueue(list, null);
        continue;
      }
      if (s.kind === "instance" || s.kind === "let" || s.kind === "for") {
        const list = s.kind === "for" ? s.iter : s.kind === "let" ? s.value : undefined;
        const args = s.kind === "instance" ? s.args : list?.t === "arr" ? list.items : undefined;
        if (args) {
          const name = s.kind === "for" ? s.varName : s.name;
          chargeSteps(1 + name.length);
          const id = intern(JSON.stringify([parent, s.kind, name]));
          const group = groups.get(id) ?? [];
          group.push({ node: s, args, whole: list ?? s });
          groups.set(id, group);
        }
      }
      if (s.kind === "if") {
        reserveValue(s.cond);
        const test = intern(keyOf(s.cond));
        enqueue(s.then, intern(`then:${parent}:${test}`));
        if (s.else) enqueue(s.else, intern(`else:${parent}:${test}`));
      } else if (s.kind === "level") enqueue(s.body, intern(`level:${parent}:${s.level}`));
      else if (s.kind === "zone") {
        chargeSteps(1 + (s.id?.length ?? 0));
        enqueue(s.body, intern(`zone:${parent}:${s.id}`));
      } else for (const list of statementBodies(s)) enqueue(list, parent);
    }
  }
  return { contexts, groups };
}

/** The one number that differs between two sums of the same terms in the same order. Only a term: a
 * factor, a subscript or a function's argument can pick another piece (`X[1]`, `i * 3000`). One pass. */
function offsetEdit(a: Expr, b: Expr, site: (s: object) => number) {
  const terms = (root: Expr) => {
    const out: { e: Expr; sign: number }[] = [];
    const todo = [{ e: root, sign: 1 }];
    while (todo.length) {
      const { e, sign } = todo.pop()!;
      chargeSteps(1);
      if (e.t === "bin" && (e.op === "+" || e.op === "-"))
        todo.push({ e: e.r, sign: e.op === "-" ? -sign : sign }, { e: e.l, sign });
      else if (e.t === "unary" && e.op === "-") todo.push({ e: e.e, sign: -sign });
      else out.push({ e, sign });
    }
    return out;
  };
  const [xs, ys] = [terms(a), terms(b)];
  if (xs.length !== ys.length) return undefined;
  let edit: { from: number; to: number } | undefined;
  for (const [i, { e: x, sign }] of xs.entries()) {
    const y = ys[i]!.e;
    // `"Room " + 1` is a name, not a place.
    if (sign !== ys[i]!.sign || x.t === "str") return undefined;
    if (x.t === "num" && y.t === "num") {
      if (x.value === y.value) continue;
      if (edit) return undefined;
      edit = { from: x.value, to: y.value };
    } else if (site(x) !== site(y)) return undefined;
  }
  return edit;
}

/** One numeric correction among otherwise identical calls, or in one flat list of
 * distinct numbers among otherwise identical lists. The corrected number must stand in no
 * list beside it. No deletion, insertion or duplicate is evidence. */
function corrections(a: Map<number, LiteralSite[]>, b: Map<number, LiteralSite[]>, site: (s: object) => number) {
  const calls = new Map<object, number>();
  const lists = new Map<object, { from: number; to: number }>();
  groups: for (const [id, before] of a) {
    const after = b.get(id);
    if (!after || before.length !== after.length) continue;
    chargeSteps(before.length);
    let changed: number | undefined;
    const same = new Set<number>();
    const beside = new Set<number>();
    for (const [i, entry] of before.entries()) {
      if (site(entry.whole) === site(after[i]!.whole)) {
        same.add(site(entry.whole));
        if (entry.node.kind !== "instance") {
          chargeSteps(entry.args.length);
          for (const e of entry.args) if (e.t === "num") beside.add(e.value);
        }
        continue;
      }
      if (changed !== undefined) continue groups;
      changed = i;
    }
    if (changed === undefined) continue;
    const x = before[changed]!;
    const y = after[changed]!;
    const list = x.node.kind !== "instance";
    if (x.args.length !== y.args.length) continue;
    if (!list && (same.has(site(x.node)) || same.has(site(y.node)))) continue;
    chargeSteps(x.args.length);
    let edit: { from: number; to: number } | undefined;
    const used = new Set<number>();
    for (const [i, arg] of x.args.entries()) {
      const next = y.args[i]!;
      if (arg.t !== "num" || next.t !== "num") {
        if (!list && site(arg) === site(next)) continue;
        const offset = list || edit ? undefined : offsetEdit(arg, next, site);
        if (!offset) continue groups;
        edit = offset;
      } else if (arg.value !== next.value) {
        if (edit) continue groups;
        edit = { from: arg.value, to: next.value };
      } else if (list) {
        if (used.has(arg.value)) continue groups;
        used.add(arg.value);
      }
    }
    if (!edit || [used, beside].some((xs) => xs.has(edit.from) || xs.has(edit.to))) continue;
    if (list) lists.set(y.node, edit);
    else calls.set(y.node, site(x.node));
  }
  return { calls, lists };
}

/** Read the actual variables behind a subscript, including those reached through
 * local aliases and component parameters. Compare the table and the selector,
 * leaving an independent offset out of the identity. `formulas` and `outer` are as on
 * {@link CallKey}. */
interface Inputs {
  key: number;
  formulas: number;
  outer: number;
}
const NO_INPUTS: Inputs = { key: 0, formulas: 0, outer: 0 };

function subscriptKeys(intern: (key: string) => number) {
  type Index = Extract<Expr, { t: "index" }>;
  const facts = new Map<object, { names: Set<string>; indices: Index[] }>();
  const inspect = (node: object) => {
    const old = facts.get(node);
    if (old) return old;
    const names = new Set<string>();
    const indices: Index[] = [];
    reserveStatement(node, (v) => {
      const e = v as Expr;
      if (e.t === "ref") names.add(e.name);
      if (e.t === "call") names.add(e.callee);
      if (e.t === "index") indices.push(e);
    });
    const result = { names, indices };
    facts.set(node, result);
    return result;
  };
  const tables = new Map<object, number>();
  /** The number or list an expression gives: a name of one value, arithmetic on those, an entry of a
   *  table. Undefined for anything else, which then identifies nothing. Two passes over the expression. */
  const readValue = (root: Expr, bindings: ReadonlyMap<string, Binding>): Value | undefined => {
    const order = [root];
    for (const e of order) {
      chargeSteps(1);
      if (e.t === "index") order.push(e.base, e.idx);
      else if (e.t === "unary") order.push(e.e);
      else if (e.t === "bin") order.push(e.l, e.r);
    }
    const got = new Map<Expr, Value | undefined>();
    const number = (e: Expr): number | undefined => {
      const v = got.get(e);
      return v?.t === "num" ? v.v : undefined;
    };
    for (const e of order.reverse()) {
      let v: Value | undefined;
      if (e.t === "num") v = { t: "num", v: e.value };
      else if (e.t === "ref") {
        const b = bindings.get(e.name);
        v = b?.values.length === 1 ? b.values[0] : undefined;
      } else if (e.t === "index") {
        const [base, i] = [got.get(e.base), number(e.idx)];
        v = base?.t === "arr" && i !== undefined ? base.v[i] : undefined;
      } else if (e.t === "unary" || e.t === "bin") {
        const [x, y] = e.t === "unary" ? [0, number(e.e)] : [number(e.l), number(e.r)];
        if (x !== undefined && y !== undefined) {
          if (e.op === "+") v = { t: "num", v: x + y };
          else if (e.op === "-") v = { t: "num", v: x - y };
          else if (e.op === "*") v = { t: "num", v: x * y };
        }
      }
      got.set(e, v);
    }
    return got.get(root);
  };
  /** A table of numbers, or of rows of them at most four deep, as text: level by level, each list as
   *  its length, so two tables share a text only when they are equal. */
  const tableText = (table: Value, words = false): string | undefined => {
    const out: string[] = [];
    let level: Value[] = [table];
    for (let depth = 0; level.length > 0; depth++) {
      if (depth > 4) return undefined;
      const next: Value[] = [];
      for (const v of level) {
        chargeSteps(1);
        if (v.t === "num") out.push(String(v.v));
        else if (v.t === "arr") {
          chargeSteps(v.v.length);
          out.push(`[${v.v.length}`);
          pushAll(next, v.v);
        } else if (words && (v.t === "bool" || v.t === "str")) {
          const text = JSON.stringify(v.v);
          chargeSteps(text.length);
          out.push(text);
        } else return undefined;
      }
      level = next;
    }
    return out.join();
  };
  const contents = new Map<Value, number>();
  /** A value by what it holds; 0 for a function, or a list that holds one. */
  const held = (value: Value): number => {
    let id = contents.get(value);
    if (id === undefined) {
      const text = tableText(value, true);
      id = text === undefined ? 0 : intern(`value:${text}`);
      contents.set(value, id);
    }
    return id;
  };
  const histories = new Map<Binding, number[]>();
  /** What a variable held up to `before`, each value in turn: a function or a list may have read an
   *  earlier one. 0 when one of them is a function or holds one. Each value is read once. */
  const history = (b: Binding, before: number): number => {
    let n = b.values.length;
    for (let low = 1; b.later && low < n; ) {
      chargeSteps(1);
      const mid = (low + n) >> 1;
      if (b.later[mid - 1]! < before) low = mid + 1;
      else n = mid;
    }
    let ids = histories.get(b);
    if (!ids) {
      ids = [];
      histories.set(b, ids);
    }
    while (ids.length < n) {
      chargeSteps(1);
      const id = held(b.values[ids.length]!);
      const last = ids.at(-1);
      ids.push(last === undefined ? id : last && id && intern(`then:${last}:${id}`));
    }
    return ids[n - 1]!;
  };
  const known = new Map<object, Inputs | null>();
  const read = (trace: ScopeTrace, node: object, scope: ScopeAt["scope"], seq: number): Inputs | null => {
    const root = inspect(node);
    if (!trace.hasIndexedBindings && !trace.hasFormulas && !root.indices.length) return NO_INPUTS;
    const inputs = trace.find(scope, root.names, seq, true);
    let key = 0;
    let formulas = 0;
    const add = (indices: Index[], bindings: ReadonlyMap<string, Binding>) => {
      chargeSteps(indices.length);
      for (const { base, idx } of indices) {
        const values = readValue(base, bindings);
        if (values?.t !== "arr") return false;
        let id = tables.get(values);
        if (!id) {
          const text = tableText(values);
          if (text === undefined) return false;
          id = intern(text);
          tables.set(values, id);
        }
        const i = readValue(idx, bindings);
        if (i?.t !== "num") return false;
        key = intern(`index:${key}:${id}:${i.v}`);
      }
      return true;
    };
    if (!add(root.indices, inputs)) return null;
    chargeSteps(inputs.size);
    const pending = new Set(inputs.values());
    let turn = Number.POSITIVE_INFINITY;
    const written: [Binding, Expr][] = [];
    for (const b of pending) {
      chargeSteps(b.sources.length + b.exprs.size);
      for (const sources of b.sources) {
        chargeSteps(sources.length);
        for (const source of sources) pending.add(source);
      }
      for (const e of b.exprs) {
        if (b.stmt.kind === "for") turn = Math.min(turn, b.seq);
        else if (e.t !== "num") written.push([b, e]);
        const { indices } = inspect(e);
        if (!indices.length) continue;
        if (b.values.length !== 1 || b.sources.length !== 1) return null;
        const sources = b.sources[0]!;
        chargeSteps(sources.length);
        if (!add(indices, new Map(sources.map((r) => [r.name, r])))) return null;
      }
    }
    chargeSteps(written.length);
    for (const [b, e] of written)
      if (e.t === "fnlit" || b.seq > turn) formulas = intern(`formulas:${formulas}:${site(e)}`);
    // A name from outside the turns counts by what it held, whatever gave it: `W = 300` or `W = A + 200`.
    // One that holds a function, or was made in the turn, counts by what is written and what that reads.
    let outer = 0;
    const names = new Set(inputs.values());
    for (const b of names) {
      chargeSteps(1);
      if (b.stmt.kind === "for" && !b.later) continue;
      // One assigned again within a turn held the same there too, unless something was rewritten.
      const past = b.seq < turn || b.later ? history(b, seq) : 0;
      if (past) {
        outer = intern(`outer:${outer}:${past}`);
        continue;
      }
      chargeSteps(b.exprs.size + b.sources.length);
      for (const e of b.exprs) if (e.t !== "fnlit") outer = intern(`outer:${outer}:${site(e)}`);
      for (const sources of b.sources) {
        chargeSteps(sources.length);
        for (const source of sources) names.add(source);
      }
    }
    return { key, formulas, outer };
  };
  const inputs = (trace: ScopeTrace, at: ScopeAt | { call: object; from: ScopeAt["scope"]; seq: number }) => {
    let key = known.get(at);
    if (key === undefined) {
      key = "call" in at ? read(trace, at.call, at.from, at.seq) : read(trace, at.node!, at.scope, at.seq);
      known.set(at, key);
    }
    return key;
  };
  const sites = new Map<object, number>();
  const site = (node: object) => {
    let key = sites.get(node);
    if (key === undefined) {
      inspect(node);
      key = intern(keyOf(node));
      sites.set(node, key);
    }
    return key;
  };
  return { site, inputs, held };
}

/** Two drafts that hold the same elements in the same order, one text being the other with only its
 * numbers rewritten (`transform --scale`, which has compared them): each piece is the one of its own id. */
function sameProgram(a: Draft, b: Draft, before: BindingSide, after: BindingSide): boolean {
  const pieces = (side: Draft, { trace }: BindingSide) => {
    const out = new Map<string, RFurniture>();
    for (const { ir, level } of side.levels.length ? side.levels : [{ ir: side.ir!, level: undefined }]) {
      if (!trace.spend(1 + ir.elements.length)) return undefined;
      for (const f of ir.elements) if (f.kind === "furniture") out.set(`${level}:${f.id}`, f);
    }
    return out;
  };
  const [xs, ys] = [pieces(a, before), pieces(b, after)];
  if (!xs || !ys || xs.size !== ys.size || [...xs.keys()].some((k) => !ys.has(k))) return false;
  const numbered = (m: Map<string, RFurniture>) =>
    new Map(
      [...xs.keys()].map((k, path) => [
        m.get(k)!,
        { path, statement: 0, corrected: false, loop: 0, formulas: 0, outer: 0, group: 0, turn: 0, entries: 0 },
      ]),
    );
  a.calls = numbered(xs);
  b.calls = numbered(ys);
  return true;
}

/** Intern the actual chain of bare calls across drafts, including enclosing iterations.
 *  Use argument expressions so wing(w) survives a change to w. Keep long expressions
 *  out of per-piece keys. Only the comparison reads this trace. */
export function furnitureCalls(
  a: Draft,
  b: Draft,
  before: BindingSide,
  after: BindingSide,
  /** `numbersOnly`: {@link sameProgram}. `oneWord`: the drafts differ in one word, so a loop's count and a
   *  name its turns read cannot have been edited apart: `N` in `0..N` and in the pitch `W / N`. */
  { numbersOnly, oneWord }: { numbersOnly?: boolean; oneWord?: boolean },
): void {
  if (numbersOnly && sameProgram(a, b, before, after)) return;
  if (!before.trace.hasBareCalls && !after.trace.hasBareCalls) return;
  const run = withStepMeter(0, () => {
    const keys = new Map<string, number>();
    const intern = (key: string): number => {
      const n = keys.get(key) ?? keys.size + 1;
      keys.set(key, n);
      return n;
    };
    const { site, inputs, held } = subscriptKeys(intern);
    const x = callContexts(a.plan!, intern);
    const y = callContexts(b.plan!, intern);
    const edits = corrections(x.groups, y.groups, site);
    const index = (side: Draft, { trace, storeys }: BindingSide, { contexts }: typeof x) => {
      const out = new Map<RFurniture, CallKey | null>();
      if (!trace.hasBareCalls) return out;
      chargeSteps(1 + side.levels.length);
      for (const { ir, level } of side.levels.length ? side.levels : [{ ir: side.ir!, level: undefined }]) {
        const floor = storeys.get(level);
        chargeSteps(ir.elements.length);
        for (const f of ir.elements) {
          if (f.kind !== "furniture") continue;
          const at = floor?.elements.get(f.id);
          if (!at?.node) continue;
          let path = 0;
          let bare = false;
          let corrected = false;
          let known = true;
          let route = 0;
          let turned = false;
          let formulas = 0;
          let outer = 0;
          let group = 0;
          let turn = 0;
          let entries = 0;
          for (const frame of trace.expansion(at)) {
            if ("call" in frame) {
              bare = true;
              const { call, file } = frame;
              chargeSteps(1 + (file?.length ?? 0));
              const context = contexts.get(call);
              const correction = side === b ? edits.calls.get(call) : undefined;
              if (correction !== undefined) corrected = true;
              const key = correction ?? site(call);
              const reads = inputs(trace, frame);
              if (context == null || reads === null) known = false;
              path = intern(JSON.stringify([path, context, key, file, reads?.key]));
              route = intern(JSON.stringify(["call", route, context, key, file]));
              if (reads?.formulas) formulas = intern(`formulas:${formulas}:${reads.formulas}`);
              if (reads?.outer) outer = intern(`outer:${outer}:${reads.outer}`);
            } else {
              const { name, item, ref, list, counted, entry } = frame;
              chargeSteps(1 + name.length);
              route = intern(JSON.stringify(["loop", route, name]));
              turned = true;
              if (ref !== undefined) {
                chargeSteps(1 + name.length + ref.length);
                path = intern(JSON.stringify([path, name, "ref", ref]));
                group = intern(JSON.stringify(["group", group, "ref", ref]));
                // The turn is the name's; in a loop over a range round it, the value is an offset.
                outer = intern(`outer:${outer}:${held(item)}`);
                continue;
              }
              if (item.t !== "str" && item.t !== "num" && item.t !== "bool") {
                known = false;
                continue;
              }
              chargeSteps(1 + name.length + (item.t === "str" ? item.v.length : 0));
              const edit = side === b && list ? edits.lists.get(list) : undefined;
              const correction = edit && edit.to === item.v ? edit.from : undefined;
              if (correction !== undefined) corrected = true;
              const value = correction ?? item.v;
              path = intern(JSON.stringify([path, name, value]));
              if (entry && entry.t !== item.t) entries = intern(`entry:${entries}:${site(entry)}`);
              if (counted) turn = intern(JSON.stringify(["turn", turn, value]));
              else group = intern(JSON.stringify(["group", group, value]));
            }
          }
          if (!bare) continue;
          chargeSteps(1 + (f._file?.length ?? 0));
          const context = contexts.get(at.node);
          const reads = inputs(trace, at);
          path = intern(JSON.stringify([level, path, f._file, context, reads?.key]));
          if (reads?.formulas) formulas = intern(`formulas:${formulas}:${reads.formulas}`);
          if (reads?.outer) outer = intern(`outer:${outer}:${reads.outer}`);
          const whole = known && context != null && reads !== null;
          out.set(
            f,
            whole
              ? {
                  path,
                  statement: site(at.node),
                  corrected,
                  loop: turned ? intern(`loop:${level}:${route}`) : 0,
                  formulas,
                  outer: oneWord ? 0 : outer,
                  group: turn ? intern(`group:${level}:${route}:${group}`) : 0,
                  turn,
                  entries,
                }
              : null,
          );
        }
      }
      return out;
    };
    return [index(a, before, x), index(b, after, y)] as const;
  });
  if ("value" in run) {
    [a.calls, b.calls] = run.value;
    return;
  }
  // Discard both partial indexes. The trace can still tell which pieces
  // came from a bare call, without comparing any expressions or paths.
  for (const [side, { trace, storeys }] of [
    [a, before],
    [b, after],
  ] as const) {
    if (!trace.hasBareCalls) continue;
    const out = new Map<RFurniture, "budget">();
    side.calls = out;
    if (!trace.spend(1 + side.levels.length)) return;
    for (const { ir, level } of side.levels.length ? side.levels : [{ ir: side.ir!, level: undefined }]) {
      if (!trace.spend(ir.elements.length)) return;
      const floor = storeys.get(level);
      for (const f of ir.elements) {
        if (f.kind !== "furniture") continue;
        const at = floor?.elements.get(f.id);
        if (at && trace.inBareCall(at)) out.set(f, "budget");
      }
    }
  }
}

interface FurnitureSide {
  calls?: FurnitureCalls;
  metered?: boolean;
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
  if (plan) {
    walk(plan.body, undefined);
    walkComponents(plan.components, (c) => {
      chargeSteps(1);
      if (seen.has(c)) return;
      seen.add(c);
      walk(c.body, c.file);
    });
  }
  return sites;
}

/**
 * Pair the furniture that has no written id, whose automatic ids renumber when a statement is
 * added or removed. Only the private fingerprint maps change. The evidence, strongest first, within one
 * instance and category:
 *
 * 1. **Bare calls.** A retained call and statement have priority. A numeric correction
 *    or a single remaining pair with compatible labels must yield to equal pieces.
 *    Never pass an unpaired expansion to the positional or last-piece heuristics below.
 * 2. **The statement.** A single matching site on each side gives expansion order, so a
 *    parameter that moves a whole row moves every piece of it, even by its own pitch. When one
 *    statement in a loop makes another number of them, the first ones pair. Not when the pieces of
 *    the smaller side all have an equal one: those were listed in another order, came or went.
 * 3. **The same piece**, every resolved field equal (equal copies cancel as a multiset).
 * 4. **The same id, written on one side only.**
 * 5. **Looks and position**, each where it is unique on both sides. Looks (footprint, turn, label)
 *    win when they account for every piece left on both sides: two that swapped places. Else
 *    position, when it accounts for the smaller side. Else only a pair the two do not dispute.
 *    Before that, where position does not account for every piece on both sides: when it would pair two
 *    that carry different labels and looks give either one another partner, the looks pair. A labelled
 *    piece was put where another was taken away, or the other way round. The rest is then read afresh.
 * 6. **The only piece left** on both sides, unless the two carry different labels.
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
  const callOf = (side: FurnitureSide, f: RFurniture) => side.calls?.get(f);
  const statement = (side: FurnitureSide, f: RFurniture, pass: keyof FurnitureLoop): string | undefined => {
    if ("signal" in loops || callOf(side, f) !== undefined) return undefined;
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
  // The usual fingerprint without the positional id; a plugin's furniture keeps every own
  // field, as `readSide` fingerprinted it (AF27).
  const unnamed = (side: FurnitureSide, f: RFurniture): void => {
    if (side.metered) reserveValue(f);
    const plugin = side.pluginKinds.has(f.kind);
    side.fp.set(f.id, keyOf({ ...f, id: undefined, ...(plugin ? { mirror: f._mirror } : writtenAside(f)) }, plugin));
  };
  for (const side of [A, B]) {
    for (const f of side.bodies.values()) {
      if (f.kind !== "furniture") continue;
      // Retained written ids already have partners. An id written on only one
      // side of a bare call must still follow the call, even if a number is reused.
      if (f._idAuthored && (callOf(side, f) === undefined || written(side === A ? B : A, f.id))) continue;
      unnamed(side, f);
      // When call tracing stops, even equal-body cancellation must leave
      // ordinary pieces for the ordinary comparison.
      const group = callOf(side, f) === "budget" ? "budget:" + place(f) : place(f);
      let g = groups.get(group);
      if (!g) {
        g = { a: [], b: [] };
        groups.set(group, g);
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
    for (const b of [...bs].reverse()) if (!b._idAuthored) bucket(by, B.fp.get(b.id)!, b);
    for (const a of as) {
      if (a._idAuthored) continue;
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
  const compatible = (a: RFurniture, b: RFurniture) => !(a.label && b.label && a.label !== b.label);
  const uncertain = new Set<RFurniture>();
  for (const group of groups.values()) {
    let g = group;
    // Distinguish equal headers by their local definitions first. A definition
    // can itself be edited, so retry the remaining sites by header alone.
    if (!("signal" in loops)) {
      pairStatements(g, "bindings");
      pairStatements(free(g), "header");
    }
    // Group by the actual call before consulting geometry. Two occupants can have
    // exchanged places, or the survivor can now stand exactly where the other stood.
    const called = g.a.some((f) => callOf(A, f) !== undefined) || g.b.some((f) => callOf(B, f) !== undefined);
    if (called) {
      const paths = new Map<RFurniture, CallKey>();
      const fromCalls = (side: FurnitureSide, fs: RFurniture[]) =>
        fs.filter((f) => {
          const path = callOf(side, f);
          if (!path || path === "budget") return false;
          paths.set(f, path);
          return true;
        });
      const calls = { a: fromCalls(A, g.a), b: fromCalls(B, g.b) };
      const matches = uniquePairs(calls, (f) => {
        const key = paths.get(f)!;
        return `${key.path}:${key.statement}`;
      });
      // A loop has other turns than it had, and what places a turn was rewritten: a number of its call, a
      // formula, or the statement itself. Which of them was the first is no longer known, as with an entry
      // of a changed list: the first turn taken away and the rest moved one place draws the same.
      const turns = new Map<number, Set<number>>();
      for (const fs of [calls.a, calls.b])
        for (const f of fs) {
          const { path, loop } = paths.get(f)!;
          const own = turns.get(path) ?? new Set();
          turns.set(path, own.add(fs === calls.a ? loop : -loop));
        }
      const shifted = new Set<number>();
      for (const own of turns.values()) for (const loop of own) if (!own.has(-loop)) shifted.add(Math.abs(loop));
      // So does another value of a name from outside the loop, where a turn is known by its count alone.
      const counts = { a: new Map<number, Set<number>>(), b: new Map<number, Set<number>>() };
      for (const side of ["a", "b"] as const)
        for (const f of calls[side]) {
          const { group, turn } = paths.get(f)!;
          if (turn) counts[side].set(group, (counts[side].get(group) ?? new Set()).add(turn));
        }
      const recounted = new Set<number>();
      for (const [group, before] of counts.a) {
        const after = counts.b.get(group);
        if (after && (after.size !== before.size || [...before].some((t) => !after.has(t)))) recounted.add(group);
      }
      const lost = (a: RFurniture, b: RFurniture) => {
        const [x, y] = [paths.get(a)!, paths.get(b)!];
        if (shifted.has(x.loop) && (y.corrected || x.formulas !== y.formulas || x.statement !== y.statement))
          return true;
        if (a.at.x === b.at.x && a.at.y === b.at.y) return false;
        return x.entries !== y.entries || (recounted.has(x.group) && x.outer !== y.outer);
      };
      for (const [a, b] of matches)
        if (!paths.get(b)!.corrected && !lost(a, b) && (!a._idAuthored || !b._idAuthored)) pair(a, b);

      // Only a retained call and statement can beat an identical piece elsewhere.
      // Snapshot both sides before any inference, so the order of candidates cannot
      // hide an equal piece from another candidate.
      const remaining = free(g);
      const before = new Set(remaining.a.map((f) => A.fp.get(f.id)!));
      const after = new Set(remaining.b.map((f) => B.fp.get(f.id)!));
      const infer = (a: RFurniture, b: RFurniture) => {
        if (lost(a, b) || (a._idAuthored && b._idAuthored)) return;
        const x = A.fp.get(a.id)!;
        const y = B.fp.get(b.id)!;
        if (x !== y && (after.has(x) || before.has(y))) return;
        pair(a, b);
      };
      for (const [a, b] of matches) if (paths.get(b)!.corrected) infer(a, b);
      // An edit of the definition itself can leave a single compatible pair.
      for (const [a, b] of uniquePairs(free(calls), (f) => String(paths.get(f)!.path)))
        if (compatible(a, b)) infer(a, b);
    }
    let left = free(g);
    pairEqual(left.a, left.b);
    left = free(g);
    for (const a of left.a) {
      const b = written(B, a.id);
      if (!b || place(a) !== place(b) || callOf(A, a) !== undefined || callOf(B, b) !== undefined) continue;
      pair(a, b);
      unnamed(B, b);
    }
    for (const b of left.b) {
      const a = written(A, b.id);
      if (!a || place(a) !== place(b) || callOf(A, a) !== undefined || callOf(B, b) !== undefined) continue;
      pair(a, b);
      unnamed(A, a);
    }

    if (called) {
      left = free(g);
      const plain = {
        a: left.a.filter((f) => callOf(A, f) === undefined),
        b: left.b.filter((f) => callOf(B, f) === undefined),
      };
      if (
        left.a.length &&
        left.b.length &&
        (left.a.some((f) => !f._idAuthored) || left.b.some((f) => !f._idAuthored))
      ) {
        for (const f of left.a) if (callOf(A, f) !== undefined || !plain.b.length) uncertain.add(f);
        for (const f of left.b) if (callOf(B, f) !== undefined || !plain.a.length) uncertain.add(f);
      }
      g = plain;
    }

    // Both readings are made before either is believed. Pieces exchanged are told by their looks, but
    // only when that accounts for every piece; else a piece that stands where one stood is that one.
    left = free(g);
    const read = () => ({
      all: Math.min(left.a.length, left.b.length),
      byLook: uniquePairs(left, (f) => JSON.stringify([f.size, f.rotate, f._mirror, f.label])),
      byPlace: uniquePairs(left, (f) => JSON.stringify(f.at)),
    });
    let { all, byLook, byPlace } = read();
    if (left.a.length !== all || left.b.length !== all || byPlace.size !== all) {
      const lookOf = new Map([...byLook].map(([a, b]) => [b, a]));
      const put = new Map<RFurniture, RFurniture>();
      for (const [a, b] of byPlace) {
        if (!a.label || !b.label || a.label === b.label) continue;
        const [to, from] = [byLook.get(a), lookOf.get(b)];
        if (to && to !== b) put.set(a, to);
        if (from && from !== a) put.set(from, b);
      }
      if (put.size > 0) {
        for (const [a, b] of put) pair(a, b);
        left = free(g);
        ({ all, byLook, byPlace } = read());
      }
    }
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
      if (last.a.length === 1 && last.b.length === 1 && compatible(a!, b!)) pair(a!, b!);
    }
  }

  return { partner, groups, written, loops, ...(uncertain.size ? { uncertain } : {}) };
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
  calls?: FurnitureCalls;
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
  literal: boolean;
  label: string;
}

// Pay before copying or serialising. A short statement can expand into a
// long label, a derived polygon or a plugin's collection. Plugin values have
// no parser depth bound. Check the active path only: two fields may share a
// child, and both copies must still be paid for before stripped() runs.
function reserveValue(v: unknown, visit?: (node: object) => void, path?: { active: Set<object>; limit: number }): void {
  chargeSteps(typeof v === "string" ? 2 + 6 * v.length : 1);
  if (!v || typeof v !== "object") return;
  if (path) {
    if (path.active.has(v) || path.active.size >= path.limit) throw new StepLimitSignal({});
    path.active.add(v);
  }
  visit?.(v);
  if (Array.isArray(v)) {
    chargeSteps(v.length);
    for (let i = 0; i < v.length; i++) reserveValue(v[i], visit, path);
  } else if (v instanceof Set) {
    chargeSteps(v.size);
    for (const item of v) reserveValue(item, visit, path);
  } else if (v instanceof Map) {
    chargeSteps(v.size);
    for (const [key, item] of v) {
      reserveValue(key, visit, path);
      reserveValue(item, visit, path);
    }
  }
  // Binding reads also see named fields on collections via Object.values.
  // Array indices have already been checked and paid for, including holes.
  if (path || !(Array.isArray(v) || v instanceof Map || v instanceof Set)) {
    for (const key in v) {
      if (!Object.hasOwn(v, key)) continue;
      if (Array.isArray(v)) {
        const i = Number(key);
        if (Number.isInteger(i) && i >= 0 && i < v.length && String(i) === key) continue;
      }
      chargeSteps(3 + key.length);
      reserveValue((v as Record<string, unknown>)[key], visit, path);
    }
  }
  path?.active.delete(v);
}

/** Check before any fingerprint, including those impact needs before pairing. */
export function reservePluginValue(value: unknown, visit?: (node: object) => void): void {
  reservePlugin(value, MAX_NEST_DEPTH, visit);
}

/** A value that throws when it is read is refused as one without an end is. */
function reservePlugin(value: unknown, limit: number, visit?: (node: object) => void): void {
  chargeSteps(1);
  try {
    reserveValue(value, visit, { active: new Set(), limit });
  } catch (e) {
    throw e instanceof StepLimitSignal ? e : new StepLimitSignal({});
  }
}

// Blocks and expressions have independent parser limits. Each block can add
// a statement and body array, each call an expression and argument array.
// Leave room for the leaf statement, point, spans and other fixed wrappers.
export const MAX_STATEMENT_DEPTH = 4 * MAX_NEST_DEPTH + 16;

export function reserveStatement(value: unknown, visit?: (node: object) => void): void {
  reservePlugin(value, MAX_STATEMENT_DEPTH, visit);
}

/** The IR has no call/iteration trace. Collect the inputs that can change
 * selection, including expressions embedded in element and plugin statements.
 * Union definitions by spelling across scopes: shadowing can cost a refusal.
 * Follow both captured names and actual arguments, including loop-carried
 * assignments. Visit each binding once even for cycles. */
function selection() {
  const bindings = new Map<string, Expr[]>();
  const roots: Expr[] = [];
  const data: Expr[] = [];
  const tableInput = (e: Expr) => (e.t === "ref" || e.t === "arr" ? data : roots).push(e);
  const calls: Extract<Expr, { t: "call" }>[] = [];
  const bind = (name: string, value: Expr) => {
    const group = bindings.get(name);
    if (group) group.push(value);
    else bindings.set(name, [value]);
  };
  const args = (params: string[] | undefined, values: Expr[]) => {
    values.forEach((v, i) => {
      const name = params?.[i];
      if (name === undefined) roots.push(v);
      else bind(name, v);
    });
  };
  const record = (s: Statement, scope: Calls) => {
    if (s.kind === "let" || s.kind === "assign") bind(s.name, s.value);
    if (s.kind === "for") {
      tableInput(s.iter);
      bind(s.varName, s.iter);
    }
    if (s.kind === "if" || s.kind === "while") roots.push(s.cond);
    if (s.kind === "instance" || s.kind === "place") args(calledIn(s.name, scope)?.def.params, s.args);
    let literal = true;
    const text = JSON.stringify(s, (_, v) => {
      if (v?.t === "ref" || v?.t === "call" || v?.t === "index" || v?.t === "if") literal = false;
      if (v?.t === "if") roots.push(v.cond);
      if (v?.t === "index") {
        roots.push(v.idx);
        tableInput(v.base);
      }
      if (v?.t === "arr") data.push(v);
      if (v?.t === "range") roots.push(v);
      if (v?.t === "call") calls.push(v);
      return v;
    });
    return { text, literal };
  };
  const signature = () => {
    // A value function can be passed under an alias. Without a unique
    // literal definition keep every actual argument in the control set.
    for (const call of calls) {
      const defs = bindings.get(call.callee);
      if (!defs && BUILTIN_NAMES.includes(call.callee)) continue;
      const only = defs?.length === 1 && defs[0];
      args(only && only.t === "fnlit" ? only.params : undefined, call.args);
    }
    let unknown = false;
    const follow = (queue: Expr[]) => {
      const seen = new Set<string>();
      const read = (name: string) => {
        if (seen.has(name)) return;
        seen.add(name);
        if (!bindings.has(name) && !BUILTIN_NAMES.includes(name)) unknown = true;
        for (const value of bindings.get(name) ?? []) queue.push(value);
      };
      // Appending to the work list follows names without recursion on the
      // length of a let chain. Nested roots also pay for their repeated text.
      const keys: string[] = [];
      for (const e of queue) {
        reserveValue(e);
        keys.push(
          JSON.stringify(e, (_, v) => {
            if (v?.t === "ref") read(v.name);
            if (v?.t === "call") read(v.callee);
            return v;
          }),
        );
      }
      return keys;
    };
    return { controls: follow(roots), data: follow(data), unknown };
  };
  return { record, args, signature };
}

/** A control statement a plugin built is read here by its fields, run or not: one without them, at any
 *  depth, leaves the plan not compared, as one that cannot be read does. An element is not read so. */
function reserveControl(statement: Statement): void {
  // `reserveStatement` has already refused one that stands inside itself.
  const lists = [[statement]];
  for (const list of lists)
    for (const s of list) {
      if (BUILTIN_REGISTRY.byKind.has(s.kind)) continue;
      // One whose expression is only too deep to read has its fields: it is compared, and listed as unknown.
      if (statementReads(s, undefined, MAX_STATEMENT_DEPTH) === null) throw new StepLimitSignal({});
      for (const children of statementBodies(s)) lists.push(children);
    }
}

export function reservePluginStatements(plan: PlanNode | undefined): void {
  if (!plan) return;
  const seen = new Set<ComponentDef>();
  const modules = new Set<Statement[]>();
  const reserve = (body: Statement[]) => {
    const lists = [body];
    for (const list of lists) {
      chargeSteps(2 * list.length);
      for (const s of list) {
        if (isPluginStatement(s)) {
          reserveStatement(s);
          reserveControl(s);
        } else for (const children of statementBodies(s)) lists.push(children);
      }
    }
  };
  reserve(plan.body);
  walkComponents(plan.components, (c) => {
    chargeSteps(1);
    if (seen.has(c)) return;
    seen.add(c);
    const body = moduleBindings(c)?.body;
    if (body && !modules.has(body)) {
      modules.add(body);
      reserve(body);
    }
    reserve(c.body);
  });
}

function declarations(plan: PlanNode | undefined, statementIds: Map<string, number>) {
  reservePluginStatements(plan);
  const sites = new Map<Statement, number>();
  const literals = new Set<Statement>();
  const strips = new Map<string, number>();
  const rows: { text: string; head?: Statement }[] = [];
  const parameters: string[] = [];
  const places = new Map<string, string[]>();
  const inputs = selection();
  const walk = (body: readonly Statement[], scope: Calls, file?: string) => {
    chargeSteps(4 * body.length);
    for (const s of body) {
      chargeSteps(1 + (s.span ? s.span.end - s.span.start : 0));
      const children = statementBodies(s);
      const fields = children.length
        ? Object.fromEntries(Object.entries(s).filter(([, v]) => !children.includes(v)))
        : s;
      if (!isPluginStatement(s)) reserveValue(fields);
      const head = stripped(fields) as Statement;
      const { text, literal } = inputs.record(head, scope);
      if (literal && body === plan?.body) literals.add(s);
      sites.set(s, rows.length);
      rows.push({ text, head });
      if (s.kind === "strip")
        for (const child of s.rooms) {
          chargeSteps(1 + (file?.length ?? 0));
          if (child.span) strips.set(JSON.stringify([file, child.span.start, child.span.end]), rows.length);
          rows.push({ text: "strip room" });
        }
      if (s.kind === "place") {
        const previous = places.get(s.alias);
        if (previous) previous.push(text);
        else places.set(s.alias, [text]);
      }
      if ((s.kind === "let" || s.kind === "assign") && s.value.t !== "arr") parameters.push(text);
      for (const list of children) {
        rows.push({ text: "[" });
        walk(list, scope, file);
        rows.push({ text: "]" });
      }
    }
  };
  // What each callable name stands for in each scope (the plan's, or a whole imported
  // file's): an import alias can be pointed at another component without a change in
  // any body, while the same name keeps both meanings elsewhere.
  // A name a file does not have itself can stand for one component from each caller.
  const targets = new Map<string, Set<string>>();
  // Every scope a body was read in: a name its own file does not have is whatever
  // its caller's scope gives it.
  const seen = new Map<ComponentDef, Set<Calls>>();
  const modules = new Set<Statement[]>();
  const reread = (body: readonly Statement[], scope: Calls, first: Calls) => {
    chargeSteps(4 * body.length);
    for (const s of body) {
      chargeSteps(1);
      if (s.kind === "instance" || s.kind === "place") {
        const params = calledIn(s.name, scope)?.def.params;
        const known = calledIn(s.name, first)?.def.params;
        chargeSteps((params?.length ?? 0) + (known?.length ?? 0));
        const different = (p: string, i: number) => {
          const other = known![i]!;
          chargeSteps(p.length + other.length);
          return p !== other;
        };
        if (params?.length !== known?.length || params?.some(different)) {
          reserveValue(s.args);
          inputs.args(params, stripped(s.args) as Expr[]);
        }
      }
      for (const list of statementBodies(s)) reread(list, scope, first);
    }
  };
  if (plan) {
    walk(plan.body, { comps: plan.components });
    walkComponents(plan.components, (c, name, from, owner) => {
      chargeSteps(1 + name.length + c.name.length + c.params.length + owner.length + (c.file?.length ?? 0));
      for (const p of c.params) chargeSteps(p.length);
      rows.push({ text: keyOf([name, c.file, c.params]) });
      const at = JSON.stringify([owner, name]);
      targets.set(at, (targets.get(at) ?? new Set()).add(JSON.stringify([c.file, c.name, !!c.scope])));
      const read = seen.get(c);
      if (read) {
        if (!read.has(from)) {
          read.add(from);
          reread(c.body, from, read.values().next().value!);
        }
        return;
      }
      seen.set(c, new Set([from]));
      const bindings = moduleBindings(c)?.body;
      if (bindings && !modules.has(bindings)) {
        modules.add(bindings);
        walk(bindings, from, c.file);
      }
      walk(c.body, from, c.file);
    });
  }
  // Share declaration text across instances and floors. Intern it across
  // both drafts so a scoped key never copies a large field per instance.
  const keys = new Map<object, { text: string; id: number }>();
  const fingerprint = (declaration: object, s: Statement) => {
    const hit = keys.get(declaration);
    if (hit) return hit;
    chargeSteps(2);
    const site = declaration === s ? sites.get(s) : undefined;
    let text: string;
    if (site !== undefined) text = rows[site]!.text;
    else {
      // A standalone inventory can lack a plan. A clause has its own key.
      if (isPluginStatement(s)) reserveStatement(declaration);
      else reserveValue(declaration);
      text = keyOf(declaration);
    }
    const id = statementIds.get(text) ?? statementIds.size;
    statementIds.set(text, id);
    const key = { text, id };
    keys.set(declaration, key);
    return key;
  };
  return { rows, sites, strips, literals, parameters, places, targets, fingerprint, ...inputs.signature() };
}

type Sites = ReturnType<typeof declarations>;

function editEvidence(a: Sites, b: Sites) {
  const differs = (x: string[], y: string[]) => x.length !== y.length || x.some((v, i) => v !== y[i]);
  const moved = new Set<string>();
  for (const [name, before] of a.places) if (differs(before, b.places.get(name) ?? [])) moved.add(name);
  const retargeted = [...a.targets].some(([name, before]) => {
    const after = b.targets.get(name) ?? before;
    return after.size !== before.size || [...before].some((t) => !after.has(t));
  });
  const control = retargeted || differs(a.controls, b.controls) || a.unknown || b.unknown;
  const edit = {
    parameters: differs(a.parameters, b.parameters),
    moved,
    refuse: control || differs(a.data, b.data),
    stable: false,
    table: undefined as { before: number; after: number } | undefined,
  };
  if (a.rows.length !== b.rows.length) return edit;
  let index = -1;
  for (let i = 0; i < a.rows.length; i++) {
    if (a.rows[i]!.text === b.rows[i]!.text) continue;
    if (index >= 0) return edit;
    index = i;
  }
  if (index < 0) return retargeted ? edit : { ...edit, refuse: false, stable: true };
  const x = a.rows[index]!.head,
    y = b.rows[index]!.head;
  if (!x || !y || moved.size || control) return edit;
  const numeric = (head: Statement) => JSON.stringify(head, (_, v) => (v?.t === "num" ? null : v));
  if (numeric(x) !== numeric(y)) return edit;
  if (!edit.refuse) return { ...edit, stable: true };

  // Flat coordinate tables also admit independent evidence: an exact
  // permutation (compare bodies), or a single residual coordinate change
  // with every other piece still in place (checked on the resolved level).
  const table = (s: Statement) => {
    const e = s.kind === "for" ? s.iter : s.kind === "let" ? s.value : undefined;
    if (e?.t === "arr" && e.items.every((v) => v.t === "num")) return e.items.map((v) => v.value);
  };
  const xs = table(x),
    ys = table(y);
  if (!xs || !ys) return edit;
  const values = new Set(xs);
  if (values.size !== xs.length || new Set(ys).size !== ys.length) return edit;
  if (ys.every((v) => values.has(v))) edit.refuse = false;
  else if (x.kind === "let" && xs.filter((v, i) => v !== ys[i]).length === 1) {
    const i = xs.findIndex((v, j) => v !== ys[j]);
    edit.table = { before: xs[i]!, after: ys[i]! };
  }
  return edit;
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
  const furniture: FurnitureSide = {
    metered: true,
    bodies: new Map(),
    fp: new Map(),
    stmt: new Map(),
    pluginKinds: new Set(),
  };
  const add = (e: ResolvedElement) => {
    if (
      e.kind === "walls" ||
      (e.kind === "wall" && e._derived) ||
      (e.kind === "opening" && e._derived && !e._derived.idAuthored)
    )
      return;
    const plugin = index?.plugin(e.kind) === true;
    const clause = e.kind === "opening" && e._derived ? index?.clause(e.span, e._file) : undefined;
    const s = clause?.stmt ?? index?.statement(e.span, e._file);
    const declaration = clause?.pair ?? s;
    if (plugin || isPluginElement(e)) reservePluginValue(e);
    else reserveValue(e);
    chargeSteps(e.id.length + (e.span ? e.span.end - e.span.start : 0));
    const statement = declaration && s ? sites.fingerprint(declaration, s) : undefined;
    if (e.kind === "furniture") {
      furniture.bodies.set(e.id, e);
      if (plugin) furniture.pluginKinds.add(e.kind);
      if (statement) furniture.stmt.set(e.id, statement.text);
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
      literal: !!s && sites.literals.has(s),
      statement: JSON.stringify([scope, e._file, statement?.id]),
      site: s
        ? sites.sites.get(s)
        : e.kind === "room" && e.span
          ? sites.strips.get(JSON.stringify([e._file, e.span.start, e.span.end]))
          : undefined,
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

// A numeric list entry might be a selector or a multiplier. For a
// coordinate correction require the literal itself in a resolved point.
function carriesCoordinate(e: ResolvedElement, value: number) {
  let found = false;
  reserveValue(e, (node) => {
    const v = node as { x?: unknown; y?: unknown };
    if (typeof v?.x === "number" && typeof v.y === "number" && (v.x === value || v.y === value)) found = true;
  });
  return found;
}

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
 * Check that the edit preserves selection and every slot. An input that
 * can change selection or a changed instance blocks even equal bodies.
 * Otherwise require a unique equal body, with no competing declaration or
 * parameter move. Furniture must also agree with the existing impact pairs.
 *
 * A roof or roof window with another outline has no equal body. `roofs`, the diff's pairs that
 * share area, match those under the same conditions: no refused input, no parameter move. */
function compareLevel(
  level: Level,
  a: Inventory,
  b: Inventory,
  pairs: Pairs,
  out: Delta[],
  edit: ReturnType<typeof editEvidence>,
  roofs: ReadonlyMap<string, string>,
) {
  const sameSites =
    (edit.stable || edit.table) &&
    a.byId.size === b.byId.size &&
    [...a.byId.values()].every((f) => {
      const slot = b.byId.get(f.e.id);
      return (
        slot && slot.scope === f.scope && slot.written === f.written && f.site !== undefined && f.site === slot.site
      );
    });
  if (sameSites) {
    // A labelled object jumping past another labelled peer can also be a
    // replacement reusing the name. Preserve that doubt on a direct edit.
    const order = (side: Inventory) =>
      [...side.byId.values()]
        .flatMap(({ e, scope }) =>
          "label" in e && e.label && "at" in e && e.at ? [{ scope, id: e.id, x: e.at.x, y: e.at.y }] : [],
        )
        .sort((x, y) => (x.scope < y.scope ? -1 : x.scope > y.scope ? 1 : x.x - y.x || x.y - y.y));
    if (edit.table) {
      const changed = [...a.byId.values()].filter((f) => !f.written && b.byId.get(f.e.id)?.shape !== f.shape);
      const one = changed[0];
      if (
        one &&
        changed.length === 1 &&
        carriesCoordinate(one.e, edit.table.before) &&
        carriesCoordinate(b.byId.get(one.e.id)!.e, edit.table.after) &&
        [...a.byId.values()].some((f) => f !== one && !f.written && f.scope === one.scope) &&
        [...a.byId.values()].every(
          (f) => f === one || (f.shape !== one.shape && f.shape !== b.byId.get(one.e.id)?.shape),
        )
      )
        return;
    } else if (edit.parameters) {
      if (!pairs.uncertain?.size) return;
    } else {
      const after = order(b);
      if (order(a).every((x, i) => after[i]?.id === x.id)) return;
    }
  }
  // A parameter edit alone would keep all slots. Refuse only the disputed calls.
  const disputed = sameSites && edit.parameters ? pairs.uncertain : undefined;
  const free = (here: Inventory, there: Inventory) =>
    [...here.byId.values()].filter((f) =>
      disputed ? f.e.kind === "furniture" && disputed.has(f.e) : !f.written || !there.byId.get(f.e.id)?.written,
    );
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
  const refused = (f: Fact) => edit.refuse || !!f.e._instance?.split(".").some((name) => edit.moved.has(name));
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
        // A unique literal top-level declaration cannot be selected by
        // another statement's loop (e.g. the roof over repeated roof windows).
        (!refused(f) ||
          (f.literal &&
            t?.literal &&
            before === t.e.id &&
            f.statement === t.statement &&
            source.get(f.statement)?.length === 1 &&
            target.get(t.statement)?.length === 1)) &&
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

  // The diff paired a reshaped roof by the area the two share, one to one, and its row says so. That is
  // evidence only where the edit cannot have chosen other roofs or moved them all.
  for (let k = edit.parameters ? -1 : pending.length - 1; k >= 0; k--) {
    const { e, written } = pending[k]!;
    if (refused(pending[k]!)) continue;
    const id = roofs.get(`${e.kind}:${e.id}`);
    const t = id === undefined || written ? undefined : b.byId.get(id);
    if (!t || t.e.kind !== e.kind || claimed.has(t)) continue;
    claimed.add(t);
    pending.splice(k, 1);
    if (e.id !== t.e.id)
      out.push({
        level,
        kind: e.kind,
        before: e.id,
        status: "matched",
        after: t.e.id,
        ...(b.byId.has(e.id) ? { reused: true } : {}),
      });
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
    const equal = refused(f) ? undefined : to.get(f.shape);
    const choices = equal ?? left.get(f.scope);
    if (!choices) {
      if (missing || refused(f)) out.push({ ...row, status: "undecided", after: null, candidates: [] });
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
 * Omit primary for a standalone comparison. Null records that pairing ran out of steps. `roofs` is the
 * diff's comparison of them, whose rows pair the reshaped roofs and roof windows no equal body does. */
export function idDeltas(a: Draft, b: Draft, primary?: Pairs | null, roofs?: RoofDiff): IdDeltas | undefined {
  const exhausted = { status: "undecided", reason: "budget" } as const;
  if (!a.ir || !b.ir) return undefined;
  if (primary === null || (primary && "signal" in primary.loops)) return exhausted;
  const result = withStepMeter(0, () => {
    chargeSteps(1 + 16 * (a.levels.length + b.levels.length));
    let loops: LoopSites | undefined = primary?.loops;
    const statementIds = new Map<string, number>();
    const aa = declarations(a.plan, statementIds),
      bb = declarations(b.plan, statementIds);
    const edit = editEvidence(aa, bb);
    const before = floors(a);
    const after = floors(b);
    const out: Delta[] = [];
    // Per storey, `<kind>:<before id>` to the after id, of each roof and roof window the diff paired by the
    // area the two share. `moved` may be a pair that shares none (`far` in `src/diff-roofs.ts`): any roof of
    // that shape, so no evidence of which one it was.
    const paired = new Map<Level, Map<string, string>>();
    for (const [kind, rows] of [
      ["roof", roofs?.roofs ?? []],
      ["roof_window", roofs?.windows ?? []],
    ] as const) {
      chargeSteps(rows.length);
      for (const r of rows) {
        if (r.change === "added" || r.change === "removed" || r.change === "moved") continue;
        const on = paired.get(r.level ?? null) ?? new Map<string, string>();
        paired.set(r.level ?? null, on.set(`${kind}:${r.idBefore ?? r.id}`, r.id));
      }
    }
    // A whole-plan mark stands on each plan's lowest storey. Under other numbers those two are compared
    // for it alone, and no storey of one number is (RM9.509).
    const wholePlan = (e: ResolvedElement) => (a.index ?? b.index)?.planLevelOnly(e.kind) === true;
    const only = (p: ResolvedPlan, keep: (e: ResolvedElement) => boolean): ResolvedPlan => ({
      ...p,
      elements: p.elements.filter(keep),
    });
    const [low, high] = [a.levels.find((l) => l.ir === a.ir), b.levels.find((l) => l.ir === b.ir)];
    if (low && high && low.level !== high.level) {
      chargeSteps(2 * (low.ir.elements.length + high.ir.elements.length));
      const marks = [only(low.ir, wholePlan), only(high.ir, wholePlan)] as const;
      if (marks[0].elements.length + marks[1].elements.length > 0) {
        for (const [plans, l] of [
          [before, low],
          [after, high],
        ] as const)
          plans.set(
            l.level,
            only(l.ir, (e) => !wholePlan(e)),
          );
        chargeSteps(208 * (marks[0].elements.length + marks[1].elements.length));
        const [old, next] = [
          inventory(aa, { ...marks[0], walls: [] }, a.index),
          inventory(bb, { ...marks[1], walls: [] }, b.index),
        ];
        old.furniture.plan = a.plan;
        next.furniture.plan = b.plan;
        const pairs = pairFurniture(old.furniture, next.furniture, loops);
        if (!pairs || "signal" in pairs.loops) return exhausted;
        loops = pairs.loops;
        compareLevel(low.level, old, next, pairs, out, edit, new Map());
      }
    }
    // A plan without `level` blocks is the other's lowest storey, whatever its number (RM9.932).
    const flat = !low !== !high;
    for (const [level, x] of before) {
      const beside = flat && x === a.ir;
      const y = beside ? b.ir! : after.get(level);
      const main = primary && x === a.ir && y === b.ir;
      // Reserve all linear passes and sorting, including the pairing work on other floors.
      chargeSteps(
        (main ? 64 : 208) * (x.elements.length + x.walls.length + (y?.elements.length ?? 0) + (y?.walls.length ?? 0)),
      );
      const old = inventory(aa, x, a.index);
      const next = inventory(bb, y, b.index);
      old.furniture.plan = a.plan;
      next.furniture.plan = b.plan;
      old.furniture.calls = a.calls;
      next.furniture.calls = b.calls;
      const pairs: Pairs | undefined = main ? primary : pairFurniture(old.furniture, next.furniture, loops);
      if (!pairs || "signal" in pairs.loops) return exhausted;
      loops = pairs.loops;
      // The diff numbers a roof by the after side's storey, where it has one.
      const roofs = paired.get(beside ? (high?.level ?? level) : level);
      compareLevel(level, old, next, pairs, out, edit, roofs ?? new Map());
    }
    return compact(out);
  });
  return "signal" in result ? exhausted : result.value;
}
