/** the flag matrix — every (command, flag) has an exercising test; import; batch; compile; md; preview; new; spec; fix and repair. */

import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { cmdImport } from "../src/cli/commands-import.js";
import { EXIT, nodeIo } from "../src/cli/io.js";
import { buildManifest, compile } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { EXERCISED } from "./tables/cli-flags-exercised.js";

/**
 * The CLI flag matrix: every (command, flag) of the manifest is named by a test that exercises it.
 *
 * `cli-help.test.ts` proves the parse table equals the manifest, so a flag is PARSED; nothing in
 * that proof shows the flag DOES anything. The pairs are derived from `buildManifest()` and never
 * retyped; `test/tables/cli-flags-exercised.ts` maps each to the test file that passes the flag
 * to the command, or to a `TODO: <reason>` row. The second half of this file closes the gaps the
 * 2026-11 test audit found (rows that name this file).
 */

const isAscii = (s: string): boolean => [...s].every((ch) => ch.charCodeAt(0) < 128);
/** How close (characters) the flag must stand after the command name for a call to count. */
const NEAR = 300;
/** Today's TODO count. Lower this as rows close; never raise it. */
const MAX_TODO = 67;
/** Source without block comments and whole-line `//` comments: prose naming a flag is not a run of it. */
const codeOnly = (text: string): string =>
  text
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .split("\n")
    .filter((l) => !l.trim().startsWith("//"))
    .join("\n");
/** Does the code quote the command and, within {@link NEAR} characters after it, the flag? */
function passesFlagToCommand(text: string, cmd: string, flag: string): boolean {
  const code = codeOnly(text);
  const flagRe = new RegExp(`(?<![\\w-])${flag}(?![\\w-])`);
  for (const m of code.matchAll(new RegExp(`["'\`]${cmd}["'\`\\s]`, "g")))
    if (flagRe.test(code.slice(m.index, m.index + NEAR))) return true;
  return false;
}
const SELF = "test/cli-flag-matrix.test.ts";
const manifest = buildManifest("0.0.0");
const PAIRS = manifest.commands.flatMap((c) =>
  c.flags.map((f) => ({ key: `${c.name} ${f.flag}`, cmd: c.name, flag: f.flag })),
);

