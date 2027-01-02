// node tools/quantity-review/face.mjs <plan.arch> <request.json>
// The area of one face of one straight wall: the gross area, each opening taken off, and the net.
// The request says which face and where the measurement ends. Nothing is halved, shared or assumed:
// where the plan or the request leaves a figure open, there is no net area and the report says why.
import { readFileSync, statSync } from "node:fs";
import { resolvePlan } from "@chanmeng666/archlang";
import { isMain } from "../solver-host/native.mjs";
import { check } from "../solver-host/review.mjs";
import { read } from "./wall-changes.mjs";

const maxText = 65_536;
const maxRequest = 8192;
const maxBases = 8;
const maxOpenings = 64;
const maxListed = 8;
const maxName = 128;
const maxExtend = 10_000;
// Lengths are mm. Two that differ by less than this are the same length.
const SAME = 0.001;
const PARALLEL = 1e-6;

const thousandth = (mm) => Math.round(mm * 1000) / 1000 || 0;
const dot = (p, q) => p.x * q.x + p.y * q.y;
const minus = (p, q) => ({ x: p.x - q.x, y: p.y - q.y });
const listed = (names) =>
  names.length > maxListed
    ? `${names.slice(0, maxListed).join(", ")} and ${names.length - maxListed} more`
    : names.join(", ");

// ── The request. A key that would do nothing is refused, not skipped. ──
function keys(value, where, required, optional = []) {
  check(typeof value === "object" && value !== null && !Array.isArray(value), `${where} must be an object`);
  for (const key of Object.keys(value))
    check([...required, ...optional].includes(key), `${where} has an unknown key ${JSON.stringify(key.slice(0, 40))}`);
  for (const key of required) check(Object.hasOwn(value, key), `${where} needs ${key}`);
}
function words(value, where) {
  const text = typeof value === "string" ? value.trim() : "";
  check(text && text.length <= maxName, `${where} must be 1 to ${maxName} characters`);
  return text;
}
function pointOf(value, where) {
  const numbers = Array.isArray(value) && value.length === 2 && value.every((n) => Number.isFinite(n));
  check(numbers, `${where} must be a point [x, y] in mm`);
  return { x: value[0], y: value[1] };
}

function requestOf(value) {
  keys(value, "the request", ["project", "level", "wall", "side", "bases"], ["top"]);
  const { level, side, top, bases } = value;
  check(level === null || Number.isInteger(level), "level must be a storey number, or null for a plan without storeys");
  // `left` turns over when the wall is drawn from its other end, and `both` is two faces.
  check(
    typeof side === "object" && side !== null,
    "side must be { toward: [x, y] }, a point in front of the one face to measure. Ask for the other face in a request of its own",
  );
  keys(side, "side", ["toward"]);
  if (top !== undefined) {
    keys(top, "top", ["shape", "source"]);
    check(["level", "sloping"].includes(top.shape), "top.shape must be level or sloping");
  }
  check(Array.isArray(bases) && bases.length > 0 && bases.length <= maxBases, `expected 1 to ${maxBases} bases`);
  const request = {
    project: words(value.project, "project"),
    level,
    wall: words(value.wall, "wall"),
    toward: pointOf(side.toward, "side.toward"),
    top: top && { shape: top.shape, source: words(top.source, "top.source") },
    bases: bases.map((basis, i) => {
      keys(basis, `bases[${i}]`, ["name", "ends"]);
      const name = words(basis.name, `bases[${i}].name`);
      check(Array.isArray(basis.ends) && basis.ends.length === 2, `${name} needs two ends`);
      return { name, ends: basis.ends.map((end, k) => endOf(end, `end ${k + 1} of ${name}`)) };
    }),
  };
  check(new Set(request.bases.map((b) => b.name)).size === bases.length, "two bases have one name");
  return request;
}
function endOf(end, where) {
  keys(end, where, ["at", "source"], ["extend", "meets"]);
  const { extend = 0, meets = [] } = end;
  check(Number.isFinite(extend) && extend >= 0 && extend <= maxExtend, `${where}: extend must be 0 to ${maxExtend} mm`);
  check(Array.isArray(meets) && meets.length <= maxListed, `${where}: meets must list up to ${maxListed} walls`);
  return {
    at: pointOf(end.at, `${where}: at`),
    extend,
    source: words(end.source, `${where}: source`),
    meets: [...new Set(meets.map((id) => words(id, `${where}: meets`)))],
  };
}

