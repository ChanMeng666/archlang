/**
 * The docs site's MACHINE CONTRACT, checked against the built site before it ships.
 *
 * `llms.txt` tells agents that every doc page is fetchable as raw markdown by appending
 * `.md`, that the Plan/intent JSON schemas live at the site root, and that the GBNF grammar
 * is one GET away. That contract is implemented entirely by `sync-docs.mjs` dropping files
 * into `public/` plus VitePress's `srcExclude` keeping them out of page routing — a
 * one-character mistake in either silently turns a raw `/reference.md` into an HTML 404
 * page, and the site still builds, still deploys, still looks perfect to a human.
 *
 * `scripts/smoke.mjs` checks the same routes, but only AFTER a deploy is live. This runs
 * against `vitepress preview` in CI, so the breakage never reaches production.
 *
 * Every route list here is DERIVED from sync-docs.mjs (see fixtures.ts) — adding a page or
 * an example extends this suite automatically.
 *
 * TAG `@prod` — WHOLE FILE (one tag per describe, so a describe added later must opt in
 * explicitly). `.github/workflows/nightly.yml` re-runs the tagged subset against the LIVE
 * https://archlang.uk (`E2E_BASE_URL` + `--grep @prod`). Everything here is a plain GET or a
 * navigation, which is why the whole file qualifies — and against production it buys one
 * thing more than it does in CI: the byte-equality cases below compare the DEPLOYED bytes
 * against the LOCAL checkout of `main`, so a docs deploy that silently went stale (a failed
 * build, a rolled-back deployment, a `public/` copy that never re-synced) fails here. That
 * staleness probe is the point, not an accident — do not relax those assertions to make a
 * red night green.
 */
import { expect, test } from "@playwright/test";
import {
  BANNER_MARKER,
  DEMO_PAGES,
  FEATURE_PICTURES,
  FEATURES,
  featureCards,
  firstHeading,
  GALLERY_EXAMPLES,
  galleryLevelSvgRoutes,
  hydrated,
  PAGE_ROUTES,
  PICTURE_ROUTE,
  readRepoFile,
  ROOT_COPY_ROUTES,
  SITE_PAGE_ROUTES,
  tableRowCount,
  WORDS,
} from "./fixtures.js";

test.describe("the homepage renders", { tag: "@prod" }, () => {
  test("/ serves HTML carrying the category line", async ({ page }) => {
    const res = await page.goto("/");
    expect(res?.status()).toBe(200);
    // The line under the h1 that names the category, pinned by test/docs-home-copy.test.ts, which
    // makes it a stable "we got the real homepage, not a fallback" marker. The same marker
    // scripts/smoke.mjs uses against production.
    await expect(page.getByText("A declarative language for floor plans.")).toBeVisible();
  });
});

/**
 * HEAD METADATA — the half of the SEO surface that only exists in the BUILT html.
 *
 * `test/docs-page-meta.test.ts` gates the PAGE_META table itself (coverage, length,
 * killed claims); nothing there proves the table actually reaches a page. The wiring
 * between them is three VitePress hooks — `transformPageData`, `transformHead` and
 * `sitemap.transformItems` — and a hook that silently returns nothing produces a site
 * that builds, deploys and looks perfect while every page shares one description
 * again. These cases read the rendered head.
 *
 * The canonical href is an absolute PRODUCTION URL by construction, so the assertion
 * is identical against `vitepress preview` in CI and against the live site at night.
 */
test.describe("head metadata", { tag: "@prod" }, () => {
  const ORIGIN = "https://archlang.uk";

  for (const route of ["/", "/reference", "/errors"]) {
    test(`${route} carries one canonical, a description and parseable JSON-LD`, async ({ page }) => {
      const res = await page.goto(route);
      expect(res?.status()).toBe(200);

      const canonical = page.locator('link[rel="canonical"]');
      // Two canonicals are the same as none — a search engine discards the signal.
      await expect(canonical).toHaveCount(1);
      expect(await canonical.getAttribute("href")).toBe(ORIGIN + route);

      const ogUrl = page.locator('meta[property="og:url"]');
      await expect(ogUrl).toHaveCount(1);
      expect(await ogUrl.getAttribute("content")).toBe(ORIGIN + route);

      for (const selector of ['meta[name="description"]', 'meta[property="og:description"]']) {
        const meta = page.locator(selector);
        await expect(meta, `${route} must carry exactly one ${selector}`).toHaveCount(1);
        expect((await meta.getAttribute("content"))?.length ?? 0).toBeGreaterThan(60);
      }

      const ld = page.locator('script[type="application/ld+json"]');
      await expect(ld).toHaveCount(1);
      const parsed = JSON.parse((await ld.textContent()) ?? "");
      expect(parsed["@context"]).toBe("https://schema.org");
      expect(Array.isArray(parsed["@graph"])).toBe(true);
    });
  }

  test("the description actually differs per page", async ({ page }) => {
    // The defect this whole surface exists to fix: one description for 34 routes.
    const read = async (route: string) => {
      await page.goto(route);
      return page.locator('meta[property="og:description"]').getAttribute("content");
    };
    const home = await read("/");
    const reference = await read("/reference");
    const errors = await read("/errors");
    expect(home).toBeTruthy();
    expect(new Set([home, reference, errors]).size, "these three pages share a description").toBe(3);
  });

  test("/robots.txt allows the answer engines and names the sitemap", async ({ request }) => {
    const body = await (await request.get("/robots.txt")).text();
    expect(body).toContain("Sitemap: https://archlang.uk/sitemap.xml");
    expect(body).toContain("OAI-SearchBot");
  });

  test("/sitemap.xml lists every page route", async ({ request }) => {
    const res = await request.get("/sitemap.xml");
    expect(res.status()).toBe(200);
    const body = await res.text();
    expect(body).toContain("<urlset");
    // Derived: every raw-markdown route has a page route beside it.
    for (const { route } of PAGE_ROUTES) {
      const pageRoute = route.replace(/\.md$/, "");
      expect(body, `${pageRoute} is missing from the sitemap`).toContain(`<loc>https://archlang.uk${pageRoute}</loc>`);
    }
    // The generated pages are untracked build output, so VitePress cannot date them
    // from git — sync-docs.mjs writes their canonical source's commit date instead.
    expect(body, "no <lastmod> at all means the lastmod.json writer stopped working").toContain("<lastmod>");
  });
});

