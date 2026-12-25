// Compare each placed part with the room it stands in: node check.mjs [--same-wet-wall a,b] plan.arch
// `archlang validate` judges the drawing. It cannot know the size a part was given, so a part made for a
// smaller room passes there while it stands off its walls. This reads plan text only and runs no code from it.
import { readFileSync, realpathSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeVirtualWorld, resolvePlan } from "@chanmeng666/archlang";

const HERE = dirname(fileURLToPath(import.meta.url));
export const PARTS = JSON.parse(readFileSync(join(HERE, "parts.json"), "utf8"));

/** The matrix of a `place`: reflect in the part's own axes, turn clockwise, then move to `at`. */
function toPlan({ at, rotate = 0, mirror }) {
  return ({ x, y }) => {
    let [u, v] = [mirror === "x" ? -x : x, mirror === "y" ? -y : y];
    for (let turn = 0; turn < rotate; turn += 90) [u, v] = [-v, u];
    return { x: at.x + u, y: at.y + v };
  };
}

const box = (a, b) => ({
  left: Math.min(a.x, b.x),
  right: Math.max(a.x, b.x),
  top: Math.min(a.y, b.y),
  bottom: Math.max(a.y, b.y),
});
const rect = ({ at, size }) => box(at, { x: at.x + size.w, y: at.y + size.h });
const near = (a, b) => Math.abs(a - b) < 0.5;
const SIDES = ["left", "right", "top", "bottom"];
const sameBox = (a, b) => SIDES.every((side) => near(a[side], b[side]));
const inside = (b, { x, y }) => x > b.left && x < b.right && y > b.top && y < b.bottom;
const mid = (b) => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });

/** Every straight run of a wall. A curved run is left out, so a side it stands on counts as open. */
const runs = (walls) =>
  walls.flatMap(({ points, closed, thickness, arcs }) =>
    points.flatMap((a, i) => {
      const b = points[i + 1] ?? (closed ? points[0] : undefined);
      return b && !arcs?.[i] ? [{ a, b, thickness }] : [];
    }),
  );

/** The room between its wall faces, or the first side that walls do not cover from end to end. */
function clearOf(room, walls) {
  const outer = rect(room);
  const clear = { ...outer };
  for (const side of SIDES) {
    const [along, across] = side === "left" || side === "right" ? ["y", "x"] : ["x", "y"];
    const [from, to] = along === "y" ? [outer.top, outer.bottom] : [outer.left, outer.right];
    const on = walls
      .filter(({ a, b }) => near(a[across], outer[side]) && near(b[across], outer[side]))
      .map(({ a, b, thickness }) => ({ s: Math.min(a[along], b[along]), e: Math.max(a[along], b[along]), thickness }))
      .filter(({ s, e }) => e > from + 0.5 && s < to - 0.5)
      .sort((p, q) => p.s - q.s);
    let reached = from;
    for (const { s, e } of on) if (s <= reached + 0.5) reached = Math.max(reached, e);
    if (reached < to - 0.5) return { open: side };
    // Where a side has walls of two thicknesses, the thicker one sets the clear size.
    const half = Math.max(...on.map((w) => w.thickness)) / 2;
    clear[side] += side === "left" || side === "top" ? half : -half;
  }
  return { clear };
}

/** Which side of the plan a side of the part lands on, read from where the part's own corners go. */
function sideOf(map, a, b, clear) {
  const m = mid(box(map(a), map(b)));
  return SIDES.find((s) => near(s === "left" || s === "right" ? m.x : m.y, clear[s]));
}

/**
 * What is wrong with the parts of one plan. `files` maps each path to its text and `entry` names the plan.
 * `sameWetWall` lists pairs of placed names meant to share one wet wall.
 * Each finding has a `code` and a `text`. An empty list means that every placed part was compared.
 */
