import { soon } from "./site-keeps.js";

/** Synchronous calls in the playground build. Only opening-core imports the real
 * entry. Never turn an absent reader into a measurement or a source diagnostic. */
type Reader = typeof import("archlang/opening-measure");
let reader: Reader | undefined;
export let openingUrl: string | undefined;

export function installOpenings(url: string, functions: Reader): void {
  reader = functions;
  openingUrl = url;
}

export const OPENING_FAILED = new Error("Opening measurements did not load. Reload the page to try again.");

function required(): Reader {
  if (!reader) throw OPENING_FAILED;
  return reader;
}

export const measureOpening: Reader["measureOpening"] = (...args) => required().measureOpening(...args);
export const jambText: Reader["jambText"] = (...args) => required().jambText(...args);

/** Both workers use the page's URL. A literal dynamic import would run Vite's DOM preload helper. */
export async function loadOpenings(url: string): Promise<void> {
  if (new URL(url).origin !== new URL(import.meta.url).origin) throw new Error("Unexpected opening reader origin");
  if (!(await soon(import(/* @vite-ignore */ url)))) throw OPENING_FAILED;
  required();
}
