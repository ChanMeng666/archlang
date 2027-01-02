/**
 * Where `-o` writes (checker-reach CR2 group A).
 *
 * `batch -o <dir>` has always created a missing directory (`test/cli-batch.test.ts`); every
 * other `-o <file>` writer failed with a raw `ENOENT` instead. They now behave like `batch`:
 * the parent directory is created, and a path that cannot be one is one clear IO error.
 * `batch -o` used to write two inputs that share a file name onto one output, the second
 * silently replacing the first; that is now a usage error before anything is written.
 */
import {
  closeSync,
  existsSync,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isNamedStream } from "../src/cli/artifact.js";
import { makeNodeWorld, writeOutput } from "../src/cli/io.js";
import { runArch } from "./helpers/cli.js";

function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args);
}

const PLAN = 'plan "P" { units mm room at (0,0) size 3000x3000 label "R" }\n';
// A door floating off its wall (W_DOOR_OFF_WALL): one machine-applicable fix, so `fix` writes
// (the plan `test/cli-fix-backup.test.ts` uses); `repair` and `finish` write whatever they get.
const FIXABLE = `plan "P" {
  units mm
  grid 50
  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Room"
  door id=d at (2500,9000) width 900 wall exterior
}
`;

describe("-o <file> creates its directory, as batch -o does", () => {
  it("compile writes into a directory that does not exist, however deep", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const out = join(root, "not", "yet", "x.svg");
    const r = await run(["compile", "examples/studio.arch", "-o", out, "--json"]);
    expect(r.stderr).not.toContain("ENOENT");
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).output).toBe(out);
    expect(readFileSync(out, "utf8").startsWith("<svg")).toBe(true);
  }, 60000);

  it("compile of a multi-storey plan writes every storey into the new directory", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const dir = join(root, "sheets");
    const r = await run(["compile", "examples/townhouse.arch", "-o", join(dir, "t.svg"), "--json"]);
    expect(r.status).toBe(0);
    const outputs: string[] = JSON.parse(r.stdout).outputs;
    expect(outputs.length).toBeGreaterThan(1);
    for (const o of outputs) expect(existsSync(o)).toBe(true);
    expect(readdirSync(dir).length).toBe(outputs.length);
  }, 60000);

  it("compile --error-svg writes its error card into a new directory and keeps exit 2", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const bad = join(root, "bad.arch");
    writeFileSync(bad, 'plan "B" { units mm room at (0,0) size 0x3000 }\n');
    const out = join(root, "cards", "bad.svg");
    const r = await run(["compile", bad, "--error-svg", "-o", out]);
    expect(r.status).toBe(2);
    expect(existsSync(out)).toBe(true);
  }, 60000);

  it("a plan that does not compile leaves no directory behind", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const bad = join(root, "bad.arch");
    writeFileSync(bad, 'plan "B" { units mm room at (0,0) size 0x3000 }\n');
    const r = await run(["compile", bad, "-o", join(root, "out", "bad.svg")]);
    expect(r.status).toBe(2);
    expect(existsSync(join(root, "out"))).toBe(false);
  }, 60000);

  it("a file where the directory should be is one clear IO error (exit 1), never a raw errno line", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const taken = join(root, "taken");
    writeFileSync(taken, "a file\n");
    const r = await run(["compile", "examples/studio.arch", "-o", join(taken, "x.svg")]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`cannot create the output directory ${taken}`);
    expect(r.stderr.trim().split("\n")).toHaveLength(1);
  }, 60000);

  it("repair, fix and finish -o write into a new directory", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const src = join(root, "p.arch");
    writeFileSync(src, FIXABLE);
    for (const cmd of ["repair", "fix", "finish"]) {
      const out = join(root, cmd, "deep", "p.arch");
      const r = await run([cmd, src, "-o", out]);
      expect(r.stderr, cmd).not.toContain("ENOENT");
      expect(r.status, cmd).toBe(0);
      expect(existsSync(out), cmd).toBe(true);
    }
  }, 120000);

  it("md -o writes the rewritten Markdown and its images into a new directory", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const md = join(root, "doc.md");
    writeFileSync(md, "# Doc\n\n```arch\n" + PLAN + "```\n");
    const out = join(root, "site", "doc.md");
    const r = await run(["md", md, "-o", out, "--json"]);
    expect(r.status).toBe(0);
    expect(existsSync(out)).toBe(true);
    expect(existsSync(join(root, "site", "doc-1.svg"))).toBe(true);
  }, 60000);

  it("new -o writes the starter into a new directory", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const out = join(root, "plans", "start.arch");
    const r = await run(["new", "-o", out]);
    expect(r.status).toBe(0);
    expect(existsSync(out)).toBe(true);
  }, 60000);
});

