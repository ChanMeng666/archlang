/** A front door that furniture or a stair partly covers: the width left between the jambs and the pieces (RM9.777). */
import { describe as group, expect, it } from "vitest";
import { describe, lint } from "../src/index.js";
import type { RDoor } from "../src/ir.js";
import { lintWithCoverage, lintWork } from "../src/lint.js";
import { doorwayPay, gapsOf, leftAt, MAX_DOORWAY_READS, MAX_HINT_READS } from "../src/analyze/entrance-left.js";

const FRAMES = ["", "rotate 90", "rotate 180", "rotate 270"].flatMap((r) => [r, `${r} mirror x`.trim()]);

/** A 4 x 4 m hall, its 1000 mm front door from x 1500 to 2500 in the bottom wall, whose inside face is at y 3900. */
const hall = (body: string, frame = "", way = "door id=front at (2000,4000) width 1000 swing out") => `plan "Hall" {
  component unit() {
    wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
    room id=a at (0,0) size 4000x4000 label "Hall"
    ${way}
    ${body}
  }
  place unit() as u at (0,0) ${frame}
}`;
const cabinet = (id: string, x0: number, x1: number, y1 = 3900, deep = 400) =>
  `furniture id=${id} cabinet at (${x0},${y1 - deep}) size ${x1 - x0}x${deep}`;

/** What the walk into the hall is read at, whether a body of the walk's own size passes or not. */
const width = (src: string, id = "u.a"): number | undefined => {
  const c = describe(src).circulation!;
  return (
    c.rooms.find((r) => r.roomId === id)?.bottleneckClearWidthMm ??
    c.blocked?.find((r) => r.roomId === id)?.widestWayInMm
  );
};
const narrow = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");

