/** A storey problem of the Python package's `archlang.compile()` gives the Python spelling beside the CLI's. */

import { afterEach, describe, expect, it } from "vitest";
import { type CliIo, fromPythonCompile, nodeIo } from "../src/cli/io.js";
import { runArch } from "./helpers/cli.js";

const ENTRY = "ARCHLANG_PYTHON_ENTRY";
const room = (id: string) => `room id=${id} at (0,0) size 5000x4000`;
const ONE = `plan "One" { units mm ${room("a")} }`;
const storeys = (...at: number[]) =>
  `plan "Many" { units mm\n${at.map((n) => `level ${n} "L${n}" { ${room(`r${n + 9}`)} }`).join("\n")}\n}`;

const before = process.env[ENTRY];
afterEach(() => {
  if (before === undefined) delete process.env[ENTRY];
  else process.env[ENTRY] = before;
});

/** One run, as the package starts it (`python`) or as a user of the command line does. */
function run(python: boolean, source: string, ...more: string[]) {
  if (python) process.env[ENTRY] = "1";
  else delete process.env[ENTRY];
  return runArch(["compile", "-", "-o", "-", ...more], { input: source });
}

const USAGE =
  "usage: archlang compile <file.arch|-> [flags]   (try `archlang compile --help`)\n" +
  "usage in Python: archlang.compile(source, *, level=None, timeout=None)\n";

describe("archlang.compile() gets Python words, beside the command line's", () => {
  it.each([
    [
      "no level",
      storeys(2, 5),
      [],
      "this plan has 2 levels (2, 5), and one SVG holds one storey — name the one to draw: `level=2` in Python, `--level 2` on the command line",
    ],
    [
      "a level it lacks",
      storeys(1, 2),
      ["--level=7"],
      "unknown level 7 (plan has 1, 2) — name one of them: `level=1` in Python, `--level 1` on the command line",
    ],
    [
      "a negative level",
      storeys(1, 2),
      ["--level=-3"],
      "unknown level -3 (plan has 1, 2) — name one of them: `level=1` in Python, `--level 1` on the command line",
    ],
    [
      "a plan of one storey",
      ONE,
      ["--level=0"],
      "level 0 was asked for (`level=0` in Python, `--level 0` on the command line), but this plan declares no `level` blocks (it is single-storey) — leave it out",
    ],
  ])("%s", async (_name, source, more, message) => {
    const r = await run(true, source, ...more);
    expect(r).toEqual({ status: 3, stdout: "", stderr: `error: ${message}\n${USAGE}` });
  });

  // `archlang compile - -o - < house.arch > out.svg` of the package's command in a CI step is the same run.
  it("the level it offers draws, in the spelling of either", async () => {
    const refused = await run(true, storeys(-1, 4));
    const python = /`level=(-?\d+)` in Python/.exec(refused.stderr)?.[1];
    const typed = /`(--level) (-?\d+)` on the command line/.exec(refused.stderr)?.slice(1) ?? [];
    for (const more of [[`--level=${python}`], typed]) {
      const r = await run(true, storeys(-1, 4), ...more);
      expect([r.status, r.stdout.startsWith("<svg")], more.join(" ")).toEqual([0, true]);
    }
  });

  it("a long list of storeys is cut", async () => {
    const r = await run(true, storeys(...Array.from({ length: 30 }, (_, i) => i + 1)));
    expect(r.stderr).toContain("19, 20, … (+10 more)");
  });

  it("a mistake in the plan reads the same, and so does a drawing", async () => {
    for (const source of ['plan "Bad" { room at (0,0) size 5x }', ONE]) {
      expect(await run(true, source)).toEqual(await run(false, source));
    }
  });
});

describe("the command line keeps its own words", () => {
  const CLI = {
    none: "error: `-o -` streams a single drawing, but this plan has 2 levels (1, 2) and renders one file per level — add `--level <n>` to stream one storey, or give `-o <file>` to write <stem>.L<level> files\nusage: archlang compile",
    seven: "error: unknown --level 7 (plan has 1, 2)\nusage: archlang compile",
  };

  it("without the package", async () => {
    expect((await run(false, storeys(1, 2))).stderr).toContain(CLI.none);
    expect((await run(false, storeys(1, 2), "--level=7")).stderr).toContain(CLI.seven);
  });

  it("through the package's `archlang` command, which sets the same variable", async () => {
    expect((await run(true, storeys(1, 2), "--level", "7")).stderr).toContain(CLI.seven);
    expect((await run(true, storeys(1, 2), "--annotate")).stderr).toContain(CLI.none);
  });

  it("on a terminal, whatever the arguments", () => {
    const argv = ["compile", "-", "-o", "-"];
    const io = (terminal?: boolean) => ({ env: { [ENTRY]: "1" }, terminal }) as unknown as CliIo;
    expect(fromPythonCompile(argv, io())).toBe(true);
    expect(fromPythonCompile(argv, io(true))).toBe(false);
  });

  it("the real process is a terminal when either output is one", () => {
    const streams = [process.stdout, process.stderr] as const;
    const had = streams.map((s) => Object.getOwnPropertyDescriptor(s, "isTTY"));
    try {
      for (const [out, err] of [
        [true, true],
        [true, undefined],
        [undefined, true],
        [undefined, undefined],
      ]) {
        for (const [i, value] of [out, err].entries())
          Object.defineProperty(streams[i]!, "isTTY", { value, configurable: true, writable: true });
        expect(nodeIo().terminal, `stdout ${out}, stderr ${err}`).toBe(out === true || err === true);
      }
    } finally {
      for (const [i, s] of streams.entries()) {
        const d = had[i];
        if (d) Object.defineProperty(s, "isTTY", d);
        else delete (s as { isTTY?: boolean }).isTTY;
      }
    }
  });
});
