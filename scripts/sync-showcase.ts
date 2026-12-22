/**
 * Sync the site's `/showcase` page from a checkout of the separate archlang-showcase repository.
 *
 *   npm run sync:showcase                       # reads <workspace root>/archlang-showcase
 *   ARCHLANG_SHOWCASE_DIR=<dir> npm run sync:showcase
 *
 * The workspace root is `CHANMENG_ROOT`, else this repository's parent folder (a cloud session clones
 * the sibling there with `CLOUD_SIBLINGS=archlang-showcase bash scripts/cloud-setup.sh`).
 *
 * Reads, never retypes: the gallery's sections and order from the showcase README's
 * `<!-- gallery:start -->` region (its `### ` sections and `[story](plans/<slug>/README.md)` links),
 * each plan's title (its README's first `# ` heading) and lead (the README's bold opening paragraph),
 * its picture (`plans/<slug>/plan.png`, copied byte for byte) and its source (`plans/<slug>/plan.arch`,
 * minted into a playground link by the repo's one Node encoder, `src/cli/share-codec.mjs`). Writes
 * `docs/showcase.json` (the manifest: the showcase commit and every digest), the pictures in
 * `docs-site/public/showcase/` (removing any the gallery no longer lists), then renders
 * `docs/showcase.md` through `scripts/gen-showcase.ts`.
 *
 * Nothing is reworded or dropped: a title or lead the public copy rules refuse (`BANNED_COPY`), or a
 * lead that points at its README's own layout ("the table below"), fails the sync, naming the plan
 * and the rule, and the fix is made in the showcase repository. The checkout must be clean under
 * `plans/` and `README.md`, and its HEAD an ancestor of its `origin/main`, so the recorded commit is
 * a published one and is what was read. This needs the checkout, so it is not a `gen:*` row of `check:drift`; the page is
 * (`gen:showcase`), and `test/showcase-sync.test.ts` holds the pictures and links to the manifest.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PLAYGROUND_ORIGIN, decodePlanHash, encodePlanHash } from "../src/cli/share-codec.mjs";
import {
  SHOWCASE_IMAGE_DIR,
  SHOWCASE_MANIFEST,
  SHOWCASE_PAGE,
  SHOWCASE_REPO,
  type ShowcaseManifest,
  type ShowcasePlan,
  type ShowcaseSection,
  copyProblems,
  writeShowcasePage,
} from "./gen-showcase.js";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

const sha256 = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
const lf = (s: string): string => s.replace(/\r\n/g, "\n");

/** The README's gallery sections, in order, each with its plan slugs in order. */
export function gallerySections(readme: string): { title: string; slugs: string[] }[] {
  const text = lf(readme);
  const start = text.indexOf("<!-- gallery:start -->");
  const end = text.indexOf("<!-- gallery:end -->");
  if (start < 0 || end < start) throw new Error("sync-showcase: README.md has no gallery:start/gallery:end region");
  const sections: { title: string; slugs: string[] }[] = [];
  for (const line of text.slice(start, end).split("\n")) {
    const h = /^### (.+)$/.exec(line);
    if (h) {
      sections.push({ title: h[1]!.trim(), slugs: [] });
      continue;
    }
    for (const m of line.matchAll(/\[story\]\(plans\/([a-z0-9-]+)\/README\.md\)/g)) {
      const cur = sections.at(-1);
      if (!cur) throw new Error(`sync-showcase: plan ${m[1]} sits before any gallery section`);
      cur.slugs.push(m[1]!);
    }
  }
  return sections;
}

/** A phrase that points at a README's own layout, which the page does not carry. */
const POINTER = /\b(?:below|above|this table)\b/i;

/**
 * The title (first `# ` heading) and bold opening paragraph of a plan README, as written. Throws,
 * naming the plan and the rule, on copy the public pages refuse or on a pointer at the README.
 */