group("a front door partly covered by furniture", () => {
  it.each(FRAMES)("reads the 550 mm a cabinet leaves and warns (%s)", (frame) => {
    const src = hall(cabinet("c", 600, 1950), frame);
    expect(width(src)).toBe(550);
    const [d, ...more] = narrow(src);
    expect(more).toEqual([]);
    expect(d?.message).toContain("550 mm");
    // The door is wide enough: the piece is what to move, and the hint names it.
    expect(d?.hints?.join(" ")).toContain("`u.c`");
    expect(d?.hints?.join(" ")).not.toContain("Widen door");
    // The hint, applied.
    expect(narrow(hall(cabinet("c", 100, 1450), frame))).toEqual([]);
  });

  it.each([0, 37, 50, 64, 99])("reads the same width wherever the door stands on the grid (+%i mm)", (dx) => {
    for (const left of [60, 120, 250, 350, 449, 550, 601, 650, 699]) {
      const way = `door id=front at (${2000 + dx},4000) width 1000 swing out`;
      expect(width(hall(cabinet("c", 600, 2500 + dx - left), "", way))).toBe(left);
      expect(width(hall(cabinet("c", 1500 + dx + left, 3400), "", way))).toBe(left);
    }
  });

  it("does not warn at exactly the minimum, and warns 1 mm under it", () => {
    for (const dx of [0, 37, 50]) {
      const way = `door id=front at (${2000 + dx},4000) width 1000 swing out`;
      const between = (left: number) =>
        hall(`${cabinet("c", 600, 1600 + dx)}\n${cabinet("e", 1600 + dx + left, 3400)}`, "", way);
      expect(width(between(700))).toBe(700);
      expect(narrow(between(700))).toEqual([]);
      expect(width(between(699))).toBe(699);
      expect(narrow(between(699))).toHaveLength(1);
    }
  });

  it.each(FRAMES)("takes the widest of several gaps (%s)", (frame) => {
    const way = "opening id=front at (2000,4000) width 2000";
    // The doorway runs from 1000 to 3000: gaps of 300, 620 and 380 beside and between two pieces.
    const src = hall(`${cabinet("c", 1300, 1700)}\n${cabinet("e", 2320, 2620)}`, frame, way);
    expect(width(src)).toBe(620);
  });

  it("does not warn where only one of two front doors is covered", () => {
    const two = `door id=front at (2000,4000) width 1000 swing out
      door id=side at (4000,1000) width 1000 swing out`;
    expect(width(hall(cabinet("c", 600, 1950), "", two))).toBe(940);
    expect(narrow(hall(cabinet("c", 600, 1950), "", two))).toEqual([]);
  });

  it("leaves a piece that covers none of the doorway, a rug and a garage's car alone", () => {
    expect(width(hall(cabinet("c", 100, 1500)))).toBe(940);
    expect(width(hall("furniture id=c rug at (600,3000) size 1350x900"))).toBe(940);
    const car = (kind: string) => hall(cabinet("c", 600, 1950), "", `door id=front ${kind} at (2000,4000) width 1000`);
    expect(narrow(car("garage"))).toEqual([]);
    expect(narrow(car("sliding"))).toHaveLength(1);
  });

  it("reads the door the same whichever way its wall is written", () => {
    const src = hall(cabinet("c", 600, 1950)).replace(
      "(0,0) (4000,0) (4000,4000) (0,4000) close",
      "(0,4000) (4000,4000) (4000,0) (0,0) close",
    );
    expect(width(src)).toBe(550);
  });

  it("measures round a piece that stands off the wall, and past the whole door", () => {
    // 150 mm behind the whole doorway: somebody turns along the wall. At a slant, the corner is what is near.
    expect(width(hall(cabinet("c", 600, 3400, 3750)))).toBe(150);
    expect(width(hall(cabinet("c", 1550, 2600, 3800)))).toBe(112);
  });

  it("leaves out a piece that stands in the next room", () => {
    const src = `plan "Two rooms" {
      wall exterior thickness 100 { (0,0) (3200,0) (3200,5400) (0,5400) close }
      wall partition thickness 80 { (0,3000) (3200,3000) }
      room id=a at (0,0) size 3200x3000
      room id=b at (0,3000) size 3200x2400
      door id=front at (0,3400) width 900
      BODY
    }`;
    const piece = "furniture wc at (50,1150) size 300x1800";
    expect(width(src.replace("BODY", piece), "b")).toBe(width(src.replace("BODY", ""), "b"));
  });

  it("names what to move: either piece where one is enough, both where it is not", () => {
    const hintOf = (body: string) => narrow(hall(body))[0]!.hints!.join(" ");
    // 100 mm beside `c` and 350 mm between it and the stair: only the stair's going clears 700 mm.
    const stair = "stair id=s at (1950,1000) size 1200x2900 dir up";
    expect(hintOf(`${cabinet("c", 600, 1600)}\n${stair}`)).toContain("Move `u.s` clear of the doorway it closes");
    expect(narrow(hall(cabinet("c", 600, 1600)))).toEqual([]);
    expect(narrow(hall(stair))).toHaveLength(1);
  });

  it("holds in an upper storey's words, a component placed twice, a loop, and with labels that are empty or repeat", () => {
    const body = (label: string) => `${cabinet("c", 600, 1950)} label "${label}"`;
    for (const label of ["", "柜子", "Hall"]) {
      const src = hall(body(label));
      expect(width(src)).toBe(550);
      expect(narrow(src)[0]!.hints![0]).toContain("`u.c`");
    }
    const twice = hall(body("x")).replace(/}\s*$/, "  place unit() as v at (9000,0) rotate 90 }");
    expect([width(twice), width(twice, "v.a")]).toEqual([550, 550]);
    expect(narrow(twice)).toHaveLength(2);
    const looped = hall("for i in 0..2 { furniture cabinet at (600 + i * 300, 3500) size 1050x400 }");
    expect(width(looped)).toBe(550);
    const upper = `plan "Two" {
      level 1 { wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
        room id=a at (0,0) size 4000x4000 label "Hall"
        door id=front at (2000,4000) width 1000 swing out
        stair id=s at (200,200) size 1000x2800 dir up
        ${cabinet("c", 1400, 1950)} }
      level 2 { wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
        room id=b at (0,0) size 4000x4000 label "Landing"
        stair id=s at (200,200) size 1000x2800 dir down }
    }`;
    expect(describe(upper).levels![0]!.circulation!.rooms[0]!.bottleneckClearWidthMm).toBe(550);
    expect(narrow(upper)).toHaveLength(1);
  });

  it("reads one warning where several rooms lie behind the door", () => {
    const more = `wall exterior thickness 200 { (4000,0) (7000,0) (7000,4000) (4000,4000) }
      room id=b at (4000,0) size 3000x4000 label "Back"
      door at (4000,1000) width 900`;
    expect(narrow(hall(`${cabinet("c", 600, 1950)}\n${more}`))).toHaveLength(1);
    expect(narrow(hall(`stair id=s at (1400,1000) size 1200x2900 dir up\n${more}`))).toHaveLength(1);
  });

  it("agrees with a disc walked over a fine raster of the same plan", () => {
    let covered = 0;
    for (const [t, pieces] of random(24).entries()) {
      const body = pieces.map(([x, y, w, h], i) => `furniture id=c${i} cabinet at (${x},${y}) size ${w}x${h}`);
      const want = Math.min(940, widestDisc(pieces));
      if (want < 900) covered++;
      expect(Math.abs(width(hall(body.join("\n")))! - want), `case ${t}: ${JSON.stringify(pieces)}`).toBeLessThan(45);
    }
    expect(covered).toBeGreaterThan(15);
  });

  /** A front door and what stands in its room, as the walk hands them over. */
  const DOOR = {
    kind: "door",
    id: "d",
    at: { x: 2000, y: 4000 },
    width: 1000,
    host: { a: { x: 0, y: 4000 }, b: { x: 4000, y: 4000 }, thickness: 200, wallId: "w", category: "exterior" },
  } as unknown as RDoor;
  const ROOM = { x: 0, y: 0, w: 4000, h: 4000 };

  it("counts every shape it reads, and stops at the count", () => {
    // The reads are counted at the list itself, apart from what the code says it pays.
    const readOf = (n: number) => {
      let reads = 0;
      const raw = Array.from({ length: n }, (_, i) => ({
        rect: { x: 1000 + (i % 50) * 40, y: 3200 + (i % 9) * 70, w: 30, h: 30 },
        piece: i,
      }));
      const shapes = new Proxy(raw, {
        get: (t, k) => {
          if (typeof k === "string" && /^\d+$/.test(k)) reads++;
          return Reflect.get(t, k);
        },
      });
      const work: { doorwayReads?: number } = {};
      const pay = doorwayPay(work);
      const held = leftAt(DOOR, DOOR, ROOM, shapes, pay);
      const gaps = held && gapsOf(held, pay);
      return { reads, paid: work.doorwayReads!, gaps };
    };
    const few = readOf(200);
    expect(few.gaps).toHaveLength(8);
    expect(few.reads).toBeGreaterThan(50_000);
    expect(few.reads).toBeLessThan(1.1 * few.paid);
    const most = readOf(4000);
    expect(most.gaps).toBeNull();
    expect(most.reads).toBeLessThan(1.1 * MAX_DOORWAY_READS);
  });

  it("names no piece in its hint past the count for hints", { timeout: 60_000 }, () => {
    const many = (n: number) =>
      hall(`for i in 0..${n} { furniture cabinet at (1000 + i % 50 * 40, 3200 + i % 9 * 70) size 30x30 }`);
    const few = lintWork(many(40));
    expect(few.doorwayReads).toBeGreaterThan(0);
    expect(few.doorwayHintReads).toBeGreaterThan(0);
    expect(few.doorwayHintReads).toBeLessThan(MAX_HINT_READS / 10);
    const [d, ...more] = narrow(many(1500));
    expect(more).toEqual([]);
    expect(d!.message).toContain("leave 110 mm of the door");
    expect(d!.hints!.join(" ")).not.toContain("cabinet");
  });

  it("counts the reads of every storey together, and says so where they run out", () => {
    const shell = "wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }";
    const crowd = "for i in 0..1400 { furniture cabinet at (1000 + i % 50 * 40, 3200 + i % 9 * 70) size 30x30 }";
    const storey = (n: number) =>
      `level ${n} { ${shell} room id=a${n} at (0,0) size 4000x4000 door id=d${n} at (2000,4000) width 1000 swing out ${crowd} }`;
    const src = `plan "Storeys" { ${[1, 2, 3, 4, 5, 6].map(storey).join("\n")} }`;
    // The first storeys' doorways fit the count, and the last one's does not.
    const levels = describe(src).levels!;
    expect(levels[0]!.circulation!.blocked).toHaveLength(1);
    expect(levels[5]!.circulation).toBeNull();
    const walk = lintWithCoverage(src).coverage!.families.find((f) => f.family === "circulation")!;
    expect(walk.skipped?.map((x) => x.reason)).toContain("plan-budget");
    // The same storeys with a few pieces each are all measured.
    const few = src.replaceAll("0..1400", "0..9");
    for (const l of describe(few).levels!) expect(l.circulation).not.toBeNull();
  }, 60_000);
  it("keeps the walks' count from the hints of a storey below", () => {
    const shell = "wall exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }";
    const storey = (n: number, body: string) =>
      `level ${n} { ${shell} room id=a${n} at (0,0) size 4000x4000 label "Hall ${n}" door id=d${n} at (2000,4000) width 1000 swing out ${body} }`;
    const crowd = "for i in 0..1000 { furniture cabinet at (1000 + i % 50 * 40, 3200 + i % 9 * 70) size 30x30 }";
    const src = `plan "Two" { ${storey(1, crowd)} ${storey(2, cabinet("c", 600, 1950))} }`;
    expect(lintWork(src).doorwayHintReads).toBe(MAX_HINT_READS);
    expect(narrow(src).map((d) => d.message)).toContainEqual(expect.stringContaining('to "Hall 2" squeezes to 550 mm'));
    const walk = lintWithCoverage(src).coverage!.families.find((f) => f.family === "circulation")!;
    expect(walk.skipped?.map((x) => x.reason)).toEqual(["hint-budget"]);
  }, 60_000);
  it("says so where a filled closet could not be read again without what it holds", () => {
    const src = `plan "P" {
      wall exterior thickness 200 { (0,0) (4000,0) (4000,4250) (0,4250) close }
      wall id=part partition thickness 100 { (0,3500) (4000,3500) }
      room id=bed at (0,0) size 4000x3500 label "Bed"
      room id=clo at (0,3500) size 4000x750 label "Closet" uses storage
      door id=front at (2000,0) width 1000 swing out
      door id=dc sliding at (2000,3500) width 1600 wall part
      furniture wardrobe at (100,3550) size 3800x600 in clo
      for i in 0..1500 { furniture cabinet at (1000 + i % 50 * 40, 200 + i % 9 * 70) size 30x30 }
    }`;
    // The walk as the plan stands is measured.
    expect(describe(src).circulation!.blocked!.map((b) => b.roomId)).toContain("bed");
    const walk = lintWithCoverage(src).coverage!.families.find((f) => f.family === "circulation")!;
    expect(walk.skipped?.map((x) => x.reason)).toContain("plan-budget");
  }, 60_000);
  it("gives no gap where the count refuses the rest of them", () => {
    const shapes = [{ rect: { x: 1900, y: 3600, w: 200, h: 300 }, piece: 0 }];
    const held = leftAt(DOOR, DOOR, ROOM, shapes, () => true)!;
    expect(gapsOf(held, () => true)).toHaveLength(2);
    expect(gapsOf(held, () => false)).toBeNull();
    expect(leftAt(DOOR, DOOR, ROOM, shapes, () => false)).toBeNull();
  });
  it("names three pieces and counts the rest", () => {
    const kinds = ["cabinet", "bench", "bookshelf", "wardrobe", "dresser", "sideboard"];
    const src = hall(kinds.map((k, i) => `furniture id=p${i} ${k} at (${1550 + i * 165},3300) size 80x600`).join("\n"));
    const [d] = narrow(src);
    expect(d!.message).toContain('"cabinet", "bench", "bookshelf" and 3 more leave 85 mm');
    expect(d!.hints![0]).toContain("Move `u.p0`, `u.p1`, `u.p2` and 3 more clear");
  });
  it("measures a piece drawn with `polygon` by its outline", () => {
    const poly = (ps: string) => hall(`furniture id=c cabinet polygon ${ps}`);
    expect(width(poly("(600,3300) (1950,3300) (1950,3900) (600,3900)"))).toBe(550);
    // The box of this one covers the door. Its slanted side passes the jamb at (2500,3900).
    const slant = (600 * (2500 - 2400) + 1800 * (3900 - 3300)) / Math.hypot(600, 1800);
    expect(width(poly("(600,3300) (2400,3300) (600,3900)"))).toBe(Math.round(slant));
    expect(width(poly("(300,2000) (3000,2000) (3000,2400) (700,2400) (700,3900) (300,3900)"))).toBe(940);
  });
  it("steps on a mat", () => {
    for (const kind of ["mat", "doormat"])
      expect(width(hall(`furniture ${kind} at (1500,3300) size 1000x600`)), kind).toBe(940);
  });
});

