// node --import tsx tools/editor-host/interchange/cad-window.mjs <plan.dxf> <layers.json> [survey.json]
// Four walls and the window blocks in them, from a plan DXF whose layers and blocks somebody has named.
// What the names do not settle is listed as a candidate. Nothing is added to make the plan look whole.
import { readFileSync, statSync } from "node:fs";
import { draw, familyOf, NOT_FINITE } from "../../../scripts/dxf-receiver/door-move.ts";
import { dxfPairs, dxfRecords, dxfSection, dxfTableRows, groupOf } from "../../../test/helpers/dxf.ts";
import { fields, isText } from "../../quantity-review/evidence.mjs";
import { isMain } from "../../solver-host/native.mjs";
import { check } from "../../solver-host/review.mjs";
import { compareInput } from "./compare-input.mjs";

const maxDxf = 16_777_216;
const maxJson = 524_288;
const maxShown = 20;
const maxWindows = 64;
const maxCorners = 1000;
/** Entities and the corners of outlines, each as often as a block draws it, and the lines of the file they cost. */
const maxPoints = 100_000;
const maxPairs = 6_000_000;
/** A file in metres is often written to three decimals, so its corners are only known to about a millimetre. */
const slack = 1;
/** Thinner or thicker than any wall: the unit is wrong, or these two outlines are not one wall's faces. */
const thicknesses = [40, 1500];
/** As far as the compiler measures. */
const farthest = 33_554_432;
/** `$INSUNITS` numbers and the words for them. */
const units = { mm: 1, cm: 10, m: 1000, in: 25.4, ft: 304.8 };
const headerUnits = { 1: "in", 2: "ft", 4: "mm", 5: "cm", 6: "m" };
const notStated = ["wall height", "sill", "head", "doors", "rooms", "north"];

const round = (mm) => Math.round(mm * 1000) / 1000 || 0;
const upper = (name) => name.toUpperCase();
/** Names and texts of the file are data. They reach the report only, never the source. */
const quote = (text) => text.replace(/\p{Cc}/gu, "?").slice(0, 160);
const clip = (name, items) => ({
  [name]: items.slice(0, maxShown),
  ...(items.length > maxShown && { [`${name}LeftOut`]: items.length - maxShown }),
});
const count = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
const collect = (map, key, item) => (map.has(key) ? map.get(key).push(item) : map.set(key, [item]));
const tally = (map) =>
  clip(
    "rows",
    [...map].map(([what, n]) => ({ what: quote(what), count: n })),
  );
const sub = ([a, b], [c, d]) => [a - c, b - d];
const dot = ([a, b], [c, d]) => a * c + b * d;
const cross = ([a, b], [c, d]) => a * d - b * c;
const size = (d) => Math.hypot(...d);
const unitOf = (d) => [d[0] / size(d), d[1] / size(d)];

function boxOf(points) {
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], y);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], y);
  }
  return box.map((n) => Math.round(n * 1e6) / 1e6 || 0);
}

// ---- Reading ----

function readNames(names) {
  fields(names, "layers", ["unit", "walls", "windows", "ignore"], ["known"]);
  const { unit, walls, windows, ignore, known = null } = names;
  if (known !== null) {
    fields(known, "known", ["from", "to", "mm"]);
    for (const end of [known.from, known.to])
      check(Array.isArray(end) && end.length === 2 && end.every(Number.isFinite), "known: expected two points");
    check(known.mm > 0 && size(sub(known.from, known.to)) > 0, "known: expected a length between two points");
  }
  check(unit === null || Object.hasOwn(units, unit), `unit: expected null or ${Object.keys(units).join(", ")}`);
  check(isText(walls), "walls: expected the name of a layer");
  fields(windows, "windows", ["layer", "blocks"]);
  check(isText(windows.layer), "windows.layer: expected the name of a layer");
  for (const [name, list] of Object.entries({ ignore, "windows.blocks": windows.blocks }))
    check(Array.isArray(list) && list.length <= 200 && list.every(isText), `${name}: expected up to 200 names`);
  const layers = [walls, windows.layer, ...ignore].map(upper);
  check(new Set(layers).size === layers.length, "one layer is named twice");
  return {
    unit,
    known,
    walls: upper(walls),
    glass: upper(windows.layer),
    blocks: new Set(windows.blocks.map(upper)),
    ignore: new Set(ignore.map(upper)),
  };
}

