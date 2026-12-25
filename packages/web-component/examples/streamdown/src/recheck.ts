/**
 * A second reader for a chosen plan: it holds the original list and the plan the edit started from, and
 * goes over the plan it is handed without taking anything from the plan's side. No DOM and no React.
 *
 * It keeps apart what a receipt of `agreement.ts` holds in one record:
 *
 *  - The original list ({@link Commission}): each entry as it was said, where it came from and what it is
 *    for; the trade-offs accepted since, each with the figure before it and who confirmed it where; and
 *    the questions still open. A {@link Seal} of it travels by another route, so a list that reaches
 *    this reader changed is refused, entry by entry.
 *  - The choice ({@link Selection}): which plan was chosen, with its imports, for which request, and why
 *    each other plan was left. It is recorded when the choice is made and never worked out from the
 *    last message.
 *  - The plan handed in. It is measured again with `explain`, by the tool this reader has. An earlier
 *    receipt is set against that and never taken at its word.
 *
 * Whether the plan meets the list and whether it is the plan that was chosen are two answers. A plan
 * that meets the list as well as the chosen one is still not the chosen one.
 *
 * It writes nothing, changes no entry and permits nothing: `next` says only whether the next edit may
 * start from the plan handed in.
 */
import {
  type Agreement,
  type ConditionReport,
  type Core,
  coreTools,
  explain,
  type Measure,
  readReceipt,
  type Receipt,
  type Tools,
} from "./agreement";
import { type ChosenBy, type EditRequest, sha256Hex } from "./continue-from";

/** A plan as it is read: its own file and every file it imports, by path. */
export interface PlanFiles {
  source: string;
  imports?: Readonly<Record<string, string>>;
}

/** One entry of the original list, as it was given. */
export interface Entry {
  id: string;
  /** What people call it. Two entries may share a name and be for different things. */
  name: string;
  /** The words as they were said. */
  words: string;
  /** Where it came from: who said it, in which message or document. */
  source: string;
  /** What it is for. */
  reason: string;
  measure?: Measure;
}

/** A later word on one entry. It counts when a person said it and `confirmedIn` says where. */
export interface Tradeoff {
  entry: string;
  by: "person" | "agent";
  words: string;
  to: { minMm: number } | "withdrawn";
  /** The message or document in which the person confirmed it. */
  confirmedIn?: string;
}

/** What the reader is entrusted with. No plan handed in later can change it. */
export interface Commission {
  entries: readonly Entry[];
  tradeoffs: readonly Tradeoff[];
  open: readonly string[];
  /** The plan the edit started from. */
  parent: PlanFiles;
  /** The label of the rules the plan was checked with, as the tool gives it. */
  rules: string;
  /** The tool the choice was checked with, with its version. */
  tool: string;
}

/** A SHA-256 of each part of a commission, kept by whoever gave it and sent apart from it. */
export interface Seal {
  entries: Record<string, string>;
  tradeoffs: string;
  open: string;
  parent: string;
  imports: Record<string, string>;
  rules: string;
  tool: string;
}

/** The choice, as the host recorded it when it was made. */
export interface Selection {
  /** The `EditRequest.id` the chosen plan answers. */
  request: string;
  sourceHash: string;
  imports: Record<string, string>;
  /** Who chose this plan. Not who chose the plan before it, which the request carries. */
  by: ChosenBy;
  /** Every plan that was left, and why. */
  abandoned: { sourceHash: string; why: string }[];
}

const own = (o: object, key: string): boolean => Object.hasOwn(o, key);
const digestOf = (value: unknown): Promise<string> => sha256Hex(JSON.stringify(value));
/** A record made of pairs, so that a key such as `__proto__` is a key like any other. */
const record = (pairs: [string, string][]): Record<string, string> => Object.fromEntries(pairs);
async function digests(files: Readonly<Record<string, string>> = {}): Promise<Record<string, string>> {
  const pairs: [string, string][] = [];
  for (const path of Object.keys(files).sort()) pairs.push([path, await sha256Hex(files[path] ?? "")]);
  return record(pairs);
}
/** Words out of a list, a plan or a tool, on one line and of a bounded length: they cannot pass for a line of ours. */
const line = (x: unknown): string => {
  const s = String(x ?? "").replace(/\s+/g, " ");
  return s.length > 300 ? `${s.slice(0, 299)}…` : s;
};
/** The keys under which two records differ, in order. */
const unlike = (a: Record<string, string>, b: Record<string, string>): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !own(a, k) || !own(b, k) || a[k] !== b[k]).sort();

