/** What a stair's balustrade reads past an edge where the wall has an opening (card RM9.425, #2068). */
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, type Mesh3D } from "../src/index.js";
import { checkShells } from "../src/node.js";

const STEPS = "stair id=steps at (150,1100) size 900x3300 dir up width 900";
/** The reported house: the outer wall's face at x = 150, the flight up along it from y = 4400 to 1100. */
const plan = (openings: string, stair = STEPS) => `plan "Stair beside a window" {
  units mm
  level 1 "Ground floor" height 2600 slab 200 {
    wall id=shell exterior thickness 300 { (0,0) (5000,0) (5000,7000) (0,7000) close }
    room id=hall at (0,0) size 5000x7000 label "Hall" uses circulation
    door id=front on shell at 2500 width 1000
    ${openings}
    ${stair}
  }
  level 2 "Upper floor" height 2600 {
    wall id=shell2 exterior thickness 300 { (0,0) (5000,0) (5000,7000) (0,7000) close }
    room id=upper at (0,0) size 5000x7000 label "Landing" uses circulation
  }
}`;
/** An opening in the wall beside the flight, its centre at `y`. */
const at = (y: number, what: string) => what.replace("@", `(0,${y}) wall shell`);
const MIDDLE = 2750;

function built(src: string): Mesh3D {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  const mesh = buildMesh(r.scene);
  expect(checkShells(mesh).failures).toEqual([]);
  return mesh;
}
const sides = (m: Mesh3D) =>
  Object.fromEntries(m.assumptions.filter((a) => a.rule === "stair-balustrade-side").map((a) => [a.field, a.value]));
const beside = (m: Mesh3D) => m.assumptions.filter((a) => a.rule === "stair-side-beside-opening");
const rails = (m: Mesh3D) => m.nodes.find((n) => n.key === "L1/stair:steps:rail")?.shells;
const LEFT = "side(flight 1, left)";
const plain = built(plan(""));

