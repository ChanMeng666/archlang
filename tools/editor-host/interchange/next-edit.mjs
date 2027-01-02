// node tools/editor-host/interchange/next-edit.mjs <first.arch> <second.arch> <next width, mm> [traced.json]
// Two plans can export the same files and still part at the next edit. For the source, the plan that
// comes back through Plan JSON and a tracing of the sheet, say what each can still tell the next person.
import { readFileSync, statSync } from "node:fs";
import {
  compile,
  isOptionalDepError,
  planFromJson,
  planToJson,
  renderPng,
  resolvePlan,
  toDxf,
  toPdf,
} from "@chanmeng666/archlang";
import { draft, load, nativeCentre } from "../../quantity-review/basis.mjs";
import { compareWalls } from "../../quantity-review/wall-changes.mjs";
import { isMain } from "../../solver-host/native.mjs";
import { check } from "../../solver-host/review.mjs";

const maxText = 65_536;
const maxOpenings = 64;
/** basis.mjs counts lengths in 0.00001 mm. */
const UNIT = 100_000;
/** Positions are whole millimetres after rounding, so two distances this close read the same next edit. */
const POSITION = 1;
const near = (a, b, mm = 0.001) => Math.abs(a - b) <= mm;
const round = (mm) => Math.round(mm * 1000) / 1000 || 0;

export const KEPT = "kept";
export const NUMBER = "number only";
export const MISSING = "not expressed";
export const UNKNOWN = "cannot tell";
export const CHANGED = "changed";
const COORDINATE = "written as a coordinate";

// ---- What a plan says ----

const kinds = new Set(["door", "window", "opening"]);

/** The statements of `plan`, by the span that each resolved element keeps. Only the top level is read. */
const statements = (plan) => new Map(plan.body.map((node) => [`${node.span?.start}:${node.span?.end}`, node]));

/** The rectangle the walls stand on. Two walls on one side, or a fifth wall, would need a choice. */
function outline(walls) {
  const edges = walls.flatMap(({ points, closed, arcs }) => {
    check(!arcs, "expected straight walls");
    const ring = closed ? [...points, points[0]] : points;
    return ring.slice(1).map((to, i) => [ring[i], to]);
  });
  check(edges.length === 4, "expected four straight walls around one rectangle");
  const [xs, ys] = ["x", "y"].map((k) => edges.flat().map((p) => p[k]));
  const box = { west: Math.min(...xs), east: Math.max(...xs), north: Math.min(...ys), south: Math.max(...ys) };
  const sides = new Set(edges.map(([a, b]) => `${cornerAt(a, box)}${cornerAt(b, box)}`).map(sideNamed));
  check(sides.size === 4 && !sides.has(undefined), "expected four straight walls around one rectangle");
  return box;
}

const sideNamed = (pair) =>
  ({
    nwne: "north",
    nenw: "north",
    nese: "east",
    sene: "east",
    swse: "south",
    sesw: "south",
    swnw: "west",
    nwsw: "west",
  })[pair];
function cornerAt({ x, y }, box) {
  const ns = near(y, box.north) ? "n" : near(y, box.south) ? "s" : "";
  const ew = near(x, box.west) ? "w" : near(x, box.east) ? "e" : "";
  return ns && ew ? ns + ew : "";
}

/** The reason the author wrote for where an opening stands. A coordinate is not a reason. */
function relationOf(stmt, opening, box) {
  if (stmt.at) return { reason: COORDINATE };
  const pos = stmt.attach?.pos;
  if (!pos) return { reason: "placed by a form not read here" };
  if (pos.kind === "center") return { relation: { kind: "centred" } };
  if (pos.kind !== "mm" && (pos.kind !== "from" || !pos.from.word || pos.jamb))
    return { reason: "placed by a form not read here" };
  // An expression can read the room's size, and then it is not a fixed distance.
  if (pos.value.t !== "num") return { reason: "its distance is an expression, which is not read here" };
  const { a, b } = opening.host;
  // On a wall, the start is its first point. On a room's edge it is the smaller x or y.
  const edge = stmt.attach.wall.includes(".");
  const [start, end] = edge && (a.x > b.x || a.y > b.y) ? [b, a] : [a, b];
  const from = pos.kind === "from" && pos.from.word === "end" ? end : start;
  return { relation: { kind: "distance", corner: cornerAt(from, box), sum: pos.value.value } };
}