export async function seal(c: Commission): Promise<Seal> {
  const entries: [string, string][] = [];
  for (const e of c.entries) entries.push([e.id, await digestOf(e)]);
  return {
    entries: record(entries),
    tradeoffs: await digestOf(c.tradeoffs),
    open: await digestOf(c.open),
    parent: await sha256Hex(c.parent.source),
    imports: await digests(c.parent.imports),
    rules: c.rules,
    tool: c.tool,
  };
}

/**
 * Record a choice: who chose, the plan chosen for `request`, and each plan left with the reason it was
 * left. `by` is said here and nowhere else: the request's own `by` is who chose the plan it started from.
 */
export async function select(
  request: Pick<EditRequest, "id">,
  by: ChosenBy,
  chosen: PlanFiles,
  abandoned: readonly { plan: PlanFiles; why: string }[] = [],
): Promise<Selection> {
  return {
    request: request.id,
    sourceHash: await sha256Hex(chosen.source),
    imports: await digests(chosen.imports),
    by,
    abandoned: await Promise.all(
      abandoned.map(async ({ plan, why }) => ({ sourceHash: await sha256Hex(plan.source), why })),
    ),
  };
}

/** One entry against the plan handed in. The entry's own words and figure are never replaced. */
export interface Accepted {
  wasMm?: number;
  to: Tradeoff["to"];
  words: string;
  confirmedIn: string;
}
export interface EntryReport {
  id: string;
  name: string;
  words: string;
  source: string;
  reason: string;
  /** What it is measured on, as the entry says; absent when the entry gives no measure. */
  basis?: string;
  /**
   * `met` and `unmet`: measured by the reader's tool. `missing`: the entry gives nothing to measure, or
   * the plan lacks what it names. `not-run`: no tool measured it. `withdrawn`: a person took it back.
   */
  status: "met" | "unmet" | "missing" | "not-run" | "withdrawn";
  mm?: number;
  /** Against the minimum in force now. */
  spareMm?: number;
  /** Against the minimum of the entry as it was first given. */
  againstOriginalMm?: number;
  /** The accepted trade-off: the figure before it where the entry gave one, what holds since, and who confirmed it where. */
  accepted?: Accepted;
  /** Every trade-off a person confirmed, in order. Each `wasMm` is what held just before it. */
  acceptedAll?: Accepted[];
  /** Later words that do not count: an agent's, or a person's with no record of where. */
  notAccepted: { by: Tradeoff["by"]; words: string; why: string }[];
  why?: string;
}

export interface Rechecked {
  kind: "archlang-recheck";
  v: 1;
  /** Whether the list is the one that was sealed; else each part that is not. */
  original: "intact" | { rewritten: string[] };
  /** Whether the plan handed in is the chosen one; else each part in which it is not. */
  selection: "matches" | "missing" | { differs: string[] };
  /** The plan handed in against each entry; null when the list could not be trusted or the plan not read. */
  goal: EntryReport[] | null;
  /** Every entry met or withdrawn. */
  goalMet: boolean | null;
  /** The receipt handed in, against the one made now. */
  receipt: "none" | "confirmed" | { stale: string[] };
  /** Where the reader's tool or rules are not those the choice was checked with. */
  pins: string[];
  /**
   * Whether the files the reader's tool read are the ones declared, file by file: `as-declared`,
   * `not-reported` (the tool does not say what it read), or each path that is not. A plan without imports
   * has nothing to report.
   */
  inputs: "as-declared" | "not-reported" | { differ: string[]; notRead: string[] };
  /** Who chose the plan, as the choice recorded it. */
  chosenBy?: ChosenBy;
  /** The questions of the list nobody has answered. Nothing here closes one. */
  open: string[];
  abandoned: Selection["abandoned"];
  /** The receipt this reader made. */
  fresh?: Receipt;
  presented: { sourceHash: string; imports: Record<string, string> };
  next: "continue" | "stop" | "ask";
  reasons: string[];
}

