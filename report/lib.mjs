// Shared helpers: an in-process MCP client, the library, the CLI, a seeded generator.
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const core = await import(pathToFileURL(join(root, "dist/index.js")).href);
const { createServer } = await import(pathToFileURL(join(root, "packages/mcp/dist/server.js")).href);
const [ct, st] = InMemoryTransport.createLinkedPair();
await createServer().connect(st);
const client = new Client({ name: "hunt", version: "0" });
await client.connect(ct);

/** One MCP tool call, its JSON reply. */
export async function mcp(name, args) {
  const r = await client.callTool({ name, arguments: args });
  const t = r.content.find((c) => c.type === "text")?.text ?? "{}";
  try {
    return JSON.parse(t);
  } catch {
    return { ok: false, raw: t };
  }
}
export const sha = (s) => createHash("sha256").update(s).digest("hex");
const tmp = mkdtempSync(join(tmpdir(), "hunt50-"));
let n = 0;
/** One CLI run on a file holding `source`. `args` may hold "@" for that file. */
export function cli(args, source, second) {
  const f = join(tmp, `p${n++}.arch`);
  writeFileSync(f, source);
  const g = join(tmp, `q${n}.arch`);
  if (second !== undefined) writeFileSync(g, second);
  const r = spawnSync(
    process.execPath,
    [join(root, "dist/cli.js"), ...args.map((a) => (a === "@" ? f : a === "@2" ? g : a))],
    { encoding: "utf8", timeout: 60000 },
  );
  let json;
  try {
    json = JSON.parse(r.stdout);
  } catch {}
  return { code: r.status, out: r.stdout, err: r.stderr, json, file: readFileSync(f, "utf8") };
}
export function rng(seed) {
  let a = (seed * 0x9e3779b9) >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (lo, hi) => lo + Math.floor(next() * (hi - lo + 1)),
    pick: (a) => a[Math.floor(next() * a.length)],
    chance: (p) => next() < p,
  };
}
/** Errors, then warnings (compile and lint), as "CODE". */
export function faults(source) {
  const c = core.compile(source, { noCache: true });
  const errors = c.diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
  const warn = [
    ...c.diagnostics.filter((d) => d.severity !== "error").map((d) => d.code),
    ...(errors.length ? [] : core.lint(source).map((d) => d.code)),
  ];
  return { errors, warn };
}
/** Resolved elements by storey/kind/id, read from the resolver and not from any comparing tool. */
const FIELDS = ["at", "size", "points", "polygon", "poly", "vertices", "outline", "pieces", "facing", "offset", "ref", "from", "to", "close", "closed", "width", "height", "hinge", "swing", "open", "slide", "lift",
  "rotate", "mirror", "thickness", "sill", "head", "label", "labelAt", "uses", "category", "style", "floor", "dir", "status", "material", "clear", "length"];
export function facts(source) {
  const map = new Map();
  const r = core.resolveAll(core.parse(source).plan);
  const pages = r.levels?.length ? r.levels : [{ level: 0, ir: r.ir ?? r.plan }];
  pages.forEach((p, i) => {
    const ir = p.ir ?? p.plan ?? p;
    const count = {};
    for (const e of [...ir.elements.filter((e) => e.kind !== "wall" && e.kind !== "walls"), ...ir.walls]) {
      const f = { authored: e._idAuthored === true };
      for (const k of FIELDS) if (e[k] !== undefined) f[k] = e[k];
      const base = `${p.level ?? p.index ?? i}/${e.kind}/${e.id ?? "?"}`;
      count[base] = (count[base] ?? 0) + 1;
      map.set(count[base] > 1 ? `${base}#${count[base]}` : base, f);
    }
  });
  return map;
}
const tidy = (v) => JSON.stringify(v, (_, x) => (typeof x === "number" ? Math.round(x * 1000) / 1000 : x));
/** Names whose facts differ between two sources; `skip` leaves fields out. */
export function moved(a, b, skip = []) {
  const A = facts(a), B = facts(b), out = [];
  for (const k of new Set([...A.keys(), ...B.keys()])) {
    const x = A.get(k), y = B.get(k);
    if (!x || !y) { out.push({ k, change: x ? "removed" : "added", authored: (x ?? y).authored }); continue; }
    const fields = [...new Set([...Object.keys(x), ...Object.keys(y)])].filter((f) => !skip.includes(f) && tidy(x[f]) !== tidy(y[f]));
    if (fields.length) out.push({ k, change: fields.join(","), authored: x.authored || y.authored });
  }
  return out;
}
