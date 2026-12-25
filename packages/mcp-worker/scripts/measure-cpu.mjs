// Measure the hosted Worker's per-tool handler time over examples/ (docs/adr/0026-hosted-mcp-worker.md).
//
//   npm run build && npm -w packages/mcp-worker run build
//   cd packages/mcp-worker && wrangler dev --local --port 8917 --var MEASURE_CPU:1
//   node packages/mcp-worker/scripts/measure-cpu.mjs --base http://127.0.0.1:8917 [--reps 7]
//     [--tools reroll,lint]   only these tools (default: all, with initialize, tools/list and /svg/)
//     [--plans a.arch,b.arch] these files instead of examples/, the synthetic grids and the floods
//
// The Worker takes 600 messages a minute from one address, locally too, and answers 429 past that:
// the script then waits out `retry-after` and asks again, so a full run takes minutes. The refused
// request is not a sample.
//
// With MEASURE_CPU=1 the Worker reports its own handler time in `x-archlang-handler-ms`
// (performance.now() around the handler, body included). Where the runtime freezes that clock
// during pure computation the header reads ~0, so the client-side wall time of the same request
// is recorded too and the table says which one it used. Local `wrangler dev` runs the same workerd
// as production on a different CPU: treat the numbers as a ranking and an order of magnitude,
// and confirm on mcp.archlang.uk (workers.dev is off) with the dashboard's CPU-time percentiles
// before choosing a plan.
//
// Zero dependencies; it never prints a source.
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { encodePlanHash } from "../../../src/cli/share-codec.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : dflt;
};
const BASE = (opt("--base", "http://127.0.0.1:8917") ?? "").replace(/\/+$/, "");
const REPS = Number(opt("--reps", "7"));
const list = (name) => {
  if (!args.includes(name)) return undefined;
  const xs = (opt(name) ?? "").split(",").filter(Boolean);
  if (!xs.length) throw new Error(`${name} needs at least one name`);
  return xs;
};
const ONLY = list("--tools");
const PLANS = list("--plans");

const examples = PLANS
  ? PLANS.map((f) => ({ name: basename(f), source: readFileSync(f, "utf8") }))
  : readdirSync(join(REPO, "examples"))
      .filter((f) => f.endsWith(".arch"))
      .sort()
      .map((f) => ({ name: f, source: readFileSync(join(REPO, "examples", f), "utf8") }));

/** A synthetic plan of about `kb` KB: a grid of rooms joined by doors, to see how cost scales. */
function synthetic(kb) {
  const rows = [];
  let i = 0;
  let text = 'plan "Synthetic" {\n  units mm\n';
  while (text.length < kb * 1024 - 200) {
    const x = (i % 20) * 4000;
    const y = Math.floor(i / 20) * 3000;
    const line = `  room id=r${i} at (${x},${y}) size 4000x3000 label "Room ${i}"\n`;
    rows.push(line);
    text += line;
    i++;
  }
  return { kind: "synthetic", name: `synthetic-${kb}kb (${i} rooms)`, source: `${text}}\n` };
}
const SYNTH = PLANS ? [] : [8, 16, 32, 60].map(synthetic);

/**
 * Diagnostic floods (EH1.11, S-F1): sources at (or near) the Worker's 64 KiB cap that each raise thousands
 * of diagnostics, which cost a quadratic line/column scan before the line-start table and the
 * 500-diagnostic cap. One row each in a second table.
 */
function flood(name, unit, kb = 64) {
  const head = 'plan "Flood" {\n';
  const tail = "\n}\n";
  const room = kb * 1024 - head.length - tail.length;
  return {
    kind: "flood",
    name: `flood: ${name}`,
    source: head + unit.repeat(Math.ceil(room / unit.length)).slice(0, room) + tail,
  };
}
const ALL_FLOODS = [
  flood("@ (one per byte)", "@"),
  // JSON escapes a NUL as six bytes, so 40 KiB keeps the request body under BODY_CAP_BYTES.
  flood("NUL (one per byte, 40 KiB)", "\u0000", 40),
  flood("room with a stray word", "room at (0,0) size 1x1 zzz\n"),
  flood('unclosed zone "a" {', 'zone "a" {\n'),
  flood("let a = 1 (E_REDEF)", "let a = 1\n"),
  flood("1 / 0 in a loop", "for i in 0..600 { let x = 1 / 0 }\n"),
  // `ast`: depth multiplies a tree's size (response cap, AST_RESPONSE_CAP_BYTES).
  flood("250-deep nested list (ast size)", `let b = ${"[".repeat(250)}1${"]".repeat(250)}\n`),
  flood("250-term sum (ast size)", `let b = ${"1+".repeat(250)}1\n`),
  flood("120-deep nested if (ast size)", `${"if true { ".repeat(120)}${"}".repeat(120)}\n`),
];
const FLOODS = PLANS ? [] : ALL_FLOODS;
const FLOOD_TOOLS = ["compile", "describe", "lint", "validate", "fmt", "ast"].filter((t) => !ONLY || ONLY.includes(t));

