/**
 * The opt-in `egress` fact (`describe(src, { facts: ["egress"] })`, card RM1.2b): per room, what every
 * route to the outside passes and whether a second route shares no door with the first.
 *
 * Held here: counterexamples for each reading the fact makes (a shared room, a balcony on either storey,
 * a roof door with and without a deck, a deck on the ground, two stairs, a lift, a one-way escalator, a
 * room with no door, a door into the air upstairs, a courtyard with and without a gate, a wall taken
 * down past a room's vertex); the claims of every row checked against its own routes over every
 * example, and against a graph rebuilt from `access.edges` with each place and link taken away in turn;
 * the fact unchanged under each turn and flip, of one storey and of a building; and the step budget,
 * which the printed lists are charged to.
 */
import { describe as suite, expect, it } from "vitest";
import { describe, type EgressFacts, type EgressRoom } from "../src/index.js";
import {
  BUILDING_ELEMENTS,
  D4_TEST_ELEMENTS,
  EXAMPLE_FILES,
  EXAMPLES_WORLD,
  storeyWrapper,
  witnessPair,
} from "./helpers/d4-oracle.js";
import { runArch } from "./helpers/cli.js";

const egress = (src: string): EgressFacts => {
  const s = describe(src, { facts: ["egress"] });
  expect(
    s.diagnostics.filter((d) => d.severity === "error").map((d) => d.code),
    src,
  ).toEqual([]);
  return s.egress!;
};
const row = (e: EgressFacts, id: string, level?: number): EgressRoom =>
  e.rooms.find((r) => r.id === id && r.level === level)!;
/** `kind:id` of each thing a room must pass, nearest first. */
const must = (r: EgressRoom): string[] => r.must_pass.map((n) => `${n.kind}:${n.id}`);
/** Each route as `via>to` steps. */
const routes = (r: EgressRoom): string[] =>
  r.routes.map((rt) => rt.map((s) => `${s.via}>${s.to ?? "outside"}`).join(" "));

/** Three rooms in a row; `doors` joins them. */
const row3 = (doors: string, extra = ""): string => `plan "A" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
  wall id=p1 partition thickness 100 { (4000,0) (4000,6000) }
  wall id=p2 partition thickness 100 { (8000,0) (8000,6000) }
  room id=living at (0,0) size 4000x6000 label "Living" uses living
  room id=bed at (4000,0) size 4000x6000 label "Bedroom" uses bedroom
  room id=hall at (8000,0) size 4000x6000 label "Hall" uses hall
  door id=front on hall.right at center width 1000 swing into hall
  ${doors}
  ${extra}
}
`;

suite("egress on one storey", () => {
  it("names every door and room an inner room must pass, nearest first", () => {
    const e = egress(
      row3("door id=d1 on p1 at 3000 width 900 swing into living\n  door id=d2 on p2 at 3000 width 900 swing into bed"),
    );
    expect(e.exits).toEqual([{ door: "front", kind: "door", door_kind: "hinged", room: "hall" }]);
    const living = row(e, "living");
    expect(must(living)).toEqual(["door:d1", "room:bed", "door:d2", "room:hall", "door:front"]);
    expect(living).toMatchObject({
      hops: 3,
      second_route: false,
      uses: ["living"],
    });
    expect(routes(living)).toEqual(["d1>bed d2>hall front>outside"]);
    expect(living.routes[0]!.at(-1)).toEqual({
      via: "front",
      kind: "door",
      to_kind: "outside",
    });
    expect("no_route" in living).toBe(false);
    expect("not_walked" in e).toBe(false);
  });

  it("finds two routes that share nothing when the room stands between two ways out", () => {
    const e = egress(
      row3(
        "door id=d1 on p1 at 3000 width 900 swing into bed\n  door id=d2 on p2 at 3000 width 900 swing into bed",
        "door id=back on living.left at center width 1000 swing into living",
      ),
    );
    const bed = row(e, "bed");
    expect(bed).toMatchObject({ hops: 2, second_route: true, must_pass: [] });
    expect(routes(bed)).toEqual(["d1>living back>outside", "d2>hall front>outside"]);
    // Take the back door away and the same two bedroom doors lead to one way out.
    const one = row(
      egress(
        row3("door id=d1 on p1 at 3000 width 900 swing into bed\n  door id=d2 on p2 at 3000 width 900 swing into bed"),
      ),
      "bed",
    );
    expect(one.second_route).toBe(false);
    expect(must(one)).toEqual(["door:d2", "room:hall", "door:front"]);
  });

  it("counts two doors into one room as two routes, and still names the room", () => {
    const e = egress(
      row3(
        "door id=d2 on p2 at 1500 width 900 swing into bed\n  door id=d3 on p2 at 4500 width 900 swing into bed",
        "door id=side on hall.top at center width 1000 swing into hall",
      ),
    );
    const bed = row(e, "bed");
    expect(bed.second_route).toBe(true);
    expect(must(bed)).toEqual(["room:hall"]);
    expect(routes(bed)).toEqual(["d2>hall front>outside", "d3>hall side>outside"]);
    // The room no door reaches has no route, and says which kind of none.
    expect(row(e, "living")).toMatchObject({
      hops: null,
      must_pass: [],
      second_route: false,
      routes: [],
      no_route: "no-way-out",
    });
  });

  it("reads studio.arch's bedroom as behind the hall and the living room", () => {
    const e = describe(EXAMPLE_FILES["studio.arch"]!, {
      world: EXAMPLES_WORLD,
      facts: ["egress"],
    }).egress!;
    expect(must(row(e, "r_bed"))).toEqual([
      "door:d_bed",
      "room:r_hall",
      "opening:o_living",
      "room:r_living",
      "door:d_main",
    ]);
  });
});

const STAIR_UP = "stair id=st at (1500,1000) size 1000x3400 dir up";
const STAIR_DOWN = "stair id=st at (1500,1000) size 1000x3400 dir down\n    void id=v at (1500,1000) size 1000x3400";
/** A hall and a kitchen under a landing and a bedroom. */
const house = (ground: string, first: string): string => `plan "S" {
  units mm
  height 2800
  level 1 "Ground" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    wall id=p1 partition thickness 100 { (5000,0) (5000,8000) }
    room id=hall at (0,0) size 5000x8000 label "Hall" uses hall
    room id=kit at (5000,0) size 5000x8000 label "Kitchen" uses kitchen
    door id=front on hall.left at 6500 from start width 1000 swing into hall
    door id=dk on p1 at 6500 width 900 swing into kit
    ${ground}
  }
  level 2 "First" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    wall id=p1 partition thickness 100 { (5000,0) (5000,8000) }
    room id=land at (0,0) size 5000x8000 label "Landing" uses circulation
    room id=bed at (5000,0) size 5000x8000 label "Bedroom" uses bedroom
    door id=db on p1 at 6500 width 900 swing into bed
    ${first}
  }
}
`;
const BALCONY = "outdoor balcony id=bal at (10150,2000) size 1500x3000";

