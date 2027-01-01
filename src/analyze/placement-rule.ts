/**
 * Whether an element is placed by another RULE than before (RM9.917), for `impact`, `diffPlans` and the
 * lock alike. Two rules can put an element on one spot today (`at center` and `at 2000 from start` on a
 * wall of 4000, `at (4000,0)` and `right-of a`) and apart after the next edit, so the spot does not tell.
 *
 * **What is compared** is the clause that positions the element, as written, each in one canonical form.
 * A position along a host or from another room is a rule of its own, its numbers included. Points written
 * as numbers all are one rule, whatever the numbers and however the outline is written: nothing but an
 * edit of the element itself moves them. A point that reads a name counts by what it reads. The `at` of each
 * `place` round the element is read the same way, after its own clause.
 *
 * **What is no change**: spaces, comments and parentheses; arithmetic on written numbers (`1000+1000`);
 * `50%` and `center`, and a window's position left out; `2000` and `2000 from start` on a wall; the two
 * rooms of `between` or the rooms of `around` in another order; `a.north` and `a.top`; an `align` or a
 * `gap` that says the default; a room or wall whose id changed and that the caller paired; a top-level
 * `let` that was only renamed, however many others read it. A name bound inside (a component's parameter,
 * a `for` variable, a `let` in a body) keeps its name. Any other difference in writing is one: a lock reports too much rather than too little.
 *
 * Not read: a size, a thickness, a turn, a roof's outline (it has no `id=`, and its own comparison).
 *
 * Bounds: a statement is read once for all the elements it makes, once more for each instance in which an
 * id was renamed. Every expression node is charged to the step meter before it is read; equal rules share
 * one string; a quoted clause is at most {@link RULE_TEXT} characters.
 */

import { AXIS_ALIGNS, type AttachPos, type ExprPoint, type PlanNode, REL_DIR_AXIS, type Statement } from "../ast.js";
import { statementBodies } from "../cursor-walk.js";
import { chargeSteps, type Expr } from "../expr.js";
import { exprToSource } from "../expr-source.js";
import type { ResolvedElement, ResolvedPlan, ROpening, RWall } from "../ir.js";
import { instancePlacesOf } from "../ir/side-table-reads.js";
import { isPluginElement } from "../ir/side-tables.js";
import { COMPASS_DATUM_ALIASES, splitDatum } from "../room-datums.js";
import { attachPosStr, ptStr } from "../statement-print-placed.js";
import { type StatementIndex, walkComponents } from "./depends.js";

/** The longest clause a report quotes, in characters. */
export const RULE_TEXT = 80;

/** A change of rule, each side's clause as a report quotes it. */
export interface RuleChange {
  before: string;
  after: string;
  /** Only written numbers differ (`at 2000` and `at 2250`): where the element moved, its move says it. */
  numbers?: true;
}

/** One side of the comparison. */
export interface RuleSide {
  plan: PlanNode | undefined;
  index: StatementIndex | undefined;
  ir: ResolvedPlan | null;
}

/** Before id to after id, or to `null` for one that is gone; ids not listed kept theirs. */
type Renames = ReadonlyMap<string, string | null>;

interface Rule {
  key: string;
  /** The key without its numbers. */
  form: string;
  text: string;
  /** The bound names it reads. */
  names: ReadonlySet<string>;
}

const cut = (text: string): string => {
  if (text.length <= RULE_TEXT) return text;
  // Never between the two halves of one character.
  const end = /[\uD800-\uDBFF]/.test(text[RULE_TEXT - 2]!) ? RULE_TEXT - 2 : RULE_TEXT - 1;
  return `${text.slice(0, end)}…`;
};
const parentOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf(".")));
/** A number as the rule reads it, marked as one: the last bit of a sum is no change. */
const number = (v: number): string => `<${Number(v.toPrecision(12))}>`;
const formOf = (key: string): string => key.replaceAll(/<-?\d[^<>]*>/g, "#");

/** How one statement's ids and names read on the other side. */
interface Reader {
  room(id: string): string;
  wall(id: string): string;
  name(name: string): string;
}

