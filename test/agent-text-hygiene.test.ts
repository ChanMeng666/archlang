/**
 * Agent text and source comments do not regrow history. Three guards:
 *
 * 1. The agent instruction files (the rules, commands and agents under `.claude`, and
 *    `docs/agents/{commands,gotchas,orchestration}.md`) hold no local drive path (`D:\…`, `d:/…`), no
 *    PR or issue number (`#1234`, `PR 1234`, `pull/1234`) and no dated line (`2026-11-30`), and each
 *    stays within FILE_CAP bytes (LF line ends): history lives in git, `CHANGELOG.md` and the private
 *    lab repository, never in what an agent loads. The other `docs/agents` files are out of scope:
 *    `iron-laws.md` quotes dated owner rulings by design.
 * 2. A ratchet over the comments in the core's and each workspace package's sources: lines carrying an
 *    ISO date or a PR number stay at or below BASELINE, and no comment cites the private lab
 *    repository or a file only it holds (a public reader cannot open it). Lower BASELINE when a PR
 *    removes such a line. Card ids are not counted: they resolve to public rulings and tombstones.
 *
 * 3. The plans (every `.md` under `docs/plans`) hold no local drive path; they may cite dates and PRs.
 *
 * 4. The product-roadmap `handoff.md` (now / next / owner only) stays within HANDOFF_CAP bytes and its
 *    lines carrying a date (ISO, or a year-less MM-DD) stay at or below HANDOFF_DATE_LINES; history goes to the private lab.
 *
 * The file list is every tracked file plus the untracked ones git does not ignore, filtered here: CI runs this
 * file on every PR, and `check:quick` runs it before the commit, when a new file is not in HEAD yet.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import * as caps from "../scripts/byte-caps.mjs";

const ROOT = join(__dirname, "..");
/** Every tracked or new (untracked, not ignored) file on disk. */
const REPO_FILES = execFileSync("git", ["ls-files", "--cached", "--others", "--exclude-standard"], {
  cwd: ROOT,
  encoding: "utf8",
})
  .split("\n")
  .map((f) => f.trim())
  .filter((f) => f !== "" && !f.startsWith(".claude/worktrees/") && existsSync(join(ROOT, f)));

/** A file's text with LF line ends, so a CRLF checkout measures the same. */
const readLf = (f: string): string => readFileSync(join(ROOT, f), "utf8").replace(/\r\n/g, "\n");

/** Bytes an agent instruction file and the product-roadmap handoff may hold (`check:quick` reads them there too). */
const { FILE_CAP, HANDOFF, HANDOFF_CAP } = caps;
/** The ceiling on the handoff's lines carrying a date (may only go down). */
const HANDOFF_DATE_LINES = 8;

const DRIVE_PATH = /\b[A-Za-z]:[\\/]/;
/** `#1234` (not quoted, not a hex colour such as `#000` or `#111827`), `PR 1234`, or a `pull/1234` URL. */
const PR_NUMBER = /(?<![\w"'`&#])#[1-9]\d{2,4}(?![\w"`])|\bPR \d{3,}|\bpull\/\d+/;
const ISO_DATE = /20\d{2}-[01]\d-[0-3]\d/;
/** A year-less `12-17` (not part of a longer token such as a version or an id). */
const MD_DATE = /(?<![\w./-])(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])(?![\w./-])/;

/** The `file:line what` hits of `text`: a drive path, a PR number or a date. */
function historyHits(file: string, text: string): string[] {
  const hits: string[] = [];
  text.split("\n").forEach((line, i) => {
    for (const [re, what] of [
      [DRIVE_PATH, "drive path"],
      [PR_NUMBER, "PR number"],
      [ISO_DATE, "date"],
    ] as const) {
      if (re.test(line)) hits.push(`${file}:${i + 1} ${what}: ${line.trim().slice(0, 100)}`);
    }
  });
  return hits;
}

const AGENT_TEXT = [
  ...REPO_FILES.filter((f) => /^[.]claude\/(?:rules|commands|agents)\/.+\.md$/.test(f)),
  ...(caps.CAPPED_AGENT_DOCS as string[]),
];

describe("agent instruction files hold no history", () => {
  it("lists the files it guards", () => {
    for (const dir of ["rules", "commands", "agents"]) {
      expect(AGENT_TEXT.filter((f) => f.split("/")[1] === dir).length, dir).toBeGreaterThan(3);
    }
  });

  it("no drive path, PR number or dated line", () => {
    const hits = AGENT_TEXT.flatMap((f) => historyHits(f, readLf(f)));
    expect(
      hits,
      "history belongs in git, CHANGELOG.md or the lab repository; say the rule in the present tense",
    ).toEqual([]);
  });

  it("the product-roadmap handoff stays within its byte cap and date-line ceiling", () => {
    const text = readLf(HANDOFF);
    expect(
      Buffer.byteLength(text),
      "move history to the private lab; keep now / next / owner only",
    ).toBeLessThanOrEqual(HANDOFF_CAP);
    const dated = text.split("\n").filter((l) => ISO_DATE.test(l) || MD_DATE.test(l)).length;
    expect(dated, "lower HANDOFF_DATE_LINES when a PR removes a dated line; never raise it").toBeLessThanOrEqual(
      HANDOFF_DATE_LINES,
    );
  });

  it("the plans hold no local drive path", () => {
    // Plans may cite dates and PRs; only a machine-local path is barred.
    const plans = REPO_FILES.filter((f) => /^docs\/plans\/.+\.md$/.test(f));
    expect(plans.length, "the plans scan reads no file: did docs/plans move?").toBeGreaterThan(10);
    const hits = plans.flatMap((f) =>
      readLf(f)
        .split("\n")
        .flatMap((line, i) =>
          DRIVE_PATH.test(line) ? [`${f}:${i + 1} drive path: ${line.trim().slice(0, 100)}`] : [],
        ),
    );
    expect(hits, "name the store or the convention, not the drive path").toEqual([]);
  });

  it(`each file is at most ${FILE_CAP} bytes`, () => {
    const over = AGENT_TEXT.map((f) => [f, Buffer.byteLength(readLf(f), "utf8")] as const).filter(
      ([, n]) => n > FILE_CAP,
    );
    expect(over.map(([f, n]) => `${f}: ${n} B`)).toEqual([]);
  });

  it("the scan flags each planted kind and passes clean text", () => {
    const planted = [
      "- see `D:\\tmp\\x`",
      "- or d:/tmp/x",
      "- fixed in #1234",
      "- PR #1076's review",
      "- see PR 1234",
      "- https://github.com/o/r/pull/12",
      "- since 2026-11-30",
      "- the rule, in the present tense",
      '- colours #000, `#111827`, "#987" and #1e293b; https://example.com/a',
    ];
    expect(historyHits("x.md", planted.join("\n")).map((h) => /^\S+ (\w+)/.exec(h)?.[1])).toEqual([
      "drive",
      "drive",
      "PR",
      "PR",
      "PR",
      "PR",
      "date",
    ]);
  });
});

