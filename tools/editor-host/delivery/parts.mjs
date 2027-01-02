// AF128. What is known of each door, part by part: the opening, frame, leaf, hinge, handle and floor level, and
// for each figure who says so. Nothing is written.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, doorSwing } from "@chanmeng666/archlang";
import { doorWidths } from "../../door-widths/check.mjs";
import {
  cite,
  commandLine,
  exact,
  fail,
  length,
  MAX_TEXT,
  onlyKeys,
  planFile,
  readPlan,
  readRecords,
  recordFiles,
  revisions,
  round,
  runCommand,
  supplied,
  text,
} from "./evidence.mjs";

const MAX_DOORS = 200;
const EDGES = ["north", "south", "west", "east"];
const COMMON = ["id", "part", "level", "door", "fits", "revisions", "basis", "method"];

const mm = (value, what) => length(value, what);
const position = (value, what) => length(value, what, () => true);
const angle = (value, what) => length(value, what, (n) => n > 0 && n <= 180);
const count = (value, what) => length(value, what, (n) => Number.isSafeInteger(n) && n > 0);
const edge = (value, what) => (EDGES.includes(value) ? value : fail(`${what} must be one of ${EDGES.join(", ")}`));

/** What a record of each part may say. A figure left out is a gap in the table, never a zero. */
const PARTS = {
  frame: { zero: edge, near_mm: position, far_mm: position, stop_mm: position, inside_mm: mm },
  leaf: { zero: edge, angle_deg: angle, face_mm: position, thickness_mm: mm, width_mm: mm },
  hinge: { edge, model: text, count },
  handle: { zero: edge, reference: text, projection_mm: mm, outermost_mm: position, height_mm: position, model: text },
  floor: { reference: text, cut_mm: position, structure_mm: position, threshold_mm: position, absolute_mm: position },
};
// `zero` says where a position starts from. It goes with the row it belongs to and has none of its own.
const ROWS = {
  frame: ["near_mm", "far_mm", "outside_mm", "stop_mm", "inside_mm"],
  leaf: ["angle_deg", "face_mm", "thickness_mm", "width_mm"],
  hinge: ["edge", "model", "count"],
  handle: ["projection_mm", "outermost_mm", "height_mm", "model"],
  floor: ["reference", "cut_mm", "structure_mm", "threshold_mm", "absolute_mm"],
};
const AT_ZERO = ["near_mm", "far_mm", "stop_mm", "face_mm", "outermost_mm"];

function readPart({ at, value }) {
  const what = cite(at);
  if (!Object.hasOwn(PARTS, value.part)) fail(`${what} has no part this example knows`);
  const fields = PARTS[value.part];
  onlyKeys(value, [...COMMON, ...Object.keys(fields)], what);
  onlyKeys(value.fits, ["nominal_mm", "swing_into", "host"], `${what} fits`);
  if (!Number.isSafeInteger(value.level)) fail(`${what} needs a level`);
  if (value.basis !== "supplied" && value.basis !== "assumed") fail(`${what} needs a basis, supplied or assumed`);
  const listed = value.revisions;
  if (listed !== undefined && (!Array.isArray(listed) || !listed.length || listed.length > 64))
    fail(`${what} revisions must be a list of 1 to 64`);
  const record = {
    at,
    id: text(value.id, `${what} id`),
    part: value.part,
    level: value.level,
    door: text(value.door, `${what} door`),
    revisions: listed?.map((r) => text(r, `${what} revisions`)),
    basis: value.basis,
    method: text(value.method, `${what} method`),
    fits: {
      nominal_mm: mm(value.fits.nominal_mm, `${what} fits.nominal_mm`),
      swing_into: text(value.fits.swing_into, `${what} fits.swing_into`),
      host: text(value.fits.host, `${what} fits.host`),
    },
    values: {},
  };
  for (const [key, read] of Object.entries(fields)) {
    if (value[key] !== undefined) record.values[key] = read(value[key], `${what} ${key}`);
  }
  if (record.values.zero === undefined && AT_ZERO.some((key) => record.values[key] !== undefined))
    fail(`${what} gives a position and not the edge it starts from (zero)`);
  if (record.values.height_mm !== undefined && record.values.reference === undefined)
    fail(`${what} gives a height and not the level it starts from (reference)`);
  if (value.part === "floor" && record.values.reference === undefined) fail(`${what} needs a reference`);
  return record;
}

function inside(polygon, p) {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [a, b] = [polygon[i], polygon[j]];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) hit = !hit;
  }
  return hit;
}

