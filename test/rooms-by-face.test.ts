/** The complete ground floor (#2060, #2613) against the hand calculations in rooms-and-walls-by-face.md. */
import { expect, it } from "vitest";
import { compile, describe, lint, planFromJson, planToJson, resolvePlan } from "../src/index.js";
import { netAreaBands, roomNetAreaMm2 } from "../src/analyze/net-area.js";
import { wallFaces } from "../src/analyze/wall-faces.js";
import { edgeStart } from "../src/geometry/band.js";
import { roomAreaMm2, roomRing } from "../src/geometry/room-ring.js";
import { corrected, filed, floors, groundAxis, groundFace, windows, withBath } from "./helpers/haus-plans.js";

const p = (x: number, y: number) => ({ x, y });
const rooms = [
  {
    id: "flur",
    seed: p(1000, 1000),
    ring: [p(360, 360), p(4625, 360), p(4625, 2660), p(360, 2660)],
    clear: [p(720, 720), p(4520, 720), p(4520, 2560), p(720, 2560)],
    gross: 9809500,
    net: 6992000,
    area_m2: 9.81,
    net_area_m2: 6.99,
  },
  {
    id: "kueche",
    seed: p(1000, 3000),
    ring: [p(4625, 2050), p(7190, 2050), p(7190, 7640), p(360, 7640), p(360, 2660), p(4625, 2660)],
    clear: [
      p(4730, 2150),
      p(6860, 2150),
      p(6860, 7280),
      p(720, 7280),
      p(720, 2760),
      p(4520, 2760),
      p(4520, 2900),
      p(4730, 2900),
    ],
    gross: 35578050,
    net: 29022700,
    area_m2: 35.58,
    net_area_m2: 29.02,
  },
  {
    id: "bad",
    seed: p(5000, 1000),
    ring: [p(4625, 360), p(7190, 360), p(7190, 2050), p(4625, 2050)],
    clear: [p(4730, 720), p(6860, 720), p(6860, 1950), p(4730, 1950)],
    gross: 4334850,
    net: 2619900,
    area_m2: 4.33,
    net_area_m2: 2.62,
  },
];

function resolve(src: string) {
  const { ir, diagnostics } = resolvePlan(src);
  if (!ir) throw new Error(JSON.stringify(diagnostics));
  return ir;
}

function chains(src: string) {
  const out = compile(src);
  expect(out.errors).toEqual([]);
  const labels = out.scene!.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "text" ? [n.prim] : []));
  function spans(side: (point: ReturnType<typeof p>) => boolean, axis: "x" | "y") {
    return labels
      .filter((t) => side(t.at))
      .sort((a, b) => a.at[axis] - b.at[axis])
      .map((t) => Number(t.value));
  }
  return {
    top: spans(({ y }) => y < 0, "x"),
    bottom: spans(({ y }) => y > 8000, "x"),
    left: spans(({ x }) => x < 0, "y"),
    right: spans(({ x }) => x > 7520, "y"),
  };
}

