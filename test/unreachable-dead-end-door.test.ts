/**
 * W_ROOM_UNREACHABLE names a door that joins its room to nothing: a door in a wall that is not
 * `exterior`, with no floor behind it. Typical case: a store beside a balcony whose wall to the
 * balcony is written as a partition. The room HAS a door, so the generic hint ("add a door")
 * alone misleads; the extra hint names the door and its wall.
 */

import { describe, expect, it } from "vitest";
import { lint } from "../src/index.js";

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
      "Its door \"hatch\" in wall \"sw\" opens onto no room: there is no floor behind it, and the wall is `partition`, not `exterior`, so it joins nothing. If it leads outside (onto a balcony, a deck or the ground), make that wall `exterior`; otherwise draw the room it opens into.",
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
    for (const d of ds)
      expect(d.hints).toEqual([
        "Add a door or cased `opening` linking it (directly or through a hall) to a space that reaches the entrance.",
      ]);
  });
});
