/** Synchronous calls in the playground build. Only opening-core imports the real
 * entry. Never turn an absent reader into a measurement or a source diagnostic. */
type Reader = typeof import("archlang/opening-measure");
let reader: Reader | undefined;
export let openingUrl: string | undefined;

export function installOpenings(url: string, functions: Reader): void {
  reader = functions;
  openingUrl = url;
}

function required(): Reader {
  if (!reader) throw new Error("Opening measurements have not loaded");
  return reader;
}

export const measureOpening: Reader["measureOpening"] = (...args) => required().measureOpening(...args);
export const jambText: Reader["jambText"] = (...args) => required().jambText(...args);

/** Both workers use the page's URL. A literal dynamic import would run Vite's DOM preload helper. */
export async function loadOpenings(url: string): Promise<void> {
  if (new URL(url).origin !== new URL(import.meta.url).origin) throw new Error("Unexpected opening reader origin");
  await import(/* @vite-ignore */ url);
  required();
}

/** A placement ends in the two words "to jamb", also after "from face".
 * A keep can name that opening on another storey or in a library. Skip
 * comments and escaped strings as the lexer does, without building or
 * caching a second token list on the main thread before a worker job. */
function measured(source: string): boolean {
  if (!source.includes("jamb")) return false;
  const newline = source.includes("\n") ? "\n" : "\r";
  let to = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i]!;
    if (c === "#") {
      i = source.indexOf(newline, i);
      if (i < 0) return false;
      continue;
    }
    if (c === " " || c === "\t" || c === "\r" || c === "\n") continue;
    if (to && source.startsWith("jamb", i) && !/\w/.test(source[i + 4] ?? "")) return true;
    to = c === "t" && source[i + 1] === "o" && (!i || /\s/.test(source[i - 1]!)) && /[\s#]/.test(source[i + 2] ?? "");
    if (to) i++;
    if (c === '"') {
      while (++i < source.length && source[i] !== newline && source[i] !== '"') {
        if (source[i] === "\\") i++;
      }
    }
  }
  return false;
}

export const needsOpenings = (source: string, files?: Readonly<Record<string, string>>): boolean =>
  measured(source) || (!!files && Object.values(files).some(measured));

/** Return the page's URL for both workers, loading the reader only for a measured opening. */
export function openingsFor(
  source: string,
  files: Readonly<Record<string, string>> | undefined,
  load: () => Promise<string>,
) {
  if (!needsOpenings(source, files)) return;
  return openingUrl ?? load();
}
