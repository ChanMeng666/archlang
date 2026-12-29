/**
 * Checks one converted floor with the compiler and compares it with the facts read from the
 * source (RM9.29): the bar is the one `arch validate --strict` sets (no compile diagnostic and
 * no lint warning), and the comparison is room count, window and door counts, room areas and
 * adjacency. The counts on the source side are counts of the table's ROWS, taken before the
 * converter reads any geometry, so a row it could not use shows as a difference.
 *
 * Imports only the pure core surface. No I/O, no clock, no randomness.
 */

import { compile, describe, lintAfterCompile } from "../../src/index.js";
import { type Conversion, type DroppedRoom, type SourceInfo, pairKey } from "./msd.js";

export interface RoomArea {
  id: string;
  source_m2: number;
  /** `net_area_m2` from `describe()`; null when the room is missing from the output. */
  out_m2: number | null;
}

export interface Comparison {
  /** Room rows in the table, usable or not. */
  rooms_source: number;
  rooms_out: number;
  /** The room rows no output room stands for, and why. */
  rooms_dropped: DroppedRoom[];
  /** Window and door rows in the table against windows and doors written. */
  windows_source: number;
  windows_out: number;
  door_rows_source: number;
  door_rows_out: number;
  areas: RoomArea[];
  /** Largest |out − source| / source over the rooms present on both sides. */
  area_max_rel: number;
  doors_source: string[];
  doors_out: string[];
  walls_source: string[];
  walls_out: string[];
}

export interface PlanReport {
  id: string;
  status: "converted" | "skipped";
  skipped?: string;
  /** Diagnostic codes, one entry per diagnostic. */
  errors: string[];
  warnings: string[];
  /** No error: what `arch validate` asks. */
  valid: boolean;
  /** No error and no warning: what `arch validate --strict` asks. */
  strict: boolean;
  issues: Record<string, number>;
  left_out: Record<string, number>;
  /** Charged steps the conversion cost. */
  work: number;
  /**
   * What the table gave this floor, counted from its rows before anything was read or skipped:
   * present for EVERY floor, converted, skipped or failing to compile. `rooms_dropped` lists the
   * room rows refused one by one; on a skipped floor every room row is lost, whatever it lists.
   */
  table: { room_rows: number; window_rows: number; door_rows: number; rooms_dropped: DroppedRoom[] };
  /** The `.arch` file written for this floor (no directory); absent when the floor was skipped. */
  file?: string;
  compare?: Comparison;
}

export function checkPlan(conv: Conversion): PlanReport {
  const base = {
    id: conv.id,
    issues: conv.issues,
    left_out: conv.left_out,
    work: conv.work,
    table: {
      room_rows: conv.source.room_rows,
      window_rows: conv.source.window_rows,
      door_rows: conv.source.door_rows,
      rooms_dropped: conv.source.dropped_rooms,
    },
  };
  if (conv.arch === null) {
    return { ...base, status: "skipped", skipped: conv.skipped, errors: [], warnings: [], valid: false, strict: false };
  }
  const seen = new Set<string>();
  const errors: string[] = [];
  const warnings: string[] = [];
  for (const d of [...compile(conv.arch).diagnostics, ...lintAfterCompile(conv.arch)]) {
    const key = `${d.code}@${d.span ? `${d.span.start}-${d.span.end}` : ""}:${d.message}`;
    if (seen.has(key)) continue;
    seen.add(key);
    (d.severity === "error" ? errors : warnings).push(d.code ?? "UNCODED");
  }
  const valid = errors.length === 0;
  const report: PlanReport = {
    ...base,
    status: "converted",
    errors,
    warnings,
    valid,
    strict: valid && warnings.length === 0,
  };
  if (valid) report.compare = compare(conv, conv.arch);
  return report;
}

function compare(conv: Conversion, arch: string): Comparison {
  const facts = describe(arch);
  const rooms = facts.rooms ?? [];
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const areas: RoomArea[] = conv.source.rooms.map((r) => ({
    id: r.id,
    source_m2: r.area_m2,
    out_m2: byId.get(r.id)?.net_area_m2 ?? null,
  }));
  let worst = 0;
  for (const a of areas) {
    if (a.out_m2 !== null && a.source_m2 > 0) worst = Math.max(worst, Math.abs(a.out_m2 - a.source_m2) / a.source_m2);
  }
  const doors = new Set<string>();
  for (const d of facts.doors ?? []) {
    const [a, b] = d.between ?? [];
    if (a !== undefined && b !== undefined) doors.add(pairKey(a, b));
  }
  const walls = new Set<string>();
  for (const r of rooms) for (const other of r.adjacent ?? []) walls.add(pairKey(r.id, other));
  return {
    rooms_source: conv.source.room_rows,
    rooms_out: rooms.length,
    rooms_dropped: conv.source.dropped_rooms,
    windows_source: conv.source.window_rows,
    windows_out: (facts.windows ?? []).length,
    door_rows_source: conv.source.door_rows,
    door_rows_out: (facts.doors ?? []).length,
    areas,
    area_max_rel: Math.round(worst * 10000) / 10000,
    doors_source: conv.source.door_pairs,
    doors_out: [...doors].sort(),
    walls_source: conv.source.wall_pairs,
    walls_out: [...walls].sort(),
  };
}

