// A shared door type changes, and the host goes over the doors made from it. Run with node dependency.mjs.
// Events come from a list in this file. Nothing listens, waits or reports anywhere, and nothing is written.
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { compile, impact, lint, parse } from "@chanmeng666/archlang";
import { netAreaRows, netAreasText } from "./changes.mjs";
import { digest, installedVersion } from "./handoff.mjs";
import { combinedDiagnostics } from "./host.mjs";
import { cutFor, differences, openGrant, resolved } from "./shared-set.mjs";

const ENTRY = "flat.arch";
const DOORS = "lib/doors.arch";

/** A made-up flat: two bedroom doors of one shared type, a store door of another, and a file nobody imports. */
export function exampleFlat() {
  return {
    entry: ENTRY,
    files: {
      [ENTRY]: `plan "Three doors" {
  units mm
  import "${DOORS}": room_door, store_door
  wall exterior thickness 200 { (0,0) (9000,0) (9000,5200) (0,5200) close }
  wall partition thickness 100 { (0,1400) (9000,1400) }
  wall partition thickness 100 { (3000,1400) (3000,5200) }
  wall partition thickness 100 { (6000,1400) (6000,5200) }
  room id=hall at (0,0) size 9000x1400 label "Hall" uses hall
  room id=bed_a at (0,1400) size 3000x3800 label "Bedroom A" uses bedroom
  room id=bed_b at (3000,1400) size 3000x3800 label "Bedroom B" uses bedroom
  room id=store at (6000,1400) size 3000x3800 label "Store" uses storage
  door id=d_entry at (8000,0) width 900 wall exterior hinge left swing in
  window id=w_a at (1500,5200) width 1200 wall exterior
  window id=w_b at (4500,5200) width 1200 wall exterior
  place room_door(800) as door_a at (1900,1400)
  place room_door(900) as door_b at (3600,1400)
  place store_door() as door_s at (7000,1400)
}
`,
      [DOORS]: `plan "Door types" {
  units mm
  # The room door, by the width of its opening: one leaf hung on the left, opening into the room.
  component room_door(w) {
    door id=leaf at (0, 0) width w wall partition hinge left swing in
  }
  component store_door() {
    door id=leaf at (0, 0) width 800 wall partition hinge left swing out
  }
}
`,
      "lib/notes.arch": `plan "Notes" {\n  units mm\n  component note() {\n    furniture desk at (0, 0) size 600x1200\n  }\n}\n`,
    },
  };
}

const swap = (text, old, next) => {
  const at = text.indexOf(old);
  if (at < 0 || text.indexOf(old, at + 1) >= 0) throw new Error(`Expected exactly one ${old}`);
  return text.slice(0, at) + next + text.slice(at + old.length);
};

/** One line of the offline list: which file changed, from which text to which, and the text itself. */
export function eventFor(id, state, file, text, tool) {
  return { id, tool, file, from: digest(own(state.files, file) ?? ""), to: digest(text), text };
}

/** The room door gets a heavier frame: its leaf is 100 mm narrower than the opening it was ordered for. */
export const heavierFrame = (doors) => swap(doors, "width w wall", "width (w - 100) wall");
/** Two ways to mend bedroom A's door after that: order the one door wider, or make every frame lighter. */
export const localRepair = [{ file: ENTRY, old: "room_door(800)", new: "room_door(900)" }];
export const sharedRepair = [{ file: DOORS, old: "width (w - 100) wall", new: "width (w - 40) wall" }];
const doorA = { level: null, instance: "door_a" };
const doorB = { level: null, instance: "door_b" };
/** The working copies this host may compute on, each with all it lets change. */
export const copies = {
  local: { kind: "instance", ...doorA },
  shared: { kind: "definition", file: DOORS, component: "room_door", instances: [doorA, doorB] },
};

const EVENT = ["id", "tool", "file", "from", "to", "text"];
/** Each component a file defines, with its own text. Undefined when the file does not parse. */
function components(text) {
  const { plan } = parse(text ?? "");
  return plan && new Map([...plan.components].map(([name, c]) => [name, text.slice(c.span.start, c.span.end)]));
}

/** The components whose own text differs, under each name the plan's own file gives them. */
function retyped(before, after, file) {
  const [was, now] = [components(before.files[file]), components(after.files[file])];
  const entry = parse(after.files[after.entry]).plan;
  if (!was || !now || !entry) return undefined;
  const hit = new Set([...new Set([...was.keys(), ...now.keys()])].filter((name) => was.get(name) !== now.get(name)));
  for (const node of entry.imports)
    if (node.spec === file) for (const { name, alias } of node.items) if (alias && hit.has(name)) hit.add(alias);
  return hit;
}

