/**
 * Which plan the next edit starts from: the state behind "Use this version". No DOM and no React,
 * so any host can use it and the repository's tests can drive it.
 *
 * The rules it keeps:
 *
 *  - A parent is set by a person's click (`choose`) or by a policy whose scope is written down
 *    (`applyPolicy`), and by nothing else. A new reply, a late one, a preview, a zoom or a reload
 *    never sets or moves it, and there is no "latest plan" default.
 *  - A version is identified by its conversation, message, revision, drawing options and the hash
 *    of its source. The hash alone does not say which reply was chosen, and grants nothing.
 *  - What is saved across a reload (`Saved`) is that reference and who chose it, never the plan or
 *    the request. The source is read back from the host's own conversation and checked against the
 *    hash; when it cannot be read the answer is a question (`Ask`), never another version.
 *  - Nothing here sends anything. `prepare` returns the request; the host sends it, or the person
 *    copies it, on an explicit action.
 */

/** The options a version was drawn with (the `<arch-plan>` attributes that change the drawing). */
export interface DrawOptions {
  level?: number;
  theme?: string;
}

/** What was agreed about the plan, kept beside the versions and never read back out of one. */
export interface Brief {
  /** Confirmed conditions, each with its unit and what it is measured on. */
  confirmed: readonly string[];
  /** Questions nobody has answered yet. */
  open: readonly string[];
}

/** One complete reply of the conversation, as the host stores it. */
export interface Reply {
  id: string;
  /** Goes up when the host regenerates the same message. */
  revision: number;
  text: string;
  options?: DrawOptions;
  /** The `EditRequest.id` this reply answers, when it answers one. */
  answers?: string;
}

/** Names one version of a plan. It holds no part of the plan. */
export interface VersionRef {
  conversation: string;
  message: string;
  revision: number;
  inputKind: "source";
  /** SHA-256 of the source's UTF-8 bytes, lowercase hex: the same value the CLI and MCP report. */
  sourceHash: string;
  options: DrawOptions;
  /** The `@chanmeng666/archlang` version that drew it. */
  compiler: string;
}

/** A host rule that may choose without a person, only in the round and among the replies its scope names. */
export interface Policy {
  id: string;
  /** Who allowed it, in the host's words. */
  grantedBy: string;
  scope: { conversation: string; round: number; messages: readonly string[] };
  /** The rule as a sentence, kept with the choice. */
  rule: string;
  /** The versions the rule accepts. The choice stands only when that is exactly one. */
  accepts(source: string): boolean;
}

export type ChosenBy =
  | { kind: "person" }
  | { kind: "policy"; id: string; grantedBy: string; rule: string; scope: Policy["scope"] };

export interface Choice {
  ref: VersionRef;
  by: ChosenBy;
}

/** What a host may keep across a reload. No source, no brief, no instruction. */
export interface Saved {
  v: 1;
  conversation: string;
  /** Counts the edits that were answered; a repeated answer does not count twice. */
  round: number;
  choice: Choice | null;
  /** Someone chose or cancelled in this round, so a policy no longer may. */
  settled: boolean;
  /** The request in flight, by id. */
  pending: string | null;
}

export interface EditRequest {
  /** The same choice and instruction in the same round give the same id, so a retry is not a second edit. */
  id: string;
  round: number;
  parent: VersionRef;
  by: ChosenBy;
  instruction: string;
  brief: Brief;
  /** The chosen version's source, exactly as the reply had it. */
  source: string;
}

/** Why there is no request: each is a question for the person. */
export type Ask =
  | "nothing-chosen"
  | "no-instruction"
  | "source-missing"
  | "source-denied"
  | "source-changed"
  | "moved-on"; // the choice changed while the source was being read

export type Prepared = { ok: true; request: EditRequest } | { ok: false; ask: Ask };

/** The host's own store, asked when the open conversation does not hold the chosen reply. */
export type Recall = (ref: VersionRef) => Promise<Reply | "missing" | "denied">;

export type PolicyResult =
  | { ok: true; ref: VersionRef }
  | { ok: false; why: "out-of-scope" | "settled" | "no-single-match" };

export interface HandoffOptions {
  conversation: string;
  compiler: string;
  brief: Brief;
  recall?: Recall;
  saved?: unknown;
  /** Called after every change, e.g. to write `Saved` to `sessionStorage` and redraw. */
  onChange?: (saved: Saved) => void;
}