test.describe("machine-readable root artifacts", { tag: "@prod" }, () => {
  test("every ROOT_COPIES route is served and non-empty", async ({ request }) => {
    // Derived, so /llms.txt, /llms-full.txt, both schemas and the grammar are all covered
    // — and so is anything added to that table later.
    expect(ROOT_COPY_ROUTES.length).toBeGreaterThanOrEqual(5);
    for (const route of ROOT_COPY_ROUTES) {
      const res = await request.get(route);
      expect(res.status(), `${route} must be served`).toBe(200);
      expect((await res.text()).trim().length, `${route} must not be empty`).toBeGreaterThan(0);
    }
  });

  test("/llms-full.txt is the generated bundle, not an SPA fallback", async ({ request }) => {
    const body = await (await request.get("/llms-full.txt")).text();
    // The heading scripts/gen-llms-full.ts emits. An HTML 404 page would also be "non-empty".
    expect(body).toContain("# ArchLang — full agent context");
    expect(body).not.toContain("<!DOCTYPE html>");
  });

  test("/plan.schema.json parses and its $id points at the canonical host", async ({ request }) => {
    const schema = JSON.parse(await (await request.get("/plan.schema.json")).text());
    expect(String(schema.$id)).toContain("archlang.uk");
    expect(schema.$schema).toBeTruthy();
  });

  test("/intent.schema.json parses", async ({ request }) => {
    const schema = JSON.parse(await (await request.get("/intent.schema.json")).text());
    expect(schema.$schema).toBeTruthy();
    expect(String(schema.$id)).toContain("archlang.uk");
  });

  test("/mcp-http.openapi.json parses as the OpenAPI 3.1 contract", async ({ request }) => {
    const contract = JSON.parse(await (await request.get("/mcp-http.openapi.json")).text());
    expect(contract.openapi).toBe("3.1.0");
    expect(Object.keys(contract.paths)).toContain("/check");
  });

  test("/archlang.gbnf is a grammar, not a page", async ({ request }) => {
    const body = await (await request.get("/archlang.gbnf")).text();
    // `.gbnf` is an extension VitePress does not know, so it is the one route most likely to
    // be mistaken for a page route (config.ts has to allow-list it in `ignoreDeadLinks`).
    // The grammar's own root rule proves we got the file.
    expect(body).toContain("root ::=");
    expect(body).not.toContain("<!DOCTYPE html>");
  });
});

test.describe("the raw /<page>.md copies serve the canonical markdown", { tag: "@prod" }, () => {
  test("there are as many routes as sync-docs publishes pages", () => {
    // Counted from the PAGES table's own rows (a line-by-line reading, independent of the
    // parser that built PAGE_ROUTES) — never a literal that a new page would have to chase.
    expect(PAGE_ROUTES.length).toBe(tableRowCount("PAGES"));
    expect(SITE_PAGE_ROUTES.length).toBe(tableRowCount("SITE_PAGES"));
  });

  for (const { route, source } of PAGE_ROUTES) {
    test(`${route} is ${source}, verbatim`, async ({ request }) => {
      const res = await request.get(route);
      expect(res.status()).toBe(200);
      // A VitePress page 404 would come back as text/html; the raw copy must not.
      expect(res.headers()["content-type"] ?? "").toContain("markdown");
      const body = (await res.text()).replace(/\r\n/g, "\n");
      const canonical = readRepoFile(source);
      expect(body.trim().length).toBeGreaterThan(0);
      // The raw copy is the UNBANNERED body: machines get the repo's canonical bytes, not a
      // decorated variant. (The bannered copy is the SITE PAGE at `/<route>`, without `.md`.)
      expect(body, `${route} must not carry page()'s "generated from" banner`).not.toContain(BANNER_MARKER);
      // A readable first assertion — the heading names the doc, so a mix-up reads plainly…
      expect(firstHeading(body), `${route} is serving the wrong document`).toBe(firstHeading(canonical));
      // …and then the real contract: byte-for-byte the repo file.
      expect(body, `${route} is not a verbatim copy of ${source}`).toBe(canonical);
    });
  }
});

