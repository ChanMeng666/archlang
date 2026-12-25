/**
 * The opt-in `egress` fact (`describe(src, { facts: ["egress"] })`, card RM1.2b): per room, what every
 * route to the outside passes and whether a second route shares no door with the first.
 *
 * Held here: counterexamples for each reading the fact makes (a shared room, a balcony on either storey,
 * a roof door with and without a deck, a deck on the ground, two stairs, a lift, a one-way escalator, a
 * room with no door); the claims of every row checked against its own routes over every example; the
 * fact unchanged under each turn and flip, of one storey and of a building; and the step budget.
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
    expect(e.exits).toEqual([{ door: "front", kind: "door", room: "hall" }]);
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
    expect(e.exits).toEqual([{ door: "front", kind: "door", level: 1, room: "hall" }]);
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
      { door: "front", kind: "door", level: 1, room: "hall" },
      { door: "t", kind: "door", level: 2, room: "bed" },
    ]);
    expect(row(e, "bed", 2)).toMatchObject({
      hops: 1,
      second_route: true,
      must_pass: [],
    });
    expect(row(e, "hall", 1).second_route).toBe(true);
  });
});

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
            n.kind === "room" || n.kind === "balcony" || n.kind === "deck" || n.kind === "no-room"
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

  it("is omitted whole past the step budget, and leaves the rest of the summary as it was", () => {
    // 40 x 40 rooms with a door on every shared edge: 1600 rooms, each with two routes to find.
    const n = 40;
    const lines: string[] = [];
    for (let i = 0; i <= n; i++) {
      const k = i === 0 || i === n ? "exterior thickness 300" : "partition thickness 100";
      lines.push(`wall id=wx${i} ${k} { (${i * 3000},0) (${i * 3000},${n * 3000}) }`);
      lines.push(`wall id=wy${i} ${k} { (0,${i * 3000}) (${n * 3000},${i * 3000}) }`);
    }
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) lines.push(`room id=r${x}_${y} at (${x * 3000},${y * 3000}) size 3000x3000`);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        if (x + 1 < n) lines.push(`door id=e${x}_${y} between r${x}_${y} and r${x + 1}_${y} at center width 900`);
        if (y + 1 < n) lines.push(`door id=s${x}_${y} between r${x}_${y} and r${x}_${y + 1} at center width 900`);
      }
    lines.push("door id=out1 on r0_0.left at center width 900");
    lines.push(`door id=out2 on r${n - 1}_${n - 1}.right at center width 900`);
    const src = `plan "Grid" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
    const s = describe(src, { facts: ["egress"] });
    expect(s.ok).toBe(true);
    expect(s.egress).toEqual({ omitted: "budget", exits: [], rooms: [] });
    const { egress: _e, ...rest } = s;
    expect(JSON.stringify(rest)).toBe(JSON.stringify(describe(src)));
  }, 30_000);
});

suite("describe --facts egress on the command line", () => {
  it("prints one line, and the whole building's fact under --level and --select", async () => {
    const text = await runArch(["describe", "examples/two-storey.arch", "--facts", "egress"]);
    expect(text.status).toBe(0);
    expect(text.stdout.trim().split("\n").at(-1)).toBe(
      "egress: 7 room(s), 1 way(s) out: 0 room(s) with a second route that shares no door, 7 with one route, 0 with none (--json for what each room must pass and its routes)",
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
