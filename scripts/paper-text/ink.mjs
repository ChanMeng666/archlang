// Measure the SVG emitted by the default plan view. No arbitrary SVG input.
import assert from "node:assert/strict";
import { Resvg } from "@resvg/resvg-js";
import { covers, fontCoverage, isCjkCodePoint } from "../../src/backends/font.ts";
import { fontPath } from "@chanmeng666/archlang-font-cjk";

const attr = (tag, key) => tag.match(new RegExp(` ${key}="([^"]*)"`))?.[1];
const number = (tag, key) => Number(attr(tag, key));
const root = (body, box, width = 100, height = 100) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${box}">${body}</svg>`;

export async function face(alternate) {
  const file = alternate ?? "assets/fonts/Roboto-Regular.ttf";
  const primary = await fontCoverage(file);
  const cjk = await fontCoverage(fontPath);
  return (value) => {
    const files = [file];
    for (const ch of value) {
      const cp = ch.codePointAt(0);
      if (covers(primary, cp)) continue;
      if (!isCjkCodePoint(cp) || !covers(cjk, cp)) return null;
      if (files.length === 1) files.push(fontPath);
    }
    return {
      font: { loadSystemFonts: false, fontFiles: files, defaultFontFamily: alternate ? "DejaVu Sans" : "Roboto" },
    };
  };
}

