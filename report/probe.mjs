import { registerHooks } from "node:module";

// Use with node --import tsx. Add exports to loaded modules in memory only.
export function expose(names) {
  const urls = new Map(
    Object.entries(names).map(([file, list]) => [new URL("../" + file, import.meta.url).href, list]),
  );
  return registerHooks({
    load(url, context, next) {
      const r = next(url, context);
      if (!urls.has(url)) return r;
      return { ...r, source: r.source + "\nexport {" + urls.get(url) + "};\n" };
    },
  });
}
export function random(seed) {
  let s = seed;
  return (n) => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return Math.floor((s / 2 ** 32) * n);
  };
}
let affected = 0,
  undecided = 0;
const samples = new Set();
export function sample(source, pending = false) {
  if (samples.has(source)) throw new Error("Repeated input " + JSON.stringify(source));
  samples.add(source);
  if (pending) undecided++;
}
if (process.argv.includes("--ledger")) {
  process.once("beforeExit", () =>
    console.log("@ledger " + JSON.stringify({ affected, undecided, sources: Array.from(samples) })),
  );
}

export function counts(label, rows) {
  affected += rows.filter(Boolean).length;
  console.log(label, rows.length, "plans,", rows.filter(Boolean).length, "affected");
}
