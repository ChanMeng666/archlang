// Run via report/run.sh. One public surface per process.
import { readFileSync } from "node:fs";
import { compile, describe, lintWithCoverage } from "../dist/index.js";
import { budgets, examples, randomCases } from "./cases.mjs";

const [api, group] = process.argv.slice(2);
const call = { compile: (s) => compile(s, { noCache: true }), describe, lint: lintWithCoverage }[api];
if (!call) throw Error("Expected compile, describe or lint");
const shipped = [
  "hillside-villa",
  "garden-house",
  "courtyard-house",
  "library",
  "townhouse",
  "transit-hall",
  "aquarium",
  "hexagon-pavilion",
  "clinic",
  "bungalow",
];
const cases =
  group === "shipped"
    ? shipped.map((id) => ({ id, source: readFileSync(`examples/${id}.arch`, "utf8"), error: null }))
    : group === "random"
      ? [...randomCases()]
      : group === "examples"
        ? [...examples()]
        : [...examples(), ...budgets(), ...randomCases()].filter((c) => c.id === group);
if (!cases.length || new Set(cases.map((c) => c.source)).size !== cases.length)
  throw Error("Empty or duplicate input set");

function extent(points) {
  const x = points.map((p) => p.x),
    y = points.map((p) => p.y);
  return [Math.min(...x), Math.min(...y), Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)];
}

function examine(c, r, errors, annotation) {
  const blocked = Boolean(c.error && !c.physical && c.error !== "E_DRAWING_LIMIT");
  if (api === "lint") {
    if (errors.length) return "lint error";
    if (blocked !== (r.coverage === null)) return "resolution vs coverage";
    if (c.lines || c.target) {
      const skip = annotation?.skipped?.some((s) => s.reason === "annotation-budget") ?? false;
      if (!annotation || skip !== Boolean(c.error)) return "annotation budget";
    }
    return;
  }
  const expected = api === "compile" || blocked ? c.error : null;
  if (c.physical && api === "compile" && r.svg.includes("Infinitymm")) return "non-finite physical size";
  if (errors.length !== Number(Boolean(expected)) || (expected && errors[0]?.code !== expected)) return "diagnostics";
  if (api === "describe" && r.ok !== !blocked) return "describe.ok";
  if (api === "compile") {
    if (expected && (r.svg || r.scene || r.pages?.length)) return "error drew a page";
    if (!expected && !r.svg) return "no SVG";
    if ((r.pages ?? [r]).some((p) => /NaN|Infinity/.test(p.svg))) return "non-finite SVG";
  }
  if (
    c.patterns !== undefined &&
    api === "compile" &&
    !expected &&
    (r.svg.match(/<pattern /g) ?? []).length !== c.patterns
  )
    return "hatch count";
  if (
    c.denom &&
    (api === "compile"
      ? !r.svg.includes(`>1:${c.denom}</text>`)
      : r.scale !== `1:${c.denom}` || r.sheet.scale_denominator !== c.denom)
  )
    return "printed ratio";
  if (c.quote && !errors[0].message.includes(c.quote)) return "missing number";
  if (c.rejectText && errors[0].message.includes(c.rejectText)) return "incorrect number";
  if (expected && c.boxes && (errors[0].level !== (c.multi ? 1 : undefined) || !errors[0].message.includes("far.r")))
    return "instance or level";
  if (!expected && c.boxes) {
    const actual =
      api === "compile"
        ? (r.pages ?? [r]).flatMap((p) =>
            p.scene.nodes.filter((n) => n.layer === "floor").map((n) => extent(n.prim.pts)),
          )
        : (r.levels ?? [r]).flatMap((l) => l.rooms.map(({ bbox: b }) => [b.x, b.y, b.w, b.h]));
    if (JSON.stringify(c.boxes) !== JSON.stringify(actual)) return "room corners";
  }
  if (c.target && expected && (!errors[0].message.includes(String(c.target)) || errors[0].level !== c.level))
    return "estimate or level";
}

const counts = {},
  differences = {},
  sample = {};
let peakMs = 0,
  slowest,
  maxBytes = 0,
  timeLimit = 0,
  longest = 0;
const start = performance.now();
for (const c of cases) {
  const bytes = Buffer.byteLength(c.source);
  maxBytes = Math.max(maxBytes, bytes);
  if (bytes > 60000) throw Error(c.id + " exceeds source limit");
  const t = performance.now();
  const r = (() => {
    try {
      return call(c.source);
    } catch (cause) {
      throw new Error(api + " threw on " + c.id, { cause });
    }
  })();
  const elapsed = performance.now() - t;
  if (elapsed > peakMs) {
    peakMs = elapsed;
    slowest = c.id;
  }
  if (elapsed > 10000) timeLimit++;
  const errors = r.diagnostics.filter((d) => d.severity === "error");
  const annotation = r.coverage?.families.find((f) => f.family === "annotation");
  const problem = examine(c, r, errors, annotation);
  const key = errors.map((e) => e.code).join(",") || "no errors";
  counts[key] = (counts[key] ?? 0) + 1;
  if (problem) {
    const family = c.id.split("-")[0] + " / " + problem;
    differences[family] = (differences[family] ?? 0) + 1;
    sample[family] ??= c.id;
  }
  if (group !== "random" && group !== "shipped") {
    const detail = {
      id: c.id,
      source: cases.length === 1 ? c.source : undefined,
      bytes,
      expectedCompileError: c.error,
      problem,
      diagnostics: r.diagnostics.map(({ code, level, message, span }) => ({ code, level, message, span })),
      ok: r.ok,
      svgBytes:
        api === "compile" ? (r.pages ?? [r]).reduce((total, p) => total + Buffer.byteLength(p.svg), 0) : undefined,
      pages: r.pages?.length,
      coverage: annotation ?? (api === "lint" ? (r.coverage === null ? null : "ran") : undefined),
    };
    if (c.physical || c.denom) {
      detail.size = r.svg?.match(/width="[^"]*mm" height="[^"]*mm"/)?.[0];
      detail.titleScale = r.svg?.match(/>(1:[^<]+)<\/text>/)?.[1];
      detail.scale = r.scale;
      detail.denominator = r.sheet?.scale_denominator;
    }
    if (c.patterns !== undefined && r.svg) detail.patterns = (r.svg.match(/<pattern /g) ?? []).length;
    if (c.id === "window-origin" && r.scene)
      detail.window = extent(
        r.scene.nodes.filter((n) => n.layer === "windows").flatMap(({ prim: p }) => p.pts ?? [p.a, p.b]),
      );
    if (c.id === "length" && r.rooms) detail.bbox = r.rooms[0]?.bbox;
    console.log(JSON.stringify(detail));
  }
  longest = Math.max(longest, performance.now() - t);
}
console.log(
  JSON.stringify({
    api,
    group,
    n: cases.length,
    maxBytes,
    counts,
    differences,
    sample,
    slowest,
    peakMs: +peakMs.toFixed(2),
    peakWithAssertionsMs: +longest.toFixed(2),
    over10s: timeLimit,
    totalMs: Math.round(performance.now() - start),
    rssKiB: process.resourceUsage().maxRSS,
    overGB: process.resourceUsage().maxRSS * 1024 > 1_000_000_000,
  }),
);
