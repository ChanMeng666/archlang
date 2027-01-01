// node tools/quantity-review/basis.mjs <first.json> <second.json> <next width>
// Two traced records can draw the same plan. Report why each opening sits where it does,
// and leave it pending unless the record itself says so. Coordinates never supply a reason.
import { readFileSync, statSync } from "node:fs";
import { compile, resolvePlan } from "@chanmeng666/archlang";
import { compare } from "../host-side/replay.mjs";
import { convert, exportFiles } from "../solver-host/arch.mjs";
import { host, isMain, nativeReview, solve } from "../solver-host/native.mjs";
import { existing } from "../solver-host/replay.mjs";
import { check, readPage } from "../solver-host/review.mjs";

const maxText = 8192;

// Exact lengths are integers of 0.00001 mm: four decimals of an inch (25.4 mm) still fit.
const UNIT = 100_000;
const pattern = /^(?:(\d{1,6}(?:\.\d{1,4})?)ft)?(?:(\d{1,6}(?:\.\d{1,4})?)in)?$/;
const metric = /^(\d{1,6}(?:\.\d{1,4})?)mm$/;
const tenThousandths = (digits = "0") => Math.round(Number(digits) * 10_000);
const inches = (text) => {
  const [, ft, inch] = pattern.exec(text);
  return tenThousandths(ft) * 12 + tenThousandths(inch);
};

function exact(text) {
  check(typeof text === "string" && text.length > 0 && text.length <= 24, "missing or long length");
  const mm = metric.exec(text);
  if (mm) return tenThousandths(mm[1]) * 10;
  check(pattern.test(text), `expected ft, in or mm, got ${JSON.stringify(text)}`);
  return inches(text) * 254;
}

// Add a chain of dimensions before anything is rounded, then write the sum as one literal.
function total(parts) {
  check(Array.isArray(parts) && parts.length > 0 && parts.length <= 64, "expected 1 to 64 chained dimensions");
  const sum = parts.reduce((mm, part) => mm + exact(part), 0);
  if (parts.length === 1) return { sum, literal: parts[0] };
  const inMm = parts.filter((part) => metric.test(part)).length;
  check(inMm === 0 || inMm === parts.length, "mixed units in one chain");
  if (inMm) return { sum, literal: `${sum / UNIT}mm` };
  return { sum, literal: `${parts.reduce((n, part) => n + inches(part), 0) / 10_000}in` };
}

// Ask the compiler what each literal becomes. The residual is its value minus the exact length.
function conversions(rows) {
  const literals = [...new Set(rows.flatMap(({ written, literal }) => [...written, literal]))];
  const { ir } = resolvePlan(
    `plan "Lengths" { ${literals.map((text, i) => `dim (0,${i})->(${text},${i}) offset 1`).join("\n")} }`,
  );
  check(ir?.elements.length === literals.length, "a length did not compile");
  const mm = new Map(literals.map((text, i) => [text, ir.elements[i].to.x]));
  return rows.map(({ where, written, literal }) => {
    const sum = written.reduce((n, part) => n + exact(part), 0);
    const residual = (value) => (Math.round(value * UNIT) - sum) / UNIT;
    const row = {
      where,
      written,
      literal,
      exactMm: sum / UNIT,
      mm: mm.get(literal),
      residualMm: residual(mm.get(literal)),
    };
    if (written.length === 1) return row;
    const separately = written.reduce((n, part) => n + mm.get(part), 0);
    return { ...row, roundedSeparately: { mm: separately, residualMm: residual(separately) } };
  });
}

