// Room statistics from a plan, without a fork: read `describe()`'s facts and add them up.
//
//   node room_stats.mjs plan.arch
//
// Imports only the package root, `@chanmeng666/archlang`, and Node's own modules.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, formatDiagnostic } from "@chanmeng666/archlang";

/**
 * Per-use room counts and areas for one plan, over every storey. A room with several uses counts
 * toward each, so the rows can add up to more than the plan's total. A plan that does not compile
 * gives `ok: false` and its error diagnostics (each with a code and a UTF-16 span), never a thrown
 * error.
 */
export function roomStats(source) {
  const facts = describe(source);
  const errors = facts.diagnostics.filter((d) => d.severity === "error");
  if (!facts.ok || errors.length > 0) return { ok: false, errors };
  // A multi-storey plan lists each storey under `levels`; the top level then repeats the first.
  const storeys = facts.levels?.length ? facts.levels : [facts];
  const byUse = new Map();
  let rooms = 0;
  for (const storey of storeys) {
    for (const room of storey.rooms) {
      rooms += 1;
      for (const use of room.uses?.length ? room.uses : ["unassigned"]) {
        const row = byUse.get(use) ?? { use, rooms: 0, area_m2: 0 };
        row.rooms += 1;
        row.area_m2 += room.area_m2;
        byUse.set(use, row);
      }
    }
  }
  const uses = [...byUse.values()]
    .map((r) => ({ ...r, area_m2: Math.round(r.area_m2 * 100) / 100 }))
    .sort((a, b) => b.area_m2 - a.area_m2 || (a.use < b.use ? -1 : a.use > b.use ? 1 : 0));
  const floor_area_m2 = facts.totals.floor_area_all_levels_m2 ?? facts.totals.floor_area_m2;
  return { ok: true, storeys: storeys.length, rooms, floor_area_m2, uses };
}

/** The report the command prints: one line per use, then the plan's own total. */
export function formatStats(stats) {
  const lines = stats.uses.map((r) => `${r.use.padEnd(12)} ${String(r.rooms).padStart(2)} room(s) ${r.area_m2} m²`);
  const where = stats.storeys > 1 ? ` on ${stats.storeys} storeys` : "";
  lines.push(`${stats.rooms} rooms${where}, ${stats.floor_area_m2} m² floor area`);
  return `${lines.join("\n")}\n`;
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  const file = args[0];
  if (!file) {
    err("usage: node room_stats.mjs <plan.arch>\n");
    return 2;
  }
  const source = readFileSync(file, "utf8");
  const stats = roomStats(source);
  if (!stats.ok) {
    for (const d of stats.errors) err(`${formatDiagnostic(source, d)}\n`);
    return 1;
  }
  out(formatStats(stats));
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
}
