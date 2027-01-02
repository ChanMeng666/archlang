/**
 * `<ArchLive>` — the docs site's live compiler widget, driven in a real browser.
 *
 * The widget is the site's boldest claim: every ```` ```arch ```` fence in the docs is a real
 * compiler running in the reader's tab, not a screenshot. Three separate things have to
 * hold for that to be true, and NOTHING checked any of them: the SSR'd fallback has to swap
 * to a live editor on mount, an edit has to recompile, and "Open in Playground" has to mint
 * a link the playground can actually decode. The last one matters most: the `#z=` codec is
 * duplicated THREE times in this repo (playground/src/share-write.ts, scripts/gen-permalink.mjs
 * and this component's inline copy), and `test/share-codec.test.ts` welds the copies by
 * extracting this one's body and evaluating it. That is a static check. This is the runtime
 * one — the real button, in the real bundle, decoded by the playground's real codec.
 *
 * TAG `@prod` — ONE DESCRIBE ONLY: "the widget hydrates into a live compiler".
 * `.github/workflows/nightly.yml` re-runs the tagged subset against the LIVE
 * https://archlang.uk (`E2E_BASE_URL` + `--grep @prod`), and hydration is the case that
 * answers the production question — "is what is deployed a live compiler, or a dead <pre>?"
 * — by loading two pages and looking. The local tests below are deliberately
 * UNTAGGED: they cover the current checkout's examples and edits, including the XSS probe,
 * and the nightly subset is meant to stay small, read-only and boringly deterministic.
 * A new describe here does NOT get the tag by default — add it only if the case is pure
 * load-and-look.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, type Page, test } from "@playwright/test";
// The PLAYGROUND's canonical decoder, run here in Node: whatever the docs button mints must
// come back through it. Requires Node ≥21.2 for `DecompressionStream("deflate-raw")`; the
// e2e-docs CI job pins Node 22.
import { srcFromHash } from "../../playground/src/share.js";
import { hasEditFlag } from "../../playground/src/share-write.js";
import { describe } from "../../src/index.js";
import { factsText } from "../.vitepress/theme/facts-text.js";
import {
  archLiveSvg,
  examplePageUrl,
  hydrated,
  labelledPlan,
  readExampleRows,
  ROOT,
  RESIZED_PLAN,
  setArchLiveSource,
  standaloneFile,
  waitForSvgChange,
  watchForProblems,
} from "./fixtures.js";

/** A page whose ArchLive comes from an explicit `<ArchLive :src>` (no fallback slot). */
const EXPLICIT_PAGE = "/guide";
/** A page whose ArchLives come from plain ```arch fences (fallback slot → swap on mount). */
const FENCE_PAGE = "/relational";

test.describe("the widget hydrates into a live compiler", { tag: "@prod" }, () => {
  test("a plain ```arch fence ships as a highlighted <pre> and becomes an editor on mount", async ({
    page,
    request,
  }) => {
    // 1. The bytes on the wire: the Shiki-highlighted fallback, readable with no JS at all.
    const ssr = await (await request.get(FENCE_PAGE)).text();
    expect(ssr, "the no-JS fallback must be in the SSR HTML").toContain("archlive-fallback");

    // 2. The same page, hydrated: the fallback is gone and a real editor + drawing is there.
    // A widget mounts only when it is near the window (`hydrateOnVisible` in the theme), so go to it.
    await page.goto(FENCE_PAGE);
    await page.locator(".archlive, .archlive-fallback").first().scrollIntoViewIfNeeded();
    await expect(page.locator(".archlive").first()).toBeVisible();
    await expect(page.locator(".archlive-fallback")).toHaveCount(0);
    const editors = page.locator(".archlive-editor textarea");
    expect(await editors.count()).toBeGreaterThan(0);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();
  });

  test("an explicit <ArchLive> renders its plan and its facts line", async ({ page }) => {
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();
    // `facts` comes from describe() — proof the ANALYSIS layer ran in the browser too, not
    // just the renderer. (This line is also where a `describe()` signature change would
    // surface first; it silently degrades to "—" on a throw.)
    await expect(page.locator(".archlive-facts").first()).not.toHaveText("—");
    await expect(page.locator(".archlive-facts").first()).toContainText(/^\d+ rooms? · /);
  });
});

