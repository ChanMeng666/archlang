/**
 * The page's load of the site keeps' reader (site-keeps-core.ts), the first time a source writes
 * `keep site`: as libs.ts loads the bundled library modules for a source that may import. Page
 * only: it holds a literal `import()`, which no worker may run (lint-core.ts says why).
 */
import { adoptSiteKeeps, writesSiteKeep } from "./site-keeps.js";

let url: string | undefined;
let loading: Promise<string> | undefined;

/**
 * Where the compile job loads the reader from, for compiling `source`: undefined (synchronously, no
 * promise) for a source with no site keep; the URL itself once the chunk has loaded; else a promise
 * of it. The page has the reader from then on (`siteKeepsNow`, site-keeps.ts). A failed load is
 * forgotten, so the next call asks again; the caller compiles without the reader meanwhile, and the
 * core then reports each site keep as not checked.
 */
export function siteKeepsUrlFor(source: string): Promise<string> | string | undefined {
  if (!writesSiteKeep(source)) return undefined;
  if (url !== undefined) return url;
  loading ??= import("./site-keeps-core.js").then(
    (m) => {
      adoptSiteKeeps(m.siteKeepReader);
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