/** Whether an id is a placed component's own, or of something inside it. */
const within = (id, u) => id === u.instance || id.startsWith(`${u.instance}.`);
/** The placed component a row belongs to: the innermost one, where one stands inside another. */
const owner = (row, users) =>
  users
    .filter((u) => u.level === row.level && within(row.id.replace(/^(wall|instance) /, ""), u))
    .sort((a, b) => b.instance.length - a.instance.length)[0];
/** A finding with its storey: two storeys may each raise the same words at a room of the same id. */
const finding = (d) => ({
  level: d.level ?? null,
  code: d.code,
  object: typeof d.element === "string" ? d.element : null,
  message: d.message,
});
const broken = (k) => ({ level: k.level ?? null, code: "keep", object: null, message: String(k.keep) });
const own = (files, path) => (Object.hasOwn(files, path) ? files[path] : undefined);
/** A path as the host's own table of files writes it: no `.`, `..`, empty part or backslash. */
const plain = (path) =>
  path.split("/").every((part) => part !== "" && part !== "." && part !== ".." && !part.includes("\\"));

/** Everything the compiler and the check say of one state, each with its storey. Undefined when either fails. */
function standing({ entry, files }, world) {
  try {
    const all = combinedDiagnostics(compile(files[entry], { world }).diagnostics, lint(files[entry], { world }));
    return all.map((d) => ({ level: d.level ?? null, code: d.code, message: d.message }));
  } catch {
    return undefined;
  }
}
const key = (f) => JSON.stringify([f.level, f.code, f.message]);
/** What of `a` is left once each finding of `b` has taken one like it away: two alike count twice. */
function minus(a, b) {
  const left = new Map();
  for (const f of b) left.set(key(f), (left.get(key(f)) ?? 0) + 1);
  return a.filter((f) => {
    const n = left.get(key(f)) ?? 0;
    if (n > 0) left.set(key(f), n - 1);
    return n === 0;
  });
}

/** The files a state really read, with the plan's own. */
function reading(state) {
  const side = resolved(state);
  side.reads.set(state.entry, state.files[state.entry]);
  return { ...side, entry: state.entry, files: state.files };
}

/**
 * The host's side of the list. `original` is its own copy of the plan; `tool` the compiler it runs;
 * `allow` the working copies it may compute on, by name; `protect` ids no repair may change; `choose`
 * whether a repair that passes may become the next draft. `compare` is `impact()`, or a stand-in.
 */
