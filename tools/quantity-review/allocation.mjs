// node tools/quantity-review/allocation.mjs <record.json> [view]
// The quantities are measured, and now they are wanted by phase or by trade. Share each line out again
// without touching it, and check that nothing was lost or given twice. The host decides every share.
// With a view it prints that view as CSV. Without one it prints the whole check as JSON.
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
  millionths,
  respelled,
  small,
  texts,
  total,
  unitOf,
} from "./figures.mjs";

const limits = { lines: 1000, views: 8, groups: 200, revisions: 50, shares: 5000 };
const levels = 6;
// What `within` holds between the outer group and the inner one.
const inside = " > ";
const columns = ["project", "view", "revision", "line", "description", "method", "unit", "entry", "group", "within"];
// Each share stands in one of the last three columns, so each column can be added up by itself.
const amounts = ["original", "in_scope", "not_allocated", "withdrawn"];
const add = (map, k, v) => (map.has(k) ? map.get(k).push(v) : map.set(k, [v]));

// ---- Reading the record ----

/** Names that a spreadsheet would gather into one. */
function unique(names, what) {
  const seen = new Map();
  for (const name of names) {
    const k = folded(name);
    check(!seen.has(k), `${what} ${name} repeats ${seen.get(k)}`);
    seen.set(k, name);
  }
}
/** A cell that a spreadsheet would run instead of showing. */
function plain(object, name, names) {
  texts(object, name, names);
  for (const field of names)
    check(
      !/^[=@+-]/.test(object[field]),
      `${name}.${field}: a spreadsheet would read ${object[field][0]} as a formula`,
    );
}

function validate(record) {
  fields(record, "record", ["project", "lines", "views"]);
  plain(record, "record", ["project"]);
  for (const line of list(record.lines, "lines", limits.lines, 1)) {
    fields(line, "line", ["line", "description", "method", "unit", "value"]);
    plain(line, "line", ["line", "description", "method"]);
    unitOf(line, `line ${line.line}`);
    amount(line, `line ${line.line}`);
  }
  unique(
    record.lines.map((l) => l.line),
    "line",
  );
  for (const view of list(record.views, "views", limits.views, 1)) {
    fields(view, "view", ["name", "groups", "revisions"]);
    plain(view, "view", ["name"]);
    for (const group of list(view.groups, `${view.name}.groups`, limits.groups, 1)) {
      fields(group, "group", ["id"], ["within"]);
      plain(group, "group", Object.keys(group));
      check(
        !group.id.includes(inside),
        `${view.name}: ${group.id} has "${inside}" in it, which stands between two groups`,
      );
    }
    unique(
      view.groups.map((g) => g.id),
      `${view.name}: group`,
    );
    list(view.revisions, `${view.name}.revisions`, limits.revisions, 1);
    let shares = 0;
    for (const r of view.revisions) {
      fields(r, "revision", ["id", "shares"], ["replaces", "withdraw", "restore"]);
      plain(r, "revision", ["id", ...(r.replaces === undefined ? [] : ["replaces"])]);
      shares += list(r.shares, `${r.id}.shares`, limits.shares).length;
      for (const share of r.shares) {
        fields(share, "share", ["line", "group", "value", "unit"]);
        plain(share, "share", ["line", "group"]);
        unitOf(share, `line ${share.line}`);
        amount(share, `line ${share.line}`);
        check(millionths(share.value) > 0n, `line ${share.line}: a share of 0 does nothing`);
      }
      for (const change of [
        ...list(r.withdraw ?? [], "withdraw", limits.groups),
        ...list(r.restore ?? [], "restore", limits.groups),
      ]) {
        fields(change, `${r.id}: a change`, ["group", "by"]);
        texts(change, `${r.id}: a change`, ["group", "by"]);
      }
    }
    check(shares <= limits.shares, `${view.name}: expected up to ${limits.shares} shares`);
    unique(
      view.revisions.map((r) => r.id),
      `${view.name}: revision`,
    );
  }
  unique(
    record.views.map((v) => v.name),
    "view",
  );
}