export interface Summary {
  converter: string;
  /** Where the table came from, as the caller declared it. */
  source: SourceInfo;
  floors: number;
  converted: number;
  skipped: number;
  valid: number;
  strict: number;
  /** Of the converted floors. */
  valid_rate: number;
  strict_rate: number;
  /** Why floors were skipped → floors. */
  skipped_reasons: Record<string, number>;
  /** Diagnostic code → floors that raise it at least once. */
  error_floors: Record<string, number>;
  warning_floors: Record<string, number>;
  /** Conversion change → floors it happened on. */
  issue_floors: Record<string, number>;
  /** Entity left out → entities. */
  left_out: Record<string, number>;
  /**
   * Room rows over the whole table: all of them, those refused one by one, those on floors that
   * were skipped, and those on floors whose plan does not compile.
   */
  room_rows: { total: number; dropped: number; on_skipped_floors: number; on_failing_floors: number };
  /** `.arch` files an earlier run left in the output directory that this run removed. */
  removed_stale?: string[];
  /** Over the valid floors. */
  compare: {
    floors: number;
    /** Every room row of the table became a room. */
    room_count_equal: number;
    /** Every window row became a window; every door row became a door. */
    window_count_equal: number;
    door_count_equal: number;
    area_within_2pct: number;
    doors_equal: number;
    walls_equal: number;
  };
}

export function summarize(converter: string, source: SourceInfo, reports: readonly PlanReport[]): Summary {
  const bump = (bag: Record<string, number>, key: string, n = 1): void => {
    bag[key] = (bag[key] ?? 0) + n;
  };
  const s: Summary = {
    converter,
    source,
    floors: reports.length,
    converted: 0,
    skipped: 0,
    valid: 0,
    strict: 0,
    valid_rate: 0,
    strict_rate: 0,
    skipped_reasons: {},
    error_floors: {},
    warning_floors: {},
    issue_floors: {},
    left_out: {},
    room_rows: { total: 0, dropped: 0, on_skipped_floors: 0, on_failing_floors: 0 },
    compare: {
      floors: 0,
      room_count_equal: 0,
      window_count_equal: 0,
      door_count_equal: 0,
      area_within_2pct: 0,
      doors_equal: 0,
      walls_equal: 0,
    },
  };
  for (const r of reports) {
    for (const k of Object.keys(r.issues)) bump(s.issue_floors, k);
    for (const [k, n] of Object.entries(r.left_out)) bump(s.left_out, k, n);
    s.room_rows.total += r.table.room_rows;
    s.room_rows.dropped += r.table.rooms_dropped.length;
    if (r.status === "skipped") s.room_rows.on_skipped_floors += r.table.room_rows;
    else if (!r.valid) s.room_rows.on_failing_floors += r.table.room_rows;
    if (r.status === "skipped") {
      s.skipped++;
      bump(s.skipped_reasons, r.skipped ?? "unknown");
      continue;
    }
    s.converted++;
    if (r.valid) s.valid++;
    if (r.strict) s.strict++;
    for (const c of new Set(r.errors)) bump(s.error_floors, c);
    for (const c of new Set(r.warnings)) bump(s.warning_floors, c);
    if (r.compare) {
      const c = r.compare;
      s.compare.floors++;
      if (c.rooms_source === c.rooms_out && c.rooms_dropped.length === 0) s.compare.room_count_equal++;
      if (c.windows_source === c.windows_out) s.compare.window_count_equal++;
      if (c.door_rows_source === c.door_rows_out) s.compare.door_count_equal++;
      if (c.area_max_rel <= 0.02 && c.areas.every((a) => a.out_m2 !== null)) s.compare.area_within_2pct++;
      if (c.doors_source.join() === c.doors_out.join()) s.compare.doors_equal++;
      if (c.walls_source.join() === c.walls_out.join()) s.compare.walls_equal++;
    }
  }
  const rate = (n: number): number => (s.converted === 0 ? 0 : Math.round((n / s.converted) * 10000) / 10000);
  s.valid_rate = rate(s.valid);
  s.strict_rate = rate(s.strict);
  for (const key of ["skipped_reasons", "error_floors", "warning_floors", "issue_floors", "left_out"] as const) {
    s[key] = Object.fromEntries(Object.entries(s[key]).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)));
  }
  return s;
}

