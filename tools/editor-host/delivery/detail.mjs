// AF129. Sheet D201: one door drawn to scale from the parts table, with the faces each dimension is taken from.
// What the records do not settle is not dimensioned. Nothing is written.
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, doorSwing } from "@chanmeng666/archlang";
import { doorWidths } from "../../door-widths/check.mjs";
import {
  commandLine,
  exact,
  fail,
  length,
  onlyKeys,
  planFile,
  readPlan,
  readText,
  recordFiles,
  revisions,
  round,
  runCommand,
  text,
} from "./evidence.mjs";
import { doorParts, exampleEvidence } from "./parts.mjs";

const SHEET = "D201";
const PLAN_SHEET = "A101";
const PAGE = { width: 420, height: 297 };
const SCALES = [10, 20, 50, 100, 200, 500];
const KEY_SCALES = [1, 2, 5].flatMap((n) => [100, 1000, 10000, 100000].map((k) => n * k)).sort((a, b) => a - b);
const MAX_SVG = 1024 * 1024;
const MAX_KEY_POINTS = 2000;
const MAX_FOUND = 100;
const MAX_SHOWN = 6;

const STOP = "at_stop_mm";
const HANDLE = "at_handle_mm";
const LIMITS = "Not a site measurement, a shop drawing or a statement that someone can get through.";
const ACROSS =
  "Only the direction along the wall is to scale: no record says where frame, leaf and handle stand across it.";

// A millionth of a paper millimetre, so that a drawn position gives back the thousandth the table keeps.
const num = (n) => String(Math.round(n * 1e6) / 1e6 || 0);
const xml = (s) =>
  String(s)
    .replace(/\p{C}/gu, "\uFFFD")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

/** How wide a character prints at most in Arial, in half ems. */
const wide = (c) => (!/[ -~]/.test(c) || c === "@" ? 2.05 : /[MWm%]/.test(c) ? 1.9 : /[A-Zw]/.test(c) ? 1.56 : 1.2);
function clip(value, limit) {
  const all = [...String(value)];
  let used = 0;
  let end = 0;
  for (const c of all) {
    used += wide(c);
    if (used > limit) return `${all.slice(0, end).join("")}…`;
    // The ellipsis needs room of its own.
    if (used + wide("…") <= limit) end++;
  }
  return all.join("");
}
function wrap(value, limit) {
  const lines = [];
  let line = "";
  for (const word of value.split(" ").map((w) => clip(w, limit))) {
    const next = line ? `${line} ${word}` : word;
    if (line && [...next].reduce((sum, c) => sum + wide(c), 0) > limit) {
      lines.push(line);
      line = `  ${word}`;
    } else line = next;
  }
  return [...lines, line];
}

/** The door to draw. One without an id of its own, or of a kind the parts table takes no records for, has no sheet. */
function findDoor(plan, id, level) {
  const found = plan.storeys.flatMap((s) =>
    s.ir.elements
      .filter((e) => e.kind === "door" && e.id === id && (level === undefined || s.level === level))
      .map((door) => ({ level: s.level, door })),
  );
  const name = `Door ${clip(id, 60)}`;
  if (!found.length)
    fail(`${name} is not in revision ${plan.revision.id}${level === undefined ? "" : `, level ${level}`}`);
  if (found.length > 1) fail(`${name} stands on ${found.length} levels. Say which level`);
  const { door } = found[0];
  if (!door._idAuthored) fail(`${name} has no id of its own in the plan, so a sheet cannot refer back to it`);
  return found[0];
}