const skippedKinds = new Set(["HATCH", "TEXT", "MTEXT", "DIMENSION", "ATTDEF", "ATTRIB", "SEQEND", "POINT"]);
const layerOf = (record) => upper(groupOf(record, 8) ?? "0");

/** What the drawing reader passes over in silence: hidden things, paper space, outside files, doubled names. */
function readAround(text, names) {
  check(!/^(AutoCAD Binary DXF|AC10)/.test(text), "a binary DXF or a DWG. Save it as ASCII DXF");
  const pairs = dxfPairs(text);
  const bad = pairs.findIndex(([code]) => !Number.isInteger(code));
  check(bad < 0, `not an ASCII DXF: line ${bad * 2 + 1} is no group code`);
  check(text.trimEnd().endsWith("\nEOF"), "the file does not end with EOF, so part of it is missing");
  const entities = dxfRecords(dxfSection(pairs, "ENTITIES"));
  check(entities.length, "the file has no ENTITIES");
  const open = [];
  const [hidden, paper, definitions] = [new Map(), new Map(), new Map()];
  const claimed = (r) =>
    [names.walls, names.glass].includes(layerOf(r)) || names.blocks.has(upper(groupOf(r, 2) ?? "")) ? 1 : 0;
  let onPaper = 0;
  const isHidden = (r) => Number(groupOf(r, 60) ?? 0) === 1;
  const sheet = (r) => {
    count(paper, `${r.type} on ${layerOf(r)}`);
    onPaper += claimed(r);
  };
  // A hidden insert is as good as the window somewhere inside it.
  const [unseen, holds] = [[], new Map()];
  for (const r of entities) {
    if (Number(groupOf(r, 67) ?? 0) === 1) sheet(r);
    else if (isHidden(r)) {
      count(hidden, `${r.type} on ${layerOf(r)}`);
      unseen.push({ r, block: "" });
    }
  }
  let block = "";
  const held = new Map();
  for (const r of dxfRecords(dxfSection(pairs, "BLOCKS"))) {
    if (r.type === "BLOCK") {
      block = upper(groupOf(r, 2) ?? "");
      count(definitions, block);
      held.set(block, 0);
      if (Number(groupOf(r, 70) ?? 0) & 12) open.push(`the outside file behind the block ${block} is not in this one`);
    } else if (r.type === "ENDBLK") block = "";
    else if (block.startsWith("*PAPER_SPACE")) sheet(r);
    else {
      if (r.type === "INSERT") collect(holds, block, upper(groupOf(r, 2) ?? ""));
      if (!isHidden(r)) count(held, block);
      else {
        count(hidden, `${r.type} on ${layerOf(r)} in ${block}`);
        unseen.push({ r, block });
      }
    }
  }
  const clear = new Set();
  const holdsWindow = (name) => {
    const work = [name];
    const seen = new Set();
    while (work.length) {
      const next = work.pop();
      if (names.blocks.has(next)) return true;
      if (seen.has(next) || clear.has(next)) continue;
      seen.add(next);
      for (const inside of holds.get(next) ?? []) work.push(inside);
    }
    for (const one of seen) clear.add(one);
    return false;
  };
  const lost = unseen.filter(
    ({ r, block: home }) =>
      claimed(r) || names.blocks.has(home) || (r.type === "INSERT" && holdsWindow(upper(groupOf(r, 2) ?? ""))),
  ).length;
  if (lost) open.push(`${lost} entities of the named layers or blocks are hidden`);
  for (const name of names.blocks) if (held.get(name) === 0) open.push(`the block ${name} is empty`);
  if (onPaper)
    open.push(`${onPaper} entities of the named layers or blocks are in paper space, which has its own scale`);
  const isOff = (r) => Number(groupOf(r, 62) ?? 0) < 0 || Number(groupOf(r, 70) ?? 0) & 1;
  const rows = dxfTableRows(pairs, "LAYER").filter(isOff);
  const off = new Set(rows.map((r) => upper(groupOf(r, 2) ?? "")));
  for (const name of [names.walls, names.glass]) if (off.has(name)) open.push(offLayer(name));
  const twice = new Set([...definitions].filter(([, n]) => n > 1).map(([name]) => name));
  return { shown: hidden.size ? withoutHidden(pairs) : text, open, hidden, paper, off, held, twice };
}
const offLayer = (name) => `the layer ${name} is switched off or frozen`;

