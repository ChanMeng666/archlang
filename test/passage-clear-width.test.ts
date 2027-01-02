/**
 * RM9.984: the walk through a hall, a circulation space or an entry is as wide as its walls and columns leave it,
 * not only as its doors. Every width here is worked out by hand in the comment beside it.
 */
import { describe as suite, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { describe, lint, lintWithCoverage } from "../src/index.js";

type P = readonly [number, number];
type Turn = (p: P) => P;

const ORIGIN = 20000;
/** The eight ways a plan can lie on its grid, about one point so every coordinate stays whole. */
const EIGHT: Array<[string, Turn]> = [
  ["as drawn", ([x, y]) => [x, y]],
  ["turned 90", ([x, y]) => [-y, x]],
  ["turned 180", ([x, y]) => [-x, -y]],
  ["turned 270", ([x, y]) => [y, -x]],
  ["mirrored", ([x, y]) => [-x, y]],
  ["mirrored, turned 90", ([x, y]) => [-y, -x]],
  ["mirrored, turned 180", ([x, y]) => [x, -y]],
  ["mirrored, turned 270", ([x, y]) => [y, x]],
];
const by = (degrees: number): Turn => {
  const a = (degrees * Math.PI) / 180;
  return ([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)];
};

interface Wall {
  id: string;
  thickness: number;
  /** A point, or a point reached along an arc of that radius (negative: turning the other way). */
  points: Array<P | readonly [number, number, number]>;
  close?: true;
}
interface Plan {
  walls: Wall[];
  rooms: Array<{ id: string; uses: string; ring: P[] }>;
  /** A door 1000 wide, 940 clear: on which wall, and how far along it. */
  doors: Array<[wall: string, along: number, kind?: string]>;
  /** Each by its middle. */
  columns?: Array<{ at: P; w: number; h: number }>;
}

const num = (v: number): string => String(Number(v.toFixed(4)));
function source(plan: Plan, turn: Turn = ([x, y]) => [x, y]): string {
  const at = (p: P): string => {
    const [x, y] = turn(p);
    return `(${num(x + ORIGIN)},${num(y + ORIGIN)})`;
  };
  const flipped = ((): boolean => {
    const [o, a, b] = [turn([0, 0]), turn([1, 0]), turn([0, 1])];
    return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]) < 0;
  })();
  const line = plan.walls.map((w) => {
    const points = w.points.map((p) => {
      const r = p[2];
      if (r === undefined) return at([p[0], p[1]]);
      return `arc ${at([p[0], p[1]])} radius ${Math.abs(r)} ${r > 0 !== flipped ? "cw" : "ccw"}`;
    });
    const kind = w.id === "ext" ? "exterior" : "partition";
    return `wall id=${w.id} ${kind} thickness ${w.thickness} { ${points.join(" ")}${w.close ? " close" : ""} }`;
  });
  return [
    'plan "Passage" {',
    "units mm",
    ...line,
    ...plan.rooms.map((r) => `room id=${r.id} polygon ${r.ring.map(at).join(" ")} label "${r.id}" uses ${r.uses}`),
    ...plan.doors.map(([wall, along, kind], i) => `${kind ?? "door"} id=d${i} on ${wall} at ${along} width 1000`),
    ...(plan.columns ?? []).map((c) => {
      const [x, y] = turn(c.at);
      const [w, h] = Math.abs(turn([1, 0])[0] - turn([0, 0])[0]) > 0.5 ? [c.w, c.h] : [c.h, c.w];
      return `column at (${num(x + ORIGIN - w / 2)},${num(y + ORIGIN - h / 2)}) size ${w}x${h}`;
    }),
    "}",
  ].join("\n");
}

/** The walk's width to the room, or the widest way towards it where a body of 600 mm does not get there. */
const clear = (src: string, room = "bed"): number | undefined => {
  const walk = describe(src).circulation;
  return (
    walk?.rooms.find((r) => r.roomId === room)?.bottleneckClearWidthMm ??
    walk?.blocked?.find((r) => r.roomId === room)?.widestWayInMm
  );
};
const narrow = (src: string, profile?: "accessibility-advisory"): string[] =>
  lint(src, profile ? { profile } : {})
    .filter((d) => d.code === "W_PATH_TOO_NARROW")
    .map((d) => d.message);

/**
 * A passage 8000 long along the top of a house, its front door at the left of the outer wall and the bedroom's door
 * at the right of the partition. The outer wall is 200 thick and the partition 100, so centrelines `c` apart leave
 * c - 150 between their faces.
 */
const house = (c: number, more: Partial<Plan> = {}, uses = "circulation"): Plan => ({
  walls: [
    {
      id: "ext",
      thickness: 200,
      points: [
        [0, 0],
        [8000, 0],
        [8000, c + 4000],
        [0, c + 4000],
      ],
      close: true,
    },
    {
      id: "p",
      thickness: 100,
      points: [
        [0, c],
        [8000, c],
      ],
    },
    ...(more.walls ?? []),
  ],
  rooms: [
    {
      id: "corr",
      uses,
      ring: [
        [0, 0],
        [8000, 0],
        [8000, c],
        [0, c],
      ],
    },
    {
      id: "bed",
      uses: "bedroom",
      ring: [
        [0, c],
        [8000, c],
        [8000, c + 4000],
        [0, c + 4000],
      ],
    },
  ],
  doors: more.doors ?? [
    ["ext", 1000],
    ["p", 7000],
  ],
  ...(more.columns ? { columns: more.columns } : {}),
});

const nib = (...points: Wall["points"]): Partial<Plan> => ({ walls: [{ id: "nib", thickness: 100, points }] });
const BED = 4000;

/** A hall with many short walls in it, one storey of it; every wall is a side the work has to count. */
const stubbed = (stubs: number, more = ""): string => `
  wall id=ext exterior thickness 200 { (0,0) (60000,0) (60000,12000) (0,12000) close }
  wall id=p partition thickness 100 { (0,8000) (60000,8000) }
  room id=corr at (0,0) size 60000x8000 uses hall
  room id=bed at (0,8000) size 60000x4000 uses bedroom
  door on ext at 1000 width 1000
  door on p at 59000 width 1000
  for i in 0..${stubs} { wall partition thickness 60 { (2000 + (i % 100) * 500, 1500 + floor(i / 100) * 140) (2200 + (i % 100) * 500, 1700 + floor(i / 100) * 140) } }
  ${more}`;
const hall = (stubs: number, more = ""): string => `plan "Big" {\n  units mm\n${stubbed(stubs, more)}\n}`;

