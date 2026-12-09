/**
 * Agent text and source comments do not regrow history. Two guards:
 *
 * 1. The agent instruction files (`.claude/rules`, `.claude/commands`, `.claude/agents` and
 *    `docs/agents/{commands,gotchas,orchestration}.md`) hold no local drive path (`D:\…`), no PR or
 *    issue number (`#123`) and no dated line (`2026-11-30`), and each stays within FILE_CAP bytes:
 *    history lives in git, `CHANGELOG.md` and the private lab repository, never in what an agent
 *    loads.
 * 2. A ratchet over the comments in `src/` and `packages/<name>/src/`: lines carrying an ISO date or a
 *    PR number may only fall, and no comment cites the private `archlang-lab` repository (a public
 *    reader cannot open it). A count below its baseline fails too, so the baseline is lowered in the
 *    PR that removed the line and cannot creep back up. Card ids are not counted: they resolve to
 *    public rulings and tombstones.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const tracked = (...paths: string[]): string[] =>
  execFileSync("git", ["ls-files", "--", ...paths], { cwd: ROOT, encoding: "utf8" })
    .split("\n")
    .filter(Boolean);

/** Bytes an agent instruction file may hold. */
const FILE_CAP = 20_000;

const DRIVE_PATH = /\b[A-Z]:\\/;
const PR_NUMBER = /#\d{3,}/;
const ISO_DATE = /20\d{2}-[01]\d-[0-3]\d/;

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
  ...tracked(".claude/rules", ".claude/commands", ".claude/agents").filter((f) => f.endsWith(".md")),
  "docs/agents/commands.md",
  "docs/agents/gotchas.md",
  "docs/agents/orchestration.md",
];

describe("agent instruction files hold no history", () => {
  it("lists the files it guards", () => {
    expect(AGENT_TEXT.filter((f) => f.startsWith(".claude/rules/")).length).toBeGreaterThan(5);
    expect(AGENT_TEXT.filter((f) => f.startsWith(".claude/commands/")).length).toBeGreaterThan(3);
    expect(AGENT_TEXT.filter((f) => f.startsWith(".claude/agents/")).length).toBeGreaterThan(3);
  });

  it("no drive path, PR number or dated line", () => {
    const hits = AGENT_TEXT.flatMap((f) => historyHits(f, readFileSync(join(ROOT, f), "utf8")));
    expect(
      hits,
      "history belongs in git, CHANGELOG.md or the lab repository; say the rule in the present tense",
    ).toEqual([]);
  });

  it(`each file is at most ${FILE_CAP} bytes`, () => {
    const over = AGENT_TEXT.map((f) => [f, readFileSync(join(ROOT, f)).length] as const).filter(
      ([, n]) => n > FILE_CAP,
    );
    expect(over.map(([f, n]) => `${f}: ${n} B`)).toEqual([]);
  });

  it("the scan flags each planted kind and passes clean text", () => {
    const planted = [
      "- see `D:\\tmp\\x`",
      "- fixed in #1234",
      "- since 2026-11-30",
      "- the rule, in the present tense",
    ];
    expect(historyHits("x.md", planted.join("\n")).map((h) => /^\S+ (\w+)/.exec(h)?.[1])).toEqual([
      "drive",
      "PR",
      "date",
    ]);
  });
});

// ---- the source-comment ratchet --------------------------------------------------------------

/** Measured on the tree of this PR; lower a number when a PR removes such a line. */
const BASELINE = { dates: 30, prNumbers: 52, labCitations: 0 };

/** The comment part of a source line: from a leading `*`, `/*` or `//`, else from the first `//`. */
function commentOf(line: string): string {
  const t = line.trimStart();
  if (t.startsWith("*") || t.startsWith("/*") || t.startsWith("//")) return t;
  const at = line.indexOf("//");
  return at >= 0 ? line.slice(at) : "";
}

const PR_IN_COMMENT = /#\d{3,4}\b/;

function countHistory(files: readonly { file: string; text: string }[]) {
  const counts = { dates: 0, prNumbers: 0, labCitations: 0 };
  const lab: string[] = [];
  for (const { file, text } of files) {
    text.split("\n").forEach((line, i) => {
      const c = commentOf(line);
      if (ISO_DATE.test(c)) counts.dates++;
      if (PR_IN_COMMENT.test(c)) counts.prNumbers++;
      if (c.includes("archlang-lab")) {
        counts.labCitations++;
        lab.push(`${file}:${i + 1}`);
      }
    });
  }
  return { counts, lab };
}

const SOURCES = tracked("src", "packages")
  .filter((f) => /\.(?:ts|tsx|js|mjs)$/.test(f))
  .filter((f) => f.startsWith("src/") || /^packages\/[^/]+\/src\//.test(f));

describe("source comments: the history ratchet", () => {
  it("reads the core's and the packages' sources", () => {
    expect(SOURCES.filter((f) => f.startsWith("src/")).length).toBeGreaterThan(200);
    expect(SOURCES.some((f) => f.startsWith("packages/archlang-3d/src/"))).toBe(true);
  });

  it("dated lines, PR numbers and lab citations only fall", () => {
    const { counts, lab } = countHistory(
      SOURCES.map((file) => ({ file, text: readFileSync(join(ROOT, file), "utf8") })),
    );
    expect(lab, "cite the external source itself, or say it in plain present-tense text").toEqual([]);
    expect(
      counts,
      "a count rose: write the comment without a date or PR number; a count fell: lower BASELINE in this file to it",
    ).toEqual(BASELINE);
  });

  it("counts comments only, once per line", () => {
    const { counts } = countHistory([
      {
        file: "x.ts",
        text: [
          "// since 2026-11-30 (#1234), twice 2026-12-01",
          " * see `archlang-lab/plans/x.md`",
          'const colour = "#000"; const s = "2026-11-30";',
          "f(); // fixed in #987",
        ].join("\n"),
      },
    ]);
    expect(counts).toEqual({ dates: 1, prNumbers: 2, labCitations: 1 });
  });
});
