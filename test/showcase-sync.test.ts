/**
 * The `/showcase` page, its pictures and its playground links agree with `docs/showcase.json`, the
 * manifest `npm run sync:showcase` writes from a checkout of the archlang-showcase repository (card
 * SR5d). CI has no checkout, so the manifest is the record: the page must be its render, every
 * picture in `docs-site/public/showcase/` must carry the digest the manifest took from that
 * repository, and every link must decode to the source digest it recorded. The public copy rules and
 * the retirement of the film, TV and game recreations are held here too.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SHOWCASE_IMAGE_DIR,
  SHOWCASE_PAGE,
  SHOWCASE_REPO,
  copyProblems,
  readShowcaseManifest,
  renderShowcasePage,
} from "../scripts/gen-showcase.js";
import { gallerySections, titleAndLead } from "../scripts/sync-showcase.js";
import { decodePlanHash } from "../src/cli/share-codec.mjs";
import { sha256 } from "./helpers/digest.js";

const manifest = readShowcaseManifest();
const plans = manifest.sections.flatMap((s) => s.plans);
const page = readFileSync(SHOWCASE_PAGE, "utf8").replace(/\r\n/g, "\n");

/** The eight film, TV and game recreations the showcase repository retired; none may come back here. */
const RETIRED = [
  "bag-end",
  "dunder-mifflin",
  "dust2",
  "evergreen-terrace",
  "friends-apartments",
  "mccallister-house",
  "skeld",
  "west-wing",
];

describe("the /showcase page is the manifest's render", () => {
  it("records a full commit of the public showcase repository and at least one plan", () => {
    expect(manifest.repository).toBe(SHOWCASE_REPO);
    expect(manifest.commit).toMatch(/^[0-9a-f]{40}$/);
    expect(plans.length).toBeGreaterThan(0);
    expect(new Set(plans.map((p) => p.slug)).size, "a plan is listed twice").toBe(plans.length);
  });

  it("docs/showcase.md equals renderShowcasePage(docs/showcase.json) (run `npm run gen:showcase`)", () => {
    expect(page).toBe(renderShowcasePage(manifest));
  });
});

describe("the pictures are the ones the manifest took from the showcase repository", () => {
  const onDisk = readdirSync(SHOWCASE_IMAGE_DIR).sort();

  it("the folder holds exactly one picture per plan (run `npm run sync:showcase`)", () => {
    expect(onDisk).toEqual(plans.map((p) => `${p.slug}.png`).sort());
  });

  for (const p of plans)
    it(`${p.slug}.png is ${p.image.from} byte for byte`, () => {
      const bytes = readFileSync(join(SHOWCASE_IMAGE_DIR, `${p.slug}.png`));
      expect(bytes.subarray(0, 8).toString("hex"), "not a PNG").toBe("89504e470d0a1a0a");
      expect(bytes.length).toBe(p.image.bytes);
      expect(sha256(bytes)).toBe(p.image.sha256);
    });

  it("every picture the page shows is in the folder, in manifest order", () => {
    const shown = [...page.matchAll(/!\[[^\]]*\]\(\/showcase\/([a-z0-9-]+)\.png\)/g)].map((m) => m[1]);
    expect(shown).toEqual(plans.map((p) => p.slug));
    for (const s of shown) expect(existsSync(join(SHOWCASE_IMAGE_DIR, `${s}.png`)), s).toBe(true);
  });
});

