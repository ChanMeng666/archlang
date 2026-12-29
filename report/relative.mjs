import assert from "node:assert/strict";
import { compile, describe, lint } from "../dist/index.js";
import { compare, plan, scratch, run, put, get, equalBytes, hash, random } from "./common.mjs";

const rand = random(6);
const count = process.argv.includes("--mini") ? 1 : 17;
await scratch(async () => {
  for (let n = 0; n < count; n++) {
    const width = 3300 + n * 100;
    const h = 2600 + rand(7) * 100;
    const small = 1600 + rand(10) * 100;
    const x = 200 + rand(5) * 100,
      y = 100 + rand(6) * 100;
    const eol = n % 2 ? "\r\n" : "\n";
    const at = `at (${x + width},${y})`;
    // Bare rooms keep lint spans. A complete enclosure gives a positive control.
    const enclosed = n % 2 === 0;
    const make = (position, rightWidth) =>
      plan(
        "# 室 📏 " + small,
        `room id=leftRoom at (${x},${y}) size ${width}x${h}`,
        `room id=rightRoom ${position} size ${rightWidth}x${h} # keep ${small}`,
        ...(enclosed
          ? [
              "walls from rooms exterior 180 partition 100",
              "door on leftRoom.left at center width 800",
              "door between leftRoom and rightRoom at center width 800",
            ]
          : []),
      ).replaceAll("\n", eol);
    const s = make(at, small);
    await compare(s, s, "leftRoom,rightRoom");
    const args = [
      "edit",
      "a.arch",
      "--room",
      "rightRoom",
      "--old",
      String(small),
      "--set",
      "size.w=" + (small + 300),
      "--expected-hash",
      hash(s),
    ];
    const allow = await run(...args, "--lock", "leftRoom");
    assert.ok(allow.ok, JSON.stringify(allow));
    equalBytes(get(), s);
    equalBytes(allow.source, make(at, small + 300));
    const start = Buffer.byteLength(s.slice(0, s.lastIndexOf("size ") + 5));
    assert.deepEqual(allow.span, { start, end: start + String(small).length });
    const reject = await run(...args, "--lock", "rightRoom");
    assert.equal(reject.reason, "lock-changed");
    equalBytes(get(), s);
    const check = await compare(s, allow.source, "leftRoom,rightRoom");
    assert.deepEqual(
      check.i.changed.filter((c) => c.kind === "room").map((c) => [c.id, c.change, c.area_m2.delta]),
      [["rightRoom", "resized", (300 * h) / 1e6]],
    );
    assert.deepEqual(
      check.i.lock.violations.map((v) => v.id),
      ["rightRoom"],
    );
    assert.equal(describe(allow.source).rooms[1].bbox.w, small + 300);
    put(s);
    const result = await run("fix", "a.arch", "--refactor", "relative-room:rightRoom", "--expected-hash", hash(s));
    if (!enclosed) {
      assert.equal(result.reason, "output-differs");
      assert.equal(result.difference.surface, "lint");
      assert.equal(result.wrote, false);
      equalBytes(get(), s);
      console.log(n, result.difference);
      continue;
    }
    assert.ok(result.wrote, JSON.stringify(result));
    const expected = make("right-of leftRoom align top", small);
    equalBytes(get(), expected);
    assert.equal(compile(s).svg, compile(expected).svg);
    assert.deepEqual(lint(s), lint(expected));
    const original = describe(s),
      after = describe(expected);
    const { freedom: old, ...a } = original,
      { freedom: now, ...b } = after;
    assert.deepEqual(a, b);
    assert.equal(now.rooms.absolute, old.rooms.absolute - 1);
    assert.equal(now.rooms.relational, old.rooms.relational + 1);
    assert.equal(now.elements[1].placement, "relational");
    const r = await compare(s, expected, "leftRoom,rightRoom");
    assert.deepEqual(r.i.changed, []);
    assert.ok(r.i.lock.ok);
    console.log(n, { width, h, small, edit: check.i.changed.map((c) => c.detail), refactor: result.replaced });
  }
});
console.log({ plans: count, affected: 0 });
