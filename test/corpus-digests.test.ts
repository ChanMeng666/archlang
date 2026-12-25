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
  /** The table's exported name: `stair.ts` holds three. */
  table: string;
  digest: string;
  /** The row's name in its quotes, as a reader writes it. */
  quoted: string;
}
const ROWS: Row[] = TABLE_FILES.flatMap((file) => {
  let table = "";
  return (
    read(file)
      // A long name puts the two values on lines of their own: read such a row as one line.
      .replace(/\[\n\s+("[0-9a-f]{64}"),\n\s+("[^"]+"),\n\s+\],/g, "[$1, $2],")
      .split("\n")
      .flatMap((line) => {
        table = /^export const (\w+) = digestTable\(/.exec(line)?.[1] ?? table;
        const m = ROW.exec(line.trim());
        return m ? [{ file, table, digest: m[1]!, quoted: m[2]! }] : [];
      })
  );
});

/**
 * The rows a file reads, as `TABLE "name"`: `TABLE.of("name")` anywhere, and the bare names of a
 * `TABLE.rows([…])` or `TABLE.digestFirst([…])` list, for a table it imports. A name in a tuple is the law's own.
 */
function rowsRead(text: string): Set<string> {
  const out = new Set<string>();
  const imports = [...text.matchAll(/^import \{([^}]*)\} from "[./]+\/corpus-digests\/[\w-]+\.js";/gm)];
  for (const table of imports.flatMap((m) => m[1]!.split(",").map((s) => s.trim())).filter(Boolean)) {
    for (const m of text.matchAll(new RegExp(`\\b${table}\\.of\\(\\s*("[^"\\n]+")`, "g"))) out.add(`${table} ${m[1]}`);
    for (const list of text.matchAll(new RegExp(`\\b${table}\\.(?:rows|digestFirst)\\(`, "g"))) {
      let depth = 0;
      for (const m of text.slice(list.index + list[0].length).matchAll(/"[^"\n]*"|\/\/.*|[[\]]/g)) {
        if (m[0] === "[") depth++;
        else if (m[0] === "]") depth--;
        else if (depth === 1 && m[0].startsWith('"')) out.add(`${table} ${m[0]}`);
        if (depth === 0) break;
      }
    }
  }
  return out;
}

/** The rows fewer than two of `files` read, as `TABLE "name"`. */
function lonely(files: readonly string[]): string[] {
  const reads = files.map((f) => rowsRead(read(f)));
  return ROWS.map((r) => `${r.table} ${r.quoted}`).filter((row) => reads.filter((r) => r.has(row)).length < 2);
}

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

  it("every row is read, from its own table, by at least two test files", () => {
    expect(lonely(READERS)).toEqual([]);
  });

  it("the count can fail: without one reader of a table its rows are lonely, though other files name the plans", () => {
    const without = (...gone: string[]) => lonely(READERS.filter((f) => !gone.includes(f)));
    const ground = ["laneway-house", "studio", "gallery-l", "aquarium"].map(
      (n) => `GROUND_STOREY "examples/${n}.arch"`,
    );
    const [outdoor, roofVoid] = ["test/outdoor-byte-identity.test.ts", "test/roof-void-byte-identity.test.ts"] as const;
    expect(without(outdoor).sort()).toEqual([...ground].sort());
    expect(without(outdoor, roofVoid).sort()).toEqual([...ground].sort());
  });

  it("reads a row by its table, not by its name alone", () => {
    const text =
      'import { A, B } from "./corpus-digests/x.js";\nimport { C } from "./other.js";\n' +
      'const X = A.rows([\n  "one[0]", // "no"\n  ["mine", A.of("two")],\n  ["own", "hex"],\n]);\n' +
      'const Y = [B.of("three"), C.of("four"), "five"];\n';
    expect([...rowsRead(text)].sort()).toEqual(['A "one[0]"', 'A "two"', 'B "three"']);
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
