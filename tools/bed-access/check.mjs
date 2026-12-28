// One selected bed, one exterior door, one rectangular room on the selected level.
import { readFileSync } from "node:fs";
import { describe, doorLeaves, resolvePlan } from "@chanmeng666/archlang";
import { isDirectRun } from "../../scripts/direct-run.ts";
import { ABOVE_FLOOR, NOT_IN_THE_WAY } from "../turning-space/turning_space.mjs";
import { MAX_ITEMS, box, connected, contains, overlaps, threshold } from "./passage.mjs";

const validId = (s) => typeof s === "string" && s.length > 0 && s.length <= 96;
const length = (n) => Number.isFinite(n) && n > 0 && n <= 2 ** 25;
const clear = Object.freeze({ status: "clear" });
const blocked = (reason, by) => ({ status: "blocked", reason, ...(by && { by }) });
const unknown = (reason) => ({ status: "unverified", reason });
const unchecked = ["equipment sweeps", "maintenance space", "headroom", "door hardware and other leaves"];

function missing(reason) {
  const row = unknown(reason);
  return { static: row, swing: row, zone: row, route: row, unverified: ["entry sweep", ...unchecked] };
}

const record = (o) =>
  o !== null && typeof o === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(o));

function validate(request) {
  const fields = ["level", "bed", "side", "widthMm", "depthMm", "doorState", "clearWidthMm", "entry", "heights"];
  if (!record(request)) throw new TypeError("Expected a request");
  for (const key in request)
    if (!Object.hasOwn(request, key) || !fields.includes(key)) throw new RangeError("Unknown request field");
  const { level, bed, side, widthMm, depthMm, doorState, clearWidthMm, entry, heights = {} } = request;
  if (
    !Number.isSafeInteger(level) ||
    !validId(bed) ||
    !validId(entry) ||
    !["left", "right"].includes(side) ||
    !["open", "closed"].includes(doorState) ||
    !length(widthMm) ||
    !length(depthMm) ||
    !length(clearWidthMm)
  )
    throw new RangeError("Supply the level, bed, side, zone dimensions, door state, clear width and entry");
  if (!record(heights)) throw new TypeError("Expected height ranges");
  return { level, bed, side, widthMm, depthMm, doorState, clearWidthMm, entry, heights };
}

function footprint({ at, size }) {
  return box(at.x, at.y, at.x + size.w, at.y + size.h);
}

// Check the actual net floor boundary. A split straight side is fine, a notch or hole is not.
function rectangle(rings) {
  if (rings?.length !== 1 || !rings[0].length || rings[0].length > MAX_ITEMS) return null;
  const edges = rings[0];
  if (edges.some((e) => e.t !== "line")) return null;
  const xs = edges.map((e) => e.a.x);
  const ys = edges.map((e) => e.a.y);
  const floor = box(Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys));
  for (const { a, b } of edges) {
    if (a.x === b.x && (a.x === floor.left || a.x === floor.right)) continue;
    if (a.y === b.y && (a.y === floor.top || a.y === floor.bottom)) continue;
    return null;
  }
  return floor;
}

// Left and right are local to the upright bed, before reflection and rotation.
// The resolved footprint already has its final plan dimensions.
function bedside(bed, { side, widthMm, depthMm }) {
  const b = footprint(bed);
  const x = (b.left + b.right) / 2;
  const y = (b.top + b.bottom) / 2;
  const half = widthMm / 2;
  const left = (side === "left") !== !!bed._mirror;
  const edge = ["left", "top", "right", "bottom"][((bed.rotate ?? 0) / 90 + (left ? 0 : 2)) % 4];
  switch (edge) {
    case "left":
      return box(b.left - depthMm, y - half, b.left, y + half);
    case "right":
      return box(b.right, y - half, b.right + depthMm, y + half);
    case "top":
      return box(x - half, b.top - depthMm, x + half, b.top);
    case "bottom":
      return box(x - half, b.bottom, x + half, b.bottom + depthMm);
  }
}

