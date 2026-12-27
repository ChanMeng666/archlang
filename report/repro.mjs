// Run one case by name or omit the argument to run them all. Only stdin
// and stdout carry plans and GLBs. No generated files are required.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
import { describe } from "@chanmeng666/archlang";
import { adaptPlan, buildMesh, validateScene3D, overlapArea } from "@chanmeng666/archlang-3d";
import { checkGlb, checkShells, writeGlb } from "@chanmeng666/archlang-3d/node";
import { bounds, decode, get, inspect, metric, volume } from "./geometry.mjs";

const cases = {
  touch: `plan "L" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
  void id=v at (500,-100) size 1000x1000
}`,
  cross: `plan "L" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
  void id=v at (500,-500) size 1000x5000
}`,
  outside: `plan "L" {
  wall exterior thickness 200 { (0,0) (4000,0) (4000,2000) (2000,2000) (2000,4000) (0,4000) close }
  void id=v at (500,-1100) size 1000x1000
}`,
  flip: `plan "P" {
  wall exterior thickness 100 { (0,0) (4000,0) }
  room polygon (5999,8002) (0,12000) (0,8000) (3000,8001)
}`,
  collapse: `plan "F" {
  wall id=w exterior thickness 100 { (33000000,0) (33004000,0) }
  window on w at 501 width 1000
}`,
  frame: `plan "W" {
  wall id=w exterior thickness 100 { (0,0) (3000,0) }
  window on w at 1500 width 600 sill 900 head 920
}`,
  lights: `plan "R" {
  wall exterior thickness 200 { (1000,3000) (3000,3000) }
  roof polygon (0,0) (4000,0) (4000,4000) (0,4000) rise up pitch 60 eaves 2800
  roof_window id=a at (1000,1000) width 1000 length 1600
  roof_window id=b at (1990,1790) width 1000 length 1600
}`,
  level: `plan "层" {
  level 1000000000000000000000 {
    wall exterior thickness 150 { (0,0) (4000,0) }
  }
}`,
  threshold: `plan "T" {
  wall exterior thickness 100 { (0,0) (4000,0) }
  room id=a at (0,0) size 2000x2550
  room id=b at (1990,2540) size 3000x2000
}`,
  stack: `plan "Rooms" {
  wall exterior thickness 100 { (0,0) (4000,0) }
  room id=a at (0,0) size 2000x2000
  room id=b at (1000,0) size 2000x2000
  room id=c at (1500,0) size 2000x2000
}`,
};

function cli(source, strict = false) {
  const flags = strict ? ["--strict"] : [];
  const c = spawnSync(process.execPath, ["packages/archlang-3d/dist/cli.js", "build", "-", "-o", "-", ...flags], {
    input: source,
    timeout: 20000,
  });
  if (c.error) throw c.error;
  return { exit: c.status, stderr: c.stderr.toString().split("\n")[0], nodes: c.status === 0 ? decode(c.stdout) : [] };
}

const round = (x) => Number(x.toFixed(6));
const yCross = ([a, b, c]) => (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]);
const rows = (mesh, rule) => mesh.assumptions.filter((t) => t.rule === rule);
const output = (key, data) => console.log(key, JSON.stringify(data));

function measure(id, nodes) {
  const slab = get(nodes, "L1/slab:slab");
  switch (id) {
    case "touch":
    case "cross":
    case "outside":
      return { slab: slab.length > 0, areaMm2: Math.round(volume(slab) / 200) };
    case "flip": {
      const results = {};
      for (const key of ["L1/floor:room_1", "L1/slab:slab"]) {
        const shells = get(nodes, key);
        let opposed = 0,
          top;
        for (const sh of shells) {
          opposed += inspect(sh).opposed;
          // Only the skinny end triangle has all three of these X,Z pairs.
          for (let i = 0; i < sh.indices.length; i += 3) {
            const offsets = sh.indices.slice(i, i + 3).map((v) => 3 * v);
            const tri = offsets.map((o) => sh.positions.slice(o, o + 3));
            const lowerBound = key.startsWith("L1/floor") ? 1 : -1;
            if (!tri.every((p) => p[1] > lowerBound && p[1] === tri[0][1] && p[2] >= 7999 && p[2] <= 8003)) continue;
            top = { crossYmm2: round(yCross(tri)) };
            if (sh.normals) top.normalY = offsets.map((o) => sh.normals[o + 1]);
          }
        }
        results[key] = shells[0]?.normals ? { opposed, top } : { top };
      }
      return results;
    }
    case "collapse": {
      const wall = get(nodes, "L1/wall:w");
      const xs = new Set(wall.flatMap((s) => s.positions.filter((_, i) => i % 3 === 0)));
      return { xsMm: [...xs].sort((a, b) => a - b), zeroArea: wall.reduce((z, s) => z + inspect(s).zero, 0) };
    }
    case "frame": {
      const range = (part) => bounds(get(nodes, "L1/window:window_1:" + part))[1].map(round);
      return { frameYmm: range("frame"), glassYmm: range("glass") };
    }
    case "lights": {
      const roof = nodes.filter((n) => n.key.startsWith("L1/roof:roof_1:")).flatMap((n) => n.shells);
      const glass = nodes.filter((n) => n.key.endsWith(":glass")).map((n) => n.key);
      return { glass, roofAreaMm2: Math.round(volume(roof) / 150) };
    }
    case "stack":
    case "threshold":
      return Object.fromEntries(
        nodes.filter((n) => n.key.startsWith("L1/floor:")).map((n) => [n.key, bounds(n.shells)[1].map(round)]),
      );
    case "level":
      return nodes.map((n) => n.key);
  }
}

async function run(id, source) {
  console.log("\n" + id + "\n" + source);
  const d = describe(source);
  assert(d.ok);
  const r = adaptPlan(source);
  assert(r.ok);
  assert.deepEqual(validateScene3D(r.scene), []);
  const mesh = buildMesh(r.scene);
  const checks = [checkShells(mesh), ...(await checkGlb(await writeGlb(mesh), mesh))];
  output("verification", Object.fromEntries(checks.map((c) => [c.id, c.ok || c.failures])));
  if (d.levels)
    output(
      "describe.levels",
      d.levels.map((l) => l.level),
    );
  if (d.windows.length) output("describe.windows", d.windows);
  if (d.voids) {
    output("describe.voids", d.voids);
    output(
      "slab ledger",
      mesh.assumptions.filter((t) => t.field === "cut" || t.field === "shells_dropped"),
    );
  }
  if (d.roof_windows) {
    output("describe.roof_windows", d.roof_windows);
    output("omissions", rows(mesh, "roof-window-omitted"));
  }
  if (id === "threshold" || id === "stack")
    output(
      "warnings",
      r.warnings.map((w) => w.message),
    );
  if (id === "threshold") {
    output("overlapAreaUm2", overlapArea(...r.scene.levels[0].floors.map((f) => f.polygon)));
    const { exit, stderr } = cli(source, true);
    output("--strict", { exit, stderr });
  }
  output("mesh", measure(id, metric(mesh)));
  const { exit, stderr, nodes } = cli(source);
  output("build", { exit, ...(stderr ? { stderr } : {}), ...(!exit ? { glb: measure(id, nodes) } : {}) });
}

const id = process.argv[2];
if (id) assert(Object.hasOwn(cases, id), "Unknown case");
for (const [name, s] of Object.entries(cases)) if (!id || id === name) await run(name, s);
