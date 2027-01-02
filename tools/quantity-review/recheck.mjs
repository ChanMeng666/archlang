// node tools/quantity-review/recheck.mjs <before.arch> <before.json> <after.arch> <after.json> <log.json>
// Somebody checked the quantities of one draft, and a later draft arrived. For each line and each earlier
// check, say what can still be referred to, what has to be looked at again and what nobody can tell. Both
// drafts are read whole every time. Nothing is skipped because little seems to have changed, and nothing
// here approves a figure.
import { basename } from "node:path";
import { isDeepStrictEqual as same } from "node:util";
import { resolvePlan } from "@chanmeng666/archlang";
import { keyTwice, readText } from "../editor-host/delivery/evidence.mjs";
import { revisionTable } from "../editor-host/delivery/revision.mjs";
import { openRounds } from "../editor-host/dependency.mjs";
import { digest } from "../editor-host/digest.mjs";
import { isMain } from "../solver-host/native.mjs";
import { check } from "../solver-host/review.mjs";
import { review as reviewEvidence } from "./evidence.mjs";
import { measureFace } from "./face.mjs";
import { amount, clip, decimal, fields, isText, list, maxText, millionths, texts, total } from "./figures.mjs";
import { supplement } from "./supplement.mjs";
import { compareWalls } from "./wall-changes.mjs";

const limits = { faces: 100, methods: 100, scopes: 200, relies: 20, materials: 20, checks: 1000 };
const maxReasons = 8;

export const REFER = "for reference";
export const AGAIN = "check again";
export const UNSURE = "cannot tell";
/** What a check can have looked at. `record` is the figures and the check itself, so it is always judged. */
export const PARTS = ["geometry", "construction", "method", "scope"];
const ALL = [...PARTS, "record"];
const MATERIAL = "host.json";
const PLAN = "plan.arch";
const TOOL = "recheck";

/** The digests a check or a material event names, for the texts the host holds. */
export const seen = ({ plan, host }) => ({ plan: digest(plan), host: digest(host) });

// ---- Reading ----

function parsed(text, name) {
  check(typeof text === "string" && text.length <= maxText, `${name} is missing or too large`);
  let value;
  try {
    value = JSON.parse(text);
  } catch {
    check(false, `${name} is not JSON. It may have been cut short`);
  }
  // JSON.parse() would keep the last of two values and say nothing of the first.
  const twice = keyTwice(text);
  check(twice === undefined, `${name} writes the key ${JSON.stringify(String(twice).slice(0, 40))} twice`);
  return value;
}
const object = (value, name) => {
  check(value && typeof value === "object" && !Array.isArray(value), `${name}: expected an object`);
  return new Map(Object.entries(value));
};
const unique = (items, name) => check(new Set(items).size === items.length, `${name} names one thing twice`);

/** One host file: the quantities of a draft and everything they rest on. */
function readHost(text, name) {
  const host = parsed(text, name);
  const all = ["project", "items", "quantities", "faces", "relies", "methods", "commission", "evidence"];
  fields(host, name, all);
  texts(host, name, ["project"]);
  check(Number.isInteger(host.items) && host.items >= 0, `${name}.items: expected how many items the list has`);
  const faces = object(host.faces, `${name}.faces`);
  for (const [id, face] of faces) {
    const what = `${name}.faces ${id.slice(0, 32)}`;
    fields(face, what, ["figure", "request"]);
    check(["length", "gross", "net"].includes(face.figure), `${what}.figure: expected length, gross or net`);
    check(face.request?.bases?.length === 1, `${what}.request: expected one basis`);
  }
  const requests = new Set([...faces.values()].map((f) => JSON.stringify(f.request)));
  check(requests.size <= limits.faces, `${name}.faces: more than ${limits.faces} faces to measure`);
  const relies = object(host.relies, `${name}.relies`);
  for (const [id, facts] of relies) {
    const what = `${name}.relies ${id.slice(0, 32)}`;
    for (const fact of list(facts, what, limits.relies)) {
      fields(fact, what, ["object", "property"]);
      texts(fact, what, ["object", "property"]);
    }
    unique(facts.map(factKey), what);
  }
  for (const method of list(host.methods, `${name}.methods`, limits.methods)) {
    fields(method, "method", ["id", "revision", "rule"]);
    texts(method, "method", ["id", "revision", "rule"]);
  }
  const methods = host.methods.map((m) => m.id);
  unique(methods, `${name}.methods`);
  if (host.commission !== null) {
    const { scopes, withdrawn } = host.commission ?? {};
    fields(host.commission, `${name}.commission`, ["scopes", "withdrawn"]);
    for (const scope of list(scopes, `${name}.commission.scopes`, limits.scopes)) {
      fields(scope, "scope", ["id", "covers"]);
      texts(scope, "scope", ["id", "covers"]);
    }
    list(withdrawn, `${name}.commission.withdrawn`, limits.scopes);
    check(withdrawn.every(isText), `${name}.commission.withdrawn: expected names of scopes`);
    unique([...scopes.map((s) => s.id), ...withdrawn], `${name}.commission`);
  }
  check(host.quantities?.project === host.project, `${name}.quantities is for another project`);
  check(host.evidence === null || host.evidence?.project === host.project, `${name}.evidence is for another project`);
  return { ...host, faces, relies, ...readQuantities(host, name), facts: readFacts(host.evidence) };
}
const factKey = ({ object, property }) => JSON.stringify([object, property]);

