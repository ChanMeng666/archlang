// Limits are expectations from the documented contracts, not read out of the implementation.
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual } from "node:util";
import { hosted, withStdio, message, rpc, request, post, payload, cliJson } from "./local.mjs";

const host = 65536,
  local = 4194304;
const source = 'plan "室" { room id=r at (0,0) size 3000x4000 label "" }';
const hash = (text) => createHash("sha256").update(text).digest("hex");
const edit = { room: "r", old: "3000", set: "size.w=10000" };
const atSize = (bytes, base = source) => {
  const head = base + " #";
  const left = bytes - Buffer.byteLength(head);
  return head + "房".repeat(Math.floor(left / 3)) + " ".repeat(left % 3);
};
const over = (x) => Array.isArray(x.diagnostics) && x.diagnostics.some((d) => d.code === "E_INPUT_TOO_LARGE");
const reject = (x) => (x.schemaError ? "schema" : x.error_kind);
let checks = 0,
  failed = 0;
function expect(label, have, want) {
  checks++;
  if (isDeepStrictEqual(have, want)) return;
  failed++;
  console.error(label, JSON.stringify({ have, want }).slice(0, 360));
}
const bad = [
  ["compile", {}],
  ["compile", { source, plan_json: {} }],
  ["compile", { source, format: "json", annotate: true }],
  ["compile", { source, level: 0 }],
  ["compile", { source, acc_id_prefix: "a" }],
  ["compile", { source, accessible: true, acc_id_prefix: "图" }],
  ["compile", { source, overlays: [] }],
  ["compile", { source, overlays: ["headroom"], overlay: "woflv" }],
  ["describe", { source, room: " , " }],
  ["describe", { source, select: "roooms" }],
  ["describe", { source, level: 9 }],
  ["lint", { source, profile: "?" }],
  ["validate", { source, intent: { roomz: 4 } }],
  ["validate", { source, taste: "?" }],
  ["score", { source, brief: { roomz: 4 } }],
  ["impact", { source }],
  ["impact", { source, set: "x=1", against: source }],
  ["impact", { source, against: source, lock: [] }],
  ["edit", { source, ...edit, expected_hash: "wrong" }],
  ["reference", { topics: [] }],
  ["reference", { topics: ["not-a-topic"] }],
  ["reference", { topics: ["rules", "start", "room", "door", "wall", "window", "opening", "furniture", "stair"] }],
  ["explain", { code: "W_NOT_A_CODE" }],
];
const wrongTypes = [
  ["compile", { source, strict: "true" }],
  ["compile", { source, format: "dxf" }],
  ["compile", { source, level: 1.5 }],
  ["compile", { source, accessible: true, acc_id_prefix: "a".repeat(65) }],
  ["compile", { plan_json: [] }],
  ["describe", { source, room: [] }],
  ["validate", { source, graph: { r: [1] } }],
  ["impact", { source, lock: "r", against: source }],
  ["edit", { source, ...edit, old: 3000, expected_hash: hash(source) }],
  ["finish", { source, only: "both" }],
  ["fix", { source, unsafe: 1 }],
  ["complete", { source, at: -1 }],
  ["complete", { source, at: 0.5 }],
  ["score", { source, brief: null }],
  ["reference", { topics: "rules" }],
];
const budget = [
  ["E_DIAGNOSTIC_LIMIT", "for i in 0..600 { let x = 1 / 0 }"],
  ["E_ELEMENT_LIMIT", "for i in 0..6000 { column at (i,0) size 1x1 }"],
  ["E_DRAWING_LIMIT", "for i in 0..200 { escalator at (0,i*2000) size 300000x1200 dir up }"],
  ["E_RANGE_LIMIT", "for i in 0..100002 { let x = i }"],
  ["E_WHILE_LIMIT", "while true {}"],
  ["E_STEP_LIMIT", "for i in 0..100000 { for j in 0..1000 { let x = i } }"],
  ["E_OUT_OF_RANGE", "room at (0,0) size 33554433x3000"],
  [null, "room at (0,0) size 33554432x3000"],
];
const codes = (r) => r.diagnostics.map((d) => [d.severity, d.code, d.span]);