/**
 * What the reader reaches, noted while it reads: the insert each thing came through, and the kinds of things
 * that leave no trace in its answer. It also stops the reader before blocks in blocks fill the memory.
 */
function watcher(names, held) {
  const [skipped, circles, unread] = [new Map(), new Map(), new Map()];
  const parents = new Map();
  const reached = new Set();
  const corners = new Map();
  let [points, pairs, glassCircle] = [0, 0, false];
  const watch = (where, record, inner) => {
    if (!corners.has(record)) {
      const own = record.type === "LWPOLYLINE" ? record.pairs.filter(([code]) => code === 10).length : 0;
      corners.set(record, own);
    }
    points += 1 + corners.get(record);
    // A dimension searches the block that draws it.
    pairs += record.pairs.length + (record.type === "DIMENSION" ? (held.get(upper(groupOf(record, 2) ?? "")) ?? 0) : 0);
    check(points <= maxPoints && pairs <= maxPairs, `the file draws more than ${maxPoints} entities and corners`);
    reached.add(where.blocks);
    if (inner) parents.set(inner, where);
    const layer = where.layers.at(-1);
    if (skippedKinds.has(record.type)) count(skipped, `${record.type} on ${layer}`);
    if (record.type !== "CIRCLE") return;
    count(circles, `CIRCLE on ${layer}`);
    if (layer === names.glass) glassCircle = true;
    // The reader itself reports a circle on the layers whose names it knows.
    if (!names.ignore.has(layer) && !familyOf(where)) count(unread, layer);
  };
  /** The outermost insert of a named block that a thing came through, and how many such inserts there were. */
  const windowOf = (blocks) => {
    let [root, n] = [null, 0];
    for (let path = blocks; path?.length; path = parents.get(path)?.blocks)
      if (names.blocks.has(path.at(-1))) [root, n] = [path, n + 1];
    return { root, n };
  };
  return { watch, windowOf, parents, reached, skipped, circles, unread, hasGlassCircle: () => glassCircle };
}

/** A hidden insert hides all it holds, and the drawing reader does not know that. So it never sees one. */
function withoutHidden(pairs) {
  const kept = [];
  let record = [];
  const flush = () => {
    const keep = ["SECTION", "BLOCK"].includes(record[0]?.[1]);
    if (keep || !record.some(([code, value]) => code === 60 && Number(value) === 1))
      for (const pair of record) kept.push(pair);
    record = [];
  };
  for (const pair of pairs) {
    if (pair[0] === 0) flush();
    record.push(pair);
  }
  flush();
  return `${kept.map(([code, value]) => `${code}\n${value}`).join("\n")}\n`;
}

// ---- The unit ----

/**
 * The header and the person have to agree, and so does every dimension that prints millimetres. Both may still
 * be wrong, so the unit counts as settled only when a known length has the right size in it.
 */
