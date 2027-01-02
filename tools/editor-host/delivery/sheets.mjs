// AF132. Plan A101, detail D201, quantities Q301 and revision sheet R401 of one draft as one four-page PDF, with
// references from object to object that also read on paper. Writes only the file that --pdf names, and only a new one.
import { createHash } from "node:crypto";
import { readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { compile, describe, doorSwing, toPdf } from "@chanmeng666/archlang";
import { digest } from "../handoff.mjs";
import { doorDetail } from "./detail.mjs";
import {
  commandLine,
  fail,
  isObject,
  onlyKeys,
  planFile,
  readPlan,
  readRecords,
  readText,
  recordFiles,
  round,
  runCommand,
  text,
} from "./evidence.mjs";
import { exampleEvidence } from "./parts.mjs";
import { quantityTable } from "./quantities.mjs";
import { briefOf, exampleInputs, NOT_COMPARED, revisionTable } from "./revision.mjs";

const FORMAT = "delivery-sheets/1";
const REVISIONS = "R401";
const PAPER = { width: 420, height: 297 };
/** PDF points in a millimetre. */
const PT = 72 / 25.4;
/** Where the plan goes, in millimetres from the sheet's top left, and the scales tried in turn. */
const VIEWPORT = { x: 9, y: 9, w: 300, h: 250 };
const SCALES = [100, 200, 500, 1000];
const INSET = { x: 314, y: 200, w: 94, h: 52 };
/** The lowest line a table or the index may reach. */
const LOW = 268;
/** A reference to an object on the plan shows this much round it, so the object is the middle of the view. */
const ROUND = 25;
const MAX_IMAGE = 4 * 1024 * 1024;
const MAX_PIXELS = 16e6;
/** More than this in one cell or note is over a page anyway. */
const MAX_CELL = 20_000;
/** What a sheet's number may look like, so that it fits its corner and the index. */
const SHEET_NO = /^[A-Z]{1,2}-?\d{1,4}$/;
const MAX_TAGS = 60;
const INK = "#111111";
const LINK = "#075880";
const MARK = "#a3330a";
const TITLES = { plan: "Plan", detail: "Detail of one door", quantities: "Quantities", revisions: "Revision sheet" };
/** Problems of R401 whose row already shows what is wrong. */
const TOLD = ["change-not-asked", "new-warning"];
const DOORWAYS = ["door", "opening", "wall"];

const few = (list) =>
  list.length > 8 ? `${list.slice(0, 8).join(", ")} and ${list.length - 8} more` : list.join(", ");
const clean = (value) => String(value).replace(/\p{C}/gu, "\uFFFD");
/** For messages. What stands on a sheet is written in full, or its cut is a problem of its own. */
const short = (value, max = 200) => {
  const all = [...clean(value)];
  return all.length > max ? `${all.slice(0, max - 1).join("")}…` : all.join("");
};
const objectKey = (o) => `${o.level}.${o.kind}.${o.id}`;
const overlap = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const around = (points, pad = 0) => {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const [x, y] of points) [x0, y0, x1, y1] = [Math.min(x0, x), Math.min(y0, y), Math.max(x1, x), Math.max(y1, y)];
  return { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad };
};

/** What the four sheets say, before any page exists. Everything comes from one pair of drafts and one brief. */
function gather(inputs) {
  onlyKeys(inputs, ["now", "was", "brief", "record", "parts"], "The inputs");
  const { parts = [], ...given } = inputs;
  const revisions = revisionTable(given);
  const { now, was } = given;
  const draft = ({ file, source }, id) => ({ id, file, source });
  const revision = draft(now, revisions.revision.id);
  const parent = draft(was, revisions.parent.id);
  const plan = readPlan(revision);
  if (plan.storeys.length > 1) fail(`The plan has ${plan.storeys.length} storeys, and these four sheets hold one`);

  // The brief says which sheet shows what. The revision sheet is not in it, since it is made from it.
  const listed = given.brief.value.sheets ?? [];
  const only = (what, found) =>
    found.length === 1
      ? found[0]
      : fail(`The brief must name one sheet that shows ${what}, and it names ${found.length}`);
  const planSheet = only(
    "the plan",
    listed.filter((s) => s.shows === "plan"),
  );
  const tableSheet = only(
    "the quantities",
    listed.filter((s) => s.shows === "quantities"),
  );
  const detailSheet = only(
    "one door",
    listed.filter((s) => Array.isArray(s.shows)),
  );
  if (detailSheet.shows.length !== 1) fail(`Sheet ${short(detailSheet.no, 40)} must show one door, by its id`);
  const [{ object: door, level }] = detailSheet.shows;
  const detail = doorDetail(revision, parts, { door, ...(level === undefined ? {} : { level }) });
  const numbers = {
    plan: planSheet.no,
    detail: detailSheet.no,
    quantities: tableSheet.no,
    revisions: REVISIONS,
  };
  for (const no of Object.values(numbers))
    if (!SHEET_NO.test(no))
      fail(
        `Sheet ${short(JSON.stringify(no), 40)} needs a number of one or two capitals and up to four digits, like Q301`,
      );
  if (new Set(Object.values(numbers)).size !== 4)
    fail(`Two sheets would carry one number: ${Object.values(numbers).join(", ")}`);
  if (numbers.detail !== detail.sheet || numbers.plan !== detail.plan_sheet)
    fail(`The detail is drawn as ${detail.sheet} and refers to ${detail.plan_sheet}. Number the sheets that way`);

  const quantities = quantityTable(revision, now.evidence ?? [], { revision: parent, evidence: was.evidence ?? [] });
  return { revisions, revision, parent, plan, detail, quantities, numbers };
}

/** The objects a reference can lead to on the plan, each with its place in the model. */
function planObjects(data) {
  const [{ level, ir }] = data.plan.storeys;
  const facts = describe(data.plan.source);
  const objects = [];
  for (const r of facts.rooms) objects.push({ level, kind: "room", id: r.id, polygon: r.floor_polygon ?? null });
  for (const e of ir.elements) {
    if (!["door", "window", "opening"].includes(e.kind) || !e.at) continue;
    const { a, b, arc, thickness = 0 } = e.host ?? {};
    const long = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    const [ux, uy] = long && !arc ? [(b.x - a.x) / long, (b.y - a.y) / long] : [0, 0];
    const [l, t] = [e.width / 2, thickness / 2];
    const corners =
      long && !arc
        ? [
            [l, t],
            [l, -t],
            [-l, t],
            [-l, -t],
          ].map(([p, q]) => [e.at.x + ux * p - uy * q, e.at.y + uy * p + ux * q])
        : [
            [e.at.x - l, e.at.y - l],
            [e.at.x + l, e.at.y + l],
          ];
    objects.push({ level, kind: e.kind, id: e.id, corners, swing: e.kind === "door" ? doorSwing(e) : null });
  }
  for (const w of ir.walls)
    objects.push({ level, kind: "wall", id: w.id, line: w.points, closed: w.closed, t: w.thickness });
  return objects;
}

