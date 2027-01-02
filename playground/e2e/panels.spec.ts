import { expect, type Page, type Route, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { describe } from "../../src/index.js";
import { splitLabel } from "../src/plan-label.js";
import {
  BROKEN_PLAN,
  countCompiles,
  DEFAULT_PLAN,
  enterEdit,
  gotoEdit,
  openMore,
  openShare,
  SIMPLE_PLAN,
  setEditorSource,
  shareHash,
  waitForPlan,
} from "./fixtures.js";

/**
 * Laneway House, the plan these room cases measure (a one-storey plan with a rectangular Bedroom),
 * opened by its link: the plan a first visit opens is `DEFAULT_PLAN` (fixtures.ts).
 */
const LANEWAY = readFileSync(new URL("../../examples/laneway-house.arch", import.meta.url), "utf8");

/** The screen point of plan point (x, y) mm in the drawing on screen (its own CTM). */
const screenPoint = (page: Page, x: number, y: number): Promise<[number, number]> =>
  page.locator(".pz-stage svg").evaluate(
    (svg, [x, y]) => {
      const s = svg as SVGSVGElement;
      const p = s.createSVGPoint();
      p.x = x!;
      p.y = y!;
      const q = p.matrixTransform(s.getScreenCTM()!);
      return [q.x, q.y] as [number, number];
    },
    [x, y],
  );

/** The visible elements among `selector`, by their trimmed text. */
const visibleTexts = (page: Page, selector: string): Promise<string[]> =>
  page
    .locator(selector)
    .evaluateAll((els) =>
      els.filter((e) => (e as HTMLElement).getClientRects().length > 0).map((e) => e.textContent?.trim() ?? ""),
    );

/**
 * One entry point per function (ruling PG-D3): view mode has no tab row and no status row, the
 * stage's Plan | 3D switch being its one view control; edit mode has one row of four tabs, which
 * replace the switch there; neither header menu opens a tab; the status shows only when there is something to
 * say.
 */
test.describe("one view switch (PG-D3)", () => {
  test("view mode has no tablist and no status row; the switch is its one Plan/3D control", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "view");
    await expect(page.getByRole("tablist", { name: "Output view" })).toBeHidden();
    await expect(page.locator(".tab:visible")).toHaveCount(0);
    // No status row: nothing says "ready" on screen, and the old dot is gone.
    await expect(page.locator(".dot")).toHaveCount(0);
    await expect(page.locator("#status")).not.toHaveClass(/\bshow\b/);
    // Hidden, not removed: invisible (visibility: hidden, so no box to see or to reach).
    await expect(page.locator("#status"), "the status is visually hidden").toBeHidden();
    // …but still a live region for assistive tech: `#statusLive`, the notice's mirror under <body>
    // (card PG5b ②; layout.spec checks it is drawn in every layout), and only one.
    await expect(page.locator("#statusLive")).toHaveAttribute("role", "status");
    expect(await page.locator("#statusLive").evaluate((el) => el.parentElement === document.body)).toBe(true);
    await expect(page.locator("#status [role=status], #status [aria-live]")).toHaveCount(0);
    await expect(page.locator("#sourceToggle")).not.toHaveAttribute("data-status");
    // The hidden notice's × is out of the tab order too: hidden, so no keyboard stop on nothing.
    const dismiss = page.locator("#statusDismiss");
    await expect(dismiss).toHaveAttribute("hidden", "");
    await expect(dismiss).toBeHidden();
    await dismiss.evaluate((b) => (b as HTMLElement).focus());
    await expect(dismiss).not.toBeFocused();
    // Exactly one visible Plan control and one visible 3D control: the stage's switch.
    expect(await visibleTexts(page, "button")).toEqual(expect.not.arrayContaining(["Preview", "3D preview"]));
    expect((await visibleTexts(page, "button")).filter((t) => t === "Plan" || t === "3D")).toEqual(["Plan", "3D"]);
    await expect(page.locator(".stage-switch")).toBeVisible();
  });

  test("edit mode has exactly four tabs, Plan · 3D · Facts · Checks, and they replace the switch", async ({ page }) => {
    await gotoEdit(page);
    const tablist = page.getByRole("tablist", { name: "Output view" });
    await expect(tablist).toBeVisible();
    await expect(tablist.getByRole("tab")).toHaveText(["Plan", "3D", "Facts", "Checks"]);
    // The tablist holds only tabs.
    expect(await tablist.evaluate((t) => t.children.length)).toBe(4);
    // Exactly one visible Plan/3D control in this mode too: the tabs, not the stage's switch.
    await expect(page.locator(".stage-switch")).toBeHidden();
    expect((await visibleTexts(page, "button")).filter((t) => t === "Plan" || t === "3D")).toEqual(["Plan", "3D"]);
    await expect(page.locator("#tab-preview")).toHaveAttribute("aria-selected", "true");
    // Still no status row while the plan is fine.
    await expect(page.locator("#status")).not.toHaveClass(/\bshow\b/);
  });

  test("output tabs move focus without loading 3D until activation @engines", async ({ page }) => {
    const chunks: string[] = [];
    page.on("request", (r) => {
      if (/\/assets\/preview3d-[^/]+\.js$/.test(r.url())) chunks.push(r.url());
    });
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    const group = page.getByRole("tablist", { name: "Output view" });
    const tabs = group.getByRole("tab");
    const state = async (focus: number, selected: number) => {
      await expect(tabs.nth(focus)).toBeFocused();
      await expect(tabs.nth(selected)).toHaveAttribute("aria-selected", "true");
      await expect(group.locator('[aria-selected="true"]')).toHaveCount(1);
      expect(await tabs.evaluateAll((els) => els.map((el) => (el as HTMLElement).tabIndex))).toEqual(
        [0, 1, 2, 3].map((i) => (i === selected ? 0 : -1)),
      );
    };
    await tabs.first().focus();
    await state(0, 0);
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(1)).toBeFocused();
    await page.keyboard.press("ArrowRight");
    await expect(tabs.nth(2)).toBeFocused();
    expect(chunks).toEqual([]);
    await state(2, 0);
    await expect(page.locator("#preview")).toHaveClass(/\bactive\b/);
    await page.keyboard.press("Enter");
    await state(2, 2);
    await expect(page.locator("#factsView")).toHaveClass(/\bactive\b/);
    await page.keyboard.press("End");
    await state(3, 2);
    await page.keyboard.press("ArrowRight");
    await state(0, 2);
    await page.keyboard.press("ArrowLeft");
    await state(3, 2);
    await page.keyboard.press("ArrowLeft");
    await state(2, 2);
    await page.keyboard.press("Home");
    await state(0, 2);
    expect(chunks).toEqual([]);
    await page.keyboard.press("Tab");
    await expect(group.locator(":focus")).toHaveCount(0);

    await tabs.nth(1).focus();
    await page.keyboard.press("Space");
    await state(1, 1);
    await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
    await expect.poll(() => chunks.length).toBe(1);
    await tabs.nth(2).click();
    await expect(tabs.nth(2)).toHaveJSProperty("tabIndex", 0);
    await expect(tabs.nth(1)).toHaveJSProperty("tabIndex", -1);
    await expect(tabs.first()).toHaveJSProperty("tabIndex", -1);
  });

  test("neither Share nor More opens an output tab: the Panels group is gone", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    for (const [open, id] of [
      [openMore, "#more"],
      [openShare, "#share"],
    ] as const) {
      await open(page);
      await expect(page.locator(`${id} [data-open-tab]`)).toHaveCount(0);
      await expect(page.locator(`${id} .tools-h`, { hasText: "Panels" })).toHaveCount(0);
      for (const name of ["Describe", "Lint", "Intent", "Takeoff", "3D preview"])
        await expect(page.locator(id).getByRole("button", { name, exact: true })).toHaveCount(0);
      await page.keyboard.press("Escape");
    }
  });

  test("⋯ (More) holds exactly the render theme and a11y, Format / Finish / Saved, and the links", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    const summary = page.locator("#more > summary");
    await expect(summary).toHaveText("⋯");
    await expect(summary).toHaveAccessibleName("More");
    await openMore(page);
    const panel = page.locator("#more .tools-panel");
    // Three groups, nothing else (ruling PG-D5): Edit first (primary), View, Links in a disclosure (RM9.354).
    expect(
      await panel.evaluate((p) =>
        [...p.children].map((c) => (c.querySelector(".tools-h") ?? c.querySelector("summary"))?.textContent?.trim()),
      ),
    ).toEqual(["Edit", "View", "Links"]);
    expect(await panel.locator("button").evaluateAll((bs) => bs.map((b) => b.id))).toEqual([
      "formatSrc",
      "finishSrc",
      "saved",
    ]);
    expect(await panel.locator("select, input").evaluateAll((es) => es.map((e) => e.id))).toEqual([
      "theme",
      "accessible",
    ]);
    // Links stay closed until opened so Edit / View stay effortless (RM9.354).
    const links = panel.locator("details.tools-links");
    await expect(links).not.toHaveAttribute("open", "");
    await links.locator("summary").click();
    expect(await panel.locator("a").evaluateAll((as) => as.map((a) => a.textContent?.trim()))).toEqual([
      "Agents ↗",
      "Docs ↗",
      "Guide ↗",
      "Language reference ↗",
      "One-page spec ↗",
      expect.stringMatching(/^\d+ example plans$/),
      "npm ↗",
      "GitHub ↗",
      "ArchCanvas, the AI architectural designer ↗",
      "Electrical and plumbing sheets by archlang-mep ↗",
    ]);
    const community = panel.locator(".community-link");
    await expect(community).toHaveAttribute("href", "https://archlang.uk/extend#community-packages");
    const sheets = community.getByRole("img", {
      name: /electrical and plumbing sheets from archlang-mep, an independent community package/i,
    });
    await sheets.scrollIntoViewIfNeeded();
    await expect.poll(() => sheets.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await expect(panel.locator(".community-link + p")).toHaveText(
      "By bytesCaleb (MIT). An independent community package. ArchLang's maintainers have not reviewed it. Its sheets are not a compliance check.",
    );
    // One behaviour per mark (audit U14): every link off the playground opens a new tab and says
    // so with ↗; the playground's own /examples/ stays in this tab, unmarked.
    for (const a of await panel.locator("a").all()) {
      const [href, text, target] = [
        await a.getAttribute("href"),
        await a.textContent(),
        await a.getAttribute("target"),
      ];
      const away = /^https?:/.test(href ?? "");
      expect(target, `${text}: target`).toBe(away ? "_blank" : null);
      expect(text?.trim().endsWith("↗"), `${text}: the ↗ mark`).toBe(away);
    }
    // The View and Edit groups explain themselves (audit U13): the select is labelled, and the
    // checkbox and the two edit actions carry a note.
    await expect(panel.getByLabel("Theme")).toHaveAttribute("id", "theme");
    await expect(panel.getByLabel("Accessible SVG")).toHaveAccessibleDescription(
      "Adds a title and description to the SVG, in exports too.",
    );
    await expect(panel.locator("#formatSrc")).toHaveAccessibleDescription("Tidies the source's layout.");
    await expect(panel.locator("#finishSrc")).toHaveAccessibleDescription(/^Adds what a finished sheet needs/);
    // No export, link, embed or AI action in it: those are Share's and Make your own's.
    await expect(
      panel.locator("[data-download], #copyLink, #copyShortLink, #embed, #copyLlm, [data-chat-host]"),
    ).toHaveCount(0);
  });

  test("a compiler that fails to load says so, and never stays on Compiling…", async ({ page }) => {
    // The compiler's chunk (`compiler-<hash>.js`, vite.config.js's codeSplitting group) is refused.
    const refused = /\/assets\/compiler-[^/]+\.js(\?.*)?$/;
    await page.route(refused, (route) => route.abort());
    let asked = 0;
    page.on("request", (r) => {
      if (refused.test(r.url())) asked++;
    });
    await page.goto("/");
    const status = page.locator("#status");
    // On a plain visit only the idle import asks for it (card MP5), and its failure says nothing:
    // the drawing built into the page is all there.
    await expect.poll(() => asked, { timeout: 15_000 }).toBeGreaterThan(0);
    await page.waitForTimeout(1000);
    await expect(status).not.toHaveClass(/\b(err|busy|show)\b/);
    await expect(page.locator("html[data-boot-failed]")).toHaveCount(0);
    // A use that needs it (Share opened) is what says so.
    await page.locator("#share > summary").click();
    await expect(status).toHaveClass(/\berr\b/, { timeout: 15_000 });
    await expect(status).toBeVisible();
    await expect(page.locator("#statusText")).toHaveText("Couldn't load the compiler — try again or reload");
    await expect(page.locator("#sourceToggle")).toHaveAttribute("data-status", "err");
    // Well past the busy threshold: still the error, never "Compiling…" again.
    await page.waitForTimeout(1000);
    await expect(page.locator("#statusText")).not.toHaveText(/Compiling/);
    await expect(status).not.toHaveClass(/\bbusy\b/);
    // The boot is over (card PG5b ⑥): `data-booting` is gone, so nothing waiting on it hangs, and
    // `data-boot-failed` says how it ended. The live region says it too.
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    await expect(page.locator("html[data-boot-failed]")).toHaveCount(1);
    await expect(page.locator("#statusLive")).toHaveText("Couldn't load the compiler — try again or reload");
    // The failure is not kept: once the chunk can load, the next use loads it and the app is up.
    await page.unroute(refused);
    await page.locator("#share > summary").click(); // closes the menu
    await page.locator("#share > summary").click(); // opens it again: a use
    await expect(page.locator("#copyLink")).toBeEnabled({ timeout: 15_000 });
    await expect(page.locator("html[data-boot-failed]")).toHaveCount(0);
    await expect(status).not.toHaveClass(/\berr\b/);
    await expect(page.locator("#statusText")).toHaveText(/^(ready|\d+ warnings?)$/);
  });

  // Card MP10, `@engines`: the two specs below also run in Firefox and WebKit (playwright.config.ts).
  // The chunk is refused with a response (a CDN gap, a deploy that removed it); the aborted request
  // stays Chromium's, above. Two things Playwright's WebKit does after a refused module chunk, seen
  // on the MP10 CI runs and not chased: the next `import()` of it rejects only after 20–30 s (a
  // click that starts it returns then; the WebKit runs are marked slow for it), and a page reloaded
  // within a second or two of the failure gets the failure again with no request (the memory cache
  // keeps it for a time that varies). So WebKit's recovery is not asserted here; Chromium and
  // Firefox prove the retry, WebKit the one reload and the honest message.
  const refusedChunk = /\/assets\/compiler-[^/]+\.js(\?.*)?$/;
  const WEBKIT_SLOW = "WebKit's next import of a refused chunk rejects only after 20–30 s (MP10 CI runs)";
  const refuse = (page: Page) => page.route(refusedChunk, (route) => route.fulfill({ status: 503, body: "" }));
  /**
   * Whether the compiler's chunk was asked for yet (the page's `import()` and the compile worker's
   * static import both ask, so this is never a count), and how many documents loaded.
   */
  function watchLoads(page: Page) {
    const seen = { asked: false, loads: 0 };
    page.on("request", (r) => {
      if (refusedChunk.test(r.url())) seen.asked = true;
    });
    page.on("load", () => seen.loads++);
    return seen;
  }
  const FAILED_TEXT = "Couldn't load the compiler — try again or reload";

  // Per the HTML spec a failed module fetch stays in the document's module map, so a second
  // `import()` of the URL rejects with no request. Chromium and Firefox forget it instead and ask
  // again in place; WebKit keeps it, so there the second failed boot reloads the page (main.ts
  // `up`), and the new page boots at once. The documents loaded tell the two apart: once the chunk
  // can load, an engine that asks again comes up in the same document, and one that keeps the
  // failure can only come up in a new one.
  test("a failed compiler load is asked for again: in place, or (WebKit) by one reload", { tag: "@engines" }, async ({
    page,
    browserName,
  }) => {
    const webkit = browserName === "webkit";
    test.slow(webkit, WEBKIT_SLOW);
    await refuse(page);
    const seen = watchLoads(page);
    await page.goto("/");
    // The idle import asks (card MP5), and its failure says nothing.
    await expect.poll(() => seen.asked, { timeout: 15_000 }).toBe(true);
    await page.waitForTimeout(1000);
    const share = page.locator("#share > summary");
    const failed = page.locator("html[data-boot-failed]");
    const status = page.locator("#statusText");
    await expect(failed).toHaveCount(0);
    // The first use says so, and stays on the page.
    await share.click();
    await expect(failed).toHaveCount(1, { timeout: 15_000 });
    await expect(status).toHaveText(FAILED_TEXT);
    expect(seen.loads).toBe(1);
    // Once the chunk can load, the next use asks again.
    await page.unroute(refusedChunk);
    await share.click(); // closes the menu
    await share.click(); // opens it again: a use
    if (!webkit) {
      // Chromium, Firefox: asked again and up, in the same document.
      await expect(page.locator("#copyLink")).toBeEnabled({ timeout: 15_000 });
      await expect(failed).toHaveCount(0);
      await expect(status).toHaveText(/^(ready|\d+ warnings?)$/);
      expect(seen.loads).toBe(1);
      return;
    }
    // WebKit: the use failed again from the module map, so the page reloaded, once, and the new
    // page booted with no use. Whether that page gets the chunk is up to Playwright's WebKit memory
    // cache, which kept a refused chunk across reloads for an unpredictable time on the MP10 CI runs
    // (38 s once), so this run does not assert the recovery (decided under the owner's delegation, 2026-11-08). It
    // asserts what is certain: one reload, never a second, and a page that is either up or says
    // plainly that it failed and that a reload helps.
    await expect.poll(() => seen.loads, { timeout: 15_000 }).toBe(2);
    await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 30_000 });
    await page.waitForTimeout(3000);
    expect(seen.loads, "the reloaded page never reloads itself").toBe(2);
    if ((await failed.count()) > 0) await expect(status).toHaveText(FAILED_TEXT);
    else await expect(status).toHaveText(/^(ready|\d+ warnings?)$/);
  });

  // The reload is for the engine that keeps the failure and for a page left open across a deploy
  // (its chunk names gone). Never in a loop, and never off the page: a page that does not answer
  // is not reloaded (offline, the drawing on screen would be lost), the reloaded page boots at
  // once and never reloads itself, and a hand reload still recovers. The same in every engine.
  test("a second failed boot reloads the page once, when the page answers, and never in a loop", {
    tag: "@engines",
  }, async ({ page, browserName }) => {
    test.slow(browserName === "webkit", WEBKIT_SLOW);
    await refuse(page);
    const seen = watchLoads(page);
    await page.goto("/");
    const share = page.locator("#share > summary");
    const failed = page.locator("html[data-boot-failed]");
    const status = page.locator("#statusText");
    // Share toggled twice: the open is a use (on a fresh page the first click is that open).
    const use = async () => {
      await share.click();
      await share.click();
    };
    // The first failed boot says so and stays.
    await share.click();
    await expect(failed).toHaveCount(1, { timeout: 15_000 });
    await expect(status).toHaveText(FAILED_TEXT);
    // With the page itself not answering, the second failure stays too.
    const ownPath = (url: URL) => url.pathname === "/";
    const noAnswer = (route: Route) =>
      route.request().method() === "HEAD" ? route.fulfill({ status: 503, body: "" }) : route.fallback();
    await page.route(ownPath, noAnswer);
    await use();
    await expect(status).toHaveText(FAILED_TEXT);
    await page.waitForTimeout(1500);
    expect(seen.loads).toBe(1);
    await page.unroute(ownPath, noAnswer);
    // With the page answering, the next failure reloads it once: the new page boots at once (no
    // use), still refused, says so and stays.
    await use();
    await expect.poll(() => seen.loads, { timeout: 15_000 }).toBe(2);
    await expect(failed).toHaveCount(1, { timeout: 15_000 });
    await expect(status).toHaveText(FAILED_TEXT);
    await page.waitForTimeout(1500);
    expect(seen.loads).toBe(2);
    // A use on the reloaded page fails again (in place, or from the module map) and never reloads.
    await use();
    await expect(status).toHaveText(FAILED_TEXT);
    await page.waitForTimeout(1500);
    expect(seen.loads).toBe(2);
    await expect(failed).toHaveCount(1);
    // The message's reload, by hand, recovers once the chunk can load. Not asserted in WebKit,
    // whose memory cache keeps the refused chunk across reloads for a time that varies (above).
    if (browserName === "webkit") return;
    await page.unroute(refusedChunk);
    await page.reload();
    await share.click();
    await expect(page.locator("#copyLink")).toBeEnabled({ timeout: 15_000 });
    await expect(failed).toHaveCount(0);
    await expect(status).toHaveText(/^(ready|\d+ warnings?)$/);
  });

  test("a boot that succeeds never says it failed", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await expect(page.locator("html[data-boot-failed]")).toHaveCount(0);
  });

  test("a broken plan shows a status on the stage and a dot on Source; a fix clears both", async ({ page }) => {
    await page.goto(`/${await shareHash(BROKEN_PLAN)}`);
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    const status = page.locator("#status");
    await expect(status).toHaveClass(/\berr\b/);
    await expect(status).toBeVisible();
    // The message itself is `#statusText`'s; `#status` also holds its action, the dismiss button and
    // whitespace. In view mode the action goes to the errors (audit U2).
    await expect(page.locator("#statusText")).toHaveText(/^\d+ errors?$/);
    await expect(page.locator("#statusAction")).toHaveText("Show in source");
    // Over the stage, not in the header: a child of <main> (audit U5), inside the stage's box.
    expect(await status.evaluate((s) => s.parentElement?.tagName === "MAIN" && !s.closest("header"))).toBe(true);
    const [n, stage] = [(await status.boundingBox())!, (await page.locator(".pz-viewport").boundingBox())!];
    expect(n.x >= stage.x && n.x + n.width <= stage.x + stage.width && n.y >= stage.y, "over the stage").toBe(true);
    await expect(page.locator("#sourceToggle")).toHaveAttribute("data-status", "err");
    // Dismissible: the notice goes, the dot (where to look) stays.
    await page.getByRole("button", { name: "Dismiss this message" }).click();
    await expect(status).not.toHaveClass(/\bshow\b/);
    await expect(page.locator("#statusText")).toHaveText(/^\d+ errors?$/);
    await expect(page.locator("#sourceToggle")).toHaveAttribute("data-status", "err");

    // Fixed in the editor: the notice and the dot are gone, and nothing replaces them.
    await page.locator("#sourceToggle").click();
    await expect(page.locator(".cm-content")).toBeVisible();
    await setEditorSource(page, SIMPLE_PLAN);
    await expect(status).not.toHaveClass(/\berr\b/);
    await expect(status).not.toHaveClass(/\bshow\b/);
    await expect(page.locator("#sourceToggle")).not.toHaveAttribute("data-status");
    // Broken again in the editor: it comes back, undismissed.
    await setEditorSource(page, BROKEN_PLAN);
    await expect(status).toHaveClass(/\bshow\b/);
    await expect(status).toBeVisible();
    await expect(page.locator("#statusText")).toHaveText(/^\d+ errors?\.\s+Showing the previous plan\.$/);
    // In edit mode the drawer is beside it: no action.
    await expect(page.locator("#statusAction")).toBeHidden();
    await setEditorSource(page, SIMPLE_PLAN);
    await expect(page.locator("#statusText")).toHaveText(/^(ready|\d+ warnings?)$/);
  });

  test("a broken plan's Show in source opens the editor with the caret on its first error", async ({ page }) => {
    await page.goto(`/${await shareHash(BROKEN_PLAN)}`);
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    await page.locator("#statusAction").click();
    await expect(page.locator("html")).toHaveAttribute("data-mode", "edit");
    await expect(page.locator(".cm-content")).toBeFocused();
    // BROKEN_PLAN's one error is its misspelt `romo` statement; `.cm-activeLine` tracks the caret.
    await expect(page.locator(".cm-activeLine")).toContainText("romo");
    await expect(page.locator("#statusAction")).toBeHidden();
  });
});

