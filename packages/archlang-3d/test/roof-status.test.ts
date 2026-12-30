import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { carriedRoofs, describe as describePlan } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import {
  adaptPlan,
  type Assumption,
  buildMesh,
  buildScene3D,
  type DrawnView,
  drawView,
  validateScene3D,
  type ViewAsk,
} from "../src/index.js";
import { main } from "../src/cli/run.js";
import * as annotation from "../src/drawing/annotate.js";
import * as planSheet from "../src/drawing/plan-sheet.js";
import { writeGlb } from "../src/glb/write.js";
import { roofPlan } from "../src/roofplan/plan.js";
import { orientations } from "./attic-plans.js";
import { crowded, readSheet } from "./drawing-oracle.js";
import { outlined, outlines } from "./outline-plans.js";

vi.mock("@chanmeng666/archlang", async (original) => {
  const core = await original<typeof import("@chanmeng666/archlang")>();
  return { ...core, describe: vi.fn(core.describe) };
});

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

const views = [{ kind: "section" }, { kind: "elevation", side: "west" }, { kind: "roof-plan" }] as const;
const omission = { zh: "未画待拆除的屋面。", en: "Not drawn: roofs to be demolished." };
const flat = {
  zh: "顶层没有屋面，图中的平屋面为假定。",
  en: "The top storey has no roof. The flat one drawn is assumed.",
};
const roofless = {
  zh: "平面图没有写屋面，图中的平屋面为假定。",
  en: "The plan writes no roof over the top storey; the flat one is assumed.",
};
const refused = "no roof remains after demolition, so there is no roof plan to draw";
const words = (n: annotation.Words) => `${n.zh} ${n.en}`;

function onSheet(svg: string, note: annotation.Words) {
  const page = readSheet(svg);
  const found = page.texts.filter((t) => t.text === words(note));
  expect(found).toMatchObject([{ layer: "annotation", anchor: "start" }]);
  const title = page.texts.find((t) => t.text === "Schematic, not for construction");
  expect(found[0]!.y).toBeGreaterThan(title!.y);
  expect(crowded(page)).toEqual([]);
}

// The title block is centred with the drawing. Remove the exact row before layout,
// so the comparison still checks every SVG byte, including all coordinates.
function reflow(source: string, view: ViewAsk, sheet: DrawnView, noRoof: boolean) {
  const adjust = <T extends Pick<annotation.TitleBlock, "notes">>(block: T) => ({
    ...block,
    notes: block.notes
      .filter((n) => words(n) !== words(omission))
      .map((n) => (noRoof && words(n) === words(flat) ? roofless : n)),
  });
  const { layOut } = annotation;
  const { layOutPlan } = planSheet;
  const side = vi.spyOn(annotation, "layOut").mockImplementation((a, ...args) => layOut(adjust(a), ...args));
  const plan = vi
    .spyOn(planSheet, "layOutPlan")
    .mockImplementation((e, a, ...args) => layOutPlan(e, adjust(a), ...args));
  try {
    const r = drawView(source, view);
    if (!r.ok) throw new Error(r.refusal.message);
    expect({ ...r, svg: sheet.svg }).toEqual(sheet);
    return adjust(r);
  } finally {
    side.mockRestore();
    plan.mockRestore();
  }
}

async function compare(source: string, second = false, removed = 1) {
  const control = alone(source);
  const { scene, mesh, storeys } = built(source);
  const want = built(control);
  // Only the control changes names. Compare every byte of the GLB with those names,
  // including node extras. Keep the scene's original ids and all its UTF-16 spans.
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
  const noRoof = want.scene.levels.every((l) => !l.roofs.length);
  for (const view of views) {
    const sheet = drawView(source, view);
    const expected = drawView(control, view);
    if (!sheet.ok) {
      expect(view.kind).toBe("roof-plan");
      expect(sheet.refusal.code).toBe("E3D_NO_ROOF");
      if (expected.ok) throw new Error("the control drew a roof plan");
      expect(sheet).toEqual({
        ...expected,
        refusal: {
          ...expected.refusal,
          message: noRoof ? refused : "no roof planes remain after demolition, so there is no roof plan to draw",
        },
      });
      continue;
    }
    if (!expected.ok) throw new Error(expected.refusal.message);
    expect(sheet.assumptions.filter(omitted)).toEqual(rows);
    expect(sheet.notes.filter((n) => n.en === omission.en)).toEqual([omission]);
    onSheet(sheet.svg, omission);
    if (noRoof) {
      expect(expected.notes).toContainEqual(roofless);
      expect(sheet.notes).toContainEqual(flat);
      onSheet(sheet.svg, flat);
    }
    const adjusted = reflow(source, view, sheet, noRoof);
    expect(JSON.stringify(withoutNote(adjusted))).toBe(named(expected));
  }
  return { scene, mesh, storeys, rows };
}