/** Each group with everything it stands within, itself first. */
function nesting({ name, groups }) {
  const byId = new Map(groups.map((g) => [g.id, g]));
  const above = new Map();
  for (const group of groups) {
    const chain = [];
    for (let here = group; here; here = byId.get(here.within)) {
      check(!chain.includes(here.id), `${name}: ${group.id} stands within itself`);
      chain.push(here.id);
      check(chain.length <= levels, `${name}: ${group.id} is more than six levels deep`);
      check(here.within === undefined || byId.has(here.within), `${name}: ${here.id} is within an unknown group`);
    }
    above.set(group.id, chain);
  }
  return above;
}

/** The revisions from the first to the one nothing replaces. Only `replaces` says which that is. */
function inOrder({ name, revisions }) {
  const byId = new Map(revisions.map((r) => [r.id, r]));
  const replaced = new Set(revisions.map((r) => r.replaces).filter((r) => r !== undefined));
  for (const id of replaced) check(byId.has(id), `${name}: a revision replaces ${id}, which is not here`);
  const last = revisions.filter((r) => !replaced.has(r.id));
  check(last.length === 1, `${name}: ${last.length || "no"} revisions read as current. Say which one replaces which`);
  const chain = [];
  for (let here = last[0]; here; here = byId.get(here.replaces)) chain.unshift(here);
  check(chain.length === revisions.length, `${name}: some revisions replace each other in a circle`);
  return chain;
}

/** Every figure of one group and line, in one unit. */
function gather(shares) {
  const map = new Map();
  for (const s of shares) add(map, JSON.stringify([s.line, s.group, s.unit]), s.value);
  return map;
}

/**
 * Which groups are withdrawn today, and the shares they held when they were. A withdrawal stands in every
 * later revision until somebody restores the group.
 */
function withdrawals(view, chain, above) {
  const named = new Set();
  let out = new Set();
  const held = new Map();
  chain.forEach((revision, i) => {
    const step = (change, verb, good) => {
      check(above.has(change.group), `${view.name} ${revision.id}: no group ${change.group} to ${verb}`);
      check(
        good,
        `${view.name} ${revision.id}: nothing to ${verb}, ${change.group} is ${verb === "restore" ? "not " : ""}withdrawn`,
      );
    };
    for (const w of revision.withdraw ?? []) {
      step(w, "withdraw", !named.has(w.group));
      named.add(w.group);
    }
    for (const r of revision.restore ?? []) {
      check(
        !revision.withdraw?.some((w) => w.group === r.group),
        `${view.name} ${revision.id}: ${r.group} is withdrawn and restored at once`,
      );
      step(r, "restore", named.has(r.group));
      named.delete(r.group);
    }
    const now = new Set([...above].filter(([, chainUp]) => chainUp.some((g) => named.has(g))).map(([id]) => id));
    for (const id of out) if (!now.has(id)) held.delete(id);
    const before = (chain[i - 1] ?? revision).shares;
    const fresh = new Map([...now].filter((id) => !out.has(id)).map((id) => [id, []]));
    for (const share of before) fresh.get(share.group)?.push(share);
    for (const [id, shares] of fresh) held.set(id, shares);
    out = now;
  });
  return { out, held };
}

// ---- Checking one view ----

