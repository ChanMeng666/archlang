/**
 * The MCP `fix` tool gives what `archlang fix` gives on the same input (RM9.137): the same verdict,
 * passes, applied and skipped fixes, explanations and output text. Both run in this process, the CLI
 * through its own `runCli`. One wording differs: the CLI's rollback reason ends by naming `--force`,
 * which the tool does not have. A plan with an `import` is left out: the tool reads no files, so it
 * reports the import unresolved where the CLI resolves it.
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { countAnalysisSteps } from "../../../src/analysis-steps.js";
import { compile, describe as describePlan, lint } from "../../../src/index.js";
import { proveWhileFixes } from "../../../src/while-fix.js";
import { runArch } from "../../../test/helpers/cli.js";
import { settleWorkerRpc, yieldToEventLoop } from "../../../test/helpers/event-loop.js";
import { WHILE_PROOF_WORK } from "../../mcp-worker/src/limits.js";
import { call, CLEAN, connect, TWO_STOREY } from "./helpers.js";
import { replyText } from "../src/wording.js";

/** What the CLI answers, in the words this server says it. */
const inToolWords = <T>(reply: T): T => JSON.parse(replyText(reply)) as T;

const SHELL = "  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n";
const plan = (body: string) => `plan "P" {\n${body}\n}\n`;
/** A door 600 mm inside its room: the fix moves it onto the shell's top wall. */
const OFF_WALL = `${SHELL}  room id=a at (0,0) size 6000x4000\n  door id=d at (3000,600) width 900 wall shell`;
const STUCK = `  wall id=w exterior thickness 100 height 900 { (0,0) (5000,0) }
  window on w at 50% width 800 head 900`;
const MIXED = `${STUCK}
  wall id=v exterior thickness 100 height 2000 { (0,4000) (5000,4000) }
  window on v at 50% width 800 head 2400`;
const KEEP = "\n  keep offset d from a.top 600";
const loop = (n: number, body: string, name = "i") =>
  `  let ${name} = 0\n  while ${name} < ${n} {\n    ${body}\n    ${name} = ${name} + 1\n  }`;

/** The `while` rewrite covers the room statement, so the room's own fix (`uses wc`) overlaps it and is declined. */
const ALIAS_LOOP = loop(1, 'room at (i * 3000, 5000) size 2000x2000 label "Powder"');

/** Five `while`s, each inside the last: every pass rewrites one, so the four passes run out. */
const NEST = ["a", "b", "c", "d", "e"].reduceRight(
  (body, name) => loop(2, body, name),
  "column at (a * 9600 + b * 4800 + c * 2400 + d * 1200 + e * 600, 0) size 300x300",
);

/**
 * The pans set an 8 mm grid. Three tables populate enough cells for each WC side search to
 * pay for its full ~200 × 200 cell range. Only lint hits E_STEP_LIMIT, without a warning per
 * overlapping pair for every pass and its while proof.
 */
const LINT_ERROR = `  for i in 0..120 { furniture wc at (i * 2000, 9000) size 8x8 }
  for i in 0..3 { furniture table at (i * 2000, 12000) size 1000x1000 }`;
/** As {@link NEST}, one shallower: the fourth pass is kept and leaves no `while`. */
const NEST4 = ["a", "b", "c", "d"].reduceRight((body, name) => loop(1, body, name), "column at (0, 0) size 300x300");

