// Widen one placed set, or the shared component behind it. Run with node shared-set.mjs.
// The host issues the grant and applies the edit. What an edit reached is read from the resolved plans, on
// every storey, never from the number of source lines it touched. The command itself writes nothing.
import { randomUUID } from "node:crypto";
import { readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { impact, makeVirtualWorld, parse, resolvePlan } from "@chanmeng666/archlang";
import { netAreaRows, netAreasText } from "./changes.mjs";

const KIT = fileURLToPath(new URL("../../examples/showcase/", import.meta.url));
const ENTRY = "kit-of-parts.arch";
const SETS = "lib/furniture-sets.arch";
const FILES = [ENTRY, "lib/bathrooms.arch", "lib/kitchens.arch", SETS];

/** A folder as the host's store. Text that is not UTF-8 is refused: writing it back would change other bytes. */
export function folderStore(dir) {
  return {
    read(path) {
      const bytes = readFileSync(join(dir, path));
      const text = bytes.toString("utf8");
      if (!Buffer.from(text, "utf8").equals(bytes)) throw new Error(`${path} is not UTF-8`);
      return text;
    },
    /** The whole file or none of it: a write that stops part way never reaches the plan. */
    write(path, text) {
      const target = realpathSync(join(dir, path));
      const draft = `${target}.${randomUUID()}.tmp`;
      try {
        writeFileSync(draft, text, { flag: "wx", mode: statSync(target).mode });
        renameSync(draft, target);
      } catch (error) {
        rmSync(draft, { force: true });
        throw error;
      }
    },
  };
}

const readKit = (store) => ({ entry: ENTRY, files: Object.fromEntries(FILES.map((path) => [path, store.read(path)])) });

/** The Kit of Parts as shipped. The pieces of its bedroom set have no ids, so no lock can hold them. */
export const shippedKit = () => readKit(folderStore(KIT));

function replaceOnce(text, old, next) {
  const at = text.indexOf(old);
  if (at < 0 || text.indexOf(old, at + 1) >= 0) throw new Error(`Expected exactly one ${old}`);
  return text.slice(0, at) + next + text.slice(at + old.length);
}

/** The same plan, with an id written on each piece of the bedroom set. The shipped files are not touched. */
export function namedKit() {
  const kit = shippedKit();
  let sets = kit.files[SETS];
  sets = replaceOnce(sets, "nightstand at (0, 0) size 400 x NIGHT", "nightstand id=near at (0, 0) size 400 x NIGHT");
  sets = replaceOnce(sets, "double_bed at", "double_bed id=bed at");
  sets = replaceOnce(sets, "nightstand at (0, NIGHT + bw)", "nightstand id=far at (0, NIGHT + bw)");
  return { ...kit, files: { ...kit.files, [SETS]: sets } };
}

/** One request, two ways to do it: the argument of one placed set, or the component every set is made from. */
export const localEdit = [{ file: ENTRY, old: "bedroom_set(1600)", new: "bedroom_set(1800)" }];
export const sharedEdit = [
  { file: SETS, old: "size 2000 x bw", new: "size 2000 x (bw + 200)" },
  { file: SETS, old: "at (0, NIGHT + bw)", new: "at (0, NIGHT + bw + 200)" },
];
const main = { level: 3, instance: "main_set" };
const second = { level: 3, instance: "bed2_set" };
/** What each grant lets change: one statement of the source, and the placed sets that may come out different. */
export const localScope = { kind: "instance", ...main };
export const sharedScope = { kind: "definition", file: SETS, component: "bedroom_set", instances: [main, second] };
export const secondBedroom = ["r_bed2", "bed2_set.near", "bed2_set.bed", "bed2_set.far"];

const reaches = (scope) => (scope.kind === "instance" ? [scope] : scope.instances);

/** Apply each edit where its old text stands exactly once. Any other count is refused, never guessed at. */
function applyEdits(parent, edits) {
  const files = { ...parent.files };
  const writes = [];
  const reasons = [];
  if (!Array.isArray(edits) || edits.length === 0) reasons.push({ code: "no-edit" });
  else
    for (const edit of edits) {
      const { file, old, new: next } = edit ?? {};
      const text = typeof file === "string" && Object.hasOwn(parent.files, file) ? parent.files[file] : undefined;
      if (text === undefined || typeof old !== "string" || typeof next !== "string" || !old || old === next) {
        reasons.push({ code: "bad-edit", edit });
        continue;
      }
      const start = text.indexOf(old);
      if (start < 0) reasons.push({ code: "old-text-gone", file, old });
      else if (text.indexOf(old, start + 1) >= 0) reasons.push({ code: "old-text-not-unique", file, old });
      else writes.push({ file, start, line: text.slice(0, start).split("\n").length, old, new: next });
    }
  // From the end, so that each offset still counts in the parent's text.
  writes.sort((a, b) => b.start - a.start);
  writes.forEach((w, i) => {
    if (writes.slice(0, i).some((later) => later.file === w.file && w.start + w.old.length > later.start))
      reasons.push({ code: "edits-overlap", file: w.file });
    files[w.file] = files[w.file].slice(0, w.start) + w.new + files[w.file].slice(w.start + w.old.length);
  });
  return { candidate: { entry: parent.entry, files }, writes: writes.reverse(), reasons };
}

/** Where the one statement a scope names stands in its file. */
function statement({ entry, files }, scope) {
  if (scope.kind === "definition") {
    const span = parse(files[scope.file] ?? "").plan?.components.get(scope.component)?.span;
    return span && { file: scope.file, span };
  }
  const { plan } = parse(files[entry]);
  const storeys = plan?.body.filter((s) => s.kind === "level") ?? [];
  const bodies = storeys.length
    ? storeys.filter((s) => s.level === scope.level).map((s) => s.body)
    : [plan?.body ?? []];
  const zoned = (body) => body.flatMap((s) => (s.kind === "zone" ? zoned(s.body) : [s]));
  const found = bodies.flatMap(zoned).filter((s) => s.kind === "place" && s.alias === scope.instance);
  return found.length === 1 && found[0].span ? { file: entry, span: found[0].span } : undefined;
}

/** Whether all that differs in the source is that one statement: the text before it and after it is the same. */
function onlyThatStatement(parent, candidate, scope) {
  const [a, b] = [statement(parent, scope), statement(candidate, scope)];
  if (!a || !b) return false;
  return Object.keys(parent.files).every((path) => {
    const [was, now] = [parent.files[path], candidate.files[path]];
    if (path !== a.file) return was === now;
    return was.slice(0, a.span.start) === now.slice(0, b.span.start) && was.slice(a.span.end) === now.slice(b.span.end);
  });
}

const isSpan = (v) => typeof v?.start === "number" && typeof v.end === "number";

/** A value of the resolved plan without its places in the source text: those shift with every edit. A
 *  `line` that is not a number is geometry (a roof's datum, a dormer's cheek) and stays. */
export function bare(value) {
  if (Array.isArray(value)) return value.map(bare);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(
        ([key, v]) =>
          !(key === "line" && typeof v === "number") &&
          !(/spans?$/i.test(key) && (Array.isArray(v) ? v.every(isSpan) : isSpan(v))),
      )
      .map(([key, v]) => [key, bare(v)]),
  );
}

