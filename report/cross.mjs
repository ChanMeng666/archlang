// Two tools asked about the same text, after a few random edits. node report/cross.mjs lo hi
import { cli, core, facts, faults, mcp, moved, rng } from "./lib.mjs";
import { plan } from "./gen.mjs";
const [lo, hi] = process.argv.slice(2).map(Number);
let n = 0, asked = 0;
const warns = (s) => [...core.compile(s, { noCache: true }).diagnostics, ...core.lint(s)];
for (let seed = lo; seed <= hi; seed++) {
  const r = rng(seed * 7 + 3);
  let s = plan(r);
  for (let i = 0; i < 4; i++) {
    const nums = [...s.matchAll(/(?<=size |at |from |width |\(|x)\d{3,4}\b/g)], q = r.pick(nums);
    const v = Number(q[0]) + 50 * r.pick([-8, -4, 3, 6, 11]), t = s.slice(0, q.index) + v + s.slice(q.index + q[0].length);
    if (v > 0 && !faults(t).errors.length) s = t;
  }
  n++;
  const say = (check, detail, after) => console.log(JSON.stringify({ seed, step: 0, op: "", check, detail: String(detail).slice(0, 700), before: s, after }));
  try {
    const D = await mcp("describe", { source: s }), V = await mcp("validate", { source: s }), L = await mcp("lint", { source: s });
    // describe's own graph is the graph validate checks
    if (!D.levels) {
      const g = await mcp("validate", { source: s, graph: D.input_graph });
      asked++;
      if (!g.graph?.ok) say("graph-disagrees", JSON.stringify(g.graph));
      const brief = { rooms: D.rooms.length, areaM2: undefined };
      const a = await mcp("validate", { source: s, intent: { rooms: brief.rooms } }), b = await mcp("score", { source: s, brief: { rooms: brief.rooms } });
      if (a.intent?.ok !== b.ok || !b.ok) say("intent-disagrees", JSON.stringify([a.intent, b]));
      const T = core.takeoffSummary ? null : null;
      void T;
      const sum = D.rooms.reduce((x, y) => x + y.area_m2, 0);
      if (Math.abs(sum - D.totals.floor_area_m2) > 0.005 * D.rooms.length + 0.01) say("area-sum", `${sum} ${D.totals.floor_area_m2}`);
    }
    const vl = V.diagnostics.map((d) => d.code).sort().join(), c = core.compile(s).diagnostics.map((d) => d.code);
    if ([...c, ...L.diagnostics.map((d) => d.code)].length < V.diagnostics.length) say("validate-more-than-lint", vl);
    // suggest against lint
    const S = await mcp("suggest", { source: s }), W = warns(s);
    const need = W.filter((d) => ["W_ROOM_UNREACHABLE", "W_ROOM_DISCONNECTED", "W_BEDROOM_NO_WINDOW", "W_NO_ENTRANCE"].includes(d.code));
    if (!need.length && S.suggestions.some((x) => x.code !== "W_BATH_VIA_BEDROOM")) say("suggest-without-fault", JSON.stringify(S.suggestions));
    for (const x of S.suggestions) for (const k of x.candidates) {
      const at = x.insertAt ?? s.lastIndexOf("}"), t = `${s.slice(0, at)}  ${k.insertText}\n${s.slice(at)}`, f = warns(t);
      const fresh = (code) => f.filter((d) => d.code === code).length > W.filter((d) => d.code === code).length;
      for (const code of ["W_SWING_OBSTRUCTED", "W_DOORWAY_BLOCKED", "W_GRID_SNAPPED", "W_OPENING_OVERLAP", "W_LEAF_ACROSS_DOORWAY", "W_FURNITURE_OVER_WINDOW", "W_BED_HEAD_AT_WINDOW", "W_SWING_OVER_STAIR", "W_WINDOW_OFF_WALL", "W_DOOR_OFF_WALL", "W_DOOR_NEAR_CORNER", "W_ROOM_VIA_PRIVATE"]) if (fresh(code)) say(`suggest:${code}`, `${k.insertText} | ${k.rationale}`, t);
      // the rationale's rooms against describe of the pasted plan
      if (k.insertText.startsWith("door") && !D.levels) {
        const d2 = core.describe(t).doors, was = new Set(D.doors.map((d) => JSON.stringify(d.at ?? d)));
        const nd = d2.filter((d) => !was.has(JSON.stringify(d.at ?? d)));
        if (nd.length === 1 && !JSON.stringify(nd[0]).includes(x.roomId) && x.code !== "W_NO_ENTRANCE") say("suggest-other-room", `${k.insertText} ${JSON.stringify(nd[0])} for ${x.roomId}`, t);
      }
    }
    // repair: a warning about a piece it moved or left, with nothing said
    const R = await mcp("repair", { source: s });
    if (R.ok) {
      const after = warns(R.source), named = JSON.stringify(R.unresolved);
      const own = ["W_SWING_OBSTRUCTED", "W_FURNITURE_WALL_COLLISION", "W_FURNITURE_OVERLAP", "W_DOORWAY_BLOCKED", "W_FIXTURE_FLOATING", "W_FIXTURE_BACK_TO_ROOM", "W_FURNITURE_OUTSIDE"];
      if (!R.unresolved.length) for (const d of after) if (own.includes(d.code)) say(`repair-quiet:${d.code}`, d.message, R.source);
      for (const code of [...own, "W_WC_SIDE_CLEARANCE", "W_FURNITURE_OVER_WINDOW", "W_FURNITURE_ON_STAIR", "W_PATH_TOO_NARROW", "W_BED_HEAD_AT_WINDOW"]) {
        const a = W.filter((d) => d.code === code).length, b = after.filter((d) => d.code === code).length;
        if (b > a) say(`repair-adds:${code}`, `${JSON.stringify(R.changes.map((q) => [q.id, q.to, q.reason]))} ${named}`, R.source);
      }
      for (const u of R.unresolved) if (/swap W and H/.test(u.reason)) {
        const st = s.slice(u.span.start, u.span.end), sw = st.replace(/size (\d+)x(\d+)/, "size $2x$1");
        // The span indexes the text that was sent; find the same statement in the returned one.
        if (R.source.split(st).length !== 2) continue;
        const t = R.source.replace(st, () => sw), R2 = await mcp("repair", { source: t });
        const left = warns(R2.source).filter((d) => own.includes(d.code)).length, had = after.filter((d) => own.includes(d.code)).length;
        if (left >= had) say("repair-swap-advice", `${had}->${left} ${JSON.stringify(R2.unresolved)} ${JSON.stringify(R2.changes)}`, R2.source);
      }
    }
    // fix on a finished plan, finish then repair
    const F = await mcp("finish", { source: R.source ?? s });
    if (F.ok && F.changed) {
      const R3 = await mcp("repair", { source: F.source });
      const pre = await mcp("repair", { source: R.source });
      if (R3.changes.length > pre.changes.length) say("finish-then-repair", JSON.stringify(R3.changes), F.source);
      const X = await mcp("fix", { source: F.source }), X0 = await mcp("fix", { source: R.source });
      if (X.applied.length > X0.applied.length) say("finish-then-fix", JSON.stringify(X.applied), F.source);
    }
    // JSON page round trip through the compile tool
    const J = await mcp("compile", { source: s, format: "json" });
    const pj = J.json ?? J.plan ?? J.output;
    if (pj && !D.levels) {
      const B = core.planFromJson(typeof pj === "string" ? JSON.parse(pj) : pj), t = B.source;
      if (t) { const m = moved(s, t, ["authored", "floor", "clear", "facing", "offset", "category"]).filter((m) => !/\/(wall|dim|walls)\//.test(m.k)); if (m.length) say("json-trip", JSON.stringify(m), t); }
    }
    void facts; void cli;
  } catch (e) { say("threw", e.stack); }
}
console.error(JSON.stringify({ plans: n, asked }));
process.exit(0);
