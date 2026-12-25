/**
 * The measured work of {@link outdoorSchedule} (cards RM9.102, RM9.108): what
 * `test/schedule-outdoor.test.ts` holds linear and binds to {@link outdoorScheduleSteps}.
 *
 * `outdoorScheduleSteps` is a formula the code is not held to, so this counts what the code does
 * while one `outdoorSchedule` call runs, all of it a count (never a time). {@link COUNTED_SLOTS}
 * lists every patched function and its charge:
 * - every property read on an outdoor surface or a zone (a `Proxy`);
 * - every `Map` get/has/set/delete and `Set` has/add/delete, and `this.size` per `forEach` of either;
 * - `this.length` per call of an Array method that walks the receiver ({@link ARRAY_SCANS}, both
 *   directions, `join` and the copying `toReversed`/`toSpliced`);
 * - `sort` and `toSorted`: `this.length` per call plus every comparator call;
 * - the returned length for `slice` and `concat` (their work is the copy, not the receiver: a
 *   `slice` per group of one array is linear in total), and for `Object.keys`/`values`/`entries`;
 * - every step of an Array, Map or Set iterator (`next` on their iterator prototypes), which is what
 *   `for…of`, spread, `Array.from`, destructuring and `new Map(iterable)` walk, and what
 *   `keys()`/`values()`/`entries()` return.
 * A method this Node lacks (`toSorted`, `toReversed`, `toSpliced` before Node 20) is not patched:
 * code that runs here cannot call it either.
 * A scan per zone (or per surface) over the other side multiplies; a linear pass does not.
 * Every patch is undone before this returns, even when the call throws. Undoing restores the
 * functions, not V8's iteration fast paths a patched `next` turned off: the rest of the file may run
 * slower, never count differently.
 * Blind spots, none of which can be patched: a hand-written index loop
 * (`for (let i = 0; i < a.length; i++) a[i]`) over a plain array, `for…in` over an object's keys,
 * and a scan of a string read nothing this counter sees.
 */
import { resolveAll } from "../../src/resolve-full.js";
import { parse } from "../../src/parser.js";
import { outdoorSchedule, outdoorScheduleSteps } from "../../src/sheet-tables.js";

/** The Array methods that walk the receiver, charged `this.length` per call. */
export const ARRAY_SCANS = [
  "filter",
  "find",
  "findIndex",
  "findLast",
  "findLastIndex",
  "indexOf",
  "lastIndexOf",
  "includes",
  "some",
  "every",
  "map",
  "forEach",
  "flatMap",
  "reduce",
  "reduceRight",
  "join",
  "toReversed",
  "toSpliced",
] as const;

/**
 * `zones` zones, each holding `faces / zones` named paving surfaces, then `empty` zones holding
 * nothing (they cost the grouping a pass, and `outdoorScheduleSteps` its zone term), resolved.
 */
export function outdoorLot(zones: number, faces: number, empty = 0) {
  const src = `plan "Lot" {\n  units mm\n  schedule outdoor\n${Array.from(
    { length: zones },
    (_, z) =>
      `  zone z${z} {\n${Array.from({ length: faces / zones }, (_, k) => `    outdoor paving id=p${z}_${k} at (${k * 1000},${z * 1000}) size 900x900\n`).join("")}  }`,
  ).join("\n")}\n${Array.from({ length: empty }, (_, e) => `  zone e${e} { }\n`).join("")}}\n`;
  return resolveAll(parse(src).plan!).ir;
}

type Fn = (...a: unknown[]) => unknown;

/** How a patched function is charged: see this file's header. */
export type Charge = "call" | "size" | "length" | "sort" | "result";

/** One patched function: `target[name]`, charged by `charge`. */
export interface CountedSlot {
  target: object;
  name: string | symbol;
  charge: Charge;
}

/** The iterator prototypes `for…of` and spread step through. */
const ITERATOR_PROTOTYPES: readonly object[] = [
  Object.getPrototypeOf([][Symbol.iterator]()),
  Object.getPrototypeOf(new Map()[Symbol.iterator]()),
  Object.getPrototypeOf(new Set()[Symbol.iterator]()),
];

/**
 * Every function {@link countWork} patches, in patch order, keeping only those this Node has. The
 * iterator `next`s come last: from then on every `for…of` steps through a counted `next`.
 */
