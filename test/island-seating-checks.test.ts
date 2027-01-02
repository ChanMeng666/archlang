/**
 * `furniture island … seating …` in the checks (RM9.957): its stools stand in the way like any piece, by their own
 * outlines and never by a box round them; the floor behind them (`clear behind`), the room each person has, and a stool
 * written on top of a placed one. The figures are the ones of `docs/plans/product-roadmap/design/island-edge-seating.md`.
 */
import { describe as suite, expect, it } from "vitest";
import { applyFixes, compile, describe as describePlan, lint, repair } from "../src/index.js";
import type { Diagnostic } from "../src/index.js";
import { ISLAND, plan } from "./tables/island-seating-plans.js";

const FIVE = "polygon (0,483) (0,0) (2007,0) (2007,1422) (940,1422)";
const EDGE = "edge from (940,1422) to (0,483)";
const five = (rest: string, edge = EDGE) => `furniture island id=kitchen_island ${FIVE} seating ${edge} ${rest}`;
/** A 2400 x 1000 island with three stools below it, their outer faces at y = 1400. */
const BOX = "furniture island id=isl at (0,0) size 2400x1000";
const SEATS = "seating bottom stools 3 overhang 300";

const found = (src: string): Diagnostic[] => {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src);
};
const codes = (src: string) => found(src).map((d) => d.code);
const behind = (src: string) => describePlan(src).furniture.find((f) => f.seating)!.seating![0]!.clear;

