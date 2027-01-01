// The items that insert more than one word (jamb marks, `from walls at`, zone `fill`, `allow` kinds), typed fresh and accepted.
import { core, corpus, errorsOf } from "./lib.mjs";
import { langPlans } from "./gen-lang.mjs";
const t = { jamb: [0, 0], allow: [0, 0], fill: [0, 0], walls: [0, 0] },
  bad = [];
const ins = (s, at, i) => {
  let a = at,
    b = at;
  while (/\w/.test(s[a - 1] ?? "")) a--;
  while (/\w/.test(s[b] ?? "")) b++;
  return s.slice(0, a) + (i.insertText ?? i.label) + s.slice(b);
};
const PARSE = /PARSE|UNKNOWN|DATUM|REF/;
const go = (k, s, at, want, _tail = "") => {
  const l = core.completion(s, at).filter(want);
  if (!l.length) {
    t[k][0]++;
    t[k][1]++;
    bad.push(`${k} none offered :: ${s.slice(at - 60, at)}`);
  }
  for (const i of l) {
    t[k][0]++;
    const o = ins(s, at, i),
      e = errorsOf(o).filter((d) => PARSE.test(d.code));
    if (e.length) {
      t[k][1]++;
      bad.push(`${k} ${i.insertText ?? i.label} → ${e[0].message.slice(0, 120)}`);
    }
  }
};
for (const { src } of langPlans(400, 56).filter((_, i) => i % 3 === 0)) {
  const m = /window on \w+\.top at 300 from n1\.end to jamb width 400/.exec(src);
  if (m) {
    const a = m.index + m[0].indexOf("from ") + 5;
    go("jamb", src.slice(0, a) + " " + src.slice(a + "n1.end to jamb ".length), a, (i) =>
      /\.(start|end)$/.test(i.label),
    );
  }
  const b = /furniture (bed|desk|sofa|shelf)[^\n]*\n/.exec(src);
  if (b && !src.includes("  furniture")) {
    const a = b.index + b[0].length - 1,
      s = `${src.slice(0, a)} clear front 600 allow ${src.slice(a)}`;
    go("allow", s, a + 23, (i, n) => i.kind === "enum" && n % 20 === 0);
  }
  const z = /zone z1 "Zone" /.exec(src);
  if (z) go("fill", src, z.index + z[0].length, (i) => i.label === "fill");
}
for (const { id, src } of (await corpus()).filter((p) => p.id.startsWith("face"))) {
  const m = /\n(room id=f\d) from walls at \([^\n]*\)/.exec(src);
  if (m) {
    const a = m.index + 1 + m[1].length + 1,
      s = src.slice(0, a) + src.slice(m.index + m[0].length);
    go("walls", s, a, (i) => i.label.startsWith("from walls"));
  }
}
console.log(t);
const g = {};
for (const b of bad) g[b] = (g[b] ?? 0) + 1;
console.log(
  Object.entries(g)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12),
);
