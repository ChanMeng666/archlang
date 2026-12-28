/** Bundle the Playground's library for the MCP link verdict. Run with
 *  npm run gen:mcp-playground-libs
 *  from the checkout, without a build. The Worker has no filesystem. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { decodePlanHash, encodePlanHash, playgroundLibs } from "../src/cli/link.js";
import { isDirectRun } from "./direct-run.js";

export const PLAYGROUND_LIBRARY_REFRESH =
  "Run npm run gen:mcp-playground-libs -- --force with the official Node.js 22 binary from nodejs.org (bundled zlib), as in CI.";

// A different zlib can write a different raw stream. Only preserve a complete,
// canonically formatted archive when every stream decodes to the exact source.
function matches(previous: string, libs: Record<string, string>, payloads: Record<string, string>): boolean {
  try {
    const packed = JSON.parse(previous) as Record<string, unknown>;
    const rows = Object.keys(libs).map((path) => [path, packed[path]]);
    if (JSON.stringify(Object.fromEntries(rows), null, 2) + "\n" !== previous) return false;
    return Object.entries(libs).every(([path, text]) => {
      const hash = packed[path];
      // Allow small zlib differences, never a module over 10% larger than
      // the current encoder's. Check before allocating the decoded bytes.
      if (typeof hash !== "string" || hash.length > payloads[path]!.length * 1.1) return false;
      const bytes = Buffer.from(hash, "base64url");
      if (bytes.toString("base64url") !== hash) return false;
      const source = Buffer.from(text);
      // An old stream can inflate but fail the current share format.
      if (decodePlanHash(hash, { maxBytes: Math.max(1, source.length) }) !== text) return false;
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

export function playgroundLibraryJson(previous?: string, args: readonly string[] = []): string {
  for (const arg of args) if (arg !== "--force") throw new Error(`Unknown option ${arg}. Use --force to re-encode.`);
  const libs = playgroundLibs();
  if (!libs || !Object.keys(libs).length)
    throw new Error("Restore examples/showcase/lib and run npm run gen:mcp-playground-libs");
  // Store the showcase modules as share payloads. Only the requested module
  // needs inflating, and its source stays in the original .arch file.
  const payloads = Object.fromEntries(Object.entries(libs).map(([path, text]) => [path, encodePlanHash(text)]));
  if (previous !== undefined && !args.includes("--force") && matches(previous, libs, payloads)) return previous;
  return JSON.stringify(payloads, null, 2) + "\n";
}

export function main(args: readonly string[] = []): void {
  const file = new URL("../packages/mcp/src/playground-libs.json", import.meta.url);
  const previous = existsSync(file) ? readFileSync(file, "utf8") : undefined;
  const next = playgroundLibraryJson(previous, args);
  if (args.includes("--force") || next !== previous) writeFileSync(file, next);
}

if (isDirectRun(import.meta.url)) main(process.argv.slice(2));
