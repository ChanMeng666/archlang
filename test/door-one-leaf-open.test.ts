/**
 * How wide a door is when furniture stands before part of it (card RM9.519): a `door … double` is a
 * way through while either leaf is clear, and an unequal pair reads the leaf that is left.
 */
import { describe as suite, expect, it } from "vitest";
import { describe as describePlan, lint } from "../src/index.js";

type P = [number, number];
type Frame = { name: string; map: (p: P) => P };
const W = 10000;
const FRAMES: Frame[] = [
  { name: "as drawn", map: ([x, y]) => [x, y] },
  { name: "turned 90 degrees", map: ([x, y]) => [8000 - y, x] },
  { name: "turned 180 degrees", map: ([x, y]) => [W - x, 8000 - y] },
  { name: "mirrored", map: ([x, y]) => [W - x, y] },
];

const box = (f: Frame, x: number, y: number, w: number, h: number): string => {
  const [a, b] = [f.map([x, y]), f.map([x + w, y + h])];
  return `at (${Math.min(a[0], b[0])},${Math.min(a[1], b[1])}) size ${Math.abs(a[0] - b[0])}x${Math.abs(a[1] - b[1])}`;
};
const pts = (f: Frame, ...ps: P[]): string => ps.map((p) => `(${f.map(p).join(",")})`).join(" ");
const shelf = (f: Frame, x: number, y: number, w: number, h: number): string =>
  `furniture bookshelf ${box(f, x, y, w, h)}`;

/** A door of one or two leaves over [x0, x0 + widths] of the wall at `y`; a pair hangs on its outer jambs. */
const door = (f: Frame, id: string, wall: string, y: number, x0: number, widths: number[], kind = "double"): string => {
  const total = widths.reduce((a, b) => a + b, 0);
  if (widths.length === 1) return `door ${kind} id=${id} at ${pts(f, [x0 + total / 2, y])} width ${total} wall ${wall}`;
  return `door id=${id} at ${pts(f, [x0 + widths[0]! / 2, y])} width ${widths[0]} wall ${wall} hinge left
  door id=${id}2 at ${pts(f, [x0 + widths[0]! + widths[1]! / 2, y])} width ${widths[1]} wall ${wall} hinge right`;
};
const plan = (f: Frame, front: string, inner: string, extra = ""): string => `plan "P" {
  units mm
  wall id=shell exterior thickness 200 { ${pts(f, [0, 0], [W, 0], [W, 8000], [0, 8000])} close }
  wall id=mid partition thickness 100 { ${pts(f, [0, 4000], [W, 4000])} }
  room id=hall ${box(f, 0, 0, W, 4000)} label "Hall" uses hall
  room id=back ${box(f, 0, 4000, W, 4000)} label "Living" uses living
  ${front}
  ${inner}
  ${extra}
}`;
/** `src` with both rooms written as polygons of the same corners. */
const asPolygons = (f: Frame, src: string): string =>
  src
    .replace(box(f, 0, 0, W, 4000), `polygon ${pts(f, [0, 0], [W, 0], [W, 4000], [0, 4000])}`)
    .replace(box(f, 0, 4000, W, 4000), `polygon ${pts(f, [0, 4000], [W, 4000], [W, 8000], [0, 8000])}`);
const FRONT = (f: Frame) => door(f, "f", "shell", 0, 4000, [2000]);
const widthOf = (src: string, room: string): number | undefined => {
  expect(lint(src).filter((d) => d.severity === "error")).toEqual([]);
  return describePlan(src).circulation?.rooms.find((r) => r.roomId === room)?.bottleneckClearWidthMm;
};
const narrow = (src: string) => lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");