describe("a roof marked for demolition leaves its ledger row and one drawing note", () => {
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
      }, 60_000);
    }
  }

  it("restores the assumed flat roof and leaves no roof plan", async () => {
    const { mesh } = await compare(house(old));
    expect(mesh.nodes.filter((n) => n.kind === "roof")).toMatchObject([{ id: "roof", extras: { form: "flat" } }]);
    expect(mesh.assumptions.some((a) => a.rule === "roof-default-footprint")).toBe(true);
  }, 60_000);

  it("drops the hips but keeps the existing gable", async () => {
    const hips = old.replace("ridge x", "edges eave eave eave eave");
    await compare(house(`${fresh.replace("new", "existing")}\n${hips}`));
  }, 60_000);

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
  }, 60_000);

  it("leaves a standing outline alone on a core roof with no status", async () => {
    const { scene } = await compare(house(`roof overhang 300\n${old}`));
    expect(scene.levels[0]?.roofs).toMatchObject([{ id: "roof_1", form: "flat" }]);
  }, 60_000);

  it("a distant demolished outline cannot enlarge the roof sheet", async () => {
    await compare(house(`${fresh}\nroof polygon (-90000,0) (0,0) (0,90000) status demolish`));
  }, 60_000);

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
  }, 60_000);

  it("keeps roof ids local to each storey when both replace a roof", async () => {
    const { scene } = await compare(attic.replace(top, `${old}\n      ${fresh}`), true, 2);
    expect(scene.levels.map((l) => l.roofs.map((r) => r.id))).toEqual([["roof_2"], ["roof_2"]]);
  }, 60_000);

  it("reads no headroom for a demolished outline and shares one read across two masked carries", () => {
    const read = vi.mocked(describePlan).mockClear();
    const gone = built(attic.replace(top, `${top} status demolish`));
    expect(gone.scene.levels[1]?.carried).toHaveLength(1);
    expect(read).not.toHaveBeenCalled();

    const masked = outlined(orientations[0][1], outlines.one, true).replace(
      /room id=loft .*/,
      `roof polygon ${outlines.one}
      room id=loft polygon ${outlines.one} label "A" uses storage
      room id=c polygon (4000,500) (8000,500) (8000,5500) (4000,5500) label "B" uses storage`,
    );
    const { scene } = built(masked);
    expect(scene.levels.slice(1).map((l) => l.carried)).toMatchObject([
      [{ level: 1, outlinedRooms: ["loft"] }],
      [{ level: 1, outlinedRooms: ["a"] }],
    ]);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read).toHaveBeenCalledWith(masked, expect.objectContaining({ facts: ["headroom"] }));
  }, 60_000);

  it("names the open wing without guessing which roof covered it", () => {
    const cover = `room id=hall at (600,600) size 6800x4800 uses living
      roof polygon (0,0) (5200,0) (5200,6000) (0,6000) ridge x pitch 30 eaves 2000 status new
      roof polygon (5200,0) (8000,0) (8000,6000) (5200,6000) ridge x pitch 26 eaves 1600 status demolish`;
    const storeys = `plan "Wing" {
      units mm
      ${cut}
      level 1 "Ground" height 2700 {
        ${shell}
        ${cover}
      }
      level 2 "Top" height 2400 {
        wall id=upper exterior thickness 200 { (900,900) (4000,900) (4000,4500) (900,4500) close }
      }
    }`;
    for (const source of [house(cover), storeys]) {
      for (const view of views) {
        const r = drawView(source, view);
        if (!r.ok) throw new Error(r.refusal.message);
        const note =
          view.kind === "roof-plan"
            ? {
                zh: "建筑的部分区域没有屋面。那里的外墙按实线画。",
                en: "Part of the building has no roof. Its outer walls are drawn solid there.",
              }
            : source === storeys
              ? {
                  zh: "“Ground”层的部分区域没有屋面。",
                  en: 'Part of the storey "Ground" has no roof.',
                }
              : { zh: "建筑的部分区域没有屋面。", en: "Part of the building has no roof." };
        expect(r.notes).toContainEqual(note);
        expect(r.notes.some((n) => n.en.includes("writes no roof"))).toBe(false);
        onSheet(r.svg, note);
      }
    }
  }, 60_000);

  it("never blames demolition for a storey whose roof was never written", () => {
    const upper = "wall id=upper exterior thickness 200 { (900,900) (4000,900) (4000,4500) (900,4500) close }";
    const plan = (ground: string, top: string) => `plan "Two" {
      units mm
      ${cut}
      level 1 "Ground" height 2700 {
        ${shell}
        room id=hall at (600,600) size 6800x4800 uses living
        ${ground}
      }
      level 2 "Top" height 2400 {
        ${upper}
        ${top}
      }
    }`;
    const outline = "roof polygon (500,500) (4400,500) (4400,4900) (500,4900) ridge x";
    // The roof goes on the top storey; the ground storey's east end never had one.
    const groundOpen = plan(
      "roof polygon (0,0) (5200,0) (5200,6000) (0,6000) ridge x pitch 30 eaves 2000 status new",
      `${outline} pitch 26 eaves 1600 status demolish
        ${outline} pitch 30 eaves 1600 status new`,
    );
    // The roof goes on the ground storey; the top storey never had one.
    const topOpen = plan(
      "roof polygon (5200,0) (8000,0) (8000,6000) (5200,6000) ridge x pitch 26 eaves 1600 status demolish",
      "",
    );
    const said = (source: string, view: ViewAsk): string[] => {
      const r = drawView(source, view);
      if (!r.ok) throw new Error(r.refusal.message);
      return r.notes.flatMap((n) => [n.en, n.zh]);
    };
    for (const source of [groundOpen, topOpen])
      for (const view of views) {
        if (source === topOpen && view.kind === "roof-plan") continue;
        const notes = said(source, view);
        expect(notes).toContain("Not drawn: roofs to be demolished.");
        expect(notes.filter((n) => /after demolition|remains|拆除后/i.test(n))).toEqual([]);
      }
    const west = views.find((v) => v.kind === "elevation")!;
    expect(said(groundOpen, west)).toContain('Part of the storey "Ground" has no roof.');
    expect(said(topOpen, west)).toContain("The top storey has no roof. The flat one drawn is assumed.");
  }, 60_000);
});

