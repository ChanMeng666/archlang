import assert from "node:assert/strict";
import {
  describe,
  intentFromJson,
  lint,
  LINT_CODE_LAYERS,
  suggestTopology,
  taste,
  TASTE_PROFILE_NAMES,
  validateIntent,
} from "../dist/index.js";
import { seen, totals } from "./check.mjs";

let state = 47;
function pick(n) {
  state = (Math.imul(1664525, state) + 1013904223) >>> 0;
  return Math.floor((n * state) / 4294967296);
}
const stats = { plans: 0, meters: 0, briefs: 0, proofs: 0, pastes: 0, cap: 0, full: 0, zero: 0 };
const differences = [];
function mean(rows) {
  if (!rows.length) return null;
  let n = 0,
    d = 0;
  for (const [s, w] of rows) {
    assert(s >= 0 && s <= 1);
    n += Math.round(s * 10000) * w;
    d += w;
  }
  return Math.floor((2 * n + d) / (2 * d)) / 10000;
}
function assess(s, p, valid) {
  stats.meters++;
  const t = taste(s, { profile: p });
  assert(t.ok, s);
  assert.equal(t.validity.warnings, valid);
  const judged = t.criteria.filter((c) => c.assessable);
  for (const c of t.criteria) {
    assert.equal(c.assessable, c.score !== null);
    assert.equal(c.advice !== null, c.assessable && c.score < 1);
  }
  assert.equal(
    t.coverage.weight.assessable,
    judged.reduce((a, c) => a + c.weight, 0),
  );
  for (const [k, v] of Object.entries(t.subscores))
    assert.equal(v, mean(judged.filter((c) => c.subscore === k).map((c) => [c.score, c.weight])));
  const uncapped = mean(
    Object.values(t.subscores)
      .filter((v) => v !== null)
      .map((v) => [v, 1]),
  );
  assert.equal(t.uncapped, uncapped);
  assert.equal(t.score, uncapped === null ? null : Math.min(valid ? 0.5 : 1, uncapped));
  if (t.capped) stats.cap++;
  if (t.score === 1) stats.full++;
  if (t.score === 0) stats.zero++;
  return [t.score, t.uncapped, ...t.criteria.map((c) => c.score)];
}
function review(s, briefs) {
  stats.plans++;
  seen.add(s);
  assert(describe(s).ok, s);
  const valid = lint(s).filter((d) => d.severity === "warning" && LINT_CODE_LAYERS[d.code] === "validity").length;
  const profiles = TASTE_PROFILE_NAMES.map((p) => assess(s, p, valid));
  assert.deepEqual(profiles[0], profiles[2]);
  assert.deepEqual(profiles[0], profiles[3]);
  const checks = briefs.map((brief, i) => {
    assert.deepEqual(intentFromJson(brief).errors, []);
    const r = validateIntent(s, brief);
    stats.briefs++;
    assert.equal(r.satisfied, r.assertions.filter((a) => a.pass).length);
    assert.equal(r.total, r.assertions.length);
    assert(r.satisfied >= 0 && r.satisfied <= r.total);
    for (const v of Object.values(r.subscores)) assert(v === null || (v >= 0 && v <= 1));
    if (i === 1) {
      assert.equal(r.violations[0]?.code, "E_INTENT_INFEASIBLE");
      assert(!r.ok);
      stats.proofs++;
    }
    if (i === 2) assert(r.ok, s);
    return [r.ok, r.satisfied, r.total, r.subscores];
  });
  for (const { code, candidates, insertAt } of suggestTopology(s)) {
    for (const { insertText } of candidates) {
      const i = insertAt ?? s.lastIndexOf("}");
      const t = s.slice(0, i) + "\n" + insertText + "\n" + s.slice(i);
      stats.pastes++;
      if (!describe(t).ok || lint(t).some((d) => d.code === code)) differences.push({ s, insertText, code });
    }
  }
  return { profiles, checks };
}
const impossible = {
  roomsInclude: [{ concept: "bedroom", count: { min: 2 }, areaM2: { min: 8, source: "8 each" } }],
  totalAreaM2: { max: 15, source: "15 overall" },
};
for (let i = 0; i < 48; i++) {
  const w = 2600 + 50 * pick(45),
    h = 2600 + 50 * pick(36),
    glass = 500 + 50 * pick(22);
  const briefs = [
    {},
    impossible,
    {
      rooms: 1,
      roomsInclude: [{ concept: "bedroom", windows: { min: i % 3 ? 1 : 0, max: i % 3 ? 1 : 0 } }],
      roomDimensions: [{ room: "a", sizeMm: { w, h, source: "exact" } }],
      totalAreaM2: { min: (w * h) / 1e6, max: (w * h) / 1e6, source: "floor" },
    },
    { rooms: 2, reachable: true, roomsInclude: [{ concept: "bedroom", count: { max: 0 } }] },
  ];
  const inputs = [
    [0, 0, "left"],
    [1723, -811, "left"],
    [-w, 0, "right"],
    [0, 0, "left"],
  ].map(([x, y, side], k) => {
    const size = k === 3 ? `(${w - 50}+50) x (${h + 50}-50)` : `${w}x${h}`;
    const front = i % 2 ? `door on a.bottom at center width 900` : "";
    const win = i % 3 ? `window on a.${side} width ${glass}` : "";
    const body = `room id=a at (${x},${y}) size ${size} uses bedroom
  walls from rooms exterior 200 partition 100
  ${front}
  ${win}`;
    return `plan "P" { ${i % 4 === 0 ? "level 0 { " + body + " }" : body} }`;
  });
  const rows = inputs.map((s) => review(s, briefs));
  for (let j = 1; j < rows.length; j++)
    if (JSON.stringify(rows[j]) !== JSON.stringify(rows[0]))
      differences.push({ a: inputs[0], b: inputs[j], row: rows[j], first: rows[0] });
}
// Both attainable total endpoints, plus an empty brief and a real cap.
for (const s of [
  'plan "P" { room id=a at (0,0) size 3000x3000 uses living walls from rooms exterior 200 partition 100 door on a.bottom at center width 900 window on a.left width 1200 window on a.top width 1200 }',
  'plan "P" { room id=a at (0,0) size 1000x4000 uses living }',
])
  review(s, [{}, impossible]);
console.log(stats, "sweep discrepancies", differences.length, JSON.stringify(differences.slice(0, 2)));
assert(stats.cap && stats.full && stats.zero);
assert.equal(differences.length, 0);
totals();
