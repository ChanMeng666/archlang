// Widen a room through its `let`, then run the default `fix`, several rounds; watch which rooms each literal door joins.
// node report/drift.mjs lo hi
import { core, mcp, rng, sha } from "./lib.mjs";
const [lo, hi] = process.argv.slice(2).map(Number);
let plans = 0, bad = 0, steps = 0, green = 0;
for (let seed = lo; seed <= hi; seed++) {
  const r = rng(seed * 13 + 1), h = 100 * r.int(28, 50), w0 = 100 * r.int(28, 40), total = w0 + 100 * r.int(40, 60), y = 50 * r.int(12, h / 50 - 12);
  let s = `plan "P" {
  let W = ${w0}
  wall id=shell exterior thickness 200 { (0,0) (${total},0) (${total},${h}) (0,${h}) close }
  wall id=mid partition thickness 100 { (W,0) (W,${h}) }
  room id=a at (0,0) size W x ${h}
  room id=b at (W,0) size (${total} - W) x ${h}
  door id=front at (1000,${h}) width 900
  door id=side at (${total},${h / 2}) width 900
  door id=d at (${w0},${y}) width 900
}`;
  plans++;
  const trail = [];
  for (let i = 0; i < 6; i++) {
    const old = Number(/let W = (\d+)/.exec(s)[1]), to = old + 100 * r.pick([-8, -5, -3, 2, 4, 6, 9]);
    if (to < 2000 || to > total - 2000) continue;
    const e = await mcp("edit", { source: s, expected_hash: sha(s), room: "a", set: `size.w=${to}`, old: String(old), via: "W", lock: ["shell", "front", "side"] });
    steps++;
    if (!e.ok) continue;
    trail.push(`W=${to}`);
    const f = await mcp("fix", { source: e.source });
    steps++;
    const d = core.describe(f.source).doors.find((x) => x.id === "d");
    s = f.source;
    if (f.applied.length) trail.push("fix");
    if (d.between.includes("exterior")) {
      bad++;
      const v = await mcp("validate", { source: s, strict: true });
      if (v.ok) green++;
      console.log(JSON.stringify({ seed, trail: trail.join(" > "), y, door: s.split("\n").find((l) => l.includes("id=d ")).trim(), between: d.between, strict_ok: v.ok, next: v.next?.code ?? null }));
      break;
    }
  }
}
console.error(JSON.stringify({ plans, steps, bad, green }));
process.exit(0);