// Host measurements are keyed by resolved id on this floor. No catalogue height is assumed.
function inventory(elements, heights) {
  const pieces = new Map();
  for (const e of elements) {
    if (e.kind !== "furniture") continue;
    const hanging = ABOVE_FLOOR.includes(e.category);
    if (!hanging && NOT_IN_THE_WAY.includes(e.category)) continue;
    pieces.set(e.id, { id: e.id, bounds: footprint(e), hanging });
  }
  for (const id in heights) {
    const p = pieces.get(id);
    const z = heights[id];
    if (
      !p ||
      !Object.hasOwn(heights, id) ||
      !Array.isArray(z) ||
      z.length !== 2 ||
      !length(z[1]) ||
      !(z[0] < z[1]) ||
      !(p.hanging ? length(z[0]) : z[0] === 0)
    )
      throw new RangeError("Use [bottom, top] in mm for a measured piece on this level");
    p.z = [z[0], z[1]];
  }
  return [...pieces.values()];
}

// Show one pair, preferring a proven collision over missing heights over separated projections.
function collisions(pieces) {
  let finding = clear;
  for (const [i, a] of pieces.entries()) {
    for (let j = 0; j < i; j++) {
      const b = pieces[j];
      if (!overlaps(a.bounds, b.bounds)) continue;
      const pair = [b.id, a.id];
      if (!a.hanging && !b.hanging) return { ...blocked("floor overlap"), pair };
      if (!a.z || !b.z) {
        finding = { ...unknown("missing height"), pair };
        continue;
      }
      const gapMm = Math.max(a.z[0] - b.z[1], b.z[0] - a.z[1]);
      const evidence = { pair, heights: [b.z, a.z], gapMm };
      if (gapMm < 0) return { ...blocked("height overlap"), ...evidence };
      if (finding.status === "clear") finding = { ...clear, ...evidence };
    }
  }
  return finding;
}

function span(a, b) {
  return box(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y));
}

// On an orthogonal host the public quarter-disc is its quadrant intersected with its disc.
function sweeps({ hinge, farJamb, leafEnd, radius }, b) {
  if (!overlaps(span(farJamb, leafEnd), b)) return false;
  const dx = Math.max(0, b.left - hinge.x, hinge.x - b.right);
  const dy = Math.max(0, b.top - hinge.y, hinge.y - b.bottom);
  return Math.hypot(dx, dy) < radius;
}

function operation(zone, floor, standing, parked) {
  if (!contains(floor, zone)) return blocked("outside net floor");
  const hit = standing.find((p) => overlaps(zone, p.bounds));
  if (hit) return blocked("occupied", hit.id);
  if (!parked) return unknown("unmeasured leaf");
  return parked.some((b) => overlaps(zone, b)) ? blocked("parked leaf") : clear;
}

function arrival(facts, door, request, floor, standing, parked, zone) {
  const { entry, doorState, clearWidthMm } = request;
  if (!door) return unknown("missing entry");
  const access = facts.access;
  const edge = access.edges.find((e) => e.doorId === entry);
  const reading = facts.clearances?.doorways.find((d) => d.id === entry);
  if (
    !access.entrances.includes(entry) ||
    access.closed_ground_omitted ||
    access.walled_courts_omitted ||
    !edge?.exterior ||
    edge.ambiguous ||
    edge.leaves ||
    edge.straddles ||
    !reading?.approach ||
    reading.clear_width_mm === undefined
  )
    return unknown("unverified entrance");
  const spare = edge.estimatedClearWidth - clearWidthMm;
  const evidence = {
    entry,
    clearWidthMm,
    estimatedMm: edge.estimatedClearWidth,
    entryMarginMm: spare,
    doorwayMm: reading.clear_width_mm,
    approachBlockedBy: reading.approach.blocked_by?.id ?? null,
    // The grid reports the best entrance to the room. It cannot answer the host's last leg.
    roomBottleneckMm: facts.circulation?.rooms[0]?.bottleneckClearWidthMm ?? null,
  };
  if (doorState === "closed") return { ...blocked("closed entry"), ...evidence };
  if (spare < 0) return { ...blocked("entry too narrow"), ...evidence };
  if (parked?.length !== 1) return { ...unknown("no single measured entry leaf"), ...evidence };
  const crossing = threshold(door, floor, spare, clearWidthMm);
  if (!crossing) return { ...unknown("entry off floor"), ...evidence };
  const obstacles = [...standing.map((p) => p.bounds), ...parked];
  const reached = connected(floor, crossing, zone, obstacles, clearWidthMm);
  return { ...(reached ? clear : blocked("no clear passage")), ...evidence, start: crossing.start, reached };
}

