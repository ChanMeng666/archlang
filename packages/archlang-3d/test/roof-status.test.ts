import { carriedRoofs } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, type Assumption, buildMesh, buildScene3D, drawView, validateScene3D } from "../src/index.js";
import { writeGlb } from "../src/glb/write.js";
import { roofPlan } from "../src/roofplan/plan.js";
import { orientations } from "./attic-plans.js";
import { outlined, outlines } from "./outline-plans.js";

const shell = "wall id=house exterior thickness 200 { (600,600) (7400,600) (7400,5400) (600,5400) close }";
const ring = "polygon (0,0) (8000,0) (8000,6000) (0,6000)";
const old = `roof ${ring} ridge x pitch 26 eaves 1600 status demolish`;
const fresh = `roof ${ring} ridge x pitch 30 eaves 2000 status new`;
const cut = "section A (-10000,3000)->(10000,3000) look north";
const house = (cover: string) => `plan "Re-roof" {
  units mm
  height 2700
  ${cut}
  ${shell}
  wall id=flue partition thickness 120 height 5000 { (2700,2750) (3300,2750) (3300,3250) (2700,3250) close }
  window id=w on house at 2200 width 1000 sill 400 head 2500
  column id=post at (1200,900) size 200x200
  ${cover}
}`;

function pair(first: boolean, transform: (x: number, y: number) => number[]) {
  const cover = first ? [old, fresh] : [fresh, old];
  const source = house(`${cover.join("\n")}
  roof_window id=gone at (1800,1600) width 700 length 900 status demolish
  roof_window id=light at (5800,1600) width 700 length 900 roof roof_${first ? 2 : 1} status new`);
  return source
    .replaceAll("ridge x", transform(1, 0)[0] ? "ridge x" : "ridge y")
    .replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${transform(+x, +y)})`)
    .replace("look north", transform(1, 0)[0] ? "look north" : "look east");
}

// Keep the source offsets of everything that stays. A roof has no id= clause:
// the first roof in the control has to be called roof_1, even when it was second.
const alone = (source: string) =>
  source.replace(/^.*status demolish.*$/gm, (line) => " ".repeat(line.length)).replace("roof roof_2", "roof roof_1");

function built(source: string) {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  return { scene: r.scene, storeys: r.storeys, mesh: buildMesh(r.scene) };
}

const omitted = (a: Assumption) => a.rule === "roof-demolish-omitted";
const withoutNote = <T extends { assumptions: Assumption[] }>(a: T) => ({
  ...a,
  assumptions: a.assumptions.filter((row) => !omitted(row)),
});

async function compare(source: string, second = false, removed = 1) {
  const control = alone(source);
  const { scene, mesh, storeys } = built(source);
  const want = built(control);
  // Only the control changes names. Compare every byte of the GLB with those names,
  // including node extras. Keep the scene's original ids and all its byte spans.
  const named = (value: unknown) => {
    const json = JSON.stringify(value);
    return second ? json.replaceAll("roof_1", "roof_2") : json;
  };
  const rows = scene.meta.assumptions.filter(omitted);
  expect(rows).toHaveLength(removed);
  expect(mesh.assumptions.filter(omitted)).toEqual(rows);
  expect(JSON.stringify({ ...scene, meta: withoutNote(scene.meta) })).toBe(named(want.scene));
  expect(JSON.stringify(withoutNote(mesh))).toBe(named(want.mesh));
  const glb = await writeGlb(second ? JSON.parse(named(want.mesh)) : want.mesh);
  expect(Buffer.compare(await writeGlb(mesh), glb)).toBe(0);
  expect(JSON.stringify(roofPlan(scene))).toBe(named(roofPlan(want.scene)));
  for (const view of [{ kind: "section" }, { kind: "elevation", side: "west" }, { kind: "roof-plan" }] as const) {
    const sheet = drawView(source, view);
    const expected = drawView(control, view);
    if (!sheet.ok) {
      expect(view.kind).toBe("roof-plan");
      expect(sheet.refusal.code).toBe("E3D_NO_ROOF");
      expect(sheet).toEqual(expected);
      continue;
    }
    expect(sheet.assumptions.filter(omitted)).toEqual(rows);
    expect(JSON.stringify(withoutNote(sheet))).toBe(named(expected));
  }
  return { scene, mesh, storeys, rows };
}

describe("a roof marked for demolition leaves only its ledger row", () => {
  for (const [name, transform] of orientations) {
    for (const first of [true, false]) {
      it(`${name}, 26 degrees out ${first ? "before" : "after"} 30 degrees in`, async () => {
        const { scene, mesh, rows } = await compare(pair(first, transform), first);
        const keep = first ? "roof_2" : "roof_1";
        expect(rows).toMatchObject([
          { id: first ? "roof_1" : "roof_2", field: "status(L1)", value: expect.stringContaining("omitted") },
        ]);
        expect(scene.levels[0]?.roofWindows).toMatchObject([{ id: "light", roof: keep }]);
        expect(mesh.assumptions.filter((r) => r.rule === "roof-opened-for-chimney")).toMatchObject([{ id: keep }]);
        const plan = roofPlan(scene);
        if (!("windows" in plan)) throw new Error("no roof plan");
        expect(plan.windows.map((w) => w.id)).toEqual(["light", "light", "light", "light"]);
        expect(plan.hiddenWindows).toEqual([]);
        expect(plan.meetings).toEqual([]);
      });
    }
  }

  it("restores the assumed flat roof and leaves no roof plan", async () => {
    const { mesh } = await compare(house(old));
    expect(mesh.nodes.filter((n) => n.kind === "roof")).toMatchObject([{ id: "roof", extras: { form: "flat" } }]);
    expect(mesh.assumptions.some((a) => a.rule === "roof-default-footprint")).toBe(true);
  });

  it("drops the hips but keeps the existing gable", async () => {
    const hips = old.replace("ridge x", "edges eave eave eave eave");
    await compare(house(`${fresh.replace("new", "existing")}\n${hips}`));
  });

  it("a higher demolished roof cannot hide the remaining skylight", async () => {
    const high = old.replace("eaves 1600", "eaves 6000");
    const { scene } = await compare(
      house(`${fresh}\n${high}
      roof_window id=light at (5800,1600) width 700 length 900 roof roof_1`),
    );
    const plan = roofPlan(scene);
    if (!("windows" in plan)) throw new Error("no roof plan");
    expect(plan.windows).toHaveLength(4);
    expect(plan.hiddenWindows).toEqual([]);
  });

  it("leaves a standing outline alone on a core roof with no status", async () => {
    const { scene } = await compare(house(`roof overhang 300\n${old}`));
    expect(scene.levels[0]?.roofs).toMatchObject([{ id: "roof_1", form: "flat" }]);
  });

  it("a distant demolished outline cannot enlarge the roof sheet", async () => {
    await compare(house(`${fresh}\nroof polygon (-90000,0) (0,0) (0,90000) status demolish`));
  });

  const top = `roof polygon ${outlines.all}`;
  const attic = outlined(orientations[0][1], outlines.all)
    .replace("north up", `north up\n${cut}`)
    .replace("roof overhang", `${old}\n      roof overhang`);

  it("the lower gable still reaches the attic through a demolished outline, even without headroom facts", async () => {
    const { scene, storeys, rows } = await compare(attic.replace(top, `${top} status demolish`), true, 2);
    expect(rows.map((r) => [r.id, r.field])).toEqual([
      ["roof_1", "status(L1)"],
      ["roof_1", "status(L2)"],
    ]);
    const carried = carriedRoofs(storeys.map((s) => s.ir));
    const bare = buildScene3D(storeys, { coreVersion: "unknown", carried });
    for (const s of [scene, bare]) {
      expect(s.levels[0]?.roofs.map((r) => r.id)).toEqual(["roof_2"]);
      expect(s.levels[1]?.carried).toMatchObject([{ level: 1, roof: 0 }]);
      expect(s.levels[1]?.roofs).toEqual([]);
    }
  });

  it("keeps roof ids local to each storey when both replace a roof", async () => {
    const { scene } = await compare(attic.replace(top, `${old}\n      ${fresh}`), true, 2);
    expect(scene.levels.map((l) => l.roofs.map((r) => r.id))).toEqual([["roof_2"], ["roof_2"]]);
  });
});
