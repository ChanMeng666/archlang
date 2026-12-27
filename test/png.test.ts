/** PNG backend (T6.3). */

import { existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, renderPng, renderPngFromSvg } from "../src/index.js";
import { checkPngSize } from "../src/backends/png.js";
import { runArch } from "./helpers/cli.js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const example = (name: string) => readFileSync(join(__dirname, "..", "examples", name), "utf8");

async function hasResvg(): Promise<boolean> {
  try {
    await import("@resvg/resvg-js" as string);
    return true;
  } catch {
    return false;
  }
}

/**
 * A missing optional dep must never yield a silently-GREEN EMPTY suite. Each case here
 * used to open with `if (!(await hasResvg())) return;`, so on any machine without the
 * raster dep all three "passed" having asserted nothing about the PNG backend —
 * including a CI run whose install step had quietly stopped pulling
 * `optionalDependencies`, which is the one situation where the silence matters.
 *
 * So the dep is probed ONCE and its absence is reported, not swallowed — the same rule
 * `test/visual.test.ts` and `editors/vscode/test/stdio.test.ts` already follow (the
 * optional-dep rule):
 *   - in CI it is REQUIRED (`npm ci` installs optionalDependencies), so a missing dep
 *     FAILS loudly as the broken-install bug it is;
 *   - locally it degrades to a VISIBLE skip in the reporter, never silence.
 */
const HAS_RESVG = await hasResvg();
const RESVG_REQUIRED = !!process.env.CI;

const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// Render at a reduced scale: a full-scale plan is tens of megapixels (hundreds of
// MB of RGBA), which is wasteful here — these tests check format and determinism,
// not resolution.
const SCALE = 0.25;

