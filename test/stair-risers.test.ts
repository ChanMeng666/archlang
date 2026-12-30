/**
 * `flight … risers <n>` (card RM9.501, #2262, #2261): the risers of one flight, written down, and the
 * flight of a single tread it allows. The numbers are worked by hand from the two stairs reported:
 * 11 + 2 + 2 = 15 risers of 183 mm (#2262), and 6 + 7 = 13 up 2350 mm (#2261, the design note's table).
 */
import { describe as group, expect, it } from "vitest";
import { compile, describe, type Diagnostic, format, lint, resolvePlan, treadCount } from "../src/index.js";
import type { RStair } from "../src/ir.js";
import { MAX_FLIGHT_RISERS } from "../src/elements/vertical-glyphs.js";
import { drawnRisers, drawnTreads } from "../src/stair-rise.js";
import { D4_ELEMENTS, canonPrim, frameFor, sceneOf, transformPrim, witnessPair } from "./helpers/d4-oracle.js";
import { hallBody } from "./tables/block-stair-plans.js";
import { verticalsOf } from "../src/vertical.js";

/** 11 + 2 + 2: two level corner landings, a single tread after each; `counts` are written per flight. */
const block = (
  dir: "up" | "down",
  counts = [11, 2, 2] as readonly (number | string | null)[],
  runs = [2600, 260, 260],
) => {
  const n = (i: number) => (counts[i] === null ? "" : ` risers ${counts[i]}`);
  const x = 2000 + runs[1]!;
  return `stair id=st dir ${dir} width 1000 {
      flight at (1000,2000) size 1000x${runs[0]}${n(0)}
      landing at (1000,1000) size 1000x1000
      flight at (2000,1000) size ${runs[1]}x1000${n(1)}
      landing at (${x},1000) size 1000x1000
      flight at (${x},2000) size 1000x${runs[2]}${n(2)}
    }`;
};
const hall = (id: string) =>
  `wall id=w${id} exterior thickness 200 { (0,0) (7000,0) (7000,8000) (0,8000) close }
    room id=r${id} at (0,0) size 7000x8000 label "Hall ${id}" uses hall`;
/** Two storeys with the stair on both. `height` null: the plan writes none. */
const house = (up: string, down: string, height: number | null = 2745) => `plan "House" {
  units mm
  level 1 "G" ${height === null ? "" : `height ${height} `}{
    ${hall("1")}
    door id=d at (6000,8000) width 900 wall w1
    ${up}
  }
  level 2 "U" {
    ${hall("2")}
    void id=v polygon (1000,1000) (3260,1000) (3260,2260) (2000,2260) (2000,4600) (1000,4600)
    ${down}
  }
}
`;
const CORNERS = house(block("up"), block("down"));

/** #2261's apartment house: the front door on the landing, 6 + 7 risers up 2350 mm. */
const REPORTED = `plan "Reported" {
  units mm
  datum level 0
  level -1 "Basement" height 2350 {
    wall id=n exterior thickness 300 { (8000,150) (11000,150) }
    room id=b at (8000,150) size 3000x5000 label "Cellar" uses circulation
    stair id=st6 dir up width 1000 {
      flight at (8300,2000) size 1000x1560 risers 6
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560 risers 7
    }
    door id=front at (9430,150) width 1010 wall n on st6.landing swing inward
  }
  level 0 "Ground" height 2750 {
    room id=g at (8000,150) size 3000x5000 label "Hall" uses circulation
    stair id=st6 dir down width 1000 {
      flight at (8300,2000) size 1000x1560 risers 6
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560 risers 7
    }
  }
}
`;

const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const stairsOf = (src: string, level = 0) => {
  const s = describe(src, { facts: ["stairs"] }) as unknown as {
    stairs: Record<string, unknown>[];
    levels?: { stairs: Record<string, unknown>[] }[];
  };
  return (s.levels?.[level]?.stairs ?? s.stairs)[0]!;
};
const STEEP = "W_STAIR_TOO_STEEP";
const HIGH = "W_STAIR_RISER_TOO_HIGH";
const SHAFT = "W_SHAFT_FOOTPRINT_MISMATCH";
const of = (src: string, ...codes: string[]): Diagnostic[] => lint(src).filter((d) => codes.includes(d.code!));
/** Apply a hint's every "from `x` to `y`" to the source, both storeys. */
const paste = (src: string, hint: string): string => {
  let out = src;
  let n = 0;
  for (const part of hint.split("from `").slice(1)) {
    const [a, , b] = part.split("`");
    expect(out).toContain(a!);
    out = out.replaceAll(a!, b!);
    n++;
  }
  expect(n).toBeGreaterThan(0);
  return out;
};

