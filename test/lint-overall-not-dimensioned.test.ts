/** RM9.1052: `dims auto` says when it leaves an overall dimension out, and only then. */
import { expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

const plan = (body: string, mode = "overall") => `plan "P" {\n dims auto ${mode}\n${body}\n}`;
const found = (src: string) => lint(src).filter((d) => d.code === "W_OVERALL_NOT_DIMENSIONED");
/** How many overall chains the sheet carries, read back from the drawing of an \`overall\` plan. */
const drawn = (src: string) =>
  compile(src).scene!.nodes.filter(({ layer, prim }) => layer === "dims" && prim.t === "text" && /^\d/.test(prim.value))
    .length;

const house = (category: string) => `room at (0,0) size 6000x4000 label ""
  wall id=s ${category} thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=y ${category} thickness 200 { (6000,1000) arc (6000,3000) radius 1250 cw }`;

it("names the curved wall, in all eight positions, and is silent when both spans are drawn", () => {
  for (const angle of [0, 90, 180, 270])
    for (const mirror of ["", "mirror x"]) {
      const placed = (c: string) =>
        plan(`component c() {\n${house(c)}\n}\nplace c() as k at (0,0) rotate ${angle} ${mirror}`);
      const src = placed("partition");
      const [d, ...rest] = found(src);
      expect(rest).toEqual([]);
      expect(d!.message).toContain(`along ${angle % 180 ? "y" : "x"} is not drawn`);
      expect(src.slice(d!.span!.start, d!.span!.end)).toContain("id=y");
      expect(drawn(src)).toBe(1);
      expect(found(placed("exterior"))).toEqual([]);
      expect(drawn(placed("exterior"))).toBe(2);
    }
});

it("reports as many spans as the sheet lacks", () => {
  const arc = (rest: string) => `wall id=w exterior thickness 200 { (0,0) ${rest} }`;
  const shells = [
    house("partition"),
    house("exterior"),
    // A door takes the crown of the arc away, a window does not.
    `${arc("arc (5000,0) radius 2500 (0,0)")}\ndoor on w at 3927 width 900`,
    `${arc("arc (5000,0) radius 2500 (0,0)")}\nwindow on w at 3927 width 900`,
    `wall exterior thickness 200 { (0,0) (5500,0) (6000,1000) arc (6000,2000) radius 500.5 cw (5500,3000) (0,3000) }
      room circle at (3000,1500) radius 750 label ""`,
  ];
  let missing = 0;
  for (const body of shells) {
    const src = plan(body);
    expect(compile(src).errors).toEqual([]);
    expect(found(src).length, body).toBe(2 - drawn(src));
    missing += found(src).length;
  }
  expect(missing).toBeGreaterThan(1);
  // All arcs: neither span is drawn, and the radii say how large the building is.
  const drum = plan(`wall exterior thickness 200 { (2500,0) arc (-2500,0) radius 2500 arc (2500,0) radius 2500 close }
    room circle at (0,0) radius 2400 label ""`);
  expect(drawn(drum)).toBe(0);
  expect(found(drum)).toEqual([]);
});

it("goes quiet for a hand-written span, an expect, and a mode without an overall dimension", () => {
  const body = house("partition");
  expect(found(plan(body, "all"))).toHaveLength(1);
  for (const mode of ["rooms", "walls"]) expect(found(plan(body, mode))).toEqual([]);
  expect(found(plan(`${body}\ndim (-100,-100)->(6100,-100) offset 600`))).toEqual([]);
  expect(found(plan(`${body}\ndim (0,-100)->(3000,-100) offset 600`))).toHaveLength(1);
  expect(found(plan(`${body}\ndim (-100,-100)->(-100,4100) offset 600`))).toHaveLength(1);
  const expected = plan(
    body.replace("wall id=y", 'expect W_OVERALL_NOT_DIMENSIONED reason "the bay is drawn apart"\nwall id=y'),
  );
  const d = found(expected);
  expect(d).toHaveLength(1);
  expect(d[0]!.expectation).toBeDefined();
  expect(lint(expected).some((x) => x.code === "W_EXPECT_UNFULFILLED")).toBe(false);
});

it("speaks once per storey", () => {
  const src = plan(
    `level 1 { ${house("partition")} }\nlevel 2 { ${house("exterior")} }\nlevel 3 { ${house("partition")} }`,
  );
  expect(found(src).map((d) => d.level)).toEqual([1, 3]);
});