/** The opening as drawn. Its two ends run north to south or west to east, whichever way the wall was written. */
function drawnDoor(door, edgeRow, rooms) {
  // `records` says why no record can be matched to this door, if none can.
  const out = { host: null, swing_into: null, ends: null, hinge: null, why: {}, records: null };
  const { host, at, width } = door;
  if (!host) {
    const why = "resolvePlan() names no host wall for this door";
    return { ...out, records: why, why: { host: why, swing_into: why, ends: why, hinge: why } };
  }
  out.host = host.wallId;
  if (host.arc) {
    const why = "the wall is curved, and this example reads straight walls";
    return { ...out, records: why, why: { swing_into: why, ends: why, hinge: why } };
  }
  const span = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
  let [ux, uy] = [(host.b.x - host.a.x) / span, (host.b.y - host.a.y) / span];
  const upright = Math.abs(ux) < 1e-9;
  const level = Math.abs(uy) < 1e-9;
  if (upright ? uy < 0 : ux < 0) [ux, uy] = [-ux, -uy];
  const end = (side) => ({ x: round(at.x + (side * ux * width) / 2), y: round(at.y + (side * uy * width) / 2) });
  if (!upright && !level)
    out.records = "the wall is slanted, and a record can only start from a north, south, west or east edge";
  const names = upright ? ["north", "south"] : level ? ["west", "east"] : ["first", "second"];
  out.ends = [
    { name: names[0], at: end(-1) },
    { name: names[1], at: end(1) },
  ];
  const swing = doorSwing(door);
  if (!swing) {
    const why = "this kind of door does not swing on one hinge";
    return { ...out, why: { swing_into: why, hinge: why } };
  }
  const near = (p) => Math.hypot(p.x - swing.hinge.x, p.y - swing.hinge.y);
  out.hinge = (near(out.ends[0].at) < near(out.ends[1].at) ? out.ends[0] : out.ends[1]).name;
  // Just past the wall's face on the side the drawn leaf opens to, in the middle of the doorway.
  const reach = (host.thickness / 2 + 10) / swing.radius;
  const probe = {
    x: at.x + (swing.leafEnd.x - swing.hinge.x) * reach,
    y: at.y + (swing.leafEnd.y - swing.hinge.y) * reach,
  };
  const joined = edgeRow && !edgeRow.ambiguous ? edgeRow.between.map((id) => rooms.get(id)).filter(Boolean) : [];
  const hit = joined.filter((room) => room.floor_polygon && inside(room.floor_polygon, probe));
  if (hit.length === 1) out.swing_into = hit[0].id;
  else if (!hit.length && edgeRow?.exterior && joined.length === 1 && joined[0].floor_polygon)
    out.swing_into = "outside";
  else out.why.swing_into = "describe() does not settle which room the drawn leaf opens into";
  return out;
}

// The resolved width is the written one only where the statement says that very number.
function isWritten(statement, width) {
  const hit = /\bwidth\s+(\d+(?:\.\d+)?)(?![\w.]|\s*[-+*/%])/.exec(statement);
  return hit !== null && Number(hit[1]) === width;
}