/**
 * The output tabs, the persisted view preferences, and the two preview
 * interactions that tie the drawing back to the source.
 */
test.describe("output tabs", () => {
  test("each tab shows its own panel and hides the others", async ({ page }) => {
    await gotoEdit(page);

    for (const [tab, view] of [
      ["#tab-facts", "#factsView"],
      ["#tab-checks", "#checksView"],
      ["#tab-preview", "#preview"],
    ] as const) {
      await page.locator(tab).click();
      await expect(page.locator(view)).toHaveClass(/active/);
      await expect(page.locator(tab)).toHaveAttribute("aria-selected", "true");
      // Exactly one panel is active at a time.
      await expect(page.locator(".tabview.active")).toHaveCount(1);
    }
  });

  test("Facts is Describe and Takeoff, two sections of one panel", async ({ page }) => {
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await page.locator("#tab-facts").click();
    const facts = page.locator("#factsView");
    await expect(facts.getByRole("heading", { level: 3 })).toHaveText(["Describe", "Takeoff"]);
    await expect(facts.locator("#describe")).toBeVisible();
    await expect(facts.locator("#takeoffOutput table").first()).toBeVisible();
  });

  test("Checks is the review findings, Lint and Intent, sections of one panel", async ({ page }) => {
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await page.locator("#tab-checks").click();
    const checks = page.locator("#checksView");
    await expect(checks.locator(".checks-head")).toHaveText(/^Checks · default rules/);
    await expect(checks.getByRole("heading", { level: 3 })).toHaveText(["Lint", "Intent"]);
    for (const id of ["#lintProfile", "#lintOutput", "#intentSrc", "#intentRun"])
      await expect(checks.locator(id)).toBeVisible();
    // The Finish results region lives in the Lint section (shown once Finish has run).
    await expect(checks.locator("#lint #finishPanel")).toHaveCount(1);
  });

  test("Describe shows the semantic facts the CLI's `describe --json` returns", async ({ page }) => {
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await page.locator("#tab-facts").click();
    await expect(page.locator("#describe")).toContainText("Main");
    await expect(page.locator("#describe")).not.toBeEmpty();
  });

  test("Lint reports the clean-plan verdict, not an empty panel", async ({ page }) => {
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput .ok, #lintOutput .lintrow").first()).toBeVisible();
    await expect(page.locator("#lintCaption")).not.toBeEmpty();
  });

  test("Suggest offers advisory door/window statements for an unreachable room", async ({ page }) => {
    // A room with no door: `suggest` is exactly the affordance for this fault.
    const unreachable = `plan "E2E" {
  units mm
  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000 label "Bedroom"
}`;
    await gotoEdit(page, await shareHash(unreachable));
    await page.locator("#tab-checks").click();

    const suggest = page.locator("#suggest");
    await expect(suggest).toBeVisible();
    await suggest.click();
    await expect(page.locator("#suggestPanel")).toBeVisible();
    // Advisory, never applied: it proposes statements you choose to insert.
    await expect(page.locator("#suggestPanel")).not.toBeEmpty();
    // The note beside the heading is no larger than it (RM9.1056).
    const px = (selector: string) =>
      page.locator(`#suggestPanel ${selector}`).evaluate((el) => Number.parseFloat(getComputedStyle(el).fontSize));
    expect(await px(".repair-note")).toBeLessThan(await px(".repair-head strong"));
  });

  const kitchenBeside = (label: string) => `plan "E2E" {
  walls from rooms exterior 200 partition 100
  room id=a at (0,0) size 5000x4000 label "Kitchen" uses kitchen
  room id=b at (5000,0) size 4000x4000 label "${label}"
  door on a.top at center width 900
}`;
  /** No home's plan to the default rules, which leave its kitchen alone; `residential-basic` reports its window. */
  const CANTEEN = kitchenBeside("Staff room");

  // The default rules read a staff room as no home's, and so does what the editor picks (RM9.1056).
  test("a kitchen beside a staff room is offered no home's rule set", async ({ page }) => {
    await gotoEdit(page, await shareHash(CANTEEN));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput")).toContainText("W_ROOM_DISCONNECTED");
    await expect(page.locator("#lintProfile")).toHaveValue("");
    await expect(page.locator("#lintOutput")).not.toContainText("W_HABITABLE_NO_WINDOW");
  });

  test("a café written over a home is not left under the home's rule set the editor picked", async ({ page }) => {
    await gotoEdit(page, await shareHash(kitchenBeside("Store")));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintProfile")).toHaveValue("residential-basic");
    await expect(page.locator("#lintOutput")).toContainText("W_HABITABLE_NO_WINDOW");
    await setEditorSource(page, kitchenBeside("Cafe"));
    await expect(page.locator("#lintProfile")).toHaveValue("");
    // The list that came with the change is the home rules'; the one asked for next is not.
    await expect(page.locator("#lintOutput")).not.toContainText("W_HABITABLE_NO_WINDOW");
    await expect(page.locator("#lintOutput")).toContainText("W_ROOM_DISCONNECTED");
  });

  for (const width of [1280, 390]) {
    test(`Suggest answers a room with no door at all, and Lint reads the profile the visitor picks, at ${width} px (RM9.1017)`, async ({
      page,
    }) => {
      await gotoEdit(page, await shareHash(CANTEEN));
      // After the editor is on the page: a narrow page opens on the plan, with the editor hidden.
      await page.setViewportSize({ width, height: 844 });
      await page.locator(width < 500 ? '.mview[data-mview="checks"]' : "#tab-checks").click();
      await expect(page.locator("#lintProfile")).toHaveValue("");
      await expect(page.locator("#lintOutput")).toContainText("W_ROOM_DISCONNECTED");
      await expect(page.locator("#lintOutput")).not.toContainText("W_HABITABLE_NO_WINDOW");
      await page.locator("#lintProfile").selectOption("residential-basic");
      await expect(page.locator("#lintOutput")).toContainText("W_HABITABLE_NO_WINDOW");
      await expect(page.locator("#lintOutput")).toContainText("W_ROOM_DISCONNECTED");
      await page.locator("#suggest").click();
      const first = page.locator("#suggestPanel .sug-insert").first();
      await first.click();
      await expect(page.locator("#lintOutput")).not.toContainText("W_ROOM_DISCONNECTED");
      await expect(page.locator("#suggest")).toBeHidden();
    });
  }

  test("opening the editor on a drawn plan asks for one Lint list, of the profile the visitor picked (RM9.1017)", async ({
    page,
  }) => {
    const compiles = await countCompiles(page);
    await gotoEdit(page, await shareHash(CANTEEN));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput")).not.toContainText("W_HABITABLE_NO_WINDOW");
    await page.locator("#lintProfile").selectOption("residential-basic");
    await expect(page.locator("#lintOutput")).toContainText("W_HABITABLE_NO_WINDOW");
    // A new visit: the same address with another hash would not load the page again.
    await page.goto("about:blank");
    await page.goto(`/${await shareHash(CANTEEN)}`);
    await waitForPlan(page);
    await compiles.reset();
    await enterEdit(page);
    await waitForPlan(page);
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintOutput")).toContainText("W_HABITABLE_NO_WINDOW");
    // One for the editor, and one the Checks tab asks for as it opens.
    expect(await compiles()).toBeLessThanOrEqual(2);
  });

  // B and C open into each other, and no door leads to them. `uses` decides whether the plan reads as a home.
  const noWayIn = (uses: string) => `plan "E2E" {
  units mm
  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "A" uses ${uses}
  wall id=cross partition thickness 100 { (3000,2000) (6000,2000) }
  room id=b at (3000,0) size 3000x2000 label "B" uses office
  room id=c at (3000,2000) size 3000x2000 label "C" uses office
  door at (1500,0) width 900
  door on cross at 50% width 900
}`;
  /** Open the suggestions of {@link noWayIn} and mark the list, so that one drawn again is told apart. */
  const suggestions = async (page: Page) => {
    await gotoEdit(page, await shareHash(noWayIn("office")));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintProfile")).toHaveValue("");
    await page.locator("#suggest").click();
    const panel = page.locator("#suggestPanel");
    await expect(panel).toContainText("width 900");
    await panel.locator(".sug-group").evaluateAll((els) => {
      for (const el of els) el.setAttribute("data-old", "");
    });
    await expect(panel.locator("[data-old]")).not.toHaveCount(0);
    return panel;
  };

  test("Suggest is refreshed when the reader changes the lint profile", async ({ page }) => {
    const panel = await suggestions(page);
    await page.locator("#lintProfile").selectOption("accessibility-advisory");
    await expect(panel.locator("[data-old]")).toHaveCount(0);
    await expect(panel).toContainText("width 960");
  });

  test("Suggest is refreshed when the editor picks the lint profile itself", async ({ page }) => {
    const panel = await suggestions(page);
    await setEditorSource(page, noWayIn("living"));
    await expect(page.locator("#lintProfile")).toHaveValue("residential-basic");
    await expect(panel.locator("[data-old]")).toHaveCount(0);
    await expect(panel.locator(".sug-group")).not.toHaveCount(0);
  });

  test("Intent checks the plan against a brief the panel pre-fills", async ({ page }) => {
    await gotoEdit(page);
    await page.locator("#tab-checks").click();
    await expect(page.locator("#intentSrc")).not.toBeEmpty();
    // Opening the Checks tab runs the check once, so the Intent section is never empty.
    await expect(page.locator("#intentOutput")).not.toBeEmpty();

    await page.locator("#intentRun").click();
    await expect(page.locator("#intentOutput")).not.toBeEmpty();
  });
});

