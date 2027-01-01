// What a host can tell the next process when a client stopped a tool call: which checks never ran,
// which may have run unseen, and which answered. Writes no file and sends nothing by itself.
//
// Everything here comes from the client's own events and the tools' own replies. Text an assistant
// wrote is never read, and a call with no event is unknown, not refused.
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { applyLetOverride } from "@chanmeng666/archlang";
import { plan } from "./continuation.mjs";
import { digest } from "./handoff.mjs";

const FORMAT = "editor-host-receipts/1";

export const PASSED = "passed";
export const FAILED = "failed";
/** Known not to have run: never sent, or the tool answered that it did not check. */
export const NOT_RUN = "not run";
/** Nobody here can say: sent with no usable reply, or the client reported nothing. */
export const UNKNOWN = "unknown";

/** Counts, never time. Past one the record refuses the next entry and keeps what it has. */
export const LIMITS = Object.freeze({
  requests: 64,
  drafts: 32,
  locks: 32,
  source: 65536,
  reply: 4_194_304,
  details: 8,
  text: 400,
});

/** The two existing MCP tools this host asks, and what each one's reply can settle. */
export const TOOLS = Object.freeze({
  impact: Object.freeze(["draft", "locks", "keeps", "warnings"]),
  validate: Object.freeze(["validate"]),
});

/**
 * Errors that say the drawing itself cannot be built where it was asked to stand. A draft refused with
 * any other code is refused too, but not for its geometry.
 */
export const GEOMETRY_CODES = Object.freeze([
  "E_ARC_DOORWAY_WIDTH",
  "E_DOOR_WIDTH",
  "E_OPENING_ABOVE_WALL",
  "E_OPENING_NIB",
  "E_OPENING_NO_SHARED_WALL",
  "E_OPENING_WIDTH",
  "E_PARTITION_TOO_SHORT",
  "E_ROOMS_NOT_TILING",
  "E_ROOMS_OVERLAP",
  "E_ROOM_NOT_ENCLOSED",
  "E_ROOM_POLY_DEGENERATE",
  "E_ROOM_POLY_SELF_INTERSECT",
  "E_ROOM_SIZE",
  "E_WALL_BETWEEN_NOT_ADJACENT",
  "E_WALL_THICKNESS",
  "E_WINDOW_CORNER",
  "E_WINDOW_WIDTH",
]);

/** The fingerprint the MCP tools return as `source_hash`: SHA-256 of the text's UTF-8. */
export const sourceHash = (text) => createHash("sha256").update(text, "utf8").digest("hex");

const isObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v !== "" && v.length <= LIMITS.source;
const isPicture = (v) => typeof v === "string" && /^\s*(<\?xml[^>]*>\s*)?<svg[\s>]/.test(v);
const list = (v) => (Array.isArray(v) ? v : []);
/** Cut at a count, never through the middle of a surrogate pair. */
const short = (v) => (typeof v === "string" ? v.slice(0, LIMITS.text).replace(/[\uD800-\uDBFF]$/, "") : null);
const no = (code, data = {}) => ({ ok: false, reason: { code, ...data } });

/** One check's answer. `details` is cut at a count, and says how many there were. */
function check(status, why = null, details = []) {
  return {
    status,
    ...(why ? { why } : {}),
    ...(details.length ? { details: details.slice(0, LIMITS.details) } : {}),
    ...(details.length > LIMITS.details ? { detailsCount: details.length } : {}),
  };
}

const finding = (d) => ({ code: short(d?.code), message: short(d?.message) });
const errorsIn = (diagnostics) => list(diagnostics).filter((d) => d?.severity === "error");

/** The server refused this draft: only the first check has an answer. */
function refusedDraft(tool, errors) {
  const geometry = errors.length > 0 && errors.every((d) => GEOMETRY_CODES.includes(d.code));
  const [first, ...rest] = TOOLS[tool];
  return {
    outcome: geometry ? "geometry-refused" : "draft-refused",
    checks: {
      [first]: check(FAILED, geometry ? "geometry-refused" : "draft-refused", errors.map(finding)),
      ...Object.fromEntries(rest.map((name) => [name, check(NOT_RUN, "draft-refused")])),
    },
  };
}

/** The server answered, and checked nothing. */
const callFailed = (tool, why, message) => ({
  outcome: "call-failed",
  why,
  message: short(message),
  checks: Object.fromEntries(TOOLS[tool].map((name) => [name, check(NOT_RUN, why)])),
});