describe("every playground link opens the source the manifest recorded", () => {
  it("the page carries one link per plan, the manifest's, in order", () => {
    const links = [...page.matchAll(/https:\/\/playground\.archlang\.uk\/#z=[A-Za-z0-9_-]+/g)].map((m) => m[0]);
    expect(links).toEqual(plans.map((p) => p.playground));
  });

  for (const p of plans)
    it(`${p.slug}: the link decodes to ${p.source.from} (its recorded SHA-256)`, () => {
      const hash = /#z=([A-Za-z0-9_-]+)$/.exec(p.playground)?.[1];
      expect(hash, "not a #z= link").toBeTruthy();
      expect(sha256(decodePlanHash(hash!))).toBe(p.source.sha256);
    });
});

describe("public copy", () => {
  it("the page carries no refused word or form", () => {
    expect(copyProblems(page)).toEqual([]);
  });

  it("the refusals catch what they are for", () => {
    for (const bad of [
      "a measured plan",
      "after a survey",
      "exact to the millimetre",
      "a precise drawing",
      "an accurate copy",
      "the first such plan",
      "the only one",
      "drawn on 2026-12-06",
      "merged in PR 1180",
      "see #1180",
      "in D:\\github_repository",
      "see archlang-lab",
      "a fan study",
    ])
      expect(copyProblems(bad), bad).not.toEqual([]);
    for (const ok of ["read-only", "AI-first", "Fig. 67", "published in 1570", "https://example.com/#123"])
      expect(copyProblems(ok), ok).toEqual([]);
  });

  it("every historic plan says what it is drawn after", () => {
    const historic = manifest.sections.find((s) => s.title === "Historic buildings");
    expect(historic, "no Historic buildings section").toBeTruthy();
    for (const p of historic!.plans) expect(p.lead, p.slug).toMatch(/\bdrawn after\b/);
  });

  it("no retired film, TV or game recreation is listed, shown or linked", () => {
    for (const slug of RETIRED) {
      expect(page, slug).not.toContain(slug);
      expect(plans.map((p) => p.slug)).not.toContain(slug);
    }
  });
});

describe("other docs name only plans the showcase still lists", () => {
  it("every archlang-showcase plan docs/overview.md shows or links is in the manifest", () => {
    const overview = readFileSync("docs/overview.md", "utf8");
    const named = [...overview.matchAll(/archlang-showcase\/(?:blob\/|tree\/)?main\/plans\/([a-z0-9-]+)/g)].map(
      (m) => m[1]!,
    );
    expect(named.length, "docs/overview.md names no showcase plan; did the pattern stop matching?").toBeGreaterThan(0);
    const slugs = plans.map((p) => p.slug);
    for (const s of named) expect(slugs, `docs/overview.md names plans/${s}`).toContain(s);
  });
});

describe("the sync's readers (scripts/sync-showcase.ts)", () => {
  it("reads gallery sections and their plans in order, and nothing outside the region", () => {
    const readme = [
      "[story](plans/outside/README.md)",
      "<!-- gallery:start -->",
      "### Historic buildings",
      "#### A",
      "[story](plans/a/README.md) · [source](plans/a/plan.arch)",
      "### Original plans",
      "[story](plans/b/README.md)",
      "[story](plans/c/README.md)",
      "<!-- gallery:end -->",
    ].join("\r\n");
    expect(gallerySections(readme)).toEqual([
      { title: "Historic buildings", slugs: ["a"] },
      { title: "Original plans", slugs: ["b", "c"] },
    ]);
  });

  it("takes the title and the bold lead as written, its line breaks joined", () => {
    const readme = "# The Hall\n\n**A hall, drawn after J. H.\nMiddleton's plate. Two doors\nare drawn.**\n\nBody.";
    expect(titleAndLead(readme, "hall")).toEqual({
      title: "The Hall",
      lead: "A hall, drawn after J. H. Middleton's plate. Two doors are drawn.",
    });
  });

  it("rewords and drops nothing: refused copy or a README pointer fails, naming the plan and the rule", () => {
    expect(() => titleAndLead("# The Hall\n\n**A hall. Only one door is drawn.**", "hall")).toThrow(
      /plans\/hall\/README\.md has copy the public pages refuse[\s\S]*"Only": no novelty claim/,
    );
    expect(() => titleAndLead("# The Exact Hall\n\n**A hall.**", "hall")).toThrow(/"Exact": no claim of exactness/);
    expect(() => titleAndLead("# T\n\n**A hall; see the table below.**", "t")).toThrow(
      /plans\/t\/README\.md's lead points at its README \("below"\)/,
    );
    expect(() => titleAndLead("# T\n\n**As shown above.**", "t")).toThrow(/\("above"\)/);
    expect(() => titleAndLead("# T\n\nNot bold.", "t")).toThrow(/bold opening paragraph/);
  });
});
