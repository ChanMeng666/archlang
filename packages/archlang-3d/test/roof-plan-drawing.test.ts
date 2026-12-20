/**
 * The roof plan's sheet (card DS23, `docs/plans/drawing-set/design/roof-plan.md` §§ 2, 4, 6, 9): the sheet read back
 * off its SVG (`drawing-oracle.ts`) against what `roofPlan` says is seen, with no code of the layout's: every seen
 * line once with its pen and dash, every arrow downhill, every level figure the data's own near its mark, nothing
 * past the sheet's frame and no text on another or on a line. Three faults planted in a sheet are each found, and
 * only that one. Then issue #1734's plan against § 5's table, the sentences and the ledger, the refusal, the CLI,
 * and one digest a plan.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { SHEET_MM } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, drawView, type DrawnView } from "../src/index.js";
import { buildManifest } from "../src/cli/manifest.js";
import { main } from "../src/cli/run.js";
import { widthOf } from "../src/drawing/style.js";
import { type RoofPlan, roofPlan } from "../src/roofplan/plan.js";
import type { Pt, Scene3D } from "../src/scene3d/types.js";
import { levelFigure, zeroOf } from "../src/section/draw.js";
import { REPO, WORLD } from "./corpus.js";
import { readSheet, type Sheet, type SvgLine, type SvgText } from "./drawing-oracle.js";

const ROOFS = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const CORE = join(REPO, "test", "fixtures", "roof-planes");
/** Every plan that declares roof planes: § 9's seven, `gable-attic`, and the six the review of the geometry added. */
const PLANS: Readonly<Record<string, string>> = {
  "main-and-wing": join(ROOFS, "main-and-wing.arch"),
  "gable-cottage": join(ROOFS, "gable-cottage.arch"),
  "mono-canopy": join(ROOFS, "mono-canopy.arch"),
  veranda: join(ROOFS, "veranda.arch"),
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
  const src = readFileSync(PLANS[name] as string, "utf8");
  const a = adaptPlan(src, { world: WORLD });
  if (!a.ok) throw new Error(a.refusal.code);
  const rp = roofPlan(a.scene);
  if ("tooLarge" in rp) throw new Error("too large");
  const d = drawView(src, { kind: "roof-plan" }, { world: WORLD });
  if (!d.ok) throw new Error(`${d.refusal.code}: ${d.refusal.message}`);
  const out = { src, scene: a.scene, zero: zeroOf(a.scene, a.storeys), rp, d };
  once.set(name, out);
  return out;
}

// ---- The oracle: the sheet against the data, sharing nothing with the layout. -----------------------------------

