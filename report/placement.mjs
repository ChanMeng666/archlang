// U1. The resolved wall stays put. The attachment rule changes.
import assert from "node:assert/strict";
import { compile, describe, diffPlans } from "../dist/index.js";
import { compare, plan, scratch } from "./common.mjs";

await scratch(async () => {
  const a = plan(
    "room id=a at (0,0) size 4000x3000",
    "wall id=w exterior thickness 200 { (0,0) (4000,0) }",
    "door id=d on w at 2000 width 900",
  );
  const b = a.replace("on w at 2000", "on a.top at center");
  await compare(a, a, "d");
  assert.equal(compile(a).svg, compile(b).svg);
  const door = (s) => describe(s).doors[0];
  assert.deepEqual(door(a).between, door(b).between);
  const { d, i } = await compare(a, b, "d");
  console.log(
    JSON.stringify({
      before: door(a),
      after: door(b),
      pair: diffPlans(a, b).openings,
      diff: d.openings,
      lock: i.lock,
      exit: i.status,
    }),
  );
  console.log({ plans: 1, unconfirmed: 1 });
});
