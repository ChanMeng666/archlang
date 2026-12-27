// One process hands a draft over. A second, with no history, measures it again and makes the next edit.
// Run with node handoff.mjs. The package goes through a pipe. Nothing is written.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { describe } from "@chanmeng666/archlang";
import { openGrant } from "./grant.mjs";
import { candidate, check, request, startingPlan } from "./shared-wall.mjs";

const FORMAT = "editor-host-handoff/1";
const MAX_TRIES = 23;
export const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

// What neither process looks at. A package that claims less is refused.
export const UNCHECKED = Object.freeze([
  "clear span along a named direction",
  "lint warnings other than a disconnected room",
  "furniture and how the rooms are used",
]);

/** The next edit: more living room, the study as agreed, and the wall moved as little as possible. */
export const nextTask = Object.freeze({
  limits: { ...request, living: { ...request.living, minMm: 3950 } },
  positions: { from: 3700, to: 4800, step: 50 },
  prefer: "least-move",
  takeover: false,
});

const files = ({ source, imports = {} }) => ({ source, imports });

/** Everything the second process needs, as text. It holds no permission: that is never handed over. */
export function pack({ original, parent, tool, kept = request, next = nextTask }) {
  const [a, b] = [files(original), files(parent)];
  return JSON.stringify({
    format: FORMAT,
    tool,
    units: "mm",
    storey: null,
    original: a,
    parent: b,
    request: kept,
    next,
    // The shared-wall check cannot read imports. A null says so, and the receiver stops on its own.
    reading: Object.keys({ ...a.imports, ...b.imports }).length ? null : check(a.source, b, kept).spans,
    unchecked: UNCHECKED,
  });
}

/**
 * What the host itself recorded, sent apart from the package. A package can agree with itself
 * and still hold the wrong draft, so the package is never the source of this.
 */
export function order({ original, parent, tool, kept = request, next = nextTask }) {
  const [a, b] = [files(original), files(parent)];
  return {
    tool,
    units: "mm",
    storey: null,
    original: digest(a.source),
    parent: digest(b.source),
    imports: digest([a.imports, b.imports]),
    request: digest(kept),
    next: digest(next),
  };
}

const PACKAGE = ["format", "tool", "units", "storey", "original", "parent", "request", "next", "reading", "unchecked"];
const ORDER = ["tool", "units", "storey", "original", "parent", "imports", "request", "next"];
const PERMIT = ["trial", "choose", "write", "tries", "expires", "now"];

// What a request and a task must hold. A null limit on both sides agrees with itself and limits nothing.
const isText = (value) => typeof value === "string";
const isLength = (value) => Number.isFinite(value) && value > 0;
const LIMITS = [
  ["living.minMm", isLength],
  ["living.measure", isText],
  ["study.minMm", isLength],
  ["study.measure", isText],
  ["fixed", (value) => Array.isArray(value) && value.every(isText)],
  ["connectingDoor", isText],
];
const CONTENTS = [
  ...["request", "next.limits"].flatMap((part) => LIMITS.map(([field, ok]) => [`${part}.${field}`, ok])),
  ...["from", "to", "step"].map((field) => [`next.positions.${field}`, Number.isFinite]),
];

/** Is this nested deeper than any package pack() makes? Read level by level, so the depth cannot stop it. */
function tooDeep(value) {
  let level = [value];
  for (let i = 0; i < 8 && level.length; i++)
    level = level.flatMap((item) => (item !== null && typeof item === "object" ? Object.values(item) : []));
  return level.length > 0;
}

function problem(given, sent, installed) {
  const unknown = (code, data) => ({ answer: "unknown", reason: { code, ...data } });
  const refuse = (code, data) => ({ answer: "refused", reason: { code, ...data } });
  for (const [from, value, fields] of [
    ["package", given, PACKAGE],
    ["host", sent, ORDER],
  ]) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return unknown("unreadable", { from });
    if (from === "package") {
      // Only this version promises the depth and fields below. An absent format is still a missing field.
      if (value.format !== undefined && value.format !== FORMAT) return refuse("wrong-format");
      if (tooDeep(value)) return unknown("unreadable", { from });
    }
    const missing = fields.find((field) => value[field] === undefined);
    if (missing) return unknown("missing", { from, field: missing });
    const extra = Object.keys(value).find((field) => !fields.includes(field));
    if (extra) return refuse("unexpected-field", { from, field: extra });
  }
  // A picture or a summary in place of the source is a gap. Nothing is rebuilt from it.
  for (const side of ["original", "parent"]) {
    const { source, imports, ...rest } = given[side] ?? {};
    if (typeof source !== "string") return unknown("missing", { from: "package", field: `${side}.source` });
    if (!imports) return unknown("missing", { from: "package", field: `${side}.imports` });
    const [extra] = Object.keys(rest);
    if (extra) return refuse("unexpected-field", { from: "package", field: `${side}.${extra}` });
  }
  for (const [field, ok] of CONTENTS) {
    const value = field.split(".").reduce((part, name) => part?.[name], given);
    if (!ok(value)) return unknown(value == null ? "missing" : "malformed", { from: "package", field });
  }
  if (given.tool !== sent.tool || installed !== sent.tool)
    return refuse("wrong-tool", { package: given.tool, host: sent.tool, installed });
  if (given.units !== sent.units) return refuse("wrong-units");
  if (given.storey !== sent.storey) return refuse("wrong-storey");
  if (digest(given.original.source) !== sent.original) return refuse("wrong-original");
  if (digest(given.parent.source) !== sent.parent) return refuse("wrong-parent");
  if (digest([given.original.imports, given.parent.imports]) !== sent.imports) return refuse("wrong-import");
  if (digest(given.request) !== sent.request) return refuse("wrong-request");
  if (digest(given.next) !== sent.next) return refuse("wrong-task");
  if (!same(given.unchecked, [...UNCHECKED])) return refuse("unchecked-list-changed");
  return null;
}