test.describe("persisted view preferences", () => {
  test("the render theme survives a reload", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    const before = await page.locator(".pz-stage svg").innerHTML();

    await openMore(page);
    await page.locator("#theme").selectOption("blueprint");
    // A render theme restyles the produced SVG, so the drawing must actually change.
    await expect.poll(async () => (await page.locator(".pz-stage svg").innerHTML()) !== before).toBe(true);

    await page.reload();
    await waitForPlan(page);
    await expect(page.locator("#theme")).toHaveValue("blueprint");
    // The drawing built into the page is in the default theme, so with a saved theme it is
    // hidden from the first paint (index.html's head script) instead of restyling in place.
    await expect(page.locator("html")).toHaveClass(/pg-other/);
  });

  test("the lint profile survives a reload, with its caption", async ({ page }) => {
    await gotoEdit(page);
    await page.locator("#tab-checks").click(); // the selector lives in the Checks tab's Lint section

    await page.locator("#lintProfile").selectOption("accessibility-advisory");
    await expect(page.locator("#lintCaption")).toContainText("850");

    await page.reload();
    await waitForPlan(page);
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lintProfile")).toHaveValue("accessibility-advisory");
    await expect(page.locator("#lintCaption")).toContainText("850");
  });

  test("the a11y toggle re-compiles but is DELIBERATELY not persisted", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    const before = await page.locator(".pz-stage svg").innerHTML();

    await openMore(page);
    await page.locator("#accessible").check();
    // Opt-in `<title>`/`<desc>`/`role="img"` metadata (ADR 0007) really lands…
    await expect.poll(async () => (await page.locator(".pz-stage svg").innerHTML()) !== before).toBe(true);
    await expect(page.locator(".pz-stage svg")).toHaveAttribute("role", "img");
    // …with its sentence, whose code loads with describe() and not with the drawing (RM9.510)…
    expect(await page.locator(".pz-stage svg desc").first().textContent()).toContain("floor plan");

    // …but unlike theme/lintProfile it is a per-session view switch with no
    // storage key. Pinned as ACTUAL behaviour, not as an endorsement: if it is
    // ever given a `KEYS.*` entry, this is the test that must change with it.
    await page.reload();
    await waitForPlan(page);
    await expect(page.locator("#accessible")).not.toBeChecked();
    await expect(page.locator(".pz-stage svg")).not.toHaveAttribute("role", "img");
  });

  test("the pane split ratio survives a reload", async ({ page }) => {
    await gotoEdit(page);
    await page.evaluate(() => localStorage.setItem("archlang.pg.split", "0.35"));
    await page.reload();
    await waitForPlan(page);
    await expect(page.locator("main")).toHaveCSS("grid-template-columns", /.+/);
    await expect(page.locator(".divider")).toHaveCSS("left", /.+/);
  });
});

