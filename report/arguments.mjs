import { strict as assert } from "node:assert";
import { local, log, room, hash } from "./local.mjs";
import { variants as v } from "./plans.mjs";
import { REFERENCE_TOPICS } from "../dist/index.js";
await local(async ({ call, cli, raw, file }) => {
  const path = file("plan.arch", room);
  const brief = file("bad.json", JSON.stringify({ rooms: -1 }));
  const invalidGraph = file("graph.json", JSON.stringify({ a: [1] }));
  const edit = { room: "a", expected_hash: hash(room), set: "size.w=3200", old: "3000" };
  const cases = [
    ["compile", room, { level: 99 }, ["--level", "99"]],
    ["compile", v.upper, { level: -5 }, ["--level", "-5"]],
    ["compile", room, { format: "json", accessible: true }, ["-f", "json", "--accessible"]],
    ["compile", room, { format: "json", overlay: "woflv" }, ["-f", "json", "--overlay", "woflv"]],
    ["compile", room, { format: "json", width: 512 }, ["-f", "json", "--width", "512"]],
    ["compile", room, { annotate: true, format: "png" }, ["-f", "png", "--annotate"]],
    ["describe", room, { room: "missing" }, ["--room", "missing"]],
    ["describe", room, { room: "aa" }, ["--room", "aa"]],
    ["describe", room, { room: "" }, ["--room", ""]],
    ["describe", v.upper, { level: 0, room: "b" }, ["--level", "0", "--room", "b"]],
    ["describe", v.upper, { level: 99 }, ["--level", "99"]],
    ["describe", room, { select: "roms" }, ["--select", "roms"]],
    ["describe", room, { room: "," }, ["--room", ","]],
    ["describe", room, { select: " " }, ["--select", " "]],
    ["describe", room, { select: "stairs" }, ["--select", "stairs"]],
    ["lint", room, { profile: "residential-basi" }, ["--profile", "residential-basi"]],
    ["validate", room, { profile: "residential-basi" }, ["--profile", "residential-basi"]],
    ["validate", room, { taste: "generi" }, ["--taste", "generi"]],
    ["validate", room, { intent: { rooms: -1 } }, ["--intent", brief]],
    ["validate", room, { graph: { a: [1] } }, ["--graph", invalidGraph]],
    ["score", room, { brief: { rooms: -1 } }, ["--brief", brief]],
    ["finish", room, { only: "shee" }, ["--only", "shee"]],
    ["complete", room, { at: -1 }, ["--at", "-1"]],
    ["complete", room, { at: 0.5 }, ["--at", "0.5"]],
    ["impact", room, { set: "Q=3" }, ["--set", "Q=3"]],
    ["impact", v.let, { set: "W=bad" }, ["--set", "W=bad"]],
    ["impact", v.let, { set: "W=0" }, ["--set", "W=0"]],
    ["impact", room, {}, []],
    ["impact", room, { set: "W=4", against: room }, ["--set", "W=4", "--against", path]],
    ["impact", room, { against: room, lock: [] }, ["--against", path, "--lock", ""]],
    ["impact", room, { against: room, lock: ["missing"] }, ["--against", path, "--lock", "missing"]],
  ];
  for (const mix of [
    { room: "missing" },
    { old: "90" },
    { expected_hash: hash("") },
    { expected_hash: "bad" },
    { lock: ["missing"] },
    { lock: [] },
    { lock: ["a"] },
    { via: "missing" },
  ]) {
    const opts = { ...edit, ...mix };
    cases.push(["edit", room, opts, Object.entries(opts).flatMap(([k, v]) => ["--" + k.replace("_", "-"), String(v)])]);
  }
  log("paired argument cases", cases.length);
  for (const [name, source, opts, flags] of cases) {
    const result = await raw(name, { source, ...opts });
    const m = result.isError ? { sdk: true } : JSON.parse(result.content[0].text);
    const c = await cli([name, name === "edit" ? path : "-", ...flags], source);
    const error = m.error ?? m.intentErrors?.[0] ?? m.reason ?? m.diagnostics?.[0]?.code;
    const hint = c.stderr.split("\n")[0] || c.data?.reason || c.data?.error || c.data?.diagnostics?.[0]?.code;
    log(
      name,
      Object.keys(opts),
      m.sdk ? "SDK" : (m.error_kind ?? "verdict"),
      error ?? "-",
      "CLI",
      c.status,
      hint?.slice(0, 180) ?? "-",
    );
    assert(m.sdk || m.ok === false, name);
    const emptyFilter = name === "describe" && (opts.room === "," || opts.select === " ");
    assert.equal(c.status === 0 && c.data?.ok === true, emptyFilter, JSON.stringify([name, flags]));
    if (emptyFilter) {
      assert.equal(m.error_kind, "arguments");
      if (opts.room) assert.deepEqual(c.data.rooms, []);
      log("CLI accepted", flags, "rows", c.data.rooms?.length, Object.keys(c.data));
    }
  }
  for (const opts of [
    { source: room, plan_json: {} },
    { source: room, overlays: [] },
    { source: room, overlays: ["woflv"], overlay: "woflv" },
    { source: room, format: "png", diagnostics_only: true },
    { source: room, acc_id_prefix: "x" },
    { source: room, accessible: true, acc_id_prefix: "?" },
  ]) {
    const m = await call("compile", opts);
    assert.equal(m.error_kind, "arguments");
  }
  for (const plan_json of [{}, { rooms: "bad" }, { rooms: [{ width: -1 }] }]) {
    const r = await call("compile", { plan_json });
    const c = await cli(["compile", "-", "--from-json"], JSON.stringify(plan_json));
    log(
      "from-json",
      plan_json,
      r.ok,
      c.status,
      r.diagnostics.map((d) => d.code),
    );
    assert.deepEqual(r.diagnostics, c.data.diagnostics);
  }
  const code = "e_missing_01";
  const m = await call("explain", { code }),
    c = await cli(["explain", code]);
  assert.equal(c.status, 3);
  assert.deepEqual(m, c.data);
  const long = await call("explain", { code: "x".repeat(201) });
  assert.equal(long.code, "X".repeat(200) + "…");
  for (const n of [8, 9]) {
    const topics = REFERENCE_TOPICS.slice(0, n);
    const r = await call("reference", { topics }),
      q = await cli(["context", "--for", topics.join(",")]);
    assert.equal(r.ok, n === 8);
    assert.equal(r.ok, q.data.ok);
    assert.equal(r.reason, q.data.reason);
  }
  const repeated = await call("validate", { source: v.repeat, graph: { a: [] } });
  const choices = repeated.graph.ambiguous_rooms[0].write;
  const clear = await call("validate", { source: v.repeat, graph: Object.fromEntries(choices.map((x) => [x, []])) });
  assert(clear.graph.ok);
  log("disambiguation", choices);
  const request = { source: v.let, ...edit, expected_hash: hash(v.let) };
  const refusal = await call("edit", request);
  assert.equal(refusal.reason, "parameter");
  const accepted = await call("edit", { ...request, via: refusal.parameter });
  assert(accepted.ok && accepted.reads.length > 0);
  const source = accepted.source;
  const retry = await call("edit", {
    source,
    ...edit,
    expected_hash: accepted.output_hash,
    old: "3200",
    set: "size.w=3000",
    via: refusal.parameter,
  });
  assert.equal(retry.source, v.let);
  for (const source of [v.off, v.alias, v.typo]) {
    const r = await call("fix", { source, unsafe: true });
    const c = await cli(["fix", "-", "--dry-run", "--unsafe"], source);
    for (const field of ["ok", "passes", "output_hash", "applied", "skipped"])
      assert.deepEqual(r[field], c.data[field]);
    assert(r.passes <= 4);
  }
  for (const only of ["sheet", "furnish"]) {
    const m = await call("finish", { source: v.entrance, only, reissue: true });
    const c = await cli(["finish", "-", "--dry-run", "--only", only, "--reissue"], v.entrance);
    assert.equal(m.source, c.data.source);
  }
});
