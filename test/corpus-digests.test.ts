/**
 * The shared digest tables (`test/corpus-digests/`, card RM9.579): a digest several laws assert is written once.
 *
 * Three things would undo that without any law going red, so they are held here: a law that types a shared digest
 * out again, a row nothing reads any more, and two rows with no line between them, which git reports as a
 * conflict when two branches each move one.
 */

import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { digestTable } from "./helpers/digest-table.js";
import { REPO_ROOT } from "./helpers/corpus.js";

const DIR = "test/corpus-digests";
const read = (f: string): string => readFileSync(join(REPO_ROOT, f), "utf8");
const TABLE_FILES = readdirSync(join(REPO_ROOT, DIR)).map((f) => `${DIR}/${f}`);
/** Every other `.ts` file under `test/`: the laws, their helpers and their plan tables. */
const READERS = readdirSync(join(REPO_ROOT, "test"), { recursive: true, encoding: "utf8" })
  .map((f) => `test/${f.replaceAll("\\", "/")}`)
  .filter((f) => f.endsWith(".ts") && !f.startsWith(`${DIR}/`));

/** One row as the tables write it, after its indent. */
const ROW = /^\["([0-9a-f]{64})", ("[^"]+")\],$/;
interface Row {
  file: string;
  digest: string;
  /** The row's name in its quotes, as a reader writes it. */
  quoted: string;
}
const ROWS: Row[] = TABLE_FILES.flatMap((file) =>
  read(file)
    // A long name puts the two values on lines of their own: read such a row as one line.
    .replace(/\[\n\s+("[0-9a-f]{64}"),\n\s+("[^"]+"),\n\s+\],/g, "[$1, $2],")
    .split("\n")
    .flatMap((line) => {
      const m = ROW.exec(line.trim());
      return m ? [{ file, digest: m[1]!, quoted: m[2]! }] : [];
    }),
);

const literals = (text: string): string[] => [...text.matchAll(/"([0-9a-f]{64})"/g)].map((m) => m[1]!);

/**
 * Two plans whose output happens to equal another plan's (the first writes a turn through a `let`, the second a
 * roof's rise another way). They are not that plan: each may move alone, so each keeps its own digest.
 */
const OTHER_PLANS = [
  'test/block-stair-end-winders-byte-identity.test.ts: "quarter-turn winders 4 dir up"',
  'test/roof-edges-byte-identity.test.ts: "inline:legacy-polygon"',
];

describe("a digest several laws read is written once", () => {
  it("every digest of the tables is a row this file can read", () => {
    expect(ROWS.length).toBeGreaterThan(400);
    for (const file of TABLE_FILES) {
      expect(
        ROWS.filter((r) => r.file === file).map((r) => r.digest),
        file,
      ).toEqual(literals(read(file)));
    }
  });

  it("no other test file writes one of them out again", () => {
    const shared = new Map(ROWS.map((r) => [r.digest, r]));
    const again = READERS.flatMap((f) =>
      literals(read(f)).flatMap((d) => {
        const row = shared.get(d);
        return row ? [`${f}: ${row.quoted}`] : [];
      }),
    );
    expect(again.sort(), "a digest a shared table holds, written out again: name its row instead").toEqual(OTHER_PLANS);
  });

  it("every row is named by at least two test files", () => {
    const readers = new Map<string, number>();
    for (const text of READERS.map(read).filter((t) => t.includes("corpus-digests/"))) {
      const quoted = new Set([...text.matchAll(/"[^"\n]+"/g)].map((m) => m[0]));
      for (const q of quoted) readers.set(q, (readers.get(q) ?? 0) + 1);
    }
    const lonely = ROWS.filter((r) => (readers.get(r.quoted) ?? 0) < 2).map((r) => `${r.file}: ${r.quoted}`);
    expect(lonely).toEqual([]);
  });

  it("a blank line stands between any two rows, so branches that move two of them merge", () => {
    for (const file of [...TABLE_FILES, "test/byte-identity-baseline.ts"]) {
      const blocks = read(file)
        .split(/\n\s*\n/)
        .map((b) => literals(b).length);
      expect(Math.max(...blocks), file).toBe(1);
    }
  });
});

describe("digestTable", () => {
  const A = "a".repeat(64);
  const B = "b".repeat(64);
  const table = digestTable("T", [
    [A, "one"],
    [B, "two"],
  ]);

  it("gives the rows a law names, in the law's order, beside the law's own", () => {
    expect(table.rows(["two", ["mine", A], "one"])).toEqual([
      ["two", B],
      ["mine", A],
      ["one", A],
    ]);
    expect(table.digestFirst(["one"])).toEqual([[A, "one"]]);
    expect(table.of("two")).toBe(B);
    expect(table.names).toEqual(["one", "two"]);
  });

  it("refuses a name it does not hold, a name twice and a value that is no digest", () => {
    expect(() => table.of("three")).toThrow('T: no row is called "three"');
    expect(() => table.rows(["one", "three"])).toThrow('T: no row is called "three"');
    expect(() =>
      digestTable("T", [
        [A, "one"],
        [B, "one"],
      ]),
    ).toThrow('T: two rows are called "one"');
    expect(() => digestTable("T", [["abc", "one"]])).toThrow('T: the row "one" holds no SHA-256 digest');
  });
});
