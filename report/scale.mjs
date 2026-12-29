import assert from "node:assert/strict";
import { compare, plan, random, scratch, run, put, get, equalBytes, hash, valid } from "./common.mjs";
import { describe, compile } from "../dist/index.js";

const rand = random(3);
const rounds = process.argv.includes("--mini") ? 1 : 13;
let affected = 0;
await scratch(async () => {
  for (let n = 0; n < rounds; n++) {
    const w = 3000 + n * 100,
      h = 2000 + rand(6) * 100;
    const zero = "0." + "0".repeat(1 + rand(3));
    const src = (x, k = 1) => plan(`room id=a at (${x},0) size ${w * k}x${h * k}`);
    const s = src(zero);
    const check = async (factor) => {
      put(s);
      const r = await run("transform", "a.arch", "--scale", factor);
      assert.ok(r.ok);
      equalBytes(get(), r.source);
      valid(r.source);
      if (r.wrote) assert.equal(hash(get()), r.written_hash);
      return r;
    };
    const small = await check("1.000001");
    assert.deepEqual(small.impact.changed, []);
    assert.equal(compile(s).svg, compile(small.source).svg);
    assert.deepEqual(describe(s), describe(small.source));
    const { i } = await compare(s, small.source, "a");
    assert.ok(i.lock.ok && i.changed.length === 0);
    const big = await check("2");
    const expected = src(zero, 2);
    assert.deepEqual(describe(big.source), describe(expected));
    const changed = small.source !== s || big.source !== expected;
    if (changed) affected++;
    console.log(
      n,
      JSON.stringify({
        s,
        expected,
        actual: big.source,
        noop: small.source,
        wrote: small.wrote,
        numbers: small.numbers,
        changes: small.changes,
      }),
    );
  }
});
console.log({ plans: rounds, affected });