await withStdio(async (stdio) => {
  const tools = (await (await rpc({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} })).json()).result.tools;
  const readers = tools.filter((t) => t.inputSchema.properties?.source).map((t) => t.name);
  expect("source readers", readers.length, 16);
  for (const [where, call, cap] of [
    ["worker", hosted, host],
    ["stdio", stdio, local],
  ]) {
    for (const name of readers) {
      expect(where + " " + name + " non-string", reject(await call(name, { source: 0 })), "schema");
      const extra = {
        impact: { against: source },
        complete: { at: 0 },
        score: { brief: {} },
        edit: { ...edit, expected_hash: "" },
      }[name];
      expect(where + " " + name + " over cap", over(await call(name, { source: atSize(cap + 1), ...extra })), true);
    }
    for (const [name, args] of bad)
      expect(where + " " + name + " bad value", reject(await call(name, args)), "arguments");
    for (const [name, args] of wrongTypes)
      expect(where + " " + name + " schema", reject(await call(name, args)), "schema");
    for (const size of [cap - 1, cap, cap + 1]) {
      const input = atSize(size);
      expect("UTF-8 bytes", Buffer.byteLength(input), size);
      const result = await call("compile", { source: input, diagnostics_only: true });
      expect(where + " source " + size, [result.ok, over(result)], [size <= cap, size > cap]);
      if (result.ok) expect(where + " input hash", result.source_hash, hash(input));
      const compared = await call("impact", { source, against: input });
      expect(where + " against " + size, [compared.ok, over(compared)], [size <= cap, size > cap]);
      const obj = { rooms: [], plan: "屋" };
      obj.plan += "a".repeat(size - Buffer.byteLength(JSON.stringify(obj)));
      const projected = await call("compile", { plan_json: obj, diagnostics_only: true });
      expect(where + " plan_json " + size, [projected.ok, over(projected)], [size <= cap, size > cap]);
    }
    const prefix = "a".repeat(64);
    const svg = await call("compile", { source, accessible: true, annotate: true, acc_id_prefix: prefix });
    expect(
      where + " 64-char prefix",
      svg.output?.includes('aria-labelledby="' + prefix + "-title " + prefix + '-desc"'),
      true,
    );
  }
  for (const [want, body] of budget) {
    const input = 'plan "P" { ' + body + " }";
    const fromCli = cliJson("compile", input);
    expect("CLI " + want, want ? fromCli.diagnostics.some((d) => d.code === want) : fromCli.ok, true);
    for (const [where, call] of [
      ["worker", hosted],
      ["stdio", stdio],
    ]) {
      const r = await call("compile", { source: input, diagnostics_only: true });
      expect(where + " " + want, [r.ok, codes(r)], [fromCli.ok, codes(fromCli)]);
    }
  }
  for (const n of [host - 1, host]) {
    const text = atSize(n);
    const r = await hosted("edit", { source: text, ...edit, expected_hash: hash(text) });
    expect("edited text cap " + n, [r.ok, r.reason], [n < host, n === host ? "source-too-large" : undefined]);
  }
  const large = atSize(local - 10);
  const r = await stdio("edit", { source: large, ...edit, expected_hash: hash(large) });
  expect("edit step meter", [r.ok, r.reason, "source" in r], [false, "step-limit", false]);
  // Relative rooms repeat their predecessors in the impact report (see mcp/test/tools.test.ts).
  const id = (n) => "id" + n + "r".repeat(900);
  const chain =
    'plan "Row" { ' +
    Array.from(
      { length: 140 },
      (_, n) => "room id=" + id(n) + (n ? " right-of " + id(n - 1) + " size 900x900" : " at (0,0) size 3000x900"),
    ).join("\n") +
    " }";
  const report = await stdio("edit", { source: chain, ...edit, room: id(0), expected_hash: hash(chain) });
  expect("edit result cap", [report.ok, report.reason, "source" in report], [false, "reply-too-large", false]);
  const ast = await stdio("ast", { source: 'plan "p" {\n' + "let a = [1,2,3,4,5,6,7,8,9]\n".repeat(12500) + "}" });
  expect("AST cap", [ast.ok, ast.error?.includes("4194304"), "ast" in ast], [false, true, false]);
  const tall = 'plan "p" { room at (0,0) size 1000x8000 }';
  for (const width of [255, 256, 4096, 4097]) {
    const p = await stdio("compile", { source: tall, format: "png", width });
    if (p.code === "E_PNG_DEPENDENCY") {
      console.log("Optional PNG renderer missing");
      break;
    }
    expect("PNG " + width, p.ok && p.height <= 4096 && p.width <= 4096 && (width > 256 || p.width === 256), true);
  }
});

