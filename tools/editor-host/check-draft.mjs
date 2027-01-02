// Check one changed plan against the plan it started from, what must stay true, and the one change
// that was allowed. Four files in, one answer out. It only reads: no file is written, here or there.
//
//   node check-draft.mjs --current current.arch --draft draft.arch \
//     --constraints constraints.json --grant grant.json
//
// stdout is one JSON object and stderr the same answer in words. Exit 0: accepted. 2: refused, the
// draft was checked and does not pass. 3: not run, so nothing is known about the draft. Any other
// status, or none, also means it did not run.
//
// Copy this file with wall-check.mjs, changes.mjs and digest.mjs. They need the npm package
// @chanmeng666/archlang and nothing else.
import { createHash } from "node:crypto";
import { readFileSync, statSync } from "node:fs";
import { isDeepStrictEqual as same, parseArgs } from "node:util";

const FILES = ["current", "draft", "constraints", "grant"];
const EXIT = { accepted: 0, refused: 2, "not-run": 3 };
/** Counts, never time. */
const LIMITS = { bytes: 262144, shown: 200, changed: 12, warnings: 5, diffLines: 12, diffCells: 1e6 };
const USAGE = `usage: node check-draft.mjs ${FILES.map((name) => `--${name} <file>`).join(" ")}`;

/** Nothing was decided about the draft. `code` is for a program and `message` for a person. */
class NotRun extends Error {
  constructor(code, message) {
    super(message);
    this.code = code;
  }
}
const stop = (code, message) => {
  throw new NotRun(code, message);
};

const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
const isText = (v) => typeof v === "string" && v !== "";
/** A name from a file, as it may be printed. */
const quote = (v) => JSON.stringify(v) ?? "nothing";

// ---- The four files -------------------------------------------------------------------------

function readArgs(args) {
  let values;
  try {
    const options = Object.fromEntries(FILES.map((name) => [name, { type: "string", multiple: true }]));
    ({ values } = parseArgs({ args, options }));
  } catch (error) {
    stop("usage", `${error.message}\n${USAGE}`);
  }
  for (const name of FILES)
    if (values[name]?.length !== 1 || !values[name][0]) stop("usage", `--${name} is needed once\n${USAGE}`);
  return Object.fromEntries(FILES.map((name) => [name, values[name][0]]));
}

/** One file, read once, with the SHA-256 of its bytes (what `sha256sum` prints). */
function load(name, path) {
  let bytes;
  try {
    const info = statSync(path);
    if (!info.isFile()) stop("unreadable-file", `--${name} ${quote(path)} is not a file`);
    if (info.size > LIMITS.bytes) stop("too-large", `--${name} is over ${LIMITS.bytes} bytes`);
    bytes = readFileSync(path);
  } catch (error) {
    if (error instanceof NotRun) throw error;
    stop("unreadable-file", `--${name} ${quote(path)} cannot be read (${error.code ?? error.message})`);
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    stop("unreadable-file", `--${name} ${quote(path)} is not UTF-8 text`);
  }
  return { file: path, sha256: createHash("sha256").update(bytes).digest("hex"), text };
}

