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
import { textLines } from "../src/text-layout.js";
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

// The first case of a run loads the PDF writer, its fonts and resvg, over the default 5 s on a busy Windows runner.
describe.skipIf(!HAS_PDFKIT && !process.env.CI)("PDF colours are the SVG's", { timeout: 30_000 }, () => {
  it.each([
    ["rgb(200,0,0)", [200, 0, 0]],
    ["rgb(200 10 20)", [200, 10, 20]],
    ["RGB( 50% , 0% , 100% )", [128, 0, 255]],
    ["hsl(0 100% 40%)", [204, 0, 0]],
    ["hsl(210, 50%, 40%)", [51, 102, 153]],
    ["hsl(-150deg 50% 40%)", [51, 102, 153]],
    [" #b00020 ", [176, 0, 32]],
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

  // `wallFill` is also the base a pattern is painted on. The marks are drawn whether or not it paints.
  it.each(["none", "transparent"])("a pattern on a wallFill of %s keeps its marks, floor and paving", async (c) => {
    const ground = "outdoor paving at (5000,0) size 3000x3000";
    for (const [src, count] of [
      [plan(`wallFill: "${c}"`, "floor tile"), 1],
      [plan(`wallFill: "${c}"`, "floor tile").replace(/}$/, `${ground}\n}`), 2],
    ] as const) {
      const { paints } = readPdf(await toPdf(built(src).scene));
      expect(paints.filter((p) => /\/P\d/.test(p.fill))).toHaveLength(count);
    }
  });

  it.each([
    "rgb(200 0 0 0.5)",
    "rgb(10deg 0 0)",
    "rgb(200, 0 0)",
    "rgb(200 0 0, 0.5)",
    "rgb(50%, 0, 0)",
    "hsl(50% 50% 40%)",
    "hsl(210, 50, 40)",
    "hsl(0 10deg 40%)",
  ])("%s is not a CSS colour, so it is reported", async (c) => {
    const seen: Diagnostic[] = [];
    await toPdf(built(plan(`room: "${c}"`)).scene, { onDiagnostic: (d) => seen.push(d) });
    expect(seen.map((d) => d.code)).toEqual(["W_PDF_COLOR_UNSUPPORTED"]);
    expect(seen[0]!.message).toContain(`"${c}"`);
  });

  it.each([
    ["commas", ","],
    ["spaces", " "],
  ])("input validation of a long colour does bounded work: %s", async (_, gap) => {
    const { scene } = built(plan(""));
    const floor = scene.nodes.find((n) => n.layer === "floor")!;
    const painted = async (fill: string) => {
      const seen: Diagnostic[] = [];
      const pdf = await toPdf(
        { ...scene, nodes: [{ ...floor, paint: { fill } }] },
        { onDiagnostic: (d) => seen.push(d) },
      );
      return { fills: readPdf(pdf).paints.map((p) => p.fill), codes: seen.map((d) => d.code) };
    };
    const pad = " ".repeat(33_000);
    const digits = "0".repeat(33_000);
    const call = (end: string) => `rgb(${[200, 10, 20].map((v) => pad + digits + v).join(gap)}${end}`;
    const good = await painted(call(")"));
    expect(good.fills).toContain(op([200, 10, 20]));
    expect(good.codes).toEqual([]);
    const bad = await painted(call("!"));
    expect(bad.fills).toContain(op([128, 128, 128]));
    expect(bad.codes).toEqual(["W_PDF_COLOR_UNSUPPORTED"]);
  });

  it("lists eight colours at most, each cut short", async () => {
    const { scene } = built(plan(""));
    const floor = scene.nodes.find((n) => n.layer === "floor")!;
    const long = `${"x".repeat(39)}e\u0301${"y".repeat(500)}`;
    const nodes = [long, ...Array.from({ length: 10 }, (_, i) => `odd-${i}`)].map((fill) => ({
      ...floor,
      paint: { fill },
    }));
    const seen: Diagnostic[] = [];
    await toPdf({ ...scene, nodes }, { onDiagnostic: (d) => seen.push(d) });
    expect(seen[0]!.message).toContain(`"${"x".repeat(39)}…", "odd-0"`);
    expect(seen[0]!.message).toContain('"odd-6" and 3 more, so');
    expect(seen[0]!.message).not.toContain("odd-7");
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

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("PDF text sits where the SVG's does", { timeout: 30_000 }, () => {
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

  // The PNG of the name's own `<text>`, its words made "H", whose foot is the baseline of its line.
  it.each(["Kitchen Kitchen", "厨房厨房 客厅客厅", "室Č Kitchen"])(
    "for each line of a wrapped name: %s",
    { timeout: 60_000 },
    async (label) => {
      const { scene, svg } = built(`plan "W" {
      room id=r at (0,0) size 700x3000 label "${label}"
      room at (700,0) size 4000x3000 label ""
    }`);
      const name = scene.nodes.find((n) => n.prim.t === "text" && n.prim.value === label)!.prim;
      if (name.t !== "text") throw new Error("no name");
      const lines = textLines(name);
      expect(lines.length).toBeGreaterThan(1);

      const text = svg.match(/<text [^>]*>.*?<\/text>/g)!.find((t) => t.includes(lines[0]!.value))!;
      const px = 0.5;
      const box = { x: name.at.x - 1000, y: name.at.y - 1000, side: 2000 };
      const picture = new Resvg(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x} ${box.y} ${box.side} ${box.side}">` +
          `<g font-family="Helvetica, Arial, sans-serif">${text.replace(/>[^<]+</g, ">H<")}</g></svg>`,
        {
          fitTo: { mode: "width", value: box.side / px },
          font: { fontFiles: [await bundledFontPath()], loadSystemFonts: false, defaultFontFamily: "Roboto" },
        },
      ).render();
      const { pixels } = picture;
      const inked = (row: number) => {
        for (let i = row * picture.width * 4 + 3; i < (row + 1) * picture.width * 4; i += 4)
          if (pixels[i]! >= 128) return true;
        return false;
      };
      const feet: number[] = [];
      for (let row = 0, was = false; row < picture.height; row++) {
        const now = inked(row);
        if (was && !now) feet.push(box.y + row * px);
        was = now;
      }
      expect(feet).toHaveLength(lines.length);

      const page = readPdf(await toPdf(scene)).streams.find((s) => s.name.startsWith("page"))!;
      const k = pdfPageScale(scene);
      const top = scene.bounds.minY - scene.chrome!.margin.top;
      const drawn = origins(page.ops).map((s) => s.y / k + top);
      for (const y of feet)
        expect(
          drawn.some((d) => Math.abs(d - y) <= 0.006 * name.size),
          `${y}`,
        ).toBe(true);
    },
  );
});
