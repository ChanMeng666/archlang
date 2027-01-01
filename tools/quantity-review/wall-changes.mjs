// node tools/quantity-review/wall-changes.mjs <before.arch> <after.arch>
// A plan comparison can be empty while a wall got taller or was marked for demolition.
// List what has to be checked again on each wall, and never guess which wall a new name belongs to.
import { readFileSync, statSync } from "node:fs";
import { describe, impact, levelBlocks, resolvePlan } from "@chanmeng666/archlang";
import { isMain } from "../solver-host/native.mjs";
import { check } from "../solver-host/review.mjs";

const maxText = 65_536;
const maxWalls = 1000;
const maxPoints = 4000;
const maxName = 128;
// Lines this close are one line when looking for candidates. `impact` allows a move the same 10 mm.
const NEAR = 10;

const clip = (text) => (text.length <= maxName ? text : `${text.slice(0, maxName).replace(/[\uD800-\uDBFF]$/, "")}…`);
const thousandth = (mm) => Math.round(mm * 1000) / 1000;

// Every wall statement by the span its resolved walls keep.
function statements(plan) {
  const found = new Map();
  const seen = new Set();
  const work = [plan];
  while (work.length) {
    const node = work.pop();
    if (typeof node !== "object" || node === null || seen.has(node)) continue;
    seen.add(node);
    if ((node.kind === "wall" || node.kind === "walls") && node.span) {
      found.set(`${node.span.start}:${node.span.end}`, node);
      continue;
    }
    for (const value of node instanceof Map ? node.values() : Object.values(node)) work.push(value);
  }
  return found;
}

// One directed edge per step. `key` is the same for an edge drawn from either end.
function edgesOf({ points, closed }, arcs) {
  // `close` adds no return edge to a wall of two points: the compiler leaves it with two ends.
  const ring = closed && points.length > 2 ? [...points, points[0]] : points;
  return ring.slice(1).flatMap((to, i) => {
    const from = ring[i];
    if (from.x === to.x && from.y === to.y) return [];
    const ends = [from, to].map(({ x, y }) => `${thousandth(x)},${thousandth(y)}`);
    const back = ends[0] > ends[1];
    const bend = to.arc && [to.arc.radius, (to.arc.dir === "cw") !== back, to.arc.major === true];
    const arc = arcs?.[i];
    const length = arc ? arc.r * Math.abs(arc.sweep) : Math.hypot(to.x - from.x, to.y - from.y);
    return [{ from, to, arc, length, forward: ends.join(">"), key: `${ends.sort().join(" ")} ${bend ?? ""}` }];
  });
}

function wallOf(fact, resolved, level, storey, source) {
  const stmt = source.found.get(`${resolved.span?.start}:${resolved.span?.end}`);
  check(stmt && (stmt.kind === "walls") === (fact.source === "rooms"), `no statement found for wall ${fact.id}`);
  check((stmt.material ?? "").length <= maxName, `a name over ${maxName} characters`);
  const text = (span) => source.text.slice(span.start, span.end).replace(/\s+/g, " ");
  // The nearest height anyone wrote. The preview's 3000 mm is used when nobody did, so it is no height here.
  const [from, span] =
    stmt.height !== undefined
      ? ["wall", stmt.heightSpan]
      : storey?.height !== undefined
        ? ["storey", storey.heightSpan]
        : source.plan.height !== undefined
          ? ["plan", source.plan.heightSpan]
          : ["not written"];
  check(from === "not written" || (Number.isFinite(fact.height) && span), `no height read for wall ${fact.id}`);
  const edges = edgesOf(fact, resolved.arcs);
  return {
    id: fact.id,
    level,
    instance: fact.instance ?? null,
    component: fact.component ?? null,
    // A name the author typed. The others are numbered or follow the rooms, so they move with an edit.
    typed: stmt.kind === "wall" && stmt.id !== "",
    source: fact.source,
    follows: [fact.source, ...(fact.between ?? fact.around ?? [])].join(" "),
    height:
      from === "not written"
        ? { mm: null, from, previewMm: resolved.height }
        : { mm: fact.height, from, written: text(span) },
    status: { value: fact.status ?? "existing", written: fact.status !== undefined },
    category: fact.category,
    thickness: fact.thickness,
    // An unknown material word draws the default hatch, so keep the word beside what is drawn.
    hatch: {
      drawn: `${resolved.material} scale ${resolved.hatchScale} angle ${resolved.hatchAngle}`,
      written: stmt.material ?? null,
    },
    load_bearing: resolved.loadBearing === true,
    retaining: resolved.retaining ?? null,
    open: fact.open ? (fact.open.whole ? "whole" : "part") : "none",
    points: fact.points,
    edges,
    length: edges.reduce((mm, e) => mm + e.length, 0),
    line: edges
      .map((e) => e.key)
      .sort()
      .join(" | "),
  };
}

