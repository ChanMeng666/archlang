// Widen a room whose width is an expression, through the one number the host allows to change.
// Writes no file. The room's width never decides what may be edited: only the host's grant does.
//
// edit() is asked first and keeps the last word on a width it can edit itself. When it answers
// `expression`, and for no other refusal, the granted parameter is changed in a copy, impact() lists
// everything that reached, and the AF104 receiver (continuation.mjs) decides.
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { applyLetOverride, compile, describe, edit, impact, lint, resolvePlan } from "@chanmeng666/archlang";
import { netAreaRows } from "./changes.mjs";
import { example as confirmedMove, plan, review } from "./continuation.mjs";
import { digest } from "./handoff.mjs";

/** Counts, never time. A longer list says how many it left out. */
export const LIMITS = Object.freeze({ source: 65536, listed: 8, granted: 32 });

const NUMBER = /^[1-9][0-9]*$/;
const PARTITION = 'the partition between "bedroom" and "living"';
const isText = (v) => typeof v === "string" && v !== "";

/** The two-room plan with the width bound directly, for comparison. */
export const direct = (span = 4400) =>
  plan({ grid: 1 })
    .replace("let split = 5000", `let span = ${span}`)
    .replace("size (split - 100)", "size span")
    .replace("at (split,100) size (11900 - split)", "at (span + 100,100) size (11800 - span)");

/**
 * The host's record. `order` is the AF104 one. `grant` names the room that may be widened, the one
 * number that may change (`null`: only the room's own literal), what each object may do in answer, by
 * id or by impact()'s name for a wall without one, and what must hold still.
 */
export function hostFor(source, { from = 4500, to = 5000, parameter = "split" } = {}) {
  const { order } = confirmedMove().host;
  return {
    source,
    order: {
      ...order,
      parent: digest(source),
      confirmed: { door: "inside", widthMm: 900 },
      move: { ...order.move, fromMm: from, toMm: to },
    },
    grant: {
      room: "bedroom",
      parameter,
      affects: { bedroom: "resized", living: "resized", inside: "moved", [PARTITION]: "moved" },
      keep: ["entry", "east"],
    },
    now: 1,
  };
}

const no = (code, more = {}) => ({ ok: false, reason: { code, ...more } });
const short = (list) => ({
  objects: list.slice(0, LIMITS.listed),
  ...(list.length > LIMITS.listed ? { omitted: list.length - LIMITS.listed } : {}),
});

function grantProblem(grant) {
  const { room, parameter, affects, keep, ...rest } = grant ?? {};
  if (!isText(room)) return "grant.room";
  if (parameter !== null && !isText(parameter)) return "grant.parameter";
  if (!affects || typeof affects !== "object" || Array.isArray(affects)) return "grant.affects";
  const allowed = Object.values(affects);
  if (allowed.length > LIMITS.granted || !allowed.every(isText)) return "grant.affects";
  if (!Array.isArray(keep) || !keep.length || keep.length > LIMITS.granted || !keep.every(isText)) return "grant.keep";
  const extra = Object.keys(rest)[0];
  return extra ? `grant.${extra}` : null;
}

function requestProblem(request) {
  const { room, old, set, via, to, ...rest } = request ?? {};
  if (!isText(room)) return "request.room";
  if (!isText(old)) return "request.old";
  if (!isText(set)) return "request.set";
  if (via !== undefined && !isText(via)) return "request.via";
  if (to !== undefined && !(typeof to === "string" && NUMBER.test(to))) return "request.to";
  const extra = Object.keys(rest)[0];
  return extra ? `request.${extra}` : null;
}

/** Visit every node of a parsed plan once. Components, and what each can see, are kept in Maps. */
function walk(root, visit) {
  const seen = new Set();
  const stack = [root];
  while (stack.length) {
    const node = stack.pop();
    if (node === null || typeof node !== "object" || seen.has(node)) continue;
    seen.add(node);
    visit(node);
    for (const value of node instanceof Map ? node.values() : Object.values(node)) stack.push(value);
  }
}

