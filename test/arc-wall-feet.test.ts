/**
 * A curved wall beside a door or a fixture (RM9.545). A curve that meets a straight wall at both ends
 * has a foot at each and nothing in between, so a door between them stands clear; a door on a foot, or
 * beside a bow too shallow to leave the wall, is still refused or reported. A fixture whose back stands
 * at a curved wall's face is not floating.
 */
import { describe as suite, expect, it } from "vitest";
import { isAgainstWall } from "../src/analyze/fixture-clearance.js";
import { arcFromChord } from "../src/geometry/arc.js";
import type { WallSegment } from "../src/geometry.js";
import { compile, lint } from "../src/index.js";
import { junctionSpans } from "../src/opening-junctions.js";
import { repair } from "../src/repair.js";

const codes = (src: string): string[] => {
  const c = compile(src, { noCache: true }).diagnostics;
  const all = [...c, ...lint(src)].map((d) => d.code ?? "");
  expect(all).not.toContain("E_PARSE");
  return all;
};
const FRAMES: Array<[string, string]> = [
  ["as drawn", "at (0,0)"],
  ["turned 90", "at (20000,0) rotate 90"],
  ["turned 180", "at (20000,20000) rotate 180"],
  ["mirrored", "at (20000,0) mirror x"],
  ["mirrored and turned", "at (20000,0) rotate 90 mirror y"],
];
const framed = (body: string, where: string): string =>
  `plan "P" {\n units mm\n component c() {\n${body}\n}\n place c() as i ${where}\n}`;

/** A room with an apse (or another curve) on its right wall, and a door in that wall. */
const apse = (at: string, curve = "(6000,500) arc (6000,3500) radius 1500 cw"): string => `
  room id=r at (0,0) size 6000x4000 uses living
  walls from rooms exterior 200 partition 100
  wall id=apse garden thickness 200 { ${curve} }
  door id=d on r.right at ${at} width 1000`;

/** The same on a wall named by its id: the lint rule measures there, nothing is refused. */
const bay = (at: number): string => `
  wall id=w exterior thickness 200 { (0,0) (6000,0) arc (6000,4000) radius 2000 cw (0,4000) close }
  wall id=q partition thickness 100 { (6000,0) (6000,4000) }
  room id=r at (0,0) size 6000x4000 uses hall
  room id=bay polygon (6000,0) arc (6000,4000) radius 2000 cw uses office
  door id=qd on q at ${at} width 900`;

suite("a door between the two feet of a curved wall", () => {
  it.each(FRAMES)("stands clear, %s", (_, where) => {
    expect(codes(framed(apse("center"), where))).not.toContain("E_OPENING_NIB");
    expect(codes(framed(bay(2000), where))).not.toContain("W_OPENING_AT_JUNCTION");
  });

  it.each(FRAMES)("is refused or reported on a foot, %s", (_, where) => {
    for (const end of ["start", "end"]) {
      const at = `600 from ${end}`;
      expect(codes(framed(apse(at), where))).toContain("E_OPENING_NIB");
    }
    for (const at of [560, 3440]) expect(codes(framed(bay(at), where))).toContain("W_OPENING_AT_JUNCTION");
  });

  it("needs its 100 mm nib from where the curve crosses the wall's face", () => {
    // The foot's inner face is at y 603.6 on the wall's face: the curve bends in 3.6 mm over 100.
    expect(codes(framed(apse("1203 from start"), "at (0,0)"))).toContain("E_OPENING_NIB");
    expect(codes(framed(apse("1204 from start"), "at (0,0)"))).not.toContain("E_OPENING_NIB");
    expect(codes(framed(apse("1203 from end"), "at (0,0)"))).toContain("E_OPENING_NIB");
    expect(codes(framed(apse("1204 from end"), "at (0,0)"))).not.toContain("E_OPENING_NIB");
  });

  it("is still refused where the curve never leaves the wall, on either side of it", () => {
    for (const way of ["cw", "ccw"]) {
      const bow = (radius: number) => apse("center", `(6000,500) arc (6000,3500) radius ${radius} ${way}`);
      expect(codes(framed(bow(6000), "at (0,0)"))).toContain("E_OPENING_NIB"); // it bows 190 mm: 90 on its inner side, under the 100 to the face
      expect(codes(framed(bow(2000), "at (0,0)"))).not.toContain("E_OPENING_NIB");
    }
  });

  it("reads a round room of two arcs and a partition across it", () => {
    const round = (at: number) => `
      wall id=w exterior thickness 200 { (6000,3000) arc (0,3000) radius 3000 arc (6000,3000) radius 3000 }
      wall id=q partition thickness 100 { (0,3000) (6000,3000) }
      room id=n polygon (0,3000) arc (6000,3000) radius 3000 cw uses hall
      room id=s polygon (6000,3000) arc (0,3000) radius 3000 cw uses office
      door id=d on w at 4712 width 900
      door id=qd on q at ${at} width 900`;
    expect(codes(framed(round(3000), "at (0,0)"))).not.toContain("W_OPENING_AT_JUNCTION");
    expect(codes(framed(round(560), "at (0,0)"))).toContain("W_OPENING_AT_JUNCTION");
  });
});

