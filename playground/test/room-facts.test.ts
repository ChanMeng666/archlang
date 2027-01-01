import { readFileSync } from "node:fs";
import { replayFacts } from "@chanmeng666/archlang-3d";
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
    expect(factsLine(source, summary, null)).toBe(
      "2 lines of ArchLang → 1 room · total floor area 9 m² inside the walls",
    );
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

it("says the windows were not checked where describe() did not read their rooms", () => {
  const d = describe(`plan "P" {
    room id=a at (0,0) size 3000x4000
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,4000) (0,4000) close }
    window on w at 1500 width 900
  }`);
  expect(openingsText(roomCardFacts(d.rooms[0]!, d))).toBe("1 window");
  const unread = { ...d, windows: d.windows.map((w) => ({ ...w, room: null, room_omitted: "budget" as const })) };
  expect(openingsText(roomCardFacts(d.rooms[0]!, unread))).toBe("windows not checked");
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
      `${src.split("\n").length - 1} lines of ArchLang → 3 rooms · total floor area ${d.totals.net_floor_area_m2} m² inside the walls`,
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
      `${sourceLines(src)} lines of ArchLang → 4 rooms · 1 other space (Landing) · total floor area ${upper.totals.net_floor_area_m2} m² inside the walls · level 2 · Landing is a hall, so it is not counted as a room`,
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
      `${sourceLines(src)} lines of ArchLang → 9 rooms · 3 other spaces (Hall, Landing ×2) · total floor area ${net} m² inside the walls · all 3 storeys · Landing ×2 are halls; halls are not counted as rooms`,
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
      "39 lines of ArchLang → 10 rooms · 15 other spaces (hall ×5, storage ×8, utility ×2) · total floor area 207.76 m² inside the walls · all 4 storeys · halls, storage spaces and utility spaces are not counted as rooms",
    );
  });

  it("requires every use to qualify, and says each kind of an unnamed space once", () => {
    expect(factsLine(mixed, describe(mixed), null)).toBe(
      "5 lines of ArchLang → 1 room · 2 other spaces (storage and utility, hall) · total floor area 3 m² inside the walls · storage spaces, utility spaces and halls are not counted as rooms",
    );
  });

  it("accepts inferred uses and keeps rooms with no use", () => {
    const d = describe(inferred);
    expect(d.rooms.map((r) => r.uses)).toEqual([["hall"], ["entry"], [], []]);
    expect(factsLine(inferred, d, null)).toBe(
      "6 lines of ArchLang → 2 rooms · 2 other spaces (Hall, Entry) · total floor area 4 m² inside the walls · halls and entries are not counted as rooms",
    );
  });

  it("omits both zero rooms and the word other for spaces alone", () => {
    expect(factsLine(garages, describe(garages), null)).toBe(
      "5 lines of ArchLang → 3 spaces (garage ×2, storage) · total floor area 3 m² inside the walls · garages and storage spaces are not counted as rooms",
    );
  });

  it("keeps the drawing's order, and counts what is past four names", () => {
    expect(factsLine(single, describe(single), null)).toBe(
      "8 lines of ArchLang → 1 room · 5 other spaces (garage, utility, storage, entry and 1 more) · total floor area 6 m² inside the walls · garages, utility spaces, storage spaces, entries and halls are not counted as rooms",
    );
  });

  it("counts repeated labels, placed rooms and loop iterations separately", () => {
    expect(factsLine(repeated, describe(repeated), null)).toBe(
      "6 lines of ArchLang → 4 spaces (门厅 ×4) · total floor area 4 m² inside the walls · 门厅 ×2 are entries and 门厅 ×2 are halls, so they are not counted as rooms",
    );
  });

  it("uses only the centreline sum if one storey lacks a net figure", () => {
    const d = describe(crowded);
    expect(factsLineAll(crowded, d.levels!)).toBe(
      "7 lines of ArchLang → 1 room · 1 other space (storage) · total floor area 22 m² to wall centre lines · all 2 storeys · storage spaces are not counted as rooms",
    );
    expect(factsLine(crowded, describeLevel(d, 1), 1)).toBe(
      "7 lines of ArchLang → 1 space (storage) · total floor area 20 m² to wall centre lines · level 1 · storage spaces are not counted as rooms",
    );
  });

  it("says the area the same way when all the spaces are rooms, including on a selected storey", () => {
    expect(factsLine(plain, describe(plain), null)).toBe(
      "4 lines of ArchLang → 2 rooms · total floor area 2 m² inside the walls",
    );
    const d = describe(crowded);
    expect(factsLine(crowded, describeLevel(d, 2), 2)).toBe(
      "7 lines of ArchLang → 1 room · total floor area 2 m² inside the walls · level 2",
    );
    const rooms = crowded.replace("uses storage", "uses bedroom");
    expect(factsLineAll(rooms, describe(rooms).levels!)).toBe(
      "7 lines of ArchLang → 2 rooms · total floor area 22 m² to wall centre lines · all 2 storeys",
    );
  });

  const named = (...labels: string[]) => {
    const source = flat(...labels.map((l) => `label ${JSON.stringify(l)} uses hall`));
    const d = describe(source);
    expect(d.ok).toBe(true);
    return factsLine(source, d, null).match(/ spaces? \((.*)\) · total floor area /s)![1];
  };

  it("calls each other space what the drawing calls it, whatever the name holds", () => {
    expect(named("Entry")).toBe("Entry");
    expect(named('Hall <b> & "co" (B1)', "玄关")).toBe('Hall <b> & "co" (B1), 玄关');
    expect(named("Entry", "", "Entry")).toBe("Entry ×2, hall");
    // One line of text: a line break in the label is a space here.
    expect(named("Back\nhall")).toBe("Back hall");
    // A direction override does not reach the rest of the sentence, and a name that is only one is no name.
    expect(named("\u202eEntry", "\u202e")).toBe("Entry, hall");
    expect(named("مدخل")).toBe("\u2068مدخل\u2069");
  });

  it("keeps the line short for very long and very many names", () => {
    expect(named("x".repeat(60_000))).toBe(`${"x".repeat(31)}…`);
    // Cut between characters, never through one.
    expect(named("🏠".repeat(40))).toBe(`${"🏠".repeat(31)}…`);
    expect(named("x".repeat(32))).toBe("x".repeat(32));
    expect(named("A", "B", "C", "D")).toBe("A, B, C, D");
    expect(named("A", "B", "C", "D", "E", "A", "F")).toBe("A ×2, B, C, D and 2 more");
  });

  /** What the line says after the area, for spaces `[label, uses]`; "" when it says no more. */
  const why = (...spaces: [label: string | null, uses: string][]) => {
    const source = flat(...spaces.map(([l, u]) => `${l === null ? "" : `label ${JSON.stringify(l)} `}uses ${u}`));
    const d = describe(source);
    expect(d.ok).toBe(true);
    return factsLine(source, d, null).split(" inside the walls")[1];
  };

  it("says why a space is not counted as a room, by its name on the drawing (RM9.884)", () => {
    const flatPlan = example("knob-flat");
    expect(factsLine(flatPlan, describe(flatPlan), null)).toMatch(
      / inside the walls · Entry is a hall, so it is not counted as a room$/,
    );
    // A plan of rooms has nothing to explain.
    expect(why(["Bed", "bedroom"], ["Kitchen", "kitchen storage"])).toBe("");
    expect(why(["Foyer", "entry"])).toBe(" · Foyer is an entry, so it is not counted as a room");
    expect(why(["Bed", "bedroom"], ["Larder", "storage"])).toBe(
      " · Larder is a storage space, so it is not counted as a room",
    );
    expect(why(["Lobby", "hall"], ["Landing", "circulation"], ["Landing", "hall"], ["Plant", "utility"])).toBe(
      " · Lobby and Landing ×2 are halls and Plant is a utility space, so they are not counted as rooms",
    );
    expect(why(["玄关", "hall"], ["A, B", "hall"], ["Bay", "garage"])).toBe(
      " · 玄关 and A, B are halls and Bay is a garage, so they are not counted as rooms",
    );
  });

  it("never says that a hall is a hall, and leaves no space out of the reason", () => {
    // The kind's own word, in any case, or no name at all: the kind is the reason.
    expect(why(["Hall", "hall"])).toBe(" · halls are not counted as rooms");
    expect(why(["HALL", "entry hall"])).toBe(" · halls are not counted as rooms");
    expect(why([null, "entry"])).toBe(" · entries are not counted as rooms");
    expect(why(["", "storage utility"])).toBe(" · storage spaces and utility spaces are not counted as rooms");
    // Some named, some not: the kinds cover both.
    expect(why(["Landing", "hall"], [null, "garage"])).toBe(
      " · Landing is a hall; halls and garages are not counted as rooms",
    );
    // Past the names the line has room for.
    expect(why(...["A", "B", "C", "D"].map((l): [string, string] => [l, "hall"]), ["E", "storage"])).toBe(
      " · A, B, C and D are halls; halls and storage spaces are not counted as rooms",
    );
  });

  it("explains each kind present, for every pair of kinds, and stays short however many spaces there are", () => {
    const nouns = {
      hall: "halls",
      entry: "entries",
      storage: "storage spaces",
      utility: "utility spaces",
      garage: "garages",
    };
    const kinds = Object.keys(nouns) as (keyof typeof nouns)[];
    let pairs = 0;
    for (const a of kinds)
      for (const b of kinds) {
        const said = why([null, a], [null, b]);
        for (const k of kinds) expect(said.includes(nouns[k]), `${k} in ${said}`).toBe(k === a || k === b);
        pairs++;
      }
    expect(pairs).toBe(25);
    // The most it can say: four long names, each on spaces of all five kinds.
    const long = ["a", "b", "c", "d"].map((c) => c.repeat(60_000));
    const most = why(...long.flatMap((l) => kinds.map((k): [string, string] => [l, k])), ["e", "hall"]);
    expect(most.length).toBeLessThan(900);
  });

  it("matches the replay's actual counts and area on the same plans and views", () => {
    for (const source of [house, mixed, inferred, garages, single, plain, repeated, crowded, example("townhouse")]) {
      const d = describe(source);
      expect(d.ok).toBe(true);
      const storeys = d.levels?.map((l) => l.level) ?? [1];
      const check = (line: string, view: number | "all") => {
        const facts = replayFacts(source, { storeys, view });
        if (!facts) throw new Error(`No replay facts for ${view} of ${d.plan}`);
        // The replay keeps its own words (it says the kinds and both areas); the figures are the same.
        const [, rooms = "0", spaces = "0", area, where] =
          / → (?:(\d+) rooms?)?(?: · )?(?:(\d+) (?:other )?spaces? \(.*\))? · total floor area ([\d.]+) m² (inside the walls|to wall centre lines)/.exec(
            line,
          )!;
        expect([Number(rooms), Number(spaces), Number(area), where]).toEqual([
          facts.rooms - (facts.otherSpaces?.count ?? 0),
          facts.otherSpaces?.count ?? 0,
          facts.areaNet ?? facts.areaCentre,
          facts.areaNet === undefined ? "to wall centre lines" : "inside the walls",
        ]);
      };
      if (d.levels) {
        check(factsLineAll(source, d.levels), "all");
        for (const [i, l] of d.levels.entries()) check(factsLine(source, l, l.level), i + 1);
      } else check(factsLine(source, d, null), "all");
    }
  }, 30_000);
});