/** Which row, view or object refers to which. Every reference runs both ways. */
function relate(data) {
  const { numbers, detail, quantities, revisions } = data;
  const objects = planObjects(data);
  const byId = new Map();
  for (const o of objects) {
    const key = `${o.level} ${o.id}`;
    byId.set(key, [...(byId.get(key) ?? []), o]);
  }
  const onPlan = (level, id, kinds) => {
    const found = (byId.get(`${level} ${id}`) ?? []).filter((o) => !kinds || kinds.includes(o.kind));
    if (found.length > 1)
      fail(`${short(id, 60)} names ${found.length} objects on level ${level}: ${few(found.map((o) => o.kind))}`);
    return found[0];
  };
  const places = new Map();
  const refs = new Map();
  const place = (sheet, key, more) => {
    const name = JSON.stringify([sheet, key]);
    if (places.has(name)) fail(`Sheet ${sheet} would have two places called ${short(key, 80)}`);
    places.set(name, { sheet, key, ...more });
    refs.set(name, []);
    return name;
  };
  const drawn = new Map();
  const put = (o) => {
    const key = objectKey(o);
    if (!drawn.has(key)) drawn.set(key, place(numbers.plan, key, { label: o.id, object: o }));
    return drawn.get(key);
  };
  const join = (a, b) => {
    if (refs.get(a).includes(b)) return;
    refs.get(a).push(b);
    refs.get(b).push(a);
  };

  const here = { level: detail.level, kind: "door", id: detail.door };
  const view = place(numbers.detail, `section.${objectKey(here)}`, { label: "section 1", object: here });
  // The door that is detailed comes first: it is the way in from the plan.
  join(put(onPlan(here.level, here.id, ["door"])), view);

  const rows = new Map();
  for (const r of quantities.rows) {
    const at = place(numbers.quantities, r.no, { label: r.no, row: r.no });
    rows.set(r.no, at);
    const kinds = { net: ["room"], centreline: ["room"], doors: ["door"], windows: ["window"], panes: ["window"] };
    const both = r.section === "doorway" ? DOORWAYS : kinds[r.section];
    if (!both) continue;
    const ids = r.section === "doorway" || r.section === "panes" ? r.objects.slice(0, 1) : r.objects;
    // A pair of leaves is one doorway with two doors.
    if (r.section === "doorway" && onPlan(r.level, r.objects[1], ["door"])) ids.push(r.objects[1]);
    for (const id of ids) {
      const o = onPlan(r.level, id, both);
      if (o) join(at, put(o));
      if (r.section === "doorway" && o && objectKey(o) === objectKey(here)) join(at, view);
    }
  }
  const noted = (r, ids, kinds) => {
    const at = place(numbers.revisions, r.no, { label: r.no, row: r.no });
    for (const id of ids) {
      const o = onPlan(r.level ?? here.level, id, kinds);
      if (!o) continue;
      join(at, put(o));
      if (objectKey(o) === objectKey(here)) join(at, view);
    }
    return at;
  };
  for (const r of revisions.changes) noted(r, r.level === null ? [] : [r.object], [r.kind]);
  for (const r of revisions.unpaired) noted(r, []);
  for (const r of revisions.quantities) join(noted(r, []), rows.get(r.row));
  for (const r of revisions.keep) noted(r, [r.object]);
  for (const r of revisions.warnings)
    noted(
      r,
      r.objects.filter((id) => (byId.get(`${r.level ?? here.level} ${id}`) ?? []).length),
    );
  for (const r of revisions.checks) noted(r, []);
  // A name for each place that no page order changes. Readers look these up in byte order, and the writer sorts them by
  // the alphabet. Plain digits stand before every sheet number in both.
  for (const [i, name] of [...places.keys()].sort().entries()) places.get(name).dest = String(i + 1).padStart(6, "0");
  return { places, refs, view };
}

/** The elements of D201 as detail.mjs writes them. Its frame and foot stay behind: each sheet here has the same one. */
function detailItems(svg) {
  const plain = (s) =>
    s.replaceAll("&quot;", '"').replaceAll("&gt;", ">").replaceAll("&lt;", "<").replaceAll("&amp;", "&");
  const items = [];
  for (const line of svg.split("\n").slice(1, -1)) {
    const hit = /^<([a-z]+)((?: [\w:-]+="[^"]*")+)(?:\/>|>([^<]*)<\/text>)$/.exec(line);
    if (!hit) fail("The detail is not in the form this script reads");
    const a = Object.fromEntries([...hit[2].matchAll(/ ([\w:-]+)="([^"]*)"/g)].map(([, k, v]) => [k, plain(v)]));
    if (!/^(page|border|foot(\..*)?)$/.test(a["data-key"])) items.push({ tag: hit[1], a, body: plain(hit[3] ?? "") });
  }
  return items;
}

/** One page being drawn, in millimetres from its top left corner. */
function sheetPen(doc, missing) {
  const has = new Map();
  const check = (s) => {
    for (const c of s) {
      if (!has.has(c)) has.set(c, doc._font.font.hasGlyphForCodePoint(c.codePointAt(0)));
      if (!has.get(c)) missing.add(c);
    }
  };
  const width = (s, size) => doc.fontSize(size).widthOfString(s);
  const write = (x, y, body, { size = 2.4, anchor = "start", bold = false, color = INK, turn = 0 } = {}) => {
    check(body);
    const w = width(body, size);
    doc.save();
    if (turn) doc.rotate(turn, { origin: [x, y] });
    doc.fillColor(color);
    if (bold) doc.strokeColor(color).lineWidth(size * 0.035);
    const left = anchor === "middle" ? x - w / 2 : anchor === "end" ? x - w : x;
    doc.text(body, left, y, { lineBreak: false, baseline: "alphabetic", fill: true, stroke: bold });
    doc.restore();
    return w;
  };
  const line = (x1, y1, x2, y2, w = 0.18, color = INK) =>
    doc.lineWidth(w).strokeColor(color).moveTo(x1, y1).lineTo(x2, y2).stroke();
  const box = (r, w = 0.18, color = INK) => doc.lineWidth(w).strokeColor(color).rect(r.x, r.y, r.w, r.h).stroke();
  /** Cut to a width, with the cut shown. */
  const fit = (body, room, size) => {
    const all = [...body];
    if (width(body, size) <= room) return body;
    let [low, high] = [0, all.length];
    while (high - low > 1) {
      const middle = (low + high) >> 1;
      if (width(`${all.slice(0, middle).join("")}…`, size) <= room) low = middle;
      else high = middle;
    }
    return `${all.slice(0, low).join("")}…`;
  };
  /** Words, or whole references, in lines of at most `room`. A word that is too long goes on in the next line. */
  const flow = (runs, room, size) => {
    const lines = [[]];
    let at = 0;
    const gap = width("n n", size) - 2 * width("n", size);
    for (const run of runs) {
      let left = run.text;
      while (left) {
        const rest = left;
        // No line holds a thousand characters, so a very long word is not measured whole for each line.
        if (left.length > 1000) left = left.slice(0, 1000).replace(/[\uD800-\uDBFF]$/, "");
        let w = width(left, size);
        if (at && at + w > room) {
          lines.push([]);
          at = 0;
        }
        let part = left;
        if (w > room) {
          const all = [...left];
          let n = 1;
          while (n < all.length && width(all.slice(0, n + 1).join(""), size) <= room) n++;
          part = all.slice(0, n).join("");
          w = width(part, size);
        }
        lines.at(-1).push({ ...run, text: part, x: at, w });
        at += w + (run.to ? 1.2 : gap);
        left = rest.slice(part.length);
      }
    }
    return lines;
  };
  return { doc, width, write, line, box, fit, flow };
}
const words = (body, more = {}) => {
  const all = clean(body);
  if (all.length > MAX_CELL) fail(`${short(all, 60)} needs more than one page, and this set has four`);
  return all
    .split(" ")
    .filter(Boolean)
    .map((w) => ({ text: w, ...more }));
};

/** The font is the compiler's own. The larger one is taken only when a name needs it. */
async function faces() {
  const open = (path) => {
    try {
      return readFileSync(path);
    } catch {
      return null;
    }
  };
  const latin = open(new URL("../../../assets/fonts/Roboto-Regular.ttf", import.meta.url));
  if (!latin) fail("The compiler's font assets/fonts/Roboto-Regular.ttf is not there");
  return [
    latin,
    async () => {
      try {
        return open((await import("@chanmeng666/archlang-font-cjk")).fontPath);
      } catch {
        return null;
      }
    },
  ];
}

const CRC = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n >>> 0;
});
function crc(bytes) {
  let n = 0xffffffff;
  for (const b of bytes) n = CRC[(n ^ b) & 255] ^ (n >>> 8);
  return ~n >>> 0;
}
const CHANNELS = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

