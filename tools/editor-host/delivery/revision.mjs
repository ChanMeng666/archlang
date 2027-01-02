// AF131. The revision sheet: what changed between two drafts object by object, what was to stay and whether it
// did, which quantities moved, which warnings stand, and which checks ran. It reads the host's brief and the
// record of the tool calls, approves nothing and writes nothing.
import { realpathSync } from "node:fs";
import { basename } from "node:path";
import { fileURLToPath } from "node:url";
import { isDeepStrictEqual as same } from "node:util";
import { applyLetOverride, compile, describe, doorSwing, impact, parse } from "@chanmeng666/archlang";
import { diagnosticList } from "../changes.mjs";
import { digest } from "../digest.mjs";
import { NOT_RUN, PASSED, resume, sourceHash, start, TOOLS, UNKNOWN } from "../receipts.mjs";
import {
  commandLine,
  fail,
  isObject,
  MAX_TEXT,
  onlyKeys,
  planFile,
  readPlan,
  readRecords,
  readText,
  recordFiles,
  revisions,
  round,
  runCommand,
  supplied,
  text,
} from "./evidence.mjs";
import { exampleAgreements, parents, quantityTable } from "./quantities.mjs";

const FORMAT = "delivery-revision/1";
const MAX_LIST = 200;
const MAX_SHEETS = 32;
/** A longer value is compared whole and listed by its start, its length and its digest. */
const MAX_VALUE = 2000;
/** Elements and walls of one draft, every storey together. */
const MAX_ELEMENTS = 2000;
const MAX_NAMED = 8;
/** Two lines longer than this together are compared word for word from the start, not aligned. */
const MAX_PAIRS = 250_000;
const MAX_TABLE = 16 * 1024 * 1024;
const MAX_RECORD = 16 * 1024 * 1024;

export const SAME = "same";
export const CHANGED = "changed";
export const NOT_COMPARED = "not compared";

/** What no program here looks at. The sheet says so itself, as nobody else would. */
const OUTSIDE = Object.freeze([
  ["final-pdf", "read back from the issued file, in a receipt kept outside it"],
  ["site", "nobody measured on site for this sheet"],
]);

const isHash = (v) => typeof v === "string" && /^[0-9a-f]{64}$/.test(v);
const clip = (v, max = 200) => {
  const said = typeof v === "string" ? v : String(JSON.stringify(v));
  return said.length > max ? `${said.slice(0, max).replace(/[\uD800-\uDBFF]$/, "")}…` : said;
};
const names = (list) =>
  list.length > MAX_NAMED
    ? `${list.slice(0, MAX_NAMED).join(", ")} and ${list.length - MAX_NAMED} more`
    : list.join(", ");

/** One value as the sheet carries it. A label in a loop could otherwise repeat its whole text on every row. */
function carried(value) {
  if (value === undefined) return null;
  const said = JSON.stringify(value);
  return said.length > MAX_VALUE ? { starts: clip(said), characters: said.length, digest: digest(value) } : value;
}

function push(map, key, value) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(value);
}

/** The host's brief, one JSON object. A key nobody reads is refused: a misspelt one would go unnoticed. */
function readBrief({ file, value }) {
  onlyKeys(value, ["revision", "parent", "reason", "selected", "parent_hash", "changes", "keep", "sheets"], file);
  const brief = { file };
  for (const key of ["revision", "parent", "reason"]) brief[key] = text(value[key], `${file} ${key}`);
  if (brief.revision === brief.parent) fail(`${file} gives the revision and its parent one name`);
  for (const key of ["selected", "parent_hash"]) {
    if (value[key] !== undefined && !isHash(value[key])) fail(`${file} ${key} must be a SHA-256 in hex`);
    brief[key] = value[key] ?? null;
  }
  const list = (key, max = MAX_LIST) => {
    const found = value[key] ?? [];
    if (!Array.isArray(found) || found.length > max) fail(`${file} ${key} must list at most ${max} entries`);
    return found;
  };
  const target = (entry, what) => {
    const level = entry.level ?? 1;
    if (!Number.isSafeInteger(level)) fail(`${what} needs a whole level`);
    return { level, object: text(entry.object, `${what} object`) };
  };
  const once = new Set();
  const first = (key, what) => {
    if (once.has(key)) fail(`${what} is written twice`);
    once.add(key);
  };
  brief.changes = list("changes").map((entry, i) => {
    const what = `${file} changes[${i}]`;
    onlyKeys(entry, ["parameter", "level", "object", "field", "from", "to", "reason"], what);
    if (entry.from === undefined || entry.to === undefined) fail(`${what} needs both from and to`);
    const ask = { from: entry.from, to: entry.to };
    for (const v of [ask.from, ask.to]) if (clip(v, 300).length > 256) fail(`${what} has a value that is too long`);
    ask.reason = entry.reason === undefined ? brief.reason : text(entry.reason, `${what} reason`);
    ask.cite = `changes[${i}]`;
    if (entry.parameter === undefined)
      Object.assign(ask, target(entry, what), { field: text(entry.field, `${what} field`) });
    else {
      if (entry.object !== undefined || entry.field !== undefined || entry.level !== undefined)
        fail(`${what} names a parameter or an object, not both`);
      ask.parameter = text(entry.parameter, `${what} parameter`);
    }
    first(JSON.stringify([ask.parameter ?? null, ask.level, ask.object, ask.field]), what);
    return ask;
  });
  brief.keep = list("keep").map((entry, i) => {
    const what = `${file} keep[${i}]`;
    onlyKeys(entry, ["level", "object", "field", "value"], what);
    const keep = { ...target(entry, what), field: null, cite: `keep[${i}]` };
    if (entry.field !== undefined) keep.field = text(entry.field, `${what} field`);
    if (entry.value !== undefined) {
      if (keep.field === null) fail(`${what} has a value and no field`);
      keep.value = entry.value;
    }
    first(JSON.stringify(["keep", keep.level, keep.object, keep.field]), what);
    return keep;
  });
  brief.sheets = list("sheets", MAX_SHEETS).map((entry, i) => {
    const what = `${file} sheets[${i}]`;
    onlyKeys(entry, ["no", "shows"], what);
    const no = text(entry.no, `${what} no`);
    first(JSON.stringify(["sheet", no]), what);
    const { shows } = entry;
    if (shows === "plan" || shows === "quantities") return { no, shows };
    if (!Array.isArray(shows) || !shows.length || shows.length > MAX_LIST)
      fail(`${what} shows must be "plan", "quantities" or a list of objects`);
    return {
      no,
      shows: shows.map((o) => {
        onlyKeys(o, ["level", "object"], `${what} shows`);
        return target(o, `${what} shows`);
      }),
    };
  });
  return brief;
}

/** The compiler's notes to itself and the places in the text say nothing about the drawing. */
function clean(value) {
  if (Array.isArray(value)) return value.map(clean);
  if (typeof value === "number") return round(value);
  if (!isObject(value)) return value;
  const out = {};
  for (const [key, v] of Object.entries(value)) {
    // The title block and the site also say on which line they stand.
    if (key.startsWith("_") || /span$/i.test(key) || (key === "line" && value.span)) continue;
    if (v !== undefined) out[key] = clean(v);
  }
  return out;
}

const WORD =
  /"(?:\\.|[^"\\])*"|#[^\n]*|\d+(?:\.\d+)?(?:mm|cm|m)?(?![\p{L}\p{N}_](?<!x))|\d+(?:\.\d+)?|(?<=[\dm])x(?=\d)|[\p{L}_][\p{L}\p{N}_]*|\S/gu;
/** A text word by word, without its comments. */
function words(source) {
  const found = [];
  for (const m of source.matchAll(WORD))
    if (m[0][0] !== "#") found.push({ word: m[0], start: m.index, end: m.index + m[0].length });
  return found;
}
const METRIC = { mm: 1, cm: 10, m: 1000 };
/** A word by what it means: `1m` and `1000` are one length. */
function meaning(word) {
  const [, figure, unit] = /^(\d+(?:\.\d+)?)(mm|cm|m)?$/.exec(word) ?? [];
  return figure === undefined ? word : String(round(Number(figure) * METRIC[unit ?? "mm"]));
}

