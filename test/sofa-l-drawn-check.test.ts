/**
 * An L-sofa is checked by the L it draws (RM9.1013, issue #2836).
 *
 * The oracle is the same L written as a furniture `polygon`, worked out here from the run depth the symbol is
 * documented with and turned point by point: every check that reads the shape must say the same of the two.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, finish, lint, repair, resolvePlan } from "../src/index.js";

interface Sofa {
  x: number;
  y: number;
  /** The box on the plan, turned already. */
  w: number;
  h: number;
  turn: number;
  mirror: boolean;
}

/** The corners of the L, drawn back on top with its return on the left, then mirrored, then turned clockwise. */
function corners({ x, y, w, h, turn, mirror }: Sofa): [number, number][] {
  let [W, H] = turn % 180 === 0 ? [w, h] : [h, w];
  const d = Math.min(0.56 * H, 0.35 * W);
  let pts: [number, number][] = [
    [0, 0],
    [W, 0],
    [W, d],
    [d, d],
    [d, H],
    [0, H],
  ];
  if (mirror) pts = pts.map(([a, b]) => [W - a, b]);
  for (let i = 0; i < turn / 90; i++) {
    pts = pts.map(([a, b]) => [H - b, a]);
    [W, H] = [H, W];
  }
  return pts.map(([a, b]) => [x + a, y + b]);
}

const num = (v: number): string => String(Number(v.toFixed(7)));
const asSofa = (s: Sofa): string =>
  `furniture sofa_l id=q at (${num(s.x)},${num(s.y)}) size ${num(s.w)}x${num(s.h)} rotate ${s.turn}${s.mirror ? " mirror" : ""}`;
const asOutline = (s: Sofa): string =>
  `furniture sofa_l id=q polygon ${corners(s)
    .map(([a, b]) => `(${num(a)},${num(b)})`)
    .join(" ")}`;

const room = (body: string): string => `plan "Living" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Living"
  window at (2500,0) width 1200 wall w
  door id=d at (5300,5000) width 900 wall w
  ${body}
}`;

/** The codes that read where a piece is; the rest ask for its front, which an outline has not. */
const SHAPE = new Set([
  "W_FURNITURE_OVERLAP",
  "W_FURNITURE_WALL_COLLISION",
  "W_FURN_CLEARANCE",
  "W_FURN_CLEAR_FRONT",
  "W_FURNITURE_ON_STAIR",
  "W_FURNITURE_ON_VOID",
  "W_DOORWAY_BLOCKED",
  "W_EXIT_APPROACH_BLOCKED",
  "W_FIXTURE_WRONG_ROOM",
  "W_PATH_TOO_NARROW",
  "W_ROOM_UNREACHABLE",
]);
const said = (src: string): string[] => {
  expect(compile(src).errors).toEqual([]);
  return lint(src)
    .filter((d) => SHAPE.has(d.code ?? ""))
    .map((d) => `${d.code}: ${d.message}`)
    .sort();
};
const walked = (src: string) => describe(src).circulation;
const ISSUE: Sofa = { x: 100, y: 1000, w: 2600, h: 1600, turn: 0, mirror: false };
const TABLE = "furniture coffee_table id=t at (1400,2100) size 600x400";

suite("the plan of issue #2836", () => {
  it("has nothing to report, and repair leaves it alone, in either order", () => {
    for (const body of [`${asSofa(ISSUE)}\n${TABLE}`, `${TABLE}\n${asSofa(ISSUE)}`]) {
      expect(said(room(body))).toEqual([]);
      const fixed = repair(room(body));
      expect([fixed.changed, fixed.unresolved]).toEqual([false, []]);
    }
  });

  it("still describes the piece by its whole box", () => {
    const [f] = resolvePlan(room(asSofa(ISSUE))).ir!.elements.filter((e) => e.kind === "furniture");
    expect(f).toMatchObject({ at: { x: 100, y: 1000 }, size: { w: 2600, h: 1600 } });
    expect(f).not.toHaveProperty("poly");
    expect(describe(room(asSofa(ISSUE))).furniture).toEqual([{ id: "q", category: "sofa_l" }]);
  });

  it("still reports a table on either run, and repair clears it", () => {
    for (const at of ["(900,2100)", "(1400,1800)"])
      for (const order of [0, 1]) {
        const two = [asSofa(ISSUE), TABLE.replace("(1400,2100)", at)];
        const src = room((order ? two.reverse() : two).join("\n"));
        expect(said(src)).toHaveLength(1);
        const fixed = repair(src);
        expect(fixed.changed).toBe(true);
        expect(said(fixed.source)).toEqual([]);
      }
  });
});

