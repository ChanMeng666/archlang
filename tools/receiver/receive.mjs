// The receiver's own terms. The gate decides only whether the hob needs a review.
// The doorway decision and the incomplete estimate travel separately.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual } from "node:util";

// npm view @chanmeng666/archlang@<version> dist.integrity
export const integrity = {
  "1.70.0": "sha512-DXzPAjv41zQnHWjtnOyb/kgEeQxrMpBpQCUIGxWKJ+fHYcEazSLSCN5nMvsP3RTFqSTIjyqxDp15+hob7HGdTg==",
  "1.81.0": "sha512-ShntoNKnYiLIc0dxDx2AdaBQIuLE4eJZDQaveAUlHPJXzQovIkAYKx/w1eg/5eQzqZLO1j2yXifmVR/OCqKvLQ==",
};
export const versions = Object.keys(integrity);
export const landing = "W_HOB_NO_LANDING";
const cents = new Map([
  ["counter", 8500],
  ["stove", 42000],
]);

// This shop orders whole pieces, even when two counters touch. No price for a sink yet.
export function estimate(plan, prices = cents) {
  const pieces = plan.furniture;
  if (plan.version !== 1 || plan.units !== "mm" || !Array.isArray(pieces) || !pieces.length || pieces.length > 4)
    throw new Error("Expected the small kitchen in mm");
  const seen = new Set();
  const groups = new Map();
  for (const { category, id } of pieces) {
    if (typeof id !== "string" || !id || typeof category !== "string" || !category || seen.has(id))
      throw new Error("Unidentified or repeated piece");
    seen.add(id);
    if (!groups.has(category)) groups.set(category, []);
    groups.get(category).push(id);
  }
  let subtotalCents = 0;
  const missing = [];
  const lines = Array.from(groups, ([category, ids]) => {
    const unitCents = prices.get(category) ?? null;
    const quantity = ids.length;
    const amountCents = unitCents === null ? null : unitCents * quantity;
    if (amountCents === null) missing.push(category);
    else {
      if (!Number.isSafeInteger(unitCents) || unitCents < 0 || !Number.isSafeInteger(subtotalCents + amountCents))
        throw new Error("Invalid price");
      subtotalCents += amountCents;
    }
    return { category, ids, quantity, unit: "piece", unitCents, amountCents };
  });
  return { currency: "USD", lines, missing, subtotalCents, totalCents: missing.length ? null : subtotalCents };
}

// A purchase requirement for this one named door. Width is nominal, not a measured clear opening.
export function entryRule(plan) {
  const wanted = { id: "entry", minimumMm: 1000 };
  const openings = plan.openings;
  const matches = Array.isArray(openings) && openings.length <= 2 ? openings.filter((o) => o.id === wanted.id) : [];
  const door = matches[0];
  if (
    plan.version !== 1 ||
    plan.units !== "mm" ||
    matches.length !== 1 ||
    door.kind !== "door" ||
    !Number.isFinite(door.width) ||
    door.width <= 0
  )
    return { ...wanted, status: "not-checked" };
  return { ...wanted, widthMm: door.width, status: door.width < wanted.minimumMm ? "too-narrow" : "meets-order" };
}

// A family can run while the hob rule declines an end-of-run stove. Require
// independent evidence in the exported rectangles before accepting a quiet run.
function hasLandings(plan) {
  const pieces = plan?.furniture;
  if (plan?.version !== 1 || plan.units !== "mm" || !Array.isArray(pieces) || pieces.length > 4) return false;
  const hobs = pieces.filter((p) => ["stove", "hob", "cooktop"].includes(p.category));
  if (hobs.length !== 1) return false;
  const [hob] = hobs;
  const turn = hob.rotate ?? 0;
  if (![0, 90, 180, 270].includes(turn)) return false;
  // Plan JSON already gives the turned footprint. Only the direction of the run changes.
  const [along, length, across, depth] = turn % 180 ? ["y", "height", "x", "width"] : ["x", "width", "y", "height"];
  const rectangle = (p) => [p.x, p.y, p.width, p.height].every(Number.isFinite) && p.width > 0 && p.height > 0;
  if (!rectangle(hob)) return false;
  const overlaps = (p, q) => p[across] < q[across] + q[depth] && p[across] + p[depth] > q[across];
  const counters = pieces.filter(
    (p) =>
      (p.category === "counter" || p.category === "worktop") && p.room === hob.room && rectangle(p) && overlaps(p, hob),
  );
  // Follow touching faces outwards. A gap or a corner-only contact ends the run.
  function run(low) {
    const start = low ? hob[along] : hob[along] + hob[length];
    let edge = start;
    let previous = hob;
    for (let i = 0; i < counters.length; i++) {
      const next = counters.find((c) => (low ? c[along] + c[length] : c[along]) === edge && overlaps(c, previous));
      if (!next) break;
      previous = next;
      edge = low ? next[along] : next[along] + next[length];
    }
    return Math.abs(edge - start);
  }
  const a = run(true);
  const b = run(false);
  return Math.min(a, b) >= 305 && Math.max(a, b) >= 381;
}

