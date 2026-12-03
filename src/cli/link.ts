/**
 * Share links for a plan: the playground URL that opens it in the editor, and the chrome-less
 * embed URL that only draws it. Published as `@chanmeng666/archlang/link` (Node only: it
 * compresses with `zlib`) so the MCP shim mints the same bytes `archlang link` prints.
 *
 * No query string and no tracking parameter: everything after the origin is the fragment, the `#z=`
 * plan and (on the playground link) the `&edit` flag that opens the editor; the browser never sends
 * it to the server.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { decodePlanHash, encodePlanHash, PLAYGROUND_EDIT_FLAG, PLAYGROUND_ORIGIN } from "./share-codec.mjs";

export { decodePlanHash, encodePlanHash, PLAYGROUND_ORIGIN };

/** The two URLs for a plan and the size of what they carry. */
export interface PlanLinks {
  /** Opens the plan in the playground editor (`&edit`: the source beside the drawing), rendered, with its diagnostics. */
  playground: string;
  /** Draws the plan alone, for an `<iframe>`; append `&editable=1` or `&theme=<key>` to taste. */
  embed: string;
  /** Length of the compressed payload in bytes; the URL carries it base64url-encoded, about 4/3 as long. */
  bytes: number;
}

/** What `archlang link --json` prints and the MCP `link` tool returns: the links plus the verdict. */
export interface LinkResult extends PlanLinks {
  /** The plan compiles with no error. A plan that does not still gets its links. */
  ok: boolean;
  /** How many error diagnostics the plan has; present only when `ok` is false. */
  errors?: number;
}

/**
 * The one shape both callers emit. `diagnostics` is the caller's `compile(source)` result, run
 * as the playground runs it (with the World over {@link playgroundLibs} that `archlang link`
 * passes, or no World), so `ok` says what the person opening the link sees.
 */
export function linkResult(source: string, diagnostics: readonly { severity: string }[]): LinkResult {
  const errors = diagnostics.filter((d) => d.severity === "error").length;
  return { ok: errors === 0, ...(errors > 0 ? { errors } : {}), ...planLinks(source) };
}

/** Where the hosted playground's library modules live in this package (shipped under `examples/`). */
export const PLAYGROUND_LIB_DIR = "examples/showcase/lib";

/** This package's name: the `package.json` {@link playgroundLibs} finds its root by. */
const PACKAGE_NAME = "@chanmeng666/archlang";

/**
 * The root of the package that holds the module at `from`: the nearest directory at or above it
 * whose `package.json` is named {@link PACKAGE_NAME}, or null. Found by name, not by a fixed number
 * of levels, because the bundler decides where this code lands (`src/cli/link.ts` in the
 * repository, a shared `dist/chunk-*.js` in the build, `node_modules/@chanmeng666/archlang/dist/…`
 * once installed).
 */
function packageRoot(from: string): string | null {
  let dir = dirname(fileURLToPath(from));
  for (;;) {
    const manifest = join(dir, "package.json");
    if (existsSync(manifest)) {
      try {
        if ((JSON.parse(readFileSync(manifest, "utf8")) as { name?: unknown }).name === PACKAGE_NAME) return dir;
      } catch {
        // An unreadable package.json is not this package's: keep walking up.
      }
    }
    const up = dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

/**
 * The library modules the hosted playground bundles (card SR8.2, `playground/src/libs.ts`), keyed
 * as the playground's World serves them: `lib/<file>.arch` → source, every `.arch` file of
 * {@link PLAYGROUND_LIB_DIR}, read from this package. A link that imports `lib/bathrooms.arch`
 * opens in the playground against these bytes, not the file beside the linked plan, so
 * `archlang link` compiles against them to say whether the link compiles there. Null when the
 * package root or that directory cannot be found (the caller says so: a link's imports are then
 * checked against nothing). `from` is the module to search up from (this one; tests pass another).
 */
export function playgroundLibs(from: string = import.meta.url): Record<string, string> | null {
  const root = packageRoot(from);
  const dir = root === null ? null : join(root, PLAYGROUND_LIB_DIR);
  if (dir === null || !existsSync(dir)) return null;
  const files: Record<string, string> = {};
  for (const f of readdirSync(dir)
    .filter((n) => n.endsWith(".arch"))
    .sort())
    files[`lib/${f}`] = readFileSync(join(dir, f), "utf8");
  return files;
}

/** Mint both links for `source`. Pure and deterministic: the same source gives the same URLs. */
export function planLinks(source: string): PlanLinks {
  const payload = encodePlanHash(source);
  return {
    playground: `${PLAYGROUND_ORIGIN}/#z=${payload}&${PLAYGROUND_EDIT_FLAG}`,
    embed: `${PLAYGROUND_ORIGIN}/embed.html#z=${payload}`,
    bytes: Buffer.from(payload, "base64url").length,
  };
}