function share(record, view, ask) {
  const above = nesting(view);
  const chain = inOrder(view);
  const current = chain.at(-1);
  const { out, held: before } = withdrawals(view, chain, above);
  const lines = new Map(record.lines.map((l) => [l.line, l]));
  const byLine = new Map();
  const wrong = (kind, line, reason, settledBy, groups) =>
    ask({ kind, view: view.name, line, ...(groups && { groups }), reason, settledBy });

  for (const s of current.shares) {
    if (!lines.has(s.line))
      wrong("unknown line", s.line, "no such line was measured", "the line it belongs to", [s.group]);
    else if (!above.has(s.group))
      wrong("unknown group", s.line, `${s.group} is not a group of this view`, "a group of this view", [s.group]);
    else add(byLine, s.line, s);
  }

  // A withdrawn group keeps what it held. Anything else moves a quantity in or out of the order unseen.
  // Sums, because an earlier revision may have given one group two shares of a line.
  const held = gather([...before.values()].flat());
  const now = gather(current.shares.filter((s) => out.has(s.group)));
  for (const k of new Set([...held.keys(), ...now.keys()])) {
    const [line, group, unit] = JSON.parse(k);
    const was = held.get(k) ?? [];
    const is = now.get(k) ?? [];
    if (total(was) === total(is)) continue;
    const said = (figures) => (figures.length ? `${decimal(total(figures), figures)} ${unit}` : "none");
    wrong(
      "withdrawn share changed",
      line,
      `${group} held ${said(was)} of it when it was withdrawn, and now ${said(is)}`,
      `restore ${group} before its shares are changed`,
      [group],
    );
  }

  const entries = [];
  for (const line of record.lines) {
    const all = byLine.get(line.line) ?? [];
    const say = (kind, reason, settledBy, groups) => wrong(kind, line.line, reason, settledBy, groups);
    entries.push({ line, entry: "original", original: line.value });
    const groups = new Set();
    let good = true;
    for (const s of all) {
      if (groups.has(s.group))
        say("given twice", `${s.group} has two shares of it`, "one share for each group", [s.group]);
      groups.add(s.group);
      if (s.unit !== line.unit) {
        say("other unit", `a share is in ${s.unit}, and the line is in ${line.unit}`, `the share in ${line.unit}`, [
          s.group,
        ]);
        good = false;
      }
      // Half a window in each of two phases adds up, and nobody can fit it.
      if (line.unit === "piece" && millionths(s.value) % 1_000_000n)
        say("split piece", `${s.group} gets ${s.value} of a whole piece`, "whole pieces", [s.group]);
      const status = out.has(s.group) ? "withdrawn" : "in_scope";
      entries.push({
        line,
        entry: "share",
        group: s.group,
        within: above.get(s.group).slice(1).reverse().join(inside),
        [status]: s.value,
      });
    }
    for (const group of groups) {
      const outer = above
        .get(group)
        .slice(1)
        .find((g) => groups.has(g));
      if (outer !== undefined)
        say(
          "overlap",
          `${group} is within ${outer}, and both have a share of it`,
          "shares for groups that do not hold each other",
          [outer, group],
        );
    }
    if (!good) continue;
    const figures = [line.value, ...all.map((s) => s.value)];
    const rest = millionths(line.value) - total(figures.slice(1));
    if (rest < 0n)
      say(
        "too much",
        `its shares come to ${decimal(total(figures.slice(1)), figures)}, and the line is ${line.value}`,
        "smaller shares",
      );
    if (rest > 0n) {
      const left = decimal(rest, figures);
      say("not allocated", `${left} ${line.unit} of it is in no group`, "a share for the rest");
      entries.push({ line, entry: "rest", not_allocated: left });
    }
  }
  return { entries, above, current, out, changes: changesOf(chain.at(-2), current) };
}

/** What the last revision moved, line by line. */
function changesOf(before, after) {
  if (!before) return [];
  const brief = (shares) => {
    const map = new Map();
    for (const s of shares) add(map, s.line, `${s.group}: ${s.value} ${s.unit}`);
    return map;
  };
  const [from, to] = [brief(before.shares), brief(after.shares)];
  return [...new Set([...from.keys(), ...to.keys()])]
    .map((line) => ({ line, from: from.get(line) ?? [], to: to.get(line) ?? [] }))
    .filter((c) => JSON.stringify([...c.from].sort()) !== JSON.stringify([...c.to].sort()))
    .map((c) => ({ line: c.line, ...clip("from", c.from), ...clip("to", c.to) }));
}