/** Which words went and which came, pair by pair: { gone, come, after }. `after` is the word of `a` one follows. */
function pairs(a, b) {
  const step = (i, j) => ({ gone: a[i] ?? null, come: b[j] ?? null, after: a[i - 1] ?? null });
  const is = (i, j) => meaning(a[i].word) === meaning(b[j].word);
  let head = 0;
  while (head < a.length && head < b.length && is(head, head)) head++;
  let [m, n] = [a.length, b.length];
  while (m > head && n > head && is(m - 1, n - 1)) {
    m--;
    n--;
  }
  const ways = [];
  const gap = (list, i, toI, j, toJ) => {
    while (i < toI && j < toJ) list.push(step(i++, j++));
    for (; i < toI; i++) list.push({ ...step(i, j), come: null });
    for (; j < toJ; j++) list.push({ gone: null, come: b[j], after: a[i - 1] ?? null });
  };
  if (m === n) {
    const list = [];
    for (let i = head; i < m; i++) if (!is(i, i)) list.push(step(i, i));
    ways.push(list);
  }
  const [rows, columns] = [m - head, n - head];
  if (rows * columns <= MAX_PAIRS) {
    // The longest run of words both have, in order.
    const best = Array.from({ length: rows + 1 }, () => new Uint32Array(columns + 1));
    for (let i = rows - 1; i >= 0; i--)
      for (let j = columns - 1; j >= 0; j--)
        best[i][j] = is(head + i, head + j) ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
    const list = [];
    let [i, j, fromI, fromJ] = [0, 0, 0, 0];
    while (i < rows && j < columns) {
      if (is(head + i, head + j)) {
        gap(list, head + fromI, head + i, head + fromJ, head + j);
        i++;
        j++;
        [fromI, fromJ] = [i, j];
      } else if (best[i + 1][j] >= best[i][j + 1]) i++;
      else j++;
    }
    gap(list, head + fromI, m, head + fromJ, n);
    ways.push(list);
  } else if (!ways.length) {
    const list = [];
    gap(list, head, m, head, n);
    ways.push(list);
  }
  return ways;
}

/** The words one value of the brief can be written with. A new field brings its name, and the names inside it. */
function wordsOf(field, value, other) {
  if (value === null || value === undefined) return [];
  const named = other === null || other === undefined;
  const walk = (v) => {
    if (Array.isArray(v)) return v.flatMap(walk);
    if (isObject(v)) return Object.entries(v).flatMap(([k, x]) => [...(named ? [{ word: k }] : []), ...walk(x)]);
    if (typeof v === "number") return words(String(round(v)));
    return typeof v === "string" ? words(v) : [];
  };
  return [...(named ? [{ word: field }] : []), ...walk(value)];
}

const stepKey = ({ gone, come }) => JSON.stringify([gone, come].map((w) => w && meaning(w.word)));
/** What the brief lets change in one statement, word for word. */
function allowed(asks) {
  const steps = [];
  for (const { field, from, to } of asks) {
    steps.push(...pairs(wordsOf(field, from, to), wordsOf(field, to, from))[0]);
    const quoted = [from, to].map((v) => (typeof v === "string" ? { word: JSON.stringify(v) } : null));
    if (quoted.some(Boolean)) steps.push({ gone: quoted[0], come: quoted[1] });
  }
  return steps.map(stepKey);
}

/**
 * One asked line against the line it was: the words the brief gives, as edits, and every other word that differs.
 * Nothing but those words is carried over, so the line cannot bring in a change of its own.
 */
function asAsked(before, after, asks) {
  const [a, b] = [words(before), words(after)];
  let found = null;
  for (const way of pairs(a, b)) {
    const left = allowed(asks);
    const [edits, more] = [[], []];
    for (const one of way) {
      const at = left.indexOf(stepKey(one));
      if (at < 0) {
        more.push(one);
        continue;
      }
      left.splice(at, 1);
      const { gone, come, after: last } = one;
      if (gone) edits.push({ start: gone.start, end: gone.end, text: come?.word ?? "" });
      else edits.push({ start: last?.end ?? 0, end: last?.end ?? 0, text: ` ${come.word}` });
    }
    if (!found || more.length < found.more.length) found = { edits, more };
  }
  return found;
}

const AXES = [
  [1, 0, "right"],
  [-1, 0, "left"],
  [0, 1, "down"],
  [0, -1, "up"],
];
/** A direction on the sheet: one word along an axis, and otherwise the angle. */
function heading(a, b) {
  const [x, y] = [b.x - a.x, b.y - a.y];
  const size = Math.hypot(x, y);
  const word = AXES.find(([u, v]) => Math.abs(x / size - u) < 1e-6 && Math.abs(y / size - v) < 1e-6)?.[2];
  return word ?? `${round((Math.atan2(y, x) * 180) / Math.PI)}°`;
}

const RENAMED = { at: "position", points: "line" };
const IN_MM = new Set("position size width leaf clearOpening thickness height sill head line headWritten".split(" "));

/** A back line, walked with the piece on its left: written from its other end with the other `side`, it is the same. */
const backOf = ({ points, depth, side }) => ({ line: side === "right" ? [...points].reverse() : points, depth });

/**
 * What the compiler keeps under `_` although the source says it and the drawing or a check reads it. Its own list
 * is `writtenAside` in src/id-deltas.ts, and the names are the same. The rest under `_` is its bookkeeping.
 */
const ASIDE = Object.freeze({
  furniture: (e) => ({
    mirror: e._mirror,
    clear: e._clear,
    seating: e._seating,
    drain: e._drain,
    back: e._back && backOf(e._back),
    facing: e._facing,
  }),
  stair: (e) => ({ mirror: e._mirror, tail: e._tail }),
  elevator: (e) => ({ tail: e._tail }),
  escalator: (e) => ({ tail: e._tail }),
  dim: (e) => ({ curve: e._curve && true, mirror: e._mirror }),
  door: (e) => ({ headWritten: e._head }),
  opening: (e) => ({ headWritten: e._head }),
  window: (e) => ({ corner: e._corner?.at, sillWritten: e._sillAuthored, headWritten: e._head }),
  roof: (e) => ({ follows: (e._follows !== undefined || e._wallRing !== undefined) && true }),
  route: (e) => ({ shown: e._shown }),
});

/** Everything one element says of itself, field by field. What it draws on, such as its wall, has its own rows. */
function fieldsOf(element, facts, tied) {
  const { kind: _, id: __, span: ___, host, openings: ____, hinge, swing, ...rest } = element;
  const fields = clean({ ...rest, ...ASIDE[element.kind]?.(element) });
  // The outline of a back line starts where the line does, so it is walked the same way round as `back` is.
  const ends = element._back?.points.length;
  if (element._back?.side === "right" && fields.poly?.length === 2 * ends)
    fields.poly = [...fields.poly.slice(0, ends).reverse(), ...fields.poly.slice(ends).reverse()];
  for (const [from, to] of Object.entries(RENAMED))
    if (fields[from] !== undefined) {
      fields[to] = fields[from];
      delete fields[from];
    }
  if (host?.wallId !== undefined && tied.has(host.wallId)) fields.wall = host.wallId;
  // "in" and "left" are read along the wall, so the words can stay while the leaf turns into the other room.
  const leaf = element.kind === "door" ? doorSwing(element) : null;
  if (leaf) fields.swing = `hinged ${heading(element.at, leaf.hinge)}, opens ${heading(leaf.hinge, leaf.leafEnd)}`;
  else if (hinge !== undefined || swing !== undefined) fields.swing = clean({ hinge, swing });
  if (element._zone !== undefined) fields.zone = element._zone;
  const between = facts?.between ?? (facts?.room === undefined ? undefined : [facts.room]);
  if (between) fields.rooms = [...between].sort();
  return fields;
}

/** The text of a zone up to its brace. What it holds has rows of its own. */
function headOf(source, { start, end }) {
  let quoted = false;
  for (let i = start; i < end; i++) {
    if (source[i] === "\\") i++;
    else if (source[i] === '"') quoted = !quoted;
    else if (source[i] === "{" && !quoted) return { start, end: i };
  }
  return { start, end };
}

/** What `place c(…)` gives the component, as it is written. */
function argumentsOf(source, { start, end }) {
  const said = source.slice(start, end);
  const all = words(said);
  let depth = 0;
  let from = null;
  for (const { word, start: at, end: after } of all) {
    if (word === "(" && depth++ === 0) from = after;
    else if (word === ")" && --depth === 0) return said.slice(from, at).trim();
  }
  return null;
}