function readsOf(root, name) {
  const found = [];
  walk(root, (node) => {
    if (node.t === "ref" && (name === undefined || node.name === name)) found.push(node);
  });
  return found;
}

/** How often `name` is bound anywhere: a `let`, an assignment, a loop, or a parameter of anything. */
function bindingsOf(ast, name) {
  let count = 0;
  walk(ast, (node) => {
    if ((node.kind === "let" || node.kind === "assign") && node.name === name) count++;
    if (node.kind === "for" && node.varName === name) count++;
    if (Array.isArray(node.params) && node.params.some((p) => (p?.name ?? p) === name)) count++;
  });
  return count;
}

const lineOf = (source, at) => source.slice(0, at).split(/\r\n|\r|\n/).length;
const rootRoom = (ast, id) => ast.body.find((s) => s.kind === "room" && s.id === id);

/** The reads of `name` outside the root statements `allowed` picks by id. */
function readsOutside(ast, name, allowed) {
  const inside = new Set();
  for (const s of ast.body) if (isText(s.id) && allowed(s.id)) for (const r of readsOf(s, name)) inside.add(r);
  return readsOf(ast, name).filter((r) => !inside.has(r));
}

/** Where an object may read the number, by what the grant lets it do. `changed` lets it read anywhere. */
const PLACE = ["at", "attach", "rel"];
const FIELDS = { "net-area": [], moved: PLACE, resized: [...PLACE, "size", "width"] };

/** The other fields of the granted objects that read `name`. */
function fieldsOutside(ast, name, affects) {
  const found = [];
  for (const s of ast.body) {
    if (!isText(s.id) || !Object.hasOwn(affects, s.id) || affects[s.id] === "changed") continue;
    const allowed = Object.hasOwn(FIELDS, affects[s.id]) ? FIELDS[affects[s.id]] : FIELDS.resized;
    for (const [field, value] of Object.entries(s))
      if (!allowed.includes(field) && readsOf(value, name).length) found.push({ id: s.id, field });
  }
  return found;
}

/** Whether a grant could ever cover `name`: one plain number, bound once, read only by objects with ids. */
function grantable(source, ast, name) {
  const set = applyLetOverride(source, name, "0");
  return (
    set.ok && NUMBER.test(set.before) && bindingsOf(ast, name) === 1 && !readsOutside(ast, name, () => true).length
  );
}

/** The numbers a grant could name for the width of `id`. Naming one gives no right to change it. */
function widthReads(source, ast, id) {
  const names = new Set(readsOf(rootRoom(ast, id)?.size?.w).map((r) => r.name));
  return [...names]
    .sort()
    .slice(0, LIMITS.granted)
    .filter((name) => grantable(source, ast, name))
    .slice(0, LIMITS.listed);
}

const widthOf = (source, id) =>
  resolvePlan(source).ir?.elements.find((e) => e.kind === "room" && e.id === id)?.size?.w ?? null;

/** What impact() says changed, for the host to read. */
const rowOf = (c) => ({
  id: c.id ?? c.name,
  kind: c.kind,
  change: c.change,
  detail: c.detail,
  ...(c.net_area_m2 ? { netAreaM2: c.net_area_m2 } : {}),
});

/**
 * Everything impact() says a change reached, one row an object. A room that only gains or loses net
 * area reads `net-area`, which is this host's word. Only a row above the lowest storey has a `level`:
 * edit() refuses a plan with `level` blocks, so candidate() never has one.
 */
export function affectedBy(report) {
  const upper = report.other_storeys ?? [];
  const lowest = report.coverage?.elements?.after?.[0] ?? null;
  return [
    ...report.changed.map(rowOf),
    ...upper.flatMap(({ level, changed }) => changed.map((c) => ({ ...rowOf(c), level }))),
    ...netAreaRows(report).map(({ level, id, name, net_area_m2: net }) => ({
      id: id ?? name,
      kind: "room",
      change: "net-area",
      detail: "a wall on or in it changed, its outline did not",
      netAreaM2: net,
      ...(level === lowest ? {} : { level }),
    })),
  ];
}

