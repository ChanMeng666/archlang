/** FLAG_KEYS — no drift vs the manifest; help renderers (pure); CLI — help & version; CLI — unknown command / unknown flag; CLI — `-o -` conflicts with --json. */

import { existsSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { buildManifest } from "../src/index.js";
import { FLAG_KEYS, HELP_FLAGS } from "../src/cli/io.js";
import { findCommand, renderCommandHelp, renderTopHelp, usageLine } from "../src/cli/help.js";
import { runArch } from "./helpers/cli.js";

/**
 * Help, `--version`, and flag strictness — the discoverability contract.
 *
 * `archlang compile --help` once printed no help at all: `--help` fell through the
 * parser's if/else chain into the positional bucket and was read as a filename. The same
 * fall-through silently accepted `--jsn` as an input file. Both are now usage errors, and
 * help is rendered from the manifest — which the drift guards below pin to the parse table.
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

const VALID = 'plan "S" { units mm room at (0,0) size 4000x3000 label "R" door at (0,1500) width 900 }';

describe("FLAG_KEYS — no drift vs the manifest", () => {
  const m = buildManifest("9.9.9");
  const manifestFlags = [...m.commands.flatMap((c) => c.flags), ...m.globalFlags];

  it("has a parse-table entry for every flag (and alias) the manifest documents", () => {
    for (const f of manifestFlags) {
      for (const name of f.alias ? [f.flag, f.alias] : [f.flag]) {
        expect(
          FLAG_KEYS[name],
          `manifest flag "${name}" has no FLAG_KEYS entry — the CLI would reject it`,
        ).toBeDefined();
      }
    }
  });

  it("documents every parse-table entry in the manifest", () => {
    const documented = new Set(manifestFlags.flatMap((f) => (f.alias ? [f.flag, f.alias] : [f.flag])));
    for (const name of Object.keys(FLAG_KEYS)) {
      expect(documented.has(name), `FLAG_KEYS has "${name}" but no manifest command declares it`).toBe(true);
    }
  });

  it("agrees with the manifest on which flags take a value", () => {
    for (const f of manifestFlags) {
      for (const name of f.alias ? [f.flag, f.alias] : [f.flag]) {
        const takesValue = FLAG_KEYS[name]!.kind !== "boolean";
        expect(takesValue, `"${name}": manifest arg=${f.arg ?? "none"} but FLAG_KEYS kind says otherwise`).toBe(
          f.arg !== undefined,
        );
      }
    }
  });

  it("maps an alias to the same Args field as its long flag", () => {
    for (const f of manifestFlags) {
      if (!f.alias) continue;
      expect(FLAG_KEYS[f.alias]!.key, `alias ${f.alias} must fill the same field as ${f.flag}`).toBe(
        FLAG_KEYS[f.flag]!.key,
      );
    }
  });

  it("checks every perCommand override against the command that owns it", () => {
    let overrides = 0;
    for (const [name, spec] of Object.entries(FLAG_KEYS)) {
      for (const [command, over] of Object.entries(spec.perCommand ?? {})) {
        overrides++;
        const cmd = m.commands.find((c) => c.name === command);
        expect(cmd, `perCommand "${name}" names an unknown command "${command}"`).toBeDefined();
        const flag = cmd!.flags.find((f) => f.flag === name || f.alias === name);
        expect(flag, `${command} does not declare "${name}" but FLAG_KEYS overrides it there`).toBeDefined();
        expect(over.kind !== "boolean", `"${name}" on ${command}: arg=${flag!.arg ?? "none"} vs override kind`).toBe(
          flag!.arg !== undefined,
        );
        expect(over.key, `the override must fill a different field than the default`).not.toBe(spec.key);
      }
    }
    expect(overrides).toBeGreaterThan(0);
  });

  it("keeps --help/-h out of the value-taking table (they short-circuit in parseArgs)", () => {
    for (const h of HELP_FLAGS) expect(FLAG_KEYS[h]).toBeUndefined();
  });
});

describe("help renderers (pure)", () => {
  const m = buildManifest("0.0.0");

  it("renderTopHelp lists every command and the CLI-wide contract", () => {
    const out = renderTopHelp(m);
    for (const c of m.commands) expect(out).toContain(c.name);
    expect(out).toContain("--version");
    expect(out).toContain("--json");
    expect(out).toContain("stdin");
    expect(out).toContain("Exit codes:");
    expect(out).toContain("svg");
  });

  it("renderCommandHelp renders usage, flags, examples and exit codes", () => {
    const compile = findCommand(m, "compile");
    expect(compile).not.toBeNull();
    const out = renderCommandHelp(m, compile!);
    expect(out).toContain("Usage:");
    expect(out).toContain(usageLine(compile!));
    expect(out).toContain("--from-json");
    expect(out).toContain("--help");
    expect(out).toContain("Examples:");
    expect(out).toContain(compile!.examples[0]!.cmd);
    expect(out).toContain("Exit codes:");
    // A flag another command owns must NOT appear in compile's help.
    expect(out).not.toContain("--brief");
  });

  it("resolves aliases (md ≡ markdown, manifest ≡ capabilities)", () => {
    expect(findCommand(m, "markdown")?.name).toBe("md");
    expect(findCommand(m, "capabilities")?.name).toBe("manifest");
    expect(findCommand(m, "nope")).toBeNull();
  });

  it("synthesizes a usage line with the command's input operand", () => {
    expect(usageLine(findCommand(m, "describe")!)).toBe("archlang describe <file.arch|-> [flags]");
    expect(usageLine(findCommand(m, "spec")!)).toBe("archlang spec [flags]");
  });
});

describe("CLI — help & version", () => {
  it.each(["fmt", "repair", "fix", "finish"])("%s explains the encoding warning on streamed source", async (verb) => {
    const r = await run([verb, "--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout.split(/\s+/).join(" ")).toContain("Invalid UTF-8 produces a warning on stderr");
  });

  it("`compile --help` prints help, exit 0 (it used to read --help as a filename)", async () => {
    const r = await run(["compile", "--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Usage");
    expect(r.stdout).toContain("archlang compile");
    expect(r.stdout).toContain("$ archlang compile"); // an example line
  }, 30000);

  it("`help lint` ≡ `lint --help`", async () => {
    const a = await run(["help", "lint"]);
    const b = await run(["lint", "--help"]);
    expect(a.status).toBe(0);
    expect(b.status).toBe(0);
    expect(a.stdout).toBe(b.stdout);
    expect(a.stdout).toContain("--profile");
  }, 30000);

  it("`describe --help` works with NO input file (no 'missing input')", async () => {
    const r = await run(["describe", "--help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("archlang describe");
    expect(r.stderr).not.toContain("missing input");
  }, 30000);

  it("`--version` prints a semver on stdout, exit 0", async () => {
    const r = await run(["--version"]);
    expect(r.status).toBe(0);
    expect(r.stdout.trim()).toMatch(/^\d+\.\d+\.\d+/);
  }, 30000);

  it("bare `arch` is a usage error with help on stderr", async () => {
    const r = await run([]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("missing command");
    expect(r.stderr).toContain("Commands:");
    expect(r.stdout).toBe("");
  }, 30000);

  it("`archlang help` prints the top help on stdout, exit 0", async () => {
    const r = await run(["help"]);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("Commands:");
  }, 30000);
});

describe("CLI — unknown command / unknown flag", () => {
  it("suggests the nearest command for a typo'd verb", async () => {
    const r = await run(["comple", "x.arch"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("unknown command");
    expect(r.stderr).toContain("compile");
  }, 30000);

  it("rejects an unknown flag instead of reading it as a filename", async () => {
    const r = await run(["lint", "-", "--jsn"], VALID);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('unknown flag "--jsn"');
    expect(r.stderr).toContain("--json"); // did-you-mean
    expect(r.stderr).toContain("usage: archlang lint");
  }, 30000);

  it("rejects a real flag that this command does not take", async () => {
    const r = await run(["describe", "-", "--strict"], VALID);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('unknown flag "--strict"');
  }, 30000);

  it("still accepts the flags a command does declare", async () => {
    const r = await run(["lint", "-", "--json"], VALID);
    expect(r.status).toBe(0);
    expect(() => JSON.parse(r.stdout)).not.toThrow();
  }, 30000);
});

/**
 * `-o -` + `--json` — a flag COMBINATION `main` cannot catch (both tokens are declared),
 * so each render command rejects it itself. It used to be *silently* resolved in favour
 * of `--json`: the artifact was redirected to `defaultOut(...)`, so `compile - -o - --json`
 * wrote `./out.svg` in the caller's cwd and said nothing about it. Same doctrine as the
 * unknown-flag path above: exit 3 with the `usage:` echo, never a quiet reinterpretation.
 */
describe("CLI — `-o -` conflicts with --json", () => {
  /**
   * A throwaway directory holding the input. The old silent redirect derived its target
   * from the INPUT path (`defaultOut`), so every unasked-for artifact would land in here
   * — which makes "wrote a file nobody asked for" an assertion, not an eyeball.
   */
  function tmpWith(name: string, content: string): { dir: string; file: string } {
    const dir = mkdtempSync(join(tmpdir(), "arch-stdout-json-"));
    const file = join(dir, name);
    writeFileSync(file, content);
    return { dir, file };
  }

  it("`compile <file> -o - --json` is a usage error (exit 3) and writes no file", async () => {
    const { dir, file } = tmpWith("p.arch", VALID);
    const r = await run(["compile", file, "-o", "-", "--json"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("`-o -`");
    expect(r.stderr).toContain("--json");
    expect(r.stderr).toContain("usage: archlang compile");
    // Nothing on stdout (there is no envelope to parse) and no silent `p.svg`.
    expect(r.stdout).toBe("");
    expect(readdirSync(dir)).toEqual(["p.arch"]);
  }, 30000);

  it("`compile - -o - --json` (stdin) is the same usage error, not a quiet `out.svg`", async () => {
    const r = await run(["compile", "-", "-o", "-", "--json"], VALID);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("`-o -`");
    expect(r.stdout).toBe("");
    expect(existsSync(join(process.cwd(), "out.svg"))).toBe(false);
  }, 30000);

  it("`compile <file> -o -` without --json still streams SVG to stdout, exit 0", async () => {
    const { dir, file } = tmpWith("p.arch", VALID);
    const r = await run(["compile", file, "-o", "-"]);
    expect(r.status).toBe(0);
    expect(r.stdout.trimStart().startsWith("<svg")).toBe(true);
    expect(readdirSync(dir)).toEqual(["p.arch"]);
  }, 30000);

  it("`preview -o - --json` is rejected before any raster work", async () => {
    const { dir, file } = tmpWith("p.arch", VALID);
    const r = await run(["preview", file, "-o", "-", "--json"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("usage: archlang preview");
    expect(readdirSync(dir)).toEqual(["p.arch"]);
  }, 30000);

  it("`md -o - --json` is rejected", async () => {
    const { dir, file } = tmpWith("doc.md", "# Doc\n\n```arch\n" + VALID + "\n```\n");
    const r = await run(["md", file, "-o", "-", "--json"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("usage: archlang md");
    expect(readdirSync(dir)).toEqual(["doc.md"]);
  }, 30000);

  it("`batch -o -` is rejected outright: -o is a DIRECTORY, batch never streams", async () => {
    const { dir, file } = tmpWith("p.arch", VALID);
    const r = await run(["batch", file, "-o", "-", "--json"]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("DIRECTORY");
    expect(r.stderr).toContain("usage: archlang batch");
    // It used to drop the `-` and render alongside the input instead.
    expect(readdirSync(dir)).toEqual(["p.arch"]);
  }, 30000);
});