type Box = [x: number, y: number, w: number, h: number];

/** Rows of one to four pieces near the door of `hall`, from a fixed seed. */
function random(n: number): Box[][] {
  let seed = 9777;
  const pick = (a: number, b: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return a + Math.floor((seed / 2147483648) * (b - a + 1));
  };
  return Array.from({ length: n }, () =>
    Array.from({ length: pick(1, 4) }, (): Box => {
      const [w, h, off] = [pick(100, 900), pick(100, 500), pick(0, 2) === 0 ? 0 : pick(0, 450)];
      return [pick(900, 2900), 3900 - off - h, w, h];
    }),
  );
}

/** The widest disc that gets from outside the door of `hall` deep into it: the distance to the nearest wall or
 *  piece over a 20 mm raster, flooded at one radius after another. None of the code under test is used. */
function widestDisc(pieces: readonly Box[]): number {
  const [cell, top, nx, ny] = [20, 1000, 200, 170];
  const walls: Box[] = [
    [-100, 3900, 1600, 200],
    [2500, 3900, 1600, 200],
    [-100, 0, 200, 4000],
    [3900, 0, 200, 4000],
  ];
  const clear = Array.from({ length: nx * ny }, (_, k) => {
    const [x, y] = [((k % nx) + 0.5) * cell, top + (Math.floor(k / nx) + 0.5) * cell];
    return Math.min(
      ...[...walls, ...pieces].map(([a, b, w, h]) =>
        Math.hypot(Math.max(a - x, 0, x - a - w), Math.max(b - y, 0, y - b - h)),
      ),
    );
  });
  const passes = (r: number): boolean => {
    const seen = new Uint8Array(nx * ny);
    const queue: number[] = [];
    const visit = (k: number): void => {
      if (seen[k] || clear[k]! < r) return;
      seen[k] = 1;
      queue.push(k);
    };
    for (let i = 0; i < nx; i++) visit((ny - 1) * nx + i);
    for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
      if (k < nx) return true;
      if (k % nx > 0) visit(k - 1);
      if (k % nx < nx - 1) visit(k + 1);
      visit(k - nx);
      if (k + nx < nx * ny) visit(k + nx);
    }
    return false;
  };
  let [lo, hi] = [0, 520];
  while (hi - lo > 4) {
    const r = (lo + hi) / 2;
    if (passes(r)) lo = r;
    else hi = r;
  }
  return 2 * lo;
}