// Read every wall of every storey, or say why not. A partial inventory is no inventory.
export function read(text) {
  try {
    check(typeof text === "string" && text.length <= maxText, "missing or oversized source");
    const facts = describe(text, { facts: ["walls"] });
    const error = facts.diagnostics.find((d) => d.severity === "error");
    check(facts.ok && !error, `does not resolve${error ? `: ${error.code}` : ""}`);
    const { plan, ir, levels } = resolvePlan(text);
    const blocks = new Map(levelBlocks(plan).map((b) => [b.level, b]));
    const source = { text, plan, found: statements(plan) };
    const storeys = levels?.length ? levels : [{ level: null, ir }];
    const walls = [];
    let points = 0;
    for (const { level, ir: storey } of storeys) {
      const rows = (level === null ? facts : facts.levels?.find((l) => l.level === level))?.walls;
      const resolved = (storey.drawn ?? storey).walls;
      check(rows && rows.length === resolved.length, `walls missing on ${place(level)}`);
      check(walls.length + rows.length <= maxWalls, `more than ${maxWalls} walls`);
      points += rows.reduce((n, row) => n + row.points.length, 0);
      check(points <= maxPoints, `more than ${maxPoints} wall points`);
      for (const [i, row] of rows.entries()) {
        check(row.id === resolved[i].id, `walls out of step on ${place(level)}`);
        const names = [row.id, row.category, row.component ?? ""];
        check(
          names.every((name) => name.length <= maxName),
          `a name over ${maxName} characters`,
        );
        walls.push(wallOf(row, resolved[i], level, blocks.get(level), source));
      }
    }
    return { project: facts.plan, storeys: storeys.map((s) => s.level), walls };
  } catch (error) {
    return { unread: error.message };
  }
}

const place = (level) => (level === null ? "the plan" : `storey ${level}`);

// Length of `e` that `f` lies along, on one line or one circle. All of `f` must be near it.
function covered(e, f) {
  if (e.arc || f.arc) return e.arc && f.arc ? coveredArc(e, f) : 0;
  const u = { x: (e.to.x - e.from.x) / e.length, y: (e.to.y - e.from.y) / e.length };
  const off = (p) => Math.abs((p.x - e.from.x) * u.y - (p.y - e.from.y) * u.x);
  if (off(f.from) > NEAR || off(f.to) > NEAR) return 0;
  const along = (p) => (p.x - e.from.x) * u.x + (p.y - e.from.y) * u.y;
  const [p, q] = [along(f.from), along(f.to)];
  const both = Math.min(e.length, Math.max(p, q)) - Math.max(0, Math.min(p, q));
  return both > NEAR ? both : 0;
}
function coveredArc(e, f) {
  const { center, r, start, sweep } = e.arc;
  const middle = f.arc.start + f.arc.sweep / 2;
  const mid = { x: f.arc.center.x + f.arc.r * Math.cos(middle), y: f.arc.center.y + f.arc.r * Math.sin(middle) };
  if ([f.from, mid, f.to].some((p) => Math.abs(Math.hypot(p.x - center.x, p.y - center.y) - r) > NEAR)) return 0;
  // Measure round the circle from where `e` begins. An `f` that begins earlier is found the other way round.
  const turn = 2 * Math.PI * r;
  const at = (Math.atan2(mid.y - center.y, mid.x - center.x) - Math.min(start, start + sweep)) * r - f.length / 2;
  const first = ((at % turn) + turn) % turn;
  const both = Math.min(e.length, first + f.length) - first;
  return both > NEAR ? both : 0;
}
// A short edge can lie along a long one that runs away from it, so ask both ways.
const shared = (e, f) => Math.max(covered(e, f), covered(f, e));
function overlap(a, b) {
  let mm = 0;
  for (const e of a.edges) for (const f of b.edges) mm += shared(e, f);
  return mm;
}