const AS_WRITTEN: Reader = { room: (id) => id, wall: (id) => id, name: (n) => n };

/** One clause read into its key, collecting the names on the way. */
class ClauseReader {
  readonly names = new Set<string>();
  constructor(private readonly as: Reader) {}

  room(id: string): string {
    return JSON.stringify(this.as.room(id));
  }
  wall(id: string): string {
    return JSON.stringify(this.as.wall(id));
  }
  /** `a.north` is `a.top`. */
  datum(name: string): string {
    const d = splitDatum(name);
    if (!d) return JSON.stringify(name);
    return `${this.room(d.room)}.${Object.hasOwn(COMPASS_DATUM_ALIASES, d.word) ? COMPASS_DATUM_ALIASES[d.word] : d.word}`;
  }

  expr(e: Expr, bound: ReadonlySet<string> = new Set()): string {
    return this.read(e, bound).key;
  }

  /** The key of an expression, and its value when it is arithmetic on written numbers alone. */
  private read(e: Expr, bound: ReadonlySet<string>): { key: string; value?: number } {
    chargeSteps(1);
    const known = (value: number): { key: string; value?: number } => ({ key: number(value), value });
    const name = (n: string): string => {
      if (bound.has(n)) return n;
      this.names.add(n);
      return this.as.name(n);
    };
    switch (e.t) {
      case "num":
        return known(e.value);
      case "ref":
        // A datum (`a.right`) or an axis (`axis.3`) is no bound name.
        return { key: e.name.includes(".") ? `[${this.datum(e.name)}]` : `[${name(e.name)}]` };
      case "unary": {
        const v = this.read(e.e, bound);
        if (v.value !== undefined && e.op !== "!") return known(e.op === "-" ? -v.value : v.value);
        return { key: `(${e.op}${v.key})` };
      }
      case "bin": {
        const [l, r] = [this.read(e.l, bound), this.read(e.r, bound)];
        if (l.value !== undefined && r.value !== undefined) {
          const [p, q] = [l.value, r.value];
          const v =
            e.op === "+" ? p + q : e.op === "-" ? p - q : e.op === "*" ? p * q : e.op === "/" ? p / q : undefined;
          if (v !== undefined && Number.isFinite(v)) return known(v);
        }
        return { key: `(${l.key}${e.op}${r.key})` };
      }
      case "bool":
        return { key: String(e.value) };
      case "str":
        return {
          key: `str(${e.parts.map((p) => (typeof p === "string" ? JSON.stringify(p) : this.expr(p, bound))).join()})`,
        };
      case "arr":
        return { key: `arr(${e.items.map((x) => this.expr(x, bound)).join()})` };
      case "range":
        return { key: `(${this.expr(e.lo, bound)}..${this.expr(e.hi, bound)})` };
      case "index":
        return { key: `${this.expr(e.base, bound)}[${this.expr(e.idx, bound)}]` };
      case "call":
        return { key: `${name(e.callee)}(${e.args.map((x) => this.expr(x, bound)).join()})` };
      case "fnlit":
        return { key: `fn(${e.params.join()})=${this.expr(e.body, new Set([...bound, ...e.params]))}` };
      case "if":
        return { key: `if(${[e.cond, e.then, e.else].map((x) => this.expr(x, bound)).join()})` };
    }
  }

  /** The points that read something, each once, in an order of their own. */
  points(ps: readonly (ExprPoint | undefined)[], more: readonly (Expr | undefined)[] = []): string {
    const out = new Set<string>();
    for (const p of ps) {
      if (!p) continue;
      const [x, y] = [this.read(p.x, new Set()), this.read(p.y, new Set())];
      if (x.value === undefined || y.value === undefined) out.add(`${x.key},${y.key}`);
    }
    for (const e of more) {
      if (!e) continue;
      const v = this.read(e, new Set());
      if (v.value === undefined) out.add(`r${v.key}`);
    }
    return `at ${[...out].sort().join(" ")}`;
  }

