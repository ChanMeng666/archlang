/**
 * The laws every public reader of a plan is held to over the hostile-input table (card RM9.580;
 * `test/tables/hostile-inputs.ts`). Each is a plain function from results to violations, so a test
 * can also hand it a deliberately broken reader and see it fail (`test/hostile-inputs-laws.test.ts`).
 *
 * 1. {@link observe}: the reader does not throw, and the same input gives the same result twice,
 *    with every memo cleared between the two calls so the second is not the first one's cache.
 * 2. {@link unknownIds}: every id a result names is an id of the resolved plan. Which fields carry
 *    ids is measured, not listed: a field is an id field once one of its values, on any row, is a
 *    plan id. From then on each of its values must be one, or be allowed by a {@link KeyRule}.
 * 3. {@link moveViolations}: after the whole plan moves, the result has the same shape and words,
 *    a field named `x` or `y` differs by exactly the move along its axis, and every other number
 *    by nothing or by the move along one axis.
 * 4. {@link growthViolation}: as the plan doubles, what a result adds beyond twice the doubling
 *    before (the part over linear) does not itself keep multiplying.
 * 5. {@link echoViolation}: a longer text makes the result longer by at most a fixed multiple.
 * 6. {@link uncatalogued}: a source that cannot be drawn is answered without a throw, and every
 *    diagnostic code in the answer is one the catalogue has.
 *
 * {@link runLaws} also counts, per reader, the rows it answered with something
 * ({@link substantial}): a reader that was refused on every row was not tested.
 *
 * None of these compares a result with a stored copy of itself: the ids come from `resolvePlan`,
 * the move from the source, the sizes from the row.
 */

import { clearCache, ERROR_CODES, parse, resolvePlan } from "../../src/index.js";
import { sha256 } from "./digest.js";
import {
  ACROSS,
  at,
  BAD,
  hostilePlans,
  longText,
  MOVE,
  type Offset,
  ORIGIN,
  SCALED,
} from "../tables/hostile-inputs.js";

// ---------------------------------------------------------------------------
// Results as plain data
// ---------------------------------------------------------------------------

/**
 * A result as JSON-able data: maps and sets spelled out, functions and `undefined` dropped. A byte
 * array (a PDF, a PNG) becomes its length and the SHA-256 of all of it, so two files are the same
 * only when every byte is.
 */
export function plain(v: unknown, seen: Set<object> = new Set()): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : String(v);
  if (typeof v === "bigint") return String(v);
  if (typeof v !== "object") return undefined;
  if (seen.has(v)) return "[cycle]";
  seen.add(v);
  let out: unknown;
  if (v instanceof Uint8Array) out = { bytes: v.length, sha256: sha256(v) };
  else if (v instanceof Map) out = [...v].map(([k, x]) => [plain(k, seen), plain(x, seen)]);
  else if (v instanceof Set) out = [...v].map((x) => plain(x, seen));
  else if (Array.isArray(v)) out = v.map((x) => plain(x, seen) ?? null);
  else {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) {
      const p = plain(x, seen);
      if (p !== undefined) o[k] = p;
    }
    out = o;
  }
  seen.delete(v);
  return out;
}

/** The bytes of the byte arrays a {@link plain} result holds. */
function binaryBytes(v: unknown): number {
  if (Array.isArray(v)) return v.reduce<number>((n, x) => n + binaryBytes(x), 0);
  if (!v || typeof v !== "object") return 0;
  const o = v as Record<string, unknown>;
  if (typeof o.bytes === "number" && typeof o.sha256 === "string" && Object.keys(o).length === 2) return o.bytes;
  return Object.values(o).reduce<number>((n, x) => n + binaryBytes(x), 0);
}

/** The bytes a result prints as: its JSON in UTF-8, and each byte array at its real length. */
export const bytesOf = (v: unknown): number => Buffer.byteLength(JSON.stringify(v) ?? "", "utf8") + binaryBytes(v);

// ---------------------------------------------------------------------------
// 1. No throw, same twice
// ---------------------------------------------------------------------------

export interface Observed {
  /** The result as plain data; absent when the call threw. */
  value?: unknown;
  /** Why the law does not hold: the thrown message, or that two calls differed. */
  broken?: string;
}

/**
 * Call a reader twice on one input, clearing every memo of the core between the two: without that
 * the second call of a memoised function returns the first call's own object, and the comparison
 * is of a result with itself. A promise is awaited.
 */
