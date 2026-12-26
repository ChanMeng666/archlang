import { readFileSync } from "node:fs"; import { dirname, resolve } from "node:path";
import { adaptPlan, buildMesh, drawView } from "../../packages/archlang-3d/src/index.ts";
import { clearCache } from "../../src/index.ts";
import { makeNodeWorld } from "../../src/cli/io.ts";
const G = globalThis as any; const root = process.cwd();
const rows = JSON.parse(readFileSync(process.argv[2]!, "utf8"));
const only = process.argv[3];
for (const r of rows) { if (r.kind !== "arch" || !r.both || (only && !r.name.includes(only))) continue;
  const src = readFileSync(resolve(root, r.name), "utf8"); const world = makeNodeWorld(dirname(resolve(root, r.name)), root);
  const get = (m: any) => { G.__ARCH_JAMBS = m; clearCache(); const a: any = adaptPlan(src, { world }); if (!a.ok) return { refusal: a.refusal };
    const mesh: any = buildMesh(a.scene); const el: any = {}; for (const side of ["north", "south", "east", "west"]) { const d: any = drawView(src, { kind: "elevation", side } as any, { world }); el[side] = d.ok ? (d.svg ?? JSON.stringify(d)) : "refused " + d.refusal.code; }
    const dxf = "";
    return { ops: Object.fromEntries(a.scene.storeys?.flatMap((s: any) => s.openings.map((o: any) => [s.level + ":" + o.id, o])) ?? []), scene: a.scene, mesh, el, led: [...(a.scene.assumptions ?? a.scene.ledger ?? []), ...(mesh.ledger ?? mesh.assumptions ?? [])] }; };
  const off: any = get(undefined);
  if (off.refusal) { console.log(r.name, off.refusal.code); continue; }
  for (const [n, m] of Object.entries({ door: { door: "parallel" }, both: { door: "parallel", opening: "parallel" }, clear: { door: "clear", opening: "clear" } })) { const on: any = get(m);
    const nk = (x: any) => new Map((x.mesh.nodes ?? []).map((q: any) => [`${q.level ?? ""}|${q.kind}|${q.id}|${q.part ?? q.name ?? ""}`, JSON.stringify(q)]));
    const A = nk(off), B = nk(on); const ch = [...B].filter(([k, v]) => A.has(k) && A.get(k) !== v).map(([k]) => k), add = [...B.keys()].filter((k) => !A.has(k)), del = [...A.keys()].filter((k) => !B.has(k));
    const leds = (x: any) => new Set(x.led.map((l: any) => JSON.stringify([l.kind, l.id, l.rule, l.value]))); const la = leds(off), lb = leds(on);
    console.log(r.name, n, `nodes ${A.size}->${B.size} changed ${ch.length}`, ch.slice(0, 8).join(" ; "), "ADD", add.slice(0,6).join(" ; "), "DEL", del.slice(0,6).join(" ; "), "| elev", Object.keys(on.el).filter((s) => on.el[s] !== off.el[s]).join() || "none", Object.values(off.el).map((x: any) => x.startsWith("refused") ? x : "ok").join("/"), "| ledger +", [...lb].filter((x: any) => !la.has(x)).slice(0, 5).join(" "), "-", [...la].filter((x: any) => !lb.has(x)).slice(0, 5).join(" ")); } }
