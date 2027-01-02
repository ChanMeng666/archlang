/**
 * The home page's drawings are DOORS into the playground, and its two primaries are on the
 * first screen.
 *
 * Every plan pictured on the landing page (the hero's plan, the 3D band and the home gallery)
 * carries an "Open in Playground" link whose `#z=` payload is
 * minted at BUILD time by `docs-site/sync-docs.mjs` (reusing `scripts/gen-permalink.mjs`'s
 * `encodePlanHash`). Nothing in a browser would notice if that map went stale or a card pointed
 * at a plan it is not showing, so this decodes every real href through the PLAYGROUND's own
 * decoder and byte-compares the result with the file on disk.
 *
 * Every count below is DERIVED from the components' own data arrays (read from their source
 * files), never typed: add a plan to the home gallery and this suite expects one more link.
 *
 * Deliberately UNTAGGED (no `@prod`): a production-vs-local source comparison would fail on a
 * normal deploy lag for a reason that is not a bug.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { expect, type Page, test } from "@playwright/test";
import { controlContrast } from "../../e2e/control-contrast.js";
// The playground's canonical decoder, run here in Node (Node ≥ 21.2 for deflate-raw; the
// e2e-docs CI job pins Node 22).
import { srcFromHash } from "../../playground/src/share.js";
import {
  examplePageUrl,
  HOME_3D_PLAN,
  homeData,
  homeHero,
  hydrated,
  previewLines,
  ROOT,
  readExampleRows,
  standaloneFile,
  threeDAssets,
  VIEW3D_PARAM,
} from "./fixtures.js";

const read = (...p: string[]) => readFileSync(join(ROOT, ...p), "utf8").replace(/\r\n/g, "\n");
const THEME = ["docs-site", ".vitepress", "theme"];

const DOORS_FILE = JSON.parse(read("site-shared", "doors.json"));
const DOORS = DOORS_FILE.doors;
const PROMPT: string = DOORS_FILE.agentPrompt.join("\n");

/** The home gallery's plans, from HomeGallery.vue's PLANS table. */
const GALLERY_PLANS = [
  ...read(...THEME, "HomeGallery.vue").matchAll(/\{ example: "([^"]+)", caption: "[^"]+" \}/g),
].map((m) => m[1]!);
/** The hero's plan as the build emitted it (home-data.js). */
// A function, not a constant: the generated home-data.js exists only after a docs build, and the
// nightly `@prod` job builds nothing yet Playwright loads this file before it applies `--grep`.
const HERO = () => homeHero();
/** The 3D preview's plans (public/3d/manifest.json), and the home band's. */
const ASSETS_3D = threeDAssets(ROOT);
const BAND = ASSETS_3D.find((a) => a.name === HOME_3D_PLAN)!;
/** The home gallery's cards that carry the 2D/3D swap: those whose plan has a 3D preview. */
const SWAP_PLANS = GALLERY_PLANS.filter((p) => ASSETS_3D.some((a) => a.name === p));

/** The source a plan's links carry: a top-level example's file, or a showcase plan's as the site
 *  publishes it (its import-free twin when it has one; card SR2). The home page shows the
 *  showcase set since card SR4. */
const exampleSource = (name: string) => read(standaloneFile(ROOT, name));
const heroSource = () => read(HERO().file);

async function decode(href: string | null): Promise<string | null> {
  expect(href, "a playground link must be a real href, not a click handler").toBeTruthy();
  const s = await srcFromHash((href as string).slice((href as string).indexOf("#")));
  return s === null ? null : s.replace(/\r\n/g, "\n");
}

