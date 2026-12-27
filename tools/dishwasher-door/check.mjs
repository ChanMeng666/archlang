// RM9.88. Compare one appliance on one floor using only the package's public plan-view facts.
import { readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, doorLeaves, resolvePlan } from "@chanmeng666/archlang";

const MAX_BYTES = 1024 * 1024;
const MAX_ROWS = 5000;
const MAX_SEGMENTS = 20_000;
const MAX_HITS = 16;
const MAX_TEXT = 128;
const RANGE_MM = 2 ** 25;
const EPS = 1e-6; // mm. Test inside the box so contact alone is clear, including on a slanted leaf.

function footprint({ at, size }) {
  return { left: at.x, top: at.y, right: at.x + size.w, bottom: at.y + size.h };
}

// The footprint is already in plan axes. The front starts at the bottom and turns clockwise.
function extended(box, rotate, mm) {
  switch (rotate) {
    case 0:
      return { ...box, bottom: box.bottom + mm };
    case 90:
      return { ...box, left: box.left - mm };
    case 180:
      return { ...box, top: box.top - mm };
    case 270:
      return { ...box, right: box.right + mm };
    default:
      throw new RangeError("Expected a quarter-turn");
  }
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
  let count = 0;
  let withoutSwing = 0;
  function hit(kind, id, index) {
    count++;
    if (count <= MAX_HITS) hits.push({ kind, id: id.length <= MAX_TEXT ? id : null, index });
  }

  for (const [index, item] of elements.entries()) {
    if (item.kind === "furniture" && item !== device && overlaps(box, footprint(item))) {
      hit("furniture", item.id, index);
    } else if (item.kind === "door") {
      const leaves = doorLeaves(item);
      if (!leaves.length) withoutSwing++;
      if (leaves.some((leaf) => swingMeets(leaf, box))) hit("door", item.id, index);
    }
  }
  let remaining = MAX_SEGMENTS;
  for (const [index, route] of routes.entries()) {
    remaining -= route.points.length - 1;
    if (remaining < 0) throw new RangeError("Too many route segments on this floor");
    if (routeMeets(route.points, box)) hit("route", route.id, index);
  }
  return {
    status: count ? "overlap" : "clear",
    bounds_mm: bounds,
    count,
    hits,
    omitted: count - hits.length,
    doors_without_swing: withoutSwing,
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
  if (Math.max(ir.elements.length, floor.furniture.length, routes.length) > MAX_ROWS) {
    throw new RangeError("Too many rows on this floor");
  }
  const fact = floor.furniture.find((f) => f.id === id);
  const device = ir.elements.find((e) => e.kind === "furniture" && e.id === id);
  if (fact?.category !== "dishwasher" || !device) throw new RangeError("No such dishwasher on this level");

  const rotate = fact.rotate ?? 0;
  const body = footprint(device);
  const check = (box) => measure(box, device, ir.elements, routes);
  const result = {
    ok: true,
    level,
    id,
    rotate,
    scope: "2D full-width projection vs furniture boxes, door swings and drawn or hidden route lines",
    travel_mm: travelMm,
    travel_source: travelMm === null ? null : (reference ?? "caller"),
    closed: check(body),
    open: { status: "unknown", reason: "missing-travel" },
  };
  if (travelMm !== null) {
    const open = extended(body, rotate, travelMm);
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