/** Where each zone and each placed component is written, by storey and name. Two places for one name give none. */
function writtenPlaces(source) {
  const found = new Map();
  const note = (level, kind, id, span) => push(found, JSON.stringify([level, kind, id]), span);
  const walk = (body, level, path) => {
    for (const node of body ?? []) {
      if (node.kind === "level") walk(node.body, node.level, path);
      else if (node.kind === "zone") {
        const inner = [...path, node.id];
        note(level, "zone", inner.join("."), headOf(source, node.span));
        walk(node.body, level, inner);
      } else if (node.kind === "place") note(level, "place", node.alias, node.span);
      else if (node.kind !== "component")
        for (const part of [node.body, node.then, node.else]) if (Array.isArray(part)) walk(part, level, path);
    }
  };
  const { plan } = parse(source);
  walk(plan?.body, 1, []);
  return (level, kind, id) => {
    const spans = found.get(JSON.stringify([level, kind, id])) ?? [];
    return spans.length === 1 ? spans[0] : null;
  };
}

/** One draft: every object that has an id of its own by storey, kind and id, and the rest as a bag without order. */
function readDraft(revision) {
  const plan = readPlan(revision);
  const described = describe(plan.source);
  const floors = new Map((described.levels ?? [{ ...described, level: 1 }]).map((l) => [l.level, l]));
  const objects = new Map();
  const loose = new Map();
  const written = writtenPlaces(plan.source);
  let count = 0;
  for (const { level, ir } of plan.storeys) {
    const floor = floors.get(level);
    const facts = new Map();
    for (const [kind, list] of [
      ["door", floor?.doors],
      ["window", floor?.windows],
      ["opening", floor?.openings],
    ])
      for (const o of list ?? []) facts.set(`${kind} ${o.id}`, o);
    // The drawing still shows a wall that is to go. The plan after the work has no such wall.
    const walls = [...ir.walls, ...(ir.drawn?.walls ?? []).filter((w) => w.status === "demolish")];
    const all = [...ir.elements.filter((e) => e.kind !== "wall"), ...walls];
    count += all.length;
    if (count > MAX_ELEMENTS) fail(`Revision ${plan.revision.id} has over ${MAX_ELEMENTS} objects`);
    for (const e of all)
      if (String(e.id).length > MAX_TEXT) fail(`An id on level ${level} is over ${MAX_TEXT} characters`);
    const seen = new Map();
    for (const e of all) push(seen, `${e.kind} ${e.id}`, e);
    const rooms = new Set(all.filter((e) => e.kind === "room" && e._idAuthored).map((e) => e.id));
    // What `walls from rooms` makes is named after the rooms, so its name holds as long as theirs do.
    const isTied = (e) => {
      if (seen.get(`${e.kind} ${e.id}`).length > 1) return false;
      if (e._derived) return e._derived.between ? e._derived.between.every((id) => rooms.has(id)) : true;
      return Boolean(e._idAuthored || e._idWritten);
    };
    const tied = new Set(walls.filter(isTied).map((w) => w.id));
    for (const e of all) {
      const fields = fieldsOf(e, facts.get(`${e.kind} ${e.id}`), tied);
      const place = plan.place(e.span);
      const row = {
        level,
        kind: e.kind,
        id: e.id,
        fields,
        place,
        span: e.span,
        statement: plan.source.slice(e.span.start, e.span.end),
      };
      if (isTied(e)) objects.set(JSON.stringify([level, e.kind, e.id]), { ...row, derived: Boolean(e._derived) });
      else push(loose, JSON.stringify([level, e.kind]), row);
    }
    const named = [
      // A placed component is a zone to the compiler too. Here it is listed once, with its position.
      ...(ir.zones ?? []).filter((z) => !z.instance).map(({ id: _, path, ...z }) => ["zone", path, z]),
      ...(ir.instances ?? []).map(({ name, ...i }) => ["place", name, i]),
    ];
    count += named.length;
    if (count > MAX_ELEMENTS) fail(`Revision ${plan.revision.id} has over ${MAX_ELEMENTS} objects`);
    for (const [kind, id, { at, ...rest }] of named) {
      if (id.length > MAX_TEXT) fail(`An id on level ${level} is over ${MAX_TEXT} characters`);
      const span = written(level, kind, id);
      objects.set(JSON.stringify([level, kind, id]), {
        level,
        kind,
        id,
        fields: {
          ...clean(at ? { position: at, ...rest } : rest),
          ...(kind === "place" && span ? { arguments: argumentsOf(plan.source, span) } : {}),
        },
        place: span && plan.place(span),
        span,
        statement: span && plan.source.slice(span.start, span.end),
      });
    }
    const { elements: _, walls: __, drawn: ___, instances: ____, zones: _____, title, level: ______, ...own } = ir;
    const fields = clean({ ...own, title_block: title });
    objects.set(JSON.stringify([level, "plan", "drawing"]), {
      level,
      kind: "plan",
      id: "drawing",
      fields,
      place: null,
      statement: null,
    });
  }
  return { ...plan, objects, loose };
}

const mm = (v) => `${v} mm`;
function show(field, value) {
  if (value === undefined || value === null) return "none";
  if (field === "position") return `(${value.x}, ${value.y}) mm`;
  if (field === "size" && isObject(value) && value.w !== undefined) return `${value.w} × ${value.h} mm`;
  if (field === "line") return clip(value.map((p) => `(${p.x}, ${p.y})`).join(" "));
  if (field === "exists") return value ? "drawn" : "not drawn";
  if (field === "rooms") return value.map((r) => r ?? "no room").join(" and ");
  if (typeof value === "number" && IN_MM.has(field)) return mm(value);
  return clip(value);
}

/** The difference where the two values have one, with its sign. */
function difference(field, before, after) {
  if (typeof before === "number" && typeof after === "number") {
    const change = round(after - before);
    return { change, shown: `${change > 0 ? "+" : "−"}${Math.abs(change)}${IN_MM.has(field) ? " mm" : ""}` };
  }
  if (field !== "position" || !isObject(before) || !isObject(after)) return { change: null, shown: null };
  const change = { x: round(after.x - before.x), y: round(after.y - before.y) };
  const along = [
    change.x ? `${Math.abs(change.x)} mm ${change.x < 0 ? "left" : "right"}` : "",
    change.y ? `${Math.abs(change.y)} mm ${change.y < 0 ? "up" : "down"}` : "",
  ];
  return { change, shown: along.filter(Boolean).join(", ") };
}

/** The line that binds `name`, when there is just one. */
function letLine(draft, name) {
  const found = [];
  for (const [i, line] of draft.source.split("\n").entries()) {
    const [word, bound] = line.trim().split(/[\s=]+/, 2);
    if (word === "let" && bound === name) found.push(i + 1);
  }
  return found.length === 1 ? { file: draft.revision.file, version: draft.revision.id, line: found[0] } : null;
}

/** Every difference between the two drafts, one row for each field of each object. */
function compare(was, now, report) {
  const rows = [];
  const unchanged = [];
  const add = (row) => rows.push(row);
  for (const l of report.lets) {
    const { name, before = null, after = null, reads } = l;
    add({
      level: null,
      kind: "let",
      object: name,
      field: "value",
      before,
      after,
      nth: rows.filter((r) => r.object === name).length + 1,
      unit: null,
      change: null,
      change_shown: null,
      // A component's parameter has no text of its own. What it is given stands where the component is placed.
      shown: [before, after].map((v) =>
        (before ?? after) === null ? "given where the component is used" : clip(v ?? "none"),
      ),
      parameter: (before ?? after) === null && !reads,
      places: [letLine(was, name), letLine(now, name)],
      ...(reads ? { reads } : {}),
    });
  }
  for (const key of new Set([...was.objects.keys(), ...now.objects.keys()])) {
    const [a, b] = [was.objects.get(key), now.objects.get(key)];
    const { level, kind, id: object, derived } = b ?? a;
    const both = { level, kind, object, places: [a?.place ?? null, b?.place ?? null] };
    const row = (field, before, after) => {
      const { change, shown: change_shown } = difference(field, before, after);
      const unit = IN_MM.has(field) ? "mm" : null;
      const shown = [show(field, before), show(field, after)];
      add({
        ...both,
        field,
        before: before ?? null,
        after: after ?? null,
        unit,
        change,
        change_shown,
        shown,
        derived,
        a,
        b,
      });
    };
    if (!a || !b) {
      row("exists", Boolean(a), Boolean(b));
      continue;
    }
    const fields = [...new Set([...Object.keys(a.fields), ...Object.keys(b.fields)])];
    const differ = fields.filter((f) => !same(a.fields[f], b.fields[f]));
    for (const f of differ) row(f, a.fields[f], b.fields[f]);
    if (!differ.length && kind !== "plan") unchanged.push({ level, kind, object });
  }
  // A number the compiler gave can pass to the next object, so these are compared as a whole and never paired.
  const open = [];
  for (const key of new Set([...was.loose.keys(), ...now.loose.keys()])) {
    const [level, kind] = JSON.parse(key);
    const [a, b] = [was, now].map((d) => d.loose.get(key) ?? []);
    const left = new Map();
    for (const e of a) push(left, digest(e.fields), e);
    const fresh = b.filter((e) => !left.get(digest(e.fields))?.pop());
    const gone = [...left.values()].flat();
    if (!fresh.length && !gone.length) unchanged.push({ level, kind, object: null, count: b.length });
    else open.push({ level, kind, gone, fresh });
  }
  return { rows, unchanged, open };
}

