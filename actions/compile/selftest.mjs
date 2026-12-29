// Run by action-compile-selftest.yml. Supply the CLI's describe --json shapes so
// the negative cases need neither a compiler process per input nor any SVG writes.
import assert from "node:assert/strict";
import MarkdownIt from "markdown-it";
import { inPlaceImageTarget } from "../../src/markdown.ts";
import { planOutputs, summaryImage } from "./paths.mjs";

const describe = (file) => (file === "floor.arch" ? { levels: [{ level: 1 }, { level: 2 }] } : {});
const options = { describe, workspace: process.cwd(), outDir: "drawings", version: "local" };
for (const [single, svg] of [
  ["floor.L1.arch", "drawings/floor.L1.svg"],
  ["FLOOR.l1.arch", "drawings/floor.L1.svg"],
  ["floor.L2.arch", "drawings/floor.L2.svg"],
]) {
  const result = planOutputs(["other.arch", single, "floor.arch"], options);
  assert.equal(result.jobs, undefined);
  assert.ok(result.error.includes("floor.arch") && result.error.includes(single));
  assert.ok(result.error.includes(svg));
}
assert.ok(planOutputs(["floor.arch", "./floor.L1.arch"], options).error);
assert.ok(planOutputs(["a.arch", "./a.arch"], options).error);
assert.deepEqual(planOutputs(["floor.arch", "floor.L3.arch", "sub/floor.L1.arch"], options).jobs, [
  { file: "floor.arch", out: "drawings/floor.svg" },
  { file: "floor.L3.arch", out: "drawings/floor.L3.svg" },
  { file: "sub/floor.L1.arch", out: "drawings/sub/floor.L1.svg" },
]);

const basement = {
  ...options,
  describe: (file) => (file === "wing{level}.arch" ? { levels: [{ level: -1 }] } : {}),
  outDir: "",
};
assert.ok(planOutputs(["wing{level}.arch", "wing-1.arch"], basement).error);
const oldPin = { ...basement, version: "1.52.0" };
assert.ok(planOutputs(["wing{level}.arch", "wing{level}.L-1.arch"], oldPin).error);

// Parse the pasted snippet as Markdown, then check the URL a browser would open.
const md = new MarkdownIt();
const playground = "https://playground.archlang.uk/#z=k7Q&edit";
const svg = "a b/图#(1)%20[west].svg";
const snippet = summaryImage(svg, playground);
const tokens = md.parseInline(snippet, {})[0].children;
assert.deepEqual(
  tokens.map((token) => token.type),
  ["link_open", "image", "link_close"],
);
assert.equal(tokens[0].attrGet("href"), playground);
assert.ok(snippet.includes("图#(1)%20\\[west\\]"));
const target = "a%20b/%E5%9B%BE%23%281%29%2520%5Bwest%5D.svg";
assert.ok(snippet.includes(target));
assert.equal(tokens[1].attrGet("src"), target);
assert.equal(decodeURIComponent(new URL(target, "https://example.org/").pathname), "/" + svg);
assert.equal(summaryImage("a b.svg", ""), "![a b](a%20b.svg)");
assert.equal(summaryImage("c#d.svg", ""), "![c#d](c%23d.svg)");
const base = "C# (10%)?&<x>";
assert.equal(summaryImage(base + "-1.svg", ""), "![C# (10%)?&<x>-1](" + inPlaceImageTarget(base, 1, "svg") + ")");
