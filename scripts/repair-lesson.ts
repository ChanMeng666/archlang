/**
 * Keeps `docs/repair-a-room.md` true: every diff, lint report, describe excerpt and plan the page shows
 * is produced here from the lesson's three inputs (`docs/lessons/repair-a-room/step-{1,2,3}.arch`) and
 * `examples/studio.arch`, and `test/docs-repair-lesson.test.ts` fails when the page differs from what
 * this renders (card RM9.211).
 *
 * Between `<!-- repair-a-room:step-N:start -->` and `<!-- repair-a-room:step-N:end -->` the page holds,
 * for step N: the diff from the step before (the studio for step 1), the `archlang lint` report as the
 * CLI prints it, for steps 2 and 3 the bedroom's part of `describe`'s access graph, for step 2
 * `suggest`'s first candidate for the bedroom, and the input
 * itself as a live `arch` fence (the docs site draws it in the reader's browser). Each command runs
 * in-process (`runCli`, the dispatch the binary runs) in the lesson's directory, so the command on the
 * page is the one a reader types there. The diff leaves out each file's leading `#` comment header,
 * which says what the step is; its line numbers are the files' own.
 *
 *   npx tsx scripts/repair-lesson.ts            check: exit 1 when the page is stale
 *   npx tsx scripts/repair-lesson.ts --write    rewrite the generated parts of docs/repair-a-room.md
 */

import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CliIo } from "../src/cli/io.js";
import { runCli } from "../src/cli/run.js";
import { isDirectRun } from "./direct-run.js";

export const REPO = resolve(fileURLToPath(new URL(".", import.meta.url)), "..");
export const PAGE = "docs/repair-a-room.md";
export const LESSON_DIR = "docs/lessons/repair-a-room";
export const STUDIO = "examples/studio.arch";

/** The lesson's inputs in order, each with the file it is the next save of. */
export const STEPS: ReadonlyArray<{ n: number; file: string; prev: string }> = [
  { n: 1, file: `${LESSON_DIR}/step-1.arch`, prev: STUDIO },
  { n: 2, file: `${LESSON_DIR}/step-2.arch`, prev: `${LESSON_DIR}/step-1.arch` },
  { n: 3, file: `${LESSON_DIR}/step-3.arch`, prev: `${LESSON_DIR}/step-2.arch` },
];

/** The room the lesson disconnects and reconnects, and the door that does it. */
export const BEDROOM = "r_bed";

export const startMarker = (n: number): string => `<!-- repair-a-room:step-${n}:start -->`;
export const endMarker = (n: number): string => `<!-- repair-a-room:step-${n}:end -->`;

export const read = (path: string): string => readFileSync(join(REPO, path), "utf8").replace(/\r\n/g, "\n");

/** Index of the first line after the file's leading `#` comment header. */
export function headerLength(lines: readonly string[]): number {
  let i = 0;
  while (i < lines.length && lines[i]!.startsWith("#")) i++;
  return i;
}

/** The file without its leading `#` comment header: the plan the step saves. */
export function body(source: string): string {
  const lines = source.split("\n");
  return lines.slice(headerLength(lines)).join("\n");
}

type Op = { kind: " " | "-" | "+"; text: string; a: number; b: number };

/** A line diff (longest common subsequence), `a`/`b` the 1-based line numbers in each file. */
function diffLines(a: readonly string[], b: readonly string[], offA: number, offB: number): Op[] {
  const n = a.length;
  const m = b.length;
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--)
    for (let j = m - 1; j >= 0; j--)
      lcs[i]![j] = a[i] === b[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
  const ops: Op[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      ops.push({ kind: " ", text: a[i]!, a: offA + i + 1, b: offB + j + 1 });
      i++;
      j++;
    } else if (j < m && (i === n || lcs[i]![j + 1]! >= lcs[i + 1]![j]!)) {
      ops.push({ kind: "+", text: b[j]!, a: offA + i, b: offB + j + 1 });
      j++;
    } else {
      ops.push({ kind: "-", text: a[i]!, a: offA + i + 1, b: offB + j });
      i++;
    }
  }
  return ops;
}

/** A unified diff of the two plans (headers left out), two lines of context, file line numbers. */
export function renderDiff(prevPath: string, curPath: string, prev: string, cur: string): string {
  const pa = prev.split("\n");
  const pb = cur.split("\n");
  const ha = headerLength(pa);
  const hb = headerLength(pb);
  const ops = diffLines(pa.slice(ha), pb.slice(hb), ha, hb);
  const CONTEXT = 2;
  const changed = ops.map((o, k) => (o.kind !== " " ? k : -1)).filter((k) => k >= 0);
  if (!changed.length) throw new Error(`repair-lesson: ${curPath} saves the same plan as ${prevPath}`);
  const out = [`--- ${prevPath}`, `+++ ${curPath}`];
  let k = 0;
  while (k < changed.length) {
    const from = Math.max(0, changed[k]! - CONTEXT);
    let to = changed[k]!;
    while (k + 1 < changed.length && changed[k + 1]! - to <= 2 * CONTEXT + 1) to = changed[++k]!;
    to = Math.min(ops.length - 1, to + CONTEXT);
    k++;
    const hunk = ops.slice(from, to + 1);
    const aLines = hunk.filter((o) => o.kind !== "+");
    const bLines = hunk.filter((o) => o.kind !== "-");
    const aStart = aLines[0]?.a ?? hunk[0]!.a;
    const bStart = bLines[0]?.b ?? hunk[0]!.b;
    out.push(`@@ -${aStart},${aLines.length} +${bStart},${bLines.length} @@`);
    for (const o of hunk) out.push(`${o.kind}${o.text}`);
  }
  return out.join("\n");
}

