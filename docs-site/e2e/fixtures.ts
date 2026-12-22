/**
 * Shared fixtures + helpers for the docs-site E2E specs.
 *
 * NOTE for vitest: nothing under `docs-site/e2e/` is a unit test. The root vitest
 * `include` is `test/ ** /*.test.ts` (plus `playground/test/`), which matches neither this
 * file nor the `*.spec.ts` siblings — the suites never collide.
 *
 * The route lists below are DERIVED from `docs-site/sync-docs.mjs`, never retyped: adding
 * a doc page or an example extends this suite the day it lands. `scripts/smoke.mjs` and
 * `test/docs-sync-list.test.ts` parse the same three literal tables out of that file, which
 * is why they are declared in a uniform `["src", "dest"],` shape.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, type Page } from "@playwright/test";
// The compiler and the CLI's own per-storey naming law, both imported rather than
// re-implemented: the storey routes below are exactly what `arch compile` would write,
// so a drift between the site's file names and the CLI's fails as a 404 here.
import { levelTarget } from "../../src/cli/io.js";
import {
  compile,
  describe,
  EXPORT_FORMATS,
  extractArchBlocks,
  lint,
  parse,
  REL_DIRS,
  repair,
  THEMES,
} from "../../src/index.js";
import { adrFiles } from "../adr-pages.mjs";
import { DEMOS } from "../demos.mjs";
import { featuresPage } from "../features.mjs";

/** Repo root, from this file (`docs-site/e2e/`). */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

const SYNC = join(ROOT, "docs-site", "sync-docs.mjs");
const syncSrc = readFileSync(SYNC, "utf8");

/** Read one of sync-docs' literal `["src", "dest"],` tuple tables. */
function tupleTable(name: string): Array<[string, string]> {
  const block = new RegExp(`const ${name} = \\[([\\s\\S]*?)\\n\\];`).exec(syncSrc);
  if (!block) throw new Error(`could not find \`const ${name} = [ … ];\` in ${SYNC} — has its shape changed?`);
  const rows = [...block[1]!.matchAll(/\["([^"]+)",\s*"([^"]*)"\]/g)].map((m) => [m[1]!, m[2]!] as [string, string]);
  if (rows.length === 0) throw new Error(`\`${name}\` in ${SYNC} parsed to zero rows`);
  return rows;
}

/** `{ route, source }` for every raw-markdown copy the site publishes at `/<route>`. */
export const PAGE_ROUTES: ReadonlyArray<{ route: string; source: string }> = tupleTable("PAGES").map(([src, dest]) => ({
  route: `/${dest}`,
  source: src,
}));

/**
 * `{ route, source }` for the raw-markdown copy of every HAND-WRITTEN page (SITE_PAGES): the
 * body is a text rendering of the page, not the repo file verbatim, so unlike PAGE_ROUTES it
 * has no canonical bytes to compare with.
 */
export const SITE_PAGE_ROUTES: ReadonlyArray<{ route: string; source: string }> = tupleTable("SITE_PAGES").map(
  ([src, dest]) => ({ route: `/${dest}`, source: src }),
);

/**
 * Every HTML page sync-docs publishes, as `{ route, source }`: each PAGES and SITE_PAGES page, the
 * ADR index (generated, so `source` is null) and each ADR (`adrFiles`, the function sync-docs
 * itself calls to choose them) — the routes the sitemap lists.
 */
export const DOC_PAGES: ReadonlyArray<{ route: string; source: string | null }> = [
  ...[...PAGE_ROUTES, ...SITE_PAGE_ROUTES].map(({ route, source }) => ({
    route: route.replace(/(index)?\.md$/, ""),
    source,
  })),
  { route: "/adr", source: null },
  ...adrFiles(join(ROOT, "docs", "adr")).map((f) => ({
    route: `/adr/${f.replace(/\.md$/, "")}`,
    source: `docs/adr/${f}`,
  })),
];

