// node tools/quantity-review/evidence.mjs <record.json>
// A detail was reissued. Find every object that relies on it, keep the others, and list what has to be
// asked. The host supplies each statement with its place and scope. No free text is read for meaning.
import { readFileSync, statSync } from "node:fs";
import { isMain } from "../solver-host/native.mjs";
import { check } from "../solver-host/review.mjs";

const maxText = 262_144;
const maxRows = 5000;
const maxShown = 20;
const maxSources = 50;
const limits = {
  issues: 200,
  objects: 500,
  drawn: 1000,
  references: 1000,
  moves: 200,
  statements: 1000,
  confirmations: 500,
};

// Lengths and areas compare after conversion. Counts never turn into lengths.
const units = {
  mm: ["length", 1],
  m: ["length", 1000],
  in: ["length", 25.4],
  ft: ["length", 304.8],
  mm2: ["area", 1],
  m2: ["area", 1_000_000],
  layer: ["layers", 1],
  piece: ["pieces", 1],
  deg: ["angle", 1],
  code: ["code", 1],
};
const onDrawing = new Set(["drawn", "note", "schedule"]);
const kinds = new Set([...onDrawing, "inferred", "host default"]);

const key = (...parts) => JSON.stringify(parts);
const placeKey = ({ sheet, revision, at }) => key(sheet, revision, at);
const where = ({ sheet, revision, at }) => `${at} on ${sheet} revision ${revision}`;

// ---- Reading the record ----

const isText = (s) => typeof s === "string" && s.length > 0 && s.length <= 80 && !/\p{Cc}/u.test(s);
function fields(object, name, required, optional = []) {
  check(object && typeof object === "object" && !Array.isArray(object), `${name}: expected an object`);
  for (const field of required) check(Object.hasOwn(object, field), `${name}.${field} missing`);
  const extra = Object.keys(object).find((f) => !required.includes(f) && !optional.includes(f));
  check(extra === undefined, `unsupported field on ${name}: ${String(extra).slice(0, 32)}`);
}
const texts = (object, name, names) => {
  for (const field of names) check(isText(object[field]), `${name}.${field}: expected a short text`);
};
function place(value, name, revision = true) {
  fields(value, name, revision ? ["sheet", "revision", "at"] : ["sheet", "at"], revision ? [] : ["revision"]);
  texts(value, name, Object.keys(value));
}
function ids(items, name) {
  check(new Set(items.map((i) => i.id)).size === items.length, `two ${name} share an id`);
  return new Map(items.map((i) => [i.id, i]));
}
function quantity(row, name) {
  check(typeof row.unit === "string" && Object.hasOwn(units, row.unit), `${name}.unit: unsupported unit`);
  const good = row.unit === "code" ? isText(row.value) : Number.isFinite(row.value);
  check(good, `${name}.value does not fit its unit`);
}