/** The quantities without the scopes that were withdrawn. Their rows stay in `rows`. */
function readQuantities({ quantities, commission, items: count }, name) {
  const whole = supplement(quantities);
  const items = new Map((quantities.expected ?? []).map((i) => [i.id, i]));
  const rows = new Map(quantities.rows.map((r) => [r.id, r]));
  const out = new Set(commission?.withdrawn);
  const inside = (row) => !out.has(row.of.scope);
  const open = [];
  const confirmations = quantities.confirmations.filter((c) => {
    const named = [...c.counts, ...c.insteadOf].map((id) => inside(rows.get(id)));
    if (named.includes(true) && named.includes(false)) open.push(`${c.id} counts across a withdrawn scope`);
    return !named.includes(false);
  });
  const cut = {
    ...quantities,
    expected: [...items.values()].filter((i) => !out.has(i.scope)),
    rows: [...rows.values()].filter(inside),
    confirmations,
  };
  // With everything withdrawn there is nothing to count. That is not the same as a list nobody made.
  const nothing = items.size > 0 && !cut.expected.length && !cut.rows.length;
  const report = nothing ? { totals: [], lines: [], toClarify: [] } : supplement(cut);
  const loose = report.toClarify.filter((q) => q.item === undefined);
  for (const q of loose.slice(0, maxReasons)) open.push(`${q.kind}: ${q.reason}`);
  if (loose.length > maxReasons) open.push(`${loose.length - maxReasons} more questions about the whole record`);
  if (items.size !== count) open.push(`it says the list has ${count} items, and ${items.size} are there`);
  if (commission === null) open.push("nobody said which scopes are in force");
  return {
    itemsById: items,
    rowsById: rows,
    use: new Map(whole.history.map((r) => [r.id, r])),
    out,
    lines: new Map(report.lines.map((l) => [l.id, l])),
    totals: report.totals,
    asked: new Map(report.toClarify.filter((q) => q.item !== undefined).map((q) => [q.item, q.reason])),
    open: open.map((reason) => `${name}: ${reason}`),
  };
}

/** What the drawings state, by object and property, with what is open about each. */
function readFacts(evidence) {
  if (evidence === null) return null;
  const report = reviewEvidence(evidence);
  const about = new Map();
  const general = report.gaps.map((g) => `${g.sheet ?? "the sheets"}: ${g.reason}`);
  for (const q of report.toClarify) {
    if (!q.objects.length) general.push(q.reason);
    for (const id of q.objects) about.set(id, [...(about.get(id) ?? []), q]);
  }
  const stated = new Map();
  for (const f of report.facts) stated.set(f.object, [...(stated.get(f.object) ?? []), f]);
  return {
    byKey: new Map(report.facts.map((f) => [factKey(f), f])),
    stated,
    objects: new Map(report.objects.map(({ id, level, mark }) => [id, { level, mark }])),
    confirmations: new Map(report.confirmations.map((c) => [c.id, c])),
    about,
    general,
    noList: report.gaps.some((g) => g.sheet === null),
  };
}

// ---- What came in between ----

/**
 * Every state of the host file from the first to the last. AF58's own list takes each event, so a used id, a
 * text that is not the one named and a step that was already made are judged there and not again here.
 */
function materialStates(before, after, events, stop) {
  if (events === null) {
    stop("nobody said whether the host file had other versions in between");
    return [];
  }
  const rounds = openRounds({ entry: PLAN, files: { [PLAN]: before.plan, [MATERIAL]: before.host } }, { tool: TOOL });
  const last = digest(after.host);
  const taken = new Map();
  const states = [];
  let held = digest(before.host);
  for (const event of events) {
    fields(event, "material", ["id", "tool", "file", "from", "to"], ["text"]);
    texts(event, "material", ["id", "tool", "file", "from", "to"]);
    // Sent again it is the same step, and the state it led to may be long past.
    if (same(taken.get(event.id), event)) continue;
    const step = { ...event, text: event.text ?? (event.to === last ? after.host : undefined) };
    const no = (why) => stop(`material event ${event.id} ${why}`);
    if (!taken.has(event.id) && event.from !== held) {
      no("does not follow the version before it. One is missing or out of order");
      break;
    }
    const { answer, reason } = rounds.handle(step);
    if (answer !== "no-task" || reason.code !== "not-read") {
      no(`was not taken: ${reason.code}`);
      break;
    }
    taken.set(event.id, event);
    held = event.to;
    states.push(step.text);
  }
  if (held !== last) stop("the material events do not lead to the later host file");
  return states.slice(0, -1).flatMap((text, i) => {
    const name = `version ${i + 1} in between`;
    try {
      return [{ name, host: readHost(text, name) }];
    } catch (error) {
      stop(error.message);
      return [];
    }
  });
}

