// Read the actual emitted SVG. Use the same fixed faces as the PNG renderer.
// No compiler text-width estimates or inferred room rectangles.
import { JSDOM } from "jsdom";
import { Resvg } from "@resvg/resvg-js";
import { fontPath } from "@chanmeng666/archlang-font-cjk";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
const out = "report/out/";
const read = (f) => JSON.parse(readFileSync(out + f + ".json"));
const fixed = {
  font: { loadSystemFonts: false, defaultFontFamily: "Roboto", fontFiles: ["assets/fonts/Roboto-Regular.ttf"] },
};
const cjk = { font: { ...fixed.font, fontFiles: [...fixed.font.fontFiles, fontPath] } };
const none = { font: { loadSystemFonts: false } };
const root = (body, v = "0 0 10 10", w = 10, h = 10) =>
  '<svg xmlns="http://www.w3.org/2000/svg" width="' +
  w +
  '" height="' +
  h +
  '" viewBox="' +
  v +
  '" font-family="Helvetica, Arial, sans-serif">' +
  body +
  "</svg>";
const intersection = (a, b) => [Math.max(a[0], b[0]), Math.max(a[1], b[1]), Math.min(a[2], b[2]), Math.min(a[3], b[3])];
const area = ([l, t, r, b]) => Math.max(0, r - l) * Math.max(0, b - t);
const box = (body, opts) => {
  const b = new Resvg(root(body), opts).getBBox();
  assert(b, body);
  return [b.x, b.y, b.x + b.width, b.y + b.height];
};
const num = (el, k) => Number(el.getAttribute(k));
const round = (n) => Math.round(n * 100) / 100;
const rect = (e) => [num(e, "x"), num(e, "y"), num(e, "x") + num(e, "width"), num(e, "y") + num(e, "height")];
const tableBox = (t) => [t.x0, t.y0, t.x0 + t.w, t.y0 + t.h];
const sides = (a, b) => [b[0] - a[0], b[1] - a[1], a[2] - b[2], a[3] - b[3]].map((n) => round(Math.max(n, 0)));

// Reject collisions in the white space inside intersecting text boxes.
// A common local grid of 80 samples/em. Preserve every rotation and anchor.
function contact(a, b, hit) {
  const step = Math.min(a.em, b.em ?? a.em) / 80;
  const w = Math.ceil((hit[2] - hit[0]) / step) + 2,
    h = Math.ceil((hit[3] - hit[1]) / step) + 2;
  assert(w * h < 5000000);
  const v = [hit[0] - step, hit[1] - step, w * step, h * step].join(" ");
  const ink = (o) => new Resvg(root(o.body, v, w, h), o.opts).render().pixels;
  const x = ink(a),
    y = ink(b);
  let count = 0;
  for (let i = 3; i < x.length; i += 4) if (x[i] >= 128 && y[i] >= 128) count++;
  return count;
}

