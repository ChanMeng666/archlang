// AF106. One row per doorway from describe(), with the estimate and a supplied section kept apart.
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, diagnosticValues, lint } from "@chanmeng666/archlang";

const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_TEXT = 256;
const MAX_SAME = 16;
const MAX_CHECKS = 16;
const POINTS = ["leaf_face", "stop", "handle"];
const FIELDS = ["level", "id", "nominal_mm", "angle_deg", "datum", ...POINTS, "source"];

const NO_SECTION = "no section supplied for this door";
const NO_LEAF = "no leaf to open, and the finished width between linings is not in describe()";

// Panels drawn per kind (docs/language-reference.md, door kinds). `slide both` makes two of a barn or pocket door
// and four of a glazed_sliding one.
const PANELS = { hinged: 1, barn: 1, pocket: 1, garage: 1, double: 2, sliding: 2, bifold: 2, glazed_sliding: 2 };
// Documented for `edges[].estimatedClearWidth`: these are measured on one of their two equal leaves.
const ONE_LEAF = ["double", "sliding", "glazed_sliding"];

// Only these leaves turn. A panel that slides, folds or lifts has no opening angle to read.
const SWINGS = ["hinged", "double"];
const NO_ANGLE = "this kind of door does not swing open";

const round = (n) => Math.round(n * 1000) / 1000;
const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function fail(message) {
  throw new RangeError(message);
}

function onlyKeys(row, allowed, what) {
  if (!isObject(row)) fail(`${what} must be an object`);
  const extra = Object.keys(row).find((k) => !allowed.includes(k));
  if (extra !== undefined) fail(`${what} has an unknown key ${JSON.stringify(extra.slice(0, 40))}`);
}

// A field may be left out, which is a gap to report. One that is written has to make sense.
function text(value, what) {
  if (value === undefined) return null;
  if (typeof value !== "string" || !value.trim() || value.length > MAX_TEXT || /\p{C}/u.test(value)) {
    fail(`${what} must be 1 to ${MAX_TEXT} printable characters`);
  }
  return value;
}

function number(value, what, ok) {
  if (value === undefined) return null;
  if (!Number.isFinite(value) || Math.abs(value) > 1e6 || !ok(value)) fail(`${what} is out of range`);
  return value;
}

function readSection(raw, i) {
  const what = `sections[${i}]`;
  onlyKeys(raw, FIELDS, what);
  if (!Number.isSafeInteger(raw.level) || typeof raw.id !== "string") fail(`${what} needs a level and a door id`);
  const section = {
    level: raw.level,
    id: raw.id,
    nominal_mm: number(raw.nominal_mm, `${what}.nominal_mm`, (n) => n > 0),
    angle_deg: number(raw.angle_deg, `${what}.angle_deg`, (n) => n > 0 && n <= 180),
    datum: text(raw.datum, `${what}.datum`),
    source: text(raw.source, `${what}.source`),
  };
  for (const key of POINTS) {
    section[key] = null;
    if (raw[key] === undefined) continue;
    onlyKeys(raw[key], ["at_mm", "surface"], `${what}.${key}`);
    const at_mm = number(raw[key].at_mm, `${what}.${key}.at_mm`, () => true);
    const surface = text(raw[key].surface, `${what}.${key}.surface`);
    if (at_mm === null || surface === null) fail(`${what}.${key} needs at_mm and surface`);
    section[key] = { at_mm, surface };
  }
  return section;
}

/** The supplied section as readings. A reading needs its datum, its source and both its surfaces, and its angle
 *  where the leaf swings. */
function measure(section, drawn, missing, swings = false) {
  const out = { angle_deg: null, datum: null, leaf_face: null, stop: null, handle: null };
  const readings = { at_stop_mm: null, at_handle_mm: null, source: null };
  const all = { ...out, ...readings };
  const none = (why) => {
    for (const key of Object.keys(all)) missing[key] ??= why;
    return all;
  };
  if (!swings) missing.angle_deg ??= NO_ANGLE;
  if (!section) return none(NO_SECTION);
  if (!swings && section.angle_deg !== null) {
    fail(`Leave angle_deg out of the section of ${section.id}, since ${NO_ANGLE}`);
  }
  if (section.nominal_mm === null) return none("the section does not say which drawn width it is for (nominal_mm)");
  if (round(section.nominal_mm) !== round(drawn)) {
    return none(`the section is for a ${section.nominal_mm} mm door and the plan draws ${drawn} mm`);
  }
  for (const key of Object.keys(out).concat("source")) {
    all[key] = section[key];
    if (section[key] === null) missing[key] ??= "not in the section";
  }
  const { leaf_face: face, stop, handle } = section;
  const read = (field, far, needs) => {
    const always = swings ? ["angle_deg", "datum", "source"] : ["datum", "source"];
    const gaps = [...always, ...needs].filter((key) => section[key] === null);
    if (gaps.length) missing[field] = `the section leaves out ${gaps.join(", ")}`;
    else all[field] = round(Math.abs(stop.at_mm - far.at_mm));
  };
  // Every position is on one line across the doorway, so the handle stands between the leaf's face and the stop.
  if (face && stop) {
    const width = Math.abs(stop.at_mm - face.at_mm);
    if (!width || round(width) > round(drawn))
      fail(`The section of ${section.id} does not fit its ${drawn} mm doorway`);
  }
  if (face && stop && handle && (handle.at_mm - face.at_mm) * (handle.at_mm - stop.at_mm) > 0) {
    fail(`The handle of ${section.id} is not between the leaf's face and the stop`);
  }
  read("at_stop_mm", face, ["leaf_face", "stop"]);
  read("at_handle_mm", handle, ["leaf_face", "stop", "handle"]);
  return all;
}

