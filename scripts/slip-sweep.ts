/**
 * Plant one slip at a time in clean examples. More than three diagnostics is a cascade,
 * even if the first one points at the edit. Run with "npx tsx scripts/slip-sweep.ts"
 * (all examples) or add --sample (CI). Only the report goes to stdout.
 */
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { USE_KINDS, type Statement } from "../src/ast.js";
import { cmdFix } from "../src/cli/commands-author.js";
import { EXIT, makeNodeWorld } from "../src/cli/io.js";
import { sha256Hex } from "../src/cli/source-hash.js";
import { compile } from "../src/compile.js";
import { eachStatement } from "../src/cursor-walk.js";
import type { Diagnostic, Span } from "../src/diagnostics.js";
import { collectIdScopes } from "../src/id-spans.js";
import { lex } from "../src/lexer.js";
import { lintAfterCompile } from "../src/lint.js";
import { symbolsOf } from "../src/lsp-ids.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { resolveAllUnmemoised } from "../src/resolve-full.js";
import { resolveParsed } from "../src/resolve-plan.js";
import type { World } from "../src/world.js";
import { isDirectRun } from "./direct-run.js";

const CASCADE_ABOVE = 3;
export const SEED = 116;
const ROOT = fileURLToPath(new URL("../examples/", import.meta.url));
const SAMPLE = ["accessible.arch", "one-room.arch"];
export const OPERATORS = Object.freeze([
  "id-letter",
  "drop-statement",
  "drop-clause",
  "mm-div-1000",
  "past-wall",
  "overlap",
  "flip-door",
  "change-use",
] as const);
type Operator = (typeof OPERATORS)[number];

export interface Input {
  file: string;
  source: string;
}

export interface Edit extends Span {
  operator: Operator;
  before: string;
  after: string;
}

type Offer = (operator: Operator, span: Span, after: string) => void;

// Only absolute, grid-aligned rectangles written in the same storey. A neighbour
// starting at the top-right or bottom-left corner shares a positive length of edge.
// Neither room moves with its neighbour, so growing one dimension crosses that edge.
function overlaps(body: Statement[], grid: number, source: string, offer: Offer) {
  const corners = new Set<string>();
  const rectangles = [];
  for (const s of body) {
    if (s.kind !== "room" || !s.at || !s.size || !s.sizeSpan) continue;
    const { x, y } = s.at;
    const { w, h } = s.size;
    if (x.t !== "num" || y.t !== "num" || w.t !== "num" || h.t !== "num") continue;
    if (![x.value, y.value, w.value, h.value].every((n) => Number.isSafeInteger(n) && n % (grid || 1) === 0)) continue;
    const { start, end } = s.sizeSpan;
    if (source.slice(start, end) !== `${w.value}x${h.value}`) continue;
    corners.add(`${x.value},${y.value}`);
    rectangles.push({ x: x.value, y: y.value, w: w.value, h: h.value, start, end });
  }
  const step = grid || 1;
  for (const { x, y, w, h, start, end } of rectangles) {
    if (corners.has(`${x + w},${y}`)) offer("overlap", { start, end: start + String(w).length }, String(w + step));
    if (corners.has(`${x},${y + h}`)) offer("overlap", { start: end - String(h).length, end }, String(h + step));
  }
}

