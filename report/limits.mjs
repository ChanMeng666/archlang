import { strict as assert } from "node:assert";
import { local, room, hash, log } from "./local.mjs";
const mib = 1024 * 1024,
  cap = 4 * mib;
// A constant-size syntax tree. Only the length of a trailing comment varies.
function padded(n) {
  const start = room + " #庭";
  const s = start + " ".repeat(n - Buffer.byteLength(start));
  assert.equal(Buffer.byteLength(s), n);
  return s;
}
await local(async ({ call, cli, tools, file }) => {
  for (const n of [mib, mib + 1]) {
    const source = padded(n);
    const m = await call("link", { source });
    const c = await cli(["link", "-"], source);
    log("link", n, m.ok, c.status, m.error ?? m.bytes);
    assert.equal(m.ok, n === mib);
    assert.equal(c.data.ok, m.ok);
    assert.equal(c.data.embed, m.embed);
    assert.deepEqual(c.data.diagnostics, m.diagnostics);
  }
  const at = padded(cap),
    over = padded(cap + 1);
  for (const source of [at, over]) {
    const m = await call("compile", { source });
    const c = await cli(["compile", "-"], source);
    log(
      "compile",
      Buffer.byteLength(source),
      m.ok,
      c.status,
      m.diagnostics.map((d) => d.code),
    );
    assert.equal(c.status, 0);
    assert.equal(m.ok, source === at);
  }
  const path = file("large.arch", over);
  const brief = file("empty.json", "{}");
  const more = {
    complete: [{ at: 0 }, ["--at", "0"]],
    edit: [
      { expected_hash: hash(over), room: "a", old: "3000", set: "size.w=3200" },
      ["--room", "a", "--set", "size.w=3200", "--old", "3000", "--expected-hash", hash(over)],
    ],
    impact: [{ against: room }, ["--against", file("old.arch", room)]],
    score: [{ brief: {} }, ["--brief", brief]],
    finish: [{}, ["--dry-run"]],
    fix: [{}, ["--dry-run"]],
  };
  for (const tool of tools.filter((tool) => tool.inputSchema.properties.source)) {
    const name = tool.name;
    const [args, flags] = more[name] ?? [{}, []];
    const m = await call(name, { source: over, ...args });
    assert.equal(m.error_kind, "arguments");
    assert.equal(m.argument, "source");
    assert.equal(m.diagnostics[0].code, "E_INPUT_TOO_LARGE");
    const c = await cli([name, path, ...flags]);
    log("over", name, Object.keys(m), c.status, c.data?.ok, c.data?.reason);
  }
  const against = await call("impact", { source: room, against: over });
  assert.equal(against.argument, "against");
  const base = { version: 1, rooms: [], padding: "" };
  for (const n of [cap, cap + 1]) {
    const plan_json = { ...base, padding: " ".repeat(n - Buffer.byteLength(JSON.stringify(base))) };
    const text = JSON.stringify(plan_json);
    assert.equal(Buffer.byteLength(text), n);
    const m = await call("compile", { plan_json });
    const c = await cli(["compile", "-", "--from-json"], text);
    log(
      "JSON",
      n,
      m.ok,
      m.argument,
      m.diagnostics.map((d) => d.code),
      c.status,
      c.data?.diagnostics.map((d) => d.code),
    );
    assert.equal(m.argument === "plan_json", n > cap);
  }
  const end = await call("compile", { source: room, diagnostics_only: true });
  assert(end.ok && !("output" in end));
});