/** The checks that still count. Neither the order of the list nor sending one again brings one back. */
function readChecks(entries, first, value, stop) {
  const byId = new Map();
  const twice = new Set();
  for (const entry of entries) {
    const withdrawal = entry?.kind === "withdrawn";
    check(withdrawal || entry?.kind === "checked", "a check has kind checked or withdrawn");
    fields(entry, "check", ["id", "kind", "by", ...(withdrawal ? ["check"] : ["line", "parts", "value", "saw"])]);
    texts(entry, "check", ["id", "by", withdrawal ? "check" : "line"]);
    if (!withdrawal) {
      list(entry.parts, `${entry.id}.parts`, PARTS.length, 1);
      check(
        entry.parts.every((p) => PARTS.includes(p)),
        `${entry.id}.parts: expected ${PARTS.join(", ")}`,
      );
      if (entry.value !== null) amount(entry, entry.id);
      fields(entry.saw, `${entry.id}.saw`, ["plan", "host"]);
      texts(entry.saw, `${entry.id}.saw`, ["plan", "host"]);
    }
    const known = byId.get(entry.id) ?? [];
    if (known.some((e) => same(e, entry))) continue;
    if (known.length) twice.add(entry.id);
    byId.set(entry.id, [...known, entry]);
  }
  const all = [...byId.values()].flat();
  const gone = new Set(all.filter((e) => e.kind === "withdrawn").map((e) => e.check));
  for (const id of gone)
    if (!byId.get(id)?.some((e) => e.kind === "checked")) stop(`the check ${id} was withdrawn and is not in the log`);
  return all
    .filter((e) => e.kind === "checked")
    .map((c) => {
      const why = twice.has(c.id)
        ? "its id was given to two different entries"
        : gone.has(c.id)
          ? "it was withdrawn"
          : !same(c.saw, first)
            ? "it looked at another draft or host file than the earlier one here"
            : !equal(c.value, value(c.line))
              ? `it was given for ${c.value}, and the line said ${value(c.line) ?? "nothing"}`
              : null;
      return { ...c, why };
    });
}
const equal = (a, b) => (a === null || b === null || b === undefined ? a === b : total([a]) === total([b]));

// ---- The plan ----

// What face.mjs reads for itself, or what cannot change how much of a wall face there is. Anything else may
// stand against the face. A roof is not here, because a request may say that the top is level in spite of it.
const noBearing = ["room", "let", "plan", "zone", "place", "dim", "section", "route"];
const openings = ["door", "window", "opening"];
const readByFace = new Set(["wall", ...openings, ...noBearing]);
const levelOf = (request) => request.level ?? 1;

/**
 * What limits the clear height of each storey: its own `height`, `slab` and `clear` and the slab over it. The
 * compiler keeps them under `_ceiling`, and neither the revision sheet nor face.mjs reads them.
 */
function ceilings(plan) {
  const { levels } = resolvePlan(plan);
  const own = levels.map(({ ir }) => {
    const { slab, height, clearHeight } = ir?._ceiling ?? {};
    return { slab, height, clearHeight };
  });
  return new Map(levels.map(({ level }, i) => [level, { ...own[i], over: own[i + 1]?.slab }]));
}

/** Both drafts side by side: the rows of R401, how the walls pair and a measurement of every face. */
function readPlans(before, after, names, stop) {
  const index = { rows: new Map(), other: new Map(), openings: new Map(), walls: new Map() };
  const add = (map, key, value) => (map.has(key) ? map.get(key).push(value) : map.set(key, [value]));
  const walls = compareWalls(before, after);
  for (const g of walls.gaps.slice(0, maxReasons))
    stop(`the plans: ${[g.side, g.level, g.reason].filter((v) => v !== undefined && v !== null).join(", ")}`);
  for (const row of walls.rows)
    for (const id of new Set([...row.before, ...row.after].map((w) => w.id)))
      add(index.walls, JSON.stringify([row.level, id]), row);
  let table = null;
  try {
    table = revisionTable({
      now: { file: names.after, source: after },
      was: { file: names.before, source: before },
      brief: { file: "recheck", value: { revision: "after", parent: "before", reason: "recheck" } },
    });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    stop(`no revision rows: ${error.message}`);
  }
  for (const row of table?.changes ?? []) add(index.rows, JSON.stringify([row.level, row.kind, row.object]), row);
  // A wall can reach a roof of any storey.
  for (const row of [...(table?.changes ?? []), ...(table?.unpaired ?? [])])
    if (!readByFace.has(row.kind)) add(index.other, row.kind === "roof" ? "roof" : row.level, row.no);
  // These have no id, so nothing says which wall the one that changed is in.
  for (const row of table?.unpaired ?? []) if (openings.includes(row.kind)) add(index.openings, row.level, row.no);
  const [low, high] = table ? [before, after].map(ceilings) : [new Map(), new Map()];
  const clear = new Set([...low.keys()].filter((level) => !same(low.get(level), high.get(level))));
  const measured = new Map();
  const measure = (plan, request) => {
    const key = JSON.stringify([plan === before, request]);
    if (!measured.has(key)) measured.set(key, measureFace(plan, request));
    return measured.get(key);
  };
  return { ...index, clear, table, measure, identical: before === after };
}

