/**
 * W_ROOM_UNREACHABLE names a door that joins its room to nothing: a door in a wall that is not
 * `exterior`, with no floor behind it. Typical case: a store beside a balcony whose wall to the
 * balcony is written as a partition. The room HAS a door, so the generic hint ("add a door")
 * alone misleads; the extra hint names the door and its wall.
 */

import { describe, expect, it } from "vitest";
import { lint } from "../src/index.js";

const GENERIC =
  "Add a door or cased `opening` linking it (directly or through a hall) to a space that reaches the entrance.";

const store = (category: string): string => `plan "Store off a balcony" {
  units mm
  room id=liv at (0, 0) size 5000x4000 label "Living" uses living
  room id=st at (5000, 4000) size 1000x1200 label "Store" uses storage
  wall id=ext exterior thickness 200 { (0, 0) (5000, 0) (5000, 4000) (0, 4000) close }
  wall id=sw ${category} thickness 80 { (5000, 4000) (6000, 4000) (6000, 5200) (5000, 5200) (5000, 4000) }
  door id=front at (2500, 0) width 900 wall ext
  door id=out at (2500, 4000) width 900 wall ext swing into liv
  outdoor id=b balcony at (0, 4000) size 5000x1200 label "Balcony"
  door id=hatch at (5000, 4600) width 700 wall sw swing into st
}
`;

describe("W_ROOM_UNREACHABLE: a door that opens onto no room", () => {
  it("names the door and its non-exterior wall in the first hint", () => {
    const ds = lint(store("partition")).filter((d) => d.code === "W_ROOM_UNREACHABLE");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints).toEqual([
      'Its door "hatch" in wall "sw" opens onto no room: there is no floor behind it, and the wall is `partition`, not `exterior`, so it joins nothing. If it leads outside (onto a balcony, a deck or the ground), make that wall `exterior`; otherwise draw the room it opens into.',
      "Add a door or cased `opening` linking it (directly or through a hall) to a space that reaches the entrance.",
    ]);
  });

  it("the wall written as exterior reaches the store, and nothing is reported", () => {
    expect(lint(store("exterior")).filter((d) => d.code === "W_ROOM_UNREACHABLE")).toEqual([]);
  });

  it("a room with no dead-end door keeps the one generic hint", () => {
    const src = `plan "Sealed pocket" {
  units mm
  wall id=ext exterior thickness 200 { (0, 0) (8000, 0) (8000, 4000) (0, 4000) close }
  wall id=p partition thickness 100 { (5000, 0) (5000, 4000) }
  wall id=q partition thickness 100 { (5000, 2000) (8000, 2000) }
  room id=a at (0, 0) size 5000x4000 label "Hall" uses hall
  room id=b at (5000, 0) size 3000x2000 label "Store" uses storage
  room id=c at (5000, 2000) size 3000x2000 label "Box" uses storage
  door id=front at (2500, 0) width 900 wall ext
  door id=bc at (6500, 2000) width 800 wall q
}
`;
    const ds = lint(src).filter((d) => d.code === "W_ROOM_UNREACHABLE");
    expect(ds.length).toBeGreaterThan(0);
    for (const d of ds) expect(d.hints).toEqual([GENERIC]);
  });

  it("names each dead end, in access-graph order: doors, then openings", () => {
    const src = store("partition").replace(
      "  door id=hatch",
      "  opening id=zz at (6000, 4600) width 700 wall sw\n  door id=hatch",
    );
    const ds = lint(src).filter((d) => d.code === "W_ROOM_UNREACHABLE");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints).toEqual([
      'Its door "hatch" in wall "sw" opens onto no room: there is no floor behind it, and the wall is `partition`, not `exterior`, so it joins nothing. If it leads outside (onto a balcony, a deck or the ground), make that wall `exterior`; otherwise draw the room it opens into.',
      'Its opening "zz" in wall "sw" opens onto no room: there is no floor behind it, and the wall is `partition`, not `exterior`, so it joins nothing. If it leads outside (onto a balcony, a deck or the ground), make that wall `exterior`; otherwise draw the room it opens into.',
      GENERIC,
    ]);
  });

  // The far face holds a room the door's point does not touch: with a gap beyond each face a
  // 500 mm partition door joins nothing, yet there IS floor behind it, and making the wall `exterior`
  // would silence the warning without connecting the hall.
  it("a door whose far face holds a room is told its point is too far, never to make the wall exterior", () => {
    const src = `plan "Thick wall, rooms just beyond its faces" {
  units mm
  room id=hall at (0, 0) size 4749x4000 label "Hall" uses hall
  room id=st at (5251, 0) size 2999x4000 label "Store" uses storage
  wall id=ext exterior thickness 200 { (0, 0) (8250, 0) (8250, 4000) (0, 4000) close }
  wall id=p partition thickness 500 { (5000, 0) (5000, 4000) }
  door id=front at (2000, 0) width 900 wall ext
  door id=d at (5250, 2000) width 900 wall p
}
`;
    const ds = lint(src).filter((d) => /^W_ROOM_(UNREACHABLE|DISCONNECTED)$/.test(d.code!));
    // RM9.520: the door stands on the wall's line, too far from the store as from the hall (was W_ROOM_UNREACHABLE).
    expect(ds.map((d) => d.code)).toEqual(["W_ROOM_DISCONNECTED"]);
    expect(ds[0]!.hints).toEqual([
      'Its door "d" stands in wall "p" between "Store" and "Hall" but does not join them: a door joins the rooms within 250 mm of its point, and that wall is 500 mm thick. Draw both rooms to within 250 mm of the wall\'s centreline, and the door on it.',
      "Add a `door` or a cased `opening` on one of its walls.",
    ]);
    expect(ds[0]!.hints!.join(" ")).not.toContain("exterior");
  });

  it("a door with no host wall gets no extra hint", () => {
    const src = `plan "Hostless door" {
  units mm
  room id=hall at (0, 0) size 4000x4000 label "Hall" uses hall
  room id=st at (6000, 0) size 2000x2000 label "Store" uses storage
  wall id=ext exterior thickness 200 { (0, 0) (4000, 0) (4000, 4000) (0, 4000) close }
  door id=front at (2000, 0) width 900 wall ext
  door id=free at (8000, 1000) width 800 wall nosuch
}
`;
    const ds = lint(src).filter((d) => d.code === "W_ROOM_UNREACHABLE");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints).toEqual([GENERIC]);
  });

  // An `exterior` door onto water joins nothing too (its outside end is no node), but the wall is
  // already `exterior`: the dead-end hint's advice does not apply.
  it("a door in an exterior wall onto water gets no extra hint", () => {
    const src = `plan "Door onto a pond" {
  units mm
  room id=hall at (0, 0) size 4000x4000 label "Hall" uses hall
  room id=st at (4000, 0) size 2000x4000 label "Store" uses storage
  wall id=ext exterior thickness 200 { (0, 0) (6000, 0) (6000, 4000) (0, 4000) close }
  wall id=p partition thickness 100 { (4000, 0) (4000, 4000) }
  door id=front at (2000, 0) width 900 wall ext
  outdoor id=pond water at (0, 4000) size 6000x3000
  door id=wet at (5000, 4000) width 800 wall ext
}
`;
    const ds = lint(src).filter((d) => d.code === "W_ROOM_UNREACHABLE");
    expect(ds).toHaveLength(1);
    expect(ds[0]!.hints).toEqual([GENERIC]);
  });
});
