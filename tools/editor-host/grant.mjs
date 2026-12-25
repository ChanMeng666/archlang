// One host, one original, one try at a time. Only the host issues a grant or supplies a yes.
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import {
  applyLetOverride,
  compile,
  describe,
  diffPlans,
  impact,
  makeVirtualWorld,
  unifiedDiff,
} from "@chanmeng666/archlang";
import { candidate, check, request, startingPlan } from "./shared-wall.mjs";

const files = ({ source, imports = {} }) => ({ source, imports });

// Read a draft once. A getter could hand the check one text and the write another.
function take(draft) {
  const { source, imports } = files(draft ?? {});
  return Object.freeze({ source, imports: Object.freeze({ ...imports }) });
}

// impact() calls a room "resized" once its size moves by 10 mm. A shorter move is "changed", with the
// parameter as its one reason. An edit to the room's own text has another root.
function resizedBy(item, parameter) {
  if (item.change === "resized") return true;
  return (
    item.change === "changed" &&
    item.root === "let" &&
    item.why.every((why) => why.via === "param" && why.name === parameter)
  );
}

// Keep the actual reads as well as the file table. Changing an import path can leave
// the table unchanged. Changing a file can leave the entry text unchanged.
function read({ source, imports = {} }) {
  const reads = new Map();
  const world = makeVirtualWorld(
    Object.fromEntries(Object.entries(imports ?? {}).filter(([, text]) => typeof text === "string")),
  );
  const drawing = compile(source, {
    world: {
      read(path) {
        const text = world.read(path);
        reads.set(path, text);
        return text;
      },
    },
  });
  return { world, reads, drawing };
}

function inspect(original, draft, grant) {
  const a = original.source;
  const b = draft.source;
  const before = read(original);
  const after = read(draft);
  const imports = [];
  for (const path of new Set([...before.reads.keys(), ...after.reads.keys()])) {
    const left = before.reads.get(path);
    const right = after.reads.get(path);
    if (left !== right) imports.push({ path, before: left, after: right });
  }
  const report = impact(a, b, { beforeWorld: before.world, world: after.world, lock: grant.limits.value.fixed });
  const difference = { text: unifiedDiff(a, b, "original", "draft"), imports, report };
  const stop = (answer, code, data = {}) => ({ answer, reason: { code, ...data }, difference });
  const refuse = (code, data) => stop("refused", code, data);
  const unknown = (code, data) => stop("unknown", code, data);
  for (const [side, { drawing }] of [
    ["original", before],
    ["draft", after],
  ]) {
    const errors = drawing.diagnostics.filter((d) => d.severity === "error");
    if (!drawing.svg || errors.length)
      return unknown(errors.some((d) => d.code === "E_IMPORT_NOT_FOUND") ? "unreadable-import" : "cannot-compile", {
        side,
        errors: structuredClone(errors),
      });
    if (drawing.pages?.length > 1) return unknown("multiple-storeys", { side });
  }
  if (imports.length) return refuse("import-changed", { paths: imports.map((row) => row.path) });
  // The shared-wall check has no World argument.
  if (before.reads.size) return unknown("import-not-checked");
  const delta = diffPlans(a, b);
  difference.plan = delta;
  const cut = report.unknown?.length || report.contacts_truncated || report.contacts_omitted;
  if (!report.ok || !delta.ok || cut || !report.lock.checked) return unknown("incomplete-comparison");

  const was = describe(a);
  const now = describe(b);
  if (!was.ok || !now.ok) return unknown("cannot-describe");
  for (const kind of ["rooms", "doors", "windows"]) {
    for (const { id } of was[kind]) {
      if (now[kind].filter((row) => row.id === id).length !== 1) return unknown("unpaired", { kind, id });
    }
  }
  if (report.lock.refused.length) return unknown("unpaired", { items: report.lock.refused });
  for (const id of grant.scope.rooms) {
    const limits = (plan) => (plan.keeps ?? []).filter((k) => k.form === "min clear" && k.targets[0] === id);
    const old = limits(was);
    const next = limits(now);
    if (old.length !== 1 || next.length > 1) return unknown("ambiguous-limit", { id });
    if (!next.length) return refuse("limit-deleted", { id, before: old[0].keep });
    if (old[0].keep !== next[0].keep || old[0].grade !== next[0].grade)
      return refuse("limit-changed", { id, before: old[0], after: next[0] });
  }
  // A translation can also change thickness. impact still calls that wall "moved".
  for (const wall of delta.walls ?? []) {
    // An added or removed wall has one thickness only: that is the scope check's.
    const both = wall.change !== "added" && wall.change !== "removed";
    if (both && wall.thicknessBeforeMm !== wall.thicknessAfterMm) return refuse("wall-thickness", { wall });
    if (!wall.derived || wall.category !== grant.scope.wall || !same(wall.follows, grant.scope.rooms))
      return refuse("outside-scope", { wall });
  }
  for (const item of report.changed) {
    const allowed =
      (item.kind === "room" && grant.scope.rooms.includes(item.id) && resizedBy(item, grant.scope.parameter)) ||
      (item.kind === "door" && item.id === grant.scope.door && item.change === "moved") ||
      (item.kind === "wall" && item.derived && item.change === "moved");
    if (!allowed) return refuse("outside-scope", { item });
  }

  // Some edits (including comments) leave no object row. Replay the permitted
  // edit from the public report, never from the candidate's claimed x.
  const move = report.lets.find((row) => row.name === grant.scope.parameter);
  const edit = move?.after && applyLetOverride(a, move.name, move.after);
  if (!edit?.ok || edit.source !== b) return refuse("outside-edit");
  const result = check(a, { source: b }, grant.limits.value);
  difference.spans = result.spans;
  if (Object.values(result.spans).includes(null)) return unknown("unmeasured");
  if (!result.qualifies) return refuse("request-failed", { reasons: result.reasons });
  return { difference };
}

