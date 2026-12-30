/**
 * The shared digest tables (`test/corpus-digests/`, card RM9.579): a digest several laws assert is written once.
 *
 * Three things would undo that without any law going red, so they are held here: a law that types a shared digest
 * out again, a row nothing reads any more, and two rows with no line between them, which git reports as a
 * conflict when two branches each move one.
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { basename, join } from "node:path";
import { describe, expect, it } from "vitest";
import { expectByteRows } from "./helpers/byte-rows.js";
import { digestTable } from "./helpers/digest-table.js";
import { REPO_ROOT } from "./helpers/corpus.js";

const DIR = "test/corpus-digests";
const read = (f: string): string => readFileSync(join(REPO_ROOT, f), "utf8");
const TABLE_FILES = readdirSync(join(REPO_ROOT, DIR)).map((f) => `${DIR}/${f}`);
/** Every other code or JSON file of the core's and the packages' tests: laws, helpers, plan tables, recorded pins. */
const READERS = ["test", ...readdirSync(join(REPO_ROOT, "packages")).map((p) => `packages/${p}/test`)]
  .filter((root) => existsSync(join(REPO_ROOT, root)))
  .flatMap((root) =>
    readdirSync(join(REPO_ROOT, root), { recursive: true, encoding: "utf8" }).map(
      (f) => `${root}/${f.replaceAll("\\", "/")}`,
    ),
  )
  .filter((f) => /\.(?:[cm]?[jt]s|tsx|json)$/.test(f) && !f.includes("/node_modules/") && !f.startsWith(`${DIR}/`));