/** Each part's own rows for one door, with the records that fit it and everything that stops a conclusion. */
function doorTable({ door, level, partner, drawn, place, statement, records, revision, problem, claims }) {
  const rows = [];
  const own = Object.fromEntries(records.map((r) => [r.part, r]));
  const source = place(door.span);
  const key = { level, instance: door._instance ?? null, door: door.id };
  const add = (part, field, value, more) => {
    const unit = field.endsWith("_mm") || field.endsWith("_at") ? "mm" : field.endsWith("_deg") ? "degree" : null;
    const row = { ...key, part, part_id: own[part]?.id ?? null, field, value, unit, applies_to: revision.id };
    const said = claims.get(JSON.stringify([level, door.id, part, field]));
    rows.push({ ...row, ...more, ...(said && value === null ? { claims: said } : {}) });
  };
  const unknown = (part, field, reason) =>
    add(part, field, null, { basis: "unknown", assumed: false, method: null, sources: [], reason });
  const computed = (part, field, value, method, from, more = {}) =>
    add(part, field, value, {
      ...more,
      basis: "computed",
      assumed: from.some((r) => r.basis === "assumed"),
      method,
      sources: from.map((r) => r.at ?? r),
    });
  const read = (field, value, why, method) =>
    value === null ? unknown("opening", field, why) : computed("opening", field, value, method, [source]);

  const written = isWritten(statement, door.width);
  add("opening", "nominal_mm", door.width, {
    basis: written ? "written" : "computed",
    assumed: false,
    method: written ? "Width in the door's own line" : "Width as the compiler worked it out",
    sources: [source],
  });
  read("host", drawn.host, drawn.why.host, "Wall that resolvePlan() stands the door in");
  read("swing_into", drawn.swing_into, drawn.why.swing_into, "Room on the side the drawn leaf opens to");
  read("centre_at", { x: round(door.at.x), y: round(door.at.y) }, null, "On the wall's centreline, x east and y south");
  for (const i of [0, 1]) {
    const end = drawn.ends?.[i];
    const method = "Centre of the opening and half its width each way, along the wall";
    read(`${end?.name ?? ["first", "second"][i]}_edge_at`, end?.at ?? null, drawn.why.ends, method);
  }
  read("drawn_hinge", drawn.hinge, drawn.why.hinge, "Edge the plan's symbol hangs the leaf on, not a measured hinge");
  if (partner) computed("opening", "pair_with", partner, "Other leaf of the same doorway", [source]);
  unknown("opening", "rough_mm", "the plan gives a nominal width, not the hole left for the frame");

  // Positions may be combined only from one zero, and heights only from one level.
  const { frame, leaf, hinge, handle, floor } = own;
  const blocked = {};
  const stop = (code, parts, detail, fields) => {
    problem(code, key, parts, detail);
    for (const field of fields) blocked[field] ??= detail;
  };
  const READINGS = ["at_stop_mm", "at_handle_mm"];
  const alongWall = [frame, leaf, handle].filter((r) => r?.values.zero);
  const zeros = new Set(alongWall.map((r) => r.values.zero));
  if (zeros.size > 1) {
    const says = alongWall.map((r) => `${r.part} from the ${r.values.zero} edge`).join(", ");
    stop("basis-conflict", alongWall, `positions start from different edges: ${says}`, [...READINGS, "outermost_mm"]);
  }
  if (hinge?.values.edge && hinge.values.edge !== drawn.hinge) {
    const detail = `the hinge line says ${hinge.values.edge} and the plan hangs the leaf on the ${drawn.hinge} edge`;
    claims.set(JSON.stringify([level, door.id, "hinge", "edge"]), [
      { value: hinge.values.edge, source: hinge.at },
      { value: drawn.hinge, source },
    ]);
    stop("hinge-conflict", [hinge], detail, [...READINGS, "edge"]);
  }
  if (handle?.values.reference && floor && handle.values.reference !== floor.values.reference) {
    const detail = `heights start from different levels: handle from ${handle.values.reference}, section from ${floor.values.reference}`;
    claims.set(JSON.stringify([level, door.id, "handle", "height_mm"]), [
      { value: handle.values.height_mm ?? null, reference: handle.values.reference, source: handle.at },
    ]);
    stop("height-basis-conflict", [handle, floor], detail, ["at_handle_mm", "height_mm"]);
  } else if (
    handle?.values.height_mm !== undefined &&
    floor?.values.cut_mm !== undefined &&
    handle.values.height_mm !== floor.values.cut_mm
  ) {
    const detail = `the section is cut at ${floor.values.cut_mm} mm and the handle is at ${handle.values.height_mm} mm`;
    stop("cut-misses-handle", [handle, floor], detail, ["at_handle_mm"]);
  }

  const near = frame?.values.near_mm;
  const far = frame?.values.far_mm;
  const face = leaf?.values.face_mm;
  const latch = frame?.values.stop_mm;
  const onWall = [near, latch, face, far].filter((n) => n !== undefined);
  const wrong =
    onWall.some((n) => n < 0 || n > door.width) ||
    (near !== undefined && far !== undefined && near >= far) ||
    (latch !== undefined && ((near !== undefined && latch < near) || (far !== undefined && latch > far)));
  if (wrong)
    stop(
      "does-not-fit",
      [frame, leaf].filter(Boolean),
      `a position lies outside the frame or the ${door.width} mm opening`,
      [...READINGS, "outside_mm", "outermost_mm"],
    );
  else if (!zeros.size || zeros.size > 1 || face === undefined || latch === undefined) {
    // Nothing to compare yet. Each reading names its own gap below.
  } else {
    // The open leaf stands on the hinge side of the stop.
    const fromHinge = (n) => (leaf.values.zero === drawn.hinge ? n : door.width - n);
    if (fromHinge(face) >= fromHinge(latch))
      stop("does-not-fit", [frame, leaf], "the open leaf is not on the hinge side of the stop", [
        ...READINGS,
        "outermost_mm",
      ]);
  }

  // Two widths say nothing about positions, so the readings stand when one of them cannot be right.
  const wide = (record, field, limit, what) => {
    if (record?.values[field] > limit)
      stop("does-not-fit", [record], `${field} is ${record.values[field]} mm and ${what} is ${round(limit)} mm`, [
        field,
      ]);
  };
  const outside = !wrong && near !== undefined && far !== undefined ? far - near : door.width;
  wide(frame, "inside_mm", outside, outside === door.width ? "the opening" : "the frame outside");
  wide(leaf, "width_mm", door.width, "the opening");

  // The outermost point follows from the leaf's face and the handle. Where both are supplied they have to agree.
  const given = handle?.values.outermost_mm;
  const out = handle?.values.projection_mm;
  let outermost = given;
  let from = [handle];
  if (!blocked.outermost_mm && face !== undefined && latch !== undefined && handle) {
    // Square to an open leaf is along the wall at 90 degrees only.
    const square = leaf.values.angle_deg === 90 && out !== undefined;
    const worked = square ? exact(face + Math.sign(latch - face) * out) : undefined;
    if (given === undefined) [outermost, from] = [worked, [leaf, handle, frame]];
    else if (worked !== undefined && round(worked) !== round(given)) {
      const detail = `${out} mm from the leaf's face is ${worked} mm and the line gives ${given} mm`;
      claims.set(JSON.stringify([level, door.id, "handle", "outermost_mm"]), [
        { value: given, source: handle.at },
        { value: worked, source: handle.at },
      ]);
      stop("handle-conflict", [leaf, handle], detail, ["at_handle_mm", "outermost_mm"]);
    }
    if (outermost !== undefined && !blocked.outermost_mm && (outermost - face) * (outermost - latch) > 0)
      stop("does-not-fit", [leaf, handle, frame], "the handle is not between the leaf's face and the stop", [
        "at_handle_mm",
        "outermost_mm",
      ]);
  }

  for (const [part, fields] of Object.entries(ROWS)) {
    const record = own[part];
    for (const field of fields) {
      const none = record ? `${cite(record.at)} does not say` : `no ${part} record fits this door`;
      const value = record?.values[field];
      if (blocked[field] && (value !== undefined || field === "outermost_mm" || field === "outside_mm"))
        unknown(part, field, blocked[field]);
      else if (field === "outside_mm") {
        if (near === undefined || far === undefined) unknown(part, field, record ? "needs both outer edges" : none);
        else computed(part, field, round(far - near), "Outer edge to outer edge, along the wall", [frame]);
      } else if (field === "outermost_mm" && given === undefined) {
        const gap = handle ? "needs the handle's projection, the stop, and the leaf's face at 90 degrees" : none;
        if (outermost === undefined) unknown(part, field, gap);
        else
          computed(
            part,
            field,
            outermost,
            `From the ${leaf.values.zero} edge, the leaf's face and the projection`,
            from,
            { zero: leaf.values.zero },
          );
      } else if (value === undefined) unknown(part, field, none);
      else {
        const start = AT_ZERO.includes(field) ? `, from the ${record.values.zero} edge` : "";
        const above = field === "height_mm" ? `, above ${record.values.reference}` : "";
        const more = { basis: record.basis, assumed: record.basis === "assumed", sources: [record.at] };
        // The edge a position starts from is also a field of its own, so that nobody has to read it in a sentence.
        const zero = AT_ZERO.includes(field) ? { zero: record.values.zero } : {};
        add(part, field, value, { ...more, ...zero, method: `${record.method}${start}${above}` });
      }
    }
  }

  // AF106 works the readings out from what is left. Only positions that agree are handed to it.
  const section = { level, id: door.id, nominal_mm: door.width, source: "delivery/parts.mjs" };
  if (face !== undefined && !blocked.at_stop_mm) {
    section.datum = `${leaf.values.zero} edge`;
    if (leaf.values.angle_deg !== undefined) section.angle_deg = leaf.values.angle_deg;
    if (face !== undefined) section.leaf_face = { at_mm: face, surface: "open leaf" };
    if (latch !== undefined) section.stop = { at_mm: latch, surface: "stop" };
    if (outermost !== undefined && !blocked.at_handle_mm && !blocked.outermost_mm)
      section.handle = { at_mm: outermost, surface: "handle" };
  }
  const finish = (row) => {
    const estimate = "Plan estimate of describe(), not a measured width";
    if (row) computed("reading", "estimate_mm", row.estimate_mm, estimate, [source]);
    else unknown("reading", "estimate_mm", "describe() lists no doorway for this door");
    for (const [field, records, method] of [
      ["at_stop_mm", [leaf, frame], "Open leaf's face to the stop, along the wall"],
      ["at_handle_mm", [leaf, handle, frame], "Handle's outermost point to the stop, along the wall"],
    ]) {
      const value = row?.section[field] ?? null;
      const why =
        blocked[field] ?? (records.every(Boolean) ? row?.missing[field] : "needs the frame, leaf and handle records");
      if (value !== null) computed("reading", field, value, `${method}, at ${row.section.angle_deg} degrees`, records);
      else if (blocked[field]) unknown("reading", field, blocked[field]);
      else
        unknown(
          "reading",
          field,
          field === "at_stop_mm" && !(leaf && frame) ? "needs the frame and leaf records" : why,
        );
    }
    return rows;
  };
  return { section: section.datum ? section : null, finish };
}