describe("PNG backend (T6.3)", () => {
  if (!HAS_RESVG) {
    const gate = "optional raster dep @resvg/resvg-js is installed";
    if (RESVG_REQUIRED) {
      it(gate, () => {
        throw new Error(
          "optional dep @resvg/resvg-js missing in CI — install step is broken. " +
            "The PNG backend was NOT exercised (format, determinism and return type all " +
            "went unasserted). Check that the install step still pulls optionalDependencies " +
            "(npm ci without --omit=optional).",
        );
      });
    } else {
      // Visible in the reporter as a skip, with the reason in the name.
      it.skip(`${gate} (absent locally — PNG backend not exercised)`, () => {});
    }
    return;
  }

  it("renders a valid PNG with the right magic bytes", async () => {
    const { scene } = compile(example("studio.arch"), { noCache: true });
    expect(scene).toBeDefined();
    const png = await renderPng(scene!, { scale: SCALE });
    expect(png.length).toBeGreaterThan(100);
    expect(Buffer.from(png.subarray(0, 8))).toEqual(PNG_MAGIC);
  });

  it("is deterministic — same scene renders byte-identical PNG twice", async () => {
    const { scene } = compile(example("relational.arch"), { noCache: true });
    const a = await renderPng(scene!, { scale: SCALE });
    const b = await renderPng(scene!, { scale: SCALE });
    expect(Buffer.from(a)).toEqual(Buffer.from(b));
  }, 30_000);

  it("the happy path returns a Uint8Array (lazy optional dep present)", async () => {
    // The absent-dep path (a clear "install @resvg/resvg-js" error) is exercised
    // by the lazy import + try/catch; here we sanity-check the present path.
    const { scene } = compile(example("two-bed.arch"), { noCache: true });
    await expect(renderPng(scene!, { scale: SCALE })).resolves.toBeInstanceOf(Uint8Array);
  });

  // ---- a picture too large to draw (RM9.590) ----
  const box = (w: number, h: number) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}"/>`;
  /** `rooms` rooms of 10 m in a row: with no `paper`, one pixel per millimetre. */
  const hall = (rooms: number, depth: number) =>
    `plan "Hall" {\n  room id=r at (0,0) size ${rooms * 10_000}x${depth} label "Hall"\n  walls from rooms exterior 200 partition 100\n}\n`;

  it("scales the fractional viewport once and checks the pixel boundary without rendering large images", async () => {
    const { Resvg } = await import("@resvg/resvg-js");
    const plan = 'plan "P" { paper A4 room at (0,0) size 4000x3000 }';
    const { svg } = compile(plan, { width: 1 });
    expect(svg).toContain('width="1" height="0.71"');
    // Match the exporter. Reading all host fonts seven times can dominate this viewport check.
    const viewport = (source: string) => new Resvg(source, { font: { loadSystemFonts: false } });
    expect(checkPngSize(viewport(svg!), 32_000)).toEqual([32_000, 22_720]);
    expect(checkPngSize(viewport(box(40_000, 25_000)), 1)).toEqual([40_000, 25_000]);
    expect(() => checkPngSize(viewport(box(40_001, 25_000)), 1)).toThrow(/40 001 × 25 000/);
    // The other direction: rounding down before zoom would admit an oversized picture.
    expect(() => checkPngSize(viewport(box(1.1, 1)), 31_000)).toThrow(/34 100 × 31 000/);
    for (const [source, zoom, expected] of [
      [svg!, 320, [320, 227]],
      [compile(plan).svg!, 0.5, [561, 397]],
      [box(5, 7), 0.5, [3, 4]],
    ] as const) {
      const bytes = Buffer.from(await renderPngFromSvg(source, { scale: zoom }));
      expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual(expected);
      expect(checkPngSize(viewport(source), zoom)).toEqual(expected);
    }
  });

  it("rejects a zero-pixel target as an argument error and accepts a larger scale", async () => {
    const input = 'plan "P" { paper A4 room at (0,0) size 4000x3000 }';
    const args = ["compile", "-", "-f", "png", "--width", "10", "--json=brief", "--scale"];
    const bad = await runArch([...args, "0.01"], { input });
    expect(bad.status).toBe(3);
    expect(JSON.parse(bad.stdout)).toMatchObject({
      ok: false,
      error_kind: "arguments",
      error: expect.stringMatching(/zero pixels.*increase the width or scale/),
    });
    const fixed = await runArch([...args, "0.5"], { input });
    expect(fixed.status).toBe(0);
    expect(JSON.parse(fixed.stdout)).toMatchObject({ ok: true, format: "png" });
  });

  it("refuses over a billion pixels before drawing, by the width, the scale or both", async () => {
    for (const [svg, scale] of [
      [box(40_000, 25_001), 1],
      [box(4000, 2501), 10],
      [box(1e9, 1e9), 1],
      [box(100, 100), Number.POSITIVE_INFINITY],
    ] as const)
      await expect(renderPngFromSvg(svg, { scale })).rejects.toThrow(/pixels, and a PNG may hold 1 000 000 000: /);
  });

  // Its long side squared is over the limit (1.024 billion), its area is 64 000 pixels. Drawn, so it has the longer limit.
  it("measures a thin page by its area, not by its long side", async () => {
    await expect(renderPngFromSvg(box(32_000, 2))).resolves.toBeInstanceOf(Uint8Array);
  }, 30_000);

  it("the width it names draws, on a wide page, a square one and a very tall one", async () => {
    for (const [w, h] of [
      [200_000, 50_000],
      [90_000, 90_000],
      [100, 90_000_000],
    ] as const) {
      const why = await renderPngFromSvg(box(w, h)).then(
        () => "",
        (e: Error) => e.message,
      );
      const width = Number(/--width (\d+)/.exec(why)![1]);
      expect(width).toBeGreaterThan(0);
      expect(width * ((width * h) / w)).toBeLessThanOrEqual(1_000_000_000);
    }
  });

  it("the CLI says so with exit 3 on a plan 70 m across, writes nothing, and its hint works", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-png-size-"));
    const plan = join(dir, "hall.arch");
    writeFileSync(plan, hall(7, 70_000));
    const out = join(dir, "hall.png");
    const small = join(dir, "small.arch");
    writeFileSync(small, hall(1, 3000));
    for (const args of [
      ["compile", plan, "-f", "png", "-o", out],
      ["preview", plan, "--scale", "1", "-o", out],
      ["preview", plan, "--width", "100000", "-o", out],
      ["preview", plan, "--review", "--scale", "50", "--width", "4000", "-o", out],
    ]) {
      const r = await runArch([...args, "--json"]);
      expect(r.status, args.join(" ")).toBe(3);
      const j = JSON.parse(r.stdout);
      expect(j).toMatchObject({ ok: false, error_kind: "arguments" });
      expect(j.error).toMatch(/pixels.*--width \d+/);
      expect(existsSync(out)).toBe(false);
    }
    const human = await runArch(["compile", plan, "-f", "png", "-o", out]);
    expect(human.status).toBe(3);
    expect(human.stderr).toMatch(/^error: this PNG would be \d+ \d+ × \d+ \d+ pixels/);
    // A batch reports the one file and still draws the other.
    const b = await runArch(["batch", plan, small, "-f", "png", "-o", dir, "--scale", "0.9", "--json"]);
    expect(b.status).toBe(3);
    const j = JSON.parse(b.stdout);
    expect(j.error_kind).toBe("arguments");
    expect(j.results.map((r: { ok: boolean }) => r.ok)).toEqual([false, true]);
    const hint = /--width \d+/.exec(human.stderr)![0].split(" ");
    expect((await runArch(["compile", plan, "-f", "png", "-o", out, ...hint])).status).toBe(0);
    expect(existsSync(out)).toBe(true);
  }, 60_000);
});
