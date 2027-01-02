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
 * a furniture, column, stair, elevator or escalator `size` (a furniture `polygon` or `back` is points, which scale; its `depth` stays), risers and goings, every `height`, `grid`,
 * `scale` and `paper`, and an opening placed by `%`. The numbers of a `keep` statement are never
 * rewritten: scaling may break the keep, and then the command refuses. A quoted text is never rewritten:
 * the ones that hold a digit are listed in the answer.
 *
 * **Expressions.** Each expression is read for the degree of length it carries: a sum's terms share one
 * degree, a product adds its operands' degrees, a quotient subtracts them. A position that scales asks
 * for degree 1, one that stays for degree 0, and the degrees of the names (`let`s, parameters) follow
 * from every place that reads them. A literal of degree 1 is rewritten; a name is never rewritten where
 * it is read, only where its `let` writes a number. A name read both as a length that scales and as a
 * size that stays is refused. So is a product that must be a length while nothing says which side is the
 * length: `1200 * BAYS` is a length times a count or a count times a length, and guessing would scale a
 * count. A parameter is its component's or its function's own name: two components' `n` are two names.
 *
 * **Rounding.** A scaled number is rounded to the fineness it was written with: on the plan's `grid` if
 * it was on it, else a whole millimetre, else its decimals. The `size` of a statement that makes one
 * room is rounded by where the compiler put the room: each edge is rounded where it lands, so rooms
 * that met at one coordinate still meet, however the room was placed (by coordinates, by `right-of`, in
 * a `strip`). A number that lands back on its original value keeps its spelling.
 *
 * **A clear size.** A room written `clear <W>x<D>` is measured between its walls, which stay, so the clear
 * numbers are not `k` times the old ones. The room's centreline size is scaled and rounded as a written
 * `size` is, and the walls' part of it, the same number before and after, is taken off again.
 *
 * **Stairs.** A stair keeps its size. A stair of flights is moved as one piece, by as much as the corner
 * of its first piece moves; a void that lies exactly over a stair keeps the stair's size and moves with
 * it. Both need those points written as plain numbers.
 *
 * **Checked by compiling.** Nothing here decides that the result is right: the command compiles it and
 * compares it with the plan storey by storey (`./transform-check.ts`), and writes nothing on a difference.
 *
 * Cost: one resolve of the plan for the rooms' places, and one more for the statements it runs when it has a block; each token is read once per block it is nested
 * in, with a union-find over one variable per number and name; the sums and products are swept at most
 * {@link MAX_PRODUCT_PASSES} times. Counts only, never time.
 */

import { an } from "../article.js";
import type { ComponentDef, PlanNode, Statement } from "../ast.js";
import { exprChildren } from "../cursor.js";
import { statementBodies, statementExprs } from "../cursor-walk.js";
import { measuredRingAreaMm2 } from "../geometry/room-ring.js";
import { DOOR_LIFTS, REVEAL_CLAUSE_WORDS } from "../grammar/tokens.js";
import { collectIdScopes } from "../id-spans.js";
import { lex, type Token } from "../lexer.js";
import { pushAll } from "../many.js";
import { plainDigits } from "../num-format.js";
import { BUILTIN_REGISTRY, parse, resolvePlan } from "../index.js";
import type { ResolvedElement } from "../ir/types.js";
import { resolveAllUnmemoised } from "../resolve-full.js";
import { NULL_WORLD } from "../world.js";

/** How often the sums and products are swept for a degree that has become known. A plan that needs more is refused. */
export const MAX_PRODUCT_PASSES = 64;
/** The factors `--scale` accepts: plain decimals in this closed range, 1 excluded. */
export const SCALE_RANGE = [0.01, 100] as const;
/** The most digits a factor may be written with. */
export const MAX_SCALE_DIGITS = 9;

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
    /** Numbers inside a `keep` statement, never read. */
    kept: number;
    /**
     * Of the rewritten ones, how many are not exactly the old number times the factor. Each is rounded to
     * the fineness it was written with: a number on the plan's `grid` stays on it, a whole millimetre
     * stays whole, a decimal keeps its decimals. How far the drawing is from exact is the caller's to
     * measure, on the compiled result.
     */
    rounded: number;
    /** The plan's `grid` in mm, 0 when it sets none. */
    grid_mm: number;
  };
  lets: {
    /** Names whose written numbers were scaled. */
    scaled: string[];
    /** Names read only where a number stays. */
    fixed: string[];
    /** Names nothing that scales or stays reads (a label, a condition): left as written. */
    unread: string[];
    /** Names that follow scaling without a numeric edit in their declaration, including derived areas. */
    follows: string[];
  };
  changes: ScaledNumber[];
  /**
   * Of `changes`, the numbers nothing can compare: they are written in a component that is never placed,
   * a branch that is never taken or a loop that never runs, so they are in no compiled plan.
   */
  unchecked: ScaledNumber[];
  /** The quoted texts that hold a digit: a text is never rewritten, so a size it states is now the old one. */
  texts: Array<{ line: number; col: number; text: string }>;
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
  load_bearing: "-",
  hinge: "-",
  swing: "-",
  slide: "-",
  floor: "-",
  floor_offset: "F",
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
  room: { default: "-", clear: "S", faces: "-", exterior: "-", partition: "-" },
  // Here and not in CLAUSES: `lift` is a clause of a door alone. In a door it may also name a wall or a room
  // (`on lift at …`): the walk takes it for the clause only before `standard`, `high` or `vertical`.
  door: { default: "-", at: "P", lift: "F", leaf: "F", clear: "F" },
  // `reveal` and `frame` measure across the wall, whose thickness stays.
  window: { default: "-", at: "P", reveal: "F", frame: "F" },
  opening: { default: "-", at: "P" },
  furniture: {
    default: "-",
    size: "F",
    back: "S",
    depth: "F",
    side: "-",
    allow: "-",
    within: "F",
    seating: "-",
    stools: "F",
    behind: "F",
    drain: "-",
    sections: "-",
  },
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