/** Resolve a plan and keep every import it really read. */
export function resolved({ entry, files }) {
  const virtual = makeVirtualWorld(files);
  const reads = new Map();
  const world = {
    read(path) {
      const text = virtual.read(path);
      reads.set(path, text);
      return text;
    },
  };
  const { ir, levels, diagnostics } = resolvePlan(files[entry], { world });
  const storeys = levels.length ? levels : ir ? [{ level: null, ir }] : [];
  return { world, reads, storeys, diagnostics, ok: Boolean(ir) && !diagnostics.some((d) => d.severity === "error") };
}

/** Everything one storey of a resolved plan holds, by the id its row has. */
function itemsOf(side, level) {
  const { drawn, ...ir } = side.storeys.find((s) => s.level === level)?.ir ?? {};
  const { elements: standing, walls: up, instances = [], ...rest } = ir;
  // Only a storey with a wall to demolish has `drawn`. It lists that wall as well as all the others.
  const { elements = [], walls = [] } = drawn ?? { elements: standing, walls: up };
  const items = new Map();
  for (const [kind, list] of [
    ["", elements],
    ["wall ", walls],
    ["instance ", instances],
  ])
    for (const item of list) {
      const key = kind + (item.id ?? item.name);
      items.set(key, [...(items.get(key) ?? []), bare(item)]);
    }
  return items.set("storey settings", bare(rest));
}

/** Every difference between two resolved plans, on every storey. Rows of one id are set against each other, never by order. */
export function differences(before, after) {
  const rows = [];
  for (const level of new Set([...before.storeys, ...after.storeys].map((s) => s.level))) {
    const [was, now] = [before, after].map((side) => itemsOf(side, level));
    for (const id of new Set([...was.keys(), ...now.keys()]))
      if (!same(was.get(id), now.get(id)))
        rows.push({ level, id, change: !was.has(id) ? "added" : !now.has(id) ? "removed" : "changed" });
  }
  return rows;
}

/**
 * The doors, windows and openings a changed wall differs by, when its openings are all that differs: a wall is cut
 * by what stands in it, in a placed set or out of it. Undefined for any other row, and for a wall that changed
 * itself. Read from the openings the resolved wall lists, each with the id of what it was cut for.
 */