suite("egress across storeys", () => {
  it("names the flight, with the two storeys it joins", () => {
    const e = egress(house(STAIR_UP, STAIR_DOWN));
    const bed = row(e, "bed", 2);
    expect(bed.must_pass).toEqual([
      { kind: "door", id: "db", level: 2 },
      { kind: "room", id: "land", level: 2 },
      { kind: "stair", id: "st", levels: [1, 2] },
      { kind: "room", id: "hall", level: 1 },
      { kind: "door", id: "front", level: 1 },
    ]);
    expect(bed.routes).toEqual([
      [
        { via: "db", kind: "door", to_kind: "room", to: "land", level: 2 },
        { via: "st", kind: "stair", to_kind: "room", to: "hall", level: 1 },
        { via: "front", kind: "door", to_kind: "outside" },
      ],
    ]);
    expect(e.exits).toEqual([{ door: "front", kind: "door", door_kind: "hinged", level: 1, room: "hall" }]);
  });

  it("takes a second stair as a way round the first, down to the one front door", () => {
    const e = egress(
      house(
        `${STAIR_UP}\n    stair id=s2 at (7000,1000) size 1000x3400 dir up`,
        `${STAIR_DOWN}\n    stair id=s2 at (7000,1000) size 1000x3400 dir down\n    void id=v2 at (7000,1000) size 1000x3400`,
      ),
    );
    // No flight and no upstairs door is on every route now; the hall and its door still are.
    expect(must(row(e, "bed", 2))).toEqual(["room:hall", "door:front"]);
    expect(row(e, "bed", 2).second_route).toBe(false);
  });

  it("does not walk a lift, and says a storey only a lift leaves is lift-only", () => {
    const lift = "elevator id=lift at (1500,1000) size 1500x1500";
    const e = egress(house(lift, lift));
    expect(row(e, "bed", 2)).toMatchObject({
      hops: null,
      routes: [],
      no_route: "lift-only",
    });
    expect(e.not_walked).toEqual([{ kind: "elevator", id: "lift", reason: "lift" }]);
    // Beside a stair the lift changes nothing.
    const both = egress(
      house(
        `${STAIR_UP}\n    elevator id=lift at (7000,1000) size 1500x1500`,
        `${STAIR_DOWN}\n    elevator id=lift at (7000,1000) size 1500x1500`,
      ),
    );
    expect(both.rooms).toEqual(egress(house(STAIR_UP, STAIR_DOWN)).rooms);
  });

  it("walks an escalator only the way it carries", () => {
    const es = (dir: string): string => `escalator id=es at (1500,1000) size 1000x5000 dir ${dir}`;
    const up = egress(house(es("up"), es("up")));
    expect(row(up, "bed", 2)).toMatchObject({
      hops: null,
      no_route: "no-way-out",
    });
    expect(row(up, "kit", 1).hops).toBe(2);
    const down = egress(house(es("down"), es("down")));
    expect(must(row(down, "land", 2))).toEqual(["escalator:es", "room:hall", "door:front"]);
  });

  it("takes a balcony for a place to stand, on an upper storey and beside a front door", () => {
    const plain = egress(house(STAIR_UP, STAIR_DOWN));
    const upper = egress(
      house(
        STAIR_UP,
        `${STAIR_DOWN}\n    ${BALCONY}\n    door id=dbal on bed.right at center width 900 swing into bed`,
      ),
    );
    expect(upper.rooms).toEqual(plain.rooms);
    expect(upper.exits).toEqual(plain.exits);
    const ground = egress(
      house(
        `${STAIR_UP}\n    ${BALCONY}\n    door id=dbal on kit.right at center width 900 swing into kit`,
        STAIR_DOWN,
      ),
    );
    expect(ground.rooms).toEqual(plain.rooms);
    expect(ground.exits).toEqual(plain.exits);
    // The same door with no balcony drawn outside it is a way out.
    const bare = egress(
      house(`${STAIR_UP}\n    door id=dbal on kit.right at center width 900 swing into kit`, STAIR_DOWN),
    );
    expect(bare.exits.map((x) => x.door)).toEqual(["front", "dbal"]);
    expect(row(bare, "kit", 1).second_route).toBe(true);
  });
});

/** The house of `test/roof-terrace-and-lift-entry.test.ts`: the bedroom's door `t` opens over the roof of the deeper ground floor. */
const terrace = (extra: string, partition = "door id=dp on p1 at 1500 width 900 swing into bed"): string => `plan "T" {
  units mm
  height 2800
  level 1 "Ground" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,11000) (0,11000) close }
    room id=hall at (0,0) size 10000x11000 label "Hall" uses hall
    door id=front on hall.left at 7000 from start width 1000 swing into hall
    stair id=st at (1500,2400) size 1000x3400 dir up
  }
  level 2 "First" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    wall id=p1 partition thickness 100 { (4000,0) (4000,8000) }
    room id=land at (0,0) size 4000x8000 label "Landing" uses circulation
    room id=bed at (4000,0) size 6000x8000 label "Bedroom" uses bedroom
    ${partition}
    window on bed.right at center width 1500
    door id=t on bed.bottom at center width 900 swing into bed
    stair id=st at (1500,2400) size 1000x3400 dir down
    void id=v at (1500,2400) size 1000x3400
    ${extra}
  }
}
`;
const WIDE_DECK = 'outdoor deck id=roof at (0,8150) size 10000x2850 label "Roof terrace"';
const LAND_DOOR = "door id=t2 on land.bottom at center width 900 swing into land";

