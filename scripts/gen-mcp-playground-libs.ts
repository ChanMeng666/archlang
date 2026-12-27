/** Bundle the Playground's library for the MCP link verdict. Run with
 *  node --import tsx scripts/gen-mcp-playground-libs.ts
 *  from the checkout, without a build. The Worker has no filesystem. */
import { writeFileSync } from "node:fs";
import { playgroundLibs } from "../src/cli/link.js";
import { isDirectRun } from "./direct-run.js";

export function playgroundLibraryJson(): string {
  const libs = playgroundLibs();
  if (!libs || !Object.keys(libs).length) throw new Error("Missing Playground library");
  return JSON.stringify(libs, null, 2) + "\n";
}

export function main(): void {
  writeFileSync(new URL("../packages/mcp/src/playground-libs.json", import.meta.url), playgroundLibraryJson());
}

if (isDirectRun(import.meta.url)) main();
