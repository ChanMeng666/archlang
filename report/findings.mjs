// Replays every finding of REPORT.md from its minimal input, through the MCP server alone.
// "seen" means the reported behaviour is still there. Run: node report/findings.mjs
import { connect } from "./client.mjs";
const c = await connect();
let seen = 0,
  n = 0;
const show = (id, hit, ...lines) => {
  n++;
  if (hit) seen++;
  console.log(`\n${id} ${hit ? "seen" : "NOT SEEN"}`);
  for (const l of lines) console.log("  " + (typeof l === "string" ? l : JSON.stringify(l)));
};
const codes = (r) => r.diagnostics.map((d) => d.code);
const hash = async (s) => (await c.call("describe", { source: s })).source_hash;
const SHELL = "wall id=e exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }";
const ONE = `plan "P" {\n  ${SHELL}\n  room id=r at (0,0) size 4000x3000 uses bedroom\n  door id=d at (1000,3000) width 900 wall e swing out\n}`;
{
  // F1: a warning is "healed" because the new plan does not resolve
  const bad = ONE.replace("door id=d", "door id=r");
  const a = await c.call("impact", { source: bad, against: ONE }),
    b = await c.call("impact", { source: ONE, against: bad }),
    lint = await c.call("lint", { source: ONE });
  show(
    "F1",
    a.diagnostics.healed.length > 0 && a.coverage.diagnostics.status === "unresolved",
    "lint(before): " + codes(lint),
    {
      after_broken: {
        healed: a.diagnostics.healed.map((d) => d.code),
        broke: a.diagnostics.broke.map((d) => d.code),
        coverage: a.coverage.diagnostics,
      },
    },
    {
      after_repaired: {
        healed: b.diagnostics.healed.map((d) => d.code),
        broke: b.diagnostics.broke.map((d) => d.code),
      },
    },
    a.summary.join(" | "),
  );
}
{
  // F2: wrapping a flat plan in `level 0` (the first step of adding a storey)
  const two = ONE.replace('plan "P" {', 'plan "P" {\n  level 0 {') + "\n}";
  const r = await c.call("impact", { source: two, against: ONE });
  show(
    "F2",
    r.changed.length === 0 && r.diagnostics.broke.length === 1 && r.diagnostics.healed.length === 1,
    { changed: r.changed, diagnostics: r.diagnostics, coverage: r.coverage.diagnostics },
    { id_deltas: r.id_deltas.map((d) => `${d.before} ${d.status}`) },
  );
}
for (const [id, held] of [
  ["F3a", ["wc"]],
  ["F3b", ["wc", "basin"]],
]) {
  // F3: finish and lint disagree about a bathroom
  const at = {
    wc: "wc at (1700,100) size 400x700",
    basin: "basin at (2800,100) size 600x450",
    shower: "shower at (3000,2000) size 900x900",
  };
  const s = `plan "P" {\n  ${SHELL}\n  room id=r at (0,0) size 4000x3000 uses bath\n  door id=d at (1000,3000) width 900 wall e swing out\n${held.map((k) => `  furniture ${at[k]}\n`).join("")}}`;
  const f = await c.call("finish", { source: s, only: "furnish" }),
    l = (await c.call("lint", { source: s })).diagnostics.filter((d) => d.code === "W_ROOM_MISSING_DEFINING");
  const said = f.unresolved.map((u) => u.reason).join();
  show(
    id,
    l.length > 0 && !/bathtub|shower/.test(said),
    `holds ${held}`,
    "finish.unresolved: " + (said || "[]"),
    "lint: " + (l.map((d) => d.message).join() || "nothing"),
  );
}
{
  // F4: an edited `walls from rooms` statement explains nothing
  const s = `plan "P" {\n  room id=a at (0,0) size 4000x3000\n  room id=b at (4000,0) size 3000x3000\n  walls from rooms exterior 200 partition 100 { open between a and b width 1000 }\n}`;
  const named = s.replace('plan "P" {', 'plan "P" {\n  let T = 100').replace("partition 100", "partition T");
  const hand = `plan "P" {\n  wall id=p partition thickness 100 { (4000,0) (4000,3000) }\n}`;
  for (const [id, was, now, control] of [
    ["F4a open width 1000 -> 2000", s, s.replace("width 1000", "width 2000")],
    ["F4b open clause deleted", s, s.replace(" { open between a and b width 1000 }", "")],
    ["F4c partition 100 -> 150", s, s.replace("partition 100", "partition 150")],
    ["F4 control: the same thickness through a let", named, named.replace("T = 100", "T = 150"), 1],
    ["F4 control: a written wall 100 -> 150", hand, hand.replace("thickness 100", "thickness 150"), 1],
  ]) {
    const r = await c.call("impact", { source: now, against: was }),
      bad = r.changed.some((x) => x.root === "unexplained");
    if (control) {
      console.log(
        `\n${id}: ${bad ? "ALSO unexplained" : "explained"}\n  ${r.changed.map((x) => `${x.name ?? x.id}: ${x.detail}, root ${x.root}`)}`,
      );
      continue;
    }
    show(
      id,
      bad,
      ...r.changed.map((x) => `${x.name ?? x.id}: ${x.change}, ${x.detail}, root ${x.root}`),
      r.summary.filter((x) => /why/.test(x)).join(" | "),
    );
  }
}
{
  // F5: edit refusals with a bare code
  const m = ONE.replace("size 4000x3000", "size 4m x 3000"),
    L = ONE.replace('plan "P" {', 'plan "P" {\n  let W = 2000').replace("size 4000x3000", "size (W * 2) x 3000");
  for (const [id, source, args] of [
    ["F5a", ONE, { room: "bedroom", old: "4000" }],
    ["F5b", m, { room: "r", old: "4m" }],
    ["F5c", m, { room: "r", old: "4000" }],
    ["F5d", L, { room: "r", old: "4000" }],
    ["F5e", ONE, { room: "r", old: "4000", set: "size.h=3200" }],
    ["F5f", ONE, { room: "r", old: "4000", set: "size.w=4.2m" }],
  ]) {
    const r = await c.call("edit", { source, expected_hash: await hash(source), set: "size.w=4200", ...args });
    show(id, !r.ok && !r.error && !r.hint, args, { reason: r.reason, error: r.error, diagnostics: codes(r) });
  }
}
{
  // F6: finish tells an MCP caller to rerun with a CLI flag
  const s = ONE.replace('plan "P" {', 'plan "P" {\n  paper A4\n  scale 1:10');
  const r = await c.call("finish", { source: s, only: "sheet" }),
    u = r.unresolved.map((x) => x.reason).filter((x) => /--reissue/.test(x));
  show("F6", u.length > 0, u[0] ?? JSON.stringify(r.unresolved));
}
console.log(`\n${n} cases, ${seen} seen, ${c.calls} calls`);
c.close();
