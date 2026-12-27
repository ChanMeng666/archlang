// RM9.88. Compare one appliance on one floor using only the package's public plan-view facts.
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  describe,
  doorLeaves,
  impact,
  instanceTransform,
  lintWithCoverage,
  parse,
  resolvePlan,
} from "@chanmeng666/archlang";
import { ABOVE_FLOOR, NOT_IN_THE_WAY } from "../turning-space/turning_space.mjs";

const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_SEGMENTS = 20_000;
const MAX_DIAGNOSTICS = 50_000;
const MAX_HITS = 16;
const MAX_TEXT = 128;
const RANGE_MM = 2 ** 25;
const EPS = 1e-6; // mm. Test inside the box so contact alone is clear, including on a slanted leaf.
const BACK_WARNING = "W_FIXTURE_BACK_TO_ROOM";

function footprint({ at, size }) {
  return { left: at.x, top: at.y, right: at.x + size.w, bottom: at.y + size.h };
}

// The rule picks a polygon by the fixture's centre, including the boundary.
// An absolute placement may have no room id, and a notch is outside the room.
function containsCentre(poly, device) {
  const x = device.at.x + device.size.w / 2;
  const y = device.at.y + device.size.h / 2;
  let inside = false;
  let a = poly.at(-1);
  for (const b of poly) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    if (Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)) <= EPS) return true;
    if (a.y > y !== b.y > y && x < a.x + ((y - a.y) * dx) / dy) inside = !inside;
    a = b;
  }
  return inside;
}

function frontUnchecked(coverage, ir, device, level) {
  const furniture = coverage?.families.find((f) => f.family === "furniture");
  if (!furniture || furniture.status === "skipped") return true;
  // Coverage groups polygon skips once per storey. Only plan-wide stops name codes.
  let skippedRooms;
  for (const skip of furniture.skipped ?? []) {
    if (skip.levels && !skip.levels.includes(level)) continue;
    if (skip.reason === "furniture-budget") return true;
    if (skip.reason === "plan-budget" && skip.codes?.includes(BACK_WARNING)) return true;
    if (skip.reason === "non-rectangular-room" && skip.level === level) {
      if (!skip.roomIds || skip.roomIds.length > MAX_ROWS) return true;
      skippedRooms = new Set(skip.roomIds);
    }
  }
  if (!skippedRooms) return false;
  let remaining = MAX_SEGMENTS;
  for (const room of ir.elements) {
    if (room.kind !== "room" || !room.poly || !skippedRooms.has(room.id)) continue;
    remaining -= room.poly.length;
    if (remaining < 0 || containsCentre(room.poly, device)) return true;
  }
  return false;
}

// A lint span names a statement, which may produce several pieces on one storey.
// Only in that case ask public impact for the ids of the warnings added to an empty plan.
function hasFrontWarning(source, ir, device, level, needsBacking, diagnostics) {
  const sameStatement = (row) => row.span?.start === device.span.start && row.span?.end === device.span.end;
  const warning = (row) =>
    row.level === level && (row.code === BACK_WARNING || (needsBacking && row.code === "W_FIXTURE_FLOATING"));
  if (diagnostics.length > MAX_DIAGNOSTICS) throw new RangeError("Too many lint diagnostics");
  if (!diagnostics.some((d) => warning(d) && sameStatement(d))) return false;
  if (!ir.elements.some((e) => e.kind === "furniture" && e !== device && sameStatement(e))) return true;
  const rows = impact('plan "Empty" { units mm }', source).diagnostics.broke;
  if (rows.length > MAX_DIAGNOSTICS) throw new RangeError("Too many impact diagnostics");
  return rows.some((d) => warning(d) && (d.element === device.id || d.element === undefined));
}

// A missing rotate also represents an explicit zero. Read the one public statement
// to distinguish that from centering or an unresolved corner, even inside a turned instance.
function frontEstablished(source, floor, ir, device, fact) {
  if (!device.span) return false;
  const text = source.slice(device.span.start, device.span.end);
  const written = parse(`plan "Piece" { units mm\n${text}\n}`).plan?.body[0];
  if (written?.kind !== "furniture") return false;
  const placement = written.rotate || written.facing ? undefined : written.place;
  // With neither walls nor polygons the rule has zero reads and cannot skip a piece.
  if (ir.walls.length || ir.elements.some((e) => e.kind === "room" && e.poly)) {
    const { diagnostics, coverage } = lintWithCoverage(source);
    if (hasFrontWarning(source, ir, device, floor.level, placement?.anchor === "top", diagnostics)) return false;
    const stated = written.rotate || written.against || written.againstEdge;
    if (!stated && frontUnchecked(coverage, ir, device, floor.level)) return false;
  }
  if (!placement) return true;
  const { mode, anchor } = placement;
  if (mode === "centered" || anchor === "center") return false;
  if (!ir.walls.length) return false;
  if (anchor === "top") return true;
  // A local zero at another edge or a corner cannot establish a unique back.
  // A rotation of the instance alone is still local zero.
  const frame = fact.instance && floor.instances?.find((i) => i.name === fact.instance);
  const upright = frame ? instanceTransform(frame).k * 90 : 0;
  return (fact.rotate ?? 0) !== upright;
}