suite("furnish", () => {
  it("fills a room that only the open quadrant reaches into, and not one a run stands in", () => {
    // The box covers the bedroom's corner at (2000,2000); each run is 910 mm deep and stops at 1910.
    const plan = (turn: number) => `plan "F" {
  walls from rooms exterior 200 partition 100
  room id=l polygon (0,0) (6000,0) (6000,2000) (2000,2000) (2000,6000) (0,6000) label "Living" uses living
  room id=b at (2000,2000) size 4000x4000 label "Bedroom" uses bedroom
  furniture sofa_l id=q at (1000,1000) size 2600x2600 rotate ${turn}
}`;
    const beds = (turn: number) => {
      const out = finish(plan(turn), {}).source;
      expect(said(out).filter((d) => d.startsWith("W_FURNITURE_OVERLAP"))).toEqual([]);
      return (out.match(/furniture bed /g) ?? []).length;
    };
    expect([beds(0), beds(180)]).toEqual([1, 0]);
  });
});

suite("the same L as a polygon is the oracle", () => {
  // What can stand about the sofa, offset from the middle of its box; every one is asked of every turn and hand.
  const about: ((cx: number, cy: number) => string)[] = [];
  for (const [dx, dy] of [
    [600, 300],
    [-600, 300],
    [600, -300],
    [-600, -300],
  ] as const) {
    about.push(
      (cx, cy) => `furniture coffee_table at (${cx + dx - 250},${cy + dy - 250}) size 500x500`,
      (cx, cy) => `column id=c at (${cx + dx - 150},${cy + dy - 150}) size 300x300`,
      (cx, cy) => `void id=v at (${cx + dx - 200},${cy + dy - 200}) size 400x400`,
      (cx, cy) => `wall id=n partition thickness 100 { (${cx + dx},5000) (${cx + dx},${cy + dy}) }`,
      (cx, cy) => `wall id=n partition thickness 100 { (${cx + dx},5000) (${cx + dx + 300},${cy + dy}) }`,
      (cx, cy) => `furniture sink at (${cx + dx - 300},${cy + dy - 250}) size 600x500 rotate ${dx > 0 ? 90 : 270}`,
      (cx, cy) => `furniture desk at (${cx + dx - 300},${cy + dy - 250}) size 600x500 clear front 500`,
    );
  }
  const frames = [0, 90, 180, 270].flatMap((turn) => [false, true].map((mirror) => ({ turn, mirror })));
  // Whole millimetres, decimals, inches, and a size with its two sides the wrong way round.
  const sizes = [
    [2600, 1600],
    [2333.3, 1711.7],
    [2590.8, 1574.8],
    [1500, 2500],
  ] as const;

  for (const [along, depth] of sizes)
    it(`reads both alike at ${along}x${depth}, in every turn and hand`, { timeout: 30_000 }, () => {
      const seen = new Map<string, number>();
      let clear = 0;
      for (const [f, frame] of frames.entries())
        for (const [k, piece] of about.entries()) {
          if ((k + f) % 5 !== 0) continue; // a fifth of them a frame, the next fifth in the next
          const [w, h] = frame.turn % 180 === 0 ? [along, depth] : [depth, along];
          const sofa = { x: 1500, y: 1200, w, h, ...frame };
          const body = piece(1500 + Math.round(w / 2), 1200 + Math.round(h / 2));
          const [own, outline] = [room(`${asSofa(sofa)}\n${body}`), room(`${asOutline(sofa)}\n${body}`)];
          const found = said(own);
          expect(found, own).toEqual(said(outline));
          expect(walked(own), own).toEqual(walked(outline));
          if (found.length === 0) clear++;
          for (const d of found) seen.set(d.split(":")[0]!, (seen.get(d.split(":")[0]!) ?? 0) + 1);
        }
      // The comparison is worth something only where both answers are common.
      expect(clear).toBeGreaterThan(5);
      for (const code of ["W_FURNITURE_OVERLAP", "W_FURNITURE_WALL_COLLISION", "W_FURNITURE_ON_VOID"])
        expect(seen.get(code) ?? 0, code).toBeGreaterThan(1);
    });

  it("follows a component that turns or mirrors it", () => {
    let hits = 0;
    for (const turn of [0, 90, 180, 270])
      for (const flip of ["", " mirror x", " mirror y"])
        for (const spot of ["(1300,1100)", "(100,1100)"]) {
          const placed = (sofa: string) => `plan "P" {
  component c() {
    ${sofa}
    furniture coffee_table at ${spot} size 600x400
  }
  place c() as u at (4000,4000) rotate ${turn}${flip}
}`;
          const at0 = { ...ISSUE, x: 0, y: 0 };
          const own = placed(asSofa(at0));
          expect(said(own), own).toEqual(said(placed(asOutline(at0))));
          expect(repair(own).changed).toBe(spot === "(100,1100)");
          hits += said(own).length;
        }
    expect(hits).toBe(12);
  });
});

