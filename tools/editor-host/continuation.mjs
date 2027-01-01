// A second process checks a move against the host's last confirmed width. No file writes.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { applyLetOverride, compile, describe, doorSwing, impact, lint, resolvePlan } from "@chanmeng666/archlang";
import { digest } from "./handoff.mjs";

// The original brief and the two decisions are host records. Never infer a yes from a drawing.
const request = {
  fixed: ["entry", "east"],
  between: ["bedroom", "living"],
  swingInto: "bedroom",
  widthMm: 900,
};

export const RELATIVE = "door id=entry on living.bottom at 2900 from end width 900 swing into living";

/** The two rooms both examples move a wall between. `entry` is the whole line of the south door. */
export function plan({ split = 5000, width = 900, grid = 10, entry = RELATIVE } = {}) {
  return `plan "Keep the latest width" {
  units mm
  grid ${grid}
  let split = ${split}
  room id=bedroom at (100,100) size (split - 100) x 7800 uses bedroom
  room id=living at (split,100) size (11900 - split) x 7800 uses living
  walls from rooms exterior 200 partition 100
  door id=inside between bedroom and living at center width ${width} swing into bedroom
  ${entry}
  window id=east on living.right at center width 1800
}
`;
}

export function example() {
  const issue = (source, widthMm) => ({
    parent: digest(source),
    request: structuredClone(request),
    confirmed: { door: "inside", widthMm },
    move: { parameter: "split", door: "inside", fromMm: 5000, toMm: 4500 },
    expires: 10,
  });
  const old = plan({ split: 5000, width: 900, grid: 1 });
  const source = plan({ split: 5000, width: 1049, grid: 1 });
  const order = issue(source, 1049);
  const good = { parent: source, order: structuredClone(order), draft: plan({ split: 4500, width: 1049, grid: 1 }) };
  const rollback = { ...good, draft: plan({ split: 4500, width: 900, grid: 1 }) };
  const stale = { parent: old, order: issue(old, 900), draft: rollback.draft };
  return { host: { source, order, now: 1 }, good, rollback, stale };
}

const refuse = (code, field, checks = {}) => ({ answer: "refused", reason: { code, field }, checks });
const isLength = (mm) => Number.isSafeInteger(mm) && mm > 0;

// This example knows one brief, one horizontal move and one confirmed nominal width.
function problem(order, now) {
  if (!order?.parent) return refuse("missing", "parent");
  if (!same(order.request, request)) {
    const part = Object.keys(request).find((key) => !same(order.request?.[key], request[key]));
    return refuse("missing-or-unsupported", order.request && part ? `request.${part}` : "request");
  }
  const { confirmed, move, expires } = order;
  if (!isLength(confirmed?.widthMm)) return refuse("missing-or-unsupported", "confirmed.widthMm");
  if (confirmed.door !== "inside") return refuse("missing-or-unsupported", "confirmed.door");
  if (Object.keys(confirmed).length !== 2) return refuse("unexpected-field", "confirmed");
  if (
    !isLength(move?.fromMm) ||
    !isLength(move.toMm) ||
    move.fromMm === move.toMm ||
    !same(move, { parameter: "split", door: "inside", fromMm: move.fromMm, toMm: move.toMm })
  )
    return refuse("missing-or-unsupported", "move");
  if (Object.keys(order).some((key) => !["parent", "request", "confirmed", "move", "expires"].includes(key)))
    return refuse("unexpected-field", "order");
  if (!Number.isFinite(now)) return refuse("missing-time", "now");
  if (!Number.isFinite(expires)) return refuse("missing-time", "expires");
  if (now >= expires) return refuse("expired", "expires");
}

// Only this pair of rectangular floors. Establish which side is the bedroom before reading
// the open leaf. The wall-relative word "in" alone does not identify a room.
function floor(left, right) {
  return [
    { x: left, y: 100 },
    { x: right, y: 100 },
    { x: right, y: 7900 },
    { x: left, y: 7900 },
  ];
}

