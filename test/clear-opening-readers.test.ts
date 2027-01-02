/**
 * A door that writes `clear opening` is read at that figure by everything that asks how wide a way is, and never at the
 * estimate its leaf gives (#2857, and the readers RM9.984 and RM9.1046 brought). In every plan here the two stand on
 * either side of what the reader compares them with, so a reader that goes back to the estimate says something else.
 * A door's estimate is its width less 60. Each figure is worked out by hand from the plan beside it.
 */
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

const plan = (...body: string[]): string => `plan "P" {\n  units mm\n  ${body.join("\n  ")}\n}\n`;

/** What `W_PATH_TOO_NARROW` says, message and hints together, one line a warning. */
const narrow = (src: string): string[] => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src)
    .filter((d) => d.code === "W_PATH_TOO_NARROW")
    .map((d) => [d.message, ...(d.hints ?? [])].join("\n"));
};
const walk = (src: string, id: string): number | undefined =>
  describe(src).circulation!.rooms.find((r) => r.roomId === id)!.bottleneckClearWidthMm;

suite("a passage's lines are read up to the widest doorway, by what it leaves clear", () => {
  /** A hall 1400 between its faces, narrowed to `left` by a wall across it between the front door and the office's. */
  const hall = (left: number, clauses: string): string =>
    plan(
      "wall id=ext exterior thickness 200 { (0,0) (6000,0) (6000,8000) (0,8000) close }",
      "wall id=p partition thickness 100 { (1550,0) (1550,8000) }",
      `wall id=s partition thickness 100 { (1550,4000) (${100 + left},4000) }`,
      'room id=hall at (0,0) size 1550x8000 label "Hall" uses hall',
      'room id=off at (1550,0) size 4450x8000 label "Office" uses office',
      `door id=front on ext at 800 ${clauses}`,
      `door id=d at (1550,6500) wall p ${clauses}`,
    );

  it("670 of passage holds doors 690 clear whose leaves would leave 640", () => {
    const src = hall(670, "width 700 clear opening 690");
    expect(walk(src, "off")).toBe(670);
    expect(narrow(src).join()).toContain('the bottleneck is the passage "Hall", 670 mm clear');
  });

  it("and the doors are no wider than they are written", () => {
    expect(walk(hall(670, "width 1000 clear opening 650"), "off")).toBe(650);
  });
});

suite("a way round, or a second way in, is as wide as it is written", () => {
  /** Four rooms one behind the other; a column leaves 650 (2850 to 3500) of the door between the halls. */
  const halls = (d: string, column: string, beside = ""): string =>
    plan(
      "wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,12000) (0,12000) close }",
      "wall id=u partition thickness 200 { (0,3000) (6000,3000) }",
      "wall id=i partition thickness 200 { (0,6000) (6000,6000) }",
      "wall id=l partition thickness 200 { (0,9000) (6000,9000) }",
      'room id=bed at (0,0) size 6000x3000 label "Bedroom" uses bedroom',
      'room id=a at (0,3000) size 6000x3000 label "Hall A" uses hall entry',
      'room id=b at (0,6000) size 6000x3000 label "Hall B" uses hall',
      'room id=bath at (0,9000) size 6000x3000 label "Bath" uses bath',
      "door id=f at (0,4500) width 1200 wall s",
      "door id=up on u at 3000 width 1000",
      "door id=down on l at 3000 width 1000",
      `door id=d on i at 3000 ${d}`,
      `column ${column}`,
      beside,
    );

  it("a door 600 clear beside a column's 650 is no other way, for the rooms or for the route between them", () => {
    const beside = "door id=e on i at 4800 width 1000 clear opening 600";
    const found = narrow(halls("width 1000", "at (2500,6100) size 350x300", beside));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('"Hall B" squeezes to 650 mm');
    expect(found[0]).toContain('The walk to "Bath" meets the same bottleneck.');
    expect(found[0]).toContain("widen the tightest door/opening on another way there");
  });

  it("a column that leaves less than is written, and more than the leaf would, still holds the door", () => {
    // The hole runs from 2650 to 3350, and the column to 2690: 660, between the estimate of 640 and the written 690.
    const found = narrow(halls("width 700 clear opening 690", "at (2400,6100) size 290x300"));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('"Hall B" squeezes to 660 mm');
  });
});

