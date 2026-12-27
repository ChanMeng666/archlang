/**
 * RM2.3, the locating part of PS4.6: which element a diagnostic in `impact`'s `broke`/`healed` is
 * about when its statement made several (a component placed twice, a `for` body), on which storey,
 * and on which side. A diagnostic that does not say which copy it means names none and lists them
 * (`among`, `among_count`); `preview --review` reads the same rule.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { buildReviewSheet } from "../src/cli/review.js";
import { diagnosticLocator } from "../src/diagnostic-element.js";
import { resolvePlan } from "../src/resolve-full.js";
import { applyLetOverride, compile, impact, lint, makeVirtualWorld } from "../src/index.js";

const set = (source: string, name: string, value: string): string => {
  const o = applyLetOverride(source, name, value);
  if (!o.ok) throw new Error(`--set ${name} refused`);
  return o.source;
};
const found = (ds: ReturnType<typeof impact>["diagnostics"]["broke"]) =>
  ds.map((d) => [d.code, d.element, d.among, d.among_count, d.level]);

suite("impact pairs grid reports by the clause on the element (RM1.4c)", () => {
  const plan = (body: string) => `plan "T" {\n  grid 100\n  ${body}\n}\n`;
  const opening = (kind: string, x: number, width: number) =>
    plan(`wall id=w exterior thickness 200 { (0,0) (5100,0) }\n  ${kind} id=d at (${x},0) width ${width}`);
  const snaps = (before: string, after: string) => {
    const r = impact(before, after);
    expect(r.ok).toBe(true);
    const messages = (ds: typeof r.diagnostics.broke) =>
      ds.filter((d) => d.code === "W_GRID_SNAPPED").map((d) => [d.element, d.message]);
    return { broke: messages(r.diagnostics.broke), healed: messages(r.diagnostics.healed) };
  };

  it.each(["Door", "Window"])("%s moves onto the grid as its width moves off it", (name) => {
    const kind = name.toLowerCase();
    expect(snaps(opening(kind, 1230, 900), opening(kind, 1200, 950))).toEqual({
      healed: [["d", name + ' "d" at (1230, 0) was snapped to (1200, 0) by `grid 100`']],
      broke: [["d", name + ' "d" width 950 was snapped to 1000 by `grid 100`']],
    });
  });

  it("a door's width heals while its position still snaps", () => {
    expect(snaps(opening("door", 1230, 940), opening("door", 1230, 1200))).toEqual({
      healed: [["d", 'Door "d" width 940 was snapped to 900 by `grid 100`']],
      broke: [],
    });
  });

  it("only the first vertex heals, even if the second moves to another off-grid value", () => {
    const polygon = (x: number, y: number) => plan(`room id=p polygon (${x},0) (${y},0) (3000,3000) (0,3000)`);
    for (const next of [3020, 3040]) {
      expect(snaps(polygon(10, 3020), polygon(0, next))).toEqual({
        healed: [["p", 'Room "p" vertex (10, 0) was snapped to (0, 0) by `grid 100`']],
        broke: [],
      });
    }
  });

  const polygon = (points: string) => plan("room id=p polygon " + points);
  const square = "(0,0) (3000,0) (3010,3000) (0,3000)";
  const extra = "(0,0) (1500,0) (3000,0) (3010,3000) (0,3000)";
  const three = "(0,0) (3010,0) (3010,3010) (10,3010)";
  const four = "(10,0) (3010,0) (3010,3010) (10,3010)";
  const first = ["p", 'Room "p" vertex (10, 0) was snapped to (0, 0) by `grid 100`'];
  const total = (n: number) => [
    "p",
    `Room "p" had ${n} vertices snapped by \`grid 100\`. Only the first 3 are listed.`,
  ];

  it.each([
    ["inserting an on-grid point", square, extra],
    ["deleting an on-grid point", extra, square],
    ["starting at another corner", square, "(3010,3000) (0,3000) (0,0) (3000,0)"],
    ["cycling the hidden corner into view", four, "(10,3010) (10,0) (3010,0) (3010,3010)"],
    ["changing one off-grid value at the same index", square, "(0,0) (3000,0) (3030,3000) (0,3000)"],
  ])("%s leaves the same vertex findings", (_, a, b) => {
    expect(snaps(polygon(a), polygon(b))).toEqual({ healed: [], broke: [] });
  });

  it("matches coordinates before indices when a different corner takes a healed vertex's slot", () => {
    const a = polygon("(10,0) (3010,0) (3000,3000) (0,3000)");
    const b = polygon("(3010,0) (3000,3000) (0,3000) (0,0)");
    expect(snaps(a, b)).toEqual({ healed: [first], broke: [] });
  });

  it("4 to 3 heals the first point and the total, leaving the old fourth point alone", () => {
    expect(snaps(polygon(four), polygon(three))).toEqual({ healed: [total(4), first], broke: [] });
  });

  it("3 to 4 adds the first point and the total without healing the new fourth point", () => {
    expect(snaps(polygon(three), polygon(four))).toEqual({ healed: [], broke: [total(4), first] });
  });

  it("reports the larger total on its side when only a hidden vertex changes", () => {
    const a = polygon(four + " (0,1500)");
    const b = polygon(four + " (0,1530)");
    expect(snaps(a, b)).toEqual({ healed: [], broke: [total(5)] });
    expect(snaps(b, a)).toEqual({ healed: [total(5)], broke: [] });
  });

  it("matches repeated coordinates one occurrence at a time", () => {
    const a = polygon("(10,0) (10,0) (3000,0) (3000,3000) (0,3000)");
    const b = polygon("(10,0) (3000,0) (3000,3000) (0,3000)");
    expect(snaps(a, b)).toEqual({ healed: [first], broke: [] });
  });

  it("keeps identical points on separate rooms in a repeated component", () => {
    const copies = (a: number, b: number) =>
      plan(`component Box(x) { room id=p polygon (x,0) (3000,0) (3000,3000) (0,3000) }
  place Box(${a}) as left at (0,0)
  place Box(${b}) as right at (5000,0)`);
    expect(snaps(copies(10, 0), copies(0, 10))).toEqual({
      healed: [["left.p", first[1]]],
      broke: [["right.p", first[1]]],
    });
  });

  it("a radius and a vertex on the same room are separate findings", () => {
    const circle = plan("room id=r circle at (1500,1500) radius 1490");
    const polygon = plan("room id=r polygon (10,0) (3000,0) (3000,3000) (0,3000)");
    expect(snaps(circle, polygon)).toEqual({
      healed: [["r", 'Room "r" radius 1490 was snapped to 1500 by `grid 100`']],
      broke: [["r", 'Room "r" vertex (10, 0) was snapped to (0, 0) by `grid 100`']],
    });
  });
});

const TWICE = `plan "G" {
  units mm
  grid 50
  let A = 1500
  let B = 1500
  let W = 3000
  component unit(o, w) {
    wall id=w exterior thickness 200 { (0,0) (w,0) (w,3000) (0,3000) close }
    room id=r at (0,0) size w x 3000 label "Bedroom"
    door id=d at (o,0) width 800 wall exterior
  }
  place unit(A, 3000) as p at (0,0)
  place unit(B, W) as q at (6000,0)
}
`;

suite("one statement, two instances (PS4.6)", () => {
  it("a diagnostic that carries its instance is on that instance's element, not the first copy", () => {
    const r = impact(TWICE, set(TWICE, "B", "1505"));
    expect(found(r.diagnostics.broke)).toEqual([["W_GRID_SNAPPED", "q.d", undefined, undefined, undefined]]);
    expect(r.summary.some((l) => l.startsWith("  W_GRID_SNAPPED on q.d:"))).toBe(true);
  });
  it("a lint finding, which carries none, is on the element it was raised on", () => {
    const r = impact(TWICE, set(TWICE, "W", "1000"));
    const small = r.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(found(small)).toEqual([["W_ROOM_TOO_SMALL", "q.r", undefined, undefined, undefined]]);
    expect(r.summary.some((l) => l.startsWith("  W_ROOM_TOO_SMALL on q.r:"))).toBe(true);
  });
  it("preview --review rings the instance a diagnostic carries, where it rang none", () => {
    const sheet = buildReviewSheet(set(TWICE, "B", "1505"), {});
    if ("kind" in sheet) throw new Error(`no sheet: ${sheet.kind}`);
    const snap = sheet.marks.find((m) => m.code === "W_GRID_SNAPPED")!;
    expect(snap.ringed.map((x) => x.id)).toEqual(["q.d"]);
    expect(snap.unringed).toBeUndefined();
  });
});

suite("a `for` body (PS4.6)", () => {
  const ROW = `plan "F" {
  units mm
  let D = 1200
  room id=hall at (0,0) size 12000x4000 label "Hall"
  for i in 0..6 {
    furniture chair at (500 + i*D, 500) size 600x600
  }
}
`;
  it("each of a loop's findings names its own copy", () => {
    const r = impact(ROW, set(ROW, "D", "500"));
    const overlaps = r.diagnostics.broke.filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps.length).toBeGreaterThan(0);
    // Chair i overlaps chair i - 1, and the later of the two is the one it is raised on.
    expect(overlaps.map((d) => d.element)).toEqual(["chair_2", "chair_3", "chair_4", "chair_5", "chair_6"]);
    for (const d of overlaps) expect(d.among).toBeUndefined();
  });
  it("one read back from JSON has no such record: it names none, and lists the copies", () => {
    const src = set(ROW, "D", "500");
    const elements = resolvePlan(src).ir!.elements;
    const locate = diagnosticLocator(elements);
    const overlaps = lint(src).filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps).toHaveLength(5);
    for (const [k, d] of overlaps.entries()) {
      expect(locate(d, false).element?.id).toBe(`chair_${k + 2}`);
      const posted = locate(JSON.parse(JSON.stringify(d)) as typeof d, false);
      expect(posted.element).toBeUndefined();
      expect(posted.among).toHaveLength(6);
    }
    // The record is beside the diagnostic: nothing it prints has grown.
    expect(Object.keys(overlaps[0]!.span!)).toEqual(["start", "end"]);
  });
  it("a hint that quotes one copy's id places the diagnostic on it", () => {
    const loop = readFileSync("test/review-sheet/p10-loopfurn.arch", "utf8");
    const bare = loop.slice(0, loop.indexOf("  for i in")) + "}\n";
    const r = impact(bare, loop);
    expect(r.ok).toBe(true);
    const facing = r.diagnostics.broke.filter((d) => d.code === "W_SEAT_FACING_AWAY").map((d) => d.element);
    // The three in the loop by the id their hint quotes; `chair_7` is the one written on its own.
    expect(facing.slice().sort()).toEqual(["chair_2", "chair_4", "chair_6", "chair_7"]);
    // An overlap quotes the category, not an id: the chair it was raised on is recorded.
    const overlaps = r.diagnostics.broke.filter((d) => d.code === "W_FURNITURE_OVERLAP");
    expect(overlaps.map((d) => d.element).sort()).toEqual(["chair_2", "chair_4", "chair_6", "chair_7"]);
  });
  it("findings that say no piece still pair on their statement when something else is edited", () => {
    const tight = set(ROW, "D", "500");
    const count = impact(tight, tight).diagnostics.unchanged_count;
    const r = impact(tight, tight.replace('label "Hall"', 'label "Room"'));
    expect(r.changed.map((c) => c.name)).toEqual(["hall"]);
    expect(r.diagnostics).toEqual({ broke: [], healed: [], unchanged_count: count });
  });
});

suite("two storeys with the same room (PS4.6)", () => {
  const HOUSE = `plan "L" {
  units mm
  let A = 3000
  let B = 3000
  component unit(w) {
    room id=r at (0,0) size w x 3000 label "Bedroom"
  }
  level 1 "Ground" {
    place unit(A) as g at (0,0)
  }
  level 2 "First" {
    place unit(B) as f at (0,0)
  }
}
`;
  it("only the storey that changed has the diagnostic, on its own element", () => {
    const up = impact(HOUSE, set(HOUSE, "B", "1000"));
    expect(found(up.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL"))).toEqual([
      ["W_ROOM_TOO_SMALL", "f.r", undefined, undefined, 2],
    ]);
    const down = impact(HOUSE, set(HOUSE, "A", "1000"));
    expect(found(down.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL"))).toEqual([
      ["W_ROOM_TOO_SMALL", "g.r", undefined, undefined, 1],
    ]);
  });
});

suite("an element that was taken away (PS4.6)", () => {
  it("its healed diagnostic is read on the before side only", () => {
    const before = set(TWICE, "B", "1505");
    const after = before.replace("  place unit(B, W) as q at (6000,0)\n", "");
    expect(after).not.toBe(before);
    const r = impact(before, after);
    expect(found(r.diagnostics.healed.filter((d) => d.code === "W_GRID_SNAPPED"))).toEqual([
      ["W_GRID_SNAPPED", "q.d", undefined, undefined, undefined],
    ]);
    expect(r.diagnostics.broke.filter((d) => d.element === "q.d" || d.among?.includes("q.d"))).toEqual([]);
    // What is left of the statement is one element, so a diagnostic on it names it again.
    const small = impact(after, set(after, "A", "1505"));
    expect(found(small.diagnostics.broke)).toEqual([["W_GRID_SNAPPED", "p.d", undefined, undefined, undefined]]);
  });
});

const short = (r: ReturnType<typeof impact>) => ({
  broke: r.diagnostics.broke.map((d) => `${d.code} ${d.element ?? d.among?.join("|")}`),
  healed: r.diagnostics.healed.map((d) => `${d.code} ${d.element ?? d.among?.join("|")}`),
});

suite("pairing the two sides: a new finding is never taken for an old one", () => {
  const ROOM = (desks: string) => `plan "P" {
  units mm
  room id=c at (0,0) size 9000x4000
  for i in 0..3 { furniture chair at (i*3000 + 1000, 1700) size 500x500 }
${desks}}
`;
  const far = "  furniture desk at (6500,800) size 1600x800\n";
  const near = "  furniture desk at (500,800) size 1600x800\n";
  const facing = (r: ReturnType<typeof impact>) => {
    const of = (xs: typeof r.diagnostics.broke) =>
      xs.filter((d) => d.code === "W_SEAT_FACING_AWAY").map((d) => d.element);
    return { broke: of(r.diagnostics.broke), healed: of(r.diagnostics.healed) };
  };
  it("one copy had it and another gets it: the new one is on the other copy", () => {
    expect(facing(impact(ROOM(far), ROOM(far + near)))).toEqual({ broke: ["chair_1"], healed: [] });
    expect(facing(impact(ROOM(far + near), ROOM(far)))).toEqual({ broke: [], healed: ["chair_1"] });
  });
  it("it leaves one copy for another: one healed and one broke, not nothing", () => {
    expect(facing(impact(ROOM(far), ROOM(near)))).toEqual({ broke: ["chair_1"], healed: ["chair_3"] });
  });

  it("the first of two copies is taken away: what the other had is unchanged", () => {
    const both = set(TWICE.replace("place unit(A, 3000)", "place unit(A, W)"), "W", "1000");
    const after = both.replace("  place unit(A, W) as p at (0,0)\n", "");
    expect(after).not.toBe(both);
    const r = impact(both, after);
    expect(r.diagnostics.broke).toEqual([]);
    // The finding that is gone is the one on the room that is gone.
    expect(found(r.diagnostics.healed.filter((d) => d.code === "W_ROOM_TOO_SMALL"))).toEqual([
      ["W_ROOM_TOO_SMALL", "p.r", undefined, undefined, undefined],
    ]);
    expect(r.diagnostics.unchanged_count).toBe(impact(after, after).diagnostics.unchanged_count);
  });

  it("a blocked clearance that stays blocked by something else is one finding", () => {
    const plan = (px: string, desk: string) => `plan "S" {
  units mm
  room id=hall at (0,0) size 12000x6000
  component c() {
    furniture id=s sofa at (0,0) size 2000x800 clear front 900
  }
  place c() as p at ${px}
  place c() as q at (0,0)
${desk}}
`;
    const before = plan("(6000,0)", "  furniture desk at (500,1300) size 1600x800\n");
    const after = plan("(0,1300)", "");
    const blocked = (src: string) => lint(src).filter((d) => d.code === "W_FURN_CLEAR_FRONT").length;
    expect([blocked(before), blocked(after)]).toEqual([1, 1]);
    const r = impact(before, after);
    expect(short(r)).toEqual({ broke: [], healed: [] });
  });

  it("a label spelled like another copy's id does not place a lint finding", () => {
    const rooms = `plan "L" {
  units mm
  let S = 0
  for i in 0..3 { room at (i*4000,0) size (3000 - i*S) x 1500 label "room_{i}" }
}
`;
    const r = impact(rooms, set(rooms, "S", "1000"));
    const small = r.diagnostics.broke.filter((d) => d.code === "W_ROOM_TOO_SMALL");
    // The rooms labelled room_1 and room_2 are room_2 and room_3: the message quotes the label.
    expect(small.map((d) => d.message.split('"')[1])).toEqual(["room_1", "room_2"]);
    expect(small.map((d) => d.element)).toEqual(["room_2", "room_3"]);
    const sheet = buildReviewSheet(set(rooms, "S", "1000"), {});
    if ("kind" in sheet) throw new Error(`no sheet: ${sheet.kind}`);
    const marks = sheet.marks.filter((x) => x.code === "W_ROOM_TOO_SMALL");
    expect(marks.map((m) => m.ringed.map((x) => x.id))).toEqual([["room_2"], ["room_3"]]);
  });
});

suite("two findings that say no element and quote other labels", () => {
  const rooms = (p: number, q: number) => `plan "B" {
  units mm
  for i in 0..2 { room at (i*4000,0) size (${p} + i*(${q} - ${p})) x 1500 label "Bed {i}" }
}
`;
  it("are one healed and one broke, not one unchanged", () => {
    const r = impact(rooms(1000, 3000), rooms(3000, 1000));
    const small = (xs: typeof r.diagnostics.broke) =>
      xs.filter((d) => d.code === "W_ROOM_TOO_SMALL").map((d) => d.message.split('"')[1]);
    expect([small(r.diagnostics.healed), small(r.diagnostics.broke)]).toEqual([["Bed 0"], ["Bed 1"]]);
    // The same label on both sides is still one finding, whatever else its text says.
    const same = impact(rooms(1000, 3000), rooms(1200, 3000));
    expect([small(same.diagnostics.healed), small(same.diagnostics.broke)]).toEqual([[], []]);
  });
});

suite("an imported component, and one inside another (PS4.6)", () => {
  const UNIT = `component unit(o) {
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
    room id=r at (0,0) size 3000 x 3000 label "Bedroom"
    door id=d at (o,0) width 800 wall exterior
  }`;
  const world = makeVirtualWorld({ "lib/unit.arch": `plan "lib" {\n  ${UNIT}\n}\n` });
  const imported = (a: number, b: number) => `plan "I" {
  units mm
  grid 50
  import "lib/unit.arch": unit
  place unit(${a}) as p at (0,0)
  place unit(${b}) as q at (6000,0)
}
`;
  const nested = (a: number, b: number) => `plan "N" {
  units mm
  grid 50
  ${UNIT}
  component outer(o) { place unit(o) as i at (0,0) }
  place outer(${a}) as p at (0,0)
  place outer(${b}) as q at (6000,0)
}
`;
  it("the two values exchanged: healed on one instance, broke on the other", () => {
    expect(short(impact(imported(1505, 1500), imported(1500, 1505), { world }))).toEqual({
      broke: ["W_GRID_SNAPPED q.d"],
      healed: ["W_GRID_SNAPPED p.d"],
    });
    expect(short(impact(nested(1505, 1500), nested(1500, 1505)))).toEqual({
      broke: ["W_GRID_SNAPPED q.i.d"],
      healed: ["W_GRID_SNAPPED p.i.d"],
    });
  });
  it("one copy had it and the other gets it too: only the new one is reported", () => {
    expect(short(impact(imported(1505, 1500), imported(1505, 1505), { world }))).toEqual({
      broke: ["W_GRID_SNAPPED q.d"],
      healed: [],
    });
    expect(short(impact(nested(1505, 1500), nested(1505, 1505)))).toEqual({
      broke: ["W_GRID_SNAPPED q.i.d"],
      healed: [],
    });
  });
  it("preview --review rings the imported instance", () => {
    const sheet = buildReviewSheet(imported(1500, 1505), { world });
    if ("kind" in sheet) throw new Error(`no sheet: ${sheet.kind}`);
    expect(sheet.marks.find((m) => m.code === "W_GRID_SNAPPED")!.ringed.map((x) => x.id)).toEqual(["q.d"]);
  });
});

suite("a door with no id that got another number", () => {
  const plan = (first: string) => `plan "D" {
  units mm
  grid 50
  wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
  room id=r at (0,0) size 9000x4000
${first}  door at (6005,0) width 800 wall exterior
}
`;
  it("keeps its finding", () => {
    const before = plan("");
    const r = impact(before, plan("  door at (2000,0) width 800 wall exterior\n"));
    expect(compile(before).diagnostics.filter((d) => d.code === "W_GRID_SNAPPED")).toHaveLength(1);
    const snapped = (xs: typeof r.diagnostics.broke) => xs.filter((d) => d.code === "W_GRID_SNAPPED");
    expect([snapped(r.diagnostics.broke), snapped(r.diagnostics.healed)]).toEqual([[], []]);
  });
});

/** Each listed finding as `code element`, with its storey on a plan of several. */
const told = (a: string, b: string) => {
  const r = impact(a, b);
  expect(r.ok).toBe(true);
  const of = (xs: typeof r.diagnostics.broke) =>
    xs.map((d) => `${d.code} ${d.element}${d.level !== undefined ? ` L${d.level}` : ""}`);
  return { healed: of(r.diagnostics.healed), broke: of(r.diagnostics.broke), unchanged: r.diagnostics.unchanged_count };
};
/** `body` as a one-storey plan, or as the upper storey of two. */
const storeys = (upper: boolean, body: string): string =>
  upper
    ? `plan "T" {\n  units mm\n  grid 50\n  level 1 {\n    room id=g at (0,0) size 6000x4000\n  }\n  level 2 {\n${body}  }\n}\n`
    : `plan "T" {\n  units mm\n  grid 50\n${body}}\n`;

