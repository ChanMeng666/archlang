/**
 * What measures a plan's site keeps and terrain (the core's `siteKeepReader`), behind a door of its own:
 * no compile, describe or embed carries it (`src/site-keeps-path.ts`), so the page loads this
 * chunk the first time a source writes `keep site` or a terrain (site-keeps-page.ts), and the compile job
 * (compile-worker.ts) imports the same file by its own URL, `SITE_KEEPS_URL`, which the page
 * sends with every request for such a source.
 *
 * By URL in the worker, not `import("./site-keeps-core.js")`, for lint-core.ts's reason: Vite
 * wraps every literal dynamic import in its preload helper, which reads `document`. And read from
 * `globalThis[SITE_KEEPS_KEY]` there, not from its exports, which the bundler renames;
 * site-keeps.ts spells the same key (playground/test/site-keeps.test.ts holds the two together).
 * Read from the build entry itself (`archlang/site-keeps-path`, vite.config.js).
 */
import { siteKeepReader } from "archlang/site-keeps-path";

export { siteKeepReader } from "archlang/site-keeps-path";

/** Where this module publishes the reader for a module that loads it by URL (the compile worker). */
export const SITE_KEEPS_KEY = "__archlangSiteKeeps";
(globalThis as Record<string, unknown>)[SITE_KEEPS_KEY] = siteKeepReader;

/** This module's own URL: the compile worker imports the reader from it. */
export const SITE_KEEPS_URL = import.meta.url;