/**
 * Read a PNG to the last pixel before the PDF writer sees it, which trusts the file: it copies broken pixels as they
 * are, and unpacks others later, where nobody can catch what it throws. Only the parts checked here go on to it.
 */
function picture(png, what) {
  const bad = (why) => fail(`${what} cannot be used: ${why}`);
  const sign = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!png.subarray(0, 8).equals(sign)) fail(`${what} is not a PNG`);
  const kept = [sign];
  const data = [];
  let [head, palette, clear, ended] = [null, 0, false, false];
  for (let at = 8; !ended; ) {
    if (at + 12 > png.length) bad("the file ends too early");
    const size = png.readUInt32BE(at);
    const end = at + 12 + size;
    if (end > png.length) bad("the file ends too early");
    const type = png.toString("latin1", at + 4, at + 8);
    const body = png.subarray(at + 8, end - 4);
    if (crc(png.subarray(at + 4, end - 4)) !== png.readUInt32BE(end - 4)) bad(`its ${short(type, 8)} part is damaged`);
    if (!head) {
      if (type !== "IHDR" || size !== 13) bad("it does not begin with its size");
      head = { w: body.readUInt32BE(0), h: body.readUInt32BE(4), depth: body[8], kind: body[9] };
      if (!head.w || !head.h || head.w * head.h > MAX_PIXELS) bad(`it must have 1 to ${MAX_PIXELS} pixels`);
      if (head.depth !== 8 || !CHANNELS[head.kind] || body[10] || body[11] || body[12])
        bad("save it with 8 bits for each colour and without interlacing");
    } else if (type === "PLTE") {
      if (palette || data.length || !size || size % 3 || size > 768) bad("its colour table is broken");
      palette = size / 3;
    } else if (type === "tRNS") {
      if (head.kind !== 3 || clear || data.length || size > palette) bad("its transparency is of a kind not read here");
      clear = true;
    } else if (type === "IDAT") data.push(body);
    else if (type === "IEND") ended = true;
    else if (type[0] < "a") bad(`its ${short(type, 8)} part is not known here`);
    if (["IHDR", "IDAT", "IEND", "tRNS"].includes(type) || (type === "PLTE" && head.kind === 3))
      kept.push(png.subarray(at, end));
    at = end;
  }
  if (head.kind === 3 && !palette) bad("its colour table is broken");
  const row = 1 + head.w * CHANNELS[head.kind];
  const packed = Buffer.concat(data);
  let pixels;
  let used;
  try {
    // One byte of room over what the size needs, so that a file which unpacks to more stops there.
    const out = inflateSync(packed, { maxOutputLength: row * head.h + 1, info: true });
    pixels = out.buffer;
    used = out.engine.bytesWritten;
  } catch {
    bad("its pixels do not unpack to its size");
  }
  if (pixels.length !== row * head.h || used !== packed.length) bad("its pixels do not unpack to its size");
  for (let at = 0; at < pixels.length; at += row) if (pixels[at] > 4) bad("its pixels are broken");
  return { bytes: Buffer.concat(kept), w: head.w, h: head.h };
}

function readInset(inset, now) {
  if (inset === undefined) return null;
  const what = "The inset";
  onlyKeys(inset, ["source_hash", "png", "projection", "view", "shows", "missing", "assumes"], what);
  const said = {};
  for (const key of ["projection", "view", "shows", "missing", "assumes"])
    said[key] = text(inset[key], `${what}'s ${key}`);
  const { png } = inset;
  if (!(png instanceof Uint8Array) || png.length > MAX_IMAGE)
    fail(`${what} must be a PNG of at most ${MAX_IMAGE} bytes`);
  const { bytes, w, h } = picture(Buffer.from(png), what);
  return { ...said, source_hash: String(inset.source_hash), bytes, w, h, same: inset.source_hash === now };
}

/** Draw the plan with the compiler's own PDF writer, on the page that is open. Its scale is the sheet's. */
async function drawPlan(PDFDocument, doc, font, data, missing, notes) {
  const { scene, diagnostics } = compile(data.revision.source);
  if (!scene) fail(`Revision ${short(data.revision.id, 60)} does not compile: ${diagnostics[0]?.code ?? "no drawing"}`);
  const own = scene.sheet
    ? scene.sheet.denom
    : scene.scale
      ? Number(/^1:(\d+(?:\.\d+)?)$/.exec(scene.scale)?.[1])
      : null;
  // A plan that prints its own scale is drawn at that one, or its title block would be wrong here.
  const scale = (own === null ? SCALES : [own]).find(
    (s) => scene.width / s <= VIEWPORT.w + 1e-6 && scene.height / s <= VIEWPORT.h + 1e-6,
  );
  if (!scale)
    fail(
      `The plan does not fit ${VIEWPORT.w} × ${VIEWPORT.h} mm at ${own === null ? `1:${SCALES.at(-1)}` : `its own scale of ${short(scene.scale ?? `1:${own}`, 20)}`}`,
    );
  const left = VIEWPORT.x + (VIEWPORT.w - scene.width / scale) / 2;
  const top = VIEWPORT.y + (VIEWPORT.h - scene.height / scale) / 2;
  const page = scene.sheet?.page;
  const zero = [
    page ? page.x : scene.bounds.minX - scene.chrome.margin.left,
    page ? page.y : scene.bounds.minY - scene.chrome.margin.top,
  ];
  const at = (x, y) => [left + (x - zero[0]) / scale, top + (y - zero[1]) / scale];

  // Without a sheet of its own the plan's title block says "not to scale". On this one it is, so its last row says so.
  const block = scene.chrome.titleBlock;
  const titled = block && scene.scale && !scene.sheet;
  const rows = titled ? [...block.rows.slice(0, -1), { ...block.rows.at(-1), v: `1:${scale}` }] : null;
  const picture = titled ? { ...scene, chrome: { ...scene.chrome, titleBlock: { ...block, rows } } } : scene;

  const before = new Set(Object.keys(doc));
  const held = { on: doc.on, end: doc.end };
  const handlers = {};
  doc.save();
  doc.rect(VIEWPORT.x, VIEWPORT.y, VIEWPORT.w, VIEWPORT.h).clip();
  // toPdf() makes a document of its own class. Here it is handed the page that is open, and "end" ends only the plan.
  function OpenPage({ size }) {
    // The scale is written in two steps, since the writer keeps six decimals of each.
    const factor = scene.width / scale / size[0];
    doc
      .translate(left, top)
      .scale(0.001)
      .scale(factor * 1000);
    return doc;
  }
  OpenPage.prototype = PDFDocument.prototype;
  doc.on = (event, handler) => {
    handlers[event] = handler;
    return doc;
  };
  doc.end = () => handlers.end();
  try {
    await toPdf(picture, {
      host: { PDFDocument: OpenPage, font },
      onDiagnostic: (d) => {
        if (d.code === "W_GLYPH_UNSUPPORTED" || d.code === "W_CJK_FONT_MISSING") missing.add(d.message);
        else notes.push({ code: d.code, detail: d.message });
      },
    });
  } finally {
    // What the plan's writer changed on the document goes with it.
    for (const key of Object.keys(doc)) if (!before.has(key) && typeof doc[key] === "function") delete doc[key];
    doc.on = held.on;
    doc.end = held.end;
  }
  doc.restore();
  return { scene, scale, at, crop: VIEWPORT, size: { w: scene.width / scale, h: scene.height / scale } };
}

