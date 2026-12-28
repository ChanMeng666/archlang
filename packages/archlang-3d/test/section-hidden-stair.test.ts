/** RM9.655. The fixture is the .arch block posted verbatim by SunboX in issue #2545. */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { adaptPlan, drawView, MAX_VIEW_LOOKS, type ViewAsk } from "../src/index.js";
import { collectMesh } from "../src/mesh/build.js";
import type { Solid } from "../src/mesh/solids.js";
import { sizeAdvice } from "../src/section/draw.js";
import { bandsOf, type PreparedView, rawEnvelope, type View, viewLooks } from "../src/section/envelope.js";
import { leftOutOf } from "../src/section/foot.js";
import { hideStairs } from "../src/section/hidden.js";
import { footedLooks, type Meter } from "../src/section/sloped.js";
import { sectionView, withRoofs } from "../src/section/view.js";

const HOUSE = readFileSync(new URL("./fixtures/issue-2545.arch", import.meta.url), "utf8");
const BARE = HOUSE.replace(/^ *(stair|void) .*\n/gm, "");
const CUTS = HOUSE.replace(
  "north up",
  `north up
  section A (1500,-1000)->(1500,9000) look east
  section B (-1000,4000)->(43000,4000) look north`,
);
const EAST: View = { kind: "elevation", look: "left" };
const WEST: View = { kind: "elevation", look: "right" };
const ALONG: View = { kind: "section", look: "right", at: 1_500_000 };

function built(src: string) {
  const p = adaptPlan(src);
  if (!p.ok) throw new Error(p.refusal.message);
  const of = withRoofs(collectMesh(p.scene));
  if (!of) throw new Error("missing pitched roof");
  return of;
}

function draw(src: string, ask: ViewAsk) {
  const r = drawView(src, ask);
  if (!r.ok) throw new Error(r.refusal.message);
  return r;
}

// The adapter needs a wall. This one stands clear of the stair and does not cover it.
const OPEN = `plan "Exposed stair" {
  units mm
  level 0 height 2600 slab 200 {
    wall exterior thickness 200 { (0,0) (10000,0) }
    stair id=st at (1000,3000) size 1000x3750 dir up
    fence picket { (12000,6550) (30200,6750) }
    fence picket { (12200,6550) (30400,6750) }
    fence picket { (12400,6550) (30600,6750) }
  }
  level 1 height 2600 slab 200 {
    void at (1000,3000) size 1000x3750
    stair id=st at (1000,3000) size 1000x3750 dir down
  }
}`;

const WINDOWS = Array.from({ length: 4 }, (_, i) =>
  [1500 + 2000 * i, 29000 + 1700 * i]
    .map((at, side) => {
      const j = i * 2 + side;
      return `    window on w at ${at} width 1000 sill ${500 + 77 * j} head ${1950 + 75 * j}`;
    })
    .join("\n"),
).join("\n");
const STOREYS = [0, 1, 2]
  .map(
    (i) => `  level ${i} height 2600 slab 200 {
    wall id=w exterior thickness 400 { (0,0) (10000,0) (10000,8000) (0,8000) close }
    room at (0,0) size 10000x8000 label "Level ${i}"
${WINDOWS}
    ${i === 0 ? "fence id=f picket { (12000,1000) (42000,7000) }" : ""}
    ${i < 2 ? `stair id=s${i} at (${1000 + i * 2000},3000) size 1000x3750 dir up` : ""}
    ${
      i > 0
        ? `void at (${1000 + (i - 1) * 2000},3000) size 1000x3750
    stair id=s${i - 1} at (${1000 + (i - 1) * 2000},3000) size 1000x3750 dir down`
        : ""
    }
  }`,
  )
  .join("\n");
const TALL = `plan "Two flights" {
  units mm
  north up
${STOREYS}
}`;

function solidsOf(src: string) {
  const p = adaptPlan(src);
  if (!p.ok) throw new Error(p.refusal.message);
  return collectMesh(p.scene).solids;
}

