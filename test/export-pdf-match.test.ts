/**
 * The PDF against the SVG's own renderer (card RM9.940): a CSS colour paints the colour the PNG shows,
 * and a text's baseline lies where resvg puts `dominant-baseline="central"`, in every face and turn.
 */

import { Resvg } from "@resvg/resvg-js";
import { describe, expect, it } from "vitest";
import { bundledFontPath, cjkFont } from "../src/backends/font.js";
import type { Diagnostic } from "../src/diagnostics.js";
import { pdfPageScale, toPdf } from "../src/export/pdf.js";
import { compile, type Scene } from "../src/index.js";
import { RENDER_PASSES } from "../src/scene.js";
import { type PdfOperator, readPdf } from "./helpers/pdf-content.js";

const HAS_PDFKIT = await import("pdfkit" as string).then(
  () => true,
  () => false,
);

function built(src: string): { scene: Scene; svg: string } {
  const { scene, svg, errors } = compile(src, { noCache: true });
  expect(errors).toEqual([]);
  return { scene: scene!, svg };
}

const plan = (theme: string, more = "") => `plan "P" {
  theme { ${theme} }
  room id=r at (0,0) size 4000x3000 label "Hall" ${more}
  walls from rooms exterior 200 partition 100
}`;

/** An RGB triple as the operands pdfkit writes. */
const op = (rgb: readonly number[]) => rgb.map((v) => v / 255).join(" ");

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("PDF colours are the SVG's", () => {
  it.each([
    ["rgb(200,0,0)", [200, 0, 0]],
    ["rgb(200 10 20)", [200, 10, 20]],
    ["RGB( 50% , 0% , 100% )", [128, 0, 255]],
    ["hsl(0 100% 40%)", [204, 0, 0]],
    ["hsl(210, 50%, 40%)", [51, 102, 153]],
    ["hsl(-150deg 50% 40%)", [51, 102, 153]],
    ["rebeccapurple", [102, 51, 153]],
    ["currentColor", [0, 0, 0]],
  ] as const)("%s", async (colour, rgb: readonly number[]) => {
    const { scene, svg } = built(plan(`room: "${colour}" wall: "${colour}" roomLabel: "${colour}"`));
    // The floor's own pixel in the PNG, clear of the walls and the name. resvg rounds `hsl()` down, and
    // reads neither a negative angle nor `rebeccapurple`, which a browser does (the values are CSS's).
    const shown = new Resvg(svg, { fitTo: { mode: "width", value: 600 } }).render();
    const { pixels } = shown;
    const at = (Math.round(shown.height * 0.4) * shown.width + Math.round(shown.width * 0.35)) * 4;
    if (!/-150|rebecca/.test(colour))
      for (const [i, v] of rgb.entries()) expect(Math.abs(pixels[at + i]! - v), colour).toBeLessThanOrEqual(1);

    const seen: Diagnostic[] = [];
    const { paints, version } = readPdf(await toPdf(scene, { onDiagnostic: (d) => seen.push(d) }));
    expect(seen).toEqual([]);
    expect(version).toBe("1.3");
    const want = op(rgb);
    expect(paints.some((p) => p.op === "f" && p.fill === want)).toBe(true);
    expect(paints.some((p) => p.op === "S" && p.stroke === want)).toBe(true);
    expect(paints.find((p) => p.op === "TJ")!.fill).toBe(want);
  });

  it.each(["rgba(200,0,0,0.5)", "rgb(200 0 0 / 50%)", "hsla(0,100%,39.2157%,.5)"])("%s keeps its alpha", async (c) => {
    const { version, paints } = readPdf(await toPdf(built(plan(`room: "${c}"`)).scene));
    expect(version).toBe("1.4");
    expect(paints.filter((p) => p.fill === op([200, 0, 0])).map((p) => p.fillAlpha)).toEqual([0.501961]);
  });

  it.each(["transparent", "none"])("%s draws nothing, not black", async (c) => {
    const { paints } = readPdf(
      await toPdf(built(plan(`room: "${c}" wall: "${c}" roomLabel: "${c}" annotation: "${c}"`)).scene),
    );
    // Of the words, only the floor area, which has an ink of its own.
    expect(paints.filter((p) => p.op === "TJ")).toHaveLength(1);
    expect(paints.filter((p) => p.op === "S")).toEqual([]);
    const plain = readPdf(await toPdf(built(plan("")).scene));
    // The page and the walls' poché are left.
    expect(plain.paints.filter((p) => p.op === "f").length).toBeGreaterThan(2);
    expect(paints.filter((p) => p.op === "f")).toHaveLength(2);
  });

  it("a floor pattern takes an rgb() and a named ink", async () => {
    for (const [colour, rgb] of [
      ["rgb(10,20,30)", [10, 20, 30]],
      ["crimson", [220, 20, 60]],
    ] as const) {
      const { paints } = readPdf(await toPdf(built(plan(`pocheHatch: "${colour}"`, "floor tile")).scene));
      expect(
        paints.filter((p) => p.fill.startsWith(`${op(rgb)} /P`)),
        colour,
      ).toHaveLength(1);
    }
  });

  it("names the colours a PDF cannot draw, and draws them grey", async () => {
    const odd = 'room: "oklch(0.9 0.1 30)" wall: "lab(40 50 20)" roomLabel: "oklch(0.9 0.1 30)" pocheHatch: "#12345"';
    const seen: Diagnostic[] = [];
    const pdf = await toPdf(built(plan(odd, "floor tile")).scene, { onDiagnostic: (d) => seen.push(d) });
    expect(seen.map((d) => [d.code, d.severity])).toEqual([["W_PDF_COLOR_UNSUPPORTED", "warning"]]);
    for (const c of ["oklch(0.9 0.1 30)", "lab(40 50 20)", "#12345"]) expect(seen[0]!.message).toContain(`"${c}"`);
    const { paints } = readPdf(pdf);
    const grey = op([128, 128, 128]);
    expect(paints.some((p) => p.op === "f" && p.fill === grey)).toBe(true);
    expect(paints.some((p) => p.op === "S" && p.stroke === grey)).toBe(true);
    expect(paints.find((p) => p.op === "TJ")!.fill).toBe(grey);
    expect(paints.some((p) => p.fill.includes("/P"))).toBe(false);
  });
});

