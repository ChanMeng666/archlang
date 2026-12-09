/**
 * Generate `docs/showcase.md` (the site's `/showcase` page) from `docs/showcase.json`, the manifest
 * `npm run sync:showcase` writes from a checkout of the separate archlang-showcase repository
 * (`scripts/sync-showcase.ts`). CI has no such checkout, so the sync and the render are split: the
 * manifest records what was taken from that repository (its commit, every plan's title, lead and
 * playground link, and the SHA-256 of each plan's source and picture), this generator renders the
 * page from the manifest alone, and `check:drift` re-runs it in CI. `test/showcase-sync.test.ts` then
 * holds the committed pictures and the links to the manifest's digests.
 *
 * The page's own words (the intro, the section notes, the closing lines) are the template below;
 * every per-plan word comes from the showcase repository's plan READMEs. {@link renderShowcasePage}
 * refuses copy the public pages may not carry ({@link copyProblems}). Run `npm run gen:showcase`.
 */

import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");

/** The manifest `sync:showcase` writes and this generator reads. */
export const SHOWCASE_MANIFEST = "docs/showcase.json";
/** The page this generator writes. */
export const SHOWCASE_PAGE = "docs/showcase.md";
/** Where the pictures live in the repository; the site serves them at `/showcase/<slug>.png`. */
export const SHOWCASE_IMAGE_DIR = "docs-site/public/showcase";
/** The public showcase repository (every link the page makes into it starts here). */
export const SHOWCASE_REPO = "https://github.com/ChanMeng666/archlang-showcase";

export interface ShowcasePlan {
  slug: string;
  /** The plan README's first `# ` heading. */
  title: string;
  /** The plan README's bold opening paragraph as written, its `**` removed and its line breaks joined. */
  lead: string;
  /** `plans/<slug>/plan.png`, copied byte for byte to `docs-site/public/showcase/<slug>.png`. */
  image: { from: string; sha256: string; bytes: number };
  /** `plans/<slug>/plan.arch`: the SHA-256 of its UTF-8 bytes, which the playground link decodes to. */
  source: { from: string; sha256: string };
  /** `https://playground.archlang.uk/#z=…`, minted from the source by `src/cli/share-codec.mjs`. */
  playground: string;
}

export interface ShowcaseSection {
  /** A `### ` heading of the showcase README's gallery. */
  title: string;
  plans: ShowcasePlan[];
}

export interface ShowcaseManifest {
  comment: string;
  repository: string;
  /** The showcase repository commit the sync read. */
  commit: string;
  sections: ShowcaseSection[];
}

/**
 * The note under each gallery section, keyed by the section's title in the showcase README. A
 * section the table does not know fails the render, so a new one gets its note written here.
 */
export const SECTION_NOTES: Readonly<Record<string, string>> = {
  "Historic buildings":
    "Each one is drawn after a named, published plan. Its story says which sizes the source prints and " +
    "which are the drawing's own reading, and lists the liberties taken.",
  "Original plans": "Each is an original plan, not drawn after any real building.",
};

/**
 * Words and forms the public showcase copy never carries: no claim a drawing was measured or is
 * exact, no novelty claim (`first`/`only`, a hyphen compound exempt, as in `test/docs-page-meta.test.ts`),
 * no dates of the work, PR numbers, local paths or private-repository links.
 */
