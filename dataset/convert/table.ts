/**
 * Reading the geometry table (RM9.29): the CSV reader, the column lookup, the WKT parser with its
 * limits, and the description of where a table came from that every output must carry.
 *
 * Pure: no I/O, no clock, no randomness. Every limit here is a count checked BEFORE the work it
 * bounds, never a time.
 */

import type { Pt } from "./geom.js";

// ---------------------------------------------------------------------------
// Limits
// ---------------------------------------------------------------------------

/** The longest field the CSV reader keeps; the rest of a longer one is dropped and the row flagged. */
export const MAX_FIELD_CHARS = 1 << 17;
/** The longest geometry text parsed (the same number: a longer one arrives flagged). */
export const MAX_WKT_CHARS = MAX_FIELD_CHARS;
/** The most vertices one ring may carry (the simple-ring check is quadratic in it). */
export const MAX_RING_VERTICES = 2_000;
/** The most rows one floor may carry. */
export const MAX_PLAN_ENTITIES = 5_000;
/** The most polygons one floor may carry, every part of every MULTIPOLYGON counted. */
export const MAX_PLAN_POLYGONS = 5_000;
/** The most vertices one floor may carry, over all its rings. */
export const MAX_PLAN_VERTICES = 60_000;

// ---------------------------------------------------------------------------
// Where the table came from
// ---------------------------------------------------------------------------

/**
 * The source of a table. Required: no plan is written without it, and it is copied into every
 * `.arch`, into `report.json` and into `sample.md`. `licence_checked` is the literal word
 * `unverified` until someone has read the terms at the source; then it says who read them, when
 * and where.
 */
export interface SourceInfo {
  /** The dataset's name, and for a made-up table that it is made up. */
  name: string;
  /** The version of the record the table was taken from. */
  version: string;
  /** A DOI or URL that identifies the record. */
  reference: string;
  /** Who made the dataset, as its record names them. */
  author: string;
  /** The copyright notice the record carries. */
  copyright: string;
  /** The licence the table is used under. */
  licence: string;
  /** A link to that licence's text. */
  licence_url: string;
  /** `unverified`, or who read the licence at the source, when and where. */
  licence_checked: string;
}

const SOURCE_KEYS = [
  "name",
  "version",
  "reference",
  "author",
  "copyright",
  "licence",
  "licence_url",
  "licence_checked",
] as const;

/** Validate a parsed description; returns it cleaned to single lines, or the reason it is refused. */
export function checkSource(value: unknown): SourceInfo | string {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "the source must be a JSON object";
  const out: Record<string, string> = {};
  for (const key of SOURCE_KEYS) {
    const v = (value as Record<string, unknown>)[key];
    if (typeof v !== "string") return `the source needs a "${key}" string`;
    const line = oneLine(v);
    if (line === "") return `the source's "${key}" is empty`;
    out[key] = line;
  }
  return out as unknown as SourceInfo;
}

/** Text reduced to one printable line of at most 300 characters (a comment line cannot hold more). */
export function oneLine(text: string): string {
  let out = "";
  let gap = false;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    if (code <= 32 || code === 127) {
      gap = out !== "";
      continue;
    }
    if (gap) out += " ";
    gap = false;
    out += ch;
    if (out.length >= 300) break;
  }
  return out;
}

