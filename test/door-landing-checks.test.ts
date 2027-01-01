/**
 * What `lint` says of a door on a stair landing (card RM9.480, design
 * `docs/plans/product-roadmap/design/door-on-stair-landing.md` § 3.7): every check that reads a door reads
 * it where it stands. The stair is the reporter's: the landing runs x 8300 to 10560 from y 300, the arriving
 * flight x 8300 to 9300 and the leaving one x 9560 to 10560, both from the landing's far edge. Its height is
 * 6 of 13 risers up 2350, 1084.615. Each case is held beside the same plan without the clause, or with one
 * number changed, that says the opposite.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint, lintWithCoverage, repair } from "../src/index.js";
import { sourceConflicts } from "../src/repair.js";

const stair = (depth = 1700, id = "st6"): string => `stair id=${id} dir up width 1000 {
    flight at (8300,${300 + depth}) size 1000x1300
    landing at (8300,300) size 2260x${depth}
    flight at (9560,${300 + depth}) size 1000x1560
  }`;
const N = "wall id=n exterior thickness 300 { (7000,150) (13000,150) }";
const ROOM = "room id=r at (7000,300) size 6000x6000";
const DOOR = "door id=front at (9430,150) width 1010 wall n on st6.landing swing inward";
const flat = (...body: string[]): string => `plan "F" {\n  units mm\n  height 2350\n  ${body.join("\n  ")}\n}\n`;
const onFloor = (src: string): string => src.replaceAll(" on st6.landing", "");

type Opts = NonNullable<Parameters<typeof lintWithCoverage>[1]>;
/** The findings of `code` on a plan that compiles. */
function found(src: string, code: string, opts: Opts = {}) {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src, opts).filter((d) => d.code === code);
}
const count = (src: string, code: string, opts?: Opts): number => found(src, code, opts).length;
const skips = (src: string, opts: Opts = {}): string[] =>
  lintWithCoverage(src, opts).coverage!.families.flatMap((f) =>
    (f.skipped ?? []).filter((s) => s.reason === "landing-door").map(() => f.family),
  );

suite("W_SWING_OVER_STAIR on a stair landing", () => {
  const SWING = "W_SWING_OVER_STAIR";
  const at = (depth: number, more = ""): string => flat(N, ROOM, stair(depth), DOOR + more);

  it("says nothing of the landing the door stands on, which a door on the floor is told of", () => {
    expect(count(at(1700), SWING)).toBe(0);
    expect(found(onFloor(at(1700)), SWING)[0]!.message).toContain("sweeps a landing between the flights");
  });

  // The leaf hangs in the wall's middle, y 150, and is 1010 long: it reaches y 1160, the landing 300 + depth.
  // Hung left (x 8925) it stands over the flight that arrives, hung right (x 9935) over the one that leaves.
  it.each([
    ["the flight that arrives", ""],
    ["the flight that leaves", " hinge right"],
  ])("reports a leaf over %s, and not one that ends at its edge", (_which, hinge) => {
    expect(count(at(860, hinge), SWING)).toBe(0);
    expect(count(at(859, hinge), SWING)).toBe(1);
    const [d, ...rest] = found(at(700, hinge), SWING);
    expect(rest).toEqual([]);
    expect(d!.message).toContain("its open leaf sweeps the flight itself");
    expect(d!.hints![0]).toContain("`swing out` (this clears the stair)");
    expect(d!.hints![1]).toContain("so the swing stays off the flights that meet its landing");
    // Following the hint clears it.
    expect(count(at(700, hinge).replaceAll("swing inward", "swing out"), SWING)).toBe(0);
  });

  it.each([" rotate 90", " rotate 180", " mirror x", " rotate 90 mirror y"])("in a component placed%s", (how) => {
    const placed = (depth: number): string =>
      flat(
        `component core() { ${N}\n ${ROOM}\n ${stair(depth)}\n ${DOOR}\n }`,
        `place core() as u at (30000,30000)${how}`,
      );
    expect(count(placed(860), SWING)).toBe(0);
    expect(count(placed(700), SWING)).toBe(1);
  });

  it("reads the landing the door names, of two", () => {
    // Landing 1 is 1600 deep, landing 2 600: only the door at landing 2 reaches a flight, the last.
    const two = (n: number): string =>
      flat(
        "wall id=n exterior thickness 200 { (-1000,900) (5000,900) }",
        "room id=r at (-1000,1000) size 6000x5000",
        `stair id=st6 dir up width 600 {
    flight at (0,2600) size 600x1400
    landing at (0,1000) size 1000x1600
    flight at (1000,1000) size 1400x600
    landing at (2400,1000) size 1600x600
    flight at (2400,1600) size 600x1400
  }`,
        `door id=d at (${n === 1 ? 500 : 2850},900) width 900 wall n on st6.landing ${n} swing in`,
      );
    expect([1, 2].map((n) => count(two(n), SWING))).toEqual([0, 1]);
  });
});

