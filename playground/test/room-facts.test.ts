import { readFileSync } from "node:fs";
import { replayFacts, stripAt } from "@chanmeng666/archlang-3d";
import { describe as describeSuite, expect, it } from "vitest";
import { describe, describeLevel } from "../../src/index.js";
import {
  areaText,
  factsLine,
  factsLineAll,
  openingsText,
  roomCardFacts,
  roomTip,
  sizeText,
  sourceLines,
} from "../src/room-facts.js";

const example = (name: string) =>
  readFileSync(new URL(`../../examples/${name}.arch`, import.meta.url), "utf8").replace(/\r\n?/g, "\n");

describeSuite("sourceLines", () => {
  it("counts a bare CR as a line break only in a file without LF", () => {
    const source = 'plan "P" {\rroom at (0,0) size 3000x3000\n}';
    const summary = describe(source);
    expect(summary.ok).toBe(true);
    expect(factsLine(source, summary, null)).toBe("2 lines of ArchLang → 1 room · 9 m² (net)");
    expect(sourceLines("a\rb\r")).toBe(2);
    expect(sourceLines("a\rb\r\nc\rd")).toBe(2);
    expect(sourceLines("a\nb\r")).toBe(2);
    expect(sourceLines("a\n\r")).toBe(2);
    expect(sourceLines("\r\r\n")).toBe(1);
  });

  it("counts newline-terminated lines, and a last line with no newline", () => {
    expect(sourceLines("")).toBe(0);
    expect(sourceLines("a")).toBe(1);
    expect(sourceLines("a\n")).toBe(1);
    expect(sourceLines("a\nb")).toBe(2);
    expect(sourceLines("a\r\nb\r\n")).toBe(2);
    expect(sourceLines("\n\n")).toBe(2);
  });
});

it("counts only doors and openings touching the room named exterior", () => {
  const d = describe(`plan "P" {
    room id=exterior at (0,0) size 3000x4000 label "甲"
    room id=b right-of exterior size 3000x4000 label "乙"
    walls from rooms exterior 200 partition 100
    door between exterior and b at center width 800
    door on b.top at center width 900
    opening on b.bottom at center width 900
  }`);
  expect(d.ok).toBe(true);
  expect(roomCardFacts(d.rooms[0]!, d)).toMatchObject({ doors: 1, openings: 0 });
  expect(roomCardFacts(d.rooms[1]!, d)).toMatchObject({ doors: 2, openings: 1 });
});

describeSuite("openingsText", () => {
  it("says only the kinds a room has, in plain words", () => {
    expect(openingsText({ doors: 2, windows: 1, openings: 6 })).toBe("2 doors · 1 window · 6 openings");
    expect(openingsText({ doors: 0, windows: 3, openings: 1 })).toBe("3 windows · 1 opening");
    expect(openingsText({ doors: 0, windows: 0, openings: 0 })).toBe("none");
  });
});

describeSuite("areaText", () => {
  it("says net when describe() has a net area, else centreline", () => {
    expect(areaText(12.13, 13.2)).toBe("12.13 m² (net)");
    expect(areaText(undefined, 13.2)).toBe("13.2 m² (centreline)");
  });
});

