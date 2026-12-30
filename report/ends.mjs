import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { compile, lint, resolvePlan } from "../dist/index.js";
import { sample, random, counts } from "./probe.mjs";
import { hostInfoForWalls, WallGrid } from "../src/geometry.ts";
import { hostSegmentForWalls, isOnSomeWall } from "../src/geometry/host-wall.ts";
import { onRun } from "../src/lint/rules/openings.ts";
import { alongHost, halfOn } from "../src/host-spot.ts";
const rng = random(4503);
const results = [],
  seen = new Set();
for (let i = 0; i <= 60; i++) {
  const l = i ? 3000 + 10 * i + rng(10) : 3000,
    t = i ? 2 * (50 + rng(151)) : 300,
    width = i ? 700 + rng(601) : 600;
  const vertical = i ? rng(2) : 0,
    reverse = i ? rng(2) : 0;
  const pt = (v) => (vertical ? `(0,${v})` : `(${v},0)`);
  const end = reverse ? 0 : l,
    sign = reverse ? -1 : 1;
  for (const kind of ["window", "door", "opening"]) {
    for (const off of [-width / 2 - 5, 0, i ? 1 + rng(1.5 * t) : 400, 1.5 * t + 1]) {
      const source = `plan "P" {grid 0 wall exterior thickness ${t} {(0,0) ${pt(l)}} ${kind} at ${pt(end + sign * off)} width ${width}}`;
      assert.ok(!seen.has(source));
      seen.add(source);
      sample(source);
      const ir = resolvePlan(source).ir;
      const o = ir.elements.find((e) => e.kind === kind);
      const host = hostInfoForWalls(ir.walls, o.at);
      assert.deepEqual(host, new WallGrid(ir.walls).hostInfo(o.at));
      assert.deepEqual(host.host, hostSegmentForWalls(ir.walls, o.at));
      assert.equal(host.onWall, isOnSomeWall(ir.walls, o.at));
      const run = onRun(o, 0),
        c = alongHost(o.host, o.at),
        h = halfOn(o.host, width);
      assert.deepEqual([run.lo, run.hi], [c - h, c + h]);
      const over = Math.max(-run.lo, run.hi - l);
      assert.equal(over, off + width / 2);
      const compiled = compile(source).diagnostics.map((d) => d.code),
        linted = lint(source).map((d) => d.code);
      const reported = [...compiled, ...linted].some((c) => c === "W_OPENING_PAST_WALL_END" || c.endsWith("_OFF_WALL"));
      results.push(reported !== over > 0);
      if (!i && kind === "window") {
        const p = spawnSync(process.execPath, ["dist/cli.js", "lint", "-", "--strict", "--json"], {
          input: source,
          encoding: "utf8",
        });
        const out = JSON.parse(p.stdout);
        console.log(source, {
          span: [run.lo, run.hi],
          onWall: host.onWall,
          compiled,
          linted,
          summary: out.summary,
          exit: p.status,
        });
      }
    }
  }
}
counts("O1", results);
console.log("by position", ...[0, 1, 2, 3].map((k) => results.filter((x, i) => x && i % 4 === k).length));