group("the hints for a front door that is not clear", () => {
  const stair = "stair id=s at (1400,1000) size 1200x2900 dir up";
  const door = (x: number) => `door id=front at (${x},4000) width 1000 swing out`;
  it.each(FRAMES)("clear the warning when followed (%s)", (frame) => {
    const hints = narrow(hall(stair, frame))[0]!.hints!;
    expect(hints).toEqual([
      "Move `u.s` clear of the doorway it closes, so 700 mm of clear width survives.",
      "Or move `u.front` along its wall to where the floor inside it is clear.",
    ]);
    for (const x of [200, 2650]) expect(narrow(hall(stair.replace("(1400", `(${x}`), frame))).toEqual([]);
    for (const x of [700, 3200]) expect(narrow(hall(stair, frame, door(x)))).toEqual([]);
  });

  it("still names a door too narrow itself, once, where the piece beside it would hold a wider one", () => {
    // A 600 mm door clears 540. The cabinet stands off its jamb, so a wider door would meet it.
    const door = "door id=front at (2000,4000) width 600 swing out";
    const src = (c: string) => hall(`furniture id=c cabinet at ${c} size 1100x400`).replace(/door id=front.*/, door);
    const [beside, ...more] = narrow(src("(600,3500)"));
    expect(more).toEqual([]);
    expect(beside?.message).toContain('the bottleneck is the door from outside into "Hall", 540 mm clear');
    expect(beside?.hints?.join(" ")).not.toContain("lets the walk clear");
    const [clear] = narrow(src("(200,1000)"));
    expect(clear?.hints?.join(" ")).toContain("lets the walk clear the 700 mm minimum");
    const width = /`width (\d+)`/.exec(clear!.hints!.join(" "))![1]!;
    // As wide as the hint for a clear door says, and still held.
    expect(narrow(src("(600,3500)").replace("width 600", `width ${width}`))).toHaveLength(1);
    expect(narrow(src("(200,1000)").replace("width 600", `width ${width}`))).toEqual([]);
  });

  it("does not offer a second door, which leaves the front door shut", () => {
    const [d, ...more] = narrow(hall(`${stair}\nopening id=side at (4000,2500) width 900`));
    expect(more).toEqual([]);
    expect(d?.message).toContain('the stair in "Hall" stands across the door from outside');
    expect(d?.hints?.join(" ")).not.toContain("second way in");
  });

  it("is silent under the high end of a flight and under a high landing, which are walked beneath", () => {
    // 4200 mm of run: the door stands at the head, past the first 2 m of the climb.
    const tall = (body: string) => hall(body).replaceAll("4000", "6000");
    const front = "door id=front at (2000,6000) width 1000 swing out";
    const climbs = (at: string) =>
      tall(`stair id=s at (1400,${at}) size 1200x4200 dir up`).replace(/door id=front.*/, front);
    expect(narrow(climbs("1700"))).toHaveLength(1);
    const head = tall("stair id=s at (1400,100) size 1200x4200 dir up").replace(
      /door id=front.*/,
      "door id=front at (2000,0) width 1000 swing out",
    );
    expect(narrow(head)).toEqual([]);
  });
});