/** All that stands behind one figure. What does not bear on it is left out, such as the height for a length. */
function restsOn(report, figure) {
  const [basis] = report.bases;
  const mm = { length: basis.lengthMm, gross: basis.grossMm2, net: basis.netMm2 }[figure];
  if (mm === null) return { mm, why: (basis.pending[0] ?? { reason: "no figure" }).reason };
  // The wall itself, its thickness and its line are compared by wall-changes.mjs.
  const on = { length: basis.lengthMm };
  if (figure !== "length") Object.assign(on, { height: report.height, top: report.top, gross: basis.grossMm2 });
  const ids = basis.deductions.map((d) => d.id);
  if (figure === "net") Object.assign(on, { openings: basis.deductions, net: basis.netMm2 });
  return { mm, on, ids: figure === "net" ? ids : [] };
}

/** Is the written value the plan's figure in mm or mm², rounded to the decimals it was written with? */
const perUnit = { length: { mm: 1n, m: 1000n }, area: { mm2: 1n, m2: 1_000_000n } };
function agrees(mm, figure, { value, unit }) {
  const scale = perUnit[figure === "length" ? "length" : "area"][unit];
  if (scale === undefined) return undefined;
  // Everything in millionths of a mm or mm².
  const off = BigInt(Math.round(mm * 1000)) * 1000n - millionths(value) * scale;
  const last = 10n ** BigInt(6 - (value.split(".")[1] ?? "").length) * scale;
  return (off < 0n ? -off : off) * 2n <= last;
}

// ---- One line, part by part ----

/** Reasons for one part. Without any, the earlier check of it can be referred to. */
function part() {
  const reasons = [];
  const say = (verdict, reason, rows = []) => {
    if (!reasons.some((r) => r.verdict === verdict && r.reason === reason))
      reasons.push({ verdict, reason, ...(rows.length && clip("rows", [...new Set(rows)])) });
  };
  return {
    again: (reason, rows) => say(AGAIN, reason, rows),
    unsure: (reason, rows) => say(UNSURE, reason, rows),
    reasons,
  };
}
const worst = (reasons) => [AGAIN, UNSURE].find((verdict) => reasons.some((r) => r.verdict === verdict)) ?? REFER;
const done = (reasons) => ({
  verdict: worst(reasons),
  reasons: reasons.slice(0, maxReasons),
  ...(reasons.length > maxReasons && { reasonsLeftOut: reasons.length - maxReasons }),
});