test.describe("the hand-written pages serve a raw /<page>.md copy", { tag: "@prod" }, () => {
  for (const { route, source } of SITE_PAGE_ROUTES) {
    test(`${route} is markdown rendered from ${source}`, async ({ request }) => {
      const res = await request.get(route);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"] ?? "").toContain("markdown");
      const body = (await res.text()).replace(/\r\n/g, "\n");
      expect(body.trim().length).toBeGreaterThan(200);
      expect(body.startsWith("# "), `${route} should open with its title`).toBe(true);
      // Component markup would be PROSE starting with a tag. Fenced code is code: /embed's HTML
      // examples legitimately open lines with `<`, the exemption test/site-markdown.test.ts makes.
      const prose = body.replace(/```[\s\S]*?```/g, "");
      expect(prose, `${route} still carries component markup`).not.toMatch(/^<[A-Za-z]/m);
    });
  }
});

/**
 * The 3D preview (card X6): the `/3d` page beside the `public/3d/` directory of the same name, and
 * every file `public/3d/manifest.json` lists, byte for byte the size the manifest records.
 * Against production this is a staleness probe too: a deploy that missed a regenerated asset fails.
 */
test.describe("the 3D preview's page and assets", { tag: "@prod" }, () => {
  test("/3d is its page, not the asset directory or a 404", async ({ page }) => {
    const res = await page.goto("/3d");
    expect(res?.status()).toBe(200);
    expect(res?.headers()["content-type"] ?? "").toContain("text/html");
    await expect(page.locator("h1")).toHaveText(firstHeading(readRepoFile("docs-site/3d.md")).slice(2));
  });

  test("/sitemap.xml lists /3d", async ({ request }) => {
    expect(await (await request.get("/sitemap.xml")).text()).toContain("<loc>https://archlang.uk/3d</loc>");
  });

  test("every file the manifest lists is served, at its recorded size", async ({ request }) => {
    const manifest = JSON.parse(readRepoFile("docs-site/public/3d/manifest.json")) as {
      assets: Array<{ files: Array<{ path: string; bytes: number }> }>;
    };
    const files = manifest.assets.flatMap((a) => a.files);
    expect(files.length).toBeGreaterThanOrEqual(24);
    for (const f of files) {
      const res = await request.get(`/3d/${f.path}`);
      expect(res.status(), f.path).toBe(200);
      expect(res.headers()["content-type"] ?? "", f.path).not.toContain("text/html");
      expect((await res.body()).length, f.path).toBe(f.bytes);
    }
    const res = await request.get("/3d/manifest.json");
    expect(res.status()).toBe(200);
  });
});

/**
 * The words in pictures (card RM9.235): every word of `docs-site/words.mjs` in its order, each with
 * one figure holding one served compiled picture and its alt text, and one sentence; and one link to
 * the page from the docs home's steps and one from /start's content. Navigates and reads only.
 */
test.describe("the words in pictures", { tag: "@prod" }, () => {
  test("/words shows each word with one picture and one sentence", async ({ page, request }) => {
    const res = await page.goto("/words");
    expect(res?.status()).toBe(200);
    await hydrated(page);
    await expect(page.locator("h1")).toHaveText(firstHeading(readRepoFile("docs-site/words.md")).slice(2));
    const cards = page.locator(".vp-doc ol.words > li.word");
    await expect(cards).toHaveCount(WORDS.length);
    for (const [i, w] of WORDS.entries()) {
      const card = cards.nth(i);
      await expect(card.locator("h2")).toHaveText(w.word);
      await expect(card.locator("figure")).toHaveCount(1);
      const img = card.locator("figure img");
      await expect(img).toHaveCount(1);
      await expect(img).toHaveAttribute("alt", w.alt);
      await expect(card.locator(".word__text")).toHaveText(w.sentence);
      const src = (await img.getAttribute("src")) ?? "";
      expect(src.startsWith(`${PICTURE_ROUTE}/`), `${w.key}: ${src}`).toBe(true);
      const picture = await request.get(src);
      expect(picture.ok(), src).toBe(true);
      expect(await picture.text(), `${src} is a drawing, not a page`).toMatch(/^<svg\b/);
    }
  });

  test("the docs home and /start each link to it once", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    await expect(page.locator(".how__words a[href='/words']")).toHaveCount(1);
    await page.goto("/start");
    await hydrated(page);
    await expect(page.locator(".vp-doc a[href='/words']")).toHaveCount(1);
  });
});

/**
 * What it can do, in pictures (card RM9.243): every tile of `docs-site/features.mjs` in its order,
 * its title, its sentence and its link, its first picture served at `/feature-pictures/<key>.svg`
 * (a URL other pages may link to) and every picture of the tile served; every tile's link opens a
 * page that has the anchor it names; and one link to the page from the docs home's steps and one
 * from /start's content. Navigates and reads only.
 */
