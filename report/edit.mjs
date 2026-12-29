import assert from "node:assert/strict";
import { compare, plan, random, scratch, run, put, get, equalBytes, hash, valid } from "./common.mjs";
import { compile, describe } from "../dist/index.js";

const rand = random(1);
const rounds = process.argv.includes("--mini") ? 1 : 17;
const counts = { plans: 0, affected: 0, falseLock: 0, missingMove: 0, controls: 0 };
const ids = (i) => i.changed.map((c) => c.id).sort();
async function edit(src, from, to, lock) {
  put(src);
  const r = await run(
    "edit",
    "a.arch",
    "--room",
    "a",
    "--via",
    "W",
    "--set",
    "size.w=" + to,
    "--old",
    String(from),
    "--expected-hash",
    hash(src),
    ...(lock ? ["--lock", lock] : []),
  );
  equalBytes(get(), src);
  assert.equal(r.written, false);
  if (r.ok) {
    const start = Buffer.byteLength(src.slice(0, src.indexOf("let W = ") + 8));
    assert.deepEqual(r.span, { start, end: start + String(from).length });
    const expected = src.replace("let W = " + from, "let W = " + to);
    equalBytes(r.source, expected);
    assert.equal(hash(expected), r.output_hash);
    valid(r.source);
    assert.equal(describe(r.source).rooms[0].bbox.w, to);
  } else assert.equal(r.source, undefined);
  return r;
}

await scratch(async () => {
  for (let n = 0; n < rounds; n++) {
    const h = n ? 3000 + n * 100 : 3000;
    const w = n ? 3500 + rand(12) * 100 : 3000;
    const u = w + 200 + (n ? rand(10) : 2);
    const eol = n % 2 ? "\r\n" : "\n";
    const sketch = (width, extra) =>
      plan(
        ...(n ? ["# 柱 📐 W = " + width] : []),
        "let W = " + width,
        "room id=a at (0,0) size W x " + h,
        ...extra,
      ).replaceAll("\n", eol);
    const s = sketch(w, ["column id=c at (W*0.1-W/10,500) size 200x200"]);
    const t = s.replace("let W = " + w, "let W = " + u);
    await compare(s, s, "c");
    const { i } = await compare(s, t, "c");
    const reverse = await compare(t, s, "c");
    const r = await edit(s, w, u, "c");
    assert.equal((await edit(s, w, w, "c")).reason, "unchanged");
    assert.deepEqual(ids(r.impact), ids(i));
    assert.ok(ids(i).includes("a"));
    const phantom = !r.ok || !i.lock.ok || !reverse.i.lock.ok || ids(i).length !== 1;
    if (phantom) {
      assert.equal(r.reason, "lock-changed");
      assert.deepEqual(r.locks.changed, ["c"]);
      counts.falseLock++;
      counts.affected++;
    }
    // Independently substitute the exact simplification. No new drawing can be attributed to c.
    for (const src of [s, t]) {
      const exact = src.replace("W*0.1-W/10", "0");
      valid(exact);
      assert.equal(compile(src, { noCache: true }).svg, compile(exact, { noCache: true }).svg);
    }
    counts.plans++;
    console.log(
      "algebra",
      n,
      JSON.stringify({ w, u, expect: ["a"], actual: ids(i), lock: i.lock.ok, reason: r.reason }),
    );

    const start = n ? 3700 + rand(10) * 100 : 4000;
    const end = start + (n % 2 ? -500 : 500);
    for (const slide of [true, false]) {
      const station = slide ? "W/2" : String(start / 2);
      const a = sketch(start, [
        "wall id=w exterior thickness 200 { (0,0) (6000,0) }",
        "door id=d on w at " + station + " width W/5",
      ]);
      const b = a.replace("let W = " + start, "let W = " + end);
      await compare(a, a, "w,d");
      const forward = await compare(a, b, "w,d");
      const back = await compare(b, a, "w,d");
      const result = await edit(a, start, end, "w");
      assert.ok(result.ok);
      assert.deepEqual(ids(result.impact), ["a", "d"]);
      const reject = await edit(a, start, end, "w,d");
      assert.equal(reject.reason, "lock-changed");
      assert.deepEqual(reject.locks.changed, ["d"]);
      for (const [res, x, y] of [
        [forward, start, end],
        [back, end, start],
      ]) {
        assert.deepEqual(ids(res.i), ["a", "d"]);
        assert.deepEqual(
          res.i.lock.violations.map((c) => c.id),
          ["d"],
        );
        assert.equal(res.i.status, 2);
        assert.equal(res.d.walls.unchanged, 1);
        assert.ok(res.d.openings.changed[0].detail.includes("width " + x / 5 + " mm → " + y / 5 + " mm"));
      }
      assert.deepEqual(result.impact.changed, forward.i.changed);
      const dx = slide ? (end - start) / 2 : 0;
      const detail = forward.d.openings.changed[0].detail;
      const moved = detail.includes(Math.abs(dx) + " mm " + (dx > 0 ? "right" : "left"));
      if (slide && !moved) {
        counts.affected++;
        counts.missingMove++;
      }
      if (!slide) {
        assert.doesNotMatch(detail, /moved|left|right/);
        counts.controls++;
      }
      counts.plans++;
      console.log(
        "door",
        n,
        JSON.stringify({
          start,
          end,
          dx,
          widths: [start / 5, end / 5],
          detail,
          locked: forward.i.lock.violations[0].detail,
          reads: result.reads.map((r) => [r.kind, r.reported]),
        }),
      );
    }
  }
});
console.log(counts);