const CASES: Record<string, string> = {
  "a sound plan": CLEAN,
  "repairing a typo renumbers a second door": plan(`wall id=w exterior thickness 200 { (0,0) (9000,0) }
door on w at 1000 width 800 hinge lft
door sliding on w at 4000 width 800 hinge left swing in`),
  "a nib move reveals an unresolved swing": plan(`room id=a at (0,0) size 3000x3000
room id=b at (3000,0) size 3000x3000
walls from rooms exterior 200 partition 100
door between a and b at 100 from start width 800 swing inward`),
  "a dimension with a comment": plan("room at (0,0) size 4000x3000\ndim (0,0)->(4000,0) # keep\noffset 500"),
  "a spelling fix would introduce a cycle": plan(
    "room id=hall right-of bedrom size 3000x3000\nroom id=bedroom right-of hall size 3000x3000",
  ),
  "a door with a hidden swing error": plan(
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }\ndoor on w at 4200 width 800 swing inward",
  ),
  "a fix it applies": plan(OFF_WALL),
  "an off-wall door that names no wall (RM9.915)": plan(OFF_WALL.replace(" wall shell", "")),
  "a window fix that repeats the existing head": plan(STUCK),
  "one unchanged head and one that can be lowered": plan(MIXED),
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
  "CRLF line ends": plan(`${OFF_WALL}\n${loop(3, "column at (i * 600, 2000) size 300x300")}`).replaceAll("\n", "\r\n"),
  "a plan that takes all four passes": plan(NEST),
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
    await yieldToEventLoop();
    const pick = (o: Record<string, unknown>) => ({
      ok: o.ok,
      passes: o.passes,
      applied: o.applied,
      skipped: o.skipped,
      stopReason: o.stopReason,
      output_hash: o.output_hash,
      unfixedWarnings: o.unfixedWarnings,
      canContinue: o.canContinue,
    });
    const reply = await call(await connect(), "fix", { source, unsafe });
    return {
      cli: pick(JSON.parse(cli.stdout.replaceAll(" (use --force to keep it)", ""))),
      mcp: pick(reply),
      reply,
    };
  };

  for (const [name, source] of Object.entries(CASES))
    for (const unsafe of [false, true])
      it(`${name}${unsafe ? ", unsafe" : ""}`, async () => {
        const { cli, mcp } = await both(source, unsafe);
        expect(mcp).toEqual(inToolWords(cli));
      }, 30000);

  it("says another call would fix more after four passes, and stops saying it once none would (RM9.1012)", async () => {
    const client = await connect();
    const first = await call(client, "fix", { source: plan(NEST) });
    expect(first).toMatchObject({ ok: true, passes: 4, canContinue: true });
    const second = await call(client, "fix", { source: first.source as string });
    expect(second).toMatchObject({ ok: true, passes: 1 });
    expect(second).not.toHaveProperty("canContinue");
    expect(compile(second.source as string).diagnostics).toEqual([]);
    // Four passes that finish the work promise nothing.
    const done = await call(client, "fix", { source: plan(NEST4) });
    expect(done).toMatchObject({ ok: true, passes: 4 });
    expect(done).not.toHaveProperty("canContinue");
  }, 30000);

  it("promises nothing where the next pass would break a hard keep (RM9.1012)", async () => {
    // Each spelling repair exposes the next. Only then can the door be moved to the wall.
    const broken = "door id=d at (3000,600) wall shell hinge lft swing outt widht 900".replace("door", "dooor");
    for (const [keep, more] of [
      ["", true],
      [KEEP, undefined],
    ] as const) {
      const { cli, mcp } = await both(plan(`${SHELL}  room id=a at (0,0) size 6000x4000\n  ${broken}${keep}`), true);
      expect(mcp).toEqual(inToolWords(cli));
      expect(mcp).toMatchObject({ passes: 4 });
      expect(mcp.canContinue, keep).toBe(more);
    }
  }, 30000);

  it("finishes both passes when fixing the first door changes the second door's generated id", async () => {
    const source = CASES["repairing a typo renumbers a second door"]!;
    expect(compile(source).diagnostics.map((d) => d.code)).toEqual([
      "E_PARSE",
      "E_DOOR_KIND_CLAUSE",
      "E_DOOR_KIND_CLAUSE",
    ]);
    const { cli, mcp, reply } = await both(source, false);
    for (const result of [cli, mcp]) expect(result).toMatchObject({ ok: true, passes: 2, stopReason: undefined });
    expect(reply.source).toBe(source.replace("lft", "left").replace(" hinge left swing in", ""));
    expect(compile(reply.source as string).diagnostics).toEqual([]);
  });

  it("keeps a relational move when the host makes the swing check possible", async () => {
    const source = CASES["a nib move reveals an unresolved swing"]!;
    expect(compile(source).diagnostics.map((d) => d.code)).toEqual(["E_OPENING_NIB"]);
    const { cli, mcp, reply } = await both(source, true);
    for (const result of [cli, mcp]) expect(result).toMatchObject({ ok: false, passes: 1, stopReason: undefined });
    expect(reply.source).toBe(source.replace("at 100 from", "at 600 from"));
    expect(compile(reply.source as string).diagnostics.map((d) => d.code)).toEqual(["E_SWING_SIDE"]);
  });

  it("explains the withheld dimension edit and keeps the exact source", async () => {
    const source = CASES["a dimension with a comment"]!;
    const { cli, mcp, reply } = await both(source, false);
    for (const result of [cli, mcp]) {
      expect(result.unfixedWarnings).toContainEqual(
        expect.objectContaining({
          code: "W_DIM_INSIDE",
          reason: expect.stringMatching(/(remove|delete|discard|lose) a comment/i),
        }),
      );
    }
    expect(reply.source).toBe(source);
  });

  it("refuses an unsafe layout cycle even when the error count stays flat", async () => {
    const source = CASES["a spelling fix would introduce a cycle"]!;
    const { reply } = await both(source, true);
    expect(reply).toMatchObject({ ok: false, source, passes: 0, applied: [] });
  });

  // What each case is there for, so that agreeing on nothing is not a pass.
  it("counts only the window head that changes and stops when the text stays the same", async () => {
    const stuck = await both(plan(STUCK), false);
    expect(stuck.mcp).toMatchObject({ passes: 0, applied: [] });
    expect(stuck.reply.source).toBe(plan(STUCK));

    const mixed = await both(plan(MIXED), false);
    expect(mixed.mcp.passes).toBe(1);
    expect(mixed.mcp.applied).toEqual([expect.objectContaining({ title: expect.stringContaining("2000 mm") })]);
    expect(mixed.reply.source).toBe(plan(MIXED.replace("head 2400", "head 2000")));
  });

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

  it("applies fixes to CRLF text, and stops after four passes", async () => {
    expect((await both(CASES["CRLF line ends"]!, false)).mcp).toMatchObject({ ok: true, passes: 1 });
    const nest = (await both(CASES["a plan that takes all four passes"]!, false)).mcp;
    expect(nest).toMatchObject({ ok: true, passes: 4 });
    expect(nest.applied).toHaveLength(4);
  }, 30000);

  it.each([
    ["after one kept pass", OFF_WALL, 1],
    ["after the fourth", NEST4, 4],
  ] as const)(
    "keeps an error that only lint raises, %s",
    async (_, body, passes) => {
      await settleWorkerRpc();
      const { cli, mcp, reply } = await both(plan(`${body}\n${LINT_ERROR}`), false);
      expect(mcp).toEqual(inToolWords(cli));
      expect(mcp).toMatchObject({ ok: false, passes });
      expect(compile(reply.source as string, { noCache: true }).errors).toEqual([]);
      expect(reply.diagnostics).toMatchObject([{ severity: "error", code: "E_STEP_LIMIT" }]);
    },
    120_000,
  );

  it("rolls back a pass that adds a compile error, also when lint already raises one (RM9.537)", async () => {
    // Swapping the bed's size moves its right edge to x=2000. The TV at x=2250 can no longer
    // face it. Counting lint's own error only before the pass would keep it: one before, one after.
    const body = [
      "  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
      '  room id=a at (0,0) size 6000x4000 label "Living" uses living',
      "  door id=d1 at (2000,4700) width 900",
      "  furniture id=b bed at (500,600) size 2000x1500",
      "  furniture tv_unit at (1650,3000) size 1200x400 facing b",
    ].join("\n");
    // The second plan is there for an error that `lint` raises and `compile` does not. Without it the two are one case.
    const errorsOf = (src: string) => ({
      compile: compile(src, { noCache: true }).errors.length,
      lint: lint(src).flatMap((d) => (d.severity === "error" ? [d.code] : [])),
    });
    expect(errorsOf(plan(body))).toEqual({ compile: 0, lint: [] });
    expect(errorsOf(plan(`${body}\n${LINT_ERROR}`))).toEqual({ compile: 0, lint: ["E_STEP_LIMIT"] });
    expect(compile(plan(body.replace("2000x1500", "1500x2000"))).diagnostics.map((d) => d.code)).toContain(
      "E_FACING_MISS",
    );
    const reason = "pass 1 would raise the error count 0 → 1; rolled back";
    for (const src of [plan(body), plan(`${body}\n${LINT_ERROR}`)]) {
      const { cli, mcp } = await both(src, true);
      expect(mcp).toEqual(inToolWords(cli));
      expect(mcp).toMatchObject({ passes: 0, applied: [] });
      expect((mcp.unfixedWarnings as { reason: string }[]).map((w) => w.reason)).toContain(reason);
    }
  }, 60000);

  it("lists a declined fix also when the pass was rolled back", async () => {
    const declined = [{ code: "W_ALIAS_MATCH", reason: "overlaps an earlier fix" }];
    const rolledBack = (await both(CASES["a rolled-back pass that also declined a fix"]!, false)).mcp;
    expect(rolledBack).toMatchObject({ passes: 0, applied: [], skipped: declined });
    const applied = (await both(CASES["an applied pass that also declined a fix"]!, false)).mcp;
    expect(applied).toMatchObject({ passes: 2, skipped: declined });
  }, 30000);
});