/** What the sheet may show: each face with its position, and each dimension with the two faces it runs between. */
function content(found, table, problems) {
  const row = (name) => table.rows.find((r) => `${r.part}.${r.field}` === name);
  const value = (name) => row(name)?.value ?? null;
  const { door } = found;
  const swing = doorSwing(door);
  const ends = table.rows.filter((r) => r.part === "opening" && /^(north|south|west|east)_edge_at$/.test(r.field));
  const noSheet = (why) => fail(`Door ${clip(door.id, 60)} has no detail here: ${why}`);
  if (row("opening.pair_with") || (door.doorKind ?? "hinged") !== "hinged")
    noSheet("only a door of one hinged leaf is drawn");
  if (!door.host) noSheet(row("opening.host").reason);
  if (ends.length !== 2 || !swing) noSheet("the wall is slanted or curved, or the leaf does not swing on one hinge");
  const names = ends.map((r) => r.field.slice(0, -"_edge_at".length));
  const upright = names[0] === "north";
  const hingeFirst = value("opening.drawn_hinge") === names[0];
  const reach = upright ? swing.leafEnd.x - swing.hinge.x : swing.leafEnd.y - swing.hinge.y;

  const reasons = {};
  for (const name of [STOP, HANDLE]) reasons[name] = row(`reading.${name}`).reason;
  const readings = { [STOP]: value(`reading.${STOP}`), [HANDLE]: value(`reading.${HANDLE}`) };
  const withhold = (name, why) => {
    if (readings[name] !== null) reasons[name] = why;
    readings[name] = null;
  };
  const angle = value("leaf.angle_deg");
  if (angle !== 90) {
    const why = `the leaf's face is square to the wall at 90 degrees only, and the section is at ${angle}`;
    withhold(STOP, why);
    withhold(HANDLE, why);
  }
  // A handle belongs in the section only when the section is known to pass through it.
  const cut = value("floor.cut_mm");
  const height = value("handle.height_mm");
  if (cut === null || height === null || cut !== height)
    withhold(
      HANDLE,
      "nothing shows that the section passes through the handle: it needs the cut's height and the handle's",
    );

  // Positions are turned round to start from the first edge. A disputed part is left out of the picture.
  const faces = [];
  const face = (name, view, at, from, back = false) => {
    if (at === null) return;
    const sources = from.sources;
    faces.push({
      name,
      view,
      at_mm: exact(back ? door.width - at : at),
      basis: from.basis,
      assumed: from.assumed,
      sources,
    });
  };
  const own = problems.filter((p) => p.level === found.level && p.door === door.id);
  const disputed = (part) => readings[STOP] === null && own.some((p) => p.parts.includes(part));
  const along = (part, name, field) => {
    const r = row(`${part}.${field}`);
    face(`${part}.${name}`, "section", r.value, r, r.zero === names[1]);
  };
  const nominal = row("opening.nominal_mm");
  face(`opening.${names[0]}`, "section", 0, nominal);
  face(`opening.${names[1]}`, "section", door.width, nominal);
  if (!disputed("frame")) {
    along("frame", "near", "near_mm");
    along("frame", "far", "far_mm");
    along("frame", "stop", "stop_mm");
  }
  if (readings[STOP] !== null) {
    along("leaf", "face", "face_mm");
    const at = (name) => faces.find((f) => f.name === name).at_mm;
    const toStop = Math.sign(at("frame.stop") - at("leaf.face"));
    const thick = value("leaf.thickness_mm");
    if (thick !== null) face("leaf.back", "section", at("leaf.face") - toStop * thick, row("leaf.thickness_mm"));
    if (readings[HANDLE] !== null) along("handle", "outermost", "outermost_mm");
  }
  if (value("floor.reference") !== null) {
    face("floor.reference", "levels", 0, row("floor.reference"));
    for (const name of ["cut", "threshold", "structure"])
      face(`floor.${name}`, "levels", value(`floor.${name}_mm`), row(`floor.${name}_mm`));
    face("handle.height", "levels", height, row("handle.height_mm"));
  }

  // A width that has a row in the parts table is not worked out again, so the sheet prints the one figure.
  const dims = [];
  const dim = (name, a, b, known = null) => {
    const [from, to] = [a, b].map((n) => faces.find((f) => f.name === n));
    if (!from || !to) return;
    const mm = known ?? round(Math.abs(to.at_mm - from.at_mm));
    dims.push({ name, view: from.view, from: a, to: b, value_mm: mm, assumed: from.assumed || to.assumed });
  };
  dim("opening", `opening.${names[0]}`, `opening.${names[1]}`);
  dim("frame_outside", "frame.near", "frame.far", value("frame.outside_mm"));
  if (readings[STOP] !== null) dim(STOP, "leaf.face", "frame.stop", readings[STOP]);
  if (readings[HANDLE] !== null) dim(HANDLE, "handle.outermost", "frame.stop", readings[HANDLE]);
  dim("cut_height", "floor.reference", "floor.cut");
  // What is asked of the handle is asked of the width before it is rounded.
  const handleExact =
    readings[HANDLE] === null ? null : exact(Math.abs(value("frame.stop_mm") - value("handle.outermost_mm")));
  const dir = Math.sign(reach);
  return { row, value, names, upright, hingeFirst, dir, angle, readings, handleExact, reasons, faces, dims };
}

/** Collects the drawing's elements, each under a key of its own. */
function pen() {
  const items = [];
  const add = (key, tag, attrs, body) => {
    const said = Object.entries(attrs).map(([k, v]) => ` ${k}="${typeof v === "number" ? num(v) : xml(v)}"`);
    const open = `<${tag} data-key="${xml(key)}"${said.join("")}`;
    items.push(body === undefined ? `${open}/>` : `${open}>${xml(body)}</${tag}>`);
  };
  const line = (key, [x1, y1], [x2, y2], width = 0.18, more = {}) =>
    add(key, "line", { x1, y1, x2, y2, stroke: "#111", "stroke-width": width, ...more });
  const shape = (key, points, fill = "none", tag = "polygon", width = 0.35) =>
    add(key, tag, {
      points: points.map(([x, y]) => `${num(x)},${num(y)}`).join(" "),
      fill,
      stroke: "#111",
      "stroke-width": width,
    });
  const write = (key, [x, y], body, { size = 2.6, anchor = "start", bold = false, turn = false } = {}) => {
    const more = {
      ...(bold ? { "font-weight": "bold" } : {}),
      ...(turn ? { transform: `rotate(-90 ${num(x)} ${num(y)})` } : {}),
    };
    add(key, "text", { x, y, "font-size": size, "text-anchor": anchor, fill: "#111", ...more }, body);
  };
  return { items, add, line, shape, write };
}

