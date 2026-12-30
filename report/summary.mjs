import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
const modes = ["core", "cli", "edit", "export"];
const [core, cli, edit, render] = modes.map((name) => {
  const batch = readFileSync(process.env.OUT + "/" + name + ".jsonl", "utf8")
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.equal(batch.length, 4211, name);
  return batch;
});
const seen = new Set();
const groups = {},
  diffs = {},
  exits = {},
  paths = {},
  coverage = {},
  same = new Set();
function add(b, k, n = 1) {
  b[k] = (b[k] ?? 0) + n;
}
for (const [index, item] of core.entries()) {
  const { id, group, input, a, b } = item;
  assert(!seen.has(id), id);
  seen.add(id);
  same.add(input);
  const source = ["file", "doc", "wrapped", "plain", "fragment", "inline"].includes(group) ? group : "random";
  const all = [item, cli[index], edit[index], render[index]];
  const delta = all.some((r) => Object.keys(r.changes).length > 0);
  for (const key of new Set(["total", group, source])) {
    groups[key] ??= {};
    const g = groups[key];
    add(g, "n");
    add(g, "changed", +delta);
    add(g, "core", +!!Object.keys(item.changes).length);
    for (const s of ["a", "b"]) {
      const v = item[s];
      add(g, s + "OK", +!v.errors.length);
      add(g, s + "Brief", +(v.pass !== undefined));
      add(g, s + "Round", v.round.length);
      add(g, s + "BadRound", v.round.filter((x) => !x || x.length).length);
      add(g, s + "Export", render[index][s].pages);
    }
  }
  if (!a.errors.length && b.errors.length) console.log("lost compile", id, b.errors);
  if (a.pass && !b.pass) console.log("lost brief", id, b.violations);
  if (!a.lint.length && b.lint.length) console.log("new lint", id, b.lint);
  for (const [m, row] of all.entries()) {
    assert.equal(row.id, id);
    assert.equal(row.input, input);
    for (const [k, c] of Object.entries(row.a.exits)) {
      const next = row.b.exits[k];
      if (c !== next) {
        const label = k + " " + c + " -> " + next;
        exits[label] ??= [];
        exits[label].push(id);
      }
    }
    for (const [k, fields] of Object.entries(row.changes)) {
      const key = modes[m] + "." + k;
      add(diffs, key);
      for (const field of fields) add(paths, key + "." + field);
      for (const f of new Set(fields.map((t) => t.replace(/^json\./, "").split(/[.#[\]]/)[0])))
        add(coverage, key + "." + f);
    }
  }
}
console.log("distinct sources", same.size);
console.table(groups);
console.log(diffs, exits);
for (const cmd of ["fix", "repair"]) {
  const hits = edit.filter((r) => r.group === "wet" && r.changes[cmd]?.includes("json.output_hash")).map((r) => r.id);
  console.log(cmd, hits.length, hits.join(" "));
}
for (const [field, n] of Object.entries(process.argv.includes("--paths") ? paths : coverage).sort())
  console.log(field, n);
