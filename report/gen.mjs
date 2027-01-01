// Generated flats with misplaced furniture, missing doors and windows, through the local MCP server.
// Checks: repair leaves no silent furniture fault, edits only numbers; suggest's statements clear their own fault;
// edit replaces one number. Usage: node report/gen.mjs <seedFrom> <seedTo>
import { connect } from "./client.mjs";
const [from, to] = process.argv.slice(2).map(Number);
const rng = (seed) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const USES = ["living", "bedroom", "bath", "kitchen", "office", "wc"];
const KIT = {
  living: [
    ["sofa", 2000, 900],
    ["table", 1200, 800],
    ["armchair", 800, 800],
  ],
  bedroom: [
    ["bed", 1600, 2000],
    ["wardrobe", 1200, 600],
    ["desk", 1200, 600],
  ],
  bath: [
    ["wc", 400, 700],
    ["basin", 600, 450],
    ["shower", 900, 900],
  ],
  kitchen: [
    ["stove", 600, 600],
    ["fridge", 600, 650],
    ["kitchen_sink", 800, 600],
  ],
  office: [
    ["desk", 1400, 700],
    ["bookshelf", 1000, 300],
  ],
  wc: [
    ["wc", 400, 700],
    ["basin", 500, 400],
  ],
};
function make(seed) {
  const r = rng(seed),
    pick = (a) => a[Math.floor(r() * a.length)],
    n = 2 + Math.floor(r() * 3);
  const derived = r() < 0.5,
    grid = r() < 0.4,
    ws = Array.from({ length: n }, () => 2600 + 200 * Math.floor(r() * 9));
  const W = ws.reduce((a, b) => a + b),
    H = 3600,
    hall = 1500,
    L = [];
  const uses = ws.map((_, i) => (i ? pick(USES) : "living"));
  const two = r() < 0.25,
    body = [];
  let x = 0;
  body.push(`room id=hall at (0,${H}) size ${W}x${hall} label "Hall" uses hall`);
  ws.forEach((w, i) => {
    body.push(`room id=r${i} at (${x},0) size ${w}x${H} label "Room ${i}" uses ${uses[i]}`);
    x += w;
  });
  if (derived) body.push("walls from rooms exterior 200 partition 100");
  else {
    body.push(
      `wall id=ext exterior thickness 200 { (0,0) (${W},0) (${W},${H + hall}) (0,${H + hall}) close }`,
      `wall id=mid partition thickness 100 { (0,${H}) (${W},${H}) }`,
    );
    let p = 0;
    ws.slice(0, -1).forEach((w, i) => {
      p += w;
      body.push(`wall id=p${i} partition thickness 100 { (${p},0) (${p},${H}) }`);
    });
  }
  if (r() < 0.85) body.push(`door id=front at (0,${H + hall / 2}) width 900`);
  x = 0;
  ws.forEach((w, i) => {
    if (r() < 0.8)
      body.push(`door id=d${i} at (${x + Math.round(w / 2)},${H}) width 800${r() < 0.5 ? " swing in" : " swing out"}`);
    if (r() < 0.7) body.push(`window id=w${i} at (${x + Math.round(w / 2)},0) width 1000`);
    for (let k = 0; k < 1 + Math.floor(r() * 3); k++) {
      const [c, a, b] = pick(KIT[uses[i]]);
      const st = grid ? 50 : 10;
      const fx = x + st * Math.floor((r() * (w + 200) - 200) / st),
        fy = st * Math.floor((r() * (H + 200) - 200) / st);
      body.push(`furniture id=f${i}_${k} ${c} at (${fx},${fy}) size ${a}x${b}${r() < 0.3 ? ` in r${i}` : ""}`);
    }
    x += w;
  });
  L.push('plan "G" {', "  units mm", ...(grid ? ["  grid 50"] : []));
  if (two)
    L.push(
      "  level 0 {",
      ...body.map((b) => "    " + b),
      "  }",
      "  level 1 {",
      ...body.filter((b) => !b.includes("id=front")).map((b) => "    " + b),
      "  }",
    );
  else L.push(...body.map((b) => "  " + b));
  return [L.concat("}", "").join("\n"), { two, derived }];
}
const PUSHED = new Set([
  "W_FURNITURE_WALL_COLLISION",
  "W_FURNITURE_OVERLAP",
  "W_DOORWAY_BLOCKED",
  "W_SWING_OBSTRUCTED",
  "W_FIXTURE_WRONG_ROOM",
  "W_FIXTURE_FLOATING",
]);
const c = await connect(),
  st = { plans: 0, repaired: 0, pasted: 0, edits: 0, hits: {} };
