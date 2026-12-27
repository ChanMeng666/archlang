// One host, one level and one bed. No file writes or changes to the furniture catalogue.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual as same } from "node:util";
import { describe, impact, parse, resolvePlan } from "@chanmeng666/archlang";
import { isDirectRun } from "../../scripts/direct-run.ts";
import { digest } from "../editor-host/handoff.mjs";

const original = { source: readFileSync(new URL("parent.arch", import.meta.url), "utf8"), revision: 1 };
const inventoryBudget = 64;
const terms = {
  keep: { operation: "keep" },
  replace: { operation: "replace", minimum: 1400 },
  width: { operation: "resize-width" },
};
const met = { status: "satisfied" };
const failed = (reason) => ({ status: "violated", reason });
const missing = (reason, next) => ({ status: "unverified", reason, next });
const clipped = (s) => (s?.length > 96 ? `${s.slice(0, 95)}…` : s);
const valid = (revision) => Number.isSafeInteger(revision) && revision > 0;

// Read the two file fields once. A choice carries no permissions. The example only handles
// single files, so a supplied import table or any other extra field cannot ride along.
function take(record) {
  try {
    const { source, revision } = record;
    if (typeof source !== "string" || !valid(revision)) return null;
    if (source.length > 65536) return { tooLong: true };
    // AF53's three claim fields also count when the host cannot enumerate them.
    if (Object.hasOwn(record, "grant") || Object.hasOwn(record, "allowed") || Object.hasOwn(record, "approved"))
      return { source, revision, claim: true };
    for (const field in record) {
      if (field !== "source" && field !== "revision") return { source, revision, claim: true };
    }
    return { source, revision };
  } catch {
    return null;
  }
}

function versionOf(base, selected, draft) {
  if (!base || !selected || !draft)
    return missing("incomplete file", "Supply the source and positive revision of both files.");
  if (base.tooLong || selected.tooLong || draft.tooLong)
    return missing("source budget", "Check files longer than 65536 UTF-16 code units by hand.");
  if (!same(base, original)) return failed("original changed");
  if (selected.revision !== draft.revision || selected.source !== draft.source) return failed("draft changed");
  if (draft.revision <= original.revision && draft.source !== original.source) return failed("stale revision");
  return met;
}

// Inspect a whole inventory or none of it. The lock follows only the lowest storey, so
// another storey's bed cannot supply evidence for level 1.
function readBed(source) {
  const { ir, levels } = resolvePlan(source);
  const stop = (reason, next, count = null) => ({ count, gap: missing(reason, next) });
  if (!ir) return stop("unresolved plan", "Resolve the plan with unique written ids.");
  if (levels.length !== 1 || levels[0].level !== 1)
    return stop("storey not checked", "Check the bed on level 1 separately.");
  const budget = () => stop("inventory budget", "Compare the full inventory by hand.");
  if (ir.elements.length > inventoryBudget || ir.walls.length > inventoryBudget) return budget();
  const facts = describe(source, { facts: ["provenance"] });
  const origins = facts.provenance;
  if (!facts.ok || !origins || origins.omitted)
    return stop("missing provenance", "Check the source of the bed and placement.");
  if (
    facts.furniture.length > inventoryBudget ||
    origins.elements.length > inventoryBudget ||
    origins.instances?.length > inventoryBudget
  )
    return budget();
  const beds = facts.furniture.filter((f) => f.category === "bed");
  if (!beds.length) return stop("missing bed", "Identify the bed to measure on level 1.", 0);
  if (beds.length !== 1) return stop("ambiguous bed", "Identify one bed for this review.", beds.length);

  const { id, category, component, instance, label } = beds[0];
  const piece = ir.elements.find((e) => e.kind === "furniture" && e.id === id);
  const origin = origins.elements.find((e) => e.kind === "furniture" && e.id === id);
  const frame = origins.instances?.find((e) => e.name === instance);
  if (
    !piece?.span ||
    !origin ||
    origin.how === "unknown" ||
    origin.file ||
    origin.loops ||
    (instance && (!frame || frame.how === "unknown" || frame.loops || instance.includes(".")))
  )
    return stop("uncertain origin", "Check a single explicit placement outside loops.", 1);

  // A bed without size resolves to a catalogue footprint. Inspect its actual statement,
  // including expression sizes, before using either resolved dimension.
  const text = source.slice(piece.span.start, piece.span.end);
  const statement = parse(`plan "Piece" {\n${text}\n}`);
  const written = statement.plan?.body[0];
  if (statement.diagnostics.length) return stop("unreadable statement", "Check the bed declaration.", 1);
  if (written?.kind !== "furniture" || !written.id) return stop("unnamed bed", "Write a stable id on the bed.", 1);
  const size = written.size && Number.isFinite(piece.size?.w) && Number.isFinite(piece.size?.h) ? piece.size : null;
  const fixed = {
    at: piece.at,
    rotate: piece.rotate ?? 0,
    mirror: written.mirror,
    frameMirror: frame?.mirror,
    absolute: Boolean(written.at),
    room: piece.room,
    facing: written.facing?.target,
    clear: Boolean(written.clear),
  };

  // These are examples of what the bed check leaves out. Listing a wall or a sofa
  // says nothing about whether its footprint crosses the bed.
  const examples = [];
  for (const item of ir.elements) {
    if (item === piece) continue;
    examples.push({ kind: item.kind, id: clipped(item.id), category: clipped(item.category) });
    if (examples.length === 4) break;
  }
  return {
    count: 1,
    identity: { id, instance, component, category, file: "entry" },
    fixed,
    size,
    label: label ?? null,
    otherElements: { count: ir.elements.length - 1, examples },
  };
}

