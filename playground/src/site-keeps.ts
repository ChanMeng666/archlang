/**
 * The reader of a plan's `keep site …` once it has loaded, for every compile and describe the
 * playground runs: `compile(source, opts, siteKeepsNow())`. The compiler and describe chunks carry
 * no reader (`src/site-keeps-path.ts`); a call handed none reports each site keep as not checked
 * (`unknown: ["not-loaded"]`, and `W_KEEP_VIOLATED` "was not checked" for one written `hard`),
 * never as holding. So a load that failed, or a call made before it settled, shows.
 *
 * No runtime import and no literal `import()`: the compile worker imports this module, and Vite's
 * wrapper round a literal dynamic import needs a document (lint-core.ts says more). The page loads
 * the reader's chunk with site-keeps-page.ts and hands it over with {@link adoptSiteKeeps}; the
 * worker loads the same file by the URL a request carries ({@link loadSiteKeeps}).
 */
type Reader = typeof import("./site-keeps-core.js").siteKeepReader;

/**
 * Where site-keeps-core.ts publishes the reader when it runs (its `SITE_KEEPS_KEY`): a module
 * loaded by URL is read there, not by its export names, which the bundler renames.
 */
const SITE_KEEPS_KEY = "__archlangSiteKeeps";

let reader: Reader | undefined;
let loading: Promise<Reader> | undefined;

/**
 * Whether `source` may hold a site keep: the words `keep site`. Every such statement has them, so
 * a source without them compiles the same with or without the reader; one where they are only in
 * a comment or a label loads the chunk for nothing and draws the same either way.
 */
export const writesSiteKeep = (source: string): boolean => /\bkeep\s+site\b/.test(source);

/** The reader, if it has loaded here; undefined until then. */
export const siteKeepsNow = (): Reader | undefined => reader;

/** The page's own load has the reader (site-keeps-page.ts). */
export function adoptSiteKeeps(loaded: Reader): void {
  reader = loaded;
}

/**
 * Load the reader (once) from its door's URL (site-keeps-core.ts `SITE_KEEPS_URL`), as
 * compile-worker.ts loads lint. Rejects on an unparseable or foreign URL, a failed import, or a
 * module that published no reader; a failed load is forgotten, so the next request asks again.
 */
export function loadSiteKeeps(url: string, base: string): Promise<Reader> {
  if (reader) return Promise.resolve(reader);
  loading ??= new Promise<string>((resolve) => {
    const target = new URL(url, base);
    // A comparison of URL origins, not a security boundary, as for lint: the URL has one producer,
    // site-keeps-core.ts's own `import.meta.url`, sent by the page that made the worker.
    if (target.origin !== new URL(base).origin) throw new Error("foreign origin");
    resolve(target.href);
  })
    .then((href) => import(/* @vite-ignore */ href))
    .then(() => {
      const published = (globalThis as Record<string, unknown>)[SITE_KEEPS_KEY];
      if (typeof published !== "function") throw new Error("no reader");
      reader = published as Reader;
      return reader;
    })
    .catch((err: unknown) => {
      loading = undefined;
      throw err;
    });
  return loading;
}