describe("a flight along a wall with an opening", () => {
  it("a window with wall under it is the wall: the stair is the one beside a blank wall (#2068)", () => {
    const m = built(plan(at(MIDDLE, "window id=w1 at @ width 1200 sill 900 head 2200")));
    expect(sides(plain)).toEqual({ [LEFT]: "wall", "side(flight 1, right)": "open" });
    expect(sides(m)).toEqual(sides(plain));
    expect(rails(m)).toEqual(rails(plain));
    expect(beside(plain)).toEqual([]);
    // The middle of the flight, half of its treads up: over the sill, so the ledger says how it was read.
    expect(beside(m)).toMatchObject([
      {
        id: "steps",
        field: "beside(w1, flight 1, left)",
        value: { sill: 900, head: 2200, tread: 1405, read_as: "wall" },
      },
    ]);
  });

  it("a door or a passage in the same place leaves it open", () => {
    for (const what of ["door id=d1 at @ width 1200", "opening id=o1 at @ width 1200"]) {
      const m = built(plan(at(MIDDLE, what)));
      expect(sides(m)[LEFT], what).toBe("open");
      expect(rails(m)?.length).toBeGreaterThan(rails(plain)?.length as number);
    }
  });

  it("a window down to the floor is open and ledgered; a low sill is wall", () => {
    for (const [sill, read] of [
      [0, "open"],
      [200, "wall"],
    ] as const) {
      const m = built(plan(at(MIDDLE, `window id=w1 at @ width 1200 sill ${sill} head 2200`)));
      expect(sides(m)[LEFT], `sill ${sill}`).toBe(read);
      expect(beside(m)).toMatchObject([{ value: { sill, read_as: read } }]);
    }
  });

  it("an opening whose head the tread has passed is wall: the wall over it stands beside the climb", () => {
    for (const [head, read] of [
      [1300, "wall"],
      [1500, "open"],
    ] as const) {
      const m = built(plan(at(MIDDLE, `opening id=o1 at @ width 1200 head ${head}`)));
      expect(sides(m)[LEFT], `head ${head}`).toBe(read);
      expect(beside(m)).toHaveLength(read === "wall" ? 1 : 0);
    }
  });

  it("an opening in a wall the tread has climbed past is open: nothing stands there", () => {
    // A low wall on the open side of the flight, whose tread is 1405 mm up beside the opening's middle.
    const low = (height: number, what: string, heads = "") =>
      sides(
        built(
          plan(`wall id=low partition thickness 100 height ${height} { (1110,900) (1110,4600) }
    ${what} at (1110,${MIDDLE}) wall low width 1200 ${heads}`),
        ),
      )["side(flight 1, right)"];
    expect(low(1200, "opening id=gap")).toBe("open");
    expect(low(1200, "window id=gap", "sill 300 head 1000")).toBe("open");
    // The same wall over the tread is the wall over the opening's head.
    expect(low(1600, "opening id=gap", "head 1300")).toBe("wall");
  });

  it("one window beside a flight and its landing has a row for each", () => {
    const stair = `stair id=steps dir up width 900 {
      flight at (150,1050) size 900x2100
      landing at (150,150) size 900x900
      flight at (1050,150) size 2100x900
    }`;
    const wide = "window id=w at (0,1500) wall shell width 2400 sill 900 head 2200";
    const m = built(plan(wide, stair).replace("shell at 2500", "shell at 8500"));
    expect(beside(m).map((a) => a.field)).toEqual(["beside(w, flight 1, left)", "beside(w, landing 1, left)"]);
  });

  it("a window wholly over the handrail needs no word", () => {
    // The tread there is 1405 mm up, its rail 900 mm more.
    const m = built(plan(at(MIDDLE, "window id=w1 at @ width 1200 sill 2320 head 2390")));
    expect(sides(m)[LEFT]).toBe("wall");
    expect(beside(m)).toEqual([]);
  });

  it("a window off the middle, and two along one flight", () => {
    const window = (id: string) => `window id=${id} at @ width 900 sill 900 head 2200`;
    for (const openings of [
      at(2400, window("a")),
      at(3900, window("a")),
      `${at(1700, window("a"))}\n${at(2900, window("b"))}`,
      `${at(1700, window("a"))}\n${at(3800, window("b"))}`,
    ]) {
      const m = built(plan(openings));
      expect(sides(m), openings).toEqual(sides(plain));
      expect(rails(m)).toEqual(rails(plain));
    }
  });

  it("mirrored, the right side reads the same", () => {
    const stair = "stair id=steps at (3950,1100) size 900x3300 dir up width 900";
    const m = built(plan("window id=w1 at (5000,2750) wall shell width 1200 sill 900 head 2200", stair));
    expect(sides(m)).toEqual({ [LEFT]: "open", "side(flight 1, right)": "wall" });
    const door = built(plan("door id=d1 at (5000,2750) wall shell width 1200", stair));
    expect(sides(door)["side(flight 1, right)"]).toBe("open");
  });

  it("a turning stair: windows beside a flight and beside its landing", () => {
    // Up along the left wall, a landing in the top left corner, then along the top wall.
    const stair = `stair id=steps dir up width 900 {
      flight at (150,1050) size 900x2100
      landing at (150,150) size 900x900
      flight at (1050,150) size 2100x900
    }`;
    const windows = [
      "window id=a at (0,2100) wall shell width 900 sill 900 head 2200",
      "window id=b at (0,600) wall shell width 600 sill 900 head 2200",
      "window id=c at (2100,0) wall shell width 900 sill 900 head 2200",
    ].join("\n");
    // The front door out of the way of the second flight, onto the right wall.
    const turned = (openings: string) => built(plan(openings, stair).replace("shell at 2500", "shell at 8500"));
    const [blank, m] = [turned(""), turned(windows)];
    for (const side of [LEFT, "side(flight 2, top)", "side(landing 1, left)"]) expect(sides(blank)[side]).toBe("wall");
    expect(sides(m)).toEqual(sides(blank));
    expect(rails(m)).toEqual(rails(blank));
    expect(beside(m).map((a) => a.field)).toEqual([
      "beside(a, flight 1, left)",
      "beside(c, flight 2, top)",
      "beside(b, landing 1, left)",
    ]);
  });
});