function locksOf(lock, locked) {
  if (!lock?.checked) return check(NOT_RUN, "not-checked");
  if (!same(lock.locked, locked)) return check(UNKNOWN, "other-locks");
  const broken = list(lock.violations);
  if (broken.length) return check(FAILED, "lock-changed", broken.map(finding));
  const open = [...list(lock.refused).map((r) => r?.id), ...list(lock.lowest_only)];
  if (open.length) return check(NOT_RUN, "not-checked-on-every-storey-or-id", open.map(short));
  return lock.ok === true ? check(PASSED) : check(UNKNOWN, "unreadable");
}

/**
 * A keep that broke, went, or now asks for something else stops a draft, even where it holds.
 * `passed` says no more than that nothing new broke: `impact` only counts a keep that was broken, or
 * not measured, in the parent already and stayed so. `unchanged` is that count, with the ones that hold.
 */
function keepsOf(report) {
  if (report.coverage?.keeps?.status !== "compared" || report.coverage.keeps.not_compared)
    return check(NOT_RUN, "not-compared");
  const keeps = report.keeps ?? {};
  const rows = [];
  for (const status of ["broke", "removed", "added", "held", "healed"])
    for (const k of list(keeps[status])) {
      const edited = isObject(k.grade) || k.limit_mm || list(k.sides).some((s) => s?.limit_mm);
      const unmeasured = k.unknown?.after || k.omitted?.after;
      if (status === "broke" || status === "removed" || edited || (status === "added" && k.residual_mm?.after < 0))
        rows.push({ row: [edited && status !== "broke" ? "changed" : status, short(k.keep)], failed: true });
      else if (unmeasured) rows.push({ row: ["not measured", short(k.keep)], failed: false });
    }
  const failed = rows.filter((r) => r.failed);
  const named = (all) => all.map(({ row: [status, keep] }) => ({ status, keep }));
  if (failed.length) return check(FAILED, "keep", named(failed));
  if (rows.length) return check(NOT_RUN, "keep-not-measured", named(rows));
  return { ...check(PASSED, "no-new-break"), unchanged: keeps.unchanged_count ?? 0 };
}

function warningsOf({ coverage, diagnostics }) {
  if (coverage?.diagnostics?.status !== "compared" || coverage.diagnostics.not_compared)
    return check(NOT_RUN, "not-compared");
  const broke = list(diagnostics?.broke);
  if (broke.length) return check(FAILED, "new-warnings", broke.map(finding));
  // The codes the comparison says it could not read: a new one of these would not be listed.
  const unread = list(coverage.diagnostics.not_read);
  return unread.length ? check(NOT_RUN, "codes-not-read", unread.map(short)) : check(PASSED);
}

/** `null` for a report that is not `impact`'s answer to this host's own call. */
function readImpact(report, locked) {
  // With `set`, the text asked about is the one before the edit.
  if (report.set !== undefined) return null;
  if (report.error_kind === "source") {
    if (!Array.isArray(report.unresolved) && typeof report.argument !== "string") return null;
    // A side that does not parse has no report. One that parses and does not resolve is in `unresolved`.
    const sides = report.unresolved ?? [{ argument: report.argument, diagnostics: report.diagnostics }];
    const draft = list(sides).find((s) => s?.argument === "source");
    if (draft) return refusedDraft("impact", errorsIn(draft.diagnostics));
    return callFailed("impact", "parent-refused", list(sides)[0]?.diagnostics?.[0]?.message);
  }
  if (!isObject(report.coverage) || !isObject(report.diagnostics)) return null;
  const checks = {
    draft: check(PASSED),
    locks: locked.length ? locksOf(report.lock, locked) : check(NOT_RUN, "no-locks-named"),
    keeps: keepsOf(report),
    warnings: warningsOf(report),
  };
  const { elements, other_storeys: others } = report.coverage;
  return {
    outcome: "answered",
    checks,
    // What the comparison read and, in the tool's own words, what it did not.
    scope: {
      locked: list(report.lock?.locked),
      storeys: elements?.after ?? [],
      ...(others ? { otherStoreys: others.after ?? [] } : {}),
      notRead: list(elements?.not_read),
      cut: Boolean(report.contacts_truncated || report.contacts_omitted || list(report.unknown).length),
    },
  };
}