export async function observe(call: () => unknown): Promise<Observed> {
  let a: unknown;
  let b: unknown;
  try {
    a = plain(await call());
    clearCache();
    b = plain(await call());
  } catch (e) {
    return { broken: `threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`.slice(0, 400) };
  }
  const ja = JSON.stringify(a);
  if (ja !== JSON.stringify(b)) return { value: a, broken: "two calls on the same input gave different results" };
  return { value: a };
}

// ---------------------------------------------------------------------------
// 2. Every id is in the plan
// ---------------------------------------------------------------------------

// A suite asks for the same plans' ids and words once per test: each plan is resolved once a file.
const IDS = new Map<string, ReadonlySet<string>>();
const WORDS = new Map<string, PlanWords>();

/**
 * Every id of a plan as `resolvePlan` resolves it: each element of each storey, each wall a
 * `walls from rooms` derived, each placed instance, and the storey names. An unresolvable plan
 * has none.
 */
export function planIds(source: string): ReadonlySet<string> {
  const had = IDS.get(source);
  if (had) return had;
  const ids = new Set<string>();
  IDS.set(source, ids);
  const r = resolvePlan(source);
  const irs = r.levels.length > 0 ? r.levels.map((l) => l.ir) : r.ir ? [r.ir] : [];
  const take = (v: unknown): void => {
    if (typeof v === "string" && v !== "") ids.add(v);
  };
  for (const ir of irs) {
    for (const e of ir.elements) take(e.id);
    for (const w of ir.walls ?? []) take(w.id);
    for (const i of ir.instances ?? []) take(i.name);
  }
  return ids;
}

/** Names a plan has that are no element's id, which a field of ids may still hold. */
export interface PlanWords {
  /** The category of every wall, drawn or derived, on any storey. */
  readonly wallCategories: ReadonlySet<string>;
  /** Every `let` the plan writes at its top level. */
  readonly lets: ReadonlySet<string>;
  /** The parameters of the plan's components. */
  readonly params: ReadonlySet<string>;
  /** The label of every room and `outdoor`, on any storey, as resolved. */
  readonly labels: ReadonlySet<string>;
}
const NO_WORDS: PlanWords = { wallCategories: new Set(), lets: new Set(), params: new Set(), labels: new Set() };

/** The {@link PlanWords} of a plan. */
export function planWords(source: string): PlanWords {
  const had = WORDS.get(source);
  if (had) return had;
  const wallCategories = new Set<string>();
  const labels = new Set<string>();
  const r = resolvePlan(source);
  const irs = r.levels.length > 0 ? r.levels.map((l) => l.ir) : r.ir ? [r.ir] : [];
  for (const ir of irs) {
    for (const e of ir.elements)
      if (e.kind === "wall") wallCategories.add(e.category);
      else if ((e.kind === "room" || e.kind === "outdoor") && e.label) labels.add(e.label);
    for (const w of ir.walls ?? []) wallCategories.add(w.category);
  }
  const lets = new Set<string>();
  for (const n of parse(source).plan?.body ?? []) if (n.kind === "let") lets.add(n.name);
  const params = new Set([...(parse(source).plan?.components.values() ?? [])].flatMap((c) => c.params));
  const words = { wallCategories, lets, params, labels };
  WORDS.set(source, words);
  return words;
}

/** One string a result holds: the field (`parent.key`) and the value. */
export interface Leaf {
  key: string;
  value: string;
  /** The nearest object the string stands in. */
  holder?: object | undefined;
}

/**
 * Every string of a result with the field that holds it. A string in an array belongs to the
 * array's field. Under a field named in `maps`, the object's own keys are values of that field
 * too (an adjacency map keyed by room id).
 */
export function leaves(v: unknown, maps: ReadonlySet<string>, key = "$", out: Leaf[] = [], holder?: object): Leaf[] {
  if (typeof v === "string") out.push({ key, value: v, holder });
  else if (Array.isArray(v)) for (const x of v) leaves(x, maps, key, out, holder);
  else if (v && typeof v === "object") {
    const own = key.slice(key.lastIndexOf(".") + 1);
    for (const [k, x] of Object.entries(v)) {
      if (WRITTEN_TREES.has(k)) continue;
      if (maps.has(own)) {
        out.push({ key, value: k });
        leaves(x, maps, key, out, v);
      } else leaves(x, maps, `${own}.${k}`, out, v);
    }
  }
  return out;
}

