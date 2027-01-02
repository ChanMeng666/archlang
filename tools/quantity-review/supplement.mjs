// node tools/quantity-review/supplement.mjs <record.json>
// A quantity was first added by hand, and a later draft shows the same thing. Count it once. The host
// gives the list of what has to be measured and says which figure stands in for which. Equal figures prove
// nothing here, and an item that is left open leaves its total open.
import { isMain } from "../solver-host/native.mjs";
import { check } from "../solver-host/review.mjs";
import {
  amount,
  clip,
  decimal,
  fields,
  folded,
  list,
  load,
  respelled,
  small,
  texts,
  total,
  unitOf,
} from "./figures.mjs";

const limits = { drafts: 100, expected: 500, rows: 1000, confirmations: 1000, named: 50 };
const stages = ["planned", "drawn", "as built"];
// What makes two figures about one thing. All of it has to agree.
const about = ["project", "scope", "part", "side", "method", "unit", "stage"];
const kinds = {
  measured: { figure: true }, // read off this draft
  manual: { figure: true, person: true },
  estimate: { figure: true, person: true },
  zero: { person: true }, // somebody looked and there is none
  excluded: { person: true }, // somebody left it out of the order
};

const keyOf = (object, names = about) => JSON.stringify(names.map((n) => object[n]));

// ---- Reading the record ----

function thing(object, name, project) {
  texts(object, name, ["scope", "part", "method", ...(project ? ["project"] : [])]);
  // null is for a thing without sides. It is not a way to leave the side out.
  if (object.side !== null) texts(object, name, ["side"]);
  check(stages.includes(object.stage), `${name}.stage: expected one of ${stages.join(", ")}`);
  unitOf(object, name);
}

/** The same record sent again is one record. The same id with other content is refused. */
function once(items, name) {
  const content = (item) =>
    JSON.stringify(item, (_, v) =>
      v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v,
    );
  const byId = new Map();
  for (const item of items) {
    const before = byId.get(item.id);
    check(!before || content(before) === content(item), `${name} ${item.id} was given twice with different content`);
    if (!before) byId.set(item.id, item);
  }
  return byId;
}

function validate(record) {
  fields(record, "record", ["project", "draft", "drafts", "rows", "confirmations"], ["expected"]);
  texts(record, "record", ["project", "draft"]);
  const { drafts } = record;
  list(drafts, "drafts", limits.drafts, 1);
  texts(drafts, "drafts", [...drafts.keys()]);
  check(new Set(drafts).size === drafts.length, "one draft is listed twice");
  check(drafts.includes(record.draft), "draft is not one of drafts");

  for (const item of list(record.expected ?? [], "expected", limits.expected)) {
    fields(item, "expected", ["id", ...about.slice(1)]);
    texts(item, "expected", ["id"]);
    thing(item, item.id);
  }
  for (const row of list(record.rows, "rows", limits.rows)) {
    const { figure } = kinds[Object.hasOwn(kinds, row?.kind) ? row.kind : ""] ?? {};
    fields(
      row,
      "row",
      ["id", "kind", "of", "covers", "drafts", ...(figure ? ["value"] : [])],
      ["source", "by", "note"],
    );
    texts(row, "row", ["id", "kind", ...["source", "by", "note"].filter((f) => row[f] !== undefined)]);
    check(Object.hasOwn(kinds, row.kind), `${row.id}.kind: expected one of ${Object.keys(kinds).join(", ")}`);
    fields(row.of, `${row.id}.of`, about);
    thing(row.of, `${row.id}.of`, true);
    check(["whole", "part"].includes(row.covers), `${row.id}.covers: expected whole or part`);
    for (const draft of list(row.drafts, `${row.id}.drafts`, limits.drafts, 1))
      check(drafts.includes(draft), `${row.id}.drafts names a draft that is not listed`);
    if (!figure) continue;
    amount(row, row.id);
    check(total([row.value]) > 0n, `${row.id}: a figure of 0 is not an answer. Use zero, excluded or no row`);
    check(row.of.unit !== "piece" || total([row.value]) % 1_000_000n === 0n, `${row.id}: part of a piece`);
  }
  for (const c of list(record.confirmations, "confirmations", limits.confirmations)) {
    fields(c, "confirmation", ["id", "counts", "insteadOf", "value", "by"]);
    texts(c, "confirmation", ["id", "by"]);
    list(c.counts, `${c.id}.counts`, limits.named, 1);
    list(c.insteadOf, `${c.id}.insteadOf`, limits.named);
    if (c.value !== null) amount(c, c.id);
    const named = [...c.counts, ...c.insteadOf];
    check(new Set(named).size === named.length, `${c.id} names one row twice`);
  }
  const rows = once(record.rows, "row");
  const confirmations = once(record.confirmations, "confirmation");
  for (const c of confirmations.values())
    for (const id of [...c.counts, ...c.insteadOf])
      check(rows.has(id), `${c.id} names an unknown row ${String(id).slice(0, 32)}`);
  const items = [...once(record.expected ?? [], "expected item").values()];
  distinct(items);
  return { items, rows, confirmations: [...confirmations.values()] };
}

