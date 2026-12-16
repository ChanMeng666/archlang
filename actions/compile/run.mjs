// The work of the `actions/compile` composite action (EMB.1): compile each `.arch` file named on
// the command line to SVG with a pinned ArchLang CLI, report every diagnostic to the workflow log
// as a GitHub annotation, and write a README snippet (image + playground edit link) to the job
// summary. It adds nothing to the SVG: the file is exactly what `archlang compile` writes.
//
// Node built-ins only. Inputs come from the environment the action sets:
//   ARCH_OUT_DIR    "" (beside each source) or a directory that mirrors the source paths
//   ARCH_VERSION    npm version of @chanmeng666/archlang; "" = the version of the action's own ref
//   ARCH_USE_LOCAL  "true" runs the checked-out repo's src/cli.ts (this repo's self-test only)
//   ARCH_ACTION_PATH  the action's directory (github.action_path)
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, isAbsolute, join, normalize, relative, sep } from "node:path";

const env = process.env;
const files = process.argv.slice(2);
const outDir = (env.ARCH_OUT_DIR ?? "").trim();
const workspace = env.GITHUB_WORKSPACE || process.cwd();

/** A property or message escaped for a workflow command (`::error file=…::message`). */
function escapeData(s) {
  return String(s).replace(/%/g, "%25").replace(/\r/g, "%0D").replace(/\n/g, "%0A");
}
function escapeProperty(s) {
  return escapeData(s).replace(/:/g, "%3A").replace(/,/g, "%2C");
}

function setOutput(name, value) {
  if (!env.GITHUB_OUTPUT) return;
  const delimiter = `ARCH_EOF_${randomUUID()}`;
  appendFileSync(env.GITHUB_OUTPUT, `${name}<<${delimiter}\n${value}\n${delimiter}\n`);
}

/** The command that runs the CLI: the repo's own source, or the pinned npm package. */
function resolveCli() {
  if (env.ARCH_USE_LOCAL === "true") {
    return { cmd: process.execPath, pre: ["--import", "tsx", join(workspace, "src", "cli.ts")], version: "local" };
  }
  let version = (env.ARCH_VERSION ?? "").trim();
  if (version === "") {
    // The action's ref carries the repo's package.json: `@v1.74.1` compiles with 1.74.1.
    const pkg = JSON.parse(readFileSync(join(env.ARCH_ACTION_PATH ?? ".", "..", "..", "package.json"), "utf8"));
    version = pkg.version;
  }
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(version)) {
    console.log(`::error title=archlang compile::version must be an exact x.y.z, got "${escapeData(version)}"`);
    process.exit(3);
  }
  const prefix = join(env.RUNNER_TEMP || ".", `archlang-${version}`);
  console.log(`Installing @chanmeng666/archlang@${version}`);
  const install = spawnSync(
    "npm",
    [
      "install",
      "--prefix",
      prefix,
      "--no-save",
      "--no-audit",
      "--no-fund",
      "--omit=optional",
      `@chanmeng666/archlang@${version}`,
    ],
    { stdio: "inherit", shell: process.platform === "win32" },
  );
  if (install.status !== 0) {
    console.log(`::error title=archlang compile::npm install @chanmeng666/archlang@${version} failed`);
    process.exit(1);
  }
  const pkgDir = join(prefix, "node_modules", "@chanmeng666", "archlang");
  const bin = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")).bin.archlang;
  return { cmd: process.execPath, pre: [join(pkgDir, bin)], version };
}

/** Where `-o` points: beside the source by default (`--json` writes nothing without `-o`). */
function outputFor(file) {
  if (outDir === "") return file.replace(/\.arch$/i, "") + ".svg";
  const rel = isAbsolute(file) ? relative(workspace, file) : normalize(file);
  const safe = rel.startsWith("..") || isAbsolute(rel) ? rel.split(sep).pop() : rel;
  return join(outDir, safe.replace(/\.arch$/i, "") + ".svg");
}

