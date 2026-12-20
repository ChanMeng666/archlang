/**
 * The replay's frame time, measured as visual-assets card V9 measured the shadow map it turned down
 * (+55% a frame): Chromium on SwiftShader, 1600 × 900, one sample a pixel, on three plans:
 *   - the mount (mount, then the end frame), 15 times;
 *   - the end: after 10 frames to warm up, 60 frames, every frame moving between the end and 1 ms of
 *     replay before it, so each one is really drawn;
 *   - the rise: 60 frames inside the last eighth of the lowest storey's last wall's rise, where the
 *     nodes still move;
 * each frame read back (`frameHash`) so the GPU has finished.
 *
 * It PRINTS each plan's medians and asserts only that it measured: a timing assertion would flake on
 * a loaded runner, so nothing here gates a slowdown. A visual change reads its own run's medians
 * against the record below (the same ~30% budget card V9 and card RM8.8 held a frame to) and
 * replaces the record, citing its run. It runs alone, in a vitest pass of its own (the package's
 * `e2e` script, `--pass=frame-budget`; in CI a job of its own), so no other file's browser shares the
 * runner while it times. The numbers are read from `3D package frame-budget pass`'s log, never taken
 * locally.
 *
 * The record (PR #1943, smooth corner normals and new materials; run
 * https://github.com/ChanMeng666/archlang/actions/runs/50607534420, job 156156329883, Linux x64,
 * SwiftShader), medians in ms, beside PR #1118's:
 *
 *   plan                  end frame         rise frame        mount
 *   laneway-house.arch    139.00 (176.60)   107.95 (135.15)   200.20 (322.40)
 *   courtyard-house.arch  116.75 (149.95)    97.60 (125.05)   235.90 (358.00)
 *   two-storey.arch       110.00 (141.50)    95.25 (122.50)   197.40 (319.90)
 *
 * Runners differ: another run of the same PR gave 85.40, 81.95 and 75.90 for the end frame. So the
 * record shows no slowdown, and no speed-up can be read from it.
 *
 * It measured the contact shadows against the frame without them (card RM8.8) until they were
 * removed (owner request 2026-12-02): the replay draws no band now, so there is no second payload to
 * compare with.
 */
import type {} from "./fixtures/frame-budget-entry.js";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { compile } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { replayPayload } from "../src/node.js";
import type { ReplayPayload } from "../src/replay/payload.js";
import { SWIFTSHADER_ARGS } from "../src/replay/swiftshader.js";
import { bundleViewer } from "../src/replay/viewer-bundle.js";
import { EXAMPLES_LIST, WORLD } from "../test/corpus.js";

const ENTRY = fileURLToPath(new URL("./fixtures/frame-budget-entry.ts", import.meta.url));
const PLANS = ["laneway-house.arch", "courtyard-house.arch", "two-storey.arch"] as const;
const SIZE = { width: 1600, height: 900 };
const WARM = 10;
const FRAMES = 60;
const MOUNTS = 15;
/** One millisecond of a 15 s replay, in replay time. */
const MS = 1 / 15000;

function payloadOf(name: string): ReplayPayload {
  const src = EXAMPLES_LIST.find(([n]) => n === name)?.[1] ?? "";
  const r = adaptPlan(src, { world: WORLD });
  if (!r.ok) throw new Error(`${name}: ${r.refusal.code}`);
  return replayPayload(buildMesh(r.scene), { title: name, svg: compile(src, { world: WORLD }).svg, ...SIZE });
}

/** A replay time inside the rise: the last eighth of the lowest storey's last standing wall's rise. */
function riseTime(p: ReplayPayload): number {
  const walls = new Set(p.nodes.filter((n) => n.kind === "wall" && n.part === undefined).map((n) => n.key));
  const last = p.events
    .filter((e) => walls.has(e.key) && (e.storey ?? 0) === 0)
    .reduce((m, e) => (e.riseTo > m.riseTo ? e : m));
  return last.riseTo - (last.riseTo - last.riseFrom) / 8;
}

const median = (xs: readonly number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? (s[m] as number) : ((s[m - 1] as number) + (s[m] as number)) / 2;
};

describe("the replay's frame time", () => {
  it("measures each plan's mount, end frame and rise frame, and prints the medians", async () => {
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-budget-"));
    const { chromium } = await import("playwright-core");
    const browser = await chromium.launch({ args: SWIFTSHADER_ARGS });
    const report: string[] = [];
    try {
      const file = join(dir, "bench.html");
      writeFileSync(
        file,
        `<!doctype html><meta charset="utf-8"><canvas id="c"></canvas><script>${await bundleViewer(ENTRY)}</script>`,
      );
      const page = await browser.newPage({
        viewport: { width: SIZE.width + 40, height: SIZE.height + 40 },
        deviceScaleFactor: 1,
      });
      await page.goto(pathToFileURL(file).href);
      const samples = async (n: number, take: (i: number) => Promise<number>) => {
        const xs: number[] = [];
        for (let i = 0; i < n; i++) xs.push(await take(i));
        return xs;
      };
      for (const name of PLANS) {
        const p = payloadOf(name);
        const mounts = await samples(MOUNTS, () => page.evaluate((x) => window.__mountTimed(x), p));
        // The timed frames are the replay's own: the end frame drawn again after another `t` is the
        // same frame, and that other frame is not it.
        const hash = (t: number) => page.evaluate((x) => window.__frameHashAt(x), t);
        const end1 = await hash(1);
        const early = await hash(0.3);
        expect(early, `${name}: t = 0.3 is not the end frame`).not.toBe(end1);
        expect(await hash(1), `${name}: the end frame, drawn again after t = 0.3`).toBe(end1);
        const frames = async (t: number) => {
          const at = (i: number) => (i % 2 === 0 ? t - MS : t);
          await samples(WARM, (i) => page.evaluate((x) => window.__frameTimed(x), at(i)));
          return samples(FRAMES, (i) => page.evaluate((x) => window.__frameTimed(x), at(i)));
        };
        const end = await frames(1);
        const rise = await frames(riseTime(p));
        const all = [mounts, end, rise];
        for (const xs of all)
          expect(
            xs.every((x) => Number.isFinite(x) && x >= 0),
            name,
          ).toBe(true);
        expect(
          all.map((xs) => xs.length),
          name,
        ).toEqual([MOUNTS, FRAMES, FRAMES]);
        const ms = (xs: readonly number[]) => `${median(xs).toFixed(2)} ms`;
        report.push(`${name}: end frame ${ms(end)}; rise frame ${ms(rise)}; mount ${ms(mounts)}`);
      }
      console.log(
        `replay frame time (SwiftShader ${SIZE.width}x${SIZE.height}, ${browser.version()}, medians of ${FRAMES} frames and ${MOUNTS} mounts):\n${report.join("\n")}`,
      );
    } finally {
      await browser.close();
      rmSync(dir, { recursive: true, force: true });
    }
  }, 900_000);
});
