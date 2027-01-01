// The task ledger: an agent's edits of two small plans, each checked through the MCP tools alone.
// A step's claim is checked by an independent read: `want` looks at describe() of the edited plan.
// Run: node report/tasks.mjs
import { connect } from "./client.mjs";
const c = await connect();
const A = `plan "Flat" {
  units mm
  grid 50
  room id=living at (0,0) size 5000x4000 label "Living" uses living
  room id=kitchen right-of living size 3000x4000 label "Kitchen" uses kitchen
  room id=hall below living align left size 8000x1500 label "Hall" uses hall
  room id=bed1 below hall align left size 4000x3500 label "Bedroom 1" uses bedroom
  room id=bath right-of bed1 size 2000x3500 label "Bathroom" uses bath
  room id=store right-of bath size 2000x3500 label "Store" uses storage
  walls from rooms exterior 200 partition 100
  door id=front on hall.left at center width 1000 swing into hall
  door id=d_liv between living and hall at center width 900 swing into living
  door id=d_kit between kitchen and hall at center width 900 swing into kitchen
  door id=d_bed between bed1 and hall at center width 900 swing into bed1
  door id=d_bath between bath and hall at center width 800 swing into bath
  door id=d_store between store and hall at center width 800 swing into store
  window id=w_liv on living.top width 2000
  window id=w_kit on kitchen.top width 1200
  window id=w_bed on bed1.bottom width 1500
  furniture id=b1 bed in bed1 anchor bottom-left flush size 900x2000
}
`;
const B = `plan "House" {
  units mm
  let W = 8000
  let D = 6000
  wall id=ext exterior thickness 200 { (0,0) (W,0) (W,D) (0,D) close }
  wall id=p1 partition thickness 100 { (5000,0) (5000,D) }
  wall id=p2 partition thickness 100 { (5000,3000) (W,3000) }
  room id=living at (0,0) size 5000 x D label "Living" uses living
  room id=bed at (5000,0) size 3000x3000 label "Bedroom" uses bedroom
  room id=bath at (5000,3000) size 3000x3000 label "Bath" uses bath
  door id=d1 at (0,3000) width 1000 wall ext swing in
  door id=d2 at (5000,1500) width 900 wall p1
  door id=d3 at (5000,4500) width 800 wall p1
  window id=w1 at (2500,0) width 1800 wall ext
  window id=w2 at (8000,1500) width 1200 wall ext
  furniture id=sofa1 sofa at (200,4800) size 2000x900
  furniture id=bd bed at (6300,100) size 1600x2000
  furniture id=wc1 wc at (7000,3200) size 400x700
}
`;
const rep = (s, ...xs) => {
  for (let i = 0; i < xs.length; i += 2) {
    if (s.split(xs[i]).length !== 2) throw Error(`pattern: ${xs[i]}`);
    s = s.replace(xs[i], () => xs[i + 1]);
  }
  return s;
};
const add = (s, t) => s.replace(/\}\s*$/, `  ${t}\n}\n`);
const room = (d, id) => (d.rooms ?? []).find((r) => r.id === id);
const has = (d, k, id) => (d[k] ?? []).some((x) => x.id === id);
const INNER = B.split("\n").slice(4, -2).join("\n");
const WRAP = B.replace(INNER, `  level 0 {\n${INNER}\n  }`);
const UP = `level 1 {\n    wall id=ext exterior thickness 200 { (0,0) (W,0) (W,D) (0,D) close }\n    room id=up at (0,0) size W x D label "Loft" uses bedroom\n  }`;
// [task, plan before, plan after, want(describe after), ids impact must name]
const EDITS = [
  [
    "split the store into a WC and a store",
    A,
    add(
      rep(A, "room id=store right-of bath size 2000x3500", "room id=store right-of bath size 2000x1700"),
      'room id=wc2 below store align left size 2000x1800 label "WC" uses wc',
    ),
    (d) => room(d, "wc2"),
    ["store", "wc2"],
  ],
  [
    "move the kitchen north",
    A,
    rep(A, "room id=kitchen right-of living", "room id=kitchen above living align left"),
    null,
    [],
  ],
  [
    "move the kitchen 1 m north, by hand coordinates",
    A,
    rep(A, "kitchen right-of living", "kitchen at (5000,-1000)"),
    null,
    [],
  ],
  [
    "move the kitchen north, with its door and the living window",
    A,
    rep(
      A,
      "room id=kitchen right-of living",
      "room id=kitchen above living align left",
      "door id=d_kit between kitchen and hall",
      "door id=d_kit between kitchen and living",
      "window id=w_liv on living.top",
      "window id=w_liv on living.left",
    ),
    (d) => room(d, "kitchen"),
    ["kitchen", "d_kit"],
  ],
  [
    "widen the living room by 500",
    A,
    rep(A, "size 5000x4000", "size 5500x4000"),
    (d) => room(d, "living").size?.w !== 5000,
    ["living", "kitchen"],
  ],
  ["deepen the hall", A, rep(A, "size 8000x1500", "size 8000x1800"), (d) => room(d, "hall"), ["hall", "bed1"]],
  [
    "swap bedroom and store",
    A,
    rep(
      A,
      "bed1 below hall align left size 4000x3500",
      "store below hall align left size 2000x3500",
      "bath right-of bed1",
      "bath right-of store",
      'room id=store right-of bath size 2000x3500 label "Store" uses storage',
      'room id=bed1 right-of bath size 4000x3500 label "Bedroom 1" uses bedroom',
      'label "Bedroom 1" uses bedroom\n  room id=bath',
      'label "Store" uses storage\n  room id=bath',
    ),
    (d) => room(d, "bed1"),
    ["bed1", "store"],
  ],
  [
    "swap the single bed for a double",
    A,
    rep(A, "size 900x2000", "size 1600x2000"),
    (d) => has(d, "furniture", "b1"),
    ["b1"],
  ],
  [
    "open the kitchen to the living room",
    A,
    rep(A, "partition 100\n", "partition 100 { open between living and kitchen }\n"),
    (d) => room(d, "living"),
    ["living|kitchen|between"],
  ],
  [
    "open it only 2 m wide",
    A,
    rep(A, "partition 100\n", "partition 100 { open between living and kitchen width 2000 }\n"),
    (d) => room(d, "living"),
    ["living|kitchen|between"],
  ],
  [
    "widen the hall door",
    A,
    rep(A, "hall at center width 900 swing into living", "hall at center width 1200 swing into living"),
    (d) => d.doors.find((x) => x.id === "d_liv").width === 1200,
    ["d_liv"],
  ],
  [
    "remove the store",
    A,
    rep(
      A,
      '  room id=store right-of bath size 2000x3500 label "Store" uses storage\n',
      "",
      "  door id=d_store between store and hall at center width 800 swing into store\n",
      "",
    ),
    (d) => !room(d, "store"),
    ["store"],
  ],
  ["thicker partitions", A, rep(A, "partition 100", "partition 150"), () => true, []],
  [
    "widen the front door",
    B,
    rep(B, "width 1000 wall ext", "width 1100 wall ext"),
    (d) => d.doors.find((x) => x.id === "d1").width === 1100,
    ["d1"],
  ],
  [
    "slide the bedroom door along its wall",
    B,
    rep(B, "d2 at (5000,1500)", "d2 at (5000,2300)"),
    (d) => has(d, "doors", "d2"),
    ["d2"],
  ],
  [
    "make the bath door a pocket door",
    B,
    rep(B, "door id=d3 at", "door id=d3 pocket at"),
    (d) => d.doors.find((x) => x.id === "d3").kind === "pocket",
    ["d3"],
  ],
  [
    "turn the bedroom door to open into the bedroom",
    B,
    rep(B, "width 900 wall p1", "width 900 wall p1 swing into bed"),
    (d) => has(d, "doors", "d2"),
    ["d2"],
  ],
  [
    "hang the front door on the other jamb",
    B,
    rep(B, "wall ext swing in", "wall ext hinge right swing in"),
    (d) => has(d, "doors", "d1"),
    ["d1"],
  ],
  [
    "delete the bath door",
    B,
    rep(B, "  door id=d3 at (5000,4500) width 800 wall p1\n", ""),
    (d) => !has(d, "doors", "d3"),
    ["d3"],
  ],
  [
    "add a second way out",
    B,
    add(B, "door id=back at (2500,6000) width 900 wall ext swing in"),
    (d) => has(d, "doors", "back"),
    ["back"],
  ],
  [
    "add a bath window",
    B,
    add(B, "window id=w3 at (8000,4500) width 600 wall ext"),
    (d) => has(d, "windows", "w3"),
    ["w3"],
  ],
  [
    "widen the living window",
    B,
    rep(B, "width 1800", "width 2400"),
    (d) => d.windows.find((x) => x.id === "w1").width === 2400,
    ["w1"],
  ],
  [
    "make the bedroom window a casement",
    B,
    rep(B, "window id=w2 at", "window id=w2 casement at"),
    (d) => d.windows.find((x) => x.id === "w2").kind === "casement",
    ["w2"],
  ],
  [
    "lengthen the house with the named width",
    B,
    rep(B, "let W = 8000", "let W = 8600"),
    (d) => has(d, "rooms", "bath"),
    ["ext", "p2"],
  ],
  [
    "deepen the house with the named depth",
    B,
    rep(B, "let D = 6000", "let D = 6600"),
    (d) => room(d, "living"),
    ["ext", "living"],
  ],
  [
    "move the long partition and both rooms",
    B,
    B.replaceAll("(5000,", "(4600,")
      .replaceAll("size 3000x3000", "size 3400x3000")
      .replace("size 5000 x D", "size 4600 x D"),
    (d) => room(d, "bed"),
    ["p1", "living", "bed", "bath", "d2"],
  ],
  [
    "move the long partition and forget the rooms",
    B,
    rep(B, "{ (5000,0) (5000,D) }", "{ (4600,0) (4600,D) }"),
    () => true,
    ["p1"],
  ],
  [
    "remove the partition between bedroom and bath",
    B,
    rep(B, "  wall id=p2 partition thickness 100 { (5000,3000) (W,3000) }\n", ""),
    () => true,
    ["p2"],
  ],
  [
    "rename the bedroom id",
    B,
    rep(B, "room id=bed at", "room id=master at"),
    (d) => room(d, "master"),
    ["bed", "master"],
  ],
  [
    "relabel the living room",
    B,
    rep(B, 'label "Living"', 'label "Lounge"'),
    (d) => room(d, "living").label === "Lounge",
    ["living"],
  ],
  [
    "turn the bedroom into a study",
    B,
    rep(B, 'label "Bedroom" uses bedroom', 'label "Study" uses office'),
    (d) => room(d, "bed").label === "Study",
    ["bed"],
  ],
  [
    "swap the WC and its corner",
    B,
    rep(B, "wc1 wc at (7000,3200)", "wc1 wc at (7400,5200)"),
    (d) => has(d, "furniture", "wc1"),
    ["wc1"],
  ],
  [
    "turn the sofa",
    B,
    rep(B, "size 2000x900", "size 2000x900 rotate 180"),
    (d) => d.furniture.find((f) => f.id === "sofa1").rotate === 180,
    ["sofa1"],
  ],
  [
    "swap the sofa for a loveseat",
    B,
    rep(B, "sofa1 sofa at (200,4800) size 2000x900", "sofa1 loveseat at (200,4800) size 1500x900"),
    (d) => d.furniture.find((f) => f.id === "sofa1").category === "loveseat",
    ["sofa1"],
  ],
  [
    "add a shower and a basin",
    B,
    add(B, "furniture id=sh shower at (7000,5000) size 900x900\n  furniture id=ba basin at (6000,3050) size 600x450"),
    (d) => has(d, "furniture", "sh"),
    ["sh", "ba"],
  ],
  ["put the floor plan in `level 0`", B, WRAP, (d) => room(d, "living"), []],
  ["add a storey above it", WRAP, add(WRAP, UP), (d) => d.levels?.length === 2, []],
  [
    "add a stair to the new storey",
    add(WRAP, UP),
    add(WRAP, UP).replace(
      "  }\n  level 1 {",
      "    stair id=st at (3500,2200) size 1000x3000 dir up\n  }\n  level 1 {\n    stair id=st at (3500,2200) size 1000x3000 dir down",
    ),
    (d) => d.levels?.length === 2,
    ["st"],
  ],
  ["add a lawn", B, add(B, 'outdoor id=g lawn at (0,6200) size 8000x3000 label "Garden"'), () => true, ["g"]],
  ["a door by mistake wider than its wall", B, rep(B, "width 800 wall p1", "width 8000 wall p1"), () => true, []],
  ["a door naming a wall that is not there", B, rep(B, "width 800 wall p1", "width 800 wall px"), () => true, ["d3"]],
  ["a duplicate id", B, rep(B, "wall id=p2", "wall id=p1"), null, []],
];
let tasks = 0,
  problems = 0;
