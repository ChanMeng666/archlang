// Seeded plans, each with written ids, a `let` or two, and mixed ways of placing things.
const USES = ["living", "bedroom", "kitchen", "bath", "hall", "office", "dining", "storage"];
const FURN = { living: ["sofa", "table"], bedroom: ["bed", "wardrobe", "desk"], kitchen: ["table", "fridge"], bath: ["toilet", "basin"], hall: ["bookshelf"], office: ["desk", "bookshelf"], dining: ["dining_table"], storage: ["bookshelf"] };
const SIZE = { sofa: "2000x900", table: "1200x800", bed: "1500x2000", wardrobe: "1200x600", desk: "1200x600", fridge: "700x700", toilet: "400x700", basin: "600x450", bookshelf: "900x300", dining_table: "1600x900" };
const NAMES = ["a", "b", "c", "d", "e", "f"];
export function plan(r, shape = r.pick(["row", "row", "explicit", "levels", "place", "loop", "ell"])) {
  const L = [];
  const comment = () => (r.chance(0.2) ? `  # ${r.pick(["keep this", "保留", "W stays 4000", 'say "b"'])}` : "");
  const add = (s, pad = "  ") => L.push(pad + s + (s.endsWith("{") || s === "}" ? "" : comment()));
  const w = [0, 1, 2, 3].map(() => 2400 + 100 * r.int(0, 26));
  const h = 3000 + 100 * r.int(0, 15);
  if (r.chance(0.4)) add(`grid ${r.pick([10, 50, 100])}`);
  if (r.chance(0.2)) add("paper A3");
  if (r.chance(0.2)) add("dims auto all");
  const lab = (id, u) => (r.chance(0.75) ? ` label "${r.pick([u, id, `${u} ${id}`, "房间", u.toUpperCase()])}"` : "") + (r.chance(0.8) ? ` uses ${u}` : "");
  let fid = 0;
  const furn = (room, u, pad = "  ") => {
    const f = r.pick(FURN[u]);
    const how = r.pick([`in ${room} anchor ${r.pick(["top-left", "top-right", "bottom-left", "bottom-right", "left", "right"])}${r.chance(0.5) ? " flush" : ""}`, `in ${room} centered`, `against ${room}.${r.pick(["top", "bottom", "left", "right"])}`]);
    add(`furniture ${r.chance(0.6) ? `id=fu${++fid} ` : ""}${f} ${how}${r.chance(0.7) || how.startsWith("against") ? ` size ${SIZE[f]}` : ` size ${SIZE[f]}`}`, pad);
  };
  const storey = (pad, names, useLet, yLet) => {
    const k = names.length;
    const us = names.map((_, i) => (i === 0 ? "living" : r.pick(USES)));
    let x = 0;
    names.forEach((n, i) => {
      const width = i === 0 && useLet ? "W" : useLet && i === 1 && r.chance(0.3) ? "W / 2 + 1000" : String(w[i]);
      const H = yLet ? "H" : String(h);
      const sz = /^\d+$/.test(width + H) ? `${width}x${H}` : `${width} x ${H}`;
      const at = i === 0 ? "at (0,0)" : useLet || r.chance(0.6) ? `right-of ${names[i - 1]}` : `at (${x},0)`;
      add(`room id=${n} ${at} size ${sz}${lab(n, us[i])}`, pad);
      x += w[i];
    });
    add(`walls from rooms exterior ${r.pick([200, 250])} partition ${r.pick([100, 120])}`, pad);
    add(`door id=front on a.${r.pick(["bottom", "left"])} at ${r.pick(["center", "900 from start", "1200 from start", "1200 from end"])} width 900${r.chance(0.3) ? " swing into a" : ""}`, pad);
    for (let i = 1; i < k; i++) {
      if (r.chance(0.85)) add(`door ${r.chance(0.7) ? `id=d${i} ` : ""}${r.chance(0.2) ? "sliding " : ""}between ${names[i - 1]} and ${names[i]} at ${r.pick(["center", "900 from start", "1000 from start", "1100 from end"])} width ${r.pick([700, 800, 900])}`, pad);
    }
    names.forEach((n, i) => {
      if (r.chance(0.7)) add(`window ${r.chance(0.6) ? `id=w_${n} ` : ""}on ${n}.top${r.pick([" at center", "", " at 1300 from end", " at 1200 from start"])} width ${r.pick([900, 1200, 1500])}`, pad);
      if (r.chance(0.7)) furn(n, us[i], pad);
      if (r.chance(0.2)) furn(n, us[i], pad);
    });
  };
  const names = NAMES.slice(0, r.int(2, 4));
  if (shape === "row" || shape === "loop") {
    const useLet = r.chance(0.7), yLet = r.chance(0.4);
    if (useLet) add(`let W = ${w[0]}`);
    if (yLet) add(`let H = ${h}`);
    storey("  ", names, useLet, yLet);
    if (shape === "loop") {
      add("for i in 0..3 {");
      add(`  column at (${400} + i * 900, ${h + 1500}) size 300x300`);
      add("}");
    }
    if (r.chance(0.3)) add(`keep fixed ${names[0]}.${r.pick(["left", "right"])} at ${r.pick([0, w[0]])}${r.chance(0.5) ? " soft" : ""}`);
    if (r.chance(0.3)) add(`column id=c1 at (${w[0] - 400},${h - 400}) size 300x300`);
  } else if (shape === "ell") {
    add(`let W = ${w[0]}`);
    add(`room id=a polygon (0,0) (W,0) (W,${h}) (${w[0] + w[1]},${h}) (${w[0] + w[1]},${h + 2500}) (0,${h + 2500}) label "hall" uses hall`);
    add(`room id=b at (W,0) size ${w[1]}x${h} label "b" uses bedroom`);
    add("walls from rooms exterior 200 partition 100");
    add("door id=front on a.bottom at center width 900");
    add(`door id=d1 between a and b at 1000 from ${r.pick(["b.left", "b.right", "b.bottom"])} width 800`);
    add("window id=w_b on b.top width 1200");
    furn("b", "bedroom");
  } else if (shape === "explicit") {
    const W = w[0] + w[1];
    add(`let W = ${w[0]}`);
    add(`wall id=shell exterior thickness 200 { (0,0) (${W},0) (${W},${h}) (0,${h}) close }`);
    add(`wall id=mid partition thickness 100 { (W,0) (W,${h}) }`);
    add(`room id=a at (0,0) size W x ${h}${lab("a", "living")}`);
    add(`room id=b at (W,0) size ${w[1]}x${h}${lab("b", "bedroom")}`);
    add(`door id=front on shell at ${r.pick(["(900," + h + ")", "1200"])} width 900`.replace("on shell at (", "at ("));
    add(`door id=d1 on mid at ${r.pick(["center", "50%", "1000", "1000 from end"])} width 800${r.pick([" swing into b", " hinge right", ""])}`);
    add(`window id=w_b at (${W},${1500}) width 1200 wall shell`);
    furn("a", "living");
    add(`furniture id=bed bed at (${w[0] + r.pick([0, 50, 300])},${r.pick([0, 100, 400])}) size 1500x2000`);
    if (r.chance(0.4)) add(`furniture id=sofa sofa against wall shell segment 3 in a size 2000x900`);
  } else if (shape === "levels") {
    const useLet = r.chance(0.6);
    if (useLet) add(`let W = ${w[0]}`);
    for (const lv of [0, 1]) {
      add(`level ${lv} {`);
      storey("    ", names, useLet, false);
      add(`stair id=s1 at (300,${h - 2900}) size 900x2600 dir ${lv ? "down" : "up"}`, "    ");
      add("}");
    }
  } else if (shape === "place") {
    add(`let W = ${w[0]}`);
    add("component cell(width) {");
    add(`  room id=r at (0,0) size width x ${h} label "cell" uses bedroom`);
    add(`  furniture id=bed bed in r anchor ${r.pick(["top-left", "bottom-right"])} size 1500x2000`);
    add("}");
    const rot = r.pick(["", "", " mirror x", " mirror y"]);
    add(`place cell(W) as p at (0,0)`);
    add(`place cell(${w[1]}) as q at (W${rot === " mirror x" ? ` + ${w[1]}` : ""},${rot === " mirror y" ? h : 0})${rot}`);
    add("wall id=sh exterior thickness 200 { (0,0) (W + " + w[1] + ",0) (W + " + w[1] + "," + h + ") (0," + h + ") close }");
    add("wall id=md partition thickness 100 { (W,0) (W," + h + ") }");
    add("door id=front at (1200," + h + ") width 900 wall sh");
    add("door id=d1 on md at center width 800");
    add("window id=w_q at (W + 1300,0) width 1200 wall sh");
  }
  const nl = r.chance(0.15) ? "\r\n" : "\n";
  return `plan "P" {${nl}${L.join(nl)}${nl}}${r.chance(0.9) ? nl : ""}`;
}
