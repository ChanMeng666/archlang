/** arch fix; arch suggest. */

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

/**
 * CLI integration for `arch fix` (T2d) and `arch suggest` (T2f). Runs the CLI
 * in-process (`test/helpers/cli.ts`) and checks the agent contract: `--json` is
 * parseable on stdout, exit codes match the documented convention, `--dry-run`
 * never writes, and both stream through stdin (`-`).
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}
function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

// A door floating off the wall (W_DOOR_OFF_WALL) — a machine-applicable fix.
const OFF_WALL = `plan "P" {
  units mm
  grid 50
  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Room"
  door id=d at (2500,9000) width 900 wall exterior
}`;

// A bedroom walled off with no window (W_ROOM_UNREACHABLE + W_BEDROOM_NO_WINDOW).
const TOPO = `plan "T" {
  units mm
  wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=part partition thickness 100 { (5000,0) (5000,5000) }
  room id=living at (0,0) size 5000x5000 label "Living"
  room id=bed at (5000,0) size 3000x5000 label "Bedroom"
  door id=entry at (2500,0) width 900 wall exterior
}`;

// A sealed building (no exterior door) — trips W_NO_ENTRANCE.
const NO_ENTRANCE = `plan "NoEntrance" {
  units mm
  grid 50
  wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
  wall id=part partition thickness 100 { (5000,0) (5000,5000) }
  room id=living at (0,0) size 5000x5000 label "Living"
  room id=bed at (5000,0) size 3000x5000 label "Bedroom"
  door id=inner on part at 50% width 900
  window id=wliv on ext at 8% width 1200
  window id=wbed on ext at 25% width 1200
}`;

describe("arch fix", () => {
  it("explains each warning instance when no fix applies", async () => {
    const linted = JSON.parse((await run(["lint", "-", "--json"], WORKSHOP)).stdout).diagnostics;
    const report = JSON.parse((await run(["fix", "-", "--dry-run", "--json"], WORKSHOP)).stdout);
    expect(report.applied).toEqual([]);
    expect(report.unfixedWarnings.map((w: { message: string }) => w.message)).toEqual(
      linted.map((w: { message: string }) => w.message),
    );
    expect(report.unfixedWarnings.filter((w: { code: string }) => w.code === "W_FURNITURE_OVERLAP")).toHaveLength(2);
    const human = await run(["fix", "-", "--dry-run"], WORKSHOP);
    for (const w of report.unfixedWarnings) {
      expect(w.reason).toMatch(/hint only|needs an author decision/);
      expect(human.stderr).toContain(`[${w.code}] ${w.message} — ${w.reason}`);
    }
  });

  it("`fix - --dry-run --json` reports the applied fixes and streams to stdout, exit 0", async () => {
    const r = await run(["fix", "-", "--dry-run", "--json"], OFF_WALL);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.passes).toBe(1);
    expect(j.applied).toHaveLength(1);
    expect(j.applied[0].code).toBe("W_DOOR_OFF_WALL");
    expect(j.applied[0].applicability).toBe("machine-applicable");
    expect(j).not.toHaveProperty("unfixedWarnings");
  }, 30000);

  it("`fix - -o -` emits the corrected source with the door attached", async () => {
    const r = await run(["fix", "-", "-o", "-"], OFF_WALL);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("door id=d on w1 at 63.889% width 900");
  }, 30000);

  it("is a no-op (exit 0) on an already-clean plan", async () => {
    const clean = 'plan "C" { units mm room at (0,0) size 4000x3000 label "R" }';
    const r = await run(["fix", "-", "--dry-run", "--json"], clean);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.passes).toBe(0);
    expect(j.applied).toHaveLength(0);
  }, 30000);
});

const WORKSHOP = `plan "Workshop" {
  units mm
  room id=main at (0,0) size 6000x4000
  room id=store at (6000,0) size 2000x4000
  wall id=rail partition thickness 100 { (6000,0) (6000,4000) }
  furniture desk id=desk at (2000,1200) size 1000x1400
  furniture table id=bench at (2600,1500) size 600x600
  furniture chair id=reader at (2600,3000) size 400x400 facing bench
  furniture chest id=box at (5400,700) size 400x700
  furniture shelf id=shelf against wall rail offset 1000 side left size 800x400
}`;

describe("arch repair output", () => {
  it("reports a stationary dependent of a safe move and identifies a room-edge anchor", async () => {
    const source = WORKSHOP.replace("2600,3000", "2850,3000").replace(
      "against wall rail offset 1000 side left",
      "against main.right offset 1000",
    );
    const report = JSON.parse((await run(["repair", "-", "--json"], source)).stdout);
    expect(report.changes.map((c: { id: string }) => c.id)).toEqual(["bench"]);
    expect(report.unresolved).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: "reader", reason: expect.stringContaining('target "bench" moved') }),
        expect.objectContaining({ id: "shelf", reason: expect.stringContaining("against main.right") }),
      ]),
    );
    expect((await run(["compile", "-", "--json"], report.source)).status).toBe(0);
  });

  it("keeps a facing target in place, reports its dependent and wall anchor, and commits independent moves", async () => {
    const source = WORKSHOP.replace("\n}", "\n  furniture stool id=spare at (2050,1150) size 300x300\n}");
    await withTmpDir(async (dir) => {
      const target = join(dir, "output.arch");
      expect((await run(["compile", "-", "--json"], source)).status).toBe(0);
      const r = await run(["repair", "-", "-o", target], source);
      expect(r.status).toBe(0);
      expect(r.stderr).toMatch(/bench: .*E_FACING_MISS.*reader/);
      expect(r.stderr).toMatch(/shelf: .*against wall rail/);
      expect(r.stderr).toContain("moved spare");
      expect((await run(["compile", target, "--json"])).status).toBe(0);
      const output = readFileSync(target, "utf8");
      expect(output).toContain("facing bench");
      expect(output).toContain("against wall rail");
      expect(output.match(/\bfurniture\b/g)).toHaveLength(6);
      expect(output.match(/\broom id=/g)).toHaveLength(2);
      expect((await run(["repair", "-"], output)).stdout).toBe(output);
    });
  });

  it("refuses invalid source on stdout and leaves absent and existing destinations alone", async () => {
    const invalid = WORKSHOP.replace("facing bench", "facing missing");
    await withTmpDir(async (dir) => {
      const target = join(dir, "output.arch");
      const refused = await run(["repair", "-", "-o", target], invalid);
      expect(refused.status).toBe(2);
      expect(refused.stderr).toContain("E_FACING_TARGET");
      expect(existsSync(target)).toBe(false);
      writeFileSync(target, "original bytes");
      expect((await run(["repair", "-", "-o", target], invalid)).status).toBe(2);
      expect(readFileSync(target, "utf8")).toBe("original bytes");
      const stream = await run(["repair", "-"], invalid);
      expect(stream.status).toBe(2);
      expect(stream.stdout).toBe("");
    });
  });
});

describe("arch suggest", () => {
  it("`suggest - --json` returns candidate statements for the topology faults, exit 0", async () => {
    const r = await run(["suggest", "-", "--json"], TOPO);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    const codes = j.suggestions.map((s: { code: string }) => s.code);
    expect(codes).toContain("W_ROOM_UNREACHABLE");
    expect(codes).toContain("W_BEDROOM_NO_WINDOW");
    const unreach = j.suggestions.find((s: { code: string }) => s.code === "W_ROOM_UNREACHABLE");
    expect(unreach.candidates[0].insertText).toMatch(/^door on \w+ at [\d.]+% width \d+$/);
  }, 30000);

  it("`suggest - --json` surfaces the new W_NO_ENTRANCE kind, exit 0", async () => {
    const r = await run(["suggest", "-", "--json"], NO_ENTRANCE);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    const codes = j.suggestions.map((s: { code: string }) => s.code);
    expect(codes).toContain("W_NO_ENTRANCE");
  }, 30000);
});
