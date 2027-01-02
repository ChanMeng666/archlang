/**
 * The clear width of a door that slides (card RM9.949). A `sliding` door draws two panels on two tracks and only
 * one moves, so half its doorway opens, as at a `glazed_sliding` door. `describe()`, `lint` and the door-by-door
 * readings (`tools/door-widths`) give that one figure. A `pocket` or `barn` door parks clear of the doorway and
 * keeps its whole width.
 */
import { afterEach, describe as suite, expect, it, vi } from "vitest";
import { describe, diagnosticValues, lint } from "../src/index.js";

const CLEARANCE = "W_DOOR_CLEARANCE";
const PATH = "W_PATH_TOO_NARROW";

/** Two rooms: a 1200 mm way in, and the door under test between them. */
const house = (door: string, extra = "", frame = ""): string => `plan "H" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,5000) (0,5000) close }
    wall id=p partition thickness 100 { (4000,0) (4000,5000) }
    room id=a at (0,0) size 4000x5000 label "Front" uses living
    room id=b at (4000,0) size 4000x5000 label "Back" uses storage
    opening id=front on w at 2000 width 1200
    ${door}
    ${extra}
  }
  place unit() as u at (0,0)${frame}
}`;
const inner = (kind: string, width: number, tail = ""): string =>
  `door id=d ${kind} on p at 2500 width ${width}${tail}`;

const edge = (src: string) => describe(src).access.edges.find((e) => e.doorId === "u.d")!;
const room = (src: string) => describe(src).circulation!.rooms.find((r) => r.roomId === "u.b")!;
const found = (src: string, code: string) => lint(src).filter((d) => d.code === code);

suite("how much of a doorway opens", () => {
  it.each([
    ["sliding", "", 690],
    ["sliding", " slide right", 690],
    ["sliding", " open 0", 690],
    ["sliding", " open 1", 690],
    ["glazed_sliding", "", 690],
    ["glazed_sliding", " slide both", 690],
    ["double", "", 690],
    ["pocket", "", 1440],
    ["pocket", " slide right open 0", 1440],
    ["pocket", " slide both", 1440],
    ["barn", "", 1440],
    ["barn", " slide both", 1440],
    ["bifold", "", 1440],
    ["garage", "", 1440],
  ])("a 1500 mm %s door%s is estimated at %i mm clear", (kind, tail, clear) => {
    for (const frame of ["", " rotate 90", " mirror x", " mirror y", " rotate 270 mirror x"]) {
      const src = house(inner(kind, 1500, tail), "", frame);
      expect(edge(src), frame).toMatchObject({ nominalWidth: 1500, estimatedClearWidth: clear });
      // The route in reads the same figure as the door, up to the 1200 mm way in.
      const access = describe(src).access.rooms.find((r) => r.id === "u.b")!;
      expect(access.bottleneckClearWidth, frame).toBe(Math.min(clear, 1200));
      expect(room(src).bottleneckClearWidthMm, frame).toBe(Math.min(clear, 1200));
    }
  });

  it("a front door reads one panel too, whichever half a piece of furniture leaves", () => {
    const front = (x: number): string => `plan "F" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=a at (0,0) size 8000x6000 label "Room"
  door id=d sliding at (4000,6000) width 3000
  furniture sofa at (${x},5000) size 1900x900
}`;
    // The sofa leaves 1000 mm of the 3000 on one side or the other.
    for (const x of [2600, 3500])
      expect(describe(front(x)).circulation!.rooms[0]).toMatchObject({ bottleneckClearWidthMm: 1000 });
    expect(describe(front(100)).circulation!.rooms[0]).toMatchObject({ bottleneckClearWidthMm: 1440 });
  });

  it("is read on every storey and for each door a loop draws", () => {
    const src = `plan "L" { units mm
  level 1 "Ground" height 2800 {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
    room id=a at (0,0) size 9000x4000
    for i in 0..3 { door sliding on w at 1500 + i * 3000 width 1500 }
  }
  level 2 "Upper" {
    wall id=w exterior thickness 200 { (0,0) (9000,0) (9000,4000) (0,4000) close }
    room id=a at (0,0) size 9000x4000
    door sliding on w at 1500 width 1500
  }
}`;
    const edges = describe(src).levels!.map((l) => l.access.edges.map((e) => e.estimatedClearWidth));
    expect(edges).toEqual([[690, 690, 690], [690]]);
  });
});

