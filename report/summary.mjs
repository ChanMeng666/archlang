// Count the reviewed ledger and stress-test simple restrictions on the 80 authored plans.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolvePlan } from "@chanmeng666/archlang";
import { plans, render } from "./plans.mjs";
import { measure } from "./checks.mjs";
const rows = readFileSync("report/review.tsv", "utf8")
  .trimEnd()
  .split("\n")
  .slice(1)
  .map((line) => {
    const [batch, key, verdict, category] = line.split("\t");
    const [path, rule, level, room] = key.split("|");
    return { batch, path, rule, level, room, verdict, category };
  });
function totals(name, list) {
  const fp = list.filter((x) => x.verdict === "FP");
  const breakdown = Object.entries(Object.groupBy(fp, (x) => x.category))
    .map(([k, v]) => [k, v.length])
    .sort((a, b) => b[1] - a[1]);
  console.log(name, { hits: list.length, true: list.length - fp.length, false: fp.length, breakdown });
}
for (const rule of ["791", "792"]) {
  const all = rows.filter((row) => row.rule === rule);
  totals(
    rule + " excluding fences",
    all.filter((row) => row.batch !== "docs"),
  );
  totals(rule + " including fences", all);
}
const byId = new Map(
  plans.map((p) => {
    const src = render(p);
    return [p.id, { ...resolvePlan(src), hits: measure(src).hits }];
  }),
);
const pool = rows
  .filter((row) => row.batch === "plans")
  .map((row) => {
    const { ir, levels, hits } = byId.get(row.path);
    const floor = row.level === "-" ? ir : levels.find((l) => l.level === Number(row.level)).ir;
    const hit = hits.find(
      (h) => String(h.rule) === row.rule && String(h.level ?? "-") === row.level && (h.room ?? "-") === row.room,
    );
    assert(hit);
    const categories = floor.elements
      .filter((e) => e.kind === "furniture" && hit.pieces.includes(e.id))
      .map((e) => e.category);
    const doors = floor.elements.filter((e) => e.kind === "door").length;
    return { ...row, categories, doors, untyped: hit.uses?.length === 0 };
  });
const wet = pool.filter((row) => row.rule === "791"),
  blank = pool.filter((row) => row.rule === "792");
totals(
  "791 no effective use",
  wet.filter((r) => r.untyped),
);
totals(
  "791 at least one pan",
  wet.filter((r) => r.categories.some((c) => c === "wc" || c === "toilet")),
);
totals(
  "792 at least two enclosed pieces",
  blank.filter((r) => r.categories.length >= 2),
);
totals(
  "792 at least one door on the storey",
  blank.filter((r) => r.doors > 0),
);
totals(
  "792 whole building has zero rooms",
  blank.filter((r) => {
    const { levels } = byId.get(r.path);
    return levels.every((l) => !l.ir.elements.some((e) => e.kind === "room"));
  }),
);
