/**
 * The laws every public reader of a plan is held to over the hostile-input table (card RM9.580;
 * `test/tables/hostile-inputs.ts`). Each is a plain function from results to violations, so a test
 * can also hand it a deliberately broken reader and see it fail (`test/hostile-inputs-laws.test.ts`).
 *
 * 1. {@link observe}: the reader does not throw, and the same input gives the same result twice.
 * 2. {@link unknownIds}: every id a result names is an id of the resolved plan. Which fields carry
 *    ids is measured, not listed: a field is an id field once one of its values, on any row, is a
 *    plan id. From then on each of its values must be one, or be allowed by a {@link KeyRule}.
 * 3. {@link moveViolations}: after the whole plan moves, the result has the same shape and words,
 *    and each number differs by nothing or by the move along one axis.
 * 4. {@link growthViolation}: as the plan doubles, the bytes a result adds stay under three times
 *    what the doubling before added (twice is linear, four times is quadratic).
 * 5. {@link echoViolation}: a longer text makes the result longer by at most a fixed multiple.
 *
 * None of these compares a result with a stored copy of itself: the ids come from `resolvePlan`,
 * the move from the source, the sizes from the row.
 */

import { resolvePlan } from "../../src/index.js";
import { ACROSS, at, hostilePlans, longText, MOVE, ORIGIN, SCALED, type Offset } from "../tables/hostile-inputs.js";

// ---------------------------------------------------------------------------
// Results as plain data
// ---------------------------------------------------------------------------