test.describe("what it can do, in pictures", { tag: "@prod" }, () => {
  test("/features shows each tile with its pictures, its sentence and its link", async ({ page, request }) => {
    const res = await page.goto("/features");
    expect(res?.status()).toBe(200);
    await hydrated(page);
    await expect(page.locator("h1")).toHaveText(firstHeading(readRepoFile("docs-site/features.md")).slice(2));
    const tiles = page.locator(".vp-doc ol.features > li.feature");
    // The tiles as the page derives them (every alt filled in), in the table's order.
    const cards = featureCards();
    expect(cards.map((c) => c.key)).toEqual(FEATURES.map((f) => f.key));
    await expect(tiles).toHaveCount(cards.length);
    for (const [i, c] of cards.entries()) {
      const tile = tiles.nth(i);
      await expect(tile.locator("h2")).toHaveText(c.title);
      await expect(tile.locator(".feature__text")).toHaveText(c.sentence);
      await expect(tile.locator(".feature__link a")).toHaveAttribute("href", c.link.href);
      if (c.demo) {
        // A demo tile (card RM9.244) plays its demo in place of its pictures; the picture, the
        // drawing the demo ends on, is still served at its URL for the Markdown copy.
        await expect(tile.locator(".sim .sim__tag"), c.key).toHaveText("Demo");
        await expect(tile.locator(".feature__pics"), c.key).toHaveCount(0);
        expect(c.pictures[0]!.src).toBe(`${FEATURE_PICTURES}/${c.key}.svg`);
        for (const p of c.pictures) expect((await request.get(p.src)).ok(), p.src).toBe(true);
        continue;
      }
      const imgs = tile.locator("figure img");
      await expect(imgs, c.key).toHaveCount(c.pictures.length);
      await expect(imgs.first()).toHaveAttribute("src", `${FEATURE_PICTURES}/${c.key}.svg`);
      // Every picture's src and alt text, as derived.
      for (const [j, p] of c.pictures.entries()) {
        await expect(imgs.nth(j), `${c.key} picture ${j + 1}`).toHaveAttribute("src", p.src);
        await expect(imgs.nth(j), `${c.key} picture ${j + 1}`).toHaveAttribute("alt", p.alt);
        const picture = await request.get(p.src);
        expect(picture.ok(), `${c.key}: ${p.src}`).toBe(true);
        if (p.src.endsWith(".svg"))
          expect(await picture.text(), `${p.src} is a drawing, not a page`).toMatch(/^<svg\b/);
      }
    }
  });

  // One case a page, each with its own time limit: all of them in one case ran past it once.
  for (const href of new Set(FEATURES.map((f) => f.link.href)))
    test(`a tile's link opens ${href}, with the anchor it names`, async ({ page }) => {
      const [path, anchor] = href.split("#");
      const res = await page.goto(path);
      expect(res?.status(), href).toBe(200);
      if (anchor) await expect(page.locator(`[id="${anchor}"]`), href).toHaveCount(1);
    });

  test("the docs home and /start each link to it once", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    await expect(page.locator(".how__features a[href='/features']")).toHaveCount(1);
    await page.goto("/start");
    await hydrated(page);
    await expect(page.locator(".vp-doc a[href='/features']")).toHaveCount(1);
  });
});

/**
 * The simulated demos (card RM9.244, `docs-site/demos.mjs`): each in the first screen of the page it
 * opens, labelled a demo, with a real Replay button; with reduced motion the last frame shows at once
 * and nothing is hidden. Navigates and reads only.
 */
test.describe("the simulated demos", { tag: "@prod" }, () => {
  test.use({ viewport: { width: 1280, height: 800 }, reducedMotion: "reduce" });
  test("covers every page a demo is on, /agents included", () => {
    expect(DEMO_PAGES.map((d) => `${d.route} ${d.key}`)).toEqual(
      expect.arrayContaining(["/mcp chat", "/vs-code editor", "/cli cli", "/from-an-image image", "/agents cli"]),
    );
  });
  for (const d of DEMO_PAGES) {
    test(`${d.route} shows the ${d.key} demo in its first screen, its last frame at once`, async ({ page }) => {
      const res = await page.goto(d.route);
      expect(res?.status()).toBe(200);
      await hydrated(page);
      // A demo's kind is its key (`.sim--chat`, `.sim--editor`, `.sim--cli`, `.sim--image`).
      const sim = page.locator(`.vp-doc .sim--${d.key}`).first();
      await expect(sim.locator(".sim__tag")).toHaveText("Demo");
      const box = await sim.boundingBox();
      expect(box?.y ?? Number.POSITIVE_INFINITY, `${d.route}: the demo's top edge`).toBeLessThan(800);
      await expect(sim.locator(".sim__later")).toHaveCount(0);
      if (d.key !== "image") await expect(sim.getByRole("button", { name: /^Replay/ })).toBeEnabled();
      for (const img of await sim.locator("img").all()) {
        await expect(img).toHaveAttribute("width", /^\d+$/);
        await expect(img).toHaveAttribute("height", /^\d+$/);
      }
      // The editor does not draw .arch files, and the demo says so where its drawing is.
      if (d.key === "editor")
        await expect(sim.locator(".sim__outside")).toContainText(
          "Not shown in the editor. The editor does not draw .arch files.",
        );
    });
  }

  test("the /features editor tile says the editor does not draw .arch files", async ({ page }) => {
    await page.goto("/features");
    await hydrated(page);
    const tile = page.locator(".vp-doc li.feature#editor");
    await expect(tile.locator(".feature__text")).toContainText("the editor does not draw .arch files");
    await expect(tile.locator(".sim__outside")).toContainText("Not shown in the editor.");
  });
});