suite("another stair on the storey is not compared, and the coverage says so", () => {
  // The door stands in a wall 200 from the second stair's side, and its leaf opens over that stair.
  const src = flat(
    "wall id=w exterior thickness 200 { (8200,0) (8200,3300) }",
    "room id=q at (5000,0) size 3100x6000",
    "room id=r at (8300,0) size 5000x6000",
    stair(),
    "stair id=s2 at (7000,400) size 1000x3000 dir down",
    "door id=front at (8200,1200) width 900 wall w on st6.landing swing out",
  );

  it("by the swing and the side-entry checks", () => {
    for (const code of ["W_SWING_OVER_STAIR", "W_STAIR_SIDE_ENTRY"]) {
      expect(count(src, code)).toBe(0);
      expect(count(onFloor(src), code)).toBeGreaterThan(0);
    }
    expect(skips(src)).toEqual(["stairs"]);
    expect(skips(onFloor(src))).toEqual([]);
  });

  // A sliding door has no leaf to sweep, so the side-entry check alone files the skip.
  it("by the side-entry check on its own", () => {
    const sliding = src.replaceAll("door id=front", "door sliding id=front").replaceAll(" swing out", "");
    expect(count(sliding, "W_STAIR_SIDE_ENTRY")).toBe(0);
    expect(count(onFloor(sliding), "W_STAIR_SIDE_ENTRY")).toBe(1);
    expect(skips(sliding)).toEqual(["stairs"]);
    expect(skips(onFloor(sliding))).toEqual([]);
  });

  it("and with one stair there is nothing to skip", () => {
    expect(skips(flat(N, ROOM, stair(), DOOR))).toEqual([]);
  });
});

