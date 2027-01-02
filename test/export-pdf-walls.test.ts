/**
 * The walls' material in a PDF (card RM9.1070): the pattern the SVG fills them with, in the same
 * frame, cut by the same outline, and never more repeats than a page may hold.
 *
 * Read back with `test/helpers/pdf-content.ts`, and compared with the SVG's own markup.
 */

import { describe, expect, it } from "vitest";
import { toPdf } from "../src/export/pdf.js";
import { compile, type Diagnostic, type Scene } from "../src/index.js";
import { pointInPolygon } from "../src/geometry/polygon.js";
import { type PdfOperator, readPdf } from "./helpers/pdf-content.js";

const HAS_PDFKIT = await import("pdfkit" as string).then(
  () => true,
  () => false,
);

interface P {
  x: number;
  y: number;
}
interface Drawn {
  svg: string;
  scene: Scene;
  codes: string[];
  messages: string[];
  ops: PdfOperator[];
  raw: string;
}

async function draw(src: string): Promise<Drawn> {
  const { svg, scene, errors } = compile(src, { noCache: true });
  expect(errors).toEqual([]);
  const seen: Diagnostic[] = [];
  const pdf = await toPdf(scene!, { onDiagnostic: (d) => seen.push(d) });
  const ops = readPdf(pdf).streams.find((s) => s.name.startsWith("page"))!.ops;
  return {
    svg,
    scene: scene!,
    ops,
    raw: Buffer.from(pdf).toString("latin1"),
    codes: seen.map((d) => d.code ?? ""),
    messages: seen.map((d) => d.message),
  };
}

/** The loops of `M x y L … Z` path data. */
const loopsOf = (d: string): P[][] =>
  d
    .split("M ")
    .filter((l) => l.trim() !== "")
    .map((l) => {
      const n = l.replaceAll(/[LZ,]/g, " ").trim().split(/\s+/).map(Number);
      return Array.from({ length: n.length / 2 }, (_, k) => ({ x: n[2 * k]!, y: n[2 * k + 1]! }));
    });

/** The wall fills of the SVG, in order: the pattern id and the loops. A swatch is re-framed by a `transform`. */
const svgWalls = (svg: string): { id: string; loops: P[][] }[] => {
  const at = svg.indexOf('id="A-WALL"');
  const group = svg.slice(at, svg.indexOf("</g>", at));
  return [...group.matchAll(/<path d="([^"]*)" fill="url\(#([^)]*)\)"/g)].map((m) => ({
    id: m[2]!,
    loops: loopsOf(m[1]!),
  }));
};

interface Paint {
  /** The clip's loops, in plan millimetres. */
  loops: P[][];
  /** The marks' colour and the pattern's name. */
  fill: string;
  name: string;
}
/** Every pattern paint of the page that is clipped and not re-framed by an offset (a swatch's is). */
function wallPaints(ops: readonly PdfOperator[]): Paint[] {
  const out: Paint[] = [];
  let clip: P[][] = [];
  let path: P[][] = [];
  let moved = false;
  let fill: string[] = [];
  for (const { op, args } of ops) {
    if (op === "q") {
      clip = [];
      path = [];
      moved = false;
    } else if (op === "m") path.push([{ x: Number(args[0]), y: Number(args[1]) }]);
    else if (op === "l") path[path.length - 1]!.push({ x: Number(args[0]), y: Number(args[1]) });
    else if (op === "W") clip = path;
    else if (op === "cm") moved ||= Number(args[4]) !== 0 || Number(args[5]) !== 0;
    else if (op === "scn") fill = args;
    else if (op === "f" && fill.at(-1)?.startsWith("/P") && !moved)
      out.push({ loops: clip, fill: fill.slice(0, -1).join(" "), name: fill.at(-1)! });
    if (op === "f" || op === "n" || op === "S") path = [];
  }
  return out;
}

const near = (a: P[][], b: P[][]): boolean =>
  a.length === b.length &&
  a.every(
    (l, i) =>
      l.length === b[i]!.length &&
      l.every((p, k) => Math.abs(p.x - b[i]![k]!.x) < 0.011 && Math.abs(p.y - b[i]![k]!.y) < 0.011),
  );
/** Inside by the nonzero rule is, for a band and its holes, inside an odd number of loops. */
const inside = (loops: P[][], x: number, y: number): boolean =>
  loops.filter((l) => pointInPolygon(x, y, l)).length % 2 === 1;
const rgb = (hex: string): string => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).join(" ");
const flat = (ops: readonly PdfOperator[], hex: string): number =>
  ops.filter((o) => o.op === "scn" && o.args.join(" ") === rgb(hex)).length;

