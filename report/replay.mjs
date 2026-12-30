// Apply the English hints to in-memory copies, including counterfactuals for FPs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { compile, lint } from "@chanmeng666/archlang";
import { measure } from "./checks.mjs";
import { plans, render } from "./plans.mjs";
const read = (path) => readFileSync(path, "utf8");
const decisions = new Map(
  read("report/review.tsv")
    .trimEnd()
    .split("\n")
    .slice(1)
    .map((row) => {
      const [, key, verdict] = row.split("\t");
      return [key, verdict];
    }),
);
function inspect(source) {
  const result = measure(source);
  assert.deepEqual(result.errors, []);
  assert(result.storeys > 0);
  return result.hits;
}
function edits(plan) {
  const before = render(plan);
  const hits = inspect(before).map((hit) => {
    const key = [plan.id, hit.rule, hit.level ?? "-", hit.room ?? "-"].join("|");
    const verdict = decisions.get(key);
    assert(verdict, key);
    return { ...hit, dedicated: verdict === "TP" };
  });
  return { before, after: render(plan, hits), hits };
}

function codes(source) {
  const result = compile(source);
  assert.deepEqual(
    result.diagnostics.filter((d) => d.severity === "error"),
    [],
  );
  return lint(source).map((d) => d.code);
}

const stats = {};
function compare(group, id, before, after) {
  const hits = inspect(before);
  const old = codes(before);
  if (!hits.length) return;
  const now = codes(after);
  const remaining = inspect(after);
  assert.deepEqual(remaining, [], id);
  stats[group] ??= { sources: 0, 791: 0, 792: 0, stillHasLint: 0, withNewCodes: 0 };
  const s = stats[group];
  s.sources++;
  for (const h of hits) s[h.rule]++;
  if (now.length) s.stillHasLint++;
  const added = [...new Set(now.filter((c) => !old.includes(c)))];
  if (added.length) s.withNewCodes++;
  console.log(
    id,
    hits.map((h) => [h.rule, h.level, h.room]),
    "new lint codes",
    added.join(",") || "-",
  );
}

const [id, action] = process.argv.slice(2);
if (id) {
  const p = plans.find((p) => p.id === id);
  assert(p, id);
  const sample = edits(p);
  if (action === "messages") console.log(sample.hits.map((h) => h.message).join("\n"));
  else process.stdout.write(action === "after" ? sample.after : sample.before);
} else {
  for (const p of plans) {
    const { before, after } = edits(p);
    compare("plans", p.id, before, after);
  }
  for (const suffix of ["", ".clean"]) {
    const p = "test/defect-corpus/clearances/wc-opposite-washer" + suffix + ".arch";
    const src = read(p);
    compare("repo", p, src, src.replace('label "Utility"', 'label "Utility" uses utility wc'));
  }
  const pod = read("test/review-sheet/p3-place.arch");
  const corrected = pod.replace("uses storage", "uses wc");
  assert.deepEqual(
    inspect(corrected).map((h) => h.room),
    ["hall"],
  );
  compare("repo", "p3-place", pod, corrected.replace("uses hall", "uses hall wc"));
  const snippet = read("docs/plans/product-roadmap/cards.md")
    .split("\n")
    .slice(8855)
    .join("\n")
    .split("\x60\x60\x60")[0];
  compare("docs", "RM9.794", snippet, snippet.replace("room id=r1 at (2000,0) size 2000x2000", "$& uses wc"));

  const cafe = read("test/plans/plan-soundness/audits/first-contact-plans/2026-10-24-rerun/4-cafe.arch");
  const kitchen = cafe.replace('label "Counter"', "$& uses kitchen");
  for (const src of [cafe, kitchen]) assert.deepEqual(inspect(src), []);
  const current = codes(cafe),
    restored = codes(kitchen);
  assert(!current.includes("W_ROOM_MISSING_DEFINING"));
  assert.deepEqual(
    restored.filter((c) => !current.includes(c)),
    ["W_ROOM_MISSING_DEFINING"],
  );
  console.log("PS2.30", current, restored);
  // Behaviour under deleting or replacing a use. Same geometry throughout.
  const shower = render(plans.find((p) => p.id === "G03"));
  for (const [use, n] of [
    [" uses bath", 0],
    ["", 1],
    [" uses living", 1],
  ]) {
    const src = shower.replace(" uses storage", use);
    assert.equal(inspect(src).length, n);
  }
  // Trivial ways to silence a finding, without resolving the design problem.
  const partial = edits(plans.find((p) => p.id === "P08")).after.replace(/^room id=r2 .*$/m, "");
  assert.deepEqual(inspect(partial), []);
  console.log("Partial P08 still has", codes(partial));
  const moved = render(plans.find((p) => p.id === "S08"));
  // Relocate an out-of-place toilet from a bedroom into a declared wet cell.
  const wet = moved.replace('WC" uses bedroom', 'WC" uses wc');
  const misplaced = wet.replace("toilet at (5000,100)", "toilet at (3200,100)");
  assert.equal(inspect(misplaced).length, 1);
  assert.deepEqual(inspect(wet), []);
  console.log(JSON.stringify(stats));
}
