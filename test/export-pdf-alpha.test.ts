/**
 * Translucent colours in a PDF (cards RM9.834, RM9.899) and the order of every PDF's operators (RM9.914), checked with a reader of its own
 * (`test/helpers/pdf-content.ts`): the header names a version that has transparency exactly when the
 * file sets an alpha, no operator stands between a path and its paint, and each mark carries its own alpha.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { toPdf } from "../src/export/pdf.js";
import { compile, type Scene } from "../src/index.js";
import { type PdfOperator, pdfOperators, pdfOrderFaults, readPdf } from "./helpers/pdf-content.js";

const HAS_PDFKIT = await import("pdfkit" as string).then(
  () => true,
  () => false,
);

function sceneOf(src: string): Scene {
  const { scene, diagnostics } = compile(src);
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return scene!;
}

const read = async (src: string) => readPdf(await toPdf(sceneOf(src)));

/** `#rrggbb` as the operands pdfkit writes. */
const rgb = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16) / 255).join(" ");
/** The alpha byte as the PDF prints it. */
const alpha = (byte: number) => Number((byte / 255).toFixed(6));

const walls = (style: string, more = "") => `plan "W" {
  legend
  ${style}
  wall exterior thickness 200 material brick { (0,0) (6000,0) (6000,4000) (0,4000) close }
  ${more}
}`;

/** Every paint the exporter has: poché, floor and ground patterns cut round labels, curves, dashes, chrome. */
const everything = (head: string) => `plan "Everything" {
  ${head}
  legend
  north 30
  title { project "Alpha" drawn_by "A" date "2027-01-01" }
  wall exterior thickness 200 material brick { (0,0) (6000,0) arc (6000,4000) radius 3600 (0,4000) close }
  wall partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "Left" floor tile
  room id=b circle at (4300,2000) radius 1200 label "Drum" floor boards
  outdoor paving at (0,-4000) size 6000x3000 label "Terrace"
  door at (3000,2000) width 900 wall partition hinge left swing in
  window at (1500,0) width 900 wall exterior
  furniture bed at (200,200) size 1500x2000
  dims auto
}`;

const TRANSLUCENT =
  'theme { background: "#fffe" room: "#abcdef80" wall: "#12345680" wallFill: "#65432180" wallHatch: "#10203040" ' +
  'annotation: "#01020380" annotationMuted: "#04050690" ' +
  'roomLabel: "#070809a0" areaLabel: "#0a0b0cb0" dim: "#0d0e0fc0" outdoorStroke: "#101112d0" furnitureLabel: "#131415e0" }';

/**
 * Which hatch of the Scene each fill in one colour is, as `layer material`, by the outline it is filled
 * or clipped with; "?" for a fill that is no hatch's.
 */