/** How many rows `table` declares in sync-docs.mjs, counted line by line (a second reading of the table). */
export function tableRowCount(table: string): number {
  const block = new RegExp(`const ${table} = \\[([\\s\\S]*?)\\n\\];`).exec(syncSrc);
  return (block?.[1] ?? "").split("\n").filter((l) => /^\s*\["/.test(l)).length;
}

/** The home hero as sync-docs.mjs chose and emitted it (HOME_PROOFS.hero, with its fallbacks). */
export interface HomeHero {
  id: string;
  model: string | null;
  brief: string | null;
  source: string;
  link: string;
}

/**
 * `HOME.hero` out of the GENERATED `docs-site/.vitepress/theme/home-data.js` that the built site
 * was made from. The hero shows an agent-gallery pair, and the gallery is not pinned corpus, so the
 * suite compares the page with what the build emitted, never with the gallery's own files.
 */
export function homeHero(): HomeHero {
  return homeData<{ hero: HomeHero }>().hero;
}

/**
 * Wait until Vue has taken over the server-rendered page. A control pressed before that does
 * nothing (a button) or is reset when the app mounts (a range input), and an assertion that already
 * holds on the server's HTML does not wait for it.
 */
export async function hydrated(page: Page): Promise<void> {
  await page.waitForFunction(
    () => !!(document.getElementById("app") as (HTMLElement & { __vue_app__?: unknown }) | null)?.__vue_app__,
  );
}

/**
 * The whole `HOME` out of the GENERATED `docs-site/.vitepress/theme/home-data.js` (HOME_PROOFS in
 * sync-docs.mjs): what the Why cards' demos show, so a spec checks the page against the build.
 */
export function homeData<T>(): T {
  const file = join(ROOT, "docs-site", ".vitepress", "theme", "home-data.js");
  const m = /export const HOME = (\{[\s\S]*?\n\});\n/.exec(readFileSync(file, "utf8"));
  if (!m) throw new Error(`could not find \`export const HOME = { … };\` in ${file} — run the docs build first`);
  return JSON.parse(m[1]!) as T;
}

/**
 * The 3D preview's lines and plans, read the way sync-docs.mjs reads them (the package's constants
 * and `docs-site/public/3d/manifest.json`), so a spec checks the page against the same source.
 */
export { HOME_3D_PLAN, pageOrder, previewLines, threeDAssets, VIEW3D_PARAM } from "../three-d.mjs";

/**
 * The /words page's words, sentences and alt texts, in its order, and the route its pictures are
 * served under, as sync-docs.mjs reads them (`docs-site/words.mjs`).
 */
export { PICTURE_ROUTE, WORDS } from "../words.mjs";

/**
 * The /features page's tiles, in its order, and the route its pictures are served under
 * (`docs-site/features.mjs`).
 */
export { FEATURES, PICTURE_ROUTE as FEATURE_PICTURES } from "../features.mjs";

/** A /features tile as the page shows it: what `featuresPage()` derives, not the hand-written table. */
export type FeatureCard = {
  key: string;
  title: string;
  sentence: string;
  link: { href: string; text: string };
  pictures: Array<{ src: string; alt: string; caption?: string }>;
  /** A demo tile's demo (card RM9.244, `docs-site/demos.mjs`), which it plays in place of its pictures. */
  demo?: string;
};
/**
 * Every page a simulated demo is embedded on, and which demo: the `<SimDemo which="…" />` tags in the
 * site's page sources (the hand-written pages, and the canonical docs' site copies sync-docs writes),
 * plus each demo's own page from `docs-site/demos.mjs`, so a page that writes the tag is covered; one that puts a demo on it
 * another way (a /features tile) is not.
 */
export const DEMO_PAGES: ReadonlyArray<{ route: string; key: string }> = (() => {
  const dir = join(ROOT, "docs-site");
  const found = readdirSync(dir)
    .filter((f) => f.endsWith(".md"))
    .flatMap((f) =>
      [...readFileSync(join(dir, f), "utf8").matchAll(/<SimDemo which="([a-z]+)" \/>/g)].map((m) => ({
        route: f === "index.md" ? "/" : `/${f.slice(0, -".md".length)}`,
        key: m[1]!,
      })),
    );
  const own = (DEMOS as Array<{ key: string; page: string }>).map((d) => ({ route: d.page, key: d.key }));
  const seen = new Set<string>();
  return [...own, ...found].filter((p) => !seen.has(`${p.route} ${p.key}`) && seen.add(`${p.route} ${p.key}`));
})();
let featureCardsMemo: FeatureCard[] | undefined;
/**
 * The /features tiles as sync-docs.mjs derives them for the page (`featuresPage()` on this checkout's
 * `src/`, as test/docs-features.test.ts runs it): every alt text filled in, the templated ones too
 * (the facts tile's room count, each theme's name). Derived on first use, once per worker, so the
 * specs that do not read it do not pay for it.
 */
export function featureCards(): FeatureCard[] {
  featureCardsMemo ??= (featuresPage as unknown as (repo: string, core: object) => { cards: FeatureCard[] })(ROOT, {
    compile,
    describe,
    lint,
    parse,
    repair,
    extractArchBlocks,
    EXPORT_FORMATS,
    THEMES,
    REL_DIRS,
  }).cards;
  return featureCardsMemo;
}

/**
 * The playground's static example pages, read the way sync-docs.mjs reads them: `EXAMPLE_ROWS`
 * through the parser gen-static.mjs builds those pages with, and the URL each page is served at.
 */
export { examplePageUrl, readExampleRows, standaloneFile } from "../../playground/scripts/example-rows.mjs";

/** The repo-root artifacts copied verbatim into `public/`, as site routes. */
export const ROOT_COPY_ROUTES: readonly string[] = tupleTable("ROOT_COPIES").map(([, dest]) => `/${dest}`);

/** The gallery, derived exactly as sync-docs derives it: examples/*.arch minus the excluded. */
export const GALLERY_EXAMPLES: readonly string[] = (() => {
  const excluded = new Set(tupleTable("EXCLUDED_EXAMPLES").map(([file]) => file));
  const dir = join(ROOT, "examples");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".arch") && statSync(join(dir, f)).isFile() && !excluded.has(f))
    .map((f) => f.replace(/\.arch$/, ""))
    .sort();
})();

