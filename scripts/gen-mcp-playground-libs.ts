/** Bundle the Playground's library for the MCP link verdict. Run with
 *  npm run gen:mcp-playground-libs
 *  from the checkout, without a build. The Worker has no filesystem. */
import { writeFileSync } from "node:fs";
import { encodePlanHash, playgroundLibs } from "../src/cli/link.js";
import { isDirectRun } from "./direct-run.js";

export function playgroundLibraryJson(): string {
  const libs = playgroundLibs();
  if (!libs || !Object.keys(libs).length)
    throw new Error("Restore examples/showcase/lib and run npm run gen:mcp-playground-libs");
  // Store the showcase modules as share payloads. Only the requested module
  // needs inflating, and its source stays in the original .arch file.
  const payloads = Object.fromEntries(Object.entries(libs).map(([path, text]) => [path, encodePlanHash(text)]));
  return JSON.stringify(payloads, null, 2) + "\n";
}

export function main(): void {
  writeFileSync(new URL("../packages/mcp/src/playground-libs.json", import.meta.url), playgroundLibraryJson());
}

if (isDirectRun(import.meta.url)) main();