/** The pens of § 4's table, by the class a line is drawn under. */
const OUTLINE = 0.35;
const PEN: Readonly<Record<string, { width: number; dashed: boolean }>> = {
  "wall-face": { width: SHEET_MM.thin, dashed: true },
  "wall-face-open": { width: OUTLINE, dashed: false },
  "outline-only": { width: SHEET_MM.thin, dashed: false },
  "roof-outline": { width: OUTLINE, dashed: false },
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
    ...rp.lines.map((l): [string, Pt, Pt] => [l.kind === "ridge" ? "ridge" : "roof-outline", l.a, l.b]),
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
  const short = x.d.assumptions.filter(
    (a) => a.rule === "roof-plan-arrow-omitted" && (a.value as { why: string }).why.startsWith("shorter"),
  ).length;
  const want = rp.faces.filter((f) => f.arrow).length - short;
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
  const omitted = x.d.assumptions.filter((a) => a.rule === "roof-plan-text-omitted");
  const figures = s.texts.filter((t) => FIGURE.test(t.text));
  const used = new Set<SvgText>();
  for (const m of rp.marks) {
    const fig = levelFigure(m.z - x.zero);
    const text = m.kind === "wall-top" ? `${m.wall?.id} ${fig}` : fig;
    if (omitted.some((a) => (a.value as { text: string }).text === text)) continue;
    const [px, py] = toSheet(m.at);
    const reach = 1.5 * widthOf(text, 2.5) + 7;
    const t = figures.find((f) => !used.has(f) && f.text === text && Math.hypot(f.x - px, f.y - py) <= reach);
    if (t) used.add(t);
    else out.push(["level", `${m.kind} ${text} at ${m.at} not written near it`]);
  }
  for (const f of figures) if (!used.has(f)) out.push(["level", `${f.text} written for no mark`]);
  const pitches = s.texts.filter((t) => PITCH.test(t.text)).map((t) => t.text);
  const placedPitches = rp.faces
    .filter((f) => f.arrow)
    .map((f) => `${f.pitch}°`)
    .filter((p) => !omitted.some((a) => (a.value as { text: string }).text === p));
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

  it("the faults found are real: each fault planted in a sheet is found, and only that one", () => {
    const x = drawn("main-and-wing");
    const svg = x.d.svg;
    const kinds = (bad: string): Fault[] => [...new Set(faultsOf(bad, x).map(([k]) => k))];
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

describe("#1734's main gable with a wing, on the sheet (§ 5's table)", () => {
  it("both ridges, four eaves, the pitches, and the wing ending at its own outline, said", () => {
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
    expect(d.notes.map((n) => n.en)).toEqual([
      'Levels in metres from ±0.000, the floor of the storey "Upper floor".',
      "Where roofs roof_1 and roof_2 meet is not declared (no valleys): where they overlap only the higher, roof_2, is drawn, and each ends at its own outline.",
    ]);
    expect(d.notes[1]?.zh).toBe(
      "屋面 roof_1 与 roof_2 怎样相交（天沟）没有声明：重叠处只画较高的 roof_2，各自止于自己的轮廓。",
    );
    // The main roof's north eaves are drawn outside the wing only; the wing's outline whole (§ 5, B).
    const north = s.lines.filter((l) => l.name === "roof-outline" && l.y0 === l.y1);
    expect(north.length).toBeGreaterThanOrEqual(4);
    // The plan writes `north up`: a north point, its letter up the sheet from it.
    expect(s.circles).toHaveLength(1);
    const n = s.texts.find((t) => t.text === "N") as SvgText;
    expect(n.y).toBeLessThan((s.circles[0] as { y: number }).y);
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
    expect(english("veranda")).toContain("Not drawn: the hips of roof roof_1.");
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
  it("a plan with a closed outer wall is given `roof overhang … wall <id>`, and an outline roof alone is no roof plan", () => {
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
      expect(report.outputs[0].sha256).toBe(createHash("sha256").update(svg).digest("hex"));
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
 * reason in the commit.
 */
const PINS: ReadonlyArray<readonly [plan: string, sha256: string]> = [
  ["main-and-wing", "5c246ffe98a900a88fe2f4cf70ff8abcfa598492df61366346e767242fe55cb2"],
  ["gable-cottage", "7ccdc7c26d7daf4028d566695c743a146dd489b228703373702e227cdf57768b"],
  ["mono-canopy", "d9d1c48e28cc54736c692fbddd8e120402ad55d8404c9c0b3724c6aa6cf2d871"],
  ["veranda", "67565a911d468bdd81d033dc7ae38fa7e8d9fb905c6eaabca2e26be381203275"],
  ["entry-canopy", "c6c8bed66830a4b360e9525c41ffb7e5c0ed627d36b77e78c594c09903c32ed6"],
  ["gable-room", "f6c475b3c43c848d798f9f3de67918283517efa2da01431d41437b55716fd42b"],
  ["measured-living-room", "f23fb6f0122bf25e5af79769eade369b36333ca2205867b0f0ccbc87ff27a397"],
  ["gable-attic", "f7ec3ea6fdb5901617ddb1930b6b392a1cf4be63d8f6709cfff6599c4aa1c019"],
  ["parapet", "96998b57616299472e249f83725fbf5612398fdb4e3aff6d8ffb16fd56d385b9"],
  ["courtyard", "334638cb15f90cf230ab5fb62ae5edb480e68105859bb5fb10e26334a7455814"],
  ["set-back", "e7117e0a23d9cf533e5c0826aff2afd397ec18c1066684c67f6d305ae7679e5c"],
  ["low-wall", "2257cd806e03a69325eb90418f2de0a9e7f802f63bca816f70a3083084bdbade"],
  ["roof-on-wall-face", "89e6b48852735487ba672b9146928cf69c37b14b159ac2b00ae779eb122ebce4"],
  ["flush-pair", "e58742a91f4c7e17a33216c637c3eac2d2eaf2d185e5d47b9a4d30c2273469ba"],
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
      const h = createHash("sha256").update(readFileSync(out, "utf8")).update(JSON.stringify(report));
      rmSync(dir, { recursive: true, force: true });
      expect(h.digest("hex")).toBe(want);
    },
    30_000,
  );
});