/** Lowercase hex SHA-256 of `text`'s UTF-8. Needs Web Crypto (a secure context); rejects without it. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * The complete ```arch blocks of a reply that are drawn (`static` ones are not), as Streamdown
 * hands them to the renderer. One pass over the lines; a fence that never closes gives nothing.
 */
export function archBlocks(text: string): string[] {
  const found: string[] = [];
  let open: { ticks: number; drawn: boolean; lines: string[] } | undefined;
  for (const line of text.split("\n")) {
    const fence = /^(`{3,})([^`]*)$/.exec(line);
    if (!open) {
      if (!fence?.[1]) continue;
      const info = (fence[2] ?? "").trim().split(/\s+/);
      open = { ticks: fence[1].length, drawn: info[0] === "arch" && !info.includes("static"), lines: [] };
    } else if (fence?.[1] && fence[1].length >= open.ticks && (fence[2] ?? "").trim() === "") {
      if (open.drawn) found.push(`${open.lines.join("\n")}\n`);
      open = undefined;
    } else open.lines.push(line);
  }
  return found;
}

const refKey = (r: VersionRef) =>
  JSON.stringify([
    r.conversation,
    r.message,
    r.revision,
    r.inputKind,
    r.sourceHash,
    r.options.level ?? null,
    r.options.theme ?? null,
  ]);

/** The same version of the same plan. The compiler is recorded, not compared: an upgrade does not undo a choice. */
export const sameVersion = (a: VersionRef, b: VersionRef): boolean => refKey(a) === refKey(b);

const revisionKey = (message: string, revision: number) => JSON.stringify([message, revision]);
const newlines = (s: string) => s.replaceAll("\r\n", "\n");

/** A reply's plans by their text with LF line ends, read once per reply: every block shown asks. */
const plans = new WeakMap<Reply, Map<string, string>>();
function plansOf(reply: Reply): Map<string, string> {
  let found = plans.get(reply);
  if (!found) {
    found = new Map(archBlocks(reply.text).map((s) => [newlines(s), s]));
    plans.set(reply, found);
  }
  return found;
}

const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null;

/** The words and the scope a policy's choice is shown and handed over with: all of them, or no choice. */
function isPolicyRecord(by: Record<string, unknown>): boolean {
  const { scope } = by;
  return (
    [by.id, by.grantedBy, by.rule].every((x) => typeof x === "string" && x !== "") &&
    isRecord(scope) &&
    typeof scope.conversation === "string" &&
    Number.isInteger(scope.round) &&
    Array.isArray(scope.messages) &&
    scope.messages.every((m) => typeof m === "string")
  );
}

/** `Saved` as this file writes it, for this conversation; anything else is treated as nothing saved. */
function readSaved(x: unknown, conversation: string): Saved | undefined {
  if (!isRecord(x) || x.v !== 1 || x.conversation !== conversation) return undefined;
  if (typeof x.round !== "number" || !Number.isInteger(x.round) || typeof x.settled !== "boolean") return undefined;
  if (x.pending !== null && typeof x.pending !== "string") return undefined;
  if (x.choice !== null) {
    if (!isRecord(x.choice) || !isRecord(x.choice.ref) || !isRecord(x.choice.by)) return undefined;
    const { ref, by } = x.choice;
    if (ref.conversation !== conversation || !isRecord(ref.options)) return undefined;
    if (typeof ref.message !== "string" || typeof ref.revision !== "number") return undefined;
    if (typeof ref.sourceHash !== "string" || typeof ref.compiler !== "string") return undefined;
    if (by.kind !== "person" && !(by.kind === "policy" && isPolicyRecord(by))) return undefined;
  }
  return x as unknown as Saved;
}

export class Handoff {
  readonly #conversation: string;
  readonly #compiler: string;
  readonly #recall: Recall | undefined;
  readonly #onChange: ((saved: Saved) => void) | undefined;
  /** The latest revision of each message, and every revision seen (a chosen one may be regenerated). */
  readonly #latest = new Map<string, Reply>();
  readonly #revisions = new Map<string, Reply>();
  #state: Saved;
  brief: Brief;

