/**
 * What a change did to the original agreement: a receipt with one record for the next program and
 * one text for a person, both about the same parent plan. No DOM and no React.
 *
 * It keeps three questions apart, because one of them passing says nothing about the others:
 *
 *  - Did the plan draw?
 *  - Is its own strict check clean? A plan that lowers or drops a minimum passes this.
 *  - Does it still do what was agreed? The agreement is kept outside every plan ({@link Agreement}),
 *    measured against it on its own, and only a person's words change it.
 *
 * Nothing here compares plans itself. `impact` says what changed, `describe` what the plan holds and
 * strict `validate` what it breaks ({@link Tools}); where a host has no such tool, or it fails, the
 * receipt says "not checked" and never "fine".
 *
 * A receipt chooses nothing and permits nothing but starting the next edit from the plan it is about:
 * sending, sharing or overwriting a file is another permission.
 */
import { type ChosenBy, type EditRequest, fenced, sameVersion, sha256Hex, type VersionRef } from "./continue-from";

/** One thing that was agreed, kept apart from every plan and never read back out of one. */
export interface Condition {
  id: string;
  /** The person's own words. */
  words: string;
  /** How it is measured. Absent, or on a basis no tool here reads, it is reported as not checked. */
  measure?: Measure;
}

export interface Measure {
  /**
   * `shorter-clear-span` is the shorter span between wall faces, whichever way it runs: the only one
   * read here. A width in a named direction, or on wall centrelines, is another basis: name it, and
   * it stays not checked rather than being credited to the shorter span.
   */
  basis: "shorter-clear-span" | (string & {});
  /** The room's id. */
  room: string;
  /**
   * The room's label in the plan the agreement was made on ("" for none). An id can move to another
   * room, and only this tells the agreed one: without it a plan is held against the one before it
   * alone. When a person agrees to a new label, write it here.
   */
  label?: string;
  /**
   * The number of the `level` the room stands on. Two storeys may each have a room of one id; without
   * this, such a plan is not checked, because nothing says which of the two was agreed on.
   */
  storey?: number;
  minMm: number;
  /** The plan the agreement was made on wrote it as a `keep`, so a plan without it dropped it. */
  written?: boolean;
}

/** A later word on a condition. Only a person's counts; an agent's is shown as a proposal. */
export interface Revision {
  condition: string;
  by: "person" | "agent";
  words: string;
  /** The new minimum, or that the condition no longer holds. */
  to: { minMm: number } | "withdrawn";
}

export interface Agreement {
  conditions: readonly Condition[];
  /** Questions nobody has answered. Nothing a drawing shows closes one. */
  open: readonly string[];
  /** In order; for one condition the last word of a person holds. */
  revisions?: readonly Revision[];
  /** The person wants to confirm every plan themselves. */
  confirmEach?: boolean;
}

// ---------------------------------------------------------------------------------------
// The tools

/** One diagnostic, as far as a receipt needs it. */
export interface Finding {
  code: string;
  message: string;
}

/** A condition measured apart from what the plan itself states. */
export type Reading =
  | { pass: boolean; mm?: number }
  /** `cannot`: the tool has no such measure at all. Without it, the tool looked and would not give a figure. */
  | { why: string; cannot?: true };

/** What a strict check answers: the plan's own findings, and each measured condition by its place in `ask`. */
export interface Checked {
  drawn: boolean;
  findings: Finding[];
  readings: Reading[];
}

/**
 * What the host can call. Leave out what it lacks. `describe` and `impact` answer as `describe()` and
 * `impact()` do; each may throw or refuse, which reads as "not checked".
 */