test.describe("preview interactions", () => {
  test("clicking a drawn element jumps the editor caret to its source", async ({ page }) => {
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));

    // Put the caret on line 1 so any jump is observable. (`highlightActiveLine`
    // is in the extension set, so `.cm-activeLine` tracks the caret's line.)
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+Home");
    await expect(page.locator(".cm-activeLine")).toContainText('plan "E2E"');

    // `annotate: true` stamps data-span on every drawn primitive; click one.
    const annotated = page.locator(".pz-stage svg [data-span]").first();
    await expect(annotated).toHaveAttribute("data-span", /^\d+:\d+$/);
    await annotated.click({ force: true });

    await expect(page.locator(".cm-content")).toBeFocused();
    // The caret moved off line 1 to the statement that drew the thing clicked.
    await expect(page.locator(".cm-activeLine")).not.toContainText('plan "E2E"');
  });

  test("hovering a room shows a tooltip with its name, area and size", async ({ page }) => {
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);

    const tip = page.locator(".room-tip");
    await expect(tip).toBeHidden();

    // The single room fills the plan, so its centre is the viewport centre.
    const box = (await page.locator(".pz-viewport").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

    // Name · area · W × D: describe()'s net area and the room's centreline rectangle, each
    // saying which measure it is (written out from describe(), not through the app's formatter).
    const room = describe(SIMPLE_PLAN).rooms[0]!;
    expect(room.net_area_m2).toBeDefined();
    await expect(tip).toBeVisible();
    await expect(tip).toHaveText(`Main · ${room.net_area_m2} m² (net) · 6000 × 4000 mm (centreline)`);

    // Leaving the preview hides it again.
    await page.mouse.move(box.x + box.width / 2, box.y - 40);
    await expect(tip).toBeHidden();
  });

  test("clicking a room opens its facts card, which Escape closes", async ({ page }) => {
    await page.goto(`/${await shareHash(LANEWAY)}`);
    await waitForPlan(page);
    const d = describe(LANEWAY);
    const bed = d.rooms.find((r) => r.label === "Bedroom")!;
    // The Bedroom is a rectangle, so the middle of its box is on its floor.
    const inBed = () => screenPoint(page, bed.bbox.x + bed.bbox.w / 2, bed.bbox.y + bed.bbox.h / 2);
    await page.mouse.click(...(await inBed()));

    const card = page.getByRole("dialog", { name: "Bedroom" });
    await expect(card).toBeVisible();
    await expect(card).toContainText(`${bed.net_area_m2} m² (net)`);
    await expect(card).toContainText(`${bed.bbox.w} × ${bed.bbox.h} mm (centreline)`);
    await expect(card).toContainText(bed.uses.join(", "));
    for (const id of bed.adjacent) await expect(card).toContainText(d.rooms.find((r) => r.id === id)!.label!);
    const doors = d.doors.filter((x) => x.between.includes(bed.id)).length;
    const windows = d.windows.filter((x) => x.room === bed.id).length;
    await expect(card).toContainText(`${doors} door${doors === 1 ? "" : "s"} · ${windows} window`);
    // View mode: no editor, so no jump; the card has the focus, and Escape closes it.
    await expect(card.getByRole("button", { name: "Jump to source" })).toHaveCount(0);
    await expect(card).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();

    // A click off every room (on the sheet, outside the building) closes it too, and so does its ×.
    await page.mouse.click(...(await inBed()));
    await expect(card).toBeVisible();
    await page.mouse.click(...(await screenPoint(page, -1000, -1000)));
    await expect(card).toBeHidden();
    await page.mouse.click(...(await inBed()));
    await expect(card).toBeVisible();
    await card.getByRole("button", { name: "Close" }).click();
    await expect(card).toBeHidden();
  });

  test("the keyboard alone opens a room's card from the Rooms list (card PG.1)", async ({ page }) => {
    await page.goto(`/${await shareHash(LANEWAY)}`);
    await waitForPlan(page);
    const d = describe(LANEWAY);
    const bed = d.rooms.find((r) => r.label === "Bedroom")!;
    const box = page.locator(".room-index");
    const toggle = box.locator(".ri-toggle");
    // Out of sight until the focus reaches it, as a skip link is: the clip is on the wrapper (a 1 px
    // box), so measure the wrapper, never the button inside it.
    await expect(toggle).toBeAttached();
    await expect.poll(async () => (await box.boundingBox())?.width ?? 0).toBeLessThanOrEqual(1.5);

    // Tab from the page's start to the Rooms control; no pointer and no scripted focus from here on.
    for (let i = 0; i < 120 && !(await toggle.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(toggle).toBeFocused();
    await expect
      .poll(async () => (await box.boundingBox())?.width ?? 0, { message: "drawn with the focus" })
      .toBeGreaterThan(20);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");

    // Enter opens the list: every room on the storey, by name, in describe()'s order.
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const list = page.getByRole("list", { name: "Rooms in the drawing" });
    await expect(list.getByRole("button")).toHaveText(d.rooms.map((r) => r.label || r.id));
    // Escape closes the list and leaves the focus on the control.
    await page.keyboard.press("Escape");
    await expect(list).toBeHidden();
    await expect(toggle).toBeFocused();

    // Space opens it again; Tab down to the Bedroom and Enter opens its card.
    await page.keyboard.press("Space");
    await expect(list).toBeVisible();
    const bedButton = list.getByRole("button", { name: "Bedroom", exact: true });
    for (let i = 0; i < d.rooms.length && !(await bedButton.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press("Tab");
    }
    await expect(bedButton).toBeFocused();
    await page.keyboard.press("Enter");

    // The same card a click opens, with its focus rules: it takes the focus, Escape closes it, and
    // the focus goes back to where the reader was (the Rooms control; the list has closed).
    const card = page.getByRole("dialog", { name: "Bedroom" });
    await expect(card).toBeVisible();
    await expect(card).toContainText(`${bed.net_area_m2} m² (net)`);
    await expect(card).toBeFocused();
    await expect(list).toBeHidden();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    await expect(toggle).toBeFocused();
  });

  test("in edit mode a room picked from the Rooms list takes the focus off the editor (card PG.1)", async ({
    page,
  }) => {
    await gotoEdit(page, await shareHash(LANEWAY));
    const editor = page.locator(".cm-content");
    await editor.click();
    await expect(editor).toBeFocused();
    const toggle = page.locator(".room-index .ri-toggle");
    // This case starts at the control; the Tab-from-page-load path is the case above.
    await toggle.focus();
    await page.keyboard.press("Enter");
    const list = page.getByRole("list", { name: "Rooms in the drawing" });
    await expect(list).toBeVisible();
    await list.getByRole("button", { name: "Bedroom", exact: true }).focus();
    await page.keyboard.press("Enter");

    // A click in edit mode leaves the caret in the editor; a keyboard pick moves the focus to the card.
    const card = page.getByRole("dialog", { name: "Bedroom" });
    await expect(card).toBeVisible();
    await expect(card).toBeFocused();
    await expect(editor).not.toBeFocused();
    await page.keyboard.press("Escape");
    await expect(card).toBeHidden();
    // Back on the control the reader came from, not in the editor.
    await expect(toggle).toBeFocused();
  });

  test("in edit mode a room's card jumps to the statement that drew it", async ({ page }) => {
    await gotoEdit(page, await shareHash(LANEWAY));
    const bed = describe(LANEWAY).rooms.find((r) => r.label === "Bedroom")!;
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.mouse.click(...(await screenPoint(page, bed.bbox.x + bed.bbox.w / 2, bed.bbox.y + bed.bbox.h / 2)));
    const card = page.getByRole("dialog", { name: "Bedroom" });
    await expect(card).toBeVisible();
    // The editor keeps the focus the click gave it; the card offers the room's own statement.
    await page.keyboard.press("ControlOrMeta+Home");
    await expect(page.locator(".cm-activeLine")).not.toContainText(`id=${bed.id}`);
    await card.getByRole("button", { name: "Jump to source" }).click();
    await expect(page.locator(".cm-content")).toBeFocused();
    await expect(page.locator(".cm-activeLine")).toContainText(`room id=${bed.id}`);
  });

  test("the facts line is describe()'s totals for Laneway House, with its source's line count", async ({ page }) => {
    await page.goto(`/${await shareHash(LANEWAY)}`);
    await waitForPlan(page);
    const t = describe(LANEWAY).totals;
    const lines = LANEWAY.split(/\r\n|\r|\n/).length - (/[\r\n]$/.test(LANEWAY) ? 1 : 0);
    expect(t.net_floor_area_m2).toBeDefined();
    await expect(page.locator("#facts")).toHaveText(
      `${lines} lines of ArchLang → ${t.rooms} rooms · total floor area ${t.net_floor_area_m2} m² inside the walls`,
    );
  });

  test("the zoom controls change the stage transform", async ({ page }) => {
    // Opened on a plan with no `paper`, whose first view IS the whole-drawing fit. A plan on
    // `paper` (Riverside House, card SR4c) opens framed on its drawing and FIT fits its whole sheet,
    // so there FIT does not return to the first view by design (boot.spec covers that case).
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    const stage = page.locator(".pz-stage");
    const fitted = await stage.evaluate((el) => el.style.transform);

    await page.locator("button[data-pz='in']").click();
    await expect.poll(() => stage.evaluate((el) => el.style.transform)).not.toBe(fitted);

    await page.locator("button[data-pz='fit']").click();
    await expect.poll(() => stage.evaluate((el) => el.style.transform)).toBe(fitted);
  });
});

test.describe("saved snapshots", () => {
  test("saves the current source under a name and restores it later", async ({ page }) => {
    // Nothing asks for a name (audit U6): the plan's name and the time name the snapshot.
    let dialogs = 0;
    page.on("dialog", (d) => {
      dialogs++;
      void d.dismiss();
    });

    await gotoEdit(page);
    await setEditorSource(page, SIMPLE_PLAN);

    const pop = page.locator(".snap-pop");
    const tools = page.locator("#more");
    const toolsOpen = () => tools.evaluate((d) => (d as HTMLDetailsElement).open);
    await openMore(page);
    await page.locator("#saved").click();
    await expect(pop).toBeVisible();
    await expect(pop.locator(".snap-empty")).toBeVisible();
    // The popover belongs to More: the menu stays open beside it.
    expect(await toolsOpen()).toBe(true);

    // A click inside the popover is a click inside More: both stay open.
    await pop.locator(".snap-save").click();
    await expect(pop.locator(".snap-row")).toHaveCount(1);
    await expect(pop.locator(".snap-name")).toHaveText(/^Edited plan · \d\d:\d\d$/);
    expect(dialogs, "no prompt").toBe(0);
    await expect(pop).toBeVisible();
    expect(await toolsOpen()).toBe(true);

    // Closing More closes the popover with it: never a popover floating over a closed menu.
    await page.locator("#more > summary").click();
    await expect.poll(toolsOpen).toBe(false);
    await expect(pop).toBeHidden();

    // Escape closes both as well.
    await openMore(page);
    await page.locator("#saved").click();
    await expect(pop).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(pop).toBeHidden();
    await expect.poll(toolsOpen).toBe(false);

    // Edit away from the saved plan, then restore it.
    await setEditorSource(page, SIMPLE_PLAN.replace('label "Main"', 'label "Elsewhere"'));
    await expect(page.locator(".cm-content")).toContainText("Elsewhere");

    await openMore(page);
    await page.locator("#saved").click();
    await pop.locator(".snap-restore").first().click();
    await expect(page.locator(".cm-content")).toContainText('label "Main"');
    await expect(page.locator(".cm-content")).not.toContainText("Elsewhere");
    await expect(pop).toBeHidden(); // restoring closes the popover
    // …and says so, with a way back.
    await expect(page.locator("#statusText")).toHaveText(/^Restored “Edited plan · \d\d:\d\d”$/);
    await expect(page.locator("#statusAction")).toHaveText("Undo");
  });

  test("Saved opens in view mode, and a delete says so with an Undo", async ({ page }) => {
    await page.goto("/");
    await waitForPlan(page);
    await openMore(page);
    await page.locator("#saved").click();
    const pop = page.locator(".snap-pop");
    await expect(pop).toBeVisible();
    // The list opens where it is: no editor for it (audit U6).
    await expect(page.locator("html")).toHaveAttribute("data-mode", "view");
    await expect(pop.locator(".snap-empty")).toHaveText(
      "No saved plans yet. Save current keeps this plan in this browser only.",
    );
    await pop.locator(".snap-save").click();
    await expect(pop.locator(".snap-row")).toHaveCount(1);
    // The delete is a word, not the cross every Close wears.
    const del = pop.locator(".snap-del");
    await expect(del).toHaveText("Delete");
    await del.click();
    await expect(pop.locator(".snap-row")).toHaveCount(0);
    const name = splitLabel(DEFAULT_PLAN.label).name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    await expect(page.locator("#statusText")).toHaveText(new RegExp(`^Deleted “${name} · \\d\\d:\\d\\d”$`));
    await page.keyboard.press("Escape"); // the menu shuts, the notice stays
    await page.locator("#statusAction").click();
    await openMore(page);
    await page.locator("#saved").click();
    await expect(pop.locator(".snap-row")).toHaveCount(1);
  });
});

/**
 * View mode's Plan ↔ 3D crossfade (card PG5b): the view coming on screen fades in (`.pg-fade-in`,
 * an opacity animation), and under reduced motion it is instant. Checked by the end state, never
 * the timing: the class came and went, the view is fully opaque, no box moved, the focus stayed on
 * the switch, and the first open's playback still started on its own.
 */
test.describe("Plan ↔ 3D crossfade (card PG5b)", () => {
  /** Record every class the two views wear from now on. */
  const watchFades = (page: Page) =>
    page.evaluate(() => {
      const seen: string[] = [];
      (window as unknown as { __fades: string[] }).__fades = seen;
      for (const id of ["preview", "preview3d"]) {
        const el = document.getElementById(id)!;
        new MutationObserver(() => {
          if (el.classList.contains("pg-fade-in")) seen.push(id);
        }).observe(el, { attributes: true, attributeFilter: ["class"] });
      }
    });
  const fades = (page: Page) => page.evaluate(() => (window as unknown as { __fades: string[] }).__fades);
  const settled = (page: Page, id: string) =>
    page.locator(`#${id}`).evaluate((el) => ({
      opacity: getComputedStyle(el).opacity,
      animations: el.getAnimations().length,
      fading: el.classList.contains("pg-fade-in"),
    }));

  test.describe("normal motion", () => {
    test.use({ reducedMotion: "no-preference" });

    test("the incoming view fades in and settles fully opaque, the switch keeping the focus", async ({ page }) => {
      await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
      await waitForPlan(page);
      // The first paint never fades: the drawing built into the page is simply there.
      expect(await settled(page, "preview")).toEqual({ opacity: "1", animations: 0, fading: false });
      const stage = (await page.locator(".pz-viewport").boundingBox())!;
      await watchFades(page);
      await page.locator("#view3d").focus();
      await page.keyboard.press("Enter");
      await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
      await expect(page.locator("#view3d")).toBeFocused();
      await expect.poll(() => settled(page, "preview3d")).toEqual({ opacity: "1", animations: 0, fading: false });
      expect(await fades(page)).toEqual(["preview3d"]);
      // The first open's playback starts on its own, as it does without the fade.
      const scrub = page.locator('#preview3d [data-role="scrub"]');
      await expect.poll(async () => Number(await scrub.inputValue()), { timeout: 10_000 }).toBeLessThan(0.9);
      // Back to the drawing: it fades in too, into the same box.
      await page.keyboard.press("Shift+Tab");
      await expect(page.locator("#viewPlan")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(page.locator("#preview")).toHaveClass(/\bactive\b/);
      await expect(page.locator("#viewPlan")).toBeFocused();
      await expect.poll(() => settled(page, "preview")).toEqual({ opacity: "1", animations: 0, fading: false });
      expect(await fades(page)).toEqual(["preview3d", "preview"]);
      expect(await page.locator(".pz-viewport").boundingBox(), "no layout shift").toEqual(stage);
    });

    test("a `&3d` link's first paint never fades (review follow-up)", async ({ page }) => {
      // Recorded from the very first script on: the 3D view opens while the page still boots.
      await page.addInitScript(() => {
        const seen: string[] = [];
        (window as unknown as { __fades: string[] }).__fades = seen;
        new MutationObserver(() => {
          for (const id of ["preview", "preview3d"])
            if (document.getElementById(id)?.classList.contains("pg-fade-in")) seen.push(id);
        }).observe(document, { attributes: true, attributeFilter: ["class"], subtree: true });
      });
      await page.goto(`/${await shareHash(SIMPLE_PLAN)}&3d`);
      await expect(page.locator("html[data-booting]")).toHaveCount(0, { timeout: 15_000 });
      await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
      expect(await fades(page), "no fade on the first paint").toEqual([]);
      expect(await settled(page, "preview3d")).toEqual({ opacity: "1", animations: 0, fading: false });
    });

    test("a quick Plan → 3D → Plan leaves no fade class behind (review follow-up)", async ({ page }) => {
      await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
      await waitForPlan(page);
      // Both presses inside one task: the 3D view is hidden long before its 180 ms fade ends.
      await page.evaluate(() => {
        document.getElementById("view3d")!.click();
        document.getElementById("viewPlan")!.click();
      });
      await expect(page.locator("#preview")).toHaveClass(/\bactive\b/);
      await expect.poll(() => settled(page, "preview")).toEqual({ opacity: "1", animations: 0, fading: false });
      await expect(page.locator(".pg-fade-in")).toHaveCount(0);
      // …so a later edit-mode tab change fades nothing.
      await page.locator("#sourceToggle").click();
      await expect(page.locator("html")).toHaveAttribute("data-mode", "edit");
      await page.locator("#tab-preview3d").click();
      await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
      await expect(page.locator(".pg-fade-in")).toHaveCount(0);
    });

    test("edit mode's tabs never fade", async ({ page }) => {
      await gotoEdit(page);
      await watchFades(page);
      await page.locator("#tab-preview3d").click();
      await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
      await page.locator("#tab-facts").click();
      await page.locator("#tab-preview").click();
      expect(await fades(page)).toEqual([]);
    });
  });

  test.describe("reduced motion", () => {
    test.use({ reducedMotion: "reduce" });

    test("the switch is instant: no fade class, no animation, either way", async ({ page }) => {
      await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
      await waitForPlan(page);
      await watchFades(page);
      await page.locator("#view3d").click();
      await expect(page.locator("#preview3d")).toHaveClass(/\bactive\b/);
      expect(await settled(page, "preview3d")).toEqual({ opacity: "1", animations: 0, fading: false });
      await page.locator("#viewPlan").click();
      await expect(page.locator("#preview")).toHaveClass(/\bactive\b/);
      expect(await settled(page, "preview")).toEqual({ opacity: "1", animations: 0, fading: false });
      expect(await fades(page)).toEqual([]);
      await expect(page.locator("#viewPlan")).toBeFocused();
    });
  });
});
