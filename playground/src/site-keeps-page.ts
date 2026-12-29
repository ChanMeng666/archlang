/**
 * The page's load of the site keeps' reader (site-keeps-core.ts), the first time a source writes
 * `keep site` or a terrain: as libs.ts loads the bundled library modules for a source that may import. Page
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

/** The same chunk checks survey triangles. A number may touch the next field.
 * A comment or string can trigger a load, but only a parsed survey gets a notice. */
const writesTerrain = (source: string): boolean => /(?:\b|\d)terrain\b/.test(source);

let url: string | undefined;
let loading: Promise<string> | undefined;

/**
 * Where the compile job loads the reader from, for compiling `source`: undefined (synchronously, no
 * promise) for a source with no site keep or terrain; the URL itself once the chunk has loaded; else a promise
 * of it. The page has the reader from then on (`siteKeepsNow`, site-keeps.ts). A failed load is
 * forgotten, so the next call asks again; the caller compiles without the reader meanwhile, and the
 * core then reports each site keep as not checked.
 */
export function siteKeepsUrlFor(source: string): Promise<string> | string | undefined {
  // The same lazy reader certifies wall enclosures. Both words are on
  // one line, and the bundled libraries are checked for hidden requests.
  if (!writesSiteKeep(source) && !writesTerrain(source) && !/from\s+walls\s+at\b/.test(source)) return undefined;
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
