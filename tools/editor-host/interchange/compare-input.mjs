// node tools/editor-host/interchange/compare-input.mjs <survey.json> [draft.arch | draft.json]
// A draft made from somebody's sheet can compile and still be the wrong building. Hold it against a
// separate list of what should be there and lengths taken from the sheet itself, in both directions.
import { readFileSync, statSync } from "node:fs";
import { planFromJson, resolvePlan } from "@chanmeng666/archlang";
import { fields, isText, units as lengths, review } from "../../quantity-review/evidence.mjs";
import { read as readWalls } from "../../quantity-review/wall-changes.mjs";
import { isMain } from "../../solver-host/native.mjs";
import { check } from "../../solver-host/review.mjs";
import { CHANGED, KEPT, MISSING, NUMBER, UNKNOWN } from "./next-edit.mjs";

const maxDraft = 262_144;
const maxSurvey = 524_288;
const maxName = 128;
const maxElements = 2000;
/** Pairs of an object and an element. Each one is looked at again from the other side. */
const maxPairs = 10_000;
const maxShown = 20;
const limits = { views: 50, readings: 800, matches: 1000 };
/** A wider tolerance would pass a window in the wrong place. */
const maxTolerance = 100;

const openings = ["window", "door", "opening"];
/** What can be compared. The number of points is how many a reading needs, and 0 is not on a floor plan. */
const onOpening = { centre: 1, width: 2, sill: 0, head: 0 };
const properties = {
  ...Object.fromEntries(openings.map((kind) => [kind, onOpening])),
  wall: { line: 2, thickness: 2, height: 0 },
  room: { corners: 2 },
};
const isLength = new Set(["width", "thickness"]);
/** The kept unit of a sheet, in mm on paper. A pixel has no size, so it can back no written scale. */
const paper = { mm: 1, in: 25.4, pt: 25.4 / 72, px: null };
const sources = ["dimension", "grid", "survey", "draft"];

const round = (mm) => Math.round(mm * 1000) / 1000 || 0;
/** A number written as text would be joined to the next one instead of added. */
const positive = (n, max) => Number.isFinite(n) && n > 0 && n <= max;
const key = (...parts) => JSON.stringify(parts);
const apart = ([a, b], [c, d]) => Math.hypot(a - c, b - d);
/** Exactly at the tolerance is inside it, whatever the last binary digit says. */
const within = (mm, tolerance) => mm <= tolerance + 1e-6;
const clip = (name, items) => ({
  [name]: items.slice(0, maxShown),
  ...(items.length > maxShown && { [`${name}LeftOut`]: items.length - maxShown }),
});
const tally = (items) => Object.fromEntries([...new Set(items)].map((x) => [x, items.filter((y) => y === x).length]));

// ---- Reading the survey ----

const list = (items, name, min, max) =>
  check(Array.isArray(items) && items.length >= min && items.length <= max, `${name}: expected ${min} to ${max}`);
const oneOf = (value, options, name) => check(options.includes(value), `${name}: expected ${options.join(", ")}`);
const storey = (level, name) => check(Number.isInteger(level), `${name}.level: expected a whole number`);
function texts(row, name, names) {
  for (const field of names) check(isText(row[field]), `${name}.${field}: expected a short text`);
}
function point(value, name) {
  check(Array.isArray(value) && value.length === 2 && value.every(Number.isFinite), `${name}: expected two numbers`);
  check(
    value.every((n) => Math.abs(n) <= 1e9),
    `${name}: out of range`,
  );
}
const unique = (items, name) => check(new Set(items).size === items.length, `${name} is listed twice`);

