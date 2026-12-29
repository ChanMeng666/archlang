import assert from "node:assert/strict";
import { validateIntent, feedbackForResult, describe, repair, taste, lint } from "../dist/index.js";
import { random, counter, cli, read, plan } from "./common.mjs";
const rand = random(2306),
  counts = counter();
const insert = (s, stmt) => s.replace(/ {2}}\n}\s*$/, "    " + stmt + "\n  }\n}\n");
const middle = "door between b and c at center width 800",
  entry = "door on c.top at center width 800";
for (let i = 0; i < 64; i++) {
  const w = 3000 + i;
  const s = read("entry.arch")
    .replaceAll("3000", String(w))
    .replaceAll("4000", String(4200 + rand(1000)));
  const joined = insert(s, middle),
    open = insert(joined, entry);
  const judge = (src) => validateIntent(src, { reachable: true });
  const r = judge(s),
    joinedResult = judge(joined),
    openResult = judge(open);
  // With a single upper-floor edge both rooms are still cut off until there is an arrival.
  assert(r.ok && joinedResult.ok && openResult.ok);
  assert.equal(r.satisfied, 0);
  assert.equal(joinedResult.satisfied, 0);
  assert.equal(openResult.satisfied, 1);
  counts.add(s, feedbackForResult(r)[0]?.startsWith("Add interior doors") && "M");
}
for (let i = 0; i < 64; i++) {
  const w = 32 + i,
    h = 31 + rand(20),
    overlap = 5 + rand(10);
  const pair = (x) =>
    plan(
      "room at (0,0) size " +
        w * 100 +
        "x" +
        h * 100 +
        ' label "Bedroom"\n' +
        "room at (" +
        x * 100 +
        ",0) size " +
        w * 100 +
        "x" +
        h * 100 +
        ' label "Kitchen"',
    );
  const s = pair(w),
    shared = pair(w - overlap);
  const it = {
    roomsInclude: ["bedroom", "kitchen"].map((concept) => ({
      concept,
      areaM2: { min: (w * h) / 100, source: concept },
    })),
    totalAreaM2: { max: ((2 * w - overlap) * h) / 100, source: "cap" },
  };
  const start = validateIntent(s, it),
    end = validateIntent(shared, it);
  assert.equal(start.satisfied, 4);
  assert.equal(start.violations[0].code, "E_INTENT_INFEASIBLE");
  assert(end.ok && end.satisfied === 5 && end.diagnostics.some((d) => d.code === "W_ROOM_OVERLAP"));
  // The documented accounting changes. The diagnostic claims no edit can work.
  counts.add(s, feedbackForResult(start).some((m) => m.includes("no edit to the plan")) && "N");
}
for (let i = 0; i < 96; i++) {
  const grade = ["hard", "soft", "advisory"][i % 3],
    x = 810 + i,
    y = 700 + rand(500);
  const s = read("graded.arch")
    .replaceAll(",800)", "," + y + ")")
    .replace("(900,", "(" + x + ",")
    .replace("1200 hard", String(x + 300) + " " + grade);
  // Both boxes extend 600 mm. The overlap is 1000-x and the smaller translation is right.
  const t = taste(s),
    plain = taste(s.replace(/^ {2}expect .*\n/m, ""));
  assert(t.validity.warnings === 1 && t.validity.codes[0] === "W_FURNITURE_OVERLAP");
  assert(t.uncapped > 0.5 && t.score === 0.5 && t.capped);
  assert.equal(t.score, plain.score);
  const r = repair(s),
    hard = grade === "hard";
  assert.equal(r.changed, !hard);
  assert.equal(describe(r.source).keeps[0].residual_mm, hard ? 0 : 1000 - x);
  if (hard) assert(r.unresolved.some((u) => u.reason.includes("W_KEEP_VIOLATED")));
  else
    assert.deepEqual(
      lint(r.source).map((d) => d.code),
      ["W_EXPECT_UNFULFILLED"],
    );
  counts.add(s);
}
console.log(counts.result());
const closed = read("entry.arch"),
  connected = insert(closed, middle);
for (const s of [closed, connected, insert(connected, entry)]) {
  const v = cli("validate - --intent report/entry.json --feedback", s);
  console.log(
    "M",
    v.intent.satisfied,
    v.intent.violations.map((x) => x.code),
    v.intent.feedback,
  );
}
const original = read("shared.arch");
for (const s of [original, original.replace("(4000,0)", "(3000,0)")]) {
  const v = cli("validate - --intent report/shared.json --feedback", s);
  console.log(
    "N",
    v.intent.satisfied,
    v.intent.violations.map((x) => x.code),
    v.intent.feedback,
    v.diagnostics.map((d) => d.code),
  );
}
const t = cli("score report/graded.arch --taste generic");
console.log("taste", t.score, t.uncapped, t.capped, t.validity.codes);