// Check the production graph, including modulepreloads, rather than the name or size of
// one chunk. A reader on /start must not pay for the full gallery's plan fragments.
// Only links already needed by shared cards are allowed. A leaner theme can ship none.
test("a plain page does not preload the galleries' unrelated permalinks", async ({ request }) => {
  async function body(path: string) {
    // This checks the decoded content. Avoid making the preview server compress large assets on demand.
    const response = await request.get(path, { headers: { "Accept-Encoding": "identity" } });
    expect(response.ok(), path).toBe(true);
    return response.text();
  }
  const fragments = (text: string) => new Set(text.match(/#z=[\w-]{50,}/g) ?? []);
  const examples = await body("/examples");
  const allowed = fragments((await body("/")) + examples);
  expect(allowed.size).toBeGreaterThan(GALLERY_PLANS.length);
  const gallery = fragments(await body("/gallery"));
  expect([...gallery].some((token) => !allowed.has(token))).toBe(true);

  async function initialScripts(html: string) {
    const head = html.split("</head>")[0];
    const paths = [...head.matchAll(/(?:src|href)="(\/assets\/[^"]+\.js)"/g)].map((m) => m[1]!);
    expect(paths.length).toBeGreaterThan(0);
    return Promise.all(paths.map(async (path) => ({ path, text: await body(path) })));
  }

  // Plain source can leak without any permalinks. Use a long line from a real
  // gallery-only plan, with a positive control that it survived bundling.
  const marker = exampleSource("aquarium")
    .split("\n")
    .find((line) => line.length > 45 && !/["\\]/.test(line))!;
  expect(marker).toBeTruthy();
  const scripts = await initialScripts(examples);
  expect(scripts.some(({ text }) => text.includes(marker))).toBe(true);
  // A direct visit uses the lean module. Visible links prefetch the full one.
  // Before DE.2 these were 111 KB and 128 KB gzip, respectively.
  const lean = scripts.find(({ path }) => path.startsWith("/assets/examples.md.") && path.endsWith(".lean.js"));
  expect(lean).toBeDefined();
  const full = await body(lean!.path.replace(".lean.js", ".js"));
  expect(gzipSync(lean!.text).length).toBeLessThan(120_000);
  expect(gzipSync(full).length).toBeLessThan(140_000);
  expect(fragments(full).size).toBe(0);
  const start = await body("/start");
  for (const { path, text } of await initialScripts(start)) {
    expect(text.includes(marker), path).toBe(false);
    const tokens = fragments(text);
    expect([...tokens].filter((token) => !allowed.has(token)).length, path).toBe(0);
  }
});

test.describe("every home-page drawing opens its own plan in the playground", () => {
  test("the derived tables are real", () => {
    expect(GALLERY_PLANS.length).toBeGreaterThanOrEqual(6);
    expect(GALLERY_PLANS.length).toBeLessThanOrEqual(8);
    expect(HERO().id).toBeTruthy();
  });

  test("each `#z=` href decodes to the plan the page pictures beside it", async ({ page }) => {
    await page.goto("/");
    const links = page.locator('a[href*="playground.archlang.uk/#z="]');
    // the hero's plan + the 3D band + one per gallery plan
    await expect(links).toHaveCount(1 + 1 + GALLERY_PLANS.length);

    expect(await decode(await page.locator(".seam-hero .sheet__open").getAttribute("href"))).toBe(heroSource());
    // The 3D band pictures BAND's drawing and opens that plan, on the 3D preview (`&3d`).
    const band = page.locator(".same-source");
    // The plan's drawing alone (sync-docs' HOME_DRAWINGS, card SR4c), not its A3 sheet.
    expect(await band.locator(".same-source__fig--plan img").getAttribute("src")).toBe(
      `/home/${BAND.name}.drawing.svg`,
    );
    const bandHref = await band.locator(".same-source__open").getAttribute("href");
    expect(bandHref?.endsWith(`&${VIEW3D_PARAM}`), `${bandHref} must open the 3D preview`).toBe(true);
    expect(await decode(bandHref)).toBe(exampleSource(BAND.name));

    const items = page.locator(".home-gallery__item");
    await expect(items).toHaveCount(GALLERY_PLANS.length);
    for (let i = 0; i < GALLERY_PLANS.length; i++) {
      const item = items.nth(i);
      // The plan drawing only: a card with a 3D preview also holds its poster (`.home-gallery__3d img`).
      const src = (await item.locator('img[data-role="plan"]').getAttribute("src")) ?? "";
      // A card shows the plan's drawing alone (card SR4c), at `/home/<name>.drawing.svg`.
      const pictured = /^\/home\/([a-z0-9-]+)\.drawing\.svg$/.exec(src)?.[1];
      expect(pictured, `gallery item ${i} draws ${src}, not an example`).toBe(GALLERY_PLANS[i]);
      // It is served, and it is not the sheet: every gallery plan is on `paper`.
      const drawn = await page.request.get(src);
      expect(drawn.ok(), src).toBe(true);
      expect(await drawn.text(), `${src} is the drawing alone`).not.toBe(
        await (await page.request.get(`/examples/${pictured}.svg`)).text(),
      );
      // Its poster, if it has one, is the same plan's.
      const asset = ASSETS_3D.find((a) => a.name === pictured);
      await expect(item.locator(".home-gallery__3d img")).toHaveCount(asset ? 1 : 0);
      if (asset) expect(await item.locator(".home-gallery__3d img").getAttribute("src")).toBe(asset.poster.png);
      const decoded = await decode(await item.locator("a.plan-open").getAttribute("href"));
      expect(decoded, `gallery item ${i} pictures ${pictured} but opens a different plan`).toBe(
        exampleSource(pictured as string),
      );
    }
  });

  test("every drawing the landing page asks for actually renders", async ({ page }) => {
    await page.goto("/");
    // The gallery's drawings plus the Why cards' demos: the Exact slider's one frame (the others
    // load when it moves, and are checked with the slider, below), then the two switches' pairs;
    // the gallery's 3D posters are checked with the swap, below.
    const imgs = page.locator('.home-gallery__art > img[data-role="plan"], .why-card img');
    await expect(imgs).toHaveCount(GALLERY_PLANS.length + 1 + 2 + 2);
    for (const img of await imgs.all()) {
      // Lazy: scroll it in and poll, rather than reading a 0 that only means "not asked for".
      await img.scrollIntoViewIfNeeded();
      await expect
        .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 10_000 })
        .toBeGreaterThan(0);
      expect(await img.getAttribute("src"), "every drawing is served from the site's own routes").toMatch(
        /^\/(examples|gallery|home)\//,
      );
    }
  });

  // Card SR4c: the hero's proof line counts plans, the rows the playground's menu counts too, so the
  // site and the playground state one number.
  test("the proof line's N is the number of example plans the playground lists", async ({ page }) => {
    await page.goto("/");
    const proof = (await page.locator(".proof").textContent()) ?? "";
    const n = /(\d+) example plans/.exec(proof)?.[1];
    expect(Number(n), proof).toBe(readExampleRows(ROOT).length);
  });

  test("a card links its plan's static playground page, only when the playground publishes one", async ({ page }) => {
    // The static pages are EXAMPLE_ROWS (playground/src/examples.ts), read by gen-static's own
    // parser: a link to a page that does not exist fails here, and so does a missing one.
    const published = new Set(readExampleRows(ROOT).map((r: { name: string }) => r.name));
    expect(
      GALLERY_PLANS.some((p) => published.has(p)),
      "no card to check",
    ).toBe(true);
    await page.goto("/");
    const items = page.locator(".home-gallery__item");
    await expect(items).toHaveCount(GALLERY_PLANS.length);
    for (let i = 0; i < GALLERY_PLANS.length; i++) {
      const name = GALLERY_PLANS[i]!;
      const link = items.nth(i).locator("a.example-page");
      if (!published.has(name)) {
        await expect(link, `${name} has no static page, so no link`).toHaveCount(0);
        continue;
      }
      await expect(link).toHaveCount(1);
      await expect(link).toHaveAttribute("href", examplePageUrl(name));
      await expect(link).toHaveText("Plan and source →");
    }
    // Every static-page link on the home page is a card's, and names a published page.
    for (const href of await page
      .locator('a[href^="https://playground.archlang.uk/examples/"]')
      .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""))) {
      const name = /\/examples\/([a-z0-9-]+)\.html$/.exec(href)?.[1] ?? "";
      expect(published.has(name), `${href} is not a published static page`).toBe(true);
    }
  });

  test("the links are real hrefs that open in a new tab", async ({ page }) => {
    await page.goto("/");
    for (const a of await page.locator(".plan-open").all()) {
      expect(await a.getAttribute("href")).toMatch(/^https:\/\/playground\.archlang\.uk\/#z=/);
      expect(await a.getAttribute("target")).toBe("_blank");
      expect(await a.getAttribute("rel")).toContain("noopener");
    }
  });
});

/**
 * The front door. "See it move" and the plan it moves are on the first screen at the two viewports
 * peers are judged at (value-first § 3, card RM9.872). Both primaries (ChatGPT and the agent prompt,
 * PS-D2) are there too on a desktop screen; on a phone they come right below the plan. The home
 * never scrolls sideways.
 */
async function bottomOf(page: Page, selector: string): Promise<number> {
  const box = await page.locator(selector).boundingBox();
  expect(box, `${selector} must render`).not.toBeNull();
  return box!.y + box!.height;
}

test("the contrast check reads the nested label on a filled home action", async ({ page }) => {
  await page.goto("/");
  const label = page.locator(".primary--chatgpt .primary__go");
  await expect(label).toBeVisible();
  const fill = await label.evaluate((el) => getComputedStyle(el).backgroundColor);
  await page.addStyleTag({ content: `a.primary--chatgpt:visited .primary__go { color: ${fill} }` });
  const { failures } = await page.evaluate(controlContrast);
  expect(failures.filter((f) => f.state === "visited")).toEqual([
    expect.objectContaining({ control: expect.stringContaining("primary--chatgpt"), ratio: "1.00" }),
  ]);
});

test.describe("home above the fold", () => {
  for (const [width, height, primaries] of [
    [1280, 800, "above the fold"],
    [390, 844, "right below the plan"],
  ] as const) {
    test(`the plan and its controls are above the fold, both primaries ${primaries}, at ${width}x${height}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      const chatgpt = page.locator(".primary--chatgpt");
      await expect(chatgpt).toHaveAttribute("href", DOORS.chatgpt.url);
      await expect(chatgpt.locator(".primary__title")).toHaveText("Use it in ChatGPT");
      await expect(chatgpt).toContainText(DOORS.chatgpt.label);
      const prompt = page.locator(".primary--prompt");
      await expect(prompt.locator(".primary__title")).toHaveText("Copy the prompt for your agent");
      expect((await prompt.locator(".copybox__text").textContent())?.trim()).toBe(PROMPT);
      await expect(prompt.getByRole("button", { name: "Copy the prompt for your agent" })).toBeVisible();
      const first = [".action--main", ".seam-hero .sheet__svg", ".seam-hero .controls"];
      if (primaries === "above the fold") first.push(".primary--chatgpt", ".primary--prompt");
      for (const sel of first) {
        expect(await bottomOf(page, sel), `${sel} ends inside the first screen`).toBeLessThanOrEqual(height);
      }
      if (primaries !== "above the fold") {
        // The next thing under the plan's own pane.
        const under = (await chatgpt.boundingBox())!.y - (await bottomOf(page, ".pane--sheet"));
        expect(under).toBeGreaterThanOrEqual(0);
        expect(under).toBeLessThanOrEqual(40);
      }
      // Equal weight: the two cards are the same width at both viewports.
      const [a, b] = [await chatgpt.boundingBox(), await prompt.boundingBox()];
      expect(Math.abs(a!.width - b!.width)).toBeLessThanOrEqual(1);
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over, "no horizontal overflow").toBeLessThanOrEqual(0);
    });
  }
});

/**
 * The home page on a phone (card RM9.880): it was 22 screens long at 390 px. Three bands are rows to
 * swipe there, so the row must scroll and the page must not; and each job keeps one link, to the place
 * on /use-cases that has the rest of it.
 */
test.describe("home on a phone", () => {
  const ROWS = [".why__grid", ".built-with__tiles", ".home-gallery__grid"];

  for (const [width, height] of [
    [390, 844],
    [320, 568],
  ] as const)
    test(`the rows scroll at ${width}px, the page does not`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await hydrated(page);
      const m = await page.evaluate(
        (rows) => ({
          over: document.documentElement.scrollWidth - window.innerWidth,
          // The home wrapper clips, so the document never grows: measure what each band draws outside its
          // row and outside a box that scrolls by itself, too.
          past: [...document.querySelectorAll<HTMLElement>(".VPHome section *")]
            .filter((el) => {
              const box = el.getBoundingClientRect();
              if (box.width === 0 || box.right <= window.innerWidth + 0.5) return false;
              for (let up = el.parentElement; up && !up.matches(".VPHome"); up = up.parentElement)
                if (/auto|scroll/.test(getComputedStyle(up).overflowX)) return false;
              return true;
            })
            .map((el) => `${el.tagName}.${el.getAttribute("class")}`),
          bands: document.querySelectorAll(".VPHome section").length,
          screens: document.documentElement.scrollHeight / window.innerHeight,
          rows: rows.map((sel) => {
            const el = document.querySelector<HTMLElement>(sel)!;
            const items = [...el.children].map((c) => c.getBoundingClientRect());
            return {
              sel,
              scrolls: getComputedStyle(el).overflowX === "auto" && el.scrollWidth > el.clientWidth,
              oneRow: new Set(items.map((b) => Math.round(b.top))).size === 1,
              nextInSight: items[1]!.left < window.innerWidth - 16,
            };
          }),
        }),
        ROWS,
      );
      expect(m.over, "the page scrolls sideways").toBeLessThanOrEqual(0);
      expect(m.bands).toBe(9);
      expect(m.past, "clipped at the right edge").toEqual([]);
      expect(m.rows).toEqual(ROWS.map((sel) => ({ sel, scrolls: true, oneRow: true, nextInSight: true })));
      // 13.98 when written; the room is for another machine's fonts.
      if (width === 390) expect(m.screens).toBeLessThan(15);
    });

  test("the 3D preview's limits show when a card shows its 3D preview", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await hydrated(page);
    // The band above says the same line, so the gallery's own waits for a poster.
    await expect(page.locator(".same-source__limits")).toBeVisible();
    await expect(page.locator(".home-gallery__limits")).toBeHidden();
    const badge = page.locator(".home-gallery__badge").first();
    await badge.click();
    await expect(page.locator(".home-gallery__limits")).toBeVisible();
    await badge.click();
    await expect(page.locator(".home-gallery__limits")).toBeHidden();
    // Hover shows the poster too.
    await page.locator(".home-gallery__item", { has: badge }).first().locator(".home-gallery__open").hover();
    await expect(page.locator(".home-gallery__limits")).toBeVisible();
  });

  test("each job's one link stops at that job on /use-cases", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const jobs = page.locator(".jobs .job");
    await expect(jobs).toHaveCount(5);
    const hrefs: string[] = [];
    for (const job of await jobs.all()) {
      await expect(job.locator("a")).toHaveCount(1);
      hrefs.push((await job.locator("a").getAttribute("href"))!);
      expect(hrefs.at(-1)).toBe(`/use-cases#${await job.getAttribute("id")}`);
    }
    // One from the middle of the page, clicked: a wrong height for a picture above it would show here.
    await hydrated(page);
    await jobs.nth(2).locator("a").click();
    await page.waitForURL(`**${hrefs[2]}`);
    // The address changes before the page does, and the home page's card has the same id: wait for the
    // list only /use-cases draws, and measure the heading in it.
    const list = page.locator(".jobs--full");
    await list.waitFor();
    const heading = list.locator(`${hrefs[2]!.slice(hrefs[2]!.indexOf("#"))} .job__title`);
    // The new page shows at the home page's scroll position for a moment before it jumps. So both bounds
    // are checked on one reading, and only once it equals the reading before it: the page has stopped.
    let before = Number.NaN;
    await expect
      .poll(
        async () => {
          const y = (await heading.boundingBox())!.y;
          const still = y === before;
          before = y;
          return still && y >= 0 && y < 844 / 2;
        },
        { message: "the job's heading comes to rest in the upper half of the screen" },
      )
      .toBe(true);
    for (const href of hrefs) await expect(page.locator(href.slice(href.indexOf("#")))).toHaveCount(1);
  });
});

