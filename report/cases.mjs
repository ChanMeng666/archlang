import { compile, describe, lint } from "../dist/index.js";

// Deterministic, literal pairs. Pass an id and A or B for source only.
const cases = {
  G1: ["on w at center", "at (1850,1700)"].map(
    (pos) => `grid 100
wall id=w exterior thickness 200 { (0,0) (3700,3400) }
door ${pos} width 900
window on w at 3400 width 700`,
  ),
};
const [id, side] = process.argv.slice(2);
if (id && !Object.hasOwn(cases, id)) throw Error("Unknown case");
for (const [key, pair] of Object.entries(cases)) {
  if (id && id !== key) continue;
  for (const [index, body] of pair.entries()) {
    const tag = index === 0 ? "A" : "B";
    const source = `plan "P" {\n${body}\n}`;
    if (side) {
      if (side === tag) console.log(source);
      continue;
    }
    const c = compile(source),
      d = describe(source),
      l = lint(source);
    console.log(
      key,
      tag,
      JSON.stringify({
        compile: c.diagnostics.map((v) => v.code),
        lint: l.map((v) => v.code),
        ...(key === "G1" && {
          leaf: c.svg.match(/<g id="A-DOOR".*?<\/g>/s)[0].split("\n")[2],
          counts: [d.totals.doors, d.totals.windows],
        }),
      }),
    );
    for (const v of l) console.log(v.message);
  }
}
