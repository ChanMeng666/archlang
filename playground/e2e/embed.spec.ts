import { fileURLToPath } from "node:url";
import { chunkWalkOf } from "../scripts/chunk-walk.mjs";
import { expect, type Page, test } from "@playwright/test";
import { expectReadableAtBothWidths } from "../../e2e/control-contrast.js";
import { SAMPLES } from "../src/samples.js";
import {
  AUTOSAVE_KEY,
  BROKEN_PLAN,
  DEFAULT_PLAN,
  SAVE_DATA,
  emulateConnection,
  enterEdit,
  openShare,
  SIMPLE_PLAN,
  embedHash,
  gotoEdit,
  setEditorSource,
  expectPlanNamed,
  openGallery,
  openMore,
  planCard,
  shareHash,
  waitForPlan,
  watchForProblems,
  watchStatus,
  undone,
} from "./fixtures.js";

const OPENINGS = /\/assets\/opening-core-[\w-]+\.js(?:\?.*)?$/;
const ROOM = `room id=a at (0,0) size 4000x3600 label "Kitchen"
  walls from rooms exterior 200 partition 100
  window on a.top at 600 from face end to jamb width 1200`;
const TAPE = `plan "Tape" { ${ROOM} }`;
const GABLE = `plan "Gable" {
  wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
  room at (0,0) size 9000x7000 label "Attic"
  roof overhang 500 ridge x pitch 40 eaves 1720 dormer up 2000 6000 eaves 2800 pitch 5 ceiling 2400
}`;
const windowShape = (page: Page) => page.locator('.pz-stage [data-arch-kind="window"][data-arch-primary]');

// Act before the render or the autosave that setEditorSource normally waits for.
async function typeSource(page: Page, text = TAPE) {
  await page.locator(".cm-content").click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.insertText(text);
}

const KEEP_CHUNK = /\/assets\/keep-measures-[\w-]+\.js/;
const holdKeepChunk = (page: Page) => holdChunk(page, KEEP_CHUNK);
const holdOpenings = (page: Page) => holdChunk(page, OPENINGS);

async function holdChunk(page: Page, chunk: RegExp) {
  let release!: () => void;
  const wait = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(chunk, async (route) => {
    await wait;
    await route.continue();
  });
  return release;
}

