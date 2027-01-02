// AF130. One row per quantity of a revision: room net areas, the floor through doorways, doors, windows and
// panes, each with its objects, source, working, unrounded figure and change from the parent revision.
// Nothing is written.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { describe, takeoffCsv, takeoffSummary } from "@chanmeng666/archlang";
import {
  cite,
  commandLine,
  fail,
  isObject,
  MAX_TEXT,
  onlyKeys,
  planFile,
  readPlan,
  readRecords,
  readText,
  recordFiles,
  revisions,
  round,
  runCommand,
  supplied,
  text,
} from "./evidence.mjs";

/** The ids a count holds that stand in the plan. The compiler's own numbers pass from one object to another. */
const TIED = Symbol("ids of their own");
const MAX_OBJECTS = 1000;
const MAX_PANES = 64;
const MAX_TABLE = 16 * 1024 * 1024;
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
/** describe() publishes a storey's total of rooms that do not overlap as the sum of their rounded figures. */
const addsUp = (parts, published) => {
  const cents = (m2) => Math.round(m2 * 100);
  return published !== undefined && parts.reduce((n, m2) => n + cents(m2), 0) === cents(published);
};

/** The sizes a door can write of its own: as its count gives them, as the door's fact does, and as the plan does. */
const DOOR_SIZES = [
  ["leaf_mm", "leaf", "leaf"],
  ["clear_opening_mm", "clear_opening", "clear opening"],
];

