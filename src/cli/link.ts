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

/**
 * The library modules the hosted playground bundles (card SR8.2, `playground/src/libs.ts`), keyed
 * as the playground's World serves them: `lib/<file>.arch` → source, every `.arch` file of
 * {@link PLAYGROUND_LIB_DIR}, read from this package. A link that imports `lib/bathrooms.arch`
 * opens in the playground against these bytes, not the file beside the linked plan, so
 * `archlang link` compiles against them to say whether the link compiles there. Empty when the
 * package holds no such directory (then a link's imports are checked against nothing, as before).
 */
export function playgroundLibs(): Record<string, string> {
  const here = dirname(fileURLToPath(import.meta.url));
  // `src/cli/link.ts` and `dist/cli/link.js` sit two levels below the package root, the bundled
  // `dist/cli.js` one.
  for (const up of ["../..", ".."]) {
    const dir = join(here, up, PLAYGROUND_LIB_DIR);
    if (!existsSync(join(here, up, "package.json")) || !existsSync(dir)) continue;
    const files: Record<string, string> = {};
    for (const f of readdirSync(dir)
      .filter((n) => n.endsWith(".arch"))
      .sort())
      files[`lib/${f}`] = readFileSync(join(dir, f), "utf8");
    return files;
  }
  return {};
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
