/**
 * The measured work of {@link outdoorSchedule} (cards RM9.102, RM9.108): what
 * `test/schedule-outdoor.test.ts` holds linear and binds to {@link outdoorScheduleSteps}.
 *
 * `outdoorScheduleSteps` is a formula the code is not held to, so this counts what the code does
 * while one `outdoorSchedule` call runs, all of it a count (never a time):
 * - every property read on an outdoor surface or a zone (a `Proxy`);
 * - every `Map` get/has/set/delete and `Set` has/add/delete, and `this.size` per `forEach` of either;
 * - `this.length` per call of an Array scanning method ({@link ARRAY_SCANS}, both directions);
 * - every sort comparator call;
 * - every step of an Array, Map or Set iterator (`next` on their iterator prototypes), which is what
 *   `for…of`, spread, `Array.from`, destructuring and `new Map(iterable)` walk, and what
 *   `keys()`/`values()`/`entries()` return.
 * A scan per zone (or per surface) over the other side multiplies; a linear pass does not.
 * Every patch is undone before this returns, even when the call throws.
 * Blind spot: a hand-written index loop (`for (let i = 0; i < a.length; i++) a[i]`) over a plain
 * array reads nothing this counter sees, nor does a scan of a string.
 */
import { resolveAll } from "../../src/ir.js";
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
] as const;

/** `zones` zones, each holding `faces / zones` named paving surfaces, resolved. */
export function outdoorLot(zones: number, faces: number) {
  const src = `plan "Lot" {\n  units mm\n  schedule outdoor\n${Array.from(
    { length: zones },
    (_, z) =>
      `  zone z${z} {\n${Array.from({ length: faces / zones }, (_, k) => `    outdoor paving id=p${z}_${k} at (${k * 1000},${z * 1000}) size 900x900\n`).join("")}  }`,
  ).join("\n")}\n}\n`;
  return resolveAll(parse(src).plan!).ir;
}

type Fn = (...a: unknown[]) => unknown;

/** The iterator prototypes `for…of` and spread step through. */
const ITERATOR_PROTOTYPES: readonly object[] = [
  Object.getPrototypeOf([][Symbol.iterator]()),
  Object.getPrototypeOf(new Map()[Symbol.iterator]()),
  Object.getPrototypeOf(new Set()[Symbol.iterator]()),
];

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
  const restore: (() => void)[] = [];
  const patch = (target: object, name: string | symbol, wrap: (orig: Fn) => Fn) => {
    const t = target as Record<string | symbol, Fn>;
    const orig = t[name];
    if (typeof orig !== "function") throw new Error(`no ${String(name)} to count`);
    t[name] = wrap(orig);
    restore.push(() => {
      t[name] = orig;
    });
  };
  const undo = () => {
    // An index loop, never `for…of`: the counted `next` is still in place while it runs.
    for (let i = restore.length - 1; i >= 0; i--) restore[i]!();
    restore.length = 0;
  };
  const perCall = (orig: Fn): Fn =>
    function (this: unknown, ...a) {
      reads++;
      return orig.apply(this, a);
    };
  const perSize = (orig: Fn): Fn =>
    function (this: { size: number }, ...a) {
      reads += this.size;
      return orig.apply(this, a);
    };
  const perLength = (orig: Fn): Fn =>
    function (this: unknown[], ...a) {
      reads += this.length;
      return orig.apply(this, a);
    };
  try {
    for (const m of ["get", "has", "set", "delete"]) patch(Map.prototype, m, perCall);
    for (const m of ["has", "add", "delete"]) patch(Set.prototype, m, perCall);
    patch(Map.prototype, "forEach", perSize);
    patch(Set.prototype, "forEach", perSize);
    for (const m of ARRAY_SCANS) patch(Array.prototype, m, perLength);
    patch(
      Array.prototype,
      "sort",
      (orig) =>
        function (this: unknown[], ...a) {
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
    );
    // Last: from here on every `for…of` steps through a counted `next`, so nothing else runs before `run`.
    for (const p of ITERATOR_PROTOTYPES) patch(p, "next", perCall);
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

/** Run `outdoorSchedule` once on {@link outdoorLot}`(zones, faces)` and count its work. */
export function outdoorScheduleWork(zones: number, faces: number): OutdoorWork {
  const ir = outdoorLot(zones, faces);
  const { reads, value } = countWork((watch) => {
    const elements = ir.elements.map((e) => (e.kind === "outdoor" ? watch(e) : e));
    const zs = ir.zones!.map((z) => watch(z));
    return () => outdoorSchedule(elements, zs).rows.length;
  });
  return { reads, steps: outdoorScheduleSteps(ir.elements, ir.zones), rows: value };
}