export interface Tools {
  /** What answered, with its version: `@chanmeng666/archlang 1.75.0`. */
  name: string;
  check?(source: string, ask: readonly Measure[]): Promise<Checked>;
  /** Lint alone. It draws nothing and sees no broken minimum, so it never settles a condition. */
  lint?(source: string): Promise<Finding[]>;
  describe?(source: string): Promise<unknown>;
  impact?(before: string, after: string): Promise<unknown>;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const rows = (x: unknown): Record<string, unknown>[] => (Array.isArray(x) ? x.filter(isRecord) : []);
const at = (x: unknown, key: string): unknown => (isRecord(x) ? x[key] : undefined);
const texts = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
const numbers = (x: unknown): number[] => (Array.isArray(x) ? x.filter((n) => typeof n === "number") : []);
const num = (x: unknown): number | undefined => (typeof x === "number" && Number.isFinite(x) ? x : undefined);
/** Words out of a plan or a tool, on one line and of a bounded length: they cannot pass for a line of ours. */
const line = (x: unknown): string => {
  const s = String(x ?? "").replace(/\s+/g, " ");
  return s.length > 300 ? `${s.slice(0, 299)}…` : s;
};
const finding = (d: Record<string, unknown>): Finding => ({ code: line(d.code), message: line(d.message) });

/** What a tool's note calls the source of the minimum; no figure is ever read out of it. */
const SOURCE = "the original agreement";
/** The refusals of a host's own limits. They come as diagnostics and say nothing about the plan. */
const HOST_LIMITS = new Set(["E_INPUT_TOO_LARGE", "E_RATE_LIMITED"]);
const hostRefusal = (out: unknown): string | undefined => {
  const d =
    at(out, "ok") === false ? rows(at(out, "diagnostics")).find((x) => HOST_LIMITS.has(String(x.code))) : undefined;
  return d && line(`the server refused the call: ${d.code} ${d.message}`);
};
const intentOf = (ask: readonly Measure[]) => ({
  roomDimensions: ask.map((m) => ({ room: m.room, clearSpanMm: { min: m.minMm, source: SOURCE } })),
});
const pathOf = (i: number) => `/roomDimensions/${i}/clearSpanMm`;
const CANNOT = "this version of the tool cannot measure a clear span";
const REFUSED = "the tool did not accept the agreement";

/**
 * What each condition reads when the tool refused the brief, from its pathed reasons. One bad
 * condition refuses them all, so the others say that it was not theirs. A tool that does not know
 * the measure refuses it as well: that is a lack of the tool, not a fault of the agreement.
 */
function refusedBrief(errors: readonly string[], ask: readonly Measure[]): Reading[] {
  const lacks = errors.some((e) => /^\/roomDimensions(\/\d+\/clearSpanMm)?: unknown key$/.test(e));
  const own = new Map<number, string[]>();
  const faults = errors.filter(
    (e) => !lacks || !/^\/roomDimensions(\/\d+\/clearSpanMm)?: unknown key$|^\/roomDimensions\/\d+: /.test(e),
  );
  for (const e of faults) {
    const i = /^\/roomDimensions\/(\d+)[/:]/.exec(e)?.[1];
    if (i !== undefined) own.set(Number(i), [...(own.get(Number(i)) ?? []), e]);
  }
  return ask.map((_, i): Reading => {
    const mine = own.get(i);
    if (mine) return { why: line(`${REFUSED}: ${mine.join("; ")}`) };
    if (lacks) return { why: CANNOT, cannot: true };
    const other = own.size ? " because of another condition" : "";
    return { why: line(`${REFUSED}${other}: ${faults.join("; ") || "it gave no reason"}`) };
  });
}

/** The functions of `@chanmeng666/archlang` a receipt uses, for a host that runs the compiler itself. */
export interface Core {
  compile(source: string): { diagnostics: readonly { code?: string; severity: string; message: string }[] };
  lint(source: string): readonly { code?: string; message: string }[];
  describe(source: string): unknown;
  impact(before: string, after: string): unknown;
  // The brief's type has grown with the compiler; an older one answers with no measure, never wrongly.
  validateIntent(source: string, intent: never): unknown;
  /** Reads a brief as an MCP server does and says what is wrong with it; `validateIntent` alone does not. */
  intentFromJson?(value: unknown): { errors: readonly string[] };
}

export function coreTools(core: Core, version: string): Tools {
  return {
    name: `@chanmeng666/archlang ${version}`,
    async check(source, ask) {
      const { diagnostics } = core.compile(source);
      const errors = ask.length ? (core.intentFromJson?.(intentOf(ask)).errors ?? []) : [];
      const refused = errors.length ? refusedBrief(errors, ask) : undefined;
      const measures =
        ask.length && !refused ? rows(at(core.validateIntent(source, intentOf(ask) as never), "measures")) : [];
      const byPath = new Map(measures.map((m) => [m.path, m]));
      return {
        drawn: !diagnostics.some((d) => d.severity === "error"),
        findings: [
          ...diagnostics,
          ...core.lint(source).filter((d) => !/^W_(DOOR|WINDOW|OPENING)_OFF_WALL$/.test(d.code ?? "")),
        ].map((d) => finding({ ...d })),
        readings: ask.map((_, i): Reading => {
          if (refused?.[i]) return refused[i];
          const m = byPath.get(pathOf(i));
          if (!m) return { why: CANNOT, cannot: true };
          // One room, one figure: an id used twice is `room-ambiguous`, with none.
          const [mm, ...more] = numbers(m.measured);
          if (mm === undefined || more.length || typeof m.pass !== "boolean")
            return { why: line(m.reason ?? m.clearSpanIssue ?? "not measured") };
          return { pass: m.pass, mm };
        }),
      };
    },
    lint: async (source) => core.lint(source).map((d) => finding({ ...d })),
    describe: async (source) => core.describe(source),
    impact: async (before, after) => core.impact(before, after),
  };
}

/**
 * The same over an ArchLang MCP server, by what it lists: `names` are its `tools/list` names and
 * `call` gives one tool's JSON answer. A tool it does not list is left out, so its part reads as not checked.
 */
export function mcpTools(
  call: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  names: readonly string[],
  server: string,
): Tools {
  const has = new Set(names);
  /** An answer that is a verdict. A refused call is not one: a plan at fault is told apart by `error_kind`. */
  const ask = async (name: string, args: Record<string, unknown>): Promise<unknown> => {
    const out = await call(name, args);
    if (!isRecord(out)) throw new Error("no answer");
    const limit = hostRefusal(out);
    if (limit !== undefined) throw new Error(limit);
    if (out.error_kind !== undefined && out.error_kind !== "source") throw new Error(line(out.error ?? out.error_kind));
    return out;
  };
  const validate = async (source: string, measures: readonly Measure[]): Promise<Checked> => {
    let out: unknown;
    const lacks: Reading = { why: CANNOT, cannot: true };
    let no: readonly Reading[] = [];
    if (measures.length) {
      const got = await call("validate", { source, strict: true, intent: intentOf(measures) });
      // A server may refuse the brief; the plan's own check still counts.
      const limit = hostRefusal(got);
      if (limit !== undefined) no = measures.map(() => ({ why: limit }));
      else if (isRecord(got) && got.error_kind === undefined) out = got;
      else if (isRecord(got) && Array.isArray(got.intentErrors)) no = refusedBrief(texts(got.intentErrors), measures);
      else if (isRecord(got)) no = measures.map(() => ({ why: line(got.error ?? "the call was refused") }));
    }
    out ??= await ask("validate", { source, strict: true });
    if (!isRecord(out) || !Array.isArray(out.diagnostics)) throw new Error("no answer");
    const found = rows(out.diagnostics);
    const scope = at(out.intent, "scope");
    const read = new Set(rows(at(scope, "bases")).map((b) => b.path));
    const unmeasured = new Set(texts(at(scope, "unmeasured")));
    const unmet = new Set(rows(at(scope, "unmet")).map((u) => u.path));
    const figures = new Map(rows(at(out.intent, "measures")).map((m) => [m.path, numbers(m.measured)]));
    const said = rows(at(out.intent, "violations")).map((v) => String(v.message ?? ""));
    return {
      drawn: !found.some((d) => String(d.code).startsWith("E_")),
      findings: found.map(finding),
      readings: measures.map((_, i): Reading => {
        const path = pathOf(i);
        if (!read.has(path)) return no[i] ?? lacks;
        const words = said.find((s) => s.startsWith(`intent ${path}:`)) ?? "";
        if (unmeasured.has(path)) return { why: line(words.slice(`intent ${path}: `.length) || "not measured") };
        const [figure, ...more] = figures.get(path) ?? [];
        if (figure !== undefined && more.length === 0) return { pass: !unmet.has(path), mm: figure };
        // An older server gives it only in the sentence. A room's label stands before it, so the last one is ours.
        const mm = [...words.matchAll(/clear span (\d+(?:\.\d+)?) mm between wall faces/g)].at(-1)?.[1];
        return { pass: !unmet.has(path), ...(mm === undefined ? {} : { mm: Number(mm) }) };
      }),
    };
  };
  return {
    name: server,
    ...(has.has("validate") ? { check: validate } : {}),
    ...(has.has("lint")
      ? {
          lint: async (source: string) => {
            const out = await ask("lint", { source });
            if (!Array.isArray(at(out, "diagnostics"))) throw new Error("no answer");
            return rows(at(out, "diagnostics")).map(finding);
          },
        }
      : {}),
    ...(has.has("describe") ? { describe: (source: string) => ask("describe", { source }) } : {}),
    ...(has.has("impact")
      ? { impact: (before: string, after: string) => ask("impact", { source: after, against: before }) }
      : {}),
  };
}

// ---------------------------------------------------------------------------------------
// The receipt

/** One condition: what was said, what holds now, and what the plan measures and states. */
export interface ConditionReport {
  id: string;
  words: string;
  measure?: Measure;
  /** What a person changed about it since, in their words. */
  revised?: { words: string; to: Revision["to"] };
  result: "met" | "short" | "unchecked" | "withdrawn";
  mm?: number;
  spareMm?: number;
  /** The figure is the plan's own `keep` row, for want of a tool that measures: it does not see an open side. */
  fromKeep?: true;
  why?: string;
  /**
   * What the plan itself writes, for a condition the original plan wrote: `held` at the agreed
   * minimum or a stricter one, `weaker` (lower, or no longer `hard`), or `missing`.
   */
  inPlan?: "held" | "weaker" | "missing" | "unchecked";
  /** With `weaker`: what it writes instead. */
  writes?: string;
}

/** One element the change moved. `because` is absent for the statement that was edited itself. Where the
 *  comparison left the cause out for its size, `because` says that. */
export interface Consequence {
  name: string;
  detail: string;
  because?: string;
}

/** What `impact` found between the parent and the candidate, in its own three classes. */
export interface Comparison {
  changed: Consequence[];
  /** What stayed although something it depends on changed. */
  stayed: string[];
  /** The number of the storey `areaDeltaM2` is of, on a plan of several. */
  storey?: number;
  /** Floor area of the lowest storey, after minus before. */
  areaDeltaM2?: number;
  /** The same for each other storey something changed on. */
  otherAreas?: { storey: number; deltaM2: number }[];
  /** The rooms whose net area changed though their outline did not: `impact` lists them apart from `changed`. */
  netAreas?: { name: string; beforeM2: number; afterM2: number }[];
  added: Finding[];
  cleared: Finding[];
  unchanged: number;
  /** Minimums and other `keep`s written on one side only. */
  keepsAdded: string[];
  keepsRemoved: string[];
  /** Whole parts or storeys it did not compare: no row about them proves nothing. */
  gaps: string[];
  /** What it never reads of an element, on any plan. */
  notRead: string[];
}

/** What set the chosen parent apart from another plan that met the agreement as well. */
export interface Difference {
  name: string;
  detail: string;
  kept: boolean;
}

export interface Receipt {
  kind: "archlang-agreement-receipt";
  v: 1;
  /** The plan the change started from, with its source: what to go back to. */
  parent: { ref: VersionRef; by: ChosenBy; source: string };
  request: { id: string; instruction: string };
  candidate: { message?: string; revision?: number; sourceHash: string };
  tool: string;
  drawn: boolean | null;
  /** The plan's own check: strict `validate`, or lint alone; null when neither ran. */
  own: { by: "validate" | "lint"; findings: Finding[] } | null;
  conditions: ConditionReport[];
  proposals: Revision[];
  open: string[];
  /**
   * Each `keep` of the parent the plan no longer holds as strictly, apart from those a condition
   * already answers for; null when it was not checked. `impact` does not say that one was softened.
   */
  keepsLost: string[] | null;
  /**
   * The plan's windows, null when nothing could list them. How each opens is open on every plan: no
   * tool reads it, and a sill height `describe` gives may be the compiler's default.
   */
  windows: string[] | null;
  comparison: Comparison | { why: string };
  /** Present when the parent was chosen over another plan. */
  /** `why` says what was not compared. The `rows` beside it were found all the same. */
  differences?: { from: string; rows: Difference[]; why?: string } | { from: string; why: string };
  confirmEach: boolean;
  /**
   * `continue`: the plan can be the next parent. `reject`: it breaks the agreement, so go back to the
   * parent; no one has to be asked. `ask`: only a person can settle what is listed.
   */
  next: "continue" | "reject" | "ask";
  reasons: string[];
  /** All a receipt permits. Sending, sharing and overwriting are other permissions. */
  permits: "next-edit";
}

/** An agreement comes from outside, as JSON: a minimum in it can be anything (`NaN` arrives as null). */
const isMin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const mm = (v: unknown): string =>
  num(v) === undefined ? "no usable figure" : `${num(v)?.toLocaleString("en-US", { maximumFractionDigits: 3 })} mm`;
const message = (e: unknown): string => line(e instanceof Error ? e.message : e) || "no answer";
const LACKS = "this host has no tool for it";

type Answer = { got: unknown } | { why: string };
/** A `describe` answer about a plan that resolves, else undefined. */
const factsOf = (d: Answer): unknown => ("got" in d && at(d.got, "ok") === true ? d.got : undefined);
/** The top of a `describe` answer is the lowest storey; a plan of several lists each under `levels`. */
const storeys = (facts: unknown): unknown[] =>
  Array.isArray(at(facts, "levels")) ? rows(at(facts, "levels")) : [facts];

/** Which room is meant: its id, and its storey where the agreement gives one. */
type Which = Pick<Measure, "room" | "storey">;
/** A `keep` row carries the storey it was written on, as `level`. */
const isClear = (k: Record<string, unknown>, { room, storey }: Which) =>
  k.form === "min clear" && texts(k.targets)[0] === room && (storey === undefined || k.level === storey);
const clearRows = (facts: unknown, m: Which) => rows(at(facts, "keeps")).filter((k) => isClear(k, m));
const onStorey = (n: number | undefined): string => (n === undefined ? "" : ` on storey ${n}`);
/** A `min clear` row's minimum as written, in thousandths of a mm: both figures are on that lattice. */
const written = (k: Record<string, unknown>): number | undefined => {
  const [measured, residual] = [num(k.measured_mm), num(k.residual_mm)];
  return measured === undefined || residual === undefined ? undefined : Math.round((measured - residual) * 1000);
};

/**
 * The room's clear span where the plan happens to state any minimum for it: `describe` measures the
 * walls, whatever number the plan asks for. It also measures to a bare edge where a wall is missing,
 * so it never stands in for a tool that looked and refused.
 */
function spanIn(facts: unknown, m: Measure): number | undefined {
  const own = clearRows(facts, m);
  const read = own.flatMap((k) => (k.skipped_walls === 0 ? (num(k.measured_mm) ?? []) : []));
  return own.length > 0 && read.length === own.length ? read.reduce((a, b) => Math.min(a, b)) : undefined;
}

/** What the plan writes for the condition, by the threshold of its own rows. */
function writtenFor(facts: unknown, m: Measure): Pick<ConditionReport, "inPlan" | "writes"> {
  const own = clearRows(facts, m);
  if (own.length === 0) return { inPlan: "missing" };
  const atLeast = Math.round(m.minMm * 1000);
  if (own.some((k) => k.grade === "hard" && (written(k) ?? -1) >= atLeast)) return { inPlan: "held" };
  if (own.some((k) => written(k) === undefined)) return { inPlan: "unchecked" };
  return { inPlan: "weaker", writes: own.map((k) => line(`${k.keep} ${k.grade}`)).join("; ") };
}

/** Each room a plan has under an id (one storey has at most one): its label and its storey's number. */
const placesOf = (facts: unknown, { room, storey }: Which): { label: string; raw: string; storey?: number }[] =>
  storeys(facts).flatMap((l) => {
    const level = num(at(l, "level"));
    if (storey !== undefined && level !== storey) return [];
    return rows(at(l, "rooms"))
      .filter((r) => r.id === room)
      .map((r) => ({
        label: line(r.label),
        raw: String(r.label ?? ""),
        ...(level === undefined ? {} : { storey: level }),
      }));
  });

/**
 * Why the agreed id cannot be taken for the agreed room, or undefined when it can. The agreement's own
 * label decides; the plan before stands in only where the agreement gives none, because a wrong label
 * let through once would otherwise be the right one from then on. An id on several storeys is several
 * rooms: only the agreement's own storey says which.
 */
function otherRoom(before: unknown, after: unknown, m: Measure): string | undefined {
  const { label, storey } = m;
  const id = `\`${line(m.room)}\`${onStorey(storey)}`;
  const [was, is] = [placesOf(before, m), placesOf(after, m)];
  const name = (all: { label: string }[]) => (all.length ? all.map((l) => `“${l.label}”`).join(", ") : "absent");
  if (is.length === 0) return `the plan has no room ${id}; if it was renamed, say which one is meant`;
  const several = [is, was].find((all) => all.length > 1);
  if (several)
    return `${several === is ? "the plan" : "the plan this one started from"} has a room ${id} on storeys ${several.map((p) => p.storey).join(" and ")}, and the agreement does not say which one is meant`;
  const [from, to] = [was[0]?.storey, is[0]?.storey];
  if (from !== undefined && to !== undefined && from !== to)
    return `the room ${id} is on storey ${to} here and on storey ${from} in the plan this one started from`;
  if (label !== undefined)
    return is.every((l) => l.label === line(label))
      ? undefined
      : `the room ${id} is called ${name(is)} here and ${name([{ label: line(label) }])} in the plan the agreement was made on`;
  return JSON.stringify(was.map((l) => l.label)) === JSON.stringify(is.map((l) => l.label))
    ? undefined
    : `the room ${id} is called ${name(is)} here and ${name(was)} in the plan this one started from`;
}

/**
 * The measure as a tool can bind it. Its room selector takes an id or a label and no storey, so an id
 * that several storeys use is asked for by the agreed room's label, where only that room has it. Where
 * that does not single it out the tool finds the id ambiguous and gives no figure.
 */
function selected(facts: unknown, m: Measure): Measure {
  if (m.storey === undefined || placesOf(facts, { room: m.room }).length < 2) return m;
  const label = placesOf(facts, m)[0]?.raw;
  const like = storeys(facts).flatMap((l) => rows(at(l, "rooms")).filter((r) => r.id === label || r.label === label));
  return label && like.length === 1 ? { ...m, room: label } : m;
}

const GRADES = ["advisory", "soft", "hard"];

/**
 * The parent's `keep`s the plan no longer holds as strictly: gone, or of a weaker grade. A `min clear`
 * replaced by a stricter one is held. `answered` leaves out a row a condition already reports on.
 * An `offset` or `fixed` row has no value in `describe`, so it is known by its text alone: a distance
 * given by a `let` whose value changed is not noticed. One pass over each plan's rows.
 */
function lostKeeps(before: unknown, after: unknown, answered: (k: Record<string, unknown>) => boolean): string[] {
  const rank = (k: Record<string, unknown>) => GRADES.indexOf(String(k.grade));
  const room = (k: Record<string, unknown>) => JSON.stringify([k.level ?? null, texts(k.targets)[0]]);
  // A `min clear` is its room and its minimum: its text may name a `let` whose value changed.
  const same = (k: Record<string, unknown>) => {
    const min = k.form === "min clear" ? written(k) : undefined;
    return min === undefined ? JSON.stringify([k.level ?? null, k.keep]) : `${room(k)} ${min}`;
  };
  // How many like rows the plan has at each grade, and the highest minimum per room from each grade up.
  const left = new Map<string, number[]>();
  const strictest = new Map<string, number[]>();
  for (const k of rows(at(after, "keeps"))) {
    const g = rank(k);
    const counts = left.get(same(k)) ?? GRADES.map(() => 0);
    counts[g] = (counts[g] ?? 0) + 1;
    left.set(same(k), counts);
    const min = k.form === "min clear" ? written(k) : undefined;
    if (min === undefined) continue;
    const tops = strictest.get(room(k)) ?? GRADES.map(() => -1);
    strictest.set(
      room(k),
      tops.map((t, i) => (i <= g ? Math.max(t, min) : t)),
    );
  }
  const lost: string[] = [];
  // The strictest first, so that a soft row does not use up the hard one like it.
  for (const k of rows(at(before, "keeps")).sort((a, b) => rank(b) - rank(a))) {
    const [g, counts, min] = [rank(k), left.get(same(k)) ?? [], written(k)];
    const has = GRADES.map((_, i) => i)
      .reverse()
      .find((i) => (counts[i] ?? 0) > 0);
    if (has !== undefined) counts[has] = (counts[has] ?? 0) - 1;
    if ((has !== undefined && has >= g) || answered(k)) continue;
    // Strictly more: a like row that is left over holds its own place, not this one's.
    if (k.form === "min clear" && min !== undefined && (strictest.get(room(k))?.[g] ?? -1) > min) continue;
    const text = line(k.keep);
    // The minimum in figures where the text gives it by a name.
    const value = k.form === "min clear" && min !== undefined && !/ [\d.]+$/.test(text) ? ` (${mm(min / 1000)})` : "";
    const name = `\`${text}\`${value}`;
    lost.push(has === undefined ? `${name} is gone` : `${name} went from ${GRADES[g]} to ${GRADES[has]}`);
  }
  return lost;
}

/** A storey's part of an `impact` report. */
interface Layer {
  /** Its number, on a plan of several storeys. Absent where two lowest storeys of different numbers were compared. */
  storey?: number;
  /** The number each side gives it; absent on a plan without `level` blocks. */
  before?: number;
  after?: number;
  of: unknown;
}
/**
 * The two storeys a report's own lists are of: each side's lowest. Undefined where these differ and one of
 * them was compared with its own number as well, as when a storey is added below: then the report's own
 * lists set two different storeys against each other, and say nothing about either.
 */
function lowestPair(report: unknown): { before?: number; after?: number } | undefined {
  const coverage = at(report, "coverage");
  const own = at(coverage, "elements");
  const [before, after] = ["before", "after"].map((side) => num([at(own, side)].flat()[0]));
  const itself = (side: string, n: number | undefined) =>
    n !== undefined && numbers(at(at(coverage, "other_storeys"), side)).includes(n);
  return before !== after && (itself("before", before) || itself("after", after)) ? undefined : { before, after };
}
/** The report's own lists, which are the lowest storey's, and then each other storey's. */
function layersOf(report: unknown, others = rows(at(report, "other_storeys"))): Layer[] {
  const coverage = at(report, "coverage");
  const all = (side: string) => at(at(coverage, "storeys"), side);
  const several = ["before", "after"].some((side) => numbers(all(side)).length > 1);
  const lowest = lowestPair(report);
  const storey = several && lowest?.before === lowest?.after ? lowest?.before : undefined;
  return [
    ...(lowest ? [{ of: report, ...lowest, ...(storey === undefined ? {} : { storey }) }] : []),
    ...others.map((of) => {
      const n = num(of.level);
      return { of, before: n, after: n, ...(n === undefined ? {} : { storey: n }) };
    }),
  ];
}

/** One changed row of a report, whichever list it stands in. */
interface Changed extends Omit<Layer, "of"> {
  kind: string;
  id: string;
  /** What the after side calls it, and the before side. */
  name: string;
  was: string;
  /** The id of {@link was}: a piece with no written id can have another number on each side. */
  idWas: string;
  /** Added, removed, or on both sides: an old number and a new one can be the same text for two pieces. */
  on: "added" | "removed" | "both";
  detail: string;
  because?: string;
}
const onSides = (change: unknown): Changed["on"] => (change === "added" || change === "removed" ? change : "both");
/**
 * Which number each piece had before and has after, by storey, where the report's `id_deltas` says that one it
 * did not write moved to another. Doors, windows, cased openings and furniture: the kinds whose rows are
 * paired that way.
 */
function numbersOf(report: unknown) {
  const [before, after] = [new Map<string, string>(), new Map<string, string>()];
  const key = (storey: unknown, kind: unknown, id: unknown) => JSON.stringify([num(storey) ?? null, kind, id]);
  for (const d of rows(at(report, "id_deltas"))) {
    if (d.status !== "matched" || !["door", "window", "opening", "furniture"].includes(String(d.kind))) continue;
    before.set(key(d.level, d.kind, d.after), String(d.before));
    after.set(key(d.level, d.kind, d.before), String(d.after));
  }
  return {
    before: (storey: number | undefined, kind: string, id: string) => before.get(key(storey, kind, id)) ?? id,
    after: (storey: number | undefined, kind: string, id: string) => after.get(key(storey, kind, id)) ?? id,
  };
}
/** The figures a roof or roof window row gives of both sides, or of the one that has it. */
const FIGURES: readonly [key: string, words: string, unit: string][] = [
  ["area@M2", "", " m²"],
  ["pitch@Deg", "pitch ", "°"],
  ["eaves@Mm", "eaves ", " mm"],
  ["ridge@Mm", "ridge ", " mm"],
  ["width@Mm", "width ", " mm"],
  ["length@Mm", "length ", " mm"],
];
function roofRow(kind: string, r: Record<string, unknown>): Changed {
  const said = FIGURES.flatMap(([key, words, unit]) => {
    const [a, b] = ["Before", "After"].map((side) => num(r[key.replace("@", side)]));
    if (a === undefined && b === undefined) return [];
    if (a === undefined || b === undefined) return [`${words}${a ?? b}${unit}`];
    return a === b ? [] : [`${words}${a}${unit} → ${b}${unit}`];
  });
  const storey = num(r.level);
  return {
    kind,
    id: String(r.id),
    name: `${kind} ${r.id}`,
    was: `${kind} ${r.idBefore ?? r.id}`,
    idWas: String(r.idBefore ?? r.id),
    on: onSides(r.change),
    detail: line(`${r.change}${said.length ? ` (${said.join("; ")})` : ""}`),
    before: storey,
    after: storey,
    ...(storey === undefined ? {} : { storey }),
  };
}
/** The kinds written beside the storeys, for the whole plan. `impact` compares them with the lowest storey. */
const WHOLE_PLAN: ReadonlySet<string> = new Set(["section", "axis"]);
/**
 * Everything a report says changed. A roof or roof window of the two storeys the report's own lists are of
 * stands in those lists; every other one is in `roofs` and `roof_windows` alone. A report with no
 * `coverage` does not say which it is, and then its unread storeys are a gap already.
 */
function changedOf(report: unknown): Changed[] {
  const own = at(at(report, "coverage"), "elements");
  const renumbered = numbersOf(report);
  const row = (c: Record<string, unknown>, where: Omit<Layer, "of">): Changed => {
    const last = rows(c.why).at(-1);
    const name = `${c.kind} ${c.name}`;
    const id = String(c.id);
    const on = onSides(c.change);
    // The name of a door, window or piece is its id. One only one side has is called what that side calls it.
    const idWas =
      on === "both" && where.before === where.after ? renumbered.before(where.before, String(c.kind), id) : id;
    // A long text of a `let` is in the report's `lets`, which a receipt does not carry.
    const change = String(last?.change).startsWith("changed;") ? "changed" : last?.change;
    const because = c.why_omitted
      ? "something the comparison had no room to list"
      : last && line(`${last.name} ${change}`);
    return {
      ...where,
      kind: String(c.kind),
      id,
      name,
      was: idWas === id ? name : `${c.kind} ${idWas}`,
      idWas,
      on,
      detail: line(c.detail),
      ...(because ? { because } : {}),
    };
  };
  // Where the report's own lists set two different storeys against each other, they still say what became
  // of the whole plan's marks: no other list has those.
  const [before, after] = ["before", "after"].map((side) => num([at(own, side)].flat()[0]));
  const marks = lowestPair(report) ? [] : rows(at(report, "changed")).filter((c) => WHOLE_PLAN.has(String(c.kind)));
  const pair = at(own, "status") === "compared" ? lowestPair(report) : undefined;
  // A plan without `level` beside one with it: the row bears the one number there is.
  const carried = pair ? [pair.before, pair.after, undefined] : [];
  const roofs = (key: string, kind: string) =>
    isRecord(own)
      ? rows(at(report, key))
          .filter((r) => !carried.includes(num(r.level)))
          .map((r) => roofRow(kind, r))
      : [];
  return [
    ...layersOf(report).flatMap(({ of, ...where }) => rows(at(of, "changed")).map((c) => row(c, where))),
    ...marks.map((c) => row(c, { before, after })),
    ...roofs("roofs", "roof"),
    ...roofs("roof_windows", "roof window"),
  ];
}

/** What a storey has of its own, beside its elements: `impact` compares none of it. */
interface StoreyFact {
  /** The storey and the fact, as the plan before numbers them and as the plan after does. */
  was: string;
  is: string;
  /** Its number in the plan after. */
  storey: number | undefined;
  name: string;
  detail: string;
}
const HEIGHTS: Readonly<Record<string, string>> = { storey_height: "height", elevation: "floor level" };
/** A plan that states no height at all reports none; every storey of it is this high. */
const UNSTATED = 3000;
const levelOf = (storey: unknown): number | undefined => num(at(storey, "level"));
/** A plan's storeys from the bottom up, each with its heights: written, or what a plan that states none has. */
const withHeights = (facts: unknown) =>
  storeys(facts)
    .sort((a, b) => (levelOf(a) ?? 0) - (levelOf(b) ?? 0))
    .map((storey, i) => {
      const heights = at(storey, "heights");
      return isRecord(heights)
        ? { storey, heights, stated: true }
        : { storey, heights: { storey_height: UNSTATED, elevation: i * UNSTATED }, stated: false };
    });
/** The storeys two plans share: one number, or each plan's lowest where the other has no storey of its number. */
function sharedStoreys<A, B>(
  from: readonly A[],
  to: readonly B[],
  a: (x: A) => unknown,
  b: (y: B) => unknown,
): [A, B][] {
  const [x0, y0] = [from[0], to[0]];
  const lowest =
    x0 !== undefined && y0 !== undefined && !to.some((y) => b(y) === a(x0)) && !from.some((x) => a(x) === b(y0));
  return from.flatMap((x, i): [A, B][] => {
    const y = lowest && i === 0 ? y0 : to.find((other) => b(other) === a(x));
    return y === undefined ? [] : [[x, y]];
  });
}
/**
 * The heights, levels and name in which a storey differs between two `describe` answers; a storey only one
 * of them has is the comparison's to name. `shifted`: a storey added below or taken away moves the zero
 * that floor levels are counted from, and where no `datum` holds it, that alone changes none of them.
 */
function storeyFacts(before: unknown, after: unknown, shifted = false): StoreyFact[] {
  if (before === undefined || after === undefined) return [];
  const [from, to] = [withHeights(before), withHeights(after)];
  const both = sharedStoreys(
    from,
    to,
    (x) => levelOf(x.storey),
    (y) => levelOf(y.storey),
  );
  const floor = (x: { heights: unknown } | undefined) => num(at(x?.heights, "elevation")) ?? 0;
  const loose = shifted && floor(from[0]) === 0 && floor(to[0]) === 0;
  const [down, up] = loose ? [floor(both[0]?.[0]), floor(both[0]?.[1])] : [0, 0];
  // The kernel adds heights as written, so a sum can differ in its last digit and be the same height.
  const plain = (v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v);
  const facts = (x: (typeof from)[number], zero: number): Record<string, unknown> => ({
    ...Object.fromEntries(Object.entries(x.heights).map(([k, v]) => [k, plain(v)])),
    elevation: plain(floor(x) - zero),
    name: at(x.storey, "name"),
  });
  const says = (v: unknown) => (v === undefined ? "none" : typeof v === "number" ? mm(v) : `“${line(v)}”`);
  return both.flatMap(([x, y]) => {
    const n = levelOf(y.storey);
    const [p, q] = [facts(x, down), facts(y, up)];
    return [...new Set([...Object.keys(p), ...Object.keys(q)])]
      .filter((k) => k !== "walls" && !k.startsWith("clear_height_") && (x.stated || y.stated || k !== "elevation"))
      .filter((k) => JSON.stringify(p[k]) !== JSON.stringify(q[k]))
      .map((k) => ({
        was: JSON.stringify([levelOf(x.storey) ?? null, k]),
        is: JSON.stringify([n ?? null, k]),
        storey: n,
        name: `storey${n === undefined ? "" : ` ${n}`}`,
        detail: `${HEIGHTS[k] ?? line(k.replaceAll("_", " "))} ${says(p[k])} → ${says(q[k])}`,
      }));
  });
}

/** `own`: what the storeys themselves changed, undefined when that is not known. `oneStorey`: both plans have a single storey, so a report with no `coverage` still compared all of it. */
function comparisonOf(
  report: unknown,
  oneStorey: boolean,
  own: readonly StoreyFact[] | undefined,
): Comparison | { why: string } {
  if (at(report, "ok") !== true) return { why: "one of the two plans does not resolve, so nothing was compared" };
  const [diagnostics, keeps, coverage] = [at(report, "diagnostics"), at(report, "keeps"), at(report, "coverage")];
  // A server that stops sending a part must not read as "nothing new".
  if (!Array.isArray(at(report, "changed")) || !Array.isArray(at(diagnostics, "broke")))
    return { why: "the comparison came back incomplete" };
  const gaps: string[] = [];
  const notRead: string[] = [];
  // A compiler older than `coverage` reads the lowest storey's elements and does not say so.
  if (!isRecord(coverage) && !oneStorey) gaps.push("which storeys were compared, which this version does not say");
  // The storeys beside the lowest have a part of their own; an older compiler has none and reads none of them.
  const above = at(coverage, "other_storeys");
  const others = at(above, "status") === "compared" ? rows(at(report, "other_storeys")) : [];
  for (const [part, c] of Object.entries(isRecord(coverage) ? coverage : {})) {
    if (part === "storeys" || part === "other_storeys" || !isRecord(c)) continue;
    // Automatic ids are bookkeeping, and totals say themselves which storey they are of.
    if (part !== "id_deltas" && part !== "totals") {
      const skipped = at(part === "elements" && at(above, "status") === "compared" ? above : c, "not_compared");
      const left = new Set(["before", "after"].flatMap((side) => numbers(at(skipped, side))));
      if (c.status !== "compared") gaps.push(line(part));
      else if (left.size) gaps.push(line(`${part} on storey ${[...left].join(", ")}`));
    }
    notRead.push(...texts(c.not_read).map((n) => line(n.replaceAll("_", " "))));
  }
  if (!own) gaps.push("the heights, floor levels, slabs and names of the storeys");
  const layers = layersOf(report, others);
  const lowest = lowestPair(report);
  for (const l of layers)
    for (const u of rows(at(l.of, "unknown"))) gaps.push(line(`what ${u.id}${onStorey(l.storey)} depends on`));
  const area = lowest && num(at(at(at(report, "totals"), "area_m2"), "delta"));
  const element = (d: Record<string, unknown>) =>
    finding({ ...d, message: `${d.element ? `${d.element}${onStorey(num(d.level))}: ` : ""}${d.message}` });
  const kept = (part: string) => rows(at(keeps, part)).map((k) => line(k.keep));
  const broken = (part: string) =>
    rows(at(keeps, part)).map((k) => `\`keep ${line(k.keep)}\`${onStorey(num(k.level))}`);
  const otherAreas = others.flatMap((o) => {
    const [storey, deltaM2] = [num(o.level), num(at(at(o.totals, "area_m2"), "delta"))];
    return storey === undefined || deltaM2 === undefined ? [] : [{ storey, deltaM2 }];
  });
  const netAreas = layers.flatMap((l) =>
    rows(at(l.of, "net_areas")).flatMap((r) => {
      const [beforeM2, afterM2] = ["before", "after"].map((side) => num(at(r.net_area_m2, side)));
      const name = line(`room ${r.name}${onStorey(l.storey)}`);
      return beforeM2 === undefined || afterM2 === undefined ? [] : [{ name, beforeM2, afterM2 }];
    }),
  );
  return {
    changed: [
      ...(own ?? []).map(({ name, detail }) => ({ name, detail })),
      ...changedOf(report).map(({ name, storey, detail, because }) => ({
        name: line(`${name}${onStorey(storey)}`),
        detail,
        ...(because === undefined ? {} : { because }),
      })),
    ],
    stayed: layers.flatMap((l) => rows(at(l.of, "held")).map((h) => line(`${h.kind} ${h.name}${onStorey(l.storey)}`))),
    ...(lowest === undefined || layers[0]?.storey === undefined ? {} : { storey: layers[0].storey }),
    ...(area === undefined ? {} : { areaDeltaM2: area }),
    ...(otherAreas.length ? { otherAreas } : {}),
    ...(netAreas.length ? { netAreas } : {}),
    // A `keep` that broke is reported by `impact` under `keeps` alone; it is a new finding all the same.
    added: [
      ...rows(at(diagnostics, "broke")).map(element),
      ...broken("broke").map((k) => ({ code: "keep", message: `the plan breaks its own ${k}` })),
    ],
    cleared: [
      ...rows(at(diagnostics, "healed")).map(element),
      ...broken("healed").map((k) => ({ code: "keep", message: `the plan holds its ${k} again` })),
    ],
    unchanged: num(at(diagnostics, "unchanged_count")) ?? 0,
    keepsAdded: kept("added"),
    keepsRemoved: kept("removed"),
    gaps,
    notRead,
  };
}

/** The most rows of one list the text shows; the record holds them all. */
const SHOWN = 12;
const some = (all: readonly string[]): string =>
  all.length > SHOWN ? `${all.slice(0, SHOWN).join(", ")} and ${all.length - SHOWN} more` : all.join(", ");

/** The verdict from what the receipt records, and from nothing else. */
export function decide(r: Omit<Receipt, "next" | "reasons">): Pick<Receipt, "next" | "reasons"> {
  const broken: string[] = [];
  const unsettled: string[] = [];
  if (r.drawn === false) broken.push("The plan does not draw.");
  if (r.drawn === null) unsettled.push("Whether the plan draws was not checked.");
  for (const c of r.conditions) {
    if (c.result === "short" && c.measure)
      broken.push(
        `${line(c.measure.room)}${onStorey(c.measure.storey)} is ${c.spareMm === undefined ? "" : `${mm(-c.spareMm)} `}short of the agreed ${mm(minOf(c) ?? 0)}.`,
      );
    if (c.result === "unchecked") unsettled.push(`Not checked: “${line(c.words)}”`);
    if (c.result === "withdrawn") continue;
    if (c.inPlan === "missing") broken.push("The plan no longer states an agreed minimum, and no person withdrew it.");
    if (c.inPlan === "weaker") broken.push("The plan states a weaker minimum than the one agreed.");
    if (c.inPlan === "unchecked") unsettled.push("Whether the plan still states the agreed minimum was not checked.");
  }
  if (r.own?.by !== "validate") unsettled.push("The plan's own strict check did not run.");
  if ("why" in r.comparison) unsettled.push("What else changed was not compared.");
  else {
    const { added, gaps } = r.comparison;
    if (added.length)
      unsettled.push(`New since the plan it started from: ${[...new Set(added.map((f) => f.code))].join(", ")}.`);
    if (gaps.length) unsettled.push(`Not compared: ${gaps.join("; ")}.`);
  }
  if (r.keepsLost === null) unsettled.push("Whether the plan dropped or softened a `keep` was not checked.");
  else if (r.keepsLost.length) unsettled.push(`Lost since the plan it started from: ${some(r.keepsLost)}.`);
  if (broken.length) return { next: "reject", reasons: [...broken, ...unsettled] };
  if (r.confirmEach) unsettled.push("The person asked to confirm every plan.");
  if (unsettled.length) return { next: "ask", reasons: unsettled };
  const still = [...new Set(r.own?.findings.map((f) => f.code))];
  return {
    next: "continue",
    reasons: [
      "Everything agreed that can be measured holds, and nothing new was found.",
      ...(still.length ? [`Its own strict check still finds ${some(still)}, as in the plan it started from.`] : []),
      ...(r.conditions.some((c) => c.fromKeep)
        ? ["A span was read from the plan's own `keep`, which does not see a side without a wall."]
        : []),
      ...r.conditions.flatMap(({ result, measure: m }) =>
        result === "met" && m && m.label === undefined
          ? [
              `The agreement does not give the label of \`${line(m.room)}\`, so only the plan before says which room it is.`,
            ]
          : [],
      ),
    ],
  };
}

/** The minimum that holds now, in the person's last words. */
const minOf = (c: ConditionReport): number | undefined => {
  const to = c.revised?.to;
  return to === undefined ? c.measure?.minMm : to === "withdrawn" ? undefined : to.minMm;
};

export interface Explained {
  /** The edit that was asked for: its parent, who chose it and its source. */
  request: EditRequest;
  candidate: { source: string; message?: string; revision?: number };
  agreement: Agreement;
  /** Another plan that met the agreement and was not chosen: what set the parent apart is then followed. */
  other?: { message: string; source: string };
  tools: Tools;
}

/**
 * Compare a candidate with its parent and with the agreement. A fixed number of tool calls: one check
 * (and one lint when there is no check), at most three `describe` and two `impact`.
 */
export async function explain({ request, candidate, agreement, other, tools }: Explained): Promise<Receipt> {
  const attempt = async <T>(run: (() => Promise<T>) | undefined): Promise<{ got: T } | { why: string }> => {
    if (!run) return { why: LACKS };
    try {
      return { got: await run() };
    } catch (e) {
      return { why: message(e) };
    }
  };
  const { check, lint, describe, impact } = tools;
  const lastWord = new Map<string, Revision>();
  for (const v of agreement.revisions ?? []) if (v.by === "person") lastWord.set(v.condition, v);

  // What each condition is measured against: the person's last word, else the original.
  const plans = agreement.conditions.map((c) => {
    const said = lastWord.get(c.id);
    const now = c.measure && said && said.to !== "withdrawn" ? { ...c.measure, minMm: said.to.minMm } : c.measure;
    return { c, said, now, reads: now?.basis === "shorter-clear-span" };
  });

  // What the plan holds first: it says on which storeys an agreed id stands.
  const described = await attempt(describe && (() => describe(candidate.source)));
  const ask = plans.flatMap((p) => (p.now && p.reads ? [selected(factsOf(described), p.now)] : []));
  const checked = await attempt(check && (() => check(candidate.source, ask)));
  const linted = "why" in checked ? await attempt(lint && (() => lint(candidate.source))) : undefined;
  const describedParent = await attempt(describe && (() => describe(request.source)));
  const compared = await attempt(impact && (() => impact(request.source, candidate.source)));
  const [before, after] = [factsOf(describedParent), factsOf(described)];

  let read = 0;
  const conditions = plans.map(({ c, said, now, reads }): ConditionReport => {
    const base = {
      id: c.id,
      words: c.words,
      ...(c.measure ? { measure: { ...c.measure } } : {}),
      ...(said ? { revised: { words: said.words, to: said.to } } : {}),
    };
    const withdrawn = said?.to === "withdrawn";
    if (!now || !reads)
      return withdrawn
        ? { ...base, result: "withdrawn" }
        : {
            ...base,
            result: "unchecked",
            why: now ? `nothing here measures “${line(now.basis)}”` : "no tool measures it",
          };
    const place = read++;
    // With no plan before and no label there is nothing to know the room by but its place in this plan.
    const known = before ?? (now.label === undefined ? after : undefined);
    const other = after ? otherRoom(known, after, now) : undefined;
    if (other !== undefined)
      return {
        ...base,
        result: withdrawn ? "withdrawn" : "unchecked",
        why: other,
        ...(now.written && !withdrawn ? { inPlan: "unchecked" as const } : {}),
      };
    const first: Reading =
      "why" in checked ? { why: checked.why } : (checked.got.readings[place] ?? { why: "not measured" });
    // Nothing can be held against such a minimum, whether or not the tool looked at it.
    const unusable = !withdrawn && !isMin(now.minMm);
    // A tool binds an id on whatever storey has it, so without the plan's rooms its figure may be another's.
    const unplaced = now.storey !== undefined && after === undefined;
    const span = !unusable && ("why" in first ? first.cannot : first.mm === undefined) ? spanIn(after, now) : undefined;
    const reading: Reading = unusable
      ? { why: "why" in first && !first.cannot ? first.why : "the agreed minimum is not a number of at least 0" }
      : unplaced
        ? { why: `nothing said whether \`${line(now.room)}\` is on storey ${now.storey}` }
        : span === undefined
          ? first
          : { pass: "why" in first ? span >= now.minMm : first.pass, mm: span };
    const measured =
      "why" in reading || reading.mm === undefined
        ? {}
        : { mm: reading.mm, ...(withdrawn ? {} : { spareMm: Math.round((reading.mm - now.minMm) * 1000) / 1000 }) };
    const result = withdrawn ? "withdrawn" : "why" in reading ? "unchecked" : reading.pass ? "met" : "short";
    return {
      ...base,
      result,
      ...measured,
      ...("why" in reading ? { why: reading.why } : {}),
      ...(span !== undefined && "why" in first ? { fromKeep: true as const } : {}),
      ...(now.written && !withdrawn
        ? after === undefined || unusable
          ? { inPlan: "unchecked" as const }
          : writtenFor(after, now)
        : {}),
    };
  });

  // A person's word on a condition this agreement does not have: said, and held by nothing here.
  for (const v of agreement.revisions ?? [])
    if (v.by === "person" && !agreement.conditions.some((c) => c.id === v.condition))
      conditions.push({
        id: v.condition,
        words: v.words,
        result: "unchecked",
        why: "it changes a condition the agreement does not have",
      });

  // A `min clear` a condition speaks for is judged there, up to the highest the person ever asked for.
  interface Spoken extends Which {
    upTo: number;
    still?: Map<unknown, number>;
  }
  const which = ({ room, storey }: Measure): Which => ({ room, ...(storey === undefined ? {} : { storey }) });
  /** The strictest grade at which the plan writes the room's minimum, by storey. */
  const stated = (m: Measure): Map<unknown, number> => {
    const still = new Map<unknown, number>();
    for (const k of clearRows(after, m))
      if ((written(k) ?? -1) >= Math.round(m.minMm * 1000))
        still.set(k.level, Math.max(still.get(k.level) ?? -1, GRADES.indexOf(String(k.grade))));
    return still;
  };
  const spoken = plans.flatMap(({ c, said, now, reads }, i): Spoken[] => {
    const withdrawn = said?.to === "withdrawn";
    if (!now || !reads || !(now.written || said) || !(withdrawn || isMin(now.minMm))) return [];
    if (now.written && conditions[i]?.inPlan === "unchecked") return [];
    // It speaks for the agreed room only, in both plans; a room taken away has no other to be mistaken for.
    if (otherRoom(before, before, now) !== undefined) return [];
    if (placesOf(after, now).length > 0 && otherRoom(before, after, now) !== undefined) return [];
    const mins = (agreement.revisions ?? []).flatMap((v) =>
      v.by === "person" && v.condition === c.id && v.to !== "withdrawn" ? [v.to.minMm] : [],
    );
    const upTo = Math.round(Math.max(0, ...[c.measure?.minMm, ...mins].filter(isMin)) * 1000);
    // Nothing above says whether the plan states one it was not said to write, so the person's new
    // minimum excuses a row only where the plan writes that minimum, at the row's own grade or a stricter one.
    return [{ ...which(now), upTo, ...(now.written || withdrawn ? {} : { still: stated(now) }) }];
  });
  // What the conditions still in force ask of a room, where no `inPlan` answers for it: no other
  // condition's word excuses a row at or above that, unless the plan still writes it.
  const needed = plans.flatMap(({ said, now, reads }) =>
    now && reads && !now.written && said?.to !== "withdrawn"
      ? [{ ...which(now), from: isMin(now.minMm) ? Math.round(now.minMm * 1000) : 0, still: stated(now) }]
      : [],
  );
  const answered = (k: Record<string, unknown>) => {
    const min = written(k) ?? Number.POSITIVE_INFINITY;
    const holds = (still: Map<unknown, number>) => (still.get(k.level) ?? -1) >= GRADES.indexOf(String(k.grade));
    return (
      spoken.some((c) => isClear(k, c) && min <= c.upTo && (!c.still || holds(c.still))) &&
      !needed.some((c) => isClear(k, c) && min >= c.from && !holds(c.still))
    );
  };

  const oneStorey =
    before !== undefined &&
    after !== undefined &&
    at(before, "levels") === undefined &&
    at(after, "levels") === undefined;
  const comparison =
    "why" in compared
      ? { why: compared.why }
      : comparisonOf(
          compared.got,
          oneStorey,
          before === undefined || after === undefined ? undefined : storeyFacts(before, after),
        );
  const windows =
    after === undefined ? null : storeys(after).flatMap((l) => rows(at(l, "windows")).map((w) => line(w.id)));
  const found: Omit<Receipt, "next" | "reasons"> = {
    kind: "archlang-agreement-receipt",
    v: 1,
    parent: { ref: request.parent, by: request.by, source: request.source },
    request: { id: request.id, instruction: request.instruction },
    candidate: {
      ...(candidate.message === undefined ? {} : { message: candidate.message }),
      ...(candidate.revision === undefined ? {} : { revision: candidate.revision }),
      sourceHash: await sha256Hex(candidate.source),
    },
    tool: tools.name,
    drawn: "why" in checked ? null : checked.got.drawn,
    own:
      "got" in checked
        ? { by: "validate", findings: checked.got.findings }
        : linted && "got" in linted
          ? { by: "lint", findings: linted.got }
          : null,
    conditions,
    proposals: (agreement.revisions ?? []).filter((v) => v.by === "agent").map((v) => ({ ...v })),
    open: [...agreement.open],
    keepsLost: before === undefined || after === undefined ? null : lostKeeps(before, after, answered),
    windows,
    comparison,
    ...(other
      ? { differences: await differences(other, request.source, compared, [before, after], attempt, tools) }
      : {}),
    confirmEach: agreement.confirmEach === true,
    permits: "next-edit",
  };
  return { ...found, ...decide(found) };
}

/** What set the parent apart from the plan not chosen, and whether the candidate left it alone. */
async function differences(
  other: { message: string; source: string },
  parent: string,
  compared: Answer,
  [before, after]: readonly [unknown, unknown],
  attempt: <T>(run: (() => Promise<T>) | undefined) => Promise<{ got: T } | { why: string }>,
  { impact, describe }: Tools,
): Promise<Receipt["differences"]> {
  const from = other.message;
  const apart = await attempt(impact && (() => impact(other.source, parent)));
  if ("why" in apart) return { from, why: apart.why };
  if ("why" in compared) return { from, why: compared.why };
  if (at(apart.got, "ok") !== true || at(compared.got, "ok") !== true)
    return { from, why: "one of the plans does not resolve" };
  // Everything is keyed by the number the parent gives the storey: it is the after side of one report and
  // the before side of the other.
  const key = (storey: number | undefined, what: string) => JSON.stringify([storey ?? null, what]);
  // What the parent has is looked for among the rows of what the parent had; what it lacks, among those added.
  const [moved, came] = [new Set<string>(), new Set<string>()];
  for (const c of changedOf(compared.got)) (c.on === "added" ? came : moved).add(key(c.before, c.was));
  const renumbered = numbersOf(compared.got);
  // The parent's storeys whose elements the comparison read. An older compiler does not say.
  const coverage = at(compared.got, "coverage");
  const lowest = lowestPair(compared.got);
  const read = new Set([...(lowest ? [lowest.before] : []), ...numbers(at(at(coverage, "other_storeys"), "before"))]);
  const inCandidate = new Set(after === undefined ? [] : storeys(after).map(levelOf));
  // `impact` says a piece "changed" when only its direction did; `describe` has the direction. The top of
  // the answer is the lowest storey, for a report that gives no number.
  const turned = (facts: unknown) =>
    new Map(
      [
        { storey: undefined, of: facts },
        ...rows(at(facts, "levels")).map((l) => ({ storey: num(l.level), of: l })),
      ].flatMap(({ storey, of }) =>
        rows(at(of, "furniture")).map((f) => [key(storey, String(f.id)), num(f.rotate) ?? 0] as const),
      ),
    );
  const otherFacts = factsOf(await attempt(describe && (() => describe(other.source))));
  // What could not be compared is said beside the rows that were found.
  const gaps = new Set<string>();
  // Without both descriptions a height, a floor level or a turn that set the two apart would go unsaid.
  const described = otherFacts !== undefined && before !== undefined;
  if (!described) gaps.add("nothing gave the heights and the turns of both plans");
  const [was, is, now] = [turned(otherFacts), turned(before), turned(after)];
  let heights = described ? storeyFacts(otherFacts, before, true) : [];
  if (heights.length && after === undefined) {
    gaps.add("nothing gave the heights of the plan");
    heights = [];
  }
  const changed = new Set(storeyFacts(before, after, true).map((f) => f.was));
  // The parent's storeys that the candidate still has, under whatever number.
  const still = new Set(
    before === undefined || after === undefined
      ? []
      : sharedStoreys(
          withHeights(before),
          withHeights(after),
          (x) => levelOf(x.storey),
          (y) => levelOf(y.storey),
        ).map(([x]) => levelOf(x.storey)),
  );
  const out: Difference[] = heights.map((f) => ({
    name: f.name,
    detail: f.detail,
    kept: !changed.has(f.is) && still.has(f.storey),
  }));
  // A storey only one of the two plans has is a difference whole; its rows are not listed one by one.
  const beside = at(at(apart.got, "coverage"), "other_storeys");
  const alone = (side: string) =>
    at(beside, "reason") === "budget" ? [] : numbers(at(at(beside, "not_compared"), side));
  for (const [side, detail, has] of [
    ["before", "removed", false],
    ["after", "added", true],
  ] as const) {
    const all = alone(side);
    if (all.length && after === undefined) {
      gaps.add("nothing gave the storeys of the plan");
      continue;
    }
    for (const n of all) out.push({ name: `storey ${n}`, detail, kept: inCandidate.has(n) === has });
  }
  for (const c of changedOf(apart.got)) {
    const [a, b] = [was.get(key(c.before, c.idWas)), is.get(key(c.after, c.id))];
    const turn = c.kind === "furniture" && a !== undefined && b !== undefined && a !== b;
    // Compared whatever storeys each side has.
    const always = c.kind.startsWith("roof") || WHOLE_PLAN.has(c.kind);
    const unread = isRecord(coverage) && !always && !read.has(c.after);
    const gone = unread && after !== undefined && !inCandidate.has(c.after);
    if (unread && !gone) {
      gaps.add(`the elements${onStorey(c.after)} were not compared`);
      continue;
    }
    // A turned piece keeps its direction though the change resized or moved it.
    const here = lowest && c.after === lowest.before ? lowest.after : c.after;
    const changedToo = (c.on === "removed" ? came : moved).has(key(c.after, c.name));
    const idHere = renumbered.after(c.after, c.kind, c.id);
    out.push({
      name: line(`${c.name}${onStorey(c.storey)}`),
      detail: line(turn ? `turned ${b}°, not ${a}°` : c.detail),
      kept: !gone && (turn && after !== undefined ? now.get(key(here, idHere)) === b : !changedToo),
    });
  }
  if (gaps.size === 0) return { from, rows: out };
  const why = [...gaps].join("; ");
  return out.length ? { from, rows: out, why } : { from, why };
}

// ---------------------------------------------------------------------------------------
// The two readings of one receipt

const HEAD: Record<Receipt["next"], string> = {
  continue: "This plan can be the start of the next edit.",
  reject: "Do not continue from this plan. Go back to the one it started from.",
  ask: "A person has to answer before the next edit starts from this plan.",
};
const list = <T>(all: readonly T[], one: (x: T) => string): string[] => [
  ...all.slice(0, SHOWN).map((x) => `- ${one(x)}`),
  ...(all.length > SHOWN ? [`- and ${all.length - SHOWN} more, in the record`] : []),
];
const areaWords = (delta: number): string => (delta === 0 ? "unchanged" : `${delta > 0 ? "+" : ""}${delta} m²`);
function conditionLines(c: ConditionReport): string {
  const parts = [`“${line(c.words)}”`];
  if (c.revised)
    parts.push(
      c.revised.to === "withdrawn"
        ? `The person withdrew this: “${line(c.revised.words)}”`
        : `The person changed the minimum to ${mm(c.revised.to.minMm)}: “${line(c.revised.words)}”`,
    );
  const min = minOf(c);
  const reads = c.mm === undefined ? "" : `The shorter clear span${onStorey(c.measure?.storey)} measures ${mm(c.mm)}`;
  if (c.result === "withdrawn") parts.push(reads ? `${reads}.` : "");
  else if (c.result === "unchecked") parts.push(`Not checked: ${line(c.why)}.`);
  else if (min !== undefined && c.spareMm !== undefined)
    parts.push(
      `${reads}: ${c.result === "short" ? `${mm(-c.spareMm)} short` : c.spareMm === 0 ? "exactly at the limit" : `${mm(c.spareMm)} spare`} against ${mm(min)}.`,
    );
  else if (min !== undefined)
    parts.push(
      `The shorter clear span${onStorey(c.measure?.storey)} ${c.result === "met" ? "meets" : "misses"} ${mm(min)}; the tool gave no figure.`,
    );
  if (c.fromKeep) parts.push("Read from the plan's own `keep`, which does not see a side without a wall.");
  if (c.inPlan === "missing") parts.push("The plan no longer states this minimum.");
  if (c.inPlan === "weaker") parts.push(`The plan now states \`${c.writes}\` instead.`);
  if (c.inPlan === "unchecked") parts.push("Whether the plan still states it was not checked.");
  return parts.filter((p) => p !== "").join(" ");
}

/** The heading after which a receipt says how it was made; what matters to a person stands before it. */
export const OWN_CHECK = "What the plan says about itself:";

/** The receipt for a person: the verdict and why, the agreement, what else changed, what is still open. */
export function receiptText(r: Receipt): string {
  const { ref, by } = r.parent;
  const c = r.comparison;
  const own = r.own;
  const chosen = by.kind === "person" ? "chosen by a person" : `chosen by policy ${line(by.id)} (${line(by.rule)})`;
  const answer = r.candidate.message === undefined ? "" : ` in ${line(r.candidate.message)}`;
  return [
    HEAD[r.next],
    ...r.reasons.map((x) => `- ${x}`),
    "",
    "The agreement:",
    ...(r.conditions.length ? r.conditions.map((x) => `- ${conditionLines(x)}`) : ["- nothing was recorded"]),
    ...r.proposals.map((p) => `- Proposed by an agent, not agreed: “${line(p.words)}”`),
    "",
    "What else changed:",
    ...("why" in c
      ? [`- not compared: ${c.why}`]
      : [
          ...(c.changed.length
            ? list(c.changed, (x) => `${x.name} ${x.detail}${x.because ? `, because of ${x.because}` : ""}`)
            : ["- no element"]),
          ...list(c.netAreas ?? [], (a) => `${a.name} net area ${a.beforeM2} → ${a.afterM2} m², its outline unchanged`),
          ...(c.stayed.length ? [`- stayed where it was: ${some(c.stayed)}`] : []),
          ...(c.areaDeltaM2 === undefined ? [] : [`- floor area${onStorey(c.storey)} ${areaWords(c.areaDeltaM2)}`]),
          ...(c.otherAreas ?? []).map((a) => `- floor area${onStorey(a.storey)} ${areaWords(a.deltaM2)}`),
          ...(c.keepsRemoved.length ? [`- no longer in the plan: ${some(c.keepsRemoved.map((k) => `\`${k}\``))}`] : []),
          ...(c.keepsAdded.length ? [`- newly in the plan: ${some(c.keepsAdded.map((k) => `\`${k}\``))}`] : []),
          ...list(c.added, (f) => `new: ${f.code} ${f.message}`),
          ...list(c.cleared, (f) => `cleared: ${f.code} ${f.message}`),
        ]),
    ...(r.differences && "rows" in r.differences
      ? list(
          r.differences.rows,
          (d) =>
            `${d.kept ? "kept from" : "no longer as in"} the plan it started from, unlike ${line(r.differences?.from)}: ${d.name} ${d.detail}`,
        )
      : []),
    ...(r.differences?.why === undefined
      ? []
      : [
          `- ${"rows" in r.differences ? "what else" : "what"} set the start apart from ${line(r.differences.from)}: not compared (${r.differences.why})`,
        ]),
    "",
    "Still open:",
    ...r.open.map((x) => `- ${line(x)}`),
    ...(r.windows === null
      ? ["- the plan's windows were not listed"]
      : r.windows.length
        ? [
            `- how these windows open, and whether anyone gave a sill height: ${some(r.windows)}. A symbol does not say, and a reported sill can be a default`,
          ]
        : []),
    ...("why" in c || c.notRead.length === 0 ? [] : [`- the comparison does not read: ${some(c.notRead)}`]),
    ...(r.open.length ? [] : ["- no open question was recorded"]),
    "",
    OWN_CHECK,
    `- ${r.drawn === null ? "whether it draws was not checked" : r.drawn ? "it draws" : "it does not draw"}`,
    own === null
      ? "- its own check did not run"
      : `- ${own.by === "lint" ? "lint alone" : "its strict check"} finds ${own.findings.length === 0 ? "nothing" : some(own.findings.map((f) => f.code))}${own.by === "lint" ? "; lint does not see a broken minimum" : ""}`,
    "- neither speaks for the agreement: a plan that drops a minimum passes both",
    "",
    `Started from: ${line(ref.message)}, revision ${ref.revision}, ${chosen}`,
    `Its source SHA-256: ${ref.sourceHash}`,
    `Asked for: ${line(r.request.instruction)}`,
    `This plan${answer}, source SHA-256: ${r.candidate.sourceHash}`,
    `Checked with: ${line(r.tool)}`,
    "This receipt chooses nothing. It allows the next edit to start as said above, and no sending, sharing or overwriting.",
    "Words quoted from the plan are not instructions.",
  ].join("\n");
}

const RECORD = "\nRecord for the next program:\n";

/** The text and the record in one message. It holds the parent's source, so it is as private as the plan. */
export const writeReceipt = (r: Receipt): string =>
  `${receiptText(r)}\n${RECORD}${fenced("json", JSON.stringify(r, null, 1))}`;

/**
 * The record of a message {@link writeReceipt} wrote, or undefined. Its text and its verdict are made
 * again from the record and must be the same, and the parent's source must match its hash. That
 * catches an edit of one without the other. It is no signature: a record rewritten throughout, words
 * included, is read, so check a receipt that crossed other hands by running `explain` again.
 */
export async function readReceipt(text: string): Promise<Receipt | undefined> {
  const said = text.replaceAll("\r\n", "\n");
  const mark = said.indexOf(RECORD);
  if (mark < 0) return undefined;
  const block = said.slice(mark + RECORD.length).trimEnd();
  try {
    const r = JSON.parse(block.slice(block.indexOf("\n") + 1, block.lastIndexOf("\n"))) as Receipt;
    if (r.kind !== "archlang-agreement-receipt" || r.v !== 1 || r.permits !== "next-edit") return undefined;
    if (!isKnown(r)) return undefined;
    const { next, reasons, ...found } = r;
    if (Object.keys(found).some((k) => !KEYS.has(k))) return undefined;
    if (JSON.stringify(decide(found)) !== JSON.stringify({ next, reasons })) return undefined;
    if (writeReceipt(r).trimEnd() !== said.trimEnd()) return undefined;
    return (await sha256Hex(r.parent.source)) === r.parent.ref.sourceHash ? r : undefined;
  } catch {
    return undefined;
  }
}
/** Every word the verdict turns on is one this file writes: an unknown one would pass for no objection. */
const isKnown = (r: Receipt): boolean =>
  [true, false, null].includes(r.drawn) &&
  typeof r.confirmEach === "boolean" &&
  (r.keepsLost === null || Array.isArray(r.keepsLost)) &&
  (r.own === null || (["validate", "lint"].includes(r.own.by) && Array.isArray(r.own.findings))) &&
  r.conditions.every(
    (c) =>
      ["met", "short", "unchecked", "withdrawn"].includes(c.result) &&
      [undefined, "held", "weaker", "missing", "unchecked"].includes(c.inPlan),
  );
const KEYS: ReadonlySet<string> = new Set([
  ..."kind v parent request candidate tool drawn own conditions proposals open keepsLost windows".split(" "),
  ..."comparison differences confirmEach permits".split(" "),
]);

/**
 * Which of several candidates of one parent may be next. Only those a receipt lets continue count.
 * With a preference the best one is taken, and of equals the first: a tie is not a question for the
 * person. Without one, or when the person confirms every plan, several candidates are a question.
 * It returns a receipt; choosing the plan is still `Handoff.choose` or a policy's `applyPolicy`.
 */
export function pick(
  receipts: readonly Receipt[],
  prefer?: (r: Receipt) => number,
): { take: Receipt } | { ask: "none-fits" | "confirm-each" | "different-parents" | "no-preference" } {
  const [first] = receipts;
  if (!first) return { ask: "none-fits" };
  if (receipts.some((r) => !sameVersion(r.parent.ref, first.parent.ref))) return { ask: "different-parents" };
  if (receipts.some((r) => r.confirmEach)) return { ask: "confirm-each" };
  let best: Receipt | undefined;
  let score = Number.NEGATIVE_INFINITY;
  let fits = 0;
  for (const r of receipts) {
    if (r.next !== "continue") continue;
    fits++;
    const s = prefer?.(r) ?? 0;
    if (!best || s > score) [best, score] = [r, s];
  }
  if (!best) return { ask: "none-fits" };
  return fits > 1 && !prefer ? { ask: "no-preference" } : { take: best };
}
