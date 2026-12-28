// Offline replay for partition.arch. No source edits are written back.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, impact, resolvePlan } from "@chanmeng666/archlang";

export const original = readFileSync(new URL("partition.arch", import.meta.url), "utf8");
const unknown = (reason) => ({ status: "unknown", reason });
const confirm = (reason) => ({ status: "confirm", reason });
const bounded = (items, max) => Array.isArray(items) && items.length <= max;
const named = (id) => typeof id === "string" && id.length > 0 && id.length <= 64;
const point = (p) => Number.isFinite(p?.x) && Number.isFinite(p?.y);

// In plan coordinates +y points down. For the one-leaf barn door, swing in puts
// the panel to the right of the directed segment. The cut has its own centre.
function measure(door, wall) {
  const { at, width, swing, slide, open, host } = door;
  const { a, b, thickness, index } = host;
  if (
    !point(a) ||
    !point(b) ||
    !point(at) ||
    !Number.isFinite(width) ||
    width <= 0 ||
    !Number.isFinite(thickness) ||
    thickness <= 0 ||
    !Number.isInteger(index) ||
    !Array.isArray(wall.points) ||
    wall.points.length < 2 ||
    wall.closed !== false ||
    wall.arcs ||
    host.arc ||
    door.doorKind !== "barn" ||
    !["left", "right"].includes(slide) ||
    !["in", "out"].includes(swing) ||
    !Number.isFinite(open) ||
    open < 0 ||
    open > 1
  )
    return;
  const length = Math.abs(b.x - a.x) + Math.abs(b.y - a.y);
  if (!length || (a.x !== b.x && a.y !== b.y)) return;
  const dx = Math.sign(b.x - a.x);
  const dy = Math.sign(b.y - a.y);
  const along = (at.x - a.x) * dx + (at.y - a.y) * dy;
  const side = swing === "in" ? 1 : -1;
  const normal = [-dy * side || 0, dx * side || 0];
  const face = (sign) => [at.x + (sign * normal[0] * thickness) / 2, at.y + (sign * normal[1] * thickness) / 2];
  const project = (mm) => [at.x + dx * mm, at.y + dy * mm];
  const travel = (slide === "right" ? 1 : -1) * width * open;
  return {
    segment: index,
    segments: wall.points.length - 1,
    ...(wall.points.length === 3 && { candidates: [wall.points.slice(0, 2), wall.points.slice(1)] }),
    start: [a.x, a.y],
    direction: [dx, dy],
    length,
    thickness,
    side: side === 1 ? "right" : "left",
    normal,
    face: face(1),
    oppositeFace: face(-1),
    along,
    width,
    centre: [at.x, at.y],
    jambs: [project(-width / 2), project(width / 2)],
    leaf: { slide, open, travel, projectedCentre: project(travel) },
  };
}

// Reserve complete inventories before searching them. A truncated inventory
// cannot prove that a key is unique or that a neighbour has not been substituted.
function read(source) {
  const plan = resolvePlan(source);
  if (!bounded(plan.levels, 2) || !plan.levels.length) return unknown("expected one or two numbered storeys");
  if (plan.levels.some(({ ir }) => !bounded(ir?.elements, 16))) return unknown("missing or oversized inventory");
  const doors = new Map();
  const walls = new Map();
  const facts = describe(source, { facts: ["provenance"] });
  if (!facts.ok || facts.levels?.length !== plan.levels.length) return unknown("incomplete plan");
  for (const { level, ir } of plan.levels) {
    const floor = facts.levels.find((f) => f.level === level);
    const origins = floor?.provenance?.elements;
    if (!Number.isInteger(level) || floor?.provenance?.omitted || !bounded(origins, 16) || !bounded(floor.doors, 2))
      return unknown("missing or oversized inventory");
    const elements = new Map(ir.elements.map((e) => [e.id, e]));
    const provenance = new Map(origins.map((o) => [o.id, o]));
    if (elements.size !== ir.elements.length || provenance.size !== origins.length)
      return confirm("ambiguous inventory");
    // A run without an opening can still trade identities with the host.
    const runs = new Map();
    for (const wall of ir.elements) {
      if (wall.kind !== "wall" || wall.closed || wall.arcs || wall.points?.length !== 2) continue;
      const origin = provenance.get(wall.id);
      if (!named(wall.id) || origin?.kind !== "wall" || origin.omitted) return unknown("missing wall evidence");
      runs.set(wall.id, { instance: origin.instance ?? null, points: wall.points });
    }
    walls.set(level, runs);
    for (const { id, instance } of floor.doors) {
      const door = elements.get(id);
      const origin = provenance.get(id);
      const host = door?.host?.wallId;
      const wall = elements.get(host);
      const wallOrigin = provenance.get(host);
      if (
        !named(id) ||
        !named(host) ||
        door?.kind !== "door" ||
        wall?.kind !== "wall" ||
        origin?.how !== "relative" ||
        origin.relation !== "on" ||
        origin.hostWallId !== host ||
        origin.to?.length !== 1 ||
        origin.to[0] !== host ||
        origin.instance !== instance ||
        wallOrigin?.kind !== "wall" ||
        !["literal", "computed"].includes(wallOrigin.how) ||
        origin.omitted ||
        wallOrigin.omitted
      )
        return unknown("missing door or host evidence");
      const record = { level, instance: instance ?? null, id, host, hostInstance: wallOrigin.instance ?? null };
      const geometry = measure(door, wall);
      if (!geometry) return unknown("expected a single barn panel on a straight axis-aligned run");
      const key = JSON.stringify([level, record.instance, id]);
      if (doors.has(key)) return confirm("duplicate door key");
      doors.set(key, { ...record, ...geometry });
    }
  }
  return { doors, walls };
}

