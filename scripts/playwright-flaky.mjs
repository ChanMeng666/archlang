#!/usr/bin/env node
// Lists the Playwright cases that passed only on a retry (`status: "flaky"`), from one or more JSON
// reports (the `json` reporter in playground/ and docs-site/ playwright.config.ts). A retry keeps a
// job green, so without this nothing ever reads a flake. Zero dependencies; no Playwright import.
//   node scripts/playwright-flaky.mjs [--fail-on-flaky] [--artifact <path>] <report.json>...
// --artifact writes only case identities for playwright-flaky-issues.mjs, even on a red night.
// The count in the artifact name saves nightly a download for every empty shard.
// Prints a `::warning file=…::flaky: <title>` annotation per case and, when $GITHUB_STEP_SUMMARY is
// set, a Markdown table there. Exit 0 unless --fail-on-flaky and something was flaky, or (under
// --fail-on-flaky) no report could be read at all. A missing or unreadable report always prints a
// `::warning::` (the Playwright step may have died before writing it).
import { appendFileSync, existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { relative } from "node:path";
import { fileURLToPath } from "node:url";

const ANSI = new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g");

/**
 * @param {unknown} report a parsed Playwright JSON report
 * @param {string} [repoRoot] `file` is made relative to this: spec paths are relative to the
 *   report's `config.rootDir` (the testDir), which would not link from a PR annotation
 * @returns {{ title: string, file: string, line: number, project: string, error: string }[]}
 */
export function findFlaky(report, repoRoot = process.cwd()) {
  const out = [];
  const rootDir = /** @type {any} */ (report)?.config?.rootDir;
  const prefix = typeof rootDir === "string" ? relative(repoRoot, rootDir).replace(/\\/g, "/") : "";
  const repoFile = (f) => (prefix && !prefix.startsWith("..") ? `${prefix}/${f}` : f);
  const walk = (suite, trail) => {
    // A file-level suite is titled with its file name; keep only describe() titles in the trail.
    const here = suite.title && suite.title !== suite.file ? [...trail, suite.title] : trail;
    for (const spec of suite.specs ?? []) {
      for (const t of spec.tests ?? []) {
        const results = t.results ?? [];
        const firstFail = results.findIndex((r) => r.status === "failed" || r.status === "timedOut");
        const passedAfter = firstFail >= 0 && results.slice(firstFail + 1).some((r) => r.status === "passed");
        if (t.status !== "flaky" && !passedAfter) continue;
        const first = results[firstFail >= 0 ? firstFail : 0] ?? {};
        const msg = first.error?.message ?? first.errors?.[0]?.message ?? "";
        out.push({
          title: [...here, spec.title].filter(Boolean).join(" › "),
          file: repoFile(spec.file ?? suite.file ?? ""),
          line: spec.line ?? 0,
          project: t.projectName ?? "",
          error:
            msg
              .replace(ANSI, "")
              .split("\n")
              .find((l) => l.trim() !== "")
              ?.trim() ?? "",
        });
      }
    }
    for (const s of suite.suites ?? []) walk(s, here);
  };
  for (const s of /** @type {any} */ (report)?.suites ?? []) walk(s, []);
  return out;
}

// GitHub workflow-command escaping: message data escapes % CR LF; a property also escapes : and ,.
// A backslash is percent-encoded too (one map, one pass), so no input character survives unescaped.
// Table-driven, character by character: no regex class to leave a character out.
const MESSAGE_ESC = Object.freeze({ "%": "%25", "\r": "%0D", "\n": "%0A", "\\": "%5C" });
const PROPERTY_ESC = Object.freeze({ ...MESSAGE_ESC, ":": "%3A", ",": "%2C" });
// A Markdown table cell: the pipe ends the cell, so it and the backslash that would escape it are escaped.
const CELL_ESC = Object.freeze({ "|": "\\|", "\\": "\\\\", "\r": " ", "\n": " " });
const encode = (s, table) => Array.from(s, (c) => table[c] ?? c).join("");
const esc = (s) => encode(s, MESSAGE_ESC);
const escProp = (s) => encode(s, PROPERTY_ESC);
const cell = (s) => encode(s, CELL_ESC);

export function main(argv, env = process.env) {
  const failOn = argv.includes("--fail-on-flaky");
  const files = [];
  let artifact;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--fail-on-flaky") continue;
    if (arg === "--artifact" && !artifact && argv[i + 1] && !argv[i + 1].startsWith("--")) {
      artifact = argv[++i];
    } else if (arg.startsWith("--")) {
      console.log(`::error::playwright-flaky: invalid option or missing argument: ${esc(arg)}`);
      return 2;
    } else files.push(arg);
  }
  if (artifact && (!files.length || files.includes(artifact))) {
    console.log("::error::playwright-flaky: --artifact needs a separate output path and at least one report");
    return 2;
  }
  const flaky = [];
  let readable = 0;
  for (const f of files) {
    if (!existsSync(f)) {
      console.log(`::warning::playwright-flaky: no report at ${esc(f)}`);
      continue;
    }
    try {
      for (const c of findFlaky(JSON.parse(readFileSync(f, "utf8")))) flaky.push(c);
      readable++;
    } catch (e) {
      console.log(`::warning::playwright-flaky: cannot read ${esc(f)}: ${esc(String(e.message))}`);
    }
  }
  if (artifact) {
    const cases = flaky.map(({ file, project, title }) => ({ file, project, title }));
    writeFileSync(artifact, JSON.stringify(cases));
    if (env.GITHUB_OUTPUT) appendFileSync(env.GITHUB_OUTPUT, `count=${cases.length}\n`);
  }
  // Under --fail-on-flaky a night that read no report proved nothing: fail, never go green.
  if (failOn && readable === 0) {
    console.log("::error::playwright-flaky: no readable report; cannot say no case was flaky");
    return 1;
  }
  for (const c of flaky) {
    console.log(
      `::warning file=${escProp(c.file)},line=${c.line}::flaky: ${esc(c.title)}${c.error ? ` (${esc(c.error)})` : ""}`,
    );
  }
  if (flaky.length === 0) console.log("playwright-flaky: no case passed only on a retry");
  if (env.GITHUB_STEP_SUMMARY && flaky.length > 0) {
    const rows = flaky.map(
      (c) => `| ${cell(c.title)} | ${cell(c.project)} | \`${c.file}:${c.line}\` | ${cell(c.error)} |`,
    );
    appendFileSync(
      env.GITHUB_STEP_SUMMARY,
      `### Flaky Playwright tests (passed only on retry)\n\n| Test | Project | Where | First attempt |\n| --- | --- | --- | --- |\n${rows.join("\n")}\n\n`,
    );
  }
  return failOn && flaky.length > 0 ? 1 : 0;
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
if (isMain) process.exit(main(process.argv.slice(2)));