group("which door, and which gap of it, a room is walked through", () => {
  const twice = (body: string, frame: string) =>
    hall(body).replace(/}\s*$/, `  place unit() as v at (9000,0) ${frame} }`);

  it.each(FRAMES)("names the cabinet at each of two doors left just as wide (%s)", (frame) => {
    const found = narrow(twice(cabinet("c", 600, 1950), frame));
    expect(found).toHaveLength(2);
    for (const [i, unit] of ["u", "v"].entries()) {
      const hints = found[i]!.hints!.join(" ");
      expect(hints).toContain(`\`${unit}.c\``);
      expect(hints).not.toContain(`\`${unit === "u" ? "v" : "u"}.c\``);
    }
  });

  it.each(FRAMES)("says which stair shuts each of two halls (%s)", (frame) => {
    const src = twice("stair id=s at (1400,1000) size 1200x2900 dir up", frame);
    expect(describe(src).circulation!.blocked).toEqual([
      { roomId: "u.a", widestWayInMm: 0, runs: ["u.s"] },
      { roomId: "v.a", widestWayInMm: 0, runs: ["v.s"] },
    ]);
    const found = narrow(src);
    expect(found).toHaveLength(2);
    for (const [i, unit] of ["u", "v"].entries())
      expect(found[i]!.hints).toEqual([
        `Move \`${unit}.s\` clear of the doorway it closes, so 700 mm of clear width survives.`,
        `Or move \`${unit}.front\` along its wall to where the floor inside it is clear.`,
      ]);
  });

  it("warns of each room behind a shut door, and names that door", () => {
    // Behind each hall a room with a narrower way still, which no doorway from outside holds.
    const src = `plan "P" { component unit() {
      wall exterior thickness 200 { (0,0) (4000,0) (4000,7000) (0,7000) close }
      wall partition thickness 200 { (0,3000) (4000,3000) }
      room id=a at (0,3000) size 4000x4000 label "Hall"
      room id=b at (0,0) size 4000x3000 label "Back"
      opening id=o at (900,3000) width 900
      door id=front at (2000,7000) width 1000 swing out
      stair id=s at (1850,4000) size 1200x2900 dir up
      furniture id=c cabinet at (600,2300) size 1000x500
    } place unit() as u at (0,0) place unit() as v at (9000,0) }`;
    const found = narrow(src);
    expect(found.map((d) => /to "(\w+)"/.exec(d.message)![1])).toEqual(["Hall", "Back", "Hall", "Back"]);
    for (const [i, d] of found.entries()) {
      const unit = i < 2 ? "u" : "v";
      expect(d.hints!.join(" ")).toContain(`\`${unit}.s\``);
      expect(d.hints!.join(" ")).toContain(`\`${unit}.front\``);
    }
  });

  it("names the stair where no move of it was proved to be enough", () => {
    // A door too narrow to leave 700 mm without the stair either.
    const src = hall("stair id=s at (1900,1000) size 1200x2900 dir up").replace(
      "width 1000 swing out",
      "width 600 swing out",
    );
    const [d, ...more] = narrow(src);
    expect(more).toEqual([]);
    expect(d!.hints!.join(" ")).toContain("`u.s`");
    expect(d!.hints!.join(" ")).not.toContain("furniture");
  });

  it("names both where a cabinet shuts one half of the door and a stair the other", () => {
    const shut = (x: number, y = 1000) =>
      hall(`${cabinet("c", x - 1400, x)}\nstair id=s at (${x === 2000 ? 2000 : 2700},${y}) size 1200x2900 dir up`);
    const [d, ...more] = narrow(shut(2000));
    expect(more).toEqual([]);
    expect(d!.message).toContain('"cabinet" and the stair in "Hall" stand across the door from outside');
    expect(d!.hints![0]).toContain("Move `u.c` and `u.s` clear");
    expect(narrow(shut(1500))).toEqual([]);
  });

  // A 4 m doorway. The gap left of the sofa ends at the sideboard: only the one on the right leads anywhere.
  const pocket = (wide: number, frame = "", x = 3300) => `plan "Pocket" {
    component unit() {
      wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
      wall partition thickness 200 { (0,3000) (8000,3000) }
      room id=b at (0,0) size 8000x3000 label "Back"
      room id=a at (0,3000) size 8000x3000 label "Front"
      opening id=inner at (6500,3000) width 900
      door id=d sliding at (4000,6000) width 4000
      furniture id=sofa sofa at (${x},5200) size ${wide}x700
      furniture id=board sideboard at (0,4800) size 3400x400
    }
    place unit() as u at (0,0) ${frame}
  }`;
  it.each(FRAMES)("is not misled by a wide gap into a dead end (%s)", (frame) => {
    expect(width(pocket(2050, frame), "u.b")).toBe(650);
    const [d, ...more] = narrow(pocket(2050, frame));
    expect(more).toEqual([]);
    expect(d!.message).toContain(
      '"sofa" leaves 650 mm of the sliding door from outside into "Front" (one of its two panels) clear',
    );
    expect(d!.hints!.join(" ")).toContain("`u.sofa`");
    // The hint, applied.
    expect(narrow(pocket(2050, frame, 3200))).toEqual([]);
  });
  it("reads the gap that leads on, at the minimum, under it, and where a body does not fit", () => {
    for (const gap of [700, 699, 450, 300]) {
      const src = pocket(2700 - gap);
      expect(width(src, "u.b"), String(gap)).toBe(gap);
      expect(narrow(src)).toHaveLength(gap < 700 ? 1 : 0);
    }
  });
  // The sofa stands 400 mm off the wall, so the floor behind it joins the two gaps.
  const off = (wide: number, frame = "", reversed = false) =>
    pocket(wide, frame)
      .replace(`at (3300,5200) size ${wide}x700`, `at (3300,4800) size ${wide}x700`)
      .replace("size 3400x400", "size 3300x400")
      .replace(
        "(0,0) (8000,0) (8000,6000) (0,6000) close",
        reversed ? "(0,6000) (8000,6000) (8000,0) (0,0) close" : "$&",
      );
  it.each(FRAMES)("pays for the gap it leaves by, where the pieces stand off the wall (%s)", (frame) => {
    // From the sofa's corner at (5800,5500) to the jamb at (6000,5900).
    for (const reversed of [false, true]) expect(width(off(2500, frame, reversed), "u.b")).toBe(447);
    const [d, ...more] = narrow(off(2500, frame));
    expect(more).toEqual([]);
    expect(d!.message).toContain(
      '"sofa" leaves 447 mm of the sliding door from outside into "Front" (one of its two panels) clear',
    );
    expect(d!.hints!.join(" ")).toContain("`u.sofa`");
    expect(narrow(off(2100, frame))).toEqual([]);
  });
  it("reads each gap of such a doorway by its own corner", () => {
    for (const edge of [5600, 5700, 5900, 6000])
      expect(width(off(edge - 3300), "u.b"), String(edge)).toBe(Math.round(Math.hypot(6000 - edge, 400)));
  });
  // Two pieces inside the wall's face, and four shelves that reach into the thickness of the wall or through it.
  const WALLS = [120, 200, 300, 350];
  const TWO = (t: number) => [3325, 4375].map((x, i) => [x, 5600 - t / 2, i ? 200 : 400, 400] as const);
  const FOUR = (t: number, into: number, out: number) =>
    ([2050, 3325, 4375, 5850] as const).map(
      (x, i) => [x, 6000 - t / 2 - into, i === 1 ? 400 : 200, t / 2 + into + out] as const,
    );
  const wide = (t: number, pieces: ReadonlyArray<readonly [number, number, number, number]>, frame = "") =>
    `plan "P" { component unit() {
      wall exterior thickness ${t} { (0,0) (8000,0) (8000,6000) (0,6000) close }
      room id=a at (0,0) size 8000x6000
      opening id=front at (4050,6000) width 4000
      ${pieces.map(([x, y, w, h]) => `furniture shelf at (${x},${y}) size ${w}x${h}`).join("\n")}
    } place unit() as u at (0,0) ${frame} }`;
  it.each(FRAMES)("starts past a wide gap that leads on, whatever the wall's thickness (%s)", (frame) => {
    for (const t of WALLS) {
      const two = wide(t, TWO(t), frame);
      // From the jamb at 6050 to the second piece, which ends at 4575.
      expect(width(two), String(t)).toBe(1475);
      expect(narrow(two)).toEqual([]);
      for (const out of [0, t / 2, t / 2 + 60]) {
        const four = wide(t, FOUR(t, 50, out), frame);
        // From 4575 to the last shelf, at 5850.
        expect(width(four), `${t} ${out}`).toBe(1275);
        expect(narrow(four)).toEqual([]);
      }
    }
  });
  it("does so in a slanted wall", () => {
    // The same plans turned by a 3-4-5 triangle.
    const p = (x: number, y: number) => `(${(x * 4 - y * 3) / 5 + 5000},${(x * 3 + y * 4) / 5})`;
    const quad = ([x, y, w, h]: readonly [number, number, number, number]) =>
      [p(x, y), p(x + w, y), p(x + w, y + h), p(x, y + h)].join(" ");
    const turned = (t: number, pieces: ReadonlyArray<readonly [number, number, number, number]>) => `plan "P" {
      wall exterior thickness ${t} { ${quad([0, 0, 8000, 6000])} close }
      room id=a polygon ${quad([0, 0, 8000, 6000])}
      opening id=front at ${p(4050, 6000)} width 4000
      ${pieces.map((x) => `furniture shelf polygon ${quad(x)}`).join("\n")}
    }`;
    for (const t of WALLS) {
      expect(width(turned(t, TWO(t)), "a"), String(t)).toBe(1475);
      for (const out of [0, t / 2, t / 2 + 60])
        expect(width(turned(t, FOUR(t, 50, out)), "a"), `${t} ${out}`).toBe(1275);
    }
  });
  it("takes the widest gap where each of them leads on", () => {
    // The opening behind is wider than either gap, so it is the left one, 1300 mm, that is read.
    const wide = pocket(2050).replace("at (6500,3000) width 900", "at (5000,3000) width 3000");
    const open = wide.replace(/furniture id=board.*/, "");
    expect(width(open, "u.b")).toBe(1300);
    expect(width(wide, "u.b")).toBe(650);
    expect(narrow(open)).toEqual([]);
  });
});