suite("a curve with a foot on each of two segments of one straight run", () => {
  const run = (from: number, to: number, at: number, width: number): string => `
    wall id=h exterior thickness 200 { (0,0) (3000,0) (6000,0) }
    wall id=c garden thickness 200 { (${from},0) arc (${to},0) radius 1500 cw }
    window id=k on h at ${at} width ${width}`;
  const found = (body: string, where: string) =>
    codes(framed(body, where)).filter((c) => c === "W_OPENING_AT_JUNCTION");

  it.each(FRAMES)("reports a window on the foot past its own segment, %s", (_, where) => {
    // Hosted on the first segment, over the foot on the second, and the other way round.
    expect(found(run(500, 3500, 2900, 1500), where)).toHaveLength(1);
    expect(found(run(2500, 5500, 3100, 1500), where)).toHaveLength(1);
    // On its own segment's foot, and on both: one report each.
    expect(found(run(500, 3500, 700, 900), where).length).toBe(1);
    // Between the feet, across the joint.
    expect(found(run(1000, 4000, 2900, 1500), where)).toEqual([]);
  });
});

suite("the footprints of a curve on a straight wall", () => {
  it("cover the wall's face exactly where the curve stands on it, between its ends", () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    let [split, whole] = [0, 0];
    for (let i = 0; i < 400; i++) {
      const [th, ts] = [[100, 200, 300][i % 3]!, [100, 200, 300][(i >> 2) % 3]!];
      const chord = 800 + rnd() * 4500;
      const y = [0, th / 2, -th / 2][i % 5 === 0 ? 0 : i % 3]!;
      const [x0, r] = [1000 + rnd() * 1000, (chord / 2) * (1 + rnd() * rnd() * 8)];
      const arc = arcFromChord({ x: x0, y }, { x: x0 + chord, y }, r, rnd() < 0.5 ? "cw" : "ccw", false)!;
      const wall = { thickness: th, category: "exterior", wallId: "h", index: 0 };
      const host: WallSegment = { ...wall, a: { x: 0, y: 0 }, b: { x: 8000, y: 0 } };
      const curve: WallSegment = { ...wall, thickness: ts, wallId: "c", a: arc.a, b: arc.b, arc };
      const spans = junctionSpans(host, [host, curve]);
      if (spans.length === 0) continue; // it leaves within 5 degrees of the wall's own line
      if (spans.length === 1) whole++;
      else split++;
      for (let x = x0 + 5; x < x0 + chord; x += 20) {
        const stands = [-th / 2, th / 2].some(
          (f) => Math.abs(Math.hypot(x - arc.center.x, f - arc.center.y) - r) < ts / 2 - 0.5,
        );
        if (stands) expect(spans.some((j) => j.lo <= x + 1 && j.hi >= x - 1)).toBe(true);
      }
      if (spans.length === 2) {
        // Halfway between the feet nothing of the curve is on the wall.
        expect(spans[0]!.hi).toBeLessThan(spans[1]!.lo);
        const mid = (spans[0]!.hi + spans[1]!.lo) / 2;
        for (const f of [-th / 2, 0, th / 2])
          if (y === 0) expect(Math.abs(Math.hypot(mid - arc.center.x, f - arc.center.y) - r)).toBeGreaterThan(ts / 2);
      }
    }
    expect(split).toBeGreaterThan(200);
    expect(whole).toBeGreaterThan(10);
  });
});