group("a flight's written risers", () => {
  it("11 + 2 + 2 compiles, draws no error and no warning of a stair rule, and shares 2745 mm by 15", () => {
    expect(errors(CORNERS)).toEqual([]);
    expect(lint(CORNERS).filter((d) => /STAIR|SHAFT/.test(d.code ?? ""))).toEqual([]);
    const up = stairsOf(CORNERS);
    expect(up).toMatchObject({ treads: 12, risers: 15, riser_mm: 183 });
    expect(up.flights).toEqual([
      { treads: 10, risers: 11 },
      { treads: 1, risers: 2 },
      { treads: 1, risers: 2 },
    ]);
    expect(up.landings).toEqual([
      { risers: 0, after_riser: 11, level_mm: 2013 },
      { risers: 0, after_riser: 13, level_mm: 2379 },
    ]);
  });

  it("the stop coming down counts in climbing order too", () => {
    const down = stairsOf(CORNERS, 1);
    expect(down).toMatchObject({ dir: "down", treads: 12, risers: 15 });
    expect(down.landings).toMatchObject([{ after_riser: 11 }, { after_riser: 13 }]);
  });

  it("without the clause the same flights draw 9 + 2 + 2 treads, as before", () => {
    const up = stairsOf(house(block("up", [null, null, null]), block("down", [null, null, null])));
    expect((up.flights as { treads: number }[]).map((f) => f.treads)).toEqual([9, 2, 2]);
  });

  it("one flight may write it and the others leave it to their run", () => {
    const up = stairsOf(house(block("up", [null, 2, null]), block("down", [null, 2, null])));
    expect((up.flights as { treads: number }[]).map((f) => f.treads)).toEqual([9, 1, 2]);
  });

  it("6 + 7 up 2350 mm: the landing, and the door on it, stand 1084.615 above the floor (#2261)", () => {
    expect(errors(REPORTED)).toEqual([]);
    const s = describe(REPORTED, { facts: ["stairs"] }) as unknown as {
      levels: { stairs: { risers: number; landings: object[] }[]; doors: object[] }[];
    };
    const [cellar] = s.levels;
    expect(cellar!.stairs[0]!.risers).toBe(13);
    expect(cellar!.stairs[0]!.landings).toEqual([{ risers: 0, after_riser: 6, level_mm: -1265.385 }]);
    expect(cellar!.doors[0]).toMatchObject({
      on: { stair: "st6", landing: 1 },
      sill: 1084.615,
      head: 3184.615,
      level: -1265.385,
    });
    // The count moves the door: 7 + 7, what the run alone draws, puts it at 1175.
    const drawn = describe(REPORTED.replaceAll(" risers 6", "").replaceAll(" risers 7", "")) as typeof s;
    expect(drawn.levels[0]!.doors[0]).toMatchObject({ sill: 1175 });
  });

  it("a count may be an expression, and `format` keeps it", () => {
    const src = CORNERS.replace("units mm", "units mm\n  let n = 10").replaceAll("risers 11", "risers n + 1");
    expect(errors(src)).toEqual([]);
    expect(stairsOf(src).risers).toBe(15);
    const f = format(src);
    expect(f).toContain("risers n + 1");
    expect(f).toContain("size 260x1000 risers 2");
    expect(format(f)).toBe(f);
    expect(compile(f).svg).toBe(compile(src).svg);
  });

  it("the tread lines are the count: 9 inside the first flight, none inside a single tread", () => {
    const one = `plan "P" {\n  ${block("up")}\n}`;
    const lines = (y0: number, y1: number, x0: number, x1: number) =>
      sceneOf(one).nodes.filter(
        ({ prim: p, elementKind }) =>
          elementKind === "stair" &&
          p.t === "line" &&
          p.a.y === p.b.y &&
          p.a.y > y0 &&
          p.a.y < y1 &&
          p.a.x === x0 &&
          p.b.x === x1,
      );
    const ys = lines(2000, 4600, 1000, 2000).map(({ prim: p }) => (p.t === "line" ? p.a.y : 0));
    // 260 mm apart from the foot; the break line's band omits those nearest the middle (3300).
    expect(ys.length).toBeGreaterThan(0);
    for (const y of ys) expect((4600 - y) % 260).toBeCloseTo(0, 6);
    expect(lines(2000, 2260, 2260, 3260)).toEqual([]);
  });

  for (const dir of ["up", "down"] as const)
    for (const g of D4_ELEMENTS)
      it(`dir ${dir} × ${g.name}: a placed stair keeps its counts and draws the image`, () => {
        const f = frameFor(g, 50);
        const { p0: plain, gP: placed } = witnessPair(hallBody(`    ${block(dir)}`), g, { fixedSheet: true });
        const stair = verticalsOf(resolvePlan(placed).ir!)[0] as RStair;
        expect([drawnTreads(stair), drawnRisers(stair)]).toEqual([[10, 1, 1], 15]);
        const prims = (src: string, through = false) =>
          sceneOf(src)
            .nodes.filter((n) => n.elementKind === "stair" && n.prim.t === "line")
            .map((n) => canonPrim(through ? transformPrim(f, n.prim) : n.prim))
            .sort();
        expect(prims(placed)).toEqual(prims(plain, true));
      });
});