const equal = ([x, y], [u, v]) => x === u && y === v;
const sameHost = (a, b) => a.level === b.level && a.hostInstance === b.hostInstance && a.host === b.host;
// A generated position in a loop is not a stable identity. Decline even an
// authored id if its spelling could be the compiler's positional name.
const positional = (d) => /(?:^|\.)door_\d+_*$/.test(d.id) || /_\d+_*$/.test(d.host);

const samePoint = (p, q) => p.x === q.x && p.y === q.y;
function sameRun(a, b) {
  if (!a || !b || a.instance !== b.instance) return false;
  const [p, q] = a.points;
  const [r, s] = b.points;
  return (samePoint(p, r) && samePoint(q, s)) || (samePoint(p, s) && samePoint(q, r));
}

// Both ids must exchange endpoint pairs. A translated partition may legitimately
// arrive where another wall used to stand. Neither run is selected by distance.
function exchangedWall(host, before, after) {
  const from = before.get(host);
  const to = after.get(host);
  if (sameRun(from, to)) return;
  for (const [id, run] of before) {
    if (id !== host && sameRun(run, to) && sameRun(after.get(id), from)) return id;
  }
}

// Subtracting coordinates, reflecting a station and taking the difference
// can accumulate a few ULPs even at zero caller tolerance.
function roundoff(d) {
  const axis = d.direction[0] === 0 ? 1 : 0;
  return 4 * Number.EPSILON * Math.max(d.length, Math.abs(d.start[axis]), Math.abs(d.centre[axis]));
}
const fits = (d, slack) => d.along + slack >= d.width / 2 && d.along + d.width / 2 <= d.length + slack;

// A competing cut at the same station in either inventory always needs review.
// A wide tolerance alone cannot turn a door nearer its own station into a swap.
function conflict(doors, here, there, reversed, toleranceMm, slack) {
  const station = reversed ? there.length - there.along : there.along;
  const ownDistance = Math.abs(station - here.along);
  for (const other of doors.values()) {
    if (other.id === here.id || !sameHost(here, other)) continue;
    if (Math.abs(other.along - here.along) <= slack) return other.id;
    const distance = Math.abs(other.along - station);
    if (other.width === there.width && distance <= toleranceMm + slack && distance + slack < ownDistance)
      return other.id;
  }
}

