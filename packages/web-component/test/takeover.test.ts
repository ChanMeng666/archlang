import { webcrypto } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, readdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { beforeAll, describe as group, expect, it } from "vitest";
import { sha256Hex } from "../examples/streamdown/src/continue-from";
import { AGREEMENT, BRIEF, PLAN_A, PLAN_B } from "../examples/streamdown/src/two-desks.mjs";
import {
  CANDIDATES,
  EXPECTED_NEXT,
  handouts,
  pack,
  receive,
  reply,
  type Report,
  type Tally,
  tally,
  type Trial,
  trials,
} from "../examples/takeover/walk";

// Node 18 has no global `crypto`, which every browser has; give it Node's.
if (!(globalThis as { crypto?: unknown }).crypto) {
  Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
}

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
  // One bundle of the CLI's source: the walk starts it about eighty times, and `dist/` may not be built.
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
      expect(Object.keys(report.verdicts)).toEqual(Object.keys(CANDIDATES));
      expect(t.undecided, trial.name).toEqual(trial.noImpact ? ["candidate-b.arch", "candidate-d.arch"] : []);
    }
    expect(seen).toBe(5);
    expect(ran.size).toBe(7);
  });

  it("each verdict has its own reason: measured, written, or new since the chosen plan", () => {
    const { report } = get("streamed reply, its own request and receipt");
    const why = Object.values(report.verdicts).map((v) => [v.verdict, ...v.why]);
    const short = "lounge is short of 3600 mm";
    const unsaid = "the plan does not state lounge 3600";
    expect(why).toEqual([
      ["refuse", short, "it breaks its own keep min clear lounge 3600"], // it writes the minimum: only the measure refuses it
      ["accept"],
      ["ask", "new: W_FURNITURE_OVERLAP"],
      ["accept"],
      ["refuse", short, unsaid],
      ["refuse", short, unsaid],
    ]);
  });

  it("the person's change of mind is followed and kept apart from questions", () => {
    const { report, tally: t } = get("streamed reply, after the person lowered the minimum");
    expect(t.changesOfMind).toEqual(["3,400 mm is enough for the living room after all."]);
    expect(report.verdicts["candidate-e.arch"]).toMatchObject({ verdict: "accept", mm: [3450] });
    // Lowered is not dropped: a plan that states no minimum is refused still.
    expect(report.verdicts["candidate-f.arch"]?.verdict).toBe("refuse");
    // It meets 3,400 and still writes the 3,600 it breaks: a question, not an acceptance.
    expect(report.verdicts["candidate-a.arch"]).toMatchObject({ verdict: "ask", mm: [3450] });
    const before = get("streamed reply, its own request and receipt");
    expect(before.report.verdicts["candidate-e.arch"]?.verdict).toBe("refuse");
    expect(before.tally.changesOfMind).toEqual([]);
  });

  it("a source that is not the one chosen is asked about, not taken", async () => {
    const { trial } = get("picture and source, with a note and an intent file");
    const folder = pack(trial, root);
    writeFileSync(join(folder, "handover", "plan-1.arch"), PLAN_A.replace("rotate 0", "rotate 90"));
    const report = await receive(folder, cli);
    expect(report).toMatchObject({ parent: null, next: null, asks: ["which-plan"] });
  }, 30_000);

  it("says each agreed thing it cannot measure, and judges no plan as if it held", async () => {
    const { trial } = get("picture and source, with a note and an intent file");
    const intent = {
      roomDimensions: [
        { room: "lounge", clearSpanMm: { min: 3600, source: BRIEF.confirmed[0] } },
        { room: "study", widthMm: { min: 2800, source: "The study is 2.8 m wide." } },
        { room: "study", clearSpanMm: { max: 5000, source: "Not too wide." } },
      ],
      reachable: true,
    };
    const folder = pack({ ...trial, handover: { ...trial.handover, "intent.json": JSON.stringify(intent) } }, root);
    const report = await receive(folder, cli);
    expect(report.unmeasured).toEqual([
      { words: "The study is 2.8 m wide.", why: "nothing here measures widthMm of study", from: "intent.json" },
      { words: "Not too wide.", why: "nothing here measures the maximum of study", from: "intent.json" },
      { words: "reachable", why: "nothing here measures reachable", from: "intent.json" },
    ]);
    expect(report.asks).toEqual(["how-it-is-measured"]);
    // The plan that was accepted is a question now, and says what it is about; a broken one is still refused.
    expect(report.verdicts["candidate-b.arch"]).toMatchObject({ verdict: "ask", mm: [3600] });
    expect(report.verdicts["candidate-b.arch"]?.why).toContain(
      "not checked: “The study is 2.8 m wide.” (nothing here measures widthMm of study)",
    );
    expect(report.verdicts["candidate-f.arch"]?.verdict).toBe("refuse");
  }, 30_000);

  it("a receipt's condition with no figure, and a request's words no condition carries, are said too", async () => {
    const [c] = AGREEMENT.conditions;
    if (!c) throw new Error("no condition");
    const agreement = {
      ...AGREEMENT,
      conditions: [
        { ...c, words: "Wide enough." },
        { id: "quiet", words: "The study is quiet." },
      ],
    };
    const report = await receive(pack({ name: "x", minMm: 3600, handover: await reply(agreement) }, root), cli);
    expect(report.unmeasured.map((u) => u.words)).toEqual(["The study is quiet.", BRIEF.confirmed[0]]);
    expect(report.verdicts["candidate-b.arch"]?.verdict).toBe("ask");
  }, 30_000);

  it("a withdrawn condition is no open question, and no file of an agreement is dropped", async () => {
    const [c] = AGREEMENT.conditions;
    if (!c?.measure) throw new Error("no condition");
    const quiet = { id: "quiet", words: "The study is quiet.", measure: { ...c.measure, room: "study", minMm: 9000 } };
    const revisions = [{ condition: "quiet", by: "person" as const, words: "Never mind.", to: "withdrawn" as const }];
    const files = await reply({ ...AGREEMENT, conditions: [c, quiet], revisions });
    // The request lists both; the receipt says that one was withdrawn.
    const request = (files["request.md"] ?? "").replace(`- ${c.words}\n`, `- ${c.words}\n- ${quiet.words}\n`);
    expect(request).not.toBe(files["request.md"]);
    const base = await receive(
      pack({ name: "x", minMm: 3600, handover: { ...files, "request.md": request } }, root),
      cli,
    );
    expect([base.unmeasured, base.asks]).toEqual([[], []]);
    expect(base.verdicts["candidate-b.arch"]?.verdict).toBe("accept");

    const intent = (room: string, min: number, source: string) =>
      JSON.stringify({ roomDimensions: [{ room, clearSpanMm: { min, source } }] });
    const more = {
      ...files,
      "a.json": intent("lounge", 3600, c.words),
      "b.json": intent("study", 2000, "Room for two desks."),
      "c.json": intent("lounge", 3500, "3,500 will do."),
      "d.json": intent("study", 9000, quiet.words),
    };
    const report = await receive(pack({ name: "x", minMm: 3600, handover: more }, root), cli);
    expect(report.agreement?.map((a) => [a.room, a.minMm, a.from])).toEqual([
      ["lounge", 3600, "a.json"],
      ["study", 2000, "b.json"],
      ["lounge", 3500, "c.json"],
    ]);
    expect(report.unmeasured.map((u) => [u.words, u.why])).toEqual([
      ["3,500 will do.", "c.json gives lounge 3500 mm and a.json gives it 3600 mm"],
      [quiet.words, "d.json gives study 9000 mm and b.json gives it 2000 mm"],
      [quiet.words, "d.json asks for it and another file says it was withdrawn"],
    ]);
    expect(report.asks).toEqual(["how-it-is-measured"]);
  }, 60_000);

  it("where two files disagree on a minimum, only a plan short of both is refused", async () => {
    const intent = (min: number) =>
      JSON.stringify({ roomDimensions: [{ room: "lounge", clearSpanMm: { min, source: `${min} it is.` } }] });
    const { trial } = get("picture and source, with a note and an intent file");
    const { "intent.json": _, ...rest } = trial.handover;
    const judged = async (...mins: number[]) => {
      const files = Object.fromEntries(mins.map((m, i) => [`${i}.json`, intent(m)]));
      return (await receive(pack({ ...trial, handover: { ...rest, ...files } }, root), cli)).verdicts;
    };
    // The plan states and measures 3,600 mm: one file asks for that and the other for 3,700.
    for (const mins of [
      [3600, 3700],
      [3700, 3600],
    ]) {
      const both = await judged(...mins);
      expect(both["candidate-b.arch"]).toMatchObject({ verdict: "ask" });
      expect(both["candidate-b.arch"]?.why).toContain("lounge is short of 3700 mm, and the files disagree on it");
      // 3,450 mm is short of what either asks for.
      expect(both["candidate-f.arch"]?.verdict).toBe("refuse");
      expect(both["candidate-f.arch"]?.why).toContain("lounge is short of 3600 mm");
    }
    // Agreed by every file, it is refused.
    expect((await judged(3700, 3700))["candidate-b.arch"]?.verdict).toBe("refuse");
  }, 60_000);

  it("two receipts in one note are two, and an intent file speaks for whatever storey the room is on", async () => {
    const [c] = AGREEMENT.conditions;
    if (!c?.measure) throw new Error("no condition");
    const { measure } = c;
    const files = async (minMm: number, storey?: number) =>
      reply({ ...AGREEMENT, conditions: [{ ...c, measure: { ...measure, minMm, ...(storey ? { storey } : {}) } }] });
    const judged = async (handover: Record<string, string>) =>
      (await receive(pack({ name: "x", minMm: 3600, handover }, root), cli)).verdicts;
    const [low, high, higher] = [await files(3500), await files(3700), await files(3650)];
    const receipt = Object.keys(low).find((f) => low[f]?.includes("archlang-agreement-receipt"));
    if (!receipt) throw new Error("no receipt");
    const both = await judged({ ...low, [receipt]: `${low[receipt]}\n${high[receipt]}` });
    // The plan measures 3,600 mm: one receipt asks for less and the other for more.
    expect(both["candidate-b.arch"]).toMatchObject({ verdict: "ask" });
    expect(both["candidate-b.arch"]?.why).toContain("lounge is short of 3700 mm, and the files disagree on it");
    // Short of both, it is refused.
    const over = await judged({ ...low, [receipt]: `${higher[receipt]}\n${high[receipt]}` });
    expect(over["candidate-b.arch"]?.verdict).toBe("refuse");
    // The receipt names storey 1; the intent file cannot, and still asks for less.
    const intent = { roomDimensions: [{ room: "lounge", clearSpanMm: { min: 3500, source: "3,500 will do." } }] };
    const upper = await judged({ ...(await files(3700, 1)), "intent.json": JSON.stringify(intent) });
    expect(upper["candidate-b.arch"]?.verdict).toBe("ask");
  }, 60_000);

  it("a span the walls do not give is not measured, and the reason is said", async () => {
    const { trial } = get("picture and source, with a note and an intent file");
    const folder = pack(trial, root);
    const open = PLAN_B.replace(/^ {2}wall partition.*\n/m, "").replace(/^ {2}door id=d_study.*\n/m, "");
    writeFileSync(join(folder, "task", "candidates", "candidate-b.arch"), open);
    const v = (await receive(folder, cli)).verdicts["candidate-b.arch"];
    expect(v).toMatchObject({ verdict: "ask", mm: [null] });
    expect(v?.why.join()).toMatch(/lounge was not measured: .*open on at least one side/);
  }, 30_000);

  it("a broken `keep` elsewhere is said, also when the start broke it already or nothing compares", async () => {
    const { trial } = get("picture and source, with a note and an intent file");
    const broken = (s: string) => s.replace("  keep min clear lounge 3600", "  keep min clear study 9000\n$&");
    const start = broken(PLAN_A);
    expect(start).not.toBe(PLAN_A);
    const handover = {
      ...trial.handover,
      "plan-1.arch": start,
      "note.md": (trial.handover["note.md"] ?? "").replace(/[0-9a-f]{64}/, await sha256Hex(start)),
    };
    const folder = pack({ ...trial, handover }, root);
    writeFileSync(join(folder, "task", "candidates", "candidate-b.arch"), broken(PLAN_B));
    const why = "it breaks its own keep min clear study 9000";
    for (const noImpact of [false, true]) {
      const report = await receive(folder, cli, noImpact);
      expect(report.next).toMatchObject({ verdict: "ask" });
      for (const v of [report.next, report.verdicts["candidate-b.arch"]])
        expect(
          v?.why.filter((w) => w.startsWith(why)),
          String(noImpact),
        ).toHaveLength(1);
    }
  }, 60_000);

  it("the count of wrong verdicts is not always zero", () => {
    const { trial, report } = get("streamed reply, its own request and receipt");
    // The same answers against the lowered minimum: one plan is now wrongly refused.
    expect(tally({ ...trial, minMm: 3400 }, report).wronglyRefused).toEqual(["candidate-e.arch"]);
    const lowered = get("streamed reply, after the person lowered the minimum");
    expect(tally({ ...lowered.trial, minMm: 3600 }, lowered.report).wronglyAccepted).toEqual(["candidate-e.arch"]);
  });
});

