/** Bundle the Playground's library for the MCP link verdict. Run with
 *  npm run gen:mcp-playground-libs
 *  from the checkout, without a build. The Worker has no filesystem. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { encodePlanHash, playgroundLibs } from "../src/cli/link.js";
import { isDirectRun } from "./direct-run.js";

// A different zlib can write a different raw stream. Only preserve a complete,
// canonically formatted archive when every stream decodes to the exact source.
function matches(previous: string, libs: Record<string, string>): boolean {
  try {
    const packed = JSON.parse(previous) as Record<string, unknown>;
    const rows = Object.keys(libs).map((path) => [path, packed[path]]);
    if (JSON.stringify(Object.fromEntries(rows), null, 2) + "\n" !== previous) return false;
    return Object.entries(libs).every(([path, text]) => {
      const hash = packed[path];
      if (typeof hash !== "string") return false;
      const bytes = Buffer.from(hash, "base64url");
      if (bytes.toString("base64url") !== hash) return false;
      const source = Buffer.from(text);
      // Node's info option also exposes the consumed length. Reject trailing
      // bytes that a plain inflate would silently skip.
      const { buffer, engine } = inflateRawSync(bytes, {
        maxOutputLength: Math.max(1, source.length),
        info: true,
      }) as unknown as { buffer: Buffer; engine: { bytesWritten: number } };
      return engine.bytesWritten === bytes.length && buffer.equals(source);
    });
  } catch {
    return false;
  }
}

export function playgroundLibraryJson(previous?: string): string {
  const libs = playgroundLibs();
  if (!libs || !Object.keys(libs).length)
    throw new Error("Restore examples/showcase/lib and run npm run gen:mcp-playground-libs");
  if (previous !== undefined && matches(previous, libs)) return previous;
  // Store the showcase modules as share payloads. Only the requested module
  // needs inflating, and its source stays in the original .arch file.
  const payloads = Object.fromEntries(Object.entries(libs).map(([path, text]) => [path, encodePlanHash(text)]));
  return JSON.stringify(payloads, null, 2) + "\n";
}

export function main(): void {
  const file = new URL("../packages/mcp/src/playground-libs.json", import.meta.url);
  const previous = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  const next = playgroundLibraryJson(previous);
  if (next !== previous) writeFileSync(file, next);
}

if (isDirectRun(import.meta.url)) main();