/** Where that reason puts the centre in any rectangle. This reads no layout from the compiler. */
function centreBy(relation, side, box) {
  const [from, to] = { north: ["nw", "ne"], east: ["ne", "se"], south: ["sw", "se"], west: ["nw", "sw"] }[side];
  const size = { width: box.east - box.west, depth: box.south - box.north };
  const [x, y] = nativeCentre(relation, { wall: "host" }, { walls: [{ id: "host", from, to }] }, size);
  return [round(x + box.west), round(y + box.north)];
}

/** `world` serves the imported files, when the plan has any. */
export function read(source, world) {
  check(typeof source === "string" && source.length <= maxText, "missing or oversized source");
  const { plan, ir, levels, diagnostics } = resolvePlan(source, { world });
  const error = diagnostics.find((d) => d.severity === "error");
  check(ir && !error, `does not resolve${error ? `: ${error.code}` : ""}`);
  check(!levels?.length, "expected one storey with no level block");
  const box = outline(ir.walls);
  const found = statements(plan);
  const rooms = ir.elements.filter((e) => e.kind === "room");
  // A span from an imported file would point at some other text of this one.
  const own = (e) => !e.span || found.has(`${e.span.start}:${e.span.end}`);
  check(!world || [...ir.walls, ...rooms].every(own), "a wall or a room comes from an imported file");
  const openings = new Map();
  for (const e of ir.elements) {
    if (!kinds.has(e.kind)) continue;
    check(openings.size < maxOpenings, `more than ${maxOpenings} openings`);
    const stmt = found.get(`${e.span?.start}:${e.span?.end}`);
    check(stmt && stmt.kind === e.kind && e.host, `${e.id} is not a plain statement on a wall`);
    check(!openings.has(e.id), `two openings named ${e.id}`);
    const side = sideNamed(`${cornerAt(e.host.a, box)}${cornerAt(e.host.b, box)}`);

    check(near(side === "north" || side === "south" ? e.at.y : e.at.x, box[side]), `${e.id} stands off its wall`);
    const { relation, reason } = relationOf(stmt, e, box);
    const centre = [round(e.at.x), round(e.at.y)];
    if (relation) {
      const again = centreBy(relation, side, box);
      check(
        again.every((mm, i) => near(mm, centre[i], POSITION)),
        `${e.id} does not stand where its words put it`,
      );
    }
    const height = (key) => ({ mm: e[key] ?? null, written: stmt[key] !== undefined });
    openings.set(e.id, {
      kind: e.kind,
      type: e.kind === "door" ? (e.doorKind ?? "hinged") : null,
      side,
      centre,
      width: e.width,
      relation,
      reason,
      sill: height("sill"),
      head: height("head"),
    });
  }
  return { source, world, box, openings, rooms, walls: ir.walls };
}

// ---- The next edit ----

/** Move one side by rewriting its numbers in the walls and rooms. Openings are left alone. */
export function moveSide(now, side, to) {
  const old = now.box[side];
  const next = { ...now.box, [side]: to };
  const spans = [...now.walls, ...now.rooms].map((e) => e.span).filter(Boolean);
  const unique = [...new Map(spans.map((s) => [s.start, s])).values()].sort((a, b) => b.start - a.start);
  const point = (all, x, rest) => (Number(x) === old ? `(${to}${rest}` : all);
  const size = (all, width) =>
    near(Number(width), now.box.east - now.box.west) ? `size ${round(next.east - next.west)}x` : all;
  const wall = /\((-?[\d.]+)(\s*,\s*-?[\d.]+\))/g;
  let source = now.source;
  for (const { start, end } of unique) {
    const text = source.slice(start, end);
    // A room's label comes after its size, so only the first match can be its geometry.
    const edited = text.startsWith("room")
      ? text.replace(/\((-?[\d.]+)(\s*,\s*-?[\d.]+\))/, point).replace(/\bsize ([\d.]+)x/, size)
      : text.replace(wall, point);
    source = source.slice(0, start) + edited + source.slice(end);
  }
  const moved = read(source, now.world);
  check(JSON.stringify(moved.box) === JSON.stringify(next), `cannot move the ${side} side by its numbers alone`);
  return moved;
}