export interface Asked {
  commission: Commission;
  seal: Seal;
  /** The request the chosen plan answers, as `Handoff.prepare` made it. */
  request: EditRequest;
  /** Absent when nobody recorded a choice. The reader then asks, and takes no plan for the chosen one. */
  selection?: Selection;
  presented: PlanFiles & { message?: string; revision?: number };
  /** A receipt somebody made earlier, as `writeReceipt` wrote it. */
  receipt?: string;
  /** The reader's own tools, opened on the two plans as they were declared. */
  open: Reader;
  /** The label of the rules this reader's tool checks with. */
  rules: string;
}

/** What a reader's tool read of each plan, by path, once it has been used. */
export interface Reads {
  parent: Readonly<Record<string, string>>;
  presented: Readonly<Record<string, string>>;
}
/**
 * The reader's tools for two plans. `read` says which files they really took and with what text, so that
 * each can be set against what was declared; a tool that cannot say leaves it out, and a plan with
 * imports is then not measured.
 */
export type Reader = (plans: { parent: PlanFiles; presented: PlanFiles }) => { tools: Tools; read?: () => Reads };

/** A place the compiler reads imports from: a path in, the file's text or `null` out. */
interface Files {
  read(path: string): string | null;
}
/** The compiler's functions a reader needs, each taking the place to read imports from. */
export interface WorldCore {
  compile(source: string, opts: { world: Files }): ReturnType<Core["compile"]>;
  lint(source: string, opts: { world: Files }): ReturnType<Core["lint"]>;
  describe(source: string, opts: { world: Files }): unknown;
  impact(before: string, after: string, opts: { beforeWorld: Files; world: Files }): unknown;
  validateIntent(source: string, intent: never, opts: { world: Files }): unknown;
  intentFromJson?(value: unknown): { errors: readonly string[] };
}

/**
 * A reader that runs the compiler itself, over the files each plan declares and no others, and keeps
 * what it read. The compiler takes a plan by its text, so the two plans must differ in their own file.
 */