type Matrix = [number, number, number, number, number, number];
const times = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[1] * n[2],
  m[0] * n[1] + m[1] * n[3],
  m[2] * n[0] + m[3] * n[2],
  m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4],
  m[4] * n[1] + m[5] * n[3] + n[5],
];

/** Where each string starts and which way it runs, in page points from the top left, in draw order. */
function origins(ops: readonly PdfOperator[]): { x: number; y: number; cos: number; sin: number }[] {
  const height = Number(ops.find((o) => o.op === "cm")!.args[5]);
  let ctm: Matrix = [1, 0, 0, 1, 0, 0];
  let line: Matrix = ctm;
  const stack: Matrix[] = [];
  const out: { x: number; y: number; cos: number; sin: number }[] = [];
  for (const { op: o, args } of ops) {
    if (o === "q") stack.push(ctm);
    else if (o === "Q") ctm = stack.pop()!;
    else if (o === "cm") ctm = times(args.map(Number) as Matrix, ctm);
    else if (o === "Tm") line = args.map(Number) as Matrix;
    else if (o === "TJ") {
      const m = times(line, ctm);
      const len = Math.hypot(m[0], m[1]);
      out.push({ x: m[4], y: height - m[5], cos: m[0] / len, sin: -m[1] / len });
    }
  }
  return out;
}

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("PDF text sits where the SVG's does", () => {
  /** How far resvg sets a string below its point for `central`, in ems, set as `src/backends/png.ts` sets it. */
  async function central(text: string): Promise<number> {
    const fontFiles = [await bundledFontPath(), (await cjkFont())!.path];
    const bottom = (attr: string): number => {
      const svg =
        `<svg xmlns="http://www.w3.org/2000/svg" width="4500" height="2000"><g font-family="Helvetica, Arial, sans-serif">` +
        `<text x="100" y="1000" font-size="1000"${attr}>${text}</text></g></svg>`;
      const r = new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: "Roboto" } }).render();
      const { pixels } = r; // Each read copies the whole picture.
      let last = pixels.length - 1;
      while (last > 0 && pixels[last]! < 128) last -= 4;
      return Math.floor(last / 4 / r.width);
    };
    return (bottom(' dominant-baseline="central"') - bottom("")) / 1000;
  }

  it("for Latin, Chinese and mixed text, level and turned", { timeout: 60_000 }, async () => {
    // One string of each face at each of four turns. Only Č is missing from the CJK face and 约 from
    // Roboto, so the third word is drawn as three strings on one line.
    const words = ["4000", "约四米", "约Č米", "Čg"];
    const ends = ["(4000,0)", "(0,4000)", "(3000,2500)", "(-2000,3500)"];
    const dims = words.flatMap((w, i) => ends.map((e) => `dim (0,0)->${e} offset ${300 + i * 900} text "${w}"`));
    const { scene } = built(`plan "T" {
      paper A3
      scale 1:50
      room id=r at (0,0) size 4000x3000
      ${dims.join("\n      ")}
    }`);
    const page = readPdf(await toPdf(scene)).streams.find((s) => s.name.startsWith("page"))!;
    const starts = origins(page.ops);
    const k = pdfPageScale(scene);
    const sheet = scene.sheet!.page!;
    const offsets = new Map(await Promise.all(words.map(async (w) => [w, await central(w)] as const)));
    let drawn = 0;
    let checked = 0;
    for (const pass of RENDER_PASSES) {
      for (const { layer, prim } of scene.nodes) {
        if (layer !== pass || prim.t !== "text") continue;
        const runs = starts.slice(drawn, drawn + (prim.value === words[2] ? 3 : 1));
        drawn += runs.length;
        const offset = offsets.get(prim.value);
        if (offset === undefined) continue;
        const turn = ((prim.rotate ?? 0) * Math.PI) / 180;
        for (const s of runs) {
          expect(s.cos, prim.value).toBeCloseTo(Math.cos(turn), 4);
          expect(s.sin, prim.value).toBeCloseTo(Math.sin(turn), 4);
          // How far below its point, across the line, in ems. resvg's raster is good to a thousandth or two.
          const dx = s.x - (prim.at.x - sheet.x) * k;
          const dy = s.y - (prim.at.y - sheet.y) * k;
          const below = (dy * Math.cos(turn) - dx * Math.sin(turn)) / (prim.size * k);
          expect(Math.abs(below - offset), prim.value).toBeLessThan(0.003);
        }
        checked++;
      }
    }
    expect(checked).toBe(16);
  });
});
