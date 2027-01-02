/** A lawn beside a stair's head, over flat roofs at a written height: level with one it is a landing, above all of them
 *  it hangs in the air, and where a height is missing nothing is claimed (`src/lint/lawn-ground.ts`). */
import { describe as suite, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

type Box = readonly [x: number, y: number, w: number, h: number];

const UNDER: Box = [-3000, 0, 4500, 1000];
const room = ([x, y, w, h]: Box = UNDER, id = "u") =>
  `room id=${id} at (${x},${y}) size ${w}x${h} label "Hall" uses hall\n`;
const roof = (clause: string, [x, y, w, h]: Box = UNDER, extra = "") =>
  `roof polygon (${x},${y}) ${extra}(${x + w},${y}) (${x + w},${y + h}) (${x},${y + h}) ${clause}\n`;

interface Parts {
  low?: string;
  mid?: string;
  top?: string;
  /** The storey heights as written; an empty one is left out. */
  heights?: readonly string[];
  lawn?: string;
  head?: string;
}

/** Floors at 0, 3000 and 5400 mm. The lawn is at the head of the stair on the third, its middle over (500,500). */
const house = ({
  low = "",
  mid = "",
  top = "",
  heights = ["3000", "2400", "3000"],
  lawn,
  head = "",
}: Parts): string => {
  const h = (i: number) => (heights[i] ? ` height ${heights[i]}` : "");
  return `plan "House" {
  units mm
  ${head}
  level 0${h(0)} {
    room id=x at (3000,0) size 3000x4000 label "Hall" uses hall
    ${low}
  }
  level 1${h(1)} {
    room id=r at (3000,0) size 3000x4000 label "Hall" uses hall
    outdoor paving at (0,3800) size 1000x1500
    stair id=s at (0,1000) size 1000x2800 dir up
    ${mid}
  }
  level 2${h(2)} {
    room id=r at (3000,0) size 3000x4000 label "Hall" uses hall
    ${lawn ?? "outdoor lawn at (0,0) size 1000x1000"}
    stair id=s at (0,1000) size 1000x2800 dir down
    ${top}
  }
}
`;
};

const landings = (src: string) => {
  expect(compile(src, { noCache: true }).errors).toEqual([]);
  return lint(src).filter((d) => d.code === "W_STAIR_NO_LANDING");
};
const heights = (level: number, lawn: number, top: number) =>
  `there is no floor (over the floor of level ${level} the lawn is at ${lawn} mm and the flat roof under it at ${top} mm, ${lawn - top} mm lower), where`;

suite("over a lower storey's rooms", () => {
  it.each<[string, Parts, string]>([
    ["the storey below, 400 mm lower", { mid: room() + roof("eaves 2000") }, heights(1, 2400, 2000)],
    ["two storeys down", { low: room() + roof("eaves 3000") }, heights(0, 5400, 3000)],
    ["2 mm lower", { mid: room() + roof("eaves 2398") }, heights(1, 2400, 2398)],
    ["the higher of two roofs", { mid: room() + roof("eaves 1000") + roof("eaves 2100") }, heights(1, 2400, 2100)],
    [
      "the higher of two storeys' roofs",
      { low: room() + roof("eaves 3000"), mid: roof("eaves 1000") },
      heights(1, 2400, 1000),
    ],
    [
      "a ring of walls for the footprint",
      {
        mid: `wall exterior thickness 200 { (-3000,-500) (1500,-500) (1500,900) (-3000,900) close }\n${roof("eaves 2000")}`,
      },
      heights(1, 2400, 2000),
    ],
    [
      "a roof built by a loop, with a corner in the middle of an edge",
      { mid: `${room()}for i in 0..1 {\n${roof("eaves 2000", UNDER, "(0,0) ")}}` },
      heights(1, 2400, 2000),
    ],
  ])("%s is reported", (_, parts, text) => {
    const [found, ...more] = landings(house(parts));
    expect(more).toEqual([]);
    expect(found).toMatchObject({ level: 2 });
    expect(found!.message).toContain(text);
  });

  it.each<[string, Parts]>([
    ["level with it", { mid: room() + roof("eaves 2400") }],
    ["1 mm lower", { mid: room() + roof("eaves 2399") }],
    ["higher", { mid: room() + roof("eaves 2900") }],
    ["a pitched roof", { mid: room() + roof("ridge x pitch 20 eaves 1000") }],
    ["a pitched roof beside a flat one", { mid: room() + roof("eaves 1000") + roof("ridge x pitch 20 eaves 1000") }],
    ["an outline with no height", { mid: room() + roof("") }],
    ["an outline with no height beside a flat roof", { mid: room() + roof("eaves 1000") + roof("") }],
    ["no roof at all", { mid: room() }],
    ["a roof that comes out", { mid: room() + roof("eaves 2000 status demolish") }],
    ["a roof beside the landing", { mid: room() + roof("eaves 2000", [-3000, 0, 3400, 1000]) }],
    ["a storey with no written height", { mid: room() + roof("eaves 2000"), heights: ["3000", "", "3000"] }],
    ["such a storey between", { low: room() + roof("eaves 2000"), heights: ["3000", "", "3000"] }],
    ["a level roof on the storey between", { low: room() + roof("eaves 3000"), mid: roof("eaves 2400") }],
    ["a higher footprint with no roof", { low: room() + roof("eaves 3000"), mid: room() }],
  ])("%s is not", (_, parts) => {
    expect(landings(house(parts))).toEqual([]);
  });

  it("a height missing below the roof changes nothing: only the rise from its own storey counts", () => {
    const parts = { mid: room() + roof("eaves 2000") };
    expect(landings(house({ ...parts, heights: ["", "2400", "3000"] }))[0]!.message).toContain(heights(1, 2400, 2000));
  });
});

suite("over no lower storey's rooms", () => {
  it.each<[string, Parts, number]>([
    ["a roof level with the lawn holds it", { mid: roof("eaves 2400") }, 0],
    ["and so does one written two storeys down", { low: roof("eaves 5400") }, 0],
    ["and one 1 mm off", { mid: roof("eaves 2401") }, 0],
    ["a level one beside a lower one", { mid: roof("eaves 1000") + roof("eaves 2400") }, 0],
    ["a lower roof does not", { mid: roof("eaves 2000") }, 1],
    ["nor a higher one", { mid: roof("eaves 2900") }, 1],
    ["nor one that comes out", { mid: roof("eaves 2400 status demolish") }, 1],
    ["nor one beside the landing", { mid: roof("eaves 2400", [-3000, 0, 3400, 1000]) }, 1],
  ])("%s", (_, parts, count) => {
    const found = landings(house(parts));
    expect(found).toHaveLength(count);
    for (const d of found) {
      expect(d.message).toContain("there is no floor, where");
      expect(d.hints).toHaveLength(1);
    }
  });
});

suite("over no lower storey's rooms, a roof at no known height (RM9.1001)", () => {
  it.each<[string, Parts, number]>([
    ["an outline with no height", { mid: roof("") }, 0],
    ["a pitched roof", { mid: roof("ridge x pitch 20 eaves 1000") }, 0],
    ["a pitched roof, no storey height written", { mid: roof("ridge x pitch 20 eaves 1000"), heights: [] }, 0],
    ["an outline two storeys down", { low: roof("") }, 0],
    ["an outline beside a lower flat roof", { mid: roof("eaves 1000") + roof("") }, 0],
    // Reported until RM9.1001: with a storey's height left out the roof may be level with the lawn, so nothing is known.
    ["a flat roof on a storey with no height", { mid: roof("eaves 2400"), heights: ["3000", "", "3000"] }, 0],
    ["such a storey between it and the lawn", { low: roof("eaves 5400"), heights: ["3000", "", "3000"] }, 0],
    ["a storey with no height below the roof's is not asked", { mid: roof("eaves 2000"), heights: ["", "2400"] }, 1],
    ["an outline that comes out", { mid: roof("status demolish") }, 1],
    ["an outline beside the landing", { mid: roof("", [-3000, 0, 3400, 1000]) }, 1],
    ["an outline on the lawn's own storey", { top: roof("") }, 1],
  ])("%s", (_, parts, count) => {
    expect(landings(house(parts))).toHaveLength(count);
  });

  it("its eaves written in, it is judged by them", () => {
    expect(landings(house({ mid: roof("eaves 2400") }))).toHaveLength(0);
    expect(landings(house({ mid: roof("eaves 2000") }))).toHaveLength(1);
  });

  it("says nothing of a lawn beside the paving at the landing's middle", () => {
    const lawn = "outdoor paving at (0,400) size 1000x600\n    outdoor lawn at (0,0) size 1000x400";
    expect(landings(house({ mid: roof(""), lawn }))).toHaveLength(1);
  });
});

suite("the hints", () => {
  const first = (parts: Parts) => landings(house(parts))[0]!;

  it.each([2000, 1234, 2398])("the quoted height, pasted over `eaves %i`, clears it", (eaves) => {
    for (const storey of ["2400", "2750"]) {
      const at = (n: number | string): Parts => ({
        mid: room() + roof(`eaves ${n}`),
        heights: ["3000", storey, "3000"],
      });
      const hint = first(at(eaves)).hints!.find((h) => h.includes("`eaves"))!;
      expect(hint).toContain(`\`eaves ${storey}\` on the \`roof\` of level 1`);
      expect(landings(house(at(/`eaves (\d+)`/.exec(hint)![1]!)))).toEqual([]);
    }
  });

  it("paving or a deck drawn there clears it too", () => {
    const mid = room() + roof("eaves 2000");
    expect(first({ mid }).hints![0]).toContain("Draw `paving`, a `deck`");
    for (const firm of ["paving", "deck"])
      expect(landings(house({ mid, lawn: `outdoor ${firm} at (0,0) size 1000x1000` }))).toEqual([]);
  });

  it("no height is quoted when the lawn is not what lies at the landing's middle", () => {
    const mid = room() + roof("eaves 2000");
    const found = first({
      mid,
      lawn: "outdoor lawn at (0,0) size 1000x400\n    outdoor water at (0,400) size 1000x600",
    });
    expect(found.message).not.toContain("flat roof");
    expect(found.hints!.join()).not.toContain("eaves");
  });
});

suite("a lawn beside what the landing's middle stands on", () => {
  const PAVING = "outdoor paving at (0,400) size 1000x600\n    outdoor lawn at (0,0) size 1000x400";
  const LOW = roof("eaves 2000", [-3000, 400, 4500, 600]);
  const LEVEL = roof("eaves 2400", [-3000, 0, 4500, 400]);

  it.each([
    ["with the roof under the lawn level with it", LOW + LEVEL],
    ["with no roof under the lawn", LOW],
  ])("the roof under paving says nothing of the lawn beyond it, %s", (_, roofs) => {
    expect(landings(house({ mid: room() + roofs, lawn: PAVING }))).toEqual([]);
  });

  it("nor does one level with the floor hold up a lawn over nothing", () => {
    const found = landings(house({ mid: roof("eaves 2400"), lawn: PAVING }));
    expect(found).toHaveLength(1);
    expect(found[0]!.message).toContain("the floor ends 600 mm past the top step, where");
  });

  it.each(["paving first", "lawn first"])("on the line between the two, no lawn is on top: %s", (order) => {
    const ground = ["outdoor paving at (0,500) size 1000x500", "outdoor lawn at (0,0) size 1000x500"];
    const lawn = (order === "paving first" ? ground : [...ground].reverse()).join("\n    ");
    const under: Box = [-3000, 500, 4500, 500];
    expect(landings(house({ mid: room() + roof("eaves 2000", under), lawn }))).toEqual([]);
    const over = landings(house({ mid: roof("eaves 2400", under), lawn }));
    expect(over).toHaveLength(1);
    expect(over[0]!.message).toContain("the floor ends 500 mm past the top step, where");
  });

  it("on the edge between two lawns alone, a lawn is", () => {
    const lawn = "outdoor lawn at (0,500) size 1000x500\n    outdoor lawn at (0,0) size 1000x500";
    expect(landings(house({ mid: room() + roof("eaves 2000"), lawn }))[0]!.message).toContain(heights(1, 2400, 2000));
  });

  it("nor a room drawn over the lawn", () => {
    const plan = (indoors: string) =>
      house({
        mid: room() + roof("eaves 2000"),
        top: `room id=bay at (0,400) size 1000x${indoors} label "Hall" uses hall`,
      });
    expect(landings(plan("600"))).toEqual([]);
  });

  it("the lawn drawn last over the paving is what lies there", () => {
    const over = "outdoor paving at (0,0) size 1000x1000\n    outdoor lawn at (0,0) size 1000x1000";
    expect(landings(house({ mid: room() + roof("eaves 2000"), lawn: over }))[0]!.message).toContain(
      heights(1, 2400, 2000),
    );
  });
});

suite("heights that are not whole millimetres", () => {
  const at = (eaves: string): Parts => ({
    mid: room() + roof(`eaves ${eaves}`),
    heights: ["3000", "2438.4", "3000"],
  });
  it("the difference is that of the two figures printed, and the hint keeps the decimals", () => {
    const [found] = landings(house(at("2133.6")));
    expect(found!.message).toContain("the lawn is at 2438 mm and the flat roof under it at 2134 mm, 304 mm lower)");
    expect(found!.hints![1]).toContain("`eaves 2438.4`");
    expect(landings(house(at("2438.4")))).toEqual([]);
  });
});

suite("turned and mirrored", () => {
  /** Where `place … at (0,0)` with each turn puts a point; a roof, which no component may hold, is written there. */
  const TURNS: readonly [turn: string, to: (x: number, y: number) => readonly [number, number]][] = [
    ["", (x, y) => [x, y]],
    [" rotate 90", (x, y) => [-y, x]],
    [" rotate 180", (x, y) => [-x, -y]],
    [" rotate 270", (x, y) => [y, -x]],
    [" mirror x", (x, y) => [-x, y]],
    [" mirror y", (x, y) => [x, -y]],
    [" rotate 90 mirror x", (x, y) => [-y, -x]],
    [" rotate 90 mirror y", (x, y) => [y, x]],
  ];

  it.each(TURNS)("place%s", (turn, to) => {
    const plan = (hall: boolean, eaves: number, ground = "outdoor lawn at (0,0) size 1000x1000", y = 0) => {
      const corners = [
        [-3000, y],
        [1500, y],
        [1500, 1000],
        [-3000, 1000],
      ].map(([px, py]) => `(${to(px!, py!).join(",")})`);
      return `plan "P" {
  units mm
  component mid() {
    room id=r at (3000,0) size 3000x4000 label "Hall" uses hall
    outdoor paving at (0,3800) size 1000x1500
    stair id=s at (0,1000) size 1000x2800 dir up
    ${hall ? room() : ""}
  }
  component top() {
    room id=r at (3000,0) size 3000x4000 label "Hall" uses hall
    ${ground}
    stair id=s at (0,1000) size 1000x2800 dir down
  }
  level 1 height 2400 {
    place mid() as g at (0,0)${turn}
    roof polygon ${corners.join(" ")} eaves ${eaves}
  }
  level 2 height 3000 { place top() as g at (0,0)${turn} }
}
`;
    };
    expect(landings(plan(true, 2400))).toEqual([]);
    expect(landings(plan(true, 2000))[0]!.message).toContain(heights(1, 2400, 2000));
    expect(landings(plan(false, 2400))).toEqual([]);
    expect(landings(plan(false, 2000))[0]!.message).toContain("there is no floor, where");
    const beside = "outdoor paving at (0,400) size 1000x600\n    outdoor lawn at (0,0) size 1000x400";
    expect(landings(plan(true, 2000, beside, 400))).toEqual([]);
  });
});
