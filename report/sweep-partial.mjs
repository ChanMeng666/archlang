// Cut-off and damaged text: nothing throws, every position returned stands on the name asked for, and no edit
// changes what the undamaged text means. node report/sweep-partial.mjs [cuts per plan] [maxBytes]
import { apply, core, corpus, isMainThread, pool, rng } from "./lib.mjs";
const K = Number(process.argv[2] ?? 10),
  MAX = Number(process.argv[3] ?? 3000);
const ID = /[\p{L}_][\p{L}\p{N}_]*/gu;
const job = ({ id, src, seed }) => {
  const r = rng(seed),
    o = { id, texts: 0, asked: 0, bad: [] };
  const say = (why, s, at, x) =>
    o.bad.push({
      why,
      at,
      x: JSON.stringify(x)?.slice(0, 200),
      around: s.slice(Math.max(0, at - 60), at + 30),
      src: s.length < 600 ? s : undefined,
    });
  const words = [...src.replace(/"(?:\\.|[^"\\])*"|#[^\n]*/g, (s) => " ".repeat(s.length)).matchAll(ID)];
  for (let k = 0; k < K; k++) {
    const cut = (r() * src.length) | 0,
      q = r();
    let s, _keep;
    if (q < 0.25) {
      s = src.slice(0, cut);
      _keep = (i) => i;
    } else if (q < 0.5) {
      const e = src.indexOf("\n", cut);
      s = src.slice(0, cut) + (e < 0 ? "" : src.slice(e));
    } else if (q < 0.7) {
      s = src.slice(0, cut) + src.slice(cut + 1 + ((r() * 3) | 0));
    } else if (q < 0.85) {
      s = src.slice(0, cut) + '"{}()#\\,='[(r() * 9) | 0] + src.slice(cut);
    } else s = src.slice(0, cut) + "\u{1F600}\r" + src.slice(cut);
    o.texts++;
    const near = [
      cut - 9,
      cut - 3,
      cut - 1,
      cut,
      cut + 1,
      cut + 5,
      (r() * s.length) | 0,
      (r() * s.length) | 0,
      s.length,
    ].map((x) => Math.min(s.length, Math.max(0, x)));
    for (const w of words) if (w[0].length > 0 && r() < 6 / words.length) near.push(Math.min(s.length, w.index));
    for (const at of new Set(near)) {
      o.asked += 5;
      try {
        const d = core.definition(s, at),
          h = core.hover(s, at);
        const a = /[\p{L}\p{N}_.]*$/u.exec(s.slice(0, at))[0] + /^[\p{L}\p{N}_.]*/u.exec(s.slice(at))[0];
        if (d) {
          const n = s.slice(d.start, d.end);
          if (!(d.start >= 0 && d.end <= s.length && d.start < d.end) || !a.split(".").includes(n))
            say("definition", s, at, { n, a, d });
        }
        if (h?.span && !(h.span.start <= at && at <= h.span.end && h.span.end <= s.length)) say("hover-span", s, at, h);
        core.completion(s, at, undefined, (x, y) => {
          if (!(x <= at && at <= y && y <= s.length)) say("word", s, at, [x, y]);
        });
        core.signatureHelp(s, at);
        const e = core.rename(s, at, "zqx");
        if (e) {
          const old = s.slice(e[0].span.start, e[0].span.end);
          if (e.some((x) => s.slice(x.span.start, x.span.end) !== old) || !a.split(".").includes(old))
            say("rename-text", s, at, e);
          const t = apply(s, e);
          const f = (v) =>
            core
              .compile(v)
              .diagnostics.map((x) => x.code)
              .join();
          if (f(t) !== f(s)) say("rename-diags", s, at, [old, f(s), f(t)]);
        }
      } catch (e) {
        say("crash", s, at, String(e.stack).slice(0, 300));
      }
    }
    try {
      for (const d of core.compile(s).diagnostics)
        if (d.span && !(d.span.start >= 0 && d.span.start <= d.span.end && d.span.end <= s.length))
          say("diag-span", s, 0, d);
      core.codeActions(s, { start: 0, end: s.length });
    } catch (e) {
      say("crash2", s, 0, String(e));
    }
  }
  return o;
};
const items = isMainThread
  ? (await corpus()).filter((x) => x.src.length <= MAX).map((x, i) => ({ ...x, seed: 156000 + i }))
  : [];
const res = await pool(import.meta.url, items, job);
if (res) {
  const t = { plans: res.length, texts: 0, asked: 0, bad: 0 },
    g = {};
  for (const r of res) {
    if (r.crash) {
      console.log(r);
      continue;
    }
    t.texts += r.texts;
    t.asked += r.asked;
    t.bad += r.bad.length;
    for (const b of r.bad) (g[b.why] ??= []).push({ id: r.id, ...b });
  }
  console.log(t);
  for (const [k, v] of Object.entries(g)) {
    console.log("##", k, v.length);
    for (const b of v.sort((a, b) => (a.src?.length ?? 9e9) - (b.src?.length ?? 9e9)).slice(0, 7))
      console.log(JSON.stringify(b).slice(0, 900));
  }
}