function validate(record) {
  const lists = Object.keys(limits);
  fields(record, "record", ["project", ...lists], ["expected"]);
  texts(record, "record", ["project"]);
  for (const name of lists)
    check(
      Array.isArray(record[name]) && record[name].length <= limits[name],
      `${name}: expected up to ${limits[name]}`,
    );
  const { expected, issues, objects, drawn, references, moves, statements, confirmations } = record;
  if (expected !== undefined)
    check(
      Array.isArray(expected) && expected.length <= limits.issues && expected.every(isText),
      "unsupported expected",
    );
  for (const issue of issues) {
    fields(issue, "issue", ["sheet", "revision", "received"], ["replaces"]);
    texts(issue, "issue", ["sheet", "revision"]);
    check(typeof issue.received === "boolean", "issue.received: expected true or false");
    if (issue.replaces !== undefined) {
      fields(issue.replaces, "issue.replaces", ["sheet", "revision"]);
      texts(issue.replaces, "issue.replaces", ["sheet", "revision"]);
    }
  }
  check(new Set(issues.map((i) => key(i.sheet, i.revision))).size === issues.length, "one revision is listed twice");
  for (const object of objects) {
    fields(object, "object", ["id", "level"], ["mark"]);
    texts(object, "object", ["id", ...(object.mark === undefined ? [] : ["mark"])]);
    check(Number.isInteger(object.level), `${object.id}.level: expected a whole number`);
  }
  const known = ids(objects, "objects");
  const object = (id, name) => check(known.has(id), `${name} names an unknown object ${String(id).slice(0, 32)}`);
  for (const row of drawn) {
    fields(row, "drawn", ["in"], ["object"]);
    place(row.in, "drawn.in");
    if (row.object !== undefined) object(row.object, "drawn");
  }
  for (const row of references) {
    fields(row, "reference", ["in", "to"], ["object"]);
    place(row.in, "reference.in");
    place(row.to, "reference.to", false);
    if (row.object !== undefined) object(row.object, "a reference");
  }
  for (const row of moves) {
    fields(row, "move", ["from", "to"], ["checkedBy"]);
    place(row.from, "move.from");
    place(row.to, "move.to");
    if (row.checkedBy !== undefined) texts(row, "move", ["checkedBy"]);
  }
  check(new Set(moves.map((m) => placeKey(m.from))).size === moves.length, "one place moves twice");
  for (const row of statements) {
    fields(row, "statement", ["id", "in", "property", "value", "unit", "kind"], ["scope", "note"]);
    texts(row, "statement", ["id", "property", ...(row.note === undefined ? [] : ["note"])]);
    place(row.in, `${row.id}.in`);
    quantity(row, row.id);
    check(kinds.has(row.kind), `${row.id}.kind: unsupported kind`);
    if (row.scope === undefined) continue;
    fields(row.scope, `${row.id}.scope`, [], ["objects", "referring", "except"]);
    const { objects: named, referring, except = [] } = row.scope;
    check((named === undefined) !== (referring === undefined), `${row.id}.scope: expected objects or referring`);
    if (named === undefined) check(referring === true, `${row.id}.scope.referring: expected true`);
    for (const list of [named ?? [], except]) {
      check(Array.isArray(list) && list.length <= limits.objects, `${row.id}.scope: expected a list of objects`);
      for (const id of list) object(id, `${row.id}.scope`);
    }
    check(named === undefined || named.length > 0, `${row.id}.scope: names no object`);
    const both = except.find((id) => named?.includes(id));
    check(both === undefined, `${row.id}.scope: ${both} is both named and left out`);
  }
  ids(statements, "statements");
  for (const row of confirmations) {
    fields(row, "confirmation", ["id", "object", "property", "value", "unit", "saw", "by"]);
    texts(row, "confirmation", ["id", "property", "by"]);
    object(row.object, row.id);
    quantity(row, row.id);
    check(
      Array.isArray(row.saw) && row.saw.length > 0 && row.saw.length <= maxSources,
      `${row.id}.saw: expected 1 to ${maxSources} places`,
    );
    for (const at of row.saw) place(at, `${row.id}.saw`);
  }
  ids(confirmations, "confirmations");
  const listed = new Map(issues.map((i) => [key(i.sheet, i.revision), i]));
  const issued = (at, name) => {
    const issue = listed.get(key(at.sheet, at.revision));
    check(issue, `${name}: ${at.sheet} revision ${at.revision} is not listed`);
    return issue;
  };
  for (const row of [...drawn, ...references, ...statements])
    check(
      issued(row.in, row.id ?? "a place").received,
      `${row.in.sheet} revision ${row.in.revision} was never received`,
    );
  for (const row of moves) for (const at of [row.from, row.to]) issued(at, "a move");
}

// ---- Which revision is current ----

// Only what the host says replaces what. A later letter or a higher number proves nothing.
function currentIssues({ issues }) {
  const all = new Map(issues.map((i) => [key(i.sheet, i.revision), i]));
  const replacedBy = new Map();
  for (const issue of issues) {
    if (!issue.replaces) continue;
    const old = key(issue.replaces.sheet, issue.replaces.revision);
    replacedBy.set(old, [...(replacedBy.get(old) ?? []), issue]);
  }
  const heads = new Map();
  for (const issue of issues)
    if (!replacedBy.has(key(issue.sheet, issue.revision)))
      heads.set(issue.sheet, [...(heads.get(issue.sheet) ?? []), issue]);
  const problems = [];
  for (const sheet of new Set(issues.map((i) => i.sheet))) {
    const own = heads.get(sheet) ?? [];
    const problem = (reason, settledBy) => problems.push({ sheet, reason, settledBy });
    if (own.length > 1)
      problem(
        `revisions ${own.map((i) => i.revision).join(" and ")} both read as current`,
        "say which revision replaces the other",
      );
    else if (own.length === 1 && !own[0].received)
      problem(`revision ${own[0].revision} was not received`, `send ${sheet} revision ${own[0].revision}`);
    else if (!issues.filter((i) => i.sheet === sheet).every(ends))
      problem("its revisions replace each other in a circle", "say which revision is the latest");
  }
  const unsure = new Set(problems.map((p) => p.sheet));
  const live = (sheet, revision) =>
    !unsure.has(sheet) && all.has(key(sheet, revision)) && !replacedBy.has(key(sheet, revision));
  return { all, heads, problems, unsure, live, replacedBy };

  // Follow what replaced a revision. It ends at a current one, perhaps under another sheet number.
  function ends(issue) {
    const seen = new Set();
    const work = [key(issue.sheet, issue.revision)];
    while (work.length) {
      const at = work.pop();
      if (seen.has(at)) continue;
      seen.add(at);
      const next = replacedBy.get(at);
      if (!next) return true;
      work.push(...next.map((n) => key(n.sheet, n.revision)));
    }
    return false;
  }
}