function checkFloor(src: string, named: boolean, end: number) {
  const ir = resolve(src);
  expect(ir.walls.map((w) => [w.id, w.thickness, ...w.points])).toEqual([
    ["w_aussenflur", 720, p(360, 360), p(7190, 360)],
    ["w_aussenkuecheflur", 660, p(7190, 360), p(7190, 7640)],
    ["w_aussenkueche", 720, p(360, 7640), p(7190, 7640)],
    ["w_aussenterasse", 720, p(360, 360), p(360, 7640)],
    ["w_kuecheflur", 200, p(720, 2660), p(4520, 2660)],
    ["w_flurbad", 210, p(4625, 720), p(4625, 2900)],
    ["w_kuechebad", 200, p(4620, 2050), p(end, 2050)],
  ]);
  expect(ir.elements.find((e) => e.id === "saeule")).toMatchObject({
    kind: "column",
    at: p(3280, 4065),
    size: { w: 430, h: 440 },
  });
  const expected = named ? rooms : rooms.slice(0, 2);
  const bands = netAreaBands(ir.walls);
  const measured = ir.elements.filter((e) => e.kind === "room");
  expect(measured.map((r) => [r.id, roomRing(r), roomAreaMm2(r), roomNetAreaMm2(r, bands)])).toEqual(
    expected.map((r) => [r.id, r.ring, r.gross, r.net]),
  );

  // The joinery traces each clear face as a hole, counterclockwise. Keep every turn
  // (including the free end below the hall) and align only the first corner.
  const joined = wallFaces(ir.walls);
  if (!joined || "refused" in joined) throw new Error("Missing wall faces");
  expect(joined.faces).toHaveLength(3);
  for (const { id, seed, clear, net } of rooms) {
    const face = joined.faces[joined.faceAt(seed)]!;
    expect(face.area, id).toBe(net);
    const ring = face.loop.map(edgeStart).reverse();
    const start = ring.findIndex((q) => q.x === clear[0]!.x && q.y === clear[0]!.y);
    expect([...ring.slice(start), ...ring.slice(0, start)], id).toEqual(clear);
  }

  const summary = describe(src);
  expect(summary.ok).toBe(true);
  expect(summary.rooms).toMatchObject(
    expected.map(({ id, ring, area_m2, net_area_m2 }) => ({
      id,
      floor_polygon: ring,
      area_m2,
      net_area_m2,
    })),
  );
  expect(summary.totals).toMatchObject({
    floor_area_m2: named ? 49.72 : 45.39,
    net_floor_area_m2: named ? 38.63 : 36.01,
  });
  expect(summary.access.edges).toMatchObject([
    { doorId: "door_1", hostWallId: "w_kuecheflur", between: ["flur", "kueche"] },
    { doorId: "haustuer", hostWallId: "w_aussenflur", between: ["exterior", "flur"] },
  ]);
  expect(summary.access.rooms.map((r) => [r.id, r.reachable])).toEqual(expected.map(({ id }) => [id, id !== "bad"]));
  expect(summary.windows).toEqual([]);
  const diagnostics = lint(src);
  const warnings = diagnostics.map((d) => d.code);
  expect(warnings).toContain("W_OPENING_AT_JUNCTION");
  expect(warnings.includes("W_ROOM_DISCONNECTED")).toBe(named);
  expect(warnings).not.toContain("W_ROOM_NOT_ENCLOSED");
  expect(warnings).not.toContain("W_EXTERIOR_RING_OPEN");
  expect(warnings).not.toContain("W_BOUNDARY_NO_WALL");
  expect(chains(src)).toEqual({
    top: [720, 3800, 210, 2130, 660],
    bottom: [720, 6140, 660],
    left: [720, 1840, 200, 4520, 720],
    right: end === 6790 ? [720, 6560, 720] : [720, 1230, 200, 5130, 720],
  });
  return summary;
}

it.each(floors)(
  "matches the hand floor and all four chains (bath named $named, end $end)",
  ({ named, end, face, axis }) => {
    expect(face.match(/face (left|right)/g)).toHaveLength(7);
    expect(face.match(/^ +room id=\w+ from walls at/gm)).toHaveLength(named ? 3 : 2);
    for (const { id, seed } of rooms) {
      expect(face).toContain(`room id=${id} from walls at (${seed.x},${seed.y})`);
    }
    expect(axis).not.toMatch(/face (left|right)|from walls/);
    expect(checkFloor(face, named, end)).toEqual(checkFloor(axis, named, end));
  },
);

it("distinguishes the #2608 bottom edge from the correction and the inferred kitchen", () => {
  expect(filed.replaceAll("7270", "7280")).toBe(corrected);
  function areas(src: string) {
    const ir = resolve(src);
    const bands = netAreaBands(ir.walls);
    return ir.elements.filter((e) => e.kind === "room").map((r) => [r.id, roomAreaMm2(r), roomNetAreaMm2(r, bands)]);
  }
  // The two additional outline areas follow from the old hall size and the full
  // outline width of the added strip. Only the part between the walls is net floor.
  const hall = 3820 * 1860;
  const restored = 29263950 + (6880 - 710) * (7280 - 7270);
  expect(areas(filed)).toEqual([
    ["flur", hall, 6992000],
    ["kueche", 29263950, 28961300],
  ]);
  expect(areas(corrected)).toEqual([
    ["flur", hall, 6992000],
    ["kueche", restored, 29022700],
  ]);
  expect(areas(groundFace)[1]).toEqual(["kueche", 35578050, 29022700]);
});