/**
 * Fields that hold a parse tree: the plan as written, before any id is resolved. A name there is
 * the author's text (`main` inside a component, `b.right` in a placement), not an id of the plan,
 * so the id law does not read below them.
 */
export const WRITTEN_TREES: ReadonlySet<string> = new Set(["ast", "plan", "body", "components"]);

/** What an id field may hold besides a plan id. */
export interface KeyRule {
  /** Why the field holds something that is not an id. */
  readonly why: string;
  /** Does this value belong, given the plan's ids and its other names ({@link PlanWords})? */
  readonly allows: (value: string, ids: ReadonlySet<string>, words: PlanWords, holder: object | undefined) => boolean;
}

export interface IdSample {
  /** What produced the result, for the message. */
  readonly from: string;
  readonly value: unknown;
  readonly ids: ReadonlySet<string>;
  /** The plan's other names ({@link planWords}); none when not given. */
  readonly words?: PlanWords;
}

/**
 * The values of id fields that are no id of their plan. A field is an id field when at least
 * `minHits` of its values over all samples are plan ids; `rules` then says what else it may hold, by
 * the field with the one it stands in (`rows.name`) or, when no rule names that, by the field alone.
 */
export function unknownIds(
  samples: readonly IdSample[],
  rules: Readonly<Record<string, KeyRule>>,
  maps: ReadonlySet<string>,
  minHits = 1,
): { idFields: string[]; violations: string[] } {
  const hits = new Map<string, number>();
  const misses = new Map<string, string[]>();
  for (const s of samples)
    for (const l of leaves(s.value, maps)) {
      if (s.ids.has(l.value)) hits.set(l.key, (hits.get(l.key) ?? 0) + 1);
      else if (
        !(rules[l.key] ?? rules[l.key.slice(l.key.lastIndexOf(".") + 1)])?.allows(
          l.value,
          s.ids,
          s.words ?? NO_WORDS,
          l.holder,
        )
      ) {
        const list = misses.get(l.key) ?? [];
        if (list.length < 5) list.push(`${s.from}: ${l.key} = ${JSON.stringify(l.value.slice(0, 80))}`);
        misses.set(l.key, list);
      }
    }
  const idFields = [...hits].filter(([, n]) => n >= minHits).map(([k]) => k);
  return { idFields: idFields.sort(), violations: idFields.flatMap((k) => misses.get(k) ?? []) };
}

// ---------------------------------------------------------------------------
// 3. A moved plan gives a moved result
// ---------------------------------------------------------------------------

const DIGEST = /\b[0-9a-f]{64}\b/g;
const NUMBER = /-?\d+(?:\.\d+)?(?:e[-+]?\d+)?/g;
const EPS = 1e-6;

/**
 * Fields that are a hash or an encoding of the source text (`source_hash`, a share link): moved
 * text is other text, so they differ by more than the move and say nothing about the plan.
 */
export const ENCODES_SOURCE = /(^|_)hash$|^(playground|embed|sha256)$/;

/** May a number change by `d` when the plan moves by `m`? Nothing, or the move along one axis, either way. */
export function movedBy(d: number, m: Offset): boolean {
  const a = Math.abs(d);
  return a < EPS || Math.abs(a - Math.abs(m.x)) < EPS || Math.abs(a - Math.abs(m.y)) < EPS;
}

/** The field names that say which axis a number lies on. */
const AXIS: Readonly<Record<string, "x" | "y">> = { x: "x", y: "y" };

export interface MoveOptions {
  /** At most this many violations are returned. */
  readonly limit?: number;
  /**
   * Is this `parent.x` or `parent.y` field measured from something that moves with the plan (a
   * page, a host, a size)? Then it is held only to {@link movedBy}. Every other `x` and `y` is an
   * absolute plan position and must differ by exactly the move along its axis. `path` is where in
   * the result the field stands.
   */
  readonly relative?: (field: string, path: string) => boolean;
  /**
   * Is this number, as large as a position of the table's plans, known to be something else (a
   * total length, a view's height)? Every other number of that size ({@link positional}), in a
   * field or written in a text, must have changed: one that reads the same after the move is the
   * old position.
   */
  readonly fixed?: (n: number) => boolean;
}

/**
 * Is a number the size of a coordinate of the table's plans? They stand at 200 m from the origin
 * and every coordinate keeps six digits at every position (`hostile-inputs.ts`), which no size,
 * count or area in square metres of those plans reaches.
 */