/** Every door of one revision, one table each. `evidence` is a list of { file, version, text }. */
export function doorParts(revision, evidence = []) {
  const plan = readPlan(revision);
  const { documents, records: lines } = readRecords(evidence);
  const records = lines.map(readPart);
  const facts = describe(plan.source);
  if (!facts.ok) fail(`Revision ${plan.revision.id} cannot be described`);
  const floors = new Map((facts.levels ?? [{ ...facts, level: 1 }]).map((l) => [l.level, l]));

  const doors = new Map();
  for (const { level, ir } of plan.storeys) {
    const floor = floors.get(level);
    const edges = new Map();
    for (const row of floor.access.edges) for (const id of row.leaves ?? [row.doorId]) edges.set(id, row);
    const rooms = new Map(floor.rooms.map((room) => [room.id, room]));
    for (const door of ir.elements) {
      if (door.kind !== "door") continue;
      if (doors.size >= MAX_DOORS) fail(`The plan has over ${MAX_DOORS} doors`);
      if (door.id.length > MAX_TEXT) fail(`A door id on level ${level} is over ${MAX_TEXT} characters`);
      const partner = edges.get(door.id)?.leaves?.find((id) => id !== door.id);
      doors.set(JSON.stringify([level, door.id]), {
        level,
        door,
        partner,
        drawn: drawnDoor(door, edges.get(door.id), rooms),
        fit: [],
      });
    }
  }

  const problems = [];
  const problem = (code, { level, door }, found, detail) =>
    problems.push({ code, level, door, parts: found.map((r) => r.part), lines: found.map((r) => cite(r.at)), detail });
  const claims = new Map();
  const group = (key) => {
    const groups = new Map();
    for (const r of records) {
      const k = key(r);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(r);
    }
    return [...groups.values()].filter((g) => g.length > 1);
  };
  // Nobody here can say which of two records is the right one, so neither is used and both stay on view.
  const twice = new Set();
  const keep = (found) => {
    for (const r of found) {
      twice.add(r);
      for (const [field, value] of Object.entries(r.values)) {
        const at = JSON.stringify([r.level, r.door, r.part, field]);
        const said = claims.get(at) ?? [];
        if (!said.some((c) => c.source === r.at)) claims.set(at, [...said, { value, source: r.at }]);
      }
    }
  };
  for (const found of group((r) => r.id)) {
    const whose = found.slice(0, 8).map((r) => `${r.door} ${r.part}`);
    problem(
      "part-id-twice",
      found[0],
      found,
      `${found.length} records carry the part id ${found[0].id}: ${whose.join(", ")}`,
    );
    keep(found);
  }
  for (const found of group((r) => JSON.stringify([r.level, r.door, r.part]))) {
    problem("part-twice", found[0], found, `${found.length} ${found[0].part} records name this door`);
    keep(found);
  }
  for (const r of records) {
    if (twice.has(r)) continue;
    const entry = doors.get(JSON.stringify([r.level, r.door]));
    const refuse = (code, detail) => problem(code, r, [r], detail);
    if (!entry) {
      refuse("no-such-door", `revision ${plan.revision.id} has no such door on level ${r.level}`);
      continue;
    }
    const { door, drawn, partner } = entry;
    if (!door._idAuthored)
      refuse("generated-id", "the plan gives this door no id of its own, so nothing ties a record to it");
    else if (partner || (door.doorKind ?? "hinged") !== "hinged")
      refuse("not-one-leaf", "only a door of one hinged leaf has these parts");
    else if (r.revisions && !r.revisions.includes(plan.revision.id))
      refuse("other-revision", `the record is for ${r.revisions.slice(0, 8).join(", ")}`);
    else if (drawn.records) refuse("unsupported-wall", drawn.records);
    else {
      const is = { nominal_mm: round(door.width), swing_into: drawn.swing_into, host: drawn.host };
      const off = Object.keys(is).filter(
        (key) => is[key] !== (key === "nominal_mm" ? round(r.fits[key]) : r.fits[key]),
      );
      const zero = r.values.zero;
      if (off.length)
        refuse(
          "other-door",
          off.map((key) => `${key} is ${r.fits[key]} in the record and ${is[key] ?? "unknown"} in the plan`).join("; "),
        );
      else if (zero && !drawn.ends?.some((end) => end.name === zero))
        refuse("basis-not-on-wall", `the opening has no ${zero} edge`);
      else entry.fit.push(r);
    }
  }

  const tables = [...doors.values()].map(({ level, door, partner, drawn, fit }) => {
    const statement = plan.source.slice(door.span.start, door.span.end);
    const shared = { place: plan.place, revision: plan.revision, problem, claims };
    return { level, id: door.id, ...doorTable({ door, level, partner, drawn, statement, records: fit, ...shared }) };
  });
  const sections = tables.map((t) => t.section).filter(Boolean);
  const widths = doorWidths(plan.source, { sections });
  const rows = new Map();
  for (const { level, doorways } of widths.storeys)
    for (const row of doorways) for (const id of row.leaf_ids ?? [row.id]) rows.set(JSON.stringify([level, id]), row);
  return {
    revision: plan.revision,
    evidence: documents,
    doors: tables.map(({ level, id, finish }) => ({
      level,
      door: id,
      rows: finish(rows.get(JSON.stringify([level, id]))),
    })),
    problems,
  };
}