function takeoffRows(source) {
  const [header, ...lines] = takeoffCsv(takeoffSummary(source)).trim().split("\n");
  const names = header.split(",");
  const columns = names.length;
  // Doors alike but for a size they write are rows of their own, so a written size belongs to the key.
  const sizes = DOOR_SIZES.map(([name]) => [name, names.indexOf(name)]).filter(([, i]) => i >= 0);
  const rows = new Map();
  for (const line of lines) {
    const cells = line.split(",");
    const own = sizes.flatMap(([name, i]) => (cells[i] ? [`${name}=${cells[i]}`] : []));
    if (cells.length === columns) rows.set([...cells.slice(0, 5), ...own].join(","), Number(cells[5]));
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
  const numbers = new Set();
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
  // A pair of leaves is one doorway, and a record may name it by either.
  const take = (kind, level, ids) => {
    const found = ids.flatMap((id) => agreed.get(slot(kind, level, id)) ?? []);
    for (const r of found) used.add(r);
    if (ids.length > 1 && new Set(found.map((r) => r.object)).size > 1)
      problem(
        `${kind}-twice`,
        level,
        ids,
        `both leaves of one doorway have a ${kind} record, and it counts once`,
        found,
      );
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
    const add = (section, name, { published, ...row }) => {
      const line = { no: `${level}.${section}.${name}`, level, section, revision: plan.revision.id, ...row };
      line.shown ??= line.raw === null ? null : SHOWN[line.unit](line.raw);
      if (row.takeoff) {
        const key = `${prefix},${row.takeoff}`;
        line.takeoff = { key, value: takeoff.get(key) ?? null };
        const { value } = line.takeoff;
        const says = published ?? line.raw;
        if (line.raw !== null && value !== says)
          problem("takeoff-differs", level, row.objects, `${line.no} says ${says} and takeoff says ${value}`);
      }
      // Two rows of one number would read as one row later, and a figure would go missing.
      if (numbers.has(line.no)) fail(`The plan gives two rows numbered ${line.no}`);
      numbers.add(line.no);
      rows.push(line);
      return line;
    };
    const written = (kind, id) => Boolean(elements.get(`${kind} ${id}`)?._idAuthored);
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
        id_written: written("room", room.id),
        published: room.area_net_m2,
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
    const each = quantities.rooms.map((room) => room.area_net_m2);
    if (whole !== null && !addsUp(each, published)) {
      const rowsSay = metres(each.reduce((n, m2) => n + m2, 0) * 1e6, 2);
      why = `the rows add up to ${rowsSay} m² and describe() says ${published ?? "nothing"}, so rooms may overlap`;
      problem("net-total-differs", level, [], why);
      whole = null;
    }
    const total = add("net-total", "floor", {
      objects: net.map((r) => r.objects[0]),
      unit: "mm2",
      published,
      scope: "The net rows of this storey. The figure shown adds them as shown",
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
        id_written: written("room", room.id),
        published: room.area_m2,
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
    const outlines = floor.rooms.map((room) => room.area_m2);
    const matches = known && addsUp(outlines, floor.totals.floor_area_m2);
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
    // A wall to be demolished leaves a passage under its own id, one for each pair of rooms and each free stretch.
    const passages = new Map();
    const doorways = [];
    for (const edge of floor.access.edges) {
      if (edge.kind === "opening" && !openings.has(edge.doorId)) push(passages, edge.doorId, edge);
      else doorways.push(edge);
    }
    // A wall or an opening made from two rooms is named after them, so its name holds as long as theirs do.
    const roomsWritten = (between) => between.every((id) => id !== "" && written("room", id));
    const strip = {
      unit: "mm2",
      scope: "Floor laid through the doorway, in no room's net area",
      working: null,
      raw: null,
    };

    // The plan after the work has no such wall any more. The plan as drawn still does, with its line and its id.
    for (const wall of ir.drawn?.walls ?? [])
      if (wall.status === "demolish" && passages.has(wall.id)) elements.set(`wall ${wall.id}`, wall);
    const gone = [...passages].map(([id, edges]) => {
      const { record } = take("paving", level, [id]);
      if (record?.laid) problem("no-doorway", level, [id], "a demolished wall is no doorway", [record]);
      const wall = elements.get(`wall ${id}`);
      return add("doorway", id, {
        ...strip,
        objects: [...new Set([id, ...edges.flatMap((e) => e.between).filter(Boolean)])],
        id_written: wall ? Boolean(wall._idAuthored) : roomsWritten(edges[0].between),
        raw: 0,
        basis: "computed",
        sources: at("wall", id),
        field: `access.edges[${id}]`,
        status: "left-out",
        reason: "the wall is demolished, and the net areas already include its strip",
      });
    });
    const bands = doorways.map((edge) => {
      const ids = edge.leaves ?? [edge.doorId];
      const element = elements.get(`${edge.kind} ${ids[0]}`);
      const { host } = element ?? {};
      const tied = element?._derived ? roomsWritten(edge.between) : ids.every((id) => written(edge.kind, id));
      const { record, why } = take("paving", level, ids);
      const row = {
        ...strip,
        objects: [...ids, ...edge.between.filter(Boolean)],
        id_written: tied,
        basis: "unknown",
        sources: ids.flatMap((id) => at(edge.kind, id)),
        field: `access.edges[${edge.doorId}].nominalWidth`,
      };
      const end = (more) => add("doorway", edge.doorId, { ...row, ...more });
      const none = (reason, from = []) =>
        end({
          raw: 0,
          basis: record?.basis ?? "computed",
          status: "left-out",
          reason,
          sources: [...row.sources, ...from],
        });
      const gap = (status, reason) => end({ status, reason });
      if (record && !tied) {
        const reason = "the plan gives this doorway no id of its own, so nothing ties a record to it";
        problem("generated-id", level, [edge.doorId], reason, [record]);
        return gap("pending", reason);
      }
      if (record && !record.laid) return none(`${cite(record.at)} says the floor is not laid here`, [record.at]);
      // Which side is outside is not known either while the rooms are not, so this comes before the next question.
      if (edge.ambiguous) return gap("unknown", "describe() cannot tell which rooms this doorway joins");
      if (edge.exterior) {
        if (record)
          problem("outside-door", level, [edge.doorId], "a doorway to the outside joins no two rooms", [record]);
        return none("opens to the outside, and only doorways between two rooms are read");
      }
      if (!record) return gap("pending", why);
      // Water or a closed court has no floor area here. The strip up to it is still the agreed one.
      const ground = edge.onto !== undefined || edge.closedGround !== undefined;
      if (edge.between.filter(Boolean).length < (ground ? 1 : 2))
        return gap("unknown", "describe() finds no room on one side of this doorway");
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
    bands.push(...gone);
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
        const own = DOOR_SIZES.map(([, fact]) => (o[fact] === undefined ? null : Math.round(o[fact])));
        const key = JSON.stringify([section === "doors" ? (o.kind ?? "hinged") : "window", Math.round(o.width), own]);
        push(members, key, o.id);
      }
      for (const g of groups) {
        const key = JSON.stringify([label(g), g.width_mm, DOOR_SIZES.map(([name]) => g[name] ?? null)]);
        const found = members.get(key) ?? [];
        // Said only where a door writes one: other rows keep their numbers and words.
        const own = DOOR_SIZES.filter(([name]) => g[name] !== undefined).map(([name, , word]) => ({
          no: `.${word.replaceAll(" ", "-")}-${g[name]}`,
          words: `${word} ${g[name]}`,
          csv: `,${name}=${g[name]}`,
        }));
        const tell = (part) => own.map((o) => o[part]);
        const withSizes = own.length
          ? ` with ${tell("words")
              .map((w) => `${w} mm`)
              .join(" and ")}`
          : "";
        const kind = section === "doors" ? "door" : "window";
        if (found.length !== g.count)
          problem(
            "count-differs",
            level,
            found,
            `${found.length} ids for ${g.count} ${label(g)} ${g.width_mm} mm${withSizes}`,
          );
        add(section, `${label(g)}.${g.width_mm}${tell("no").join("")}`, {
          objects: found,
          [TIED]: found.filter((id) => written(kind, id)),
          unit: "piece",
          scope: `Every ${label(g) === "window" ? "window" : `${label(g)} door`} ${g.width_mm} mm wide${withSizes}. Parts are not counted here`,
          working: `${found.length} id${found.length === 1 ? "" : "s"}`,
          raw: found.length === g.count ? g.count : null,
          basis: "computed",
          sources: found.flatMap((id) => at(kind, id)),
          field: `quantities.${section}[${[label(g), g.width_mm, ...tell("words")].join(", ")}].count`,
          takeoff: `${section},${label(g)},${g.width_mm},count${tell("csv").join("")}`,
          ...(found.length === g.count ? counted : { status: "unknown", reason: "the ids and the count differ" }),
        });
      }
    }
    for (const { id } of floor.windows) {
      let { record, why } = take("glazing", level, [id]);
      const tied = written("window", id);
      if (record && !tied) {
        why = "the plan gives this window no id of its own, so nothing ties a record to it";
        problem("generated-id", level, [id], why, [record]);
        record = undefined;
      }
      add("panes", id, {
        objects: record ? [id, ...record.panes] : [id],
        id_written: tied,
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
  const report = { ...now, parent: null };
  const untied = new Map();
  if (was) {
    // A count says how many. These say which, also when one came as another went.
    const home = new Map(now.rows.flatMap((r) => (r[TIED] ?? []).map((id) => [slotOf(r, id), r.no])));
    const moves = (row, old, mine) => {
      const [had, has] = [new Set(old), new Set(mine)];
      row.no_longer = old.filter((id) => !has.has(id)).map((id) => ({ id, now_in: home.get(slotOf(row, id)) ?? null }));
      row.newly = mine.filter((id) => !had.has(id));
    };
    // The compiler numbers what has no id, so a number may pass from one object to the next between revisions.
    const loose = was.rows.filter((r) => r.id_written === false);
    const unmatched = loose.map(({ no, objects, raw, shown }) => ({ no, objects, raw, shown }));
    report.parent = { revision: was.revision, evidence: was.evidence, problems: was.problems, unmatched };
    const before = new Map(was.rows.map((r) => [r.no, r]));
    const id = was.revision.id;
    for (const row of report.rows) {
      const old = before.get(row.no);
      before.delete(row.no);
      if (row.id_written === false || old?.id_written === false) {
        const which = row.id_written === false ? now.revision.id : id;
        row.before = { revision: id, raw: null, shown: null };
        row.change = null;
        row.change_reason = `it has no id of its own in ${which}, so nothing says which object of ${id} it was`;
        if (row.status === "counted") untied.set(row, row.change_reason);
        continue;
      }
      // A size nobody had before was there no times. A room nobody had before has no earlier area.
      const raw = old ? old.raw : row.unit === "piece" && row.section !== "panes" ? 0 : null;
      row.before = { revision: id, raw, shown: old?.shown ?? (raw === null ? null : SHOWN[row.unit](raw)) };
      if (row[TIED]) {
        row.before.objects = old?.objects ?? [];
        moves(row, old?.[TIED] ?? [], row[TIED]);
      }
      row.change = raw === null || row.raw === null ? null : round(row.raw - raw);
      row.change_reason = row.change !== null ? null : old ? "not known in both revisions" : `no such row in ${id}`;
    }
    for (const old of before.values()) {
      if (old.id_written === false) continue;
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
      if (old[TIED]) moves(report.rows.at(-1), old[TIED], []);
    }
    for (const row of report.rows) row.change_shown = row.change === null ? null : signed(row);
  }
  report.to_check = report.rows
    .filter((r) => r.status === "pending" || r.status === "unknown" || untied.has(r))
    .map((r) => ({ no: r.no, objects: r.objects, needs: untied.get(r) ?? r.reason }));
  return JSON.parse(JSON.stringify(report));
}

const slotOf = (row, id) => JSON.stringify([row.level, row.section, id]);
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
  covered: "Net floor and laid doorways",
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
        if (r.no_longer?.length)
          lines.push(
            `    no longer here: ${names(r.no_longer.map((o) => `${o.id}${o.now_in === null ? "" : `, now in ${o.now_in}`}`))}`,
          );
        if (r.newly?.length && r.before.raw) lines.push(`    new here: ${names(r.newly)}`);
        if (r.no_longer && r.newly.length - r.no_longer.length !== r.change)
          lines.push("    what else changed has no id of its own in one of the two, so it is not named");
        if (r.objects.length) lines.push(`    of ${names(r.objects)}`);
        const from = r.sources.map((s) => `${s.file} v${s.version} line ${s.line}`);
        if (r.field) from.push(r.field);
        if (from.length) lines.push(`    from ${names(from)}`);
      }
    }
  const { revision: earlier, unmatched = [] } = report.parent ?? {};
  if (unmatched.length) lines.push("", `Without an id in ${earlier.id}, so not compared`);
  for (const r of unmatched) lines.push(`  ${r.no}  ${r.shown ?? "unknown"}, of ${names(r.objects)}`);
  if (report.agreements.length) lines.push("", "Agreed outside the plan");
  for (const a of report.agreements) lines.push(`  ${a.id} ${a.object} [${a.basis}] ${a.method}. ${cite(a.source)}`);
  for (const [problems, where] of [
    [report.problems, ""],
    [report.parent?.problems ?? [], ` in ${earlier?.id}`],
  ]) {
    if (problems.length) lines.push("", `To settle first${where}`);
    for (const p of problems) lines.push(`  ${p.code}: ${p.detail}${p.lines.length ? ` (${names(p.lines)})` : ""}`);
  }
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

const USAGE = `Usage: node quantities.mjs [A|B|C] [--json]
       node quantities.mjs plan.arch [records.jsonl ...] [--revision name] [--json | --check table.json]
         [--parent old.arch [--parent-revision name] [--parent-records old.jsonl]...]`;
const OPTIONS = {
  "--json": "flag",
  "--check": "one",
  "--revision": "one",
  "--parent": "one",
  "--parent-revision": "one",
  "--parent-records": "many",
};

/** The example by its letter, or a plan of your own. The records serve the parent too unless it has its own.
 *  Code 1 means there is something to settle in either plan, or that the table sent back differs. */
export function main(args) {
  const { files, options } = commandLine(args, OPTIONS, USAGE);
  const [name = "C", ...rest] = files;
  const has = (key) => options[key] !== undefined;
  let inputs;
  if (/\.arch$/i.test(name)) {
    if (has("--check") && has("--json")) fail(USAGE);
    if (!has("--parent") && (has("--parent-revision") || has("--parent-records"))) fail(USAGE);
    const revision = planFile(name, options["--revision"]);
    const evidence = recordFiles(rest);
    let parent = null;
    if (has("--parent")) {
      const old = planFile(options["--parent"], options["--parent-revision"]);
      if (old.id === revision.id) old.id += " (parent)";
      parent = {
        revision: old,
        evidence: has("--parent-records") ? recordFiles(options["--parent-records"]) : evidence,
      };
    }
    inputs = [revision, evidence, parent];
  } else if (rest.length || Object.keys(options).some((key) => key !== "--json") || !Object.hasOwn(parents, name))
    fail(USAGE);
  if (has("--check")) {
    let sent;
    try {
      sent = JSON.parse(readText(options["--check"], MAX_TABLE));
    } catch (error) {
      fail(error instanceof RangeError ? error.message : "The table is not JSON");
    }
    const { ok, problems } = checkTable(sent, ...inputs);
    const lines = problems.map((p) => {
      const place = [p.no, p.field].filter(Boolean).join(" ");
      return `${p.code}: ${place}, expected ${p.code === "other-input" ? p.expected : clip(p.expected)}, found ${p.found}`;
    });
    return ok
      ? { output: "The table agrees with the plan and the records.", code: 0 }
      : { output: lines.join("\n"), code: 1 };
  }
  const report = inputs ? quantityTable(...inputs) : exampleTable(name);
  const output = options["--json"] ? JSON.stringify(report, null, 2) : toText(report);
  return { output, code: report.problems.length || report.parent?.problems.length ? 1 : 0 };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runCommand(main);