suite("`clear behind`: the floor between the stools and the nearest thing", () => {
  const walled = (a: string, b: string) =>
    plan(`${five("stools 2 overhang 300 clear behind 900")}\n  wall id=w interior thickness 100 { ${a} ${b} }`);

  it("the wall of the design leaves 878.65 mm of the 900 asked for", () => {
    const src = walled("(1,2362)", "(-939,1423)");
    expect(behind(src)).toEqual({ declared: 900, measured: expect.closeTo(878.65, 2) });
    const ds = found(src);
    expect(ds.map((d) => [d.code, d.message])).toEqual([
      [
        "W_FURN_CLEAR_FRONT",
        'The wall leaves 879 mm behind the stools. You asked for 900 mm at island "kitchen_island".',
      ],
    ]);
    expect(src.slice(ds[0]!.span!.start, ds[0]!.span!.end)).toMatch(/^seating .* clear behind 900$/);
  });

  it("the wall moved as the design moves it leaves all 900, and the warning goes", () => {
    const src = walled("(1,2402)", "(-939,1463)");
    expect(behind(src)).toEqual({ declared: 900, measured: 900 });
    expect(codes(src)).toEqual([]);
  });

  it("the hint's distance, rounded up, clears it", () => {
    const [d] = found(walled("(1,2362)", "(-939,1423)"));
    const by = Number(/ (\d+) mm straight out/.exec(d!.hints![0]!)![1]);
    // Straight out of the diagonal, which runs (940,1422)-(0,483): down and to the left.
    const [dx, dy] = [(-939 / Math.hypot(940, 939)) * by, (940 / Math.hypot(940, 939)) * by];
    expect(codes(walled(`(${1 + dx},${2362 + dy})`, `(${-939 + dx},${1423 + dy})`))).toEqual([]);
    expect(codes(walled(`(${1 + dx * 0.9},${2362 + dy * 0.9})`, `(${-939 + dx * 0.9},${1423 + dy * 0.9})`))).toEqual([
      "W_FURN_CLEAR_FRONT",
    ]);
  });

  it("with no `clear behind` nothing is measured", () => {
    const src = walled("(1,2362)", "(-939,1423)").replace(" clear behind 900", "");
    expect(behind(src)).toBeUndefined();
    expect(codes(src)).toEqual([]);
  });

  const beside = (thing: string) => plan(`${BOX} ${SEATS} clear behind 900\n  ${thing}`);
  it.each([
    ["a piece", "furniture sofa at (0,2000) size 2400x900", 600, "The sofa leaves 600 mm"],
    [
      "a piece behind one stool only",
      "furniture trash_bin at (1900,1900) size 200x200",
      500,
      "The trash_bin leaves 500",
    ],
    ["an outline", "furniture table polygon (0,2400) (400,1800) (800,2400)", 400, "The table leaves 400 mm"],
    ["a column", "column id=c at (1100,1700) size 200x200", 300, "A column leaves 300 mm"],
    ["a wall", "wall id=w interior thickness 100 { (-100,2150) (2500,2150) }", 700, "The wall leaves 700 mm"],
    [
      "a curved wall",
      "wall id=w interior thickness 100 { (0,2650) arc (2400,2650) radius 1300 cw }",
      400,
      "The wall leaves 400 mm",
    ],
  ])("counts %s", (_name, thing, measured, says) => {
    const src = beside(thing);
    expect(behind(src)).toEqual({ declared: 900, measured });
    expect(found(src).find((d) => d.code === "W_FURN_CLEAR_FRONT")!.message).toContain(says);
  });

  it("counts a door's swing", () => {
    const src = beside(
      "wall id=w interior thickness 100 { (-100,2600) (2500,2600) }\n  door id=d at (1200,2600) width 800 wall w hinge left swing in",
    );
    const other = src.replace("swing in", "swing out");
    const depths = [behind(src)!.measured, behind(other)!.measured].sort((a, b) => a - b);
    expect(depths).toEqual([expect.closeTo(1200 - Math.sqrt(800 ** 2 - 200 ** 2), 2), 900]);
    const swung = depths[0] === behind(src)!.measured ? src : other;
    expect(found(swung).map((d) => d.message)).toContain(
      'A door\'s swing leaves 425 mm behind the stools. You asked for 900 mm at island "isl".',
    );
  });

  it("says nothing of what only touches a strip, along its side or at its end", () => {
    // The strips stand at x 200-600, 1000-1400 and 1800-2200, from y 1400 to 2300.
    for (const thing of [
      "furniture trash_bin at (600,1500) size 400x400",
      "furniture trash_bin at (0,1500) size 200x200",
      "furniture sofa at (0,2300) size 2400x900",
    ])
      expect(behind(beside(thing)), thing).toEqual({ declared: 900, measured: 900 });
    expect(behind(beside("furniture trash_bin at (599,1500) size 400x400"))!.measured).toBe(100);
    expect(behind(beside("furniture sofa at (0,2299) size 2400x900"))!.measured).toBe(899);
  });

  it("touching along a diagonal strip's side leaves it clear", () => {
    const src = plan(five("stools 2 overhang 300 clear behind 900"));
    const { stools, facing } = describePlan(src).furniture[0]!.seating![0]!;
    const out = { x: -facing.x, y: -facing.y };
    const at = (i: number, x: number, y: number) =>
      `(${stools[i]!.x + out.y * x + out.x * y},${stools[i]!.y - out.x * x + out.y * y})`;
    const block = (near: number) =>
      plan(
        `${five("stools 2 overhang 300 clear behind 900")}\n  furniture table polygon ${at(0, near, 400)} ${at(0, near + 50, 400)} ${at(0, near + 50, 600)} ${at(0, near, 600)}`,
      );
    for (const side of [200, -250]) expect(behind(block(side))!.measured, `${side}`).toBe(900);
    for (const side of [199, -249]) expect(behind(block(side))!.measured, `${side}`).toBeCloseTo(200, 2);
  });

  it("names the same one of two as near, mirrored, turned or with the corners in another order", () => {
    const things =
      "furniture sofa id=s at (200,1900) size 400x500\n    furniture bench id=b at (1800,1900) size 400x500";
    const says = (body: string, turn: string) =>
      found(plan(`component kit() {\n    ${body}\n  }\n  place kit() as a at (9000,9000) ${turn}`))
        .filter((d) => d.code === "W_FURN_CLEAR_FRONT")
        .map((d) => d.message);
    const want = ['The bench leaves 500 mm behind the stools. You asked for 900 mm at island "a.isl".'];
    const ring = ["(0,0)", "(2400,0)", "(2400,1000)", "(0,1000)"];
    const outlined = (ps: string[], from: string, to: string) =>
      `furniture island id=isl polygon ${ps.join(" ")} seating edge from ${from} to ${to} stools 3 overhang 300 clear behind 900`;
    for (const isl of [
      `${BOX} ${SEATS} clear behind 900`,
      outlined(ring, ring[2]!, ring[3]!),
      outlined([...ring].reverse(), ring[3]!, ring[2]!),
    ])
      for (const turn of ["", "mirror x", "mirror y", "rotate 90", "rotate 270 mirror x"])
        for (const body of [`${isl}\n    ${things}`, `${things.split("\n    ").reverse().join("\n    ")}\n    ${isl}`])
          expect(says(body, turn), `${isl} ${turn}`).toEqual(want);
  });

  it("never prints the depth asked for as the depth left", () => {
    const src = plan(`${BOX} ${SEATS} clear behind 900\n  furniture sofa at (0,2299.8) size 2400x900`);
    expect(found(src).map((d) => d.message)).toEqual([
      'The sofa leaves 899 mm behind the stools. You asked for 900 mm at island "isl".',
    ]);
  });

  it("an island's own `clear front` does not count its own stools, and another piece's does", () => {
    const own = plan(`${BOX} clear front 900 ${SEATS}`);
    expect(codes(own)).toEqual([]);
    const sofa = plan(`${BOX} ${SEATS}\n  furniture wardrobe at (0,2000) size 2400x600 rotate 180 clear front 900`);
    expect(found(sofa).map((d) => d.code)).toEqual(["W_FURN_CLEAR_FRONT"]);
    expect(codes(sofa.replace(` ${SEATS}`, ""))).toEqual([]);
  });

  /** Walk each strip outward in small steps from many places along the stool's face until inside something. */
  it("agrees with walking the floor step by step, for walls, curves, pieces and doors at any angle", () => {
    let seed = 7;
    const rnd = (lo: number, hi: number) => {
      seed = (seed * 48271) % 2147483647;
      return Math.round(lo + (seed / 2147483647) * (hi - lo));
    };
    let met = 0;
    let free = 0;
    for (let k = 0; k < 60; k++) {
      const [ax, ay, bx, by] = [rnd(-1800, 300), rnd(1500, 2900), rnd(-2600, -200), rnd(300, 1500)];
      const kind = k % 3;
      const r = Math.ceil(Math.hypot(ax - bx, ay - by) / 2) + rnd(1, 900);
      const dir = k % 2 ? "cw" : "ccw";
      const thing =
        kind === 0
          ? `wall id=w interior thickness 100 { (${ax},${ay}) (${bx},${by}) }`
          : kind === 1
            ? `wall id=w interior thickness 100 { (${ax},${ay}) arc (${bx},${by}) radius ${r} ${dir} }`
            : `furniture table polygon (${ax},${ay}) (${bx},${by}) (${ax - 900},${ay + 900})`;
      const src = plan(`${five("stools 2 overhang 300 clear behind 1200")}\n  ${thing}`);
      if (compile(src).diagnostics.some((d) => d.severity === "error")) continue;
      const inside = bodyOf(kind, { x: ax, y: ay }, { x: bx, y: by }, r, src);
      const { stools, facing, clear } = describePlan(src).furniture[0]!.seating![0]!;
      let walked = 1200;
      for (const s of stools)
        for (let side = -199.9; side <= 199.9; side += 2)
          for (let d = 0; d < walked; d += 4)
            if (
              inside({
                x: s.x + facing.y * side - facing.x * (200 + d),
                y: s.y - facing.x * side - facing.y * (200 + d),
              })
            )
              walked = d;
      // A step of 4 mm, and 2 mm across a face met at up to 45 degrees or so, may pass a corner by.
      expect(clear!.measured, thing).toBeLessThanOrEqual(walked + 1e-6);
      expect(walked - clear!.measured, thing).toBeLessThan(40);
      if (walked < 1200) met++;
      else free++;
    }
    expect(met).toBeGreaterThan(20);
    expect(free).toBeGreaterThan(5);
  });
});

