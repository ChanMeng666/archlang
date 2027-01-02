// Copy the canonical repo docs into the VitePress site as page sources, and
// regenerate the example-gallery SVGs from examples/*.arch, so the site is always
// generated from the single source of truth (docs/*.md, examples/*.arch) and
// never drifts. Run automatically before `dev`/`build` via the npm scripts.
//
// REQUIRES the core to be built first (`npm run build` at the repo root) so the
// gallery can compile the examples through the published entry point. That is a hard
// requirement: a missing dist/ or a broken example EXITS 1 rather than warning and
// carrying on, because the alternative is a site that builds and deploys with an
// examples page whose every image 404s.
import { execFileSync, spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
// The README's permalink minter, reused rather than re-implemented: the `#z=` codec has
// three implementations already (playground/src/share-write.ts, this one, and ArchLive.vue's
// inline copy), welded by test/share-codec.test.ts. The home page's per-example links are
// a fourth CONSUMER of that encoder, never a fourth copy of it.
import { encodePlanHash, PLAYGROUND_ORIGIN } from "../scripts/gen-permalink.mjs";
import { planAt, shownPlan, WIDTHS } from "./.vitepress/theme/home-plan.js";
import { adrFiles } from "./adr-pages.mjs";
import { rewriteLinks } from "./link-rewrite.mjs";
import { siteMarkdown } from "./site-markdown.mjs";
import {
  HOME_3D_PLAN,
  MANIFEST,
  PAYLOAD,
  pageOrder,
  previewLines,
  sizeLabel,
  threeDAssets,
  VIEW3D_PARAM,
} from "./three-d.mjs";
import { DEMO_PICTURES, DEMOS, demosPage } from "./demos.mjs";
import { featuresPage, PICTURE_ROUTE as FEATURE_PICTURES } from "./features.mjs";
import { jobPictures, JOBS, PICTURE_ROUTE as JOB_PICTURE_ROUTE } from "./job-pictures.mjs";
import { insertFigures, PICTURE_ROUTE as PAGE_PICTURE_ROUTE, pagePictures } from "./page-pictures.mjs";
import { PICTURE_ROUTE, wordsPage } from "./words.mjs";
import { loadContributions } from "../scripts/contributions.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = join(here, "..");

// Stops the build at an outside contribution /extend cannot show: one with no sentence on what it
// lets a reader do. `gen:doors` writes the list into the page; this reads the same file, offline.
loadContributions();

/** Where an example's "Open in Playground" link points. */
const PLAYGROUND = PLAYGROUND_ORIGIN;

// ───────────────────────────────────────────────────────────────────────────────
// THE FOUR SOURCE TABLES. Everything this script writes is derived from these
// plus the contents of `examples/` and `docs/adr/` — nothing downstream is
// hand-listed twice (the `_headers` `.md` rules are generated from PAGES + SITE_PAGES). `scripts/smoke.mjs` and `test/docs-sync-list.test.ts` parse
// these same tables out of this file, so keep them literal, top-level, and in the
// uniform `["src", "dest"],` tuple shape those parsers expect.
// ───────────────────────────────────────────────────────────────────────────────

/**
 * Canonical repo doc → site page source. `page()` writes the bannered page AND the
 * raw, unbannered copy at `public/<dest>` (served verbatim at `/<dest>`).
 */
const PAGES = [
  ["docs/language-reference.md", "reference.md"],
  ["docs/showcase.md", "showcase.md"],
  ["docs/cli-reference.md", "cli.md"],
  ["docs/furniture.md", "furniture.md"],
  ["docs/analysis.md", "analysis.md"],
  ["docs/axonometric.md", "axonometric.md"],
  ["docs/intent.md", "intent.md"],
  ["docs/error-codes.md", "errors.md"],
  ["docs/import.md", "import.md"],
  ["docs/from-an-image.md", "from-an-image.md"],
  ["docs/recognition-to-plan-json.md", "recognition-to-plan-json.md"],
  ["docs/edit-one-room.md", "edit-one-room.md"],
  ["docs/common-mistakes.md", "common-mistakes.md"],
  ["docs/says-no.md", "says-no.md"],
  ["docs/passed-check.md", "passed-check.md"],
  ["docs/repair-a-room.md", "repair-a-room.md"],
  ["docs/whats-new.md", "whats-new.md"],
  ["docs/related-work.md", "related-work.md"],
  ["spec.llm.md", "spec.md"],
];

/**
 * The HAND-WRITTEN docs-site pages (tracked `docs-site/*.md`), each published as a raw
 * markdown copy at `public/<dest>` (`/<dest>`) by `siteMarkdown()` (`site-markdown.mjs`) — Vue
 * components and VitePress-only syntax replaced by their text fallback. Same tuple shape
 * as `PAGES` (`["src", "dest"]`, src relative to the repo root) so `scripts/smoke.mjs`
 * reads both. The `_headers` rule for every `.md` route is GENERATED from `PAGES` + this
 * table (`npm run gen:docs-headers`), and `test/docs-sync-list.test.ts` fails when a
 * tracked page is missing here — a page without a `.md` route cannot ship.
 */
const SITE_PAGES = [
  ["docs-site/index.md", "index.md"],
  ["docs-site/start.md", "start.md"],
  ["docs-site/guide.md", "guide.md"],
  ["docs-site/agents.md", "agents.md"],
  ["docs-site/examples.md", "examples.md"],
  ["docs-site/gallery.md", "gallery.md"],
  ["docs-site/relational.md", "relational.md"],
  ["docs-site/embed.md", "embed.md"],
  ["docs-site/privacy.md", "privacy.md"],
  ["docs-site/terms.md", "terms.md"],
  ["docs-site/floor-plans-as-code.md", "floor-plans-as-code.md"],
  ["docs-site/floor-plan-dsl.md", "floor-plan-dsl.md"],
  ["docs-site/mcp.md", "mcp.md"],
  ["docs-site/javascript.md", "javascript.md"],
  ["docs-site/extend.md", "extend.md"],
  ["docs-site/vs-mermaid.md", "vs-mermaid.md"],
  ["docs-site/floor-plan-tools-for-ai-agents.md", "floor-plan-tools-for-ai-agents.md"],
  ["docs-site/floor-plan-with-a-coding-agent.md", "floor-plan-with-a-coding-agent.md"],
  ["docs-site/text-to-dxf-floor-plan.md", "text-to-dxf-floor-plan.md"],
  ["docs-site/check-a-floor-plan.md", "check-a-floor-plan.md"],
  ["docs-site/3d.md", "3d.md"],
  ["docs-site/use-cases.md", "use-cases.md"],
  ["docs-site/words.md", "words.md"],
  ["docs-site/features.md", "features.md"],
  ["docs-site/vs-code.md", "vs-code.md"],
  ["docs-site/install.md", "install.md"],
];

/**
 * Repo-root artifacts copied byte-for-byte into `public/`, so a tool can fetch them
 * at the site root (all advertised in llms.txt): the llms.txt map + full-context
 * bundle (llms.txt hand-maintained, llms-full.txt from `npm run gen:llms`), the two
 * JSON schemas (`gen:plan-schema` / `gen:intent-schema`), the GBNF grammar
 * (`gen:gbnf`) and the hosted server's HTTP contract (`gen:mcp-http-contract`).
 */
const ROOT_COPIES = [
  ["llms.txt", "llms.txt"],
  ["llms-full.txt", "llms-full.txt"],
  ["schemas/plan.schema.json", "plan.schema.json"],
  ["schemas/intent.schema.json", "intent.schema.json"],
  ["grammars/archlang.gbnf", "archlang.gbnf"],
  ["packages/mcp-worker/http-contract.openapi.json", "mcp-http.openapi.json"],
];

/**
 * Examples deliberately kept OUT of the gallery, each with the reason it stays off.
 * The gallery itself is DERIVED (readdirSync minus this set), so a new
 * `examples/*.arch` ships to the site automatically — adding an example can no
 * longer be silently invisible here. An entry lands below only for a reason that
 * would survive review, never to quieten a build.
 */
const EXCLUDED_EXAMPLES = [
  // Resolves `import "lib/…"` through the World seam (file I/O). The gallery compiles
  // with the pure browser-safe `compile()` and no World, so it cannot render here.
  ["imports.arch", "needs the World seam to read examples/lib/*.arch"],
  // Imports its sibling museum-wing.arch as a whole-file component — same World-seam
  // dependency, so the composed building cannot compile in a live widget either.
  ["museum-wings.arch", "imports museum-wing.arch through the World seam"],
  // The component HALF of that pair: a wing drawn in local coordinates, published as a
  // component source rather than as a building in its own right.
  ["museum-wing.arch", "a component source, only meaningful as half of museum-wings"],
];

// VitePress publishes public/ verbatim at the site root. Create it up front so
// page() can also drop a raw-markdown copy of each generated page there.
const publicDir = join(here, "public");
mkdirSync(publicDir, { recursive: true });

/**
 * Copy a canonical doc into the site as a page source (with a "generated" banner),
 * AND publish the raw canonical markdown at `/<route>.md` (public/<dest>) so a tool
 * can fetch the plain source of any doc page by appending `.md` — the same
 * append-`.md` convention llms.txt advertises. The raw copy is the unbannered body,
 * i.e. exactly the repo's canonical markdown, so machines get clean text.
 */
function page(src, dest) {
  const body = readFileSync(join(repo, src), "utf8");
  const siteBody = withDemo(linkRewrite(body, src), dest);
  const banner = `> _This page is generated from [\`${src}\`](https://github.com/chanmeng666/archlang/blob/main/${src}) — edit it there._\n\n`;
  writeFileSync(join(here, dest), banner + siteBody);
  writeFileSync(join(publicDir, dest), body); // raw markdown at /<route>.md
  // eslint-disable-next-line no-console
  console.log(`  ${src} → ${dest}  (+ /${dest})`);
}

/**
 * The site page of a canonical doc with the demo that plays on it (demos.mjs, the demo whose `page`
 * is this route) under its opening paragraph, in the first screen. The site page only: the raw copy
 * at `/<route>.md` stays the canonical file byte for byte (docs-site/e2e/routes.spec.ts), and the
 * doc itself, which GitHub renders too, holds no component.
 */
function withDemo(body, dest) {
  const demo = DEMOS.find((d) => d.page === `/${dest.replace(/\.md$/, "")}`);
  if (!demo) return body;
  const h1 = /^# .+$/m.exec(body);
  const end = h1 ? body.indexOf("\n\n", h1.index + h1[0].length + 2) : -1;
  if (end < 0) throw new Error(`sync-docs: ${dest} has no H1 and opening paragraph to put its demo under`);
  return (
    `${body.slice(0, end + 2)}<SimDemo which="${demo.key}" />\n\n${body.slice(end + 2)}` +
    '\n<script setup>\nimport SimDemo from "./.vitepress/theme/components/SimDemo.vue";\n</script>\n'
  );
}

/** The site copy of a canonical doc: repo-relative links rewritten to site routes (link-rewrite.mjs). */
function linkRewrite(body, src) {
  return rewriteLinks(body, src, {
    pages: [...PAGES, ...SITE_PAGES],
    rootCopies: ROOT_COPIES,
    playground: PLAYGROUND,
    sourceOf: (p) => {
      try {
        return readFileSync(join(repo, p), "utf8");
      } catch {
        return null;
      }
    },
    kindOf: (p) => {
      try {
        return statSync(join(repo, p)).isDirectory() ? "dir" : "file";
      } catch {
        return null;
      }
    },
  });
}

console.log("syncing canonical docs into the site:");
for (const [src, dest] of PAGES) page(src, dest);

for (const [src, dest] of ROOT_COPIES) {
  copyFileSync(join(repo, src), join(publicDir, dest));
  console.log(`  ${src} → public/${dest}`);
}

// ADRs: copy each, plus build an index.
const adrSrc = join(repo, "docs/adr");
const adrDest = join(here, "adr");
mkdirSync(adrDest, { recursive: true });
const adrs = adrFiles(adrSrc);
for (const f of adrs)
  writeFileSync(join(adrDest, f), linkRewrite(readFileSync(join(adrSrc, f), "utf8"), `docs/adr/${f}`));
const adrEntries = adrs.map((f) => {
  const first = readFileSync(join(adrSrc, f), "utf8")
    .split("\n")
    .find((l) => l.startsWith("# "));
  // Strip the "ADR NNNN — " prefix: the sidebar is already an ordered ADR list.
  const title = (first ? first.replace(/^#\s*/, "") : f).replace(/^ADR\s*\d+\s*[—-]\s*/i, "");
  return { text: title, link: `/adr/${f.replace(/\.md$/, "")}` };
});
const index =
  "# Architecture Decision Records\n\nKey design decisions behind ArchLang, with their context and trade-offs.\n\n" +
  adrEntries.map((e) => `- [${e.text}](${e.link})`).join("\n") +
  "\n";
// The index is `adr.md`, not `adr/index.md`: the host serves either at `/adr` (it drops the
// trailing slash), but VitePress's sidebar `isActive` reads an `index.md` page as `/adr/`, which
// never matches the sidebar's `/adr` link, and a `/adr/` link renders an href that 307s. Delete
// the old location so a checkout synced before the move does not build the index twice.
writeFileSync(join(here, "adr.md"), index);
rmSync(join(adrDest, "index.md"), { force: true });
// Emit the ADR sidebar as data so .vitepress/config.ts never hand-lists them. The
// hand-written list had frozen at 0005 while docs/adr/ grew to 0014 — same rot as the
// stale CLI docs, same fix: derive it from the source of truth.
writeFileSync(
  join(here, ".vitepress", "theme", "adr-data.js"),
  "// GENERATED by sync-docs.mjs from docs/adr/*.md — do not edit.\n" +
    `export const ADRS = ${JSON.stringify(adrEntries, null, 2)};\n`,
);
console.log(`  ${adrs.length} ADRs → adr/  (+ .vitepress/theme/adr-data.js)`);

// ───────────────────────────────────────────────────────────────────────────────
// SITEMAP DATES for the pages this script GENERATES.
//
// VitePress dates each sitemap entry from the git history of the built page — and
// every page above is untracked build output, so `git log` on it returns nothing and
// the entry shipped with no <lastmod> at all. The honest date is the CANONICAL
// source's last commit, which only this script knows the mapping for. Write it as
// data; `.vitepress/config.ts` stamps it through `sitemap.transformItems`.
//
// A fabricated date would be worse than none (a build-time `new Date()` on unchanged
// content is noise search engines discount), so a file git cannot date is OMITTED,
// and any git failure at all — a shallow clone, no git, an export tarball — leaves
// the map empty rather than failing the docs build.
// ───────────────────────────────────────────────────────────────────────────────
const lastmod = {};
try {
  const commitDate = (src) =>
    execFileSync("git", ["log", "-1", "--format=%cI", "--", src], { cwd: repo, encoding: "utf8" }).trim();
  for (const [src, dest] of PAGES) {
    const iso = commitDate(src);
    if (iso) lastmod[`/${dest.replace(/\.md$/, "")}`] = iso;
  }
  for (const f of adrs) {
    const iso = commitDate(`docs/adr/${f}`);
    if (iso) lastmod[`/adr/${f.replace(/\.md$/, "")}`] = iso;
  }
  // The ADR index is generated from the directory, so it is as new as its newest ADR.
  const newestAdr = adrs
    .map((f) => lastmod[`/adr/${f.replace(/\.md$/, "")}`])
    .filter(Boolean)
    .sort()
    .pop();
  if (newestAdr) lastmod["/adr"] = newestAdr;
} catch (e) {
  console.warn(`  (no sitemap lastmod dates: ${e.message.split("\n")[0]})`);
}
writeFileSync(join(here, ".vitepress", "lastmod.json"), `${JSON.stringify(lastmod, null, 2)}\n`);
console.log(`  ${Object.keys(lastmod).length} sitemap lastmod dates → .vitepress/lastmod.json`);

// Example gallery: compile each example to SVG through the built core, and emit a
// data module with each example's *source* so the docs pages can seed live,
// editable `<ArchLive>` widgets from the same single source of truth.
const exDest = join(here, "public", "examples");
mkdirSync(exDest, { recursive: true });
// DERIVED, never hand-listed: every top-level `examples/*.arch` except the ones
// EXCLUDED_EXAMPLES names. The list used to be typed out here and froze — an example
// added to the repo shipped to npm, the spec and the README while staying invisible on
// the site, exactly the rot the ADR sidebar had before it started reading its directory.
//
// NB `two-storey` is a MULTI-STOREY plan: `compile().svg` (and therefore the gallery SVG
// and the live widget) is page 1 — the lowest level. The whole set is `compile().pages`.
const excluded = new Set(EXCLUDED_EXAMPLES.map(([f]) => f));
const examples = readdirSync(join(repo, "examples"))
  .filter((f) => f.endsWith(".arch") && statSync(join(repo, "examples", f)).isFile() && !excluded.has(f))
  .map((f) => f.replace(/\.arch$/, ""))
  .sort();
// The showcase set (showcase-redesign SR-D2, card SR2): `examples/showcase/*.arch`, read by the
// one listing the playground's builds share (`showcaseNames`, example-rows.mjs), theme variants
// included. Its plans join the gallery's sources, permalinks and drawings, keyed by basename like
// the top-level examples (the listing refuses a basename both sets hold). The home gallery's facts
// (EXAMPLE_FACTS) cover both sets (`published`), since card SR4 moved the home page onto the
// showcase; the proof line's count is `planCount` below. A plan with an import-free twin
// (`<name>.inline.arch`) publishes the twin's source, since every host of these sources
// compiles without a World (`standaloneFile`); the twin draws the same SVG.
const { showcaseNames, standaloneFile, readExampleRows, isVariant } = await import(
  "../playground/scripts/example-rows.mjs"
);
const showcase = showcaseNames(repo);
const exampleFiles = {};
for (const name of examples) exampleFiles[name] = `examples/${name}.arch`;
for (const name of showcase) exampleFiles[name] = standaloneFile(repo, name);
const published = [...examples, ...showcase];
// The home page's proof line counts PLANS, not files (card SR4c): the rows of EXAMPLE_ROWS
// (playground/src/examples.ts), the one table the playground's plan menu ("N example plans") and
// its static pages are built from. A theme variant of the drafting sheets (`drafting-sheets.mono`)
// is a file of the gallery, not a plan of its own. The build fails if the rows and the plans
// published here (every gallery source but the variants) are not the same set, so the site and the
// playground cannot state two numbers. test/docs-home-copy.test.ts holds the written line to this.
const planRows = readExampleRows(repo).map((r) => r.name);
const planCount = planRows.length;
{
  const plans = published.filter((n) => !isVariant(n));
  const off = [
    ...plans.filter((n) => !planRows.includes(n)).map((n) => `${n} is published but has no EXAMPLE_ROWS row`),
    ...planRows.filter((n) => !plans.includes(n)).map((n) => `EXAMPLE_ROWS names ${n}, which is not published`),
  ];
  if (off.length > 0) throw new Error(`sync-docs: the plan count's two sources disagree: ${off.join("; ")}`);
}
const sources = {};
for (const name of published) {
  sources[name] = readFileSync(join(repo, exampleFiles[name]), "utf8");
}
// Every example's playground permalink, minted at BUILD time. The home page's drawings
// are fixed source (unlike ArchLive's, which the reader edits), so their links can be
// plain `<a href>`s — middle-clickable, crawlable, no async click handler, nothing to
// encode in the browser. Keyed by the same names as sources, so a card can never link
// to a plan whose drawing it is not showing.
const links = {};
for (const name of published) links[name] = `${PLAYGROUND}/#z=${encodePlanHash(sources[name])}`;

// The live gallery needs the plan rows, not the sheet variants. Keep that module out of the common theme: a dynamic
// lookup on the full table would put every plan on every page, even with lazy hydration.
// Derive the small tables from the same consumer literals as site-markdown.mjs.
const themeDir = join(here, ".vitepress", "theme");
const generated = "// GENERATED by sync-docs.mjs from examples/ and examples/showcase/ — do not edit.\n";
const component = (file) => readFileSync(join(themeDir, file), "utf8");
const galleryPlans = [...component("HomeGallery.vue").matchAll(/\{ example: "([^"]+)", caption: "[^"]+" \}/g)].map(
  (m) => m[1],
);
const sheets = [...component("SheetGrid.vue").matchAll(/\bexample: "([^"]+)"/g)].map((m) => m[1]);
const guidePlans = [...readFileSync(join(here, "guide.md"), "utf8").matchAll(/EXAMPLES\["([^"]+)"\]/g)].map(
  (m) => m[1],
);
if (!guidePlans.length || !galleryPlans.length || !sheets.length) {
  throw new Error("sync-docs: cannot identify the examples used by the guide, gallery or sheets");
}
function subset(table, names) {
  return Object.fromEntries(
    names.map((name) => {
      if (!Object.hasOwn(table, name)) throw new Error(`sync-docs: unknown example ${name}`);
      return [name, table[name]];
    }),
  );
}
writeFileSync(
  join(themeDir, "examples-data.js"),
  generated +
    `export const EXAMPLES = ${JSON.stringify(subset(sources, guidePlans), null, 2)};\n\n` +
    `export const EXAMPLE_LINKS = ${JSON.stringify(subset(links, [...galleryPlans, ...sheets]), null, 2)};\n`,
);
// The page-local examples-sources.js follows the drawings and totals below.

// The 3D preview (public-surfaces card X6): the package's PS-D12 and limits lines and the plans
// gen:3d-assets wrote into public/3d/, each with its playground link opening on the 3D preview.
// The links are minted here like the examples' above, from the same source the drawing is.
const preview3d = previewLines(repo);
// In the /3d page's order (`pageOrder`): the home band's plan, the showcase, then the examples.
const assets3d = pageOrder(threeDAssets(repo)).map((a) => {
  if (!links[a.name]) throw new Error(`sync-docs: the 3D asset ${a.name} is not a gallery example`);
  return { ...a, link3d: `${links[a.name]}&${VIEW3D_PARAM}`, glbSize: sizeLabel(a.glb.bytes) };
});
if (!assets3d.some((a) => a.name === HOME_3D_PLAN && a.video)) {
  throw new Error(`sync-docs: the home band's plan ${HOME_3D_PLAN} has no 3D assets with a replay in ${MANIFEST}`);
}
// Each plan's picture on /3d is its drawing alone (card SR6.3), page 1 of a storeyed plan, which is
// the poster's storey only while that is storey 1 (the lowest).
for (const a of assets3d) {
  if (a.poster.storey !== null && a.poster.storey !== "1") {
    throw new Error(
      `sync-docs: ${a.name}'s poster shows storey ${a.poster.storey}, and /3d pictures its drawing's page 1 (the lowest storey)`,
    );
  }
}
// three-d-data.js is written below, once each plan's drawing is (`drawingOf`, HOME PAGE PROOFS).

// The playground's static example pages (`/examples/<name>.html`, one per EXAMPLE_ROWS row,
// written by playground/scripts/gen-static.mjs). The set is read by that generator's own parser
// of the table, never retyped here, so a docs card links a static page only when the playground
// publishes one. HomeGallery.vue and ThreeDPlans.vue link them as plain hrefs a crawler follows.
{
  const { readExampleRows, examplePageLinks } = await import("../playground/scripts/example-rows.mjs");
  const examplePages = examplePageLinks(readExampleRows(repo));
  for (const name of Object.keys(examplePages)) {
    if (!links[name]) throw new Error(`sync-docs: EXAMPLE_ROWS names ${name}, which is not a gallery example`);
  }
  writeFileSync(
    join(here, ".vitepress", "theme", "example-pages-data.js"),
    "// GENERATED by sync-docs.mjs from EXAMPLE_ROWS in playground/src/examples.ts — do not edit.\n" +
      "// The playground's static page of every example that has one, by examples/ basename.\n" +
      `export const EXAMPLE_PAGES = ${JSON.stringify(examplePages, null, 2)};\n`,
  );
  console.log(
    `  ${Object.keys(examplePages).length} static example page links → .vitepress/theme/example-pages-data.js`,
  );
}

// The gallery is a HARD requirement of the build, not a nice-to-have.
//
// This block used to `try { … } catch { console.warn("skipped") }` and carry on, so a
// missing `dist/` or a genuinely broken example produced a docs site with an intact
// examples page whose every <img> 404s — green build, silently broken deploy, and
// `scripts/smoke.mjs` only catches it AFTER the deploy is live. Every failure is now
// collected (so one run reports ALL the broken examples, not just the first) and the
// script exits 1.
/**
 * A STOREY's file name inside the gallery: `<stem>.L<level>.svg`.
 *
 * This is the CLI's own law — `levelTarget()` in `src/cli/io.ts`, which is what
 * `arch compile townhouse.arch` applies when it writes `townhouse.L1.svg` — restated
 * here because this is a plain `.mjs` build script and cannot import the TypeScript
 * CLI (`dist/cli.js` runs `main()` on import). A restatement rots, so it is PROVED
 * rather than trusted, twice: `test/docs-level-svgs.test.ts` extracts this very arrow
 * and asserts it agrees with `levelTarget()` across a spread of levels, and
 * `docs-site/e2e/routes.spec.ts` derives the routes it fetches from `levelTarget()`
 * itself. A level file on the site and a level file from the CLI cannot disagree.
 */
const levelSvgName = (name, level) => `${name}.L${level}.svg`;

// The gallery shows an external drawing until the editor is in reach. Keep its text in
// the document, including the spaces between wrapped label lines in separate tspans.
// Read text nodes of our compiler's SVG and undo xmlText's escaping for Vue interpolation.
function drawingText(svg) {
  return Array.from(svg.matchAll(/>([^<>]+)</g), (m) => m[1])
    .join("")
    .replace(/\s+/g, " ")
    .trim()
    .replaceAll("&quot;", '"')
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&amp;", "&");
}

const previews = {};
const failures = [];
let levelSvgCount = 0;
let compile = null;
let describe = null;
let lint = null;
let impact = null;
let applyLetOverride = null;
let diagnosticToJson = null;
let THEMES = null;
let EXPORT_FORMATS = null;
/** The rest of the core the /features page reads (features.mjs). */
let core = null;
try {
  core = await import(pathToFileURL(join(repo, "dist", "index.js")).href);
  ({ compile, describe, lint, impact, applyLetOverride, diagnosticToJson, THEMES, EXPORT_FORMATS } = core);
} catch (e) {
  failures.push(`cannot load the built core from dist/ — run \`npm run build\` at the repo root first (${e.message})`);
}
if (compile) {
  for (const name of published) {
    try {
      const { svg, diagnostics, pages } = compile(sources[name], { noCache: true });
      const errs = diagnostics.filter((d) => d.severity === "error");
      if (errs.length) {
        // A recovered parse error carries no `code` — don't print "[undefined]".
        const code = errs[0].code ? `[${errs[0].code}] ` : "";
        failures.push(`${exampleFiles[name]} does not compile: ${code}${errs[0].message}`);
        continue;
      }
      writeFileSync(join(exDest, `${name}.svg`), svg);
      if (!isVariant(name)) {
        const box = viewBoxOf(svg);
        if (!box) throw new Error("missing viewBox for the live preview");
        // Match ArchLive's trimmed editor text exactly, even for the no-script edit link.
        const source = sources[name].trim();
        previews[name] = {
          source,
          // Exact viewBox ratio even before the lazy image loads. Integer heights move the editor.
          aspectRatio: `auto ${box[2]} / ${box[3]}`,
          labels: drawingText(svg),
          href: `${PLAYGROUND}/#z=${encodePlanHash(source)}`,
        };
      }
      // The source beside its drawing, so `<arch-plan src="https://archlang.uk/examples/<name>.arch">`
      // (the /embed page) and any other fetcher can load a gallery plan by URL.
      writeFileSync(join(exDest, `${name}.arch`), sources[name]);
      // A multi-storey plan is one drawing PER STOREY, and `.svg` above is only page 1
      // (the lowest level) — so a page that wants to show a building's floors has
      // nothing to point at. `pages` is absent for a single-storey plan, so this is
      // append-only and picks a NEW multi-storey example up for free.
      for (const p of pages ?? []) {
        writeFileSync(join(exDest, levelSvgName(name, p.level)), p.svg);
        levelSvgCount++;
      }
    } catch (e) {
      failures.push(`${exampleFiles[name]} threw while compiling: ${e.message}`);
    }
  }
}
if (failures.length > 0) {
  console.error(`\nsync-docs FAILED — ${failures.length} example gallery problem(s):`);
  for (const f of failures) console.error(`  ✗ ${f}`);
  console.error(
    "\nThe docs site cannot be built without its example gallery: every /examples/<name>.svg\n" +
      "route and every live <ArchLive> widget is derived from these files. Fix the source (or\n" +
      "add it to EXCLUDED_EXAMPLES at the top of this file, with a reason) and re-run.\n",
  );
  process.exit(1);
}
console.log(
  `  ${published.length} example SVGs + sources (${showcase.length} showcase; + ${levelSvgCount} per-storey pages) → public/examples/`,
);

// ───────────────────────────────────────────────────────────────────────────────
// AGENT GALLERY (`/gallery`): plans written by AI agents from a one-paragraph brief.
//
// `docs/gallery/gallery.json` lists the entries in page order; beside it sit each
// entry's `<id>.brief.txt` (the brief, byte for byte) and `<id>.arch` (the plan as the
// agent delivered it, after one `arch finish` — never edited by hand; to replace one,
// run `arch finish` on the agent's file and copy the result). Those files are the ONE
// copy: this block compiles them into `public/gallery/` and into the data module
// `<AgentPlan>` renders from, and `test/agent-gallery.test.ts` reads the same files.
// They are not examples of the language, so they stay out of `examples/`.
//
// The drawings are PRE-RENDERED and loaded as lazy `<img>`s, not compiled in the
// reader's browser: inlined, the sheets are most of a megabyte of SVG markup in one
// HTML document, which a phone parses in full before the first one is on screen.
// ───────────────────────────────────────────────────────────────────────────────
const gallerySrc = join(repo, "docs", "gallery");
const galleryDest = join(publicDir, "gallery");
mkdirSync(galleryDest, { recursive: true });
const galleryFailures = [];
const gallery = [];
/** `width="420mm" height="297mm"` → the sheet's size, so an <img> reserves its box before it loads. */
const sheetSize = (svg) => {
  const m = /<svg[^>]*?\swidth="([\d.]+)mm"[^>]*?\sheight="([\d.]+)mm"/.exec(svg);
  return m ? { width: Number(m[1]), height: Number(m[2]) } : {};
};
for (const { id, title, model } of JSON.parse(readFileSync(join(gallerySrc, "gallery.json"), "utf8"))) {
  try {
    const source = readFileSync(join(gallerySrc, `${id}.arch`), "utf8");
    const brief = readFileSync(join(gallerySrc, `${id}.brief.txt`), "utf8").trim();
    const { svg, diagnostics, pages } = compile(source, { noCache: true });
    const errs = diagnostics.filter((d) => d.severity === "error");
    if (errs.length) {
      galleryFailures.push(`docs/gallery/${id}.arch does not compile: ${errs[0].message}`);
      continue;
    }
    // A multi-storey plan is one sheet per storey, named by the CLI's own law (above).
    const drawn = pages?.length
      ? pages.map((p) => ({ file: levelSvgName(id, p.level), level: p.level, svg: p.svg }))
      : [{ file: `${id}.svg`, level: null, svg }];
    // The `rendered` colour scheme of the same sheets: the core's own `compile()` with
    // `CompileOptions.theme` (what `arch compile --theme rendered` passes), never a restyle. The page
    // fetches these only when a reader presses the toggle, so a plain visit does not pay for them.
    const themed = compile(source, { noCache: true, theme: THEMES.rendered });
    const themedDrawn = themed.pages?.length ? themed.pages.map((p) => p.svg) : [themed.svg];
    if (themedDrawn.length !== drawn.length) {
      galleryFailures.push(
        `docs/gallery/${id}.arch: the rendered theme drew ${themedDrawn.length} sheets, the default ${drawn.length}`,
      );
      continue;
    }
    const sheets = [];
    for (const [i, d] of drawn.entries()) {
      writeFileSync(join(galleryDest, d.file), d.svg);
      const rendered = d.file.replace(/\.svg$/, ".rendered.svg");
      writeFileSync(join(galleryDest, rendered), themedDrawn[i]);
      sheets.push({ file: d.file, rendered, level: d.level, ...sheetSize(d.svg) });
    }
    if (sheets.some((s) => !s.width || !s.height)) {
      galleryFailures.push(
        `docs/gallery/${id}.arch compiled to a sheet with no mm size (\`arch finish\` adds \`paper\`)`,
      );
      continue;
    }
    copyFileSync(join(gallerySrc, `${id}.arch`), join(galleryDest, `${id}.arch`));
    gallery.push({ id, title, model, brief, source, sheets, link: `${PLAYGROUND}/#z=${encodePlanHash(source)}` });
  } catch (e) {
    galleryFailures.push(`docs/gallery/${id}: ${e.message}`);
  }
}
if (galleryFailures.length > 0) {
  console.error(`\nsync-docs FAILED — ${galleryFailures.length} agent gallery problem(s):`);
  for (const f of galleryFailures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
writeFileSync(
  join(here, ".vitepress", "theme", "gallery-data.js"),
  "// GENERATED by sync-docs.mjs from docs/gallery/ — do not edit.\n" +
    `export const GALLERY = ${JSON.stringify(gallery, null, 2)};\n`,
);
console.log(`  ${gallery.length} agent gallery plans → public/gallery/  (+ .vitepress/theme/gallery-data.js)`);

// ───────────────────────────────────────────────────────────────────────────────
// HOME PAGE PROOFS: the drawings and facts behind the three Why cards, the gallery's
// facts lines and the proof line's count. Every one is a compile, `describe()`, `lint()` or
// `impact()` run here on a file in the repo; the cards hold no figure of their own.
//
// HOME_PROOFS is the one hand-written part: WHICH file each card reads, and the one edit it
// makes to show a change. The three Why proofs read the showcase set (examples/showcase/, card
// SR4: the public surfaces show it, ruling SR-D2), and each edit is checked, so a card cannot
// claim what the compiler no longer says: the build fails if the edit stops doing what the card
// shows.
//
// The hero's plan is a file of its own, which a visitor changes on the page (home-plan.js). It is
// checked in every state the two controls can reach: no finding with the door, one without it.
// ───────────────────────────────────────────────────────────────────────────────
const HOME_PROOFS = {
  // The hero: the small plan, and the one finding it gives with its bedroom door taken out.
  hero: { file: "docs/lessons/jobs/home-plan.arch", code: "W_ROOM_DISCONNECTED" },
  // "Exact": areas and reachability, computed, on one plan; and its slider: the plan drawn at each
  // of `values` of one top-level `let` (the plan's own value among them), with `room`'s area read
  // by describe() at each. The flat grows to the east: the living room gets wider.
  exact: { example: "kit-of-parts", let: "W", values: [12300, 12600, 12900, 13200, 13500], room: "r_living" },
  // "Change one line, see what moved": one `let`, and the ids that must hold. One house fewer in
  // the terrace: the houses that stay keep their front doors.
  change: { example: "row-houses", let: "HOUSES", to: "4", lock: ["h1.d_front", "h2.d_front", "h3.d_front"] },
  // "It checks itself": the starter room with its window taken out.
  check: { example: "first-room", drop: "window on bedroom.right", code: "W_BEDROOM_NO_WINDOW" },
  // The plain words each Why demo shows a reader for the edit above, since a `let`'s name and a
  // line of source are the developer's words: what `exact.let` measures and its unit (the plan's
  // own comment on that line), what `change.let` counts, and the two states `check.drop` makes.
  words: {
    exact: { label: "Length of the flat", unit: "mm" },
    change: { noun: "houses" },
    check: { raised: "Without a window", cleared: "With a window" },
  },
};

const homeDest = join(publicDir, "home");
mkdirSync(homeDest, { recursive: true });
const homeFailures = [];
const home = {};
// The site's pictures of a whole plan beside something else are the plan's DRAWING ALONE,
// `compile(…, { drawingOnly: true })` (card SR4c): the walls, rooms, fixtures, labels and dimensions
// without the sheet round them. A card a few hundred pixels wide then shows the plan at a size it can
// be read; on the full A3 sheet half the card was title block and tables. The full sheet stays at
// `/examples/<name>.svg`, where the sheet is the point ("Plan and source", /examples). Written only
// for the plans pictured that way: the home page's, read from where it names them (the gallery's
// PLANS table in HomeGallery.vue, with the pattern homepage-links.spec.ts reads it with; the 3D
// band's plan HOME_3D_PLAN; the "Exact." card), and every plan of the /3d page (ASSETS_3D, card
// SR6.3), each beside its 3D preview like the 3D assets' own plan PNG (card SR2b). One file per plan
// (`drawingOf`), so the home band and /3d share theirs. The components read HOME_DRAWINGS and
// ASSETS_3D's `drawing`, so a picture can only be a drawing the build wrote.
const homeDrawings = {};
/** @type {Map<string, string>} */
const drawn = new Map();
/**
 * The route of `name`'s drawing alone, written under public/home/ on first use. A compile with an
 * error fails the build (`homeFailures`, below) as the full sheet's does above, so no picture is an
 * empty file.
 */
const drawingOf = (name) => {
  if (!drawn.has(name)) {
    const file = `${name}.drawing.svg`;
    const { svg, diagnostics } = compile(sources[name], { noCache: true, drawingOnly: true });
    const err = diagnostics.find((d) => d.severity === "error");
    if (err || !svg) {
      homeFailures.push(
        `${exampleFiles[name]}: its drawing alone does not compile: ${err ? `${err.code ? `[${err.code}] ` : ""}${err.message}` : "no SVG"}`,
      );
    } else writeFileSync(join(homeDest, file), svg);
    drawn.set(name, `/home/${file}`);
  }
  return /** @type {string} */ (drawn.get(name));
};
for (const name of new Set([...galleryPlans, HOME_3D_PLAN, HOME_PROOFS.exact.example])) {
  if (sources[name] === undefined) {
    homeFailures.push(`the home page shows ${name}, which is not a gallery example`);
    continue;
  }
  homeDrawings[name] = drawingOf(name);
}
{
  // The /3d page (ThreeDPlans.vue): each plan's drawing alone beside its 3D preview. Every asset is a
  // gallery example (checked where `assets3d` is built), so it has a source.
  const plans = assets3d.map((a) => ({ ...a, drawing: drawingOf(a.name) }));
  writeFileSync(
    join(here, ".vitepress", "theme", "three-d-data.js"),
    `// GENERATED by sync-docs.mjs from ${PAYLOAD} and ${MANIFEST} — do not edit.\n` +
      `export const PREVIEW = ${JSON.stringify(preview3d, null, 2)};\n\n` +
      `export const HOME_3D_PLAN = ${JSON.stringify(HOME_3D_PLAN)};\n\n` +
      "// `drawing`: the plan's drawing alone (`compile(…, { drawingOnly: true })`, card SR6.3).\n" +
      `export const ASSETS_3D = ${JSON.stringify(plans, null, 2)};\n`,
  );
  console.log(`  ${plans.length} plans' 3D preview + drawings → .vitepress/theme/three-d-data.js, public/home/`);
}
/** The `viewBox` of an SVG's root, as its four numbers as printed (strings). */
function viewBoxOf(svg) {
  const m = /<svg\b[^>]*?\sviewBox="([^"]+)"/.exec(svg);
  return m ? m[1].trim().split(/[\s,]+/) : null;
}
/** Three decimals at most, so a sum of two printed numbers prints no float noise. */
const vbNum = (v) => String(Math.round(v * 1000) / 1000);
/**
 * One window for several drawings of one plan: the union of their own boxes, as printed numbers
 * (strings), or null when one has no viewBox on its root.
 */
const unionWindow = (svgs) => {
  const boxes = svgs.map(viewBoxOf);
  if (boxes.some((b) => !b)) return null;
  const [first, ...rest] = boxes.map((b) => b.map(Number));
  let [x, y, x1, y1] = [first[0], first[1], first[0] + first[2], first[1] + first[3]];
  for (const b of rest) {
    x = Math.min(x, b[0]);
    y = Math.min(y, b[1]);
    x1 = Math.max(x1, b[0] + b[2]);
    y1 = Math.max(y1, b[1] + b[3]);
  }
  return [x, y, x1 - x, y1 - y].map(vbNum);
};
/**
 * `svg` framed on `window`: the root's viewBox, and the page's background rectangle (drawn over the
 * drawing's own box) stretched to the window, so the ground a smaller drawing leaves reads as page,
 * not as a strip past the page's edge. A frame, never an edit. `fail` hears of a drawing with no
 * page rectangle, which is returned as it is.
 */
const framedOn = (window, svg, fail) => {
  if (!window) return svg;
  const [x, y, w, h] = viewBoxOf(svg);
  const page = `<rect x="${x}" y="${y}" width="${w}" height="${h}" `;
  if (!svg.includes(page)) {
    fail();
    return svg;
  }
  return svg
    .replace(/<svg\b[^>]*>/, (root) => root.replace(/\sviewBox="[^"]*"/, ` viewBox="${window.join(" ")}"`))
    .replace(page, `<rect x="${window[0]}" y="${window[1]}" width="${window[2]}" height="${window[3]}" `);
};
{
  // Exact.
  const name = HOME_PROOFS.exact.example;
  const d = describe(sources[name]);
  const reach = new Map(d.access.rooms.map((r) => [r.id, r.reachable]));
  home.exact = {
    example: name,
    plan: d.plan,
    rooms: d.rooms.map((r) => ({
      label: r.label,
      area_m2: r.area_m2,
      net_area_m2: r.net_area_m2,
      reachable: reach.get(r.id) === true,
    })),
    floor_area_m2: d.totals.floor_area_m2,
    entrance: d.access.hasEntrance,
  };
  if (!home.exact.entrance || home.exact.rooms.some((r) => !r.reachable)) {
    homeFailures.push(`HOME_PROOFS.exact: ${exampleFiles[name]} is no longer reachable room by room`);
  }
  // The card's picture: the plan's drawing alone (HOME_DRAWINGS).
  home.exact.drawing = homeDrawings[name];

  // The slider: the plan's drawing alone at each value, all on one window (the union of their
  // boxes), so the scale never jumps between frames and what grew shows as grown. The reading
  // beside it is describe()'s, of the named room, at that value.
  const { let: knob, values, room } = HOME_PROOFS.exact;
  const fail = (why) => homeFailures.push(`HOME_PROOFS.exact: ${knob} on ${exampleFiles[name]}: ${why}`);
  const runs = [];
  for (const value of values.map(String)) {
    const set = applyLetOverride(sources[name], knob, value);
    if (!set.ok) {
      fail(`\`--set ${knob}=${value}\` is refused`);
      continue;
    }
    const { svg, diagnostics } = compile(set.source, { noCache: true, drawingOnly: true });
    const err = diagnostics.find((x) => x.severity === "error");
    const r = describe(set.source).rooms.find((x) => x.id === room);
    if (err || !svg) fail(`${value} does not compile${err ? ` (${err.code ?? err.message})` : ""}`);
    else if (!r) fail(`it has no room \`${room}\` at ${value}`);
    else runs.push({ value, own: set.before === value, svg, label: r.label, area_m2: r.area_m2, net: r.net_area_m2 });
  }
  const at = runs.findIndex((x) => x.own);
  if (runs.length === values.length) {
    // The page opens on the plan as it is written, and every step moves the room's area.
    if (at < 0) fail(`none of ${values.join(", ")} is the value the plan writes`);
    // Compare the string the page shows (WhyCards via facts-text areaText), not the raw net alone
    // (RM9.236 (4)): a step that moves axis but not net must still fail when the UI string is unchanged.
    const shown = (x) => (x.net !== undefined && x.net !== null ? `${x.net} m² (net)` : `${x.area_m2} m² (centreline)`);
    if (runs.some((x, i) => i > 0 && shown(x) === shown(runs[i - 1])))
      fail(`a step leaves ${room}'s shown area text, the figure on the page, as it was`);
    const window = unionWindow(runs.map((x) => x.svg));
    if (!window) fail("a drawing has no viewBox on its root to frame");
    home.exact.knob = { let: knob, ...HOME_PROOFS.words.exact, room: runs[0].label, at };
    home.exact.frames = runs.map((x) => {
      const file = `${name}.${knob}-${x.value}.svg`;
      writeFileSync(
        join(homeDest, file),
        framedOn(window, x.svg, () => fail("a drawing has no page rectangle")),
      );
      return { value: x.value, drawing: `/home/${file}`, area_m2: x.area_m2, net_area_m2: x.net };
    });
  }
}
{
  // Change one line.
  const { example, let: name, to, lock } = HOME_PROOFS.change;
  const set = applyLetOverride(sources[example], name, to);
  if (!set.ok) {
    homeFailures.push(`HOME_PROOFS.change: \`--set ${name}=${to}\` is refused on ${exampleFiles[example]}`);
  } else {
    // Both pictures are the drawing alone (card SR4c), framed on one window: the union of the two
    // drawings' own boxes (`unionWindow`, `framedOn`). So the pair is at one scale, and what moved
    // shows as moved, not as a drawing grown to fill its card.
    const before = compile(sources[example], { noCache: true, drawingOnly: true });
    const after = compile(set.source, { noCache: true, drawingOnly: true });
    const report = impact(sources[example], set.source, { lock });
    const window = unionWindow([before.svg, after.svg]);
    if (!window) {
      homeFailures.push(`HOME_PROOFS.change: the drawing of ${example} has no viewBox on its root to frame`);
    }
    const framed = (svg) =>
      framedOn(window, svg, () =>
        homeFailures.push(`HOME_PROOFS.change: the drawing of ${example} has no page rectangle over its box`),
      );
    // The `let`'s expression as written names the file: kept to characters a URL path takes as is.
    const beforeFile = `${example}.${name}-${set.before.replace(/[^A-Za-z0-9.-]/g, "_")}.svg`;
    const file = `${example}.${name}-${to}.svg`;
    writeFileSync(join(homeDest, beforeFile), framed(before.svg));
    writeFileSync(join(homeDest, file), framed(after.svg));
    home.change = {
      example,
      let: name,
      from: set.before,
      to: set.after,
      before: `/home/${beforeFile}`,
      after: `/home/${file}`,
      changed: report.changed.length,
      held: report.held.length,
      lock,
      lockOk: report.lock?.ok === true,
      // What the `let` counts, so the switch reads "5 houses" / "4 houses" (HOME_PROOFS.words).
      noun: HOME_PROOFS.words.change.noun,
    };
    if (after.errors.length || !home.change.lockOk || home.change.changed === 0) {
      homeFailures.push(
        `HOME_PROOFS.change: ${name}=${to} on ${example} no longer moves some elements and holds ${lock.join(",")}`,
      );
    }
  }
}
{
  // It checks itself: without the line the code is raised, with it (the example as it is) it is not.
  const { example: id, drop, code } = HOME_PROOFS.check;
  const source = sources[id].replace(/\r\n/g, "\n");
  const lines = source.split("\n");
  const variant = lines.filter((l) => !l.trimStart().startsWith(drop)).join("\n");
  const raised = lint(variant).find((x) => x.code === code);
  const cleared = !lint(source).some((x) => x.code === code);
  if (lines.length - variant.split("\n").length !== 1 || !raised || !cleared) {
    homeFailures.push(
      `HOME_PROOFS.check: dropping \`${drop}\` from ${exampleFiles[id]} no longer raises ${code} alone`,
    );
  } else {
    // The flagged element is found by the diagnostic's own span, through the compiler's opt-in
    // source annotation (ADR 0007). The drawing is the compiler's; the highlight is the SITE's:
    // a style rule this script adds on the element the compiler already labels, never a shape.
    // Redline hexes as in style.css.
    // The drawing alone (card SR4c): the frame below shows the plan, so the sheet round it
    // (the title block, the tables) is not sent only to sit outside the window.
    const svg = compile(variant, { noCache: true, annotate: true, drawingOnly: true }).svg;
    const at = `${raised.span.start}:${raised.span.end}`;
    const mark =
      `<style>polygon[data-span="${at}"][data-arch-primary]{fill:#f6d7d3;stroke:#c2362b;stroke-width:80}` +
      `text[data-span="${at}"]{fill:#b3261e}</style>`;
    if (!svg.includes(`data-span="${at}"`)) {
      homeFailures.push(`HOME_PROOFS.check: the compiled drawing has no element at the span of ${code}`);
    }
    // Both drawings are framed on the plan rather than the whole sheet, so the mark reads at a
    // card's size: the same window for both, from the rooms' own floor polygons plus a margin
    // for the walls, the door swings and the dimension chains. A frame, never an edit.
    const pts = describe(source).rooms.flatMap((r) => r.floor_polygon);
    const [x0, y0] = [Math.min(...pts.map((p) => p.x)), Math.min(...pts.map((p) => p.y))];
    const [x1, y1] = [Math.max(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.y))];
    const M = 1500;
    // The root tag only: a sheet carries width/height in mm, a drawing alone carries a viewBox alone.
    const frame = (s) =>
      s.replace(/<svg\b[^>]*>/, (root) => {
        const [w, h] = [x1 - x0 + 2 * M, y1 - y0 + 2 * M];
        return root
          .replace(/\s(width|height)="[^"]*"/g, "")
          .replace(/\sviewBox="[^"]*"/, ` viewBox="${x0 - M} ${y0 - M} ${w} ${h}"`);
      });
    const framedRaised = frame(svg);
    const framedCleared = frame(compile(source, { noCache: true, drawingOnly: true }).svg);
    if (framedRaised === svg || !framedCleared.includes(`viewBox="${x0 - M} ${y0 - M} `)) {
      homeFailures.push("HOME_PROOFS.check: the compiled SVG's root no longer carries width, height and viewBox");
    }
    const file = `${id}.${code}.raised.svg`;
    writeFileSync(join(homeDest, file), framedRaised.replace(/(<svg[^>]*>)/, `$1${mark}`));
    writeFileSync(join(homeDest, `${id}.${code}.cleared.svg`), framedCleared);
    home.check = {
      example: id,
      drop,
      code,
      message: raised.message,
      // The catalogued fix line, as `archlang lint --json` prints it.
      fix: diagnosticToJson(variant, raised).fix ?? null,
      raised: `/home/${file}`,
      cleared: `/home/${id}.${code}.cleared.svg`,
      // The two states in plain words (HOME_PROOFS.words): the plan without `drop`, and as it is.
      words: HOME_PROOFS.words.check,
    };
  }
}
{
  const { file, code } = HOME_PROOFS.hero;
  const id = file.slice(file.lastIndexOf("/") + 1, -".arch".length);
  // LF, as every other source this script reads.
  const source = readFileSync(join(repo, file), "utf8").replace(/\r\n/g, "\n");
  // What lint() says without the door, and where. The page shows it as it is, so that no page of the
  // site ships the linter for it: hence it has to be the same finding at every width.
  const shown = shownPlan(source);
  const findingAt = (width) => {
    const d = lint(planAt(shown, { width, door: false }))[0];
    return d?.span && { message: d.message, span: { start: d.span.start, end: d.span.end } };
  };
  const finding = findingAt(WIDTHS[0]);
  for (const width of WIDTHS) {
    if (!finding || JSON.stringify(findingAt(width)) !== JSON.stringify(finding)) {
      homeFailures.push(`HOME_PROOFS.hero: ${file} says something else without its door when ${width} wide`);
    }
    for (const door of [true, false]) {
      const text = planAt(shown, { width, door });
      // Every diagnostic, so a compile warning counts as well as an error.
      const compiled = compile(text, { noCache: true }).diagnostics.map((d) => d.code);
      const found = [...compiled, ...lint(text).map((d) => d.code)].join(", ");
      if (found !== (door ? "" : code)) {
        homeFailures.push(
          `HOME_PROOFS.hero: ${file}, ${width} wide, ${door ? "with" : "without"} its door: found "${found}"`,
        );
      }
    }
  }
  home.hero = { id, file, source, finding, link: `${PLAYGROUND}/#z=${encodePlanHash(source)}` };
}
if (homeFailures.length > 0) {
  console.error(`\nsync-docs FAILED — ${homeFailures.length} home page proof problem(s):`);
  for (const f of homeFailures) console.error(`  ✗ ${f}`);
  process.exit(1);
}
// Rooms and floor area of every gallery plan, the showcase set's included (the home gallery shows
// it since card SR4), for the home gallery's facts lines.
const exampleFacts = {};
for (const name of published) {
  const t = describe(sources[name]).totals;
  // Net when describe() has it (the playground's rule, playground/src/facts-line.js `areaText`).
  exampleFacts[name] = { rooms: t.rooms, floor_area_m2: t.floor_area_m2, net_floor_area_m2: t.net_floor_area_m2 };
  if (previews[name]) previews[name].totals = { ...exampleFacts[name], doors: t.doors, windows: t.windows };
}
// The static document already carries the drawing text and compressed edit links.
// Keep them out of both page modules (including the one VitePress prefetches).
const galleryPreviews = subset(previews, planRows);
// Only an in-site visit needs the separate text. Use a hashed module so it
// always describes the same build as the page, even across deployments.
const labels = Object.fromEntries(planRows.map((name) => [name, galleryPreviews[name].labels]));
writeFileSync(join(themeDir, "examples-labels.js"), generated + `export default ${JSON.stringify(labels)};\n`);
const clientPreviews = JSON.stringify(galleryPreviews, (key, value) =>
  key === "href" || key === "labels" ? undefined : value,
);
writeFileSync(
  join(themeDir, "examples-sources.js"),
  generated + `export const EXAMPLES = import.meta.env.SSR ? ${JSON.stringify(galleryPreviews)} : ${clientPreviews};\n`,
);
console.log(`  ${planCount} example sources and previews for /examples`);
writeFileSync(
  join(here, ".vitepress", "theme", "home-data.js"),
  "// GENERATED by sync-docs.mjs (HOME_PROOFS) from examples/, examples/showcase/ and docs/gallery/ — do not edit.\n" +
    `export const HOME = ${JSON.stringify(home, null, 2)};\n\n` +
    "// How many example plans this build compiled into the site (the rows of EXAMPLE_ROWS, which the\n" +
    "// playground's menu counts too; a theme variant is not a plan): the proof line's N.\n" +
    `export const EXAMPLE_COUNT = ${planCount};\n\n` +
    `export const EXAMPLE_FACTS = ${JSON.stringify(exampleFacts, null, 2)};\n\n` +
    "// The drawing alone (`compile(…, { drawingOnly: true })`) of each plan the home page pictures.\n" +
    "/** @type {Record<string, string>} */\n" +
    `export const HOME_DRAWINGS = ${JSON.stringify(homeDrawings, null, 2)};\n`,
);
console.log("  3 home page proofs → public/home/  (+ .vitepress/theme/home-data.js)");

// THE /words PAGE: ten words, each with one picture of the same small house and one sentence
// (words.mjs, which finds what each picture emphasises in the compiled drawing and fails when it
// cannot). The pictures go to public/word-pictures/, cleared first so a renamed card leaves no stale
// file; the cards go to the theme's data module, which only the page's own component imports.
let words;
try {
  words = wordsPage(repo, { compile, describe, lint, EXPORT_FORMATS });
} catch (e) {
  console.error(`\nsync-docs FAILED — the /words page: ${e.message}`);
  process.exit(1);
}
{
  const dest = join(publicDir, PICTURE_ROUTE.slice(1));
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const [file, svg] of Object.entries(words.files)) writeFileSync(join(dest, file), svg);
  writeFileSync(
    join(themeDir, "words-data.js"),
    `// GENERATED by sync-docs.mjs from ${words.plan} and docs-site/words.mjs — do not edit.\n` +
      `export const WORDS_PAGE = ${JSON.stringify({ plan: words.plan, cards: words.cards }, null, 2)};\n`,
  );
  console.log(
    `  ${words.cards.length} words, ${Object.keys(words.files).length} pictures → public${PICTURE_ROUTE}/  (+ .vitepress/theme/words-data.js)`,
  );
}

// THE /features PAGE: every feature one tile, with the pictures the compiler draws of plans in the
// repo, one sentence and one link (features.mjs, which fails when a tile cannot show what it
// claims). The pictures go to public/feature-pictures/, cleared first so a renamed tile leaves no
// stale file; the tiles go to the theme's data module, which only the page's own component imports.
let features;
try {
  features = featuresPage(repo, core);
} catch (e) {
  console.error(`\nsync-docs FAILED — the /features page: ${e.message}`);
  process.exit(1);
}
{
  const dest = join(publicDir, FEATURE_PICTURES.slice(1));
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const [file, svg] of Object.entries(features.files)) writeFileSync(join(dest, file), svg);
  writeFileSync(
    join(themeDir, "features-data.js"),
    "// GENERATED by sync-docs.mjs from docs-site/features.mjs — do not edit.\n" +
      `export const FEATURES_PAGE = ${JSON.stringify({ cards: features.cards }, null, 2)};\n`,
  );
  console.log(
    `  ${features.cards.length} feature tiles, ${Object.keys(features.files).length} pictures → public${FEATURE_PICTURES}/  (+ .vitepress/theme/features-data.js)`,
  );
}