/** The demos' Replay button, pressed from the keyboard (it acts on the page, so it is not `@prod`). */
test.describe("the simulated demos' Replay button", () => {
  test("keeps the keyboard focus that pressed it", async ({ page }) => {
    // Reduced motion: the demo does not play by itself, so this press is the one that starts it
    // (with motion the demo is already playing when the page is ready, and the press does nothing).
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/vs-code");
    await hydrated(page);
    const sim = page.locator(".vp-doc .sim").first();
    const button = sim.getByRole("button", { name: /^Replay/ });
    await expect(button).not.toHaveAttribute("aria-disabled", "true");
    await expect(sim.locator(".sim__later")).toHaveCount(0);
    const whole = await sim.locator(".sim__editor").ariaSnapshot();
    expect(whole).toContain("No problems");
    await button.focus();
    await page.keyboard.press("Enter");
    // The press played the demo: its later steps are hidden again and the button says it is busy.
    await expect(button).toHaveAttribute("aria-disabled", "true");
    expect(await sim.locator(".sim__later").count()).toBeGreaterThan(0);
    // A screen reader meets the same finished result while it plays, never a half-way mix.
    expect(await sim.locator(".sim__editor").ariaSnapshot()).toBe(whole);
    await expect(button).toBeFocused();
  });
});

test.describe("the example gallery", { tag: "@prod" }, () => {
  test("the derived gallery is non-trivial and holds the flagships", () => {
    expect(GALLERY_EXAMPLES.length).toBeGreaterThan(5);
    for (const flagship of ["studio", "museum", "aquarium", "gallery-l", "laneway-house", "library"]) {
      expect(GALLERY_EXAMPLES).toContain(flagship);
    }
  });

  for (const name of GALLERY_EXAMPLES) {
    test(`/examples/${name}.svg is a compiled drawing`, async ({ request }) => {
      const res = await request.get(`/examples/${name}.svg`);
      expect(res.status()).toBe(200);
      const body = await res.text();
      expect(body.trimStart().startsWith("<svg"), `expected SVG, got ${JSON.stringify(body.slice(0, 60))}`).toBe(true);
      // A compiled plan is never a stub: it always carries drawn geometry.
      expect(body).toContain("</svg>");
      expect(body.length).toBeGreaterThan(500);
    });
  }

  /**
   * THE PER-STOREY PAGES. `/examples/<name>.svg` is only page 1 of a multi-storey plan —
   * the lowest level, which is what `compile().svg` returns — so the home page's "one
   * storey is one drawing" card would have nothing to picture but the ground floor three
   * times. sync-docs now also writes each page.
   *
   * The route list is derived from `compile()` (which plans have pages) and from
   * `levelTarget()` (what the CLI names them), never from the directory it is checking, so
   * a site that wrote `<name>-L1.svg` while the CLI wrote `<name>.L1.svg` fails here as a
   * 404 rather than shipping two names for one artifact.
   */
  const levelRoutes = galleryLevelSvgRoutes();

  test("the gallery actually has multi-storey examples to page (so the cases below are not vacuous)", () => {
    expect(levelRoutes.length).toBeGreaterThanOrEqual(5);
    expect(levelRoutes).toContain("/examples/townhouse.L3.svg");
  });

  for (const route of levelRoutes) {
    test(`${route} is that storey's own drawing`, async ({ request }) => {
      const res = await request.get(route);
      expect(res.status()).toBe(200);
      const body = await res.text();
      expect(body.trimStart().startsWith("<svg"), `expected SVG, got ${JSON.stringify(body.slice(0, 60))}`).toBe(true);
      expect(body).toContain("</svg>");
      expect(body.length).toBeGreaterThan(500);
    });
  }

  test("a plan's storeys are DIFFERENT drawings, not the same page three times", async ({ request }) => {
    // The failure this guards is silent: writing `pages[0].svg` three times under three
    // names produces three 200s, three valid SVGs and a card showing one floor thrice.
    const bodies = await Promise.all(
      ["/examples/townhouse.L1.svg", "/examples/townhouse.L2.svg", "/examples/townhouse.L3.svg"].map(async (r) =>
        (await request.get(r)).text(),
      ),
    );
    expect(new Set(bodies).size, "townhouse's three storeys are serving identical bytes").toBe(3);
  });
});

