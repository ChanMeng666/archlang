import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import {
  ARC_RADIUS_ERROR_PLAN,
  AUTOSAVE_KEY,
  BROKEN_PLAN,
  enterEdit,
  gotoEdit,
  RESIZED_PLAN,
  SIMPLE_PLAN,
  setEditorSource,
  shareHash,
  waitForPlan,
} from "./fixtures.js";

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");

/**
 * The authoring loop, end to end in the browser: type → debounced recompile →
 * diagnostics as data → apply the machine-applicable fix → clean again. In edit mode
 * (`gotoEdit`), where the editor and the diagnostics drawer are.
 *
 * The fix button routes through the same `rankFixes` → `applyFixes` pair that
 * `arch fix` uses, so this is also the assertion that the page and the CLI make
 * the identical edit.
 */
test.describe("editing", () => {
  test("a typed edit recompiles the preview after the debounce", async ({ page }) => {
    await gotoEdit(page);

    await setEditorSource(page, SIMPLE_PLAN);
    await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).toBeTruthy();
    const first = await page.locator(".pz-stage svg").getAttribute("viewBox");

    // Same plan, 1.5x wider — the viewBox must move, which only a real recompile does.
    await setEditorSource(page, RESIZED_PLAN);
    await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).not.toBe(first);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
  });

  test("surfaces an E_ code in the diagnostics panel and applies its fix", async ({ page }) => {
    await gotoEdit(page);

    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);

    // Diagnostics are data, not a toast: the panel shows the catalogued code.
    const errors = page.locator("#errors");
    await expect(errors).toHaveClass(/show/);
    const row = errors.locator(".diagrow", { has: page.locator("code", { hasText: "E_ARC_RADIUS" }) });
    await expect(row).toBeVisible();
    await expect(page.locator("#status")).toHaveClass(/err/);
    // The remedy is visible without a click.
    await expect(row.locator(".diag-fix")).toBeVisible();

    // Apply it for real — the same edit `arch fix` would make.
    const apply = row.locator(".diag-apply");
    await expect(apply).toHaveAttribute("title", /minimum radius 2000/);
    await apply.click();

    // Source updated…
    await expect(page.locator(".cm-content")).toContainText("radius 2000");
    // …and the plan is clean: panel hidden, status recovered, plan drawn.
    await expect(errors).not.toHaveClass(/show/);
    await expect(errors.locator(".diagrow")).toHaveCount(0);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    await expect(page.locator(".pz-stage svg")).toBeVisible();
  });

  test("keeps the last good preview while the source is broken", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(page, SIMPLE_PLAN);
    await expect(page.locator("#status")).not.toHaveClass(/err/);
    const good = await page.locator(".pz-stage svg").getAttribute("viewBox");

    await setEditorSource(page, `plan "E2E" {\n  units mm\n  romo at (0,0) size 4000x3000\n}`);
    await expect(page.locator("#status")).toHaveClass(/err/);
    // main.ts returns early on an error — the stage still shows the last good plan.
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    expect(await page.locator(".pz-stage svg").getAttribute("viewBox")).toBe(good);
  });

  test("a diagnostic row jumps the editor caret to its source span", async ({ page }) => {
    await gotoEdit(page);
    await setEditorSource(page, ARC_RADIUS_ERROR_PLAN);

    const row = page.locator("#errors .diagrow").first();
    await expect(row).toBeVisible();
    await expect(row).toHaveAttribute("data-offset", /^\d+$/);
    await row.click();
    // The row discloses its catalogued cause/example…
    await expect(row).toHaveClass(/open/);
    // …and focus lands back in the editor at the offending span.
    await expect(page.locator(".cm-content")).toBeFocused();
  });

  test("the Checks tab's Lint section reports soundness separately from compile errors", async ({ page }) => {
    await gotoEdit(page);
    // A room with no door: reachable-room lint fires, but the plan still COMPILES.
    await setEditorSource(
      page,
      `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000 label "Bedroom"\n}`,
    );
    await page.locator("#tab-checks").click();
    await expect(page.locator("#checksView")).toHaveClass(/active/);
    await expect(page.locator("#lint")).toBeVisible();
    await expect(page.locator("#lintOutput .lintrow, #lintOutput .ok")).not.toHaveCount(0);
    // Compiling cleanly and being architecturally sound are different questions.
    await expect(page.locator("#status")).not.toHaveClass(/err/);
  });
});

