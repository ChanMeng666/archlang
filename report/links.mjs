// Build first with npm run docs:build:site. No external requests.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname, normalize } from "node:path";
import { parse } from "parse5";
import MarkdownIt from "markdown-it";
import { headingIds } from "../docs-site/link-rewrite.mjs";
const root = "docs-site/.vitepress/dist",
  origin = "https://archlang.uk";
const read = (file) => readFileSync(file, "utf8");
const md = new MarkdownIt({ html: true });
const pageNames = readdirSync(root, { recursive: true }).filter((p) => p.endsWith(".html"));
const ids = new Map(),
  urls = [],
  redirects = new Map();
for (const line of read(join(root, "_redirects")).split("\n")) {
  if (line.startsWith("/")) redirects.set(...line.split(/\s+/).slice(0, 2));
}
for (const page of pageNames) {
  const targets = new Set();
  ids.set(page, targets);
  function visit(node) {
    for (const { name, value } of node.attrs || []) {
      if (name === "id" || (name === "name" && node.tagName === "a")) targets.add(value);
      if (["href", "src", "poster"].includes(name)) urls.push([page, value]);
    }
    node.childNodes?.forEach(visit);
  }
  visit(parse(read(join(root, page))));
}
const problems = new Map(),
  counts = {},
  missingRaw = new Set();
function problem(scope, page, url, why) {
  const id = scope + " " + why + " " + url;
  if (!problems.has(id)) problems.set(id, new Set());
  problems.get(id).add(page);
}
function checkSite(scope, page, url) {
  const u = new URL(url, origin + "/" + page);
  if (u.origin !== origin) return;
  counts[scope]++;
  let path = decodeURIComponent(u.pathname);
  if (redirects.has(path)) {
    const redirected = new URL(redirects.get(path), origin);
    if (redirected.origin !== origin) return;
    path = redirected.pathname;
  }
  const rel = path.slice(1);
  const key = [rel, rel + ".html", join(rel, "index.html")].find((x) => ids.has(x));
  if (key) {
    if (u.hash && !ids.get(key).has(decodeURIComponent(u.hash.slice(1)))) problem(scope, page, url, "fragment");
  } else if (!existsSync(join(root, rel))) {
    if (scope === "raw") missingRaw.add(path);
    problem(scope, page, url, "path");
  }
}
counts.html = 0;
for (const [page, url] of urls) checkSite("html", page, url);
// Markdown links, including reference-style, linked images and GFM tables.
// A GitHub slug approximation is a candidate finder only. Verify hits manually.
const cache = new Map();
function markdown(file) {
  if (cache.has(file)) return cache.get(file);
  const tokens = md.parse(read(file), {}),
    links = [],
    anchors = new Set();
  const raw = (html) => {
    for (const m of html.matchAll(/\b(href|src|id|name)="([^"]+)"/g)) {
      if (m[1] === "href" || m[1] === "src") links.push(m[2]);
      else anchors.add(m[2]);
    }
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (t.type === "html_block") raw(t.content);
    if (t.type === "heading_open") {
      const title = tokens[i + 1].children
        .filter((c) => ["text", "code_inline"].includes(c.type))
        .map((c) => c.content)
        .join("");
      const base = title
        .toLowerCase()
        .replace(/[^\p{L}\p{N}\p{M}_ -]/gu, "")
        .replaceAll(" ", "-");
      let key = base,
        n = 0;
      while (anchors.has(key)) key = base + "-" + ++n;
      anchors.add(key);
    }
    for (const child of t.children || []) {
      if (child.type === "link_open") links.push(child.attrGet("href"));
      if (child.type === "image") links.push(child.attrGet("src"));
      if (child.type === "html_inline") raw(child.content);
    }
  }
  cache.set(file, { links, anchors });
  return { links, anchors };
}
counts.repo = 0;
for (const page of readdirSync("docs").filter((p) => p.endsWith(".md"))) {
  const file = join("docs", page);
  for (const url of markdown(file).links) {
    if (url.startsWith(origin + "/") || url.startsWith("/")) {
      checkSite("repo", page, url);
      continue;
    }
    if (/^(?:[a-z]+:|\/\/)/i.test(url)) continue;
    counts.repo++;
    const [path, frag] = decodeURIComponent(url).split("#");
    const target = path ? normalize(join(dirname(file), path.split("?")[0])) : file;
    if (!existsSync(target)) problem("repo", file, url, "path");
    else if (frag && target.endsWith(".md") && !markdown(target).anchors.has(frag))
      problem("repo", file, url, "fragment?");
  }
}
// Raw copies have their own base URLs. No browser fragment test for text/markdown.
counts.raw = 0;
for (const file of readdirSync(root).filter((p) => p.endsWith(".md"))) {
  for (const url of markdown(join(root, file)).links) checkSite("raw", file, url);
}
const groups = (scope) => Array.from(problems.keys()).filter((id) => id.startsWith(scope + " ")).length;
console.log({
  htmlFiles: pageNames.length,
  rawFiles: readdirSync(root).filter((p) => p.endsWith(".md")).length,
  internal: counts,
  htmlGroups: groups("html"),
  repoGroups: groups("repo"),
  rawGroups: groups("raw"),
  missingRawPaths: missingRaw.size,
});
for (const [id, pages] of problems) {
  if (
    id.startsWith("raw ") &&
    !process.argv.includes("--details") &&
    ![
      "raw path language-reference.md#room",
      "raw path ../docs-site/public/catalogue/wc.png",
      "raw path lessons/repair-a-room/step-1.arch",
    ].includes(id)
  )
    continue;
  const sites = Array.from(pages, (page) => {
    if (!process.argv.includes("--details") || id.startsWith("html ")) return page;
    const file = id.startsWith("raw ") ? join(root, page) : page;
    const url = id.split(" ").slice(2).join(" ");
    const lines = read(file)
      .split("\n")
      .flatMap((s, i) => (s.includes("(" + url + ")") || s.includes('="' + url + '"') ? [i + 1] : []));
    return lines.length ? page + ":" + lines.join("/") : page;
  });
  console.log(id, sites.join(","));
  if (id.startsWith("repo fragment? ")) {
    const [file, fragment] = id.slice("repo fragment? ".length).split("#");
    const target = join("docs", file);
    const candidate = fragment.replace(/-v1-(\d+)$/, "-v1$1");
    const slugs = headingIds(read(target));
    if (
      !slugs.some((h) => h.gh === fragment) &&
      slugs.some((h) => h.gh === candidate) &&
      markdown(target).anchors.has(candidate)
    ) {
      console.log("  Confirmed GitHub target", candidate);
    }
  }
}
