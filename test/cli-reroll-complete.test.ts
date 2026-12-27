/** arch reroll — `complete` reports whether the work budget let the search finish (card RM9.157). */

import { mkTmp } from "./helpers/tmp.js";
import { readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { rerollChecked } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});
function seed(src: string): string {
  const dir = mkTmp("reroll-complete-");
  dirs.push(dir);
  const file = join(dir, "plan.arch");
  writeFileSync(file, src);
  return file;
}

/** Three equally spaced windows: one proven loop, well inside the budget. */
const SMALL = `plan "S" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (9000,0) }
  window at (500,0) width 600 wall w
  window at (1500,0) width 600 wall w
  window at (2500,0) width 600 wall w
}
`;

/** The 64 KiB three-window-run plan of `test/reroll-budget.test.ts`: one proof spends the whole budget. */
function heavy(): string {
  const lines: string[] = [];
  let len = 0;
  for (let k = 0; len < 64 * 1024; k++) {
    const row = Math.floor(k / 8);
    const x0 = (k % 8) * 4000;
    const y = row * 2000;
    const g: string[] = [];
    if (k % 8 === 0) g.push(`  wall id=w${row} exterior thickness 200 { (0,${y}) (32000,${y}) }`);
    for (let i = 0; i < 3; i++) g.push(`  window at (${x0 + 500 + i * 1000},${y}) width 600 wall w${row}`);
    g.push(`  window id=s${k} at (${x0 + 3500},${y}) width 600 wall w${row}`);
    for (const l of g) len += l.length + 1;
    lines.push(...g);
  }
  return `plan "Windows" {\n  units mm\n${lines.join("\n")}\n}\n`;
}

describe("arch reroll --json: complete", () => {
  it("a plan under the budget reports complete: true", async () => {
    const r = await runArch(["reroll", seed(SMALL), "--json"]);
    const out = JSON.parse(r.stdout);
    expect(r.status).toBe(0);
    expect(out.suggestions).toHaveLength(1);
    expect(out.complete).toBe(true);
    // A complete run prints no budget note.
    const human = await runArch(["reroll", seed(SMALL)]);
    expect(human.stderr).not.toContain("work budget");
  });

  it("a plan that hits the budget reports complete: false, as the core does", async () => {
    const src = heavy();
    const file = seed(src);
    const r = await runArch(["reroll", file, "--json"]);
    const out = JSON.parse(r.stdout);
    expect(r.status).toBe(0);
    expect(out.complete).toBe(false);
    expect(out.suggestions).toEqual(rerollChecked(src).suggestions);
    // The human output says so too, on stderr.
    const human = await runArch(["reroll", file]);
    expect(human.stderr).toContain("work budget");
  }, 120_000);

  it("--write reports it as well", async () => {
    const r = await runArch(["reroll", seed(SMALL), "--write", "--json"]);
    expect(JSON.parse(r.stdout).complete).toBe(true);
  });

  it("--write on a plan that hits the budget reports complete: false and still writes what was proven", async () => {
    const file = seed(heavy());
    const r = await runArch(["reroll", file, "--write", "--json"]);
    const out = JSON.parse(r.stdout);
    expect(r.status).toBe(0);
    expect(out.complete).toBe(false);
    expect(out.ok).toBe(true);
    expect(out.wrote).toBe(true);
    expect(out.applied).toBeGreaterThanOrEqual(1);
  }, 120_000);
});

describe("arch reroll --json: a plan with errors (card RM9.179)", () => {
  const BROKEN = 'plan "B" { room at (0,0) size 0x0 }';

  it("is refused: ok:false, its diagnostics, exit 2, never an empty all-clear", async () => {
    const r = await runArch(["reroll", seed(BROKEN), "--json"]);
    const out = JSON.parse(r.stdout);
    expect(r.status).toBe(2);
    expect(out).toMatchObject({ ok: false, complete: true, suggestions: [] });
    expect(out.error_kind).toBe("source");
    expect(out.diagnostics.map((d: { code: string }) => d.code)).toEqual(["E_ROOM_SIZE"]);
  });

  it("--write refuses it the same way and writes nothing", async () => {
    const file = seed(BROKEN);
    const r = await runArch(["reroll", file, "--write", "--json"]);
    const out = JSON.parse(r.stdout);
    expect(r.status).toBe(2);
    expect(out).toMatchObject({
      ok: false,
      error_kind: "source",
      complete: true,
      wrote: false,
      applied: 0,
      skipped: 0,
    });
    expect(basename(out.target)).toBe("plan.arch");
    expect(out.diagnostics.map((d: { code: string }) => d.code)).toEqual(["E_ROOM_SIZE"]);
    expect(readFileSync(file, "utf8")).toBe(BROKEN);
  });

  it("human mode says so on stderr and exits 2", async () => {
    const r = await runArch(["reroll", seed(BROKEN)]);
    expect(r.status).toBe(2);
    expect(r.stderr).toContain("not rerolled");
    expect(r.stdout).toBe("");
  });
});

it("fmt and reroll refuse --write on stdin before requesting its bytes", async () => {
  const file = seed(SMALL);
  const cwd = dirname(file);
  for (const cmd of ["fmt", "reroll"]) {
    for (const input of [SMALL, "?"]) {
      let read = false;
      const r = await runArch([cmd, "-", "--write", "--json"], {
        cwd,
        get input() {
          read = true;
          return input;
        },
      });
      expect([r.status, r.stdout, read], cmd).toEqual([3, "", false]);
      expect(r.stderr).toContain("--write");
      expect(readdirSync(cwd)).toEqual(["plan.arch"]);
      expect(readFileSync(file)).toEqual(Buffer.from(SMALL));
    }
  }
});

it("complete takes non-negative safe UTF-16 offsets without rounding", async () => {
  const input = 'plan "🏠" {}';
  const file = seed(input);
  const cwd = dirname(file);
  for (const value of ["-1", "0.5", "bad", "1e309", "9007199254740992"]) {
    const r = await runArch(["complete", "plan.arch", "--at", value, "--json"], { cwd });
    expect([r.status, r.stdout], value).toEqual([3, ""]);
    expect(r.stderr).toContain("--at");
    expect(readdirSync(cwd)).toEqual(["plan.arch"]);
    expect(readFileSync(file)).toEqual(Buffer.from(input));
  }
  for (const offset of [0, 'plan "🏠'.length, input.indexOf("}"), Number.MAX_SAFE_INTEGER]) {
    const r = await runArch(["complete", "-", "--at", String(offset), "--json"], { input });
    expect(r.status).toBe(0);
    const items = JSON.parse(r.stdout).items;
    if (offset === 'plan "🏠'.length) expect(items).toEqual([]);
    else expect(items).toContainEqual(expect.objectContaining({ label: "room" }));
  }
});