function geometry(out, id, was, now, plans, texts) {
  const [a, b] = [was.faces.get(id), now.faces.get(id)];
  if (!a || !b) {
    if (a || b) out.again(`its face is named only ${a ? "before" : "now"}`);
    else if (!plans.identical) out.unsure("no face is named for it, and the plan is another one");
    return;
  }
  if (!same(a, b)) out.again("the request measures something else now");
  const results = [
    [texts.before, a, was, "before"],
    [texts.after, b, now, "now"],
  ].map(([text, face, host, when]) => {
    const found = restsOn(plans.measure(text, face.request), face.figure);
    if (found.mm === null) out.unsure(`no ${face.figure} ${when}: ${found.why}`);
    else figureFits(found.mm, face.figure, host, when);
    return found;
  });
  const { request, figure } = b;
  const level = levelOf(request);
  const pairsOf = (wall) => plans.walls.get(JSON.stringify([request.level, wall])) ?? [];
  const only = (found) => (found.length === 1 && found[0].match === "matched" ? found[0] : null);
  const pairs = pairsOf(request.wall);
  const pair = only(pairs);
  if (!pair) {
    const how = pairs.map((p) => `${p.match}, ${p.reason}`).slice(0, 2);
    out.unsure(`which wall ${request.wall} is now is not settled${how.length ? `: ${how.join("; ")}` : ""}`);
  }
  const rowsOf = (kind, object, bears = () => true) =>
    (plans.rows.get(JSON.stringify([level, kind, object])) ?? []).filter((r) => bears(r.field)).map((r) => r.no);
  const bears = (field) => figure !== "length" || field !== "height";
  const notHeight = (field) => field !== "height";
  const cited = [
    ...rowsOf("wall", request.wall, bears),
    ...[...new Set(results.flatMap((r) => r.ids ?? []))].flatMap((o) => openings.flatMap((kind) => rowsOf(kind, o))),
  ];
  const [x, y] = results;
  const differ = x.on && y.on ? Object.keys(y.on).filter((k) => !same(x.on[k], y.on[k])) : [];
  const fieldsOf = (p) => ["value", "basis", "unknown"].flatMap((l) => (p?.[l] ?? []).map((f) => f.field));
  const fields = fieldsOf(pair).filter(bears);
  const changed = [...new Set([...differ, ...fields.map((f) => `the wall's ${f}`)])];
  if (changed.length) out.again(`changed: ${changed.join(", ")}`, cited);
  else if (cited.length) out.again("the revision sheet lists a change to the wall or to an opening in it", cited);
  // An end is often half the thickness of the wall it meets, written down as a number that does not follow.
  for (const wall of new Set(request.bases[0].ends.flatMap((e) => e.meets ?? []))) {
    const met = only(pairsOf(wall));
    if (!met || fieldsOf(met).some(notHeight))
      out.again(`${wall}, where an end stops, is not the wall it was`, rowsOf("wall", wall, notHeight));
  }
  const loose = plans.openings.get(level) ?? [];
  if (figure === "net" && loose.length)
    out.again("an opening without an id changed on this storey, and it may be in this wall", loose);
  if (figure !== "length" && plans.clear.has(level))
    out.again("the clear height or a slab of this storey changed, and the measurement does not read them");
  // A column or a cupboard against the face is not taken off, and the script cannot see whether it stands there.
  const other = [...(plans.other.get(level) ?? []), ...(plans.other.get("roof") ?? [])];
  if (figure !== "length" && other.length)
    out.again("something changed on this storey or in a roof that the measurement does not read", other);

  function figureFits(mm, name, host, when) {
    const line = host.lines.get(id);
    const counted = line?.counted.map((r) => host.rowsById.get(r)) ?? [];
    if (!counted.length || line.value === null) return;
    // What a person wrote may leave out something else than the plan does, so neither figure proves the other.
    const hand = counted.find((r) => r.kind !== "measured");
    if (hand) return out.unsure(`${hand.id} is ${hand.kind}, and it is not compared with the plan`);
    const fits = agrees(mm, name, line);
    if (fits === undefined) out.unsure(`a ${name} in ${line.unit} is not compared with the plan`);
    else if (!fits) out.again(`${line.value} ${line.unit} is not what the plan gives ${when}`);
  }
}

const settled = new Set(["stated", "confirmed", "changed"]);

function construction(out, id, was, now, asCheck) {
  const [a, b] = [was.relies.get(id), now.relies.get(id)];
  if (!a || !b) return out.unsure("nobody said which details it relies on");
  const keys = a.map(factKey).sort();
  if (!same(keys, b.map(factKey).sort())) out.again("it relies on other details now");
  if (!a.length && !b.length) return;
  if (!was.facts || !now.facts) return out.unsure("there is no record of the details");
  for (const [{ facts }, when] of [
    [was, "before"],
    [now, "now"],
  ])
    if (facts.general.length)
      out.unsure(
        `the sheets were not settled ${when}: ${facts.general[0]}${facts.general.length > 1 ? ` and ${facts.general.length - 1} more` : ""}`,
      );
  // Nobody said that the line rests on the other things the sheets state of its objects. A new one may still matter.
  for (const object of new Set(a.map((f) => f.object)))
    for (const f of now.facts.stated.get(object) ?? []) {
      const old = was.facts.byKey.get(factKey(f));
      if (!keys.includes(factKey(f)) && !(old && ["status", "value", "unit"].every((n) => old[n] === f[n])))
        out.again(`the sheets state another ${f.property} of ${object} now`);
    }
  for (const k of keys) {
    const [object, property] = JSON.parse(k);
    const name = `${property} of ${object}`;
    const [x, y] = [was.facts.byKey.get(k), now.facts.byKey.get(k)];
    if (!x || !settled.has(x.status) || x.sourcesLeftOut) {
      out.unsure(`${name} was not settled before`);
      continue;
    }
    if (!same(was.facts.objects.get(object), now.facts.objects.get(object)))
      out.again(`${object} has another storey or mark now`);
    if (!y || y.status === "withdrawn") {
      out.again(`no current sheet states ${name}`);
      continue;
    }
    if (!settled.has(y.status) || y.sourcesLeftOut) {
      out.unsure(`${name} is not settled now: ${y.status}`);
      continue;
    }
    if (x.value !== y.value || x.unit !== y.unit)
      out.again(`${name} was ${x.value} ${x.unit} and is ${y.value} ${y.unit}`);
    const words = (f) => f.sources.map((s) => JSON.stringify([s.kind, s.note ?? null])).sort();
    if (!same(new Set(words(x)), new Set(words(y)))) out.again(`${name} is stated in other words now`);
    const lost = x.confirmedBy.filter((c) => !now.facts.confirmations.get(c)?.holds);
    if (lost.length) out.again(`${name} was confirmed by ${lost[0]}, which does not hold now`);
    const { holds, reason } = asCheck.byKey.get(k) ?? { reason: "it could not be followed to the current sheets" };
    if (!holds) out.again(`${name}: ${reason}`);
    const asked = asCheck.about.get(object)?.find((q) => q.property === undefined || q.property === property);
    if (asked) out.unsure(`${object}: ${asked.reason}`);
  }
}

