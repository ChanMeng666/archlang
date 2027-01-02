// AF130. One row per quantity of a revision: room net areas, the floor through doorways, doors, windows and
// panes, each with its objects, source, working, unrounded figure and change from the parent revision.
// Run with node quantities.mjs [A|B|C] [--json]. Nothing is written.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { describe, takeoffCsv, takeoffSummary } from "@chanmeng666/archlang";
import {
  cite,
  fail,
  isObject,
  MAX_TEXT,
  onlyKeys,
  readPlan,
  readRecords,
  revisions,
  round,
  supplied,
  text,
} from "./evidence.mjs";

const MAX_OBJECTS = 1000;
const MAX_PANES = 64;
const KEYS = {
  paving: ["kind", "id", "level", "door", "laid", "depth", "basis", "method"],
  glazing: ["kind", "id", "level", "window", "panes", "basis", "method"],
};

function readAgreement({ at, value }) {
  const what = cite(at);
  if (!Object.hasOwn(KEYS, value.kind)) fail(`${what} must be a paving or a glazing record`);
  onlyKeys(value, KEYS[value.kind], what);
  if (!Number.isSafeInteger(value.level)) fail(`${what} needs a level`);
  if (value.basis !== "supplied" && value.basis !== "assumed") fail(`${what} needs a basis, supplied or assumed`);
  const record = { at, kind: value.kind, level: value.level, basis: value.basis };
  record.id = text(value.id, `${what} id`);
  record.method = text(value.method, `${what} method`);
  if (value.kind === "paving") {
    record.object = text(value.door, `${what} door`);
    if (typeof value.laid !== "boolean") fail(`${what} must say whether the floor is laid (true or false)`);
    if (value.depth !== "host wall") fail(`${what} depth must be "host wall", the only depth this example measures`);
    record.laid = value.laid;
  } else {
    record.object = text(value.window, `${what} window`);
    const { panes } = value;
    if (!Array.isArray(panes) || !panes.length || panes.length > MAX_PANES)
      fail(`${what} panes must list 1 to ${MAX_PANES} ids`);
    record.panes = panes.map((id) => text(id, `${what} panes`));
  }
  return record;
}

/** Signed area of closed rings, in mm². Holes run the other way round. An arc adds the slice beyond its chord. */
function ringArea(rings) {
  let area = 0;
  for (const ring of rings)
    for (const e of ring) {
      const { a, b } = e.t === "arc" ? e.arc : e;
      area += (a.x * b.y - b.x * a.y) / 2;
      if (e.t === "arc") area += (e.arc.r ** 2 * (e.arc.sweep - Math.sin(e.arc.sweep))) / 2;
    }
  return Math.abs(area);
}

/** Width by depth where the floor is one upright rectangle, and otherwise what was added up. */
function working(rings) {
  const [ring] = rings;
  if (
    rings.length === 1 &&
    ring.length === 4 &&
    ring.every((e) => e.t === "line" && (e.a.x === e.b.x || e.a.y === e.b.y))
  ) {
    const [xs, ys] = [ring.map((e) => e.a.x), ring.map((e) => e.a.y)];
    return `${round(Math.max(...xs) - Math.min(...xs))} × ${round(Math.max(...ys) - Math.min(...ys))}`;
  }
  const edges = rings.reduce((n, r) => n + r.length, 0);
  return `area inside ${edges} edges of net_floor_rings in ${rings.length} ring${rings.length === 1 ? "" : "s"}`;
}

const outline = (polygon) =>
  ringArea([polygon.map((a, i) => ({ t: "line", a, b: polygon[(i + 1) % polygon.length] }))]);
/** Square metres for reading. The sum and the difference are always taken from the mm² before this. */
const metres = (mm2, places) => (Math.round(mm2 / 10 ** (6 - places)) / 10 ** places || 0).toFixed(places);
const SHOWN = { mm2: (n) => `${metres(n, 4)} m²`, piece: (n) => String(n) };
/** A published figure of two decimals agrees with a measured one that rounds to it. */
const agrees = (mm2, published) => Math.abs(mm2 / 1e6 - published) <= 0.005 + 1e-9;

