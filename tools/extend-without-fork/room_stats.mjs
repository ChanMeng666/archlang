// Room statistics from a plan, without a fork: read `describe()`'s facts and add them up.
//
//   node room_stats.mjs plan.arch
//
// Imports only the package root, `@chanmeng666/archlang`, and Node's own modules.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, formatDiagnostic } from "@chanmeng666/archlang";

/**
 * Per-use room counts and areas for one plan. A plan that does not compile gives `ok: false` and
 * its error diagnostics (each with a code and a byte span), never a thrown error.
 */
export function roomStats(source) {
  const facts = describe(source);
  const errors = facts.diagnostics.filter((d) => d.severity === "error");
  if (!facts.ok || errors.length > 0) return { ok: false, errors };
  const byUse = new Map();
  for (const room of facts.rooms) {
    // A room with several uses counts toward each; one with none counts as "unassigned".
    for (const use of room.uses?.length ? room.uses : ["unassigned"]) {
      const row = byUse.get(use) ?? { use, rooms: 0, area_m2: 0 };
      row.rooms += 1;
      row.area_m2 += room.area_m2;
      byUse.set(use, row);
    }
  }
  const uses = [...byUse.values()]
    .map((r) => ({ ...r, area_m2: Math.round(r.area_m2 * 100) / 100 }))
    .sort((a, b) => b.area_m2 - a.area_m2 || a.use.localeCompare(b.use));
  return { ok: true, rooms: facts.totals.rooms, floor_area_m2: facts.totals.floor_area_m2, uses };
}

/** The report the command prints: one line per use, then the plan's own total. */
export function formatStats(stats) {
  const lines = stats.uses.map((r) => `${r.use.padEnd(12)} ${String(r.rooms).padStart(2)} room(s) ${r.area_m2} m²`);
  lines.push(`${stats.rooms} rooms, ${stats.floor_area_m2} m² floor area`);
  return `${lines.join("\n")}\n`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const file = process.argv[2];
  if (!file) {
    console.error("usage: node room_stats.mjs <plan.arch>");
    process.exit(2);
  }
  const source = readFileSync(file, "utf8");
  const stats = roomStats(source);
  if (!stats.ok) {
    for (const d of stats.errors) console.error(formatDiagnostic(source, d));
    process.exit(1);
  }
  process.stdout.write(formatStats(stats));
}
