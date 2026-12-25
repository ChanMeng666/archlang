// Replay every input in cases.json and task.json with the archlang command line: node replay.mjs
// Each input is written to a new folder outside this one, as another project would hold it.
//   node replay.mjs --save <new folder>       also keep every input there, to open or to run by hand
//   node replay.mjs --record                  write results.txt again after a change you have read
//   node replay.mjs --candidate <folder>      judge your own answer to task.json
import { execFile } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkParts, readFiles } from "./check.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const json = (name) => JSON.parse(readFileSync(join(HERE, name), "utf8"));
export const CASES = json("cases.json");
export const TASK = json("task.json");

/** The archlang command of the installed package. */
export function command(args, cwd) {
  const cli = fileURLToPath(new URL("cli.js", import.meta.resolve("@chanmeng666/archlang")));
  return new Promise((done) => {
    execFile(process.execPath, [cli, ...args], { cwd, maxBuffer: 1 << 26 }, (error, stdout, stderr) => {
      done({ status: error ? error.code : 0, stdout, stderr });
    });
  });
}

/** Apply each edit where its old text stands exactly once. */
export function apply(files, edits = []) {
  const next = { ...files };
  for (const { file, old, new: text } of edits) {
    const parts = next[file].split(old);
    if (parts.length !== 2) throw new Error(`${file} holds ${parts.length - 1} copies of: ${old}`);
    next[file] = parts.join(text);
  }
  return next;
}

function write(dir, files) {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), text);
  }
}

async function read(run, args, dir) {
  const { status, stdout, stderr } = await run(args, dir);
  try {
    return { status, data: JSON.parse(stdout) };
  } catch {
    throw new Error(`archlang ${args.join(" ")} gave no JSON (exit ${status}): ${stderr}`);
  }
}

const codesOf = ({ diagnostics }) => [...new Set(diagnostics.map((d) => d.code))].sort();

async function piecesOf(run, dir, plan) {
  const { data } = await read(run, ["compile", plan, "-f", "json", "-o", "-", "--quiet"], dir);
  return new Map(data.furniture.map(({ id, category, ...at }) => [id, at]));
}

const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

/** What one case gives: the exit code and codes of `archlang validate --strict`, then what check.mjs finds. */
async function runCase(item, dir, run) {
  const files = apply(readFiles(HERE, item.plan), item.edits);
  write(dir, files);
  const { status, data } = await read(run, ["validate", item.plan, "--strict", "--json"], dir);
  const findings = checkParts(files, item.plan, { sameWetWall: CASES.sameWetWall[item.plan] });
  const misplaced = [];
  if (item.pieces) {
    const pieces = await piecesOf(run, dir, item.plan);
    for (const [id, want] of Object.entries(item.pieces)) {
      const got = pieces.get(id);
      if (want ? !got || !same(got, want) : got) misplaced.push(id);
    }
  }
  return { exit: status, codes: codesOf(data), check: [...new Set(findings.map((f) => f.code))].sort(), misplaced };
}

/** A file without the one number the task may change, so that two copies compare equal around it. */
function scoped(path, text) {
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  if (path !== TASK.mayChange.file) return lines.join("\n");
  const start = `let ${TASK.mayChange.let} = `;
  const blank = (line) => line.slice(0, line.indexOf(start) + start.length) + line.split(start)[1].replace(/^\d+/, "");
  return lines.map((line) => (line.trimStart().startsWith(start) ? blank(line) : line)).join("\n");
}

/** Why a candidate for task.json is refused. An empty list accepts it. Nothing is written back. */
export async function judge(candidate, dir, run = command) {
  const start = readFiles(HERE, TASK.start);
  const reasons = Object.keys(start)
    .filter((path) => scoped(path, start[path]) !== scoped(path, candidate[path]))
    .map((path) => `outside-scope ${path}`);
  write(join(dir, "start"), start);
  write(join(dir, "candidate"), candidate);
  const now = join(dir, "candidate");
  const checked = await read(run, ["validate", TASK.start, "--strict", "--json"], now);
  const errors = checked.data.diagnostics.filter((d) => d.severity === "error");
  if (errors.length) return [...reasons, ...codesOf({ diagnostics: errors }).map((code) => `cannot-check ${code}`)];
  const pieces = await piecesOf(run, now, TASK.start);
  if (pieces.get(TASK.want.piece)?.height !== TASK.want.height) reasons.push("goal-not-met");
  const args = ["impact", `candidate/${TASK.start}`, "--against", `start/${TASK.start}`, "--json"];
  const { data } = await read(run, [...args, "--lock", TASK.locked.join(",")], dir);
  if (data.lock?.checked !== true) reasons.push("lock-not-checked");
  else reasons.push(...[...data.lock.violations, ...data.lock.refused].map((v) => `locked ${v.id}`));
  reasons.push(...codesOf(checked.data).map((code) => `drawing ${code}`));
  const findings = checkParts(candidate, TASK.start, { sameWetWall: CASES.sameWetWall[TASK.start] });
  reasons.push(...findings.map((f) => `part ${f.code} ${f.part ?? ""}`.trim()));
  return reasons;
}

