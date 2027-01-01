// Hand-written plans for hunt 49. node hand.mjs > hand.jsonl
const out = [];
const add = (id, body, edit) => out.push({ id: `hand-${id}`, group: "hand", src: `plan "P" {\n${body}\n}`, ...(edit ? { edit: `plan "P" {\n${edit}\n}` } : {}) });
// A house written by its inner faces: the north side is thick, then thin.
const house = (a, b, rest = "", face = "left") => `grid 0
wall id=a exterior thickness 720 face ${face} { (0,0) (${a},0) }
wall id=b exterior thickness 450 face ${face} { (${b},0) (9000,0) }
wall id=e exterior thickness 300 face ${face} { (9000,0) (9000,6000) }
wall id=s exterior thickness 300 face ${face} { (9000,6000) (0,6000) }
wall id=w exterior thickness 300 face ${face} { (0,6000) (0,0) }
room id=r at (100,100) size 8800x5800 uses living
${rest}`;
for (const f of ["left", "right"]) {
  add(`step-${f}`, house(5000, 5000, "", f), house(4640, 4640, "", f));
  for (const at of [4200, 4400, 4500, 4700, 5300, 5500, 5600, 5900]) add(`step-${f}-win-${at}`, house(5000, 5000, `window id=n on ${at < 5000 ? "a" : "b"} at ${at < 5000 ? at : at - 5000} width 900`, f));
  add(`step-${f}-part`, house(5000, 5000, "wall id=p partition thickness 100 { (5000,0) (5000,6000) }\ndoor on p at 3000 width 900", f));
  add(`step-${f}-part-near`, house(5000, 5000, "wall id=p partition thickness 100 { (5060,0) (5060,6000) }\ndoor on p at 3000 width 900", f));
  add(`step-${f}-demolished`, house(5000, 5000, "wall id=p partition thickness 100 status demolish { (5000,0) (5000,6000) }", f));
  for (const o of [4000, 4600, 5050, 5400]) add(`step-${f}-sofa-${o}`, house(5000, 5000, `furniture id=f sofa against wall ${o < 5000 ? "a" : "b"} offset ${o < 5000 ? o : o - 5000} side ${f === "left" ? "right" : "left"} size 1800x900`, f));
  add(`step-${f}-gapped`, house(4990, 5000, "", f));
  add(`step-${f}-overlap`, house(5100, 5000, "", f));
  add(`step-${f}-sheet`, house(5000, 5000, "paper A3\nscale 1:50\ndims auto", f));
}
add("three-steps", `grid 0
wall id=a exterior thickness 600 face left { (0,0) (3000,0) }
wall id=b exterior thickness 300 face left { (3000,0) (6000,0) }
wall id=c exterior thickness 600 face left { (6000,0) (9000,0) }
wall id=e exterior thickness 300 face left { (9000,0) (9000,5000) }
wall id=s exterior thickness 300 face left { (9000,5000) (0,5000) }
wall id=w exterior thickness 300 face left { (0,5000) (0,0) }
room id=r at (50,50) size 8900x4900
window on b at 1500 width 1800`);
// Light wells, atria, courtyards.
const court = (x) => `grid 50
room id=n at (0,0) size 10000x3000 uses living
room id=w below n align left size 3000x4000 uses bedroom
room id=yard right-of w size 4000x4000 uses hall
room id=e right-of yard size 3000x4000 uses kitchen
room id=s below w align left size 10000x3000 uses bedroom
walls from rooms exterior 300 partition 150
door between n and yard at center width 1200
door between w and yard at center width 900
door between n and w at center width 800
door between n and e at center width 900
door between yard and s at center width 900
door on n.top at center width 1000
${x}`;
add("court", court("window on w.left at center width 1500\nwindow on s.bottom at center width 2400\nwindow on e.right at center width 1200"));
add("court-well", court("window between w and yard at 3200 from start width 800"));
add("court-pool", court("furniture id=pool planter at (4500,4500) size 1500x1500 clear front 600"));
const level = (k, e, v, more = "") => `level ${k} height 3600 {
room id=hall at (0,0) size 14000x8000 uses hall
room id=shop right-of hall size 6000x8000 uses office
walls from rooms exterior 300 partition 150
door between hall and shop at center width 1800
${k ? "" : "door on hall.left at center width 1800"}
${e}
${v}
${more}
}`;
const esc = (d, y) => `escalator id=e${y} at (3000,${y}) size 9000x1200 dir ${d}`;
add("mall-two", `grid 0\n${level(0, esc("up", 2000), "")}\n${level(1, "", "")}`);
add("mall-pair", `grid 0\n${level(0, esc("up", 2000) + "\n" + esc("down", 4000), "")}\n${level(1, "", "void at (3000,2000) size 9000x3200")}`);
add("mall-stack", `grid 0\n${[0, 1, 2].map((k) => level(k, esc("up", 2000) + "\n" + esc("down", 4000), k ? "void at (3000,2000) size 9000x3200" : "")).join("\n")}`);
add("mall-stack-novoid", `grid 0\n${[0, 1, 2].map((k) => level(k, esc("up", 2000) + "\n" + esc("down", 4000), "")).join("\n")}`);
add("mall-half-void", `grid 0\n${[0, 1].map((k) => level(k, esc("up", 2000), k ? "void at (3000,2000) size 5000x1200" : "")).join("\n")}`);
add("mall-stairs", `grid 0\n${[0, 1].map((k) => level(k, `stair id=st at (3000,2000) size 4000x1200 dir ${k ? "down" : "up"}`, "")).join("\n")}`);
add("mall-only-down", `grid 0\n${[0, 1].map((k) => level(k, esc("down", 2000), k ? "void at (3000,2000) size 9000x1200" : "")).join("\n")}`);
// Curves: a round hall with a wing, bay windows, and ring walls.
add("round-hall", `grid 0
room id=c circle at (4000,4000) radius 3000 uses hall
wall id=ring exterior thickness 300 { (7000,4000) arc (1000,4000) radius 3000 cw arc (7000,4000) radius 3000 cw close }
opening at (4000,7000) width 1200`);
add("two-rounds", `grid 0
room id=a circle at (4000,4000) radius 3000
room id=b circle at (10000,4000) radius 3000
room id=c circle at (4000,4000) radius 1000`);
for (const g of [5990, 5999, 6001, 6010]) add(`two-rounds-${g}`, `grid 0\nroom id=a circle at (4000,4000) radius 3000\nroom id=b circle at (${4000 + g},4000) radius 3000`);
add("round-in-square", `grid 0\nroom id=a at (0,0) size 6000x6000\nroom id=b circle at (9000,3000) radius 3000\nroom id=c at (12000,0) size 2000x6000`);
add("bay", `grid 0
wall id=m exterior thickness 250 { (0,0) (3000,0) arc (6000,0) radius 1500 cw (9000,0) (9000,5000) (0,5000) close }
window at (4500,-1500) width 1500
window at (1500,0) width 1200
door on m at center width 900`);
for (const x of [2300, 2600, 2900]) add(`arc-end-${x}`, `grid 0\nwall id=m exterior thickness 200 { (0,0) (3000,0) arc (3000,4000) radius 2000 cw }\nopening id=o at (${x},0) width 900`);
// Polygons.
add("poly", `grid 0
room id=a polygon (0,0) (6000,0) (6000,3000) (3000,3000) (3000,6000) (0,6000) uses living
room id=b polygon (6000,3000) (6000,6000) (3000,6000) (3000,3000) uses bedroom
room id=c polygon (6000,0) (9000,1500) (9000,6000) (6000,6000) uses kitchen
walls from rooms exterior 200 partition 100
door between a and b at center width 800
door between a and c at center width 900
door on a.left at center width 1000`);
add("poly-point", `grid 0\nroom id=a at (0,0) size 3000x3000\nroom id=b at (3000,3000) size 3000x3000\nroom id=c polygon (6000,3000) (9000,0) (9000,6000)\nroom id=d at (3000,0) size 3000x3000`);
// Feet and inches.
add("imperial", `grid 0
room id=a at (0,0) size 20ft x 14ft uses living
room id=b right-of a size 12ft x 14ft uses bedroom
room id=c right-of b size 3ft x 4ft uses wc
walls from rooms exterior 6in partition 4in
door between a and b at center width 2ft8in
door between b and c at center width 2ft
door on a.left at center width 3ft
window on a.top at center width 5ft
furniture id=s stove at (1ft,1ft) size 2ft6in x 2ft1in clear front 3ft
furniture id=t dining_table at (1ft,5ft2in) size 4ft x 3ft`);
add("imperial-ends", `grid 0\nwall id=w exterior thickness 6in { (0,0) (20ft,0) }\ndoor id=d at (19ft6in,0) width 3ft\nwindow id=n at (21ft,0) width 2ft`);
add("imperial-face", `grid 0
wall id=a exterior thickness 2ft face left { (0,0) (16ft,0) }
wall id=b exterior thickness 1ft face left { (16ft,0) (30ft,0) }
wall id=e exterior thickness 1ft face left { (30ft,0) (30ft,20ft) }
wall id=s exterior thickness 1ft face left { (30ft,20ft) (0,20ft) }
wall id=w exterior thickness 1ft face left { (0,20ft) (0,0) }
room id=r at (1ft,1ft) size 28ft x 18ft`);
// Components repeated, edited.
const unit = (w, n) => `grid 0
component flat(w) {
room id=l at (0,0) size w x 5000 uses living
room id=b below l align left size w x 3500 uses bedroom
walls from rooms exterior 200 partition 100
door between l and b at center width 900
door on l.top at center width 1000
window on b.bottom at center width 1500
furniture id=s sofa at (300,3500) size 1800x900
furniture id=k bed at (w-2000,5600) size 1500x2000
}
${Array.from({ length: n }, (_, i) => `place flat(${w[i] ?? w[0]}) as u${i} at (${i * 9000},0)${i % 2 ? " mirror x" : ""}`).join("\n")}`;
add("flats", unit([5000], 3), unit([5200], 3));
add("flats-one", unit([5000, 5000, 5000], 3), unit([5000, 5400, 5000], 3));
add("flats-less", unit([5000], 3), unit([5000], 2));
// Renovation.
const reno = (s) => `grid 0
room id=a at (0,0) size 4000x4000 uses living
room id=b right-of a size 3000x4000 uses kitchen
room id=c below a align left size 7000x3000 uses hall
walls from rooms exterior 200 partition 100 { open between a and b }
wall id=z partition thickness 100 ${s} { (2000,0) (2000,4000) }
door between a and c at 2000 from start width 900
window on a.top at 2000 from start width 1200
door on c.bottom at center width 1000`;
for (const s of ["status demolish", "status new", ""]) add(`reno-${s || "plain"}`, reno(s));
for (const x of [3400, 3600, 3900]) add(`open-end-${x}`, reno("status demolish").replace("at 2000 from start width 900", `at ${x} from start width 900`).replace("wall id=z partition thickness 100 status demolish { (2000,0) (2000,4000) }", "wall id=z partition thickness 100 status demolish { (4000,4000) (7000,4000) }"));
// Clear spaces and areas at their limits.
for (const [w, d] of [[900, 1222], [900, 1223], [900, 1220], [1000, 1100]]) add(`wc-${w}x${d}`, `grid 0\nroom id=w at (0,0) size ${w}x${d} uses wc\nroom id=h right-of w size 3000x${d} uses hall\nwalls from rooms exterior 200 partition 100\ndoor between w and h at center width 700\ndoor on h.bottom at center width 900`);
console.log(out.map((r) => JSON.stringify({ ...r, exports: true })).join("\n"));
