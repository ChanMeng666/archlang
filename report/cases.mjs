import { compile, describe, lint } from "../dist/index.js";

// Deterministic, literal pairs. Pass an id and A, B or C for source only.
const a = "room id=a at (0,0) size 2819.4x3048";
const gaps = [
  `${a}\nroom id=b right-of a gap 12.7 size 3048x3048`,
  `${a}\nroom id=b at (2832.1,0) size 3048x3048`,
  "strip right at (0,0) gap 12.7 height 3048 { room id=a size 2819.4 room id=b size 3048 }",
].map((s) => "grid 25.4\n" + s);
const cases = {
  F1: ["fence { (0.1,0) (900.1,0) }", "fence { (124.1,0) (1024.1,0) }"],
  S1: ["against wall w segment north side left", "against wall w segment 0 side left", "at (1900,100)"].map(
    (
      z,
    ) => `wall id=w exterior thickness 200 { (0,0) (5000,0) (5000,-4000) (2000,-4000) arc (0,0) radius 5000 cw major close }
furniture id=f desk ${z} size 1200x600`,
  ),
  S1d: ["north", "0"].map(
    (z) => `wall id=w exterior thickness 200 { (0,0) (4000,0) arc (0,0) radius 2000 cw close }
furniture id=f desk against wall w segment ${z} side left size 1200x600`,
  ),
  V1: [0, 0.1].map(
    (x) => `component c() {
 room id=a at (0,0) size 1200x3000 label "A"
 room id=b right-of a size 1200x3000 label "B"
 void polygon (100,500) (1600,500) (1600,2500) (1100,2500) (1100,1500) (100,1500)
 furniture desk at (300,600) size 500x500
}
place c() as k at (${x},0)`,
  ),
  G2: gaps,
  G2w: gaps.map((s) => s + "\nwalls from rooms exterior 203.2 partition 101.6"),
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
    const tag = "ABC"[index];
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
        ...(key.startsWith("G2") && {
          ok: d.ok,
          x: d.rooms?.[1]?.bbox.x,
          floor: c.svg?.match(/<polygon points="[^"]+/g)?.[1],
          walls: d.derived_walls?.map((w) => w.name),
        }),
        ...(key === "V1" && {
          well: d.voids[0],
          outline: c.svg.match(/<g id="A-FLOR-OVHD".*?<\/g>/s)[0].split("\n")[1],
        }),
        ...(key.startsWith("S1") && {
          furniture: d.furniture,
          desk: c.svg
            ?.match(/<g id="A-FURN".*?<\/g>/s)?.[0]
            .split("\n")[1]
            .slice(0, 40),
          errors: c.diagnostics.map((x) => x.message),
        }),
        ...(key === "F1" && {
          fence: d.fences[0],
          posts: [...c.svg.matchAll(/<line x1="([^"]+)" y1="-[^"]+" x2="\1"/g)].map((m) => m[1]),
        }),
        ...(key === "G1" && {
          leaf: c.svg.match(/<g id="A-DOOR".*?<\/g>/s)[0].split("\n")[2],
          counts: [d.totals.doors, d.totals.windows],
        }),
      }),
    );
    for (const v of l) console.log(v.message);
  }
}