/** Run `one` over the items, `jobs` at a time, and keep their order. */
async function each(items, jobs, one) {
  const results = [];
  const queue = [...items.entries()];
  const worker = async () => {
    for (let next = queue.shift(); next; next = queue.shift()) results[next[0]] = await one(next[1]);
  };
  await Promise.all(Array.from({ length: jobs }, worker));
  return results;
}

/** Every case and every candidate, in file order, each in its own folder under `dir`. */
export async function replay(dir, run = command, jobs = 4) {
  const cases = await each(CASES.cases, jobs, async (item) => ({
    name: item.name,
    ...(await runCase(item, join(dir, item.name), run)),
  }));
  const candidates = await each(TASK.candidates, jobs, async ({ name, edits }) => ({
    name,
    reasons: await judge(apply(readFiles(HERE, TASK.start), edits), join(dir, `task-${name}`), run),
  }));
  return { cases, candidates };
}

/** What in a replay goes against cases.json or task.json, whatever results.txt says. */
export function problems({ cases, candidates }) {
  const bad = [];
  cases.forEach(({ name, exit, codes, check, misplaced }, i) => {
    const silent = !codes.length && !check.length;
    if (CASES.cases[i].correct ? exit !== 0 || !silent : silent) bad.push(name);
    if (misplaced.length) bad.push(`${name}: ${misplaced.join(", ")} not where cases.json says`);
  });
  candidates.forEach(({ name, reasons }, i) => {
    if (JSON.stringify(reasons) !== JSON.stringify(TASK.candidates[i].expect)) bad.push(`task ${name}`);
  });
  return bad;
}

const list = (items) => items.join(", ") || "nothing";

/** The text of results.txt. */
export function present({ cases, candidates }) {
  const lines = ["Inputs"];
  for (const { name, exit, codes, check } of cases)
    lines.push(`${name}`, `  validate --strict  exit ${exit}: ${list(codes)}`, `  check.mjs          ${list(check)}`);
  lines.push("", "Candidates for task.json");
  for (const { name, reasons } of candidates)
    lines.push(name, ...(reasons.length ? reasons.map((r) => `  refused  ${r}`) : ["  accepted"]));
  return `${lines.join("\n")}\n`;
}

const USAGE = "usage: node replay.mjs [--record | --save <new folder> | --candidate <folder>]";

async function main([flag, folder, ...rest]) {
  const known =
    flag === undefined || (flag === "--record" ? !folder : ["--save", "--candidate"].includes(flag) && folder);
  if (!known || rest.length) {
    console.error(USAGE);
    return 3;
  }
  if (flag === "--save" && existsSync(folder)) {
    console.error(`${folder} exists. Name a new folder.`);
    return 3;
  }
  const dir = mkdtempSync(join(tmpdir(), "reusable-parts-"));
  try {
    if (flag === "--candidate") {
      const reasons = await judge(readFiles(folder, TASK.start), dir);
      console.log(reasons.length ? reasons.map((r) => `refused  ${r}`).join("\n") : "accepted");
      return reasons.length ? 2 : 0;
    }
    const results = await replay(dir);
    const text = present(results);
    process.stdout.write(text);
    if (flag === "--save") cpSync(dir, folder, { recursive: true });
    const bad = problems(results);
    if (bad.length) {
      console.error(`Not as cases.json and task.json say:\n  ${bad.join("\n  ")}`);
      return 2;
    }
    const file = join(HERE, "results.txt");
    if (flag === "--record") writeFileSync(file, text);
    else if (text !== readFileSync(file, "utf8").replaceAll("\r\n", "\n")) {
      console.error("results.txt says something else. Read the difference, then keep it with --record.");
      return 2;
    }
    return 0;
  } catch (error) {
    console.error(error.message);
    return 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url))
  process.exitCode = await main(process.argv.slice(2));