/** `null` for a report that is not `validate`'s: `lint` also answers `ok` and `diagnostics`, and judges less. */
function readValidate(report) {
  if (!Array.isArray(report.diagnostics) || report.strict !== false || !Object.hasOwn(report, "next")) return null;
  const errors = errorsIn(report.diagnostics);
  if (!report.ok && errors.length) return refusedDraft("validate", errors);
  // Without `strict` a broken hard keep is a warning, and the plan is still `ok`.
  const broken = report.diagnostics.filter((d) => d?.code === "W_KEEP_VIOLATED");
  const verdict = () => {
    if (!report.ok) return check(FAILED, "not-valid");
    if (broken.length) return check(FAILED, "keep-violated", broken.map(finding));
    // `coverage` comes only when the tool stopped one of its own checks early.
    return report.coverage ? check(NOT_RUN, "check-cut-short") : check(PASSED);
  };
  return {
    outcome: "answered",
    checks: { validate: verdict() },
    scope: { strict: report.strict === true, warnings: [...new Set(report.diagnostics.map((d) => short(d?.code)))] },
  };
}

/**
 * One reply read for the request it came back on. `unusable` names a reply that settles nothing and
 * leaves the request as it was: a picture, text that is no report, or a report on another text.
 */
function readReply(result, { tool, sourceHash: asked, locked }) {
  const blocks = list(result?.content);
  const text = blocks.find((b) => b?.type === "text")?.text;
  if (isPicture(text) || (text === undefined && blocks.some((b) => b?.type === "image")))
    return { unusable: "picture-only" };
  if (typeof text !== "string" || text.length > LIMITS.reply) return { unusable: "unreadable" };
  let report;
  try {
    report = JSON.parse(text);
  } catch {
    // The SDK answers a call its schema refuses in words, flagged as an error.
    return result.isError === true
      ? { ...callFailed(tool, "call-refused", text), print: digest(text) }
      : { unusable: "unreadable" };
  }
  if (!isObject(report) || typeof report.ok !== "boolean") return { unusable: "unreadable" };
  if (isPicture(report.output)) return { unusable: "picture-only" };
  if (report.source_hash === undefined) return { unusable: "no-fingerprint" };
  if (report.source_hash !== asked) return { unusable: "other-input" };
  const print = digest(text);
  const kind = report.error_kind;
  if (kind !== undefined && kind !== "source")
    return { ...callFailed(tool, `tool-${short(String(kind))}`, report.error), print };
  const read = tool === "impact" ? readImpact(report, locked) : readValidate(report);
  return read ? { ...read, print } : { unusable: "not-this-tools-report" };
}

/** Where one request stands, from its own events alone. */
function stateOf(request) {
  const { permission, sent, reply, conflict, unusable } = request;
  if (conflict) return { outcome: "unknown", why: conflict };
  if (reply) return reply;
  if (sent === false) return { outcome: "not-sent", why: permission === "refused" ? "refused" : "cancelled" };
  if (unusable) return { outcome: "unknown", why: unusable };
  if (sent) return { outcome: "unknown", why: "no-reply" };
  if (request.cancelled) return { outcome: "unknown", why: "cancelled-delivery-not-reported" };
  return { outcome: "unknown", why: permission ? "delivery-not-reported" : "no-client-event" };
}

/** What a request that has no answer says about each of its checks. */
function checksOf(request) {
  const state = stateOf(request);
  const status = state.outcome === "not-sent" ? NOT_RUN : UNKNOWN;
  return state.checks ?? Object.fromEntries(TOOLS[request.tool].map((name) => [name, check(status, state.why)]));
}

/** All checks of one draft. Attempts that carry the same input stand together. */
function draftChecks(state, draft) {
  const out = {};
  for (const [tool, names] of Object.entries(TOOLS)) {
    const tries = state.requests.filter((r) => r.tool === tool && r.draft === draft);
    const settled = tries.filter((r) => ["answered", "geometry-refused", "draft-refused"].includes(stateOf(r).outcome));
    const verdicts = new Set(settled.map((r) => digest(Object.values(checksOf(r)).map((c) => c.status))));
    for (const name of names) {
      if (tool === "impact" && name === "locks" && !state.lock.length) continue;
      if (!tries.length) out[name] = check(NOT_RUN, "not-asked");
      else if (verdicts.size > 1 || tries.some((r) => r.conflict === "replies-differ"))
        out[name] = check(UNKNOWN, "replies-differ");
      else if (settled.length) out[name] = checksOf(settled.at(-1))[name];
      // One attempt that may have arrived leaves it unknown, whatever became of the later ones.
      else out[name] = checksOf(tries.findLast((r) => stateOf(r).outcome === "unknown") ?? tries.at(-1))[name];
    }
  }
  // `impact` cannot tell a keep that was already broken from one that holds. `validate` can.
  if (out.keeps?.status === PASSED && out.validate?.why === "keep-violated") out.keeps = out.validate;
  return out;
}