suite("the door checks on a stair landing", () => {
  const bed = (y: number): string => flat(N, ROOM, stair(), DOOR, `furniture bed at (9000,${y}) size 400x500`);

  it.each([
    ["W_SWING_OBSTRUCTED", 400],
    ["W_DOORWAY_BLOCKED", 400],
    ["W_EXIT_APPROACH_BLOCKED", 700],
  ])("%s compares no furniture on the floor", (code, y) => {
    expect(count(bed(y), code)).toBe(0);
    expect(count(onFloor(bed(y)), code)).toBe(1);
  });

  it("a declared `clear` zone is not cut by its leaf", () => {
    const src = flat(
      N,
      ROOM,
      stair(),
      "door id=front at (10055,150) width 1010 wall n on st6.landing swing inward hinge right",
      "furniture sofa id=s1 at (10700,400) size 900x500 clear sides 600",
    );
    expect(count(src, "W_FURN_CLEAR_SIDES")).toBe(0);
    expect(count(onFloor(src), "W_FURN_CLEAR_SIDES")).toBe(1);
  });

  it("W_DOOR_CLEARANCE reads the width alone, as ever", () => {
    expect(count(flat(N, ROOM, stair(), DOOR.replaceAll("1010", "600")), "W_DOOR_CLEARANCE")).toBe(1);
  });

  // Two leaves whose sweeps come within 150 mm, the profile's clearance.
  it("two doors on one landing are compared, one there and one on the floor are a skip", () => {
    const pair = (second: string): string =>
      flat(
        N,
        ROOM,
        stair(),
        "door id=a at (8850,150) width 900 wall n on st6.landing swing inward hinge right",
        `door id=b at (9750,150) width 900 wall n${second} swing inward hinge right`,
      );
    const opts = { profile: "accessibility-advisory" } as const;
    expect(count(pair(" on st6.landing"), "W_SWING_OBSTRUCTED", opts)).toBe(1);
    expect(count(pair(""), "W_SWING_OBSTRUCTED", opts)).toBe(0);
    expect(count(onFloor(pair("")), "W_SWING_OBSTRUCTED", opts)).toBe(1);
    expect(skips(pair(""), opts)).toEqual(["doors"]);
    // The order the two are written in does not matter; two that do not meet are no skip.
    const other = pair("")
      .replaceAll(" on st6.landing", "")
      .replaceAll("at (9750,150) width 900 wall n", "at (9750,150) width 900 wall n on st6.landing");
    expect(skips(other, opts)).toEqual(["doors"]);
    for (const none of [pair(" on st6.landing"), onFloor(pair("")), pair("").replaceAll("(9750,150)", "(12000,150)")])
      expect(skips(none, opts)).toEqual([]);
  });

  it("a leaf parked across a doorway likewise", () => {
    // The open leaf stands at x 8400, 100 off the second wall's face, across y 400 to 1050 of its doorway.
    const pair = (second: string): string =>
      flat(
        N,
        "wall id=w exterior thickness 300 { (8150,150) (8150,1900) }",
        "room id=q at (7000,300) size 1000x6000",
        "room id=r at (8300,300) size 4700x6000",
        stair(),
        "door id=a at (8850,150) width 900 wall n on st6.landing swing inward hinge left",
        `door id=b at (8150,800) width 800 wall w${second} swing in`,
      );
    expect(count(pair(" on st6.landing"), "W_LEAF_ACROSS_DOORWAY")).toBe(1);
    expect(count(pair(""), "W_LEAF_ACROSS_DOORWAY")).toBe(0);
    expect(count(onFloor(pair("")), "W_LEAF_ACROSS_DOORWAY")).toBe(1);
    expect(skips(pair(""))).toEqual(["doors"]);
    expect(skips(pair(" on st6.landing"))).toEqual([]);
  });

  it("`repair` counts no conflict of a piece on the floor with it", () => {
    const src = flat(N, ROOM, stair(), DOOR, "furniture bed at (9000,400) size 400x500");
    const withDoor = (s: string): string[] =>
      [...sourceConflicts(s)!.conflicts.keys()].filter((k) => k.includes("|front|")).map((k) => k.split("|")[1]!);
    expect(withDoor(src)).toEqual([]);
    expect(withDoor(onFloor(src)).sort()).toEqual(["doorway", "swing"]);
  });

  it("`repair` moves no piece for it, and `describe --facts clearances` says it is not measured", () => {
    // A room at the basement's level behind the wall, a sofa against it under the threshold.
    const src = flat(
      N,
      ROOM,
      "room id=q at (7000,-4000) size 6000x4000",
      stair(),
      DOOR.replaceAll("inward", "out"),
      "furniture sofa id=s1 at (9000,-600) size 900x500",
    );
    expect(repair(src).changes).toEqual([]);
    expect(repair(onFloor(src)).changes.map((c) => c.id)).toEqual(["s1"]);
    const front = (s: string) =>
      describe(s, { facts: ["clearances"] }).clearances!.doorways.find((d) => d.id === "front")!;
    expect(front(src)).toMatchObject({ approach: null, unmeasured: "landing" });
    expect(front(onFloor(src)).approach!.blocked_by).toMatchObject({ id: "s1" });
  });
});

