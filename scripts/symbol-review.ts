/** RM9.299 design studies. npx tsx scripts/symbol-review.ts [sheet number]
 * Draw only isolated study plates. Nothing in the compiler imports this file.
 * The left member of each pair is the unmodified specimen's furniture layer.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { renderSvg } from "../src/backends/svg.js";
import { familyMaterials } from "../src/elements/fixtures-glyphs.js";
import { marksEqual, mirrorNode } from "../src/elements/glyph-chirality.js";
import {
  bulgeArc,
  clampCount,
  dashedPattern,
  dashedPoly,
  glyphCtx,
  ovalPath,
  rectPoly,
  roundedRectPath,
  type Rect,
} from "../src/elements/glyph-lib.js";
import { compile, renderPngFromSvg } from "../src/index.js";
import type { SceneNode } from "../src/scene.js";
import { pathExtentPoints } from "../test/helpers/glyph-extent.js";
import { specimen, specimenSize, PX_PER_SHEET_MM } from "./specimen.js";

const families = [
  "dishwasher",
  "fridge",
  "wardrobe",
  "desk",
  "dryer",
  "chair",
  "sofa",
  "armchair",
  "loveseat",
  "daybed",
  "bench",
  "office_chair",
  "crib",
  "bunk_bed",
  "vanity",
  "bookshelf",
  "locker",
  "server_rack",
  "treadmill",
  "printer",
  "condenser",
  "bidet",
  "laundry_sink",
  "bicycle",
] as const;
type Family = (typeof families)[number];
type Scene = NonNullable<ReturnType<typeof compile>["scene"]>;

function study(name: Family, frame: Rect, scene: Scene) {
  const g = glyphCtx(scene.theme, scene.sizes, familyMaterials(name));
  const { body, basin, blank } = g;
  // Reserve ink clearance inside the specimen on all six papers.
  const inset = Math.min(frame.w, frame.h) * (Math.min(frame.w, frame.h) < 400 ? 0.044 : 0.029);
  const w = frame.w - 2 * inset,
    h = frame.h - 2 * inset,
    s = Math.min(w, h);
  const at = (x: number, y: number) => ({
    x: frame.x + frame.w / 2 + (x - 0.5) * w,
    y: frame.y + frame.h / 2 + (y - 0.5) * h,
  });
  const rect = (l: number, t: number, r: number, b: number) => ({ ...at(l, t), w: (r - l) * w, h: (b - t) * h });
  const box = (l: number, t: number, r: number, b: number, radius = 0, fill = "none", outline = false) =>
    g.path(roundedRectPath(rect(l, t, r, b), s * radius), fill, outline ? "thin" : "extraThin");
  const shell = (radius = 0.035) => box(0, 0, 1, 1, radius, body, true);
  const line = (x: number, y: number, u: number, v: number, hidden = false) =>
    g.seg(at(x, y), at(u, v), "extraThin", hidden);
  const across = (y: number, l = 0.06, r = 1 - l, hidden = false) => line(l, y, r, y, hidden);
  const dot = (x: number, y: number, r: number) => g.dot(at(x, y), r * s);
  const oval = (x: number, y: number, rx: number, ry: number, fill = blank, outline = false) =>
    g.path(ovalPath(at(x, y).x, at(x, y).y, w * rx, h * ry), fill, outline ? "thin" : "extraThin");
  const arc = (l: number, y: number, r: number, bow: number) => {
    let a = at(l, y);
    const b = at(r, y);
    for (const edge of bulgeArc(a, b, bow * s)) {
      if (edge.t === "arc") g.arcSeg(edge.center, edge.r, a, edge.to, edge.sweep, "extraThin");
      else g.seg(a, edge.to, "extraThin");
      a = edge.to;
    }
  };
  const ribbon = (
    l: number,
    t: number,
    r: number,
    b: number,
    outer: number,
    inner: number,
    fill = body,
    outline = false,
  ) => {
    const a = at(l, t),
      c = at(r, t),
      d = at(r, b),
      e = at(l, b);
    g.path(
      {
        start: a,
        edges: [
          ...bulgeArc(a, c, s * outer),
          { t: "line", to: d },
          ...bulgeArc(d, e, -s * inner),
          { t: "line", to: a },
        ],
      },
      fill,
      outline ? "thin" : "extraThin",
    );
  };

  // Round the ends and bow the longer edges of a loose cushion.
  const cushion = (l: number, t: number, r: number, b: number, bow: number, fill = basin) => {
    const loop = roundedRectPath(rect(l, t, r, b), 0.05 * s);
    let from = loop.start;
    const edges: typeof loop.edges = [];
    for (const edge of loop.edges) {
      if (edge.t === "line" && Math.abs(edge.to.x - from.x) > 0.001 * s)
        edges.push(...bulgeArc(from, edge.to, bow * s));
      else edges.push(edge);
      from = edge.to;
    }
    g.path({ start: loop.start, edges }, fill, "extraThin");
  };
  switch (name) {
    case "dishwasher":
      shell();
      // Rack in plan. The open arcs are the rims of upright plates.
      box(0.12, 0.095, 0.88, 0.7, 0.075, blank);
      for (const y of [0.216, 0.337, 0.458, 0.579]) arc(0.25, y, 0.75, -0.048);
      across(0.79, 0);
      box(0.28, 0.85, 0.72, 0.928, 0.038, blank);
      break;
    case "fridge":
      // Keep the existing asymmetric division for wide side-by-side models.
      shell(0.055);
      for (const x of [0.3, 0.4, 0.5, 0.6, 0.7]) line(x, 0.09, x, 0.205);
      across(0.78, 0);
      if (frame.w * 10 >= frame.h * 14) {
        line(0.3, 0.78, 0.3, 1);
        across(0.89, 0.48, 0.83);
      } else ribbon(0.24, 0.85, 0.76, 0.91, -0.027, -0.027, blank);
      break;
    case "wardrobe": {
      shell(0.015);
      const bays = clampCount(frame.w / (0.875 * frame.h), 1, 5);
      across(0.87, 0);
      for (let i = 0; i < bays; i++) {
        const f = (u: number) => (i + u) / bays;
        if (i) line(f(0), 0, f(0), 0.87);
        across(0.44, f(0.09), f(0.91), true);
        for (const k of [-1, 0, 1]) line(f(0.5 + 0.19 * k), 0.145, f(0.5 + 0.266 * k), 0.745);
        across(0.935, f(0.33), f(0.67));
      }
      break;
    }
    case "desk":
      shell();
      dashedPoly(g, rectPoly(rect(0.713, 0.103, 0.951, 0.89)), "none", "extraThin");
      across(0.532, 0.713, 0.951, true);
      box(0.302, 0.142, 0.438, 0.365, 0.04, body);
      box(0.151, 0.165, 0.589, 0.238, 0.032, blank);
      box(0.212, 0.565, 0.528, 0.757, 0.03, blank);
      across(0.686, 0.297, 0.443);
      break;
    case "dryer":
      shell();
      across(0.192, 0);
      g.ring(at(0.5, 0.098), s * 0.049, "extraThin");
      g.dot(at(0.5, 0.534), s * 0.285, blank, "thin");
      arc(0.277, 0.63, 0.723, -0.06);
      for (const x of [0.39, 0.5, 0.61]) line(x, 0.708, x, 0.762);
      across(0.906, 0.324);
      break;
    case "chair":
      g.path(roundedRectPath(rect(0.046, 0.068, 0.954, 1), [0.31 * s, 0.31 * s, 0.15 * s, 0.15 * s]), basin);
      ribbon(0, 0.162, 1, 0.27, 0.139, 0.132, body, true);
      break;
    case "sofa":
    case "loveseat":
    case "armchair": {
      shell(0.119);
      const arm = name === "armchair" ? 0.172 : Math.min(0.23, (0.142 * h) / w);
      const n = name === "armchair" ? 1 : name === "loveseat" ? 2 : clampCount((w - 2 * arm * w) / (0.64 * h), 1, 4);
      // A short curved seam returns into the front of each arm.
      for (const x of [arm * 0.48, 1 - arm * 0.48]) {
        box(x - 0.315 * arm, 0.246, x + 0.315 * arm, 0.911, 0.052, body);
      }
      const pitch = (1 - 2 * arm) / n;
      const seam = (0.016 * s) / w;
      for (let i = 0; i < n; i++) {
        const a = arm + pitch * i + seam,
          b = arm + pitch * (i + 1) - seam;
        cushion(a, 0.314, b, 0.938, 0.018);
        cushion(a, 0.079, b, 0.232, 0.021);
      }

      break;
    }
    case "daybed":
      shell(0.1);
      box(0.106, 0.135, 0.894, 0.955, 0.085, basin);
      for (const x of [0.127, 0.873]) box(x - 0.052, 0.203, x + 0.052, 0.9, 0.115, blank);
      break;
    case "bench":
      shell(0.07);
      for (const x of [0.088, 0.912]) line(x, 0, x, 1);
      for (const y of [1 / 3, 2 / 3]) across(y, 0.088);
      break;
    case "office_chair":
      g.path(roundedRectPath(rect(0.154, 0.17, 0.846, 0.828), [0.23 * s, 0.23 * s, 0.154 * s, 0.154 * s]), basin);
      for (const side of [-1, 1]) {
        line(0.5 + 0.157 * side, 0.818, 0.5 + 0.288 * side, 0.928);
        dot(0.5 + 0.288 * side, 0.928, 0.03);
        line(0.5 + 0.354 * side, 0.484, 0.5 + 0.403 * side, 0.484);
      }
      ribbon(0.088, 0.217, 0.912, 0.34, 0.19, 0.144, body, true);
      for (const x of [0.059, 0.941]) box(x - 0.055, 0.37, x + 0.055, 0.768, 0.047, body, true);
      break;
    case "crib": {
      shell(0.07);
      box(0.123, 0.065, 0.877, 0.935, 0.08, basin);
      across(0.378, 0.123);
      arc(0.123, 0.443, 0.877, -0.032);
      const count = clampCount((4 * h) / w, 4, 9);
      for (let i = 0; i < count; i++) {
        const y = 0.138 + (0.724 * i) / (count - 1);
        line(0, y, 0.123, y);
        line(0.877, y, 1, y);
      }
      break;
    }
    case "bunk_bed":
      shell(0.034);
      box(0.125, 0.066, 0.875, 0.794, 0.045, basin);
      cushion(0.207, 0.098, 0.793, 0.22, 0.017, blank);
      across(0.282, 0.125);
      across(0.329, 0.125);
      for (const x of [0.062, 0.938]) line(x, 0.054, x, 0.796, true);
      for (const x of [0.273, 0.727]) line(x, 0.796, x, 1);
      for (const y of [0.844, 0.892, 0.94]) across(y, 0.273);
      break;
    case "vanity": {
      shell(0.034);
      // A dressing mirror in plan, flanked by symmetrical storage.
      ribbon(0.251, 0.166, 0.749, 0.254, 0.085, 0.085, "none");
      const mirror = g.nodes[g.nodes.length - 1]!;
      mirror.lineType = "dashed";
      mirror.paint.dash = dashedPattern(g.sizes);
      for (const x of [0.118, 0.882]) {
        box(x - 0.087, 0.084, x + 0.087, 0.912, 0.03, body);
        across(0.771, x - 0.042, x + 0.042);
      }
      g.dot(at(0.5, 0.63), 0.28 * s, basin, "thin");
      g.ring(at(0.5, 0.63), 0.204 * s, "extraThin");
      break;
    }
    case "bookshelf":
      shell(0.015);
      across(0.113, 0);
      for (const side of [-1, 1]) {
        const X = (d: number) => 0.5 + side * d;
        const xs = [0.042, 0.126, 0.217, 0.282];
        for (const [i, front] of [0.735, 0.872, 0.785].entries()) {
          const a = X(xs[i]!),
            b = X(xs[i + 1]!);
          box(Math.min(a, b), 0.113, Math.max(a, b), front, 0.012, blank);
        }
        g.poly([at(X(0.294), 0.165), at(X(0.356), 0.113), at(X(0.439), 0.8), at(X(0.377), 0.852)], blank, "extraThin");
      }
      box(0.458, 0.113, 0.542, 0.844, 0.012, blank);
      break;
    case "locker": {
      shell(0.021);
      const n = clampCount(w / h, 2, 5);
      for (let i = 0; i < n; i++) {
        if (i) line(i / n, 0, i / n, 1);
        for (const y of [0.18, 0.29, 0.4]) across(y, (i + 0.26) / n, (i + 0.74) / n);
        dot((i + 0.5) / n, 0.799, 0.04);
      }
      break;
    }
    case "server_rack":
      shell(0.026);
      across(0.085, 0);
      across(0.871, 0);
      for (const x of [0.14, 0.86]) line(x, 0.085, x, 0.871, true);
      for (const y of [0.282, 0.665]) {
        g.ring(at(0.5, y), 0.223 * s, "extraThin");
        dot(0.5, y, 0.04);
        for (const side of [-1, 1])
          for (const d of [-1, 1]) line(0.5 + side * 0.05, y + d * 0.03, 0.5 + side * 0.15, y + d * 0.09);
      }
      across(0.931, 0.35);
      break;
    case "treadmill":
      shell(0.09);
      box(0.166, 0.195, 0.834, 0.939, 0.035, basin);
      for (const x of [0.074, 0.926]) box(x - 0.044, 0.18, x + 0.044, 0.436, 0.038, body, true);
      box(0.067, 0.045, 0.933, 0.205, 0.092, body, true);
      box(0.315, 0.085, 0.685, 0.16, 0.032, blank);
      for (const x of [0.185, 0.815]) dot(x, 0.124, 0.032);
      across(0.897, 0.166);
      break;
    case "printer":
      shell(0.048);
      box(0.126, 0.14, 0.874, 0.573, 0.042, body);
      box(0.2, 0.046, 0.8, 0.466, 0.008, blank);
      across(0.153, 0.302);
      across(0.233, 0.302);
      across(0.716, 0);
      box(0.324, 0.794, 0.676, 0.917, 0.024, basin);
      for (const x of [0.185, 0.815]) dot(x, 0.856, 0.026);
      break;
    case "condenser":
      shell(0.058);
      across(0.133, 0.033);
      g.dot(at(0.5, 0.558), 0.337 * s, basin, "thin");
      dot(0.5, 0.558, 0.05);
      for (const u of [-1, 1])
        for (const v of [-1, 1]) {
          const a = at(0.5 + u * 0.03, 0.558 + v * 0.047),
            b = at(0.5 + u * 0.085, 0.558 + v * 0.209);
          g.path({ start: a, edges: [...bulgeArc(a, b, 0.048 * s), ...bulgeArc(b, a, 0.048 * s)] }, blank, "extraThin");
        }
      for (const side of [-1, 1]) {
        for (const u of [0.093, 0.15, 0.207, 0.264]) line(0.5 + side * (0.5 - u), 0.32, 0.5 + side * (0.5 - u), 0.817);
      }
      break;
    case "bidet":
      g.path(roundedRectPath(rect(0, 0, 1, 1), [0.161 * s, 0.161 * s, 0.5 * s, 0.5 * s]), body);
      oval(0.5, 0.609, 0.369, 0.304, blank);
      g.ring(at(0.5, 0.137), 0.056 * s, "extraThin");
      line(0.5, 0.193, 0.5, 0.395);
      for (const x of [0.252, 0.748]) dot(x, 0.137, 0.043);
      dot(0.5, 0.568, 0.041);
      break;
    case "laundry_sink":
      shell(0.044);
      box(0.092, 0.216, 0.908, 0.927, 0.114, basin, true);
      g.ring(at(0.5, 0.103), 0.046 * s, "extraThin");
      line(0.5, 0.149, 0.5, 0.371);
      g.ring(at(0.5, 0.51), 0.048 * s, "extraThin");
      for (const y of [0.692, 0.786]) across(y, 0.195);
      break;
    case "bicycle": {
      const tyre = g.fillFor(g.material?.secondary);
      for (const y of [0.0, 0.637]) box(0.457, y, 0.543, y + 0.363, 0.041, tyre, true);
      for (const side of [-1, 1]) {
        line(0.5, 0.178, 0.5 + side * 0.078, 0.358);
        line(0.5 + side * 0.078, 0.358, 0.5, 0.47);
      }
      line(0.5, 0.33, 0.5, 0.752);
      oval(0.5, 0.307, 0.131, 0.068, body, true);
      across(0.477, 0.253);
      for (const x of [0.217, 0.783]) box(x - 0.062, 0.451, x + 0.062, 0.503, 0.022, body);
      ribbon(0.033, 0.646, 0.967, 0.678, -0.133, -0.133, body, true);
      for (const side of [-1, 1]) line(0.5 + 0.322 * side, 0.675, 0.5 + 0.322 * side, 0.708);
      break;
    }
  }
  return g.nodes;
}

// Observe the same reflected marks as the compiler, and include half the pen in the study bounds.
function inspect(name: string, nodes: SceneNode[], original: SceneNode[], r: Rect) {
  const handed = (ns: SceneNode[]) =>
    !marksEqual(
      ns,
      ns.map((n) => mirrorNode(n, r.x + r.w / 2)),
    );
  if (handed(nodes) !== handed(original)) throw Error(name + " mirror changed");
  for (const n of nodes) {
    const p = n.prim;
    const pts =
      p.t === "path"
        ? pathExtentPoints(p)
        : p.t === "circle"
          ? [
              { x: p.center.x - p.r, y: p.center.y - p.r },
              { x: p.center.x + p.r, y: p.center.y + p.r },
            ]
          : p.t === "polygon"
            ? p.pts
            : p.t === "line"
              ? [p.a, p.b]
              : p.t === "arc"
                ? pathExtentPoints({ t: "path", loops: [{ start: p.start, edges: [{ ...p, to: p.end }] }] })
                : [];
    const bleed = (n.paint.width ?? 0) / 2;
    if (
      !pts.length ||
      pts.some(
        ({ x, y }) => !(x >= r.x + bleed && x <= r.x + r.w - bleed && y >= r.y + bleed && y <= r.y + r.h - bleed),
      )
    )
      throw Error(name + " ink outside");
  }
}

function symbols(name: Family, scale: number, theme: string) {
  const spec = specimen(name, scale, theme);
  const { scene, errors } = compile(spec.source);
  if (!scene || errors.length) throw Error(name);
  const [w, h] = specimenSize(name);
  const frame = { x: spec.crop[0] * 2, y: spec.crop[1] * 2, w, h };
  const before = scene.nodes.filter((n) => n.layer === "furniture");
  const after = study(name, frame, scene);
  if (!after.length) throw Error(name + " incomplete");
  inspect(name, after, before, frame);
  const member = (nodes: SceneNode[]) => {
    const svg = renderSvg({ ...scene, nodes });
    const start = svg.indexOf(">", svg.indexOf("<g id=")) + 1;
    return svg.slice(start, svg.indexOf("</g>", start));
  };
  return { marks: [member(before), member(after)], bg: scene.theme.bg, frame };
}

const pad = (i: number) => String(i).padStart(2, "0");
const root = "review/rm9-299";
const sets = [
  ["default", "dark"],
  ["mono", "blueprint"],
  ["presentation", "rendered"],
  ["dark", "default"],
  ["blueprint", "mono"],
  ["rendered", "presentation"],
] as const;
async function plate(index: number, themes: (typeof sets)[number]) {
  const [large, small] = themes;
  let page = "";
  const rect = (x: number, y: number, w: number, h: number, fill: string) => {
    page += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}"/>`;
  };
  const ink = "#203743",
    quiet = "#566b73",
    accent = "#036e64";
  const type = (x: number, y: number, size: number, t: string, c = ink, align = "start", bold = false) => {
    page += `<text x="${x}" y="${y}" font-size="${size}" fill="${c}" text-anchor="${align}" font-weight="${bold ? 700 : 400}">${t}</text>`;
  };
  const width = 1160,
    row = 190,
    height = 142 + row * 6 + 22;
  rect(0, 0, width, height, "#ffffff");
  type(32, 39, 18, "ARCHLANG     /     RM9.299", accent, "start", true);
  type(1128, 39, 18, "SYMBOL STUDIES      " + pad(index) + "   /   04", quiet, "end");
  rect(32, 63, 1096, 2, ink);
  type(32, 104, 16, "FAMILY    /    MM", quiet);
  for (const [i, t] of themes.entries()) {
    const cx = i ? 978 : 514;
    type(cx, 94, 16, (i ? "1:100" : "1:50   DETAIL") + "    /    " + t.toUpperCase(), quiet, "middle");
    for (const side of [0, 1])
      type(
        cx + (side - 0.5) * (i ? 162 : 302),
        123,
        17,
        side ? "PROPOSAL" : "CURRENT",
        side ? accent : ink,
        "middle",
        true,
      );
  }
  const start = 6 * (index - 1);
  for (const [k, name] of families.slice(start, start + 6).entries()) {
    const y = 142 + k * row,
      mid = y + row / 2;
    const [w, h] = specimenSize(name);
    type(32, mid - 28, 17, pad(start + k + 1), accent, "start", true);
    type(32, mid + 4, 21, name, ink, "start", true);
    type(32, mid + 34, 16, w + " × " + h, quiet);
    for (const [i, theme] of themes.entries()) {
      const { marks, bg, frame } = symbols(name, i ? 100 : 50, theme);
      rect(i ? 814 : 212, y, i ? 328 : 602, row, bg);
      const zoom = i ? PX_PER_SHEET_MM / 100 : Math.min(258 / w, 150 / h, 0.32);
      for (const [side, svg] of marks.entries()) {
        const x = (i ? 978 : 514) + (side - 0.5) * (i ? 162 : 302);
        page += `<g transform="translate(${x} ${mid}) scale(${zoom}) translate(${-frame.x - w / 2} ${-frame.y - h / 2})">${svg}</g>`;
      }
    }
    rect(32, y, 782, 1, "#ced7d9");
    rect(814, y, 328, 1, small === "dark" || small === "blueprint" ? "#48555f" : "#ced7d9");
  }
  rect(32, height - 22, 1110, 1, ink);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${page}</svg>`;
  const file = join(root, pad(index) + "-" + large + "-" + small + ".png");
  writeFileSync(file, await renderPngFromSvg(svg));
  console.log(file);
}

mkdirSync(root, { recursive: true });
for (const i of process.argv[2] ? [Number(process.argv[2])] : [1, 2, 3, 4]) {
  for (const pair of sets) await plate(i, pair);
}
