// Change one number in a plan the editor shows, and only that number: preview it, look at it,
// cancel or confirm it, and take it back, from the public `applyLetOverride()` and `impact()`.
//
//   node edit.mjs --set NAME=VALUE --target ID [--protect ID,ID…] [--list] plan.arch [plan2.arch …]
//
// Each file is a separate document, previewed with the same request; the command prints one line
// per file and never writes. Confirm and revert are `openEditor()`'s, over a store the host owns.
// Before a confirm, the preview lists what the edit does to the diagnostics (`changes.mjs`).
// Imports only the package root, `@chanmeng666/archlang`, this host's `host.mjs` and
// `changes.mjs`, and Node's own modules.
import { readFileSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { applyLetOverride, compile, describe, impact } from "@chanmeng666/archlang";
import { diagnosticList, netAreaRows, netAreasText, presentDiagnostics } from "./changes.mjs";
import { runRevision } from "./host.mjs";

/**
 * Why a preview cannot be confirmed, or a confirm or revert wrote nothing. A closed set, read from
 * codes, ids and structure the public calls return; never from a message's words.
 *
 * - `original-cannot-draw`: the document as it stands does not compile.
 * - `multi-storey`: the plan has two or more `level` blocks; `impact()` lists the storeys above the
 *   lowest in `other_storeys`, and this host reads only `net_areas` there, so the reach of the edit
 *   cannot be shown in full. The plan is view-only here.
 * - `request`: the request itself is malformed (no target, the target is also protected, or
 *   `protect` is not a list of ids); `field` names the part.
 * - `no-change`: the value is the text the parameter already has; there is nothing to write.
 * - `not-a-parameter`: `applyLetOverride()` refused: the name is not exactly one top-level `let`,
 *   or the value is not a numeric literal. Its diagnostics are kept.
 * - `not-only-the-number`: the text the override replaced, or the text it put in, is not one
 *   numeric literal (an expression, a comment between `=` and the value, or a value given with a
 *   comment), so the source would change beyond the number.
 * - `candidate-cannot-draw`: the edited plan does not compile. Its diagnostics are kept.
 * - `new-diagnostics`: `impact()` reports a diagnostic the edit broke.
 * - `new-findings`: the candidate's compile and check return a code more often than the
 *   original's do (a backstop over `runRevision()`'s lists, beside `impact()`'s own).
 * - `keep-broken`: a `keep` of any grade (hard, soft or advisory) holds before and not after.
 *   `impact()` reports these under `keeps`, never under `diagnostics`, once both sides resolve.
 * - `keep-still-broken`: a `keep` of any grade that does not hold before still does not after, and
 *   what it misses by moved: a target's residual in `describe()`'s `keeps` (`residuals`) differs
 *   between the drafts (another door now off it). `impact()` keys a broken keep by its largest
 *   residual, so one more target off it, short of that, reads as unchanged there.
 * - `keep-touched`: a `keep` still holds but names the target, or its margin moved: the author
 *   tied the door to something, and the host cannot tell whether the new width honours that.
 * - `target-unchanged`: the target is not among what changed through this parameter.
 * - `not-a-door-width`: the target changed, but it is not a door, or not by its width alone: its
 *   `kind` and `change` in `impact()`, and every other field of its `describe()` row (its relation,
 *   the spaces it joins, its swing), must stay. `fields` names those that moved.
 * - `door-moved`: the door's opening did not widen about where it stood: its two jambs, read off the
 *   drawn opening's shape (`compile(…, { annotate: true })`'s scene, the node tagged with the
 *   door's id as its primary shape) and measured along the host, moved apart by different amounts,
 *   or one moved across the wall, so the door moved as well as widened (a position that reads the
 *   width, `at (600 + front_w / 2) from start`).
 * - `door-shape-unread`: the jambs cannot be read off the drawn opening: a door on a curved wall,
 *   whose opening is the cut's annular sector, not a rectangle with two straight jambs, so whether
 *   it moved is not known.
 * - `keep-added-or-removed`: the edit makes a `keep` appear or vanish (one inside an `if` that
 *   reads the parameter).
 * - `also-changes`: something other than the target changes, a room that only gains or loses net area
 *   included; the ids are listed.
 * - `protected-changed`: a protected element changes (`impact()`'s lock); the ids are listed.
 * - `protected-unchecked`: a protected element could not be checked (the lock refused it).
 * - `scope-unproven`: `impact()` could not compare the sides, an element held still that depends
 *   on what changed, what an element depends on or lies against was not read (`unknown`,
 *   `contacts_omitted`), its contact search was cut short, or the plan reads the parameter anywhere
 *   besides the target's width.
 * - `diagnostics-not-compared`: the list of what the edit does to the diagnostics could not be
 *   made (`changes.mjs`, `NOTES`: a draft does not resolve; a check was skipped, cut short by a
 *   failure, a count or a cap (a coverage skip, or a limit code in a draft's compile), refused a value out of
 *   the modelling range (`out-of-range`), or reported
 *   no coverage; the rule labels differ; the drafts' coverage differs; a finding in both drafts reads
 *   differently in each; a finding is gone while the candidate's check skipped rooms, unless one
 *   door's width in place is all that changed; or a diagnostic
 *   cannot be tied to one copy: `same-span`, one diagnostic twice at one span; `shared-statement`, one statement
 *   that makes several elements, walls included; or `renumbered`, an id that names a different
 *   statement in each draft). `notes` names the kinds. An empty list is never a pass.
 * - `coverage-changed`: the two drafts' checks skipped different things.
 * - `stale`: the document changed after the preview (confirm), or after the confirm (revert).
 * - `nothing-to-confirm`, `nothing-to-revert`: no pending preview, no confirmed edit.
 */
export const REASONS = Object.freeze([
  "original-cannot-draw",
  "multi-storey",
  "request",
  "no-change",
  "not-a-parameter",
  "not-only-the-number",
  "candidate-cannot-draw",
  "new-diagnostics",
  "new-findings",
  "keep-broken",
  "keep-still-broken",
  "keep-touched",
  "target-unchanged",
  "not-a-door-width",
  "door-moved",
  "door-shape-unread",
  "keep-added-or-removed",
  "also-changes",
  "protected-changed",
  "protected-unchecked",
  "scope-unproven",
  "diagnostics-not-compared",
  "coverage-changed",
  "stale",
  "nothing-to-confirm",
  "nothing-to-revert",
]);

/** A request as the host keeps it: the parameter, the new value, the door it is for, and the
 *  elements that must not change. `protectOk` is false when `protect` is not a list of ids. */
function requestOf(request) {
  const { name, value, target, protect = [] } = request ?? {};
  // A kept request that was refused for its `protect` stays refused when it is read again.
  const protectOk =
    request?.protectOk !== false && Array.isArray(protect) && protect.every((id) => typeof id === "string");
  return {
    name: String(name ?? ""),
    value: String(value ?? ""),
    target: String(target ?? ""),
    protect: protectOk ? [...protect] : [],
    protectOk,
  };
}

/** How many times each code (or, with none, severity) stands in a record's list of what to handle. */
function codeCounts(record) {
  const counts = new Map();
  for (const d of record.verdict.toHandle) {
    const key = d.code ?? d.severity;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return counts;
}

/** Half the 0.001 mm lattice: two jamb moves closer than this are the same move. */
const JAMB_TOLERANCE_MM = 0.0005;

/**
 * The two jambs of a door's drawn opening, read off its shape: the node
 * `compile(…, { annotate: true })` tags with the door's id as its primary shape. On a straight
 * host that is the cover rectangle, its corners in the order the door draws them: the first two on
 * one face of the wall, from the start jamb to the end jamb, the last two back on the other face,
 * so the start jamb is the edge from the fourth corner to the first and the end jamb the edge from
 * the second to the third. Returns the host direction (start jamb to end jamb, unit), and each
 * jamb's midpoint; null for any other shape: a door on a curved wall, whose cover is the cut's
 * annular sector (a path), or a cover whose two faces do not run the same way.
 */
function jambsOf(node) {
  if (node?.prim?.t !== "polygon" || node.prim.pts.length !== 4) return null;
  const [a, b, c, d] = node.prim.pts;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  if (!(len > 0)) return null;
  const dir = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  // The other face runs the same way, as long: a rectangle, not a sector or a twisted quad.
  if (Math.abs(c.x - d.x - (b.x - a.x)) > JAMB_TOLERANCE_MM || Math.abs(c.y - d.y - (b.y - a.y)) > JAMB_TOLERANCE_MM)
    return null;
  const mid = (p, q) => ({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
  return { dir, start: mid(d, a), end: mid(b, c) };
}

/** The door `id`'s `describe()` row, and the jambs of its drawn opening (`jambsOf`), or null for either. */
function doorFacts(source, id) {
  const row = describe(source).doors?.find((d) => d.id === id) ?? null;
  const node = compile(source, { annotate: true }).scene?.nodes.find((n) => n.elementId === id && n.elementPrimary);
  return { row, jambs: jambsOf(node) };
}

/**
 * Did the opening widen about where it stood? Measured along the host direction the original's
 * jambs give: the start jamb moves back by as much as the end jamb moves on, the host runs the same
 * way, and neither jamb moves across the wall.
 */
function widenedInPlace(before, after) {
  const { dir } = before;
  const along = (p) => p.x * dir.x + p.y * dir.y;
  const across = (p) => p.x * -dir.y + p.y * dir.x;
  const sameWay =
    Math.abs(after.dir.x - dir.x) <= JAMB_TOLERANCE_MM && Math.abs(after.dir.y - dir.y) <= JAMB_TOLERANCE_MM;
  const startBack = along(before.start) - along(after.start);
  const endOn = along(after.end) - along(before.end);
  return (
    sameWay &&
    Math.abs(startBack - endOn) <= JAMB_TOLERANCE_MM &&
    Math.abs(across(after.start) - across(before.start)) <= JAMB_TOLERANCE_MM &&
    Math.abs(across(after.end) - across(before.end)) <= JAMB_TOLERANCE_MM
  );
}

/**
 * The keeps broken in both drafts whose residuals moved: `describe()`'s `keeps` rows, paired by
 * their text, storey and order among rows with that text and storey (as `impact()` pairs them), each
 * row's `residuals` compared whole (`describe()` gives them for a keep of three or more targets; a
 * two-target keep has one residual, which `impact()` already compares). A keep on one side only is
 * `impact()`'s `added` or `removed`. A broken keep that names the target but whose residuals do not
 * move is not refused: the edit leaves it exactly as far off as it was.
 */
function stillBroken(source, candidate) {
  const rowsOf = (src) => {
    const seen = new Map();
    const out = new Map();
    for (const k of describe(src).keeps ?? []) {
      const at = JSON.stringify([k.keep, k.level ?? null]);
      const n = (seen.get(at) ?? 0) + 1;
      seen.set(at, n);
      out.set(JSON.stringify([k.keep, k.level ?? null, n]), k);
    }
    return out;
  };
  const before = rowsOf(source);
  const after = rowsOf(candidate);
  const out = [];
  for (const [key, was] of before) {
    const now = after.get(key);
    if (!now || was.holds !== false || now.holds !== false) continue;
    if (JSON.stringify(was.residuals ?? null) === JSON.stringify(now.residuals ?? null)) continue;
    const [keep, level, occurrence] = JSON.parse(key);
    out.push({
      keep,
      grade: was.grade === now.grade ? now.grade : { before: was.grade, after: now.grade },
      level,
      occurrence,
      before: structuredClone(was.residuals ?? null),
      after: structuredClone(now.residuals ?? null),
    });
  }
  return out;
}

/** The fields of two `describe()` rows of one door that differ, `width` aside. */
function otherFields(before, after) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((k) => k !== "width");
  return keys.filter((k) => JSON.stringify(before[k]) !== JSON.stringify(after[k]));
}

/**
 * Where in `original` the one replacement that turns it into `candidate` stands, given the text it
 * removed and the text it put in (as `applyLetOverride()` reports them; it returns no offset). The
 * two texts' common start and common end bound a window, and only the placements of the removed
 * text that this window allows are tried, each checked against both whole texts. Returns the start
 * offsets that fit: one, unless the texts repeat around the change.
 */
function placements(original, candidate, before, after) {
  let p = 0;
  const shorter = Math.min(original.length, candidate.length);
  while (p < shorter && original.charCodeAt(p) === candidate.charCodeAt(p)) p++;
  let s = 0;
  while (
    s < shorter - p &&
    original.charCodeAt(original.length - 1 - s) === candidate.charCodeAt(candidate.length - 1 - s)
  )
    s++;
  const found = [];
  const lo = Math.max(0, original.length - s - before.length);
  const hi = Math.min(p, original.length - before.length);
  for (let start = lo; start <= hi; start++) {
    if (
      original.startsWith(before, start) &&
      candidate.startsWith(after, start) &&
      original.slice(0, start) === candidate.slice(0, start) &&
      original.slice(start + before.length) === candidate.slice(start + after.length)
    )
      found.push(start);
  }
  return found;
}

/**
 * Preview one change: the parameter `request.name` set to `request.value`, meant for the element
 * `request.target`, with `request.protect` held still. Pure: reads `source`, writes nothing.
 *
 * The preview keeps the original verbatim, the candidate, where the change stands, the impact
 * report as returned, a drawing record of each side (`runRevision()` from `host.mjs`), and every
 * reason it cannot be confirmed. `confirmable` is true only when that list is empty. With a
 * candidate, `diagnostics` is `diagnosticList()`'s list (`changes.mjs`) over the same impact
 * report; `opts.checks` gives each draft's check, as that function takes it.
 */
export function previewEdit(source, request, opts = {}) {
  const req = requestOf(request);
  const blocked = [];
  const block = (reason, extra = {}) => blocked.push({ reason, ...extra });
  const original = { ...runRevision(1, source), pages: compile(source).pages?.length ?? 1 };
  const preview = {
    request: req,
    original: source,
    candidate: null,
    change: null,
    impact: null,
    drawings: { original, candidate: null },
    diagnostics: null,
    blocked,
    confirmable: false,
  };
  if (!original.verdict.canDisplay) block("original-cannot-draw");
  if (original.pages > 1) block("multi-storey", { levels: original.pages });
  if (req.target === "") block("request", { field: "target" });
  if (!req.protectOk) block("request", { field: "protect" });
  if (req.protect.includes(req.target)) block("request", { field: "target" });

  const override = applyLetOverride(source, req.name, req.value);
  if (!override.ok) {
    block("not-a-parameter", { diagnostics: structuredClone(override.diagnostics) });
    return preview;
  }
  if (override.source === source) {
    // Same text in, same text out: nothing to preview, nothing to write.
    block("no-change");
    return preview;
  }
  preview.candidate = override.source;
  const at = placements(source, override.source, override.before, override.after);
  preview.change = {
    name: override.name,
    before: override.before,
    after: override.after,
    span: at.length === 1 ? { start: at[0], end: at[0] + override.before.length } : null,
  };
  // The replaced text and the new text are a number and nothing else: one place, no blank or
  // comment in either (the override's own check lets a comment through, since the lexer drops
  // it), and the override takes the old text back as a numeric literal, giving the original.
  const back = applyLetOverride(override.source, req.name, override.before);
  const trivia = /[\s#]/;
  if (
    at.length !== 1 ||
    trivia.test(override.before) ||
    trivia.test(override.after) ||
    !back.ok ||
    back.source !== source
  )
    block("not-only-the-number");

  const candidate = runRevision(2, override.source);
  preview.drawings.candidate = candidate;
  if (!candidate.verdict.canDisplay)
    block("candidate-cannot-draw", {
      diagnostics: candidate.compile.diagnostics.filter((d) => d.severity === "error"),
    });

  if (original.verdict.canDisplay && candidate.verdict.canDisplay) {
    const was = codeCounts(original);
    const added = [...codeCounts(candidate)].filter(([code, n]) => n > (was.get(code) ?? 0)).map(([code]) => code);
    if (added.length > 0) block("new-findings", { codes: added });
  }

  const report = impact(source, override.source, { lock: req.protect });
  preview.impact = report;
  if (report.diagnostics.broke.length > 0)
    block("new-diagnostics", { diagnostics: structuredClone(report.diagnostics.broke) });
  if (report.keeps) {
    if (report.keeps.broke.length > 0) block("keep-broken", { keeps: structuredClone(report.keeps.broke) });
    const touched = report.keeps.held.filter(
      (k) => k.changed.includes(req.target) || k.residual_mm.before !== k.residual_mm.after,
    );
    if (touched.length > 0) block("keep-touched", { keeps: structuredClone(touched) });
    const appear = [...report.keeps.added, ...report.keeps.removed];
    if (appear.length > 0) block("keep-added-or-removed", { keeps: structuredClone(appear) });
    // Broken before and after: impact() counts it unchanged unless its largest residual moved.
    if (report.ok) {
      const worse = stillBroken(source, override.source);
      if (worse.length > 0) block("keep-still-broken", { keeps: worse });
    }
  }
  if (!report.ok) {
    if (original.verdict.canDisplay && candidate.verdict.canDisplay) block("scope-unproven", { ok: false });
  } else {
    const mine = report.changed.find((c) => c.id === req.target);
    const reads = mine?.root === "let" && mine.why.some((w) => w.via === "param" && w.name === req.name);
    if (!reads) block("target-unchanged");
    else if (mine.kind !== "door" || mine.change !== "resized")
      block("not-a-door-width", { kind: mine.kind, change: mine.change });
    else {
      const was = doorFacts(source, req.target);
      const now = doorFacts(override.source, req.target);
      const fields = was.row && now.row ? otherFields(was.row, now.row) : ["row"];
      if (fields.length > 0) block("not-a-door-width", { kind: mine.kind, change: mine.change, fields });
      if (!was.jambs || !now.jambs) block("door-shape-unread", { ids: [req.target] });
      else if (!widenedInPlace(was.jambs, now.jambs)) block("door-moved", { ids: [req.target] });
    }
    const lowest = report.coverage?.elements?.after?.[0] ?? null;
    const others = [
      ...report.changed.filter((c) => c !== mine).map((c) => c.id ?? c.name),
      // Two storeys can use one id, so a room above the lowest is named with its storey.
      ...netAreaRows(report).map((r) => `${r.id ?? r.name}${r.level === lowest ? "" : ` on storey ${r.level}`}`),
    ];
    if (others.length > 0) block("also-changes", { ids: others });
    const lock = report.lock;
    if (lock.violations.length > 0) block("protected-changed", { ids: lock.violations.map((v) => v.id) });
    if (lock.refused.length > 0 || !lock.checked) block("protected-unchecked", { ids: lock.refused.map((r) => r.id) });
    const unread = report.unknown ?? [];
    if (report.held.length > 0 || unread.length > 0 || report.contacts_truncated || report.contacts_omitted)
      block("scope-unproven", { ids: [...report.held, ...unread].map((h) => h.id ?? h.name) });
  }
  // Nothing blocked so far: one storey, and one door that widened in place is all that changed.
  const widthOnly = blocked.length === 0;
  const list = diagnosticList(source, override.source, { impact: report, checks: opts.checks, widthOnly });
  preview.diagnostics = list;
  if (!list.compared) block("diagnostics-not-compared", { notes: [...new Set(list.notes.map((n) => n.kind))] });
  if (list.notes.some((n) => n.kind === "coverage-changed")) block("coverage-changed");
  // `impact()` compares rooms, walls and elements. A grid axis, the site boundary, a demolished wall or
  // a condition that reads the parameter too has no row there, and a door that also moves or changes
  // height is only `resized`. So the plan's text must read the name once, in the target's width.
  if (blocked.length === 0) {
    const reads = readsOf(compile(source).ast, req.name, req.target);
    if (reads.all !== 1 || reads.width !== 1) block("scope-unproven", { reads: reads.all });
  }
  preview.confirmable = blocked.length === 0;
  return preview;
}

/**
 * How often the parsed plan reads `name`: anywhere, and inside the width of the door `target`.
 * Exported for the tests, which hold the count on plans another check refuses first.
 */
export function readsOf(ast, name, target) {
  const reads = { all: 0, width: 0 };
  const seen = new Set();
  const walk = (node, inWidth) => {
    if (node === null || typeof node !== "object" || seen.has(node)) return;
    seen.add(node);
    // The plan keeps its components, and what each can see, in Maps, which have no entries of their own.
    if (node instanceof Map) {
      for (const value of node.values()) walk(value, false);
      return;
    }
    if (node.t === "ref" && node.name === name) {
      reads.all++;
      if (inWidth) reads.width++;
    }
    const door = node.kind === "door" && node.id === target;
    for (const [key, value] of Object.entries(node)) walk(value, inWidth || (door && key === "width"));
  };
  walk(ast, false);
  return reads;
}

/**
 * One side of a preview, as the editor shows it: `original` is what the document holds, and
 * `candidate` what it would hold. Switching sides reads the preview and writes nothing.
 */
export function viewPreview(preview, side) {
  const record = side === "candidate" ? preview.drawings.candidate : preview.drawings.original;
  const source = side === "candidate" ? preview.candidate : preview.original;
  return {
    side: side === "candidate" ? "candidate" : "original",
    source,
    state: record ? record.verdict.state : null,
    svg: record?.drawing.svg ?? null,
    written: side !== "candidate",
  };
}

/**
 * Confirm `preview` into `store` (`{ read(): string, write(text): void }`). The document is read
 * again first: anything but the previewed original, byte for byte, is `stale`, and the later text
 * stays. A preview with a reason against it confirms nothing, under its first reason. The preview
 * is then rebuilt from that text, so a preview edited or forged after the fact confirms nothing.
 * Writes once, or not at all.
 */
export function confirmEdit(store, preview, opts = {}) {
  const refuse = (reason, extra = {}) => ({ ok: false, written: false, reason, ...extra });
  // Anything but a preview this host made (null, or a forged object missing its parts) is no preview.
  if (
    preview === null ||
    typeof preview !== "object" ||
    typeof preview.original !== "string" ||
    typeof preview.confirmable !== "boolean" ||
    !Array.isArray(preview.blocked) ||
    preview.request === null ||
    typeof preview.request !== "object"
  )
    return refuse("nothing-to-confirm");
  const now = store.read();
  if (now !== preview.original) return refuse("stale");
  if (!preview.confirmable) return refuse(preview.blocked[0]?.reason ?? "request", { blocked: preview.blocked });
  const again = previewEdit(now, preview.request, opts);
  if (!again.confirmable) return refuse(again.blocked[0].reason, { blocked: again.blocked });
  if (again.candidate !== preview.candidate) return refuse("stale");
  store.write(again.candidate);
  return { ok: true, written: true, original: now, candidate: again.candidate, change: again.change };
}

/**
 * Put back what a confirm replaced. Only when the document still holds exactly what was written;
 * otherwise `stale`, nothing is written, and `commit.original` is still there to copy out.
 */
export function revertEdit(store, commit) {
  if (typeof commit?.original !== "string" || typeof commit?.candidate !== "string")
    return { ok: false, written: false, reason: "nothing-to-revert" };
  if (store.read() !== commit.candidate) return { ok: false, written: false, reason: "stale" };
  store.write(commit.original);
  return { ok: true, written: true };
}

/**
 * The editor's session over one document: preview, look at either side, cancel or confirm, and
 * revert the last confirm. Only `confirm()` and `revert()` write, each at most once per call.
 */
export function openEditor(store, opts = {}) {
  let pending = null;
  let last = null;
  return {
    preview(request) {
      pending = previewEdit(store.read(), request, opts);
      return pending;
    },
    view(side) {
      return pending ? viewPreview(pending, side) : null;
    },
    cancel() {
      pending = null;
    },
    confirm() {
      if (!pending) return { ok: false, written: false, reason: "nothing-to-confirm" };
      const done = confirmEdit(store, pending, opts);
      pending = null;
      // A private copy: the host may change the object it is handed; revert reads only this.
      if (done.written) last = Object.freeze({ original: done.original, candidate: done.candidate });
      return done;
    },
    revert() {
      if (!last) return { ok: false, written: false, reason: "nothing-to-revert" };
      const done = revertEdit(store, last);
      // Refused: the document moved on. The original is handed back to copy out, not written.
      if (!done.written) return { ...done, original: last.original };
      last = null;
      return done;
    },
  };
}

/** One line for a preview: the change, what it reaches, and whether it can be confirmed. */
export function presentPreview(preview) {
  const { request: req, change, impact: report, blocked } = preview;
  const parts = [`${req.name}=${req.value} for ${req.target}`];
  // A replaced text that is more than a number is quoted, so its blanks and comment show.
  const text = (t) => (/[\s#]/.test(t) ? JSON.stringify(t) : t);
  if (change)
    parts.push(
      `${text(change.before)} → ${text(change.after)} at ${change.span ? `${change.span.start}-${change.span.end}` : "?"}`,
    );
  if (report?.ok && report.changed.length > 0)
    parts.push(`changes ${report.changed.map((c) => `${c.id ?? c.name} (${c.detail})`).join(", ")}`);
  const nets = report?.ok ? netAreaRows(report) : [];
  if (nets.length > 0) parts.push(`net area of ${netAreasText(nets)}`);
  if (report?.lock?.checked && report.lock.locked.length > 0) {
    const moved = new Set([...report.lock.violations, ...report.lock.refused].map((v) => v.id));
    const still = report.lock.locked.filter((id) => !moved.has(id));
    if (still.length > 0) parts.push(`keeps ${still.join(", ")}`);
  }
  if (blocked.length === 0) parts.push("can confirm");
  else
    parts.push(
      `${blocked.some((b) => b.reason === "multi-storey" || b.reason === "original-cannot-draw") ? "view only" : "blocked"}: ${blocked
        .map((b) => {
          const what =
            b.ids ??
            b.codes ??
            b.diagnostics?.map((d) => d.code) ??
            b.keeps?.map((k) => `keep ${k.keep}`) ??
            b.notes ??
            (b.field ? [b.field] : b.kind ? [`${b.kind} ${b.change}`] : undefined);
          return what && what.length > 0 ? `${b.reason} ${what.join(", ")}` : b.reason;
        })
        .join("; ")}`,
    );
  return parts.join(" · ");
}

/** The command: `args` are its arguments, `out`/`err` write text; returns the exit code. */
export function main(args, out, err) {
  let set;
  let target;
  let protect = [];
  let list = false;
  const files = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--set") set = args[++i];
    else if (args[i] === "--target") target = args[++i];
    else if (args[i] === "--protect") protect = (args[++i] ?? "").split(",").filter(Boolean);
    else if (args[i] === "--list") list = true;
    else files.push(args[i]);
  }
  const eq = set?.indexOf("=") ?? -1;
  if (eq < 1 || !target || files.length === 0) {
    err("usage: node edit.mjs --set NAME=VALUE --target ID [--protect ID,ID…] [--list] <plan.arch> [plan2.arch …]\n");
    return 2;
  }
  const request = { name: set.slice(0, eq), value: set.slice(eq + 1), target, protect };
  let all = true;
  for (const file of files) {
    const preview = previewEdit(readFileSync(file, "utf8"), request);
    all &&= preview.confirmable;
    out(`${basename(file)} · ${presentPreview(preview)}\n`);
    if (list && preview.diagnostics) for (const line of presentDiagnostics(preview.diagnostics)) out(`  ${line}\n`);
  }
  return all ? 0 : 1;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = main(
    process.argv.slice(2),
    (t) => process.stdout.write(t),
    (t) => process.stderr.write(t),
  );
}
