// Each keyword written in the corpus is misspelt once per place it is used, and a foreign word is put after each clause.
// A spelling fix offered must leave fewer errors and, when it is the preferred one, give the original text back.
// node report/sweep-spelling.mjs [maxBytes]
import { apply, core, corpus, errorsOf, isMainThread, pool } from "./lib.mjs";
const MAX = Number(process.argv[2] ?? 9000);
const typos = (w) => [
  w.slice(0, 1) + w.slice(2),
  w.slice(0, -1),
  w + w.at(-1),
  w.slice(0, -2) + w.at(-1) + w.at(-2),
  `${w}s`,
];
const job = ({ id, src, skip }) => {
  const o = { id, tried: 0, offered: 0, back: 0, bad: [] };
  if (errorsOf(src).length) return o;
  const code = src.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g, (s) => " ".repeat(s.length));
  for (const m of code.matchAll(/(?<![\w.])[a-z][a-z_-]{2,}(?![\w(])/g)) {
    const ls = code.lastIndexOf("\n", m.index) + 1,
      head = code
        .slice(ls, m.index)
        .trim()
        .split(/[\s(]+/)[0],
      prev = code
        .slice(ls, m.index)
        .trim()
        .split(/[\s(,]+/)
        .at(-1)
        .replace(/[\d.]+/g, "9");
    const key = `${head}|${prev.replace(/\d+\w*$/, "")}|${m[0]}`;
    if (skip.includes(key) || o.seen?.has(key)) continue;
    (o.seen ??= new Set()).add(key);
    if (/=$/.test(code.slice(0, m.index).trimEnd())) continue;
    for (const t of typos(m[0])) {
      if (t === m[0]) continue;
      const s = src.slice(0, m.index) + t + src.slice(m.index + m[0].length),
        es = errorsOf(s);
      if (!es.length) continue;
      o.tried++;
      const acts = core.codeActions(s, { start: 0, end: s.length }).filter((a) => a.diagnostic.severity === "error");
      if (!acts.length) continue;
      o.offered++;
      if (acts.some((a) => apply(s, a.edits) === src)) {
        o.back++;
        if (!acts.some((a) => a.isPreferred && apply(s, a.edits) !== src)) continue;
      }
      for (const a of acts) {
        const out = apply(s, a.edits);
        if (out === src) continue;
        const e = errorsOf(out);
        if (!e.length) {
          if (a.isPreferred) o.bad.push({ why: "preferred, compiles, other meaning", key, t, title: a.title });
          continue;
        }
        o.bad.push({
          why: a.isPreferred ? "preferred, error" : "offered, error",
          key,
          t,
          title: a.title,
          m0: es[0].message.slice(0, 90),
          m1: e[0].message.slice(0, 90),
        });
      }
    }
  }
  delete o.seen;
  return o;
};
const items = isMainThread
  ? (await corpus())
      .filter((x) => x.src.length <= MAX && (!x.id.startsWith("lang") || /0$/.test(x.id)))
      .map((x) => ({ ...x, skip: [] }))
  : [];
// Each place is tried in the first plan that has it.
if (isMainThread) {
  const seen = new Set();
  for (const it of items) {
    const code = it.src.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g, (s) => " ".repeat(s.length));
    const mine = new Set();
    for (const m of code.matchAll(/(?<![\w.])[a-z][a-z_-]{2,}(?![\w(])/g)) {
      const ls = code.lastIndexOf("\n", m.index) + 1;
      const k = `${
        code
          .slice(ls, m.index)
          .trim()
          .split(/[\s(]+/)[0]
      }|${code
        .slice(ls, m.index)
        .trim()
        .split(/[\s(,]+/)
        .at(-1)
        .replace(/[\d.]+/g, "9")
        .replace(/\d+\w*$/, "")}|${m[0]}`;
      mine.add(k);
    }
    it.skip = [...mine].filter((k) => seen.has(k));
    mine.forEach((k) => seen.add(k));
  }
}
const res = await pool(import.meta.url, items, job);
if (res) {
  const t = { plans: res.length, tried: 0, offered: 0, back: 0, bad: 0 },
    g = {};
  for (const r of res) {
    if (r.crash) {
      console.log(r);
      continue;
    }
    for (const k of ["tried", "offered", "back"]) t[k] += r[k];
    t.bad += r.bad.length;
    for (const b of r.bad) (g[b.why] ??= []).push({ id: r.id, ...b });
  }
  console.log(t);
  for (const [k, v] of Object.entries(g)) {
    console.log("##", k, v.length);
    const seen = new Set();
    for (const b of v) {
      const q = b.title + b.m1;
      if (seen.has(q)) continue;
      seen.add(q);
      if (seen.size > 45) break;
      console.log(`  ${b.id} ${b.key} ${b.t} => ${b.title} :: ${b.m0} → ${b.m1}`);
    }
  }
}