describe("outputs never write through a symbolic link at the output path", () => {
  // Creating symlinks is privilege-dependent on Windows.
  it.skipIf(process.platform === "win32")(
    "refuses a link for single-page, multi-storey, and batch outputs, leaving its target untouched",
    async () => {
      const root = mkdtempSync(join(tmpdir(), "arch-output-link-"));
      const victim = join(root, "victim.txt");
      writeFileSync(victim, "sentinel\n");

      const input = join(root, "single.arch");
      writeFileSync(input, PLAN);
      const single = join(root, "single.svg");
      symlinkSync(victim, single);
      const r1 = await run(["compile", input]);
      expect(r1.status).toBe(1);
      expect(r1.stderr).toContain("symbolic link");
      expect(lstatSync(single).isSymbolicLink()).toBe(true);

      const multi = join(root, "multi.svg");
      const linkedPage = join(root, "multi.L1.svg");
      symlinkSync(victim, linkedPage);
      expect((await run(["compile", "test/fixtures/slab-clear/levels.arch", "-o", multi])).status).not.toBe(0);
      expect(lstatSync(linkedPage).isSymbolicLink()).toBe(true);

      const batchDir = join(root, "batch");
      mkdirSync(batchDir);
      const batchOut = join(batchDir, "studio.svg");
      symlinkSync(victim, batchOut);
      expect((await run(["batch", "examples/studio.arch", "-o", batchDir])).status).not.toBe(0);
      expect(lstatSync(batchOut).isSymbolicLink()).toBe(true);
      expect(readFileSync(victim, "utf8")).toBe("sentinel\n");
    },
    120000,
  );

  it.skipIf(process.platform === "win32")(
    "refuses a dangling link without creating its target",
    async () => {
      const root = mkdtempSync(join(tmpdir(), "arch-output-link-"));
      const input = join(root, "dangling.arch");
      const out = join(root, "dangling.svg");
      const absent = join(root, "outside.txt");
      writeFileSync(input, PLAN);
      symlinkSync(absent, out);

      expect((await run(["compile", input])).status).toBe(1);
      expect(existsSync(absent)).toBe(false);
      expect(lstatSync(out).isSymbolicLink()).toBe(true);
    },
    60000,
  );

  // A device is not a link: `-o /dev/null` keeps working.
  it.skipIf(process.platform === "win32" || !existsSync("/dev/null"))(
    "still writes to a character device such as /dev/null",
    async () => {
      expect((await run(["compile", "examples/studio.arch", "-o", "/dev/null"])).status).toBe(0);
    },
    60000,
  );

  // `/dev/fd/<n>` and `/dev/stdout` are links on Linux; an explicit `-o` naming one exactly means the stream.
  it.skipIf(process.platform !== "linux")(
    "writes through an explicit `-o /dev/fd/<n>`",
    async () => {
      const root = mkdtempSync(join(tmpdir(), "arch-output-stream-"));
      const captured = join(root, "captured.svg");
      const fd = openSync(captured, "w");
      try {
        expect((await run(["compile", "examples/studio.arch", "-o", `/dev/fd/${fd}`])).status).toBe(0);
      } finally {
        closeSync(fd);
      }
      expect(readFileSync(captured, "utf8").startsWith("<svg")).toBe(true);
    },
    60000,
  );

  it.skipIf(process.platform !== "linux")(
    "accepts `-o /dev/stdout` and `-o /dev/stderr`",
    async () => {
      const input = join(mkdtempSync(join(tmpdir(), "arch-output-stream-")), "small.arch");
      writeFileSync(input, PLAN);
      // The bytes reach this process's real streams, not the captured ones. Whether those can be
      // opened by path depends on what they are: a test worker's stdio may be a socket, which
      // /proc refuses (ENXIO) for any writer. So the baseline is a plain open of the same path,
      // what the CLI did before links were refused: the CLI must do exactly as well, never the refusal.
      for (const stream of ["/dev/stdout", "/dev/stderr"]) {
        let openable = true;
        try {
          closeSync(openSync(stream, "w"));
        } catch {
          openable = false;
        }
        const r = await run(["compile", input, "-o", stream, "--quiet"]);
        expect(r.stderr, stream).not.toContain("symbolic link");
        expect(r.status, stream).toBe(openable ? 0 : 1);
      }
    },
    60000,
  );

  it("names a stream only by its exact path as typed", () => {
    for (const p of ["/dev/stdout", "/dev/stderr", "/dev/fd/1", "/dev/fd/12"]) expect(isNamedStream(p), p).toBe(true);
    for (const p of [
      "/dev/stdout/",
      "/dev/./stdout",
      "//dev/stdout",
      "/dev/fd/x",
      "/dev/fd/",
      "dev/stdout",
      "/dev/null",
    ])
      expect(isNamedStream(p), p).toBe(false);
  });

  it.skipIf(process.platform !== "linux")("a write not named by `-o` refuses /dev/stdout like any other link", () => {
    expect(() => writeOutput("/dev/stdout", "x")).toThrow(/symbolic link/);
  });
});

