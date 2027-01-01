// One row for each position a wall might move to: where it was asked to go, where it landed, which
// openings that touches, why, and which text is still the one to edit. Writes no file.
//
// Every answer is read from the public package: impact() for the locks, resolvePlan() for the
// positions and hosts, describe() for the rooms, diagnosticList() for the warnings. A check that
// did not run says so. It never counts as a pass or as a broken lock.
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { applyLetOverride, compile, describe, impact, resolvePlan } from "@chanmeng666/archlang";
import { search } from "../candidate-comparison/compare.mjs";
import { diagnosticList, editWindow } from "./changes.mjs";
import { plan, RELATIVE } from "./continuation.mjs";
import { digest } from "./handoff.mjs";

export const HOLDS = "holds";
export const CHANGED = "changed";
export const NOT_CHECKED = "not checked";

/** Counts, never time. Past one the whole request is refused, or the list says how many it left out. */
export const LIMITS = Object.freeze({
  candidates: 32,
  openings: 32,
  others: 8,
  edits: 8,
  fixes: 2,
  errors: 8,
  among: 4,
  line: 2000,
  source: 65536,
});

const OPENINGS = new Set(["door", "window", "opening"]);
/** Positions are on a 0.001 mm lattice. A turned plan can be a rounding step off it. */
const TOLERANCE_MM = 0.01;

const mm = (v) => Math.round(v * 1000) / 1000 || 0;
const near = (a, b) => Math.abs(a - b) <= TOLERANCE_MM;
const minus = (a, b) => ({ x: mm(a.x - b.x), y: mm(a.y - b.y) });
const still = (v) => near(v.x, 0) && near(v.y, 0);
const sameSet = (a, b) => same([...a].sort(), [...b].sort());
const verdict = (ok) => (ok ? HOLDS : CHANGED);
const isList = (v) => Array.isArray(v) && v.every((s) => typeof s === "string" && s !== "");

export { plan, RELATIVE };
export const ABSOLUTE = "door id=entry at (9000,7900) width 900 wall exterior swing in";

/** The host's record for that plan: which number may move, what stays put and which rooms each
 *  opening serves. `accept` is the one change the host has agreed to, if any. */
export const record = (source, accept = null) => ({
  source,
  order: {
    parent: digest(source),
    move: { parameter: "split", between: ["bedroom", "living"], axis: "x", sense: 1 },
    keep: ["entry", "east"],
    spaces: { inside: ["bedroom", "living"], entry: ["exterior", "living"], east: ["living"] },
    entrance: "entry",
    accept,
  },
});

/** Three ways out when the wall is wanted at 9000 and the entrance stands at 9000. */
export const waysOut = [
  { id: "stop the wall at 8400", change: { to: 8400 } },
  {
    id: "move the entrance to 9600",
    change: { to: 9000, edits: [{ old: "at 2900 from end", new: "at 2300 from end" }] },
  },
  {
    id: "put the wall at 9600",
    change: {
      to: 9600,
      edits: [
        { old: RELATIVE, new: "door id=entry on bedroom.bottom at 8900 from start width 900 swing into bedroom" },
      ],
    },
  },
];

/** What the host's own record lacks, or `null`. Nothing is filled in from a candidate. */
function problem(order) {
  if (typeof order?.parent !== "string") return "parent";
  const { move, keep, spaces, entrance = null, accept = null } = order;
  if (typeof move?.parameter !== "string") return "move.parameter";
  if (!isList(move.between) || move.between.length !== 2) return "move.between";
  if (move.axis !== "x" && move.axis !== "y") return "move.axis";
  if (move.sense !== 1 && move.sense !== -1) return "move.sense";
  if (!isList(keep)) return "keep";
  if (!spaces || typeof spaces !== "object" || !Object.values(spaces).every(isList)) return "spaces";
  if (entrance !== null && typeof entrance !== "string") return "entrance";
  if (accept !== null && !changeOk(accept)) return "accept";
  if (named(order).length > LIMITS.openings) return "keep";
  const extra = Object.keys(order).find(
    (key) => !["parent", "move", "keep", "spaces", "entrance", "accept"].includes(key),
  );
  return extra ?? null;
}

/** The openings the host's record names, each once. */
const named = ({ keep, spaces, entrance }) => [
  ...new Set([...keep, ...Object.keys(spaces), ...(entrance ? [entrance] : [])]),
];