describe("the flag matrix — every (command, flag) has an exercising test", () => {
  it("each manifest pair has a row (a new flag adds its row, or a TODO row with the reason)", () => {
    const missing = PAIRS.filter((p) => !(p.key in EXERCISED)).map((p) => p.key);
    expect(
      missing,
      `add a row naming the test that exercises \`${missing[0]}\`, or a TODO row with the reason (test/tables/cli-flags-exercised.ts); missing: ${missing.join(", ")}`,
    ).toEqual([]);
  });

  it("each row is a manifest pair (a removed flag drops its row)", () => {
    const known = new Set(PAIRS.map((p) => p.key));
    expect(Object.keys(EXERCISED).filter((k) => !known.has(k))).toEqual([]);
  });

  it("each row names an existing test file that mentions the command and the flag, or is a TODO with a reason", () => {
    const bad: string[] = [];
    for (const p of PAIRS) {
      const v = EXERCISED[p.key];
      if (v === undefined) continue;
      if (v.startsWith("TODO")) {
        if (!/^TODO: \S.{9,}/.test(v)) bad.push(`${p.key}: a TODO row needs "TODO: <reason>"`);
        continue;
      }
      if (!/^test\/[\w.-]+\.test\.ts$/.test(v) || !existsSync(v)) {
        bad.push(`${p.key}: "${v}" is not an existing test file`);
        continue;
      }
      if (!passesFlagToCommand(readFileSync(v, "utf8"), p.cmd, p.flag))
        bad.push(`${p.key}: ${v} never passes ${p.flag} to ${p.cmd} (both within ${NEAR} characters, on code lines)`);
    }
    expect(bad).toEqual([]);
  });

  it("the ratchet: the TODO count only goes down", () => {
    const todos = Object.values(EXERCISED).filter((v) => v.startsWith("TODO")).length;
    // Lower this as rows close; never raise it.
    expect(todos).toBeLessThanOrEqual(MAX_TODO);
  });

  it("the rows that name this file are the ones the tests below close", () => {
    const closed = Object.entries(EXERCISED)
      .filter(([, v]) => v === SELF)
      .map(([k]) => k);
    expect(closed.length).toBeGreaterThan(0);
    const src = readFileSync(SELF, "utf8");
    const claimed = new Set(
      [...src.matchAll(/closes: ([^"—]*)/g)].flatMap((m) => m[1]!.split(", ").map((s) => s.trim())),
    );
    for (const k of closed) expect(claimed.has(k), `${k} has no test in ${SELF}`).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// The gaps the audit found, closed in-process. Each `it` title lists the pairs it closes as
// `closes: <cmd> <flag>`; the test above checks every SELF row has one.
// ---------------------------------------------------------------------------

const dirs: string[] = [];
const tmp = (): string => {
  const d = mkdtempSync(join(tmpdir(), "arch-flags-"));
  dirs.push(d);
  return d;
};
afterAll(() => {
  for (const d of dirs) rmSync(d, { recursive: true, force: true });
});

const OP3D = "test/fixtures/openplan3d";
const plan = (body: string): string => `plan "K" {\n  units mm\n${body}\n}\n`;
const SHELL = "  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n";

describe("import", () => {
  it("closes: import --from, import --out, import --json — a web project becomes a compiling .arch at --out", async () => {
    const out = join(tmp(), "two-room.arch");
    const r = await runArch([
      "import",
      "--from",
      "openplan3d",
      `${OP3D}/two-room-web-project.json`,
      "--out",
      out,
      "--json",
    ]);
    expect(r.status).toBe(EXIT.OK);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.output).toBe(out);
    expect(existsSync(out)).toBe(true);
    const c = compile(readFileSync(out, "utf8"));
    expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  });

  it("refuses invalid UTF-8 in a project name before writing any source", async () => {
    const dir = tmp();
    const file = join(dir, "房间.json");
    const out = join(dir, "existing.arch");
    const bytes = readFileSync(`${OP3D}/two-room-web-project.json`);
    const at = bytes.indexOf("Two-room demo");
    expect(at).toBeGreaterThan(0);
    bytes[at] = 0xff;
    writeFileSync(file, bytes);
    writeFileSync(out, "original");
    for (const input of [file, "-"]) {
      const args = ["import", "--from", "openplan3d", input];
      const name = input === "-" ? "stdin" : file;
      const r = await runArch([...args, "-o", out, "--json"], { input: bytes });
      expect(r.status).toBe(EXIT.USER);
      const report = JSON.parse(r.stdout);
      expect(report).toMatchObject({
        ok: false,
        error_kind: "source",
        diagnostics: [{ code: "E_IMPORT_FORMAT", severity: "error", message: expect.stringContaining(name) }],
      });
      expect(report.diagnostics[0].message).toContain("UTF-8");
      expect(report).not.toHaveProperty("source");
      expect(report).not.toHaveProperty("output");
      expect(readFileSync(out, "utf8")).toBe("original");
      const human = await runArch(args, { input: bytes });
      expect(human.status).toBe(EXIT.USER);
      expect(human.stdout).toBe("");
      expect(human.stderr).toContain(report.diagnostics[0].message);
      const fresh = join(dir, "new.arch");
      expect((await runArch([...args, "-o", fresh], { input: bytes })).status).toBe(EXIT.USER);
      expect(existsSync(fresh)).toBe(false);
      expect(readFileSync(file)).toEqual(bytes);
      const inPlace = await runArch([...args, "-o", file, "--quiet"], { input: bytes });
      expect(inPlace).toEqual({ status: EXIT.USER, stdout: "", stderr: "" });
      expect(readFileSync(file)).toEqual(bytes);
    }
  });

  it("accepts one leading UTF-8 BOM and keeps a BOM inside a project name", async () => {
    const json = readFileSync(`${OP3D}/two-room-web-project.json`, "utf8").replace("Two-room demo", "A\uFEFFB");
    const file = join(tmp(), "bom.json");
    writeFileSync(file, "\uFEFF" + json);
    const run = await runArch(["import", "--from", "openplan3d", file]);
    expect(run.status).toBe(EXIT.OK);
    expect(run.stdout).toContain('plan "A\uFEFFB"');
    expect(compile(run.stdout).errors).toEqual([]);

    const twice = await runArch(["import", "--from", "openplan3d", "-", "--json"], { input: "\uFEFF\uFEFF" + json });
    expect(twice.status).toBe(EXIT.USER);
    expect(JSON.parse(twice.stdout)).toMatchObject({ ok: false, diagnostics: [{ code: "E_IMPORT_FORMAT" }] });
  });

  it("reports a decoding failure through the import I/O error path", () => {
    const bytes = Buffer.alloc(0);
    bytes.toString = () => {
      throw new RangeError();
    };
    let stdout = "";
    const out = join(tmp(), "new.arch");
    const code = cmdImport(
      { _: ["-"], from: "openplan3d", json: true, o: out },
      {
        ...nodeIo(),
        readStdin: () => bytes,
        stdout: {
          write: (chunk) => {
            stdout += chunk;
          },
        },
      },
    );
    expect(code).toBe(EXIT.INTERNAL);
    expect(JSON.parse(stdout)).toMatchObject({ ok: false, error_kind: "environment", error: "cannot read -" });
    expect(existsSync(out)).toBe(false);
  });

  it("imports an authored replacement character as UTF-8", async () => {
    const input = readFileSync(`${OP3D}/two-room-web-project.json`, "utf8").replace("Two-room demo", "房间\uFFFD");
    const run = await runArch(["import", "--from", "openplan3d", "-"], { input });
    expect(run.status).toBe(EXIT.OK);
    expect(run.stdout).toContain('plan "房间\uFFFD"');
    expect(compile(run.stdout).errors).toEqual([]);
  });

  it("closes: import --format — the format is forced to web or handoff, anything else is a usage error", async () => {
    const out = join(tmp(), "h.arch");
    const ok = await runArch([
      "import",
      "--from",
      "openplan3d",
      "--format",
      "handoff",
      `${OP3D}/handoff-roomplan.json`,
      "-o",
      out,
      "--json",
    ]);
    expect(ok.status).toBe(EXIT.OK);
    expect(JSON.parse(ok.stdout).format).toBe("handoff");
    const bad = await runArch(["import", "--from", "openplan3d", "--format", "nope", `${OP3D}/handoff-roomplan.json`]);
    expect(bad.status).toBe(EXIT.USAGE);
    expect(bad.stderr).toContain('unknown --format "nope"');
  });

  it("a bad input is exit 2 with a --json envelope carrying a catalogued diagnostic; a usage error is exit 3", async () => {
    const r = await runArch(["import", "--from", "openplan3d", "-", "--json"], { input: "{ not json" });
    expect(r.status).toBe(EXIT.USER);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    expect(j.diagnostics[0].code).toBe("E_IMPORT_FORMAT");
    expect((await runArch(["import", `${OP3D}/handoff-roomplan.json`])).status).toBe(EXIT.USAGE);
    expect((await runArch(["import", "--from", "nope", `${OP3D}/handoff-roomplan.json`])).status).toBe(EXIT.USAGE);
  });

  it("closes: import --quiet — the stderr summary is gone, the file is still written", async () => {
    const dir = tmp();
    const loud = await runArch([
      "import",
      "--from",
      "openplan3d",
      `${OP3D}/two-room-web-project.json`,
      "-o",
      join(dir, "a.arch"),
    ]);
    expect(loud.stderr).toContain("✓");
    const quiet = await runArch([
      "import",
      "--from",
      "openplan3d",
      `${OP3D}/two-room-web-project.json`,
      "-o",
      join(dir, "b.arch"),
      "--quiet",
    ]);
    expect(quiet.status).toBe(EXIT.OK);
    expect(quiet.stderr).toBe("");
    expect(readFileSync(join(dir, "b.arch"), "utf8")).toBe(readFileSync(join(dir, "a.arch"), "utf8"));
  });
});

describe("batch", () => {
  const INPUTS = ["examples/studio.arch", "examples/two-bed.arch", "examples/bungalow.arch"];

  // Both worker counts must reproduce the same three checked-in drawings, byte for byte.
  it.each(["1", "4"])("closes: batch --jobs, batch --out — --jobs %s matches the published SVGs", async (jobs) => {
    const dir = join(tmp(), `j${jobs}`);
    const r = await runArch(["batch", ...INPUTS, "--out", dir, "--jobs", jobs]);
    expect(r.status).toBe(EXIT.OK);
    const names = readdirSync(dir).sort();
    expect(names).toEqual(["bungalow.svg", "studio.svg", "two-bed.svg"]);
    for (const name of names)
      expect(readFileSync(join(dir, name)).equals(readFileSync(join("examples", name))), name).toBe(true);
  });

  it("closes: batch --format, batch --cols, batch --charset — txt output is ASCII at the asked width", async () => {
    const dir = tmp();
    const r = await runArch([
      "batch",
      INPUTS[0]!,
      "--format",
      "txt",
      "--cols",
      "40",
      "--charset",
      "ascii",
      "--out",
      dir,
    ]);
    expect(r.status).toBe(EXIT.OK);
    const txt = readFileSync(join(dir, "studio.txt"), "utf8");
    expect(isAscii(txt)).toBe(true);
    expect(Math.max(...txt.split("\n").map((l) => l.length))).toBeLessThanOrEqual(40);
  });

  it("closes: batch --quiet — the per-file summary on stdout is gone", async () => {
    const dir = tmp();
    const loud = await runArch(["batch", INPUTS[0]!, "-o", join(dir, "l")]);
    expect(loud.stdout).toContain("✓");
    const quiet = await runArch(["batch", INPUTS[0]!, "-o", join(dir, "q"), "--quiet"]);
    expect(quiet.status).toBe(EXIT.OK);
    expect(quiet.stdout).toBe("");
    expect(existsSync(join(dir, "q", "studio.svg"))).toBe(true);
  });
});

describe("compile", () => {
  it("closes: compile --format, compile --cols, compile --charset — the txt shape follows both knobs", async () => {
    const run = (extra: string[]) =>
      runArch(["compile", "examples/studio.arch", "--format", "txt", "-o", "-", ...extra]);
    const ascii = await run(["--charset", "ascii", "--cols", "50"]);
    expect(ascii.status).toBe(EXIT.OK);
    expect(isAscii(ascii.stdout)).toBe(true);
    const lines = (s: string) => s.split("\n").map((l) => l.length);
    expect(Math.max(...lines(ascii.stdout))).toBeLessThanOrEqual(50);
    const wide = await run(["--charset", "ascii", "--cols", "100"]);
    expect(Math.max(...lines(wide.stdout))).toBeGreaterThan(50);
    expect(isAscii((await run(["--charset", "unicode"])).stdout)).toBe(false);
  });
});

describe("md", () => {
  it("closes: md --out, md --format — the block is rendered to the named format beside the output", async () => {
    const dir = tmp();
    const md = join(dir, "in.md");
    writeFileSync(md, '# T\n\n```arch\nplan "A" { units mm room at (0,0) size 4000x3000 label "R" }\n```\n');
    const out = join(dir, "out.md");
    const r = await runArch(["md", md, "--out", out, "--format", "svg"]);
    expect(r.status).toBe(EXIT.OK);
    expect(readdirSync(dir).filter((f) => f.endsWith(".svg"))).toHaveLength(1);
    expect(readFileSync(out, "utf8")).not.toContain("```arch");
  });
});

describe("preview", () => {
  it("closes: preview --out, preview --width, preview --scale — the PNG width follows them", async () => {
    const dir = tmp();
    const width = async (extra: string[]): Promise<number> => {
      const r = await runArch(["preview", "examples/studio.arch", "--out", join(dir, "p.png"), "--json", ...extra]);
      expect(r.status).toBe(EXIT.OK);
      return readFileSync(join(dir, "p.png")).readUInt32BE(16); // the PNG IHDR width
    };
    expect(await width(["--width", "800"])).toBe(800);
    const s1 = await width(["--scale", "1"]);
    const s2 = await width(["--scale", "2"]);
    expect(Math.abs(s2 - s1 * 2)).toBeLessThanOrEqual(1);
    expect(existsSync(join(dir, "p.png"))).toBe(true);
  }, 120000);
});

describe("new", () => {
  it("closes: new --out, new --force, new --quiet, new --json", async () => {
    const dir = tmp();
    const starter = (await runArch(["new"])).stdout;
    expect(starter).toContain("plan");
    expect(JSON.parse((await runArch(["new", "--json"])).stdout).template).toBe(starter);
    const out = join(dir, "s.arch");
    const first = await runArch(["new", "--out", out]);
    expect(first.status).toBe(EXIT.OK);
    expect(first.stdout).toContain("wrote starter plan");
    expect(readFileSync(out, "utf8")).toBe(starter);
    writeFileSync(out, "changed\n");
    const refused = await runArch(["new", "--out", out]);
    expect(refused.status).toBe(EXIT.INTERNAL);
    expect(readFileSync(out, "utf8")).toBe("changed\n");
    const forced = await runArch(["new", "--out", out, "--force", "--quiet"]);
    expect(forced.status).toBe(EXIT.OK);
    expect(forced.stdout).toBe("");
    expect(readFileSync(out, "utf8")).toBe(starter);
  });
});

describe("spec", () => {
  it("closes: spec --json — the envelope carries the spec text", async () => {
    const r = await runArch(["spec", "--json"]);
    expect(r.status).toBe(EXIT.OK);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.spec.trim()).toBe((await runArch(["spec"])).stdout.trim());
  });
});

describe("fix and repair", () => {
  it("closes: fix --force — a pass that would break a hard keep is rolled back unless forced", async () => {
    const file = join(tmp(), "k.arch");
    writeFileSync(
      file,
      plan(
        `${SHELL}  room id=a at (0,0) size 6000x4000\n  door id=d at (3000,600) width 900 wall shell\n  keep offset d from a.top 600`,
      ),
    );
    const report = async (extra: string[]) =>
      JSON.parse((await runArch(["fix", file, "--dry-run", "--json", ...extra])).stdout);
    const rollback = await report([]);
    expect(rollback.applied).toHaveLength(0);
    expect(rollback.unfixedWarnings).toContainEqual(
      expect.objectContaining({
        code: "W_DOOR_OFF_WALL",
        reason: expect.stringContaining("pass 1 would break a hard keep"),
      }),
    );
    expect((await report(["--force"])).applied).toHaveLength(1);
  });

  it("closes: repair --out, repair --quiet — the repaired source goes to --out, the summary to stderr unless quiet", async () => {
    const dir = tmp();
    const file = join(dir, "r.arch");
    const src = plan(
      `${SHELL}  room id=a at (0,0) size 6000x4000 label "Studio" uses living\n  furniture id=sofa sofa at (1000,-100) size 2000x900 in a`,
    );
    writeFileSync(file, src);
    const loud = await runArch(["repair", file, "--out", join(dir, "o1.arch")]);
    expect(loud.status).toBe(EXIT.OK);
    expect(loud.stdout).toBe("");
    expect(loud.stderr).toContain("✓");
    expect(readFileSync(join(dir, "o1.arch"), "utf8")).not.toBe(src);
    const quiet = await runArch(["repair", file, "-o", join(dir, "o2.arch"), "--quiet"]);
    expect(quiet.stderr).toBe("");
    expect(readFileSync(join(dir, "o2.arch"), "utf8")).toBe(readFileSync(join(dir, "o1.arch"), "utf8"));
    expect(readFileSync(file, "utf8")).toBe(src);
  });
});

describe("argument values before dispatch", () => {
  const setup = (source = plan(SHELL)) => {
    const cwd = tmp();
    const file = join(cwd, "p.arch");
    writeFileSync(file, source);
    return {
      cwd,
      source,
      async refuse(argv: string[], flag: string) {
        const r = await runArch(argv, { cwd });
        expect([r.status, r.stdout], argv.join(" ")).toEqual([EXIT.USAGE, ""]);
        expect(r.stderr).toContain(flag);
        expect(readdirSync(cwd)).toEqual(["p.arch"]);
        expect(readFileSync(file)).toEqual(Buffer.from(source));
        return r.stderr;
      },
    };
  };

  it("names every missing value, including short aliases and per-command forms", async () => {
    const { refuse } = setup();
    for (const c of manifest.commands) {
      for (const f of c.flags) {
        if (!f.arg) continue;
        for (const flag of f.alias ? [f.flag, f.alias] : [f.flag]) {
          await refuse([c.name, flag], flag);
        }
      }
    }
    await refuse(["validate", "p.arch", "--json", "--graph"], "--graph");
    await refuse(["impact", "p.arch", "--set", "W=4000", "--json", "--lock"], "--lock");
    await refuse(["context", "--json", "--section"], "--section");
    await refuse(["validate", "missing.arch", "--graph", "--quiet", "--graph", "g.json"], "--graph");
    for (const [cmd, flag] of [
      ["validate", "--graph"],
      ["validate", "--intent"],
      ["score", "--brief"],
      ["impact", "--against"],
      ["describe", "--facts"],
      ["describe", "--select"],
      ["describe", "--room"],
      ["describe", "--zone"],
      ["validate", "--code"],
      ["lint", "--code"],
    ] as const) {
      await refuse([cmd, "missing.arch", "--json", `${flag}=`], flag);
      await refuse([cmd, "p.arch", flag, "", "--json"], flag);
    }
    await setup('plan "P" { @ }').refuse(["validate", "p.arch", "--code=", "--json"], "--code needs a value");
    await refuse(["context", "--json", "--section="], "--section");
    await refuse(["new", "--json", "--template="], "--template needs a name");
  });

  it("an option after -o stays an option, including a help request", async () => {
    const { cwd, source, refuse } = setup();
    for (const next of ["--jsn", "--json", "-q", "-x"]) {
      const msg = await refuse(["compile", "p.arch", "-o", next], "-o needs a value");
      if (next === "--jsn") expect(msg).toContain("did you mean `--json`");
    }
    for (const help of ["--help", "-h"]) {
      const r = await runArch(["compile", "p.arch", "--out", help], { cwd });
      expect(r.status).toBe(EXIT.OK);
      expect(r.stdout).toContain("Usage:");
      expect(r.stderr).toBe("");
      expect(readdirSync(cwd)).toEqual(["p.arch"]);
      expect(readFileSync(join(cwd, "p.arch"))).toEqual(Buffer.from(source));
    }
    const input = plan('level -1 "地下" { room at (0,0) size 3000x4000 label "" }');
    const args = ["compile", "-", "--level", "-1"];
    const stream = await runArch([...args, "-o", "-"], { input, cwd });
    expect(stream.status).toBe(EXIT.OK);
    expect(stream.stdout).toContain("<svg");
    const named = await runArch([...args, "-f", "svg", "--out=--name"], { input, cwd });
    expect(named.status).toBe(EXIT.OK);
    expect(readFileSync(join(cwd, "--name"), "utf8")).toBe(stream.stdout);
  });

  it("shows how to pass a dash-leading value, using the long name for -o", async () => {
    const { cwd, refuse } = setup();
    const args = ["compile", "p.arch", "--accessible"];
    for (const [flag, value, spelling] of [
      ["-o", "-draft.svg", "--out=-draft.svg"],
      ["--out", "-draft.svg", "--out=-draft.svg"],
      ["--acc-id-prefix", "-p", "--acc-id-prefix=-p"],
      ["--import-root", "-plans", "--import-root=-plans"],
    ] as const) {
      const msg = await refuse([...args, flag, value], `${flag} needs a value`);
      expect(msg).toContain(spelling);
    }
    const long = await refuse([...args, "-o", `-${"x".repeat(60000)}`], "--out=");
    expect(Buffer.byteLength(long)).toBeLessThan(512);
    const prefixed = await runArch([...args, "--acc-id-prefix=-p", "-o", "-"], { cwd });
    expect(prefixed.status).toBe(EXIT.OK);
    expect(prefixed.stdout).toContain('id="-p-title"');
    const named = await runArch([...args, "--acc-id-prefix=-p", "--out=-draft.svg"], { cwd });
    expect(named.status).toBe(EXIT.OK);
    expect(readFileSync(join(cwd, "-draft.svg"), "utf8")).toBe(prefixed.stdout);
  });

  it("reports empty numbers once and reserves spelling suggestions for actual unknown flags", async () => {
    const { refuse } = setup();
    for (const [cmd, flag] of [
      ["compile", "--width"],
      ["compile", "--level"],
      ["compile", "--scale"],
      ["complete", "--at"],
      ["batch", "--jobs"],
      ["preview", "--cols"],
      ["describe", "--waste"],
    ] as const) {
      for (const empty of [[`${flag}=`], [flag, " "]]) {
        const msg = await refuse([cmd, "p.arch", ...empty, "--json"], flag);
        expect(msg.split("\n")[0]).toBe(`error: ${flag} needs a value`);
        expect(msg).not.toMatch(/unknown flag|did you mean/);
      }
    }
    const typo = await refuse(["compile", "p.arch", "--width=", "--jsn"], "--width needs a value");
    expect(typo).toContain("did you mean `--json`");
  });

  it("rejects invalid sizes, counts and character sets with the original value", async () => {
    const { refuse } = setup();
    for (const [cmd, flags, extra] of [
      ["compile", ["--width", "-w", "--scale", "-s"], ["-f", "png"]],
      ["preview", ["--scale", "--width"], []],
      ["preview", ["--cols"], ["--ascii"]],
      ["batch", ["--jobs", "-j"], ["-o", "batch"]],
    ] as const) {
      for (const flag of flags) {
        const counts = flag === "--cols" || flag === "--jobs" || flag === "-j";
        for (const value of ["1e309", "-1", "0", "bad", ...(counts ? ["0.5"] : [])]) {
          const msg = await refuse([cmd, "p.arch", ...extra, flag, value, "--json"], flag);
          expect(msg).toContain(`"${value}"`);
        }
      }
    }
    await refuse(["batch", "p.arch", "--jobs=0.5", "--json"], "--jobs");
    await refuse(["compile", "p.arch", "--width=bad", "-w", "10"], "--width");
    for (const args of [
      ["preview", "p.arch", "--ascii"],
      ["compile", "p.arch", "-f", "txt"],
    ]) {
      const msg = await refuse([...args, "--charset", "ascci", "--json"], "--charset");
      for (const word of ["ascci", "ascii", "unicode"]) expect(msg).toContain(word);
    }
    const long = await refuse(["compile", "p.arch", "--width", "x".repeat(60000)], "--width");
    expect(Buffer.byteLength(long)).toBeLessThan(512);
  });

  it("keeps fractional raster scales and both text alphabets, with Unicode by default", async () => {
    const { cwd } = setup();
    const png = await runArch(["compile", "p.arch", "-f", "png", "--width", "10", "--scale", "0.5", "-o", "p.png"], {
      cwd,
    });
    expect(png.status).toBe(EXIT.OK);
    expect(readFileSync(join(cwd, "p.png")).readUInt32BE(16)).toBe(5);
    for (const flags of [[], ["--charset=unicode"], ["--charset", "ascii"]]) {
      const r = await runArch(["preview", "p.arch", "--ascii", "--cols", "20", ...flags], { cwd });
      expect(r.status).toBe(EXIT.OK);
      expect(r.stdout).toContain(flags.includes("ascii") ? "-" : "─");
    }
  });
});
