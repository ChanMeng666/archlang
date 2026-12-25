/**
 * What a part of the building adds to the picture (card RM9.225): the frame at a fixed camera with
 * the part, against the frame without its triangles. Zero pixels: that camera does not show the
 * part (it is behind something, on a hidden storey, or not drawn); the widest channel gap says how
 * strongly it reads where it does show. Nothing here looks at a screenshot by eye.
 *
 * Shared by `e2e/opening-visible.e2e.ts` and a one-off run outside the suite, so both read the same
 * numbers.
 */
import type {} from "./host-hooks-entry.js";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import type { Browser, Page } from "playwright-core";
import type { PresetName } from "../../src/replay/camera.js";
import type { ReplayPayload } from "../../src/replay/payload.js";
import { bundleViewer } from "../../src/replay/viewer-bundle.js";

const ENTRY = fileURLToPath(new URL("./host-hooks-entry.ts", import.meta.url));

/** A fixed camera: a preset at the settled end (t = 1), over storeys 1…`storeys` (all when absent). */
export interface FixedView {
  name: string;
  preset: PresetName;
  storeys?: number;
}

export interface Seen {
  pixels: number;
  maxDelta: number;
}

/** The host page (`host-hooks-entry.ts`), written under `dir` and opened. */
export async function hostPage(browser: Browser, dir: string): Promise<Page> {
  const file = join(dir, "host.html");
  writeFileSync(
    file,
    `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script>${await bundleViewer(ENTRY)}</script>`,
  );
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 1 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(pathToFileURL(file).href);
  return page;
}

/** `p` with the triangles of the nodes `keys` left out: the nodes stay, so every camera's framing does. */
export function without(p: ReplayPayload, keys: readonly string[]): ReplayPayload {
  return { ...p, nodes: p.nodes.map((n) => (keys.includes(n.key) ? { ...n, indices: [] } : n)) };
}

/** Mount `p` and draw it from `view`. */
export async function show(page: Page, view: FixedView): Promise<void> {
  await page.evaluate((v) => {
    const control = window.__hosted?.view;
    control?.restore({ camera: v.preset, storeys: v.storeys ?? "all" });
    control?.at(1);
  }, view);
}

/**
 * For each of `keys` and each of `views`: what the node adds to `p`'s frame there. One mount of `p`
 * and one per key. The page is left on the last of them, `p` without the last key at the last view:
 * mount `p` again before keeping or reading a frame of the whole.
 */
export async function seenFrom(
  page: Page,
  p: ReplayPayload,
  keys: readonly string[],
  views: readonly FixedView[],
): Promise<Record<string, Record<string, Seen>>> {
  await page.evaluate((x) => window.__host(x, true), p);
  for (const v of views) {
    await show(page, v);
    await page.evaluate((name) => window.__keep(name), v.name);
  }
  const out: Record<string, Record<string, Seen>> = {};
  for (const key of keys) {
    await page.evaluate((x) => window.__host(x, true), without(p, [key]));
    const row: Record<string, Seen> = {};
    for (const v of views) {
      await show(page, v);
      row[v.name] = await page.evaluate((name) => window.__differ(name), v.name);
    }
    out[key] = row;
  }
  return out;
}