suite("the gap a demolished wall leaves, beside doors and behind them", () => {
  /** The new wall, 150 thick, stops `left` short of the shell's inner face at 3900. */
  const gap = (left: number, front: string, d = ""): string =>
    plan(
      "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
      "wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }",
      `wall id=nw partition thickness 150 status new { (4000,0) (4000,${3900 - left}) }`,
      'room id=hall at (0,0) size 4000x4000 label "Hall" uses hall',
      'room id=bed at (4000,0) size 4000x4000 label "Bedroom" uses bedroom',
      `door id=front on shell at 22000 ${front}`,
      d,
    );

  it("a door 600 clear beside it is not the wider way", () => {
    const found = narrow(gap(680, "width 1000", "door id=d at (4000,1500) width 900 clear opening 600 wall nw"));
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("the bottleneck is the passage where a demolished wall stood");
  });

  it("a front door 650 clear is widened with it, and said at 650", () => {
    const bed = narrow(gap(50, "width 900 clear opening 650")).find((m) => m.includes("50 mm between"))!;
    expect(bed).toContain('the door from outside into "Hall", 650 mm clear: widen them together');
  });
});

suite("a door behind another room, a stair, or a landing", () => {
  const chain = (d: string): string =>
    plan(
      "wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,6000) (0,6000) close }",
      "wall id=mid partition thickness 100 { (0,3000) (4000,3000) }",
      'room id=bed at (0,0) size 4000x3000 label "Bed"',
      'room id=hall at (0,3000) size 4000x3000 label "Hall"',
      "door id=front at (2000,6000) width 900 clear opening 640 wall shell",
      `door id=inner at (2000,3000) ${d} wall mid`,
    );

  it("doors in a row are named together, each at what it is written to leave", () => {
    const bed = narrow(chain("width 900 clear opening 600")).find((m) => m.includes('to "Bed"'))!;
    expect(bed).toContain("squeezes to 600 mm");
    expect(bed).toContain(
      'the door from outside into "Hall" (640 mm clear), and the door between "Hall" and "Bed" (600 mm clear): widen them together',
    );
  });

  it("a front door with a cabinet beside it is named", () => {
    // Widened to 760 clear the walk still meets the cabinet, whose end stands 20 mm past the written opening's.
    const src = plan(
      "wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }",
      'room id=a at (0,0) size 4000x4000 label "Hall"',
      "door id=front at (2000,4000) width 760 clear opening 650 swing out wall w",
      "furniture id=c cabinet at (600,3500) size 1100x400",
    );
    expect(narrow(src).join()).toContain('the bottleneck is the door from outside into "Hall", 650 mm clear');
  });

  it("widening the stair up is not said to be enough where a door past it is 680 clear", () => {
    const shell = "wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }";
    const src = plan(
      `level 0 "G" height 2700 { ${shell}`,
      'room id=g at (0,0) size 9000x4000 label "Hall" uses hall',
      "door id=f on w at 1500 width 1000",
      "stair id=st at (200,300) size 600x3000 dir up }",
      `level 1 "U" height 2700 { ${shell}`,
      "wall id=p partition thickness 100 { (4500,0) (4500,4000) }",
      'room id=land at (0,0) size 4500x4000 label "Landing" uses hall',
      'room id=b at (4500,0) size 4500x4000 label "Bedroom" uses bedroom',
      "stair id=st at (200,300) size 600x3000 dir down",
      "void id=v at (200,300) size 600x3000",
      "door id=d at (4500,2500) width 900 clear opening 680 wall p }",
    );
    const bed = narrow(src).find((m) => m.includes('to "Bedroom"'))!;
    expect(bed).toContain("Widen the tightest door/opening on the way");
    expect(bed).toContain("And widen stair `st`");
  });

  it("on a landing the door is named and not the stair, where the flight is the wider", () => {
    const src = plan(
      "wall id=n exterior thickness 300 { (4000,8000) (4000,150) (11000,150) (11000,8000) close }",
      "room id=kg at (4150,300) size 6700x7550",
      "stair id=st dir up width 695 { flight at (8300,2000) size 695x1300 landing at (8300,300) size 2260x1700 flight at (9560,2000) size 695x1560 }",
      "door id=front at (9430,150) width 700 clear opening 690 wall n on st.landing",
    );
    const found = narrow(src).join();
    expect(found).toContain("690 mm");
    expect(found).not.toContain("the stair to the");
  });

  it("the clearance facts give a doorway what it is written to leave", () => {
    const facts = describe(chain("width 900 clear opening 600"), { facts: ["clearances"] }).clearances!;
    expect(facts.doorways.map((d) => [d.id, d.clear_width_mm])).toEqual([
      ["front", 640],
      ["inner", 600],
    ]);
  });
});