// Refuse anything this example does not read instead of dropping it.
function fields(object, where, required, optional = []) {
  check(object && typeof object === "object" && !Array.isArray(object), `${where} missing`);
  for (const key of required) check(Object.hasOwn(object, key), `${where}.${key} missing`);
  const unread = Object.keys(object).find((key) => !required.includes(key) && !optional.includes(key));
  check(unread === undefined, `unsupported field on ${where}: ${String(unread).slice(0, 32)}`);
}
function list(items, where, min, max) {
  check(Array.isArray(items) && items.length >= min && items.length <= max, `${where}: expected ${min} to ${max}`);
  return items;
}
// Check a length where it is read, before any of it can reach the source text.
function length(value, where) {
  try {
    exact(value);
  } catch (error) {
    throw new Error(`${where}: ${error.message}`);
  }
}
const storey = (level, where) => check(Number.isInteger(level), `${where}.level: expected a whole number`);
const named = (id) => typeof id === "string" && /^[A-Za-z]\w{0,31}$/.test(id);
const text = (s) => typeof s === "string" && s.length <= 80 && !/["\\{}\p{Cc}]/u.test(s);

function validate(record) {
  fields(record, "record", ["project", "revision", "frame", "views", "legend", "shell", "walls", "openings", "basis"]);
  const { project, revision, frame, views, legend, shell, walls, openings, basis } = record;
  check(text(project) && text(revision), "unsupported project or revision text");
  fields(frame, "frame", ["level", "origin", "x", "y"]);
  storey(frame.level, "frame");
  for (const view of list(views, "views", 1, 8)) {
    fields(view, "view", ["id", "page", "kind", "level", "scale", "mirrored", "check"]);
    check(named(view.id) && text(view.page), "unsupported view id or page");
    check(["plan", "detail", "legend"].includes(view.kind), `unsupported view kind on ${view.id}`);
    check(Number.isInteger(view.scale) && view.scale > 0 && view.scale <= 1000, `missing scale on ${view.id}`);
    storey(view.level, view.id);
    fields(view.check, `${view.id}.check`, ["written", "paper"]);
    for (const [key, value] of Object.entries(view.check)) length(value, `${view.id}.check.${key}`);
  }
  check(new Set(views.map((v) => v.id)).size === views.length, "duplicate view");
  fields(legend, "legend", ["view", "symbols"]);
  check(legend.symbols && Object.keys(legend.symbols).length <= 8, "unsupported legend");
  fields(shell, "shell", ["width", "depth", "thickness"], ["overhang"]);
  for (const [key, value] of Object.entries(shell)) length(value, `shell.${key}`);
  for (const wall of list(walls, "walls", 4, 4)) {
    fields(wall, "wall", ["id", "from", "to"]);
    check(named(wall.id) && sideOf(wall), "expected a wall between two neighbouring corners");
  }
  check(new Set(walls.map(sideOf)).size === 4, "expected one wall on each side");
  for (const opening of list(openings, "openings", 1, 8)) {
    fields(opening, "opening", ["id", "level", "kind", "wall", "view", "centre", "width"]);
    check(named(opening.id), "unsupported opening id");
    check(["window", "barn door"].includes(opening.kind), `unsupported kind on ${opening.id}`);
    storey(opening.level, opening.id);
    length(opening.width, `${opening.id}.width`);
    for (const value of list(opening.centre, `${opening.id}.centre`, 2, 2)) length(value, `${opening.id}.centre`);
  }
  const ids = [...walls, ...openings.filter((o) => o.level === frame.level)].map((o) => o.id);
  check(new Set(ids).size === ids.length, "duplicate id");
  for (const note of list(basis, "basis", 0, 16)) {
    fields(note, "basis", ["opening", "level", "view", "on", "symbol"], ["from", "to", "parts", "note"]);
    storey(note.level, "basis");
    check(note.note === undefined || text(note.note), "unsupported note text");
    check(
      openings.some((o) => o.id === note.opening),
      `basis for an unknown opening ${String(note.opening).slice(0, 32)}`,
    );
    if (note.from !== undefined) fields(note.from, "basis.from", ["end", "point"]);
  }
}

// Corners in drawing terms. Each side of the room has one compass name and two named ends.
const corners = { nw: [0, 0], ne: [1, 0], se: [1, 1], sw: [0, 1] };
const sides = {
  north: { west: "nw", east: "ne" },
  east: { north: "ne", south: "se" },
  south: { west: "sw", east: "se" },
  west: { north: "nw", south: "sw" },
};
const sideOf = ({ from, to }) =>
  Object.keys(sides).find((side) => from !== to && Object.values(sides[side]).every((c) => c === from || c === to));

const at = (corner, { width, depth }) => [corners[corner][0] * width, corners[corner][1] * depth];
const same = ([x, y], [u, v]) => x === u && y === v;
const along = (side) => (side === "north" || side === "south" ? 0 : 1);

// The written length and its trace on paper must give the scale this view claims.
function viewIssues(view, level) {
  const issues = [];
  const { written, paper } = view.check;
  if (exact(paper) * view.scale !== exact(written))
    issues.push(`${view.id}: ${paper} on paper at 1:${view.scale} is not the ${written} written there`);
  if (view.mirrored !== false) issues.push(`${view.id}: mirrored view`);
  if (view.level !== level) issues.push(`${view.id}: drawn for storey ${view.level}`);
  return issues;
}

// One note can settle one relation. Return either that relation or every reason it does not.
function readNote(note, opening, record, size) {
  const { frame, views, legend, walls } = record;
  const issues = [];
  const view = views.find((v) => v.id === note.view);
  const key = views.find((v) => v.id === legend.view);
  if (!view || view.kind === "legend") issues.push("the note is not on a plan or detail");
  else issues.push(...viewIssues(view, frame.level));
  if (key?.kind !== "legend") issues.push("the legend has no legend view");
  else issues.push(...viewIssues(key, frame.level));
  if (note.on !== opening.wall) issues.push(`the note names ${String(note.on).slice(0, 32)}, not ${opening.wall}`);
  const wall = walls.find((w) => w.id === opening.wall);
  const side = sideOf(wall);
  const axis = along(side);
  const centre = exact(opening.centre[axis]);
  const meaning = Object.hasOwn(legend.symbols, note.symbol) ? legend.symbols[note.symbol] : undefined;
  const measured = note.from !== undefined || note.to !== undefined || note.parts !== undefined;
  let relation;
  if (meaning === "centred on wall") {
    if (measured) issues.push("the legend says centred but the note measures a distance");
    else if (centre * 2 !== (axis ? size.depth : size.width))
      issues.push("the traced centre is not the middle of the wall");
    relation = { kind: "centred" };
  } else if (meaning === "distance from wall end") {
    if (!note.from || !note.parts) return { issues: [...issues, "the legend says distance but the note has none"] };
    if (note.to !== "centre") issues.push("the distance does not run to the centre");
    const corner = Object.hasOwn(sides[side], note.from.end) ? sides[side][note.from.end] : undefined;
    const point = list(note.from.point, "basis.from.point", 2, 2).map(exact);
    const { sum, literal } = total(note.parts);
    if (!corner) issues.push(`${opening.wall} has no ${String(note.from.end).slice(0, 32)} end`);
    else if (!same(point, at(corner, size))) issues.push(`the distance starts away from the ${note.from.end} end`);
    else if (Math.abs(centre - at(corner, size)[axis]) !== sum) issues.push("the distance misses the traced centre");
    relation = { kind: "distance", end: note.from.end, corner, sum, literal, parts: note.parts };
  } else issues.push("the legend does not explain this symbol");
  return { issues, relation };
}

// Equal numbers on two notes are not one reason: 10 ft from each end is not "centred".
function relationOf(opening, record, size) {
  const notes = record.basis.filter((note) => note.opening === opening.id);
  if (!notes.length) return { issues: ["coordinates only, no note says what the opening follows"] };
  const elsewhere =
    notes.some((note) => note.level !== opening.level) ||
    record.openings.some((o) => o.id === opening.id && o.level !== opening.level);
  const issues = elsewhere ? [`${opening.id} also names an opening on another storey`] : [];
  const read = notes.map((note) => readNote(note, opening, record, size));
  issues.push(...new Set(read.flatMap((r) => r.issues)));
  const [first] = read;
  const key = (r) => JSON.stringify([r?.kind, r?.end, r?.sum]);
  if (read.some((r) => key(r.relation) !== key(first.relation))) issues.push("the notes give different relations");
  return issues.length ? { issues } : { issues, relation: first.relation };
}

// Without ArchLang: where the centre goes along the wall when the room changes size.
export function nativeCentre(relation, opening, record, next) {
  if (!relation) return null;
  const wall = record.walls.find((w) => w.id === opening.wall);
  const axis = along(sideOf(wall));
  const centre = at(wall.from, next);
  if (relation.kind === "centred") centre[axis] = (axis ? next.depth : next.width) / 2;
  else centre[axis] = Math.abs(at(relation.corner, next)[axis] - relation.sum);
  return centre;
}

// Use only syntax that already exists. A pending opening keeps its coordinate along the wall.
function statement(opening, relation, record) {
  const wall = record.walls.find((w) => w.id === opening.wall);
  const head = `${opening.kind === "window" ? "window" : "door"} id=${opening.id}${opening.kind === "window" ? "" : " barn"}`;
  if (relation?.kind === "centred") return `${head} on ${wall.id} at center width ${opening.width}`;
  if (relation) {
    const end = relation.corner === wall.from ? "start" : "end";
    return `${head} on ${wall.id} at ${relation.literal} from ${end} width ${opening.width}`;
  }
  const point = corners[wall.from].map((c, i) => (c ? ["width", "depth"][i] : "0"));
  const axis = along(sideOf(wall));
  point[axis] = opening.centre[axis];
  return `${head} at (${point}) width ${opening.width} wall ${wall.id}`;
}

function write(record, rows) {
  const { project, revision, frame, shell, walls } = record;
  const point = (corner) => `(${corners[corner].map((c, i) => (c ? ["width", "depth"][i] : "0"))})`;
  const lines = walls.map(
    (w) => `wall id=${w.id} exterior thickness ${shell.thickness} { ${point(w.from)} ${point(w.to)} }`,
  );
  // Keep the warning with the plan when it travels without this report. Fixed words only.
  for (const row of rows) {
    if (!row.relation) lines.push("# PENDING: traced coordinate only. What the next opening follows is not known.");
    lines.push(row.statement);
  }
  if (shell.overhang !== undefined) {
    const ring = Object.keys(sides).map((side) => walls.find((w) => sideOf(w) === side).id);
    lines.push(`roof overhang ${shell.overhang} wall (${ring})`);
  }
  return `plan "${project} ${revision}" {
  units mm
  let width = ${shell.width}
  let depth = ${shell.depth}
  level ${frame.level} {
    ${lines.join("\n    ")}
  }
}\n`;
}

// The one edit this example makes. The west side is x = 0, so a wider room grows east.
export function resize(source, name, length) {
  exact(length);
  const lines = source.split("\n");
  const line = lines.findIndex((s) => s.startsWith(`  let ${name} = `));
  check(line >= 0, `no ${name} to change`);
  lines[line] = `  let ${name} = ${length}`;
  return lines.join("\n");
}

function drawn(source) {
  const { svg, diagnostics } = compile(source);
  check(!diagnostics.length, `the draft does not compile cleanly: ${diagnostics[0]?.code}`);
  const plan = resolvePlan(source);
  check(plan.levels?.length === 1, "expected one storey");
  return { svg, elements: new Map(plan.levels[0].ir.elements.map((e) => [e.id, e])) };
}

const unread = (record) => [
  ...record.openings.flatMap(({ id, level, kind }) =>
    level !== record.frame.level
      ? [{ object: id, property: "opening", reason: `belongs to storey ${level}, not drawn` }]
      : kind === "window"
        ? [{ object: id, property: "sill and head", reason: "not in the record" }]
        : [
            {
              object: id,
              property: "swing and slide",
              reason: "not in the record, the draft shows the compiler's default",
            },
          ],
  ),
  { object: "walls", property: "height", reason: "not in the record" },
];

export function draft(record) {
  check(JSON.stringify(record)?.length <= maxText, "record too large");
  validate(record);
  const { shell, frame, views, walls } = record;
  const size = { width: exact(shell.width), depth: exact(shell.depth) };
  const here = record.openings.filter((o) => o.level === frame.level);
  // A trace that cannot be placed on this storey gives no coordinates either.
  const issues = [];
  if (frame.x !== "east" || frame.y !== "south" || frame.origin !== "northwest axis corner")
    issues.push("expected x east and y south from the northwest axis corner");
  for (const opening of here) {
    const view = views.find((v) => v.id === opening.view);
    if (view?.kind !== "plan") issues.push(`${opening.id} was not traced from a plan`);
    else issues.push(...viewIssues(view, frame.level));
    const wall = walls.find((w) => w.id === opening.wall);
    check(wall, `${opening.id}: unknown wall`);
    const axis = along(sideOf(wall));
    const centre = opening.centre.map(exact);
    const half = exact(opening.width) / 2;
    if (centre[1 - axis] !== at(wall.from, size)[1 - axis]) issues.push(`${opening.id} is off ${wall.id}`);
    if (centre[axis] < half || centre[axis] + half > (axis ? size.depth : size.width))
      issues.push(`${opening.id} runs past ${wall.id}`);
  }
  const lost = unread(record);
  const pending = (id, reasons) => reasons.map((reason) => ({ object: id, property: "position follows", reason }));
  if (issues.length) {
    const reasons = [...new Set(issues)];
    const openings = here.map(({ id, level, centre }) => ({ id, level, status: "pending", written: centre, reasons }));
    return {
      record,
      size,
      source: null,
      openings,
      unresolved: [...pending("plan", reasons), ...lost],
      conversions: [],
    };
  }
  const openings = here.map((opening) => {
    const { issues: reasons, relation } = relationOf(opening, record, size);
    const evidence = record.basis
      .filter((note) => note.opening === opening.id)
      .map(({ view, ...note }) => {
        const { page, scale } = views.find((v) => v.id === view) ?? {};
        return { page, view, scale, ...note };
      });
    return {
      id: opening.id,
      level: opening.level,
      status: relation ? "mapped" : "pending",
      written: opening.centre,
      relation,
      reasons,
      evidence,
      statement: statement(opening, relation, record),
    };
  });
  const lengths = Object.entries(shell).map(([key, value]) => ({
    where: `shell.${key}`,
    written: [value],
    literal: value,
  }));
  for (const [i, { id, width, centre }] of here.entries()) {
    lengths.push({ where: `${id}.width`, written: [width], literal: width });
    const { relation } = openings[i];
    for (const [axis, value] of centre.entries())
      lengths.push({ where: `${id}.${"xy"[axis]}`, written: [value], literal: value });
    if (relation?.parts)
      lengths.push({ where: `${id}.from ${relation.end}`, written: relation.parts, literal: relation.literal });
  }
  return {
    record,
    size,
    source: write(record, openings),
    openings,
    unresolved: [...openings.flatMap(({ id, reasons }) => pending(id, reasons)), ...lost],
    conversions: conversions(lengths),
  };
}

// The door reading belongs to the host-side example. Keep its reason when it declines to compare.
function doorReadings(before, after) {
  const { rows, status, reason } = compare(before, after, 0);
  if (!rows) return [{ status, reason }];
  return rows.map((row) => ({
    id: row.before?.id,
    host: row.before?.host,
    status: row.status,
    reason: row.reason,
    movedMm: row.delta?.centre,
  }));
}

// Redraw one draft at the new width and compare it with the native arithmetic.
function widen(result, width) {
  const { record, source, size } = result;
  const next = { ...size, width: exact(width) };
  check(next.width > size.width, "expected a wider room");
  const edited = resize(source, "width", width);
  const before = drawn(source);
  const after = drawn(edited);
  const openings = result.openings.map(({ id, relation }) => {
    const opening = record.openings.find((o) => o.id === id && o.level === record.frame.level);
    const native = nativeCentre(relation, opening, record, next);
    const from = before.elements.get(id).at;
    const to = after.elements.get(id).at;
    if (!native) return { id, status: "pending", nativeMm: null };
    // Two rounded literals can each be 0.5 mm away from the exact length.
    const residual = [to.x, to.y].map((mm, i) => (Math.round(mm * UNIT) - native[i]) / UNIT);
    check(
      residual.every((mm) => Math.abs(mm) <= 1),
      `${id}: the draft and the native centre disagree`,
    );
    return {
      id,
      status: "mapped",
      nativeMm: native.map((n) => n / UNIT),
      draftMm: [to.x, to.y],
      residualMm: residual,
      movedMm: [to.x - from.x, to.y - from.y],
    };
  });
  const points = (plan, id) => JSON.stringify(plan.elements.get(id).points);
  return {
    width,
    openings,
    wallsInPlace: record.walls.map((w) => w.id).filter((id) => points(before, id) === points(after, id)),
    doors: doorReadings(source, edited),
    source: edited,
  };
}

// The same gap in the solver example. Its native check accepts both candidates since it reads
// positions only. Make that room 2 m deeper to see which one meant the middle.
export function solverControl() {
  const sources = { source: existing, converted: convert(host) };
  const link = (s) => resolvePlan(s).levels[0].ir.elements.find((e) => e.id === "link").at.y;
  const doors = (rows) => rows.find((o) => o.id === "link").centre;
  return {
    nativeCentres: {
      script: doors(nativeReview(solve()).objects),
      host: doors(nativeReview(host).objects),
      source: doors(readPage(exportFiles(sources.source).page)),
      converted: doors(readPage(exportFiles(sources.converted).page)),
    },
    deeperBy2000: {
      source: link(sources.source.replaceAll("8000", "10000")),
      converted: link(sources.converted.replaceAll("8000", "10000")),
    },
    hostBasis: "pending, host.json stores a jamb offset and no reason",
  };
}

export function review(first, second, width) {
  const drafts = [first, second].map(draft);
  const sources = drafts.map((d) => d.source);
  return {
    sameDrawing: sources.every(Boolean) ? drawn(sources[0]).svg === drawn(sources[1]).svg : null,
    drafts: drafts.map(({ record, size, openings, ...rest }) => ({
      project: record.project,
      revision: record.revision,
      frame: record.frame,
      views: record.views,
      openings: openings.map(({ relation, ...row }) => ({
        ...row,
        follows: relation ? (relation.end ?? "centre") : null,
      })),
      ...rest,
      next: rest.source ? widen({ record, size, openings, ...rest }, width) : null,
    })),
  };
}

export function load(file) {
  check(statSync(file).size <= maxText, "record too large");
  return JSON.parse(readFileSync(file, "utf8"));
}

export function main(args, out = console.log, err = console.error) {
  try {
    const [first, second, width, ...extra] = args;
    check(width && !extra.length, "usage: node basis.mjs <first.json> <second.json> <next width, e.g. 25ft>");
    const report = { ...review(load(first), load(second), width), solverControl: solverControl() };
    out(JSON.stringify(report, null, 2));
    return 0;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