// ---- Values ----

const same = (a, b) => {
  const [[da, fa], [db, fb]] = [units[a.unit], units[b.unit]];
  if (da !== db) return false;
  if (da === "code") return a.value === b.value;
  const [x, y] = [a.value * fa, b.value * fb];
  return Math.abs(x - y) <= 1e-9 * Math.max(1, Math.abs(x), Math.abs(y));
};
const sameScope = (a, b) => {
  const sorted = (s) =>
    s && key([...new Set(s.objects ?? [])].sort(), s.referring ?? false, [...new Set(s.except ?? [])].sort());
  return sorted(a.scope) === sorted(b.scope);
};

/** The first rows of a list, and how many are not shown. */
const clip = (name, items) => ({
  [name]: items.slice(0, maxShown),
  ...(items.length > maxShown && { [`${name}LeftOut`]: items.length - maxShown }),
});
const cited = ({ statement: s, carriedTo }) => ({
  statement: s.id,
  value: s.value,
  unit: s.unit,
  kind: s.kind,
  ...s.in,
  ...(carriedTo && { carriedTo }),
  ...(s.note !== undefined && { note: s.note }),
});

const spoken = (c) => ({ confirmation: c.id, value: c.value, unit: c.unit, by: c.by });

export function review(record) {
  check(JSON.stringify(record)?.length <= maxText, "record too large");
  validate(record);
  const { objects, drawn, references, moves, statements, confirmations } = record;
  const issues = currentIssues(record);
  const questions = new Map();
  const ask = (kind, { property, objects: affected = [], values = [], reason, settledBy }) => {
    const shown = values.map((v) => v.confirmation ?? v.statement ?? v);
    const id = key(kind, property, reason, settledBy, shown);
    if (!questions.has(id))
      questions.set(id, {
        kind,
        ...(property !== undefined && { property }),
        reason,
        objects: [],
        ...clip("values", values),
        settledBy,
      });
    const item = questions.get(id);
    for (const o of affected) if (!item.objects.includes(o)) item.objects.push(o);
  };

  // A place keeps its content under a new number only if somebody checked that it does.
  const moveFrom = new Map(moves.map((m) => [placeKey(m.from), m]));
  const followed = new Map();
  /** Every place on the way through checked moves. It ends at a current one, `at`, or nowhere. */
  function follow(start) {
    const first = placeKey(start);
    if (followed.has(first)) return followed.get(first);
    const seen = new Set();
    const path = [];
    const end = (more) => {
      const found = { path, ...more };
      followed.set(first, found);
      return found;
    };
    for (let here = start; ; ) {
      const k = placeKey(here);
      if (seen.has(k)) return end({});
      seen.add(k);
      path.push(here);
      if (issues.live(here.sheet, here.revision)) return end({ at: here });
      const move = moveFrom.get(k);
      if (!move) return end({});
      if (move.checkedBy === undefined) return end({ unchecked: move });
      here = move.to;
    }
  }
  for (const m of moves)
    if (issues.live(m.from.sheet, m.from.revision))
      ask("move", {
        values: [m.from, m.to],
        reason: `${where(m.from)} is still current although its content is said to have moved`,
        settledBy: `what replaces ${m.from.sheet} revision ${m.from.revision}`,
      });

  // The same place through every reissue: along a move, or else under the same number. Once content moved
  // out of a number or into it, the number alone no longer says that it is the same place.
  const movedTo = new Set(moves.map((m) => placeKey(m.to)));
  const walked = new Map();
  function history(start) {
    const first = placeKey(start);
    if (walked.has(first)) return walked.get(first);
    const path = new Map([[first, { at: start, moved: false }]]);
    for (let here = start; ; ) {
      const move = moveFrom.get(placeKey(here));
      const [next, ...others] = (issues.replacedBy.get(key(here.sheet, here.revision)) ?? []).filter(
        (i) => i.sheet === here.sheet,
      );
      const to = move ? move.checkedBy !== undefined && move.to : next && { ...here, revision: next.revision };
      const k = to && placeKey(to);
      if (!to || path.has(k) || (!move && (others.length || movedTo.has(k)))) break;
      path.set(k, { at: to, moved: Boolean(move) });
      here = to;
    }
    walked.set(first, path);
    return path;
  }

  // ---- Where each callout leads ----

  // A callout names a sheet and a place. Follow what it names on the current revision.
  const places = new Set([...statements, ...references].map((r) => placeKey(r.in)));
  const earlier = new Map();
  for (const m of moves) {
    const named = key(m.from.sheet, m.from.at);
    earlier.set(named, [...(earlier.get(named) ?? []), m]);
  }
  function target(to) {
    const { sheet, at, revision } = to;
    if (revision !== undefined) {
      const { at: found } = follow(to);
      return found ? { at: found } : { reason: `${where(to)} is not current and no checked move says where it went` };
    }
    const own = issues.heads.get(sheet);
    if (!own && !record.issues.some((i) => i.sheet === sheet)) return { reason: `${sheet} was not received` };
    if (issues.unsure.has(sheet)) return { reason: `the current revision of ${sheet} is not settled` };
    const found = new Map();
    const direct = own && { sheet, revision: own[0].revision, at };
    const gone = (earlier.get(key(sheet, at)) ?? []).filter((m) => !direct || placeKey(m.to) !== placeKey(direct));
    for (const move of gone) {
      const end = follow(move.from);
      if (end.at) found.set(placeKey(end.at), end.at);
      else if (end.unchecked) return { reason: `nobody checked that ${where(move.from)} is now ${where(move.to)}` };
      else return { reason: `${where(move.to)} is not current and no checked move says where it went` };
    }
    if (direct && (!found.size || places.has(placeKey(direct)))) found.set(placeKey(direct), direct);
    if (found.size > 1) return { reason: `${at} on ${sheet} can mean ${[...found.values()].map(where).join(" or ")}` };
    const [only] = found.values();
    return only ? { at: only } : { reason: `no checked move says where ${at} on ${sheet} went` };
  }

  const startOf = new Map(objects.map((o) => [o.id, []]));
  const from = new Map();
  const everStart = new Map(objects.map((o) => [o.id, []]));
  const everFrom = new Map();
  const add = (map, k, v) => map.set(k, [...(map.get(k) ?? []), v]);
  const named = ({ sheet, at }) => key(sheet, at);
  const callsAt = new Map();
  const callsTo = new Map();
  for (const row of references) {
    add(callsAt, key(placeKey(row.in), row.object), named(row.to));
    add(callsTo, key(named(row.to), row.object), row);
  }
  const edges = [];
  for (const row of references) {
    // `ever` ignores revisions, so an object whose callout disappeared is still asked about.
    if (row.object === undefined) add(everFrom, named(row.in), named(row.to));
    else everStart.get(row.object).push(named(row.to));
    const { at: here, path } = follow(row.in);
    // A page that draws the callouts again speaks for itself, also where it was moved on since.
    if (!here || path.slice(1).some((p) => callsAt.has(key(placeKey(p), row.object)))) continue;
    const edge = { ...target(row.to), row, here, since: backSince(row, placeKey(here)) };
    edges.push(edge);
    if (row.object === undefined) add(from, placeKey(here), edge);
    else startOf.get(row.object).push(edge);
  }
  for (const m of moves) add(everFrom, named(m.from), named(m.to));

  /** Did this callout lead elsewhere for a while? Then these are its places since it came back. */
  function backSince(row, end) {
    const to = named(row.to);
    for (const old of callsTo.get(key(to, row.object))) {
      const path = history(old.in);
      if (!path.has(end)) continue;
      let since;
      for (const [k, { moved }] of path) {
        const calls = callsAt.get(key(k, row.object));
        if (calls ? !calls.includes(to) : !moved) since = new Set();
        else since?.add(k);
        if (k === end) break;
      }
      if (since) return since;
    }
    return undefined;
  }

  // Drop each place without a way in or a way out until nothing changes. What is left goes round. This
  // takes the callouts of all objects together, since a circle can pass through one that names an object.
  const circling = new Set(edges.filter((e) => e.at));
  {
    const [out, into] = [new Map(), new Map()];
    for (const e of circling) {
      add(out, placeKey(e.here), e);
      add(into, placeKey(e.at), e);
    }
    const count = (map) => new Map([...map].map(([k, list]) => [k, list.length]));
    const [outs, ins] = [count(out), count(into)];
    const work = [...new Set([...out.keys(), ...into.keys()])].filter((k) => !outs.get(k) || !ins.get(k));
    while (work.length) {
      const k = work.pop();
      for (const e of [...(out.get(k) ?? []), ...(into.get(k) ?? [])]) {
        if (!circling.delete(e)) continue;
        const [a, b] = [placeKey(e.here), placeKey(e.at)];
        outs.set(a, outs.get(a) - 1);
        ins.set(b, ins.get(b) - 1);
        if (!outs.get(a)) work.push(a);
        if (!ins.get(b)) work.push(b);
      }
    }
  }

  function reach(id) {
    const reached = new Set();
    const broken = new Map();
    const since = [];
    const work = [...startOf.get(id)];
    while (work.length) {
      const edge = work.pop();
      if (edge.since) since.push(edge.since);
      if (!edge.at) {
        broken.set(edge.reason, `a callout in ${where(edge.row.in)} that leads to a current place`);
        continue;
      }
      if (circling.has(edge))
        broken.set("the callouts lead round in a circle", `a corrected callout in ${where(edge.row.in)}`);
      const k = placeKey(edge.at);
      if (reached.has(k)) continue;
      reached.add(k);
      work.push(...(from.get(k) ?? []));
    }
    const ever = new Set();
    const back = [...everStart.get(id)];
    while (back.length) {
      const k = back.pop();
      if (ever.has(k)) continue;
      ever.add(k);
      back.push(...(everFrom.get(k) ?? []));
    }
    return { reached, broken, ever, since };
  }

  // ---- Statements that stand, and those a reissue withdrew ----

  // Also those of earlier revisions, by place and property.
  const stated = new Map();
  for (const s of statements) add(stated, key(placeKey(s.in), s.property), s);
  const at = new Map();
  for (const s of statements) {
    const { at: here, path, unchecked } = follow(s.in);
    // A page that states the property again speaks for itself, also where it was moved on since.
    const again = path
      .slice(1)
      .some((p) => stated.get(key(placeKey(p), s.property))?.some((other) => sameScope(other, s)));
    at.set(s.id, {
      statement: s,
      path,
      unchecked,
      unsure: path.find((p) => issues.unsure.has(p.sheet))?.sheet,
      ...(!again && { at: here, ...(path.length > 1 && here && { carriedTo: here }) }),
    });
  }

  const reaches = new Map(objects.map((o) => [o.id, reach(o.id)]));
  const facts = new Map();
  const fact = (object, property) => {
    const k = key(object, property);
    if (!facts.has(k)) {
      check(facts.size < maxRows, `more than ${maxRows} facts`);
      facts.set(k, { object, property, live: [], was: [], unscoped: [] });
    }
    return facts.get(k);
  };
  const link = (list, row) => {
    check(list.length < maxSources, `more than ${maxSources} statements about one property of one object`);
    list.push(row);
  };
  // After "5" became "7", a new "5" is another detail.
  const reused = (at) =>
    (earlier.get(named(at)) ?? []).some((m) => m.from.revision !== at.revision && named(m.to) !== named(at));
  // An object is at a place if it is drawn there or has a callout there.
  const present = new Map();
  for (const row of [...drawn, ...references]) {
    const { at: here } = follow(row.in);
    if (!here || row.object === undefined) continue;
    const k = placeKey(here);
    if (!present.has(k)) present.set(k, new Set());
    present.get(k).add(row.object);
  }
  for (const row of at.values()) {
    const { statement: s } = row;
    const affected = [];
    const here = row.at && placeKey(row.at);
    // Without a scope it may be about whatever the place is linked to, or about anything.
    const linked = (id) => present.get(here)?.has(id) || reaches.get(id).reached.has(here);
    const loose = !s.scope && here && !objects.some((o) => linked(o.id));
    for (const { id } of objects) {
      const { reached, ever } = reaches.get(id);
      const leads = row.at && reached.has(placeKey(row.at));
      const led = ever.has(named(s.in)) && !(row.at && reused(s.in));
      if (s.scope?.except?.includes(id)) continue;
      if (!s.scope) {
        if (!here || !(loose || linked(id))) continue;
        affected.push(id);
        link(fact(id, s.property).unscoped, row);
      } else if (s.scope.objects ? s.scope.objects.includes(id) : leads || led) {
        const applies = row.at && (s.scope.objects || leads);
        // A callout now leads elsewhere. The statement stands, and it no longer speaks for this object.
        link(fact(id, s.property)[applies ? "live" : "was"], row);
      }
    }
    if (!s.scope && row.at)
      ask("no scope", {
        property: s.property,
        objects: affected,
        values: [cited(row)],
        reason: "the statement does not say what it applies to",
        settledBy: `the objects that ${s.id} applies to`,
      });
    if (row.unchecked)
      ask("unchecked move", {
        property: s.property,
        objects: objects.map((o) => o.id).filter((id) => applied(s, id)),
        values: [cited(row)],
        reason: `nobody checked that ${where(row.unchecked.from)} is now ${where(row.unchecked.to)}`,
        settledBy: "a checked move",
      });
  }
  function applied(s, id) {
    if (!s.scope || s.scope.except?.includes(id)) return false;
    return s.scope.objects ? s.scope.objects.includes(id) : reaches.get(id).ever.has(named(s.in));
  }
  for (const { id } of objects)
    for (const [reason, settledBy] of reaches.get(id).broken) ask("callout", { objects: [id], reason, settledBy });
  // An empty place is not a statement that there is nothing to know. Neither is one that speaks of others.
  const standingAt = new Map();
  for (const row of at.values()) if (row.at) add(standingAt, placeKey(row.at), row);
  const factsOf = new Map();
  for (const f of facts.values()) add(factsOf, f.object, f);
  for (const { id } of objects) {
    const own = factsOf.get(id) ?? [];
    // Where an earlier revision did state something and nothing else does, that question is asked below.
    const withdrawn = new Set(
      own.filter((f) => !f.live.length && !f.unscoped.length).flatMap((f) => f.was.map((w) => named(w.statement.in))),
    );
    for (const k of reaches.get(id).reached) {
      const [sheet, revision, spot] = JSON.parse(k);
      const empty = { sheet, revision, at: spot };
      const rows = standingAt.get(k);
      const speaks = ({ statement: s }) =>
        !s.scope || applied(s, id) || !(s.scope.objects || s.scope.except?.includes(id));
      if (rows?.some(speaks)) continue;
      if (rows) {
        ask("nothing applies", {
          objects: [id],
          values: rows.map(cited),
          reason: "a callout leads here and no statement here applies to this object",
          settledBy: `what ${where(empty)} means for this object`,
        });
        continue;
      }
      if (from.has(k) || (withdrawn.has(named(empty)) && !reaches.get(id).broken.size)) continue;
      ask("nothing read", {
        objects: [id],
        values: [empty],
        reason: "a callout leads here and nothing was read from it",
        settledBy: `what ${where(empty)} states`,
      });
    }
    if (!own.length)
      ask("no basis", {
        objects: [id],
        reason: "no statement applies to this object",
        settledBy: "a callout or a statement for it",
      });
  }

  // ---- Confirmations ----

  // What counts is the revision somebody looked at, not when the answer arrived.
  const byFact = new Map();
  for (const c of confirmations) add(byFact, key(c.object, c.property), c);
  function judge(c, f) {
    const values = f.live.filter((r) => r.statement.kind !== "host default" || f.live.every(isDefault));
    if (reaches.get(c.object).broken.size) return { reason: "a callout of this object is not settled" };
    if (f.unscoped.length) return { reason: "a statement without a scope may apply to this object" };
    if (!values.length) return { reason: "nothing current states this value" };
    const seen = new Set(c.saw.map(placeKey));
    if (reaches.get(c.object).since.some((places) => ![...places].some((k) => seen.has(k))))
      return { reason: "a callout led elsewhere and came back, and it did not look at it since" };
    const looked = values.filter(
      (row) => row.path.some((p) => seen.has(placeKey(p))) || c.saw.some((p) => unchanged(p, row.statement, c.object)),
    );
    const agrees = looked.some((r) => same(r.statement, c));
    const missed = values.find((r) => !looked.includes(r));
    // It has a say once it looked at every source, or denies what it did look at.
    const counts = !missed || (looked.length > 0 && !agrees);
    if (missed) return { counts, reason: `it did not look at ${where(missed.statement.in)}` };
    return { counts, ...(!agrees && { reason: "no current statement has this value" }) };
  }
  /** Did the place that was looked at say the same for this object on every revision up to `s`? */
  function unchanged(saw, s, id) {
    const path = history(saw);
    const end = placeKey(s.in);
    if (!path.has(end)) return false;
    let first = true;
    for (const [k, { moved }] of path) {
      const own = (stated.get(key(k, s.property)) ?? []).filter(
        (o) => (o.kind !== "host default" || s.kind === o.kind) && mayApply(o, id),
      );
      // A checked move carries a place that nobody restated. A new revision does not.
      if (!own.length && (first || !moved)) return false;
      if (own.length && !(own.every((o) => same(o, s)) && own.some((o) => o.kind === s.kind && sameScope(o, s))))
        return false;
      if (k === end) return true;
      first = false;
    }
    return false;
  }
  const mayApply = ({ scope }, id) => !scope || (!scope.except?.includes(id) && (scope.objects?.includes(id) ?? true));

  const verdicts = new Map();
  for (const c of confirmations) {
    const f = facts.get(key(c.object, c.property));
    verdicts.set(c, f ? judge(c, f) : { reason: "nothing current states this value" });
    if (!f)
      ask("confirmation", {
        property: c.property,
        objects: [c.object],
        reason: "a confirmation without any statement behind it",
        settledBy: "the statement it confirms",
      });
  }
  // Two people looked at what is current and say different things. Neither of them settles it.
  const disputed = new Map();
  for (const [k, list] of byFact) {
    const counted = list.filter((c) => verdicts.get(c).counts);
    if (!counted.length || counted.every((c) => same(c, counted[0]))) continue;
    disputed.set(k, counted);
    for (const c of counted) verdicts.get(c).reason ??= "another confirmation says something else";
  }
  const confirmed = confirmations.map((c) => {
    const { reason } = verdicts.get(c);
    const { id, object, property, by } = c;
    return { id, object, property, by, holds: !reason, ...(reason && { reason }) };
  });
  const standing = new Set(confirmed.filter((c) => c.holds).map((c) => c.id));

  // ---- One answer for each object and property ----

  const rows = [...facts.values()].map((f) => {
    const { object, property, live, was, unscoped } = f;
    const defaults = live.filter(isDefault);
    const values = live.filter((r) => !isDefault(r));
    const yes = (byFact.get(key(object, property)) ?? []).filter((c) => standing.has(c.id));
    const one = (list) => list.length > 0 && list.every((v) => same(v, list[0]));
    const problem = (kind, reason, list, settledBy, said = []) => {
      const values = [...said.map(spoken), ...list.map(cited)];
      ask(kind, { property, objects: [object], values, reason, settledBy });
      return answer(kind, null);
    };
    return settle();

    function answer(status, from) {
      const old = was.filter((w) => !live.some((r) => r.statement === w.statement));
      return {
        object,
        property,
        status,
        value: from ? from.value : null,
        unit: from ? from.unit : null,
        ...clip("sources", live.map(cited)),
        ...(old.length && clip("withdrawn", old.map(cited))),
        confirmedBy: yes.map((c) => c.id),
      };
    }
    function settle() {
      if (reaches.get(object).broken.size || unscoped.length) return answer("pending", null);
      // The sheet that is not settled may say something else, even if another one is clear.
      const unsure = [...live, ...was].filter((r) => r.unsure !== undefined);
      if (unsure.length) {
        const sheets = [...new Set(unsure.map((r) => r.unsure))].sort().join(", ");
        return problem("pending", `the current revision of ${sheets} is not settled`, unsure, "the sheet under gaps");
      }
      if (!live.length)
        return problem(
          "withdrawn",
          "the sheet was replaced and the current one does not state this",
          was,
          "a statement on the current revision, or a checked move",
        );
      const said = disputed.get(key(object, property));
      if (said)
        return problem("conflict", "two confirmations disagree", live, "one answer from those who confirmed it", said);
      if (!values.length) {
        if (yes.length) return answer("confirmed", yes[0]);
        return problem(
          "default",
          "only a host default gives this",
          defaults,
          "a drawing that states it, or a confirmation",
        );
      }
      const list = values.map((r) => r.statement);
      if (!one(list)) {
        if (yes.length) return answer("confirmed", yes[0]);
        const mixed = new Set(list.map((s) => units[s.unit][0])).size > 1;
        return problem(
          "conflict",
          mixed ? "the sources use different kinds of quantity" : "the current sources disagree",
          values,
          "a revision that withdraws all but one, or a confirmation that looked at every source",
        );
      }
      if (!list.some((s) => onDrawing.has(s.kind))) {
        if (yes.length) return answer("confirmed", yes[0]);
        return problem(
          "inferred",
          "nobody read this on a drawing",
          values,
          "a drawing that states it, or a confirmation",
        );
      }
      const changed = was.filter((w) => !isDefault(w) && !same(w.statement, list[0]));
      if (changed.length && !yes.length)
        ask("changed", {
          property,
          objects: [object],
          values: [...changed, ...values].map(cited),
          reason: "the value changed with a reissue",
          settledBy: "a confirmation that looked at the current revision",
        });
      else if (!yes.length && byFact.has(key(object, property)))
        ask("confirmation", {
          property,
          objects: [object],
          values: values.map(cited),
          reason: "the earlier confirmation does not cover what is current",
          settledBy: "a confirmation that looked at every source",
        });
      return answer(changed.length && !yes.length ? "changed" : yes.length ? "confirmed" : "stated", list[0]);
    }
  });

  // ---- How many things are there ----

  const shownIn = new Map(objects.map((o) => [o.id, []]));
  const ownerOf = new Map();
  let unmapped = 0;
  const contested = new Set();
  for (const row of drawn) {
    const here = follow(row.in);
    if (!here.at) continue;
    const k = placeKey(here.at);
    if (row.object === undefined) {
      unmapped++;
      ask("unmapped", {
        values: [row.in],
        reason: "nobody said which object this is",
        settledBy: "the object drawn there",
      });
      continue;
    }
    const owner = ownerOf.get(k);
    if (owner !== undefined && owner !== row.object) {
      unmapped++;
      ask("unmapped", {
        objects: [owner, row.object],
        values: [here.at],
        reason: "one place is given to two objects",
        settledBy: "the object drawn there",
      });
      contested.add(row.object);
      continue;
    }
    ownerOf.set(k, row.object);
    if (!shownIn.get(row.object).some((p) => placeKey(p) === k)) shownIn.get(row.object).push(here.at);
  }
  const missing = objects.filter((o) => !shownIn.get(o.id).length).map((o) => o.id);
  const absent = missing.filter((id) => !contested.has(id));
  if (absent.length)
    ask("not drawn", {
      objects: absent,
      reason: "no current sheet shows it",
      settledBy: "the sheet that shows it, or its removal from the list",
    });

  // ---- What nobody has seen ----

  const gaps = issues.problems.map((p) => ({ sheet: p.sheet, reason: p.reason, settledBy: p.settledBy }));
  const expected = new Set(record.expected);
  if (!expected.size)
    gaps.push({ sheet: null, reason: "no list of expected sheets", settledBy: "the list of sheets to expect" });
  for (const sheet of expected)
    if (!record.issues.some((i) => i.sheet === sheet))
      gaps.push({ sheet, reason: "not received", settledBy: `send ${sheet}` });
  const recorded = new Set(
    [...drawn, ...references, ...statements, ...moves.flatMap((m) => [{ in: m.from }, { in: m.to }])].map((r) =>
      key(r.in.sheet, r.in.revision),
    ),
  );
  for (const issue of [...issues.heads.values()].flat()) {
    const { sheet, revision, received } = issue;
    if (!received) continue;
    if (expected.size && !onList(issue))
      gaps.push({
        sheet,
        reason: "received, but not on the list of expected sheets",
        settledBy: `whether ${sheet} belongs to this set`,
      });
    if (!recorded.has(key(sheet, revision)))
      gaps.push({
        sheet,
        reason: "received, and nothing was recorded from it",
        settledBy: `what ${sheet} revision ${revision} shows or states`,
      });
  }
  /** On the list itself, or in place of a sheet that is. */
  function onList(issue) {
    const seen = new Set();
    for (let here = issue; here && !seen.has(here); ) {
      if (expected.has(here.sheet)) return true;
      seen.add(here);
      here = here.replaces && issues.all.get(key(here.replaces.sheet, here.replaces.revision));
    }
    return false;
  }
  const counted = objects.length - missing.length;
  const complete = gaps.length === 0;
  return {
    project: record.project,
    complete,
    gaps,
    settled: complete && questions.size === 0,
    // A missing sheet or an unnamed drawing leaves the total open.
    count: { total: complete && !unmapped && !missing.length ? counted : null, atLeast: counted },
    objects: objects.map((o) => ({ ...o, ...clip("drawn", shownIn.get(o.id)) })),
    facts: rows,
    confirmations: confirmed,
    toClarify: [...questions.values()],
  };
}

const isDefault = (row) => row.statement.kind === "host default";

export function load(file) {
  check(statSync(file).size <= maxText, "record too large");
  return JSON.parse(readFileSync(file, "utf8"));
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(args.length === 1, "usage: node evidence.mjs <record.json>");
    out(JSON.stringify(review(load(args[0])), null, 2));
    return 0;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