/**
 * The title-block footer is injected at the `.Layout` root through the `#layout-bottom`
 * slot, which makes it a SIBLING of `.VPContent` rather than a child — so it inherits
 * none of VitePress's sidebar compensation and rendered from viewport left:0, underneath
 * the opaque `position: fixed` sidebar. On /guide that covered the brand mark, the blurb
 * and the first title-block cells ("DRAWN BY" read as "N BY"). doc-pages.css §12 re-applies
 * the offset via `.VPContent.has-sidebar ~ .tblock`.
 *
 * UNTAGGED: it sets a viewport and measures layout, which is not the "load and look"
 * shape the @prod nightly subset is for.
 */
test.describe("the title-block footer clears the sidebar", () => {
  for (const width of [1280, 1600]) {
    test(`at ${width}px no footer content sits under the fixed sidebar`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/guide");
      const sidebar = await page.locator(".VPSidebar").boundingBox();
      const inner = await page.locator(".tblock__inner").boundingBox();
      expect(sidebar, "a doc page must have a sidebar at ≥960px").not.toBeNull();
      expect(inner, "the title block must render on doc pages").not.toBeNull();
      expect(
        (inner as { x: number }).x,
        "the title block starts left of the sidebar's right edge — it is being clipped again",
      ).toBeGreaterThanOrEqual((sidebar as { x: number; width: number }).x + (sidebar as { width: number }).width);
    });
  }

  test("the home page footer stays full-bleed (there is no sidebar to clear)", async ({ page }) => {
    // The load-bearing half: this is what stops a future "just make it global" edit
    // from indenting the landing page's title block by a sidebar that is not there.
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    await expect(page.locator(".VPContent.has-sidebar")).toHaveCount(0);
    const pad = await page.locator(".tblock").evaluate((el) => getComputedStyle(el).paddingLeft);
    expect(pad).toBe("24px");
  });

  test("below 960px the sidebar is a drawer, so the footer keeps its own gutter", async ({ page }) => {
    await page.setViewportSize({ width: 760, height: 800 });
    await page.goto("/guide");
    const pad = await page.locator(".tblock").evaluate((el) => getComputedStyle(el).paddingLeft);
    expect(pad).toBe("24px");
  });
});

/**
 * The landing page must not scroll sideways.
 *
 * Its bands are pulled full-bleed with `calc(50% - 50vw)` (home.css), which mixes a
 * container-relative `50%` — scrollbar excluded — with a viewport-relative `50vw` —
 * scrollbar included. They come out exactly `100vw`, about a scrollbar wider than the
 * client area, so the page grew a horizontal scrollbar for a strip of pure background.
 * `.VPContent.is-home { overflow-x: clip }` swallows it.
 *
 * ## Why the CONTRACT is asserted and the symptom is only a bonus
 *
 * The obvious test — "scrollWidth must not exceed clientWidth" — PASSES WITHOUT THE FIX in
 * headless Chromium, which uses overlay scrollbars: with no scrollbar there is nothing to
 * overflow by, `100vw` equals the client width, and the bug is invisible. A gate that
 * cannot fail is worse than no gate, because the row still reads green. So the real
 * assertions are the two environment-independent halves of the contract — the wrapper
 * clips, and the bands are still full-bleed — and the measurement SKIPS LOUDLY when the
 * browser has no classic scrollbar to reproduce the bug with.
 *
 * `clip`, not `hidden`, is the load-bearing half: `overflow-x: hidden` with a visible
 * y-axis computes `overflow-y` to `auto`, turning the home page into a nested scroll
 * container — a second scrollbar and a broken `scrollIntoView` for every in-page anchor.
 *
 * UNTAGGED: it measures layout at a fixed viewport, not the load-and-look shape @prod is for.
 */
test.describe("the landing page does not scroll sideways", () => {
  test("the home wrapper clips the overhang, and clips rather than hides it", async ({ page }) => {
    await page.goto("/");
    const s = await page.locator(".VPContent.is-home").evaluate((el) => {
      const cs = getComputedStyle(el);
      return { x: cs.overflowX, y: cs.overflowY, scrolls: el.scrollHeight > el.clientHeight + 2 };
    });
    expect(s.x, "the full-bleed bands are ~a scrollbar wider than the client area; this clips them").toBe("clip");
    expect(s.y, "`overflow-x: hidden` would compute this to `auto` — it must stay `clip`").toBe("visible");
    expect(s.scrolls, "the home wrapper must not be its own scroll container").toBe(false);
  });

  test("the bands still read as full bleed", async ({ page }) => {
    // The other half: clipping the overhang must not shrink the bands into the text column.
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    const client = await page.evaluate(() => document.documentElement.clientWidth);
    for (const sel of [
      ".jobs",
      ".same-source",
      ".why",
      ".how",
      ".built-with",
      ".home-gallery",
      ".isisnt",
      ".start-here",
      ".topics",
    ]) {
      const box = await page.locator(sel).boundingBox();
      expect(box, `${sel} must render on the home page`).not.toBeNull();
      expect((box as { width: number }).width, `${sel} is no longer full-bleed`).toBeGreaterThanOrEqual(client);
    }
  });

  for (const width of [1280, 1600]) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");
      const m = await page.evaluate(() => {
        const de = document.documentElement;
        return { over: de.scrollWidth - de.clientWidth, bar: window.innerWidth - de.clientWidth };
      });
      // Overlay scrollbars (headless Chromium's default) cannot reproduce the bug — say so
      // instead of passing, so this row never reads as coverage it did not provide.
      test.skip(m.bar === 0, "this browser uses overlay scrollbars, so 100vw == the client width");
      expect(m.over, `the home page overflows its client width by ${m.over}px`).toBeLessThanOrEqual(0);
    });
  }
});