export function cutFor(before, after, row) {
  const [was, now] = [before, after].map((side) => itemsOf(side, row.level).get(row.id) ?? []);
  if (was.length !== 1 || now.length !== 1) return undefined;
  const [a, b] = [was[0], now[0]];
  if (a.kind !== "wall" || b.kind !== "wall" || !same({ ...a, openings: [] }, { ...b, openings: [] })) return undefined;
  const gone = (list, other) => list.filter((cut) => !other.some((c) => same(c, cut))).map((cut) => cut.ownerId);
  const owners = [...new Set([...gone(a.openings, b.openings), ...gone(b.openings, a.openings)])];
  return owners.length && owners.every((id) => typeof id === "string") ? owners : undefined;
}

/** The id a row stands for, without the word that tells a wall or a placed set from an element. */
const named = (row) => row.id.replace(/^(wall|instance) /, "");

const UNKNOWN = new Set(["cannot-resolve", "lock-unchecked", "lock-refused", "unattributed", "ids-not-compared"]);

/** Everything one edit does, against one scope and the ids that must not change. */
function inspect(parent, edits, scope, protect, compare) {
  const { candidate, writes, reasons } = applyEdits(parent, edits);
  const done = (data = {}) => ({
    answer: reasons.length === 0 ? "in-scope" : reasons.every((r) => UNKNOWN.has(r.code)) ? "unknown" : "refused",
    reasons,
    writes: writes.map(({ start, ...w }) => w),
    ...data,
  });
  if (reasons.length) return done();
  if (!onlyThatStatement(parent, candidate, scope)) reasons.push({ code: "outside-statement" });

  const [before, after] = [resolved(parent), resolved(candidate)];
  if (!before.ok || !after.ok) {
    reasons.push({ code: "cannot-resolve", side: before.ok ? "candidate" : "original" });
    return done();
  }
  const imports = [...new Set([...before.reads.keys(), ...after.reads.keys()])].filter(
    (path) => before.reads.get(path) !== after.reads.get(path),
  );
  const strange = imports.filter((path) => scope.kind !== "definition" || path !== scope.file);
  if (strange.length) reasons.push({ code: "import-changed", paths: strange });

  const changed = differences(before, after);
  const allowed = reaches(scope);
  // An instance sees only its own rooms, so a wall drawn from them carries its name: `set.a|b`.
  const outside = changed.filter((row) => {
    const sets = allowed.filter((a) => a.level === row.level).map((a) => a.instance);
    const inside = (id) => sets.some((set) => id.startsWith(`${set}.`));
    if (sets.some((set) => row.id === `instance ${set}`) || inside(named(row))) return false;
    // The wall a door of the set stands in is cut anew with it. Any other change of that wall is outside.
    return !cutFor(before, after, row)?.every(inside);
  });
  if (outside.length) reasons.push({ code: "outside-scope", rows: outside });

  const report = compare(parent.files[parent.entry], candidate.files[candidate.entry], {
    beforeWorld: before.world,
    world: after.world,
    lock: protect,
  });
  const { lock } = report;
  // The compiler's lock lets a new label pass and reads the lowest storey only. A protected id is held to
  // more here: every resolved field, on every storey.
  const failed = new Set(lock.violations.map((v) => v.id));
  for (const row of changed) if (protect.includes(named(row))) failed.add(named(row));
  if (failed.size) reasons.push({ code: "lock-changed", ids: [...failed] });
  if (lock.refused.length) reasons.push({ code: "lock-refused", ids: lock.refused.map((r) => r.id) });
  if (!lock.checked) reasons.push({ code: "lock-unchecked" });
  const broke = [...report.diagnostics.broke.map((d) => d.code), ...(report.keeps?.broke ?? []).map((k) => k.keep)];
  if (broke.length) reasons.push({ code: "new-findings", broke });

  // The compiler could not say which automatic id became which: name no piece in its place.
  const deltas = report.id_deltas ?? [];
  if (!Array.isArray(deltas)) reasons.push({ code: "ids-not-compared" });
  else {
    const loose = new Set();
    for (const { status, level, before: id, candidates } of deltas)
      if (status === "undecided")
        for (const name of [id, ...(Array.isArray(candidates) ? candidates : [])])
          loose.add(`${level ?? null} ${name}`);
    const unattributed = changed.filter((row) => loose.has(`${row.level} ${row.id}`));
    if (unattributed.length) reasons.push({ code: "unattributed", rows: unattributed });
  }
  const users = after.storeys.flatMap(({ level, ir }) =>
    (ir.instances ?? []).map(({ name, component }) => ({ level, instance: name, component })),
  );
  // A wall of a granted set can take floor from a room outside it. The grant covers the wall, so the room
  // stops nothing, and it has no row in `changed`: it is named here.
  const netAreas = netAreaRows(report);
  return done({ candidate, imports, changed, netAreas, users, lock, impact: report });
}

