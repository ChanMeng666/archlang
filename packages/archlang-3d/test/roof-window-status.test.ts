/**
 * A roof window marked `status demolish` in a roof that stays (card RM9.334): the roof is closed there and the window
 * is gone from every output, with one ledger row and one note on the roof plan. The control is the same plan with the
 * window's line blanked, so every UTF-16 position stays.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import {
  adaptPlan,
  type Assumption,
  buildMesh,
  drawView,
  type Mesh3D,
  type Scene3D,
  validateScene3D,
} from "../src/index.js";
import { writeGlb } from "../src/glb/write.js";
import { checkShells } from "../src/node.js";
import { replayPayload } from "../src/replay/payload.js";
import { roofPlan } from "../src/roofplan/plan.js";
import { readSheet } from "./drawing-oracle.js";
import { PIN_GENERATOR, PIN_TOOL } from "./pins.js";

const fixture = (name: string): string =>
  readFileSync(new URL(`./fixtures/roofs/window-${name}.arch`, import.meta.url), "utf8");
const add = (source: string, ...lines: string[]): string => source.replace(/\}\s*$/, `  ${lines.join("\n  ")}\n}\n`);
const blank = (source: string): string => source.replace(/^.*status demolish.*$/gm, (l) => " ".repeat(l.length));
const RULE = "roof-window-demolish-omitted";
const gone = (a: Assumption): boolean => a.rule === RULE;
const less = (rows: readonly Assumption[]): Assumption[] => rows.filter((a) => !gone(a));

function built(source: string): { scene: Scene3D; mesh: Mesh3D } {
  const r = adaptPlan(source);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return { scene: r.scene, mesh };
}
function sheet(source: string, kind: "roof-plan" | "section" | "elevation") {
  const r = drawView(source, kind === "elevation" ? { kind, side: "west" } : { kind });
  if (!r.ok) throw new Error(r.refusal.message);
  return r;
}

/** Everything but the row (and the roof plan's note) is what the plan without the line gives. */
async function sameAsWithout(source: string, ids: readonly string[]): Promise<Mesh3D> {
  const [is, want] = [built(source), built(blank(source))];
  const rows = is.scene.meta.assumptions.filter(gone);
  expect(rows.map((a) => a.id)).toEqual(ids);
  for (const a of rows) expect(a).toMatchObject({ kind: "roof_window", provenance: "authored" });
  const scene = { ...is.scene, meta: { ...is.scene.meta, assumptions: less(is.scene.meta.assumptions) } };
  expect(JSON.stringify(scene)).toBe(JSON.stringify(want.scene));
  expect(is.mesh.assumptions.filter(gone)).toEqual(rows);
  expect(JSON.stringify({ ...is.mesh, assumptions: less(is.mesh.assumptions) })).toBe(JSON.stringify(want.mesh));
  expect(Buffer.compare(await writeGlb(is.mesh), await writeGlb(want.mesh))).toBe(0);
  expect(JSON.stringify(roofPlan(is.scene))).toBe(JSON.stringify(roofPlan(want.scene)));
  return is.mesh;
}

const SPARE = "roof_window id=spare at (5800,1900) width 1000 length 1600 roof roof_1 status demolish";