suite("the four panels of `glazed_sliding … slide both` (RM9.1063)", () => {
  const front = (door: string, x: number, size: string, frame = ""): string => `plan "F" {
  units mm
  component unit() {
    wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
    room id=a at (0,0) size 8000x6000 label "Room"
    door id=d ${door}
    furniture id=s sofa at (${x},5000) size ${size}
  }
  place unit() as u at (0,0)${frame}
}`;
  const walk = (src: string) => describe(src).circulation?.rooms[0]?.bottleneckClearWidthMm;

  it("from outside only the middle half is a way in: as a `pocket` door of that width there", () => {
    let narrower = 0;
    let unlike = 0;
    for (const frame of ["", " rotate 90 mirror y"])
      for (const size of ["600x900", "1300x900", "1900x900"])
        for (let x = 1500; x <= 5500; x += 800) {
          const four = walk(front("glazed_sliding at (4000,6000) width 3000 slide both", x, size, frame));
          const half = walk(front("pocket at (4000,6000) width 1500", x, size, frame));
          expect(four, `${size} at ${x}${frame}`).toBe(half);
          if (four !== 1440) narrower++;
          if (four !== walk(front("glazed_sliding at (4000,6000) width 3000", x, size, frame))) unlike++;
        }
    expect(narrower).toBeGreaterThan(12);
    expect(unlike).toBeGreaterThan(12);
  });

  it("a column in the middle half narrows it, one before a fixed panel does not", () => {
    const inside = (x: number): string =>
      house("door id=d glazed_sliding on p at 2500 width 3000 slide both", `column at (3900,${x}) size 200x200`);
    // The doorway's own row reads the same part of it as the walk.
    const row = (src: string) =>
      describe(src, { facts: ["clearances"] }).clearances!.doorways.find((d) => d.id === "u.d")!.clear_width_mm;
    expect([row(inside(1100)), room(inside(1100)).bottleneckClearWidthMm]).toEqual([1440, 1200]);
    // The middle half runs from 1750 to 3250: 1750 to 2400 is left, or 2600 to 3250.
    expect([row(inside(2400)), room(inside(2400)).bottleneckClearWidthMm]).toEqual([650, 650]);
  });

  it("the warnings name the panels that move, and the width they quote clears them", () => {
    const four = (width: number) => house(inner("glazed_sliding", width, " slide both"));
    const [d] = found(four(1398), CLEARANCE);
    expect(d!.message).toBe(
      "Door is a glazed sliding door that leaves 699 mm to walk through (under the 700 mm minimum nominal width): the middle two of its four panels move.",
    );
    expect(d!.hints).toEqual(["Widen it to at least 1400 mm, half of it 700 mm."]);
    expect(found(four(1400), CLEARANCE)).toEqual([]);
    const [p] = found(four(1000), PATH);
    expect(p!.message).toContain("(the middle two of its four panels)");
    const hint = p!.hints!.join("\n");
    expect(hint).toContain("the middle two of its four panels move, so a person passes through half of it, 760)");
    expect(hint).not.toMatch(/each panel|passes through one/);
    const wider = Number(/to `width (\d+)`/.exec(hint)![1]!);
    expect(wider).toBe(1520);
    const codes = lint(four(wider)).map((x) => x.code);
    expect(codes).not.toContain(CLEARANCE);
    expect(codes).not.toContain(PATH);
  });
});

suite("what lint says of it", () => {
  it("judges the panel, at the limit and one millimetre under it", () => {
    expect(found(house(inner("sliding", 1400)), CLEARANCE)).toEqual([]);
    const [d] = found(house(inner("sliding", 1398)), CLEARANCE);
    expect(d!.message).toBe(
      "Door is a sliding door that leaves 699 mm to walk through (under the 700 mm minimum nominal width): one panel of two moves.",
    );
    expect(d!.hints).toEqual(["Widen it to at least 1400 mm, two 700 mm panels."]);
    expect(found(house(inner("sliding", 1520)), PATH)).toEqual([]);
    expect(found(house(inner("sliding", 1518)), PATH)).toHaveLength(1);
  });

  it.each([800, 1000, 1200])("quotes a width that clears both warnings on a %i mm door", (width) => {
    const src = house(inner("sliding", width));
    expect(found(src, CLEARANCE)).toHaveLength(1);
    const [d] = found(src, PATH);
    expect(d!.message).toContain("the sliding door between ");
    expect(d!.message).toContain("(one of its two panels)");
    const wider = /to `width (\d+)`/.exec(d!.hints!.join("\n"))![1]!;
    const fixed = lint(house(inner("sliding", Number(wider)))).map((x) => x.code);
    expect(fixed).not.toContain(CLEARANCE);
    expect(fixed).not.toContain(PATH);
  });

  it.each(["pocket", "pocket slide right", "barn"])("keeps a one-leaf %s door as it was", (form) => {
    const [kind, tail = ""] = form.split(/ (.*)/);
    for (const [width, clear] of [
      [760, 700],
      [800, 740],
      [1500, 1440],
    ] as const) {
      const src = house(inner(kind!, width, tail && ` ${tail}`));
      expect(edge(src)).toMatchObject({ nominalWidth: width, estimatedClearWidth: clear });
      expect(lint(src).map((d) => d.code)).not.toContain(CLEARANCE);
      expect(lint(src).map((d) => d.code)).not.toContain(PATH);
    }
    const narrow = house(inner(kind!, 690, tail && ` ${tail}`));
    expect(found(narrow, CLEARANCE).map((d) => d.message)).toEqual([
      "Door is 690 mm wide (under the 700 mm minimum nominal width).",
    ]);
  });
});

