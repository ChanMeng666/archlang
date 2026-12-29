import { count } from "./count.mjs";
// Read tracked source only. Count paths separately, then deduplicate by complete source.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, relative } from "node:path";
import {
  compile,
  describe,
  format,
  formatChecked,
  lint,
  makeVirtualWorld,
  planToJson,
  planJsonToArch,
} from "../dist/index.js";

let state = 0x3700abcd;
function pick(options) {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return options[Math.floor((state / 2 ** 32) * options.length)];
}

function generated(i) {
  const n = 3000 + pick([0, 100, 300, 1000, 250.5, 750.25]);
  const h = pick([2800, 3100, 3500, 4100]);
  const x = pick([0, 100, 500, 0.1, -300]);
  const grid = pick(["", "grid 100", "grid 10", ""]);
  const r = "room id=a at (" + x + ",0) size " + n + "x" + h;
  const w = "wall id=w exterior thickness 200 { (0,0) (" + n + ",0) }";
  const b = "room id=b right-of a align " + pick(["top", "bottom", "center"]) + " size 2000x2300";
  const f = "furniture id=f bed at (0,0) size 1300x2100";
  const d = "door id=d on w at " + pick(["center", "37%", "1200 from end", "(11000 % 3100)"]) + " width 800";
  const turn = pick(["", " rotate 90", " mirror x", " rotate 270 mirror y"]);
  const rows = [
    [r, b, "walls from rooms exterior 200 partition 100"],
    [w, d, "window id=v on w at 80% width 400"],
    [r, "furniture id=f bed in a centered size 1300x2100"],
    ["component U() { " + w + " " + d + " " + f + " }", "place U() as u at (4000,2000)" + turn],
    ["outdoor id=t lawn at (0,0) size 2000x2000", r],
    [r, "column id=c at (0,0) size 200x200", f],
    [r, "dim (0,0)->(" + n + ",0) offset 200"],
    [w, "furniture id=f bed against wall w side right size 1400x2000"],
  ][i % 8];
  const eol = pick(["\n", "\r\n", "\r", "mixed"]);
  const pad = pick(["", "\t", " ", "    "]);
  const input = [
    'plan "G' + i + '" {',
    ...[grid, "# first", rows[0] + " # one", "", ...rows.slice(1)]
      .filter((x, k) => k > 0 || x !== "")
      .map((x) => pad + x),
    "}",
  ];
  return input
    .map((line, k) => line + (k === input.length - 1 && i % 2 ? "" : eol === "mixed" ? (k % 2 ? "\n" : "\r\n") : eol))
    .join("");
}

const plain = JSON.stringify;
const withoutPositions = (obj) =>
  JSON.stringify(obj, (key, value) => (key === "span" || key.endsWith("Span") ? undefined : value));
const fmt = (s) => formatChecked(s, { preserveLineEndings: true });
const seen = new Set();
const verbose = process.argv.includes("--list");
function run(group, inputs) {
  const counts = {};
  for (const [name, s] of inputs) {
    const tags = [];
    function hit(tag) {
      counts[tag] = (counts[tag] ?? 0) + 1;
      tags.push(tag);
    }
    hit("read");
    if (seen.has(s)) continue;
    seen.add(s);
    hit("unique");
    // Only expose tracked .arch files from the source directory to the resolver.
    const opts = {};
    if (group === "tracked" && /^\s*import\s+"/m.test(s)) {
      const local = Object.fromEntries(
        inputs.map(([path, src]) => [relative(dirname(name), path), src]).filter(([path]) => !path.startsWith("..")),
      );
      opts.world = makeVirtualWorld(local);
      hit("withImports");
    }
    const a = compile(s, opts);
    if (a.errors.length) {
      hit("ineligible");
      if (verbose) console.log("ineligible", name, a.diagnostics.find((d) => d.severity === "error")?.code);
      continue;
    }
    hit("eligible");
    const f = fmt(s);
    let raw = false,
      issue = false;
    if (!f.parsed) hit("formatRefused");
    if (f.formatted !== fmt(f.formatted).formatted) {
      hit("unstable");
      issue = true;
    }
    const lf = format(s);
    if (lf !== format(lf)) {
      hit("libraryUnstable");
      issue = true;
    }
    const c = compile(f.formatted, opts);
    const comments = (plan) => plain((plan.ast?.comments ?? []).map((t) => t.text.trimEnd()).sort());
    if (comments(a) !== comments(c)) {
      hit("comments");
      issue = true;
    }
    if (a.pages?.length !== c.pages?.length || a.pages?.some((page, i) => page.svg !== c.pages[i].svg)) {
      hit("fmtPages");
      issue = true;
    }
    if (a.svg !== c.svg) {
      hit("fmtSvg");
      issue = true;
    }
    for (const fn of [describe, lint]) {
      const label = fn === describe ? "describe" : "lint";
      const left = fn(s, opts),
        right = fn(f.formatted, opts);
      if (plain(left) !== plain(right)) {
        hit(label);
        raw = true;
        if (withoutPositions(left) !== withoutPositions(right)) {
          hit(label + "Content");
          issue = true;
        }
      }
    }
    if (group === "generated") {
      const lines = f.formatted.split(/\r\n|\r|\n/);
      const pos = lines.findIndex((line) => line.includes("# first"));
      const tail = lines.findIndex((line) => line.endsWith("# one"));
      const owner = s.split("# first")[1].trim().split(/\s/)[0];
      if (pos < 0 || !lines[pos + 1]?.trimStart().startsWith(owner + " ") || tail <= pos || lines[tail + 1] !== "") {
        hit("markerOrGap");
        issue = true;
      }
    }
    const j = planToJson(s, opts);
    if (!j.json) {
      hit("noDocument");
      if (!j.diagnostics.length) {
        hit("silent");
        issue = true;
      }
    } else {
      const losses = (j.dropped ?? []).map((d) => d.clause);
      const declared = !!(losses.length || j.droppedKeeps);
      hit(declared ? "declared" : "roundTrips");
      let problem = "",
        pageCount = 0;
      for (const page of j.pages ?? [{ json: j.json }]) {
        pageCount++;
        const svg = j.pages ? a.pages?.find((p) => p.level === page.level)?.svg : a.svg;
        const out = planJsonToArch(JSON.parse(plain(page.json)));
        const back = out.source && compile(out.source);
        if (!back || back.errors.length) problem = "Error";
        else if (!problem && svg !== back.svg) problem = "Svg";
      }
      counts.pages = (counts.pages ?? 0) + pageCount;
      if (problem) {
        hit((declared ? "declared" : "json") + problem);
        if (!declared) issue = true;
        if (verbose && opts.world) console.log("imports", name, problem, losses.join(", "));
        if (
          verbose &&
          declared &&
          losses.every((c) => ["auto id", "snap warnings", "unknown materials", "component arguments"].includes(c))
        ) {
          console.log("review", name, problem, losses);
        }
      }
    }
    count(s, issue, raw);
    if (raw || issue) hit("anyByteOrOwnership");
    if (issue) hit("investigate");
    if (verbose && (issue || !f.parsed)) console.log(name, tags.join(" "));
  }
  console.log(group, plain(counts));
}

const files = execFileSync("git", ["ls-files", "-z", "*.arch"], { encoding: "utf8" }).split("\0").filter(Boolean);
if (!process.argv.includes("--generated"))
  run(
    "tracked",
    files.map((name) => [name, readFileSync(name, "utf8")]),
  );
run(
  "generated",
  Array.from({ length: 480 }, (_, i) => ["G" + i, generated(i)]),
);