// What the published estimate started from and what it took off, by subtraction. describe() names neither.
function estimate(edge, leafMm, missing) {
  const over = leafMm ?? edge.nominalWidth;
  const out = { estimate_mm: edge.estimatedClearWidth, estimated_over_mm: over, deduction_mm: null, deductions: null };
  let why;
  if (edge.on) why = "the door stands on a stair landing, whose flight may hold the estimate down";
  else if (edge.kind === "door" && !(edge.estimatedClearWidth > 0)) why = "the estimate stops at 0";
  if (why) {
    missing.deduction_mm = why;
    missing.deductions = why;
  } else {
    out.deduction_mm = round(over - edge.estimatedClearWidth);
    out.deductions = out.deduction_mm === 0 ? 0 : 1;
  }
  return out;
}

// With the number of panels unknown, no width can be given for the one a person passes.
function unmeasured(missing) {
  const out = { estimate_mm: null, estimated_over_mm: null, deduction_mm: null, deductions: null };
  for (const key of Object.keys(out)) missing[key] = `not measured, ${missing.leaves}`;
  return out;
}

function status(edge) {
  if (edge.ambiguous) return "ambiguous";
  if (edge.onto) return `onto ${edge.onto}`;
  return edge.closedGround === undefined ? "joins" : "closed ground";
}

/** The lint warnings about each door and opening, by level and id. What they measured comes from their fields
 *  (`diagnosticValues`), and the sentence is never read. */
function readWarnings(source) {
  const byDoor = new Map();
  for (const d of lint(source)) {
    const values = diagnosticValues(d);
    if (!values) continue;
    for (const role of ["subject", "other"]) {
      const named = values[role];
      if (named?.id === undefined || (named.kind !== "door" && named.kind !== "opening")) continue;
      const key = `${d.level ?? 1} ${named.id}`;
      if (!byDoor.has(key)) byDoor.set(key, []);
      byDoor.get(key).push({ code: d.code, role, values });
    }
  }
  return byDoor;
}