export function checkBedAccess(source, options) {
  const request = validate(options);
  const { level, bed, entry, doorState, heights } = request;
  if (typeof source !== "string" || source.length > 65536) return missing("source budget or missing source");
  const resolved = resolvePlan(source);
  if (!resolved.ir) return missing("unresolved plan");
  if (resolved.levels.length > MAX_ITEMS) return missing("level budget");
  const ir = resolved.levels.length
    ? resolved.levels.find((s) => s.level === level)?.ir
    : level === 1
      ? resolved.ir
      : null;
  if (!ir) return missing("missing level");
  if (ir.elements.length > MAX_ITEMS) return missing("inventory budget");
  const target = ir.elements.find((e) => e.kind === "furniture" && e.id === bed);
  if (!target || !["bed", "double_bed"].includes(target.category)) return missing("missing bed");
  const shell = ir.walls[0];
  if (
    ir.walls.length !== 1 ||
    !shell.closed ||
    shell.arcs ||
    shell.points.length > MAX_ITEMS ||
    ir.elements.some((e) => !validId(e.id) || !["wall", "room", "door", "window", "furniture"].includes(e.kind))
  )
    return missing("unsupported room inventory");
  const summary = describe(source, { facts: ["clearances", "quantities"], netFloorRings: true });
  const facts = summary.levels ? summary.levels.find((s) => s.level === level) : summary;
  if (!summary.ok || !facts || facts.rooms.length !== 1) return missing("need one room");
  const floor = rectangle(facts.quantities?.rooms[0]?.net_floor_rings);
  if (!floor || !contains(floor, footprint(target))) return missing("bed or rectangular net floor unverified");
  const pieces = inventory(ir.elements, heights);
  const standing = pieces.filter((p) => !p.hanging);
  const zone = bedside(target, request);
  const door = ir.elements.find((e) => e.kind === "door" && e.id === entry);
  const host = door?.host;
  const leaves = host && (host.a.x === host.b.x || host.a.y === host.b.y) ? doorLeaves(door) : [];
  const parked = leaves.length ? leaves.map((l) => span(l.hinge, doorState === "open" ? l.leafEnd : l.farJamb)) : null;
  const hit = standing.find((p) => leaves.some((l) => sweeps(l, p.bounds)));
  const overhead = pieces.find((p) => p.hanging && leaves.some((l) => sweeps(l, p.bounds)));
  const swing = parked
    ? {
        ...(hit
          ? blocked("entry sweep", hit.id)
          : overhead
            ? { ...unknown("overhead piece in sweep"), by: overhead.id }
            : clear),
        crossesZone: leaves.some((l) => sweeps(l, zone)),
        leaves: leaves.length,
      }
    : unknown("unmeasured entry sweep");
  return {
    level,
    bed,
    entry,
    doorState,
    side: request.side,
    footprint: footprint(target),
    declaredSides: facts.furniture.find((f) => f.id === bed)?.clear?.sides ?? null,
    static: collisions(pieces),
    swing,
    zone: {
      ...operation(zone, floor, standing, parked),
      widthMm: request.widthMm,
      depthMm: request.depthMm,
      bounds: zone,
    },
    route: arrival(facts, door, request, floor, standing, parked, zone),
    unverified: swing.status === "unverified" ? ["entry sweep", ...unchecked] : [...unchecked],
  };
}

const counter = `furniture counter id=work at (1200,100) size 1600x600
  furniture upper_cabinet id=hung at (1200,100) size 1600x350`;
const trials = {
  clear: "",
  cabinet: "furniture wardrobe id=unit at (3000,1500) size 1000x1200",
  pinch: "furniture wardrobe id=screen at (2000,100) size 600x3200",
  separated: counter,
  unknown: counter,
};

export function main(args, out, err) {
  if (args.length !== 1 || !validId(args[0]) || !Object.hasOwn(trials, args[0])) {
    err("Usage: node --import tsx tools/bed-access/check.mjs clear|cabinet|pinch|separated|unknown");
    return 2;
  }
  const name = args[0];
  const room = readFileSync(new URL("room.arch", import.meta.url), "utf8");
  const report = checkBedAccess(room.replace("# Other furniture", trials[name]), {
    level: 1,
    bed: "cot",
    side: "left",
    widthMm: 1200,
    depthMm: 1000,
    doorState: "open",
    clearWidthMm: 900,
    entry: "entry",
    ...(name === "separated" && { heights: { work: [0, 900], hung: [1400, 2100] } }),
  });
  out(JSON.stringify(report, null, 2));
  return 0;
}

if (isDirectRun(import.meta.url)) process.exitCode = main(process.argv.slice(2), console.log, console.error);
