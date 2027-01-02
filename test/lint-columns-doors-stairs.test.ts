/**
 * What the column, door and stair rules missed, reported wrongly or explained badly (card RM9.503).
 * Every distance is worked out by hand from the source.
 */
import { describe as suite, expect, it } from "vitest";

import { doorColumnWidths } from "../src/analyze/door-column-width.js";
import { applyFixes, compile, describe, lint, resolvePlan } from "../src/index.js";
import { DEFAULT_RULESET, LINT_RULES, lintWithCoverage } from "../src/lint.js";
import { buildLintContext } from "../src/lint/context.js";
import { exitApproachBlocked } from "../src/lint/rules/doors.js";
import { lintStoreys } from "../src/lint/storeys.js";

const at = (height: number, ...body: string[]): string =>
  `plan "F" {\n  units mm\n  height ${height}\n    ${body.join("\n    ")}\n}\n`;
const one = (...body: string[]): string => at(2745, ...body);
const ok = (src: string): string => {
  expect(compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return src;
};
const found = (src: string, code: string, options?: Parameters<typeof lint>[1]) =>
  lint(ok(src), options).filter((d) => d.code === code);
const hints = (src: string, code: string): string =>
  found(src, code)
    .flatMap((d) => d.hints ?? [])
    .join("\n");
/** The plan drawn as a part, placed `how`. */
const placed = (how: string, ...body: string[]): string =>
  one(`component c() {\n${body.join("\n")}\n}`, `place c() as u at (20000,20000) ${how}`);
const TURNS = ["", "rotate 90", "rotate 180", "mirror x", "mirror y"];

const SHELL = "wall id=n exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const FLOOR = "room id=a at (0,0) size 6000x4000";
const HALL = "wall id=n exterior thickness 200 { (0,0) (8000,0) (8000,8000) (0,8000) close }";

suite("a column at a door jamb (RM9.503)", () => {
  const door = "door id=d on n at 3000 width 1000 swing out";
  const post = (x: number, y = 100, w = 350) => `column at (${x},${y}) size ${w}x300`;
  const plan = (...posts: string[]) => one(SHELL, FLOOR, door, ...posts);
  const widths = (src: string) => {
    const facts = describe(ok(src), { facts: ["clearances"] });
    return [facts.clearances!.doorways[0]!.clear_width_mm, facts.circulation!.rooms[0]!.bottleneckClearWidthMm];
  };

  // Jambs at 2500 and 3500. The door alone passes 940. A post flush with the inside
  // face, taking 350 from either end, leaves 650. A post against the outside of a jamb takes none.
  it.each([
    [2500, 650],
    [3150, 650],
    [2150, 940],
    [3500, 940],
    [3501, 940],
  ])("reads the uninterrupted span with the post at x = %i", (x, clear) => {
    const src = plan(post(x));
    expect(widths(src)).toEqual([clear, clear]);
    const walk = found(src, "W_PATH_TOO_NARROW");
    expect(walk.map((d) => d.message)).toEqual(clear < 700 ? [expect.stringContaining("650 mm")] : []);
    if (clear === 940) expect(found(src, "W_DOORWAY_BLOCKED")).toEqual([]);
  });

  it.each(["rotate 90", "mirror x", "rotate 270 mirror y"])("follows both jambs through %s", (how) => {
    for (const x of [2500, 3150]) expect(widths(placed(how, SHELL, FLOOR, door, post(x)))).toEqual([650, 650]);
  });

  it("limits a cased opening at either jamb in the measured width and the walk", () => {
    const opening = "opening id=d on n at 3000 width 1000";
    for (const turn of TURNS) {
      const src = placed(turn, SHELL, FLOOR, opening, post(3150, 101));
      expect(widths(src)).toEqual([650, 650]);
      expect(found(src, "W_PATH_TOO_NARROW").map((d) => d.message)).toEqual([expect.stringContaining("650 mm")]);
      expect(widths(placed(turn, SHELL, FLOOR, opening, post(3150, 102)))).toEqual([1000, 1000]);
    }
    expect(widths(one(SHELL, FLOOR, opening, post(2900, -100, 200)))).toEqual([400, 400]);
    const inner = partition(1200, [post(2500, 2100)]).replace(
      "door id=d on i at 3000 width 1000 swing out",
      "opening id=d on i at 3000 width 1000",
    );
    const facts = describe(ok(inner), { facts: ["clearances"] });
    expect(facts.clearances!.doorways.map((d) => d.clear_width_mm)).toEqual([1140, 650]);
    expect(facts.circulation!.rooms.map((r) => r.bottleneckClearWidthMm)).toEqual([1140, 650]);
    expect(found(inner.replace("350x300", "300x300"), "W_PATH_TOO_NARROW")).toEqual([]);
  });

  it("explains the clear span at a cased opening and clears the warning after the move", () => {
    const opening = "opening id=d on n at 3000 width 1000";
    const src = one(SHELL, FLOOR, opening, post(2500));
    const [warning] = found(src, "W_DOORWAY_BLOCKED");
    expect(warning!.hints!.join(" ")).toContain("longest span clear of columns is 650 mm of the 1000 mm");
    expect(warning!.fixes).toHaveLength(1);
    const fixed = applyFixes(src, warning!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
    expect(found(fixed, "W_DOORWAY_BLOCKED")).toEqual([]);
    expect(widths(fixed)).toEqual([1000, 1000]);
    const away = one(SHELL, FLOOR, opening, post(2500, 102));
    expect(found(away, "W_DOORWAY_BLOCKED")).toHaveLength(1);
    expect(hints(away, "W_DOORWAY_BLOCKED")).not.toContain("longest span");
  });

  it("keeps a column upstairs out of the identical doorway below", () => {
    const level = (n: number, body: string) => `level ${n} { ${SHELL}\n ${FLOOR}\n ${door}\n ${body} }`;
    const src = one(level(1, ""), level(2, post(3150)));
    const facts = describe(ok(src), { facts: ["clearances"] });
    expect(facts.levels!.map((l) => l.clearances!.doorways[0]!.clear_width_mm)).toEqual([940, 650]);
    expect(found(src, "W_DOORWAY_BLOCKED").map((d) => d.level)).toEqual([2]);
  });

  it("keeps the longest gap, without adding separated gaps or deducting a leaf twice", () => {
    expect(widths(plan(post(2900, -100, 200)))).toEqual([400, 400]);
    expect(widths(plan(post(2500, 100, 100), post(3400, 100, 100)))).toEqual([800, 800]);
    expect(widths(plan(post(2500, 100, 300), post(2700, 100, 100)))).toEqual([700, 700]);
    expect(found(plan(post(2500, 100, 300)), "W_PATH_TOO_NARROW")).toEqual([]);
    expect(widths(plan(post(2500, 100, 301)))).toEqual([699, 699]);
    // Wall cuts and the threshold share the inclusive 1 mm flush tolerance.
    expect(widths(plan(post(2500, 101)))).toEqual([650, 650]);
    expect(widths(plan(post(2500, 102)))).toEqual([940, 940]);
    expect(widths(plan(post(2500, 100, 30)))).toEqual([940, 940]);
  });

  it.each([
    [50, -400, 650],
    [-50, 100, 650],
    [50, 151, 940],
    [-50, -451, 940],
  ])("uses the wall faces for a door at y = %i and a post at y = %i", (y, py, clear) => {
    const src = one(SHELL, FLOOR, `door id=d at (3000,${y}) width 1000 wall n`, post(2500, py));
    expect(widths(src)).toEqual([clear, clear]);
    expect(found(src, "W_PATH_TOO_NARROW")).toHaveLength(clear === 650 ? 1 : 0);
    // The resolver settles this door on the wall. Check the written point too, so settling
    // cannot hide a measurement taken from the wrong line. The post stops at -100 or starts
    // at 100 on contact. At 51 mm away, it takes none of the 1000 mm span.
    const d = resolvePlan(src).ir!.elements.find((e) => e.kind === "door")!;
    expect(d._written).toEqual({ x: 3000, y });
    const span = doorColumnWidths([{ x: 2500, y: py, w: 350, h: 300 }]);
    expect(span({ ...d, at: d._written! })).toBe(clear === 650 ? 650 : 1000);
  });

  it("keeps the host line even past the distance where a point settles onto it", () => {
    // A 200 mm wall settles points up to 300 mm away. Beyond that, there is no walk to assert.
    for (const [y, py, clear] of [
      [301, -400, 650],
      [-301, 100, 650],
      [301, 151, 940],
      [-301, -451, 940],
    ] as const) {
      const src = placed("rotate 90", SHELL, FLOOR, `door id=d at (3000,${y}) width 1000 wall n`, post(2500, py));
      const facts = describe(ok(src), { facts: ["clearances"] });
      expect(facts.clearances!.doorways[0]!.clear_width_mm).toBe(clear);
    }
  });

  it.each([
    [57.15, 650],
    [-357.15, 650],
    [58.15, 650],
    [-358.15, 650],
    [58.1501, 940],
    [-358.1501, 940],
  ])("measures a decimal wall before the grid snaps the post at y = %f", (y, clear) => {
    // A 114.3 mm wall ends at ±57.15. The post on the far face ends 300 mm past its start.
    const src = one(SHELL.replace("200", "114.3"), FLOOR, door, post(2500, y));
    expect(widths(src)).toEqual([clear, clear]);
    expect(found(src, "W_PATH_TOO_NARROW").map((d) => d.message)).toEqual(
      clear < 700 ? [expect.stringContaining("650 mm")] : [],
    );
  });

  it.each([
    ["sliding", 350, 840],
    ["glazed_sliding", 350, 840],
    ["double", 350, 840],
    ["sliding", 1150, 650],
    ["glazed_sliding", 1150, 650],
    ["double", 1150, 650],
    ["garage", 1150, 1740],
  ] as const)("measures %s beside a %i mm post", (kind, w, clear) => {
    // [2100,3900]. One of two 900 mm leaves or panels clears 840, a single leaf clears 1740.
    const src = one(SHELL, FLOOR, `door id=d ${kind} on n at 3000 width 1800`, post(2100, 100, w));
    expect(widths(src)).toEqual([clear, clear]);
    expect(found(src, "W_PATH_TOO_NARROW")).toHaveLength(clear < 700 ? 1 : 0);
    if (kind === "garage") expect(found(src, "W_DOORWAY_BLOCKED")).toEqual([]);
  });

  it("takes the smaller of a paired doorway's free span and the surviving leaf", () => {
    // The 1700 mm pair has a 700 mm right leaf. 1050 covered leaves 650, 1150 leaves 550.
    for (const [w, gap, clear] of [
      [1050, 650, 640],
      [1150, 550, 550],
    ] as const) {
      const src = one(
        SHELL,
        FLOOR,
        "door id=l at (2600,0) width 1000 wall n hinge left",
        "door id=r at (3450,0) width 700 wall n hinge right",
        post(2100, 100, w),
      );
      const f = describe(ok(src), { facts: ["clearances"] });
      expect(f.access!.edges[0]!.leaves).toEqual(["l", "r"]);
      expect(f.clearances!.doorways.map((d) => d.clear_width_mm)).toEqual([0, Math.min(640, gap)]);
      expect(f.circulation!.rooms[0]!.bottleneckClearWidthMm).toBe(clear);
    }
  });

  it("keeps furniture called column out of the threshold projection", () => {
    const src = plan("furniture column at (2500,100) size 350x300");
    // The walk goes round it as round any furniture (RM9.777). The threshold's own width keeps the whole door.
    expect(widths(src)).toEqual([940, 650]);
    expect(describe(ok(src), { facts: ["clearances"] }).clearances!.doorways.map((d) => d.clear_width_mm)).toEqual([
      940,
    ]);
    const [narrow, ...more] = found(src, "W_PATH_TOO_NARROW");
    expect(more).toEqual([]);
    expect(narrow!.message).toContain('"column" leaves 650 mm of the door from outside');
    expect(narrow!.hints!.join(" ")).toContain('Move "column"');
    expect(narrow!.hints!.join(" ")).not.toContain("lead the route");
    expect(found(src, "W_DOORWAY_BLOCKED")[0]!.message).toContain('"column"');
  });

  it("leaves a door at the crown of a curved wall to the ordinary floor grid", () => {
    const src = one(
      "wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,9000) (0,9000) close }",
      "wall id=bow partition thickness 100 { (0,4000) arc (8000,4000) radius 5000 cw }",
      "room id=hall polygon (0,0) (8000,0) (8000,4000) arc (0,4000) radius 5000 ccw",
      "room id=back polygon (0,4000) arc (8000,4000) radius 5000 cw (8000,9000) (0,9000)",
      "opening id=f at (1500,0) width 1200 wall s",
      "door id=n at (4000,2000) width 1000 wall bow",
      post(3500, 2050),
    );
    const f = describe(ok(src), { facts: ["clearances"] });
    expect(f.clearances!.doorways[0]!.clear_width_mm).toBe(940);
    expect(found(src, "W_PATH_TOO_NARROW")).toEqual([]);
    expect(hints(src, "W_DOORWAY_BLOCKED")).not.toContain("longest span");
  });

  const kitchen = 'room id=a at (0,0) size 6000x2000 label "Kitchen"';
  const living = 'room id=b at (0,2000) size 6000x2000 label "Living"';
  const partition = (front: number, posts: string[], reverse = false) =>
    one(
      SHELL,
      ...(reverse ? [living, kitchen] : [kitchen, living]),
      "wall id=i partition thickness 200 { (0,2000) (6000,2000) }",
      `door id=entry on n at 3000 width ${front} swing out`,
      "door id=d on i at 3000 width 1000 swing out",
      ...posts,
    );

  it("keeps the entrance wide and limits the carve into the next room", () => {
    const src = partition(1200, [post(2500, 2100)]);
    const facts = describe(ok(src), { facts: ["clearances"] });
    expect(facts.clearances!.doorways.map((d) => d.clear_width_mm)).toEqual([1140, 650]);
    expect(facts.circulation!.rooms.map((r) => r.bottleneckClearWidthMm)).toEqual([1140, 650]);
    expect(facts.circulation!.routes.map((r) => r.bottleneckClearWidthMm)).toEqual([650]);
    // The entrance walk and the kitchen-to-living route use one and the same pinch.
    expect(found(src, "W_PATH_TOO_NARROW").map((d) => d.message)).toEqual([expect.stringContaining("650 mm")]);
  });

  it("counts an entrance once across rooms and keeps an equally narrow second doorway", () => {
    const front = post(2500);
    for (const reverse of [false, true]) {
      const warnings = (...posts: string[]) => found(partition(1000, posts, reverse), "W_PATH_TOO_NARROW");
      expect(warnings(front)).toHaveLength(1);
      expect(warnings(post(2500, 100, 1000)).map((d) => d.message)).toEqual([expect.stringContaining("is blocked")]);
      const names = reverse ? ["Living", "Kitchen"] : ["Kitchen", "Living"];
      expect(warnings(front, post(2500, 1600)).map((d) => d.message)).toEqual(
        names.map((name) => expect.stringContaining(`"${name}" squeezes to 650 mm`)),
      );
    }
  });

  // Bedroom — Hall A (entrance) — Hall B — Bath. The 650 mm pinch is between the halls.
  const halls = (...extra: string[]) =>
    one(
      "wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,12000) (0,12000) close }",
      'room id=bed at (0,0) size 6000x3000 label "Bedroom" uses bedroom',
      'room id=a at (0,3000) size 6000x3000 label "Hall A" uses hall entry',
      'room id=b at (0,6000) size 6000x3000 label "Hall B" uses hall',
      'room id=bath at (0,9000) size 6000x3000 label "Bath" uses bath',
      "door id=f at (0,4500) width 1200 wall s",
      "wall id=u partition thickness 200 { (0,3000) (6000,3000) }",
      "door id=up on u at 3000 width 1000",
      "wall id=i partition thickness 200 { (0,6000) (6000,6000) }",
      "door id=d on i at 3000 width 1000",
      "wall id=l partition thickness 200 { (0,9000) (6000,9000) }",
      "door id=down on l at 3000 width 1000",
      post(2500, 6100),
      ...extra,
    );
  const routes = (src: string, expected: number[]) => {
    expect(describe(ok(src)).circulation!.routes.map((r) => r.bottleneckClearWidthMm)).toEqual(expected);
    return found(src, "W_PATH_TOO_NARROW").map((d) => d.message);
  };
  const hallWarning = expect.stringContaining('"Hall B" squeezes to 650 mm');

  it("counts the door between the halls once, even with a narrower alternative", () => {
    expect(routes(halls(), [650])).toEqual([hallWarning]);
    expect(found(halls(), "W_DOORWAY_BLOCKED")).toHaveLength(1);
    // A second leaf clears only 590. A second way clearing 940 removes the pinch altogether.
    expect(routes(halls("door on i at 4800 width 650"), [650])).toEqual([hallWarning]);
    expect(routes(halls("door on i at 4800 width 1000"), [940])).toEqual([]);
  });

  it("still reports a second pinch behind the halls, including a narrower door", () => {
    for (const src of [
      halls(post(2500, 9100, 400)),
      halls().replace("on l at 3000 width 1000", "on l at 3000 width 660"),
    ])
      expect(routes(src, [600])).toEqual([hallWarning, expect.stringContaining('"Bath" squeezes to 600 mm')]);
  });

  it("keeps a narrower route even when its starting room shares the column pinch", () => {
    // Reverse the uses. Bath has a wide entrance of its own, so only the room-to-room
    // route exposes its 660 - 60 = 600 mm internal door.
    const src = halls("door at (0,1500) width 1200 wall s")
      .replace('"Bath" uses bath', '"Back" uses bedroom')
      .replace('"Bedroom" uses bedroom', '"Bath" uses bath')
      .replace("on u at 3000 width 1000", "on u at 3000 width 660");
    expect(routes(src, [600])).toEqual([
      hallWarning,
      expect.stringContaining('route from "Back" to "Bath" squeezes to 600 mm'),
    ]);
  });

  it("keeps an unrelated route of the same width", () => {
    // Hall A is the bedroom. Its way to Bath stays entirely on this side of the post.
    const src = halls("door at (0,1500) width 1200 wall s")
      .replace('"Bath" uses bath', '"Back" uses hall')
      .replace('"Bedroom" uses bedroom', '"Bath" uses bath')
      .replace('"Hall A" uses hall entry', '"Bedroom" uses bedroom entry')
      .replace("on u at 3000 width 1000", "on u at 3000 width 710");
    expect(routes(src, [650])).toEqual([
      hallWarning,
      expect.stringContaining('route from "Bedroom" to "Bath" squeezes to 650 mm'),
    ]);
  });

  it("reports a shared door only once when two routes alone cross it", () => {
    const src = halls(
      "door at (0,7500) width 1200 wall s",
      "wall partition thickness 200 { (3000,0) (3000,3000) }",
      "door on u at 1500 width 1000",
    )
      .replace("on u at 3000", "on u at 4500")
      .replace(
        'size 6000x3000 label "Bedroom" uses bedroom',
        'size 3000x3000 label "Bed 1" uses bedroom\nroom at (3000,0) size 3000x3000 label "Bed 2" uses bedroom',
      );
    expect(routes(src, [650, 650])).toEqual([
      // Both squeeze at the same door, and both bedrooms are as many doors in: the first by its name speaks for both.
      expect.stringMatching(
        /route from "Bed 1" to "Bath" squeezes to 650 mm .* The route from "Bed 2" to "Bath" meets the same bottleneck\.$/,
      ),
    ]);
  });

  it("projects both faces of a partition onto one threshold", () => {
    // Posts against y=1900 and y=2100 leave [2625,3375]. Reversing their order changes nothing.
    const a = post(2500, 1600, 125);
    const b = post(3375, 2100, 125);
    for (const src of [partition(1200, [a, b]), partition(1200, [b, a])]) {
      const f = describe(ok(src), { facts: ["clearances"] });
      expect(f.clearances!.doorways[1]!.clear_width_mm).toBe(750);
      expect(f.circulation!.rooms[1]!.bottleneckClearWidthMm).toBe(750);
      expect(found(src, "W_PATH_TOO_NARROW")).toEqual([]);
    }
  });

  it("keeps the widening remedy for a measured zero at a different door", () => {
    const src = partition(60, [post(2500, 2100)]);
    const [entry] = found(src, "W_PATH_TOO_NARROW");
    expect(entry!.message).toContain('door from outside into "Kitchen", 0 mm clear');
    expect(entry!.hints?.join(" ")).toContain("width 760");
    expect(found(partition(760, [post(2500, 2100)]), "W_PATH_TOO_NARROW").map((d) => d.message)).toEqual([
      expect.stringContaining('"Living" squeezes to 650 mm'),
    ]);
  });

  it("does not seed a walk through a completely covered entrance", () => {
    const facts = describe(ok(plan(post(2500, 100, 1000))), { facts: ["clearances"] });
    expect(facts.clearances!.doorways[0]!.clear_width_mm).toBe(0);
    expect(facts.circulation!.blocked).toEqual([{ roomId: "a", widestWayInMm: 0 }]);
  });

  it.each([350, 351])("the offered shift clears the post of width %i and restores the walk", (w) => {
    const src = plan(post(2500, 100, w));
    const [warning] = found(src, "W_DOORWAY_BLOCKED");
    expect(warning!.hints?.join(" ")).toContain(`longest span clear of columns is ${1000 - w} mm`);
    const fixed = applyFixes(src, [warning!.fixes![0]!], { maxApplicability: "maybe-incorrect" });
    expect(fixed.output).toContain(`on n at ${3000 + w} width 1000`);
    expect(widths(fixed.output)).toEqual([940, 940]);
    expect(lint(fixed.output)).toEqual([]);
  });

  it("counts a post and a seat on opposite sides of a wide exit together", () => {
    // [2100,3900] less [2100,2450] and [3600,3900] leaves 1150. Each alone leaves over 1200.
    const exit = (y: number) =>
      one(SHELL, FLOOR, door.replace("1000", "1800"), post(2100), `furniture sofa at (3600,${y}) size 500x400`);
    const [warning] = found(exit(500), "W_EXIT_APPROACH_BLOCKED");
    expect(warning!.message).toContain("leaves 1150 mm");
    expect(warning!.hints![0]).toContain("514 mm");
    expect(found(exit(1014), "W_EXIT_APPROACH_BLOCKED")).toEqual([]);
  });

  it("keeps a furniture-only proof on a short column budget and files the missing read", () => {
    const run = (x: number, left: number) => {
      const src = one(
        "level 1 { room at (0,0) size 3000x3000 }",
        `level 0 { ${SHELL}
          ${FLOOR}
          ${door.replace("1000", "1800")}
          furniture sofa at (${x},500) size 500x400
          for i in 0..400 { ${post(2100)} }
        }`,
      );
      const { ir, levels } = resolvePlan(src);
      expect(ir).toBeTruthy();
      const st = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm).find((r) => r.level === 0)!;
      st.building!.planSteps!.left = left;
      const skipped = new Set<string>();
      const ctx = buildLintContext(st.ir, DEFAULT_RULESET, LINT_RULES, st.building, (reason) => skipped.add(reason));
      return { warnings: exitApproachBlocked.check(ctx).map((d) => d.message), skipped: [...skipped] };
    };
    // [2100,3900] less [3000,3500] leaves at most 900. At x=3600 the seat alone leaves 1500.
    expect(run(3000, 0)).toEqual({ warnings: [expect.stringContaining("at most 900 mm")], skipped: ["plan-budget"] });
    expect(run(3600, 0)).toEqual({ warnings: [], skipped: ["plan-budget"] });
    expect(run(3000, 10000)).toEqual({ warnings: [expect.stringContaining("leaves 550 mm")], skipped: [] });
    expect(run(3600, 10000)).toEqual({ warnings: [expect.stringContaining("leaves 1150 mm")], skipped: [] });
  });
});

suite("a leaf in a slanted wall (RM9.503)", () => {
  // A door in a wall at 45 degrees: its 1000 mm leaf sweeps the wedge between the wall and its normal.
  const parts = (box: string, dir = "in"): string[] => [
    "wall id=w partition thickness 100 { (-3000,-3000) (3000,3000) }",
    "room id=a at (-4000,-4000) size 8000x8000",
    `door id=d at (353.553390593,353.553390593) width 1000 wall w hinge left swing ${dir}`,
    `furniture table at ${box}`,
  ];
  const hit = (src: string): number => found(src, "W_SWING_OBSTRUCTED").length;

  it.each(TURNS)("meets a piece it crosses with no corner or leaf end in it, %s", (how) => {
    expect(hit(placed(how, ...parts("(200,-100) size 1800x1400")))).toBe(1);
  });

  it("varied, and past the leaf's reach it is clear", () => {
    for (const box of ["(100,-100) size 1800x1400", "(200,-200) size 1800x1400", "(200,-100) size 2800x1500"])
      expect(hit(one(...parts(box))), box).toBe(1);
    expect(hit(one(...parts("(1100,-1800) size 1800x700")))).toBe(0);
  });
});

suite("a short flight of a turning stair (RM9.503)", () => {
  const TOO_STEEP = "W_STAIR_TOO_STEEP";
  const uk = { profile: "uk-residential-advisory" };
  /** Flights of 2400, `run` and `run` mm with 9, 2 and 2 risers. */
  const written = (run: number, height = 2745): string =>
    at(
      height,
      HALL,
      "room id=a at (0,0) size 8000x8000",
      `stair id=s dir up width 1000 { flight at (1000,3000) size 1000x2400 risers 9 landing at (1000,2000) size 1000x1000 flight at (2000,2000) size ${run}x1000 risers 2 landing at (${2000 + run},2000) size 1000x1000 flight at (${2000 + run},3000) size 1000x${run} risers 2 }`,
    );
  /** A flight of 3000 mm and one of `run` mm. */
  const drawn = (run: number, clause = ""): string =>
    one(
      HALL,
      "room id=a at (0,0) size 8000x8000",
      `stair id=s dir up width 1000 { flight at (1000,3000) size 1000x3000 landing at (1000,2000) size 1000x1000 flight at (2000,2000) size ${run}x1000${clause} }`,
    );

  it("a written flight holds the going the profile's pitch cap asks at its riser", () => {
    // 13 risers up 2745 mm are 211.15 mm, and at the profile's cap that asks a going of about 235 mm.
    const [d, ...more] = found(written(220), TOO_STEEP, uk);
    expect(more).toEqual([]);
    expect(d!.message).toContain("flight 2 climbs 2 risers on its 220 mm run, one tread of 220 mm");
    expect(d!.message).toContain("a going of at least about 235 mm, under the pitch limit at risers of about 211 mm");
    expect(found(written(235), TOO_STEEP, uk)).toEqual([]);
    // No cap, no longer going.
    expect(found(written(220), TOO_STEEP)).toEqual([]);
    // Lower risers ask less.
    expect(found(written(220, 2500), TOO_STEEP, uk)).toEqual([]);
  });

  it("an unwritten flight holds the two treads it draws", () => {
    for (const run of [150, 300, 430, 439]) {
      const [d, ...more] = found(drawn(run), TOO_STEEP);
      expect(more).toEqual([]);
      expect(d!.message).toContain(`flight 2 draws 3 risers on its ${run} mm run`);
      expect(d!.hints![0]).toContain(`Lengthen flight 2 of \`s\` from ${run} mm to at least 440 mm`);
    }
    for (const run of [440, 560]) expect(found(drawn(run), TOO_STEEP)).toEqual([]);
  });

  it("the hint to write a single tread clears it, and is left out where one tread does not fit either", () => {
    expect(hints(drawn(300), TOO_STEEP)).toContain("write `risers 2` on flight 2 of `s`");
    expect(found(drawn(300, " risers 2"), TOO_STEEP)).toEqual([]);
    expect(hints(drawn(150), TOO_STEEP)).not.toContain("risers 2");
  });
});

suite("a loft window beside one with its own roof (RM9.503)", () => {
  const ROOF = "W_OPENING_ABOVE_ROOF";
  const OWN = "roof polygon (-300,1300) (2000,1300) (2000,2700) (-300,2700) ridge x pitch 5 eaves 2300";
  const loft = (own: string, below = "roof overhang 400 wall main ridge x pitch 45 eaves 1000"): string =>
    `plan "p" {
  units mm
  level 1 height 2500 {
    wall id=main exterior thickness 400 { (0,0) (9000,0) (9000,7000) (0,7000) close }
    room id=living at (0,0) size 9000x7000
    ${below}
  }
  level 2 height 2500 {
    wall id=gw exterior thickness 400 { (0,1300) (0,5700) }
    room id=attic at (0,1300) size 9000x4400 label "Attic"
    window id=wa at (0,2300) width 600 sill 100 head 1400
    window id=wb at (0,4700) width 600 sill 100 head 1400
    ${own}
  }
}
`;
  const skipped = (src: string): string[] =>
    lintWithCoverage(ok(src)).coverage!.families.flatMap((f) =>
      (f.skipped ?? []).filter((x) => x.reason === "no-roof-plane").flatMap((x) => x.rooms ?? []),
    );

  it("keeps its warning when the other window gets one, as the hint says", () => {
    expect(found(loft(""), ROOF)).toHaveLength(2);
    const left = found(loft(OWN), ROOF);
    expect(left).toHaveLength(1);
    expect(left[0]!.message).toContain("above the roof of level 1");
    expect(left[0]!.hints![0]).toContain("on `wb`");
    expect(skipped(loft(OWN))).toEqual([]);
  });

  it("is judged by the roof's own outline, not the box round it", () => {
    const at = (own: string, wb: string) => loft(own).replace("(0,4700) width 600 sill 100 head 1400", wb);
    // From 300 mm past the roof, and from its very edge.
    for (const y of [3300, 3000]) {
      const src = at(OWN, `(0,${y}) width 600 sill 100 head 1900`);
      expect(found(src, ROOF).flatMap((d) => d.hints!.slice(0, 1).join())[0], String(y)).toContain("on `wb`");
      expect(skipped(src)).toEqual([]);
    }
    // In the notch of an L-shaped one.
    const notch = `${OWN}\n    roof polygon (2000,1300) (3000,1300) (3000,5700) (-300,5700) (-300,5400) (2000,5400)`;
    expect(found(at(notch, "(0,4700) width 600 sill 100 head 1400"), ROOF)).toHaveLength(1);
    // Partly under it, or in the wall of a room under one drawn to the wall's inner face: that roof is read alone.
    const partly = at(OWN, "(0,2800) width 600 sill 100 head 1900");
    expect(found(partly, ROOF)).toEqual([]);
    expect(skipped(partly)).toEqual(["Attic"]);
    const inner = "roof polygon (200,1300) (2000,1300) (2000,5700) (200,5700) rise left pitch 5 eaves 2300";
    expect(found(loft(inner), ROOF)).toEqual([]);
  });

  it("with no roof below there is nothing to compare it with", () => {
    expect(found(loft(OWN, ""), ROOF)).toEqual([]);
    expect(skipped(loft(OWN, ""))).toEqual(["Attic"]);
  });
});

suite("the floor left at the foot of the only stair (RM9.503)", () => {
  // A stairwell 2260 x 4000 whose first flight ends at y 3300; the second ends at y 3560.
  const well = (sofa = ""): string[] => [
    "wall id=n exterior thickness 200 { (8200,200) (10660,200) (10660,4400) (8200,4400) close }",
    'room id=k at (8300,300) size 2260x4000 label "Kitchen"',
    "stair id=s dir up width 1000 { flight at (8300,2000) size 1000x1300 landing at (8300,300) size 2260x1700 flight at (9560,2000) size 1000x1560 }",
    "door id=front at (8900,200) width 900 wall n on s.landing",
    sofa,
  ];
  const shut = (src: string): number => found(src, "W_ROOM_NO_CLEAR_PATH").length;

  it.each(TURNS)("a slit behind a sofa is no floor that is shut off, %s", (how) => {
    expect(shut(placed(how, ...well("furniture sofa at (8300,3600) size 2260x600")))).toBe(0);
    expect(shut(placed(how, ...well("furniture sofa at (8300,3600) size 2260x700")))).toBe(0);
  });

  it.each(TURNS)("a slit at the foot is no floor to step onto, %s", (how) => {
    for (const sofa of ["(8300,3400) size 2260x900", "(8300,3450) size 2260x850", "(8300,3350) size 2260x900"])
      expect(shut(placed(how, ...well(`furniture sofa at ${sofa}`))), sofa).toBe(1);
  });

  it("the empty well is no finding", () => {
    expect(shut(one(...well()))).toBe(0);
  });
});

suite("a column and the WC (RM9.503)", () => {
  const SIDE = "W_WC_SIDE_CLEARANCE";
  const pan = (column: string): string[] => [
    SHELL,
    FLOOR,
    "furniture wc at (2000,100) size 400x700 rotate 0",
    `column id=c at ${column}`,
  ];

  it.each(TURNS)("one the pan is drawn into is an overlap, not something beside it, %s", (how) => {
    const src = placed(how, ...pan("(2300,100) size 300x300"));
    expect(found(src, "W_FURNITURE_OVERLAP")).toHaveLength(1);
    expect(found(src, SIDE)).toEqual([]);
  });

  it("one beside it is still measured", () => {
    // The centreline is at x 2200 and needs 400 mm: 250 to a column at x 2450.
    const [d] = found(one(...pan("(2450,100) size 300x300")), SIDE);
    expect(d!.message).toContain("250 mm from a column beside it");
  });
});

suite("the low part of a stair a door meets (RM9.503)", () => {
  // 5 + 7 treads: 6 risers to the landing, 8 up the second flight, 14 in all, 196.07 mm each. A person's 2000 mm is
  // 10.2 risers up, 4.2 of the 8 along the second flight, so 1029 mm from x 3000.
  const side = (x: number): string =>
    one(
      HALL,
      "room id=a at (0,0) size 8000x8000",
      "stair id=s dir up width 1000 { flight at (2000,4000) size 1000x1400 landing at (2000,3000) size 1000x1000 flight at (3000,3000) size 1960x1000 }",
      "wall id=q partition thickness 100 { (2000,2850) (8000,2850) }",
      `door id=e on q at ${x - 2000} width 900 swing out`,
    );

  it("side entry counts the risers drawn, not the length of the flights", () => {
    // The doorway spans 450 mm each side of its centre.
    expect(found(side(4275), "W_STAIR_SIDE_ENTRY")).toHaveLength(1);
    // By length the reach was 2448 of 3360 mm: 1048 along the second flight, which 4280 and 4295 were inside.
    for (const x of [4280, 4295, 4300]) expect(found(side(x), "W_STAIR_SIDE_ENTRY"), String(x)).toEqual([]);
  });
});

suite("a leaf over a turning stair (RM9.503)", () => {
  // 6 + 7 risers up 3000 mm: a 2100 mm door head is 9.1 risers up, 3.1 of the 7 along the last flight, so it stands in
  // the way to x 1897. By the flights' length it was x 1940.
  const swung = (width: number): string =>
    `plan "Notch" {
  units mm
  wall id=shell exterior thickness 200 { (0,0) (5000,0) (5000,3000) (0,3000) close }
  wall id=mid partition thickness 100 { (3000,0) (3000,3000) }
  room id=hall at (0,0) size 3000x3000 label "Hall" uses hall
  room id=store at (3000,0) size 2000x3000 label "Store" uses storage
  door id=ds at (3000,700) width ${width} wall mid swing into hall
  stair id=s dir up width 900 {
    flight at (100,1100) size 900x1400
    landing at (100,100) size 1000x1000
    flight at (1100,100) size 1800x900
  }
}
`;

  it("counts the risers drawn, not the length of the flights", () => {
    // The leaf reaches x 3000 - width.
    for (const width of [1060, 1080, 1100])
      expect(found(swung(width), "W_SWING_OVER_STAIR"), String(width)).toEqual([]);
    for (const width of [1110, 1120]) expect(found(swung(width), "W_SWING_OVER_STAIR"), String(width)).toHaveLength(1);
  });
});

suite("hints that move a piece (RM9.503)", () => {
  it("off a column, though it stands on a rug", () => {
    const desk = "furniture desk at (2000,1500) size 1000x600";
    const column = "column id=c at (2900,1500) size 200x200";
    const src = one(SHELL, FLOOR, "furniture rug at (1000,1000) size 3000x2000", desk, column);
    expect(hints(src, "W_FURNITURE_OVERLAP")).toContain('Move it 100 mm left off column "c"');
    expect(found(src.replace("desk at (2000", "desk at (1900"), "W_FURNITURE_OVERLAP")).toEqual([]);
    // Another piece there is still in the way.
    const table = src.replace(
      "furniture rug at (1000,1000) size 3000x2000",
      "furniture table at (1000,1500) size 1000x600",
    );
    expect(hints(table, "W_FURNITURE_OVERLAP")).not.toContain("100 mm left");
  });

  // The desk is drawn 300 mm into a wall at x 3000. The nearest clear `offset` is 3550, past the wall.
  const desk = (...more: string[]): string =>
    one(
      SHELL,
      FLOOR,
      "wall id=p partition thickness 100 { (3000,0) (3000,2000) }",
      ...more,
      "furniture desk against wall n segment 0 offset 3200 size 1000x600 in a",
    );
  const offset = (...more: string[]): string =>
    hints(desk(...more), "W_FURNITURE_WALL_COLLISION").match(/`offset \d+` clears it/)?.[0] ?? "";

  it("out of a wall, not over a hole in the floor or onto a stair", () => {
    expect(offset()).toBe("`offset 3550` clears it");
    expect(offset("void id=v at (3050,100) size 1500x1500")).toBe("`offset 2450` clears it");
    expect(offset("elevator id=l at (3050,100) size 1500x1500")).toBe("`offset 2450` clears it");
    // It climbs toward the wall: the high end is passed under, and the low end is not.
    expect(offset("stair id=s at (3050,100) size 1000x3000 dir up")).toBe("`offset 3550` clears it");
  });

  it("a rug is in no piece's way", () => {
    expect(offset("furniture rug at (3100,100) size 2000x1500")).toBe("`offset 3550` clears it");
  });
});

suite("a double door that meets a door and a column (RM9.503)", () => {
  const SWING = "W_SWING_OBSTRUCTED";
  const doors = (...columns: string[]): string[] => [
    SHELL,
    FLOOR,
    "wall id=t partition thickness 100 { (0,2000) (6000,2000) }",
    "door id=d double on t at 2000 width 1800 swing in",
    "door id=e on t at 700 width 900 hinge left swing in",
    ...columns,
  ];
  const BOTH = ["column id=c at (2600,1500) size 200x200", "column id=c2 at (2600,2300) size 200x200"];

  it.each(TURNS)("names both, %s", (how) => {
    const all = found(placed(how, ...doors(...BOTH)), SWING);
    expect(all.filter((d) => d.message.includes("a column is"))).toHaveLength(1);
    expect(all.filter((d) => !d.message.includes("a column"))).toHaveLength(1);
  });

  it("and without the column says only the door", () => {
    expect(found(one(...doors()), SWING).filter((d) => d.message.includes("column"))).toEqual([]);
  });
});
