// Run by action-compile-selftest.yml. Supply the CLI's describe --json shapes so
// the negative cases need neither a compiler process per input nor any SVG writes.
import assert from "node:assert/strict";
import { planOutputs } from "./paths.mjs";

const describe = (file) => (file === "floor.arch" ? { levels: [{ level: 1 }, { level: 2 }] } : {});
const options = { describe, workspace: process.cwd(), outDir: "drawings", version: "local" };
for (const [single, svg] of [
  ["floor.L1.arch", "drawings/floor.L1.svg"],
  ["FLOOR.l1.arch", "drawings/floor.L1.svg"],
  ["floor.L2.arch", "drawings/floor.L2.svg"],
]) {
  const result = planOutputs(["other.arch", single, "floor.arch"], options);
  assert.equal(result.jobs, undefined);
  assert.ok(result.error.includes("floor.arch") && result.error.includes(single));
  assert.ok(result.error.includes(svg));
}
assert.ok(planOutputs(["floor.arch", "./floor.L1.arch"], options).error);
assert.ok(planOutputs(["a.arch", "./a.arch"], options).error);
assert.deepEqual(planOutputs(["floor.arch", "floor.L3.arch", "sub/floor.L1.arch"], options).jobs, [
  { file: "floor.arch", out: "drawings/floor.svg" },
  { file: "floor.L3.arch", out: "drawings/floor.L3.svg" },
  { file: "sub/floor.L1.arch", out: "drawings/sub/floor.L1.svg" },
]);

const basement = {
  ...options,
  describe: (file) => (file === "wing{level}.arch" ? { levels: [{ level: -1 }] } : {}),
  outDir: "",
};
assert.ok(planOutputs(["wing{level}.arch", "wing-1.arch"], basement).error);
const oldPin = { ...basement, version: "1.52.0" };
assert.ok(planOutputs(["wing{level}.arch", "wing{level}.L-1.arch"], oldPin).error);