/**
 * One request against one original, under one grant. Only the host calls this.
 * - `scope`: `localScope` or `sharedScope`, or any like them.
 * - `protect`: ids that must not change, checked on every storey.
 * - `choose`: whether the host may take a draft that passes as the next one. Without it every draft is a trial.
 * - `write`: whether a chosen draft may go into the store.
 * - `compare`: the package's `impact()`, or a stand-in for a comparison that did not finish.
 */
export function openGrant(original, { scope, protect = [], choose = false, write = false, compare = impact }) {
  const parent = structuredClone(original);
  const kept = structuredClone({ scope, protect, choose, write });
  const made = new WeakMap();
  const read = [...resolved(parent).reads.keys(), parent.entry];
  let written;

  /** `local` is another way to do the same, `{ scope, edits }`: offered when this one goes too far, never chosen. */
  function propose(edits, local) {
    const result = inspect(parent, structuredClone(edits), kept.scope, kept.protect, compare);
    if (result.answer === "in-scope") result.answer = kept.choose === true ? "next-draft" : "try-only";
    else if (local) {
      const other = inspect(parent, structuredClone(local.edits), local.scope, kept.protect, compare);
      result.alternative = other.answer === "in-scope" ? { needs: structuredClone(local.scope), ...other } : null;
    }
    // Kept apart from what is handed out, which the caller can change.
    const chosen = result.answer === "next-draft";
    const file = result.writes[0]?.file;
    made.set(result, { chosen, file, text: chosen ? result.candidate.files[file] : undefined });
    return result;
  }

  // A file that is gone, or that the store refuses to read, is not as it was either.
  const stale = (store, want) =>
    read.filter((path) => {
      try {
        return store.read(path) !== want(path);
      } catch {
        return true;
      }
    });

  /** Write one file, once, and only while every file the original read is as it was. */
  function commit(store, result) {
    const no = (code, data = {}) => ({ written: false, code, ...data });
    const draft = made.get(result);
    if (!draft?.chosen) return no("not-chosen");
    if (kept.write !== true) return no("no-write");
    if (written) return no("already-written");
    const paths = stale(store, (path) => parent.files[path]);
    if (paths.length) return no("stale", { paths });
    store.write(draft.file, draft.text);
    written = draft;
    return { written: true, file: draft.file };
  }

  /** Put the original back, unless somebody has changed any of its files since. */
  function revert(store) {
    if (!written) return { written: false, code: "nothing-to-revert" };
    const { file, text } = written;
    const paths = stale(store, (path) => (path === file ? text : parent.files[path]));
    if (paths.length) return { written: false, code: "stale", paths };
    store.write(file, parent.files[file]);
    written = undefined;
    return { written: true, file };
  }
  return { propose, commit, revert };
}

export function present(title, result) {
  const names = (rows) => rows.map((r) => `${r.id} (storey ${r.level})`).join(", ") || "nothing";
  const lines = [`${title}: ${result.answer}`];
  for (const w of result.writes) lines.push(`  writes    ${w.file}:${w.line}  ${w.old} → ${w.new}`);
  if (result.changed) lines.push(`  changes   ${names(result.changed)}`);
  if (result.netAreas?.length) lines.push(`  net area  ${netAreasText(result.netAreas)}`);
  for (const { code, ids, rows, paths } of result.reasons)
    lines.push(
      `  because   ${code}${ids || paths ? `: ${(ids ?? paths).join(", ")}` : rows ? `: ${names(rows)}` : ""}`,
    );
  if (result.users) {
    const sets = result.users.filter((u) => u.component === "bedroom_set");
    lines.push(`  made from bedroom_set: ${sets.map((u) => u.instance).join(", ")}`);
    lines.push(`  protected ${result.lock.locked.join(", ") || "nothing"}`);
  }
  if (result.alternative) lines.push(...present("  instead, with a grant for one set", result.alternative).split("\n"));
  return lines.join("\n");
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const kit = namedKit();
  const protect = secondBedroom;
  const local = { scope: localScope, edits: localEdit };
  const one = openGrant(kit, { scope: localScope, protect, choose: true });
  const all = openGrant(kit, { scope: sharedScope, protect, choose: true });
  const trial = openGrant(kit, { scope: localScope, protect });
  const unnamed = openGrant(shippedKit(), { scope: localScope, protect: ["bed2_set.double_bed_2"], choose: true });
  console.log(present("One set, may choose", one.propose(localEdit)));
  console.log(present("The shared component, may choose", all.propose(sharedEdit, local)));
  console.log(present("One set, trial only", trial.propose(localEdit)));
  console.log(present("The plan as shipped, no ids on the pieces", unnamed.propose(localEdit)));
  console.log("No file writes.");
}
