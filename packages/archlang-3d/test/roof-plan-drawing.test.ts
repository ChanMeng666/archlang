/**
 * The roof plan's sheet (card DS23, `docs/plans/drawing-set/design/roof-plan.md` §§ 2, 4, 6, 9): the sheet read back
 * off its SVG (`drawing-oracle.ts`) against what `roofPlan` says is seen, with no code of the layout's: every seen
 * line once with its pen and dash, every arrow downhill, every level figure the data's own near its mark, nothing
 * past the sheet's frame and no text on another or on a line. Nine faults planted in a sheet are each found, and
 * only that one. Then issue #1734's plan against § 5's table, the sentences and the ledger, the refusal, the CLI,
 * and one digest a plan.
 */
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { makeVirtualWorld, SHEET_MM } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, buildMesh, drawView, type DrawnView, MAX_VIEW_LOOKS } from "../src/index.js";
import * as adapter from "../src/adapter/adapt.js";
import { buildManifest } from "../src/cli/manifest.js";
import { main } from "../src/cli/run.js";
import { widthOf } from "../src/drawing/style.js";
import { drawRoofPlan, planExtent } from "../src/roofplan/draw.js";
import { type CountShares, type RoofPlan, roofPlan, roofPlanLooks } from "../src/roofplan/plan.js";
import type { Pt, Scene3D } from "../src/scene3d/types.js";
import { AS_PRINTED, levelFigure, zeroOf } from "../src/section/draw.js";
import { surfacesOf, visibleDetails } from "./roof-plan-oracle.js";
import { REPO, WORLD } from "./corpus.js";
import { readSheet, type Sheet, type SvgLine, type SvgText } from "./drawing-oracle.js";

const ROOFS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const CORE = join(REPO, "test", "fixtures", "roof-planes");
/** Every plan that declares roof planes: § 9's seven, `gable-attic`, the six added in geometry review and the hip roofs. */
const PLANS: Readonly<Record<string, string>> = {
  "main-and-wing": join(ROOFS, "main-and-wing.arch"),
  "gable-cottage": join(ROOFS, "gable-cottage.arch"),
  "mono-canopy": join(ROOFS, "mono-canopy.arch"),
  veranda: join(ROOFS, "veranda.arch"),
  "window-gable": join(ROOFS, "window-gable.arch"),
  "window-mono": join(ROOFS, "window-mono.arch"),
  "window-covered": join(ROOFS, "window-covered.arch"),
  "window-wall": join(ROOFS, "window-wall.arch"),
  "window-rotated": join(ROOFS, "window-rotated.arch"),
  "window-hip": join(ROOFS, "window-hip.arch"),
  "hip-four": join(ROOFS, "hip-four.arch"),
  "hip-point": join(ROOFS, "hip-point.arch"),
  "hip-rotated": join(ROOFS, "hip-rotated.arch"),
  "hip-covered": join(ROOFS, "hip-covered.arch"),
  "hip-wall": join(ROOFS, "hip-wall.arch"),
  "hip-shared": join(ROOFS, "hip-shared.arch"),
  "hip-25": join(ROOFS, "hip-25.arch"),
  "hip-10": join(ROOFS, "hip-10.arch"),
  "entry-canopy": join(CORE, "entry-canopy.arch"),
  "gable-room": join(CORE, "gable-room.arch"),
  "measured-living-room": join(CORE, "measured-living-room.arch"),
  "gable-attic": join(ROOFS, "gable-attic.arch"),
  parapet: join(ROOFS, "parapet.arch"),
  courtyard: join(ROOFS, "courtyard.arch"),
  "set-back": join(ROOFS, "set-back.arch"),
  "low-wall": join(ROOFS, "low-wall.arch"),
  "roof-on-wall-face": join(ROOFS, "roof-on-wall-face.arch"),
  "flush-pair": join(ROOFS, "flush-pair.arch"),
};
const NAMES = Object.keys(PLANS).map((n) => [n] as const);
const LANEWAY = join(REPO, "examples", "laneway-house.arch");

interface Drawn {
  src: string;
  scene: Scene3D;
  zero: number;
  rp: RoofPlan;
  d: DrawnView;
}
const once = new Map<string, Drawn>();
/** A plan drawn, and its data worked out, once for the whole file. */
function drawn(name: string): Drawn {
  const had = once.get(name);
  if (had) return had;
  const out = drawSource(readFileSync(PLANS[name] as string, "utf8"));
  once.set(name, out);
  return out;
}
function drawSource(src: string): Drawn {
  const a = adaptPlan(src, { world: WORLD });
  if (!a.ok) throw new Error(a.refusal.code);
  const rp = roofPlan(a.scene);
  if ("invalidJoin" in rp) throw new Error(rp.message);
  if ("tooLarge" in rp) throw new Error("too large");
  const d = drawView(src, { kind: "roof-plan" }, { world: WORLD });
  if (!d.ok) throw new Error(`${d.refusal.code}: ${d.refusal.message}`);
  return { src, scene: a.scene, zero: zeroOf(a.scene, a.storeys), rp, d };
}

// ---- The oracle: the sheet against the data, sharing nothing with the layout. -----------------------------------

/** The pens of § 4's table, by the class a line is drawn under. */
const OUTLINE = 0.35;
const PEN: Readonly<Record<string, { width: number; dashed: boolean }>> = {
  "wall-face": { width: SHEET_MM.thin, dashed: true },
  "wall-face-open": { width: OUTLINE, dashed: false },
  "outline-only": { width: SHEET_MM.thin, dashed: false },
  "roof-outline": { width: OUTLINE, dashed: false },
  "roof-window": { width: SHEET_MM.thin, dashed: false },
  hip: { width: SHEET_MM.thin, dashed: false },
  ridge: { width: OUTLINE, dashed: false },
  "wall-top": { width: OUTLINE, dashed: false },
  arrows: { width: SHEET_MM.thin, dashed: false },
};
const FIGURE = /^(?:\S+ )?([±+-]\d+\.\d{3})$/;
const PITCH = /^\d+(?:\.\d)?°$/;
type Rect = [number, number, number, number];
type Fault = "line" | "pen" | "arrow" | "level" | "frame" | "overlap";

/** A text's room on the sheet, by the widths the sheet is laid out with: a cap above its baseline, a descender below. */
function rectOf(t: SvgText): Rect {
  const w = widthOf(t.text, t.size);
  const x = t.anchor === "middle" ? t.x - w / 2 : t.anchor === "end" ? t.x - w : t.x;
  return [x, t.y - 0.8 * t.size, x + w, t.y + 0.2 * t.size];
}
/** Whether a segment comes into a rectangle: sampled finely, so no clipping code is shared with the sheet's. */
function touches(l: SvgLine, [a, b, c, d]: Rect): boolean {
  for (let i = 0; i <= 400; i++) {
    const [x, y] = [l.x0 + ((l.x1 - l.x0) * i) / 400, l.y0 + ((l.y1 - l.y0) * i) / 400];
    if (x > a && x < c && y > b && y < d) return true;
  }
  return false;
}
/** Inside a polygon or on its edge (to 2 µm): its own ray cast. */
function within(ring: readonly Pt[], [x, y]: [number, number]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as Pt;
    const [xj, yj] = ring[j] as Pt;
    const [dx, dy] = [xj - xi, yj - yi];
    const len = Math.hypot(dx, dy);
    const t = ((x - xi) * dx + (y - yi) * dy) / (len * len);
    if (t >= 0 && t <= 1 && Math.abs((x - xi) * dy - (y - yi) * dx) / len <= 2) return true;
    if (yi > y !== yj > y && x < xi + ((y - yi) * dx) / dy) inside = !inside;
  }
  return inside;
}
/** A plane's height at a plan point, from three of its corners. */
function heightOn(ring: readonly Pt[], z: readonly number[], [x, y]: [number, number]): number {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const [a, b, c] = [ring[i], ring[(i + 1) % n], ring[(i + 2) % n]] as [Pt, Pt, Pt];
    const [za, zb, zc] = [z[i], z[(i + 1) % n], z[(i + 2) % n]] as [number, number, number];
    const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    if (Math.abs(det) < 1) continue;
    const gx = ((zb - za) * (c[1] - a[1]) - (zc - za) * (b[1] - a[1])) / det;
    const gy = ((b[0] - a[0]) * (zc - za) - (c[0] - a[0]) * (zb - za)) / det;
    return za + gx * (x - a[0]) + gy * (y - a[1]);
  }
  throw new Error("a plane with no area");
}

/** Everything wrong with `svg` as the sheet of `x`, each tagged by the kind of fault. */
function faultsOf(svg: string, x: Drawn): Array<[Fault, string]> {
  const out: Array<[Fault, string]> = [];
  const s: Sheet = readSheet(svg);
  const per = s.denom * 1000;
  const { rp } = x;
  // Where plan (µm) is on the sheet: the scale from the file, the offset from the least corner of what is drawn.
  const data: Array<[string, Pt, Pt]> = [
    ...rp.wallFaces.map((f): [string, Pt, Pt] => [f.under ? "wall-face" : "wall-face-open", f.a, f.b]),
    ...rp.outlines.map((l): [string, Pt, Pt] => ["outline-only", l.a, l.b]),
    ...visibleDetails(surfacesOf(x.src, WORLD, x.scene)),
    ...rp.lines
      .filter((l) => l.kind !== "hip" && l.kind !== "ridge" && l.kind !== "valley")
      .map((l): [string, Pt, Pt] => ["roof-outline", l.a, l.b]),
    ...rp.wallTops.map((l): [string, Pt, Pt] => ["wall-top", l.a, l.b]),
  ];
  const drawnLines = s.lines.filter((l) => l.layer === "below" || l.layer === "roof");
  const least = (xs: number[]): number => xs.reduce((m, v) => Math.min(m, v), Number.POSITIVE_INFINITY);
  const ox = least(drawnLines.flatMap((l) => [l.x0, l.x1])) - least(data.flatMap(([, a, b]) => [a[0], b[0]])) / per;
  const oy = least(drawnLines.flatMap((l) => [l.y0, l.y1])) - least(data.flatMap(([, a, b]) => [a[1], b[1]])) / per;
  const toSheet = (p: Pt): [number, number] => [ox + p[0] / per, oy + p[1] / per];
  const toPlan = (x0: number, y0: number): [number, number] => [(x0 - ox) * per, (y0 - oy) * per];
  const near = (p: [number, number], q: [number, number]): boolean =>
    Math.abs(p[0] - q[0]) <= 0.003 && Math.abs(p[1] - q[1]) <= 0.003;

  // Every seen line of the data once, under its class; nothing else drawn there.
  const left = [...drawnLines];
  for (const [cls, a, b] of data) {
    const [p, q] = [toSheet(a), toSheet(b)];
    const i = left.findIndex(
      (l) =>
        l.name === cls &&
        ((cls !== "hip" && cls !== "roof-window") || l.layer === "roof") &&
        ((near([l.x0, l.y0], p) && near([l.x1, l.y1], q)) || (near([l.x0, l.y0], q) && near([l.x1, l.y1], p))),
    );
    if (i < 0) out.push(["line", `${cls} ${a}–${b} not drawn`]);
    else left.splice(i, 1);
  }
  for (const l of left) out.push(["line", `${l.name} (${l.x0},${l.y0})–(${l.x1},${l.y1}) drawn, not in the data`]);
  // Each line's pen and dash.
  for (const l of s.lines.filter((l) => PEN[l.name])) {
    const pen = PEN[l.name] as { width: number; dashed: boolean };
    if (l.width !== pen.width || (l.dash !== "") !== pen.dashed)
      out.push(["pen", `${l.name}: width ${l.width}, dash "${l.dash}"`]);
  }

  // Arrows: in threes (a shaft and two barbs) meeting at the tip; the tip downhill of the tail on one plane.
  const arrows = s.lines.filter((l) => l.name === "arrows");
  const planes = x.scene.levels.flatMap((lv) =>
    lv.roofs.flatMap((r) => (r.planes ?? []).map((p) => ({ ring: p.ring, z: p.z.map((v) => v + lv.elevation) }))),
  );
  const want = rp.faces.filter((f) => f.arrow).length;
  if (arrows.length !== 3 * want) out.push(["arrow", `${arrows.length / 3} arrows drawn, ${want} in the data`]);
  for (let k = 0; k + 2 < arrows.length; k += 3) {
    const [a, b, c] = arrows.slice(k, k + 3) as [SvgLine, SvgLine, SvgLine];
    const ends = (l: SvgLine): Array<[number, number]> => [
      [l.x0, l.y0],
      [l.x1, l.y1],
    ];
    const tip = ends(a).find((p) => ends(b).some((q) => near(p, q)) && ends(c).some((q) => near(p, q)));
    if (!tip) {
      out.push(["arrow", `arrow ${k / 3}: no tip`]);
      continue;
    }
    // The shaft is the longest of the three; its other end is the tail.
    const shaft = [a, b, c].reduce((m, l) =>
      Math.hypot(l.x1 - l.x0, l.y1 - l.y0) > Math.hypot(m.x1 - m.x0, m.y1 - m.y0) ? l : m,
    );
    const tail = ends(shaft).find((p) => !near(p, tip)) as [number, number];
    const len = Math.hypot(tail[0] - tip[0], tail[1] - tip[1]);
    if (len < 4 - 0.01 || len > 12 + 0.01) out.push(["arrow", `arrow ${k / 3}: ${len} mm long`]);
    const [pt, pl] = [toPlan(...tip), toPlan(...tail)];
    const downhill = planes.some(
      (p) => within(p.ring, pt) && within(p.ring, pl) && heightOn(p.ring, p.z, pt) < heightOn(p.ring, p.z, pl),
    );
    if (!downhill) out.push(["arrow", `arrow ${k / 3}: its tip is not downhill of its tail`]);
  }

  // Level figures: each mark's own figure, near its mark; none other. Pitches: one a face, its own.
  const figures = s.texts.filter((t) => FIGURE.test(t.text));
  const used = new Set<SvgText>();
  for (const m of rp.marks) {
    const fig = levelFigure(m.z - x.zero, AS_PRINTED);
    const text = m.kind === "wall-top" ? `${m.wall?.id} ${fig}` : fig;
    const [px, py] = toSheet(m.at);
    const reach = 1.5 * widthOf(text, 2.5) + 7;
    const t = figures.find((f) => !used.has(f) && f.text === text && Math.hypot(f.x - px, f.y - py) <= reach);
    if (t) used.add(t);
    else out.push(["level", `${m.kind} ${text} at ${m.at} not written near it`]);
  }
  for (const f of figures) if (!used.has(f)) out.push(["level", `${f.text} written for no mark`]);
  const pitches = s.texts.filter((t) => PITCH.test(t.text)).map((t) => t.text);
  const placedPitches = rp.faces.filter((f) => f.arrow).map((f) => `${f.pitch}°`);
  if ([...pitches].sort().join() !== [...placedPitches].sort().join())
    out.push(["level", `pitches ${pitches} against ${placedPitches}`]);

  // Inside the frame: the page less its margin.
  const m = SHEET_MM.margin;
  const off = (xx: number, yy: number): boolean => xx < m || yy < m || xx > s.w - m || yy > s.h - m;
  for (const l of s.lines) if (off(l.x0, l.y0) || off(l.x1, l.y1)) out.push(["frame", `${l.name} off the frame`]);
  for (const c of s.circles) if (off(c.x - c.r, c.y - c.r) || off(c.x + c.r, c.y + c.r)) out.push(["frame", "circle"]);
  for (const t of s.texts) {
    const r = rectOf(t);
    if (off(r[0], r[1]) || off(r[2], r[3])) out.push(["frame", `${t.text} off the frame`]);
  }
  // No text on another, and no level figure, pitch or north letter on a line.
  const rects = s.texts.map(rectOf);
  for (let i = 0; i < rects.length; i++)
    for (let j = i + 1; j < rects.length; j++) {
      const [a, b] = [rects[i] as Rect, rects[j] as Rect];
      if (!(a[2] <= b[0] || b[2] <= a[0] || a[3] <= b[1] || b[3] <= a[1]))
        out.push(["overlap", `${s.texts[i]?.text} | ${s.texts[j]?.text}`]);
    }
  s.texts.forEach((t, i) => {
    if (!FIGURE.test(t.text) && !PITCH.test(t.text) && t.text !== "N") return;
    const hit = s.lines.find((l) =>
      l.layer !== "annotation" || l.name === "arrows" ? touches(l, rects[i] as Rect) : false,
    );
    if (hit) out.push(["overlap", `${t.text} on a ${hit.name} line`]);
  });
  return out;
}