const HEADERS = { "content-type": "application/json", accept: "application/json, text/event-stream" };
let nextId = 1;

async function timed(url, init) {
  let t0;
  let res;
  let body;
  // The limit's window is a minute, so a third refusal in a row is not this script's own pace.
  for (let attempt = 1; ; attempt++) {
    t0 = performance.now();
    res = await fetch(url, init);
    body = await res.text();
    if (res.status !== 429 || attempt === 3) break;
    const seconds = Math.min(Number(res.headers.get("retry-after")) || 60, 120);
    await new Promise((done) => setTimeout(done, 1000 * seconds));
  }
  const wall = performance.now() - t0;
  const handler = Number(res.headers.get("x-archlang-handler-ms") ?? Number.NaN);
  return { status: res.status, body, wall, handler };
}

const rpc = (method, params) =>
  timed(`${BASE}/mcp`, {
    method: "POST",
    headers: HEADERS,
    body: JSON.stringify({ jsonrpc: "2.0", id: nextId++, method, params }),
  });
const call = (name, a) => rpc("tools/call", { name, arguments: a });

/** `edit`'s arguments for `s`: its first root room with a plain width, 100 mm wider (else a refusal, measured too). */
const editArgs = (s) => {
  const [, room = "none", old = "1000"] = /^ {2}room id=(\w+) at .*? size (\d+)/m.exec(s) ?? [];
  const expected_hash = createHash("sha256").update(s, "utf8").digest("hex");
  return { source: s, expected_hash, room, set: `size.w=${Number(old) + 100}`, old };
};

const TOOLS = {
  compile: (s) => call("compile", { source: s }),
  describe: (s) => call("describe", { source: s }),
  lint: (s) => call("lint", { source: s }),
  validate: (s) => call("validate", { source: s, strict: true }),
  score: (s) => call("score", { source: s, brief: {} }),
  repair: (s) => call("repair", { source: s }),
  fix: (s) => call("fix", { source: s }),
  finish: (s) => call("finish", { source: s }),
  suggest: (s) => call("suggest", { source: s }),
  complete: (s) => call("complete", { source: s, at: Math.floor(s.length / 2) }),
  link: (s) => call("link", { source: s }),
  impact: (s) => call("impact", { source: s, against: s }),
  edit: (s) => call("edit", editArgs(s)),
  reroll: (s) => call("reroll", { source: s }),
  fmt: (s) => call("fmt", { source: s }),
  ast: (s) => call("ast", { source: s }),
};
for (const t of ONLY ?? [])
  if (!(t in TOOLS)) throw new Error(`--tools: no ${t}; one of ${Object.keys(TOOLS).join(", ")}`);
const RUN = Object.entries(TOOLS).filter(([t]) => !ONLY || ONLY.includes(t));

const samples = {}; // key -> [{ms, label, kind}], kind unset for a corpus plan
const dxfBytes = new Map(); // plan -> the bytes of its /dxf/ file
let clock = "handler";
const NO_PLAN = { name: "-" };
const record = (key, r, { name: label, kind }) => {
  // 422 is /svg/'s and /dxf/'s answer for a plan that does not compile (imports.arch needs a World): measured too.
  if (r.status !== 200 && r.status !== 422) throw new Error(`${key} on ${label}: HTTP ${r.status}`);
  const ms = Number.isFinite(r.handler) && r.handler > 0 ? r.handler : r.wall;
  if (!(Number.isFinite(r.handler) && r.handler > 0)) clock = "wall";
  samples[key] = [...(samples[key] ?? []), { ms, label, kind }];
};

const pct = (xs, p) => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)] ?? Number.NaN;
};