/** Lines only one draft has and no row stands on: a comment, a component's first line, or a statement that draws the same. */
function otherText(was, now, rows) {
  const split = (d) => d.source.split("\n");
  const bags = [was, now].map((d) => {
    const bag = new Map();
    for (const line of split(d)) bag.set(line, (bag.get(line) ?? 0) + 1);
    return bag;
  });
  const told = [new Set(), new Set()];
  for (const r of rows)
    for (const [i, p] of r.places.entries()) {
      if (!p) continue;
      const lines = ((i ? r.b : r.a)?.statement ?? "").split("\n").length;
      for (let n = 0; n < lines; n++) told[i].add(p.line + n);
    }
  const only = [was, now].map((d, i) => {
    const other = new Map(bags[1 - i]);
    const found = [];
    for (const [n, line] of split(d).entries()) {
      const left = other.get(line) ?? 0;
      if (left) other.set(line, left - 1);
      else if (!told[i].has(n + 1)) found.push(n + 1);
    }
    return found;
  });
  const order = was.source !== now.source && same(...bags.map((b) => [...b].sort()));
  return { before: only[0], after: only[1], order };
}

/** "same", "order" where just the order of the marks differs, or "other". */
function drawnAlike(one, two) {
  if (one === two) return "same";
  // `svg` is the first page alone.
  const [a, b] = [one, two].map((source) => {
    const { svg, pages } = compile(source);
    return pages ? pages.map((p) => `${p.level} ${p.svg}`) : [svg];
  });
  if (same(a, b)) return "same";
  const marks = (svg) =>
    svg
      .split("<")
      .map((m) => m.trim())
      .sort();
  return same(a.map(marks), b.map(marks)) ? "order" : "other";
}

/** The plan's own `let` of that name, as its span after the `=`. One inside a component or a block is another one. */
function ownLet(source, name, value) {
  const set = applyLetOverride(source, name, "0");
  if (!set.ok || set.before.trim() !== String(value).trim()) return null;
  const { span } = parse(source).plan.body.find((n) => n.kind === "let" && n.name === name);
  return { start: span.end - set.before.length, end: span.end, text: set.before };
}

/** The parent with these stretches replaced, or null where two of them meet or the result is no plan. */
function rewritten(was, edits) {
  let draft = "";
  let at = 0;
  for (const { start, end, text: put } of [...edits].sort((a, b) => a.start - b.start)) {
    if (start < at) return null;
    draft += was.source.slice(at, start) + put;
    at = end;
  }
  draft += was.source.slice(at);
  if (draft === was.source) return was;
  try {
    return readDraft({ id: "as asked", file: was.revision.file, source: draft });
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return null;
  }
}

/**
 * Why a row is there. The parent is rewritten with what the host asked for and nothing else, and read like any
 * draft. What it gives too was asked for or follows from it. Nobody asked for the rest, whatever led to it.
 */
function explain(rows, open, brief, was, now, report) {
  const asks = new Map();
  for (const ask of brief.changes)
    asks.set(JSON.stringify(ask.parameter ? [null, ask.parameter, "value"] : [ask.level, ask.object, ask.field]), ask);
  const met = new Set();
  const says = (v) => (v === null ? null : String(v).trim());
  const lets = [];
  // By where it starts: the line in both drafts, the rows asked for in it, and what was asked.
  const statements = new Map();
  const added = [];
  let whole = true;
  for (const row of rows) {
    const ask = asks.get(JSON.stringify([row.level, row.object, row.field]));
    const fits = (x, y) => (row.kind === "let" ? says(x) === says(y) : same(clean(x), y));
    // One line of the brief asks for one change. A second one that looks the same is not it.
    if (!ask || met.has(ask) || !fits(ask.from, row.before) || !fits(ask.to, row.after)) continue;
    if (row.kind === "let") {
      const [from, to] = [ownLet(was.source, row.object, ask.from), ownLet(now.source, row.object, ask.to)];
      if (!from || !to) continue;
      lets.push({ ...from, text: to.text });
    } else if (row.a?.span && (row.b?.span || !row.b)) {
      const { start } = row.a.span;
      if (!statements.has(start)) statements.set(start, { a: row.a, b: row.b, row, asks: new Map() });
      // A component placed twice has the line once, so the same words of it are asked for once.
      statements.get(start).asks.set(JSON.stringify([ask.field, ask.from, ask.to]), ask);
    } else if (!row.a && row.b?.span) added.push(row.b.span);
    else whole = false;
    met.add(ask);
    row.cause = { how: "asked", text: ask.reason, cite: `${brief.file} ${ask.cite}` };
  }
  const within = (span, list) => Boolean(span) && list.some((o) => o.start <= span.start && span.end <= o.end);
  const outer = (list) =>
    [...new Map(list.map((o) => [JSON.stringify([o.start, o.end]), o])).values()].filter(
      (o, _, every) => !every.some((p) => p !== o && within(o, [p])),
    );
  const more = [];
  const edits = [];
  const gone = outer([...statements.values()].filter(({ b }) => !b).map(({ a }) => a.span));
  for (const { a, b, row, asks: given } of statements.values()) {
    if (!b || within(a.span, gone)) continue;
    const line = asAsked(a.statement, b.statement, [...given.values()]);
    for (const e of line.edits) edits.push({ start: a.span.start + e.start, end: a.span.start + e.end, text: e.text });
    if (line.more.length) more.push({ row, words: line.more });
  }
  const first = rewritten(was, lets);
  const full = statements.size
    ? rewritten(was, [...lets.filter((l) => !within(l, gone)), ...edits, ...gone.map((o) => ({ ...o, text: "" }))])
    : first;
  const expected = full ?? first ?? was;
  // The brief does not say where a new object is written, so it is taken out of the new draft instead.
  const without = added.length
    ? rewritten(
        now,
        outer(added).map((o) => ({ ...o, text: "" })),
      )
    : now;
  if (!full || !without) whole = false;
  const asked = [
    [...statements.values()].map(({ a }) => a.span),
    [...added, ...[...statements.values()].flatMap(({ b }) => (b ? [b.span] : []))],
  ];
  const isOwn = (e, side) => within(e?.span, asked[side]);

  const links = new Map();
  const reported = [
    ...report.changed.map((c) => [report.coverage.elements.after[0] ?? 1, c]),
    ...(report.other_storeys ?? []).flatMap((s) => s.changed.map((c) => [s.level, c])),
  ];
  for (const [level, c] of reported) if (c.id) links.set(JSON.stringify([level, c.kind, c.id]), c);
  const by = names([...met].map((a) => a.parameter ?? `${a.object} ${a.field}`));
  // A parameter that is the same again once the parent has what was asked for, follows from that.
  const still =
    rows.some((r) => r.parameter) &&
    without &&
    new Set(impact(expected.source, without.source).lets?.map((l) => l.name));
  for (const row of rows) {
    if (row.cause) continue;
    if (row.parameter && still && !still.has(row.object)) {
      row.cause = { how: "follows", text: `${by} as asked`, cite: null };
      continue;
    }
    const key = JSON.stringify([row.level, row.kind, row.object]);
    const value = (d) => {
      const o = d?.objects.get(key);
      return row.field === "exists" ? Boolean(o) : (o?.fields[row.field] ?? null);
    };
    // A line that was asked about cannot vouch for anything else that stands in it, in either draft.
    const own = isOwn(row.a, 0) || isOwn(row.b, 1);
    const base = own ? (first ?? was) : expected;
    const has = row.field === "exists" || base.objects.has(key);
    const given =
      has && (same(value(base), row.after) || (!own && without !== null && same(value(base), value(without))));
    if (row.kind !== "let" && given) {
      row.cause = { how: "follows", text: `${by} as asked`, cite: null };
      continue;
    }
    const via = links.get(key)?.why?.at(-1);
    const line = row.a?.statement;
    if (row.reads) row.cause = { how: "not asked", text: clip(`it reads ${names(row.reads)}`), cite: null };
    else if (row.derived || !line || line !== row.b?.statement)
      row.cause = { how: "not asked", text: "the brief does not ask for this", cite: null };
    else if (via)
      row.cause = { how: "not asked", text: `it comes from ${clip(via.name)}: ${clip(via.change)}`, cite: null };
    else
      row.cause = { how: "unexplained", text: "its own line is the same, and nothing asked for moves it", cite: null };
  }
  const bag = (d, key) => (d.loose.get(key) ?? []).map((e) => digest(e.fields)).sort();
  for (const o of open) {
    const key = JSON.stringify([o.level, o.kind]);
    // The `walls from rooms` statement is listed beside the walls it makes. It is the asked line itself, and only
    // the words of the brief were carried over from that. What else is in it has rows of its own.
    const own = o.kind !== "walls" && (o.gone.some((e) => isOwn(e, 0)) || o.fresh.some((e) => isOwn(e, 1)));
    o.asked = !own && [now, without].some((d) => d && same(bag(expected, key), bag(d, key)));
  }
  // A parameter whose own text stayed follows, unless one it reads, at any remove, was not asked for.
  const readers = new Map();
  for (const row of rows) for (const name of row.reads ?? []) push(readers, name, row);
  const astray = rows
    .filter((r) => r.kind === "let" && !r.reads && !["asked", "follows"].includes(r.cause.how))
    .map((r) => r.object);
  const seen = new Set(astray);
  for (const name of astray)
    for (const { object } of readers.get(name) ?? [])
      if (!seen.has(object)) {
        seen.add(object);
        astray.push(object);
      }
  for (const row of rows) if (row.reads && !seen.has(row.object)) row.cause.how = "follows";
  return {
    undone: brief.changes.filter((a) => !met.has(a)),
    more,
    // The last word is the drawing's: it holds what no row above reads.
    drawn: whole ? drawnAlike(expected.source, without.source) : null,
  };
}

