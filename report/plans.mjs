import { room } from "./local.mjs";

export const plan = (body) => 'plan "P" { ' + body + " }";
export const a = "room id=a at (0,0) size 3000x3000";
export const shell = "wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }";
export const gate = "door on a.top at center width 900";
export const two = a + " room id=b at (3000,0) size 3000x3000";
export const bound = { roomDimensions: [{ room: "a", widthMm: { min: 3100, source: "at least 3100 mm" } }] };
export const variants = {
  shortComment: "#x",
  partial: 'plan "P" { furniture b',
  tall: plan(a.replace("3000x3000", "3000x40000")),
  zero: "",
  space: " \n",
  empty: 'plan "P" {}',
  incomplete: 'plan "P" {',
  typo: plan("rom id=a at (0,0) size 3000x3000"),
  invalid: plan(a.replace("3000x", "0x")),
  missing: plan("door on missing at 50% width 900"),
  single: room,
  shell: plan(shell),
  closed: plan(shell + " " + a),
  entrance: plan(shell + " " + a + " " + gate),
  pair: plan(two),
  overlap: plan(two.replace("at (3000", "at (2700")),
  stale: plan('expect W_ROOM_TOO_SMALL reason "test" ' + a),
  tiny: plan('expect W_ROOM_TOO_SMALL reason "test" ' + a.replace("3000x3000", "800x800")),
  soft: plan(a + " keep min clear a 3200 soft"),
  hard: plan(a + " keep min clear a 3200 hard"),
  bath: plan(a + " uses bath"),
  row: plan([0, 3000, 6000].map((x) => "room at (" + x + ",0) size 3000x3000").join("\n")),
  upper: plan("level 0 { " + a + " } level 1 { " + a.replace("id=a", "id=b") + ' label "B🌲" }'),
  repeat: plan("level -1 { " + a + " } level 1 { " + a + " }"),
  let: plan("let W = 3000\n" + a.replace("3000x3000", "W x 3000")),
  alias: plan(a + ' label "Lounge"'),
  accents: '\uFEFFplan "庭" {\r\n  ' + a + ' label "A🌲"\r\n}\r\n',
  comment: room + " # text",
  furniture: plan(a + " furniture id=f wc at (2900,900) in a"),
  free: plan(a + " furniture id=f wc at (1600,1500)"),
  spelling: plan("theme bluerint\n" + a + " furniture id=f chiar at (500,500) size 400x400"),
  off: plan(shell + " " + a + " door at (1500,400) width 900"),
  window: plan(shell + " " + a + " window on a.top at center width 1100"),
  import: plan('import "absent.arch" as unit'),
  cycle: plan("for i in 0..3 { room at (i * 3000,0) size 3000x3000 }"),
  site: plan("site { street north } " + a),
  unassigned: plan(a + " furniture wc at (500,500) schedule fixtures"),
  assigned: plan(two + " furniture wc in b centered schedule fixtures"),
  circle: plan("room id=a circle at (0,0) radius 2000"),
};
const seed = 36;
let state = seed;
const pick = (n) => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state % n;
};
for (let i = 0; i < 24; i++) {
  const w = 2500 + 100 * pick(36);
  const d = 2000 + 100 * pick(29);
  const usage = ["bedroom", "wc", "kitchen", "living", "hall", "office"][pick(6)];
  const b = i % 3 ? " room id=b at (" + (w - (i % 2) * 100) + ",0) size 2000x" + d : "";
  variants["sample" + i] = plan("room id=a at (0,0) size " + w + "x" + d + " uses " + usage + b);
}
