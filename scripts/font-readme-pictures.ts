/**
 * The two pictures on `packages/font-cjk/README.md` (card RM9.261): one plan exported to PNG without
 * and with `@chanmeng666/archlang-font-cjk`, through the compiler's own PNG export. An SVG cannot show
 * the difference, because it draws a label in the reader's own font.
 *
 * Run by hand when the label's look changes: `npx tsx scripts/font-readme-pictures.ts`. The PNGs are
 * committed, not built: the docs build has no PNG export, and a rasteriser's bytes are not promised
 * across platforms, so no drift check writes them. `test/readme-package-pictures.test.ts` makes them
 * again and compares the pixels. The font is switched off through the tests' own seam.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as font from "@chanmeng666/archlang-font-cjk";
import { setCjkFontForTesting } from "../src/backends/font.js";
import { renderPngFromSvg } from "../src/backends/png.js";
import { compile } from "../src/index.js";
import { isDirectRun } from "./direct-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Where the docs site serves the pictures from. */
export const FONT_PICTURES = "docs-site/public/font-cjk";

/** The plan drawn: one bedroom (卧室) with a door. */
export const FONT_PICTURE_PLAN = `plan "One room" {
  units mm
  north hidden
  room id=bedroom at (0,0) size 3000x2600 label "卧室" uses bedroom
  wall exterior thickness 150 { (0,0) (3000,0) (3000,2600) (0,2600) close }
  door on bedroom.bottom at center width 800 swing in
}
`;

/** The close-up around the room's name, in mm: at a README's size the whole room's label is too small. */
const FRAME = { width: 840, height: 480 };
const PIXELS_PER_MM = 0.8;

/** The plan's name label drawn both ways: the PNG, its size and the codes the export reports. */
export async function fontPictures(): Promise<Record<"without" | "with", { png: Uint8Array; codes: string[] }>> {
  const { svg, diagnostics } = compile(FONT_PICTURE_PLAN, { drawingOnly: true });
  if (!svg || diagnostics.some((d) => d.severity === "error"))
    throw new Error("the font picture's plan does not compile");
  const label = /<text x="([\d.]+)" y="([\d.]+)"[^>]*>卧室<\/text>/.exec(svg);
  if (!label) throw new Error("the font picture's plan draws no 卧室 label");
  const x = Number(label[1]) - FRAME.width / 2;
  const y = Number(label[2]) - FRAME.height / 2 + 40;
  const close = svg.replace(/viewBox="[^"]*"/, `viewBox="${x} ${y} ${FRAME.width} ${FRAME.height}"`);
  const draw = async (face: { path: string; family: string } | null) => {
    const codes: string[] = [];
    setCjkFontForTesting(face);
    try {
      const png = await renderPngFromSvg(close, {
        scale: PIXELS_PER_MM,
        onDiagnostic: (d) => codes.push(d.code ?? ""),
      });
      return { png, codes };
    } finally {
      setCjkFontForTesting(undefined);
    }
  };
  return { without: await draw(null), with: await draw({ path: font.fontPath, family: font.fontFamily }) };
}

export async function main(): Promise<void> {
  mkdirSync(resolve(ROOT, FONT_PICTURES), { recursive: true });
  for (const [name, { png }] of Object.entries(await fontPictures())) {
    writeFileSync(resolve(ROOT, FONT_PICTURES, `${name}.png`), png);
    process.stdout.write(`✓ ${FONT_PICTURES}/${name}.png\n`);
  }
}

if (isDirectRun(import.meta.url)) await main();
