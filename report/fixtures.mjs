import { api, cli } from "./pair.mjs";
for (const y of [-1050, 450, -1051, -1000]) {
  const src =
    'plan "P" { wall partition thickness 900 { (0,0) (3000,0) } furniture wc at (1000,' + y + ") size 400x600 }";
  for (const i of [0, 1]) {
    const b = api[i];
    const l = await cli(i, src, ["lint", "-", "--json", "--strict"]);
    const f = await cli(i, src, ["fix", "-", "--dry-run", "--json"]);
    console.log(
      y,
      i,
      l.code,
      l.json.diagnostics.map((d) => d.code),
      f.code,
      f.json.applied,
      f.json.diff,
    );
    const fixed = b.applyFixes(
      src,
      b.lint(src).flatMap((d) => d.fixes || []),
    );
    console.log(
      "after",
      b.lint(fixed.output).map((d) => d.code),
    );
  }
}
const rooms =
  "room id=a at (0,0) size 3000x3000 room id=b right-of a size 3000x3000 walls from rooms exterior 200 partition 100";
for (const i of [0, 1]) {
  const x = await cli(i, "", ["explain", "E_INTENT_NOT_ADJACENT"]);
  console.log(
    i,
    x.code,
    x.out.split("\n").filter((line) => line.includes("door between")),
  );
  for (const body of [
    "door between a and b",
    "door between a and b at center width 800",
    "opening between a and b at center width 800",
  ]) {
    const r = await cli(i, 'plan "P" { ' + rooms + " " + body + " }", ["compile", "-", "--json"]);
    console.log(
      i,
      body,
      r.code,
      r.json.diagnostics.map((d) => d.code),
    );
  }
}
