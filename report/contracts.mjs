import { strict as assert } from "node:assert";
import { local, log, room } from "./local.mjs";
await local(async ({ call, cli, tools }) => {
  const description = (name) => tools.find((t) => t.name === name).description;
  log(description("reference").split("Example:").at(-1));
  for (const topics of [["dooor"], ["zzzzz"], [], Array(9).fill("room")]) {
    const r = await call("reference", { topics });
    const c = await cli(["context", "--for", topics.join(",")]);
    const fields = ({ ok, reason, unknown, topics_available, topics }) => ({
      ok,
      reason,
      unknown,
      count: topics_available?.length,
      topics: topics?.map((t) => t.topic),
    });
    log("reference", topics, fields(r), "CLI", c.status, fields(c.data));
    assert.deepEqual(fields(r), fields(c.data));
  }
  for (const format of ["txt", "png"]) {
    const m = (accessible) => call("compile", { source: room, format, ...(accessible && { accessible }) });
    const base = await m(false),
      requested = await m(true);
    const c = (accessible) =>
      cli(["compile", "-", "-f", format, "-o", "-", ...(accessible ? ["--accessible"] : [])], room, false);
    const plain = await c(false),
      marked = await c(true);
    assert(base.ok && plain.status === 0);
    log(format, {
      ok: requested.ok,
      diagnostics: requested.diagnostics,
      cli: marked.status,
      cliSame: plain.bytes.equals(marked.bytes),
    });
    assert.deepEqual(requested, base);
    assert(plain.bytes.equals(marked.bytes));
  }
  for (const [name, params] of [
    ["validate", { taste: "generic" }],
    ["score", { brief: {} }],
    ["repair", {}],
  ]) {
    const source = name === "validate" ? room : "";
    const r = await call(name, { source, ...params });
    log(name, {
      ok: r.ok,
      kind: r.error_kind,
      diagnostics: r.diagnostics.map((d) => d.code),
      next: r.next?.code,
      keys: Object.keys(r),
    });
  }
});