group("symmetry", () => {
  const pair = (left: string, right: string) => `plan "Pair" {
  component a() {
    ${left}
  }
  component b() {
    ${right}
  }
  place a() as l at (0,0)
  place b() as r at (12000,0) mirror x
}`;
  const full = (left: readonly (number | null)[], right: readonly (number | null)[]) =>
    describe(pair(block("up", left), block("up", right)), { facts: ["symmetry"] }).symmetry!.layers.full!.group;

  it("mirrored flights are a pair only where they draw the same treads", () => {
    expect(full([null, 2, 2], [null, 2, 2])).toBe("D1");
    expect(full([11, 2, 2], [11, 2, 2])).toBe("D1");
    expect(full([11, 2, 2], [12, 2, 2])).toBe("C1");
    expect(full([11, 2, 2], [null, 2, 2])).toBe("C1");
    expect(full([10, 2, 2], [null, 2, 2])).toBe("D1"); // 10 is what the run draws
  });
});

group("what is refused", () => {
  const one = (n: string) => `plan "P" {\n  ${block("up", [11, n, 2])}\n}`;
  it.each([["1"], ["0"], ["-3"], ["2.5"], [String(MAX_FLIGHT_RISERS + 1)], ["50000"]])("risers %s", (n) => {
    const [d, ...more] = errors(one(n.startsWith("-") ? `(${n})` : n));
    expect(more).toEqual([]);
    expect(d!.code).toBe("E_STAIR_PIECES");
    expect(d!.message).toContain("flight 2 takes `risers` 2 to 1101");
  });

  it("the most a flight may write is accepted", () => {
    expect(MAX_FLIGHT_RISERS).toBe(1101);
    expect(errors(one("1101"))).toEqual([]);
    expect(treadCount(260, 1101)).toBe(1100);
  });

  it("on a landing it is a parse error that says why, and two landings in a row stay refused", () => {
    const [p] = errors(
      one("2").replace("landing at (1000,1000) size 1000x1000", "landing at (1000,1000) size 1000x1000 risers 2"),
    );
    expect(p!.code).toBe("E_PARSE");
    expect(p!.message).toContain("a landing takes none");
    const [q] = errors(
      `plan "P" {\n  stair id=s dir up width 1000 {\n    flight at (0,1000) size 1000x2600 risers 11\n    landing at (0,0) size 1000x1000\n    landing at (1000,0) size 1000x1000\n    flight at (2000,0) size 260x1000 risers 2\n  }\n}`,
    );
    expect(q!.code).toBe("E_STAIR_PIECES");
    expect(q!.message).toContain("must alternate flights and landings");
  });
});