test("the reference fence opens, draws and describes level 2", async ({ page }) => {
  await page.goto("/reference");
  // Bring the lazy widget into view whether it is still showing its highlighted source or already live.
  const pane = page.locator(".archlive, .archlive-fallback").filter({ hasText: "Loft study" });
  await pane.scrollIntoViewIfNeeded();
  const svg = pane.locator(".archlive-svg svg");
  await expect(svg).toContainText("Loft study");
  await expect(svg).not.toContainText("Entry hall");
  await expect(pane.locator(".archlive-facts")).toHaveText("1 room · 0 doors · 0 windows · 20 m² (net)");
  const open = pane.locator(".archlive-open");
  await expect(open).toHaveAttribute("href", /&edit&level=2$/);
  await open.focus();
  await expect(open).toHaveAttribute("href", /#z=[^&]+&edit&level=2$/);
  const hash = new URL((await open.getAttribute("href"))!).hash;
  expect(await srcFromHash(hash)).toContain("Entry hall");
});

test.describe("the language reference draws its plans before it compiles them", () => {
  /** Every plan is shown by its drawing or its live copy, none by an empty box. */
  const undrawn = (page: Page) =>
    page
      .locator(".archlive")
      .evaluateAll((els) => els.filter((el) => !el.querySelector(".archlive-svg :is(img, svg)")).length);
  const waiting = (page: Page) => page.locator(".archlive:has(.archlive-plain)");

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("each plan ships its source, drawing, facts and link", async ({ page, request }) => {
      await page.goto("/reference", { waitUntil: "domcontentloaded" });
      const plans = await page.locator(".archlive").evaluateAll((els) =>
        els.map((el) => ({
          source: el.querySelector("code")?.textContent ?? "",
          image: el.querySelector(".archlive-svg img")?.getAttribute("src") ?? "",
          facts: el.querySelector(".archlive-facts")?.textContent,
          href: el.querySelector(".archlive-open")?.getAttribute("href") ?? "",
        })),
      );
      expect(plans.length).toBeGreaterThan(40);
      for (const plan of plans) {
        expect(plan.facts, plan.source).toMatch(/^\d+ rooms? · /);
        expect(await srcFromHash(new URL(plan.href).hash)).toBe(plan.source.trim());
        const drawing = await request.get(plan.image);
        expect(drawing.status(), plan.image).toBe(200);
        expect(await drawing.text()).toContain("<svg");
      }
    });
  });

  test("an in-site visit compiles only what the reader comes near", async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto(EXPLICIT_PAGE);
    await hydrated(page);
    await page.locator('.vp-doc a[href="/reference"]').first().click();
    await expect(page).toHaveURL(/\/reference$/);
    await expect.poll(() => waiting(page).count()).toBeGreaterThan(40);
    expect(await undrawn(page)).toBe(0);
    const last = page.locator(".archlive").last();
    await expect(last.locator(".archlive-plain")).toHaveCount(1);
    const facts = (await last.locator(".archlive-facts").textContent())!;
    await last.scrollIntoViewIfNeeded();
    await expect(last.locator("textarea")).toBeVisible();
    await expect(last.locator(".archlive-svg svg")).toBeVisible();
    await expect(last.locator(".archlive-facts")).toHaveText(facts);
    await expect(last.locator(".archlive-open")).toHaveAttribute("href", /#z=/);
    // Going to the last plan woke none of the many it passed over.
    expect(await waiting(page).count()).toBeGreaterThan(40);
    expect(problems.consoleErrors).toEqual([]);
    expect(problems.pageErrors).toEqual([]);
  });

  test("Tab into a plan's source lands in its editor", async ({ page }) => {
    await page.goto("/reference");
    await hydrated(page);
    const last = page.locator(".archlive").last();
    const source = last.locator(".archlive-plain pre");
    await expect(source).toHaveCount(1);
    await source.focus();
    await expect(last.locator("textarea")).toBeFocused();
  });

  for (const width of [1280, 390])
    test(`a plan keeps its height when it wakes, and a linked heading its place, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/reference", { waitUntil: "domcontentloaded" });
      // The plan that stands closest under its heading, with many plans above it that could move it.
      const { id, nth } = await page.locator(".archlive").evaluateAll((els) => {
        const under = els.map((el, nth) => {
          let at = el.previousElementSibling;
          while (at && !/^H[234]$/.test(at.tagName)) at = at.previousElementSibling;
          const gap = at ? el.getBoundingClientRect().top - at.getBoundingClientRect().top : Infinity;
          return { id: at?.id ?? "", nth, gap };
        });
        return under.slice(15, 40).sort((a, b) => a.gap - b.gap)[0]!;
      });
      expect(id).toBeTruthy();
      await page.goto("about:blank");
      await page.goto(`/reference#${id}`);
      await hydrated(page);
      await page.evaluate(() => document.fonts.ready.then(() => true));
      await expect(page.locator(".archlive").nth(nth).locator("textarea")).toBeVisible();
      await expect(page.locator(`[id="${id}"]`)).toBeInViewport();
      for (const i of [5, 45]) {
        const plan = page.locator(".archlive").nth(i);
        const height = () => plan.evaluate((el) => el.getBoundingClientRect().height);
        await expect(plan.locator(".archlive-plain")).toHaveCount(1);
        const before = await height();
        await plan.scrollIntoViewIfNeeded();
        await expect(plan.locator("textarea")).toBeVisible();
        expect(Math.abs((await height()) - before)).toBeLessThan(0.5);
      }
    });

  test("printing loads every drawing", async ({ page }) => {
    await page.goto("/reference");
    await hydrated(page);
    await page.pdf({ format: "A4" });
    const missing = await page
      .locator(".archlive-svg img")
      .evaluateAll((els) => (els as HTMLImageElement[]).filter((img) => !img.complete || !img.naturalWidth).length);
    expect(missing).toBe(0);
    expect(await undrawn(page)).toBe(0);
  });
});

test.describe("the /examples gallery without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("every plain source, drawing, facts line and edit link ships with its plan", async ({ page }) => {
    await page.goto("/examples", { waitUntil: "domcontentloaded" });
    const widgets = page.locator(".archlive");
    await expect(widgets.locator("pre span, .archlive-svg svg")).toHaveCount(0);
    await expect(widgets.first().locator("pre")).toHaveCSS("overflow-y", "auto");
    const plans = await widgets.evaluateAll((els) =>
      els.map((el) => ({
        source: el.querySelector("pre code")?.textContent,
        image: el.querySelector(".archlive-svg img[loading=lazy]")?.getAttribute("src"),
        labels: el.querySelector(".archlive-svg")?.textContent?.trim(),
        facts: el.querySelector(".archlive-facts")?.textContent,
        page: el.querySelector(".archlive-page")?.getAttribute("href"),
        edit: el.querySelector(".archlive-open")?.getAttribute("href") ?? "",
      })),
    );
    // Compare against every compiled sheet, independently of the build's text extraction.
    const drawings = await widgets.locator(".archlive-svg img").evaluateAll((images) =>
      Promise.all(
        images.map(async (image) => {
          const xml = await (await fetch((image as HTMLImageElement).src)).text();
          const svg = new DOMParser().parseFromString(xml, "image/svg+xml");
          return svg.documentElement.textContent?.trim().replace(/\s+/g, " ");
        }),
      ),
    );
    const names = readExampleRows(ROOT).map(({ name }) => name);
    expect(names.length).toBeGreaterThan(0);
    expect(plans.map((p) => p.page).sort()).toEqual(names.map(examplePageUrl).sort());
    for (const [i, plan] of plans.entries()) {
      const name = /^\/examples\/([\w-]+)\.svg$/.exec(plan.image ?? "")?.[1];
      expect(name, plan.page ?? "missing static page link").toBeTruthy();
      const source = readFileSync(join(ROOT, standaloneFile(ROOT, name!)), "utf8").trim();
      expect(plan.page).toBe(examplePageUrl(name!));
      expect(plan.source, name).toBe(source);
      expect(plan.labels, name).toBeTruthy();
      expect(plan.labels, name).toBe(drawings[i]);
      expect(plan.facts, name).toBe(factsText(describe(source).totals));
      expect(plan.facts, name).toMatch(/^\d+ rooms? · /);
      expect(plan.edit, name).toMatch(/^https:\/\/playground\.archlang\.uk\/#z=/);
      const hash = new URL(plan.edit).hash;
      expect(hasEditFlag(hash), name).toBe(true);
      expect(await srcFromHash(hash), name).toBe(source);
    }
  });
});

