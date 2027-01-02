#!/usr/bin/env node
/**
 * `npm run gen:all`: every generator, in the order package.json's `gen:each` lists them, stopping at the first that fails.
 *
 * It takes no argument. npm hands what follows `--` to the last command of an `&&` chain alone, so a chain in `gen:all`
 * itself ran every generator for `npm run gen:all -- --help` (card RM9.1056). Here `--help` prints the usage and any
 * other argument is refused, exit 2, before a generator starts. Zero dependencies.
 */
import { spawnSync } from "node:child_process";

const args = process.argv.slice(2);
const USAGE = `Usage: npm run gen:all

Writes every generated file again (package.json's gen:each, in order). It takes no flags.
One generator alone: npm run gen:<name>. To check without writing: npm run check:drift.`;

if (args.includes("--help") || args.includes("-h")) {
  console.log(USAGE);
} else if (args.length > 0) {
  console.error(`gen:all: takes no argument (${args.join(" ")}); nothing ran.\n\n${USAGE}`);
  process.exitCode = 2;
} else {
  // A shell, for npm.cmd on Windows.
  const r = spawnSync("npm run gen:each", { stdio: "inherit", shell: true });
  if (r.error) console.error(`gen:all: npm did not start: ${r.error.message}`);
  process.exitCode = r.status ?? 1;
}
