/** arch fix; arch suggest. */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { repair } from "../src/repair.js";
import * as checker from "../src/repair-check.js";
import * as core from "../src/index.js";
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
  it("explains the author values required by a placeholder warning even under --unsafe", async () => {
    // Built-in placeholder producers currently report errors. Supply a warning at
    // the lint boundary to exercise the CLI's warning-only contract for this tier.
    const lint = vi.spyOn(core, "lint").mockReturnValueOnce([
      {
        severity: "warning",
        code: "W_DIM_INSIDE",
        message: "Choose an offset",
        fixes: [{ title: "set offset <mm>", applicability: "has-placeholders", edits: [] }],
      },
    ]);
    try {
      const source = 'plan "P" { room at (0,0) size 3000x2000 }';
      const report = JSON.parse((await run(["fix", "-", "--json", "--unsafe"], source)).stdout);
      expect(report.applied).toEqual([]);
      expect(report.unfixedWarnings).toEqual([
        {
          code: "W_DIM_INSIDE",
          message: "Choose an offset",
          reason: "needs values from the author: set offset <mm>",
        },
      ]);
    } finally {
      lint.mockRestore();
    }
  });
  it("identifies the warning edit that needs --unsafe review", async () => {
    // At 60% of 1000 the right jamb would be at 1050. A tie alone
    // cannot make a door extending past the wall a reviewable edit.
    const short = `plan "Tie" {
      wall id=a partition thickness 100 { (0,0) (1000,0) }
      wall id=b partition thickness 100 { (1000,0) (1000,800) }
      door id=d at (600,400) width 900
    }`;
    const warning = core.compile(short).diagnostics.find((d) => d.code === "W_DOOR_OFF_WALL");
    expect(warning).toBeDefined();
    expect(warning?.fixes).toBeUndefined();
    const source = `plan "Tie" {
      wall id=a partition thickness 100 { (0,0) (3000,0) }
      wall id=b partition thickness 100 { (3000,0) (3000,3000) }
      door id=d at (1500,1500) width 900
    }`;
    const report = JSON.parse((await run(["fix", "-", "--json"], source)).stdout);
    expect(report.applied).toEqual([]);
    expect(report.unfixedWarnings).toContainEqual(
      expect.objectContaining({
        code: "W_DOOR_OFF_WALL",
        reason: expect.stringContaining("needs review (--unsafe)"),
      }),
    );
  });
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

function tableGroups(count: number, facesTable: (i: number) => boolean): string {
  const pieces = Array.from({ length: count }, (_, i) => {
    const x = 2000 + (i % 32) * 3500;
    const y = 1200 + Math.floor(i / 32) * 4500;
    return `furniture desk id=d${i} at (${x},${y}) size 1000x1400
      furniture table id=t${i} at (${x + 600},${y + 300}) size 600x600
      ${facesTable(i) ? `furniture chair id=c${i} at (${x + 600},${y + 1800}) size 400x400 facing t${i}` : ""}`;
  });
  return `plan "Tables" { room id=main at (0,0) size 116000x${3200 + Math.ceil(count / 32) * 4500}
    ${pieces.join("\n")}
  }`;
}