/** What a name on the plan has to keep clear of: words, walls, leaves. */
function occupied(plan, objects, width) {
  const boxes = [];
  for (const { prim } of plan.scene.nodes) {
    if (prim.t !== "text") continue;
    const [x, y] = plan.at(prim.at.x, prim.at.y);
    const h = prim.size / plan.scale;
    const turn = ((prim.rotate ?? 0) * Math.PI) / 180;
    const { lines, pitch } = prim.block ?? { lines: [prim.value], pitch: 0 };
    for (const [i, body] of lines.entries()) {
      const w = width(body, h);
      const left = prim.anchor === "middle" ? -w / 2 : prim.anchor === "end" ? -w : 0;
      const down = ((i - (lines.length - 1) / 2) * pitch) / plan.scale;
      boxes.push(
        around(
          [left, left + w].flatMap((p) =>
            [down - 0.8 * h, down + 0.8 * h].map((q) => [
              x + p * Math.cos(turn) - q * Math.sin(turn),
              y + p * Math.sin(turn) + q * Math.cos(turn),
            ]),
          ),
        ),
      );
    }
  }
  for (const o of objects) {
    if (o.swing) {
      const { hinge, leafEnd } = o.swing;
      boxes.push(
        around([plan.at(hinge.x, hinge.y), plan.at(leafEnd.x, leafEnd.y), ...o.corners.map((p) => plan.at(...p))]),
      );
    }
    if (!o.line) continue;
    const ends = o.closed ? [...o.line, o.line[0]] : o.line;
    for (let i = 1; i < ends.length; i++) {
      const [a, b] = [plan.at(ends[i - 1].x, ends[i - 1].y), plan.at(ends[i].x, ends[i].y)];
      const pad = o.t / plan.scale / 2 + 0.4;
      const straight = Math.abs(a[0] - b[0]) < 1e-6 || Math.abs(a[1] - b[1]) < 1e-6;
      const steps = straight ? 1 : Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2);
      const on = (k) => [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps];
      for (let k = 0; k < steps; k++) boxes.push(around([on(k), on(k + 1)], pad));
    }
  }
  return boxes;
}

const inside = ([x, y], ring) => {
  let odd = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [[x1, y1], [x2, y2]] = [ring[i], ring[j]];
    if (y1 > y !== y2 > y && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1) odd = !odd;
  }
  return odd;
};

/** Where an object stands on the page: its frame, and a free place beside it for its name. */
function placeTag(o, plan, size, taken) {
  const free = (b) =>
    b.x >= VIEWPORT.x &&
    b.y >= VIEWPORT.y &&
    b.x + b.w <= VIEWPORT.x + VIEWPORT.w &&
    b.y + b.h <= VIEWPORT.y + VIEWPORT.h &&
    !taken.some((t) => overlap(t, b));
  const none = () => fail(`There is no room on the plan to write ${short(o.id, 60)} beside it`);
  if (o.kind === "room") {
    if (!o.polygon) none();
    const ring = o.polygon.map((p) => plan.at(p.x, p.y));
    const all = around(ring);
    // A name belongs in the room's own floor, so every corner and the middle of it are tried against the outline.
    for (let y = all.y + 1; y + size.h < all.y + all.h; y += 2)
      for (let x = all.x + 1; x + size.w < all.x + all.w; x += 3) {
        const b = { x, y, ...size };
        const marks = [0, 0.5, 1].flatMap((p) => [0, 0.5, 1].map((q) => [x + p * b.w, y + q * b.h]));
        if (marks.every((m) => inside(m, ring)) && free(b)) return { frame: b, tag: b };
      }
    return none();
  }
  let frame;
  if (o.line) {
    const ends = o.closed ? [...o.line, o.line[0]] : o.line;
    let best = [ends[0], ends[0], -1];
    for (let i = 1; i < ends.length; i++) {
      const long = Math.hypot(ends[i].x - ends[i - 1].x, ends[i].y - ends[i - 1].y);
      if (long > best[2]) best = [ends[i - 1], ends[i], long];
    }
    const spots = [0.25, 0.75, 0.12, 0.88, 0.5].map((k) =>
      around(
        [plan.at(best[0].x + (best[1].x - best[0].x) * k, best[0].y + (best[1].y - best[0].y) * k)],
        o.t / plan.scale / 2 + 0.6,
      ),
    );
    frame = spots.find((s) => !o.near.some((n) => overlap(n, s))) ?? none();
  } else
    frame = around(
      o.corners.map((p) => plan.at(...p)),
      0.6,
    );
  const [cx, cy] = [frame.x + frame.w / 2, frame.y + frame.h / 2];
  for (const d of [1.2, 4, 8, 12, 17, 23, 30])
    for (const slide of [0, -6, 6, -12, 12])
      for (const [x, y] of [
        [frame.x + frame.w + d, cy - size.h / 2 + slide],
        [frame.x - d - size.w, cy - size.h / 2 + slide],
        [cx - size.w / 2 + slide, frame.y + frame.h + d],
        [cx - size.w / 2 + slide, frame.y - d - size.h],
      ])
        if (free({ x, y, ...size })) return { frame, tag: { x, y, ...size } };
  return none();
}