// ---- the source-comment ratchet --------------------------------------------------------------

/** Measured on the tree of this PR; lower a number when a PR removes such a line. */
const BASELINE = { dates: 28, prNumbers: 52, labCitations: 0 };

/** The comment part of a source line: from a leading `*`, `/*` or `//`, else from the first `//` not in `://`. */
function commentOf(line: string): string {
  const t = line.trimStart();
  if (t.startsWith("*") || t.startsWith("/*") || t.startsWith("//")) return t;
  const m = /(?<!:)\/\//.exec(line);
  return m ? line.slice(m.index) : "";
}

/** The private lab repository, or a file only it holds (checked against its tracked files). */
const LAB_CITATION = /archlang-lab|\b(?:prior-art|design-taste)\.md\b|\bresearch\/20\d\d-/;

function countHistory(files: readonly { file: string; text: string }[]) {
  const counts = { dates: 0, prNumbers: 0, labCitations: 0 };
  const lab: string[] = [];
  for (const { file, text } of files) {
    text.split("\n").forEach((line, i) => {
      const c = commentOf(line);
      if (ISO_DATE.test(c)) counts.dates++;
      if (PR_NUMBER.test(c)) counts.prNumbers++;
      if (LAB_CITATION.test(c)) {
        counts.labCitations++;
        lab.push(`${file}:${i + 1}`);
      }
    });
  }
  return { counts, lab };
}

const SOURCES = REPO_FILES.filter((f) => /^(?:src|packages\/[^/]+\/src)\/.+\.(?:ts|tsx|js|mjs)$/.test(f));

describe("source comments: the history ratchet", () => {
  it("reads the core's and the packages' sources", () => {
    expect(SOURCES.filter((f) => !f.startsWith("packages/")).length).toBeGreaterThan(200);
    expect(SOURCES.some((f) => f.startsWith("packages/archlang-3d/"))).toBe(true);
  });

  it("dated lines and PR numbers stay at or below the baseline; no lab citation", () => {
    const { counts, lab } = countHistory(SOURCES.map((file) => ({ file, text: readLf(file) })));
    expect(lab, "cite the external source itself, or say it in plain present-tense text").toEqual([]);
    const rose = (Object.keys(BASELINE) as (keyof typeof BASELINE)[])
      .filter((k) => counts[k] > BASELINE[k])
      .map((k) => `${k}: ${counts[k]} > ${BASELINE[k]}`);
    expect(rose, "write the comment without a date or PR number").toEqual([]);
  });

  it("counts comments only, once per line", () => {
    const { counts, lab } = countHistory([
      {
        file: "x.ts",
        text: [
          "// since 2026-11-30 (#1234), twice 2026-12-01",
          " * see `archlang-lab/plans/x.md`",
          " * as read in `prior-art.md` §3.2 and design-taste.md §4",
          " * the `research/2026-10-18-furniture.md` B6",
          'const url = "https://example.com/#1234"; f();',
          'const colour = "#000"; const s = "2026-11-30";',
          "f(); // fixed in #987, see PR 1302",
          "// colours #111827 and `#000`",
        ].join("\n"),
      },
    ]);
    expect(counts).toEqual({ dates: 2, prNumbers: 2, labCitations: 3 });
    expect(lab).toEqual(["x.ts:2", "x.ts:3", "x.ts:4"]);
  });
});