interface P {
  x: number;
  y: number;
}
/** Is a point in the body drawn from `a` to `b`? Each by its own definition, none by the compiler's clipping. */
function bodyOf(kind: number, a: P, b: P, r: number, src: string): (p: P) => boolean {
  if (kind === 2) {
    const c = { x: a.x - 900, y: a.y + 900 };
    const side = (p: P, q: P, o: P) => Math.sign((q.x - p.x) * (o.y - p.y) - (q.y - p.y) * (o.x - p.x));
    return (p) => side(a, b, p) === side(b, c, p) && side(b, c, p) === side(c, a, p);
  }
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const t = { x: (b.x - a.x) / len, y: (b.y - a.y) / len };
  if (kind === 0)
    return (p) => {
      const [on, off] = [(p.x - a.x) * t.x + (p.y - a.y) * t.y, (p.x - a.x) * t.y - (p.y - a.y) * t.x];
      return on >= 0 && on <= len && Math.abs(off) <= 50;
    };
  // The minor arc of radius r on the side the word names, and the square ends of the wall.
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  const h = Math.sqrt(r * r - (len * len) / 4);
  const s = / cw /.test(src) ? 1 : -1;
  const c = { x: mid.x - t.y * h * s, y: mid.y + t.x * h * s };
  const end = (p: P, e: P, away: P) => {
    const u = { x: (e.x - c.x) / r, y: (e.y - c.y) / r };
    const v = { x: -u.y, y: u.x };
    const to = Math.sign((away.x - e.x) * v.x + (away.y - e.y) * v.y);
    const [across, past] = [(p.x - e.x) * u.x + (p.y - e.y) * u.y, -to * ((p.x - e.x) * v.x + (p.y - e.y) * v.y)];
    return Math.abs(across) <= 50 && past >= 0 && past <= 50;
  };
  return (p) => {
    if (end(p, a, b) || end(p, b, a)) return true;
    if (Math.abs(Math.hypot(p.x - c.x, p.y - c.y) - r) > 50) return false;
    const angle = (q: P) =>
      Math.acos(((q.x - c.x) * (mid.x - c.x) + (q.y - c.y) * (mid.y - c.y)) / (Math.hypot(q.x - c.x, q.y - c.y) * h));
    return angle(p) <= angle(a);
  };
}