export function coreReader(core: WorldCore, version: string): Reader {
  return ({ parent, presented }) => {
    const side = (plan: PlanFiles) => {
      const read: [string, string][] = [];
      const files = plan.imports ?? {};
      const world = {
        read(path: string): string | null {
          const key = own(files, path) ? path : path.replace(/^\.\//, "");
          const text = own(files, key) ? (files[key] ?? null) : null;
          if (text !== null) read.push([key, text]);
          return text;
        },
      };
      return { source: plan.source, world, read };
    };
    const [a, b] = [side(parent), side(presented)];
    const of = (source: string) => (source === b.source ? b : a).world;
    const { intentFromJson } = core;
    const bound: Core = {
      compile: (s) => core.compile(s, { world: of(s) }),
      lint: (s) => core.lint(s, { world: of(s) }),
      describe: (s) => core.describe(s, { world: of(s) }),
      impact: (before, after) => core.impact(before, after, { beforeWorld: of(before), world: of(after) }),
      validateIntent: (s, intent) => core.validateIntent(s, intent, { world: of(s) }),
      ...(intentFromJson ? { intentFromJson: (value: unknown) => intentFromJson(value) } : {}),
    };
    return { tools: coreTools(bound, version), read: () => ({ parent: record(a.read), presented: record(b.read) }) };
  };
}

/** The word `import` anywhere in the plan's own text, wherever on a line, outside a string and a comment. */
const importsIn = (source: string): boolean =>
  /(^|[^A-Za-z0-9_.])import(?![A-Za-z0-9_])/.test(source.replace(/"(?:\\.|[^"\\\n])*"?|#[^\n]*/g, " "));
const hasImports = (plan: PlanFiles): boolean => Object.keys(plan.imports ?? {}).length > 0 || importsIn(plan.source);

/** The tools, with a note of whether the check ran at all. */
function watched(tools: Tools): { tools: Tools; ran: () => boolean } {
  let ran = false;
  const { check } = tools;
  return {
    ran: () => ran,
    tools: check
      ? {
          ...tools,
          check: async (source, ask) => {
            const out = await check(source, ask);
            ran = true;
            if (ask.length < 2) return out;
            // One entry the tool refuses makes it refuse them all. Each one left without a figure is asked alone.
            const readings = [...out.readings];
            for (const [i, one] of ask.entries())
              if (!("pass" in (readings[i] ?? {})))
                readings[i] = (await check(source, [one])).readings[0] ?? readings[i]!;
            return { ...out, readings };
          },
        }
      : tools,
  };
}

const READ = "shorter-clear-span";
const ABSENT = /^the plan has no room /;
const isMin = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;
const round = (mm: number): number => Math.round(mm * 1000) / 1000;

/** The agreement `explain` reads, out of the list: only a person's confirmed word changes an entry. */
function agreementOf(c: Commission): Agreement {
  return {
    conditions: c.entries.map(({ id, words, measure }) => ({ id, words, ...(measure ? { measure } : {}) })),
    open: c.open,
    revisions: c.tradeoffs.map(({ entry, by, words, to, confirmedIn }) => ({
      condition: entry,
      // A person's word with no record of where it was confirmed is held like a proposal.
      by: by === "person" && confirmedIn?.trim() ? "person" : "agent",
      words,
      to,
    })),
  };
}

function entryReport(
  e: Entry,
  c: ConditionReport | undefined,
  tradeoffs: readonly Tradeoff[],
  ran: boolean,
): EntryReport {
  const mine = tradeoffs.filter((t) => t.entry === e.id);
  const confirmed = (t: Tradeoff): boolean => t.by === "person" && !!t.confirmedIn?.trim();
  const first = e.measure?.minMm;
  // Every confirmed trade-off, each with the figure that held just before it.
  const chain: Accepted[] = [];
  let held: number | undefined = isMin(first) ? first : undefined;
  for (const t of mine.filter(confirmed)) {
    chain.push({
      ...(held === undefined ? {} : { wasMm: held }),
      to: t.to,
      words: t.words,
      confirmedIn: (t.confirmedIn ?? "").trim(),
    });
    held = t.to === "withdrawn" ? undefined : t.to.minMm;
  }
  const last = chain.at(-1);
  const base: Omit<EntryReport, "status"> = {
    id: e.id,
    name: e.name,
    words: e.words,
    source: e.source,
    reason: e.reason,
    ...(e.measure ? { basis: e.measure.basis } : {}),
    ...(last ? { accepted: last, acceptedAll: chain } : {}),
    notAccepted: mine
      .filter((t) => !confirmed(t))
      .map((t) => ({
        by: t.by,
        words: t.words,
        why: t.by === "agent" ? "an agent proposed it" : "nothing says where the person confirmed it",
      })),
  };
  if (!c) return { ...base, status: "not-run", why: "the reader's tool gave no answer for it" };
  if (c.result === "withdrawn") return { ...base, status: "withdrawn" };
  if (!e.measure) return { ...base, status: "missing", why: "the entry gives nothing to measure" };
  if (e.measure.basis !== READ)
    return {
      ...base,
      status: "not-run",
      why: `no tool here measures “${e.measure.basis}”, and no other measure stands in for it`,
    };
  // The plan's own `keep` is the plan's word, not this reader's.
  if (c.fromKeep) return { ...base, status: "not-run", why: "only the plan's own `keep` gave a figure" };
  // `missing` is for a plan that lacks the room. Anything else the tool could not read was not run.
  if (c.result === "unchecked")
    return {
      ...base,
      status: ran && ABSENT.test(c.why ?? "") ? "missing" : "not-run",
      ...(c.why ? { why: c.why } : {}),
    };
  return {
    ...base,
    status: c.result === "met" ? "met" : "unmet",
    ...(c.mm === undefined ? {} : { mm: c.mm }),
    ...(c.spareMm === undefined ? {} : { spareMm: c.spareMm }),
    ...(c.mm === undefined || !isMin(first) ? {} : { againstOriginalMm: round(c.mm - first) }),
  };
}

/** In what an earlier receipt is not the one made now. */
function staleParts(old: Receipt | undefined, fresh: Receipt, request: EditRequest): string[] {
  if (!old) return ["unreadable"];
  const parts: string[] = [];
  if (old.parent.ref.sourceHash !== fresh.parent.ref.sourceHash) parts.push("parent");
  // An answer to an earlier request, come in after the choice.
  if (old.request.id !== request.id) parts.push("request");
  if (old.candidate.sourceHash !== fresh.candidate.sourceHash) parts.push("candidate");
  if (old.tool !== fresh.tool) parts.push("tool");
  if (JSON.stringify(old.conditions) !== JSON.stringify(fresh.conditions)) parts.push("agreement");
  if (parts.length === 0 && JSON.stringify(old) !== JSON.stringify(fresh)) parts.push("content");
  return parts;
}

/**
 * Go over the plan handed in. One `explain` (a fixed number of tool calls) and one SHA-256 per entry and
 * per file declared or read; nothing here loops over the plan.
 */
export async function recheck(asked: Asked): Promise<Rechecked> {
  const { commission: c, seal: sealed, request, selection, presented, rules } = asked;
  const now = await seal(c);
  const rewritten = [
    ...unlike(sealed.entries, now.entries).map((id) => `entry ${id}`),
    ...(c.entries.length !== new Set(c.entries.map((e) => e.id)).size ? ["an entry id stands twice"] : []),
    ...(sealed.tradeoffs === now.tradeoffs ? [] : ["trade-offs"]),
    ...(sealed.open === now.open ? [] : ["open questions"]),
    ...(sealed.parent === now.parent && request.source === c.parent.source ? [] : ["parent"]),
    ...unlike(sealed.imports, now.imports).map((path) => `parent import ${path}`),
    ...(sealed.rules === now.rules ? [] : ["rules"]),
    ...(sealed.tool === now.tool ? [] : ["tool"]),
  ];
  const here = { sourceHash: await sha256Hex(presented.source), imports: await digests(presented.imports) };
  const differs = selection
    ? [
        ...(selection.request === request.id ? [] : ["request"]),
        ...(selection.sourceHash === here.sourceHash ? [] : ["source"]),
        ...unlike(selection.imports, here.imports).map((path) => `import ${path}`),
      ]
    : [];
  const reasons: string[] = [];
  const said = (list: readonly string[]): void => {
    for (const x of list) reasons.push(x);
  };
  // The reader's own tools are somebody else's code: one that throws is one that did not run.
  let opened: ReturnType<Reader> | undefined;
  try {
    opened = asked.open({ parent: c.parent, presented });
  } catch {
    // Answered below.
  }
  const pins: string[] = [];
  if (opened && sealed.tool !== opened.tools.name) pins.push("tool");
  if (sealed.rules !== rules) pins.push("rules");
  const imported = hasImports(c.parent) || hasImports(presented);
  const found = {
    kind: "archlang-recheck" as const,
    v: 1 as const,
    original: rewritten.length ? { rewritten } : ("intact" as const),
    selection: !selection ? ("missing" as const) : differs.length ? { differs } : ("matches" as const),
    pins,
    abandoned: selection?.abandoned.map((a) => ({ ...a })) ?? [],
    ...(selection ? { chosenBy: structuredClone(selection.by) } : {}),
    open: [...c.open],
    presented: here,
  };
  const met = (goal: EntryReport[]) => goal.every((g) => g.status === "met" || g.status === "withdrawn");
  /** Every entry without a figure, for a plan this reader did not measure. */
  const unread = (why: string): EntryReport[] =>
    c.entries.map((e) => ({ ...entryReport(e, undefined, c.tradeoffs, false), why }));
  const unsettled = asked.receipt === undefined ? ("none" as const) : { stale: ["not compared"] };
  const unexplained = found.abandoned.filter((a) => !a.why.trim()).map((a) => a.sourceHash);
  /** What stands against going on whatever was measured. Said on every answer, a stop included. */
  const besides = (): boolean => {
    if (!selection) reasons.push("nobody recorded which plan was chosen, and the last one is not taken for it");
    if (unexplained.length) reasons.push(`no reason was kept for leaving ${unexplained.join(", ")}`);
    if (pins.length) reasons.push(`checked again with what the choice was not checked with: ${pins.join(", ")}`);
    if (c.entries.length === 0) reasons.push("the list has no entry, so nothing was measured against it");
    return !selection || unexplained.length > 0 || pins.length > 0 || c.entries.length === 0;
  };
  // A list that is not the sealed one is nobody's original: nothing is measured against it.
  if (rewritten.length) {
    reasons.push(`the original list is not the one that was sealed: ${rewritten.join(", ")}`);
    besides();
    return { ...found, inputs: "not-reported", goal: null, goalMet: null, receipt: unsettled, next: "stop", reasons };
  }
  if (differs.length) reasons.push(`this is not the plan that was chosen: ${differs.join(", ")}`);
  /** Nothing measured: every entry `not-run` for one reason. It stops only where the choice already does. */
  const unmeasured = (why: string, inputs: Rechecked["inputs"], stop = differs.length > 0): Rechecked => {
    reasons.push(`not measured: ${why}`);
    besides();
    const next = stop ? ("stop" as const) : ("ask" as const);
    return { ...found, inputs, goal: unread(why), goalMet: false, receipt: unsettled, next, reasons };
  };
  if (!opened) return unmeasured("the reader's tools could not be opened", "not-reported");
  // The tools take a plan by its text. Two plans of one text and different imports cannot be told apart by them.
  if (presented.source === c.parent.source && unlike(now.imports, here.imports).length > 0)
    return unmeasured(
      "the plan's own file is the parent's and only its imports differ, which this reader's tools cannot tell apart",
      "not-reported",
      true,
    );
  // A plan with imports is measured only by a tool that says which files it read.
  if (imported && !opened.read)
    return unmeasured(
      "the plan imports files, and this reader's tool does not say which files it read",
      "not-reported",
    );
  const watch = watched(opened.tools);
  let fresh: Receipt;
  let read: Reads | undefined;
  try {
    fresh = await explain({
      request,
      candidate: {
        source: presented.source,
        ...(presented.message === undefined ? {} : { message: presented.message }),
        ...(presented.revision === undefined ? {} : { revision: presented.revision }),
      },
      agreement: agreementOf(c),
      tools: watch.tools,
    });
    read = opened.read?.();
  } catch {
    return unmeasured("the reader's tools failed before they answered", "not-reported");
  }
  // What the tool read against what each plan declared, file by file and both ways: a file it read that
  // is not the declared one, and a declared file it did not read.
  const differ: string[] = [];
  const notRead: string[] = [];
  if (read)
    for (const [label, took, declared] of [
      ["parent import", read.parent, now.imports],
      ["import", read.presented, here.imports],
    ] as const) {
      for (const path of unlike(await digests(took), declared))
        (own(took, path) ? differ : notRead).push(`${label} ${path}`);
    }
  if (differ.length)
    return unmeasured(`the reader's tool read files that are not the declared ones: ${differ.join(", ")}`, {
      differ,
      notRead,
    });
  if (notRead.length)
    return unmeasured(`the reader's tool did not read every declared file: ${notRead.join(", ")}`, { differ, notRead });
  const inputs = read ? ("as-declared" as const) : ("not-reported" as const);
  const reports = new Map(fresh.conditions.map((r) => [r.id, r]));
  const goal = c.entries.map((e) => entryReport(e, reports.get(e.id), c.tradeoffs, watch.ran()));
  const goalMet = met(goal);
  let stale: string[] | undefined;
  if (asked.receipt !== undefined) {
    const parts = new Set(staleParts(await readReceipt(asked.receipt), fresh, request));
    for (const pin of pins) parts.add(pin);
    // A receipt names the plan's own file and none it imports: it cannot say what was compiled.
    if (imported) parts.add("imports");
    stale = [...parts];
  }
  const receipt: Rechecked["receipt"] = stale === undefined ? "none" : stale.length ? { stale } : "confirmed";
  const out = { ...found, inputs, goal, goalMet, receipt, fresh };

  if (stale?.length) reasons.push(`the receipt handed in does not hold for this plan: ${stale.join(", ")}`);
  const stop = differs.length > 0 || fresh.next === "reject";
  if (fresh.next === "reject") said(fresh.reasons);
  const open = besides();
  for (const g of goal) if (g.status !== "met" && g.status !== "withdrawn") reasons.push(`${g.id} is ${g.status}`);
  if (fresh.next === "ask") said(fresh.reasons);
  const ask = open || !goalMet || fresh.next !== "continue";
  return { ...out, next: stop ? "stop" : ask ? "ask" : "continue", reasons };
}

const mm = (v: number): string => `${v.toLocaleString("en-US", { maximumFractionDigits: 3 })} mm`;
const HEAD: Record<Rechecked["next"], string> = {
  continue: "The next edit can start from this plan.",
  stop: "Do not continue from this plan.",
  ask: "A person has to answer before the next edit starts from this plan.",
};

function entryLine(g: EntryReport): string {
  const parts = [`${line(g.id)} “${line(g.name)}” (${line(g.source)}; for ${line(g.reason)}): ${g.status}`];
  if (g.basis) parts.push(`measured as ${line(g.basis)}`);
  if (g.mm !== undefined) parts.push(`reads ${mm(g.mm)}`);
  if (g.spareMm !== undefined) parts.push(`${mm(g.spareMm)} against the minimum now`);
  if (g.againstOriginalMm !== undefined) parts.push(`${mm(g.againstOriginalMm)} against the minimum first given`);
  for (const a of g.acceptedAll ?? []) {
    const was = a.wasMm === undefined ? "" : `was ${mm(a.wasMm)}, `;
    const to = a.to === "withdrawn" ? "withdrawn" : `now ${mm(a.to.minMm)}`;
    parts.push(`${was}${to} by a person in ${line(a.confirmedIn)}: “${line(a.words)}”`);
  }
  for (const n of g.notAccepted) parts.push(`not accepted (${n.why}): “${line(n.words)}”`);
  if (g.why) parts.push(line(g.why));
  return parts.join("; ");
}

/** The answer for a person, one line a fact. Words out of a plan or a list are quoted, never obeyed. */
export function recheckText(r: Rechecked): string {
  const list = (x: string | object): string => (typeof x === "string" ? x : line(Object.values(x).flat().join(", ")));
  const by = r.chosenBy;
  return [
    HEAD[r.next],
    ...r.reasons.map((x) => `- ${line(x)}`),
    "",
    `The original list: ${typeof r.original === "string" ? "intact" : `changed (${list(r.original)})`}`,
    `The chosen plan: ${typeof r.selection === "string" ? r.selection : `not this one (${list(r.selection)})`}`,
    ...(by ? [`Chosen by: ${by.kind === "person" ? "a person" : `policy ${line(by.id)} (${line(by.rule)})`}`] : []),
    `The files the reader's tool read: ${typeof r.inputs === "string" ? r.inputs : `not the declared ones (${list(r.inputs)})`}`,
    `The list against this plan: ${r.goalMet === null ? "not measured" : r.goalMet ? "met" : "not met"}`,
    ...(r.goal ?? []).map((g) => `- ${entryLine(g)}`),
    `The receipt handed in: ${typeof r.receipt === "string" ? r.receipt : `does not hold (${list(r.receipt)})`}`,
    ...(r.pins.length ? [`Checked with another ${r.pins.join(" and another ")} than the choice was.`] : []),
    ...r.abandoned.map(
      (a) => `Left: ${line(a.sourceHash).slice(0, 12)}, because ${line(a.why).trim() || "no reason was kept"}`,
    ),
    "Still open:",
    ...(r.open.length ? r.open.map((x) => `- ${line(x)}`) : ["- no open question was recorded"]),
    `This plan, source SHA-256: ${line(r.presented.sourceHash)}`,
    "This answer chooses nothing and allows no sending, sharing or overwriting.",
  ].join("\n");
}

/** One row a plan, for several plans against one list: the same columns, so a side change shows as one. */
export function compareRows(all: readonly { name: string; result: Rechecked }[]): string[] {
  return all.map(({ name, result: r }) => {
    const goal = (r.goal ?? [])
      .map((g) => `${line(g.id)} ${g.status}${g.spareMm === undefined ? "" : ` ${g.spareMm}`}`)
      .join(", ");
    const c = r.fresh?.comparison;
    // No comparison is not "nothing new", and one with gaps says so.
    const added =
      !c || "why" in c
        ? "not compared"
        : `${c.added.map((f) => line(f.code)).join(", ") || "none"}${c.gaps.length ? ` (not compared: ${line(c.gaps.join(", "))})` : ""}`;
    const cell = (x: string): string => line(x).replaceAll("|", "\\|");
    return `${cell(name)} | ${cell(goal) || "not measured"} | new: ${cell(added)} | chosen: ${typeof r.selection === "string" ? r.selection : "no"} | ${r.next}`;
  });
}
