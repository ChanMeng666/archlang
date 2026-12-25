/**
 * `transform --scale <k>`: scale a whole plan by rewriting the numbers written in its source (card
 * RM9.7). It is a text transform: every byte that is not a rewritten number stays, so comments, `let`
 * names, spacing and clause order survive.
 *
 * **What scales.** A number scales when it is a horizontal coordinate or a length of the building's
 * outline: a point `(x, y)`, a room's, void's, outdoor surface's or strip's `size`, a `radius`, a
 * relational `gap`, an opening's or a piece's position along its wall (`at <mm>`, `offset <mm>`), `axes`
 * positions and the `site` boundary. A number stays when it is a manufactured or regulated size, a height,
 * a count, an angle, a ratio or a sheet setting: wall `thickness`, an opening's `width`/`head`/`sill`,
 * a furniture, column, stair, elevator or escalator `size`, risers and goings, every `height`, `grid`,
 * `scale` and `paper`, and an opening placed by `%`. The numbers of a `keep` statement are never
 * rewritten: scaling may break the keep, and then the command refuses.
 *
 * **Expressions.** Each expression is read for the degree of length it carries: a sum's terms share one
 * degree, a product adds its operands' degrees, a quotient subtracts them. A position that scales asks
 * for degree 1, one that stays for degree 0, and the degrees of the names (`let`s, parameters) follow
 * from every place that reads them. A literal of degree 1 is rewritten; a name is never rewritten where
 * it is read, only where its `let` writes a number. A name read both as a length that scales and as a
 * size that stays is refused, and so is a product of two bare numbers where one must scale: nothing says
 * which.
 *
 * **Checked by compiling.** The result is compiled and compared with the plan by `impact()`: an error in
 * the result, a broken hard `keep`, a changed `--keep` element or (without `--keep`) a room whose outline
 * is not the old one times `k` refuses the transform and writes nothing.
 *
 * Cost: each token is read once per block it is nested in, with a union-find over one variable per
 * number and name, and the sums and products are swept at most {@link MAX_PRODUCT_PASSES} times.
 * Counts only, never time.
 */

import type { ComponentDef, PlanNode, Statement } from "../ast.js";
import { statementBodies } from "../cursor-walk.js";
import { lex, type Token } from "../lexer.js";
import { parse } from "../index.js";

/** How often the sums and products are swept for a degree that has become known. A plan that needs more is refused. */
export const MAX_PRODUCT_PASSES = 64;
/** The factors `--scale` accepts: plain decimals in this closed range, 1 excluded. */
export const SCALE_RANGE = [0.01, 100] as const;

export type TransformRefusalReason =
  | "invalid-scale"
  | "unchanged"
  | "parse-error"
  | "imports"
  | "imperial"
  | "unsupported"
  | "mixed-use"
  | "ambiguous-product"
  | "nonlinear"
  | "keep-unknown"
  | "keep-ambiguous"
  | "keep-changed"
  | "out-of-range";

export interface TransformRefusal {
  ok: false;
  reason: TransformRefusalReason;
  error: string;
  /** 1-based line in the source the refusal is about. */
  line?: number;
}

/** One rewritten number. */
export interface ScaledNumber {
  line: number;
  col: number;
  from: string;
  to: string;
}

export interface TransformDraft {
  ok: true;
  source: string;
  numbers: {
    /** Numbers rewritten. */
    scaled: number;
    /** Numbers read and left as written. */
    fixed: number;
    /** Numbers inside a `keep` statement or a `--keep` element, never read. */
    kept: number;
    /** Of the rewritten ones, how many were rounded to the snap unit, and the largest step in mm. */
    rounded: number;
    max_rounding_mm: number;
    /** What a scaled number is rounded to: the plan's `grid`, else 1 mm. */
    snap_mm: number;
  };
  lets: {
    /** Names whose written numbers were scaled. */
    scaled: string[];
    /** Names read only where a number stays. */
    fixed: string[];
    /** Names given to `--keep`. */
    kept: string[];
    /** Names nothing that scales or stays reads (a label, a condition): left as written. */
    unread: string[];
  };
  /** The written ids given to `--keep`: their statements are left as written, to be locked by the caller. */
  kept_elements: string[];
  changes: ScaledNumber[];
}

class Refuse extends Error {
  constructor(
    readonly reason: TransformRefusalReason,
    message: string,
    readonly line?: number,
  ) {
    super(message);
  }
}

// ── which clause holds what ───────────────────────────────────────────────────────────────────

/**
 * What the numbers after a clause word are: `S` scales, `F` stays, `P` is an opening's position (scales
 * unless written with `%`), `U` is read without asking anything of it, `-` holds no number to read (an id,
 * a word), `X` is refused.
 */
type Cls = "S" | "F" | "P" | "U" | "-" | "X";

/** The clause words of every statement, by what follows them. A statement's own row overrides it. */
const CLAUSES: Readonly<Record<string, Cls>> = {
  // lengths and coordinates of the outline
  at: "S",
  size: "S",
  polygon: "S",
  circle: "S",
  radius: "S",
  arc: "S",
  gap: "S",
  origin: "S",
  offset: "S",
  dormer: "S",
  boundary: "S",
  // sizes that are made, regulated or vertical; counts, angles, ratios
  thickness: "F",
  width: "F",
  height: "F",
  head: "F",
  sill: "F",
  open: "F",
  rotate: "F",
  clear: "F",
  segment: "F",
  inset: "F",
  joint: "F",
  boards: "F",
  along: "F",
  angle: "F",
  scale: "F",
  risers: "F",
  going: "F",
  drop: "F",
  winders: "F",
  pitch: "F",
  eaves: "F",
  ceiling: "F",
  slope: "F",
  flat: "F",
  overhang: "F",
  verge: "F",
  length: "F",
  slab: "F",
  levels: "F",
  landing: "F",
  exterior: "F",
  partition: "F",
  ground: "F",
  datum: "F",
  // words followed by an id, a word or a string
  label: "-",
  text: "-",
  uses: "-",
  on: "-",
  in: "-",
  against: "-",
  between: "-",
  and: "-",
  from: "-",
  facing: "-",
  wall: "-",
  material: "-",
  status: "-",
  retaining: "-",
  hinge: "-",
  swing: "-",
  slide: "-",
  floor: "-",
  dir: "-",
  rail: "-",
  look: "-",
  mirror: "-",
  anchor: "-",
  side: "-",
  axis: "-",
  align: "-",
  as: "-",
  roof: "-",
  steps: "-",
  turn: "-",
  except: "-",
  ridge: "-",
  rise: "-",
  edges: "-",
  around: "-",
  street: "-",
  hemisphere: "-",
  containing: "-",
  corner: "-",
  terrain: "X",
  tri: "X",
};