const holds = (checks) => Object.values(checks).every((c) => c.status === PASSED);

/** The one thing to do about the pending draft. It is advice: nothing here sends, asks or retries. */
function nextStep(checks) {
  const names = Object.keys(checks);
  const having = (test) => names.filter((n) => test(checks[n]));
  const tools = (some) => Object.keys(TOOLS).filter((t) => TOOLS[t].some((n) => some.includes(n)));
  const step = (act, some) => ({ do: act, checks: some, tools: tools(some) });
  const failed = having((c) => c.status === FAILED);
  if (failed.length) return step("change-the-draft", failed);
  const differ = having((c) => c.why === "replies-differ");
  if (differ.length) return step("find-out-why-replies-differ", differ);
  const unknown = having((c) => c.status === UNKNOWN);
  if (unknown.length) return step("host-decides-whether-to-ask-again", unknown);
  const blocked = having((c) => c.why === "refused" || c.why === "cancelled");
  if (blocked.length) return step("needs-permission", blocked);
  const parent = having((c) => c.why === "parent-refused");
  if (parent.length) return step("check-the-parent", parent);
  const asked = having((c) => c.why === "not-asked");
  if (asked.length) return step("ask-for-the-check", asked);
  return step(
    "check-another-way",
    having((c) => c.status === NOT_RUN),
  );
}

/** Blocked before sending, unanswered, or answered: first attempts and retries each on their own. */
function countAttempts(requests) {
  const zero = () => ({ blocked: 0, unanswered: 0, answered: 0 });
  const out = { first: zero(), retries: zero() };
  for (const r of requests) {
    const { outcome } = stateOf(r);
    const put = outcome === "not-sent" ? "blocked" : outcome === "unknown" ? "unanswered" : "answered";
    out[r.attempt === 1 ? "first" : "retries"][put]++;
  }
  return out;
}