/** One thing on the list under two names would be counted twice. */
function distinct(items) {
  const sides = new Map();
  for (const item of items) {
    const key = folded(
      keyOf(
        item,
        about.slice(1).filter((n) => n !== "side"),
      ),
    );
    const side = item.side === null ? null : folded(item.side);
    const seen = sides.get(key) ?? sides.set(key, new Map()).get(key);
    const all = (s) => s === null || s === "both";
    const clash = seen.has(side) ? seen.get(side) : seen.size && (all(side) || seen.has(null) || seen.has("both"));
    check(!clash, `${item.id} repeats all or part of ${clash === true ? [...seen.values()][0] : clash} on the list`);
    seen.set(side, item.id);
  }
}

// ---- Counting ----

/** Why a row cannot be counted, whoever confirms it. */
function unusable(row) {
  if (row.source === undefined) return ["no evidence", `${row.id} has no source`, `the source of ${row.id}`];
  if (kinds[row.kind].person && row.by === undefined)
    return ["no evidence", `${row.id} does not say who stands behind it`, `who stands behind ${row.id}`];
  if (row.kind === "measured" && row.of.stage !== "drawn")
    return [
      "no evidence",
      `${row.id} was read off a drawing and cannot be ${row.of.stage}`,
      `a figure that is ${row.of.stage}`,
    ];
  if (row.kind === "estimate") return ["provisional", `${row.id} is an estimate`, "a measured or confirmed figure"];
}