/**
 * Card MP6 (ruling MP-D6): the render's compile, describe and lint run in a Web Worker
 * (compile-worker.ts), so typing never freezes the page; the newest edit's drawing always wins; the
 * worker draws what the page drew, byte for byte; and a browser where the worker cannot run
 * compiles on the page, as before. `html[data-compiler]` says where the last render compiled.
 */
test.describe("compiling in a worker", () => {
  /** The start offset of the drawing's first annotated element (`data-span="start:end"`). */
  const firstSpan = async (page: Page) =>
    Number(((await page.locator(".pz-stage svg [data-span]").first().getAttribute("data-span")) ?? "").split(":")[0]);

  test("typing 20 characters into Hillside Villa holds the page for no task over 100 ms, and the last edit's drawing wins", async ({
    page,
  }) => {
    test.setTimeout(120_000);
    const villa = example("hillside-villa");
    await gotoEdit(page);
    // A comment line first: every character typed into it moves every span after it by one.
    await setEditorSource(page, `#\n${villa}`);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    const before = await firstSpan(page);
    expect(before).toBeGreaterThan(1);
    await page.evaluate(() => {
      const w = window as unknown as { __longTasks: number[]; __drawn: number[] };
      w.__longTasks = [];
      w.__drawn = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__longTasks.push(e.duration);
      }).observe({ type: "longtask" });
      // Every drawing put on the stage, by its first span: an older result never lands after a newer one.
      const stage = document.querySelector(".pz-stage")!;
      new MutationObserver(() => {
        const span = stage.querySelector("svg [data-span]")?.getAttribute("data-span");
        if (span) w.__drawn.push(Number(span.split(":")[0]));
      }).observe(stage, { childList: true });
    });
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+Home");
    await page.keyboard.press("End");
    const typed = "abcdefghijklmnopqrst";
    // Slower than the 250 ms debounce, so every character asks for a compile of its own.
    await page.keyboard.type(typed, { delay: 300 });
    const final = `#${typed}\n${villa}`;
    await expect
      .poll(() => page.evaluate((k) => localStorage.getItem(k), AUTOSAVE_KEY), { timeout: 60_000 })
      .toBe(final);
    // The drawing on screen is the final source's.
    expect(await firstSpan(page)).toBe(before + typed.length);
    const { longTasks, drawn } = await page.evaluate(() => {
      const w = window as unknown as { __longTasks: number[]; __drawn: number[] };
      return { longTasks: w.__longTasks, drawn: w.__drawn };
    });
    expect(drawn.length, "the drawing followed the typing").toBeGreaterThan(0);
    expect(drawn.at(-1)).toBe(before + typed.length);
    for (let i = 1; i < drawn.length; i++)
      expect(drawn[i]!, `drawing ${i} is no older than the one before it: ${drawn.join(", ")}`).toBeGreaterThanOrEqual(
        drawn[i - 1]!,
      );
    expect(
      Math.max(0, ...longTasks),
      `main-thread long tasks while typing: ${longTasks.map(Math.round).join(", ")} ms`,
    ).toBeLessThanOrEqual(100);
  });

  test("a first use in view mode fetches no lint; entering edit mode does, and the worker lints", {
    tag: "@engines",
  }, async ({ page }) => {
    // Card 3.19b: `lint` is the `lint` chunk, which edit mode imports and the worker imports by its
    // URL for the editor's first request (lint-core.ts); the startup-chunks gate in
    // preview3d.spec.ts reads the build, and this reads the network and the page. `@engines`: a
    // module worker's import of a URL is what Firefox and WebKit may differ on.
    const LINT_CHUNK = /\/assets\/lint-[\w-]{8}\.js$/;
    const fetched: string[] = [];
    page.on("request", (r) => {
      if (LINT_CHUNK.test(new URL(r.url()).pathname)) fetched.push(r.url());
    });
    // A first use: a shared plan, which the view opens and compiles in the worker, with no lint. A
    // doorless, windowless bedroom, so its lint rows below are lint's own, never an empty verdict.
    // (Not a gallery pick: WebKit's run never saw the gallery card as stable enough to click.)
    const BEDROOM = `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000 label "Bedroom"\n}`;
    await page.goto(`/${await shareHash(BEDROOM)}`);
    await waitForPlan(page);
    await expect(page.locator("html")).toHaveAttribute("data-mode", "view");
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    expect(fetched, "a view-mode first use fetches no lint chunk").toEqual([]);
    await enterEdit(page);
    await page.locator("#tab-checks").click();
    await expect(page.locator("#lint")).toBeVisible();
    await expect(page.locator("#lintOutput .lintrow")).not.toHaveCount(0);
    await expect(page.locator("#lintOutput")).toContainText("W_BEDROOM_NO_WINDOW");
    await expect(page.locator("html[data-rendering]")).toHaveCount(0, { timeout: 30_000 });
    // The editor's render was answered by the worker (a worker that could not load lint would have
    // handed it to the page, and `data-compiler` would say so).
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    expect(fetched.length, "entering edit mode fetched the lint chunk").toBeGreaterThan(0);
  });

  test("the worker draws what the page draws, byte for byte", async ({ browser }) => {
    test.setTimeout(120_000);
    const capture = async (page: Page, source: string) => {
      await setEditorSource(page, source);
      return page.evaluate(() => ({
        svg: document.querySelector(".pz-stage svg")?.outerHTML,
        facts: document.getElementById("facts")?.innerHTML,
        describe: document.getElementById("describe")?.innerHTML,
        lint: document.getElementById("lintOutput")?.innerHTML,
        errors: document.getElementById("errors")?.innerHTML,
        status: document.getElementById("statusText")?.textContent,
      }));
    };
    const inWorker = await browser.newPage();
    const onPage = await browser.newPage();
    // No Worker in this page: every render compiles on the page, as before card MP6.
    await onPage.addInitScript(() => {
      Object.defineProperty(window, "Worker", { value: undefined });
    });
    await gotoEdit(inWorker);
    await gotoEdit(onPage);
    // Never the boot plan (`DEFAULT_PLAN`) first: typing a document over itself is no edit, so no
    // draft is saved and `setEditorSource` waits for ever (issue #570). Each plan differs from the last.
    for (const name of ["townhouse", "hillside-villa", "laneway-house"]) {
      const source = example(name);
      const a = await capture(inWorker, source);
      const b = await capture(onPage, source);
      expect(a.svg, `${name} is drawn`).toContain("<svg");
      expect(a, `${name}: the worker's render is the page's`).toEqual(b);
    }
    // A plan that does not compile reports the same errors either way.
    expect(await capture(inWorker, BROKEN_PLAN)).toEqual(await capture(onPage, BROKEN_PLAN));
    await expect(inWorker.locator("html")).toHaveAttribute("data-compiler", "worker");
    await expect(onPage.locator("html")).toHaveAttribute("data-compiler", "page");
    await inWorker.close();
    await onPage.close();
  });

  const failures: [string, () => void][] = [
    [
      "cannot be made",
      () => {
        (window as unknown as { Worker: unknown }).Worker = class {
          constructor() {
            throw new Error("Workers are blocked here");
          }
        };
      },
    ],
    [
      "fails to load",
      () => {
        (window as unknown as { Worker: unknown }).Worker = class extends EventTarget {
          constructor() {
            super();
            setTimeout(() => this.dispatchEvent(new Event("error")), 0);
          }
          postMessage() {}
          terminate() {}
        };
      },
    ],
    [
      // Stuck: loads, takes every request, answers none. The watchdog (WORKER_TIMEOUT_MS) stops it.
      "never answers",
      () => {
        (window as unknown as { Worker: unknown }).Worker = class extends EventTarget {
          postMessage() {}
          terminate() {}
        };
      },
    ],
  ];
  for (const [what, stub] of failures) {
    test(`a worker that ${what} falls back to compiling on the page, and editing still works`, async ({ page }) => {
      if (what === "never answers") test.slow(); // the first render waits out the watchdog
      await page.addInitScript(stub);
      await gotoEdit(page);
      await setEditorSource(page, SIMPLE_PLAN);
      await expect(page.locator("html")).toHaveAttribute("data-compiler", "page");
      const first = await page.locator(".pz-stage svg").getAttribute("viewBox");
      await setEditorSource(page, RESIZED_PLAN);
      await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).not.toBe(first);
      await expect(page.locator("#status")).not.toHaveClass(/err/);
      await setEditorSource(page, BROKEN_PLAN);
      await expect(page.locator("#status")).toHaveClass(/err/);
      await expect(page.locator("#errors .diagrow")).not.toHaveCount(0);
    });
  }
});