suite("a curve of more than half a turn, and one past the host's end", () => {
  const wall = { category: "exterior", index: 0 };
  const hostOf = (thickness: number, length: number): WallSegment => ({
    ...wall,
    thickness,
    wallId: "h",
    a: { x: 0, y: 0 },
    b: { x: length, y: 0 },
  });
  /** A curve on the host's line whose ends are at `x0` and `x1`: the way round of `turn` radians. */
  const curveOf = (thickness: number, x0: number, x1: number, turn: number, up: boolean): WallSegment => {
    const r = (x1 - x0) / 2 / Math.sin(turn / 2);
    const arc = arcFromChord({ x: x0, y: 0 }, { x: x1, y: 0 }, r, up ? "cw" : "ccw", turn > Math.PI)!;
    expect(Math.abs(arc.sweep)).toBeCloseTo(turn, 6);
    return { ...wall, thickness, wallId: "c", a: arc.a, b: arc.b, arc };
  };
  const deg = Math.PI / 180;

  it.each([true, false])("measures each foot to where the curve's inner face crosses the host's, above: %s", (up) => {
    const host = hostOf(300, 6000);
    const chord = 2 * 600 * Math.sin((181 / 2) * deg);
    const major = curveOf(200, 2000, 2000 + chord, 181 * deg, up);
    const minor = curveOf(200, 2000, 2000 + chord, 179.9 * deg, up);
    const [p, q] = junctionSpans(host, [host, major]);
    // The face is 150 off the line and the centre 5.2: hypot(145, x) = 500 on the inner face.
    const half = Math.sqrt(500 ** 2 - (150 - 600 * Math.cos((181 / 2) * deg) * -1) ** 2);
    expect(p!.hi).toBeCloseTo(2000 + chord / 2 - half, 3);
    expect(q!.lo).toBeCloseTo(2000 + chord / 2 + half, 3);
    // A degree of turn moves a foot by a few millimetres, not by tens.
    expect(Math.abs(junctionSpans(host, [host, minor])[0]!.hi - p!.hi)).toBeLessThan(5);
  });

  it("covers the host's face wherever such a curve stands on it", () => {
    let feet = 0;
    for (const th of [100, 200, 300])
      for (const ts of [100, 200, 300])
        for (const turn of [181, 200, 230, 260, 290])
          for (const up of [true, false]) {
            const host = hostOf(th, 9000);
            const c = curveOf(ts, 3000, 5000, turn * deg, up);
            const spans = junctionSpans(host, [host, c]);
            feet += spans.length;
            const { center, r } = c.arc!;
            // The way it leaves: the centre's side.
            const face = (Math.sign(center.y) * th) / 2;
            for (let x = 3000; x <= 5000; x += 5)
              if (Math.abs(Math.hypot(x - center.x, face - center.y) - r) < ts / 2 - 0.5)
                expect(spans.some((j) => j.lo <= x + 1 && j.hi >= x - 1)).toBe(true);
          }
    expect(feet).toBeGreaterThan(150);
  });

  it("leaves out a foot that stands past the end of the host", () => {
    const host = hostOf(200, 1500);
    const c = curveOf(200, 700, 3700, Math.PI, true);
    expect(junctionSpans(hostOf(200, 6000), [c])).toHaveLength(2);
    const spans = junctionSpans(host, [host, c]);
    expect(spans).toHaveLength(1);
    expect(spans[0]!.lo).toBeCloseTo(600, 3);
  });
});

const roundBath = (pieces: string): string => `
  wall id=w exterior thickness 200 { (4000,2000) arc (0,2000) radius 2000 arc (4000,2000) radius 2000 }
  room id=c circle at (2000,2000) radius 2000 uses bath
  door id=d on w at 0 width 800 swing out
  ${pieces}`;
const FLOATING = "W_FIXTURE_FLOATING";