suite("W_SEAT_SPACING: 600 mm of side for each person", () => {
  const SPACING = "W_SEAT_SPACING";
  const wide = (w: number, n: number) =>
    plan(`furniture island at (0,0) size ${w}x900 seating bottom stools ${n} overhang 300`);

  it("warns on the third stool of the design, on `stools 3`, and its count clears it", () => {
    const src = plan(five("stools 3 overhang 300"));
    const [d, ...rest] = found(src);
    expect(rest).toEqual([]);
    expect(d).toMatchObject({
      code: SPACING,
      message:
        '3 stools on this 1329 mm edge of island "kitchen_island" leave 443 mm per person. Allowing 600 mm each would take 1800 mm.',
      hints: ["Try `stools 2`, or choose a longer edge."],
    });
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("stools 3");
    expect(codes(src.replace("stools 3", /`(stools \d+)`/.exec(d!.hints![0]!)![1]!))).toEqual([]);
  });

  it("compares before it rounds: 600 passes, anything less warns and never prints 600", () => {
    expect(codes(wide(1800, 3))).toEqual([]);
    const [d] = found(wide(1799, 3));
    expect(d).toMatchObject({ code: SPACING, message: expect.stringContaining("leave 599 mm per person") });
    expect(found(wide(1200, 3))[0]!.message).toContain("leave 400 mm per person");
  });

  it("one stool on a short side has no fewer to try", () => {
    expect(found(wide(500, 1))).toMatchObject([
      {
        code: SPACING,
        message:
          '1 stool on this 500 mm edge of island "island_1" leaves 500 mm per person. Allowing 600 mm would take 600 mm.',
        hints: ["Choose a longer edge."],
      },
    ]);
  });

  it("the count it offers always passes, whatever the length", () => {
    for (let w = 1210; w < 9000; w += 370) {
      const n = Math.floor(w / 400);
      const [d] = found(wide(w, n));
      const fits = Number(/`stools (\d+)`/.exec(d!.hints![0]!)![1]);
      expect(codes(wide(w, fits)), `${w}`).not.toContain(SPACING);
      expect(codes(wide(w, fits + 1)), `${w}`).toContain(SPACING);
    }
  });

  it("the ruleset sets the figure or turns the rule off", () => {
    const src = wide(1799, 3);
    expect(lint(src, { ruleset: { seatPlaceWidthMm: 590 } })).toEqual([]);
    expect(lint(src, { ruleset: { seatPlaceWidthMm: null } })).toEqual([]);
    expect(lint(wide(1800, 3), { ruleset: { seatPlaceWidthMm: 700 } })[0]!.message).toContain("Allowing 700 mm");
  });
});