suite("the limits", () => {
  // The return is 896 mm deep on the 2600x1600 L, so its front is at x 996 and the back run's at y 1896.
  const at = (x: number, y: number) =>
    said(room(`${asSofa(ISSUE)}\nfurniture coffee_table at (${x},${y}) size 600x400`)).length;
  it("allow the same 1 mm of overlap against either run as two rectangles have", () => {
    expect([at(996, 1896), at(995, 2000), at(994.9, 2000)]).toEqual([0, 0, 1]);
    expect([at(1200, 1895), at(1200, 1894.9)]).toEqual([0, 1]);
  });

  it("give the quadrant's floor to the door that opens onto it", () => {
    // The sofa's box covers the doorway's approach; only the return, moved by the mirror, stands in it.
    const plan = (mirror: boolean) =>
      room(asSofa({ x: 3300, y: 3250, w: 2600, h: 1600, turn: 0, mirror })).replace("door id=d at", "opening id=d at");
    const blocked = (m: boolean) => said(plan(m)).some((d) => d.startsWith("W_DOORWAY_BLOCKED"));
    expect([blocked(false), blocked(true)]).toEqual([false, true]);
    const fixed = repair(plan(true));
    expect(said(fixed.source).some((d) => d.startsWith("W_DOORWAY_BLOCKED"))).toBe(false);
    expect(repair(plan(false)).changed).toBe(false);
  });

  it("names a run across an exit, though the open quadrant covers the doorway itself", () => {
    // The quadrant is over the 300 mm at the door, so this is the exit's warning and not the doorway's.
    const plan = (sofa: string) =>
      room(sofa).replace("door id=d at (5300,5000) width 900", "door id=d at (3000,5000) width 1200");
    for (const bottom of [4700, 4880]) {
      const sofa = { x: 1500, y: bottom - 1600, w: 2600, h: 1600, turn: 0, mirror: false };
      const found = said(plan(asSofa(sofa)));
      expect(found).toEqual(said(plan(asOutline(sofa))));
      expect(found).toHaveLength(1);
      // The back run is 896 mm deep: its front is 5000 - 100 - (bottom - 704) from the wall's face.
      expect(found[0]).toContain(`W_EXIT_APPROACH_BLOCKED: "sofa_l" stands ${4900 - (bottom - 704)} mm inside`);
    }
  });

  it("gives the quadrant's floor to the people on an island's stools", () => {
    const behind = (sofa: string) => {
      const src = room(
        `furniture island id=i at (1800,800) size 1800x700 seating bottom stools 3 overhang 300 clear behind 1000\n${sofa}`,
      );
      expect(compile(src).errors).toEqual([]);
      return describe(src).furniture!.find((f) => f.id === "i")!.seating![0]!.clear!;
    };
    // The stools stand back to y 1900. Turned half round, the L's open 1704x704 is on their side of it.
    for (const [turn, free] of [
      [0, [0, 100, 300]],
      [180, [704, 804, 1000]],
    ] as const)
      for (const [k, y] of [1900, 2000, 2200].entries()) {
        const sofa = { x: 1900, y, w: 2600, h: 1600, turn, mirror: false };
        expect(behind(asSofa(sofa))).toEqual({ declared: 1000, measured: free[k] });
        expect(behind(asOutline(sofa))).toEqual(behind(asSofa(sofa)));
      }
  });

  it("reads how far past `allow … within` the drawn L reaches, and how far back to move it", {
    timeout: 60_000,
  }, () => {
    const zone = (sofa: string) => {
      const src = room(
        `furniture bed id=b at (2600,1500) size 1500x2000 clear sides 900 allow sofa_l within 300\n${sofa}`,
      );
      expect(compile(src).errors).toEqual([]);
      return lint(src)
        .filter((d) => d.code === "W_FURN_CLEAR_SIDES")
        .map((d) => [d.message, d.hints]);
    };
    let back = 0;
    for (const turn of [0, 90, 180, 270])
      for (const mirror of [false, true])
        for (const x of [300, 900, 4300])
          for (const y of [300, 1300, 2300]) {
            const [w, h] = turn % 180 === 0 ? [1600, 1200] : [1200, 1600];
            const sofa = { x, y, w, h, turn, mirror };
            const found = zone(asSofa(sofa));
            expect(found, asSofa(sofa)).toEqual(zone(asOutline(sofa)));
            if (JSON.stringify(found).includes("back ")) back++;
          }
    expect(back).toBeGreaterThan(5);
  });

  it("offer no smaller size where the fronts of the runs would not come in by as much", () => {
    const near = { x: 3300, y: 3250, w: 2600, h: 1600, turn: 0, mirror: true };
    const src = room(asSofa(near)).replace("door id=d at", "opening id=d at");
    expect(said(src).some((d) => d.startsWith("W_DOORWAY_BLOCKED"))).toBe(true);
    for (const d of lint(src)) for (const h of d.hints ?? []) expect(h).not.toMatch(/shrink/i);
  });
});

