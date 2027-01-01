// Every number the editor shows against the program: fixture footprints against the resolved size, defaults against the drawing.
import { core, errorsOf } from "./lib.mjs";
const P = (b) =>
  `plan "P" {\nunits mm\nwall id=w1 exterior thickness 200 { (0,0) (9000,0) (9000,9000) (0,9000) close }\nroom id=a at (0,0) size 9000x9000\n${b}\n}`;
const s = P("furniture "),
  items = core.completion(s, s.length - 2);
let n = 0,
  none = 0,
  bad = 0;
for (const i of items) {
  const m = /(\d+) × (\d+) mm/.exec(i.detail ?? ""),
    t = P(`furniture ${i.label} id=f at (1000,1000)`),
    e = errorsOf(t);
  if (!m) {
    none++;
    if (!e.length) {
      bad++;
      console.log("compiles, no footprint shown:", i.label);
    }
    continue;
  }
  n++;
  const f = core.resolvePlan(t).ir?.elements.find((x) => x.id === "f");
  const z = f && [f.size?.w ?? f.size?.[0], f.size?.h ?? f.size?.[1]].join();
  if (n === 1) console.log("sample", JSON.stringify(f).slice(0, 300));
  if (z !== `${m[1]},${m[2]}`) {
    bad++;
    console.log(i.label, m[0], z);
  }
}
console.log({ items: items.length, footprints: n, none, bad });
const svg = (b) => core.compile(P(b)).svg,
  same = (a, b) => console.log(svg(a) === svg(b) ? "same   " : "DIFFERS", a, "|", b);
same("dim (0,0)->(9000,0)", "dim (0,0)->(9000,0) offset 300");
for (const k of ["", "sliding ", "pocket ", "barn ", "bifold ", "double ", "garage "])
  for (const o of ["0.5", "1"])
    same(`door ${k}on w1 at 3000 from start width 2000`, `door ${k}on w1 at 3000 from start width 2000 open ${o}`);
