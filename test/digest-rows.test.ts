/**
 * The digest rows `check:quick` names before the push (card RM9.591, `scripts/digest-rows.mjs`). Every digest is computed
 * here and every row is joined from pieces, so this file holds no line the nightly secret scan would report.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
// @ts-expect-error — a zero-dep .mjs script with no type declarations.
import { addedBlocks, branchDigestRows, digestRowReport, digestRows, exemption } from "../scripts/digest-rows.mjs";
import { sha256 } from "./helpers/digest.js";
import { withTmpDir } from "./helpers/tmp.js";

const TOML = readFileSync(resolve(__dirname, "../.gitleaks.toml"), "utf8");
const hex = sha256("a digest");
const pair = (key: string, tail = "", value = hex) => `  ["${key}", "${value}"],${tail}`;
const prop = (key: string, value = hex) => `  "${key}": "${value}",`;
const PLAN = `${"access"}ible.arch`;

/** The three lines the nightly scan has reported, by the shape and the place each had. */
const REAL: [string, string][] = [
  ["test/tables/dxf-before-extents.ts", pair(`examples/${PLAN}`)], // 2026-12-25, issue #2418
  ["packages/archlang-3d/test/pins.ts", prop(PLAN)], // 2026-12-23 and 12-24, issue #2149
  ["test/datum-ground-byte-identity.test.ts", pair(`examples/${PLAN}`, " // net room stamps (was 90db6dad)")], // issue #1459
];

interface Row {
  file: string;
  line: number;
  name?: string;
  digest: string;
  commit?: string;
  fingerprint?: string;
  standard?: boolean;
}
const rowsIn = (text: string): { line: number; name?: string }[] => digestRows(text);

describe("digestRows", () => {
  it.each(REAL)("sees the row the scan reported in %s", (_, row) => {
    expect(rowsIn(`const x = [\n${row}\n];`)).toMatchObject([{ line: 1, digest: hex }]);
  });

  it("sees a name on the line above its value, in quotes of any kind, and in a listing", () => {
    expect(rowsIn(`  "${PLAN}":\n  "${hex}",`)).toMatchObject([{ line: 0 }]);
    for (const text of [`'${PLAN}': '${hex}'`, `${PLAN}=${hex}`, `key: ${hex}`, `token => "${hex.toUpperCase()}"`])
      expect(rowsIn(text), text).toHaveLength(1);
  });

  it("leaves alone what the scan leaves alone", () => {
    for (const text of [
      pair("examples/studio.arch"),
      pair("accessibility"), // the rule's own exceptions
      pair("keyboard"),
      pair(PLAN, "", hex.slice(1)), // 63 digits: not a digest
      `${hex}  ${PLAN}`, // sha256sum's order
      `- \`${PLAN}\`: \`${hex}\``, // the rule reads no backtick after the name
      `["${PLAN}", "studio", "${hex}"]`,
      "const access = true;",
    ])
      expect(rowsIn(text), text).toEqual([]);
  });

  it("reads a large table once: 20,000 rows, each named by its own line", () => {
    const rows = rowsIn(Array.from({ length: 20_000 }, (_, i) => pair(`${"access"}-${i}`)).join("\n"));
    expect(rows).toHaveLength(20_000);
    expect(rows.at(-1)).toMatchObject({ line: 19_999, name: `${"access"}-19999` });
  });
});

describe("addedBlocks", () => {
  it("keeps the added lines with their numbers; a line that looks like a header stays content", () => {
    const patch = [
      "\0abc",
      "",
      "diff --git a/x.ts b/x.ts",
      "--- a/x.ts",
      "+++ b/x.ts",
      "@@ -3,1 +3,2 @@ f",
      "--- gone",
      "+++ b/not-a-file.ts",
      "+two",
      "@@ -9,2 +10,0 @@",
      "-a",
      "-b",
      "--- a/y.ts",
      "+++ /dev/null",
      "@@ -1 +0,0 @@",
      "-a",
    ].join("\n");
    expect(addedBlocks(patch)).toEqual([{ commit: "abc", file: "x.ts", start: 3, text: "++ b/not-a-file.ts\ntwo" }]);
  });
});