/** The new limits may ask for more than the kept request, never less or something else. */
function weaker(kept, next) {
  if (!same(kept.fixed, next.fixed) || kept.connectingDoor !== next.connectingDoor) return "fixed";
  return ["living", "study"].find(
    (room) => next[room].measure !== kept[room].measure || !(next[room].minMm >= kept[room].minMm),
  );
}

/**
 * Where the shared wall stands, in mm: the one upright line both floors have a stretch of.
 * `wall_x` itself may be written 3950, 395cm or 3.95m. Null when there is no such line, or two.
 */
function wallLine(source) {
  const sides = (id) => {
    const floor = describe(source).rooms.find((room) => room.id === id)?.floor_polygon ?? [];
    return floor.map((a, i) => [a, floor[(i + 1) % floor.length]]);
  };
  const study = sides("study");
  const lines = new Set();
  for (const [a, b] of sides("living")) {
    for (const [c, d] of study) {
      if ([b, c, d].some((point) => Math.abs(point.x - a.x) > 1e-6)) continue;
      const top = Math.max(Math.min(a.y, b.y), Math.min(c.y, d.y));
      const bottom = Math.min(Math.max(a.y, b.y), Math.max(c.y, d.y));
      if (bottom - top > 1e-6) lines.add(a.x);
    }
  }
  return lines.size === 1 ? [...lines][0] : null;
}

// Both are decimals: drop the float noise.
const moved = (from, to) => Math.round((to - from) * 1000) / 1000;

/** What is wrong with the permit itself. openGrant() judges the values. */
function badPermit(permit) {
  if (permit === null || typeof permit !== "object" || Array.isArray(permit)) return { code: "unreadable" };
  const extra = Object.keys(permit).find((field) => !PERMIT.includes(field));
  return extra ? { code: "unexpected-field", field: extra } : null;
}

/**
 * Read a package, measure its draft again and make the next edit. `sent` and `permit` come from this
 * process's own host. Without a permit the answer is a draft to look at, nothing more. The time
 * and expiry below stand in for that case alone: a permit that lacks either one allows nothing.
 */
