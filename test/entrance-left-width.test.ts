/** A front door that furniture or a stair partly covers: the width left between the jambs and the pieces (RM9.777). */
import { describe as group, expect, it } from "vitest";
import { describe, lint } from "../src/index.js";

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

  it("stops on a plan with a great many pieces at the door instead of running on", () => {
    const many = (n: number) =>
      hall(`for i in 0..${n} { furniture cabinet at (1000 + i % 50 * 40, 3200 + i % 9 * 70) size 30x30 }`);
    expect(() => describe(many(1500))).not.toThrow();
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