// SR6.17 PROBE (temporary, removed before merge): where WebKit's time goes on CI.
test.describe("SR6.17 probe", () => {
  const BEDROOM = `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 6000x4000 label "Bedroom"\n}`;
  /** Up to `n` rAF intervals, or until `capMs` passes, in ms; plus the running animations. */
  const frames = (page: Page, n = 3, capMs = 35_000) =>
    page.evaluate(
      ([n, capMs]) =>
        new Promise<{ gaps: number[]; anims: string[] }>((resolve) => {
          const t: number[] = [];
          const start = performance.now();
          const anims = document.getAnimations().map((a) => {
            const el = (a.effect as KeyframeEffect | null)?.target as Element | null;
            const name =
              (a as unknown as { transitionProperty?: string }).transitionProperty ??
              (a as unknown as { animationName?: string }).animationName ??
              a.constructor.name;
            return `${el?.tagName}#${el?.id}.${typeof el?.className === "string" ? el.className : ""}:${name}:${a.playState}`;
          });
          const tick = () => {
            t.push(performance.now());
            if (t.length > n || performance.now() - start > capMs)
              resolve({ gaps: [t[0]! - start, ...t.slice(1).map((v, i) => v - t[i]!)].map(Math.round), anims });
            else requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }),
      [n, capMs] as const,
    );
  const stageInfo = (page: Page) =>
    page.evaluate(() => {
      const st = document.querySelector<HTMLElement>(".pz-stage")!;
      const svg = st.querySelector("svg");
      return {
        svg: `${svg?.getAttribute("width")}x${svg?.getAttribute("height")}`,
        transform: getComputedStyle(st).transform,
        willChange: getComputedStyle(st).willChange,
        stageChildren: st.children.length,
        dpr: devicePixelRatio,
        ua: navigator.userAgent,
      };
    });
  const log = (label: string, v: unknown) =>
    console.log(`[SR6.17 ${test.info().project.name}] ${label} ${JSON.stringify(v)}`);
  /** The sum of the frames over 100 ms: the time WebKit spent rastering. */
  const slow = (g: { gaps: number[] }) => g.gaps.filter((v) => v > 100).reduce((a, b) => a + b, 0);
  const variants: [string, string | null, number | undefined][] = [
    ["as-is", null, undefined],
    ["old-shadow-back", ".pz-stage svg{box-shadow:0 3px 12px rgb(28 36 48 / 0.14)!important}", undefined],
  ];
  for (const [name, css, dpr] of variants)
    test.describe(name, () => {
      if (dpr) test.use({ deviceScaleFactor: dpr });
      test(`raster frames: ${name}`, { tag: "@engines" }, async ({ page, browserName }) => {
        test.skip(browserName !== "webkit", "WebKit only");
        test.setTimeout(240_000);
        if (css)
          await page.addInitScript((css) => {
            addEventListener("DOMContentLoaded", () => {
              const s = document.createElement("style");
              s.textContent = css;
              document.head.append(s);
            });
          }, css);
        const t0 = Date.now();
        await page.goto(`/${await shareHash(BEDROOM)}`);
        await waitForPlan(page);
        const loaded = Date.now() - t0;
        const view = await frames(page);
        const c0 = Date.now();
        await page.locator("#sourceToggle").click();
        const sourceClick = Date.now() - c0;
        const edit = await frames(page, 4);
        const edit2 = await frames(page, 4);
        const c1 = Date.now();
        await page.locator("#tab-checks").click();
        const checksClick = Date.now() - c1;
        log(`${name} summary`, {
          loaded,
          viewRaster: slow(view),
          sourceClick,
          editRaster: slow(edit) + slow(edit2),
          checksClick,
          view: view.gaps,
          edit: [...edit.gaps, ...edit2.gaps],
          info: await stageInfo(page),
        });
      });
    });
});