/** Per statement: the class before any clause word (`default`), and the clause words that differ. */
const KINDS: Readonly<Record<string, Readonly<Record<string, Cls>>>> = {
  wall: { default: "-", "{": "S" },
  fence: { default: "-", "{": "S" },
  room: { default: "-" },
  door: { default: "-", at: "P" },
  window: { default: "-", at: "P" },
  opening: { default: "-", at: "P" },
  furniture: { default: "-", size: "F" },
  dim: { default: "S", offset: "F", radius: "-", diameter: "-" },
  column: { default: "-", size: "F" },
  stair: { default: "-", size: "F" },
  elevator: { default: "-", size: "F" },
  escalator: { default: "-", size: "F" },
  roof: { default: "-" },
  void: { default: "-" },
  outdoor: { default: "-" },
  walls: { default: "-" },
  section: { default: "F" },
  route: { default: "-" },
  roof_window: { default: "-" },
  strip: { default: "-", height: "S", width: "S" },
  level: { default: "F" },
  zone: { default: "-" },
  place: { default: "-" },
  for: { default: "F" },
  if: { default: "U" },
  while: { default: "U" },
  component: { default: "-" },
  // plan-level settings
  plan: { default: "-" },
  units: { default: "-" },
  grid: { default: "F" },
  paper: { default: "-" },
  north: { default: "F" },
  dims: { default: "-" },
  title: { default: "-" },
  axes: { default: "-", at: "S" },
  schedule: { default: "-" },
  legend: { default: "-" },
  notes: { default: "-" },
  accTitle: { default: "-" },
  accDescr: { default: "-" },
  theme: { default: "F" },
  style: { default: "F" },
  sheet: { default: "-" },
  site: { default: "-" },
};

/** The plan-level settings, each opening a stretch of tokens no statement owns. */
const SETTINGS: ReadonlySet<string> = new Set([
  "plan",
  "units",
  "grid",
  "paper",
  "scale",
  "height",
  "north",
  "site",
  "dims",
  "title",
  "axes",
  "schedule",
  "legend",
  "notes",
  "accTitle",
  "accDescr",
  "theme",
  "style",
  "sheet",
]);

/** A `set` attribute that is a size that stays. Any other attribute holding a number is refused. */
const SET_FIXED: ReadonlySet<string> = new Set(["thickness", "width", "height", "head", "sill"]);

/** Built-ins whose result has the degree of their arguments. */
const SAME_DEGREE: ReadonlySet<string> = new Set(["min", "max", "abs", "floor", "ceil", "round"]);

/** After one of these an identifier is a value or a name, never a clause word. */
const OPENERS: ReadonlySet<Token["type"]> = new Set(["equals", "lparen", "lbracket"]);

// ── exact decimals ────────────────────────────────────────────────────────────────────────────

const NUMBER = /^(\d+(?:\.\d+)?)(mm|cm|m)?$/;
const UNIT_SHIFT: Readonly<Record<string, number>> = { mm: 0, cm: 1, m: 3 };

/** A non-negative decimal as an integer over a power of ten. */
interface Dec {
  n: bigint;
  e: number;
}

function dec(text: string): Dec {
  const dot = text.indexOf(".");
  return dot < 0
    ? { n: BigInt(text), e: 0 }
    : { n: BigInt(text.slice(0, dot) + text.slice(dot + 1)), e: text.length - dot - 1 };
}

function decText({ n, e }: Dec): string {
  if (e <= 0) return (n * 10n ** BigInt(-e)).toString();
  const digits = n.toString().padStart(e + 1, "0");
  const frac = digits.slice(digits.length - e).replace(/0+$/, "");
  const whole = digits.slice(0, digits.length - e);
  return frac === "" ? whole : `${whole}.${frac}`;
}

/** `value` at `e` decimals (never fewer than it has). */
const widen = (value: Dec, e: number): bigint => value.n * 10n ** BigInt(e - value.e);

/**
 * What a scaled number is rounded to: the fineness it was written with. A number on the plan's `grid`
 * stays on it, a whole millimetre off the grid stays whole, a decimal keeps its decimals.
 */
function fineness(written: Dec, grid: bigint): Dec {
  if (written.e > 0) return { n: 1n, e: written.e };
  return { n: written.n % grid === 0n ? grid : 1n, e: 0 };
}

/** `value` (never negative) rounded half up to a multiple of `unit`, at the unit's decimals. */
function snap(value: Dec, unit: Dec): bigint {
  const e = Math.max(value.e, unit.e);
  const step = widen(unit, e);
  return ((widen(value, e) * 2n + step) / (step * 2n)) * unit.n;
}

/** A literal with its unit, in millimetres. */
function writtenMm(text: string): Dec {
  const [, digits, unit] = NUMBER.exec(text)!;
  const value = dec(digits!);
  const e = value.e - UNIT_SHIFT[unit ?? "mm"]!;
  const mm = e < 0 ? { n: value.n * 10n ** BigInt(-e), e: 0 } : { n: value.n, e };
  // `2.50` is 2.5.
  while (mm.e > 0 && mm.n % 10n === 0n) {
    mm.n /= 10n;
    mm.e--;
  }
  return mm;
}

/** `text` (a literal with its unit) times `k`, in millimetres, exactly. */
function scaledMm(text: string, k: Dec): Dec {
  const mm = writtenMm(text);
  return { n: mm.n * k.n, e: mm.e + k.e };
}

