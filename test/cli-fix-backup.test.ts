/** arch fix — safe retries (--backup / diff preview). */

import { existsSync, lstatSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { shouldPreviewNextFix } from "../src/cli/commands-author.js";
import { runArch } from "./helpers/cli.js";

/**
 * `arch fix`'s mutation boundary (WP4). `fix` rewrites the input file IN PLACE by
 * default — the CLI's one destructive act — so the contract an agent relies on is that
 * the rewrite is *previewable* (a unified diff on stderr, and under `--dry-run` nothing
 * is written) and *reversible* (`--backup` keeps the original bytes), while a plain
 * `fix` still leaves no `.bak` litter behind.
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}
function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

// A door floating off the wall (W_DOOR_OFF_WALL) — one machine-applicable fix, so
// `fix` always rewrites this source.
const OFF_WALL = `plan "P" {
  units mm
  grid 50
  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Room"
  door id=d at (2500,9000) width 900 wall exterior
}`;

let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "arch-fix-"));
  file = join(dir, "broken.arch");
  writeFileSync(file, OFF_WALL, "utf8");
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("arch fix — safe retries (--backup / diff preview)", () => {
  const chains = `plan "P" {
  room at (0,0) size 4000x2000
  room at (0,-400) size 4000x200
  room at (0,-1200) size 4000x200
  dim (0,0)->(4000,0) offset 500
  dim (0,-800)->(4000,-800) offset 300
  dim (0,-1576)->(4000,-1576) offset 300
}
`;
  it("only suggests another run when an automatic edit remains at the pass limit", async () => {
    const preview = await run(["fix", "-", "--dry-run"], chains);
    expect(preview.status).toBe(0);
    expect(preview.stderr).toContain("run fix again on the result");
    const done = chains.replace("(0,-1200)", "(0,-1000)");
    const report = await run(["fix", "-", "--dry-run", "--json"], done);
    expect(report.status).toBe(0);
    expect(JSON.parse(report.stdout)).toMatchObject({ passes: 4, unresolved: [], wrote: false });
    expect(JSON.parse(report.stdout)).not.toHaveProperty("canContinue");
  });

  it("skips the preview when a full run has cycled back to its input", () => {
    const changed = chains.replace("offset 500", "offset 600");
    expect(shouldPreviewNextFix(chains, chains, 4, false)).toBe(false);
    expect(shouldPreviewNextFix(chains, changed, 4, false)).toBe(true);
    expect(shouldPreviewNextFix(chains, changed, 3, false)).toBe(false);
    expect(shouldPreviewNextFix(chains, changed, 4, true)).toBe(false);
  });

  it("withholds the hint when the next edit would break a hard keep", async () => {
    // Each spelling repair exposes the next. Only the parsed door can be moved to the wall.
    const plan = (door: string) => `plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=a at (0,0) size 6000x4000
  ${door}
  keep offset d from a.top 600
}
`;
    const input = plan("dooor id=d at (3000,600) wall shell hinge lft swing outt widht 900");
    const corrected = plan("door id=d at (3000,600) wall shell hinge left swing out width 900");
    writeFileSync(file, input);
    const fix = async () => {
      const result = await run(["fix", file, "--unsafe", "--json"]);
      expect(result.status).toBe(0);
      return JSON.parse(result.stdout);
    };
    const first = await fix();
    expect(first).toMatchObject({ passes: 4, wrote: true, unresolved: ["W_DOOR_OFF_WALL"] });
    expect(first).not.toHaveProperty("canContinue");
    expect(first).not.toHaveProperty("stopReason");
    expect(readFileSync(file)).toEqual(Buffer.from(corrected));

    const retry = await fix();
    expect(retry).toMatchObject({ passes: 0, wrote: false, stopReason: expect.stringContaining("break a hard keep") });
    expect(readFileSync(file)).toEqual(Buffer.from(corrected));
  });

  it("reports another applicable fix at the pass limit without applying it", async () => {
    const partial = chains
      .replace("(0,0)->(4000,0)", "(4000, 0)->(0, 0)")
      .replace("(0,-800)->(4000,-800)", "(4000, -800)->(0, -800)")
      .replaceAll("offset 300", "offset 476");
    const complete = partial.replace("(0,-1576)->(4000,-1576)", "(4000, -1576)->(0, -1576)");
    writeFileSync(file, chains);
    const fix = async () => {
      const result = await run(["fix", file, "--json"]);
      expect(result.status).toBe(0);
      return JSON.parse(result.stdout);
    };
    const first = await fix();
    expect(first).toMatchObject({ ok: true, passes: 4, wrote: true, unresolved: ["W_DIM_INSIDE"], canContinue: true });
    expect(readFileSync(file)).toEqual(Buffer.from(partial));
    const second = await fix();
    expect(second).toMatchObject({ passes: 1, wrote: true, unresolved: [] });
    expect(second).not.toHaveProperty("canContinue");
    expect(readFileSync(file)).toEqual(Buffer.from(complete));
    const stable = await fix();
    expect(stable).toMatchObject({ passes: 0, wrote: false });
    expect(stable).not.toHaveProperty("canContinue");
    expect(readFileSync(file)).toEqual(Buffer.from(complete));
  });

  it("refuses undecodable input before backup but backs up an existing output verbatim", async () => {
    const original = Buffer.concat([Buffer.from('plan "P" { room at (0,0) size 3000x4000 } #'), Buffer.from([255])]);
    writeFileSync(file, original);
    const refused = await run(["finish", file, "--backup", "--json"]);
    expect(refused.status).toBe(2);
    expect(JSON.parse(refused.stdout)).toMatchObject({ reason: "invalid-text", wrote: false });
    expect(readFileSync(file)).toEqual(original);
    expect(existsSync(file + ".bak")).toBe(false);

    const finish = await run(["finish", "-", "-o", file, "--backup", "--json"], OFF_WALL);
    expect(finish.status).toBe(0);
    expect(JSON.parse(finish.stdout).wrote).toBe(true);
    expect(readFileSync(file + ".bak")).toEqual(original);

    const target = join(dir, "other.arch");
    const binary = Buffer.from([0, 128, 255, 13, 10]);
    writeFileSync(target, binary);
    const fix = await run(["fix", "-", "-o", target, "--backup", "--json"], OFF_WALL);
    expect(fix.status).toBe(0);
    expect(readFileSync(target, "utf8")).toContain("door id=d on w1 at");
    expect(readFileSync(target + ".bak")).toEqual(binary);
  });

  it("stops at identical text and counts only the real edit in a mixed pass", async () => {
    const stuck = `wall id=w exterior thickness 100 height 900 { (0,0) (5000,0) }
window on w at 50% width 800 head 900`;
    const source = (extra: string) => `plan "家" {\n${stuck}\n${extra}}\n`;
    const preview = async (extra: string) => {
      const r = await run(["fix", "-", "--dry-run", "--json"], source(extra));
      expect(r.status).toBe(2);
      return JSON.parse(r.stdout);
    };
    const empty = await preview("");
    expect(empty).toMatchObject({ passes: 0, applied: [], wrote: false });
    expect(empty.output_hash).toBe(empty.source_hash);
    expect(empty).not.toHaveProperty("diff");
    expect(empty.unresolved).toContain("E_SILL_ABOVE_HEAD");

    const mixed = await preview(`wall id=v exterior thickness 100 height 2000 { (0,4000) (5000,4000) }
window on v at 50% width 800 head 2400
`);
    expect(mixed.passes).toBe(1);
    expect(mixed.applied).toEqual([expect.objectContaining({ title: expect.stringContaining("2000 mm") })]);
    expect(mixed.diff).toContain("+window on v at 50% width 800 head 2000");
  });

  it("`--backup` keeps the original bytes in <file>.bak and still fixes the file", async () => {
    const r = await run(["fix", file, "--backup"]);
    expect(r.status).toBe(0);

    const bak = `${file}.bak`;
    expect(existsSync(bak)).toBe(true);
    expect(readFileSync(bak, "utf8")).toBe(OFF_WALL);

    const fixed = readFileSync(file, "utf8");
    expect(fixed).not.toBe(OFF_WALL);
    expect(fixed).toContain("door id=d on w1 at");
    expect(r.stderr).toContain("backup: ");
  }, 30000);

  // Creating symlinks is privilege-dependent on Windows.
  it.skipIf(process.platform === "win32")(
    "`--backup` refuses a backup path that is a symbolic link and writes nothing",
    async () => {
      const victim = join(dir, "victim.txt");
      const backup = `${file}.bak`;
      writeFileSync(victim, "sentinel\n");
      symlinkSync(victim, backup);

      const r = await run(["fix", file, "--backup"]);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("symbolic link");
      expect(readFileSync(victim, "utf8")).toBe("sentinel\n");
      expect(lstatSync(backup).isSymbolicLink()).toBe(true);
      expect(readFileSync(file, "utf8")).toBe(OFF_WALL);
    },
    30000,
  );

  it("without `--backup` no .bak file is created (no litter)", async () => {
    const r = await run(["fix", file]);
    expect(r.status).toBe(0);
    expect(readFileSync(file, "utf8")).not.toBe(OFF_WALL); // it did rewrite
    expect(existsSync(`${file}.bak`)).toBe(false);
  }, 30000);

  it("`--dry-run` prints the unified diff on stderr and leaves the file byte-identical", async () => {
    const r = await run(["fix", file, "--dry-run"]);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("@@");
    expect(r.stderr).toContain("-  door id=d at (2500,9000) width 900 wall exterior");
    expect(r.stderr).toContain("+  door id=d on w1 at");
    expect(r.stderr).toContain("(dry run — nothing written)");

    expect(readFileSync(file, "utf8")).toBe(OFF_WALL);
    expect(existsSync(`${file}.bak`)).toBe(false);
  }, 30000);

  it("`--json` carries wrote/target/diff (+ backup with --backup)", async () => {
    const r = await run(["fix", file, "--backup", "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.wrote).toBe(true);
    expect(j.target).toBe(file);
    expect(j.backup).toBe(`${file}.bak`);
    expect(j.diff).toContain("@@");
    expect(j.diff).toContain("+  door id=d on w1 at");
    // Append-only: the pre-existing fields are untouched.
    expect(j.passes).toBe(1);
    expect(j.applied[0].code).toBe("W_DOOR_OFF_WALL");
  }, 30000);

  it("`--dry-run --json` reports wrote:false with the diff it would have written", async () => {
    const r = await run(["fix", file, "--dry-run", "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.wrote).toBe(false);
    expect(j.target).toBe(file);
    expect(j.backup).toBeUndefined();
    expect(j.diff).toContain("@@");
    expect(readFileSync(file, "utf8")).toBe(OFF_WALL);
  }, 30000);

  it("an already-clean plan writes nothing, backs up nothing, and emits no diff", async () => {
    const clean = join(dir, "clean.arch");
    const src = 'plan "C" { units mm room at (0,0) size 4000x3000 label "R" }';
    writeFileSync(clean, src, "utf8");

    const r = await run(["fix", clean, "--backup", "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.wrote).toBe(false);
    expect(j.diff).toBeUndefined();
    expect(j.backup).toBeUndefined();
    expect(existsSync(`${clean}.bak`)).toBe(false);
    expect(readFileSync(clean, "utf8")).toBe(src);
  }, 30000);
});
