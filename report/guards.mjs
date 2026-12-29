import { strict as assert } from "node:assert";
import { hash, local, log, room } from "./local.mjs";
import { variants as v, bound } from "./plans.mjs";

await local(async ({ call, cli, file }) => {
  const source = v.entrance;
  const d = await call("describe", { source });
  log(
    "one exterior door",
    d.input_graph,
    d.doors.map((x) => x.between),
  );
  for (const graph of [{ a: ["a"] }, { a: ["Room"] }, { a: [] }, { a: ["b"] }]) {
    const m = await call("validate", { source, strict: true, graph });
    const c = await cli(["validate", "-", "--strict", "--graph", file("graph.json", JSON.stringify(graph))], source);
    assert.deepEqual(c.data.graph, m.graph);
    log(graph, { ok: m.ok, graph: m.graph, next: m.next }, c.status);
  }
  const request = { source: room, expected_hash: hash(room), room: "a", set: "size.w=3200", old: "3000" };
  const args = [
    "edit",
    file("plan.arch", room),
    "--expected-hash",
    request.expected_hash,
    "--room",
    "a",
    "--set",
    request.set,
    "--old",
    "3000",
  ];
  for (const key of ["locks", "lock"]) {
    const m = await call("edit", { ...request, [key]: ["a"] });
    const c = await cli([...args, "--" + key, "a"]);
    log(
      key,
      { ok: m.ok, reason: m.reason, source: m.source, locks: m.locks },
      c.status,
      c.data?.reason ?? c.stderr.split("\n")[0],
    );
  }
  for (const key of ["strcit", "strict"]) {
    const m = await call("validate", { source: v.empty, [key]: true });
    const c = await cli(["validate", "-", "--" + key], v.empty);
    log(
      key,
      { ok: m.ok, strict: m.strict, codes: m.diagnostics.map((d) => d.code) },
      c.status,
      c.data?.ok ?? c.stderr.split("\n")[0],
    );
  }
  for (const brief of [{}, bound]) {
    for (const source of ["", room]) {
      const m = await call("score", { source, brief });
      const c = await cli(["score", "-", "--brief", file("brief.json", JSON.stringify(brief))], source);
      const v = await call("validate", { source, intent: brief });
      const summary = (x) => ({
        ok: x.ok,
        kind: x.error_kind,
        score: x.score,
        measures: x.measures,
        errors: x.diagnostics?.map((d) => d.code),
      });
      log("score", source, brief, summary(m), c.status, summary(c.data), { validate: v.intent?.measures });
    }
  }
  const m = await call("validate", { source: room, taste: "generic" });
  const c = await cli(["validate", "-", "--taste", "generic"], room);
  const score = await cli(["score", "-", "--taste", "generic"], room);
  log("taste", Object.keys(m), m.next.code, c.status, Object.keys(c.data), score.status, score.data.score);
});
