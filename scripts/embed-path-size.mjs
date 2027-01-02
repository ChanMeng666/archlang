#!/usr/bin/env node
// `npm run size:embed`: the playground's embed path in gzip bytes against `embedPathBudget`
// (card EB.1). It builds as CI's `e2e-playground-chromium` job does (`npm run build`, then
// `npm run playground:build:only`), walks the build from `embed.html` and prints each chunk's gzip
// size, the total, the budget and the headroom; then the same for index.html's compiler path
// (`compilerPathBudget`) and the first use's path (`firstUsePathBudget`), which share the compiler
// chunk (card EB.2). The walk and the sizes are `playground/scripts/chunk-walk.mjs`, the very
// functions the startup-chunks gate in `playground/e2e/preview3d.spec.ts` calls, so each total here
// is the gate's total on the same build.
// A compiler-path PR states the embed path's before and after bytes (RM-D57,
// `docs/agents/iron-laws.md`): run this on `main` and on the branch.
//
//   node scripts/embed-path-size.mjs [--no-build | --reuse-dist] [--json | --brief]
//     --no-build  measure the existing playground/dist (built from the current dist/) as it is
//     --reuse-dist  skip `npm run build` when its record says dist/ was built from this source
//                 (`scripts/dist-fresh.mjs`); the playground is always built again
//     --brief     one line per path, a warning under NEAR_BYTES of headroom, and the build's output only
//                 when it fails: how `check:quick` runs it (card RM9.602)
//     --json      print one JSON object on stdout: the embed path's { files, total, budget,
//                 headroom, within }, and `compilerPath` and `firstUsePath` objects of that shape
// Build output goes to stderr, so stdout holds only the report. Exit 0 within all three budgets and free
// of forbidden markers, 1 over any budget or on a marker leak, 2 when the build fails or there is no build to measure.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { builtFromThis } from "./dist-fresh.mjs";
import { chunkWalkOf } from "../playground/scripts/chunk-walk.mjs";
import { startupViolation } from "../playground/scripts/startup-contents.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "playground", "dist");
const BASELINE = join(ROOT, "playground", "e2e", "startup-chunks.baseline.json");

/** Headroom under this many gzip bytes is worth a word: the next ordinary change can spend it. */
const NEAR_BYTES = 500;

const args = process.argv.slice(2);
if (args.includes("--help") || args.includes("-h")) {
  console.log(`Usage: npm run size:embed -- [flags]

Builds the playground and measures its three startup paths against their budgets (minutes, not seconds).

  --no-build     measure the playground/dist there is, build nothing
  --reuse-dist   keep a dist/ recorded as built from this source, build the playground alone
  --brief        one line a path
  --json         one JSON object on stdout
  --help, -h     print this and run nothing

Exit: 0 within every budget, 1 over one or a forbidden marker, 2 nothing to measure.`);
  process.exit(0);
}
const FLAGS = ["--no-build", "--reuse-dist", "--json", "--brief"];
const unknown = args.filter((a) => !FLAGS.includes(a));
if (unknown.length) {
  console.error(`embed-path-size: unknown argument ${unknown.join(" ")} (use ${FLAGS.join(", ")})`);
  process.exit(2);
}
const JSON_OUT = args.includes("--json");
const BRIEF = args.includes("--brief");
if ((JSON_OUT && BRIEF) || (args.includes("--no-build") && args.includes("--reuse-dist"))) {
  console.error("embed-path-size: --json or --brief, and --no-build or --reuse-dist, not both");
  process.exit(2);
}

if (!args.includes("--no-build")) {
  const reuse = args.includes("--reuse-dist") && builtFromThis(ROOT);
  if (reuse) console.error("embed-path-size: dist/ was built from this source, reused");
  for (const script of reuse ? ["playground:build:only"] : ["build", "playground:build:only"]) {
    console.error(
      `embed-path-size: npm run ${script}` +
        `${script === "build" ? " (stopped before it ends, it leaves no dist/: run `npm run build` then)" : ""}`,
    );
    const r = spawnSync("npm", ["run", script], {
      cwd: ROOT,
      stdio: BRIEF ? ["ignore", "pipe", "pipe"] : ["ignore", 2, 2],
      maxBuffer: 1 << 28,
      shell: process.platform === "win32",
    });
    if (r.status !== 0) {
      if (BRIEF) process.stderr.write(`${r.stdout ?? ""}${r.stderr ?? ""}`);
      console.error(`embed-path-size: npm run ${script} failed (exit ${r.status ?? r.signal})`);
      process.exit(2);
    }
  }
}
if (!existsSync(join(DIST, "embed.html"))) {
  console.error("embed-path-size: no playground/dist/embed.html; build first (drop --no-build)");
  process.exit(2);
}

const baseline = JSON.parse(readFileSync(BASELINE, "utf8"));
const walk = chunkWalkOf(DIST);
const paths = walk.indexPaths();
const { compilerPath, firstUsePath } = paths;
/** One measured path against its budget. */
const measure = (path, key, what) => {
  const budget = baseline[key];
  const total = walk.size(path);
  const files = path.map((file) => ({ file, gzip: walk.gz(file) }));
  return { what, key, files, total, budget, headroom: budget - total, within: total <= budget };
};
const embed = measure(
  walk.embedPath(),
  "embedPathBudget",
  "embed path (embed.html's module script and preloads, walked statically)",
);
const others = [
  measure(
    compilerPath,
    "compilerPathBudget",
    "compiler path (index.html's startup set and the compiler chunk, walked statically)",
  ),
  measure(
    firstUsePath,
    "firstUsePathBudget",
    "first use's path (the compiler path and the header actions, walked statically)",
  ),
];
const within = [embed, ...others].every((m) => m.within);

if (JSON_OUT) {
  // The embed path's fields at the top level, as before card EB.2; the index.html paths beside them.
  const { files, total, budget, headroom } = embed;
  const brief = ({ files, total, budget, headroom, within }) => ({ files, total, budget, headroom, within });
  console.log(
    JSON.stringify(
      {
        files,
        total,
        budget,
        headroom,
        within: embed.within,
        compilerPath: brief(others[0]),
        firstUsePath: brief(others[1]),
      },
      null,
      2,
    ),
  );
} else if (BRIEF) {
  const n = (v) => v.toLocaleString("en-US");
  for (const m of [embed, ...others]) {
    const left = m.within ? `${n(m.headroom)} B left` : `OVER by ${n(-m.headroom)} B`;
    const near = m.within && m.headroom < NEAR_BYTES ? `  ! under ${NEAR_BYTES} B left` : "";
    console.log(`  ${m.key.padEnd(18)}  ${n(m.total)} B gzip of ${n(m.budget)} B, ${left}${near}`);
  }
} else {
  for (const m of [embed, ...others]) {
    const width = String(Math.max(m.total, m.budget)).length;
    const row = (n, label) => `  ${String(n).padStart(width)}  ${label}`;
    console.log(`${m.what}, gzip bytes:`);
    for (const { file, gzip } of m.files) console.log(row(gzip, file));
    console.log(row(m.total, "total"));
    console.log(row(m.budget, `${m.key} (playground/e2e/startup-chunks.baseline.json)`));
    console.log(row(m.headroom, m.within ? "headroom" : "OVER the budget"));
  }
}
const violation = startupViolation(DIST, walk, paths);
if (violation) console.error(`embed-path-size: ${violation}`);
process.exit(within && !violation ? 0 : 1);