function validate(survey) {
  fields(survey, "survey", ["evidence", "checklist", "views", "readings", "matches"]);
  const { checklist, views, readings, matches } = survey;
  for (const [name, max] of Object.entries(limits)) list(survey[name], name, 0, max);
  fields(checklist, "checklist", ["from", "by", "levels", "kinds", "total", "toleranceMm", "objects"]);
  oneOf(checklist.from, ["originals", "draft"], "checklist.from");
  texts(checklist, "checklist", ["by"]);
  list(checklist.levels, "checklist.levels", 1, 100);
  for (const level of checklist.levels) storey(level, "checklist");
  list(checklist.kinds, "checklist.kinds", 1, 5);
  for (const kind of checklist.kinds) oneOf(kind, Object.keys(properties), "checklist.kinds");
  const { total, toleranceMm: tolerance } = checklist;
  check(total === null || (Number.isInteger(total) && total >= 0), "checklist.total: expected a number or null");
  check(positive(tolerance, maxTolerance), `checklist.toleranceMm: expected up to ${maxTolerance}`);
  list(checklist.objects, "checklist.objects", 0, 500);
  for (const row of checklist.objects) {
    fields(row, "checklist.objects", ["object", "level", "kind", "properties"]);
    texts(row, "checklist.objects", ["object"]);
    storey(row.level, row.object);
    check(checklist.levels.includes(row.level), `${row.object} is on a storey that checklist.levels leaves out`);
    oneOf(row.kind, checklist.kinds, `${row.object}.kind`);
    list(row.properties, `${row.object}.properties`, 1, 4);
    for (const property of row.properties)
      oneOf(property, Object.keys(properties[row.kind]), `${row.object}.properties`);
    unique(row.properties, `a property of ${row.object}`);
  }
  unique(
    checklist.objects.map((o) => o.object),
    "an object of the checklist",
  );
  for (const view of views) {
    fields(view, "view", [
      ...["id", "sheet", "revision", "kind", "level", "unit", "y"],
      ...["scale", "readTo", "layers", "lengths", "anchors", "checks"],
    ]);
    texts(view, "view", ["id", "sheet", "revision"]);
    oneOf(view.kind, ["plan", "detail"], `${view.id}.kind`);
    storey(view.level, view.id);
    oneOf(view.unit, Object.keys(paper), `${view.id}.unit`);
    oneOf(view.y, ["down", "up"], `${view.id}.y`);
    check(view.scale === null || positive(view.scale, 10_000), `${view.id}.scale: expected 50 for 1:50`);
    check(positive(view.readTo, 1e9), `${view.id}.readTo: expected the smallest step read`);
    check(["mm", "m", "in", "ft"].includes(view.lengths), `${view.id}.lengths: expected mm, m, in, ft`);
    list(view.layers, `${view.id}.layers`, 0, 100);
    for (const layer of view.layers) {
      fields(layer, `${view.id}.layers`, ["name", "read"]);
      texts(layer, `${view.id}.layers`, ["name"]);
      check(typeof layer.read === "boolean", `${view.id}.layers.read: expected true or false`);
    }
    unique(
      view.layers.map((l) => l.name),
      `a layer of ${view.id}`,
    );
    check([0, 2].includes(view.anchors?.length), `${view.id}.anchors: expected two, or none without a scale`);
    list(view.checks, `${view.id}.checks`, 0, 20);
    for (const row of [...view.anchors, ...view.checks]) {
      fields(row, `${view.id}, a known point`, ["at", "is", "from"]);
      point(row.at, `${view.id}, a known point`);
      point(row.is, `${view.id}, a known point`);
      oneOf(row.from, sources, `${view.id}, a known point`);
    }
  }
  unique(
    views.map((v) => v.id),
    "a view",
  );
  const byId = new Map(views.map((v) => [v.id, v]));
  const listed = new Map(checklist.objects.map((o) => [o.object, o]));
  for (const row of readings) {
    fields(row, "reading", ["id", "view", "layer", "at", "object", "property", "points", "by"]);
    texts(row, "reading", ["id", "view", "at", "object"]);
    oneOf(row.by, ["measured", "recognised"], `${row.id}.by`);
    const view = byId.get(row.view);
    check(view, `${row.id} names an unknown view`);
    check(row.layer === null || view.layers.some((l) => l.name === row.layer), `${row.id} names an unknown layer`);
    const kinds = listed.has(row.object) ? [listed.get(row.object).kind] : Object.keys(properties);
    const need = kinds.map((k) => properties[k][row.property]).find((n) => n !== undefined);
    check(need !== undefined, `${row.id}.property: unsupported for ${kinds.join(", ")}`);
    check(need > 0, `${row.id}: a floor plan does not show a ${row.property}`);
    check(view.kind === "plan" || isLength.has(row.property), `${row.id}: a detail shows lengths, not where they are`);
    list(row.points, `${row.id}.points`, need, need);
    for (const p of row.points) point(p, `${row.id}.points`);
  }
  unique(
    readings.map((r) => r.id),
    "a reading",
  );
  for (const row of matches) {
    fields(row, "match", ["object", "level", "element"], ["edge"]);
    texts(row, "match", ["object", "element"]);
    check(listed.has(row.object), `a match names ${row.object}, which is not on the checklist`);
    check(row.level === null || Number.isInteger(row.level), "match.level: expected a whole number or null");
    check(row.edge === undefined || Number.isInteger(row.edge), "match.edge: expected a whole number");
  }
}

// ---- Where the sheet lies ----

/**
 * Two known points fix the scale, the turn and the place of a view. They agree with themselves whatever
 * they say, so only a third point can show that the view is right, and only as far out as it lies. That
 * holds for the distance from their line by itself: points along the line say nothing about what lies beside it.
 */