describe("the sheet says what the data says", () => {
  it.each(NAMES)(
    "%s",
    (name) => {
      const x = drawn(name);
      expect(
        x.d.assumptions.filter((a) => a.rule === "roof-plan-text-omitted" || a.rule === "roof-plan-arrow-omitted"),
      ).toEqual([]);
      expect(faultsOf(x.d.svg, x)).toEqual([]);
      const s = readSheet(x.d.svg);
      expect(s.layers).toEqual(["below", "roof", "annotation"]);
      const said = s.texts.map((t) => t.text);
      expect(said).toContain("示意，非施工图");
      expect(said).toContain("Schematic, not for construction");
      expect(said).toContain(`屋顶平面图  Roof plan  1:${s.denom}`);
      // Every sentence is on the sheet, its rows run on.
      const all = said.join("").replace(/\s/g, "");
      for (const n of x.d.notes) expect(all).toContain(`${n.zh}${n.en}`.replace(/\s/g, ""));
    },
    30_000,
  );

  it.each(["hip-25", "hip-10"])("%s prints one ridge and its level", (name) => {
    const s = readSheet(drawn(name).d.svg);
    expect(s.lines.filter((l) => l.name === "ridge")).toHaveLength(1);
    expect(s.texts.filter((t) => t.text === "+6.500")).toHaveLength(1);
  });

  it("one missing, dashed or doubled hip is found independently of the layout", () => {
    const x = drawn("hip-four");
    const svg = x.d.svg;
    const fault = (bad: string) => faultsOf(bad, x).map(([kind]) => kind);
    // Split out just the first subpath, leaving the other three and their pen alone.
    const first = /(<path class="hip" d=")(M[^M"]+)(M[^"]*)(" stroke-width="[^"]+")\/>/;
    expect(fault(svg)).toEqual([]);
    expect(fault(svg.replace(first, "$1$3$4/>"))).toEqual(["line"]);
    expect(fault(svg.replace(first, '$1$2$4 stroke-dasharray="2 1"/>$1$3$4/>'))).toEqual(["pen"]);
    expect(fault(svg.replace(first, "$1$2$2$3$4/>"))).toEqual(["line"]);
    expect(fault(svg)).toEqual([]);
  }, 30_000);

  it("the faults found are real: each fault planted in a sheet is found, and only that one", () => {
    const x = drawn("main-and-wing");
    const svg = x.d.svg;
    const kinds = (bad: string): Fault[] => [...new Set(faultsOf(bad, x).map(([k]) => k))];
    // Remove a ridge, move the north letter off the sheet, double-print the plan name.
    const missing = svg.replace(/(<path class="ridge" d=")M[^M"]+/, "$1");
    expect(kinds(missing)).toEqual(["line"]);
    const outside = svg.replace(/<text x="[^"]+"([^>]*>N<)/, '<text x="0"$1');
    expect(kinds(outside)).toEqual(["frame"]);
    const doubled = svg.replace(/<text [^>]*>Main gable with a wing<\/text>/, "$&$&");
    expect(kinds(doubled)).toEqual(["overlap"]);
    const ridge = readSheet(svg).lines.find((l) => l.name === "ridge" && l.y0 === l.y1);
    if (!ridge) throw new Error("missing horizontal ridge");
    const through = svg.replace(/(<text x="[^"]+" y=")[^"]+("[^>]*>\+4\.249<)/, `$1${ridge.y0}$2`);
    expect(faultsOf(through, x)).toEqual([["overlap", "+4.249 on a ridge line"]]);
    // A dashed line drawn solid.
    const solid = svg.replace(/(class="wall-face" d="[^"]*" stroke-width="[^"]*") stroke-dasharray="[^"]*"/, "$1");
    expect(solid).not.toBe(svg);
    expect(kinds(solid)).toEqual(["pen"]);
    // A level figure from the wrong mark: the first eaves written with the ridge's height.
    const wrong = svg.replace(/>\+1\.250</, ">+4.249<");
    expect(wrong).not.toBe(svg);
    expect(kinds(wrong)).toEqual(["level"]);
    // An arrow turned round on the sheet: its barbs moved to the tail's end.
    const turned = svg.replace(/(class="arrows" d=")([^"]*)"/, (_, head: string, d: string) => {
      const segs = d.match(/M[^M]+/g) as string[];
      // `M x y` then `H x`, `V y` or `L x y`: each as its two ends.
      const pts = segs.slice(0, 3).map((g) => {
        const [, x0, y0, op, u, v] = /^M(\S+) ([^\sHVL]+)([HVL])(\S+)(?: (\S+))?$/.exec(g) as string[];
        const [a, b] = [Number(x0), Number(y0)];
        return op === "H" ? [a, b, Number(u), b] : op === "V" ? [a, b, a, Number(u)] : [a, b, Number(u), Number(v)];
      });
      const [[ex, ey, px, py]] = pts as [[number, number, number, number]];
      const flip = pts.slice(1).map(([, , bx, by]) => {
        const [qx, qy] = [ex - ((bx as number) - px), ey - ((by as number) - py)];
        return `M${ex} ${ey}L${Math.round(qx * 1000) / 1000} ${Math.round(qy * 1000) / 1000}`;
      });
      return `${head}M${px} ${py}L${ex} ${ey}${flip.join("")}${segs.slice(3).join("")}"`;
    });
    expect(turned).not.toBe(svg);
    expect(kinds(turned)).toEqual(["arrow"]);
  });
});

function placedSheet(source: string, transform: string) {
  const world = makeVirtualWorld({ "fixture.arch": source });
  const r = drawRoofPlan(
    `plan "Placed" { units mm
    import "fixture.arch" as m
    place m() as g at (0,0) ${transform}
  }`,
    { world },
  );
  if (!r.ok) throw new Error(r.refusal.message);
  return { sheet: readSheet(r.svg), ledger: r.assumptions };
}

