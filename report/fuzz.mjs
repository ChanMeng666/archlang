// node report/fuzz.mjs <firstSeed> <lastSeed> [steps]  ->  JSON lines, one per suspicious step
import { cli, core, facts, faults, mcp, moved, rng, sha } from "./lib.mjs";
import { plan } from "./gen.mjs";
import { readFileSync, readdirSync } from "node:fs";
import { root } from "./lib.mjs";
// HUNT_BASE=examples starts from the shipped plans instead of generated ones.
const shipped = ["examples", "test/fixtures"].flatMap((d) => readdirSync(`${root}/${d}`).filter((f) => f.endsWith(".arch")).map((f) => readFileSync(`${root}/${d}/${f}`, "utf8"))).filter((t) => t.length < 6000 && !/^\s*import /m.test(t) && !faults(t).errors.length);
const [lo, hi, steps = 12] = process.argv.slice(2).map(Number);
const count = (l) => l.reduce((m, c) => m.set(c, (m.get(c) ?? 0) + 1), new Map());
const extra = (a, b) => { const A = count(a); return [...count(b)].filter(([c, n]) => n > (A.get(c) ?? 0)).map(([c]) => c); };
const ids = (s) => [...facts(s)].filter(([, f]) => f.authored).map(([k]) => k);
const last = (k) => k.slice(k.lastIndexOf("/") + 1);
const PLACE = ["authored", "label", "uses", "labelAt"];
let runs = 0, stepsRun = 0;
const tally = {};
for (let seed = lo; seed <= hi; seed++) {
  const r = rng(seed);
  let src = process.env.HUNT_BASE === "examples" ? shipped[seed % shipped.length] : plan(r);
  runs++;
  const trail = [];
  const flag = (check, detail, before, extraInfo) =>
    console.log(JSON.stringify({ seed, step: trail.length, op: trail.at(-1), check, detail, before, ...extraInfo }));
  let prevHash;
  // Compare the comparing tools with the resolver's own facts.
  const compare = async (a, b) => {
    const real = moved(a, b);
    const im = await mcp("impact", { source: b, against: a });
    if (im.error_kind) return faults(b).errors.length ? undefined : flag("impact-refused", im.error ?? im.error_kind, a, { after: b });
    const rows = [...im.changed, ...(im.other_storeys ?? []).flatMap((o) => o.changed ?? [])];
    const named = new Set(rows.flatMap((x) => [x.id, x.name]));
    for (const m of real) {
      if (!m.authored) continue;
      const f = m.change.split(",").filter((x) => !["authored", "uses", "labelAt", "height", "material", "status", "category"].includes(x));
      if (f.length && !named.has(last(m.k).replace(/#\d+$/, ""))) flag("impact-silent", `${m.k}: ${m.change}`, a, { after: b });
    }
    const realIds = new Set(real.map((m) => last(m.k)));
    for (const x of rows) if (x.id && !x.derived && !/placement rule|re-hosted/.test(x.detail ?? "") && !/^rename/.test(trail.at(-1)) && !realIds.has(x.id) && !/^\w+_\d+$/.test(x.id) && !/\|/.test(x.id)) flag("impact-phantom", `${x.kind} ${x.id} ${x.detail}`, a, { after: b });
    // reverse report has the mirrored row count
    const back = await mcp("impact", { source: a, against: b });
    const n = (q) => q.changed.length;
    if (!back.error_kind && n(back) !== n(im)) flag("impact-asymmetric", `${n(im)} vs ${n(back)}`, a, { after: b });
    // the fault sets by multiset
    const fa = faults(a), fb = faults(b);
    const net = fb.errors.length + fb.warn.length - fa.errors.length - fa.warn.length;
    const d = im.diagnostics;
    const nk = (k) => (im.keeps?.[k] ?? []).filter((z) => z.grade === "hard" || z.before?.grade === "hard" || z.after?.grade === "hard").length;
    const got = d.broke.length - d.healed.length;
    if (got !== net && !(im.keeps && (nk("broke") || nk("healed")))) flag("impact-diag-count", `net ${net}, reported ${got}`, a, { after: b });
  };
  for (let i = 0; i < steps; i++) {
    const before = src;
    const op = r.pick(["edit", "edit", "edit", "set", "set", "repair", "fix", "fixu", "suggest", "finish", "reroll", "fmt", "rename", "rename", "transform", "move", "move", "drop", "refactor"]);
    tally[op] = (tally[op] ?? 0) + 1;
    stepsRun++;
    trail.push(op);
    try {
      const f0 = faults(src);
      if (op === "edit") {
        const rooms = [...facts(src)].filter(([k, f]) => k.includes("/room/") && f.authored && f.size);
        if (!rooms.length) continue;
        const [key, f] = r.pick(rooms);
        const room = last(key);
        const to = f.size.w + 100 * r.pick([-7, -3, -1, 1, 2, 5, 12]);
        const others = ids(src).filter((k) => !k.includes("/wall/")).map(last).filter((x) => x !== room);
        const lock = r.chance(0.5) && others.length ? [...new Set([r.pick(others), r.pick(others)])] : undefined;
        const req = { source: src, expected_hash: sha(src), room, set: `size.w=${to}`, old: String(f.size.w), ...(lock ? { lock } : {}) };
        let e = await mcp("edit", req);
        if (e.reason === "parameter") { req.via = e.parameter; e = await mcp("edit", req); }
        trail[trail.length - 1] = `edit ${room} ${f.size.w}->${to}${req.via ? ` via ${req.via}` : ""}${lock ? ` lock ${lock}` : ""} = ${e.ok ? "ok" : e.reason}`;
        if (prevHash && prevHash !== sha(src)) {
          const stale = await mcp("edit", { ...req, expected_hash: prevHash });
          if (stale.ok || stale.reason !== "changed-draft") flag("stale-accepted", JSON.stringify(stale.reason), before);
        }
        if (!e.ok) {
          if (e.source !== undefined) flag("refusal-has-source", e.reason, before);
          continue;
        }
        if (e.output_hash !== sha(e.source)) flag("output-hash", "", before, { after: e.source });
        const now = facts(e.source).get(key);
        if (now?.size?.w !== to) flag("edit-not-applied", `${now?.size?.w}`, before, { after: e.source });
        for (const m of moved(before, e.source, PLACE)) if (lock?.includes(last(m.k))) flag("lock-broken", `${m.k}: ${m.change}`, before, { after: e.source });
        const im = await mcp("impact", { source: e.source, against: before, ...(lock ? { lock } : {}) });
        if (JSON.stringify(im.changed) !== JSON.stringify(e.impact.changed) || !im.ok) flag("edit-vs-impact", "", before, { after: e.source });
        const undo = await mcp("edit", { ...req, source: e.source, expected_hash: e.output_hash, set: `size.w=${f.size.w}`, old: String(to) });
        if (undo.source !== before) flag("undo-differs", undo.reason ?? "text", before, { after: e.source });
        src = e.source;
      } else if (op === "set") {
        const lets = [...src.matchAll(/^\s*let (\w+) = (\d+)/gm)];
        if (!lets.length) continue;
        const l = r.pick(lets);
        const v = Number(l[2]) + 100 * r.pick([-6, -2, 1, 3, 9]);
        const im = await mcp("impact", { source: src, set: `${l[1]}=${v}` });
        const after = src.slice(0, l.index + l[0].length - l[2].length) + v + src.slice(l.index + l[0].length);
        const im2 = await mcp("impact", { source: after, against: src });
        if (JSON.stringify(im.changed) !== JSON.stringify(im2.changed)) flag("set-vs-against", "", before, { after });
        src = after;
      } else if (op === "repair") {
        const p = await mcp("repair", { source: src });
        if (!p.ok) { if (!f0.errors.length) flag("repair-refused", "", before); continue; }
        if (p.changed !== (p.source !== src)) flag("repair-changed-flag", `${p.changed}`, before, { after: p.source });
        if (p.changed && !p.changes.length) flag("repair-no-log", "", before, { after: p.source });
        const again = await mcp("repair", { source: p.source });
        if (again.changed) flag("repair-not-settled", JSON.stringify(again.changes), before, { after: p.source });
        const other = moved(before, p.source).filter((m) => !m.k.includes("/furniture/"));
        if (other.length) flag("repair-touched-other", JSON.stringify(other), before, { after: p.source });
        const f1 = faults(p.source), gain = extra([...f0.errors, ...f0.warn], [...f1.errors, ...f1.warn]);
        if (gain.length) flag("repair-gained", gain.join(), before, { after: p.source, changes: p.changes });
        const named = new Set(p.changes.map((c) => c.id ?? c.furniture ?? c.name));
        for (const m of moved(before, p.source, ["authored"])) if (m.authored && m.k.includes("/furniture/") && ![...named].some((x) => JSON.stringify(x ?? "").includes(last(m.k))) && !JSON.stringify(p.changes).includes(last(m.k))) flag("repair-unlogged", m.k, before, { after: p.source });
        src = p.source;
      } else if (op === "fix" || op === "fixu") {
        const p = await mcp("fix", { source: src, ...(op === "fixu" ? { unsafe: true } : {}) });
        if (!p.source) { flag("fix-no-source", "", before); continue; }
        if ((p.applied.length > 0) !== (p.source !== src)) flag("fix-changed-flag", "", before, { after: p.source });
        const f1 = faults(p.source), gain = extra([...f0.errors, ...f0.warn], [...f1.errors, ...f1.warn]);
        if (gain.length) flag(`${op}-gained`, gain.join(), before, { after: p.source, applied: p.applied });
        const again = await mcp("fix", { source: p.source, ...(op === "fixu" ? { unsafe: true } : {}) });
        if (again.applied.length) flag(`${op}-not-settled`, JSON.stringify(again.applied), before, { after: p.source });
        src = p.source;
      } else if (op === "suggest") {
        const p = await mcp("suggest", { source: src });
        for (const s of (p.suggestions ?? []).slice(0, 3)) for (const c of s.candidates) {
          const at = s.insertAt ?? before.lastIndexOf("}");
          const t = `${before.slice(0, at)}  ${c.insertText}\n${before.slice(at)}`;
          const f1 = faults(t);
          const gain = extra([...f0.errors, ...f0.warn], [...f1.errors, ...f1.warn]);
          if (gain.length) flag("suggest-gained", `${s.code} ${c.insertText} -> ${gain}`, before, { after: t });
          const n = (f) => f.warn.filter((w) => w === s.code || (s.code === "W_ROOM_UNREACHABLE" && w === "W_ROOM_DISCONNECTED")).length;
          if (!f1.errors.length && n(f1) >= n(f0)) flag("suggest-no-cure", `${s.code} ${c.insertText}`, before, { after: t });
          if (c === s.candidates[0] && s === p.suggestions[0]) src = t;
        }
      } else if (op === "finish") {
        const p = await mcp("finish", { source: src });
        if (!p.ok) { if (!f0.errors.length) flag("finish-refused", "", before); continue; }
        if (p.changed !== (p.source !== src)) flag("finish-changed-flag", "", before, { after: p.source });
        const other = moved(before, p.source).filter((m) => m.change !== "added");
        if (other.length) flag("finish-touched", JSON.stringify(other), before, { after: p.source });
        const f1 = faults(p.source), gain = extra([...f0.errors, ...f0.warn], [...f1.errors, ...f1.warn]);
        if (gain.length) flag("finish-gained", gain.join(), before, { after: p.source });
        const again = await mcp("finish", { source: p.source });
        if (again.changed) flag("finish-not-settled", JSON.stringify(again.changes), before, { after: p.source });
        src = p.source;
      } else if (op === "reroll") {
        const p = await mcp("reroll", { source: src });
        let t = src;
        for (const s of [...(p.suggestions ?? [])].sort((a, b) => b.span.start - a.span.start)) t = t.slice(0, s.span.start) + s.replacement + t.slice(s.span.end);
        const m = moved(src, t);
        if (m.length) flag("reroll-moved", JSON.stringify(m), before, { after: t });
        src = t;
      } else if (op === "fmt") {
        const p = await mcp("fmt", { source: src });
        const t = p.formatted ?? p.source;
        if (!p.ok || t === undefined) { if (!f0.errors.length) flag("fmt-refused", JSON.stringify(p).slice(0, 300), before); continue; }
        const m = moved(src, t);
        if (m.length) flag("fmt-moved", JSON.stringify(m), before, { after: t });
        const com = (x) => (x.match(/#[^\n\r]*/g) ?? []).sort().join("|");
        if (com(src) !== com(t)) flag("fmt-comments", "", before, { after: t });
        src = t;
      } else if (op === "rename") {
        const marks = [...src.matchAll(/(?<=\broom id=|\bwall id=|^\s*let |\bdoor id=|\bfurniture id=|\bcolumn id=| as )[A-Za-z]\w*/gm)];
        if (!marks.length) continue;
        const m0 = r.pick(marks);
        const to = r.pick(["zz", "North", "hall", "b", "W", "label", "r2", "exterior", "true", "center"]);
        const out = core.renameOutcome(src, m0.index, to);
        trail[trail.length - 1] = `rename ${m0[0]}->${to}: ${out ? (out.edits ? out.edits.length : JSON.stringify(out).slice(0, 80)) : "null"}`;
        if (!out?.edits) continue;
        let t = src;
        for (const e of [...out.edits].sort((a, b) => b.span.start - a.span.start)) t = t.slice(0, e.span.start) + e.newText + t.slice(e.span.end);
        const f1 = faults(t);
        if (f1.errors.length > f0.errors.length) { flag("rename-breaks", f1.errors.join(), before, { after: t }); continue; }
        const A = [...facts(src).values()].map((x) => JSON.stringify(x)), B = [...facts(t).values()].map((x) => JSON.stringify(x));
        if (!f1.errors.length && A.sort().join() !== B.sort().join()) flag("rename-moves", `${m0[0]}->${to}`, before, { after: t });
        const g = extra(f0.warn, f1.warn);
        if (g.length || f1.warn.length !== f0.warn.length) flag("rename-warnings", `${m0[0]}->${to} ${g} ${f0.warn.length}->${f1.warn.length}`, before, { after: t });
        const back = core.renameOutcome(t, out.edits.map((e) => e.span.start).filter((x) => x < m0.index).length * (to.length - m0[0].length) + m0.index, m0[0]);
        if (to !== m0[0]) {
          if (!back?.edits) flag("rename-no-undo", `${m0[0]}->${to} ${JSON.stringify(back)}`, before, { after: t });
          else {
            let u = t;
            for (const e of [...back.edits].sort((a, b) => b.span.start - a.span.start)) u = u.slice(0, e.span.start) + e.newText + u.slice(e.span.end);
            if (u !== before) flag("rename-undo-differs", `${m0[0]}->${to}`, before, { after: t, undone: u });
          }
        }
        src = t;
      } else if (op === "refactor") {
        const rooms = ids(src).filter((k) => k.includes("/room/")).map(last), lets = [...src.matchAll(/^\s*let (\w+) = (\d+)/gm)].map((m) => m[1]);
        const nums = [...src.matchAll(/(?<=size |at |from |width |\(|x)\d{3,4}\b/g)].map((m) => m[0]);
        const how = r.pick([`relative-room:${r.pick(rooms)}`, ...(lets.length ? [`inline-let:${r.pick(lets)}`] : []), ...(nums.length ? [`extract-let:NN=${r.pick(nums)}@all`] : [])]);
        const p = cli(["fix", "@", "--refactor", how, "--expected-hash", sha(src), "--json"], src);
        trail[trail.length - 1] = `refactor ${how} = ${p.code}`;
        if (p.code !== 0) { if (p.file !== src) flag("refactor-wrote-on-refusal", "", before); continue; }
        const m = moved(src, p.file);
        if (m.length) flag("refactor-moved", JSON.stringify(m), before, { after: p.file });
        if (how.startsWith("extract-let")) {
          const q = cli(["fix", "@", "--refactor", "inline-let:NN", "--json"], p.file);
          const tight = (t) => t.replace(/ x /g, "x"); // inlining may leave spaces around `x`
          if (q.code !== 0 || tight(q.file) !== tight(src)) flag("refactor-undo", `${q.code} ${q.err?.slice(0, 200)}`, before, { after: p.file, undone: q.file });
        }
        src = p.file;
      } else if (op === "transform") {
        const k = r.pick(["2", "1.5", "1.1", "0.9"]);
        const p = cli(["transform", "@", "--scale", k, "--expected-hash", sha(src), "--json"], src);
        trail[trail.length - 1] = `transform ${k} = ${p.code}`;
        if (p.code !== 0) { if (p.file !== src) flag("transform-wrote-on-refusal", "", before); continue; }
        const a = facts(src), b = facts(p.file);
        for (const [key, x] of a) {
          if (!key.includes("/room/") || !x.size) continue;
          const y = b.get(key);
          if (!y || Math.abs(y.size.w - x.size.w * k) > 100 || Math.abs(y.size.h - x.size.h * k) > 100) flag("transform-wrong", `${key} ${x.size.w}->${y?.size.w}`, before, { after: p.file });
        }
        if (k === "2") {
          const q = cli(["transform", "@", "--scale", "0.5", "--json"], p.file);
          if (q.file !== src) flag("transform-undo", `${q.code}`, before, { after: p.file, undone: q.file });
        }
      } else if (op === "move") {
        // A hand edit of one number, as an agent makes between tool calls.
        const nums = [...src.matchAll(/(?<=size |at |from |width |\(|x)\d{3,4}\b/g)];
        const q = r.pick(nums);
        const v = Number(q[0]) + 50 * r.pick([-4, -2, 2, 6]);
        const t = src.slice(0, q.index) + v + src.slice(q.index + q[0].length);
        if (v <= 0 || faults(t).errors.length) continue;
        src = t;
      } else if (op === "drop") {
        const lines = src.split("\n");
        const c = lines.map((l, j) => j).filter((j) => /^\s*(door|window|furniture|column)\b/.test(lines[j]));
        if (!c.length) continue;
        lines.splice(r.pick(c), 1);
        if (faults(lines.join("\n")).errors.length) continue;
        src = lines.join("\n");
      }
      if (src !== before) await compare(before, src);
      const v = await mcp("validate", { source: src }), f1 = faults(src);
      if (v.ok !== (f1.errors.length === 0)) flag("validate-vs-compile", `${v.ok}`, src);
      if (v.ok && (v.next === null) !== (f1.warn.length === 0) && !/soft/.test(src)) flag("validate-next", JSON.stringify(v.next), src);
      if (src !== before) prevHash = sha(before);
    } catch (e) {
      flag("threw", String(e.stack).slice(0, 400), before);
    }
  }
}
console.error(JSON.stringify({ lo, hi, runs, stepsRun, tally }));
process.exit(0);