function readStorey(s, level, sections, single, warnings) {
  if (s.access.edges.length > MAX_ROWS || s.rooms.length > MAX_ROWS) fail(`Level ${level} has over ${MAX_ROWS} rows`);
  const warned = warnings();
  const doors = new Map(s.doors.map((d) => [d.id, d]));
  const openings = new Map(s.openings.map((o) => [o.id, o]));
  const rows = s.access.edges.map((edge) => {
    const missing = {};
    const about = (edge.leaves ?? [edge.doorId]).flatMap((id) => warned.get(`${level} ${id}`) ?? []);
    const checks = { checks: about.slice(0, MAX_CHECKS), checks_count: about.length };
    const row = { level, id: edge.doorId, between: edge.between, exterior: edge.exterior, status: status(edge) };
    for (const id of [edge.doorId, ...edge.between]) {
      if (id.length > MAX_TEXT) fail(`An id on level ${level} is over ${MAX_TEXT} characters`);
    }
    if (edge.kind === "opening") {
      // A wall marked `status demolish` leaves a passage under the wall's own id, listed with no opening.
      const kind = openings.has(edge.doorId) ? "opening" : "demolished wall";
      const width = { leaves: 0, leaf_mm: null, nominal_mm: edge.nominalWidth };
      missing.leaf_mm = "no leaf";
      const read = estimate(edge, null, missing);
      for (const key of ["angle_deg", "datum", ...POINTS, "at_stop_mm", "at_handle_mm", "source"]) {
        missing[key] = NO_LEAF;
      }
      return { ...row, kind, ...width, ...read, section: measure(null, 0, missing), ...checks, missing };
    }
    const ids = edge.leaves ?? [edge.doorId];
    const leaves = ids.map((id) => doors.get(id));
    const kind = leaves[0].kind ?? "hinged";
    const pair = leaves.length === 2;
    const both = leaves[0].slide === "both";
    const four = both && kind === "glazed_sliding";
    const count = four ? 4 : pair || both ? 2 : (PANELS[kind] ?? null);
    if (count === null) missing.leaves = `this script does not know the kind ${kind}`;
    let leafMm = count === 1 ? edge.nominalWidth : null;
    if (pair) leafMm = Math.max(...leaves.map((d) => d.width));
    else if (ONE_LEAF.includes(kind)) leafMm = edge.nominalWidth / 2;
    if (leafMm === null) {
      missing.leaf_mm = count === null ? missing.leaves : "the estimate reads the whole doorway, not one panel";
    }
    const read = count === null ? unmeasured(missing) : estimate(edge, leafMm, missing);
    const own = ids.filter((id) => sections.has(id));
    if (own.length > 1) fail(`Leaves ${own.join(" and ")} are one doorway. Supply one section`);
    const section = sections.get(own[0]);
    sections.delete(own[0]);
    return {
      ...row,
      ...(pair ? { leaf_ids: ids } : {}),
      kind: pair ? "pair" : kind,
      leaves: count,
      leaf_mm: leafMm,
      nominal_mm: edge.nominalWidth,
      ...read,
      section: measure(section, section && doors.get(section.id).width, missing, SWINGS.includes(kind)),
      ...checks,
      missing,
    };
  });
  const unused = sections.values().next().value;
  if (unused) fail(`Level ${level} has no door ${JSON.stringify(unused.id.slice(0, MAX_TEXT))}`);

  // A route's figure is the least estimate along it. Name a doorway only when it alone can have set the figure.
  const byWidth = new Map();
  for (const row of rows) {
    if (row.estimate_mm === null || row.status === "ambiguous" || row.status.startsWith("onto ")) continue;
    if (!byWidth.has(row.estimate_mm)) byWidth.set(row.estimate_mm, []);
    byWidth.get(row.estimate_mm).push(row.id);
  }
  const walks = new Map((s.circulation?.rooms ?? []).map((r) => [r.roomId, r.bottleneckClearWidthMm]));
  const rooms = s.access.rooms.map((room) => {
    if (room.id.length > MAX_TEXT) fail(`An id on level ${level} is over ${MAX_TEXT} characters`);
    const same = byWidth.get(room.bottleneckClearWidth) ?? [];
    const missing = {};
    const out = {
      level,
      id: room.id,
      route_narrowest_mm: room.bottleneckClearWidth,
      set_by: null,
      same_estimate: same.slice(0, MAX_SAME),
      same_estimate_count: same.length,
      walk_narrowest_mm: walks.get(room.id) ?? null,
    };
    if (out.route_narrowest_mm === null) missing.route_narrowest_mm = missing.set_by = "no route through the doorways";
    else if (!single) missing.set_by = "on a plan with levels a stair or lift may set this figure";
    else if (same.length === 1) out.set_by = same[0];
    else missing.set_by = `${same.length} doorways share this estimate`;
    if (out.walk_narrowest_mm === null) missing.walk_narrowest_mm = "no walk measured in circulation";
    return { ...out, missing };
  });
  const gaps = (name) =>
    Object.keys(s[name] ?? {})
      .filter((key) => key.endsWith("_omitted"))
      .map((key) => `${name}.${key}`);
  const omitted = [...gaps("access"), ...gaps("circulation")];
  return { level, doorways: rows, rooms, omitted };
}

/** Per-doorway readings of one self-contained plan. `supplied` is the parsed section file, if there is one. */
export function doorWidths(source, supplied) {
  if (typeof source !== "string" || Buffer.byteLength(source) > MAX_BYTES) fail("The plan is over 1 MiB");
  const s = describe(source);
  if (!s.ok) {
    return { ok: false, code: s.diagnostics.find((d) => d.severity === "error")?.code ?? null, storeys: [] };
  }
  const byLevel = new Map();
  if (supplied !== undefined) {
    onlyKeys(supplied, ["sections"], "The section file");
    if (!Array.isArray(supplied.sections) || supplied.sections.length > MAX_ROWS)
      fail(`sections must be a list of at most ${MAX_ROWS}`);
    for (const [i, raw] of supplied.sections.entries()) {
      const section = readSection(raw, i);
      if (!byLevel.has(section.level)) byLevel.set(section.level, new Map());
      const rows = byLevel.get(section.level);
      if (rows.has(section.id)) fail(`sections[${i}] repeats a door`);
      rows.set(section.id, section);
    }
  }
  const floors = s.levels ?? [{ ...s, level: 1 }];
  let warned;
  const warnings = () => (warned ??= readWarnings(source));
  const storeys = floors.map((floor) => {
    const sections = byLevel.get(floor.level) ?? new Map();
    byLevel.delete(floor.level);
    return readStorey(floor, floor.level, sections, !s.levels, warnings);
  });
  if (byLevel.size) fail(`The plan has no level ${byLevel.keys().next().value}`);
  return { ok: true, has_levels: Boolean(s.levels), storeys };
}

