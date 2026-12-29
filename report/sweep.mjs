import {
  applyFixes,
  compile,
  lint,
  makeVirtualWorld,
  proveWhileFixes,
  rankFixes,
  repair,
  resolvePlan,
  suggestTopology,
} from "../dist/index.js";
import { count, generate, routesStart } from "./generate.mjs";
import assert from "node:assert/strict";

const main = "p.arch",
  single = process.argv[2]?.match(/^\d+$/)?.[0];
const stats = {},
  producers = {},
  flags = {},
  examples = {};
export const affected = new Set(),
  issues = new Map();
const inc = (obj, key, n = 1) => (obj[key] = (obj[key] ?? 0) + n);
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const opt = (files) => ({ world: makeVirtualWorld(files), noCache: true });
const key = (d) => [d.code, d.file ?? main, d.level ?? ""].join("|");
const errors = (ds) => ds.filter((d) => d.severity === "error");
const delta = (a, b, how = key) => {
  const left = a.map(how);
  return b.filter((d) => {
    const j = left.indexOf(how(d));
    if (j < 0) return true;
    left.splice(j, 1);
    return false;
  });
};
const comments = (files) =>
  Object.values(files)
    .flatMap((s) => s.match(/#[^\r\n]*/g) ?? [])
    .sort();
// Compare resolved physical fields outside the edited element, including all storeys.
const geometry = (files) => {
  const { levels, ir } = resolvePlan(files[main], opt(files));
  return (levels.length ? levels : [{ ir }]).flatMap(({ ir, level }) =>
    ir.elements.map((e) => ({
      level,
      kind: e.kind,
      id: e.id,
      at: e.at,
      size: e.size,
      points: e.points,
      poly: e.poly,
      width: e.width,
      height: e.height,
      head: e.head,
      sill: e.sill,
      rotate: e.rotate,
      category: e.category,
      label: e.label,
      thickness: e.thickness,
      from: e.from,
      to: e.to,
      offset: e.offset,
      hinge: e.hinge,
      slide: e.slide,
      swing: e.swing,
    })),
  );
};
const targetKind = {
  W_DOOR_OFF_WALL: "door",
  W_WINDOW_OFF_WALL: "window",
  W_OPENING_OFF_WALL: "opening",
  W_FIXTURE_BACK_TO_ROOM: "furniture",
  W_SWING_OBSTRUCTED: "door",
  W_POCKET_RUN: "door",
  W_DIM_INSIDE: "dim",
  W_DIM_OVERLAP: "dim",
  W_ROOM_PAST_ROOF: "room",
};
const placed = (s) => resolvePlan(s).ir?.elements.filter((e) => e.kind === "furniture") ?? [];
const samePoint = (a, b) => a && b && Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
function check(row) {
  const { files, i, name, wrap } = row;
  const src = files[main];
  const log = (...xs) => {
    if (single) console.log(...xs);
  };
  log(row);
  const seen = new Set();
  const flag = (tag, ...info) => {
    log("CHECK", tag, ...info);
    if (seen.has(tag)) return;
    seen.add(tag);
    inc(flags, tag);
    examples[tag] ??= i;
  };
  const cache = new Map();
  function read(fs) {
    const id = JSON.stringify(fs);
    if (!cache.has(id)) {
      const s = fs[main],
        options = opt(fs);
      const c = compile(s, options),
        l = lint(s, options);
      const ds = [...c.diagnostics, ...l.filter((d) => d.code !== "W_DOOR_OFF_WALL")];
      if (ds.some((d) => d.code === "W_WHILE_DEPRECATED")) {
        for (const p of proveWhileFixes(s, options, { compile: c, lint: l })) {
          const j = ds.findIndex((d) => d.code === "W_WHILE_DEPRECATED" && equal(d.span, p.span));
          if (j >= 0) ds[j] = { ...ds[j], fixes: [p.fix] };
        }
      }
      cache.set(id, ds);
    }
    return cache.get(id);
  }
  function offers(ds) {
    return ds.flatMap((d) =>
      rankFixes(d.fixes ?? [])
        .filter((f) => f.applicability === "machine-applicable")
        .map((f) => ({ d, f })),
    );
  }
  function batch(fs, items) {
    const next = { ...fs },
      skipped = [];
    for (const file of new Set(items.map((x) => x.f.file ?? main))) {
      const group = items.filter((x) => (x.f.file ?? main) === file);
      assert.ok(file in fs);
      const local = group.map(({ f: { file, ...fix } }) => fix);
      const report = applyFixes(fs[file], local);
      next[file] = report.output;
      skipped.push(...report.skipped);
    }
    return { next, skipped };
  }
  const ds = read(files),
    fs = offers(ds);
  inc(stats, "plans");
  inc(stats, wrap);
  if (ds.length) inc(stats, "diagnosed");
  if (fs.length) inc(stats, "withMachine");
  log(ds.map((d) => [d.code, d.message, d.fixes]));
  for (const item of fs) {
    const { d, f } = item,
      file = f.file ?? main;
    inc(stats, "single");
    inc(producers, d.code);
    if (file !== main) {
      inc(stats, "foreign");
      const r = applyFixes(src, [f]);
      assert.ok(r.output === src && r.skipped.length === 1 && r.skipped[0].reason.includes(file));
    }
    if ((d.file ?? main) !== file) flag("wrong-file " + d.code);
    const { next, skipped } = batch(files, [item]);
    assert.equal(skipped.length, 0);
    let ref = files[file];
    for (const e of f.edits.slice().sort((a, b) => b.span.start - a.span.start)) {
      assert.ok(e.span.start >= 0 && e.span.end <= files[file].length && e.span.start <= e.span.end);
      ref = ref.slice(0, e.span.start) + e.newText + ref.slice(e.span.end);
    }
    assert.deepEqual(next, { ...files, [file]: ref });
    const after = read(next);
    log(
      "single",
      d.code,
      next,
      after.map((d) => d.code),
    );
    if (!equal(comments(files), comments(next))) flag("lost-comment " + d.code);
    if (!errors(ds).length && !errors(after).length) {
      inc(stats, "geometryChecks");
      const untouched = (x) => x.kind !== targetKind[d.code];
      if (!equal(geometry(files).filter(untouched), geometry(next).filter(untouched))) flag("geometry " + d.code);
    }
    const matches = (x) => key(x) === key(d) && (d.code !== "E_DOOR_KIND_CLAUSE" || x.message === d.message);
    if (after.filter(matches).length >= ds.filter(matches).length) flag("retained " + d.code, after.filter(matches));
    for (const e of delta(errors(ds), errors(after))) flag("new " + d.code + " " + e.code, e);
    if (name === "tall" && d.code === "E_OPENING_ABOVE_WALL" && f.edits.some((e) => e.newText === "head 3000")) {
      const position = fs.find((t) => t.d.code === "E_ATTACH_POS_RANGE");
      const moved = position
        ? batch(files, [position]).next
        : {
            ...files,
            [file]: files[file].replace(/door on w at \d+ width (\d+)/, (_, v) => {
              const len = Number(files[file].match(/\(0,0\) \((\d+),0\)/)[1]);
              return "door on w at " + (len - v / 2) + " width " + v;
            }),
          };
      if (errors(read(moved)).length === 0) flag("unneeded-head");
    }
  }
  if (fs.length > 1) {
    inc(stats, "batches");
    const a = batch(files, fs),
      b = batch(files, fs.slice().reverse());
    const c = batch(files, fs.slice(1).concat(fs[0]));
    if ([b, c].some((x) => !equal(a.next, x.next))) {
      if ([a, b, c].every((x) => x.skipped.length && x.skipped.every((g) => g.reason))) inc(stats, "explicitConflict");
      else flag("silent order " + name);
    }
    if (!a.skipped.length) {
      const after = read(a.next);
      for (const e of delta(errors(ds), errors(after))) flag("batch error " + e.code);
      for (const { d } of fs) if (after.some((x) => key(x) === key(d))) flag("batch residue " + d.code);
      // Re-query after each step, only where code, owner and level identify a unique offer.
      if (new Set(fs.map((t) => key(t.d))).size === fs.length) {
        inc(stats, "requery");
        const replay = (order) =>
          order.reduce((state, t) => {
            const now = offers(read(state)).filter((x) => key(x.d) === key(t.d));
            return now.length === 1 ? batch(state, now).next : state;
          }, files);
        const forward = replay(fs),
          reverse = replay(fs.slice().reverse());
        if (!equal(forward, reverse) || !equal(forward, a.next)) flag("sequential " + name, forward, reverse, a.next);
      }
    }
  }
  const suggestions = suggestTopology(src, opt(files));
  if (suggestions.length) inc(stats, "suggestPlans");
  for (const s of suggestions)
    for (const c of s.candidates) {
      inc(stats, "pastes");
      const at = s.insertAt ?? src.lastIndexOf("}");
      assert.equal(src[at], "}");
      const eol = src.match(/\r\n|\n|\r/)[0];
      const next = { ...files, [main]: src.slice(0, at) + eol + c.insertText + eol + src.slice(at) };
      const after = read(next);
      log(
        "paste",
        s.code,
        c.insertText,
        after.map((d) => d.code),
      );
      const target = (d) => d.code === s.code && d.level === s.level;
      if (!ds.some(target)) flag("no target " + s.code);
      if (after.filter(target).length >= ds.filter(target).length && ds.some(target)) flag("paste retained " + s.code);
      for (const e of delta(errors(ds), errors(after))) flag("paste error " + e.code, e);
    }
  const hard = (d) =>
    [
      "W_FURNITURE_WALL_COLLISION",
      "W_FURNITURE_OVERLAP",
      "W_FIXTURE_BACK_TO_ROOM",
      "W_SWING_OBSTRUCTED",
      "W_DOORWAY_BLOCKED",
    ].includes(d.code);
  let current = src;
  const orbit = new Set([src]);
  for (let n = 1; n <= 8; n++) {
    const r = repair(current);
    inc(stats, "repairCalls");
    log("repair", r);
    assert.equal(r.changed, r.source !== current);
    if (r.unresolved.some((u) => /cycle|did not settle/.test(u.reason))) inc(stats, "cycleNotices");
    if (!r.changed) {
      inc(stats, "settled");
      if (!r.unresolved.length && read({ ...files, [main]: current }).some(hard)) flag("repair residue " + name);
      if (
        n === 1 &&
        wrap === "module" &&
        !errors(ds).length &&
        r.unresolved.some((u) => u.reason.includes("does not resolve"))
      )
        flag("repair import");
      break;
    }
    if (n === 1) inc(stats, "repaired");
    else flag("repair second change");
    if (orbit.has(r.source)) {
      flag("repair repeated");
      break;
    }
    orbit.add(r.source);
    if (n === 8) flag("repair cap");
    const out = read({ ...files, [main]: r.source });
    if (delta(errors(ds), errors(out)).length) flag("repair errors");
    if (!equal(comments(files), comments({ ...files, [main]: r.source }))) flag("repair comments");
    if (!r.changes.length) flag("empty log");
    if (!r.unresolved.length && out.some(hard)) flag("repair residue " + name, out);
    if (!src.includes("level ")) {
      const a = placed(current),
        b = placed(r.source);
      for (const p of a) {
        const q = b.find((x) => x.id === p.id);
        const move = r.changes.find((c) => c.id === p.id && c.kind === "moved");
        if (!q || !equal(p.size, q.size) || p.category !== q.category) flag("unrelated geometry");
        else if (move ? !samePoint(move.from, p.at) || !samePoint(move.to, q.at) : !samePoint(p.at, q.at))
          flag("move mismatch " + name, p, q, move);
      }
    }
    current = r.source;
  }
  if (seen.size) {
    inc(stats, "flagged");
    affected.add(i);
    for (const tag of seen) {
      if (!issues.has(tag)) issues.set(tag, new Set());
      issues.get(tag).add(i);
    }
  }
}
if (single) check(generate(Number(single)));
else
  for (
    let i = process.argv.includes("--routes") ? routesStart : 0;
    i < (process.argv.includes("--sample") ? 200 : count);
    i++
  )
    check(generate(i));
console.log({ stats, producers, flags, examples });
if (process.argv.includes("--rows")) console.log(JSON.stringify([...affected]));