/** Write the PDF with one font. What the font lacks comes back in `missing`. */
async function write(PDFDocument, font, data, graph, choice) {
  const { numbers, revisions, revision, parent, detail, quantities } = data;
  const { order, links, inset } = choice;
  const kinds = new Map(Object.entries(numbers).map(([kind, no]) => [no, kind]));
  const doc = new PDFDocument({
    pdfVersion: "1.4",
    size: [PAPER.width * PT, PAPER.height * PT],
    margin: 0,
    font: null,
    autoFirstPage: false,
    // The one thing in the file that would otherwise change from run to run, as in the compiler's own writer.
    info: { CreationDate: new Date(0), Title: clean(`${data.project}, revision ${revision.id}`) },
  });
  const chunks = [];
  const done = new Promise((ok, no) => {
    doc.on("data", (c) => chunks.push(c));
    doc.on("end", () => ok());
    doc.on("error", no);
  });
  doc.registerFont("Roboto", font).font("Roboto");
  const missing = new Set();
  const notes = [];
  const p = sheetPen(doc, missing);
  const sheets = [];
  const made = [];
  let sheet;

  const pageOf = (no) => order.indexOf(no) + 1;
  const goal = (name) => graph.places.get(name);
  const labelOf = (name) => `${goal(name).sheet} ${clean(goal(name).label)}`;
  const refsOf = (name) => graph.refs.get(name).map((to) => ({ text: labelOf(to), to }));
  const hot = (from, to, r) => {
    made.push({ from, to, page: sheet.page, rect: r });
    if (links) doc.goTo(r.x, r.y, r.w, r.h, goal(to).dest);
  };
  const aim = (name, frame, round_ = 0) => {
    const view = { x: frame.x - round_, y: frame.y - round_, w: frame.w + 2 * round_, h: frame.h + 2 * round_ };
    const up = (y) => (PAPER.height - y) * PT;
    if (links)
      doc.addNamedDestination(
        goal(name).dest,
        "FitR",
        view.x * PT,
        up(view.y + view.h),
        (view.x + view.w) * PT,
        up(view.y),
      );
    sheet.places.push({ key: goal(name).key, dest: links ? goal(name).dest : null, frame_mm: frame, view_mm: view });
    goal(name).aimed = true;
  };
  /** Lines from flow(). A reference is a link of its own on every line it takes. */
  const put = (lines, x, y, size, lead, from) => {
    for (const [i, runs] of lines.entries()) {
      const base = y + i * lead;
      // Words that follow each other are written as one, so that the row can be read and searched as text.
      for (let n = 0; n < runs.length; ) {
        const run = runs[n++];
        let body = run.text;
        while (!run.to && n < runs.length && !runs[n].to && runs[n].bold === run.bold) body += ` ${runs[n++].text}`;
        p.write(x + run.x, base, body, { size, color: run.to ? LINK : INK, bold: run.bold });
        if (run.to) hot(from, run.to, { x: x + run.x - 0.3, y: base - size * 0.95, w: run.w + 0.6, h: size * 1.3 });
      }
    }
    return y + lines.length * lead;
  };
  const full = (what) => fail(`${what} need more than one page, and this set has four`);

  const drawFoot = (no, scales) => {
    p.box({ x: 7, y: 7, w: PAPER.width - 14, h: PAPER.height - 14 }, 0.5);
    p.line(7, 271, PAPER.width - 7, 271, 0.35);
    p.write(12, 281, no, { size: 6, bold: true });
    p.write(12, 287, `Page ${pageOf(no)} of ${order.length}`);
    const files = [revision, ...quantities.evidence, ...detail.evidence].map(
      (f) => `${f.file} ${(f.digest ?? digest(f.source)).slice(0, 12)}`,
    );
    // D201 has its references to the right of these lines.
    const room = kinds.get(no) === "detail" ? 170 : 280;
    const say = (y, body, more = {}) => {
      const all = clean(body);
      const line = p.fit(all.slice(0, 1000), room, more.size ?? 2.4);
      if (line !== all)
        notes.push({ sheet: no, code: "foot-cut", detail: `its foot has no room for all of "${line}"` });
      p.write(40, y, line, more);
    };
    say(
      276,
      TITLES[kinds.get(no)] + (kinds.get(no) === "detail" ? `: door ${detail.door}, level ${detail.level}` : ""),
      {
        size: 3.2,
        bold: true,
      },
    );
    say(280.2, `Project: ${data.project}`);
    say(284, `Revision ${revision.id}, made from ${parent.id}. Millimetres. ${scales}`);
    say(287.8, [...new Set(files)].join(", "), { size: 2 });
    p.line(324, 271, 324, 290, 0.18);
    for (const [i, other] of order.entries()) {
      const y = 275.2 + i * 4.2;
      const w = p.write(328, y, `${other}  ${TITLES[kinds.get(other)]}, page ${i + 1}`, {
        size: 2.6,
        bold: other === no,
        color: other === no ? INK : LINK,
      });
      if (links && other !== no) doc.goTo(327.5, y - 2.8, w + 1, 3.8, other);
      if (other !== no) sheet.index.push({ to: other, rect: { x: 327.5, y: y - 2.8, w: w + 1, h: 3.8 } });
    }
  };

  /** A table whose rows are places of their own. */
  const table = (no, head, columns, rows, y) => {
    const size = 2.2;
    const lead = 2.95;
    const x0 = 11;
    let x = x0;
    const at = columns.map((c) => {
      const from = x;
      x += c.w;
      return from;
    });
    y = put(p.flow(words(head, { bold: true }), 396, 3.6), x0, y, 3.6, 4.6) + 0.9;
    for (const [i, c] of columns.entries()) p.write(at[i], y, c.name, { bold: true });
    y += 1.4;
    p.line(x0, y, x, y, 0.35);
    for (const row of rows) {
      const name = JSON.stringify([no, row.no]);
      const cells = columns.map((c) => p.flow(c.of(row, name), c.w - 2, size));
      const h = Math.max(...cells.map((c) => c.length)) * lead + 1;
      if (y + h > LOW) full(`The rows of ${no}`);
      for (const [i, lines] of cells.entries()) put(lines, at[i], y + 2.5, size, lead, name);
      aim(name, { x: x0, y, w: x - x0, h });
      y += h;
      p.line(x0, y, x, y, 0.1, "#999999");
    }
    return y + 4;
  };
  const list = (no, title, lines, y) => {
    if (!lines.length) return y;
    if (y > LOW) full(`The notes of ${no}`);
    p.write(11, y, title, { bold: true });
    for (const body of lines)
      for (const runs of p.flow(words(body), 395, 2.2)) {
        y += 3;
        if (y > LOW) full(`The notes of ${no}`);
        put([runs], 11, y, 2.2, 3);
      }
    return y + 4.5;
  };

  const draw = {
    async plan(no) {
      const plan = await drawPlan(PDFDocument, doc, font, data, missing, notes);
      const { scale, at, size } = plan;
      const listed = [...graph.places.entries()].filter(([, v]) => v.sheet === no);
      if (listed.length > MAX_TAGS) fail(`The plan has ${listed.length} objects to name, and ${MAX_TAGS} fit at most`);
      const all = planObjects(data);
      const near = all
        .filter((o) => o.corners)
        .map((o) =>
          around(
            o.corners.map((q) => at(...q)),
            0.6,
          ),
        );
      const taken = [...occupied(plan, all, p.width), ...near];
      // A room's name has only the room to stand in, so it is the first to choose.
      const order_ = { room: 0, door: 1, window: 2, opening: 3, wall: 4 };
      listed.sort(([, a], [, b]) => order_[a.object.kind] - order_[b.object.kind]);
      const changed = new Set(revisions.changes.map((c) => JSON.stringify([REVISIONS, c.no])));
      for (const [name, { object }] of listed) {
        const first = refsOf(name)[0]?.to;
        const change = graph.refs.get(name).find((to) => changed.has(to));
        const body = clean(object.id);
        const w = p.width(body, 2.6);
        const { frame, tag } = placeTag({ ...object, near }, plan, { w: w + 1.6 + (change ? 4 : 0), h: 3.8 }, taken);
        taken.push(tag);
        if (frame !== tag) {
          p.box(frame, 0.2, LINK);
          const close = (v, lo, span) => Math.min(Math.max(v, lo), lo + span);
          const [tx, ty] = [close(frame.x + frame.w / 2, tag.x, tag.w), close(frame.y + frame.h / 2, tag.y, tag.h)];
          p.line(close(tx, frame.x, frame.w), close(ty, frame.y, frame.h), tx, ty, 0.15, LINK);
        }
        // White under the name, so that it reads on a dark plan too.
        doc.rect(tag.x, tag.y, tag.w, tag.h).fill("#ffffff");
        p.write(tag.x + 0.8, tag.y + 2.9, body, { size: 2.6, color: LINK });
        if (first) hot(name, first, { x: tag.x, y: tag.y, w: w + 1.6, h: tag.h });
        if (change) {
          const x = tag.x + w + 2.2;
          doc
            .lineWidth(0.25)
            .strokeColor(MARK)
            .polygon([x, tag.y + 3], [x + 2.6, tag.y + 3], [x + 1.3, tag.y + 0.7])
            .stroke();
          hot(name, change, { x: x - 0.3, y: tag.y, w: 3.2, h: tag.h });
        }
        aim(name, frame, ROUND);
      }
      p.write(12, 266, `Plan, scale 1:${scale}`, { size: 3.2, bold: true });
      // R401 also has changes that no mark here can stand for.
      const marked = new Set(listed.flatMap(([name]) => graph.refs.get(name)));
      const unmarked = {
        // A parameter is drawn nowhere itself. What followed from it has rows of its own.
        changes: revisions.changes.filter((c) => c.kind !== "let" && !marked.has(JSON.stringify([REVISIONS, c.no])))
          .length,
        only_before: revisions.unpaired.reduce((n, u) => n + u.only_before.count, 0),
        only_now: revisions.unpaired.reduce((n, u) => n + u.only_after.count, 0),
      };
      const without = [
        unmarked.changes ? `changes to other things: ${unmarked.changes}` : null,
        unmarked.only_before ? `things without an id, only before: ${unmarked.only_before}` : null,
        unmarked.only_now ? `things without an id, only now: ${unmarked.only_now}` : null,
        revisions.problems.some((q) => ["drawing-differs", "drawing-not-compared"].includes(q.code))
          ? "and perhaps more, which no row names"
          : null,
      ].filter(Boolean);
      const legend = `A triangle marks a door, opening, window, room or wall with an id that changed since the draft this one was made from.${without.length ? ` Without a triangle, see ${REVISIONS}: ${without.join(", ")}.` : ""} The index says where each object goes on.`;
      const said = p.flow(words(legend), 246, 2.4);
      put(said, 60, Math.max(263, 269.1 - 3.1 * said.length), 2.4, 3.1);

      let y = 14;
      p.write(INSET.x, y, "Where each object goes on", { size: 3.2, bold: true });
      y += 4.5;
      listed.sort(([a], [b]) => (a < b ? -1 : 1));
      for (const [name, { object }] of listed) {
        const head = p.flow([...words(object.kind), ...words(object.id, { bold: true })], INSET.w, 2.4);
        const refs = p.flow(refsOf(name), INSET.w - 3, 2.2);
        if (y + (head.length + refs.length) * 3.1 > INSET.y - 4) full("The references of the plan");
        y = put(head, INSET.x, y, 2.4, 3.1, name);
        y = put(refs, INSET.x + 3, y, 2.2, 3.1, name) + 1.2;
      }
      if (inset) {
        if (inset.same) {
          try {
            doc.image(inset.bytes, INSET.x, INSET.y, { fit: [INSET.w, INSET.h], align: "center", valign: "center" });
          } catch {
            fail("The inset cannot be read as a PNG");
          }
          p.box(INSET, 0.18);
        }
        const said = inset.same
          ? `Not to scale. ${inset.projection}, seen from ${inset.view}. Shows ${inset.shows}. Left out: ${inset.missing}. Assumed: ${inset.assumes}`
          : "Inset left out: it was not made from this draft.";
        const lines = p.flow(words(said), INSET.w, 2);
        if (lines.length > 6) fail("What the inset says of itself needs more than the six lines under it. Shorten it");
        put(lines, INSET.x, INSET.y + INSET.h + 3, 2, 2.6);
      }
      const [x0, y0] = at(0, 0);
      const views = [
        {
          name: "plan",
          scale: `1:${scale}`,
          denominator: scale,
          crop_mm: plan.crop,
          box_mm: {
            x: x0 + plan.scene.bounds.minX / scale,
            y: y0 + plan.scene.bounds.minY / scale,
            w: (plan.scene.bounds.maxX - plan.scene.bounds.minX) / scale,
            h: (plan.scene.bounds.maxY - plan.scene.bounds.minY) / scale,
          },
          drawing_mm: size,
          unmarked,
          model_zero_mm: { x: x0, y: y0 },
        },
      ];
      if (inset?.same) views.push({ name: "inset", scale: null, denominator: null, crop_mm: INSET });
      return { scales: `Plan 1:${scale}${inset?.same ? ", inset not to scale" : ""}`, views };
    },

    detail(no) {
      const name = graph.view;
      const section = [];
      for (const { tag, a, body } of detailItems(detail.svg)) {
        const n = (key) => Number(a[key]);
        const points = a.points?.split(" ").map((q) => q.split(",").map(Number));
        if (tag === "text") {
          if (a["data-key"] === "note.more") notes.push({ sheet: no, code: "notes-cut", detail: body });
          // detail.mjs shortens long names where they stand.
          else if (body.includes("…")) notes.push({ sheet: no, code: "name-cut", detail: `it has "${body}"` });
          const turn = a.transform ? -90 : 0;
          p.write(n("x"), n("y"), body, {
            size: n("font-size"),
            anchor: a["text-anchor"],
            bold: a["font-weight"] === "bold",
            color: a.fill,
            turn,
          });
          continue;
        }
        if (tag === "line") doc.moveTo(n("x1"), n("y1")).lineTo(n("x2"), n("y2"));
        else if (tag === "circle") doc.circle(n("cx"), n("cy"), n("r"));
        else if (tag === "polygon") doc.polygon(...points);
        else if (tag === "polyline") {
          doc.moveTo(...points[0]);
          for (const q of points.slice(1)) doc.lineTo(...q);
        } else fail(`The detail holds a <${tag}>, which this script does not draw`);
        doc.lineWidth(n("stroke-width"));
        if (a.fill && a.fill !== "none") doc.fillAndStroke(a.fill, a.stroke);
        else doc.stroke(a.stroke);
        const key = a["data-key"];
        if (key === "key.ring") hot(name, graph.refs.get(name)[0], around([[n("cx"), n("cy")]], n("r")));
        // The section has the sheet's left half to itself.
        const ends = points ?? [
          [n("x1"), n("y1")],
          [n("x2"), n("y2")],
        ];
        if (!key.startsWith("key.") && ends.every(([x, y]) => x < 210 && y < 260)) section.push(...ends);
      }
      aim(name, around(section, 1));
      const size = 2.1;
      p.write(214, 274.6, "See also", { bold: true });
      const lines = p.flow(refsOf(name), 94, size);
      if (lines.length > 5) full(`The references of ${no}`);
      put(lines, 228, 274.6, size, 3.1, name);
      const v = detail.views;
      const views = Object.entries(v)
        .filter(([, view]) => view)
        .map(([name_, view]) => ({
          name: name_,
          scale: `1:${view.scale}`,
          denominator: view.scale,
          ...("zero" in view
            ? { along: view.along, zero_mm: view.zero }
            : { model: view.centre_at, page_mm: view.page }),
        }));
      return {
        scales: views
          .map((w) => `${{ section: "Section", levels: "heights", key: "key plan" }[w.name]} ${w.scale}`)
          .join(", "),
        views,
      };
    },

    quantities(no) {
      const known = (v) => v ?? "unknown";
      const mm2 = (r, v) => (r.unit === "mm2" && v !== null ? ` (${v.toLocaleString("en-US")} mm²)` : "");
      const y = table(
        no,
        `Quantities of revision ${revision.id}, compared with ${parent.id}`,
        [
          { name: "Row", w: 46, of: (r) => words(r.no, { bold: true }) },
          { name: "Objects", w: 42, of: (r) => words(r.objects.join(", ") || "none") },
          { name: "Figure", w: 40, of: (r) => words(`${known(r.shown)}${mm2(r, r.raw)}`) },
          {
            name: "Worked out as, and what it counts",
            w: 84,
            of: (r) =>
              words([r.working, r.reason ? `${r.status}: ${r.reason}` : null, r.scope].filter(Boolean).join(". ")),
          },
          {
            name: "Before, and the change",
            w: 62,
            of: (r) =>
              words(
                [
                  `${known(r.before.shown)}, change ${r.change === null ? `unknown: ${r.change_reason}` : `${r.change_shown}${r.change ? mm2(r, r.change).replace("-", "−") : ""}`}`,
                  r.no_longer?.length ? `No longer: ${r.no_longer.map((o) => o.id).join(", ")}` : null,
                  r.newly?.length && r.before.raw ? `New: ${r.newly.join(", ")}` : null,
                ]
                  .filter(Boolean)
                  .join(". "),
              ),
          },
          {
            name: "From",
            w: 44,
            of: (r) => words(r.sources.map((s) => `${s.file}:${s.line}`).join(", ") || (r.field ?? "the rows above")),
          },
          { name: "See also", w: 80, of: (_, name) => refsOf(name) },
        ],
        quantities.rows,
        14,
      );
      const agreed = quantities.agreements.map(
        (a) => `${a.id} ${a.object} [${a.basis}] ${a.method}. ${a.source.file}:${a.source.line}`,
      );
      const problems = [...quantities.problems, ...quantities.parent.problems].map((q) => `${q.code}: ${q.detail}`);
      let next = list(no, "Agreed outside the plan", agreed, y);
      next = list(no, "To settle first", problems, next);
      list(
        no,
        "Still to check",
        quantities.to_check.map((c) => `${c.no}: ${c.needs}`),
        next,
      );
      return { scales: "No scale", views: [] };
    },

    revisions(no) {
      const r = revisions;
      // revision.mjs names the first few, and cuts a long value to 200 characters. Both are said here.
      const some = (list, count) =>
        `${list.join(", ")}${count > list.length ? ` and ${count - list.length} more` : ""}`;
      const whole = (row, value) => {
        if (value?.length >= 200 && value.endsWith("…"))
          notes.push({ sheet: no, code: "value-cut", detail: `${row} shows only the first 200 characters of a text` });
        return value;
      };
      const kept = (k) => {
        if (k.field === null || k.after === undefined) return "";
        const v = k.after === null ? "none" : (k.after.starts ?? k.after);
        return `, ${whole(k.no, typeof v === "string" ? v : JSON.stringify(v))}`;
      };
      const count = (u) =>
        `${u.only_before.count} only in ${parent.id}, ${u.only_after.count} only in ${revision.id}, without an id`;
      const rows = [
        ...r.changes.map((c) => ({
          no: c.no,
          what: `${whole(c.no, c.before_shown)} to ${whole(c.no, c.after_shown)}${c.change_shown ? ` (${c.change_shown})` : ""}`,
          why: `${c.cause.how}: ${whole(c.no, c.cause.text)}${c.cause.cite ? `. ${c.cause.cite}` : ""}`,
          next: c.next,
        })),
        ...r.unpaired.map((u) => ({ no: u.no, what: count(u), why: u.asked ? "as asked" : "not asked", next: u.next })),
        ...r.quantities.map((q) => ({
          no: q.no,
          what: `${q.before_shown ?? "unknown"} to ${q.after_shown ?? "unknown"}, change ${q.change_shown ?? "unknown"}`,
          why:
            q.cause.text ??
            (q.cause.made_of_count
              ? `made of ${some(
                  q.cause.made_of.map((m) => `${m.row} ${m.change_shown}`),
                  q.cause.made_of_count,
                )}`
              : `follows ${some(q.cause.because, q.cause.because_count)}`),
          next: q.next,
        })),
        ...r.keep.map((k) => ({
          no: k.no,
          what: `${k.status}${k.status === NOT_COMPARED ? "" : kept(k)}`,
          why: `to stay: ${k.asked}`,
          next: k.next,
        })),
        ...r.warnings.map((w) => ({
          no: w.no,
          what: `${w.state}${w.expected ? ", expected in the plan" : ""}`,
          why: whole(w.no, w.message) ?? "",
          next: w.next,
        })),
        ...r.checks.map((c) => ({ no: c.no, what: c.status, why: c.why ?? "", next: c.next })),
      ];
      const y = table(
        no,
        `Revision ${revision.id}, made from ${parent.id}: ${r.reason.text}`,
        [
          { name: "Row", w: 78, of: (row) => words(row.no, { bold: true }) },
          { name: "Before and after, or what was found", w: 82, of: (row) => words(row.what) },
          { name: "Why", w: 92, of: (row) => words(row.why) },
          { name: "Next", w: 60, of: (row) => words(row.next ?? "") },
          { name: "See also", w: 86, of: (_, name) => refsOf(name) },
        ],
        rows,
        14,
      );
      const { last_checked: last } = r;
      const calls = r.requests.map(
        (q) =>
          `${q.id} ${q.tool} on ${q.revision ?? q.source_hash.slice(0, 12)}: ${q.outcome}${q.why ? ` (${q.why})` : ""}${q.late ? ", late" : ""}`,
      );
      const standing =
        r.revision.standing === "selected"
          ? "is the draft the host selected"
          : "is a candidate, not the selected draft";
      let next = list(
        no,
        "What this sheet is",
        [
          `${revision.id} ${standing}. This sheet approves nothing. Draft to go back to: ${last.revision ?? "another draft"} ${last.source_hash.slice(0, 12)}, ${last.from === "checks" ? `every check in the record passed${last.locked.length ? "" : ". No lock was checked, as the record names none"}` : "the host's own, not checked here"}.`,
        ],
        y,
      );
      next = list(no, "Calls in the record", calls, next);
      const settle = [
        // These two say in their row what is wrong, so here the rows are only named. The others bring their reason.
        ...r.problems
          .filter((q) => !TOLD.includes(q.code))
          .map((q) => `${q.code}: ${q.no ? `${q.no}, ` : ""}${q.detail.replaceAll("→", "to")}`),
        ...TOLD.map((code) => [code, r.problems.filter((q) => q.code === code).map((q) => q.no)])
          .filter(([, rows]) => rows.length)
          .map(([code, rows]) => `${code}: ${rows.join(", ")}`),
        ...detail.problems.map((q) => `${q.code}: ${q.door} ${q.parts.join(" and ")}, ${q.detail}`),
      ];
      next = list(no, "To settle first", settle, next);
      // A check that did not pass says so in its row. What a passed one leaves open is said only here.
      const passed = new Set(r.checks.filter((c) => c.status === "passed").map((c) => c.no));
      list(
        no,
        "Still to check",
        r.to_check
          .filter((c) => !c.no?.startsWith("check.") || passed.has(c.no))
          .map((c) => `${c.no ? `${c.no}: ` : ""}${c.needs}`),
        next,
      );
      return { scales: "No scale", views: [] };
    },
  };

  for (const no of order) {
    doc.addPage();
    doc.font("Roboto");
    if (links) {
      doc.addNamedDestination(no, "Fit");
      doc.outline.addItem(`${no} ${TITLES[kinds.get(no)]}`, { fit: true });
    }
    sheet = { no, title: TITLES[kinds.get(no)], page: pageOf(no), paper_mm: PAPER, unit: "mm", places: [], index: [] };
    sheets.push(sheet);
    doc.save().scale(PT);
    const { scales, views } = await draw[kinds.get(no)](no);
    drawFoot(no, scales);
    doc.restore();
    sheet.views = views;
  }
  // Nothing goes out with a reference that leads nowhere or comes back to nothing.
  const reached = new Set(made.map((l) => `${l.from} ${l.to}`));
  for (const [name, to] of graph.refs) {
    if (!goal(name).aimed) fail(`${labelOf(name)} is on no page`);
    for (const t of to) if (!reached.has(`${name} ${t}`)) fail(`${labelOf(name)} does not lead to ${labelOf(t)}`);
  }
  doc.end();
  await done;
  return { pdf: Buffer.concat(chunks), sheets, made, missing, notes };
}