export function openRounds(original, { tool, allow = {}, protect = [], choose = false, compare = impact } = {}) {
  let state = structuredClone(original);
  const seen = new Map();
  const ids = new Map();
  const rounds = [];

  function judge(event) {
    const out = (answer, code, data = {}) => ({ event: event?.id ?? null, answer, reason: { code, ...data } });
    if (event === null || typeof event !== "object" || Array.isArray(event)) return out("unknown", "unreadable");
    const missing = EVENT.find((field) => typeof event[field] !== "string");
    if (missing) return out("unknown", "missing", { field: missing });
    const extra = Object.keys(event).find((field) => !EVENT.includes(field));
    if (extra) return out("refused", "unexpected-field", { field: extra });
    if (event.tool !== tool) return out("refused", "wrong-tool", { event: event.tool, installed: tool });
    if (digest(event.text) !== event.to) return out("refused", "text-differs");
    // A path the host holds is taken as the host writes it. Any other has to be written plainly, and is
    // not a second spelling of one the host holds.
    if (!Object.hasOwn(state.files, event.file)) {
      if (!plain(event.file)) return out("refused", "path-not-plain");
      const like = Object.keys(state.files).find((path) => path.toLowerCase() === event.file.toLowerCase());
      if (like !== undefined) return out("refused", "path-differs-in-case", { held: like });
      if (event.from !== digest("")) return out("unknown", "file-not-held");
    }
    if (event.file === state.entry) return out("refused", "not-a-dependency");
    if (event.from === event.to) return out("no-task", "no-change");
    // An id stands for one change. Only an event that was taken holds its id.
    const step = `${event.file} ${event.from} ${event.to}`;
    if (ids.has(event.id) && ids.get(event.id) !== step) return out("refused", "event-id-reused");
    const held = digest(own(state.files, event.file) ?? "");
    if (held === event.to) {
      // Delivered twice. It belongs to the round that made this very step, and that round's draft still
      // stands only while every file the round read is as the round left it.
      const round = rounds.findLast((r) => r.step === step);
      const stands = round !== undefined && current(round, state);
      return out("no-task", "already-applied", {
        round: round?.event ?? null,
        chosen: stands && round.chosen ? { ...round.chosen } : null,
        ...(round && !stands ? { since: "its files have changed" } : {}),
      });
    }
    const next = { entry: state.entry, files: { ...state.files, [event.file]: event.text } };
    // The same step from the same files, come round again: its round has been held, and nothing is chosen twice.
    const first = seen.get(digest([state.files, event.file, event.to]));
    if (first)
      return {
        ...out("no-task", "already-handled", { round: first.event, chosen: first.chosen ? { ...first.chosen } : null }),
        next,
      };

    const [before, after] = [reading(state), reading(next)];
    const taken = { next, step: `${event.file} ${held} ${event.to}`, read: [...after.reads.keys()] };
    if (!before.reads.has(event.file) && !after.reads.has(event.file))
      return { ...out("no-task", "not-read"), ...taken };
    const errors = (side) => side.diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
    if (!before.ok) return out("unknown", "cannot-resolve", { side: "before", codes: errors(before) });
    // A file that imports itself, or a component that places itself, ends here on the compiler's own word.
    if (!after.ok) return out("stopped", "cannot-resolve", { side: "after", codes: errors(after) });

    const changed = differences(before, after);
    const users = after.storeys.flatMap(({ level, ir }) =>
      (ir.instances ?? []).map(({ name, component }) => ({ level, instance: name, component })),
    );
    const sameReads = same([...before.reads.keys()].sort(), [...after.reads.keys()].sort());
    const [was, now] = [standing(state, before.world), standing(next, after.world)];
    // Nothing drawn moved. It is no task only where the compiler and the check say the same as before, too.
    const quiet = changed.length === 0 && sameReads;
    if (quiet && was && now && minus(now, was).length + minus(was, now).length === 0)
      return { ...out("no-task", "resolves-the-same"), ...taken };

    let report;
    try {
      report = compare(state.files[state.entry], next.files[next.entry], {
        beforeWorld: before.world,
        world: after.world,
      });
    } catch {
      // Answered below.
    }
    const keeps = report?.keeps ?? { broke: [], healed: [] };
    const lists = [report?.diagnostics?.broke, report?.diagnostics?.healed, keeps.broke, keeps.healed];
    if (report?.ok !== true || !lists.every(Array.isArray) || !was || !now) return out("unknown", "not-compared");
    // What `impact()` lists, with the keeps it lists apart. It pairs a finding by its code and its object,
    // so one that reads differently after the event is not here.
    const broke = [...report.diagnostics.broke.map(finding), ...keeps.broke.map(broken)];
    const healed = [...report.diagnostics.healed.map(finding), ...keeps.healed.map(broken)];
    // The host's own count, by storey, code and text: what stands now and did not, what is gone, what is still there.
    const [fresh, gone] = [minus(now, was), minus(was, now)];
    const still = minus(now, fresh);

    // Why the changed doors cannot be named for certain. Any one of these sends the round over the whole plan.
    const doubt = [];
    if (held !== event.from) doubt.push({ code: "base-differs" });
    if (!sameReads) doubt.push({ code: "imports-differ" });
    if (quiet) doubt.push({ code: "findings-differ" });
    const names = retyped(before, after, event.file);
    if (!names) doubt.push({ code: "not-parsed" });
    const owned = changed.map((row) => ({ row, by: owner(row, users) }));
    const ofType = ({ by }) => Boolean(by && names?.has(by.component));
    // A wall whose only change is the openings cut in it for the changed doors goes with those doors.
    const cuts = new Map();
    for (const { row } of owned.filter((o) => !ofType(o))) {
      const doors = cutFor(before, after, row)?.map((id) =>
        owned.find((o) => ofType(o) && o.row.level === row.level && o.row.id === id),
      );
      if (doors?.every(Boolean)) cuts.set(row, new Set(doors.map((o) => o.by)));
    }
    const stray = owned.filter((o) => !ofType(o) && !cuts.has(o.row)).map(({ row }) => row);
    if (stray.length) doubt.push({ code: "outside-the-changed-types", rows: stray });
    const deltas = report.id_deltas ?? [];
    if (!Array.isArray(deltas)) doubt.push({ code: "ids-not-compared" });
    else if (deltas.some((d) => d.status === "undecided")) doubt.push({ code: "unattributed" });

    // Rooms a changed wall took floor from or gave it to. They are no door, so they are listed on their own.
    const netAreas = netAreaRows(report);
    const whole = { changed, netAreas, broke, healed, fresh, gone, still, ...taken };
    if (doubt.length) return { ...out("full-check", doubt[0].code), doubt, ...whole, recheck: users, unaffected: [] };
    const at = (u, list) => list.filter((f) => f.level === u.level && f.object !== null && within(f.object, u));
    // Its own doors first, and then the walls they stand in.
    const rowsOf = (u) => [
      ...owned.filter((o) => o.by === u && !cuts.has(o.row)).map(({ row }) => row),
      ...[...cuts].filter(([, by]) => by.has(u)).map(([row]) => row),
    ];
    const affected = users
      .map((u) => ({
        ...u,
        rows: rowsOf(u),
      }))
      .filter((u) => u.rows.length)
      .map((u) => ({ ...u, broke: at(u, broke), healed: at(u, healed) }));
    // A finding the change raised at something that did not change itself: listed, never dropped.
    const elsewhere = (list) => list.filter((f) => !affected.some((u) => at(u, [f]).length));
    return {
      ...out("round", "types-changed", { types: [...names] }),
      ...whole,
      affected,
      unaffected: users.filter(
        (u) => !affected.some((a) => a.level === u.level && within(a.instance, u)) && !owned.some(({ by }) => by === u),
      ),
      elsewhere: { broke: elsewhere(broke), healed: elsewhere(healed) },
    };
  }

  /** Whether every file a round read is, in `files`, as the round left it. */
  const current = (round, { files }) => round.read.every((path) => own(round.next.files, path) === own(files, path));

  /** Take one event of the list. A round is opened only where a door really came out different. */
  function handle(event) {
    const round = judge(structuredClone(event));
    const before = state;
    if (round.next) {
      if (!ids.has(event.id)) ids.set(event.id, `${event.file} ${event.from} ${event.to}`);
      // The dependency is somebody else's file: the host's copy follows it whether or not a round opens.
      if (round.reason.code !== "already-handled") seen.set(digest([state.files, event.file, event.to]), round);
      state = round.next;
    }
    // An open round whose plan resolves the same after this event is still about the plan the host holds:
    // it moves on to the new files, and what it left unmended is said again here.
    if (round.reason.code === "resolves-the-same") {
      const open = rounds.filter((r) => r.answer === "round" && !r.chosen && current(r, before));
      for (const r of open) r.next = round.next;
      if (open.length) round.carried = open.map((r) => ({ round: r.event, fresh: [...r.fresh], still: [...r.still] }));
    }
    round.repairs = [];
    rounds.push(round);
    return round;
  }

  /**
   * Try one repair of a round on one working copy. The copy must be one the host allowed, and the round must
   * have named its doors. The first repair that passes and mends what broke is the round's draft; no later one is.
   */
  function repair(round, copy, edits, other) {
    const no = (code) => ({ answer: "refused", reasons: [{ code }], writes: [] });
    if (!rounds.includes(round) || !round.next) return no("no-round");
    if (round.answer !== "round") return no("doors-not-named");
    if (!Object.hasOwn(allow, copy)) return no("copy-not-allowed");
    // Another event has changed a file this round read: it is about a plan nobody holds any more. A file
    // it did not read may have moved on, so the repair is tried on the files the host holds now.
    if (!current(round, state)) return no("superseded");
    // What a repair has to take away: all that is new since the event; where nothing is, something of what stood already.
    if (round.fresh.length + round.still.length === 0) return no("nothing-to-mend");
    const grant = openGrant(structuredClone(state), { scope: allow[copy], protect, choose: false, compare });
    const alternative =
      other && Object.hasOwn(allow, other.copy) ? { scope: allow[other.copy], edits: other.edits } : undefined;
    const result = grant.propose(edits, alternative);
    if (result.answer === "try-only") {
      const after = [...round.fresh, ...round.still];
      const found = standing(result.candidate, resolved(result.candidate).world);
      // Counted like the round's own lists, so one storey mended does not stand for two.
      // What stands after the repair is first set against what stood before the event; the rest is the event's.
      const rest = found ? minus(found, round.still) : [];
      result.left = found ? minus(round.fresh, minus(round.fresh, rest)) : round.fresh;
      result.added = found ? minus(found, after) : [];
      const mended = found ? minus(after, found) : [];
      if (!found) result.reasons.push({ code: "not-checked" });
      else if (result.left.length) result.reasons.push({ code: "not-mended", left: result.left });
      else if (result.added.length) result.reasons.push({ code: "adds-findings", added: result.added });
      else if (mended.length === 0) result.reasons.push({ code: "mends-nothing" });
      else if (choose !== true) result.reasons.push({ code: "trial-only" });
      else if (round.chosen) result.reasons.push({ code: "already-chosen", chosen: { ...round.chosen } });
      else {
        result.answer = "next-draft";
        round.chosen = { copy, files: digest(result.candidate.files) };
      }
    }
    round.repairs.push({ copy, answer: result.answer, reasons: result.reasons.map((r) => r.code) });
    return result;
  }

  return {
    handle,
    repair,
    /** The rounds so far, in a list of the caller's own. A round is the host's record; `repair` takes it as given out. */
    get rounds() {
      return [...rounds];
    },
    state: () => structuredClone(state),
  };
}