export function hobGate(hobCodes, check, furniture, plan) {
  if (check.ran && check.diagnostics.some((d) => d.code === landing)) return { status: "warning", action: "block" };
  if (!hobCodes.includes(landing)) return { status: "no-check", action: "manual-review" };
  if (!check.ran || furniture?.status !== "ran") return { status: "not-run", action: "manual-review" };
  if (!hasLandings(plan)) return { status: "not-judged", action: "manual-review" };
  return { status: "no-finding", action: "allow" };
}

// Compare the advertised keys, never just the warnings raised by a particular drawing.
export function auditPolicy(before, after, key, hostAction) {
  if (after.includes(key)) return null;
  const problem = before.includes(key) ? "removed-key" : "unknown-key";
  return { problem, key, hostAction, action: "manual-review" };
}

// Synthetic upgrade, kept outside the two real npm records. Two host mistakes on the same bare hob:
// the old deny list misses the replacement, while a host reusing a cached warning still blocks.
export function simulateRemoval(current) {
  if (!current.without.check.ran) return { problem: "no-lint-run", action: "manual-review" };
  const rename = (code) => (code === landing ? "W_HOB_WORKTOP" : code);
  const after = current.hobCodes.map(rename);
  const oldWarnings = current.without.check.diagnostics.map((d) => d.code);
  const action = (codes) => (codes.includes(landing) ? "block" : "allow");
  return {
    denyList: auditPolicy(current.hobCodes, after, landing, action(oldWarnings.map(rename))),
    cached: auditPolicy(current.hobCodes, after, landing, action(oldWarnings)),
  };
}

export function readRecord(version) {
  if (!versions.includes(version)) throw new Error("Unknown release");
  const file = new URL(`records/npm-${version}.json`, import.meta.url);
  const raw = readFileSync(file);
  if (raw.length > 32768) throw new Error("Record too large");
  const record = JSON.parse(raw.toString("utf8"));
  if (record.package !== "@chanmeng666/archlang" || record.version !== version || record.origin !== "npm")
    throw new Error("Wrong package");
  if (record.integrity !== integrity[version]) throw new Error("Wrong package integrity");
  return record;
}

export function compare(old, current) {
  const rows = [];
  for (const name of ["without", "with"]) {
    const source = readFileSync(new URL(`${name}.arch`, import.meta.url), "utf8");
    const first = old[name];
    for (const record of [old, current]) {
      const row = record[name];
      if (row.source !== source) throw new Error(`${name}: wrong source`);
      for (const field of ["plan", "geo"]) {
        if (!isDeepStrictEqual(first[field], row[field])) throw new Error(`${name}: different ${field}`);
      }
      if (!row.compile.ran || !row.drawn) throw new Error("No drawing");
      const expected = {
        estimate: estimate(row.plan),
        entry: entryRule(row.plan),
        hob: hobGate(record.hobCodes, row.check, row.furniture, row.plan),
      };
      if (
        name === "without" &&
        record.hobCodes.includes(landing) &&
        row.check.ran &&
        row.furniture?.status === "ran" &&
        expected.hob.status !== "warning"
      )
        throw new Error("Bare hob did not trigger the advertised check");
      for (const [field, value] of Object.entries(expected)) {
        if (!isDeepStrictEqual(row[field], value)) throw new Error(`${name}: wrong ${field}`);
      }
      rows.push({
        name,
        version: record.version,
        drawn: row.drawn,
        compile: row.compile.diagnostics.map((d) => d.code),
        lint: row.check.diagnostics?.map((d) => d.code) ?? null,
        hob: row.hob,
        entry: row.entry.status,
      });
    }
  }
  return rows;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 2) throw new Error("Usage: node tools/receiver/receive.mjs");
  const [old, current] = versions.map(readRecord);
  const rows = compare(old, current);
  console.log(
    JSON.stringify({ rows, estimate: current.with.estimate, simulatedRemoval: simulateRemoval(current) }, null, 2),
  );
}