/** The two edits. The second tells a distance from the west end from a coordinate that happens to match. */
const editsOf = (box, width) => {
  const by = width - (box.east - box.west);
  return [
    { side: "east", to: box.east + by },
    { side: "west", to: box.west - by },
  ];
};

/** Two centres this close are one place: a plan's grid and whole millimetres move a centre that much. */
export const samePlace = (a, b) => a.every((mm, i) => near(mm, b[i], POSITION));

/** What each opening should do, from the source's own words, and what this draft does. */
export function nextEdits(original, plan, width) {
  return editsOf(original.box, width).map(({ side, to }) => {
    const next = { ...original.box, [side]: to };
    let moved;
    let refused;
    try {
      moved = moveSide(plan, side, to);
    } catch (error) {
      refused = error.message;
    }
    const openings = [...original.openings].map(([id, o]) => {
      const expected = o.relation ? centreBy(o.relation, o.side, next) : null;
      const got = moved?.openings.get(id)?.centre ?? null;
      const agrees = expected && got ? samePlace(expected, got) : null;
      return { id, expected, got, agrees };
    });
    return { side, to, ...(refused && { refused }), openings };
  });
}

// ---- What came back ----

const row = (object, property, status, source, received, reason) => ({
  object,
  property,
  status,
  source,
  received,
  ...(reason && { reason }),
});
const sameRelation = (a, b) => a.kind === b.kind && a.corner === b.corner && near(a.sum ?? 0, b.sum ?? 0, POSITION);
const worded = (o) =>
  o.relation?.kind === "distance" ? `${round(o.relation.sum)} from ${o.relation.corner}` : (o.relation?.kind ?? null);

function position(id, a, b) {
  const say = (status, reason) => row(id, "position follows", status, worded(a), worded(b), reason);
  if (!a.relation) return say(UNKNOWN, `source: ${a.reason}`);
  // Only a coordinate is a bare number. Another form may still hold a reason that is not read here.
  if (!b.relation) return say(b.reason === COORDINATE ? NUMBER : UNKNOWN, b.reason);
  return a.side === b.side && sameRelation(a.relation, b.relation) ? say(KEPT) : say(CHANGED);
}

function written(id, property, a, b) {
  const say = (status, reason) => row(id, property, status, a.written ? a.mm : null, b.written ? b.mm : null, reason);
  if (!b.written) return say(MISSING, a.written ? "the source states it" : "not written in either plan");
  if (!a.written) return say(NUMBER, "not written in the source, so nobody decided this number");
  return near(a.mm, b.mm) ? say(KEPT) : say(CHANGED);
}

/** AF138 pairs the walls and sorts their facts. Here that is read as what the next person can rely on. */
function wallRows(before, after) {
  const { rows = [], gaps = [] } = compareWalls(before, after);
  const height = ({ match, reason, before: [a], after: [b], ...lists }) => {
    const id = (a ?? b).id;
    const say = (status, why) => row(id, "height", status, a?.height.mm ?? null, b?.height.mm ?? null, why);
    if (match !== "matched") return say(match === "only before" ? MISSING : UNKNOWN, reason);
    const has = (list) => lists[list].some((f) => f.field === "height");
    if (has("value")) return say(CHANGED);
    if (b.height.mm === null)
      return say(MISSING, a.height.mm === null ? "not written in either plan" : "the source states it");
    if (a.height.mm === null) return say(NUMBER, "not written in the source, so nobody decided this number");
    return a.height.from === b.height.from ? say(KEPT) : say(NUMBER, `the source states it on the ${a.height.from}`);
  };
  const others = ({ match, before: [a], ...lists }) =>
    match !== "matched"
      ? []
      : ["thickness", "status", "line"].map((field) => {
          const [value, basis] = [lists.value, lists.basis].map((list) => list.find((f) => f.field === field));
          const found = value ?? basis;
          const status = value ? CHANGED : basis ? NUMBER : KEPT;
          return row(a.id, field, status, found?.before, found?.after, basis && "the same, stated another way");
        });
  return [
    ...rows.flatMap((r) => [height(r), ...others(r)]),
    ...gaps.map((gap) => row(gap.side ?? "plan", "height", UNKNOWN, null, null, gap.reason)),
  ];
}

