// A clause word one letter away from a real one, put at the end of each valid statement: does the preferred spelling fix help?
import { apply, core, errorsOf } from "./lib.mjs";
import { readFileSync } from "node:fs";
const H =
  'plan "P" {\nunits mm\nwall id=w1 exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }\nroom id=a at (0,0) size 6000x4000\n';
const S = [
  "wall id=q partition thickness 100 { (3000,0) (3000,2000) }",
  "room id=b at (9000,0) size 3000x3000",
  "door on w1 at 2000 from start width 800",
  "window on w1 at 2000 from start width 800",
  "opening on w1 at 2000 from start width 800",
  "furniture bed at (500,500) size 1400x2000",
  "column at (3000,3000) size 200x200",
  "dim (0,0)->(6000,0) offset 400",
  "stair at (4000,1000) size 900x2500 dir up",
  "roof overhang 300",
];
const words = [
  ...new Set([...readFileSync("src/grammar/tokens.ts", "utf8").matchAll(/^\s+"([a-z_-]{4,})",/gm)].map((m) => m[1])),
];
let tried = 0,
  pref = 0,
  still = 0;
const clean = {};
const bad = {};
for (const st of S) {
  if (errorsOf(`${H}${st}\n}`).length) {
    console.log("invalid base", st, errorsOf(`${H}${st}\n}`)[0].message);
    continue;
  }
  for (const w of words)
    for (const t of [`${w}s`, w.slice(0, 1) + w.slice(2)]) {
      const s = `${H}${st} ${t} 9\n}`;
      const e = errorsOf(s);
      if (!e.length) continue;
      tried++;
      const a = core.codeActions(s, { start: 0, end: s.length }).find((x) => x.isPreferred);
      if (!a) continue;
      pref++;
      const e2 = errorsOf(apply(s, a.edits));
      if (!e2.length) (clean[st.split(" ")[0]] ??= new Set()).add(a.title.replace(/write |`/g, ""));
      if (e2.some((x) => x.message.startsWith("Unknown statement")))
        still++, (bad[st.split(" ")[0]] ??= new Set()).add(a.title.replace(/write |`/g, ""));
    }
}
console.log({ tried, preferred: pref, stillUnknown: still });
for (const [k, v] of Object.entries(bad)) console.log(k, v.size, [...v].slice(0, 8).join(" "));
console.log("compiles after the preferred fix:");
for (const [k, v] of Object.entries(clean)) console.log(" ", k, [...v].join(" "));
