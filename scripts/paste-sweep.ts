/**
 * Put every text the tool prints for pasting back where it points and compile again, over the
 * single slips of `slip-sweep.ts`. Run with "npx tsx scripts/paste-sweep.ts [--sample] [--draws N]
 * [--jobs N]". Only the report goes to stdout. Nothing is written and no hint is judged by its words.
 *
 * Read: `fixes`, whole statements quoted in `hints`, `suggest`'s candidates and the `hint` of
 * `validate --json`'s `next`, plus two kinds of shorter text with one possible place:
 * a "did you mean" name and a quoted clause with the same shape as one in the flagged statement.
 */
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import type { LevelNode, PlanNode, Statement } from "../src/ast.js";
import { cmdValidate } from "../src/cli/commands-analyze.js";
import { eachStatement } from "../src/cursor-walk.js";
import type { Diagnostic, FixEdit, Span } from "../src/diagnostics.js";
import { Data } from "../src/fix-apply.js";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { suggestTopology, type Suggestion } from "../src/suggest.js";
import type { World } from "../src/world.js";
import { isDirectRun } from "./direct-run.js";
import { candidates, diagnose, drawn, examples, folderOf, type Input, plant, SEED, worldOf } from "./slip-sweep.js";

/** The tests that already paste text back. A code one of them names in a string is not a gap. */
export const PASTE_TESTS = Object.freeze([
  "suggest",
  "lint-hint-paste",
  "hint-paste-redraw",
  "hint-paste-review",
  "hint-paste-wall-sill",
  "opening-repairs",
  "lint-fix-texts",
]);

/** What a pasted text raises when a room, wall or edge it names is not in the plan. */
const MISSING_REF = new Set([
  "E_ATTACH_WALL_REF",
  "E_FACING_TARGET",
  "E_FURN_ROOM",
  "E_KEEP_TARGET",
  "E_LAYOUT_REF",
  "E_OPENING_NO_SHARED_WALL",
  "E_PLACE_REF",
  "E_UNKNOWN_REF",
  "E_WALL_BETWEEN_ROOM",
  "W_DOOR_OFF_WALL",
  "W_OPENING_OFF_WALL",
  "W_WINDOW_OFF_WALL",
]);
/** `E_FURN_AGAINST` covers a missing wall and five other faults: only its words tell them apart. */
const missingRef = (d: Diagnostic): boolean =>
  MISSING_REF.has(d.code ?? "") || (d.code === "E_FURN_AGAINST" && /\bbut no (?:wall|room) has\b/.test(d.message));

export const CHANNELS = Object.freeze(["fixes", "hints", "next", "suggest", "name", "clause"] as const);
type Channel = (typeof CHANNELS)[number];
export const OUTCOMES = Object.freeze(["cleared", "cleared+new", "stays", "unparsable"] as const);
type Outcome = (typeof OUTCOMES)[number];

interface Paste {
  channel: Channel;
  code: string;
  /** The diagnostic the text was printed for. Absent for `suggest`, which names a code. */
  target?: Diagnostic;
  level?: number;
  maybe: boolean;
  text: string;
  /** For `name`, the wrong name the text goes over. */
  wrong?: string;
  /** In ascending order, none overlapping another. */
  edits: FixEdit[];
}
/** Text that looks like source and was not pasted, with the reason. Never dropped silently. */
interface Unpasted {
  channel: Channel;
  code: string;
  why: "placeholder" | "imported file" | "no place";
  text: string;
}

