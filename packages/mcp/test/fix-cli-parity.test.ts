/**
 * The MCP `fix` tool gives what `archlang fix` gives on the same input (RM9.137): the same verdict,
 * passes, applied and skipped fixes, explanations and output text. Both run in this process, the CLI
 * through its own `runCli`. One wording differs: the CLI's rollback reason ends by naming `--force`,
 * which the tool does not have.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { proveWhileFixes } from "../../../src/while-fix.js";
import { runArch } from "../../../test/helpers/cli.js";
import { WHILE_PROOF_WORK } from "../../mcp-worker/src/limits.js";
import { call, CLEAN, connect, TWO_STOREY } from "./helpers.js";

const SHELL = "  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n";
const plan = (body: string) => `plan "P" {\n${body}\n}\n`;
/** A door 600 mm inside its room: the fix moves it onto the shell's top wall. */
const OFF_WALL = `${SHELL}  room id=a at (0,0) size 6000x4000\n  door id=d at (3000,600) width 900 wall shell`;
const KEEP = "\n  keep offset d from a.top 600";
const loop = (n: number, body: string, name = "i") =>
  `  let ${name} = 0\n  while ${name} < ${n} {\n    ${body}\n    ${name} = ${name} + 1\n  }`;

/** The `while` rewrite covers the room statement, so the room's own fix (`uses wc`) overlaps it and is declined. */
const ALIAS_LOOP = loop(1, 'room at (i * 3000, 5000) size 2000x2000 label "Powder"');

const CASES: Record<string, string> = {
  "a sound plan": CLEAN,
  "a fix it applies": plan(OFF_WALL),
  "a pass that would break a hard keep": plan(OFF_WALL + KEEP),
  "a pass that would move a soft keep only": plan(`${OFF_WALL + KEEP} soft`),
  "a keep already broken, which a pass does not make worse": plan(`${OFF_WALL}\n  keep fixed a.left at 50`),
  "a counted while": plan(loop(4, "column at (i * 600, 0) size 300x300")),
  "two whiles, one that never runs": plan(
    `${loop(3, "column at (i * 600, 0) size 300x300")}\n${loop(0, "column at (j * 600, 900) size 300x300", "j")}`,
  ),
  "a while in a component, which needs unsafe": plan(
    `  component row() {\n${loop(3, "column at (i * 600, 0) size 300x300")}\n  }\n  row()`,
  ),
  "a while beside a fix that breaks a keep": plan(
    `${OFF_WALL + KEEP}\n${loop(3, "column at (i * 600 + 500, 2000) size 300x300")}`,
  ),
  "a while on one storey of two": TWO_STOREY.replace(
    'label "Living"\n',
    `label "Living"\n${loop(3, "column at (i * 600, 0) size 300x300")}\n`,
  ),
  "a rolled-back pass that also declined a fix": plan(`${OFF_WALL + KEEP}\n${ALIAS_LOOP}`),
  "an applied pass that also declined a fix": plan(`${OFF_WALL}\n${ALIAS_LOOP}`),
  "a fix with a placeholder, never offered to the pass": plan(`${SHELL}  door id=d at (2000,0) wall shell`),
  "a placeholder beside an applied fix": plan(`${OFF_WALL}\n  window id=w at (2000,4000) wall shell`),
  "a source that does not parse": 'plan "P" { room at (0,0) size }',
};