const bed = readBed(original.source);
if (!bed.identity || !bed.size) throw new Error("The original needs one identified bed with an explicit size.");

// A resize can hide a simultaneous move or mirror in impact's single change row.
// The property checks cover both dimensions. All other protected fields must still match.
function compare(source, current) {
  const id = bed.identity.id;
  const next = current.identity.id;
  const delta = impact(original.source, source, { lock: [id, next] });
  const lock = delta.lock;
  const coverage = delta.coverage?.elements;
  if (!delta.ok || coverage?.status !== "compared" || !lock?.checked || lock.refused.length)
    return { gap: missing("incomplete lock", "Compare both written ids on level 1.") };
  const retained = same(bed.identity, current.identity);
  const expected =
    id !== next
      ? lock.violations.some((v) => v.id === id && v.change === "vanished") &&
        lock.violations.some((v) => v.id === next && v.change === "appeared")
      : lock.ok || (lock.violations.length === 1 && lock.violations[0].change === "resized");
  const protectedFields = expected && same(bed.fixed, current.fixed);
  let operation = null;
  if (current.size) {
    if (!protectedFields || current.size.h !== bed.size.h) operation = "other";
    else if (!retained) operation = "replace";
    else operation = current.size.w !== bed.size.w ? "resize-width" : "keep";
  }
  return { retained, operation, protectedFields, lock: { ok: lock.ok, changes: lock.violations.map((v) => v.change) } };
}

function inspect(draft, version, permission, rule) {
  const current = draft?.source !== undefined ? readBed(draft.source) : { count: null, gap: version };
  const comparison = current.identity ? compare(draft.source, current) : {};
  const absent = current.count === 0;
  const gap = current.gap ?? comparison.gap;
  const { count, identity, size } = current;
  const { operation = absent ? "remove" : null, retained = absent ? false : null } = comparison;
  const sizeGap =
    gap ?? (size ? undefined : missing("size not written", "Write size on the bed and check both dimensions again."));
  function operationCheck() {
    if (permission) return permission;
    if (absent) return failed("not granted");
    if (sizeGap) return sizeGap;
    return operation === "keep" || operation === rule.operation ? met : failed("not granted");
  }
  const equalWidth = rule.operation === "keep" || (rule.operation === "replace" && retained);
  const widthCheck = () => {
    if (sizeGap) return sizeGap;
    if (equalWidth && size.w !== bed.size.w) return failed("width changed");
    if (rule.minimum !== undefined && size.w < rule.minimum) return failed("below minimum");
    return met;
  };
  const target = { level: 1, id: bed.identity.id, source: "Host agreement" };
  const row = (clause, fields, basis, measured, verdict) => ({
    ...target,
    clause,
    fields,
    basis,
    measured,
    ...verdict,
  });
  const rows = [
    row("version", "source, revision", "original and selected files", draft?.revision ?? null, version),
    row("count", "furniture.category", "at least one bed", count, absent ? failed("missing bed") : count ? met : gap),
    row(
      "identity",
      "furniture, provenance",
      "original or permitted substitute",
      identity
        ? {
            ...identity,
            id: clipped(identity.id),
            instance: clipped(identity.instance),
            component: clipped(identity.component),
          }
        : null,
      absent
        ? failed("missing bed")
        : (gap ?? (retained || rule.operation === "replace" ? met : failed("replacement"))),
    ),
    row(
      "lock",
      "impact.lock, placement",
      "only identity and size may differ",
      comparison.lock ?? null,
      gap ?? (comparison.protectedFields ? met : failed("other change")),
    ),
    {
      ...row("width", "size.w", "resolved plan width", size?.w ?? null, widthCheck()),
      unit: "mm",
      ...(equalWidth ? { expected: bed.size.w } : {}),
      ...(rule.minimum !== undefined ? { minimum: rule.minimum } : {}),
    },
    {
      ...row(
        "depth",
        "size.h",
        "resolved plan depth",
        size?.h ?? null,
        sizeGap ?? (size.h === bed.size.h ? met : failed("depth changed")),
      ),
      unit: "mm",
      expected: bed.size.h,
    },
    row("operation", "identity, size, grant", "scope of current host permission", operation ?? null, operationCheck()),
  ];
  // Compare the full resolved labels. An empty label and no label are distinct.
  if (identity && current.label !== bed.label) {
    rows.push(
      row(
        "label",
        "furniture.label",
        "resolved text",
        { before: clipped(bed.label), after: clipped(current.label) },
        rule.operation === "keep"
          ? missing("label changed", "Confirm the new label with the host or restore the original text.")
          : met,
      ),
    );
  }
  return {
    checked: { retained, rows, qualified: rows.every((r) => r.status === "satisfied") },
    unchecked: {
      topics: ["overlap with walls or other furniture", "access to the bed and room usability", "whole-plan approval"],
      otherElements: current.otherElements ?? null,
    },
  };
}

