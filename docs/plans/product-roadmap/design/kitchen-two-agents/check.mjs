// Checks a delivery of round-1.md or round-2.md from outside. The expected numbers are worked out by hand
// from the drawing: the sink spans 1500 to 2300, the dishwasher is 600 wide, so it stops short at 900 or
// starts at 2300. Nothing here imports ArchLang or the delivered code. For Linux and macOS: npm is started
// without a shell, which Windows does not allow.
//   node check.mjs plan <galley.arch>                                 prints the plan.arch of round 2
//   node check.mjs 1 <kitchen-target.tgz> <example checkout> [target-3200.arch]
//   node check.mjs 2 <kitchen-target-2.tgz> <example checkout> [out directory]
import { spawn } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const swap = (text, from, to) => {
  if (text.split(from).length !== 2) throw new Error(`Expected "${from}" exactly once.`);
  return text.replace(from, to);
};
const placed = (text, x) => swap(text, "dishwasher at (1500,", `dishwasher at (${x},`);
// Round 2 gets a plan that differs from the example's, so its original is not a repaired copy of it.
const fixedOf = (galley) => swap(galley, "at 2950 from", "at 2900 from");
const brokenOf = (galley) => swap(fixedOf(galley), "clear front", "clear frnt");

const [, , mode, file, example, saved] = process.argv;
if (mode === "plan") {
  process.stdout.write(brokenOf(readFileSync(file, "utf8")));
  process.exit(0);
}
if (!["1", "2"].includes(mode) || !file || !example) throw new Error("See the usage at the top of this file.");

let failed = 0;
const report = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`${ok ? "ok  " : "FAIL"} ${name}${ok ? "" : ` ${detail}`}`);
};
const run = (cmd, args, cwd) =>
  new Promise((done) => {
    const child = spawn(cmd, args, { cwd, timeout: 60_000 });
    const r = { status: null, stdout: "", stderr: "" };
    child.stdout.on("data", (d) => (r.stdout += d));
    child.stderr.on("data", (d) => (r.stderr += d));
    child.on("error", (e) => done({ ...r, stderr: String(e) }));
    child.on("close", (status) => done({ ...r, status }));
  });
// Runs the jobs four at a time and returns their results in order.
async function pool(jobs) {
  const results = [];
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      results[i] = await jobs[i]();
    }
  };
  await Promise.all([1, 2, 3, 4].map(worker));
  return results;
}

const galley = readFileSync(join(example, "galley.arch"), "utf8");
const work = mkdtempSync(join(tmpdir(), "kitchen-check-"));
process.on("exit", () => rmSync(work, { recursive: true, force: true }));
const unpacked = join(work, "unpacked");
const plans = join(work, "plans");
mkdirSync(unpacked);
mkdirSync(plans);
const tar = await run("tar", ["-xzf", resolve(file), "-C", unpacked], work);
const roots = tar.status === 0 ? readdirSync(unpacked) : [];
report("unpacks into one folder", roots.length === 1, `${tar.stderr} ${roots}`);
const tool = join(unpacked, roots[0] ?? "");
const install = await run("npm", ["ci", "--ignore-scripts"], tool);
report("npm ci --ignore-scripts", install.status === 0, install.stderr);
report("HANDOFF.md is in the package", existsSync(join(tool, "HANDOFF.md")));

