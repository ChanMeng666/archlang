/**
 * No first drawing waits for `describe()`: its chunk loads once a plan is drawn, and the facts follow
 * (main.ts `factsLanded`, compile-worker.ts `runFactsJob`). The job and its client are held to the
 * same in `playground/test/compile-worker.test.ts`; that no path to a first drawing carries the
 * chunk, in preview3d.spec.ts ("startup chunks"); a refused chunk, in embed.spec.ts.
 */
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import type * as Core from "../../dist/index.js";
import { KEYS } from "../src/storage.js";
import {
  countCompiles,
  downloadFromShare,
  gotoEdit,
  JOINT_ON_BOTH,
  openMore,
  pickPlan,
  setEditorSource,
  SIMPLE_PLAN,
  shareHash,
  waitForPlan,
} from "./fixtures.js";

const CHUNK = /\/assets\/describe-[\w-]+\.js(?:\?.*)?$/;

const SITE_CHUNK = /\/assets\/site-keeps-core-[\w-]+\.js(?:\?.*)?$/;
const SURVEY = SIMPLE_PLAN.replace("grid 100", "site { terrain { tri (0,0,0) (16000,0,0) (0,16000,0) } }");
const LOT = SIMPLE_PLAN.replace(
  "grid 100",
  "site { boundary (-500,-500) (8000,-500) (8000,6000) (-500,6000) }\n  keep site coverage max 90%",
);

