/**
 * The agent gallery page (`/gallery`), checked on the BUILT site.
 *
 * The page is generated from `docs/gallery/` by sync-docs.mjs: one pre-rendered sheet per
 * storey as a lazy `<img>`, the brief, and the source in a closed `<details>`. Nothing on it
 * compiles in the reader's browser, which is what keeps eleven sheets cheap on a phone, so
 * that is asserted here along with the routes the page points at.
 *
 * Not tagged `@prod`: the nightly run drives the deployed site, and this page exists there
 * only once the branch that adds it has been deployed.
 */
import { expect, test } from "@playwright/test";
import { controlContrast, expectReadableControls } from "../../e2e/control-contrast.js";
import { readRepoFile } from "./fixtures.js";

const ENTRIES = JSON.parse(readRepoFile("docs/gallery/gallery.json")) as Array<{ id: string; model: string }>;

test.describe("the agent gallery", () => {
  test("shows every stored plan with its brief, its model and a drawing that loads", async ({ page, request }) => {
    // Every drawing is fetched one after another (never fanned out): under a full e2e:docs run
    // the machine is busy enough that a 30 s budget was lost to queueing, not to a bug.
    test.setTimeout(120_000);
    await page.goto("/gallery");
    const plans = page.locator(".agent-plan");
    await expect(plans).toHaveCount(ENTRIES.length);
    for (const [i, entry] of ENTRIES.entries()) {
      const plan = plans.nth(i);
      await expect(plan.locator(".agent-plan-brief")).toHaveText(
        readRepoFile(`docs/gallery/${entry.id}.brief.txt`).trim(),
      );
      await expect(plan.locator(".agent-plan-by")).toContainText(entry.model);
      const srcs = await plan.locator("img").evaluateAll((imgs) => imgs.map((img) => img.getAttribute("src") ?? ""));
      expect(srcs.length, `${entry.id} shows no drawing`).toBeGreaterThan(0);
      for (const src of srcs) {
        const res = await request.get(src);
        expect(res.status(), src).toBe(200);
        expect((await res.text()).trimStart().startsWith("<svg"), src).toBe(true);
      }
    }
  });

  test("compiles nothing in the browser, and keeps the source one click away", async ({ page, request }) => {
    await page.goto("/gallery");
    await expect(page.locator(".archlive")).toHaveCount(0);
    await expect(page.locator(".agent-plan img:not([loading='lazy'])")).toHaveCount(0);
    const first = ENTRIES[0]!;
    const source = readRepoFile(`docs/gallery/${first.id}.arch`).replace(/\r\n/g, "\n");
    const details = page.locator(".agent-plan-source").first();
    await expect(details.locator("pre")).toBeHidden();
    await details.locator("summary").click();
    await expect(details.locator("pre")).toBeVisible();
    expect(await details.locator("pre").textContent()).toBe(source.trimEnd());
    // The raw file the page links to is the stored file, byte for byte.
    const raw = await request.get(`/gallery/${first.id}.arch`);
    expect(raw.status()).toBe(200);
    expect((await raw.text()).replace(/\r\n/g, "\n")).toBe(source);
  });

  test("each entry reads brief → plan → Open in Playground, with the source after them", async ({ page }) => {
    // Card D3: a visitor sees what was asked, what came back and where to touch it, in that
    // order; the source is behind a <details> below.
    await page.goto("/gallery");
    for (const plan of await page.locator(".agent-plan").all()) {
      const order = await plan.evaluate((el) =>
        [".agent-plan-brief", ".agent-plan-sheet", ".agent-plan-open", ".agent-plan-source"].map((sel) => {
          const node = el.querySelector(sel);
          return node ? [...el.querySelectorAll("*")].indexOf(node) : -1;
        }),
      );
      expect(
        order.every((n) => n >= 0),
        `missing a part: ${order}`,
      ).toBe(true);
      expect([...order].sort((a, b) => a - b)).toEqual(order);
      const open = plan.locator(".agent-plan-open a");
      expect(await open.getAttribute("href")).toMatch(/^https:\/\/playground\.archlang\.uk\/#z=/);
      // Browsers hide visited colours from getComputedStyle. This marker keeps the
      // prose :visited rule in doc-pages.css from painting red text on the red button.
      await expect(open).toContainClass("plan-open");
    }
    await expect(page.getByText("These are examples, not a benchmark.")).toBeVisible();
  });

  test("the contrast check catches a global visited rule even with plan-open intact", async ({ page }) => {
    await page.goto("/gallery");
    const buttons = page.locator(".agent-plan-open a.plan-open");
    await expect(buttons).toHaveCount(ENTRIES.length);
    await expectReadableControls(page);

    // Simulate a prose rule reaching the controls again, at the original specificity (0,4,1).
    const fill = await buttons.first().evaluate((a) => getComputedStyle(a).backgroundColor);
    await page.addStyleTag({ content: `:root .vp-doc a[href]:visited { color: ${fill} }` });
    const { failures } = await page.evaluate(controlContrast);
    const visited = failures.filter((f) => f.state === "visited");
    expect(visited).toHaveLength(ENTRIES.length);
    for (const failure of visited) {
      expect(failure.control.split(" ")).toContain("plan-open");
      expect(failure.ratio).toBe("1.00");
    }
    expect(failures.filter((f) => f.state === "link")).toEqual([]);
  });

  test("does not scroll sideways at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/gallery");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
});

test.describe("the rendered colour scheme on the gallery", () => {
  test("requests no rendered sheet before the box is ticked, exactly one after, and swaps the image", async ({
    page,
  }) => {
    const rendered: string[] = [];
    page.on("request", (req) => {
      if (/\.rendered\.svg$/.test(new URL(req.url()).pathname)) rendered.push(req.url());
    });
    await page.goto("/gallery");
    const plan = page.locator(".agent-plan").first();
    await plan.scrollIntoViewIfNeeded();
    const img = plan.locator("img").first();
    await expect(img).toBeVisible();
    const plainSrc = await img.getAttribute("src");
    expect(plainSrc).not.toContain(".rendered.");
    await page.waitForLoadState("networkidle");
    expect(rendered, "no rendered sheet is fetched before the box is ticked").toEqual([]);

    const sheets = await plan.locator("img").count();
    // Only the first plan's first sheet is on screen, so only it loads (lazy); a plan with more
    // storeys than that would load more, which this first entry (a single sheet) does not.
    expect(sheets).toBe(1);
    await plan.locator(".agent-plan-theme input").check();
    await expect(img).toHaveAttribute("src", /\.rendered\.svg$/);
    await expect.poll(() => rendered.length).toBe(1);
    await page.waitForLoadState("networkidle");
    expect(rendered, "exactly one rendered sheet is fetched after ticking").toHaveLength(1);
  });

  test("the checkbox's row does not move the bar-less layout at phone width", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/gallery");
    const row = page.locator(".agent-plan-theme").first();
    const reserved = (await row.boundingBox())!.height;
    expect(reserved).toBeGreaterThanOrEqual(24);
    await expect(row.locator("input")).toBeVisible();
    expect((await row.boundingBox())!.height, "the row keeps its height once the box appears").toBe(reserved);
  });
});