suite("the head of a door on a stair landing under a sloped roof", () => {
  // The planes start at the wall's outer face, so over the door they are lowest there: the `eaves`.
  const under = (roof: string, head = " head 2010"): string =>
    flat(
      "wall id=n exterior thickness 300 { (6850,150) (12150,150) (12150,6450) (6850,6450) close }",
      "room id=r at (7000,300) size 5000x6000",
      stair(),
      DOOR + head,
      `roof overhang 300 ridge x pitch 30 ${roof}`,
    );
  const ROOF = "W_OPENING_ABOVE_ROOF";
  const LINING = "W_OPENING_ABOVE_LINING";

  it("is compared from the landing up: 1084.615 + 2010 = 3094.615", () => {
    expect(count(under("eaves 3095"), ROOF)).toBe(0);
    expect(count(under("eaves 3094"), ROOF)).toBe(1);
    const [d] = found(under("eaves 3000"), ROOF);
    expect(d!.message).toContain("the head is at 3095 mm above the floor");
    expect(d!.message).toContain("down to 3000 mm");
    // On the floor the same `head` is far under both.
    expect(count(onFloor(under("eaves 3000")), ROOF)).toBe(0);
  });

  // With no `height` the storey is 3000 by convention, and the landing's 1385 is a share of that.
  it("is not compared where the storey writes no `height`", () => {
    const bare = (src: string): string => src.replaceAll("  height 2350\n", "");
    expect(count(under("eaves 3000"), ROOF)).toBe(1);
    expect(count(bare(under("eaves 3000")), ROOF)).toBe(0);
    expect(count(bare(under("eaves 3300 ceiling 3000")), LINING)).toBe(0);
    // A door on the floor needs no storey height: its `head` is the plan's own word.
    expect(count(onFloor(bare(under("eaves 2000"))), ROOF)).toBe(1);
  });

  it("the hint's `head` is the one to write, and clears it", () => {
    expect(found(under("eaves 3000"), ROOF)[0]!.hints![0]).toBe(
      "Write `head 1915` or less on `front`, which clears this warning.",
    );
    expect(count(under("eaves 3000", " head 1915"), ROOF)).toBe(0);
    expect(count(under("eaves 3000", " head 1916"), ROOF)).toBe(1);
  });

  it("the ceiling lining likewise", () => {
    const lined = "eaves 3300 ceiling 3000";
    expect(found(under(lined), LINING)[0]!.hints![0]).toContain("Write `head 1915` or less");
    expect(count(under(lined, " head 1915"), LINING)).toBe(0);
    expect(count(onFloor(under(lined)), LINING)).toBe(0);
  });

  it("no `head` is offered under a roof below the landing, and a default one is not compared", () => {
    expect(found(under("eaves 1000"), ROOF)[0]!.hints).toEqual([expect.stringMatching(/^Raise the roof's `eaves`/)]);
    expect(count(under("eaves 3000", ""), ROOF)).toBe(0);
  });
});

suite("the last stop of a stair with a landing door (RM9.645)", () => {
  const wall = "wall id=m exterior thickness 200 { (-500,-100) (1500,-100) }";
  const leaf = "door at (500,-100) width 800 wall m on s.landing";
  const host = `${wall}\n    ${leaf}`;
  const stop = (dir: string) => `stair id=s dir ${dir} width 1000 {
      flight at (0,1000) size 1000x1680
      landing at (0,0) size 1000x1000
      flight at (1000,0) size 1680x1000
    }`;
  const plan = (upper: string, lower = "", next = "") => `plan "Last" {
  height 2800
  level 0 {
    ${stop("up")}
    ${lower}
  }
  level 1 {
    ${stop("up")}
    ${upper}
  }
  ${next}
}`;
  const hints = (src: string) => {
    const ds = found(src, "W_STAIR_DIR_MISMATCH");
    expect(ds).toHaveLength(1);
    return ds[0]!.hints!;
  };
  it("explains both the move to the rising stop and the alternative of another stop", () => {
    const src = plan(host);
    const [end, climb] = hints(src);
    expect(end).toContain("move each door on its landing to the storey the climb starts from (level 0)");
    expect(end).toContain("host wall");
    expect(end).toContain("write `dir down` on `s` on level 1");
    expect(climb).toContain("a `level` above");
    const down = (s: string) => s.replace(`level 1 {\n    ${stop("up")}`, `level 1 {\n    ${stop("down")}`);
    expect(compile(down(src)).diagnostics.map((d) => d.code)).toContain("E_DOOR_LANDING");
    const moved = down(plan("", host));
    const continued = plan(host, "", `level 2 { ${stop("down")} }`);
    for (const fixed of [moved, continued]) {
      expect(compile(fixed).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
      expect(lint(fixed)).toEqual([]);
    }
    expect(describe(moved).levels![0]!.doors[0]!.level).toBe(1400);
  });

  it("keeps the exact hint when only the lower stop has a door", () => {
    const original = "Is it `dir down` here? Write `dir down` on `s` on level 1 if the stair ends on this storey.";
    expect(hints(plan(""))[0]).toBe(original);
    expect(hints(plan("", host))[0]).toBe(original);
  });
});