const shown = (v) => (v !== null && typeof v === "object" ? `(${v.x}, ${v.y})` : String(v));
const units = { mm: " mm", degree: " degrees" };
const from = (at) => `${at.file} v${at.version} line ${at.line}`;

/** The same table for a person. Every unknown says why, and every figure says where it stands. */
export function toText(report) {
  const lines = [`Revision ${report.revision.id}, ${report.revision.file}`];
  for (const { level, door, rows } of report.doors) {
    lines.push("", `Door ${door}, level ${level}`);
    for (const r of rows) {
      const name = `${r.part}.${r.field.replace(/_(mm|at|deg)$/, "")}`.padEnd(20);
      if (r.value === null) lines.push(`  ${name} unknown: ${r.reason}`);
      else {
        const basis = r.basis === "computed" && r.assumed ? "computed from assumed figures" : r.basis;
        const said = r.sources.map(from).join(" and ");
        lines.push(`  ${name} ${shown(r.value)}${units[r.unit] ?? ""} [${basis}] ${r.method}. ${said}`);
      }
      for (const c of r.claims ?? [])
        lines.push(`  ${"".padEnd(20)}   says ${shown(c.value)}${units[r.unit] ?? ""}: ${from(c.source)}`);
    }
  }
  if (report.problems.length) lines.push("", "To settle first");
  for (const p of report.problems)
    lines.push(`  ${p.code}: ${p.door} ${p.parts.join(" and ")}, ${p.detail} (${p.lines.join(", ")})`);
  return lines.join("\n");
}

/** The example's evidence. It belongs to the 1049 mm inner door alone. */
export const exampleEvidence = () => [supplied("inside-node.jsonl"), supplied("inside-hardware.jsonl")];

const USAGE = `Usage: node parts.mjs [A|B|C] [--json]
       node parts.mjs plan.arch [records.jsonl ...] [--revision name] [--json]`;

/** The example by its letter, or a plan of your own with its records. Code 1 means there is something to settle. */
export function main(args) {
  const { files, options } = commandLine(args, { "--json": "flag", "--revision": "one" }, USAGE);
  const [name = "B", ...rest] = files;
  let report;
  if (/\.arch$/i.test(name)) report = doorParts(planFile(name, options["--revision"]), recordFiles(rest));
  else if (rest.length || options["--revision"] !== undefined || !Object.hasOwn(revisions, name)) fail(USAGE);
  else report = doorParts(revisions[name], exampleEvidence());
  const output = options["--json"] ? JSON.stringify(report, null, 2) : toText(report);
  return { output, code: report.problems.length ? 1 : 0 };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runCommand(main);