group("the front door of a room that is no upright rectangle", () => {
  const cut = (body: string) => `plan "Cut corner" {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (3000,6000) (0,6000) close }
    room id=a polygon (0,0) (6000,0) (6000,3000) (3000,6000) (0,6000)
    door id=front at (4500,4500) width 1000 swing out
    ${body}
  }`;
  it("measures from the jamb to the piece itself, not across its box along the wall", () => {
    // The wall's inside face is x + y = 9000 - 100 sqrt 2. The jambs there stand 500 mm either side of (4500,4500).
    const jamb = { x: 4500 + (500 - 100) / Math.SQRT2, y: 4500 - (500 + 100) / Math.SQRT2 };
    // The cabinet runs to x 4200, from y 4150 to 4650: its near corner is the upper one. Along the wall its box
    // covers the door to 818 mm short of that jamb.
    const corner = { x: 4200, y: 4150 };
    const left = Math.round(Math.hypot(jamb.x - corner.x, jamb.y - corner.y));
    const src = cut("furniture id=c cabinet at (3400,4150) size 800x500");
    expect(left).toBeLessThan(900);
    expect(width(src, "a")).toBe(left);
  });
  it("reads a polygon room as the rectangle it equals", () => {
    const src = hall(cabinet("c", 600, 1950)).replace(
      "at (0,0) size 4000x4000",
      "polygon (0,0) (4000,0) (4000,4000) (2000,4000) (0,4000)",
    );
    expect(width(src)).toBe(550);
    expect(narrow(src)).toHaveLength(1);
  });
});