/**
 * The ADR index is served at `/adr` (the host drops a trailing slash), and its sidebar item must
 * light up there. VitePress's `isActive` reads an `index.md` page as `/adr/`, which never matched
 * the item's `/adr` link; spelling the link `/adr/` would light it but render an href that 307s,
 * which costs more in crawling than a missing highlight. So sync-docs.mjs writes the index as
 * `adr.md`, whose route is `/adr` on both sides.
 *
 * UNTAGGED: it asserts the LOCAL build's sidebar, and a lagging production deploy would read red.
 */
test.describe("the ADR index's sidebar item", () => {
  /** Hrefs that reach the index only through a redirect, or a file name the host never serves. */
  const STALE_INDEX = new Set(["/adr/", "/adr/index", "/adr/index.html", "/adr.html", "/adr/index.md", "/adr.md"]);
  const ADR_ONE = "/adr/0001-handwritten-parser-vs-lezer";

  test("is the one active item on /adr", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const res = await page.goto("/adr");
    expect(res?.status()).toBe(200);
    const active = page.locator(".VPSidebar .VPSidebarItem.is-active");
    await expect(active).toHaveCount(1);
    await expect(active).toContainText("Architecture decisions");
    await expect(active.locator("a.link")).toHaveAttribute("href", "/adr");
  });

  test("is not active on an ADR page, whose own item is", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(ADR_ONE);
    const active = page.locator(".VPSidebar .VPSidebarItem.is-active");
    await expect(active).toHaveCount(1);
    await expect(active.locator("a.link")).toHaveAttribute("href", ADR_ONE);
  });

  for (const route of ["/adr", ADR_ONE, "/guide"]) {
    test(`every link to the index on ${route} is /adr, in the static HTML and after hydration`, async ({
      page,
      request,
    }) => {
      // Crawlers read the static bytes; a visitor reads the hydrated DOM. Both must agree.
      const html = await (await request.get(route)).text();
      const staticHrefs = [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1] as string);
      await page.goto(route);
      const liveHrefs = await page.locator("a[href]").evaluateAll((as) => as.map((a) => a.getAttribute("href") ?? ""));
      for (const [where, hrefs] of [
        ["static HTML", staticHrefs],
        ["hydrated DOM", liveHrefs],
      ] as const) {
        const paths = hrefs.map((h) => new URL(h, "https://archlang.uk/").pathname);
        expect(
          paths.filter((p) => STALE_INDEX.has(p)),
          `${route} (${where}) links to the ADR index by a path other than /adr`,
        ).toEqual([]);
        expect(paths, `${route} (${where}) has no link to the ADR index at all`).toContain("/adr");
      }
    });
  }
});

test("Tab enters the short privacy sidebar before On this page", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/privacy", { waitUntil: "domcontentloaded" });
  await hydrated(page);
  const sidebar = page.locator(".VPSidebar");
  const menu = page.locator('button[aria-controls="VPSidebarNav"]');
  await menu.press("Enter");
  await expect(menu).toHaveAttribute("aria-expanded", "true");
  expect(await sidebar.evaluate((el) => el.scrollHeight <= el.clientHeight)).toBe(true);
  await expect(page.locator("#VPSidebarNav")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(sidebar.locator('[role="button"]').first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
});

test("the Guide sidebar stays visible as it slides closed", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/guide");
  await hydrated(page);
  await page.locator('button[aria-controls="VPSidebarNav"]').press("Enter");
  const sidebar = page.locator(".VPSidebar");
  await expect(sidebar).toBeInViewport({ ratio: 1 });
  const midway = await sidebar.evaluate(async (el) => {
    // Sample the actual closing transitions at the same instant, even on a busy runner.
    await Promise.all(el.getAnimations().map((animation) => animation.finished));
    window.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape" }));
    await Promise.resolve();
    const animations = el.getAnimations();
    const slide = animations.find((a) => a instanceof CSSTransition && a.transitionProperty === "transform");
    if (!slide?.effect) throw new Error("missing sidebar slide");
    const half = Number(slide.effect.getTiming().duration) / 2;
    for (const animation of animations) animation.currentTime = half;
    const box = el.getBoundingClientRect();
    return { moving: box.left < 0 && box.right > 0, visible: getComputedStyle(el).visibility };
  });
  expect(midway).toEqual({ moving: true, visible: "visible" });
  await expect(sidebar).toBeHidden();
});

