/**
 * The main page's load of what drawing-tools.ts stands in for (card RM9.926). Page only: it holds a literal
 * `import()`, which no worker may run. The worker loads the same chunk by the URL a request carries.
 *
 * A load that fails is forgotten, so the next drawing asks again.
 */
import { needsSheetRenderers } from "./opening-preflight.js";

/** keep-measures-core.ts's `TOOLS_KEY`, spelled again: importing it, or drawing-tools.ts, would bring the compiler,
 *  and the gallery (examples.ts imports this module) does not wait for that. */
const TOOLS_KEY = "__archlangTools";

let loading: Promise<string> | undefined;
let since = 0;
/** What a load under way has left of `ms` (milliseconds): a stuck one holds back one drawing, not each edit. */
export const toolsLeft = (ms: number): number => (loading ? Math.max(0, since + ms - performance.now()) : ms);

/** Load the chunk, once: its URL, for the worker. */
export function loadTools(): Promise<string> {
  if (!loading) since = performance.now();
  loading ??= import("./keep-measures-core.js").then(
    (m) => m.TOOLS_URL,
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  );
  return loading;
}

/**
 * Where the compile job loads the chunk from: the URL itself once it is in, and a promise of it while it loads or
 * when `source` has one of the words that ask for it (`needsSheetRenderers`). Undefined for any other source, whose
 * compile asks with `force` if it then turns out to need the chunk.
 */
export function toolsFor(source: string, force = false): string | Promise<string> | undefined {
  const url = ((globalThis as Record<string, unknown>)[TOOLS_KEY] as { url: string } | undefined)?.url;
  if (url !== undefined) return url;
  if (force || loading || needsSheetRenderers(source)) return loadTools();
}

/** Start that load for the plan a boot will draw, beside the compiler's. The drawing says so if it fails. */
export function warmTools(source: string, force: boolean): void {
  const load = toolsFor(source, force);
  if (load instanceof Promise) load.catch(() => {});
}