function scan(key) {
  const meta = read(key),
    { chrome, sheet, warnings } = meta;
  const svg = readFileSync(out + key + ".svg", "utf8");
  const dom = new JSDOM(svg, { contentType: "image/svg+xml" });
  const doc = dom.window.document,
    s = doc.documentElement;
  const [x, y, w, h] = s.getAttribute("viewBox").split(" ").map(Number);
  const page = [x, y, x + w, y + h],
    texts = [],
    shapes = [],
    events = [];
  const tables = Object.entries(chrome.tables ?? {}).filter(([, v]) => v?.rowH);
  const addShape = (kind, body) => shapes.push({ kind, body, opts: none, box: box(body, none) });
  const group = (e) => e.parentElement;
  const elems = [...doc.querySelectorAll("text")];
  for (const e of elems) {
    const g = group(e);
    let part = g.id || "footer";
    if (g.localName === "g" && !g.id)
      part = g.querySelector("polygon") ? "north" : g.querySelectorAll("rect").length === 2 ? "bar" : "title";
    const at = [num(e, "x"), num(e, "y")];
    if (part === "A-ANNO") {
      part =
        tables.find(
          ([, t]) => at[0] >= t.x0 - 0.01 && at[0] <= t.x0 + t.w + 0.01 && at[1] >= t.y0 && at[1] <= t.y0 + t.h,
        )?.[0] ?? "tag";
      if (part === "tag" && e.previousElementSibling?.getAttribute("fill") === "#ffffff")
        addShape("tag plate " + e.textContent, e.previousElementSibling.outerHTML);
    }
    const runs = e.children.length ? [...e.children].filter((l) => l.getAttribute("font-size") !== "0") : [e];
    for (const line of runs) {
      if (!line.textContent.trim()) continue;
      const t = e.cloneNode(false);
      t.textContent = line.textContent;
      if (line !== e) for (const k of ["x", "y"]) t.setAttribute(k, line.getAttribute(k));
      const em = num(t, "font-size"),
        value = t.textContent,
        body = t.outerHTML;
      const opts = /[\u2e00-\uffff]/u.test(value) ? cjk : fixed;
      const extent = box(body, opts);
      texts.push({ i: texts.length, part, value, x: num(t, "x"), y: num(t, "y"), em, box: extent, body, opts });
    }
  }
  for (const e of doc.querySelectorAll('[id^="A-WALL"] > *')) {
    if (e.getAttribute("fill") === "none") continue;
    const m = e.cloneNode(true);
    m.setAttribute("fill", "black");
    addShape("wall", m.outerHTML);
  }
  for (const rule of doc.querySelectorAll("#A-ANNO > line")) {
    if (num(rule, "x1") !== num(rule, "x2")) continue;
    const radius = num(rule, "stroke-width") / 2;
    const x = num(rule, "x1");
    shapes.push({
      kind: "divider",
      body: rule.outerHTML,
      opts: none,
      box: [x - radius, num(rule, "y1"), x + radius, num(rule, "y2")],
    });
  }
  const north = doc.querySelector("svg > g:not([id]) > polygon");
  if (north) addShape("pointer", north.outerHTML);
  const tb = chrome.titleBlock;
  if (tb) {
    const over = sides(tableBox(tb), page);
    if (Math.max(...over) > 0.03) events.push({ type: "frame-page", over });
  }
  let bar;
  const bars = [...doc.querySelectorAll("svg > g:not([id])")].find((e) => e.querySelectorAll("rect").length === 2);
  if (bars) {
    const [a, b] = [...bars.querySelectorAll("rect")].map(rect);
    const label = bars.querySelectorAll("text")[1].textContent;
    const mm = parseFloat(label.replace(",", ".")) * 1000;
    const span = b[2] - a[0],
      shown = Math.min(b[2], page[2]) - Math.max(a[0], x);
    bar = { a, b, label, mm, span, shown: round(shown) };
    if (Math.abs(a[2] - b[0]) > 0.02 || Math.abs(mm - span) > 0.02) events.push({ type: "wrong-bar", span, mm });
    if (shown < span - 0.02) events.push({ type: "short-bar", span, shown: round(shown) });
    if (tb && area(intersection([a[0], a[1], b[2], b[3]], tableBox(tb))) > 0) events.push({ type: "bar-title" });
  }
  for (const t of texts) {
    const against = (name, b) => {
      const over = sides(t.box, b);
      if (Math.max(...over) > 0.03) events.push({ type: name, i: t.i, over });
    };
    against("page", page);
    const frame = t.part === "title" ? tb : tables.find(([k]) => k === t.part)?.[1];
    if (frame) against("frame", tableBox(frame));
    for (const other of [...texts.slice(0, t.i), ...shapes]) {
      if (other.kind === "tag plate " + t.value && t.part === "tag") continue;
      if (other.kind === "divider" && !frame) continue;
      const hit = intersection(t.box, other.box);
      if (area(hit) <= 0) continue;
      if (other.kind === "divider" && t.box[0] < other.box[0] && t.box[2] > other.box[2]) {
        events.push({ type: "crosses-divider", i: t.i, x: round((other.box[0] + other.box[2]) / 2) });
      }
      const samples = contact(t, other, hit);
      if (samples >= 4) events.push({ type: other.kind ?? "pair", i: t.i, j: other.i, box: hit.map(round), samples });
    }
  }
  const simple = texts.map(({ body, opts, box, ...o }) => ({ ...o, box: box.map(round) }));
  const result = {
    key,
    page,
    denom: sheet?.denom,
    bar,
    texts: simple,
    events,
    warnings,
    svgSize: [s.getAttribute("width"), s.getAttribute("height")],
  };
  writeFileSync(out + key + ".geo.json", JSON.stringify(result, null, 2));
  dom.window.close();
  const short = (i) => (texts[i] ? texts[i].part + "[" + texts[i].value.slice(0, 12) + "]" : "");
  const unique = [...new Set(events.map((o) => o.type + " " + short(o.i) + (o.j != null ? " / " + short(o.j) : "")))];
  if (unique.length) console.log(key, unique.slice(0, 8).join(" | "));
}
for (const key of process.argv.length > 2 ? process.argv.slice(2) : read("pages")) scan(key);
