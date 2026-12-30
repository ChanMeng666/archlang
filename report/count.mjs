import assert from "node:assert/strict";
import { validateIntent } from "../dist/index.js";
import { readFileSync } from "node:fs";
import { cli, mark, totals } from "./check.mjs";
const single = `plan "P" {
  room id=a at (0,0) size 2000x3000 label "Landing" uses hall
  walls from rooms exterior 200 partition 100
  door on a.bottom at center width 900
}`;
const extra = `plan "P" {
  room id=a at (0,0) size 2000x3000 label "Landing" uses hall
  room id=b at (2000,0) size 3000x3000 uses bedroom
}`;
for (const [s, file] of [
  [single, "none"],
  [extra, "one"],
  [extra, "hall"],
]) {
  const path = "report/" + file + ".json";
  const brief = JSON.parse(readFileSync(path, "utf8"));
  const r = cli(s, "score", "--brief", path);
  const details = validateIntent(s, brief).assertions.map((a) => a.detail);
  console.log("B2", brief, details, JSON.stringify(r));
  const accepted = file !== "hall";
  assert.deepEqual(
    [r.ok, r.satisfied, r.total, r.score, r.scope.holds],
    [accepted, accepted ? 2 : 1, 2, accepted ? 1 : 0.5, accepted],
  );
}
const strict = cli(single, "validate", "--strict", "--intent", "report/none.json");
console.log("B2 strict", strict.ok, strict.summary);
assert.equal(strict.ok, true);
mark("B2", single, extra);
totals();