function measure(source, side, x, order, checks) {
  const stop = (field) => refuse("unverified", `${side}.${field}`, checks);
  if (typeof source !== "string" || source.length > 65536) return stop("source");
  const { ir, levels } = resolvePlan(source);
  if (!ir || levels.length || ir.grid !== 1 || ir.units !== "mm") return stop("plan");
  if (ir.elements.length !== 6 || ir.walls.length !== 2) return stop("inventory");
  const drawing = compile(source);
  if (!drawing.svg || drawing.errors.length) return stop("plan");
  const facts = describe(source);
  if (!facts.ok || facts.rooms.length !== 2 || facts.access.edges.length !== 2) return stop("rooms");
  const polygon = (id) => facts.rooms.find((r) => r.id === id)?.floor_polygon;
  const [west, east] = order.request.between;
  const element = (kind, id) => ir.elements.find((e) => e.kind === kind && e.id === id);
  const door = element("door", order.move.door);
  const entry = element("door", "entry");
  const edge = facts.access.edges.find((e) => e.kind === "door" && e.doorId === order.move.door);
  const wall = door?.host;
  if (!wall || !edge || edge.ambiguous || edge.hostWallId !== wall.wallId) return stop("inside.host");
  const split = wall.a.x;
  const rooms = same(polygon(west), floor(100, split)) && same(polygon(east), floor(split, 11900));
  const swing = doorSwing(door);
  // A fallback is local to the door statement. A truncated report can hide one.
  const fallback = (opening) =>
    drawing.diagnostics.some((d) => d.code === "W_SWING_ROOM_NOT_ADJACENT" && (!d.span || same(d.span, opening?.span)));
  const truncated = drawing.diagnostics.some((d) => d.code === "W_DIAGNOSTIC_LIMIT");
  const dx = swing && swing.leafEnd.x - swing.hinge.x;
  const into = rooms && !truncated && !fallback(door) && dx ? (dx < 0 ? west : east) : null;
  const rows = {};
  checks[side] = rows;
  function check(field, expected, measured) {
    rows[field] = { expected, measured, ok: same(expected, measured) };
  }
  check("rooms", true, rooms);
  check(
    "partition",
    { a: { x, y: 100 }, b: { x, y: 7900 }, thickness: 100, category: "partition" },
    { a: wall.a, b: wall.b, thickness: wall.thickness, category: wall.category },
  );
  check("entry", { x: 9000, y: 7900 }, entry?.at ?? null);
  check("east", { x: 11900, y: 4000 }, element("window", "east")?.at ?? null);
  check("inside.centre", { x, y: 4000 }, door.at);
  check("inside.between", order.request.between, edge.between);
  check("inside.swingInto", order.request.swingInto, into);
  check("inside.widthMm", order.confirmed.widthMm, door.width);
  if (!rooms) return refuse("requirement", `${side}.rooms`, checks);
  if (!into) return stop("inside.swingInto");
  if (fallback(entry)) return stop("entry.swingInto");
  const failed = Object.keys(rows).find((field) => !rows[field].ok);
  if (failed) return refuse("requirement", `${side}.${failed}`, checks);
}