it.each(floors)("preserves Plan JSON geometry (bath named $named, end $end)", ({ named, end, axis, face }) => {
  const expected = planToJson(axis).json!;
  expect(expected.openings).toMatchObject([
    { id: "door_1", x: 3940, y: 2660, width: 840, hinge: "right", swing: "out" },
    { id: "haustuer", x: 3895, y: 360, width: 1010, hinge: "right", swing: "in" },
  ]);
  for (const src of [face, axis]) {
    const { json } = planToJson(src);
    expect(json).toEqual(expected);
    const back = planFromJson(json);
    expect(back.diagnostics).toEqual([]);
    expect(back.source).not.toMatch(/face (left|right)|from walls/);
    expect(planToJson(back.source!).json).toEqual(expected);
    // A single level flattens and accTitle drops. Compare physical facts, including hosts.
    expect(checkFloor(back.source!, named, end).access).toEqual(describe(axis).access);
  }
});

// The north wall covers the first 360 mm of the hall partition's line.
// The east wall covers the last 330 mm on the kitchen side. The remaining
// 70 mm at 6790 is below the reporting threshold. JSON makes both rooms explicit.
const gaps = (src: string) =>
  lint(src)
    .filter((d) => d.code === "W_ROOM_NOT_ENCLOSED")
    .map((d) => d.message);
for (const { end, axis, face } of floors.filter((floor) => floor.named)) {
  it(`finds no enclosure warning for either bath at ${end}`, () => {
    expect(gaps(face)).toEqual([]);
    expect(gaps(axis)).toEqual([]);
  });
  it(`keeps the bath enclosed after Plan JSON import at ${end}`, () => {
    for (const src of [face, axis]) {
      const back = planFromJson(planToJson(src).json);
      expect(back.diagnostics).toEqual([]);
      expect(gaps(back.source!)).toEqual([]);
    }
  });
}

it("keeps real gaps at the bath and distinguishes a missing exterior wall", () => {
  const src = withBath(groundAxis);
  // The inside face is at 6860. Moving the partition back by 301 mm opens the bath only.
  const short = src.replace("6790", "6559");
  expect(compile(short).errors).toEqual([]);
  expect(gaps(short)).toEqual([expect.stringContaining("~301 mm")]);
  expect(lint(short).map((d) => d.code)).not.toContain("W_EXTERIOR_RING_OPEN");
  const atLimit = short.replace("6559", "6560");
  expect(compile(atLimit).errors).toEqual([]);
  expect(gaps(atLimit)).toEqual([]);
  const missing = src.replace("    wall id=w_aussenkuecheflur", "    # wall id=w_aussenkuecheflur");
  expect(compile(missing).errors).toEqual([]);
  // One wall, whether its end is written on the line or 10 mm past it (RM9.1053):
  // the 720 mm north wall ends at the corner (7190,360) and covers 360 of the 1690.
  expect(gaps(missing)).toEqual([expect.stringContaining("~1330 mm")]);
  expect(lint(missing).map((d) => d.code)).toContain("W_EXTERIOR_RING_OPEN");
});

it("assigns the separate top-window controls to the hall and bath on both plans", () => {
  for (const { offset, room, centre } of windows) {
    const add = (src: string) =>
      withBath(src).replace("    column", `    window id=sky on w_aussenflur at ${offset} width 1200\n    column`);
    const control = add(groundAxis);
    const measured = add(groundFace);
    expect(compile(measured).errors).toEqual([]);
    expect(planToJson(measured).json).toEqual(planToJson(control).json);
    const back = planFromJson(planToJson(measured).json);
    expect(back.diagnostics).toEqual([]);
    for (const src of [measured, control, back.source!]) {
      expect(describe(src).windows).toMatchObject([{ id: "sky", room, width: 1200 }]);
      expect(resolve(src).elements.find((e) => e.kind === "window")).toMatchObject({
        at: p(centre, 360),
        host: { wallId: "w_aussenflur" },
      });
    }
  }
});
