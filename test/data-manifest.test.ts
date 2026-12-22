/**
 * Every data directory under `test/` is listed in `test/DATA.md`, and every listed one exists. A data
 * directory is a direct child of `test/` other than the support-code folders `helpers/` and `setup/`
 * (dot-folders and `node_modules` are not counted). A row's README cell links the folder's README when it
 * has one, and each listed reader exists and names the folder.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(__dirname, "..");
const TEST = join(ROOT, "test");
const CODE_DIRS = new Set(["helpers", "setup"]);

/** The data directories on disk. */
function dataDirs(): string[] {
  return readdirSync(TEST, { withFileTypes: true })
    .filter((e) => e.isDirectory() && !e.name.startsWith(".") && e.name !== "node_modules" && !CODE_DIRS.has(e.name))
    .map((e) => e.name)
    .sort();
}

interface Row {
  dir: string;
  readme: string;
  readers: string[];
}

/** The rows of the table in DATA.md: `| \`dir/\` | purpose | readme | readers |`. */
function parseRows(md: string): Row[] {
  const rows: Row[] = [];
  for (const line of md.split(/\r?\n/)) {
    const cells = line.split("|").map((c) => c.trim());
    const m = /^`([^`/]+)\/`$/.exec(cells[1] ?? "");
    if (!m || cells.length < 6) continue;
    rows.push({
      dir: m[1] ?? "",
      readme: cells[3] ?? "",
      readers: [...(cells[4] ?? "").matchAll(/`([^`]+)`/g)].map((r) => r[1] ?? ""),
    });
  }
  return rows;
}

/** True when a line that is not a comment holds the folder as a path part: `/dir/`, `/dir"`, `"dir"` (also
 *  single quotes and backticks), so a bare word or a longer name does not count. */
function namesInCode(text: string, dir: string): boolean {
  const esc = dir.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|[/"'\`])${esc}(?:[/"'\`])`);
  return text.split(/\r?\n/).some((l) => !/^\s*(\*|\/\/|\/\*)/.test(l) && re.test(l));
}

const readerPath = (r: string) => (/^(scripts|packages|\.github)\//.test(r) ? join(ROOT, r) : join(TEST, r));

describe("test/DATA.md lists every data directory", () => {
  const rows = parseRows(readFileSync(join(TEST, "DATA.md"), "utf8"));
  const listed = rows.map((r) => r.dir);

  it("the table is parsed", () => {
    expect(rows.length).toBeGreaterThan(10);
    expect(new Set(listed).size).toBe(listed.length);
  });

  it("no data directory is missing from the table, and no listed one is gone", () => {
    const onDisk = dataDirs();
    expect(
      onDisk.filter((d) => !listed.includes(d)),
      "on disk, not in DATA.md",
    ).toEqual([]);
    expect(
      listed.filter((d) => !onDisk.includes(d)),
      "in DATA.md, not on disk",
    ).toEqual([]);
  });

  it("the README cell links the folder's README exactly when it has one", () => {
    for (const r of rows) {
      const has = existsSync(join(TEST, r.dir, "README.md"));
      expect(r.readme.includes(`(${r.dir}/README.md)`), `${r.dir}: README cell`).toBe(has);
      if (!has) expect(r.readme, `${r.dir}: README cell`).toBe("—");
    }
  });

  it("each reader exists and names the folder in a line of code", () => {
    for (const r of rows) {
      expect(r.readers.length, `${r.dir}: readers`).toBeGreaterThan(0);
      for (const rd of r.readers) {
        const p = readerPath(rd);
        expect(existsSync(p), `${r.dir}: reader ${rd} exists`).toBe(true);
        if (r.dir === "__snapshots__") {
          expect(existsSync(join(TEST, r.dir, `${rd}.snap`)), `${r.dir}: ${rd} owns a .snap`).toBe(true);
          continue;
        }
        expect(namesInCode(readFileSync(p, "utf8"), r.dir), `${r.dir}: ${rd} names it in code`).toBe(true);
      }
    }
  });

  it("the path matcher accepts a path and refuses a comment or a substring", () => {
    expect(namesInCode('const d = join(__dirname, "keep-corpus");', "keep-corpus")).toBe(true);
    expect(namesInCode('readFileSync("test/keep-corpus/a.arch")', "keep-corpus")).toBe(true);
    expect(namesInCode('import x from "./tables/y.js";', "tables")).toBe(true);
    expect(namesInCode("// reads test/keep-corpus/a.arch", "keep-corpus")).toBe(false);
    expect(namesInCode(" * the keep-corpus plans", "keep-corpus")).toBe(false);
    expect(namesInCode("const keepCorpusPlans = 1; // my-fixtures-x", "fixtures")).toBe(false);
  });
});