// The returned order can be internally consistent and obsolete. Compare it with the host's
// copy before reading either plan. Only the host's terms set the checks.
function receive(delivery, issued, now) {
  const bad = problem(issued, now);
  if (bad) return bad;
  const { parent, order, draft } = delivery ?? {};
  if (typeof parent !== "string" || parent.length > 65536 || digest(parent) !== issued.parent)
    return refuse("wrong-parent", "parent");
  if (!same(order, issued)) return refuse("wrong-order", "order");
  if (Object.keys(delivery).some((key) => !["parent", "order", "draft"].includes(key)))
    return refuse("unexpected-field", "delivery");
  const checks = { parent: issued.parent };
  const { parameter, fromMm, toMm } = issued.move;
  const before = measure(parent, "before", fromMm, issued, checks);
  if (before) return before;
  const after = measure(draft, "after", toMm, issued, checks);
  // A width rollback still passes both locks. Show that evidence even on refusal.
  if (after?.reason.code === "unverified") return after;
  const change = impact(parent, draft, { lock: issued.request.fixed });
  const { lock } = change;
  if (
    !change.ok ||
    change.coverage?.elements?.status !== "compared" ||
    change.unknown?.length ||
    change.contacts_truncated ||
    change.contacts_omitted ||
    !lock?.checked ||
    lock.refused.length
  )
    return refuse("unverified", "locks", checks);
  checks.locks = { checked: lock.checked, locked: lock.locked, ok: lock.ok };
  if (after) return after;
  if (!lock.ok) return refuse("lock-changed", "locks", checks);
  const edit = applyLetOverride(parent, parameter, String(toMm));
  if (!edit.ok || edit.source !== draft) return refuse("outside-move", "draft.source", checks);
  checks.insideMoveMm = checks.after["inside.centre"].measured.x - checks.before["inside.centre"].measured.x;
  checks.bedroomNoWindow = lint(draft).some((d) => d.code === "W_BEDROOM_NO_WINDOW");
  return { answer: "next-draft", checks, draft };
}

function handTo(delivery, order, now) {
  const run = spawnSync(
    process.execPath,
    [fileURLToPath(import.meta.url), "--receive", JSON.stringify({ order, now })],
    {
      input: JSON.stringify(delivery),
      env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
      encoding: "utf8",
      timeout: 60_000,
    },
  );
  // A child exiting before it reads the pipe can also leave EPIPE. Prefer its exit code.
  let found = run.status === null ? (run.error?.code ?? run.signal) : `exit ${run.status}`;
  if (run.status === 0 && !run.error) {
    try {
      const row = JSON.parse(run.stdout);
      if (row?.answer === "refused" && row.reason?.code && row.reason.field) return row;
      if (row?.answer === "next-draft" && row.checks?.parent === order.parent && typeof row.draft === "string")
        return row;
    } catch {
      // Report malformed or empty output below, just like a missing answer.
    }
    found = run.stdout.trim() ? "unreadable output" : "no output";
  }
  const result = refuse("no-answer", "receiver");
  return { ...result, reason: { ...result.reason, found, stderr: run.stderr || "" } };
}

/** Only the host can adopt text. Read its current source and terms again at that point. */
export function review(readHost, delivery, { separate = true } = {}) {
  const { source, order, now } = structuredClone(readHost());
  const bad = problem(order, now);
  if (bad) return { ...bad, next: source };
  if (typeof source !== "string" || source.length > 65536)
    return { ...refuse("unverified", "parent.source"), next: source };
  if (digest(source) !== order.parent) return { ...refuse("changed-draft", "parent"), next: source };
  const check = separate ? handTo : receive;
  const { draft, ...report } = check(delivery, order, now);
  const { source: next, order: latest, now: atCommit } = readHost();
  if (next !== source) return { ...refuse("changed-draft", "parent"), next };
  if (!same(latest, order)) return { ...refuse("changed-order", "order"), next };
  const expired = problem(latest, atCommit);
  if (expired) return { ...expired, next };
  return { ...report, next: report.answer === "next-draft" ? draft : next };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === "--receive" && process.argv.length === 4) {
    const { order, now } = JSON.parse(process.argv[3]);
    process.stdout.write(JSON.stringify(receive(JSON.parse(readFileSync(0, "utf8")), order, now)));
  } else if (process.argv.length === 2) {
    const { host, good, rollback, stale } = example();
    const read = () => host;
    console.log(
      JSON.stringify({ good: review(read, good), rollback: review(read, rollback), stale: review(read, stale) }),
    );
  } else {
    console.error("Usage: node continuation.mjs");
    process.exitCode = 2;
  }
}
