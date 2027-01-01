// Every `id=` and every binding, renamed to ten names. node report/sweep-rename.mjs [maxBytes] [names renamed per plan]
import { apply, core, corpus, errorsOf, isMainThread, pool } from "./lib.mjs";
const MAX = Number(process.argv[2] ?? 9000);
const PER = Number(process.argv[3] ?? 6);
const NAMES = ["left", "landing", "start", "door", "x", "厨房", "my room", "abs", "zqFresh", "wall"];
const strip = (v, n, old) =>
  JSON.stringify(v, (k, x) =>
    ["span", "line", "col", "relatedSpans", "fixes", "start", "end", "source_hash"].includes(k) &&
    (typeof x === "number" || Array.isArray(x)) &&
    !(Array.isArray(x) && typeof x[0] === "string") &&
    !(Array.isArray(x) && !x.length)
      ? undefined
      : x,
  ).replace(new RegExp(`(?<![\\p{L}\\p{N}_])${n}(?![\\p{L}\\p{N}_])`, "gu"), old);
const job = ({ id, src }) => {
  const r = { id, asked: 0, edits: 0, refused: {}, bad: [] };
  if (errorsOf(src).length) return { ...r, skipped: 1 };
  const before = core.describe(src),
    lint0 = core.lint(src);
  const code = src.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g, (x) => " ".repeat(x.length));
  const toks = [...code.matchAll(/(?:\bid\s*=\s*|\blet\s+|\bfor\s+|\bcomponent\s+)([\p{L}_][\p{L}\p{N}_]*)/gu)];
  const step = Math.max(1, Math.ceil(toks.length / PER));
  for (const m of toks.filter((_, i) => i % step === 0)) {
    const at = m.index + m[0].length - m[1].length;
    for (const n of NAMES) {
      if (n === m[1]) continue;
      r.asked++;
      let o;
      try {
        o = core.renameOutcome(src, at, n);
      } catch (e) {
        r.bad.push({ why: "crash", m: m[0], n, e: String(e) });
        continue;
      }
      if (!o) {
        r.refused["null:" + n] = (r.refused["null:" + n] ?? 0) + 1;
        continue;
      }
      if (o.refused) {
        const k = o.refused
          .replace(/"[^"]*"/g, "«»")
          .replace(/line \d+/, "line N")
          .slice(0, 110);
        r.refused[k] = (r.refused[k] ?? 0) + 1;
        continue;
      }
      r.edits++;
      const out = apply(src, o.edits),
        errs = errorsOf(out);
      if (errs.length) {
        r.bad.push({ why: "error", m: m[0], n, e: errs[0].message });
        continue;
      }
      const used = new RegExp(`(?<![\\p{L}\\p{N}_])${n}(?![\\p{L}\\p{N}_])`, "u").test(src);
      if (used && n !== "zqFresh") {
        // the new name occurs elsewhere: compare areas only
        const a = core.describe(out);
        const f = (d) =>
          JSON.stringify([
            d.summary,
            (d.rooms ?? []).map((q) => [q.area_m2, q.bbox]),
            (d.openings ?? []).length,
          ]).replace(new RegExp(`\\b(${n}|${m[1]})\\b`, "gu"), "_");
        if (f(a) !== f(before)) r.bad.push({ why: "describe", m: m[0], n });
        continue;
      }
      const a = strip(core.describe(out), n, m[1]),
        b = strip(before, n, m[1]);
      if (a !== b) {
        let i = 0;
        while (a[i] === b[i]) i++;
        r.bad.push({ why: "describe", m: m[0], n, e: `${b.slice(i - 60, i + 60)} => ${a.slice(i - 60, i + 60)}` });
        continue;
      }
      const c = (l) =>
        l
          .map((d) => d.code)
          .sort()
          .join();
      const l1 = core.lint(out);
      if (c(l1) !== c(lint0)) r.bad.push({ why: "lint", m: m[0], n, e: `${c(lint0)} => ${c(l1)}` });
      const back = core.renameOutcome(out, o.edits.map((e) => e.span.start).sort((p, q) => p - q)[0], m[1]);
      if (!back?.edits || apply(out, back.edits) !== src) r.bad.push({ why: "back", m: m[0], n, e: back?.refused });
    }
  }
  return r;
};
const items = isMainThread ? (await corpus()).filter((x) => x.src.length <= MAX) : [];
const res = await pool(import.meta.url, items, job);
if (res) {
  const t = { plans: res.length, skipped: 0, asked: 0, edits: 0, bad: 0 },
    ref = {},
    g = {};
  for (const r of res) {
    if (r.crash) {
      console.log(r);
      continue;
    }
    t.skipped += r.skipped ?? 0;
    t.asked += r.asked;
    t.edits += r.edits;
    t.bad += r.bad.length;
    for (const [k, v] of Object.entries(r.refused)) ref[k] = (ref[k] ?? 0) + v;
    for (const b of r.bad) (g[`${b.why} ${b.n}`] ??= []).push({ id: r.id, ...b });
  }
  console.log(t, ref);
  for (const [k, v] of Object.entries(g))
    console.log(k, v.length, JSON.stringify(v.slice(0, 4), null, 1).slice(0, 1800));
}
