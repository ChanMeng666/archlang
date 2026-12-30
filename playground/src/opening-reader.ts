/** Synchronous calls in the playground build. Only opening-core imports the real
 * entry. Never turn an absent reader into a measurement or a source diagnostic. */
import { lex } from "./compiler.js";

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

/** Only a parsed "to jamb" uses measureOpening, with or without "from face".
 * Look across comments and lines, ignoring names, strings and comments. A keep
 * can name a measured opening on another storey or in a library component. */
function measured(source: string): boolean {
  if (!source.includes("jamb")) return false;
  const { tokens } = lex(source);
  return tokens.some(
    (t, i) =>
      t.type === "ident" && t.value === "jamb" && tokens[i - 1]?.type === "ident" && tokens[i - 1]?.value === "to",
  );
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