/** The rows a grant does not allow. It names objects by id alone, so it covers the lowest storey only. */
export const beyond = (grant, affected) =>
  affected.filter(
    ({ id, change, level }) => level !== undefined || !Object.hasOwn(grant.affects, id) || change !== grant.affects[id],
  );

/**
 * The rooms whose net area nobody can answer for. impact() gives no row where a side has no figure, and a
 * compiler older than `net_areas` gives none at all, so silence is held against describe()'s own figures.
 */
function unansweredRooms(source, draft, affected) {
  const [was, now] = [source, draft].map((s) => new Map(describe(s).rooms.map((r) => [r.id, r.net_area_m2])));
  const told = new Set(affected.filter((a) => a.kind === "room" && a.netAreaM2).map((a) => a.id));
  return [...new Set([...was.keys(), ...now.keys()])].filter((id) => {
    const missing = [was, now].some((side) => side.has(id) && side.get(id) === undefined);
    return missing || (was.get(id) !== now.get(id) && !told.has(id));
  });
}

/** One number replaced in a copy, or why not. */
function override(source, ast, name, to) {
  const set = applyLetOverride(source, name, to);
  if (!set.ok) return no("not-a-parameter", { parameter: name });
  if (bindingsOf(ast, name) !== 1) return no("ambiguous-parameter", { parameter: name });
  if (!NUMBER.test(set.before)) return no("not-a-number", { parameter: name });
  if (set.source === source) return no("unchanged", { parameter: name });
  return { ok: true, draft: set.source, number: { parameter: name, before: set.before, after: set.after } };
}

/** Hold a draft against the grant. `affected` is there on a refusal too, once the two were compared. */
function judge(source, ast, draft, grant, request, parameter) {
  const drawn = compile(draft);
  const errors = drawn.diagnostics.filter((d) => d.severity === "error");
  if (errors.length || !drawn.svg)
    return no("not-compiled", { codes: [...new Set(errors.map((d) => d.code ?? "error"))] });
  const report = impact(source, draft, { lock: grant.keep });
  const { coverage } = report;
  if (
    !report.ok ||
    ["elements", "diagnostics", "keeps"].some((part) => coverage?.[part]?.status !== "compared") ||
    report.unknown?.length ||
    report.contacts_truncated ||
    report.contacts_omitted ||
    !report.lock?.checked
  )
    return no("not-compared");
  const affected = affectedBy(report);
  const unanswered = unansweredRooms(source, draft, affected);
  if (unanswered.length) return no("not-compared", short(unanswered));
  const cut = affected.length - LIMITS.granted;
  const shown = { affected: affected.slice(0, LIMITS.granted), ...(cut > 0 ? { affectedOmitted: cut } : {}) };
  const stop = (code, more) => ({ ...no(code, more), ...shown });
  const outside = beyond(grant, affected);
  if (outside.length) return stop("outside-grant", short(outside));
  if (report.lock.violations.length) return stop("lock-changed", short(report.lock.violations.map((v) => v.id)));
  if (report.lock.refused.length) return stop("lock-unchecked", short(report.lock.refused.map((r) => r.id)));
  // impact() gives each object one word, and "moved" hides a sill or a label that changed with it.
  const wider = request.via === undefined ? [] : fieldsOutside(ast, request.via, grant.affects);
  if (wider.length) return stop("field-not-granted", short(wider));
  if (parameter) {
    // impact() has no row for an axis, another `let`, or a branch that did not run. So each read
    // must stand in a root statement whose id the grant names.
    const hidden = readsOutside(ast, parameter, (id) => Object.hasOwn(grant.affects, id));
    if (hidden.length) {
      const lines = hidden.map((r) => (r.span ? lineOf(source, r.span.start) : 0));
      return stop("unreported-read", { parameter, line: Math.min(...lines) });
    }
  }
  const wanted = Number(request.set.slice("size.w=".length));
  const width = widthOf(draft, request.room);
  if (width !== wanted) return stop("width-not-reached", { wantedMm: wanted, widthMm: width });
  const fresh = [...new Set(report.diagnostics.broke.map((d) => d.code))].sort();
  if (fresh.length) return stop("new-warnings", { codes: fresh });
  const keeps = ["broke", "added", "removed"].flatMap((k) => report.keeps?.[k] ?? []);
  if (keeps.length) return stop("keep-changed", short(keeps.map((k) => k.keep)));
  return { ok: true, ...shown, widthMm: width, warnings: [...new Set(lint(draft).map((d) => d.code))].sort() };
}