function readUnit(drawn, { unit: stated, known }) {
  const header = headerUnits[drawn.insunits] ?? null;
  const out = { header: drawn.insunits, stated, mmPerUnit: null, confirmedBy: 0 };
  const no = (reason) => ({ out, reason });
  if (drawn.insunits && !header) return no(`$INSUNITS is ${drawn.insunits}, a unit that is not read here`);
  if (!header && !stated) return no(`$INSUNITS is ${drawn.insunits}, and nobody said what one unit is`);
  if (header && stated && header !== stated) return no(`the header says ${header} and the layers file says ${stated}`);
  const mm = units[header ?? stated];
  for (const { handle, printed, span } of drawn.dimensions) {
    if (!/^\d{1,9}(\.\d{1,6})?$/.test(printed)) continue;
    const off = (by) => Math.abs(span * by - Number(printed));
    // A figure in the unit of the file is right in every unit, so it confirms none.
    if (off(1) <= 0.5 * 10 ** -(printed.split(".")[1]?.length ?? 0) + 1e-9) continue;
    if (off(mm) > slack) return no(`DIMENSION ${handle} prints ${printed} over ${round(span * mm)} mm`);
    out.confirmedBy += 1;
  }
  if (known) {
    const drawnMm = size(sub(known.from, known.to)) * mm;
    // A tape and a drawing differ a little. Two units differ by more than twice.
    if (Math.abs(drawnMm - known.mm) > known.mm / 100)
      return no(`the known length of ${round(known.mm)} mm is ${round(drawnMm)} mm in the file`);
    out.confirmedBy += 1;
  }
  out.mmPerUnit = mm;
  return { out, mm };
}

// ---- The walls ----

const turnBy = (corners, n) => corners.map((_, i) => corners[(n + i) % 4]);

/** The four corners of a closed outline, clockwise on the page from the top left, or null. */
function ring(points) {
  if (points.length > maxCorners || size(sub(points[0], points.at(-1))) > 1e-3) return null;
  const path = points.slice(1).filter((p, i) => size(sub(p, points[i])) > 1e-3);
  // A point along a side is no corner.
  const corners = path.filter((p, i) => {
    const [before, after] = [path.at(i - 1), path[(i + 1) % path.length]];
    const along = sub(after, before);
    const on = Math.abs(cross(along, sub(p, before))) <= slack * size(along);
    return !(on && dot(sub(p, before), sub(after, p)) > 0);
  });
  if (corners.length !== 4) return null;
  const turns = (c) => c.map((p, i) => cross(sub(c[(i + 1) % 4], p), sub(c[(i + 2) % 4], c[(i + 1) % 4])));
  if (turns(corners).every((t) => t < 0)) corners.reverse();
  if (!turns(corners).every((t) => t > 0)) return null;
  // Many small bends each look straight. Together they do not.
  const near = (p) =>
    corners.some((a, i) => {
      const d = sub(corners[(i + 1) % 4], a);
      return Math.abs(cross(d, sub(p, a))) <= slack * size(d);
    });
  if (!path.every(near)) return null;
  // Turned by 45 degrees two corners are equally far to the top left. Then the upper one counts.
  const first = Math.min(...corners.map(([x, y]) => x + y)) + slack;
  let from = -1;
  for (const [i, [x, y]] of corners.entries()) if (x + y <= first && (from < 0 || y < corners[from][1])) from = i;
  return turnBy(corners, from);
}

/** Each wall lies between one side of the outer outline and the same side of the inner one. */
function sides(outer, ring) {
  // The two outlines start where they like, so the inner one begins at the corner next to the outer one's.
  const gaps = ring.map((p) => size(sub(p, outer[0])));
  const inner = turnBy(ring, gaps.indexOf(Math.min(...gaps)));
  const axis = outer.map((p, i) => [(p[0] + inner[i][0]) / 2, (p[1] + inner[i][1]) / 2]);
  const out = [];
  for (const [i, p] of outer.entries()) {
    const k = (i + 1) % 4;
    const d = unitOf(sub(outer[k], p));
    const [a, b] = [inner[i], inner[k]].map((q) => cross(d, sub(q, p)));
    if (Math.abs(a - b) > slack || dot(d, sub(inner[k], inner[i])) <= 0 || Math.min(a, b) <= 0) return null;
    const thickness = (a + b) / 2;
    if (thickness < thicknesses[0] || thickness > thicknesses[1]) return { thickness };
    const way = unitOf(sub(axis[k], axis[i]));
    const clear = [inner[i], inner[k]].map((q) => dot(way, sub(q, axis[i])));
    out.push({ id: `side_${i + 1}`, from: axis[i], to: axis[k], way, clear, thickness });
  }
  return out;
}

// ---- The windows ----

