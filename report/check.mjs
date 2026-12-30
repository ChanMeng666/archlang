import { spawnSync } from "node:child_process";
import assert from "node:assert/strict";
export const seen = new Set();
export const affected = new Map();
export function mark(key, ...sources) {
  if (!affected.has(key)) affected.set(key, new Set());
  for (const s of sources) {
    assert(seen.has(s));
    affected.get(key).add(s);
  }
}
export function totals() {
  console.log(
    "Distinct sources",
    seen.size,
    "affected",
    new Set([...affected.values()].flatMap((x) => [...x])).size,
    Object.fromEntries([...affected].map(([id, set]) => [id, set.size])),
  );
}
export function cli(source, command, ...args) {
  seen.add(source);
  return call(source, 0, command, ...args);
}
export function call(source, expected, command, ...args) {
  const argv = ["dist/cli.js", command, "-", ...args, "--json"];
  const { stdout, stderr, status } = spawnSync(process.execPath, argv, { input: source, encoding: "utf8" });
  console.log(source, "\nnode", argv.join(" "), "exit", status);
  assert.equal(status, expected, stderr + stdout);
  return JSON.parse(stdout);
}
export function meter(source, profile = "generic", ids = ["R12"]) {
  const { score, uncapped, criteria, validity, subscores } = cli(source, "score", "--taste", profile);
  const rows = criteria.filter((c) => ids.includes(c.id));
  console.log(JSON.stringify({ score, uncapped, validity, subscores, rows }));
  return { score, uncapped, validity, subscores, ...Object.fromEntries(rows.map((c) => [c.id, c])) };
}
