#!/usr/bin/env node
/**
 * Check that the Claude plugin folder contains no npx/uvx invocations, to satisfy
 * Anthropic's Claude plugin directory policy (AUTO_REFUSED: "Runs an npx or uvx package").
 * The MCP config already points at the hosted remote; skills should reference the installed
 * `archlang` CLI or fall back to MCP tools, never npx.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "../..");
const PLUGIN_DIR = join(ROOT, "plugins/archlang");

/** Recursively find all files under a directory. */
function* walkFiles(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory() && entry !== "node_modules" && !entry.startsWith(".")) {
      yield* walkFiles(path);
    } else if (stat.isFile()) {
      yield path;
    }
  }
}

/** Check one file for npx/uvx invocations. */
function checkFile(path) {
  const content = readFileSync(path, "utf8");
  const lines = content.split("\n");
  const findings = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Match npx or uvx as words (not part of a longer identifier)
    if (/\bnpx\b|\buvx\b/i.test(line)) {
      findings.push({ line: i + 1, text: line.trim() });
    }
  }

  return findings;
}

let failed = false;

for (const file of walkFiles(PLUGIN_DIR)) {
  const findings = checkFile(file);
  if (findings.length > 0) {
    failed = true;
    const relPath = file.replace(ROOT + "/", "");
    process.stderr.write(`${relPath}:\n`);
    for (const f of findings) {
      process.stderr.write(`  ${f.line}: ${f.text}\n`);
    }
  }
}

if (failed) {
  process.stderr.write(
    "\nThe Claude plugin folder contains npx/uvx invocations, which Anthropic's Claude plugin\n" +
      "directory policy refuses. Remove them from the source skills/ and README, then run\n" +
      "npm run gen:plugin to regenerate the copies.\n",
  );
  process.exit(1);
}

process.stdout.write("check-no-npx-in-plugin: OK\n");