describe("labels on their own surfaces", () => {
  const narrow = `plan "Narrow strip" {
    units mm
    wall id=shell exterior thickness 200 { (-3500,500) (-1500,500) (-1500,2500) (-3500,2500) close }
    roof polygon (0,0) (6000,0) (6000,3000) (0,3000) rise down pitch 10 eaves 3000
    roof polygon (-4000,-3000) (6000,-3000) (6000,0) (-4000,0) rise up pitch 5 eaves 2500
    roof polygon (-500,50) (6500,50) (6500,3500) (-500,3500) rise down pitch 45 eaves 2943
  }`;

  it.each(["", "mirror x", "rotate 90"])(
    "side canopy %s: the high side never labels the house",
    (transform) => {
      const { sheet, ledger } = placedSheet(
        `plan "Side canopy" { units mm
      wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      roof polygon (0,0) (20000,0) (20000,14000) (0,14000) rise up pitch 10 eaves 4000
      roof polygon (20000,3000) (20900,3000) (20900,10000) (20000,10000) rise left pitch 10 eaves 2400
    }`,
        transform,
      );
      expect(sheet.denom).toBe(100);
      const t = sheet.texts.find((t) => t.text === "+2.559");
      if (transform === "rotate 90") {
        if (!t) throw new Error("missing level on turned canopy");
        const bottom = Math.max(...sheet.lines.filter((l) => l.name === "roof-outline").flatMap((l) => [l.y0, l.y1]));
        expect(rectOf(t)[1]).toBeGreaterThan(bottom - 900 / sheet.denom);
        expect(rectOf(t)[3]).toBeLessThan(bottom);
      } else {
        expect(t).toBeUndefined();
        expect(ledger).toContainEqual(
          expect.objectContaining({
            rule: "roof-plan-text-omitted",
            value: expect.objectContaining({ text: "+2.559" }),
          }),
        );
      }
    },
    30_000,
  );

  it("slides past the first clear centre when the left corners are on the higher slope", () => {
    const source = narrow
      .replaceAll(",50)", ",15)")
      .replaceAll("6500", "6000")
      .replace("rise down pitch 45 eaves 2943", "rise left pitch 45 eaves 10");
    const r = drawRoofPlan(source);
    if (!r.ok) throw new Error(r.refusal.message);
    const sheet = readSheet(r.svg);
    const t = sheet.texts.find((t) => t.text === "+3.000");
    if (!t) throw new Error("missing eave");
    const right = Math.max(...sheet.lines.filter((l) => l.name === "roof-outline").flatMap((l) => [l.x0, l.x1]));
    // At x=3010 mm the 45° roof is at +3.000. Further right it is lower
    // everywhere, even at the bottom of the word.
    expect(rectOf(t)[0]).toBeGreaterThan(right - (6000 - 3010) / sheet.denom);
  }, 30_000);

  it("the +3.000 centre stays in the visible strip below the +2.500 roof", () => {
    const r = drawView(narrow, { kind: "roof-plan" });
    if (!r.ok) throw new Error(r.refusal.message);
    const s = readSheet(r.svg);
    const t = s.texts.find((x) => x.text === "+3.000");
    if (!t) throw new Error("missing eave");
    const top = Math.min(...s.lines.filter((l) => l.name === "roof-outline").map((l) => l.y0));
    const centre = (rectOf(t)[1] + rectOf(t)[3]) / 2;
    // The third slope overtakes the first between 129 and 130 mm from the eave.
    expect((centre - top) * s.denom).toBeGreaterThan(3000);
    expect((centre - top) * s.denom).toBeLessThan(3130);
  });

  it("a small building far from the three roofs is drawn, and the smaller scale leaves out +3.000 (RM9.462)", () => {
    const far = narrow.replace(
      "(-3500,500) (-1500,500) (-1500,2500) (-3500,2500)",
      "(-9000,9000) (-6000,9000) (-6000,11000) (-9000,11000)",
    );
    expect(far).not.toBe(narrow);
    const { rp, d } = drawSource(far);
    // Its outer wall face, 100 out from the wall's line, whole and under no roof.
    const ends = rp.wallFaces.filter((f) => !f.under).flatMap((f) => [f.a, f.b]);
    expect(ends).toHaveLength(8);
    expect(new Set(ends.map(String))).toEqual(
      new Set(["-9100000,8900000", "-5900000,8900000", "-5900000,11100000", "-9100000,11100000"]),
    );
    const sheet = readSheet(d.svg);
    expect(sheet.lines.filter((l) => l.name === "wall-face-open")).toHaveLength(4);
    expect(sheet.denom).toBe(100);
    expect(sheet.texts.map((t) => t.text)).not.toContain("+3.000");
    expect(d.notes.map((n) => n.en)).toContain("Labels omitted for lack of space: 3.");
    expect(sheet.texts.some((t) => t.text.includes("Labels omitted for lack of space: 3."))).toBe(true);
  }, 30_000);

  it("omits the figure when only the neighbouring roofs have room", () => {
    const r = drawView(narrow.replace("2943", "2999"), { kind: "roof-plan" });
    if (!r.ok) throw new Error(r.refusal.message);
    expect(readSheet(r.svg).texts.map((t) => t.text)).not.toContain("+3.000");
    expect(r.assumptions).toContainEqual(
      expect.objectContaining({
        rule: "roof-plan-text-omitted",
        id: "roof_1",
        value: expect.objectContaining({ text: "+3.000" }),
      }),
    );
  });

  it.each(["", "mirror x", "rotate 90"])(
    "blank paper excludes outline-only roofs and wall tops %s",
    (transform) => {
      for (const obstacle of [
        "roof polygon (-500,-4000) (6500,-4000) (6500,0) (-500,0)",
        "wall id=block partition thickness 2000 height 5000 { (0,-1000) (6000,-1000) }",
      ]) {
        const { sheet, ledger } = placedSheet(
          `plan "Narrow canopy" { units mm
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        ${obstacle}
        roof polygon (0,0) (6000,0) (6000,160) (0,160) rise up pitch 5 eaves 2400
      }`,
          transform,
        );
        // 160 mm at 5° adds 14 mm at the obstructed side. The eave still fits.
        expect(sheet.texts.map((t) => t.text)).toContain("+2.400");
        expect(sheet.texts.map((t) => t.text)).not.toContain("+2.414");
        expect(ledger.filter((a) => a.rule === "roof-plan-text-omitted" && a.field === "level")).toMatchObject([
          { value: { text: "+2.414", of: "high side" } },
        ]);
        expect(sheet.texts.some((t) => t.text.includes("Labels omitted for lack of space: 2."))).toBe(true);
      }
    },
    30_000,
  );

  it("puts the short ends' eaves on blank paper outside the hip roof", () => {
    const r = drawView(
      `plan "Shallow ends" {
      units mm
      wall id=shell exterior thickness 200 { (5000,5000) (8000,5000) (8000,8000) (5000,8000) close }
      roof polygon (0,0) (3000,0) (3000,700) (0,700) edges eave eave eave eave pitch 10 eaves 2500
    }`,
      { kind: "roof-plan" },
    );
    if (!r.ok) throw new Error(r.refusal.message);
    const s = readSheet(r.svg);
    const xs = s.lines.filter((l) => l.name === "roof-outline").flatMap((l) => [l.x0, l.x1]);
    const eaves = s.texts.filter((t) => t.text === "+2.500").map(rectOf);
    expect(eaves).toHaveLength(4);
    expect(eaves.some((box) => box[2] < Math.min(...xs))).toBe(true);
    expect(eaves.some((box) => box[0] > Math.max(...xs))).toBe(true);
  });

  it.each([
    "courtyard",
    "set-back",
    "mono-canopy",
    "veranda",
    "entry-canopy",
    "measured-living-room",
    "roof-on-wall-face",
    "flush-pair",
    "hip-four",
    "hip-point",
    "hip-rotated",
    "hip-covered",
  ])(
    "%s: every figure and pitch is over its own visible plane",
    (name) => {
      const { d, scene, zero, rp } = drawn(name);
      const sheet = readSheet(d.svg);
      // Register the drawing by its solid roof outlines, independently of layout and wall padding.
      const edges = sheet.lines.filter((l) => l.name === "roof-outline");
      const scale = sheet.denom * 1000;
      const origin = (i: 0 | 1) =>
        Math.min(...rp.lines.flatMap((l) => [l.a[i], l.b[i]])) -
        scale * Math.min(...edges.flatMap((l) => (i === 0 ? [l.x0, l.x1] : [l.y0, l.y1])));
      const [ox, oy] = [origin(0), origin(1)];
      const labels = sheet.texts.filter((t) => FIGURE.test(t.text) || PITCH.test(t.text));
      const surfaces = scene.levels.flatMap((l) =>
        l.roofs.flatMap((r) => (r.planes ?? []).map((p) => ({ ring: p.ring, z: p.z.map((v) => v + l.elevation) }))),
      );
      for (const f of rp.faces) {
        const ring = scene.levels.find((l) => l.level === f.roof.level)?.roofs[f.roof.roof]?.planes?.[f.plane]?.ring;
        if (!ring) throw new Error("missing plane");
        const marks = rp.marks.filter(
          (m) => m.roof?.level === f.roof.level && m.roof.roof === f.roof.roof && m.plane === f.plane,
        );
        for (const text of [`${f.pitch}°`, ...marks.map((m) => levelFigure(m.z - zero, AS_PRINTED))]) {
          const index = labels.findIndex((t) => {
            if (t.text !== text) return false;
            const [x0, y0, x1, y1] = rectOf(t);
            const own = surfaces.find((s) => s.ring === ring);
            if (!own) return false;
            const samples: Pt[] = [
              [(x0 + x1) / 2, (y0 + y1) / 2],
              [x0, y0],
              [x0, y1],
              [x1, y0],
              [x1, y1],
            ];
            return samples.every(([x, y]) => {
              const p: Pt = [ox + scale * x, oy + scale * y];
              if (!within(ring, p)) return false;
              const z = heightOn(ring, own.z, p);
              return surfaces.every((s) => !within(s.ring, p) || heightOn(s.ring, s.z, p) <= z + 1);
            });
          });
          expect(index, `${f.roof.id} ${text}`).toBeGreaterThanOrEqual(0);
          labels.splice(index, 1);
        }
      }
      expect(labels).toEqual([]);
    },
    30_000,
  );
  it("a pitch beside the last 20 mm of visible eave stays on its side of a shared verge", () => {
    const src = `plan "Close roofs" {
      units mm
      wall id=shell exterior thickness 200 { (-2000,0) (2000,0) (2000,3000) (-2000,3000) close }
      roof polygon (0,0) (2000,0) (2000,3000) (0,3000) rise up pitch 10 eaves 3000
      roof polygon (-2000,0) (0,0) (0,3000) (-2000,3000) rise up pitch 5 eaves 2000
      roof polygon (20,2900) (2100,2900) (2100,3800) (20,3800) rise up pitch 3 eaves 5000
    }`;
    const result = drawView(src, { kind: "roof-plan" });
    if (!result.ok) throw new Error(result.refusal.message);
    const sheet = readSheet(result.svg);
    const left = Math.min(...sheet.lines.filter((l) => l.name === "roof-outline").map((l) => l.x0));
    const verge = left + 2000 / sheet.denom;
    const pitch = sheet.texts.find((t) => t.text === "10°");
    if (!pitch) throw new Error("missing pitch");
    expect(rectOf(pitch)[0]).toBeGreaterThan(verge);
    expect(rectOf(pitch)[2]).toBeLessThan(verge + 2000 / sheet.denom);
  });

  it("crossing slopes: the note reports the missing intersection line at all four courtyard corners", () => {
    const notes = drawn("courtyard").d.notes.filter((n) => n.en.includes("The line where they cross is not drawn."));
    expect(notes).toHaveLength(4);
    for (const n of notes) {
      expect(n.zh).toContain("未画两屋面的交线");
      expect(n.en).not.toContain("each ends at its own outline");
    }
  });
});

describe("north point and letter", () => {
  const source = (setting: string) => drawn("main-and-wing").src.replace("north up", setting);
  const sheetOf = (setting: string) => {
    const r = drawView(source(setting), { kind: "roof-plan" });
    if (!r.ok) throw new Error(r.refusal.message);
    return r.svg;
  };
  it.each([
    ["up", 0],
    ["right", 90],
    ["down", 180],
    ["left", 270],
    ["45", 45],
    ["61", 61],
    ["119", 119],
    ["135", 135],
    ["225", 225],
    ["315", 315],
  ] as const)("%s: letter outside the circle along the bearing", (setting, degrees) => {
    const svg = sheetOf(`north ${setting}`);
    expect(faultsOf(svg, drawn("main-and-wing"))).toEqual([]);
    const s = readSheet(svg);
    expect(s.circles).toHaveLength(1);
    const letters = s.texts.filter((t) => t.text === "N");
    expect(letters).toHaveLength(1);
    const c = s.circles[0] as Sheet["circles"][number];
    const [a, b, x, y] = rectOf(letters[0] as SvgText);
    expect(Math.hypot(Math.max(a - c.x, 0, c.x - x), Math.max(b - c.y, 0, c.y - y))).toBeGreaterThan(c.r);
    const angle = (Math.atan2((a + x) / 2 - c.x, c.y - (b + y) / 2) * 180) / Math.PI;
    // The signed turn between the two, so a bearing of 0 and one a rounding short of 360 are the same.
    expect(((angle - degrees + 540) % 360) - 180).toBeCloseTo(0, 1);
  });
  it.each(["north hidden", "north 30 hidden"])("%s reserves no column", (setting) => {
    expect(sheetOf(setting)).toBe(sheetOf(""));
  });
});

describe("#1734's main gable with a wing, on the sheet (§ 5's table)", () => {
  // Was also a sentence that the meeting is not declared, the wing ending at its own outline (RM9.314).
  it("both ridges, four eaves, the pitches and two valleys as solid thin lines, with nothing to excuse", () => {
    const { d } = drawn("main-and-wing");
    const s = readSheet(d.svg);
    const figures = s.texts.filter((t) => FIGURE.test(t.text)).map((t) => t.text);
    expect(figures.sort()).toEqual(["+1.250", "+1.250", "+2.550", "+2.550", "+3.646", "+4.249"]);
    expect(
      s.texts
        .filter((t) => PITCH.test(t.text))
        .map((t) => t.text)
        .sort(),
    ).toEqual(["20°", "20°", "37°", "37°"]);
    expect(d.sheet).toEqual({ scale: "1:100", w_mm: 210, h_mm: 297, paper: "A4 portrait" });
    expect(d.notes.map((n) => n.en)).toEqual(['Levels in metres from ±0.000, the floor of the storey "Upper floor".']);
    expect(s.lines.filter((l) => l.name === "hip")).toHaveLength(2);
    expect(d.assumptions.filter((a) => a.rule === "roof-valley-from-planes").map((a) => a.id)).toEqual([
      "roof_2",
      "roof_2",
    ]);
    expect(d.assumptions.map((a) => a.rule)).not.toContain("roof-plan-meeting-not-declared");
    // The main roof's north eaves are drawn outside the wing only; the wing's outline whole (§ 5, B).
    const north = s.lines.filter((l) => l.name === "roof-outline" && l.y0 === l.y1);
    expect(north.length).toBeGreaterThanOrEqual(4);
    // The plan writes `north up`: a north point, its letter up the sheet from it.
    expect(s.circles).toHaveLength(1);
    const n = s.texts.find((t) => t.text === "N") as SvgText;
    expect(n.y).toBeLessThan((s.circles[0] as { y: number }).y);
  });

  it("a wing as high as the main roof is not joined, and the sheet still says so", () => {
    // Its ridge, 3200 + tan 20° × 3010 = 4295.6, passes the main one's 4249.1.
    const src = drawn("main-and-wing").src.replace("eaves 2550", "eaves 3200");
    const { d } = drawSource(src);
    expect(readSheet(d.svg).lines.filter((l) => l.name === "hip")).toEqual([]);
    expect(d.notes[1]?.en).toBe(
      "Where roofs roof_1 and roof_2 meet is not declared (no valleys): where they overlap only the higher, roof_2, is drawn, and each ends at its own outline.",
    );
    expect(d.notes[1]?.zh).toBe(
      "屋面 roof_1 与 roof_2 怎样相交（天沟）没有声明：重叠处只画较高的 roof_2，各自止于自己的轮廓。",
    );
  });
});