// Use the parser's spans and resolution's actual lookups. No comment, quoted
// keyword, uncalled component or imported body is a source of edits.
export function candidates(source: string, world: World): Edit[] {
  const parsed = parse(source);
  const plan = parsed.plan;
  if (!plan) throw new Error("Expected a parsed plan");
  const { scopes, reached, value } = collectIdScopes(() =>
    resolveParsed(source, parsed, BUILTIN_REGISTRY, world, resolveAllUnmemoised),
  );
  if (!value.ir) throw new Error("Expected a resolved plan");
  const active = new Set(reached.flatMap((starts) => [...starts]));
  const edits: Edit[] = [];
  const offer: Offer = (operator, { start, end }, after) => {
    const before = source.slice(start, end);
    if (!before || before === after || start < 0 || end > source.length) throw new Error(`${operator}: invalid site`);
    edits.push({ operator, start, end, before, after });
  };

  for (const symbol of symbolsOf(source, scopes)) {
    if (symbol.blocked || !symbol.uses.length) continue;
    const letter = /[a-z]/i.exec(symbol.name);
    if (!letter) continue;
    const start = symbol.decl.start + letter.index;
    offer("id-letter", { start, end: start + 1 }, letter[0] === "z" ? "y" : "z");
  }

  overlaps(plan.body, plan.grid, source, offer);
  for (const s of plan.body) if (s.kind === "level") overlaps(s.body, plan.grid, source, offer);

  const { tokens } = lex(source);
  const index = new Map(tokens.map((t, i) => [t.start, i]));
  eachStatement(plan, (s) => {
    if (
      s.kind !== "room" &&
      s.kind !== "wall" &&
      s.kind !== "door" &&
      s.kind !== "window" &&
      s.kind !== "opening" &&
      s.kind !== "furniture"
    )
      return;
    if (!s.span || !active.has(s.span.start)) return;
    offer("drop-statement", s.span, "");
    if (s.kind === "wall" && s.thicknessSpan) {
      const { start, end } = s.thicknessSpan;
      const mm = source.slice(start, end);
      if (/^[1-9]\d*$/.test(mm)) offer("mm-div-1000", s.thicknessSpan, String(Number(mm) / 1000));
    }
    if (s.kind === "window" || s.kind === "door" || s.kind === "opening") {
      const a = s.attach;
      if (a?.posSpan && a.pos.kind === "percent" && a.pos.value?.t === "num") {
        const i = index.get(a.posSpan.start)!;
        const number = tokens[i + 1]!;
        if (number.type === "number" && tokens[i + 2]?.type === "percent") offer("past-wall", number, "101");
      }
    }
    if (s.kind !== "room" && s.kind !== "door") return;
    const first = index.get(s.span.start);
    if (first === undefined) throw new Error(`Missing statement at ${s.span.start}`);
    for (let i = first + 1; tokens[i]!.start < s.span.end; i++) {
      const key = tokens[i]!;
      const arg = tokens[i + 1]!;
      if (key.type !== "ident" || arg.end > s.span.end) continue;
      if (s.kind === "room") {
        if (key.value === "label" && arg.type === "string" && !s.labelAt)
          offer("drop-clause", { start: key.start, end: arg.end }, "");
        if (key.value === "uses" && s.uses?.[0] === arg.value) {
          const other = USE_KINDS.find((u) => !s.uses!.includes(u));
          if (other) offer("change-use", arg, other);
        }
      } else {
        if (key.value === "hinge" && arg.value === s.hinge)
          offer("flip-door", arg, arg.value === "left" ? "right" : "left");
        if (key.value === "swing" && arg.value === s.swing) offer("flip-door", arg, arg.value === "in" ? "out" : "in");
      }
    }
  });
  return edits;
}

function bytes(source: string, { start, end }: Span): Span {
  return { start: Buffer.byteLength(source.slice(0, start)), end: Buffer.byteLength(source.slice(0, end)) };
}

// All three positions are in the mutated file. A nonempty replacement must fit
// wholly inside the diagnostic. A deletion leaves a caret at the cut. An equal
// caret or a span containing that byte covers it, a span ending there does not.
export function classify(source: string, replacement: Span, diagnostics: Diagnostic[]) {
  const site = bytes(source, replacement);
  const covers = (location: { file?: string; span?: Span }) => {
    if (location.file !== undefined || !location.span) return false;
    const { start, end } = bytes(source, location.span);
    if (site.start === site.end) return start === site.start || (start < site.start && site.start < end);
    return start <= site.start && site.end <= end;
  };
  const first = diagnostics[0];
  const cover = !first ? "-" : covers(first) ? "span" : first.relatedSpans?.some(covers) ? "related" : "-";
  const count = diagnostics.length;
  const outcome = !count ? "silent" : count > CASCADE_ABOVE ? "cascade" : cover === "-" ? "elsewhere" : "hit";
  return { site, count, first: first ? (first.code ?? "uncoded") : "-", cover, outcome };
}

// Run the CLI handler itself, including its multi-pass rollback and applicability
// policy. stdin keeps the examples read-only. A failed compile is a valid dry run.
async function restores(source: string, original: string, cwd: string): Promise<boolean> {
  let json = "";
  const code = await cmdFix(
    { _: ["-"], json: true, dryRun: true },
    {
      readStdin: () => Buffer.from(source),
      stdout: {
        write: (chunk) => {
          json += chunk;
        },
      },
      stderr: {
        write: (chunk) => {
          throw new Error(String(chunk));
        },
      },
      cwd: () => cwd,
      env: {},
    },
  );
  const result = JSON.parse(json);
  if ((code !== EXIT.OK && code !== EXIT.USER) || result.wrote !== false || !result.output_hash)
    throw new Error("fix --dry-run failed");
  return result.output_hash === sha256Hex(original);
}

export function plant(source: string, edit: Edit) {
  const { operator, start, end, before, after } = edit;
  if (!before || before === after || start < 0 || end > source.length || source.slice(start, end) !== before)
    throw new Error(`${operator}: missing or unchanged text at ${start}`);
  return source.slice(0, start) + after + source.slice(end);
}

export const folderOf = (file: string): string => dirname(join(ROOT, file));
/** An example's own world: imports resolve from the folder the plan is in. */
export const worldOf = (file: string): World => makeNodeWorld(folderOf(file), ROOT);

