// Compare each placed part with the room it stands in: node check.mjs [--same-wet-wall a,b] plan.arch
// `archlang validate` judges the drawing. It cannot know the size a part was given, so a part made for a
// smaller room passes there while it stands off its walls. This reads plan text only and runs no code from it.
import { readFileSync, realpathSync, statSync } from "node:fs";
import { basename, dirname, join, relative, sep, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { makeVirtualWorld, parse, resolvePlan } from "@chanmeng666/archlang";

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
const mid = (b) => ({ x: (b.left + b.right) / 2, y: (b.top + b.bottom) / 2 });

/** The corners of a room, in order. A round room comes as many short sides. */
function outline(room) {
  const b = rect(room);
  return (
    room.poly ?? [
      { x: b.left, y: b.top },
      { x: b.right, y: b.top },
      { x: b.right, y: b.bottom },
      { x: b.left, y: b.bottom },
    ]
  );
}

const sides = (points) => points.map((a, i) => [a, points[(i + 1) % points.length]]);
const inside = (points, { x, y }) =>
  sides(points).filter(([a, b]) => a.y > y !== b.y > y && x < a.x + ((y - a.y) / (b.y - a.y)) * (b.x - a.x)).length %
    2 ===
  1;
/** Whether an outline fills its own box, however many points it is written with. */
const isRectangle = (points, b) =>
  near(
    Math.abs(sides(points).reduce((sum, [p, q]) => sum + p.x * q.y - q.x * p.y, 0)) / 2,
    (b.right - b.left) * (b.bottom - b.top),
  );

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

/** Every statement of a parsed plan, at any depth. */
function* statements(node) {
  if (node === null || typeof node !== "object") return;
  if (typeof node.kind === "string") yield node;
  for (const value of node instanceof Map ? node.values() : Object.values(node)) yield* statements(value);
}

/** Uses of a part that leave nothing to compare: under another name, or drawn by a bare call without `place`. */
function hidden(files, parts) {
  const known = (name, spec) => Object.hasOwn(parts, name) && basename(parts[name].file) === basename(spec);
  const found = [];
  for (const [path, text] of Object.entries(files))
    for (const s of statements(parse(text).plan)) {
      if (s.kind === "instance" && Object.hasOwn(parts, s.name))
        found.push({ text: `${path} calls ${s.name}(…) without place, so there is no placed name to compare` });
      if (s.kind !== "import") continue;
      const names = s.wholeAs ? Object.keys(parts).map((name) => ({ name, alias: s.wholeAs })) : s.items;
      for (const { name, alias = name } of names)
        if (alias !== name && known(name, s.spec))
          found.push({ alias, text: `${path} imports ${name} as ${alias}. Import it under its own name` });
    }
  return found;
}

/**
 * Compare the parts of one plan with their rooms. `files` maps each path to its text and `entry` names the plan.
 * `sameWetWall` lists pairs of placed names meant to share one wet wall.
 * Each finding has a `code` and a `text`. `compared` names the placed parts. `others` names
 * other placements that contributed elements of their own, which the check did not inspect.
 */
export function checkParts(files, entry, { sameWetWall = [], parts = PARTS } = {}) {
  const { ir, levels, diagnostics } = resolvePlan(files[entry], { world: makeVirtualWorld(files) });
  const [error] = diagnostics.filter((d) => d.severity === "error");
  if (!ir || error) {
    const text = error ? `${error.code}: ${error.message}` : "the plan gave no drawing";
    return { findings: [{ code: "cannot-resolve", text }], compared: [], others: [] };
  }
  const compared = [];
  const others = [];
  const unmeasured = new Set();
  const findings = [];
  const storeys = [];
  const unseen = hidden(files, parts);
  for (const { text } of unseen) findings.push({ code: "not-compared", text });
  for (const storey of levels.length ? levels.map((l) => l.ir) : [ir]) {
    const wet = new Map();
    storeys.push(wet);
    const walls = runs(storey.walls);
    // The instance list also includes empty placements and wrappers. Attribute
    // each element to its direct owner while collecting the rooms on this storey.
    const rooms = [];
    const owners = new Set();
    for (const e of storey.elements) {
      if (e.kind === "room") rooms.push(e);
      if (e._instance !== undefined) owners.add(e._instance);
    }
    for (const placed of storey.instances ?? []) {
      if (!Object.hasOwn(parts, placed.component)) {
        if (owners.has(placed.name)) others.push(placed.name);
        if (unseen.some(({ alias }) => alias === placed.component)) unmeasured.add(placed.name);
        continue;
      }
      compared.push(placed.name);
      // Taken off again once the part is measured.
      unmeasured.add(placed.name);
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
      const room = rooms.find((r) => part.ids.every((id) => inside(outline(r), mid(pieces.get(id)))));
      if (!room) {
        say("no-room", "its pieces do not stand in one room");
        continue;
      }
      const square = isRectangle(outline(room), rect(room));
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
      unmeasured.delete(placed.name);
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
    // A part that could not be measured, or that is hidden behind another name, has its own finding already.
    const hiddenPart = (name) => unseen.length > 0 && !compared.includes(name) && !others.includes(name);
    if ([one, two].some((name) => unmeasured.has(name) || hiddenPart(name))) continue;
    const both = storeys.filter((wet) => wet.has(one) && wet.has(two)).map((wet) => [wet.get(one), wet.get(two)]);
    const shared = ([a, b]) => a.upright === b.upright && near(a.line, b.line) && a.from < b.to && b.from < a.to;
    if (!both.length || !both.every(shared))
      findings.push({ code: "wet-wall", text: `${one} and ${two} do not stand on one wet wall` });
  }
  if (!compared.length) findings.push({ code: "no-parts", text: "the plan places none of these parts" });
  return { findings, compared, others };
}

const MODULE_BYTES = 1 << 20;

/** One `.arch` file inside `dir`, or null: missing, outside (through a link too), too large or something else. */
function readModule(dir, path) {
  try {
    const root = realpathSync(dir);
    const real = realpathSync(join(dir, path));
    const from = relative(root, real);
    if (isAbsolute(from) || from.split(sep)[0] === ".." || !real.endsWith(".arch")) return null;
    return statSync(real).size > MODULE_BYTES ? null : readFileSync(real, "utf8");
  } catch {
    return null;
  }
}

/** A plan and every file it imports from its own folder, as text. `also` names more files to read if they are there. */
export function readPlan(dir, entry, also = []) {
  const files = { [entry]: readFileSync(join(dir, entry), "utf8") };
  const read = (path) => {
    const text = readModule(dir, path);
    if (text !== null) files[path] = text;
    return text;
  };
  for (const path of also) if (path !== entry) read(path);
  resolvePlan(files[entry], { world: { read } });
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
    try {
      const entry = basename(plans[0]);
      const { findings, compared, others } = checkParts(readPlan(dirname(plans[0]), entry), entry, { sameWetWall });
      for (const { code, text } of findings) console.log(`${code}  ${text}`);
      if (!findings.length) console.log(`Fits its room: ${compared.join(", ")}`);
      if (others.length) console.log(`Not looked at: ${others.join(", ")}`);
      process.exitCode = findings.length ? 2 : 0;
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
