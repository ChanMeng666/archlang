// Treat the tool descriptions and explain entries as instructions, then try them.
import { ERROR_CATALOG } from "../dist/index.js";
import { withStdio, hosted, rpc, cliJson } from "./local.mjs";

const list = await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });
const { tools } = (await list.json()).result;
let failed = 0;
function problem(...args) {
  console.error(...args);
  failed++;
}
function inputFor(text) {
  if (text.startsWith("{")) return { plan_json: JSON.parse(text.split("   # ")[0]) };
  if (/^\s*plan\b/.test(text)) return { source: text };
  return { source: 'plan "E" {\n  units mm\n' + text + "\n}\n" };
}
async function check(call, input, profile, overlay) {
  const result =
    input.plan_json || overlay
      ? await call("compile", { ...input, overlay, diagnostics_only: true })
      : await call("validate", { ...input, profile });
  if (!Array.isArray(result.diagnostics)) throw new Error("Expected diagnostics");
  return result.diagnostics;
}
await withStdio(async (stdio) => {
  for (const [where, call] of [
    ["stdio", stdio],
    ["worker", hosted],
  ]) {
    let calls = 0,
      pairs = 0,
      hints = 0;
    for (const tool of tools) {
      if (tool.name === "read_me") continue;
      const example = tool.description.match(/Example: (\{.*?\})\. /)?.[1];
      if (!example) throw new Error("Missing example for " + tool.name);
      const result = await call(tool.name, JSON.parse(example));
      // A verdict can be false. The example must still be an accepted call.
      if (result.ok === undefined || result.error_kind) problem(where, tool.name, result.error_kind);
      calls++;
    }
    for (const code of Object.keys(ERROR_CATALOG)) {
      const { entry } = await call("explain", { code });
      if (entry.code !== code) problem(where, code, "wrong entry");
      // The import example needs wing.arch, unavailable to either tool transport.
      if (!entry.fixed || code === "W_IMPORT_SECTION") continue;
      const profile = /# lint --profile ([a-z-]+)/.exec(entry.example)?.[1];
      const overlay = entry.example.includes("# compile --overlay headroom") ? "headroom" : undefined;
      const before = await check(call, inputFor(entry.example), profile, overlay);
      const after = await check(call, inputFor(entry.fixed), profile, overlay);
      if (!before.some((d) => d.code === code) || after.some((d) => d.code === code || d.severity === "error"))
        problem(
          where,
          code,
          "before/after",
          [...new Set(before.map((d) => d.code))],
          [...new Set(after.map((d) => d.code))],
        );
      pairs++;
    }
    // A repeated id and a shared label must yield names that can actually be read back.
    const source =
      'plan "宅" { level -1 {room id=a at (0,0) size 4000x3000 label "卧室"} ' +
      'level 2 {room id=a at (0,0) size 5000x3000 label "卧室"} }';
    for (const name of ["a", "卧室"]) {
      const r = await call("validate", { source, graph: { [name]: [] } });
      const ids = r.graph.ambiguous_rooms[0].write;
      if (r.graph.ok || ids.join(",") !== "L-1/a,L2/a") problem(where, "ambiguous", name, ids);
      for (const id of ids) {
        const retry = await call("validate", { source, graph: { [id]: [] } });
        if (!retry.graph.ok) problem(where, "graph retry", id);
        hints++;
      }
    }
    for (const profile of [undefined, "residential-basic", "accessibility-advisory"]) {
      for (const strict of [true, false]) {
        const r = await call("validate", { source, profile, strict });
        const other = cliJson(
          "validate",
          source,
          ...(profile ? ["--profile", profile] : []),
          ...(strict ? ["--strict"] : []),
        );
        if (r.ok !== other.ok || JSON.stringify(r.next) !== JSON.stringify(other.next))
          problem(where, "next", profile, strict);
      }
    }
    console.log({ where, calls, codes: Object.keys(ERROR_CATALOG).length, pairs, hints });
  }
});
if (failed) process.exitCode = 1;