/** `count` floors spread evenly over the valid ones, by sorted id: the same pick every run. */
export function pickSample(reports: readonly PlanReport[], count: number): PlanReport[] {
  const pool = reports.filter((r) => r.compare).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (pool.length <= count) return pool;
  return Array.from({ length: count }, (_, i) => pool[Math.floor((i * pool.length) / count)]!);
}

/** Text made safe for one Markdown table cell or list item. */
export function mdCell(text: string): string {
  let out = "";
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code < 32 || code === 127) out += " ";
    else if (ch === "|" || ch === "\\" || ch === "`" || ch === "<" || ch === "[" || ch === "*" || ch === "_")
      out += `\\${ch}`;
    else out += ch;
  }
  return out;
}

/** The sample as a Markdown table plus, per floor, what differs. Opens with where the table came from. */
export function sampleMarkdown(source: SourceInfo, converter: string, sample: readonly PlanReport[]): string {
  const lines = [
    `Source: ${mdCell(source.name)}, version ${mdCell(source.version)}, ${mdCell(source.reference)}.`,
    `Author: ${mdCell(source.author)}. Copyright: ${mdCell(source.copyright)}.`,
    `Licence: ${mdCell(source.licence)} (${mdCell(source.licence_url)}). Licence check: ${mdCell(source.licence_checked)}.`,
    `Converted by ${mdCell(converter)}. "src" counts are rows of the table, usable or not.`,
    "",
    "| floor | rooms src → out | windows src → out | doors src → out | area src → out (m²) | worst room Δ | door pairs src → out | wall pairs src → out | strict |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];
  const notes: string[] = [];
  for (const r of sample) {
    const c = r.compare;
    if (!c) continue;
    const id = mdCell(r.id);
    const sum = (f: (a: RoomArea) => number): string => c.areas.reduce((t, a) => t + f(a), 0).toFixed(2);
    lines.push(
      `| ${id} | ${c.rooms_source} → ${c.rooms_out} | ${c.windows_source} → ${c.windows_out} | ${c.door_rows_source} → ${c.door_rows_out} | ${sum((a) => a.source_m2)} → ${sum((a) => a.out_m2 ?? 0)} | ${(c.area_max_rel * 100).toFixed(2)} % | ${c.doors_source.length} → ${c.doors_out.length} | ${c.walls_source.length} → ${c.walls_out.length} | ${r.strict ? "yes" : [...new Set(r.warnings)].map(mdCell).join(" ")} |`,
    );
    const bag = (b: Record<string, number>): string =>
      Object.entries(b)
        .map(([k, n]) => `${mdCell(k)} ${n}`)
        .join(", ");
    if (c.rooms_source !== c.rooms_out) notes.push(`- ${id} rooms: ${c.rooms_source} rows, ${c.rooms_out} written`);
    if (c.windows_source !== c.windows_out)
      notes.push(`- ${id} windows: ${c.windows_source} rows, ${c.windows_out} written`);
    if (c.door_rows_source !== c.door_rows_out)
      notes.push(`- ${id} doors: ${c.door_rows_source} rows, ${c.door_rows_out} written`);
    if (Object.keys(r.issues).length > 0) notes.push(`- ${id} changed: ${bag(r.issues)}`);
    if (Object.keys(r.left_out).length > 0) notes.push(`- ${id} left out: ${bag(r.left_out)}`);
    for (const d of c.rooms_dropped)
      notes.push(`- ${id} room row ${d.row} (${mdCell(d.subtype)}) not converted: ${mdCell(d.reason)}`);
    const diff = (name: string, a: string[], b: string[]): void => {
      const lost = a.filter((x) => !b.includes(x));
      const gained = b.filter((x) => !a.includes(x));
      if (lost.length > 0 || gained.length > 0)
        notes.push(
          `- ${id} ${name}: only in source [${lost.map(mdCell).join(", ")}]; only in output [${gained.map(mdCell).join(", ")}]`,
        );
    };
    diff("door pairs", c.doors_source, c.doors_out);
    diff("wall pairs", c.walls_source, c.walls_out);
  }
  return `${[...lines, "", ...(notes.length > 0 ? notes : ["No differences, nothing changed, nothing left out."])].join("\n")}\n`;
}
