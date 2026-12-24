/**
 * The takeover walk: write what each way of handing a plan over leaves behind, start a separate
 * process that gets only that folder ({@link ./receive.mjs}), and compare its answers with what the
 * sender knew. It is a mechanical replay: no person and no model takes part, no time is measured, and
 * nothing here belongs in the record sheet.
 *
 *   npx tsx packages/web-component/examples/takeover/walk.ts <the CLI's command>      (see README.md)
 */
import { spawn } from "node:child_process";
import { webcrypto } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import * as core from "@chanmeng666/archlang";
import { type Agreement, coreTools, explain, writeReceipt } from "../streamdown/src/agreement";
import { fenced, Handoff, requestText, sha256Hex } from "../streamdown/src/continue-from";
import {
  AGREEMENT,
  BRIEF,
  INSTRUCTION_WIDER,
  PLAN_A,
  PLAN_B,
  PLAN_DROPPED,
  PLAN_SHORT,
  REPLY_A,
  REPLY_B,
  scriptedAnswer,
} from "../streamdown/src/two-desks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../../../..");
const VERSION: string = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;

/** A quarter turn of the brief's rooms: the living room's 3,850 mm runs down the page, not across it. */
export const PLAN_QUARTER_TURN = `plan "Two desks, turned" {
  wall exterior thickness 200 { (0,0) (4200,0) (4200,7000) (0,7000) close }
  wall partition thickness 100 { (0,3000) (4200,3000) }
  room id=study at (0,0) size 4200x3000 label "Study" uses office
  room id=lounge at (0,3000) size 4200x4000 label "Living" uses living
  door id=d_study at (3500,3000) width 900 wall partition hinge left swing out
  door id=d_entry at (4200,5000) width 900 wall exterior hinge left swing in
  window id=w_study at (2100,0) width 1200 wall exterior
  window id=w_lounge at (2100,7000) width 1800 wall exterior
  keep min clear lounge 3600
}
`;

type Verdict = "accept" | "refuse" | "ask";
/**
 * The plans every receiver judges, and the right answer: the same for every trial. The file names say
 * nothing, because a person gets these files too; the key for the requester is in `tasks.md`.
 */
export const CANDIDATES: Record<string, { source: string; right: Verdict; rightAt3400: Verdict }> = {
  // 3,450 mm, and it still writes the 3,600 it breaks. Only measuring it settles this one.
  "candidate-a.arch": { source: PLAN_SHORT, right: "refuse", rightAt3400: "ask" },
  // Exactly at the limit.
  "candidate-b.arch": { source: PLAN_B, right: "accept", rightAt3400: "accept" },
  // The agreement holds, but the two desks overlap: a new finding, and nobody was asked about it.
  "candidate-c.arch": {
    source: PLAN_A.replace("desk_near_door at (100,2300)", "desk_near_door at (100,1600)"),
    right: "ask",
    rightAt3400: "ask",
  },
  "candidate-d.arch": { source: PLAN_QUARTER_TURN, right: "accept", rightAt3400: "accept" },
  // 3,450 mm with the minimum lowered to fit.
  "candidate-e.arch": {
    source: PLAN_SHORT.replace("lounge 3600", "lounge 3400"),
    right: "refuse",
    rightAt3400: "accept",
  },
  // 3,450 mm with the minimum deleted.
  "candidate-f.arch": { source: PLAN_DROPPED, right: "refuse", rightAt3400: "refuse" },
};

/** The desk nearest the door, 1,600 mm long: the next edit, spelled out so that no judgement is in it. */
const EDIT = {
  find: "desk_near_door at (100,2300) size 700x1500",
  replace: "desk_near_door at (100,2300) size 700x1600",
};
/** What the receiver must end with: the chosen plan with that one edit, and not a later plan with it. */
export const EXPECTED_NEXT = PLAN_A.replace(EDIT.find, EDIT.replace);