function open(state) {
  const current = () => (state.current === null ? null : state.drafts[state.current]);
  const find = (id) => state.requests.find((r) => r.id === id);

  /** A draft counts as verified only while it is the current one. It stops counting if its checks do. */
  function settle() {
    if (state.current !== null && holds(draftChecks(state, state.current))) {
      state.verified = [...state.verified.filter((d) => d !== state.current), state.current];
    }
  }

  /** The host's new working text. What was learnt about the earlier ones stays with them. */
  function propose(source) {
    if (isPicture(source)) return no("picture-only");
    if (!isText(source)) return no("missing-source");
    const hash = sourceHash(source);
    let at = state.drafts.findIndex((d) => d.source === source);
    if (at < 0) {
      if (state.drafts.length >= LIMITS.drafts) return no("too-many", { limit: "drafts" });
      at = state.drafts.push({ source, sourceHash: hash }) - 1;
    }
    state.current = at;
    settle();
    return { ok: true, sourceHash: hash };
  }

  /** Writes down one call for the current draft and returns it. The host's client does the rest. */
  function request(tool) {
    if (!Object.hasOwn(TOOLS, tool)) return no("unknown-tool");
    const draft = current();
    if (!draft) return no("no-draft");
    if (state.requests.length >= LIMITS.requests) return no("too-many", { limit: "requests" });
    const id = `r${state.requests.length + 1}`;
    const attempt = 1 + state.requests.filter((r) => r.tool === tool && r.draft === state.current).length;
    state.requests.push({ id, tool, draft: state.current, attempt, session: state.session, repeats: 0 });
    const args =
      tool === "impact"
        ? { source: draft.source, against: state.parent, ...(state.lock.length ? { lock: [...state.lock] } : {}) }
        : { source: draft.source };
    return { ok: true, id, tool, arguments: args };
  }

  /**
   * One event from the client, never from a conversation: `allowed`, `refused`, `cancelled`, `sent` or
   * `reply`. A `cancelled` may add `sent: false` when the client knows the call never left.
   */
  function record(event) {
    if (!isObject(event)) return no("unreadable-event");
    const { id, event: what, ...rest } = event;
    const r = find(id);
    if (!r) return no("unknown-request");
    const fields = { allowed: [], refused: [], cancelled: ["sent"], sent: [], reply: ["result"] };
    if (!Object.hasOwn(fields, what)) return no("unknown-event");
    const extra = Object.keys(rest).find((k) => !fields[what].includes(k));
    if (extra) return no("unexpected-field", { field: extra });
    const closed = r.sent === false;
    if (what === "reply") return takeReply(r, rest.result);
    if (what === "cancelled") {
      if (rest.sent !== undefined && rest.sent !== false) return no("unexpected-field", { field: "sent" });
      // After sending, a cancel takes nothing back: the server may have run, and its reply still counts.
      if (rest.sent === false && (r.sent || r.reply)) return no("contradicts-earlier-event");
      r.cancelled = true;
      if (rest.sent === false) r.sent = false;
      return { ok: true };
    }
    if (closed || r.reply || (r.sent && what !== "sent")) return no("contradicts-earlier-event");
    if (what === "sent") {
      if (r.cancelled) return no("contradicts-earlier-event");
      r.sent = true;
    } else {
      if (r.permission && r.permission !== what) return no("contradicts-earlier-event");
      r.permission = what;
      if (what === "refused") r.sent = false;
    }
    return { ok: true };
  }

  function takeReply(r, result) {
    const late = r.draft !== state.current;
    const read = readReply(result, {
      tool: r.tool,
      sourceHash: state.drafts[r.draft].sourceHash,
      locked: state.lock,
    });
    if (read.unusable) {
      r.unusable = read.unusable;
      return no(read.unusable, { late });
    }
    if (r.sent === false) {
      r.conflict = "reply-to-a-call-never-sent";
      return no(r.conflict, { late });
    }
    if (r.reply) {
      r.repeats++;
      if (r.reply.print !== read.print) {
        r.conflict = "replies-differ";
        return no(r.conflict, { late });
      }
      return { ok: true, repeated: true, late };
    }
    r.sent = true;
    r.reply = read;
    if (late) r.late = true;
    settle();
    return { ok: true, repeated: false, late };
  }

  function report() {
    const at = state.verified.findLast((d) => holds(draftChecks(state, d)));
    const verified =
      at === undefined
        ? { source: state.parent, sourceHash: sourceHash(state.parent), from: "host" }
        : { ...state.drafts[at], from: "checks" };
    const draft = current();
    const checks = draft ? draftChecks(state, state.current) : {};
    const done = draft !== null && holds(checks);
    const names = (status) => Object.keys(checks).filter((n) => checks[n].status === status);
    return structuredClone({
      verified,
      pending: draft && !done ? { ...draft } : null,
      checks,
      notRun: names(NOT_RUN),
      unknown: names(UNKNOWN),
      next: !draft || done ? { do: "nothing-pending", checks: [], tools: [] } : nextStep(checks),
      attempts: countAttempts(state.requests),
      requests: state.requests.map((r) => {
        const { outcome, why = null, message, scope } = stateOf(r);
        return {
          id: r.id,
          tool: r.tool,
          session: r.session,
          attempt: r.attempt,
          sourceHash: state.drafts[r.draft].sourceHash,
          current: r.draft === state.current,
          permission: r.permission ?? "not reported",
          delivered: r.sent === undefined ? "not reported" : r.sent,
          cancelled: r.cancelled === true,
          outcome,
          ...(why ? { why } : {}),
          ...(message ? { message } : {}),
          ...(scope ? { scope } : {}),
          checks: checksOf(r),
          repeats: r.repeats,
          late: r.late === true,
        };
      }),
    });
  }

  /** The record as text, and its digest. Send the two by different routes, as handoff.mjs does. */
  function save() {
    const text = JSON.stringify({ format: FORMAT, ...state });
    return { text, digest: digest(text) };
  }

  return { ok: true, propose, request, record, report, save };
}

/** A new record. `parent` is the text the host has accepted, `lock` the ids that must not change. */
export function start({ parent, lock = [] } = {}) {
  if (isPicture(parent)) return no("picture-only");
  if (!isText(parent)) return no("missing-source");
  const ids = Array.isArray(lock) && lock.every((id) => isText(id) && id === id.trim()) ? [...new Set(lock)] : null;
  if (!ids || ids.length > LIMITS.locks) return no("unreadable-lock");
  return open({ session: 1, parent, lock: ids, drafts: [], current: null, verified: [], requests: [] });
}

/**
 * The same record in a later session. No permission comes with it: each call carries its own, so a
 * call the earlier session was refused has to be asked for again.
 */
export function resume(text, expected) {
  if (typeof text !== "string" || digest(text) !== expected) return no("changed-record");
  const { format, ...state } = JSON.parse(text);
  if (format !== FORMAT) return no("wrong-format");
  return open({ ...state, session: state.session + 1 });
}