/** The comment lines that open every converted plan. */
export function sourceHeader(source: SourceInfo, converter: string): string[] {
  return [
    `# Source: ${source.name}, version ${source.version}, ${source.reference}.`,
    `# Author: ${source.author}. Copyright: ${source.copyright}.`,
    `# Licence: ${source.licence} (${source.licence_url}). Licence check: ${source.licence_checked}.`,
    `# Converted by ${converter}. A conversion, not a survey: rooms run to wall centrelines, and`,
    "# entities the language has no form for were left out.",
  ];
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

/**
 * Incremental RFC 4180 reader: feed it text in any chunking, it calls back once per record.
 * Quoted fields may hold commas, quotes (doubled) and line breaks. A field longer than
 * {@link MAX_FIELD_CHARS} is cut there and the record's `overlong` flag is set. Text is taken a
 * run at a time, never a character at a time.
 */
export class CsvReader {
  private field = "";
  private row: string[] = [];
  private quoted = false;
  private quotePending = false;
  private started = false;
  private overlong = false;
  private records = 0;
  private openedAt = 0;
  constructor(private readonly onRow: (row: string[], overlong: boolean) => void) {}

  private take(text: string): void {
    const room = MAX_FIELD_CHARS - this.field.length;
    if (text.length > room) {
      this.overlong = true;
      if (room > 0) this.field += text.slice(0, room);
    } else this.field += text;
  }

  push(chunk: string): void {
    let i = 0;
    const n = chunk.length;
    while (i < n) {
      if (this.quoted) {
        if (this.quotePending) {
          this.quotePending = false;
          if (chunk[i] === '"') {
            this.take('"');
            i++;
            continue;
          }
          this.quoted = false; // the quote closed the field; chunk[i] is handled below
        } else {
          const q = chunk.indexOf('"', i);
          if (q < 0) {
            this.take(chunk.slice(i));
            return;
          }
          this.take(chunk.slice(i, q));
          this.quotePending = true;
          i = q + 1;
          continue;
        }
      }
      const c = chunk[i];
      if (c === '"' && this.field === "") {
        this.quoted = true;
        this.started = true;
        this.openedAt = this.records + 1;
        i++;
      } else if (c === ",") {
        this.row.push(this.field);
        this.field = "";
        this.started = true;
        i++;
      } else if (c === "\n") {
        this.endRow();
        i++;
      } else if (c === "\r") {
        i++;
      } else {
        // A plain run up to the next delimiter.
        let j = i + 1;
        while (j < n) {
          const d = chunk.charCodeAt(j);
          if (d === 44 || d === 10 || d === 13) break;
          j++;
        }
        this.take(chunk.slice(i, j));
        this.started = true;
        i = j;
      }
    }
  }

  /**
   * Finish the table. Returns the number of the record whose quote never closed (it swallowed
   * everything after it), or 0 when the table ended cleanly.
   */
  end(): number {
    const open = this.quoted && !this.quotePending ? this.openedAt : 0;
    this.quoted = false;
    this.quotePending = false;
    this.endRow();
    return open;
  }

  private endRow(): void {
    if (!this.started && this.field === "" && this.row.length === 0) return; // blank line
    this.row.push(this.field);
    this.records++;
    this.onRow(this.row, this.overlong);
    this.row = [];
    this.field = "";
    this.started = false;
    this.overlong = false;
  }
}

/** One entity row, reduced to what the converter reads. */
export interface SourceRow {
  type: string;
  subtype: string;
  wkt: string;
  /** The geometry field was longer than {@link MAX_FIELD_CHARS} and arrived cut. */
  overlong?: boolean;
}

/** Column positions resolved from a header row. `error` names what is missing. */
export interface Columns {
  plan: number;
  type: number;
  subtype: number;
  roomtype: number;
  geom: number;
  error?: string;
}

/**
 * Find the columns by name. The geometry column is `geom` in Modified Swiss Dwellings and
 * `geometry` in Swiss Dwellings; a floor is `floor_id`, else `plan_id`.
 */
export function resolveColumns(header: readonly string[], groupBy?: string): Columns {
  const names = header.map((h) => h.trim().toLowerCase());
  const find = (...want: string[]): number => {
    for (const w of want) {
      const i = names.indexOf(w);
      if (i >= 0) return i;
    }
    return -1;
  };
  const cols: Columns = {
    plan: groupBy ? find(groupBy.toLowerCase()) : find("floor_id", "plan_id"),
    type: find("entity_type"),
    subtype: find("entity_subtype"),
    roomtype: find("roomtype"),
    geom: find("geom", "geometry"),
  };
  const missing = [
    cols.plan < 0 ? (groupBy ?? "floor_id|plan_id") : "",
    cols.type < 0 ? "entity_type" : "",
    cols.subtype < 0 && cols.roomtype < 0 ? "entity_subtype|roomtype" : "",
    cols.geom < 0 ? "geom|geometry" : "",
  ].filter(Boolean);
  if (missing.length > 0) cols.error = `missing column: ${missing.join(", ")}`;
  return cols;
}

/** A table grouped by floor, or why it could not be read. */
export interface Grouped {
  plans: Map<string, SourceRow[]>;
  error?: string;
}

/**
 * Collects records into floors. Feed {@link TableReader.push} the text in any chunking, then
 * call {@link TableReader.end}. Every row of the table is held until then (three strings each):
 * rows of one floor need not be adjacent, so no floor is complete before the table ends.
 */
export class TableReader {
  private readonly plans = new Map<string, SourceRow[]>();
  private cols: Columns | null = null;
  private readonly csv: CsvReader;
  constructor(groupBy?: string) {
    this.csv = new CsvReader((row, overlong) => {
      if (this.cols === null) this.cols = resolveColumns(row, groupBy);
      else if (!this.cols.error) addRow(this.plans, this.cols, row, overlong);
    });
  }
  push(chunk: string): void {
    this.csv.push(chunk);
  }
  end(): Grouped {
    const open = this.csv.end();
    if (this.cols === null) return { plans: this.plans, error: "empty table" };
    if (this.cols.error) return { plans: this.plans, error: this.cols.error };
    // An unclosed quote takes every later record into one field: what was read after it is not the table.
    if (open > 0) return { plans: this.plans, error: `record ${open} opens a quoted field that never closes` };
    return { plans: this.plans };
  }
}

/** Group a whole table held in memory by floor. */
export function groupRows(text: string, groupBy?: string): Grouped {
  const reader = new TableReader(groupBy);
  reader.push(text);
  return reader.end();
}

/** File one record under its floor. A record with no floor id is filed under `""`. */
export function addRow(plans: Map<string, SourceRow[]>, cols: Columns, row: readonly string[], overlong = false): void {
  const id = (row[cols.plan] ?? "").trim();
  const sub = (row[cols.subtype] ?? "").trim() || (cols.roomtype >= 0 ? (row[cols.roomtype] ?? "").trim() : "");
  const list = plans.get(id);
  const entry: SourceRow = {
    type: (row[cols.type] ?? "").trim().toLowerCase(),
    subtype: sub.toUpperCase().replaceAll(" ", "_"),
    wkt: row[cols.geom] ?? "",
    ...(overlong ? { overlong: true } : {}),
  };
  if (list) list.push(entry);
  else plans.set(id, [entry]);
}

// ---------------------------------------------------------------------------
// WKT
// ---------------------------------------------------------------------------

/** What a floor may still spend on geometry; {@link readWkt} takes from it as it reads. */
export interface WktBudget {
  polygons: number;
  vertices: number;
}

export type WktResult =
  | { polys: Pt[][][] }
  | { error: "bad_geometry" | "geometry_too_long" | "ring_too_long" | "too_many_polygons" | "too_many_vertices" };

const isSpace = (code: number): boolean => code === 32 || (code >= 9 && code <= 13);

/**
 * Parse `POLYGON` / `MULTIPOLYGON` text into polygons, each a list of rings (outer first), in
 * source units. One pass over the text; the length, the ring length and the floor's budget are
 * each checked before the work they bound.
 */
export function readWkt(text: string, budget: WktBudget): WktResult {
  if (text.length > MAX_WKT_CHARS) return { error: "geometry_too_long" };
  const n = text.length;
  let i = 0;
  const ws = (): void => {
    while (i < n && isSpace(text.charCodeAt(i))) i++;
  };
  const word = (): string => {
    const from = i;
    while (i < n) {
      const c = text.charCodeAt(i) | 32;
      if (c < 97 || c > 122) break;
      i++;
    }
    return text.slice(from, i).toUpperCase();
  };
  ws();
  const kind = word();
  if (kind !== "POLYGON" && kind !== "MULTIPOLYGON") return { error: "bad_geometry" };
  ws();
  const dim = word();
  if (dim !== "" && dim !== "Z" && dim !== "M" && dim !== "ZM") return { error: "bad_geometry" };
  ws();

  type Fail = Extract<WktResult, { error: string }>["error"];
  const state: { fail: Fail | null } = { fail: null };
  const ring = (): Pt[] | null => {
    ws();
    if (text[i] !== "(") return null;
    i++;
    const end = text.indexOf(")", i);
    if (end < 0) return null;
    const pts: Pt[] = [];
    while (i <= end) {
      let stop = text.indexOf(",", i);
      if (stop < 0 || stop > end) stop = end;
      const nums = text.slice(i, stop).trim().split(/\s+/).map(Number);
      const x = nums[0];
      const y = nums[1];
      if (x === undefined || y === undefined || !Number.isFinite(x) || !Number.isFinite(y)) return null;
      if (pts.length > MAX_RING_VERTICES) {
        state.fail = "ring_too_long";
        return null;
      }
      if (--budget.vertices < 0) {
        state.fail = "too_many_vertices";
        return null;
      }
      pts.push({ x, y });
      i = stop + 1;
    }
    return pts;
  };
  const list = <T>(item: () => T | null): T[] | null => {
    ws();
    if (text[i] !== "(") return null;
    i++;
    const out: T[] = [];
    for (;;) {
      const v = item();
      if (v === null) return null;
      out.push(v);
      ws();
      if (text[i] === ",") {
        i++;
        continue;
      }
      if (text[i] === ")") {
        i++;
        return out;
      }
      return null;
    }
  };
  const polygon = (): Pt[][] | null => {
    if (--budget.polygons < 0) {
      state.fail = "too_many_polygons";
      return null;
    }
    return list(ring);
  };
  const polys = kind === "MULTIPOLYGON" ? list(polygon) : [polygon()];
  if (state.fail !== null) return { error: state.fail };
  if (polys === null || polys.some((p) => p === null)) return { error: "bad_geometry" };
  ws();
  return i === n ? { polys: polys as Pt[][][] } : { error: "bad_geometry" };
}

/** {@link readWkt} with no floor budget: the polygons, or null for anything unreadable. */
export function parseWkt(text: string): Pt[][][] | null {
  const r = readWkt(text, { polygons: MAX_PLAN_POLYGONS, vertices: MAX_PLAN_VERTICES });
  return "polys" in r ? r.polys : null;
}

// ---------------------------------------------------------------------------
// File names
// ---------------------------------------------------------------------------

/** Names Windows keeps for devices, whatever the extension. */
const RESERVED = new Set([
  "con",
  "prn",
  "aux",
  "nul",
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [`com${n}`, `lpt${n}`]),
]);