  constructor(o: HandoffOptions) {
    this.#conversation = o.conversation;
    this.#compiler = o.compiler;
    this.#recall = o.recall;
    this.#onChange = o.onChange;
    this.brief = o.brief;
    this.#state = readSaved(o.saved, o.conversation) ?? {
      v: 1,
      conversation: o.conversation,
      round: 1,
      choice: null,
      settled: false,
      pending: null,
    };
  }

  /** The current state: what to show, and what may be saved. */
  get saved(): Saved {
    return this.#state;
  }

  #set(next: Partial<Saved>): void {
    this.#state = { ...this.#state, ...next };
    this.#onChange?.(this.#state);
  }

  /**
   * A complete reply arrived, or arrived again after a reconnect. It becomes something that can be
   * chosen. Only the answer to the request in flight ends the round, once, and the new round
   * starts with nothing chosen: the answer is not taken as the next parent.
   */
  receive(reply: Reply): void {
    const known = this.#latest.get(reply.id);
    if (!known || reply.revision >= known.revision) this.#latest.set(reply.id, reply);
    this.#revisions.set(revisionKey(reply.id, reply.revision), reply);
    if (reply.answers !== undefined && reply.answers === this.#state.pending)
      this.#set({ round: this.#state.round + 1, choice: null, settled: false, pending: null });
  }

  /** The reference of a plan shown in a reply; undefined when the reply does not hold that plan. */
  async refOf(message: string, source: string): Promise<VersionRef | undefined> {
    const reply = this.#latest.get(message);
    // Match on the text, hash the reply's own bytes: a Markdown renderer may normalise line ends.
    const own = reply && plansOf(reply).get(newlines(source));
    if (!reply || own === undefined) return undefined;
    return {
      conversation: this.#conversation,
      message,
      revision: reply.revision,
      inputKind: "source",
      sourceHash: await sha256Hex(own),
      options: { ...reply.options },
      compiler: this.#compiler,
    };
  }

  /** A person chose this version. Choosing it again changes nothing. */
  choose(ref: VersionRef): void {
    this.#choose({ ref, by: { kind: "person" } });
  }

  #choose(choice: Choice): void {
    const now = this.#state.choice;
    if (now && sameVersion(now.ref, choice.ref) && now.by.kind === choice.by.kind) return;
    // Confirming the same version by hand records the person, and keeps the request in flight.
    const same = now !== null && sameVersion(now.ref, choice.ref);
    this.#set({ choice, settled: true, pending: same ? this.#state.pending : null });
  }

  /** The person withdrew the choice. No version takes its place. */
  cancel(): void {
    this.#set({ choice: null, settled: true, pending: null });
  }

  /**
   * Let a policy choose. It never replaces what a person did in this round, never looks outside
   * the round and the replies its scope names, and chooses only when its rule accepts exactly one version.
   */
  async applyPolicy(policy: Policy): Promise<PolicyResult> {
    if (policy.scope.conversation !== this.#conversation) return { ok: false, why: "out-of-scope" };
    if (policy.scope.round !== this.#state.round) return { ok: false, why: "out-of-scope" };
    const replies = policy.scope.messages.map((id) => this.#latest.get(id));
    if (replies.length === 0 || replies.some((r) => !r)) return { ok: false, why: "out-of-scope" };
    const round = this.#state.round;
    const fits: { message: string; source: string }[] = [];
    for (const r of replies)
      if (r)
        for (const source of new Set(archBlocks(r.text)))
          if (policy.accepts(source)) fits.push({ message: r.id, source });
    const [only] = fits;
    const ref = only && fits.length === 1 ? await this.refOf(only.message, only.source) : undefined;
    // Read after the hash: a person may have acted while it was computed.
    if (this.#state.settled || this.#state.round !== round) return { ok: false, why: "settled" };
    if (!ref) return { ok: false, why: "no-single-match" };
    const { id, grantedBy, rule } = policy;
    const scope = { ...policy.scope, messages: [...policy.scope.messages] };
    this.#choose({ ref, by: { kind: "policy", id, grantedBy, rule, scope } });
    return { ok: true, ref };
  }

  /** The chosen version's source: from this conversation, else from the host's store; always hash-checked. */
  async #source(ref: VersionRef): Promise<{ source: string } | { ask: Ask }> {
    let changed = false;
    const from = async (reply: Reply | undefined): Promise<string | undefined> => {
      if (!reply || reply.id !== ref.message || reply.revision !== ref.revision) return undefined;
      for (const s of archBlocks(reply.text)) if ((await sha256Hex(s)) === ref.sourceHash) return s;
      changed = true;
      return undefined;
    };
    const here = await from(this.#revisions.get(revisionKey(ref.message, ref.revision)));
    if (here !== undefined) return { source: here };
    let stored: Reply | "missing" | "denied" = "missing";
    try {
      stored = (await this.#recall?.(ref)) ?? "missing";
    } catch {
      // An unreachable store is a missing source: ask, do not guess.
    }
    if (stored === "denied") return { ask: "source-denied" };
    const there = stored === "missing" ? undefined : await from(stored);
    if (there !== undefined) return { source: there };
    return { ask: changed ? "source-changed" : "source-missing" };
  }

  /** The chosen version's source, for a preview or a copy. */
  async recallChosen(): Promise<{ source: string } | { ask: Ask }> {
    const { choice } = this.#state;
    return choice ? this.#source(choice.ref) : { ask: "nothing-chosen" };
  }

  /**
   * The next edit, from the chosen version. Asking twice gives the same request. It is not sent,
   * and the round does not move until its answer arrives.
   */
  async prepare(instruction: string): Promise<Prepared> {
    const { choice, round } = this.#state;
    if (!choice) return { ok: false, ask: "nothing-chosen" };
    const words = instruction.trim();
    if (words === "") return { ok: false, ask: "no-instruction" };
    const brief = { confirmed: [...this.brief.confirmed], open: [...this.brief.open] };
    const got = await this.#source(choice.ref);
    if ("ask" in got)
      return this.#state.choice === choice ? { ok: false, ask: got.ask } : { ok: false, ask: "moved-on" };
    const id = await sha256Hex(JSON.stringify([round, refKey(choice.ref), words, brief.confirmed, brief.open]));
    if (this.#state.choice !== choice || this.#state.round !== round) return { ok: false, ask: "moved-on" };
    return {
      ok: true,
      request: { id, round, parent: choice.ref, by: choice.by, instruction: words, brief, source: got.source },
    };
  }

  /**
   * The request is leaving: its answer now ends the round. "again" means it already left and no
   * answer has come, so a host need not send it twice; "moved-on" that the choice is another now.
   */
  handOver(request: EditRequest): "first" | "again" | "moved-on" {
    const { choice, round, pending } = this.#state;
    if (!choice || request.round !== round || !sameVersion(choice.ref, request.parent)) return "moved-on";
    if (pending === request.id) return "again";
    this.#set({ pending: request.id });
    return "first";
  }

  /** The host did not take the request after all. The choice stays. */
  notTaken(request: EditRequest): void {
    if (this.#state.pending === request.id) this.#set({ pending: null });
  }
}

/** `text` in a code block whose fence is longer than any run of backticks inside it. */
export function fenced(language: string, text: string): string {
  let longest = 2;
  for (const run of text.matchAll(/`+/g)) longest = Math.max(longest, run[0].length);
  const ticks = "`".repeat(longest + 1);
  return `${ticks}${language}\n${text.endsWith("\n") ? text : `${text}\n`}${ticks}\n`;
}

/** The request as text for a host that takes no context: everything the next editor needs, source included. */
export function requestText(r: EditRequest): string {
  const list = (items: readonly string[], none: string) => (items.length ? items.map((i) => `- ${i}`) : [`- ${none}`]);
  const by = r.by.kind === "person" ? "a person" : `policy ${r.by.id} (${r.by.rule}; allowed by ${r.by.grantedBy})`;
  const { level, theme } = r.parent.options;
  return [
    "Edit the floor plan below. Start from this version, not from a later one.",
    "",
    `Change: ${r.instruction}`,
    "",
    "Keep these confirmed conditions:",
    ...list(r.brief.confirmed, "none recorded"),
    "",
    "Still unknown (say so, do not assume):",
    ...list(r.brief.open, "nothing recorded"),
    "",
    `Version: message ${r.parent.message}, revision ${r.parent.revision}, chosen by ${by}`,
    `Source SHA-256: ${r.parent.sourceHash}`,
    `Drawn with: ArchLang ${r.parent.compiler}${level === undefined ? "" : `, level ${level}`}${theme === undefined ? "" : `, theme ${theme}`}`,
    `Request: ${r.id}`,
    "",
    fenced("arch", r.source),
  ].join("\n");
}