export const BANNED_COPY: ReadonlyArray<readonly [RegExp, string]> = [
  [/\bmeasur(?:e|ed|es|ing|ement|ements)\b/i, "a drawing after a source is not measured"],
  [/\bsurvey(?:s|ed|ing)?\b/i, "a drawing after a source is not a survey"],
  [/\bexact(?:ly)?\b/i, "no claim of exactness"],
  [/\bprecis(?:e|ely|ion)\b/i, "no claim of precision"],
  [/\baccura(?:te|tely|cy)\b/i, "no claim of accuracy"],
  [/(?<![-\w])first\b/i, "no novelty claim"],
  [/(?<![-\w])only\b/i, "no novelty claim"],
  [/\b20\d\d-\d\d-\d\d\b/, "no dates of this work"],
  [/(?:\bPR\s*#?\d+|(?<![\w/&])#\d+\b)/, "no PR numbers"],
  [/\b[A-Za-z]:[\\/]/, "no local paths"],
  [/archlang-lab|archcanvas-lab/i, "no private-repository links"],
  [/\bfan[- ](?:stud|art)/i, "the film, TV and game recreations are retired"],
];

/** Every copy problem in `text`: one line per refused form, naming the rule. URLs are not read. */
export function copyProblems(text: string): string[] {
  const prose = text.replace(/https?:\/\/[^\s)>"]+/g, "");
  const found: string[] = [];
  for (const [re, why] of BANNED_COPY) {
    const m = re.exec(prose);
    if (m) found.push(`"${m[0]}": ${why}`);
  }
  return found;
}

/** Word-wrap `text` at `width` columns on spaces (Markdown-safe: a paragraph is one block either way). */
function wrap(text: string, width = 100): string {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(" ")) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

const storyUrl = (slug: string): string => `${SHOWCASE_REPO}/blob/main/plans/${slug}/README.md`;

function planEntry(p: ShowcasePlan): string {
  return [
    `### ${p.title}`,
    "",
    `![Floor plan: ${p.title}](/showcase/${p.slug}.png)`,
    "",
    wrap(p.lead),
    "",
    `[Open in playground](${p.playground}) · [Story and source](${storyUrl(p.slug)})`,
    "",
  ].join("\n");
}

/** The page, from the manifest alone. Throws on an unknown section or refused copy. */
export function renderShowcasePage(m: ShowcaseManifest): string {
  const body: string[] = [
    "<!-- GENERATED by scripts/gen-showcase.ts from docs/showcase.json; do not edit by hand.",
    "     Refresh both, and the pictures in docs-site/public/showcase/, from a checkout of the",
    "     archlang-showcase repository: `npm run sync:showcase` (scripts/sync-showcase.ts). Then",
    "     `npm run gen:showcase` re-renders this page from the manifest, as check:drift does in CI.",
    "     Image paths are SITE-absolute (`/showcase/<slug>.png`), so they resolve on the built site and",
    "     not in a GitHub preview of this file. The `#z=` links carry the showcase repository's plans,",
    "     not examples/, so test/readme-permalink.test.ts leaves this page out and",
    "     test/showcase-sync.test.ts checks them against the manifest instead. -->",
    "",
    "# Showcase",
    "",
    wrap(
      "Historic and original buildings, written as text and compiled, not drawn. Each drawing on this page " +
        "is one ArchLang source file: open it in the playground, change a number, and the building recompiles " +
        "in your browser. The drawing, its areas and its checks all come from the compiler reading that one file.",
    ),
    "",
    wrap(
      `The plans live in the separate [ArchLang Showcase](${SHOWCASE_REPO}) repository, with each one's ` +
        "source, its story, the commands that reproduce it, and a 3D preview from the same source.",
    ),
    "",
  ];
  for (const s of m.sections) {
    const note = SECTION_NOTES[s.title];
    if (note === undefined)
      throw new Error(`gen-showcase: the section "${s.title}" has no note in SECTION_NOTES; write one`);
    body.push(`## ${s.title}`, "", wrap(note), "");
    for (const p of s.plans) body.push(planEntry(p));
  }
  body.push(
    "## Make your own",
    "",
    wrap(
      "Ask your AI for a building you know, compile it, and send a pull request to the " +
        `[showcase repository](${SHOWCASE_REPO}): its [CONTRIBUTING.md](${SHOWCASE_REPO}/blob/main/CONTRIBUTING.md) ` +
        "has the steps, and every plan's story shows the loop on its building.",
    ),
    "",
  );
  const page = body.join("\n");
  const problems = copyProblems(page);
  if (problems.length) throw new Error(`gen-showcase: refused copy on the page:\n  ${problems.join("\n  ")}`);
  return page;
}

export function readShowcaseManifest(root = ROOT): ShowcaseManifest {
  return JSON.parse(readFileSync(resolve(root, SHOWCASE_MANIFEST), "utf8")) as ShowcaseManifest;
}

export function writeShowcasePage(root = ROOT): number {
  const m = readShowcaseManifest(root);
  writeFileSync(resolve(root, SHOWCASE_PAGE), renderShowcasePage(m));
  return m.sections.reduce((n, s) => n + s.plans.length, 0);
}

/** Write the page (`npm run gen:showcase`; `check:drift` calls it in process). */
export function main(): void {
  const n = writeShowcasePage();
  process.stdout.write(`✓ generated ${SHOWCASE_PAGE}: ${n} plans from ${SHOWCASE_MANIFEST}\n`);
}

// Run only when invoked directly (not when imported by the sync script or the test).
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main();
