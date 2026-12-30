/**
 * The page's load of the site keeps' reader (site-keeps-core.ts), the first time a source writes
 * `keep site`, terrain, a measured wall face, a room from walls or a roof window: as libs.ts loads the bundled library modules for a source that may import. Page
 * only: it holds a literal `import()`, which no worker may run (lint-core.ts says why). On the view
 * path, so it imports nothing the worker does: site-keeps.ts says why.
 */

/**
 * Whether `source` may hold a site keep: the words `keep` and `site`, anywhere. Every such
 * statement has both (the first may have a number written against it), whatever stands between them (a comment and a line break may), and neither
 * an `import` nor a component can bring one in (a keep in a component is refused where it is
 * written). These words elsewhere (any keep beside a `site` block) can also load the reader.
 */
export const writesSiteKeep = (source: string): boolean => /(?:\b|\d)keep\b/.test(source) && /\bsite\b/.test(source);

/** A wall face has a side and a body. Mask escaped quotes first so a # in a
 * label cannot hide a wall later on the same line. */
const writesGeometry = (source: string): boolean =>
  /(?:\b|\d)(?:terrain\b|roof_window\b|from\s+walls\s+at\b|face\s+(?:left|right)\s*\{)/.test(
    source.replace(/\\[\\"]/g, " ").replace(/"[^"\r\n]*"|#[^\r\n]*/g, " "),
  );

let url: string | undefined;
let loading: Promise<string> | undefined;

/**
 * Where the compile job loads the reader from, for compiling `source`: undefined (synchronously, no
 * promise) for a source with no site keep, terrain, face, room from walls or roof window; the URL itself once the chunk has loaded; else a promise
 * of it. The page has the reader from then on (`siteKeepsNow`, site-keeps.ts). A failed load is
 * forgotten, so the next call asks again; the caller compiles without the reader meanwhile, and the
 * core then reports each site keep as not checked.
 */
export function siteKeepsUrlFor(source: string): Promise<string> | string | undefined {
  // Resolve wall faces and room enclosures before hosting openings.
  if (!writesSiteKeep(source) && !writesGeometry(source)) return undefined;
  if (url !== undefined) return url;
  loading ??= import("./site-keeps-core.js").then(
    (m) => {
      url = m.SITE_KEEPS_URL;
      return url;
    },
    (err: unknown) => {
      loading = undefined;
      throw err;
    },
  );
  return loading;
}

/** A source can mention a jamb without measuring one. Only a call to the
 * synchronous stand-in can tell that a failed load prevented compilation. */
let opening: string | undefined;
export const openingUrlFor = () => import("./opening-core.js").then((m) => (opening = m.OPENING_URL));

// A # before the first quote comments out the rest of its line. Keep
// everything after a quote (including an inch mark or a colour), and on a
// line following an escaped newline, which can continue a string.
const mentionsJamb = (source: string) =>
  /(?:^|[\r\n])[^"#\r\n]*(?:"[^\r\n]*)?\bjamb\b/.test(source) || /\\[\r\n][^\r\n]*\bjamb\b/.test(source);
export const needsOpenings = (source: string, files?: Readonly<Record<string, string>>) =>
  mentionsJamb(source) || (!!files && Object.values(files).some(mentionsJamb));

/** The common page preflight. A synchronous answer needs no wait. */
export function openingsReady(source: string, files?: Readonly<Record<string, string>>) {
  if (needsOpenings(source, files)) return opening ?? openingUrlFor();
}
