#!/usr/bin/env node
/**
 * Check that the Claude plugin folder contains no npx/uvx invocations, to satisfy
 * Anthropic's Claude plugin directory policy (AUTO_REFUSED: "Runs an npx or uvx package").
 * The MCP config already points at the hosted remote; skills should reference the installed
 * `archlang` CLI or fall back to MCP tools, never npx.
 */

import { readdirSync, readFileSync, realpathSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(import.meta.url), "../..");
const PLUGIN_DIR = join(ROOT, "plugins/archlang");

/** Directories never scanned inside a plugin folder. */
const SKIP_DIRS = new Set(["node_modules", ".git"]);

/** Text file extensions scanned for npx/uvx invocations (matches docs/integrations.md). */
export const TEXT_EXT = /\.(?:md|txt|json|ya?ml)$/i;

/**
 * Recursively find all files under a directory, including dot-directories such as
 * `.claude-plugin`, while skipping `node_modules` and `.git`.
 * @param {string} dir
 * @returns {Generator<string>}
 */
export function* walkFiles(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    const stat = statSync(path);
    if (stat.isDirectory()) {
      if (!SKIP_DIRS.has(entry)) yield* walkFiles(path);
    } else if (stat.isFile()) {
      yield path;
    }
  }
}

/**
 * Check one text file for npx/uvx invocations.
 * @param {string} path
 * @returns {Array<{ line: number, text: string }>}
 */
export function checkFile(path) {
  const content = readFileSync(path, "utf8");
  const lines = content.split(/\r?\n/);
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

/**
 * Scan a plugin directory (including dot-directories) for npx/uvx invocations in
 * allow-listed text files, skipping binary/image assets and files outside `TEXT_EXT`.
 * @param {string} pluginDir
 * @returns {Array<{ file: string, findings: Array<{ line: number, text: string }> }>}
 */
export function scanPluginDir(pluginDir) {
  const results = [];
  for (const file of walkFiles(pluginDir)) {
    if (!TEXT_EXT.test(file)) continue;
    const findings = checkFile(file);
    if (findings.length > 0) results.push({ file, findings });
  }
  return results;
}

const isEntrypoint =
  typeof process.argv[1] === "string" && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));

if (isEntrypoint) {
  const results = scanPluginDir(PLUGIN_DIR);

  for (const { file, findings } of results) {
    const relPath = relative(ROOT, file).replace(/\\/g, "/");
    process.stderr.write(`${relPath}:\n`);
    for (const f of findings) {
      process.stderr.write(`  ${f.line}: ${f.text}\n`);
    }
  }

  if (results.length > 0) {
    process.stderr.write(
      "\nThe Claude plugin folder contains npx/uvx invocations, which Anthropic's Claude plugin\n" +
        "directory policy refuses. Remove them from the source skills/ and README, then run\n" +
        "npm run gen:plugin to regenerate the copies.\n",
    );
    process.exit(1);
  }

  process.stdout.write("check-no-npx-in-plugin: OK\n");
}
