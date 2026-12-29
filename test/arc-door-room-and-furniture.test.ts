/** A door on a curved wall opens toward the named room at its own station. */
import { expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

// Transform the authored coordinates so the resolver itself sees all eight orientations.
function frame(i: number) {
  const xy = (x: number, y: number) => {
    if (i & 1) x = -x;
    if (i & 2) y = -y;
    return i & 4 ? ([y, x] as const) : ([x, y] as const);
  };
  const point = (x: number, y: number) => `(${xy(x, y)})`;
  const box = (x: number, y: number, w: number, h: number) => {
    const [a, b] = xy(x, y);
    const [c, d] = xy(x + w, y + h);
    return `at (${Math.min(a, c)},${Math.min(b, d)}) size ${Math.abs(c - a)}x${Math.abs(d - b)}`;
  };
  return { xy, point, box, dir: [0, 3, 5, 6].includes(i) ? "cw" : "ccw" };
}

for (let i = 0; i < 8; i++) {
  const { xy, point, box, dir } = frame(i);
  it(`swings toward the rectangle on the local normal of a major arc (frame ${i})`, () => {
    for (const [x, y, chair] of [
      [3000, 0, false],
      [3000, 0, true],
      [2400, -1800, false],
      [2400, 1800, false],
    ] as const) {
      const src = `plan "Test" {
        units mm
        wall id=w exterior thickness 200 { ${point(1800, -2400)} arc ${point(-1800, -2400)} radius 3000 ${dir} major }
        room id=r ${box(x, y - 2000, 2000, 3000)}
        door id=d at ${point(x, y)} width 800 swing into r
        ${chair ? `furniture chair id=f ${box(3200, -300, 300, 300)}` : ""}
      }`;
      const c = compile(src);
      expect(c.diagnostics, src).toEqual([]);
      const leaf = c.scene!.nodes.find((n) => n.layer === "doors" && n.prim.t === "arc")?.prim;
      if (leaf?.t !== "arc") throw Error(src);
      // In the local radial / tangent frame the two jambs are at (a, ±400).
      // The room extends outwards. Sample the entire turn from open to closed.
      const a = Math.sqrt(3000 ** 2 - 400 ** 2);
      const start = Math.atan2(leaf.start.y - leaf.center.y, leaf.start.x - leaf.center.x);
      let error = 0;
      for (let j = 0; j <= 1024; j++) {
        const t = (j * Math.PI) / 2048;
        const r = a + 800 * Math.cos(t);
        const s = -400 + 800 * Math.sin(t);
        const [u, v] = xy((x * r - y * s) / 3000, (y * r + x * s) / 3000);
        const angle = start + (leaf.sweep ? t : -t);
        const dx = leaf.center.x + leaf.r * Math.cos(angle) - u;
        const dy = leaf.center.y + leaf.r * Math.sin(angle) - v;
        error = Math.max(error, Math.hypot(dx, dy));
      }
      expect(error, src).toBeLessThan(0.001);
      if (y === 0) {
        expect(describe(src).doors[0]!.between).toEqual(["exterior", "r"]);
        expect(
          lint(src)
            .map((d) => d.code)
            .sort(),
        ).toEqual(chair ? ["W_DOORWAY_BLOCKED", "W_SWING_OBSTRUCTED"] : []);
      }
    }
  });
}

it("keeps the straight-wall centre test when the room is shallower than one probe", () => {
  const source = (wall: string) => `plan "Shallow" {
    units mm
    wall exterior thickness 200 { ${wall} }
    room id=r at (3000,-2000) size 150x3000
    door at (3000,0) width 800 swing into r
  }`;
  expect(compile(source("(3000,-2400) (3000,2400)")).diagnostics).toEqual([]);
  const arc = source("(1800,-2400) arc (-1800,-2400) radius 3000 cw major");
  expect(compile(arc).diagnostics.map((d) => d.code)).toEqual(["W_SWING_ROOM_NOT_ADJACENT"]);
});