suite("each stool is an obstacle by its own outline", () => {
  const binned = (y: number, seats = " seating edge from (940,1422) to (0,483) stools 2 overhang 300") =>
    plan(`furniture island id=k ${FIVE}${seats}\n  furniture trash_bin at (50,${y}) size 200x200`);

  it("the bin of #2783 overlaps the second stool at y 1050 and clears both at 1200, inside the same box", () => {
    expect(found(binned(1050))).toMatchObject([
      { code: "W_FURNITURE_OVERLAP", message: 'Furniture "stool" overlaps "trash_bin".' },
    ]);
    expect(codes(binned(1200))).toEqual([]);
    for (const y of [1050, 1200]) expect(codes(binned(y, ""))).toEqual([]);
  });

  /** What each check says of the stools alone: nothing without the clause, its code and every hint that names a thing
   *  to move with it. An author reads these, and no edit moves a stool by itself. */
  const ROOMED = (rest: string) => `room id=r at (-3000,-3000) size 9000x9000\n  ${rest}`;
  const LOW = "wall id=w interior thickness 100 { (-500,1550) (3000,1550) }\n  ";
  it.each([
    [
      "W_FURNITURE_WALL_COLLISION",
      "wall id=w interior thickness 100 { (-500,1300) (3000,1300) }",
      ['Move island "isl", whose stool it is, further from wall "w", or seat another side of it.'],
    ],
    [
      "W_FURNITURE_OVERLAP",
      "column id=c at (300,1150) size 200x200",
      [
        'Move island "isl", whose stool it is, clear of column "c", or seat fewer: whether a column can move is not in the plan.',
      ],
    ],
    [
      "W_FURNITURE_OVERLAP",
      "furniture trash_bin id=b at (300,1100) size 200x200",
      ['Move "b" or island "isl" so that they stand apart: a stool moves with its island.'],
    ],
    [
      "W_FURNITURE_ON_VOID",
      "void id=v at (200,1100) size 400x250",
      [
        'Move island "isl", whose stool it is, or seat another side of it, so it clears `v` (3200–3600 mm from the left of the room, 4100–4350 mm from its top), or move the void.',
      ],
    ],
    [
      "W_FURNITURE_ON_STAIR",
      "stair id=s at (0,1100) size 3000x900 dir up",
      [
        'Move island "isl", whose stool it is, or seat another side of it, so it clears the part of `s` with too little headroom to stand under (x 1000–3000, y 1100–2000), or move the stair.',
      ],
    ],
    [
      "W_SWING_OBSTRUCTED",
      "wall id=w interior thickness 100 { (-500,1850) (3000,1850) }\n  door id=d at (1200,1850) width 800 wall w hinge left swing in\n  door id=e at (2500,1850) width 800 wall w hinge left swing out",
      [
        'Move the door along its wall (`on <wall> at <pos>`), or the obstruction (a stool moves with its island, "isl").',
      ],
    ],
    [
      "W_DOORWAY_BLOCKED",
      `${LOW}door id=d at (1000,1550) width 900 wall w hinge left swing in`,
      [
        'Move island "isl", whose stool it is, 200 mm clear of the opening, or seat another side of it.',
        "Or move the door along its wall (`on <wall> at <pos>`) so its landing misses every piece.",
      ],
    ],
    [
      "W_DOORWAY_BLOCKED",
      `${LOW}opening id=o at (400,1550) width 900 wall w`,
      [
        'Move island "isl", whose stool it is, 200 mm clear of the opening, or seat another side of it.',
        'Or move the opening along its wall (`on <wall> at <pos>`) so its landing misses "stool".',
      ],
    ],
    [
      "W_DOORWAY_BLOCKED",
      `${LOW}opening id=o at (1000,1550) width 2400 wall w`,
      [
        'Move island "isl", whose stool it is, out of the opening\'s approach (300 mm past each face of the wall) or along it, so 1200 mm of the opening stays clear.',
        'Or widen the opening, or move it along its wall (`on <wall> at <pos>`), so a 1200 mm stretch of it misses island "isl".',
      ],
    ],
    [
      "W_FURN_CLEARANCE",
      "furniture sink id=k at (200,1900) size 600x500 rotate 180",
      ['Move island "isl", whose stool it is, 50 mm further from the front of "sink".'],
    ],
  ])("%s %s", (code, thing, hints) => {
    const src = (seats: string) => plan(ROOMED(`${BOX}${seats}\n  ${thing}`));
    const without = codes(src(""));
    expect(without).not.toContain(code);
    const ds = found(src(` ${SEATS}`)).filter((d) => d.code === code);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints!.filter((h) => /isl|stool|misses/.test(h))).toEqual(hints);
    for (const d of ds) expect(d.hints!.join()).not.toMatch(/resize|repair/);
  });

  it("a worktop and a stool of it before one exit go as far as the stool must", () => {
    const src = plan(
      `wall id=w exterior thickness 200 { (-3000,-3000) (6000,-3000) (6000,2000) (-3000,2000) close }\n  room id=r at (-3000,-3000) size 9000x5000\n  ${BOX} ${SEATS}\n  door id=d at (1200,2000) width 900 wall w hinge left swing out`,
    );
    const hint = (s: string) => found(s).find((d) => d.code === "W_EXIT_APPROACH_BLOCKED")?.hints?.[0];
    // The stools reach y 1400, and the wall's face is at 1900.
    expect(hint(src)).toBe(
      'Move island "isl" and its stools 414 mm further from the wall, so it stands 914 mm clear of the doorway, or slide it along the wall clear of the door\'s span.',
    );
    expect(hint(src.replace("at (0,0) size", "at (0,-414) size"))).toBeUndefined();
  });

  it("two things alike in two stools' way are two warnings", () => {
    const src = plan(
      `${BOX} ${SEATS}\n  furniture trash_bin id=b1 at (300,1100) size 200x200\n  furniture trash_bin id=b2 at (1900,1100) size 200x200`,
    );
    expect(found(src).map((d) => [d.code, d.hints])).toEqual(
      ["b1", "b2"].map((b) => [
        "W_FURNITURE_OVERLAP",
        [`Move "${b}" or island "isl" so that they stand apart: a stool moves with its island.`],
      ]),
    );
    // One thing in two stools' way is one.
    const one = plan(`${BOX} ${SEATS}\n  furniture bench id=b at (300,1100) size 1800x200`);
    expect(codes(one)).toEqual(["W_FURNITURE_OVERLAP"]);
  });

  it("two slanted walls as deep in two stools are two warnings", () => {
    const isl = `furniture island id=isl polygon ${ISLAND.ring} ${ISLAND.seat}`;
    const { stools: s, facing: f } = describePlan(plan(isl)).furniture[0]!.seating![0]!;
    // 210 mm to the outer side of each stool's middle, so that 40 of the 100 mm are in the stool.
    const at = (i: number, x: number, y: number) => `(${s[i]!.x - f.y * x - f.x * y},${s[i]!.y + f.x * x - f.y * y})`;
    const wall = (id: string, i: number, x: number) =>
      `wall id=${id} interior thickness 100 { ${at(i, x, 0)} ${at(i, x, 600)} }`;
    const ds = found(plan(`${isl}\n  ${wall("w1", 0, -210)}\n  ${wall("w2", 1, 210)}`));
    expect(ds.map((d) => d.message)).toEqual(
      Array(2).fill('Furniture "stool" penetrates an interior wall — 40 mm into its 100 mm thickness.'),
    );
    expect(ds.map((d) => /wall "(\w+)"/.exec(d.hints![0]!)![1])).toEqual(["w1", "w2"]);
  });

  it.each([
    ["(-100,1500) (2500,1350)", "up to the right"],
    ["(-100,1350) (2500,1500)", "up to the left"],
  ])("one slanted wall %s in several stools is named once, at its deepest", (line) => {
    const ds = found(plan(`${BOX} ${SEATS}\n  wall id=w interior thickness 100 { ${line} }`));
    // Its near face is 50 mm off the line. The outer corner of the end stool, (2200,1400) or its mirror image, stands
    // 2300 along the line's 2600, where the line has fallen 150 x 2300 / 2600 from 1500.
    const depth = ((1400 - (1500 - (150 * 2300) / 2600)) * 2600) / Math.hypot(2600, 150) + 50;
    expect(ds.map((d) => d.message)).toEqual([
      `Furniture "stool" penetrates an interior wall — ${Math.round(depth)} mm into its 100 mm thickness.`,
    ]);
  });

  it("an island and its own stools are no collision, turned or mirrored or drawn by an outline", () => {
    for (const turn of ["", " rotate 90", " rotate 180", " rotate 270", " mirror", " rotate 90 mirror"])
      for (const side of ["top", "right", "bottom", "left"])
        expect(
          codes(plan(`furniture island at (0,0) size 2000x1900${turn} seating ${side} stools 3 overhang 300`)),
        ).toEqual([]);
    expect(codes(plan(five("stools 2 overhang 300")))).toEqual([]);
  });

  it("two islands whose stools stand on one another are", () => {
    const src = plan(
      `${BOX} ${SEATS}\n  furniture island id=far at (0,1600) size 2400x1000 seating top stools 3 overhang 300`,
    );
    expect(found(src).filter((d) => d.code === "W_FURNITURE_OVERLAP")).toHaveLength(1);
  });

  it("a stool on a slanted side is its own turned square, not the box round it", () => {
    // The stool by (0,483) is centred on (93.654,859.247): its square stands on a corner, 282.8 mm from the middle.
    const bin = (at: string) =>
      found(
        plan(
          `furniture island id=isl polygon ${ISLAND.ring} ${ISLAND.seat}\n  furniture trash_bin at ${at} size 20x20`,
        ),
      );
    expect(bin("(-180,1120)").map((d) => d.code)).not.toContain("W_FURNITURE_OVERLAP");
    expect(bin("(-60,930)").map((d) => d.message)).toContain('Furniture "stool" overlaps "trash_bin".');
  });

  it("a stool may stand over the line between two rooms open to each other", () => {
    const src = plan(
      "room id=kitchen at (-1000,-1000) size 5000x2100\n  room id=dining at (-1000,1100) size 5000x3000\n  " +
        `${BOX} in kitchen ${SEATS}`,
    );
    expect(codes(src)).not.toContain("W_FIXTURE_WRONG_ROOM");
  });

  it("the walk goes round the stools", () => {
    const home = (seats: string, y: number) =>
      plan(
        `wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=living at (0,0) size 6000x2500 label "Living"
  room id=bed at (0,2500) size 6000x2500 label "Study"
  wall id=p interior thickness 100 { (0,2500) (6000,2500) }
  door id=front at (700,0) width 900 wall w hinge left swing in
  door id=inner at (700,2500) width 900 wall p hinge left swing out
  furniture island id=isl at (2200,${y}) size 2400x1000 ${seats}
  furniture sideboard at (0,1000) size 500x600`,
      );
    const narrow = (src: string) => codes(src).filter((c) => c === "W_PATH_TOO_NARROW" || c === "W_ROOM_NO_CLEAR_PATH");
    const left = "seating left stools 1 overhang 300";
    expect(narrow(home("", 400))).toEqual([]);
    const src = home(left, 400).replace("at (2200,", "at (1400,");
    expect(narrow(src.replace(left, ""))).toEqual([]);
    expect(narrow(src).length).toBeGreaterThan(0);
  });
});