  /** The position along a host. `wall`: a plain length is measured from the start, as `from start` is. */
  along(pos: AttachPos, wall: boolean): string {
    switch (pos.kind) {
      case "center":
      case "default":
        return `${number(50)}%`;
      case "axis":
        return `axis ${pos.label}`;
      case "corner":
        return `corner ${this.datum(pos.edge)}`;
      case "from": {
        const from = "word" in pos.from ? pos.from.word : this.datum(pos.from.datum);
        const jamb = pos.jamb ? ` jamb ${pos.jamb.face} ${pos.jamb.opening ?? ""}` : "";
        return `${this.expr(pos.value)} from ${from}${jamb}`;
      }
      default: {
        const v = pos.value ? this.read(pos.value, new Set()) : { key: number(0), value: 0 };
        if (pos.kind === "percent") return `${v.key}%`;
        return wall ? `${v.key} from start` : v.key;
      }
    }
  }
}

const pointsText = (ps: readonly (ExprPoint | undefined)[]): string => {
  const some = ps.filter((p): p is ExprPoint => p !== undefined);
  return `at ${some.slice(0, 4).map(ptStr).join(" ")}${some.length > 4 ? " …" : ""}`;
};
const posText = (pos: AttachPos): string => (pos.kind === "default" ? "" : ` at ${attachPosStr(pos)}`);

/** The clause that positions what `s` makes; undefined for a statement that is not read. `onEdge`: the
 *  resolver read the opening's `on <a>.<word>` as a room's edge, not as a wall of an instance. */