export function checkParts(files, entry, { sameWetWall = [], parts = PARTS } = {}) {
  const { ir, levels, diagnostics } = resolvePlan(files[entry], { world: makeVirtualWorld(files) });
  if (!ir || diagnostics.some((d) => d.severity === "error"))
    return [{ code: "cannot-resolve", text: "The plan has errors. Run archlang validate first." }];
  const findings = [];
  const storeys = [];
  let compared = 0;
  for (const storey of levels.length ? levels.map((l) => l.ir) : [ir]) {
    const wet = new Map();
    storeys.push(wet);
    const walls = runs(storey.walls);
    const rooms = storey.elements.filter((e) => e.kind === "room");
    for (const placed of storey.instances ?? []) {
      if (!Object.hasOwn(parts, placed.component)) continue;
      compared++;
      const part = parts[placed.component];
      const say = (code, text) => findings.push({ code, part: placed.name, text: `${placed.name}: ${text}` });
      const pieces = new Map(
        storey.elements
          .filter((e) => e.kind === "furniture" && e.id.startsWith(`${placed.name}.`))
          .map((e) => [e.id.slice(placed.name.length + 1), rect(e)]),
      );
      const missing = part.ids.filter((id) => !pieces.has(id));
      if (missing.length) {
        say("missing-id", `no piece with the id ${missing.join(", ")}`);
        continue;
      }
      const room = rooms.find((r) => part.ids.every((id) => inside(rect(r), mid(pieces.get(id)))));
      if (!room) {
        say("no-room", "its pieces do not stand in one room");
        continue;
      }
      const square = !room.poly;
      const { clear, open } = square ? clearOf(room, walls) : {};
      if (!clear) {
        const why = open ? `its ${open} side has no wall all the way` : "it is not a plain rectangle";
        say("not-measured", `the clear size of ${room.id} is unknown: ${why}`);
        continue;
      }
      const wide = clear.right - clear.left;
      const deep = clear.bottom - clear.top;
      const [w, d] = (placed.rotate ?? 0) % 180 ? [deep, wide] : [wide, deep];
      const range = part.clear;
      if (w < range.w[0] || w > range.w[1] || d < range.d[0] || d > range.d[1])
        say(
          "out-of-range",
          `${room.id} is ${w} x ${d} clear; the part is for ${range.w.join("-")} x ${range.d.join("-")}`,
        );
      const map = toPlan(placed);
      const [tl, tr, bl, br] = [
        { x: 0, y: 0 },
        { x: w, y: 0 },
        { x: 0, y: d },
        { x: w, y: d },
      ];
      if (!sameBox(box(map(tl), map(br)), clear)) {
        say("origin", `placed at ${placed.at.x}, ${placed.at.y}, it does not cover the floor of ${room.id}`);
        continue;
      }
      // The corner piece touches both far walls, so it shows the size the part was given.
      const corner = pieces.get(part.corner);
      const far = map(br);
      const gap = {
        x: Math.min(Math.abs(corner.left - far.x), Math.abs(corner.right - far.x)),
        y: Math.min(Math.abs(corner.top - far.y), Math.abs(corner.bottom - far.y)),
      };
      if (gap.x >= 0.5 || gap.y >= 0.5)
        say(
          "size",
          `${part.corner} is ${gap.x} mm off its corner in x and ${gap.y} mm in y; ${room.id} is ${w} x ${d} clear`,
        );
      const entry = sideOf(map, tl, tr, clear);
      const edge = rect(room);
      const entered = storey.elements.some(
        (e) =>
          (e.kind === "door" || e.kind === "opening") &&
          near(entry === "left" || entry === "right" ? e.at.x : e.at.y, edge[entry]) &&
          (entry === "left" || entry === "right"
            ? e.at.y > edge.top && e.at.y < edge.bottom
            : e.at.x > edge.left && e.at.x < edge.right),
      );
      if (!entered) say("entry", `${room.id} has no door in its ${entry} wall, the side the part is entered from`);
      if (part.wetWall) {
        const side = sideOf(map, bl, br, clear);
        const upright = side === "left" || side === "right";
        wet.set(placed.name, {
          upright,
          line: edge[side],
          from: upright ? edge.top : edge.left,
          to: upright ? edge.bottom : edge.right,
        });
      }
    }
  }
  for (const [one, two] of sameWetWall) {
    const both = storeys.filter((wet) => wet.has(one) && wet.has(two)).map((wet) => [wet.get(one), wet.get(two)]);
    const shared = ([a, b]) => a.upright === b.upright && near(a.line, b.line) && a.from < b.to && b.from < a.to;
    if (!both.length || !both.every(shared))
      findings.push({ code: "wet-wall", text: `${one} and ${two} do not stand on one wet wall` });
  }
  if (!compared) findings.push({ code: "no-parts", text: "The plan places none of these parts." });
  return findings;
}

/** The plan and the parts beside it, as text. Only the files named in parts.json are read. */
export function readFiles(dir, entry) {
  const files = {};
  for (const path of [entry, ...Object.values(PARTS).map((p) => p.file)])
    files[path] = readFileSync(join(dir, path), "utf8");
  return files;
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const sameWetWall = [];
  const plans = [];
  while (args.length) {
    const arg = args.shift();
    if (arg === "--same-wet-wall") sameWetWall.push((args.shift() ?? "").split(","));
    else plans.push(arg);
  }
  if (plans.length !== 1 || sameWetWall.some((pair) => pair.length !== 2)) {
    console.error("usage: node check.mjs [--same-wet-wall name,name] plan.arch");
    process.exitCode = 3;
  } else {
    const dir = dirname(plans[0]);
    const entry = basename(plans[0]);
    const findings = checkParts(readFiles(dir, entry), entry, { sameWetWall });
    for (const { code, text } of findings) console.log(`${code}  ${text}`);
    if (!findings.length) console.log("Every placed part fits its room.");
    process.exitCode = findings.length ? 2 : 0;
  }
}