function place(view, tolerance) {
  const out = { id: view.id, sheet: view.sheet, revision: view.revision, mmPerUnit: null, turnDeg: null, checks: [] };
  const wrong = [];
  const open = [];
  const end = (more = {}) => ({ view, out: { ...out, usable: !wrong.length, wrong, notVerified: open }, ...more });
  const [a, b] = view.anchors;
  if (!a) {
    wrong.push("no scale: nobody gave two known points");
    return end();
  }
  const toMm = ([x, y]) => [x * lengths[view.lengths][1], y * lengths[view.lengths][1]];
  // With y running up the sheet is turned over first. A mirrored sheet is given the other way round.
  const flat = ([x, y]) => [x, view.y === "up" ? -y : y];
  const [p, q, P, Q] = [flat(a.at), flat(b.at), toMm(a.is), toMm(b.is)];
  const [onSheet, real] = [apart(p, q), apart(P, Q)];
  check(onSheet > 0 && real > 0, `${view.id}: the two anchors are one point`);
  // The factor (c, s) turns and stretches at once, as a complex number does.
  const [u, v, U, V] = [q[0] - p[0], q[1] - p[1], Q[0] - P[0], Q[1] - P[1]];
  const c = (U * u + V * v) / onSheet ** 2;
  const s = (V * u - U * v) / onSheet ** 2;
  const scale = Math.hypot(c, s);
  const to = (at) => {
    const [x, y] = flat(at);
    const [dx, dy] = [x - p[0], y - p[1]];
    return [P[0] + c * dx - s * dy, P[1] + s * dx + c * dy];
  };
  out.mmPerUnit = round(scale);
  out.turnDeg = round((Math.atan2(s, c) * 180) / Math.PI);
  const size = paper[view.unit];
  if (view.scale !== null && size === null) wrong.push("a pixel has no size, so a written scale cannot be compared");
  else if (view.scale !== null && !within(Math.abs(view.scale * size * onSheet - real), tolerance))
    wrong.push(`the anchors give 1:${round(scale / size)} and the sheet says 1:${view.scale}`);
  if (view.anchors.some((k) => k.from === "draft")) open.push("its scale was taken from the draft itself");
  const middle = [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2];
  const offLine = ([x, y]) => Math.abs((x - P[0]) * V - (y - P[1]) * U) / real;
  const isAnchor = (at, mm) =>
    [a, b].some(
      (k, i) => within(apart(at, k.at) * scale, tolerance) || (mm && within(apart(mm, [P, Q][i]), tolerance)),
    );
  let reach = 0;
  let aside = 0;
  for (const known of view.checks) {
    const is = toMm(known.is);
    const off = apart(to(known.at), is);
    const row = { is: is.map(round), offMm: round(off), holds: within(off, tolerance) };
    out.checks.push(row);
    if (!row.holds) wrong.push(`a known point is ${round(off)} mm away from where the scale puts it`);
    else if (isAnchor(known.at, is)) row.counts = "no, it also set the scale";
    else if (known.from === "draft") row.counts = "no, it was taken from the draft";
    else {
      reach = Math.max(reach, apart(is, middle));
      aside = Math.max(aside, offLine(is));
    }
  }
  if (!reach) open.push("no known point apart from the two that set the scale");
  else if (within(aside, tolerance))
    open.push("every known point is on one line, so a mirrored sheet would look the same");
  if (!within(view.readTo * scale, tolerance))
    open.push(`it is read to ${round(view.readTo * scale)} mm, coarser than the tolerance`);
  const beyond = (mm) =>
    !within(apart(mm, middle), reach + tolerance)
      ? "it lies farther out than any point that was checked"
      : !within(offLine(mm), aside + tolerance) &&
        "it lies farther from the line of the anchors than any point that was checked";
  return end({ to, scale, isAnchor, beyond });
}