/** The horizontal section. Along the wall it is to scale, and it stands the way the plan does. */
function drawSection(p, c, door) {
  const { width } = door;
  const thickness = door.host.thickness;
  const scale = SCALES.find((s) => width / s <= 160 && thickness / s <= 40);
  if (!scale) fail(`The opening of ${width} mm in a ${thickness} mm wall is too large for this sheet`);
  const half = thickness / scale / 2;
  const opening = width / scale;
  // `d` is on paper, from the wall's centreline towards the side the leaf opens to.
  const middle = c.upright ? [c.dir > 0 ? 85 : 130, 140] : [105, 140];
  const at = (mm, d) => {
    const s = mm / scale - opening / 2;
    return c.upright ? [middle[0] + c.dir * d, middle[1] + s] : [middle[0] + s, middle[1] + c.dir * d];
  };
  const position = (name) => c.faces.find((f) => f.name === name)?.at_mm;
  const band = (key, a, b, from, to, fill) => p.shape(key, [at(a, from), at(b, from), at(b, to), at(a, to)], fill);

  // The wall goes on past the opening for 12 mm of paper, or to its own end if that comes first.
  const { a, b } = door.host;
  const axis = c.upright ? "y" : "x";
  const room = [
    door.at[axis] - width / 2 - Math.min(a[axis], b[axis]),
    Math.max(a[axis], b[axis]) - door.at[axis] - width / 2,
  ];
  for (const i of [0, 1]) {
    const stub = Math.min(12 * scale, Math.max(0, room[i]));
    const [edge, end] = i ? [width, width + stub] : [0, -stub];
    band(`wall.${c.names[i]}`, edge, end, -half, half, "#d9d9d9");
  }
  for (const name of ["frame.near", "frame.far", "frame.stop"])
    if (position(name) !== undefined) p.line(`face.${name}`, at(position(name), -half), at(position(name), half), 0.35);
  const stop = position("frame.stop");
  const face = position("leaf.face");
  if (face !== undefined) {
    const latch = ["frame.near", "frame.far"]
      .map(position)
      .find((n) => n !== undefined && (n - stop) * (stop - face) >= 0);
    if (latch !== undefined) band("frame.latch", stop, latch, -half, half, "#8c8c8c");
    const back = position("leaf.back");
    p.line("face.leaf.face", at(face, half), at(face, half + 44), 0.5);
    if (back !== undefined) band("leaf", face, back, half, half + 44, "#f2e3c6");
    const tail = back ?? face;
    // The free edge is broken off, since the leaf's own width is not what the plan calls the door's width.
    const zig = [-1.5 * scale + Math.min(face, tail), Math.max(face, tail) + 1.5 * scale];
    const mid = (zig[0] + zig[1]) / 2;
    p.shape(
      "leaf.break",
      [at(zig[0], half + 44), at(mid, half + 42.5), at(mid, half + 45.5), at(zig[1], half + 44)],
      "none",
      "polyline",
      0.25,
    );
    const tip = position("handle.outermost");
    if (tip !== undefined) band("handle", face, tip, half + 27, half + 33, "#8c8c8c");
  }

  const places = { opening: -half - 20, frame_outside: -half - 10, [STOP]: half + 14, [HANDLE]: half + 30 };
  for (const d of c.dims.filter((d) => d.view === "section")) {
    const where = places[d.name];
    const ends = [position(d.from), position(d.to)];
    const out = Math.sign(where);
    for (const [i, key] of ["a", "b"].entries())
      p.line(`dim.${d.name}.${key}`, at(ends[i], out * (half + 1)), at(ends[i], where + 2 * out));
    p.line(`dim.${d.name}.line`, at(ends[0], where), at(ends[1], where));
    for (const [i, key] of ["a", "b"].entries()) {
      const [x, y] = at(ends[i], where);
      p.line(`dim.${d.name}.tick-${key}`, [x - 1, y + 1], [x + 1, y - 1], 0.4);
    }
    const [x, y] = at((ends[0] + ends[1]) / 2, where);
    const spot = c.upright ? [x - 1, y] : [x, y - 1];
    p.write(`dim.${d.name}.text`, spot, String(d.value_mm), { size: 3.2, anchor: "middle", turn: c.upright });
  }

  for (const [i, name] of c.names.entries()) {
    const [x, y] = at(i ? width : 0, -half - 25);
    if (c.upright) p.write(`edge.${name}`, [x, y + 1], `${name} edge`, { anchor: c.dir > 0 ? "end" : "start" });
    else p.write(`edge.${name}`, [x, y], `${name} edge`, { anchor: "middle" });
  }
  // The view has the sheet from 12 to 205 mm. A name is cut to what is left of that where it stands.
  const trim = (body, x, anchor, size, most = 60) => {
    const [left, right] = [x - 12, 205 - x];
    const room = anchor === "start" ? right : anchor === "end" ? left : 2 * Math.min(left, right);
    return clip(body, Math.min(most, room / (size / 2)));
  };
  const beyond = (key, d, body) => {
    const [x, y] = at(width * 0.62, d);
    const anchor = c.upright ? (c.dir * d > 0 ? "start" : "end") : "middle";
    p.write(key, [x, y], trim(body, x, anchor, 3.2, 40), { size: 3.2, anchor });
  };
  const into = c.value("opening.swing_into");
  beyond("side.into", half + 40, into ?? "side not settled");
  beyond("side.from", -half - (c.upright ? 26 : 32), c.other ?? "side not settled");
  if (face !== undefined) {
    const handle =
      position("handle.outermost") === undefined
        ? "handle not drawn"
        : `handle ${clip(c.row("handle.outermost_mm").part_id, 24)}`;
    const notes = [`leaf ${clip(c.row("leaf.face_mm").part_id, 24)}, open ${c.angle} degrees`, handle];
    const [x, y] = at(face, half + 49);
    const up = !c.upright && c.dir < 0;
    const anchor = c.upright ? (c.dir > 0 ? "start" : "end") : c.hingeFirst ? "start" : "end";
    for (const [i, note] of notes.entries())
      p.write(`leaf.note-${i + 1}`, [x, y + (up ? i * 4 - 4 : i * 4)], trim(note, x, anchor, 2.6), { anchor });
  } else
    p.write("leaf.note-1", [105, 254], "Leaf and handle not drawn. The notes say why.", {
      anchor: "middle",
    });
  const cut = c.value("floor.cut_mm");
  const above =
    cut === null ? "at a height nobody gave" : `${round(cut)} mm above ${clip(c.value("floor.reference"), 50)}`;
  p.write("title.section", [12, 262], `1  Horizontal section ${above}, looking down`, { size: 3.2, bold: true });
  p.write("scale.section", [12, 267], `Scale 1:${scale}`);
  p.write("note.section", [40, 267], "Same way up as the plan.");
  return { scale, along: c.upright ? "y" : "x", zero: at(0, 0)[c.upright ? 1 : 0] };
}