// ── The wall. ──
// Straight edges that carry on in one direction are one run, however many points were drawn on it.
function runsOf(wall) {
  const along = (e) => ({ x: (e.to.x - e.from.x) / e.length, y: (e.to.y - e.from.y) / e.length });
  const carriesOn = (a, b) =>
    !a.arc && !b.arc && a.to.x === b.from.x && a.to.y === b.from.y && dot(along(a), along(b)) > 1 - PARALLEL ** 2;
  const runs = [];
  for (const edge of wall.edges) {
    const last = runs.at(-1);
    if (last && carriesOn(last.at(-1), edge)) last.push(edge);
    else runs.push([edge]);
  }
  // A ring may begin in the middle of a run.
  if (runs.length > 1 && carriesOn(runs.at(-1).at(-1), runs[0][0])) runs[0].unshift(...runs.pop());
  return runs.map((edges) => {
    const [from, to] = [edges[0].from, edges.at(-1).to];
    return { edges, from, to, arc: edges[0].arc, length: Math.hypot(to.x - from.x, to.y - from.y) };
  });
}

// Stations along the line from `a` towards `b`, and distances off it, positive on the side of `toward`.
function frameOf(a, b, toward) {
  const length = Math.hypot(b.x - a.x, b.y - a.y);
  const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
  const turn = dot(minus(toward, a), { x: -u.y, y: u.x }) < 0 ? -1 : 1;
  const n = { x: -u.y * turn, y: u.x * turn };
  return { length, u, n, place: (p) => ({ s: dot(minus(p, a), u), c: dot(minus(p, a), n) }) };
}

const onRun = (run, p) => {
  const { s, c } = frameOf(run.from, run.to, run.from).place(p);
  return Math.abs(c) <= SAME && s >= -SAME && s <= run.length + SAME;
};

// Every piece of these walls that stands, apart from the run to be measured.
function piecesOf(walls, run) {
  const standing = walls.filter((w) => w.status.value !== "demolish" && w.open !== "whole");
  return standing.flatMap((w) =>
    w.edges
      .filter((e) => !run.edges.includes(e))
      .map((e) => ({ id: w.id, level: w.level, half: w.thickness / 2, ...e })),
  );
}

// A wall can stand past its own storey, and so can one below it. What another storey draws at the height of this
// face counts too. A storey whose height is not written puts everything above it at an unknown height.
function otherStoreys(storeys, wall, walls, run) {
  const own = storeys.find((s) => s.level === wall.level).ir;
  const edges = [];
  const openings = [];
  for (const { level, ir } of storeys) {
    if (level === wall.level) continue;
    const up = ir.elevation - own.elevation;
    const between = storeys.filter(
      (s) => s.level >= Math.min(level, wall.level) && s.level < Math.max(level, wall.level),
    );
    const known = between.every((s) => s.ir._heightWritten);
    const meets = (bottom, top) =>
      level > wall.level ? !known || up + bottom < (wall.height.mm ?? wall.height.previewMm) - SAME : up + top > SAME;
    edges.push(
      ...piecesOf(
        walls.filter((w) => w.level === level && meets(0, w.height.mm ?? w.height.previewMm)),
        run,
      ),
    );
    // A sill nobody wrote may be anywhere down to the floor.
    const reaching = openingsIn(ir.elements).filter((e) =>
      meets(e.kind === "window" && !e._sillAuthored ? 0 : (e.sill ?? 0), e.head),
    );
    openings.push(...reaching.map((e) => ({ ...e, level })));
  }
  return { edges, openings };
}
const nameOf = ({ id, level }, here) =>
  `${id.slice(0, maxName)}${level === undefined || level === here ? "" : ` on storey ${level}`}`;

// The same wall drawn again on the next storey is flush with this one and covers nothing.
const carriesUp = (edge, frame, half) =>
  !edge.arc &&
  Math.abs(edge.half - half) <= SAME &&
  [edge.from, edge.to].every((p) => Math.abs(frame.place(p).c) <= SAME);