/** A result as JSON-able data: maps, sets and byte arrays spelled out, functions and `undefined` dropped. */
export function plain(v: unknown, seen: Set<object> = new Set()): unknown {
  if (v === null || typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : String(v);
  if (typeof v === "bigint") return String(v);
  if (typeof v !== "object") return undefined;
  if (seen.has(v)) return "[cycle]";
  seen.add(v);
  let out: unknown;
  if (v instanceof Uint8Array) out = { bytes: v.length, head: Array.from(v.subarray(0, 64)) };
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

/** The bytes a result prints as: its JSON in UTF-8. */
export const bytesOf = (v: unknown): number => Buffer.byteLength(JSON.stringify(v) ?? "", "utf8");

// ---------------------------------------------------------------------------
// 1. No throw, same twice
// ---------------------------------------------------------------------------

export interface Observed {
  /** The result as plain data; absent when the call threw. */
  value?: unknown;
  /** Why the law does not hold: the thrown message, or that two calls differed. */
  broken?: string;
}

/** Call a reader twice on one input. A promise is awaited. */
export async function observe(call: () => unknown): Promise<Observed> {
  let a: unknown;
  let b: unknown;
  try {
    a = plain(await call());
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

/**
 * Every id of a plan as `resolvePlan` resolves it: each element of each storey, each wall a
 * `walls from rooms` derived, each placed instance, and the storey names. An unresolvable plan
 * has none.
 */
export function planIds(source: string): Set<string> {
  const ids = new Set<string>();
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

/** One string a result holds: the field (`parent.key`) and the value. */
export interface Leaf {
  key: string;
  value: string;
}

/**
 * Every string of a result with the field that holds it. A string in an array belongs to the
 * array's field. Under a field named in `maps`, the object's own keys are values of that field
 * too (an adjacency map keyed by room id).
 */
export function leaves(v: unknown, maps: ReadonlySet<string>, key = "$", out: Leaf[] = []): Leaf[] {
  if (typeof v === "string") out.push({ key, value: v });
  else if (Array.isArray(v)) for (const x of v) leaves(x, maps, key, out);
  else if (v && typeof v === "object") {
    const own = key.slice(key.lastIndexOf(".") + 1);
    for (const [k, x] of Object.entries(v)) {
      if (WRITTEN_TREES.has(k)) continue;
      if (maps.has(own)) {
        out.push({ key, value: k });
        leaves(x, maps, key, out);
      } else leaves(x, maps, `${own}.${k}`, out);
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
  /** Does this value belong, given the plan's ids? */
  readonly allows: (value: string, ids: ReadonlySet<string>) => boolean;
}

export interface IdSample {
  /** What produced the result, for the message. */
  readonly from: string;
  readonly value: unknown;
  readonly ids: ReadonlySet<string>;
}

/**
 * The values of id fields that are no id of their plan. A field is an id field when at least
 * `minHits` of its values over all samples are plan ids; `rules` then says what else it may hold.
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
      else if (!rules[l.key.slice(l.key.lastIndexOf(".") + 1)]?.allows(l.value, s.ids)) {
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

/**
 * Where two results differ by more than a move: a different shape, a different word, or a number
 * whose change is not {@link movedBy} the move. Numbers written inside a string (a message, an SVG
 * path) are compared the same way. At most `limit` are returned.
 */
export function moveViolations(a: unknown, b: unknown, m: Offset, limit = 5): string[] {
  const out: string[] = [];
  const walk = (x: unknown, y: unknown, path: string): void => {
    if (out.length >= limit) return;
    if (typeof x === "number" && typeof y === "number") {
      if (!movedBy(y - x, m)) out.push(`${path}: ${x} became ${y}`);
    } else if (typeof x === "string" && typeof y === "string") {
      if (x === y) return;
      // A SHA-256 printed in a text names the source, like a `*_hash` field.
      const tx = x.replace(DIGEST, "<sha256>");
      const ty = y.replace(DIGEST, "<sha256>");
      const nx = tx.match(NUMBER) ?? [];
      const ny = ty.match(NUMBER) ?? [];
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
    } else if (Array.isArray(x) && Array.isArray(y)) {
      if (x.length !== y.length) out.push(`${path}: ${x.length} entries became ${y.length}`);
      else for (const [i, v] of x.entries()) walk(v, y[i], `${path}[${i}]`);
    } else if (x && y && typeof x === "object" && typeof y === "object" && !Array.isArray(x) && !Array.isArray(y)) {
      const kx = Object.keys(x);
      const ky = Object.keys(y);
      if (kx.join("\n") !== ky.join("\n")) out.push(`${path}: keys ${kx.join(",")} became ${ky.join(",")}`);
      else
        for (const k of kx)
          if (!ENCODES_SOURCE.test(k))
            walk((x as Record<string, unknown>)[k], (y as Record<string, unknown>)[k], `${path}.${k}`);
    } else if (x !== y)
      out.push(`${path}: ${JSON.stringify(x)?.slice(0, 80)} became ${JSON.stringify(y)?.slice(0, 80)}`);
  };
  walk(a, b, "$");
  return out;
}

// ---------------------------------------------------------------------------
// 4–5. Output is bounded by the plan
// ---------------------------------------------------------------------------

/** The most one doubling may add, as a multiple of what the doubling before added: 2 is linear, 4 quadratic. */
export const GROWTH_MAX = 3;
/** Below this many added bytes a step is noise (a count gaining a digit), not growth. */
export const GROWTH_FLOOR = 256;

/**
 * Output sizes at four plan sizes, each double the one before. A violation when each of the last
 * two doublings added more than {@link GROWTH_MAX} times what the doubling before it added.
 *
 * Two steps, not one, because a plan crosses thresholds as it grows: a row of rooms draws clean
 * until its labels no longer fit, and then every room gains a warning at once. One such jump is a
 * step; growth that is still over linear at the next doubling is the shape of the output.
 */
export function growthViolation(bytes: readonly [number, number, number, number]): string | undefined {
  const added = [bytes[1] - bytes[0], bytes[2] - bytes[1], bytes[3] - bytes[2]] as const;
  const over = (i: 1 | 2): boolean =>
    added[i] > GROWTH_FLOOR && added[i] > GROWTH_MAX * Math.max(added[i - 1]!, GROWTH_FLOOR);
  if (over(1) && over(2))
    return `output grew ${bytes.join(" → ")} bytes as the plan doubled three times: the steps added ${added.join(", ")}, each over ${GROWTH_MAX} × the one before`;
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
// All of them, over the table
// ---------------------------------------------------------------------------

/** A reader of a plan: the source in, any result out (a promise is awaited). */
export type Reader = (source: string) => unknown;

/** Which law a reader broke on a row. */
export type Law = "throws" | "unstable" | "moved" | "moved-across" | "grows" | "echoes";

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
}

export interface LawOptions {
  /** Is this reader's result projected, so that a move mixes the axes? The two move laws are not asked of it. */
  readonly noMove?: (reader: string) => boolean;
  /** Skip the second move ({@link ACROSS}) for every reader. */
  readonly noAcross?: boolean;
  /** Called between readers, so a long run lets the test worker answer its host. */
  readonly pause?: () => Promise<void>;
}

/**
 * Hold every reader to laws 1, 3, 4 and 5 over the whole table, and collect what law 2 reads.
 * A reader that throws on a row is reported once for that row and asked nothing more about it.
 */
export async function runLaws(readers: Readonly<Record<string, Reader>>, opts: LawOptions = {}): Promise<LawRun> {
  const findings: Finding[] = [];
  const samples: IdSample[] = [];
  let calls = 0;
  const here = hostilePlans(ORIGIN);
  const moved = hostilePlans(MOVE);
  const across = hostilePlans(ACROSS);
  const ids = here.map((p) => planIds(p.source));
  for (const [reader, call] of Object.entries(readers)) {
    await opts.pause?.();
    const once = async (source: string): Promise<Observed> => {
      calls++;
      try {
        return { value: plain(await call(source)) };
      } catch (e) {
        return { broken: `threw ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`.slice(0, 400) };
      }
    };
    for (const [i, p] of here.entries()) {
      const row = p.name;
      calls += 2;
      const a = await observe(() => call(p.source));
      if (a.broken) {
        findings.push({ reader, row, law: a.value === undefined ? "throws" : "unstable", detail: a.broken });
        continue;
      }
      samples.push({ from: `${reader} on ${row}`, value: a.value, ids: ids[i]! });
      if (opts.noMove?.(reader)) continue;
      for (const [law, plans, m] of [
        ["moved", moved, MOVE],
        ["moved-across", across, ACROSS],
      ] as const) {
        if (law === "moved-across" && opts.noAcross) continue;
        const b = await once(plans[i]!.source);
        if (b.broken) findings.push({ reader, row, law: "throws", detail: `after the move: ${b.broken}` });
        else {
          const v = moveViolations(a.value, b.value, m, 3);
          if (v.length > 0) findings.push({ reader, row, law, detail: v.join("; ") });
        }
      }
    }
    for (const r of SCALED) {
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
  }
  return { findings, samples, calls };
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
): Promise<Finding | undefined> {
  const ring = SCALED.find((r) => r.name === "ring")!;
  const source = ring.source(ring.sizes[1], at(ORIGIN));
  const bytes: number[] = [];
  for (const n of ARGUMENT_SIZES) {
    try {
      bytes.push(bytesOf(plain(await call(source, longText(n)))));
    } catch (e) {
      return {
        reader,
        row: LONG_ARGUMENT_ROW,
        law: "throws",
        detail: `with ${n} characters: ${String(e)}`.slice(0, 400),
      };
    }
  }
  const v = echoViolation(bytes as [number, number, number, number], ARGUMENT_SIZES);
  return v ? { reader, row: LONG_ARGUMENT_ROW, law: "echoes", detail: v } : undefined;
}