suite("one island's stools in a narrow way", () => {
  const room = (size: string, at: string, n: number) =>
    plan(`room id=liv at (0,0) size 6000x5000 uses living
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  door id=f at (3000,0) width 900 wall w hinge left swing out
  furniture island id=isl at ${at} size ${size} seating top stools ${n} overhang 300`);
  it.each([
    ["two stools, a way left", room("1200x900", "(2400,850)", 2)],
    ["two stools, none left", room("1200x900", "(2400,700)", 2)],
    ["the worktop and a stool", room("1200x900", "(2400,700)", 3)],
  ])("%s: the hint names the island once", (_name, src) => {
    const [hint] = found(src).find((d) => d.code === "W_PATH_TOO_NARROW")!.hints!;
    expect(hint).toMatch(/^Move (island )?`isl` clear of the doorway it closes, so 700 mm of clear width survives\.$/);
  });

  it("says so of a worktop and its one stool in a closed corridor, with no door to blame", () => {
    const src = plan(`room id=hall at (0,0) size 6000x1500 uses hall
  room id=liv at (6000,0) size 4000x4000 uses living
  wall exterior thickness 200 { (0,0) (10000,0) (10000,4000) (6000,4000) (6000,1500) (0,1500) close }
  wall id=p partition thickness 100 { (6000,0) (6000,1500) }
  door id=f on hall.left at center width 900 swing into hall
  door id=d on p at 500 width 900 swing into liv
  furniture island id=isl polygon (4700,0) (5600,0) (5800,1500) (4700,1500) seating edge from (5600,0) to (5800,1500) stools 1 overhang 200`);
    const hint = found(src)
      .flatMap((d) => d.hints ?? [])
      .find((h) => h.includes("clear of the doorway"));
    expect(hint).toBe("Move `isl` clear of the doorway it closes, so 700 mm of clear width survives.");
  });
});