/** The warnings of both drafts. One that stood before still stands, and "nothing new" must not hide it. */
function warningRows(was, now, report) {
  const list = diagnosticList(was.source, now.source, { impact: report });
  const rows = [];
  const spans = (draft) => {
    const lines = new Map();
    for (const e of [...draft.objects.values(), ...[...draft.loose.values()].flat()])
      if (e.place) push(lines, e.place.line, e);
    return lines;
  };
  const owner = (draft, all, d) => {
    if (!d.span || d.file !== undefined) return [];
    const line = draft.place(d.span).line;
    const level = d.level ?? null;
    return (all.get(line) ?? []).filter((e) => level === null || e.level === level).map((e) => e.id);
  };
  const read = (draft, all, { compile, check }) => {
    const seen = new Set();
    const out = [];
    for (const d of [...compile, ...(check.diagnostics ?? [])]) {
      const key = JSON.stringify([d.code, d.span?.start, d.span?.end, d.level ?? null, d.message]);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push({
        level: d.level ?? null,
        code: d.code ?? d.severity,
        objects: [...new Set(owner(draft, all, d))].slice(0, MAX_NAMED),
        message: clip(d.message),
        expected: Boolean(d.expectation),
        place: d.span && d.file === undefined ? draft.place(d.span) : null,
      });
    }
    return out;
  };
  const take = (from, item) => {
    const hit = (r) => r.code === item.code && r.level === (item.level ?? null) && !r.state;
    const object = item.object ?? item.among?.[0];
    const at = from.find((r) => hit(r) && r.objects.includes(object)) ?? from.find(hit);
    if (at) return at;
    const row = {
      level: item.level,
      code: item.code,
      objects: object ? [object] : [],
      message: null,
      expected: false,
      place: null,
    };
    from.push(row);
    return row;
  };
  const before = read(was, spans(was), list.raw.original);
  const after = read(now, spans(now), list.raw.candidate);
  if (list.compared) {
    for (const item of list.new) take(after, item).state = "new";
    for (const item of list.fixed) take(before, item).state = "gone";
    for (const r of after) r.state ??= "stood before and still does";
    rows.push(...after, ...before.filter((r) => r.state === "gone"));
  } else {
    // Not told apart by their objects. One whose words the earlier draft does not have may still be new.
    const said = new Map();
    const words = (r) => JSON.stringify([r.level, r.code, r.message]);
    for (const r of before) push(said, words(r), r);
    for (const r of after)
      rows.push({ ...r, state: `in ${now.revision.id}, ${NOT_COMPARED}`, maybe_new: !said.get(words(r))?.pop() });
    for (const r of before) rows.push({ ...r, state: `in ${was.revision.id}, ${NOT_COMPARED}` });
  }
  return { compared: list.compared, rows, why: [...new Set(list.notes.map((n) => n.kind))] };
}

/** What the record of the tool calls says about this very draft. An answer to another text stays with that text. */
function readChecks(given, was, now) {
  const every = (status, why) => TOOL_CHECKS.map(([tool, name]) => ({ tool, name, status, why, scope: null }));
  if (!given) return { rows: every(UNKNOWN, "no-record"), requests: [], verified: null, lock: [], problem: null };
  onlyKeys(given, ["text", "digest"], "The record");
  if (typeof given.text !== "string" || given.text.length > MAX_RECORD) fail("The record is not text, or too long");
  const broken = (problem) => ({ rows: every(UNKNOWN, problem), requests: [], verified: null, lock: [], problem });
  let host;
  let state;
  try {
    host = resume(given.text, given.digest);
    state = host.ok ? JSON.parse(given.text) : null;
  } catch {
    fail("The record cannot be read");
  }
  if (!host.ok) return broken(host.reason.code);
  const taken = host.propose(now.source);
  if (!taken.ok) return broken(`record-${taken.reason.code}`);
  const report = host.report();
  const otherParent = state.parent !== was.source;
  const hash = sourceHash(now.source);
  const rows = TOOL_CHECKS.map(([tool, name]) => {
    const answer = report.requests.findLast((r) => r.tool === tool && r.sourceHash === hash && r.scope);
    const scope = answer?.scope ?? null;
    const found = report.checks[name] ?? { status: NOT_RUN, why: "no-locks-named" };
    // `impact` compares with the record's own parent. Against another one its answer is about another change.
    if (otherParent && tool === "impact") return { tool, name, status: UNKNOWN, why: "other-parent", scope: null };
    return { tool, name, status: found.status, why: found.why ?? null, details: found.details, scope };
  });
  const called = (h) => (h === hash ? now.revision.id : h === sourceHash(was.source) ? was.revision.id : null);
  const requests = report.requests.map((r) => ({
    id: r.id,
    tool: r.tool,
    revision: called(r.sourceHash),
    source_hash: r.sourceHash,
    attempt: r.attempt,
    cancelled: r.cancelled,
    delivered: r.delivered,
    outcome: r.outcome,
    why: r.why ?? null,
    late: r.late,
  }));
  return { rows, requests, verified: report.verified, lock: state.lock, problem: otherParent ? "other-parent" : null };
}
const TOOL_CHECKS = Object.entries(TOOLS).flatMap(([tool, list]) => list.map((name) => [tool, name]));

const ADVICE = {
  failed: "Change the draft",
  [UNKNOWN]: "Find out whether it ran before asking again",
  [NOT_RUN]: "Run it on this draft",
};

/**
 * The sheet for `revision`, made from `parent`. Each is { revision, evidence } as for the quantities.
 * `brief` is { file, value }, what the host holds. `record` is { text, digest } from receipts.mjs.
 */
