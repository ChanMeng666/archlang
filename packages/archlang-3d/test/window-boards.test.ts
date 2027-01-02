/**
 * A window has its sill, board and reveal in 3D exactly where the plan draws its sill (cards RM9.943 and
 * RM9.954), and a window over half a circle is built along its curve. The oracle is the drawing `compile()`
 * makes: the one unfilled closed shape on the `windows` layer is the sill.
 */
import { compile, resolvePlan } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { adaptPlan, buildMesh, buildScene3D, validateScene3D } from "../src/index.js";
import { openEdges, signedVolume } from "../src/node.js";

const POSES = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y", "rotate 90 mirror x"];
const posed = (body: string, pose = ""): string =>
  pose
    ? `plan "p" {\ngrid 0\ncomponent C() {\n${body}\n}\nplace C() as u at (20000.5,20000) ${pose}\n}`
    : `plan "p" {\ngrid 0\n${body}\n}`;

const built = (src: string) => {
  const r = adaptPlan(src);
  if (!r.ok) throw new Error(r.refusal.message);
  expect(validateScene3D(r.scene)).toEqual([]);
  return { scene: r.scene, nodes: buildMesh(r.scene).nodes.filter((n) => n.kind === "window") };
};
const drawn = (src: string): boolean => {
  const c = compile(src);
  expect(c.errors).toEqual([]);
  return c.scene!.nodes.some(
    (n) => n.layer === "windows" && n.paint.fill === "none" && (n.prim.t === "polygon" || n.prim.t === "path"),
  );
};
/** Whether the plan draws a sill, once 3D has been seen to agree on the sill, the board and the reveal. */
const agreed = (src: string): boolean => {
  const sill = drawn(src);
  const parts = built(src).nodes.map((n) => n.part);
  for (const part of ["sill", "board", "reveal"]) expect([part, parts.includes(part), src]).toEqual([part, sill, src]);
  return sill;
};

describe("a window's boards in 3D and its sill on the plan", () => {
  it("agree on a curved wall of any thickness, in every pose", () => {
    const seen = { with: 0, without: 0 };
    // The floor's edge either side of the place the plan probes, and on it.
    for (const [written, t] of [
      ["300", 300],
      ["250.5", 250.5],
      ["1ft", 305],
      ["399", 399],
      ["400", 400],
    ] as const)
      for (const short of [-5, -3, -1, 0, 3])
        for (const [i, at] of [50, 51, 53.5].entries()) {
          const room = `room id=a circle at (3000,3000) radius ${3000 - t - short}`;
          const run = i % 2 ? "(0,3000) arc (6000,3000) radius 3000 cw" : "(6000,3000) arc (0,3000) radius 3000 ccw";
          const body = `wall id=w exterior thickness ${written} { ${run} }\n${room}\nwindow id=x on w at ${at}% width 800`;
          seen[agreed(posed(body, POSES[(i + short + 5) % POSES.length])) ? "with" : "without"]++;
        }
    expect(seen.with).toBeGreaterThan(20);
    expect(seen.without).toBeGreaterThan(20);
  });

  it("agree where a straight room's edge is under two micrometres from the probe", () => {
    const of = (t: number, y: number, pose: string) =>
      agreed(
        posed(
          `wall id=w exterior thickness ${t} { (0,0) (6000,0) }\nroom id=a at (0,${y}) size 6000x3000\nwindow id=x on w at 50% width 1200`,
          pose,
        ),
      );
    for (const pose of POSES) {
      expect(of(300, 300, pose)).toBe(true);
      expect(of(300, 300.0015, pose)).toBe(false);
      // A wall 400 mm thick is probed a millimetre past its face too.
      expect(of(400, 201, pose)).toBe(true);
      expect(of(399, 400.5, pose)).toBe(false);
    }
  });

  // 20 sixteenths of an inch are drawn 8 mm longer than 1.25in: the written lengths put the floor on the
  // wall's face, the drawn ones 8 mm off it, and the drawing is what both show.
  const inches = (depth: number, more = "") =>
    `wall id=w exterior thickness 16in { (0,8ft) (6000,8ft) }
    room id=a at (0,8ft+8in+20*0.0625in-1.25in) size 6000x${depth}
    window id=x on w at 50% width 1200 ${more}`;
  it("agree on a thick wall in inches, read by the drawn lengths", () => {
    for (const more of ["", "room id=q circle at (9000,9000) radius 1000"])
      for (const pose of POSES) {
        expect(agreed(posed(inches(100, more), pose))).toBe(false);
        expect(agreed(posed(inches(3000, more), pose))).toBe(true);
      }
  });

  it("are the same from the storeys compile() drew as from the full resolution", () => {
    const src = posed(inches(100, "room id=q circle at (9000,9000) radius 1000"));
    const full = resolvePlan(src).ir!;
    const contact = (e: object) => "_contact" in e && e._contact !== undefined;
    expect(full.elements.some(contact)).toBe(true);
    const asDrawn = { ...full, elements: full.elements.map((e) => (contact(e) ? { ...e, _contact: undefined } : e)) };
    const of = (ir: typeof full) => buildScene3D([{ level: 1, ir }], { coreVersion: "x" }).levels[0]!.openings;
    expect(of(full)).toEqual(of(asDrawn as typeof full));
  });
});