test("a direct /examples visit hydrates and opens an editor without errors", async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto("/examples");
  await hydrated(page);
  const first = page.locator("#example-first-room");
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("textarea")).toBeVisible();
  await expect(first.locator(".archlive-svg svg")).toBeVisible();
  await expect(page.locator(".archlive").last().locator(".archlive-svg span")).toHaveText(/\S/);
  expect(problems.consoleErrors).toEqual([]);
  expect(problems.pageErrors).toEqual([]);
});

test("a failed entry script leaves a readable plan and both links", async ({ page }) => {
  let blocked = false;
  await page.route("**/assets/app.*.js", (route) => {
    blocked = true;
    return route.abort();
  });
  await page.goto("/examples");
  expect(blocked).toBe(true);
  const first = page.locator("#example-first-room");
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator(".archlive-plain")).toBeVisible();
  const drawing = first.locator(".archlive-svg img");
  await expect(drawing).toHaveJSProperty("complete", true);
  expect(await drawing.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  await expect(first.locator(".archlive-page")).toHaveAttribute("href", examplePageUrl("first-room"));
  await expect(first.locator(".archlive-open")).toHaveAttribute("href", /^https:\/\/playground\.archlang\.uk\/#z=/);
});

// Hold the entry module so the assertions see the actual document before any
// intersection or focus handler can replace the source node.
async function beforeHydration<T>(page: Page, path: string, inspect: () => Promise<T>) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/assets/app.*.js", async (route) => {
    await gate;
    await route.continue();
  });
  let result: T;
  try {
    await page.goto(path, { waitUntil: "commit" });
    await expect(page.locator(".archlive-plain").first()).toBeVisible();
    await page.evaluate(() => document.fonts.ready.then(() => true));
    result = await inspect();
  } finally {
    release();
  }
  await hydrated(page);
  return result;
}

test("Tab and scrolling before hydration survive the first swap", async ({ page }) => {
  const first = page.locator(".archlive").first();
  const top = await beforeHydration(page, "/examples", async () => {
    await page.locator("#first-room .header-anchor").focus();
    await page.keyboard.press("Tab");
    const plain = first.locator(".archlive-plain");
    await expect(plain).toBeFocused();
    const offset = await plain.evaluate((pre) => {
      pre.scrollTop = 80;
      return pre.scrollTop;
    });
    expect(offset).toBeGreaterThan(0);
    return offset;
  });
  await expect(first.locator("textarea")).toBeFocused();
  // Only the highlighted tokens request the semibold and italic faces after the swap.
  await page.evaluate(() => document.fonts.ready.then(() => true));
  await expect(first.locator("textarea")).toHaveJSProperty("scrollTop", top);
  await expect(first.locator(".archlive-hl")).toHaveJSProperty("scrollTop", top);
});

test("a source selection survives entry until the reader clears it", async ({ page }) => {
  await page.goto("/examples");
  await hydrated(page);
  const last = page.locator(".archlive").last();
  const plain = last.locator(".archlive-plain");
  const selection = await plain.evaluate((pre) => {
    const range = document.createRange();
    range.selectNodeContents(pre.querySelector("code")!);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
    pre.focus();
    return sel.toString();
  });
  expect(selection.length).toBeGreaterThan(0);
  await expect(plain).toBeFocused();
  expect(await page.evaluate(() => window.getSelection()?.toString())).toBe(selection);
  await page.evaluate(() => window.getSelection()?.removeAllRanges());
  await expect(last.locator("textarea")).toBeFocused();
});

test("Rendered colours activates a plain pane even with selected source", async ({ page }) => {
  await page.goto("/examples");
  await hydrated(page);
  const last = page.locator(".archlive").last();
  const toggle = last.locator(".archlive-theme input");
  await expect(last.locator(".archlive-plain")).toHaveCount(1);
  // A pointer press could clear the selection before the change event fires.
  const selected = await last.evaluate((widget) => {
    const selection = window.getSelection()!;
    selection.selectAllChildren(widget.querySelector(".archlive-plain code")!);
    const text = selection.toString();
    widget.querySelector<HTMLInputElement>(".archlive-theme input")!.click();
    return text;
  });
  expect(selected.length).toBeGreaterThan(0);
  await expect(toggle).toBeChecked();
  await expect(last.locator("textarea")).toBeVisible();
  await expect(last.locator(".archlive-svg img")).toHaveAttribute("src", /^data:image\/svg\+xml/);
});