/** A change is a new number for the host's parameter, exact text replacements, or both. */
function changeOk(change) {
  if (!change || typeof change !== "object") return false;
  const { to, edits, ...rest } = change;
  if (Object.keys(rest).length || (to === undefined && edits === undefined)) return false;
  if (to !== undefined && !Number.isFinite(to)) return false;
  return (
    edits === undefined ||
    (Array.isArray(edits) &&
      edits.length > 0 &&
      edits.length <= LIMITS.edits &&
      edits.every((e) => typeof e?.old === "string" && e.old !== "" && typeof e.new === "string"))
  );
}

/** The text a change makes, or `null` when it does not say exactly where it goes. */
function apply(source, { to, edits = [] }, parameter) {
  let text = source;
  for (const { old, new: put } of edits) {
    const at = text.indexOf(old);
    if (at < 0 || text.indexOf(old, at + 1) >= 0) return null;
    text = text.slice(0, at) + put + text.slice(at + old.length);
  }
  if (to === undefined) return text;
  const set = applyLetOverride(text, parameter, String(to));
  return set.ok ? set.source : null;
}

/** The draft with the change taken back: the parameter's own text first, then each edit, last one first. */
function undo(draft, source, { to, edits = [] }, parameter) {
  let text = draft;
  if (to !== undefined) {
    const edited = edits.length ? apply(source, { edits }, parameter) : source;
    const was = applyLetOverride(edited, parameter, String(to));
    text = was.ok ? apply(text, { to: was.before }, parameter) : null;
  }
  const back = edits.map((e) => ({ old: e.new, new: e.old })).reverse();
  return text === null || back.some((e) => e.old === "") ? null : apply(text, { edits: back }, parameter);
}

/** The one straight wall between the two rooms, by what it was derived from, never the nearest line. */
function wallAt(ir, { between, axis }) {
  const walls = ir.walls.filter((w) => w._derived?.between && sameSet(w._derived.between, between));
  if (walls.length !== 1) return null;
  const { points, closed } = walls[0];
  const at = points[0][axis];
  return !closed && points.length === 2 && near(points[1][axis], at) ? mm(at) : null;
}

/** Whether both ends of an opening stand on the wall segment that hosts it. */
function endsOf(element) {
  const { host, at, width } = element;
  if (!host?.a || !host.b || host.arc) return { status: NOT_CHECKED };
  const length = Math.hypot(host.b.x - host.a.x, host.b.y - host.a.y);
  if (!(length > 0)) return { status: NOT_CHECKED };
  const u = { x: (host.b.x - host.a.x) / length, y: (host.b.y - host.a.y) / length };
  const d = { x: at.x - host.a.x, y: at.y - host.a.y };
  const along = d.x * u.x + d.y * u.y;
  const offWallMm = mm(Math.abs(d.x * u.y - d.y * u.x));
  const pastEndMm = mm(Math.max(0, width / 2 - along, along + width / 2 - length));
  return { status: verdict(near(offWallMm, 0) && near(pastEndMm, 0)), offWallMm, pastEndMm };
}

/** What one source draws: `null` without a drawing of one storey. */
function read(source, move) {
  const drawing = compile(source);
  const { ir, levels } = resolvePlan(source);
  const snaps = drawing.diagnostics.filter((d) => d.code === "W_GRID_SNAPPED").length;
  if (!drawing.svg || drawing.errors.length || !ir) return { drawing, snaps, plan: null };
  const facts = describe(source);
  if (levels.length || !facts.ok) return { drawing, snaps, plan: null };
  const openings = new Map();
  for (const e of ir.elements) if (OPENINGS.has(e.kind)) openings.set(e.id, e);
  return { drawing, snaps, plan: { ir, spaces: spacesIn(facts), openings, wall: wallAt(ir, move) } };
}

/** The spaces each opening serves, as describe() names them. One it does not say is left out. */
function spacesIn({ windows, access }) {
  const out = new Map();
  for (const w of windows) if (w.room) out.set(w.id, { names: [w.room] });
  for (const e of access.edges)
    if (!e.ambiguous)
      out.set(e.doorId, { names: [...e.between], ...(e.straddles ? { straddles: [...e.straddles] } : {}) });
  return out;
}