export function revisionTable({ now: current, was: earlier, brief: given, record = null }) {
  for (const [side, what] of [
    [current, "The revision"],
    [earlier, "The parent"],
  ])
    onlyKeys(side, ["file", "source", "evidence"], what);
  onlyKeys(given, ["file", "value"], "The brief");
  const brief = readBrief({ file: text(given.file, "The brief's file"), value: given.value });
  const side = ({ file, source }, id) => ({ id, file, source });
  const [b, a] = [side(current, brief.revision), side(earlier, brief.parent)];
  const [now, was] = [readDraft(b), readDraft(a)];
  const problems = [];
  const to_check = [];
  const problem = (code, no, detail) => problems.push({ code, no, detail });
  const need = (no, needs) => to_check.push({ no, needs });

  const hashes = { now: sourceHash(now.source), was: sourceHash(was.source) };
  const standing = brief.selected === hashes.now ? "selected" : "candidate";
  if (brief.selected === null) need(null, `the host has not said that ${b.id} is the selected draft`);
  else if (standing === "candidate")
    problem("not-the-selected-draft", null, `the host selected ${brief.selected}, and this text is ${hashes.now}`);
  if (brief.parent_hash === null) need(null, `the host has not said which text ${a.id} is`);
  else if (brief.parent_hash !== hashes.was)
    problem("other-parent", null, `the host holds ${brief.parent_hash} as ${a.id}, and this text is ${hashes.was}`);

  const report = impact(was.source, now.source);
  const { rows, unchanged, open } = compare(was, now, report);
  const { undone, more, drawn } = explain(rows, open, brief, was, now, report);
  const text_only = otherText(was, now, rows);
  const quantities = quantityTable(b, current.evidence ?? [], { revision: a, evidence: earlier.evidence ?? [] });
  const counted = quantities.rows.filter((r) => r.change !== 0);
  // A count of doors loses one without naming it, so the earlier rows say what they counted.
  const held = new Map(quantityTable(a, earlier.evidence ?? []).rows.map((r) => [r.no, r.objects]));
  const objectsOf = (r) => [...new Set([...r.objects, ...(held.get(r.no) ?? [])])];

  const touched = new Set(counted.flatMap((r) => objectsOf(r).map((id) => JSON.stringify([r.level, id]))));
  const details = new Map(
    brief.sheets
      .filter((s) => Array.isArray(s.shows))
      .map((s) => [s.no, new Set(s.shows.map((o) => JSON.stringify([o.level, o.object])))]),
  );
  const schedules = brief.sheets.filter((s) => s.shows === "quantities").map((s) => s.no);
  const sheetsFor = (level, ids) =>
    brief.sheets
      .filter(({ no, shows }) => {
        if (shows === "plan") return true;
        const set = shows === "quantities" ? touched : details.get(no);
        return ids.some((id) => set.has(JSON.stringify([level, id])));
      })
      .map((s) => s.no);
  const redraw = (sheets) =>
    sheets.length ? `Issue ${names(sheets)} again as ${b.id}` : "Say which sheets show it, as the brief lists none";

  const numberOf = (r) =>
    ["change", r.level, r.kind, r.object, r.field].filter((v) => v !== null).join(".") +
    ((r.nth ?? 1) > 1 ? `.${r.nth}` : "");
  for (const { row, words: list } of more) {
    const said = list.map(({ gone, come }) =>
      clip(gone && come ? `${gone.word} → ${come.word}` : come ? `+${come.word}` : `−${gone.word}`, 60),
    );
    problem(
      "statement-has-more",
      numberOf(row),
      `its line also changes ${names(said)}, and the brief does not give that`,
    );
  }
  const changes = rows.map(
    ({ a: _, b: __, derived: ___, places, reads: ____, parameter: _____, shown, nth = 1, ...r }) => {
      const no = numberOf({ ...r, nth });
      const sheets = r.kind === "let" ? [] : sheetsFor(r.level, [r.object]);
      const asked = r.cause.how === "asked" || r.cause.how === "follows";
      if (r.cause.how === "asked" && r.field === "exists" && r.after)
        need(no, `the brief says only that it is new. Read line ${places[1]?.line ?? "?"} for the rest`);
      if (!asked) problem("change-not-asked", no, `${r.kind} ${r.object} ${r.field}: ${shown[0]} → ${shown[1]}`);
      return {
        no,
        revision: b.id,
        ...r,
        before: carried(r.before),
        after: carried(r.after),
        before_shown: shown[0],
        after_shown: shown[1],
        sheets,
        sources: places.filter(Boolean),
        scope: "Both drafts, read as they are drawn",
        next: !asked
          ? "Ask the host, or take it back"
          : r.kind === "let"
            ? "See the rows that follow from it"
            : redraw(sheets),
      };
    },
  );
  for (const ask of undone)
    problem(
      "asked-not-done",
      null,
      `${brief.file} ${ask.cite} asks for ${ask.parameter ?? `${ask.object} ${ask.field}`} ${clip(ask.from, 60)} → ${clip(ask.to, 60)}, and no change is that one`,
    );
  const bag = (list) => list.slice(0, MAX_NAMED).map((e) => ({ id: e.id, source: e.place, fields: clip(e.fields) }));
  const unpaired = open.map(({ level, kind, gone, fresh, asked }) => {
    const no = `unpaired.${level}.${kind}`;
    // The brief cannot name these. They may differ only as the changes asked for make them differ.
    if (!asked) problem("change-not-asked", no, `${kind} without an id, and the changes asked for do not give this`);
    need(no, `${gone.length} only in ${a.id} and ${fresh.length} only in ${b.id} have no id of their own`);
    return {
      no,
      level,
      kind,
      only_before: { count: gone.length, first: bag(gone) },
      only_after: { count: fresh.length, first: bag(fresh) },
      asked,
      sheets: sheetsFor(level, []),
      next: "Write ids, or compare these by eye",
    };
  });
  if (drawn === "other" && !problems.some((p) => ["change-not-asked", "statement-has-more"].includes(p.code)))
    problem("drawing-differs", null, "the drawing is not the one the changes asked for give, and no row says where");
  if (drawn === "order")
    need("drawing", "the same marks are drawn in another order, so look where two of them overlap");
  if (drawn === null)
    problem("drawing-not-compared", null, "the parent could not be redrawn with just the changes asked for");
  if (text_only.before.length || text_only.after.length || text_only.order)
    need("text", "the texts differ on lines that no row stands on");

  const byObject = new Map();
  for (const c of changes) if (c.level !== null) push(byObject, JSON.stringify([c.level, c.object]), c.no);
  const moved = new Map(counted.map((r) => [r.no, r]));
  const quantity = [];
  for (const r of quantities.rows) {
    const parts = r.section.endsWith("total") || r.section === "covered";
    // A total that did not move says nothing about its rooms, so the rooms that did stand beside it.
    const inside = parts
      ? counted.filter(
          (c) =>
            c.level === r.level &&
            c.change !== null &&
            (r.section === "centreline-total"
              ? c.section === "centreline"
              : c.section === "net" || (r.section === "covered" && c.section === "doorway")),
        )
      : [];
    if (!moved.has(r.no) && !inside.length) continue;
    const ids = objectsOf(r);
    const because = [...new Set(ids.flatMap((id) => byObject.get(JSON.stringify([r.level, id])) ?? []))];
    const unknown = r.change === null;
    const settled = because.length || inside.length;
    if (!unknown && !settled) need(`quantity.${r.no}`, "it moved, and no change above names its objects");
    quantity.push({
      no: `quantity.${r.no}`,
      row: r.no,
      level: r.level,
      revision: b.id,
      objects: ids,
      unit: r.unit,
      before: r.before.raw,
      after: r.raw,
      before_shown: r.before.shown,
      after_shown: r.shown,
      change: r.change,
      change_shown: r.change_shown,
      status: r.status,
      cause: {
        because: because.slice(0, MAX_NAMED),
        because_count: because.length,
        made_of: inside.slice(0, MAX_NAMED).map((c) => ({ row: c.no, change: c.change, change_shown: c.change_shown })),
        made_of_count: inside.length,
        text: unknown
          ? r.change_reason
          : settled
            ? null
            : "no change above names its objects. Look at the records, and at what has no id",
      },
      sheets: schedules,
      sources: r.sources,
      field: r.field,
      scope: r.scope,
      next: unknown ? "Settle it in both drafts" : "Carry both figures, not the total alone",
    });
  }
  for (const p of quantities.problems) problem(`quantity-${p.code}`, null, p.detail);
  for (const p of quantities.parent.problems) problem(`quantity-${p.code}`, null, `${p.detail}, in ${a.id}`);
  for (const c of quantities.to_check) need(`quantity.${c.no}`, c.needs);

  const keep = brief.keep.map((k) => {
    const no = ["keep", k.level, k.object, k.field].filter((v) => v !== null).join(".");
    // A zone may share its name with a room. The room is meant then.
    const frame = (o) => o.kind === "zone" || o.kind === "place";
    const all = (d) => [...d.objects.values()].filter((o) => o.level === k.level && o.id === k.object);
    const real = [...all(was), ...all(now)].some((o) => !frame(o));
    const find = (d) => all(d).filter((o) => !real || !frame(o));
    const [old, mine] = [find(was), find(now)];
    const row = { no, level: k.level, object: k.object, field: k.field, asked: `${brief.file} ${k.cite}` };
    const end = (status, more) => ({ ...row, status, before: null, after: null, changes: [], sources: [], ...more });
    const hole = !old.length && !mine.length ? "neither draft has it under an id of its own" : null;
    const two = old.length > 1 || mine.length > 1 ? "two objects share this id" : null;
    const [x, y] = [old[0]?.fields, mine[0]?.fields];
    const unread =
      k.field !== null && x && y && x[k.field] === undefined && y[k.field] === undefined
        ? `it has no ${k.field} to compare. It has ${names(Object.keys(y))}`
        : null;
    if (hole ?? two ?? unread) {
      problem("keep-not-compared", no, hole ?? two ?? unread);
      return end(NOT_COMPARED, { next: "Correct the brief, or write the id in the plan" });
    }
    const sources = [old[0]?.place, mine[0]?.place].filter(Boolean);
    const said = k.field === null ? {} : { before: carried(x?.[k.field]), after: carried(y?.[k.field]) };
    const hit = changes.filter(
      (c) =>
        c.level === k.level &&
        c.object === k.object &&
        [old[0]?.kind, mine[0]?.kind].includes(c.kind) &&
        (k.field === null || [k.field, "exists"].includes(c.field)),
    );
    // The agreed figure counts, also where both drafts have another one.
    const other = k.value !== undefined && !same(clean(k.value), y?.[k.field]);
    if (!hit.length && !other) return end(SAME, { ...said, sources, next: null });
    const detail = other
      ? `the brief says ${show(k.field, k.value)}, and ${b.id} has ${show(k.field, y?.[k.field])}`
      : hit.map((c) => `${c.field}: ${c.before_shown} → ${c.after_shown}`).join("; ");
    problem("keep-changed", no, detail);
    return end(CHANGED, { ...said, changes: hit.map((c) => c.no), sources, next: "Put it back, or ask the host" });
  });

  const warnings = warningRows(was, now, report);
  if (!warnings.compared) need("warning", `the two drafts' warnings are not compared: ${names(warnings.why)}`);
  const numbered = new Map();
  const warning = warnings.rows.map(({ place, maybe_new = false, ...w }) => {
    const base = ["warning", w.level, w.code, w.objects[0] ?? null].filter((v) => v !== null).join(".");
    const n = (numbered.get(base) ?? 0) + 1;
    numbered.set(base, n);
    const no = n === 1 ? base : `${base}.${n}`;
    if (!w.expected && (w.state === "new" || maybe_new))
      problem("new-warning", no, w.message ?? `${w.code} is only in ${b.id}`);
    return {
      no,
      ...w,
      sheets: w.objects.length ? sheetsFor(w.level ?? now.storeys[0].level, w.objects) : [],
      sources: place ? [place] : [],
      next:
        w.state === "gone" ? null : w.expected ? "The plan gives its reason" : "Settle it, or write why it may stay",
    };
  });

  const checks = readChecks(record, was, now);
  if (checks.problem)
    problem(
      `record-${checks.problem}`.replace("record-record-", "record-"),
      null,
      RECORD[checks.problem] ?? checks.problem,
    );
  const check = checks.rows.map(({ tool, name, status, why, details = [], scope }) => {
    const no = `check.${tool}.${name}`;
    if (status === "failed")
      problem("check-failed", no, [why, ...details.map((d) => d.code ?? d.keep)].filter(Boolean).join(", "));
    else if (status !== PASSED) need(no, `${status}${why ? ` (${why})` : ""}`);
    return { no, tool, name, revision: b.id, status, why, details, scope, next: ADVICE[status] ?? null };
  });
  // A lock check that passed speaks only for the ids it was given.
  const locks = check.find((c) => c.name === "locks");
  const uncovered = brief.keep.filter((k) => k.field === null && !checks.lock.includes(k.object)).map((k) => k.object);
  if (locks.status === PASSED && !checks.lock.length) need(locks.no, "no lock was checked, as the record names none");
  else if (locks.status === PASSED && uncovered.length)
    need(locks.no, `the lock check did not name ${names(uncovered)}`);
  for (const [name, why] of OUTSIDE)
    check.push({
      no: `check.${name}`,
      tool: null,
      name,
      revision: b.id,
      status: NOT_RUN,
      why,
      details: [],
      scope: null,
      next: null,
    });

  const passed = checks.rows.every((c) => c.status === PASSED);
  const last = passed
    ? { source: now.source, from: "checks" }
    : checks.verified && !checks.problem && checks.verified.from === "checks"
      ? checks.verified
      : { source: was.source, from: "host" };
  const hash = sourceHash(last.source);
  const revision = hash === hashes.now ? b.id : hash === hashes.was ? a.id : null;
  const seen = new Set();
  for (const { no } of [...changes, ...unpaired, ...quantity, ...keep, ...warning, ...check]) {
    if (seen.has(no)) fail(`The sheet gives two rows numbered ${no}`);
    seen.add(no);
  }
  return JSON.parse(
    JSON.stringify({
      format: FORMAT,
      revision: { ...now.revision, source_hash: hashes.now, standing },
      parent: { ...was.revision, source_hash: hashes.was },
      reason: { text: brief.reason, cite: brief.file },
      sheets: brief.sheets.map((s) => s.no),
      changes,
      unpaired,
      text_only,
      quantities: quantity,
      quantities_unchanged: quantities.rows.filter((r) => r.change === 0).map((r) => r.no),
      keep,
      unchanged,
      warnings: warning,
      checks: check,
      requests: checks.requests,
      // The text to go back to. Nothing here says that somebody accepted it.
      last_checked: { revision, from: last.from, locked: checks.lock, source_hash: hash, source: last.source },
      evidence: { now: quantities.evidence, was: quantities.parent.evidence },
      problems,
      to_check,
    }),
  );
}

