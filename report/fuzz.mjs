// Random one-line edits over shipped plans, through the local MCP server; `describe` on both sides is the
// oracle for `impact`. Usage: node report/fuzz.mjs <seedFrom> <seedTo>
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { connect } from "./client.mjs";
const [from, to] = process.argv.slice(2).map(Number);
const dir = fileURLToPath(new URL("../examples/", import.meta.url));
const plans = readdirSync(dir)
  .filter((f) => f.endsWith(".arch"))
  .sort()
  .map((f) => [f, readFileSync(dir + f, "utf8")])
  .filter(([, s]) => s.length < 9000 && !/^\s*import /m.test(s));
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const c = await connect();
const facts = (d) => {
  const m = new Map();
  const put = (lv, list, kind, pick) => {
    for (const e of list ?? []) m.set(`${lv}|${kind}|${e.id}`, JSON.stringify(pick(e)));
  };
  for (const s of d.levels ?? [d]) {
    const lv = s.level ?? "-";
    put(lv, s.rooms, "room", (r) => [r.label, r.uses, r.area_m2, r.bbox, r.floor_polygon ?? r.floor_circle]);
    for (const k of ["doors", "windows", "openings"])
      put(lv, s[k], k.slice(0, -1), (o) => [o.between ?? o.room, o.width, o.kind, o.centreline_at]);
    put(lv, s.furniture, "furniture", (f) => [f.category, f.at, f.size, f.room, f.bbox, f.rotate]);
  }
  return m;
};
const stats = { edits: 0, resolved: 0, hits: {} };
const hit = (k, seed, f, line, x) => {
  stats.hits[k] = (stats.hits[k] ?? 0) + 1;
  if (stats.hits[k] <= 6) console.log(`[${k}] seed ${seed} ${f}\n   ${line}\n   ${JSON.stringify(x).slice(0, 500)}`);
};
for (let seed = from; seed <= to; seed++) {
  const r = rng(seed),
    pick = (a) => a[Math.floor(r() * a.length)];
  const [f, src] = pick(plans);
  const lines = src.split("\n");
  const at = lines
    .map((l, i) => i)
    .filter(
      (i) =>
        /^\s*(room|door|window|opening|furniture|wall|column|let|stair|void|level|outdoor)\b/.test(lines[i]) &&
        /\d{3,}/.test(lines[i].replace(/#.*/, "")),
    );
  if (!at.length) continue;
  const i = pick(at),
    was = lines[i];
  const code = was.replace(/#.*/, ""),
    nums = [...code.matchAll(/(?<![\w.])\d{3,5}(?![\w.%])/g)];
  const op = r();
  if (op < 0.15)
    lines[i] = ""; // delete the statement
  else if (nums.length) {
    const n = pick(nums),
      v = +n[0] + pick([-600, -200, -100, 100, 200, 600]);
    if (v <= 0) continue;
    lines[i] = was.slice(0, n.index) + v + was.slice(n.index + n[0].length);
  }
  const now = lines.join("\n"),
    line = `${was.trim()}  =>  ${lines[i].trim()}`;
  stats.edits++;
  const [a, b, imp] = await Promise.all([
    c.call("describe", { source: src }),
    c.call("describe", { source: now }),
    c.call("impact", { source: now, against: src }),
  ]);
  if (!b.ok || !a.ok) {
    if (imp.diagnostics?.healed?.length)
      hit(
        "healed-on-unresolved",
        seed,
        f,
        line,
        imp.diagnostics.healed.map((d) => d.code),
      );
    continue;
  }
  stats.resolved++;
  const A = facts(a),
    B = facts(b);
  // An automatic id (`window_3`) is renumbered by a deletion, so those elements are compared as a multiset.
  const auto = (k) => /_\d+$/.test(k) && !new RegExp(`\\bid=${k.split("|")[2]}\\b`).test(src + now);
  const moved = [...new Set([...A.keys(), ...B.keys()])].filter((k) => A.get(k) !== B.get(k) && !auto(k));
  const bag = (m) => {
    const o = new Map();
    for (const [k, v] of m)
      if (auto(k)) {
        const key = k.slice(0, k.lastIndexOf("|")) + v;
        o.set(key, (o.get(key) ?? 0) + 1);
      }
    return o;
  };
  const P = bag(A),
    Q = bag(B);
  let unnamed = 0;
  for (const k of new Set([...P.keys(), ...Q.keys()])) unnamed += Math.abs((P.get(k) ?? 0) - (Q.get(k) ?? 0));
  const told = new Set();
  let rows = 0;
  const tell = (list, lv) => {
    for (const e of list ?? []) {
      rows++;
      told.add(`${lv}|${e.kind}|${e.id ?? e.name}`);
    }
  };
  const low = a.levels ? Math.min(...a.levels.map((l) => l.level)) : "-";
  tell(imp.changed, low);
  for (const o of imp.other_storeys ?? []) tell(o.changed, o.level);
  // `walls from rooms { open between a and b }` is `a|b:open` in describe() and `opening between a and b` here.
  const spoken = (k) => {
    const m = /^(.*?)\|opening\|(.+)\|(.+):open/.exec(k);
    return !!m && [...told].some((t) => t.startsWith(`${m[1]}|`) && t.includes(`opening between ${m[2]} and ${m[3]}`));
  };
  const missing = moved.filter((k) => !told.has(k) && !spoken(k));
  if (missing.length)
    hit(
      "impact-silent",
      seed,
      f,
      line,
      missing.map((k) => [k, A.get(k), B.get(k)]),
    );
  if (unnamed > 0 && rows === 0) hit("impact-silent-unnamed", seed, f, line, [unnamed]);
  if (
    moved.length + unnamed === 0 &&
    was !== lines[i] &&
    !rows &&
    !imp.lets?.length &&
    imp.diagnostics.broke.length + imp.diagnostics.healed.length === 0
  )
    hit("nothing-said", seed, f, line, [imp.summary.slice(0, 3)]);
  // totals
  const ta = a.totals?.floor_area_m2,
    tb = b.totals?.floor_area_m2;
  if (imp.totals && !a.levels && Math.abs((imp.totals.area_m2?.after ?? 0) - tb) > 0.006)
    hit("totals", seed, f, line, [imp.totals, ta, tb]);
  // lock every written id of the lowest storey, one at a time for the moved ones
  const written = new Set([...src.matchAll(/\bid=([A-Za-z_]\w*)/g)].map((m) => m[1]));
  const ids = [...written].filter((id) => [...A.keys()].some((k) => k.startsWith(`${low}|`) && k.endsWith(`|${id}`)));
  if (ids.length) {
    const L = await c.call("impact", { source: now, against: src, lock: ids });
    const bad = new Set([...(L.lock?.violations ?? []), ...(L.lock?.refused ?? [])].map((v) => v.id));
    const miss = moved.filter(
      (k) => k.startsWith(`${low}|`) && ids.includes(k.split("|")[2]) && !bad.has(k.split("|")[2]),
    );
    if (miss.length)
      hit(
        "lock-silent",
        seed,
        f,
        line,
        miss.map((k) => [k, A.get(k), B.get(k)]),
      );
  }
  // repair, fmt, reroll on the edited plan
  const [rp, fm, rr] = await Promise.all([
    c.call("repair", { source: now }),
    c.call("fmt", { source: now }),
    c.call("reroll", { source: now }),
  ]);
  const strip = (d) => JSON.stringify([...facts(d)]);
  if (fm.ok && strip(await c.call("describe", { source: fm.formatted })) !== strip(b))
    hit("fmt-moves", seed, f, line, []);
  let t = now;
  for (const s of [...(rr.suggestions ?? [])].sort((x, y) => y.span.start - x.span.start))
    t = t.slice(0, s.span.start) + s.replacement + t.slice(s.span.end);
  if (t !== now) {
    const [x, y] = await Promise.all([c.call("compile", { source: now }), c.call("compile", { source: t })]);
    if (x.output !== y.output) hit("reroll-moves", seed, f, line, []);
  }
  const before = await c.call("lint", { source: now });
  if (rp.changed) {
    const after = await c.call("lint", { source: rp.source });
    const count = (d) => d.diagnostics.reduce((m, x) => m.set(x.code, (m.get(x.code) ?? 0) + 1), new Map());
    const x = count(before),
      y = count(after);
    const worse = [...y].filter(([k, n]) => n > (x.get(k) ?? 0));
    if (worse.length) hit("repair-adds", seed, f, line, [worse, rp.changes]);
  }
}
console.log(JSON.stringify({ seeds: [from, to], ...stats, calls: c.calls }));
c.close();