describe("a window over half a circle", () => {
  const r = 3000;
  /** Builds the window on a host turned by `turn`, and holds every piece to the wall's curve. */
  const along = (degrees: number, thickness: number, turn: number, reversed = false, outside = false) => {
    const p = (a: number, radius = r) =>
      `(${5000 + radius * Math.cos(turn + a)},${5000 + radius * Math.sin(turn + a)})`;
    const run = reversed
      ? `${p(2.8)} arc ${p(-2.8)} radius ${r} ccw major`
      : `${p(-2.8)} arc ${p(2.8)} radius ${r} cw major`;
    const [near, far] = [r + thickness / 2, r + 3000];
    const room = outside
      ? `polygon ${p(-1, near)} arc ${p(1, near)} radius ${near} cw ${p(1, far)} arc ${p(-1, far)} radius ${far} ccw`
      : `circle at (5000,5000) radius ${r - thickness / 2}`;
    const src = posed(`wall id=w exterior thickness ${thickness} { ${run} }
      room id=a ${room}
      window id=x on w at 50% width ${(Math.PI * r * degrees) / 180}`);
    expect(drawn(src)).toBe(true);
    const { nodes } = built(src);
    expect(nodes.map((n) => n.part)).toEqual(["board", "frame", "glass", "reveal", "sill"]);
    const middle = [r * Math.cos(turn), r * Math.sin(turn)];
    for (const n of nodes) {
      for (const s of n.shells) {
        expect(openEdges(s), n.key).toBe(0);
        expect(signedVolume(s), n.key).toBeGreaterThan(0);
      }
      const at = n.shells.flatMap((s) =>
        Array.from({ length: s.positions.length / 3 }, (_, i) => [
          s.positions[3 * i]! / 1000 - 5000,
          s.positions[3 * i + 2]! / 1000 - 5000,
        ]),
      );
      // Within the wall, and by no more off it than a chord of the curve is. The boards are on
      // their own sides of it: the board and the reveal the room's, the sill the other.
      const side = { board: 1, reveal: 1, sill: -1 }[n.part as string] ?? 0;
      for (const [x, y] of at) {
        const off = Math.hypot(x!, y!) - r;
        expect(Math.abs(off)).toBeLessThan(thickness / 2 + 0.1);
        if (side) expect(off * side * (outside ? 1 : -1)).toBeGreaterThan(0);
      }
      // A piece on the chord between the jambs never comes near the middle of the run.
      expect(Math.min(...at.map(([x, y]) => Math.hypot(x! - middle[0]!, y! - middle[1]!)))).toBeLessThan(400);
    }
  };

  // Turned hosts: on an axis the two jambs round alike and the error cancels.
  it.each([180, 179.999, 179.9, 180.1])("of %f degrees is built along its curve", (degrees) => {
    for (const thickness of [100, 300]) for (const turn of [0, 0.37, 2.9]) along(degrees, thickness, turn);
  });

  it("is built along it on a run written backwards", () => along(180, 300, 0.37, true));
  it("is built along it with the room outside the curve", () => along(180, 300, 0.37, false, true));
  it("is built along it in a wall of 400 mm and more", () => {
    for (const thickness of [400, 720]) along(180, thickness, 0.37);
  });
});