suite("a slanted island's stools beside an outline", () => {
  // The middle of one stool is (564,1329). Turned with its edge, it is a diamond 283 from middle to corner, so its box
  // has empty corners. The first outline stands in the lower left one; the second reaches 64 left of and 71 below the
  // middle, well inside.
  const CLEAR = ["(281,1611)", "(401,1611)", "(281,1491)"];
  const INTO = ["(300,1600)", "(500,1600)", "(500,1400)"];
  const hits = (corners: string[], first: boolean, frame: number): Diagnostic[] => {
    const island = five("stools 2 overhang 300");
    const other = `furniture sideboard id=s polygon ${corners.join(" ")}`;
    return found(
      plan(`component kit() {
  ${first ? `${other}\n  ${island}` : `${island}\n  ${other}`}
}
place kit() as k at (5000,5000) rotate ${(frame % 4) * 90}${frame > 3 ? " mirror x" : ""}`),
    ).filter((d) => d.code === "W_FURNITURE_OVERLAP");
  };

  it("is judged by the two outlines in every frame, order and winding", () => {
    for (let frame = 0; frame < 8; frame++)
      for (const first of [false, true])
        for (const turn of [false, true]) {
          const way = (c: string[]) => (turn ? [...c].reverse() : c);
          expect(hits(way(CLEAR), first, frame)).toEqual([]);
          const into = hits(way(INTO), first, frame);
          expect(into).toHaveLength(1);
          // Stools are read after every written piece, so the order of the two lines does not move the hint.
          expect(into[0]!.hints).toEqual([
            'Move "k.s" or island "k.kitchen_island" so that they stand apart: a stool moves with its island.',
          ]);
        }
  });
});

suite("a seat written on a placed stool", () => {
  const TWICE = "W_SEAT_DRAWN_TWICE";
  it.each([
    "stool at (200,1000) size 400x400",
    "barstool at (250,1050) size 350x350",
    "chair at (1150,1200) size 450x450",
  ])("%s is named once, and the fix leaves nothing", (seat) => {
    const src = plan(`${BOX} ${SEATS}\n  furniture ${seat}`);
    const ds = found(src);
    expect(ds.map((d) => d.code)).toEqual([TWICE]);
    const fixed = applyFixes(
      src,
      ds.flatMap((d) => d.fixes ?? []),
      { maxApplicability: "maybe-incorrect" },
    ).output;
    expect(codes(fixed)).toEqual([]);
    expect(describePlan(fixed).furniture).toHaveLength(1);
  });

  it("a seat beside the stools, or in the corner of their box on a diagonal, is neither", () => {
    expect(codes(plan(`${BOX} ${SEATS}\n  furniture stool at (600,1000) size 400x400`))).toEqual([]);
    expect(codes(plan(`${five("stools 2 overhang 300")}\n  furniture stool at (-150,1250) size 350x350`))).toEqual([]);
  });

  it("with the seat rule off the overlap is still reported", () => {
    const src = plan(`${BOX} ${SEATS}\n  furniture stool at (200,1000) size 400x400`);
    expect(lint(src, { ruleset: { seatTableReachMm: null } }).map((d) => d.code)).toEqual(["W_FURNITURE_OVERLAP"]);
  });
});

suite("one island's stools against two others", () => {
  it("names each of the two once", () => {
    const row = (id: string, x: number, y: number, side: string) =>
      `furniture island id=${id} at (${x},${y}) size 1800x900 seating ${side} stools 3 overhang 300`;
    // `a` faces down into the stools of `b` and of `c`, which face up and touch no island.
    const src = plan([row("a", 1000, 0, "bottom"), row("b", 0, 1600, "top"), row("c", 2000, 1600, "top")].join("\n  "));
    const hints = lint(src)
      .filter((d) => d.code === "W_FURNITURE_OVERLAP")
      .map((d) => d.hints![0]);
    expect(hints.sort()).toEqual(
      ["b", "c"].map(
        (o) => `Move island "a" or island "${o}" so that they stand apart: a stool moves with its island.`,
      ),
    );
  });
});

suite("the same kitchen placed twice, turned and mirrored, on two storeys", () => {
  const body = (wall: string) => `plan "Twice" {
  units mm
  component kitchen() {
    ${five("stools 3 overhang 300 clear behind 900")}
    wall id=w interior thickness 100 { ${wall} }
    furniture trash_bin at (350,1000) size 200x200
  }
  level 0 { place kitchen() as a at (4000,4000) }
  level 1 { place kitchen() as b at (4000,4000) rotate 90 mirror x }
}`;
  it("finds the same on both", () => {
    const ds = found(body("(1,2362) (-939,1423)"));
    const on = (level: number) => ds.filter((d) => d.level === level).map((d) => [d.code, d.message]);
    expect([...new Set(on(0).map(([c]) => c))].sort()).toEqual([
      "W_FURNITURE_OVERLAP",
      "W_FURN_CLEAR_FRONT",
      "W_SEAT_SPACING",
    ]);
    const named = (level: number, id: string) =>
      on(level).map(([c, m]) => [c, m!.replace(`island "${id}.kitchen_island"`, "the island")]);
    expect(named(1, "b").sort()).toEqual(named(0, "a").sort());
    expect(found(body("(1,2402) (-939,1463)")).map((d) => d.code)).not.toContain("W_FURN_CLEAR_FRONT");
  });
});