describeSuite("sizeText", () => {
  const box = { x: 0, y: 0, w: 3300, h: 4000 };
  it("gives a rectangle its centreline width × depth, whatever corner its ring starts at", () => {
    const ring = [
      { x: 3300, y: 4000 },
      { x: 0, y: 4000 },
      { x: 0, y: 0 },
      { x: 3300, y: 0 },
    ];
    expect(sizeText({ bbox: box, floor_polygon: ring })).toBe("3300 × 4000 mm (centreline)");
  });
  it("gives any other shape the extent of its ring, with a tilde", () => {
    const trapezoid = [
      { x: 0, y: 0 },
      { x: 3300, y: 0 },
      { x: 2300, y: 4000 },
      { x: 1000, y: 4000 },
    ];
    expect(sizeText({ bbox: box, floor_polygon: trapezoid })).toBe("~3300 × 4000 mm (extent)");
    // Four corners of the box, but in an order that crosses itself: not a rectangle.
    const bowtie = [
      { x: 0, y: 0 },
      { x: 3300, y: 4000 },
      { x: 3300, y: 0 },
      { x: 0, y: 4000 },
    ];
    expect(sizeText({ bbox: box, floor_polygon: bowtie })).toBe("~3300 × 4000 mm (extent)");
  });
  it("gives a circle its diameter", () => {
    expect(sizeText({ bbox: box, floor_polygon: [], floor_circle: { cx: 0, cy: 0, r: 3000 } })).toBe(
      "⌀ 6000 mm (centreline)",
    );
  });
});

describeSuite("against describe() of the shipped examples", () => {
  it("Laneway House: the facts line, the tooltip and the card", () => {
    const src = example("laneway-house");
    const d = describe(src);
    expect(factsLine(src, d, null)).toBe(
      `${src.split("\n").length - 1} lines of ArchLang → 3 rooms · ${d.totals.net_floor_area_m2} m² (net)`,
    );
    const bed = d.rooms.find((r) => r.id === "r_bed")!;
    expect(roomTip(bed)).toBe(`Bedroom · ${bed.net_area_m2} m² (net) · 3300 × 4000 mm (centreline)`);
    expect(roomCardFacts(bed, d)).toEqual({
      name: "Bedroom",
      area: `${bed.net_area_m2} m² (net)`,
      centreline: `${bed.area_m2} m² (centreline)`,
      size: "3300 × 4000 mm (centreline)",
      use: "bedroom",
      neighbours: ["Living / Kitchen", "Bath"],
      doors: 1,
      windows: 1,
      openings: 0,
    });
    expect(openingsText(roomCardFacts(bed, d))).toBe("1 door · 1 window");
  });

  it("counts a room's cased openings too: the Hexagon Pavilion's Rotunda has six and no door", () => {
    const d = describe(example("hexagon-pavilion"));
    const rotunda = d.rooms.find((r) => r.label === "Rotunda")!;
    const f = roomCardFacts(rotunda, d);
    expect([f.doors, f.windows, f.openings]).toEqual([0, 0, 6]);
    expect(openingsText(f)).toBe("6 openings");
  });

  it("a storey's facts line names the storey, with that storey's totals", () => {
    const src = example("garden-house");
    const whole = describe(src);
    const upper = describeLevel(whole, 2);
    expect(upper.totals.rooms).toBe(5);
    expect(factsLine(src, upper, 2)).toBe(
      `${sourceLines(src)} lines of ArchLang → 4 rooms · 1 other space (hall) · floor area ${upper.totals.net_floor_area_m2} m² (net, all spaces) · floor area ${upper.totals.floor_area_m2} m² (to wall centre lines, all spaces) · level 2`,
    );
  });

  it("every storey's facts line adds the storeys up and says it is all of them (card PG5b)", () => {
    const src = example("townhouse");
    const whole = describe(src);
    const levels = whole.levels!;
    expect(levels.length).toBe(3);
    const rooms = levels.reduce((n, l) => n + l.totals.rooms, 0);
    const net = Math.round(levels.reduce((n, l) => n + l.totals.net_floor_area_m2!, 0) * 100) / 100;
    const line = factsLineAll(src, levels);
    expect(rooms).toBe(12);
    expect(line).toBe(
      `${sourceLines(src)} lines of ArchLang → 9 rooms · 3 other spaces (halls, entry) · floor area ${net} m² (net, all spaces) · floor area 166.92 m² (to wall centre lines, all spaces) · all 3 storeys`,
    );
    // describe()'s own top-level totals are the lowest storey's: the combined line is more.
    expect(rooms).toBeGreaterThan(whole.totals.rooms);
    expect(line).not.toMatch(/level \d/);
  });

  it("a circular room and a trapezoid say what their size measures", () => {
    const d = describe(example("hexagon-pavilion"));
    const rotunda = d.rooms.find((r) => r.floor_circle)!;
    expect(sizeText(rotunda)).toBe(`⌀ ${Math.round(2 * rotunda.floor_circle!.r)} mm (centreline)`);
    for (const r of d.rooms.filter((x) => !x.floor_circle)) expect(sizeText(r)).toMatch(/^~\d+ × \d+ mm \(extent\)$/);
  });
});