/** The first-contact answers (V1 round 1): a way in for a newcomer, the checks, what a language gives. */
test.describe("the newcomer's questions", () => {
  test("the hero links /start once, the check card links the catalogues, and the language paragraph", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.locator(".seam-hero a[href='/start']")).toHaveText("Ask your AI for one");
    // The check card's links sit in its fold (RM-D314: one layer down, on the same page): open it.
    const fold = page.locator('.why-card[data-why="check"] .why-card__fold');
    await expect(fold).not.toHaveAttribute("open");
    await fold.locator("summary").click();
    const check = fold.locator(".why-card__more");
    await expect(check.locator("a[href='/analysis']")).toBeVisible();
    await expect(check.locator("a[href='/analysis']")).toHaveText("The checks →");
    await expect(check.locator("a[href='/errors']")).toHaveText("Error codes →");
    // The language paragraph's heading is its fold's summary, so it shows while the fold is shut.
    await expect(page.locator("#what-a-language-gives")).toBeVisible();
    await expect(page.locator("#what-a-language-gives")).toHaveText("What writing it as a language gives you");
  });

  // The bands between the hero and these places are tall, so a wrong height for any of them shows here.
  for (const viewport of [
    { width: 390, height: 844 },
    { width: 1280, height: 800 },
  ]) {
    for (const id of ["ways-in", "built-with-title"]) {
      test(`a link to #${id} stops at its place at ${viewport.width}px, clicked or opened`, async ({ page }) => {
        await page.setViewportSize(viewport);
        const at = page.locator(`#${id}`);
        const top = async () => (await at.boundingBox())!.y;
        const inPlace = async (how: string) => {
          await expect(at, how).toBeInViewport();
          await expect.poll(top, { message: how }).toBeGreaterThanOrEqual(0);
          await expect.poll(top, { message: how }).toBeLessThan(viewport.height / 2);
        };
        await page.goto("/");
        await hydrated(page);
        await page.locator(`.VPHome a:is([href="#${id}"], [href="/#${id}"])`).first().click();
        await inPlace("clicked");
        await page.goto("about:blank");
        await page.goto(`/#${id}`);
        await hydrated(page);
        await inPlace("opened");
      });
    }
  }

  test("a link to the language paragraph opens its fold", async ({ page }) => {
    await page.goto("/#what-a-language-gives");
    await expect(page.locator(".why__lang")).toHaveAttribute("open", "");
    await expect(page.locator(".why__lang-body")).toBeVisible();
  });

  test("/start shows ChatGPT's example prompt and what comes back, and claude.ai's steps", async ({ page }) => {
    await page.goto("/start");
    const chatgpt = page.locator('.start-door[data-door="chatgpt"]');
    expect((await chatgpt.locator(".copybox__text").textContent())?.trim()).toBe(DOORS.chatgpt.example);
    await expect(chatgpt).toContainText(DOORS.chatgpt.returns);
    const claudeai = page.locator('.start-door[data-door="claudeai"]');
    await expect(claudeai.locator(".door__steps li")).toHaveText(DOORS.claudeai.steps);
    await expect(claudeai).toContainText(DOORS.claudeai.plansNote);
    // The footer's title block reads as words: a label and its value never run together.
    expect(await page.locator(".tblock").textContent()).toContain("Sheet 1 of 1");
  });
});