export const positional = (n: number): boolean => Math.abs(n) >= 200_000 && Math.abs(n) < 1_000_000;

/**
 * Where two results differ by more than a move: a different shape, a different word, a field
 * named `x` or `y` that did not change by exactly the move along that axis, or any other number
 * whose change is not {@link movedBy} the move. Numbers written inside a string (a message, an
 * SVG path) are compared the second way. A number the size of a position ({@link positional})
 * that did not change at all is a violation wherever it stands, unless its field is `fixed`: a
 * drawing whose text still reads the old coordinates has not moved.
 */
export function moveViolations(a: unknown, b: unknown, m: Offset, opts: MoveOptions = {}): string[] {
  const limit = opts.limit ?? 5;
  const out: string[] = [];
  const stayed = (n: number): boolean => positional(n) && (m.x !== 0 || m.y !== 0) && !opts.fixed?.(n);
  // The position-sized numbers a text holds, a colour left out: `#555555` is not five hundred thousand.
  const held = (text: string): number[] =>
    [...text.matchAll(NUMBER)].filter((n) => !/[#\w]/.test(text[n.index - 1] ?? "")).map((n) => Number(n[0]));
  const walk = (x: unknown, y: unknown, path: string, field: string, key: string): void => {
    if (out.length >= limit) return;
    if (typeof x === "number" && typeof y === "number") {
      const axis = AXIS[key];
      if (x === y && stayed(x)) out.push(`${path}: ${x} is the size of a position and did not move`);
      else if (axis && !opts.relative?.(field, path)) {
        // A position that came back as it was is the old position: the reader did not see the move.
        if (Math.abs(y - x - m[axis]) >= EPS)
          out.push(`${path}: ${x} became ${y}, not ${x + m[axis]} (the plan moved ${m[axis]} along ${axis})`);
      } else if (!movedBy(y - x, m)) out.push(`${path}: ${x} became ${y}`);
    } else if (typeof x === "string" && typeof y === "string") {
      // A SHA-256 printed in a text names the source, like a `*_hash` field.
      const tx = x.replace(DIGEST, "<sha256>");
      const ty = y.replace(DIGEST, "<sha256>");
      const nx = tx.match(NUMBER) ?? [];
      const ny = ty.match(NUMBER) ?? [];
      if (x === y) {
        // The same text: right for a name, and the old drawing when it holds positions.
        const old = held(tx).find(stayed);
        if (old !== undefined)
          out.push(
            `${path}: the text did not change, and its ${old} is the size of a position: ${JSON.stringify(x.slice(0, 80))}`,
          );
        return;
      }
      if (tx.replace(NUMBER, "#") !== ty.replace(NUMBER, "#") || nx.length !== ny.length) {
        out.push(
          `${path}: the text changed: ${JSON.stringify(x.slice(0, 120))} became ${JSON.stringify(y.slice(0, 120))}`,
        );
        return;
      }
      for (let i = 0; i < nx.length; i++)
        // The same digits are the same number, whatever they are part of (a colour reads `1e2127`).
        if (nx[i] !== ny[i] && !movedBy(Number(ny[i]) - Number(nx[i]), m)) {
          out.push(`${path}: number ${i + 1} in the text, ${nx[i]}, became ${ny[i]}`);
          return;
        }
      // The numbers that are the same in both: none of them may be a position.
      const kept = new Set(nx.filter((n, i) => n === ny[i]).map(Number));
      const old = held(tx).find((n) => kept.has(n) && stayed(n));
      if (old !== undefined)
        out.push(`${path}: a number in the text, ${old}, is the size of a position and did not move`);
    } else if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) out.push(`${path}: ${x.length} entries became ${y.length}`);
      else for (const [i, v] of x.entries()) walk(v, y[i], `${path}[${i}]`, field, key);
    } else if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !Array.isArray(y)) {
      const kx = Object.keys(x);
      const ky = Object.keys(y);
      if (kx.join("\n") !== ky.join("\n")) out.push(`${path}: keys ${kx.join(",")} became ${ky.join(",")}`);
      else
        for (const k of kx)
          if (!ENCODES_SOURCE.test(k))
            walk(
              (x as Record<string, unknown>)[k],
              (y as Record<string, unknown>)[k],
              `${path}.${k}`,
              `${key}.${k}`,
              k,
            );
    } else if (x !== y)
      out.push(`${path}: ${JSON.stringify(x)?.slice(0, 80)} became ${JSON.stringify(y)?.slice(0, 80)}`);
  };
  walk(a, b, "$", "$", "$");
  return out;
}