function paintedIn(ops: readonly PdfOperator[], fill: string, scene: Scene): string[] {
  const named = new Map<string, string>();
  for (const { layer, prim } of scene.nodes)
    if (prim.t === "hatch")
      named.set(
        prim.region
          .flat()
          .map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
          .join(" "),
        `${layer} ${prim.material}`,
      );
  const out: string[] = [];
  let now = "";
  let outline = "";
  let points: string[] = [];
  for (const { op, args } of ops) {
    if (op === "scn") now = args.join(" ");
    else if (op === "m" || op === "l") points.push(args.map((a) => Number(a).toFixed(2)).join(" "));
    // A clip's outline stays for the box filled inside it.
    else if (op === "W") outline = points.join(" ");
    else if (PAINTS.has(op)) {
      if (points.length > 0) outline = points.join(" ");
      if (op === "f" && now === fill) out.push(named.get(outline) ?? "?");
      points = [];
    }
  }
  return out;
}
const PAINTS = new Set(["f", "S", "B", "n", "f*", "B*"]);

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("translucent colours in a PDF", () => {
  it("the reader finds a misplaced operator, and passes a legal stream", () => {
    const faults = (s: string) => pdfOrderFaults(pdfOperators(s));
    expect(faults("q 1 w 0 0 m 1 1 l h W n /P cs 1 0 0 /P1 scn 0 0 5 5 re f* Q BT [<0001> 0] TJ ET")).toEqual([]);
    expect(faults("0 0 5 5 re /Gs1 gs 1 w f")).toEqual(["re > gs", "gs > w"]);
    expect(faults("0 0 m 1 1 l 1 w S")).toEqual(["l > w"]);
    expect(faults("0 0 5 5 re W 0 0 m f")).toEqual(["W > m"]);
    expect(faults("f q")).toEqual(["start > f", "q > end"]);
  });

  it.each([
    ["hatch", 'style wall { hatch: "#11223380" }', `${rgb("#112233")} /P1`, 0x80],
    ["hatch in four digits", 'style wall { hatch: "#1238" }', `${rgb("#112233")} /P1`, 0x88],
    ["fill", 'style wall { fill: "#aabbcc40" }', rgb("#aabbcc"), 0x40],
  ])(
    "a wall and its legend swatch under `style wall` with a translucent %s need PDF 1.4",
    async (_, style, fill, byte) => {
      const scene = sceneOf(walls(style));
      const { version, streams, paints, hasAlpha } = readPdf(await toPdf(scene));
      expect(hasAlpha).toBe(true);
      expect(version).toBe("1.4");
      expect(paints.filter((p) => p.fill === fill && p.fillAlpha === alpha(byte))).toHaveLength(2);
      // RM9.1070: the wall itself and its swatch, and no third object.
      const ops = streams.find((s) => s.name.startsWith("page"))!.ops;
      expect(paintedIn(ops, fill, scene)).toEqual(["wallFill brick", "annotations brick"]);
    },
  );

  it("keeps PDF 1.3 when the walls' own opaque ink replaces a translucent one", async () => {
    const own = 'style wall { fill: "#aabbcc" hatch: "#112233" }';
    const { version, hasAlpha } = await read(walls(`theme { wallHatch: "#11223380" } ${own}`));
    expect({ version, hasAlpha }).toEqual({ version: "1.3", hasAlpha: false });
    // No legend: the wall alone draws its ink (RM9.1070).
    const bare = await read(walls('style wall { hatch: "#11223380" }').replace("legend", ""));
    expect({ version: bare.version, hasAlpha: bare.hasAlpha }).toEqual({ version: "1.4", hasAlpha: true });
  });

  it.each([
    ["every colour", TRANSLUCENT],
    ["only the lettering", 'theme { roomLabel: "#07080980" }'],
    ["only the page", 'theme { background: "#fff8" }'],
    ["only the pattern ink", 'theme { wallHatch: "#10203040" }'],
    ["a fine sheet scale", `paper A4 scale 1:1000 ${TRANSLUCENT}`],
  ])("no operator stands between a path and its paint: %s", async (_, head) => {
    const { version, streams, paints } = await read(everything(head));
    expect(version).toBe("1.4");
    // The page and the brick, tile and paving cells at the least.
    expect(streams.length).toBeGreaterThanOrEqual(4);
    expect(paints.length).toBeGreaterThan(50);
    expect(paints.some((p) => p.fillAlpha < 1)).toBe(true);
    for (const { name, ops } of streams) expect(pdfOrderFaults(ops), name).toEqual([]);
  });

  it.each([
    ["the default theme", "", 4],
    ["every colour", TRANSLUCENT.replace("#fffe", "#ffffffee").replaceAll(/(#\w{6})\w\w/g, "$1"), 4],
    ["a fine sheet scale", "paper A4 scale 1:1000", 4],
    // No pen, so no pattern: the page alone.
    ["no line weight", "theme { lineWeight: 0 }", 1],
  ])("nor in an opaque drawing, which keeps PDF 1.3: %s", async (_, head, least) => {
    const { version, streams, paints, hasAlpha } = await read(everything(head));
    expect([version, hasAlpha]).toEqual(["1.3", false]);
    expect(streams.length).toBeGreaterThanOrEqual(least);
    expect(paints.length).toBeGreaterThan(50);
    for (const { name, ops } of streams) expect(pdfOrderFaults(ops), name).toEqual([]);
  });

  it("writes an opaque colour with alpha digits as alpha 1, in the same order, under 1.4", async () => {
    for (const [digits, plain] of [
      ["#000f", "#000"],
      ["#123456ff", "#123456"],
    ]) {
      const full = await read(everything(`theme { wall: "${digits}" }`));
      expect([full.version, full.hasAlpha]).toEqual(["1.4", true]);
      for (const p of full.paints) expect([p.fillAlpha, p.strokeAlpha]).toEqual([1, 1]);
      for (const { name, ops } of full.streams) expect(pdfOrderFaults(ops), name).toEqual([]);
      const none = await read(everything(`theme { wall: "${plain}" }`));
      expect([none.version, none.hasAlpha]).toEqual(["1.3", false]);
    }
  });

  // RM-D241: the page with an overlay on is the page without it, then the overlay. The first row leaves
  // alpha to the overlay alone: `drawingOnly` drops the area footnote, which is in the annotation ink too.
  it.each([
    ["the overlay alone", "north hidden\n  scale hidden", true, "1.3"],
    ["the chrome too", "", false, "1.4"],
  ])("an overlay changes no operator before it when alpha is in %s", async (_, head, drawingOnly, offVersion) => {
    const gable = readFileSync(new URL("./fixtures/roof-planes/gable-room.arch", import.meta.url), "utf8");
    const src = gable.replace("  units mm\n", `  units mm\n  ${head}\n  theme { annotation: "#01020380" }\n`);
    expect(src).not.toBe(gable);
    const page = async (overlays: "headroom"[]) => {
      const r = compile(src, { overlays, drawingOnly, noCache: true });
      expect(r.errors).toEqual([]);
      const pdf = readPdf(await toPdf(r.scene!));
      return { ...pdf, ops: pdf.streams.find((s) => s.name.startsWith("page"))!.ops };
    };
    const off = await page([]);
    const on = await page(["headroom"]);
    expect([off.version, on.version]).toEqual([offVersion, "1.4"]);
    // All but the closing restore.
    const before = off.ops.slice(0, -1);
    expect(pdfOrderFaults(off.ops)).toEqual([]);
    expect(on.ops.slice(0, before.length)).toEqual(before);
    const run = on.ops.slice(before.length, -1);
    expect(run.filter((o) => o.op === "S").length).toBeGreaterThan(0);
    expect(pdfOrderFaults(run)).toEqual([]);
    expect(on.paints.slice(off.paints.length).some((p) => p.strokeAlpha === alpha(0x80))).toBe(true);
  });

  it("gives each letter and each pattern its colour's alpha, and nothing after it", async () => {
    const { paints } = await read(everything(TRANSLUCENT));
    const inks = paints.filter((p) => p.fill.includes("/P"));
    expect(inks.length).toBeGreaterThanOrEqual(3);
    for (const p of inks) expect(p.fillAlpha).toBe(alpha(0x40));
    // Every string, by colour: no colour is shown with another's alpha, and none opaque.
    const letters = new Set(paints.filter((p) => p.op === "TJ").map((p) => `${p.fill} @ ${p.fillAlpha}`));
    const drawn = ["#01020380", "#04050690", "#070809a0", "#0a0b0cb0", "#0d0e0fc0", "#101112d0"];
    expect([...letters].sort()).toEqual(drawn.map((c) => `${rgb(c)} @ ${alpha(Number.parseInt(c.slice(7), 16))}`));
    // So do the strokes, which the chrome and the walls draw without a fill.
    const strokes = new Set(paints.filter((p) => p.op === "S").map((p) => `${p.stroke} @ ${p.strokeAlpha}`));
    expect(strokes).toContain(`${rgb("#123456")} @ ${alpha(0x80)}`);
    expect(strokes).toContain(`${rgb("#010203")} @ ${alpha(0x80)}`);
    // One translucent label leaves every other mark opaque.
    const one = await read(everything('theme { roomLabel: "#07080980" }'));
    for (const p of one.paints) expect(p.fillAlpha).toBe(p.fill === rgb("#070809") ? alpha(0x80) : 1);
    expect(one.paints.some((p) => p.fillAlpha < 1)).toBe(true);
  });

  it("paints the same marks in the same order as the opaque drawing", async () => {
    // The same Scene with every alpha digit cut off, so only the colours' alpha differs.
    const cut = <T extends object>(o: T): T =>
      Object.fromEntries(
        Object.entries(o).map(([k, v]) => [k, typeof v === "string" ? v.replace(/^(#\w{6})\w\w$/, "$1") : v]),
      ) as T;
    const scene = sceneOf(everything(TRANSLUCENT.replace("#fffe", "#ffffffee")));
    const nodes = scene.nodes.map((n) => ({ ...n, paint: cut(n.paint) }));
    const opaque = readPdf(await toPdf({ ...scene, theme: cut(scene.theme), nodes }));
    const clear = readPdf(await toPdf(scene));
    expect(opaque.version).toBe("1.3");
    expect(opaque.hasAlpha).toBe(false);
    const marks = (r: typeof clear) =>
      r.paints.map((p) => `${p.op} ${p.op === "S" ? "" : p.fill} ${/[SB]/.test(p.op) ? p.stroke : ""}`);
    expect(marks(clear)).toEqual(marks(opaque));
    const path = (r: typeof clear) => r.streams.map((s) => s.ops.filter((o) => /^(?:m|l|c|h|re|W\*?|cm)$/.test(o.op)));
    expect(path(clear)).toEqual(path(opaque));
  });
});
