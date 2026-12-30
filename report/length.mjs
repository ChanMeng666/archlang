import { registerHooks } from "node:module";
import assert from "node:assert/strict";
import { describe, describeLevel, diffPlans, parse } from "../dist/index.js";
import { sample, random, counts } from "./probe.mjs";
const entry = new URL("../packages/archlang-3d/src/index.ts", import.meta.url).href;
registerHooks({
  resolve(s, c, next) {
    return next(s === "@chanmeng666/archlang-3d" ? entry : s, c);
  },
});
const { adaptPlan, buildMesh } = await import(entry);
const { catalogue } = await import("../playground/src/inspect-data.ts");
const rng = random(4505),
  seen = new Set(),
  bad = [];
for (const arc of [false, true])
  for (let i = 0; i <= 30; i++) {
    const r = i ? 1600 + i * 30 + rng(30) : 1500;
    const line = `(0,0) ${arc ? "arc " : ""}(${2 * r},0)${arc ? " radius " + r + " cw" : ""}`;
    const pair = [" close", ""].map((c) => 'plan "P" {wall id=w exterior thickness 100 {' + line + c + "}}");
    const diff = diffPlans(...pair);
    assert.ok(diff.ok);
    for (const [j, source] of pair.entries()) {
      assert.ok(!seen.has(source));
      seen.add(source);
      sample(source);
      const summary = describe(source, { facts: ["quantities"] });
      const a = adaptPlan(source);
      assert.ok(a.ok && summary.ok);
      const cat = catalogue(buildMesh(a.scene), a.scene, a.storeys, parse(source).plan, (n) =>
        describeLevel(summary, n),
      );
      const centre = cat.elements.find((e) => e.kind === "wall").rows.find((x) => x.name === "Centreline").value;
      const q = summary.quantities.walls[0].length_centreline_mm;
      const d = diff.walls[0][j ? "lengthAfterMm" : "lengthBeforeMm"];
      const trueLength = (arc ? Math.PI : 2) * r;
      assert.equal(q, Math.round(trueLength));
      const wrong = d !== q || Math.abs(parseFloat(centre) - trueLength) > 0.005;
      if (!i)
        console.log(source, { q, centre, d, summary: diff.summary, sceneEnd: a.scene.levels[0].walls[0].line?.at(-1) });
      bad.push(wrong);
    }
  }
counts("W1", bad);
console.log("closed, open", ...[0, 1].map((k) => bad.filter((x, i) => x && i % 2 === k).length));