/** `text` without its comments, line or block; a comment mark inside a string is no comment. */
const uncommented = (text: string): string =>
  text.replace(
    /("(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|`(?:[^`\\]|\\[\s\S])*`)|\/\/.*|\/\*[\s\S]*?\*\//g,
    (_, quoted?: string) => quoted ?? "",
  );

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
function rowsRead(source: string): Set<string> {
  const text = uncommented(source);
  const out = new Set<string>();
  const imports = [...text.matchAll(/^import \{([^}]*)\} from "[./]+\/corpus-digests\/[\w-]+\.js";/gm)];
  for (const table of imports.flatMap((m) => m[1]!.split(",").map((s) => s.trim())).filter(Boolean)) {
    for (const m of text.matchAll(new RegExp(`\\b${table}\\.of\\(\\s*("[^"\\n]+")`, "g"))) out.add(`${table} ${m[1]}`);
    for (const list of text.matchAll(new RegExp(`\\b${table}\\.(?:rows|digestFirst)\\(`, "g"))) {
      let depth = 0;
      for (const m of text.slice(list.index + list[0].length).matchAll(/"[^"\n]*"|[[\]]/g)) {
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

/** The digests a file's code or data holds, in whatever quotes; one named in a comment is history. */
const digestsIn = (text: string): string[] =>
  /[0-9a-f]{64}/.test(text) ? [...uncommented(text).matchAll(/\b[0-9a-f]{64}\b/g)].map((m) => m[0]) : [];

// Discover private tables during the existing scan for copies of shared pins. The note covers the
// whole file, including secondary tables such as EDITS.
const READER_PINS = READERS.map((file) => {
  const text = read(file);
  const privateTable = /^[ \t]*\/\/ Keep a blank line between digest rows /m.test(text);
  return { file, digests: digestsIn(text), privateTable };
});

function mostDigestsInBlock(text: string): number {
  let most = 0;
  for (const block of text.split(/\n\s*\n/)) most = Math.max(most, digestsIn(block).length);
  return most;
}

/**
 * Two plans whose output happens to equal another plan's (the first writes a turn through a `let`, the second a
 * roof's rise another way). They are not that plan: each may move alone, so each keeps its own digest.
 */
const OTHER_PLANS = [
  'test/block-stair-end-winders-byte-identity.test.ts: "quarter-turn winders 4 dir up"',
  'test/roof-edges-byte-identity.test.ts: "inline:legacy-polygon"',
];

/** A sample's import of a table, joined so that this file does not read as a law that has one. */
const FROM_TABLE = `from "./${basename(DIR)}/x.js";`;

describe("a digest several laws read is written once", () => {
  it("every digest of the tables is a row this file can read", () => {
    expect(ROWS.length).toBeGreaterThan(400);
    for (const file of TABLE_FILES) {
      expect(
        ROWS.filter((r) => r.file === file).map((r) => r.digest),
        file,
      ).toEqual(digestsIn(read(file)));
    }
  });

  it("no other test file writes one of them out again", () => {
    const shared = new Map(ROWS.map((r) => [r.digest, r]));
    const again = READER_PINS.flatMap(({ file, digests }) =>
      digests.flatMap((d) => {
        const row = shared.get(d);
        return row ? [`${file}: ${row.quoted}`] : [];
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
      `import { A, B } ${FROM_TABLE}\nimport { C } from "./other.js";\n` +
      'const X = A.rows([\n  "one[0]", // "no"\n  ["mine", A.of("two")],\n  ["own", "hex"],\n]);\n' +
      'const Y = [B.of("three"), C.of("four"), "five"];\n';
    expect([...rowsRead(text)].sort()).toEqual(['A "one[0]"', 'A "two"', 'B "three"']);
  });

  it("a comment neither reads a row nor writes a digest; any quotes, and JSON, write one", () => {
    const [a, b, c, d, e] = ["a", "b", "c", "d", "e"].map((x) => x.repeat(64));
    const read =
      `import { A } ${FROM_TABLE}\n// A.of("line")\n/* A.of("block")\n * A.rows(["star"]) */\n` +
      'const X = A.rows([/* "aside", */ "one", // "two"\n]);\nconst U = "https://x.y/"; A.of("three");\n';
    expect([...rowsRead(read)].sort()).toEqual(['A "one"', 'A "three"']);
    const written = `// ${a}\n/* "${b}" */ const x = ["${c}", '${d}', \`p ${e}\`]; // was ${a}\n`;
    expect(digestsIn(written)).toEqual([c, d, e]);
    expect(digestsIn(`{ "plan": "${a}" }`)).toEqual([a]);
  });

  it("a blank line stands between any two rows, so branches that move two of them merge", () => {
    const privateFiles = READER_PINS.filter((r) => r.privateTable).map((r) => r.file);
    expect(privateFiles.length).toBeGreaterThanOrEqual(9);
    for (const file of [...TABLE_FILES, "test/byte-identity-baseline.ts", ...privateFiles]) {
      expect(mostDigestsInBlock(read(file)), file).toBe(1);
    }
  });

  it("a lost separator fails even for equal private pins with a history note between them", () => {
    const digest = "a".repeat(64);
    const first = `  ["first", "${digest}"],`;
    const second = `  // was ${digest}\n  [\n    "${digest}",\n    "second",\n  ],`;
    expect(mostDigestsInBlock(`${first}\n${second}`)).toBe(2);
    expect(mostDigestsInBlock(`${first}\r\n\r\n${second}`)).toBe(1);
  });
});

describe("digestTable", () => {
  const A = "a".repeat(64);
  const B = "b".repeat(64);
  const table = digestTable("T", [
    [A, "one"],
    [B, "two"],
  ]);

  it("reports all changed rows in order, with both values, and omits matches", () => {
    const rows = [
      ["one", A, B],
      ["same", B, B],
      ["楼上", B, A],
      ["one (steps)", 0, 1],
    ] as const;
    let message: string | undefined;
    try {
      expectByteRows(rows);
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      message = error.message;
    }
    expect(message).toBe(`one  old: ${A}  new: ${B}\n楼上  old: ${B}  new: ${A}\none (steps)  old: 0  new: 1`);
    expectByteRows([rows[1]]);
    expect(() => expectByteRows([])).toThrow("No byte rows to compare");
  });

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

  it("an alias keeps its own test name and takes only an earlier row's digest", () => {
    const twin = { alias: "twin", of: "file" };
    const paired = digestTable("T", [[A, "file"], twin, [B, "edited"]]);
    expect(paired.digestFirst(["file", "twin", "edited"])).toEqual([
      [A, "file"],
      [A, "twin"],
      [B, "edited"],
    ]);
    expect(() => digestTable("T", [twin])).toThrow('T: no row is called "file"');
    expect(() => digestTable("T", [[A, "file"], twin, twin])).toThrow('T: two rows are called "twin"');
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

  it("refuses a law that names no row: it would pass without a comparison", () => {
    expect(() => table.rows([])).toThrow("T: a law names no row");
    expect(() => table.digestFirst([])).toThrow("T: a law names no row");
  });
});
