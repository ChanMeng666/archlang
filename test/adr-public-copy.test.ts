/**
 * The published ADRs carry no private-repo path, no PR or issue number and no internal card id.
 *
 * `docs-site/sync-docs.mjs` copies every `docs/adr/*.md` to the public site (archlang.uk/adr). The
 * owner's public-copy rule is that public docs carry no PR numbers, no local paths and no links to
 * private repositories. An ADR keeps its decision and its dates; where a change came from (a planning
 * note in a private repository, a work card, a pull request) lives in git history, not on the page.
 *
 * What is refused, line by line (`BANNED`):
 * - a private repository's name (`PRIVATE_REPOS`) or a path relative to a private planning tree
 *   (an inline-code path starting `research/`, `audits/` or `plans/`, which resolves nowhere in
 *   this repository);
 * - a `#<digits>` reference, or a `/pull/<n>` or `/issues/<n>` URL;
 * - an internal card or ruling id: a ruling-register id (`RM-D71`, `V-D1`), a programme card id
 *   (`PS3.0`, `RM1.2g`, `AL3w`, `FW1`), a wave id (`W6b`), a card named as one (`card L1`) and a
 *   research deep-dive id.
 *
 * What stays, and is pinned below so the patterns cannot drift onto it: hex colours, the `A|B#2`
 * derived-wall names, `ISO 128`, `ADR 0023`, catalogued codes (`W_ANNOTATION_OVERLAP`), the
 * dihedral group `D4`, paper sizes, licence names, commit hashes, and the numbered decisions and
 * backlog entries of this repository's own public documents (`D5` of a `docs/plans/` README,
 * `HX.1` of `docs/backlog.md`), which a reader can follow.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ADR_DIR = join(fileURLToPath(new URL("..", import.meta.url)), "docs", "adr");

/**
 * Private repositories whose names could reach an ArchLang ADR: the ArchLang/ArchCanvas planning,
 * growth, paper and film repositories. Typed here, not fetched: a test makes no network call. The
 * list was read from `gh repo list ChanMeng666 --visibility private` on 2026-12-06; add a repository
 * here when one is created. `archcanvas` itself is private as a repository but public as a product
 * name (archcanvas.uk), so only its GitHub URL is refused.
 */
const PRIVATE_REPOS = [
  "archlang-lab",
  "archcanvas-lab",
  "archlang-growth",
  "archcanvas-growth",
  "archlang-paper",
  "film-archlang-guide",
  "film-archcanvas-guide",
  "film-archlang-narrated-demo",
  "film-archcanvas-hero-and-shorts",
];

/** Programme card prefixes (`docs/plans/*`); a card id is the prefix and a number, e.g. `PS3.0`. */
const CARD_PREFIXES = ["AF", "AL", "ARC", "BW", "CG", "CR", "CV", "FW", "GS", "NR", "PS", "RM", "SR", "TR"];

const BANNED: Array<[name: string, pattern: RegExp]> = [
  [
    "private repository",
    new RegExp(`\\b(?:${PRIVATE_REPOS.join("|")})\\b|github\\.com/ChanMeng666/archcanvas(?![\\w-])`, "g"),
  ],
  ["private planning path", /`(?:research|audits|plans)\//g],
  ["#-number reference", /(?<![\w|&#/])#\d+\b/g],
  ["pull or issue URL", /\/(?:pull|issues)\/\d+/g],
  ["ruling id", /\b[A-Z]{1,4}-D\d+\b/g],
  ["card id", new RegExp(`\\b(?:${CARD_PREFIXES.join("|")})\\d+(?:\\.\\d+)*[a-z]?\\b`, "g")],
  ["wave id", /\bW\d+[a-z]?\b/g],
  ["named card", /\b[Cc]ards?\s+[A-Z]{1,4}\d+[a-z]?\b/g],
  ["deep-dive id", /\bdeep-dive\s+[A-Z]\d+\b/g],
];

/** Every hit in one text, as `name: match` strings, line by line. */
function hits(text: string): string[] {
  const out: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    for (const [name, pattern] of BANNED)
      for (const m of line.matchAll(pattern)) out.push(`${i + 1}: ${name}: ${m[0]}`);
  });
  return out;
}

describe("published ADRs carry no private provenance", () => {
  const adrs = readdirSync(ADR_DIR).filter((f) => f.endsWith(".md"));

  it("finds the ADRs", () => {
    expect(adrs.length).toBeGreaterThan(30);
  });

  it("no ADR names a private repository, a PR or issue number, or an internal card id", () => {
    const found = adrs.flatMap((f) => hits(readFileSync(join(ADR_DIR, f), "utf8")).map((h) => `${f}:${h}`));
    expect(found, `remove each (git history keeps the original):\n${found.join("\n")}`).toEqual([]);
  });
});

describe("the patterns fire on what they ban and on nothing else", () => {
  it.each([
    "the design record (`archlang-lab/plans/plan-soundness/evidence.md`)",
    "see `archcanvas-growth/archive/notes.md`",
    "https://github.com/ChanMeng666/archcanvas/blob/main/x.ts",
    "prior art (`research/associativity.md` §4)",
    "*Amended 2026-10-24 (PR #245).*",
    "(issue #364, part 2)",
    "https://github.com/ChanMeng666/archlang/pull/170",
    "https://github.com/ChanMeng666/archlang/issues/12",
    "ruling RM-D71",
    "decision V-D1",
    "PS-D11 (owner)",
    "card PS3.0 part C",
    "product-roadmap RM1.2g",
    "built by AL3w",
    "card FW1",
    "W6b's `reroll()`",
    "(issue 1, card L1)",
    "deep-dive H4",
  ])("fires on %s", (text) => {
    expect(hits(text)).not.toEqual([]);
  });

  it.each([
    "carbon `#0f1115` and plum `#8052ff`",
    "later ones `A|B#2`, `A|B#3`; `exterior#2` for an inner ring",
    "an HTML entity &#123;",
    "drawn to ISO 128",
    "see ADR 0023 and ADR 0035 §5",
    "`W_ANNOTATION_OVERLAP` and `W_GRID_SNAPPED`",
    "the D4 ⋉ Z² action; D2's layout engine",
    "from A4 to A1; A0 only when nothing fits",
    "CC0-1.0 on V8 and SpiderMonkey",
    "`Point3`, `ViewName`",
    "commit `6f69b35d`",
    "plan-soundness decisions D1 and D5, `docs/plans/plan-soundness/README.md`",
    "HX.1, then HX.2 (`docs/backlog.md`)",
    "`test/plans/plan-soundness/repro/widen-before.arch`",
    "the archcanvas.uk site; ArchCanvas keeps its own identity",
    "taste criteria R3, R7 and R14",
  ])("stays silent on %s", (text) => {
    expect(hits(text)).toEqual([]);
  });
});
