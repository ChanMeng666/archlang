/** Synchronous calls in the playground build. Only opening-core imports the real
 * entry. Never turn an absent reader into a measurement or a source diagnostic. */
type Reader = typeof import("archlang/opening-measure");
let reader: Reader | undefined;
export let openingUrl: string | undefined;

export function installOpenings(url: string, functions: Reader): void {
  reader = functions;
  openingUrl = url;
}

export const OPENING_FAILED = new Error("Part of this drawing did not load. Reload the page to try again.");

/** Preflight is only a shortcut. Recover a missed read once, whether it
 * throws here or arrives as a worker rejection. Never catch the replay. */
export function withOpeningRetry<T>(read: () => T, retry: () => T): T;
export function withOpeningRetry(read: () => unknown, retry: () => unknown) {
  function failed(error: unknown) {
    if (error !== OPENING_FAILED) throw error;
    return retry();
  }
  try {
    const result = read();
    return result instanceof Promise ? result.catch(failed) : result;
  } catch (error) {
    return failed(error);
  }
}

function required(): Reader {
  if (!reader) throw OPENING_FAILED;
  return reader;
}

export const measureOpening: Reader["measureOpening"] = (...args) => required().measureOpening(...args);
export const jambText: Reader["jambText"] = (...args) => required().jambText(...args);

export const readDormers: Reader["readDormers"] = (...args) => required().readDormers(...args);
export const resolveDormers: Reader["resolveDormers"] = (...args) => required().resolveDormers(...args);
export const transformDormer: Reader["transformDormer"] = (...args) => required().transformDormer(...args);

// What an error suggests for a misspelt name, and no part of a drawing: without the reader the error
// comes without it. The editor, which shows suggestions, waits for the reader (compile-worker.ts).
export const near: Reader["near"] = () => reader?.near();

/**
 * Both workers use the page's URL. A literal dynamic import would run Vite's DOM preload helper.
 * Pass the shared clock in. A static import here would bundle the embed's
 * clock into the optional keep measures, making every embed request them.
 */
export async function loadOpenings(url: string, soon: typeof import("./site-keeps.js").soon): Promise<void> {
  if (new URL(url).origin !== new URL(import.meta.url).origin) throw new Error("Unexpected opening reader origin");
  if (!(await soon(import(/* @vite-ignore */ url)))) throw OPENING_FAILED;
  required();
}
