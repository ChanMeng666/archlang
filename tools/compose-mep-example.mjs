// Compose three existing SVG sheets. See docs-site/public/community/README.md for their provenance.
// Usage: node tools/compose-mep-example.mjs plan.svg electrical.svg plumbing.svg output.svg
import { readFileSync, writeFileSync } from "node:fs";

const [plan, electrical, plumbing, output] = process.argv.slice(2);
const panels = [
  { file: plan, label: "ArchLang floor plan", bottom: 12000 },
  { file: electrical, label: "Electrical", bottom: 12000 },
  { file: plumbing, label: "Plumbing", bottom: 14500 },
];

const panelWidth = 360;
const cropWidth = 10800;
const cropTop = -1350;
const drawings = panels.map(({ file, label, bottom }, i) => {
  const sheet = readFileSync(file, "utf8").trim();
  const x = i * panelWidth;
  const cropHeight = bottom - cropTop;
  // Keep the sheet's contents and font. Each clipped viewport uses the same model scale.
  // Scope IDs so each sheet still uses its own wall hatch in the combined document.
  const drawing = sheet
    .slice(sheet.indexOf(">") + 1, sheet.lastIndexOf("</svg>"))
    .replace(/\bid="([^"]+)"/g, `id="panel${i}-$1"`)
    .replace(/url\(#([^)]+)\)/g, `url(#panel${i}-$1)`);
  return `<text x="${x + panelWidth / 2}" y="35" text-anchor="middle" font-size="24" font-weight="600" fill="#212733">${label}</text>
<svg x="${x}" y="46" width="${panelWidth}" height="${(cropHeight * panelWidth) / cropWidth}" viewBox="-1100 ${cropTop} ${cropWidth} ${cropHeight}" overflow="hidden">${drawing}</svg>`;
});

writeFileSync(
  output,
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:inkscape="http://www.inkscape.org/namespaces/inkscape" width="1080" height="582" viewBox="0 0 1080 582" font-family="Helvetica, Arial, sans-serif">
<title>Furnished flat with electrical and plumbing sheets by archlang-mep</title>
<rect width="1080" height="582" fill="white"/>
${drawings.join("\n")}
</svg>\n`,
);