/** A result with every number replaced by `#`, every list sorted and every text's words sorted: what is left when order and position go. */
export function skeleton(v: unknown): string {
  if (typeof v === "number") return "#";
  // A text is its words, sorted: a path's loops come in another order as its points do.
  if (typeof v === "string")
    return JSON.stringify(v.replace(DIGEST, "<sha256>").replace(NUMBER, "#").split(/\s+/).sort().join(" "));
  if (Array.isArray(v)) return `[${v.map(skeleton).sort().join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.entries(v)
      .filter(([k]) => !ENCODES_SOURCE.test(k))
      .map(([k, x]) => `${k}:${skeleton(x)}`)
      .join(",")}}`;
  return JSON.stringify(v) ?? "null";
}

/** Every number of a result, those written inside strings included. */
function numbersOf(v: unknown, out: number[] = []): number[] {
  if (typeof v === "number") out.push(v);
  else if (typeof v === "string") for (const n of v.replace(DIGEST, "").match(NUMBER) ?? []) out.push(Number(n));
  else if (Array.isArray(v)) for (const x of v) numbersOf(x, out);
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) if (!ENCODES_SOURCE.test(k)) numbersOf(x, out);
  return out;
}

/**
 * The move law for a reader that is known to list the same things in another order after a move
 * ({@link moveViolations} fails on it): the two results must still hold the same words and the
 * same lists once each list and each text's words are sorted, and the same numbers, each kept or moved along one axis.
 * It does not know which number belongs where, so it is the weaker law; it still fails when a
 * shape gains or loses a point, a word changes, or a number goes anywhere but with the plan.
 */
export function reorderViolations(a: unknown, b: unknown, m: Offset, limit = 3): string[] {
  if (skeleton(a) !== skeleton(b))
    return ["with every list sorted and every number masked, the two results still differ"];
  // Thousandths of a millimetre: a moved coordinate carries the rounding of the larger number.
  const key = (n: number): number => Math.round(n * 1000);
  const left = new Map<number, number>();
  for (const n of numbersOf(b)) left.set(key(n), (left.get(key(n)) ?? 0) + 1);
  const take = (k: number): boolean => {
    for (const near of [k, k - 1, k + 1]) {
      const c = left.get(near) ?? 0;
      if (c === 0) continue;
      left.set(near, c - 1);
      return true;
    }
    return false;
  };
  // A drawing may count y upwards (DXF does), so a position moves by the offset either way.
  const moves = [...new Set([m.x, -m.x, m.y, -m.y])].map(key);
  const out: string[] = [];
  // Kept numbers first: a size has one place to go, and a zero must not take a moved position's place.
  const waiting = numbersOf(a).filter((n) => !take(key(n)));
  for (const n of waiting)
    if (!moves.some((d) => take(key(n) + d)) && out.length < limit)
      out.push(`the number ${n} is neither kept nor moved`);
  return out;
}

// ---------------------------------------------------------------------------
// 4–5. Output is bounded by the plan
// ---------------------------------------------------------------------------

/** The most one doubling may add, as a multiple of what the doubling before added: 2 is linear, 4 quadratic. */
export const GROWTH_MAX = 3;
/** Below this many added bytes a step is noise (a count gaining a digit), not growth. */
export const GROWTH_FLOOR = 256;

/** Below this many bytes over linear a step is noise: a few counts gaining a digit. */
export const EXCESS_FLOOR = 96;

/**
 * Output sizes at four plan sizes, each double the one before. A violation in either of two cases.
 *
 * - Each of the last two doublings added more than {@link GROWTH_MAX} times what the one before
 *   it added: output that is plainly over linear.
 * - What a doubling added beyond twice the one before (`added[i] − 2·added[i−1]`, zero for linear
 *   output) is itself more than {@link GROWTH_MAX} times larger at the last doubling than at the
 *   one before, and is at least a tenth of its own step. This is the quadratic part on its own,
 *   which the first case misses while a larger linear part hides it: `3000·n + 20·n²` never
 *   triples a step, and its excess still quadruples.
 *
 * Both ask for two steps, because a plan crosses thresholds as it grows: a row of rooms draws
 * clean until its labels no longer fit, and then every room gains a warning at once. One such
 * jump gives one large step or one large excess, and the next one is back to linear.
 */
