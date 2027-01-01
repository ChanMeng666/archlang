// Shared by every HUNT-56 sweep. Run from the repository root after `npm run build`.
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { isMainThread, parentPort, Worker, workerData } from "node:worker_threads";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
export const core = await import(pathToFileURL(resolve("dist/index.js")).href);
const walk = (d) =>
  readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(`${d}/${e.name}`) : e.name.endsWith(".arch") ? [`${d}/${e.name}`] : [],
  );
/** ONLY=<regexp> narrows the ids. Every shipped example, then COUNT random plans (seed 56, from HUNT-49's generator). */
export async function corpus(random = 320, lang = 400) {
  const { langPlans } = await import("./gen-lang.mjs");
  const files = walk("examples")
    .sort()
    .map((f) => ({ id: f, src: readFileSync(f, "utf8") }));
  const gen = execFileSync("node", ["report/gen.mjs", String(random), "56"], { encoding: "utf8", maxBuffer: 1 << 28 })
    .trim()
    .split("\n")
    .map(JSON.parse);
  const all = [...files, ...gen.map(({ id, src }) => ({ id, src })), ...langPlans(lang, 56)];
  return process.env.ONLY ? all.filter((x) => new RegExp(process.env.ONLY).test(x.id)) : all;
}
export const errorsOf = (src) => core.compile(src).diagnostics.filter((d) => d.severity === "error");
/** One line per error, without position. */
export const codes = (src) =>
  errorsOf(src)
    .map((d) => d.code)
    .sort();
export const extra = (after, before) => {
  const l = [...before];
  return after.filter((c) => {
    const i = l.indexOf(c);
    if (i < 0) return true;
    l.splice(i, 1);
    return false;
  });
};
export const apply = (src, edits) =>
  [...edits]
    .sort((a, b) => b.span.start - a.span.start || b.span.end - a.span.end)
    .reduce((t, e) => t.slice(0, e.span.start) + e.newText + t.slice(e.span.end), src);
export function rng(seed) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Run `job(item)` over `items` on 4 threads; results in order. */
export async function pool(url, items, job) {
  if (!isMainThread) {
    parentPort.on("message", ([i, x]) => {
      let r;
      try {
        r = job(x);
      } catch (e) {
        r = { crash: String(e.stack).slice(0, 600), id: x.id };
      }
      parentPort.postMessage([i, r]);
    });
    return null;
  }
  const out = Array(items.length);
  let next = 0,
    done = 0;
  const order = items.map((_, i) => i).sort((a, b) => items[b].src.length - items[a].src.length);
  if (!items.length) return out;
  return new Promise((ok, bad) => {
    const ws = Array.from({ length: 4 }, () => {
      const w = new Worker(new URL(url), { argv: process.argv.slice(2) });
      const give = () => {
        if (next < order.length) {
          const i = order[next++];
          w.postMessage([i, items[i]]);
        }
      };
      w.on("message", ([i, r]) => {
        out[i] = r;
        if (++done === items.length) {
          ws.forEach((x) => x.terminate());
          ok(out);
        } else give();
      });
      w.on("error", bad);
      give();
      return w;
    });
  });
}
export { isMainThread, workerData };