/** Two doors are the same kind. A sliding one that came back hinged is another type of door. */
const kindRows = (id, a, b) =>
  ["kind", "type"]
    .filter((field) => field === "kind" || (a.type && b.type))
    .map((field) =>
      row(id, field === "kind" ? field : "door type", a[field] === b[field] ? KEPT : CHANGED, a[field], b[field]),
    );

const sizeRows = (a, b, status, mm) =>
  Object.entries({ width: ["west", "east"], depth: ["north", "south"] }).map(([property, [from, to]]) => {
    const [x, y] = [a, b].map((box) => round(box[to] - box[from]));
    return row("plan", property, near(x, y, mm) ? status : CHANGED, x, y);
  });

/** Compare a returned plan with its source, property by property. */
export function compareReturned(source, returned) {
  const [a, b] = [read(source), read(returned)];
  const rows = [...a.openings].flatMap(([id, o]) => {
    const back = b.openings.get(id);
    if (!back) return [row(id, "opening", MISSING, o.centre, null, "no opening with this id came back")];
    const number = (property, x, y) =>
      row(id, property, JSON.stringify(x) === JSON.stringify(y) ? KEPT : CHANGED, x, y);
    return [
      ...kindRows(id, o, back),
      position(id, o, back),
      number("centre", o.centre, back.centre),
      number("width", o.width, back.width),
      written(id, "sill", o.sill, back.sill),
      written(id, "head", o.head, back.head),
    ];
  });
  for (const [id, o] of b.openings)
    if (!a.openings.has(id)) rows.push(row(id, "opening", CHANGED, null, o.centre, "not in the source"));
  return [...sizeRows(a.box, b.box, KEPT), ...rows, ...wallRows(source, returned)];
}

export function throughPlanJson(source) {
  const { json, dropped = [], diagnostics } = planToJson(source);
  check(json, `no Plan JSON${diagnostics[0] ? `: ${diagnostics[0].code}` : ""}`);
  // Only the text crosses, as it would between two programs.
  const back = planFromJson(JSON.parse(JSON.stringify(json)));
  check(back.source && !back.diagnostics.some((d) => d.severity === "error"), "Plan JSON did not read back");
  return { source: back.source, dropped };
}

/** The receiver has one sheet and measured it. AF137 decides whether a note on it gives a reason. */
export function fromTracing(record, source, width) {
  const plan = read(source);
  let traced = null;
  let why;
  try {
    traced = draft(record);
    if (!traced.source) why = traced.openings[0]?.reasons ?? ["the tracing gives no coordinates"];
  } catch (error) {
    why = [error.message];
  }
  const rows = [];
  const openings = [];
  const inMm = (where) => traced.conversions.find((c) => c.where === where).mm;
  if (why)
    for (const property of ["width", "depth"]) rows.push(row("plan", property, UNKNOWN, null, null, why.join("; ")));
  else {
    const shell = { west: 0, north: 0, east: inMm("shell.width"), south: inMm("shell.depth") };
    rows.push(...sizeRows(plan.box, shell, NUMBER, 1));
  }
  for (const [id, o] of plan.openings) {
    const seen = traced?.openings.find((t) => t.id === id);
    const held = record?.openings?.find?.((t) => t?.id === id && t.level === record.frame?.level);
    if (why || !seen || !held) {
      const reason = why ? why.join("; ") : "no opening with this id was traced";
      for (const property of ["kind", "position follows", "centre", "width"])
        rows.push(row(id, property, why ? UNKNOWN : MISSING, null, null, reason));
    } else {
      const mm = (where) => inMm(`${id}.${where}`);
      const wall = record.walls.find((w) => w.id === held.wall);
      const side = sideNamed(`${wall.from}${wall.to}`);
      const relation = seen.relation && { ...seen.relation, sum: (seen.relation.sum ?? 0) / UNIT };
      const back = { side, relation, reason: seen.reasons.join("; ") };
      rows.push(
        seen.relation ? position(id, o, back) : row(id, "position follows", UNKNOWN, worded(o), null, back.reason),
      );
      // The tracing starts at the northwest corner of the walls.
      const centre = [round(mm("x") + plan.box.west), round(mm("y") + plan.box.north)];
      // The record calls a door by its type, as in "barn door".
      const [, type] = /^(.+) door$/.exec(held.kind) ?? [];
      rows.push(...kindRows(id, o, type ? { kind: "door", type } : { kind: held.kind, type: null }));
      const fits = (a, b) => (near(a, b, 1) ? NUMBER : CHANGED);
      rows.push(
        row(id, "centre", centre.every((c, i) => near(c, o.centre[i], POSITION)) ? NUMBER : CHANGED, o.centre, centre),
      );
      rows.push(row(id, "width", fits(o.width, mm("width")), o.width, mm("width")));
      openings.push({ id, side, relation });
    }
    for (const property of ["sill", "head"])
      rows.push(row(id, property, MISSING, o[property].written ? o[property].mm : null, null, "not on a floor plan"));
  }
  for (const { id } of why ? [] : traced.openings)
    if (!plan.openings.has(id)) {
      const centre = [round(inMm(`${id}.x`) + plan.box.west), round(inMm(`${id}.y`) + plan.box.north)];
      rows.push(row(id, "opening", CHANGED, null, centre, "traced, and not in the source"));
    }
  rows.push(row("walls", "height", MISSING, null, null, "not on a floor plan"));
  const next = editsOf(plan.box, width).map(({ side, to }) => ({
    side,
    to,
    openings: [...plan.openings].map(([id, o]) => {
      const box = { ...plan.box, [side]: to };
      const expected = o.relation ? centreBy(o.relation, o.side, box) : null;
      const seen = openings.find((t) => t.id === id);
      const got = seen?.relation ? centreBy(seen.relation, seen.side, box) : null;
      const agrees = expected && got ? expected.every((mm, i) => near(mm, got[i], POSITION)) : null;
      return { id, expected, got, agrees };
    }),
  }));
  return { properties: rows, next };
}

