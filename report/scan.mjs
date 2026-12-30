import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import assert from "node:assert/strict";
import { plans, render } from "./plans.mjs";
import { surveyMarker } from "../tools/extend-without-fork/survey_marker.mjs";
import { measure } from "./checks.mjs";

// The CLI study and the Vite build must consume this checkout's public package entry.
assert.equal(import.meta.resolve("@chanmeng666/archlang"), new URL("../dist/index.js", import.meta.url).href);
const read = (path) => readFileSync(path, "utf8");
const tracked = (pattern) =>
  execFileSync("git", ["ls-files", "-z", "--", pattern], { encoding: "utf8" })
    .split("\0")
    .filter((p) => p && p !== "REPORT.md" && !p.startsWith("report/"));

function* inputs(batch) {
  if (batch === "plans") {
    assert.equal(plans.length, 80);
    assert.equal(new Set(plans.map((p) => p.id)).size, 80);
    assert.equal(new Set(plans.map((p) => render(p).split("\n").slice(1).join("\n"))).size, 80);
    for (const p of plans) yield [p.id, render(p)];
  } else if (batch === "repo" || batch === "docs") {
    const files = new Map(tracked("*.arch").map((p) => [p, read(p)]));
    const world = (p) => ({ world: { read: (name) => files.get(join(dirname(p), name)) ?? null } });
    if (batch === "repo") {
      for (const [p, src] of files) {
        const options = world(p);
        if (p === "tools/extend-without-fork/example/markers.arch") options.plugins = [surveyMarker];
        yield [p, src, options];
      }
    } else {
      for (const p of tracked("*.md")) {
        const lines = read(p).split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          if (!/^\s*```arch(?:\s|$)/.test(lines[i])) continue;
          const line = i + 1;
          while (++i < lines.length && !/^\s*```\s*$/.test(lines[i])) {}
          yield [p + "#L" + line, lines.slice(line, i).join("\n"), world(p)];
        }
      }
    }
  } else if (batch === "data") {
    for (const split of ["authoring", "repair"]) {
      const rows = read("dataset/out/" + split + ".jsonl")
        .trimEnd()
        .split("\n");
      for (const [i, line] of rows.entries()) {
        const row = JSON.parse(line);
        for (const key of split === "repair" ? ["broken_source", "fixed_source"] : ["source"])
          yield [split + "/" + key + "/" + (i + 1), row[key]];
      }
    }
  } else throw Error("Use repo, docs, data or plans");
}

const [batch, mode] = process.argv.slice(2);
const stats = {};
const reviews = new Map();
if (mode === "verify") {
  for (const row of read("report/review.tsv").trimEnd().split("\n").slice(1)) {
    const [group, key, verdict, reasonType, why] = row.split("\t");
    if (group !== batch) continue;
    if (reviews.has(key) || !["TP", "FP"].includes(verdict) || !why || !reasonType) throw Error(row);
    reviews.set(key, { verdict, reasonType });
  }
}
for (const [path, source, options] of inputs(batch)) {
  const { hits, errors, inferred, storeys } = measure(source, options);
  if (batch === "plans" && !storeys) {
    console.error(path, errors);
    process.exitCode = 1;
  }
  const group = batch === "repo" ? path.split("/")[0] : batch === "data" ? path.split("/")[1] : batch;
  stats[group] ??= { inputs: 0, resolved: 0, storeys: 0, inferred: 0, 791: 0, 792: 0 };
  const s = stats[group];
  s.inputs++;
  s.storeys += storeys;
  s.inferred += inferred.length;
  if (storeys) s.resolved++;
  if (mode === "all") console.log(JSON.stringify({ path, errors, storeys, inferred, hits }));
  for (const hit of hits) {
    const { rule, level, room, pieces } = hit;
    const key = [path, rule, level ?? "-", room ?? "-"].join("|");
    s[rule]++;
    if (mode === "verify") {
      const review = reviews.get(key);
      if (!review) throw Error("Unreviewed " + key);
      reviews.delete(key);
      const field = rule + " " + review.verdict + " " + review.reasonType;
      s[field] = (s[field] ?? 0) + 1;
    } else if (mode !== "all") console.log(key, pieces.join(","), hit.uses?.join(",") || "-");
  }
}
if (reviews.size) throw Error("Stale reviews " + [...reviews.keys()]);
console.error(JSON.stringify(stats));