describe("a demolished roof window in a roof that stays", () => {
  for (const [name, line] of [
    ["gable", SPARE],
    ["hip", SPARE],
    ["mono", SPARE],
    ["rotated", "roof_window id=spare at (3260,4820) width 900 length 1200 roof roof_1 status demolish"],
  ] as const)
    it(`leaves the ${name} roof closed there, its other windows as they are`, async () => {
      await sameAsWithout(add(fixture(name), line), ["spare"]);
    });

  it("turned to a ridge along y, and on the other slope", async () => {
    const turned = fixture("gable")
      .replace("ridge x", "ridge y")
      .replace(/\((-?\d+),(-?\d+)\)/g, (_, x, y) => `(${-y},${x})`);
    await sameAsWithout(add(turned, "roof_window id=spare at (-1900,5800) width 1000 length 1600 status demolish"), [
      "spare",
    ]);
    await sameAsWithout(add(fixture("gable"), SPARE.replace("1900", "6100")), ["spare"]);
  });

  it("closes the roof wholly when it was the only one", async () => {
    const mesh = await sameAsWithout(fixture("mono").replace("roof roof_1", "roof roof_1 status demolish"), ["light"]);
    expect(mesh.nodes.some((n) => n.extras.element === "roof_window")).toBe(false);
  });

  it("on two storeys, each window has the row of its own storey", () => {
    const body = (
      id: string,
    ) => `wall id=${id} exterior thickness 200 { (500,500) (11500,500) (11500,7500) (500,7500) close }
      roof polygon (0,0) (12000,0) (12000,8000) (0,8000) ridge x pitch 30 eaves 2500
      roof_window id=w at (2800,1900) width 1000 length 1600 status demolish`;
    const { scene } = built(`plan "Two" {
      units mm
      level 1 "G" height 5200 { ${body("a")} }
      level 2 "U" height 2600 { ${body("b")} }
    }`);
    expect(scene.meta.assumptions.filter(gone).map((a) => [a.id, a.field])).toEqual([
      ["w", "status(L1)"],
      ["w", "status(L2)"],
    ]);
    expect(scene.levels.map((l) => l.roofWindows)).toEqual([undefined, undefined]);
  });
});

describe("what takes its place", () => {
  const NEW = "roof_window id=fresh at (6000,2100) width 1200 length 1400 roof roof_1 status new";
  for (const lines of [
    [SPARE, NEW],
    [NEW, SPARE],
  ])
    it(`a new window over it is built, ${lines[0] === NEW ? "written first" : "written after"}`, async () => {
      // Two that both stand would overlap, and the second would be left out.
      const mesh = await sameAsWithout(add(fixture("gable"), ...lines), ["spare"]);
      expect(mesh.assumptions.some((a) => a.rule === "roof-window-omitted")).toBe(false);
      expect(mesh.nodes.map((n) => n.key)).toContain("L1/roof:fresh:frame");
      expect(mesh.nodes.map((n) => n.key)).toContain("L1/roof:fresh:glass");
    });

  it("a new chimney through it opens the roof for itself alone", async () => {
    const stack =
      "wall id=ch partition thickness 100 height 9000 { (5500,1600) (6100,1600) (6100,2200) (5500,2200) close }";
    const mesh = await sameAsWithout(add(fixture("gable"), stack, SPARE), ["spare"]);
    expect(mesh.assumptions.map((a) => a.rule)).toContain("roof-opened-for-chimney");
    expect(mesh.assumptions.some((a) => a.rule === "roof-window-omitted")).toBe(false);
  });

  it("one marked `status existing` is built as one without a status is", () => {
    const [marked, plain] = [SPARE.replace("demolish", "existing"), SPARE.replace("status demolish", "")].map(
      (l) => built(add(fixture("gable"), l)).mesh,
    ) as [Mesh3D, Mesh3D];
    expect(marked.nodes.some((n) => n.id === "spare")).toBe(true);
    expect(marked.nodes).toEqual(plain.nodes);
    expect(marked.assumptions).toEqual(plain.assumptions);
  });

  it("in a roof that comes out too, the roof's row speaks for it", () => {
    const outline = "roof polygon (0,0) (12000,0) (12000,8000) (0,8000) ridge x";
    const { scene } = built(`plan "Both" {
      units mm
      wall id=shell exterior thickness 200 { (500,500) (11500,500) (11500,7500) (500,7500) close }
      ${outline} pitch 30 eaves 2500 status demolish
      ${outline} pitch 40 eaves 2500 status new
      roof_window id=spare at (5800,1900) width 1000 length 1600 status demolish
    }`);
    const rules = scene.meta.assumptions.map((a) => a.rule);
    expect(rules.filter((r) => r === "roof-demolish-omitted")).toHaveLength(1);
    expect(rules).not.toContain(RULE);
  });
});