describe("arch repair output", () => {
  it("distinguishes moves and refusals for the same id on different levels", async () => {
    await withTmpDir(async (cwd) => {
      const floor = (thickness: number, y: number) =>
        `    wall exterior thickness ${thickness} { (0,0) (4000,0) }
    furniture id=f sofa at (500,${y}) size 1000x500
    furniture id=g sofa at (2000 + 0,0) size 1000x500`;
      const plan = (a: number, b: number) =>
        `plan "P" {\n  level 0 {\n${floor(200, a)}\n  }\n  level 2 {\n${floor(300, b)}\n  }\n}\n`;
      const file = join(cwd, "p.arch");
      const output = join(cwd, "out.arch");
      writeFileSync(file, plan(0, 0));
      const result = await runArch(["repair", "p.arch", "-o", "out.arch"], { cwd });
      expect(result.status).toBe(0);
      expect(readFileSync(file)).toEqual(Buffer.from(plan(0, 0)));
      expect(readFileSync(output)).toEqual(Buffer.from(plan(100, 150)));
      expect(result.stderr).toContain("moved f (level 0) (500,0) → (500,100)");
      expect(result.stderr).toContain("moved f (level 2) (500,0) → (500,150)");
      for (const n of [0, 2]) expect(result.stderr).toContain(`⚠ g (level ${n}): penetrates wall`);

      const single = `plan "P" {\n${floor(200, 0)}\n}\n`;
      const flat = await run(["repair", "-"], single);
      expect(flat.status).toBe(0);
      expect(flat.stdout).toBe(`plan "P" {\n${floor(200, 100)}\n}\n`);
      expect(flat.stderr).toBe(
        '  moved f (500,0) → (500,100) — pushed clear of wall "exterior_1"\n' +
          '  ⚠ g: penetrates wall "exterior_1" — its coordinates are expressions, so rewriting them would discard that arithmetic — adjust the source\n',
      );
      const oneLevel = await run(["repair", "-"], `plan "P" {\n  level -1 {\n${floor(200, 0)}\n  }\n}\n`);
      expect(oneLevel.status).toBe(0);
      expect(oneLevel.stderr).toBe(flat.stderr);
    });
  });

  it("isolates one facing break among 128 independent overlap repairs with logarithmically many checks", () => {
    const pairs = 128;
    const pieces = Array.from({ length: pairs }, (_, i) => {
      const x = 2000 + (i % 16) * 3500;
      const y = 1200 + Math.floor(i / 16) * 4500;
      return `furniture desk id=d${i} at (${x},${y}) size 1000x1400
      furniture table id=t${i} at (${x + 600},${y + 300}) size 600x600`;
    });
    const source = `plan "Tables" {
      room id=main at (0,0) size 60000x40000
      ${pieces.join("\n")}
      furniture chair id=reader at (2600,3000) size 400x400 facing t0
    }`;
    const checks = vi.spyOn(checker, "repairErrors");
    try {
      const r = repair(source);
      expect(r.changes.map((c) => c.id)).toEqual(Array.from({ length: pairs - 1 }, (_, i) => `t${i + 1}`));
      expect(r.unresolved).toContainEqual(
        expect.objectContaining({ id: "t0", reason: expect.stringContaining("E_FACING_MISS") }),
      );
      // One failed batch and the final pass retrying the single refused move.
      expect(checks.mock.calls.length).toBeGreaterThan(0);
      expect(checks.mock.calls.length).toBeLessThanOrEqual(3 + 2 * Math.ceil(Math.log2(pairs)) + 3);
    } finally {
      checks.mockRestore();
    }
  });

  it("attributes 300 independent facing misses in a constant number of full-plan checks", () => {
    const source = tableGroups(300, () => true);
    const checks = vi.spyOn(checker, "repairErrors");
    try {
      const r = repair(source);
      expect(r.source).toBe(source);
      expect(r.changes).toEqual([]);
      expect(r.unresolved.filter((u) => u.reason.includes("E_FACING_MISS")).map((u) => u.id)).toEqual(
        Array.from({ length: 300 }, (_, i) => `t${i}`),
      );
      // All errors fit in one diagnostics list. The proposal and bare reprint suffice, independent of G.
      expect(checks.mock.calls.length).toBeGreaterThan(0);
      expect(checks.mock.calls.length).toBeLessThanOrEqual(2);
    } finally {
      checks.mockRestore();
    }
  });

  it("confirms the 150 independent moves left in a mixed batch together", () => {
    const checks = vi.spyOn(checker, "repairErrors");
    try {
      const r = repair(tableGroups(300, (i) => i % 2 === 0));
      expect(r.changes.map((c) => c.id)).toEqual(Array.from({ length: 150 }, (_, i) => `t${2 * i + 1}`));
      expect(r.unresolved.filter((u) => u.reason.includes("E_FACING_MISS")).map((u) => u.id)).toEqual(
        Array.from({ length: 150 }, (_, i) => `t${2 * i}`),
      );
      expect(checks.mock.calls.length).toBeGreaterThan(0);
      expect(checks.mock.calls.length).toBeLessThanOrEqual(4);
      expect(core.compile(r.source).errors).toEqual([]);
    } finally {
      checks.mockRestore();
    }
  }, 60_000);

  it("attributes a moving chair's own facing clause on its storey after reprinting", () => {
    const floor = `room id=main at (0,0) size 6000x4000
      furniture desk id=desk at (2000,1200) size 1000x1400
      furniture chair id=reader at (2600,1500) size 600x600 facing bench
      furniture table id=bench at (2600,3000) size 400x400`;
    const r = repair(`plan "二层" {
      level 0 { ${floor} }
      level 1 { ${floor.replace(" facing bench", "")} }
    }`);
    expect(r.changes.map((c) => [c.level, c.id])).toEqual([[1, "reader"]]);
    expect(r.unresolved.filter((u) => u.reason.includes("E_FACING_MISS")).map((u) => [u.level, u.id])).toEqual([
      [0, "reader"],
    ]);
    expect(core.compile(r.source).errors).toEqual([]);
  });

  it("bounds unlocated failures and reuses a failed parent when the left half is safe", () => {
    const check = checker.repairErrors;
    // Model a plan-wide diagnostic with no attributable span. Keep the real failing
    // candidates so that a mistaken acceptance still fails the final compile.
    const checks = vi.spyOn(checker, "repairErrors").mockImplementation((source) => {
      const result = check(source);
      return { ...result, errors: result.errors.map((d) => ({ ...d, span: undefined })) };
    });
    try {
      const source = tableGroups(64, (i) => i >= 32);
      const r = repair(source);
      expect(r.changes.map((c) => c.id)).toEqual(Array.from({ length: 32 }, (_, i) => `t${i}`));
      expect(r.unresolved.some((u) => u.reason.includes("16-check limit"))).toBe(true);
      // The second pass retries the 32 refused moves on top of the 32 accepted ones.
      // Each pass starts at the same full proposal and may check it only once.
      const sources = checks.mock.calls.map(([s]) => s);
      expect(sources.slice(0, 16).filter((s) => s === sources[0])).toHaveLength(1);
      expect(sources.filter((s) => s === sources[0])).toHaveLength(2);
      expect(sources.length).toBeLessThanOrEqual(2 * 16);
      expect(core.compile(r.source).errors).toEqual([]);
    } finally {
      checks.mockRestore();
    }
  });

  it("retains a safe core move on an input already over the drawing limit and explains the CLI refusal", async () => {
    const source = WORKSHOP.replace("2600,3000", "2850,3000").replace(
      "units mm",
      `units mm\n  notes "${"y".repeat(20_000)}"`,
    );
    const r = repair(source);
    expect(r.changes.map((c) => c.id)).toEqual(["bench"]);
    expect(r.unresolved.some((u) => u.reason.includes("reprinting"))).toBe(false);
    for (const src of [source, r.source]) {
      const result = await run(["compile", "-", "--json"], src);
      expect(result.status).toBe(2);
      expect(result.stdout).toContain("E_DRAWING_LIMIT");
    }
    const stream = await run(["repair", "-"], source);
    expect(stream.status).toBe(2);
    expect(stream.stdout).toBe(source);
    expect(stream.stderr).toContain("the input does not compile: E_DRAWING_LIMIT");
    expect(stream.stderr).toContain("shelf:");
  });

  it("repairs local statements with imports and never edits matching module spans (RM9.772)", async () => {
    await withTmpDir(async (dir) => {
      const input = join(dir, "p.arch");
      const target = join(dir, "out.arch");
      const dependency = join(dir, "a.arch");
      const local = "furniture sofa at (800,50) size 1200x700";
      const source = `plan "P" {
        import "a.arch": box
        wall exterior thickness 200 { (0,0) (6000,0) }
        ${local}
      }`;
      writeFileSync(dependency, 'plan "A" { component box() {} }');
      writeFileSync(input, source);
      const preview = JSON.parse((await run(["repair", input, "--json"])).stdout);
      expect(preview.changes.map((c: core.RepairChange) => c.to)).toEqual([{ x: 800, y: 100 }]);
      expect(preview.unresolved).toEqual([]);
      expect((await run(["repair", input, "-o", target])).status).toBe(0);
      expect(readFileSync(target, "utf8")).toBe(preview.source);
      expect(JSON.parse((await run(["lint", target, "--json"])).stdout).diagnostics).toEqual([]);

      // A module's offsets can equal a local statement's, even in the same category.
      const caller = source.replace(local, `box()\n        ${local}`);
      const other = "furniture sofa at (3800,5) size 1200x700";
      const mod = 'plan "A" { component box() {'.padEnd(caller.indexOf(local)) + other + " } }";
      expect(other.length).toBe(local.length);
      const world = core.makeVirtualWorld({ "a.arch": mod });
      const fixed = repair(caller, world);
      expect(fixed.changes.map((c) => c.to)).toEqual([{ x: 800, y: 100 }]);
      expect(fixed.unresolved).toHaveLength(1);
      expect(fixed.unresolved[0]?.reason).toContain("imported");
      expect(fixed.unresolved[0]?.span).toBeUndefined();
      expect(core.compile(fixed.source, { world }).errors).toEqual([]);
      expect(core.lint(fixed.source, { world }).map((d) => d.code)).toEqual(["W_FURNITURE_WALL_COLLISION"]);
      expect(repair(fixed.source, world).changed).toBe(false);
      expect(repair(caller).unresolved[0]?.reason).toContain("does not resolve");
      writeFileSync(dependency, mod);
      writeFileSync(input, caller);
      expect((await run(["repair", input, "-o", target])).status).toBe(0);
      expect(readFileSync(target, "utf8")).toBe(fixed.source);
      expect(readFileSync(dependency, "utf8")).toBe(mod);

      // A placed import still takes up space on the caller's floor.
      const occupied = core.makeVirtualWorld({
        "a.arch": 'plan "A" { component box() { furniture table at (0,0) size 500x500 } }',
      });
      const overlap = `plan "P" {
        import "a.arch": box
        place box() as pair at (500,500)
        furniture table at (900,500) size 500x500
      }`;
      expect(core.lint(overlap, { world: occupied }).map((d) => d.code)).toContain("W_FURNITURE_OVERLAP");
      const moved = repair(overlap, occupied);
      expect(moved.changes.map((c) => c.to)).toEqual([{ x: 1000, y: 500 }]);
      expect(core.compile(moved.source, { world: occupied }).errors).toEqual([]);
      expect(core.lint(moved.source, { world: occupied })).toEqual([]);
    });
  });

  it("resolves ../shared/x.arch under --import-root and identifies a broken destination import", async () => {
    await withTmpDir(async (dir) => {
      const plans = join(dir, "plans");
      const shared = join(dir, "shared");
      mkdirSync(plans);
      mkdirSync(shared);
      writeFileSync(join(shared, "x.arch"), 'plan "X" { component box() { room at (0,0) size 3000x3000 } }');
      const source = 'plan "P" {\n  import "../shared/x.arch": box\n  box()\n}';
      const input = join(plans, "main.arch");
      const target = join(plans, "out.arch");
      writeFileSync(input, source);
      const refused = await run(["repair", input, "-o", target]);
      expect(refused.status).toBe(2);
      expect(refused.stderr).toContain("the input does not compile: E_IMPORT_OUTSIDE_ROOT");
      expect(existsSync(target)).toBe(false);
      expect((await run(["repair", input, "-o", target, "--import-root", dir])).status).toBe(0);
      expect(readFileSync(target, "utf8")).toBe(source);
      expect((await run(["compile", target, "--json", "--import-root", dir])).status).toBe(0);
      const relocated = await run(["repair", input, "-o", join(dir, "out.arch"), "--import-root", dir]);
      expect(relocated.status).toBe(2);
      expect(relocated.stderr).toContain("writing at the destination would produce E_IMPORT_");
    });
  });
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
      expect(r.stderr).toContain("bench: proposed move: separated from an overlapping piece");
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
      expect(refused.stderr).toContain("the input does not compile: E_FACING_TARGET");
      expect(refused.stderr).toContain("the plan does not resolve");
      expect(existsSync(target)).toBe(false);
      writeFileSync(target, "original bytes");
      expect((await run(["repair", "-", "-o", target], invalid)).status).toBe(2);
      expect(readFileSync(target, "utf8")).toBe("original bytes");
      const stream = await run(["repair", "-"], invalid);
      expect(stream.status).toBe(2);
      // Match fmt: a redirected refusal preserves the UTF-8-decoded source.
      expect(stream.stdout).toBe(invalid);
    });
  });

  it("attributes a failed repair proposal to the move even when -o changes directories", async () => {
    // With the chair farther right, repair proposes moving the bench to x=3000.
    // Feed that proposal to the CLI with the original chair, bypassing only the
    // core's own veto. The actual compiler must catch the broken facing relation.
    const proposal = repair(WORKSHOP.replace("2600,3000", "2850,3000"));
    expect(proposal.changes).toMatchObject([{ id: "bench", to: { x: 3000, y: 1500 } }]);
    const moved = WORKSHOP.replace("2600,1500", "3000,1500");
    const stub = vi.spyOn(core, "repair").mockReturnValueOnce({ ...proposal, source: moved });
    try {
      await withTmpDir(async (dir) => {
        const target = join(dir, "out/main.arch");
        const r = await run(["repair", "-", "-o", target], WORKSHOP);
        expect(r.status).toBe(2);
        expect(r.stderr).toContain("moving bench would produce E_FACING_MISS");
        expect(r.stderr).not.toContain("writing at the destination");
        expect(existsSync(target)).toBe(false);
      });
    } finally {
      stub.mockRestore();
    }
  });
});

describe("arch suggest", () => {
  it("distinguishes a resolve error from a valid plan with no candidates", async () => {
    const suggest = async (width: number) => {
      const r = await run(["suggest", "-", "--json"], `plan "P" { room at (0,0) size ${width}x3000 }`);
      expect(r.status).toBe(0);
      return JSON.parse(r.stdout);
    };
    const bad = await suggest(0);
    expect(bad).toMatchObject({ ok: false, error_kind: "source", suggestions: [] });
    expect(bad.diagnostics.map((d: { code: string }) => d.code)).toEqual(["E_ROOM_SIZE"]);
    expect(await suggest(4000)).toEqual({ ok: true, suggestions: [] });
  });

  it("resolves the plan's own imports before offering suggestions", async () => {
    await withTmpDir(async (dir) => {
      const path = join(dir, "main.arch");
      writeFileSync(path, 'plan "P" {\n  import "x.arch": box\n  box()\n}');
      writeFileSync(join(dir, "x.arch"), 'plan "X" { component box() { room at (0,0) size 3000x3000 } }');
      const r = await run(["suggest", path, "--json"]);
      expect(JSON.parse(r.stdout)).toEqual({ ok: true, suggestions: [] });
    });
  });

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
