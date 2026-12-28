// One selected bed, one exterior door, one rectangular room on the selected level.
import { readFileSync } from "node:fs";
import { describe, doorLeaves, resolvePlan } from "@chanmeng666/archlang";
import { isDirectRun } from "../../scripts/direct-run.ts";
import { ABOVE_FLOOR, NOT_IN_THE_WAY } from "../turning-space/turning_space.mjs";
import { MAX_ITEMS, bedside, box, connected, contains, mm, overlaps, threshold } from "./passage.mjs";

// The public package does not export the catalogue layer flags. The test checks
// this list against every overhead and clear-of-floor category, including TVs.
export const HANGING = Object.freeze([...ABOVE_FLOOR, "tv"]);
const validId = (s) => typeof s === "string" && s.length > 0 && s.length <= 96;
const length = (n) => Number.isFinite(n) && n > 0 && n <= 2 ** 25;
const clear = Object.freeze({ status: "clear" });
const blocked = (reason, by) => ({ status: "blocked", reason, ...(by && { by }) });
const unknown = (reason, by) => ({ status: "unverified", reason, ...(by && { by }) });
const unchecked = ["equipment sweeps", "maintenance space", "headroom", "door hardware"];

function missing(reason, by) {
  const row = unknown(reason, by);
  return { static: row, swing: row, zone: row, route: row, unverified: ["entry sweep", ...unchecked] };
}

const record = (o) =>
  o !== null && typeof o === "object" && [Object.prototype, null].includes(Object.getPrototypeOf(o));

function validate(request) {
  const fields = [
    "level",
    "bed",
    "side",
    "widthMm",
    "depthMm",
    "doorState",
    "clearWidthMm",
    "entry",
    "bodyHeightMm",
    "heights",
  ];
  if (!record(request)) throw new TypeError("Expected a request");
  for (const key in request)
    if (!Object.hasOwn(request, key) || !fields.includes(key)) throw new RangeError("Unknown request field");
  const { level, bed, side, widthMm, depthMm, doorState, clearWidthMm, entry, bodyHeightMm, heights = {} } = request;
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
  if (bodyHeightMm !== undefined && !length(bodyHeightMm)) throw new RangeError("Supply a positive body height in mm");
  if (!record(heights)) throw new TypeError("Expected height ranges");
  return { level, bed, side, widthMm, depthMm, doorState, clearWidthMm, entry, bodyHeightMm, heights };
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
    if (a.x === b.x && (mm(a.x) === floor.left || mm(a.x) === floor.right)) continue;
    if (a.y === b.y && (mm(a.y) === floor.top || mm(a.y) === floor.bottom)) continue;
    return null;
  }
  return floor;
}

// Left and right are local to the upright bed, before reflection and rotation.
// The resolved footprint already has its final plan dimensions.
function bedEdge(bed, side) {
  const left = (side === "left") !== !!bed._mirror;
  return ["left", "top", "right", "bottom"][((bed.rotate ?? 0) / 90 + (left ? 0 : 2)) % 4];
}

