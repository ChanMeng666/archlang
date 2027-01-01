// Shared harness. A claim file is report/claims/<name>.mjs and calls claim(...) at top level.
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as arch from "../dist/index.js";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const CLI = join(ROOT, "dist/cli.js");
export { arch };
const norm = (s) => s.replace(/\s+/g, " ").trim();
const pages = new Map();
export const page = (p) => {
  if (!pages.has(p)) pages.set(p, readFileSync(join(ROOT, p), "utf8"));
  return pages.get(p);
};
// Line of a quotation in a page, whitespace-insensitive. Throws if the page no longer says it.
const index = new Map();
export function lineOf(p, quote) {
  if (!index.has(p)) {
    const t = page(p); let s = ""; const at = []; let line = 1, sp = true;
    for (const c of t) {
      if (/\s/.test(c)) { if (!sp) { s += " "; at.push(line); sp = true; } } else { s += c; for (let i = 0; i < c.length; i++) at.push(line); sp = false; }
      if (c === "\n") line++;
    }
    index.set(p, { s, at });
  }
  const { s, at } = index.get(p); const i = s.indexOf(norm(quote));
  if (i < 0) throw Error(`quote not found in ${p}: ${quote}`);
  return at[i];
}
const claims = [];
// claim(page, exact quote, test, { finding }) : test returns true (holds) or anything else (the observed value).
// Return hold(cond, observed) to report what was seen. `finding` marks a claim known to fail.
export const claim = (p, quote, test, opt = {}) => claims.push({ p, quote, test, ...opt });
export const hold = (cond, seen) => (cond ? true : { seen });
// --- in-process helpers; each takes source text
const wrap = (b) => (/^\s*(plan|import|component|#)/.test(b) ? b : `plan "P" {\n${b}\n}`);
export const comp = (b, o) => arch.compile(wrap(b), o);
export const desc = (b, o) => arch.describe(wrap(b), o);
export const lint = (b, o) => arch.lint(wrap(b), o).map((d) => d.code);
export const codes = (b, o) => comp(b, o).diagnostics.map((d) => d.code);
export const errs = (b, o) => comp(b, o).diagnostics.filter((d) => d.severity === "error").map((d) => d.code);
export const msgs = (b, o) => [...comp(b, o).diagnostics, ...arch.lint(wrap(b), o)].map((d) => `${d.code}: ${d.message} ${(d.hints ?? []).join(" ")}`);
export const ok = (b, o) => errs(b, o).length === 0;
export const svg = (b, o) => comp(b, o).svg;
// --- CLI in a fresh empty directory. files: {name: text}. Returns {code, out, err, json, dir, read(name), ls()}
export function cli(args, { stdin = "", files = {}, env = {}, dir } = {}) {
  dir ??= mkdtempSync(join(tmpdir(), "h55-"));
  for (const [n, t] of Object.entries(files)) { mkdirSync(dirname(join(dir, n)), { recursive: true }); writeFileSync(join(dir, n), t); }
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd: dir, input: stdin, encoding: "utf8", timeout: 60000, maxBuffer: 1 << 28, env: { ...process.env, ...env } });
  let json; try { json = JSON.parse(r.stdout); } catch {}
  return { code: r.status, out: r.stdout, err: r.stderr, json, dir, read: (n) => readFileSync(join(dir, n), "utf8"), has: (n) => existsSync(join(dir, n)), ls: () => readdirSync(dir) };
}
export async function report(shard = 0, of = 1) {
  const rows = [];
  for (const [n, c] of claims.entries()) {
    if (n % of !== shard) continue;
    let line = 0, r;
    try { line = lineOf(c.p, c.quote); r = await c.test(); } catch (e) { r = { threw: String(e?.message ?? e).slice(0, 400) }; }
    rows.push({ page: c.p, line, quote: norm(c.quote), ok: r === true, seen: r === true ? undefined : r, finding: c.finding });
  }
  return rows;
}
// The n-th ```arch fence of a page (0-based), as source text. Skips fences without a plan.
export const fence = (p, n = 0) => [...page(p).matchAll(/^( *)```arch[^\n]*\n([\s\S]*?)^ *```/gm)].map((m) => m[2]).filter((t) => /plan "/.test(t))[n];
