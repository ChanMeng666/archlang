/**
 * CR2 group D: `W_FURNITURE_ON_VOID`, a piece standing on a void, a lift shaft or an escalator of its
 * own storey, and `finish` keeping a single-storey plan's pieces off a void (it used to read voids
 * only on a plan of `level` blocks, so it stood a sofa over a stairwell).
 *
 * Each finding is shown beside the same plan with its cause removed, so a test cannot pass because
 * the rule never ran.
 */
import { describe as suite, expect, it } from "vitest";
import { gapOwners, roomHoldingMost } from "../src/analyze/room-holding-most.js";
import { MAX_EVAL_STEPS, withStepMeter } from "../src/expr.js";
import {
  compile,
  type Diagnostic,
  describe as describePlan,
  finish,
  lint,
  lintWithCoverage,
  resolvePlan,
} from "../src/index.js";
import { LINT_RULES } from "../src/lint/rules/index.js";

const CODE = "W_FURNITURE_ON_VOID";
const of = (src: string, code = CODE): Diagnostic[] => lint(src).filter((d) => d.code === code);
const plan = (...lines: string[]): string => `plan "t" {\n  units mm\n  grid 50\n${lines.join("\n")}\n}\n`;

const ROOM = `  room id=liv at (0,0) size 6000x5000 label "Living"`;
const VOID = `  void id=v at (0,0) size 3000x2500`;

