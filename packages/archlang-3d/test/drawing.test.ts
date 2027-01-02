/**
 * The sheet of a section or an elevation (card DS13): what is on it, where, and what it says is not. Every
 * expected place and figure is worked out here from the plan's own numbers and read off the SVG's text
 * (`drawing-oracle.ts`), never off the data the sheet was drawn from.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { yieldToEventLoop } from "../../../test/helpers/event-loop.js";
import { drawView, type DrawnView, MAX_VIEW_LOOKS, SIDES, type ViewAsk } from "../src/index.js";
import { num, xml } from "../src/drawing/svg.js";
import { viewLooks } from "../src/section/envelope.js";
import { sectionView } from "../src/section/view.js";
import { EXAMPLES_LIST, REPO, STRESS_PLANS, WORLD } from "./corpus.js";
import { crowded, framedAt, leftEnd, levelMarks, readSheet } from "./drawing-oracle.js";

/**
 * Pitched roofs are drawn (card RM9.452), and a view with too many sloping parts for that is drawn as before, its roofs
 * left out and said so. What such a sheet says is asked of small plans here: `withoutRoofs()` takes the same path for
 * the rest of a test (`section-roof.test.ts` takes it with a plan over the limit).
 */
const fallback = vi.hoisted(() => ({ on: false }));
/** The ids whose sloping tops are given a fault (`footFault`): no plan is known to make one. */
const faulty = vi.hoisted(() => ({ ids: [] as string[] }));
const withoutRoofs = (): void => {
  fallback.on = true;
};
/** What a view's looks are given as, once: a plan that lands just under the limit is one source among many. */
const counted = vi.hoisted(() => ({ as: undefined as number | undefined }));
afterEach(() => {
  fallback.on = false;
  faulty.ids = [];
  counted.as = undefined;
});
vi.mock("../src/section/envelope.js", async (original) => {
  const real = await original<typeof import("../src/section/envelope.js")>();
  return { ...real, viewLooks: (...a: Parameters<typeof real.viewLooks>) => counted.as ?? real.viewLooks(...a) };
});
// The view's work, counted: a refusal for size must come before any of it.
vi.mock("../src/section/view.js", async (original) => {
  const real = await original<typeof import("../src/section/view.js")>();
  return {
    ...real,
    sectionView: vi.fn(real.sectionView),
    withRoofs: (...a: Parameters<typeof real.withRoofs>) => {
      const of = fallback.on ? undefined : real.withRoofs(...a);
      if (!of || faulty.ids.length === 0) return of;
      const spoil = (s: (typeof of.solids)[number]) =>
        s.head && faulty.ids.includes(s.id) ? { ...s, head: { ...s.head, to: s.head.from } } : s;
      return { ...of, solids: of.solids.map(spoil) };
    },
  };
});

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures", "roofs");
const PLANS: ReadonlyArray<readonly [name: string, source: string]> = [
  ...EXAMPLES_LIST.map(([n, s]) => [n.replace(/\.arch$/, ""), s] as const),
  ...["gable-cottage", "mono-canopy", "veranda"].map(
    (n) => [n, readFileSync(join(FIXTURES, `${n}.arch`), "utf8")] as const,
  ),
  ["haus_winders", readFileSync(join(REPO, "test", "stair-facts-fixtures", "haus_winders.arch"), "utf8")],
];
const sourceOf = (name: string): string => PLANS.find(([n]) => n === name)?.[1] as string;

function draw(source: string, ask: ViewAsk): DrawnView {
  const r = drawView(source, ask, { world: WORLD });
  if (!r.ok) throw new Error(`${r.refusal.code}: ${r.refusal.message}`);
  return r;
}
const elevation = (side: (typeof SIDES)[number]): ViewAsk => ({ kind: "elevation", side });
const refusal = (source: string, ask: ViewAsk) => {
  const r = drawView(source, ask, { world: WORLD });
  return r.ok ? undefined : r.refusal;
};