const log = (name, bad, text) => {
  tasks++;
  if (bad.length) problems++;
  console.log(
    `${String(tasks).padStart(2)} ${bad.length ? "PROBLEM" : "ok     "} ${name}: ${text}${bad.length ? `\n     -> ${bad.join("; ")}` : ""}`,
  );
};
for (const [name, was, now, want, ids] of EDITS) {
  const [v, i, d, l0, l1] = await Promise.all([
    c.call("validate", { source: now }),
    c.call("impact", { source: now, against: was }),
    c.call("describe", { source: now }),
    c.call("lint", { source: was }),
    c.call("lint", { source: now }),
  ]);
  const bad = [],
    resolved = d.ok !== false,
    rows = JSON.stringify([i.changed, i.other_storeys, i.summary]);
  if (want && (!resolved || !want(d)))
    bad.push("the edit did not land: " + JSON.stringify(d.diagnostics ?? "").slice(0, 200));
  if (!want && resolved) bad.push("expected an error");
  for (const id of ids)
    if (resolved && !id.split("|").some((w) => new RegExp(`\\b${w}\\b`).test(rows)))
      bad.push(`impact does not name ${id}`);
  const healed = i.diagnostics?.healed ?? [],
    broke = i.diagnostics?.broke ?? [],
    why = (i.changed ?? []).filter((x) => x.root === "unexplained");
  if (!resolved && healed.some((h) => h.code.startsWith("W_")))
    bad.push("F1: warnings healed on a plan that does not resolve");
  const key = (x) => `${x.code}|${x.message}`,
    same = healed.filter((h) => broke.some((b) => key(b) === key(h)));
  if (same.length) bad.push(`F2: ${same.length} finding(s) both healed and broke: ${same.map((x) => x.code)}`);
  if (why.length) bad.push(`F4: unexplained: ${why.map((x) => x.name ?? x.id)}`);
  log(
    name,
    bad,
    `${resolved ? "resolves" : "error " + d.diagnostics?.[0]?.code}, lint ${l0.diagnostics.length} -> ${l1.diagnostics.length}, impact ${i.changed?.length} changed, ${broke.length} broke, ${healed.length} healed, next ${v.next?.code ?? "none"}`,
  );
}
// Following the tools until nothing is left, from a badly furnished plan.
{
  let s = rep(B, "sofa1 sofa at (200,4800)", "sofa1 sofa at (50,2700)", "bd bed at (6300,100)", "bd bed at (5100,900)");
  const seen = [];
  for (let k = 0; k < 4; k++) {
    const r = await c.call("repair", { source: s });
    seen.push(r.changes.length);
    if (!r.changed) break;
    s = r.source;
  }
  const l = await c.call("lint", { source: s });
  log(
    "repair until it settles",
    seen.at(-1) ? ["does not settle"] : [],
    `moves ${seen}, left ${l.diagnostics.map((d) => d.code)}`,
  );
  const f = await c.call("finish", { source: s, only: "furnish" }),
    miss = l.diagnostics.some((d) => d.code === "W_ROOM_MISSING_DEFINING");
  log(
    "finish the furnished house",
    miss && !/shower|bathtub/.test(JSON.stringify(f.unresolved)) ? ["F3: names another missing piece than lint"] : [],
    JSON.stringify(f.unresolved.map((u) => u.reason)).slice(0, 160),
  );
}
for (const [name, src] of [
  ["suggest: a room with no door", rep(B, "  door id=d3 at (5000,4500) width 800 wall p1\n", "")],
  ["suggest: a bedroom with no window", rep(B, "  window id=w2 at (8000,1500) width 1200 wall ext\n", "")],
  ["suggest: no way in", rep(B, "  door id=d1 at (0,3000) width 1000 wall ext swing in\n", "")],
]) {
  const g = await c.call("suggest", { source: src }),
    before = (await c.call("lint", { source: src })).diagnostics,
    bad = [];
  let n = 0;
  for (const q of g.suggestions)
    for (const k of q.candidates) {
      n++;
      const l = await c.call("lint", { source: add(src, k.insertText) });
      if (
        !l.ok ||
        l.diagnostics.some((d) => d.code === q.code) ||
        !before.some((d) => !l.diagnostics.some((x) => x.message === d.message))
      )
        bad.push(`${k.insertText}: ${before.length} -> ${l.diagnostics.length}`);
    }
  log(name, n ? bad : ["nothing offered"], `${n} candidates pasted`);
}
for (const [name, src, args, ok] of [
  ["edit: widen the bedroom", B, { room: "bed", old: "3000", set: "size.w=2800" }, true],
  ["edit: widen a room placed by another", A, { room: "bath", old: "2000", set: "size.w=2200" }, false],
  ["edit: with a lock on the next room", B, { room: "bed", old: "3000", set: "size.w=2800", lock: ["bath"] }, true],
  ["edit: a room called by its label", B, { room: "Bedroom", old: "3000", set: "size.w=2800" }, false],
  ["edit: a height", B, { room: "bed", old: "3000", set: "size.h=2800" }, false],
  [
    "edit: a width written `3m`",
    rep(B, "(5000,0) size 3000x3000", "(5000,0) size 3m x 3000"),
    { room: "bed", old: "3m", set: "size.w=2800" },
    false,
  ],
]) {
  const h = (await c.call("describe", { source: src })).source_hash,
    r = await c.call("edit", { source: src, expected_hash: h, ...args });
  log(
    name,
    r.ok !== ok
      ? ["unexpected " + JSON.stringify(r).slice(0, 200)]
      : !r.ok && !r.error && !r.diagnostics?.length
        ? [`F5: refusal is only \`${r.reason}\``]
        : [],
    r.ok ? r.impact.summary.slice(0, 2).join(" ") : `${r.reason}: ${(r.error ?? "").slice(0, 90)}`,
  );
}
console.log(`\n${tasks} tasks, ${problems} with a problem, ${c.calls} calls`);
c.close();
