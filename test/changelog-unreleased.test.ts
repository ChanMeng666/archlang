/** CHANGELOG placement, preservation of released lines and absolute links in new entries. */

import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { changelogVerdict, checkChangelogDiff } from "../scripts/check-changelog-unreleased.mjs";

/**
 * `scripts/check-changelog-unreleased.mjs` (CI, every pull request): a PR's CHANGELOG lines land
 * under `## [Unreleased]` or a new release heading. Added links must be absolute. The diffs below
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

  it("checks release additions, images, reference definitions, fragments and nested changelogs", () => {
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
    const pkg = diff([...HEAD, ["+", "[guide](../guide.md)"]]);
    expect(checkChangelogDiff(pkg, "packages/x/CHANGELOG.md").violations[0]).toContain("blob/main/packages/guide.md");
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