/** Sums by method and unit. Two methods or two units are never added. */
function sums({ entries, above }) {
  const groups = new Map();
  for (const e of entries) add(groups, JSON.stringify([e.line.method, e.line.unit]), e);
  return [...groups.values()].map((own) => {
    const { method, unit } = own[0].line;
    const figures = own.flatMap((e) => amounts.map((a) => e[a]).filter((v) => v !== undefined));
    const sum = (name, list = own) => decimal(total(list.map((e) => e[name]).filter((v) => v !== undefined)), figures);
    const direct = new Map();
    const all = new Map();
    for (const e of own) {
      if (e.in_scope === undefined) continue;
      add(direct, e.group, e);
      for (const g of above.get(e.group)) add(all, g, e);
    }
    return {
      method,
      unit,
      ...Object.fromEntries(amounts.map((a) => [a, sum(a)])),
      // `withInner` holds the shares of every group within it as well, so never add those up.
      byGroup: [...above.keys()]
        .filter((group) => all.has(group))
        .map((group) => ({
          group,
          own: sum("in_scope", direct.get(group) ?? []),
          withInner: sum("in_scope", all.get(group)),
        })),
    };
  });
}

const cell = (value = "") => (/[",;\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);
function csvOf({ project }, view, { entries, current }) {
  const rows = entries.map((e) => [
    ...[project, view.name, current.id, e.line.line, e.line.description, e.line.method, e.line.unit],
    ...[e.entry, e.group, e.within, ...amounts.map((a) => e[a])],
  ]);
  return [[...columns, ...amounts], ...rows].map((r) => r.map(cell).join(",")).join("\n");
}

export function allocate(record) {
  small(record);
  validate(record);
  const questions = [];
  // One name in two views is how a phase and a trade get added together. Nothing says which view is the
  // mixed one, so each of them is asked about.
  const homes = new Map();
  for (const view of record.views) for (const { id } of view.groups) add(homes, folded(id), view.name);
  const spelled = respelled(record.lines);
  for (const view of record.views) {
    const used = new Map();
    for (const s of view.revisions.flatMap((r) => r.shares))
      used.set(s.group, (used.get(s.group) ?? new Set()).add(s.line));
    for (const { id } of view.groups) {
      const others = homes.get(folded(id)).filter((name) => name !== view.name);
      if (!others.length) continue;
      for (const line of used.get(id) ?? [null])
        questions.push({
          kind: "two views",
          view: view.name,
          line,
          groups: [id],
          reason: `${id} is a group of ${others[0]} as well, and the two views hold the same quantity`,
          settledBy: "one name for each group, and one view for each way of sharing",
        });
    }
    for (const [line, first] of spelled)
      questions.push({
        kind: "method spelling",
        view: view.name,
        line: line.line,
        reason: `its method is ${line.method}, and line ${first.line} has ${first.method}`,
        settledBy: "one spelling, if they are one method, or two names that differ in more than that",
      });
  }
  const views = record.views.map((view) => {
    const own = [];
    const found = share(record, view, (q) => own.push(q));
    questions.push(...own);
    const named = questions.some((q) => q.view === view.name && q.kind !== "not allocated");
    // A rest is a quantity of its own and can be shown. Any other fault would make the columns add up wrong.
    const sound = !named;
    return {
      name: view.name,
      revision: found.current.id,
      withdrawn: [...found.out],
      changes: found.changes,
      totals: sound ? sums(found) : null,
      csv: sound ? csvOf(record, view, found) : null,
    };
  });
  return { project: record.project, settled: questions.length === 0, views, toClarify: questions };
}

export function main(args, out = console.log, err = console.error) {
  try {
    check(
      args.length === 1 || args.length === 2,
      "usage: node allocation.mjs <record.json> [view]. Each view holds every line, so print one at a time",
    );
    const report = allocate(load(args[0]));
    if (args.length === 1) {
      const views = report.views.map(({ csv, ...view }) => view);
      out(JSON.stringify({ ...report, views }, null, 2));
      return report.settled ? 0 : 1;
    }
    const view = report.views.find((v) => v.name === args[1]);
    check(view, `no view ${args[1]}. The record has ${report.views.map((v) => v.name).join(", ")}`);
    const open = report.toClarify.filter((q) => q.view === view.name);
    const shown = clip("questions", open);
    for (const q of shown.questions) err(q.line === null ? q.reason : `line ${q.line}: ${q.reason}`);
    if (shown.questionsLeftOut) err(`and ${shown.questionsLeftOut} more`);
    if (view.csv !== null) out(view.csv);
    return open.length ? 1 : 0;
  } catch (error) {
    err(error.message);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main(process.argv.slice(2));