async function main() {
  // Warm the isolate once so the first sample is not module start-up.
  await rpc("initialize", {
    protocolVersion: "2025-06-18",
    capabilities: {},
    clientInfo: { name: "measure", version: "0" },
  });
  for (let r = 0; r < (ONLY ? 0 : REPS); r++) {
    record(
      "initialize",
      await rpc("initialize", {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "m", version: "0" },
      }),
      NO_PLAN,
    );
    record("tools/list", await rpc("tools/list", {}), NO_PLAN);
  }
  for (const ex of [...examples, ...SYNTH]) {
    const reps = ex.kind === "synthetic" ? Math.min(3, REPS) : REPS;
    for (const [tool, run] of RUN) {
      for (let r = 0; r < reps; r++) record(tool, await run(ex.source), ex);
    }
    // /svg/: each repetition a distinct payload (a trailing comment), so every one is a cache miss.
    for (let r = 0; r < (ONLY ? 0 : reps); r++) {
      const src = `${ex.source}\n# measure ${r} ${Date.now()}\n`;
      record("GET /svg/ (miss)", await timed(`${BASE}/svg/${encodePlanHash(src)}`), ex);
    }
    // /dxf/: the same, every repetition a cache miss; the file's size is kept beside its time.
    for (let r = 0; r < (ONLY ? 0 : reps); r++) {
      const src = `${ex.source}\n# measure dxf ${r} ${Date.now()}\n`;
      const res = await timed(`${BASE}/dxf/${encodePlanHash(src)}`);
      record("GET /dxf/ (miss)", res, ex);
      if (res.status === 200) dxfBytes.set(ex.name, Buffer.byteLength(res.body));
    }
  }

  for (const fl of FLOODS) {
    for (const tool of FLOOD_TOOLS) {
      for (let r = 0; r < Math.min(3, REPS); r++) record(tool, await TOOLS[tool](fl.source), fl);
    }
  }

  const corpusOnly = (key) => samples[key].filter((s) => !s.kind);
  const rows = Object.keys(samples).map((key) => {
    const all = corpusOnly(key).map((s) => s.ms);
    const worst = corpusOnly(key).reduce((a, b) => (b.ms > a.ms ? b : a), { ms: -1, label: "" });
    const synth = SYNTH.map((sy) => {
      const xs = samples[key].filter((s) => s.label === sy.name).map((s) => s.ms);
      return xs.length ? pct(xs, 50).toFixed(1) : "-";
    });
    return { key, p50: pct(all, 50), p95: pct(all, 95), max: worst.ms, worst: worst.label, synth };
  });
  const f = (n) => n.toFixed(2);
  console.log(
    `clock: ${clock === "handler" ? "x-archlang-handler-ms (inside the Worker)" : "client wall time (handler clock read 0)"}`,
  );
  console.log(
    `corpus: ${examples.length} ${PLANS ? "plans" : "examples"} × ${REPS} reps${SYNTH.length ? `; synthetic p50 at ${SYNTH.map((s) => s.name).join(", ")}` : ""}`,
  );
  console.log("");
  console.log(
    `| tool | p50 ms | p95 ms | max ms | ${["slowest example", ...SYNTH.map((s) => s.name.split(" ")[0])].join(" | ")} |`,
  );
  console.log(`|---|---:|---:|---:|${["---", ...SYNTH.map(() => "---:")].join("|")}|`);
  for (const r of rows)
    console.log(`| ${r.key} | ${f(r.p50)} | ${f(r.p95)} | ${f(r.max)} | ${[r.worst, ...r.synth].join(" | ")} |`);

  // The /dxf/ response sizes: the largest example's file and each synthetic plan's.
  const largest = [...dxfBytes].filter(([n]) => examples.some((e) => e.name === n)).sort((a, b) => b[1] - a[1])[0];
  console.log("");
  console.log("| /dxf/ file | bytes |");
  console.log("|---|---:|");
  if (largest) console.log(`| largest example (${largest[0]}) | ${largest[1]} |`);
  for (const sy of SYNTH) if (dxfBytes.has(sy.name)) console.log(`| ${sy.name} | ${dxfBytes.get(sy.name)} |`);

  if (!FLOODS.length || !FLOOD_TOOLS.length) return;
  console.log("");
  console.log(`| flood | ${FLOOD_TOOLS.map((t) => `${t} p50 ms`).join(" | ")} |`);
  console.log(`|---|${FLOOD_TOOLS.map(() => "---:").join("|")}|`);
  for (const fl of FLOODS) {
    const cells = FLOOD_TOOLS.map((t) => {
      const xs = samples[t].filter((s) => s.label === fl.name).map((s) => s.ms);
      return xs.length ? pct(xs, 50).toFixed(1) : "-";
    });
    console.log(`| ${fl.name} | ${cells.join(" | ")} |`);
  }
}

await main();