// Bound one whole stdio frame including LF. Whitespace is valid around a JSON value.
for (const n of [16 * 1024 * 1024, 16 * 1024 * 1024 + 1]) {
  const line = JSON.stringify({ jsonrpc: "2.0", id: 7, method: "ping" }).padEnd(n - 1) + "\n";
  const child = spawnSync(process.execPath, ["packages/mcp/dist/server.js"], {
    input: line,
    encoding: "utf8",
    timeout: 20000,
  });
  if (child.error) throw child.error;
  expect("stdio frame " + n, [child.status, child.stdout.trim().length > 0], [0, n === 16 * 1024 * 1024]);
}
for (const n of [host - 1, host, host + 1]) {
  const plan = atSize(n);
  const c = cliJson("compile", plan);
  expect("CLI has no Worker cap", c.ok, true);
  for (const route of ["/svg/", "/dxf/"]) {
    const response = await request(route + payload(plan));
    expect(route + " inflated " + n, response.status, n > host ? 413 : 200);
    await response.arrayBuffer();
  }
  const raw = await post("/check", plan, "text/plain");
  expect("/check " + n, raw.status, n > host ? 413 : 200);
  for (const field of ["profile", "graph", "intent", "brief"]) {
    const name = field === "brief" ? "score" : "validate";
    const value = field === "profile" ? "x".repeat(n) : { x: ["x".repeat(n - 10)] };
    if (typeof value !== "string") expect("serialized length", JSON.stringify(value).length, n);
    const answer = await hosted(name, { source, [field]: value });
    expect(field + " " + n, over(answer), n > host);
  }
}
for (const n of [88405, 88406, 88407]) {
  for (const route of ["/svg/", "/dxf/"]) {
    const res = await request(route + "a".repeat(n));
    expect(route + " encoded " + n, res.status, n > 88406 ? 413 : 400);
  }
}
for (const n of [262143, 262144, 262145]) {
  for (const [path, body] of [
    ["/mcp", message("lint", { source })],
    ["/check", { source }],
  ]) {
    const text = JSON.stringify(body);
    const r = await post(path, text + " ".repeat(n - Buffer.byteLength(text)));
    expect(path + " body " + n, r.status, n > 262144 ? 413 : 200);
  }
}
for (const depth of [63, 64, 65]) {
  const extra = JSON.parse("[".repeat(depth - 1) + "0" + "]".repeat(depth - 1));
  const r = await hosted("compile", { plan_json: { rooms: [], extra }, diagnostics_only: true });
  expect("object depth " + depth, over(r), depth > 64);
}
for (const count of [7, 8, 9]) {
  let charges = 0;
  const batch = Array.from({ length: count }, (_, i) => message("lint", { source }, i + 1));
  const res = await rpc(batch, { RATE_MCP: { limit: async () => ({ success: ++charges <= 8 }) } });
  const answer = await res.json();
  expect("batch " + count, [res.status, answer.length, charges], count > 8 ? [400, undefined, 1] : [200, count, count]);
}
const limited = { limit: async () => ({ success: false }) };
for (const r of [
  await rpc(message("lint", { source }), { RATE_MCP: limited }),
  await post("/check", source, "text/plain", { RATE_CHECK: limited }),
  await request("/svg/" + payload(source), {}, { RATE_SVG: limited }),
]) {
  expect("mock rate refusal", [r.status, r.headers.get("retry-after")], [429, "60"]);
}
for (const [body, status] of [
  ["{", 400],
  ["[]", 400],
  ["null", 400],
  ['{"source":7}', 400],
  [JSON.stringify({ source, strict: 1 }), 400],
  [JSON.stringify({ source, profile: "?" }), 400],
]) {
  expect("invalid /check", (await post("/check", body)).status, status);
}
console.log(JSON.stringify({ checks, failed, peakParentRSSKiB: process.resourceUsage().maxRSS }));
if (failed) process.exitCode = 1;