const coded = (d: { code?: string }): string => d.code ?? "uncoded";
const quoted = (text: string): { text: string; at: number; end: number }[] =>
  [...text.matchAll(/`([^`]+)`/g)].map((m) => ({ text: m[1]!.trim(), at: m.index, end: m.index + m[0].length }));
const startsStatement = (word: string): boolean => word === "walls" || BUILTIN_REGISTRY.byKeyword.has(word);
const hole = (text: string): boolean => /…|<[^>]*>|\.\.\./.test(text);

/** The statement a diagnostic stands in: the smallest one around its span. */
function statementAt(plan: PlanNode, span: Span): Span | undefined {
  let best: Span | undefined;
  eachStatement(plan, (s: Statement) => {
    if (!s.span || s.span.start > span.start || s.span.end < span.end) return;
    if (!best || s.span.end - s.span.start < best.end - best.start) best = s.span;
  });
  return best;
}

/** Before the brace that closes the storey, or the plan: where `suggest` tells its reader to paste. */
function insertionPoint(source: string, plan: PlanNode, level: number | undefined): number {
  const storey = plan.body.find((s): s is LevelNode => s.kind === "level" && s.level === level);
  const limit = level !== undefined && storey?.span ? storey.span.end : source.length;
  let at = -1;
  for (const t of lex(source).tokens) if (t.start < limit && t.type === "rcurly") at = t.start;
  if (at < 0) throw new Error("Expected a closing brace");
  return at;
}

/** The one run of tokens in `within` with the first word and the token types of `clause`. */
function clausePlace(source: string, clause: string, within: Span, near: Span): Span | undefined {
  const want = lex(clause).tokens.filter((t) => t.type !== "eof");
  const have = lex(source).tokens.filter((t) => t.start >= within.start && t.end <= within.end);
  const places: Span[] = [];
  for (let i = 0; i + want.length <= have.length; i++) {
    if (have[i]!.value !== want[0]!.value) continue;
    if (!want.every((t, j) => have[i + j]!.type === t.type)) continue;
    places.push({ start: have[i]!.start, end: have[i + want.length - 1]!.end });
  }
  if (places.length <= 1) return places[0];
  const touching = places.filter((p) => p.start < near.end && near.start < p.end);
  return touching.length === 1 ? touching[0] : undefined;
}

/** Everything one text offers for one diagnostic. */
function fromText(source: string, plan: PlanNode, d: Diagnostic, hint: string, channel: "hints" | "next") {
  const pastes: Paste[] = [];
  const unpasted: Unpasted[] = [];
  const code = coded(d);
  const base = { code, target: d, maybe: false };
  const add = (c: Channel, text: string, edits: FixEdit[]) => pastes.push({ ...base, channel: c, text, edits });
  const local = d.file === undefined;
  const skip = (c: Channel, text: string, why: Unpasted["why"]) => unpasted.push({ channel: c, code, why, text });

  // `did you mean` replaces the name the hint or the diagnostic points at.
  const mean = /did you mean (?:`([^`]+)`|"([^"]+)")/.exec(hint);
  const name = mean?.[1] ?? mean?.[2];
  if (name !== undefined && channel === "hints") {
    const marked = d.span ? source.slice(d.span.start, d.span.end) : "";
    const dots = name.split(".").length;
    // The wrong name is the one quoted before the question, else the one the message quotes.
    const wrong = [hint.slice(0, mean!.index), d.message]
      .flatMap((t) => [...t.matchAll(/[`"]([\w.]+)[`"]/g)].map((m) => m[1]!))
      .find((w) => w.split(".").length === dots && marked.split(/[^\w.]+/).includes(w));
    if (!local || !d.span) skip("name", name, local ? "no place" : "imported file");
    else if (wrong !== undefined) {
      const at = d.span.start + new RegExp(`(?<![\\w.])${wrong.replaceAll(".", "\\.")}(?![\\w.])`).exec(marked)!.index;
      pastes.push({
        ...base,
        channel: "name",
        text: name,
        wrong,
        edits: [{ span: { start: at, end: at + wrong.length }, newText: name }],
      });
    } else skip("name", name, "no place");
  }

  // Statements joined by "and" are one set, pasted together.
  let set: { text: string; end: number }[] = [];
  const flush = () => {
    if (!set.length) return;
    const at = insertionPoint(source, plan, d.level);
    const text = set.map((s) => s.text).join("\n");
    add(channel, text, [{ span: { start: at, end: at }, newText: `\n${text}\n` }]);
    set = [];
  };
  for (const { text, at, end } of quoted(hint)) {
    if (set.length && !/^(?:,| and|, and) $/.test(hint.slice(set.at(-1)!.end, at))) flush();
    const words = text.split(/\s+/);
    if (words.length < 2 || source.includes(text) || text === name) continue;
    if (startsStatement(words[0]!)) {
      // Two words name a kind (`door glazed_sliding`), and text without a figure is a form's name.
      if (words.length < 3 || (!/\d/.test(text) && !hole(text))) continue;
      if (hole(text)) skip(channel, text, "placeholder");
      else set.push({ text, end });
    } else if (channel === "hints" && /^[a-z]/.test(text) && /\d/.test(text)) {
      // W_OPENING_OVERLAP offers a place for either opening: "Or move the …" is the related one's.
      const span = hint.startsWith("Or move the ") ? d.relatedSpans?.find((x) => !x.file)?.span : d.span;
      const statement = span && local ? statementAt(plan, span) : undefined;
      const place = statement && !hole(text) ? clausePlace(source, text, statement, span!) : undefined;
      if (place) add("clause", text, [{ span: place, newText: text }]);
      else skip("clause", text, hole(text) ? "placeholder" : local ? "no place" : "imported file");
    }
  }
  flush();
  return { pastes, unpasted };
}

/** Every text printed for one plan, each with the edit that puts it where it points. */
export function offered(source: string, diagnostics: Diagnostic[], suggestions: Suggestion[], next?: string) {
  const plan = parse(source).plan;
  const pastes: Paste[] = [];
  const unpasted: Unpasted[] = [];
  if (!plan) return { pastes, unpasted };
  for (const d of diagnostics) {
    for (const f of d.fixes ?? []) {
      const code = coded(d);
      const text = f.edits.map((e) => e.newText || "∅").join(" + ");
      if (f.file !== undefined || d.file !== undefined)
        unpasted.push({ channel: "fixes", code, why: "imported file", text });
      else if (f.applicability !== "machine-applicable" && f.applicability !== "maybe-incorrect")
        unpasted.push({ channel: "fixes", code, why: "placeholder", text });
      else {
        const edits = [...f.edits].sort((a, b) => a.span.start - b.span.start);
        pastes.push({
          channel: "fixes",
          code,
          target: d,
          maybe: f.applicability === "maybe-incorrect",
          text,
          edits,
        });
      }
    }
    for (const hint of d.hints ?? []) {
      const r = fromText(source, plan, d, hint, "hints");
      pastes.push(...r.pastes);
      unpasted.push(...r.unpasted);
    }
  }
  // `next` repeats the first hint of one diagnostic, or the catalogue's text when it has none.
  const first = diagnostics.find((d) => next !== undefined && (d.hints?.[0] ?? next) === next);
  if (next !== undefined && first) {
    const r = fromText(source, plan, first, next, "next");
    pastes.push(...r.pastes);
    unpasted.push(...r.unpasted);
  }
  for (const s of suggestions) {
    const at = s.insertAt ?? source.lastIndexOf("}");
    for (const c of s.candidates)
      pastes.push({
        channel: "suggest",
        code: s.code,
        ...(s.level === undefined ? {} : { level: s.level }),
        maybe: false,
        text: c.insertText,
        edits: [{ span: { start: at, end: at }, newText: `\n${c.insertText}\n` }],
      });
  }
  return { pastes, unpasted };
}

const place = (d: Diagnostic, span = d.span): string =>
  [coded(d), d.file ?? "", d.level ?? "", d.instance ?? "", span ? `${span.start}-${span.end}` : ""].join("|");
function tally(keys: string[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const k of keys) out.set(k, (out.get(k) ?? 0) + 1);
  return out;
}

/** Where a span of the old text stands after the edits. One inside replaced text grows to all of it. */
function moved(span: Span, edits: FixEdit[]): Span {
  const at = (offset: number, side: "start" | "end"): number => {
    let shift = 0;
    for (const { span: s, newText } of edits) {
      if (s.start === s.end ? s.start < offset || (s.start === offset && side === "start") : s.end <= offset)
        shift += newText.length - (s.end - s.start);
      else if (s.start < offset) return s.start + shift + (side === "start" ? 0 : newText.length);
    }
    return offset + shift;
  };
  return { start: at(span.start, "start"), end: at(span.end, "end") };
}

/** The part of `name` that `other` does not share: `r_hall` in `r_hall.cx` beside `z_hall.cx`. */
export function ownPart(name: string, other: string): string {
  const a = name.split(".");
  const b = other.split(".");
  while (a.length > 1 && b.length > 1 && a.at(-1) === b.at(-1)) {
    a.pop();
    b.pop();
  }
  while (a.length > 1 && b.length > 1 && a[0] === b[0]) {
    a.shift();
    b.shift();
  }
  return a.join(".");
}

/** Paste one text and read what the plan raises now. `applies` is false when the text names a
 *  room, wall or edge the plan does not have where it was pasted. */
export function judge(source: string, before: Diagnostic[], paste: Paste, read: (source: string) => Diagnostic[]) {
  const table = new Data(source);
  for (const e of paste.edits) table.replaceRange(e.span.start, e.span.end, e.newText);
  const output = table.render();
  const syntax = (s: string) => parse(s).diagnostics.filter((d) => d.severity === "error").length;
  const after = read(output);
  let shift = 0;
  const pasted = paste.edits.map(({ span, newText }) => {
    const start = span.start + shift;
    shift += newText.length - (span.end - span.start);
    return { start, end: start + newText.length };
  });
  const old = new Set(
    before.map((d) => (d.file === undefined && d.span ? place(d, moved(d.span, paste.edits)) : place(d))),
  );
  // `walls from rooms` derives no wall while the plan has another error, so none is missing yet.
  const pending = after.some((d) => d.severity === "error" && old.has(place(d)));
  const applies = !after.some(
    (d) =>
      missingRef(d) &&
      !(pending && d.code === "E_OPENING_NO_SHARED_WALL") &&
      d.file === undefined &&
      d.span &&
      pasted.some((p) => p.start < d.span!.end && d.span!.start < p.end) &&
      // A fault that stood there before the paste says nothing about the text, unless it names it.
      (!old.has(place(d)) ||
        [d.message, ...(d.hints ?? [])].some(
          (t) => t.includes(`\`${paste.text}\` in `) || t.includes(`"${paste.text}" in `),
        )),
  );
  const was = tally(
    before.map((d) => (d.file === undefined && d.span ? place(d, moved(d.span, paste.edits)) : place(d))),
  );
  const is = tally(after.map((d) => place(d)));
  const grown = new Set([...is].flatMap(([k, n]) => (n > (was.get(k) ?? 0) ? [k] : [])));
  const gained = [...grown].map((k) => k.split("|")[0]!).sort();
  // Every new finding quotes the same wrong name: its next use, which the first error was hiding.
  const wrongId = paste.wrong === undefined ? undefined : ownPart(paste.wrong, paste.text);
  const nextUse =
    wrongId !== undefined &&
    grown.size > 0 &&
    after.every((d) => !grown.has(place(d)) || d.message.split(/[^\w.]+|\./).includes(wrongId));
  const t = paste.target;
  let cleared: boolean;
  if (t) {
    const key = t.file === undefined && t.span ? place(t, moved(t.span, paste.edits)) : place(t);
    cleared = (is.get(key) ?? 0) < (was.get(key) ?? 0);
  } else {
    // `suggest` answers a code on a storey, and W_ROOM_DISCONNECTED under its broader name.
    const same = (d: Diagnostic) =>
      d.level === paste.level &&
      (d.code === paste.code || (paste.code === "W_ROOM_UNREACHABLE" && d.code === "W_ROOM_DISCONNECTED"));
    cleared = after.filter(same).length < before.filter(same).length;
  }
  // A new error silences lint, so a warning that is gone with it was not answered.
  const errors = (ds: Diagnostic[]) => ds.filter((d) => d.severity === "error").length;
  if (t?.severity !== "error" && errors(after) > errors(before)) cleared = false;
  const outcome: Outcome =
    syntax(output) > syntax(source) ? "unparsable" : !cleared ? "stays" : gained.length ? "cleared+new" : "cleared";
  return { output, outcome, gained, nextUse, applies };
}

export interface Row {
  file: string;
  slip: string;
  channel: Channel;
  code: string;
  maybe: boolean;
  text: string;
  outcome: Outcome;
  gained: string[];
  /** All of `gained` is about the next use of the wrong name the text went over. */
  nextUse: boolean;
  /** For `name`: the id offered, and whether the slip renamed the lost id to it. */
  offer?: { id: string; renamed: boolean };
  applies: boolean;
}

/** `next.hint` as `validate --json` itself prints it, run on stdin from the plan's own folder. */
export function printedNext(source: string, cwd: string): string | undefined {
  let json = "";
  const text = (write: (chunk: string) => void) => ({ write: (chunk: string | Uint8Array) => write(String(chunk)) });
  cmdValidate(
    { _: ["-"], json: true },
    {
      readStdin: () => Buffer.from(source),
      stdout: text((chunk) => {
        json += chunk;
      }),
      stderr: text((chunk) => {
        throw new Error(chunk);
      }),
      cwd: () => cwd,
      env: {},
    },
  );
  return (JSON.parse(json) as { next: { hint?: string } | null }).next?.hint;
}

/** Everything printed for one plan, pasted back one text at a time. */
export function inventory(
  input: { file: string; slip: string; source: string; renamed?: string },
  world: World,
  diagnostics = diagnose(input.source, world),
  next?: string,
) {
  const { file, slip, source, renamed } = input;
  const cache = new Map<string, Diagnostic[]>();
  const read = (s: string) => {
    const ds = cache.get(s) ?? diagnose(s, world);
    cache.set(s, ds);
    return ds;
  };
  const errors = diagnostics.some((d) => d.severity === "error");
  const { pastes, unpasted } = offered(source, diagnostics, errors ? [] : suggestTopology(source, { world }), next);
  const rows: Row[] = [];
  const seen = new Set<string>();
  for (const p of pastes) {
    // A body placed twice raises one finding per copy, all with the same text for the same place.
    const key = [p.channel, p.code, p.target ? place(p.target) : p.level, p.text].join("\n");
    if (seen.has(key)) continue;
    seen.add(key);
    const { outcome, gained, nextUse, applies } = judge(source, diagnostics, p, read);
    // A word of the grammar can be offered too: only an id is one of these.
    const id = p.wrong !== undefined && /^[\w.]+$/.test(p.text) ? ownPart(p.text, p.wrong) : undefined;
    rows.push({
      file,
      slip,
      channel: p.channel,
      code: p.code,
      maybe: p.maybe,
      text: p.text,
      outcome,
      gained,
      nextUse,
      ...(id === undefined ? {} : { offer: { id, renamed: id === renamed } }),
      applies,
    });
  }
  const left = [...new Map(unpasted.map((u) => [[u.channel, u.code, u.why, u.text].join("\n"), u])).values()];
  return { rows, unpasted: left, codes: [...new Set(diagnostics.map(coded))] };
}

export interface Result {
  plans: number;
  slips: number;
  diagnosed: number;
  rows: Row[];
  unpasted: Unpasted[];
  codes: string[];
}

export function sweepFile(input: Input, draws: number): Result {
  const { file, source } = input;
  const world = worldOf(file);
  const out: Result = { plans: 0, slips: 0, diagnosed: 0, rows: [], unpasted: [], codes: [] };
  if (diagnose(source, world).length) return out;
  out.plans = 1;
  const edits = candidates(source, world);
  const taken = new Set<string>();
  for (let draw = 0; draw < draws; draw++)
    for (const { edit } of drawn(file, edits, draw)) {
      const slip = `${edit.operator} [${edit.start},${edit.end}) ${edit.after || "∅"}`;
      if (taken.has(slip)) continue;
      taken.add(slip);
      out.slips++;
      const planted = plant(source, edit);
      const ds = diagnose(planted, world);
      // The whole id the changed letter stands in.
      const renamed =
        edit.operator === "id-letter"
          ? /\w*$/.exec(planted.slice(0, edit.start))![0] + /^\w*/.exec(planted.slice(edit.start))![0]
          : undefined;
      const r = inventory(
        { file, slip, source: planted, renamed },
        world,
        ds,
        ds.length ? printedNext(planted, folderOf(file)) : undefined,
      );
      if (r.codes.length) out.diagnosed++;
      out.rows.push(...r.rows);
      out.unpasted.push(...r.unpasted);
      out.codes.push(...r.codes);
    }
  return out;
}

export function merge(parts: Result[]): Result {
  const sum = (k: "plans" | "slips" | "diagnosed") => parts.reduce((n, p) => n + p[k], 0);
  return {
    plans: sum("plans"),
    slips: sum("slips"),
    diagnosed: sum("diagnosed"),
    rows: parts.flatMap((p) => p.rows),
    unpasted: parts.flatMap((p) => p.unpasted),
    codes: [...new Set(parts.flatMap((p) => p.codes))].sort(),
  };
}

/** Code → the paste tests that name it in a string (a comment does not count). */
export function pasteCoverage(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const name of PASTE_TESTS) {
    const text = readFileSync(new URL(`../test/${name}.test.ts`, import.meta.url), "utf8");
    const code = text
      .split("\n")
      .filter((l) => !/^\s*(?:\/\/|\/?\*)/.test(l))
      .join("\n");
    for (const c of new Set(code.match(/\b[EW]_[A-Z][A-Z_]*[A-Z]\b/g))) out.set(c, [...(out.get(c) ?? []), name]);
  }
  return out;
}

const cell = (text: string): string => text.replaceAll("\n", " ⏎ ").replaceAll("|", "\\|");

export function report(r: Result, draws: number, covered = pasteCoverage()): string {
  const lines = [
    `Seed ${SEED}, ${draws} draw${draws > 1 ? "s" : ""}. ${r.plans} clean plans, ${r.slips} slips, ${r.diagnosed} with a diagnostic, ${r.rows.length} texts pasted.`,
  ];
  const groups = (rows: Row[]) => {
    const by = new Map<string, Row[]>();
    for (const row of rows) {
      const k = `${row.code}|${row.channel}`;
      by.set(k, [...(by.get(k) ?? []), row]);
    }
    return [...by].sort(([a], [b]) => (a < b ? -1 : 1));
  };
  const table = (title: string, rows: Row[]) => {
    lines.push("", title, "");
    if (!rows.length) return void lines.push("None.");
    lines.push("| Code | Text | Pasted | Cleared | Cleared, new | Stays | Unparsable | Not applicable | Paste tests |");
    lines.push("|---|---|---:|---:|---:|---:|---:|---:|---|");
    for (const [k, all] of groups(rows)) {
      const [code, channel] = k.split("|");
      const counts = OUTCOMES.map((o) => all.filter((x) => x.outcome === o).length);
      lines.push(
        `| ${code} | ${channel} | ${all.length} | ${counts.join(" | ")} | ${all.filter((x) => !x.applies).length} | ${covered.get(code!)?.join(", ") ?? "**gap**"} |`,
      );
    }
  };
  table(
    "## Counts",
    r.rows.filter((x) => !x.maybe),
  );
  table(
    "## `maybe-incorrect` fixes, not failures",
    r.rows.filter((x) => x.maybe),
  );

  const names = r.rows.filter((x) => x.offer);
  lines.push("", "## What the new findings are", "");
  lines.push(
    "| Code | Text | Cleared, new | Only the next use of the wrong name | Another finding | Codes of the others |",
  );
  lines.push("|---|---|---:|---:|---:|---|");
  for (const [k, all] of groups(r.rows.filter((x) => !x.maybe && x.outcome === "cleared+new"))) {
    const others = all.filter((x) => !x.nextUse);
    const by = [...tally(others.flatMap((x) => [...new Set(x.gained)]))].sort(([a], [b]) => (a < b ? -1 : 1));
    lines.push(
      `| ${k.replaceAll("|", " | ")} | ${all.length} | ${all.length - others.length} | ${others.length} | ${by.map(([c, n]) => `${c} ${n}`).join(", ") || "-"} |`,
    );
  }
  const grid = r.rows.filter((x) => x.channel === "suggest" && x.outcome === "cleared+new");
  const gridOnly = grid.filter((x) => x.gained.every((c) => c === "W_GRID_SNAPPED")).length;
  lines.push("", `\`suggest\` choices with nothing new but \`W_GRID_SNAPPED\`: ${gridOnly}.`);

  // One plan asks for the same id at many uses: each id counts once per slip.
  lines.push("", '## Ids offered by "did you mean", once per slip', "");
  lines.push("| Slip | Ids offered | The renamed id | Another id |", "|---|---:|---:|---:|");
  const offers = new Map(names.map((x) => [[x.file, x.slip, x.offer!.id].join("\n"), x]));
  const byOp = new Map<string, Row[]>();
  for (const x of offers.values()) {
    const op = x.slip.split(" ")[0]!;
    byOp.set(op, [...(byOp.get(op) ?? []), x]);
  }
  for (const [op, all] of [...byOp].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const renamed = all.filter((x) => x.offer!.renamed).length;
    lines.push(`| ${op} | ${all.length} | ${renamed} | ${all.length - renamed} |`);
  }

  const wrongly = (renamed: boolean, nextUse: boolean) =>
    names.filter((x) => x.outcome === "cleared+new" && x.offer!.renamed === renamed && x.nextUse === nextUse).length;
  lines.push("", "The names pasted that cleared with a new finding, by what was offered:", "");
  lines.push("| Offered | Only the next use | Another finding |", "|---|---:|---:|");
  lines.push(`| The renamed id | ${wrongly(true, true)} | ${wrongly(true, false)} |`);
  lines.push(`| Another id | ${wrongly(false, true)} | ${wrongly(false, false)} |`);

  lines.push("", "## Looks like source, not pasted", "");
  const left = tally(r.unpasted.map((u) => `${u.code} | ${u.channel} | ${u.why}`));
  if (left.size) lines.push("| Code | Text | Why | Count | One of them |", "|---|---|---|---:|---|");
  else lines.push("None.");
  for (const [k, n] of [...left].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const one = r.unpasted.find((u) => `${u.code} | ${u.channel} | ${u.why}` === k)!;
    lines.push(`| ${k} | ${n} | \`${cell(one.text)}\` |`);
  }

  const spoke = new Set([...r.rows, ...r.unpasted].map((x) => x.code));
  const mute = r.codes.filter((c) => !spoke.has(c));
  lines.push("", "## Raised with no text to paste", "", mute.map((c) => `\`${c}\``).join(", ") || "None.");

  // The first of each kind in file order, so a reader can replay one without the whole run.
  lines.push("", "## One of each that did not simply clear", "");
  lines.push("| Code | Text | Result | File | Slip | Pasted | New |", "|---|---|---|---|---|---|---|");
  const shown = new Set<string>();
  for (const row of [...r.rows].sort((a, b) => (a.code < b.code ? -1 : a.code > b.code ? 1 : 0))) {
    if (row.outcome === "cleared" && row.applies) continue;
    const result = `${row.outcome}${row.applies ? "" : ", not applicable"}${row.maybe ? " (maybe)" : ""}`;
    const k = [row.code, row.channel, result, row.outcome === "cleared+new" ? row.gained.join() : ""].join("|");
    if (shown.has(k)) continue;
    shown.add(k);
    lines.push(
      `| ${row.code} | ${row.channel} | ${result} | ${row.file} | ${cell(row.slip)} | \`${cell(row.text)}\` | ${[...new Set(row.gained)].join(", ") || "-"} |`,
    );
  }
  return `${lines.join("\n")}\n`;
}

/** One child per job, each with every `jobs`th plan. Results return in file order, so `--jobs` never moves the report. */
async function sweepAll(inputs: Input[], draws: number, jobs: number): Promise<Result> {
  const parts: Result[] = [];
  await Promise.all(
    Array.from({ length: jobs }, (_, k) => {
      const args = [...process.execArgv, fileURLToPath(import.meta.url), "--worker", `${draws}`];
      const own = inputs.map((_, i) => i).filter((i) => i % jobs === k);
      return new Promise<void>((done, fail) => {
        const child = spawn(process.execPath, args, { stdio: ["pipe", "pipe", "inherit"] });
        let out = "";
        child.stdout.setEncoding("utf8").on("data", (s: string) => {
          out += s;
        });
        child.on("error", fail);
        child.on("close", (code) => {
          if (code !== 0) return fail(new Error(`a paste-sweep worker exited ${code}`));
          const got = JSON.parse(out) as Result[];
          for (const [n, i] of own.entries()) parts[i] = got[n]!;
          done();
        });
        child.stdin.end(JSON.stringify(own.map((i) => inputs[i])));
      });
    }),
  );
  return merge(parts);
}

if (isDirectRun(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args[0] === "--worker") {
    const inputs = JSON.parse(readFileSync(0, "utf8")) as Input[];
    process.stdout.write(JSON.stringify(inputs.map((i) => sweepFile(i, Number(args[1])))));
  } else {
    let sample = false;
    const counts = { "--draws": 1, "--jobs": 1 };
    for (let i = 0; i < args.length; i++) {
      const a = args[i]!;
      const n = Number(args[i + 1]);
      if (a === "--sample") sample = true;
      else if ((a === "--draws" || a === "--jobs") && Number.isInteger(n) && n >= 1 && n <= 16) {
        counts[a] = n;
        i++;
      } else throw new Error("Usage: paste-sweep.ts [--sample] [--draws N] [--jobs N] (N from 1 to 16)");
    }
    const { "--draws": draws, "--jobs": jobs } = counts;
    const result = await sweepAll(examples(sample), draws, jobs);
    process.stdout.write(report(result, draws));
  }
}