suite("egress over a roof", () => {
  it("leads nowhere from a door over a bare roof, and says so", () => {
    const e = egress(terrace(""));
    expect(e.not_walked).toEqual([{ kind: "door", id: "t", level: 2, reason: "onto-roof" }]);
    expect(e.exits.map((x) => x.door)).toEqual(["front"]);
    expect(must(row(e, "bed", 2))).toEqual(["door:dp", "room:land", "stair:st", "room:hall", "door:front"]);
  });

  it("crosses a roof deck to another door, and never leaves the building by it", () => {
    const e = egress(terrace(`${WIDE_DECK}\n    ${LAND_DOOR}`));
    expect("not_walked" in e).toBe(false);
    expect(e.exits.map((x) => x.door)).toEqual(["front"]);
    // Two ways to the landing now, so no upstairs door is on every route; the stair still is.
    expect(must(row(e, "bed", 2))).toEqual(["room:land", "stair:st", "room:hall", "door:front"]);
    expect(row(e, "bed", 2).second_route).toBe(false);
    // With no door in the partition the deck is the only way, and it is named as a place.
    const only = row(egress(terrace(`${WIDE_DECK}\n    ${LAND_DOOR}`, "")), "bed", 2);
    expect(only.must_pass.slice(0, 3)).toEqual([
      { kind: "door", id: "t", level: 2 },
      { kind: "deck", id: "roof", level: 2 },
      { kind: "door", id: "t2", level: 2 },
    ]);
    expect(only.routes[0]![0]).toEqual({
      via: "t",
      kind: "door",
      to_kind: "deck",
      to: "roof",
      level: 2,
    });
  });

  it("takes a deck with steps down for the ground", () => {
    const e = egress(
      terrace("outdoor deck id=roof at (4000,8150) size 6000x2850 steps down bottom risers 3 going 300"),
    );
    expect(e.exits).toEqual([
      { door: "front", kind: "door", door_kind: "hinged", level: 1, room: "hall" },
      { door: "t", kind: "door", door_kind: "hinged", level: 2, room: "bed" },
    ]);
    expect(row(e, "bed", 2)).toMatchObject({
      hops: 1,
      second_route: true,
      must_pass: [],
    });
    expect(row(e, "hall", 1).second_route).toBe(true);
  });
});

/** A hall, a landing and a bedroom on three storeys, the two stairs with an id each; `top` goes on the third. */
const threeStoreys = (
  top: string,
  ground = "door id=front on hall.left at 6500 from start width 1000 swing into hall",
): string => `plan "S3" {
  units mm
  height 2800
  level 1 "Ground" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room id=hall at (0,0) size 10000x8000 label "Hall" uses hall
    ${ground}
    stair id=st at (1500,1000) size 1000x3400 dir up
  }
  level 2 "First" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room id=land at (0,0) size 10000x8000 label "Landing" uses circulation
    stair id=st at (1500,1000) size 1000x3400 dir down
    stair id=s2 at (6500,1000) size 1000x3400 dir up
  }
  level 3 "Second" {
    wall id=shell exterior thickness 300 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room id=bed at (0,0) size 10000x8000 label "Bedroom" uses bedroom
    stair id=s2 at (6500,1000) size 1000x3400 dir down
    ${top}
  }
}
`;