// How each fact compares: another value, the same value for another reason, the same, or nobody knows.
function fieldsOf(a, b) {
  const out = { value: [], basis: [], same: [], unknown: [] };
  const plain = (field, before, after) =>
    before === after ? out.same.push(field) : out.value.push({ field, before, after });
  const [h, k] = [a.height, b.height];
  const height = { field: "height", before: h, after: k };
  if (h.mm === null && k.mm === null)
    out.unknown.push({ ...height, reason: "not written in either draft", inBoth: true });
  else if (h.mm === null || k.mm === null) {
    // One draft states a height and the other leaves it to the preview.
    if ((h.mm ?? h.previewMm) === (k.mm ?? k.previewMm)) out.basis.push(height);
    else out.unknown.push({ ...height, reason: `not written ${h.mm === null ? "before" : "after"}` });
  } else if (h.mm !== k.mm) out.value.push({ ...height, deltaMm: thousandth(k.mm - h.mm) });
  else if (h.from !== k.from || h.written !== k.written) out.basis.push(height);
  else out.same.push("height");

  if (a.status.value !== b.status.value) out.value.push({ field: "status", before: a.status, after: b.status });
  else if (a.status.written !== b.status.written)
    out.basis.push({ field: "status", before: a.status, after: b.status });
  else out.same.push("status");

  for (const field of ["category", "thickness", "load_bearing", "open"]) plain(field, a[field], b[field]);

  const hatch = { field: "hatch", before: a.hatch, after: b.hatch };
  if (a.hatch.drawn !== b.hatch.drawn) out.value.push(hatch);
  else if (a.hatch.written !== b.hatch.written) out.basis.push(hatch);
  else out.same.push("hatch");

  const steps = new Set(a.edges.map((e) => e.forward));
  const turned = a.line === b.line && b.edges.length > 0 && !b.edges.every((e) => steps.has(e.forward));
  const line = ({ points, follows }) => ({ ...ends(points), follows: clip(follows) });
  const lines = { field: "line", before: line(a), after: line(b) };
  const startsSame = JSON.stringify(a.points) === JSON.stringify(b.points);
  if (a.line !== b.line) out.value.push(lines);
  else if (!startsSame || a.follows !== b.follows) out.basis.push(lines);
  else out.same.push("line");

  // `retaining left` is read along the wall, so a wall drawn from its other end names the other side.
  const side = turned && b.retaining ? { left: "right", right: "left" }[b.retaining] : b.retaining;
  if (a.retaining && b.retaining && a.line !== b.line)
    out.unknown.push({ field: "retaining", before: a.retaining, after: b.retaining, reason: "the line moved" });
  else if (a.retaining === side && a.retaining !== b.retaining)
    out.basis.push({ field: "retaining", before: a.retaining, after: b.retaining });
  else if (a.retaining === side) out.same.push("retaining");
  else out.value.push({ field: "retaining", before: a.retaining, after: b.retaining });
  return out;
}

const ends = (points) => ({
  from: [points[0].x, points[0].y],
  to: [points.at(-1).x, points.at(-1).y],
  points: points.length,
});
const shown = ({ id, instance, component, source, points, length, height, status }) => ({
  id,
  instance,
  component,
  source,
  line: { ...ends(points), lengthMm: thousandth(length) },
  height: height.written ? { ...height, written: clip(height.written) } : height,
  status: status.value,
});
const clipped = (rows) =>
  rows.map((row) =>
    row.field !== "height"
      ? row
      : {
          ...row,
          ...Object.fromEntries(
            ["before", "after"].map((s) => [s, row[s].written ? { ...row[s], written: clip(row[s].written) } : row[s]]),
          ),
        },
  );

function countBy(walls, key) {
  const n = new Map();
  for (const w of walls) n.set(key(w), (n.get(key(w)) ?? 0) + 1);
  return n;
}