group("lint reads the written count", () => {
  const both = (counts: readonly number[], runs?: number[], height = 2745) =>
    house(block("up", counts, runs), block("down", counts, runs), height);

  it("too few risers: the hint writes more, asks no length the run already has, and clears it", () => {
    // 9 + 2 + 2 = 13 risers of 211; at 3000 mm they are 231, and 14 are needed.
    const src = both([9, 2, 2], undefined, 3000);
    const [d, ...more] = of(src, HIGH, STEEP);
    expect(more).toEqual([]);
    expect(d!.code).toBe(HIGH);
    expect(d!.message).toContain("the count written on each flight");
    expect(d!.message).not.toContain("280");
    expect(d!.hints![0]).toContain(
      "`flight at (1000,2000) size 1000x2600 risers 9` to `flight at (1000,2000) size 1000x2600 risers 10`",
    );
    expect(of(paste(src, d!.hints![0]!), HIGH, STEEP, SHAFT)).toEqual([]);
  });

  it("too few risers on a full run: the flight that can grow is lengthened with its count", () => {
    const src = both([11, 2, 2], [2200, 220, 220], 3500); // 15 of 233; 16 needed
    const [d] = of(src, HIGH, STEEP);
    expect(d!.hints![0]).toContain("size 1000x2420 risers 12`");
    expect(of(paste(src, d!.hints![0]!), HIGH, STEEP, SHAFT)).toEqual([]);
  });

  it("a count its run cannot hold is too steep, though the riser is low, and the hint clears it", () => {
    const src = both([20, 2, 2]);
    const [d, ...more] = of(src, HIGH, STEEP);
    expect(more).toEqual([]);
    expect(d!.code).toBe(STEEP);
    expect(d!.message).toContain("flight 1 climbs 20 risers on its 2600 mm run, 19 treads of 136.84 mm");
    expect(d!.hints!.at(-1)).toContain("from 2600 mm to at least 4180 mm");
    expect(d!.hints!.join(" ")).not.toContain("update each written");
    expect(of(paste(src, d!.hints![0]!), HIGH, STEEP, SHAFT)).toEqual([]);
    // The other hint: the length that keeps the count.
    const kept = src.replaceAll("1000x2600", "1000x4180").replaceAll("8000", "9000");
    expect(of(kept, HIGH, STEEP)).toEqual([]);
  });

  it("a going of exactly the least passes, a millimetre under does not", () => {
    expect(of(both([11, 2, 2], [2200, 220, 220]), HIGH, STEEP)).toEqual([]);
    expect(of(both([11, 2, 2], [2199, 220, 220]), STEEP)).toHaveLength(1);
    const [d] = of(both([11, 2, 2], [2600, 219, 260]), STEEP);
    expect(d!.message).toContain("flight 2 climbs 2 risers on its 219 mm run, one tread of 219 mm");
    // Between two landings it cannot grow alone, so only the length is named.
    expect(d!.hints).toHaveLength(1);
    expect(d!.hints![0]).toContain("Lengthen flight 2 of `st` from 219 mm to at least 220 mm");
    expect(d!.hints!.join(" ")).not.toContain("update each written");
  });

  it("asks to match upper counts only when a lengthened flight draws its count from the run", () => {
    const runs = [2600, 219, 260];
    const written = house(block("up", [null, 2, 2], runs), block("down", [10, 2, 2], runs));
    const [fixed] = of(written, STEEP);
    expect(fixed!.hints![0]).toContain("Lengthen flight 2");
    expect(fixed!.hints!.join(" ")).not.toContain("update each written");

    const implied = house(block("up", [11, null, 2]), block("down", [11, 3, 2]));
    const [drawn] = of(implied, STEEP);
    expect(drawn!.hints![0]).toContain("Lengthen flight 2");
    expect(drawn!.hints![0]).toContain("on level 2 update each written `risers`");

    const same = house(block("up", [11, null, 2]), block("down", [11, null, 2]));
    const [shared] = of(same, STEEP);
    expect(shared!.hints![0]).toContain("Lengthen flight 2");
    expect(shared!.hints!.join(" ")).not.toContain("update each written");
  });

  it("no storey height: neither rule judges it", () => {
    expect(of(house(block("up", [20, 2, 2]), block("down", [20, 2, 2]), null), HIGH, STEEP)).toEqual([]);
  });

  it("in a component the hint names the count, not a statement it cannot quote", () => {
    const src = `plan "P" {\n  height 3000\n  component c() {\n    ${block("up", [9, 2, 2])}\n  }\n  room id=r at (0,0) size 7000x8000 label "Hall"\n  place c() as a at (500,500)\n}`;
    const [d] = of(src, HIGH);
    expect(d!.hints![0]).toContain("On flight 1 of `a.st` write `risers 10` for `risers 9`");
  });

  it("two storeys that draw a flight with other counts are a mismatch; copying the count clears it", () => {
    const [d, ...more] = of(house(block("up"), block("down", [10, 2, 2])), SHAFT);
    expect(more).toEqual([]);
    expect(d!.message).toContain("flight 1 has 11 risers there and 10 here");
    expect(d!.hints![0]).toContain("Write the same `risers` on flight 1 of `st`");
    expect(of(house(block("up"), block("down", [null, null, null])), SHAFT)).toHaveLength(1);
    // A written count and the same count drawn from the run are one stair.
    expect(of(house(block("up", [null, 2, 2]), block("down", [10, 2, 2])), SHAFT)).toEqual([]);
  });

  it("what stands under the stair is read at the risers' height, not along the run", () => {
    // 15 risers of 183: 2 m is reached 10.93 risers up, so landing 1 (after riser 11, 2013 mm) is passed
    // under. By run alone 2 m came 2273 mm along the first flight, on its 9th riser's tread.
    const at = (y: number) =>
      of(
        house(`${block("up")}\n    furniture wardrobe id=f at (1100,${y}) size 700x600`, block("down")),
        "W_FURNITURE_ON_STAIR",
      ).length;
    expect(at(1200)).toBe(0); // under the landing
    expect(at(2050)).toBe(1); // under the head of flight 1, below 2 m from y 2017 down
    expect(at(1410)).toBe(0); // y 2010 at its lower edge, just past the line
    // With 9 + 3 + 3 landing 1 stands after riser 9, 1647 mm: in the way whole.
    const low = house(
      `${block("up", [9, 3, 3], [2600, 520, 520])}\n    furniture wardrobe id=f at (1100,1200) size 700x600`,
      block("down", [9, 3, 3], [2600, 520, 520]),
    );
    expect(of(low, "W_FURNITURE_ON_STAIR")).toHaveLength(1);
  });

  it("`clearances` asks the run the written treads need", () => {
    const min = (src: string) =>
      (
        describe(src, { facts: ["clearances"] }) as unknown as {
          levels: { clearances: { stairs: { run_mm: number; min_run_mm: number }[] } }[];
        }
      ).levels[0]!.clearances.stairs[0]!;
    const steep = min(both([20, 2, 2]));
    expect(steep.min_run_mm).toBe(4180 + 260 + 260);
    const fine = min(both([11, 2, 2]));
    expect(fine.min_run_mm).toBeLessThanOrEqual(fine.run_mm);
  });
});

