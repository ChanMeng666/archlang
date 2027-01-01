// The minimal input of every finding in REPORT.md, run through the CLI. node report/cases.mjs
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { mcp, root, sha } from "./lib.mjs";
const dir = mkdtempSync(join(tmpdir(), "hunt50-cases-"));
const put = (name, text) => (writeFileSync(join(dir, name), text), join(dir, name));
const run = (...a) => {
  const p = spawnSync("node", [join(root, "dist/cli.js"), ...a], { encoding: "utf8", cwd: dir });
  let json;
  try { json = JSON.parse(p.stdout); } catch {}
  return { code: p.status, out: p.stdout, err: p.stderr, json };
};
const codes = (f) => run("validate", f, "--json").json.diagnostics.map((d) => d.code);
const door = (f, id) => run("describe", f, "--json").json.doors.find((d) => d.id === id);
let wrong = 0;
const say = (id, bad, what) => { if (bad) wrong++; console.log(`${id} ${bad ? "REPRODUCED" : "not reproduced"}: ${what}`); };

// F1
const f1 = (w) => `plan "P" {
  let W = ${w}
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=mid partition thickness 100 { (W,0) (W,4000) }
  room id=a at (0,0) size W x 4000
  room id=b at (W,0) size (8000 - W) x 4000
  door id=front at (1000,4000) width 900
  door id=side at (7000,4000) width 900
  door id=d at (3000,700) width 900
}
`;
{
  const plan = f1(3000), a = put("f1.arch", plan), before = door(a, "d");
  const e = run("edit", a, "--room", "a", "--set", "size.w=3800", "--old", "3000", "--via", "W", "--expected-hash", sha(plan), "--lock", "shell,front,side", "--json").json;
  const b = put("f1-edited.arch", e.source), mid = codes(b);
  const c = put("f1-fixed.arch", e.source), fix = { ...run("fix", c, "--json").json, source: readFileSync(c, "utf8") }, after = door(c, "d");
  const v = run("validate", c, "--strict", "--json");
  say("F1", after.between.includes("exterior") && v.code === 0, `edit ok=${e.ok}, then ${mid}; ${JSON.stringify(fix.applied)}; "${fix.source.match(/door id=d .*/)[0]}"; between ${JSON.stringify(before.between)} -> ${JSON.stringify(after.between)}; validate --strict exit ${v.code}`);
  const two = put("f1b.arch", `plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (18000,0) (18000,5000) (0,5000) close }
  room id=a at (0,0) size 9000x5000
  room id=b at (9000,0) size 9000x5000
  door id=front at (1000,5000) width 900
  door id=d at (9000,2400) width 900
}
`);
  run("fix", two, "--json");
  const g = { source: readFileSync(two, "utf8") };
  say("F1 far", door(two, "d").between.includes("exterior"), `partition gone, door from (9000,2400): "${g.source.match(/door id=d .*/)[0]}", 2400 mm away`);
}

const paste = (name, text) => {
  const f = put(name, text), base = codes(f), list = run("suggest", f, "--json").json, rows = [];
  for (const s of list.suggestions) for (const c of s.candidates) {
    const t = put(`${name}-pasted.arch`, text.replace(/\}\n$/, `  ${c.insertText}\n}\n`)), got = codes(t);
    rows.push({ room: s.roomId, text: c.insertText, extra: got.filter((x) => got.filter((y) => y === x).length > base.filter((y) => y === x).length), keys: Object.keys(c).join() });
  }
  return rows;
};
// F2
{
  const rows = paste("f2.arch", `plan "P" {
  room id=a at (0,0) size 2600x3800 uses office
  room id=b at (2600,0) size 2400x3800 uses storage
  room id=c at (5000,0) size 3100x3800 uses storage
  walls from rooms exterior 200 partition 100
  door id=front on a.left at 1000 from start width 900
  furniture id=t table at (700,1500) size 1200x800
}
`);
  const bad = rows.filter((r) => r.extra.includes("W_SWING_OBSTRUCTED"));
  say("F2", bad.length > 0, JSON.stringify(bad));
}
// F3
{
  const rows = paste("f3.arch", `plan "P" {
  wall id=shell exterior thickness 200 { (0,0) (6800,0) (6800,4300) (0,4300) close }
  wall id=mid partition thickness 100 { (5300,0) (5300,4300) }
  room id=a at (0,0) size 5300x4300 uses storage
  room id=b at (5300,0) size 1500x4300 uses bedroom
  door id=front at (900,4300) width 900
  door id=d1 on mid at 1000 width 800 swing into b
}
`);
  const bad = rows.filter((r) => r.extra.includes("W_OPENING_AT_JUNCTION"));
  say("F3 junction", bad.length > 0, JSON.stringify(bad));
  const g = paste("f3g.arch", `plan "P" {
  grid 100
  room id=a at (0,0) size 2400x4500 uses living
  room id=b at (2400,0) size 3600x4500 uses kitchen
  room id=c at (6000,0) size 2700x4500 uses storage
  walls from rooms exterior 200 partition 100
  door id=front on a.bottom at center width 900
  door between b and c at center width 900
}
`).filter((r) => r.text.includes("(2400, 2250)"));
  const t = put("f3g-pasted.arch", `plan "P" {\n  grid 100\n  room id=a at (0,0) size 2400x4500\n  room id=b at (2400,0) size 3600x4500\n  walls from rooms exterior 200 partition 100\n  ${g[0]?.text}\n}\n`);
  const d = run("compile", t, "--json").json?.diagnostics?.find((x) => x.code === "W_GRID_SNAPPED");
  say("F3 grid", Boolean(d), `${g[0]?.text} | ${d?.message}`);
}
// F4
{
  const base = `plan "P" {
  axes {
    x at 0, 4000
    y at 0, 3000
  }
  zone north "North" {
    room id=a at (0,0) size 4000x3000
  }
}
`;
  const edits = { axes: ["0, 3000", "0, 3500"], zone: ['"North"', '"South"'] };
  for (const [k, [x, y]] of Object.entries(edits)) {
    const a = put(`f4-${k}-a.arch`, base), b = put(`f4-${k}-b.arch`, base.replace(x, y));
    const i = run("impact", b, "--against", a, "--json").json;
    const moved = run("describe", a, "--json").out !== run("describe", b, "--json").out;
    const text = JSON.stringify(i.coverage), d = run("diff", a, b).out.match(/Not read.*/)?.[0];
    say(`F4 ${k}`, moved && i.changed.length === 0 && !/plan\.settings|element\.zone|axes/.test(text), `describe differs=${moved}; impact changed=${i.changed.length}, summary ${JSON.stringify(i.summary)}; coverage names it: false; diff: ...${d?.slice(-60)}`);
  }
}
// U1
{
  const text = `plan "P" {
  room id=a at (0,0) size 6000x3000
  walls from rooms exterior 200 partition 100
  furniture id=s sofa in a anchor left size 2000x900
  furniture id=w bed in a anchor left size 1500x2000
}
`;
  const r = await mcp("repair", { source: text });
  for (const u of r.unresolved ?? []) console.log("U1", u.id, "| sent:", JSON.stringify(text.slice(u.span.start, u.span.end)), "| returned:", JSON.stringify(r.source?.slice(u.span.start, u.span.end)));
}
console.log(`${wrong} reproduced; files in ${dir}`);
process.exit(0);