// A straight piece `half` wide on each side of p-q, and `past` longer at each end, as four corners.
function bodyOf(p, q, d, half, past) {
  return [p, q].flatMap((v, k) =>
    [-1, 1].map((m) => ({
      s: v.s + (k ? 1 : -1) * d.s * past - m * d.c * half,
      c: v.c + (k ? 1 : -1) * d.c * past + m * d.s * half,
    })),
  );
}
// Two such shapes, one along the frame and one along `d`, overlap unless a line along either separates them.
function overlapping(body, box, d) {
  return [(v) => v.c, (v) => v.s, (v) => v.s * d.s + v.c * d.c, (v) => v.c * d.s - v.s * d.c].every((axis) => {
    const [a, b] = [body.map(axis), box.map(axis)];
    return Math.min(...a) < Math.max(...b) - SAME && Math.max(...a) > Math.min(...b) + SAME;
  });
}

// The face is a line, so give it the depth of a length that counts as nothing: behind it, and in front too
// for a wall that only touches it.
const faceOf = (half, lo, hi, front) =>
  [lo, hi].flatMap((s) => [-2 * SAME, front].map((depth) => ({ s, c: half + depth })));

// The two ends of the run in a frame, the lower station first.
const endsIn = (frame, run) => [run.from, run.to].map((e) => frame.place(e).s).sort((a, b) => a - b);

// How one neighbour stands against the face between `lo` and `hi`. `half` is half this wall's thickness, so
// the face is the line `c = half`. A wall can be drawn up to half its thickness past its last point.
function contactOf(edge, frame, half, lo, hi, run) {
  const [p, q] = [frame.place(edge.from), frame.place(edge.to)];
  const ends = endsIn(frame, run);
  // A bend or corner that is not square has no one end, once the measurement reaches the end of the wall.
  const atCorner = () =>
    [p, q].some(({ s, c }) =>
      ends.some((e, k) => Math.hypot(s - e, c) <= half + edge.half + SAME && (k ? hi >= e - SAME : lo <= e + SAME)),
    );
  if (edge.arc) {
    const centre = frame.place(edge.arc.center);
    const dc = half - centre.c;
    const nearest = Math.hypot(Math.max(lo - centre.s, 0, centre.s - hi), dc);
    const farthest = Math.hypot(Math.max(Math.abs(lo - centre.s), Math.abs(hi - centre.s)), dc);
    const clear = nearest >= edge.arc.r + edge.half - SAME || farthest <= edge.arc.r - edge.half + SAME;
    return clear && !atCorner() ? undefined : { unsettled: "curves here" };
  }
  const d = { s: (q.s - p.s) / edge.length, c: (q.c - p.c) / edge.length };
  const overlaps = (s0, s1) => Math.min(hi, s1) - Math.max(lo, s0) > SAME;
  const [c0, c1] = [Math.min(p.c, q.c), Math.max(p.c, q.c)];
  if (Math.abs(d.c) < PARALLEL) {
    const covers = c1 + edge.half >= half - SAME && c0 - edge.half <= half + SAME;
    return covers && overlaps(Math.min(p.s, q.s), Math.max(p.s, q.s)) ? { unsettled: "runs along it" } : undefined;
  }
  if (Math.abs(d.s) < PARALLEL) {
    const [s0, s1] = [p.s - edge.half, p.s + edge.half];
    if (!overlaps(s0, s1) || c0 - edge.half > half + SAME) return undefined;
    const covers = c1 + edge.half > half + SAME;
    const corner = c1 + edge.half >= -half - SAME && ends.some((e) => s0 <= e + SAME && s1 >= e - SAME);
    if (!covers && !corner) return undefined;
    // At which ends of the run it carries the face on past the last point: it touches the wall there, and is
    // as far forward as the face or turns the corner from that very point.
    const touches = c0 <= half + SAME && c1 >= -half - SAME;
    const carries = ends.map(
      (e) =>
        touches &&
        s0 <= e + SAME &&
        s1 >= e - SAME &&
        (c1 + edge.half >= half - SAME || [p, q].some((v) => Math.hypot(v.s - e, v.c) <= SAME)),
    );
    return { s0, s1, covers, carries };
  }
  const body = bodyOf(p, q, d, edge.half, edge.half);
  return overlapping(body, faceOf(half, lo, hi, 2 * SAME), d) || atCorner()
    ? { unsettled: "meets it at a slant" }
    : undefined;
}