// Only the single-primitive lines in CAD layer groups. In particular never read a
// pattern's definition or the inside of a mask as linework on the page.
export function readSheet({ scene, svg }, fonts) {
  const denom = scene.sheet?.denom;
  if (!denom) return { reason: "no paper" };
  const [, , w, h] = attr(svg, "viewBox").split(" ").map(Number);
  const size = (key) => Number(attr(svg, key)?.match(/^([\d.]+)mm$/)?.[1]);
  if (![w / size("width"), h / size("height")].every((d) => Math.abs(d - denom) < 0.01)) {
    return { reason: "scale unconfirmed" };
  }
  const texts = [];
  const lines = [];
  const outlines = [];
  const masks = [];
  const defs = svg.match(/<defs>.*<\/defs>/)[0];
  const family = attr(svg, "font-family");
  let layer;
  const tags = svg.split("\n");
  for (const [order, tag] of tags.entries()) {
    if (tag.startsWith("<g id=")) layer = attr(tag, "id");
    if (tag === "</g>") layer = undefined;
    if (!layer) continue;
    if (tag.startsWith("<text ")) {
      const x = number(tag, "x");
      const y = number(tag, "y");
      const rotate = Number(attr(tag, "transform")?.match(/rotate\(([-\d.]+)/)?.[1] ?? 0);
      const value = Array.from(tag.matchAll(/>([^<]+)/g), (m) => m[1])
        .join("")
        .replaceAll("&quot;", '"')
        .replaceAll("&lt;", "<")
        .replaceAll("&gt;", ">")
        .replaceAll("&amp;", "&");
      const options = fonts(value);
      const body = `<g font-family="${family}">${tag}</g>`;
      const box = options && new Resvg(root(body, "0 0 100 100"), options).getBBox();
      // Door and window tags have an opaque disc immediately under their text.
      const prev = tags[order - 1];
      const disc =
        prev.startsWith("<circle ") &&
        attr(prev, "fill") === "#ffffff" &&
        number(prev, "cx") === x &&
        number(prev, "cy") === y
          ? prev
          : undefined;
      texts.push({ layer, x, y, rotate, value, body, options, box, order, disc });
    } else if (tag.startsWith("<line ") && attr(tag, "stroke") !== "none") {
      const [x, y, x2, y2] = ["x1", "y1", "x2", "y2"].map((key) => number(tag, key));
      const pen = number(tag, "stroke-width");
      const box = {
        x: Math.min(x, x2) - pen,
        y: Math.min(y, y2) - pen,
        width: Math.abs(x - x2) + 2 * pen,
        height: Math.abs(y - y2) + 2 * pen,
      };
      lines.push({ layer, x, y, x2, y2, pen, body: tag, box, order });
    } else if (attr(tag, "stroke") && attr(tag, "stroke") !== "none") {
      // A single dashed polygon in SVG can be several LINEs in DXF.
      // Keep the whole outline, removing just its interior paint.
      const body = tag.replace(/ fill="[^"]*"/, ' fill="none"');
      const box = new Resvg(root(body, "0 0 100 100"), { font: { loadSystemFonts: false } }).getBBox();
      if (box) outlines.push({ layer, body, box, order, pen: number(tag, "stroke-width") });
    } else if (tag.includes(' mask="')) {
      const id = attr(tag, "mask").slice(5, -1);
      const mask = defs.match(/<mask .*?<\/mask>/g).find((m) => attr(m, "id") === id);
      const centres = Array.from(
        mask.matchAll(/M ([-\d.]+),([-\d.]+) L [^ ]+ L ([-\d.]+),([-\d.]+)/g),
        ([, x, y, u, v]) => [(Number(x) + Number(u)) / 2, (Number(y) + Number(v)) / 2],
      );
      assert(centres.length > 0);
      masks.push({ layer, centres, body: defs + tag, raw: defs + tag.replace(/ mask="[^"]*"/, "") });
    }
  }
  assert.equal(texts.length, scene.nodes.filter((n) => n.prim.t === "text").length);
  assert.equal(lines.length, scene.nodes.filter((n) => n.prim.t === "line" && n.paint.stroke).length);
  assert.equal(outlines.length, scene.nodes.filter((n) => n.prim.t !== "line" && n.paint.stroke).length);
  return { texts, lines, outlines, masks, denom };
}

function overlap(a, b) {
  return a.x <= b.x + b.width && b.x <= a.x + a.width && a.y <= b.y + b.height && b.y <= a.y + a.height;
}

// Rasterise both layers on exactly the same paper grid. Preserve the start
// (and thus dash phase) of even a very long line. No clipping to a text box.
function windowAt(t, denom, resolution, margin) {
  const step = denom / resolution;
  const left = Math.floor(t.box.x / step) - margin * resolution;
  const top = Math.floor(t.box.y / step) - margin * resolution;
  const width = Math.ceil((t.box.x + t.box.width) / step) + margin * resolution - left;
  const height = Math.ceil((t.box.y + t.box.height) / step) + margin * resolution - top;
  assert(width * height <= 8_000_000, "crop too large");
  const box = [left, top, width, height].map((v) => v * step).join(" ");
  function raster(body, options = { font: { loadSystemFonts: false } }) {
    return new Resvg(root(body, box, width, height), options).render().pixels;
  }
  const ink = raster(t.body, t.options);
  assert(
    ink.some((v, i) => i % 4 === 3 && v >= 128),
    "no glyph ink",
  );
  return { width, height, ink, raster };
}

function intersects(a, b) {
  for (let i = 3; i < a.length; i += 4) if (a[i] >= 128 && b[i] >= 128) return true;
  return false;
}

// Exact minimum Euclidean centre distance on the sampled grid. First find
// the nearest ink column on every row, then minimise across rows at each x.
function clearance({ width: w, height: h, ink }, other, resolution) {
  if (intersects(ink, other)) return 0;
  const dx = new Float64Array(w * h);
  for (let y = 0; y < h; y++) {
    let last = -Infinity;
    for (let i = y * w; i < (y + 1) * w; i++) {
      if (other[4 * i + 3] >= 128) last = i;
      dx[i] = i - last;
    }
    last = Infinity;
    for (let i = (y + 1) * w - 1; i >= y * w; i--) {
      if (dx[i] === 0) last = i;
      dx[i] = Math.min(dx[i], last - i);
    }
  }
  let best = Infinity;
  for (let i = 0; i < dx.length; i++) {
    if (ink[4 * i + 3] < 128) continue;
    for (let d = 0; d < h && d * d < best; d++) {
      const delta = Math.min(dx[i - d * w] ?? Infinity, dx[i + d * w] ?? Infinity);
      best = Math.min(best, d * d + delta * delta);
    }
  }
  const gap = Math.sqrt(best) / resolution;
  return gap < 3 ? Number(gap.toFixed(3)) : ">=3";
}

export function gap(t, other, denom, resolution = 64) {
  if (!t.box || (other.value && !other.box)) return "unknown font";
  const crop = windowAt(t, denom, resolution, 3);
  const stroke = crop.raster(other.body, other.options);
  if (t.disc && other.order < t.order - 1) {
    const screen = crop.raster(t.disc);
    for (let i = 3; i < stroke.length; i += 4) if (screen[i] >= 128) stroke[i] = 0;
  }
  return clearance(crop, stroke, resolution);
}

// Additional survey, independent of the DXF shortlist. Consider every text
// pair once and every text / stroke. The boxes only reject distant pairs.
export function contacts({ texts, lines, outlines, denom }, resolution = 64) {
  assert(texts.length <= 500 && lines.length + outlines.length <= 2000, "outside the survey size");
  const found = [];
  for (const [i, t] of texts.entries()) {
    if (!t.box) continue;
    const nearby = [...texts.slice(i + 1), ...lines, ...outlines].filter((b) => b.box && overlap(t.box, b.box));
    if (!nearby.length) continue;
    const crop = windowAt(t, denom, resolution, 1);
    for (const b of nearby) {
      if (intersects(crop.ink, crop.raster(b.body, b.options))) found.push([t, b]);
    }
  }
  return found;
}