/** Where the heights start, with the cut, the handle and whatever level was supplied. */
function drawLevels(p, c) {
  p.write("title.levels", [322, 14], "2  Heights", { size: 3.2, bold: true });
  const marks = c.faces.filter((f) => f.view === "levels").sort((a, b) => b.at_mm - a.at_mm);
  if (!marks.length) {
    p.write("note.levels", [322, 24], "No floor level was supplied.");
    return null;
  }
  const [top, low] = [marks[0].at_mm, marks.at(-1).at_mm];
  const scale = [20, 50, 100, 200, 500, 1000, 10000, 50000].find((s) => (top - low) / s <= 50);
  const at = (mm) => 24 + (top - mm) / scale;
  const label = { "floor.reference": `${clip(c.value("floor.reference"), 30)}, 0`, "floor.cut": "section cut" };
  Object.assign(label, {
    "handle.height": "handle axis",
    "floor.threshold": "threshold",
    "floor.structure": "structure",
  });
  let next = 0;
  for (const f of marks) {
    const y = at(f.at_mm);
    p.line(`face.${f.name}`, [340, y], [360, y], f.name === "floor.reference" ? 0.5 : 0.25);
    next = Math.max(next, y + 1);
    p.line(`label.${f.name}.line`, [360, y], [363, next - 1], 0.1);
    p.write(
      `label.${f.name}`,
      [364, next],
      f.name === "floor.reference" ? label[f.name] : `${label[f.name]}, ${round(f.at_mm)}`,
    );
    next += 3.6;
  }
  for (const d of c.dims.filter((d) => d.view === "levels")) {
    const [a, b] = [d.from, d.to].map((n) => at(marks.find((f) => f.name === n).at_mm));
    p.line(`dim.${d.name}.a`, [328, a], [339, a]);
    p.line(`dim.${d.name}.b`, [328, b], [339, b]);
    p.line(`dim.${d.name}.line`, [330, a], [330, b]);
    for (const [key, y] of Object.entries({ a, b }))
      p.line(`dim.${d.name}.tick-${key}`, [329, y + 1], [331, y - 1], 0.4);
    p.write(`dim.${d.name}.text`, [329, (a + b) / 2], String(d.value_mm), { size: 3.2, anchor: "middle", turn: true });
    for (const x of [343, 357])
      p.shape(
        `look.${x}`,
        [
          [x - 1.2, b],
          [x + 1.2, b],
          [x, b + 2.5],
        ],
        "#111",
      );
  }
  p.write("scale.levels", [322, 91], `Scale 1:${scale}`);
  return { scale, along: "y", zero: at(0) };
}

/** Where on the plan the door is: the rooms' net floors, every doorway, and a ring round this one. */
function drawKey(p, c, table, others, rooms) {
  p.write("title.key", [215, 14], `Where it is on ${PLAN_SHEET}`, { size: 3.2, bold: true });
  const ends = (rows) => rows.filter((r) => /_edge_at$/.test(r.field) && r.value).map((r) => r.value);
  const joined = new Set(c.between);
  const drawn = [];
  let points = 0;
  for (const room of [...rooms].sort((a, b) => joined.has(b.id) - joined.has(a.id))) {
    points += room.floor_polygon?.length ?? 0;
    if (room.floor_polygon && points <= MAX_KEY_POINTS) drawn.push(room);
  }
  const doors = others.map((d) => ({ id: d.door, ends: ends(d.rows) })).filter((d) => d.ends.length === 2);
  const all = [...drawn.flatMap((r) => r.floor_polygon), ...doors.flatMap((d) => d.ends)];
  const edge = (key, pick) => all.reduce((n, q) => pick(n, q[key]), all[0][key]);
  const [x0, x1, y0, y1] = [edge("x", Math.min), edge("x", Math.max), edge("y", Math.min), edge("y", Math.max)];
  const scale = KEY_SCALES.find((s) => (x1 - x0) / s <= 92 && (y1 - y0) / s <= 64);
  const at = (q) => [216 + (q.x - x0) / scale, 20 + (q.y - y0) / scale];
  for (const [i, room] of drawn.entries()) {
    p.shape(`key.room-${i + 1}`, room.floor_polygon.map(at), joined.has(room.id) ? "#eef3f8" : "#fff", "polygon", 0.2);
  }
  for (const [i, d] of doors.entries())
    p.line(`key.door-${i + 1}`, at(d.ends[0]), at(d.ends[1]), d.id === table.door ? 1.2 : 0.5);
  const centre = c.value("opening.centre_at");
  const [cx, cy] = at(centre);
  p.add("key.ring", "circle", { cx, cy, r: 5, fill: "none", stroke: "#b00020", "stroke-width": 0.5 });
  const right = cx < 262;
  p.write("key.name", [cx + (right ? 6.5 : -6.5), cy - 2.5], `1/${SHEET}  ${clip(table.door, 24)}`, {
    anchor: right ? "start" : "end",
    bold: true,
  });
  const left = rooms.length - drawn.length;
  p.write("scale.key", [215, 91], `Scale 1:${scale}${left ? `, ${left} rooms not drawn` : ""}`);
  return { scale, centre_at: centre, page: { x: round(cx), y: round(cy) }, rooms_not_drawn: left };
}