/** One opening on both sides. `wanted` is the host's word on the rooms, absent when it gave none. */
function openingRow(id, before, after, order) {
  const a = before.openings.get(id);
  const b = after?.openings.get(id);
  const kept = order.keep.includes(id);
  const wanted = order.spaces[id];
  const row = { id, kind: (a ?? b)?.kind ?? null, kept, before: a ? { ...a.at } : null };
  if (!after) return { ...row, after: null, centre: NOT_CHECKED, spaces: NOT_CHECKED, ends: NOT_CHECKED };
  if (!a || !b) return { ...row, after: b ? { ...b.at } : null, centre: CHANGED, spaces: CHANGED, ends: NOT_CHECKED };
  const was = before.spaces.get(id);
  const now = after.spaces.get(id);
  const expected = wanted ?? was?.names;
  const ends = endsOf(b);
  return {
    ...row,
    after: { ...b.at },
    movedMm: minus(b.at, a.at),
    centre: verdict(still(minus(b.at, a.at))),
    // With nothing to compare to, a room that is now known is not a change.
    spaces: now && expected ? verdict(!now.straddles && sameSet(now.names, expected)) : NOT_CHECKED,
    joined: { before: was?.names ?? null, after: now?.names ?? null },
    ...(now?.straddles ? { straddles: now.straddles } : {}),
    host: { before: a.host?.wallId ?? null, after: b.host?.wallId ?? null },
    ends: ends.status,
    ...(ends.status === CHANGED ? { offWallMm: ends.offWallMm, pastEndMm: ends.pastEndMm } : {}),
  };
}

/** The lock check as impact() gave it, one answer for each id. */
function lockRow(ids, lock) {
  const rows = ids.map((id) => {
    if (!lock?.checked || lock.refused.some((r) => r.id === id)) return { id, status: NOT_CHECKED };
    const broken = lock.violations.find((v) => v.id === id);
    return broken ? { id, status: CHANGED, detail: broken.detail } : { id, status: HOLDS };
  });
  return { status: overall(rows.map((r) => r.status)), ids: rows };
}

/**
 * The keeps that stop a row. One that starts to hold is no obstacle and one that still holds is fine,
 * unless the edit changed what it asks: its grade, or, when text other than the number was replaced,
 * its limit. A limit that follows the number is the host's own expression.
 */
function keepsIn({ keeps }, edited) {
  const rows = [];
  for (const status of ["broke", "added", "removed", "healed", "held"])
    for (const { keep, level = null, grade, limit_mm } of keeps?.[status] ?? []) {
      const asks = {
        ...(typeof grade === "object" ? { grade: { ...grade } } : {}),
        ...(edited && limit_mm ? { limit: { ...limit_mm } } : {}),
      };
      const changed = Object.keys(asks).length > 0;
      if (["healed", "held"].includes(status) && !changed) continue;
      rows.push({ status: ["healed", "held"].includes(status) ? "changed" : status, keep, level, ...asks });
    }
  return rows;
}

const overall = (all) => (all.includes(CHANGED) ? CHANGED : all.includes(NOT_CHECKED) ? NOT_CHECKED : HOLDS);

/**
 * How much of each opening's movement the grid added. Needs a neighbouring position on the grid
 * that draws with no rounding: what an opening does on the way there, scaled to the request, is
 * what it does without rounding. Assumes the position follows the number in a straight line between
 * the two. `null` when neither neighbour can be drawn. An opening stands on a position and a
 * length, each rounded by at most half the grid, so more than one whole grid is something else, such as
 * an `if` that switched: `null` too.
 */
function gridShare(base, to) {
  const { plan, from, order, source } = base;
  const grid = plan.ir.grid;
  if (!(grid > 0)) return null;
  const steps = (to - from) / grid;
  for (const k of [Math.floor(steps), Math.ceil(steps)]) {
    const at = from + k * grid;
    if (k === 0 || at === to) continue;
    const text = apply(source, { to: at }, order.move.parameter);
    const probe = text === null ? null : read(text, order.move);
    // Judge the neighbour by where its wall stands: a rounded `at` has no warning.
    if (!probe?.plan || !near(probe.plan.wall ?? Number.NaN, plan.wall + order.move.sense * (at - from))) continue;
    const scale = (to - from) / (at - from);
    return (id, after) => {
      const a = plan.openings.get(id)?.at;
      const p = probe.plan.openings.get(id)?.at;
      if (!a || !p) return null;
      const share = minus(after, { x: a.x + (p.x - a.x) * scale, y: a.y + (p.y - a.y) * scale });
      return Math.hypot(share.x, share.y) <= grid + TOLERANCE_MM ? share : null;
    };
  }
  return null;
}

