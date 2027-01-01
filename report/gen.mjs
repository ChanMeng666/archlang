// plan(seed) → {kind, src}. Every draw comes from the seed; the kind is seed % KINDS.length.
import { random } from "./measure.mjs";
export const KINDS = ["house", "turned", "arcs", "bays", "thickness", "faces", "overlap", "joints", "storeys", "stairs", "shapes", "derived", "wild", "wildarc", "placed", "site", "pitched", "voids", "remodel", "crowd", "arcmix", "setback", "nested", "roofs", "flights", "terraces"];
export function plan(seed) {
  const r = random(seed * 7919 + 54);
  const int = (a, b) => Math.floor(a + r() * (b - a + 1));
  const of = (x) => x[int(0, x.length - 1)];
  const yes = (p) => r() < p;
  const kind = KINDS[seed % KINDS.length];
  const o = [];
  const H = of([2400, 2700, 2850, 3000, 3300]);
  const T = () => of([100, 150, 200, 240, 300, 365, 450]);
  const P = () => of([75, 100, 115, 150, 200]);
  const win = (id, on, at, w) => o.push(`window id=${id} on ${on} at ${at} width ${w ?? of([600, 900, 1200])} sill ${int(0, 11) * 100} head ${int(15, 23) * 100}`);
  const door = (id, on, at, w, k = "") => o.push(`door id=${id} ${k ? `${k} ` : ""}on ${on} at ${at} width ${w ?? of([800, 900, 1000])}${yes(0.5) ? ` head ${int(19, 23) * 100}` : ""}`);
  const box = (x0, y0, x1, y1) => `(${x0},${y0}) (${x1},${y0}) (${x1},${y1}) (${x0},${y1})`;
  const [W, D] = [int(50, 90) * 100, int(40, 70) * 100];
  if (kind === "house") {
    o.push(`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`);
    const m = int(20, W / 100 - 20) * 100, k = int(18, D / 100 - 18) * 100;
    o.push(`wall id=p partition thickness ${P()} { (${m},0) (${m},${D}) }`, `wall id=q partition thickness ${P()}${yes(0.3) ? ` height ${int(9, 20) * 100}` : ""} { (${m},${k}) (${W},${k}) }`);
    o.push(`room id=a at (0,0) size ${m}x${D}`, `room id=b at (${m},0) size ${W - m}x${k}`, `room id=c at (${m},${k}) size ${W - m}x${D - k}`);
    door("d1", "p", int(6, k / 100 - 6) * 100, 800, of(["", "sliding", "double", "pocket", "barn", "bifold", "glazed_sliding"]));
    door("d2", "s", int(7, m / 100 - 7) * 100, 800);
    win("w1", "s", W + int(9, k / 100 - 7) * 100, 800);
    o.push(`opening id=o on p at ${k + int(7, (D - k) / 100 - 6) * 100} width 700${yes(0.5) ? " head 2200" : ""}`);
    if (yes(0.6)) o.push(`furniture bed in a anchor bottom-left flush size ${of([900, 1400])}x2000`, `furniture wardrobe against wall p offset ${k} side ${of(["left", "right"])} size 1000x600`);
    if (yes(0.5)) o.push(`column id=col at (${m + 300},300) size ${int(2, 5) * 100}x${int(2, 5) * 100}`);
    if (yes(0.5)) o.push(`roof overhang ${int(1, 6) * 100}`);
  } else if (kind === "turned") {
    const t = (of([0.3, 3, 12, 30, 45, 61, 88.5]) * Math.PI) / 180;
    const p = (x, y) => `(${Math.round(x * Math.cos(t) - y * Math.sin(t))},${Math.round(x * Math.sin(t) + y * Math.cos(t))})`;
    const m = int(20, W / 100 - 20) * 100;
    o.push(`wall id=s exterior thickness ${T()} { ${p(0, 0)} ${p(W, 0)} ${p(W, D)} ${p(0, D)} close }`, `wall id=p partition thickness ${P()} { ${p(m, 0)} ${p(m, D)} }`);
    o.push(`room id=a polygon ${p(0, 0)} ${p(m, 0)} ${p(m, D)} ${p(0, D)}`, `room id=b polygon ${p(m, 0)} ${p(W, 0)} ${p(W, D)} ${p(m, D)}`);
    door("d1", "p", Math.round(D / 2)); win("w1", "s", 1000); win("w2", "s", Math.round(W + D / 2));
    const s = int(-30, 30) * 50;
    o.push(`wall id=x partition thickness ${P()} { ${p(0, D / 2 + s)} ${p(m, D / 2 - s / 2)} }`);
  } else if (kind === "arcs") {
    const R = int(Math.ceil(D / 200), 90) * 100 + 50, cw = of(["cw", "ccw"]);
    const t = T();
    o.push(`wall id=s exterior thickness ${t} { (${W},${D}) (0,${D}) (0,0) (${W},0) }`, `wall id=c exterior thickness ${yes(0.5) ? t : T()} { (${W},0) arc (${W},${D}) radius ${R} ${cw} }`);
    o.push(`room id=a polygon (0,0) (${W},0) arc (${W},${D}) radius ${R} ${cw} (0,${D})`);
    win("w1", "c", "center", of([600, 1200, 1800])); win("w2", "s", 1200); door("d1", "s", W + Math.round(D / 2));
    if (yes(0.5)) door("d2", "c", 900, 800);
    const r2 = int(12, 18) * 100;
    o.push(`wall id=q partition thickness ${P()} { (0,${r2}) arc (${r2},0) radius ${r2} ${of(["cw", "ccw"])} }`);
    if (yes(0.6)) o.push(`opening id=o on q at center width ${of([700, 900])}`);
  } else if (kind === "bays") {
    const n = int(5, 12) * 100, x = int(n / 100 + 8, W / 100 - n / 100 - 8) * 100, t = T();
    o.push(`wall id=s exterior thickness ${t} { (${x + n},0) (${W},0) (${W},${D}) (0,${D}) (0,0) (${x - n},0) }`);
    o.push(`wall id=c exterior thickness ${yes(0.5) ? t : P()} { (${x - n},0) arc (${x + n},0) radius ${n} ${of(["cw", "cw", "ccw"])} }`);
    o.push(`room id=a at (0,0) size ${W}x${D}`);
    win("w1", "c", "center", Math.round(n * of([0.8, 1.3]))); door("d1", "s", 1500 > W - x - n ? W - x - n + 1000 : W - x - n + 1200);
    if (yes(0.5)) win("w2", "c", "20%", 300);
  } else if (kind === "thickness") {
    const ts = [T(), T(), T(), T(), T()];
    const m = int(20, W / 100 - 20) * 100;
    o.push(`wall id=n1 exterior thickness ${ts[0]} { (0,0) (${m},0) }`, `wall id=n2 exterior thickness ${ts[1]} { (${m},0) (${W},0) }`, `wall id=e exterior thickness ${ts[2]} { (${W},0) (${W},${D}) }`, `wall id=f exterior thickness ${ts[3]} { (${W},${D}) (0,${D}) }`, `wall id=g exterior thickness ${ts[4]} { (0,${D}) (0,0) }`);
    if (yes(0.6)) o.push(`wall id=p partition thickness ${P()} { (${m + of([0, 0, 50, -150])},0) (${m},${D}) }`);
    o.push(`room id=a at (0,0) size ${W}x${D}`);
    win("w1", "n1", Math.round(m / 2)); win("w2", "n2", Math.round((W - m) / 2)); door("d1", "f", Math.round(W / 4)); win("w3", "e", "center");
  } else if (kind === "faces") {
    const f = () => (yes(0.75) ? ` face ${of(["left", "right"])}` : "");
    o.push(`wall id=n exterior thickness ${T()}${f()} { (0,0) (${W},0) }`, `wall id=e exterior thickness ${T()}${f()} { (${W},0) (${W},${D}) }`, `wall id=f exterior thickness ${T()}${f()} { (${W},${D}) (0,${D}) }`, `wall id=g exterior thickness ${T()}${f()} { (0,${D}) (0,0) }`);
    const m = int(20, W / 100 - 20) * 100;
    o.push(`wall id=p partition thickness ${P()}${f()} { (${m},0) (${m},${D}) }`);
    o.push(`room id=a at (0,0) size ${m}x${D}`, `room id=b at (${m},0) size ${W - m}x${D}`);
    win("w1", "n", 1000); win("w2", "e", "center"); door("d1", "f", 1000); door("d2", "p", "center");
  } else if (kind === "overlap") {
    o.push(`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `room id=a at (0,0) size ${W}x${D}`);
    const y = int(15, D / 100 - 15) * 100, x1 = int(20, W / 100 - 15) * 100, off = of([0, 0, 20, 50, 75, 100]);
    o.push(`wall id=p partition thickness ${P()} { (0,${y}) (${x1 + int(1, 12) * 100},${y}) }`, `wall id=q partition thickness ${P()}${yes(0.4) ? ` height ${int(23, 24) * 100}` : ""} { (${x1},${y + off}) (${W},${y + off}) }`);
    const z = int(8, 20) * 100;
    o.push(`wall id=u partition thickness ${P()} { (${z},0) (${z},${D}) }`, `wall id=v partition thickness ${P()} { (${z + of([0, 30, 60])},${int(3, 9) * 100}) (${z + of([0, 30, 60])},${y - 300}) }`);
    door("d1", "p", x1 - 500, 800); win("w1", "s", 3000); door("d2", "q", W - x1 - 600, 800);
  } else if (kind === "joints") {
    o.push(`room id=a at (0,0) size ${W}x${D}`);
    const c = [int(20, 40) * 100, int(20, 35) * 100];
    const n = int(3, 6);
    let a = r() * 6.28;
    for (let i = 0; i < n; i++) { a += (6.28 / n) * (0.35 + r()); const L = int(14, 40) * 100; o.push(`wall id=j${i} ${i % 2 ? "partition" : "exterior"} thickness ${i % 2 ? P() : T()}${yes(0.25) ? ` height ${int(9, 22) * 100}` : ""} { (${c}) (${Math.round(c[0] + L * Math.cos(a))},${Math.round(c[1] + L * Math.sin(a))}) }`); }
    const q = [int(50, 90) * 100, 0];
    o.push(`wall id=z exterior thickness ${T()} { (${q}) (${q[0] + int(-20, 20) * 100},${int(10, 20) * 100}) (${q[0] + int(-9, 9) * 100},${int(30, 45) * 100}) (${q[0] + int(5, 30) * 100},${int(20, 40) * 100})${yes(0.3) ? " close" : ""} }`);
    win("w1", "z", 700, 500);
  } else if (kind === "shapes") {
    const t = T(), a = int(20, W / 100 - 15) * 100, b = int(18, D / 100 - 15) * 100, R = int(12, 22) * 100;
    const L = `(0,0) (${W},0) (${W},${b}) (${a},${b}) (${a},${D}) (0,${D})`;
    o.push(`wall id=s exterior thickness ${t} { ${L} close }`, `room id=a polygon ${L}`);
    o.push(`wall id=c exterior thickness ${P()} { (${-R - 600},${2 * R}) arc (${-R - 600},0) radius ${R} arc (${-R - 600},${2 * R}) radius ${R} }`, `room id=rd circle at (${-R - 600},${R}) radius ${R}`);
    win("w1", "c", "25%", 700); door("d1", "c", "75%", 800); win("w2", "s", 1100); door("d2", "s", W + Math.round(b / 2));
    o.push(`void id=v1 at (${int(4, 9) * 100},${int(4, 9) * 100}) size ${int(6, 12) * 100}x${int(6, 10) * 100}`);
    if (yes(0.5)) o.push(`void id=v2 at (${-R - 900},${R - 300}) size 700x600`);
    if (yes(0.5)) o.push(`roof polygon ${L}`);
  } else if (kind === "derived") {
    const a = int(25, 45) * 100, b = int(12, 22) * 100, c = int(25, 45) * 100, h = int(30, 45) * 100, k = int(25, 40) * 100;
    o.push(`room id=a at (0,0) size ${a}x${h}`, `room id=b at (${a},0) size ${b}x${h + k}`, `room id=c at (${a + b},0) size ${c}x${h + k}`, `room id=d at (0,${h}) size ${a}x${k}`);
    o.push(`walls from rooms exterior ${T()} partition ${P()} {${yes(0.5) ? ` open between a and b${yes(0.5) ? ` width ${of([900, 1500])}` : ""}` : ""}${yes(0.5) ? `\n between c and b thickness ${of([150, 200, 240, 300])}` : ""} }`);
    o.push("door id=d1 between b and c at center width 900", "door id=d2 on b.top at center width 800", `window id=w1 on a.left width 1200 sill ${int(0, 9) * 100}`, "window id=w2 on c.right width 1500", "door id=d3 between d and b at center width 800", `window id=w3 on c.top at corner c.right width 900`, `window id=w4 on c.right at corner c.top width 800`);
  }
  if (kind === "wild" || kind === "crowd") {
    o.push(`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `room id=a at (0,0) size ${W}x${D}`);
    const ws = [["s", 2 * (W + D)]];
    for (let i = 0; i < int(2, kind === "crowd" ? 7 : 4); i++) {
      const v = yes(0.5), g = () => int(0, (v ? D : W) / 100) * 100, c = int(5, (v ? W : D) / 100 - 5) * 100 + of([0, 0, 30, 75]);
      let [a, b] = [g(), g()];
      if (Math.abs(a - b) < 1000) [a, b] = [0, v ? D : W];
      const k = yes(0.25) ? int(-8, 8) * 50 : 0;
      o.push(`wall id=p${i} partition thickness ${yes(0.2) ? T() : P()}${yes(0.25) ? ` height ${int(22, 24) * 100}` : ""} { ${v ? `(${c},${a}) (${c + k},${b})` : `(${a},${c}) (${b},${c + k})`} }`);
      ws.push([`p${i}`, Math.abs(a - b)]);
    }
    for (let i = 0; i < int(3, 6); i++) { const [w, L] = of(ws), q = int(3, 9) * 100, at = Math.round(q / 2 + r() * (L - q)); of([() => o.push(`window id=o${i} on ${w} at ${at} width ${q} sill ${int(0, 11) * 100} head ${int(15, 22) * 100}`), () => o.push(`door id=o${i} on ${w} at ${at} width ${q} head ${int(18, 22) * 100}`), () => o.push(`opening id=o${i} on ${w} at ${at} width ${q}`)])(); }
    if (yes(0.5)) o.push(`column id=k at (${int(0, W / 100) * 100},${int(0, D / 100) * 100}) size 300x${int(2, 6) * 100}`);
  } else if (kind === "wildarc") {
    const R = int(15, 40) * 100, t = T(), t2 = P();
    o.push(`wall id=c exterior thickness ${t} { (0,0) arc (${2 * R},0) radius ${R} cw arc (0,0) radius ${R} cw }`, `room id=a circle at (${R},0) radius ${R}`);
    const g = (r() * 2 - 1) * R * 0.8, e = Math.sqrt(R * R - g * g);
    o.push(`wall id=p partition thickness ${t2} { (${Math.round(R + g)},${Math.round(-e)}) (${Math.round(R + g)},${Math.round(e)}) }`);
    const u = Math.round(R * of([0.5, 0.7]));
    o.push(`wall id=q partition thickness ${P()} { (${R - u},0) arc (${R + u},0) radius ${Math.round(u * of([1.02, 1.4, 3]))} ${of(["cw", "ccw"])}${yes(0.3) ? " major" : ""} }`);
    win("w1", "c", `${int(5, 45)}%`, int(4, 14) * 100); door("d1", "c", `${int(55, 95)}%`, int(7, 10) * 100); door("d2", "p", "center", 800); win("w2", "q", `${int(30, 70)}%`, int(3, 8) * 100);
  } else if (kind === "placed") {
    const h = int(24, 40) * 100, w = int(30, 45) * 100, t = T();
    const c = `component cell() {\n    wall id=s exterior thickness ${t} { ${box(0, 0, w, h)} close }\n    room id=a at (0,0) size ${w}x${h}\n    door id=d ${of(["", "hinged ", "double ", "sliding ", "barn ", "pocket ", "glazed_sliding "])}on s at ${int(8, w / 100 - 8) * 100} width 900${of(["", " open 0.4", " swing in", " swing out", " slide left", " slide right open 0.8", " hinge right"])}\n    window id=w on s at ${w + 1100} width 700 sill ${int(0, 9) * 100}\n    furniture ${of(["sofa", "wc", "basin", "bed", "wardrobe", "desk", "sofa_l"])} at (${int(2, 6) * 100},${int(2, 6) * 100}) size ${int(5, 12) * 100}x${int(5, 12) * 100} rotate ${of([0, 90, 180, 270])}\n    stair id=st at (${w - 1000},200) size 700x${h - 500} dir up\n  }`;
    o.push(c);
    for (let i = 0; i < 3; i++) o.push(`place cell() as c${i} at (${i * 9000},0) rotate ${of([0, 90, 180, 270])}${yes(0.5) ? ` mirror ${of(["x", "y"])}` : ""}`);
  } else if (kind === "site") {
    const g = -int(1, 9) * 100;
    o.push(`site { ground ${g} }`, `wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `room id=a at (0,0) size ${W}x${D}`);
    door("d1", "s", 1500); win("w1", "s", W + 1200, 800);
    o.push(`outdoor id=dk deck at (0,${D + 150}) size ${int(20, 40) * 100}x2000`, `outdoor id=lw lawn at (${W + 300},0) size 4000x${D}`, `outdoor id=pv paving at (0,-2600) size ${W}x2300`);
    o.push(`fence id=f ${of(["picket", "panel", "post"])} { (${W + 4300},0) (${W + 4300},${D}) (${W + 300},${D}) }`, `wall id=g garden thickness ${P()} height ${int(8, 20) * 100} { (-3000,-3000) (${W},-3000) }`);
    if (yes(0.5)) o.push(`furniture tree at (${W + 1000},1000) size 1500x1500`);
  } else if (kind === "pitched") {
    const e = int(20, 24) * 100, pt = of([12, 20, 30, 38, 45]), ov = int(2, 6) * 100;
    o.push(`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `room id=a at (0,0) size ${W}x${D}`);
    o.push(`roof overhang ${ov}${yes(0.5) ? ` verge ${int(1, 5) * 100}` : ""} ${of(["ridge x", "ridge y", "rise up", "rise left"])} pitch ${pt} eaves ${e}`);
    o.push(`window id=w1 on s at 1500 width 900 sill 900 head 1700`, `door id=d1 on s at ${W + 1500} width 900 head 1800`);
    if (yes(0.5)) o.push(`wall id=p partition thickness ${P()} { (${int(20, W / 100 - 15) * 100},0) (${int(20, W / 100 - 15) * 100},${D}) }`);
  } else if (kind === "voids") {
    const a = int(25, W / 100 - 20) * 100, b = int(20, D / 100 - 15) * 100, L = `(0,0) (${W},0) (${W},${b}) (${a},${b}) (${a},${D}) (0,${D})`;
    o.push(`wall id=s exterior thickness ${T()} { ${yes(0.5) ? box(0, 0, W, D) : L} close }`, `room id=a polygon ${L}`);
    for (let i = 0; i < int(1, 4); i++) { const [x, y, w, h] = [int(0, a / 100) * 100, int(0, b / 100) * 100, int(4, 15) * 100, int(4, 15) * 100]; if (i === 0) o.push(yes(0.5) ? `void id=v${i} at (${x},${y}) size ${w}x${h}` : `void id=v${i} polygon (${x},${y}) (${x + w},${y}) (${x + w},${y + 200}) (${x + 200},${y + 200}) (${x + 200},${y + h}) (${x},${y + h})`); }
    o.push(`wall id=p partition thickness 100 { (0,${int(8, b / 100) * 100}) (${a},${int(8, b / 100) * 100}) }`);
  } else if (kind === "remodel") {
    const m = int(15, W / 100 - 15) * 100;
    o.push(`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `room id=a at (0,0) size ${W}x${D}`, `wall id=x partition thickness ${T()} status demolish { (${m},0) ${yes(0.3) ? "arc " : ""}(${m},${D}) }`.replace(/arc (\(\S+\))/, `arc $1 radius ${D}`), `wall id=y partition thickness ${P()} status new { (0,${int(10, D / 100 - 10) * 100}) (${W},${int(10, D / 100 - 10) * 100}) }`);
    if (yes(0.5)) door("dx", "x", 1500, 800); door("d1", "y", int(6, W / 100 - 6) * 100, 800); win("w1", "s", int(6, W / 100 - 6) * 100, 800);
  }
  if (kind === "arcmix") {
    o.push(`room id=a at (0,0) size 4000x3000`);
    const n = int(3, 7), ids = [];
    let [x, y] = [0, 0];
    for (let i = 0; i < n; i++) {
      const [nx, ny] = [x + int(-30, 40) * 100, y + int(-20, 40) * 100];
      const L = Math.hypot(nx - x, ny - y);
      if (L < 900) continue;
      const arc = yes(0.55), R = Math.ceil(L / 2) + of([1, 50, 300, 2000, 9000]);
      o.push(`wall id=a${i} exterior thickness ${T()}${yes(0.15) ? " height 2350" : ""} { (${x},${y}) ${arc ? "arc " : ""}(${nx},${ny})${arc ? ` radius ${R} ${of(["cw", "ccw"])}` : ""} }`);
      if (yes(0.6)) { const q = int(4, 8) * 100, at = `${int(15, 85)}%`; yes(0.5) ? win(`w${i}`, `a${i}`, at, q) : o.push(`door id=w${i} on a${i} at ${at} width ${q}`); }
      if (yes(0.75)) [x, y] = [nx, ny];
    }
  } else if (kind === "nested") {
    const m = int(20, W / 100 - 20) * 100, h = int(12, D / 100 - 12) * 100;
    o.push(`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `wall id=i partition thickness ${P()} { (${m},0) (${m},${h})${yes(0.5) ? ` arc (${W},${h}) radius ${Math.ceil((W - m) / 2) + of([200, 900])}` : ` (${W},${h})`} }`);
    o.push("room id=a from walls at (400,400)", `room id=b from walls at (${W - 400},400)`);
    door("d1", "i", 900, 800); door("d2", "s", 900, 800);
    if (yes(0.5)) o.push(`room id=c circle at (${W + 4000},1500) radius ${int(10, 20) * 100}`);
    if (yes(0.5)) o.push("void id=v at (300,300) size 800x700");
  }
  if (kind === "flights") {
    const w = of([800, 900, 1000, 1200]), rs = () => (yes(0.5) ? ` risers ${int(2, 9)}` : ""), L = () => int(6, 24) * 100, rail = of(["", "", " rail none", " rail all"]);
    const a = L(), b = L(), c = L(), wi = of(["", "", ` winders ${int(2, 6)}`]), wi2 = of(["", ` winders ${int(2, 5)}`]);
    const end = yes(0.25);
    const ps = [`flight at (${w},0) size ${a}x${w}${rs()}`, `landing at (${w + a},0) size ${w}x${w}${wi}${end ? `${wi || " winders 3"} turn right`.replace(wi + wi, wi) : ""}`];
    if (!end) { ps.push(`flight at (${w + a},${w}) size ${w}x${b}${rs()}`); if (yes(0.6)) ps.push(`landing at (${w + a},${w + b}) size ${w}x${w}${wi2}`, `flight at (${w + a - c},${w + b}) size ${c}x${w}${rs()}`); }
    const body = (d) => `component st() { stair id=s dir ${d} width ${w}${rail} { ${ps.join(" ").replace(/winders (\\d) winders \\d/, "winders $1")} } }`;
    const pl = `rotate ${of([0, 90, 180, 270])}${yes(0.5) ? ` mirror ${of(["x", "y"])}` : ""}`;
    const shell = `wall id=s exterior thickness 200 { ${box(-6000, -6000, 6000, 6000)} close } room id=a at (-6000,-6000) size 12000x12000`;
    const hs = [of([2400, 2700, 3000]), of([2600, 3200]), 2800], skip = yes(0.3);
    return { kind, src: `plan "P${seed}" {\n  units mm\n  ${body("up")}\n  ${body("down").replace("st()", "sd()")}\n  level 0 height ${hs[0]} {\n    ${shell}\n    place st() as k at (0,0) ${pl}\n  }\n  level 1 height ${hs[1]} slab 250 {\n    ${shell}\n    ${skip ? "void id=v at (-4000,-4000) size 8000x8000" : `place sd() as k at (0,0) ${pl}`}\n  }\n${skip ? `  level 2 height 2800 {\n    ${shell}\n    place sd() as k at (0,0) ${pl}\n  }\n` : ""}}\n` };
  } else if (kind === "terraces") {
    const g = of([0, -150, -450, -900, 300]), H0 = of([2600, 3000]);
    const out = [`wall id=s exterior thickness ${T()} { ${box(0, 0, W, D)} close }`, `room id=a at (0,0) size ${W}x${D}`];
    const sides = [["bottom", 0, D + 200, 3000, 1800], ["top", 0, -2000, 3000, 1800], ["right", W + 200, 0, 1800, 3000], ["left", -2000, 0, 1800, 3000]];
    sides.forEach(([sd, x, y, w, h], i) => { if (yes(0.7)) out.push(`outdoor id=t${i} ${of(["deck", "patio", "paving", "gravel"])} at (${x},${y}) size ${w}x${h}${yes(0.6) ? ` steps down ${sd} risers ${int(2, 6)} going ${int(25, 40) * 10}${yes(0.5) ? ` drop ${int(3, 9) * 100}` : ""}` : ""}`); });
    out.push(`outdoor id=p lawn polygon (${W + 3000},0) (${W + 6000},500) (${W + 5000},3500) (${W + 3500},2500)`);
    const up = `level 1 height 2700 { wall id=s exterior thickness 200 { ${box(0, 0, W, D)} close } room id=a at (0,0) size ${W}x${D} door id=d on s at 1200 width 900 outdoor id=b balcony at (300,-1400) size 2500x1300${yes(0.5) ? " rail top left" : ""} }`;
    return { kind, src: `plan "P${seed}" {\n  units mm\n  ${g ? `site { ground ${g} }` : ""}\n  level 0 height ${H0} {\n    ${out.join("\n    ")}\n  }\n  ${up}\n}\n` };
  } else if (kind === "roofs") {
    const e = int(18, 26) * 100, pt = () => of([8, 15, 22.5, 30, 37, 45, 52]), ov = int(1, 7) * 100;
    const a = (of([0, 0, 0, 90]) + (yes(0.3) ? of([3, 20, 45, 71]) : 0)) * Math.PI / 180;
    const p = (x, y) => `(${Math.round(x * Math.cos(a) - y * Math.sin(a))},${Math.round(x * Math.sin(a) + y * Math.cos(a))})`;
    const q = (x0, y0, x1, y1) => `${p(x0, y0)} ${p(x1, y0)} ${p(x1, y1)} ${p(x0, y1)}`;
    o.push(`wall id=s exterior thickness ${T()} { ${q(0, 0, W, D)} close }`, `room id=a polygon ${q(0, 0, W, D)}`);
    if (yes(0.5)) o.push(`wall id=p partition thickness ${P()} { ${p(W / 2 - 500, 0)} ${p(W / 2 - 500, D)} }`);
    const f = int(0, 7);
    const flat = Math.abs(Math.sin(2 * a)) < 1e-9;
    if (f === 0 || !flat) o.push(`roof overhang ${ov} wall s edges ${of(["eave eave eave eave", "eave verge eave verge", "verge eave verge eave", "eave eave eave verge", "eave verge eave eave"])} pitch ${pt()} eaves ${e}`);
    else if (f === 1) { const r = of(["x", "y"]); o.push(`roof overhang ${ov} ridge ${r} pitch ${pt()} eaves ${e} ${r === "x" ? "up" : "left"} pitch ${pt()} eaves ${e + of([0, 200, 400])}`); }
    else if (f === 2) o.push(`roof overhang ${ov} verge ${int(1, 5) * 100} rise ${of(["up", "down", "left", "right"])} pitch ${pt()} eaves ${e}`);
    else if (f >= 6) { const x0 = int(4, 10) * 100, s2 = of(["up", "down"]); o.push(`roof overhang ${ov} ridge x pitch ${of([35, 40, 45])} eaves ${e} dormer ${s2} ${x0} ${x0 + int(8, 20) * 100} eaves ${e + int(4, 10) * 100} pitch ${of([3, 5, 10, 15])}${yes(0.4) ? ` dormer ${s2 === "up" ? "down" : "up"} ${W - 2200} ${W - 900} eaves ${e + int(4, 8) * 100} pitch 8` : ""}`); }
    else if (f === 3) o.push(`roof polygon ${q(-400, -300, W + 500, D + 200)} ridge ${of(["x", "y"])} pitch ${pt()} eaves ${e}`);
    else if (f === 4) o.push(`roof polygon ${q(-400, -300, W / 2, D + 200)} rise ${of(["up", "down", "left", "right"])} pitch ${pt()} eaves ${e}`, `roof polygon ${q(W / 2, -300, W + 400, D + 200)} ${of(["ridge x", "ridge y", "rise up"])} pitch ${pt()} eaves ${e}`);
    else o.push(`roof polygon ${q(200, 200, W - 200, D - 300)} eaves ${H + of([-400, -150, 0, 100])}`);
    o.push(`window id=w1 on s at 1500 width 900 sill 900 head ${of([1500, 1700, 2300])}`);
  }
  if (kind === "setback") {
    const lv = [], x = int(25, W / 100 - 20) * 100, h = of([2500, 2800, 3100]), sl = of([150, 200, 300]), t = T();
    for (let i = 0; i < 2; i++) {
      o.length = 0;
      const [x0, x1, d] = i ? [of([0, 0, -800, 600]), x + of([0, 30, 100, 500]), D - of([0, 0, 50, 900])] : [0, W, D];
      o.push(`wall id=s exterior thickness ${i && yes(0.4) ? T() : t} { ${box(x0, 0, x1, d)} close }`, `room id=a at (${x0},0) size ${x1 - x0}x${d}`);
      if (!i) o.push(`wall id=p partition thickness ${P()} { (${x},0) (${x},${D}) }`, `window id=w1 on s at ${x} width ${of([900, 1400])} sill 900 head ${h - sl + of([-300, -50, 0, 50])}`, `door id=d1 on p at ${int(8, D / 100 - 8) * 100} width 800 head ${h - sl + of([-300, 0, 30])}`, `opening id=o1 on p at 700 width 600`, `window id=w3 on s at ${W + 900} width 800 sill ${of([0, 1500])} head ${h - of([0, 100, 300])}`);
      else o.push(`window id=w1 on s at 1000 width 900 sill ${of([0, 600])}`);
      if (i && yes(0.5)) o.push(`outdoor id=t patio at (${x1 + 200},100) size ${Math.max(600, W - x1 - 300)}x${D - 200}`);
      lv.push(`level ${i} height ${h} slab ${sl} {\n    ${o.join("\n    ")}\n  }`);
    }
    return { kind, src: `plan "P${seed}" {\n  units mm\n  ${lv.join("\n  ")}\n}\n` };
  }
  if (kind === "storeys" || kind === "stairs") {
    const lv = [], n = int(2, 3), t = T(), sw = of([900, 1000, 1100]);
    const esc = kind === "stairs" && yes(0.2), shape = of(["straight", "flat", "L", "U", "winder"]);
    const S = of([0, 0, 1]) ;
    for (let i = 0; i < n; i++) {
      o.length = 0;
      const h = of([2500, 2700, 3000, 3400]), sl = of([150, 200, 300, 350]);
      const w2 = kind === "storeys" && i && yes(0.5) ? W - 1000 : W;
      o.push(`wall id=s exterior thickness ${kind === "storeys" && yes(0.4) ? T() : t} { ${box(0, 0, w2, D)} close }`, `room id=a at (0,0) size ${w2}x${D}`);
      o.push(`wall id=p partition thickness ${P()}${yes(0.25) ? ` height ${int(21, 23) * 100}` : ""} { (${w2 - 1600},0) (${w2 - 1600},${D}) }`);
      win("w1", "s", 900, 800); door("d1", "p", 1000, 800);
      if (kind === "storeys") { if (yes(0.5)) o.push(`window id=w2 on s at ${w2 + 1500} width 900 sill 900 head ${Math.min(h, h - sl + int(-4, 2) * 50)}`); if (i && yes(0.6)) o.push(`void id=v at (600,${D - 2200}) size 1200x1500 rail all`); }
      if (kind === "stairs" && esc) { o.push(`escalator id=e at (500,500) size 1000x3000 dir ${i ? "down" : "up"}`); if (i) o.push(`void id=ve at (500,500) size 1000x3000`); }
      else if (kind === "stairs" && i < 2) {
        const up = i ? "down" : "up";
        if (shape === "straight") o.push(`stair id=st at (500,500) size ${sw}x${int(26, 32) * 100} dir ${up}`);
        if (shape === "flat") o.push(`stair id=st at (500,500) size 3000x${sw} dir ${up}`);
        if (shape === "L" || shape === "winder") o.push(`stair id=st dir ${up} width ${sw} { flight at (500,${500 + sw}) size ${sw}x1600 landing at (500,500) size ${sw}x${sw}${shape === "winder" ? " winders 3" : ""} flight at (${500 + sw},500) size 1500x${sw} }`);
        if (shape === "U") o.push(`stair id=st dir ${up} width ${sw} { flight at (500,${500 + sw}) size ${sw}x1800 landing at (500,500) size ${2 * sw + 100}x${sw} flight at (${600 + sw},${500 + sw}) size ${sw}x1800 }`);
        if (i) o.push(shape === "flat" ? `void id=ve at (500,500) size 3000x${sw}` : shape === "straight" ? `void id=ve at (500,500) size ${sw}x2600` : shape === "U" ? `void id=ve at (500,500) size ${2 * sw + 100}x${sw + 1800}` : `void id=ve polygon (500,500) (${2000 + sw},500) (${2000 + sw},${500 + sw}) (${500 + sw},${500 + sw}) (${500 + sw},${2100 + sw}) (500,${2100 + sw})`);
      }
      lv.push(`level ${i - S} height ${h}${yes(0.6) ? ` slab ${sl}` : ""} {\n    ${o.join("\n    ")}\n  }`);
    }
    return { kind, src: `plan "P${seed}" {\n  units mm\n  ${yes(0.3) ? `site { ground -${int(1, 6) * 100} }\n  ` : ""}${lv.join("\n  ")}\n}\n` };
  }
  return { kind, src: `plan "P${seed}" {\n  units mm\n  height ${H}\n  ${o.join("\n  ")}\n}\n` };
}