/** An L: 8000 along the top and 8000 down the right, `a` and `b` between the centrelines of its two legs. */
const elbow = (a: number, b: number): Plan => ({
  walls: [
    {
      id: "ext",
      thickness: 200,
      points: [
        [0, 0],
        [8000, 0],
        [8000, 8000],
        [0, 8000],
      ],
      close: true,
    },
    {
      id: "p",
      thickness: 100,
      points: [
        [0, a],
        [8000 - b, a],
        [8000 - b, 8000],
      ],
    },
  ],
  rooms: [
    {
      id: "corr",
      uses: "hall",
      ring: [
        [0, 0],
        [8000, 0],
        [8000, 8000],
        [8000 - b, 8000],
        [8000 - b, a],
        [0, a],
      ],
    },
    {
      id: "bed",
      uses: "bedroom",
      ring: [
        [0, a],
        [8000 - b, a],
        [8000 - b, 8000],
        [0, 8000],
      ],
    },
  ],
  doors: [
    ["ext", 1000],
    ["p", 8000 - b + 6000],
  ],
});

/** The plans, with the width of the walk to the bedroom; the outer wall's inner face is at y 100. */
const CASES: Array<[string, Plan, number]> = [
  // The partition's near face is at 900 - 50: 850 - 100.
  ["a straight passage", house(900), 750],
  // The stub ends square at y 870: 870 - 100.
  ["one narrowed stretch", house(1500, nib([4000, 1500], [4000, 870])), 770],
  // Top leg 900 - 150, right leg 870 - 150; the corner itself is wider than either.
  ["an L, its second leg the narrower", elbow(900, 870), 720],
  ["an L, its first leg the narrower", elbow(830, 900), 680],
  // Faces at y 650 and 950: 550 on one side, 1450 - 950 = 500 on the other. The wider side is the way.
  ["a column in the middle", house(1500, { columns: [{ at: [4000, 800], w: 300, h: 300 }] }), 550],
  // From y 850 to the partition's face: 850 - 100.
  ["a column against a wall", house(1500, { columns: [{ at: [4000, 1150], w: 400, h: 600 }] }), 750],
  // Two columns in a row across it: faces at 100 + 300 and 1100: 700 between them.
  [
    "two columns across from each other",
    house(1500, {
      columns: [
        { at: [4000, 250], w: 300, h: 300 },
        { at: [4000, 1275], w: 300, h: 350 },
      ],
    }),
    700,
  ],
  // Two columns staggered: corners (3650,500) and (3950,900), a 3-4-5 triangle: 500.
  [
    "two columns on a slant",
    house(1500, {
      columns: [
        { at: [3500, 300], w: 300, h: 400 },
        { at: [4100, 1175], w: 300, h: 550 },
      ],
    }),
    500,
  ],
  // Down the direction (-0.6, -0.8) to (3400,700); the end's corners are 50 either side along (0.8, -0.6): y 670.
  ["a slanted wall", house(1500, nib([4000, 1500], [3400, 700])), 570],
  // Radius 2500 on a chord of 4000 rises 2500 - 1500 = 1000: centreline at y 700, face at 650.
  [
    "a curved wall",
    {
      ...house(1700),
      walls: [
        house(1700).walls[0]!,
        {
          id: "p",
          thickness: 100,
          points: [
            [0, 1700],
            [2000, 1700],
            [6000, 1700, 2500],
            [8000, 1700],
          ],
        },
      ],
      doors: [
        ["ext", 1000],
        ["p", 6000 + 2500 * 2 * Math.asin(0.8) - 4000 + 1000],
      ],
    },
    550,
  ],
  // A pocket 700 deep behind an inner wall, shut at one end: 1050 stays beside it, and the door (940) is narrower.
  ["an alcove nobody has to cross", house(2000, nib([3000, 1200], [5000, 1200], [5000, 2000])), 940],
  // An alcove's mouth 500 wide beside a passage 1050 wide.
  [
    "the mouth of a niche",
    house(2000, {
      walls: [
        {
          id: "n1",
          thickness: 100,
          points: [
            [0, 1200],
            [3950, 1200],
            [3950, 2000],
          ],
        },
        {
          id: "n2",
          thickness: 100,
          points: [
            [5900, 2000],
            [5900, 1200],
            [4550, 1200],
            [4550, 2000],
          ],
        },
      ],
    }),
    940,
  ],
  // An island: 950 - 50 - 50 - 100 = 750 above it, 2000 - 50 - 1000 = 950 below.
  ["two ways round, the wider one counted", house(2000, nib([3000, 900], [5000, 900])), 940],
  // 90 wide, less than one cell of the walking grid beside the stub.
  ["a door wider than the passage at its end", house(1000), 850],
];

suite("RM9.984: a passage's walls and columns hold the walk", () => {
  for (const [name, plan, want] of CASES)
    it(`${name}: ${want} mm, however the plan lies`, () => {
      for (const [lie, turn] of EIGHT) expect([lie, clear(source(plan, turn))]).toEqual([lie, want]);
      // A column is square to the sheet: a plan with one is not turned by less than a quarter.
      if (!plan.columns) for (const a of [7, 30, 45, 121]) expect([a, clear(source(plan, by(a)))]).toEqual([a, want]);
    });

  it("is open at both ends, between two openings", () => {
    const plan: Plan = {
      walls: [
        {
          id: "ext",
          thickness: 200,
          points: [
            [0, 0],
            [9000, 0],
            [9000, 3000],
            [0, 3000],
          ],
          close: true,
        },
        {
          id: "a",
          thickness: 100,
          points: [
            [3000, 0],
            [3000, 3000],
          ],
        },
        {
          id: "b",
          thickness: 100,
          points: [
            [6000, 0],
            [6000, 3000],
          ],
        },
        {
          id: "n",
          thickness: 100,
          points: [
            [3000, 900],
            [6000, 900],
          ],
        },
        {
          id: "s",
          thickness: 100,
          points: [
            [3000, 2200],
            [6000, 2200],
          ],
        },
        {
          id: "nib",
          thickness: 100,
          points: [
            [4500, 900],
            [4500, 1470],
          ],
        },
      ],
      rooms: [
        {
          id: "living",
          uses: "living",
          ring: [
            [0, 0],
            [3000, 0],
            [3000, 3000],
            [0, 3000],
          ],
        },
        {
          id: "corr",
          uses: "circulation",
          ring: [
            [3000, 900],
            [6000, 900],
            [6000, 2200],
            [3000, 2200],
          ],
        },
        {
          id: "bed",
          uses: "bedroom",
          ring: [
            [6000, 0],
            [9000, 0],
            [9000, 3000],
            [6000, 3000],
          ],
        },
      ],
      doors: [
        ["ext", 1500],
        ["a", 1550, "opening"],
        ["b", 1550, "opening"],
      ],
    };
    // 2150 - 1470.
    for (const [lie, turn] of EIGHT) expect([lie, clear(source(plan, turn))]).toEqual([lie, 680]);
  });
});

