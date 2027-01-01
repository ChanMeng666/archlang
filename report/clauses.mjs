// One clause changed at a time; what does `impact` say? Prints edits it does not mention, or mentions with no detail.
import { connect } from "./client.mjs";
const P = `plan "P" {
  wall id=e exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,6000) }
  room id=a at (0,0) size 4000x6000 label "A" uses living
  room id=b at (4000,0) size 5000x6000 label "B" uses bedroom
  door id=d at (4000,3000) width 900 wall p hinge left swing in
  door id=s sliding at (2000,6000) width 1600 wall e slide left
  window id=w casement at (2000,0) width 1200 wall e hinge left
  opening id=o at (4000,5200) width 900 wall p
  furniture id=f bed at (6000,1000) size 1600x2000 label "Bed"
  furniture id=t table at (1000,1000) size 1200x800
  column id=c at (1500,3000) size 300x300
  stair id=st at (300,2200) size 1000x3000 dir up
  void id=v at (7000,4000) size 1000x1000
  outdoor id=g lawn at (0,6100) size 4000x2000 label "Lawn"
  fence id=h picket { (0,8100) (4000,8100) }
  roof overhang 400
  dim (0,0)->(9000,0) offset 1000
}
`;
const E = [
  ["door hinge", "hinge left swing in", "hinge right swing in"],
  ["door swing", "hinge left swing in", "hinge left swing out"],
  [
    "door kind",
    "door id=d at (4000,3000) width 900 wall p hinge left swing in",
    "door id=d pocket at (4000,3000) width 900 wall p",
  ],
  [
    "door kind double",
    "door id=d at (4000,3000) width 900 wall p hinge left swing in",
    "door id=d double at (4000,3000) width 900 wall p swing in",
  ],
  ["door open", "swing in\n", "swing in open 0.5\n"],
  ["door head", "swing in\n", "swing in head 2200\n"],
  ["slide side", "slide left", "slide right"],
  ["window kind", "casement at (2000,0) width 1200 wall e hinge left", "fixed at (2000,0) width 1200 wall e"],
  ["window hinge", "wall e hinge left", "wall e hinge right"],
  ["window sill", "wall e hinge left", "wall e hinge left sill 600"],
  ["opening head", "(4000,5200) width 900 wall p", "(4000,5200) width 900 wall p head 2000"],
  ["opening->door", "opening id=o", "door id=o"],
  ["furniture rotate", "1600x2000 label", "1600x2000 rotate 180 label"],
  ["furniture label", 'label "Bed"', 'label "Crib"'],
  ["furniture kind", "id=t table", "id=t desk"],
  ["furniture in", "1200x800", "1200x800 in a"],
  ["wall height", "partition thickness 100", "partition thickness 100 height 2400"],
  ["wall material", "partition thickness 100", "partition thickness 100 material brick"],
  ["wall status", "partition thickness 100", "partition thickness 100 status new"],
  ["wall category", "id=p partition", "id=p internal"],
  ["wall thickness", "partition thickness 100", "partition thickness 150"],
  ["room label", 'label "A"', 'label "Lounge"'],
  ["room uses", "uses living", "uses dining"],
  ["room floor", "uses living", "uses living floor timber"],
  ["column size", "size 300x300", "size 400x300"],
  ["stair dir", "dir up", "dir down"],
  ["stair width", "1000x3000 dir", "900x3000 dir"],
  ["stair rail", "dir up", "dir up rail left"],
  ["void rail", "size 1000x1000", "size 1000x1000 rail left"],
  ["outdoor kind", "id=g lawn", "id=g paving"],
  ["outdoor label", 'label "Lawn"', 'label "Yard"'],
  ["fence style", "picket", "panel"],
  ["roof overhang", "overhang 400", "overhang 600"],
  ["dim offset", "offset 1000", "offset 1400"],
  ["north", 'plan "P" {', 'plan "P" {\n  north down'],
  ["height", 'plan "P" {', 'plan "P" {\n  height 2700'],
  ["title", 'plan "P" {', 'plan "P" {\n  title { project "Q" }'],
  ["notes", 'plan "P" {', 'plan "P" {\n  notes "N"'],
  ["theme", 'plan "P" {', 'plan "P" {\n  theme mono'],
];
const c = await connect();
let silent = 0,
  bare = 0;
for (const [name, a, b] of E) {
  if (P.split(a).length !== 2) throw Error(`pattern ${name}`);
  const now = P.replace(a, () => b);
  const r = await c.call("impact", { source: now, against: P }),
    rows = r.changed ?? [];
  const [x, y] = await Promise.all([c.call("compile", { source: P }), c.call("compile", { source: now })]);
  const tag = r.error_kind
    ? "REFUSED"
    : !rows.length && !r.roofs
      ? "SILENT"
      : rows.every((q) => !q.detail || q.detail === "changed") && !r.roofs
        ? "NO DETAIL"
        : "told";
  if (tag === "SILENT") silent++;
  if (tag === "NO DETAIL") bare++;
  console.log(
    `${tag.padEnd(10)}${name.padEnd(18)}svg ${x.output === y.output ? "same" : "differs"}  ${rows
      .map((q) => `${q.id ?? q.name}: ${q.change} ${q.detail}`)
      .join("; ")
      .slice(0, 150)}${r.error_kind ? JSON.stringify(r.unresolved?.[0]?.diagnostics?.[0]?.message ?? r.error) : ""}`,
  );
}
const z = await c.call("impact", { source: P, against: P });
console.log("not_read:", JSON.stringify(z.coverage.elements.not_read), JSON.stringify(z.coverage.roofs));
console.log({ edits: E.length, silent, bare });
c.close();
