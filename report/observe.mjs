import assert from "node:assert/strict";
import { resolve } from "node:path";

export const main = resolve(process.env.MAIN || ".");
export const merged = resolve(process.env.MERGED || "../hunt32-merged");
export const seed = 32;
export async function load(root) {
  const core = await import(resolve(root, "dist/index.js"));
  const { buildingLight } = await import(resolve(root, "src/analyze/storey-light.ts"));
  return { core, buildingLight };
}
export const base = await load(main);
export const candidate = await load(merged);

export function observe({ core, buildingLight }, source) {
  const { svg, errors } = core.compile(source, { noCache: true });
  assert.deepEqual(errors, [], source);
  const d = core.describe(source);
  const lint = core.lint(source);
  const { ir } = core.resolvePlan(source);
  const [light] = buildingLight([ir], 200);
  const cells = Array.from(svg.matchAll(/>([^<>]*)<\/text>/g), (m) => m[1]);
  const hand = cells.indexOf("HAND");
  assert.ok(hand >= 0, source);
  const rows = {};
  for (let i = hand + 1; /^[WD]\d+$/.test(cells[i]); i += 5) rows[cells[i]] = cells[i + 1];
  assert.equal(Object.keys(rows).length, d.doors.length + d.windows.length);
  const facts = {
    between: [...d.doors, ...(d.openings ?? [])].map((v) => v.between),
    edges: d.access.edges.map(({ between, ambiguous, straddles }) => ({ between, ambiguous, straddles })),
    entrances: d.access.entrances,
    reachable: d.access.rooms.filter((r) => r.reachable).map((r) => r.id),
    windows: d.windows.map((w) => [w.room, w.facing]),
    light: light.windows.map((w) => w.rooms.map((r) => [r.room, r.facing])),
    glazed: [...light.other].filter(([, r]) => r.doors.length).map(([id]) => id),
    rows,
    lint: lint.map((v) => v.code),
  };
  return { facts, svg, d, lint };
}
export function compare(source) {
  const a = observe(base, source),
    b = observe(candidate, source);
  const changed = ["svg", "d", "lint"].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
  return { main: a.facts, merged: b.facts, changed };
}