/** Whether a move is not a whole number of grid steps. The parent's wall is known to be unrounded. */
const offGrid = (by, grid) => grid > 0 && !near(by, Math.round(by / grid) * grid);

/** The openings whose statement holds a diagnostic. Several when one statement draws several. */
function openingsAt(base, draft, span) {
  if (!span) return [];
  // The draft has no elements when it is refused, so look the statement up in the parent: the text
  // outside the edited window is the parent's, moved by the change in length.
  const { source } = base;
  const { p, s } = editWindow(source, draft);
  const carry = (at) => (at <= p ? at : at >= draft.length - s ? at + source.length - draft.length : null);
  const [start, end] = [carry(span.start), carry(span.end)];
  if (start === null || end === null) return [];
  return [...base.plan.openings.values()].filter((e) => e.span?.start <= start && e.span.end >= end).map((e) => e.id);
}

/** The first few names, and how many there were when that is not all. */
const among = (ids) => ({
  openings: ids.slice(0, LIMITS.among),
  ...(ids.length > LIMITS.among ? { openingsCount: ids.length } : {}),
});

/** A compiler fix as a change a host could be asked for: the whole lines it touches, so it is exact. */
function fixChange(base, draft, to, fix) {
  const edits = [];
  for (const { span, newText } of fix.edits) {
    const a = draft.lastIndexOf("\n", span.start - 1) + 1;
    const next = draft.indexOf("\n", span.end);
    const b = next < 0 ? draft.length : next;
    if (b - a > LIMITS.line) return null;
    edits.push({
      old: draft.slice(a, b),
      new: draft.slice(a, span.start) + newText + draft.slice(span.end, b),
    });
  }
  const change = { ...(to === undefined ? {} : { to }), edits };
  return changeOk(change) && apply(base.source, change, base.order.move.parameter) !== null ? change : null;
}

/**
 * Check one change against the host's record. `target` is the position the wall is wanted at when
 * that is not the one this change asks for.
 */