/**
 * Every PER-STOREY gallery route: `/examples/<name>.L<level>.svg`, one per page of every
 * multi-storey example, as site routes.
 *
 * DERIVED all the way down, which is the point. Which examples are multi-storey comes from
 * `compile()` (a plan has pages or it does not — no `level` regex, no hand list), and the
 * file name comes from `levelTarget()`, the same function `arch compile` uses to name the
 * files it writes. So this list is "what the CLI would have written", and the spec that
 * fetches it fails if `sync-docs.mjs` writes anything else. A new multi-storey example is
 * covered the day it lands.
 *
 * Lazy: it compiles the whole gallery, and only one spec needs it.
 */
export function galleryLevelSvgRoutes(): string[] {
  const routes: string[] = [];
  for (const name of GALLERY_EXAMPLES) {
    const src = readFileSync(join(ROOT, "examples", `${name}.arch`), "utf8").replace(/\r\n/g, "\n");
    const { pages } = compile(src, { noCache: true });
    for (const p of pages ?? []) routes.push(`/${levelTarget(`examples/${name}.svg`, p.level)}`);
  }
  return routes;
}

/** Read a repo file, normalised to LF so a CRLF checkout can't fail a byte comparison. */
export const readRepoFile = (repoRelPath: string): string =>
  readFileSync(join(ROOT, repoRelPath), "utf8").replace(/\r\n/g, "\n");

/** The first ATX heading in some markdown — the human-legible "is this the right doc?" probe. */
export function firstHeading(markdown: string): string {
  const line = markdown.split("\n").find((l) => l.startsWith("# "));
  if (!line) throw new Error("markdown has no top-level `# ` heading");
  return line;
}

/**
 * The "generated from" banner `page()` prepends to the SITE page source. The RAW copy must
 * NOT carry it — machines get the canonical bytes, not a decorated variant — so this string
 * is the marker the route spec asserts is absent.
 */
export const BANNER_MARKER = "> _This page is generated from";

/** A plan whose only interesting feature is a label — the v-html escaping probe's carrier. */
export const labelledPlan = (label: string): string =>
  [
    'plan "E2E" {',
    "  units mm",
    "  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
    `  room id=main at (0,0) size 6000x4000 label ${JSON.stringify(label)}`,
    "}",
  ].join("\n");

/** A second plan, a different size, used to prove a re-render actually happened. */
export const RESIZED_PLAN = labelledPlan("Main").replace(/6000/g, "9000");

/**
 * Replace an ArchLive's whole source AND wait for the recompile to land.
 *
 * `v-model` on the textarea updates on `input`, and `svg` is a plain computed over
 * `compile()`, so the new drawing is synchronous once Vue flushes — but `fill()` returns
 * before that flush. Callers must await a visible consequence; `waitForSvgChange` below is
 * the general one.
 */
export async function setArchLiveSource(page: Page, index: number, src: string): Promise<void> {
  await page.locator(".archlive-editor textarea").nth(index).fill(src);
}

/** The current inline SVG markup of the nth ArchLive preview ("" when it is showing an error). */
export async function archLiveSvg(page: Page, index: number): Promise<string> {
  const svg = page.locator(".archlive-preview .archlive-svg svg").nth(index);
  return (await svg.count()) === 0 ? "" : ((await svg.innerHTML()) ?? "");
}

/** Wait until the nth ArchLive's rendered SVG differs from `before`. */
export async function waitForSvgChange(page: Page, index: number, before: string): Promise<string> {
  await expect.poll(() => archLiveSvg(page, index), { timeout: 10_000 }).not.toBe(before);
  return archLiveSvg(page, index);
}

/** Collector for console errors + page errors over a page's lifetime. */
export interface PageProblems {
  consoleErrors: string[];
  pageErrors: string[];
  dialogs: string[];
}

/** Start recording console/page problems and auto-dismissed dialogs. Attach BEFORE navigating. */
export function watchForProblems(page: Page): PageProblems {
  const problems: PageProblems = { consoleErrors: [], pageErrors: [], dialogs: [] };
  page.on("console", (msg) => {
    if (msg.type() === "error") problems.consoleErrors.push(msg.text());
  });
  page.on("pageerror", (err) => problems.pageErrors.push(String(err)));
  // Playwright auto-dismisses dialogs when no handler is attached, which would hide an
  // `alert()` fired by injected markup — the exact thing the escaping probe looks for.
  page.on("dialog", async (d) => {
    problems.dialogs.push(`${d.type()}: ${d.message()}`);
    await d.dismiss();
  });
  return problems;
}