group("a stair across the front door", () => {
  const sealed = "stair id=s at (1400,1000) size 1200x2900 dir up";
  it.each(FRAMES)("says the stair closes the way in (%s)", (frame) => {
    const src = hall(sealed, frame);
    expect(describe(src).circulation).toMatchObject({ rooms: [], blocked: [{ roomId: "u.a", widestWayInMm: 0 }] });
    const [d, ...more] = narrow(src);
    expect(more).toEqual([]);
    expect(d?.message).toContain("stair");
    expect(d?.hints?.join(" ")).toContain("`u.s`");
    expect(d?.hints?.join(" ")).not.toContain("furniture");
    // The hint, applied.
    expect(narrow(hall(sealed.replace("(1400,1000)", "(2700,1000)"), frame))).toEqual([]);
  });
  it("measures what a flight beside the door leaves of it", () => {
    const src = hall("stair id=s at (1950,1000) size 1200x2900 dir up");
    expect(width(src)).toBe(450);
    expect(narrow(src)[0]?.hints?.join(" ")).toContain("`u.s`");
  });
});

group("a stair landing over the front door", () => {
  const shell = "wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }";
  // Ten risers to the landing, which covers the door, and six more.
  const stair = (y = 4900, dir = "up") => `stair id=s dir ${dir} width 1000 {
    flight at (3000,${y - 2900}) size 1000x2900 risers 10
    landing at (3000,${y}) size 2000x1000
    flight at (4000,${y - 1900}) size 1000x1900 risers 6 }`;
  const ground = (height: number, y?: number) => `level 1 height ${height} { ${shell}
    room id=a at (0,0) size 8000x6000 label "Hall"
    door id=front at (4000,6000) width 1000 swing out
    ${stair(y)} }`;
  const blocked = (src: string) => describe(src).levels![0]!.circulation!.blocked;

  it("shuts the door under 2 m, at the height the stair really climbs", () => {
    // 2720 mm in 16 risers of 170: the landing stands at 1700. At 3200 mm it stands at 2000, which is walked under.
    for (const height of [2720, 3199]) {
      const src = `plan "L" { ${ground(height)} }`;
      expect(blocked(src)).toEqual([{ roomId: "a", widestWayInMm: 0, runs: ["s"] }]);
      expect(narrow(src)[0]!.message).toContain('the stair in "Hall" stands across the door from outside');
    }
    expect(blocked(`plan "L" { ${ground(3200)} }`)).toBeUndefined();
    expect(narrow(`plan "L" { ${ground(3200)} }`)).toEqual([]);
    // The hint, applied.
    expect(narrow(`plan "L" { ${ground(2720, 3900)} }`)).toEqual([]);
  });

  it("counts every storey the stair climbs past", () => {
    const floor = (level: number, body: string) =>
      `level ${level} height 2720 { ${shell} room id=r${level} at (0,0) size 8000x6000 label "R${level}" ${body} }`;
    const down = stair(4900, "down");
    expect(blocked(`plan "L" { ${ground(2720)} ${floor(2, down)} }`)).toHaveLength(1);
    // Past storey 2 to storey 3 it climbs 5440 mm, and the landing stands at 3400.
    expect(blocked(`plan "L" { ${ground(2720)} ${floor(2, "")} ${floor(3, down)} }`)).toBeUndefined();
  });
});