// ---- The same files? ----

export const exporters = {
  svg: (drawing) => drawing.svg,
  dxf: (drawing) => toDxf(drawing.scene),
  png: (drawing) => renderPng(drawing.scene),
  pdf: (drawing) => toPdf(drawing.scene),
};

/** Compare byte for byte. A format whose package is missing was not compared, which is not "same". */
export async function compareFiles(first, second, formats = exporters) {
  const drawings = [first, second].map((source) => {
    const drawing = compile(source);
    check(drawing.scene?.sheet, "expected a plan that compiles on a paper size");
    return drawing;
  });
  const out = {};
  for (const [format, write] of Object.entries(formats)) {
    try {
      const [a, b] = [Buffer.from(await write(drawings[0])), Buffer.from(await write(drawings[1]))];
      check(a.length && b.length, "the exporter wrote an empty file");
      out[format] = { status: a.equals(b) ? "same" : "different" };
    } catch (error) {
      out[format] = { status: isOptionalDepError(error) ? "not run" : "failed", reason: error.message };
    }
  }
  return out;
}

export function followOn(source, width, record) {
  const original = read(source);
  check(Number.isFinite(width) && width > original.box.east - original.box.west, "expected a wider plan");
  const { source: returned, dropped } = throughPlanJson(source);
  return {
    source: { next: nextEdits(original, original, width) },
    planJson: {
      properties: compareReturned(source, returned),
      dropped,
      next: nextEdits(original, read(returned), width),
      source: returned,
    },
    drawing: record ? fromTracing(record, source, width) : { status: "not run", reason: "no tracing was given" },
  };
}

export async function report(first, second, width, record, formats) {
  // Read both first. Past a limit nothing is drawn.
  for (const source of [first, second]) read(source);
  return {
    files: await compareFiles(first, second, formats),
    walls: compareWalls(first, second),
    drafts: [first, second].map((source) => followOn(source, width, record)),
  };
}

export async function main(args, out = console.log, err = console.error) {
  try {
    check(
      args.length === 3 || args.length === 4,
      "usage: node next-edit.mjs <first.arch> <second.arch> <width> [traced.json]",
    );
    const sources = args.slice(0, 2).map((file) => {
      check(statSync(file).size <= maxText * 3, "missing or oversized source");
      return readFileSync(file, "utf8");
    });
    const record = args[3] === undefined ? undefined : load(args[3]);
    out(JSON.stringify(await report(...sources, Number(args[2]), record), null, 2));
    return 0;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
