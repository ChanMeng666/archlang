// One clause changed at a time: impact, diff and a lock on the written id must all see it.
import { cli, core, mcp, moved } from "./lib.mjs";
const BASE = `plan "P" {
  grid 10
  height 3000
  let W = 4000
  axes { x at 0, 4000, 9000 y at 0, 5000 }
  wall id=sh exterior thickness 200 material brick { (0,0) (9000,0) (9000,5000) (0,5000) close }
  wall id=mid partition thickness 100 { (4000,0) (4000,5000) }
  wall id=low partition thickness 100 height 1200 { (6000,3000) (8000,3000) }
  room id=a at (0,0) size W x 5000 label "Den" uses living floor timber
  room id=b at (4000,0) size 5000x5000 label "Nook" uses bedroom
  door id=d1 on mid at 1000 from start width 900 hinge left swing in
  door id=d2 garage at (2000,5000) width 2400 wall sh head 2200 lift standard
  door id=d3 pocket on mid at 3500 from start width 800 slide left open 0.5
  window id=w1 casement at (6500,0) width 1200 wall sh hinge left sill 900 head 2100
  opening id=o1 on low at center width 700 head 1100
  furniture id=f1 sofa in a centered size 2000x900 label "S" clear front 600
  furniture id=f2 bed at (4200,1000) size 1500x2000 rotate 0 in b
  furniture id=f3 wardrobe against wall sh segment 0 offset 7000 size 1200x600 in b
  furniture id=f4 desk in b anchor bottom-right inset 200 size 1200x600
  furniture id=f5 armchair at (1600,500) size 800x800 facing f1
  column id=c1 at (3000,300) size 300x300
  stair id=s1 at (8000,200) size 900x2600 dir up width 800 rail left
  elevator id=e1 at (100,3200) size 1000x1000
  void id=v1 at (7000,3500) size 600x600 rail all
  outdoor id=u1 deck at (9100,0) size 2000x2000 label "D" steps down right risers 2 going 300
  outdoor id=u2 balcony at (9100,2500) size 1500x2000 rail top
  fence id=n1 picket { (0,7000) (5000,7000) }
  roof polygon (-300,-300) (9300,-300) (9300,5300) (-300,5300) ridge x pitch 30 eaves 2800
  roof_window id=rw at (5000,1000) width 800 length 1200
  route id=rt ped (1000,6000) (1000,5100) label "R"
  show route ped
  dim (0,0)->(4000,0) offset 600 text "4000"
  section A (0,2500)->(9000,2500) look south
  keep fixed a.left at 0 soft
  zone east "East" { column id=c2 at (8500,4500) size 200x200 }
}`;
const M = `grid 10|grid 20
height 3000|height 3200
5000 }|5200 }
thickness 200 material|thickness 250 material
material brick|material concrete
wall id=mid partition|wall id=mid partition status existing
height 1200|height 1300
(6000,3000) (8000,3000)|(6000,3000) (8100,3000)
(6000,3000) (8000,3000)|(6000,3000) (8008,3000)
(6000,3000) (8000,3000)|(8000,3000) (6000,3000)
"Den" uses|"Dan" uses
uses living|uses dining
floor timber|floor tile
size W x 5000|size W x 4990
at 1000 from start width 900|at 1005 from start width 900
at 1000 from start width 900|at 1000 from start width 890
hinge left swing in|hinge right swing in
hinge left swing in|hinge left swing out
head 2200|head 2300
lift standard|lift vertical
garage at|at
slide left|slide right
open 0.5|open 0.7
head 2200 lift standard|head 2200
casement|fixed
window id=w1 casement|window id=w1 tilt_turn
wall sh hinge left sill|wall sh hinge right sill
sill 900|sill 800
head 2100|head 2050
width 700 head|width 710 head
head 1100|head 1150
sofa in a centered|sofa in a anchor top
label "S"|label "T"
front 600|front 650
front 600|sides 600
clear front 600|
rotate 0|rotate 180
size 1500x2000 rotate|size 1500x2010 rotate
bed at|sofa at
rotate 0 in b|rotate 0 mirror in b
offset 7000|offset 7020
inset 200|inset 220
inset 200|inset 200 flush
facing f1|facing f2
facing f1|rotate 90
(3000,300)|(3010,300)
300x300|300x310
dir up|dir down
width 800 rail|width 850 rail
rail left|rail right
rail left|
(100,3200)|(100,3210)
size 1000x1000|size 1000x1010
size 600x600|size 600x610
rail all|rail top
rail all|
deck at|patio at
size 2000x2000|size 2000x2010
label "D"|label "E"
risers 2|risers 3
going 300|going 350
steps down right|steps up right
steps down right|steps down bottom
rail top|rail bottom
picket|panel
(5000,7000)|(5010,7000)
ridge x|ridge y
pitch 30|pitch 35
eaves 2800|eaves 2700
width 800 length|width 850 length
length 1200|length 1250
(5000,1000) width|(5100,1000) width
route id=rt ped|route id=rt fire
(1000,6000)|(1100,6000)
label "R"|label "Q"
show route ped|
offset 600|offset 700
text "4000"|text "4001"
(0,2500)->(9000,2500)|(0,2600)->(9000,2600)
look south|look north
soft|hard
fixed a.left at 0|fixed a.left at 10
zone east "East"|zone west "East"
"East" {|"East" fill "#ffeecc" {
(8500,4500)|(8510,4500)`.split("\n").map((l) => l.split("|"));
const e0 = core.compile(BASE).diagnostics.filter((d) => d.severity === "error");
if (e0.length) { console.log(e0.map((d) => `${d.code} ${d.message} @${d.line}`)); process.exit(1); }
const draw = (s) => core.compile(s, { noCache: true }).svg;
const desc = (s) => JSON.stringify(core.describe(s));
let bad = 0;
for (const [x, y] of M) {
  if (BASE.split(x).length !== 2) { console.log("NOT UNIQUE", x, BASE.split(x).length - 1); continue; }
  const t = BASE.replace(x, () => y);
  const err = core.compile(t, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
  if (err.length) { console.log("SKIP", x, "->", y, err[0].code, err[0].message.slice(0, 120)); continue; }
  const line = BASE.split("\n").find((l) => l.includes(x));
  const id = /id=(\w+)/.exec(line)?.[1];
  const im = await mcp("impact", { source: t, against: BASE, ...(id ? { lock: [id] } : {}) });
  const row = im.changed?.filter((c) => c.id === id) ?? [];
  const seen = im.changed?.length ?? 0;
  const facts = moved(BASE, t).map((m) => `${m.k.split("/").slice(1).join("/")}:${m.change}`).join(" ");
  const svg = draw(t) !== draw(BASE), d = desc(t) !== desc(BASE);
  const silent = !seen && !im.roofs && (svg || d);
  const rowless = id && !row.length && !im.roofs?.length;
  const passed = id && im.lock?.ok;
  if (silent || rowless || passed) { bad++; console.log(`${x} -> ${y} [${id}] rows=${seen} idrow=${row.map((r) => r.detail)} lock.ok=${im.lock?.ok} svg=${svg} describe=${d} facts=${facts} ${JSON.stringify(im.lock?.refused ?? "")}`); }
}
console.error(JSON.stringify({ mutations: M.length, bad }));
void cli;
process.exit(0);