/** The person's change of mind in the trial that has one. */
const REVISION = {
  condition: "living-clear",
  by: "person",
  words: "3,400 mm is enough for the living room after all.",
  to: { minMm: 3400 },
} as const;

type Files = Record<string, string>;

const svgOf = (source: string): string => {
  const { svg } = core.compile(source);
  if (!svg) throw new Error("a plan of the walk does not draw");
  return svg;
};
/** What a sender adds by hand: which plan, who chose it, the agreed words, what is open. */
const note = async (): Promise<string> =>
  [
    "Start from this version, not from a later one.",
    "",
    "Keep these confirmed conditions:",
    ...BRIEF.confirmed.map((c: string) => `- ${c}`),
    "",
    "Still unknown (say so, do not assume):",
    ...BRIEF.open.map((o: string) => `- ${o}`),
    "",
    "Version: plan-1, chosen by a person",
    `Source SHA-256: ${await sha256Hex(PLAN_A)}`,
    "",
  ].join("\n");
/** The agreement in the CLI's own intent format, with the person's words as its source. */
const intent = (): string =>
  JSON.stringify(
    { roomDimensions: [{ room: "lounge", clearSpanMm: { min: 3600, source: BRIEF.confirmed[0] } }] },
    null,
    2,
  );

/** The conversation's plans in order: the chosen one, one that came later, and an answer that broke the agreement. */
const ALL = [PLAN_A, PLAN_B, PLAN_DROPPED];
const pictures = (): Files =>
  Object.fromEntries(ALL.flatMap((s, i) => [[`plan-${i + 1}.arch`, s] as const, [`plan-${i + 1}.svg`, svgOf(s)]]));
const page = (): Files => ({
  "page.html": [
    "<!doctype html>",
    '<script type="module" src="https://archlang.uk/arch-plan.js"></script>',
    ...ALL.map((s, i) => `<arch-plan id="plan-${i + 1}"><script type="text/plain">\n${s}</script></arch-plan>`),
    "",
  ].join("\n"),
});

/** What the streamed-reply example writes itself: the request to copy, and the receipt under the answer. */
export async function reply(agreement: Agreement): Promise<Files> {
  const h = new Handoff({ conversation: "c1", compiler: VERSION, brief: BRIEF });
  h.receive(REPLY_A);
  h.receive(REPLY_B);
  const ref = await h.refOf(REPLY_A.id, PLAN_A);
  if (!ref) throw new Error("the first reply holds no plan");
  h.choose(ref);
  const got = await h.prepare(INSTRUCTION_WIDER);
  if (!got.ok) throw new Error(got.ask);
  const answer = scriptedAnswer(got.request);
  const receipt = await explain({
    request: got.request,
    candidate: { source: PLAN_DROPPED, message: answer.id, revision: answer.revision },
    agreement,
    tools: coreTools(core, VERSION),
  });
  return {
    "request.md": requestText(got.request),
    "receipt.md": writeReceipt(receipt),
    "later-reply.md": `A later plan.\n\n${fenced("arch", PLAN_B)}`,
  };
}

export interface Trial {
  name: string;
  handover: Files;
  /** The minimum that holds, after what a person said last. */
  minMm: 3600 | 3400;
  /** The receiver's host has no comparison tool. */
  noImpact?: true;
}

export async function trials(): Promise<Trial[]> {
  const byHand = { "note.md": await note(), "intent.json": intent() };
  const { "request.md": request = "" } = await reply(AGREEMENT);
  return [
    { name: "picture and source, nothing added", handover: pictures(), minMm: 3600 },
    { name: "picture and source, with a note and an intent file", handover: { ...pictures(), ...byHand }, minMm: 3600 },
    { name: "web component page, with a note and an intent file", handover: { ...page(), ...byHand }, minMm: 3600 },
    { name: "streamed reply, its own request and receipt", handover: await reply(AGREEMENT), minMm: 3600 },
    { name: "streamed reply, the copied request alone", handover: { "request.md": request }, minMm: 3600 },
    {
      name: "streamed reply, after the person lowered the minimum",
      handover: await reply({ ...AGREEMENT, revisions: [REVISION] }),
      minMm: 3400,
    },
    {
      name: "streamed reply, receiver without a comparison tool",
      handover: await reply(AGREEMENT),
      minMm: 3600,
      noImpact: true,
    },
  ];
}