test("Tab skips the closed Guide sidebar and reaches its controls when visible", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 }); // 1280 × 800 at 200% zoom
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/guide");
  await hydrated(page);
  const menu = page.locator('button[aria-controls="VPSidebarNav"]');
  const outline = page.locator(".VPLocalNavOutlineDropdown button");
  const heading = page.locator("main .header-anchor").first();
  const toggle = page.locator('.VPSidebar [role="button"]').first();
  const link = page.locator(".VPSidebar a.link:visible").first();
  const skipClosed = async () => {
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await outline.press("Tab");
    await expect(heading).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(outline).toBeFocused();
  };
  const open = async () => {
    await menu.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(toggle).toBeFocused();
    await expect(toggle).toBeInViewport({ ratio: 1 });
  };

  await skipClosed();
  await open();
  await page.keyboard.press("Space");
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toBeFocused();
  await skipClosed();

  await open();
  await page.locator(".VPBackdrop").click({ position: { x: 600, y: 200 } });
  await expect(menu).toBeFocused();
  await skipClosed();

  await open();
  await page.setViewportSize({ width: 960, height: 600 });
  await expect(menu).toBeHidden();
  await expect(page.locator(".VPBackdrop")).toHaveCount(0);
  await outline.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(toggle).toBeInViewport({ ratio: 1 });
  await page.setViewportSize({ width: 959, height: 600 });
  await expect(menu).toBeFocused();
  await skipClosed();

  await open();
  await page.keyboard.press("Tab");
  await expect(link).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL("/start");
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(page.locator(".VPSidebar")).toBeHidden();
  await expect(page.locator(".VPSidebar:focus-within")).toHaveCount(0);
});

/**
 * The sidebar's task groups (card RM9.231) all start folded (`collapsed: true` in config.ts), and
 * VitePress opens the one holding the current page: in the static HTML a crawler reads and in the
 * hydrated page alike. A page in no group (/privacy) shows every group folded, each heading a
 * button that opens its group.
 *
 * UNTAGGED: it asserts the LOCAL build's sidebar, and a lagging production deploy would read red.
 */
test.describe("the sidebar opens only the current page's group", () => {
  /** The classes of each top-level sidebar group in the server's HTML, in order. */
  const staticGroups = (html: string): string[] =>
    [...html.matchAll(/<section class="VPSidebarItem level-0([^"]*)"/g)].map((m) => m[1] as string);

  test("on /extend, its own group is the one open group", async ({ page, request }) => {
    const html = await (await request.get("/extend")).text();
    const classes = staticGroups(html);
    expect(classes.length, "the sidebar's groups in the static HTML").toBeGreaterThan(2);
    expect(
      classes.filter((c) => !/\bcollapsed\b/.test(c)),
      "open groups in the static HTML",
    ).toHaveLength(1);
    expect(classes.find((c) => !/\bcollapsed\b/.test(c))).toMatch(/\bhas-active\b/);

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/extend");
    const open = page.locator(".VPSidebar .VPSidebarItem.level-0:not(.collapsed)");
    await expect(open).toHaveCount(1);
    await expect(open.locator('a.link[href="/extend"]')).toBeVisible();
    // Folded means hidden on screen, not only a class: the override's own CSS does the hiding.
    await expect(page.locator(".VPSidebar .VPSidebarItem.level-0.collapsed a.link").first()).toBeHidden();
    await expect(page.locator(".VPSidebar .VPSidebarItem.level-0.collapsed")).toHaveCount(classes.length - 1);
  });

  test("after a sidebar click to another group's page, only the new page's group is open", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/extend");
    await hydrated(page);
    const groups = page.locator(".VPSidebar .VPSidebarItem.level-0");
    const from = groups.filter({ has: page.locator('a.link[href="/extend"]') });
    const to = groups.filter({ has: page.locator('a.link[href="/reference"]') });
    await expect(to).toHaveClass(/\bcollapsed\b/);
    // A marker on the window: still there after the move, so the move was client-side, not a reload.
    await page.evaluate(() => {
      (window as unknown as { __noReload: number }).__noReload = 1;
    });
    await to.locator(":scope > .item").click();
    await to.locator('a.link[href="/reference"]').click();
    await expect(page).toHaveURL(/\/reference$/);
    // The address changes first; the sidebar follows the page, which waits for its script. The preview
    // server compresses that file (the site's second largest) anew on each request, for seconds on a busy machine.
    await page.locator(".vp-doc._reference h1").waitFor();
    expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
    const open = page.locator(".VPSidebar .VPSidebarItem.level-0:not(.collapsed)");
    await expect(open).toHaveCount(1);
    await expect(open.locator('a.link[href="/reference"]')).toBeVisible();
    await expect(from).toHaveClass(/\bcollapsed\b/);
    await expect(from.locator('a.link[href="/extend"]')).toBeHidden();
  });

  test("on a page in no group, every group is folded and its heading opens it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/privacy");
    const groups = page.locator(".VPSidebar .VPSidebarItem.level-0");
    const n = await groups.count();
    expect(n).toBeGreaterThan(2);
    await expect(page.locator(".VPSidebar .VPSidebarItem.level-0.collapsed")).toHaveCount(n);
    const first = groups.first().locator(":scope > .item");
    await expect(first).toHaveAttribute("role", "button");
    await expect(first).toHaveAttribute("aria-expanded", "false");
    await first.click();
    await expect(first).toHaveAttribute("aria-expanded", "true");
    await expect(groups.first().locator("a.link").first()).toBeVisible();
  });
});
