/** CHANGELOG placement, preservation of released lines and absolute links in new entries. */

import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { changelogVerdict, checkChangelogDiff, newestSectionLinks } from "../scripts/check-changelog-unreleased.mjs";
import { REPO_ROOT } from "./helpers/corpus.js";
import { withTmpDir } from "./helpers/tmp.js";

/**
 * `scripts/check-changelog-unreleased.mjs` (CI, every pull request): a PR's CHANGELOG lines land
 * under `## [Unreleased]` or a new release heading. Added links in the root file must be absolute. The diffs below
 * are synthetic full-context diffs (`git diff -U1000000`), one hunk from line 1.
 */

/** A full-context diff: each row is `[mark, text]` with mark `" "`, `"+"` or `"-"`. */
function diff(rows: [string, string][]): string {
  const old = rows.filter(([m]) => m !== "+").length;
  const now = rows.filter(([m]) => m !== "-").length;
  return [
    "diff --git a/CHANGELOG.md b/CHANGELOG.md",
    "--- a/CHANGELOG.md",
    "+++ b/CHANGELOG.md",
    `@@ -1,${old} +1,${now} @@`,
    ...rows.map(([m, t]) => `${m}${t}`),
    "",
  ].join("\n");
}

const HEAD: [string, string][] = [
  [" ", "# Changelog"],
  [" ", ""],
  [" ", "## [Unreleased]"],
  [" ", ""],
  [" ", "### Added"],
  [" ", ""],
];