/** Two named materials and a plain partition, a slant, a curve, a window and a door, placed turned and mirrored. */
const TURNED = `plan "Turned" {
  component unit() {
    wall id=o exterior thickness 300 material brick { (0,0) (6000,0) arc (6000,4000) radius 2400 (0,4000) close }
    wall id=i partition thickness 150 material insulation scale 0.5 angle 20 { (0,2000) (3000,4000) }
    wall id=p partition thickness 120 { (3500,0) (3500,4000) }
    window on o at 2000 width 1200
    door on p at 1500 width 900
  }
  place unit() as a at (0,0)
  place unit() as b at (14000,0) rotate 90
  place unit() as c at (20000,6000) mirror x
}`;

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("the walls' material in a PDF", () => {
  it("tells brick from concrete on the plan, under `theme mono` too", async () => {
    for (const theme of ["", "theme mono"]) {
      const { ops, codes } = await draw(`plan "Two" {
        ${theme}
        wall exterior thickness 250 material brick { (0,0) (4000,0) (4000,3000) }
        wall exterior thickness 250 material concrete { (4000,3000) (0,3000) (0,0) }
      }`);
      const paints = wallPaints(ops);
      expect(paints).toHaveLength(2);
      expect(new Set(paints.map((p) => p.name)).size).toBe(2);
      expect(codes).toEqual([]);
    }
  });

  it("cuts each pattern by the SVG's own outline: slanted, curved, turned, mirrored, clear of openings", async () => {
    const { svg, ops, scene } = await draw(TURNED);
    const want = svgWalls(svg);
    expect(want.map((w) => w.id)).toEqual(["hatch-brick", "hatch-insulation-s0_5-a20", "poche"]);
    const got = wallPaints(ops);
    expect(got).toHaveLength(3);
    for (const [i, g] of got.entries()) {
      expect(near(g.loops, want[i]!.loops), want[i]!.id).toBe(true);
      expect(g.fill).toBe(rgb(scene.theme.pocheHatch));
    }
    const [brick, , poche] = got.map((g) => g.loops) as [P[][], P[][], P[][]];
    // Each placement: a point of the wall, then the middle of its opening. `b` is (x, y) → (14000 - y, x)
    // (the outlines above cover `c`).
    const at = [(x: number, y: number) => [x, y], (x: number, y: number) => [14000 - y, x]] as const;
    for (const to of at) {
      const on = (loops: P[][], x: number, y: number) => inside(loops, ...(to(x, y) as [number, number]));
      expect([on(brick, 1000, 0), on(brick, 2000, 0)]).toEqual([true, false]);
      expect([on(poche, 3500, 3000), on(poche, 3500, 1500)]).toEqual([true, false]);
    }
  });

  it("repeats where the SVG does: the tile's size, its turn, and a corner of a tile on the plan's origin", async () => {
    for (const head of ["", "paper A3 landscape\n  scale 1:100"]) {
      const { svg, ops, raw, scene } = await draw(TURNED.replace("{\n", `{\n  ${head}\n`));
      const [vx, vy, vw, vh] = /viewBox="([^"]*)"/.exec(svg)![1]!.split(" ").map(Number) as number[];
      const box = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(raw)!;
      const k = Number(box[1]) / vw!;
      expect(Number(box[2]) / vh!).toBeCloseTo(k, 3);
      const paints = wallPaints(ops);
      expect(paints).toHaveLength(3);
      for (const [i, { id }] of svgWalls(svg).entries()) {
        const tag = svg.slice(svg.indexOf(`<pattern id="${id}"`));
        const open = tag.slice(0, tag.indexOf(">"));
        const size = (n: string) => Number(new RegExp(` ${n}="([\\d.]+)"`).exec(open)![1]);
        const turn = (Number(/rotate\(([-\d.]+)\)/.exec(open)?.[1] ?? 0) * Math.PI) / 180;
        const num = new RegExp(`${paints[i]!.name} (\\d+) 0 R`).exec(raw)![1]!;
        const dict = raw.slice(raw.indexOf(`\n${num} 0 obj`), raw.indexOf("stream", raw.indexOf(`\n${num} 0 obj`)));
        const list = (key: string) => dict.slice(dict.indexOf(key)).split("[")[1]!.split("]")[0]!.trim().split(/\s+/);
        const [, , w, h] = list("/BBox").map(Number) as number[];
        const m = list("/Matrix").map(Number) as [number, number, number, number, number, number];
        // The tile's far corner, carried to the page and back to the plan, is the SVG tile's, turned.
        const plan = (x: number, y: number): P => ({
          x: (m[0] * x + m[2] * y + m[4]) / k + vx!,
          y: (Number(box[2]) - (m[1] * x + m[3] * y + m[5])) / k + vy!,
        });
        const corner = plan(0, 0);
        // Half a millimetre of plan at 1:100 is a seventieth of a point: pdfkit's printed decimals.
        expect(Math.hypot(corner.x, corner.y), id).toBeLessThan(0.5);
        const far = plan(w!, h!);
        const [sw, sh] = [size("width"), size("height")];
        expect(Math.abs(far.x - (sw * Math.cos(turn) - sh * Math.sin(turn))), id).toBeLessThan(0.5);
        expect(Math.abs(far.y - (sw * Math.sin(turn) + sh * Math.cos(turn))), id).toBeLessThan(0.5);
      }
      expect(scene.hatches.length).toBe(3);
    }
  });

  it("leaves the walls of a plan that names no material flat, whatever else it says of them", async () => {
    for (const extra of ["", 'style wall { fill: "#aabbcc" hatch: "#112233" }', "theme mono"]) {
      const { ops, scene } = await draw(`plan "Plain" {
        ${extra}
        wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
        wall partition thickness 100 status new { (2000,0) (2000,4000) }
        room at (100,100) size 1800x3800 floor tile
      }`);
      // The one pattern paint is the floor's.
      expect(wallPaints(ops)).toHaveLength(1);
      expect(flat(ops, scene.theme.pocheBase)).toBeGreaterThan(0);
      expect(flat(ops, "#aabbcc")).toBe(0);
    }
  });

  it("takes a plain poché with a scale or an angle of its own for a material", async () => {
    for (const clause of ["material poche scale 2", "material poche angle 30"]) {
      const { ops } = await draw(`plan "Own" { wall exterior thickness 200 ${clause} { (0,0) (5000,0) (5000,4000) } }`);
      expect(wallPaints(ops)).toHaveLength(1);
    }
    // A new wall is solid, whatever its material, so it names none for the others.
    const { ops } = await draw(`plan "New" {
      wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) }
      wall partition thickness 100 material brick status new { (2000,0) (2000,4000) }
    }`);
    expect(wallPaints(ops)).toEqual([]);
  });

  it("draws a named material in the ink of `style wall`, and a new wall solid", async () => {
    const { ops, scene } = await draw(`plan "Ink" {
      style wall { fill: "#aabbcc" hatch: "#112233" }
      wall exterior thickness 200 material brick { (0,0) (5000,0) (5000,4000) (0,4000) close }
      wall partition thickness 100 material tile status new { (2000,0) (2000,4000) }
    }`);
    expect(wallPaints(ops).map((p) => p.fill)).toEqual([rgb("#112233")]);
    expect(flat(ops, "#aabbcc")).toBe(1);
    expect(flat(ops, scene.theme.pocheBase)).toBe(0);
  });

  it("keeps the base of `style wall` where the pattern itself cannot be drawn", async () => {
    const wall = (material: string, hatch = "") => `plan "Base" {
      style wall { fill: "#aabbcc" ${hatch} }
      wall exterior thickness 200 material ${material} { (0,0) (5000,0) (5000,4000) (0,4000) close }
    }`;
    for (const [src, code] of [
      // A line colour a PDF cannot write, a tile that prints as nothing, and one past the limit.
      [wall("brick", 'hatch: "oklch(0.5 0.2 30)"'), "W_PDF_COLOR_UNSUPPORTED"],
      [wall("brick scale 0.00001"), "W_PDF_PATTERN_DENSE"],
      [wall("brick scale 0.005"), "W_PDF_PATTERN_DENSE"],
    ] as const) {
      const { ops, scene, codes } = await draw(src);
      expect(codes).toEqual([code]);
      expect(flat(ops, "#aabbcc")).toBe(1);
      expect(flat(ops, scene.theme.pocheBase)).toBe(0);
    }
  });

  describe("the wall patterns of a page have a limit", () => {
    // A ring whose band is 30,000 mm by 200 mm, 6,000,000 mm² whatever its corners; at 1:100 the
    // `tile` pattern repeats every 216 mm, so 50,000 repeats need a scale of √120 ÷ 216 = 0.0507.
    const ring = (material: string, at = 0, more = "") => `plan "Ring" {
      paper A2 landscape
      scale 1:100
      wall exterior thickness 200 material ${material} { (${at},${at}) (${at + 10000},${at}) (${at + 10000},${at + 5000}) (${at},${at + 5000}) close }
      ${more}
    }`;
    const patterns = (ops: readonly PdfOperator[]): number =>
      ops.filter((o) => o.op === "scn" && o.args.at(-1)!.startsWith("/P")).length;

    it("counted over the wall alone, not the floor it encloses, and alike far from the origin", async () => {
      for (const at of [0, 4_000_000]) {
        const fits = await draw(ring("tile scale 0.051", at));
        expect([wallPaints(fits.ops).length, fits.codes]).toEqual([1, []]);
        const over = await draw(ring("tile scale 0.0505", at));
        expect([wallPaints(over.ops).length, over.codes]).toEqual([0, ["W_PDF_PATTERN_DENSE"]]);
        expect(over.messages[0]).toContain("tile scale 0.0505");
        expect(flat(over.ops, over.scene.theme.pocheBase)).toBe(1);
      }
    });

    it("the legend's swatch counts too, and is drawn plain with its walls", async () => {
      // 6,000,000 mm² take 49,639 repeats at 0.0509, and the swatch the rest of the 50,000.
      const bare = await draw(ring("tile scale 0.0509"));
      expect([patterns(bare.ops), bare.codes]).toEqual([1, []]);
      const { ops, codes, scene } = await draw(ring("tile scale 0.0509", 0, "legend"));
      expect([patterns(ops), codes]).toEqual([0, ["W_PDF_PATTERN_DENSE"]]);
      expect(flat(ops, scene.theme.pocheBase)).toBe(2);
      const both = await draw(ring("tile", 0, "legend"));
      expect([patterns(both.ops), both.codes]).toEqual([2, []]);
    });

    it("the smallest is served first: a fine brick does not take the room of a default insulation", async () => {
      // 49,941 repeats of brick, which comes first in the drawing, and about 80 of insulation.
      const thin = "wall partition thickness 200 material insulation { (1000,2500) (9000,2500) }";
      const alone = await draw(ring("brick scale 0.04457"));
      expect([wallPaints(alone.ops).length, alone.codes]).toEqual([1, []]);
      const { svg, ops, messages } = await draw(ring("brick scale 0.04457", 0, thin));
      expect(svgWalls(svg).map((w) => w.id.split("-")[1])).toEqual(["brick", "insulation"]);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toContain("of brick scale 0.04457 are");
      const drawn = wallPaints(ops);
      expect(drawn).toHaveLength(1);
      expect(near(drawn[0]!.loops, svgWalls(svg)[1]!.loops)).toBe(true);
    });

    it("the area a thin wall goes round has a limit of its own, and a full A0 sheet is within it", async () => {
      const site = (scale: string) => `plan "Site" {
        paper A0 landscape
        scale 1:100
        wall exterior thickness 50 material tile scale ${scale} { (0,0) (100000,0) (100000,70000) (0,70000) close }
      }`;
      // 100 m by 70 m over a tile of 216 mm by the scale: 3,000,000 at 0.2236, the wall alone under 8,000.
      const fits = await draw(site("0.23"));
      expect([wallPaints(fits.ops).length, fits.codes]).toEqual([1, []]);
      const over = await draw(site("0.22"));
      expect([wallPaints(over.ops).length, over.codes]).toEqual([0, ["W_PDF_PATTERN_DENSE"]]);

      const wide = (m: string, y: number) => `wall partition thickness 150 ${m} { (0,${y}) (108000,${y}) }`;
      const full = await draw(`plan "Full" {
        paper A0 landscape
        scale 1:100
        legend
        wall exterior thickness 300 material brick { (0,0) (108000,0) (108000,74000) (0,74000) close }
        ${wide("material insulation", 10000)}
        ${wide("material concrete", 20000)}
        ${wide("material tile", 30000)}
        ${wide("", 40000)}
        wall partition thickness 150 { (50000,0) (50000,74000) }
      }`);
      expect([patterns(full.ops), full.codes]).toEqual([10, []]);
    });

    it("says so for a tile too small to print, and names eight materials at most", async () => {
      const walls = Array.from(
        { length: 11 },
        (_, i) =>
          `wall partition thickness 100 material brick scale 0.0000${i + 11} { (0,${i * 500}) (3000,${i * 500}) }`,
      );
      const { ops, messages } = await draw(`plan "Fine" {\n${walls.join("\n")}\n}`);
      expect(wallPaints(ops)).toEqual([]);
      expect(messages).toHaveLength(1);
      expect(messages[0]!.split("brick scale")).toHaveLength(9);
      expect(messages[0]).toContain("and 3 more");
    });
  });
});