/** The shape of the Why demos in the generated home-data.js (sync-docs.mjs, HOME_PROOFS). */
type WhyDemos = {
  exact: {
    knob: { label: string; unit: string; room: string; at: number };
    frames: { value: string; drawing: string; area_m2: number; net_area_m2: number }[];
  };
  change: { from: string; to: string; noun: string; changed: number; held: number; before: string; after: string };
  check: { message: string; words: { raised: string; cleared: string } };
};

/**
 * The Why cards show, rather than tell (RM-D312, RM-D314): a slider over one plan's frames, and two
 * switches. Every label, reading and drawing is the build's (home-data.js), never typed here.
 */
test.describe("the Why demos", () => {
  // Read when the block runs: home-data.js exists only after a docs build (see HERO above).
  let HOME!: WhyDemos;
  test.beforeAll(() => {
    HOME = homeData<WhyDemos>();
  });

  test("the slider opens on the plan as written, and each step shows that frame and its area", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const card = page.locator('.why-card[data-why="exact"]');
    const { frames, knob } = HOME.exact;
    expect(frames.length).toBeGreaterThan(1);
    // One frame in the page: the plan as it is written.
    await expect(card.locator("img")).toHaveCount(1);
    await expect(card.locator("img")).toHaveAttribute("src", frames[knob.at]!.drawing);
    const slider = card.getByRole("slider", { name: new RegExp(knob.label) });
    await expect(slider).toHaveValue(String(knob.at));
    await expect(card.locator(".demo__reading")).toContainText(`${knob.room} ${frames[knob.at]!.net_area_m2} m²`);
    // Step through every frame with the keyboard: each is served and drawn, and the reading follows.
    await slider.focus();
    await page.keyboard.press("Home");
    for (let i = 0; i < frames.length; i++) {
      if (i > 0) await page.keyboard.press("ArrowRight");
      await expect(card.locator("img")).toHaveAttribute("src", frames[i]!.drawing);
      await expect(card.locator(".demo__reading")).toContainText(`${frames[i]!.net_area_m2} m²`);
      await expect(card.locator(".demo__slider-label")).toContainText(`${frames[i]!.value} ${knob.unit}`);
      await expect
        .poll(() => card.locator("img").evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 10_000 })
        .toBeGreaterThan(0);
    }
    await expect(card.locator("img")).toHaveCount(1);
  });

  test("the change switch flips between the two drawings and says what moved", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const card = page.locator('.why-card[data-why="change"]');
    const { from, to, noun, changed, held, before, after } = HOME.change;
    const group = card.locator(".demo__switch");
    const [a, b] = [
      group.getByRole("button", { name: `${from} ${noun}` }),
      group.getByRole("button", { name: `${to} ${noun}` }),
    ];
    await expect(a).toHaveAttribute("aria-pressed", "true");
    await expect(b).toHaveAttribute("aria-pressed", "false");
    await expect(card.locator("img.on")).toHaveAttribute("src", before);
    await b.click();
    await expect(b).toHaveAttribute("aria-pressed", "true");
    await expect(a).toHaveAttribute("aria-pressed", "false");
    await expect(card.locator("img.on")).toHaveAttribute("src", after);
    await expect(card.locator(".demo__reading")).toHaveText(`${changed} parts moved, ${held} stayed.`);
    // The keyboard works the switch too.
    await a.focus();
    await page.keyboard.press("Enter");
    await expect(a).toHaveAttribute("aria-pressed", "true");
  });

  test("the check switch raises the compiler's message, then says it is gone", async ({ page }) => {
    await page.goto("/");
    await hydrated(page);
    const card = page.locator('.why-card[data-why="check"]');
    const { message, words } = HOME.check;
    const group = card.locator(".demo__switch");
    await expect(group.getByRole("button", { name: words.raised })).toHaveAttribute("aria-pressed", "true");
    await expect(card.locator(".demo__chip")).toHaveText(message);
    await group.getByRole("button", { name: words.cleared }).click();
    await expect(card.locator(".demo__chip")).toHaveCount(0);
    await expect(card.locator(".demo__reading")).toHaveText("That message is gone.");
  });

  test("each card keeps its sentence one fold down, closed at load", async ({ page }) => {
    await page.goto("/");
    const folds = page.locator(".why-card__fold");
    await expect(folds).toHaveCount(3);
    for (const fold of await folds.all()) {
      await expect(fold).not.toHaveAttribute("open");
      await expect(fold.locator(".why-card__body")).toBeHidden();
      await fold.locator("summary").click();
      await expect(fold.locator(".why-card__body")).toBeVisible();
    }
  });
});

