// Offline, on the same wall-band basis as net floor area. A door does not cut the band.
import { describe, resolvePlan } from "@chanmeng666/archlang";

// Admit only four alternating, nonzero, axis-aligned sides. Then A and C are
// opposite corners, regardless of the starting vertex or traversal direction.
function rectangle(points) {
  if (points.length !== 4) return;
  const [a, b, c, d] = points;
  const across = a.y === b.y && b.x === c.x && c.y === d.y && d.x === a.x;
  const down = a.x === b.x && b.y === c.y && c.x === d.x && d.y === a.y;
  if ((!across && !down) || a.x === c.x || a.y === c.y) return;
  return [Math.min(a.x, c.x), Math.min(a.y, c.y), Math.max(a.x, c.x), Math.max(a.y, c.y)];
}

const area = ([left, top, right, bottom]) => (right - left) * (bottom - top);
const m2 = (mm2) => mm2 / 1e6;
const missing = (reason) => ({ unknown: [reason], rowSumM2: null, coveredM2: null });

// Sum in mm², including overlaps in the row sum only. Read the directed
// boundaries, never the printed areas or the storey's fallback row total.
export function netCoverage(source) {
  const plan = describe(source, { facts: ["quantities"], netFloorRings: true });
  if (!plan.ok) return missing("invalid plan");
  const storeys = plan.levels ?? [plan];
  if (storeys.length > 2) return missing("expected at most two storeys");
  const levels = [];
  let sum = 0;
  let covered = 0;
  for (const storey of storeys) {
    const rows = storey.quantities?.rooms;
    if (!rows?.length || rows.length > 2) return missing("expected one or two rooms per storey");
    const rooms = [];
    let subtotal = 0;
    for (const row of rows) {
      if (row.id.length > 128) return missing("room id exceeds 128 characters");
      if (row.net_floor_rings_omitted) return missing(`net floor omitted: ${row.net_floor_rings_omitted}`);
      const rings = row.net_floor_rings;
      const ring = rings?.length === 1 ? rings[0] : undefined;
      if (ring?.length !== 4 || !ring.every((e) => e.t === "line")) return missing("expected one rectangular floor");
      const rectMm = rectangle(ring.map((e) => e.a));
      if (!rectMm) return missing("expected axis-aligned floor edges");
      const mm2 = area(rectMm);
      subtotal += mm2;
      rooms.push({ id: row.id, rectMm, netM2: m2(mm2) });
    }
    let overlap = 0;
    if (rooms.length === 2) {
      const [a, b] = rooms.map((r) => r.rectMm);
      const width = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
      const height = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
      if (width > 0 && height > 0) overlap = width * height;
    }
    sum += subtotal;
    covered += subtotal - overlap;
    levels.push({ level: storey.level ?? null, rooms, rowSumM2: m2(subtotal), coveredM2: m2(subtotal - overlap) });
  }
  return { levels, rowSumM2: m2(sum), coveredM2: m2(covered), unknown: [] };
}

// Check both drafts separately. A conserved total alone cannot prove that
// the rooms meet, that the partition follows them or that either id is stable.
function pair(source) {
  const net = netCoverage(source);
  if (net.unknown.length) return net.unknown[0];
  if (net.levels.length !== 1) return "expected a single storey";
  const [{ level, rooms }] = net.levels;
  if (rooms.length !== 2) return "expected two rooms";
  const { ir } = resolvePlan(source);
  if (!ir || ir.walls.length !== 2) return "expected a shell and one partition in a small plan";
  if (ir.elements.length > 16) return "expected at most 16 resolved elements";
  const shell = ir.walls.find((w) => w.closed);
  const wall = ir.walls.find((w) => !w.closed);
  const outer = shell && !shell.arcs && rectangle(shell.points);
  if (!outer || !wall || wall.arcs || wall.points.length !== 2)
    return "expected a closed rectangle and a straight wall";
  const [a, b] = wall.points;
  // Coordinate order is [left, top, right, bottom]. The moving coordinate
  // is x (index 0) for a vertical wall and y (index 1) for a horizontal one.
  const vertical = a.x === b.x;
  const axis = vertical ? 0 : 1;
  const split = vertical ? a.x : a.y;
  const start = vertical ? a.y : a.x;
  const end = vertical ? b.y : b.x;
  if (
    (!vertical && a.y !== b.y) ||
    Math.min(start, end) !== outer[1 - axis] ||
    Math.max(start, end) !== outer[3 - axis]
  )
    return "partition must span the shell";

  const sides = [];
  for (const floor of rooms) {
    const room = ir.elements.find((e) => e.kind === "room" && e.id === floor.id);
    if (!room?._idAuthored || room.poly) return "expected an explicit id and a rectangular room";
    const { x, y } = room.at;
    const outline = [x, y, x + room.size.w, y + room.size.h];
    const edge = outline[axis] === split ? axis : axis + 2;
    if (outline.some((v, i) => v !== (i === edge ? split : outer[i]))) return "room edges must follow the walls";
    sides.push({
      id: floor.id,
      edge,
      source: { span: room.span, rectMm: floor.rectMm, netM2: floor.netM2, centrelineM2: m2(area(outline)) },
    });
  }
  if (sides[0].edge === sides[1].edge) return "rooms must occupy opposite sides of the partition";
  const clearSpanMm = Math.abs(end - start) - shell.thickness;
  return { level, outer, sides, shell: shell.thickness, wall: wall.thickness, net, axis, split, clearSpanMm };
}