/** Runs one command: `stdout` alone, and `shown`, both streams in the order a terminal shows them. */
async function runArchlang(
  args: readonly string[],
  cwd: string,
): Promise<{ status: number; stdout: string; shown: string }> {
  const out: Buffer[] = [];
  const shown: Buffer[] = [];
  const sink = (to: Buffer[]): CliIo["stdout"] => ({
    write: (chunk) => {
      to.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : Buffer.from(chunk));
    },
  });
  const io: CliIo = {
    stdout: {
      write: (chunk) => {
        sink(out).write(chunk);
        sink(shown).write(chunk);
      },
    },
    stderr: sink(shown),
    readStdin: () => Buffer.alloc(0),
    cwd: () => cwd,
    env: {},
  };
  const home = process.cwd();
  process.chdir(cwd);
  try {
    const status = await runCli(args, io);
    if (typeof status !== "number") throw new Error(`repair-lesson: \`archlang ${args.join(" ")}\` stayed resident`);
    return { status, stdout: Buffer.concat(out).toString("utf8"), shown: Buffer.concat(shown).toString("utf8") };
  } finally {
    process.chdir(home);
  }
}

interface AccessGraph {
  edges: Array<{ doorId: string; kind: string; between: [string, string] }>;
  rooms: Array<{ id: string; reachable: boolean; depthFromEntrance: number | null }>;
}

/** The bedroom's part of `describe`'s access graph: its row and every door or opening into it. */
export async function bedroomAccess(file: string): Promise<{ room: unknown; ways_in: unknown[] }> {
  const run = await runArchlang(["describe", file.split("/").pop()!, "--json"], join(REPO, LESSON_DIR));
  const access = (JSON.parse(run.stdout) as { access: AccessGraph }).access;
  return {
    room: access.rooms.find((r) => r.id === BEDROOM),
    ways_in: access.edges
      .filter((e) => e.between.includes(BEDROOM))
      .map((e) => ({ doorId: e.doorId, kind: e.kind, between: e.between })),
  };
}

/** `suggest`'s entry for the bedroom, reduced to its first candidate. */
export async function firstSuggestion(file: string): Promise<unknown> {
  const run = await runArchlang(["suggest", file.split("/").pop()!, "--json"], join(REPO, LESSON_DIR));
  const all = (JSON.parse(run.stdout) as { suggestions: Array<{ roomId?: string; candidates: unknown[] }> })
    .suggestions;
  const s = all.find((x) => x.roomId === BEDROOM);
  if (!s) throw new Error(`repair-lesson: suggest offers nothing for ${BEDROOM} in ${file}`);
  return { ...s, candidates: s.candidates.slice(0, 1) };
}

/** Everything between step `n`'s markers. */
export async function renderStep(n: number): Promise<string> {
  const step = STEPS.find((s) => s.n === n)!;
  const name = step.file.split("/").pop()!;
  const source = read(step.file);
  const parts: string[] = [
    `What changed since \`${step.prev.split("/").pop()}\`:`,
    "",
    "```diff",
    renderDiff(step.prev, step.file, read(step.prev), source),
    "```",
    "",
    `What \`lint\` says (default rules):`,
    "",
    "```bash",
    `archlang lint ${name}`,
    "```",
    "",
    "```text",
    (await runArchlang(["lint", name], join(REPO, LESSON_DIR))).shown.trimEnd(),
    "```",
  ];
  if (n > 1) {
    parts.push(
      "",
      "Where the bedroom stands in the access graph (`describe`'s `access`, reduced to the bedroom):",
      "",
      "```bash",
      `archlang describe ${name} --json`,
      "```",
      "",
      "```json",
      JSON.stringify(await bedroomAccess(step.file), null, 2),
      "```",
    );
  }
  if (n === 2) {
    parts.push(
      "",
      "What `suggest` offers for the bedroom (its first candidate; `suggest` files the room under `W_ROOM_UNREACHABLE`):",
      "",
      "```bash",
      `archlang suggest ${name} --json`,
      "```",
      "",
      "```json",
      JSON.stringify(await firstSuggestion(step.file), null, 2),
      "```",
    );
  }
  parts.push("", `The plan, \`${name}\`:`, "", "```arch", source.trimEnd(), "```");
  return parts.join("\n");
}

/** Replace what stands between two marker comments with `body`. */
function fill(text: string, start: string, end: string, content: string): string {
  const a = text.indexOf(start);
  const b = text.indexOf(end);
  if (a < 0 || b < a) throw new Error(`repair-lesson: ${PAGE} lacks the ${start} … ${end} markers`);
  return `${text.slice(0, a + start.length)}\n\n${content}\n\n${text.slice(b)}`;
}

/** The page with every generated part regenerated. */
export async function renderLesson(md: string): Promise<string> {
  let text = md.replace(/\r\n/g, "\n");
  for (const { n } of STEPS) text = fill(text, startMarker(n), endMarker(n), await renderStep(n));
  return text;
}

async function main(): Promise<void> {
  const file = join(REPO, PAGE);
  const current = read(PAGE);
  const text = await renderLesson(current);
  if (process.argv.includes("--write")) {
    writeFileSync(file, text, "utf8");
    process.stdout.write(`${PAGE}: ${text === current ? "already current" : "rewritten"}\n`);
  } else if (text !== current) {
    process.stderr.write(`${PAGE} is stale; run: npx tsx scripts/repair-lesson.ts --write\n`);
    process.exit(1);
  } else {
    process.stdout.write(`${PAGE}: current\n`);
  }
}

if (isDirectRun(import.meta.url)) {
  main().catch((e: unknown) => {
    process.stderr.write(`${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}