const assumedWord = (assumed) => (assumed ? ", from assumed records" : "");
const from = (at) => `${clip(at.file, 60)} v${clip(at.version, 20)} line ${at.line}`;

const askedLine = (a) => `Asked for at least ${a.min_mm} mm at the handle: ${a.status}, ${a.detail}`;
const isMet = (asked) => asked === null || asked.status.startsWith("met");
/** What has to be settled in the records, the first few in full. */
function settleLines(problems) {
  const lines = problems
    .slice(0, MAX_SHOWN)
    .map(
      (p) =>
        `To settle first, ${p.code}: ${clip(p.door, 40)} ${p.parts.join(" and ")}, ${clip(p.detail, 200)} (${clip(p.lines.join(", "), 100)})`,
    );
  if (problems.length > MAX_SHOWN)
    lines.push(`${problems.length - MAX_SHOWN} more to settle, listed in the JSON report`);
  return lines;
}

/** The same lines stand on the sheet and in the text report. What the sheet is not comes before any list. */
function notes(report) {
  const lines = [];
  const say = (key, body) => lines.push([key, body]);
  const read = (name, label, between) => {
    const r = report.readings[name];
    say(
      name,
      `${label}: ${r.value_mm === null ? `unknown, ${r.reason}` : `${r.value_mm} mm, ${between}, leaf at ${report.angle_deg} degrees${assumedWord(r.assumed)}`}`,
    );
  };
  read(STOP, "At the stop", "leaf's face to stop");
  read(HANDLE, "At the handle", "handle's outermost point to stop");
  const { estimate_mm: estimate } = report.readings;
  say(
    "estimate_mm",
    `Plan estimate for this door: ${estimate.value_mm === null ? `unknown, ${estimate.reason}` : `${estimate.value_mm} mm, not measured on this section`}`,
  );
  for (const [i, r] of report.routes.entries()) {
    const by = r.set_by === null ? r.reason : `set by ${clip(r.set_by, 40)}`;
    say(
      `route-${i + 1}`,
      `Narrowest on the way to ${clip(r.room, 40)}, by the plan's estimates: ${r.narrowest_mm === null ? "unknown" : `${r.narrowest_mm} mm`}, ${by}`,
    );
  }
  if (report.asked) say("asked", askedLine(report.asked));
  say("limits", LIMITS);
  say("across", ACROSS);
  for (const [i, line] of settleLines(report.problems).entries())
    say(i < MAX_SHOWN ? `problem-${i + 1}` : "problem-more", line);
  for (const [i, s] of report.part_sources.entries())
    say(`part-${i + 1}`, `${s.part} ${clip(s.part_id, 40)} [${s.basis}]: ${from(s.source)}`);
  const gaps = new Map();
  for (const g of report.not_given) gaps.set(g.reason, [...(gaps.get(g.reason) ?? []), g.name]);
  for (const [i, [reason, names]] of [...gaps].entries())
    say(`gap-${i + 1}`, `Not given: ${names.join(", ")} (${clip(reason, 200)})`);
  return lines;
}

/** One door of one revision as a sheet: the report, and the drawing under `svg`.
 *  `handle_min_mm` asks whether the width at the handle is at least that much. */