function check(base, change, { target = change.to, tryFixes = true } = {}) {
  const { order, plan: before, from, source } = base;
  const { move, keep, entrance = null } = order;
  const wanted = target ?? from;
  const requestedMm = mm(before.wall + move.sense * (wanted - from));
  const draft = apply(source, change, move.parameter);
  const row = { change, requestedMm, landedMm: null, compiled: false };
  const causes = [];
  if (draft === null || draft.length > LIMITS.source) {
    const openings = named(order).map((id) => openingRow(id, before, null, order));
    return {
      draft: null,
      row: {
        ...row,
        wall: NOT_CHECKED,
        locks: lockRow(keep, null),
        openings,
        entrance: entrance && NOT_CHECKED,
        warnings: { status: NOT_CHECKED, new: [] },
        keeps: { status: NOT_CHECKED, changed: [] },
        causes: [{ cause: "change-not-applied" }],
        ready: false,
      },
    };
  }
  const { drawing, plan: after, snaps } = read(draft, move);
  const report = impact(source, draft, { lock: [...keep] });
  row.compiled = after !== null;
  row.landedMm = after?.wall ?? null;
  row.wall = row.landedMm === null ? NOT_CHECKED : verdict(near(row.landedMm, requestedMm));
  row.locks = lockRow(keep, report.lock);

  const ids = named(order);
  const others = after
    ? [...new Set([...before.openings.keys(), ...after.openings.keys()])].filter((id) => {
        if (ids.includes(id)) return false;
        const r = openingRow(id, before, after, order);
        const lost = r.spaces === NOT_CHECKED && r.joined?.before;
        return [r.centre, r.spaces, r.ends].includes(CHANGED) || lost;
      })
    : [];
  row.openings = [...ids, ...others.slice(0, LIMITS.others)].map((id) => openingRow(id, before, after, order));
  if (others.length > LIMITS.others) row.openingsOmitted = others.length - LIMITS.others;

  // The grid. The compiler says a length was rounded. Where the wall stands says what that did.
  // The wall is one rounded line, so the grid answers for half its own size and no more. Read from
  // where the wall stands: a rounded length elsewhere warns too, and a rounded `at` never does.
  const drift = row.landedMm === null ? null : mm(row.landedMm - requestedMm);
  const snapped = snaps > base.snaps;
  const byGrid = after
    ? row.wall === CHANGED && Math.abs(drift) <= (after.ir.grid ?? 0) / 2 + TOLERANCE_MM
    : change.to !== undefined && !change.edits
      ? offGrid(change.to - from, before.ir.grid)
      : snapped;
  if (byGrid || snapped) {
    const share = byGrid && after && change.to !== undefined && !change.edits ? gridShare(base, change.to) : null;
    for (const o of row.openings) if (o.before && o.after) o.gridMm = share?.(o.id, o.after) ?? NOT_CHECKED;
  }
  if (byGrid)
    causes.push({ cause: "grid-drift", ...(snaps ? { code: "W_GRID_SNAPPED" } : {}), wallMm: drift ?? NOT_CHECKED });
  else if (row.wall === CHANGED) causes.push({ cause: "wall-off-request", wallMm: drift });
  if (after && row.landedMm === null) causes.push({ cause: "wall-not-found" });

  // A refused draft has no positions, so nothing below it is known either.
  const fixes = [];
  const errors = drawing.diagnostics.filter((d) => d.severity === "error");
  if (errors.length > LIMITS.errors) row.errorsOmitted = errors.length - LIMITS.errors;
  for (const d of errors.slice(0, LIMITS.errors)) {
    const fit = d.code === "E_OPENING_NIB";
    causes.push({
      // The code covers a short jamb and an opening longer than its wall. The message says which.
      cause: fit ? "opening-does-not-fit" : "not-compiled",
      code: d.code ?? null,
      ...(fit ? among(openingsAt(base, draft, d.span)) : {}),
      message: d.message,
    });
    if (fit) fixes.push(...(d.fixes ?? []));
  }
  if (!after && !errors.length) causes.push({ cause: "several-storeys" });

  for (const o of after ? row.openings : []) {
    if (!o.before || !o.after) {
      causes.push({ cause: o.after ? "opening-added" : "opening-removed", opening: o.id });
      continue;
    }
    if (o.spaces === CHANGED)
      causes.push({
        cause: "reattached",
        opening: o.id,
        from: o.joined.before,
        to: o.joined.after,
        ...(o.straddles ? { straddles: o.straddles } : {}),
      });
    if (o.ends === CHANGED)
      causes.push({ cause: "off-host", opening: o.id, offWallMm: o.offWallMm, pastEndMm: o.pastEndMm });
    if (o.kept && o.centre === CHANGED) {
      const grid = o.gridMm;
      const byGrid = typeof grid === "object" && still(minus(grid, o.movedMm));
      causes.push({
        cause: byGrid ? "moved-by-grid" : "moved",
        opening: o.id,
        movedMm: o.movedMm,
        ...(grid === undefined ? {} : { gridMm: grid }),
      });
    }
  }
  // A lock also reads width, swing and the placement rule.
  for (const l of row.locks.ids) {
    const o = row.openings.find((r) => r.id === l.id);
    if (l.status === CHANGED && o.centre !== CHANGED && o.spaces !== CHANGED)
      causes.push({ cause: "lock-changed", opening: l.id, detail: l.detail });
  }

  const list = after ? diagnosticList(source, draft, { impact: report }) : null;
  row.warnings = list?.compared
    ? { status: verdict(!list.new.length), new: [...new Set(list.new.map((d) => d.code))].sort() }
    : {
        status: NOT_CHECKED,
        new: [...new Set(after ? report.diagnostics.broke.map((d) => d.code) : [])].sort(),
        ...(list ? { notes: [...new Set(list.notes.map((n) => n.cause ?? n.kind))].sort() } : {}),
      };
  // impact() moves a keep's own warning out of the diagnostics.
  const keeps = after ? keepsIn(report, change.edits !== undefined) : [];
  row.keeps = after
    ? {
        status: verdict(!keeps.length),
        changed: keeps.slice(0, LIMITS.others),
        ...(keeps.length > LIMITS.others ? { omitted: keeps.length - LIMITS.others } : {}),
      }
    : { status: NOT_CHECKED, changed: [] };
  for (const k of row.keeps.changed) causes.push({ cause: "keep", ...k });
  if (row.warnings.new.length) causes.push({ cause: "new-warnings", codes: row.warnings.new });
  const door = row.openings.find((o) => o.id === entrance);
  const linted = list?.raw.candidate.check;
  row.entrance =
    entrance === null
      ? null
      : !after || !linted.ran
        ? NOT_CHECKED
        : overall([
            door.spaces,
            door.after ? door.ends : CHANGED,
            verdict(
              door.joined?.after?.includes("exterior") && !linted.diagnostics.some((d) => d.code === "W_NO_ENTRANCE"),
            ),
          ]);
  row.causes = causes;
  const all = [
    row.wall,
    row.locks.status,
    row.warnings.status,
    row.keeps.status,
    ...(row.entrance ? [row.entrance] : []),
  ];
  if (row.openingsOmitted) all.push(NOT_CHECKED);
  for (const o of row.openings) all.push(o.spaces, o.ends, ...(o.kept ? [o.centre] : []));
  row.ready = row.compiled && causes.length === 0 && all.every((s) => s === HOLDS);
  // What the compiler suggests is another request, not a repair: paste it in and say what it gives up.
  if (tryFixes && fixes.length)
    row.suggested = fixes.slice(0, LIMITS.fixes).map((fix) => {
      const changed = fixChange(base, draft, change.to, fix);
      if (!changed || change.edits) return { title: fix.title, status: NOT_CHECKED };
      return { title: fix.title, ...tradeOff(base, changed, wanted) };
    });
  return { draft, row };
}

