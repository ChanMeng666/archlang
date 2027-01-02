/** Doorways in walls at a slant and in tight curves: what is said of the floor in front of them (RM9.861). */
import { describe as group, expect, it } from "vitest";
import { D4_ELEMENTS, toMatrix } from "../src/algebra/d4.js";
import { approachAt, approachStretch, EVERYWHERE } from "../src/geometry/door-rects.js";
import { arcFromChord } from "../src/geometry/arc.js";
import { compile, describe, finish, lint, lintWithCoverage, repair, resolvePlan } from "../src/index.js";

const plan = (body: string): string => `plan "Openings" {\n units mm\n grid 1\n ${body}\n}`;
const checked = (body: string): string => {
  const source = plan(body);
  const errors = compile(source).diagnostics.filter((d) => d.severity === "error");
  expect(errors, source).toEqual([]);
  return source;
};

/** The eight directions: a point, a box and a turning sense carried by each. */
const ways = D4_ELEMENTS.map((g) => {
  const [a, b, c, d] = toMatrix(g);
  const to = (x: number, y: number) => ({ x: a * x + b * y, y: c * x + d * y });
  const at = (x: number, y: number) => `(${to(x, y).x},${to(x, y).y})`;
  const box = (x: number, y: number, w: number, h: number) => {
    const [p, q] = [to(x, y), to(x + w, y + h)];
    const size = { w: Math.abs(p.x - q.x), h: Math.abs(p.y - q.y) };
    return { x: Math.min(p.x, q.x), y: Math.min(p.y, q.y), ...size };
  };
  const placed = (...r: [number, number, number, number]) => {
    const { x, y, w, h } = box(...r);
    return `at (${x},${y}) size ${w}x${h}`;
  };
  return { to, at, box, placed, ccw: a * d - b * c > 0 ? "ccw" : "cw" };
});

const doorways = (source: string) => describe(source, { facts: ["clearances"] }).clearances!.doorways[0]!;
const doorSkips = (source: string) =>
  lintWithCoverage(source)
    .coverage!.families.find((f) => f.family === "doors")!
    .skipped?.map((s) => s.reason) ?? [];
const codes = (source: string) => lint(source).map((d) => d.code);

