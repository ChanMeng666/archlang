// Where the program itself names a room, wall, landing or binding, completion must offer that name: with the word whole,
// with the word deleted, and with the rest of the line deleted too. A binding offered in an expression must be readable there.
// node report/sweep-recall.mjs [maxBytes]
import { codes, core, corpus, extra, isMainThread, pool } from "./lib.mjs";
const MAX = Number(process.argv[2] ?? 20000);
const job = ({ id, src }) => {
  const r = { id, refs: 0, asked: 0, miss: [], unread: [], applied: 0 };
  const base = codes(src);
  if (base.length) return r;
  const code = src.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g, (s) => " ".repeat(s.length));
  const shapes = new Map(),
    stop = Date.now() + 9000; // per plan; plans cut short are counted
  for (const m of code.matchAll(/[A-Za-z_\u4e00-\u9fff][\w\u4e00-\u9fff]*(?:\.[A-Za-z_]\w*)*/g)) {
    const def = core.definition(src, m.index + 1);
    if (!def || (def.start <= m.index + 1 && def.end >= m.index + 1)) continue;
    if (Date.now() > stop) {
      r.cut = 1;
      break;
    }
    r.refs++;
    const name = src.slice(def.start, def.end),
      eol = (src.indexOf("\n", m.index) + 1 || src.length + 1) - 1,
      end = m.index + m[0].length;
    const ls = code.lastIndexOf("\n", m.index) + 1,
      head = code
        .slice(ls, m.index)
        .trim()
        .split(/[\s(]+/)[0],
      prev = code
        .slice(0, m.index)
        .trim()
        .split(/[\s(,]+/)
        .at(-1);
    const k = `${head}|${prev}`.replace(/\d+/g, "9");
    const n = (shapes.get(k) ?? 0) + 1;
    shapes.set(k, n);
    if (n > 6) continue;
    for (const [how, text, at] of [
      ["whole", src, m.index + 1],
      ["deleted", src.slice(0, m.index) + src.slice(end), m.index],
      ["rest-deleted", src.slice(0, m.index) + src.slice(eol), m.index],
      ["eof", src.slice(0, m.index), m.index],
    ]) {
      r.asked++;
      const items = core.completion(text, at),
        has = items.some((i) => i.label === name || i.label === m[0] || m[0].startsWith(`${i.label}.`));
      if (!has) r.miss.push({ how, head, prev, word: m[0], n: items.length, first: items[0]?.label });
      if (how === "whole" && items.some((i) => i.label === "min"))
        for (const it of items) {
          if (!/^(let |parameter |for )/.test(it.detail ?? "") || it.label === m[0]) continue;
          r.applied++;
          const x = extra(codes(src.slice(0, m.index) + it.label + src.slice(end)), base).filter((c) =>
            /UNKNOWN_(REF|FN|FUNC)|UNDEF/.test(c),
          );
          if (x.length) r.unread.push({ head, prev, word: m[0], it: it.label, kind: it.kind, d: it.detail, x: x[0] });
        }
    }
  }
  return r;
};
const items = isMainThread ? (await corpus()).filter((x) => x.src.length <= MAX) : [];
const res = await pool(import.meta.url, items, job);
if (res) {
  const t = { plans: res.length, cut: 0, refs: 0, asked: 0, applied: 0, miss: 0, unread: 0 },
    g = {},
    h = {};
  for (const r of res) {
    if (r.crash) {
      console.log(r);
      continue;
    }
    for (const k of ["refs", "asked", "applied"]) t[k] += r[k];
    t.cut += r.cut ?? 0;
    t.miss += r.miss.length;
    t.unread += r.unread.length;
    for (const b of r.miss)
      (g[`${b.how} head=${b.head} prev=${b.prev}`.replace(/\d+/g, "9")] ??= []).push(
        `${r.id}:${b.word} (${b.n}, ${b.first})`,
      );
    for (const b of r.unread)
      (h[`${b.head} ${b.prev} ${b.kind} ${b.x}`.replace(/\d+/g, "9")] ??= []).push(
        `${r.id}: ${b.word}→${b.it} [${b.d}]`,
      );
  }
  console.log(t);
  const show = (q) =>
    Object.entries(q)
      .sort((a, b) => b[1].length - a[1].length)
      .slice(0, 70)
      .forEach(([k, v]) => console.log(v.length, k, "::", [...new Set(v)].slice(0, 2).join(" | ").slice(0, 220)));
  console.log("== missing");
  show(g);
  console.log("== offered but not readable");
  show(h);
}