export function doorDetail(revision, evidence = [], options = {}) {
  onlyKeys(options, ["door", "level", "handle_min_mm"], "The options");
  const id = text(options.door, "The door's id");
  const asked = options.handle_min_mm;
  if (asked !== undefined) length(asked, "handle_min_mm", (n) => n > 0);
  if (options.level !== undefined && !Number.isSafeInteger(options.level)) fail("The level must be a whole number");
  const plan = readPlan(revision);
  const found = findDoor(plan, id, options.level);
  const { level, door } = found;
  const parts = doorParts(revision, evidence);
  const storey = parts.doors.filter((d) => d.level === level);
  const table = storey.find((d) => d.door === id);
  const c = content(found, table, parts.problems);

  const widths = doorWidths(plan.source).storeys.find((s) => s.level === level);
  c.between = widths.doorways.find((d) => d.id === id)?.between ?? [];
  const into = c.value("opening.swing_into");
  const other = c.between.filter((name) => name !== into && !(into === "outside" && name === c.between[0]));
  const outside = widths.doorways.find((d) => d.id === id)?.exterior;
  c.other =
    into === null || other.length !== 1
      ? null
      : outside && other[0] === c.between[0]
        ? "outside"
        : other[0] || "nothing";
  const routes = widths.rooms
    .filter((r) => c.between.includes(r.id))
    .map((r) => ({
      room: r.id,
      narrowest_mm: r.route_narrowest_mm,
      set_by: r.set_by,
      reason: r.missing.set_by ?? null,
    }));

  const reading = (name) => ({
    value_mm: c.readings[name],
    assumed: c.readings[name] !== null && c.row(`reading.${name}`).assumed,
    reason: c.readings[name] === null ? c.reasons[name] : null,
  });
  const estimate = c.row("reading.estimate_mm");
  const readings = {
    [STOP]: reading(STOP),
    [HANDLE]: reading(HANDLE),
    estimate_mm: { value_mm: estimate.value, assumed: false, reason: estimate.reason ?? null },
  };
  const at = readings[HANDLE];
  const answer = (status, detail) => ({ min_mm: asked, read_mm: c.handleExact, status, detail });
  let check = null;
  if (asked !== undefined) {
    if (at.value_mm === null)
      check = answer("unknown", "there is no reading at the handle, and no other figure stands in for it");
    else {
      const said = `${c.handleExact} mm${c.handleExact === at.value_mm ? "" : " before rounding"}`;
      if (c.handleExact < asked) check = answer("not met", `${said} is ${exact(asked - c.handleExact)} mm short`);
      else check = answer("met on these records", `${said}${assumedWord(at.assumed)}`);
    }
  }
  const named = new Map();
  for (const r of table.rows)
    if (r.part_id && !named.has(r.part) && r.sources.length === 1 && r.basis !== "computed")
      named.set(r.part, { part: r.part, part_id: r.part_id, basis: r.basis, source: r.sources[0] });
  const gaps = table.rows
    .filter((r) => r.value === null && r.part !== "reading")
    .map((r) => ({ name: `${r.part}.${r.field.replace(/_(mm|at|deg)$/, "")}`, reason: r.reason }));

  const p = pen();
  p.add("page", "rect", { x: 0, y: 0, width: PAGE.width, height: PAGE.height, fill: "#fff" });
  p.add("border", "rect", {
    x: 7,
    y: 7,
    width: PAGE.width - 14,
    height: PAGE.height - 14,
    fill: "none",
    stroke: "#111",
    "stroke-width": 0.5,
  });
  const rooms = (() => {
    const facts = describe(plan.source);
    return (facts.levels?.find((l) => l.level === level) ?? facts).rooms;
  })();
  const views = {
    section: drawSection(p, c, door),
    levels: drawLevels(p, c),
    key: drawKey(p, c, table, storey, rooms),
  };
  const report = {
    sheet: SHEET,
    plan_sheet: PLAN_SHEET,
    revision: parts.revision,
    evidence: parts.evidence,
    door: id,
    level,
    page_mm: PAGE,
    views,
    angle_deg: c.angle,
    faces: c.faces,
    dims: c.dims,
    readings,
    routes,
    asked: check,
    part_sources: [...named.values()],
    not_given: gaps,
    problems: parts.problems,
  };
  const body = notes(report).flatMap(([key, line]) =>
    wrap(line, 140).map((part, i) => [`note.${key}${i ? `.${i + 1}` : ""}`, part]),
  );
  const room = 41;
  for (const [i, [key, line]] of body.slice(0, body.length > room ? room - 1 : room).entries())
    p.write(key, [215, 101 + i * 4], line, { bold: !i || key.startsWith(`note.${HANDLE}`) });
  if (body.length > room)
    p.write(
      "note.more",
      [215, 101 + (room - 1) * 4],
      `${body.length - room + 1} more lines stand in the text that detail.mjs prints`,
    );
  p.line("foot", [7, 271], [PAGE.width - 7, 271], 0.35);
  p.write("foot.sheet", [12, 280], SHEET, { size: 6, bold: true });
  p.write("foot.door", [40, 277], `Door ${clip(id, 60)}, level ${level}. See door ${clip(id, 60)} on ${PLAN_SHEET}`, {
    size: 3.2,
    bold: true,
  });
  p.write("foot.revision", [40, 282], `Revision ${clip(plan.revision.id, 60)}, millimetres`);
  const files = [{ file: plan.revision.file, digest: plan.revision.digest }, ...parts.evidence];
  p.write(
    "foot.files",
    [40, 287],
    clip(files.map((f) => `${clip(f.file, 40)} ${f.digest.slice(0, 12)}`).join(", "), 270),
  );

  const root = {
    xmlns: "http://www.w3.org/2000/svg",
    width: `${PAGE.width}mm`,
    height: `${PAGE.height}mm`,
    viewBox: `0 0 ${PAGE.width} ${PAGE.height}`,
    "font-family": "Arial, Helvetica, sans-serif",
    "data-sheet": SHEET,
    "data-door": JSON.stringify([level, id]),
    "data-revision": plan.revision.id,
    "data-input": [plan.revision, ...parts.evidence].map((f) => f.digest).join(" "),
  };
  const head = Object.entries(root).map(([k, v]) => ` ${k}="${xml(v)}"`);
  return { ...report, svg: `<svg${head.join("")}>\n${p.items.join("\n")}\n</svg>` };
}