const RECORD = {
  "changed-record": "the record is not the one this digest was made from",
  "wrong-format": "the record has another format",
  "other-parent": "the calls compared with another parent, so what they said about the change is not about this one",
  "record-too-many": "the record is full and does not hold this draft",
};

const LISTS = ["changes", "unpaired", "quantities", "keep", "warnings", "checks"];

/** Check a sheet somebody sent against the drafts, the brief and the record, which the checker holds separately. */
export function checkSheet(sent, inputs) {
  const own = revisionTable(inputs);
  const found = [];
  const say = (code, no, field, want, got) =>
    found.push({ code, no, field, expected: clip(want ?? null, 80), found: clip(got ?? null, 80) });
  if (!isObject(sent)) fail("The sheet must be an object");
  for (const list of LISTS) {
    const rows = Array.isArray(sent[list]) ? sent[list] : fail(`The sheet has no ${list}`);
    if (rows.length > 2 * own[list].length + 100) fail(`The sheet has far more ${list} than the drafts give`);
    const want = new Map(own[list].map((r) => [r.no, r]));
    const seen = new Set();
    for (const row of rows) {
      const no = isObject(row) && typeof row.no === "string" ? row.no : fail("A row has no row number");
      const mine = want.get(no);
      if (!mine) {
        say("extra-row", clip(no, 80), null, null, row);
        continue;
      }
      if (seen.has(no)) say("row-twice", no, null, "one row", "another");
      seen.add(no);
      for (const field of new Set([...Object.keys(mine), ...Object.keys(row).slice(0, 40)])) {
        if (same(row[field], mine[field])) continue;
        const code = list === "checks" && field === "status" && row.status === PASSED ? "not-passed" : "wrong-value";
        say(code, no, clip(field, 80), mine[field], row[field]);
      }
    }
    for (const [no, mine] of want) {
      if (seen.has(no)) continue;
      const total = own[list].some(
        (r) => seen.has(r.no) && r.change === 0 && r.cause?.made_of?.some((m) => m.row === mine.row),
      );
      say(list === "quantities" && total ? "hidden-by-total" : "missing-row", no, null, "one row", null);
    }
  }
  for (const field of new Set([...Object.keys(own), ...Object.keys(sent).slice(0, 40)]))
    if (!LISTS.includes(field) && !same(sent[field], own[field]))
      say("other-input", null, clip(field, 80), own[field], sent[field]);
  // An honest sheet can still say that something is wrong.
  return { ok: !found.length, problems: found, to_settle: own.problems };
}

const from = (sources) => sources.map((s) => `${s.file} v${s.version} line ${s.line}`).join(", ");