group("a walled court whose only gate opens onto water", () => {
  const court = (body: string, frame = "") => `plan "Court" {
    component unit() {
      wall exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
      room id=a at (0,0) size 4000x3000
      door id=d at (2000,3000) width 1000 swing out
      wall exterior thickness 200 { (0,3000) (0,6000) (4000,6000) (4000,3000) }
      opening id=g at (2000,6000) width 1000
      ${body}
    }
    place unit() as u at (0,0) ${frame}
  }`;
  const pond = "outdoor water at (0,6100) size 4000x1500";
  const read = (src: string) => {
    const d = describe(src, { facts: ["egress"] });
    return { way: d.access.rooms[0]!.reachable, out: d.egress!.rooms[0]!.hops !== null };
  };
  it.each(FRAMES)("has no way in and no way out (%s)", (frame) => {
    expect(read(court(pond, frame))).toEqual({ way: false, out: false });
    const dry = [
      "",
      `${pond}\noutdoor deck at (1400,6100) size 1200x1500`,
      `${pond}\nopening id=g2 at (4000,4500) width 1000`,
    ];
    for (const body of dry) expect(read(court(body, frame))).toEqual({ way: true, out: true });
  });

  const far = "outdoor paving at (-3000,8000) size 12000x2000";
  it.each(FRAMES)("agrees where the plan draws a street, whatever lies in the court (%s)", (frame) => {
    for (const inside of ["", "outdoor lawn at (0,3100) size 4000x2800", "outdoor paving at (0,3100) size 4000x2800"]) {
      expect(read(court(`${inside}\n${pond}\n${far}`, frame)), inside).toEqual({ way: false, out: false });
      const bridge = "outdoor deck at (1400,6100) size 1200x1900";
      expect(read(court(`${inside}\n${pond}\n${far}\n${bridge}`, frame)), inside).toEqual({ way: true, out: true });
    }
  });

  it("says so, and its hints open the court, with a street and without", () => {
    const street = `outdoor lawn at (0,3100) size 4000x2800\n${far}`;
    const paved = `outdoor paving at (0,3100) size 4000x2800`;
    for (const body of [pond, `${pond}\n${street}`, `${pond}\n${far}`, `${pond}\n${paved}`]) {
      expect(read(court(body))).toEqual({ way: false, out: false });
      const hint = lint(court(body))
        .find((d) => d.code === "W_NO_ENTRANCE")!
        .hints!.join(" ");
      expect(hint).toContain("where no water lies past it, or lay a `deck` across the water at the gate there is");
      const ways = [
        "outdoor deck at (1400,6100) size 1200x1900",
        "door id=g2 at (0,4500) width 900",
        "opening id=g2 at (4000,5000) width 1000",
      ];
      for (const way of ways) {
        const src = court(`${body}\n${way}`);
        expect(read(src), way).toEqual({ way: true, out: true });
        expect(lint(src).map((d) => d.code)).not.toContain("W_NO_ENTRANCE");
      }
    }
  });
});