/** One reading in the draft's millimetres, with everything that keeps it from counting as a check. */
function measure(reading, placed) {
  const { view, out, to, scale, isAnchor, beyond } = placed;
  const where = { sheet: view.sheet, revision: view.revision, at: reading.at };
  const original = { reading: reading.id, ...where, view: view.id, layer: reading.layer, points: reading.points };
  Object.assign(original, {
    by: reading.by,
    unit: view.unit,
    mmPerUnit: out.mmPerUnit,
    turnDeg: out.turnDeg,
    y: view.y,
  });
  const hidden = view.layers.find((l) => l.name === reading.layer)?.read === false;
  const wrong = [...out.wrong, ...(hidden ? [`the layer ${reading.layer} was not read`] : [])];
  if (wrong.length) return { reading, where, view, original, wrong, open: [] };
  const mm = reading.points.map(to);
  const open = [...out.notVerified];
  const length = isLength.has(reading.property);
  const anchored = reading.points.filter((p) => isAnchor(p));
  // A length between the two anchors is the scale itself. One anchored end leaves the other to be checked.
  if (length ? anchored.length === 2 : anchored.length) open.push("it is measured at a point that set the scale");
  const far = mm.map(beyond).find(Boolean);
  if (far && !out.notVerified.length) open.push(far);
  const value = length ? apart(...mm) : mm;
  const paperLength = length ? apart(...reading.points) : undefined;
  original.mm = length ? round(value) : mm.map((p) => p.map(round));
  return { reading, where, view, original, value, paperLength, scale, wrong, open };
}

// ---- Reading the draft ----

const spanOf = ({ span }) => key(span?.start, span?.end);

/** Every statement by the span that its elements keep, inside storeys and components too. */
function statements(plan) {
  const found = new Map();
  const seen = new Set();
  const work = [plan];
  while (work.length) {
    const node = work.pop();
    if (typeof node !== "object" || node === null || seen.has(node)) continue;
    seen.add(node);
    if ((openings.includes(node.kind) || node.kind === "room") && node.span) found.set(spanOf(node), node);
    for (const value of node instanceof Map ? node.values() : Object.values(node)) work.push(value);
  }
  return found;
}

/** Why a wall that the draft lists may not be there. The compiler refuses an opening in either kind. */
const goneOf = ({ status, open }) =>
  status.value === "demolish"
    ? { property: "status", status: UNKNOWN, reason: "the draft marks the wall for demolition" }
    : open === "whole" && {
        property: "open",
        status: MISSING,
        reason: "an opening between rooms takes up its whole length, so there is no wall",
      };

/** What the draft states. A number the compiler filled in is no statement, so it comes back as null. */
function readDraft(text, isJson, levels) {
  if (text === null) return { elements: [], skipped: {}, diagnostics: {} };
  check(typeof text === "string" && text.length <= maxDraft, "missing or oversized draft");
  const fault = (list) => list.find((d) => d.severity === "error");
  const converted = isJson ? planFromJson(JSON.parse(text)) : { source: text, diagnostics: [] };
  check(converted.source && !fault(converted.diagnostics), `no plan: ${fault(converted.diagnostics)?.code}`);
  const { source } = converted;
  const walls = readWalls(source);
  check(!walls.unread, `the draft ${walls.unread}`);
  const resolved = resolvePlan(source);
  const found = statements(resolved.plan);
  // A plan without storeys is the one storey that is asked about. With several asked, nobody can tell which.
  const storeyOf = (level) => level ?? (levels.length === 1 ? levels[0] : null);
  const elements = [];
  const add = (element) => {
    check(elements.length < maxElements, `more than ${maxElements} elements`);
    check(element.id.length <= maxName, `a name over ${maxName} characters`);
    elements.push({ ...element, storey: storeyOf(element.level) });
  };
  for (const wall of walls.walls) {
    const { id, level, typed, edges, height } = wall;
    for (const [i, e] of edges.entries())
      add({
        ...{ kind: "wall", id, level, named: typed },
        ...(edges.length > 1 && { edge: i }),
        ...(goneOf(wall) && { gone: goneOf(wall) }),
        // The preview height that nobody wrote is null here.
        height: { mm: height.mm, from: height.from },
        thickness: { mm: wall.thickness },
        line: e.arc ? { reason: "a curved wall is not compared" } : { mm: [e.from, e.to].map(({ x, y }) => [x, y]) },
      });
  }
  // An opening keeps the nearest wall as its host even when it stands beside it. Only the warning tells.
  const adrift = new Set(resolved.diagnostics.filter((d) => /_OFF_WALL$/.test(d.code)).map(spanOf));
  const skipped = [];
  for (const { level, ir } of resolved.levels?.length ? resolved.levels : [{ level: null, ir: resolved.ir }]) {
    for (const e of (ir.drawn ?? ir).elements) {
      if (!openings.includes(e.kind) && e.kind !== "room") {
        if (e.kind !== "wall" && e.kind !== "walls") skipped.push(e.kind);
        continue;
      }
      const stmt = found.get(spanOf(e));
      // `open between` in the walls makes an opening with no statement, and so no name, of its own.
      const named = stmt?.id !== undefined && stmt.id !== "";
      if (e.kind !== "room") {
        const gone = adrift.has(spanOf(e)) && {
          property: "wall",
          status: MISSING,
          reason: "it stands on no wall",
        };
        const written = (name) => ({ mm: stmt?.[name] === undefined ? null : (e[name] ?? null) });
        add({
          ...{ kind: e.kind, id: e.id, level, named },
          ...{
            centre: { mm: [[e.at.x, e.at.y]] },
            width: { mm: e.width },
            sill: written("sill"),
            head: written("head"),
          },
          ...(gone && { gone }),
        });
      } else {
        // The size of any other shape is the box round it, and its corners are not the room's.
        const { at, size } = e;
        const plain = !e.poly && !e.circle && !e.edges;
        const corners = plain
          ? {
              mm: [
                [at.x, at.y],
                [at.x + size.w, at.y + size.h],
              ],
            } // prettier-ignore
          : { reason: "only a room drawn with a size has two corners" };
        add({ kind: "room", id: e.id, level, named, corners });
      }
    }
  }
  const diagnostics = tally([...converted.diagnostics, ...resolved.diagnostics].map((d) => d.code));
  return { elements, skipped: tally(skipped), diagnostics };
}