describe("the slanted pickets in #2545", () => {
  it("names the stair and fences when more stairs and more slanted fences take the cut over budget", () => {
    // One more fence took it over until RM9.668, and is drawn since (`near.ts`); this is far over that count too.
    const fenced = (src: string, n: number, to: string) =>
      src.replace(
        "fence id=f",
        `${Array.from({ length: n }, (_, i) => `fence id=g${i} picket { (13000,${987 - 13 * i}) (${to}) }\n    `).join("")}fence id=f`,
      );
    const beside = CUTS.replace(/^ *stair .* dir (up|down)$/gm, (own, dir: string) => {
      const more = (id: string, at: string) =>
        `${dir === "down" ? `\n    void id=v${id} ${at}` : ""}\n    stair id=s${id} ${at} dir ${dir}`;
      return `${own}${more("2", "at (2500,3000) size 1000x3500")}${more("3", "at (4000,3000) size 1000x3380")}`;
    });
    expect(beside.match(/id=s[23]/g)).toHaveLength(4);
    const src = fenced(beside, 2, "43000,6987");
    const ask = { kind: "section", at: "A" } as const;
    const r = drawView(src, ask);
    if (r.ok) throw new Error("expected an oversized section");
    expect(r.refusal.code).toBe("E3D_VIEW_TOO_LARGE");
    expect(r.refusal.message).toMatch(/Stairs.*along a flight.*Fences.*shorter fence/);
    expect(r.refusal.message).not.toMatch(/walls|roofs/i);
    expect(r.refusal.message.length).toBeLessThan(300);
    expect(drawView(fenced(beside, 2, "15000,987"), ask).ok).toBe(true);
    expect(drawView(fenced(CUTS, 1, "43000,6987"), ask).ok).toBe(true);
    expect(drawView(src, { kind: "section", at: "B" }).ok).toBe(true);
  }, 30_000);

  it("keeps the original count without the stair or its opening", () => {
    expect(viewLooks(built(BARE).solids, EAST)).toBe(174_609);
  });

  it("keeps the original price when three picket runs fall inside the stair sweep", () => {
    const solids = solidsOf(OPEN);
    const meter = { work: 0 };
    // e958c28be, before either optimisation. Under the original limit by less than 3%.
    const old = 1_951_333;
    expect(footedLooks(solids, WEST, old, meter)).toBe(old);
    expect(meter.work).toBeLessThanOrEqual(old);
    expect(viewLooks(solids, WEST)).toBe(old);
  });

  it("draws the exposed flight past all three fences from the west", () => {
    expect(draw(OPEN, { kind: "elevation", side: "west" }).assumptions.map((a) => a.rule)).toContain(
      "section-stair-waist-default",
    );
  });

  it("proves both flights hidden despite eight staggered windows on each of three levels", () => {
    const solids = solidsOf(TALL);
    const keys = new Set(solids.filter((s) => s.kind === "stair").map((s) => s.key));
    expect(keys.size).toBe(2);
    const raw = rawEnvelope(solids, WEST);
    expect(raw.solids.some(({ s }) => keys.has(s.key))).toBe(false);
    expect(viewLooks(solids, WEST)).toBeLessThan(MAX_VIEW_LOOKS);
  });

  it("draws the west elevation of the three-storey house with its slanted fence", () => {
    const sheet = draw(TALL, { kind: "elevation", side: "west" });
    expect(sheet.assumptions.map((a) => a.rule)).toContain("section-glass-opaque");
    expect(sheet.assumptions.map((a) => a.rule)).not.toContain("section-omits-stairs");
  });

  it.each(["south", "north", "east", "west"] as const)("draws the %s elevation", (side) => {
    const ask = { kind: "elevation", side } as const;
    const sheet = draw(HOUSE, ask);
    expect(sheet.assumptions.map((a) => a.rule)).toContain("section-roof-buildup-default");
    expect(sheet.assumptions.map((a) => a.rule)).not.toContain("section-omits-stairs");
    if (side === "east" || side === "west") expect(sheet.svg === draw(BARE, ask).svg).toBe(true);
  });

  it.each(["A", "B"])("draws section %s through the steps", (at) => {
    const sheet = draw(CUTS, { kind: "section", at });
    expect(sheet.assumptions.map((a) => a.rule)).toContain("section-stair-waist-default");
  });

  it("keeps all the cut cells and lines across cached stretches, including the far fence", () => {
    // d459309bc's sectionView, which reads the same mesh without the drawing budget guard.
    const of = built(HOUSE);
    const { bands, lines } = sectionView(of, ALONG);
    expect(sha256(JSON.stringify(bands))).toBe("22c83ba3bf9db9a0a49913212a6f29d005b74965125db043f7bb9f353df408ef");
    expect(sha256(JSON.stringify(lines))).toBe("b71a5c5c27914009e6a78a24abc1f54862bb6bf320e4e5e84026110ef0b89cd9");
    expect(bands.some((b) => b.cells.some((c) => c.cut && c.key === "L0/stair:st"))).toBe(true);
    const meter: Required<Meter> = { work: 0, bands: [] };
    const total = footedLooks(of.solids, ALONG, MAX_VIEW_LOOKS, meter);
    // 837,381 looks plus 2,823 saved cells read back across the pieces.
    expect(total).toBe(840_204);
    expect(total).toBeLessThan(MAX_VIEW_LOOKS);
    expect(total).toBeGreaterThanOrEqual(bands.reduce((n, b) => n + b.cells.length, 0));
    expect(meter.bands.length).toBeGreaterThan(30);
    for (const b of meter.bands) {
      expect(b.events).toBeLessThanOrEqual(b.pairs);
      expect(b.work).toBeLessThanOrEqual(b.counted);
    }
    expect(meter.work).toBeLessThanOrEqual(total);
    const early = { work: 0 };
    expect(footedLooks(of.solids, ALONG, 200_000, early)).toBeGreaterThan(200_000);
    expect(early.work).toBeLessThanOrEqual(200_000);
  });

  it("sees a stair through an unglazed window, and shows the glass itself with the pane in place", () => {
    const of = built(HOUSE);
    const pane = "L0/window:w:glass";
    const stair = "L0/stair:st";
    const raw = rawEnvelope(of.solids, EAST);
    expect(raw.solids.some(({ s }) => s.key === stair)).toBe(false);
    expect(bandsOf(raw).some((b) => b.cells.some((c) => c.key === pane))).toBe(true);
    expect(sectionView(of, EAST).assumptions.map((a) => a.rule)).toContain("section-glass-opaque");
    // Isolate the window from the garden. Removing only the fence keeps the stair hidden.
    const house = of.solids.filter((s) => s.kind !== "fence");
    expect(rawEnvelope(house, EAST).solids.some(({ s }) => s.key === stair)).toBe(false);
    const open = rawEnvelope(
      house.filter((s) => s.key !== pane),
      EAST,
    );
    expect(bandsOf(open).some((b) => b.cells.some((c) => c.key === stair))).toBe(true);
    expect(viewLooks(of.solids, EAST)).toBeLessThan(200_000);
  });

  it("only names substantial contributors and keeps the original advice when none is known", () => {
    expect(sizeAdvice({ wall: 8, roof: 14, stair: 1 }, 30)).toMatch(/^Roofs.*Walls/);
    expect(sizeAdvice({ fence: 1 }, 20)).toBe("Fewer walls, or fewer different heights, make it smaller");
  });
});