group("the receiver", () => {
  it("imports only Node's own modules, so nothing of ours helps it", () => {
    const code = readFileSync(join(EXAMPLE, "receive.mjs"), "utf8");
    const from = [...code.matchAll(/^import .* from "([^"]+)";$/gm)].map((m) => m[1]);
    expect(from.length).toBeGreaterThan(3);
    // Every mention of an import is one of those lines.
    expect(code.match(/^import\b|\bimport\(|\brequire\b/gm)).toHaveLength(from.length);
    expect(from.filter((m) => !m?.startsWith("node:"))).toEqual([]);
  });
});

group("the folders for people", () => {
  it("one for each way: every note carries the agreed words, and nothing holds an answer or a result", async () => {
    const ways = await handouts(root);
    expect(Object.keys(ways)).toEqual(["picture and source", "web component", "streamed reply", "CAD template"]);
    for (const [way, folder] of Object.entries(ways)) {
      expect((await readdir(folder)).sort(), way).toEqual(["handover", "task"]);
      const words = way === "streamed reply" ? "request.md" : "note.md";
      expect(readFileSync(join(folder, "handover", words), "utf8"), way).toContain(BRIEF.confirmed[0]);
      const cad = way === "CAD template";
      expect((await readdir(join(folder, "task"))).sort()).toEqual([
        "candidates",
        ...(cad ? [] : ["extra.arch"]),
        "task.md",
      ]);
      const names = Object.keys(CANDIDATES).map((f) => (cad ? f.replace(".arch", ".dxf") : f));
      expect((await readdir(join(folder, "task", "candidates"))).sort()).toEqual(names);
    }
  }, 30_000);

  it("the requester's key gives the answers the walk is judged by", () => {
    const page = readFileSync(join(EXAMPLE, "tasks.md"), "utf8");
    const key = [...page.matchAll(/^\| ([A-F]) \| (accept|refuse|ask) \|/gm)].map((m) => [m[1], m[2]]);
    expect(key).toEqual(Object.entries(CANDIDATES).map(([f, c]) => [f.charAt(10).toUpperCase(), c.right]));
  });
});

group("the sheet", () => {
  const sheet = readFileSync(join(EXAMPLE, "record-sheet.md"), "utf8").replaceAll("\r\n", "\n");

  it("is blank: no cell holds a figure nobody observed", () => {
    const LABELS =
      /^(Picture and source|Web component|Streamed reply|CAD template|Setup|First|Repeat|Requester|Receiver)$/;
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