// ---- Which is which ----

const nameOf = (e) => ({ level: e.level, element: e.id, ...(e.edge !== undefined && { edge: e.edge }) });

/**
 * Join objects and elements, then look at each group from both sides. Two objects on one element would
 * otherwise hide a missing window, and one object on two elements a window drawn twice.
 */
function pair(survey, elements, known) {
  const { checklist, matches } = survey;
  const byName = new Map();
  for (const e of elements)
    for (const k of [key(e.level, e.id), key(e.storey, e.id)]) byName.set(k, (byName.get(k) ?? new Set()).add(e));
  const links = new Map(checklist.objects.map((o) => [o, new Set()]));
  const notes = new Map();
  const given = new Map();
  for (const m of matches) given.set(m.object, [...(given.get(m.object) ?? []), m]);
  for (const o of checklist.objects) {
    const own = given.get(o.object);
    for (const m of own ?? []) {
      const fits = [...(byName.get(key(m.level, m.element)) ?? [])].filter(
        (e) => m.edge === undefined || e.edge === m.edge,
      );
      if (!fits.length) notes.set(o, `a match names ${m.element}, which the draft does not have there`);
      for (const e of fits) links.get(o).add(e);
    }
    if (own) continue;
    // A generated name such as window_2 is a position in the file. It says nothing about the sheet.
    const at = (name) => [...(byName.get(key(o.level, name)) ?? [])].filter((e) => e.named && e.storey === o.level);
    const mark = known.get(o.object)?.mark;
    const own1 = at(o.object);
    for (const e of own1.length || mark === undefined ? own1 : at(mark)) links.get(o).add(e);
    if (links.get(o).size) continue;
    const names = [o.object, mark];
    const other = elements.find((e) => e.named && e.storey !== o.level && names.includes(e.id));
    if (!other) continue;
    const there = other.storey === null ? "has no storey" : `is on storey ${other.storey}`;
    notes.set(o, `${other.id} ${there} in the draft, and the checklist has it on ${o.level}`);
  }
  const pairs = [...links.values()].reduce((n, set) => n + set.size, 0);
  check(pairs <= maxPairs, `more than ${maxPairs} pairs of an object and an element`);
  const holders = new Map();
  for (const [o, set] of links) for (const e of set) holders.set(e, [...(holders.get(e) ?? []), o]);
  const groups = new Map();
  for (const [o, set] of links) {
    const shared = new Set([...set].flatMap((e) => holders.get(e)));
    const match = !set.size ? "not in the draft" : shared.size > 1 ? "merged" : set.size > 1 ? "split" : "one to one";
    groups.set(o, { match, elements: [...set], with: [...shared].filter((x) => x !== o).map((x) => x.object) });
  }
  return { groups, notes, unclaimed: elements.filter((e) => !holders.has(e)) };
}

// ---- One property ----

/** How far two values of a property are apart. Two ends or two corners may come in either order. */
function distance(property, a, b) {
  if (!Array.isArray(a)) return Math.abs(a - b);
  const far = (x, y) => Math.max(...x.map((p, i) => apart(p, y[i])));
  if (property === "corners") {
    const box = (c) => [0, 1].map((i) => [0, 1].map((k) => Math[i ? "max" : "min"](c[0][k], c[1][k])));
    return far(box(a), box(b));
  }
  return a.length === 1 ? far(a, b) : Math.min(far(a, b), far(a, [b[1], b[0]]));
}