suite("which door is at fault, and which warning says it", () => {
  /** A column leaves 650 (2850 to 3500) of a hole of 1000, and as much is written for the door in it. */
  const tied = plan(
    "wall id=n exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }",
    "wall id=i partition thickness 200 { (0,2000) (6000,2000) }",
    'room id=a at (0,0) size 6000x2000 label "Kitchen"',
    'room id=b at (0,2000) size 6000x2000 label "Living"',
    "door id=entry on n at 3000 width 1200 swing out",
    "door id=d on i at 3000 width 1000 clear opening 650 swing out",
    "column at (2500,2100) size 350x300",
  );

  it("a column beside a door 650 clear does not clear the door: both are said, the door first", () => {
    const found = narrow(tied);
    expect(found[0]).toContain(
      "Widen the tightest door/opening on the way to at least 700 mm.\nOr lead the route clear",
    );
    // No door is named there, so the route through it is not taken for one already said.
    expect(found.map((m) => m.split(" squeezes")[0])).toEqual([
      'The walk from the entrance to "Living"',
      'The route from "Kitchen" to "Living"',
    ]);
  });

  it("two doors 650 clear in a row: the first room's warning names the first alone", () => {
    const src = plan(
      "wall id=shell exterior thickness 200 { (0,0) (4000,0) (4000,6000) (0,6000) close }",
      "wall id=mid partition thickness 100 { (0,3000) (4000,3000) }",
      'room id=bed at (0,0) size 4000x3000 label "Bed"',
      'room id=hall at (0,3000) size 4000x3000 label "Hall"',
      "door id=front at (2000,6000) width 900 clear opening 650 wall shell",
      "door id=inner at (2000,3000) width 900 clear opening 650 wall mid",
    );
    expect(describe(src).access.rooms.map((r) => r.bottleneckClearWidth)).toEqual([650, 650]);
    const found = narrow(src);
    expect(found).toHaveLength(2);
    const hall = found.find((m) => m.includes('to "Hall" squeezes'))!;
    expect(hall).toContain('the bottleneck is the door from outside into "Hall", 650 mm clear.');
    expect(hall).not.toContain("`inner`");
    expect(hall).not.toContain('"inner"');
  });

  it("the route between two rooms is the door already named, at what it is written to leave", () => {
    // The bathroom's one door leaves 640; 700 is left where the wall came out, which is enough.
    const src = plan(
      "wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }",
      "wall id=old partition thickness 100 status demolish { (4000,0) (4000,4000) }",
      "wall id=nw partition thickness 150 status new { (4000,0) (4000,3200) }",
      "wall id=q partition thickness 100 { (6000,0) (6000,4000) }",
      "room id=hall at (0,0) size 4000x4000 uses hall",
      "room id=bed at (4000,0) size 2000x4000 uses bedroom",
      "room id=bath at (6000,0) size 2000x4000 uses bath",
      "door id=front on shell at 22000 width 1000",
      "door id=bd on q at 2000 width 800 clear opening 640",
    );
    const found = narrow(src);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain('Widen door "bd" to `clear opening 700` (now 640)');
  });

  it("a room with its own door 650 clear is held by that door, where columns shut the other way", () => {
    const src = plan(
      "wall id=ext exterior thickness 200 { (0,0) (8000,0) (8000,5400) (0,5400) close }",
      "wall id=p partition thickness 100 { (0,2400) (8000,2400) }",
      "room id=corr at (0,0) size 8000x2400 uses entry",
      "room id=bed at (0,2400) size 8000x3000 uses bedroom",
      "door id=front on ext at 1000 width 1000",
      "door id=back on ext at 17000 width 1000 clear opening 650",
      "door on p at 7000 width 1000",
      "column id=c1 at (3500,100) size 300x900",
      "column id=c2 at (4100,1400) size 300x950",
    );
    const found = narrow(src);
    expect(found).toHaveLength(1);
    expect(found[0]).toContain("the bottleneck is the door from outside into the bedroom, 650 mm clear");
  });
});