suite("RM9.984: what the lint says of it", () => {
  // Centrelines 850 and 1050 apart leave 700 and 900 exactly.
  it("reports nothing at exactly the minimum, and the first millimetre under it", () => {
    for (const [, turn] of EIGHT) {
      expect(narrow(source(house(850), turn))).toEqual([]);
      expect(narrow(source(house(849), turn))).toHaveLength(1);
      expect(narrow(source(house(1050), turn), "accessibility-advisory")).toEqual([]);
      expect(narrow(source(house(1049), turn), "accessibility-advisory")).toHaveLength(1);
    }
  });

  it("names the passage and the two faces, and widening it as the hint says clears it", () => {
    const [d] = lint(source(house(800))).filter((x) => x.code === "W_PATH_TOO_NARROW");
    expect(d!.message).toBe(
      'The walk from the entrance to "bed" squeezes to 650 mm (50 mm below the 700 mm minimum) — the bottleneck is the passage "corr", 650 mm clear between wall "ext" and wall "p", near (24000,20425).',
    );
    expect(d!.hints).toEqual([
      'Widen the passage "corr" to at least 700 mm clear between wall "ext" and wall "p", near (24000,20425).',
      "Or add a second way in (another door or a leafless `opening`) so the pinch is avoidable.",
    ]);
    expect(narrow(source(house(850)))).toEqual([]);
  });

  it("names a column, and says one passage once for all the rooms past it", () => {
    const plan = house(1500, { columns: [{ at: [4000, 800], w: 300, h: 300 }] });
    const two: Plan = {
      ...plan,
      walls: [
        ...plan.walls,
        {
          id: "q",
          thickness: 100,
          points: [
            [5000, 1500],
            [5000, 1500 + BED],
          ],
        },
      ],
      rooms: [
        plan.rooms[0]!,
        {
          id: "bed",
          uses: "bedroom",
          ring: [
            [5000, 1500],
            [8000, 1500],
            [8000, 5500],
            [5000, 5500],
          ],
        },
        {
          id: "den",
          uses: "office",
          ring: [
            [0, 1500],
            [5000, 1500],
            [5000, 5500],
            [0, 5500],
          ],
        },
      ],
      doors: [
        ["ext", 1000],
        ["p", 5800],
        ["p", 4500],
      ],
    };
    const said = narrow(source(two));
    expect(said).toHaveLength(1);
    expect(said[0]).toMatch(/squeezes to 550 mm .* the passage "corr", 550 mm clear between .*column ".*near \(/);
    expect(said[0]).toContain('wall "ext"');
  });

  it("reads a hall and an entry as it reads a circulation space, and no other room", () => {
    for (const uses of ["hall", "circulation", "entry"]) expect(clear(source(house(900, {}, uses)))).toBe(750);
    for (const uses of ["office", "living"]) expect(clear(source(house(900, {}, uses)))).toBe(940);
  });

  it("leaves furniture in a passage to the furniture's own reading", () => {
    // 900 is the clearance field's own figure beside the cabinet, and it is the same where no passage rule applies.
    for (const uses of ["circulation", "living"]) {
      const src = source(house(2050, {}, uses)).replace(/}$/, "furniture cabinet at (23000,20100) size 800x1300\n}");
      expect(clear(src)).toBe(900);
    }
  });

  it("reads a sofa_l in a passage as its L, whose empty corner is floor", () => {
    // 2400 clear. The box ends at y 1500 and the column starts at 1800: 300 between them. The sofa's back ends at
    // 1000, so there is more than the minimum in the corner the L leaves open, and none once it is mirrored.
    const src = (piece: string): string =>
      source(house(2550, { columns: [{ at: [4650, 2150], w: 300, h: 700 }] })).replace(/}$/, `furniture ${piece}\n}`);
    const at = "at (22500,20100) size 2600x1400";
    expect(narrow(src(`sofa_l ${at}`))).toEqual([]);
    for (const box of [`sofa ${at}`, `sofa_l ${at} mirror`]) expect(narrow(src(box)), box).toHaveLength(1);
  });

  it("reads a doorway a placed component cuts in the plan's own wall as one the plan writes there", () => {
    // The hall is 660 clear. From jamb to jamb is the doorway's to measure, also where its wall is found after placing.
    const plan = (door: string, before = ""): string => `plan "P" {
      units mm
      ${before}
      wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
      wall id=p partition thickness 100 { (0,810) (8000,810) }
      room id=hall at (0,0) size 8000x810 uses hall
      room id=r at (0,810) size 8000x4190 label "R" uses office
      door on ext at 1000 width 1000
      ${door}
    }`;
    const written = plan("door id=d at (6000,810) width 900 wall p");
    const placed = plan("place leaf() as k at (6000,810)", "component leaf() { door id=d at (0,0) width 900 }");
    const facts = (src: string) =>
      describe(src).circulation!.rooms.map((r) => [r.roomId, r.walkDistanceMm, r.bottleneckClearWidthMm]);
    expect(facts(placed)).toEqual(facts(written));
    expect(narrow(written)).toEqual([expect.stringContaining("660 mm clear between")]);
    expect(narrow(placed)).toEqual(narrow(written));
  });

  it("reads the end of a wall where three ends meet as it is drawn", () => {
    // Two partitions 100 thick run in line along the hall, y 950, and a third 300 thick stands on their joint from
    // behind. It stops on their face at 900, 800 clear, and not 150 past their line, which would leave 700.
    const src = `plan "P" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
      wall id=p1 partition thickness 100 { (0,950) (4000,950) }
      wall id=p2 partition thickness 100 { (4000,950) (8000,950) }
      wall id=t partition thickness 300 { (4000,5000) (4000,950) }
      room id=hall at (0,0) size 8000x950 uses hall
      room id=a at (0,950) size 4000x4050 uses office
      room id=b at (4000,950) size 4000x4050 uses office
      door on ext at 1000 width 1000
      door at (2000,950) width 1000 wall p1
      door at (6000,950) width 1000 wall p2
    }`;
    expect(clear(src, "b")).toBe(800);
  });

  it("finds the way along a passage so narrow that its slanted walls take a part of every cell", {
    timeout: 60_000,
  }, () => {
    for (const left of [200, 250, 300, 400])
      for (let degrees = 0; degrees < 90; degrees += 15) {
        const src = source(house(left + 150), by(degrees));
        expect([left, degrees, clear(src), narrow(src).length]).toEqual([left, degrees, left, 1]);
      }
  });

  it("holds the doorway's cells in a slanted wall past its jamb", () => {
    // Turned 10 degrees. The nib's near corner is (2550,550); the jamb is (2644,1440) in the face 125 in front of the
    // wall's middle at 1565: the shortest line to that face is 1440 - 864 = 576, a foot beside the jamb.
    const at = by(10);
    const pt = (x: number, y: number): string => at([x, y]).map(num).join(",");
    const ring = (...ps: P[]): string => ps.map(([x, y]) => `(${pt(x, y)})`).join(" ");
    const src = `plan "D" {
      units mm
      wall id=ext exterior thickness 200 { ${ring([0, 0], [5000, 0], [5000, 4565], [0, 4565])} close }
      wall id=p partition thickness 250 { ${ring([0, 1565], [5000, 1565])} }
      wall partition thickness 100 { ${ring([2687, 0], [2687, 864])} }
      room id=corr polygon ${ring([0, 0], [5000, 0], [5000, 1565], [0, 1565])} uses hall
      room id=bed polygon ${ring([0, 1565], [5000, 1565], [5000, 4565], [0, 4565])} uses bedroom
      door on ext at 1000 width 1000
      door on p at 3066 width 844
    }`;
    expect(clear(src)).toBe(576);
  });

  it("is the same with the walls written in feet and inches", () => {
    // 3ft is 914 between the centrelines, so 764 clear.
    const src = `plan "P" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (26ft,0) (26ft,16ft) (0,16ft) close }
      wall id=p partition thickness 100 { (0,3ft) (26ft,3ft) }
      room id=corr polygon (0,0) (26ft,0) (26ft,3ft) (0,3ft) uses hall
      room id=bed polygon (0,3ft) (26ft,3ft) (26ft,16ft) (0,16ft) label "卧室" uses bedroom
      door on ext at 3ft width 1000
      door on p at 23ft width 1000
    }`;
    expect(clear(src)).toBe(764);
    expect(narrow(src, "accessibility-advisory")[0]).toContain("764 mm clear between");
  });

  it("reads the passage of an upper storey, walked from its stair", () => {
    const src = `plan "Two" {
  units mm
  level 0 "G" height 3000 {
    wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,4900) (0,4900) close }
    wall id=p partition thickness 100 { (0,900) (8000,900) }
    room id=corr at (0,0) size 8000x900 uses circulation
    room id=bed at (0,900) size 8000x4000 uses bedroom
    door on ext at 7000 width 1000
    door on p at 7000 width 1000
    stair id=st at (1100,1200) size 2000x1000 dir up
  }
  level 1 "U" height 3000 {
    wall id=uext exterior thickness 200 { (0,0) (8000,0) (8000,4900) (0,4900) close }
    wall id=up partition thickness 100 { (2500,4900) (2500,3000) (4000,3000) (4000,900) (8000,900) }
    room id=ucorr polygon (0,0) (8000,0) (8000,900) (4000,900) (4000,3000) (2500,3000) (2500,4900) (0,4900) uses circulation
    room id=ubed polygon (8000,900) (8000,4900) (2500,4900) (2500,3000) (4000,3000) (4000,900) uses bedroom
    door on up at 8400 width 1000
    stair id=st at (1100,1200) size 2000x1000 dir down
  }
}`;
    const upper = describe(src).levels?.[1]?.circulation?.rooms.find((r) => r.roomId === "ubed");
    expect(upper?.bottleneckClearWidthMm).toBe(750);
  });

  it("leaves a doorway cut by a crossing wall to the warning that is about it", () => {
    for (const file of [
      "eval/goldens/strip-attach-clean.arch",
      "test/defect-corpus/openings-ignore-walls/fa-door-across-tee.arch",
    ]) {
      const codes = lint(readFileSync(new URL(`../${file}`, import.meta.url), "utf8")).map((d) => d.code);
      expect([file, codes.includes("W_OPENING_AT_JUNCTION"), codes.includes("W_PATH_TOO_NARROW")]).toEqual([
        file,
        true,
        false,
      ]);
    }
  });

  it("says so where the walls beside the passages are too many to read", { timeout: 60_000 }, () => {
    expect(describe(hall(100)).circulation).not.toHaveProperty("sides_omitted");
    const many = hall(1500);
    expect(describe(many).circulation?.sides_omitted).toBe("plan-budget");
    const skipped = JSON.stringify(lintWithCoverage(many).coverage!.families.find((f) => f.family === "circulation"));
    expect(skipped).toContain("plan-budget");
  });

  it("names the two sides for a room that only its own door from outside opens to", () => {
    // 300 by 400 between the two columns: a 3-4-5 triangle.
    const said = narrow(`plan "P" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5400) (0,5400) close }
      wall id=p partition thickness 100 { (0,2400) (8000,2400) }
      room id=corr at (0,0) size 8000x2400 uses entry
      room id=bed at (0,2400) size 8000x3000 uses bedroom
      door id=front on ext at 1000 width 1000
      door id=back on ext at 17000 width 1000
      door on p at 7000 width 1000
      column id=c1 at (3500,100) size 300x900
      column id=c2 at (4100,1400) size 300x950
    }`);
    expect(said).toEqual([
      'From the main entrance the walk to the bedroom squeezes to 500 mm and stops there (200 mm below the 700 mm minimum) — the bottleneck is the entry, 500 mm clear between column "c1" and column "c2", near (3950,1200); the room is reached only through its own door from outside.',
    ]);
  });

  it("calls a passage without a label by what it is", () => {
    const src = `plan "P" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,4800) (0,4800) close }
      wall id=p partition thickness 100 { (0,800) (8000,800) }
      room id=corr at (0,0) size 8000x800 uses hall
      room id=bed at (0,800) size 8000x4000 label "Bed" uses bedroom
      door on ext at 1000 width 1000
      door on p at 7000 width 1000
    }`;
    const message = lint(src).find((d) => d.code === "W_PATH_TOO_NARROW")!.message;
    expect(message).toContain("the bottleneck is the hall, 650 mm clear between");
  });

  it("needs a body's width between two columns, and says how wide the gap is", { timeout: 60_000 }, () => {
    // Two columns close a 2400 passage but for the corner-to-corner gap between them: 420 by 560 is 700, a 3-4-5
    // triangle; 360 by 480 is 600, a body's own width; 300 by 400 is 500.
    const facts = (x: number, dx: number, dy: number) =>
      describe(`plan "P" {
        units mm
        wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5400) (0,5400) close }
        wall id=p partition thickness 100 { (0,2400) (8000,2400) }
        room id=corr at (0,0) size 8000x2400 uses hall
        room id=bed at (0,2400) size 8000x3000 uses bedroom
        door on ext at 1000 width 1000
        door on p at 7000 width 1000
        column at (${x - 300},100) size 300x900
        column at (${x + dx},${1000 + dy}) size 300x${1350 - dy}
      }`).circulation!;
    for (const x of [3800, 3813, 3837, 3861]) {
      const width = (dx: number, dy: number) => facts(x, dx, dy).rooms.find((r) => r.roomId === "bed");
      expect([x, width(420, 560)?.bottleneckClearWidthMm]).toEqual([x, 700]);
      expect([x, width(360, 480)?.bottleneckClearWidthMm]).toEqual([x, 600]);
      expect([x, width(300, 400)]).toEqual([x, undefined]);
      expect([x, facts(x, 300, 400).blocked]).toEqual([x, [{ roomId: "bed", widestWayInMm: 500 }]]);
    }
  });

  it("counts what the grids that try a smaller body read, and never gives a width they could not", {
    timeout: 60_000,
  }, () => {
    // No way through for a body of 600: a cabinet reaches to 350 off the partition at x = 57000, and a wall to 350
    // off it at x = 55000.
    const src = hall(
      900,
      `wall partition thickness 100 { (55000,0) (55000,7600) }
       furniture cabinet at (57000,100) size 600x7500
       column at (58500,3000) size 300x300`,
    );
    const walk = describe(src).circulation!;
    expect(walk.blocked!.find((r) => r.roomId === "bed")!.widestWayInMm).toBe(350);
    expect(walk).not.toHaveProperty("sides_omitted");
  });

  it("says what it left out where no way in is open either", { timeout: 60_000 }, () => {
    const src = hall(1500, "furniture cabinet at (850,100) size 750x600");
    const walk = describe(src).circulation!;
    expect(walk.rooms).toEqual([]);
    expect(walk.sides_omitted).toBe("plan-budget");
    const skipped = JSON.stringify(lintWithCoverage(src).coverage!.families.find((f) => f.family === "circulation"));
    expect(skipped).toContain("plan-budget");
  });

  it("counts the storeys of a plan together, and the plan's repeat of its lowest one once", { timeout: 60_000 }, () => {
    const stair = (dir: string) => `stair id=s at (20000,9000) size 1200x2500 dir ${dir}`;
    const facts = describe(`plan "Two" {
      units mm
      level 1 "Ground" { ${stubbed(700, stair("up"))} }
      level 2 "First" { ${stubbed(700, stair("down"))} }
    }`);
    expect(facts.levels!.map((l) => l.circulation!.sides_omitted)).toEqual([undefined, "plan-budget"]);
    expect(facts.circulation).toEqual(facts.levels![0]!.circulation);
  });
});