describe("the sheets and the replay", () => {
  const CUT = "section A (-1000,1900)->(13000,1900) look north";
  const source = add(fixture("gable"), CUT, SPARE, SPARE.replace("spare", "spare2").replace("5800", "8000"));
  const NOTE = { zh: "未画待拆除的天窗。", en: "Not drawn: roof windows to be demolished." };

  it("the roof plan says so once, and draws the windows that stay", () => {
    const r = sheet(source, "roof-plan");
    expect(r.notes.filter((n) => n.en === NOTE.en)).toEqual([NOTE]);
    expect(readSheet(r.svg).texts.filter((t) => t.text === `${NOTE.zh} ${NOTE.en}`)).toHaveLength(1);
    expect(r.assumptions.filter(gone).map((a) => a.id)).toEqual(["spare", "spare2"]);
    expect(sheet(blank(source), "roof-plan").notes).toEqual(r.notes.filter((n) => n.en !== NOTE.en));
  });

  /** What is drawn, from its own top down: a note more moves the whole drawing up the sheet, and changes none of it. */
  const drawing = (svg: string): number[] => {
    const s = readSheet(svg);
    const top = s.lines.reduce((m, l) => Math.min(m, l.y0, l.y1), Number.POSITIVE_INFINITY);
    return [
      ...s.lines.flatMap((l) => [l.width, l.x0, l.y0 - top, l.x1, l.y1 - top]),
      ...s.shapes.flat().flatMap(([x, y]) => [x, y - top]),
    ];
  };

  it("a section and an elevation draw the same without those that come out, and say so once", () => {
    for (const kind of ["section", "elevation"] as const) {
      const [r, want] = [sheet(source, kind), sheet(blank(source), kind)];
      const [is, was] = [drawing(r.svg), drawing(want.svg)];
      expect(is).toHaveLength(was.length);
      expect(Math.max(...is.map((v, i) => Math.abs(v - (was[i] as number))))).toBeLessThan(0.005);
      // `northLight` is drawn, so a reader would take the two that are not for a fault.
      expect(r.assumptions.some((a) => a.rule === "section-glass-opaque")).toBe(true);
      expect(r.notes.filter((n) => n.en === NOTE.en)).toEqual([NOTE]);
      expect(readSheet(r.svg).texts.filter((t) => t.text === `${NOTE.zh} ${NOTE.en}`)).toHaveLength(1);
      expect(r.notes.filter((n) => n.en !== NOTE.en)).toEqual(want.notes);
      expect(want.svg).not.toContain(NOTE.zh);
      expect(r.assumptions.filter(gone)).toHaveLength(2);
      expect(less(r.assumptions)).toEqual(want.assumptions);
    }
  });

  it("the replay's page has no node of it", () => {
    const page = (s: string) =>
      JSON.stringify(replayPayload(built(s).mesh, { title: "t", svg: `<svg viewBox="0 0 1 1"/>` }).roofs);
    expect(page(source)).toBe(page(blank(source)));
  });
});

/** Scene, mesh and GLB, and the roof plan, before card RM9.334. A plan without `demolish` never moves. */
describe("a plan that marks no roof window for demolition keeps its bytes", () => {
  const PINS: Record<string, string> = {
    gable: "d70a7c11111414aa072774dbcf21aa0fdd1348b36bc1a6e864dcf3c1ab06921f",
    hip: "2cec7b43e4e02835d124016c66d899ee84cdf5876490d0e23e53350d688ebe8a",
    mono: "ea1cd0699804b77aacb3e7c4f9c12aa2cece5c1ab322ee89b31f9c455b12e921",
    rotated: "a8e79f2f8bf3ac3185275cfb24c917fe04bf21744a25cf4bede44f97b620edc3",
    wall: "0a71c7de90ffc0b36342945e1c5e5db26da7a150e566cfd48dc02b06f55b1937", // RM9.510: a free wall end stops on its last point (was ba0dbd54).
  };
  for (const name of ["gable", "hip", "mono", "rotated", "wall"])
    it(name, async () => {
      const { scene, mesh } = built(fixture(name));
      const parts = [
        JSON.stringify({ ...scene, meta: { ...scene.meta, tool: PIN_TOOL } }),
        JSON.stringify(mesh),
        sha256(await writeGlb(mesh, { generator: PIN_GENERATOR })),
        sheet(fixture(name), "roof-plan").svg,
      ];
      expect(sha256(parts.join("\n"))).toBe(PINS[name]);
    });
});
