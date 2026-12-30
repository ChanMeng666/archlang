/**
 * The reader of a plan's `keep site …` once it has loaded, for every compile and describe the
 * playground runs: `compile(source, opts, siteKeepsNow())`. The compiler and describe chunks carry
 * no reader (`src/site-keeps-path.ts`); a call handed none reports each site keep as not checked
 * (`unknown: ["not-loaded"]`, and `W_KEEP_VIOLATED` "was not checked" for one written `hard`),
 * never as holding. So a load that failed, or a call made before it settled, shows.
 *
 * No runtime import and no literal `import()`: the compile worker imports this module, and Vite's
 * wrapper round a literal dynamic import needs a document (lint-core.ts says more). The page loads
 * the reader's chunk with site-keeps-page.ts, the compile job the same file by the URL a request
 * carries (compile-worker.ts `loadSiteKeeps`, as it loads lint and describe); on both sides the chunk publishes the reader when it runs.
 *
 * Nothing on the page's view path may import this module: the bundler would put it in a view-path
 * chunk, which needs a document, and the worker would import that chunk and fail
 * (e2e/preview3d.spec.ts, "startup chunks"). What the view path needs is in site-keeps-page.ts.
 */
import type { PlanNode } from "archlang";

export type SiteKeepReader = typeof import("./site-keeps-core.js").siteKeepReader;

/**
 * Where site-keeps-core.ts publishes the reader when it runs (its `SITE_KEEPS_KEY`): a module
 * loaded by URL is read there, not by its export names, which the bundler renames.
 */
export const SITE_KEEPS_KEY = "__archlangSiteKeeps";

/** How long a compile waits for the reader's chunk before it runs without it (milliseconds). */
export const SITE_KEEPS_WAIT_MS = 4000;

/**
 * `load`, settled within {@link SITE_KEEPS_WAIT_MS}: its value, or undefined once it has failed or
 * the time is up. A chunk that never arrives must not hold the drawing back: the compile then runs
 * without the reader and the core says of each site keep that it was not checked.
 */
export const soon = <T>(load: Promise<T>, ms = SITE_KEEPS_WAIT_MS): Promise<T | undefined> =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    const done = (v?: T) => {
      clearTimeout(timer);
      resolve(v);
    };
    load.then(done, () => done());
  });

/** Use the same notice in the worker, the embed and the prompt exporter. */
export function uncheckedNotice(terrain: boolean, windows?: boolean): string {
  const joins = windows ? "Roof window joins were not checked. " : "";
  const survey = terrain ? "Terrain checks did not load. " : "";
  return joins + survey + "Reload the page to try again.";
}

/** Only a parsed survey needs a warning when the site chunk failed or timed out. */
export const terrainUnchecked = (ast: PlanNode | null | undefined, reader: SiteKeepReader | undefined): boolean =>
  !reader && !!(ast?.site ?? ast?.siteWithoutStreet)?.terrain;

/** The reader, if its chunk has run here; undefined until then. */
export const siteKeepsNow = (): SiteKeepReader | undefined => {
  const published = (globalThis as Record<string, unknown>)[SITE_KEEPS_KEY];
  return typeof published === "function" ? (published as SiteKeepReader) : undefined;
};