/** The two runs the L is made of, each whole, as boxes: back first, then the return. */
function runs(s: Sofa): { x: number; y: number; w: number; h: number }[] {
  const p = corners(s);
  const box = (ring: [number, number][]) => {
    const [xs, ys] = [ring.map((c) => c[0]), ring.map((c) => c[1])];
    const [x, y] = [Math.min(...xs), Math.min(...ys)];
    return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
  };
  // Corners 0 and 2 are across the back run from each other, 0 and 4 across the return.
  return [box([p[0]!, p[2]!]), box([p[0]!, p[4]!])];
}
const asRects = (s: Sofa): string =>
  runs(s)
    .map((r, i) => `furniture sofa id=q${i} at (${num(r.x)},${num(r.y)}) size ${num(r.w)}x${num(r.h)} rotate ${s.turn}`)
    .join("\n");

/** The two rectangles share the corner seat: that overlap is theirs and not the plan's. */
const TWO_RUNS = 'Furniture "bench" overlaps "bench".';

/** What repair corrects, or says it cannot: the faults it finds. */
const touched = (src: string): number => {
  const r = repair(src);
  return r.changes.length + r.unresolved.length;
};

suite("each run is measured by itself", () => {
  const PARTITION = "wall id=n partition thickness 100";

  it("is in no angled wall whose corner only grazes the back run, for lint and repair alike", () => {
    const src = room(`${asSofa(ISSUE)}\n${PARTITION} { (4500,4626) (1800,1926) }`);
    expect(said(src)).toEqual([]);
    const fixed = repair(src);
    expect([fixed.changed, fixed.unresolved]).toEqual([false, []]);
    // 200 mm further up its own line the same wall is well into the run, and both say so.
    const deep = src.replace("(1800,1926)", "(1600,1726)");
    expect(said(deep)).toEqual([expect.stringContaining("W_FURNITURE_WALL_COLLISION")]);
    expect(repair(deep).unresolved).toHaveLength(1);
  });

  it("is in no wall that either run meets within its own allowance", () => {
    // The runs are 0.56 x 1580 = 884.8 mm deep: the wall's end is 0.8 mm into the back, its face 19.8 mm into the return.
    const src = room(`${asSofa({ ...ISSUE, h: 1580 })}\n${PARTITION} { (1015,5000) (1015,1884) }`);
    expect(said(src)).toEqual([]);
    // The partition still closes the return's own front, which lint says and repair hands back: another question.
    const fixed = repair(src);
    expect([fixed.changed, fixed.unresolved.map((u) => u.reason)]).toEqual([
      false,
      [expect.stringContaining("W_SEAT_FACING_WALL remains")],
    ]);
    // 31 mm into the return it is a collision, by the return's own figure.
    const deep = src.replace("(1015,5000) (1015,1884)", "(1003.8,5000) (1003.8,1884)");
    expect(said(deep)).toEqual([expect.stringContaining("— 31 mm into its 100 mm thickness")]);
    expect(repair(deep).changed).toBe(true);
  });

  /** The plan about a sofa that both runs reach 0.8 mm into at the inner corner (x 996, y 1896), by `into`. */
  const INNER = { x: 996, y: 1896 };
  const limits: Record<string, (into: number) => string> = {
    W_FURNITURE_ON_VOID: (i) => `void id=v at (${INNER.x - i},${INNER.y - i}) size 600x600`,
    // Under a flight that climbs to the right, the floor is the stair's past its first third.
    W_FURNITURE_ON_STAIR: (i) => `stair id=s at (${num(INNER.x - i - 2600 / 3)},${INNER.y - i}) size 2600x900 dir up`,
    W_FURNITURE_OVERLAP: (i) => `furniture coffee_table id=t at (${INNER.x - i},${INNER.y - i}) size 600x400`,
  };
  for (const [code, piece] of Object.entries(limits))
    it(`allows each run its own 1 mm for ${code}, as two rectangles have`, () => {
      for (const [into, count] of [
        [0.8, 0],
        [1.2, 1],
      ] as const) {
        const of = (sofa: string) => room(`${sofa}\n${piece(into)}`);
        const hits = (src: string) => said(src).filter((d) => d.startsWith(code) && !d.includes(TWO_RUNS)).length;
        expect(hits(of(asSofa(ISSUE))), `${code} ${into}`).toBe(count);
        expect(Math.min(1, hits(of(asRects(ISSUE)).replaceAll("furniture sofa ", "furniture bench ")))).toBe(count);
        if (count === 0) expect(repair(of(asSofa(ISSUE))).changed).toBe(false);
      }
    });

  it("allows each run its own 1 mm in a doorway's approach and at an exit", { timeout: 60_000 }, () => {
    let blocked = 0;
    const met = new Set<string>();
    for (const kind of ["opening", "door"])
      for (const dy of [-0.8, 0.8, 1.2, 60])
        for (const dx of [-0.8, 0.8, 1.2, 60])
          for (const reach of [300, 800, 900, 1000]) {
            // The back run's front is `dy` past the line `reach` from the wall's face, the return `dx` past the jamb.
            const at = { x: 0, y: 0, w: 2600, h: 2100, turn: 0, mirror: false };
            const [back, side] = runs(at);
            const sofa = { ...at, x: 2400 - side!.w + dx, y: 4900 - reach - back!.h + dy };
            const plan = (s: string) =>
              room(s).replace("door id=d at (5300,5000) width 900", `${kind} id=d at (3000,5000) width 1200`);
            const codes = (s: string) => [
              ...new Set(
                said(plan(s))
                  .map((d) => d.split(":")[0]!)
                  .filter((c) => c.endsWith("_BLOCKED")),
              ),
            ];
            // One piece in a doorway is that warning alone; the other rectangle is a second piece, and the exit's.
            const [own, two] = [codes(asSofa(sofa)), codes(asRects(sofa))];
            const one = two.includes("W_DOORWAY_BLOCKED") ? ["W_DOORWAY_BLOCKED"] : two;
            expect(own, plan(asSofa(sofa))).toEqual(one);
            for (const c of own) met.add(`${kind} ${c}`);
            blocked += own.length;
          }
    expect(blocked).toBeGreaterThan(10);
    expect([...met].sort()).toEqual([
      "door W_DOORWAY_BLOCKED",
      "door W_EXIT_APPROACH_BLOCKED",
      "opening W_DOORWAY_BLOCKED",
    ]);
  });
});