suite.each([
  ["the lowest storey", false, ""],
  ["a storey above", true, " L2"],
] as const)("a new automatic id spelled like an id the other side wrote: %s", (_, upper, at) => {
  const ROOM = "  room id=r at (0,0) size 6000x4000\n";
  const written = "  furniture id=table_1 table at (500,500) size 810x800\n";
  const unnamed = (w: number) => `  furniture table at (3000,500) size ${w}x800\n`;
  const snapped = (r: ReturnType<typeof told>, side: "healed" | "broke") =>
    r[side].filter((x) => x.startsWith("W_GRID_SNAPPED"));

  it("the written piece is taken away: its finding healed, the other piece's stays", () => {
    // Before: `table_1` (written) and `table_2`, both off the grid. After: the second alone, now `table_1`.
    const r = told(storeys(upper, ROOM + written + unnamed(810)), storeys(upper, ROOM + unnamed(810)));
    expect(snapped(r, "healed")).toEqual([`W_GRID_SNAPPED table_1${at}`]);
    expect(snapped(r, "broke")).toEqual([]);
  });
  it("and the other piece goes off the grid in the same edit: one healed, one broke", () => {
    const r = told(storeys(upper, ROOM + written + unnamed(800)), storeys(upper, ROOM + unnamed(810)));
    expect(snapped(r, "healed")).toEqual([`W_GRID_SNAPPED table_1${at}`]);
    expect(snapped(r, "broke")).toEqual([`W_GRID_SNAPPED table_1${at}`]);
  });
  it("a room's written id that a new chair's number is spelled like", () => {
    // Before: the room is `chair_1`, off the grid. After: the room is `r`, and the chair (now `chair_1`) is off it.
    const before = "  room id=chair_1 at (0,0) size 6010x4000\n  furniture chair at (3000,500) size 400x400\n";
    const after = "  room id=r at (0,0) size 6000x4000\n  furniture chair at (3000,500) size 410x400\n";
    const r = told(storeys(upper, before), storeys(upper, after));
    expect(snapped(r, "healed")).toEqual([`W_GRID_SNAPPED chair_1${at}`]);
    expect(snapped(r, "broke")).toEqual([`W_GRID_SNAPPED chair_1${at}`]);
  });
});