// ── The openings. Width, sill and head must all be written. ──
const openingsIn = (elements) => elements.filter((e) => ["door", "window", "opening"].includes(e.kind));

// An opening in another wall, or round a bend of this one, can still cut into this wall where they meet.
function openingsOf(elements, wall, run, elsewhere) {
  const all = openingsIn(elements);
  const unhosted = [...all, ...elsewhere].filter((e) => !e.host);
  check(!unhosted.length, `no wall is known for ${listed(unhosted.map((e) => e.id.slice(0, maxName)))}`);
  const mine = (e) => e.host.wallId === wall.id && onRun(run, e.host.a) && onRun(run, e.host.b);
  const hosted = all.filter(mine);
  check(hosted.length <= maxOpenings, `more than ${maxOpenings} openings in this wall`);
  const own = hosted.map((e) => {
    check(e.id.length <= maxName, `an opening name over ${maxName} characters`);
    const missing = [
      ...(e.kind === "window" && !e._sillAuthored ? ["sill"] : []),
      ...(e._head === undefined ? ["head"] : []),
    ];
    // A door stands on the floor, or on the stair landing it was placed on.
    return { id: e.id, kind: e.kind, at: e.at, width: e.width, bottom: e.sill ?? 0, top: e.head, missing };
  });
  return { own, others: [...all.filter((e) => !mine(e)), ...elsewhere] };
}

// The openings of other walls whose cut reaches this face between `lo` and `hi`.
function cutInto(others, frame, half, lo, hi) {
  const face = faceOf(half, lo, hi, 0);
  return others.filter(({ at, width, host }) => {
    const o = frame.place(at);
    const [deep, wide] = [host.thickness / 2, width / 2];
    // In a curved wall the jambs turn with it. Nothing of the cut is outside this circle, which is wider than the cut.
    if (host.arc) return Math.hypot(Math.max(lo - o.s, 0, o.s - hi), o.c - half) < deep + wide - SAME;
    const [a, b] = [frame.place(host.a), frame.place(host.b)];
    const length = Math.hypot(b.s - a.s, b.c - a.c);
    const d = { s: (b.s - a.s) / length, c: (b.c - a.c) / length };
    return overlapping(bodyOf(o, o, d, deep, wide), face, d);
  });
}