for (const width of [1440, 390]) {
  test(`a deep-linked blueprint keeps its walls and box through activation at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const plan = page.locator("#example-terrace-row");
    const box = () =>
      plan.evaluate((widget) => {
        const { width, height } = widget.getBoundingClientRect();
        return { width, height };
      });
    const { wall, labels, before } = await beforeHydration(page, "/examples#terrace-row", async () => {
      const image = plan.locator(".archlive-svg img");
      const before = await box();
      await image.scrollIntoViewIfNeeded();
      const wall = await image.evaluate(async (img: HTMLImageElement) => {
        await img.decode();
        const xml = await (await fetch(img.src)).text();
        const drawing = new DOMParser().parseFromString(xml, "image/svg+xml");
        return drawing.querySelector("pattern#poche rect")?.getAttribute("fill");
      });
      expect(wall).toBe("#0e4a82");
      const labels = await plan.locator(".archlive-svg").textContent();
      expect(await box()).toEqual(before);
      const gaps = await page
        .locator(".archlive-plain")
        .evaluateAll((panes) => panes.filter((pre) => pre.clientHeight !== pre.parentElement!.clientHeight).length);
      expect(gaps).toBe(0);
      return { wall, labels, before };
    });
    await expect(plan.locator(".archlive-svg svg")).toHaveText(labels!);
    expect(await box()).toEqual(before);
    const wallFill = () =>
      plan.locator(".archlive-svg svg").evaluate((svg) => {
        const fill = svg.querySelector('[fill^="url(#"]')!.getAttribute("fill")!;
        const pattern = document.getElementById(fill.slice(5, -1));
        return svg.contains(pattern) && pattern?.querySelector("rect")?.getAttribute("fill");
      });
    expect(await wallFill()).toBe(wall);
    const first = page.locator(".archlive").first();
    await first.scrollIntoViewIfNeeded();
    await expect(first.locator(".archlive-svg svg")).toBeVisible();
    expect(await wallFill()).toBe(wall);
    expect(await box()).toEqual(before);
  });
}

test("in-site navigation keeps distant plans light and editing replaces the preview and link", async ({ page }) => {
  const problems = watchForProblems(page);
  await page.goto(EXPLICIT_PAGE);
  await hydrated(page);
  await page.locator('.vp-doc a[href="/examples"]').click();
  await expect(page).toHaveURL(/\/examples$/);
  const widgets = page.locator(".archlive");
  const first = widgets.first();
  // VitePress changes the URL while /guide's highlighted editor is still
  // mounted. Wait for the gallery itself before choosing what to scroll to.
  await expect(widgets).toHaveCount(readExampleRows(ROOT).length);
  await expect(first).toHaveAttribute("id", "example-first-room");
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("pre .ahl-keyword").first()).toBeVisible();
  await expect(first.locator(".archlive-svg svg")).toBeVisible();
  const last = widgets.last();
  await expect(last.locator(".archlive-plain")).toHaveCount(1);
  // An in-site visit has no server-rendered edit link to reuse. The fallback
  // must open the exact plan even before focus or scrolling can compress it.
  const distantLink = last.locator(".archlive-open");
  await expect(distantLink).toHaveAttribute("href", /^https:\/\/playground\.archlang\.uk\/#src=/);
  const hash = new URL((await distantLink.getAttribute("href"))!).hash;
  expect(hasEditFlag(hash)).toBe(true);
  expect(await srcFromHash(hash)).toBe(await last.locator(".archlive-plain code").textContent());
  const labels = await last.locator(".archlive-svg img").evaluate(async (img: HTMLImageElement) => {
    const xml = await (await fetch(img.src)).text();
    return new DOMParser().parseFromString(xml, "image/svg+xml").documentElement.textContent;
  });
  await expect(last.locator(".archlive-svg span")).toHaveText(labels!);
  const facts = await last.locator(".archlive-facts").textContent();
  await last.locator(".archlive-plain").focus();
  await expect(last.locator("textarea")).toBeFocused();
  await expect(last.locator(".archlive-svg svg")).toHaveText(labels!);
  await expect(last.locator(".archlive-facts")).toHaveText(facts!);

  const editor = first.locator("textarea");
  await expect(editor).toBeVisible();
  const original = await editor.inputValue();
  const wider = original.replace("4200x3600", "4600x3600");
  expect(wider).not.toBe(original);
  const open = first.locator(".archlive-open");
  await expect(open).toHaveAttribute("href", /^https:\/\/playground\.archlang\.uk\/#z=/);
  const link = await open.getAttribute("href");
  const before = factsText(describe(original).totals);
  const after = factsText(describe(wider).totals);
  expect(after).not.toBe(before);
  await expect(first.locator(".archlive-facts")).toHaveText(before);
  await editor.fill(wider);
  await expect(first.locator(".archlive-facts")).toHaveText(after);
  await expect(open).toHaveAttribute("href", /^https:\/\/playground\.archlang\.uk\/#z=/);
  expect(await srcFromHash(new URL((await open.getAttribute("href"))!).hash)).toBe(wider);
  await editor.fill(original);
  await expect(first.locator(".archlive-facts")).toHaveText(before);
  await expect(open).toHaveAttribute("href", link!);
  expect(problems.pageErrors).toEqual([]);
});

// The plan in hand wakes at once and the ones beside it in idle time (theme/wake-queue.ts). These
// tests hand out the idle time themselves, so no assertion depends on how fast the machine is.
test.describe("plans beside the one in hand wake in idle time", () => {
  /**
   * Hold every idle callback; `idle(page)` then runs the ones waiting, as one idle moment. The 300 ms
   * head start (HEADSTART_MS) passes at once, and the one-second wait after a key (QUIET_MS) ends
   * when `__pauseOver()` says so, not by the clock.
   */
  async function holdIdle(page: Page): Promise<void> {
    await page.addInitScript(() => {
      const native = window.setTimeout;
      const waits: (() => void)[] = [];
      window.setTimeout = ((run: () => void, delay?: number, ...rest: unknown[]) =>
        delay === 1000 ? waits.push(run) : native(run, delay === 300 ? 0 : delay, ...rest)) as typeof window.setTimeout;
      (window as unknown as { __pauseOver: () => number }).__pauseOver = () => {
        const now = waits.splice(0);
        for (const run of now) run();
        return now.length;
      };
      const held = new Map<number, IdleRequestCallback>();
      let id = 0;
      window.requestIdleCallback = (callback) => {
        held.set(++id, callback);
        return id;
      };
      window.cancelIdleCallback = (handle) => void held.delete(handle);
      (window as unknown as { __idle: () => void }).__idle = () => {
        const now = [...held.values()];
        held.clear();
        for (const callback of now) callback({ didTimeout: false, timeRemaining: () => 10 });
      };
    });
  }
  /** One idle moment, after the frame in which the queue asks for the next one. */
  const idle = (page: Page) =>
    page.evaluate(
      () =>
        new Promise<void>((done) =>
          requestAnimationFrame(() =>
            requestAnimationFrame(() => {
              (window as unknown as { __idle: () => void }).__idle();
              done();
            }),
          ),
        ),
    );
  const first = (page: Page) => page.locator("#example-first-room");
  const beside = (page: Page) => page.locator("#example-riverside-house");
  async function openFirst(page: Page): Promise<void> {
    await page.goto("/examples");
    await hydrated(page);
    await first(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await expect(first(page).locator("textarea")).toBeVisible();
    await expect(first(page).locator(".archlive-svg svg")).toBeVisible();
  }
  async function idleUntilAwake(page: Page): Promise<void> {
    await expect(async () => {
      await idle(page);
      expect(await beside(page).locator("textarea").count()).toBe(1);
    }).toPass({ intervals: [100] });
  }

  test("the plan beside it stays a preview until the page is idle, then wakes in steps", async ({ page }) => {
    const problems = watchForProblems(page);
    await holdIdle(page);
    await openFirst(page);
    const plain = beside(page).locator(".archlive-plain");
    await expect(plain).toHaveCount(1);
    const facts = await beside(page).locator(".archlive-facts").textContent();
    await idle(page); // First Room has settled, and its head start begins
    await expect(plain).toHaveCount(1);
    // Exactly two moments, so a tap between them is answered first. Compiling and drawing merged
    // into one step would wake the plan in the first of them and turn this red.
    await idle(page);
    await expect(plain).toHaveCount(1);
    await idle(page);
    await expect(plain).toHaveCount(0);
    await expect(beside(page).locator("textarea")).toHaveCount(1);
    await expect(beside(page).locator(".archlive-svg svg")).toBeVisible();
    await expect(beside(page).locator(".archlive-facts")).toHaveText(facts!);
    expect(problems.pageErrors).toEqual([]);
  });

  test("typing holds the queue back, and it goes on once the reader pauses", async ({ page }) => {
    await holdIdle(page);
    await openFirst(page);
    const editor = first(page).locator("textarea");
    await editor.focus();
    await page.keyboard.press("ArrowRight");
    // Three idle moments wake the plan beside it when nothing holds the queue (the test above).
    // Without editorTouched it is awake after them, and this turns red.
    for (let i = 0; i < 6; i++) await idle(page);
    await expect(beside(page).locator(".archlive-plain")).toHaveCount(1);
    const waits = await page.evaluate(() => (window as unknown as { __pauseOver: () => number }).__pauseOver());
    expect(waits).toBeGreaterThan(0);
    await idleUntilAwake(page);
    await expect(editor).toBeFocused();
  });

  test("a press on a waiting plan wakes it with the caret where the press landed", async ({ page }) => {
    await holdIdle(page);
    await openFirst(page);
    const plain = beside(page).locator(".archlive-plain");
    await expect(plain).toHaveCount(1);
    await beside(page).evaluate((el) => window.scrollBy(0, el.getBoundingClientRect().top - window.innerHeight + 250));
    // Still waiting: First Room woke in this same moment and no idle time has passed.
    await expect(plain).toHaveCount(1);
    const at = await plain.evaluate((pre) => {
      const text = pre.querySelector("code")!.firstChild as Text;
      const start = text.data.indexOf("two-storey") + 4; // between "two-" and "storey"
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + 1);
      const box = range.getBoundingClientRect();
      return { start, x: box.left + 1, y: box.top + box.height / 2 };
    });
    await page.mouse.click(at.x, at.y);
    const editor = beside(page).locator("textarea");
    await expect(editor).toBeFocused();
    await expect(editor).toHaveJSProperty("selectionStart", at.start);
    await expect(editor).toHaveJSProperty("selectionEnd", at.start);
  });

  test("scrolling to a waiting plan wakes it without idle time", async ({ page }) => {
    await holdIdle(page);
    await openFirst(page);
    await idle(page); // First Room has settled
    await expect(beside(page).locator(".archlive-plain")).toHaveCount(1);
    await beside(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await expect(beside(page).locator("textarea")).toBeVisible();
    await expect(beside(page).locator(".archlive-svg svg")).toBeVisible();
  });

  test("a plan scrolled out of reach leaves the queue and wakes on the way back", async ({ page }) => {
    await holdIdle(page);
    await openFirst(page);
    const last = page.locator(".archlive").last();
    await last.evaluate((el) => el.scrollIntoView({ block: "start" }));
    // The far end wakes, so the queue has moved on past the plan that was left behind.
    await expect(async () => {
      await idle(page);
      expect(await last.locator("textarea").count()).toBe(1);
    }).toPass({ intervals: [100] });
    await expect(beside(page).locator(".archlive-plain")).toHaveCount(1);
    await first(page).evaluate((el) => el.scrollIntoView({ block: "start" }));
    await idleUntilAwake(page);
  });

  test("a crossing measured before a scroll does not put the plan beside it first", async ({ page }) => {
    // Chromium can deliver one batch in which First Room's box predates the scroll that reached it.
    // Collect that batch: hold every crossing until the scroll is over, then deliver them at once.
    await holdIdle(page);
    await page.addInitScript(() => {
      const deliver: (() => void)[] = [];
      let open = false;
      const Native = window.IntersectionObserver;
      window.IntersectionObserver = class extends Native {
        constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
          const held: IntersectionObserverEntry[] = [];
          super((entries, observer) => {
            if (open) return callback(entries, observer);
            if (!held.length) deliver.push(() => callback(held, observer));
            held.push(...entries);
          }, options);
        }
      };
      (window as unknown as { __deliver: () => void }).__deliver = () => {
        open = true;
        for (const run of deliver) run();
      };
    });
    await page.goto("/examples");
    await hydrated(page);
    await first(page).evaluate(async (el) => {
      const twoFrames = () =>
        new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))));
      window.scrollBy({ top: el.getBoundingClientRect().top - window.innerHeight - 300, behavior: "instant" });
      await twoFrames(); // near, below the window
      el.scrollIntoView({ block: "start", behavior: "instant" });
      await twoFrames();
      (window as unknown as { __deliver: () => void }).__deliver();
    });
    await expect(first(page).locator("textarea")).toBeVisible();
    await expect(beside(page).locator(".archlive-plain")).toHaveCount(1);
  });

  test("a link to a plan wakes that plan, not the tail of the one above it", async ({ page }) => {
    await holdIdle(page);
    await page.setViewportSize({ width: 1280, height: 800 });
    // Its long introduction leaves 100 px of the plan above in the window and pushes its own editor low.
    await page.goto("/examples#garden-house");
    const above = page.locator("#example-hillside-villa");
    await expect(above).toBeInViewport();
    // No idle moment has passed, so only the plan that wakes at once can be live.
    await expect(page.locator("#example-garden-house textarea")).toHaveCount(1);
    await expect(above.locator(".archlive-plain")).toHaveCount(1);
    // Here the plan above is alone in the window, so it is reported alone.
    await page.goto("/start");
    await page.goto("/examples#materials-the-whole-hatch-palette");
    await expect(page.locator("#example-materials textarea")).toHaveCount(1);
    await expect(page.locator("#example-themed .archlive-plain")).toHaveCount(1);
  });

  test("a browser without requestIdleCallback wakes them too", async ({ page }) => {
    await page.addInitScript(() => {
      delete (window as Partial<Window>).requestIdleCallback;
      delete (window as Partial<Window>).cancelIdleCallback;
    });
    await openFirst(page);
    await expect(beside(page).locator("textarea")).toHaveCount(1);
    await expect(beside(page).locator(".archlive-svg svg")).toBeVisible();
  });
});

test("Forward keeps distant example drawings and style sheets lazy", async ({ page }) => {
  await page.goto("/start");
  await hydrated(page);
  await page
    .locator('a[href="/examples"]')
    .first()
    .evaluate((link: HTMLAnchorElement) => link.click());
  const first = page.locator("#example-first-room");
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("textarea")).toBeVisible();
  const last = page.locator(".archlive").last();
  const drawing = last.locator(".archlive-svg img");
  const sheet = page.locator(".sheets img").last();
  const distant = new Set([
    await drawing.evaluate((img: HTMLImageElement) => img.src),
    await sheet.evaluate((img: HTMLImageElement) => img.src),
  ]);
  await page.goBack();
  await expect(first).toHaveCount(0);
  const requested: string[] = [];
  page.on("request", (request) => {
    if (distant.has(request.url())) requested.push(request.url());
  });
  await page.goForward();
  await first.scrollIntoViewIfNeeded();
  await expect(first.locator("textarea")).toBeVisible();
  await expect(last.locator(".archlive-svg span")).toHaveText(/\S/);
  await expect(drawing).toHaveJSProperty("complete", false);
  await expect(sheet).toHaveJSProperty("complete", false);
  expect(requested).toEqual([]);
});

test.describe("editing recompiles", () => {
  test("replacing the source redraws the plan", async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();

    const before = await archLiveSvg(page, 0);
    expect(before.length).toBeGreaterThan(0);

    await setArchLiveSource(page, 0, RESIZED_PLAN);
    const after = await waitForSvgChange(page, 0, before);
    expect(after.length).toBeGreaterThan(0);

    expect(problems.pageErrors, "the widget must not throw while recompiling").toEqual([]);
  });

  test("a source with an error keeps the last drawing, marked stale, and says what is wrong", async ({ page }) => {
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();
    const widget = page.locator(".archlive").first();
    const height = (await widget.boundingBox())!.height;
    await setArchLiveSource(page, 0, 'plan "E2E" {\n  units mm\n  romo at (0,0) size 4000x3000\n}');
    // The drawing stays, but it is marked as the last one that compiled (dimmed, audit U10), so a
    // reader never takes it for the source in front of them: the error's line says why, with its
    // code and place, as the CLI prints it.
    const error = widget.locator(".archlive-error.is-shown");
    // Diagnostic line, then "Showing the previous plan." when a last good drawing is kept (RM9.354).
    await expect(error).toHaveText(/^E_[A-Z_]+ .+ \d+:\d+\. Showing the previous plan\.$/);
    await expect(widget.locator(".archlive-svg.is-stale svg")).toHaveCount(1);
    // …and the widget does not change height under the reader.
    expect((await widget.boundingBox())!.height).toBe(height);
    // Fixed again: whole, and the line empty.
    await setArchLiveSource(page, 0, labelledPlan("Fixed"));
    await expect(widget.locator(".archlive-svg.is-stale")).toHaveCount(0);
    await expect(widget.locator(".archlive-error")).toHaveText("");
  });
});

test.describe("Open in Playground mints a decodable link", () => {
  test("the #z= payload round-trips back to exactly what is on screen", async ({ page }) => {
    // "Open in Playground" is a real link (audit U26): a new tab with no await before it opens,
    // and an href that is always the plan on screen. Its href is read, not followed, so this
    // asserts the wiring AND the payload with no network dependency.
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();

    // Use a source of our own so the assertion is on an exact, known string.
    const source = labelledPlan("Round Trip");
    await setArchLiveSource(page, 0, source);
    const open = page.locator(".archlive-open").first();
    await expect(open).toHaveAttribute("target", "_blank");
    await expect(open).toHaveAttribute("rel", "noopener");
    // At once the synchronous `#src=` form, then (200 ms after the edit) the shorter `#z=` one.
    await expect(open).toHaveAttribute("href", /^https:\/\/playground\.archlang\.uk\/#z=/);
    const url = (await open.getAttribute("href"))!;

    // THE POINT OF THIS SPEC: the playground's own decoder gets the source back, byte for
    // byte. A scheme drift in the component's inline copy (gzip for deflate-raw, standard
    // base64 for base64url, a stray `=` pad) fails here — and would otherwise show a reader
    // an empty playground with no error at all.
    expect(await srcFromHash(url.slice(url.indexOf("#")))).toBe(source);
    // …and it opens the playground in edit mode, the source beside the drawing.
    expect(hasEditFlag(url.slice(url.indexOf("#")))).toBe(true);
  });

  test("the link survives a real example, not just a toy plan", async ({ page }) => {
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();

    const source = readFileSync(join(ROOT, "examples", "studio.arch"), "utf8");
    await setArchLiveSource(page, 0, source);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();
    const open = page.locator(".archlive-open").first();
    // The `#z=` form once it is there; either form must carry the plan back exactly.
    await expect
      .poll(async () => {
        const url = (await open.getAttribute("href")) ?? "";
        return srcFromHash(url.slice(url.indexOf("#")));
      })
      .toBe(source);
  });
});

