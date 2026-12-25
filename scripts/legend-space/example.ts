/** Run from the checkout with tsx: where could a 60 x 40 mm legend go on two example sheets? */
import { readFileSync } from "node:fs";
import { compile } from "../../src/index.js";
import { isDirectRun } from "../direct-run.js";
import { face } from "../paper-text/ink.mjs";
import { type Ask, place } from "./place.js";

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replaceAll("\r\n", "\n");
export function sheet(source: string) {
  const { svg, diagnostics } = compile(source);
  if (!svg) throw new Error(JSON.stringify(diagnostics));
  return svg;
}
/** A sparse sheet and a dense one, both A3 at 1:50 in the examples. */
export const sparse = example("turning-stair");
export const dense = example("sheet-notes");
export const asks: Ask["legend"][] = [
  { width: 60, height: 40 },
  { width: 40, height: 60 },
  { width: 120, height: 20 },
];

if (isDirectRun(import.meta.url)) {
  const fonts = await face();
  const [, , file] = process.argv;
  const pages = file ? { [file]: readFileSync(file, "utf8") } : { sparse: sheet(sparse), dense: sheet(dense) };
  for (const [name, svg] of Object.entries(pages)) {
    for (const cellsPerMm of [1, 2] as const) {
      for (const legend of asks) {
        const answer = place(svg, { legend, cellsPerMm, trimMm: 5, clearMm: 2 }, fonts);
        console.log(JSON.stringify({ page: name, cellsPerMm, legend, ...answer }));
      }
    }
  }
}