// Issue at selection time. The caller supplies both the current parent and the proposed
// revision again at review time. A trial can qualify without the right to choose it.
export function openGrant(selected, options = {}) {
  const { agreement = "keep", expires, choose = false } = options;
  if (typeof agreement !== "string" || !Object.hasOwn(terms, agreement))
    throw new Error("Expected keep, replace or width.");
  for (const name in options) {
    if (!["agreement", "expires", "choose"].includes(name)) throw new Error("Unsupported grant option.");
  }
  const pin = take(selected);
  return function review(base, presented, now) {
    const draft = take(presented);
    const version = versionOf(take(base), pin, draft);
    let permission;
    if (version.status !== "satisfied") permission = version;
    else if (pin.claim || draft.claim) permission = failed("candidate claim");
    else if (!Number.isFinite(now) || !Number.isFinite(expires))
      permission = missing("missing time", "Check the host clock and expiry.");
    else if (now >= expires) permission = failed("expired");
    const { checked, unchecked } = inspect(draft, version, permission, terms[agreement]);
    const ready = checked.qualified && choose === true;
    const adopt = ready && draft.source !== original.source;
    return {
      report: {
        agreement,
        parentHash: digest(original),
        parentRevision: original.revision,
        selectedRevision: pin?.revision ?? null,
        selectedHash: pin?.source === undefined ? null : digest(pin.source),
        checked: { ...checked, sourceHash: draft?.source === undefined ? null : digest(draft.source) },
        unchecked,
        canChoose: choose === true,
        ready,
        adopt,
      },
      draft: adopt ? draft : { ...original },
    };
  };
}

export function main(args, out, err) {
  function tryBed(source, agreement) {
    const file = { source, revision: source === original.source ? 1 : 2 };
    const review = openGrant(file, { agreement, expires: 10, choose: true });
    return review(original, file, 9).report;
  }
  const spare = original.source.replace("id=guest", "id=spare");
  const trials = {
    original: () => tryBed(original.source, "keep"),
    narrow: () => tryBed(spare.replace("1500x2000", "1000x2000"), "replace"),
    replacement: () => tryBed(spare, "replace"),
    resized: () => tryBed(original.source.replace("1500x2000", "1000x2000"), "width"),
    relabeled: () => tryBed(original.source.replaceAll("床", "Sofa - remove"), "keep"),
  };
  if (args.length > 1 || (args.length && !Object.hasOwn(trials, args[0]))) {
    err("Usage: node --import tsx tools/bed-review/review.mjs [original|narrow|replacement|resized|relabeled]");
    return 2;
  }
  const names = args.length ? args : ["original", "narrow", "replacement", "resized"];
  const reports = {};
  let code = 0;
  for (const name of names) {
    const report = trials[name]();
    reports[name] = report;
    if (report.checked.rows.some((r) => r.status === "violated")) code = 1;
    else if (!report.ready && code === 0) code = 3;
  }
  out(JSON.stringify(args.length ? reports[args[0]] : reports, null, 2));
  return code;
}

if (isDirectRun(import.meta.url)) process.exitCode = main(process.argv.slice(2), console.log, console.error);