/**
 * The draft one request makes, held against the grant alone. Pure, and not limited to the AF104
 * plan. `edit` is what edit() answered: `ok`, or its own reason.
 */
export function candidate(source, grant, request) {
  const bad = grantProblem(grant) ?? requestProblem(request);
  if (bad) return { edit: null, ...no("missing-or-unsupported", { field: bad }) };
  const { room, old, set, via, to } = request;
  if (room !== grant.room) return { edit: null, ...no("target-not-granted", { room }) };

  const direct = edit(source, source, { room, old, set, lock: grant.keep, ...(via === undefined ? {} : { via }) });
  const said = { edit: direct.ok ? "ok" : direct.reason };
  const { ast, diagnostics } = compile(source);
  const reads = ast ? widthReads(source, ast, room) : [];
  if (direct.ok) {
    if ((via ?? null) !== grant.parameter) return { ...said, ...no("parameter-not-granted", { reads }) };
    // `to` belongs to the other route. Ignoring it would hide a request that asks for two things.
    if (to !== undefined) return { ...said, ...no("missing-or-unsupported", { field: "request.to" }) };
    const number = { parameter: via ?? null, before: direct.old, after: direct.replacement };
    return {
      ...said,
      route: "edit",
      number,
      draft: direct.source,
      ...judge(source, ast, direct.source, grant, request),
    };
  }
  if (direct.reason !== "expression")
    return {
      ...said,
      ...no(direct.reason, {
        ...(direct.parameter ? { parameter: direct.parameter, reads } : {}),
        ...(direct.line ? { line: direct.line } : {}),
      }),
    };

  if (!via || via !== grant.parameter) return { ...said, ...no("parameter-not-granted", { reads }) };
  // edit() stops at the expression before it reads the new width, so hold it to the same form here.
  if (!/^size\.w=[1-9][0-9]*$/.test(set)) return { ...said, ...no("invalid-literal", { field: "request.set" }) };
  if (String(widthOf(source, room)) !== old) return { ...said, ...no("changed-number") };
  // A repeated setting drops text from the parsed plan, and a cut list can hide that one did.
  const lost = diagnostics.find((d) => d.code === "W_SETTING_REPEATED" || d.code === "W_DIAGNOSTIC_LIMIT");
  if (lost) return { ...said, ...no("not-compared", { codes: [lost.code] }) };
  if (to === undefined) return { ...said, ...no("number-missing", { parameter: via }) };
  const made = override(source, ast, via, to);
  if (!made.ok) return { ...said, ...made };
  const { number, draft } = made;
  return { ...said, route: "parameter", number, draft, ...judge(source, ast, draft, grant, request, via) };
}