/** One diagnostic as an annotation. One measured in an imported module (`d.file`) has no line
 *  in `file`, so it names that module in the message rather than pointing at line 1. */
function annotate(kind, file, d) {
  const where = d.file ? "" : `,line=${d.line ?? 1},col=${d.col ?? 1}`;
  const message = d.file ? `in ${d.file}: ${d.message}` : d.message;
  console.log(
    `::${kind} file=${escapeProperty(file)}${where},title=${escapeProperty(d.code ?? "archlang")}::${escapeData(message)}`,
  );
}

/** Print text that must not be read as workflow commands (a file name, a message, stderr). */
function raw(text) {
  const token = `archlang-${randomUUID()}`;
  console.log(`::stop-commands::${token}`);
  console.log(text);
  console.log(`::${token}::`);
}

const cli = resolveCli();
const run = (args) => spawnSync(cli.cmd, [...cli.pre, ...args], { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

let compiled = 0;
let failed = 0;
const svgs = [];
const summary = [];

for (const file of files) {
  const out = outputFor(file);
  const args = ["compile", file, "--format", "svg", "--json"];
  mkdirSync(dirname(out), { recursive: true });
  args.push("-o", out);
  const res = run(args);
  let json = null;
  try {
    json = JSON.parse(res.stdout);
  } catch {
    json = null;
  }
  if (res.status === 0 && json?.ok) {
    const paths = json.outputs ?? (json.output ? [json.output] : [out]);
    const written = paths.map((p) => relative(workspace, p).split(sep).join("/"));
    svgs.push(...written);
    compiled++;
    for (const d of json.diagnostics ?? []) annotate("warning", file, d);
    raw(`ok  ${file} -> ${written.join(", ")}`);
    const link = run(["link", file, "--json"]);
    let playground = "";
    try {
      playground = JSON.parse(link.stdout).playground ?? "";
    } catch {
      playground = "";
    }
    summary.push({ file, written, playground });
    continue;
  }
  failed++;
  console.log(`::group::${escapeData(file)} failed (exit ${res.status})`);
  const log = [];
  if (json?.diagnostics?.length) {
    for (const d of json.diagnostics) {
      const at = d.file ? d.file : `${file}:${d.line ?? "?"}:${d.col ?? "?"}`;
      log.push(`${at} ${d.severity}[${d.code}] ${d.message}`);
      if (d.fix) log.push(`  fix: ${d.fix}`);
    }
  }
  if (res.stderr) log.push(res.stderr.trimEnd());
  if (log.length) raw(log.join("\n"));
  if (json?.diagnostics?.length) {
    for (const d of json.diagnostics) annotate(d.severity === "error" ? "error" : "warning", file, d);
  } else {
    const why = json?.error ?? (res.stderr || res.error?.message || "no output");
    console.log(`::error file=${escapeProperty(file)},title=archlang compile::${escapeData(why)}`);
  }
  console.log("::endgroup::");
}

console.log(`archlang ${cli.version}: ${compiled} compiled, ${failed} failed, ${svgs.length} SVG file(s) written.`);
setOutput("compiled", compiled);
setOutput("failed", failed);
setOutput("svgs", svgs.join("\n"));
setOutput("version", cli.version);

if (env.GITHUB_STEP_SUMMARY && summary.length > 0) {
  const lines = [
    `### ArchLang ${cli.version}: ${compiled} plan(s) compiled`,
    "",
    "Paste into a README (the image links back to the plan in the playground):",
    "",
  ];
  for (const { file, written, playground } of summary) {
    lines.push(`**${file}**`, "", "```markdown");
    for (const svg of written) {
      const name = svg
        .split("/")
        .pop()
        .replace(/\.svg$/, "");
      lines.push(playground ? `[![${name}](${svg})](${playground})` : `![${name}](${svg})`);
    }
    lines.push("```", "");
  }
  appendFileSync(env.GITHUB_STEP_SUMMARY, lines.join("\n") + "\n");
}

process.exit(failed > 0 ? 2 : 0);