// ── One basis: two ends, one length, one gross area, its openings and the net. ──
function measure(basis, { wall, run, neighbours, toward, openings, others, elsewhere, shared }) {
  const pending = [];
  const wait = (about, reason) => pending.push({ about, reason });
  const [first, second] = basis.ends;
  const half = wall.thickness / 2;
  const ends = basis.ends.map(({ at, extend, source, meets }) => ({
    at: [at.x, at.y],
    extendMm: extend,
    source,
    meets,
  }));
  const row = { name: basis.name, ends, lengthMm: null, grossMm2: null, deductions: [], netMm2: null, pending };
  const off = basis.ends.findIndex((end) => !onRun(run, end.at));
  if (off >= 0)
    wait(
      "ends",
      `end ${off + 1} is not on the centreline of ${wall.id}. Write a point on it, and extend for a length past it`,
    );
  else if (Math.hypot(second.at.x - first.at.x, second.at.y - first.at.y) <= SAME)
    wait("ends", "both ends are one point");
  if (pending.length) return row;

  const frame = frameOf(first.at, second.at, toward);
  const [lo, hi] = [-first.extend, frame.length + second.extend];
  const reach = endsIn(frame, run);
  const [met, unnamed, past] = [0, 1, 2].map(() => [new Set(), new Set()]);
  const carried = [false, false];
  const unsettled = new Map();
  const covered = [];
  const joined = [];
  const outside = (k, e) => (k ? e > reach[1] + SAME : e < reach[0] - SAME);
  for (const edge of neighbours) {
    const contact = contactOf(edge, frame, half, lo, hi, run);
    if (!contact) continue;
    const { s0, s1, covers, carries } = contact;
    // Only a wall the measurement stops in can be named. One it passes through splits the face.
    const near = contact.unsettled ? [] : [0, 1].filter((k) => s0 <= [lo, hi][k] + SAME && s1 >= [lo, hi][k] - SAME);
    const beyond = contact.unsettled
      ? []
      : [0, 1].filter((k) => carries[k] && outside(k, [lo, hi][k]) && !near.includes(k));
    for (const k of near) {
      (basis.ends[k].meets.includes(edge.id) ? met : unnamed)[k].add(edge.id);
      if (carries[k]) carried[k] = true;
    }
    for (const k of beyond) past[k].add(edge.id);
    if (near.length) joined.push(contact);
    if (near.length && covers) covered.push(contact);
    if (!near.length && !beyond.length) {
      const why = contact.unsettled ?? "stands against it between the ends";
      if (!unsettled.has(why)) unsettled.set(why, new Set());
      unsettled.get(why).add(edge.id);
    }
  }
  for (const [why, ids] of unsettled) {
    const fix = why.startsWith("stands") ? ". Measure the face on each side of it as a basis of its own" : "";
    wait("ends", `${listed([...ids])} ${why}${fix}`);
  }
  for (const [k, end] of basis.ends.entries()) {
    if (unnamed[k].size)
      wait(
        "ends",
        `end ${k + 1} falls where ${listed([...unnamed[k]])} joins. Name it in meets if the measurement does run to this point`,
      );
    if (past[k].size) wait("ends", `end ${k + 1} runs on past the far side of ${listed([...past[k]])}`);
    else if (outside(k, [lo, hi][k]) && !carried[k])
      wait("ends", `end ${k + 1} runs on past the end of ${wall.id}, where no wall carries the face on`);
    const idle = end.meets.filter((id) => ![met, unnamed, past].some((ids) => ids[k].has(id)));
    if (idle.length) wait("ends", `end ${k + 1} names ${listed(idle)}, which does not join there`);
  }
  // Above, only a wall standing right on one that joins an end here is settled by naming that one.
  const above = new Set();
  for (const edge of elsewhere) {
    const contact = contactOf(edge, frame, half, lo, hi, run);
    if (!contact || carriesUp(edge, frame, half)) continue;
    if (!joined.some((j) => contact.s0 >= j.s0 - SAME && contact.s1 <= j.s1 + SAME))
      above.add(nameOf(edge, wall.level));
  }
  if (above.size)
    wait(
      "ends",
      `${listed([...above])} may stand against this face. Write every storey's height, and measure each storey's wall on its own`,
    );
  if (!pending.length) row.lengthMm = thousandth(hi - lo);
  pending.push(...shared);
  if (pending.length) return row;
  // Every figure is rounded once, from the exact lengths, to the whole mm².
  const gross = (hi - lo) * wall.height.mm;
  row.grossMm2 = Math.round(gross);

  const foreign = cutInto(others, frame, half, lo, hi);
  if (foreign.length)
    wait(
      "openings",
      `${listed(foreign.map((e) => nameOf(e, wall.level)))}, in another stretch of wall, cuts into this one`,
    );
  const cuts = [];
  for (const { id, at, width, bottom, top, missing } of openings) {
    const { s, c } = frame.place(at);
    const [from, to] = [s - width / 2, s + width / 2];
    if (Math.min(hi, to) - Math.max(lo, from) <= SAME) continue;
    if (Math.abs(c) > SAME) wait("openings", `${id} does not stand in the wall`);
    else if (from < reach[0] - SAME || to > reach[1] + SAME) wait("openings", `${id} runs past the wall`);
    else if (from < lo - SAME || to > hi + SAME) wait("openings", `an end of this basis cuts through ${id}`);
    else if (covered.some((j) => Math.min(to, j.s1) - Math.max(from, j.s0) > SAME))
      wait("openings", `a wall stands in front of ${id}`);
    if (missing.length) wait("openings", `${id} has no written ${missing.join(" or ")}`);
    else if (top > wall.height.mm + SAME) wait("openings", `${id} is higher than the wall`);
    cuts.push({ id, from, to, bottom, top, missing });
  }
  for (const [i, a] of cuts.entries())
    for (const b of cuts.slice(i + 1)) {
      if (Math.min(a.to, b.to) - Math.max(a.from, b.from) <= SAME) continue;
      // Without both heights, one above the other cannot be told from one over the other.
      if (a.missing.length || b.missing.length || Math.min(a.top, b.top) <= Math.max(a.bottom, b.bottom)) continue;
      const same = [a.from - b.from, a.to - b.to, a.top - b.top, a.bottom - b.bottom].every((d) => Math.abs(d) <= SAME);
      wait("openings", `${a.id} and ${b.id} ${same ? "are one opening drawn twice" : "overlap"}`);
    }
  if (pending.length) {
    row.pending =
      pending.length > maxListed
        ? [...pending.slice(0, maxListed), { about: "openings", reason: `${pending.length - maxListed} more` }]
        : pending;
    return row;
  }
  cuts.sort((a, b) => a.from - b.from || a.bottom - b.bottom);
  row.deductions = cuts.map(({ id, from, to, bottom, top }) => ({
    id,
    fromFirstEndMm: thousandth(from - lo),
    widthMm: thousandth(to - from),
    heightMm: thousandth(top - bottom),
    areaMm2: Math.round((to - from) * (top - bottom)),
  }));
  row.netMm2 = Math.round(cuts.reduce((mm2, { from, to, bottom, top }) => mm2 - (to - from) * (top - bottom), gross));
  return row;
}