for (const f of FRAMES)
  suite(`a door part-blocked by furniture, ${f.name}`, () => {
    const inner = door(f, "n", "mid", 4000, 2000, [2000]);

    it("a double door between rooms is walked through the leaf that is clear", () => {
      // The shelf hides one leaf and the whole of the middle.
      for (const x of [1700, 2700]) {
        const src = plan(f, FRONT(f), inner, shelf(f, x, 3350, 1600, 600));
        expect(widthOf(src, "back")).toBe(940);
        expect(narrow(src)).toEqual([]);
      }
      const sealed = plan(f, FRONT(f), inner, shelf(f, 1500, 3350, 3000, 600));
      expect(widthOf(sealed, "back")).toBeUndefined();
      expect(narrow(sealed)).toHaveLength(1);
    });

    it("a double front door into a polygon room is entered by the leaf that is clear", () => {
      const poly = `polygon ${pts(f, [0, 0], [W, 0], [W, 4000], [0, 4000])}`;
      const at = (x: number, w: number) =>
        plan(f, FRONT(f), inner, shelf(f, x, 150, w, 1500)).replace(
          `room id=hall ${box(f, 0, 0, W, 4000)}`,
          `room id=hall ${poly}`,
        );
      // The shelf leaves 700 mm of the doorway and stands 50 mm inside the wall's face.
      for (const x of [3700, 4700]) expect(widthOf(at(x, 1600), "hall")).toBe(Math.round(Math.hypot(700, 50)));
      // Covered jamb to jamb: the floor just past a jamb is no way through it, however little the shelf overhangs.
      for (const over of [100, 500])
        expect(widthOf(at(4000 - over, 2000 + 2 * over), "hall"), `${over}`).toBeUndefined();
    });

    it("a glazed sliding door opens one panel at a time, so its middle still decides", () => {
      const glazed = door(f, "n", "mid", 4000, 2000, [2000], "glazed_sliding");
      expect(widthOf(plan(f, FRONT(f), glazed, shelf(f, 1700, 3350, 1600, 600)), "back")).toBeUndefined();
    });

    it("an unequal pair between rooms reads the leaf furniture leaves", () => {
      for (const widths of [
        [1000, 700],
        [700, 1000],
      ]) {
        const pair = door(f, "n", "mid", 4000, 2000, widths);
        const at = (extra: string) => plan(f, FRONT(f), pair, extra);
        expect(widthOf(at(""), "back")).toBe(940);
        // Before the narrower leaf: the wider one is left. Before the wider: the narrower, 700 - 60.
        const [overWide, overNarrow] =
          widths[0] === 1000
            ? [shelf(f, 1700, 3350, 1300, 600), shelf(f, 3000, 3350, 900, 600)]
            : [shelf(f, 2700, 3350, 1300, 600), shelf(f, 1800, 3350, 900, 600)];
        expect(widthOf(at(overNarrow), "back"), String(widths)).toBe(940);
        expect(widthOf(at(overWide), "back"), String(widths)).toBe(640);
        expect(narrow(at(overNarrow))).toEqual([]);
        const [d, ...rest] = narrow(at(overWide));
        expect(rest).toEqual([]);
        expect(d!.message).toContain("640 mm");
        // The edge itself is the doorway's, furniture or none.
        expect(describePlan(at(overWide)).access.edges.find((e) => e.doorId === "n")!.estimatedClearWidth).toBe(940);
      }
    });

    it("the warning names the pair whose narrower leaf is the one left, once (RM9.541)", () => {
      const behind = `wall id=far partition thickness 100 { ${pts(f, [0, 6000], [W, 6000])} }
  room id=den ${box(f, 0, 6000, W, 2000)} label "Den" uses office
  door id=b at ${pts(f, [7000, 6000])} width 900 wall far`;
      const rooms = (src: string): string => src.replace(box(f, 0, 4000, W, 4000), box(f, 0, 4000, W, 2000));
      for (const widths of [
        [1000, 700],
        [700, 1000],
      ]) {
        const pair = door(f, "n", "mid", 4000, 2000, widths);
        const overWide = widths[0] === 1000 ? shelf(f, 1700, 3350, 1300, 600) : shelf(f, 2700, 3350, 1300, 600);
        const src = rooms(plan(f, FRONT(f), pair, `${overWide}\n  ${behind}`));
        expect(widthOf(src, "den"), String(widths)).toBe(640);
        // The room behind reads the same leaf: one warning names the door, and none repeats it.
        const [d, ...rest] = narrow(src);
        expect(rest).toEqual([]);
        expect(d!.message).toContain(
          'the bottleneck is the double door between "Hall" and "Living" (one of its two leaves), 640 mm clear',
        );
        expect(d!.hints![0]).toContain("Write the double door `n` and `n2` make as one `door ... double`");
        // Written as the hint says, the walk clears.
        const [, width, x, y] = /`width (\d+)` at \((-?\d+),(-?\d+)\)/.exec(d!.hints![0]!)!;
        const one = `door double id=n at (${x},${y}) width ${width} wall mid`;
        expect(narrow(rooms(plan(f, FRONT(f), one, `${overWide}\n  ${behind}`)))).toEqual([]);
        // Nothing before the pair: a narrow door behind it is named, never the pair.
        const slim = rooms(plan(f, FRONT(f), pair, behind.replace("width 900", "width 700")));
        const [own, ...others] = narrow(slim);
        expect(others).toEqual([]);
        expect(own!.message).toContain('the bottleneck is the door between "Living" and "Den", 640 mm clear');
        expect(own!.hints!.join(" ")).not.toContain("`n2`");
      }
    });

    it("an unequal front pair reads the leaf furniture leaves", () => {
      const pair = door(f, "f", "shell", 0, 4000, [1000, 700]);
      for (const hall of [(src: string) => src, (src: string) => asPolygons(f, src)]) {
        const at = (extra: string) => hall(plan(f, pair, inner, extra));
        expect(widthOf(at(""), "hall")).toBe(940);
        // 0, 300 and 500 mm of the wider leaf left: each less than the narrower one's 640.
        for (const w of [1300, 1000, 800]) expect(widthOf(at(shelf(f, 3700, 150, w, 600)), "hall"), `${w}`).toBe(640);
        expect(widthOf(at(shelf(f, 5000, 150, 900, 600)), "hall")).toBe(940);
      }
    });

    it("an unequal pair whose wider leaf is part covered reads the narrower where that is the wider way", () => {
      const pair = door(f, "n", "mid", 4000, 2000, [1000, 700]);
      for (const polygons of [false, true]) {
        const at = (w: number): string => {
          const src = plan(f, FRONT(f), pair, shelf(f, 1700, 3350, w, 600));
          return polygons ? asPolygons(f, src) : src;
        };
        for (const w of [1000, 800]) expect(widthOf(at(w), "back"), `${polygons} ${w}`).toBe(640);
        // 800 mm of the wider leaf left is more than the narrower one's 640.
        expect(widthOf(at(500), "back"), `${polygons}`).toBe(940);
      }
    });

    it("a double door between two polygon rooms, covered jamb to jamb, is sealed", () => {
      const src = asPolygons(f, plan(f, FRONT(f), inner, shelf(f, 1900, 3350, 2200, 600)));
      expect(widthOf(src, "back")).toBeUndefined();
      expect(narrow(src)).toHaveLength(1);
    });

    it("`W_ROOM_NO_CLEAR_PATH` enters a double door by the leaf the walk does", () => {
      const src = (x: number, w: number): string => `plan "One" {
  units mm
  wall id=shell exterior thickness 200 { ${pts(f, [0, 0], [W, 0], [W, 4000], [0, 4000])} close }
  room id=hall polygon ${pts(f, [0, 0], [W, 0], [W, 4000], [0, 4000])} label "Hall" uses hall
  ${FRONT(f)}
  ${shelf(f, x, 50, w, 600)}
}`;
      const sealed = (s: string) => lint(s).filter((d) => d.code === "W_ROOM_NO_CLEAR_PATH");
      // The shelf runs to 5400, inside the wall's face, and the doorway to 6000.
      expect(widthOf(src(3700, 1700), "hall")).toBe(600);
      expect(sealed(src(3700, 1700))).toEqual([]);
      expect(widthOf(src(3500, 3000), "hall")).toBeUndefined();
      expect(sealed(src(3500, 3000))).toHaveLength(1);
      // A narrow double, covered jamb to jamb: a leaf's middle is near the floor past the jamb.
      for (const w of [1000, 1200]) {
        const one = src(5000 - w / 2, w).replace(FRONT(f), door(f, "f", "shell", 0, 5000 - w / 2, [w]));
        expect(widthOf(one, "hall"), `${w}`).toBeUndefined();
        expect(sealed(one), `${w}`).toHaveLength(1);
      }
    });
  });

