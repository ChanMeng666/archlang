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
  by: ChosenBy;
  /** Every plan that was left, and why. */
  abandoned: { sourceHash: string; why: string }[];
}

const own = (o: object, key: string): boolean => Object.hasOwn(o, key);
const digestOf = (value: unknown): Promise<string> => sha256Hex(JSON.stringify(value));
async function digests(files: Readonly<Record<string, string>> = {}): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  for (const path of Object.keys(files).sort()) out[path] = await sha256Hex(files[path] ?? "");
  return out;
}
/** The keys under which two records differ, in order. */
const unlike = (a: Record<string, string>, b: Record<string, string>): string[] =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => !own(a, k) || !own(b, k) || a[k] !== b[k]).sort();

export async function seal(c: Commission): Promise<Seal> {
  const entries: Record<string, string> = {};
  for (const e of c.entries) entries[e.id] = await digestOf(e);
  return {
    entries,
    tradeoffs: await digestOf(c.tradeoffs),
    open: await digestOf(c.open),
    parent: await sha256Hex(c.parent.source),
    imports: await digests(c.parent.imports),
    rules: c.rules,
    tool: c.tool,
  };
}

/** Record a choice: the plan chosen for `request`, and each plan left with the reason it was left. */
export async function select(
  request: Pick<EditRequest, "id" | "by">,
  chosen: PlanFiles,
  abandoned: readonly { plan: PlanFiles; why: string }[] = [],
): Promise<Selection> {
  return {
    request: request.id,
    sourceHash: await sha256Hex(chosen.source),
    imports: await digests(chosen.imports),
    by: request.by,
    abandoned: await Promise.all(
      abandoned.map(async ({ plan, why }) => ({ sourceHash: await sha256Hex(plan.source), why })),
    ),
  };
}

/** One entry against the plan handed in. The entry's own words and figure are never replaced. */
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
  /** The accepted trade-off: the figure before it, the figure since, and who confirmed it where. */
  accepted?: { wasMm: number; to: Tradeoff["to"]; words: string; confirmedIn: string };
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
  tools: Tools;
  /** The label of the rules this reader's tool checks with. */
  rules: string;
}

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
            return out;
          },
        }
      : tools,
  };
}