/** What a change gives up, what still fails besides, and whether taking it back restores the parent. */
function tradeOff(base, change, target) {
  const { row, draft } = check(base, change, { target, tryFixes: false });
  const relaxes = [];
  const unmet = [];
  const unknown = [];
  const put = (list, name, status) => {
    if (status === CHANGED) list.push(name);
    else if (status !== HOLDS) unknown.push(name);
  };
  put(relaxes, `wall at ${row.requestedMm}`, row.wall);
  for (const o of row.openings) {
    if (o.kept) put(relaxes, `${o.id} centre`, o.centre);
    if (base.order.spaces[o.id]) put(relaxes, `${o.id} rooms`, o.spaces);
    else put(unmet, `${o.id} rooms`, o.spaces);
    put(unmet, `${o.id} ends`, o.ends);
  }
  for (const l of row.locks.ids) put(unmet, `lock ${l.id}`, l.status);
  if (row.entrance) put(unmet, "entrance", row.entrance);
  if (row.warnings.new.length) unmet.push(...row.warnings.new);
  else put(unmet, "warnings", row.warnings.status);
  if (row.keeps.status === CHANGED) unmet.push(...row.keeps.changed.map((k) => `keep ${k.keep}`));
  else put(unmet, "keeps", row.keeps.status);
  for (const c of row.causes)
    if (["opening-does-not-fit", "not-compiled", "change-not-applied", "several-storeys"].includes(c.cause))
      unmet.push(c.code ?? c.cause);
  const back = draft === null ? null : undo(draft, base.source, change, base.order.move.parameter);
  return {
    change,
    compiled: row.compiled,
    landedMm: row.landedMm,
    relaxes,
    unmet: [...new Set(unmet)],
    unknown,
    restores: back === base.source,
  };
}

/**
 * Whether the grid has already moved the wall. A wall that stands where its number puts it stays
 * there when the number goes just under half a grid either way. One that was rounded is nearer to
 * one of the two edges, so one of those steps carries it over. `null` when a step does not draw.
 */
function wallRounded(source, move, { ir, wall }, from) {
  if (!(ir.grid > 0)) return false;
  const step = 0.49 * ir.grid;
  const beside = [from - step, from + step].map((to) => {
    const text = apply(source, { to: mm(to) }, move.parameter);
    return text === null ? null : (read(text, move).plan?.wall ?? null);
  });
  if (beside.some((at) => at !== null && !near(at, wall))) return true;
  return beside.includes(null) ? null : false;
}

const refuse = (code, field, source) => ({ answer: "refused", reason: { code, field }, rows: [], next: source });