/** `source` with section marks its refusal wrote: one across the middle, and one up it. */
function marked(source: string): string {
  if (/^ *section /m.test(source)) return source;
  const line = /section A \S+->\S+ look \w+/.exec(refusal(source, { kind: "section" })?.message ?? "")?.[0];
  if (!line) throw new Error("no mark is suggested");
  return source.replace(/^plan [^{]*\{/m, (head) => `${head}\n  ${line}\n`);
}

// A 10 × 6 m room, walls 200 thick about their centrelines, one opening a side and each off its middle.
const HAND = `plan "Hand" { units mm grid 50
  section A (-1000,3000)->(11000,3000) look north
  section B (-1000,3000)->(11000,3000) look south
  section C (5000,-1000)->(5000,7000) look east
  section D (5000,-1000)->(5000,7000) look west
  wall id=shell exterior thickness 200 { (0,0) (10000,0) (10000,6000) (0,6000) close }
  room id=r at (0,0) size 10000x6000 label "R"
  opening id=top at (2000,0) wall shell width 1000
  opening id=bottom at (3500,6000) wall shell width 1000
  opening id=left at (0,1500) wall shell width 1000
  opening id=right at (10000,2500) wall shell width 1000
}`;

describe("left is left, on the sheet", () => {
  // The building runs from -100 to 10100 and from -100 to 6100. Seen from the south its left end is x = -100,
  // from the north x = 10100, from the west y = -100, from the east y = 6100.
  it.each([
    ["south", 10200, 3500 + 100],
    ["north", 10200, 10100 - 2000],
    ["west", 6200, 1500 + 100],
    ["east", 6200, 6100 - 2500],
  ] as const)("the %s elevation", (side, wide, want) => {
    const s = readSheet(draw(HAND, elevation(side)).svg);
    expect(framedAt(s, 300, wide - 300)).toBeCloseTo(want, 0);
  });
  // A section shows the wall it looks at, between the two it cuts.
  it.each([
    ["A", 10200, 2000 + 100],
    ["B", 10200, 10100 - 3500],
    ["C", 6200, 2500 + 100],
    ["D", 6200, 6100 - 1500],
  ] as const)("section %s", (at, wide, want) => {
    const s = readSheet(draw(HAND, { kind: "section", at }).svg);
    expect(framedAt(s, 300, wide - 300)).toBeCloseTo(want, 0);
    const left = leftEnd(s);
    const ends = s.boxes.flatMap((b) => [(b.x - left) * s.denom, (b.x + b.w - left) * s.denom]);
    expect(Math.min(...ends)).toBeCloseTo(0, 0);
    expect(Math.max(...ends)).toBeCloseTo(wide, 0);
  });

  it("the axes stand where they are, 1 to 5 from the south and A to D up the sheet", () => {
    const of = (side: "south" | "north" | "west"): string[] =>
      readSheet(draw(sourceOf("hillside-villa"), elevation(side)).svg)
        .texts.filter((t) => t.size === 3.5 && /^[A-Z0-9]$/.test(t.text))
        .sort((a, b) => a.x - b.x)
        .map((t) => t.text);
    expect(of("south")).toEqual(["1", "2", "3", "4", "5"]);
    expect(of("north")).toEqual(["5", "4", "3", "2", "1"]);
    expect(of("west")).toEqual(["D", "C", "B", "A"]);
  }, 60_000);

  it("an axis line runs through a section, and stops at the ground under an elevation", () => {
    for (const [ask, through] of [
      [elevation("south"), false],
      [{ kind: "section" }, true],
    ] as const) {
      const s = readSheet(draw(marked(sourceOf("hillside-villa")), ask).svg);
      const ground = s.lines.find((l) => l.layer === "ground")?.y0 as number;
      const axes = s.lines.filter((l) => l.name === "axes");
      expect(axes).toHaveLength(5);
      const roof = Math.min(...s.lines.filter((l) => l.layer !== "annotation").flatMap((l) => [l.y0, l.y1]));
      for (const l of axes)
        if (through) expect(Math.min(l.y0, l.y1)).toBeLessThan(roof);
        else expect(Math.min(l.y0, l.y1)).toBe(ground);
    }
  }, 60_000);
});

describe("sides", () => {
  const turned = (north: string): string =>
    HAND.replace("grid 50", `grid 50 north ${north}`).replace(/ {2}section.*\n/g, "");
  const shown = (north: string, side: (typeof SIDES)[number]) => draw(turned(north), elevation(side)).view;

  it("a compass side is the sheet's own under a north of whole quarters", () => {
    expect(shown("up", "south")).toEqual({ kind: "elevation", side: "south", look: "up" });
    expect(shown("right", "north")).toEqual({ kind: "elevation", side: "north", look: "left" });
    expect(shown("down", "north")).toEqual({ kind: "elevation", side: "north", look: "up" });
    expect(shown("left", "north")).toEqual({ kind: "elevation", side: "north", look: "right" });
    expect(shown("270", "north")).toEqual(shown("left", "north"));
    // Asked for by the sheet, it is still named for the compass where the plan has one that is true.
    expect(shown("right", "right")).toEqual(shown("right", "north"));
  });

  it("no side is called north where north is askew; the sheet's sides are still there", () => {
    const r = refusal(turned("30"), elevation("north"));
    expect(r?.code).toBe("E3D_SIDE_NOT_SQUARE");
    expect(r?.message).toContain("top, right, bottom, left");
    expect(shown("30", "bottom")).toEqual({ kind: "elevation", side: "bottom", look: "up" });
    const { texts } = readSheet(draw(turned("30"), elevation("bottom")).svg);
    expect(texts.some((t) => t.text.includes("Elevation of the plan's bottom side"))).toBe(true);
    expect(texts.some((t) => /North|South|East|West/.test(t.text))).toBe(false);
  });
});

describe("which section", () => {
  const bare = HAND.replace(/ {2}section.*\n/g, "");
  it("one mark needs no name, several do, and an unknown one is refused with those there are", () => {
    const one = HAND.replace(/ {2}section [BCD].*\n/g, "");
    expect(draw(one, { kind: "section" }).svg).toBe(draw(one, { kind: "section", at: "A" }).svg);
    for (const ask of [{ kind: "section" }, { kind: "section", at: "Z" }] as const) {
      expect(refusal(HAND, ask)?.code).toBe("E3D_SECTION_CHOICE");
      expect(refusal(HAND, ask)?.message).toContain("A, B, C, D");
    }
  });
  it.each(["up", "right", "down", "left", "30", "200", "315"])(
    "no mark: the line the refusal gives works, north %s",
    (n) => {
      const src = bare.replace("grid 50", `grid 50 north ${n}`);
      expect(refusal(src, { kind: "section" })?.code).toBe("E3D_NO_SECTION");
      expect(draw(marked(src), { kind: "section" }).view).toEqual({ kind: "section", mark: "A", look: "up" });
    },
  );
  it("a short line cuts the whole building and gives both missing lengths", () => {
    const short = bare.replace("grid 50", "grid 50\n  section S (1000,3000)->(5000,3000) look north");
    const [a, b] = [draw(short, { kind: "section" }), draw(HAND, { kind: "section", at: "A" })];
    const drawn = (d: DrawnView) => readSheet(d.svg).boxes.length;
    expect(drawn(a)).toBe(drawn(b));
    const rows = (d: DrawnView) => d.assumptions.filter((r) => r.rule === "section-runs-past-its-mark");
    expect(rows(a)).toHaveLength(1);
    expect(rows(b)).toEqual([]);
    // The outside faces are at -100 and 10100, the mark at 1000 and 5000.
    expect(a.notes.map((n) => n.en)).toContain(
      "The building extends 1100 mm past the left end and 5100 mm past the right end of the section line. The cut spans the whole building.",
    );
  });
  it("a line with nothing on or beyond it is refused", () => {
    const off = bare.replace("grid 50", "grid 50\n  section S (-1000,-3000)->(11000,-3000) look north");
    expect(refusal(off, { kind: "section" })?.code).toBe("E3D_VIEW_EMPTY");
  });
  it("two marks that differ only in case draw to two names", () => {
    const two = bare.replace(
      "grid 50",
      "grid 50\n  section A (-1000,3000)->(11000,3000) look north\n  section a (-1000,3000)->(11000,3000) look south",
    );
    const name = (at: string) => draw(two, { kind: "section", at }).name;
    expect([name("A"), name("a")]).toEqual(["section-A", "section-a-2"]);
    expect(draw(HAND, { kind: "section", at: "B" }).name).toBe("section-B");
    expect(draw(HAND, elevation("left")).name).toBe("elevation-west");
  });
});

// A storey below the ground and two of their own heights above; the ground 450 below the middle one's floor.
const STEPPED = `plan "Stepped" { units mm
  datum level 0
  site { ground -450 }
  section A (-1000,2000)->(7000,2000) look north
${[
  [-1, "Basement", 2510],
  [0, "Ground", 2660],
  [1, "Upper", 3100],
]
  .map(
    ([n, name, h]) => `  level ${n} "${name}" height ${h} {
    wall id=w${Number(n) + 1} exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=r${Number(n) + 1} at (0,0) size 6000x4000 label "R"
  }`,
  )
  .join("\n")}
}`;

/** One 8 × 6 m storey, `head` before its walls and `body` after. */
const plain = (head: string, body = ""): string => `plan "P" { units mm
  ${head}
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=r at (0,0) size 8000x6000 label "R"
  ${body}
}`;
const english = (d: DrawnView): string[] => d.notes.map((n) => n.en);

describe("the ground", () => {
  it("the veranda posts and fence reach the ground 150 mm below the floor", () => {
    const source = sourceOf("veranda")
      .replace("units mm", "units mm site { ground -150 }")
      .replace(
        "column id=vp1",
        `outdoor paving id=path at (6000,15000) size 2000x2000
    fence id=f post { (6000,18000) (8000,18000) }
    column id=vp1`,
      );
    const sheet = draw(source, elevation("south"));
    expect(sheet.assumptions.some((a) => a.rule === "section-omits-below-slab")).toBe(false);
    // One post hides another from this side. Check all five in the solids passed to the view.
    const solids = vi.mocked(sectionView).mock.calls.at(-1)?.[0].solids ?? [];
    const feet = solids.filter((s) => s.z0 === -150_000);
    expect(new Set(feet.filter((s) => s.kind === "column").map((s) => s.id))).toEqual(
      new Set(["vp1", "vp2", "vp3", "vp4", "vp5"]),
    );
    expect(feet.filter((s) => s.kind === "fence" && s.id === "f")).toHaveLength(2);
    expect(solids.find((s) => s.id === "path")).toMatchObject({ z0: -200_000, z1: -150_000 });
  });

  it("a building wholly under it is refused, from a side and from a section in front", () => {
    const front = "section A (-1000,7000)->(9000,7000) look north";
    for (const [src, ask] of [
      [plain("site { ground 3500 }"), elevation("south")],
      // The roof's top is the ground: one line, and it is the ground line's.
      [plain("site { ground 3150 }"), elevation("south")],
      [plain("site { ground 3500 }\n  axes { x at 0, 8000 }"), elevation("south")],
      [plain(`site { ground 3500 }\n  ${front}`), { kind: "section" }],
    ] as const) {
      const r = refusal(src, ask);
      expect(r?.code).toBe("E3D_VIEW_EMPTY");
      expect(r?.message).toContain("above the ground");
    }
    // Cut, it is drawn: the earth is dug out where the plane goes through it.
    expect(
      draw(plain("site { ground 3500 }\n  section A (-1000,3000)->(9000,3000) look north"), { kind: "section" }).ok,
    ).toBe(true);
  });

  it("a slab over it, with nothing between, says so; one in it or on a basement does not", () => {
    // The slab is 200 thick: 250 of the 450 are left.
    const d = draw(plain("site { ground -450 }"), elevation("south"));
    expect(english(d)).toContain("Not drawn: what stands between the floor slab and the ground (250 mm).");
    expect(d.notes.map((n) => n.zh)).toContain("未画楼板与室外地面之间的部分（250 mm）。");
    const rows = (x: DrawnView) =>
      x.assumptions.filter((a) => a.rule === "section-omits-below-slab").map((a) => a.value);
    expect(rows(d)).toEqual([{ omitted: 250 }]);
    expect(rows(draw(plain("site { ground -150 }"), elevation("south")))).toEqual([]);
    expect(rows(draw(STEPPED, elevation("south")))).toEqual([]);
    // The middle storey run out 3 m past its basement.
    const past = STEPPED.replace(
      /(level 0 "Ground"[\s\S]*?)\(6000,0\) \(6000,4000\)([\s\S]*?)6000x4000/,
      "$1(9000,0) (9000,4000)$29000x4000",
    );
    expect(past).not.toBe(STEPPED);
    expect(rows(draw(past, elevation("south")))).toEqual([{ omitted: 250 }]);
  });
});

describe("heights", () => {
  const dims = (svg: string): string[] =>
    readSheet(svg)
      .texts.filter((t) => /^\d{4}$/.test(t.text))
      .map((t) => t.text);

  it("two storeys of 2700 and 3000: the figures, and where they stand", () => {
    // The top is the roof slab's: 2700 + 3000 + 150.
    const { svg } = draw(sourceOf("two-storey"), elevation("south"));
    expect(levelMarks(readSheet(svg))).toEqual([
      ["±0.000 Ground floor", 0],
      ["+2.700 First floor", 2700],
      ["+5.850 顶 Top", 5850],
    ]);
    expect(dims(svg)).toEqual(["2700", "3000"]);
  });

  it("a ground 450 under ±0 and a storey under it: a section shows all, an elevation what is not buried", () => {
    const above = [
      ["-0.450 室外地面 Ground", 0],
      ["±0.000 Ground", 450],
      ["+2.660 Upper", 3110],
      ["+5.910 顶 Top", 6360],
    ];
    const cut = draw(STEPPED, { kind: "section" });
    expect(levelMarks(readSheet(cut.svg))).toEqual([["-2.510 Basement", -2060], ...above]);
    expect(dims(cut.svg)).toEqual(["2510", "2660", "3100"]);
    const front = readSheet(draw(STEPPED, elevation("south")).svg);
    // The basement's ceiling stands 450 out of the ground, so it has its mark; nothing is drawn below the line.
    expect(levelMarks(front)).toEqual([["-2.510 Basement", -2060], ...above]);
    const ground = front.lines.find((l) => l.layer === "ground")?.y0 as number;
    const low = front.lines.filter((l) => l.layer === "projection").flatMap((l) => [l.y0, l.y1]);
    expect(Math.max(...low)).toBeLessThanOrEqual(ground);
  });

  it("the ground line stops at what stands in it, in a section, and runs through in an elevation", () => {
    const ground = (ask: ViewAsk) => readSheet(draw(STEPPED, ask).svg).lines.filter((l) => l.layer === "ground");
    expect(ground(elevation("south"))).toHaveLength(1);
    const s = readSheet(draw(STEPPED, { kind: "section" }).svg);
    const [a, b] = ground({ kind: "section" });
    expect(((a?.x1 as number) - leftEnd(s)) * s.denom).toBeCloseTo(0, 0);
    expect(((b?.x0 as number) - leftEnd(s)) * s.denom).toBeCloseTo(6200, 0);
  });
});

describe("what the sheet says", () => {
  const LAYERS = ["projection", "cut", "ground", "annotation"];

  it("every plan, all four sides and a section: the layers, the fixed words, no text on another", async () => {
    for (const [name, source] of PLANS) {
      const src = marked(source);
      const square = refusal(src, elevation("north"))?.code !== "E3D_SIDE_NOT_SQUARE";
      const id = /^ *section (\S+)/m.exec(src)?.[1] as string;
      const sides = SIDES.slice(square ? 0 : 4, square ? 4 : 8);
      for (const ask of [...sides.map(elevation), { kind: "section", at: id } as const]) {
        const at = `${name} ${JSON.stringify(ask)}`;
        const { svg, notes } = draw(src, ask);
        const s = readSheet(svg);
        expect(s.layers, at).toEqual(LAYERS);
        // A room with nothing in its far wall has no line behind the cut.
        for (const layer of [ask.kind === "section" ? "cut" : "projection", "ground", "annotation"])
          expect(
            s.lines.some((l) => l.layer === layer),
            `${at} ${layer}`,
          ).toBe(true);
        const said = s.texts.map((t) => t.text);
        expect(said, at).toContain("示意，非施工图");
        expect(said, at).toContain("Schematic, not for construction");
        // The notes run on from row to row: every word of each is there.
        const all = said.join("").replace(/\s/g, "");
        for (const n of notes) expect(all, at).toContain(`${n.zh}${n.en}`.replace(/\s/g, ""));
        expect(crowded(s), at).toEqual([]);
        await yieldToEventLoop();
      }
    }
  }, 120_000);

  it("the structure the plane cuts is filled, a door or a window it cuts is not", () => {
    // Along x = 100 through the left opening's wall, 1000 wide: the wall fills its full length but the gap's.
    const src = HAND.replace("section C (5000,-1000)->(5000,7000)", "section C (0,-1000)->(0,7000)");
    const s = readSheet(draw(src, { kind: "section", at: "C" }).svg);
    const left = leftEnd(s);
    const covers = (u: number, y: number): boolean =>
      s.boxes.some((b) => (b.x - left) * s.denom < u && u < (b.x + b.w - left) * s.denom && b.y < y && y < b.y + b.h);
    const ground = s.lines.find((l) => l.layer === "ground")?.y0 as number;
    const up = ground - 1000 / s.denom;
    expect([700, 1600, 3000].map((u) => covers(u, up))).toEqual([true, false, true]);
    const glazed = draw(marked(sourceOf("haus_winders")), { kind: "section" }).svg;
    expect(glazed).toContain('class="cut-secondary"');
  });

  it("no furniture: the sheet is the same with it and without", () => {
    const piece = "furniture sofa at (1000,5000) size 2000x900";
    const [a, b] = [plain("", piece), plain("")].map((src) => draw(marked(src), { kind: "section" }));
    expect((a as DrawnView).svg).toBe((b as DrawnView).svg);
    const told = (d: DrawnView) =>
      d.assumptions.filter((r) => r.rule === "section-omits-furniture").map((r) => r.value);
    expect([told(a as DrawnView), told(b as DrawnView)]).toEqual([[{ omitted: 1 }], []]);
  });

  it("every opening lost or cut short under a roof is counted once, whoever cut it", () => {
    withoutRoofs();
    const COUNT = /^Doors, windows and openings cut short or left out .*: (\d+)\.$/;
    const lostOf = (d: DrawnView): number =>
      Number(
        english(d)
          .map((n) => COUNT.exec(n)?.[1])
          .find((n) => n !== undefined) ?? 0,
      );
    const lost = (src: string): number => lostOf(draw(src, elevation("south")));
    const rules = (src: string): string[] =>
      draw(src, elevation("south"))
        .assumptions.map((a) => a.rule)
        .filter((r) => /^(opening-omitted|head)-at-|^section-omits-opening/.test(r));
    // Every wall stops at the eaves less the slab's 150: at 1850 under eaves at 2000.
    const under = (eaves: number, ...windows: string[]): string =>
      plain("height 2600", `${windows.join("\n  ")}\n  roof overhang 500 wall w ridge x pitch 40 eaves ${eaves}`);
    const closed = "window id=a at (2000,6000) wall w width 1000 sill 1900 head 2200";
    const short = "window id=b at (5000,6000) wall w width 1000 sill 900 head 2200";
    const gable = "window id=c at (0,3000) wall w width 1000 sill 900 head 2300";
    expect([lost(under(2000, closed)), rules(under(2000, closed))]).toEqual([1, ["opening-omitted-at-roof"]]);
    expect([lost(under(2000, short)), rules(under(2000, short))]).toEqual([1, ["head-at-roof"]]);
    expect(lost(under(2000, closed, short))).toBe(2);
    expect(lost(under(2000, closed, short, gable))).toBe(3);
    expect(lost(under(2600, short, gable))).toBe(0);
    // A passage to the top of its wall ends where the wall does: it loses nothing. One with a head does.
    const passage = (at: string, head = ""): string => `opening id=p at ${at} wall w width 900 ${head}`;
    for (const [at, rule] of [
      ["(2000,6000)", "head-at-roof"],
      ["(0,3000)", "section-omits-opening-under-slope"],
    ] as const) {
      expect([lost(under(2000, passage(at))), rules(under(2000, passage(at)))]).toEqual([0, [rule]]);
      expect(lost(under(2000, passage(at, "head 2300")))).toBe(1);
    }
    // The fallback cuts the casing up to 70 mm above this gable door's 2100 mm head.
    // At 2250 the roof underside meets the head exactly. The casing still has a ledger row.
    const door = "door id=d at (0,3000) wall w width 900";
    expect(rules(under(2250, door))).toEqual(["section-omits-opening-under-slope"]);
    expect([2249, 2250, 2251, 2320].map((e) => lost(under(e, door)))).toEqual([1, 0, 0, 0]);
    // Under the storey above's slab, its underside at 2400.
    const slab = (head: number, sill = 900): string => `plan "S" { units mm
      level 0 "Low" height 2600 {
        wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=r at (0,0) size 8000x6000 label "R"
        window id=a at (2000,6000) wall w width 1000 sill ${sill} head ${head}
      }
      level 1 "Up" height 2600 {
        wall id=u exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=s at (0,0) size 8000x6000 label "S"
      }
    }`;
    expect([lost(slab(2500)), lost(slab(2300))]).toEqual([1, 0]);
    expect(rules(slab(2500))).toEqual(["head-at-slab-above"]);
    expect([lost(slab(2500, 2380)), rules(slab(2500, 2380))]).toEqual([1, ["head-at-slab-above"]]);
    expect([lost(slab(2500, 2400)), rules(slab(2500, 2400))]).toEqual([1, ["opening-omitted-at-slab-above"]]);
    // Its three passages write no head and end under the slab with their walls.
    const villa = draw(sourceOf("hillside-villa"), elevation("south"));
    expect(villa.assumptions.filter((a) => a.rule === "head-at-slab-above")).toHaveLength(3);
    expect(lostOf(villa)).toBe(0);
  });

  it("still counts a written passage head when visibility uses its full allowance", () => {
    const wall = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
    const source = `plan "Limit" { units mm
      level 0 height 3000 { ${wall} opening on w at 2000 width 1000 head 3000 }
      level 1 height 2800 slab 240 { ${wall} }
    }`;
    counted.as = MAX_VIEW_LOOKS;
    const d = draw(source, elevation("north"));
    expect(d.notes.map((n) => n.zh)).toContain("坡屋面或上层楼板下截短或未画的门窗洞口：1 个。");
    counted.as = MAX_VIEW_LOOKS + 1;
    expect(refusal(source, elevation("north"))?.code).toBe("E3D_VIEW_TOO_LARGE");
  });

  it("a passage named after its rooms is lost with its wall, just like one with an id of its own", () => {
    withoutRoofs();
    const plan = (eaves: number, clause: string) => `plan "Passage" { units mm
      section S (-500,3000)->(8500,3000) look north
      level 0 "Ground" height 2700 {
        wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=r at (0,0) size 8000x6000
      }
      level 1 "Top" height 2600 {
        room id=a at (0,0) size 4000x6000
        room id=b at (4000,0) size 4000x6000
        walls from rooms exterior 200 partition 100 { ${clause} }
        roof polygon (-100,-100) (8100,-100) (8100,6100) (-100,6100) edges eave verge eave verge pitch 50 eaves ${eaves}
      }
    }`;
    const counts = (d: DrawnView) => english(d).filter((n) => n.startsWith("Doors, windows and openings"));
    const one = ["Doors, windows and openings cut short or left out under a pitched roof or the slab above: 1."];
    // No mesh cut at this width. The view stops at the floor, 150 mm below the eaves.
    const passage = "open between a and b width 900";
    const d = draw(plan(150, passage), elevation("west"));
    // It has trim of its own since card RM8.6c, cut short with the wall.
    expect(d.assumptions.filter((a) => a.id === "a|b:open").map((a) => a.rule)).toContain("door-lining-default");
    expect(counts(d)).toEqual(one);
    expect(d.notes.map((n) => n.zh)).toContain("坡屋面或上层楼板下截短或未画的门窗洞口：1 个。");
    expect(counts(draw(plan(150, "open id=p between b and a width 900"), elevation("east")))).toEqual(one);
    // A passage across the whole run also has a mesh cut. Its lintel alone can disappear.
    for (const clause of [passage, "open between b and a"]) {
      expect(counts(draw(plan(150, clause), { kind: "section" }))).toEqual(one);
      expect(counts(draw(plan(151, clause), { kind: "section" }))).toEqual([]);
    }
    // Only one of two roofs stops at the floor. Swapping their heights moves the
    // omission away from this lintel, even though the lintel itself is still lost.
    const wing = (over: number, beside: number) =>
      plan(over, "open between a and b").replace(
        "room id=a",
        `wall id=side exterior thickness 200 { (10000,0) (16000,0) (16000,6000) (10000,6000) close }
        roof overhang 400 wall side ridge x pitch 35 eaves ${beside}
        room id=a`,
      );
    expect(counts(draw(wing(150, 151), elevation("west")))).toEqual(one);
    expect(counts(draw(wing(151, 150), elevation("west")))).toEqual([]);
  });

  it("a passage without a trim node is lost where its own roof takes the wall, though another roof keeps the rest", () => {
    withoutRoofs();
    // One wall between the two rooms, under two roofs that meet at y 4500. The passage's centre is at y 3000.
    const plan = (over: number, beside: number, clause: string, more = "") => `plan "Passage" { units mm
      level 0 "Ground" height 2700 {
        wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=r at (0,0) size 8000x6000
      }
      level 1 "Top" height 2600 {
        room id=a at (0,0) size 4000x6000
        room id=b at (4000,0) size 4000x6000
        walls from rooms exterior 200 partition 100 { ${clause} }
        ${more}
        roof polygon (-100,-100) (8100,-100) (8100,4500) (-100,4500) edges eave verge eave verge pitch 50 eaves ${over}
        roof polygon (-100,4500) (8100,4500) (8100,6100) (-100,6100) edges eave verge eave verge pitch 50 eaves ${beside}
      }
    }`;
    const lostOf = (src: string) =>
      english(draw(src, elevation("west")))
        .map((n) => /^Doors, windows and openings .*: (\d+)\.$/.exec(n)?.[1])
        .find((n) => n !== undefined);
    const count = (over: number, beside: number, clause: string) => lostOf(plan(over, beside, clause));
    // Named or not, 900 mm wide or the whole wall, which has no trim, a passage counts the same: gone with the wall at
    // 150, whole at the wall's own end at 151.
    for (const id of ["", "id=p "])
      for (const width of [" width 900", ""]) {
        const clause = `open ${id}between a and b${width}`;
        expect(count(150, 150, clause), clause).toBe("1");
        expect(count(150, 1500, clause), clause).toBe("1");
        // The other roof is over the whole wall's end, not over the narrow passage.
        expect(count(1500, 1500, clause), clause).toBeUndefined();
        expect(count(1500, 150, clause), clause).toBe(width ? undefined : "1");
      }
    // One end on the outer wall's side, with no trim to lose, or both. The two roofs meet at an eave, or at a verge,
    // where the wall under each stands and the opening runs from under one to under the other.
    const by = (over: number, beside: number, from: number, to: number, x: number) => {
      const wall = `wall id=p partition thickness 100 { (${x},0) (${x},6000) }`;
      const opening = `opening id=o at (${x},${(from + to) / 2}) width ${to - from} wall p`;
      const src = plan(over, beside, "", `${wall} ${opening}`);
      return lostOf(x === 4000 ? src : src.replaceAll("eave verge eave verge", "verge eave verge eave"));
    };
    for (const x of [4000, 1000])
      for (const [from, to] of [
        [100, 5500],
        [500, 5900],
        [100, 5900],
      ] as const) {
        expect(by(150, 1500, from, to, x), `${x}: ${from}`).toBe("1");
        expect(by(1500, 150, from, to, x), `${x}: ${from}`).toBe("1");
        expect(by(1500, 1500, from, to, x), `${x}: ${from}`).toBeUndefined();
      }
  });

  it("with a pitched roof missing the highest line is never called the top, whatever the walls follow", () => {
    withoutRoofs();
    const src = plain("height 2600", "roof overhang 500 wall w ridge x pitch 40").replace(
      "thickness 200 {",
      "thickness 200 height 2600 {",
    );
    const marks = levelMarks(readSheet(draw(src, elevation("south")).svg)).map(([f]) => f);
    expect(marks).toContain("+2.600 所画最高处 Highest drawn");
  });

  it("a wing the plan writes no roof over is named, a storey with one is not", () => {
    const d = draw(marked(sourceOf("hillside-villa")), { kind: "section" });
    expect(english(d)).toContain('The plan writes no roof over part of the storey "Ground floor".');
    expect(d.notes.map((n) => n.zh)).toContain("平面图没有给“Ground floor”层的一部分写屋面。");
    const open = PLANS.flatMap(([name, source]) =>
      draw(source, elevation("bottom"))
        .assumptions.filter((a) => a.rule === "section-no-roof-written")
        .map((a) => [name, a.field, a.value]),
    );
    expect(open).toEqual([
      ["garden-house", "roof(L1)", { none_over: ["r_garage"] }],
      ["hillside-villa", "roof(L1)", { none_over: ["r_garage", "r_utility"] }],
    ]);
  }, 60_000);

  it("an upper storey's own roof covers what it reaches over", () => {
    const storeys = (ground: string, upper: string): string => `plan "W" { units mm
      level 0 "Ground" height 2600 {
        wall id=g exterior thickness 200 { ${ground} close }
        room id=a at (0,0) size ${ground.includes("10000") ? "10000x5000" : "6000x5500"} label "A"
      }
      level 1 "Upper" height 2600 {
        wall id=u exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }
        room id=b at (0,0) size 6000x5000 label "B"
        ${upper}
      }
    }`;
    const wing = "(0,0) (10000,0) (10000,5000) (0,5000)";
    const bay = "(0,0) (6000,0) (6000,5500) (0,5500)";
    const named = (src: string) =>
      draw(src, elevation("south")).assumptions.filter((a) => a.rule === "section-no-roof-written").length;
    expect(named(storeys(wing, "roof polygon (-500,-500) (10500,-500) (10500,5500) (-500,5500)"))).toBe(0);
    expect(named(storeys(bay, "roof overhang 700 wall u"))).toBe(0);
    expect(named(storeys(wing, "roof overhang 400 wall u"))).toBe(1);
  });

  it("a stair is counted off the plan, built or not", () => {
    // Down from the lowest storey: nothing to climb from, so the mesh has none.
    const src = plain("", "stair id=st at (1000,1000) size 1000x3000 dir down");
    const d = draw(src, elevation("south"));
    expect(d.assumptions.some((a) => a.rule === "stair-down-no-storey-below")).toBe(true);
    expect(english(d)).toContain("Not drawn: stairs (1).");
  });

  it("two stairs on one spot are not drawn, each said why; the stair beside them is drawn, and nothing throws", () => {
    // Stairs a and b overlap in plan (x 1500..2000) and climb over the same heights: their sloping undersides overlap,
    // which `Foot` does not allow, so neither is drawn. Stair c, 3 m off, is drawn, and the section shows it.
    const stairs = (body: string) => `plan "P" { units mm
  section A (-1000,2500)->(9000,2500) look north
  level 0 "Ground" height 3000 {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=r at (0,0) size 8000x6000 label "R"
    ${body}
  }
  level 1 "Upper" height 3000 {
    wall id=u exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=b at (0,0) size 8000x6000 label "B"
  }
}`;
    const c = "stair id=c at (5000,1000) size 1000x3000 dir up";
    const both = stairs(
      `stair id=a at (1000,1000) size 1000x3000 dir up\n    stair id=b at (1500,1000) size 1000x3000 dir up\n    ${c}`,
    );
    const why = "a sloping part that overlaps another";
    const omits = (d: DrawnView) =>
      d.assumptions.filter((a) => a.rule === "section-omits-stairs").map((a) => [a.id, a.field, a.value]);
    const drawn = "Stairs are drawn solid on an assumed waist; handrails and balusters are not drawn.";
    const cut = draw(both, { kind: "section" });
    expect(english(cut).slice(0, 4)).toEqual([
      "Not drawn: stairs (2).",
      `Stair a is not drawn: ${why}.`,
      `Stair b is not drawn: ${why}.`,
      drawn,
    ]);
    expect(cut.notes[1]?.zh).toBe("楼梯 a 未画：斜底的实体与另一个斜底的实体重叠。");
    expect(omits(cut)).toEqual([
      ["a", "geometry(L0)", { omitted: why }],
      ["b", "geometry(L0)", { omitted: why }],
    ]);
    // A view where no stair shows still says which are not drawn, and says nothing of how one is drawn.
    const side = draw(both, elevation("south"));
    expect(english(side).slice(0, 3)).toEqual(english(cut).slice(0, 3));
    expect(english(side)).not.toContain(drawn);
    // Stair c alone: drawn, and nothing is said not drawn.
    const alone = draw(stairs(c), { kind: "section" });
    expect(english(alone).filter((n) => /stair/i.test(n))).toEqual([drawn]);
    expect(omits(alone)).toEqual([]);
  });

  it("what is left out is told on the sheet and in the ledger", () => {
    withoutRoofs();
    const rules = (d: DrawnView) => new Set(d.assumptions.map((a) => a.rule));
    const two = draw(sourceOf("two-storey"), elevation("south"));
    expect(rules(two)).toContain("section-omits-furniture");
    expect(rules(two)).toContain("ground-z-default-0");
    // Its one stair is built, and stands inside the walls: the elevation neither draws it nor counts it as not drawn.
    expect(two.notes.map((n) => n.en).filter((n) => /stair/i.test(n))).toEqual([]);
    expect(rules(two)).not.toContain("section-omits-stairs");
    expect(rules(two)).not.toContain("section-stair-waist-default");
    const gable = draw(sourceOf("gable-cottage"), elevation("west"));
    expect(gable.notes[0]?.en).toBe(
      "Not drawn: pitched roofs (1). Where walls and posts end at one, they and the doors and windows in them are drawn only up to +2.450.",
    );
    expect(levelMarks(readSheet(gable.svg)).map(([f]) => f)).toContain("+5.600 所画最高处 Highest drawn");
  });

  const attic = (extra = ""): string => `plan "Attic" { units mm
      level 0 "Low" height 2600 {
        wall id=g exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=a at (0,0) size 8000x6000 label "A"
      }
      level 1 "Loft" height 2500 {
        wall id=w exterior thickness 300 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        ${extra}
        room id=b at (0,0) size 8000x6000 label "B"
        window id=high at (0,3000) wall w width 1000 sill 1200 head 2000
        roof overhang 500 wall w ridge x pitch 45 eaves 100
      }
    }`;
  const heightsOf = (d: DrawnView): string[] =>
    readSheet(d.svg)
      .texts.filter((t) => /^\d{4}$/.test(t.text))
      .map((t) => t.text);

  const INSIDE =
    'Not drawn on the storey "Loft": walls, gables included, and posts that end at a pitched roof, and their doors and windows.';
  it("an attic inside its roof is named as not drawn, with its level mark and no height beside it", () => {
    withoutRoofs();
    const d = draw(attic(), elevation("west"));
    expect(english(d)).toContain(INSIDE);
    expect(d.notes.map((n) => n.zh)).toContain("“Loft”层止于坡屋面的墙（含山墙）、柱及其中的门窗未画。");
    expect(levelMarks(readSheet(d.svg)).map(([f]) => f)).toEqual(["±0.000 Low", "+2.600 Loft"]);
    expect(heightsOf(d)).toEqual(["2600"]);
  });

  it("a wall there with a height of its own is drawn, and the sheet speaks only of those that end at the roof", () => {
    withoutRoofs();
    const d = draw(
      attic("wall id=low partition thickness 100 height 900 { (4000,1000) (4000,5000) }"),
      elevation("west"),
    );
    expect(english(d)).toContain(INSIDE);
    expect(heightsOf(d)).toEqual(["2600", "2500"]);
  });

  it("walls that do not end at the pitched roof are drawn, and no note says otherwise", () => {
    withoutRoofs();
    const house = (id: string, x: number): string => `wall id=${id} exterior thickness 200 {
      (${x},0) (${x + 5000},0) (${x + 5000},5000) (${x},5000) close }
      room id=r${id} at (${x},0) size 5000x5000 label "R"`;
    // Two houses on one storey: the first inside its pitched roof, the second whole under a flat one.
    const two = `plan "T" { units mm
      height 2600
      ${house("a", 0)}
      ${house("b", 8000)}
      roof overhang 500 wall a ridge x pitch 45 eaves 100
      roof polygon (7500,-500) (13500,-500) (13500,5500) (7500,5500)
    }`;
    // A wall with 2.5 of its 7 m under the roof keeps its storey's height.
    const out = `plan "O" { units mm
      height 2600
      ${house("a", 0)}
      wall id=run partition thickness 100 { (3000,2500) (10000,2500) }
      roof polygon (-500,-500) (5500,-500) (5500,5500) (-500,5500) ridge x pitch 45 eaves 1800
    }`;
    // Nothing is drawn up to the first's one height, its floor: the note gives no height for it (card RM9.451).
    for (const [src, upTo, inside] of [
      [two, "", true],
      [
        out,
        " Where walls and posts end at one, they and the doors and windows in them are drawn only up to +2.050.",
        false,
      ],
    ] as const) {
      const d = draw(src, elevation("south"));
      expect(english(d)[0]).toBe(`Not drawn: pitched roofs (1).${upTo}`);
      expect(english(d).some((n) => n.startsWith("Not drawn on the storey"))).toBe(inside);
      const tops = levelMarks(readSheet(d.svg)).map(([f]) => f);
      expect(tops).toContain(inside ? "+2.750 所画最高处 Highest drawn" : "+2.600 所画最高处 Highest drawn");
    }
  });

  it("two heights in one note are set apart by `; ` where the figures hold commas (RM9.967)", () => {
    withoutRoofs();
    const house = (id: string, x: number, eaves: number): string => `
      wall id=${id} exterior thickness 200 { (${x},0) (${x + 5000},0) (${x + 5000},5000) (${x},5000) close }
      room id=r${id} at (${x},0) size 5000x5000 label "R"
      roof overhang 400 wall ${id} ridge x pitch 45 eaves ${eaves}`;
    const plan = (text: string) => `plan "T" { units mm
      height 2600
      ${text}
      ${house("a", 0, 1800)}
      ${house("b", 8000, 1900)}
    }`;
    const said = (text: string) => draw(plan(text), elevation("south")).notes[0];
    // At the outer wall face each roof's underside is its eaves less the 150 mm it is thick.
    expect(said("")?.en).toContain("only up to +1.650, +1.750");
    expect(said('sheet text { decimal "," }')?.en).toContain("only up to +1,650; +1,750");
    expect(said('sheet text { decimal "," }')?.zh).toContain("只画到 +1,650、+1,750");
  });

  // Plan 1 of the design note (`sloped-roof-in-sections.md`), its numbers open to change (card RM9.451).
  const under = ({ main = "", attic: up = "", eaves = 1250, slab = 220, room = "(0,1552) size 9000x3896" } = {}) =>
    `plan "Partition under an attic" { units mm
      section A (4500,-1000)->(4500,8000) look west
      level 1 "Upper" height 2570 slab 250 {
        wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
        ${main}
        room id=s at (0,3500) size 9000x3500
        room id=n at (0,0) size 9000x3500
        roof overhang 400 wall main ridge x pitch 37 eaves ${eaves}
      }
      level 2 "Attic" height 1500 slab ${slab} {
        room id=attic at ${room}
        ${up}
      }
    }`;
  const MID = "wall id=mid partition thickness 120 { (200,3500) (8800,3500) }";
  const GABLE = "wall id=g exterior thickness 400 { (0,1552) (0,5448) }";
  const AT_FLOOR = (at: string): string =>
    `Not drawn: pitched roofs (1). Walls and posts cut short under one, and the doors and windows in them, are drawn only up to ${at}; they go up to the roof or to the floor above.`;
  const GONE = (storey: string, what: string): string =>
    `Not drawn on the storey "${storey}": ${what} that end at a pitched roof, and their doors and windows.`;
  const AT_ROOF = (at: string): string =>
    `Not drawn: pitched roofs (1). Where walls and posts end at one, they and the doors and windows in them are drawn only up to ${at}.`;

  // Under a hipped roof whose slab above reaches no outer wall: only `part` can end at the floor above.
  const inside = (part = "", up = ""): string => `plan "T" { units mm
    level 1 "Upper" height 2570 {
      wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
      ${part}
      room id=r at (0,0) size 9000x7000
      roof polygon (-600,-600) (9600,-600) (9600,7600) (-600,7600) edges eave eave eave eave pitch 37 eaves 950
    }
    level 2 "Attic" height 1500 slab 220 {
      ${up}
      room id=attic at (2500,2500) size 4000x2000
    }
  }`;
  /** The rows a plan has for one wall or post: the top the mesh gives it, and what the view cuts off. */
  const rowsOf = (d: DrawnView, id: string): Array<[string, unknown]> =>
    d.assumptions.filter((a) => a.id === id).map((a) => [a.rule, a.value]);

  it.each([
    ["a wall", "mid", "wall id=mid partition thickness 120 { (3000,3500) (6000,3500) }"],
    ["a post", "p", "column id=p at (4500,3500) size 200x200"],
  ])("%s wholly under the slab above is not said to end at the roof", (_, id, line) => {
    withoutRoofs();
    for (const side of SIDES) {
      const d = draw(inside(line), elevation(side));
      // It stands, up to the slab, and the view cuts it: without it the sentence is the other one.
      expect(rowsOf(d, id)).toContainEqual(["stops-under-slab-above", 2350]);
      expect(rowsOf(d, id)).toContainEqual([
        "section-omits-top-under-slope",
        { omitted: "the part above", from: 1101.422, to: 2350 },
      ]);
      expect(english(d)[0]).toBe(AT_FLOOR("+1.101"));
      expect(d.notes[0]?.zh).toBe(
        "未画坡屋面（1 处）；其下被截短的墙、柱，连同其中的门窗，只画到 +1.101；它们实际到坡屋面或上层楼板为止。",
      );
    }
    expect(english(draw(inside(), elevation("left")))[0]).toBe(AT_ROOF("+1.101"));
  });

  it("a wall under the roof with a height of its own is drawn whole, and is not said to be cut", () => {
    withoutRoofs();
    const lines = `wall id=mid partition thickness 120 { (3000,3500) (6000,3500) }
      wall id=own partition thickness 120 height 2570 { (3000,3000) (6000,3000) }`;
    const d = draw(inside(lines), elevation("left"));
    // Both go up to the slab; the view cuts `mid` alone, and speaks of what it cuts.
    expect(rowsOf(d, "own")).toContainEqual(["stops-under-slab-above", 2350]);
    expect(rowsOf(d, "own").map(([rule]) => rule)).not.toContain("section-omits-top-under-slope");
    expect(rowsOf(d, "mid").map(([rule]) => rule)).toContain("section-omits-top-under-slope");
    expect(english(d)[0]).toBe(AT_FLOOR("+1.101"));
  });

  it("nor is a wall under an opening of the slab, which goes up to the floor itself", () => {
    withoutRoofs();
    const [mid, hole] = [
      "wall id=mid partition thickness 120 { (3000,3500) (6000,3500) }",
      "void id=v at (2800,3200) size 3400x600",
    ];
    const d = draw(inside(mid, hole), elevation("left"));
    expect(rowsOf(d, "mid").map(([rule]) => rule)).not.toContain("stops-under-slab-above");
    expect(rowsOf(d, "mid")).toContainEqual(["top-follows-roof", { low: 2570, high: 2570 }]);
    expect(english(d)[0]).toBe(AT_FLOOR("+1.101"));
  });

  it("a wall partly under the slab above is not said to end at the roof, whatever the numbers", () => {
    withoutRoofs();
    const d = draw(under({ main: MID }), { kind: "section" });
    expect(rowsOf(d, "mid")).toContainEqual(["stops-under-slab-above", 2350]);
    expect(rowsOf(d, "main").map(([rule]) => rule)).toContain("part-stops-under-slab-above");
    expect(english(d)[0]).toBe(AT_FLOOR("+1.100"));
    // The outer wall alone, cut along the slab's edge.
    expect(english(draw(under(), elevation("left")))[0]).toBe(AT_FLOOR("+1.100"));
    expect(english(draw(under({ slab: 100 }), elevation("left")))[0]).toBe(AT_FLOOR("+1.100"));
    expect(english(draw(under({ eaves: 1000 }), elevation("left")))[0]).toBe(AT_FLOOR("+0.850"));
    // One storey: there is no floor above to end at.
    expect(english(draw(sourceOf("gable-cottage"), elevation("left")))[0]).toBe(AT_ROOF("+2.450"));
    // A storey above that nothing under the roof reaches: the posts of the veranda end at it.
    expect(english(draw(sourceOf("veranda"), elevation("left")))[0]).toBe(AT_ROOF("+2.343"));
  });

  it("a window as wide as its wall dormer still gives the height it is cut at", () => {
    withoutRoofs();
    const d = draw(
      `plan "D" { units mm height 2600
        wall id=shell exterior thickness 300 { (0,0) (9000,0) (9000,7000) (0,7000) close }
        room id=main at (0,0) size 9000x7000
        window id=w1 on shell at 4000 width 4000 sill 900 head 2500
        roof overhang 500 ridge x pitch 40 eaves 1720 dormer up 2000 6000 eaves 2600 pitch 5
      }`,
      elevation("top"),
    );
    expect(rowsOf(d, "w1")).toContainEqual(["head-at-roof", 2450]);
    expect(english(d)[0]).toBe(AT_ROOF("+1.570, +2.450"));
  });

  it("a house under a storey beside the pitched roof changes nothing it says", () => {
    withoutRoofs();
    const beside = (eaves: number): string => `plan "T" { units mm
      level 1 "G" height 2600 {
        wall id=a exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
        room id=ra at (0,0) size 6000x6000
        roof overhang 500 wall a ridge x pitch 45 eaves ${eaves}
        wall id=b exterior thickness 200 { (8000,0) (13000,0) (13000,5000) (8000,5000) close }
        room id=rb at (8000,0) size 5000x5000
      }
      level 2 "U" height 2600 {
        wall id=c exterior thickness 200 { (8000,0) (13000,0) (13000,5000) (8000,5000) close }
        room id=rc at (8000,0) size 5000x5000
      }
    }`;
    // House b ends at the floor above and is drawn: only what is under the roof is spoken of.
    const low = draw(beside(100), elevation("top"));
    expect(rowsOf(low, "b")).toEqual([["stops-under-slab-above", 2400]]);
    expect(english(low).slice(0, 2)).toEqual([
      "Not drawn: pitched roofs (1).",
      GONE("G", "walls, gables included, and posts"),
    ]);
    expect(low.notes[1]?.zh).toBe("“G”层止于坡屋面的墙（含山墙）、柱及其中的门窗未画。");
    // House a's gables end at the roof alone, above the height of their storey.
    const tall = draw(beside(1800), elevation("top"));
    expect(rowsOf(tall, "a")).toContainEqual(["top-follows-roof", { low: 1650, high: 4750 }]);
    expect(english(tall)[0]).toBe(AT_ROOF("+1.650"));
    expect(english(tall).some((n) => n.startsWith("Not drawn on the storey"))).toBe(false);
  });

  it("an attic gable is not drawn, not inside the roof, and no height is given where nothing ends", () => {
    withoutRoofs();
    for (const ask of [{ kind: "section" } as const, elevation("left")]) {
      const d = draw(under({ main: MID, attic: GABLE }), ask);
      expect(english(d).slice(0, 2)).toEqual([AT_FLOOR("+1.100"), GONE("Attic", "walls, gables included, and posts")]);
      expect(d.svg).toContain("“Attic”层止于坡屋面的墙（含山墙）、柱及其中的门窗未画。");
      expect(d.svg).not.toContain("屋面之内");
    }
  });

  it("gables are named only where one is left out", () => {
    withoutRoofs();
    const RING = "(0,0) (8000,0) (8000,6000) (0,6000) close";
    const loft = (roof: string, wall = RING, more = "", over = ""): string => `plan "Loft" { units mm
      level 0 "Low" height 2600 {
        wall id=g exterior thickness 300 { ${RING} }
        room id=a at (0,0) size 8000x6000
      }
      level 1 "Loft" height 2500 {
        wall id=w exterior thickness 300 { ${wall} }
        ${more}
        room id=b at (0,0) size 8000x6000
        roof ${roof}
      }
      ${over}
    }`;
    const said = (src: string) => draw(src, elevation("left")).notes[1];
    const outline = "polygon (-200,-200) (8200,-200) (8200,6200) (-200,6200)";
    const [all, plain] = ["walls, gables included, and posts", "walls and posts"];
    const cases: ReadonlyArray<readonly [roof: string, what: string, wall?: string]> = [
      ["overhang 500 wall w ridge x pitch 45 eaves 100", all],
      ["overhang 500 wall w ridge y pitch 45 eaves 100", all],
      ["overhang 1 wall w ridge x pitch 45 eaves 100", all],
      [`${outline} edges eave verge eave eave pitch 45 eaves 10`, all],
      [`${outline} edges eave eave eave eave pitch 45 eaves 10`, plain],
      // Along the eaves alone.
      [`${outline} ridge x pitch 45 eaves 10`, plain, "(0,0) (8000,0)"],
    ];
    for (const [roof, what, wall] of cases)
      expect(said(loft(roof, wall)), roof).toEqual({
        zh: `“Loft”层止于坡屋面的墙${what === all ? "（含山墙）" : ""}、柱及其中的门窗未画。`,
        en: GONE("Loft", what),
      });
    // A third storey that one of the walls left out goes up to; one there with a height of its own is drawn.
    const top = (more = ""): string =>
      loft(
        "overhang 500 wall w ridge x pitch 45 eaves 100",
        RING,
        `wall id=m partition thickness 100 { (3500,3000) (4500,3000) }\n${more}`,
        'level 2 "Top" height 900 slab 200 { room id=t at (3000,2500) size 2000x1000 }',
      );
    const cutAway = {
      zh: "“Loft”层坡屋面下被略去的墙（含山墙）、柱及其中的门窗未画；它们实际到坡屋面或上层楼板为止。",
      en: 'Not drawn on the storey "Loft": walls, gables included, and posts cut away under a pitched roof, and their doors and windows; they go up to the roof or to the floor above.',
    };
    expect(said(top())).toEqual(cutAway);
    const own = top("wall id=k partition thickness 100 height 2500 { (3500,3200) (4500,3200) }");
    const d = draw(own, elevation("left"));
    expect(d.notes[1]).toEqual(cutAway);
    expect(rowsOf(d, "k")).toContainEqual(["stops-under-slab-above", 2300]);
    expect(rowsOf(d, "k").map(([rule]) => rule)).not.toContain("section-omits-top-under-slope");
    expect(rowsOf(d, "m").map(([rule]) => rule)).toContain("section-omits-top-under-slope");
    // Its top stands on the sheet: 2300 above the loft's floor.
    expect(levelMarks(readSheet(d.svg)).map(([f]) => f)).toContain("+5.100 Top");
  });

  it("where one roof of a storey leaves nothing standing and another does, the sheet says some is not drawn", () => {
    withoutRoofs();
    const house = (id: string, x: number, eaves: number): string => `wall id=${id} exterior thickness 200 {
      (${x},0) (${x + 5000},0) (${x + 5000},5000) (${x},5000) close }
      room id=r${id} at (${x},0) size 5000x5000 label "R"
      roof overhang 500 wall ${id} ridge x pitch 45 eaves ${eaves}`;
    const d = draw(
      `plan "T" { units mm height 2600 ${house("a", 0, 100)}\n${house("b", 8000, 1800)} }`,
      elevation("top"),
    );
    expect(english(d).slice(0, 2)).toEqual([
      "Not drawn: pitched roofs (2). Where walls and posts end at one, they and the doors and windows in them are drawn only up to +1.650.",
      'Not drawn on the storey "1": some walls, gables included, and posts that end at a pitched roof, and their doors and windows.',
    ]);
    expect(d.notes[1]?.zh).toBe("“1”层部分止于坡屋面的墙（含山墙）、柱及其中的门窗未画。");
  });

  it("a plan's own words are text, whatever is in them", () => {
    const nasty = `<script>&"it's"</script>`;
    const src = HAND.replace('"Hand"', JSON.stringify(nasty));
    const { svg } = draw(src, elevation("south"));
    expect(svg).not.toContain("<script");
    const s = readSheet(svg);
    expect(s.texts.map((t) => t.text)).toContain(nasty);
    expect(s.title.startsWith(`${nasty}: `)).toBe(true);
    expect(xml("a\u0000\n\ud800b")).toBe("a\ufffd \ufffdb");
  });
});

describe("the eave over a curved wall", () => {
  const aquarium = sourceOf("aquarium");
  // Read horizontal strokes by height above ground, in plan millimetres.
  function widths(source: string, side: (typeof SIDES)[number]) {
    const sheet = readSheet(draw(source, elevation(side)).svg);
    const ground = sheet.lines.find((l) => l.layer === "ground")?.y0 as number;
    return (name: string, mm: number) =>
      sheet.lines
        .filter((l) => l.name === name && l.y0 === l.y1 && Math.round((ground - l.y0) * sheet.denom) === mm)
        .map((l) => Math.round((l.x1 - l.x0) * sheet.denom));
  }

  it("two facetings of the same convex arc leave no seam, including on the turned plan", () => {
    const turned = aquarium.replace("north up", "north right");
    for (const [source, side] of [
      [aquarium, "south"],
      [aquarium, "east"],
      [turned, "north"],
      [turned, "east"],
    ] as const) {
      const at = widths(source, side);
      expect(at("edge", 3000)).toEqual([]);
      expect(at("outline", 3150).length).toBeGreaterThan(0);
    }
  });

  it("a facade that curves inwards has no seam either, on every side it can face (RM9.502)", () => {
    // The assumed roof follows the wall's inner face there, on the same circle of 3000 - 125 mm.
    const arc = STRESS_PLANS["s5-door-on-arc"] as string;
    expect(widths(arc, "east")("edge", 3000)).toEqual([]);
    const right = arc.replace("north up", "north right");
    expect(widths(right, "north")("edge", 3000)).toEqual([]);
    // The two ends of the wall stand in front of it, so nothing else goes with the seam.
    expect(widths(arc, "east")("outline", 3150)).toEqual([6250]);
    // A roof written past the curve keeps its edge.
    const roof = (x: number) =>
      arc.replace("north up", `north up\n  roof polygon (-125,-125) (${x},-125) (${x},6125) (-125,6125)`);
    expect(widths(roof(6400), "east")("edge", 3000).length).toBeGreaterThan(0);
  });

  /** Two storeys round a curve of 8 m, a window in each at a place of its own: two divisions of one arc. */
  const stacked = (sweep = "cw", back = 0, up = "north up") => {
    const shell = (x: number) =>
      `wall id=shell exterior thickness 300 { (0,0) (${x},0) (${x},8000) arc (${x - 8000},16000) radius 8000 ${sweep} (0,16000) close }
      room id=r at (150,150) size 11000x15000`;
    return `plan "Curve" { units mm ${up}
      level 0 "G" height 2800 { ${shell(20_000)} window id=a on shell at 45% width 1200 }
      level 1 "U" height 2800 { ${shell(20_000 - back)} window id=b on shell at 50% width 1200 } }`;
  };

  it("one curved wall has no line where a storey meets the next (RM9.502)", () => {
    // The slab between them lies from 2600 to 2800.
    for (const [source, side] of [
      [stacked(), "south"],
      [stacked(), "east"],
      [stacked("cw", 0, "north right"), "north"],
      [stacked("ccw"), "south"],
    ] as const) {
      const at = widths(source, side);
      // Under 20 mm: the corner where the curve that turns inwards meets the straight run at an angle.
      for (const z of [2600, 2800, 5600])
        expect(
          at("edge", z).filter((w) => w > 20),
          `${side} ${z}`,
        ).toEqual([]);
      expect(at("edge", 4900).length, side).toBeGreaterThan(0);
    }
    // A storey set back 5 mm has its edge.
    expect(widths(stacked("cw", 5), "south")("edge", 2800)).toEqual([8150]);
  });

  it("past the limit those lines are drawn, and the view is not refused (RM9.502)", () => {
    const seam = (d: DrawnView) => d.assumptions.filter((a) => a.rule === "section-curved-seams-over-limit");
    const free = draw(stacked(), elevation("south"));
    expect(seam(free)).toEqual([]);
    counted.as = MAX_VIEW_LOOKS;
    const full = draw(stacked(), elevation("south"));
    expect(seam(full)).toMatchObject([{ field: "curved_wall_seams", value: { limit: MAX_VIEW_LOOKS } }]);
    expect(widths(stacked(), "south")("edge", 2800)).toEqual([8150]);
    expect(full.notes).toEqual(free.notes);
    // A plan with no curved wall pays nothing for them.
    expect(seam(draw(HAND, elevation("south")))).toEqual([]);
    counted.as = MAX_VIEW_LOOKS + 1;
    expect(refusal(stacked(), elevation("south"))?.code).toBe("E3D_VIEW_TOO_LARGE");
  });

  it("keeps a 500 mm overhang and a roof 5 mm clear", () => {
    const roof = (ring: string) => aquarium.replace("north up", `north up\n  roof polygon ${ring}`);
    const over = widths(roof("(-650,-650) (60650,-650) (60650,40650) (-650,40650)"), "south");
    expect(over("edge", 3000)).toEqual([60_300]);
    const clear = widths(roof("(-150,-150) (60150,-150) (60150,40150) (-150,40150) eaves 3155"), "south");
    // The ring stands half a step off the plan's `grid 100`: -150 is -200 as 60150 is 60200, a half going away
    // from zero (RM1.5b), so the roof reaches as far past the west wall as past the east one. It was -100, and 60,300.
    expect(clear("outline", 3005)).toEqual([60_400]);
    const written = widths(roof("(-200,-200) (60200,-200) (60200,40200) (-200,40200) eaves 3155"), "south");
    expect(written("outline", 3005)).toEqual([60_400]);
    expect(clear("outline", 3000).length).toBeGreaterThan(0);
  });
});

describe("numbers and bytes", () => {
  it("every number is a thousandth of a millimetre at the finest, with no exponent and no -0", () => {
    expect([1 / 3, -0, -0.0001, 1e-9, 12.5, 1200].map(num)).toEqual(["0.333", "0", "0", "0", "12.5", "1200"]);
    const { svg } = draw(sourceOf("aquarium"), elevation("south"));
    expect(svg).not.toMatch(/NaN|Infinity|undefined|\d\.\d{4}|\de[+-]?\d|-0[^.\d]/);
  });
  it("the same plan twice is the same bytes", () => {
    const of = () => draw(sourceOf("garden-house"), elevation("east")).svg;
    expect(of()).toBe(of());
  });
});

/** `n` walls side by side, each 5 mm taller than the last: as many bands as walls. */
const combed = (n: number): string => `plan "Comb" { units mm
  wall id=s exterior thickness 200 { (-2000,-2000) (${n * 300 + 2000},-2000) (${n * 300 + 2000},${8000 + n * 7}) (-2000,${8000 + n * 7}) close }
  room id=r at (-2000,-2000) size ${n * 300 + 4000}x${10000 + n * 7} label "R"
${Array.from({ length: n }, (_, i) => `  wall id=w${i} partition thickness 100 height ${1000 + i * 5} { (${i * 300},${i * 7}) (${i * 300},${3000 + i * 7}) }`).join("\n")}
}`;

describe("the most a view may take", () => {
  it("counts each face and cut once a stretch and band, and each breakpoint once a band", () => {
    const box = (id: string, x: number, z1: number) => ({
      key: id,
      level: 0,
      kind: "wall" as const,
      id,
      rings: [
        [
          [x, 0],
          [x + 100, 0],
          [x + 100, 50],
          [x, 50],
        ] as Array<[number, number]>,
      ],
      z0: 0,
      z1,
    });
    // Heights 0, 10, 20: two bands. Breakpoints 0, 100, 200, 300: four a band. Each box has two faces over its
    // one stretch, `a` in one band and `b` in two.
    const solids = [box("a", 0, 10), box("b", 200, 20)];
    expect(viewLooks(solids, { kind: "elevation", look: "up" })).toBe(2 * 4 + 2 * 1 + 2 * 2);
  });

  it("charges the missing passages, roofs and ring sides before reading them", () => {
    // The comb gives this west view 1,999,910 looks. Changing the width of the
    // upper storey along the line of sight leaves all its breakpoints in place.
    const partitions = Array.from({ length: 122 }, (_, i) => {
      const x = i * 300;
      const h = i === 121 ? 1431 : 1000 + 5 * i;
      const end = i === 121 ? 3112 : 3000 + 7 * i;
      return `wall id=p${i} partition thickness 100 height ${h} { (${x},${7 * i - 50}) (${x},${end + 50}) }`;
    });
    const plan = (k: number) => {
      const span = 4000 * (k + 1);
      const rooms = Array.from({ length: k + 1 }, (_, i) => `room id=a${i} at (${4000 * i},0) size 4000x6000`);
      const opens = Array.from({ length: k }, (_, i) => `open between a${i} and a${i + 1}`);
      return `plan "Top" { units mm
        level 0 "Ground" height 2700 {
          wall id=low exterior thickness 200 { (-2000,-2000) (${span + 2000},-2000) (${span + 2000},9000) (-2000,9000) close }
          room id=hall at (-2000,-2000) size ${span + 4000}x11000
          ${partitions.join("\n")}
        }
        level 1 "Roof" height 2600 {
          wall id=side exterior thickness 200 { (500000,0) (506000,0) (506000,6000) (500000,6000) close }
          roof overhang 400 wall side ridge x pitch 35 eaves 151
          ${rooms.join("\n")}
          walls from rooms exterior 200 partition 100 { ${opens.join("\n")} }
          roof polygon (-100,-100) (${span + 100},-100) (${span + 100},6100) (-100,6100) edges eave verge eave verge pitch 50 eaves 150
        }
      }`;
    };
    // Each full-width passage costs one opening, one roof and four sides.
    const west = elevation("west");
    // The roofs have room by the second count, and lose no passage; the view without them was refused (card RM9.687).
    const roofed = draw(plan(16), west);
    expect(roofed.assumptions.map((r) => r.rule)).toContain("section-roof-buildup-default");
    expect(english(roofed).filter((n) => /cut short|too many/.test(n))).toEqual([]);
    // What the view without its roofs is charged.
    withoutRoofs();
    expect(english(draw(plan(15), west))).toContain(
      "Doors, windows and openings cut short or left out under a pitched roof or the slab above: 15.",
    );
    expect(refusal(plan(16), west)?.code).toBe("E3D_VIEW_TOO_LARGE");
  }, 30_000);

  it("a plan past it is refused by name, before the view is worked out; one half way is drawn", () => {
    const worked = vi.mocked(sectionView);
    worked.mockClear();
    // 200 teeth, over the first count, are drawn since RM9.668 (`near.ts`); 600 are over both.
    const r = drawView(combed(600), elevation("west"));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.refusal.code).toBe("E3D_VIEW_TOO_LARGE");
    expect(r.refusal.message).toContain(String(MAX_VIEW_LOOKS));
    expect(r).not.toHaveProperty("svg");
    expect(worked).not.toHaveBeenCalled();
    expect(drawView(combed(100), elevation("west")).ok).toBe(true);
    expect(worked).toHaveBeenCalledTimes(1);
  }, 30_000);
});

/**
 * Each plan's south and west elevations and a section across its middle, as one SHA-256, taken on Windows with
 * Node 26; CI's Linux shards compare it. A row moves with the plan's source, its mesh, the envelope or the
 * sheet, and only with the reason in the commit. Stairs drawn (card DS15) moved garden-house, haus_winders,
 * hillside-villa and two-storey: the stair in the section where it shows, and on every sheet the notes (no "Not
 * drawn: stairs (1).", the drawn one where a stair shows), which moves the drawing on the sheet by half a line.
 * The pitched roof drawn (card RM9.452, owner ruling RM-D411) moved gable-cottage and veranda: their roofs and the
 * walls and posts up to them; what they were is `FALLBACK_PINS`.
 * RM9.609 (coordinator's approval on #2477): aquarium moves. Its round wall and the walls that end in it are cut at the
 * same points (`wallOwnership`).
 */
const PINS: ReadonlyArray<readonly [plan: string, sha256: string]> = [
  // RM9.297 (#2346): only the south sheet loses three seams at 3000 mm between chords of one arc.
  // RM9.630: parallel jambs on curved doorways (was b3eb885f).
  ["aquarium", "3e06afafbef6ad906a5106830b797fc88482f33142352d231ebdde654acbe10d"],
  ["gable-cottage", "b0feaf3d1e3a4cae1f4c2ee73935581767d53be1a448ab2ddc141bfc2ae46bd5"],
  ["garden-house", "b753a8538b00bf3d9842d07a2c26d67fcaa08ca36ca25e76323f4ccd7262fed6"],
  // RM9.967: the plan writes `decimal ","`, which these sheets now follow. Only text moves: the level figures and the
  // note that quotes one have a comma for the point (was 97951d72).
  // RM9.994: the thicker of two walls in line stops where a third meets them squarely (was 4501e2c4).
  ["haus_winders", "5013462054e97373919ad93ef99a29a348bb342f900169d31525aff61ce75c91"],
  ["hillside-villa", "27e69e008405d222d7c029d42f5a175822e5647ef1e7d8b03acb43611dad8634"],
  ["two-storey", "219a308e5336b45345d28e92920e922f1d5f7f96a69a2448027de4ac1ab88f46"],
  // RM9.608, decided on #2490: the south view's veranda eave is one line, drawn before as itself and a second copy of its
  // upper end (was 3c2b9adf).
  ["veranda", "b8c99865d23f33f83327e3b1a19f2a63dcf4b938e20cdff1ac38cd0677fdb623"],
];
/** The two with a pitched roof, as a sheet that falls back draws them: their digests before the roof was drawn. */
const FALLBACK_PINS: typeof PINS = [
  ["gable-cottage", "5e5a30681765aad9ff851cc67d3d1982f47641800fa3f8b2224118bc99e2cb25"],
  ["veranda", "c054d0bdb2ef14b6b0d1f7aab4016fac14249ddda3e37baa661c9bcf6585ba9f"],
];
describe("one digest on every machine", { timeout: 30_000 }, () => {
  it.each(FALLBACK_PINS)("%s without its roof", (name, want) => {
    withoutRoofs();
    const src = marked(sourceOf(name));
    const parts: string[] = [];
    for (const ask of [elevation("south"), elevation("west"), { kind: "section" } as const])
      parts.push(draw(src, ask).svg);
    expect(sha256(parts.join(""))).toBe(want);
  });
  it.each(PINS)("%s", (name, want) => {
    const src = marked(sourceOf(name));
    const parts: string[] = [];
    for (const ask of [elevation("south"), elevation("west"), { kind: "section" } as const])
      parts.push(draw(src, ask).svg);
    expect(sha256(parts.join(""))).toBe(want);
  });
});

describe("a sloping top that cannot be drawn", () => {
  it("is said of the wall or the post it is of, once", () => {
    const said = (name: string): string[] =>
      draw(sourceOf(name), elevation("left"))
        .notes.map((n) => n.en)
        .filter((n) => n.includes("not drawn in full"));
    const why = "a plane head whose from is its to";
    expect(said("gable-cottage")).toEqual([]);
    faulty.ids = ["shell", "vp1"];
    expect(said("gable-cottage")).toEqual([`Wall shell is not drawn in full: ${why}.`]);
    expect(said("veranda")).toContain(`Post vp1 is not drawn in full: ${why}.`);
    expect(draw(sourceOf("gable-cottage"), elevation("left")).notes.map((n) => n.zh)).toContain(
      "墙 shell 未画全：斜顶的起点与终点重合。",
    );
  });
});