describe("-o names a file: a directory there, or a trailing separator, is one clear line", () => {
  it("compile -o <an existing directory> is an IO error (exit 1) that says so, never a raw EISDIR", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const r = await run(["compile", "examples/studio.arch", "-o", root]);
    expect(r.status).toBe(1);
    expect(r.stderr).not.toContain("EISDIR");
    expect(r.stderr).toContain(`cannot write ${root}: it is a directory`);
    expect(r.stderr.trim().split("\n")).toHaveLength(1);
  }, 60000);

  it("batch: a directory where an output file would go is that input's IO error, never a raw EISDIR", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-"));
    mkdirSync(join(root, "out", "studio.svg"), { recursive: true });
    const r = await run(["batch", "examples/studio.arch", "-o", join(root, "out")]);
    expect(r.status).toBe(1);
    expect(r.stderr).not.toContain("EISDIR");
    expect(r.stderr).toContain(`cannot write ${join(root, "out", "studio.svg")}: it is a directory`);
    expect(r.stderr.trim().split("\n")).toHaveLength(1);
  }, 60000);

  it("-o dir/ is refused (exit 1) and writes nothing, where it used to write a FILE named dir", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-out-"));
    const src = join(root, "p.arch");
    writeFileSync(src, FIXABLE);
    const md = join(root, "doc.md");
    writeFileSync(md, "# Doc\n\n```arch\n" + PLAN + "```\n");
    const cases: string[][] = [
      ["compile", "examples/studio.arch"],
      ["compile", "examples/townhouse.arch"], // multi-storey: would derive `<dir>/.L1`-style names
      ["fix", src],
      ["md", md],
    ];
    for (const [cmd, input] of cases) {
      const out = `${join(root, `${cmd}-out`)}/`;
      const r = await run([cmd!, input!, "-o", out]);
      expect(r.status, `${cmd} ${input}`).toBe(1);
      expect(r.stderr, `${cmd} ${input}`).toContain(
        "ends in a path separator, so it names a directory, and -o names a file",
      );
      expect(existsSync(join(root, `${cmd}-out`)), `${cmd} ${input}`).toBe(false);
    }
    // batch's -o IS a directory: a trailing separator there is fine.
    const b = await run(["batch", "examples/studio.arch", "-o", `${join(root, "batch-out")}/`]);
    expect(b.status).toBe(0);
    expect(existsSync(join(root, "batch-out", "studio.svg"))).toBe(true);
  }, 120000);
});

describe("batch -o never writes two inputs onto one file", () => {
  it("two inputs with the same file name are a usage error, and nothing is written", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-clash-"));
    for (const d of ["a", "b"]) {
      mkdirSync(join(root, d));
      writeFileSync(join(root, d, "plan.arch"), PLAN);
    }
    const out = join(root, "out");
    const r = await run(["batch", join(root, "a", "plan.arch"), join(root, "b", "plan.arch"), "-o", out]);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain(join(root, "a", "plan.arch"));
    expect(r.stderr).toContain(join(root, "b", "plan.arch"));
    expect(r.stderr).toContain(join(out, "plan.svg"));
    expect(existsSync(out)).toBe(false);
  }, 60000);

  it("names that differ only by case clash too (one file on a case-insensitive filesystem)", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-clash-"));
    mkdirSync(join(root, "a"));
    mkdirSync(join(root, "b"));
    writeFileSync(join(root, "a", "Plan.arch"), PLAN);
    writeFileSync(join(root, "b", "plan.arch"), PLAN);
    const out = join(root, "out");
    const r = await run(["batch", join(root, "a", "Plan.arch"), join(root, "b", "plan.arch"), "-o", out]);
    expect(r.status).toBe(3);
    expect(existsSync(out)).toBe(false);
  }, 60000);

  it("the same input given twice is refused the same way, with or without -o", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-clash-"));
    const p = join(root, "p.arch");
    writeFileSync(p, PLAN);
    const r = await run(["batch", p, p]);
    expect(r.status).toBe(3);
    expect(existsSync(join(root, "p.svg"))).toBe(false);
  }, 60000);

  it("the control: distinct names in one directory still render", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-clash-"));
    const r = await run(["batch", "examples/studio.arch", "examples/two-bed.arch", "-o", join(root, "out"), "--json"]);
    expect(r.status).toBe(0);
    expect(JSON.parse(r.stdout).results).toHaveLength(2);
  }, 60000);
});

