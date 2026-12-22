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
const digest = (value) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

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

function problem(given, sent, installed) {
  const unknown = (code, data) => ({ answer: "unknown", reason: { code, ...data } });
  const refuse = (code, data) => ({ answer: "refused", reason: { code, ...data } });
  for (const [from, value, fields] of [
    ["package", given, PACKAGE],
    ["host", sent, ORDER],
  ]) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return unknown("unreadable", { from });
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
  if (given.format !== FORMAT) return refuse("wrong-format");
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
 * Read a package, measure its draft again and make the next edit. `sent` and `permit` come from this
 * process's own host. Without a permit the answer is a draft to look at, nothing more.
 */
export function receive(text, sent, { installed, permit = {} } = {}) {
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
  const looking = openGrant(original, { limits: kept, expires: 1 });
  const again = looking.decide(looking.grant, original, parent, 0);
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
  const wallAt = (report, side) => Number(report.lets.find((row) => row.name === "wall_x")[side]);
  const { report } = again.difference;
  const [first, last] = [wallAt(report, "before"), wallAt(report, "after")];
  const options = [];
  for (let i = 0; i < count; i++) {
    const draft = candidate(parent.source, from + i * step);
    const row = check(original.source, draft, next.limits);
    if (row.qualifies)
      options.push({ ...draft, spans: row.spans, fromParent: draft.x - last, fromOriginal: draft.x - first });
  }
  if (!options.length) return stop("unknown", "none-of-these-positions", { positions: next.positions });
  let best = options;
  if (next.prefer === "least-move") {
    const least = Math.min(...options.map((o) => Math.abs(o.fromParent)));
    best = options.filter((o) => Math.abs(o.fromParent) === least);
  }
  const shown = { options, recover, unchecked: given.unchecked };
  if (best.length > 1)
    return closed({
      answer: next.takeover === true ? "person-decides" : "unknown",
      reason: { code: "no-preference" },
      ...shown,
    });

  // The new draft answers to this host's permit, under the new limits.
  const { choose, write, expires, now } = permit;
  const { grant, decide } = openGrant(original, { choose, write, expires: expires ?? 1, limits: next.limits });
  const { answer, reason, mayWrite, draft } = decide(grant, original, { source: best[0].source }, now ?? 0);
  return { answer, reason, mayWrite, draft, change: best[0], ...shown };
}

/** The version of the package this process really loads. */
export function installedVersion() {
  const entry = import.meta.resolve("@chanmeng666/archlang");
  return JSON.parse(readFileSync(new URL("../package.json", entry), "utf8")).version;
}

/** Start the second process: an empty environment, the package on a pipe, the order from the host. */
export function handTo(text, sent, permit) {
  const child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), JSON.stringify({ sent, permit })], {
    input: text,
    // Windows needs its own root to start Node. Nothing else crosses.
    env: process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {},
    encoding: "utf8",
    timeout: 60_000,
  });
  if (child.status !== 0) throw new Error(child.stderr || `The second process stopped: ${child.signal}`);
  return JSON.parse(child.stdout);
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