// Host measurements are keyed by resolved id on this floor. No catalogue height is assumed.
function inventory(elements, heights) {
  const pieces = new Map();
  for (const e of elements) {
    if (e.kind !== "furniture") continue;
    const hanging = HANGING.includes(e.category);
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
function collisions(pieces, floor) {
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
  const outside = pieces.find((p) => !contains(floor, p.bounds));
  return outside ? unknown("outside net floor", outside.id) : finding;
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

// Without a requested height, the width can rule out a low underside.
// Only a supplied height can establish clearance under a hanging piece.
function obstacles(pieces, { bodyHeightMm, clearWidthMm }) {
  const standing = [];
  const low = [];
  const uncertain = [];
  for (const p of pieces) {
    if (!p.hanging) standing.push(p);
    else if (!p.z) uncertain.push(p);
    else if (p.z[0] < (bodyHeightMm ?? clearWidthMm)) low.push(p);
    else if (bodyHeightMm === undefined) uncertain.push(p);
  }
  return { standing, low, uncertain };
}

function missingClearance(piece) {
  return unknown(piece.z ? "missing body height" : "missing height", piece.id);
}

function operation(zone, floor, { standing, low, uncertain }, parked) {
  if (!contains(floor, zone)) return blocked("outside net floor");
  const covers = (p) => overlaps(zone, p.bounds);
  const hit = standing.find(covers) ?? low.find(covers);
  if (hit) return blocked("occupied", hit.id);
  if (parked?.some((b) => overlaps(zone, b))) return blocked("parked leaf");
  const hanging = uncertain.find(covers);
  if (hanging) return missingClearance(hanging);
  return parked ? clear : unknown("unmeasured leaf");
}

// First try avoiding every hanging footprint. If that fails, adding low pieces
// before unknown ones makes the first lost connection diagnostic: a measured
// obstruction is decisive even when a different piece has no height.
function passage(floor, crossing, destination, { standing, low, uncertain }, parked, width) {
  const base = [...standing.map((p) => p.bounds), ...parked];
  const hanging = [...low, ...uncertain];
  const bounds = [...base, ...hanging.map((p) => p.bounds)];
  const walk = (n) => connected(floor, crossing, destination, bounds.slice(0, base.length + n), width);
  const reached = walk(hanging.length);
  if (reached) return { ...clear, reached };
  if (!hanging.length || !walk(0)) return { ...blocked("no clear passage"), reached: null };
  // Connectivity is monotone in the prefix length. At most five more
  // searches for a 32-item inventory. Report one witness in source order.
  let lo = 0;
  let hi = hanging.length;
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (walk(mid)) lo = mid;
    else hi = mid;
  }
  const piece = hanging[lo];
  return { ...(lo < low.length ? blocked("no clear passage", piece.id) : missingClearance(piece)), reached: null };
}

function arrival(facts, door, request, floor, furniture, parked, destination) {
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
  const spare = mm(edge.estimatedClearWidth - clearWidthMm);
  const evidence = {
    entry,
    clearWidthMm,
    estimatedMm: mm(edge.estimatedClearWidth),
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
  return {
    ...passage(floor, crossing, destination, furniture, parked, clearWidthMm),
    ...evidence,
    start: crossing.start,
  };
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
  if (!target) return missing("missing bed");
  if (!["bed", "double_bed"].includes(target.category)) return missing("unsupported bed category", bed);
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
  if (!floor) return missing("rectangular net floor unverified");
  const bedBox = footprint(target);
  if (!contains(floor, bedBox)) return missing("outside net floor", bed);
  const pieces = inventory(ir.elements, heights);
  const furniture = obstacles(pieces, request);
  const { zone, destination } = bedside(bedBox, bedEdge(target, request.side), request);
  const unverifiedDoors = ir.elements.filter((e) => e.kind === "door" && e.id !== entry).map((e) => e.id);
  const door = ir.elements.find((e) => e.kind === "door" && e.id === entry);
  const host = door?.host;
  const leaves = host && (host.a.x === host.b.x || host.a.y === host.b.y) ? doorLeaves(door) : [];
  const parked = leaves.length ? leaves.map((l) => span(l.hinge, doorState === "open" ? l.leafEnd : l.farJamb)) : null;
  const hit = furniture.standing.find((p) => leaves.some((l) => sweeps(l, p.bounds)));
  const overhead = pieces.find((p) => p.hanging && leaves.some((l) => sweeps(l, p.bounds)));
  const swing = parked
    ? {
        ...(hit ? blocked("entry sweep", hit.id) : overhead ? unknown("overhead piece in sweep", overhead.id) : clear),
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
    bodyHeightMm: request.bodyHeightMm ?? null,
    footprint: bedBox,
    declaredSides: facts.furniture.find((f) => f.id === bed)?.clear?.sides ?? null,
    static: collisions(pieces, floor),
    swing,
    zone: {
      ...operation(zone, floor, furniture, parked),
      widthMm: request.widthMm,
      depthMm: request.depthMm,
      bounds: zone,
    },
    route: arrival(facts, door, request, floor, furniture, parked, destination),
    unverifiedDoors,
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
