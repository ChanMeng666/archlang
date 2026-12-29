import * as A from "../dist/index.js";
import { make, source, seed, frames } from "./generate.mjs";
import { net, checkDims, spatial } from "./checks.mjs";
const start = Number(process.argv[2] ?? 0),
  stop = Number(process.argv[3] ?? 4000);
if (process.argv[3] === "print") {
  process.stdout.write(source(make(start), process.argv[4], process.argv[5], process.argv[6] === "split"));
  process.exit(0);
}
const hits = {},
  examples = {},
  totals = { bases: 0, read: 0, clips: 0, chains: 0, points: 0, off: 0, fixed: 0 },
  byFamily = {};
const rows = [];
const sig = (x) => JSON.stringify(x);
for (let index = start; index < stop; index++) {
  const m = make(index),
    f = m.family;
  const flags = new Set();
  let oracle = net(m);
  if ((m.arc || m.cross) && oracle.some((z) => Math.abs((z % 10000) - 5000) < 35)) oracle = net(m, 8192);
  totals.bases++;
  totals.clips += m.rooms.length;
  let base;
  for (const [frame, tr] of Object.entries(frames)) {
    function flag(k, v) {
      flags.add(k);
      examples[k] ??= [index, frame, v];
    }
    const raw = source(m, frame);
    let s = raw;
    const before = A.compile(raw).diagnostics;
    if (before.some((d) => d.severity === "error")) throw Error(sig([index, frame, before]));
    const off = before.filter((d) => d.code.endsWith("_OFF_WALL"));
    if (off.length) {
      totals.off += off.length;
      const fixes = off.flatMap((d) => A.rankFixes(d.fixes ?? []).slice(0, 1));
      s = A.applyFixes(raw, fixes, { maxApplicability: "machine-applicable" }).output;
      if (raw !== s) {
        totals.fixed += off.filter((d) => d.fixes?.[0]?.applicability === "machine-applicable").length;
        const after = A.compile(s).diagnostics;
        if (after.some((d) => d.severity === "error" || d.code.endsWith("_OFF_WALL"))) flag("fixFailed", after);
        if (
          A.applyFixes(
            s,
            after.flatMap((d) => d.fixes ?? []),
          ).output !== s
        )
          flag("repeat");
      }
    }
    const d = A.describe(s);
    if (!d.ok) throw Error(sig([index, frame, d.diagnostics]));
    const ir = A.resolvePlan(s).ir,
      scene = A.toScene(ir);
    const lint = A.lint(s);
    totals.read++;
    const codes = lint.map((x) => x.code);
    const has = (c) => codes.includes("W_" + c);
    const forOp = (code, id) =>
      lint.some((x) => x.code === "W_" + code && s.slice(x.span?.start, x.span?.end).includes("id=" + id + " "));
    const fixed = raw !== s;
    const wt = m.walls[0].t;
    for (const o of m.ops) {
      if (o.off && !fixed) continue;
      const el = ir.elements.find((e) => e.id === o.id);
      const [x, y] = tr(o.at);
      if (el.host?.wallId !== o.wall || Math.hypot(el.at.x - x, el.at.y - y) > 1.01) flag("misplaced." + f, el.at);
      const isDoor = o.kind === "door";
      const got = isDoor
        ? d.doors
            .find((e) => e.id === o.id)
            ?.between.slice()
            .sort()
        : d.windows[0]?.room;
      const want = isDoor ? (Array.isArray(o.owner) ? o.owner : [o.owner, "exterior"].sort()) : o.owner;
      if (sig(got) !== sig(want)) {
        const t = m.walls.find((w) => w.id === o.wall).t;
        if (t > 400 && m.mode !== "line") flag("RM9.691", [f, o.id, got]);
        else flag("owner." + f, [o.id, got, want]);
      }
    }
    if (m.cross) {
      const split = source(m, frame, "all", true);
      const other = A.lint(split);
      if (!A.describe(split).ok) throw Error("split arc refused");
      if (!forOp("OPENING_AT_JUNCTION", "i")) flag("cross", codes);
      if (
        !other.some(
          (d) => d.code === "W_OPENING_AT_JUNCTION" && split.slice(d.span.start, d.span.end).includes("id=i "),
        )
      )
        flag(
          "control",
          other.map((d) => d.code),
        );
    }
    if (f === "slot" && !has("BEDROOM_NO_WINDOW")) flag("daylight", codes);
    if (f === "return" && d.windows[0].facing !== { plain: "N", turn: "E", flip: "N" }[frame])
      flag("facing", d.windows[0]);
    const expectedUnchained = !!m.arc || f === "bevel";
    if (expectedUnchained !== has("OPENING_NOT_DIMENSIONED")) flag("unchained." + f, codes);
    if (m.nib && f !== "slot" && (f !== "snap" || fixed)) {
      const { meets, gap, need } = m.nib;
      const delta = ir.elements.find((e) => e.id === "d").at;
      const dist = Math.abs(frame === "turn" ? delta.y : delta.x);
      const actual = gap + m.ops.find((o) => o.id === "d").at[0] - dist;
      const bad = meets && actual < need - 1e-6;
      if (bad !== forOp("OPENING_AT_JUNCTION", "d")) flag((bad ? "missNib." : "extraNib.") + f, [m.nib, actual, codes]);
      if (fixed && bad) flag("fixNib", m.nib);
    }
    if (f === "post" && fixed && m.block !== has("DOORWAY_BLOCKED")) flag("postWarning", codes);
    if (m.block && fixed && has("DOORWAY_BLOCKED")) flag("blockedFix", codes);
    if (m.rooms[0].use === "bath") {
      if (has("ROOM_NOT_ENCLOSED") && f !== "chord") flag("enclosure." + f, [m.mode, wt]);
      if (!has("ROOM_NOT_ENCLOSED") && f === "chord") flag("chord", codes);
    }
    const expected = oracle.map((z) => Math.floor((z + 5000 + 1e-4) / 10000));
    const actual = d.rooms.map((r) => Math.round(r.net_area_m2 * 100));
    if (sig(expected) !== sig(actual)) flag("area." + f, [oracle, actual]);
    if (actual.reduce((a, b) => a + b, 0) !== Math.round(d.totals.net_floor_area_m2 * 100))
      flag("total." + f, d.totals);
    const dimensions = checkDims(m, tr, ir, scene, flag);
    totals.chains += dimensions.count;
    totals.points += spatial(m, tr, s, ir, scene, flag);
    const checks = {
      chains: dimensions.invariant,
      fixed,
      areas: actual,
      owners: [d.doors.map((o) => o.between.slice().sort()), d.windows.map((w) => w.room)],
      facing: "NESW"[
        frame === "turn"
          ? ("NESW".indexOf(d.windows[0].facing) + 3) % 4
          : frame === "flip"
            ? (4 - "NESW".indexOf(d.windows[0].facing)) % 4
            : "NESW".indexOf(d.windows[0].facing)
      ],
    };
    const relevant = codes.filter((c) => !c.startsWith("W_ANNOTATION") && !c.startsWith("W_DIM_"));
    if (!base) base = { checks, relevant };
    else {
      for (const k of Object.keys(checks))
        if (sig(base.checks[k]) !== sig(checks[k])) flag("transform." + k + "." + f, [base.checks[k], checks[k]]);
      const all = new Set([...base.relevant, ...relevant]);
      for (const c of all)
        if (base.relevant.filter((x) => x === c).length !== relevant.filter((x) => x === c).length)
          flag("transform." + c + "." + f);
    }
  }
  for (const k of flags) hits[k] = (hits[k] ?? 0) + 1;
  if (flags.size) rows.push([index, ...flags]);
  byFamily[f] = (byFamily[f] ?? 0) + 1;
}
console.log(JSON.stringify({ seed, start, stop, totals, byFamily, hits, examples, rows }));