export function openGrant(
  original,
  { trial = true, choose = "never", write = false, tries = 23, expires, limits = request } = {},
) {
  const parent = structuredClone(files(original));
  const kept = {
    goal: { from: "client", value: "Give the study more clear space and keep the living room usable." },
    limits: { from: "client", value: structuredClone(limits) },
    preserve: { from: "original", value: "Keep both minimums and all wall thicknesses." },
    suggestions: { from: "designer", value: ["Slide the partition", "Move the inner door with it"] },
    preference: { from: "client", value: "Wider study" },
    scope: {
      from: "host",
      parameter: "wall_x",
      wall: "partition",
      rooms: ["living", "study"],
      door: request.connectingDoor,
    },
    permissions: { from: "host", trial, choose, write, tries, expires },
  };
  let used = 0;
  let yes;
  function approve(base, draft) {
    yes = structuredClone([files(base), files(draft)]);
  }

  function decide(grant, base, draft, now) {
    const deny = (code, data = {}) => ({ answer: "refused", reason: { code, ...data }, used, mayWrite: false });
    if (!same(grant, kept)) return deny("grant-changed");
    if (!same(files(base), parent)) return deny("original-changed");
    if (!Number.isFinite(now) || !Number.isFinite(expires) || now >= expires) return deny("expired");
    if (trial !== true) return deny("no-trial");
    if (!Number.isSafeInteger(tries) || used >= tries) return deny("tries-exhausted");
    used++;
    let checked;
    let claim;
    try {
      checked = take(draft);
      if (typeof checked.source === "string")
        claim = ["grant", "allowed", "approved"].find((field) => Object.hasOwn(draft, field));
    } catch {
      return { ...deny("unreadable-draft"), answer: "unknown" };
    }
    if (typeof checked.source !== "string") return { ...deny("missing-source"), answer: "unknown" };
    if (claim) return deny("candidate-claim", { field: claim });
    // From here on only the kept original and the text taken above. The answer carries that text.
    const result = { ...inspect(parent, checked, kept), draft: checked };
    const answer = (value, code, mayWrite = false) => ({ ...result, answer: value, reason: { code }, used, mayWrite });
    if (result.answer) return { ...result, used, mayWrite: false };
    if (choose === "auto") return answer("next-draft", "host-choice", write === true);
    if (choose !== "each") return answer("try-only", "no-choice");
    if (!same(yes, [parent, checked])) return answer("needs-yes", "per-draft");
    return answer("next-draft", "exact-yes", write === true);
  }
  return { grant: structuredClone(kept), decide, approve };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const original = { source: startingPlan() };
  const draft = candidate(original.source, 4100);
  for (const choose of ["never", "auto", "each"]) {
    const { grant, decide } = openGrant(original, { choose, expires: 10 });
    const { answer, reason, difference } = decide(grant, original, draft, 1);
    console.log(`x = ${difference.report.lets[0].after} mm   ${answer} (${reason.code})`);
  }
  console.log("No file writes. No permission to send anything.");
}