/** The stair of #2262 at its measured sizes, up 2750 mm, drawn on both storeys; `counts` null: none written. */
const measured = (counts: readonly [number, number, number] | null) => {
  const n = (i: number) => (counts === null ? "" : ` risers ${counts[i]}`);
  const st = (dir: string) => `stair id=st dir ${dir} width 1110 {
      flight at (0,0) size 1110x2630${n(0)}
      landing at (0,2630) size 1110x1110
      flight at (1110,2630) size 360x1110${n(1)}
      landing at (1470,2630) size 1110x1110
      flight at (1470,2360) size 1110x270${n(2)}
    }`;
  const level = (k: number, height: number, rest: string) => `level ${k} "L${k}" height ${height} {
    wall id=w${k} exterior thickness 200 { (-100,-2000) (6000,-2000) (6000,3840) (-100,3840) close }
    room id=r${k} at (-100,-2000) size 6100x5840 label "Hall ${k}" uses hall
    ${rest}
  }`;
  return `plan "Measured" {
  ${level(1, 2750, `door id=d at (5000,-2000) width 900 wall w1\n    ${st("up")}`)}
  ${level(2, 2600, `void id=v polygon (0,0) (1110,0) (1110,2360) (2580,2360) (2580,3740) (0,3740)\n    ${st("down")}`)}
}
`;
};

