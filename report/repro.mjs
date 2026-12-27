// Only the public entry point is used. Read the literal source shown for each
// finding so the pasted case and the executed case cannot drift apart.
import { readFileSync } from "node:fs";
import { compile, describe, lint } from "../dist/index.js";

const report = readFileSync(new URL("../REPORT.md", import.meta.url), "utf8");
const inputs = Array.from(report.matchAll(/^```arch\n([\s\S]*?)^```$/gm), (m) => m[1].trim());
if (inputs.length !== 11) throw Error("Expected one arch block per finding");
const id = Number(process.argv[2] ?? 0);
if (!Number.isInteger(id) || id < 0 || id > inputs.length) throw Error("Pass a finding number from 1 through 11");
function edit(s, a, b) {
  if (!s.includes(a)) throw Error("Missing edit location " + a);
  return s.replace(a, b);
}

function variants(i, s) {
  const change = (a, b) => edit(s, a, b);
  switch (i) {
    case 1:
      return { hint: change("1000x500", "1000x700"), other: change("2400x1000", "2660x1000") };
    case 2:
      return { hint: change("risers 6", "risers 7"), other: change("1320 risers 7", "1540 risers 8") };
    case 3:
      return {
        shift: change("a() as m at (1000,2000)", "a() as m at (1000,2001)"),
        noHole: change("void at (1000,1000) size 150x800", ""),
      };
    case 4:
      return { shorter: change("4600", "4400"), full: change("4600", "5000") };
    case 5:
      return {
        reverse: change("void at (1000,0) size 1680x1000", "void at (0,0) size 1000x1000"),
        both: change("void at (1000,0) size 1680x1000", "void at (0,0) size 2680x1000"),
      };
    case 6:
      return { offset: s.replaceAll(",1001)", ",1002)"), noHole: s.replace(/void polygon.+/, "") };
    case 7:
      return {
        rectangle: s.replace(/void polygon.+/, "void at (1000,500) size 3000x2500"),
        low: s.replace(/void polygon.+/, "void at (1000,2000) size 3000x1000"),
      };
    case 8:
      return { below: s.replaceAll(",2650)", ",2649)"), above: s.replaceAll(",2650)", ",2651)") };
    case 9:
      return {
        escalator: s.replaceAll("stair id=", "escalator id="),
        equal: change("100.1 + 200.2", "300.3").replace("222.6", "222").replace("645.6", "645"),
        over: change("300.3", "300.301").replace("645.6", "645.601"),
      };
    case 10:
      return { hint: change("2800", "16500"), enough: change("2800", "20860"), oneLess: change("16501", "16500") };
    case 11: {
      const a = s.lastIndexOf("dir up");
      const down = s.slice(0, a) + edit(s.slice(a), "dir up", "dir down");
      const wall = s.match(/ {4}wall .+/)[0],
        door = s.match(/ {4}door .+/)[0];
      const relocated = down.replace(wall, "").replace(door, "").replace("level 0 {", `level 0 {\n${wall}\n${door}`);
      return { hint: down, relocated };
    }
  }
}

function read(i, s) {
  const errors = compile(s).diagnostics.filter((d) => d.severity === "error");
  if (errors.length) return { errors: errors.map((e) => [e.code, e.message]) };
  const d = describe(s, { facts: ["stairs", "clearances"] });
  if (!d.ok) throw Error(JSON.stringify(d.diagnostics));
  const l = d.levels?.[1] ?? d;
  const warnings = lint(s).filter((d) => /^W_(STAIR_|SHAFT_)/.test(d.code));
  const out = { codes: warnings.map((d) => d.code) };
  if (i === 1 || i === 11) out.doors = (d.levels ?? [d]).flatMap((x) => x.doors);
  if (i === 2 || i === 11) out.landing = l.stairs[0].landings[0];
  if (i === 2 || i === 3 || i === 4) out.clearances = l.clearances.stairs[0].landings;
  if (i === 7 || i === 8) out.roof = l.stairs[0].under_roof;
  if (i === 10) out.steps = [d.stairs[0].risers, d.stairs[0].riser_mm];
  if (process.argv.includes("--full")) out.diagnostics = warnings;
  else if ([1, 2, 10, 11].includes(i)) out.hints = warnings.map((x) => x.hints?.[0]);
  return out;
}
for (const [k, s] of inputs.entries()) {
  const i = k + 1;
  if (id && id !== i) continue;
  const plans = { original: s, ...variants(i, s) };
  const arg = process.argv.indexOf("--arch");
  if (arg >= 0) {
    const variant = process.argv[arg + 1] ?? "original";
    if (!Object.hasOwn(plans, variant)) throw Error("Unknown variant");
    console.log(plans[variant]);
  } else {
    for (const [variant, src] of Object.entries(plans)) console.log(i, variant, JSON.stringify(read(i, src)));
  }
}