describe("roof window outlines", () => {
  const adjacent = () =>
    drawn("window-mono").src.replace(
      /}\s*$/,
      "roof_window id=next at (5200,3500) width 1000 length 1600 roof roof_1\n}",
    );
  const separate = () =>
    adjacent()
      .replace(/ {2}roof polygon .*/, "$&\n$&")
      .replace(/roof roof_1\n}$/, "roof roof_2\n}");
  const onRidge = () => drawn("window-gable").src.replace("2800,1900", "2800,3600");

  it.each(["", "mirror x", "rotate 90"])(
    "shared window ink occurs once %s",
    (transform) => {
      const length = (sheet: Sheet, name: string) =>
        sheet.lines
          .filter((l) => l.name === name)
          .reduce((sum, l) => sum + Math.hypot(l.x1 - l.x0, l.y1 - l.y0) * sheet.denom, 0);
      const pair = placedSheet(adjacent(), transform).sheet;
      // Two 1,000 × 800 projections, their common edge 600 mm long.
      expect(length(pair, "roof-window")).toBeCloseTo(6600, 5);
      const other = placedSheet(separate(), transform).sheet;
      expect(length(other, "roof-window")).toBeCloseTo(6600, 5);
      // A 3:4 turn. Offsetting the centres 1000 along the eave and 200
      // uphill leaves 600 mm in common, with independently rounded ends.
      const turned = drawn("window-rotated")
        .src.replace("length 1600", "length 1600.004")
        .replace(/}\s*$/, "roof_window id=next at (2740,4680) width 1000 length 1600.006 roof roof_1\n}");
      expect(length(placedSheet(turned, transform).sheet, "roof-window")).toBeCloseTo(6600, 2);
      const ridge = placedSheet(onRidge(), transform).sheet;
      expect(length(ridge, "roof-window")).toBeCloseTo(6200, 5);
      expect(length(ridge, "ridge")).toBeCloseTo(12000, 5);
    },
    30_000,
  );

  it("charges both the touching pair and the clipping of a partly covered window", () => {
    expect(drawSource(adjacent()).rp.looks).toBe(484);
    expect(drawn("window-covered").rp.looks).toBe(5290);
  });

  it.each(["", "mirror x", "rotate 90"])(
    "only visible glass blocks arrows and pitches %s",
    (transform) => {
      const partial = drawn("window-covered")
        .src.replaceAll("9000,", "3800,")
        .replace("3000,1900", "3000,2900")
        .replace(/^ *roof_window id=hidden.*$/m, "");
      const wide = partial
        .replace("3000,2900", "3000,3100")
        .replace("width 1000 length 1600", "width 1600 length 2400");
      for (const src of [partial, wide]) {
        const { sheet } = placedSheet(src, transform);
        expect(sheet.lines.filter((l) => l.name === "arrows")).toHaveLength(9);
        expect(
          sheet.texts
            .filter((t) => PITCH.test(t.text))
            .map((t) => t.text)
            .sort(),
        ).toEqual(["10°", "60°", "60°"]);
        expect(sheet.lines.some((l) => l.name === "roof-window")).toBe(true);
      }
    },
    30000,
  );

  it("the independent outline check catches a second stroke along a window", () => {
    for (const source of [adjacent(), onRidge()]) {
      const x = drawSource(source);
      expect(faultsOf(x.d.svg, x)).toEqual([]);
      const doubled = x.d.svg.replace(/(<path class="roof-window" d=")(M[^M"]+)/, "$1$2$2");
      expect(faultsOf(doubled, x).map(([kind]) => kind)).toEqual(["line"]);
    }
  }, 30_000);

  it.each(["", "mirror x", "rotate 90"])(
    "a window is clear inside the outline too %s",
    (transform) => {
      const mono = placedSheet(drawn("window-mono").src.replace("4200,3300", "6000,400"), transform);
      const sides = mono.sheet.lines.filter((l) => l.name === "roof-window");
      expect(sides).toHaveLength(3);
      const xs = sides.flatMap((l) => [l.x0, l.x1]),
        ys = sides.flatMap((l) => [l.y0, l.y1]);
      const high = mono.sheet.texts.find((t) => t.text === "+16.356");
      if (high) {
        const [a, b, c, d] = rectOf(high);
        expect(a >= Math.max(...xs) || c <= Math.min(...xs) || b >= Math.max(...ys) || d <= Math.min(...ys)).toBe(true);
      } else
        expect(mono.ledger).toContainEqual(
          expect.objectContaining({
            rule: "roof-plan-text-omitted",
            value: expect.objectContaining({ text: "+16.356" }),
          }),
        );

      const gable = placedSheet(drawn("window-gable").src.replace("2800,1900", "6000,700"), transform);
      const arrows = gable.sheet.lines.filter((l) => l.name === "arrows");
      expect(arrows).toHaveLength(3);
      expect(gable.ledger.filter((a) => a.rule === "roof-plan-arrow-omitted")).toMatchObject([
        { value: { why: "crosses a roof window" } },
      ]);
      const panes = gable.sheet.lines.filter((l) => l.name === "roof-window");
      expect(panes).toHaveLength(8);
      for (const i of [0, 4]) {
        const box = panes.slice(i, i + 4);
        const x = box.flatMap((l) => [l.x0, l.x1]),
          y = box.flatMap((l) => [l.y0, l.y1]);
        expect(arrows.some((l) => touches(l, [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]))).toBe(
          false,
        );
      }
    },
    30_000,
  );

  it("keeps the core's projected corners in order on both slopes and after a turn", () => {
    // All in mm. 1600 cos 60° = 800 in plan, half extents (500,400).
    // Gable centres (2800,1900), (8700,6100) give x 2300..3300, 8200..9200
    // and y 1500..2300, 5700..6500. The hip at x=y clears (2350,2300) by 50 in x.
    // Mono x 3700..4700, y 2900..3700. Covered x 2500..3500
    // clipped to 2500..3000, y 1500..2300. Wall x 2900..3100
    // cuts x 2500..3500, y 950..1750. The hidden one spans x 6500..7500.
    // Turn by cos=4/5, sin=3/5: half vectors (400,300), (-240,320).
    // (2060,3920) ± (400,300) ± (-240,320), starting at least y.
    const corners = (name: string) =>
      drawn(name).scene.levels[0]?.roofWindows?.map((w) => w.footprint.map(([x, y]) => [x / 1000, y / 1000]));
    expect(corners("window-gable")).toEqual([
      [
        [2300, 1500],
        [3300, 1500],
        [3300, 2300],
        [2300, 2300],
      ],
      [
        [8200, 5700],
        [9200, 5700],
        [9200, 6500],
        [8200, 6500],
      ],
    ]);
    expect(corners("window-rotated")).toEqual([
      [
        [1900, 3300],
        [2700, 3900],
        [2220, 4540],
        [1420, 3940],
      ],
    ]);
    expect(corners("window-hip")).toEqual([
      [
        [2350, 1500],
        [3350, 1500],
        [3350, 2300],
        [2350, 2300],
      ],
    ]);
    const { scene } = drawn("window-gable");
    const windows = scene.levels[0]?.roofWindows ?? [];
    expect(new Set(windows.map((w) => w.plane)).size).toBe(2);
    expect(windows.map((w) => [w.id, w.roof, "status" in w])).toEqual([
      ["northLight", "roof_1", false],
      ["southLight", "roof_1", false],
    ]);
    const bare = structuredClone(scene);
    for (const lv of bare.levels) delete lv.roofWindows;
    // The windows open their own roof and add a frame and a pane each (card RM9.282); no other node moves.
    const [cut, whole] = [buildMesh(scene), buildMesh(bare)];
    const before = new Map(whole.nodes.map((n) => [n.key, n]));
    const moved = cut.nodes.filter((n) => JSON.stringify(n) !== JSON.stringify(before.get(n.key))).map((n) => n.key);
    expect(moved.sort()).toEqual([
      "L1/roof:northLight:frame",
      "L1/roof:northLight:glass",
      "L1/roof:roof_1:plane-0",
      "L1/roof:roof_1:plane-1",
      "L1/roof:southLight:frame",
      "L1/roof:southLight:glass",
    ]);
    expect(whole.nodes.every((n) => cut.nodes.some((m) => m.key === n.key))).toBe(true);
    expect(cut.assumptions.filter((x) => x.kind !== "roof_window")).toEqual(whole.assumptions);
    expect(drawn("gable-cottage").scene.levels[0]).not.toHaveProperty("roofWindows");
  });

  it("finds a missing window, a dashed one, ink behind a roof and the true sloped length separately", () => {
    const faults = (x: Drawn, svg: string) => [...new Set(faultsOf(svg, x).map(([why]) => why))];
    const g = drawn("window-gable");
    const m = drawn("window-mono");
    const c = drawn("window-covered");
    for (const x of [g, m, c]) expect(faults(x, x.d.svg)).toEqual([]);
    const path = /(<path class="roof-window" d=")([^"]+)(" stroke-width="[^"]+")\/>/;
    const missing = g.d.svg.replace(
      path,
      (_, start, d: string, end) => start + d.split("M").slice(0, 5).join("M") + end + "/>",
    );
    expect(faults(g, missing)).toEqual(["line"]);
    expect(faults(m, m.d.svg.replace(path, '$1$2$3 stroke-dasharray="2 1"/>'))).toEqual(["pen"]);
    // Rebuild a rectangle from the visible ink. Restore the hidden right half
    // at x > 3000, or double the mono window's depth about its centre.
    const stretch = (x: Drawn, across: boolean) => {
      const lines = readSheet(x.d.svg).lines.filter((l) => l.name === "roof-window");
      const xs = lines.flatMap((l) => [l.x0, l.x1]);
      const ys = lines.flatMap((l) => [l.y0, l.y1]);
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      const top = Math.min(...ys);
      const bottom = Math.max(...ys);
      const r = across ? right + (right - left) : right;
      const dy = across ? 0 : (bottom - top) / 2;
      const a = top - dy;
      const b = bottom + dy;
      return x.d.svg.replace(
        path,
        (_, start, _d, end) => `${start}M${left} ${a}H${r}M${r} ${a}V${b}M${r} ${b}H${left}M${left} ${b}V${a}${end}/>`,
      );
    };
    expect(faults(c, stretch(c, true))).toEqual(["line"]);
    expect(faults(m, stretch(m, false))).toEqual(["line"]);
  });

  it("clips at a wall top and at another roof, with one ledger row for a wholly hidden window", () => {
    const { rp, d } = drawn("window-covered");
    expect(rp.windows).toHaveLength(3);
    expect(rp.windows.every((l) => l.id === "partial" && Math.max(l.a[0], l.b[0]) <= 3_000_000)).toBe(true);
    expect(d.assumptions.filter((a) => a.rule === "roof-plan-window-hidden")).toEqual([
      expect.objectContaining({ id: "hidden", value: { roof: "roof_1", plane: rp.windows[0]?.plane } }),
    ]);
    expect(JSON.stringify(d.notes)).not.toMatch(/window|屋面窗/i);
    expect(drawn("window-wall").rp.windows).toHaveLength(6);
  });

  it("a window whose outline a kerb around it draws is open to the sky, not hidden", () => {
    // northLight's outline is x 2300..3300, y 1500..2300, and the kerb's top stands over the slope there.
    const { src } = drawn("window-gable");
    const hidden = (thickness: number, out: number, stack = false): string[] => {
      const [x0, y0, x1, y1] = [2300 - out, 1500 - out, 3300 + out, 2300 + out];
      const kerb = `wall id=kerb partition thickness ${thickness} height 10000 { (${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1}) close }`;
      // A closed hollow partition would open the roof for a chimney. A slot below
      // the slope keeps the kerb's top unchanged and the window in the mesh.
      const slot = stack ? "" : "opening id=slot on kerb at 500 width 100 head 2100\n";
      const input = src.replace("  roof polygon", `  ${kerb}\n${slot}  roof polygon`);
      const result = adaptPlan(input);
      if (!result.ok) throw new Error(result.refusal.message);
      const mesh = buildMesh(result.scene);
      expect(mesh.assumptions.some((a) => a.rule === "roof-opened-for-chimney")).toBe(stack);
      expect(mesh.nodes.filter((n) => n.id === "northLight")).toHaveLength(stack ? 0 : 2);
      const d = drawView(input, { kind: "roof-plan" });
      if (!d.ok) throw new Error(d.refusal.message);
      expect(d.svg).toContain("kerb");
      return d.assumptions.filter((a) => a.rule === "roof-plan-window-hidden").map((a) => String(a.id));
    };
    // Its inner face on the outline; then its middle on the outline, which covers all four edges and
    // leaves 1000 - 200 by 800 - 200 mm open; then 800 mm thick, which closes the hole over the window.
    expect(hidden(100, 50)).toEqual([]);
    expect(hidden(200, 0)).toEqual([]);
    expect(hidden(800, 0)).toEqual(["northLight"]);
    // The two original hollow loops have no slot. The builder opens the roof
    // and omits the window in both, even though the masonry has a bore.
    expect(hidden(100, 50, true)).toEqual(["northLight"]);
    expect(hidden(200, 0, true)).toEqual(["northLight"]);
  });

  it("moves an otherwise clear high-side label off a window", () => {
    const { src, d } = drawn("window-mono");
    const moved = drawView(src.replace("(4200,3300)", "(6500,500)"), { kind: "roof-plan" });
    if (!moved.ok) throw new Error(moved.refusal.message);
    const sheet = readSheet(moved.svg);
    const outline = sheet.lines.filter((l) => l.name === "roof-window");
    const high = (s: Sheet) => {
      const t = s.texts.find((x) => x.text === "+16.356");
      if (!t) throw new Error("missing high side");
      return rectOf(t);
    };
    const old = high(readSheet(d.svg));
    expect(outline.some((l) => touches(l, old))).toBe(true);
    expect(outline.some((l) => touches(l, high(sheet)))).toBe(false);
  });

  it("mirrors the projected edges of a placed oblique roof", () => {
    const world = makeVirtualWorld({ "light.arch": drawn("window-rotated").src });
    const edges = (mirror: boolean) => {
      const src = `plan "Placed" {
        units mm
        import "light.arch" as m
        place m() as g at (0,0)${mirror ? " mirror x" : ""}
      }`;
      const a = adaptPlan(src, { world });
      if (!a.ok) throw new Error(a.refusal.message);
      const rp = roofPlan(a.scene);
      if (!("windows" in rp)) throw new Error("no roof plan");
      return rp.windows
        .map((l) =>
          [l.a, l.b]
            .map(([x, y]) => [mirror ? -x : x, y].join(","))
            .sort()
            .join("/"),
        )
        .sort();
    };
    expect(edges(false)).toHaveLength(4);
    expect(edges(true)).toEqual(edges(false));
  });

  it("reserves the window work even when all of its lines are hidden", () => {
    const { scene, rp } = drawn("window-covered");
    const partial = structuredClone(scene);
    partial.levels[0]?.roofWindows?.splice(1);
    const less = roofPlanLooks(partial);
    expect(less).toBeLessThan(rp.looks);
    expect(roofPlan(scene, less)).toEqual({ tooLarge: true, looks: rp.looks, limit: less });
    expect(roofPlanLooks(scene)).toBe(rp.looks);
  });
});