// Millimetres in the comments, whole micrometres below. A 3 m flight in front of a back wall,
// seen from +y. Changing the screen must change which solids can safely leave the plan.
function block(key: string, x0: number, x1: number, y0: number, y1: number, z0 = 0, z1 = 2_000_000): Solid {
  return {
    key,
    id: key,
    level: 0,
    kind: "wall",
    rings: [
      [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ],
    ],
    z0,
    z1,
  };
}

const FLIGHT: Solid = {
  ...block("L0/stair:s", 0, 3_000_000, 0, 1_000_000),
  kind: "stair",
  foot: { kind: "plane", from: [0, 0], to: [3_000_000, 0], z0: 0, z1: 1_800_000, stair: "L0/stair:s" },
};
const SCREEN = block("front", 0, 3_000_000, 2_000_000, 2_100_000);
const BACK = block("back", -100_000, 3_100_000, -200_000, -100_000);
const SOUTH: View = { kind: "elevation", look: "up" };
const cut = (at: number): View => ({ kind: "section", look: "up", at });

function visible(solids: Solid[], view: View) {
  const raw = rawEnvelope([FLIGHT, BACK, ...solids], view);
  expect(raw.solids.some(({ s }) => s === FLIGHT)).toBe(true);
  expect(bandsOf(raw).some((b) => b.cells.some((c) => c.key === FLIGHT.key))).toBe(true);
}