function clauseOf(s: Statement, r: ClauseReader, onEdge: boolean): { key: string; text: string } | undefined {
  const at = (ps: readonly (ExprPoint | undefined)[], more?: readonly (Expr | undefined)[]) => ({
    key: r.points(ps, more),
    text: pointsText(ps),
  });
  switch (s.kind) {
    case "room": {
      if (s.rel) {
        const { dir, ref, align, gap } = s.rel;
        const words: readonly string[] = AXIS_ALIGNS[REL_DIR_AXIS[dir]];
        const edge = align === undefined ? 0 : align === "middle" || align === "center" ? 1 : words.indexOf(align);
        return {
          key: `${dir} ${r.room(ref)} ${edge} ${gap ? r.expr(gap) : number(0)}`,
          text: `${dir} ${ref}${align ? ` align ${align}` : ""}${gap ? ` gap ${exprToSource(gap)}` : ""}`,
        };
      }
      if (s.seed) {
        const { key, text } = at([s.seed.point]);
        return { key: `inside ${key}`, text: `inside ${text}` };
      }
      return at(
        [s.at, ...(s.polygon ?? []), s.circle?.c],
        (s.arcs ?? []).map((a) => a?.radius),
      );
    }
    case "door":
    case "window":
    case "opening": {
      const between = "between" in s ? s.between : undefined;
      if (between) {
        const rooms = [r.room(between.a.id), r.room(between.b.id)].sort();
        return {
          key: `between ${rooms.join()} ${r.along(between.pos, false)}`,
          text: `between ${between.a.id} and ${between.b.id}${posText(between.pos)}`,
        };
      }
      if (s.attach) {
        const host = onEdge ? r.datum(s.attach.wall) : r.wall(s.attach.wall);
        return {
          key: `on ${host} ${r.along(s.attach.pos, !onEdge)}`,
          text: `on ${s.attach.wall}${posText(s.attach.pos)}`,
        };
      }
      const own = at([s.at]);
      if (s.kind !== "door" || !s.landing) return own;
      const landing = `on ${s.landing.stair}.landing${s.landing.n === undefined ? "" : ` ${s.landing.n}`}`;
      return { key: `${own.key} ${landing}`, text: `${own.text} ${landing}` };
    }
    case "wall":
      if (s.relation) {
        const between = s.relation.kind === "between";
        const ids =
          s.relation.kind === "between" ? [s.relation.a.id, s.relation.b.id] : s.relation.rooms.map((x) => x.id);
        chargeSteps(ids.length);
        return {
          key: `${s.relation.kind} ${ids
            .map((id) => r.room(id))
            .sort()
            .join()}`,
          text: between
            ? `between ${ids.join(" and ")}`
            : `around ${ids.slice(0, 8).join(" ")}${ids.length > 8 ? " …" : ""}`,
        };
      }
      {
        // A measured face sets the line half a thickness off: the thickness moves it.
        const own = at(s.points, [...(s.arcs ?? []).map((a) => a?.radius), ...(s.face ? [s.thickness] : [])]);
        return s.face ? { key: `face ${s.face.side} ${own.key}`, text: `face ${s.face.side} ${own.text}` } : own;
      }
    case "furniture": {
      if (s.against) {
        const { wall, segment, segmentSelect: pick, offset, side } = s.against;
        const which = !pick
          ? segment
            ? r.expr(segment)
            : ""
          : pick.kind === "compass"
            ? pick.dir
            : `containing ${r.datum(pick.edge)}`;
        // With no `side`, the room it is `in` says which face it stands on.
        const face = side ?? (s.room !== undefined ? r.room(s.room) : "");
        return {
          key: `against ${r.wall(wall)} ${which} ${offset ? r.expr(offset) : "center"} ${face}`,
          text: `against wall ${wall}${offset ? ` offset ${exprToSource(offset)}` : ""}${side ? ` side ${side}` : ""}`,
        };
      }
      if (s.againstEdge) {
        const { edge, offset } = s.againstEdge;
        return {
          key: `against ${r.datum(edge)} ${offset ? r.expr(offset) : "center"}`,
          text: `against ${edge}${offset ? ` offset ${exprToSource(offset)}` : ""}`,
        };
      }
      if (s.place) {
        const p = s.place;
        const anchor = p.mode === "anchor" ? p.anchor : "center";
        const inset = p.mode === "anchor" ? p.inset : undefined;
        // An inset moves no centred axis, so a centred piece has none to speak of.
        const by = anchor !== "center" && inset ? r.expr(inset) : number(0);
        return {
          key: `in ${s.room === undefined ? "" : r.room(s.room)} ${anchor} ${anchor !== "center" && p.flush === true} ${by}`,
          text: `in ${s.room} ${p.mode === "anchor" ? `anchor ${anchor}` : "centered"}${inset ? ` inset ${exprToSource(inset)}` : ""}`,
        };
      }
      return at([s.at]);
    }
    case "dim":
      if (s.curve)
        return { key: `${s.curve.what} ${JSON.stringify(s.curve.ref)}`, text: `${s.curve.what} ${s.curve.ref}` };
      return at([s.from, s.to]);
    case "stair":
      return at(s.pieces ? s.pieces.map((p) => p.at) : [s.at]);
    case "column":
    case "elevator":
    case "escalator":
    case "place":
      return at([s.at]);
    case "void":
    case "outdoor":
      return at([s.at, ...(s.polygon ?? [])]);
    case "fence":
    case "route":
      return at(s.points);
    case "section":
      return at([s.from, s.to]);
    default:
      return undefined;
  }
}

/** The top-level `let`s bound once in the whole plan, by name in source order, each with what it is given. */
function loneLets(plan: PlanNode): { bound: ReadonlySet<string>; lone: ReadonlyMap<string, Expr> } {
  const count = new Map<string, number>();
  const add = (name: string): void => void count.set(name, (count.get(name) ?? 0) + 1);
  const go = (body: readonly Statement[]): void => {
    chargeSteps(body.length);
    for (const s of body) {
      if (s.kind === "let" || s.kind === "assign") add(s.name);
      else if (s.kind === "for") add(s.varName);
      for (const b of statementBodies(s)) go(b);
    }
  };
  go(plan.body);
  const seen = new Set<object>();
  walkComponents(plan.components, (c) => {
    if (seen.has(c)) return false;
    seen.add(c);
    for (const p of c.params) add(p);
    go(c.body);
    return true;
  });
  const lone = new Map<string, Expr>();
  for (const s of plan.body) if (s.kind === "let" && count.get(s.name) === 1) lone.set(s.name, s.value);
  return { bound: new Set(count.keys()), lone };
}

/** The top-level `let`s that only got another name, before to after: the definition is the same text and
 *  is the only one of that text on each side, and neither name is bound on the other side. A definition
 *  names an earlier such `let` by that one's own definition, so a chain of renamed names is read in one pass. */
