// Re-rasterize the saved SVG in the pixel viewport used by the PNG export.
// Test the whole stream, including chrome, using the shipped resvg backend.
import { readFileSync, writeFileSync } from "node:fs";
import { renderPngFromSvg } from "../dist/index.js";
const read = (f) => readFileSync("report/out/" + f);
const keys = process.argv.length > 2 ? process.argv.slice(2) : JSON.parse(read("pages.json"));
const differences = [];
for (const key of keys) {
  const meta = JSON.parse(read(key + ".json"));
  const svg = read(key + ".svg").toString();
  const [, , w, h] = svg
    .match(/viewBox="([^"]+)"/)[1]
    .split(" ")
    .map(Number);
  const width = meta.width,
    height = Math.round(((width * h) / w) * 100) / 100;
  const sized = svg.replace(/^<svg [^>]+>/, (tag) =>
    tag
      .replace(/ (width|height)="[^"]*"/g, "")
      .replace(" viewBox=", ' width="' + width + '" height="' + height + '" viewBox='),
  );
  const buffer = await renderPngFromSvg(sized);
  if (!read(key + ".png").equals(buffer)) differences.push(key);
}
console.log(keys.length, "pages, normalized SVG to PNG byte differences", differences);
if (process.argv.length === 2) writeFileSync("report/out/pixels.json", JSON.stringify({ keys, differences }));
