import { expect, type Page } from "@playwright/test";
import { compile, describe, describeLevel } from "../../src/index.js";
import * as cuts from "../../src/text-cuts.js";
import { prerenderFacts } from "../scripts/facts-html.mjs";
import { escapeHtml } from "../src/escape.js";
import { parseViewBox } from "../src/stage-frame.js";
import { prerenderSvg } from "../src/prerender-svg.js";

// The shipping default need not have paper or storeys. Give the real boot code two different
// sheets with a common plan origin. A #z= link would bypass adoption and compile immediately.
const source = `plan "House" {
  units mm
  height 3000
  paper A3 landscape
  scale 1:100
  level 1 "Ground" {
    room id=hall at (0,0) size 6000x4000 label "Hall"
  }
  level 2 "Above" {
    room id=study at (0,0) size 8000x5000 label "Study"
  }
}`;

/** Substitute only the built-in drawing, facts and plan data before the page's module runs. */
export async function paperHouse(page: Page) {
  const result = compile(source, { annotate: true });
  const drawing = compile(source, { drawingOnly: true });
  expect(result.errors).toEqual([]);
  expect(drawing.errors).toEqual([]);
  const pages = result.pages!.map(({ level, name }) => ({ level, name }));
  expect(pages.map((p) => p.level)).toEqual([1, 2]);
  const whole = describe(source);
  const summary = describeLevel(whole, 1);
  const warnings = result.diagnostics.filter((d) => d.severity === "warning").length;
  const hasImports = !!result.ast?.imports.length;
  const data = JSON.stringify({ source, summary, warnings, pages, hasImports }).replaceAll("<", "\\u003c");
  const facts = prerenderFacts(source, summary, 1, escapeHtml, cuts);

  const first = result.pages![0]!.svg;
  const viewBox = (svg: string) => /^<svg[^>]* viewBox="([^"]+)"/.exec(svg)![1]!;
  const box = parseViewBox(viewBox(first))!;
  const frame = parseViewBox(viewBox(drawing.pages![0]!.svg))!;
  const svg = prerenderSvg(first, box, frame, whole.caption ?? "House", escapeHtml);

  await page.route("/", async (route) => {
    const response = await route.fetch();
    let html = await response.text();
    const fill = (marker: string, close: string, content: string) => {
      const start = html.indexOf(marker);
      const from = html.indexOf(">", start) + 1;
      const to = html.indexOf(close, from);
      if (start < 0 || from <= start || to < from) throw new Error(`Missing built-in slot ${marker}`);
      html = html.slice(0, from) + content + html.slice(to);
    };
    fill('<div class="pz-stage"', "</div>", svg);
    fill('<div id="facts"', "</div>", facts);
    fill('<script type="application/json" id="planData"', "</script>", data);
    await route.fulfill({ response, body: html });
  });
}