// The footprint is already in plan axes. The front starts at the bottom and turns clockwise.
const FRONT = { 0: "bottom", 90: "left", 180: "top", 270: "right" };

function extended(box, edge, mm) {
  const sign = edge === "left" || edge === "top" ? -1 : 1;
  return { ...box, [edge]: box[edge] + sign * mm };
}

function overlaps(a, b) {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

// Clip the segment's parameter interval [0,1] to each axis. A repeated route point has no length.
function crosses(a, b, box) {
  if (a.x === b.x && a.y === b.y) return false;
  let lo = 0;
  let hi = 1;
  function clip(start, end, min, max) {
    if (start === end) return start >= min && start <= max;
    const t = (min - start) / (end - start);
    const u = (max - start) / (end - start);
    lo = Math.max(lo, Math.min(t, u));
    hi = Math.min(hi, Math.max(t, u));
    return lo <= hi;
  }
  return clip(a.x, b.x, box.left, box.right) && clip(a.y, b.y, box.top, box.bottom);
}

// The point of the box nearest the hinge must be in the disc. If outside its quadrant,
// a segment from there to any hit stays in both convex sets (box and disc) and crosses a radius.
function swingMeets({ hinge, farJamb, leafEnd, radius }, box) {
  const dx = Math.max(box.left, Math.min(hinge.x, box.right)) - hinge.x;
  const dy = Math.max(box.top, Math.min(hinge.y, box.bottom)) - hinge.y;
  if (Math.hypot(dx, dy) > radius) return false;
  const forward = (tip) => dx * (tip.x - hinge.x) + dy * (tip.y - hinge.y) >= 0;
  return (forward(farJamb) && forward(leafEnd)) || crosses(hinge, farJamb, box) || crosses(hinge, leafEnd, box);
}

function routeMeets(points, box) {
  for (let i = 1; i < points.length; i++) {
    if (crosses(points[i - 1], points[i], box)) return true;
  }
  return false;
}

function measure(bounds, device, elements, routes) {
  const box = {
    left: bounds.left + EPS,
    top: bounds.top + EPS,
    right: bounds.right - EPS,
    bottom: bounds.bottom - EPS,
  };
  if (box.left >= box.right || box.top >= box.bottom) throw new RangeError("Box below measurement precision");
  const hits = [];
  const notCounted = [];
  let count = 0;
  let excluded = 0;
  let unhosted = 0;
  let withoutSwing = 0;
  function record(kind, id, category, index, reason) {
    const n = reason ? ++excluded : ++count;
    if (n > MAX_HITS) return;
    const list = reason ? notCounted : hits;
    list.push({
      kind,
      id: id.length <= MAX_TEXT ? id : null,
      category: category.length <= MAX_TEXT ? category : null,
      index,
      ...(reason ? { reason } : {}),
    });
  }

  for (const [index, item] of elements.entries()) {
    if (item.kind === "furniture" && item !== device && overlaps(box, footprint(item))) {
      const reason = NOT_IN_THE_WAY.includes(item.category)
        ? ABOVE_FLOOR.includes(item.category)
          ? "above-floor"
          : "underlay"
        : undefined;
      record("furniture", item.id, item.category, index, reason);
    } else if (item.kind === "door") {
      const category = item.doorKind ?? "hinged";
      const leaves = doorLeaves(item);
      if (!leaves.length) {
        if (category === "hinged" || category === "double") unhosted++;
        else withoutSwing++;
      } else if (leaves.some((leaf) => swingMeets(leaf, box))) {
        record("door", item.id, category, index);
      }
    }
  }
  let remaining = MAX_SEGMENTS;
  for (const [index, route] of routes.entries()) {
    remaining -= route.points.length - 1;
    if (remaining < 0) throw new RangeError("Too many route segments on this floor");
    if (routeMeets(route.points, box)) record("route", route.id, route.kind, index);
  }
  return {
    status: count ? "overlap" : unhosted ? "unknown" : "clear",
    ...(unhosted && !count ? { reason: "unhosted-swing" } : {}),
    bounds_mm: bounds,
    count,
    hits,
    omitted: count - hits.length,
    not_counted: { count: excluded, items: notCounted, omitted: excluded - notCounted.length },
    doors_without_swing: withoutSwing,
    unhosted_swing_doors: unhosted,
  };
}

/** Supply the full-width projection beyond this appliance's front in mm, or omit it for unknown. */
export function dishwasherDoor(source, level, id, travelMm = null, reference = null) {
  if (source.length > MAX_BYTES || Buffer.byteLength(source) > MAX_BYTES) throw new RangeError("Plan exceeds 1 MiB");
  if (!Number.isSafeInteger(level) || typeof id !== "string" || !id || id.length > MAX_TEXT) {
    throw new RangeError("Invalid level or id");
  }
  if (travelMm !== null && !(Number.isFinite(travelMm) && travelMm > 0 && travelMm <= RANGE_MM)) {
    throw new RangeError("Supply positive travel in mm within the model range or omit it");
  }
  if (
    reference !== null &&
    (travelMm === null || typeof reference !== "string" || reference.length > MAX_TEXT || !reference.trim())
  ) {
    throw new RangeError("Supply a short source for a known travel only");
  }

  const summary = describe(source);
  if (!summary.ok) return { ok: false, error: summary.diagnostics.find((d) => d.severity === "error")?.code };
  const resolved = resolvePlan(source);
  if (Math.max(resolved.levels.length, summary.levels?.length ?? 0) > MAX_ROWS) throw new RangeError("Too many levels");
  const floor = summary.levels?.length ? summary.levels.find((s) => s.level === level) : level === 1 && summary;
  const ir = resolved.levels.length ? resolved.levels.find((s) => s.level === level)?.ir : resolved.ir;
  if (!floor || !ir) throw new RangeError("Level unavailable");
  const routes = floor.routes ?? [];
  if (Math.max(ir.elements.length, floor.furniture.length, routes.length, floor.instances?.length ?? 0) > MAX_ROWS) {
    throw new RangeError("Too many rows on this floor");
  }
  const fact = floor.furniture.find((f) => f.id === id);
  const device = ir.elements.find((e) => e.kind === "furniture" && e.id === id);
  if (fact?.category !== "dishwasher" || !device) throw new RangeError("No such dishwasher on this level");

  const rotate = frontEstablished(source, floor, ir, device, fact) ? (fact.rotate ?? 0) : null;
  const front = rotate === null ? null : FRONT[rotate];
  const body = footprint(device);
  const check = (box) => measure(box, device, ir.elements, routes);
  const result = {
    ok: true,
    level,
    id,
    rotate,
    front_edge: front,
    scope: "2D full-width projection vs floor furniture boxes, hosted door swings and drawn or hidden route lines",
    travel_mm: travelMm,
    travel_source: travelMm === null ? null : (reference ?? "caller"),
    closed: check(body),
    open: { status: "unknown", reason: front ? "missing-travel" : "front-not-established" },
  };
  if (travelMm !== null && front) {
    const open = extended(body, front, travelMm);
    if (
      Object.values(open).some((n) => Math.abs(n) > RANGE_MM) ||
      open.right - open.left > RANGE_MM ||
      open.bottom - open.top > RANGE_MM
    ) {
      throw new RangeError("Open box outside model range");
    }
    const measured = check(open);
    // The open envelope contains the closed one. Count new obstacles even if the lists are capped.
    result.open = { ...measured, new_count: measured.count - result.closed.count };
  }
  return result;
}

const usage = "Usage: node check.mjs plan.arch level dishwasher-id [travel-mm [source]]";

export function main(args) {
  const [file, level, id, travel, reference] = args;
  if (
    args.length < 3 ||
    args.length > 5 ||
    level.length > 17 ||
    !/^-?\d+$/.test(level) ||
    (travel !== undefined && (travel.length > 32 || !/^\d+(?:\.\d+)?$/.test(travel))) ||
    reference?.startsWith("-")
  ) {
    throw new RangeError(usage);
  }
  const stat = statSync(file);
  if (!stat.isFile() || stat.size > MAX_BYTES) throw new RangeError("Expected a plan file up to 1 MiB");
  return dishwasherDoor(
    readFileSync(file, "utf8"),
    Number(level),
    id,
    travel === undefined ? null : Number(travel),
    reference,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const report = main(process.argv.slice(2));
    console.log(JSON.stringify(report));
    if (!report.ok) process.exitCode = 1;
  } catch (error) {
    console.error(error instanceof RangeError ? error.message : "Cannot read the plan");
    process.exitCode = 2;
  }
}