suite("`sliding` is offered only where its open half passes a person", () => {
  /** A swinging leaf with a cabinet either side of the wall, and no wall left for a pocket panel. */
  const jammed = (width: number): string =>
    `plan "J" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0) size 4000x4000 uses living
  room id=b at (4000,0) size 4000x4000 uses hall
  door id=front on w at 2000 width 1000 swing out
  DOOR
  opening on p at 500 width 700
  opening on p at 3500 width 700
  furniture cabinet at (3300,1700) size 300x600
  furniture cabinet at (4400,1700) size 300x600
}`.replace("DOOR", `door id=d on p at 2000 width ${width} hinge left swing in`);

  it.each([
    [1200, false],
    [1500, false],
    [1600, true],
  ])("a %i mm doorway: %s", (width, offered) => {
    const src = jammed(width);
    const [d] = found(src, "W_SWING_OBSTRUCTED");
    const hints = d!.hints!.join("\n");
    const statement = /`(door sliding [^`]+)`/.exec(hints)?.[1];
    expect(statement !== undefined, hints).toBe(offered);
    if (!statement) return;
    const next = lint(src.replace(/door id=d .*/, statement)).map((x) => x.code);
    for (const code of ["W_SWING_OBSTRUCTED", CLEARANCE, PATH]) expect(next).not.toContain(code);
  });

  it.each([
    [1500, false],
    [1600, true],
  ])("a hinged leaf %i mm wide, which is too wide to swing: %s", (width, offered) => {
    const [d] = found(house(inner("", width)), "W_LEAF_TOO_WIDE");
    const hint = d!.hints!.join("\n");
    expect(hint).toContain("`bifold` door");
    expect(hint.includes("`sliding`")).toBe(offered);
    // Written as the kind the hint names, the door raises neither warning.
    for (const kind of offered ? ["sliding", "bifold"] : ["bifold"]) {
      const next = lint(house(inner(kind, width))).map((x) => x.code);
      for (const code of ["W_LEAF_TOO_WIDE", CLEARANCE, PATH]) expect(next, kind).not.toContain(code);
    }
  });
});

suite("the door-by-door readings (tools/door-widths)", () => {
  afterEach(() => {
    vi.doUnmock("@chanmeng666/archlang");
    vi.resetModules();
  });
  // @ts-expect-error Plain Node recipe outside the TypeScript program.
  const load = () => import("../tools/door-widths/check.mjs");

  it("name the panel the estimate reads, and print describe()'s own figure", async () => {
    const { doorWidths, toText } = await load();
    const report = doorWidths(house(inner("sliding", 1500)));
    const row = report.storeys[0].doorways.find((r: { id: string }) => r.id === "u.d");
    expect(row).toMatchObject({ leaves: 2, leaf_mm: 750, estimated_over_mm: 750, estimate_mm: 690, deductions: 1 });
    expect(row.estimate_mm).toBe(edge(house(inner("sliding", 1500))).estimatedClearWidth);
    expect(toText(report)).toContain("plan estimate   690 mm (750 mm, less 60 mm once)");
  });

  it("say `not measured` for a kind whose number of panels is not known", async () => {
    vi.resetModules();
    vi.doMock("@chanmeng666/archlang", () => ({
      diagnosticValues,
      lint,
      describe: (src: string) => {
        const s = describe(src);
        return { ...s, doors: s.doors.map((d) => (d.id === "u.d" ? { ...d, kind: "telescopic" } : d)) };
      },
    }));
    const { doorWidths, toText } = await load();
    const report = doorWidths(house(inner("sliding", 1500)));
    const row = report.storeys[0].doorways.find((r: { id: string }) => r.id === "u.d");
    expect(row).toMatchObject({ leaves: null, leaf_mm: null, estimate_mm: null, deduction_mm: null });
    expect(row.missing.estimate_mm).toBe("not measured, this script does not know the kind telescopic");
    expect(toText(report)).toContain("plan estimate   not measured, this script does not know the kind telescopic");
  });
});