suite("RM9.984: a wall or column that stands in front of a door", () => {
  /** A short wall down from the outer wall towards the bedroom's door, its end at (7000 ± 50, 1100). */
  const facing = (thickness: number, moved = 0): Plan => {
    const plan = house(1500, {
      ...nib([7000 + moved, 0], [7000 + moved, 1100]),
      doors: [
        ["ext", 1000],
        ["p", 7000 + moved],
      ],
    });
    plan.walls[1] = { ...plan.walls[1]!, thickness };
    return plan;
  };
  // The doorway's near jamb is at 6500. From the corner (6950, 1100) to (6500, 1500 - half the partition):
  // 450 by 350, by 250 and by 150.
  const WIDTHS: Array<[number, number]> = [
    [100, Math.hypot(450, 350)],
    [300, Math.hypot(450, 250)],
    [500, Math.hypot(450, 150)],
  ];

  it("holds the walk to the jamb, in every lie and however the grid falls", { timeout: 60_000 }, () => {
    for (const [thickness, width] of WIDTHS) {
      // The grid lies by the rooms, so the door and the short wall are moved along them together.
      for (const moved of [0, 10, 25, 40]) {
        const plan = facing(thickness, moved);
        for (const [lie, turn] of EIGHT)
          expect([thickness, moved, lie, clear(source(plan, turn))]).toEqual([
            thickness,
            moved,
            lie,
            Math.round(width),
          ]);
      }
      const plan = facing(thickness);
      for (const degrees of [17, 45, 71.5])
        expect([thickness, degrees, clear(source(plan, by(degrees)))]).toEqual([thickness, degrees, Math.round(width)]);
    }
  });

  it("names both, and passes where the jamb stands 700 off", () => {
    const [d] = lint(source(facing(100))).filter((x) => x.code === "W_PATH_TOO_NARROW");
    expect(d!.message).toContain('570 mm clear between wall "p" and wall "nib"');
    // 450 by 536.2 is 700: the wall's end at 913.8.
    const at = (y: number) => narrow(source(house(1500, nib([7000, 0], [7000, y]))));
    expect(at(913)).toEqual([]);
    expect(at(915)).toHaveLength(1);
  });

  it("holds the walk in from outside too, past a column or a wall", { timeout: 60_000 }, () => {
    // The front door's jambs are at 500 and 1500, on the face y = 100. A column from 450 to 1080, 436 below the
    // face, leaves 420 by 336 to the right-hand one.
    const column = house(2000, { columns: [{ at: [765, 586], w: 630, h: 300 }] });
    for (const [lie, turn] of EIGHT)
      expect([lie, clear(source(column, turn))]).toEqual([lie, Math.round(Math.hypot(420, 336))]);
    // A wall up from the partition, closed to the left: (1050, 400) to (1500, 100).
    const wall = house(1500, nib([1000, 1500], [1000, 400]));
    for (const [lie, turn] of EIGHT)
      expect([lie, clear(source(wall, turn))]).toEqual([lie, Math.round(Math.hypot(450, 300))]);
  });
});

