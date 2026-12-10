// Compose the three sheets documented in tools/compose-mep-example.md.
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Resvg } from "@resvg/resvg-js";

const panels = [
  { label: "ArchLang floor plan", bottom: 12000 },
  { label: "Electrical (preliminary) — archlang-mep", bottom: 12000 },
  { label: "Plumbing (preliminary) — archlang-mep", bottom: 14500 },
];

const panelWidth = 360;
const cropLeft = -1100;
const cropWidth = 10800;
const cropTop = -1350;
const font = {
  loadSystemFonts: false,
  fontFiles: [fileURLToPath(new URL("../assets/fonts/Roboto-Regular.ttf", import.meta.url))],
  defaultFontFamily: "Roboto",
};

// The sheet writer emits one primitive or complete decoration group per line.
// Measure its painted bounds, including strokes and transforms. Copy the original
// markup for anything touching the viewport so its paths and text stay intact.
function cropDrawing(sheet, bottom) {
  const [root, ...lines] = sheet.trim().split(/\r?\n/);
  const defs = lines.find((line) => line.startsWith("<defs>"));
  const visible = lines.filter((line) => {
    if (line === "</svg>") return false;
    if (line === defs || line.startsWith("<g ") || line === "</g>") return true;
    const bbox = new Resvg(`${root}${defs ?? ""}${line}</svg>`, {
      font: line.includes("<text ") ? font : { loadSystemFonts: false },
    }).getBBox();
    if (!bbox) throw new Error(`Cannot measure SVG drawing: ${line.slice(0, 80)}`);
    return (
      bbox.x <= cropLeft + cropWidth &&
      bbox.x + bbox.width >= cropLeft &&
      bbox.y <= bottom &&
      bbox.y + bbox.height >= cropTop
    );
  });
  return visible.join("\n").replace(/^<g [^>]+>\n<\/g>\n/gm, "");
}

export function composePanel(sheet, index) {
  const { label, bottom } = panels[index];
  const x = index * panelWidth;
  const cropHeight = bottom - cropTop;
  const drawing = cropDrawing(sheet, bottom)
    .replace(/\bid="([^"]+)"/g, `id="panel${index}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#panel${index}-$1)`);
  return `<text x="${x + panelWidth / 2}" y="35" text-anchor="middle" font-size="18" font-weight="600" fill="#212733">${label}</text>
<svg x="${x}" y="46" width="${panelWidth}" height="${(cropHeight * panelWidth) / cropWidth}" viewBox="${cropLeft} ${cropTop} ${cropWidth} ${cropHeight}" overflow="hidden">
${drawing}
</svg>`;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [plan, electrical, plumbing, output] = process.argv.slice(2);
  const [floor, power, water] = [plan, electrical, plumbing].map((file, i) =>
    composePanel(readFileSync(file, "utf8"), i),
  );
  writeFileSync(
    output,
    `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="1080" height="648" viewBox="0 0 1080 648" font-family="Helvetica, Arial, sans-serif">
<title>Furnished flat with electrical and plumbing sheets by archlang-mep</title>
<rect width="1080" height="648" fill="white"/>
<!-- ArchLang panel -->
${floor}
<!-- End ArchLang panel -->
${power}
${water}
<text x="540" y="606" text-anchor="middle" font-size="18" fill="#212733"><tspan>Electrical and plumbing sheets drawn by archlang-mep 0.2.0 (bytesCaleb, MIT), an independent community package.</tspan> <tspan x="540" dy="25">Not reviewed by ArchLang's maintainers. Not a compliance check. Preliminary, for discussion only.</tspan></text>
</svg>\n`,
  );
}
