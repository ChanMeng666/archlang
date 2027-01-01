// Seeded random plans (seed 58000 + i) with facts worked out here, from the numbers written, never from the compiler.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const NAMES = ["Hall", "厨房", "主卧室", "Kjøkken", "Żółć", "Café", "Cafe\u0301", "Ванная", "Δωμάτιο", "リビング", "거실", "Phòng ngủ", "Bath 50%%d", "A^J B", "\\\\P x", "<>", "a & b <c>", "Tiếng Việt", "😀 Den", "室Č 12", "½ ³ ±", "Wohn-/Eßzimmer", "‘q’ “d” – —", "ﬁle"];
const MATS = ["poche", "concrete", "brick", "insulation", "tile", "none"];
const FURN = [["sofa", 2000, 900], ["bed", 1500, 2000], ["table", 1200, 800], ["toilet", 400, 700], ["bath", 1700, 750], ["sink", 600, 500], ["desk", 1400, 700]];
export function randomPlan(i) {
  const r = rng(58000 + i), int = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = (a) => a[int(0, a.length - 1)], chance = (p) => r() < p;
  const frac = chance(0.25), q = (v) => (frac ? v + pick([0, 0.5, 0.25, 0.005, 0.333]) : v);
  const nx = int(1, 3), ny = int(1, 2), ox = chance(0.5) ? 0 : int(-9000, 9000) + (frac ? 0.5 : 0), oy = chance(0.5) ? 0 : int(-9000, 9000);
  const ws = Array.from({ length: nx }, () => q(int(28, 60) * 100)), hs = Array.from({ length: ny }, () => q(int(28, 50) * 100));
  const ext = pick([150, 200, 240, 300, 365]), par = pick([80, 100, 120, 150]);
  const X = [ox], Y = [oy]; for (const w of ws) X.push(X.at(-1) + w); for (const h of hs) Y.push(Y.at(-1) + h);
  const L = [`plan "Random ${i}" {`, "  units mm"], truth = { dims: [], doors: [], windows: [], texts: [], ext };
  const paper = chance(0.8) ? pick(["A4", "A3", "A2", "A1", "A0"]) : null, scale = paper && chance(0.6) ? pick([20, 25, 50, 75, 100, 150, 200, 500]) : null, portrait = chance(0.5);
  if (paper) L.push(`  paper ${paper} ${portrait ? "portrait" : "landscape"}`); if (scale) L.push(`  scale 1:${scale}`);
  Object.assign(truth, { paper, scale, portrait });
  const mode = pick(["all", "rooms", "overall", "walls", null]); if (mode) L.push(`  dims auto ${mode}`);
  if (chance(0.3)) L.push(`  north ${pick(["up", "left", "30", "200"])}`);
  if (chance(0.4)) L.push("  schedule rooms"); if (chance(0.3)) L.push("  schedule openings"); if (chance(0.3)) L.push("  legend");
  if (chance(0.3)) L.push(`  axes { x at ${X.join(", ")} y at ${Y.join(", ")} }`);
  if (chance(0.2)) L.push(`  notes "All sizes in mm – 单位毫米" "Żółć ½"`);
  if (chance(0.15)) L.push(`  theme ${pick(["blueprint", "mono", "dark", "presentation", "rendered"])}`);
  if (chance(0.1)) L.push('  sheet text { decimal "," }'), (truth.comma = true);
  const shell = pick(["rooms", "walls"]), mat = pick(MATS);
  const rooms = [];
  for (let b = 0; b < ny; b++) for (let a = 0; a < nx; a++) { const id = `r${a}${b}`, label = pick(NAMES); rooms.push({ id, a, b }); truth.texts.push(label);
    L.push(`  room id=${id} at (${X[a]},${Y[b]}) size ${ws[a]}x${hs[b]} label ${JSON.stringify(label)}${chance(0.2) ? ` floor ${pick(["tile", "timber", "paving", "boards 140x1800", "deck"])}` : ""}`); }
  if (shell === "rooms") L.push(`  walls from rooms exterior ${ext} partition ${par}`);
  else { L.push(`  wall id=ex exterior thickness ${ext} material ${mat}${chance(0.3) ? ` angle ${int(0, 90)}` : ""} { (${X[0]},${Y[0]}) (${X[nx]},${Y[0]}) (${X[nx]},${Y[ny]}) (${X[0]},${Y[ny]}) close }`);
    for (let a = 1; a < nx; a++) L.push(`  wall partition thickness ${par} { (${X[a]},${Y[0]}) (${X[a]},${Y[ny]}) }`);
    for (let b = 1; b < ny; b++) L.push(`  wall partition thickness ${par} { (${X[0]},${Y[b]}) (${X[nx]},${Y[b]}) }`); }
  for (let a = 0; a < nx; a++) if (chance(0.7)) { const w = q(int(7, 12) * 100), c = X[a] + ws[a] / 2, k = pick(["", "", "double ", "sliding ", "bifold ", "pocket "]); truth.doors.push({ k: k.trim() || "hinged", w, x: c, y: Y[ny], t: ext });
    L.push(`  door ${k}on r${a}${ny - 1}.bottom at center width ${w}${k === "" ? ` hinge ${pick(["left", "right"])} swing ${pick(["in", "out"])}` : ""}`); }
  for (let a = 0; a < nx; a++) if (chance(0.7)) { const w = q(int(6, 20) * 100); truth.windows.push({ w, x: X[a] + ws[a] / 2, y: Y[0], t: ext }); L.push(`  window ${pick(["", "fixed ", "casement ", "sliding "])}on r${a}0.top width ${w}`); }
  for (let k = int(0, 2); k--; ) { const m = pick(rooms), [n, w, h] = pick(FURN); L.push(`  furniture ${n} at (${X[m.a] + 300},${Y[m.b] + 300}) size ${w}x${h} rotate ${pick([0, 90, 180, 270])}`); }
  // Hand-written dimensions on any slope: the length is worked out here.
  for (let k = int(1, 4); k--; ) { const a = [q(X[0] + int(-20, 60) * 50), q(Y[0] + int(-20, 60) * 50)], d = pick([[3, 4], [1, 0], [0, 1], [-1, 0], [0, -1], [5, -12], [1, 1], [-7, 2]]), s = int(50, 400); const b = [a[0] + d[0] * s, a[1] + d[1] * s], off = pick([0, 300, -450, 125.5]), t = chance(0.25) ? pick(["EQ", "约 %%c", "2300 净", "[x]", "a\\\\P", "<>", "[]", "😀", "±½"]) : null;
    L.push(`  dim (${a[0]},${a[1]})->(${b[0]},${b[1]}) offset ${off}${t === null ? "" : ` text "${t}"`}`);
    truth.dims.push({ a, b, len: Math.hypot(b[0] - a[0], b[1] - a[1]), off, text: t === null ? null : t.replaceAll("\\\\", "\\") }); }
  const round = chance(0.25);
  // A detached curved wall and a round room, well clear below.
  if (chance(0.45)) { const R = int(10, 90) * 100, y = Y[ny] + 2000, t = pick([100, 200, 300]), dir = pick(["cw", "ccw"]), wd = pick([800, 900]); truth.arc = { R, t, dir };
    const chord = Math.min(2 * R, pick([1, 1.4, 1.9]) * R); L.push(`  wall id=cv ${pick(["exterior", "partition"])} thickness ${t} material ${pick(MATS)} { (${X[0]},${y + 2 * R}) arc (${X[0] + chord},${y + 2 * R}) radius ${R} ${dir} }`);
    if (chance(0.5)) L.push(`  ${pick(["door", "window"])} on cv at 50% width ${wd}`); if (chance(0.5)) L.push("  dim radius cv"); }
  if (round && shell === "walls") { const R = int(12, 40) * 100; truth.circle = { R }; L.push(`  room id=rd circle at (${X[nx] + 3000 + R},${Y[0]}) radius ${R} label "Round"`); if (mode !== "all") L.push("  dim diameter rd"); }
  L.push(`  title { project "Café 项目" drawn_by "Ż. Ó" number "A-10${i % 10}" }`, "}");
  return { src: L.join("\n") + "\n", truth };
}