suite("egress: what is no way out", () => {
  const DJ = "door id=dj on bed.right at center width 900 swing into bed";

  it("does not leave by a door into the air two stairs up, each stair with its own id", () => {
    const e = egress(threeStoreys(DJ));
    expect(e.exits.map((x) => x.door)).toEqual(["front"]);
    expect(e.not_walked).toEqual([{ kind: "door", id: "dj", level: 3, reason: "no-ground-drawn" }]);
    expect(row(e, "bed", 3)).toMatchObject({ hops: 3, second_route: false });
    expect(row(e, "hall", 1).second_route).toBe(false);
  });

  it("stands on a deck two stairs up and goes no further", () => {
    const e = egress(threeStoreys(`${DJ}\n    outdoor deck id=out at (10150,2000) size 2500x4000`));
    expect(e.exits.map((x) => x.door)).toEqual(["front"]);
    expect("not_walked" in e).toBe(false);
    expect(row(e, "bed", 3)).toMatchObject({ hops: 3, second_route: false });
    expect(row(e, "hall", 1).second_route).toBe(false);
  });

  it("takes a storey above a garage door for an upper storey", () => {
    const e = egress(threeStoreys(DJ, "door id=up garage on hall.left at 5000 from start width 2400"));
    expect(e.exits).toEqual([{ door: "up", kind: "door", door_kind: "garage", level: 1, room: "hall" }]);
    expect(row(e, "bed", 3).second_route).toBe(false);
  });

  it("asks a storey above a walk-out basement to draw the ground its door opens onto", () => {
    // A house on a bank: the lower storey walks out at the back, the street door is one storey up.
    const street = "door id=street on land.left at 6500 from start width 1000 swing into land";
    const bank = (ground: string): string =>
      threeStoreys("", "door id=front on hall.left at 6500 from start width 1000 swing into hall").replace(
        "stair id=s2 at (6500,1000) size 1000x3400 dir up",
        `stair id=s2 at (6500,1000) size 1000x3400 dir up\n    ${street}\n    ${ground}`,
      );
    const bare = egress(bank(""));
    expect(bare.exits.map((x) => x.door)).toEqual(["front"]);
    expect(bare.not_walked).toEqual([{ kind: "door", id: "street", level: 2, reason: "no-ground-drawn" }]);
    const drawn = egress(bank("outdoor paving id=pavement at (-2150,5000) size 2000x3000"));
    expect(drawn.exits.map((x) => x.door)).toEqual(["front", "street"]);
    expect(row(drawn, "land", 2)).toMatchObject({ hops: 1, second_route: true });
  });

  it("reads courtyard-home's court, closed by room walls and no one ring, as a place to cross", () => {
    const e = describe(EXAMPLE_FILES["showcase/courtyard-home.arch"]!, { world: EXAMPLES_WORLD, facts: ["egress"] })
      .egress!;
    expect(e.exits.map((x) => x.door)).toEqual(["d_front", "d_side", "d_terrace"]);
    expect(row(e, "r_living", 1).hops).toBe(2);
  });

  it("reads one opening drawn as two walls taken down as one opening", () => {
    const e = egress(`plan "K2" {
  units mm
  room id=a at (0,0) size 6000x5000 label "A" uses living
  room id=b at (6000,0) size 4000x5000 label "B" uses bedroom
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,5000) (0,5000) close }
  wall id=w1 partition thickness 100 status demolish { (6000,0) (6000,2500) }
  wall id=w2 partition thickness 100 status demolish { (6000,2500) (6000,5000) }
  door id=d1 on shell at 2000 width 900
  door id=d2 at (3000,5000) width 900 wall shell
}
`);
    expect(row(e, "b").second_route).toBe(false);
    expect(must(row(e, "b"))).toEqual(["opening:w1", "room:a"]);
  });

  it("reads one opening drawn as a curved wall and a straight one taken down as one opening", () => {
    // The curve ends at (3000,4000), where the straight wall goes on: one gap, though no one line holds it.
    const e = egress(`plan "K3" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=w1 partition thickness 100 status demolish { (3000,0) arc (3000,4000) radius 2500 cw }
  wall id=w2 partition thickness 100 status demolish { (3000,4000) (3000,6000) }
  room id=a polygon (0,0) (3000,0) arc (3000,4000) radius 2500 cw (3000,6000) (0,6000) uses living
  room id=b polygon (3000,0) (8000,0) (8000,6000) (3000,6000) (3000,4000) arc (3000,0) radius 2500 ccw uses bedroom
  door id=d1 on shell at 1500 width 900
}
`);
    expect(row(e, "b").second_route).toBe(false);
    expect(must(row(e, "b"))).toEqual(["opening:w1", "room:a", "door:d1"]);
  });

  it("says nothing of a building with demolished walls too many to read", () => {
    // 300 demolished lengths, no two on one line, over 300 that stay: past the count that reads them.
    const pts = (at: (i: number) => string): string => Array.from({ length: 301 }, (_, i) => at(i)).join(" ");
    const s = describe(
      `plan "K4" {
  units mm
  room id=a at (0,0) size 4000x4000 uses living
  room id=b at (4000,0) size 4000x4000 uses bedroom
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall partition thickness 300 status demolish { ${pts((i) => `(${3820 + i * 1.2},${(i % 2) * 4000})`)} }
  wall partition thickness 50 { ${pts((i) => `(${3950 + (i % 2) * 100},${100 + i * 10})`)} }
  door id=d1 on shell at 2000 width 900
}
`,
      { facts: ["egress"] },
    );
    expect(s.access.open_runs_omitted).toBe("budget");
    expect(s.egress).toEqual({ omitted: "budget", exits: [], rooms: [] });
  }, 30_000);

  it("does not leave by an upstairs door with nothing drawn outside it", () => {
    const air = "door id=dj on bed.right at center width 900 swing into bed";
    const e = egress(house(STAIR_UP, `${STAIR_DOWN}\n    ${air}`));
    expect(e.exits.map((x) => x.door)).toEqual(["front"]);
    expect(e.not_walked).toEqual([{ kind: "door", id: "dj", level: 2, reason: "no-ground-drawn" }]);
    expect(row(e, "bed", 2)).toMatchObject({ hops: 3, second_route: false });
    expect(row(e, "hall", 1).second_route).toBe(false);
    // Ground drawn outside it on its own storey (a bank the storey meets) makes it a way out.
    const bank = egress(
      house(STAIR_UP, `${STAIR_DOWN}\n    ${air}\n    outdoor paving id=bank at (10150,2000) size 2000x4000`),
    );
    expect(bank.exits.map((x) => x.door)).toEqual(["front", "dj"]);
    expect(row(bank, "bed", 2)).toMatchObject({ hops: 1, second_route: true });
    // The same door on the only storey leaves as it always did.
    const flat = egress(row3("door id=d2 on p2 at 3000 width 900 swing into bed"));
    expect("not_walked" in flat).toBe(false);
  });

  it("stands on an upstairs deck past the storey below and goes no further without steps", () => {
    const door = "door id=dj on bed.right at center width 900 swing into bed";
    const deck = "outdoor deck id=out at (10150,2000) size 2500x4000";
    const e = egress(house(STAIR_UP, `${STAIR_DOWN}\n    ${door}\n    ${deck}`));
    expect(e.exits.map((x) => x.door)).toEqual(["front"]);
    expect(row(e, "bed", 2)).toMatchObject({ hops: 3, second_route: false });
    expect("not_walked" in e).toBe(false);
    const stepped = egress(
      house(STAIR_UP, `${STAIR_DOWN}\n    ${door}\n    ${deck} steps down right risers 14 going 250`),
    );
    expect(stepped.exits.map((x) => x.door)).toEqual(["front", "dj"]);
  });

  it("crosses an enclosed courtyard and leaves it only by a way of its own", () => {
    const e = describe(EXAMPLE_FILES["courtyard-family.arch"]!, { world: EXAMPLES_WORLD, facts: ["egress"] }).egress!;
    expect(e.exits.map((x) => x.door)).toEqual(["d_front", "d_garage", "d_back", "d_garden"]);
    expect(e.exits.map((x) => x.door_kind)).toEqual(["hinged", "garage", "hinged", "sliding"]);
    expect(row(e, "living").hops).toBe(2);
    // With the three other ways out gone the living room has one route, courtyard doors or not.
    const src = EXAMPLE_FILES["courtyard-family.arch"]!.split("\n")
      .filter((l) => !/door id=(d_back|d_garden|d_garage) /.test(l))
      .join("\n");
    const one = describe(src, { world: EXAMPLES_WORLD, facts: ["egress"] }).egress!;
    expect(one.exits.map((x) => x.door)).toEqual(["d_front"]);
    expect(row(one, "living")).toMatchObject({ hops: 2, second_route: false });
    expect(must(row(one, "living"))).toEqual(["room:entry", "door:d_front"]);
  });

  /** A house with one room inside a walled yard. */
  const yard = (extra: string): string => `plan "Y" {
  units mm
  wall id=yard exterior thickness 200 { (0,0) (14000,0) (14000,10000) (0,10000) close }
  wall id=shell exterior thickness 200 { (2000,2000) (8000,2000) (8000,7000) (2000,7000) close }
  room id=hall at (2000,2000) size 6000x5000 label "Hall" uses hall
  door id=front on hall.right at center width 1000 swing into hall
  ${extra}
}
`;
  it("leaves a walled yard by its gate, and names the yard and the gate", () => {
    const shut = egress(yard(""));
    expect(shut.exits).toEqual([]);
    expect(row(shut, "hall")).toMatchObject({ hops: null, no_route: "no-way-out" });
    const e = egress(yard("door id=gate on yard at 3000 width 1200"));
    expect(e.exits).toEqual([{ door: "gate", kind: "door", door_kind: "hinged", room: "@front" }]);
    expect(must(row(e, "hall"))).toEqual(["door:front", "courtyard:@front", "door:gate"]);
    expect(routes(row(e, "hall"))).toEqual(["front>@front gate>outside"]);
    const two = egress(
      yard("door id=gate on yard at 3000 width 1200\n  opening id=gap at (14000,5000) width 1500 wall yard"),
    );
    expect(must(row(two, "hall"))).toEqual(["door:front", "courtyard:@front"]);
    expect(row(two, "hall").second_route).toBe(false);
  });

  /** Room `a` with a vertex part-way along the line it shares with `b`; `w1` between them is taken down. */
  const knocked = (rooms: string, extra = ""): string => `plan "K" {
  units mm
  ${rooms}
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,5000) (0,5000) close }
  wall id=w1 partition thickness 100 status demolish { (6000,0) (6000,5000) }
  door id=d1 on shell at 2000 width 900
  ${extra}
}
`;
  it("reads a wall taken down between two rooms as one opening, however its line is cut", () => {
    const e = egress(
      knocked(
        `room id=a polygon (0,0) (6000,0) (6000,2000) (6000,5000) (0,5000) label "A" uses living
  room id=b at (6000,0) size 4000x5000 label "B" uses bedroom`,
        "door id=d2 at (3000,5000) width 900 wall shell",
      ),
    );
    const b = row(e, "b");
    expect(b.second_route).toBe(false);
    expect(must(b)).toEqual(["opening:w1", "room:a"]);
    expect(routes(b)).toEqual(["w1>a d1>outside"]);
  });

  it("names the openings one taken-down wall leaves into different rooms apart", () => {
    const e = egress(
      knocked(`room id=a at (0,0) size 6000x5000 label "A" uses living
  room id=b at (6000,0) size 4000x2000 label "B" uses bedroom
  room id=c at (6000,2000) size 4000x3000 label "C" uses bedroom
  wall id=w2 partition thickness 100 { (6000,2000) (10000,2000) }`),
    );
    expect(must(row(e, "b"))).toEqual(["opening:w1", "room:a", "door:d1"]);
    expect(must(row(e, "c"))).toEqual(["opening:w1#2", "room:a", "door:d1"]);
  });

  it("lists a stair drawn on one storey only, which joins nothing", () => {
    const e = egress(
      row3("door id=d2 on p2 at 3000 width 900 swing into bed", "stair id=st at (9000,500) size 1000x3000 dir up"),
    );
    expect(e.not_walked).toEqual([{ kind: "stair", id: "st", reason: "on-one-storey" }]);
    const up = egress(house(`${STAIR_UP}\n    elevator id=odd at (3500,1000) size 1200x1200`, STAIR_DOWN));
    expect(up.not_walked).toEqual([{ kind: "elevator", id: "odd", level: 1, reason: "on-one-storey" }]);
  });

  it("takes a balcony for ground where it touches a deck on a storey with a door from the ground", () => {
    const base = `plan "B" {
  units mm
  room id=bed at (0,0) size 5000x5000 label "Bed" uses bedroom
  walls from rooms exterior 300 partition 100
  door id=dj on bed.right at center width 900 swing into bed
  outdoor id=bal balcony at (5000,1500) size 1500x2000
  DECK
}
`;
    expect(egress(base.replace("DECK", "")).exits).toEqual([]);
    expect(
      egress(base.replace("DECK", "outdoor id=dk deck at (6500,1500) size 2000x2000")).exits.map((x) => x.door),
    ).toEqual(["dj"]);
  });
});