group("a wide doorway in a tight curve", () => {
  // The circle is round (0,0), R 1500, 200 thick: the inner face is at 1400. At the middle it is at y=-1400, so
  // the 300 mm end at -1100. At a jamb, 600 to the side, it is at -√(1400²-600²) = -1265: they end at -965.
  const wall = (w: (typeof ways)[number]) =>
    `wall id=w exterior thickness 200 { ${w.at(1200, -900)} arc ${w.at(-1200, -900)} radius 1500 ${w.ccw} }`;

  it("is not measured where a piece is near a jamb alone, in all eight directions", () => {
    for (const w of ways)
      for (const [y, said] of [
        [-1110, "blocked"],
        [-1090, "unmeasured"],
        [-970, "unmeasured"],
        [-960, "clear"],
      ] as const) {
        const source = checked(`${wall(w)}
          door at ${w.at(0, -1500)} width 1200 wall w
          furniture box ${w.placed(400, y, 190, 50)}`);
        const { approach, unmeasured } = doorways(source);
        expect(approach === null ? "unmeasured" : approach.blocked_by ? "blocked" : "clear", `${y}`).toBe(said);
        expect(unmeasured).toBe(said === "unmeasured" ? "host" : undefined);
        expect(codes(source).includes("W_DOORWAY_BLOCKED")).toBe(said === "blocked");
        expect(doorSkips(source).includes("curved-approach")).toBe(said === "unmeasured");
      }
  });

  it("reads an outline and a column the same way, and the outer side as before", () => {
    const [w] = ways;
    const door = `${wall(w!)}\n door at (0,-1500) width 1200 wall w\n`;
    for (const [piece, skipped] of [
      ["furniture box polygon (400,-1050) (590,-1050) (590,-800) (400,-900)", true],
      ["furniture box polygon (400,-950) (590,-950) (590,-800) (400,-900)", false],
      ["column at (500,-1000) size 100x100", true],
      // Outside, the face falls back from the middle, so 300 mm from there is clear at a jamb too.
      ["furniture box at (400,-1960) size 190x50", false],
    ] as const)
      expect(doorSkips(checked(door + piece)).includes("curved-approach"), piece).toBe(skipped);
  });

  it("measures a cased opening by the stretch left, and a slight curve as it did", () => {
    const at = (path: string, y: number, width: number, piece: string) =>
      checked(`wall id=w exterior thickness 200 { ${path} }
        opening at (0,${y}) width ${width} wall w
        furniture box ${piece}`);
    const tight = "(1200,-900) arc (-1200,-900) radius 1500 ccw";
    // The jambs of 1800 are at ±900. A box to x=-250 leaves 1150, one to -350 leaves 1250.
    const unsure = at(tight, -1500, 1800, "at (-850,-1000) size 600x50");
    expect(doorways(unsure)).toMatchObject({ approach: null, unmeasured: "host" });
    expect(doorways(unsure).stretch).toBeUndefined();
    expect(doorSkips(unsure)).toContain("curved-approach");
    const enough = at(tight, -1500, 1800, "at (-850,-1000) size 500x50");
    expect(doorways(enough).stretch?.clear_mm).toBe(1800);
    expect(doorSkips(enough)).not.toContain("curved-approach");
    // R 6000: the face comes 28 mm nearer over 1150, within the 30 mm the check allows.
    const slight = at("(3600,-4800) arc (-3600,-4800) radius 6000 ccw", -6000, 1150, "at (400,-5590) size 150x50");
    expect(doorways(slight).approach?.blocked_by).toBeNull();
    expect(doorSkips(slight)).not.toContain("curved-approach");
  });

  it("does not call an exit clear of a piece past the middle of its strip", () => {
    // 914 mm from the face at the middle is y=-486, and from the face at a jamb -351.
    const exit = (y: number) =>
      checked(`${wall(ways[0]!)}
        door at (0,-1500) width 1200 wall w
        room id=r at (-1200,-1500) size 2400x2400 label "Hall"
        furniture box at (400,${y}) size 190x50`);
    expect(codes(exit(-540))).toContain("W_EXIT_APPROACH_BLOCKED");
    expect(codes(exit(-480))).not.toContain("W_EXIT_APPROACH_BLOCKED");
    expect(doorSkips(exit(-480))).toContain("curved-approach");
    expect(doorSkips(exit(-340))).not.toContain("curved-approach");
  });

  it("says nothing of an empty hall, whatever its size", () => {
    for (const r of [1500, 2350, 3170, 4000])
      for (const width of [1000, 1100, 1200, 1350]) {
        // No grid: the middle of the door is then a rounding off the axis, and its width too.
        const source = checked(`wall id=w exterior thickness 200 {
            (${2 * r},${r}) arc (0,${r}) radius ${r} arc (${2 * r},${r}) radius ${r} }
          room id=r circle at (${r},${r}) radius ${r} label "Hall" uses hall
          door on w at 25% width ${width}`).replace("grid 1", "");
        expect(doorSkips(source), `${r} ${width}`).toEqual([]);
        expect(doorways(source).approach).not.toBeNull();
      }
  });

  it("does not say a parked leaf near a jamb is out of the way", () => {
    // The leaf of the side door parks along y = hinge, from x=700 to -100: 500 of the 1200 mm is left.
    const leaf = (hinge: number) =>
      checked(`${wall(ways[0]!)}
        door id=front at (0,-1500) width 1200 wall w swing in
        wall id=p partition thickness 100 { (700,-1200) (700,600) }
        door id=side at (700,${hinge + 400}) width 800 wall p hinge near start swing into a
        room id=a at (-1300,-1500) size 2000x2100 label "Hall"
        room id=b at (700,-1500) size 1500x2100 label "Study"`);
    expect(codes(leaf(-1110))).toContain("W_LEAF_ACROSS_DOORWAY");
    expect(codes(leaf(-1000))).not.toContain("W_LEAF_ACROSS_DOORWAY");
    expect(doorSkips(leaf(-1000))).toContain("curved-approach");
    expect(doorSkips(leaf(-950))).not.toContain("curved-approach");
  });
});