describe("what the sheet and the ledger say", () => {
  const rules = (name: string): string[] => drawn(name).d.assumptions.map((a) => a.rule);
  const english = (name: string): string[] => drawn(name).d.notes.map((n) => n.en);

  it("every plan: ±0 named, the pitch's rounding, the 1 µm, what is not drawn; the Scene3D's roof rows carried", () => {
    for (const [name] of NAMES) {
      const r = rules(name);
      for (const rule of [
        "roof-plan-datum",
        "roof-plan-pitch-rounded",
        "roof-plan-height-tolerance",
        "roof-plan-not-drawn",
      ])
        expect(r, `${name} ${rule}`).toContain(rule);
      expect(english(name)[0], name).toMatch(/^Levels in metres from ±0\.000/);
      const carried = drawn(name).scene.meta.assumptions.filter((a) => a.kind === "roof");
      expect(drawn(name).d.assumptions.slice(0, carried.length)).toEqual(carried);
    }
  }, 60_000);

  it("a roof wholly under another, two roofs named alike told apart by storey", () => {
    expect(english("measured-living-room")).toContain(
      'Not drawn: roof roof_1 (storey "Existing"), wholly under roof_1 (storey "Renovation").',
    );
    expect(rules("measured-living-room")).toContain("roof-plan-roof-hidden");
  });
  it("an outline roof, an `edges` roof's hips, a building part with no roof, the eaves left to the storey", () => {
    expect(english("entry-canopy")).toContain(
      "Roof roof_1 declares no planes: its outline only, with no fall or level, and it hides nothing.",
    );
    expect(english("veranda").join(" ")).not.toMatch(/hips/i);
    expect(rules("veranda")).not.toContain("roof-plan-omits-hips");
    expect(readSheet(drawn("veranda").d.svg).lines.filter((l) => l.name === "hip")).toHaveLength(3);
    for (const name of ["veranda", "mono-canopy"])
      expect(english(name)).toContain(
        "The plan writes no roof over part of the building: its outer walls are drawn solid there.",
      );
    expect(english("gable-cottage")).toContain("Roof roof_1 writes no eaves height; the storey's 2600 mm is taken.");
    expect(rules("gable-cottage")).toContain("roof-eaves-storey-height");
  });
  it("a wall standing through the roof: its id and top on the sheet, its row in the ledger, never a chimney", () => {
    const { d } = drawn("gable-cottage");
    expect(readSheet(d.svg).texts.map((t) => t.text)).toContain("ch +5.600");
    expect(d.assumptions.find((a) => a.rule === "roof-plan-wall-through")).toMatchObject({
      id: "ch",
      value: { top: "+5.600" },
    });
    expect(d.svg).not.toMatch(/烟囱|chimney/i);
  });
  it("no north point where the plan writes no `north`", () => {
    expect(readSheet(drawn("gable-room").d.svg).circles).toEqual([]);
  });
});

it("draws two eaves almost in line after rounding the join to micrometres", () => {
  const r = drawView(
    `plan "Kink" {
    units mm
    wall id=shell exterior thickness 200 { (2000,2000) (6000,2000) (6000,6000) (2000,6000) close }
    roof polygon (0,0) (5000,1) (9999,2) (9999,8000) (0,8000) edges eave eave verge verge verge pitch 45 eaves 2500
  }`,
    { kind: "roof-plan" },
  );
  if (!r.ok) throw new Error(r.refusal.message);
  expect(readSheet(r.svg).lines.filter((l) => l.name === "hip")).toHaveLength(1);
});

it("draws a pitch whose whole height rounds to the eaves", () => {
  const src = drawn("hip-point").src.replace("pitch 45", "pitch 0.000001");
  const r = drawView(src, { kind: "roof-plan" });
  if (!r.ok) throw new Error(r.refusal.message);
  expect(readSheet(r.svg).lines.filter((l) => l.name === "ridge")).toHaveLength(4);
});

describe("no roof planes: refused, with a line that draws", () => {
  const laneway = readFileSync(LANEWAY, "utf8");
  it("laneway: E3D_NO_ROOF, and the roof its message gives is drawn", () => {
    const r = drawView(laneway, { kind: "roof-plan" }, { world: WORLD });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.refusal.code).toBe("E3D_NO_ROOF");
    const line = /: (roof .*)$/.exec(r.refusal.message)?.[1] as string;
    expect(line).toMatch(/^roof polygon \(/);
    const fixed = laneway.replace(/\n\}\s*$/, `\n  ${line}\n}\n`);
    expect(drawView(fixed, { kind: "roof-plan" }, { world: WORLD }).ok).toBe(true);
  }, 30_000);
  it.each([
    ["rectangular", "(6000,4000) (0,4000)", "", ""],
    ["L-shaped", "(6000,4000) (3000,4000) (3000,7000) (0,7000)", "", ""],
    [
      "demolished",
      "(6000,4000) (0,4000)",
      "status demolish",
      "wall id=stay exterior thickness 200 { (7000,0) (9000,0) (9000,3000) (7000,3000) close }",
    ],
  ])("%s wall: paste the actual suggestion and draw it", (_, end, status, other) => {
    const src = `plan "R" { units mm
      wall id=shell exterior thickness 200 ${status} { (0,0) (6000,0) ${end} close }
      ${other}
    }`;
    const r = drawView(src, { kind: "roof-plan" });
    if (r.ok) throw new Error("unexpected sheet");
    expect(r.refusal.code).toBe("E3D_NO_ROOF");
    const line = /: (roof .*)$/.exec(r.refusal.message)?.[1];
    expect(line).toBeDefined();
    const pasted = drawView(src.replace(/}$/, `  ${line}\n}`), { kind: "roof-plan" });
    if (!pasted.ok) throw new Error(pasted.refusal.message);
    expect(readSheet(pasted.svg).lines.some((l) => l.name === "roof-outline")).toBe(true);
  });
  it("checks the paste inside the top storey even with braces in trailing comments", () => {
    const source = drawn("set-back").src.replace(/^ *roof .*$/gm, "") + "\n# }";
    const r = drawRoofPlan(source);
    if (r.ok) throw new Error("unexpected sheet");
    expect(r.refusal.message).toContain("level 2");
    const line = r.refusal.message.split("\n").at(-1)?.trim();
    expect(line).toMatch(/^roof .*wall up /);
    expect(drawRoofPlan(source.replace(/(door id=inner[^\n]*)/, `$1\n    ${line}`)).ok).toBe(true);
  }, 30_000);
  it("a closing brace in a comment cannot swallow the suggestion", () => {
    const source =
      'plan "家" { units mm\n wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }\n} # }\n# }';
    const r = drawRoofPlan(source);
    if (r.ok) throw new Error("unexpected sheet");
    const line = /: (roof .*)$/.exec(r.refusal.message)?.[1];
    expect(line).toBeDefined();
    expect(drawRoofPlan(source.replace("} #", `${line}\n} #`)).ok).toBe(true);
  }, 30_000);
  it("no paste-in line when a roof cannot go in the plan body", () => {
    const src = drawn("set-back").src.replace(/^ *roof .*$/gm, "");
    const r = drawView(src, { kind: "roof-plan" });
    if (r.ok) throw new Error("unexpected sheet");
    expect(r.refusal.code).toBe("E3D_NO_ROOF");
    expect(r.refusal.message).toContain("no suitable roof line");
    expect(r.refusal.message).not.toMatch(/: roof /);
    const line = r.refusal.message.split("\n").at(-1)?.trim();
    expect(line).toMatch(/^roof .*wall up /);
    expect(drawRoofPlan(src.replace(/}\s*$/, `${line}\n}`)).ok).toBe(false);
    expect(drawRoofPlan(src.replace(/(door id=inner[^\n]*)/, `$1\n    ${line}`)).ok).toBe(true);
  });
  it("a plan with a closed rectangular outer wall is given `roof overhang … wall <id>`, and an outline roof alone is no roof plan", () => {
    const room = (roof: string): string => `plan "R" { units mm
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
  ${roof}
}`;
    for (const src of [room(""), room("roof polygon (-500,-500) (6500,-500) (6500,4500) (-500,4500)")]) {
      const r = drawView(src, { kind: "roof-plan" });
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.refusal.code).toBe("E3D_NO_ROOF");
      expect(r.refusal.message).toContain("roof overhang 400 wall shell ridge x pitch 35");
    }
    expect(drawView(room("roof overhang 400 wall shell ridge x pitch 35"), { kind: "roof-plan" }).ok).toBe(true);
  });
});

/**
 * The 6-column cellar grid from #1734. The third row straddles the ridge. `below` and `above` add statements to the
 * cellar and to the ground floor, whose south eaves level is +4.950 on the outer wall face, y = -200, and whose roof
 * edge is 400 further out, y = -600.
 */
