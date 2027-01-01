/** Haus through the public adapter: floor rings, wall bodies and the door and window cuts in the mesh. */
import { expect, it } from "vitest";
import { floors, kitchens, measuredDoors, shellWindow, windows } from "../../../test/helpers/haus-plans.js";
import { adaptPlan, buildMesh } from "../src/index.js";

function geometry(src: string) {
  const out = adaptPlan(src);
  if (!out.ok) throw new Error(out.refusal.code);
  expect(out.scene.levels).toHaveLength(1);
  const level = out.scene.levels[0]!;
  const solids = buildMesh(out.scene)
    .nodes.filter((n) => n.kind === "floor" || n.kind === "wall")
    .map(({ kind, id, shells }) => ({ kind, id, shells }));
  expect(solids).toHaveLength(level.floors.length + level.walls.length);
  for (const solid of solids) expect(solid.shells.length, solid.id).toBeGreaterThan(0);
  // Each opening has its own horizontal host. Slice its vertical end faces
  // between sill and head and read the two interior x stations from the triangles.
  for (const { host, jambs, sill, head } of level.openings) {
    const wall = solids.find((n) => n.kind === "wall" && n.id === host)!;
    const height = (sill + head) / 2;
    const stations = new Set<number>();
    for (const { indices, positions } of wall.shells) {
      for (let i = 0; i < indices.length; i += 3) {
        const a = 3 * indices[i]!,
          b = 3 * indices[i + 1]!,
          c = 3 * indices[i + 2]!;
        const x = positions[a]!;
        if (positions[b] !== x || positions[c] !== x) continue;
        const ys = [positions[a + 1]!, positions[b + 1]!, positions[c + 1]!];
        if (Math.min(...ys) < height && Math.max(...ys) > height) stations.add(x);
      }
    }
    // "Check the seven walls" in rooms-and-walls-by-face.md, converted from mm to µm.
    // The thicker walls own the T overlaps. The kitchen partition runs between
    // their inside faces at x = 360 + 360 = 720 and x = 4625 − 105 = 4520.
    // The top wall wins the west thickness tie by order and is thicker than the
    // east wall. It spans both outer faces, x = 360 − 360 = 0 to 7190 + 330 = 7520.
    const ends = host === "w_kuecheflur" ? [720000, 4520000] : [0, 7520000];
    expect(
      [...stations].sort((a, b) => a - b),
      host,
    ).toEqual([ends[0], jambs[0][0], jambs[1][0], ends[1]]);
  }
  return {
    floors: level.floors.map(({ id, polygon }) => ({ id, polygon })),
    walls: level.walls.map(({ id, footprint, body, cuts }) => ({ id, footprint, body, cuts })),
    openings: level.openings.map(({ id, host, cut, jambs, sill, head, leaves }) => ({
      id,
      host,
      cut,
      jambs,
      sill,
      head,
      leaves,
    })),
    solids,
  };
}

// The survey gives horizontal limits in mm. Scene3D uses micrometres.
// The cut must cross the entire band. No measured sill or head was supplied.
function cut(id: string, host: string, left: number, right: number, top: number, bottom: number) {
  const pt = (x: number, y: number) => [x * 1000, y * 1000];
  const y = (top + bottom) / 2;
  return {
    id,
    host,
    jambs: [pt(left, y), pt(right, y)],
    cut: [pt(left, top), pt(right, top), pt(right, bottom), pt(left, bottom)],
  };
}
const entrance = cut("haustuer", "w_aussenflur", 3390, 4400, 0, 720);

it.each(floors)("keeps floor and wall footprints (bath named $named, end $end)", ({ named, axis, face }) => {
  const expected = geometry(axis);
  expect(expected.walls).toHaveLength(7);
  expect(expected.floors.map(({ id }) => id)).toEqual(named ? ["flur", "kueche", "bad"] : ["flur", "kueche"]);
  expect(expected.floors[1]!.polygon.outer).toEqual([
    [4625000, 2050000],
    [7190000, 2050000],
    [7190000, 7640000],
    [360000, 7640000],
    [360000, 2660000],
    [4625000, 2660000],
  ]);
  expect(expected.openings).toMatchObject([entrance, cut("door_1", "w_kuecheflur", 3520, 4360, 2560, 2760)]);
  expect(geometry(face)).toEqual(expected);
});

it.each(kitchens)("cuts the two doorways with a kitchen gap of $gap", ({ control, gap, left, right }) => {
  const expected = geometry(control);
  expect(expected.openings).toMatchObject([entrance, cut("kitchen", "w_kuecheflur", left, right, 2560, 2760)]);
  for (const walls of ["axis", "face"] as const) expect(geometry(measuredDoors(walls, gap))).toEqual(expected);
});

it.each(windows)("cuts the window measured from the $end face", ({ end, offset, left, right }) => {
  const { axis, face, control } = shellWindow(end, offset);
  const expected = geometry(control);
  expect(expected.openings).toMatchObject([cut("sky", "top", left, right, 0, 720)]);
  expect(geometry(axis)).toEqual(expected);
  expect(geometry(face)).toEqual(expected);
});
