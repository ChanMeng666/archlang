/**
 * On a core with no `carriedRoofs` (card RM9.199's export, not in a published core when the 3D package first
 * read it; the read is feature-detected), issue #1731's attic stands as it did before card RM9.77's
 * cross-storey part: the Scene3D carries no roof onto it, its gable walls keep the storey's height, it gets
 * its default flat roof, and the ledger says the roof of the upper floor is not read over it. The mock stands
 * for that core: every export is the core's own except `carriedRoofs`, which is `undefined`, as it reads off
 * an older core's namespace (vitest refuses a read of an export a mock leaves out, so it is set, not dropped).
 * A module mock, so this case lives in its own file.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { adaptPlan, buildMesh } from "../src/index.js";
import { WORLD } from "./corpus.js";
import { orientations } from "./attic-plans.js";
import { outlined, outlinedAttic, outlines } from "./outline-plans.js";

const mode = vi.hoisted(() => ({ current: false }));
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    get carriedRoofs() {
      return mode.current ? core.carriedRoofs : undefined;
    },
  };
});

function meshOf(src: string, current: boolean) {
  mode.current = current;
  try {
    const r = adaptPlan(src, { world: WORLD });
    if (!r.ok) throw new Error(r.refusal.message);
    return buildMesh(r.scene);
  } finally {
    mode.current = false;
  }
}

const ATTIC = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs", "gable-attic.arch"),
  "utf8",
);

describe("issue #1731's attic on a core without `carriedRoofs` (card RM9.77)", () => {
  it("the outline keeps the entire older mesh, while the same attic without it changes", () => {
    const src = outlinedAttic(ATTIC);
    expect(meshOf(src, true)).toStrictEqual(meshOf(src, false));
    expect(meshOf(ATTIC, true)).not.toStrictEqual(meshOf(ATTIC, false));
  }, 60_000);

  for (const [name, transform] of orientations) {
    it(`${name}, only a complete outline keeps both gables as on the older core`, () => {
      for (const [which, ring] of Object.entries(outlines)) {
        const src = outlined(transform, ring);
        const current = meshOf(src, true);
        const old = meshOf(src, false);
        if (which === "all") expect(current).toStrictEqual(old);
        else expect(current.nodes, which).not.toStrictEqual(old.nodes);
      }
    }, 60_000);
  }

  it("builds the attic as it stands, with its flat roof, and ledgers the roof below as not read", async () => {
    expect((await import("@chanmeng666/archlang")).carriedRoofs).toBeUndefined();
    const r = adaptPlan(ATTIC, { world: WORLD });
    if (!r.ok) throw new Error(`refused: ${r.refusal.code}`);
    expect(r.scene.levels.some((l) => "carried" in l)).toBe(false);
    const mesh = buildMesh(r.scene);
    const gw = mesh.nodes.find((n) => n.key === "L3/wall:gw");
    const zs = (gw?.shells ?? []).flatMap((s) => s.positions.filter((_, i) => i % 3 === 1));
    expect([Math.min(...zs), Math.max(...zs)]).toEqual([2_570_000, 4_070_000]);
    expect(mesh.nodes.find((n) => n.key === "L3/roof:roof")?.hidden).toBe(true);
    expect(
      mesh.assumptions.filter((a) => a.rule === "roof-over-storey-above-not-read").map((a) => [a.id, a.field]),
    ).toEqual([["roof_1", "over(L3)"]]);
    expect(mesh.assumptions.filter((a) => a.rule === "roof-over-storey-above")).toEqual([]);
  }, 60_000);
});