describe("branchDigestRows", () => {
  const repo = async (
    fn: (r: { dir: string; git: (...a: string[]) => string; write: (f: string, t: string) => void }) => void,
  ) =>
    withTmpDir((dir) => {
      const git = (...args: string[]) =>
        execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", ...args], {
          cwd: dir,
          encoding: "utf8",
          stdio: "pipe",
        }).trim();
      const write = (f: string, text: string) => {
        mkdirSync(dirname(join(dir, f)), { recursive: true });
        writeFileSync(join(dir, f), text);
      };
      git("init", "-q", "-b", "main");
      write(".gitleaks.toml", TOML);
      // On main already: not this branch's line, however many it adds beside it.
      write("test/tables/old.ts", `${pair(PLAN)}\n`);
      git("add", "-A");
      git("commit", "-q", "-m", "base");
      git("switch", "-q", "-c", "mine");
      fn({ dir, git, write });
    });
  const find = (dir: string): Row[] => branchDigestRows(dir, "main");

  it("names the three real rows where they were, untracked, staged and committed", async () => {
    await repo(({ dir, git, write }) => {
      for (const [file, row] of REAL) write(file, `// table\n${row}\n`);
      const want = REAL.map(([file]) => ({ file, line: 2, digest: hex })).sort((a, b) => (a.file < b.file ? -1 : 1));
      const sorted = () => find(dir).sort((a, b) => (a.file < b.file ? -1 : 1));
      expect(sorted()).toMatchObject(want);
      git("add", "-A");
      expect(sorted()).toMatchObject(want);
      git("commit", "-q", "-m", "rows");
      const commit = git("rev-parse", "HEAD");
      expect(sorted()).toMatchObject(
        want.map((w) => ({ ...w, commit, fingerprint: `${commit}:${w.file}:generic-api-key:2` })),
      );
      // The scan reads every commit, so taking the rows out again does not silence it; a fingerprint does.
      for (const [file] of REAL) write(file, "// table\n");
      git("commit", "-q", "-a", "-m", "no rows");
      expect(find(dir)).toHaveLength(3);
      write(
        ".gitleaksignore",
        `# why\n${find(dir)
          .map((r) => r.fingerprint)
          .join("\n")}\n`,
      );
      expect(find(dir)).toEqual([]);
    });
  }, 30_000);

  it("reports an untracked draft list and a new row beside an old one; the standard row in test/ passes", async () => {
    await repo(({ dir, write }) => {
      write("drafts/moved pins.md", `# moved\n\n${PLAN}: ${hex}\n`);
      write("test/tables/old.ts", `${pair(PLAN)}\n${pair(`eval/goldens/${PLAN}`)}\n`);
      write("test/a-law.test.ts", `${pair(`examples/${PLAN}`)}\r\n${pair(PLAN).replace(",\n", "\n")}\n`);
      expect(find(dir)).toMatchObject([
        { file: "test/tables/old.ts", line: 2, name: `eval/goldens/${PLAN}`, standard: true },
        { file: "drafts/moved pins.md", line: 3 },
      ]);
    });
  }, 30_000);

  it("leaves the commits of a merged branch to that branch, and reads the branch's own around it", async () => {
    await repo(({ dir, git, write }) => {
      git("switch", "-q", "-c", "theirs");
      write("test/tables/theirs.ts", `${pair(PLAN)}\n`);
      git("add", "-A");
      git("commit", "-q", "-m", "theirs");
      git("switch", "-q", "mine");
      write("test/tables/mine.ts", `${pair(PLAN)}\n`);
      git("add", "-A");
      git("commit", "-q", "-m", "mine");
      git("merge", "-q", "--no-edit", "theirs");
      expect(find(dir).map((r) => r.file)).toEqual(["test/tables/mine.ts"]);
    });
  }, 30_000);

  it("exempts nothing when `.gitleaks.toml` cannot be read", async () => {
    expect(exemption("")("test/a.ts", `\n${pair(PLAN)}`)).toBe(false);
    expect(exemption(TOML)("test/a.ts", `\n${pair(PLAN)}`)).toBe(true);
    await repo(({ dir, write }) => {
      write("test/a.ts", `${pair(PLAN)}\n`);
      expect(find(dir)).toEqual([]);
      rmSync(join(dir, ".gitleaks.toml"));
      expect(find(dir)).toHaveLength(1);
    });
  }, 30_000);
});

describe("digestRowReport", () => {
  const row = (over: Partial<Row>): Row => ({ file: "test/tables/a.ts", line: 7, name: PLAN, digest: hex, ...over });

  it("says file, line and what to write, and the form it gives is one the scan lets through", () => {
    const text = digestRowReport([row({ standard: true })]) as string;
    expect(text).toContain("test/tables/a.ts:7");
    expect(text).not.toContain(hex.slice(0, 8));
    const form = /`(\[".*?\],)`/.exec(text)![1]!.replace("<64 lowercase hex>", hex);
    expect(exemption(TOML)("test/a.ts", `\n  ${form}`)).toBe(true);
    expect(text).not.toContain("fingerprint above");
  });

  it("gives a committed line's fingerprint, and a name with no passing form its own advice", () => {
    const fingerprint = `${"c".repeat(40)}:test/tables/a.ts:generic-api-key:7`;
    expect(digestRowReport([row({ commit: "c".repeat(40), fingerprint })])).toContain(fingerprint);
    expect(digestRowReport([row({ name: "keystone.arch" })])).toContain("no form that passes");
    expect(digestRowReport([])).toBeUndefined();
  });

  it("says first to delete what is no digest, and gives a new name or a fingerprint for a digest only", () => {
    const fingerprint = `${"c".repeat(40)}:test/tables/a.ts:generic-api-key:7`;
    const rows = [
      row({ standard: true }),
      row({ name: "keystone.arch" }),
      row({ commit: "c".repeat(40), fingerprint }),
    ];
    for (const some of [rows, ...rows.map((r) => [r])]) {
      const text = digestRowReport(some) as string;
      expect(text.split("\n")[0]).toBe(
        "check:quick: If it is not the digest of a public artifact, do not commit it: delete it. " +
          "One already pushed must be revoked and issued again.",
      );
      const ways = text.split("\n").filter((l) => /put the row|another name|\.gitleaksignore/.test(l));
      expect(ways).toHaveLength(some.length);
      for (const way of ways) expect(way).toMatch(/For a digest /);
      expect(text).not.toContain("will report");
    }
  });

  it("stays short for thousands of rows and a very long name", () => {
    const many = digestRowReport(Array.from({ length: 5000 }, () => row({ name: "x".repeat(60_000), standard: true })));
    expect(many).toContain("… and 4980 more");
    expect((many as string).length).toBeLessThan(5000);
  });
});