function match(a, b, old, next, coverage, toleranceMm) {
  if ((a && positional(a)) || (b && positional(b))) return unknown("possible positional id");
  if (!a || !b) return confirm("no counterpart on this storey and instance path");
  if (!sameHost(a, b)) return confirm("different host");
  if (a.segments !== 1 || b.segments !== 1) return confirm("multiple host segments");
  const slack = Math.max(roundoff(a), roundoff(b));
  if (!fits(a, slack) || !fits(b, slack)) return confirm("jamb beyond host");
  const otherWall = exchangedWall(a.host, old.walls.get(a.level), next.walls.get(b.level));
  if (otherWall) return { ...confirm("wall ids exchanged"), otherWall };
  if (Math.abs(a.length - b.length) > slack || Math.abs(a.direction[0]) !== Math.abs(b.direction[0])) {
    return confirm("different host extent or axis");
  }
  const covered = [coverage?.elements, coverage?.other_storeys].some(
    (part) => part?.status === "compared" && part.before?.includes(a.level) && part.after?.includes(a.level),
  );
  if (!covered) return unknown("storey comparison unavailable");

  // Express the new reading in the old direction before subtracting. Compare
  // the two jambs in that frame as well, even when the centre hasn't moved.
  const reversed = !equal(a.direction, b.direction);
  const station = reversed ? b.length - b.along : b.along;
  const along = station - a.along;
  const width = b.width - a.width;
  const delta = {
    reversed,
    along,
    width,
    jambs: [along - width / 2, along + width / 2],
    centre: [b.centre[0] - a.centre[0], b.centre[1] - a.centre[1]],
    sideChanged: !equal(a.normal, b.normal),
    openChanged: a.leaf.open !== b.leaf.open,
    slideChanged: a.leaf.slide !== b.leaf.slide,
    withinTolerance: Math.abs(along) <= toleranceMm + slack,
  };
  // Compare new stations to old ones with the caller's tolerance. In the
  // reverse direction retain the exact check for a newly occupied old cut.
  const neighbour =
    conflict(old.doors, a, b, reversed, toleranceMm, slack) ?? conflict(next.doors, b, a, reversed, 0, slack);
  if (neighbour) return { ...confirm("another door at this station"), neighbour, delta };
  const changed = delta.sideChanged || !delta.withinTolerance || width !== 0 || a.thickness !== b.thickness;
  return { status: changed ? "changed" : "tracked", reason: "same storey, instance, door and single wall run", delta };
}

export function compare(before, after, toleranceMm) {
  if (!Number.isFinite(toleranceMm) || toleranceMm < 0) return unknown("supply a nonnegative tolerance in mm");
  if (typeof before !== "string" || typeof after !== "string" || before.length > 8192 || after.length > 8192) {
    return unknown("missing or oversized source");
  }
  const old = read(before);
  if (!old.doors) return old;
  const next = read(after);
  if (!next.doors) return next;
  const change = impact(before, after);
  if (!change.ok) return unknown("impact unavailable");
  const rows = [];
  for (const id of new Set([...old.doors.keys(), ...next.doors.keys()])) {
    const a = old.doors.get(id) ?? null;
    const b = next.doors.get(id) ?? null;
    rows.push({ before: a, after: b, ...match(a, b, old, next, change.coverage, toleranceMm) });
  }
  return rows.length ? { toleranceMm, rows } : unknown("no doors");
}

export function replay(toleranceMm) {
  const line = "(split,0) (split,8000)";
  const reverse = original.replace(line, "(split,8000) (split,0)");
  const both =
    original.slice(0, original.lastIndexOf("}")) +
    original.slice(original.indexOf("  level 1")).replace('1 "Ground"', '2 "Upper"');
  const neighbour = "door id=next barn on mid at 6000 width 900 swing in slide right open 0";
  const pair = original.replace("    window", "    " + neighbour + "\n    window");
  const swapped = pair
    .replace("link barn on mid at 4000", "link barn on mid at 6000")
    .replace("next barn on mid at 6000", "next barn on mid at 4000");
  return {
    translated: compare(original, original.replace("4500", "5000"), toleranceMm),
    reversed: compare(original, reverse, toleranceMm),
    sameFace: compare(original, reverse.replace("swing in slide right", "swing out slide left"), toleranceMm),
    split: compare(original, original.replace(line, "(split,0) (split,6000) (split,8000)"), toleranceMm),
    storeys: compare(both, both.replace("at 4000", "at 4016"), toleranceMm),
    lost: compare(both, both.replace("id=link", "id=other"), toleranceMm),
    replaced: compare(original, original.replaceAll("mid", "newWall"), toleranceMm),
    offset: compare(original, original.replace("at 4000", "at 4016"), toleranceMm),
    leaf: compare(original, original.replace("open 0", "open 1"), toleranceMm),
    swapped: compare(pair, swapped, toleranceMm),
  };
}

export function main(args, out, err) {
  if (args.length !== 1 || args[0].length > 32 || !/^\d+(\.\d+)?$/.test(args[0])) {
    err("Usage: node tools/host-side/replay.mjs <tolerance-mm>");
    return 2;
  }
  const report = replay(Number(args[0]));
  out(JSON.stringify(report));
  return Object.values(report).some((r) => !r.rows || r.rows.some((row) => row.status === "unknown")) ? 1 : 0;
}

if (
  process.argv[1] &&
  existsSync(process.argv[1]) &&
  realpathSync.native(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  process.exitCode = main(process.argv.slice(2), console.log, console.error);
}