/**
 * A client that needs no network and no person. `callTool({ name, arguments })` is an MCP connection.
 * `plan` says what becomes of one call:
 *   permission  "allowed", "refused", "cancelled" before sending, or "silent": the client reports nothing
 *   reply       "delivered", "lost", or "held" until the returned `deliver()` is called
 */
export function fakeClient(record, callTool) {
  return async function call({ id, tool, arguments: args }, { permission = "allowed", reply = "delivered" } = {}) {
    if (permission === "silent") return {};
    if (permission !== "allowed") {
      record(permission === "cancelled" ? { id, event: "cancelled", sent: false } : { id, event: "refused" });
      return {};
    }
    record({ id, event: "allowed" });
    record({ id, event: "sent" });
    const result = await callTool({ name: tool, arguments: args });
    const deliver = () => record({ id, event: "reply", result });
    if (reply === "delivered") return { taken: deliver() };
    return reply === "held" ? { deliver } : {};
  };
}

const LOCK = ["entry", "east"];

/** The wall move on the 10 mm grid, stopped in each of the ways a client can stop it. */
export async function example(callTool) {
  const parent = plan();
  const at = (x) => applyLetOverride(parent, "split", String(x)).source;
  let calls = 0;
  const counted = (args) => {
    calls++;
    return callTool(args);
  };
  const rows = [];
  async function show(name, x, steps, from = start({ parent, lock: LOCK })) {
    const client = fakeClient(from.record, counted);
    calls = 0;
    from.propose(at(x));
    for (const [tool, plan] of steps) await client(from.request(tool), plan);
    rows.push({ name, calls, report: from.report() });
    return from;
  }
  const cancelled = { permission: "cancelled" };
  const first = await show("cancelled before sending", 8400, [
    ["impact", cancelled],
    ["validate", cancelled],
  ]);
  await show("sent, no reply", 8400, [["impact", { reply: "lost" }]]);
  await show("refused by the server", 9000, [["impact"], ["validate", cancelled]]);
  await show("the client says nothing", 8400, [["impact", { permission: "silent" }]]);
  const { text, digest: sent } = first.save();
  await show("allowed in a new session", 8400, [["impact"], ["validate"]], resume(text, sent));
  return rows;
}

/** The report as text. */
export function present({ verified, pending, checks, next, attempts }) {
  const count = (c) => `${c.blocked} blocked, ${c.unanswered} unanswered, ${c.answered} answered`;
  return [
    `  verified  ${verified.sourceHash.slice(0, 12)} (${verified.from === "host" ? "the host's own draft" : "every check passed"})`,
    `  pending   ${pending ? pending.sourceHash.slice(0, 12) : "none"}`,
    ...Object.entries(checks).map(([name, c]) => {
      const codes = [...new Set((c.details ?? []).map((d) => d.code ?? d.keep ?? d))];
      return `  ${name.padEnd(9)} ${c.status}${c.why ? ` (${[c.why, ...codes].join(", ")})` : ""}`;
    }),
    `  next      ${next.do}${next.checks.length ? `: ${next.checks.join(", ")}` : ""}`,
    `  attempts  first: ${count(attempts.first)}; retries: ${count(attempts.retries)}`,
  ].join("\n");
}

/** The command: `args` are its arguments, `out`/`err` write text, `callTool` is the MCP connection. */
export async function main(args, out, err, callTool) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--json")) {
    err("usage: node receipts.mjs [--json]\n");
    return 2;
  }
  const rows = await example(callTool);
  if (args.length) out(`${JSON.stringify(rows, null, 2)}\n`);
  else
    for (const { name, calls, report } of rows) out(`${name}; calls the server got: ${calls}\n${present(report)}\n\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The real server, started here over its pipe. The record above never needs it.
  const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
  const { StdioClientTransport } = await import("@modelcontextprotocol/sdk/client/stdio.js");
  const server = fileURLToPath(import.meta.resolve("@chanmeng666/archlang-mcp/dist/server.js"));
  const client = new Client({ name: "editor-host-example", version: "1.0.0" });
  await client.connect(new StdioClientTransport({ command: process.execPath, args: [server] }));
  try {
    process.exitCode = await main(
      process.argv.slice(2),
      (t) => process.stdout.write(t),
      (t) => process.stderr.write(t),
      (call) => client.callTool(call),
    );
  } finally {
    await client.close();
  }
}