const blocking = {
  conflict: "the originals disagree",
  pending: "what the originals say is not settled",
};
const noUse = {
  inferred: "only the recogniser read it",
  default: "only a default gives it",
  withdrawn: "the sheet that said it was replaced",
};

export function compareInput(survey, text, isJson = false) {
  check(JSON.stringify(survey)?.length <= maxSurvey, "survey too large");
  validate(survey);
  const { evidence, checklist, readings } = survey;
  const { toleranceMm: tolerance } = checklist;
  const draft = readDraft(text, isJson, checklist.levels);
  const views = new Map(survey.views.map((v) => [v.id, place(v, tolerance)]));
  const measured = readings.map((r) => measure(r, views.get(r.view)));

  // Each reading becomes a statement of the evidence record, so that one review sorts out revisions, scope
  // and confirmations. Readings that agree within the tolerance share a value there. Each keeps its own here.
  const drawnAs = (property) => `${property} (drawn)`;
  const spoken = new Map();
  // A recogniser's own reading has no say once somebody measured the same thing.
  const byHand = new Set(
    measured.filter((m) => m.reading.by === "measured").map((m) => key(m.reading.object, m.reading.property)),
  );
  const added = measured.flatMap((m) => {
    const { object, property, id, by } = m.reading;
    if (m.wrong.length || (by !== "measured" && byHand.has(key(object, property)))) return [];
    const k = key(object, property);
    const same = (spoken.get(k) ?? []).find((v) => within(distance(property, v, m.value), tolerance));
    if (!same) spoken.set(k, [...(spoken.get(k) ?? []), m.value]);
    const value = same ?? m.value;
    const said = Array.isArray(value)
      ? { value: `${value.map((p) => p.map(round).join(", ")).join(" to ")} mm`, unit: "code" }
      : { value: round(value), unit: "mm" };
    const kind = by === "measured" ? "drawn" : "inferred";
    return [
      { id: `reading ${id}`, in: m.where, property: drawnAs(property), ...said, kind, scope: { objects: [object] } },
    ];
  });
  check(Array.isArray(evidence?.statements), "evidence: expected a record with statements");
  const reviewed = review({ ...evidence, statements: [...evidence.statements, ...added] });
  const known = new Map(evidence.objects.map((o) => [o.id, o]));
  const facts = new Map(reviewed.facts.map((f) => [key(f.object, f.property), f]));
  const confirmations = new Map(evidence.confirmations.map((c) => [c.id, c]));
  const replaced = new Set(
    evidence.issues.flatMap((i) => (i.replaces ? [key(i.replaces.sheet, i.replaces.revision)] : [])),
  );
  const readingOf = new Map(measured.map((m) => [`reading ${m.reading.id}`, m]));
  const { groups, notes, unclaimed } = pair(survey, draft.elements, known);

  /** What the originals say about one property, and why it cannot be relied on. */
  function originalOf(o, property) {
    const own = measured.filter((m) => m.reading.object === o.object && m.reading.property === property);
    const written = facts.get(key(o.object, property));
    const drawn = facts.get(key(o.object, drawnAs(property)));
    const cite = written?.sources.map(({ statement, value, unit, kind, sheet, revision, at, carriedTo }) => ({
      ...{ statement, value, unit, kind, sheet, revision, at },
      ...(carriedTo && { carriedTo }),
    }));
    const originals = [...(cite ?? []), ...own.map((m) => m.original)];
    const no = (reason) => ({ originals, reason });
    const here = known.get(o.object);
    if (!here) return no("nobody read this object on the originals");
    if (here.level !== o.level) return no(`the record has it on storey ${here.level}, the checklist on ${o.level}`);
    const astray = own.find((m) => m.view.level !== o.level);
    if (astray) return no(`${astray.reading.id} was read on a view of storey ${astray.view.level}`);
    for (const fact of [written, drawn]) if (blocking[fact?.status]) return no(blocking[fact.status]);
    const says = (fact) => fact && fact.value !== null;
    if (says(written) && lengths[written.unit][0] !== "length") return no(`${written.unit} is not a length`);
    const label = says(written) ? written.value * lengths[written.unit][1] : null;
    const live = says(drawn)
      ? drawn.sources.map((s) => readingOf.get(s.statement)).filter((m) => m?.reading.by === "measured")
      : [];
    if (drawn?.sourcesLeftOut) return no(`more than ${drawn.sources.length} readings of one property`);
    if (label === null && !live.length) {
      const bad = own.flatMap((m) => m.wrong);
      return no(bad[0] ?? noUse[written?.status] ?? noUse[drawn?.status] ?? "nobody read this on the originals");
    }
    // Somebody who looked at the drawing and the label can say which one counts.
    const seen = new Set(
      (written?.confirmedBy ?? []).flatMap((id) =>
        confirmations.get(id).saw.map((p) => key(p.sheet, p.revision, p.at)),
      ),
    );
    const looked = ({ where: p }) => seen.has(key(p.sheet, p.revision, p.at));
    // A measurement that was thrown out may have said something else. A replaced sheet has no say any more.
    const thrown = own.find(
      (m) =>
        m.reading.by === "measured" &&
        m.wrong.length &&
        !replaced.has(key(m.view.sheet, m.view.revision)) &&
        !looked(m),
    );
    if (thrown)
      return {
        ...no(label === null ? thrown.wrong[0] : `${thrown.reading.id} cannot be used: ${thrown.wrong[0]}`),
        ...(label !== null && { values: [label] }),
      };
    const against = label !== null && live.find((m) => !within(distance(property, label, m.value), tolerance));
    if (against) {
      if (!live.every(looked))
        return {
          ...no(`the label says ${round(label)} and the drawing measures ${round(against.value)}`),
          values: [label, against.value],
        };
      return { originals, values: [label], open: [] };
    }
    const verified = label !== null || live.some((m) => !m.open.length);
    const values = [...(label === null ? [] : [label]), ...live.map((m) => m.value)];
    return { originals, values, live, open: verified ? [] : live[0].open };
  }

  function compareOne(o, property, element, group) {
    const original = originalOf(o, property);
    const has = element?.[property];
    const value = has?.mm ?? null;
    const shown = (v) => (Array.isArray(v) ? v.map((p) => p.map(round)) : round(v));
    const row = (status, more) => {
      const { reason, offMm, ...rest } = more ?? {};
      return {
        property,
        status,
        checked: status === KEPT && !reason,
        draft: value === null ? null : shown(value),
        ...(offMm !== undefined && { offMm: round(offMm) }),
        ...(reason && { reason }),
        ...rest,
        ...clip("originals", original.originals),
      };
    };
    if (group.match === "not in the draft") return row(MISSING, { reason: "not in the draft" });
    if (group.match !== "one to one") return row(UNKNOWN, { reason: `${group.match}, so no one element answers` });
    if (!Object.hasOwn(element, property)) return row(UNKNOWN, { reason: `a ${element.kind} has no ${property}` });
    if (has.reason) return row(UNKNOWN, { reason: has.reason });
    if (original.reason) {
      const fits = original.values?.map((v) => value !== null && within(distance(property, v, value), tolerance));
      const side = fits && { draftAgreesWith: fits[0] ? "the label" : fits[1] ? "the drawing" : "neither" };
      if (original.values) return row(UNKNOWN, { reason: original.reason, ...side });
      if (value === null) return row(MISSING, { reason: `${original.reason}, and the draft does not state it` });
      // A number in the draft that nobody read on the originals. It is no evidence of anything.
      const unread = !original.originals.length;
      return row(unread ? NUMBER : UNKNOWN, { reason: original.reason });
    }
    if (value === null) return row(MISSING, { reason: "the draft does not state it" });
    const offs = original.values.map((v) => distance(property, v, value));
    const offMm = Math.max(...offs);
    if (!within(offMm, tolerance)) {
      const other = original.live?.find((m) => m.paperLength !== undefined);
      const fits =
        other &&
        [...views.values()].find(
          (v) => v.scale && v.view !== other.view && within(Math.abs(other.paperLength * v.scale - value), tolerance),
        );
      return row(CHANGED, { offMm, ...(fits && { fitsScaleOf: fits.view.id }) });
    }
    // A storey's height runs from floor to floor. It is not a wall's until somebody writes it there.
    if (property === "height" && has.from !== "wall")
      return row(NUMBER, { offMm, reason: `the draft states it on the ${has.from}, not on the wall` });
    return row(KEPT, { offMm, ...(original.open.length && { reason: original.open.join("; ") }) });
  }

  const objects = checklist.objects.map((o) => {
    const group = groups.get(o);
    const [element] = group.match === "one to one" ? group.elements : [];
    const rows = o.properties.map((property) => compareOne(o, property, element, group));
    const notAsked = Object.keys(properties[o.kind]).filter((p) => !o.properties.includes(p));
    const extra = [];
    const differs = (property, draft, original) =>
      extra.push({ property, status: CHANGED, checked: false, draft, original });
    if (element && element.kind !== o.kind) differs("kind", element.kind, o.kind);
    if (element && element.storey !== o.level) differs("level", element.storey, o.level);
    if (element?.gone) {
      extra.push({ ...element.gone, checked: false });
      // The numbers may still agree. They are those of something that is not there.
      for (const [i, line] of rows.entries())
        rows[i] = { ...line, checked: false, reason: line.reason ?? element.gone.reason };
    }
    return {
      ...{ object: o.object, level: o.level, kind: o.kind, match: group.match },
      ...(notes.has(o) && { note: notes.get(o) }),
      ...(group.with.length && clip("sharedWith", group.with)),
      ...clip("elements", group.elements.map(nameOf)),
      properties: [...extra, ...rows],
      ...(notAsked.length && { notAsked }),
    };
  });

  // ---- The other way round ----

  const inScope = (e) => checklist.kinds.includes(e.kind) && (e.storey === null || checklist.levels.includes(e.storey));
  const notOnList = unclaimed.filter(inScope);
  const outside = unclaimed.filter((e) => !inScope(e));
  const listed = new Set(checklist.objects.map((o) => o.object));
  const unlisted = evidence.objects.filter((o) => !listed.has(o.id));
  const readOnly = unlisted.filter((o) => checklist.levels.includes(o.level));
  const elsewhere = unlisted.filter((o) => !checklist.levels.includes(o.level));
  const compared = new Set(Object.values(properties).flatMap(Object.keys));
  const unused = evidence.statements.filter((s) => !compared.has(s.property));
  const layers = survey.views.flatMap((v) =>
    v.layers.filter((l) => !l.read).map((l) => ({ view: v.id, sheet: v.sheet, layer: l.name })),
  );

  const rows = objects.flatMap((o) => o.properties);
  const agreed = objects.filter((o) => o.match === "one to one" && o.properties.every((p) => p.checked)).length;
  const { total } = checklist;
  const why = [
    [text === null, "there is no draft"],
    [checklist.from !== "originals", "the checklist was made from the draft"],
    [total === null, "nobody said how many objects there should be"],
    [total !== null && total !== listed.size, `the checklist names ${listed.size} of ${total} objects`],
    [agreed < objects.length, `${objects.length - agreed} of ${objects.length} listed objects are not fully checked`],
    [notOnList.length, `${notOnList.length} elements of the draft are not on the checklist`],
    [readOnly.length, `${readOnly.length} objects read on the originals are not on the checklist`],
    [draft.diagnostics.W_DIAGNOSTIC_LIMIT, "the draft has more warnings than were listed"],
    [layers.length, `${layers.length} layers were not read`],
    [reviewed.gaps.length, `${reviewed.gaps.length} sheets are missing or unsettled`],
    [reviewed.toClarify.length, `${reviewed.toClarify.length} questions about the originals are open`],
  ];
  const reasons = why.filter(([bad]) => bad).map(([, reason]) => reason);
  return {
    project: evidence.project,
    coverage: {
      complete: !reasons.length,
      reasons,
      scope: { levels: checklist.levels, kinds: checklist.kinds, toleranceMm: tolerance, by: checklist.by },
      total,
      listed: objects.length,
      agreed,
      properties: {
        asked: rows.length,
        checked: rows.filter((r) => r.checked).length,
        ...tally(rows.map((r) => r.status)),
      },
    },
    objects,
    notOnList: {
      ...clip(
        "draft",
        notOnList.map((e) => ({ kind: e.kind, ...nameOf(e) })),
      ),
      ...clip(
        "originals",
        readOnly.map((o) => o.id),
      ),
    },
    notLookedAt: {
      draft: { ...draft.skipped, ...tally(outside.map((e) => `${e.kind} on storey ${e.storey}`)) },
      ...clip(
        "objects",
        elsewhere.map((o) => ({ object: o.id, level: o.level })),
      ),
      ...clip("layers", layers),
      ...clip(
        "statements",
        unused.map((s) => ({ statement: s.id, property: s.property })),
      ),
    },
    views: [...views.values()].map((v) => v.out),
    draft: { diagnostics: draft.diagnostics },
    originals: { gaps: reviewed.gaps, ...clip("toClarify", reviewed.toClarify) },
  };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(
      args.length === 1 || args.length === 2,
      "usage: node compare-input.mjs <survey.json> [draft.arch | draft.json]",
    );
    const load = (file, max) => {
      check(statSync(file).size <= max * 3, `${file} is too large`);
      return readFileSync(file, "utf8");
    };
    const survey = JSON.parse(load(args[0], maxSurvey));
    const draft = args[1] === undefined ? null : load(args[1], maxDraft);
    const report = compareInput(survey, draft, args[1]?.toLowerCase().endsWith(".json"));
    out(JSON.stringify(report, null, 2));
    return report.coverage.complete ? 0 : 1;
  } catch (error) {
    err(error.message);
    return 2;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
