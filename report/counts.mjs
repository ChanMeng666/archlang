// archlang3d build --json: each storey's counts, elevation and height, and the bounds, against describe().
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
let n = 0, bad = 0;
const dir = mkdtempSync(join(tmpdir(), "h54-"));
for (const f of process.argv.slice(2)) {
  const sh = (c, a) => JSON.parse(execFileSync("node", [c, ...a], { maxBuffer: 1e9, stdio: ["ignore", "pipe", "ignore"] }));
  let b, d;
  try { d = sh("dist/cli.js", ["describe", f, "--json"]); b = sh("packages/archlang-3d/dist/cli.js", ["build", f, "--json", "-o", join(dir, "x.glb")]); } catch (e) { console.log(f, String(e.message).slice(0, 80)); continue; }
  const L = d.levels ?? [d];
  n++;
  L.forEach((l, i) => {
    const g = b.scene.levels[i], c = g.counts, by = (k) => (l.verticals ?? []).filter((v) => v.kind === k).length;
    const want = { floor: l.rooms.length, door: l.doors.length, window: l.windows.length, furniture: l.furniture?.length ?? 0, column: l.columns?.length ?? 0, outdoor: l.outdoor?.length ?? 0, fence: l.fences?.length ?? 0, stair: (l.verticals ?? []).filter((v) => v.kind === "stair" && v.dir === "up").length };
    for (const k in want) if ((c[k] ?? 0) !== want[k]) { bad++; console.log(f, `L${g.level}`, k, "describe", want[k], "build", c[k]); }
    if (by("elevator") + by("escalator")) console.log(f, `L${g.level}`, "lifts and escalators, not built:", by("elevator") + by("escalator"));
    if (l.heights?.storey_height !== undefined && l.heights.storey_height !== g.storey_height_mm) { bad++; console.log(f, "height", l.heights.storey_height, g.storey_height_mm); }
  });
}
console.log(JSON.stringify({ plans: n, differing: bad }));