suite("a narrow place names every room it holds, as a narrow door does (RM9.984, RM9.1003)", () => {
  /**
   * A hall 12000 long and 1350 clear, its front door at `front`. A stub at 3000 leaves `left`, one at 9000 `right`.
   * Six rooms 2000 wide stand along it, and "attic" is behind "f" alone, one door further in.
   */
  const row = (front: number, left: number, right?: number): Plan => {
    const stub = (id: string, x: number, free: number): Wall => ({
      id,
      thickness: 100,
      points: [
        [x, 1500],
        [x, 100 + free],
      ],
    });
    const box = (id: string, uses: string, x: number, y: number, w: number, h: number) => ({
      id,
      uses,
      ring: [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ] as P[],
    });
    const x6 = [0, 2000, 4000, 6000, 8000, 10000];
    return {
      walls: [
        {
          id: "ext",
          thickness: 200,
          points: [
            [0, 0],
            [12000, 0],
            [12000, 8500],
            [0, 8500],
          ],
          close: true,
        },
        {
          id: "p",
          thickness: 100,
          points: [
            [0, 1500],
            [12000, 1500],
          ],
        },
        {
          id: "q",
          thickness: 100,
          points: [
            [0, 5500],
            [12000, 5500],
          ],
        },
        ...x6.slice(1).map(
          (x, i): Wall => ({
            id: `w${i}`,
            thickness: 100,
            points: [
              [x, 1500],
              [x, 5500],
            ],
          }),
        ),
        stub("s1", 3000, left),
        ...(right === undefined ? [] : [stub("s2", 9000, right)]),
      ],
      rooms: [
        box("attic", "office", 0, 5500, 12000, 3000),
        ...x6.map((x, i) => box("abcdef"[i]!, "office", x, 1500, 2000, 4000)),
        box("hall", "hall", 0, 0, 12000, 1500),
      ],
      // Past a stub that stands at the middle of its room, the door is on the far side of it from the front door.
      doors: [
        ["ext", front],
        ...[1000, 2300, 5000, 7000, 9700, 11000].map((x): [string, number] => ["p", x]),
        ["q", 11000],
      ],
    };
  };
  /** The warnings with where they stand on the page taken out, and the room each is on. */
  const said = (plan: Plan, turn?: Turn): string[] => {
    const src = source(plan, turn);
    return lint(src)
      .filter((d) => d.code === "W_PATH_TOO_NARROW")
      .map((d) => {
        const on = /^room id=(\w+)/.exec(src.slice(d.span!.start))![1];
        return `${on}: ${d.message.replace(/near \([^)]*\)/, "near here")}`;
      });
  };
  const place = (mm: number, stub: string): string =>
    `${mm} mm clear between wall "ext" and wall "${stub}", near here.`;
  const back = (plan: Plan): Plan => ({ ...plan, rooms: [...plan.rooms].reverse() });

  it("is one warning, on the room fewest doors in, whichever way the page lies and the rooms are written", {
    timeout: 60_000,
  }, () => {
    // The stub's end at y 700, the outer wall's face at y 100.
    const plan = row(11000, 600);
    for (const [how, turn] of EIGHT)
      for (const p of [plan, back(plan)]) {
        const found = said(p, turn);
        expect([how, found.length]).toEqual([how, 1]);
        expect(found[0]).toMatch(/^a: The walk from the entrance to "a" squeezes to 600 mm /);
        expect(found[0]).toContain(place(600, "s1"));
        expect(found[0]!.endsWith('The walk to "b" meets the same bottleneck.')).toBe(true);
      }
    // From the other end five rooms are past it, four of them one door in.
    for (const [how, turn] of EIGHT)
      for (const p of [row(1000, 600), back(row(1000, 600))]) {
        const found = said(p, turn);
        expect([how, found.length]).toEqual([how, 1]);
        expect(found[0]).toMatch(/^c: /);
        expect(found[0]!.endsWith('The walk to "d", "e", "f" and "attic" meets the same bottleneck.')).toBe(true);
      }
  });

  it("stays two warnings for two places, each with the rooms of its own", { timeout: 60_000 }, () => {
    const plan = row(6000, 600, 650);
    for (const [how, turn] of EIGHT)
      for (const p of [plan, back(plan)]) {
        const found = said(p, turn).sort();
        expect([how, found.length]).toEqual([how, 2]);
        expect(found[0]).toMatch(/^a: .* squeezes to 600 mm /);
        expect(found[0]!.endsWith(`${place(600, "s1")} The walk to "b" meets the same bottleneck.`)).toBe(true);
        expect(found[1]).toMatch(/^e: .* squeezes to 650 mm /);
        expect(found[1]!.endsWith(`${place(650, "s2")} The walk to "f" and "attic" meets the same bottleneck.`)).toBe(
          true,
        );
      }
  });

  it("says the narrowest of two places one behind the other on one way, and not the other", { timeout: 60_000 }, () => {
    // From the front door at 1000 the rooms past 9000 are past both stubs: 650 there holds no walk that 600 does not.
    const plan = row(1000, 600, 650);
    for (const [how, turn] of EIGHT)
      for (const p of [plan, back(plan)]) {
        const found = said(p, turn);
        expect([how, found.length]).toEqual([how, 1]);
        expect(found[0]).toMatch(/^c: .* squeezes to 600 mm /);
        expect(
          found[0]!.endsWith(`${place(600, "s1")} The walk to "d", "e", "f" and "attic" meets the same bottleneck.`),
        ).toBe(true);
      }
  });
});