// How much of this side is bare wall, where nothing but the walls themselves decides it.
function bareLength({ wall, run, neighbours, elsewhere, toward }) {
  const frame = frameOf(run.from, run.to, toward);
  let [lo, hi] = [0, run.length];
  const half = wall.thickness / 2;
  for (const edge of [...neighbours, ...elsewhere]) {
    const contact = contactOf(edge, frame, half, 0, run.length, run);
    if (!contact || (edge.level !== wall.level && carriesUp(edge, frame, half))) continue;
    const { s0, s1, covers } = contact;
    if (covers && s0 <= SAME) lo = Math.max(lo, s1);
    else if (covers && s1 >= run.length - SAME) hi = Math.min(hi, s0);
    else {
      const why = contact.unsettled ?? (covers ? "stands against it" : "shares an outside corner with it");
      return { mm: null, reason: `${nameOf(edge, wall.level)} ${why}` };
    }
  }
  return hi - lo > SAME ? { mm: thousandth(hi - lo) } : { mm: null, reason: "other walls cover it" };
}

// A wall has one height in the plan, so a roof that is not flat leaves its top edge open. A wall that may
// stand higher than its own storey can reach a roof written on one above.
function roofsOver(storeys, { level, height }) {
  const { ir } = storeys.find((s) => s.level === level);
  const taller = !ir._heightWritten || height.mm > ir.storeyHeight + SAME;
  const looked = storeys.filter((s) => taller || s.level <= level);
  const roofs = looked
    .flatMap((s) => s.ir.elements)
    .filter((e) => e.kind === "roof" && e.status !== "demolish" && !(e.eaves !== undefined && !e.surfaces));
  const where = level === null ? "the plan" : `storey ${listed(looked.map((s) => s.level))}`;
  return { roofs, where };
}

// What the net area passes over, and which way that leaves it.
const notCounted = {
  notAdded: ["the sides, sill and head of each opening"],
  notTakenOff: ["columns and fittings against the face", "the part of the face above a ceiling"],
};