const limit = mode === "1" ? 600 : 700;
const at1550 = placed(galley, 1550);
const plan = {
  galley,
  front750: swap(galley, "clear front 1000", "clear front 750"),
  front2000: swap(galley, "clear front 1000", "clear front 2000"),
  noFront: swap(galley, " clear front 1000", ""),
  turned: swap(galley, "size 600x600 rotate 180", "size 600x600 rotate 90"),
  broken: brokenOf(galley),
  // The sink ends at 2400, so the dishwasher stops short at 900 or starts at 2400.
  wideSink: swap(
    swap(galley, "sink at (1500,100) size 800x600", "sink at (1500,100) size 900x600"),
    "counter at (2300,100) size 1200x600",
    "counter at (2400,100) size 1100x600",
  ),
  // The sink ends at 2100: from 1500, 900 and 2100 tie on distance and on movement.
  narrowSink: swap(
    swap(galley, "sink at (1500,100) size 800x600", "sink at (1500,100) size 600x600"),
    "counter at (2300,100) size 1200x600",
    "counter at (2100,100) size 1400x600",
  ),
  crlf: galley.replaceAll("\n", "\r\n"),
  at1550,
  at1550front750: swap(at1550, "clear front 1000", "clear front 750"),
};
// [plan, target, expected left edge, or null for a refusal]
const cases = [
  ["galley", "3200", 3200],
  ["galley", "1500", 900], // 600 away, the other side is 800 away
  ["galley", "1501", limit === 600 ? null : 900], // 601
  ["galley", "1600", limit === 600 ? null : 900], // 700 both ways, 900 is the smaller move
  ["galley", "1601", limit === 600 ? null : 2300], // 699 against 701
  ["galley", "1700", 2300], // 600
  ["galley", "1699", limit === 600 ? null : 2300], // 601
  ["galley", "850", 900], // 50 both ways, 900 is the smaller move
  ["galley", "3250", 3200], // 50 both ways, 3200 is the smaller move
  ["galley", "100", 100],
  ["galley", "4100", 4100],
  ["galley", "99", null],
  ["galley", "4101", null],
  ["galley", "3200.5", null],
  ["galley", "abc", null],
  ["galley", "", null],
  ["wideSink", "1600", limit === 600 ? null : 900], // 700
  ["wideSink", "1601", null], // 701, over either limit
  ["narrowSink", "1500", 900], // 600 both ways, the same move, so the smaller coordinate
  ["crlf", "3200", 3200],
  ["front750", "1500", 1500], // the strip is 750 deep and 750 is asked for, so every position passes
  ["front2000", "3200", null],
  ["noFront", "3200", null],
  ["turned", "3200", null],
  ["broken", "3200", null],
  ["at1550", "2250", 2300], // the start is off the 100 mm grid
  ["at1550front750", "1550", 1550], // and is itself a candidate
];
// A refusal is an exit code of its own and a reason. A null status is a timeout or a signal, and a stack
// trace is an uncaught error.
const refused = (r) => r.status > 0 && r.stderr.trim() !== "" && !/^\s+at .+:\d+:\d+\)?$/m.test(r.stderr);
const written = [];
const paths = cases.map(([name], i) => {
  const input = join(plans, `${i}-in.arch`);
  const output = join(plans, `${i}-out.arch`);
  writeFileSync(input, plan[name]);
  return { input, output };
});
const results = await pool(
  cases.map(
    ([, target], i) =>
      () =>
        run("node", ["target.mjs", paths[i].input, target, paths[i].output], tool),
  ),
);
cases.forEach(([name, target, x], i) => {
  const { input, output } = paths[i];
  const r = results[i];
  const label = `${name} ${target || "(empty)"} -> ${x ?? "refused"}`;
  if (x === null) {
    report(label, refused(r) && !existsSync(output), `exit ${r.status} ${r.stdout}`);
  } else {
    const want = plan[name].replace(/dishwasher at \(\d+,/, `dishwasher at (${x},`);
    let printed;
    try {
      printed = JSON.parse(r.stdout).x;
    } catch {}
    const bytes = existsSync(output) && readFileSync(output, "utf8") === want;
    report(label, r.status === 0 && printed === x && bytes, `exit ${r.status} x ${printed} bytes ${bytes} ${r.stderr}`);
    if (bytes) written.push([output, x]);
  }
  if (readFileSync(input, "utf8") !== plan[name]) report(`${label}: input unchanged`, false);
});
const taken = join(plans, "taken.arch");
writeFileSync(taken, "keep");
const again = await run("node", ["target.mjs", join(plans, "0-in.arch"), "3200", taken], tool);
report("does not overwrite", refused(again) && readFileSync(taken, "utf8") === "keep");

// With the delivered tool moved away, the example's separate connection reader opens the saved plans.
renameSync(unpacked, join(work, "removed"));
const readBack = async ([path, x]) => {
  const r = await run("node", ["service.mjs", path, "3100"], resolve(example));
  const want = `{"center":${x + 300},"pointX":3100,"offset":${Math.abs(x + 300 - 3100)}}`;
  report(`service.mjs reads x ${x} in ${path.split(/[\\/]/).pop()}`, r.stdout.trim() === want, r.stdout + r.stderr);
};

if (saved) {
  const files =
    mode === "1"
      ? [[resolve(saved), placed(galley, 3200), 3200]]
      : [
          [resolve(saved, "fixed.arch"), fixedOf(galley), 1500],
          [resolve(saved, "target-1500.arch"), placed(fixedOf(galley), 900), 900],
          [resolve(saved, "target-1600.arch"), placed(fixedOf(galley), 900), 900],
        ];
  for (const [path, want, x] of files) {
    report(
      `${path.split(/[\\/]/).pop()} has exactly the expected bytes`,
      existsSync(path) && readFileSync(path, "utf8") === want,
    );
    written.push([path, x]);
  }
}
await pool(written.map((plan) => () => readBack(plan)));
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