describe("MCP `fix` and `archlang fix` on the same input (RM9.137)", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(join(tmpdir(), "mcp-fix-parity-"));
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));

  const both = async (source: string, unsafe: boolean) => {
    const file = join(dir, "plan.arch");
    writeFileSync(file, source);
    const cli = await runArch(["fix", file, "--dry-run", "--json", ...(unsafe ? ["--unsafe"] : [])]);
    const pick = (o: Record<string, unknown>) => ({
      ok: o.ok,
      passes: o.passes,
      applied: o.applied,
      skipped: o.skipped,
      output_hash: o.output_hash,
      unfixedWarnings: o.unfixedWarnings,
    });
    return {
      cli: pick(JSON.parse(cli.stdout.replaceAll(" (use --force to keep it)", ""))),
      mcp: pick(await call(await connect(), "fix", { source, unsafe })),
    };
  };

  for (const [name, source] of Object.entries(CASES))
    for (const unsafe of [false, true])
      it(`${name}${unsafe ? ", unsafe" : ""}`, async () => {
        const { cli, mcp } = await both(source, unsafe);
        expect(mcp).toEqual(cli);
      }, 30000);

  // What each case is there for, so that agreeing on nothing is not a pass.
  it("rolls back the pass that would break a hard keep, and says so", async () => {
    const { mcp } = await both(CASES["a pass that would break a hard keep"]!, false);
    expect(mcp).toMatchObject({ passes: 0, applied: [] });
    expect(mcp.unfixedWarnings).toContainEqual(
      expect.objectContaining({
        code: "W_DOOR_OFF_WALL",
        reason: "pass 1 would break a hard keep (W_KEEP_VIOLATED 0 → 1); rolled back",
      }),
    );
    for (const name of [
      "a pass that would move a soft keep only",
      "a keep already broken, which a pass does not make worse",
    ])
      expect((await both(CASES[name]!, false)).mcp.passes, name).toBe(1);
  }, 30000);

  it("rewrites the proven while only, and a component's only with unsafe", async () => {
    const codesOf = (o: { applied: unknown }) => (o.applied as { code: string }[]).map((a) => a.code);
    const W = "W_WHILE_DEPRECATED";
    expect(codesOf((await both(CASES["two whiles, one that never runs"]!, false)).mcp)).toEqual([W]);
    expect(codesOf((await both(CASES["a while on one storey of two"]!, false)).mcp)).toEqual([W]);
    const inComponent = CASES["a while in a component, which needs unsafe"]!;
    expect(codesOf((await both(inComponent, false)).mcp)).toEqual([]);
    expect(codesOf((await both(inComponent, true)).mcp)).toEqual([W]);
  }, 30000);

  it("lists a declined fix also when the pass was rolled back", async () => {
    const declined = [{ code: "W_ALIAS_MATCH", reason: "overlaps an earlier fix" }];
    const rolledBack = (await both(CASES["a rolled-back pass that also declined a fix"]!, false)).mcp;
    expect(rolledBack).toMatchObject({ passes: 0, applied: [], skipped: declined });
    const applied = (await both(CASES["an applied pass that also declined a fix"]!, false)).mcp;
    expect(applied).toMatchObject({ passes: 2, skipped: declined });
  }, 30000);
});

describe("`maxProofWork`: the hosted server's bound on `while` proofs", () => {
  const source = plan(
    [0, 1, 2].map((k) => loop(2, `column at (i${k} * 600, ${k * 900}) size 300x300`, `i${k}`)).join("\n"),
  );
  const proven = (maxProofWork?: number) => proveWhileFixes(source, { maxProofWork }).length;
  it("charges each proof the same work before it runs, and stops at the first that does not fit", () => {
    expect(proven()).toBe(3);
    // The smallest budget that admits one proof admits two at twice it, and not at one less.
    let lo = 0;
    let hi = WHILE_PROOF_WORK;
    while (hi - lo > 1) {
      const mid = Math.floor((lo + hi) / 2);
      if (proven(mid) > 0) hi = mid;
      else lo = mid;
    }
    expect(hi).toBeGreaterThan(source.length);
    expect([proven(hi - 1), proven(hi), proven(2 * hi - 1), proven(2 * hi), proven(3 * hi)]).toEqual([0, 1, 1, 2, 3]);
  }, 30000);

  it("admits every loop of a plan with a few", () => {
    expect(proven(WHILE_PROOF_WORK)).toBe(3);
  });
});