/** One seeded edit per operator with a site in this file, and how many sites each had. Draw 0 is the sweep's own. */
export function drawn(file: string, edits: Edit[], draw = 0): { edit: Edit; sites: number }[] {
  const pools = new Map<Operator, Edit[]>();
  for (const edit of edits) {
    const pool = pools.get(edit.operator) ?? [];
    pool.push(edit);
    pools.set(edit.operator, pool);
  }
  return [...pools].map(([op, pool]) => {
    const key = `${SEED}:${file}:${op}${draw ? `:${draw}` : ""}`;
    const at = Number.parseInt(sha256Hex(key).slice(0, 8), 16);
    return { edit: pool[at % pool.length]!, sites: pool.length };
  });
}

// The paired lint entry avoids counting W_DOOR_OFF_WALL twice.
export function diagnose(source: string, world: World) {
  return [...compile(source, { world }).diagnostics, ...lintAfterCompile(source, { world })];
}

export async function measure(input: Input, edit: Edit) {
  const cwd = folderOf(input.file);
  const source = plant(input.source, edit);
  const world = makeNodeWorld(cwd, ROOT);
  const diagnostics = diagnose(source, world);
  const replacement = { start: edit.start, end: edit.start + edit.after.length };
  return {
    file: input.file,
    operator: edit.operator,
    oldEnd: Buffer.byteLength(input.source.slice(0, edit.end)),
    after: edit.after,
    ...classify(source, replacement, diagnostics),
    restored: await restores(source, input.source, cwd),
  };
}

type Row = Awaited<ReturnType<typeof measure>>;

export async function sweep(inputs: Input[]) {
  const rows: Row[] = [];
  const excluded: string[] = [];
  const sites = new Map<Operator, number>();
  for (const input of inputs) {
    const { file, source } = input;
    const world = worldOf(file);
    const ds = diagnose(source, world);
    if (ds.length) {
      excluded.push(`${file} (${ds[0]!.code})`);
      continue;
    }
    const edits = candidates(source, world);
    if (!edits.length) throw new Error(`${file}: no editable text`);
    // Only draw from eligible sites. Every operator must have a nonempty
    // population across the corpus, even in sample mode.
    for (const { edit, sites: n } of drawn(file, edits)) {
      sites.set(edit.operator, (sites.get(edit.operator) ?? 0) + n);
      rows.push(await measure(input, edit));
    }
  }
  const missing = OPERATORS.filter((op) => !sites.get(op));
  if (missing.length) throw new Error(`No editable text for ${missing.join(", ")}`);
  return { rows, sites, excluded, clean: inputs.length - excluded.length };
}

export function report({ rows, sites, excluded, clean }: Awaited<ReturnType<typeof sweep>>): string {
  const lines = [
    `Seed ${SEED}. ${clean} clean plans, ${excluded.length} excluded, ${rows.length} single edits.`,
    "",
    "| Operator | Sites | Planted | Hit | Elsewhere | Cascade | Silent | Restored |",
    "|---|---:|---:|---:|---:|---:|---:|---:|",
  ];
  for (const op of OPERATORS) {
    const all = rows.filter((r) => r.operator === op);
    const counts = ["hit", "elsewhere", "cascade", "silent"].map((k) => all.filter((r) => r.outcome === k).length);
    lines.push(
      `| ${op} | ${sites.get(op)} | ${all.length} | ${counts.join(" | ")} | ${all.filter((r) => r.restored).length} |`,
    );
  }
  if (excluded.length) lines.push("", "Excluded by first diagnostic", "", ...excluded.map((f) => `- ${f}`));
  lines.push(
    "",
    "| File | Operator | Original bytes | Insert | New end | First | Cover | Count | Result | Restored |",
    "|---|---|---|---|---:|---|---|---:|---|---|",
  );
  for (const { file, operator, site, oldEnd, after, first, cover, count, outcome, restored } of rows) {
    lines.push(
      `| ${file} | ${operator} | [${site.start},${oldEnd}) | ${after || "∅"} | ${site.end} | ${first} | ${cover} | ${count} | ${outcome} | ${restored ? "yes" : "no"} |`,
    );
  }
  return lines.join("\n") + "\n";
}

export function examples(sample: boolean): Input[] {
  const files = sample
    ? SAMPLE
    : readdirSync(ROOT, { recursive: true, encoding: "utf8" })
        .filter((f) => f.endsWith(".arch"))
        .map((f) => f.replaceAll(sep, "/"))
        .sort();
  return files.map((file) => ({ file, source: readFileSync(join(ROOT, file), "utf8") }));
}

if (isDirectRun(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.length && (args.length !== 1 || args[0] !== "--sample")) throw new Error("Usage: slip-sweep.ts [--sample]");
  process.stdout.write(report(await sweep(examples(args.length === 1))));
}