suite("repair", () => {
  const roomed = (rest: string) =>
    `plan "P" {\n  units mm\n  grid 50\n  wall exterior thickness 200 { (0,0) (8000,0) (8000,7000) (0,7000) close }\n  room id=r at (0,0) size 8000x7000\n  ${rest}\n}`;
  const isl = (x: number, y: number) => `furniture island id=isl at (${x},${y}) size 2400x1000 ${SEATS}`;

  it("moves a later piece off a stool, and not without the clause", () => {
    const src = roomed(`${isl(2000, 1500)}\n  furniture trash_bin id=bin at (2250,2700) size 200x200`);
    expect(codes(src)).toContain("W_FURNITURE_OVERLAP");
    const out = repair(src);
    expect(out.changed).toBe(true);
    expect(codes(out.source)).not.toContain("W_FURNITURE_OVERLAP");
    expect(out.source).toContain(isl(2000, 1500));
    expect(repair(src.replace(` ${SEATS}`, "")).changed).toBe(false);
  });

  it("moves an island out of a wall with its stools, whose clause it keeps", () => {
    const src = roomed(isl(-50, 1500));
    const out = repair(src);
    expect(out.changed).toBe(true);
    expect(out.source).toContain(SEATS);
    const at = (s: string) => describePlan(s).furniture[0]!;
    const [was, now] = [at(src), at(out.source)];
    const dx = now.seating![0]!.from.x - was.seating![0]!.from.x;
    expect(dx).toBeGreaterThan(0);
    expect(now.seating![0]!.stools.map((p) => p.x - dx)).toEqual(was.seating![0]!.stools.map((p) => p.x));
  });

  it("says so, and moves nothing, when only a stool is in the wrong", () => {
    for (const thing of [
      isl(2000, 5600), // its stools run into the wall below
      `${isl(2000, 1500)}\n  column id=c at (2300,2650) size 200x200`,
    ]) {
      const out = repair(roomed(thing));
      expect(out.changed).toBe(false);
      expect(out.unresolved).toMatchObject([{ id: "isl", reason: expect.stringContaining("`seating`") }]);
    }
  });

  it("never pushes an island where its stools would hit something new", () => {
    // Out of the wall the worktop goes right, and its first stool with it, into the column.
    const src = roomed(`${isl(-50, 1500)}
  column id=c at (600,2650) size 200x200`);
    expect(codes(src).filter((c) => c!.startsWith("W_FURNITURE"))).toEqual(["W_FURNITURE_WALL_COLLISION"]);
    const out = repair(src);
    expect(codes(out.source)).not.toContain("W_FURNITURE_OVERLAP");
    expect(out.unresolved.map((u) => u.id)).toContain("isl");
  });

  it("leaves an island where it is when its stools would go into the next wall", () => {
    // 1,350 mm between the faces, for a worktop of 1,000 and stools of 400.
    const src = (room: number) =>
      `plan "P" {\n  units mm\n  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,${room}) (0,${room}) close }\n  ${isl(2000, 50)}\n}`;
    const out = repair(src(1550));
    expect(out.changed).toBe(false);
    expect(out.unresolved).toMatchObject([
      {
        id: "isl",
        reason:
          'at its final position it penetrates wall "w" — moving it to (2000,100) would leave a stool of it in wall "w", which the plan does not have now — left in place; adjust manually',
      },
    ]);
    // With the room for both, it is moved and nothing is left.
    const wide = repair(src(1600));
    expect(wide.source).toContain(isl(2000, 100));
    expect(codes(wide.source)).not.toContain("W_FURNITURE_WALL_COLLISION");
  });

  it("does not call an island clear of a sofa its stools stay in, and says what of the stools", () => {
    const sofa = "furniture sofa id=s at (2000,2900) size 2400x900";
    const src = roomed(`${sofa}\n  ${isl(2000, 2000)}`);
    const out = repair(src);
    expect(out.changes).toEqual([]);
    expect(out.unresolved.map((u) => [u.id, u.reason])).toEqual([
      [
        "isl",
        'at its final position it overlaps "s" — moving it to (2000,1900) would leave a stool of it in "s" — left in place; adjust manually',
      ],
      ["isl", "W_FURNITURE_OVERLAP — its stools stand there — move the island, or change its `seating`, by hand"],
    ]);
    expect(repair(src.replace(` ${SEATS}`, "")).changes).toHaveLength(1);
  });

  it("clears a wide opening that the stools help to block, as lint reads it", () => {
    // The opening runs x 2,900-5,500. The stools leave 1,300 mm of it, and the bin across the wall 600 mm of that.
    const src = (seats: string) =>
      roomed(
        `wall id=p interior thickness 100 { (0,3550) (8000,3550) }\n  opening id=o at (4200,3550) width 2600 wall p\n  ${isl(2000, 2000)}\n  furniture trash_bin id=bin at (4800,3700) size 200x200`,
      ).replace(SEATS, seats);
    expect(codes(src(SEATS))).toContain("W_DOORWAY_BLOCKED");
    const out = repair(src(SEATS));
    expect(out.changes.map((c) => c.id)).toEqual(["bin"]);
    expect(codes(out.source)).not.toContain("W_DOORWAY_BLOCKED");
    expect(codes(src(""))).not.toContain("W_DOORWAY_BLOCKED");
    expect(repair(src("")).changed).toBe(false);
  });
});