/** What to do after a refusal. It names a right to ask for, and never the number to write. */
function nextStep({ code, parameter, reads = [] }) {
  switch (code) {
    case "parameter-not-granted":
      return reads.length
        ? `Ask the host whether ${reads.join(" or ")} may change. Once the grant names it, repeat the request with it as \`via\`.`
        : "No number this width reads could be granted. Keep `next`.";
    case "parameter":
    case "via-mismatch":
      if (!reads.includes(parameter)) return `No grant could cover ${parameter}. Keep \`next\`.`;
      return `The width is ${parameter}. If the grant names it, repeat the request with \`via\` set to ${parameter}.`;
    case "number-missing":
      return `Repeat the request with \`to\`, the new number for ${parameter}. It is checked, not worked out.`;
    case "width-not-reached":
      return "Repeat the request with another `to`.";
    case "outside-grant":
    case "field-not-granted":
      return "Show the host `affected`. Only the host can widen the grant.";
    case "changed-draft":
    case "changed-number":
      return "Read `next` again and start from it.";
    case "changed-order":
      return "Ask the host for its current terms and propose again.";
    case "nothing-checked":
      return "Propose again and pass on the result as it comes.";
    case "other-text":
    case "other-drawing":
      return "Hand over `text` as it is.";
    default:
      return "Stop here and keep `next`.";
  }
}

const refused = ({ reason, ...found }, next) => {
  const { draft: _, ok: __, ...rest } = found;
  return { answer: "refused", reason, ...rest, step: nextStep(reason), next };
};

function readable({ source, order, now } = {}) {
  if (typeof source !== "string" || source.length > LIMITS.source) return no("unverified", { field: "source" });
  if (digest(source) !== order?.parent) return no("changed-draft", { field: "parent" });
  if (!Number.isFinite(now) || !Number.isFinite(order.expires)) return no("missing-time");
  return now >= order.expires ? no("expired") : null;
}

/** What the host allowed when it answered: the whole order and the whole grant. */
const termsOf = ({ order, grant }) => digest({ order, grant });

/**
 * Try one request on the host's current draft. `next` is the text to go on editing: the checked draft
 * when everything held, or else the host's own text.
 */
export function propose(readHost, request, options) {
  const host = structuredClone(readHost());
  const bad = readable(host);
  if (bad) return refused(bad, host?.source ?? null);
  const found = candidate(host.source, host.grant, structuredClone(request));
  if (!found.ok) return refused(found, host.source);
  const { ok: _, draft, ...checked } = found;
  if (found.route === "parameter") {
    const delivery = { parent: host.source, order: structuredClone(host.order), draft };
    const { answer, reason, checks } = review(readHost, delivery, options);
    if (answer !== "next-draft") return refused({ ...checked, reason, checks }, readHost().source);
    checked.checks = checks;
  }
  const now = readHost();
  const late =
    readable(now) ?? (same(now.order, host.order) && same(now.grant, host.grant) ? null : no("changed-order"));
  if (late) return refused({ ...checked, ...late }, now.source);
  return {
    answer: "next-draft",
    ...checked,
    fingerprint: { parent: host.order.parent, draft: digest(draft), terms: termsOf(host) },
    next: draft,
  };
}

const lines = (text) => text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");

/**
 * The block that is really handed over. `result` may be made up, so the request is run again and must
 * give the same text under the same terms. The checked bytes then pass as they are. Other line endings
 * or another end of file are checked again and get a fingerprint of their own. Any other text is
 * refused, and `text` is the checked draft. When the draft itself no longer stands there is no `text`.
 */