// Pair one storey's walls. Everything left over is grouped with whatever it could have become.
function pair(before, after, { identical, sameProject }) {
  const nameOf = (w) => JSON.stringify([w.instance, w.component, w.id]);
  const named = new Map(after.map((w) => [nameOf(w), w]));
  const [linesA, linesB] = [before, after].map((walls) => countBy(walls, (w) => w.line));
  const partner = new Map();
  for (const a of before) {
    const b = named.get(nameOf(a));
    if (!b) continue;
    const alone = a.line === b.line && linesA.get(a.line) === 1 && linesB.get(b.line) === 1;
    if (identical || (a.typed && b.typed) || (a.typed === b.typed && alone)) {
      partner.set(a, b);
      partner.set(b, a);
    }
  }
  // A typed name that moved is doubtful when another wall has taken over its old line, or when its
  // new line was another wall's. Read from both sides, so that swapping the drafts changes nothing.
  const doubtful = [];
  const taken = (wall, others) =>
    others.some((r) => {
      if (r === partner.get(wall)) return false;
      const was = partner.get(r);
      if (!was) return overlap(wall, r) > 0;
      return r.line === wall.line && was.line !== r.line;
    });
  for (const a of before) {
    const b = partner.get(a);
    if (b && a.line !== b.line && (taken(a, after) || taken(b, before))) doubtful.push([a, b]);
  }
  for (const [a, b] of doubtful) {
    partner.delete(a);
    partner.delete(b);
  }
  const pairs = before.filter((a) => partner.has(a)).map((a) => [a, partner.get(a)]);
  if (!sameProject) return { pairs: [], groups: pairs.map(([a, b]) => ({ before: [a], after: [b] })), ...rest() };
  return { pairs, ...rest() };

  function rest() {
    const [left, right] = [before, after].map((walls) => walls.filter((w) => !partner.has(w)));
    const links = [...doubtful];
    const linked = new Set();
    const link = (test) => {
      const found = [];
      for (const a of left)
        for (const b of right) if (!linked.has(a) && !linked.has(b) && test(a, b)) found.push([a, b]);
      for (const wall of found.flat()) linked.add(wall);
      links.push(...found);
    };
    link((a, b) => a.line === b.line);
    link((a, b) => overlap(a, b) > 0);
    // Last, a generated name that stayed while its line moved. Inserting a wall shifts these.
    for (const wall of doubtful.flat()) linked.add(wall);
    link((a, b) => nameOf(a) === nameOf(b));
    return { loose: join(left, right, links) };
  }
}

// Walls that share any candidate belong to one question.
function join(left, right, links) {
  const root = new Map([...left, ...right].map((w) => [w, w]));
  const top = (w) => {
    while (root.get(w) !== w) {
      root.set(w, root.get(root.get(w)));
      w = root.get(w);
    }
    return w;
  };
  for (const [a, b] of links) root.set(top(b), top(a));
  const groups = new Map();
  for (const [side, walls] of Object.entries({ before: left, after: right }))
    for (const w of walls) {
      const key = top(w);
      if (!groups.has(key)) groups.set(key, { before: [], after: [] });
      groups.get(key)[side].push(w);
    }
  return [...groups.values()];
}

// Pieces that fill the whole line without covering any of it twice.
function pieces(whole, parts) {
  const slack = NEAR * parts.length;
  const along = parts.reduce((mm, p) => mm + overlap(whole, p), 0);
  const total = parts.reduce((mm, p) => mm + p.length, 0);
  if (Math.abs(along - whole.length) > slack || Math.abs(total - whole.length) > slack) return false;
  return parts.every((p, i) => parts.slice(i + 1).every((q) => overlap(p, q) === 0));
}

function verdict({ before, after }) {
  if (!after.length) return ["only before", "no counterpart found"];
  if (!before.length) return ["only after", "no counterpart found"];
  if (before.length === 1 && after.length === 1) {
    const [[a], [b]] = [before, after];
    const why =
      a.line === b.line ? "on the same line" : overlap(a, b) > 0 ? "on part of the same line" : "under the same name";
    return ["candidate", `one wall ${why}`];
  }
  if (before.length === 1 && pieces(before[0], after)) return ["split", "these pieces fill the old line"];
  if (after.length === 1 && pieces(after[0], before)) return ["merged", "these pieces fill the new line"];
  return ["ambiguous", "more than one wall fits"];
}