function takeoffRows(source) {
  const [header, ...lines] = takeoffCsv(takeoffSummary(source)).trim().split("\n");
  const columns = header.split(",").length;
  const rows = new Map();
  for (const line of lines) {
    const cells = line.split(",");
    if (cells.length === columns) rows.set(cells.slice(0, 5).join(","), Number(cells[5]));
  }
  return rows;
}

function push(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

/** The rows of one revision, before any comparison. */
function measure(revision, evidence) {
  const plan = readPlan(revision);
  const { documents, records: lines } = readRecords(evidence);
  const agreements = lines.map(readAgreement);
  const facts = describe(plan.source, { facts: ["quantities"], netFloorRings: true });
  if (!facts.ok) fail(`Revision ${plan.revision.id} cannot be described`);
  const takeoff = takeoffRows(plan.source);
  const rows = [];
  const problems = [];
  const problem = (code, level, objects, detail, from = []) =>
    problems.push({ code, level, objects, lines: from.map((r) => cite(r.at)), detail });

  // One agreement for one object. Two of them may not be added up, and nobody here can choose.
  const agreed = new Map();
  const slot = (kind, level, object) => JSON.stringify([kind, level, object]);
  const ids = new Map();
  for (const r of agreements) {
    for (const id of [r.id, ...(r.panes ?? [])]) push(ids, id, r);
    push(agreed, slot(r.kind, r.level, r.object), r);
  }
  const unusable = new Set();
  for (const [id, found] of ids) {
    if (found.length < 2) continue;
    problem("id-twice", found[0].level, [id], `${found.length} entries carry the id ${id}`, [...new Set(found)]);
    for (const r of found) unusable.add(r);
  }
  for (const found of agreed.values()) {
    const [{ kind, level, object }] = found;
    if (found.length < 2) continue;
    problem(
      `${kind}-twice`,
      level,
      [object],
      `${found.length} ${kind} records name ${object}, and it counts once`,
      found,
    );
    for (const r of found) unusable.add(r);
  }
  const used = new Set();
  const take = (kind, level, object) => {
    const found = agreed.get(slot(kind, level, object)) ?? [];
    for (const r of found) used.add(r);
    if (found.length !== 1)
      return { why: found.length ? `${found.length} ${kind} records name it` : `no ${kind} record names it` };
    return unusable.has(found[0]) ? { why: `${cite(found[0].at)} repeats an id` } : { record: found[0] };
  };

  let objects = 0;
  const floors = new Map((facts.levels ?? [{ ...facts, level: 1 }]).map((l) => [l.level, l]));
  for (const { level, ir } of plan.storeys) {
    const floor = floors.get(level);
    const prefix = facts.levels ? level : "";
    const elements = new Map(ir.elements.map((e) => [`${e.kind} ${e.id}`, e]));
    const at = (kind, id) => {
      const e = elements.get(`${kind} ${id}`);
      return e ? [plan.place(e.span)] : [];
    };
    const add = (section, name, row) => {
      const line = { no: `${level}.${section}.${name}`, level, section, revision: plan.revision.id, ...row };
      line.shown ??= line.raw === null ? null : SHOWN[line.unit](line.raw);
      if (row.takeoff) {
        const key = `${prefix},${row.takeoff}`;
        line.takeoff = { key, value: takeoff.get(key) ?? null };
        const { value } = line.takeoff;
        const ok = line.unit === "mm2" ? value !== null && agrees(line.raw, value) : value === line.raw;
        if (line.raw !== null && !ok)
          problem("takeoff-differs", level, row.objects, `${line.no} measures ${line.raw} and takeoff says ${value}`);
      }
      rows.push(line);
      return line;
    };
    const counted = { status: "counted", reason: null };
    const sum = (list) =>
      list.length && list.length <= 8 ? list.map((r) => r.raw).join(" + ") : `sum of ${list.length} rows`;

    const { quantities } = floor;
    objects += floor.rooms.length + floor.access.edges.length + floor.doors.length + floor.windows.length;
    if (objects > MAX_OBJECTS) fail(`The plan has over ${MAX_OBJECTS} rooms, doors and windows`);
    for (const list of [floor.rooms, floor.doors, floor.windows, floor.access.edges.map((e) => ({ id: e.doorId }))])
      for (const { id } of list)
        if (id.length > MAX_TEXT) fail(`An id on level ${level} is over ${MAX_TEXT} characters`);

    const net = quantities.rooms.map((room) => {
      const rings = room.net_floor_rings;
      let raw = rings ? round(ringArea(rings)) : null;
      let reason = rings ? null : `describe() gives no net floor edges (${room.net_floor_rings_omitted ?? "omitted"})`;
      if (raw !== null && !(room.area_net_m2 !== undefined && agrees(raw, room.area_net_m2))) {
        reason = `the edges give ${raw} mm² and describe() says ${room.area_net_m2 ?? "nothing"}`;
        problem("net-area-differs", level, [room.id], reason);
        raw = null;
      }
      return add("net", room.id, {
        objects: [room.id],
        unit: "mm2",
        scope: "Floor inside the wall faces. No wall, no doorway",
        working: rings ? working(rings) : null,
        raw,
        shown: room.area_net_m2 === undefined ? null : `${room.area_net_m2.toFixed(2)} m²`,
        basis: "computed",
        sources: at("room", room.id),
        field: `quantities.rooms[${room.id}].area_net_m2`,
        takeoff: `rooms,${room.id},,area_net_m2`,
        status: raw === null ? "unknown" : "counted",
        reason,
      });
    });
    const published = quantities.floor_area_net_m2;
    const open = net.filter((r) => r.raw === null);
    let whole = open.length ? null : round(net.reduce((n, r) => n + r.raw, 0));
    let why = open.length
      ? `no net area for ${open
          .slice(0, 8)
          .map((r) => r.objects[0])
          .join(", ")}`
      : null;
    if (whole !== null && !(published !== undefined && agrees(whole, published))) {
      why = `the rooms add up to ${whole} mm² and describe() says ${published ?? "nothing"}, so rooms may overlap`;
      problem("net-total-differs", level, [], why);
      whole = null;
    }
    const total = add("net-total", "floor", {
      objects: net.map((r) => r.objects[0]),
      unit: "mm2",
      scope: "The net rows of this storey",
      working: whole === null ? null : sum(net),
      raw: whole,
      shown: published === undefined ? null : `${published.toFixed(2)} m²`,
      basis: "computed",
      sources: [],
      field: "quantities.floor_area_net_m2",
      takeoff: "floor,storey,,floor_area_net_m2",
      status: whole === null ? "unknown" : "counted",
      reason: why,
    });

    const lines = floor.rooms.map((room) => {
      const raw = room.floor_polygon ? round(outline(room.floor_polygon)) : null;
      const fits = raw !== null && agrees(raw, room.area_m2);
      return add("centreline", room.id, {
        objects: [room.id],
        unit: "mm2",
        scope: "To wall centrelines, for reference. Never part of a floor total",
        working: fits ? `area inside the ${room.floor_polygon.length} corners of floor_polygon` : null,
        raw: fits ? raw : null,
        shown: `${room.area_m2.toFixed(2)} m²`,
        basis: "computed",
        sources: at("room", room.id),
        field: `rooms[${room.id}].area_m2`,
        takeoff: `rooms,${room.id},,area_centreline_m2`,
        status: "reference",
        reason: fits ? null : "describe() gives no straight outline that matches this area",
      });
    });
    const known = lines.every((r) => r.raw !== null);
    const area = known ? round(lines.reduce((n, r) => n + r.raw, 0)) : null;
    const matches = known && agrees(area, floor.totals.floor_area_m2);
    add("centreline-total", "floor", {
      objects: lines.map((r) => r.objects[0]),
      unit: "mm2",
      scope: "The centreline rows of this storey, for reference. It counts floor under the walls",
      working: matches ? sum(lines) : null,
      raw: matches ? area : null,
      shown: `${floor.totals.floor_area_m2.toFixed(2)} m²`,
      basis: "computed",
      sources: [],
      field: "totals.floor_area_m2",
      status: "reference",
      reason: matches ? null : "the rows above do not add up to this figure",
    });

    const openings = new Set(floor.openings.map((o) => o.id));
    const bands = floor.access.edges.map((edge) => {
      const ids = edge.leaves ?? [edge.doorId];
      const element = elements.get(`${edge.kind} ${ids[0]}`);
      const { host } = element ?? {};
      const row = {
        objects: [edge.doorId, ...edge.between.filter(Boolean)],
        unit: "mm2",
        scope: "Floor laid through the doorway, in no room's net area",
        working: null,
        raw: null,
        basis: "unknown",
        sources: at(edge.kind, ids[0]),
        field: `access.edges[${edge.doorId}].nominalWidth`,
      };
      const end = (more) => add("doorway", edge.doorId, { ...row, ...more });
      const { record, why } = take("paving", level, edge.doorId);
      const none = (reason) => end({ raw: 0, basis: record?.basis ?? "computed", status: "left-out", reason });
      const gap = (status, reason) => end({ status, reason });
      // A wall to be demolished leaves a passage under its own id, and the net areas already take in its strip.
      if (edge.kind === "opening" && !openings.has(edge.doorId)) {
        if (record?.laid) problem("no-doorway", level, [edge.doorId], "a demolished wall is no doorway", [record]);
        return none("the wall is demolished, and the net areas already include its strip");
      }
      // `open between` is named after its two rooms, so its id holds as long as theirs do.
      if (record && !element?._idAuthored && !element?._derived) {
        const reason = "the plan gives this doorway no id of its own, so nothing ties a record to it";
        problem("generated-id", level, [edge.doorId], reason, [record]);
        return gap("pending", reason);
      }
      if (edge.exterior) {
        if (record?.laid)
          problem("outside-door", level, [edge.doorId], "a doorway to the outside joins no two rooms", [record]);
        return none("opens to the outside, and only doorways between two rooms are read");
      }
      if (!record) return gap("pending", why);
      if (!record.laid) {
        const row = none(`${cite(record.at)} says the floor is not laid here`);
        row.sources.push(record.at);
        return row;
      }
      if (edge.ambiguous || edge.onto || edge.closedGround !== undefined || !edge.between.every(Boolean))
        return gap("unknown", "the doorway does not join two rooms for certain");
      if (!host || host.arc) return gap("unknown", host ? "the wall is curved" : "resolvePlan() names no host wall");
      return end({
        working: `${round(edge.nominalWidth)} × ${round(host.thickness)}`,
        raw: round(edge.nominalWidth * host.thickness),
        basis: "computed",
        assumed: record.basis === "assumed",
        sources: [...row.sources, record.at],
        ...counted,
      });
    });
    const laid = bands.filter((r) => r.status === "counted");
    const waiting = bands.filter((r) => r.raw === null);
    const gaps = waiting.slice(0, 8).map((r) => r.objects[0]);
    add("covered", "floor", {
      objects: [...total.objects, ...laid.map((r) => r.objects[0])],
      unit: "mm2",
      scope: "Net floor and each laid doorway once",
      working: waiting.length || whole === null ? null : sum([total, ...laid]),
      raw: waiting.length || whole === null ? null : round(laid.reduce((n, r) => n + r.raw, whole)),
      basis: waiting.length || whole === null ? "unknown" : "computed",
      sources: [],
      field: null,
      status: waiting.length || whole === null ? "pending" : "counted",
      reason:
        whole === null
          ? why
          : waiting.length
            ? `doorways not settled: ${gaps.join(", ")}${waiting.length > 8 ? " and more" : ""}`
            : null,
    });

    for (const [section, list, groups, label] of [
      ["doors", floor.doors, quantities.doors, (g) => g.kind],
      ["windows", floor.windows, quantities.windows, () => "window"],
    ]) {
      const members = new Map();
      for (const o of list) {
        const key = JSON.stringify([section === "doors" ? (o.kind ?? "hinged") : "window", Math.round(o.width)]);
        push(members, key, o.id);
      }
      for (const g of groups) {
        const found = members.get(JSON.stringify([label(g), g.width_mm])) ?? [];
        const kind = section === "doors" ? "door" : "window";
        if (found.length !== g.count)
          problem("count-differs", level, found, `${found.length} ids for ${g.count} ${label(g)} ${g.width_mm} mm`);
        add(section, `${label(g)}.${g.width_mm}`, {
          objects: found,
          unit: "piece",
          scope: `Every ${label(g) === "window" ? "window" : `${label(g)} door`} ${g.width_mm} mm wide. Parts are not counted here`,
          working: `${found.length} id${found.length === 1 ? "" : "s"}`,
          raw: found.length === g.count ? g.count : null,
          basis: "computed",
          sources: found.flatMap((id) => at(kind, id)),
          field: `quantities.${section}[${label(g)}, ${g.width_mm}].count`,
          takeoff: `${section},${label(g)},${g.width_mm},count`,
          ...(found.length === g.count ? counted : { status: "unknown", reason: "the ids and the count differ" }),
        });
      }
    }
    for (const { id } of floor.windows) {
      let { record, why } = take("glazing", level, id);
      if (record && !elements.get(`window ${id}`)?._idAuthored) {
        why = "the plan gives this window no id of its own, so nothing ties a record to it";
        problem("generated-id", level, [id], why, [record]);
        record = undefined;
      }
      add("panes", id, {
        objects: record ? [id, ...record.panes] : [id],
        unit: "piece",
        scope: `Panes of window ${id}. They are not windows`,
        working: record ? `${record.panes.length} pane ids` : null,
        raw: record ? record.panes.length : null,
        basis: record ? record.basis : "unknown",
        sources: [...at("window", id), ...(record ? [record.at] : [])],
        field: null,
        ...(record ? counted : { status: "pending", reason: why }),
      });
    }
  }
  for (const r of agreements)
    if (!used.has(r))
      problem(
        "no-such-object",
        r.level,
        [r.object],
        `revision ${plan.revision.id} has no such ${r.kind === "paving" ? "doorway" : "window"} on level ${r.level}`,
        [r],
      );
  const listed = agreements.map(({ at: source, panes = null, laid = null, ...r }) => ({ ...r, panes, laid, source }));
  return { revision: plan.revision, evidence: documents, agreements: listed, rows, problems };
}

/** The table of `revision`. `parent` is { revision, evidence }, and adds to each row what changed since. */
export function quantityTable(revision, evidence = [], parent = null) {
  const now = measure(revision, evidence);
  if (parent !== null) onlyKeys(parent, ["revision", "evidence"], "The parent");
  const was = parent && measure(parent.revision, parent.evidence ?? []);
  const report = { ...now, parent: was && { revision: was.revision, evidence: was.evidence, problems: was.problems } };
  if (was) {
    const before = new Map(was.rows.map((r) => [r.no, r]));
    const id = was.revision.id;
    for (const row of report.rows) {
      const old = before.get(row.no);
      before.delete(row.no);
      // A size nobody had before was there no times. A room nobody had before has no earlier area.
      const raw = old ? old.raw : row.unit === "piece" && row.section !== "panes" ? 0 : null;
      row.before = { revision: id, raw, shown: old?.shown ?? (raw === null ? null : SHOWN[row.unit](raw)) };
      row.change = raw === null || row.raw === null ? null : round(row.raw - raw);
      row.change_reason = row.change !== null ? null : old ? "not known in both revisions" : `no such row in ${id}`;
    }
    for (const old of before.values()) {
      const none = old.unit === "piece" && old.section !== "panes" ? 0 : null;
      const reason = `no such row in ${now.revision.id}`;
      report.rows.push({
        ...old,
        revision: now.revision.id,
        objects: [],
        raw: none,
        shown: none === null ? null : SHOWN[old.unit](none),
        working: null,
        sources: [],
        takeoff: undefined,
        status: "gone",
        reason,
        before: { revision: id, raw: old.raw, shown: old.shown, objects: old.objects },
        change: none === null || old.raw === null ? null : -old.raw,
        change_reason: none === null ? reason : null,
      });
    }
    for (const row of report.rows) row.change_shown = row.change === null ? null : signed(row);
  }
  report.to_check = report.rows
    .filter((r) => r.status === "pending" || r.status === "unknown")
    .map((r) => ({ no: r.no, objects: r.objects, needs: r.reason }));
  return JSON.parse(JSON.stringify(report));
}

const signed = ({ change, unit }) => (change > 0 ? `+${SHOWN[unit](change)}` : SHOWN[unit](change).replace("-", "−"));
const clip = (v) => String(JSON.stringify(v)).slice(0, 80);

/** Check a table somebody sent against the plan and the records, which the checker holds separately. */
export function checkTable(sent, revision, evidence = [], parent = null) {
  const own = quantityTable(revision, evidence, parent);
  const found = [];
  const say = (code, no, field, want, got) => found.push({ code, no, field, expected: want, found: clip(got) });
  const rows = isObject(sent) && Array.isArray(sent.rows) ? sent.rows : fail("The table has no rows");
  if (rows.length > 2 * own.rows.length + 100) fail("The table has far more rows than the plan gives");
  for (const field of ["revision", "evidence", "agreements", "parent", "problems", "to_check"])
    if (!same(sent[field], own[field])) say("other-input", null, field, clip(own[field]), sent[field]);
  const want = new Map(own.rows.map((r) => [r.no, r]));
  const bands = own.rows.filter((r) => r.section === "doorway" && r.raw > 0);
  const seen = new Set();
  for (const row of rows) {
    const no = isObject(row) && typeof row.no === "string" ? row.no : fail("A row has no row number");
    const mine = want.get(no);
    if (!mine) {
      say("extra-row", clip(no), null, null, row.raw);
      continue;
    }
    if (seen.has(no)) say(mine.section === "doorway" ? "doorway-twice" : "row-twice", no, null, "one row", "another");
    seen.add(no);
    for (const field of new Set([...Object.keys(mine), ...Object.keys(row).slice(0, 40)])) {
      if (same(row[field], mine[field])) continue;
      let code = "wrong-value";
      if (
        field === "raw" &&
        mine.section === "covered" &&
        bands.some((b) => b.level === mine.level && row.raw === round(mine.raw + b.raw))
      )
        code = "doorway-twice";
      const line = mine.section === "net" && want.get(`${mine.level}.centreline.${mine.objects[0]}`);
      if (field === "raw" && line && line.raw !== null && row.raw === line.raw) code = "centreline-for-net";
      if (field === "change" && mine.unit === "mm2" && mine.before?.shown && mine.shown) {
        const first = Math.round((Number.parseFloat(mine.shown) - Number.parseFloat(mine.before.shown)) * 1e6);
        if (row.change === first) code = "rounded-first";
      }
      say(code, no, clip(field).slice(1, -1), mine[field] ?? null, row[field]);
    }
  }
  for (const no of want.keys()) if (!seen.has(no)) say("missing-row", no, null, "one row", null);
  return { ok: !found.length, problems: found };
}

const grouped = (n) => {
  const [whole, part] = String(Math.abs(n)).split(".");
  const sign = n < 0 ? "−" : "";
  return `${sign}${whole.replace(/\B(?=(?:\d{3})+$)/g, ",")}${part ? `.${part}` : ""}`;
};
const names = (list) =>
  list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", ");