/**
 * Put to evidence.mjs what the earlier check had in front of it, as a confirmation of its own. It knows which
 * reissues keep a detail, which callouts came back and which page numbers moved.
 */
function asConfirmations(was, now) {
  const byKey = new Map();
  const none = { byKey, about: new Map() };
  if (!was.facts || !now.facts) return none;
  const added = [];
  let n = 0;
  for (const k of new Set([...was.relies.values()].flat().map(factKey))) {
    const fact = was.facts.byKey.get(k);
    if (!fact || !settled.has(fact.status) || fact.sourcesLeftOut || !now.facts.objects.has(fact.object)) continue;
    while (now.facts.confirmations.has(`earlier ${n}`)) n++;
    const places = fact.sources.flatMap((s) => [s, ...(s.carriedTo ? [s.carriedTo] : [])]);
    added.push({
      id: `earlier ${n++}`,
      object: fact.object,
      property: fact.property,
      value: fact.value,
      unit: fact.unit,
      saw: places.map(({ sheet, revision, at }) => ({ sheet, revision, at })),
      by: "the earlier check",
    });
  }
  try {
    const { evidence } = now;
    const facts = readFacts({ ...evidence, confirmations: [...evidence.confirmations, ...added] });
    for (const c of added) byKey.set(factKey(c), facts.confirmations.get(c.id));
    return { byKey, about: facts.about };
  } catch {
    // Past a limit of evidence.mjs. Nothing was followed, so nothing holds.
    return none;
  }
}

function method(out, id, was, now) {
  const [a, b] = [was, now].map((h) => h.methods.find((m) => m.id === h.itemsById.get(id).method));
  if (!a || !b) out.unsure(`no rule is given for the method ${a ? "now" : "before"}`);
  else if (!same(a, b)) out.again(`the method ${b.id} is revision ${b.revision} now, and it was ${a.revision}`);
}

function scope(out, id, was, now) {
  const { scope: name } = now.itemsById.get(id);
  const [a, b] = [was, now].map((h) => h.commission?.scopes.find((s) => s.id === name));
  if (!b) out.unsure(`nobody said that ${name} is in force`);
  else if (!a) out.again(`${name} was not in force before`);
  else if (!same(a, b)) out.again(`${name} covers something else now`);
}

function figures(out, id, was, now) {
  const [x, y] = [was.itemsById.get(id), now.itemsById.get(id)];
  if (!same(x, y)) out.again("the item under this name is another thing now");
  const [a, b] = [was.lines.get(id), now.lines.get(id)];
  const fixed = (l) => l && ["counted", "zero", "excluded"].includes(l.status);
  if (!fixed(a)) out.unsure(`its figure was not settled before${a ? `: ${was.asked.get(id)}` : ""}`);
  if (!fixed(b)) out.unsure(`its figure is not settled now${b ? `: ${now.asked.get(id)}` : ""}`);
  if (!fixed(a) || !fixed(b)) return;
  if (a.status !== b.status || !equal(a.value, b.value))
    out.again(`it was ${a.status} ${a.value ?? ""} and is ${b.status} ${b.value ?? ""}`.replace(/ +/g, " ").trim());
  // A figure read off the next draft is a new row. What it says has to be the same.
  const told = (h, l) =>
    [...l.counted, ...l.excluded]
      .map((r) => {
        const { id: own, drafts: _, ...row } = h.rowsById.get(r);
        return JSON.stringify(Object.entries(row.kind === "measured" ? row : { ...row, own }).sort());
      })
      .sort();
  if (!same(told(was, a), told(now, b)) || a.confirmedBy !== b.confirmedBy)
    out.again("another row, source or person stands behind it");
}

const hostParts = { construction, method, scope, record: figures };

// ---- The report ----

/**
 * `before` and `after` are { plan, host }, the texts of a draft and of its host file. `log` is the text of
 * { materials, checks }: the versions of the host file in between, or null, and every check and withdrawal.
 */
