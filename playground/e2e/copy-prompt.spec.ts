import { expect, type Page, test } from "@playwright/test";
import { emulateConnection, openMakeOwn, SAVE_DATA, shareHash, waitForPlan, watchStatus } from "./fixtures.js";

/*
 * Copy for LLM and the fix texts it quotes (card RM9.447). The texts are a chunk of their own
 * (playground/src/fix-text.ts), loaded after the first render when the browser is idle, or, under
 * Save-Data or on 2g, when a button that copies a prompt is pointed at, focused or pressed.
 * Untagged for `@prod`: these write the clipboard.
 */

const FIX_TEXT_CHUNK = /\/assets\/fix-text-[\w-]+\.js(?:\?.*)?$/;

/** One warning, whose fix text the prompt quotes: a plan with no diagnostics needs no fix texts. */
const WARNED = `plan "Warned" {
  units mm
  wall id=w exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=main at (0,0) size 6000x4000 label "Main"
  door at (3000,2000) width 900
}`;
const FIX = "fix: Move the door onto a wall";

/** The URLs of the fix-text chunk asked for so far. */
function watchFixText(page: Page): string[] {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (FIX_TEXT_CHUNK.test(r.url())) seen.push(r.url());
  });
  return seen;
}

/** What is on the clipboard, by pasting it: reading it takes a permission Firefox and WebKit do not grant. */
async function pasted(page: Page): Promise<string> {
  await page.evaluate(() => {
    const box = document.createElement("textarea");
    box.id = "e2ePaste";
    document.body.append(box);
  });
  const box = page.locator("#e2ePaste");
  await box.focus();
  await page.keyboard.press("ControlOrMeta+v");
  await expect(box).not.toHaveValue("");
  return box.inputValue();
}

test.describe("Copy for LLM and its fix texts", () => {
  // `@engines`: Safari lets a page write to the clipboard only in the press itself, so the write must
  // start before the texts are in (copy-text.ts); a write after the wait is refused there.
  test("a press before the fix texts are in still copies them", { tag: "@engines" }, async ({ page }) => {
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    await page.route(FIX_TEXT_CHUNK, async (route) => {
      await held;
      await route.continue();
    });
    const asked = watchFixText(page);
    // The plan is drawn, and its page up, with the texts still on their way: no render waits for them.
    await page.goto(`/${await shareHash(WARNED)}`);
    await waitForPlan(page);
    const status = await watchStatus(page);
    await openMakeOwn(page);
    await page.locator("#copyLlm").click();
    await status.expectFlash("Preparing the prompt…");
    await expect.poll(() => asked.length).toBeGreaterThan(0);
    // Longer than an engine keeps a press fresh for a write made after it (WebKit: about a second).
    await page.waitForTimeout(2000);
    await expect(page.locator("#statusText")).toHaveText("Preparing the prompt…");
    release();
    await status.expectFlash("LLM prompt copied");
    const prompt = await pasted(page);
    expect(prompt).toContain('plan "Warned"');
    expect(prompt).toContain("W_DOOR_OFF_WALL");
    expect(prompt).toContain(FIX);
  });

  test("once loaded on idle, Copy for LLM works offline", async ({ page, context }) => {
    const loaded = page.waitForResponse((r) => FIX_TEXT_CHUNK.test(r.url()) && r.ok());
    await page.goto(`/${await shareHash(WARNED)}`);
    await waitForPlan(page);
    await (await loaded).finished(); // no pointer, focus or press asked for it
    await openMakeOwn(page);
    await context.setOffline(true);
    const status = await watchStatus(page);
    await page.locator("#copyLlm").click();
    await status.expectFlash("LLM prompt copied");
    expect(await pasted(page)).toContain(FIX);
  });

  test("says so when the fix texts do not load, and the next press asks again", async ({ page }) => {
    await page.route(FIX_TEXT_CHUNK, (route) => route.abort());
    await page.goto(`/${await shareHash(WARNED)}`);
    await waitForPlan(page);
    const status = await watchStatus(page);
    await openMakeOwn(page);
    await page.locator("#copyLlm").click();
    await status.expectFlash(
      "Couldn't copy the prompt: its fix texts did not load. Check the connection and press again, or reload the page",
    );
    await page.unroute(FIX_TEXT_CHUNK);
    await openMakeOwn(page);
    await page.locator("#copyLlm").click();
    await status.expectFlash("LLM prompt copied");
    expect(await pasted(page)).toContain(FIX);
  });

  for (const [name, connection] of [
    ["Save-Data", SAVE_DATA],
    ["a 2g connection", { saveData: false, effectiveType: "2g" }],
  ] as const) {
    for (const [how, target, approach] of [
      ["hover", "#copyLlm", (p: Page) => p.locator("#copyLlm").hover()],
      ["focus", "#copyLlm", (p: Page) => p.locator("#copyLlm").focus()],
      ["press", "#copyLlm", (p: Page) => p.locator("#copyLlm").dispatchEvent("pointerdown")],
      ["hover", "a chat link", (p: Page) => p.locator("#makeOwnDialog a[data-chat-host]").first().hover()],
    ] as const) {
      test(`under ${name} the fix texts wait for a ${how} on ${target}`, async ({ page }) => {
        await emulateConnection(page, connection);
        const asked = watchFixText(page);
        await page.goto(`/${await shareHash(WARNED)}`);
        await waitForPlan(page);
        // By the keyboard, so the sheet does not open with the pointer over one of its buttons.
        await page.locator("#makeOwn").focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("#copyLlm")).toBeVisible();
        // Well past the browser's first idle time: the drawing and the open sheet asked for nothing.
        await page.waitForTimeout(1500);
        expect(asked).toEqual([]);
        await approach(page);
        await expect.poll(() => asked.length).toBeGreaterThan(0);
      });
    }
  }
});