describe("source output and a JSON report", () => {
  it("rejects an explicit stdout target but keeps JSON alone", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "arch-json-"));
    const input = 'plan "P" { let W = 3000\n room id=r at (0,0) size W x 4000 }';
    const file = join(cwd, "p.arch");
    writeFileSync(file, input);
    for (const args of [
      ["transform", "p.arch", "--scale", "2"],
      ["finish", "p.arch"],
      ["fix", "p.arch", "--refactor", "inline-let:W"],
      ["repair", "p.arch"],
      ["new"],
      ["init"],
    ]) {
      const r = await runArch([...args, "--json", "-o", "-"], { cwd });
      expect([r.status, r.stdout], args.join(" ")).toEqual([3, ""]);
      expect(r.stderr).toContain("`-o -`");
      expect(r.stderr).toContain("--json");
      expect(readdirSync(cwd)).toEqual(["p.arch"]);
      expect(readFileSync(file)).toEqual(Buffer.from(input));

      const report = await runArch([...args.map((arg) => (arg === "p.arch" ? "-" : arg)), "--json"], { cwd, input });
      expect(report.status, args.join(" ")).toBe(0);
      expect(JSON.parse(report.stdout).ok).toBe(true);
    }
  });

  it("repair --json refuses named targets whether or not they exist, and both remedies work", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "arch-repair-"));
    const file = join(cwd, "p.arch");
    const target = join(cwd, "other.arch");
    const bytes = Buffer.from([255, 0, 128]);
    writeFileSync(file, PLAN);
    writeFileSync(target, bytes);
    for (const out of ["other.arch", "absent.arch"]) {
      const r = await runArch(["repair", "p.arch", "-o", out, "--json"], { cwd });
      expect([r.status, r.stdout]).toEqual([3, ""]);
      expect(r.stderr).toContain("drop --json");
      expect(r.stderr).toContain("omit -o");
      expect(readdirSync(cwd).sort()).toEqual(["other.arch", "p.arch"]);
      expect(readFileSync(file)).toEqual(Buffer.from(PLAN));
      expect(readFileSync(target)).toEqual(bytes);
    }
    const report = await runArch(["repair", "p.arch", "--json"], { cwd });
    expect(report.status).toBe(0);
    expect(JSON.parse(report.stdout).source).toBe(PLAN);
    const write = await runArch(["repair", "p.arch", "--out", "other.arch"], { cwd });
    expect(write.status).toBe(0);
    expect(readFileSync(target)).toEqual(Buffer.from(PLAN));
  });
});