export function deliver(readHost, result, request, block, options) {
  const host = structuredClone(readHost());
  const gone = ({ reason }, now = host) => ({
    answer: "refused",
    reason,
    step: nextStep(reason),
    next: now?.source ?? null,
  });
  if (result?.answer !== "next-draft") return gone(no("nothing-checked"));
  const { next, fingerprint } = result;
  const late = (now) =>
    readable(now) ??
    (now.order.parent !== fingerprint?.parent
      ? no("changed-draft", { field: "parent" })
      : termsOf(now) !== fingerprint.terms
        ? no("changed-order")
        : null);
  const first = late(host);
  if (first) return gone(first);
  const again = propose(readHost, request, options);
  // Terms that changed meanwhile are the reason to give, whatever the run made of them.
  const then = readHost();
  const second = late(then);
  if (second) return gone(second, then);
  if (again.answer !== "next-draft") return gone(again, { source: again.next });
  if (again.next !== next || !same(again.fingerprint, fingerprint)) return gone(no("nothing-checked"));

  const keep = ({ reason }) => ({
    answer: "refused",
    reason,
    step: nextStep(reason),
    text: next,
    fingerprint: fingerprint.draft,
  });
  if (block === next) return { answer: "deliver", text: next, fingerprint: fingerprint.draft, rechecked: false };
  if (typeof block !== "string" || block.length > LIMITS.source || lines(block) !== lines(next))
    return keep(no("other-text"));
  const held = judge(host.source, compile(host.source).ast, block, host.grant, request);
  if (!held.ok) return keep(held);
  if (compile(block).svg !== compile(next).svg) return keep(no("other-drawing"));
  const now = readHost();
  const last = late(now);
  if (last) return gone(last, now);
  return { answer: "deliver", text: block, fingerprint: digest(block), rechecked: true };
}

export const REQUEST = Object.freeze({ room: "bedroom", old: "4400", set: "size.w=4900", via: "split", to: "5000" });

/** The runs the README describes. Each later host holds the text the one before accepted. */
export function example(options) {
  const start = plan({ split: 4500, grid: 1 });
  const on = (host, request) => propose(() => host, request, options);
  const asked = hostFor(start, { parameter: null });
  const widened = on(hostFor(start), REQUEST);
  const conflict = { ...REQUEST, old: "4900", set: "size.w=8900", to: "9000" };
  const span = { room: "bedroom", old: "4400", set: "size.w=4900", via: "span" };
  const derived = direct()
    .replace("let span = 4400", "let span = 4400\n  let split = span + 100")
    .replace("at (span + 100,100)", "at (split,100)");
  return {
    notGranted: on(asked, REQUEST),
    widened,
    conflict: on(hostFor(widened.next, { from: 5000, to: 9000 }), conflict),
    direct: on(hostFor(direct(), { parameter: "span" }), span),
    derived: on(hostFor(derived, { parameter: "span" }), span),
  };
}

/** The report as text. */
export function present(row) {
  const { number, reason } = row;
  const facts = Object.entries(reason ?? {})
    .filter(([key, value]) => key !== "code" && typeof value !== "object")
    .map(([key, value]) => ` ${key}=${value}`);
  const out = [
    `edit() says ${row.edit ?? "nothing, not asked"}; ${row.answer}${reason ? `: ${reason.code}${facts.join("")}` : ""}` +
      `${reason?.codes ? ` ${reason.codes.join(", ")}` : ""}`,
  ];
  if (number) out.push(`  ${number.parameter ?? "size.w"}: ${number.before} -> ${number.after}`);
  for (const a of row.affected ?? [])
    out.push(
      `  ${a.kind} ${a.id}${a.level === undefined ? "" : ` on level ${a.level}`}: ${a.detail}${a.netAreaM2 ? `; net ${a.netAreaM2.before} -> ${a.netAreaM2.after} m²` : ""}`,
    );
  if (row.affectedOmitted) out.push(`  and ${row.affectedOmitted} more`);
  if (row.warnings) out.push(`  warnings still there: ${row.warnings.join(", ") || "none"}`);
  if (row.step) out.push(`  next: ${row.step}`);
  return `${out.join("\n")}\n`;
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err, options) {
  if (args.length > 1 || (args.length === 1 && args[0] !== "--json")) {
    err("usage: node parameter-edit.mjs [--json]\n");
    return 2;
  }
  const rows = example(options);
  if (args.length) out(`${JSON.stringify(rows, null, 2)}\n`);
  else for (const [name, row] of Object.entries(rows)) out(`${name}\n${present(row)}\n`);
  return 0;
}

if (process.argv[1] === fileURLToPath(import.meta.url))
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