test.describe("opening measurements", () => {
  test("Share loads the measured first-use path and the default plan edits without the reader", async ({ page }) => {
    test.skip(!!process.env.E2E_BASE_URL, "reads the local build");
    await emulateConnection(page, SAVE_DATA);
    const release = await holdOpenings(page);
    const requests: string[] = [];
    page.on("request", (r) => {
      if (OPENINGS.test(r.url())) requests.push(r.url());
    });
    // Snapshot the modules the page has loaded when it sends its first plan,
    // before facts and editor modules can obscure the first-use boundary.
    await page.addInitScript(() => {
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, ...args: Parameters<Worker["postMessage"]>) {
        if (typeof args[0]?.source === "string") performance.mark("plan-sent");
        return post.apply(this, args);
      } as Worker["postMessage"];
    });
    try {
      await page.goto("/");
      await expect(page.locator(".pz-stage svg")).toBeVisible();
      await openShare(page);
      await waitForPlan(page);
      await expect(page.locator("#copyLink")).toBeEnabled();
      const loaded = await page.evaluate(() => {
        const sent = performance.getEntriesByName("plan-sent")[0]!.startTime;
        return performance
          .getEntriesByType("resource")
          .filter((r) => r.startTime + r.duration <= sent)
          .map((r) => new URL(r.name).pathname.slice(1))
          .filter((path) => /^assets\/.*\.js$/.test(path));
      });
      const walk = chunkWalkOf(fileURLToPath(new URL("../dist/", import.meta.url)));
      const { firstUsePath } = walk.indexPaths();
      // The static budget omits the four independent dynamic entries:
      // the compiler worker itself, the Knobs panel's extras, the Knobs tip and the gallery samples.
      // Compare both directions so an extra blocking download fails the test.
      const extras = [...new Set(loaded)].filter((f) => !firstUsePath.includes(f));
      expect(extras.map((f) => f.replace(/-[\w-]{8}\.js$/, "")).sort()).toEqual([
        "assets/compile-worker",
        "assets/knob-extras",
        "assets/knobs-tip",
        "assets/samples",
      ]);
      expect([...new Set(loaded)].sort()).toEqual([...firstUsePath, ...extras].sort());
      await page.keyboard.press("Escape");
      await enterEdit(page);
      const edited = DEFAULT_PLAN.source.replace('label "Bedroom"', 'label "Quiet bedroom"');
      await setEditorSource(page, edited);
      await expect(page.locator(".pz-stage svg")).toContainText("Quiet bedroom");
      expect(requests).toEqual([]);
    } finally {
      release();
    }
  });

  for (const [mode, connection] of [
    ["Save-Data", SAVE_DATA],
    ["2g", { saveData: false, effectiveType: "2g" }],
  ] as const) {
    test(mode + " skips the warm-up but still fetches a required measurement", async ({ page }) => {
      await emulateConnection(page, connection);
      const requests: string[] = [];
      page.on("request", (r) => {
        if (OPENINGS.test(r.url())) requests.push(r.url());
      });
      await gotoEdit(page);
      await page.waitForTimeout(1500);
      expect(requests).toEqual([]);
      await setEditorSource(page, TAPE);
      await expect(windowShape(page)).toHaveAttribute("points", /^2100,/);
      expect(requests.length).toBeGreaterThan(0);
    });
  }

  for (const embed of [false, true]) {
    test("a label can say jamb without the reader on the " + (embed ? "embed" : "editor"), async ({ page }) => {
      const errors: string[] = [];
      page.on("pageerror", (err) => errors.push(err.message));
      await page.route(OPENINGS, (route) => route.abort());
      const failed = page.waitForEvent("requestfailed", (r) => OPENINGS.test(r.url()));
      const hash = await shareHash(SIMPLE_PLAN.replace('"Main"', '"West jamb"'));
      if (embed) await page.goto("/embed.html" + hash);
      else await gotoEdit(page, hash);
      await failed;
      await expect(page.locator(".pz-stage svg")).toContainText("West jamb");
      if (embed) await expect(page.locator("#embedErr")).toBeHidden();
      else {
        await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
        await expect(page.locator("#intentSrc")).toHaveValue(/around 24 m² total/);
        await page.locator("#tab-facts").click();
        await expect(page.locator("#takeoffOutput")).toContainText("Windows");
        await openMore(page);
        await page.locator("#finishSrc").click();
        await expect(page.locator(".cm-content")).toContainText("paper ");
      }
      expect(errors).toEqual([]);
    });
  }

  test("the missing shared chunk only holds up an actual measurement", async ({ page }) => {
    await page.route(KEEP_CHUNK, (route) => route.abort());
    await page.goto("/embed.html" + (await embedHash(SIMPLE_PLAN.replace('"Main"', '"West jamb"'), "editable=1")));
    await expect(page.locator(".pz-stage svg")).toContainText("West jamb");
    await page.locator("#embedSrc").fill(TAPE);
    await expect(page.locator("#embedErr")).toContainText("Part of this drawing did not load.");
    await expect(page.locator("#embedErr")).toContainText("Showing the previous plan.");
    await expect(page.locator(".pz-stage svg")).toContainText("West jamb");
  });

  test("a long text is drawn cut off while the code that places it is late, then whole (RM9.950)", async ({ page }) => {
    const release = await holdChunk(page, KEEP_CHUNK);
    const long = `dim (0,0)->(900,0) offset -900 text "${"long words ".repeat(30)}"\n}`;
    await page.goto(`/embed.html${await shareHash(SIMPLE_PLAN.replace(/\}$/, long))}`);
    await expect(page.locator("#embedErr")).toContainText("may be cut off", { timeout: 12000 });
    await expect(page.locator(".pz-stage svg")).toContainText("long words");
    const cut = await page.locator(".pz-stage").innerHTML();
    release();
    await expect(page.locator("#embedErr")).toBeHidden();
    await expect(page.locator(".pz-stage svg")).toContainText("long words");
    expect(await page.locator(".pz-stage").innerHTML()).not.toBe(cut);
  });

  test("an edit waiting for a real measurement survives reload in the draft and link", async ({ page }) => {
    await page.route(OPENINGS, (route) => route.abort());
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    const old = page.url();
    await setEditorSource(page, TAPE);
    await expect(page.locator("#statusText")).toContainText("Part of this drawing did not load");
    await expect.poll(() => page.url()).not.toBe(old);
    expect(new URL(page.url()).hash).toMatch(/^#z=.+&edit/);
    expect(await page.evaluate((key) => localStorage.getItem(key), AUTOSAVE_KEY)).toBe(TAPE);
    await page.unroute(OPENINGS);
    await page.reload();
    await waitForPlan(page);
    await expect(page.locator(".cm-content")).toContainText("from face end to jamb");
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,/);
  });

  for (const embed of [false, true]) {
    test(`a cold ${embed ? "embed" : "editor"} reads the dormer after a named height`, async ({ page }) => {
      const source = GABLE.replace("wall id=shell", "let h1eaves = 1720\n  wall id=shell").replace(
        "eaves 1720",
        "eaves h1eaves",
      );
      await emulateConnection(page, SAVE_DATA);
      await page.goto(`/${embed ? "embed.html" : ""}${await shareHash(source)}${embed ? "" : "&edit"}`);
      await expect(page.locator(".pz-stage svg")).toContainText("Attic");
      if (!embed) await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    });

    test(`two inch marks keep their diagnostic on the ${embed ? "embed" : "editor"}`, async ({ page }) => {
      const source = GABLE.replace("500 ridge", '12" ridge').replace("1720 dormer", '68" dormer');
      await emulateConnection(page, SAVE_DATA);
      await page.goto(`/${embed ? "embed.html" : ""}${await shareHash(source)}${embed ? "" : "&edit"}`);
      const detail = page.locator(embed ? "#embedErr" : "#errors .diag-error .diag-msg").first();
      await expect(detail).toContainText("Imperial length in an unsupported form");
      if (!embed) await expect(page.locator("#errors")).toContainText("E_IMPERIAL_FORM");
    });
  }

  for (const embed of [false, true]) {
    test(`a cold ${embed ? "embed" : "page"} loads a roof's code, and only for a plan with a roof`, async ({
      page,
    }) => {
      await emulateConnection(page, SAVE_DATA);
      const requests: string[] = [];
      page.on("request", (r) => {
        if (OPENINGS.test(r.url())) requests.push(r.url());
      });
      const url = async (source: string) => `/${embed ? "embed.html" : ""}${await shareHash(source)}`;
      const roof = /^ {2}roof.*$/m;
      await page.goto(await url(GABLE.replace(roof, "")));
      await expect(page.locator(".pz-stage svg")).toContainText("Attic");
      expect(requests).toEqual([]);
      await page.goto("about:blank");
      const plain = GABLE.replace(/ dormer.*$/m, "");
      await page.goto(await url(plain));
      await expect(page.locator(".pz-stage svg")).toContainText("Attic");
      // The editor page runs the same file twice, on the page and in its worker; the embed has no worker.
      expect(new Set(requests).size).toBe(1);
      if (embed) expect(requests).toHaveLength(1);
      // The outline of the roof, the drawing's one dashed shape.
      await expect(page.locator(".pz-stage svg polygon[stroke-dasharray]")).toHaveCount(1);
    });
  }

  test("a cold embed says so when a roof's code does not load", async ({ page }) => {
    await page.route(OPENINGS, (route) => route.abort());
    await page.goto(`/embed.html${await shareHash(GABLE.replace(/ dormer.*$/m, ""))}`);
    await expect(page.locator("#embedErr")).toContainText("Part of this drawing did not load");
    await expect(page.locator(".pz-stage svg")).toHaveCount(0);
  });

  test("Format waits for the first dormer before rewriting the document", async ({ page }) => {
    await emulateConnection(page, SAVE_DATA);
    const release = await holdOpenings(page);
    try {
      // Warm the formatter itself so its own download cannot hide a race.
      await gotoEdit(page, await shareHash(SIMPLE_PLAN.replace('"E2E" {', '"E2E"{')));
      const status = await watchStatus(page);
      await page.evaluate(() => document.getElementById("formatSrc")!.click());
      await status.expectFlash(await undone(page, "Formatted"));
      const requested = page.waitForRequest(OPENINGS);
      await typeSource(page, GABLE.replace('"Gable" {', '"Gable"{'));
      await page.evaluate(() => document.getElementById("formatSrc")!.click());
      await requested;
      await expect(page.locator(".cm-content")).toContainText('plan "Gable"{');
      release();
      await status.expectFlash(await undone(page, "Formatted"));
      await expect(page.locator(".cm-content")).toContainText('plan "Gable" {');
      await expect(page.locator(".cm-content")).toContainText("dormer up 2000 6000");
    } finally {
      release();
    }
  });

  test("Format leaves the dormer in place when its module is offline", async ({ page }) => {
    await emulateConnection(page, SAVE_DATA);
    await page.route(OPENINGS, (route) => route.abort());
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await typeSource(page, GABLE.replace('"Gable" {', '"Gable"{'));
    await expect(page.locator("#statusText")).toContainText("Part of this drawing did not load");
    const status = await watchStatus(page);
    await openMore(page);
    await page.locator("#formatSrc").click();
    await status.expectFlash("Part of this drawing did not load. Reload the page to try again.");
    await expect(page.locator(".cm-content")).toContainText('plan "Gable"{');
    await expect(page.locator(".cm-content")).toContainText("dormer up 2000 6000");
  });

  test("Format works while a library and opening measurements are unavailable", async ({ page }) => {
    const release = await holdChunk(page, /\/assets\/bundled-libs-[\w-]+\.js/);
    const releaseOpenings = await holdOpenings(page);
    try {
      await gotoEdit(page, await shareHash(SIMPLE_PLAN));
      await typeSource(page, 'plan "Test"{import "lib/missing.arch": wing\n' + ROOM + "}");
      const status = await watchStatus(page);
      await openMore(page);
      await page.locator("#formatSrc").click();
      await status.expectFlash(await undone(page, "Formatted"));
      await expect(page.locator(".cm-content")).toContainText("to jamb");
    } finally {
      release();
      releaseOpenings();
    }
  });

  test("an unavailable library still lets Finish report unresolved imports", async ({ page }) => {
    await page.route(/\/assets\/bundled-libs-[\w-]+\.js/, (route) => route.abort());
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await typeSource(page, 'plan "Test" { import "lib/tape.arch": wing place wing() as east at (0,0) }');
    await expect(page.locator("#errors .diag-msg").first()).toContainText(
      'Cannot resolve imported module "lib/tape.arch"',
    );
    await expect(page.locator("#errors")).toContainText("E_IMPORT_NOT_FOUND");
    const status = await watchStatus(page);
    await openMore(page);
    await page.locator("#finishSrc").click();
    await status.expectFlash("Finish added nothing: 1 unresolved (see Checks)");
    await expect(page.getByRole("region", { name: "Finish results" })).toContainText("the plan does not compile");
  });

  for (const [name, placement, message] of [
    ["inch mark", '6" from end to jamb', "Imperial length in an unsupported form"],
    ["nonbreaking space", "600 from end to\u00a0jamb", 'Unexpected character "\u00a0"'],
    ["ideographic space", "600 from end to\u3000jamb", 'Unexpected character "\u3000"'],
    ["semicolon", "600 from end;to jamb", 'Unexpected character ";"'],
  ]) {
    for (const embed of [false, true]) {
      test(`cold ${name} on the ${embed ? "embed" : "editor"} preserves the compiler diagnostic`, async ({ page }) => {
        const errors: string[] = [];
        page.on("pageerror", (err) => errors.push(err.message));
        const bad = TAPE.replace("600 from face end to jamb", placement);
        const loaded = page.waitForResponse(OPENINGS);
        await page.goto(`/${embed ? "embed.html" : ""}${await shareHash(bad)}${embed ? "" : "&edit"}`);
        expect((await loaded).ok()).toBe(true);
        const detail = page.locator(embed ? "#embedErr" : "#errors .diag-error .diag-msg").first();
        await expect(detail).toContainText(message);
        if (!embed) await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
        expect(errors).toEqual([]);
      });
    }
  }

  test("a cold editor and a reload use the measured plan's own brief", async ({ page }) => {
    await gotoEdit(page, await shareHash(TAPE));
    for (const reload of [false, true]) {
      if (reload) {
        await page.reload();
        await waitForPlan(page);
      }
      await expect(page.locator("#intentSrc")).toHaveValue(/"rooms": 1,/);
      await expect(page.locator("#intentSrc")).toHaveValue(/around 14 m² total/);
      await page.locator("#tab-checks").click();
      await expect(page.locator("#intentOutput")).toContainText("Plan satisfies the brief");
    }
  });

  test("an untouched brief follows a restored snapshot while the reader is arriving", async ({ page }) => {
    await page.addInitScript((src) => {
      localStorage.setItem("archlang.pg.snapshots", JSON.stringify([{ name: "Tape", src, ts: Date.now() }]));
    }, TAPE);
    const release = await holdOpenings(page);
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await page.locator("#tab-checks").click();
    await expect(page.locator("#intentSrc")).toHaveValue(/around 24 m² total/);
    await openMore(page);
    await page.locator("#saved").click();
    await page.locator(".snap-pop .snap-restore").click();
    await expect(page.locator(".cm-content")).toContainText("to jamb");
    await expect(page.locator("#intentOutput")).not.toContainText("Plan satisfies the brief");
    release();
    await page.locator("#tab-preview").click();
    await waitForPlan(page);
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,/);
    await expect(page.locator(".pz-stage svg")).toBeInViewport({ ratio: 0.99 });
    await expect(page.locator("#intentSrc")).toHaveValue(/around 14 m² total/);
    await expect(page.locator("#intentOutput")).toContainText("Plan satisfies the brief");
  });

  test("Finish waits for an edit while the opening reader is in flight", async ({ page }) => {
    const release = await holdOpenings(page);
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await typeSource(page);
    await page.evaluate(() => document.getElementById("finishSrc")!.click());
    release();
    await expect(page.locator(".cm-content")).toContainText("paper ");
    await expect(page.locator(".cm-content")).toContainText("to jamb");
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,/);
  });

  test("Finish after a failed fetch says what is missing and preserves the document", async ({ page }) => {
    await page.route(OPENINGS, (route) => route.abort());
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await typeSource(page);
    await expect(page.locator("#statusText")).toContainText("Part of this drawing did not load");
    const status = await watchStatus(page);
    await openMore(page);
    await page.locator("#finishSrc").click();
    await status.expectFlash("Part of this drawing did not load. Reload the page to try again.");
    expect(await page.locator(".cm-content .cm-line").allTextContents()).toEqual(TAPE.split("\n"));
  });

  for (const open of [true, false])
    test(`the 3D tab drops the plan from before when a dormer does not load, ${open ? "open during the edit" : "opened after it"} (RM9.898)`, async ({
      page,
    }) => {
      await page.route(OPENINGS, (route) => route.abort());
      await gotoEdit(page, await shareHash(SIMPLE_PLAN));
      const [tab, canvas, message] = ["#tab-preview3d", ".p3d-canvas", ".p3d-message"].map((s) => page.locator(s));
      await tab!.click();
      await expect(canvas!).toBeVisible();
      if (!open) await page.locator("#tab-preview").click();
      await typeSource(page, GABLE);
      await expect(page.locator("#statusText")).toContainText("Part of this drawing did not load");
      if (!open) await tab!.click();
      await expect(message!).toHaveText(
        "No 3D preview: Part of this drawing did not load. Reload the page to try again.",
      );
      await expect(canvas!).toBeHidden();
      // A plan that needs nothing more is drawn again.
      await typeSource(page, SIMPLE_PLAN);
      await expect(canvas!).toBeVisible();
      await expect(message!).toBeHidden();
    });

  test("the reader arriving after the wait redraws the current plan", async ({ page }) => {
    const release = await holdOpenings(page);
    await page.goto(`/${await shareHash(TAPE)}`);
    await expect(page.locator("#statusText")).toContainText("Part of this drawing did not load", { timeout: 12000 });
    release();
    await expect(windowShape(page)).toHaveCount(1);
    await expect(page.locator(".pz-stage svg")).toContainText("Kitchen");
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,/);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    await expect(page.locator("#statusText")).not.toContainText("Part of this drawing did not load");
  });

  test("an imported indoor room draws without the shared keep chunk", async ({ page }) => {
    const lib = {
      "lib/tape.arch": 'plan "Library" { component wing() { room at (0,0) size 4000x3600 label "Drawing" } }',
    };
    await page.route(/\/assets\/bundled-libs-[\w-]+\.js/, (route) =>
      route.fulfill({ contentType: "text/javascript", body: `export const BUNDLED_LIBS = ${JSON.stringify(lib)};` }),
    );
    const release = await holdKeepChunk(page);
    const requested = page.waitForRequest(KEEP_CHUNK);
    const openings: string[] = [];
    page.on("request", (r) => {
      if (OPENINGS.test(r.url())) openings.push(r.url());
    });
    const source = 'plan "Tape" { import "lib/tape.arch": wing place wing() as east at (0,0) }';
    await page.goto(`/embed.html${await embedHash(source)}`);
    await requested;
    try {
      await expect(page.locator(".pz-stage svg")).toContainText("Drawing", { timeout: 10_000 });
      await expect(page.locator("#embedErr")).toBeHidden();
      expect(openings).toEqual([]);
    } finally {
      release();
    }
  });

  test("a shared drawing waits for the calculation in the worker itself", async ({ page }) => {
    const measured = TAPE.replace("window on", "window id=w on")
      .replace("to jamb", "to # gap\n jamb")
      .replace("1200 }", "1200\n keep offset w from a.left 2700 hard }");
    await page.goto(`/${await shareHash(measured)}`);
    await waitForPlan(page);
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,\S+ 3300,/);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    const worker = page.workers().find((w) => /\/assets\/compile-worker-/.test(w.url()));
    expect(worker).toBeDefined();
    const urls = await worker!.evaluate(() => performance.getEntriesByType("resource").map((e) => e.name));
    expect(urls.some((url) => OPENINGS.test(url))).toBe(true);
  });

  test("the built-in drawing warms the reader at idle without waiting for it", async ({ page }) => {
    const release = await holdOpenings(page);
    const warming = page.waitForRequest(OPENINGS);
    await page.goto("/");
    await warming;
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    release();
  });

  test("background loading follows the first drawing and typing to jamb waits for it", async ({ page }) => {
    const release = await holdOpenings(page);
    const requests: string[] = [];
    page.on("request", (r) => {
      if (OPENINGS.test(r.url())) requests.push(r.url());
    });
    const source = TAPE.replace("600 from face end to jamb width", "1000 from end\n  width");
    await gotoEdit(page, await shareHash(source));
    await expect(windowShape(page)).toHaveAttribute("points", /^2400,/);
    await expect.poll(() => requests.length).toBeGreaterThan(0);
    await page.locator(".cm-content").click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.press("ArrowUp");
    await page.keyboard.press("End");
    await page.keyboard.type(" to jamb");
    await expect(page.locator(".cm-content")).toContainText("end to jamb");
    release();
    await expect(windowShape(page)).toHaveAttribute("points", /^1800,\S+ 3000,/);
    expect(requests.length).toBeGreaterThan(0);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    await setEditorSource(page, TAPE);
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,/);
  });

  for (const embed of [false, true]) {
    test(`an imported storey alone needs the calculation on the ${embed ? "embed" : "main"} page`, async ({ page }) => {
      const files = { "lib/tape.arch": `plan "Library" { component wing() { ${ROOM} } }` };
      await page.route(/\/assets\/bundled-libs-[\w-]+\.js/, (route) =>
        route.fulfill({
          contentType: "text/javascript",
          body: `export const BUNDLED_LIBS = ${JSON.stringify(files)};`,
        }),
      );
      const source = `plan "Tape" { import "lib/tape.arch": wing
        level 2 { place wing() as east at (0,0) } }`;
      const loaded = page.waitForResponse(OPENINGS);
      await page.goto(`/${embed ? "embed.html" : ""}${await shareHash(source)}`);
      await waitForPlan(page);
      expect((await loaded).ok()).toBe(true);
      await expect(page.locator(".pz-stage svg")).toContainText("Kitchen");
      await expect(page.locator('.pz-stage polygon[points^="2100,111.76 3300,"]')).toHaveCount(1);
      if (!embed) await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    });
  }

  test("a missing calculation retries the job without retiring the worker", async ({ page }) => {
    // The page obtains the module URL before it can send the worker its request.
    let requests = 0;
    await page.route(OPENINGS, (route) => (++requests === 2 ? route.abort() : route.continue()));
    await page.goto(`/${await shareHash(TAPE)}`);
    await waitForPlan(page);
    await expect(windowShape(page)).toHaveAttribute("points", /^2100,\S+ 3300,/);
    await expect(page.locator("html")).toHaveAttribute("data-compiler", "worker");
    expect(requests).toBeGreaterThan(1);
    const worker = page.workers().find((w) => /\/assets\/compile-worker-/.test(w.url()));
    expect(worker).toBeDefined();
    await page.locator("#sourceToggle").click();
    await setEditorSource(page, TAPE.replace("600 from", "700 from"));
    await expect(windowShape(page)).toHaveAttribute("points", /^2000,/);
    expect(page.workers()).toContain(worker);
    expect(requests).toBeGreaterThan(2);
  });

  test("an edit needing an unavailable calculation keeps the last drawing visibly stale", async ({ page }) => {
    await page.route(OPENINGS, (route) => route.abort());
    await gotoEdit(page, await shareHash(SIMPLE_PLAN));
    await typeSource(page);
    await expect(page.locator("#statusText")).toContainText("Part of this drawing did not load");
    await expect(page.locator("html")).toHaveAttribute("data-stale", "");
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    await setEditorSource(page, TAPE.replace("600 from face end to jamb", "1200 from end"));
    await expect(page.locator("html")).not.toHaveAttribute("data-stale");
    await expect(windowShape(page)).toHaveAttribute("points", /^2200,/);
  });

  test("a dormer waits for the opening reader and retries without a partial drawing", async ({ page }) => {
    const source = GABLE;
    const requests: string[] = [];
    page.on("request", (request) => {
      if (KEEP_CHUNK.test(request.url())) requests.push(request.url());
    });
    await page.route(OPENINGS, (route) => route.abort());
    await page.goto(`/embed.html${await embedHash(source)}`);
    await expect(page.locator("#embedErr")).toContainText("Part of this drawing did not load");
    await expect(page.locator(".pz-stage svg")).toHaveCount(0);
    await page.unroute(OPENINGS);
    const loaded = page.waitForResponse(OPENINGS);
    await page.reload();
    expect((await loaded).ok()).toBe(true);
    await expect(page.locator(".pz-stage svg")).toContainText("Attic");
    await expect(page.locator("#embedErr")).toBeHidden();
    expect(requests).toEqual([]);
  });

  test("an interrupted embed shows a load notice and no source error card", async ({ page }) => {
    await page.route(OPENINGS, (route) => route.abort());
    await page.goto(`/embed.html${await embedHash(TAPE)}`);
    await expect(page.locator("#embedErr")).toHaveText(
      "Part of this drawing did not load. Reload the page to try again.",
    );
    await expect(page.locator(".pz-stage svg")).toHaveCount(0);
    await page.unroute(OPENINGS);
    await page.reload();
    await expect(page.locator(".pz-stage svg")).toContainText("Kitchen");
    await expect(page.locator("#embedErr")).toBeHidden();
  });
});