const TITLES = {
  net: "Net floor of each room",
  "net-total": "Net floor of the storey",
  centreline: "To wall centrelines, for reference only",
  "centreline-total": "To wall centrelines, the whole storey, for reference only",
  doorway: "Floor through the doorways",
  covered: "Floor to lay",
  doors: "Doors",
  windows: "Windows",
  panes: "Panes",
};

/** The same table for a person: one block per row, by row number. */
export function toText(report) {
  const since = report.parent ? `, compared with ${report.parent.revision.id}` : "";
  const lines = [`Revision ${report.revision.id}, ${report.revision.file}${since}`];
  const units = { mm2: " mm²", piece: "" };
  const levels = new Map();
  for (const r of report.rows) push(levels, r.level, r);
  for (const [level, all] of levels)
    for (const [section, title] of Object.entries(TITLES)) {
      const rows = all.filter((r) => r.section === section);
      if (rows.length) lines.push("", `${title}, level ${level}`);
      for (const r of rows) {
        const exact = r.raw === null ? "" : r.unit === "mm2" ? ` (${grouped(r.raw)} mm²)` : "";
        const work = r.working === null ? "" : ` = ${r.working}`;
        lines.push(`  ${r.no}  ${r.raw === null && !r.shown ? "unknown" : r.shown}${exact}${work}`);
        if (r.reason) lines.push(`    ${r.status}: ${r.reason}`);
        if (r.before) {
          const was = r.before.shown ?? "unknown";
          const by =
            r.change === null ? r.change_reason : `${r.change > 0 ? "+" : ""}${grouped(r.change)}${units[r.unit]}`;
          lines.push(
            `    was ${was} in ${r.before.revision}, change ${by}${r.change && r.unit === "mm2" ? ` (${r.change_shown})` : ""}`,
          );
        }
        if (r.objects.length) lines.push(`    of ${names(r.objects)}`);
        const from = r.sources.map((s) => `${s.file} v${s.version} line ${s.line}`);
        if (r.field) from.push(r.field);
        if (from.length) lines.push(`    from ${names(from)}`);
      }
    }
  if (report.agreements.length) lines.push("", "Agreed outside the plan");
  for (const a of report.agreements) lines.push(`  ${a.id} ${a.object} [${a.basis}] ${a.method}. ${cite(a.source)}`);
  if (report.problems.length) lines.push("", "To settle first");
  for (const p of report.problems)
    lines.push(`  ${p.code}: ${p.detail}${p.lines.length ? ` (${names(p.lines)})` : ""}`);
  if (report.to_check.length) lines.push("", "Still to check");
  for (const c of report.to_check) lines.push(`  ${c.no}: ${c.needs}`);
  return lines.join("\n");
}

/** The example's two agreements. They come from outside the plan and are made up. */
export const exampleAgreements = () => [supplied("paving.jsonl"), supplied("glazing.jsonl")];
/** Each revision of the example with the one it was made from. */
export const parents = { A: null, B: "A", C: "B" };
export function exampleTable(id) {
  const evidence = exampleAgreements();
  const parent = parents[id] && { revision: revisions[parents[id]], evidence };
  return quantityTable(revisions[id], evidence, parent);
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const json = args.includes("--json");
  const [name = "C", ...rest] = args.filter((a) => a !== "--json");
  if (rest.length || !Object.hasOwn(parents, name)) {
    console.error("Usage: node quantities.mjs [A|B|C] [--json]");
    process.exitCode = 2;
  } else {
    const report = exampleTable(name);
    console.log(json ? JSON.stringify(report, null, 2) : toText(report));
  }
}
