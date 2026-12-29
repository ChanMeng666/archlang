import { strict as assert } from "node:assert";
import { local, log, room, hash } from "./local.mjs";
const cap = 4 * 1024 * 1024;
await local(async ({ call, cli, file }) => {
  // One vertical tab occupies six bytes in JSON. The compact tree for this plan
  // with the six-digit column offsets has 357 bytes outside the padding.
  for (const size of [4170357, cap, cap + 1, 4200357]) {
    const pad = size - 357;
    const source = room.replace('"P"', '"P' + "\u000b".repeat(Math.floor(pad / 6)) + "x".repeat(pad % 6) + 'Q"');
    const check = await cli(["ast", "-"], source);
    const tree = Buffer.byteLength(JSON.stringify(check.data.ast));
    const m = await call("ast", { source });
    log("ast", Buffer.byteLength(source), check.status, tree, m.ok, m.error_kind, !!m.ast);
    assert.equal(check.status, 0);
    assert.equal(tree, size);
    assert.equal(m.ok, size <= cap);
    if (m.ok) assert.deepEqual(m.ast, check.data.ast);
    else {
      assert.equal(m.error_kind, "source");
      assert.equal(m.ast, undefined);
      assert(m.error.includes(String(cap)));
    }
    if (size === 4170357 || size === 4200357) {
      const p = file("title.arch", source);
      const request = { source, room: "a", old: "3000", set: "size.w=3200", expected_hash: hash(source) };
      const r = await call("edit", request);
      const c = await cli([
        "edit",
        p,
        "--room",
        "a",
        "--old",
        request.old,
        "--set",
        request.set,
        "--expected-hash",
        request.expected_hash,
      ]);
      log("edit title", size, c.status, c.data.reason, r.reason);
      assert.equal(c.status, 2);
      assert.equal(c.data.reason, "step-limit");
      assert.equal(r.reason, c.data.reason);
    }
  }
  const path = file("room.arch", room);
  for (const n of [10, 1100000]) {
    const lock = "x".repeat(n);
    const params = {
      source: room,
      room: "a",
      old: "3000",
      set: "size.w=3200",
      expected_hash: hash(room),
      lock: [lock],
    };
    // Use the in-process dispatcher so no shell argument limit intervenes.
    const c = await cli([
      "edit",
      path,
      "--room",
      "a",
      "--old",
      params.old,
      "--set",
      params.set,
      "--expected-hash",
      params.expected_hash,
      "--lock",
      lock,
    ]);
    const r = await call("edit", params);
    assert.equal(c.status, 2);
    assert.equal(r.reason, "lock-unchecked");
    assert.equal(c.data.reason, r.reason);
    assert.equal(r.error_kind, "arguments");
    assert.equal(!!r.impact, n === 10);
    if (n > 10) {
      assert(r.error.includes(String(cap)));
      assert(Buffer.byteLength(JSON.stringify(r)) < 500);
      assert(Buffer.byteLength(JSON.stringify(c.data)) > cap);
    }
    log(
      "edit",
      n,
      c.status,
      c.data?.reason,
      Buffer.byteLength(JSON.stringify(c.data)),
      r.reason,
      r.error_kind,
      !!r.impact,
      Buffer.byteLength(JSON.stringify(r)),
      r.error?.includes(String(cap)),
    );
  }
});