// Compare two readings. `coverage` is what `impact` says it read, and its storeys are the ones owed.
export function compareReadings(a, b, coverage, { identical = false } = {}) {
  const gaps = [];
  for (const [side, reading] of Object.entries({ before: a, after: b }))
    if (reading.unread) gaps.push({ side, reason: reading.unread });
  if (gaps.length) return { wallsUnchanged: false, rows: [], gaps };
  const sameProject = a.project === b.project;
  if (!sameProject) gaps.push({ reason: "the plans have different names" });
  const parts = [coverage?.elements, coverage?.other_storeys].filter((p) => p?.status === "compared");
  for (const [side, reading] of Object.entries({ before: a, after: b })) {
    const owed = coverage?.storeys?.[side];
    if (!owed) gaps.push({ side, reason: "impact read no storeys" });
    for (const level of new Set([...(owed ?? []), ...reading.storeys])) {
      if (!reading.storeys.includes(level)) gaps.push({ side, level, reason: "walls not read" });
      else if (!(side === "before" ? b : a).storeys.includes(level))
        gaps.push({ side, level, reason: "storey only in this draft" });
      else if (!parts.some((p) => p[side].includes(level))) gaps.push({ side, level, reason: "plan not compared" });
    }
  }
  const rows = [];
  for (const level of new Set([...a.storeys, ...b.storeys])) {
    const [before, after] = [a, b].map((r) => r.walls.filter((w) => w.level === level));
    const { pairs, groups = [], loose } = pair(before, after, { identical, sameProject });
    for (const [x, y] of pairs) {
      const reason = x.typed ? "same storey, instance and id" : "same storey, instance, generated name and line";
      rows.push({ level, match: "matched", reason, before: [x], after: [y] });
    }
    for (const group of groups) rows.push({ level, match: "candidate", reason: "another plan name", ...group });
    for (const group of loose) {
      const [match, reason] = verdict(group);
      rows.push({ level, match, reason, ...group });
    }
  }
  let wallsUnchanged = gaps.length === 0;
  const report = rows.map(({ before, after, ...row }) => {
    const fields = before.length === 1 && after.length === 1 ? fieldsOf(before[0], after[0]) : undefined;
    const unknown = fields?.unknown.map(({ inBoth, ...field }) => field);
    const settled = fields && !fields.value.length && !fields.basis.length && fields.unknown.every((f) => f.inBoth);
    if (row.match !== "matched" || !settled) wallsUnchanged = false;
    return {
      ...row,
      before: before.map(shown),
      after: after.map(shown),
      ...(fields && {
        value: clipped(fields.value),
        basis: clipped(fields.basis),
        same: fields.same,
        unknown: clipped(unknown),
      }),
    };
  });
  return { wallsUnchanged, rows: report, gaps };
}

// What `impact` leaves out of a storey and this script does not read either.
const readHere = [
  "category",
  "demolished",
  "height",
  "load_bearing",
  "material",
  "retaining",
  "status",
  "within_tolerance",
];
const notRead = (coverage) =>
  [...new Set([coverage.elements, coverage.other_storeys].flatMap((part) => part?.not_read ?? []))]
    .filter((name) => !readHere.includes(name.replace(/^wall\./, "")))
    .map((name) => ({ property: name, reason: "not compared by impact or here" }));

export function compareWalls(before, after) {
  const readings = [read(before), read(after)];
  if (readings.some((r) => r.unread)) return compareReadings(...readings);
  const plan = impact(before, after);
  const changed = [plan, ...(plan.other_storeys ?? [])].reduce((n, part) => n + part.changed.length, 0);
  return {
    project: { before: clip(readings[0].project), after: clip(readings[1].project) },
    impactChanged: changed,
    ...compareReadings(...readings, plan.coverage, { identical: before === after }),
    notRead: [
      ...notRead(plan.coverage),
      { property: "wall construction", reason: "not in the plan, a hatch is a drawing pattern" },
    ],
  };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(args.length === 2, "usage: node wall-changes.mjs <before.arch> <after.arch>");
    const [before, after] = args.map((file) => {
      check(statSync(file).size <= maxText * 3, "missing or oversized source");
      return readFileSync(file, "utf8");
    });
    const report = compareWalls(before, after);
    out(JSON.stringify(report, null, 2));
    return report.project ? 0 : 1;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