export function recheck({ before, after, log, names = { before: "before.arch", after: "after.arch" } }) {
  const [was, now] = [readHost(before.host, "the earlier host file"), readHost(after.host, "the later host file")];
  for (const { plan } of [before, after]) check(typeof plan === "string", "a plan is missing");
  check(was.project === now.project, "the two host files are for different projects");
  const given = parsed(log, "the log");
  fields(given, "the log", ["materials", "checks"]);
  if (given.materials !== null) list(given.materials, "materials", limits.materials);
  list(given.checks, "checks", limits.checks);

  // Any of these leaves open how far the change goes, so every line goes back.
  const whole = new Set();
  const stop = (reason) => whole.add(reason);
  for (const reason of [...was.open, ...now.open]) stop(reason);
  for (const [host, name] of [
    [was, "earlier"],
    [now, "later"],
  ])
    if (host.facts?.noList) stop(`the ${name} host file has no list of the sheets to expect`);
  order(was.quantities, now.quantities, before.plan === after.plan, stop);
  for (const { id } of was.commission?.scopes ?? [])
    if (now.commission && !now.commission.scopes.some((s) => s.id === id) && !now.out.has(id))
      stop(`the scope ${id} is gone, and nobody said it was withdrawn`);
  const plans = readPlans(before.plan, after.plan, names, stop);
  const between = materialStates(before, after, given.materials, stop);
  for (const { name, host } of between) {
    for (const reason of host.open) stop(reason);
    if (host.facts?.noList) stop(`${name} has no list of the sheets to expect`);
    if (host.project !== now.project) stop(`${name} is for another project`);
  }
  const digests = { before: seen(before), after: seen(after) };
  const checks = readChecks(given.checks, digests.before, (id) => was.lines.get(id)?.value, stop);
  const checksOf = new Map();
  for (const c of checks) {
    if (!was.itemsById.has(c.line)) c.why ??= "no item of the earlier list has this name";
    checksOf.set(c.line, [...(checksOf.get(c.line) ?? []), c]);
  }

  const steps = [...between.map(({ host }) => ({ host, mid: true })), { host: now, mid: false }];
  for (const step of steps) step.asCheck = asConfirmations(was, step.host);
  const things = new Map([...now.itemsById.values()].map((i) => [thing(i), i.id]));
  const lines = [...new Set([...was.itemsById.keys(), ...now.itemsById.keys()])].map((id) => {
    const [x, y] = [was.itemsById.get(id), now.itemsById.get(id)];
    // Moved into a withdrawn scope, a line is not withdrawn. Its own scope may still want it.
    const gone = [x, y].every((item) => !item || now.out.has(item.scope));
    const state = gone ? "withdrawn" : !x ? "new" : !y ? "removed" : "kept";
    const parts = Object.fromEntries(ALL.map((name) => [name, part()]));
    if (x && y && !gone) {
      geometry(parts.geometry, id, was, now, plans, { before: before.plan, after: after.plan });
      for (const { host } of between) {
        const [a, b] = [was.faces.get(id), host.faces.get(id)];
        if (!same(a, b))
          parts.geometry.again(
            `in between, ${!b ? "no face was named for it" : !a ? "a face was named for it" : "the request measured something else"}`,
          );
      }
      for (const { host, mid, asCheck } of steps)
        for (const [name, judge] of Object.entries(hostParts)) {
          const found = mid ? part() : parts[name];
          if (host.itemsById.has(id)) judge(found, id, was, host, asCheck);
          else found.again("it was off the list");
          // It went and came back, so the earlier check had already lapsed.
          if (mid && found.reasons.length) parts[name].again(`in between, ${found.reasons[0].reason}`);
        }
      looked(parts, checksOf.get(id) ?? [], was.relies.get(id)?.length === 0);
    } else {
      const other = !y && things.get(thing(x));
      const why = gone
        ? `${(y ?? x).scope} was withdrawn`
        : !x
          ? "it is not on the earlier list, so nobody checked it"
          : `it is not on the list now${other ? `. ${other} may be the same thing` : ", and its scope is in force"}`;
      for (const name of ALL) parts[name].again(why);
    }
    if (whole.size) parts.record.unsure("the whole list goes back, for the reasons under wholeList");
    const judged = Object.fromEntries(ALL.map((name) => [name, done(parts[name].reasons)]));
    const verdict = worst(ALL.flatMap((name) => parts[name].reasons));
    const side = (host) => {
      const line = host.lines.get(id);
      return host.itemsById.has(id) ? { status: line?.status ?? "withdrawn", value: line?.value ?? null } : null;
    };
    return { ...(y ?? x), state, verdict, before: side(was), after: side(now), parts: judged };
  });
  const cited = new Set(lines.flatMap((l) => l.parts.geometry.reasons.flatMap((r) => r.rows ?? [])));
  const revised = plans.table ? [...plans.table.changes, ...plans.table.unpaired] : [];
  const byId = new Map(lines.map((l) => [l.id, l]));

  const toCheck = lines.filter((l) => l.state !== "withdrawn" && l.verdict !== REFER).map((l) => l.id);
  return {
    project: now.project,
    drafts: { before: was.quantities.draft, after: now.quantities.draft },
    // What a check of each draft has to name in `saw`.
    seen: digests,
    approves: "nothing",
    wholeList: [...whole].slice(0, 20),
    ...(whole.size > 20 && { wholeListLeftOut: whole.size - 20 }),
    checks: checks.map(({ why, ...c }) => ({ ...c, ...conclusion(c, why, byId.get(c.line)) })),
    lines,
    toCheck,
    // Only what is still commissioned. A withdrawn line stays above and in `history`.
    handOver: handOver(now.totals, toCheck, was, now),
    history: [
      ...[...now.use.values()].map((r) => (now.out.has(r.of.scope) ? { ...r, use: "withdrawn" } : r)),
      ...[...was.use.values()].filter((r) => !now.use.has(r.id)).map((r) => ({ ...r, use: "earlier host file only" })),
      // The same row id with other content is two rows, and the earlier one is not overwritten.
      ...[...was.rowsById.values()]
        .filter((r) => now.rowsById.has(r.id) && !same({ ...r, drafts: 0 }, { ...now.rowsById.get(r.id), drafts: 0 }))
        .map((r) => ({ ...r, use: "earlier content of this row" })),
    ],
    // The rows of the revision sheet that a line names, and how many others that sheet has.
    revision: revised
      .filter((r) => cited.has(r.no))
      .map(({ no, before_shown, after_shown, only_before, only_after, sources = [] }) => ({
        no,
        before: before_shown ?? `${only_before.count} without an id`,
        after: after_shown ?? `${only_after.count} without an id`,
        sources,
      })),
    revisionOthers: revised.filter((r) => !cited.has(r.no)).length,
  };
}