group("a doorway in a wall at a slant", () => {
  it("keeps clear exactly the floor in front of it, by points", () => {
    const seen = { blocked: 0, clear: 0 };
    for (let deg = 3; deg < 360; deg += 17) {
      const [c, s] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const at = { x: 40, y: -70 };
      const d = { at, width: 900, host: { a: at, b: { x: at.x + 3000 * c, y: at.y + 3000 * s }, thickness: 200 } };
      for (let x = -900; x <= 900; x += 150)
        for (let y = -900; y <= 900; y += 150) {
          const fr = { x, y, w: 260, h: 140 };
          // How far inside the floor the deepest of a fine grid of the piece's points stands: 450 along, 400 across.
          let deep = -Infinity;
          for (let i = 0; i <= 26; i++)
            for (let j = 0; j <= 14; j++) {
              const [u, v] = [x + 10 * i - at.x, y + 10 * j - at.y];
              deep = Math.max(deep, Math.min(450 - Math.abs(u * c + v * s), 400 - Math.abs(v * c - u * s)));
            }
          if (deep > 1) expect(approachAt(d, fr, 300), `${deg} ${x} ${y}`).toBe("blocked");
          else if (deep < -10) expect(approachAt(d, fr, 300), `${deg} ${x} ${y}`).toBe("clear");
          else continue;
          seen[deep > 1 ? "blocked" : "clear"]++;
          // A piece slid to either end of the stretch it keeps out of is clear. Slid back until it is over 1 mm
          // in along the wall and across it, it is not.
          const over = 1.01 / Math.min(Math.abs(c), Math.abs(s));
          const on = approachStretch(d, { ...EVERYWHERE, y, h: fr.h }, "x", 300);
          if (!on) expect(approachAt(d, { ...fr, x: at.x - 130 }, 300)).toBe("clear");
          else
            for (const [to, back] of [
              [on[0] - fr.w - 0.01, over + 0.01],
              [on[1] + 0.01, -over - 0.01],
            ] as const) {
              expect(approachAt(d, { ...fr, x: to }, 300)).toBe("clear");
              expect(approachAt(d, { ...fr, x: to + back }, 300)).toBe("blocked");
            }
        }
    }
    expect(seen.blocked).toBeGreaterThan(500);
    expect(seen.clear).toBeGreaterThan(500);
  });

  it("allows the 1 mm a doorway in a straight wall allows, from every side", () => {
    // Walls along (1,0) and along (0.8,0.6), turned to all eight directions. The floor ends 400 mm from the line
    // and 450 mm from the middle: a box comes `d` past that, by its side or, at a slant, by its corner.
    for (const w of ways)
      for (const [c, s] of [
        [1, 0],
        [0.8, 0.6],
      ] as const) {
        const d = { at: w.to(0, 0), width: 900, host: { a: w.to(0, 0), b: w.to(3000 * c, 3000 * s), thickness: 200 } };
        for (const [by, said] of [
          [0.9, "clear"],
          [1, "clear"],
          [1.1, "blocked"],
        ] as const) {
          // Past the far side, from below on the page before it is turned: the corner with the least v leads.
          const [u, v] = [100, 400 - by];
          const across = w.box(u * c - v * s, u * s + v * c, -300, 300);
          expect(approachAt(d, across, 300), `across ${c} ${by}`).toBe(said);
          // Past the end along the wall: the corner with the least u leads.
          const [p, q] = [450 - by, 100];
          expect(approachAt(d, w.box(p * c - q * s, p * s + q * c, 300, 300), 300), `along ${c} ${by}`).toBe(said);
        }
      }
  });

  it("does not tell clear from blocked round a doorway in a curve away from both axes", () => {
    const arc = arcFromChord({ x: 2100, y: -2100 }, { x: -2100, y: -2100 }, 2970, "ccw", false)!;
    const at = { x: arc.center.x + arc.r * Math.SQRT1_2, y: arc.center.y - arc.r * Math.SQRT1_2 };
    const d = { at, width: 900, host: { a: arc.a, b: arc.b, arc, thickness: 100 } };
    expect(approachAt(d, { x: at.x - 400, y: at.y, w: 100, h: 100 }, 300)).toBe("unmeasured");
    expect(approachAt(d, { x: at.x - 1000, y: at.y, w: 100, h: 100 }, 300)).toBe("clear");
  });

  it("gets no furniture from `finish` in any direction", () => {
    // The opening is at 45°: a point of a piece is in the way within 600 mm along the wall and 350 across.
    const inWay = (w: (typeof ways)[number], c: number, source: string) => {
      const o = w.to(c, c);
      const along = w.to(1, -1);
      const pieces = resolvePlan(source).ir!.elements.filter((e) => e.kind === "furniture");
      expect(pieces.length).toBeGreaterThan(0);
      return pieces.filter((f) => {
        for (let i = 0; i <= 50; i++)
          for (let j = 0; j <= 50; j++) {
            const [x, y] = [f.at.x + (f.size.w * i) / 50 - o.x, f.at.y + (f.size.h * j) / 50 - o.y];
            const u = Math.abs(x * along.x + y * along.y) / Math.SQRT2;
            const v = Math.abs(x * along.y - y * along.x) / Math.SQRT2;
            if (u < 599 && v < 349) return true;
          }
        return false;
      });
    };
    for (const w of ways)
      for (const [use, c] of [
        ["bedroom", 2000],
        ["dining", 1500],
      ] as const) {
        const r = w.box(0, 0, 5000, 4000);
        const source =
          checked(`wall exterior thickness 200 { ${w.at(0, 0)} ${w.at(5000, 0)} ${w.at(5000, 4000)} ${w.at(0, 4000)} close }
          room id=r at (${r.x},${r.y}) size ${r.w}x${r.h} uses ${use}
          wall id=w partition thickness 100 { ${w.at(0, 2 * c)} ${w.at(2 * c, 0)} }
          opening at ${w.at(c, c)} width 1200 wall w`);
        expect(
          inWay(w, c, finish(source, { only: "furnish" }).source).map((f) => f.category),
          use,
        ).toEqual([]);
      }
  });
});