group("the stair of #2262 at its measured sizes", () => {
  const stairWarnings = (src: string) => lint(src).filter((d) => /STAIR|SHAFT/.test(d.code ?? ""));

  it("11 + 2 + 2 up 2750 mm: 15 risers of 183.3, landings at 2017 and 2383, no stair warning", () => {
    const src = measured([11, 2, 2]);
    expect(errors(src)).toEqual([]);
    expect(stairWarnings(src)).toEqual([]);
    expect(stairsOf(src)).toMatchObject({
      treads: 12,
      risers: 15,
      riser_mm: 183.333, // 2750 / 15
      landings: [
        { after_riser: 11, level_mm: 2016.667 }, // 11 × 2750 / 15
        { after_riser: 13, level_mm: 2383.333 }, // 13 × 2750 / 15
      ],
    });
    expect(stairsOf(src, 1)).toMatchObject({ dir: "down", treads: 12, risers: 15 });
  });

  it("with no `risers` its runs still draw 16, and the landings stand at 1719 and 2234", () => {
    const src = measured(null);
    expect(errors(src)).toEqual([]);
    expect(stairsOf(src)).toMatchObject({
      risers: 16,
      landings: [
        { after_riser: 10, level_mm: 1718.75 }, // 10 × 2750 / 16
        { after_riser: 13, level_mm: 2234.375 }, // 13 × 2750 / 16
      ],
    });
  });
});

/** A stair of two climbs, 6 + 7 up 2350 mm and then `on` up 2750 mm: the middle storey climbs on. */
const threeStoreys = (on: readonly [number, number], top: readonly [number, number] = on, middleHall = 5000) => {
  const st = (dir: string, [a, b]: readonly number[]) => `stair id=st dir ${dir} width 1000 {
      flight at (1000,2400) size 1000x1960 risers ${a}
      landing at (1000,1400) size 2200x1000
      flight at (2200,2400) size 1000x1960 risers ${b}
    }`;
  const level = (n: number, height: number, depth: number, stair: string) => `level ${n} "L${n}" height ${height} {
    wall id=w${n + 1} exterior thickness 200 { (0,0) (7000,0) (7000,${depth}) (0,${depth}) close }
    room id=r${n + 1} at (0,0) size 7000x${depth} label "Hall ${n}" uses hall
    ${n > -1 ? `void id=v${n + 1} at (1000,1400) size 2200x2960` : ""}
    ${stair}
  }`;
  return `plan "Three" {
  datum level 0
  ${level(-1, 2350, 8000, st("up", [6, 7]))}
  ${level(0, 2750, middleHall, st("up", on))}
  ${level(1, 2600, 8000, st("down", top))}
}
`;
};

group("a stair that climbs on through a middle storey", () => {
  it("two climbs may count their steps differently: no mismatch, and no warning asks one to copy the other", () => {
    const src = threeStoreys([8, 8], [8, 8], 8000);
    expect(errors(src)).toEqual([]);
    expect(of(src, SHAFT, HIGH, STEEP)).toEqual([]);
    expect([0, 1].map((l) => stairsOf(src, l)).map((s) => [s.risers, s.riser_mm])).toEqual([
      [13, 180.769],
      [16, 171.875],
    ]);
  });

  it("the head of the climb below is still measured on the middle storey", () => {
    // Flight 2 ends at y 4360; a hall 5000 deep leaves 540 mm to its wall's face, of the 1000 needed.
    const heads = (src: string) =>
      lint(src).filter((d) => d.code === "W_STAIR_NO_LANDING" && d.level === 0 && d.message.includes("540 mm"));
    const same = heads(threeStoreys([6, 7]));
    expect(same.length).toBeGreaterThan(0);
    expect(heads(threeStoreys([8, 8])).map((d) => d.message)).toEqual(same.map((d) => d.message));
  });

  it("the two stops of the upper climb still owe each other the count", () => {
    const [d, ...more] = of(threeStoreys([8, 8], [8, 7], 8000), SHAFT);
    expect(more).toEqual([]);
    expect(d!.level).toBe(1);
    expect(d!.message).toContain("flight 2 has 8 risers there and 7 here");
  });

  it("a hint to write more risers keeps to the climb it is about", () => {
    const [d, ...more] = of(threeStoreys([6, 6], [6, 6], 8000), HIGH); // 12 of 229; 13 needed
    expect(more).toEqual([]);
    expect(d!.level).toBe(0);
    expect(d!.hints![0]).toContain("the `risers` only on the two storeys this climb joins");
    expect(of(threeStoreys([7, 6], [7, 6], 8000), HIGH, STEEP, SHAFT)).toEqual([]);
  });
});

