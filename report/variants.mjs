import assert from "node:assert/strict";
import { compare } from "./observe.mjs";
import { cases } from "./contacts.mjs";
for (const c of cases().filter((c) => /^G[12]-1000-door$/.test(c.key))) {
  const src = c.src.replace("door id=d on w at 3000 width 900", "door id=d glazed_sliding on w at 3000 width 1800");
  // The entire 1800 mm span still lies within x=0..6000 on each occupied side.
  const light = c.target.includes("exterior") ? ["a"] : [];
  const out = compare(src);
  console.log(
    JSON.stringify({
      key: c.key + "-glass",
      src,
      light,
      failed: JSON.stringify(out.merged.glazed) !== JSON.stringify(light),
      ...out,
    }),
  );
}
for (const shift of [0, 400])
  for (const reversed of [false, true]) {
    const front = ["room id=a at (0,0) size 3000x3000", "room id=b at (3000,0) size 3000x3000"];
    const src = [
      'plan "Tie" {',
      "wall id=w partition thickness 800 { (0,0) (6000,0) }",
      ...(reversed ? front.reverse() : front),
      "room id=c at (0," + (-3000 - shift) + ") size 6000x3000",
      "door id=d on w at 3000 width 900",
      "schedule openings",
      "}",
    ].join("\n");
    const left = 3000 - (3000 - 450),
      right = 3000 + 450 - 3000;
    assert.equal(left, right);
    console.log(JSON.stringify({ key: "U1", shift, reversed, src, left, right, ...compare(src) }));
  }