/** The examples the rebuilt graph does not cover, and why (a new example joins here or is checked). */
const ORACLE_BEYOND: Record<string, string> = {
  "courtyard-family.arch": "a place that is no room",
  "courtyard-house.arch": "a place that is no room",
  "garden-house.arch": "a place that is no room",
  "showcase/city-apartment.arch": "a place that is no room",
  "showcase/courtyard-home.arch": "a place that is no room",
  "showcase/ferry-terminal.arch": "an escalator",
  "showcase/kit-of-parts.inline.arch": "a place that is no room",
  "showcase/renovation.arch": "a place that is no room",
};
/**
 * The ways out of each example, written by hand from its drawing: the doors and openings that lead
 * to the outside. Not among them: a door onto a balcony (garden-house, city-apartment, renovation,
 * kit-of-parts), a door into a courtyard closed by walls on every side (courtyard-family,
 * courtyard-house, courtyard-home; garden-courtyard's is open to the garden, so its two court doors
 * are ways out), and a door on no outer wall. An example that is not here has none.
 */
const EXAMPLE_NOWHERE: Record<string, readonly string[]> = {
  // A wardrobe's bifold doors on a free-standing partition.
  "tiny-house.arch": ["d_ward"],
};
const EXAMPLE_EXITS: Record<string, readonly string[]> = {
  "accessible.arch": ["d_main"],
  "aquarium.arch": ["d_main", "d_exit_w"],
  "attached.arch": ["d_main"],
  "bungalow.arch": ["d_front", "d_garden"],
  "classroom-block.arch": ["d_front", "d_east"],
  "clinic.arch": ["d_main"],
  "corner-cafe.arch": ["d_front", "d_goods"],
  "courtyard-family.arch": ["d_front", "d_garage", "d_back", "d_garden"],
  "courtyard-house.arch": ["d_front"],
  "furnished-flat.arch": ["d_front"],
  "gallery-l.arch": ["entry"],
  "garden-house.arch": ["1:d_front", "1:d_garage", "1:d_patio", "1:d_deck"],
  "garden-loft.arch": ["d_main"],
  "hexagon-pavilion.arch": ["d_main"],
  "hillside-villa.arch": ["1:d_front", "1:d_garage", "1:d_utility_ext", "1:d_living_garden"],
  "imports.arch": ["door_1"],
  "knob-flat.arch": ["d_front"],
  "laneway-house.arch": ["d_front", "d_garden"],
  "library.arch": ["d_main", "d_service", "d_exit_e"],
  "materials.arch": ["d_shop", "d_ped"],
  "museum-wing.arch": ["exit"],
  "museum-wings.arch": ["west.exit", "east.exit", "d_main_w"],
  "museum.arch": ["door_1", "door_2", "door_5"],
  "one-room.arch": ["d_in"],
  "parametric.arch": ["door_1", "door_2", "door_3"],
  "practice-office.arch": ["d_front", "d_east"],
  "relational.arch": ["door_1"],
  "remodel.arch": ["d_front"],
  "sheet-notes.arch": ["d_front"],
  "showcase/cafe-bakery.arch": ["d_entry", "d_terrace", "d_delivery"],
  "showcase/city-apartment.arch": ["4:d_front"],
  "showcase/courtyard-home.arch": ["1:d_front", "1:d_side", "1:d_terrace"],
  "showcase/drafting-sheets.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.blueprint.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.dark.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.materials.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.mono.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.presentation.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.rendered.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.theme-from.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/drafting-sheets.theme-override.arch": ["d_front", "d_garage", "d_garage_side", "d_terrace"],
  "showcase/ferry-terminal.arch": ["1:d_main", "1:d_cafe_quay", "1:d_core_out"],
  "showcase/first-room.arch": ["door_1"],
  "showcase/garden-cottage.arch": ["1:d_front", "1:d_boot_out", "1:d_terrace", "1:d_deck"],
  "showcase/garden-courtyard.arch": ["d_front", "d_court_l", "d_court_w", "d_garden"],
  "showcase/health-centre.arch": ["d_main", "d_exit", "d_plant"],
  "showcase/kit-of-parts.inline.arch": ["3:d_front"],
  "showcase/library-pavilion.arch": ["1:d_main", "1:d_staff_out", "1:d_terrace"],
  "showcase/renovation.arch": ["4:d_front"],
  "showcase/riverside-house.arch": ["1:d_front", "1:d_side", "1:d_living_terrace", "1:d_dining_terrace"],
  "showcase/row-houses.arch": [
    "1:h1.d_front",
    "1:h1.d_garden",
    "1:h2.d_front",
    "1:h2.d_garden",
    "1:h3.d_front",
    "1:h3.d_garden",
    "1:h4.d_front",
    "1:h4.d_garden",
    "1:h5.d_front",
    "1:h5.d_garden",
  ],
  "showcase/studio-office.arch": ["d_entry"],
  "studio.arch": ["d_main"],
  "terrace-row.arch": ["u1.front", "u1.rear", "u2.front", "u2.rear", "u3.front", "u3.rear", "u4.front", "u4.rear"],
  "themed.arch": ["door_2"],
  "tiny-house.arch": ["d_front"],
  "townhouse.arch": ["1:d_front", "1:d_back"],
  "transit-hall.arch": ["d_main", "d_staff_entry"],
  "turning-stair.arch": ["1:door_1"],
  "two-bed.arch": ["d_front"],
  "two-storey.arch": ["1:front"],
};
/** The example whose imports resolve from its own folder. */
const UNLINKED = "showcase/kit-of-parts.arch";

