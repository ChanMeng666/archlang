// Seeded single mistakes in every plan; every quick fix offered is applied once.
// node report/sweep-fixes.mjs [mutations per plan] [maxBytes]
import { apply, core, corpus, extra, isMainThread, pool, rng } from "./lib.mjs";
const K = Number(process.argv[2] ?? 12),
  MAX = Number(process.argv[3] ?? 2500);
const LINES = [
  (r, w, _h) => `door at (${(w * r()) | 0},${((r() * 900) | 0) - 450}) width 800`,
  (r, w) => `window at (${(w * r()) | 0},${((r() * 500) | 0) - 250}) width 600`,
  (_r) => `door at center width 0`,
  (_r) => `furniture sofaa at (500,500) size 900x900`,
  () => `door pocket on WALL at 300 width 900`,
  () => `door sliding on WALL at center width 800 hinge left`,
  () => `door double on WALL at center width 1400 hinge left`,
  () => `window casement on WALL at center width 600 panels 9`,
  () => `window fixed on WALL at center width 600 hinge left`,
  () => `window on WALL at center width 600 sill 2200 head 900`,
  () => `window on WALL at center width 600 head 9000`,
  () => `door on WALL at center width 800 open 400`,
  () => `door on WALL at 99999 width 800`,
  () => `window on WALL at 150% width 600`,
  () => `door on WALL at 50 width 800`,
  () => `door on WALL at 400 from middle width 700`,
  (_r, w) => `dim (0,0)->(${w},0) offset -300`,
  (_r, w) => `dim (0,0)->(${w},0) offset 300`,
  (_r, w) => `dim (0,0)->(${w},0) offset 300 text "${w + 200}"`,
  () => `let i = 0\nwhile i < 2 { column at (i*500+300,300) size 200x200\ni = i + 1 }`,
  () => `wall thickness 100 { (0,0) arc (3000,0) radius 500 cw }`,
  () => `room id=zarc at (20000,0) size 2000x2000 label "Powder"`,
  () => `room id=zb right-of ROOM align middle size 1000x1000`,
  () => `room id=zb below ROOM align top size 1000x1000`,
  () => `room id=zb right-of ROOMM size 1000x1000`,
  () => `room zb at (30000,0) size 1000x1000`,
  () => `window on ROOM.north width 600`,
  () => `window on ROOM width 600`,
  () => `door on ROOM width 800`,
  () => `furniture wc at (900,900) size 400x700 rotate 180`,
  () => `furniture bed at (900,900) size 2000x1400`,
  () => `furnitur bed at (500,500)`,
  () => `rom at (0,0) size 1000x1000`,
  () => `windw at (500,0) width 500`,
  () => `door on WALL at center widht 800`,
  () => `door on WALL at center width 800 swing ot`,
];
const mutate = (src, r) => {
  const q = r();
  const close = src.lastIndexOf("}");
  if (q < 0.55) {
    const w = src.match(/wall id=(\w+)/)?.[1],
      m = src.match(/room id=(\w+)/)?.[1];
    const l = LINES[(r() * LINES.length) | 0](r, 3000 + ((r() * 3000) | 0), 3000);
    if ((/WALL/.test(l) && !w) || (/ROOM/.test(l) && !m)) return null;
    return [`${src.slice(0, close)}\n${l.replaceAll("WALL", w).replaceAll("ROOM", m)}\n${src.slice(close)}`, l];
  }
  const words = [...src.matchAll(/(?<![#"\w.])[a-z]{4,}(?![\w"])/g)],
    nums = [...src.matchAll(/(?<![\w.])\d{3,5}(?![\w.])/g)];
  if (q < 0.8 && words.length) {
    const m = words[(r() * words.length) | 0],
      i = 1 + ((r() * (m[0].length - 1)) | 0),
      w = m[0],
      t = r() < 0.5 ? w.slice(0, i) + w.slice(i + 1) : w.slice(0, i - 1) + w[i] + w[i - 1] + w.slice(i + 1);
    return [src.slice(0, m.index) + t + src.slice(m.index + w.length), `${w}→${t}`];
  }
  if (!nums.length) return null;
  const m = nums[(r() * nums.length) | 0],
    t = Math.round(m[0] * [0.1, 0.5, 1.03, 1.4, 3][(r() * 5) | 0]);
  return [src.slice(0, m.index) + t + src.slice(m.index + m[0].length), `${m[0]}→${t}`];
};
const all = (s) => {
  const c = core.compile(s).diagnostics;
  return c.some((d) => d.severity === "error") ? c : [...c, ...core.lint(s)];
};
const job = ({ id, src, seed }) => {
  const r = rng(seed),
    o = { id, muts: 0, offers: 0, by: {}, bad: [] };
  const run = (s, note) => {
    const ds = all(s),
      errs = ds.filter((d) => d.severity === "error").map((d) => d.code);
    for (const a of core.codeActions(s, { start: 0, end: s.length }, core.lint(s))) {
      o.offers++;
      const code = a.diagnostic.code;
      const b = (o.by[code] ??= [0, 0]);
      b[0]++;
      const t = apply(s, a.edits),
        after = all(t),
        ae = after.filter((d) => d.severity === "error").map((d) => d.code);
      const n = (l) => l.filter((d) => d.code === code).length,
        fresh = extra(ae, errs);
      const warn = extra(
        after.filter((d) => d.severity !== "error").map((d) => d.code),
        ds.filter((d) => d.severity !== "error").map((d) => d.code),
      );
      let why;
      if (n(after) >= n(ds)) why = "stays";
      else if (fresh.length) why = `new ${[...new Set(fresh)].slice(0, 2)}`;
      else if (!errs.length && warn.length) why = `warns ${[...new Set(warn)].slice(0, 2)}`;
      if (why) {
        b[1]++;
        o.bad.push({
          code,
          why,
          note,
          pref: a.isPreferred,
          title: a.title,
          msg: a.diagnostic.message.slice(0, 160),
          edit: a.edits
            .map((e) => `${s.slice(e.span.start, e.span.end)}⇒${e.newText}`)
            .join(" ; ")
            .slice(0, 200),
          fresh: after.find((d) => d.code === (fresh[0] ?? warn[0]))?.message.slice(0, 160),
          src: s.length < 700 ? s : undefined,
        });
      }
    }
  };
  run(src, "as is");
  for (let k = 0; k < K; k++) {
    const m = mutate(src, r);
    if (!m) continue;
    o.muts++;
    run(...m);
  }
  return o;
};
const items = isMainThread
  ? (await corpus())
      .filter((x) => x.src.length <= MAX && /^\s*(#.*\n\s*)*plan/.test(x.src))
      .map((x, i) => ({ ...x, seed: 56000 + i }))
  : [];
const res = await pool(import.meta.url, items, job);
if (res) {
  const t = { plans: res.length, mutants: 0, offers: 0, bad: 0 },
    by = {},
    g = {};
  for (const r of res) {
    if (r.crash) {
      console.log(r);
      continue;
    }
    t.mutants += r.muts;
    t.offers += r.offers;
    t.bad += r.bad.length;
    for (const [k, [a, b]] of Object.entries(r.by)) {
      by[k] ??= [0, 0];
      by[k][0] += a;
      by[k][1] += b;
    }
    for (const b of r.bad) (g[`${b.code} ${b.why}`] ??= []).push({ id: r.id, ...b });
  }
  console.log(t, by);
  for (const [k, v] of Object.entries(g).sort((a, b) => b[1].length - a[1].length)) {
    console.log(`\n## ${v.length} ${k}`);
    for (const b of v.sort((x, y) => (x.src?.length ?? 1e9) - (y.src?.length ?? 1e9)).slice(0, 2))
      console.log(
        `  ${b.id} [${b.note}] pref=${b.pref} "${b.title}"\n   msg: ${b.msg}\n   edit: ${b.edit}\n   new: ${b.fresh}`,
      );
  }
}