suite.each([
  ["the lowest storey", false],
  ["a storey above", true],
] as const)("a finding on a wall with no id follows the wall (PS0.23): %s", (_, upper) => {
  const shell = (...walls: string[]): string =>
    storeys(
      upper,
      `  room id=r at (0,0) size 6000x4000\n  walls from rooms exterior 200 partition 100\n${walls.map((w) => `  wall partition thickness 100 { ${w} }\n`).join("")}`,
    );
  const [OUT, IN] = ["(9000,0) (9000,3000)", "(4000,0) (4000,4000)"];
  const outside = (r: ReturnType<typeof told>, side: "healed" | "broke") =>
    r[side].filter((x) => x.startsWith("W_WALL_OUTSIDE_SHELL"));

  it("two walls written in the other order: no row, and no finding healed or broke", () => {
    const [a, b] = [shell(OUT, IN), shell(IN, OUT)];
    expect(lint(a).filter((d) => d.code === "W_WALL_OUTSIDE_SHELL")).toHaveLength(1);
    const r = told(a, b);
    expect([outside(r, "healed"), outside(r, "broke")]).toEqual([[], []]);
    expect(r.unchanged).toBe(told(a, a).unchanged);
  });
  it("the wall ahead of it is taken away: the finding stays with its wall under the new number", () => {
    const r = told(shell(IN, OUT), shell(OUT));
    expect([outside(r, "healed"), outside(r, "broke")]).toEqual([[], []]);
  });
  it("the wall with the finding is taken away: healed, not passed to the wall that took its number", () => {
    const r = told(shell(OUT, IN), shell(IN));
    expect(outside(r, "healed")).toHaveLength(1);
    expect(outside(r, "broke")).toEqual([]);
  });
});

suite("a label the edit wrote is the same finding in other words", () => {
  const rooms = (label: string): string =>
    `plan "p" {\n  units mm\n  for i in 0..3 { room at (i * 3000,0) size 1000x1000 label "${label}" }\n}\n`;
  it("every room of a loop relabeled: its findings are unchanged, not all healed and all broke", () => {
    const [a, b] = [rooms("Xa"), rooms("Xb")];
    const small = lint(a).filter((d) => d.code === "W_ROOM_TOO_SMALL");
    expect(small).toHaveLength(3);
    expect(small[0]!.message).toContain('"Xa"');
    const r = told(a, b);
    expect(r.healed.filter((x) => x.startsWith("W_ROOM_TOO_SMALL"))).toEqual([]);
    expect(r.broke.filter((x) => x.startsWith("W_ROOM_TOO_SMALL"))).toEqual([]);
  });
});
