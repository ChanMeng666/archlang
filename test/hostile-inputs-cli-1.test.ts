/** hostile inputs — every CLI flag of the manifest over the table, part 1 of 8; every flag has a value or a reason. */
import { describe, expect, it } from "vitest";
import { buildManifest } from "../src/index.js";
import { hostileSuite } from "./helpers/hostile-suite.js";
import {
  BARREN,
  choicesOf,
  cliFruitful,
  cliPart,
  cliReaders,
  NOT_RUN,
  NOT_RUN_CHOICES,
  VALUES,
  WITH,
} from "./tables/hostile-cli.js";
import { noMoveLaw } from "./tables/hostile-subjects.js";

describe("the CLI manifest and the hostile-input table", () => {
  const manifest = buildManifest("0.0.0");
  const { readers, notRun, noValue } = cliReaders();
  const pairs = manifest.commands.flatMap((c) => c.flags.map((f) => `${c.name} ${f.flag}`));

  it("every flag with a free argument has a value to run with", () => {
    expect(noValue, "add a value in VALUES, or a reason in NOT_RUN (test/tables/hostile-cli.ts)").toEqual([]);
  });

  it("every (command, flag) of the manifest is run or left out with a reason", () => {
    const run = new Set(readers.map((r) => `${r.command} ${r.flag}`));
    const out = notRun.map((n) => n.pair);
    const unaccounted = pairs.filter(
      (p) => !run.has(p) && !out.some((o) => o === p || o === p.split(" ")[0] || o.startsWith(`${p}=`)),
    );
    expect(unaccounted).toEqual([]);
    for (const n of notRun) expect(n.why.length, n.pair).toBeGreaterThan(20);
  });

  it("the rows of the three tables name pairs the manifest has (a removed flag drops its row)", () => {
    const known = new Set([...pairs, ...manifest.commands.map((c) => c.name)]);
    const args = new Set(
      manifest.commands.flatMap((c) => c.flags.flatMap((f) => (f.arg ? [f.arg, `${f.flag} ${f.arg}`] : []))),
    );
    expect(Object.keys(NOT_RUN).filter((k) => !known.has(k))).toEqual([]);
    expect(Object.keys(WITH).filter((k) => !known.has(k))).toEqual([]);
    expect(Object.keys(NOT_RUN_CHOICES).filter((k) => !known.has(k.split("=")[0]!))).toEqual([]);
    expect(Object.keys(VALUES).filter((k) => !args.has(k))).toEqual([]);
  });

  it("the commands that read no plan are these seven: a command that starts to read one is run", () => {
    expect(notRun.filter((n) => n.why.endsWith("it reads no plan")).map((n) => n.pair)).toEqual([
      "manifest",
      "doctor",
      "spec",
      "context",
      "new",
      "import",
      "explain",
    ]);
  });

  it("most pairs are run: the reasons stay the exception", () => {
    expect(readers.length).toBeGreaterThan(190);
    expect(new Set(readers.map((r) => `${r.command} ${r.flag}`)).size).toBeGreaterThan(pairs.length * 0.7);
    expect(readers.filter((r) => r.readWith).length).toBeGreaterThanOrEqual(15);
  });

  it("a choice argument is read as its choices, a path is not", () => {
    expect(choicesOf("<svg|dxf|txt>")).toEqual(["svg", "dxf", "txt"]);
    expect(choicesOf("<circulation|headroom|woflv|floor-levels>[,…]")).toEqual([
      "circulation",
      "headroom",
      "woflv",
      "floor-levels",
    ]);
    expect(choicesOf("<symmetry|syntax[,…]>")).toEqual(["symmetry", "syntax"]);
    expect(choicesOf("<file|->")).toBeUndefined();
    expect(choicesOf("<n>")).toBeUndefined();
  });

  it("the eight parts cover every reader once", () => {
    const parts = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((p) => Object.keys(cliPart(p, 8).readers));
    expect(parts.sort()).toEqual(readers.map((r) => r.name).sort());
  });
});
// No floor on id fields here: an eighth of the flags can print no id at all. The API and MCP suites hold the floor.
const mine = cliPart(0, 8);
hostileSuite("hostile inputs: CLI flags, part 1 of 8", mine.readers, {
  noAcross: true,
  noMove: noMoveLaw,
  minIdFields: 0,
  withText: mine.withText,
  fruitful: cliFruitful,
  barren: BARREN,
});