group("the reasons given", () => {
  it("says the floor is not measured where only that stops a fixture, and that none is clear where a door does", () => {
    const hint = (wall: string, opening: string) =>
      lint(
        checked(`wall exterior thickness 200 { (0,0) (1700,0) (1700,1600) (0,1600) close }
          room id=r at (0,0) size 1700x1600 uses wc
          wall id=w partition thickness 100 { ${wall} }
          opening at ${opening} width 1200 wall w`),
      ).find((d) => d.code === "W_ROOM_NO_FIXTURE")!.hints![0]!;
    const curved = hint("(0,2400) arc (2400,0) radius 2400 cw", "(703,703)");
    expect(curved).toContain("has no place the check can vouch for");
    expect(curved).toContain("whose clear floor is not measured");
    expect(curved).not.toContain("no position");
    // What it quotes beside the slanting wall raises nothing when it is pasted.
    expect(hint("(0,3000) (3000,0)", "(1500,1500)")).toContain("`furniture wc in r anchor top flush size 400x700`");
  });

  const pushed = (wall: string, opening: string) =>
    checked(`wall id=w partition thickness 100 { ${wall} }
      wall id=s partition thickness 100 { (1950,1000) (1950,3000) }
      opening id=o at ${opening} width 900
      furniture box id=low at (1200,1350) size 600x500
      furniture box id=it at (1350,1250) size 600x500`);
  const reasons = (source: string) =>
    repair(source)
      .unresolved.filter((u) => u.id === "it")
      .map((u) => u.reason);

  it("tells why a piece moved once was not moved again, as a second run does", () => {
    const source = pushed("(100,1200) arc (3700,1200) radius 3000 cw", "(1500,627)");
    const r = repair(source);
    expect(r.changes).toMatchObject([{ id: "it", to: { x: 1300, y: 1250 } }]);
    expect(reasons(source)).toEqual([
      'at its final position it overlaps "low" — cannot rule out blocking an unmeasured approach on a curved wall; adjust manually',
    ]);
    expect(reasons(r.source).map((why) => `${why}; adjust manually`)).toEqual(reasons(source));
  });

  it("moves no piece into the approach of a doorway in a slanting wall", () => {
    // The wall runs at 20 in 300. From y=850 the box would be 250 mm or so from it, in front of the opening.
    const source = pushed("(0,500) (3000,700)", "(1500,600)");
    const r = repair(source);
    expect(r.changes).toMatchObject([{ id: "it", to: { x: 1300, y: 1250 } }]);
    expect(reasons(source)).toEqual([
      'at its final position it overlaps "low" — would block the clear approach through opening "o" in a wall at a slant; adjust manually',
    ]);
    expect(reasons(r.source).map((why) => `${why}; adjust manually`)).toEqual(reasons(source));
    // Out of its reach the same move is made.
    const away = repair(pushed("(0,500) (3000,700)", "(600,540)"));
    expect(away.changes).toMatchObject([{ id: "it", to: { x: 1300, y: 850 } }]);
  });

  it("reads a corner sofa before a slanting wall by the two runs it draws", () => {
    // Back along the bottom, return on the right, so the open corner is at the top left, towards the opening.
    const sofa = (low: string, it: string) =>
      checked(`wall id=w partition thickness 100 { (0,500) (3000,700) }
        opening id=o at (1500,600) width 900
        furniture box id=low at ${low}
        furniture sofa_l id=it at ${it} rotate 180`);
    // Only the open corner is before the opening; 450 mm to the left the return would be.
    const into = repair(sofa("(1900,1050) size 450x650", "(1600,800) size 750x700"));
    expect(into.changes).toEqual([]);
    expect(into.unresolved.map((u) => u.reason)).toEqual([
      'at its final position it overlaps "low" — would block the clear approach through opening "o" in a wall at a slant',
    ]);
    // 250 mm up, the open corner alone comes before it: that is floor, and the move is made.
    const past = repair(sofa("(1650,1650) size 500x350", "(1800,1100) size 700x800"));
    expect(past.changes).toMatchObject([{ id: "it", to: { x: 1800, y: 850 } }]);
    expect(past.unresolved).toEqual([]);
  });

  it("reads a mirrored corner sofa turned a quarter before a curved wall by the two runs it draws", () => {
    // Its open corner is towards the opening. 50 mm up, that corner alone comes before it, and the move is made.
    const source = checked(`wall id=w partition thickness 100 { (100,1200) arc (3700,1200) radius 3000 cw }
      opening id=o at (1900,567) width 900
      furniture box id=low at (2300,1650) size 450x300
      furniture sofa_l id=it at (1800,1000) size 800x700 rotate 90 mirror`);
    const r = repair(source);
    expect(r.changes).toMatchObject([{ id: "it", to: { x: 1800, y: 950 } }]);
    expect(r.unresolved).toEqual([]);
    // A box of that size there cannot be ruled out of the approach.
    const box = repair(source.replace("sofa_l", "box").replace(" mirror", ""));
    expect(box.changes).toEqual([]);
    expect(box.unresolved.map((u) => u.reason)).toEqual([
      'at its final position it overlaps "low" — cannot rule out blocking an unmeasured approach on a curved wall',
    ]);
  });

  it("keeps the walk a second move would narrow in the note", () => {
    const source = checked(`wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
      wall id=mid partition thickness 100 { (0,4000) (6000,4000) }
      room id=hall at (0,0) size 6000x4000
      room id=bed at (0,4000) size 6000x2000
      door id=entry at (4200,0) width 900 wall shell swing out
      door id=exit at (4100,4000) width 900 wall mid swing in
      wall id=post partition thickness 100 { (3550,1900) (3550,2400) }
      furniture table id=l at (150+0,1500) size 2350x400
      furniture table id=r at (4400+0,1500) size 1450x400
      furniture armchair id=bench at (2800,1500) size 600x600
      furniture box id=up at (2600,900) size 900x600
      furniture box id=down at (2700,2110) size 700x700
      furniture table id=it at (3300,1520) size 400x400`);
    const r = repair(source);
    expect(r.changes.map((c) => c.id)).toEqual(["it"]);
    expect(r.unresolved.filter((u) => u.id === "it").map((u) => u.reason)).toEqual([
      expect.stringContaining('would pinch the walk to "bed" below 700 mm'),
    ]);
  });
});