async function cli(source: string, view: ViewAsk) {
  const dir = mkdtempSync(join(tmpdir(), "archlang3d-demolition-"));
  const file = join(dir, "house.arch");
  let svg = "";
  let err = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    svg += String(s);
    return true;
  });
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
  try {
    writeFileSync(file, source);
    const side = view.kind === "elevation" ? ["--side", view.side] : [];
    const code = await main([view.kind, file, ...side, "-o", "-"]);
    return { code, svg, err };
  } finally {
    out.mockRestore();
    stderr.mockRestore();
    rmSync(dir, { recursive: true, force: true });
  }
}

for (const view of views) {
  it(`${view.kind} reports both demolitions once on the sheet and stderr`, async () => {
    const wall = { zh: "未画待拆除的墙。", en: "Not drawn: walls to be demolished." };
    const source = house(`${fresh}\n${old}\nroof overhang 300 status demolish
      wall id=gone partition thickness 100 status demolish { (4000,600) (4000,5400) }`);
    const report = (n: annotation.Words) => `archlang3d: ${view.kind === "roof-plan" ? words(n) : `${n.en} ${n.zh}`}`;
    const { code, svg, err } = await cli(source, view);
    expect(code).toBe(0);
    const texts = readSheet(svg).texts.map((t) => t.text);
    expect(texts[texts.indexOf(words(wall)) + 1]).toBe(words(omission));
    expect(err).toContain(`${report(wall)}\n${report(omission)}\n`);
    for (const n of [wall, omission]) {
      onSheet(svg, n);
      expect(err.split("\n").filter((line) => line.includes(n.en))).toEqual([report(n)]);
    }
    const only = await cli(house(old), view);
    if (view.kind === "roof-plan") {
      expect(only).toEqual({ code: 2, svg: "", err: `archlang3d: E3D_NO_ROOF: ${refused}\n` });
    } else {
      expect(only.code).toBe(0);
      expect(only.err).toContain(report(flat));
      expect(only.err).not.toContain(roofless.en);
    }
  }, 60_000);
}