export function receive(text, sent, { installed, permit = { expires: 1, now: 0 } } = {}) {
  const closed = (row) => ({ ...row, mayWrite: false });
  let given;
  try {
    given = JSON.parse(text);
  } catch {
    return closed({ answer: "unknown", reason: { code: "unreadable", from: "package" } });
  }
  const found = problem(given, sent, installed);
  if (found) return closed(found);

  const { original, parent, request: kept, next } = given;
  const recover = { original, parent };
  const stop = (answer, code, data = {}) => closed({ answer, reason: { code, ...data }, recover });
  const bad = badPermit(permit);
  if (bad) return stop("refused", bad.code, { from: "permit", ...bad });
  // Measuring is a trial, so the permit has to allow one before anything is read.
  const { now, ...rights } = permit;
  const looking = openGrant(original, { ...rights, choose: "never", write: false, limits: kept });
  const again = looking.decide(looking.grant, original, parent, now);
  if (!again.used) return stop(again.answer, again.reason.code);
  if (again.answer !== "try-only") return stop(again.answer, "parent-does-not-hold", { found: again.reason });
  for (const { source } of [original, parent]) {
    const facts = describe(source);
    if (facts.units !== given.units) return stop("refused", "wrong-units");
    // One storey with no number is all this host reads, so a package about level 2 stops here.
    if (given.storey !== null || facts.levels) return stop("refused", "wrong-storey");
  }
  const { spans } = again.difference;
  if (!same(spans, given.reading)) return stop("refused", "reading-differs", { package: given.reading, now: spans });

  const less = weaker(kept, next.limits);
  if (less) return stop("refused", "request-lowered", { field: less });
  const { from, to, step } = next.positions;
  const count = Math.floor((to - from) / step) + 1;
  if (!(step > 0) || !(count >= 1 && count <= MAX_TRIES)) return stop("refused", "positions");
  // The permit covers this search's positions. The parent and the chosen draft each
  // pass a separate grant check without spending a position.
  const { tries } = looking.grant.permissions;
  if (count > tries) return stop("refused", "tries-exhausted", { positions: count, tries });
  const prefer = next.prefer ?? null;
  if (prefer !== null && prefer !== "least-move") return stop("unknown", "unknown-preference", { prefer });
  const [first, last] = [wallLine(original.source), wallLine(parent.source)];
  if (first === null || last === null) return stop("unknown", "wall-not-measured");
  const options = [];
  for (let i = 0; i < count; i++) {
    let draft;
    try {
      draft = candidate(parent.source, from + i * step);
    } catch {
      return stop("refused", "positions");
    }
    const row = check(original.source, draft, next.limits);
    if (!row.qualifies) continue;
    const line = wallLine(draft.source);
    if (line === null) return stop("unknown", "wall-not-measured");
    options.push({ ...draft, spans: row.spans, fromParent: moved(last, line), fromOriginal: moved(first, line) });
  }
  if (!options.length) return stop("unknown", "none-of-these-positions", { positions: next.positions });
  let best = options;
  if (prefer === "least-move") {
    const least = Math.min(...options.map((o) => Math.abs(o.fromParent)));
    best = options.filter((o) => Math.abs(o.fromParent) === least);
  }
  const shown = { options, recover, unchecked: given.unchecked };
  if (best.length > 1)
    return closed({
      answer: next.takeover === true ? "person-decides" : "unknown",
      reason: prefer === null ? { code: "no-preference" } : { code: "tie", positions: best.map((o) => o.x) },
      ...shown,
    });

  // The new draft answers to this host's permit, under the new limits.
  const { grant, decide } = openGrant(original, { ...rights, limits: next.limits });
  const { answer, reason, mayWrite, draft } = decide(grant, original, { source: best[0].source }, now);
  if (answer === "refused" || answer === "unknown") return stop(answer, reason.code, reason);
  return { answer, reason, mayWrite, draft, change: best[0], ...shown };
}

/** The version of the package this process really loads. */
export function installedVersion() {
  const entry = import.meta.resolve("@chanmeng666/archlang");
  return JSON.parse(readFileSync(new URL("../package.json", entry), "utf8")).version;
}

/**
 * Start the second process: the package on a pipe, the order and the permit from the host, and
 * none of the host's own variables. A process that gives no answer is itself an answer.
 */
export function handTo(text, sent, permit, { execArgv = [] } = {}) {
  const job = JSON.stringify({ sent, permit });
  const child = spawnSync(process.execPath, [...execArgv, fileURLToPath(import.meta.url), job], {
    input: text,
    // Windows needs its own root to start Node. It adds a few more of its own, such as PATH and TEMP.
    env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
    encoding: "utf8",
    timeout: 60_000,
  });
  // A child that exits before reading the package can also give the writer EOF or EPIPE.
  // Report the exit consistently, whatever the pipe could hold.
  let found = child.status === null ? (child.error?.code ?? child.signal) : `exit ${child.status}`;
  if (child.status === 0) {
    try {
      const row = JSON.parse(child.stdout);
      if (typeof row?.answer === "string") return row;
    } catch {
      // Nothing, or not JSON: answered below.
    }
    found = child.stdout.trim() ? "unreadable output" : "no output";
  }
  return { answer: "unknown", reason: { code: "no-answer", found, stderr: child.stderr || "" }, mayWrite: false };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const installed = installedVersion();
  if (process.argv[2]) {
    const { sent, permit } = JSON.parse(process.argv[2]);
    process.stdout.write(JSON.stringify(receive(readFileSync(0, "utf8"), sent, { installed, permit })));
  } else {
    const original = { source: startingPlan() };
    const right = { original, parent: candidate(original.source, 3950), tool: installed };
    const other = { ...right, parent: candidate(original.source, 4000) };
    const permit = { choose: "auto", expires: 10, now: 1 };
    const { answer, change, mayWrite } = handTo(pack(right), order(right), permit);
    console.log(`right draft   ${answer}: x = ${change.x} mm`);
    console.log(
      `              ${change.fromParent} mm from the draft handed over, ${change.fromOriginal} mm from the first`,
    );
    console.log(
      `              living ${change.spans.living} mm, study ${change.spans.study} mm, may write: ${mayWrite}`,
    );
    const wrong = handTo(pack(other), order(right), permit);
    console.log(`other draft   ${wrong.answer} (${wrong.reason.code})`);
  }
}