export function titleAndLead(readme: string, slug: string): { title: string; lead: string } {
  const paras = lf(readme).split(/\n{2,}/);
  const h = paras.findIndex((p) => /^# /.test(p));
  if (h < 0) throw new Error(`sync-showcase: plans/${slug}/README.md has no # heading`);
  const title = paras[h]!.slice(2).trim();
  const bold = paras[h + 1]?.replace(/\s+/g, " ").trim() ?? "";
  if (!/^\*\*[^*].*[^*]\*\*$/.test(bold))
    throw new Error(`sync-showcase: plans/${slug}/README.md has no bold opening paragraph after its heading`);
  const lead = bold.slice(2, -2);
  const refused = copyProblems(`${title}\n${lead}`);
  if (refused.length)
    throw new Error(
      `sync-showcase: plans/${slug}/README.md has copy the public pages refuse; fix it in the showcase repository:\n  ` +
        refused.join("\n  "),
    );
  const pointer = POINTER.exec(lead);
  if (pointer)
    throw new Error(
      `sync-showcase: plans/${slug}/README.md's lead points at its README ("${pointer[0]}"), which the page does ` +
        "not carry; make the lead self-contained in the showcase repository",
    );
  if (/\]\((?!https?:)/.test(lead)) throw new Error(`sync-showcase: plans/${slug}'s lead has a relative link`);
  return { title, lead };
}

function git(dir: string, args: string[]): string {
  return execFileSync("git", ["-C", dir, ...args], { encoding: "utf8" }).trim();
}

export function syncShowcase(dir: string, root = ROOT): { manifest: ShowcaseManifest; notes: string[] } {
  if (!existsSync(join(dir, "plans")) || !existsSync(join(dir, "README.md")))
    throw new Error(`sync-showcase: ${dir} is not an archlang-showcase checkout (no plans/ or README.md)`);
  const dirty = git(dir, ["status", "--porcelain", "--", "plans", "README.md"]);
  if (dirty) throw new Error(`sync-showcase: the checkout has uncommitted changes, so no commit names them:\n${dirty}`);
  const commit = git(dir, ["rev-parse", "HEAD"]);
  try {
    git(dir, ["merge-base", "--is-ancestor", "HEAD", "origin/main"]);
  } catch {
    throw new Error(
      `sync-showcase: the checkout's HEAD ${commit} is not on its origin/main, so the pinned pictures and ` +
        "links would match no published commit; fetch, and check out a commit of origin/main",
    );
  }

  const onDisk = readdirSync(join(dir, "plans"), { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name);
  const listed = gallerySections(readFileSync(join(dir, "README.md"), "utf8"));
  const slugs = listed.flatMap((s) => s.slugs);
  for (const s of slugs)
    if (!onDisk.includes(s)) throw new Error(`sync-showcase: the gallery lists ${s}, not in plans/`);
  for (const s of onDisk) if (!slugs.includes(s)) throw new Error(`sync-showcase: plans/${s} is in no gallery section`);
  if (new Set(slugs).size !== slugs.length) throw new Error("sync-showcase: the gallery lists a plan twice");

  const notes: string[] = [];
  const plan = (slug: string): ShowcasePlan => {
    const p = join(dir, "plans", slug);
    const { title, lead } = titleAndLead(readFileSync(join(p, "README.md"), "utf8"), slug);
    const png = readFileSync(join(p, "plan.png"));
    const source = lf(readFileSync(join(p, "plan.arch"), "utf8"));
    const hash = encodePlanHash(source);
    if (decodePlanHash(hash) !== source) throw new Error(`sync-showcase: ${slug}'s link does not decode to its source`);
    return {
      slug,
      title,
      lead,
      image: { from: `plans/${slug}/plan.png`, sha256: sha256(png), bytes: png.length },
      source: { from: `plans/${slug}/plan.arch`, sha256: sha256(source) },
      playground: `${PLAYGROUND_ORIGIN}/#z=${hash}`,
    };
  };
  const sections: ShowcaseSection[] = listed.map((s) => ({ title: s.title, plans: s.slugs.map(plan) }));
  const manifest: ShowcaseManifest = {
    comment:
      "Written by `npm run sync:showcase` (scripts/sync-showcase.ts) from the archlang-showcase repository at `commit`. " +
      "Do not edit by hand; `npm run gen:showcase` renders docs/showcase.md from it.",
    repository: SHOWCASE_REPO,
    commit,
    sections,
  };

  // The pictures: copy every listed plan's, remove every other.
  const imgDir = resolve(root, SHOWCASE_IMAGE_DIR);
  mkdirSync(imgDir, { recursive: true });
  const keep = new Set(slugs.map((s) => `${s}.png`));
  for (const f of readdirSync(imgDir))
    if (!keep.has(f)) {
      rmSync(join(imgDir, f));
      notes.push(`removed ${SHOWCASE_IMAGE_DIR}/${f}`);
    }
  for (const s of slugs) copyFileSync(join(dir, "plans", s, "plan.png"), join(imgDir, `${s}.png`));

  writeFileSync(resolve(root, SHOWCASE_MANIFEST), `${JSON.stringify(manifest, null, 2)}\n`);
  writeShowcasePage(root);
  return { manifest, notes };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const dir = resolve(
    process.env.ARCHLANG_SHOWCASE_DIR || resolve(process.env.CHANMENG_ROOT || resolve(ROOT, ".."), "archlang-showcase"),
  );
  if (!existsSync(dir)) {
    process.stderr.write(
      `sync-showcase: no archlang-showcase checkout at ${dir}. Clone it there ` +
        "(`CLOUD_SIBLINGS=archlang-showcase bash scripts/cloud-setup.sh`), or set ARCHLANG_SHOWCASE_DIR " +
        "(the checkout) or CHANMENG_ROOT (the folder that holds it).\n",
    );
    process.exit(1);
  }
  const { manifest, notes } = syncShowcase(dir);
  for (const n of notes) process.stdout.write(`  ${n}\n`);
  const n = manifest.sections.reduce((k, s) => k + s.plans.length, 0);
  process.stdout.write(
    `✓ synced ${n} plans from archlang-showcase@${manifest.commit.slice(0, 7)} → ${SHOWCASE_MANIFEST}, ` +
      `${SHOWCASE_IMAGE_DIR}/, ${SHOWCASE_PAGE}\n`,
  );
}