// THE SIMULATED DEMOS (card RM9.244): a chat, a code editor and the command line, and the still from
// a picture (demos.mjs, which runs the real tools and fails when the script no longer holds). The
// command line is the built `dist/cli.js` itself, run in a fresh folder. The pictures go to
// public/demo-pictures/, cleared first; the demos go to the theme's data module, which only the
// component that draws them (components/SimDemo.vue) imports.
let demos;
try {
  const cli = join(repo, "dist", "cli.js");
  const run = async (argv, cwd) => {
    // A generous limit for a slow CI runner; each command takes well under a second here.
    const r = spawnSync(process.execPath, [cli, ...argv], { cwd, encoding: "utf8", timeout: 60_000 });
    const failure = r.error ? r.error.message : r.signal ? `stopped by ${r.signal}` : undefined;
    return { status: r.status, stdout: r.stdout ?? "", stderr: r.stderr ?? "", ...(failure ? { failure } : {}) };
  };
  demos = await demosPage(repo, core, run);
} catch (e) {
  console.error(`\nsync-docs FAILED — the demos: ${e.message}`);
  process.exit(1);
}
{
  const dest = join(publicDir, DEMO_PICTURES.slice(1));
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const [file, svg] of Object.entries(demos.files)) writeFileSync(join(dest, file), svg);
  writeFileSync(
    join(themeDir, "demos-data.js"),
    "// GENERATED by sync-docs.mjs from docs-site/demos.mjs — do not edit.\n" +
      `export const DEMOS_PAGE = ${JSON.stringify({ demos: demos.demos }, null, 2)};\n`,
  );
  console.log(
    `  ${Object.keys(demos.demos).length} demos, ${Object.keys(demos.files).length} pictures → public${DEMO_PICTURES}/  (+ .vitepress/theme/demos-data.js)`,
  );
}