test.describe("the v-html preview cannot be turned into an injection vector", () => {
  test("a hostile room label reaches the drawing as TEXT, not markup", async ({ page }) => {
    // ArchLive renders `compile().svg` through `v-html`, which is unescaped by construction.
    // That is safe ONLY because the SVG backend escapes every string it embeds — so this
    // asserts the property that makes the v-html defensible, at the level a reader sees it.
    const problems = watchForProblems(page);
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();

    const payload = '<img src=x onerror="window.__pwned=1">';
    const before = await archLiveSvg(page, 0);
    await setArchLiveSource(page, 0, labelledPlan(payload));
    await waitForSvgChange(page, 0, before);

    const stage = page.locator(".archlive-svg").first();
    // No element was created from the payload…
    await expect(stage.locator("img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __pwned?: number }).__pwned)).toBeUndefined();
    // …and the markup carries the ESCAPED form, while the text layer reads back literally.
    expect(await stage.innerHTML()).toContain("&lt;img");
    expect(await stage.textContent()).toContain("<img src=x");

    expect(problems.dialogs, "injected markup must never open a dialog").toEqual([]);
    expect(problems.pageErrors).toEqual([]);
  });
});

/**
 * The editor paints ArchLang.
 *
 * The source pane is two layers: a coloured <pre> (from the GENERATED tokenizer,
 * .vitepress/theme/arch-highlight.js) and a transparent-text <textarea> over it. Before
 * this, ArchLive rendered a bare textarea in one flat colour — which is where nearly all
 * the ArchLang on the site lives, since every plain ```arch fence becomes one of these.
 * It was even handed the Shiki-highlighted <pre> as an SSR fallback and threw it away.
 *
 * The register assertions are the ones that matter: if the two layers disagree by even a
 * pixel on padding, size, leading or wrapping, coloured text slides out from under the
 * caret and the pane becomes unusable. UNTAGGED — it types, and the @prod subset stays
 * read-only.
 */
test.describe("the editor paints ArchLang, in register with the caret", () => {
  test("the coloured layer carries real tokens and shares the textarea's content box", async ({ page }) => {
    await page.goto(EXPLICIT_PAGE);
    const code = page.locator(".archlive-code").first();
    await expect(code.locator(".ahl-keyword").first()).toBeVisible(); // `plan`
    await expect(code.locator(".ahl-typename").first()).toBeVisible(); // `wall` / `room`
    await expect(code.locator(".ahl-string").first()).toBeVisible();
    await expect(code.locator(".ahl-comment").first()).toBeVisible();

    const d = await code.evaluate((el) => {
      const pre = el.querySelector("pre") as HTMLElement;
      const ta = el.querySelector("textarea") as HTMLTextAreaElement;
      const a = pre.getBoundingClientRect();
      const b = ta.getBoundingClientRect();
      const cs = (n: Element, p: string) => getComputedStyle(n).getPropertyValue(p);
      return {
        dx: a.left - b.left,
        dy: a.top - b.top,
        dw: a.width - b.width,
        dsh: pre.scrollHeight - ta.scrollHeight,
        // The text itself must be invisible, or it doubles the coloured layer.
        taFill: cs(ta, "-webkit-text-fill-color"),
        mismatched: [
          "font-family",
          "font-size",
          "line-height",
          "padding",
          "white-space",
          "overflow-wrap",
          "word-break",
          "tab-size",
          "letter-spacing",
        ].filter((p) => cs(pre, p) !== cs(ta, p)),
      };
    });
    expect(d.mismatched, "these properties differ between the two layers — glyphs will drift apart").toEqual([]);
    expect(Math.abs(d.dx)).toBeLessThan(0.5);
    expect(Math.abs(d.dy)).toBeLessThan(0.5);
    expect(Math.abs(d.dw)).toBeLessThan(0.5);
    expect(Math.abs(d.dsh), "the layers wrap to different heights").toBeLessThanOrEqual(24);
    expect(d.taFill).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test("colour tracks an edit, and hostile source stays text", async ({ page }) => {
    const problems = watchForProblems(page);
    await page.goto(EXPLICIT_PAGE);
    await setArchLiveSource(page, 0, 'plan "Recolour" {\n  units mm\n  # a fresh comment\n}');
    await expect(page.locator(".archlive-code .ahl-comment").first()).toHaveText("# a fresh comment");

    // The <pre> is rendered with v-html, so the tokenizer's escaping is load-bearing.
    await setArchLiveSource(page, 0, 'plan "X" {\n  units mm\n  # <img src=x onerror="window.__hl=1">\n}');
    const pre = page.locator(".archlive-code pre").first();
    await expect(pre.locator("img")).toHaveCount(0);
    expect(await page.evaluate(() => (window as unknown as { __hl?: number }).__hl)).toBeUndefined();
    await expect(pre).toContainText("<img src=x");
    expect(problems.pageErrors).toEqual([]);
  });
});

test.describe("the rendered colour scheme is a per-widget checkbox", () => {
  test("ticking it swaps the inline drawing for the rendered image, unticking restores it", async ({ page }) => {
    await page.goto(EXPLICIT_PAGE);
    const stage = page.locator(".archlive-svg").first();
    await expect(stage.locator("svg")).toBeVisible();
    await expect(stage.locator("img")).toHaveCount(0);
    const before = await archLiveSvg(page, 0);

    const box = page.locator(".archlive-theme input").first();
    await box.check();
    const img = stage.locator("img");
    await expect(img).toBeVisible();
    expect(await img.getAttribute("src")).toMatch(/^data:image\/svg\+xml/);
    expect(await img.getAttribute("alt")).toContain("rendered colour scheme");
    await expect(stage.locator("svg")).toHaveCount(0);

    await box.uncheck();
    await expect(stage.locator("img")).toHaveCount(0);
    expect(await archLiveSvg(page, 0), "unticked, the drawing is the default one again").toBe(before);
  });

  test("a typo under the rendered scheme never inlines the rendered drawing once unticked, and the widget keeps its height", async ({
    page,
  }) => {
    // The last good drawing is kept per scheme: the rendered SVG, inlined, would redefine
    // `id="poche"` and restyle every other widget on the page.
    await page.goto(EXPLICIT_PAGE);
    const widget = page.locator(".archlive").first();
    await expect(widget.locator(".archlive-svg svg")).toBeVisible();
    const plain = await archLiveSvg(page, 0);
    await widget.locator(".archlive-theme input").check();
    await expect(widget.locator(".archlive-svg img")).toBeVisible();
    const height = (await widget.boundingBox())!.height;
    await setArchLiveSource(page, 0, 'plan "E2E" {\n  units mm\n  romo at (0,0) size 4000x3000\n}');
    await expect(widget.locator(".archlive-error.is-shown")).not.toHaveText("");
    await widget.locator(".archlive-theme input").uncheck();
    // Broken, default scheme: the default scheme's own last drawing, dimmed, never the rendered one
    // inlined. (A scheme with no drawing of its own shows the other's as an <img>, its own
    // document, so its ids never reach the page.)
    await expect(widget.locator(".archlive-svg.is-stale svg")).toHaveCount(1);
    await expect(widget.locator(".archlive-svg img")).toHaveCount(0);
    expect(await archLiveSvg(page, 0), "the default scheme's last drawing").toBe(plain);
    // …and the widget keeps its height through all of it.
    expect((await widget.boundingBox())!.height).toBe(height);
  });

  test("the checkbox has its own row: the bar stays one short row at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(EXPLICIT_PAGE);
    await expect(page.locator(".archlive-svg svg").first()).toBeVisible();
    const bar = page.locator(".archlive-bar").first();
    const barBox = (await bar.boundingBox())!;
    // main drew this bar at 87 px at 390 px; a checkbox squeezed into it made it 231.
    expect(barBox.height).toBeLessThanOrEqual(100);
    expect(await bar.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
    const rowBox = (await page.locator(".archlive-themerow").first().boundingBox())!;
    expect(rowBox.y, "the checkbox row is outside the bar").toBeLessThan(barBox.y);
  });
});

test.describe("the bar's links keep their width", () => {
  // SR6.6: on /examples the bar holds the facts and two links in half a doc column, and
  // "Plan and source →" was squeezed to 35 px, one word a line. It keeps its own width now
  // (the links take a line of their own when they do not fit beside the facts).
  for (const width of [1440, 390]) {
    test(`"Plan and source" keeps its one-line width at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/examples");
      const link = page.locator(".archlive-page").first();
      await expect(link).toBeVisible();
      const m = await link.evaluate((a) => {
        const range = document.createRange();
        range.selectNodeContents(a);
        const lines = new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
        const bar = a.closest(".archlive-bar")!;
        return {
          lines,
          width: a.getBoundingClientRect().width,
          text: range.getBoundingClientRect().width,
          barOverflow: bar.scrollWidth - bar.clientWidth,
        };
      });
      expect(m.lines, "one line").toBe(1);
      expect(m.width, "the link is at least as wide as its text").toBeGreaterThanOrEqual(m.text - 0.5);
      expect(m.barOverflow, "nothing runs out of the bar").toBeLessThanOrEqual(0);
    });
  }
});
