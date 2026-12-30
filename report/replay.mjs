// Run each module in a fresh process so its temporary module hooks cannot leak.
import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
const seen = new Set();
let affected = 0,
  undecided = 0;
for (const name of ["ends", "area", "length", "adjacency", "inspect", "geometry", "text"]) {
  const path = "report/" + name + ".mjs";
  const child = spawnSync(process.execPath, ["--import", "tsx", path, "--ledger"], { encoding: "utf8" });
  assert.equal(child.status, 0, path + " " + (child.stderr || child.error || child.stdout));
  const [output, raw] = child.stdout.split("@ledger ");
  const rows = JSON.parse(raw);
  process.stdout.write(output);
  for (const source of rows.sources) {
    assert.ok(!seen.has(source), "Repeated plan across scripts " + source);
    seen.add(source);
  }
  affected += rows.affected;
  undecided += rows.undecided;
  console.log(name, { distinct: rows.sources.length, affected: rows.affected, undecided: rows.undecided });
}
console.log({ distinct: seen.size, affected, undecided, other: seen.size - affected - undecided });