// THE FIVE JOBS' PICTURES (job-pictures.mjs): one before-and-after drawing per job of
// site-shared/jobs.json, side by side and stacked. They go to public/job-pictures/, cleared first so a
// renamed job leaves no stale file. A surface reads the addresses, sizes and alt texts from jobs.json.
{
  let jobs;
  try {
    jobs = jobPictures(repo, core, JSON.parse(readFileSync(join(repo, JOBS), "utf8")));
  } catch (e) {
    console.error(`\nsync-docs FAILED — the jobs' pictures: ${e.message}`);
    process.exit(1);
  }
  const dest = join(publicDir, JOB_PICTURE_ROUTE.slice(1));
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  for (const [file, svg] of Object.entries(jobs.files)) writeFileSync(join(dest, file), svg);
  console.log(`  ${Object.keys(jobs.files).length} job pictures → public${JOB_PICTURE_ROUTE}/`);
}

// PICTURES ON THE CONTENT PAGES (page-pictures.mjs, card RM9.245): a figure goes into the SITE copy
// of a canonical doc written above (its raw /<route>.md copy keeps the canonical bytes), or, on a
// hand-written page, where the page writes <PagePictures id="…" />. The pictures go to
// public/page-pictures/, cleared first so a renamed figure leaves no stale file.
let figures;
try {
  figures = pagePictures(repo, core, features);
  const byPage = new Map();
  for (const f of figures.figures) byPage.set(f.page, [...(byPage.get(f.page) ?? []), f]);
  for (const [src, list] of byPage) {
    const row = [...PAGES, ...SITE_PAGES].find(([s]) => s === src);
    if (!row) throw new Error(`${src} is not a page this script publishes`);
    if (PAGES.includes(row)) {
      const file = join(here, row[1]);
      writeFileSync(file, insertFigures(readFileSync(file, "utf8"), list, src));
    } else
      for (const f of list) {
        const tag = `<PagePictures id="${f.id}" />`;
        if (!f.component || readFileSync(join(repo, src), "utf8").split(tag).length !== 2)
          throw new Error(`${src} must write ${tag} once, on a line of its own`);
      }
  }
} catch (e) {
  console.error(`\nsync-docs FAILED — the pictures on the content pages: ${e.message}`);
  process.exit(1);
}
{
  const dest = join(publicDir, PAGE_PICTURE_ROUTE.slice(1));
  rmSync(dest, { recursive: true, force: true });
  for (const [file, svg] of Object.entries(figures.files)) {
    mkdirSync(dirname(join(dest, file)), { recursive: true });
    writeFileSync(join(dest, file), svg);
  }
  // Only the figures a hand-written page places itself: their component reads this module.
  const placed = Object.fromEntries(figures.figures.filter((f) => f.component).map((f) => [f.id, f.html]));
  writeFileSync(
    join(themeDir, "page-pictures-data.js"),
    "// GENERATED by sync-docs.mjs from docs-site/page-pictures.mjs — do not edit.\n" +
      `export const PAGE_PICTURES = ${JSON.stringify(placed, null, 2)};\n`,
  );
  console.log(
    `  ${figures.figures.length} figures on ${new Set(figures.figures.map((f) => f.page)).size} pages, ${Object.keys(figures.files).length} pictures → public${PAGE_PICTURE_ROUTE}/  (+ .vitepress/theme/page-pictures-data.js)`,
  );
}

// The hand-written pages' raw markdown at /<route>.md. Last, because it needs the built core (the
// home page's 3D links are minted from their sources, the agent gallery's sheet names come from
// `compile().pages`), the home hero chosen above and the /words and /features cards; the transform
// lives in site-markdown.mjs.
for (const [src, dest] of SITE_PAGES) {
  const md = siteMarkdown(src, {
    repo,
    compile,
    lint,
    encodePlanHash,
    levelSvgName,
    playground: PLAYGROUND,
    exampleCount: planCount,
    hero: home.hero,
    words,
    features,
    demos,
    pagePictures: figures,
  });
  writeFileSync(join(publicDir, dest), md);
  console.log(`  ${src} → public/${dest}  (+ /${dest})`);
}