/** The host's own draft, measured once. It must meet the host's record before anything moves. */
function start(host) {
  if (!host || typeof host !== "object") return refuse("missing-or-unsupported", "host", null);
  const { source, order } = host;
  const missing = problem(order);
  if (missing) return refuse("missing-or-unsupported", missing, source);
  if (typeof source !== "string" || source.length > LIMITS.source) return refuse("unverified", "source", source);
  if (digest(source) !== order.parent) return refuse("changed-draft", "parent", source);
  const { plan, snaps } = read(source, order.move);
  if (!plan) return refuse("unverified", "parent.plan", source);
  if (plan.wall === null) return refuse("unverified", "parent.wall", source);
  const held = applyLetOverride(source, order.move.parameter, "0");
  const from = held.ok ? Number(held.before) : Number.NaN;
  if (!Number.isFinite(from)) return refuse("unverified", "move.parameter", source);
  const moved = wallRounded(source, order.move, plan, from);
  if (moved === null) return refuse("unverified", "parent.wall", source);
  if (moved)
    return {
      ...refuse("rounded-parent", "parent.wall", source),
      message: `grid ${plan.ir.grid} has already moved this wall from where ${order.move.parameter} = ${held.before} puts it. Write a number on the grid, or a finer grid, before moving the wall.`,
    };
  for (const id of named(order)) {
    const row = openingRow(id, plan, plan, order);
    if (!row.after) return refuse("requirement", `parent.${id}`, source);
    if (row.spaces !== HOLDS) return refuse("requirement", `parent.${id}.rooms`, source);
    if (row.ends !== HOLDS) return refuse("requirement", `parent.${id}.ends`, source);
  }
  return { base: { source, order, plan, snaps, from } };
}

/**
 * The change table. `candidates` is a list of `{ id, change }` in any order. `next` is the
 * accepted draft: the host's own text, unless the host's `accept` names one of these changes and
 * everything about that one was checked and holds.
 */
export function changeTable(readHost, candidates) {
  const host = structuredClone(readHost());
  const { base, ...stop } = start(host);
  if (!base) return stop;
  if (
    !Array.isArray(candidates) ||
    candidates.length > LIMITS.candidates ||
    !candidates.every((c) => typeof c?.id === "string" && changeOk(c.change)) ||
    new Set(candidates.map((c) => c.id)).size !== candidates.length
  )
    return refuse("missing-or-unsupported", "candidates", host.source);
  const rows = [];
  let taken = null;
  for (const { id, change } of candidates) {
    const { row, draft } = check(base, structuredClone(change));
    const granted = same(change, host.order.accept ?? null);
    rows.push({ id, ...row, granted });
    if (granted && row.ready) taken = { id, draft };
  }
  const now = readHost() ?? {};
  if (now.source !== host.source) return { ...refuse("changed-draft", "parent", now.source ?? null), rows };
  if (!same(now.order, host.order)) return { ...refuse("changed-order", "order", now.source), rows };
  return {
    answer: taken ? "next-draft" : "keep-parent",
    accepted: taken?.id ?? null,
    rows,
    next: taken?.draft ?? host.source,
  };
}

/**
 * Ways out of a conflict, each checked against one wanted position. Nothing here is chosen: a
 * change that draws may still give up a requirement only the host can waive.
 */
export function tradeOffs(readHost, target, options) {
  const host = structuredClone(readHost());
  const { base, ...stop } = start(host);
  if (!base) return stop;
  if (
    !Number.isFinite(target) ||
    !Array.isArray(options) ||
    options.length > LIMITS.candidates ||
    !options.every((o) => typeof o?.id === "string" && changeOk(o.change))
  )
    return refuse("missing-or-unsupported", "options", host.source);
  const {
    stop: ended,
    accepted,
    rows,
  } = search({
    inputs: structuredClone(options),
    exact({ change }) {
      const result = tradeOff(base, change, target);
      return { ...result, reasons: [...result.relaxes, ...result.unmet] };
    },
  });
  return {
    answer: ended,
    target,
    meetsAll: accepted,
    rows: rows.map(({ reasons: _, ...row }) => ({ ...row, granted: false })),
    next: host.source,
  };
}

const point = (p) => (p ? `(${p.x}, ${p.y})` : "none");