suite("egress laws", () => {
  /** Every claim of a row, checked against the row's own routes. */
  const check = (e: EgressFacts, where: string): void => {
    const link = (s: { via: string; kind: string }): string => `${s.kind}:${s.via}`;
    for (const r of e.rooms) {
      const at = `${where} ${r.level ?? ""} ${r.id}`;
      expect(r.second_route, at).toBe(r.routes.length === 2);
      expect(r.hops === null, at).toBe(r.routes.length === 0);
      expect(r.no_route !== undefined, at).toBe(r.hops === null);
      for (const rt of r.routes) {
        expect(rt.at(-1)!.to_kind, at).toBe("outside");
        expect(
          rt.slice(0, -1).every((s) => s.to_kind !== "outside"),
          at,
        ).toBe(true);
        expect(rt.length, at).toBeGreaterThanOrEqual(r.hops!);
        // Everything the room must pass is on every route it is shown.
        for (const n of r.must_pass) {
          const on =
            n.kind === "room" ||
            n.kind === "balcony" ||
            n.kind === "deck" ||
            n.kind === "courtyard" ||
            n.kind === "no-room"
              ? rt.some((s) => s.to === n.id && s.to_kind === n.kind && s.level === n.level)
              : rt.some((s) => s.via === n.id && s.kind === n.kind);
          expect(on, `${at} passes ${n.kind} ${n.id}`).toBe(true);
        }
      }
      if (r.routes.length === 1) expect(r.routes[0]!.length, at).toBe(r.hops);
      const links = r.must_pass.filter((n) => ["door", "opening", "stair", "escalator"].includes(n.kind));
      if (r.hops !== null) expect(r.second_route, at).toBe(links.length === 0);
      if (r.routes.length === 2) {
        // A flight is one link per pair of storeys, so a route names a stair once per flight.
        const [a, b] = r.routes.map((rt) => rt.map((s, i) => `${link(s)}@${rt[i - 1]?.level ?? r.level}>${s.level}`));
        expect(
          a!.filter((x) => b!.includes(x)),
          at,
        ).toEqual([]);
      }
    }
  };

  it.each(Object.keys(EXAMPLE_FILES))(
    "%s: each row's claims hold on its own routes, twice the same",
    (rel) => {
      const s = describe(EXAMPLE_FILES[rel]!, {
        world: EXAMPLES_WORLD,
        facts: ["egress"],
      });
      // One example imports from its own folder, which a bare source cannot; its inlined twin is read.
      expect(s.ok, rel).toBe(rel !== UNLINKED);
      if (!s.ok) return;
      const e = s.egress!;
      expect(e.omitted).toBeUndefined();
      expect(e.rooms.length).toBe((s.levels ?? [s]).reduce((n, l) => n + l.rooms.length, 0));
      for (const l of s.levels ?? []) expect("egress" in l, "a building fact, on no storey").toBe(false);
      check(e, rel);
      expect(
        JSON.stringify(
          describe(EXAMPLE_FILES[rel]!, {
            world: EXAMPLES_WORLD,
            facts: ["egress"],
          }).egress,
        ),
      ).toBe(JSON.stringify(e));
    },
    30_000,
  );

  /**
   * The same facts worked out another way: a graph rebuilt from what `describe()` reports without
   * the fact (`access.edges` of each storey, the stops of each stair), then each place and each
   * link taken away in turn and the way out searched for again. What leads outside is `ways`,
   * written by hand per plan (never the fact's own `exits`, which are checked against it), and
   * `nowhere` the doors with no room behind them that lead nowhere. Returns why a plan is beyond
   * it: a door onto a place that is no room (a balcony, a deck, a courtyard), an escalator, a stop
   * in no room.
   */
  const oracle = (
    src: string,
    ways: readonly string[],
    nowhere: readonly string[] = [],
    world?: typeof EXAMPLES_WORLD,
  ): string | null => {
    const s = describe(src, { ...(world ? { world } : {}), facts: ["egress"] });
    if (!s.ok) return "not ok";
    const e = s.egress!;
    type L = { key: string; a: string; b: string };
    const links: L[] = [];
    expect(e.exits.map((x) => (x.level === undefined ? x.door : `${x.level}:${x.door}`))).toEqual(ways);
    const exits = new Set(ways);
    for (const l of s.levels ?? [s]) {
      const level = "level" in l ? (l.level as number) : undefined;
      const rooms = new Set(l.rooms.map((r) => r.id));
      for (const edge of l.access.edges) {
        const key = `${edge.kind}:${edge.doorId}:${level ?? ""}`;
        const way = level === undefined ? edge.doorId : `${level}:${edge.doorId}`;
        if (edge.ambiguous) continue;
        const [a, b] = edge.between.map((n) => (rooms.has(n) ? `${level ?? ""}|${n}` : exits.has(way) ? "OUT" : null));
        if (a == null || b == null) {
          // A door with no room behind it that is no way out: nowhere, when the plan's author says so here.
          if (nowhere.includes(way)) continue;
          return "a place that is no room";
        }
        // The runs of one demolished wall between the same two rooms are one link.
        if (!links.some((x) => x.key === key && x.a === a && x.b === b)) links.push({ key, a, b });
      }
    }
    if (new Set(links.map((l) => l.key)).size !== links.length) return "one wall opened twice";
    for (const c of s.vertical?.connections ?? []) {
      if (c.kind === "elevator") continue;
      if (c.kind !== "stair") return "an escalator";
      for (let i = 0; i + 1 < c.stops.length; i++) {
        const [lo, hi] = [c.stops[i]!, c.stops[i + 1]!];
        if (lo.room == null || hi.room == null || typeof lo.room !== "string" || typeof hi.room !== "string")
          return "a stop in no room";
        links.push({
          key: `stair:${c.id}:${lo.level},${hi.level}`,
          a: `${lo.level}|${lo.room}`,
          b: `${hi.level}|${hi.room}`,
        });
      }
    }
    /** Links from `from` to the outside without `link` and `place`; -1 when there is no way. */
    const dist = (from: string, link?: string, place?: string): number => {
      const seen = new Map([[from, 0]]);
      const queue = [from];
      for (const p of queue) {
        if (p === "OUT") return seen.get(p)!;
        for (const l of links) {
          if (l.key === link || (l.a !== p && l.b !== p)) continue;
          const q = l.a === p ? l.b : l.a;
          if (q === place || seen.has(q)) continue;
          seen.set(q, seen.get(p)! + 1);
          queue.push(q);
        }
      }
      return -1;
    };
    const places = [...new Set(links.flatMap((l) => [l.a, l.b]))].filter((p) => p !== "OUT");
    for (const r of e.rooms) {
      const at = `${r.level ?? ""} ${r.id}`;
      const from = `${r.level ?? ""}|${r.id}`;
      const d = dist(from);
      expect(r.hops, at).toBe(d === -1 ? null : d);
      if (d === -1) continue;
      const cut = [
        ...links.filter((l) => dist(from, l.key) === -1).map((l) => l.key),
        ...places.filter((p) => p !== from && dist(from, undefined, p) === -1).map((p) => `room:${p}`),
      ];
      const said = r.must_pass.map((n) =>
        n.kind === "room" ? `room:${n.level ?? ""}|${n.id}` : `${n.kind}:${n.id}:${n.levels ?? n.level ?? ""}`,
      );
      expect([...said].sort(), at).toEqual([...cut].sort());
      // No single link cuts the room off exactly when it is shown two routes, each a walk of this graph.
      expect(r.second_route, at).toBe(!cut.some((k) => !k.startsWith("room:")));
      for (const rt of r.routes) {
        let p = from;
        for (const step of rt) {
          const q = step.to_kind === "outside" ? "OUT" : `${step.level ?? ""}|${step.to}`;
          const joins = links.some(
            (l) =>
              l.key.startsWith(`${step.kind}:${step.via}:`) && ((l.a === p && l.b === q) || (l.a === q && l.b === p)),
          );
          expect(joins, `${at}: ${p} to ${q} by ${step.via}`).toBe(true);
          p = q;
        }
      }
    }
    return null;
  };

  it("agrees with a graph rebuilt from access.edges, each place and link taken away in turn", () => {
    const beyond: Record<string, string> = {};
    for (const rel of Object.keys(EXAMPLE_FILES)) {
      if (rel === UNLINKED) continue;
      const why = oracle(EXAMPLE_FILES[rel]!, EXAMPLE_EXITS[rel] ?? [], EXAMPLE_NOWHERE[rel], EXAMPLES_WORLD);
      if (why !== null) beyond[rel] = why;
    }
    expect(beyond).toEqual(ORACLE_BEYOND);
    const both =
      "door id=d1 on p1 at 3000 width 900 swing into bed\n  door id=d2 on p2 at 3000 width 900 swing into bed";
    const pair =
      "door id=d2 on p2 at 1500 width 900 swing into bed\n  door id=d3 on p2 at 4500 width 900 swing into bed";
    const air = "door id=dj on bed.right at center width 900 swing into bed";
    for (const [src, ways, nowhere] of [
      [row3(both, "door id=back on living.left at center width 1000 swing into living"), ["front", "back"]],
      [row3(pair, "door id=side on hall.top at center width 1000 swing into hall"), ["front", "side"]],
      [house(STAIR_UP, STAIR_DOWN), ["1:front"]],
      [house(STAIR_UP, `${STAIR_DOWN}\n    ${air}`), ["1:front"], ["2:dj"]],
      [threeStoreys(air), ["1:front"], ["3:dj"]],
      [terrace(""), ["1:front"], ["2:t"]],
    ] as ReadonlyArray<readonly [string, readonly string[], (readonly string[])?]>)
      expect(oracle(src, ways, nowhere), src).toBeNull();
  }, 60_000);

  it("does not change when one storey is turned, flipped or moved", () => {
    const body = `
    wall id=shell exterior thickness 200 { (0,0) (12000,0) (12000,6000) (0,6000) close }
    wall id=p1 partition thickness 100 { (4000,0) (4000,6000) }
    wall id=p2 partition thickness 100 { (8000,0) (8000,6000) }
    room id=living at (0,0) size 4000x6000 label "Living" uses living
    room id=bed at (4000,0) size 4000x6000 label "Bedroom" uses bedroom
    room id=hall at (8000,0) size 4000x6000 label "Hall" uses hall
    door id=front on hall.right at center width 1000 swing into hall
    door id=back on living.left at center width 1000 swing into living
    door id=d1 between living and bed at center width 900 swing into bed
    door id=d2 between bed and hall at center width 900 swing into bed
    outdoor balcony id=bal at (4000,6100) size 4000x1500
    door id=dbal on bed.bottom at center width 900 swing into bed`;
    for (const g of D4_TEST_ELEMENTS) {
      const { p0, gP } = witnessPair(body, g);
      const base = egress(p0);
      expect(base.exits.map((x) => x.door)).toEqual(["g.front", "g.back"]);
      expect(row(base, "g.bed").second_route).toBe(true);
      expect(egress(gP), g.name).toEqual(base);
    }
  });

  it("does not change when a building is turned, flipped or moved", () => {
    for (const src of [
      terrace(`${WIDE_DECK}\n    ${LAND_DOOR}`),
      house(
        `${STAIR_UP}\n    ${BALCONY}\n    door id=dbal on kit.right at center width 900 swing into kit`,
        STAIR_DOWN,
      ),
    ]) {
      const base = egress(storeyWrapper(src, null).src);
      expect(base.rooms.length).toBe(egress(src).rooms.length);
      expect(base.exits.map((x) => x.door)).toEqual(["g.front"]);
      for (const g of BUILDING_ELEMENTS) expect(egress(storeyWrapper(src, g).src), g.name).toEqual(base);
    }
  });

  /** `nx` by `ny` rooms on a grid; `door(x, y)` says which of a room's right and bottom edges has a door. */
  const gridPlan = (
    nx: number,
    ny: number,
    door: (x: number, y: number) => { right: boolean; down: boolean },
    ways: string[],
  ): string => {
    const lines: string[] = [];
    const wall = (i: number, n: number): string =>
      i === 0 || i === n ? "exterior thickness 300" : "partition thickness 100";
    for (let i = 0; i <= nx; i++)
      lines.push(`wall id=wx${i} ${wall(i, nx)} { (${i * 3000},0) (${i * 3000},${ny * 3000}) }`);
    for (let i = 0; i <= ny; i++)
      lines.push(`wall id=wy${i} ${wall(i, ny)} { (0,${i * 3000}) (${nx * 3000},${i * 3000}) }`);
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) lines.push(`room id=r${x}_${y} at (${x * 3000},${y * 3000}) size 3000x3000`);
    for (let y = 0; y < ny; y++)
      for (let x = 0; x < nx; x++) {
        const d = door(x, y);
        if (x + 1 < nx && d.right)
          lines.push(`door id=e${x}_${y} between r${x}_${y} and r${x + 1}_${y} at center width 900`);
        if (y + 1 < ny && d.down)
          lines.push(`door id=s${x}_${y} between r${x}_${y} and r${x}_${y + 1} at center width 900`);
      }
    return `plan "Grid" {\n  units mm\n  ${[...lines, ...ways].join("\n  ")}\n}\n`;
  };
  const OUT1 = "door id=out1 on r0_0.left at center width 900";
  /** One path through every room of an n by n grid, and one way out at its end. */
  const snake = (n: number): string =>
    gridPlan(n, n, (x, y) => ({ right: true, down: x === (y % 2 === 0 ? n - 1 : 0) }), [OUT1]);
  /** 2k rooms in a loop, and one way out. */
  const ring = (k: number): string => gridPlan(k, 2, (x) => ({ right: true, down: x === 0 || x === k - 1 }), [OUT1]);
  const MAX_STEPS = 5_000_000;

  it("charges what it prints: a chain of rooms lists each room's whole way out, or nothing", () => {
    // 100 rooms in a chain: the last must pass 199 things, all rows together 10,000.
    const small = egress(snake(10));
    expect(small.omitted).toBeUndefined();
    expect(Math.max(...small.rooms.map((r) => r.must_pass.length))).toBe(199);
    expect(small.rooms.reduce((n, r) => n + r.must_pass.length, 0)).toBe(10_000);
    expect(JSON.stringify(small).length).toBeLessThan(MAX_STEPS);
    // 400 rooms in a chain would list 160,000: omitted before any of it is made.
    const s = describe(snake(20), { facts: ["egress"] });
    expect(s.ok).toBe(true);
    expect(s.egress).toEqual({ omitted: "budget", exits: [], rooms: [] });
  }, 30_000);

  it("charges what it prints: a ring of rooms shows each room both ways round, or nothing", () => {
    const small = egress(ring(100));
    expect(small.omitted).toBeUndefined();
    const far = row(small, "r99_1");
    expect(far.second_route).toBe(false);
    expect(must(far)).toEqual(["room:r0_0", "door:out1"]);
    expect(JSON.stringify(small).length).toBeLessThan(MAX_STEPS);
    const s = describe(ring(200), { facts: ["egress"] });
    expect(s.ok).toBe(true);
    expect(s.egress).toEqual({ omitted: "budget", exits: [], rooms: [] });
  }, 30_000);

  it("shares one budget between the storeys of a building", () => {
    // One ring of 200 rooms fits; the same ring on each of two storeys, joined by a stair, does not.
    const body = (stair: string): string =>
      ring(100).split("\n").slice(2, -2).concat(`  stair id=st at (500,500) size 1000x2000 dir ${stair}`).join("\n");
    expect(egress(ring(100)).omitted).toBeUndefined();
    const two = `plan "Two" {\n  units mm\n  height 2800\n  level 1 "G" {\n${body("up")}\n  }\n  level 2 "F" {\n${body("down")}\n  }\n}\n`;
    const s = describe(two, { facts: ["egress"] });
    expect(s.ok, JSON.stringify(s.diagnostics.slice(0, 2))).toBe(true);
    expect(s.egress).toEqual({ omitted: "budget", exits: [], rooms: [] });
  }, 30_000);

  it("is omitted whole past the step budget, and leaves the rest of the summary as it was", () => {
    const src = snake(20);
    const s = describe(src, { facts: ["egress"] });
    expect(s.ok).toBe(true);
    expect(s.egress).toEqual({ omitted: "budget", exits: [], rooms: [] });
    const { egress: _e, ...rest } = s;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(describe(src)));
  }, 30_000);

  it("gives no row where a storey has more walls than its walled regions are read for", () => {
    // 40 x 40 rooms: 1600 walled regions, past the cap of the reader that tells a courtyard from the street.
    const src = gridPlan(40, 40, () => ({ right: true, down: true }), [
      OUT1,
      "door id=out2 on r39_39.right at center width 900",
    ]);
    const s = describe(src, { facts: ["egress"] });
    expect(s.ok).toBe(true);
    expect(s.egress).toEqual({ omitted: "enclosure", exits: [], rooms: [] });
    const { egress: _e, ...rest } = s;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(describe(src)));
  }, 30_000);
});

suite("describe --facts egress on the command line", () => {
  it("prints one line, and the whole building's fact under --level and --select", async () => {
    const text = await runArch(["describe", "examples/two-storey.arch", "--facts", "egress"]);
    expect(text.status).toBe(0);
    expect(text.stdout.trim().split("\n").at(-1)).toBe(
      "egress: 7 room(s), 1 way(s) out: 0 room(s) with a second route that shares no door (0 of them with no room on both), 7 with one route, 0 with none (--json for what each room must pass and its routes)",
    );
    const json = await runArch([
      "describe",
      "examples/two-storey.arch",
      "--facts",
      "egress",
      "--level",
      "2",
      "--select",
      "egress",
      "--json",
    ]);
    expect(json.status).toBe(0);
    const out = JSON.parse(json.stdout) as { egress: EgressFacts };
    expect(out.egress).toEqual(
      describe(EXAMPLE_FILES["two-storey.arch"]!, { world: EXAMPLES_WORLD, facts: ["egress"] }).egress,
    );
    expect(out.egress.rooms.map((r) => r.level)).toEqual([1, 1, 1, 2, 2, 2, 2]);
  }, 30_000);
});