export function growthViolation(bytes: readonly [number, number, number, number]): string | undefined {
  const added = [bytes[1] - bytes[0], bytes[2] - bytes[1], bytes[3] - bytes[2]] as const;
  const over = (i: 1 | 2): boolean =>
    added[i] > GROWTH_FLOOR && added[i] > GROWTH_MAX * Math.max(added[i - 1]!, GROWTH_FLOOR);
  if (over(1) && over(2))
    return `output grew ${bytes.join(" → ")} bytes as the plan doubled three times: the steps added ${added.join(", ")}, each over ${GROWTH_MAX} × the one before`;
  const excess = [added[1] - 2 * added[0], added[2] - 2 * added[1]] as const;
  // Output that shrinks has no growth to judge, and an excess under a tenth of its step is the
  // numbers gaining digits as the plan widens (`n log n`), which no four sizes tell from noise.
  if (added[0] > 0 && excess[0] > EXCESS_FLOOR && excess[0] * 10 >= added[1] && excess[1] > GROWTH_MAX * excess[0])
    return `output grew ${bytes.join(" → ")} bytes as the plan doubled three times: beyond twice the step before, the steps added ${excess.join(" then ")}, over ${GROWTH_MAX} × more`;
  return undefined;
}

/** How many times a result may repeat one written text. */
export const ECHO_MAX = 8;

/**
 * Output sizes at four text lengths against the source sizes. A violation when a step made the
 * output longer by more than {@link ECHO_MAX} times what it added to the source.
 */