describe("proof of complete cover", () => {
  it("reserves both counts before handing off the cheaper two-wall drawing", () => {
    // The ordinary count reaches the pair check with 96 reserved: 10 foot reads,
    // 50 phase steps, 12 walk/setup, 4 tracks, 4 corners, 4 faces and 12 sweep
    // steps. Its next 80 pairs plus the 14 still looks would exceed either cap.
    // Hiding the flight costs 30 for the proof, 50 for its phases and 5 to
    // preserve its marks. Only two walls remain, each entering and leaving once.
    const reserved = 96 + 30 + 50 + 5 + 2 * 2;
    const items = [FLIGHT, BACK, SCREEN];
    const short: PreparedView = {};
    const fit: PreparedView = {};
    const meter: Meter = { work: 0, bands: [] };
    expect(footedLooks(items, SOUTH, reserved - 1, meter, {}, short)).toBe(reserved);
    expect(short.draw).toBeUndefined();
    // Ordinary work uses 26 phase steps and three walk steps (no removals),
    // then the proof spends its 85. The reserved wall walk has no moving band.
    const observed = 10 + 26 + (3 + 4) + 4 + 4 + 4 + 12 + 85;
    expect(meter.work).toBe(observed);
    const paid: Meter = { work: 0, bands: [] };
    const costs = {};
    expect(footedLooks(items, SOUTH, reserved, paid, costs, fit)).toBe(reserved);
    expect(paid.work).toBe(observed);
    expect(paid.bands).toEqual([]);
    // Two back faces over three stretches and two front faces over one.
    expect(costs).toEqual({ wall: 2 * 3 + 2 });
    expect(
      fit.draw!()
        .solids.map(({ s }) => s.key)
        .sort(),
    ).toEqual(["back", "front"]);
  });

  it("never refuses at the original price, including a failed or incomplete proof", () => {
    // e958c28be's independent prices in the six directions/cuts below.
    const cases: [Solid[], number[]][] = [
      [
        [FLIGHT, BACK],
        [174, 174, 149, 152, 190, 190],
      ],
      [
        [FLIGHT, { ...SCREEN, kind: "fence" }],
        [176, 176, 152, 149, 150, 204],
      ],
      [
        [FLIGHT, SCREEN],
        [176, 176, 152, 149, 150, 204],
      ],
      [
        [FLIGHT, { ...SCREEN, z1: 1_999_999 }, BACK],
        [250, 230, 177, 177, 204, 290],
      ],
      [
        [FLIGHT, SCREEN, { ...FLIGHT, foot: undefined, z0: -100_000, z1: 0 }],
        [182, 182, 160, 157, 156, 210],
      ],
    ];
    const views: View[] = [SOUTH, { kind: "elevation", look: "down" }, WEST, EAST, cut(500_000), cut(2_500_000)];
    for (const [items, prices] of cases)
      for (const [index, view] of views.entries()) {
        const cap = prices[index]!;
        const meter = { work: 0 };
        const counted = footedLooks(items, view, cap, meter);
        expect(counted).toBeLessThanOrEqual(cap);
        expect(meter.work).toBeLessThanOrEqual(counted);
        expect(viewLooks(items, view)).toBeLessThanOrEqual(cap);
      }
  });

  it("prepays each inspected face, including a face already passed at the same height", () => {
    const items = [
      FLIGHT,
      block("l", 0, 1_000_000, 2_000_000, 2_100_000),
      block("r", 1_000_000, 3_000_000, 2_000_000, 2_100_000),
    ];
    const left = leftOutOf(items)!;
    const charges: number[] = [];
    // Projection, sort, filter, then one height and three face visits.
    // Refuse at the third visit before the complete screen can hide the stair.
    expect(
      hideStairs(items, SOUTH, left, (n) => {
        charges.push(n);
        return charges.length < 11;
      }),
    ).toBeUndefined();
    expect(charges).toEqual([3, 1, 4, 4, 4, 5, 4, 1, 1, 1, 1]);
    expect(left.out.has(FLIGHT)).toBe(false);
  });

  it("joins real faces in width and height, in an elevation and beyond the cut", () => {
    const screens = [
      block("left", 0, 1_000_000, 2_000_000, 2_100_000),
      block("low", 1_000_000, 3_000_000, 2_000_000, 2_100_000, 0, 1_500_000),
      block("high", 1_000_000, 3_000_000, 2_000_000, 2_100_000, 1_500_000),
    ];
    for (const view of [SOUTH, cut(2_500_000)]) {
      const raw = rawEnvelope([...screens, FLIGHT], view);
      expect(raw.solids.some(({ s }) => s === FLIGHT)).toBe(false);
      expect(raw.left).toEqual([]);
      visible(
        screens.map((s) => (s.key === "low" ? { ...s, z1: s.z1 - 1 } : s)),
        view,
      );
    }
  });

  it("retains a flight behind an open doorway, and in front of a wall on the far side", () => {
    visible(
      [
        block("jamb1", 0, 1_000_000, 2_000_000, 2_100_000),
        block("jamb2", 2_000_000, 3_000_000, 2_000_000, 2_100_000),
        { ...block("open", 1_000_000, 2_000_000, 2_000_000, 2_100_000, 1_900_000), kind: "door" },
      ],
      SOUTH,
    );
  });
  it("does not seal a courtyard across a section", () => {
    const yard = block("yard", -500_000, 3_500_000, -500_000, 2_500_000);
    yard.rings.push(...block("air", -250_000, 3_250_000, -250_000, 2_250_000).rings);
    visible([yard], cut(1_500_000));
  });
  it("keeps an outside flight in front of the building", () => visible([], SOUTH));
  it("does not fill between rails", () => visible([{ ...SCREEN, kind: "fence", z0: 900_000, z1: 1_000_000 }], SOUTH));
  it("keeps the part above a low wall", () => visible([{ ...SCREEN, z1: 1_999_999 }], SOUTH));
  it("keeps the cut, the face on it and the sight line beyond the removed wall", () => {
    for (const at of [500_000, 1_000_000, 1_500_000]) visible([SCREEN], cut(at));
  });
  it("never uses a sloping wall, a skylight or a filled door as a proof", () => {
    for (const face of [
      {
        ...SCREEN,
        head: {
          kind: "plane" as const,
          from: [0, 0] as [number, number],
          to: [3_000_000, 0] as [number, number],
          z0: 2_100_000,
          z1: 2_200_000,
        },
      },
      { ...SCREEN, kind: "window" as const, key: "L1/window:w:glass", whole: "L1/roof:r" },
      { ...SCREEN, kind: "door" as const },
      { ...SCREEN, kind: "fence" as const },
    ])
      expect(rawEnvelope([face, FLIGHT], SOUTH).solids.some(({ s }) => s === FLIGHT)).toBe(true);
  });
  it("requires more than the one-micrometre depth tolerance even with complete cover", () => {
    for (const gap of [0, 1, 2]) {
      const screen = block("near", 0, 3_000_000, 900_000, 1_000_000 + gap);
      const raw = rawEnvelope([screen, FLIGHT], SOUTH);
      expect(raw.solids.some(({ s }) => s === FLIGHT)).toBe(gap <= 1);
    }
  });
  it("distinguishes identical stair ids on different levels", () => {
    const key = "L1/stair:s";
    const above: Solid = {
      ...FLIGHT,
      key,
      level: 1,
      z0: 3_000_000,
      z1: 5_000_000,
      foot: { kind: "plane", from: [0, 0], to: [3_000_000, 0], z0: 3_000_000, z1: 4_800_000, stair: key },
    };
    const raw = rawEnvelope([above, SCREEN, FLIGHT], SOUTH);
    expect(raw.solids.filter(({ s }) => s.kind === "stair").map(({ s }) => s.key)).toEqual([key]);
  });
  it("keeps an exposed plinth with the entire stair, and a faulty foot in the ledger", () => {
    const plinth = { ...FLIGHT, foot: undefined, z0: -100_000, z1: 0 };
    visible([SCREEN, plinth], SOUTH);
    const bad: Solid = { ...FLIGHT, foot: { kind: "plane", from: [0, 0], to: [0, 0], z0: 0, z1: 1 } };
    expect(rawEnvelope([bad, SCREEN], SOUTH).left).toMatchObject([{ why: "a plane foot whose from is its to" }]);
  });

  it("keeps a whole phase's snap mark at the cut edge, 2 µm from a post", () => {
    const post = block("post", 2, 100_000, 2_900_000, 3_100_000);
    const view = cut(3_000_000);
    const raw = rawEnvelope([FLIGHT, block("wide", -200_000, 3_200_000, 2_000_000, 2_100_000), post], view);
    expect(raw.solids.some(({ s }) => s === FLIGHT)).toBe(false);
    expect(bandsOf(raw)[0]?.cells.find((c) => c.key === "post")?.u0).toBe(0);
  });

  it("keeps the stair when proving cover would rescan a stack at every height", () => {
    // Full width, 160 different heights. Rechecking both faces of each strip at
    // every height would spend over 25,000 visits on the optional proof alone.
    const strips = Array.from({ length: 160 }, (_, i) => ({
      ...SCREEN,
      z0: i * 12_500,
      z1: (i + 1) * 12_500,
    }));
    const meter = { work: 0 };
    const cost = footedLooks([FLIGHT, ...strips], SOUTH, 20_000, meter);
    expect(cost).toBeLessThan(20_000);
    expect(meter.work).toBeLessThanOrEqual(cost);
    expect(viewLooks([...strips.reverse(), FLIGHT], SOUTH)).toBe(cost);
    expect(rawEnvelope([FLIGHT, ...strips], SOUTH).solids.some(({ s }) => s === FLIGHT)).toBe(true);
  });

  it("pays for the proof before reading any of the screen's corners", () => {
    const meter = { work: 0 };
    // Ten foot checks, two solids, one stair ring and four stair corners. The next four do not fit.
    const screen = {
      ...SCREEN,
      rings: [
        new Proxy(SCREEN.rings[0]!, {
          get(target, name, receiver) {
            if (name === "0") throw new Error("unpaid corner");
            return Reflect.get(target, name, receiver);
          },
        }),
      ],
    };
    expect(footedLooks([FLIGHT, screen], SOUTH, 17, meter)).toBe(21);
    expect(meter.work).toBe(17);
  });
});