suite("W_FURNITURE_ON_VOID", () => {
  it("reports a piece over a void, naming the piece and the room, and the void's id only in the hint", () => {
    const src = plan(ROOM, VOID, `  furniture id=s sofa at (1000,500) size 2000x900`);
    const [d, ...rest] = of(src);
    expect(rest).toEqual([]);
    expect(d!.severity).toBe("warning");
    expect(d!.message).toBe(
      'Furniture "sofa" stands on a void in "Living": it covers 2000 × 900 mm of the hole in this floor, and there is no floor there to stand on.',
    );
    expect(d!.message).not.toContain("`v`");
    expect(d!.hints).toEqual([
      'Move or resize it so it clears `v` (0–3000 mm from the left of "Living", 0–2500 mm from its top), or move the void.',
    ]);
    expect(src.slice(d!.span!.start, d!.span!.end)).toContain("furniture id=s sofa");
  });

  it("quotes the span from the room, so the plan drawn elsewhere on the sheet reads the same (CRF3)", () => {
    const at = (dx: number, dy: number): string =>
      plan(
        `  room id=liv at (${2000 + dx},${1000 + dy}) size 6000x5000 label "Living"`,
        `  void id=v at (${2500 + dx},${1000 + dy}) size 3000x2500`,
        `  furniture id=s sofa at (${3000 + dx},${1500 + dy}) size 2000x900`,
      );
    const said = (src: string) => of(src).map((d) => [d.message, d.hints]);
    expect(said(at(0, 0))).toEqual([
      [
        'Furniture "sofa" stands on a void in "Living": it covers 2000 × 900 mm of the hole in this floor, and there is no floor there to stand on.',
        [
          'Move or resize it so it clears `v` (500–3500 mm from the left of "Living", 0–2500 mm from its top), or move the void.',
        ],
      ],
    ]);
    for (const [dx, dy] of [
      [20000, 0],
      [-7500, 12350],
      [-50, -50],
    ] as const)
      expect(said(at(dx, dy)), `moved by (${dx}, ${dy})`).toEqual(said(at(0, 0)));
  });

  it("counts the actual floor on each side of a hole across a party line (RM9.814)", () => {
    const source = (x: number, width: number, frame = "", y = 600) => `plan "P" {
component c() {
  room id=a at (0,0) size ${width}x3000 label "A"
  room id=b right-of a size 1200x3000 label "B"
  void polygon (100,500) (1600,500) (1600,2500) (1100,2500) (1100,1500) (100,1500)
  furniture desk at (300,${y}) size 500x500
}
place c() as k at (${x},0) ${frame}
}`;
    // At x=1200 the shares are 1000*1000 + 100*2000 vs 400*2000.
    // At 1100 both are 1 m². Moving the wall a micron either way breaks the tie.
    for (const [x, width, frame, owner] of [
      [0, 1200, "", "a"],
      [0.1, 1200, "", "a"],
      [0.6, 1200, "", "a"],
      [0.1, 1100, "rotate 90", "a"],
      [0.1, 1099.999, "mirror x", "b"],
      [30000000.1, 1100.001, "rotate 270 mirror y", "a"],
    ] as const) {
      const src = source(x, width, frame);
      expect(compile(src).diagnostics).toEqual([]);
      expect(describePlan(src).voids?.[0]?.room).toBe(`k.${owner}`);
      expect(of(src)[0]?.message).toContain(`stands on a void in "${owner.toUpperCase()}"`);
    }
    expect(of(source(0.1, 1200, "", 1600))).toEqual([]);
  });

  it("adds disconnected floor strips and counts true arcs between room vertices", () => {
    // The hole covers two 1000-wide legs of z, but only a 1000-wide strip of a.
    const split = plan(
      "room id=z polygon (0,0) (4000,0) (4000,4000) (3000,4000) (3000,1000) (1000,1000) (1000,4000) (0,4000)",
      "room id=a at (1500,1200) size 1000x2000",
      "void at (0,1500) size 4000x1000",
      "void at (4000,1500) size 500x1000",
    );
    expect(compile(split).diagnostics).toEqual([]);
    expect(describePlan(split).voids?.map((v) => v.room)).toEqual(["z", null]);

    // A quarter of the disc is 785398 mm². Its 48-sided approximation is under 784000.
    for (const boundary of ["circle at (0,0) radius 1000", "polygon (-1000,0) (1000,0) arc (-1000,0) radius 1000 cw"]) {
      for (const width of [784, 786]) {
        const src = `plan "C" {
  room id=b ${boundary}
  room id=a at (1000,0) size ${width}x1000
  void at (0,0) size 2000x1000
}`;
        expect(compile(src).diagnostics).toEqual([]);
        expect(describePlan(src).voids?.[0]?.room).toBe(width === 784 ? "b" : "a");
      }
    }
  });

  it("ignores contact along all three sides of a notch, including on a curved room", () => {
    for (const last of ["(0,3000)", "arc (0,3000) radius 3000 cw"]) {
      for (const frame of ["", "rotate 90", "mirror x"]) {
        for (const width of [1900.4, 1900.401]) {
          // 200.3 + 1900.4 rounds just above 2100.7. The wider opening crosses the edge by 0.001 mm.
          const body = `room id=u polygon (0,0) (200.3,0) (200.3,1000) (2100.7,1000) (2100.7,0) (3000,0) (3000,3000) ${last}
  void at (200.3,0) size ${width}x1000`;
          const src = frame
            ? `plan "N" {
  component c() {
    ${body}
  }
  place c() as k at (0,0) ${frame}
}`
            : `plan "N" {
  ${body}
}`;
          expect(compile(src).diagnostics, src).toEqual([]);
          const gap = describePlan(src).voids![0]!;
          expect(gap.room, src).toBe(width === 1900.4 ? null : frame ? "k.u" : "u");
          expect(gap).not.toHaveProperty("room_omitted");
        }
      }
    }
  });

  it("applies the precision strip to a room's total before comparing ties", () => {
    // The two cells span 1,000,000 mm, so the strip is exactly 1 mm².
    const cells = [0, 500000].map((x) => ({ x, y: 0, w: 500000, h: 1 }));
    const a = { id: "a", x: 499999.5, y: 0, w: 1, h: 1 };
    const b = { ...a, id: "b", x: 499999.25, w: 1.5 };
    expect(roomHoldingMost(cells, [a], (r) => r)).toBeUndefined();
    // Both halves of b are below the margin on their own. Only b's sum counts.
    expect(roomHoldingMost(cells, [a, b], (r) => r)?.id).toBe("b");
  });

  it("assigns a rectangular opening even when its centre lies beyond the floor", () => {
    const src = plan("room id=r at (0,0) size 1000x1000", "void at (500,500) size 3000x500");
    expect(compile(src).diagnostics).toEqual([]);
    expect(describePlan(src).voids?.[0]?.room).toBe("r");
  });

  it("distinguishes touching a slanted edge from crossing it by one millimetre", () => {
    // Relative to the right angle, x/3000 + y/4000 = 1 on the diagonal.
    // The first corner lies at (660,3120), the second at (1260,2319).
    const src = `plan "T" {
  room id=r polygon (0.1,-0.1) (3000.1,-0.1) (0.1,3999.9)
  void at (660.1,3119.9) size 500x500
  void at (1260.1,2318.9) size 500x500
}`;
    expect(compile(src).diagnostics).toEqual([]);
    expect(describePlan(src).voids?.map((v) => v.room)).toEqual([null, "r"]);
  });

  it("leaves a hole outside an arc unassigned even inside its bounding box", () => {
    // 350² + 940² > 1000². At (600,800) the corner just touches the circle.
    const src = `plan "C" {
  room id=r circle at (0,0) radius 1000
  void at (350,940) size 500x500
  void at (600,800) size 500x500
  void at (600,799) size 500x500
}`;
    expect(compile(src).diagnostics).toEqual([]);
    expect(describePlan(src).voids?.map((v) => v.room)).toEqual([null, null, "r"]);
  });

  it("compares ties with the maximum and prepays room and cell reads", () => {
    const hole = { x: 0, y: 0, w: 1000, h: 1000 };
    const rooms = ["a", "b", "c"].map((id, i) => ({ id, ...hole, w: 500 + i * 0.00000075 }));
    // b is within one VERTEX_EPS strip of c. a is within that distance of b alone.
    for (const order of [rooms, [...rooms].reverse(), [rooms[1]!, rooms[2]!, rooms[0]!]])
      expect(roomHoldingMost([hole], order, (r) => r)?.id).toBe("b");
    let reads = 0;
    const run = withStepMeter(MAX_EVAL_STEPS - 1, () =>
      roomHoldingMost([hole], rooms, (r) => {
        reads++;
        return r;
      }),
    );
    expect("signal" in run).toBe(true);
    expect(reads).toBe(0);
  });

  it("does not report a partial winner when bounded work stops a measurement", () => {
    const src = plan(ROOM, VOID);
    const ir = resolvePlan(src).ir!;
    const room = ir.elements.find((el) => el.kind === "room")!;
    const gap = ir.elements.find((el) => el.kind === "void")!;
    if (room.kind !== "room" || gap.kind !== "void") throw new Error("missing room or void");
    const boxes = new Map([[room.id, { x: 0, y: 0, w: 6000, h: 5000 }]]);
    const owner = gapOwners([room], boxes, { left: 8 });
    expect(owner(gap).room?.id).toBe("liv");
    expect(owner(gap)).toEqual({ stop: "plan-budget" });
  });

  // Each of the n(n+1)/2 cells meets the same 130-vertex floor. Vary only the opening.
  const steppedOpening = (n: number) => {
    const edge = Array.from({ length: 128 }, (_, i) => `(${50 * i},${6000 + (i % 2) * 100})`).join(" ");
    const steps = Array.from(
      { length: n },
      (_, i) => `(${200 + i * 100},${100 + i * 100}) (${200 + i * 100},${200 + i * 100})`,
    ).join(" ");
    return plan(
      `room id=r polygon (0,0) ${edge} (6350,0)`,
      `void id=v polygon (100,100) ${steps} (100,${100 + n * 100})`,
      "furniture rug at (200,2500) size 500x500",
    );
  };

  it("explains a missing room in the void summary under bounded work", () => {
    const measured = describePlan(steppedOpening(48)).voids![0]!;
    expect(measured.room).toBe("r");
    expect(measured).not.toHaveProperty("room_omitted");
    expect(describePlan(steppedOpening(50)).voids?.[0]).toMatchObject({ id: "v", room: null, room_omitted: "budget" });
  }, 30_000);

  it("reports partial furniture coverage and keeps the warning under bounded work", () => {
    const coverage = (n: number) => {
      const result = lintWithCoverage(steppedOpening(n));
      expect(result.diagnostics.filter((d) => d.code === CODE)).toHaveLength(1);
      return result.coverage!.families.find((f) => f.family === "furniture");
    };
    expect(coverage(48)?.status).toBe("ran");
    expect(coverage(50)).toMatchObject({ status: "partial", skipped: [{ reason: "furniture-budget" }] });
  }, 30_000);

  it("names the room describe() gives the void to, and never quotes a negative span", () => {
    // An L-shaped void: a small arm in West (800 × 1000) and most of it in East (4000 × 1000).
    // The rug stands on the arm in West. The room was the one around the piece under the rug;
    // it is the one that holds most of the void, the room `describe()` reports.
    const rooms = [
      `  room id=west at (0,0) size 3000x5000 label "West"`,
      `  room id=east at (3000,0) size 6000x5000 label "East"`,
    ];
    const arm = plan(
      ...rooms,
      "  void id=well polygon (2000,1000) (2800,1000) (2800,2000) (6000,2000) (6000,3000) (2000,3000)",
      "  furniture rug at (2100,1100) size 300x600",
    );
    expect((describePlan(arm).voids ?? []).map((v) => v.room)).toEqual(["east"]);
    const [d] = of(arm);
    expect(d!.message).toContain('stands on a void in "East"');
    // The piece under the rug lies outside East's extent: the sheet is what it is measured from.
    expect(d!.hints![0]).toContain("(x 2000–2800, y 1000–2000)");
    // A piece that starts 500 mm left of its room is quoted from the room's edge, not from −500.
    const across = plan(
      ...rooms,
      "  void id=well polygon (2500,1000) (3500,1000) (3500,2000) (5500,2000) (5500,3000) (2500,3000)",
      "  furniture rug at (2600,1100) size 300x600",
    );
    const hint = of(across)[0]!.hints![0]!;
    expect(hint).toContain('(0–500 mm from the left of "East", 1000–2000 mm from its top)');
    expect(hint).not.toMatch(/-\d/);
  });

  it("a gap no room holds has only the sheet to be measured from", () => {
    const src = plan(
      ROOM,
      `  void id=v at (7000,0) size 2000x2000`,
      `  furniture id=s sofa at (7200,500) size 1500x900`,
    );
    expect(of(src).map((d) => d.hints)).toEqual([
      ["Move or resize it so it clears `v` (x 7000–9000, y 0–2000), or move the void."],
    ]);
  });

  it("the control: the same piece beside the void, and a piece touching its edge, are silent", () => {
    expect(of(plan(ROOM, VOID, `  furniture id=s sofa at (3500,500) size 2000x900`))).toEqual([]);
    expect(of(plan(ROOM, VOID, `  furniture id=s sofa at (3000,500) size 2000x900`))).toEqual([]);
    expect(of(plan(ROOM, `  furniture id=s sofa at (1000,500) size 2000x900`))).toEqual([]);
  });

  it("reads a rotated piece by its turned footprint", () => {
    // Read by `rectOf`, as W_FURNITURE_ON_STAIR reads a piece: beside the void's x 3000 edge, then 500 mm over it.
    expect(of(plan(ROOM, VOID, `  furniture id=s sofa at (3200,0) size 2000x900 rotate 90`))).toEqual([]);
    const over = of(plan(ROOM, VOID, `  furniture id=s sofa at (2500,0) size 2000x900 rotate 90`));
    expect(over).toHaveLength(1);
    expect(over[0]!.message).toContain("it covers 500 × 900 mm");
  });

  it("reads whatever stands there, a rug as much as a wardrobe", () => {
    expect(of(plan(ROOM, VOID, `  furniture id=r rug at (500,500) size 1600x1200`))).toHaveLength(1);
  });

  it("one warning per piece and void, however many pieces", () => {
    const src = plan(
      ROOM,
      VOID,
      `  void id=v2 at (3500,3000) size 2000x1500`,
      `  furniture id=a sofa at (1000,500) size 2000x900`,
      `  furniture id=b table at (2500,2000) size 1500x1500`,
    );
    // `b` spans x 2500–4000, y 2000–3500: over `v` and over `v2`.
    expect(of(src).map((d) => d.hints![0]!.slice(0, 40))).toEqual([
      "Move or resize it so it clears `v` (0–30",
      "Move or resize it so it clears `v` (0–30",
      "Move or resize it so it clears `v2` (350",
    ]);
  });

  const LEVELS = (l1: string[], l2: string[]): string =>
    plan(
      `  level 1 {`,
      `    room id=g at (0,0) size 6000x5000 label "Hall"`,
      ...l1.map((l) => `    ${l}`),
      `  }`,
      `  level 2 {`,
      `    room id=u at (0,0) size 6000x5000 label "Landing"`,
      ...l2.map((l) => `    ${l}`),
      `  }`,
    );

  it("a void is a hole in its OWN storey: a piece under the void of the storey above is silent", () => {
    const piece = `furniture id=t table at (500,500) size 1200x800`;
    const hole = `void id=v at (0,0) size 3000x2500`;
    expect(of(LEVELS([piece], [hole]))).toEqual([]);
    const on = of(LEVELS([], [hole, piece]));
    expect(on).toHaveLength(1);
    expect(on[0]!.level).toBe(2);
    // On a plan of several storeys the message says which, as the stair rule's does.
    expect(on[0]!.message).toContain('stands on a void in "Landing" on level 2:');
    expect(of(plan(ROOM, VOID, `  furniture id=s sofa at (1000,500) size 2000x900`))[0]!.message).not.toContain(
      "on level",
    );
  });

  it("names the storey once, whether the void's room is labelled, unlabelled or absent", () => {
    // An unlabelled room's phrase already ends with its storey ("the hall on level 2"), so the
    // rule's own storey phrase is not added a second time; a label or a place gains it once.
    const upper = (room: string): string =>
      plan(
        `  level 1 {`,
        `    room id=g at (0,0) size 6000x5000 label "Hall"`,
        `  }`,
        `  level 2 {`,
        `    ${room}`,
        `    void id=v at (0,0) size 3000x2500`,
        `    furniture id=t table at (500,500) size 1200x800`,
        `  }`,
      );
    const where = (room: string): string => of(upper(room))[0]!.message.split(":")[0]!;
    expect(where(`room id=u at (0,0) size 6000x5000 label "Landing"`)).toBe(
      'Furniture "table" stands on a void in "Landing" on level 2',
    );
    expect(where(`room id=u at (0,0) size 6000x5000 uses circulation hall`)).toBe(
      'Furniture "table" stands on a void in the corridor on level 2',
    );
    // The void's centre in no room: placed on the storey, its storey named once.
    expect(where(`room id=u at (3000,0) size 3000x5000 uses circulation hall`)).toBe(
      'Furniture "table" stands on a void in the middle of the plan on level 2',
    );
  });

  /** A stairwell drawn the usual way: the flight coming down on level 2, and a void on its rectangle. */
  const WELL = (piece: string, opts: { stair?: boolean; hole?: string } = {}): string =>
    LEVELS(
      [`stair id=s1 at (3000,500) size 1000x3000 dir up`],
      [
        ...(opts.stair === false ? [] : [`stair id=s1 at (3000,500) size 1000x3000 dir down`]),
        opts.hole ?? `void id=v at (3000,500) size 1000x3000`,
        piece,
      ],
    );

  it("a drawn stairwell (a stair and a void on one rectangle) reads the void too, beside the stair rule", () => {
    for (const piece of [
      `furniture id=t table at (3200,1500) size 600x600`, // wholly on the well
      `furniture id=t table at (3700,1500) size 600x600`, // half on it, half on the floor beside it
    ]) {
      const src = WELL(piece);
      expect(of(src, "W_FURNITURE_ON_STAIR"), piece).toHaveLength(1);
      expect(of(src), piece).toHaveLength(1);
    }
  });

  /**
   * Red-team round 2 (CR2d): a yield to the stair rule on the stair's whole footprint lost these
   * from both rules, because the stair rule reads only part of it (the low part of a flight rising
   * from this storey, a mid landing only for a body-layer piece). Each must raise this code.
   */
  it.each([
    [
      "a table under the high end of a `dir up` flight drawn over a void",
      `plan "t" {
  units mm
  grid 50
  room id=liv at (0,0) size 6000x5000 label "Living"
  stair id=s1 at (3000,500) size 1000x3000 dir up
  void id=v at (3000,500) size 1000x3000
  furniture id=t table at (3200,700) size 600x600
}
`,
    ],
    [
      "a rug on a block stair's mid landing drawn over a void",
      `plan "t" {
  units mm
  grid 50
  room id=liv at (0,0) size 8000x6000 label "Living"
  stair id=s1 dir up width 1000 { flight at (3000,3000) size 1000x2000 landing at (3000,2000) size 2000x1000 flight at (4000,3000) size 1000x2000 }
  void id=v at (3000,2000) size 2000x3000
  furniture id=r rug at (3200,2100) size 600x600
}
`,
    ],
    [
      "a 2 mm overlap with a void a 1 mm narrower stair stands in",
      `plan "t" {
  units mm
  grid 1
  level 1 {
    room id=g at (0,0) size 6000x5000 label "Hall"
    stair id=s1 at (3001,500) size 999x3000 dir up
  }
  level 2 {
    room id=u at (0,0) size 6000x5000 label "Landing"
    stair id=s1 at (3001,500) size 999x3000 dir down
    void id=v at (3000,500) size 1000x3000
    furniture id=t table at (2402,1500) size 600x600
  }
}
`,
    ],
  ])("%s raises it", (_n, src) => {
    expect(of(src)).toHaveLength(1);
  });

  it("the controls: a void with no stair fires, and so does a larger void, beside or away from the flight", () => {
    const piece = `furniture id=t table at (3200,1500) size 600x600`;
    expect(of(WELL(piece, { stair: false }))).toHaveLength(1);
    // An atrium wider than the flight: a table straddling the flight's side reaches the open void.
    const atrium = WELL(`furniture id=t table at (3700,1500) size 600x600`, {
      hole: `void id=v at (3000,500) size 2500x3000`,
    });
    expect(of(atrium, "W_FURNITURE_ON_STAIR")).toHaveLength(1);
    expect(of(atrium)).toHaveLength(1);
    // A table on the atrium away from the flight is the void rule's alone.
    const away = WELL(`furniture id=t table at (4600,1500) size 600x600`, {
      hole: `void id=v at (3000,500) size 2500x3000`,
    });
    expect(of(away, "W_FURNITURE_ON_STAIR")).toEqual([]);
    expect(of(away)).toHaveLength(1);
  });

  it("reads a lift shaft and an escalator, and names them as such", () => {
    const lift = of(
      LEVELS(
        [`elevator id=l at (4000,500) size 1500x1500`, `furniture id=t table at (4500,1000) size 800x800`],
        [`elevator id=l at (4000,500) size 1500x1500`],
      ),
    );
    expect(lift).toHaveLength(1);
    expect(lift[0]!.message).toContain("stands on a lift shaft");
    expect(lift[0]!.hints![0]).toContain("or move the lift.");
    const esc = of(
      plan(
        ROOM,
        `  escalator id=e at (500,500) size 1000x4000 dir up`,
        `  furniture id=t table at (600,1000) size 800x800`,
      ),
    );
    expect(esc).toHaveLength(1);
    expect(esc[0]!.message).toContain("stands on an escalator");
  });

  it("leaves a stair to W_FURNITURE_ON_STAIR", () => {
    const src = plan(
      ROOM,
      `  stair id=s1 at (3000,500) size 1000x3000 dir up`,
      `  furniture sofa at (2500,1000) size 900x2000 rotate 90`,
    );
    expect(of(src, "W_FURNITURE_ON_STAIR")).toHaveLength(1);
    expect(of(src)).toEqual([]);
  });

  it("was appended after every rule before it, so no existing diagnostic moves within the array", () => {
    // Every rule after it was appended later (RM1.2a's `stair-riser-too-high`, RM1.2c's `label-piece-missing`,
    // AL5's `thickness-unplaced`, RM9.10's `exterior-door-onto-roof`, RM9.6's `table-no-seat`, `stair-no-void`,
    // `seat-facing-wall` and `corridor-drawn-inside`, SR7.8's `seat-drawn-twice`, RM9.6's `hob-no-landing`,
    // RM9.41's `scale-without-paper`, RM9.42's `wall-outside-shell` and `opening-longer-than-wall`, RM9.95's
    // `opening-past-wall-end`, RM9.76's `opening-head-slope`, RM9.199's `room-past-roof` and RM9.298's
    // `stair-under-roof`, `stair-no-transfer`, then `stair-dir-mismatch`, `door-onto-void`, `bed-head-at-window`, `seat-spacing`, `accessible-wc-no-seat` and `expect-unfulfilled`); the full order is pinned
    // by test/lint-rule-order.test.ts.
    const at = LINT_RULES.findIndex((r) => r.name === "furniture-on-void");
    expect(LINT_RULES.slice(at + 1).map((r) => r.name)).toEqual([
      "stair-riser-too-high",
      "label-piece-missing",
      "thickness-unplaced",
      "exterior-door-onto-roof",
      "table-no-seat",
      "stair-no-void",
      "seat-facing-wall",
      "corridor-drawn-inside",
      "seat-drawn-twice",
      "hob-no-landing",
      "scale-without-paper",
      "wall-outside-shell",
      "opening-longer-than-wall",
      "opening-past-wall-end",
      "opening-head-slope",
      "room-past-roof",
      "stair-under-roof",
      "roof-conflict",
      "stair-no-transfer",
      "stair-dir-mismatch",
      "door-onto-void",
      "bed-head-at-window",
      "seat-spacing",
      "accessible-wc-no-seat",
      "overall-not-dimensioned",
      "expect-unfulfilled",
    ]);
    expect(LINT_RULES[at]!.codes).toEqual([CODE]);
  });
});

suite("finish keeps a single-storey plan's pieces off a void", () => {
  const SRC = plan(
    `  room id=liv at (0,0) size 6000x5000 label "Living"`,
    `  walls from rooms exterior 200 partition 100`,
    `  door id=f on liv.bottom at 1000 from liv.left width 900`,
    `  window on liv.top width 1500`,
    `  void id=v at (0,0) size 6000x2500`,
  );

  it("the finished plan stands nothing on the void, and still furnishes the room", () => {
    const r = finish(SRC, { only: "furnish" });
    expect(r.source).toContain("furniture sofa in liv");
    expect(of(r.source)).toEqual([]);
  });

  it("the control: the same room without the void is furnished where the void was", () => {
    const without = finish(SRC.replace("  void id=v at (0,0) size 6000x2500\n", ""), { only: "furnish" });
    expect(without.source).toContain("furniture sofa in liv");
    // With the void, the old placement (against the right wall, across y 1500–3500) is reported.
    const old = `${SRC.replace(/\n}\n$/, "\n")}  furniture sofa in liv anchor right flush size 900x2000 rotate 90\n}\n`;
    expect(of(old)).toHaveLength(1);
  });
});
