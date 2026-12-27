/** CLI — batch; runPool — bounded concurrency; aggregateExit — one code for many files; perFileJson — the agent-facing per-file shape. */

import { mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { Diagnostic } from "../src/index.js";
import type { PerFile } from "../src/cli/serialize.js";
import { aggregateExit, aggregateKind, perFileJson, renderFailure, runPool } from "../src/cli/serialize.js";
import { runArch } from "./helpers/cli.js";

/** Run the CLI in-process (`test/helpers/cli.ts`). */
function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args);
}

describe("CLI — batch", () => {
  it.each([false, true])("writes error cards without passing a broken batch (mixed: %s)", async (mixed) => {
    const cwd = mkdtempSync(join(tmpdir(), "arch-batch-"));
    writeFileSync(join(cwd, "bad.arch"), "?");
    writeFileSync(join(cwd, "ok.arch"), 'plan "P" { room at (0,0) size 4000x3000 }');
    const files = mixed ? ["ok.arch", "bad.arch"] : ["bad.arch"];
    const r = await runArch(["batch", ...files, "--error-svg", "--json"], { cwd });
    expect(r.status).toBe(2);
    expect(r.stderr).toBe("");
    const reply = JSON.parse(r.stdout);
    expect(reply).toMatchObject({ ok: false, error_kind: "source" });
    expect(reply.results).toHaveLength(files.length);
    const card = readFileSync(join(cwd, "bad.svg"));
    expect(card.toString()).toContain("E_PARSE");
    expect(reply.results.at(-1)).toMatchObject({
      input: "bad.arch",
      ok: false,
      error_kind: "source",
      bytes: card.length,
      diagnostics: expect.arrayContaining([expect.objectContaining({ code: "E_PARSE", severity: "error" })]),
    });
    if (mixed) {
      expect(reply.results[0]).toMatchObject({ input: "ok.arch", ok: true });
      expect(reply.results[0]).not.toHaveProperty("error_kind");
      expect(readFileSync(join(cwd, "ok.svg"), "utf8")).toMatch(/^<svg /);
    }

    const human = await runArch(["batch", ...files, "--error-svg"], { cwd });
    expect(human.status).toBe(2);
    expect(human.stderr).toBe(`✗ bad.arch: compilation failed; wrote error card → ${join(cwd, "bad.svg")}\n`);
    expect(human.stdout).not.toContain("bad.arch");
    expect(human.stdout.includes("✓ ok.arch")).toBe(mixed);
    expect(await runArch(["batch", ...files, "--error-svg", "-q"], { cwd })).toEqual({
      status: 2,
      stdout: "",
      stderr: "",
    });
  });

  it("does not announce an error card when its write fails", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "arch-batch-"));
    writeFileSync(join(cwd, "bad.arch"), "?");
    writeFileSync(join(cwd, "taken"), "file");
    const r = await runArch(["batch", "bad.arch", "--error-svg", "-o", "taken"], { cwd });
    expect(r.status).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain("cannot create the output directory");
    expect(r.stderr).not.toContain("wrote error card");
  });

  it.each(["png", "pdf"])("reports each %s glyph loss once, on the requested channel", async (format) => {
    const cwd = mkdtempSync(join(tmpdir(), "arch-batch-"));
    for (const file of ["a.arch", "b.arch"]) {
      writeFileSync(join(cwd, file), 'plan "P" { paper A4 room at (0,0) size 4000x3000 label "🦉" }');
    }
    const args = ["batch", "a.arch", "b.arch", "-f", format, "-w", "160"];
    const r = await runArch(args, { cwd });
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/^✓ a\.arch/);
    expect(r.stdout).not.toContain("warning");
    expect(r.stderr.match(/warning\[W_GLYPH_UNSUPPORTED\]/g)).toHaveLength(2);
    expect(r.stderr).toContain("a.arch: warning[W_GLYPH_UNSUPPORTED]");
    expect(r.stderr).toContain("b.arch: warning[W_GLYPH_UNSUPPORTED]");
    expect(r.stderr).toContain("U+1F989");
    expect(await runArch([...args, "-q"], { cwd })).toEqual({ status: 0, stdout: "", stderr: "" });
    const json = await runArch([...args, "--json"], { cwd });
    expect(json.status).toBe(0);
    expect(json.stderr).toBe("");
    expect(JSON.parse(json.stdout).results).toMatchObject(
      ["a.arch", "b.arch"].map((input) => ({ input, ok: true, diagnostics: [{ code: "W_GLYPH_UNSUPPORTED" }] })),
    );
  });

  it("-o creates a directory that does not exist, however deep", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const dir = join(root, "not", "yet", "here");
    const r = await run(["batch", "examples/studio.arch", "examples/two-bed.arch", "-o", dir, "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.results.map((x: { output: string }) => x.output)).toEqual([
      join(dir, "studio.svg"),
      join(dir, "two-bed.svg"),
    ]);
    for (const res of j.results) expect(existsSync(res.output)).toBe(true);
  }, 60000);

  it("a plan that does not compile leaves no directory behind", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const bad = join(root, "bad.arch");
    writeFileSync(bad, 'plan "x" { units mm\n  room id=a at (0,0) size 0x0\n  nonsense\n}\n');
    const dir = join(root, "out");
    const r = await run(["batch", bad, "-o", dir, "--json"]);
    expect(r.status).toBe(2);
    expect(existsSync(dir)).toBe(false);
  }, 60000);

  it("a file where the directory should be is one clear error, with the IO exit code", async () => {
    const root = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const dir = join(root, "taken");
    writeFileSync(dir, "a file\n");
    const r = await run(["batch", "examples/studio.arch", "-o", dir]);
    expect(r.status).toBe(1);
    expect(r.stderr).toContain(`cannot create the output directory ${dir}`);
    expect(r.stderr.trim().split("\n")).toHaveLength(1);
  }, 60000);

  it("renders many files in one call: array JSON, both outputs written, exit 0", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const r = await run(["batch", "examples/studio.arch", "examples/two-bed.arch", "-f", "svg", "-o", dir, "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.results).toHaveLength(2);
    for (const res of j.results) {
      expect(res.ok).toBe(true);
      expect(existsSync(res.output)).toBe(true);
      expect(res.bytes).toBeGreaterThan(0);
    }
  }, 60000);

  it("-f json reports `dropped` per file and a stderr note; absent for a plan that drops nothing (#366)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const lossy = join(dir, "lossy.arch");
    const arc = join(dir, "arc.arch");
    const plain = join(dir, "plain.arch");
    writeFileSync(
      lossy,
      'plan "a legend" {\n  units mm\n  legend\n  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n}\n',
    );
    // An arc and a paper are carried, so a plan with only those reports nothing.
    writeFileSync(
      arc,
      'plan "arc round trip" {\n  units mm\n  paper A4 landscape\n  scale 1:50\n  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) arc (0,4000) radius 4000 cw (0,0) close }\n}\n',
    );
    // Its room names its id: an unnamed one would be reported as `auto id` (RM3.1).
    writeFileSync(plain, 'plan "G" { units mm room id=r at (0,0) size 3000x3000 label "R" }');
    const r = await run(["batch", lossy, arc, plain, "-f", "json", "-o", dir, "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    const l = j.results.find((x: { input: string }) => x.input.endsWith("lossy.arch"));
    const a = j.results.find((x: { input: string }) => x.input.endsWith("arc.arch"));
    const p = j.results.find((x: { input: string }) => x.input.endsWith("plain.arch"));
    expect(l.dropped.length).toBeGreaterThan(0);
    expect("dropped" in a).toBe(false);
    expect("dropped" in p).toBe(false);
    expect(r.stderr).toContain("note: Plan JSON carries no");
    expect(JSON.parse(readFileSync(join(dir, "arc.json"), "utf8")).paper).toEqual({
      size: "A4",
      orientation: "landscape",
    });
    // The control: svg drops nothing and says nothing.
    const s = await run(["batch", lossy, "-f", "svg", "-o", dir, "--json"]);
    expect("dropped" in JSON.parse(s.stdout).results[0]).toBe(false);
    expect(s.stderr).not.toContain("note:");
  }, 60000);

  it("reports a user-source error per file and aggregates exit 2", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const good = join(dir, "good.arch");
    const bad = join(dir, "bad.arch");
    writeFileSync(good, 'plan "G" { units mm room at (0,0) size 3000x3000 label "R" }');
    writeFileSync(bad, 'plan "B" { units mm room at (0,0) size 0x3000 }');
    const r = await run(["batch", good, bad, "-o", dir, "--json"]);
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    const failed = j.results.find((x: { input: string }) => x.input.endsWith("bad.arch"));
    expect(failed.ok).toBe(false);
    expect(failed.diagnostics[0].code).toBe("E_ROOM_SIZE");
  }, 60000);

  /**
   * The aggregation rule end to end, against the documented contract
   * (`0` ok · `1` IO/internal · `2` user-source · `3` bad usage). A batch reports ONE
   * code for many files, so which failure wins is the whole point: a wrong answer here
   * misleads every automated consumer silently.
   */
  it("aggregates one exit code over mixed inputs: user-source (2) outranks IO (1); a bad flag is 3", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-batch-"));
    const good = join(dir, "good.arch");
    const bad = join(dir, "bad.arch");
    const missing = join(dir, "absent.arch");
    writeFileSync(good, 'plan "G" { units mm room at (0,0) size 3000x3000 label "R" }');
    writeFileSync(bad, 'plan "B" { units mm room at (0,0) size 0x3000 }');

    // An unreadable input is an IO failure, not a user-source one: no diagnostics, an
    // `error` string, exit 1 — and the readable sibling still renders.
    const io = await run(["batch", good, missing, "-o", dir, "--json"]);
    expect(io.status).toBe(1);
    const ji = JSON.parse(io.stdout);
    expect(ji.ok).toBe(false);
    const absent = ji.results.find((x: { input: string }) => x.input.endsWith("absent.arch"));
    expect(absent.diagnostics).toEqual([]);
    expect(absent.error).toContain("cannot read");
    expect(ji.results.find((x: { input: string }) => x.input.endsWith("good.arch")).ok).toBe(true);

    // Both failure kinds at once: the user-source error wins, so a broken plan is never
    // hidden behind a missing-file 1.
    const mixed = await run(["batch", good, missing, bad, "-o", dir, "--json"]);
    expect(mixed.status).toBe(2);
    expect(JSON.parse(mixed.stdout).results).toHaveLength(3);

    // A flag `batch` does not declare is a usage error before any file is read.
    const usage = await run(["batch", good, "--nope", "-o", dir]);
    expect(usage.status).toBe(3);
    expect(usage.stderr).toContain('unknown flag "--nope"');
  }, 60000);
});

