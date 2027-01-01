/**
 * Translucent colours in a PDF (cards RM9.834, RM9.899), checked with a reader of its own
 * (`test/helpers/pdf-content.ts`): the header names a version that has transparency exactly when the
 * file uses it, no operator stands between a path and its paint, and each mark carries its own alpha.
 */

import { describe, expect, it } from "vitest";
import { toPdf } from "../src/export/pdf.js";
import { compile, type Scene } from "../src/index.js";
import { type PdfPaint, pdfOperators, pdfOrderFaults, readPdf } from "./helpers/pdf-content.js";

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
  'annotation: "#01020380" annotationMuted: "#04050680" label: "#07080980" }';

describe.skipIf(!HAS_PDFKIT && !process.env.CI)("translucent colours in a PDF", () => {
  it("the reader finds a misplaced operator, and passes a legal stream", () => {
    const faults = (s: string) => pdfOrderFaults(pdfOperators(s));
    expect(faults("q 1 w 0 0 m 1 1 l h W n /P cs 1 0 0 /P1 scn 0 0 5 5 re f* Q BT [<0001> 0] TJ ET")).toEqual([]);
    expect(faults("0 0 5 5 re q /Gs1 gs f Q")).toEqual(["re > q", "q > gs"]);
    expect(faults("0 0 m 1 1 l 1 w S")).toEqual(["l > w"]);
    expect(faults("0 0 5 5 re W 0 0 m f")).toEqual(["W > m"]);
    expect(faults("f q")).toEqual(["start > f", "q > end"]);
  });

  it.each([
    ["hatch", 'style wall { hatch: "#11223380" }', `${rgb("#112233")} /P1`, 0x80],
    ["hatch in four digits", 'style wall { hatch: "#1238" }', `${rgb("#112233")} /P1`, 0x88],
    ["fill", 'style wall { fill: "#aabbcc40" }', rgb("#aabbcc"), 0x40],
  ])("a legend swatch under `style wall` with a translucent %s needs PDF 1.4", async (_, style, fill, byte) => {
    const { version, paints, hasAlpha } = await read(walls(style));
    expect(hasAlpha).toBe(true);
    expect(version).toBe("1.4");
    expect(paints.filter((p) => p.fill === fill && p.fillAlpha === alpha(byte))).toHaveLength(1);
  });

  it("keeps PDF 1.3 when the walls' own opaque ink replaces a translucent one", async () => {
    const own = 'style wall { fill: "#aabbcc" hatch: "#112233" }';
    const { version, hasAlpha } = await read(walls(`theme { wallHatch: "#11223380" } ${own}`));
    expect({ version, hasAlpha }).toEqual({ version: "1.3", hasAlpha: false });
    // No legend: the walls' poché is flat, so its ink is never drawn.
    const bare = await read(walls('style wall { hatch: "#11223380" }').replace("legend", ""));
    expect({ version: bare.version, hasAlpha: bare.hasAlpha }).toEqual({ version: "1.3", hasAlpha: false });
  });

  it.each([
    ["every colour", TRANSLUCENT],
    ["only the lettering", 'theme { label: "#07080980" }'],
    ["only the page", 'theme { background: "#fff8" }'],
    ["only the pattern ink, turned", 'theme { wallHatch: "#10203040" }'],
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

  it("gives each letter and each pattern its colour's alpha, and nothing after it", async () => {
    const { paints } = await read(everything(TRANSLUCENT));
    const all = (keep: (p: PdfPaint) => boolean) => [...new Set(paints.filter(keep).map((p) => p.fillAlpha))];
    const inks = paints.filter((p) => p.fill.includes("/P"));
    expect(inks.length).toBeGreaterThanOrEqual(3);
    expect(all((p) => p.fill.includes("/P"))).toEqual([alpha(0x40)]);
    const letters = paints.filter((p) => p.op === "TJ");
    expect(new Set(letters.map((p) => p.fill)).size).toBeGreaterThanOrEqual(3);
    expect(all((p) => p.op === "TJ")).toEqual([alpha(0x80)]);
    // One translucent label leaves every other mark opaque.
    const one = await read(everything('theme { label: "#07080980" }'));
    for (const p of one.paints) expect(p.fillAlpha).toBe(p.fill === rgb("#070809") ? alpha(0x80) : 1);
    expect(one.paints.some((p) => p.fillAlpha < 1)).toBe(true);
  });

  it("paints the same marks in the same order as the opaque drawing", async () => {
    const opaque = await read(everything(TRANSLUCENT.replaceAll(/"#(\w{3})\w"/g, '"#$1"').replaceAll(/(#\w{6})\w\w/g, "$1")));
    const clear = await read(everything(TRANSLUCENT));
    expect(opaque.version).toBe("1.3");
    expect(opaque.hasAlpha).toBe(false);
    const marks = (r: typeof clear) => r.paints.map((p) => `${p.op} ${p.fill}`);
    expect(marks(clear)).toEqual(marks(opaque));
    const path = (r: typeof clear) =>
      r.streams.map((s) => s.ops.filter((o) => /^(?:m|l|c|h|re|W\*?|cm)$/.test(o.op)));
    expect(path(clear)).toEqual(path(opaque));
  });
});