export function compareAreas(before, after) {
  const gap = (reason) => ({ rows: [], unknown: [reason] });
  const a = pair(before);
  if (typeof a === "string") return gap(`before: ${a}`);
  const b = pair(after);
  if (typeof b === "string") return gap(`after: ${b}`);
  if (a.level !== b.level) return gap("different storeys");
  if (a.shell !== b.shell || a.wall !== b.wall) return gap("wall thickness changed");
  if (a.outer.some((v, i) => v !== b.outer[i])) return gap("outer contour changed");

  if (a.axis !== b.axis) return gap("partition orientation changed");
  const shiftMm = b.split - a.split;
  const check = { shiftMm, axis: a.axis === 0 ? "x" : "y", clearSpanMm: a.clearSpanMm };
  const noise = 8 * Number.EPSILON * Math.max(...a.outer.map(Math.abs));
  const rows = [];
  let delta = 0;
  for (const old of a.sides) {
    const next = b.sides.find((r) => r.id === old.id);
    const { edge, id } = old;
    if (!next || next.edge !== edge) return gap("missing or changed room mapping");
    const from = old.source.rectMm;
    const to = next.source.rectMm;
    if (from.some((v, i) => i !== edge && v !== to[i])) return gap("another floor edge moved");
    if (from[edge] === to[edge]) {
      if (shiftMm !== 0) return gap("wall moved without a face");
      continue;
    }
    // Each side contributes its own strip. The opposite wall face has
    // different endpoints even when the two signed areas cancel exactly.
    const axis = edge % 2;
    const rectMm = from.slice();
    rectMm[axis] = Math.min(from[edge], to[edge]);
    rectMm[axis + 2] = Math.max(from[edge], to[edge]);
    // Independently verify both strip dimensions against the wall axes.
    // Allow only floating-point noise in the coordinate subtractions. Use
    // the common axis displacement to avoid two different round-off errors.
    const travel = to[edge] - from[edge];
    const length = rectMm[3 - axis] - rectMm[1 - axis];
    if (
      Math.sign(travel) !== Math.sign(shiftMm) ||
      Math.abs(travel - shiftMm) > noise ||
      Math.abs(length - a.clearSpanMm) > noise
    )
      return gap("floor strip disagrees with wall dimensions");
    const gain = edge < 2 ? travel < 0 : travel > 0;
    const change = Math.abs(shiftMm) * a.clearSpanMm * (gain ? 1 : -1);
    const strip = { rectMm, areaM2: m2(Math.abs(change)) };
    delta += change;
    rows.push({
      id,
      level: a.level,
      unit: "m²",
      before: old.source,
      after: next.source,
      added: gain ? [strip] : [],
      removed: gain ? [] : [strip],
      deltaM2: m2(change),
    });
  }
  const totals = ({ rowSumM2, coveredM2 }) => ({ rowSumM2, coveredM2 });
  return { before: totals(a.net), after: totals(b.net), check, rows, deltaM2: m2(delta), unknown: [] };
}
