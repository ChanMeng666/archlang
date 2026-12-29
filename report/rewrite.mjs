import assert from "node:assert/strict";
import { compare, plan, random, scratch, run, put, get, equalBytes, hash, valid } from "./common.mjs";
import { compile, describe, lint, rename, renameOutcome } from "../dist/index.js";

const rand = random(2);
const rounds = process.argv.includes("--mini") ? 1 : 13;
const same = (a, b) => {
  valid(b);
  const from = (s) => compile(s, { noCache: true });
  assert.equal(from(a).svg, from(b).svg);
  assert.deepEqual(describe(a), describe(b));
  const notes = (ds) => ds.map((d) => [d.code, d.severity, d.message]).sort();
  assert.deepEqual(notes(lint(a)), notes(lint(b)));
  assert.deepEqual(notes(from(a).diagnostics), notes(from(b).diagnostics));
};
async function write(s, expected, ...args) {
  put(s);
  const r = await run(args[0], "a.arch", ...args.slice(1), "--expected-hash", hash(s));
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.source_hash, hash(s));
  assert.equal(r.wrote, s !== expected);
  equalBytes(get(), expected);
  if (r.wrote) assert.equal(r.written_hash, hash(expected));
  valid(get().toString());
  return r;
}
function renamed(s, at, name, expected, count) {
  const edits = rename(s, at, name);
  assert.equal(edits?.length, count, JSON.stringify(renameOutcome(s, at, name)));
  let result = s;
  for (const { span, newText } of edits.toSorted((a, b) => b.span.start - a.span.start)) {
    result = result.slice(0, span.start) + newText + result.slice(span.end);
  }
  equalBytes(result, expected);
  valid(result);
  if (process.argv.includes("--show")) console.log("rename", at, name, edits, JSON.stringify(result));
  return result;
}

await scratch(async () => {
  for (let n = 0; n < rounds; n++) {
    const w = 4000 + 100 * n,
      h = 3000 + 200 * rand(5),
      w2 = 1800 + 100 * rand(6);
    const eol = n % 2 ? "\r\n" : "\n";
    const comment = "# 室 📐 a w W 4000";
    const src = (k = 1, v = "W", id = "a", wall = "w") =>
      plan(
        ...(v ? ["let " + v + " = " + w * k] : []),
        comment,
        `room id=${id} at (0,0) size ${v || w * k} x ${h * k} label "A"`,
        `room id=b right-of ${id} size ${w2 * k}x${h * k}`,
        `wall id=${wall} partition thickness 100 { (${v || w * k},0) (${v || w * k},${h * k}) }`,
        `door id=d on ${wall} at ${(h * k) / 2} width 900`,
        "# tail 900",
      ).replaceAll("\n", eol);
    const s = src();
    const self = await compare(s, s, "a,b,w,d");
    assert.deepEqual([self.d.rooms.unchanged, self.d.walls.unchanged, self.d.openings.unchanged], [2, 1, 1]);
    const check = (source, k, first = "a") => {
      const data = describe(source);
      assert.deepEqual(
        data.rooms.map((r) => [r.id, r.bbox]),
        [
          [first, { x: 0, y: 0, w: k * w, h: k * h }],
          ["b", { x: k * w, y: 0, w: k * w2, h: k * h }],
        ],
      );
      assert.deepEqual(
        data.doors.map((d) => [d.id, d.width, d.between]),
        [["d", 900, [first, "b"]]],
      );
    };
    check(s, 1);
    const binding = renamed(s, s.indexOf("let W") + 4, "Width", src(1, "Width"), 4);
    same(s, binding);
    assert.deepEqual((await compare(s, binding, "a,b,w,d")).i.changed, []);
    const first = renamed(s, s.indexOf("right-of a") + 9, "first", src(1, "W", "first"), 2);
    check(first, 1, "first");
    const wall = renamed(s, s.indexOf("on w") + 3, "middle", src(1, "W", "a", "middle"), 2);
    check(wall, 1);
    for (const name of ["a", "b"]) assert.equal(rename(s, s.indexOf("id=a") + 3, name), null);
    const literal = src(1, "");
    for (const [a, b, command] of [
      [s, literal, "inline-let:W"],
      [literal, s, "extract-let:W=" + w + "@all"],
    ]) {
      const r = await write(a, b, "fix", "--refactor", command);
      assert.equal(r.replaced, 3);
      same(a, b);
      assert.deepEqual((await compare(a, b, "a,b,w,d")).i.changed, []);
    }
    const k = n % 2 ? 0.5 : 2;
    const scale = await write(s, src(k), "transform", "--scale", String(k));
    equalBytes(scale.source, src(k));
    assert.equal(scale.geometry.max_error_mm, 0);
    assert.equal(scale.numbers.scaled, 6);
    const forward = await compare(s, src(k), "a,b,w,d");
    assert.deepEqual(scale.impact.changed, forward.i.changed);
    assert.deepEqual(
      scale.impact.changed.map((c) => [c.id, c.change]),
      [
        ["a", "resized"],
        ["b", "resized"],
        ["d", "moved"],
        ["w", "resized"],
      ],
    );
    assert.deepEqual(forward.i.lock.violations.map((v) => v.id).sort(), ["a", "b", "d", "w"]);
    const dir = k > 1 ? ["right", "down"] : ["left", "up"];
    const delta = Math.abs(k - 1);
    assert.equal(scale.impact.changed[2].detail, `moved ${delta * w} mm ${dir[0]}, ${(delta * h) / 2} mm ${dir[1]}`);
    check(scale.source, k);
    await write(src(k), s, "transform", "--scale", String(1 / k));
    const noop = await write(s, s, "transform", "--scale", "1.000001");
    assert.equal(noop.changed, false);
    assert.deepEqual(noop.impact.changed, []);
    console.log("pair", n, {
      w,
      h,
      w2,
      k,
      expect: ["a:resize", "b:resize", "d:move", "w:resize"],
      actual: scale.impact.changed.map((c) => c.detail),
    });

    const count = 3 + rand(4),
      step = 4000 + 100 * n;
    const lines = Array.from({ length: count }, (_, i) => `  room at (${step * i},0) size ${w2}x${h}`);
    const before = plan(comment, ...lines, "# tail").replaceAll("\n", eol);
    valid(before);
    await compare(before, before);
    put(before);
    const hint = await run("reroll", "a.arch");
    equalBytes(get(), before);
    assert.equal(hint.complete, true);
    assert.equal(hint.suggestions.length, 1);
    const [loop] = hint.suggestions;
    assert.equal(loop.count, count);
    assert.equal(before.slice(loop.span.start, loop.span.end), lines.join(eol).slice(2));
    const after = plan(
      comment,
      "  for i in 0.." + count + " {",
      `    room at (i * ${step}, 0) size ${w2}x${h}`,
      "  }",
      "# tail",
    ).replaceAll("\n", eol);
    equalBytes(before.slice(0, loop.span.start) + loop.replacement + before.slice(loop.span.end), after);
    const rewritten = await write(before, after, "reroll", "--write");
    assert.equal(rewritten.applied, 1);
    same(before, after);
    assert.deepEqual(
      describe(after).rooms.map((x) => x.bbox),
      lines.map((_, i) => ({ x: step * i, y: 0, w: w2, h })),
    );
    assert.deepEqual((await compare(before, after)).i.changed, []);
    assert.equal((await write(after, after, "reroll", "--write")).applied, 0);
    console.log("loop", n, { count, step, applied: rewritten.applied });
  }
});
console.log({ plans: 2 * rounds, affected: 0 });