function cellar(count: number, skew = 0, { below = "", above = "", pitch = 37 } = {}): string {
  const walls = Array.from({ length: count }, (_, i) => {
    const x = 800 + (i % 6) * 1800;
    const y = 1000 + Math.floor(i / 6) * 1500;
    return `wall id=p${i + 1} exterior thickness 200 height 900 { (${x},${y}) (${x + 1000},${y + skew}) }`;
  });
  return `plan "Gable over a cellar with low walls" {
  units mm
  north up
  level 0 "Cellar" height 2450 slab 150 {
    wall id=c0 exterior thickness 400 { (0,0) (12000,0) (12000,8000) (0,8000) close }
    room id=cellar at (0,0) size 12000x8000 label "Cellar" uses storage
    ${walls.join("\n    ")}
    ${below}
  }
  level 1 "Ground floor" height 2700 slab 250 {
    wall id=main exterior thickness 400 { (0,0) (12000,0) (12000,8000) (0,8000) close }
    room id=living at (0,0) size 12000x8000 label "Living" uses living
    door id=d on main at 2000 width 900
    window id=w at (6000,8000) width 1500 sill 800 head 2100
    roof overhang 400 wall main ridge x pitch ${pitch} eaves 2500
    ${above}
  }
}`;
}
/** A cellar wall 200 thick from x 2000 to 4000 on the line `y`. */
const lowWall = (height: number, y: number): string =>
  `wall id=x exterior thickness 200 height ${height} { (1900,${y}) (4100,${y}) }`;
/** The seen lines of a wall's top, as the data gives them, once the sheet is found to draw exactly as many. */
function topsSeen(x: Drawn): Array<[Pt, Pt, number]> {
  expect(readSheet(x.d.svg).lines.filter((l) => l.name === "wall-top")).toHaveLength(x.rp.wallTops.length);
  return x.rp.wallTops.map((t) => [t.a, t.b, t.z]);
}
/** What a count's two named kinds of input came to. */
function sharesOf(scene: Scene3D): CountShares {
  const shares: CountShares = { lowerFaces: 0, wallTops: 0 };
  roofPlan(scene, MAX_VIEW_LOOKS, shares);
  return shares;
}
const LOWER_TIP = "Lower storeys";
const HEIGHT_TIP = "explicit height";