function renamedLets(a: PlanNode | undefined, b: PlanNode | undefined): ReadonlyMap<string, string> {
  const out = new Map<string, string>();
  if (!a || !b) return out;
  const [was, is] = [loneLets(a), loneLets(b)];
  const numbers = new Map<string, number>();
  const gone = (mine: typeof was, theirs: typeof was): Map<string, string | null> => {
    const m = new Map<string, string | null>();
    const known = new Map<string, string>();
    const as: Reader = { ...AS_WRITTEN, name: (n) => known.get(n) ?? n };
    for (const [name, e] of mine.lone) {
      if (theirs.bound.has(name)) continue;
      const text = new ClauseReader(as).expr(e);
      m.set(text, m.has(text) ? null : name);
      const number = numbers.get(text) ?? numbers.size;
      numbers.set(text, number);
      known.set(name, `{${number}}`);
    }
    return m;
  };
  const now = gone(is, was);
  for (const [text, from] of gone(was, is)) {
    const to = now.get(text);
    if (from && to) out.set(from, to);
  }
  return out;
}

/** The placement rules of one storey, compared across two plans. */
export class PlacementRules {
  /** Equal keys are one string, so comparing two rules of a long statement is one look. */
  private readonly pool = new Map<string, string>();
  private readonly memo = [new Map<object, Map<string, Rule | null>>(), new Map<object, Map<string, Rule | null>>()];
  private readonly definitions = [0, 1].map(() => new Map<Expr, { key: string; literal: boolean }>());
  private readonly lets: ReadonlyMap<string, string>;
  /** The instances a renamed room or wall stands in: their statements are read apart. */
  private readonly renamedIn = new Set<string>();

  constructor(
    private readonly sides: readonly [RuleSide, RuleSide],
    private readonly rooms: Renames,
    private readonly walls: Renames,
  ) {
    this.lets = renamedLets(sides[0].plan, sides[1].plan);
    chargeSteps(rooms.size + walls.size);
    for (const m of [rooms, walls]) for (const [from, to] of m) if (from !== to) this.renamedIn.add(parentOf(from));
  }

  private readerOf(k: 0 | 1, instance: string): Reader {
    if (k === 1) return AS_WRITTEN;
    const as = (m: Renames) => (id: string) => {
      const full = instance ? `${instance}.${id}` : id;
      const to = m.get(full);
      if (to === undefined || to === full) return id;
      if (to === null) return `${id} (removed)`;
      return instance && to.startsWith(`${instance}.`) ? to.slice(instance.length + 1) : to;
    };
    return { room: as(this.rooms), wall: as(this.walls), name: (n) => this.lets.get(n) ?? n };
  }

  private one(text: string): string {
    const held = this.pool.get(text);
    if (held === undefined) this.pool.set(text, text);
    return held ?? text;
  }

  private read(k: 0 | 1, by: object, instance: string, clause: (r: ClauseReader) => ReturnType<typeof clauseOf>) {
    const at = k === 0 && this.renamedIn.has(instance) ? instance : "";
    let of = this.memo[k]!.get(by);
    if (!of) {
      of = new Map();
      this.memo[k]!.set(by, of);
    }
    let rule = of.get(at);
    if (rule === undefined) {
      const r = new ClauseReader(this.readerOf(k, at));
      const c = clause(r);
      rule = c ? { key: this.one(c.key), form: this.one(formOf(c.key)), text: cut(c.text), names: r.names } : null;
      of.set(at, rule);
    }
    return rule ?? undefined;
  }