const tidy = (v) =>
  typeof v === "number"
    ? round(v)
    : Array.isArray(v)
      ? v.map(tidy)
      : isObject(v)
        ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, tidy(x)]))
        : v;

/**
 * The four sheets of one draft. `inputs` is what revisionTable() takes, with the records of the door under `parts`.
 * `order` gives the sheets in page order, `links: false` leaves out every link, and `inset` is a picture for A101.
 * Returns { pdf, report }. The report is what was written, not a reading of the file.
 */
export async function sheetSet(inputs, options = {}) {
  onlyKeys(options, ["order", "links", "inset"], "The options");
  const data = gather(inputs);
  const { numbers, revisions, revision } = data;
  const all = Object.values(numbers);
  const order = options.order ?? all;
  if (!Array.isArray(order) || order.length !== 4 || new Set(order).size !== 4 || order.some((no) => !all.includes(no)))
    fail(`The order must name each of ${all.join(", ")} once`);
  const { links = true } = options;
  if (typeof links !== "boolean") fail("links must be true or false");
  const inset = readInset(options.inset, revisions.revision.source_hash);
  data.project = data.plan.storeys[0].ir.name || revision.file;

  let PDFDocument;
  try {
    PDFDocument = (await import("pdfkit")).default;
  } catch {
    fail("The PDF needs the optional package pdfkit, which npm ci installs");
  }
  const [latin, more] = await faces();
  const graph = relate(data);
  const choice = { order, links, inset };
  let out = await write(PDFDocument, latin, data, graph, choice);
  if (out.missing.size) {
    const wide = await more();
    if (wide) out = await write(PDFDocument, wide, data, graph, choice);
    if (out.missing.size)
      fail(
        `No font here can write ${few([...out.missing].map((c) => JSON.stringify(c)))}, so the sheets would lose it`,
      );
  }

  const name = (key) => {
    const { sheet, key: own, dest } = graph.places.get(key);
    return { sheet, key: own, dest: links ? dest : null };
  };
  const problems = [
    ...revisions.problems.map((q) => ({
      sheet: REVISIONS,
      code: q.code,
      detail: `${q.no ? `${q.no}, ` : ""}${q.detail}`,
    })),
    ...data.detail.problems.map((q) => ({ sheet: numbers.detail, code: q.code, detail: `${q.door}, ${q.detail}` })),
    ...out.notes.map((q) => ({ sheet: numbers.plan, ...q, detail: short(q.detail, 400) })),
  ];
  if (inset && !inset.same)
    problems.push({
      sheet: numbers.plan,
      code: "inset-other-draft",
      detail: "the inset was made from another draft and is left out",
    });
  const { bytes: _, ...shown } = inset ?? {};
  const report = tidy({
    format: FORMAT,
    project: data.project,
    revision: revisions.revision,
    parent: revisions.parent,
    evidence: { quantities: data.quantities.evidence, parts: data.detail.evidence },
    sheets: out.sheets,
    // `label` is what the page prints, so the same way can be gone on paper.
    links: out.made.map(({ from, to, page, rect }) => ({
      from: name(from),
      to: name(to),
      page,
      rect_mm: rect,
      label: `${graph.places.get(to).sheet} ${graph.places.get(to).label}`,
    })),
    linked: links,
    inset: inset ? shown : null,
    problems,
    pdf: { bytes: out.pdf.length, sha256: createHash("sha256").update(out.pdf).digest("hex") },
  });
  return { pdf: out.pdf, report: JSON.parse(JSON.stringify(report)) };
}