/**
 * The totals, each open while a line waits that is in it or was in it. A line that left its stage, method or unit, or
 * the list, holds back the total it left. Where it was the only one, that total stays and says so.
 */
function handOver(totals, waiting, was, now) {
  const keyOf = ({ stage, method, unit }) => JSON.stringify([stage, method, unit]);
  const groups = new Map(totals.map((t) => [keyOf(t), { ...t, waits: new Set() }]));
  for (const id of waiting)
    for (const item of [now.lines.get(id), was.itemsById.get(id)]) {
      if (!item) continue;
      const { stage, method, unit } = item;
      const key = keyOf(item);
      if (!groups.has(key))
        groups.set(key, { stage, method, unit, total: null, countedSoFar: decimal(0n), waits: new Set() });
      groups.get(key).waits.add(id);
    }
  return [...groups.values()].map(({ waits, total: sum, ...t }) => ({
    ...t,
    total: waits.size ? null : sum,
    ...clip("toCheck", [...waits]),
  }));
}
const thing = ({ id: _, ...rest }) => JSON.stringify(Object.entries(rest).sort());

/** The later draft has to be the last one, and the next after the one that was checked. */
function order(was, now, samePlan, stop) {
  const [from, to] = [was.draft, now.draft].map((d) => now.drafts.indexOf(d));
  if (from < 0) return stop(`the later host file does not know draft ${was.draft}`);
  if (to < now.drafts.length - 1) stop(`${now.draft} is not the last draft, so the checks since then count`);
  if (from === to && !samePlan) stop(`two different plans are both called draft ${now.draft}`);
  if (to < from) stop(`draft ${now.draft} came before draft ${was.draft}`);
  if (to > from + 1) stop(`draft ${now.drafts[from + 1]} lies between the two and was not compared`);
}

/** What nobody looked at has to be looked at now. */
function looked(parts, checks, noDetails) {
  const good = checks.filter((c) => !c.why);
  const other = checks.find((c) => c.why && /^it was given for/.test(c.why));
  if (other) parts.record.again(`the check ${other.id}: ${other.why}`);
  if (!good.length)
    return parts.record.again(
      checks.length ? `no earlier check stands. ${checks[0].id}: ${checks[0].why}` : "nobody checked it before",
    );
  for (const name of PARTS)
    if (!good.some((c) => c.parts.includes(name)) && !(name === "construction" && noDetails))
      parts[name].again("no earlier check looked at this");
}

/** One earlier check, judged by the parts it looked at and by what every check leans on. */
function conclusion({ parts }, why, line) {
  if (why) return { verdict: AGAIN, reasons: [why] };
  const own = ALL.filter((name) => parts.includes(name) || name === "scope" || name === "record").map((n) => [
    n,
    line.parts[n],
  ]);
  const verdict = [AGAIN, UNSURE].find((v) => own.some(([, p]) => p.verdict === v)) ?? REFER;
  return { verdict, reasons: own.flatMap(([n, p]) => p.reasons.map((r) => `${n}: ${r.reason}`)) };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(
      args.length === 5,
      "usage: node recheck.mjs <before.arch> <before.json> <after.arch> <after.json> <log.json>",
    );
    const [plan, host, nextPlan, nextHost, log] = args.map((file) => readText(file, maxText * 3));
    const report = recheck({
      before: { plan, host },
      after: { plan: nextPlan, host: nextHost },
      log,
      names: { before: basename(args[0]), after: basename(args[2]) },
    });
    out(JSON.stringify(report, null, 2));
    // A line to look at again is work to do, so a script must not read past it.
    return report.toCheck.length || report.wholeList.length ? 1 : 0;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
