import assert from "node:assert/strict";
import { compile, finish, resolvePlan, lint, LINT_CODE_LAYERS, doorLeaves } from "../dist/index.js";
import { seed, rooms, plan } from "./rooms.mjs";
import { geometry, leaf } from "./geometry.mjs";

const selected = process.argv[2];
const stats = {},
  counts = {},
  samples = {},
  byKind = {};
const required = {
  bedroom: ["bed"],
  office: ["desk"],
  living: ["sofa"],
  dining: ["dining_table"],
  wc: ["wc", "basin"],
  bath: ["wc", "basin", "bathtub|shower"],
  kitchen: ["kitchen_sink", "stove", "counter|worktop"],
};
const named = ["W_HOB_NO_LANDING", "W_BED_HEAD_AT_WINDOW"];
function codes(s) {
  const c = compile(s);
  assert.equal(c.errors.length, 0, JSON.stringify([s, c.errors]));
  return [[...c.diagnostics, ...lint(s)], lint(s, { profile: "accessibility-advisory" })].map((list) => {
    const n = {};
    for (const { code } of list) if (LINT_CODE_LAYERS[code] !== "drafting") n[code] = (n[code] ?? 0) + 1;
    return n;
  });
}
function bump(o, k) {
  o[k] = (o[k] ?? 0) + 1;
}
function examine(p, v, original) {
  const s = plan(p, v);
  const before = codes(s);
  const issues = new Set();
  const stage = finish(s, { only: "furnish" });
  const full = finish(s);
  // Concrete counterexamples to specific assertions, checked on the original
  // orientation only. Kitchen is first. Its sink alone tests the stated
  // geometric reason, never the feasibility of the entire kitchen.
  if (v === "I") {
    const text = stage.unresolved.map((n) => n.reason).join(" ");
    const completeSets = {
      low0: "furniture bed in r anchor bottom flush size 1500x2000 rotate 180",
      low28:
        "furniture wc in r anchor bottom flush size 400x700 rotate 180\nfurniture basin in r anchor bottom-right flush size 600x450 rotate 180",
    };
    const sinkOnly = text.includes("no position for the required `kitchen_sink`");
    const witness = sinkOnly
      ? "furniture kitchen_sink against r." + (p.id === "low10" ? "bottom" : "top") + " offset 1000 in r"
      : text.includes("no position that avoids it")
        ? completeSets[p.id]
        : undefined;
    if (witness) {
      const t = s.replace("}", witness + "\n}");
      const after = codes(t);
      const allowed = sinkOnly ? "W_ROOM_MISSING_DEFINING" : "W_BED_HEAD_AT_WINDOW";
      if (
        geometry(resolvePlan(t).ir).length === 0 &&
        after.every((row, i) => Object.entries(row).every(([c, n]) => c === allowed || n <= (before[i][c] ?? 0)))
      ) {
        issues.add(sinkOnly ? "sinkFitsAlone" : "setFits");
        console.log(p.id, JSON.stringify({ witness, before, after }));
      }
    }
  }
  const inputs = [stage, full];
  const seen = new Set();
  const details = [];
  for (const r of inputs) {
    const opts = r === stage ? { only: "furnish" } : {};
    const again = finish(r.source, opts);
    if (again.changed || again.source !== r.source) issues.add("fixpoint");
    const fw = r.changes.filter((c) => c.stage === "furnish").map((c) => c.text);
    if (
      r === stage &&
      fw.join("\n") !==
        full.changes
          .filter((c) => c.stage === "furnish")
          .map((c) => c.text)
          .join("\n")
    )
      issues.add("differentStages");
    // All generated inputs are multiline and have no paper/scale to replace.
    const additions = new Set(r.changes.map((c) => c.text));
    const saved = r.source
      .split(/(?<=\n)/)
      .filter((line) => !additions.has(line.trim()))
      .join("");
    if (!Buffer.from(saved).equals(Buffer.from(s))) issues.add("bytes");
    const ir = resolvePlan(r.source).ir;
    const furniture = ir.elements.filter((e) => e.kind === "furniture");
    const ds = ir.elements
      .filter((e) => e.kind === "door")
      .map((d) => {
        const { x, y } = leaf(d);
        assert.deepEqual(doorLeaves(d)[0].hinge, { x, y });
        return [x, y];
      });
    if (original)
      assert.deepEqual(
        ds,
        original.map(([x, y]) => (v === "R" ? [p.h - y, x] : [p.w - x, y])),
      );
    const notes = r.unresolved.filter((u) => u.stage === "furnish");
    const text = notes.map((n) => n.reason).join(" ");
    if (r === stage) for (const c of named) if (notes.some((n) => n.codes?.includes(c))) bump(stats, c);
    const pieces = furniture.map((f) => f.category);
    if (!pieces.length && !notes.some((n) => n.room === "r")) issues.add("emptySilent");
    if (notes.some((n) => n.scope === "outside-table") !== !p.use.split(" ").some((u) => required[u]))
      issues.add("scope");
    for (const u of p.use.split(" ")) {
      const missing = (required[u] ?? []).filter((list) => !list.split("|").some((x) => pieces.includes(x)));
      if (missing.length && ![u, ...missing.flatMap((x) => x.split("|"))].some((x) => text.includes(x)))
        issues.add("missingNote");
    }
    if (!seen.has(r.source)) {
      for (const f of geometry(ir)) issues.add(f);
      const after = r.source === s ? before : codes(r.source);
      for (const [i, row] of after.entries())
        for (const [code, n] of Object.entries(row)) {
          if (n <= (before[i][code] ?? 0) || code === "W_ROOM_MISSING_DEFINING") continue;
          if (!named.includes(code) || !notes.some((x) => x.room === "r" && x.codes?.includes(code)))
            issues.add("new_" + code);
        }
      for (const c of named)
        if (notes.some((x) => x.codes?.includes(c)) && !after.some((a) => a[c])) issues.add("stale_" + c);
      for (const c of before.flatMap((row) => Object.keys(row)))
        if (text.includes(c) && text.includes("does not have now")) issues.add("preexisting_" + c);
      seen.add(r.source);
    }
    details.push({ ds, fw, notes: notes.map((n) => n.reason), again: again.changed });
  }
  if (selected || (process.env.VERBOSE && issues.size))
    console.log(p.id, v, JSON.stringify(s), JSON.stringify(details[0]), [...issues]);
  bump(stats, "runs");
  if (details[0].fw.length) bump(stats, "placed");
  if (issues.size) bump(stats, "flaggedRuns");
  return { count: details[0].fw.length, ds: details[0].ds, issues };
}
for (const p of rooms()) {
  if (selected && selected !== p.id) continue;
  bump(stats, "base");
  const a = examine(p, "I"),
    r = examine(p, "R", a.ds),
    m = examine(p, "M", a.ds);
  const flags = new Set([...a.issues, ...r.issues, ...m.issues]);
  if (flags.size) bump(stats, "baseWithFlag");
  if (a.count !== r.count) flags.add("turn");
  if (a.count !== m.count) flags.add("mirror");
  if (a.count !== r.count || a.count !== m.count) flags.add("either");
  if (flags.size) bump(stats, "baseIncludingCounts");
  for (const k of flags) {
    bump(counts, k);
    byKind[p.kind] ??= {};
    bump(byKind[p.kind], k);
    samples[k] ??= [];
    samples[k].push(p.id);
  }
}
assert(stats.base);
console.log(JSON.stringify({ seed, stats, counts, samples, byKind }, null, 2));