describe("`budget`: the hosted server's bound on `while` proofs", () => {
  const source = plan(
    [0, 1, 2].map((k) => loop(2, `column at (i${k} * 600, ${k * 900}) size 300x300`, `i${k}`)).join("\n"),
  );
  const run = (left: number) => {
    const budget = { left, untried: [] as { start: number; end: number }[] };
    const proven = proveWhileFixes(source, { budget }).length;
    return { proven, untried: budget.untried.length, left: budget.left };
  };

  it("charges the baseline and each proof alike before they run, and names what it did not try", () => {
    expect(proveWhileFixes(source)).toHaveLength(3);
    const all = run(WHILE_PROOF_WORK);
    expect(all).toMatchObject({ proven: 3, untried: 0 });
    const one = (WHILE_PROOF_WORK - all.left) / 4; // the baseline and three proofs
    // `reroll()`'s rate: at least 32 steps a code unit of source and drawing.
    expect(one).toBeGreaterThan(32 * (source.length + compile(source, { noCache: true }).svg.length));
    expect([run(2 * one - 1), run(2 * one), run(3 * one), run(4 * one)]).toEqual([
      { proven: 0, untried: 3, left: 0 },
      { proven: 1, untried: 2, left: 0 },
      { proven: 2, untried: 1, left: 0 },
      { proven: 3, untried: 0, left: 0 },
    ]);
  });

  it("charges the analysis steps `describe` and `lint` note", () => {
    const rooms = plan(loop(12, "room at (i * 1000, 0) size 1000x1000"));
    const budget = { left: 1e9, untried: [] };
    expect(proveWhileFixes(rooms, { budget })).toHaveLength(1);
    const drawn = compile(rooms, { noCache: true }).svg.length;
    const noted = countAnalysisSteps(() => [describePlan(rooms), lint(rooms)]).steps;
    expect(noted).toBeGreaterThan(0);
    expect((1e9 - budget.left) / 2).toBeGreaterThan(32 * (rooms.length + drawn) + 14 * noted);
  });
});
