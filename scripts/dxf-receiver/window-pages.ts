/**
 * Three crops of the RM9.372 drawings in a single offline HTML file. The host supplies the
 * drawing numbers, layout and cross-references. See WINDOW-PAGES.md for the handoff.
 */
import { readFileSync, statSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { isDirectRun } from "../direct-run.js";
import { buildFirst } from "./window-check.js";
import type { Views } from "./window-views.js";

// The host's three hand-placed frames, in each original SVG's coordinates. They must survive
// measurement against the visible lines and text in the final file before it can be issued.
const sheets = {
  A101: {
    name: "Ground plan",
    scale: "1:100",
    crop: "-9000 -4500 27000 15500",
    height: 155,
    frame: [1200, -100, 1600, 200],
    see: ["A201", "A601"],
  },
  A201: {
    name: "North elevation",
    scale: "1:50",
    crop: "13.5 28 270 155",
    height: 155,
    frame: [171.663, 102.375, 32, 23.4],
    see: ["A101"],
  },
  A601: {
    name: "Ground opening schedule",
    scale: "NTS",
    crop: "-15962.5 14000 6750 3600",
    height: 144,
    frame: [-15412.5, 16500, 5650, 340],
    see: ["A101"],
  },
} as const;
type Sheet = keyof typeof sheets;

const css = `
@page { size: A4 landscape; margin: 10mm }
body { margin: 0; background: #eef1f3; color: #172f3a; font: 10pt/1.3 Arial, sans-serif }
header, article { width: 270mm; margin: 6mm auto; padding: 6mm; background: white }
h1, h2 { margin: 0; font-size: 15pt }
nav, footer, header { display: flex; align-items: center; gap: 5mm }
nav, footer { height: 10mm }
a { color: #075880; text-underline-offset: .7mm }
nav > * { padding: 1mm 3mm; border-bottom: .6mm solid #bfcad2 }
nav [aria-current] { border-color: #075880; font-weight: bold }
h2 { line-height: 11mm }
svg { display: block; margin: auto }
rect { fill: #ef9e15; fill-opacity: .13; stroke: #a74b0a; stroke-width: 1.5; vector-effect: non-scaling-stroke; scroll-margin: 30vh }
rect:target { fill-opacity: .35; stroke: #bc2816; stroke-width: 3 }
@media print {
  body { background: white }
  header { display: none }
  article { margin: auto; padding: 0; break-inside: avoid }
  article + article { break-before: page }
  a { color: inherit; text-decoration: none }
}`;

/** The image keeps its own ids, styles and original viewBox, even where the plan is used twice. */
function drawing(svg: string, number: Sheet) {
  const view = /viewBox="([^"]+)"/.exec(svg)?.[1]?.split(" ");
  if (view?.length !== 4) throw new Error("Missing drawing viewport");
  const [left, top, w, h] = view;
  const {
    name,
    crop,
    height,
    frame: [x, y, width, depth],
  } = sheets[number];
  return `<svg width="270mm" height="${height}mm" viewBox="${crop}" overflow="hidden" role="img" aria-label="${name}">
<image x="${left}" y="${top}" width="${w}" height="${h}" href="data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}"/>
<rect id="W01-${number}" x="${x}" y="${y}" width="${width}" height="${depth}"/>
</svg>`;
}

export async function windowPages(v: Views, reverse = false, paper = false) {
  const ground = v.plans.find((p) => p.level === 1)!;
  const north = v.elevations.find((e) => e.side === "north")!;
  const order: Sheet[] = ["A101", "A201", "A601"];
  if (reverse) order.reverse();
  const link = (id: string, text: string, current = false) => {
    const tag = paper ? "span" : "a";
    return `<${tag}${paper ? "" : ` href="#${id}"`}${current ? ' aria-current="page"' : ""}>${text}</${tag}>`;
  };
  const index = (current?: Sheet) =>
    order.map((n, i) => link(n, `${i + 1}. ${n} ${sheets[n].name}`, n === current)).join("\n");
  const pages = order.map((n) => {
    const { name, scale, see } = sheets[n];
    const cross = see.map((to) => link(`W01-${to}`, `${to} ${sheets[to].name}`)).join("\n");
    return `<article id="${n}">
<nav aria-label="Sheets">${index(n)}</nav>
<h2><b>${n}</b> ${name} · ${scale} · mm</h2>
${drawing(n === "A201" ? north.svg : ground.svg, n)}
<footer><strong>Ground · W01 · Café · 1600 mm</strong> See ${cross}</footer>
</article>`;
  });
  const html = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Pair / Ground window W01</title>
<style>${css}</style></head><body>
<header><h1>Drawing index</h1>${index()}</header>
${pages.join("\n")}
</body></html>\n`;
  const { inspectPages } = await import("./window-page-readback.js");
  await inspectPages(html, v, paper);
  return html;
}

async function main(args: string[], checkBuild: typeof buildFirst) {
  const { values } = parseArgs({
    args,
    options: {
      write: { type: "string" },
      check: { type: "string" },
      reverse: { type: "boolean" },
      paper: { type: "boolean" },
    },
  });
  if (
    (!values.write && !values.check) ||
    (values.check !== undefined && (values.write !== undefined || values.reverse))
  ) {
    throw new Error("Use --write FILE [--reverse] or --check FILE, with --paper for a link-free copy.");
  }
  const stop = checkBuild(fileURLToPath(new URL("../..", import.meta.url)));
  if (stop) throw new Error(stop);
  const { revise } = await import("./door-change.js");
  const { source, views, CHANGE } = await import("./window-views.js");
  const { inspectPages, MAX_BYTES } = await import("./window-page-readback.js");
  const v = views(revise(source, CHANGE));
  const path = values.write ?? values.check!;
  if (values.write) {
    const html = await windowPages(v, values.reverse, values.paper);
    writeFileSync(path, html, { flag: "wx" });
  }
  const file = statSync(path);
  if (!file.isFile() || file.size > MAX_BYTES) throw new Error("Expected a small local HTML file");
  const report = await inspectPages(readFileSync(path, "utf8"), v, values.paper);
  return JSON.stringify(report, null, 2);
}

/** Run the same argument parsing, filesystem handoff and exit path in the checkout and in tests. */
export async function runWindowPages(
  args: string[],
  output: Pick<Console, "log" | "error"> = console,
  checkBuild: typeof buildFirst = buildFirst,
) {
  try {
    output.log(await main(args, checkBuild));
    return 0;
  } catch (error) {
    output.error(`window-pages: ${(error as Error).message.slice(0, 240)}`);
    return 1;
  }
}

if (isDirectRun(import.meta.url)) {
  process.exitCode = await runWindowPages(process.argv.slice(2));
}
