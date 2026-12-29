import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { md, pages, read } from "./docs.mjs";
import { headingIds } from "../docs-site/link-rewrite.mjs";

const cache = new Map(),
  external = new Map();
function ids(file) {
  if (!cache.has(file)) {
    const s = read(file);
    const ids = new Set(headingIds(s).map((h) => h.gh));
    for (const t of md.parse(s, {}))
      for (const c of t.children ?? [t])
        if (c.type.startsWith("html"))
          for (const m of c.content.matchAll(/\b(?:id|name)=["']([^"']+)["']/gi)) ids.add(m[1]);
    cache.set(file, ids);
  }
  return cache.get(file);
}
let local = 0,
  anchors = 0,
  missing = 0;
function visit(file, line, url) {
  if (/^https?:/i.test(url)) {
    if (!external.has(url)) external.set(url, file + ":" + line);
    return;
  }
  if (!url || /^[a-z]+:/i.test(url)) return;
  const [p, hash] = url.split("#").map(decodeURIComponent);
  const path = p.split("?")[0];
  const dest = path ? (path.startsWith("/") ? join("docs-site/public", path) : join(dirname(file), path)) : file;
  local++;
  if (!existsSync(dest)) {
    missing++;
    console.log("file", file + ":" + line, url);
  } else if (hash && /\.md$/i.test(dest)) {
    anchors++;
    if (!ids(dest).has(hash)) {
      missing++;
      console.log("anchor", file + ":" + line, url);
    }
  }
}
for (const file of pages) {
  let line = 1;
  for (const t of md.parse(read(file), {})) {
    if (t.map) line = t.map[0] + 1;
    for (const c of t.children ?? [t]) {
      if (c.type === "link_open" || c.type === "image") visit(file, line, c.attrGet("href") ?? c.attrGet("src"));
      if (c.type.startsWith("html"))
        for (const m of c.content.matchAll(/\b(?:href|src)=["']([^"']+)["']/gi)) visit(file, line, m[1]);
    }
  }
}
console.log({ pages: pages.length, local, anchors, missing, external: external.size });
if (process.argv.includes("--list")) for (const [url, where] of external) console.log(where, url);

// Optional online pass. Only check public links from this exact audit snapshot.
const github = process.argv.includes("--github-lines");
const comments = process.argv.includes("--comments");
if (process.argv.includes("--online") || github || comments) {
  const { execFile, execFileSync } = await import("node:child_process");
  const { promisify } = await import("node:util");
  const { parse } = await import("parse5");
  execFileSync("git", ["diff", "--exit-code", "10a7d3bc9", "--", "docs", "README.md", "spec.llm.md"], {
    stdio: "ignore",
  });
  const targets = new Map();
  for (const [url, where] of external) {
    const [path, hash] = url.split("#");
    if (github && !(path.startsWith("https://github.com/") && /^L\d+(-L\d+)?$/.test(hash))) continue;
    if (comments && (!/\/issues\/(2062|1370)$/.test(path) || !hash?.startsWith("issuecomment-"))) continue;
    if (!targets.has(path)) targets.set(path, []);
    targets.get(path).push({ where, hash });
  }
  async function check([path, refs]) {
    if (!/^https:\/\/[a-z0-9.-]+(?:\/|$)/i.test(path)) return "skip " + path;
    try {
      const { stdout } = await promisify(execFile)(
        "curl",
        [
          "-q",
          "-sSL",
          "--proto",
          "=https",
          "--max-time",
          "18",
          "--max-redirs",
          "5",
          "--max-filesize",
          "6000000",
          "-w",
          "\n%{http_code}",
          path,
        ],
        { maxBuffer: 6300000 },
      );
      const status = stdout.slice(-3);
      if (status !== "200") return status + " " + path;
      if (!refs.some((r) => r.hash)) return status;
      const ids = new Set();
      let lines = 0;
      function inspect(value) {
        if (value && typeof value === "object") {
          if (Array.isArray(value.rawLines)) lines = Math.max(lines, value.rawLines.length);
          else for (const child of Object.values(value)) inspect(child);
        }
      }
      function walk(n) {
        if (
          github &&
          n.tagName === "script" &&
          n.attrs.some((a) => a.name === "type" && a.value === "application/json")
        ) {
          const txt = n.childNodes.map((v) => v.value).join("");
          if (txt.includes("rawLines")) inspect(JSON.parse(txt));
        }
        for (const a of n.attrs ?? []) if (["id", "name"].includes(a.name)) ids.add(a.value);
        n.childNodes?.forEach(walk);
      }
      walk(parse(stdout));
      if (comments) {
        const published = [...ids].filter((v) => /^issuecomment-\d+$/.test(v));
        console.log(path, published.length, "comment IDs");
        for (const { hash } of refs) console.log(hash, ids.has(hash) ? "present" : "not in HTML");
        if (path.endsWith("/2062"))
          console.log("issuecomment-8007601540", ids.has("issuecomment-8007601540") ? "present" : "not in HTML");
      }
      if (github) {
        const own = path.match(/^https:\/\/github\.com\/ChanMeng666\/archlang\/blob\/([a-f0-9]{8,40})\/(.+)$/);
        if (own && !lines) {
          const source = execFileSync("git", ["show", own[1] + ":" + own[2]], { encoding: "utf8" });
          lines = source.trimEnd().split("\n").length;
        }
        for (const { hash } of refs) {
          const [a, b = a] = hash.slice(1).split("-L").map(Number);
          if (a >= 1 && b >= a && b <= lines) ids.add(hash);
        }
        console.log("lines", refs[0].where, refs.map((r) => r.hash).join(","), lines);
      }
      const missing = refs.filter(
        (r) => r.hash && !ids.has(decodeURIComponent(r.hash)) && !ids.has("user-content-" + decodeURIComponent(r.hash)),
      );
      return missing.length ? "fragment-review " + path + " " + missing.map((r) => r.where).join(",") : status;
    } catch (e) {
      return "unverified-" + e.code + " " + path;
    }
  }
  const queue = Array.from(targets),
    results = [];
  let i = 0;
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (i < queue.length) {
        const j = i++;
        results[j] = await check(queue[j]);
        await new Promise((resolve) => setTimeout(resolve, 280));
      }
    }),
  );
  for (const r of results) if (r !== "200") console.log(r);
  console.log(
    "unique HTTP targets",
    results.length,
    "200 including any static anchors",
    results.filter((r) => r === "200").length,
  );
}
