/**
 * The published ADRs carry no private-repo path, no PR or issue number and no internal card id.
 *
 * `docs-site/sync-docs.mjs` copies every `docs/adr/*.md` to the public site (archlang.uk/adr). The
 * project's policy for published ADRs is that they carry no pull request or issue numbers, no local
 * or private planning paths, no links to private repositories, and no internal card or ruling ids,
 * even where a public plan in `docs/plans/` defines the id. An ADR keeps its decision and its dates;
 * where a change came from (a planning note, a work card, a pull request) lives in git history, not
 * on the page.
 *
 * What is refused (`BANNED`); a `prose` pattern reads the line with its inline code spans blanked, so
 * code such as a hex colour (`#000`) or a derived-wall name (`A|B#2`) never fires it:
 * - a private planning repository's name (`PRIVATE_REPOS`), or an inline-code path starting
 *   `research/`, `audits/` or `plans/` (a private planning tree's layout; no such path resolves in
 *   this repository);
 * - a `#<digits>` reference, a `<repo>#<digits>` reference, `PR 245` / `pull request 245` /
 *   `issue 1189`, or a `/pull/<n>` or `/issues/<n>` URL;
 * - an internal ruling id (`RM-D71`, `AL-D2`, `V-D1`), a programme card id (`PS3.0`, `RM1.2g`,
 *   `AL3w`, `FW1`), a card named as one (`card L1`) and a research deep-dive id.
 *
 * What stays, and is pinned below so the patterns cannot drift onto it: hex colours, derived-wall
 * names, drawing marks (`W1`) and part numbers (`CR2032`), `ISO 128`, `ADR 0023`, catalogued codes
 * (`W_ANNOTATION_OVERLAP`), the dihedral group `D4`, paper sizes, licence names and commit hashes.
 * Also kept: the numbered decisions of a plan README (`D5`, `Q10`) and the entries of
 * `docs/backlog.md` (`HX.1`), because ADR headings and the backlog's own anchors use them and no
 * pattern can tell `D5` from `D4`. Programme wave ids (`W6b`) are not pattern-checked: no pattern
 * tells them from a window mark.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const ADR_DIR = join(fileURLToPath(new URL("..", import.meta.url)), "docs", "adr");

/**
 * Private planning repositories that this repository's own public files already name (the plans
 * under `docs/plans/` and `scripts/gen-showcase.ts` cite them), so listing them here makes nothing
 * public that was not. Typed, not fetched: a test makes no network call. Do not add a name that is not
 * already public: naming a private repository here publishes it. `archcanvas` is a private repository
 * but a public product name (archcanvas.uk), so only its GitHub URL is refused.
 */
const PRIVATE_REPOS = ["archlang-lab", "archcanvas-lab", "archcanvas-growth"];

/** Programme card prefixes (`docs/plans/*`); a card id is the prefix and a number, e.g. `PS3.0`. */
const CARD_PREFIXES = ["AF", "AL", "ARC", "BW", "CG", "CR", "CV", "FW", "GS", "NR", "PS", "RM", "SR", "TR"];

type Scope = "line" | "prose";

const BANNED: Array<[name: string, scope: Scope, pattern: RegExp]> = [
  [
    "private repository",
    "line",
    new RegExp(`\\b(?:${PRIVATE_REPOS.join("|")})\\b|github\\.com/ChanMeng666/archcanvas(?![\\w-])`, "g"),
  ],
  ["private planning path", "line", /`(?:research|audits|plans)\//g],
  ["#-number reference", "prose", /(?<![\w|&#/])#\d+\b/g],
  ["repo#-number reference", "prose", /(?<![\w|.\-/])[A-Za-z][\w.-]*(?:\/[\w.-]+)?#\d+\b/g],
  ["numbered PR or issue", "prose", /\b(?:PRs?|[Pp]ull requests?|[Ii]ssues?)\s+#?\d+\b/g],
  ["pull or issue URL", "line", /\/(?:pull|issues)\/\d+/g],
  ["ruling id", "line", /\b[A-Z]{1,4}-D\d+\b/g],
  ["card id", "line", new RegExp(`\\b(?:${CARD_PREFIXES.join("|")})(?:\\d+(?:\\.\\d+)+[a-z]?|\\d{1,2}[a-z]?)\\b`, "g")],
  ["named card", "line", /\b[Cc]ards?\s+[A-Z]{1,4}\d+[a-z]?\b/g],
  ["deep-dive id", "line", /\bdeep-dive\s+[A-Z]\d+\b/g],
];

/** The line with every inline code span replaced by spaces of the same length. */
function prose(line: string): string {
  return line.replace(/`[^`]*`/g, (span) => " ".repeat(span.length));
}

/** Every hit in one text, as `line: name: match` strings. */
function hits(text: string): string[] {
  const out: string[] = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const blanked = prose(line);
    for (const [name, scope, pattern] of BANNED)
      for (const m of (scope === "prose" ? blanked : line).matchAll(pattern)) out.push(`${i + 1}: ${name}: ${m[0]}`);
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
    "built in PR 245",
    "pull request 245 shipped it",
    "fixed by issue 1189",
    "see ChanMeng666/archlang#1189",
    "tracked as archlang#12",
    "https://github.com/ChanMeng666/archlang/pull/170",
    "https://github.com/ChanMeng666/archlang/issues/12",
    "ruling RM-D71",
    "(ruling AL-D2 stands)",
    "decision V-D1",
    "PS-D11 (owner)",
    "card PS3.0 part C",
    "product-roadmap RM1.2g",
    "built by AL3w",
    "card FW1",
    "(issue 1, card L1)",
    "deep-dive H4",
  ])("fires on %s", (text) => {
    expect(hits(text)).not.toEqual([]);
  });

  it.each([
    "carbon `#0f1115`, plum `#8052ff` and ink `#000` or `#123456`",
    "later ones `A|B#2`, `A|B#3`; `exterior#2` for an inner ring",
    "an HTML entity &#123;",
    "window marks W1, W2 and W3 on the schedule",
    "a CR2032 coin cell",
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