/** The same sheet for a person. */
export function toText(r) {
  const { revision: now, parent: was } = r;
  const lines = [
    `Revision ${now.id}, made from ${was.id}: ${r.reason.text}`,
    `${now.id} is ${now.standing === "selected" ? "the draft the host selected" : "a candidate, not the selected draft"}. This sheet approves nothing.`,
  ];
  const head = (title) => lines.push("", title);
  const sheets = (row) => (row.sheets.length ? `    on ${names(row.sheets)}` : null);
  const add = (...some) => lines.push(...some.filter(Boolean));
  head("Changed");
  if (!r.changes.length) add("  nothing drawn");
  for (const c of r.changes) {
    add(`  ${c.no}  ${c.before_shown} → ${c.after_shown}${c.change_shown ? ` (${c.change_shown})` : ""}`);
    add(`    ${c.cause.how}: ${c.cause.text}${c.cause.cite ? `. ${c.cause.cite}` : ""}`, sheets(c));
    add(c.sources.length ? `    from ${from(c.sources)}` : null, `    next: ${c.next}`);
  }
  for (const u of r.unpaired) {
    add(`  ${u.no}  ${u.only_before.count} only in ${was.id}, ${u.only_after.count} only in ${now.id}, without an id`);
    for (const [id, side] of [
      [was.id, u.only_before],
      [now.id, u.only_after],
    ])
      for (const e of side.first) add(`    ${id} line ${e.source.line}: ${e.fields}`);
    add(`    next: ${u.next}`);
  }
  const { before, after, order } = r.text_only;
  if (before.length || after.length)
    add(
      `  text  lines ${names(before) || "none"} of ${was.id} and ${names(after) || "none"} of ${now.id} differ, and no row stands on them`,
    );
  else if (order) add("  text  the same lines in another order");
  head("Quantities that moved or are not known");
  if (!r.quantities.length) add("  none");
  for (const q of r.quantities) {
    add(
      `  ${q.no}  ${q.before_shown ?? "unknown"} → ${q.after_shown ?? "unknown"}, change ${q.change_shown ?? "unknown"}`,
    );
    if (q.cause.made_of_count)
      add(
        `    made of ${q.cause.made_of.map((m) => `${m.row} ${m.change_shown}`).join(", ")}${q.cause.made_of_count > MAX_NAMED ? ` and ${q.cause.made_of_count - MAX_NAMED} more` : ""}`,
      );
    add(q.cause.text ? `    ${q.cause.text}` : null, sheets(q));
  }
  head("To stay as it was");
  if (!r.keep.length) add("  the brief names nothing");
  for (const k of r.keep)
    add(
      `  ${k.no}  ${k.status}${k.field && k.status !== NOT_COMPARED ? `, ${k.after?.starts ?? show(k.field, k.after)}` : ""}`,
    );
  const still = r.unchanged.map((u) =>
    u.object === null ? `${u.kind} × ${u.count} without an id` : `${u.kind} ${u.object}`,
  );
  add(`  also the same: ${names(still) || "nothing"}`);
  head("Warnings");
  if (!r.warnings.length) add("  none");
  for (const w of r.warnings)
    add(`  ${w.no}  ${w.state}${w.expected ? ", expected in the plan" : ""}${w.message ? `. ${w.message}` : ""}`);
  head(`Checks of ${now.id}`);
  for (const c of r.checks) add(`  ${c.no}  ${c.status}${c.why ? ` (${c.why})` : ""}`);
  if (r.requests.length) head("Calls in the record");
  for (const q of r.requests)
    add(
      `  ${q.id} ${q.tool} on ${q.revision ?? q.source_hash.slice(0, 12)}: ${q.outcome}${q.why ? ` (${q.why})` : ""}${q.late ? ", late" : ""}`,
    );
  const { last_checked: last } = r;
  head("Draft to go back to");
  add(
    `  ${last.revision ?? "another draft"} ${last.source_hash.slice(0, 12)}, ${last.from === "checks" ? `every check in the record passed${last.locked.length ? "" : ". No lock was checked, as the record names none"}` : "the host's own, not checked here"}`,
  );
  if (r.problems.length) head("To settle first");
  for (const p of r.problems) add(`  ${p.code}: ${p.no ? `${p.no}, ` : ""}${p.detail}`);
  if (r.to_check.length) head("Still to check");
  for (const c of r.to_check) add(`  ${c.no ? `${c.no}: ` : ""}${c.needs}`);
  return lines.join("\n");
}

const LOCK = ["entry", "east"];
/** The example's calls: the client stopped the first before it was sent, and the other was never asked for. */
function exampleRecord(id) {
  const host = start({ parent: revisions[parents[id]].source, lock: LOCK });
  host.propose(revisions[id].source);
  host.record({ id: host.request("impact").id, event: "cancelled", sent: false });
  return host.save();
}

/** What the host holds for revision B or C of the worked example. */
export function exampleInputs(id) {
  if (!parents[id]) fail(`Revision ${id} has no parent in the example`);
  const evidence = exampleAgreements();
  const draft = ({ file, source }) => ({ file, source, evidence });
  const file = `brief-${id}.json`;
  return {
    now: draft(revisions[id]),
    was: draft(revisions[parents[id]]),
    brief: briefOf(file, supplied(file).text),
    record: exampleRecord(id),
  };
}

const USAGE = `Usage: node revision.mjs [B|C] [--json]
       node revision.mjs plan.arch [records.jsonl ...] --parent old.arch --brief brief.json
         [--parent-records old.jsonl]... [--record calls.json --record-digest sha256] [--json | --check sheet.json]`;
const OPTIONS = {
  "--json": "flag",
  "--check": "one",
  "--parent": "one",
  "--parent-records": "many",
  "--brief": "one",
  "--record": "one",
  "--record-digest": "one",
};

/** One JSON object over any number of lines, read as a record is: a key written twice is refused. */
export function briefOf(file, body) {
  // A line break inside a JSON string is not valid JSON, so joining the lines changes nothing it says.
  const { records } = readRecords([{ file, version: "1", text: body.replace(/[\r\n]+/g, " ") }]);
  return { file, value: records[0]?.value ?? fail(`${file} is empty`) };
}

/** Code 1 means there is something to settle first, or that the sheet sent back differs. The output says which. */
export function main(args) {
  const { files, options } = commandLine(args, OPTIONS, USAGE);
  const [name = "C", ...rest] = files;
  const has = (key) => options[key] !== undefined;
  let inputs;
  if (/\.arch$/i.test(name)) {
    if (!has("--parent") || !has("--brief") || (has("--check") && has("--json"))) fail(USAGE);
    if (has("--record") !== has("--record-digest")) fail(USAGE);
    const draft = (path, evidence) => {
      const { file, source } = planFile(path);
      return { file, source, evidence };
    };
    const evidence = recordFiles(rest);
    inputs = {
      now: draft(name, evidence),
      was: draft(options["--parent"], has("--parent-records") ? recordFiles(options["--parent-records"]) : evidence),
      brief: briefOf(basename(options["--brief"]), readText(options["--brief"])),
      record: has("--record")
        ? { text: readText(options["--record"], MAX_RECORD), digest: options["--record-digest"] }
        : null,
    };
  } else {
    if (rest.length || Object.keys(options).some((key) => key !== "--json") || !parents[name]) fail(USAGE);
    inputs = exampleInputs(name);
  }
  if (has("--check")) {
    let sent;
    try {
      sent = JSON.parse(readText(options["--check"], MAX_TABLE));
    } catch (error) {
      fail(error instanceof RangeError ? error.message : "The sheet is not JSON");
    }
    const { ok, problems, to_settle } = checkSheet(sent, inputs);
    if (ok) {
      const agrees = "The sheet agrees with the drafts, the brief and the record.";
      if (!to_settle.length) return { output: agrees, code: 0 };
      const left = to_settle.map((p) => `${p.code}: ${p.no ? `${p.no}, ` : ""}${p.detail}`);
      return { output: [`${agrees} It is not settled:`, ...left].join("\n"), code: 1 };
    }
    const said = problems.map(
      (p) => `${p.code}: ${[p.no, p.field].filter(Boolean).join(" ")}, expected ${p.expected}, found ${p.found}`,
    );
    return { output: said.join("\n"), code: 1 };
  }
  const report = revisionTable(inputs);
  return {
    output: has("--json") ? JSON.stringify(report, null, 2) : toText(report),
    code: report.problems.length ? 1 : 0,
  };
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) runCommand(main);