suite("a plan too large for the grid to tell", () => {
  it("reads an unequal pair as its wider leaf", () => {
    // 25,600 m²: a cell is wider than a body's radius, so no two standing places are near each other.
    const src = `plan "Big" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (160000,0) (160000,160000) (0,160000) close }
  wall id=mid partition thickness 100 { (0,80000) (160000,80000) }
  room id=hall at (0,0) size 160000x80000 label "Hall" uses hall
  room id=back at (0,80000) size 160000x80000 label "Living" uses living
  FRONT
  door id=n at (80500,80000) width 1000 wall mid hinge left
  door id=n2 at (81350,80000) width 700 wall mid hinge right
}`;
    const inner = src.replace("FRONT", "door double id=f at (80000,0) width 2000 wall shell");
    const front = src.replace(
      "FRONT",
      "door id=f at (80500,0) width 1000 wall shell hinge left\n  door id=f2 at (81350,0) width 700 wall shell hinge right",
    );
    expect(widthOf(inner, "back")).toBe(940);
    expect(narrow(inner)).toEqual([]);
    expect(widthOf(front, "hall")).toBe(940);
  });
});

suite("off the axes", () => {
  it("a slanted wall's double door and unequal pair read as a straight wall's do", () => {
    // `mid` runs 3-4-5 from (0,1000); a door centre s along it is at (0.8 s, 1000 + 0.6 s).
    const on = (s: number): string => `(${0.8 * s},${1000 + 0.6 * s})`;
    const src = (doors: string, extra = ""): string => `plan "Slant" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,10000) (0,10000) close }
  wall id=mid partition thickness 100 { (0,1000) (8000,7000) (12000,7000) }
  room id=hall polygon (0,0) (12000,0) (12000,7000) (8000,7000) (0,1000) label "Hall" uses hall
  room id=back polygon (0,1000) (8000,7000) (12000,7000) (12000,10000) (0,10000) label "Living" uses living
  door id=f at (10000,0) width 1000 wall shell
  ${doors}
  ${extra}
}`;
    // Pieces stepped along the wall, before the wider leaf and the middle.
    const dbl = `door double id=n at ${on(5000)} width 2000 wall mid`;
    const pair = `door id=n at ${on(4500)} width 1000 wall mid hinge left
  door id=n2 at ${on(5350)} width 700 wall mid hinge right`;
    const cover = `furniture bookshelf at (2900,2200) size 300x850
  furniture bookshelf at (3200,2500) size 500x800
  furniture bookshelf at (3700,2900) size 400x750`;
    expect(widthOf(src(dbl), "back")).toBe(940);
    expect(widthOf(src(dbl, cover), "back")).toBe(940);
    expect(widthOf(src(pair), "back")).toBe(940);
    expect(widthOf(src(pair, cover), "back")).toBe(640);
  });

  it("a curved wall's double door is walked through the leaf that is clear", () => {
    // The arc's crown is (4000,2000), the door's middle. A pair stands on straight runs only.
    const src = (extra = ""): string => `plan "Bow" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,9000) (0,9000) close }
  wall id=bow partition thickness 100 { (0,4000) arc (8000,4000) radius 5000 cw }
  room id=hall polygon (0,0) (8000,0) (8000,4000) arc (0,4000) radius 5000 ccw label "Hall" uses hall
  room id=back polygon (0,4000) arc (8000,4000) radius 5000 cw (8000,9000) (0,9000) label "Shop"
  opening id=f at (1500,0) width 1000 wall shell
  door double id=n at (4000,2000) width 2000 wall bow
  ${extra}
}`;
    expect(widthOf(src(), "back")).toBe(940);
    for (const x of [2700, 3700])
      expect(widthOf(src(`furniture bookshelf at (${x},1300) size 1600x600`), "back")).toBe(940);
    expect(widthOf(src("furniture bookshelf at (2500,1300) size 3000x800"), "back")).toBeUndefined();
  });
});