/** Hold a chunk until `release()`, or fail it with `release(true)`. */
async function hold(page: Page, chunk = CHUNK): Promise<(fail?: boolean) => void> {
  let release!: (fail?: boolean) => void;
  const held = new Promise<boolean | undefined>((resolve) => {
    release = resolve;
  });
  await page.route(chunk, async (route) => {
    if (await held) await route.abort();
    else await route.continue();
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
  test("the compile worker loads the survey reader by URL while describe is held", async ({ page }) => {
    const release = await hold(page);
    try {
      await page.goto(`/${await shareHash(SURVEY)}`);
      await expect(pending(page)).toHaveCount(1);
      await expect(page.locator(".pz-stage svg")).toContainText("Main");
      await expect(page.locator("#statusText")).not.toContainText("Terrain checks did not load");
      // A page fallback can draw the same SVG. Inspect the worker's own realm and request.
      await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
      const worker = page.workers().find((w) => /\/assets\/compile-worker-/.test(w.url()));
      expect(worker).toBeDefined();
      const read = await worker!.evaluate(() => ({
        reader: typeof (globalThis as Record<string, unknown>).__archlangSiteKeeps,
        describe: typeof (globalThis as Record<string, unknown>).__archlangDescribe,
        resources: performance.getEntriesByType("resource").map((entry) => entry.name),
      }));
      expect(read.reader).toBe("function");
      expect(read.describe).toBe("undefined");
      expect(read.resources.some((url) => SITE_CHUNK.test(url))).toBe(true);
    } finally {
      release();
    }
    await waitForPlan(page);
    await expect(page.locator("#facts")).toContainText("1 room");
  });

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

  test("the facts keep the drawing in place, and every width shows the counts and the area", async ({ page }) => {
    const flat = readFileSync(new URL("../../examples/two-bed.arch", import.meta.url), "utf8");
    await page.setViewportSize({ width: 1084, height: 844 });
    const release = await hold(page);
    await page.goto(`/${await shareHash(flat)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const stage = page.locator(".pz-viewport");
    const before = await stage.boundingBox();
    expect(before).not.toBeNull();
    release();
    await waitForPlan(page);
    const line = page.locator("#facts").getByRole("note");
    const text =
      "74 lines of ArchLang → 4 rooms · 1 other space (Hall) · total floor area 72.48 m² inside the walls · halls are not counted as rooms";
    await expect(line).toHaveText(text);
    expect(await stage.boundingBox()).toEqual(before);
    // A screen reader hears what a desktop shows, at every width.
    await expect(line).toHaveAccessibleName(text);

    // The whole sentence from 58em of facts at 12px, plus the two 4px gutters. Exercise both sides.
    const firstWhole = 704;
    for (const width of [320, 390, firstWhole - 1, firstWhole, 1120, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      const seen = await line.evaluate(async (el) => {
        await document.fonts.ready;
        const spans = Array.from(el.children);
        return {
          short: getComputedStyle(el, "::after").content,
          clipped: spans.filter((span) => getComputedStyle(span).clipPath !== "none").length,
          cut: spans.map((span) => span.scrollWidth > span.clientWidth),
          count: el.childNodes[1]?.textContent,
          client: el.clientWidth,
          scroll: el.scrollWidth,
        };
      });
      const at = `facts at ${width}px (scroll ${seen.scroll}, client ${seen.client})`;
      expect(seen.client, at).toBeGreaterThan(0);
      expect(seen.scroll, at).toBeLessThanOrEqual(seen.client);
      expect(seen.count, at).toBe("4 rooms · 1 other space");
      if (width < firstWhole) {
        expect(seen.clipped, at).toBe(4);
        expect(seen.short, at).toContain("72.48 m² inside the walls");
      } else {
        expect(seen.short, at).toBe("none");
        expect(seen.clipped, at).toBe(0);
        // Why the hall is no room takes what the counts and the area leave (RM9.884), and has it all here from 1120.
        expect(seen.cut, at).toEqual([false, false, false, width < 1120]);
      }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    await line.focus();
    await expect(line.locator("span").last()).toBeInViewport({ ratio: 1 });
  });

  test("a phone reads why a space is no room over the open number panel, in no more rows than before", async ({
    page,
  }) => {
    const flat = readFileSync(new URL("../../examples/knob-flat.arch", import.meta.url), "utf8");
    for (const size of [
      { width: 390, height: 844 },
      { width: 320, height: 568 },
    ]) {
      await page.setViewportSize(size);
      await page.goto(`/${await shareHash(flat)}`);
      await waitForPlan(page);
      const row = page.locator(".facts-row");
      expect((await row.boundingBox())!.height, "one line of text").toBeLessThan(40);
      await page.locator(".knobs-head").click();
      const line = page.locator("#facts .facts-line");
      await line.focus();
      await expect(line).toContainText("Entry is a hall, so it is not counted as a room");
      expect((await row.boundingBox())!.height).toBeLessThan(40);
      const covered = await line.evaluate((el) => {
        const r = el.getBoundingClientRect();
        return [r.top + 3, (r.top + r.bottom) / 2, r.bottom - 3].filter(
          (y) => !el.contains(document.elementFromPoint(r.left + r.width / 2, y)),
        );
      });
      expect(covered, `${size.width}px`).toEqual([]);
    }
  });

  test("long names of other spaces give way before the area does", async ({ page }) => {
    const names = ["North", "South", "East", "West"].map((n) => `${n} corridor to the garden`);
    const plan = `plan "Halls" {\n  units mm\n${names
      .map((n, i) => `  room at (${i * 2000},0) size 2000x3000 label "${n}" uses hall`)
      .join("\n")}\n}`;
    await page.setViewportSize({ width: 1120, height: 844 });
    await page.goto(`/${await shareHash(plan)}`);
    await waitForPlan(page);
    const line = page.locator("#facts .facts-line");
    await expect(line).toContainText(`4 spaces (${names.join(", ")}) · total floor area 24 m² inside the walls`);
    const cut = () => line.locator("span").evaluateAll((els) => els.map((el) => el.scrollWidth > el.clientWidth));
    expect((await cut()).slice(0, 3)).toEqual([false, true, false]);
    // scrollWidth is a whole number; an ellipsis needs only a fraction of a pixel.
    const area = line.locator("span").nth(2);
    const short = await area.evaluate((el) => {
      const text = document.createRange();
      text.selectNodeContents(el);
      return text.getBoundingClientRect().width - el.getBoundingClientRect().width;
    });
    expect(short).toBeLessThanOrEqual(0.01);
    await expect(area).toBeInViewport({ ratio: 1 });
    await line.focus();
    await expect(line.locator("span").nth(1)).toBeInViewport({ ratio: 1 });
    await expect(line.locator("span").last()).toBeInViewport({ ratio: 1 });
  });

  test("a phone says which storey its area is of", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(
      `/${await shareHash(`plan "Two" {
  units mm
  level 0 { room at (0,0) size 4000x3000 }
  level 1 { room at (0,0) size 5000x3000 }
}`)}`,
    );
    await waitForPlan(page);
    const line = page.locator("#facts .facts-line");
    const shown = () => line.evaluate((el) => getComputedStyle(el, "::after").content);
    expect(await shown()).toContain("level 0: 12 m² inside the walls");
    await page.locator("#view3d").click();
    await expect.poll(shown).toContain("all 2 storeys: 27 m² inside the walls");
  });

  test("a long plain line fits in full for the current level and for all storeys", async ({ page }) => {
    const floors = `plan "Two floors" {
  units mm
  level 0 {
    room at (0,0) size 9325x10000
    for i in 0..7 { room at (10000,i*1000) size 1000x1000 }
  }
  level 1 {
    room at (0,0) size 10000x10000
  }
}${"\n".repeat(91)}`;
    await page.setViewportSize({ width: 1085, height: 844 });
    const release = await hold(page);
    await page.goto(`/${await shareHash(floors)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    const before = await box(page);
    release();
    await waitForPlan(page);
    expect(await box(page)).toEqual(before);

    const line = page.locator("#facts .facts-line");
    const fits = async (text: string) => {
      await expect(line).toHaveText(text);
      for (const width of [1085, 1100, 1155]) {
        await page.setViewportSize({ width, height: 844 });
        expect(
          await line.evaluate((el) => [el, ...el.children].every((box) => box.scrollWidth <= box.clientWidth)),
          `${text} at ${width}px`,
        ).toBe(true);
      }
    };
    await fits("100 lines of ArchLang → 8 rooms · total floor area 100.25 m² inside the walls · level 0");
    await page.locator("#view3d").click();
    await fits("100 lines of ArchLang → 9 rooms · total floor area 200.25 m² inside the walls · all 2 storeys");
  });

  test("the row grows with doubled type while waiting and after the facts arrive", async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 844 });
    const release = await hold(page);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    await page.addStyleTag({
      content: ".facts, .facts-line {font-size:24px!important} #lede {font-size:23px!important}",
    });
    const fits = async () => {
      const line = await page.locator(".facts-line").boundingBox();
      const lede = await page.locator("#lede").boundingBox();
      expect(line!.height).toBeGreaterThan(34);
      // The lede sits in the header (RM9.875), above the facts line, and doubled type must not cover it.
      expect(lede!.y + lede!.height).toBeLessThanOrEqual(line!.y);
      // …nor may the stage's own switch, the first thing under it.
      const stageSwitch = await page.locator(".stage-switch").boundingBox();
      expect(lede!.y + lede!.height).toBeLessThanOrEqual(stageSwitch!.y);
    };
    await fits();
    release();
    await waitForPlan(page);
    await fits();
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
    await expect(page.locator("#facts")).toContainText("3 rooms · 1 other space (Hall) ·");
    const said = await page.evaluate(() => (window as unknown as { __said: string[] }).__said);
    expect(said.at(-1), "the log saw the facts come").toContain("3 rooms · 1 other space (Hall) ·");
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
    // One room has an entrance walk even though there are no room-to-room routes.
    await expect(page.locator("#status")).not.toHaveClass(/\bshow\b/);
  });

  test("Paths waits for the selected storey's facts and explains a missing way in", async ({ page }) => {
    const source = `plan "Paths" {
  units mm
  height 3000
  level 1 {
    wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=entry at (0,0) size 6000x4000 label "Entry"
    door at (3000,4000) width 900 wall exterior hinge left swing in
  }
  level 2 { room id=upper at (0,0) size 4000x3000 label "楼上" }
}`;
    const release = await hold(page);
    await page.goto(`/${await shareHash(source)}&level=2`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    const paths = page.locator('[data-pz="paths"]');
    const notice = page.locator("#status");
    const reason = "No entrance or reachable stair, lift or escalator found on this storey.";
    await paths.click();
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    await expect(pending(page)).toHaveCount(1);
    await expect(notice).not.toHaveClass(/\bshow\b/);
    release();
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("楼上");
    await expect(notice).toBeVisible();
    await expect(page.locator("#statusText")).toHaveText(reason);
    await expect(page.locator("#statusLive")).toHaveText(reason);
    await expect(page.locator("#sourceToggle")).not.toHaveAttribute("data-status");
    await page.locator("#storeys button").first().click();
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("Entry");
    await expect(paths).toHaveAttribute("aria-pressed", "true");
    await expect(notice).toBeHidden();
    await expect(page.locator("#statusLive")).not.toHaveText(reason);
    await page.locator("#storeys button").nth(1).click();
    await waitForPlan(page);
    await expect(page.locator("#statusText")).toHaveText(reason);
    await paths.click();
    await waitForPlan(page);
    await expect(notice).toBeHidden();
    await expect(page.locator("#statusLive")).not.toHaveText(reason);
  });

  test("Paths explains an obstructed landing and recognises a clear stair with no outside door", async ({ page }) => {
    // From the circulation model's no_threshold case. Only the void changes.
    const source = `plan "Head at void" {
  units mm
  level 1 "Ground" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=hall at (0,0) size 8000x6000 label "Hall" uses hall
    door id=front on shell at 22000 width 1000 swing into hall
    stair id=st at (2000,2000) size 1000x3000 dir up
  }
  level 2 "Upper" {
    wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=landing at (0,0) size 8000x6000 label "Landing" uses hall circulation
    void id=gal at (1500,500) size 2000x1500
    stair id=st at (2000,2000) size 1000x3000 dir down
  }
}`;
    await gotoEdit(page, `${await shareHash(source)}&level=2`);
    await page.locator('[data-pz="paths"]').click();
    await waitForPlan(page);
    const landing = page.locator(".pz-stage svg");
    await expect(landing).toContainText("Landing");
    await expect(page.locator("#statusText")).toHaveText(
      "No clear way in. Check for obstructions at doorways and stair landings.",
    );
    await setEditorSource(page, source.replace("    void id=gal at (1500,500) size 2000x1500\n", ""));
    await waitForPlan(page);
    await expect(landing).toContainText("Landing");
    await expect(page.locator('[data-pz="paths"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#status")).toBeHidden();
  });

  test("Paths distinguishes no rooms from a blocked entrance and clears after an edit", async ({ page }) => {
    const walls = 'plan "Walls" { wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) } }';
    await gotoEdit(page, await shareHash(walls));
    await page.locator('[data-pz="paths"]').click();
    await waitForPlan(page);
    const text = page.locator("#statusText");
    await expect(text).toBeVisible();
    await expect(text).toHaveText("This storey has no rooms to reach.");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator(".mview[data-mview=code]").click();
    await expect(text).toBeHidden();
    await page.locator(".mview[data-mview=plan]").click();
    await expect(text).toBeVisible();
    await page.setViewportSize({ width: 1280, height: 720 });
    const blocked = SIMPLE_PLAN.replace("\n}", "\n  furniture sofa at (200,200) size 5600x3600 in main\n}");
    await setEditorSource(page, blocked);
    await expect(text).toHaveText("No clear way in. Check for furniture, stairs or columns blocking the path.");
    await setEditorSource(page, blocked.replace("5600x3600", "2400x900"));
    await waitForPlan(page);
    await expect(page.locator('[data-pz="paths"]')).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#status")).toBeHidden();
    await expect(text).not.toContainText("No clear way in");
  });
});

test("a late survey reader rechecks the drawing before unblocking exports", async ({ page }) => {
  const compiles = await countCompiles(page);
  await page.clock.install();
  const release = await hold(page, SITE_CHUNK);
  const requested = page.waitForRequest(SITE_CHUNK);
  try {
    await page.goto(`/${await shareHash(SURVEY)}`);
    await requested;
    await page.clock.fastForward(4100);
    await waitForPlan(page);
    await expect(page.locator("#statusText")).toContainText("Terrain checks did not load");
    expect(await compiles()).toBe(1);
  } finally {
    release();
  }
  await expect(page.locator("#statusText")).toHaveText("ready");
  expect(await compiles()).toBe(2);
  await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
  expect((await downloadFromShare(page, "png")).suggestedFilename()).toBe("floorplan.png");
});

test("the worker rechecks the plan when its own survey import arrives late", async ({ page }) => {
  // The page has the URL. Shorten only the worker's remaining wait and hold its request.
  await page.addInitScript(() => {
    const post = Worker.prototype.postMessage;
    Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<Worker["postMessage"]>) {
      if (args[0]?.siteKeepsUrl) args[0].siteKeepsWaitMs = 50;
      return post.apply(this, args);
    } as Worker["postMessage"];
  });
  const release = await hold(page, SITE_CHUNK);
  await page.route(SITE_CHUNK, (route) => route.continue(), { times: 1 });
  try {
    await page.goto(`/${await shareHash(SURVEY)}`);
    await waitForPlan(page);
    await expect(page.locator("#statusText")).toContainText("Terrain checks did not load");
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
  } finally {
    release();
  }
  await expect(page.locator("#statusText")).toHaveText("ready");
  await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
  expect((await downloadFromShare(page, "svg")).suggestedFilename()).toBe("floorplan.svg");
});

test("changing the plan brings back the same dismissed terrain warning", async ({ page }) => {
  // A returning visitor has already seen the first-knob hint that shares the same notice.
  await page.addInitScript((key) => localStorage.setItem(key, "1"), KEYS.nudged);
  const source = SURVEY.replace("wall exterior", "let W = 6000\n  wall exterior")
    .replaceAll("(6000,", "(W,")
    .replace("size 6000x4000", "size W x 4000");
  await page.route(SITE_CHUNK, (route) => route.abort());
  await page.goto(`/${await shareHash(source)}`);
  await waitForPlan(page);
  const text = page.locator("#statusText");
  await expect(text).toContainText("Terrain checks did not load");
  await page.locator("#statusDismiss").click();
  await expect(text).toBeHidden();
  await page.locator('details.knobs input[type="range"][data-knob="W"]').fill("7000");
  await expect(text).toBeVisible();
  await expect(text).toContainText("Terrain checks did not load");
});

test("dismissing a survey warning covers only this drawing and message", async ({ page }) => {
  const source = JOINT_ON_BOTH.replace(
    "height 3000",
    "height 3000\n  site { terrain { tri (0,0,0) (16000,0,0) (0,16000,0) } }",
  );
  await page.route(SITE_CHUNK, (route) => route.abort());
  const release = await hold(page);
  const text = page.locator("#statusText");
  try {
    await page.goto(`/${await shareHash(source)}`);
    await expect(text).toContainText("Terrain checks did not load");
    await page.locator("#statusDismiss").click();
    await expect(text).toBeHidden();
    await page
      .locator("#storeys button")
      .filter({ hasText: /2|First/ })
      .first()
      .click();
    await expect(text).toBeVisible();
    await expect(text).toContainText("Terrain checks did not load");
    await page.locator("#statusDismiss").click();
    await expect(text).toBeHidden();
  } finally {
    release(true);
  }
  await expect(text).toBeVisible();
  await expect(text).toContainText("The description did not load");
  await expect(text).toContainText("Terrain checks did not load");
});

test("facts rule out a skipped site limit without clearing the grid warning", async ({ page }) => {
  const source = LOT.replace("keep site coverage max 90%", "if 1 == 0 { keep site coverage max 90% }").replace(
    "units mm",
    "units mm\n  grid 100",
  );
  await page.route(SITE_CHUNK, (route) => route.abort());
  const release = await hold(page);
  try {
    await page.goto(`/${await shareHash(source)}`);
    await expect(pending(page)).toHaveCount(1);
    await expect(page.locator("#statusText")).toContainText("The plan's site limits (`keep site`) were not checked");
  } finally {
    release();
  }
  await waitForPlan(page);
  await expect(page.locator("#statusText")).toHaveText("1 warning");
  await expect(page.locator("#status")).toBeHidden();
  expect((await downloadFromShare(page, "svg")).suggestedFilename()).toBe("floorplan.svg");
});

test("a provisional survey blocks every drawing export until checked", async ({ page }) => {
  const downloads: string[] = [];
  const raster: string[] = [];
  page.on("download", (d) => downloads.push(d.suggestedFilename()));
  page.on("request", (r) => {
    if (r.url().includes("/assets/raster-image-")) raster.push(r.url());
  });
  await page.route(SITE_CHUNK, (route) => route.abort());
  await page.goto(`/${await shareHash(SURVEY)}`);
  await waitForPlan(page);
  await expect(page.locator(".pz-stage svg")).toContainText("Main");
  await expect(page.locator("#statusText")).toContainText("Terrain checks did not load");
  // Each press must bring back a dismissed warning synchronously, before any writer or clipboard work.
  const blocked = await page
    .locator("#share :is([data-download], #copySvg, #copyPng, #imageToShare)")
    .evaluateAll((buttons) =>
      buttons.map((button) => {
        document.getElementById("statusDismiss")!.click();
        (button as HTMLButtonElement).click();
        return [button.getAttribute("data-download") ?? button.id, document.getElementById("statusText")!.textContent];
      }),
    );
  expect(blocked.map(([name]) => name).sort()).toEqual([
    "copyPng",
    "copySvg",
    "dxf",
    "glb",
    "imageToShare",
    "pdf",
    "png",
    "svg",
    "txt",
  ]);
  for (const [name, message] of blocked)
    expect(message, name!).toContain("Export blocked. Terrain checks did not load");
  expect(downloads).toEqual([]);
  expect(raster).toEqual([]);
  await page.unroute(SITE_CHUNK);
  await page.reload();
  await waitForPlan(page);
  await expect(page.locator("#statusText")).not.toContainText("Terrain checks did not load");
  expect((await downloadFromShare(page, "svg")).suggestedFilename()).toMatch(/\.svg$/);
  expect(raster).toEqual([]);
  expect((await downloadFromShare(page, "png")).suggestedFilename()).toMatch(/\.png$/);
  expect(raster).toEqual([]);
});

test("a missing site reader blocks an advisory keep even when the facts arrive", async ({ page }) => {
  await page.route(SITE_CHUNK, (route) => route.abort());
  await page.goto(`/${await shareHash(LOT)}`);
  await waitForPlan(page);
  await expect(page.locator("#facts")).toContainText("1 room");
  await expect(page.locator("#statusText")).toContainText("The plan's site limits (`keep site`) were not checked");
  await page.locator('#share [data-download="glb"]').evaluate((button: HTMLButtonElement) => button.click());
  await expect(page.locator("#statusText")).toContainText(
    "Export blocked. The plan's site limits (`keep site`) were not checked",
  );
});

/** More's a11y switch loads the spoken `<desc>` with the describe chunk (RM9.510). */
test.describe("an accessible drawing asked for before describe() is in", () => {
  const desc = (page: Page) => page.locator(".pz-stage svg desc");
  const says = (page: Page) => page.locator("#statusText");
  /** Refuse the requests for the chunk that `refuse` picks, by their number, from 1. */
  async function refusing(page: Page, refuse: (n: number) => boolean): Promise<() => number> {
    let n = 0;
    await page.route(CHUNK, (route) => (refuse(++n) ? route.abort() : route.continue()));
    return () => n;
  }
  const speak = async (page: Page) => {
    await openMore(page);
    await page.locator("#accessible").check();
  };
  /** What Copy SVG gives. */
  const copied = async (page: Page) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.evaluate(() => (document.getElementById("copySvg") as HTMLButtonElement).click());
    await expect(says(page)).toContainText("SVG copied");
    return page.evaluate(() => navigator.clipboard.readText());
  };

  test("while the chunk is held it is said to be coming, drawn without at the limit, and drawn again when it is in", async ({
    page,
  }) => {
    const release = await hold(page);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(pending(page)).toHaveCount(1, { timeout: 15_000 });
    await speak(page);
    await expect(says(page)).toContainText("description");
    // Nobody is kept waiting for a chunk that does not come.
    await expect(desc(page)).toHaveCount(1, { timeout: 10_000 });
    await expect(desc(page)).toBeEmpty();
    await expect(page.locator("html[data-rendering]")).toHaveCount(0);
    await expect(says(page)).toContainText("still loading");
    release();
    await expect(desc(page)).toContainText("1-room");
    await waitForPlan(page);
    await expect(page.locator("#facts")).toContainText("1 room ·");
    await expect(says(page)).not.toContainText("description");
    expect(await copied(page)).toMatch(/<desc[^>]*>[^<]*1-room/);
  });

  test("the page's load fails when the switch asks, and succeeds after", async ({ page }) => {
    // The first drawing's, then the switch's; the one its drawing makes is let through.
    const asked = await refusing(page, (n) => n <= 2);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(page.locator('html[data-facts="failed"]')).toHaveCount(1, { timeout: 15_000 });
    expect(asked()).toBe(1);
    await speak(page);
    await expect(desc(page)).toContainText("1-room", { timeout: 15_000 });
    await expect(page.locator("#facts")).toContainText("1 room ·");
    expect(asked()).toBeGreaterThan(2);
    expect(await copied(page)).toMatch(/<desc[^>]*>[^<]*1-room/);
  });

  test("only the worker's load fails, and succeeds after", async ({ page }) => {
    // The page always has the chunk. The worker is refused it for the first drawing's facts, and again for
    // the accessible drawing, which it then makes without: the next time it asks, it gets it.
    let asked = 0;
    await page.route(CHUNK, (route) => {
      const worker = /\/compile-worker-/.test(route.request().headers().referer ?? "");
      return worker && ++asked <= 2 ? route.abort() : route.continue();
    });
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(page.locator('html[data-facts="failed"]')).toHaveCount(1, { timeout: 15_000 });
    expect(asked).toBe(1);
    await speak(page);
    await expect(desc(page)).toContainText("1-room", { timeout: 15_000 });
    await expect(page.locator("#facts")).toContainText("1 room ·");
    expect(asked).toBeGreaterThan(2);
    expect(await copied(page)).toMatch(/<desc[^>]*>[^<]*1-room/);
  });

  test("a failed caption keeps the survey warning visible and spoken", async ({ page }) => {
    await page.route(SITE_CHUNK, (route) => route.abort());
    await refusing(page, () => true);
    await page.goto(`/${await shareHash(SURVEY)}`);
    await waitForPlan(page);
    await speak(page);
    await expect(desc(page)).toHaveCount(1, { timeout: 15_000 });
    await waitForPlan(page);
    await expect(desc(page)).toBeEmpty();
    await expect(says(page)).toBeVisible();
    for (const notice of [says(page), page.locator("#statusLive")]) {
      await expect(notice).toContainText("The description did not load");
      await expect(notice).toContainText("Terrain checks did not load");
    }
  });

  test("it never loads: the drawing is there, and the page says it has no description", async ({ page }) => {
    await refusing(page, () => true);
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await expect(page.locator('html[data-facts="failed"]')).toHaveCount(1, { timeout: 15_000 });
    await speak(page);
    await expect(desc(page)).toHaveCount(1, { timeout: 15_000 });
    await expect(desc(page)).toBeEmpty();
    await expect(says(page)).toContainText("The description did not load");
  });
});

// The chunk a plan's tables, ground layers, keeps and edit checks come in (card RM9.926, tools-page.ts) is not on
// the first use's path. A plan that needs it and cannot have it is said not to be drawn, never drawn in part. The
// client's side is held in playground/test/tools-on-demand.test.ts, the built chunk in preview3d.spec.ts.
const TOOLS_CHUNK = /\/assets\/keep-measures-[\w-]+\.js(?:\?.*)?$/;
const LIBRARY = /\/assets\/bundled-libs-[\w-]+\.js(?:\?.*)?$/;
const TABLE = SIMPLE_PLAN.replace("grid 100", "grid 100\n  schedule rooms");

test("a shared plan with a table is refused without its code, and whole after the reload it asks for", async ({
  page,
}) => {
  await page.route(TOOLS_CHUNK, (route) => route.abort());
  await page.goto(`/${await shareHash(TABLE)}`);
  const text = page.locator("#statusText");
  await expect(text).toHaveText("Part of this drawing did not load. Reload the page to try again.", {
    timeout: 15_000,
  });
  // What stays on screen is the page's own plan, not this one short of its table.
  await expect(page.locator(".pz-stage svg")).not.toContainText("Main");
  await page.unroute(TOOLS_CHUNK);
  await page.reload();
  await waitForPlan(page);
  await expect(text).not.toContainText("did not load");
  await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
  // Every text and every element of `compile()`'s drawing, in its order.
  const core = (await import(new URL("../../dist/index.js", import.meta.url).href)) as typeof Core;
  const read = (svg: string | null) => {
    const root =
      svg === null
        ? document.querySelector(".pz-stage svg")!
        : new DOMParser().parseFromString(svg, "image/svg+xml").documentElement;
    return {
      texts: [...root.querySelectorAll("text")].map((t) => t.textContent),
      shapes: [...root.querySelectorAll("*")].map((e) => e.tagName).join(" "),
    };
  };
  const want = await page.evaluate(read, core.compile(TABLE, { annotate: true }).svg);
  expect(want.texts.join(" ")).toContain("TOTAL");
  expect(await page.evaluate(read, null)).toEqual(want);
});

test("a download is of the drawing on screen, whatever is half typed", async ({ page }) => {
  // The text being typed waits for a library that does not come. The drawing on screen needs none.
  await page.route(LIBRARY, () => {});
  await gotoEdit(page, await shareHash(SIMPLE_PLAN));
  await waitForPlan(page);
  const asked = page.waitForRequest(LIBRARY);
  // Not `setEditorSource`: it waits for the draft, which is saved with the drawing that never comes.
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(SIMPLE_PLAN.replace("grid 100", 'grid 100\n  import "lib/'));
  await asked;
  expect((await downloadFromShare(page, "dxf")).suggestedFilename()).toBe("floorplan.dxf");
});