/** The snapped near and far edge of a size `text` measured from the corner coordinate `base`, at the unit's decimals. */
function edges(base: { text: string; negative: boolean }, text: string, k: Dec, unit: Dec): [bigint, bigint] {
  const [a, w] = [scaledMm(base.text, k), scaledMm(text, k)];
  const e = Math.max(a.e, w.e);
  const near = (base.negative ? -1n : 1n) * widen(a, e);
  const far = near + widen(w, e);
  const signed = (n: bigint): bigint => (n < 0n ? -snap({ n: -n, e }, unit) : snap({ n, e }, unit));
  return [signed(near), signed(far)];
}

// ── the degree solver ─────────────────────────────────────────────────────────────────────────

/** One written number: a `number` token, or one side of a `WxH` token. */
interface Literal {
  token: Token;
  /** Where its text starts and ends in the source. */
  start: number;
  end: number;
  text: string;
  v: number;
  /** For a `size` written after a literal `at`: the coordinate its edge is measured from. */
  base?: { text: string; negative: boolean };
}

class Degrees {
  private readonly parent: number[] = [];
  private readonly value: Array<number | undefined> = [];
  private readonly why: Array<string | undefined> = [];
  /**
   * What ties three degrees, in the order written: `add` (`r = a ± b`: the terms have the sum's degree,
   * except that a term known to stay may sit in any sum), `mul` (`r = a + b`) and `div` (`r = a - b`).
   */
  readonly ties: Tie[] = [];
  /** The variables that are one bare number. */
  readonly bare = new Set<number>();

  fresh(): number {
    this.parent.push(this.parent.length);
    this.value.push(undefined);
    this.why.push(undefined);
    return this.parent.length - 1;
  }

  find(v: number): number {
    let root = v;
    while (this.parent[root] !== root) root = this.parent[root]!;
    while (this.parent[v] !== root) {
      const next = this.parent[v]!;
      this.parent[v] = root;
      v = next;
    }
    return root;
  }

  get(v: number): number | undefined {
    return this.value[this.find(v)];
  }

  set(v: number, degree: number, why: string, line: number): boolean {
    const root = this.find(v);
    const had = this.value[root];
    if (had === undefined) {
      this.value[root] = degree;
      this.why[root] = why;
      return true;
    }
    if (had !== degree) throw this.clash(had, this.why[root], degree, why, line);
    return false;
  }

  union(a: number, b: number, line: number): number {
    const [ra, rb] = [this.find(a), this.find(b)];
    if (ra === rb) return ra;
    const [va, vb] = [this.value[ra], this.value[rb]];
    if (va !== undefined && vb !== undefined && va !== vb) throw this.clash(va, this.why[ra], vb, this.why[rb], line);
    this.parent[rb] = ra;
    if (va === undefined && vb !== undefined) {
      this.value[ra] = vb;
      this.why[ra] = this.why[rb];
    }
    return ra;
  }

  private clash(a: number, whyA: string | undefined, b: number, whyB: string | undefined, line: number): Refuse {
    const say = (d: number, why: string | undefined): string =>
      `${d === 1 ? "a length that scales" : d === 0 ? "a value that stays" : `a quantity of degree ${d}`}${why ? ` (${why})` : ""}`;
    return new Refuse(
      "mixed-use",
      `line ${line} reads one number, name or expression both as ${say(a, whyA)} and as ${say(b, whyB)}: write the two uses apart, each with its own number or \`let\``,
      line,
    );
  }

  /** What one tie's known degrees give its unknown ones. */
  private carry(t: Tie): boolean {
    const [r, a, b] = [this.get(t.r), this.get(t.a), this.get(t.b)];
    if (t.k === "add") {
      let moved = false;
      // A term that scales gives the sum its degree; one that stays says nothing of it.
      if (a !== undefined && a !== 0) moved = this.set(t.r, a, "a sum", t.line) || moved;
      if (b !== undefined && b !== 0) moved = this.set(t.r, b, "a sum", t.line) || moved;
      if (a === 0 && b === 0) moved = this.set(t.r, 0, "a sum", t.line) || moved;
      // Beside a term that stays, the other term carries the sum's degree alone; in a sum that stays, both do.
      if (r !== undefined && (r === 0 || b === 0) && a === undefined)
        moved = this.set(t.a, r, "a term of a sum", t.line) || moved;
      if (r !== undefined && (r === 0 || a === 0) && b === undefined)
        moved = this.set(t.b, r, "a term of a sum", t.line) || moved;
      return moved;
    }
    const sign = t.k === "mul" ? 1 : -1;
    if (a !== undefined && b !== undefined) return this.set(t.r, a + sign * b, "a product", t.line);
    if (r !== undefined && a !== undefined) return this.set(t.b, sign * (r - a), "a factor", t.line);
    if (r !== undefined && b !== undefined) return this.set(t.a, r - sign * b, "a factor", t.line);
    // Times or over a pure number, a quantity keeps its degree.
    if (b === 0 && this.find(t.r) !== this.find(t.a)) return this.union(t.r, t.a, t.line) >= 0;
    if (a === 0 && t.k === "mul" && this.find(t.r) !== this.find(t.b)) return this.union(t.r, t.b, t.line) >= 0;
    return false;
  }

  /**
   * What is assumed of a tie that {@link carry} leaves open with one degree known: a term of a sum has
   * the sum's degree, a bare number beside a name in a product is a factor, and so is a bare divisor.
   */
  private assume(t: Tie): boolean {
    const [r, a, b] = [this.get(t.r), this.get(t.a), this.get(t.b)];
    if (t.k === "add") {
      if (r === undefined) return false;
      let moved = false;
      if (a === undefined) moved = this.set(t.a, r, "a term of a sum", t.line);
      if (b === undefined) moved = this.set(t.b, r, "a term of a sum", t.line) || moved;
      return moved;
    }
    const known = [r, a, b].filter((d) => d !== undefined).length;
    // Times or over a pure number is carried, not assumed.
    if (known !== 1 || b === 0 || (a === 0 && t.k === "mul")) return false;
    const [bareA, bareB] = [this.bare.has(t.a), this.bare.has(t.b)];
    if (r === undefined) return bareB && a !== undefined ? this.set(t.b, 0, "a bare factor", t.line) : false;
    if (bareB && (t.k === "div" || !bareA)) return this.set(t.b, 0, "a bare factor", t.line);
    if (bareA && !bareB && t.k === "mul") return this.set(t.a, 0, "a bare factor", t.line);
    throw new Refuse(
      "ambiguous-product",
      bareA
        ? `line ${t.line} multiplies or divides bare numbers where the result is a length: nothing says which one scales; write the result as one number`
        : `line ${t.line} multiplies or divides two names where the result is a length and nothing else says which of them is the length`,
      t.line,
    );
  }