/** The same for a person. */
export function toText(r) {
  const lines = [`${r.project}, revision ${r.revision.id} made from ${r.parent.id}, ${r.sheets.length} pages`];
  for (const s of r.sheets) {
    const scales = s.views.map((v) => `${v.name} ${v.scale ?? "not to scale"}`).join(", ");
    lines.push(`  ${s.page}  ${s.no}  ${s.title}${scales ? `, ${scales}` : ""}, ${s.places.length} places to refer to`);
  }
  lines.push(`${r.links.length} references${r.linked ? "" : ", printed only"}. Each one has its way back.`);
  lines.push("Writing the file is not the same as checking it. Nobody has read it back here.");
  if (r.problems.length) lines.push("", "To settle first");
  for (const p of r.problems) lines.push(`  ${p.sheet} ${p.code}: ${p.detail}`);
  return lines.join("\n");
}

/** What the host holds for revision B or C of the worked example. */
export const exampleSet = (id) => ({ ...exampleInputs(id), parts: exampleEvidence() });

const USAGE = `Usage: node sheets.mjs [B|C] [options]
       node sheets.mjs plan.arch --parent old.arch --brief brief.json [--parts parts.jsonl]... [--records paving.jsonl]...
         [--parent-records old.jsonl]... [--record calls.json --record-digest sha256] [options]
Options: --pdf out.pdf, --order R401,A101,D201,Q301, --no-links, --inset inset.json, --json`;
const OWN = {
  "--parent": "one",
  "--brief": "one",
  "--parts": "many",
  "--records": "many",
  "--parent-records": "many",
  "--record": "one",
  "--record-digest": "one",
};
const ANY = { "--pdf": "one", "--order": "one", "--no-links": "flag", "--inset": "one", "--json": "flag" };

