/**
 * No first drawing waits for `describe()`: its chunk loads once a plan is drawn, and the facts follow
 * (main.ts `factsLanded`, compile-worker.ts `runFactsJob`). The job and its client are held to the
 * same in `playground/test/compile-worker.test.ts`; that no path to a first drawing carries the
 * chunk, in preview3d.spec.ts ("startup chunks"); a refused chunk, in embed.spec.ts.
 */
import { expect, type Page, test } from "@playwright/test";
import { JOINT_ON_BOTH, pickPlan, SIMPLE_PLAN, shareHash, waitForPlan } from "./fixtures.js";

const CHUNK = /\/assets\/describe-[\w-]+\.js(?:\?.*)?$/;

/** Hold the describe chunk until `release()`. */
async function hold(page: Page): Promise<() => void> {
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(CHUNK, async (route) => {
    await held;
    await route.continue();
  });
  return release;
}
const pending = (page: Page) => page.locator('html[data-facts="pending"]');
const box = (page: Page) =>
  page.locator("#factsRow").evaluate((el) => {
    const { y, height } = el.getBoundingClientRect();
    return { y, height };
  });

test.describe("the first drawing does not wait for describe()", () => {
  test("a link draws while the chunk is held; the facts line keeps its place until they come", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    const release = await hold(page);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    await expect(page.locator("html[data-booting]")).toHaveCount(0);
    await expect(page.locator("#copyLink")).toBeEnabled();
    await expect(page.locator("#facts")).not.toContainText("room");
    await expect(page.locator("#facts")).not.toContainText("fix the errors");
    const before = await box(page);
    release();
    await waitForPlan(page);
    await expect(page.locator("#facts")).toContainText("1 room ·");
    expect(await box(page), "the facts row did not move").toEqual(before);
    expect(errors).toEqual([]);
  });

  test("the storey picked while the facts are owed stays, and the facts are of it", async ({ page }) => {
    const release = await hold(page);
    await page.goto(`/${await shareHash(JOINT_ON_BOTH)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    const second = page
      .locator("#storeys button")
      .filter({ hasText: /2|First/ })
      .first();
    await second.click();
    await expect(second).toHaveAttribute("aria-pressed", "true");
    release();
    await waitForPlan(page);
    await expect(second).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#facts")).toContainText("level 2");
  });

  test("another plan opened meanwhile: only its own facts are said", async ({ page }) => {
    const release = await hold(page);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    const stage = page.locator(".pz-stage svg");
    await expect(stage).toContainText("Main");
    // Every text the facts line holds from here on, so facts that came and went are seen too.
    await page.locator("#facts").evaluate((el) => {
      const said: string[] = [el.textContent ?? ""];
      (window as unknown as { __said: string[] }).__said = said;
      new MutationObserver(() => said.push(el.textContent ?? "")).observe(el, {
        childList: true,
        characterData: true,
        subtree: true,
      });
    });
    await pickPlan(page, "Studio (1BR)");
    // The other plan is drawn and its facts are owed in their turn, before any facts can come.
    await expect(stage).toContainText("Bath");
    await expect(stage).not.toContainText("Main");
    await expect(pending(page)).toHaveCount(1);
    release();
    await waitForPlan(page);
    await expect(page.locator("#facts")).toContainText("4 rooms ·");
    const said = await page.evaluate(() => (window as unknown as { __said: string[] }).__said);
    expect(said.at(-1), "the log saw the facts come").toContain("4 rooms ·");
    expect(
      said.filter((t) => /\b1 room\b/.test(t)),
      "the first plan's facts were never said",
    ).toEqual([]);
  });

  test("the Paths layer pressed first draws its walks when they come, with no refit", async ({ page }) => {
    const release = await hold(page);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    await page.locator('[data-pz="paths"]').click();
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    const stage = page.locator(".pz-stage");
    const view = await stage.getAttribute("style");
    const drawn = await stage.locator("svg").innerHTML();
    release();
    await waitForPlan(page);
    await expect.poll(() => stage.locator("svg").innerHTML()).not.toBe(drawn);
    expect(await stage.getAttribute("style")).toBe(view);
  });
});
