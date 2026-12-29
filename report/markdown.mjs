import assert from "node:assert/strict";
import MarkdownIt from "markdown-it";
import { JSDOM } from "jsdom";
import { compile, diagnosticToJson } from "../dist/index.js";
import { archMarkdownIt, remarkArch } from "../packages/markdown/dist/index.js";
import { cases, fence, log } from "./cases.mjs";

const { A, H, U, Q, C, L } = cases;
const md = new MarkdownIt().use(archMarkdownIt, { compile });
const a11y = (s) => compile(s, { accessible: true });
const doc = (html) => new JSDOM(html).window.document;
function remark(source, meta, options = {}) {
  const tree = { type: "root", children: [{ type: "code", lang: "arch", meta, value: source }] };
  remarkArch({ compile, ...options })(tree, { path: "local.md" });
  return tree.children[0];
}

const html = new MarkdownIt().use(archMarkdownIt, { compile: a11y }).render(fence(H) + fence(H));
const pair = doc(html);
const refs = Array.from(pair.querySelectorAll("svg"), (s) => {
  const ids = s.getAttribute("aria-labelledby").split(" ");
  ids.push(
    [...s.querySelectorAll("[fill]")]
      .find((el) => el.getAttribute("fill").startsWith("url("))
      .getAttribute("fill")
      .slice(5, -1),
  );
  for (const id of ids) assert.ok(s.contains(pair.getElementById(id)));
  return ids;
});
log("H x2", refs);
const labels = (svg) =>
  Array.from(doc(svg).querySelectorAll("text"), (el) => el.textContent).filter((text) => text.includes("url("));
log("U", { core: labels(compile(U).svg), md: labels(md.render(fence(U))), remark: labels(remark(U).value) });
log("Q", { core: doc(a11y(Q).svg).querySelector("title").textContent, alt: remark(Q, "", { as: "image" }).alt });
const diag = diagnosticToJson(
  C,
  compile(C).diagnostics.find((d) => d.severity === "error"),
);
log("C", { core: [diag.line, diag.col], remark: remark(C, "", { as: "image" }).value });
for (const meta of ["level=2", 'title="A static view" level=2', 'level="2 " level=1', "level=3"]) {
  const result = md.render(fence(L, meta));
  const node = remark(L, meta, { as: "image" });
  log("L " + meta, {
    md: result.includes("<svg") ? result.match(/Low|High/)?.[0] : doc(result).body.textContent.trim(),
    remark: node.alt ?? node.type,
  });
}
const hooked = new MarkdownIt().use(archMarkdownIt, {
  compile,
  render(_fence, context) {
    log("L hook", { level: context.level });
    return context.rendered();
  },
});
for (const info of ['level="2" level=1', 'level="2 " level=1']) hooked.render(fence(L, info));
try {
  new MarkdownIt().use(archMarkdownIt, { compile, onError: "throw" }).render(fence(L, "level=9"), { path: "local.md" });
} catch (error) {
  log("L strict", { name: error.name, message: error.message });
}
log("A", { inlineTitle: doc(md.render(fence(A))).querySelector("title")?.textContent ?? null });