/** The feature sheets moved to /examples (D2); they still show and open the SAME plan. */
test.describe("the feature sheets on /examples", () => {
  const SHEET_SRC = read(...THEME, "SheetGrid.vue");
  const CARDS = (SHEET_SRC.match(/\bno: "A-\d+"/g) ?? []).length;
  const LEVEL_ART = [...SHEET_SRC.matchAll(/art: \{ levels: \[([\d, ]+)\] \}/g)].reduce(
    (n, m) => n + m[1]!.split(",").length - 1,
    0,
  );

  test("a sheet shows and opens the SAME plan", async ({ page }) => {
    await page.goto("/examples");
    const cards = await page.locator(".card").all();
    expect(cards.length, "the sheet gallery must render every SheetGrid card").toBe(CARDS);
    for (const card of cards) {
      const named = (await card.locator(".card__open-file").textContent())?.trim();
      if (!named) continue;
      const stem = named.replace(/\.arch$/, "");
      const art = await card
        .locator(".card__art img")
        .evaluateAll((els) => els.map((el) => (el as HTMLImageElement).getAttribute("src") ?? ""));
      expect(art.length, `card "${named}" draws nothing`).toBeGreaterThan(0);
      for (const src of art) expect(src).toMatch(new RegExp(`^/examples/${stem}(\\.L-?\\d+)?\\.svg$`));
      expect(await decode(await card.locator(".card__open").getAttribute("href"))).toBe(exampleSource(stem));
    }
  });

  test("every sheet drawing renders", async ({ page }) => {
    await page.goto("/examples");
    const imgs = page.locator(".card__art img");
    // one image per card, plus the extra storeys of each multi-storey card
    await expect(imgs).toHaveCount(CARDS + LEVEL_ART);
    // One poll over every image (not one wait per image: fewer round-trips). Each round scrolls the
    // images still blank into view (a lazy image outside the viewport never loads) and reports the
    // list length with the blank count, so a shrinking list cannot pass vacuously.
    await expect
      .poll(
        () =>
          imgs.evaluateAll((els) => {
            let blank = 0;
            for (const el of els as HTMLImageElement[]) {
              if (el.naturalWidth > 0) continue;
              blank++;
              el.scrollIntoView({ block: "center" });
            }
            return { total: els.length, blank };
          }),
        { message: "sheet images still without a drawing" },
      )
      .toEqual({ total: CARDS + LEVEL_ART, blank: 0 });
  });

  /** Per band: how many distinct card rows it laid out, cards in it, whether every title in a
   *  card row starts at one height, every header tag cut short, and every file-name piece that
   *  broke across lines (a piece is `nowrap`; a line may end only between pieces). */
  const bandGeometry = (rows: Element[]) =>
    rows.map((row) => {
      const cards = [...row.querySelectorAll(".card")];
      const top = (e: Element | null) => Math.round(e!.getBoundingClientRect().top);
      const tops = new Set(cards.map((c) => top(c)));
      // one title height per card row: a header that wraps pushes its own title down
      const titleTops = new Map<number, Set<number>>();
      for (const c of cards) {
        const set = titleTops.get(top(c)) ?? new Set<number>();
        set.add(top(c.querySelector(".card__title")));
        titleTops.set(top(c), set);
      }
      const titlesAligned = [...titleTops.values()].every((s) => s.size === 1);
      const clipped = [...row.querySelectorAll(".card__tag")]
        .filter((t) => t.scrollWidth > t.clientWidth + 0.5)
        .map((t) => t.textContent);
      const pieces = [...row.querySelectorAll(".card__open-part")];
      const broken = pieces.filter((p) => p.getClientRects().length !== 1).map((p) => p.textContent);
      const overflow = pieces
        .filter((p) => p.getBoundingClientRect().right > p.closest(".card")!.getBoundingClientRect().right)
        .map((p) => p.textContent);
      // at least one piece a card, or `broken` would pass on nothing
      const named = pieces.length >= cards.length;
      return { cards: cards.length, rows: tops.size, titlesAligned, clipped, named, broken, overflow };
    });

  // SR6.5: a doc-page override laid each band of three in two columns, so the third sheet sat
  // alone on a row (2 + 1), and the file name wrapped anywhere (`…presentation.a` / `rch`).
  // Three across wherever the content column is 600 px or more (688 px at 1440, 624 px at 1280
  // and 1024, where a sheet is under 200 px and A-105's header once wrapped); one a row at 390;
  // never two. The header stays one line, whole, so a row's titles line up.
  test("each band of three lays out 3 across on desktop, 1 a row on a phone, and names wrap only at a dot", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/examples");
    const rows = page.locator(".sheets__row");
    expect(await rows.count(), "the sheet bands").toBeGreaterThan(0);
    for (const width of [1440, 1280, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      for (const band of await rows.evaluateAll(bandGeometry)) {
        expect(band, `${width}: one row of three, titles level, no tag cut, no name broken mid-word`).toEqual({
          cards: 3,
          rows: 1,
          titlesAligned: true,
          clipped: [],
          named: true,
          broken: [],
          overflow: [],
        });
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    for (const band of await rows.evaluateAll(bandGeometry)) {
      expect(band, "390: one sheet a row, no name broken mid-word").toEqual({
        cards: 3,
        rows: 3,
        titlesAligned: true,
        clipped: [],
        named: true,
        broken: [],
        overflow: [],
      });
    }
  });
});

/**
 * The 3D band (card X6, PS-D12): the plan beside its replay, poster-first. The poster is a lazy
 * picture over a `preload="none"` video with no `poster` attribute (which a browser would fetch
 * eagerly); the MP4 loads when the band is at least half in view, where it plays muted, and it
 * pauses when the band leaves. Under reduced motion it never starts by itself. A video that cannot
 * play leaves the poster with a link to the MP4.
 *
 * `play()`, `pause()` and `paused` are stubbed to count the calls and fire the media events, so the
 * band's logic is tested without depending on the browser's H.264 decoder. With `__holdPlay` set, a
 * play() stays pending (no frame yet) until `__resolvePlay()`, as a slow load does.
 */
const STUB_MEDIA = () => {
  type V = HTMLMediaElement & { __paused?: boolean; __reject?: (e: unknown) => void; __start?: () => void };
  const w = window as unknown as {
    __plays: number;
    __pauses: number;
    __holdPlay?: boolean;
    __resolvePlay?: () => void;
  };
  w.__plays = 0;
  w.__pauses = 0;
  Object.defineProperty(HTMLMediaElement.prototype, "paused", {
    configurable: true,
    get(this: V) {
      return this.__paused ?? true;
    },
  });
  HTMLMediaElement.prototype.play = function (this: V) {
    w.__plays++;
    this.__paused = false;
    const start = () => this.dispatchEvent(new Event("playing"));
    if (!w.__holdPlay) {
      start();
      return Promise.resolve();
    }
    return new Promise<void>((resolve, reject) => {
      this.__reject = reject;
      w.__resolvePlay = () => {
        if (this.__paused) return;
        start();
        resolve();
      };
    });
  };
  HTMLMediaElement.prototype.pause = function (this: V) {
    w.__pauses++;
    this.__paused = true;
    this.__reject?.(new DOMException("The play() request was interrupted by a call to pause().", "AbortError"));
    this.__reject = undefined;
    this.dispatchEvent(new Event("pause"));
  };
};
const plays = (page: Page) => page.evaluate(() => (window as unknown as { __plays: number }).__plays);
const pauses = (page: Page) => page.evaluate(() => (window as unknown as { __pauses: number }).__pauses);
const videoFrame = (page: Page) => page.locator(".same-source__frame--video");

test.describe("the 3D band", () => {
  test("carries the package's lines, the plan, and a poster-first replay", async ({ page }) => {
    const lines = previewLines(ROOT);
    await page.goto("/");
    const band = page.locator(".same-source");
    await expect(band.locator("h2")).toHaveText(lines.title);
    await expect(band.locator(".same-source__lede")).toHaveText(lines.rest);
    await expect(band.locator(".same-source__limits")).toHaveText(lines.limits);
    await expect(band.locator("a[href='/3d']")).toHaveText("What the 3D preview shows →");
    // One name per destination (U25): ↗ is a new tab, as on every other link to the playground.
    await expect(band.locator(".same-source__open")).toHaveText("Open in Playground (3D) ↗");

    const video = band.locator("video");
    await expect(video).toHaveAttribute("preload", "none");
    expect(await video.getAttribute("autoplay"), "no autoplay attribute").toBeNull();
    expect(await video.getAttribute("poster"), "a poster attribute is fetched eagerly").toBeNull();
    expect(await video.evaluate((v) => (v as HTMLVideoElement).muted && (v as HTMLVideoElement).playsInline)).toBe(
      true,
    );
    await expect(video).toHaveAttribute("src", BAND.video!.mp4);
    // Until it fails, no link to the MP4: the video plays in place.
    await expect(band.locator(".same-source__mp4")).toHaveCount(0);
    const poster = band.locator(".same-source__poster");
    await expect(poster.locator("source")).toHaveAttribute("srcset", BAND.poster.webp);
    await expect(poster.locator("img")).toHaveAttribute("src", BAND.poster.png);
    await expect(poster.locator("img")).toHaveAttribute("loading", "lazy");
    // The frames reserve their 16:9 boxes, so nothing below moves when they load.
    for (const sel of [".same-source__fig--plan .same-source__frame", ".same-source__frame--video"]) {
      const box = await band.locator(sel).boundingBox();
      expect(Math.abs(box!.width / box!.height - 16 / 9), sel).toBeLessThan(0.02);
    }
  });

  test("the video is not fetched until it is asked for, and the poster is one image", async ({ page }) => {
    // A lazy image may load before it is on screen (Chromium starts some way below the
    // viewport), so the poster is allowed early; the MP4 is not.
    const fetched: string[] = [];
    page.on("request", (r) => fetched.push(new URL(r.url()).pathname));
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await videoFrame(page).scrollIntoViewIfNeeded();
    await expect
      .poll(() => fetched.filter((p) => p === BAND.poster.webp || p === BAND.poster.png))
      .toEqual([BAND.poster.webp]);
    expect(fetched.filter((p) => p.startsWith("/3d/") && !p.includes(".poster."))).toEqual([]);
  });

  test("plays once half in view, pauses off-screen, and the button pauses it for good", async ({ page }) => {
    await page.addInitScript(STUB_MEDIA);
    await page.goto("/");
    const fig = page.locator(".same-source__fig--3d");
    await expect(fig).toHaveAttribute("data-state", "poster");
    expect(await plays(page)).toBe(0);
    await videoFrame(page).scrollIntoViewIfNeeded();
    await expect(fig).toHaveAttribute("data-state", "playing");
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(fig).toHaveAttribute("data-state", "paused");
    await videoFrame(page).scrollIntoViewIfNeeded();
    await expect(fig).toHaveAttribute("data-state", "playing");
    const toggle = page.locator(".same-source__toggle");
    await expect(toggle).toHaveAccessibleName("Pause the replay");
    await toggle.click();
    await expect(fig).toHaveAttribute("data-state", "paused");
    // Paused by the visitor: scrolling away and back does not start it again.
    await page.evaluate(() => window.scrollTo(0, 0));
    await videoFrame(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await expect(fig).toHaveAttribute("data-state", "paused");
    await expect(toggle).toHaveAccessibleName("Play the replay");
  });

  test("a play still pending when the band leaves is paused, and the poster stays", async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __holdPlay: boolean }).__holdPlay = true;
    });
    await page.addInitScript(STUB_MEDIA);
    await page.goto("/");
    const fig = page.locator(".same-source__fig--3d");
    await videoFrame(page).scrollIntoViewIfNeeded();
    await expect.poll(() => plays(page)).toBe(1);
    // No frame yet: still the poster.
    await expect(fig).toHaveAttribute("data-state", "poster");
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect.poll(() => pauses(page)).toBe(1);
    // The load finishing off-screen does not start it: the pause rejected the pending play.
    await page.evaluate(() => (window as unknown as { __resolvePlay?: () => void }).__resolvePlay?.());
    await page.waitForTimeout(300);
    await expect(fig).toHaveAttribute("data-state", "poster");
    expect(await page.locator(".same-source video").evaluate((v) => (v as HTMLVideoElement).paused)).toBe(true);
    await expect(page.locator(".same-source__poster img")).toBeVisible();
  });

  test("a video that cannot play leaves the poster, with a link to the MP4", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    const fig = page.locator(".same-source__fig--3d");
    await videoFrame(page).scrollIntoViewIfNeeded();
    await page.locator(".same-source video").dispatchEvent("error");
    await expect(fig).toHaveAttribute("data-state", "failed");
    await expect(page.locator(".same-source__poster img")).toBeVisible();
    await expect(page.locator(".same-source__toggle")).toHaveCount(0);
    const link = page.locator(".same-source__mp4");
    await expect(link).toHaveText("Play the replay (MP4)");
    await expect(link).toHaveAttribute("href", BAND.video!.mp4);
  });

  test("under reduced motion it stays on the poster until the play button is pressed", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(STUB_MEDIA);
    await page.goto("/");
    const fig = page.locator(".same-source__fig--3d");
    await videoFrame(page).scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await expect(fig).toHaveAttribute("data-state", "poster");
    expect(await plays(page)).toBe(0);
    await expect(page.locator(".same-source__poster img")).toBeVisible();
    const toggle = page.locator(".same-source__toggle");
    await expect(toggle).toHaveAccessibleName("Play the replay");
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(fig).toHaveAttribute("data-state", "playing");
    expect(await plays(page)).toBe(1);
  });
});