/** The elements of a sheet in the form this script draws, by key. Anything else in the file is a reason not to read it. */
function readSheet(svg) {
  if (typeof svg !== "string" || svg.length > MAX_SVG) fail(`The sheet is over ${MAX_SVG} characters`);
  const source = svg.replaceAll("\r\n", "\n").trim();
  const token = /<(\/?)(svg|line|rect|circle|polygon|polyline|text)((?: [\w:-]+="[^"<]*")*)(\/?)>([^<]*)/y;
  const items = new Map();
  let root;
  let open;
  const bad = (why) => ({ why });
  while (token.lastIndex < source.length) {
    const start = token.lastIndex;
    const hit = token.exec(source);
    if (!hit) return bad(`what stands at character ${start + 1} is not an element this script draws`);
    const [, closing, tag, said, closed, body] = hit;
    if (open !== undefined ? !closing || tag !== "text" : closing && tag !== "svg")
      return bad(`<${closing}${tag}> is out of place`);
    if (closing) {
      if (body.trim()) return bad("text stands outside the drawing's text elements");
      if (tag === "svg")
        return token.lastIndex === source.length && root ? { root, items } : bad("something follows the drawing");
      open = undefined;
      continue;
    }
    const attrs = {};
    for (const [, k, v] of said.matchAll(/ ([\w:-]+)="([^"]*)"/g)) {
      if (Object.hasOwn(attrs, k)) return bad(`an element says ${k} twice`);
      attrs[k] = v;
    }
    if (!root) {
      if (tag !== "svg" || closed || body.trim()) return bad("the file does not start with the drawing");
      root = attrs;
      continue;
    }
    if (!["line", "rect", "circle", "polygon", "polyline", "text"].includes(tag)) return bad(`it holds a <${tag}>`);
    if (tag === "text" ? closed : !closed || body.trim())
      return bad(`a <${tag}> is not closed as this script closes it`);
    const key = attrs["data-key"];
    if (key === undefined) return bad(`a <${tag}> carries no key`);
    if (items.has(key)) return bad(`two elements carry the key ${clip(key, 60)}`);
    items.set(key, { tag, attrs, body: tag === "text" ? body : "" });
    if (tag === "text") open = key;
  }
  return bad("the drawing is cut off");
}

/** Measure a sheet that comes back against the plan and the records held here. Each difference says what it is.
 *  `agrees` is about the sheet alone. `ok` also needs records with nothing to settle and the width that was asked for. */
export function checkDetail(sent, revision, evidence = [], options = {}) {
  const held = doorDetail(revision, evidence, options);
  const problems = [];
  const add = (code, key, detail) => problems.push({ code, key, detail });
  const done = () => {
    const agrees = !problems.length;
    const ok = agrees && !held.problems.length && isMet(held.asked);
    const found = { count: problems.length, problems: problems.slice(0, MAX_FOUND) };
    return { ok, agrees, ...found, asked: held.asked, to_settle: held.problems };
  };
  const got = readSheet(sent);
  if (got.why) {
    add("unreadable", null, got.why);
    return done();
  }
  const want = readSheet(held.svg);
  const was = (name) => clip(got.root[name] ?? "nothing", 80);
  if (got.root["data-sheet"] !== SHEET) add("other-sheet", null, `it is ${was("data-sheet")} and not ${SHEET}`);
  if (got.root["data-door"] !== want.root["data-door"]) {
    const whose = was("data-door").replaceAll("&quot;", '"');
    add("other-door", null, `it is for door ${whose} and ${clip(held.door, 60)} on level ${held.level} was asked for`);
    return done();
  }
  if (got.root["data-revision"] !== want.root["data-revision"])
    add("other-revision", null, `it is for revision ${was("data-revision")} and not ${clip(held.revision.id, 60)}`);
  if (got.root["data-input"] !== want.root["data-input"])
    add("other-input", null, "it was made from another plan or other records");
  const size = ["width", "height", "viewBox"];
  if (size.some((k) => got.root[k] !== want.root[k]))
    add(
      "wrong-scale",
      null,
      `the page is ${size.map(was).join(" by ")}, and the printed scales hold at ${size.map((k) => want.root[k]).join(" by ")} only`,
    );
  const rest = (root) =>
    JSON.stringify(
      Object.entries(root)
        .filter(([k]) => !k.startsWith("data-") && !size.includes(k))
        .sort(),
    );
  if (rest(got.root) !== rest(want.root))
    add("differs", null, "the drawing's own attributes are not the ones this script writes");

  // A dimension is read from its two extension lines, then from its figure. Both have to belong to the named faces.
  const handled = new Set();
  for (const d of held.dims) {
    const view = held.views[d.view];
    const key = `dim.${d.name}`;
    const where = (end) => {
      const item = got.items.get(`${key}.${end}`);
      const [p, q] = [1, 2].map((i) => Number(item?.attrs[`${view.along}${i}`]));
      // Square to the direction measured, or it marks no one position.
      if (item?.tag !== "line" || !Number.isFinite(p) || p !== q) return null;
      return (p - view.zero) * view.scale * (d.view === "levels" ? -1 : 1);
    };
    const on = (mm) => held.faces.filter((f) => f.view === d.view && Math.abs(f.at_mm - mm) < 0.01).map((f) => f.name);
    const ends = [where("a"), where("b")];
    const parts = ["a", "b", "text"].map((end) => `${key}.${end}`);
    if (parts.some((k) => !got.items.has(k)) || ends.includes(null)) {
      add("missing-dimension", key, `the ${d.value_mm} mm from ${d.from} to ${d.to} cannot be read from the sheet`);
      continue;
    }
    const apart = Math.abs(ends[1] - ends[0]);
    const read = round(apart);
    for (const [i, face] of [d.from, d.to].entries()) {
      if (on(ends[i]).includes(face)) continue;
      handled.add(parts[i]);
      const at = on(ends[i]).join(" and ") || "no face this sheet has";
      add(
        "wrong-face",
        key,
        `it runs to ${at} at ${round(ends[i])} mm and belongs on ${face}, so it reads ${read} mm and not ${d.value_mm} mm`,
      );
    }
    const printed = got.items.get(parts[2]).body;
    // Half of the last printed place, and what the drawing's own millionth of a millimetre comes to at this scale.
    const slack = 0.0005 + 2e-6 * view.scale;
    if (!/^\d+(\.\d+)?$/.test(printed) || Math.abs(Number(printed) - apart) > slack) {
      handled.add(parts[2]);
      add("wrong-number", key, `it prints ${clip(printed, 40)} and its lines stand ${read} mm apart`);
    }
  }
  const unfounded = new Set();
  for (const key of got.items.keys()) {
    const name = /^dim\.(\w+)\./.exec(key)?.[1];
    if (name === undefined || held.dims.some((d) => d.name === name)) continue;
    handled.add(key);
    if (unfounded.has(name)) continue;
    unfounded.add(name);
    const why = Object.hasOwn(held.readings, name) ? `: ${clip(held.readings[name].reason, 200)}` : "";
    add("no-basis", clip(`dim.${name}`, 60), `the records held here support no such dimension${why}`);
  }
  const same = (a, b) =>
    a.tag === b.tag &&
    a.body === b.body &&
    JSON.stringify(Object.entries(a.attrs).sort()) === JSON.stringify(Object.entries(b.attrs).sort());
  for (const [key, item] of want.items) {
    const other = got.items.get(key);
    if (!other) add("missing-item", key, "the sheet has lost it");
    else if (!handled.has(key) && !same(item, other)) {
      const code = key.startsWith("scale.")
        ? "wrong-scale"
        : key === "label.floor.reference"
          ? "wrong-level"
          : "differs";
      const said = item.tag === "text" && item.body !== other.body;
      add(
        code,
        key,
        said
          ? `it says ${clip(other.body, 80)} and not ${clip(item.body, 80)}`
          : "it is drawn in another place or another way",
      );
    }
  }
  for (const key of got.items.keys())
    if (!want.items.has(key) && !handled.has(key)) add("extra-item", clip(key, 60), "this script does not draw it");
  // What is drawn last covers the rest.
  const shared = (a, b) => JSON.stringify([...a.keys()].filter((k) => b.has(k)));
  if (shared(got.items, want.items) !== shared(want.items, got.items))
    add("differs", null, "the elements stand in another order, so one can cover another");
  return done();
}