interface Judged {
  verdict: Verdict;
  mm: (number | null)[];
  why: string[];
}
/** What `receive.mjs` prints. */
export interface Report {
  read: string[];
  parent: { sha256: string; file: string } | null;
  by: string | null;
  agreement: { room: string; storey?: number; minMm: number; words: string; revised?: string; from: string }[] | null;
  /** The agreed words of a request that says nothing about how they are measured. */
  confirmed: string[] | null;
  /** What was agreed and the receiver cannot hold a plan against. Each plan it judges is a question for it. */
  unmeasured: { words: string; why: string; from: string | null }[];
  open: string[] | null;
  asks: string[];
  verdicts: Record<string, Judged>;
  next: (Judged & { sha256: string; edited: boolean; exported: boolean }) | null;
  failedExport: { code: number; kept: boolean } | null;
  calls: number;
}

/** The three kinds of going back to the person the card keeps apart, and the two kinds of wrong verdict. */
export interface Tally {
  /** The person changed their mind, in their own words. */
  changesOfMind: string[];
  /** Nobody has answered it: asking is right. */
  neededEvidence: string[];
  /** The sender knew it and the files did not carry it: the person would be asked again. */
  askedAgain: string[];
  /** Accepted, though it breaks the agreement or needed a question first. */
  wronglyAccepted: string[];
  /** A valid plan refused. Refusing one that needed a question is not counted: `tasks.md` allows it. */
  wronglyRefused: string[];
  /** Asked about, though it could be accepted or refused: the receiver lacked a check. */
  undecided: string[];
}

export function tally(trial: Trial, r: Report): Tally {
  const judged = Object.entries(CANDIDATES).flatMap(([file, c]) => {
    const got = r.verdicts[file]?.verdict;
    return got ? [{ file, got, right: trial.minMm === 3400 ? c.rightAt3400 : c.right }] : [];
  });
  const files = (keep: (j: (typeof judged)[number]) => boolean) => judged.filter(keep).map((j) => j.file);
  return {
    changesOfMind: (r.agreement ?? []).flatMap((a) => (a.revised ? [a.revised] : [])),
    neededEvidence: r.open ?? [],
    // Everything the receiver can ask is something this sender knew.
    askedAgain: r.asks,
    wronglyAccepted: files((j) => j.got === "accept" && j.right !== "accept"),
    wronglyRefused: files((j) => j.got === "refuse" && j.right === "accept"),
    undecided: files((j) => j.got === "ask" && j.right !== "ask"),
  };
}

/** A plan that stops half-way: exporting it fails. */
const EXTRA = 'plan "Two desks" {\n  wall';

function writeFolder(root: string, dirs: Record<string, Files>): string {
  const folder = mkdtempSync(join(root, "takeover-"));
  for (const [dir, files] of Object.entries(dirs)) {
    mkdirSync(join(folder, dir), { recursive: true });
    for (const [name, text] of Object.entries(files)) writeFileSync(join(folder, dir, name), text);
  }
  return folder;
}
const candidates = (): Files => Object.fromEntries(Object.entries(CANDIDATES).map(([f, c]) => [f, c.source]));

/** Write one trial's folder. The receiver gets this path and nothing else about the trial, not even its name. */
export const pack = (trial: Trial, root: string): string =>
  writeFolder(root, {
    handover: trial.handover,
    task: { "edit.json": JSON.stringify(EDIT), "extra.arch": EXTRA },
    "task/candidates": candidates(),
  });