/** The gallery cards whose plan has a 3D preview swap their drawing for its poster (card X6). */
test.describe("the gallery's 2D/3D swap", () => {
  test("there is a card to swap (so the cases below are not vacuous)", () => {
    expect(SWAP_PLANS.length).toBeGreaterThan(0);
  });

  test("a card with a 3D preview shows its poster on hover, and its badge toggles it", async ({ page }) => {
    await page.goto("/");
    const items = page.locator(".home-gallery__item");
    for (let i = 0; i < GALLERY_PLANS.length; i++) {
      const item = items.nth(i);
      const has3d = SWAP_PLANS.includes(GALLERY_PLANS[i]!);
      await expect(item.locator(".home-gallery__badge")).toHaveCount(has3d ? 1 : 0);
      await expect(item.locator(".home-gallery__3d")).toHaveCount(has3d ? 1 : 0);
      if (!has3d) continue;
      const asset = ASSETS_3D.find((a) => a.name === GALLERY_PLANS[i])!;
      const poster = item.locator(".home-gallery__3d");
      await expect(poster.locator("source")).toHaveAttribute("srcset", asset.poster.webp);
      await expect(poster.locator("img")).toHaveAttribute("src", asset.poster.png);
      await expect(poster.locator("img")).toHaveAttribute("loading", "lazy");
      const opacity = () => poster.evaluate((el) => getComputedStyle(el).opacity);
      await item.scrollIntoViewIfNeeded();
      await page.mouse.move(0, 0);
      await expect.poll(opacity).toBe("0");
      await item.locator(".home-gallery__open").hover();
      await expect.poll(opacity).toBe("1");
      await page.mouse.move(0, 0);
      await expect.poll(opacity).toBe("0");
      // Keyboard and tap: the badge is a toggle button.
      const badge = item.locator(".home-gallery__badge");
      await expect(badge).toHaveAttribute("aria-pressed", "false");
      await badge.focus();
      await page.keyboard.press("Enter");
      await expect(badge).toHaveAttribute("aria-pressed", "true");
      await expect.poll(opacity).toBe("1");
      await page.keyboard.press("Space");
      await expect(badge).toHaveAttribute("aria-pressed", "false");
      await badge.click();
      await expect(badge).toHaveAttribute("aria-pressed", "true");
      // The poster loads, and the card's link still opens the plan it pictures.
      await expect
        .poll(() => poster.locator("img").evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 10_000 })
        .toBeGreaterThan(0);
      expect(await decode(await item.locator("a.plan-open").getAttribute("href"))).toBe(exampleSource(asset.name));
    }
  });

  test("under reduced motion the swap is instant", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    for (const name of SWAP_PLANS) {
      const poster = page.locator(".home-gallery__item").nth(GALLERY_PLANS.indexOf(name)).locator(".home-gallery__3d");
      expect(await poster.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
    }
  });
});

// The router takes a click on any address of this site whose ending it does not know for a page, and
// shows the 404 page. A `.arch` file is text, so its links opt out; only a real click shows whether they do.
test.describe("links to a plan's text", () => {
  test("/use-cases saves the example under the name its step asks for", async ({ page }) => {
    await page.goto("/use-cases");
    await hydrated(page);
    const saved = page.waitForEvent("download");
    await page.locator('.job__steps a[href$=".arch"]').click();
    expect((await saved).suggestedFilename()).toBe("plan.arch");
  });

  for (const [from, text] of [
    ["/3d", "Plan source"],
    ["/gallery", "Raw source"],
  ] as const)
    test(`${from} "${text}" opens the text`, async ({ page }) => {
      await page.goto(from);
      await hydrated(page);
      const link = page.getByRole("link", { name: text, exact: true }).first();
      const href = (await link.getAttribute("href"))!;
      const got = page.waitForResponse((r) => new URL(r.url()).pathname === href);
      // A server that names no type for `.arch` makes the browser save the file: no page to wait for.
      await link.click({ noWaitAfter: true });
      expect((await got).status()).toBe(200);
      await expect(page.locator(".NotFound")).toHaveCount(0);
    });
});