const READ = "shorter-clear-span";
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
      by: by === "person" && confirmedIn ? "person" : "agent",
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
  const last = mine.filter((t) => t.by === "person" && t.confirmedIn).at(-1);
  const first = e.measure?.minMm;
  const base: Omit<EntryReport, "status"> = {
    id: e.id,
    name: e.name,
    words: e.words,
    source: e.source,
    reason: e.reason,
    ...(e.measure ? { basis: e.measure.basis } : {}),
    ...(last && isMin(first)
      ? { accepted: { wasMm: first, to: last.to, words: last.words, confirmedIn: last.confirmedIn ?? "" } }
      : {}),
    notAccepted: mine
      .filter((t) => t !== last && !(t.by === "person" && t.confirmedIn))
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
  if (c.result === "unchecked")
    return { ...base, status: ran ? "missing" : "not-run", ...(c.why ? { why: c.why } : {}) };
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
 * per file; nothing here loops over the plan.
 */
export async function recheck(asked: Asked): Promise<Rechecked> {
  const { commission: c, seal: sealed, request, selection, presented, tools, rules } = asked;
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
  const pins = [...(sealed.tool === tools.name ? [] : ["tool"]), ...(sealed.rules === rules ? [] : ["rules"])];
  const found: Omit<Rechecked, "next" | "reasons" | "goal" | "goalMet" | "receipt" | "fresh"> = {
    kind: "archlang-recheck",
    v: 1,
    original: rewritten.length ? { rewritten } : "intact",
    selection: !selection ? "missing" : differs.length ? { differs } : "matches",
    pins,
    abandoned: selection?.abandoned.map((a) => ({ ...a })) ?? [],
    presented: here,
  };
  const reasons: string[] = [];
  const stop = (goal: EntryReport[] | null, more: Partial<Rechecked> = {}): Rechecked => ({
    ...found,
    goal,
    goalMet: goal?.every((g) => g.status === "met" || g.status === "withdrawn") ?? null,
    receipt: asked.receipt === undefined ? "none" : { stale: ["not compared"] },
    ...more,
    next: "stop",
    reasons,
  });
  // A list that is not the sealed one is nobody's original: nothing is measured against it.
  if (rewritten.length) {
    reasons.push(`the original list is not the one that was sealed: ${rewritten.join(", ")}`);
    return stop(null);
  }
  // The tools take a plan by its text. Two plans of one text and different imports cannot be told apart by them.
  const sameText = presented.source === c.parent.source && unlike(now.imports, here.imports).length > 0;
  let goal: EntryReport[] | null = null;
  let fresh: Receipt | undefined;
  if (sameText) {
    goal = c.entries.map((e) => ({
      ...entryReport(e, undefined, c.tradeoffs, false),
      why: "the plan's own file is the parent's and only its imports differ, which this reader's tools cannot tell apart",
    }));
  } else {
    const watch = watched(tools);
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
    const reports = new Map(fresh.conditions.map((r) => [r.id, r]));
    goal = c.entries.map((e) => entryReport(e, reports.get(e.id), c.tradeoffs, watch.ran()));
  }
  const goalMet = goal.every((g) => g.status === "met" || g.status === "withdrawn");
  const stale =
    asked.receipt === undefined
      ? undefined
      : fresh
        ? [...new Set([...staleParts(await readReceipt(asked.receipt), fresh, request), ...pins])]
        : ["not compared"];
  const receipt: Rechecked["receipt"] = stale === undefined ? "none" : stale.length ? { stale } : "confirmed";
  const out = { ...found, goal, goalMet, receipt, ...(fresh ? { fresh } : {}) };

  if (differs.length) reasons.push(`this is not the plan that was chosen: ${differs.join(", ")}`);
  if (stale?.length) reasons.push(`the receipt handed in does not hold for this plan: ${stale.join(", ")}`);
  if (differs.length || sameText || fresh?.next === "reject") {
    if (fresh?.next === "reject") reasons.push(...fresh.reasons);
    return { ...out, next: "stop", reasons };
  }
  const unexplained = found.abandoned.filter((a) => !a.why.trim()).map((a) => a.sourceHash);
  if (!selection) reasons.push("nobody recorded which plan was chosen, and the last one is not taken for it");
  if (unexplained.length) reasons.push(`no reason was kept for leaving ${unexplained.join(", ")}`);
  if (pins.length) reasons.push(`checked again with what the choice was not checked with: ${pins.join(", ")}`);
  if (!goalMet)
    reasons.push(...goal.filter((g) => !["met", "withdrawn"].includes(g.status)).map((g) => `${g.id} is ${g.status}`));
  if (fresh && fresh.next !== "continue") reasons.push(...fresh.reasons);
  const ask = !selection || unexplained.length > 0 || !goalMet || fresh?.next !== "continue";
  return { ...out, next: ask ? "ask" : "continue", reasons };
}

const mm = (v: number): string => `${v.toLocaleString("en-US", { maximumFractionDigits: 3 })} mm`;
const HEAD: Record<Rechecked["next"], string> = {
  continue: "The next edit can start from this plan.",
  stop: "Do not continue from this plan.",
  ask: "A person has to answer before the next edit starts from this plan.",
};

function entryLine(g: EntryReport): string {
  const parts = [`${g.id} “${g.name}” (${g.source}; for ${g.reason}): ${g.status}`];
  if (g.basis) parts.push(`measured as ${g.basis}`);
  if (g.mm !== undefined) parts.push(`reads ${mm(g.mm)}`);
  if (g.spareMm !== undefined) parts.push(`${mm(g.spareMm)} against the minimum now`);
  if (g.againstOriginalMm !== undefined) parts.push(`${mm(g.againstOriginalMm)} against the minimum first given`);
  if (g.accepted)
    parts.push(
      `was ${mm(g.accepted.wasMm)}, ${g.accepted.to === "withdrawn" ? "withdrawn" : `now ${mm(g.accepted.to.minMm)}`} by a person in ${g.accepted.confirmedIn}`,
    );
  for (const n of g.notAccepted) parts.push(`not accepted (${n.why}): “${n.words}”`);
  if (g.why) parts.push(g.why);
  return parts.join("; ");
}

/** The answer for a person, one line a fact. Words out of a plan or a list are quoted, never obeyed. */
export function recheckText(r: Rechecked): string {
  const list = (x: "intact" | "matches" | "missing" | "none" | "confirmed" | object): string =>
    typeof x === "string" ? x : Object.values(x).flat().join(", ");
  return [
    HEAD[r.next],
    ...r.reasons.map((x) => `- ${x}`),
    "",
    `The original list: ${typeof r.original === "string" ? "intact" : `changed (${list(r.original)})`}`,
    `The chosen plan: ${typeof r.selection === "string" ? r.selection : `not this one (${list(r.selection)})`}`,
    `The list against this plan: ${r.goalMet === null ? "not measured" : r.goalMet ? "met" : "not met"}`,
    ...(r.goal ?? []).map((g) => `- ${entryLine(g)}`),
    `The receipt handed in: ${typeof r.receipt === "string" ? r.receipt : `does not hold (${list(r.receipt)})`}`,
    ...r.abandoned.map((a) => `Left: ${a.sourceHash.slice(0, 12)}, because ${a.why.trim() || "no reason was kept"}`),
    `This plan, source SHA-256: ${r.presented.sourceHash}`,
    "This answer chooses nothing and allows no sending, sharing or overwriting.",
  ].join("\n");
}

/** One row a plan, for several plans against one list: the same columns, so a side change shows as one. */
export function compareRows(all: readonly { name: string; result: Rechecked }[]): string[] {
  return all.map(({ name, result: r }) => {
    const goal = (r.goal ?? [])
      .map((g) => `${g.id} ${g.status}${g.spareMm === undefined ? "" : ` ${g.spareMm}`}`)
      .join(", ");
    const added = r.fresh && !("why" in r.fresh.comparison) ? r.fresh.comparison.added.map((f) => f.code) : [];
    return `${name} | ${goal || "not measured"} | new: ${added.join(", ") || "none"} | chosen: ${typeof r.selection === "string" ? r.selection : "no"} | ${r.next}`;
  });
}