/** Words of a plan or an event on one line: they cannot pass for a line of this report. */
const oneLine = (x) => String(x).replace(/\s+/g, " ");

export function present(round) {
  const of = round.reason.round ? `, round ${oneLine(round.reason.round)}` : "";
  const lines = [`${oneLine(round.event)}: ${round.answer} (${round.reason.code}${of})`];
  const storey = (f) => (f.level === null ? "" : ` on storey ${f.level}`);
  const name = (f) => (f.code === "keep" ? `keep ${oneLine(f.message)}` : f.code);
  const found = (list) =>
    list.map((f) => `${name(f)}${f.object === null ? "" : ` at ${oneLine(f.object)}`}${storey(f)}`).join(", ") ||
    "nothing";
  const codes = (list) => list.map((f) => `${f.code}${storey(f)}`).join(", ");
  const names = (list) => list.map((u) => oneLine(u.instance)).join(", ");
  for (const u of round.affected ?? [])
    lines.push(
      `  ${oneLine(u.instance)}  made from ${oneLine(u.component)}; changed ${u.rows.map((r) => oneLine(r.id)).join(", ")}; new: ${found(u.broke)}`,
    );
  if (round.elsewhere?.broke.length)
    lines.push(`  new, at something that did not change: ${found(round.elsewhere.broke)}`);
  if (round.netAreas?.length) lines.push(`  net area changed, outline the same: ${netAreasText(round.netAreas)}`);
  if (round.answer === "full-check") lines.push(`  go over ${names(round.recheck)}; new: ${found(round.broke)}`);
  const reworded = (round.fresh ?? []).filter(
    (f) =>
      !(round.broke ?? []).some((b) => b.level === f.level && b.message === f.message) && f.code !== "W_KEEP_VIOLATED",
  );
  if (reworded.length) lines.push(`  stood before and reads differently now: ${codes(reworded)}`);
  if (round.still?.length) lines.push(`  still there: ${codes(round.still)}`);
  for (const c of round.carried ?? [])
    lines.push(
      `  round ${oneLine(c.round)} is still open; not mended: ${codes([...c.fresh, ...c.still]) || "nothing"}`,
    );
  if (round.unaffected?.length) lines.push(`  as it was  ${names(round.unaffected)}`);
  if (round.reason.codes) lines.push(`  the compiler says ${round.reason.codes.map(oneLine).join(", ")}`);
  for (const r of round.repairs ?? [])
    lines.push(
      `  repair on the ${oneLine(r.copy)} copy: ${r.answer}${r.reasons.length ? ` (${r.reasons.join(", ")})` : ""}`,
    );
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const tool = installedVersion();
  const flat = exampleFlat();
  const host = openRounds(flat, { tool, allow: copies, protect: ["door_b.leaf"], choose: true });
  const wider = eventFor("heavier-frame", flat, DOORS, heavierFrame(flat.files[DOORS]), tool);
  const round = host.handle(wider);
  host.repair(round, "shared", sharedRepair, { copy: "local", edits: localRepair });
  host.repair(round, "local", localRepair);
  console.log(present(round));
  console.log(present(host.handle(wider)));
  const now = host.state();
  console.log(present(host.handle(eventFor("a-comment", now, DOORS, `${now.files[DOORS]}# checked\n`, tool))));
  console.log(present(host.handle(eventFor("notes", now, "lib/notes.arch", 'plan "Notes" {\n  units mm\n}\n', tool))));
  const loop = swap(host.state().files[DOORS], "units mm", `units mm\n  import "../${ENTRY}": *`);
  console.log(present(host.handle(eventFor("a-loop", host.state(), DOORS, loop, tool))));
  console.log("No file writes.");
}