// ---------------------------------------------------------------------------
// The concurrency + aggregation core behind `batch`, in process.
// ---------------------------------------------------------------------------

const perFile = (over: Partial<PerFile>): PerFile => ({
  input: "a.arch",
  ok: true,
  format: "svg",
  diagnostics: [],
  source: "",
  ...over,
});

/** Yield long enough for the pool's workers to pick up their next task. */
const tick = (): Promise<void> => new Promise((r) => setImmediate(r));

describe("runPool — bounded concurrency", () => {
  it("never exceeds the limit, and returns results in INPUT order however they finish", async () => {
    const N = 6;
    const LIMIT = 2;
    // Hand-controlled deferreds rather than timers: completion order is chosen by the
    // test, so there is no wall clock to be flaky about.
    const gate = Array.from({ length: N }, () => {
      let release!: (v: number) => void;
      const promise = new Promise<number>((r) => {
        release = r;
      });
      return { promise, release };
    });
    const started: number[] = [];
    const tasks = gate.map((g, i) => async () => {
      started.push(i);
      return g.promise;
    });

    const done = runPool(tasks, LIMIT);
    // Exactly LIMIT tasks are in flight before anything resolves.
    expect(started).toEqual([0, 1]);

    // Finish 1 BEFORE 0: the freed worker takes the next task, and the out-of-order
    // completion must not reorder the results.
    gate[1]!.release(11);
    await tick();
    expect(started).toEqual([0, 1, 2]);
    gate[0]!.release(10);
    await tick();
    expect(started).toEqual([0, 1, 2, 3]);
    expect(started.length).toBeLessThan(N); // still throttled, not a free-for-all

    for (let i = 2; i < N; i++) gate[i]!.release(10 + i);
    expect(await done).toEqual([10, 11, 12, 13, 14, 15]);
    expect(started).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it("degenerate limits and an empty task list are safe", async () => {
    expect(await runPool([], 4)).toEqual([]);
    const seq: number[] = [];
    const tasks = [0, 1, 2].map((i) => async () => {
      seq.push(i);
      await tick();
      return i;
    });
    // `limit <= 0` clamps to one worker rather than deadlocking on zero.
    expect(await runPool(tasks, 0)).toEqual([0, 1, 2]);
    expect(seq).toEqual([0, 1, 2]);
    // A limit above the task count spawns at most one worker per task.
    expect(await runPool([async () => "x"], 99)).toEqual(["x"]);
  });
});

describe("aggregateExit — one code for many files", () => {
  const ok = perFile({ ok: true, output: "o.svg", bytes: 1 });
  // A compile failure carries diagnostics and NO `error` string — that absence is
  // exactly how the rule tells a user-source failure from an IO one.
  const user = perFile({
    ok: false,
    diagnostics: [{ severity: "error", code: "E_ROOM_SIZE", message: "bad size", span: { start: 0, end: 4 } }],
  });
  const io = perFile({ ok: false, error: "cannot read a.arch" });

  it("is 0 only when everything succeeded", () => {
    expect(aggregateExit([])).toBe(0);
    expect(aggregateExit([ok, ok])).toBe(0);
  });

  it("reports IO as 1, user-source as 2, and lets user-source win — in either order", () => {
    expect(aggregateExit([ok, io])).toBe(1);
    expect(aggregateExit([ok, user])).toBe(2);
    expect(aggregateExit([io, user])).toBe(2);
    expect(aggregateExit([user, io])).toBe(2);
    expect(aggregateKind([io, user], aggregateExit([io, user]))).toBe("source");
    expect(aggregateKind([ok, io], aggregateExit([ok, io]))).toBe("environment");
  });
});

describe("perFileJson — the agent-facing per-file shape", () => {
  it("carries output/bytes on success and omits the failure keys", () => {
    const j = perFileJson(perFile({ ok: true, output: "/out/a.svg", bytes: 42 }));
    expect(j).toEqual({ input: "a.arch", ok: true, format: "svg", output: "/out/a.svg", bytes: 42, diagnostics: [] });
  });

  it("projects diagnostics against the file's OWN source, and attaches the catalog fix", () => {
    const source = 'plan "P" {\n  room at (0,0) size 0x3000\n}\n';
    const d: Diagnostic = {
      severity: "error",
      code: "E_ROOM_SIZE",
      message: "zero width",
      span: { start: 13, end: 17 },
    };
    const j = perFileJson(perFile({ ok: false, diagnostics: [d], source })) as {
      diagnostics: Array<{ code: string; line: number }>;
    };
    // Line/col come from `diagnosticToJson`, so the row must be this file's line 2 —
    // proof the projection uses each result's own source, not the last one seen.
    expect(j.diagnostics[0]!.code).toBe("E_ROOM_SIZE");
    expect(j.diagnostics[0]!.line).toBe(2);

    const dep = perFileJson(perFile({ ok: false, error: "resvg not installed", errorCode: "E_PNG_DEPENDENCY" })) as {
      error: string;
      code: string;
      fix: string;
    };
    expect(dep).toHaveProperty("error_kind", "environment");
    expect(renderFailure({ error: "unexpected", diagnostics: [], levels: [] })).toBe("internal");
    expect(renderFailure({ error: "missing", errorCode: "E_PNG_DEPENDENCY", diagnostics: [], levels: [] })).toBe(
      "environment",
    );
    expect(dep.error).toBe("resvg not installed");
    expect(dep.code).toBe("E_PNG_DEPENDENCY");
    expect(typeof dep.fix).toBe("string");
  });
});