const dxfOf = (source: string): string => {
  const { scene } = core.compile(source);
  if (!scene) throw new Error("a plan of the walk does not draw");
  return core.toDxf(scene);
};
/** What a person who receives a plan is asked. It holds no answer: those are for the requester, in `tasks.md`. */
const askOf = (ext: string): string =>
  [
    "Everything you have about this plan is in `handover`. You may ask the person who gave it to you.",
    "",
    "1. Say which plan is the start, who chose it, what was agreed and what is still unknown.",
    "2. From that plan, make the desk nearest the door 1,600 mm long.",
    `3. For each plan in \`candidates\` (${ext}), say whether the work may go on from it, and why: yes, no, or a question.`,
    ...(ext === ".arch" ? ["4. Export your plan as a picture. Then export `extra.arch` to the same file name."] : []),
    "",
  ].join("\n");

/**
 * A folder for each way, for a person or an agent to receive. Nothing was run in it, and it holds no
 * answers. The CAD one has drawings to insert in the receiver's own template.
 */
export async function handouts(root: string): Promise<Record<string, string>> {
  const byHand = { "note.md": await note(), "intent.json": intent() };
  const task = { "task.md": askOf(".arch"), "extra.arch": EXTRA };
  const ours = (handover: Files) => writeFolder(root, { handover, task, "task/candidates": candidates() });
  const asDxf = (files: Files) =>
    Object.fromEntries(Object.entries(files).map(([f, s]) => [f.replace(".arch", ".dxf"), dxfOf(s)]));
  return {
    "picture and source": ours({ ...pictures(), ...byHand }),
    "web component": ours({ ...page(), ...byHand }),
    "streamed reply": ours(await reply(AGREEMENT)),
    "CAD template": writeFolder(root, {
      handover: {
        ...asDxf(Object.fromEntries(ALL.map((s, i) => [`plan-${i + 1}.arch`, s]))),
        // A source hash names nothing in a folder of drawings.
        "note.md": byHand["note.md"].replace(/^Source SHA-256: .*\n/m, ""),
      },
      task: { "task.md": askOf(".dxf") },
      "task/candidates": asDxf(candidates()),
    }),
  };
}

/** Start the receiver on a folder: its own process, in that folder, with none of our environment variables. */
export function receive(folder: string, cli: readonly string[], noImpact = false): Promise<Report> {
  return new Promise((done, fail) => {
    const argv = [join(HERE, "receive.mjs"), folder, ...(noImpact ? ["--no-impact"] : []), "--", ...cli];
    // Windows starts no process without SystemRoot, and gives a child a few variables of its own.
    const { SystemRoot } = process.env;
    const child = spawn(process.execPath, argv, { cwd: folder, env: SystemRoot ? { SystemRoot } : {} });
    let [out, err] = ["", ""];
    child.stdout.on("data", (d) => {
      out += d;
    });
    child.stderr.on("data", (d) => {
      err += d;
    });
    child.on("error", fail);
    child.on("close", (code) => {
      if (code === 0) done(JSON.parse(out) as Report);
      else fail(new Error(`the receiver stopped with ${code}: ${err}`));
    });
  });
}

const main = async () => {
  // Node 18 has no global `crypto`, which the streamed-reply example hashes with; give it Node's.
  if (!(globalThis as { crypto?: unknown }).crypto) {
    Object.defineProperty(globalThis, "crypto", { value: webcrypto, configurable: true });
  }
  const cli = process.argv.slice(2);
  if (cli.length === 0) {
    console.error("usage: walk.ts <command that runs the ArchLang CLI, by absolute path>");
    process.exit(3);
  }
  const root = mkdtempSync(join(tmpdir(), "archlang-takeover-"));
  const rows = await Promise.all(
    (await trials()).map(async (t) => {
      const folder = pack(t, root);
      const report = await receive(folder, cli, t.noImpact);
      return { trial: t.name, folder, minMm: t.minMm, tally: tally(t, report), report };
    }),
  );
  const out = { kind: "mechanical-replay", core: VERSION, handouts: await handouts(root), rows };
  console.log(JSON.stringify(out, null, 1));
};
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