describeSuite("rooms and other spaces (RM9.610)", () => {
  // The four storeys of #2458, as in the replay test. The 200 mm perimeter takes
  // 100 mm off each side of each storey, so the net area is (75 − 4 × 0.2) × 2.8.
  const floors = [
    "circulation storage storage utility utility",
    "bedroom circulation bath bath kitchen storage storage storage",
    "bedroom bedroom bedroom circulation circulation kitchen storage storage storage",
    "bedroom bedroom circulation",
  ];
  const house = [
    'plan "House" { units mm',
    ...floors.flatMap((floor, i) => {
      const cells = floor.split(" ");
      const w = cells.length * 3000;
      return [
        `level ${i + 1} {`,
        `wall exterior thickness 200 { (0,0) (${w},0) (${w},3000) (0,3000) close }`,
        ...cells.map((use, j) => `room at (${3000 * j},0) size 3000x3000 uses ${use}`),
        "}",
      ];
    }),
    "}",
  ].join("\n");
  const flat = (...cells: string[]) =>
    ['plan "Flat" { units mm', ...cells.map((c, i) => `room at (${i * 1000},0) size 1000x1000 ${c}`), "}"].join("\n");
  const mixed = flat("uses storage kitchen", "uses storage utility", "uses hall circulation");
  const inferred = flat('label "Hall"', 'label "Entry"', 'label ""', 'label "书房"');
  const garages = flat("uses garage", "uses storage", "uses garage");
  const single = flat("uses garage", "uses utility", "uses storage", "uses entry", "uses circulation", "uses bath");
  const plain = flat("uses kitchen storage", 'label ""');
  const repeated = `plan "Repeat" { units mm
    component bay() { room id=r at (0,0) size 1000x1000 label "门厅" uses entry }
    place bay() as west at (0,0)
    place bay() as east at (4000,0) rotate 90 mirror x
    for i in 0..2 { room at (i*1000,3000) size 1000x1000 label "门厅" uses hall }
  }`;
  const crowded = `plan "No net total" { units mm
    level 1 {
      for i in 0..600 { wall partition thickness 10 { (i * 30 + 10, 100) (i * 30 + 10, 200) } }
      room at (0,0) size 20000x1000 uses storage
    }
    level 2 { room at (0,0) size 2000x1000 uses living }
  }`;

  it("counts the reporter's four floors once each", () => {
    expect(factsLineAll(house, describe(house).levels!)).toBe(
      "39 lines of ArchLang → 10 rooms · 15 other spaces (halls, storage, utility) · floor area 207.76 m² (net, all spaces) · floor area 225 m² (to wall centre lines, all spaces) · all 4 storeys",
    );
  });

  it("requires every use to qualify and counts hall plus circulation as one hall", () => {
    expect(factsLine(mixed, describe(mixed), null)).toBe(
      "5 lines of ArchLang → 1 room · 2 other spaces (hall, storage, utility) · floor area 3 m² (net, all spaces) · floor area 3 m² (to wall centre lines, all spaces)",
    );
  });

  it("accepts inferred uses and keeps rooms with no use", () => {
    const d = describe(inferred);
    expect(d.rooms.map((r) => r.uses)).toEqual([["hall"], ["entry"], [], []]);
    expect(factsLine(inferred, d, null)).toBe(
      "6 lines of ArchLang → 2 rooms · 2 other spaces (hall, entry) · floor area 4 m² (net, all spaces) · floor area 4 m² (to wall centre lines, all spaces)",
    );
  });

  it("omits both zero rooms and the word other for spaces alone", () => {
    expect(factsLine(garages, describe(garages), null)).toBe(
      "5 lines of ArchLang → 3 spaces (storage, garages) · floor area 3 m² (net, all spaces) · floor area 3 m² (to wall centre lines, all spaces)",
    );
  });

  it("orders the kinds on a single floor without level blocks", () => {
    expect(factsLine(single, describe(single), null)).toBe(
      "8 lines of ArchLang → 1 room · 5 other spaces (hall, entry, storage, utility, garage) · floor area 6 m² (net, all spaces) · floor area 6 m² (to wall centre lines, all spaces)",
    );
  });

  it("counts repeated labels, placed rooms and loop iterations separately", () => {
    expect(factsLine(repeated, describe(repeated), null)).toBe(
      "6 lines of ArchLang → 4 spaces (halls, entries) · floor area 4 m² (net, all spaces) · floor area 4 m² (to wall centre lines, all spaces)",
    );
  });

  it("uses only the centreline sum if one storey lacks a net figure", () => {
    const d = describe(crowded);
    expect(factsLineAll(crowded, d.levels!)).toBe(
      "7 lines of ArchLang → 1 room · 1 other space (storage) · floor area 22 m² (to wall centre lines, all spaces) · all 2 storeys",
    );
    expect(factsLine(crowded, describeLevel(d, 1), 1)).toBe(
      "7 lines of ArchLang → 1 space (storage) · floor area 20 m² (to wall centre lines, all spaces) · level 1",
    );
  });

  it("keeps every byte when all the spaces are rooms, including on a selected storey", () => {
    expect(factsLine(plain, describe(plain), null)).toBe("4 lines of ArchLang → 2 rooms · 2 m² (net)");
    const d = describe(crowded);
    expect(factsLine(crowded, describeLevel(d, 2), 2)).toBe("7 lines of ArchLang → 1 room · 2 m² (net) · level 2");
    const rooms = crowded.replace("uses storage", "uses bedroom");
    expect(factsLineAll(rooms, describe(rooms).levels!)).toBe(
      "7 lines of ArchLang → 2 rooms · 22 m² (centreline) · all 2 storeys",
    );
  });

  it("matches the replay's actual counts, kind words and area labels on the same plans and views", () => {
    for (const source of [house, mixed, inferred, garages, single, plain, repeated, crowded, example("townhouse")]) {
      const d = describe(source);
      expect(d.ok).toBe(true);
      const storeys = d.levels?.map((l) => l.level) ?? [1];
      const check = (line: string, view: number | "all") => {
        const facts = replayFacts(source, { storeys, view });
        if (!facts) throw new Error(`No replay facts for ${view} of ${d.plan}`);
        const items = stripAt(facts, [], 1);
        const counts = items.filter((i) => i.id === "rooms" || i.id === "other-spaces");
        const areas = items.filter((i) => i.id === "area-net" || i.id === "area-centre");
        // A rooms-only playground line has always shown just one area in its shorter wording.
        const expected = facts.otherSpaces
          ? [...counts, ...areas].map((i) => i.text).join(" · ")
          : `${counts[0]!.text} · ${facts.areaNet === undefined ? `${facts.areaCentre} m² (centreline)` : `${facts.areaNet} m² (net)`}`;
        const body = line.split(" → ")[1]!.replace(/ · (level -?\d+|all \d+ storeys)$/, "");
        expect(body).toBe(expected);
      };
      if (d.levels) {
        check(factsLineAll(source, d.levels), "all");
        for (const [i, l] of d.levels.entries()) check(factsLine(source, l, l.level), i + 1);
      } else check(factsLine(source, d, null), "all");
    }
  }, 30_000);
});