/** An inset is a JSON file that says what the picture is, with the picture's own file under `image`. */
function insetFile(path) {
  const { records } = readRecords([
    { file: basename(path), version: "1", text: readText(path).replace(/[\r\n]+/g, " ") },
  ]);
  const { image, ...said } = records[0]?.value ?? fail(`${basename(path)} is empty`);
  const of = text(image, "The inset's image");
  // The picture stands beside the file that names it, and nowhere else.
  if (/[\\/:]/.test(of) || /^\.+$/.test(of)) fail("The inset's image must be a file name without a folder");
  const file = resolve(dirname(path), of);
  try {
    const stat = statSync(file);
    if (!stat.isFile() || stat.size > MAX_IMAGE) fail(`${basename(file)} must be a PNG of at most ${MAX_IMAGE} bytes`);
    return { ...said, png: readFileSync(file) };
  } catch (error) {
    return fail(error instanceof RangeError ? error.message : `${basename(file)} cannot be read`);
  }
}

/** Code 1 means that the sheets were made and something on them is to settle first. */
export async function main(args) {
  const { files, options } = commandLine(args, { ...OWN, ...ANY }, USAGE);
  const [name = "C", ...rest] = files;
  const has = (key) => options[key] !== undefined;
  if (rest.length) fail(USAGE);
  let inputs;
  if (/\.arch$/i.test(name)) {
    if (!has("--parent") || !has("--brief") || has("--record") !== has("--record-digest")) fail(USAGE);
    const draft = (path, evidence) => {
      const { file, source } = planFile(path);
      return { file, source, evidence };
    };
    const evidence = recordFiles(options["--records"] ?? []);
    inputs = {
      now: draft(name, evidence),
      was: draft(options["--parent"], has("--parent-records") ? recordFiles(options["--parent-records"]) : evidence),
      brief: briefOf(basename(options["--brief"]), readText(options["--brief"])),
      record: has("--record")
        ? { text: readText(options["--record"], 16 * 1024 * 1024), digest: options["--record-digest"] }
        : null,
      parts: recordFiles(options["--parts"] ?? []),
    };
  } else {
    if (Object.keys(OWN).some(has) || !["B", "C"].includes(name)) fail(USAGE);
    inputs = exampleSet(name);
  }
  const { pdf, report } = await sheetSet(inputs, {
    links: !options["--no-links"],
    ...(has("--order") ? { order: options["--order"].split(",") } : {}),
    ...(has("--inset") ? { inset: insetFile(options["--inset"]) } : {}),
  });
  if (has("--pdf"))
    try {
      writeFileSync(options["--pdf"], pdf, { flag: "wx" });
    } catch (error) {
      fail(
        error.code === "EEXIST"
          ? `${basename(options["--pdf"])} is already there, and nothing is written over`
          : `${basename(options["--pdf"])} cannot be written`,
      );
    }
  const output = options["--json"] ? JSON.stringify(report, null, 2) : toText(report);
  return { output, code: report.problems.length ? 1 : 0 };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = await main(process.argv.slice(2)).then(
    (value) => () => value,
    (error) => () => {
      throw error;
    },
  );
  runCommand(result);
}