/**
 * The chrome-less embed page — the thing third-party blogs `<iframe>` in.
 *
 * It has no editor to fall back on and no chrome to explain itself, so its
 * failure modes are the interesting part: a broken plan must draw the
 * self-describing error CARD, an undecodable link must still draw SOMETHING, and
 * a live edit must never blank a plan that already rendered.
 *
 * TAG `@prod` — PER TEST, deliberately NOT on the describe.
 * `.github/workflows/nightly.yml` re-runs the tagged subset against the LIVE
 * https://playground.archlang.uk (`E2E_BASE_URL` + `--grep @prod`), so only the
 * pure LOAD-AND-LOOK cases carry the tag: navigate to a `#z=` URL, assert what
 * was drawn. The typing cases below (`editable=1`, the transient-error latch),
 * the theme swap and the zoom toolbar stay UNTAGGED — not because they are unsafe
 * against production, but because the nightly subset is meant to be small and
 * boringly deterministic. Anything that downloads, touches the clipboard, or
 * depends on persisted state must never be tagged.
 */
test.describe("embed page", () => {
  const survey = SIMPLE_PLAN.replace("grid 100", "site { terrain { tri (0,0,0) (16000,0,0) (0,16000,0) } }");
  const reader = /\/assets\/site-keeps-core-[\w-]+\.js(?:\?.*)?$/;

  test("a cold near-jamb drawing needs no wall survey reader", async ({ page }) => {
    const requests: string[] = [];
    page.on("request", (r) => {
      if (reader.test(r.url())) requests.push(r.url());
    });
    const loaded = page.waitForResponse(OPENINGS);
    const src = TAPE;
    await page.goto(`/embed.html${await embedHash(src)}`);
    await waitForPlan(page);
    expect((await loaded).ok()).toBe(true);
    await expect(page.locator(".pz-stage svg")).toContainText("Kitchen");
    await expect(page.locator('.pz-stage polygon[points^="2100,111.76 3300,"]')).toHaveCount(1);
    await expect(page.locator("#embedErr")).toBeHidden();
    expect(requests).toEqual([]);
  });

  test("a failed terrain load labels the embedded survey as unchecked", async ({ page }) => {
    await page.route(reader, (route) => route.abort());
    await page.goto(`/embed.html${await embedHash(survey)}`);
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    await expect(page.locator("#embedErr")).toBeVisible();
    await expect(page.locator("#embedErr")).toContainText("Terrain checks did not load");
  });

  test("a failed join check keeps the embedded drawing and labels roof windows as unchecked", async ({ page }) => {
    const src = `plan "Two roofs" {
      units mm
      room at (0,0) size 6000x4000 label "Study"
      roof polygon (0,0) (6000,0) (6000,4000) (0,4000) ridge x pitch 35
      roof polygon (8000,0) (14000,0) (14000,4000) (8000,4000) ridge x pitch 35
      roof_window at (3000,1000) width 780 length 1180
    }`;
    await page.route(reader, (route) => route.abort());
    await page.goto(`/embed.html${await embedHash(src)}`);
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("Study");
    await expect(page.locator("#embedErr")).toBeVisible();
    await expect(page.locator("#embedErr")).toHaveText(
      "Roof window joins were not checked. Reload the page to try again.",
    );
  });

  test("a loaded terrain reader checks the embedded survey", async ({ page }) => {
    const loaded = page.waitForResponse(reader);
    await page.goto(`/embed.html${await embedHash(survey)}`);
    await waitForPlan(page);
    expect((await loaded).ok()).toBe(true);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    await expect(page.locator("#embedErr")).toBeHidden();
    // The same reader must reject a survey with no area.
    const flat = survey.replace("(0,16000,0)", "(32000,0,0)");
    await page.goto(`/embed.html?editable=1${await embedHash(flat)}`);
    await expect(page.locator("#embedErr")).toContainText("collinear corners");
  });

  test("embed controls stay readable", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    await expectReadableAtBothWidths(page);
  });

  test("renders a plan from a #z= link", { tag: "@prod" }, async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    await expect(page.locator("#embedErr")).toBeHidden();
    // Chrome-less: no header, no tabs, no editor unless asked for.
    await expect(page.locator("header")).toHaveCount(0);
    await expect(page.locator(".embed-editor")).toBeHidden();
  });

  test("loads every asset — no 404s, no console errors", { tag: "@prod" }, async ({ page }) => {
    // The page source references `/brand/*.svg` and `/src/embed.ts` with ROOT-
    // ABSOLUTE paths while vite's `base` is "./". This asserts that the BUILT
    // page's paths actually resolve under `vite preview` — see the verdict note
    // at the bottom of this file.
    const problems = watchForProblems(page);
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`, { waitUntil: "networkidle" });
    await waitForPlan(page);

    expect(problems.badResponses, "4xx/5xx responses on the embed page").toEqual([]);
    expect(problems.failedRequests, "failed requests on the embed page").toEqual([]);
    expect(problems.pageErrors, "uncaught exceptions").toEqual([]);
    expect(problems.consoleErrors, "console.error output").toEqual([]);
    // The brand mark and favicon are the two assets whose paths were in doubt.
    await expect(page.locator(".embed-brand img")).toBeVisible();
  });

  // Card PG5a: the embed imports the compiler statically, and the compiler once imported the
  // PDF library's chunk with it. The embed has no PDF export, so it fetches no pdfkit, no exporter
  // and no font for one (the startup-chunks gate in preview3d.spec.ts reads the same from the build).
  test("fetches no PDF chunk", async ({ page }) => {
    const fetched: string[] = [];
    page.on("request", (r) => {
      if (/\/assets\/(?:pdfkit|pdf-export|Roboto-Regular)[-.][^/]*$/.test(r.url())) fetched.push(r.url());
    });
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`, { waitUntil: "networkidle" });
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    expect(fetched, "no PDF chunk or font is fetched by the embed").toEqual([]);
  });

  test("refusing only describe leaves the embed working and the full page drawn, its facts asked for again", async ({
    page,
  }) => {
    const describeChunk = /\/assets\/describe-[\w-]+\.js(?:\?.*)?$/;
    const refused: string[] = [];
    await page.route(describeChunk, (route) => {
      refused.push(route.request().url());
      return route.abort();
    });
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    expect(refused).toEqual([]);

    // Positive control on the same build. A renamed chunk must not turn the first half green.
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(`/${await shareHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    await expect(page.locator('html[data-facts="failed"]')).toHaveCount(1, { timeout: 15_000 });
    expect(refused.length).toBeGreaterThan(0);
    // The boot is a success all the same: the drawing is up, and only the facts line says what is missing.
    await expect(page.locator("html[data-boot-failed]")).toHaveCount(0);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    await expect(page.locator("#facts")).toContainText("the plan facts did not load");
    await expect(page.locator("#copyLink")).toBeEnabled();
    // The next render asks again (in place: Chromium forgets a refused module).
    await page.unroute(describeChunk);
    await openMore(page);
    await page.locator("#accessible").check();
    await expect(page.locator("#facts")).toContainText("1 room ·", { timeout: 15_000 });
    await expect(page.locator("html[data-facts]")).toHaveCount(0);
    await expect(page.locator(".pz-stage svg desc")).toContainText("1-room");
    expect(errors).toEqual([]);
  });

  test("the gallery lists the samples and names the linked plan while the compiler is pending", async ({ page }) => {
    const compilerChunk = /\/assets\/compiler-[\w-]+\.js(?:\?.*)?$/;
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(compilerChunk, async (route) => {
      await held;
      await route.continue();
    });
    // Example cards ship in the HTML. Only the samples prove that fillGallery has run.
    const sample = SAMPLES[0];
    const requested = page.waitForRequest(compilerChunk);
    try {
      await page.goto(`/${await shareHash(sample.source)}`, { waitUntil: "domcontentloaded" });
      await requested;
      await openGallery(page);
      for (const { label } of SAMPLES) await expect(planCard(page, label)).toBeVisible();
      await expectPlanNamed(page, sample.label);
      await expect(page.locator("#planName")).toHaveText(sample.label);
    } finally {
      release();
    }
    await waitForPlan(page);
  });

  test("editable=1 shows the editor and live-recompiles", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "editable=1")}`);
    await waitForPlan(page);

    const textarea = page.locator("#embedSrc");
    await expect(page.locator(".embed-editor")).toBeVisible();
    await expect(textarea).toHaveValue(SIMPLE_PLAN);

    const before = await page.locator(".pz-stage svg").getAttribute("viewBox");
    await textarea.fill(SIMPLE_PLAN.replace(/6000/g, "9000"));
    await expect.poll(() => page.locator(".pz-stage svg").getAttribute("viewBox")).not.toBe(before);
  });

  test("a transient error while typing keeps the last good preview", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "editable=1")}`);
    await waitForPlan(page);
    const good = await page.locator(".pz-stage svg").getAttribute("viewBox");

    await page.locator("#embedSrc").fill(BROKEN_PLAN);
    // The error strip appears…
    await expect(page.locator("#embedErr")).toBeVisible();
    await expect(page.locator("#embedErr")).toHaveText(/^\d+ errors?: .+Showing the previous plan\.$/s);
    // …but the plan that already rendered stays on screen (the last-good latch).
    expect(await page.locator(".pz-stage svg").getAttribute("viewBox")).toBe(good);
  });

  test("a plan that is broken on FIRST load draws the self-describing error card", { tag: "@prod" }, async ({
    page,
  }) => {
    await page.goto(`/embed.html${await embedHash(BROKEN_PLAN)}`);
    // No good render to keep, so `onError: "svg"` renders the card instead of a blank box.
    await expect(page.locator("#embedErr")).toBeVisible();
    await expect(page.locator("#embedErr")).not.toContainText("Showing the previous plan.");
    await expect(page.locator(".pz-stage svg")).toBeVisible();
    await expect(page.locator(".pz-stage svg")).toContainText(/error/i);
  });

  test("theme=<key> restyles the drawing", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    const plain = await page.locator(".pz-stage svg").innerHTML();

    // CAREFUL: a `goto` that changes only the FRAGMENT is a same-document
    // navigation — the module never re-runs and the new `theme=` would be read
    // by nobody. The embed reads its params once, at module scope, so the second
    // URL needs a real document load. (Getting this wrong makes the app look
    // broken when it isn't; it cost a bug hunt.)
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "theme=blueprint")}`);
    await page.reload();
    await waitForPlan(page);
    expect(await page.locator(".pz-stage svg").innerHTML()).not.toBe(plain);
    // The blueprint ground, concretely — not just "something changed".
    expect(await page.locator(".pz-stage svg").innerHTML()).toContain("#0e4a82");
  });

  test("an unknown theme key is ignored rather than fatal", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "theme=not-a-theme")}`);
    await waitForPlan(page);
    await expect(page.locator("#embedErr")).toBeHidden();
  });

  test("an undecodable #z= payload falls back to the built-in demo plan", { tag: "@prod" }, async ({ page }) => {
    // A failed link gets its own notice. The fallback still compiles without a drawing error.
    await page.goto("/embed.html#z=!!!not-a-valid-payload!!!");
    await waitForPlan(page);
    await expect(page.locator(".shared-notice-text")).toHaveText("This link could not be read.");
    await expect(page.locator("#embedErr")).toBeHidden();
    await expect(page.locator(".pz-stage svg")).toContainText("Room");
  });

  test("params work after the codec token in either order", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "theme=mono", "editable=1")}`);
    await waitForPlan(page);
    await expect(page.locator(".embed-editor")).toBeVisible();
  });

  // The embed loads keep checks, sheet tables and outdoor ordering in the same chunk.
  const withStatement = (statement: string, width = 6000) =>
    SIMPLE_PLAN.replace(/6000/g, `${width}`).replace(/\}\s*$/, `  ${statement}\n}`);
  const GOOD_KEEP = "keep fixed main.left at 0";
  const BAD_KEEP = "keep fixed nobody.left at 0";
  const NOT_CHECKED = "This plan's keeps were not checked.";
  const DRAWING_NOTICE = "Part of this drawing did not load. Reload the page to try again.";

  test("an interrupted outdoor drawing loads in full after a reload", async ({ page }) => {
    const lawn = withStatement("outdoor lawn at (6500,0) size 3000x2000");
    await page.route(KEEP_CHUNK, (route) => route.abort());
    await page.goto(`/embed.html${await embedHash(lawn)}`);
    const notice = page.locator("#embedErr");
    await expect(notice).toBeVisible();
    await expect(notice).toHaveText(DRAWING_NOTICE);
    await expect(page.locator(".pz-stage svg")).toHaveCount(0);

    await page.unroute(KEEP_CHUNK);
    await page.reload();
    await expect(page.locator(".pz-stage svg #L-PLNT")).toHaveCount(1);
    await expect(notice).toBeHidden();
  });

  test("late notes replace the previous drawing and clear its notice", async ({ page }) => {
    const release = await holdKeepChunk(page);
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "editable=1")}`);
    await waitForPlan(page);
    const stage = page.locator(".pz-stage");
    const previous = await stage.innerHTML();
    const notice = page.locator("#embedErr");
    const requested = page.waitForRequest(KEEP_CHUNK);
    await page.locator("#embedSrc").fill(withStatement('notes "Check the sill height"', 9000));
    await requested;
    try {
      await expect(notice).toHaveText(`${DRAWING_NOTICE} Showing the previous plan.`, { timeout: 10_000 });
      await expect(notice).toBeVisible();
      expect(await stage.innerHTML()).toBe(previous);
    } finally {
      release();
    }
    await expect(stage.locator("svg")).toContainText("Check the sill height");
    await expect(notice).toBeHidden();
  });

  test("a keep whose check cannot load is said to be unchecked, a bad one included", async ({ page }) => {
    await page.route(KEEP_CHUNK, (route) => route.abort());
    await page.goto(`/embed.html${await embedHash(withStatement(BAD_KEEP))}`);
    await waitForPlan(page);
    await expect(page.locator("#embedErr")).toHaveText(NOT_CHECKED);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
  });

  test("a bad keep whose check comes late ends on the error card", async ({ page }) => {
    const release = await holdKeepChunk(page);
    await page.goto(`/embed.html${await embedHash(withStatement(BAD_KEEP))}`);
    await expect(page.locator("#embedErr")).toHaveText(NOT_CHECKED);
    await expect(page.locator(".pz-stage svg")).toContainText("Main");
    release();
    await expect(page.locator("#embedErr")).toHaveText(/^1 error: This keep names something/);
    await expect(page.locator("#embedErr")).not.toContainText("Showing the previous plan");
    await expect(page.locator(".pz-stage svg")).toContainText("could not render");
  });

  test("a good keep whose check comes late loses the notice and keeps the drawing and the view", async ({ page }) => {
    const release = await holdKeepChunk(page);
    await page.goto(`/embed.html${await embedHash(withStatement(GOOD_KEEP))}`);
    await expect(page.locator("#embedErr")).toHaveText(NOT_CHECKED);
    const stage = page.locator(".pz-stage");
    const fitted = await stage.evaluate((el) => el.style.transform);
    await page.locator("button[data-pz='in']").click();
    await expect.poll(() => stage.evaluate((el) => el.style.transform)).not.toBe(fitted);
    // The glide has ended once two reads agree.
    let view = "";
    await expect
      .poll(async () => {
        const was = view;
        view = await stage.evaluate((el) => el.style.transform);
        return view === was;
      })
      .toBe(true);
    const drawing = await stage.innerHTML();
    release();
    await expect(page.locator("#embedErr")).toBeHidden();
    expect(await stage.innerHTML()).toBe(drawing);
    expect(await stage.evaluate((el) => el.style.transform)).toBe(view);
  });

  test("a source typed while a keep's check is awaited is the one that stays", async ({ page }) => {
    const release = await holdKeepChunk(page);
    const asked = page.waitForRequest(KEEP_CHUNK);
    await page.goto(`/embed.html${await embedHash(withStatement(BAD_KEEP), "editable=1")}`);
    await asked;
    await page.locator("#embedSrc").fill(SIMPLE_PLAN.replace(/6000/g, "9000"));
    await waitForPlan(page);
    const drawing = await page.locator(".pz-stage").innerHTML();
    const loaded = page.waitForResponse(KEEP_CHUNK);
    release();
    await (await loaded).finished();
    // Past the wait of the first source too, whose render must not come back.
    await page.waitForTimeout(4_500);
    expect(await page.locator(".pz-stage").innerHTML()).toBe(drawing);
    await expect(page.locator("#embedErr")).toBeHidden();
  });

  test("a bad keep typed over a checked plan gives that plan back once it is checked", async ({ page }) => {
    const release = await holdKeepChunk(page);
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN, "editable=1")}`);
    await waitForPlan(page);
    const good = await page.locator(".pz-stage").innerHTML();
    await page.locator("#embedSrc").fill(withStatement(BAD_KEEP, 9000));
    await expect(page.locator("#embedErr")).toHaveText(NOT_CHECKED);
    expect(await page.locator(".pz-stage").innerHTML()).not.toBe(good);
    release();
    await expect(page.locator("#embedErr")).toHaveText(/^1 error: .+Showing the previous plan\.$/s);
    expect(await page.locator(".pz-stage").innerHTML()).toBe(good);
  });

  test("the zoom toolbar drives the stage transform", async ({ page }) => {
    await page.goto(`/embed.html${await embedHash(SIMPLE_PLAN)}`);
    await waitForPlan(page);
    const stage = page.locator(".pz-stage");
    const fitted = await stage.evaluate((el) => el.style.transform);
    await page.locator("button[data-pz='in']").click();
    await expect.poll(() => stage.evaluate((el) => el.style.transform)).not.toBe(fitted);
    await page.locator("button[data-pz='fit']").click();
    await expect.poll(() => stage.evaluate((el) => el.style.transform)).toBe(fitted);
  });
});

/**
 * VERDICT on the root-absolute paths in `embed.html` / `index.html`: FALSE ALARM.
 *
 * The SOURCE says `href="/brand/archlang-icon-plum.svg"` and
 * `src="/src/embed.ts"`, but vite's HTML transform rewrites BOTH against
 * `base: "./"` at build time. The emitted `playground/dist/embed.html` carries
 * `./brand/archlang-icon-plum.svg` and `./assets/embed-<hash>.js`, and both pages
 * are emitted flat at the dist root alongside `brand/`, so the relative paths
 * resolve. The "no 404s" test above is the standing guard: if a future config
 * change (a different `base`, a nested output dir, an asset moved out of
 * `public/`) breaks that rewrite, this spec fails instead of the deploy.
 */
