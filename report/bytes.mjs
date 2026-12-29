import assert from "node:assert/strict";
import { compile, describe, lint } from "../dist/index.js";
import { plan, random, scratch, run, put, get, equalBytes, hash, valid } from "./common.mjs";

const rand = random(4);
const rounds = process.argv.includes("--mini") ? 1 : 9;
let affected = 0;
await scratch(async () => {
  for (let n = 0; n < rounds; n++) {
    const w = 3000 + 100 * n,
      h = n ? 2200 + 100 * rand(10) : 2000;
    const prefix = Buffer.from([0x23, 0x20, n ? 0xc0 + rand(60) : 0xe9, 0x0a]);
    const room = (x) => `room at (${x},0) size ${w}x${h}`;
    const inputs = [
      [["fix", "--refactor", "inline-let:W"], plan("let W = " + w, `room at (0,0) size W x ${h}`)],
      [["reroll", "--write"], plan(room(0), room(w), room(w * 2))],
    ];
    for (const [[verb, ...args], body] of inputs) {
      const input = Buffer.concat([prefix, Buffer.from(body)]);
      const s = input.toString("utf8");
      valid(s);
      put(input);
      const r = await run(verb, "a.arch", ...args, "--expected-hash", hash(input));
      const bytes = get(),
        t = bytes.toString("utf8");
      const head = bytes.subarray(0, bytes.indexOf(10) + 1);
      if (!prefix.equals(head)) affected++;
      if (r.wrote) {
        assert.equal(hash(bytes), r.written_hash);
        assert.equal(r.replaced ?? r.applied, 1);
        valid(t);
        assert.equal(compile(s, { noCache: true }).svg, compile(t, { noCache: true }).svg);
        assert.deepEqual(describe(s), describe(t));
        assert.deepEqual(
          lint(s).map((d) => d.code),
          lint(t).map((d) => d.code),
        );
      } else equalBytes(input, bytes);
      console.log(verb, n, {
        status: r.status,
        ok: r.ok,
        wrote: r.wrote,
        applied: r.applied ?? r.replaced,
        expected: prefix.toString("hex"),
        actual: head.toString("hex"),
      });
      put(input);
      const control = await run("transform", "a.arch", "--scale", "2");
      assert.equal(control.reason, "invalid-text");
      equalBytes(input, get());
    }
  }
});
console.log({ plans: 2 * rounds, affected });