export function echoViolation(
  bytes: readonly [number, number, number, number],
  source: readonly [number, number, number, number],
): string | undefined {
  for (const i of [1, 2, 3] as const) {
    const out = bytes[i] - bytes[i - 1]!;
    const src = source[i] - source[i - 1]!;
    if (out > ECHO_MAX * src + GROWTH_FLOOR)
      return `output grew by ${out} bytes for ${src} more bytes of text: over ${ECHO_MAX} copies of it`;
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// 6. A source that cannot be drawn
// ---------------------------------------------------------------------------

const CODE = /^[EW]_[A-Z0-9_]+$/;
const CATALOGUE: ReadonlySet<string> = new Set(ERROR_CODES);

/** Every diagnostic code a result holds (a `code` field shaped like one) that the catalogue does not have. */
export function uncatalogued(v: unknown, out: Set<string> = new Set()): Set<string> {
  if (Array.isArray(v)) for (const x of v) uncatalogued(x, out);
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) {
      if (k === "code" && typeof x === "string" && CODE.test(x) && !CATALOGUE.has(x)) out.add(x);
      else uncatalogued(x, out);
    }
  return out;
}

// ---------------------------------------------------------------------------
// Did the reader do anything
// ---------------------------------------------------------------------------

/** Does a result hold anything: a number, a word, `true`, at any depth? Empty lists, `null`, `""` and `false` do not count. */
export function substantial(v: unknown): boolean {
  if (v === null || v === undefined || v === "" || v === false) return false;
  if (Array.isArray(v)) return v.some(substantial);
  if (typeof v === "object") return Object.values(v).some(substantial);
  return true;
}

/** The default reading of "it worked": something came back, and it is not an `ok: false` refusal. */
export const fruitful = (v: unknown): boolean =>
  substantial(v) && !(v !== null && typeof v === "object" && (v as { ok?: unknown }).ok === false);

// ---------------------------------------------------------------------------
// All of them, over the table
// ---------------------------------------------------------------------------

/** A reader of a plan: the source in, any result out (a promise is awaited). */
export type Reader = (source: string) => unknown;

/** Which law a reader broke on a row. */
export type Law = "throws" | "unstable" | "moved" | "moved-across" | "reordered" | "grows" | "echoes" | "uncatalogued";

export interface Finding {
  readonly reader: string;
  readonly row: string;
  readonly law: Law;
  readonly detail: string;
}

/** The name a finding is listed under in the known table. */
export const findingKey = (f: Pick<Finding, "reader" | "row" | "law">): string => `${f.reader} | ${f.row} | ${f.law}`;

export interface LawRun {
  /** Every broken law, in reader then row order. */
  readonly findings: Finding[];
  /** Each result at {@link ORIGIN} with its plan's ids, for {@link unknownIds}. */
  readonly samples: IdSample[];
  /** How many times a reader was called. */
  readonly calls: number;
  /** Per reader, the rows of the table it answered with something ({@link LawOptions.fruitful}). */
  readonly answered: Map<string, string[]>;
}

export interface LawOptions {
  /** Is this reader's result projected, so that a move mixes the axes? The two move laws are not asked of it. */
  readonly noMove?: (reader: string) => boolean;
  /** Skip the second move ({@link ACROSS}) for every reader. */
  readonly noAcross?: boolean;
  /** Called before every call of a reader, so a long run lets the test worker answer its host. */
  readonly pause?: () => Promise<void>;
  /** Did the reader do its work on this row? Default {@link fruitful}. */
  readonly fruitful?: (value: unknown) => boolean;
  /** See {@link MoveOptions.relative}. */
  readonly relative?: (field: string, path: string) => boolean;
  /** See {@link MoveOptions.fixed}. */
  readonly fixed?: (n: number) => boolean;
  /**
   * Readers known to list the same things in another order after the {@link ACROSS} move. The
   * strict finding is still reported (the known list names it); they are held to
   * {@link reorderViolations} beside it, and a failure of that is the law `reordered`.
   */
  readonly reorders?: (reader: string) => boolean;
  /** Is this reader not run over the four sizes of the long-text row? (`NO_LONG_TEXT`, hostile-subjects.ts) */
  readonly noLongText?: (reader: string) => boolean;
  /** Run one part of the table only ({@link phases}); absent, all of it. */
  readonly phase?: string;
}

const SIZES = "the sizes of ";
const BAD_SOURCES = "sources that cannot be drawn";

/**
 * The parts a run over the table is cut into, so that no single test holds a slow reader for long:
 * each row at its three positions, each scaled row at its four sizes, and the sources that cannot
 * be drawn. The slowest reader (`finish`, and a PNG) then takes about two seconds in its longest part.
 */
export const phases = (): string[] => [
  ...hostilePlans(ORIGIN).map((p) => p.name),
  ...SCALED.map((r) => `${SIZES}${r.name}`),
  BAD_SOURCES,
];

const thrown = (e: unknown): string =>
  `threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`.slice(0, 400);

/**
 * Hold every reader to laws 1, 3, 4, 5 and 6 over the whole table, and collect what law 2 reads.
 * A reader that throws on a row is reported once for that row and asked nothing more about it.
 */
export async function runLaws(readers: Readonly<Record<string, Reader>>, opts: LawOptions = {}): Promise<LawRun> {
  const findings: Finding[] = [];
  const samples: IdSample[] = [];
  const answered = new Map<string, string[]>();
  let calls = 0;
  const here = hostilePlans(ORIGIN);
  const moved = hostilePlans(MOVE);
  const across = hostilePlans(ACROSS);
  const ids = here.map((p) => planIds(p.source));
  const words = here.map((p) => planWords(p.source));
  const works = opts.fruitful ?? fruitful;
  for (const [reader, call] of Object.entries(readers)) {
    const rows: string[] = [];
    answered.set(reader, rows);
    const once = async (source: string): Promise<Observed> => {
      await opts.pause?.();
      calls++;
      try {
        return { value: plain(await call(source)) };
      } catch (e) {
        return { broken: thrown(e) };
      }
    };
    const twice = async (source: string): Promise<Observed> => {
      await opts.pause?.();
      calls += 2;
      return observe(() => call(source));
    };
    const part = opts.phase;
    for (const [i, p] of here.entries()) {
      if (part && part !== p.name) continue;
      const row = p.name;
      const a = await twice(p.source);
      if (a.broken) {
        findings.push({ reader, row, law: a.value === undefined ? "throws" : "unstable", detail: a.broken });
        continue;
      }
      if (works(a.value)) rows.push(row);
      // A plan that draws gets catalogued codes too: its warnings are diagnostics like any other.
      const strange = [...uncatalogued(a.value)];
      if (strange.length > 0)
        findings.push({
          reader,
          row,
          law: "uncatalogued",
          detail: `codes the catalogue does not have: ${strange.join(", ")}`,
        });
      samples.push({ from: `${reader} on ${row}`, value: a.value, ids: ids[i]!, words: words[i]! });
      if (opts.noMove?.(reader)) continue;
      for (const [law, plans, m] of [
        ["moved", moved, MOVE],
        ["moved-across", across, ACROSS],
      ] as const) {
        if (law === "moved-across" && opts.noAcross) continue;
        const b = await once(plans[i]!.source);
        if (b.broken) {
          findings.push({ reader, row, law: "throws", detail: `after the move: ${b.broken}` });
          continue;
        }
        const v = moveViolations(a.value, b.value, m, { limit: 3, relative: opts.relative, fixed: opts.fixed });
        if (v.length === 0) continue;
        findings.push({ reader, row, law, detail: v.join("; ") });
        if (law === "moved-across" && opts.reorders?.(reader)) {
          const r = reorderViolations(a.value, b.value, m);
          if (r.length > 0) findings.push({ reader, row, law: "reordered", detail: r.join("; ") });
        }
      }
    }
    for (const r of SCALED) {
      if (part && part !== `${SIZES}${r.name}`) continue;
      if (r.grows === "text" && opts.noLongText?.(reader)) continue;
      const p = at(ORIGIN);
      const sources = r.sizes.map((n) => r.source(n, p)) as [string, string, string, string];
      const bytes: number[] = [];
      for (const s of sources) {
        const o = await once(s);
        if (o.broken) {
          findings.push({ reader, row: r.name, law: "throws", detail: o.broken });
          break;
        }
        bytes.push(bytesOf(o.value));
      }
      if (bytes.length < 4) continue;
      const sized = bytes as [number, number, number, number];
      const echo = r.grows === "text";
      const v = echo
        ? echoViolation(sized, sources.map((s) => Buffer.byteLength(s, "utf8")) as [number, number, number, number])
        : growthViolation(sized);
      if (v) findings.push({ reader, row: r.name, law: echo ? "echoes" : "grows", detail: v });
    }
    for (const bad of BAD) {
      if (bad.heavy || (part && part !== BAD_SOURCES)) continue;
      const a = await twice(bad.source);
      if (a.broken) {
        findings.push({ reader, row: bad.name, law: a.value === undefined ? "throws" : "unstable", detail: a.broken });
        continue;
      }
      const unknown = [...uncatalogued(a.value)];
      if (unknown.length > 0)
        findings.push({
          reader,
          row: bad.name,
          law: "uncatalogued",
          detail: `codes the catalogue does not have: ${unknown.join(", ")}`,
        });
    }
  }
  return { findings, samples, calls, answered };
}

/** The lengths a free-text argument is tried at, in characters; the last is the size a reviewer asks about. */
export const ARGUMENT_SIZES = [7_500, 15_000, 30_000, 60_000] as const;
/** The row a long argument is recorded under in a finding. */
export const LONG_ARGUMENT_ROW = "long-argument-value";

/**
 * Law 5 for an argument instead of the source: call a reader with one free-text argument at each
 * of {@link ARGUMENT_SIZES} over a plan with many elements, and hold the output to the echo law
 * against the argument's length. An argument copied onto every element breaks it.
 */
export async function argumentEcho(
  reader: string,
  call: (source: string, text: string) => unknown,
  pause?: () => Promise<void>,
): Promise<Finding | undefined> {
  const bytes: number[] = [];
  for (const n of ARGUMENT_SIZES) {
    await pause?.();
    const size = await argumentBytes(reader, call, n);
    if (typeof size !== "number") return size;
    bytes.push(size);
  }
  return argumentVerdict(reader, bytes);
}

/** One size of {@link argumentEcho}: the bytes the reader prints for an argument of `n` characters, or the finding when it throws. */
export async function argumentBytes(
  reader: string,
  call: (source: string, text: string) => unknown,
  n: number,
): Promise<number | Finding> {
  const ring = SCALED.find((r) => r.name === "ring")!;
  const source = ring.source(ring.sizes[1], at(ORIGIN));
  try {
    return bytesOf(plain(await call(source, longText(n))));
  } catch (e) {
    return {
      reader,
      row: LONG_ARGUMENT_ROW,
      law: "throws",
      detail: `with ${n} characters: ${thrown(e)}`.slice(0, 400),
    };
  }
}

/** The echo law over the four sizes {@link argumentBytes} measured. */
export function argumentVerdict(reader: string, bytes: readonly number[]): Finding | undefined {
  const v = echoViolation(bytes as [number, number, number, number], ARGUMENT_SIZES);
  return v ? { reader, row: LONG_ARGUMENT_ROW, law: "echoes", detail: v } : undefined;
}