suite("a fixture against a curved wall", () => {
  const WC = "furniture wc id=t at (1800,3189) size 400x700 rotate 180";
  const BASIN = "furniture basin id=b at (1750,117) size 500x400";

  it.each(FRAMES)("is not floating when the corners of its back are at the wall's face, %s", (_, where) => {
    expect(codes(framed(roundBath(`${WC}\n${BASIN}`), where))).not.toContain(FLOATING);
  });

  it.each(FRAMES)("still floats with its front, or nothing, at the wall, %s", (_, where) => {
    expect(codes(framed(roundBath(WC.replace(" rotate 180", "")), where))).toContain(FLOATING);
    expect(codes(framed(roundBath(WC.replace("3189", "1650")), where))).toContain(FLOATING);
  });

  it("reads both corners, within the tolerance of the face", () => {
    // 400 wide and centred: a corner is hypot(200, dy) from the centre, the face at 1900, the limit at 1600.
    const at = (y: number) => codes(framed(roundBath(`furniture wc id=t at (1800,${y}) size 400x700`), "at (0,0)"));
    expect(at(412)).not.toContain(FLOATING); // 1600.5
    expect(at(413)).toContain(FLOATING);
    // One corner at the wall, the other out on the floor.
    const aside = "furniture basin id=b at (100,1800) size 1200x400";
    expect(codes(framed(roundBath(aside), "at (0,0)"))).toContain(FLOATING);
  });

  /** A round room of radius 1000, its wall's face 900 from the centre. */
  const small = (piece: string): string => `
    wall id=w exterior thickness 200 { (2000,1000) arc (0,1000) radius 1000 arc (2000,1000) radius 1000 }
    room id=c circle at (1000,1000) radius 1000 uses bath
    door id=d on w at 0 width 700 swing out
    furniture ${piece}`;

  it.each(FRAMES)("floats in the middle of a small round room, both corners near the wall, %s", (_, where) => {
    // The corners are 250 from the face, the middle of the back 900.
    expect(codes(framed(small("counter at (350,1000) size 1300x500"), where))).toContain(FLOATING);
  });

  it("reads the middle of the back to twice the tolerance", () => {
    // The back's middle is `1000 - y` from the centre, so `900 - (1000 - y)` from the face: 600 at 700.
    const at = (y: number) => codes(framed(small(`counter at (400,${y}) size 1200x400`), "at (0,0)"));
    expect(at(700)).not.toContain(FLOATING);
    expect(at(701)).toContain(FLOATING);
  });

  it("reads a round wall's two pieces as one curve, and two curves as two", () => {
    // Its back is across the joint of the two half circles.
    const joint = "basin at (100,800) size 300x400 rotate 270";
    expect(codes(framed(small(joint), "at (0,0)"))).not.toContain(FLOATING);
    // A quarter-round corner at each end of the back, 200 from each, and nothing behind its middle.
    const pair = (radius: number) => `
      wall id=p garden thickness 100 { (1000,3000) arc (2000,2000) radius ${radius} cw }
      wall id=q garden thickness 100 { (3000,2000) arc (4000,3000) radius ${radius} cw }
      furniture counter id=k at (2000,2200) size 1000x500`;
    expect(codes(framed(pair(1000), "at (0,0)"))).toContain(FLOATING);
  });

  it.each(FRAMES)(
    "reads a round wall of three pieces, whose centres are worked out 0.5 mm apart, as one, %s",
    (_, where) => {
      const three = `
      wall id=w exterior thickness 200 { (3000,5700) arc (5338,1650) radius 2700 arc (662,1650) radius 2700 arc (3000,5700) radius 2700 }
      furniture counter id=k at (2400,4920) size 1200x600 rotate 180`;
      expect(codes(framed(three, where))).not.toContain(FLOATING);
      expect(codes(framed(three.replace("4920", "4300"), where))).toContain(FLOATING);
    },
  );

  it("asks before it compares the curves near a piece, and does not judge it when refused", () => {
    const [a, b] = [
      arcFromChord({ x: 0, y: 1000 }, { x: 1000, y: 0 }, 1000, "cw", false)!,
      arcFromChord({ x: 1000, y: 0 }, { x: 2000, y: 1000 }, 1000, "cw", false)!,
    ];
    const segs: WallSegment[] = [a, b].map((arc, index) => ({
      a: arc.a,
      b: arc.b,
      arc,
      index,
      thickness: 100,
      category: "garden",
      wallId: "w",
    }));
    const asked: number[] = [];
    const against = (y: number, yes: boolean) =>
      isAgainstWall({ x: 500, y, w: 1000, h: 400 }, [], 300, segs, 0, (n) => {
        asked.push(n);
        return yes;
      });
    expect([against(100, true), against(100, false)]).toEqual([true, true]);
    expect(asked).toEqual([4, 4]);
    // Nothing near all of the back: nothing to compare.
    expect(against(900, false)).toBe(false);
    expect(asked).toHaveLength(2);
  });

  it("is left where it stands by repair", () => {
    const src = `plan "P" {\n units mm\n${roundBath(`${WC}\n${BASIN}`)}\n}`;
    expect(repair(src).source).toContain("at (1800,3189)");
    expect(JSON.stringify(repair(src))).not.toContain("not against a wall");
  });
});
