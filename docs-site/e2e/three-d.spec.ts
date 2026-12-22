/**
 * The `/3d` page (public-surfaces card X6): every plan the 3D manifest lists, each its drawing
 * beside its 3D preview (PS-D12), the replay behind its poster, the GLB as a download, and a
 * playground link that opens the pictured plan on the 3D preview (`&3d`). The plans and files are
 * read from `docs-site/public/3d/manifest.json` the way sync-docs.mjs reads them.
 *
 * UNTAGGED: it clicks (the replay facade), which is not the read-only shape `@prod` is for.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { srcFromHash } from "../../playground/src/share.js";
import {
  examplePageUrl,
  HOME_3D_PLAN,
  pageOrder,
  previewLines,
  ROOT,
  readExampleRows,
  standaloneFile,
  threeDAssets,
  VIEW3D_PARAM,
} from "./fixtures.js";

/** The manifest's plans in the page's order (three-d.mjs `pageOrder`, card SR4): the home band's first. */
const ASSETS = pageOrder(threeDAssets(ROOT));
/** The plans with a static playground page: EXAMPLE_ROWS, as gen-static.mjs reads it. */
const PUBLISHED = new Set(readExampleRows(ROOT).map((r: { name: string }) => r.name));
/** The source a plan's playground link carries: its file, or a showcase plan's import-free twin (card SR2). */
const source = (name: string) => readFileSync(join(ROOT, standaloneFile(ROOT, name)), "utf8").replace(/\r\n/g, "\n");

test.describe("the /3d page", () => {
  test("carries the package's two lines", async ({ page }) => {
    const lines = previewLines(ROOT);
    await page.goto("/3d");
    await expect(page.locator(".preview-line").first()).toHaveText(`${lines.lead} ${lines.rest} ${lines.download}`);
    await expect(page.locator(".preview-line--limits")).toHaveText(lines.limits);
  });

  test("shows every manifest plan beside its drawing, with its replay, GLB and links", async ({ page }) => {
    await page.goto("/3d");
    const items = page.locator(".plans3d__item");
    await expect(items).toHaveCount(ASSETS.length);
    // The page opens on the showcase's main plan, the home band's (card SR4).
    expect(ASSETS[0]!.name).toBe(HOME_3D_PLAN);
    let onPaper = 0;
    for (let i = 0; i < ASSETS.length; i++) {
      const a = ASSETS[i]!;
      const item = items.nth(i);
      await expect(item.locator("h3")).toHaveText(`${a.name}.arch`);
      // The plan's drawing alone (sync-docs' `drawingOf`, card SR6.3), the file the home band uses
      // for its plan; a plan on `paper` is never pictured as its whole sheet.
      const drawing = `/home/${a.name}.drawing.svg`;
      await expect(item.locator(".plans3d__frame > img")).toHaveAttribute("src", drawing);
      const drawn = await page.request.get(drawing);
      expect(drawn.ok(), drawing).toBe(true);
      const sheet = await (await page.request.get(`/examples/${a.name}.svg`)).text();
      if (/^<svg\b[^>]*\swidth="[\d.]+mm"/.test(sheet)) {
        const body = await drawn.text();
        expect(body, `${drawing} is the drawing alone, not ${a.name}'s sheet`).not.toBe(sheet);
        expect(body, `${drawing} carries no sheet size`).not.toMatch(/^<svg\b[^>]*\swidth="[\d.]+mm"/);
        onPaper++;
      }
      await expect(item.locator("picture source")).toHaveAttribute("srcset", a.poster.webp);
      await expect(item.locator("picture img")).toHaveAttribute("src", a.poster.png);
      await expect(item.locator("picture img")).toHaveAttribute("loading", "lazy");
      // Poster first: no video element until the visitor asks for it.
      await expect(item.locator("video")).toHaveCount(0);
      if (a.video) await expect(item.locator(".plans3d__facade")).toHaveAttribute("href", a.video.mp4);
      else {
        // A plan published without a replay shows its poster alone, and no MP4 link.
        await expect(item.locator(".plans3d__facade")).toHaveCount(0);
        await expect(item.locator(".plans3d__mp4")).toHaveCount(0);
      }
      const glb = item.getByRole("link", { name: /^Download GLB \(\d+ kB\)$/ });
      await expect(glb).toHaveAttribute("href", a.glb.href);
      await expect(glb).toHaveAttribute("download", `${a.name}.glb`);
      const open = item.getByRole("link", { name: "Open in Playground (3D) ↗" });
      const href = (await open.getAttribute("href")) ?? "";
      expect(href.startsWith("https://playground.archlang.uk/#z=")).toBe(true);
      expect(href.endsWith(`&${VIEW3D_PARAM}`)).toBe(true);
      expect((await srcFromHash(href.slice(href.indexOf("#"))))?.replace(/\r\n/g, "\n")).toBe(source(a.name));
      await expect(item.getByRole("link", { name: "Plan source" })).toHaveAttribute("href", `/examples/${a.name}.arch`);
      // Its static playground page, when EXAMPLE_ROWS publishes one (gen-static's own parser).
      const pageLink = item.locator("a.example-page");
      if (PUBLISHED.has(a.name)) {
        await expect(pageLink).toHaveCount(1);
        await expect(pageLink).toHaveAttribute("href", examplePageUrl(a.name));
        await expect(pageLink).toHaveText("Plan and source →");
      } else await expect(pageLink, `${a.name} has no static page, so no link`).toHaveCount(0);
    }
    expect(
      ASSETS.some((a) => PUBLISHED.has(a.name)),
      "no plan with a static page to check",
    ).toBe(true);
    expect(onPaper, "no plan on `paper` to check the drawing-alone picture against").toBeGreaterThan(0);
  });

  test("pressing play puts the replay in place of its poster", async ({ page }) => {
    await page.goto("/3d");
    const item = page.locator(".plans3d__item").first();
    await item.locator(".plans3d__facade").click();
    const video = item.locator("video");
    await expect(video).toHaveCount(1);
    await expect(video).toHaveAttribute("src", ASSETS[0]!.video!.mp4);
    await expect(video).toHaveAttribute("controls", "");
    // The link to the file stays under the frame, now a plain link.
    const link = item.locator(".plans3d__mp4");
    await expect(link).toBeVisible();
    await expect(link).toHaveText("Play the replay (MP4)");
    await expect(link).toHaveAttribute("href", ASSETS[0]!.video!.mp4);
  });

  test("a replay that cannot play puts its poster back, with the link to the MP4", async ({ page }) => {
    await page.goto("/3d");
    const item = page.locator(".plans3d__item").first();
    await item.locator(".plans3d__facade").click();
    await item.locator("video").dispatchEvent("error");
    await expect(item.locator("video")).toHaveCount(0);
    await expect(item.locator(".plans3d__facade picture img")).toBeVisible();
    await expect(item.locator(".plans3d__mp4")).toHaveAttribute("href", ASSETS[0]!.video!.mp4);
    // After a failure the poster is a plain link to the file; it does not try the video again.
    await expect(item.locator(".plans3d__facade")).toHaveAttribute("href", ASSETS[0]!.video!.mp4);
  });

  for (const [width, height] of [
    [1280, 800],
    [390, 844],
  ] as const) {
    test(`no horizontal overflow at ${width}x${height}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await page.goto("/3d");
      const over = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      expect(over).toBeLessThanOrEqual(0);
    });
  }
});
