import { count } from "./count.mjs";
// Keep the statement ids and placement depth identical on both sides of each comparison.
import { compile, planToJson, planJsonToArch } from "../dist/index.js";

let seed = 0x37a7;
const random = (n) => {
  seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
  return Math.floor((seed / 2 ** 32) * n);
};
function nested(body, steps) {
  let s = 'plan "F" { component A0() { ' + body + " }";
  for (const [k, step] of steps.entries()) {
    const line = " place A" + k + "() as u at (0,0)" + step;
    s += k + 1 === steps.length ? line : " component A" + (k + 1) + "() {" + line + " }";
  }
  return s + " }";
}
const turns = [" rotate 90", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x", " rotate 270 mirror y"];
const trials = { families: 0, cycles: 0, oneStep: 0, roundTrips: 0, flagged: 0 };
for (let i = 0; i < 24; i++) {
  const x = 10 + random(700) + (i % 2) * 0.25;
  const y = 50 + random(500) + (i % 3) * 0.125;
  const w = 4000 + random(2000);
  const h = 3000 + random(800);
  const body = [
    "wall id=w exterior thickness 200 { (" + x + "," + y + ") (" + (x + w) + "," + y + ") }",
    "door id=d on w at 30% width 900 hinge left swing in",
    "window id=v on w at 75% width 800",
    "room id=a at (" + x + "," + y + ") size " + w + "x" + h,
    "furniture id=f sofa_l at (700,800) size 2100x1400",
    "column id=c at (" + x + "," + y + ") size 200x300",
    "dim (0,0)->(" + w + ",0) offset 250",
  ].join(" ");
  const svg = (src) => {
    const c = compile(src);
    if (c.errors.length || !c.svg) throw new Error(JSON.stringify([src, c.errors]));
    return c.svg;
  };
  trials.families++;
  for (const step of turns) {
    const s = nested(body, [step]);
    const expected = step.includes("rotate")
      ? step.includes("90")
        ? [-y, step.includes("mirror x") ? -x : x]
        : [step.includes("mirror y") ? -y : y, -x]
      : step.includes("mirror x")
        ? [-x, y]
        : [x, -y];
    const j = planToJson(s);
    const p = j.json.walls[0].points[0];
    trials.oneStep++;
    if (p.x !== expected[0] || p.y !== expected[1]) throw new Error(JSON.stringify({ step, p, expected }));
    if (j.dropped) throw new Error(JSON.stringify(j.dropped));
    const back = planJsonToArch(JSON.parse(JSON.stringify(j.json)));
    trials.roundTrips++;
    const failure = !back.source || svg(s) !== svg(back.source);
    count(s, failure);
    if (failure) {
      trials.flagged++;
      console.log("json", s, back);
    }
    for (const n of step.includes("mirror") ? [2, 4] : [4]) {
      const a = nested(body, Array(n).fill(""));
      const b = nested(body, Array(n).fill(step));
      trials.cycles++;
      const mismatch = svg(a) !== svg(b);
      count(a);
      count(b, mismatch);
      if (mismatch) {
        trials.flagged++;
        console.log("cycle", b);
      }
    }
  }
}
console.log(trials);