suite("naming an unequal pair read at its narrower leaf (RM9.541)", () => {
  const house = (rooms: string, doors: string): string => `plan "P" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,12000) (0,12000) close }
  wall id=mid partition thickness 100 { (0,4000) (10000,4000) }
  room id=hall at (0,0) size 10000x4000 label "Hall" uses hall
  ${rooms}
  ${doors}
}`;
  const PAIR = (id: string, x: number, y: number, wall: string): string =>
    `door id=${id} at (${x},${y}) width 1000 wall ${wall} hinge left
  door id=${id}2 at (${x + 850},${y}) width 700 wall ${wall} hinge right`;
  const SHELF = (x: number, y: number): string => `furniture bookshelf at (${x},${y}) size 1300x600`;
  const FRONT = "door double id=f at (5000,0) width 2000 wall shell";
  const STACK = `wall id=mid2 partition thickness 100 { (0,8000) (10000,8000) }
  room id=back at (0,4000) size 10000x4000 label "Living" uses living
  room id=bed at (0,8000) size 10000x4000 label "Bed" uses bedroom`;

  it("is not offered for a pair no furniture stands before", () => {
    // The front pair is the one a shelf leaves a leaf of. The pair behind it is as wide as it was
    // drawn: it is not named, and the room behind it is not warned of a second time.
    const src = house(
      'room id=back at (0,4000) size 10000x8000 label "Living" uses living',
      `${PAIR("f", 7500, 0, "shell")}\n  ${PAIR("n", 2500, 4000, "mid")}\n  ${SHELF(6700, 150)}`,
    );
    const [d, ...rest] = narrow(src);
    expect(rest).toEqual([]);
    expect(d!.message).toContain(
      'the bottleneck is the double door from outside into "Hall" (one of its two leaves), 640 mm clear',
    );
    expect(d!.hints!.join(" ")).not.toContain("`n`");
  });

  it("is told from a second route through it: no route line repeats the warning", () => {
    const src = house(
      `wall id=split partition thickness 100 { (5000,4000) (5000,12000) }
  room id=bath at (0,4000) size 5000x8000 label "Bath" uses bath
  room id=bed at (5000,4000) size 5000x8000 label "Bedroom" uses bedroom`,
      `${FRONT}\n  ${PAIR("n", 2500, 4000, "mid")}\n  door id=b at (7500,4000) width 900 wall mid\n  ${SHELF(1700, 3350)}`,
    );
    expect(describePlan(src).circulation!.routes.map((r) => r.bottleneckClearWidthMm)).toEqual([640]);
    const [d, ...rest] = narrow(src);
    expect(rest).toEqual([]);
    expect(d!.message).toContain('the bottleneck is the double door between "Hall" and "Bath" (one of its two leaves)');
  });

  it("is named with a narrower door behind it, which alone would not clear the walk", () => {
    const src = house(
      STACK,
      `${FRONT}\n  ${PAIR("n", 2500, 4000, "mid")}\n  door id=b at (5000,8000) width 660 wall mid2\n  ${SHELF(1700, 3350)}`,
    );
    const bed = narrow(src).find((d) => d.message.includes('"Bed"'))!;
    expect(bed.message).toContain("600 mm");
    expect(bed.message).toContain('the double door between "Hall" and "Living" (one of its two leaves) (640 mm clear)');
    expect(bed.message).toContain('the door between "Living" and "Bed"');
  });
});