export const COUNTED_SLOTS: readonly CountedSlot[] = (
  [
    ...(["get", "has", "set", "delete"] as const).map((name) => ({ target: Map.prototype, name, charge: "call" })),
    ...(["has", "add", "delete"] as const).map((name) => ({ target: Set.prototype, name, charge: "call" })),
    { target: Map.prototype, name: "forEach", charge: "size" },
    { target: Set.prototype, name: "forEach", charge: "size" },
    ...ARRAY_SCANS.map((name) => ({ target: Array.prototype, name, charge: "length" })),
    { target: Array.prototype, name: "sort", charge: "sort" },
    { target: Array.prototype, name: "toSorted", charge: "sort" },
    { target: Array.prototype, name: "slice", charge: "result" },
    { target: Array.prototype, name: "concat", charge: "result" },
    ...(["keys", "values", "entries"] as const).map((name) => ({ target: Object, name, charge: "result" })),
    ...ITERATOR_PROTOTYPES.map((target) => ({ target, name: "next", charge: "call" })),
  ] as CountedSlot[]
).filter((s) => typeof (s.target as Record<string | symbol, unknown>)[s.name] === "function");

/**
 * Count the work `run` does (the list in this file's header). `prepare` runs first, uncounted, and
 * wraps the objects whose property reads count with `watch`; the thunk it returns runs counted.
 */
export function countWork<T>(prepare: (watch: <O extends object>(o: O) => O) => () => T): { reads: number; value: T } {
  let reads = 0;
  const watch = <O extends object>(o: O): O =>
    new Proxy(o, {
      get(t, k, r) {
        reads++;
        return Reflect.get(t, k, r);
      },
    });
  const run = prepare(watch);
  const wraps: Record<Charge, (orig: Fn) => Fn> = {
    call: (orig) =>
      function (this: unknown, ...a) {
        reads++;
        return orig.apply(this, a);
      },
    size: (orig) =>
      function (this: { size: number }, ...a) {
        reads += this.size;
        return orig.apply(this, a);
      },
    length: (orig) =>
      function (this: unknown[], ...a) {
        reads += this.length;
        return orig.apply(this, a);
      },
    sort: (orig) =>
      function (this: unknown[], ...a) {
        reads += this.length;
        const cmp = a[0] as ((x: unknown, y: unknown) => number) | undefined;
        return orig.call(
          this,
          cmp &&
            ((x: unknown, y: unknown) => {
              reads++;
              return cmp(x, y);
            }),
        );
      },
    result: (orig) =>
      function (this: unknown, ...a) {
        const out = orig.apply(this, a) as { length: number };
        reads += out.length;
        return out;
      },
  };
  const restore: (() => void)[] = [];
  const undo = () => {
    // An index loop, never `for…of`: the counted `next` is still in place while it runs.
    for (let i = restore.length - 1; i >= 0; i--) restore[i]!();
    restore.length = 0;
  };
  try {
    for (let i = 0; i < COUNTED_SLOTS.length; i++) {
      const { target, name, charge } = COUNTED_SLOTS[i]!;
      const t = target as Record<string | symbol, Fn>;
      const orig = t[name]!;
      t[name] = wraps[charge](orig);
      restore.push(() => {
        t[name] = orig;
      });
    }
    reads = 0;
    const value = run();
    const seen = reads;
    undo();
    return { reads: seen, value };
  } finally {
    undo();
  }
}

export interface OutdoorWork {
  /** What the counter saw during the one `outdoorSchedule` call. */
  reads: number;
  /** {@link outdoorScheduleSteps} on the same storey: what `resolve()` charges. */
  steps: number;
  /** The rows the call returned. */
  rows: number;
}

/** Run `outdoorSchedule` once on {@link outdoorLot}`(zones, faces, empty)` and count its work. */
export function outdoorScheduleWork(zones: number, faces: number, empty = 0): OutdoorWork {
  const ir = outdoorLot(zones, faces, empty);
  const { reads, value } = countWork((watch) => {
    const elements = ir.elements.map((e) => (e.kind === "outdoor" ? watch(e) : e));
    const zs = ir.zones!.map((z) => watch(z));
    return () => outdoorSchedule(elements, zs).rows.length;
  });
  return { reads, steps: outdoorScheduleSteps(ir.elements, ir.zones), rows: value };
}