const hit = (k, seed, x) => {
  st.hits[k] = (st.hits[k] ?? 0) + 1;
  if (st.hits[k] <= 4) console.log(`[${k}] seed ${seed}`, JSON.stringify(x).slice(0, 900));
};
const count = (ds) => ds.reduce((m, d) => m.set(d.code, (m.get(d.code) ?? 0) + 1), new Map());
if (process.argv[4] === "show") {
  console.log(make(from)[0]);
  c.close();
  process.exit();
}
for (let seed = from; seed <= to; seed++) {
  const [src, { two }] = make(seed);
  st.plans++;
  const [l0, rp, sg] = await Promise.all([
    c.call("lint", { source: src }),
    c.call("repair", { source: src }),
    c.call("suggest", { source: src }),
  ]);
  if (!l0.ok) {
    hit("generator", seed, l0.diagnostics[0]);
    continue;
  }
  const l1 = await c.call("lint", { source: rp.source });
  const left = l1.diagnostics.filter((d) => PUSHED.has(d.code));
  if (rp.changed) st.repaired++;
  if (left.length && !rp.unresolved.length)
    hit("repair-silent", seed, [
      left.map((d) => d.code + " " + d.message),
      rp.changes.map((x) => x.id + " " + x.reason),
    ]);
  const a = count(l0.diagnostics),
    b = count(l1.diagnostics),
    worse = [...b].filter(([k, n]) => n > (a.get(k) ?? 0));
  const told = JSON.stringify(rp.unresolved) + JSON.stringify(rp.changes);
  if (worse.length)
    hit("repair-adds", seed, [
      worse,
      rp.changes.map((x) => [x.id, x.reason]),
      rp.unresolved.map((x) => x.reason),
      l1.diagnostics.filter((d) => worse.some((w) => w[0] === d.code)).map((d) => d.message),
    ]);
  const again = await c.call("repair", { source: rp.source });
  if (again.changed)
    hit(
      "repair-again",
      seed,
      again.changes.map((x) => [x.id, x.from, x.to, x.reason]),
    );
  for (const s of sg.suggestions ?? [])
    for (const k of s.candidates) {
      const at = s.insertAt ?? src.lastIndexOf("}");
      const next = src.slice(0, at) + "  " + k.insertText + "\n" + src.slice(at);
      st.pasted++;
      const l = await c.call("lint", { source: next });
      if (!l.ok) {
        hit("suggest-breaks", seed, [s.problem, k, l.diagnostics.map((d) => d.code + d.message)]);
        continue;
      }
      const g = await c.call("suggest", { source: next });
      if (g.suggestions.some((q) => q.code === s.code && q.roomId === s.roomId && q.level === s.level))
        hit("suggest-unhealed", seed, [s.code, s.level, s.roomId, k.insertText]);
    }
  if (!two) {
    const d = await c.call("describe", { source: src });
    const room = d.rooms.find((q) => q.id === "r0");
    const old = String(room.bbox.w),
      w = room.bbox.w + 200;
    const e = await c.call("edit", { source: src, expected_hash: d.source_hash, room: "r0", set: `size.w=${w}`, old });
    st.edits++;
    if (!e.ok) {
      if (e.reason !== "compile-error") hit("edit-refused", seed, e);
    } else if (e.source !== src.replace(`(0,0) size ${old}x`, `(0,0) size ${w}x`)) hit("edit-text", seed, e.source);
  }
}
console.log(JSON.stringify({ seeds: [from, to], ...st, calls: c.calls }));
c.close();