suite("RM9.984: several narrow places in one passage", () => {
  /** A hall with a wide bay in the middle and an arm either side, `left` and `right` wide between the faces. */
  const arms = (left: number, right: number): string => {
    const [a, b] = [left + 150, right + 150];
    return `plan "T" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
      wall id=p partition thickness 100 { (0,${a}) (3000,${a}) (3000,2000) (5000,2000) (5000,${b}) (8000,${b}) }
      wall id=m partition thickness 100 { (4000,2000) (4000,5000) }
      room id=corr polygon (0,0) (8000,0) (8000,${b}) (5000,${b}) (5000,2000) (3000,2000) (3000,${a}) (0,${a}) uses hall
      room id=l polygon (0,${a}) (3000,${a}) (3000,2000) (4000,2000) (4000,5000) (0,5000) label "Left" uses bedroom
      room id=r polygon (5000,${b}) (8000,${b}) (8000,5000) (4000,5000) (4000,2000) (5000,2000) label "Right" uses bedroom
      door on ext at 4000 width 1000
      door at (1000,${a}) width 1000 wall p
      door at (7000,${b}) width 1000 wall p
    }`;
  };

  it("says each of two places between the same two walls", () => {
    expect(narrow(arms(600, 650))).toEqual([
      expect.stringMatching(/"Left" squeezes to 600 mm .*600 mm clear between wall "ext" and wall "p"/),
      expect.stringMatching(/"Right" squeezes to 650 mm .*650 mm clear between wall "ext" and wall "p"/),
    ]);
    expect(narrow(arms(600, 600))).toHaveLength(2);
    expect(narrow(arms(600, 700))).toHaveLength(1);
  });

  it("says each of two places either side of a bay with round corners", () => {
    // The wall runs on without a corner from one arm to the other. The rooms follow it, or their square corners would
    // reach past it into the hall.
    const left = "(2500,750) arc (3000,1250) radius 500 cw (3000,1500) arc (3500,2000) radius 500 ccw";
    const right = "(4500,2000) arc (5000,1500) radius 500 ccw (5000,1250) arc (5500,750) radius 500 cw";
    const back =
      "(5500,750) arc (5000,1250) radius 500 ccw (5000,1500) arc (4500,2000) radius 500 cw " +
      "(3500,2000) arc (3000,1500) radius 500 cw (3000,1250) arc (2500,750) radius 500 ccw";
    const bay = `plan "Bay" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
      wall id=p partition thickness 100 { (0,750) ${left} ${right} (8000,750) }
      wall id=m partition thickness 100 { (4000,2000) (4000,5000) }
      room id=corr polygon (0,0) (8000,0) (8000,750) ${back} (0,750) uses hall
      room id=l polygon (0,750) ${left} (4000,2000) (4000,5000) (0,5000) label "Left" uses bedroom
      room id=r polygon ${right} (8000,750) (8000,5000) (4000,5000) (4000,2000) label "Right" uses bedroom
      door on ext at 4000 width 1000
      door at (1000,750) width 1000 wall p
      door at (7000,750) width 1000 wall p
    }`;
    expect(narrow(bay)).toEqual([
      expect.stringMatching(/"Left" squeezes to 600 mm/),
      expect.stringMatching(/"Right" squeezes to 600 mm/),
    ]);
  });

  it("says each of two crests of a wall that waves, its curves linked by short straights", () => {
    // Arcs of radius 1500 over a quarter turn, 2121.32 from end to end and 439.34 high, linked by straights 80 long
    // on the slant: less than half the wall's thickness. A crest's face is at 1239.34 - 439.34 - 100 = 700.
    const at = (v: number): number => Number(v.toFixed(6));
    const half = 1500 * Math.SQRT1_2;
    const tail = 80 * Math.SQRT1_2;
    const y = at(800 + 1500 - half);
    const low = at(y + tail);
    const x = [0, 2 * half, 2 * half + tail, 4 * half + tail, 4 * half + 2 * tail, 6 * half + 2 * tail].map((v) =>
      at(1500 + v),
    );
    // The two rooms part at the trough between the crests.
    const mid = at(1500 + 3 * half + tail);
    const trough = `(${mid},${at(low + 1500 - half)})`;
    const left = `(${x[0]},${y}) arc (${x[1]},${y}) radius 1500 cw (${x[2]},${low}) arc ${trough} radius 1500 ccw`;
    const right = `arc (${x[3]},${low}) radius 1500 ccw (${x[4]},${y}) arc (${x[5]},${y}) radius 1500 cw`;
    const back = [
      `(${x[5]},${y}) arc (${x[4]},${y}) radius 1500 ccw`,
      `(${x[3]},${low}) arc (${x[2]},${low}) radius 1500 cw`,
      `(${x[1]},${y}) arc (${x[0]},${y}) radius 1500 ccw`,
    ].join(" ");
    const inOne = `wall id=p partition thickness 200 { (0,${y}) ${left} ${right} (9500,${y}) }`;
    const curve = (id: string, a: string, b: string, turn: string): string =>
      `wall id=${id} partition thickness 200 { ${a} arc ${b} radius 1500 ${turn} }`;
    const inMany = [
      `wall id=p partition thickness 200 { (0,${y}) (${x[0]},${y}) }`,
      curve("c1", `(${x[0]},${y})`, `(${x[1]},${y})`, "cw"),
      curve("t1", `(${x[2]},${low})`, `(${x[3]},${low})`, "ccw"),
      curve("c2", `(${x[4]},${y})`, `(${x[5]},${y})`, "cw"),
      `wall id=p2 partition thickness 200 { (${x[5]},${y}) (9500,${y}) }`,
    ].join("\n");
    const wave = (drawn: string, last: string): string => `plan "Wave" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (9500,0) (9500,6000) (0,6000) close }
      ${drawn}
      room id=corr polygon (0,0) (9500,0) (9500,${y}) ${back} (0,${y}) uses hall
      wall id=m partition thickness 100 { ${trough} (${mid},6000) }
      room id=l polygon (0,${y}) ${left} (${mid},6000) (0,6000) label "Left" uses bedroom
      room id=r polygon ${trough} ${right} (9500,${y}) (9500,6000) (${mid},6000) label "Right" uses bedroom
      door on ext at 4750 width 1000
      door at (700,${y}) width 1000 wall p
      door at (8800,${y}) width 1000 wall ${last}
    }`;
    for (const src of [wave(inOne, "p"), wave(inMany, "p2")])
      expect(narrow(src)).toEqual([
        expect.stringMatching(/"Left" squeezes to 600 mm/),
        expect.stringMatching(/"Right" squeezes to 600 mm/),
      ]);
  });

  it("reads a wall written by its face against another to the point where it is drawn to stop (RM9.1106)", () => {
    // The lining stands against the short wall and runs 300 past it, to 1400. The wall across has its face at 2050.
    const src = (turn: (x: number, y: number) => [number, number], side: string): string => {
      const at = (x: number, y: number): string => `(${turn(x, y).join()})`;
      const ring = (...ps: Array<[number, number]>): string => ps.map(([x, y]) => at(x, y)).join(" ");
      return `plan "Lining" {
        units mm
        wall id=ext exterior thickness 200 { ${ring([0, 0], [9000, 0], [9000, 6000], [0, 6000])} close }
        wall id=s partition thickness 200 { ${ring([3000, 0], [3000, 1100])} }
        wall id=l partition thickness 200 face ${side} { ${ring([3100, 100], [3100, 1400])} }
        wall id=q partition thickness 100 { ${ring([0, 2100], [9000, 2100])} }
        room id=h polygon ${ring([0, 0], [9000, 0], [9000, 2100], [0, 2100])} uses hall
        room id=b polygon ${ring([0, 2100], [9000, 2100], [9000, 6000], [0, 6000])} uses bedroom
        door at ${at(1500, 0)} width 1000 wall ext
        door at ${at(7000, 2100)} width 1000 wall q
      }`;
    };
    for (const plan of [
      src((x, y) => [x, y], "right"),
      src((x, y) => [y, x], "left"),
      src((x, y) => [-x, y], "left"),
    ]) {
      const found = narrow(plan);
      expect(found).toHaveLength(1);
      expect(found[0]).toContain('650 mm clear between wall "l" and wall "q"');
    }
  });

  it("says one even stretch once where a curve drawn as a wall of its own runs on from its straight wall", () => {
    // 600 along the straight wall, to where the curve leaves its line at 6000. "B" is past the curve.
    const src = `plan "Curve" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (10000,0) (10000,6000) (0,6000) close }
      wall id=p partition thickness 100 { (0,750) (6000,750) }
      wall id=c partition thickness 100 { (6000,750) arc (7000,1750) radius 1000 cw }
      wall id=q partition thickness 100 { (7000,1750) (7000,3000) (10000,3000) }
      wall id=m partition thickness 100 { (5900,750) (5900,6000) }
      room id=hall polygon (0,0) (10000,0) (10000,3000) (7000,3000) (7000,1750) arc (6000,750) radius 1000 ccw (0,750) uses hall
      room id=a polygon (0,750) (5900,750) (5900,6000) (0,6000) label "A" uses office
      room id=b polygon (5900,750) (6000,750) arc (7000,1750) radius 1000 cw (7000,3000) (10000,3000) (10000,6000) (5900,6000) label "B" uses office
      door on ext at 800 width 1000
      door at (4500,750) width 1000 wall p
      door at (8500,3000) width 1000 wall q
    }`;
    const other = (by: (x: number, y: number) => [number, number]): string =>
      src
        .replace(/\((\d+),(\d+)\)/g, (_, x, y) => `(${by(Number(x), Number(y)).join()})`)
        .replace(/radius 1000 (c?cw)/g, (_, way) => `radius 1000 ${way === "cw" ? "ccw" : "cw"}`);
    const lies = {
      "as written": src,
      mirrored: other((x, y) => [10000 - x, y]),
      flipped: other((x, y) => [x, 6000 - y]),
    };
    for (const [how, plan] of Object.entries(lies)) {
      const found = narrow(plan);
      expect([how, found.length]).toEqual([how, 1]);
      expect(found[0]).toMatch(/"A" squeezes to 600 mm .* The walk to "B" meets the same bottleneck\.$/);
    }
  });

  /** Turned on the page, its points written in whole millimetres, one stretch is still one, and the hall's. */
  const onceTurned = (how: string, src: string): void => {
    for (const degrees of [6.3, 21.3, 46.3, 121.3, 171.3, 186.3, 276.3]) {
      const at = by(degrees);
      const turned = src.replace(/\((-?[\d.]+),(-?[\d.]+)\)/g, (_, x, y) => {
        const [u, v] = at([Number(x), Number(y)]);
        return `(${Math.round(u) + ORIGIN},${Math.round(v) + ORIGIN})`;
      });
      expect([how, degrees, narrow(turned)]).toEqual([
        how,
        degrees,
        [expect.stringContaining("the bottleneck is the hall")],
      ]);
    }
  };

  it("says one stretch once, whichever of its doors a room is past, and however its wall is drawn", () => {
    const row = (partition: string, doors: readonly [string, number][]): string => `plan "Row" {
      units mm
      wall id=ext exterior thickness 200 { (0,0) (9000,0) (9000,4750) (0,4750) close }
      ${partition}
      wall partition thickness 100 { (3000,750) (3000,4750) }
      wall partition thickness 100 { (6000,750) (6000,4750) }
      room id=corr polygon (0,0) (9000,0) (9000,750) (0,750) uses hall
      room id=a polygon (0,750) (3000,750) (3000,4750) (0,4750) uses bedroom
      room id=b polygon (3000,750) (6000,750) (6000,4750) (3000,4750) uses bedroom
      room id=c polygon (6000,750) (9000,750) (9000,4750) (6000,4750) uses bedroom
      door on ext at 600 width 1000
      ${doors.map(([wall, at]) => `door on ${wall} at ${at} width 1000`).join("\n")}
    }`;
    const along: [string, number][] = [
      ["p", 2200],
      ["p", 4500],
      ["p", 8000],
    ];
    const wall = (id: string, ...points: string[]): string =>
      `wall id=${id} partition thickness 100 { ${points.join(" ")} }`;
    const drawn = {
      "one run": row(wall("p", "(0,750)", "(9000,750)"), along),
      "a point at every room": row(wall("p", "(0,750)", "(3000,750)", "(6000,750)", "(9000,750)"), along),
      "a wall for every room, one of them drawn the other way": row(
        [
          wall("p1", "(0,750)", "(3000,750)"),
          wall("p2", "(6000,750)", "(3000,750)"),
          wall("p3", "(6000,750)", "(9000,750)"),
        ].join("\n"),
        [
          ["p1", 2200],
          ["p2", 1500],
          ["p3", 2000],
        ],
      ),
    };
    for (const [how, src] of Object.entries(drawn)) {
      expect([how, narrow(src).length]).toEqual([how, 1]);
      onceTurned(how, src);
    }
  });

  it("says a curved stretch once too, its wall drawn in one piece or in three", { timeout: 60_000 }, () => {
    const p = (r: number, degrees: number): string => {
      const a = (degrees * Math.PI) / 180;
      return `(${num(6000 + r * Math.cos(a))},${num(6000 - r * Math.sin(a))})`;
    };
    const sector = (outer: number, inner: number, from: number, to: number): string => {
      const at = Array.from({ length: (to - from) / 5 + 1 }, (_, i) => from + 5 * i);
      return [...at.map((d) => p(outer, d)), ...at.reverse().map((d) => p(inner, d))].join(" ");
    };
    const arc = (id: string, from: number, to: number): string =>
      `wall id=${id} partition thickness 100 { ${p(5250, from)} arc ${p(5250, to)} radius 5250 ccw }`;
    // The two walls round one centre, 6000 and 5250 out: 750 less half of 200 and half of 100.
    const ring = (walls: string[], [a, b, c]: [string, string, string]): string => `plan "Ring" {
      units mm
      wall id=o exterior thickness 200 { ${p(6000, 0)} arc ${p(6000, 90)} radius 6000 ccw arc ${p(6000, 180)} radius 6000 ccw ${p(1500, 180)} ${p(1500, 0)} close }
      ${walls.join("\n")}
      wall partition thickness 100 { ${p(5225, 60)} ${p(1500, 60)} }
      wall partition thickness 100 { ${p(5225, 120)} ${p(1500, 120)} }
      room id=corr polygon ${sector(6000, 5250, 0, 180)} uses hall
      room id=a polygon ${sector(5250, 1500, 0, 60)} uses bedroom
      room id=b polygon ${sector(5250, 1500, 60, 120)} uses bedroom
      room id=c polygon ${sector(5250, 1500, 120, 180)} uses bedroom
      opening at ${p(6000, 90)} width 1000 wall o
      door at ${p(5250, 35)} width 1000 wall ${a}
      door at ${p(5250, 90)} width 1000 wall ${b}
      door at ${p(5250, 145)} width 1000 wall ${c}
    }`;
    const one = ring([arc("i", 0, 180)], ["i", "i", "i"]);
    const three = ring([arc("i0", 0, 60), arc("i1", 60, 120), arc("i2", 120, 180)], ["i0", "i1", "i2"]);
    expect(narrow(one)).toEqual([expect.stringContaining("600 mm clear")]);
    expect(narrow(three)).toEqual([expect.stringContaining("600 mm clear")]);
    onceTurned("three curved pieces", three);
  });
});