export function supplement(record) {
  small(record);
  const { items, rows, confirmations } = validate(record);
  const { project, draft, drafts } = record;
  const now = drafts.indexOf(draft);
  const order = new Map(drafts.map((d, i) => [d, i]));
  const live = (row) => row.drafts.includes(draft);
  const later = (row) => row.drafts.every((d) => order.get(d) > now);
  // A figure read off another draft went with that draft. What a person wrote stays until somebody answers it.
  const matters = (row) => live(row) || (row.kind !== "measured" && !later(row));

  const questions = [];
  const ask = (kind, subject, reason, settledBy) => questions.push({ kind, ...subject, reason, settledBy });
  if (!items.length)
    ask("no list", {}, "nobody said what has to be measured", "the list of items, made without looking at these rows");

  for (const [item, first] of respelled(items))
    ask(
      "method spelling",
      { items: [first.id, item.id] },
      `${item.id} has ${item.method}, and ${first.id} has ${first.method}`,
      "one spelling, if they are one method, or two names that differ in more than that",
    );

  const byThing = new Map(items.map((item) => [keyOf({ ...item, project }), item]));
  // The same list with one property left out each time, to say what a stray row differs in.
  const nearly = about.map((name) => {
    const names = about.filter((n) => n !== name);
    return { name, names, map: new Map(items.map((i) => [keyOf({ ...i, project }, names), i])) };
  });
  const itemOf = new Map();
  const mine = new Map(items.map((i) => [i.id, []]));
  const use = new Map();
  for (const row of rows.values()) {
    const item = byThing.get(keyOf(row.of));
    use.set(row.id, live(row) ? "open" : later(row) ? "later draft" : "not checked for this draft");
    if (item) {
      itemOf.set(row.id, item);
      if (matters(row)) mine.get(item.id).push(row);
      continue;
    }
    if (!matters(row)) continue;
    use.set(row.id, "not on the list");
    const near = nearly.map((n) => ({ name: n.name, item: n.map.get(keyOf(row.of, n.names)) })).find((n) => n.item);
    const ours = near && (near.name === "project" ? project : near.item[near.name]);
    ask(
      "not on the list",
      { rows: [row.id] },
      near
        ? `its ${near.name} is ${row.of[near.name]}, and ${near.item.id} has ${ours}`
        : "no item on the list is this thing",
      near ? `which ${near.name} is right` : "the item it belongs to, or its removal",
    );
  }

  // A confirmation that joins two things is somebody's mistake, and the sum may hold one of them twice.
  const forItem = new Map(items.map((i) => [i.id, []]));
  for (const c of confirmations) {
    const named = [...c.counts, ...c.insteadOf].map((id) => rows.get(id));
    const things = new Set(named.map((r) => keyOf(r.of)));
    if (things.size > 1) {
      const differ = about.filter((n) => new Set(named.map((r) => r.of[n])).size > 1);
      ask(
        "mismatch",
        {
          confirmation: c.id,
          ...clip(
            "rows",
            named.map((r) => r.id),
          ),
        },
        `its rows are not about one thing. They differ in ${differ.join(", ")}`,
        "a confirmation for the rows of one item",
      );
    } else if (itemOf.has(named[0].id)) forItem.get(itemOf.get(named[0].id).id).push(c);
  }

  const lines = items.map((item) => {
    const found = mine.get(item.id);
    const names = found.map((r) => r.id);
    const open = (status, reason, settledBy) => {
      ask(status, { item: item.id, ...clip("rows", names) }, reason, settledBy);
      return { ...item, status, value: null, counted: [], excluded: [] };
    };
    const count = (counted, by) => {
      const out = counted.filter((r) => r.kind === "excluded");
      const kept = counted.filter((r) => r.kind !== "excluded");
      for (const row of found)
        use.set(row.id, out.includes(row) ? "excluded" : kept.includes(row) ? "counted" : "replaced");
      const figures = counted.filter((r) => kinds[r.kind].figure).map((r) => r.value);
      const status = figures.length ? "counted" : kept.length ? "zero" : "excluded";
      return {
        ...item,
        status,
        value: status === "excluded" ? null : decimal(total(figures), figures),
        counted: kept.map((r) => r.id),
        excluded: out.map((r) => r.id),
        ...(by && { confirmedBy: by }),
      };
    };
    if (!found.length)
      return open("missing", "nothing was received for it", "a figure, or somebody to say it is zero or excluded");

    const active = forItem.get(item.id).filter((c) => c.counts.every((id) => live(rows.get(id))));
    if (!active.length && found.length === 1) {
      const [row] = found;
      const why = unusable(row);
      if (why) return open(...why);
      if (!live(row))
        return open(
          "missing",
          `${row.id} was not checked for draft ${draft}`,
          `a look at ${row.id} against draft ${draft}`,
        );
      if (row.covers === "part")
        return open("part", `${row.id} covers only part of it`, "the other parts, confirmed together");
      return count([row]);
    }
    // Every one that speaks about this draft has a say, also one that leaves out a row.
    if (new Set(active.map((c) => JSON.stringify([...c.counts].sort()))).size > 1)
      return open(
        "conflict",
        `${active
          .slice(0, 3)
          .map((c) => c.id)
          .join(" and ")} count different rows`,
        "one of them withdrawn",
      );
    const all = active.filter((c) => names.every((id) => c.counts.includes(id) || c.insteadOf.includes(id)));
    if (!all.length)
      return open(
        "open",
        active.length ? "a confirmation leaves out some of these rows" : "nobody said which of these rows count",
        "a confirmation that names every one of these rows",
      );
    const [chosen] = all;
    const counted = chosen.counts.map((id) => rows.get(id));
    const why = counted.map(unusable).find(Boolean);
    if (why) return open(...why);
    // Two figures for the whole would be added up, and a part on its own would pass for the whole.
    if (counted.length === 1 && counted[0].covers === "part")
      return open("part", `${counted[0].id} covers only part of it`, "the other parts, confirmed together");
    if (counted.length > 1 && counted.some((r) => r.covers === "whole"))
      return open(
        "open",
        "a figure for the whole is counted with another",
        "the one figure that counts, or parts only",
      );
    const line = count(counted, chosen.by);
    const stale = active.find((c) =>
      line.value === null || c.value === null ? line.value !== c.value : total([c.value]) !== total([line.value]),
    );
    if (!stale) return line;
    for (const row of found) use.set(row.id, live(row) ? "open" : "not checked for this draft");
    return open(
      "stale",
      `${stale.id} was given for ${stale.value}, and the rows now make ${line.value}`,
      "a new confirmation",
    );
  });

  // Nothing is added across stages, methods or units. An open item, or anything open about the whole
  // record, leaves the total open.
  const general = questions.some((q) => q.item === undefined);
  const groups = new Map();
  for (const line of lines) {
    const key = keyOf(line, ["stage", "method", "unit"]);
    groups.set(key, [...(groups.get(key) ?? []), line]);
  }
  const totals = [...groups.values()].map((group) => {
    const { stage, method, unit } = group[0];
    const figures = group.filter((l) => l.value !== null).map((l) => l.value);
    const sum = decimal(total(figures), figures);
    const excluded = group.filter((l) => l.excluded.length).map((l) => l.id);
    const open = group.filter((l) => l.value === null && l.status !== "excluded").map((l) => l.id);
    return {
      stage,
      method,
      unit,
      total: general || open.length ? null : sum,
      countedSoFar: sum,
      ...clip("excluded", excluded),
      ...clip("open", open),
    };
  });
  return {
    project,
    draft,
    laterDrafts: drafts.slice(now + 1),
    settled: questions.length === 0,
    totals,
    lines,
    history: [...rows.values()].map((row) => ({ ...row, use: use.get(row.id) })),
    toClarify: questions,
  };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(args.length === 1, "usage: node supplement.mjs <record.json>");
    const report = supplement(load(args[0]));
    out(JSON.stringify(report, null, 2));
    // An open item is a question to settle, so a script must not read past it.
    return report.settled ? 0 : 1;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