function json(name, { text }) {
  try {
    return JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (error) {
    return stop(`bad-${name}`, `--${name} is not JSON: ${error.message}`);
  }
}

/** Every field is needed and no other is taken, so a misspelt one cannot quietly switch a check off. */
function fields(code, where, value, checks) {
  if (!isRecord(value)) stop(code, `${where} must be an object`);
  const extra = Object.keys(value).find((key) => !Object.hasOwn(checks, key));
  if (extra !== undefined) stop(code, `${where} has an unknown field ${quote(extra)}`);
  for (const [key, [ok, wanted]] of Object.entries(checks))
    if (!Object.hasOwn(value, key) || !ok(value[key])) stop(code, `${where}.${key} must be ${wanted}`);
}

/** The two JSON files as the record wall-check.mjs works from. */
function settings(constraints, grant, { changeOk, lengthOf, LIMITS: most }) {
  const code = "bad-constraints";
  const rooms = (least, size) => (v) =>
    Array.isArray(v) && v.length >= least && v.length <= size && v.every(isText) && new Set(v).size === v.length;
  fields(code, "constraints", constraints, {
    wall: [isRecord, "an object"],
    openings: [isRecord, "an object with one row for each door, window and opening"],
    entrance: [(v) => v === null || isText(v), "the id of the way in, or null"],
  });
  const { wall, openings, entrance } = constraints;
  fields(code, "constraints.wall", wall, {
    between: [rooms(2, 2), "the two rooms the wall separates"],
    axis: [(v) => v === "x" || v === "y", '"x" or "y", the direction the wall moves in'],
    parameter: [isText, "the name of the `let` that places the wall"],
    sense: [(v) => v === 1 || v === -1, "1, or -1 when a larger number moves the wall towards 0"],
  });
  const rows = Object.entries(openings);
  if (rows.length > most.openings) stop(code, `constraints.openings has ${rows.length} rows, over ${most.openings}`);
  const widths = new Map();
  for (const [id, row] of rows) {
    fields(code, `constraints.openings[${quote(id)}]`, row, {
      rooms: [rooms(1, 2), 'the one or two rooms it serves, "exterior" for outside'],
      width: [(v) => typeof v === "number" || isText(v), 'its width in mm, or a length such as "3ft"'],
      stays: [(v) => typeof v === "boolean", "true when it may not move, false when it may"],
    });
    const width = lengthOf(row.width);
    if (!(width > 0)) stop(code, `constraints.openings[${quote(id)}].width is not a length: ${quote(row.width)}`);
    widths.set(id, width);
  }
  if (entrance !== null && !Object.hasOwn(openings, entrance))
    stop(code, `constraints.entrance ${quote(entrance)} has no row in constraints.openings`);
  if (entrance !== null && !openings[entrance].rooms.includes("exterior"))
    stop(code, `constraints.entrance ${quote(entrance)} does not lead to "exterior" in constraints.openings`);

  fields("bad-grant", "grant", grant, {
    current: [
      (v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v),
      "the SHA-256 of the current file, 64 hex digits",
    ],
    change: [changeOk, '{ "to": <length> }, or { "edits": [{ "old", "new" }] }, or both'],
  });
  const order = {
    move: wall,
    keep: rows.filter(([, row]) => row.stays).map(([id]) => id),
    spaces: Object.fromEntries(rows.map(([id, row]) => [id, row.rooms])),
    entrance,
    accept: grant.change,
  };
  return { order, widths };
}

// ---- What the draft does --------------------------------------------------------------------

/** Why the current plan could not serve as the starting point. */
function notStarted({ reason, message }, { move }, firstError) {
  const { code, field } = reason;
  if (message) return stop(code, message);
  if (field === "parent.plan")
    return stop("current-not-readable", firstError?.message ?? "the current plan has several storeys, or none");
  if (field === "parent.wall")
    return stop(
      "current-not-readable",
      `no single straight wall found between ${move.between.map(quote).join(" and ")}`,
    );
  if (field === "move.parameter")
    return stop("current-not-readable", `${quote(move.parameter)} is not one top-level \`let\` holding one length`);
  if (code === "requirement")
    return stop(
      "constraints-do-not-match",
      `the current plan does not meet constraints: ${field.replace("parent.", "")}`,
    );
  return stop(code, `${field} cannot be used`);
}

/** What an opening is, apart from where it stands: kind, width, swing, hinge, sill, head and so on. */
const featuresOf = (element) =>
  Object.fromEntries(
    Object.entries(element).filter(([key]) => !key.startsWith("_") && !["id", "at", "host", "span"].includes(key)),
  );

/** The first line on which two texts differ, with both lines. */
function firstDifference(wanted, found, { p }) {
  const line = (text) => {
    const end = text.indexOf("\n", p);
    return text.slice(text.lastIndexOf("\n", p - 1) + 1, end < 0 ? text.length : end + 1);
  };
  // Cut ahead of the change, so a long line still shows it.
  const from = Math.max(0, p - (wanted.lastIndexOf("\n", p - 1) + 1) - 60);
  return {
    line: wanted.slice(0, p).split("\n").length,
    granted: line(wanted).slice(from, from + LIMITS.shown),
    draft: line(found).slice(from, from + LIMITS.shown),
  };
}

/** The changed lines. Only what lies between the first and the last of them is compared, up to a limit. */
function sourceDiff(before, after, unifiedDiff) {
  if (before === after) return [];
  const [a, b] = [before.split("\n"), after.split("\n")];
  let p = 0;
  while (p < Math.min(a.length, b.length) && a[p] === b[p]) p++;
  let s = 0;
  while (s < Math.min(a.length, b.length) - p && a.at(-1 - s) === b.at(-1 - s)) s++;
  const middle = (lines) => lines.slice(p, lines.length - s);
  const start = `from line ${p + 1}:`;
  if (middle(a).length * middle(b).length > LIMITS.diffCells) return [start, "(too many changed lines to list)"];
  const text = (lines) =>
    middle(lines)
      .map((line) => `${line}\n`)
      .join("");
  const lines = unifiedDiff(text(a), text(b), "current", "draft", 0)
    .split("\n")
    .slice(2)
    .filter((line) => line && !line.startsWith("@@"));
  const more = lines.length - LIMITS.diffLines;
  return [start, ...lines.slice(0, LIMITS.diffLines), ...(more > 0 ? [`(${more} more lines)`] : [])];
}

/** One opening: what wall-check.mjs measured, and whether it is still the same door or window. */
function openingOf(row, before, after, width) {
  const [a, b] = [before.openings.get(row.id), after?.openings.get(row.id)];
  const differences = [];
  if (a && b) {
    const [was, now] = [featuresOf(a), featuresOf(b)];
    for (const key of new Set([...Object.keys(was), ...Object.keys(now)]))
      if (!same(was[key], now[key]))
        differences.push({ field: key, before: was[key] ?? null, after: now[key] ?? null });
  }
  return {
    id: row.id,
    kind: row.kind,
    stays: row.kept,
    before: row.before,
    after: row.after,
    position: row.kept ? row.centre : "free",
    rooms: row.spaces,
    ends: row.ends,
    features: a && b ? (differences.length ? "changed" : "holds") : after ? "changed" : "not checked",
    ...(width === undefined ? {} : { widthMm: { wanted: width, found: b?.width ?? null } }),
    differences,
  };
}

/** The draft's new warnings as the compiler and the check wrote them, for the first few. */
function newWarnings({ broke }) {
  const rows = broke.map((d) => ({ code: d.code, on: d.element ?? null, message: d.message }));
  return {
    warnings: rows.slice(0, LIMITS.warnings),
    ...(rows.length > LIMITS.warnings ? { warningsOmitted: rows.length - LIMITS.warnings } : {}),
  };
}

const ADVICE =
  "read it and decide for yourself whether to take the draft, or fix the old warning in the current plan first and grant the move again";

/**
 * Why the two plans' warnings could not be compared, one reason for each warning in doubt. This never
 * turns into a yes: a text that differs may be a warning that got worse.
 */
function incomparable({ notes, raw }, { diagnostics }, before, after, { NOTES, UNPAIRABLE_CAUSES }) {
  const named = (code, on) => `${code ?? "a warning"}${on.length ? ` on ${on.join(", ")}` : ""}`;
  // The texts of one warning on one side, without those the other side has word for word.
  const texts = (side, plan, { code, ids = [] }) => {
    const all = [...raw[side].compile, ...raw[side].check.diagnostics].filter((d) => d.code === code);
    const own = plan.ir.elements.filter((e) => ids.includes(e.id) && e.span).map((e) => e.span);
    const at = all.filter((d) => d.span && own.some((s) => s.start <= d.span.start && s.end >= d.span.end));
    return new Set((at.length ? at : all).map((d) => d.message));
  };
  const reasons = [];
  const seen = new Set();
  for (const note of notes) {
    if (note.kind === "fixed-or-skipped" || note.cause === "no-element") continue;
    // One warning on several copies gives a note for each copy, each draft and each cause.
    const { kind, code = null } = note;
    const alike = notes.filter((n) => n.kind === kind && (n.code ?? null) === code);
    const key = JSON.stringify(kind === "finding-changed" ? [kind, code, note.ids, note.level] : [kind, code]);
    if (seen.has(key)) continue;
    seen.add(key);
    if (kind === "finding-changed") {
      const on = note.ids ?? [];
      const [was, now] = [texts("original", before, note), texts("candidate", after, note)];
      const only = (a, b) => [...a].filter((text) => !b.has(text)).join(" / ");
      reasons.push({
        code: "warning-not-comparable",
        warning: code,
        on,
        message:
          `${named(code, on)} is an old warning whose words changed with the move, so it may have got worse. ` +
          "It cannot be compared by a program",
        before: only(was, now),
        after: only(now, was),
        advice: ADVICE,
      });
      continue;
    }
    const on = [...new Set(alike.flatMap((n) => n.ids ?? []))];
    const pair = (side, plan) => (code === null ? "" : [...texts(side, plan, { code })].join(" / "));
    reasons.push({
      code: "warning-not-comparable",
      warning: code,
      on,
      message:
        code !== null && kind === "unpairable"
          ? `${named(code, on)} cannot be tied to one object, because ${alike.some((n) => n.cause === "shared-statement") ? "one line of the plan draws several" : "the plan gives it more than once at one place"}`
          : `${code ? named(code, on) : "the warnings"} cannot be compared: ${UNPAIRABLE_CAUSES[note.cause] ?? NOTES[kind]}`,
      before: pair("original", before),
      after: pair("candidate", after),
      advice:
        code === null ? "run `npx archlang lint` on both plans, compare the warnings and decide for yourself" : ADVICE,
    });
  }
  const skips = notes.filter((n) => n.kind === "fixed-or-skipped");
  if (skips.length) {
    const rooms = [...new Set(skips.flatMap((n) => n.ids))];
    const causes = [...new Set(skips.map((n) => n.cause))].join(", ");
    for (const d of diagnostics.healed.filter((h) => h.channel === "lint"))
      reasons.push({
        code: "warning-not-comparable",
        warning: d.code,
        on: d.element ? [d.element] : [],
        message:
          `${named(d.code, d.element ? [d.element] : [])} is gone, but the check skipped something in ` +
          `${rooms.join(", ")} (${causes}), so it may be hidden rather than fixed`,
        before: d.message,
        after: "",
        advice: `${ADVICE}. Where the cause is no-uses, writing what the room is for (such as \`uses storage\`) also settles it`,
      });
  }
  const more = reasons.length - LIMITS.warnings;
  if (more > 0)
    reasons.splice(LIMITS.warnings, more, { code: "more-warnings", message: `and ${more} more like these` });
  return reasons;
}

/** Everything, once the files are read. Throws NotRun when there is no answer to give. */
function decide(files, core, tool) {
  const grant = json("grant", files.grant);
  const { order, widths } = settings(json("constraints", files.constraints), grant, tool);
  const { text: source, sha256 } = files.current;
  const draft = files.draft.text;
  if (sha256 !== grant.current)
    stop(
      "stale-current",
      `the grant is for ${grant.current.slice(0, 12)}…, the current file is ${sha256.slice(0, 12)}…`,
    );
  for (const name of ["current", "draft"])
    if (files[name].text.length > tool.LIMITS.source)
      stop("too-large", `--${name} is over ${tool.LIMITS.source} characters`);

  const { base, ...refused } = tool.start({ source, order: { ...order, parent: tool.digest(source) } });
  if (!base) notStarted(refused, order, core.compile(source).errors[0]);
  for (const [id, { width }] of base.plan.openings) {
    if (!widths.has(id)) stop("constraints-do-not-match", `constraints.openings has no row for ${quote(id)}`);
    const asked = widths.get(id);
    if (tool.near(width, asked)) continue;
    const { grid } = base.plan.ir;
    const rounded = grid > 0 && tool.near(width, Math.round(asked / grid) * grid);
    stop(
      "constraints-do-not-match",
      `${quote(id)} is ${width} mm wide in the current plan, not ${asked}` +
        (rounded ? `: its grid ${grid} rounds ${asked} to ${width}. Write ${width} in the constraints` : ""),
    );
  }
  const wanted = tool.apply(source, order.accept, order.move.parameter);
  if (wanted === null) stop("bad-grant", "the granted change cannot be made in the current file");

  // The draft itself is checked, never the text the grant would have made.
  const granted = draft === wanted;
  const whole = { edits: [{ old: source, new: draft }] };
  const { row, report, after, list } = tool.check(base, granted ? order.accept : whole, {
    target: order.accept.to,
    tryFixes: false,
  });
  const openings = row.openings.map((o) => openingOf(o, base.plan, after, widths.get(o.id)));
  const reasons = row.causes.map((cause) => ({
    code: cause.cause,
    message: cause.cause === "lock-changed" ? `${cause.opening}: ${cause.detail}` : tool.say(cause),
    ...(cause.cause === "new-warnings" ? newWarnings(report.diagnostics) : {}),
  }));
  const difference = granted ? null : firstDifference(wanted, draft, tool.editWindow(wanted, draft));
  if (difference)
    reasons.unshift({
      code: "outside-grant",
      message:
        `the draft is not the granted change. Line ${difference.line} should be ` +
        `${quote(difference.granted)} and is ${quote(difference.draft)}`,
    });
  for (const { id, differences } of openings)
    if (differences.length && !row.causes.some((c) => c.cause === "lock-changed" && c.opening === id))
      reasons.push({
        code: "opening-changed",
        message: `${id}: ${differences.map((d) => `${d.field} ${quote(d.before)} to ${quote(d.after)}`).join(", ")}`,
      });

  if (row.entrance === "changed")
    reasons.push({ code: "entrance", message: `${order.entrance} is no longer a way in from outside` });

  // "Not checked" alone is no refusal. Something has to be known to be wrong.
  const unknown = ["wall-not-found", "several-storeys"];
  const wrong = reasons.some((r) => !unknown.includes(r.code));
  const verdict = wrong ? "refused" : row.ready ? "accepted" : "not-run";
  if (verdict === "not-run") {
    const unread = (status) => status === "not checked";
    const missing = [
      ...row.locks.ids
        .filter((l) => unread(l.status))
        .map((l) => `whether ${l.id} stays (it needs an id= in the plan)`),
      ...openings.filter((o) => unread(o.rooms) || unread(o.ends)).map((o) => `the rooms or wall of ${o.id}`),
      ...(unread(row.wall) ? ["the wall"] : []),
      ...(unread(row.warnings.status) ? ["the warnings"] : []),
    ];
    reasons.unshift({ code: "not-all-checked", message: `not checked: ${missing.join(", ") || "the entrance"}` });
    if (list && !list.compared) reasons.push(...incomparable(list, report, base.plan, after, tool));
  }
  const listed = new Set(openings.map((o) => o.id));
  const others = report.changed?.filter((c) => !listed.has(c.id)) ?? [];
  return {
    verdict,
    reasons,
    checks: {
      text: granted ? "holds" : "changed",
      wall: { status: row.wall, requestedMm: row.requestedMm, landedMm: row.landedMm },
      locks: row.locks.status,
      entrance: row.entrance,
      warnings: row.warnings,
      keeps: row.keeps,
      openings,
      ...(row.openingsOmitted ? { openingsOmitted: row.openingsOmitted } : {}),
    },
    alsoChanged: others.slice(0, LIMITS.changed).map(({ name, kind, detail }) => ({ name, kind, detail })),
    ...(others.length > LIMITS.changed ? { alsoChangedOmitted: others.length - LIMITS.changed } : {}),
    diff: sourceDiff(source, draft, core.unifiedDiff),
  };
}

// ---- The answer -----------------------------------------------------------------------------

/** What was checked and holds, for an answer that could not check the rest. */
function holding({ text, wall, openings, entrance, warnings, keeps }) {
  const all = (key, id = () => true) => openings.filter(id).every((o) => o[key] === "holds");
  return [
    [text === "holds", "the agreed text"],
    [wall.status === "holds", "the wall"],
    [all("position", (o) => o.stays) && openings.some((o) => o.stays), "the openings that must stay"],
    [all("rooms") && all("ends"), "the rooms each opening serves"],
    [all("features"), "the width and kind of each opening"],
    [entrance === "holds", "the entrance"],
    [keeps.status === "holds", "any `keep` rules in the plan"],
    [warnings.status === "holds", "no new warnings"],
  ].flatMap(([ok, name]) => (ok ? [name] : []));
}

/** Long text is cut and says so. Control characters cannot reach a terminal. */
function tidy(value) {
  if (typeof value === "string") {
    const text = value.replace(/[^\P{Cc}\n]/gu, "?");
    return text.length > 2 * LIMITS.shown ? `${text.slice(0, 2 * LIMITS.shown)}… (${text.length} characters)` : text;
  }
  if (Array.isArray(value)) return value.map(tidy);
  if (!isRecord(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([key, v]) => [key, tidy(v)]));
}

const HEADLINES = {
  accepted: "ACCEPTED. The draft makes the allowed change and everything else checked still holds.",
  refused: "REFUSED. The draft was checked and does not pass. Keep the current plan.",
  "not-run": "NOT RUN. This says nothing about the draft. Keep the current plan.",
};
const PARTLY = "NOT RUN. Not everything could be checked, so this is not a yes. Keep the current plan for now.";
const point = (p) => (p ? `(${p.x}, ${p.y})` : null);

function words({ verdict, reasons, checks, alsoChanged = [], alsoChangedOmitted, diff = [] }) {
  const out = [verdict === "not-run" && checks ? PARTLY : HEADLINES[verdict]];
  for (const r of reasons) {
    out.push(`  because: ${r.message}`);
    for (const w of r.warnings ?? []) out.push(`    ${w.code}${w.on ? ` on ${w.on}` : ""}: ${w.message}`);
    if (r.warningsOmitted) out.push(`    and ${r.warningsOmitted} more`);
    if (r.before) out.push(`    before: ${r.before}`);
    if (r.after) out.push(`    now: ${r.after}`);
  }
  for (const advice of new Set(reasons.map((r) => r.advice).filter(Boolean))) out.push(`  what you can do: ${advice}.`);
  if (!checks) return out;
  if (verdict === "not-run") out.push(`  checked and holds: ${holding(checks).join(", ") || "nothing"}`);
  out.push("Changed text:", ...(diff.length ? diff : ["(none)"]).map((line) => `  ${line}`));
  const { wall, warnings } = checks;
  const unread = "not checked";
  out.push(
    "Measured, in mm:",
    `  wall: asked for ${wall.requestedMm}, ${wall.landedMm === null ? unread : `stands at ${wall.landedMm}`}`,
  );
  for (const o of checks.openings) {
    const at = [point(o.before) ?? "absent", point(o.after) ?? (o.rooms === unread ? unread : "gone")];
    const width = o.widthMm ? `; width ${o.widthMm.found ?? unread}, needs ${o.widthMm.wanted}` : "";
    out.push(
      `  ${o.id}: ${at[0] === at[1] ? `still at ${at[0]}` : at.join(" -> ")}; ` +
        `${o.stays ? `must stay: ${o.position}` : "may move"}; rooms: ${o.rooms}${width}`,
    );
  }
  for (const c of alsoChanged)
    out.push(`  also changed: ${c.detail.startsWith(c.name) ? "" : `${c.name} `}${c.detail}`);
  if (alsoChangedOmitted) out.push(`  and ${alsoChangedOmitted} more`);
  out.push(`  new warnings: ${warnings.new.join(", ") || (warnings.status === "holds" ? "none" : warnings.status)}`);
  return out;
}

async function run(args) {
  const files = {};
  const inputs = () =>
    Object.fromEntries(Object.entries(files).map(([name, { file, sha256 }]) => [name, { file, sha256 }]));
  try {
    const paths = readArgs(args);
    for (const name of FILES) files[name] = load(name, paths[name]);
    let parts;
    try {
      // Loaded here, so that a missing package is an answer too, not a crash.
      parts = await Promise.all(
        ["@chanmeng666/archlang", "./wall-check.mjs", "./changes.mjs", "./digest.mjs"].map((name) => import(name)),
      );
    } catch (error) {
      stop("tool-missing", `a part of this check does not load (npm install @chanmeng666/archlang): ${error.message}`);
    }
    const [core, check, changes, { digest }] = parts;
    const answer = decide(files, core, { ...check, ...changes, digest });
    if (load("current", paths.current).sha256 !== files.current.sha256)
      stop("stale-current", "the current file changed while the draft was being checked");
    return { ...answer, inputs: inputs() };
  } catch (error) {
    const code = error instanceof NotRun ? error.code : "internal";
    return { verdict: "not-run", reasons: [{ code, message: String(error.message) }], checks: null, inputs: inputs() };
  }
}

const { verdict, ...rest } = tidy(await run(process.argv.slice(2)));
const exit = EXIT[verdict];
process.stdout.write(`${JSON.stringify({ verdict, exit, ...rest }, null, 2)}\n`);
process.stderr.write(`${words({ verdict, ...rest }).join("\n")}\n`);
process.exitCode = exit;