/** One cause in words. */
function say(c) {
  switch (c.cause) {
    case "grid-drift":
      return c.wallMm === NOT_CHECKED
        ? "grid rounding, landing not checked"
        : `grid rounding moved the wall ${c.wallMm} mm past the request`;
    case "moved-by-grid":
      return `${c.opening} moved by grid rounding (${c.movedMm.x}, ${c.movedMm.y}) mm`;
    case "moved":
      return `${c.opening} moved (${c.movedMm.x}, ${c.movedMm.y}) mm`;
    case "opening-does-not-fit":
      return (
        `${c.code}: ${c.openings.join(" or ") || "an opening"}` +
        `${c.openingsCount ? ` (one of ${c.openingsCount})` : ""} does not fit. ${c.message}`
      );
    case "not-compiled":
      return [c.code, c.message].filter(Boolean).join(": ");
    case "wall-off-request":
      return `the wall is ${c.wallMm} mm from the request, more than grid rounding explains`;
    case "keep":
      return (
        `keep ${c.status}: ${c.keep}` +
        (c.grade ? `, ${c.grade.before} to ${c.grade.after}` : "") +
        (c.limit ? `, limit ${c.limit.before} to ${c.limit.after}` : "")
      );
    case "reattached":
      return `${c.opening} now joins ${c.to.map((s) => s || "nothing").join(" and ")}, was ${c.from.join(" and ")}`;
    case "off-host":
      return `${c.opening} is ${c.offWallMm} mm off its wall and ${c.pastEndMm} mm past its end`;
    case "opening-removed":
      return `${c.opening} is gone`;
    case "new-warnings":
      return `new ${c.codes.join(", ")}`;
    default:
      return [c.code ?? c.cause, c.opening, c.detail].filter(Boolean).join(" ");
  }
}

/** The report as text. */
export function present(report) {
  if (report.answer === "refused")
    return `refused: ${report.reason.code} ${report.reason.field}${report.message ? `. ${report.message}` : ""}\n`;
  const out = [];
  for (const r of report.rows) {
    if (r.relaxes) {
      out.push(
        `${r.id}: gives up ${r.relaxes.join(", ") || "nothing"}; still unmet ${r.unmet.join(", ") || "nothing"}` +
          `; not checked ${r.unknown.join(", ") || "nothing"}; ${r.restores ? "can" : "cannot"} be taken back; not granted`,
      );
      continue;
    }
    out.push(
      `${r.id}: requested ${r.requestedMm}, landed ${r.landedMm ?? NOT_CHECKED}; locks ${r.locks.status}; ` +
        `warnings ${r.warnings.status}; keeps ${r.keeps.status}; ${r.ready ? "ready" : "not ready"}${r.granted ? ", granted" : ""}`,
    );
    for (const o of r.openings)
      out.push(
        `  ${o.id} ${point(o.before)} -> ${o.after ? point(o.after) : r.compiled ? "gone" : NOT_CHECKED}; ` +
          `${o.kept ? `centre ${o.centre}` : "centre free to move"}; rooms ${o.spaces}; ends ${o.ends}`,
      );
    for (const c of r.causes) out.push(`  why: ${say(c)}`);
    for (const s of r.suggested ?? [])
      out.push(
        `  compiler suggests: ${s.title}; ${s.relaxes ? `gives up ${s.relaxes.join(", ") || "nothing"}` : s.status}`,
      );
  }
  return `${out.join("\n")}\n`;
}

const moves = (...to) => to.map((v) => ({ id: String(v), change: { to: v } }));

/** The grid runs, the same move with the door written at a point, and the three ways out. */
export function example() {
  const relative = record(plan(), { to: 8400 });
  const absolute = record(plan({ entry: ABSOLUTE }));
  const fine = record(plan({ grid: 1 }));
  return {
    grid: changeTable(() => relative, moves(8400, 8405, 8410, 9000)),
    absolute: changeTable(() => absolute, moves(9000)),
    waysOut: tradeOffs(() => fine, 9000, waysOut),
  };
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--json")) {
    err("usage: node wall-move.mjs [--json]\n");
    return 2;
  }
  const reports = example();
  if (args.length) out(`${JSON.stringify(reports, null, 2)}\n`);
  else for (const [name, report] of Object.entries(reports)) out(`${name}\n${present(report)}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