/** Where lines lie along the one wall they stand in, or null. `lines` are pairs of points. */
function inWall(walls, lines) {
  const fits = [];
  for (const wall of walls) {
    const at = (p) => [dot(wall.way, sub(p, wall.from)), cross(wall.way, sub(p, wall.from))];
    const placed = lines.map((ends) => ends.map(at));
    const [from, near, to, far] = boxOf(placed.flat());
    let longest = placed[0];
    for (const line of placed) if (size(sub(line[0], line[1])) > size(sub(longest[0], longest[1]))) longest = line;
    const within = from >= wall.clear[0] - slack && to <= wall.clear[1] + slack;
    const level = Math.abs(longest[0][1] - longest[1][1]) <= slack;
    if (within && level && to - from > slack && Math.abs(near + far) / 2 <= wall.thickness / 2)
      fits.push({ wall, from, to });
  }
  return fits.length === 1 ? fits[0] : null;
}
const placedAt = ({ wall, from, to }) => {
  const middle = (from + to) / 2;
  return {
    on: wall.id,
    centreMm: wall.from.map((c, i) => round(c + wall.way[i] * middle)),
    widthMm: round(to - from),
  };
};

/** `text` is the DXF and `naming` says which layers and blocks are what. */
export function readCad(text, naming) {
  check(typeof text === "string" && text.length <= maxDxf, "missing or oversized DXF");
  const names = readNames(naming);
  const around = readAround(text.replaceAll("\r\n", "\n"), names);
  const seen = watcher(names, around.held);
  const drawn = draw(around.shown, seen.watch);
  const open = [...around.open];
  const candidates = [];
  const { out: unit, mm, reason: noUnit } = readUnit(drawn, names);
  if (noUnit) open.push(noUnit);
  else if (!unit.confirmedBy) open.push("no known length confirms the unit");

  const pieces = [
    ...drawn.strokes.map((s) => ({ ...s, points: s.ends })),
    ...drawn.runs,
    ...drawn.arcs.map((a) => ({ ...a, points: [a.ends[0], a.middle, a.ends[1]], curved: true })),
  ];
  // The reader takes such a piece out and names it.
  check(!drawn.problems.some((p) => p.endsWith(NOT_FINITE)), "a coordinate is not a number");
  const suggest = (what, why, some, more) => {
    const handles = [...new Set(some.map((p) => `${p.type} ${quote(p.handle) || "without a handle"}`))];
    const blocks = [...new Set(some.map((p) => p.blocks.join(" > ")))].filter(Boolean).map(quote);
    candidates.push({
      ...{ what, why: quote(why), boxInFile: boxOf(some.flatMap((p) => p.points)) },
      ...(blocks.length && clip("blocks", blocks)),
      ...clip("entities", handles),
      ...more,
    });
  };

  // A thing is as sure as every layer on the way to it: its own, and that of each insert it came through.
  const doubts = new Map();
  const doubt = (p) => {
    for (const layer of p.layers) {
      if (around.off.has(layer)) return offLayer(layer);
      if (names.ignore.has(layer)) return `it came through the layer ${layer}, which does not matter here`;
      if (layer !== names.walls && layer !== names.glass)
        return `it came through the layer ${layer}, which nobody named`;
    }
    return null;
  };
  const [wallPieces, doubtful, glass, unnamed] = [[], new Map(), [], new Map()];
  for (const p of pieces) {
    const layer = p.layers.at(-1);
    const why = [names.walls, names.glass].includes(layer) && doubt(p);
    if (why) count(doubts, why);
    if (layer === names.walls && why) collect(doubtful, why, p);
    else if (layer === names.walls) wallPieces.push(p);
    else if (layer === names.glass) glass.push(p);
    else if (!names.ignore.has(layer)) count(unnamed, layer);
  }
  for (const [layer, n] of unnamed) open.push(`nobody said what the layer ${layer} is. It draws ${n} entities`);
  for (const [why, n] of doubts) open.push(`${n} entities of the named layers: ${why}`);
  for (const [layer, n] of seen.unread) open.push(`${n} circles on the layer ${layer} are not read`);
  for (const problem of drawn.problems) {
    const aside = [...names.ignore].some((layer) => problem.includes(` on ${layer}: `));
    if (!aside || problem.startsWith("INSERT ")) open.push(problem);
  }

  // From here on in millimetres, and with y running down as it does in a plan.
  const toPlan = ([x, y]) => [x * mm, 0 - y * mm];
  const doubled = (p) => p.blocks.find((b) => around.twice.has(b));
  let walls = null;
  let why = noUnit;
  if (!why && wallPieces.length) {
    const rings = wallPieces.map((p) => (p.curved || doubled(p) ? null : ring(p.points.map(toPlan))));
    const found = rings.filter(Boolean);
    const area = (c) => Math.abs(cross(sub(c[2], c[0]), sub(c[3], c[1]))) / 2;
    found.sort((a, b) => area(b) - area(a));
    const between = found.length === 2 ? sides(...found) : null;
    if (found.length !== 2) why = `expected two closed outlines with four corners, and there are ${found.length}`;
    else if (!between) why = "the two outlines are not the two faces of four walls";
    else if (!Array.isArray(between)) why = `a wall would be ${round(between.thickness)} mm thick. Check the unit`;
    else if (found[0].some((p) => p.some((n) => Math.abs(n) > farthest)))
      why = `it lies more than ${farthest} mm from the origin of the file`;
    else {
      walls = between;
      const rest = wallPieces.filter((_, i) => !rings[i]);
      if (rest.length) suggest("wall", "it is on the layer of the walls and is neither of the two outlines", rest);
    }
  }
  for (const [why, some] of doubtful) suggest("wall", why, some);
  if (!wallPieces.length && !doubtful.size) open.push(`nothing is drawn on the layer ${names.walls}`);
  if (wallPieces.length && !walls) suggest("wall", why, wallPieces);

  // All glass below an insert of a named block is one window, also what lies in blocks inside it.
  const inserts = new Map();
  const loose = [];
  const nameless = new Map();
  for (const p of glass) {
    const { root } = seen.windowOf(p.blocks);
    if (root) collect(inserts, root, p);
    else if (!p.blocks.length) loose.push(p);
    else collect(nameless, p.blocks, p);
  }
  const without = new Map();
  for (const p of pieces) {
    const { root } = seen.windowOf(p.blocks);
    if (root && !inserts.has(root)) collect(without, root, p);
  }
  const broken = new Set();
  for (const path of seen.parents.keys()) {
    const { root } = seen.windowOf(path);
    if (root && !seen.reached.has(path)) broken.add(root);
    // Text or a filled area alone is drawn, but nothing of it is glass.
    if (root === path && seen.reached.has(path) && !inserts.has(path) && !without.has(path))
      open.push(`an insert of the block ${path.at(-1)} draws no lines`);
  }
  for (const some of without.values()) suggest("window", `it draws nothing on the layer ${names.glass}`, some);
  const lines = (some) => some.flatMap(({ points }) => points.slice(1).map((p, i) => [toPlan(points[i]), toPlan(p)]));
  const unreadGlass =
    seen.hasGlassCircle() || drawn.problems.some((problem) => problem.includes(` on ${names.glass}: `));
  let windows = [];
  for (const [path, some] of inserts) {
    const no = (reason) => suggest("window", reason, some);
    const two = some.map(doubled).find(Boolean);
    const unsure = some.map(doubt).find(Boolean);
    if (some.some((p) => seen.windowOf(p.blocks).n > 1))
      no("one named block stands in another, so which is the window?");
    else if (two) no(`the file defines the block ${two} twice`);
    else if (unsure) no(unsure);
    else if (broken.has(path)) no("a block inside it is not read, so it may be longer");
    else if (some.some((p) => p.curved)) no("it has an arc on the layer of the windows");
    else if (unreadGlass) no("something on the layer of the windows is not read, so it may be longer");
    else if (!walls) no(noUnit ?? "there are no walls to put it in");
    else {
      const placed = inWall(walls, lines(some));
      if (placed) windows.push({ ...placed, some, block: path.at(-1) });
      else no("it does not stand in one of the four walls");
    }
  }
  for (const some of nameless.values()) suggest("window", "nobody named this block as a window", some);

  // Two windows in one place are one window drawn twice, or a mistake. Neither can be told from the file.
  windows.sort((a, b) => a.wall.id.localeCompare(b.wall.id) || a.from - b.from || a.to - b.to);
  const clash = new Set();
  let last = null;
  for (const w of windows) {
    if (last?.wall === w.wall && w.from < last.to - slack) clash.add(last).add(w);
    if (last?.wall !== w.wall || w.to > last.to) last = w;
  }
  if (windows.length > maxWindows) for (const w of windows) clash.add(w);
  for (const w of clash) {
    const reason =
      windows.length > maxWindows ? `more than ${maxWindows} windows` : "another window stands in the same place";
    suggest("window", reason, w.some, placedAt(w));
  }
  windows = windows.filter((w) => !clash.has(w));

  // Lines without a block may be a window taken apart. They say where to look, and no more.
  const apart = [];
  const nowhere = [];
  for (const p of loose) {
    const placed = walls && !p.curved && inWall(walls, lines([p]));
    if (placed) apart.push({ ...placed, some: [p] });
    else nowhere.push(p);
  }
  apart.sort((a, b) => a.wall.id.localeCompare(b.wall.id) || a.from - b.from);
  const joined = [];
  for (const a of apart) {
    const before = joined.at(-1);
    if (before?.wall === a.wall && a.from < before.to) {
      before.to = Math.max(before.to, a.to);
      before.some.push(...a.some);
    } else joined.push(a);
  }
  const single = "these lines belong to no block. They may be a window that was taken apart";
  for (const a of joined) suggest("window", single, a.some, placedAt(a));
  if (nowhere.length) suggest("window", single, nowhere);

  const left = candidates.length;
  if (left) open.push(`${left} candidates are not in the draft`);
  const elements = [];
  const body = [];
  const handlesOf = (some) => clip("entities", [...new Set(some.map((p) => `${p.type} ${quote(p.handle)}`))]);
  const p = (at) => `(${at.map(round).join(",")})`;
  for (const w of walls ?? []) {
    body.push(`  wall id=${w.id} exterior thickness ${round(w.thickness)} { ${p(w.from)} ${p(w.to)} }`);
  }
  for (const [i, w] of windows.entries()) {
    const { on, centreMm, widthMm } = placedAt(w);
    body.push(`  window id=glass_${i + 1} at ${p(centreMm)} width ${widthMm} wall ${on}`);
    elements.push({ element: `glass_${i + 1}`, on, centreMm, widthMm, block: quote(w.block), ...handlesOf(w.some) });
  }
  const note = "  # Read from a DXF. It states no height, sill, head, door, room or north.";
  const source = walls
    ? `${['plan "From a DXF" {', "  units mm", note, ...(open.length ? [`  # ${open.length} things are not settled. See the report.`] : []), ...body, "}"].join("\n")}\n`
    : null;
  return {
    settled: !open.length,
    ...clip("open", open.map(quote)),
    unit,
    source,
    ...clip("windows", elements),
    ...clip("candidates", candidates),
    notStated,
    leftOut: {
      text: tally(seen.skipped),
      circles: tally(seen.circles),
      hidden: tally(around.hidden),
      paperSpace: tally(around.paper),
    },
  };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(
      args.length === 2 || args.length === 3,
      "usage: node --import tsx cad-window.mjs <plan.dxf> <layers.json> [survey.json]",
    );
    const load = (file, max) => {
      check(statSync(file).size <= max, `${file} is too large`);
      return readFileSync(file, "utf8");
    };
    const report = readCad(load(args[0], maxDxf), JSON.parse(load(args[1], maxJson)));
    const survey = args[2] === undefined ? null : JSON.parse(load(args[2], maxJson * 3));
    const comparison = survey && compareInput(survey, report.source);
    out(JSON.stringify({ ...report, ...(comparison && { comparison }) }, null, 2));
    return report.settled && (!comparison || comparison.coverage.complete) ? 0 : 1;
  } catch (error) {
    err(error.message);
    return 2;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