  /** One pass over the ties, in the order written and back. */
  private pass(step: (t: Tie) => boolean): boolean {
    let moved = false;
    for (let i = 0; i < this.ties.length; i++) moved = step(this.ties[i]!) || moved;
    for (let i = this.ties.length - 1; i >= 0; i--) moved = step(this.ties[i]!) || moved;
    return moved;
  }

  /**
   * Carry known degrees across the sums and products until nothing moves, then assume what is left open
   * and carry again. Each pass reads every tie twice; more than {@link MAX_PRODUCT_PASSES} passes is refused.
   */
  solve(): void {
    for (let passes = 0; ; passes++) {
      if (passes > MAX_PRODUCT_PASSES)
        throw new Refuse(
          "unsupported",
          `the expressions in this plan chain deeper than ${MAX_PRODUCT_PASSES} passes can follow: scale it in parts`,
        );
      if (this.pass((t) => this.carry(t))) continue;
      // A tie that an assumption just settled is carried at once, so a chain settles in one pass.
      const settle = (t: Tie): boolean => {
        if (this.carry(t)) return true;
        if (!this.assume(t)) return false;
        this.carry(t);
        return true;
      };
      if (!this.pass(settle)) return;
    }
  }
}

interface Tie {
  k: "add" | "mul" | "div";
  r: number;
  a: number;
  b: number;
  line: number;
}

// ── the reader ────────────────────────────────────────────────────────────────────────────────

interface Owner {
  kind: string;
  /** Set on the statements `--keep` names: nothing in them is read. */
  kept?: boolean;
}

const SETTING_OWNER: Owner = { kind: "plan" };

