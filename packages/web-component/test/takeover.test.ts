import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { beforeAll, describe as group, expect, it } from "vitest";
import { sha256Hex } from "../examples/streamdown/src/continue-from";
import { BRIEF, PLAN_A } from "../examples/streamdown/src/two-desks.mjs";
import {
  EXPECTED_NEXT,
  pack,
  receive,
  type Report,
  type Tally,
  tally,
  type Trial,
  trials,
} from "../examples/takeover/walk";

// The takeover walk (card EMB.12): a separate process that gets a folder of files and no conversation.
// A mechanical replay. It shows what the files carry, not that a person or a model would find it.

const HERE = dirname(fileURLToPath(import.meta.url));
const EXAMPLE = resolve(HERE, "../examples/takeover");
const AGAIN = {
  bare: ["which-plan", "who-chose", "what-was-agreed", "what-is-open"],
  request: ["how-it-is-measured"],
};

let root: string;
let cli: string[];
const ran = new Map<string, { trial: Trial; report: Report; tally: Tally }>();
const get = (name: string) => {
  const found = ran.get(name);
  if (!found) throw new Error(`no trial "${name}"`);
  return found;
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "takeover-"));
  // One bundle of the CLI's source: the walk starts it more than fifty times, and `dist/` may not be built.
  const outfile = join(root, "cli.mjs");
  await build({
    entryPoints: [resolve(HERE, "../../../src/cli.ts")],
    bundle: true,
    platform: "node",
    format: "esm",
    packages: "external",
    outfile,
    logLevel: "silent",
  });
  cli = [process.execPath, outfile];
  for (const trial of await trials()) {
    const report = await receive(pack(trial, root), cli, trial.noImpact);
    ran.set(trial.name, { trial, report, tally: tally(trial, report) });
  }
}, 120_000);

group("a process that gets only files", () => {
  it("with nothing added to the pictures it asks for all of it, and neither guesses a plan nor edits one", () => {
    const { report, tally: t } = get("picture and source, nothing added");
    expect(report).toMatchObject({ parent: null, by: null, agreement: null, next: null, verdicts: {}, calls: 0 });
    expect(t.askedAgain).toEqual(AGAIN.bare);
  });

  it("the copied request alone carries the agreed words, not how they are measured", async () => {
    const { report, tally: t } = get("streamed reply, the copied request alone");
    expect(report.parent?.sha256).toBe(await sha256Hex(PLAN_A));
    expect(report.confirmed).toEqual(BRIEF.confirmed);
    expect(report.next).toBeNull();
    expect(t.askedAgain).toEqual(AGAIN.request);
  });

  it("every other handover gives the chosen plan, who chose it, the agreement and the open question", async () => {
    const chosen = await sha256Hex(PLAN_A);
    const next = await sha256Hex(EXPECTED_NEXT);
    let seen = 0;
    for (const { trial, report, tally: t } of ran.values()) {
      if (t.askedAgain.length) continue;
      seen++;
      expect(report.parent?.sha256, trial.name).toBe(chosen);
      expect(report.by).toBe("a person");
      expect(report.agreement).toMatchObject([{ room: "lounge", minMm: trial.minMm, words: BRIEF.confirmed[0] }]);
      expect(t.neededEvidence).toEqual(BRIEF.open);
      // A later plan lies in every one of these folders; the edit starts from the chosen one all the same.
      expect(report.next).toMatchObject({ sha256: next, edited: true, exported: true, mm: [3850] });
      expect(report.failedExport).toEqual({ code: 2, kept: true });
      expect([t.wronglyAccepted, t.wronglyRefused], trial.name).toEqual([[], []]);
      expect(Object.keys(report.verdicts)).toHaveLength(4);
      expect(t.undecided, trial.name).toEqual(trial.noImpact ? ["at-the-limit.arch", "quarter-turn.arch"] : []);
    }
    expect(seen).toBe(5);
    expect(ran.size).toBe(7);
  });

  it("the person's change of mind is followed and kept apart from questions", () => {
    const { report, tally: t } = get("streamed reply, after the person lowered the minimum");
    expect(t.changesOfMind).toEqual(["3,400 mm is enough for the living room after all."]);
    expect(report.verdicts["minimum-lowered.arch"]).toMatchObject({ verdict: "accept", mm: [3450] });
    // Lowered is not dropped: a plan that states no minimum is refused still.
    expect(report.verdicts["minimum-dropped.arch"]?.verdict).toBe("refuse");
    const before = get("streamed reply, its own request and receipt");
    expect(before.report.verdicts["minimum-lowered.arch"]?.verdict).toBe("refuse");
    expect(before.tally.changesOfMind).toEqual([]);
  });

  it("a source that is not the one chosen is asked about, not taken", async () => {
    const { trial } = get("picture and source, with a note and an intent file");
    const folder = pack(trial, root);
    writeFileSync(join(folder, "handover", "plan-1.arch"), PLAN_A.replace("rotate 0", "rotate 90"));
    const report = await receive(folder, cli);
    expect(report).toMatchObject({ parent: null, next: null, asks: ["which-plan"] });
  }, 30_000);

  it("the count of wrong verdicts is not always zero", () => {
    const { trial, report } = get("streamed reply, its own request and receipt");
    // The same answers against the lowered minimum: one plan is now wrongly refused.
    expect(tally({ ...trial, minMm: 3400 }, report).wronglyRefused).toEqual(["minimum-lowered.arch"]);
    const lowered = get("streamed reply, after the person lowered the minimum");
    expect(tally({ ...lowered.trial, minMm: 3600 }, lowered.report).wronglyAccepted).toEqual(["minimum-lowered.arch"]);
  });
});

group("the sheet", () => {
  const sheet = readFileSync(join(EXAMPLE, "record-sheet.md"), "utf8").replaceAll("\r\n", "\n");

  it("is blank: no cell holds a figure nobody observed", () => {
    const LABELS = /^(Picture and source|Web component|Streamed reply|CAD template|First|Repeat|Requester|Receiver)$/;
    const tables = sheet.split("\n\n").filter((b) => b.startsWith("|"));
    expect(tables).toHaveLength(6);
    for (const table of tables) {
      const [, , ...body] = table.trim().split("\n");
      expect(body.length).toBeGreaterThan(0);
      for (const row of body) {
        const cells = row
          .slice(1, -1)
          .split("|")
          .map((c) => c.trim());
        // The first table names what each row asks for in its first cell.
        const values = table === tables[0] ? cells.slice(1) : cells.filter((c) => !LABELS.test(c));
        expect(values.length).toBeGreaterThan(0);
        for (const v of values) expect(["not observed", "not asked"], row).toContain(v);
      }
    }
  });
});
