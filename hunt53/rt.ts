/** Round trip one plan: `.arch` -> Plan JSON (CLI path, imports resolved) -> `.arch`, storey by storey. */
import { compile, describe as describePlan, lint, planJsonToArch } from "../src/index.js";
import { makeNodeWorld } from "../src/cli/io.js";
import { renderArtifact } from "../src/cli/serialize.js";

const NOT = new Set(["ok", "diagnostics", "freedom", "level", "levels"]);
const spanless = (ds: any[]) =>
  ds.map(({ span: _s, line: _l, col: _c, level: _v, fixes, related: _r, ...r }) => ({
    ...r,
    ...(fixes ? { fixes: fixes.map((x: any) => ({ ...x, edits: x.edits.map((e: any) => e.newText) })) } : {}),
  }));
const codes = (ds: any[]) => ds.map((d) => d.code).sort();
const minus = (a: string[], b: string[]) => { const r = [...b]; return a.filter((x) => { const i = r.indexOf(x); if (i < 0) return true; r.splice(i, 1); return false; }); };

export interface Result { id: string; level?: number; state: string; dropped: string[]; parts: string[]; note?: any }

export async function roundTrip(id: string, src: string, dir = "."): Promise<Result[]> {
  const world = makeNodeWorld(dir);
  const drawn: any = compile(src, { world });
  if (drawn.diagnostics.some((d: any) => d.severity === "error")) return [{ id, state: "source-error", dropped: [], parts: [], note: [...new Set(codes(drawn.diagnostics.filter((d: any) => d.severity === "error")))].join() }];
  const out: any = await renderArtifact(src, "json", { _: [] } as any, dir, "all");
  const docs = out.pages ?? (out.bytes ? [{ bytes: out.bytes }] : []);
  if (!docs.length) return [{ id, state: "export-refused", dropped: [], parts: [], note: codes(out.diagnostics).join() }];
  const facts: any = describePlan(src, { world });
  const lints: any[] = lint(src, { world });
  const res: Result[] = [];
  docs.forEach((p: any, i: number) => {
    const rows = (out.dropped ?? []).filter((r: any) => r.level === undefined || r.level === p.level);
    const dropped = [...new Set<string>(rows.map((r: any) => r.clause))].filter((c) => c !== "auto id");
    if (out.droppedKeeps) dropped.push("keep");
    const base = { id, ...(p.level !== undefined ? { level: p.level } : {}), dropped };
    const doc = JSON.parse(p.bytes);
    const conv = planJsonToArch(doc);
    if (conv.source === undefined) { res.push({ ...base, state: "read-refused", parts: [], note: conv.diagnostics[0]?.message }); return; }
    const back: any = compile(conv.source);
    const errs = back.diagnostics.filter((d: any) => d.severity === "error");
    if (errs.length) { res.push({ ...base, state: "back-error", parts: [], note: errs.map((d: any) => `${d.code}: ${d.message}`).slice(0, 3) }); return; }
    const parts: string[] = [], note: any = {};
    if (conv.diagnostics.length) { parts.push("read-warnings"); note.read = conv.diagnostics.map((d) => d.message); }
    if (back.svg !== (out.pages ? drawn.pages[i].svg : drawn.svg)) parts.push("svg");
    const want = out.pages ? facts.levels[i] : facts, got: any = describePlan(conv.source);
    for (const k of new Set([...Object.keys(want), ...Object.keys(got)])) if (!NOT.has(k) && JSON.stringify(want[k]) !== JSON.stringify(got[k])) parts.push(k);
    const wl = lints.filter((d) => !out.pages || d.level === undefined || d.level === p.level), gl: any[] = lint(conv.source);
    if (JSON.stringify(spanless(wl)) !== JSON.stringify(spanless(gl))) {
      const gone = minus(codes(wl), codes(gl)), came = minus(codes(gl), codes(wl));
      parts.push(gone.length || came.length ? "lint-codes" : "lint-text"); note.lint = { gone, came };
    }
    const wc = codes(drawn.diagnostics.filter((d: any) => !out.pages || d.level === undefined || d.level === p.level)), gc = codes(back.diagnostics);
    if (wc.join() !== gc.join()) { parts.push("compile-codes"); note.compile = { gone: minus(wc, gc), came: minus(gc, wc) }; }
    // The second trip must be a fixed point: the same document again.
    const again: any = planToJsonSafe(conv.source);
    if (JSON.stringify(again) !== JSON.stringify(doc)) { parts.push("json"); note.json = firstDiff(doc, again); }
    res.push({ ...base, state: parts.length ? "differs" : "same", parts, ...(Object.keys(note).length ? { note } : {}) });
  });
  return res;
}
import { planToJson } from "../src/index.js";
const planToJsonSafe = (s: string) => planToJson(s).json;
export function firstDiff(a: any, b: any, at = ""): string {
  if (JSON.stringify(a) === JSON.stringify(b)) return "";
  if (typeof a !== "object" || typeof b !== "object" || !a || !b) return `${at}: ${JSON.stringify(a)?.slice(0, 120)} -> ${JSON.stringify(b)?.slice(0, 120)}`;
  const ks = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of ks) { const r = firstDiff(a[k], b[k], `${at}/${k}`); if (r) return r; }
  return `${at}: key order`;
}