function tokenIndexAt(tokens: readonly Token[], offset: number): number {
  let lo = 0;
  let hi = tokens.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (tokens[mid]!.start < offset) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

class Reader {
  readonly degrees = new Degrees();
  readonly literals: Array<{ lit: Literal; v: number }> = [];
  readonly names = new Map<string, number>();
  /** The numbers this command does not read: a `keep` statement's, a `--keep` element's, a kept `let`'s. */
  readonly keptNumbers: Literal[] = [];
  /** For a kept `let`: the names its value reads. */
  readonly keptReads = new Map<string, Array<{ name: string; line: number }>>();
  private readonly owners: Owner[];
  private i = 0;
  private end = 0;
  /** While reading a kept `let`'s value: where the names it reads are noted. */
  private noting: Array<{ name: string; line: number }> | undefined;
  /** The last literal `at (x, y)` of the statement being read, for the `size` that follows it. */
  private corner: Array<{ text: string; negative: boolean }> | undefined;

  constructor(
    readonly source: string,
    readonly tokens: readonly Token[],
    readonly plan: PlanNode,
    readonly keptLets: ReadonlySet<string>,
    readonly keptIds: ReadonlySet<string>,
    readonly functions: ReadonlyMap<string, readonly string[]>,
    readonly components: ReadonlyMap<string, readonly string[]>,
    readonly bound: ReadonlySet<string>,
  ) {
    this.owners = new Array<Owner>(tokens.length).fill(SETTING_OWNER);
  }

  /** The id each `--keep` element was found under. */
  readonly foundIds = new Set<string>();

  private claim(span: { start: number; end: number } | undefined, owner: Owner): void {
    if (!span) return;
    const from = tokenIndexAt(this.tokens, span.start);
    for (let t = from; t < this.tokens.length && this.tokens[t]!.start < span.end; t++) this.owners[t] = owner;
  }

  private writtenId(span: { start: number; end: number } | undefined): string | undefined {
    if (!span) return undefined;
    for (let t = tokenIndexAt(this.tokens, span.start); t + 2 < this.tokens.length; t++) {
      const [a, b, c] = [this.tokens[t]!, this.tokens[t + 1]!, this.tokens[t + 2]!];
      if (a.start >= span.end || a.type === "lcurly") return undefined;
      if (a.type === "ident" && a.value === "id" && b.type === "equals" && c.type === "ident") return c.value;
    }
    return undefined;
  }

  claimStatements(body: readonly Statement[]): void {
    for (const s of body) {
      const bodies = statementBodies(s);
      const id = bodies.length === 0 ? this.writtenId(s.span) : undefined;
      const kept = id !== undefined && this.keptIds.has(id);
      if (kept) this.foundIds.add(id);
      this.claim(s.span, { kind: s.kind, ...(kept ? { kept } : {}) });
      for (const inner of bodies) this.claimStatements(inner);
    }
  }

  claimComponent(def: ComponentDef): void {
    this.claim(def.span, { kind: "component" });
    this.claimStatements(def.body);
  }

  // ── tokens ──

  private peek(ahead = 0): Token | undefined {
    const t = this.i + ahead;
    return t < this.end ? this.tokens[t] : undefined;
  }

  private line(): number {
    return (this.peek() ?? this.tokens[Math.max(0, this.i - 1)])!.line;
  }

  private nameVar(name: string): number {
    let v = this.names.get(name);
    if (v === undefined) {
      v = this.degrees.fresh();
      this.names.set(name, v);
    }
    return v;
  }

  private fixed(degree: number, why: string): number {
    const v = this.degrees.fresh();
    this.degrees.set(v, degree, why, this.line());
    return v;
  }

  private number(token: Token, start: number, end: number): number {
    const text = this.source.slice(start, end);
    if (!NUMBER.test(text))
      throw new Refuse(
        "imperial",
        `line ${token.line} writes \`${text}\`: only numbers in mm, cm or m can be scaled`,
        token.line,
      );
    const v = this.degrees.fresh();
    this.degrees.bare.add(v);
    this.literals.push({ lit: { token, start, end, text, v }, v });
    return v;
  }

  /** Whether the token at the cursor can start a value. `known`: an identifier counts only when it is a bound name. */
  private startsValue(known: boolean): boolean {
    const t = this.peek();
    if (!t) return false;
    if (t.type === "number" || t.type === "lparen" || t.type === "lbracket" || t.type === "minus" || t.type === "plus")
      return true;
    if (t.type === "bang" || t.type === "string") return !known;
    if (t.type !== "ident") return false;
    if (!known) return true;
    if (t.value.includes(".")) return true;
    if (t.value === "if" && this.peek(1)?.type !== "lcurly") return true;
    const call = this.peek(1)?.type === "lparen" && this.peek(1)!.start === t.end;
    if (call)
      return this.functions.has(t.value) || SAME_DEGREE.has(t.value) || ["sqrt", "len", "str"].includes(t.value);
    return this.bound.has(t.value);
  }

  // ── expressions: each returns the variable holding its degree ──

  private expr(noModulo = false): number {
    let left = this.conjunction(noModulo);
    while (this.peek()?.type === "or") {
      this.i++;
      this.conjunction(noModulo);
      left = this.fixed(0, "a condition");
    }
    return left;
  }

  private conjunction(noModulo: boolean): number {
    let left = this.comparison(noModulo);
    while (this.peek()?.type === "and") {
      this.i++;
      this.comparison(noModulo);
      left = this.fixed(0, "a condition");
    }
    return left;
  }

  private comparison(noModulo: boolean): number {
    let left = this.range(noModulo);
    for (;;) {
      const t = this.peek()?.type;
      if (t !== "lt" && t !== "gt" && t !== "le" && t !== "ge" && t !== "eq" && t !== "ne") return left;
      const line = this.line();
      this.i++;
      this.degrees.union(left, this.range(noModulo), line);
      left = this.fixed(0, "a condition");
    }
  }

  private range(noModulo: boolean): number {
    const left = this.sum(noModulo);
    if (this.peek()?.type !== "dotdot") return left;
    const line = this.line();
    this.i++;
    const right = this.sum(noModulo);
    this.degrees.set(left, 0, "a range bound", line);
    this.degrees.set(right, 0, "a range bound", line);
    return left;
  }

  private sum(noModulo: boolean): number {
    let left = this.product(noModulo);
    for (;;) {
      const t = this.peek()?.type;
      if (t !== "plus" && t !== "minus") return left;
      const line = this.line();
      this.i++;
      const n = this.degrees.fresh();
      this.degrees.ties.push({ k: "add", r: n, a: left, b: this.product(noModulo), line });
      left = n;
    }
  }

  private product(noModulo: boolean): number {
    let left = this.unary();
    for (;;) {
      const t = this.peek()?.type;
      if (t !== "star" && t !== "slash" && !(t === "percent" && !noModulo)) return left;
      const line = this.line();
      this.i++;
      const right = this.unary();
      if (t === "percent") left = this.degrees.union(left, right, line);
      else {
        const n = this.degrees.fresh();
        this.degrees.ties.push({ k: t === "star" ? "mul" : "div", r: n, a: left, b: right, line });
        left = n;
      }
    }
  }

  private unary(): number {
    const t = this.peek()?.type;
    if (t === "minus" || t === "plus") {
      this.i++;
      return this.unary();
    }
    if (t === "bang") {
      this.i++;
      this.unary();
      return this.fixed(0, "a condition");
    }
    let v = this.primary();
    while (this.peek()?.type === "lbracket") {
      const line = this.line();
      this.i++;
      this.degrees.set(this.expr(), 0, "an index", line);
      this.expect("rbracket");
      // An array has the degree of its items.
      v = this.degrees.find(v);
    }
    return v;
  }

  private expect(type: Token["type"]): void {
    const t = this.peek();
    if (t?.type !== type)
      throw new Refuse("unsupported", `line ${this.line()} holds an expression this command cannot read`, this.line());
    this.i++;
  }

  private primary(): number {
    const t = this.peek();
    const line = this.line();
    if (!t) throw new Refuse("unsupported", `line ${line} holds an expression this command cannot read`, line);
    if (t.type === "number") {
      this.i++;
      return this.number(t, t.start, t.end);
    }
    if (t.type === "string") {
      this.i++;
      return this.degrees.fresh();
    }
    if (t.type === "lparen") {
      this.i++;
      const v = this.expr();
      this.expect("rparen");
      return v;
    }
    if (t.type === "lbracket") {
      this.i++;
      const v = this.degrees.fresh();
      while (this.peek() && this.peek()!.type !== "rbracket") {
        this.degrees.union(v, this.expr(), line);
        if (this.peek()?.type === "comma") this.i++;
      }
      this.expect("rbracket");
      return v;
    }
    if (t.type !== "ident")
      throw new Refuse("unsupported", `line ${line} holds an expression this command cannot read`, line);
    this.i++;
    if (t.value === "true" || t.value === "false") return this.fixed(0, "a condition");
    if (t.value === "if") {
      this.expr();
      this.expect("lcurly");
      const a = this.expr();
      this.expect("rcurly");
      const e = this.peek();
      if (e?.type !== "ident" || e.value !== "else") return a;
      this.i++;
      this.expect("lcurly");
      const b = this.expr();
      this.expect("rcurly");
      return this.degrees.union(a, b, line);
    }
    if (this.peek()?.type === "lparen" && this.peek()!.start === t.end) return this.call(t.value, line);
    // A room's edge or an axis: a coordinate the compiler derives, already scaled with the rest.
    if (t.value.includes(".")) return this.fixed(1, "a room's edge or an axis");
    if (this.noting) this.noting.push({ name: t.value, line });
    // A kept name is not this command's to scale: wherever it is read it fits.
    if (this.keptLets.has(t.value)) return this.degrees.fresh();
    return this.nameVar(t.value);
  }

  private args(): number[] {
    this.expect("lparen");
    const out: number[] = [];
    while (this.peek() && this.peek()!.type !== "rparen") {
      out.push(this.expr());
      if (this.peek()?.type === "comma") this.i++;
    }
    this.expect("rparen");
    return out;
  }

  private call(name: string, line: number): number {
    const args = this.args();
    if (SAME_DEGREE.has(name)) {
      const v = this.degrees.fresh();
      for (const a of args) this.degrees.union(v, a, line);
      return v;
    }
    if (name === "len" || name === "str") return this.fixed(0, `\`${name}()\``);
    // A root halves a degree: nothing is asked of it or through it.
    if (name === "sqrt") return this.degrees.fresh();
    this.bind(this.functions.get(name) ?? [], args, line);
    return this.nameVar(`${name}()`);
  }

  private bind(params: readonly string[], args: readonly number[], line: number): void {
    args.forEach((a, k) => {
      const p = params[k];
      if (p !== undefined) this.degrees.union(this.nameVar(p), a, line);
    });
  }

  // ── statements ──

  private ask(v: number, cls: Cls, line: number, why: string): void {
    if (cls === "S") this.degrees.set(v, 1, why, line);
    else if (cls === "F") this.degrees.set(v, 0, why, line);
  }

  /** Read the tokens `[from, to)` of one owner; tokens of other owners in between are skipped. */
  private readOwned(owner: Owner, from: number, to: number): void {
    const own = (t: number): boolean => this.owners[t] === owner;
    if (owner.kept || owner.kind === "keep" || owner.kind === "error") {
      for (let t = from; t < to; t++) {
        const tok = this.tokens[t]!;
        if (!own(t)) continue;
        if (tok.type === "number")
          this.keptNumbers.push({ token: tok, start: tok.start, end: tok.end, text: tok.value, v: -1 });
        else if (tok.type === "dimension") {
          this.keptNumbers.push({ token: tok, start: tok.start, end: tok.end, text: tok.value, v: -1 });
          this.keptNumbers.push({ token: tok, start: tok.start, end: tok.end, text: tok.value, v: -1 });
        }
      }
      return;
    }
    this.i = from;
    this.end = to;
    if (owner.kind === "let" || owner.kind === "assign") {
      this.readLet(owner.kind === "let");
      return;
    }
    if (owner.kind === "set") {
      this.readSet();
      return;
    }
    if (owner.kind === "instance") {
      this.readInstance();
      return;
    }
    const table = KINDS[owner.kind];
    if (!table) {
      const line = this.line();
      throw new Refuse(
        "unsupported",
        `line ${line}: a \`${owner.kind}\` statement cannot be scaled by this command`,
        line,
      );
    }
    let cls: Cls = table.default ?? "-";
    let word = owner.kind;
    this.corner = undefined;
    // The statement's own keyword.
    this.i++;
    while (this.i < this.end) {
      if (!own(this.i)) {
        this.i++;
        continue;
      }
      const t = this.tokens[this.i]!;
      const prev = this.i > from ? this.tokens[this.i - 1]! : undefined;
      if (t.type === "lcurly" || t.type === "rcurly") {
        if (t.type === "lcurly" && table["{"]) cls = table["{"];
        this.i++;
        continue;
      }
      if (t.type === "ident") {
        // `id=<name>`: three tokens, none a value.
        if (t.value === "id" && this.peek(1)?.type === "equals") {
          this.i += 3;
          continue;
        }
        // A component's header and a `place`'s call: the parameters and what is passed for them.
        if (owner.kind === "component") {
          // `component name(a, b) {`: names, no value.
          while (this.i < this.end && this.tokens[this.i]!.type !== "lcurly") this.i++;
          continue;
        }
        if (owner.kind === "place" && prev?.type === "ident" && prev.value === "place") {
          this.i++;
          this.bind(this.components.get(t.value) ?? [], this.args(), t.line);
          continue;
        }
        if (owner.kind === "for" && prev?.type === "ident" && prev.value === "for") {
          this.degrees.set(this.nameVar(t.value), 0, "a loop counter", t.line);
          this.i += 2;
          continue;
        }
        const clause = table[t.value] ?? CLAUSES[t.value];
        const afterOperator = prev !== undefined && OPENERS.has(prev.type);
        if (clause !== undefined && !afterOperator) {
          cls = clause;
          word = t.value;
          if (cls === "X")
            throw new Refuse("unsupported", `line ${t.line}: \`${t.value}\` cannot be scaled by this command`, t.line);
          this.i++;
          continue;
        }
      }
      if (t.type === "dimension") {
        this.dimension(t, cls, word);
        this.i++;
        continue;
      }
      if (cls === "-" || !this.startsValue(true)) {
        // A point is a point wherever it stands.
        if (cls === "-" && t.type === "lparen" && this.isTuple()) this.tuple(word);
        else this.i++;
        continue;
      }
      if (t.type === "lparen" && this.isTuple()) {
        this.tuple(word);
        continue;
      }
      const line = t.line;
      const v = this.expr(cls === "P");
      if (cls === "P" && this.peek()?.type === "percent") {
        this.i++;
        this.degrees.set(v, 0, "a position in `%`", line);
      } else this.ask(v, cls === "P" ? "S" : cls, line, `\`${word}\` on line ${line}`);
    }
  }

  private dimension(t: Token, cls: Cls, word: string): void {
    const x = this.source.indexOf("x", t.start);
    const corner = word === "size" && cls === "S" ? this.corner : undefined;
    [
      [t.start, x],
      [x + 1, t.end],
    ].forEach(([start, end], axis) => {
      this.ask(this.number(t, start!, end!), cls === "P" ? "S" : cls, t.line, `\`${word}\` on line ${t.line}`);
      const base = corner?.[axis];
      if (base) this.literals[this.literals.length - 1]!.lit.base = base;
    });
    this.corner = undefined;
  }

  /** The point at the cursor when it is two plain numbers, each with or without a sign. */
  private plainPoint(): Array<{ text: string; negative: boolean }> | undefined {
    const out: Array<{ text: string; negative: boolean }> = [];
    let t = this.i + 1;
    for (const close of ["comma", "rparen"] as const) {
      const negative = this.tokens[t]?.type === "minus";
      if (negative) t++;
      const n = this.tokens[t];
      if (n?.type !== "number" || !NUMBER.test(n.value) || this.tokens[t + 1]?.type !== close) return undefined;
      out.push({ text: n.value, negative });
      t += 2;
    }
    return out;
  }

  /** Whether the `(` at the cursor closes after a comma at its own depth. */
  private isTuple(): boolean {
    let depth = 0;
    for (let t = this.i; t < this.end; t++) {
      const type = this.tokens[t]!.type;
      if (type === "lparen" || type === "lbracket") depth++;
      else if (type === "rparen" || type === "rbracket") {
        if (--depth === 0) return false;
      } else if (type === "comma" && depth === 1) return true;
    }
    return false;
  }

  private tuple(word: string): void {
    const line = this.line();
    this.corner = word === "at" ? this.plainPoint() : undefined;
    this.expect("lparen");
    let count = 0;
    for (;;) {
      this.degrees.set(this.expr(), 1, `a coordinate on line ${line}`, line);
      count++;
      if (this.peek()?.type !== "comma") break;
      this.i++;
    }
    this.expect("rparen");
    if (count !== 2)
      throw new Refuse(
        "unsupported",
        `line ${line}: a point of ${count} numbers after \`${word}\` cannot be scaled`,
        line,
      );
  }

  private readLet(isLet: boolean): void {
    if (isLet) this.i++;
    const name = this.peek();
    const line = this.line();
    if (name?.type !== "ident") return;
    this.i++;
    if (this.peek()?.type === "lparen") {
      // `let f(a, b) = body`
      while (this.peek() && this.peek()!.type !== "equals") this.i++;
      this.expect("equals");
      this.degrees.union(this.nameVar(`${name.value}()`), this.expr(), line);
      return;
    }
    this.expect("equals");
    if (this.keptLets.has(name.value)) {
      const reads: Array<{ name: string; line: number }> = [];
      const before = this.literals.length;
      this.noting = reads;
      this.expr();
      this.noting = undefined;
      // Its numbers are not this command's to read.
      for (const { lit } of this.literals.splice(before)) this.keptNumbers.push(lit);
      this.keptReads.set(name.value, [...(this.keptReads.get(name.value) ?? []), ...reads]);
      return;
    }
    this.degrees.union(this.nameVar(name.value), this.expr(), line);
  }

  private readSet(): void {
    // set <element>(attr: value, …)
    while (this.i < this.end && this.peek()!.type !== "lparen") this.i++;
    this.i++;
    while (this.i < this.end && this.peek()!.type !== "rparen") {
      const key = this.peek()!;
      const line = key.line;
      this.i++;
      if (this.peek()?.type !== "colon") continue;
      this.i++;
      const before = this.literals.length;
      const v = this.expr();
      if (SET_FIXED.has(key.value)) this.degrees.set(v, 0, `\`set … ${key.value}\` on line ${line}`, line);
      else if (this.literals.length > before)
        throw new Refuse(
          "unsupported",
          `line ${line}: \`set … (${key.value}: …)\` holds a number and nothing says whether it scales; write it on each element instead`,
          line,
        );
      if (this.peek()?.type === "comma") this.i++;
    }
  }

  private readInstance(): void {
    const name = this.peek()!;
    this.i++;
    if (this.peek()?.type === "lparen") this.bind(this.components.get(name.value) ?? [], this.args(), name.line);
  }

  /** Read every token, owner by owner. A setting's stretch runs from its keyword to the next one. */
  readAll(): void {
    const n = this.tokens.length;
    // Give each unowned stretch its setting, by the keyword that opens it.
    let setting: Owner = SETTING_OWNER;
    let nest = 0;
    for (let t = 0; t < n; t++) {
      const tok = this.tokens[t]!;
      if (this.owners[t] !== SETTING_OWNER) continue;
      if (tok.type === "lcurly") nest++;
      else if (tok.type === "rcurly") nest--;
      // Depth 1 is the plan's own body: a setting's braces are deeper.
      if (tok.type === "ident" && SETTINGS.has(tok.value) && nest <= 1)
        setting = { kind: tok.value === "scale" || tok.value === "height" ? "grid" : tok.value };
      this.owners[t] = setting;
    }
    const last = new Map<Owner, number>();
    for (let t = 0; t < n; t++) last.set(this.owners[t]!, t);
    const done = new Set<Owner>();
    for (let t = 0; t < n; t++) {
      const owner = this.owners[t]!;
      if (done.has(owner) || this.tokens[t]!.type === "eof") continue;
      done.add(owner);
      this.readOwned(owner, t, last.get(owner)! + 1);
    }
  }
}

// ── the transform ─────────────────────────────────────────────────────────────────────────────

function collect(
  body: readonly Statement[],
  lets: Map<string, number>,
  functions: Map<string, readonly string[]>,
  bound: Set<string>,
  top: boolean,
): void {
  for (const s of body) {
    if (s.kind === "let") {
      bound.add(s.name);
      if (s.value.t === "fnlit") {
        functions.set(s.name, s.value.params);
        for (const p of s.value.params) bound.add(p);
      } else if (top) lets.set(s.name, (lets.get(s.name) ?? 0) + 1);
    } else if (s.kind === "for") bound.add(s.varName);
    for (const inner of statementBodies(s)) collect(inner, lets, functions, bound, false);
  }
}

/** Parse `--scale`: a plain decimal in {@link SCALE_RANGE}, not 1. */
export function parseScale(text: string): Dec | TransformRefusal {
  const bad = (error: string, reason: TransformRefusalReason = "invalid-scale"): TransformRefusal => ({
    ok: false,
    reason,
    error,
  });
  if (!/^\d+(\.\d+)?$/.test(text) || text.length > 12)
    return bad(`--scale takes a plain decimal factor such as 0.9 or 1.25, got "${text}"`);
  const k = Number(text);
  if (k === 1) return bad("--scale 1 changes nothing", "unchanged");
  if (!(k >= SCALE_RANGE[0] && k <= SCALE_RANGE[1]))
    return bad(`--scale takes a factor from ${SCALE_RANGE[0]} to ${SCALE_RANGE[1]}, got ${text}`);
  return dec(text);
}

/**
 * Rewrite the numbers of `source` that scale by the factor `scale`. Nothing is compiled here beyond the
 * parse that finds the statements: the caller compiles the result and compares it with `impact()`.
 */
export function scaleSource(
  source: string,
  scale: string,
  keep: readonly string[] = [],
): TransformDraft | TransformRefusal {
  const k = parseScale(scale);
  if ("ok" in k) return k;
  const parsed = parse(source);
  const { plan } = parsed;
  if (!plan || parsed.diagnostics.some((d) => d.severity === "error"))
    return { ok: false, reason: "parse-error", error: "the plan does not parse" };
  if (plan.imports.length > 0)
    return {
      ok: false,
      reason: "imports",
      error: "a plan with an `import` cannot be scaled: the imported file is not this command's to rewrite",
      line: plan.imports[0]!.line,
    };
  const { tokens } = lex(source);

  const topLets = new Map<string, number>();
  const functions = new Map<string, readonly string[]>();
  const components = new Map<string, readonly string[]>();
  const bound = new Set<string>();
  collect(plan.body, topLets, functions, bound, true);
  for (const def of plan.components.values()) {
    components.set(def.name, def.params);
    for (const p of def.params) bound.add(p);
    collect(def.body, topLets, functions, bound, false);
  }

  try {
    const keptLets = new Set(keep.filter((id) => topLets.has(id)));
    const keptIds = new Set(keep.filter((id) => !topLets.has(id)));
    const reader = new Reader(source, tokens, plan, keptLets, keptIds, functions, components, bound);
    for (const def of plan.components.values()) reader.claimComponent(def);
    reader.claimStatements(plan.body);
    for (const id of keep) {
      if (keptLets.has(id) && reader.foundIds.has(id))
        throw new Refuse("keep-ambiguous", `--keep ${id} names both a \`let\` and an element: rename one`);
      if (keptLets.has(id) && topLets.get(id)! > 1)
        throw new Refuse("keep-ambiguous", `--keep ${id}: the name is bound by more than one \`let\``);
      if (!keptLets.has(id) && !reader.foundIds.has(id))
        throw new Refuse(
          "keep-unknown",
          `--keep ${id} names no top-level \`let\` and no element written with \`id=${id}\` outside a block: write the id on the element first`,
        );
    }
    reader.readAll();
    reader.degrees.solve();

    // A kept name must not read a name that scales: its value would move with it.
    for (const [name, reads] of reader.keptReads)
      for (const read of reads) {
        const v = reader.names.get(read.name);
        const degree = v === undefined ? undefined : reader.degrees.get(v);
        if (degree !== undefined && degree !== 0)
          throw new Refuse(
            "keep-changed",
            `--keep ${name}: its value reads \`${read.name}\` on line ${read.line}, which scales, so it would change`,
            read.line,
          );
      }

    const grid = BigInt(Number.isInteger(plan.grid) && plan.grid > 0 ? plan.grid : 1);
    const changes: Array<ScaledNumber & { start: number; end: number }> = [];
    let fixed = 0;
    let rounded = 0;
    let worst: Dec = { n: 0n, e: 0 };
    for (const { lit, v } of reader.literals) {
      const degree = reader.degrees.get(v);
      if (degree !== 1) {
        if (degree !== undefined && degree !== 0)
          throw new Refuse(
            "nonlinear",
            `line ${lit.token.line} writes \`${lit.text}\` as an area or another quantity that is not a length (degree ${degree}): it cannot be scaled as one number`,
            lit.token.line,
          );
        fixed++;
        continue;
      }
      const [, , unit] = NUMBER.exec(lit.text)!;
      const shift = UNIT_SHIFT[unit ?? "mm"]!;
      const exact = scaledMm(lit.text, k);
      let fine = fineness(writtenMm(lit.text), grid);
      let snapped = snap(exact, fine);
      if (lit.base) {
        // A size after a literal corner: both of its edges are snapped, so two rooms that met still meet.
        const corner = fineness(writtenMm(lit.base.text), grid);
        if (corner.e > fine.e || (corner.e === fine.e && corner.n < fine.n)) fine = corner;
        const [near, far] = edges(lit.base, lit.text, k, fine);
        snapped = far - near;
        if (snapped <= 0n)
          throw new Refuse("out-of-range", `line ${lit.token.line}: \`${lit.text}\` scales to nothing`, lit.token.line);
      }
      const top = Math.max(exact.e, fine.e);
      const off = widen({ n: snapped, e: fine.e }, top) - widen(exact, top);
      if (off !== 0n) {
        rounded++;
        const moved: Dec = { n: off < 0n ? -off : off, e: top };
        const both = Math.max(moved.e, worst.e);
        if (widen(moved, both) > widen(worst, both)) worst = moved;
      }
      const to = decText({ n: snapped, e: fine.e + shift }) + (unit ?? "");
      if (to === lit.text) {
        fixed++;
        continue;
      }
      const { line } = lit.token;
      let lineStart = lit.start;
      while (lineStart > 0 && source[lineStart - 1] !== "\n") lineStart--;
      changes.push({ line, col: lit.start - lineStart + 1, from: lit.text, to, start: lit.start, end: lit.end });
    }
    changes.sort((a, b) => a.start - b.start);
    let out = "";
    let at = 0;
    for (const c of changes) {
      out += source.slice(at, c.start) + c.to;
      at = c.end;
    }
    out += source.slice(at);

    const scaled: string[] = [];
    const stays: string[] = [];
    const unread: string[] = [];
    for (const name of [...topLets.keys()].sort()) {
      if (keptLets.has(name)) continue;
      const v = reader.names.get(name);
      const degree = v === undefined ? undefined : reader.degrees.get(v);
      (degree === undefined ? unread : degree === 0 ? stays : scaled).push(name);
    }
    return {
      ok: true,
      source: out,
      numbers: {
        scaled: changes.length,
        fixed,
        kept: reader.keptNumbers.length,
        rounded,
        max_rounding_mm: Number(decText(worst)),
        snap_mm: Number(grid),
      },
      lets: { scaled, fixed: stays, kept: [...keptLets].sort(), unread },
      kept_elements: [...keptIds],
      changes: changes.map(({ line, col, from, to }) => ({ line, col, from, to })),
    };
  } catch (e) {
    if (e instanceof Refuse)
      return { ok: false, reason: e.reason, error: e.message, ...(e.line !== undefined ? { line: e.line } : {}) };
    throw e;
  }
}