describe("source imports after -o moves the entry file (RM9.739)", () => {
  const wall = 'plan "P" {\nwall exterior thickness 200 { (0,0) (5000,0) }\n}\n';
  const other = wall.replace("5000", "50000");
  const entry = 'plan "P" {\nimport "a.arch" as c\nplace c() as u at (0,0)\n}\n';
  const target = "out/main.arch";
  const finish = ["finish", "main.arch", "-o", target];
  function project(source = entry) {
    const cwd = mkdtempSync(join(tmpdir(), "arch-move-"));
    writeFileSync(join(cwd, "main.arch"), source);
    writeFileSync(join(cwd, "a.arch"), wall);
    mkdirSync(join(cwd, "out"));
    return cwd;
  }

  it("refuses a missing module without creating even the output directory", async () => {
    const cwd = project();
    const r = await runArch(["finish", "main.arch", "-o", "new/main.arch"], { cwd });
    expect(r.status).toBe(2);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("E_IMPORT_NOT_FOUND");
    expect(r.stderr).toContain('import "a.arch"');
    expect(r.stderr).toContain(join(cwd, "a.arch"));
    expect(r.stderr).toContain(join(cwd, "new", "a.arch"));
    expect(r.stderr).toContain("beside the input");
    expect(r.stderr).toContain("copy the imported files");
    expect(existsSync(join(cwd, "new"))).toBe(false);
    expect(readFileSync(join(cwd, "main.arch"), "utf8")).toBe(entry);
  });

  it("refuses the 50 m substitute in a preview and a real write, before --backup", async () => {
    const cwd = project();
    writeFileSync(join(cwd, "out/a.arch"), other);
    writeFileSync(join(cwd, target), "keep");
    for (const flags of [["--dry-run"], []]) {
      const r = await runArch([...finish, "--json", "--backup", ...flags], { cwd });
      expect(r.status).toBe(2);
      expect(r.stderr).toBe("");
      const out = JSON.parse(r.stdout);
      expect(out).toMatchObject({ ok: false, wrote: false, reason: "import-changed", target });
      expect(out.error).toContain('import "a.arch"');
      expect(out.error).toContain(join(cwd, "a.arch"));
      expect(out.error).toContain(join(cwd, "out/a.arch"));
      expect(out.error).toContain("different content");
      expect(out.error).toContain("beside the input");
      expect(out.error).toContain("copy the imported files");
      expect(out).not.toHaveProperty("written_hash");
      expect(readFileSync(join(cwd, target), "utf8")).toBe("keep");
      expect(existsSync(join(cwd, target + ".bak"))).toBe(false);
    }
  });

  it("both remedies keep the original import and the 5 m wall", async () => {
    const cwd = project();
    writeFileSync(join(cwd, "out/a.arch"), wall);
    for (const file of ["beside.arch", target]) {
      const r = await runArch(["finish", "main.arch", "-o", file, "--json"], { cwd });
      expect(r.status).toBe(0);
      expect(JSON.parse(r.stdout)).toMatchObject({ ok: true, wrote: true });
      expect(readFileSync(join(cwd, file), "utf8")).toContain('import "a.arch" as c');
      const after = await runArch(["describe", file, "--json"], { cwd });
      expect(after.status).toBe(0);
      expect(JSON.parse(after.stdout).bbox).toEqual({ w: 5000, h: 0 });
    }
  });

  it("follows matching parents to a changed nested module, including from stdin", async () => {
    const cwd = project();
    for (const base of [cwd, join(cwd, "out")]) {
      writeFileSync(join(base, "a.arch"), entry.replace("a.arch", "lib/墙.arch"));
      mkdirSync(join(base, "lib"));
      writeFileSync(join(base, "lib/墙.arch"), base === cwd ? wall : wall + "# different bytes\n");
    }
    const r = await runArch(["finish", "-", "-o", target, "--dry-run"], { cwd, input: entry });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain(join(cwd, "lib/墙.arch"));
    expect(r.stderr).toContain(join(cwd, "out/lib/墙.arch"));
    expect(existsSync(join(cwd, target))).toBe(false);
    writeFileSync(join(cwd, "out/lib/墙.arch"), wall);
    expect((await runArch(finish, { cwd })).status).toBe(0);
  });

  it("ignores import-like comments, and stdout needs no copy of an imported module", async () => {
    const cwd = project('# import "lost.arch": *\n' + PLAN);
    expect((await runArch(finish, { cwd })).status).toBe(0);
    expect(readFileSync(join(cwd, target), "utf8")).toContain("paper ");
    const stdout = await runArch(["finish", "-", "-o", "-"], { cwd, input: entry });
    expect(stdout.status).toBe(0);
    expect(stdout.stdout).toContain('import "a.arch" as c');
  });

  it("compares bytes even when UTF-8 decoding maps two different comments to the same text", async () => {
    const cwd = project();
    const comment = Buffer.from(wall + "# ");
    writeFileSync(join(cwd, "a.arch"), Buffer.concat([comment, Buffer.from([0xff])]));
    writeFileSync(join(cwd, "out/a.arch"), Buffer.concat([comment, Buffer.from([0xfe])]));
    const r = await runArch(finish, { cwd });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("different content");
    expect(existsSync(join(cwd, target))).toBe(false);
  });

  it("refuses to overwrite a matching module directly or through a backup hard link", async () => {
    const cwd = project();
    const copy = join(cwd, "out/a.arch");
    writeFileSync(copy, wall);
    const direct = await runArch(["finish", "main.arch", "-o", "out/a.arch"], { cwd });
    expect(direct.status).toBe(2);
    expect(direct.stderr).toContain("overwrite an imported file");
    expect(readFileSync(copy, "utf8")).toBe(wall);
    writeFileSync(join(cwd, target), "keep");
    linkSync(copy, join(cwd, target + ".bak"));
    const backup = await runArch([...finish, "--backup"], { cwd });
    expect(backup.status).toBe(2);
    expect(backup.stderr).toContain("overwrite an imported file");
    expect(readFileSync(copy, "utf8")).toBe(wall);
    expect(readFileSync(join(cwd, target), "utf8")).toBe("keep");
  });

  it("bounds the first refusal even for a long destination argument", async () => {
    const cwd = project();
    const r = await runArch(["finish", "main.arch", "-o", "x".repeat(60_000) + "/main.arch", "--json"], { cwd });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).error).toContain("a.arch");
    expect(Buffer.byteLength(r.stdout)).toBeLessThan(1500);
  });

  it("protects repair, a real fix, a refactoring and transform's preview", async () => {
    const refactor = 'plan "P" {\n  let W = 3000\n  room id=r at (0,0) size W x 4000\n}';
    for (const [source, cmd] of [
      [entry, ["repair", "main.arch"]],
      [FIXABLE, ["fix", "main.arch"]],
      [refactor, ["fix", "main.arch", "--refactor", "inline-let:W"]],
      [entry, ["transform", "main.arch", "--scale", "2", "--dry-run"]],
    ] as const) {
      const cwd = project(
        source === entry ? entry : source.replace('plan "P" {', 'plan "P" {\n  import "a.arch" as c'),
      );
      writeFileSync(join(cwd, "out/a.arch"), other);
      const args = [...cmd, "-o", target];
      const r = await runArch(args, { cwd });
      expect(r.status, args.join(" ")).toBe(2);
      expect(r.stderr).toContain(join(cwd, "out/a.arch"));
      expect(existsSync(join(cwd, target))).toBe(false);
      writeFileSync(join(cwd, "out/a.arch"), wall);
      const control = await runArch(args, { cwd });
      if (cmd[0] === "transform") {
        expect(control.status).toBe(2);
        expect(control.stderr).toContain("cannot be scaled");
      } else {
        expect(control.status, control.stderr).toBe(0);
        expect(existsSync(join(cwd, target))).toBe(true);
      }
    }
  });

  it("writes the exact CRLF repair preview only with matching relocated imports", async () => {
    const source = [
      'plan "客厅" {',
      '  import "a.arch": box',
      "  wall exterior thickness 200 { (0,0) (6000,0) }",
      "  furniture sofa at (800,50) size 1200x700 # retained",
      "}",
      "",
    ].join("\r\n");
    const expected = source.replace("(800,50)", "(800,100)");
    const cwd = project(source);
    const module = 'plan "A" { component box() {} }\n';
    const dest = join(cwd, target);
    const copy = join(cwd, "out/a.arch");
    const original = Buffer.from("keep these bytes\r\n");
    writeFileSync(join(cwd, "a.arch"), module);
    writeFileSync(dest, original);
    writeFileSync(copy, module.replace('"A"', '"B"'));

    const preview = await runArch(["repair", "main.arch", "--json"], { cwd });
    expect(preview.status).toBe(0);
    expect(JSON.parse(preview.stdout)).toMatchObject({ ok: true, changed: true, source: expected });
    expect(readFileSync(dest)).toEqual(original);

    const args = ["repair", "main.arch", "-o", target];
    const refused = await runArch(args, { cwd });
    expect(refused.status).toBe(2);
    expect(refused.stderr).toContain("different content");
    expect(refused.stderr).toContain(copy);
    expect(readFileSync(dest)).toEqual(original);

    writeFileSync(copy, module);
    const written = await runArch(args, { cwd });
    expect(written.status, written.stderr).toBe(0);
    expect(readFileSync(dest)).toEqual(Buffer.from(expected));
    expect(readFileSync(join(cwd, "main.arch"))).toEqual(Buffer.from(source));
  });

  it("checks the import that fix discovers only after correcting impor", async () => {
    const source = entry.replace("import ", "impor ");
    const cwd = project(source);
    writeFileSync(join(cwd, "out/a.arch"), other);
    const args = ["fix", "main.arch", "-o", target, "--json"];
    for (const flags of [["--dry-run"], []]) {
      const r = await runArch([...args, ...flags], { cwd });
      expect(r.status).toBe(2);
      const report = JSON.parse(r.stdout);
      expect(report).toMatchObject({ ok: false, wrote: false, reason: "import-changed" });
      expect(report.error).toContain(join(cwd, "out/a.arch"));
      expect(existsSync(join(cwd, target))).toBe(false);
    }
    writeFileSync(join(cwd, "out/a.arch"), wall);
    const accepted = await runArch(args, { cwd });
    expect(accepted.status).toBe(0);
    expect(readFileSync(join(cwd, target), "utf8")).toBe(entry);
    const after = await runArch(["describe", target, "--json"], { cwd });
    expect(after.status).toBe(0);
    expect(JSON.parse(after.stdout).bbox.w).toBe(5000);
  });

  it("compares a sibling outside the destination root without granting compiler access", async () => {
    const root = project();
    const cwd = join(root, "proj");
    const site = join(root, "site");
    for (const dir of [cwd, site]) {
      mkdirSync(join(dir, "plans"), { recursive: true });
      mkdirSync(join(dir, "shared"));
      writeFileSync(join(dir, "shared/x.arch"), wall);
    }
    writeFileSync(join(cwd, "plans/main.arch"), entry.replace("a.arch", "../shared/x.arch"));
    const dest = join(site, "plans/main.arch");
    const args = ["finish", "plans/main.arch", "-o", dest, "--json"];
    const written = await runArch(args, { cwd });
    expect(written.status, written.stdout).toBe(0);
    expect(JSON.parse(written.stdout).wrote).toBe(true);
    const blocked = await runArch(["describe", dest, "--json"], { cwd });
    expect(blocked.status).not.toBe(0);
    expect(blocked.stdout).toContain("E_IMPORT_OUTSIDE_ROOT");
    const allowed = await runArch(["describe", dest, "--import-root", site, "--json"], { cwd });
    expect(allowed.status, allowed.stdout).toBe(0);
    expect(JSON.parse(allowed.stdout).bbox.w).toBe(5000);

    writeFileSync(join(site, "shared/x.arch"), other);
    const refused = await runArch([...args, "--dry-run"], { cwd });
    expect(refused.status).toBe(2);
    const report = JSON.parse(refused.stdout);
    expect(report.reason).toBe("import-changed");
    expect(report.error).toContain("E_IMPORT_OUTSIDE_ROOT");
    expect(report.error).toContain("--import-root");
    expect(report.error).toContain("outside the import root");
  });

  it("reads device and inode IDs as bigints for exact file comparisons", () => {
    const cwd = project();
    const module = makeNodeWorld(cwd).readModule("a.arch");
    const { dev, ino } = lstatSync(join(cwd, "a.arch"), { bigint: true });
    expect(module?.stat.dev).toBe(dev);
    expect(module?.stat.ino).toBe(ino);
  });

  it.each([
    ["finish", [], undefined],
    ["transform", ["--scale", "2"], "parent"],
    ["fix", ["--refactor", "inline-let:W"], "before"],
  ] as const)("keeps %s source diagnostics when a later input import is missing", async (name, flags, side) => {
    const cwd = project(entry.replace("place c", 'import "missing.arch" as d\nplace c'));
    const r = await runArch([name, "main.arch", ...flags, "-o", target, "--json"], { cwd });
    expect(r.status).toBe(2);
    const report = JSON.parse(r.stdout);
    expect(report).toMatchObject({ ok: false, wrote: false, error_kind: "source" });
    expect(report.reason).not.toBe("import-changed");
    expect(report.side).toBe(side);
    expect(report.diagnostics).toContainEqual(expect.objectContaining({ code: "E_IMPORT_NOT_FOUND" }));
    expect(existsSync(join(cwd, target))).toBe(false);
  });

  it("leaves a missing input module to repair and fix", async () => {
    const cwd = project(entry.replace("a.arch", "missing.arch"));
    const repair = await runArch(["repair", "main.arch", "-o", target], { cwd });
    expect(repair.status).toBe(2);
    expect(repair.stderr).toContain("the input does not compile: E_IMPORT_NOT_FOUND");
    expect(repair.stderr).not.toContain("copy the imported files");
    const fix = await runArch(["fix", "main.arch", "-o", target, "--json"], { cwd });
    expect(fix.status).toBe(2);
    expect(JSON.parse(fix.stdout)).toMatchObject({
      error_kind: "source",
      wrote: false,
      unresolved: expect.arrayContaining(["E_IMPORT_NOT_FOUND"]),
    });
    writeFileSync(join(cwd, "main.arch"), entry.replace("a.arch", "missing.arch").replace("import ", "impor "));
    const partial = await runArch(["fix", "main.arch", "--force", "-o", target, "--json"], { cwd });
    expect(partial.status).toBe(2);
    expect(JSON.parse(partial.stdout)).toMatchObject({
      error_kind: "source",
      passes: 1,
      wrote: false,
      unresolved: expect.arrayContaining(["E_IMPORT_NOT_FOUND"]),
    });
    expect(existsSync(join(cwd, target))).toBe(false);
  });

  it("skips absent destination imports for clean fix and finish but checks a repair copy", async () => {
    const cwd = project();
    const prepared = await runArch(["finish", "main.arch", "--json"], { cwd });
    expect(prepared.status).toBe(0);
    expect(JSON.parse(prepared.stdout).wrote).toBe(true);
    for (const command of ["fix", "finish"]) {
      for (const flags of [[], ["--dry-run"]]) {
        const r = await runArch([command, "main.arch", "-o", target, "--json", ...flags], { cwd });
        expect(r.status, r.stdout).toBe(0);
        expect(JSON.parse(r.stdout)).toMatchObject({ ok: true, wrote: false });
        expect(existsSync(join(cwd, target))).toBe(false);
      }
    }
    const copied = await runArch(["repair", "main.arch", "-o", target], { cwd });
    expect(copied.status).toBe(2);
    expect(copied.stderr).toContain("E_IMPORT_NOT_FOUND");
    expect(existsSync(join(cwd, target))).toBe(false);
  });

  it.skipIf(process.platform === "win32")(
    "does not treat /dev/null or a named stream as a relocated plan",
    async () => {
      const cwd = project();
      const discarded = await runArch(["finish", "main.arch", "-o", "/dev/null", "--json"], { cwd });
      expect(discarded.status, discarded.stdout).toBe(0);
      expect(JSON.parse(discarded.stdout)).toMatchObject({ ok: true, wrote: true });
      const stream = await runArch(["finish", "main.arch", "-o", "/dev/stdout", "--dry-run"], { cwd });
      expect(stream.status, stream.stderr).toBe(0);
      expect(stream.stderr).toContain("dry run");
    },
  );

  it("explains in human output why a partial fix with a missing import wrote nothing", async () => {
    // A clause the door's kind has no meaning for is deleted whatever could not be read. An opening off its wall
    // would wait for review here (RM9.992).
    const cwd = project(
      'plan "P" {\n  units mm\n  import "missing.arch" as c\n  wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\n  door id=d sliding on w1 at 50% width 900 swing in\n}\n',
    );
    const r = await runArch(["fix", "main.arch", "-o", target], { cwd });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("applied [E_DOOR_KIND_CLAUSE]");
    expect(r.stderr).toContain("nothing written: an import does not resolve");
    expect(r.stderr).toContain("E_IMPORT_NOT_FOUND");
    expect(existsSync(join(cwd, target))).toBe(false);
  });

  it.each([
    ["compile", []],
    ["finish", []],
    ["fix", []],
    ["repair", []],
    ["preview", ["-w", "320"]],
    ["preview", ["--review", "-w", "320"]],
    ["transform", ["--scale", "2"]],
  ] as const)("%s %j refuses its own imported file in the input directory", async (command, flags) => {
    const cwd = project(command === "fix" ? FIXABLE.replace("units mm", 'units mm\n  import "a.arch" as c') : entry);
    const r = await runArch([command, "main.arch", ...flags, "-o", "a.arch"], { cwd });
    expect(r.status, r.stderr).toBe(2);
    expect(r.stderr).toContain("overwrite an imported file");
    expect(r.stderr).toContain("a.arch");
    expect(readFileSync(join(cwd, "a.arch"), "utf8")).toBe(wall);
  });

  it("names a nested import even through an output hard link, and still allows the input itself", async () => {
    const cwd = project();
    writeFileSync(join(cwd, "a.arch"), entry.replace("a.arch", "墙.arch"));
    writeFileSync(join(cwd, "墙.arch"), wall);
    linkSync(join(cwd, "墙.arch"), join(cwd, "alias.arch"));
    for (const flags of [["--dry-run"], []]) {
      const r = await runArch(["finish", "main.arch", "-o", "alias.arch", "--json", ...flags], { cwd });
      expect(r.status).toBe(2);
      const report = JSON.parse(r.stdout);
      expect(report).toMatchObject({ ok: false, wrote: false, target: "alias.arch" });
      expect(report.error).toContain("墙.arch");
      expect(readFileSync(join(cwd, "墙.arch"), "utf8")).toBe(wall);
    }
    const same = await runArch(["finish", "main.arch", "-o", "./main.arch", "--json"], { cwd });
    expect(same.status).toBe(0);
    expect(JSON.parse(same.stdout).wrote).toBe(true);
    expect(readFileSync(join(cwd, "main.arch"), "utf8")).toContain("paper ");
  });

  it("refuses a same-directory backup that aliases an import before touching either file", async () => {
    const cwd = project();
    writeFileSync(join(cwd, "saved.arch"), "keep");
    linkSync(join(cwd, "a.arch"), join(cwd, "saved.arch.bak"));
    const r = await runArch(["finish", "main.arch", "-o", "saved.arch", "--backup"], { cwd });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("a.arch");
    expect(readFileSync(join(cwd, "saved.arch"), "utf8")).toBe("keep");
    expect(readFileSync(join(cwd, "a.arch"), "utf8")).toBe(wall);
  });

  it("checks actual storey output names before writing even the first sheet", async () => {
    const cwd = project(
      entry.replace(
        "place c() as u at (0,0)",
        "level 1 { place c() as u at (0,0) }\nlevel 2 { place c() as u at (0,0) }",
      ),
    );
    linkSync(join(cwd, "a.arch"), join(cwd, "sheet-2.svg"));
    const r = await runArch(["compile", "main.arch", "-o", "sheet-{level}.svg", "--json"], { cwd });
    expect(r.status).toBe(2);
    const report = JSON.parse(r.stdout);
    expect(report).toMatchObject({ ok: false, wrote: false, target: "sheet-2.svg" });
    expect(report.error).toContain("a.arch");
    expect(existsSync(join(cwd, "sheet-1.svg"))).toBe(false);
    expect(readFileSync(join(cwd, "a.arch"), "utf8")).toBe(wall);
  });

  it("protects imports from a batch artifact using another name", async () => {
    const cwd = project();
    linkSync(join(cwd, "a.arch"), join(cwd, "main.svg"));
    const r = await runArch(["batch", "main.arch", "-o", "."], { cwd });
    expect(r.status).not.toBe(0);
    expect(r.stderr).toContain("a.arch");
    expect(readFileSync(join(cwd, "a.arch"), "utf8")).toBe(wall);
  });

  it("protects a Markdown block's import from its document and image outputs", async () => {
    const cwd = project();
    writeFileSync(join(cwd, "doc.md"), "```arch\n" + entry + "```\n");
    const r = await runArch(["md", "doc.md", "-o", "a.arch"], { cwd });
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("a.arch");
    expect(readFileSync(join(cwd, "a.arch"), "utf8")).toBe(wall);
    linkSync(join(cwd, "a.arch"), join(cwd, "doc-1.svg"));
    const image = await runArch(["md", "doc.md", "--in-place"], { cwd });
    expect(image.status).toBe(2);
    expect(image.stderr).toContain("a.arch");
    expect(readFileSync(join(cwd, "a.arch"), "utf8")).toBe(wall);
  });

  it.each(["same directory", "hard link across directories"])(
    "refuses a nested import back to the proposed entry via %s",
    async (route) => {
      const source = FIXABLE.replace("units mm", 'units mm\n  import "a.arch": *');
      const cwd = project(source);
      const linked = route === "hard link across directories";
      const target = linked ? "out/saved.arch" : "saved.arch";
      const back = linked ? "alias.arch" : target;
      const leaf = 'plan "Leaf" { component cell() {} }\n';
      const parent = `plan "Parent" { import "${back}": * }\n`;
      writeFileSync(join(cwd, "a.arch"), parent);
      writeFileSync(join(cwd, target), leaf);
      if (linked) {
        writeFileSync(join(cwd, "out/a.arch"), parent);
        writeFileSync(join(cwd, back), leaf);
        linkSync(join(cwd, target), join(cwd, "out", back));
      }

      expect((await runArch(["compile", "main.arch", "--json"], { cwd })).status).toBe(0);
      for (const command of ["repair", "fix", "finish"]) {
        const r = await runArch([command, "main.arch", "-o", target], { cwd });
        expect(r.status, command).toBe(2);
        expect(r.stderr, command).toContain("E_IMPORT_CYCLE");
        expect(r.stderr, command).not.toContain("✓");
        if (command !== "repair") {
          const preview = await runArch([command, "main.arch", "-o", target, "--dry-run", "--json", "--backup"], {
            cwd,
          });
          expect(preview.status).toBe(2);
          const report = JSON.parse(preview.stdout);
          expect(report).toMatchObject({ ok: false, wrote: false, target });
          expect(report.error).toContain("E_IMPORT_CYCLE");
          expect(report.error).toContain(back);
          expect(existsSync(join(cwd, target + ".bak"))).toBe(false);
        }
        if (command === "repair") {
          expect(r.stderr).toContain("writing at the destination would produce E_IMPORT_CYCLE");
          expect(r.stderr).not.toContain("moving ");
        }
        expect(readFileSync(join(cwd, target), "utf8"), command).toBe(leaf);
        expect(readFileSync(join(cwd, "main.arch"), "utf8")).toBe(source);
      }
    },
  );
});