describe("stair cover at the edges of faces", () => {
  const oblique = {
    ...SCREEN,
    rings: [
      [
        [0, 1_900_000],
        [3_000_000, 800_000],
        [3_000_000, 900_000],
        [0, 2_000_000],
      ],
    ],
  } as Solid;

  it("needs the far end of the slanted face to be nearer too", () => {
    visible([oblique], SOUTH);
  });

  it("keeps a side gap narrower than one millimetre", () => {
    visible(
      [block("left", 0, 1_000_000, 2_000_000, 2_100_000), block("right", 1_000_500, 3_000_000, 2_000_000, 2_100_000)],
      SOUTH,
    );
  });

  it("keeps both participants of a volume crossing behind a complete screen", () => {
    const other: Solid = {
      ...FLIGHT,
      kind: "wall",
      key: "slope",
      foot: undefined,
      head: { kind: "plane", from: [0, 0], to: [3_000_000, 0], z0: 1_800_000, z1: 0 },
    };
    for (const pair of [
      [FLIGHT, other],
      [other, FLIGHT],
    ]) {
      const input = [...pair, SCREEN];
      expect(leftOutOf(input)?.crossed).toHaveLength(1);
      const kept = rawEnvelope(input, SOUTH).solids.map(({ s }) => s);
      expect(kept).toContain(FLIGHT);
      expect(kept).toContain(other);
    }
  });
});
