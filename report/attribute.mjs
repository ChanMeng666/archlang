// Put every difference between the two builds under one CHANGELOG entry; print what fits none.
// node attribute.mjs <old root> <new root> <inputs.jsonl…>
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [o, n, ...files] = process.argv.slice(2);
const [A, B] = await Promise.all([o, n].map((r) => import(pathToFileURL(resolve(r, "dist/index.js")).href)));
const key = (d) => JSON.stringify([d.code, d.message, d.hints, (d.fixes ?? []).map((f) => [f.title, f.edits])]);
const tally = {}, left = [];
let plans = 0, changed = 0;
for (const file of files) for (const l of readFileSync(file, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(l); if (/\bimport\b/.test(r.src)) continue;
  plans++;
  const why = new Set(), un = [];
  const ca = A.compile(r.src), cb = B.compile(r.src), sa = JSON.stringify((ca.pages ?? [ca]).map((p) => p.svg)), sb = JSON.stringify((cb.pages ?? [cb]).map((p) => p.svg));
  const da = A.describe(r.src), db = B.describe(r.src);
  const faces = /\bface (left|right)\b/.test(r.src), demo = /status demolish/.test(r.src), esc = /\bescalator\b/.test(r.src);
  // RM9.852: written faces of two thicknesses, and nothing else, may move a wall body.
  const T = new Set([...r.src.matchAll(/thickness ([^ ]+)[^\n]*? face /g)].map((m) => m[1]));
  const step = faces && T.size > 1, removed = demo && ca.diagnostics.some((d) => d.code === "E_OPENING_NIB") !== cb.diagnostics.some((d) => d.code === "E_OPENING_NIB");
  if (sa !== sb) step ? why.add("face step") : removed ? why.add("demolished wall") : un.push("svg");
  const la = [...ca.diagnostics, ...A.lint(r.src)].map((d) => [key(d), d]), lb = [...cb.diagnostics, ...B.lint(r.src)].map((d) => [key(d), d]);
  const ka = new Set(la.map((x) => x[0])), kb = new Set(lb.map((x) => x[0]));
  const ok = { false: ca.ok === false || ca.errors?.length > 0, now: cb.ok === false || cb.errors?.length > 0 };
  for (const [side, d] of [...la.filter((x) => !kb.has(x[0])).map((x) => ["-", x[1]]), ...lb.filter((x) => !ka.has(x[0])).map((x) => ["+", x[1]])]) {
    if (/^W_FURN_CLEAR/.test(d.code)) why.add("clearance figures");
    else if (d.code === "W_STAIR_NO_VOID" && side === "+" && esc) why.add("escalator void");
    else if (d.code === "W_NO_ENTRANCE" && esc && !step) why.add("escalator entrance hint");
    else if (d.code === "W_OPENING_PAST_WALL_END" && side === "+") why.add("past the wall end");
    else if (d.code === "W_ROOM_TOO_SMALL" && side === "+") why.add("measured area");
    else if (d.code === "W_WALL_FACE_OVERRUN") why.add("overrun hint");
    else if (d.code === "W_WALL_END_SHORT" && step) why.add(side === "+" ? "FINDING 1: new W_WALL_END_SHORT" : "face step");
    else if (demo && d.code === "E_OPENING_NIB") why.add("demolished wall");
    else if (removed) why.add("demolished wall");
    else if (step) why.add("face step");
    else un.push(side + d.code);
  }
  const adj = (d) => JSON.stringify((d.rooms ?? []).map((q) => q.adjacent)), bare = (d) => JSON.stringify({ ...d, diagnostics: 0, rooms: (d.rooms ?? []).map((q) => ({ ...q, adjacent: 0 })) });
  if (adj(da) !== adj(db)) (da.rooms ?? []).length === (db.rooms ?? []).length && !step ? why.add("point contact") : why.add("face step");
  if (bare(da) !== bare(db)) step ? why.add("face step") : removed ? why.add("demolished wall") : why.has("point contact") ? 0 : un.push("describe");
  if (r.edit) {
    const f = (b) => JSON.stringify([b.diffPlans?.(r.src, r.edit), b.impact(r.src, r.edit)]);
    if (f(A) !== f(B)) {
      // The findings impact lists follow from the above; a furniture row follows from the component entry.
      const im = JSON.stringify(B.impact(r.src, r.edit));
      if (!why.size && !un.length) { const again = [A, B].map((b) => JSON.stringify([b.compile(r.edit).svg, b.lint(r.edit)])); again[0] !== again[1] ? why.add("as the edited plan") : /\bcomponent\b/.test(r.src) && im !== JSON.stringify(A.impact(r.src, r.edit)) ? why.add("furniture of component calls") : un.push("impact"); }
    }
  }
  if (why.size || un.length) changed++;
  for (const w of why) tally[w] = (tally[w] ?? 0) + 1;
  if (un.length) left.push([r.id, [...new Set(un)].join(" ")]);
}
console.log(JSON.stringify({ plans, changed, tally, unattributed: left.length }));
for (const x of left.slice(0, 60)) console.log(...x);