const mm = (value) => (value === null ? "unknown" : `${value} mm`);

/** One warning's own figures, each under the name of its field. A warning with none gives its code alone. */
function checkText({ code, values }) {
  const names = { measured_mm: "measured", limit_mm: "limit", residual_mm: "off by", overlap_mm: "overlap" };
  const parts = Object.entries(names).flatMap(([key, name]) =>
    values[key] === undefined ? [] : [`${name} ${values[key]} mm`],
  );
  return parts.length ? `${code}, ${parts.join(", ")}` : code;
}

/** The same readings for a person. Every unknown carries its reason. */
export function toText({ has_levels, storeys }) {
  // With levels a stair flight can be the narrowest, so the line does not call it a doorway.
  const narrowest = has_levels ? "narrowest on the route" : "narrowest doorway";
  const lines = [];
  for (const { level, doorways, rooms, omitted } of storeys) {
    lines.push(`Level ${level}`);
    for (const key of omitted) lines.push(`  Not fully read by describe(): ${key}`);
    for (const row of doorways) {
      const ends = row.between.map((id, i) => (i === 0 && row.exterior ? "outside" : id || "nothing"));
      const ids = row.leaf_ids ? row.leaf_ids.join(" + ") : row.id;
      const leaves = row.leaves === 1 ? "1 leaf" : `${row.leaves ?? "unknown"} leaves`;
      const note = row.status === "joins" ? "" : `, ${row.status}`;
      lines.push(`  ${ids}: ${row.kind}, ${leaves}, ${ends.join(" to ")}${note}`);
      const taken = row.deduction_mm === null ? `deduction unknown, ${row.missing.deduction_mm}` : null;
      const off = taken ?? (row.deductions ? `less ${row.deduction_mm} mm once` : "nothing taken off");
      lines.push(`    drawn width     ${mm(row.nominal_mm)}`);
      const estimated = `${mm(row.estimate_mm)} (${row.estimated_over_mm} mm, ${off})`;
      lines.push(`    plan estimate   ${row.estimate_mm === null ? row.missing.estimate_mm : estimated}`);
      const { section, missing } = row;
      const reading = (key, far) =>
        section[key] === null
          ? `unknown, ${missing[key]}`
          : `${section[key]} mm${section.angle_deg === null ? "" : ` at ${section.angle_deg} degrees`}, ${far.surface} to ${section.stop.surface}`;
      lines.push(`    at the stop     ${reading("at_stop_mm", section.leaf_face)}`);
      lines.push(`    at the handle   ${reading("at_handle_mm", section.handle)}`);
      if (section.at_stop_mm !== null) lines.push(`    section         ${section.source}, from ${section.datum}`);
      for (const check of row.checks) lines.push(`    lint            ${checkText(check)}`);
      if (row.checks_count > row.checks.length) {
        lines.push(`    lint            ${row.checks_count - row.checks.length} more`);
      }
    }
    const partly = omitted.some((key) => key.startsWith("circulation.")) ? ", not fully read" : "";
    for (const room of rooms) {
      const by = room.set_by === null ? room.missing.set_by : `set by ${room.set_by}`;
      const walk = room.walk_narrowest_mm === null ? `unknown, ${room.missing.walk_narrowest_mm}` : null;
      lines.push(`  Route to ${room.id}: ${narrowest} ${mm(room.route_narrowest_mm)}, ${by}`);
      lines.push(`    narrowest on the walk ${walk ?? mm(room.walk_narrowest_mm) + partly}`);
    }
  }
  return lines.join("\n");
}

function read(file) {
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > MAX_BYTES) fail("Expected a regular input file of at most 1 MiB");
  return readFileSync(file, "utf8");
}

export function main(args) {
  const json = args.includes("--json");
  const files = args.filter((a) => a !== "--json");
  if (files.length < 1 || files.length > 2 || files.some((a) => a.startsWith("-"))) {
    fail("Usage: node check.mjs plan.arch [section.json] [--json]");
  }
  const report = doorWidths(read(files[0]), files[1] === undefined ? undefined : JSON.parse(read(files[1])));
  return { report, output: json || !report.ok ? JSON.stringify(report, null, 2) : toText(report) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { report, output } = main(process.argv.slice(2));
    console.log(output);
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof RangeError ? error.message : "Check the input files and the section JSON");
    process.exitCode = 2;
  }
}