export function toText(report) {
  const lines = [
    `${report.sheet}, door ${clip(report.door, 60)}, level ${report.level}, revision ${clip(report.revision.id, 60)}`,
    `See door ${clip(report.door, 60)} on ${report.plan_sheet}`,
    `Section 1:${report.views.section.scale}`,
    "",
    "Dimensions on the sheet",
    ...report.dims.map(
      (d) =>
        `  ${d.name.replace(/_mm$/, "").padEnd(14)} ${d.value_mm} mm, ${d.from} to ${d.to}${assumedWord(d.assumed)}`,
    ),
    "",
    ...notes(report).map(([, line]) => line),
  ];
  return lines.join("\n");
}

const USAGE = `Usage: node detail.mjs [A|B|C] [--door id] [--handle-min mm] [--svg | --json | --check sheet.svg]
       node detail.mjs plan.arch [records.jsonl ...] --door id [--level n] [--revision name]
         [--handle-min mm] [--svg | --json | --check sheet.svg]`;
const OPTIONS = {
  "--json": "flag",
  "--svg": "flag",
  "--check": "one",
  "--door": "one",
  "--level": "one",
  "--revision": "one",
  "--handle-min": "one",
};

/** The example by its letter, or a door of your own plan. Code 1 means there is something to settle, that the
 *  width asked for at the handle is not shown, or that the sheet sent back differs. */
export function main(args) {
  const { files, options } = commandLine(args, OPTIONS, USAGE);
  const [name = "B", ...rest] = files;
  if (["--json", "--svg", "--check"].filter((key) => options[key] !== undefined).length > 1) fail(USAGE);
  const number = (key) => {
    if (options[key] === undefined) return undefined;
    return /^\d+(\.\d+)?$/.test(options[key]) ? Number(options[key]) : fail(USAGE);
  };
  let inputs;
  let door = options["--door"];
  if (/\.arch$/i.test(name)) {
    if (door === undefined) fail(USAGE);
    inputs = [planFile(name, options["--revision"]), recordFiles(rest)];
  } else if (rest.length || options["--revision"] !== undefined || !Object.hasOwn(revisions, name)) fail(USAGE);
  else {
    door ??= "inside";
    // The records were made for B and C.
    inputs = [revisions[name], name === "A" ? [] : exampleEvidence()];
  }
  const level = number("--level");
  const least = number("--handle-min");
  const choice = {
    door,
    ...(level === undefined ? {} : { level }),
    ...(least === undefined ? {} : { handle_min_mm: least }),
  };
  if (options["--check"] !== undefined) {
    const { ok, agrees, count, problems, asked, to_settle } = checkDetail(
      readText(options["--check"], MAX_SVG),
      ...inputs,
      choice,
    );
    const lines = agrees ? ["The sheet agrees with the plan and the records."] : [];
    if (asked) lines.push(askedLine(asked));
    lines.push(...settleLines(to_settle));
    const found = problems.map((p) => `${p.code}: ${p.key ? `${p.key}, ` : ""}${p.detail}`);
    if (count > problems.length) found.push(`${count - problems.length} more`);
    return { output: [...lines, ...found].join("\n"), code: ok ? 0 : 1 };
  }
  const { svg, ...report } = doorDetail(...inputs, choice);
  const output = options["--svg"] ? svg : options["--json"] ? JSON.stringify(report, null, 2) : toText(report);
  return { output, code: report.problems.length || !isMet(report.asked) ? 1 : 0 };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runCommand(main);