suite("the two runs as two rectangles are the oracle too, and repair agrees with lint", () => {
  const about = (kind: number, x: number, y: number): string =>
    [
      `furniture coffee_table id=t at (${x - 250},${y - 250}) size 500x500`,
      `column id=c at (${x - 150},${y - 150}) size 300x300`,
      `void id=v at (${x - 200},${y - 200}) size 400x400`,
      `wall id=n partition thickness 100 { (${x},5000) (${x},${y}) }`,
      `stair id=s at (${x},${y}) size 900x1800 dir down`,
      `furniture desk id=t at (${x - 300},${y - 250}) size 600x500 clear front 500`,
      `furniture desk id=t at (${x - 300},${y - 250}) size 600x500 clear sides 500`,
      `furniture sink id=t at (${x - 300},${y - 250}) size 600x500`,
    ][kind]!;
  const CODES = [
    "W_FURNITURE_OVERLAP",
    "W_FURNITURE_WALL_COLLISION",
    "W_FURNITURE_ON_VOID",
    "W_FURNITURE_ON_STAIR",
    "W_FURN_CLEARANCE",
    "W_FURN_CLEAR_FRONT",
    "W_FURN_CLEAR_SIDES",
  ];
  it("in every turn and hand, with each code met and each absent", { timeout: 60_000 }, () => {
    const seen = new Map<string, [number, number]>();
    const agreed = [0, 0];
    for (const turn of [0, 90, 180, 270])
      for (const mirror of [false, true]) {
        const [w, h] = turn % 180 === 0 ? [2600, 1600] : [1600, 2600];
        const sofa = { x: 1500, y: 1200, w, h, turn, mirror };
        for (let kind = 0; kind < 8; kind++)
          for (const [dx, dy] of [
            [500, 300],
            [-500, 300],
            [500, -300],
            [-500, -300],
          ] as const) {
            const piece = about(kind, 1500 + w / 2 + dx, 1200 + h / 2 + dy);
            const codes = (s: string) => {
              const src = room(`${s}\n${piece}`);
              const errors = compile(src).errors;
              expect(errors, src).toEqual([]);
              const mine = s.startsWith("furniture sofa_l");
              return new Set(
                lint(src)
                  .filter((d) => CODES.includes(d.code ?? ""))
                  .filter((d) => mine || d.message !== TWO_RUNS)
                  .map((d) => d.code!),
              );
            };
            const own = codes(asSofa(sofa));
            const two = codes(asRects(sofa).replaceAll("furniture sofa ", "furniture bench "));
            // A piece drawn into the sink is not said to stand in front of it too; the other rectangle is.
            if (own.has("W_FURNITURE_OVERLAP")) two.delete("W_FURN_CLEARANCE");
            expect([...own].sort(), `${asSofa(sofa)}\n${piece}`).toEqual([...two].sort());
            for (const c of CODES) {
              const n = seen.get(c) ?? [0, 0];
              n[own.has(c) ? 1 : 0]++;
              seen.set(c, n);
            }
            // Repair moves furniture off all of these but a clear space, which it does not read, and a void.
            if (kind === 0 || kind === 1 || kind === 3 || kind === 4) {
              const src = room(`${asSofa(sofa)}\n${piece}`);
              const fault =
                own.has("W_FURNITURE_OVERLAP") ||
                own.has("W_FURNITURE_WALL_COLLISION") ||
                own.has("W_FURNITURE_ON_STAIR");
              expect(touched(src) > 0, src).toBe(fault);
              agreed[fault ? 1 : 0]!++;
            }
          }
      }
    for (const [code, [without, withIt]] of seen) {
      expect(withIt, code).toBeGreaterThan(1);
      expect(without, code).toBeGreaterThan(1);
    }
    expect(Math.min(...agreed)).toBeGreaterThan(10);
  });
});

