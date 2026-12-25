// A shared door type changes, and the host goes over the doors made from it. Run with node dependency.mjs.
// Events come from a list in this file. Nothing listens, waits or reports anywhere, and nothing is written.
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { impact, parse } from "@chanmeng666/archlang";
import { digest, installedVersion } from "./handoff.mjs";
import { differences, openGrant, resolved } from "./shared-set.mjs";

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
  place room_door(900) as door_b at (3400,1400)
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
  return { id, tool, file, from: digest(state.files[file]), to: digest(text), text };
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
const finding = (d) => ({ code: d.code, object: typeof d.element === "string" ? d.element : null, message: d.message });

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
    if (event.file === state.entry) return out("refused", "not-a-dependency");
    if (event.from === event.to) return out("no-task", "no-change");
    // Delivered twice: the host's copy already holds it, and what was chosen for it stays chosen.
    const held = digest(state.files[event.file] ?? "");
    const applied = rounds.findLast((r) => r.next && digest(r.next.files[event.file] ?? "") === event.to);
    if (held === event.to && applied)
      return out("no-task", "already-applied", { round: applied.event, chosen: applied.chosen ?? null });
    if (ids.has(event.id)) return out("refused", "event-id-reused");
    const next = { entry: state.entry, files: { ...state.files, [event.file]: event.text } };
    // The same step from the same files, come round again: its round has been held, and nothing is chosen twice.
    const first = seen.get(digest([state.files, event.file, event.to]));
    if (first)
      return { ...out("no-task", "already-handled", { round: first.event, chosen: first.chosen ?? null }), next };

    const [before, after] = [reading(state), reading(next)];
    if (!before.reads.has(event.file) && !after.reads.has(event.file)) return { ...out("no-task", "not-read"), next };
    const errors = (side) => side.diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
    if (!before.ok) return out("unknown", "cannot-resolve", { side: "before", codes: errors(before) });
    // A file that imports itself, or a component that places itself, ends here on the compiler's own word.
    if (!after.ok) return out("stopped", "cannot-resolve", { side: "after", codes: errors(after) });

    const changed = differences(before, after);
    const users = after.storeys.flatMap(({ level, ir }) =>
      (ir.instances ?? []).map(({ name, component }) => ({ level, instance: name, component })),
    );
    if (changed.length === 0 && same([...before.reads.keys()], [...after.reads.keys()]))
      return { ...out("no-task", "resolves-the-same"), next };

    let report;
    try {
      report = compare(state.files[state.entry], next.files[next.entry], {
        beforeWorld: before.world,
        world: after.world,
      });
    } catch {
      // Answered below.
    }
    if (report?.ok !== true || !Array.isArray(report.diagnostics?.broke) || !Array.isArray(report.diagnostics.healed))
      return out("unknown", "not-compared");
    const [broke, healed] = [report.diagnostics.broke.map(finding), report.diagnostics.healed.map(finding)];

    // Why the changed doors cannot be named for certain. Any one of these sends the round over the whole plan.
    const doubt = [];
    if (held !== event.from) doubt.push({ code: "base-differs" });
    if (!same([...before.reads.keys()].sort(), [...after.reads.keys()].sort())) doubt.push({ code: "imports-differ" });
    const names = retyped(before, after, event.file);
    if (!names) doubt.push({ code: "not-parsed" });
    const owned = changed.map((row) => ({ row, by: owner(row, users) }));
    const stray = owned.filter(({ by }) => !by || !names?.has(by.component)).map(({ row }) => row);
    if (stray.length) doubt.push({ code: "outside-the-changed-types", rows: stray });
    const deltas = report.id_deltas ?? [];
    if (!Array.isArray(deltas)) doubt.push({ code: "ids-not-compared" });
    else if (deltas.some((d) => d.status === "undecided")) doubt.push({ code: "unattributed" });

    const whole = { changed, broke, healed, next };
    if (doubt.length) return { ...out("full-check", doubt[0].code), doubt, ...whole, recheck: users, unaffected: [] };
    const at = (u, list) => list.filter((f) => f.object !== null && within(f.object, u));
    const affected = users
      .map((u) => ({ ...u, rows: owned.filter(({ by }) => by === u).map(({ row }) => row) }))
      .filter((u) => u.rows.length)
      .map((u) => ({ ...u, broke: at(u, broke), healed: at(u, healed) }));
    // A finding the change raised at something that did not change itself: listed, never dropped.
    const elsewhere = (list) => list.filter((f) => !affected.some((u) => at(u, [f]).length));
    return {
      ...out("round", "types-changed", { types: [...names] }),
      ...whole,
      affected,
      unaffected: users.filter((u) => !affected.some((a) => a.level === u.level && within(a.instance, u))),
      elsewhere: { broke: elsewhere(broke), healed: elsewhere(healed) },
    };
  }

  /** Take one event of the list. A round is opened only where a door really came out different. */
  function handle(event) {
    const round = judge(structuredClone(event));
    if (typeof event?.id === "string" && !ids.has(event.id)) ids.set(event.id, round);
    if (round.next) {
      // The dependency is somebody else's file: the host's copy follows it whether or not a round opens.
      if (round.reason.code !== "already-handled") seen.set(digest([state.files, event.file, event.to]), round);
      state = round.next;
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
    if (round.broke.length === 0) return no("nothing-to-mend");
    const grant = openGrant(round.next, { scope: allow[copy], protect, choose: false, compare });
    const alternative =
      other && Object.hasOwn(allow, other.copy) ? { scope: allow[other.copy], edits: other.edits } : undefined;
    const result = grant.propose(edits, alternative);
    if (result.answer === "try-only") {
      const mended = (result.impact.diagnostics.healed ?? []).map(finding);
      result.left = round.broke.filter((f) => !mended.some((m) => same(m, f)));
      if (result.left.length) result.reasons.push({ code: "not-mended", left: result.left });
      else if (choose !== true) result.reasons.push({ code: "trial-only" });
      else if (round.chosen) result.reasons.push({ code: "already-chosen", chosen: round.chosen });
      else {
        result.answer = "next-draft";
        round.chosen = { copy, files: digest(result.candidate.files) };
      }
    }
    round.repairs.push({ copy, answer: result.answer, reasons: result.reasons.map((r) => r.code) });
    return result;
  }

  return { handle, repair, rounds, state: () => structuredClone(state) };
}

export function present(round) {
  const lines = [`${round.event}: ${round.answer} (${round.reason.code})`];
  const found = (list) => list.map((f) => `${f.code} at ${f.object}`).join(", ") || "nothing";
  for (const u of round.affected ?? [])
    lines.push(
      `  ${u.instance}  made from ${u.component}; changed ${u.rows.map((r) => r.id).join(", ")}; new: ${found(u.broke)}`,
    );
  if (round.elsewhere?.broke.length)
    lines.push(`  new, at something that did not change: ${found(round.elsewhere.broke)}`);
  if (round.answer === "full-check")
    lines.push(`  go over ${round.recheck.map((u) => u.instance).join(", ")}; new: ${found(round.broke)}`);
  if (round.unaffected?.length) lines.push(`  as it was  ${round.unaffected.map((u) => u.instance).join(", ")}`);
  if (round.reason.codes) lines.push(`  the compiler says ${round.reason.codes.join(", ")}`);
  for (const r of round.repairs)
    lines.push(`  repair on the ${r.copy} copy: ${r.answer}${r.reasons.length ? ` (${r.reasons.join(", ")})` : ""}`);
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
