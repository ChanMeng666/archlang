/**
 * Card 3D.1: `checkAssets` decodes the committed `<name>.plan.png` and compares its pixels with the
 * manifest's `pixelsSha256`, so a plan PNG swapped together with its manifest `sha256` and `bytes`
 * fails the check. Before the card it compared the file only by SHA-256 with the manifest and
 * re-rasterised the source to the recorded pixel hash, so such a swap passed.
 *
 * A one-entry copy of the committed assets in a temporary directory (a non-default directory, so
 * the `PLANS` rows are not asked for); `render: false`, so no browser: the GLB rebuild and the
 * plan PNG's re-raster are resvg and pure code. Nothing here hashes: the swap copies the other
 * plan's recorded `sha256` and `bytes` from the committed manifest, as a swapper would.
 */
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  type AssetManifest,
  checkAssets,
  DEFAULT_OUT,
  PLANS,
  planPng,
  preparePlan,
  REPO,
  readManifest,
} from "../scripts/gen-3d-assets.js";

const NAME = "bungalow";
const OTHER = "corner-cafe";
const dirs: string[] = [];

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

/** `name`'s entry in the committed manifest, and the manifest. */
function committedEntry(name: string) {
  const all = readManifest(DEFAULT_OUT);
  if (!all) throw new Error(`no manifest in ${DEFAULT_OUT}`);
  const entry = all.assets.find((a) => a.name === name);
  if (!entry) throw new Error(`no ${name} entry`);
  return { all, entry };
}

/** A directory holding `NAME`'s committed files and a manifest with only its entry. */
function oneEntryCopy(): { dir: string; manifest: AssetManifest } {
  const { all, entry } = committedEntry(NAME);
  const dir = mkdtempSync(join(tmpdir(), "archlang-3d-plan-png-"));
  dirs.push(dir);
  for (const f of entry.files) copyFileSync(join(DEFAULT_OUT, f.path), join(dir, f.path));
  const manifest: AssetManifest = structuredClone({ ...all, assets: [entry] });
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));
  return { dir, manifest };
}

const planProblems = (problems: string[]): string[] => problems.filter((p) => p.includes(".plan.png"));

describe("checkAssets decodes the committed plan PNG (card 3D.1)", () => {
  it("an untouched copy passes", async () => {
    const { dir } = oneEntryCopy();
    const [report] = (await checkAssets(dir, { render: false })).filter((r) => r.name === NAME);
    expect(report).toBeDefined();
    expect(planProblems(report!.problems)).toEqual([]);
    expect(report!.ok).toBe(true);
  }, 120_000);

  it("a plan PNG swapped together with its manifest sha256 and bytes fails", async () => {
    const { dir, manifest } = oneEntryCopy();
    const planFile = `${NAME}.plan.png`;
    const otherFile = `${OTHER}.plan.png`;
    writeFileSync(join(dir, planFile), readFileSync(join(DEFAULT_OUT, otherFile)));
    const other = committedEntry(OTHER).entry;
    const otherBytes = other.files.find((f) => f.path === otherFile)?.bytes;
    expect(other.plan?.sha256).toBeDefined();
    expect(otherBytes).toBeDefined();
    const entry = manifest.assets[0]!;
    entry.plan!.sha256 = other.plan!.sha256;
    for (const f of entry.files) if (f.path === planFile) f.bytes = otherBytes!;
    writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 2));

    const [report] = (await checkAssets(dir, { render: false })).filter((r) => r.name === NAME);
    expect(report?.ok).toBe(false);
    const plan = planProblems(report!.problems);
    expect(plan).toHaveLength(1);
    expect(plan[0]).toMatch(/^bungalow\.plan\.png decodes to pixels [0-9a-f]{12}…, not the recorded /);
  }, 120_000);

  it("a plan PNG that does not decode fails without throwing", async () => {
    const { dir } = oneEntryCopy();
    // The manifest stays as committed, so its sha256 is stale too; that problem may sit beside this one.
    writeFileSync(join(dir, `${NAME}.plan.png`), Buffer.from("not a png"));

    const [report] = (await checkAssets(dir, { render: false })).filter((r) => r.name === NAME);
    expect(report?.ok).toBe(false);
    expect(planProblems(report!.problems)).toContainEqual(
      expect.stringMatching(/^bungalow\.plan\.png does not decode as a PNG/),
    );
  }, 120_000);
});

describe("a plan PNG of the drawing alone (`drawingOnly`, card SR2b)", () => {
  it("is drawn without the sheet and recorded as such; a row that does not opt in keeps its committed PNG", async () => {
    // `library` is on an A2 sheet with a room schedule and a legend, and its row does not opt in.
    expect(PLANS.find((s) => s.name === "library")?.drawingOnly).toBeUndefined();
    const p = preparePlan(join(REPO, "examples", "library.arch"));
    const full = await planPng(p, "all");
    const only = await planPng(p, "all", true);
    expect(full.plan.sheet).toBe(true);
    expect(full.plan.drawingOnly).toBeUndefined();
    expect(full.plan.pixelsSha256).toBe(committedEntry("library").entry.plan?.pixelsSha256);
    expect(only.plan.sheet).toBe(false);
    expect(only.plan.drawingOnly).toBe(true);
    expect(only.plan.width).toBe(full.plan.width);
    expect(only.plan.pixelsSha256).not.toBe(full.plan.pixelsSha256);
  }, 120_000);
});