suite("what repair says of a piece it leaves in place", () => {
  it("names no wall that stands in the open corner of the L alone", () => {
    // The box ends at y 2544 and the run along the back at 944 + 0.56 * 1600 = 1840: the wall stops between.
    const src = `plan "P" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (4600,0) (4600,4200) (0,4200) close }
  room id=r at (0,0) size 4600x4200 label "L"
  door id=d at (3264,4200) width 900 wall w
  wall id=n partition thickness 100 { (3483,4200) (3336,2064) }
  furniture plant id=t at (1093,1184) size 700x600
  furniture sofa_l id=q at (835,944) size 2600x1600 rotate 0
}`;
    const said = repair(src).unresolved.find((u) => u.id === "q")?.reason;
    expect(said).toMatch(/^at its final position it overlaps "t" — /);
  });
});

suite("the drawing", () => {
  it("has the inner corner of the checked L, in every turn and hand", () => {
    for (const turn of [0, 90, 180, 270])
      for (const mirror of [false, true]) {
        const [w, h] = turn % 180 === 0 ? [2600, 1600] : [1600, 2600];
        const sofa = { x: 1500, y: 1200, w, h, turn, mirror };
        const out = compile(room(asSofa(sofa)));
        const body = JSON.stringify(out.scene!.nodes.filter((n) => n.layer === "furniture")[0]);
        const points = [...body.matchAll(/"x":(-?[\d.e-]+),"y":(-?[\d.e-]+)/g)].map((m) => [
          Number(m[1]),
          Number(m[2]),
        ]);
        const inner = corners(sofa)[3]!;
        const near = points.filter(([x, y]) => Math.hypot(x! - inner[0], y! - inner[1]) < 1e-6);
        expect(near.length, `${turn} ${mirror}`).toBeGreaterThan(0);
      }
  });
});