export function measureFace(text, asked) {
  const request = requestOf(asked);
  const { project, level, top } = request;
  const report = (openings, pending, rest = {}) => ({
    project,
    level,
    wall: request.wall,
    ...rest,
    openings,
    bases: request.bases.map(({ name }) => ({
      name,
      lengthMm: null,
      grossMm2: null,
      deductions: [],
      netMm2: null,
      pending,
    })),
    ...notCounted,
  });
  const unread = (about, reason, rest) => report({ status: "not checked", reason }, [{ about, reason }], rest);

  const plan = read(text);
  if (plan.unread) return unread("plan", plan.unread);
  if (plan.project !== project) return unread("plan", "the request is for another project");
  if (!plan.storeys.includes(level)) return unread("plan", "no such storey in the plan");
  const found = plan.walls.filter((w) => w.level === level && w.id === request.wall);
  if (found.length !== 1) return unread("wall", `${found.length || "no"} walls have this name`);
  const [wall] = found;
  if (wall.status.value === "demolish") return unread("wall", "this wall is to be demolished");
  if (wall.open !== "none") return unread("wall", "this wall is left open between two rooms");

  const all = request.bases.flatMap((b) => b.ends.map((e) => e.at));
  const runs = runsOf(wall);
  const holds = runs.filter((r) => !r.arc && all.every((p) => onRun(r, p)));
  const straight = holds.length === 1 ? holds : runs.length === 1 && !runs[0].arc ? runs : [];
  if (!straight.length)
    return unread(
      "ends",
      runs.some((r) => r.arc)
        ? "no one straight run of this wall holds every end"
        : "the ends are not all on one straight run of this wall's centreline",
    );
  const [run] = straight;
  const centreline = {
    mm: thousandth(run.length),
    answers: "how long the wall is drawn, through its openings and corners",
  };
  const half = wall.thickness / 2;
  const side = frameOf(run.from, run.to, request.toward);
  if (side.place(request.toward).c <= half + SAME)
    return unread("side", "toward is not in front of either face", { lengths: { centreline } });

  const storeys = resolvePlan(text);
  const layers = storeys.levels?.length ? storeys.levels : [{ level: null, ir: storeys.ir }];
  const elsewhere = otherStoreys(layers, wall, plan.walls, run);
  const neighbours = piecesOf(
    plan.walls.filter((w) => w.level === level),
    run,
  );
  const context = { wall, run, toward: request.toward, neighbours, elsewhere: elsewhere.edges };

  const shared = [];
  const { height } = wall;
  if (height.from !== "wall")
    shared.push({
      about: "height",
      reason:
        height.from === "not written"
          ? "no height is written"
          : `the height is the ${height.from}'s, from floor to floor. Write this wall's own`,
    });
  const { roofs, where } = roofsOver(layers, wall);
  if (top?.shape === "sloping") shared.push({ about: "top", reason: "the top slopes, so the face is not a rectangle" });
  else if (roofs.length && !top)
    shared.push({
      about: "top",
      reason: `${listed(roofs.map((r) => r.id))} may cut the top at a slope. Say in top whether it is level, and the source`,
    });

  let openings = { own: [], others: [] };
  let status;
  try {
    openings = openingsOf(layers.find((l) => l.level === level).ir.elements, wall, run, elsewhere.openings);
    const fromOtherWalls = cutInto(openings.others, side, half, 0, run.length).map((e) => nameOf(e, level));
    status = {
      status: openings.own.length ? "found" : fromOtherWalls.length ? "only from another wall" : "none in this wall",
      ...(fromOtherWalls.length && { fromOtherWalls: listed(fromOtherWalls) }),
      rows: openings.own.map((o) => ({
        id: o.id,
        kind: o.kind,
        centre: [thousandth(o.at.x), thousandth(o.at.y)],
        widthMm: o.width,
        sillMm: o.missing.includes("sill") ? null : o.bottom,
        headMm: o.missing.includes("head") ? null : o.top,
      })),
    };
  } catch (error) {
    status = { status: "not checked", reason: error.message };
    shared.push({ about: "openings", reason: error.message });
  }
  return {
    project,
    level,
    wall: wall.id,
    thicknessMm: wall.thickness,
    side: { toward: [request.toward.x, request.toward.y], normal: [thousandth(side.n.x), thousandth(side.n.y)] },
    height: height.from === "wall" ? { mm: height.mm, from: height.from } : { mm: null, from: height.from },
    top: top ?? (roofs.length ? null : { shape: "level", source: `no pitched roof on ${where}` }),
    lengths: {
      centreline,
      face: { ...bareLength(context), answers: "how much of this side no other wall covers, through its openings" },
      bases: { answers: "what the request asks to be measured, from its first end to its second" },
    },
    openings: status,
    bases: request.bases.map((basis) =>
      measure(basis, { ...context, openings: openings.own, others: openings.others, shared }),
    ),
    ...notCounted,
  };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(args.length === 2, "usage: node face.mjs <plan.arch> <request.json>");
    const [plan, request] = args.map((file, i) => {
      check(statSync(file).size <= (i ? maxRequest : maxText) * 3, `${i ? "the request" : "the plan"} is too large`);
      return readFileSync(file, "utf8");
    });
    check(request.length <= maxRequest, "the request is too large");
    const report = measureFace(plan, JSON.parse(request));
    out(JSON.stringify(report, null, 2));
    // A missing net area is a question to settle, so a script must not read past it.
    return report.bases.every((b) => b.netMm2 !== null) ? 0 : 1;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