describe("check-changelog-unreleased", () => {
  it("passes an entry added under [Unreleased]", () => {
    const d = diff([
      ...HEAD,
      ["+", "- `--import-root <dir>` on every command."],
      [" ", "- an older unreleased line"],
      [" ", ""],
      [" ", "## [1.57.0] - 2026-11-06"],
      [" ", ""],
      [" ", "- shipped"],
    ]);
    expect(checkChangelogDiff(d)).toEqual({ release: false, violations: [] });
  });

  it("rejects only new relative links and gives a usable GitHub destination", () => {
    const entry = (url: string) =>
      diff([
        ...HEAD,
        [" ", "- [already here](old.md)"],
        ["+", `- [ok](https://archlang.uk/) and [\`guide\`](${url} "More")`],
        [" ", "## [1.57.0] - 2026-11-06"],
        [" ", "- [shipped](old.md)"],
      ]);
    const red = changelogVerdict(entry("./docs/testing.md#rules"));
    expect(red.code).toBe(1);
    const lines = red.out.join("\n");
    expect(lines).toContain("CHANGELOG.md:8");
    expect(lines).toContain("relative link");
    expect(lines).not.toContain("old.md");
    const replacement = "https://github.com/ChanMeng666/archlang/blob/main/docs/testing.md#rules";
    expect(lines).toContain(replacement);
    expect(changelogVerdict(entry(replacement)).code).toBe(0);
    expect(changelogVerdict(entry("mailto:docs@example.org")).code).toBe(0);
    expect(changelogVerdict(entry("../other.md"), { exempt: true }).out.join("\n")).toContain("relative link");
  });

  it("checks release additions, images, reference definitions, and fragments", () => {
    for (const [text, path] of [
      ["[tool](tools/receiver/)", "tree/main/tools/receiver/"],
      ["![plot](/img/plot.png)", "blob/main/img/plot.png"],
      ["[guide]: <docs/my guide.md>", "blob/main/docs/my%20guide.md"],
      ["[section](#fixed)", "blob/main/CHANGELOG.md#fixed"],
      ["[示例](a(b).md)", "blob/main/a(b).md"],
    ] as const) {
      const d = diff([...HEAD, ["+", "## [1.58.0]"], ["+", text]]);
      expect(changelogVerdict(d).code, text).toBe(1);
      expect(checkChangelogDiff(d).violations[0]).toContain(`https://github.com/ChanMeng666/archlang/${path}`);
    }
  });

  it("applies the Release link rule only to the root, keeping placement checks everywhere", () => {
    const entry = diff([...HEAD, ["+", "[guide](../guide.md)"]]);
    expect(checkChangelogDiff(entry).violations[0]).toContain("blob/main/guide.md");
    for (const file of ["packages/x/CHANGELOG.md", "editors/vscode/CHANGELOG.md"]) {
      expect(changelogVerdict(entry, { file }).code).toBe(0);
      const misplaced = diff([...HEAD, [" ", "## [1.0.0]"], ["+", "[guide](../guide.md)"]]);
      const verdict = changelogVerdict(misplaced, { file });
      expect(verdict.code).toBe(1);
      expect(verdict.out.join("\n")).toContain(file);
      expect(verdict.out.join("\n")).not.toContain("absolute");
    }
  });

  it.each([
    ["+", " ", 7],
    [" ", "+", 8],
    ["+", "+", 7],
  ] as const)("reports a folded link once at its first added line (%s, %s)", (a, b, line) => {
    const entry = (target: string) =>
      diff([...HEAD, [a, "- [testing"], [b, `  guide](${target})`]]).replaceAll("\n", "\r\n");
    const { violations } = checkChangelogDiff(entry("docs/testing.md"));
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain(`CHANGELOG.md:${line}: relative link`);
    const url = "https://github.com/ChanMeng666/archlang/blob/main/docs/testing.md";
    expect(violations[0]).toContain(url);
    expect(checkChangelogDiff(entry(url)).violations).toEqual([]);
  });

  it("counts a new middle line and ignores untouched links in the same paragraph", () => {
    const d = diff([
      ...HEAD,
      [" ", "- [existing](old.md) [testing"],
      ["+", "  and debugging"],
      [" ", "  guide](docs/testing.md) followed by [old](old.md)"],
      ["+", "  extra words"],
    ]);
    const { violations } = checkChangelogDiff(d);
    expect(violations).toHaveLength(1);
    expect(violations[0]).toContain("CHANGELOG.md:8");
    expect(violations[0]).toContain("blob/main/docs/testing.md");
  });

  it("this repository's newest section has no relative link, whichever change brought it (TR62)", () => {
    expect(newestSectionLinks(readFileSync(join(REPO_ROOT, "CHANGELOG.md"), "utf8"))).toEqual([]);
  });

  it("reads the newest section with an entry, and no older one (TR62)", () => {
    const doc = (unreleased: string, newest: string) =>
      `# Changelog\n\nSee [semver](semver.md).\n\n## [Unreleased]\n${unreleased}\n` +
      `## [1.58.0] - 2026-12-01\n\n### Fixed\n\n${newest}\n\n## [1.57.0] - 2026-11-06\n\n- [old](old.md)\n`;
    const bad = "- a [guide](docs/testing.md), and\n  `[code](a.md)`";
    const good = "- a [guide](https://archlang.uk/)";
    const said = newestSectionLinks(doc(`\n### Added\n\n${bad}\n`, bad));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/^CHANGELOG\.md:9: relative link .*blob\/main\/docs\/testing\.md$/);
    expect(newestSectionLinks(doc(`\n${good}\n`, bad))).toEqual([]);
    // A release PR moves every entry under its own heading: that section is then the newest with one.
    for (const empty of ["", "\n### Added\n"]) {
      expect(newestSectionLinks(doc(empty, bad))[0]).toMatch(/^CHANGELOG\.md:1[1-4]: /);
      expect(newestSectionLinks(doc(empty, good).replaceAll("\n", "\r\n"))).toEqual([]);
    }
  });

  it("a `## ` inside a code block is no heading (TR62)", () => {
    for (const [open, close] of [
      ["```md", "```"],
      ["~~~", "~~~"],
    ] as const) {
      const block = [open, "## [1.2.3]", "## Sample", "[code](a.md)", close];
      const text = [
        "## [Unreleased]",
        "",
        ...block,
        "",
        "- [guide](docs/testing.md)",
        "",
        "## [1.58.0]",
        "- [x](x.md)",
      ];
      const said = newestSectionLinks(text.join("\n"));
      expect(said).toHaveLength(1);
      expect(said[0]).toMatch(/^CHANGELOG\.md:9: /);
      // In a diff too: what follows the block is still under [Unreleased], and the sample makes no release.
      const added = [...block, "- after the block"].map((t): [string, string] => ["+", t]);
      const tail: [string, string][] = [
        [" ", "## [1.57.0] - 2026-11-06"],
        [" ", "- shipped"],
      ];
      expect(checkChangelogDiff(diff([...HEAD, ...added, ...tail]))).toEqual({ release: false, violations: [] });
      const gone = added.map(([, t]): [string, string] => ["-", t]);
      expect(checkChangelogDiff(diff([...HEAD, ...gone, ...tail])).violations).toEqual([]);
      // A block left open does not unlock the released sections below it.
      const late: [string, string][] = [["+", open], ...tail, ["+", "- late"], ["-", "- lost"]];
      expect(checkChangelogDiff(diff([...HEAD, ...late])).violations).toHaveLength(2);
    }
  });

  it("`--links` reads the working tree and fails on a link (TR62)", async () => {
    await withTmpDir((cwd) => {
      const run = (link: string) => {
        writeFileSync(join(cwd, "CHANGELOG.md"), `# Changelog\n\n## [Unreleased]\n\n- [x](${link})\n`);
        const script = join(REPO_ROOT, "scripts/check-changelog-unreleased.mjs");
        return spawnSync(process.execPath, [script, "--links"], { cwd, encoding: "utf8" });
      };
      const red = run("docs/testing.md");
      expect([red.status, red.stderr]).toEqual([1, expect.stringContaining("CHANGELOG.md:5: relative link")]);
      expect(run("https://archlang.uk/").status).toBe(0);
    });
  }, 30_000);

  it("keeps a backslash literal at the end of a code span", () => {
    const code = diff([...HEAD, ["+", "`[sample](ignored.md) dir\\`"]]);
    expect(checkChangelogDiff(code).violations).toEqual([]);
  });

  it("still checks prose after a code span ending in a backslash", () => {
    const prose = diff([...HEAD, ["+", "`dir\\` [real](docs/testing.md) and `next`"]]);
    expect(checkChangelogDiff(prose).violations[0]).toContain("blob/main/docs/testing.md");
  });

  it("distinguishes reference destinations from footnotes and bracketed prose", () => {
    const d = diff([
      ...HEAD,
      ["+", "[^1]: docs/testing.md"],
      ["+", "[core]: 文字"],
      ["+", "[core]: normal prose."],
      ["+", "[guide]: docs/testing.md"],
      ["+", "[^2]: see [other](README.md)"],
    ]);
    const { violations } = checkChangelogDiff(d);
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("CHANGELOG.md:10");
    expect(violations[1]).toContain("CHANGELOG.md:11");
  });

  it("reads fences in new-file context and distinguishes examples from links beside them", () => {
    const d = diff([
      ...HEAD,
      [" ", "  ~~~~md"],
      ["+", "[code](ignored.md)"],
      ["+", "~~~"],
      ["+", "[still code](ignored.md)"],
      [" ", "  ~~~~"],
      ["+", "```md"],
      ["-", "```"],
      ["+", "[code](ignored.md)"],
      ["+", "```"],
      ["+", ""],
      ["+", "    [indented](ignored.md)"],
      ["+", ""],
      ["+", "Use `[sample](ignored.md)` or ``a ` [sample](ignored.md)``."],
      [" ", "A span `across"],
      ["+", "[sample](ignored.md)` and [real](docs/testing.md)."],
      ["+", "An unmatched ` and [another](README.md)."],
    ]);
    const { violations } = checkChangelogDiff(d);
    expect(violations).toHaveLength(2);
    expect(violations[0]).toContain("blob/main/docs/testing.md");
    expect(violations[1]).toContain("blob/main/README.md");
  });

  it("allows ordinary prose, escaped labels and absolute links", () => {
    const d = diff([
      ...HEAD,
      ["+", "- \\[example](sample.md) and ](plain)"],
      ["+", "- [web](<https://example.org/a>) and [mail](mailto:docs@example.org)"],
      ["+", "[docs]: https://example.org/docs"],
    ]);
    expect(changelogVerdict(d).code).toBe(0);
  });

  it("keeps diagnostics bounded and continues past incomplete Markdown", () => {
    const d = diff([
      ...HEAD,
      ["+", `[unfinished](${" ".repeat(60_000)}`],
      ["+", `[large](${"x".repeat(60_000)})`],
      ["+", "[later](docs/testing.md)"],
    ]);
    const { violations } = checkChangelogDiff(d);
    expect(violations).toHaveLength(2);
    expect(violations[0]?.length).toBeLessThan(300);
    expect(violations[1]).toContain("CHANGELOG.md:9");
  });

  it("is red on a line that landed under a released heading (the B3b merge)", () => {
    // `main` released 1.57.0 (its [Unreleased] became [1.57.0]); the branch's entry, merged
    // cleanly, now sits inside the released section.
    const d = diff([
      ...HEAD,
      [" ", "## [1.57.0] - 2026-11-06"],
      [" ", ""],
      [" ", "### Added"],
      [" ", ""],
      ["+", "- the branch's entry"],
      [" ", "- shipped"],
    ]);
    const { release, violations } = checkChangelogDiff(d);
    expect(release).toBe(false);
    expect(violations).toEqual([`CHANGELOG.md:11: added under "## [1.57.0] - 2026-11-06": - the branch's entry`]);
  });

  it("is red on an added line above the first heading", () => {
    const d = diff([["+", "stray"], ...HEAD]);
    expect(checkChangelogDiff(d).violations).toEqual(["CHANGELOG.md:1: added above the first heading: stray"]);
  });

  it("is red on a deleted released line, and passes a reworded [Unreleased] entry", () => {
    const deleted = diff([...HEAD, [" ", "## [1.57.0] - 2026-11-06"], [" ", ""], ["-", "- shipped"]]);
    expect(checkChangelogDiff(deleted).violations).toEqual([
      `CHANGELOG.md (base):9: deleted under "## [1.57.0] - 2026-11-06": - shipped`,
    ]);
    const reworded = diff([...HEAD, ["-", "- old wording"], ["+", "- new wording"], [" ", "## [1.57.0] - x"]]);
    expect(checkChangelogDiff(reworded).violations).toEqual([]);
  });

  it("reads a section moved by a code PR as deleted released lines plus added ones", () => {
    const d = diff([...HEAD, ["+", "- moved up"], [" ", "## [1.57.0] - 2026-11-06"], ["-", "- moved up"]]);
    expect(checkChangelogDiff(d).violations).toHaveLength(1);
    expect(checkChangelogDiff(d).violations[0]).toContain("deleted under");
  });

  it("passes a release PR: the lines under the `## [x.y.z]` heading it adds", () => {
    const d = diff([
      [" ", "# Changelog"],
      [" ", ""],
      [" ", "## [Unreleased]"],
      [" ", ""],
      ["+", "## [1.58.0] - 2026-11-10"],
      ["+", ""],
      [" ", "### Added"],
      [" ", "- an entry"],
    ]);
    expect(checkChangelogDiff(d)).toEqual({ release: true, violations: [] });
  });

  it("is red on a line added under an OLDER released heading, even in a release PR", () => {
    // The loophole: an added `## [x.y.z]` heading used to exempt every line of the diff.
    const d = diff([
      [" ", "# Changelog"],
      [" ", ""],
      [" ", "## [Unreleased]"],
      [" ", ""],
      ["+", "## [1.58.0] - 2026-11-10"],
      ["+", "- cut into the new release"],
      [" ", ""],
      [" ", "## [1.57.0] - 2026-11-06"],
      ["+", "- slipped into an old release"],
      [" ", "- shipped"],
    ]);
    const { release, violations } = checkChangelogDiff(d);
    expect(release).toBe(true);
    expect(violations).toEqual([
      `CHANGELOG.md:9: added under "## [1.57.0] - 2026-11-06": - slipped into an old release`,
    ]);
    // `## [1.58.0` without its closing bracket is not a release heading, so it exempts nothing.
    const loose = diff([...HEAD, ["+", "## [1.58.0 draft"], ["+", "- x"]]);
    expect(checkChangelogDiff(loose).release).toBe(false);
    expect(checkChangelogDiff(loose).violations).toHaveLength(2);
  });

  it("the `changelog-exempt` label (`--exempt`) turns a refusal into notices; without it the verdict is red", () => {
    const d = diff([...HEAD, [" ", "## [1.57.0] - 2026-11-06"], [" ", ""], ["-", "- a wrong released claim"]]);
    const red = changelogVerdict(d);
    expect(red.code).toBe(1);
    expect(red.out.join("\n")).toContain("changelog-exempt");
    const exempt = changelogVerdict(d, { exempt: true });
    expect(exempt.code).toBe(0);
    expect(exempt.out.join("\n")).toContain('deleted under "## [1.57.0] - 2026-11-06": - a wrong released claim');
    expect(changelogVerdict("").code).toBe(0);
  });

  it("reads CRLF and a missing final newline", () => {
    const d = `${diff([...HEAD, ["+", "- ok"], [" ", "## [1.0.0]"], ["+", "- bad"]]).replace(/\n/g, "\r\n")}\\ No newline at end of file\r\n`;
    expect(checkChangelogDiff(d).violations).toEqual([`CHANGELOG.md:9: added under "## [1.0.0]": - bad`]);
  });
});