  /** The element's own clause; undefined where no clause of its own places it. */
  private own(k: 0 | 1, e: ResolvedElement | RWall): Rule | undefined {
    const { index } = this.sides[k];
    if (!index || index.plugin(e.kind) || isPluginElement(e as ResolvedElement)) return undefined;
    const instance = e._instance ?? "";
    const pair = e.kind === "opening" && (e as ROpening)._derived ? index.clause(e.span, e._file)?.pair : undefined;
    if (pair)
      return this.read(k, pair, instance, (r) => ({
        key: `open ${[r.room(pair.a.id), r.room(pair.b.id)].sort().join()}`,
        text: `open between ${pair.a.id} and ${pair.b.id}`,
      }));
    const line = e.kind === "room" ? index.stripRoom(e.span, e._file) : undefined;
    if (line) {
      const { shared, previous } = line;
      return this.read(k, previous ? line : shared, instance, (r) => {
        if (previous)
          return {
            key: `strip ${shared.dir} ${r.room(previous.id ?? "")} ${r.expr(shared.gap)}`,
            text: `strip ${shared.dir}${previous.id ? ` after ${previous.id}` : ""}`,
          };
        // The first room of a strip to the right or down stands at its point like any other.
        const key = r.points([shared.at]);
        const forward = shared.dir === "right" || shared.dir === "down";
        return {
          key: forward ? key : `strip ${shared.dir} ${key}`,
          text: `strip ${shared.dir} at ${ptStr(shared.at)}`,
        };
      });
    }
    const s = index.statement(e.span, e._file);
    if (!s || s.kind !== e.kind) return undefined;
    const onEdge = (e as { _relation?: object })._relation !== undefined;
    return this.read(k, s, instance, (r) => clauseOf(s, r, onEdge));
  }

  /** How the instance `path` was placed. */
  private placed(k: 0 | 1, path: string): Rule | undefined {
    const { index, ir } = this.sides[k];
    const at = ir ? instancePlacesOf(ir).get(path) : undefined;
    const s = index?.statement(at?.span, at?.file);
    if (s?.kind !== "place") return undefined;
    return this.read(k, s, parentOf(path), (r) => {
      const c = clauseOf(s, r, false)!;
      return { key: c.key, text: `place ${s.alias} ${c.text}` };
    });
  }

  /** The rules that place `e`: its own, then that of each instance round it, innermost first. */
  private *chain(k: 0 | 1, e: ResolvedElement | RWall): Generator<Rule | undefined> {
    yield this.own(k, e);
    for (let path = e._instance ?? ""; path; path = parentOf(path)) yield this.placed(k, path);
  }

  /** The first rule that differs between an element and its partner; undefined when none does. */
  changed(a: ResolvedElement | RWall, b: ResolvedElement | RWall): RuleChange | undefined {
    if (a.kind !== b.kind) return undefined;
    const theirs = this.chain(1, b);
    for (const p of this.chain(0, a)) {
      const q = theirs.next().value as Rule | undefined;
      if (p && q && p.key !== q.key)
        return { before: p.text, after: q.text, ...(p.form === q.form ? { numbers: true as const } : {}) };
    }
    return undefined;
  }

  /** What gives a name its value, as a rule reads it: two definitions of one key are one. `literal`: it
   *  is no function and reads no datum or axis, so where it reads no binding either, another number there is
   *  an edit of that number and of no rule. */
  definition(k: 0 | 1, e: Expr): { key: string; literal: boolean } {
    let d = this.definitions[k]!.get(e);
    if (!d) {
      const r = new ClauseReader(this.readerOf(k, ""));
      const key = this.one(r.expr(e));
      d = { key, literal: !/\[[^\]]*\.|^fn\(/.test(key) };
      this.definitions[k]!.set(e, d);
    }
    return d;
  }

  /** A before-side bound name as the after side spells it. */
  nameAfter(name: string): string {
    return this.lets.get(name) ?? name;
  }

  /** The bound names the rules of `e` read on each side: its own clause's, and those of each `place` round it. */
  names(k: 0 | 1, e: ResolvedElement | RWall): { own: ReadonlySet<string>; places: Map<string, ReadonlySet<string>> } {
    const places = new Map<string, ReadonlySet<string>>();
    for (let path = e._instance ?? ""; path; path = parentOf(path)) {
      const names = this.placed(k, path)?.names;
      if (names?.size) places.set(path, names);
    }
    return { own: this.own(k, e)?.names ?? new Set(), places };
  }
}

/** A change of rule as a row says it. */
export const ruleDetail = (c: RuleChange): string => `placement rule changed: ${c.before} → ${c.after}`;