group("the length that keeps a count is offered only where that count climbs the storey", () => {
  const both = (counts: readonly number[], runs: number[], height: number) =>
    house(block("up", counts, runs), block("down", counts, runs), height);

  it.each([
    [
      "15 risers up 3400 mm",
      [11, 2, 2],
      [2600, 219, 260],
      3400,
      "the 15 risers drawn climb the 3400 mm storey at about 227 mm each, and it takes at least 16",
    ],
    [
      "8 risers up 2745 mm",
      [4, 2, 2],
      [600, 260, 260],
      2745,
      "the 8 risers drawn climb the 2745 mm storey at about 343 mm each, and it takes at least 13",
    ],
  ] as const)("%s: the hint says more risers are needed", (_name, counts, runs, height, says) => {
    const src = both(counts, [...runs], height);
    const [d, ...more] = of(src, HIGH, STEEP);
    expect(more).toEqual([]);
    expect(d!.code).toBe(STEEP);
    expect(d!.hints!.join("\n")).toContain(says);
    expect(d!.hints!.join("\n")).not.toContain("if the risers were counted");
    expect(d!.hints).toHaveLength(2);
    const first = d!.hints![0]!;
    if (height === 3400) {
      // Flight 2 is trapped between landings. The old hint gave no pasteable edit:
      // even moving the next pieces for a 220 mm going still leaves only 15 risers.
      expect(first).toContain("Replan `st` to meet both the going and riser limits");
      expect(first).not.toContain("from `");
      const longer = both(counts, [2600, 220, 260], height);
      expect(errors(longer)).toEqual([]);
      expect(of(longer, HIGH, STEEP, SHAFT).map((x) => x.code)).toEqual([HIGH]);
    } else {
      expect(first).toContain("to `flight at (1000,2000) size 1000x1760 risers 9`");
      const fixed = paste(src, first);
      expect(errors(fixed)).toEqual([]);
      expect(of(fixed, HIGH, STEEP, SHAFT)).toEqual([]);
    }
  });

  it("under a pitch cap it says the storey asks a longer run still, and only then", () => {
    const src = both([13, 2, 2], [2600, 260, 260], 3000);
    const second = (rules: object) => {
      const d = lint(src, { ruleset: rules }).find((x) => x.code === STEEP)!;
      return d.hints!.at(-1)!;
    };
    expect(second({})).not.toContain("longer run still");
    expect(second({ stairMaxPitchRatio: 0.6 })).toContain("the storey's own limits then ask for a longer run still");
  });
});

group("the work a count may ask for", () => {
  it("many flights at the most risers stay inside the drawing budget, and lint ends", () => {
    const stair = (i: number) => `stair id=s${i} dir up width 1000 {
      flight at (${i * 4000},2000) size 1000x2600 risers 1101
      landing at (${i * 4000},1000) size 1000x1000
      flight at (${i * 4000 + 1000},1000) size 260x1000 risers 1101
    }`;
    const src = `plan "Many" {\n  height 3000\n  ${Array.from({ length: 1000 }, (_, i) => stair(i)).join("\n  ")}\n}`;
    expect(errors(src).map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    expect(of(src, STEEP)).toHaveLength(1000);
  }, 30_000);
});
