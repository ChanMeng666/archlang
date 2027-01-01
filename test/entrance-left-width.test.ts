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
  });
});

group("the front door of a room that is no upright rectangle", () => {
  const cut = (body: string) => `plan "Cut corner" {
    wall exterior thickness 200 { (0,0) (6000,0) (6000,3000) (3000,6000) (0,6000) close }
    room id=a polygon (0,0) (6000,0) (6000,3000) (3000,6000) (0,6000)
    door id=front at (4500,4500) width 1000 swing out
    ${body}
  }`;
  it("measures from the jamb to the piece's own corner, not across the piece's box along the wall", () => {
    // The wall's inside face is x + y = 9000 - 100 sqrt 2. The jambs there stand 500 mm either side of (4500,4500).
    const jamb = { x: 4500 + (500 - 100) / Math.SQRT2, y: 4500 - (500 + 100) / Math.SQRT2 };
    const corner = { x: 4200, y: 4650 };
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
});
