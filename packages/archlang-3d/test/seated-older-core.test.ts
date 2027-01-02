/**
 * On a core with no `symbolSeating` (an older one the peer range still allows; the read is feature-detected), a
 * symbol that draws its own seats stands as a grey box over its footprint and is ledgered
 * `furniture-seats-not-read`, one row a piece (card RM9.934).
 * Vitest requires a missing namespace export to be set to undefined explicitly. Keep this module mock in its own file.
 */
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { WORLD } from "./corpus.js";

vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return { ...core, symbolSeating: undefined };
});

/** Every family whose symbol draws its own seats. */
const SEATED = [
  "dining_table",
  "meeting_table",
  "outdoor_table",
  "workstation",
  "reception_desk",
  "bar_counter",
  "vanity",
  "piano",
  "picnic_table",
];
const plan = `plan "older" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,12000) (0,12000) close }
  room id=hall at (0,0) size 12000x12000
  ${[...SEATED, "dining_table", "table"]
    .map((f, i) => `furniture ${f} at (${500 + 3000 * (i % 4)},${500 + 3000 * Math.floor(i / 4)}) size 2000x1400`)
    .join("\n  ")}
}`;

describe("seated furniture on a core without `symbolSeating` (card RM9.934)", () => {
  it("stands each piece as a grey box over its footprint, with one ledger row each, and no other piece", async () => {
    expect((await import("@chanmeng666/archlang")).symbolSeating).toBeUndefined();
    const r = adaptPlan(plan, { world: WORLD });
    if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
    const pieces = r.scene.levels[0]?.furniture ?? [];
    expect(pieces.map((f) => [f.category, f.asset])).toEqual([
      ...[...SEATED, "dining_table"].map((f) => [f, "greybox"]),
      ["table", "t0:table"],
    ]);
    const seated = pieces.slice(0, -1);
    const rows = seated.map((f) => ({
      kind: "furniture",
      id: f.id,
      field: "asset",
      value: "greybox",
      provenance: "default",
      rule: "furniture-seats-not-read",
    }));
    expect(r.scene.meta.assumptions.filter((a) => a.rule === "furniture-seats-not-read")).toEqual(rows);
    const mesh = buildMesh(r.scene);
    expect(mesh.assumptions.filter((a) => a.rule === "furniture-seats-not-read")).toEqual(rows);
    for (const f of seated) {
      const node = mesh.nodes.find((n) => n.kind === "furniture" && n.id === f.id);
      expect(node?.shells, f.id).toHaveLength(1);
      const p = node?.shells[0]?.positions ?? [];
      const span = [0, 1, 2].map((k) => {
        const v = Array.from(p).filter((_, i) => i % 3 === k);
        return Math.max(...v) - Math.min(...v);
      });
      expect([span[0], span[2]], f.id).toEqual([2_000_000, 1_400_000]);
      expect(span[1], f.id).toBeGreaterThan(0);
    }
  });
});