const NUMBER = /^(\d+(?:\.\d+)?|\.\d+)(mm|cm|m)?$/;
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
function fineness(written: Dec, grid: Dec | undefined): Dec {
  // Literals and resolved coordinates have no trailing fractional zeros. A finer
  // spelling therefore cannot be an exact multiple of the coarser grid.
  if (grid && written.e <= grid.e && widen(written, grid.e) % grid.n === 0n) return grid;
  return { n: 1n, e: written.e };
}

/** Compare the steps in the same units: a 2.5 mm grid is coarser than whole mm. */
function finer(a: Dec, b: Dec): Dec {
  const e = Math.max(a.e, b.e);
  const x = widen(a, e);
  const y = widen(b, e);
  return { n: x < y ? x : y, e };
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

/** `a` times `b`, exactly. */
const times = (a: Dec, b: Dec): Dec => ({ n: a.n * b.n, e: a.e + b.e });

/** A coordinate with its sign. */
interface Signed {
  value: Dec;
  negative: boolean;
}

/** A coordinate the compiler resolved, as an exact decimal; nothing for one that prints with an exponent. */
function signedOf(n: number): Signed | undefined {
  const text = String(Math.abs(n));
  return /^\d+(\.\d+)?$/.test(text) ? { value: dec(text), negative: n < 0 } : undefined;
}

/** `n` (signed, at `e` decimals) rounded half away from zero to a multiple of `unit`, at the unit's decimals. */
const snapSigned = (n: bigint, e: number, unit: Dec): bigint =>
  n < 0n ? -snap({ n: -n, e }, unit) : snap({ n, e }, unit);

/** Where the coordinate `at` goes: times `k`, rounded to `unit`, at the unit's decimals. */
function moved(at: Signed, k: Dec, unit: Dec): bigint {
  return snapSigned((at.negative ? -1n : 1n) * at.value.n * k.n, at.value.e + k.e, unit);
}

/**
 * The rounded near and far edge of a size `w` measured from the coordinate `base`, at the unit's
 * decimals: each edge is rounded where it lands, so two rooms that met at one coordinate still meet.
 */
function edges(base: Signed, w: Dec, k: Dec, unit: Dec): [bigint, bigint] {
  const e = Math.max(base.value.e, w.e);
  const near = (base.negative ? -1n : 1n) * widen(base.value, e);
  const far = near + widen(w, e);
  return [snapSigned(near * k.n, e + k.e, unit), snapSigned(far * k.n, e + k.e, unit)];
}

// ── the degree solver ─────────────────────────────────────────────────────────────────────────

/** A plan binding, shared by all literals written in its declaration. */
interface TopLet {
  variable: string;
  scaled: boolean;
}

/** One written number: a `number` token, or one side of a `WxH` token. */
interface Literal {
  token: Token;
  /** Where its text starts and ends in the source. */
  start: number;
  end: number;
  text: string;
  v: number;
  /** The top-level declaration this literal belongs to, independent of which names read it. */
  topLet?: TopLet;
  /** For a `size` of one room: the coordinate the compiler put its near edge at. */
  base?: Signed;
  /** For a `clear` size of one room: that side of the room between the wall centrelines, as the compiler made it. */
  centre?: Dec;
  /**
   * For a point that moves with a stair, which keeps its size: this point as written and the stair's
   * first corner. The point goes where it was, moved by as much as that corner moves.
   */
  follow?: { own: Signed; ref: Signed };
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
   * What is assumed of a tie that {@link carry} leaves open: a term of a sum has the sum's degree, a bare
   * divisor is a pure number, and the factors of a product that stays stay. Nothing is assumed of a
   * product that is a length: {@link undecided} refuses it.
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
    if (t.k === "div") {
      // A length is never a number over a length: the bare divisor is a pure number.
      return b === undefined && this.bare.has(t.b) && (r !== undefined || a !== undefined)
        ? this.set(t.b, 0, "a bare divisor", t.line)
        : false;
    }
    if (r !== 0 || a !== undefined || b !== undefined) return false;
    this.set(t.a, 0, "a factor of a value that stays", t.line);
    return this.set(t.b, 0, "a factor of a value that stays", t.line) || true;
  }

  /** Refuse the first product or quotient that is known to be a length while a side of it is not known. */
  private undecided(): void {
    for (const t of this.ties) {
      if (t.k === "add") continue;
      const [r, a, b] = [this.get(t.r), this.get(t.a), this.get(t.b)];
      if (r === undefined || r === 0 || (a !== undefined && b !== undefined)) continue;
      const bare = this.bare.has(t.a) || this.bare.has(t.b);
      throw new Refuse(
        "ambiguous-product",
        `line ${t.line} ${t.k === "mul" ? "multiplies" : "divides"} ${bare ? "a number and a name" : "two names"} to make a length, and nothing else says which of them is the length and which a count or a ratio: ` +
          "read the name once where a length or a count is asked for by itself, or write the result as one number",
        t.line,
      );
    }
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
   * and carry again; a product that is a length and still open is refused. Each pass reads every tie twice; more than {@link MAX_PRODUCT_PASSES} passes is refused.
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
      if (this.pass(settle)) continue;
      this.undecided();
      return;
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
  /** The names the statement can read: those of the block it is written in, then of the blocks round it. */
  scope?: Scope;
  /** For a `for`: the scope of its body, which holds its counter. */
  inner?: Scope;
  /** For the one room, void or outdoor surface a statement makes: where the compiler put it. */
  box?: Box;
  /** For a void that lies exactly over a stair: the stair's first corner, which every point of it moves with. */
  follows?: [Signed, Signed];
  /** For a `keep`: the names its values read. Its other words (`side`, a room's id) are no names, whatever a `let` is called. */
  reads?: ReadonlySet<string>;
}

/** The names a block binds: a component's, a storey's, a loop's or a branch's own, over those of the block round it. */
interface Scope {
  names: Map<string, number>;
  parent?: Scope;
}

/** The statements whose body is a scope of its own. A `zone` only groups: its names are the block's round it. */
const SCOPED: ReadonlySet<string> = new Set(["level", "for", "if", "while"]);

/** A resolved rectangle. */
interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** What the compiler made of the statements: by where a statement starts, the one box it makes or the stair corner it lies over. */
interface Geometry {
  boxes: ReadonlyMap<number, Box>;
  /** By where a void's statement starts: where the stair it lies over starts. */
  over: ReadonlyMap<number, { start: number; end: number }>;
}

/** The names a statement's expressions read. */
function namesRead(s: Statement): Set<string> {
  const names = new Set<string>();
  const left = statementExprs(s);
  for (let e = left.pop(); e; e = left.pop()) {
    if (e.t === "ref") names.add(e.name);
    pushAll(left, exprChildren(e));
  }
  return names;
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
  /** The numbers this command does not read: a `keep` statement's. */
  readonly keptNumbers: Literal[] = [];
  /** A function's and a component's parameters, in order: each has its own variable, whatever its name. */
  private readonly fnParams = new Map<string, number[]>();
  private readonly componentParams = new Map<string, number[]>();
  /** The names of the component being read, and over them the parameters of the function being read. */
  private scope: Scope | undefined;
  private fnScope: Map<string, number> | undefined;
  readonly topLets = new Map<string, TopLet>();
  private topLet: TopLet | undefined;
  private readonly owners: Owner[];
  private i = 0;
  private end = 0;

  constructor(
    readonly source: string,
    readonly tokens: readonly Token[],
    readonly plan: PlanNode,
    readonly functions: ReadonlyMap<string, readonly string[]>,
    readonly bound: ReadonlySet<string>,
    readonly geometry: Geometry,
  ) {
    this.owners = new Array<Owner>(tokens.length).fill(SETTING_OWNER);
    for (const [name, params] of functions)
      this.fnParams.set(
        name,
        params.map(() => this.degrees.fresh()),
      );
  }

  private claim(span: { start: number; end: number } | undefined, owner: Owner): void {
    if (!span) return;
    const from = tokenIndexAt(this.tokens, span.start);
    for (let t = from; t < this.tokens.length && this.tokens[t]!.start < span.end; t++) this.owners[t] = owner;
  }

  /** A block's own scope: the names its statements bind directly, a `zone`'s included. */
  private blockScope(body: readonly Statement[], parent: Scope | undefined): Scope {
    const names = new Map<string, number>();
    const declare = (statements: readonly Statement[]): void => {
      for (const s of statements) {
        if (s.kind === "let" && s.value.t !== "fnlit" && !names.has(s.name)) names.set(s.name, this.degrees.fresh());
        if (!SCOPED.has(s.kind)) for (const inner of statementBodies(s)) declare(inner);
      }
    };
    declare(body);
    return parent ? { names, parent } : { names };
  }

  claimStatements(body: readonly Statement[], scope?: Scope): void {
    for (const s of body) {
      if (s.kind === "door" || s.kind === "window" || s.kind === "opening") {
        const pos = (s.attach ?? ("between" in s ? s.between : undefined))?.pos;
        if (pos?.kind === "from" && pos.jamb)
          throw new Refuse(
            "unsupported",
            `line ${s.line}: scaling the gap to a jamb while the opening width and wall thickness stay fixed would misplace the opening. Write the equivalent centre position before scaling.`,
            s.line,
          );
      }
      if (s.kind === "wall" && s.face)
        throw new Refuse(
          "unsupported",
          `line ${s.line}: scaling a measured \`face\` would misplace the centreline because wall thickness stays fixed. Write the wall by its centreline before scaling.`,
          s.line,
        );
      const bodies = statementBodies(s);
      const owner: Owner = { kind: s.kind };
      if (scope) owner.scope = scope;
      if (s.kind === "keep") owner.reads = namesRead(s);
      const start = s.span?.start ?? -1;
      const box = this.geometry.boxes.get(start);
      if (box) owner.box = box;
      const stair = this.geometry.over.get(start);
      if (stair) {
        const corner = this.firstCorner(stair);
        const line = this.tokens[tokenIndexAt(this.tokens, start)]!.line;
        if (!corner)
          throw new Refuse(
            "unsupported",
            `line ${line}: the void lies over a stair that is not placed by plain numbers, so it cannot be moved with it`,
            line,
          );
        owner.follows = corner;
      }
      this.claim(s.span, owner);
      for (const inner of bodies) {
        if (!SCOPED.has(s.kind)) {
          this.claimStatements(inner, scope);
          continue;
        }
        const own = this.blockScope(inner, scope);
        if (s.kind === "for") {
          own.names.set(s.varName, this.degrees.fresh());
          owner.inner = own;
        }
        this.claimStatements(inner, own);
      }
    }
  }

  /** A component's parameters and the names its body binds are its own: another component's `n` is another name. */
  claimComponent(def: ComponentDef): void {
    const scope = this.blockScope(def.body, undefined);
    for (const p of def.params) scope.names.set(p, this.degrees.fresh());
    this.componentParams.set(
      def.name,
      def.params.map((p) => scope.names.get(p)!),
    );
    this.claim(def.span, { kind: "component", scope });
    this.claimStatements(def.body, scope);
  }

  /** The first `at (x, y)` of plain numbers in a statement: the corner a stair is placed by. */
  private firstCorner(span: { start: number; end: number }): [Signed, Signed] | undefined {
    for (let t = tokenIndexAt(this.tokens, span.start); t < this.tokens.length; t++) {
      const tok = this.tokens[t]!;
      if (tok.start >= span.end) return undefined;
      if (tok.type !== "ident" || tok.value !== "at" || this.tokens[t + 1]?.type !== "lparen") continue;
      const point = this.plainPointAt(t + 1);
      return point ? [point.coords[0]!.at, point.coords[1]!.at] : undefined;
    }
    return undefined;
  }

  // ── tokens ──

  private peek(ahead = 0): Token | undefined {
    const t = this.i + ahead;
    return t < this.end ? this.tokens[t] : undefined;
  }

  private line(): number {
    return (this.peek() ?? this.tokens[Math.max(0, this.i - 1)])!.line;
  }

  /** The variable of a name bound by the function or a block being read; nothing for a name of the plan's own. */
  private scoped(name: string): number | undefined {
    const param = this.fnScope?.get(name);
    if (param !== undefined) return param;
    for (let scope = this.scope; scope; scope = scope.parent) {
      const v = scope.names.get(name);
      if (v !== undefined) return v;
    }
    return undefined;
  }

  private nameVar(name: string): number {
    const scoped = this.scoped(name);
    if (scoped !== undefined) return scoped;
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
    this.literals.push({ lit: { token, start, end, text, v, topLet: this.topLet }, v });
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
    this.bind(this.fnParams.get(name) ?? [], args, line);
    return this.nameVar(`${name}()`);
  }

  private bind(params: readonly number[], args: readonly number[], line: number): void {
    args.forEach((a, k) => {
      const p = params[k];
      if (p !== undefined) this.degrees.union(p, a, line);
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
    if (owner.kind === "keep" || owner.kind === "error") {
      this.scope = owner.scope;
      for (let t = from; t < to; t++) {
        const tok = this.tokens[t]!;
        if (!own(t)) continue;
        // A `keep` holds the plan to a number: a name it reads is that number, and stays.
        if (tok.type === "ident" && owner.reads?.has(tok.value) && this.bound.has(tok.value))
          this.degrees.set(this.nameVar(tok.value), 0, `the \`keep\` on line ${tok.line}`, tok.line);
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
    this.scope = owner.scope;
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
        `line ${line}: ${an(`\`${owner.kind}\``)} statement cannot be scaled by this command`,
        line,
      );
    }
    let cls: Cls = table.default ?? "-";
    let word = owner.kind;
    // Which side of a `size` comes next, whether the statement's braces are open, and the corner a stair's pieces move with.
    let side = 0;
    let braces = false;
    let corner = owner.follows;
    // The box of the room being read: the statement's own, or that of the strip's room the cursor is in.
    let box = owner.box;
    // A `size`, or a room's `clear` (furniture has a `clear` of its own, which stays): two sides, or one.
    const sized = (): boolean => word === "size" || (word === "clear" && owner.kind === "room");
    // Whether a clause word that takes a value was just read: what follows is its value, whatever it is named.
    let awaited = false;
    // The statement's own keyword.
    this.i++;
    while (this.i < this.end) {
      if (!own(this.i)) {
        this.i++;
        continue;
      }
      const t = this.tokens[this.i]!;
      const value = awaited && t.type === "ident" && this.startsValue(true);
      awaited = false;
      const prev = this.i > from ? this.tokens[this.i - 1]! : undefined;
      if (t.type === "lcurly" || t.type === "rcurly") {
        if (t.type === "lcurly" && table["{"]) cls = table["{"];
        braces = t.type === "lcurly";
        this.i++;
        continue;
      }
      if (t.type === "ident" && !value) {
        // `size A x B`: the `x` between the two sides is a word, whatever is named `x`.
        if (sized() && side === 1 && t.value === "x") {
          awaited = true;
          this.i++;
          continue;
        }
        if (owner.kind === "strip" && t.value === "room") box = this.geometry.boxes.get(t.start);
        // `x at 0` / `y at 4000` in `axes`: the direction, not a name.
        if (owner.kind === "axes" && (t.value === "x" || t.value === "y") && this.peek(1)?.value === "at") {
          this.i++;
          continue;
        }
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
          this.bind(this.componentParams.get(t.value) ?? [], this.args(), t.line);
          continue;
        }
        if (owner.kind === "for" && prev?.type === "ident" && prev.value === "for") {
          const counter = owner.inner?.names.get(t.value) ?? this.nameVar(t.value);
          this.degrees.set(counter, 0, "a loop counter", t.line);
          this.i += 2;
          continue;
        }
        const lifts = owner.kind === "door" && t.value === "lift";
        // `reveal` and `frame` are names after `on` and `wall`, as `lift` is there.
        const framed = owner.kind === "window" && (REVEAL_CLAUSE_WORDS as readonly string[]).includes(t.value);
        // `leaf 826`, `clear opening 765`: likewise, and a wall or a room may have either name.
        const clears = owner.kind === "door" && t.value === "clear";
        const named =
          (lifts && !(DOOR_LIFTS as readonly string[]).includes(this.peek(1)?.value ?? "")) ||
          (framed && (prev?.value === "on" || prev?.value === "wall")) ||
          (clears && this.peek(1)?.value !== "opening") ||
          (owner.kind === "door" &&
            t.value === "leaf" &&
            prev?.type === "ident" &&
            ["on", "wall", "between", "and", "into"].includes(prev.value));
        // The `offset` of a shower's `drain channel` stays with the shower's size, where that of `against` scales.
        const drains = owner.kind === "furniture" && t.value === "offset" && (word === "drain" || word === "length");
        const clause = named ? undefined : drains ? "F" : (table[t.value] ?? CLAUSES[t.value]);
        const afterOperator = prev !== undefined && OPENERS.has(prev.type);
        // `clear corners` takes no number, and its word is no name.
        if (owner.kind === "furniture" && t.value === "clear" && this.peek(1)?.value === "corners") {
          cls = "-";
          this.i += 2;
          continue;
        }
        if (clause !== undefined && !afterOperator) {
          // The void over a stair keeps the stair's size.
          cls = owner.follows && t.value === "size" ? "F" : clause;
          word = t.value;
          side = 0;
          awaited = cls !== "-";
          if (cls === "X")
            throw new Refuse("unsupported", `line ${t.line}: \`${t.value}\` cannot be scaled by this command`, t.line);
          this.i++;
          // `standard`, `high` or `vertical`: the word of the clause, whatever is named so; and the face after `reveal`.
          if (lifts || clears || (framed && t.value === "reveal")) this.i++;
          continue;
        }
      }
      if (t.type === "dimension") {
        this.dimension(t, cls, word, sized() ? box : undefined);
        side = 2;
        this.i++;
        continue;
      }
      if (t.type === "lparen" && this.isTuple()) {
        // A stair's pieces keep their sizes and their places in the stair: they move with its first corner.
        const together = owner.follows !== undefined || (owner.kind === "stair" && braces && word === "at");
        if (!together) {
          this.tuple(word);
          continue;
        }
        const point = this.plainPointAt(this.i);
        if (!point)
          throw new Refuse(
            "unsupported",
            `line ${t.line}: ${owner.kind === "stair" ? "a stair's pieces" : "the points of a void over a stair"} must be written as plain numbers to be moved together`,
            t.line,
          );
        corner ??= [point.coords[0]!.at, point.coords[1]!.at];
        point.coords.forEach(({ token, at }, a) => {
          const v = this.number(token, token.start, token.end);
          this.degrees.set(v, 0, "a point that moves with a stair", token.line);
          this.literals[this.literals.length - 1]!.lit.follow = { own: at, ref: corner![a]! };
        });
        this.i = point.end;
        continue;
      }
      if (cls === "-" || !this.startsValue(true)) {
        // After a comma the next value of the same clause follows (`x at 0, M, M * 2`).
        awaited = t.type === "comma";
        this.i++;
        continue;
      }
      const line = t.line;
      const first = this.i;
      const count = this.literals.length;
      const v = this.expr(cls === "P");
      if (sized()) {
        // One plain number for one side of one room: its far edge is rounded where it lands.
        const lit = this.i === first + 1 && this.literals.length === count + 1 ? this.literals[count]!.lit : undefined;
        if (lit && box && cls === "S") {
          const two = side === 1 || this.peek()?.value === "x";
          const mm = Number(decText(writtenMm(lit.text)));
          // A size of one number (a strip's room) is the side that has that length.
          const axis = two ? side : mm === box.w && mm !== box.h ? 0 : mm === box.h && mm !== box.w ? 1 : -1;
          if (axis >= 0) this.stands(lit, box, axis, word);
        }
        if (word === "clear" && !lit?.centre) this.noClear(line);
        side++;
      }
      if (cls === "P" && this.peek()?.type === "percent") {
        this.i++;
        this.degrees.set(v, 0, "a position in `%`", line);
      } else this.ask(v, cls === "P" ? "S" : cls, line, `\`${word}\` on line ${line}`);
    }
  }

  private dimension(t: Token, cls: Cls, word: string, box: Box | undefined): void {
    const x = this.source.indexOf("x", t.start);
    [
      [t.start, x],
      [x + 1, t.end],
    ].forEach(([start, end], axis) => {
      this.ask(this.number(t, start!, end!), cls === "P" ? "S" : cls, t.line, `\`${word}\` on line ${t.line}`);
      const { lit } = this.literals[this.literals.length - 1]!;
      if (cls === "S" && box) this.stands(lit, box, axis, word);
      if (word === "clear" && cls === "S" && !lit.centre) this.noClear(t.line);
    });
  }

  /** Give one side of one room's size where the compiler put it, and a `clear` one the centreline side it made. */
  private stands(lit: Literal, box: Box, axis: number, word: string): void {
    const base = signedOf(axis === 0 ? box.x : box.y);
    if (base) lit.base = base;
    const centre = base && word === "clear" ? signedOf(axis === 0 ? box.w : box.h) : undefined;
    if (centre) lit.centre = centre.value;
  }

  private noClear(line: number): never {
    throw new Refuse(
      "unsupported",
      `line ${line}: a \`clear\` size is scaled only where it is two plain numbers of one room, outside a component or a loop: its walls keep their thickness, so it is not the old number times the factor (write the room's centreline \`size\`)`,
      line,
    );
  }

  /** The point opening at token `open` when it is two plain numbers, each with or without a sign; `end` is past its `)`. */
  private plainPointAt(open: number): { coords: Array<{ token: Token; at: Signed }>; end: number } | undefined {
    const coords: Array<{ token: Token; at: Signed }> = [];
    let t = open + 1;
    for (const close of ["comma", "rparen"] as const) {
      const negative = this.tokens[t]?.type === "minus";
      if (negative) t++;
      const n = this.tokens[t];
      if (n?.type !== "number" || !NUMBER.test(n.value) || this.tokens[t + 1]?.type !== close) return undefined;
      coords.push({ token: n, at: { value: writtenMm(n.value), negative } });
      t += 2;
    }
    return { coords, end: t };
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
    const fn = this.peek()?.type === "lparen";
    const variable = fn ? `${name.value}()` : name.value;
    // A zone inherits its enclosing scope. Only a declaration in the plan's own scope is listed.
    if (isLet && !this.scope) {
      this.topLet = this.topLets.get(name.value) ?? { variable, scaled: false };
      this.topLets.set(name.value, this.topLet);
    }
    if (fn) {
      // `let f(a, b) = body`: the parameters are the function's own names.
      while (this.peek() && this.peek()!.type !== "equals") this.i++;
      this.expect("equals");
      const params = this.fnParams.get(name.value) ?? [];
      this.fnScope = new Map((this.functions.get(name.value) ?? []).map((p, k) => [p, params[k]!]));
      const body = this.expr();
      this.fnScope = undefined;
      this.degrees.union(this.nameVar(variable), body, line);
    } else {
      this.expect("equals");
      this.degrees.union(this.nameVar(variable), this.expr(), line);
    }
    this.topLet = undefined;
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
    if (this.peek()?.type === "lparen") this.bind(this.componentParams.get(name.value) ?? [], this.args(), name.line);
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

function collect(body: readonly Statement[], functions: Map<string, readonly string[]>, bound: Set<string>): void {
  for (const s of body) {
    if (s.kind === "let") {
      bound.add(s.name);
      if (s.value.t === "fnlit") {
        functions.set(s.name, s.value.params);
        for (const p of s.value.params) bound.add(p);
      }
    } else if (s.kind === "for") bound.add(s.varName);
    for (const inner of statementBodies(s)) collect(inner, functions, bound);
  }
}

/** A void's or a stair's floor area. */
export function footprint(el: ResolvedElement): number {
  if (el.kind === "void")
    return el.poly
      ? measuredRingAreaMm2(el.poly)
      : el.parts
        ? el.parts.reduce((sum, p) => sum + p.size.w * p.size.h, 0)
        : el.size.w * el.size.h;
  if (el.kind === "stair" && (el.flights || el.landings))
    return [...(el.flights ?? []), ...(el.landings ?? [])].reduce((sum, p) => sum + p.size.w * p.size.h, 0);
  return "size" in el ? el.size.w * el.size.h : 0;
}

/** Whether a void lies exactly over a stair: the same box and the same floor area. */
export function sameFootprint(v: ResolvedElement, s: ResolvedElement): boolean {
  if (v.kind !== "void" || s.kind !== "stair") return false;
  const near = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-6;
  return (
    near(v.at.x, s.at.x) &&
    near(v.at.y, s.at.y) &&
    near(v.size.w, s.size.w) &&
    near(v.size.h, s.size.h) &&
    near(footprint(v), footprint(s))
  );
}

/** Whether the boxes of a void and a stair share floor. */
function sharesFloor(v: ResolvedElement, s: ResolvedElement): boolean {
  if (v.kind !== "void" || s.kind !== "stair") return false;
  const w = Math.min(v.at.x + v.size.w, s.at.x + s.size.w) - Math.max(v.at.x, s.at.x);
  const h = Math.min(v.at.y + v.size.h, s.at.y + s.size.h) - Math.max(v.at.y, s.at.y);
  return w > 1e-6 && h > 1e-6;
}

/**
 * The stair a void lies over: one of its own storey or of the storey below, the one it lies exactly over
 * first, else one it shares floor with. A stair two storeys down has a floor in between.
 */
export function stairUnder(
  v: ResolvedElement,
  own: { elements: readonly ResolvedElement[] },
  below: { elements: readonly ResolvedElement[] } | undefined,
): ResolvedElement | undefined {
  const stairs = [...own.elements, ...(below?.elements ?? [])].filter((el) => el.kind === "stair");
  return stairs.find((s) => sameFootprint(v, s)) ?? stairs.find((s) => sharesFloor(v, s));
}

/**
 * What the compiler makes of the plan, for the statements that make one element each outside a component:
 * a room's box, and for a void the stair it lies exactly over. One resolve of the source.
 */
function geometryOf(source: string): Geometry {
  const boxes = new Map<number, Box>();
  const over = new Map<number, { start: number; end: number }>();
  const resolved = resolvePlan(source);
  const storeys = resolved.levels.length > 0 ? resolved.levels.map((l) => l.ir) : resolved.ir ? [resolved.ir] : [];
  const made = new Map<number, number>();
  for (const ir of storeys)
    for (const el of ir.elements) {
      if (!el.span) continue;
      if (el._instance === undefined) made.set(el.span.start, (made.get(el.span.start) ?? 0) + 1);
    }
  const single = (el: ResolvedElement): boolean =>
    el.span !== undefined && el._instance === undefined && made.get(el.span.start) === 1;
  storeys.forEach((ir, n) => {
    for (const el of ir.elements) {
      if (!single(el)) continue;
      if (el.kind === "void") {
        const stair = stairUnder(el, ir, storeys[n - 1]);
        if (stair && single(stair) && sameFootprint(el, stair)) over.set(el.span!.start, stair.span!);
      }
      const rect =
        (el.kind === "room" && !el.poly && !el.circle) || ((el.kind === "void" || el.kind === "outdoor") && !el.poly);
      if (rect) boxes.set(el.span!.start, { x: el.at.x, y: el.at.y, w: el.size.w, h: el.size.h });
    }
  });
  return { boxes, over };
}

/** Where every statement the plan runs starts, over all storeys: one more resolve, in no memo, so that it is run.
 *  An element's own place would not do: what a component call makes is written in the component. */
function statementsRun(plan: PlanNode): ReadonlySet<number> {
  const run = new Set<number>();
  for (const storey of collectIdScopes(() => resolveAllUnmemoised(plan, BUILTIN_REGISTRY, NULL_WORLD)).reached)
    for (const start of storey) run.add(start);
  return run;
}

/** Parse `--scale`: a plain decimal in {@link SCALE_RANGE}, not 1. */
export function parseScale(text: string): Dec | TransformRefusal {
  const bad = (error: string, reason: TransformRefusalReason = "invalid-scale"): TransformRefusal => ({
    ok: false,
    reason,
    error,
  });
  if (!/^\d+(\.\d+)?$/.test(text))
    return bad(
      `--scale takes a plain decimal factor such as 0.9 or 1.25 (digits, with or without a point), got "${text}"`,
    );
  const digits = text.replace(".", "").length;
  if (digits > MAX_SCALE_DIGITS)
    return bad(`--scale takes a factor of at most ${MAX_SCALE_DIGITS} digits, got ${digits} in "${text}"`);
  const k = Number(text);
  if (k === 1) return bad("--scale 1 changes nothing", "unchanged");
  if (!(k >= SCALE_RANGE[0] && k <= SCALE_RANGE[1]))
    return bad(`--scale takes a factor from ${SCALE_RANGE[0]} to ${SCALE_RANGE[1]}, got ${text}`);
  return dec(text);
}

/**
 * Rewrite the numbers of `source` that scale by the factor `scale`. The plan is resolved once, for where
 * its rooms and stairs stand; whether the result is right is the caller's to prove, by compiling it and
 * comparing the two plans (`compareScaled`, `./transform-check.ts`).
 */
export function scaleSource(source: string, scale: string): TransformDraft | TransformRefusal {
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

  const functions = new Map<string, readonly string[]>();
  const bound = new Set<string>();
  collect(plan.body, functions, bound);
  for (const def of plan.components.values()) {
    for (const p of def.params) bound.add(p);
    collect(def.body, functions, bound);
  }

  try {
    const geometry = geometryOf(source);
    const reader = new Reader(source, tokens, plan, functions, bound, geometry);
    for (const def of plan.components.values()) reader.claimComponent(def);
    reader.claimStatements(plan.body);
    reader.readAll();
    reader.degrees.solve();

    const grid = plan.grid > 0 ? dec(plainDigits(plan.grid)) : undefined;
    const changes: Array<ScaledNumber & { start: number; end: number }> = [];
    let fixed = 0;
    let rounded = 0;
    const change = (lit: Literal, to: string): void => {
      if (lit.topLet) lit.topLet.scaled = true;
      const { line, col, start } = lit.token;
      changes.push({ line, col: col + lit.start - start, from: lit.text, to, start: lit.start, end: lit.end });
    };
    for (const { lit, v } of reader.literals) {
      if (lit.follow) {
        // Where it was, moved by as much as the stair's first corner moves.
        const { own, ref } = lit.follow;
        const fine = finer(fineness(own.value, grid), fineness(ref.value, grid));
        const e = Math.max(own.value.e, ref.value.e, fine.e);
        const signed = (c: Signed): bigint => (c.negative ? -1n : 1n) * widen(c.value, e);
        const delta = widen({ n: moved(ref, k, fine), e: fine.e }, e) - signed(ref);
        if (delta === 0n) {
          fixed++;
          continue;
        }
        const to = signed(own) + delta;
        // The written sign is a token of its own: a point may go below zero, never back above it.
        if (to > 0n && own.negative)
          throw new Refuse(
            "out-of-range",
            `line ${lit.token.line}: \`-${lit.text}\` would cross zero when the stair it belongs to moves`,
            lit.token.line,
          );
        const unit = NUMBER.exec(lit.text)![2];
        const digits = decText({ n: to < 0n ? -to : to, e: e + UNIT_SHIFT[unit ?? "mm"]! }) + (unit ?? "");
        change(lit, to < 0n && !own.negative ? `-${digits}` : digits);
        continue;
      }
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
      // A clear size scales as the centreline side it makes; the walls' part comes off after the rounding.
      const side = lit.centre ?? writtenMm(lit.text);
      const exact = times(side, k);
      let fine = fineness(side, grid);
      let snapped = snap(exact, fine);
      if (lit.base) {
        // One side of one room: both of its edges are rounded where they land, so rooms that met still meet.
        fine = finer(fine, fineness(lit.base.value, grid));
        const [near, far] = edges(lit.base, side, k, fine);
        snapped = far - near;
        if (snapped <= 0n)
          throw new Refuse("out-of-range", `line ${lit.token.line}: \`${lit.text}\` scales to nothing`, lit.token.line);
      }
      // Compare exact values before formatting strips zeros. A clear side has the same
      // wall allowance before and after, so its centreline delta is its written delta.
      if (snapped === widen(side, fine.e)) {
        fixed++;
        continue;
      }
      const top = Math.max(exact.e, fine.e);
      if (widen({ n: snapped, e: fine.e }, top) !== widen(exact, top)) rounded++;
      let to: Dec = { n: snapped, e: fine.e };
      if (lit.centre) {
        const written = writtenMm(lit.text);
        const e = Math.max(to.e, side.e, written.e);
        to = { n: widen(to, e) - (widen(side, e) - widen(written, e)), e };
        if (to.n <= 0n)
          throw new Refuse(
            "out-of-range",
            `line ${lit.token.line}: the clear size \`${lit.text}\` scales to nothing between its walls`,
            lit.token.line,
          );
      }
      change(lit, decText({ n: to.n, e: to.e + shift }) + (unit ?? ""));
    }
    changes.sort((a, b) => a.start - b.start);
    let out = "";
    let at = 0;
    for (const c of changes) {
      out += source.slice(at, c.start) + c.to;
      at = c.end;
    }
    out += source.slice(at);

    // The blocks no storey runs: a component's body, a branch, a loop's body.
    const dead: Array<[number, number]> = [];
    let run: ReadonlySet<number> | undefined;
    const runs = (body: readonly Statement[]): boolean => {
      run ??= statementsRun(plan);
      return body.some((s) => s.span !== undefined && run!.has(s.span.start));
    };
    const blocks = (body: readonly Statement[], own: boolean): void => {
      const [first, last] = [body[0]?.span, body[body.length - 1]?.span];
      if (own && first && last && !runs(body)) {
        dead.push([first.start, last.end]);
        return;
      }
      for (const s of body)
        for (const inner of statementBodies(s)) blocks(inner, s.kind !== "level" && s.kind !== "zone");
    };
    blocks(plan.body, false);
    for (const def of plan.components.values()) blocks(def.body, true);

    const scaled: string[] = [];
    const stays: string[] = [];
    const unread: string[] = [];
    const follows: string[] = [];
    for (const name of [...reader.topLets.keys()].sort()) {
      const binding = reader.topLets.get(name)!;
      const v = reader.names.get(binding.variable);
      const degree = v === undefined ? undefined : reader.degrees.get(v);
      if (binding.scaled) scaled.push(name);
      else if (degree === undefined) unread.push(name);
      else if (degree === 0) stays.push(name);
      else follows.push(name);
    }
    return {
      ok: true,
      source: out,
      numbers: {
        scaled: changes.length,
        fixed,
        kept: reader.keptNumbers.length,
        rounded,
        grid_mm: plan.grid > 0 ? plan.grid : 0,
      },
      lets: { scaled, fixed: stays, unread, follows },
      changes: changes.map(({ line, col, from, to }) => ({ line, col, from, to })),
      unchecked: changes
        .filter((c) => dead.some(([from, to]) => c.start >= from && c.start < to))
        .map(({ line, col, from, to }) => ({ line, col, from, to })),
      texts: tokens
        .filter((t) => t.type === "string" && /\d/.test(source.slice(t.start, t.end)))
        .map((t) => ({ line: t.line, col: t.col, text: source.slice(t.start, t.end) })),
    };
  } catch (e) {
    if (e instanceof Refuse)
      return { ok: false, reason: e.reason, error: e.message, ...(e.line !== undefined ? { line: e.line } : {}) };
    throw e;
  }
}