describe("the low cellar walls of #1734", () => {
  it("draws the same lines, occlusion, marks and sheet with all 20 walls within the original limit", () => {
    const bare = drawSource(cellar(0));
    const full = drawSource(cellar(20));
    expect(MAX_VIEW_LOOKS).toBe(2_000_000);
    expect(full.rp.looks).toBeGreaterThan(bare.rp.looks);
    expect(full.rp.looks).toBeLessThan(MAX_VIEW_LOOKS);
    expect(roofPlanLooks(full.scene)).toBe(full.rp.looks);
    expect(full.rp).toEqual({ ...bare.rp, looks: full.rp.looks });
    expect(full.rp.marks.map((m) => [m.kind, levelFigure(m.z, AS_PRINTED)])).toEqual([
      ["ridge", "+8.115"],
      ["eaves", "+4.950"],
      ["eaves", "+4.950"],
    ]);
    expect(full.d.svg).toBe(bare.d.svg);
  });

  it("reserves the first proof before skipping a comparison, and keeps uncertain tops", () => {
    // The high and flush controls below need a path through the slab over p1 (x 800..1800, y 900..1100).
    const { scene, rp } = drawSource(cellar(1, 0, { above: "void id=v at (500,600) size 1600x800" }));
    const base = roofPlanLooks(scene, 1);
    expect(roofPlan(scene, base)).toEqual({ tooLarge: true, looks: base + 29, limit: base });
    const wall = scene.levels[0]?.walls.find((w) => w.id === "p1");
    if (!wall) throw new Error("missing p1");
    wall.cuts.push("opening");
    const unfiltered = roofPlanLooks(scene);
    expect(unfiltered).toBeGreaterThan(rp.looks);
    wall.cuts.pop();
    wall.height = 9_000_000;
    const high = roofPlan(scene);
    expect(high.looks).toBe(unfiltered + 29);
    if ("tooLarge" in high || "invalidJoin" in high) throw new Error("missing high top");
    expect(high.wallTops.map((t) => t.wall.id)).toEqual(["p1", "p1", "p1", "p1"]);
    wall.height = 5_900_000;
    const partial = roofPlan(scene);
    if ("tooLarge" in partial || "invalidJoin" in partial) throw new Error("missing partial top");
    expect(partial.wallTops).toHaveLength(3);
    for (const p of scene.levels[1]?.roofs[0]?.planes ?? []) p.z.fill(wall.height - 2_450_000);
    expect(roofPlanLooks(scene)).toBe(unfiltered + 29); // flush
  });

  // Each wall below stands wholly under the eaves level (+4.950), so only its corners can say that it is seen.
  /** Where the 37° slope passes 1 µm over a top at +4.800: 149.999 mm below the eaves level, out from the wall face. */
  const POKES = Math.round(-200_000 - 149_999 / Math.tan((37 * Math.PI) / 180));
  const POKING: Array<[Pt, Pt, number]> = [
    [[1_900_000, POKES], [1_900_000, -500_000], 4_800_000],
    [[1_900_000, -500_000], [4_100_000, -500_000], 4_800_000],
    [[4_100_000, -500_000], [4_100_000, POKES], 4_800_000],
  ];

  it("draws a top below the eaves level where its outer corners pass up through the slope", () => {
    expect(topsSeen(drawSource(cellar(0, 0, { below: lowWall(4800, -400) })))).toEqual(POKING);
  });

  it("draws the part of a low top outside the only slope it meets", () => {
    expect(topsSeen(drawSource(cellar(0, 0, { below: lowWall(900, -600) })))).toEqual([
      [[1_900_000, -600_000], [1_900_000, -700_000], 900_000],
      [[1_900_000, -700_000], [4_100_000, -700_000], 900_000],
      [[4_100_000, -700_000], [4_100_000, -600_000], 900_000],
    ]);
  });

  it("keeps a top flush with the slope at its outer edge, to the last micrometre that hides nothing", () => {
    // At 45° the slope is at +4.650 over the wall's outer edge, y = -500.
    const at = (height: number): Drawn => drawSource(cellar(0, 0, { pitch: 45, below: lowWall(height, -400) }));
    const outer = (z: number): [Pt, Pt, number] => [[1_900_000, -500_000], [4_100_000, -500_000], z];
    expect(topsSeen(at(4650))).toContainEqual(outer(4_650_000));
    expect(topsSeen(at(4649.999))).toEqual([outer(4_649_999)]);
    expect(topsSeen(at(4649.998))).toEqual([]);
  });

  it("draws a top with an opening as the same top without one, and never proves it hidden", () => {
    const door = "\n    door id=xd on x at 1100 width 800";
    const [plain, open] = ["", door].map((d) => drawSource(cellar(0, 0, { below: lowWall(4800, -400) + d })));
    if (!plain || !open) throw new Error("missing sheet");
    expect(topsSeen(open)).toEqual(POKING);
    expect(open.d.svg).toBe(plain.d.svg);
    expect(open.rp.looks).toBe(plain.rp.looks - 29);
    // Hidden either way: the sheet is that of the bare cellar with the same free-standing wall.
    const [shut, under] = ["", door].map((d) => drawSource(cellar(0, 0, { below: lowWall(2300, 2000) + d })));
    if (!shut || !under) throw new Error("missing sheet");
    expect(topsSeen(under)).toEqual([]);
    expect(under.d.svg).toBe(shut.d.svg);
    expect(under.rp.looks).toBeGreaterThan(shut.rp.looks);
  });

  it.each([
    ["proved hidden", cellar(3)],
    ["compared", cellar(3, 100)],
    ["poking through", cellar(0, 0, { below: lowWall(4800, -400) })],
  ])("counts as the wall tops' share just what goes without their heights: %s", (_, src) => {
    const [full, bare] = [src, src.replaceAll(/ height (900|4800) \{/g, " {")].map((s) => drawSource(s));
    if (!full || !bare) throw new Error("missing sheet");
    expect(sharesOf(full.scene).wallTops).toBe(full.rp.looks - bare.rp.looks);
    // And as the lower storeys' share just what goes without their outlines.
    const lower = sharesOf(bare.scene);
    expect(lower.wallTops).toBe(0);
    for (const l of bare.scene.levels) if (l.level === 0) l.footprint = [];
    expect(lower.lowerFaces).toBe(bare.rp.looks - roofPlanLooks(bare.scene));
  });

  it("draws 20 slightly turned walls, whose tops are each compared, as the cellar without them", () => {
    const bare = drawSource(cellar(0));
    const full = drawSource(cellar(20, 100));
    expect(full.rp).toEqual({ ...bare.rp, looks: full.rp.looks });
    expect(full.d.svg).toBe(bare.d.svg);
    // Refused at 2,135,436 while every edge was compared with all that met its whole outline.
    expect(full.rp.looks).toBe(546_524);
  });

  /** Long oblique walls side by side: the box of each edge reaches every other wall. */
  const slanting = (n: number, height: string): string =>
    Array.from(
      { length: n },
      (_, i) => `wall id=s${i} exterior thickness 100${height} { (${600 + i * 200},700) (${3600 + i * 200},7000) }`,
    ).join("\n    ");

  it("still refuses 12 long oblique walls and names the work on lower storeys", () => {
    const r = drawView(cellar(0, 0, { below: slanting(12, " height 900") }), { kind: "roof-plan" }, { world: WORLD });
    if (r.ok) throw new Error("expected the full comparison cost");
    expect(r.refusal.code).toBe("E3D_VIEW_TOO_LARGE");
    expect(r.refusal.message).toContain("Lower storeys");
    expect(r.refusal.message).toContain("explicit height");
  });

  /** 40 slopes on one another, far more work than the limit, away from the gable. */
  const STACK = Array.from(
    { length: 40 },
    () => "roof polygon (20000,0) (26000,0) (26000,4000) (20000,4000) rise down pitch 10 eaves 2500",
  ).join("\n    ");
  /** Separate slopes, away from the gable: little to compare and many labels to place. */
  const spread = (n: number): string =>
    Array.from({ length: n }, (_, i) => {
      const [x, y] = [20_000 + (i % 20) * 3000, Math.floor(i / 20) * 3000];
      return `roof polygon (${x},${y}) (${x + 2000},${y}) (${x + 2000},${y + 2000}) (${x},${y + 2000}) rise up pitch 10 eaves 2500`;
    }).join("\n    ");
  /** 60 short walls in five rows, `height` on each. */
  const rows = (height: string): string =>
    Array.from({ length: 60 }, (_, i) => {
      const [x, y] = [600 + (i % 12) * 900, 700 + Math.floor(i / 12) * 1200];
      return `wall id=q${i} exterior thickness 100${height} { (${x},${y}) (${x + 400},${y}) }`;
    }).join("\n    ");
  const single = `plan "One storey" {
  units mm
  wall id=main exterior thickness 400 { (0,0) (12000,0) (12000,8000) (0,8000) close }
  roof overhang 400 wall main ridge x pitch 37 eaves 2500
  ${rows(" height 900")}
}`;

  it("draws 60 lower walls without a height as the cellar without them", () => {
    const bare = drawSource(cellar(0));
    const full = drawSource(cellar(0, 0, { below: rows("") }));
    expect(full.rp).toEqual({ ...bare.rp, looks: full.rp.looks });
    expect(full.d.svg).toBe(bare.d.svg);
    // Refused at 2,125,458 before.
    expect(full.rp.looks).toBe(155_330);
  });

  it.each([
    ["a lower storey without walls", cellar(0, 0, { above: STACK }).replace(/^ *wall id=c0 .*\n/m, ""), false, false],
    ["one wall proved hidden", cellar(1, 0, { above: STACK }), false, false],
    ["lower walls without a height", cellar(0, 0, { below: slanting(24, "") }), true, false],
    ["walls with a height and no lower storey", single, false, true],
    ["few walls and many labels", cellar(1, 0, { above: spread(600) }), false, false],
    ["many short walls and many labels", cellar(12, 100, { above: spread(300) }), false, true],
    ["many walls and many labels", cellar(0, 0, { below: slanting(8, " height 900"), above: spread(300) }), true, true],
  ])(
    "a refusal names lower storeys and explicit heights only where they are a real part of the count: %s",
    (name, src, lower, height) => {
      const r = drawView(src, { kind: "roof-plan" }, { world: WORLD });
      if (r.ok) throw new Error("expected a refusal");
      expect(r.refusal.code).toBe("E3D_VIEW_TOO_LARGE");
      expect(r.refusal.message.includes(LOWER_TIP)).toBe(lower);
      expect(r.refusal.message.includes(HEIGHT_TIP)).toBe(height);
      // The last three pass the geometry count and are refused while labels are placed.
      expect(r.refusal.message.includes("labels and lines")).toBe(name.endsWith("many labels"));
    },
    30_000,
  );
});

describe("whole houses within the limit (RM9.462)", () => {
  /** SunboX's small plan with a dormer: 20 cellar walls, and the dormer gives its plane more than four corners. */
  it("the cellar with 20 walls and a dormer: refused at 2,791,084 before", () => {
    const src = cellar(20).replace("eaves 2500\n", "eaves 2500 dormer up 4000 8000 eaves 3400 pitch 10\n");
    const { rp } = drawSource(src);
    expect(rp.looks).toBe(595_572);
    expect(rp.wallTops).toEqual([]);
  });

  /**
   * An approximation of SunboX's own house, whose source is not published: a cellar and a ground floor with a
   * 12-cornered outline, an upper floor of a house and a wing, 12 short walls with their own height, and two gable
   * roofs that meet in valleys.
   */
  const house = ({ dormer = "", extra = "" } = {}): string => {
    const outline = `(0,4400) (3000,4400) (3000,4000) (5900,4000) (5900,0) (11500,0) (11500,11940) (7000,11940)
      (7000,12300) (4000,12300) (4000,11940) (0,11940) close`;
    // A wall in the cellar has free ends, so it is written 100 mm longer at each; the ones above stand on it.
    const low = (level: number, n: number, height: number, out = level === 0 ? 100 : 0): string =>
      Array.from({ length: n }, (_, i) => {
        const [x, y] = [700 + (i % 4) * 2700, 5400 + Math.floor(i / 4) * 2000];
        return `wall id=t${level}_${i} exterior thickness 200 height ${height} { (${x - out},${y}) (${x + 1000 + out},${y}) }`;
      }).join("\n    ");
    return `plan "Three storeys" {
  units mm
  level 0 "Cellar" height 2450 slab 200 {
    wall id=c0 exterior thickness 400 { ${outline} }
    ${low(0, 5, 900)}
  }
  level 1 "Ground floor" height 2700 slab 250 {
    wall id=g0 exterior thickness 420 { ${outline} }
    ${low(1, 4, 1100)}
  }
  level 2 "Upper floor" height 2570 slab 250 {
    wall id=main exterior thickness 420 { (0,4400) (11500,4400) (11500,11940) (0,11940) close }
    wall id=wing exterior thickness 420 { (5900,0) (11500,0) (11500,4400) (5900,4400) close }
    ${low(2, 3, 1000)}
    ${extra}
    roof overhang 400 wall main ridge x pitch 37 eaves 1250${dormer}
    roof overhang 350 wall wing ridge y pitch 20 eaves 2550
  }
}`;
  };
  it.each([
    ["two gable roofs", house(), 5_181_710, 1_161_252],
    [
      "and a lean-to over the entrance",
      house({ extra: "roof polygon (1000,2600) (2900,2600) (2900,3790) (1000,3790) rise down pitch 10 eaves 2300" }),
      5_394_485,
      1_182_473,
    ],
    ["and a dormer", house({ dormer: " dormer up 1500 4500 eaves 3200 pitch 10" }), 7_091_961, 1_535_149],
  ])("a house of three storeys, %s", (_, src, before, looks) => {
    expect(before).toBeGreaterThan(MAX_VIEW_LOOKS);
    const { rp } = drawSource(src);
    expect(rp.looks).toBe(looks);
    expect(rp.lines.some((l) => l.kind === "valley")).toBe(true);
  });
});

describe("the roof plan datum above a cellar (#1734)", () => {
  const plan = cellar(19).replace("north up", "north up\n  section A (-1000,2000)->(13000,2000) look north");
  const figures = (d: DrawnView) =>
    readSheet(d.svg)
      .texts.map((t) => t.text)
      .filter((text) => FIGURE.test(text))
      .sort();
  const note = (d: DrawnView) =>
    readSheet(d.svg)
      .texts.map((t) => t.text)
      .join(" ");

  it("moves the zero only for datum level and leaves the roof geometry in place", () => {
    const base = drawSource(plan);
    const ground = drawSource(plan.replace("north up", "north up\n  site { ground -280 }"));
    const shifted = drawSource(plan.replace("north up", "north up\n  datum level 1"));
    for (const x of [base, ground]) {
      expect(x.rp).toEqual(base.rp);
      expect(figures(x.d)).toEqual(["+4.950", "+4.950", "+8.115"]);
      const datum = x.d.assumptions.find((a) => a.rule === "roof-plan-datum");
      expect(datum?.value).toEqual({ storey: "Cellar", level: 0 });
      expect(note(x.d)).toContain('the floor of the storey "Cellar"');
    }
    expect(shifted.rp).toEqual(base.rp);
    expect(figures(shifted.d)).toEqual(["+2.500", "+2.500", "+5.665"]);
    expect(note(shifted.d)).toContain('the floor of the storey "Ground floor"');
    expect(shifted.d.assumptions.find((a) => a.rule === "roof-plan-datum")?.value).toEqual({
      storey: "Ground floor",
      level: 1,
    });
  });

  it("uses the same ground floor in all three drawings with a negative basement level", () => {
    const src = plan
      .replace("level 0", "level -1")
      .replace("level 1", "level 0")
      .replace("north up", "north up\n  datum level 0\n  site { ground -280 }");
    const { d } = drawSource(src);
    expect(figures(d)).toEqual(["+2.500", "+2.500", "+5.665"]);
    expect(d.assumptions.find((a) => a.rule === "roof-plan-datum")?.value).toEqual({
      storey: "Ground floor",
      level: 0,
    });
    for (const ask of [{ kind: "section" }, { kind: "elevation", side: "south" }] as const) {
      const result = drawView(src, ask, { world: WORLD });
      if (!result.ok) throw new Error(result.refusal.message);
      const texts = readSheet(result.svg).texts.map((t) => t.text);
      expect(texts).toContain("±0.000 Ground floor");
      expect(texts).toContain("-2.450 Cellar");
    }
  });
});

describe("bounds on a roof plan", () => {
  // Count visits as they happen. A later reservation must never pay for an earlier visit.
  function measured(src: string) {
    const a = adaptPlan(src, { world: WORLD });
    if (!a.ok) throw new Error(a.refusal.message);
    const geometry = roofPlan(a.scene, MAX_VIEW_LOOKS).looks;
    let visits = 0;
    const count = {
      charged: 0,
      get done() {
        return visits;
      },
      set done(n: number) {
        if (n > this.charged) throw new Error("placement ran ahead of its charge");
        visits = n;
      },
    };
    const result = drawRoofPlan(src, { world: WORLD }, count);
    expect(count.done).toBeGreaterThan(0);
    expect(count.charged).toBeGreaterThanOrEqual(count.done);
    expect(geometry + count.charged).toBeLessThanOrEqual(MAX_VIEW_LOOKS);
    return result;
  }

  it.each([...Object.keys(PLANS), "crowded"])(
    "%s pays for the searches it actually makes",
    (name) => {
      expect(measured(readFileSync(PLANS[name] ?? join(ROOFS, "crowded.arch"), "utf8")).ok).toBe(true);
    },
    30_000,
  );

  it("the omission row moves the same footprint from A4 to A3 and is counted just once", () => {
    const dense = readFileSync(join(ROOFS, "crowded.arch"), "utf8").replaceAll("4000", "10200");
    const sparse = dense.replace(/^ {2}roof polygon \((?!1000).*$/gm, "");
    const a = measured(sparse),
      b = measured(dense);
    if (!a.ok || !b.ok) throw new Error("no sheet");
    expect(a.sheet.paper).toBe("A4 portrait");
    expect(b.sheet.paper).toBe("A3 landscape");
    const sheet = readSheet(b.svg);
    const missing = 15 - sheet.texts.filter((t) => FIGURE.test(t.text) || PITCH.test(t.text)).length;
    expect(missing).toBeGreaterThan(0);
    expect(b.assumptions.filter((a) => a.rule === "roof-plan-text-omitted")).toHaveLength(missing);
    expect(sheet.texts.filter((t) => t.text.includes(`Labels omitted for lack of space: ${missing}.`))).toHaveLength(1);
  }, 30_000);

  it("an arrow without visible depth also accounts for its unwritten pitch", () => {
    const source = drawn("window-mono")
      .src.replace("pitch 60", "pitch 0.000001")
      .replace(/^ *roof_window.*$/gm, "");
    const result = measured(source);
    if (!result.ok) throw new Error(result.refusal.message);
    expect(readSheet(result.svg).texts.some((t) => PITCH.test(t.text))).toBe(false);
    expect(result.assumptions.filter((a) => a.rule === "roof-plan-text-omitted")).toMatchObject([
      { field: "pitch", value: { text: "0°" } },
    ]);
    expect(result.notes.map((n) => n.en)).toContain("Labels omitted for lack of space: 1.");
  }, 30_000);

  it.each([false, true])(
    "500 separated panes fit on a plain roof or beside a wing and chimney (%s)",
    (wing) => {
      const windows = Array.from(
        { length: 500 },
        (_, i) => `roof_window id=w${i} at (${(i + 1) * 1000},4000) width 500 length 800`,
      );
      const result = measured(`plan "Windows" { units mm
      wall id=s exterior thickness 200 { (500,500) (500500,500) (500500,7500) (500,7500) close }
      ${
        wing
          ? `wall id=ch partition thickness 120 height 9000 { (2000,1200) (2600,1200) (2600,1800) (2000,1800) close }
      roof polygon (1000,6500) (9000,6500) (9000,12000) (1000,12000) rise left pitch 15 eaves 4000`
          : ""
      }
      roof polygon (0,0) (501000,0) (501000,8000) (0,8000) rise up pitch 30 eaves 2500
      ${windows.join("\n")}
    }`);
      if (!result.ok) throw new Error(result.refusal.message);
      expect(readSheet(result.svg).lines.filter((l) => l.name === "roof-window")).toHaveLength(2000);
    },
    30000,
  );

  it("thirty separate gables draw all thirty ridges", () => {
    const roofs = Array.from({ length: 30 }, (_, i) => {
      const x = (i % 6) * 10000;
      const y = Math.floor(i / 6) * 8000;
      return `wall id=w${i} exterior thickness 200 { (${x},${y}) (${x + 6000},${y}) (${x + 6000},${y + 4000}) (${x},${y + 4000}) close }
      roof overhang 400 wall w${i} ridge x pitch 35 eaves 3000`;
    });
    const result = measured(`plan "Many roofs" { units mm
      ${roofs.join("\n")}
    }`);
    if (!result.ok) throw new Error(result.refusal.message);
    expect(readSheet(result.svg).lines.filter((l) => l.name === "ridge")).toHaveLength(30);
  }, 30_000);

  it("eight by six small slopes with 20 mm gaps force a second placement pass", () => {
    const roofs = Array.from({ length: 48 }, (_, i) => {
      const x = 1000 + (i % 8) * 320;
      const y = 2000 + Math.floor(i / 8) * 370;
      return `roof polygon (${x},${y}) (${x + 300},${y}) (${x + 300},${y + 350}) (${x},${y + 350}) rise up pitch 10 eaves 3000`;
    });
    const result = measured(`plan "Many roofs" { units mm
      wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      ${roofs.join("\n")}
    }`);
    if (!result.ok) throw new Error(result.refusal.message);
    expect(result.assumptions.some((a) => a.rule === "roof-plan-text-omitted")).toBe(true);
  }, 30_000);

  it("suggests reducing overlap on a geometry refusal", () => {
    const src = `plan "Stack" { units mm
      wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      ${Array.from({ length: 40 }, () => "roof polygon (0,0) (6000,0) (6000,4000) (0,4000) rise down pitch 10 eaves 2500").join("\n")}
    }`;
    const r = drawView(src, { kind: "roof-plan" });
    expect(r).toMatchObject({
      ok: false,
      refusal: { code: "E3D_VIEW_TOO_LARGE", message: expect.stringContaining("or fewer that overlap") },
    });
  }, 30_000);

  it("one long outline has no argument-count limit", () => {
    const roof = { level: 1, roof: 0, id: "roof" };
    const outlines = Array.from({ length: 100_000 }, (_, edge) => ({
      roof,
      edge,
      a: [edge, 1 - edge] as Pt,
      b: [edge + 1, 0 - edge] as Pt,
    }));
    expect(planExtent({ lines: [], wallFaces: [], wallTops: [], outlines })).toEqual({
      x0: 0,
      x1: 100_000,
      y0: -99_999,
      y1: 1,
    });
  }, 30_000);
  it("separated roofs fit the geometry budget but not the label searches", () => {
    const roofs = Array.from({ length: 1100 }, (_, i) => {
      const x = (i % 40) * 3000;
      const y = Math.floor(i / 40) * 3000;
      return `roof polygon (${x},${y}) (${x + 2000},${y}) (${x + 2000},${y + 2000}) (${x},${y + 2000}) rise up pitch 10 eaves 3000`;
    });
    const src = `plan "Many roofs" { units mm
      wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
      ${roofs.join("\n")}
    }`;
    const a = adaptPlan(src);
    if (!a.ok) throw new Error(a.refusal.message);
    expect(roofPlan(a.scene, MAX_VIEW_LOOKS).looks).toBeLessThan(MAX_VIEW_LOOKS);
    const result = drawView(src, { kind: "roof-plan" });
    expect(result).toMatchObject({ ok: false, refusal: { code: "E3D_VIEW_TOO_LARGE" } });
    expect(result).not.toHaveProperty("svg");
    expect(measured(src)).toEqual(result);
    if (!result.ok) expect(result.refusal.message).toContain("at least");
    if (!result.ok) expect(result.refusal.message).toContain("labels and lines");
  }, 30_000);
});

describe("archlang3d roof-plan", () => {
  async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
    let [out, err] = ["", ""];
    const o = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
      out += String(s);
      return true;
    });
    const e = vi.spyOn(process.stderr, "write").mockImplementation((s) => {
      err += String(s);
      return true;
    });
    try {
      return { code: await main(argv), out, err };
    } finally {
      o.mockRestore();
      e.mockRestore();
    }
  }

  it("keeps the hidden window in the ledger alone", async () => {
    const r = await cli(["roof-plan", PLANS["window-covered"] as string, "-o", "-"]);
    expect(r.code).toBe(0);
    expect(r.err).not.toMatch(/window|屋面窗/i);
    expect(readSheet(r.out).lines.filter((l) => l.name === "roof-window")).toHaveLength(3);
  });

  it("refuses the ridge-crossing window without writing a sheet", async () => {
    // Centre y=3800, far edge 3800+400=4200, past the ridge y=4000.
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-window-"));
    try {
      const file = join(dir, "refused.svg");
      const r = await cli(["roof-plan", join(ROOFS, "window-refused.arch"), "-o", file, "--json"]);
      expect(r.code).toBe(2);
      expect(JSON.parse(r.out).refusal.code).toBe("E3D_PLAN_ERRORS");
      expect(r.err).toContain("E_ROOF_WINDOW_FACE");
      expect(existsSync(file)).toBe(false);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("draws a kinked eave whose join is far shorter than its slopes", () => {
    // The hip is 1.5 m long and rounds 0.15 mm sideways. Over the 10 m of slope beside it, that
    // and the fitted plane's own rounding add up to an apparent rise of 2.7 µm.
    const r = drawView(
      `plan "Long kink" {
        units mm
        wall id=shell exterior thickness 200 { (0,2000) (20000,2000) (20000,6000) (0,6000) close }
        roof polygon (0,0) (10000,1) (19999,2) (19999,1505) (0,1505) edges eave eave verge wall verge pitch 45 eaves 2500
      }`,
      { kind: "roof-plan" },
    );
    expect(r).toMatchObject({ ok: true });
  });

  it("refuses a valley from the adapter with the same code and reason on both paths", async () => {
    // The language cannot declare a valley. Supply a shallow inverted pyramid at the Scene3D seam.
    // Its 4 µm are the least rise that rounding cannot explain here (roof-plan.test.ts works out 3.41).
    const src = drawn("hip-point").src;
    const a = adaptPlan(src);
    if (!a.ok) throw new Error(a.refusal.message);
    for (const p of a.scene.levels[0]?.roofs[0]?.planes ?? [])
      p.z = p.z.map((z) => (z === 6500000 ? 2500000 : 2500004));
    const spy = vi.spyOn(adapter, "adaptPlan").mockReturnValue(a);
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-valley-"));
    const file = join(dir, "out.svg");
    try {
      const r = drawView(src, { kind: "roof-plan" });
      expect(r).toMatchObject({
        ok: false,
        refusal: { code: "E3D_PLAN_ERRORS", message: expect.stringContaining("rises away from a join (valley)") },
      });
      const run = await cli(["roof-plan", PLANS["hip-point"] as string, "-o", file, "--json"]);
      expect(run.code).toBe(2);
      expect(JSON.parse(run.out)).toEqual(r);
      expect(run.err).toContain("E3D_PLAN_ERRORS: Invalid roof data for roof_1");
      expect(run.err).toContain("rises away from a join (valley)");
      expect(existsSync(file)).toBe(false);
    } finally {
      spy.mockRestore();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("counts missing labels from the five mono roofs and the sheet, including repeated figures", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-crowded-"));
    try {
      const file = join(dir, "out.svg");
      const r = await cli(["roof-plan", join(ROOFS, "crowded.arch"), "-o", file, "--json"]);
      expect(r.code, r.err).toBe(0);
      const report = JSON.parse(r.out);
      const sheet = readSheet(readFileSync(file, "utf8"));
      // Each of the five separate slopes has a high side, an eave and a pitch.
      const missing = 5 * 3 - sheet.texts.filter((t) => FIGURE.test(t.text) || PITCH.test(t.text)).length;
      expect(missing).toBe(7);
      const note = { zh: `空间不足，未标注 ${missing} 处。`, en: `Labels omitted for lack of space: ${missing}.` };
      expect(report.assumptions.filter((a: { rule: string }) => a.rule === "roof-plan-text-omitted")).toHaveLength(
        missing,
      );
      expect(report.notes).toContainEqual(note);
      const sentence = `${note.zh} ${note.en}`;
      expect(sheet.texts.filter((t) => t.text === sentence)).toHaveLength(1);
      expect(r.err).toContain(sentence);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("reports the veranda without any hip omission on the sheet, stderr, JSON or manifest", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-hips-"));
    try {
      const file = join(dir, "out.svg");
      const r = await cli(["roof-plan", PLANS.veranda as string, "-o", file, "--json"]);
      expect(r.code, r.err).toBe(0);
      const svg = readFileSync(file, "utf8");
      expect(readSheet(svg).lines.filter((l) => l.name === "hip")).toHaveLength(3);
      for (const text of [svg, r.err, r.out, JSON.stringify(buildManifest())])
        expect(text).not.toMatch(/未画斜脊|not drawn: the hips|omits-hips|joins_not_drawn/i);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);

  it("writes the sheet and reports it; the notes on stderr; laneway refused, exit 2, nothing written", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-roof-plan-"));
    try {
      const file = join(dir, "out.svg");
      const r = await cli(["roof-plan", PLANS["main-and-wing"] as string, "-o", file, "--json"]);
      expect(r.code, r.err).toBe(0);
      const report = JSON.parse(r.out);
      const svg = readFileSync(file, "utf8");
      expect(Object.keys(report)).toEqual([
        "ok",
        "tool",
        "input",
        "view",
        "sheet",
        "outputs",
        "notes",
        "assumptions",
        "diagnostics",
      ]);
      expect(report.view).toEqual({ kind: "roof-plan" });
      expect(report.outputs[0].sha256).toBe(sha256(svg));
      for (const n of report.notes) expect(r.err).toContain(n.en);
      const no = await cli(["roof-plan", LANEWAY, "-o", join(dir, "no.svg"), "--json"]);
      expect(no.code).toBe(2);
      expect(JSON.parse(no.out)).toMatchObject({ ok: false, refusal: { code: "E3D_NO_ROOF" } });
      expect(() => readFileSync(join(dir, "no.svg"))).toThrow();
      expect(buildManifest().d3.diagnosticCodes).toContain("E3D_NO_ROOF");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }, 30_000);
});

/**
 * Each plan's roof plan as one SHA-256: its SVG, then its `--json` report with `tool` taken out and the two paths
 * (the input's, the output's: where the test runs) set to the plan's name. Taken on Windows with Node 26; CI's Linux
 * shards compare it. A row moves with the plan's source, its Scene3D, `roofPlan` or the sheet, and only with the
 * reason in the commit. The north column moved main-and-wing, gable-attic and measured-living-room.
 * Placing labels on their own slope moved measured-living-room, mono-canopy, entry-canopy, veranda,
 * courtyard, set-back, roof-on-wall-face and flush-pair. Courtyard also names the missing crossing lines.
 * Veranda now draws its three hip stretches and loses the omission note and ledger row.
 * RM9.314 moved main-and-wing alone (was 67db4df6…): the wing runs on to its two valleys, drawn as solid lines, its
 * ridge ends at their head (y 7369, was 4960), and the sentence and row that the meeting is not declared are gone.
 */
const PINS: ReadonlyArray<readonly [plan: string, sha256: string]> = [
  ["window-gable", "a9283bf6c04c232978511ba18012325d88593b1269df02a7573d592d32db1cc3"],
  ["window-mono", "d716c12b4dc9ce00ecf8427dab293d1941a6477dffb2b9873c1e14849fcff57f"],
  ["window-rotated", "355e1dff1f8ad8fb1166b608af1f8fe3af201065b07e33f1f3379c4bf90e459c"],
  ["window-hip", "5ee82150c393ebda2108d6b08b36634d82c9467f51fa5501ba03298fd2a76088"],
  ["window-wall", "6c2f01692d95de1fb025643a5e689a10cb38ba7d2158e50dc957eeecbd3d954a"], // RM9.510: a free wall end stops on its last point (was df6e3d8d).
  ["window-covered", "d4444b4166891f8914f28187fb00d0e1c2f3a02344903ce0bf311751685c351b"],
  ["main-and-wing", "b713f389b3791c72b77f4073e3b0fe986c3319c20991b5de8aab6405e37530c1"],
  ["gable-cottage", "7ccdc7c26d7daf4028d566695c743a146dd489b228703373702e227cdf57768b"],
  ["mono-canopy", "807d6555878587a6a4aa16be9e1c996101c2605bd187ef499a45930fb40b0dff"],
  ["veranda", "b1890ca9a5e5c9f14d92618bd2257928ef607e9110dc414902790e113581bf50"], // RM9.1007: its two high sides written `wall` get their level, +2.991 (was 4bc3cf58).
  ["hip-four", "c778c440786fc905422c9105de79769fa99b0dc7cde2655850e7a2c1d6642284"],
  ["hip-point", "ad9253e4b2e0512e8d34039db6ddd59eb72d9822cd5d5eb3b9c180a6802d0092"],
  ["hip-rotated", "80d67c10045a8d46f9ee34fc7b025c81445be8b7a7fdd1e7a2f69ee3de5de21b"],
  ["hip-covered", "f91a6b11e088e51f3323ca1158e8603eb2336c3de3b349b60398c365529a92be"],
  ["hip-wall", "9a0c1e4b0d3eb08d632f4e2182b59c6817685be4f2835139e5a192d35eda30fe"], // RM9.510: a free wall end stops on its last point (was f940a1ce).
  ["hip-shared", "1cc067452b8a45cf00597aa3faa5724f93fa87b44b02b783908c5d35236789c5"],
  ["hip-25", "361ae62c7b53538d898d8c4809b80164454e594ecefd500055dec5557fc3903f"],
  ["hip-10", "78b99fd4e96c8d5694d8805365b9b9d2a61b1cc61cbc5015601306aa530a3406"],
  ["entry-canopy", "2c57b25f98115ab130e8d331d59fa4d806e32d519a14ae07aec2f4e7ad2b9a50"],
  ["gable-room", "f6c475b3c43c848d798f9f3de67918283517efa2da01431d41437b55716fd42b"],
  ["measured-living-room", "18ca64dd742017f157a9f58ae90e9216f7ea9935c8396cf8424b72db0063adb3"],
  ["gable-attic", "301822eca16e13a6b8b6109f4cad0f35f939d4fa1ef90118e104240934832998"],
  ["parapet", "96998b57616299472e249f83725fbf5612398fdb4e3aff6d8ffb16fd56d385b9"],
  ["courtyard", "756908a8a22690b3badb788284f07ec4d356f5a774eb53dad0a5f806796728dc"],
  ["set-back", "0dcc3ba1362313fb626f8285135668a93681f9ae00b7e1a328d1de30ad9e763c"],
  ["low-wall", "2257cd806e03a69325eb90418f2de0a9e7f802f63bca816f70a3083084bdbade"],
  ["roof-on-wall-face", "3b28b49a2746027e5ab756941f7bfb5de8ab7b06568c00201d420236283b7ba1"],
  ["flush-pair", "01d84adb388c2798661bd6d8a2a71541f29bb29011b0c1688c698673043962d4"],
];
describe("one digest on every machine", () => {
  it.each(PINS)(
    "%s",
    async (name, want) => {
      const dir = mkdtempSync(join(tmpdir(), "archlang3d-roof-pin-"));
      const out = join(dir, `${name}.roof-plan.svg`);
      let json = "";
      const o = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
        json += String(s);
        return true;
      });
      const e = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
      try {
        expect(await main(["roof-plan", PLANS[name] as string, "-o", out, "--json"])).toBe(0);
      } finally {
        o.mockRestore();
        e.mockRestore();
      }
      const report = JSON.parse(json);
      delete report.tool;
      report.input.path = name;
      report.outputs[0].path = name;
      const payload = readFileSync(out, "utf8") + JSON.stringify(report);
      rmSync(dir, { recursive: true, force: true });
      expect(sha256(payload)).toBe(want);
    },
    30_000,
  );
});