/** A floor id reduced to the characters a file name or plan title may carry. */
export function safeName(id: string): string {
  let out = "";
  let gap = false;
  for (const ch of id) {
    const ok = (ch >= "A" && ch <= "Z") || (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "-";
    // A dot is kept only inside a name, so no name is `..` or starts hidden.
    const dot = ch === "." && out !== "" && !gap && !out.endsWith(".");
    if (ok || dot || ch === "_") {
      if (gap && out !== "") out += "_";
      gap = false;
      out += ch;
      if (out.length >= 56) break;
    } else gap = true;
  }
  while (out.endsWith(".")) out = out.slice(0, -1);
  if (out === "") return "unnamed";
  return RESERVED.has(out.toLowerCase().split(".")[0] ?? "") ? `floor_${out}` : out;
}

/**
 * One file name (no extension) per floor id, in the order given. Two ids that reduce to the same
 * name, or to names that differ only in letter case (one file on Windows and macOS), get `-2`,
 * `-3`, … in that order, so no floor overwrites another. The caller records the mapping.
 */
export function fileNames(ids: readonly string[]): Map<string, string> {
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const id of ids) {
    if (out.has(id)) continue;
    const base = safeName(id);
    let name = base;
    for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base}-${n}`;
    taken.add(name.toLowerCase());
    out.set(id, name);
  }
  return out;
}
