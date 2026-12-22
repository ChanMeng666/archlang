// Which files of `docs/adr/` the docs site publishes as pages, in one place: sync-docs.mjs copies
// exactly these to `/adr/<name>` (and lists them in the ADR sidebar, index and sitemap dates), and
// the e2e fixtures sweep exactly these routes. sync-docs.mjs cannot be imported for it (importing
// it runs the whole sync), so the rule lives here and both read it.
import { readdirSync } from "node:fs";

/**
 * The ADR page files in `dir` (`docs/adr/`), sorted: every `.md` but the directory's own
 * `index.md`, whose place the generated `adr.md` index takes.
 *
 * @param {string} dir
 * @returns {string[]}
 */
export function adrFiles(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "index.md")
    .sort();
}
