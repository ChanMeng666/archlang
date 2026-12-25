/**
 * `door … on <stair>.landing [<n>]` (card RM9.478, issue #2261, design
 * `docs/plans/product-roadmap/design/door-on-stair-landing.md`): where the door stands, what every
 * reading of it says, and what is refused. The figures are the reporter's: a 2350 mm basement, a
 * lower flight of 1300 and an upper of 1560, 13 risers, the landing after the sixth. The law for plans
 * without the clause is `test/door-landing-byte-identity.test.ts`; what `lint` reads of it is `test/door-landing-checks.test.ts`.
 */

import { resolvePlan } from "../src/resolve-full.js";
import { describe as suite, expect, it } from "vitest";
import {
  BUILTIN_REGISTRY,
  compile,
  completion,
  describe,
  type ElementDef,
  format,
  impact,
  planToJson,
  type ResolvedElement,
} from "../src/index.js";
import { MAX_ELEMENTS } from "../src/ir/expand.js";

/** 6 of 13 risers up 2350. */
const SILL = (6 * 2350) / 13;

const STAIR = (dir = "up", id = "st6"): string => `stair id=${id} dir ${dir} width 1000 {
      flight at (8300,2000) size 1000x1300
      landing at (8300,300) size 2260x1700
      flight at (9560,2000) size 1000x1560
    }`;
const WALL = "wall id=n exterior thickness 300 { (7000,150) (11000,150) }\n    room id=r at (7000,300) size 4000x6000";
const DOOR = "door id=front at (9430,150) width 1010 wall n on st6.landing swing inward";
const KG = (body: string, head = 'level -1 "Kellergeschoss" height 2350'): string => `  ${head} {\n    ${body}\n  }\n`;
const EG = `  level 0 "Erdgeschoss" height 2800 {\n    ${WALL}\n    ${STAIR("down")}\n  }\n`;
const plan = (body: string, upper = EG): string => `plan "P" {\n  units mm\n  datum level 0\n${KG(body)}${upper}}\n`;
const REPORTED = plan(`${WALL}\n    ${STAIR()}\n    ${DOOR}`);
/** One storey, its height the plan's. */
const flat = (body: string, head = "  height 2350\n"): string => `plan "F" {\n  units mm\n${head}  ${body}\n}\n`;

const errorsOf = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const doorOf = (src: string, i = 0) => describe(src).doors![i]!;
const refused = (src: string) => {
  const errs = errorsOf(src);
  expect(errs.map((d) => d.code)).toEqual(["E_DOOR_LANDING"]);
  const [d] = errs;
  expect(src.slice(d!.span!.start, d!.span!.end)).toMatch(/^on st6\.landing( \d+(\.\d+)?)?$/);
  expect(d!.hints).toHaveLength(1);
  return `${d!.message} | ${d!.hints![0]}`;
};

suite("a door on a stair landing: the reported entrance", () => {
  it("stands after riser 6 of 13, at -1265.385", () => {
    expect(errorsOf(REPORTED)).toEqual([]);
    expect(doorOf(REPORTED)).toMatchObject({
      id: "front",
      width: 1010,
      on: { stair: "st6", landing: 1 },
      sill: 1084.615,
      head: 3184.615,
      level: -1265.385,
    });
  });

  it("has the level `describe --facts stairs` gives the landing, value for value", () => {
    for (const [lower, height] of [
      [1300, 2350],
      [1560, 2350],
      [1300, 2873],
      [2600, 3111],
    ]) {
      const src = REPORTED.replaceAll("1000x1300", `1000x${lower}`).replaceAll("height 2350", `height ${height}`);
      const s = describe(src, { facts: ["stairs"] });
      const landing = s.levels![0]!.stairs![0]!.landings[0]!;
      expect(landing.level_mm).toBeTypeOf("number");
      expect(s.doors![0]!.level).toBe(landing.level_mm);
    }
  });

  it("counts a written `head` from the landing", () => {
    const src = REPORTED.replaceAll("swing inward", "swing inward head 2010");
    expect(errorsOf(src)).toEqual([]);
    expect(doorOf(src)).toMatchObject({ sill: 1084.615, head: 3094.615 });
  });

  it("is drawn as the same door on the floor, and the storey above does not move", () => {
    const floor = REPORTED.replaceAll(" on st6.landing", "");
    const pages = (src: string) => compile(src, { noCache: true }).pages!.map((p) => p.svg);
    expect(pages(REPORTED)).toEqual(pages(floor));
  });

  it("registers the opening in its wall from the threshold up", () => {
    const { ir } = resolvePlan(flat(`${WALL}\n  ${STAIR()}\n  ${DOOR}`));
    const cut = ir!.walls[0]!.openings[0]!;
    expect(cut.sill).toBe(SILL);
    expect(cut.head).toBe(SILL + 2100);
  });

  it("follows the stair when the stair changes, and `impact` says so", () => {
    const longer = REPORTED.replaceAll("1000x1300", "1000x1600");
    expect(doorOf(longer).sill).not.toBe(doorOf(REPORTED).sill);
    expect(impact(REPORTED, longer).changed.find((c) => c.id === "front")).toMatchObject({
      kind: "door",
      why: [{ via: "on", name: "st6", change: "resized" }],
    });
  });
});

const TWO = `stair id=st6 dir up width 1000 {
      flight at (0,2000) size 1000x1400
      landing at (0,1000) size 1000x1000
      flight at (1000,1000) size 1400x1000
      landing at (2400,1000) size 1000x1000
      flight at (2400,2000) size 1000x1400
    }`;
const two = (n: string): string =>
  flat(
    `wall id=n exterior thickness 200 { (-500,900) (4000,900) }\n  ${TWO}\n  door id=d at (${n.includes("2") ? 2900 : 500},900) width 900 on st6.landing${n}`,
    "  height 3000\n",
  );

suite("a door on a stair landing: frames, storeys and landings", () => {
  it.each(["", " rotate 90", " rotate 180", " rotate 270", " mirror x", " mirror y", " rotate 90 mirror x"])(
    "in a component placed%s",
    (how) => {
      const src = `plan "C" {\n  units mm\n  height 2350\n  component core() {\n    ${WALL}\n    ${STAIR()}\n    ${DOOR}\n  }\n  place core() as west at (20000,20000)${how}\n}\n`;
      expect(errorsOf(src)).toEqual([]);
      const s = describe(src, { facts: ["stairs"] });
      expect(s.doors![0]).toMatchObject({
        id: "west.front",
        on: { stair: "west.st6", landing: 1 },
        sill: 1084.615,
        head: 3184.615,
        level: 1084.615,
      });
      expect(s.stairs![0]!.id).toBe("west.st6");
    },
  );

  it("two landings: 1 and 2 as a person climbs, and the number is required", () => {
    expect(errorsOf(two(" 1"))).toEqual([]);
    expect(errorsOf(two(" 2"))).toEqual([]);
    const rows = describe(two(" 1"), { facts: ["stairs"] }).stairs![0]!.landings;
    expect(rows.map((r) => r.after_riser)).toEqual([6, 12]);
    expect([doorOf(two(" 1")), doorOf(two(" 2"))].map((d) => [d.on!.landing, d.level])).toEqual([
      [1, rows[0]!.level_mm],
      [2, rows[1]!.level_mm],
    ]);
    // The door stands at landing 1, then at landing 2: the hint names where it is, and following it compiles.
    const atTwo = (n: string) => two(n).replaceAll("at (500,900)", "at (2900,900)");
    for (const [src, n] of [
      [two(""), 1],
      [atTwo(""), 2],
    ] as const) {
      expect(refused(src)).toBe(
        `Door "d" on "st6.landing": the stair's landings are numbered 1 to 2 | Write \`on st6.landing ${n}\`, the landing the door is at.`,
      );
      expect(errorsOf(src.replaceAll("on st6.landing", `on st6.landing ${n}`))).toEqual([]);
    }
    expect(refused(two("").replaceAll("at (500,900)", "at (1700,900)"))).toContain(
      "Write the number of a level landing, from 1 to 2 as you climb, and put the door at it.",
    );
    for (const n of [" 3", " 0", " 1.5"]) expect(refused(two(n))).toContain("numbered 1 to 2");
  });

  it("the middle one of three storeys is measured from its own floor", () => {
    const src = `plan "M" {\n  units mm\n${KG(STAIR(), "level 0 height 3000").replaceAll("st6", "a")}${KG(`${WALL}\n    ${STAIR()}\n    ${DOOR}`, "level 1 height 2350")}${KG(STAIR("down"), "level 2 height 2800")}}\n`;
    expect(errorsOf(src)).toEqual([]);
    const d = describe(src).levels![1]!.doors![0]!;
    expect(d).toMatchObject({ sill: 1084.615, head: 3184.615, level: 4084.615 });
  });

  it("no storey above and no wall there: no error", () => {
    const upper = '  level 0 "Terrace" height 2800 {\n    room id=t at (7000,3000) size 4000x3000\n  }\n';
    expect(errorsOf(plan(`${WALL}\n    ${STAIR()}\n    ${DOOR}`, upper))).toEqual([]);
    expect(errorsOf(flat(`${WALL}\n  ${STAIR()}\n  ${DOOR}`))).toEqual([]);
  });

  it("no height written: it says which landing, gives no level and is no error", () => {
    const src = flat(`${WALL}\n  ${STAIR()}\n  ${DOOR}`, "");
    expect(errorsOf(src)).toEqual([]);
    const d = doorOf(src);
    expect(d.on).toEqual({ stair: "st6", landing: 1 });
    for (const k of ["sill", "head", "level"]) expect(d).not.toHaveProperty(k);
  });
});

suite("a door on a stair landing: refused", () => {
  const on = (door: string, stair = STAIR(), wall = WALL): string => flat(`${wall}\n  ${stair}\n  ${door}`);

  it("no turning stair of that id here", () => {
    const said =
      'Door "front" on "st6.landing": no turning stair here has that id | Name a stair with a `landing`, written on this storey and in the door\'s own component.';
    expect(refused(on(DOOR, STAIR("up", "other")))).toBe(said);
    expect(refused(on(DOOR, "stair id=st6 at (8300,300) size 1000x3000 dir up"))).toBe(said);
    expect(refused(on(DOOR, "column id=st6 at (8300,300) size 300x300"))).toBe(said);
  });

  it("`dir down` here", () => {
    expect(refused(on(DOOR, STAIR("down")))).toBe(
      'Door "front" on "st6.landing": the stair is `dir down` here | Write the door on the storey below, where it is `dir up`.',
    );
  });

  it("a number the one landing does not have", () => {
    expect(refused(on(DOOR.replaceAll("st6.landing", "st6.landing 2")))).toContain("numbered 1 to 1");
    expect(errorsOf(on(DOOR.replaceAll("st6.landing", "st6.landing 1")))).toEqual([]);
  });

  it("a landing of winders", () => {
    const winders = `stair id=st6 dir up width 1000 {
      flight at (0,2000) size 1000x1400
      landing at (0,1000) size 1000x1000 winders 3
      flight at (1000,1000) size 1400x1000
    }`;
    expect(
      refused(
        on(
          "door id=d at (500,900) width 900 on st6.landing",
          winders,
          "wall exterior thickness 200 { (0,900) (3000,900) }",
        ),
      ),
    ).toBe(
      'Door "d" on "st6.landing": that landing is `winders` | This stair has no level landing: take the clause off, or give the stair one.',
    );
    // With a level landing beside it, the hint names the one the door is at.
    const mixed = two(" 2")
      .replaceAll("landing at (2400,1000) size 1000x1000", "landing at (2400,1000) size 1000x1000 winders 3")
      .replaceAll("at (2900,900)", "at (500,900)");
    expect(refused(mixed)).toBe(
      'Door "d" on "st6.landing": that landing is `winders` | Write `on st6.landing 1`, the landing the door is at.',
    );
    expect(errorsOf(mixed.replaceAll("st6.landing 2", "st6.landing 1"))).toEqual([]);
  });

  it("a plugin that rebuilds the door, frozen or not, keeps its landing", () => {
    const door = BUILTIN_REGISTRY.byKind.get("door")!;
    for (const keep of [(d: ResolvedElement) => ({ ...d }), (d: ResolvedElement) => Object.freeze({ ...d })]) {
      const plugins = [{ ...door, resolve: (n, c) => keep(door.resolve(n, c)) } satisfies ElementDef];
      expect(compile(on(DOOR), { noCache: true, plugins }).diagnostics).toEqual([]);
      expect(describe(on(DOOR), { plugins }).doors![0]).toMatchObject({
        on: { stair: "st6", landing: 1 },
        sill: 1084.615,
      });
    }
  });

  it("a frozen door a plugin puts on a room edge, with no id, is settled on a copy", () => {
    const door = BUILTIN_REGISTRY.byKind.get("door")!;
    const plugins = [{ ...door, resolve: (n, c) => Object.freeze({ ...door.resolve(n, c) }) } satisfies ElementDef];
    const onEdge = WALL.replaceAll("at (7000,300)", "at (7000,150)");
    const src = on("door on r.top at 2430 from start width 1010 on st6.landing", STAIR(), onEdge);
    expect(compile(src, { noCache: true, plugins }).diagnostics).toEqual([]);
    expect(describe(src, { plugins }).doors![0]).toMatchObject({ on: { stair: "st6", landing: 1 }, sill: 1084.615 });
  });

  it("the wrong one of two landings: the hint names the one the door is at", () => {
    const wrong = two(" 2").replaceAll("at (2900,900)", "at (500,900)");
    expect(refused(wrong)).toBe(
      'Door "d" on "st6.landing": the wall does not touch the landing along the whole doorway | Write `on st6.landing 1`, the landing the door is at.',
    );
    expect(errorsOf(wrong.replaceAll("st6.landing 2", "st6.landing 1"))).toEqual([]);
  });

  it("`describe` hands out its own copy of `on`", () => {
    const { ir } = resolvePlan(on(DOOR));
    const own = ir!.elements.find((e) => e.kind === "door")!;
    const said = describe(on(DOOR));
    said.doors![0]!.on!.landing = 9;
    said.access.edges[0]!.on!.landing = 9;
    expect(own).toMatchObject({ on: { stair: "st6", landing: 1 } });
    expect(doorOf(on(DOOR)).on).toEqual({ stair: "st6", landing: 1 });
  });

  it("a `window` and an `opening`, which stand on no landing, get no hint to", () => {
    const hints = (kind: string) =>
      errorsOf(on(`${kind} on st6.landing at 2430 width 1010`)).map((d) => [d.code, d.hints ?? []]);
    expect(hints("door")).toEqual([
      ["E_ATTACH_WALL_REF", ["Write `on st6.landing` after `width`: before it, `on` names the wall."]],
    ]);
    for (const kind of ["window", "opening"]) expect(hints(kind)).toEqual([["E_ATTACH_WALL_REF", []]]);
  });

  // The landing runs x 8300 to 10560; the doorway is 1010 wide.
  it.each([
    ["flush with the landing's left end", 8805, true],
    ["1 mm past it", 8804, false],
    ["flush with its right end", 10055, true],
    ["1 mm past that", 10056, false],
  ])("a doorway %s", (_what, x, ok) => {
    const src = on(DOOR.replaceAll("9430", String(x)));
    if (ok) expect(errorsOf(src)).toEqual([]);
    else
      expect(refused(src)).toBe(
        'Door "front" on "st6.landing": the wall does not touch the landing along the whole doorway | The landing is `at (8300,300) size 2260x1700`: put a face of the wall on its edge, and the doorway between the edge\'s ends.',
      );
  });

  // The wall's face is at y 150 + half the thickness; the landing's edge at y 300.
  it.each([
    ["", 298, true],
    ["", 297, false],
    ["", 303, false],
    ["  grid 10\n", 290, true],
    ["  grid 10\n", 280, false],
  ])("a gap of half a grid, 1 mm at least (%j, wall %i thick)", (grid, t, ok) => {
    const src = flat(`${WALL.replaceAll("300 {", `${t} {`)}\n  ${STAIR()}\n  ${DOOR}`, `  height 2350\n${grid}`);
    expect(errorsOf(src).map((d) => d.code)).toEqual(ok ? [] : ["E_DOOR_LANDING"]);
  });

  it("a wall on another line, a slanted wall and a curved one do not touch it", () => {
    for (const wall of [
      "wall id=n exterior thickness 300 { (7000,-850) (11000,-850) }",
      "wall id=n exterior thickness 300 { (7000,0) (11000,300) }",
      "wall id=n exterior thickness 300 { (7000,150) arc (11000,150) radius 9000 }",
    ])
      expect(
        errorsOf(on("door id=front on n at center width 1010 on st6.landing", STAIR(), wall)).map((d) => d.code),
      ).toEqual(["E_DOOR_LANDING"]);
  });

  it("a stair or a placement that was refused is the only report", () => {
    const broken = STAIR().replaceAll("(9560,2000)", "(9560,2600)");
    expect(errorsOf(on(DOOR, broken)).map((d) => d.code)).toEqual(["E_STAIR_PIECES"]);
    expect(errorsOf(on("door id=front on zz at 50% width 1010 on st6.landing")).map((d) => d.code)).toEqual([
      "E_ATTACH_WALL_REF",
    ]);
    expect(errorsOf(on(DOOR, STAIR().replaceAll("at (8300,300)", "at (nope,300)"))).map((d) => d.code)).not.toContain(
      "E_DOOR_LANDING",
    );
  });

  it("the landing written where the wall goes: the wall error, with the right form", () => {
    const [d, ...rest] = errorsOf(on("door id=front on st6.landing at center width 1010"));
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_ATTACH_WALL_REF");
    expect(d!.hints).toEqual(["Write `on st6.landing` after `width`: before it, `on` names the wall."]);
    expect(errorsOf(on("door id=front on zz at center width 1010"))[0]!.hints).toBeUndefined();
  });

  it("passes the storey's top, but not the top of a wall that writes a lower `height`", () => {
    const low = (h: number): string => on(DOOR, STAIR(), WALL.replaceAll("300 {", `300 height ${h} {`));
    const [d, ...rest] = errorsOf(low(2000));
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_OPENING_ABOVE_WALL");
    expect(d!.message).toBe(
      'Door "front" on "st6.landing": its head is at 3184.615 mm but its host wall is only 2000 mm tall',
    );
    expect(errorsOf(low(2350))).toEqual([]);
    expect(d!.hints).toEqual(["Raise the host wall's own `height`, or lower this `head`."]);
    // No `head` fits under a wall that ends below the landing.
    expect(errorsOf(low(1000))[0]!.hints).toEqual(["Raise the host wall's own `height`."]);
    // The hint's `head`, taken: 900 above the landing is under the wall's top.
    expect(errorsOf(low(2000).replaceAll("swing inward", "head 900"))).toEqual([]);
  });
});

suite("a door on a stair landing: the clause", () => {
  it("comes in any order, once, and `fmt` writes it after the wall", () => {
    const body = (door: string): string => flat(`${WALL}\n  ${STAIR()}\n  ${door}`);
    const canonical = "door id=front on n at 2430 width 1010 on st6.landing 1 hinge right swing inward head 2010";
    for (const door of [
      canonical,
      "door id=front on n at 2430 on st6.landing 1 head 2010 swing inward width 1010 hinge right",
      "door id=front on n at 2430 hinge right swing inward head 2010 width 1010 on st6.landing 1",
    ]) {
      expect(errorsOf(body(door))).toEqual([]);
      expect(format(body(door))).toContain(canonical);
      expect(doorOf(body(door))).toEqual(doorOf(body(canonical)));
    }
    const twice = errorsOf(body(`${canonical} on st6.landing`));
    expect(twice.map((d) => d.code)).toEqual(["E_DUP_CLAUSE"]);
  });

  it("is kept by the hinge fix, which re-prints the whole statement", () => {
    const { ir } = resolvePlan(flat(`${WALL}\n  ${STAIR()}\n  ${DOOR}`));
    const door = ir!.elements.find((e) => e.kind === "door") as { _flipHingeText?: string };
    expect(door._flipHingeText).toContain(" on st6.landing hinge right");
  });

  it("adds nothing to what a syntax error after a door says it expected, and takes no quoted word", () => {
    const after = (tail: string) => errorsOf(flat(`${WALL}\n  ${STAIR()}\n  door on n at 2430 width 1010 ${tail}`))[0]!;
    expect(after("onn").expected ?? []).not.toContain("on");
    expect(after('"on" st6.landing').code).toBe("E_PARSE");
  });

  it("is a `door`'s alone, on its own line", () => {
    for (const kind of ["window", "opening"])
      expect(
        errorsOf(flat(`${WALL}\n  ${STAIR()}\n  ${kind} on n at 2430 width 1010 on st6.landing`)).map((d) => d.code),
      ).toEqual(["E_PARSE"]);
    expect(errorsOf(flat(`${WALL}\n  ${STAIR()}\n  ${DOOR.replaceAll(" on st6", "\n  on st6")}`))[0]!.code).toBe(
      "E_PARSE",
    );
  });
});

suite("a door on a stair landing: the other readers", () => {
  it("Plan JSON says it cannot carry the door's link to the landing, and keeps the door's own height", () => {
    const src = flat(`${WALL}\n  ${STAIR()}\n  ${DOOR} head 2010`);
    const r = planToJson(src);
    expect(r.dropped).toContainEqual({ clause: "door landing", count: 1, ids: ["front"] });
    expect(r.json!.openings[0]!.head).toBe(2010);
    expect(planToJson(src.replaceAll(" on st6.landing", "")).dropped?.map((d) => d.clause)).not.toContain(
      "door landing",
    );
  });

  it("Plan JSON gives no `head` above the wall the document puts the door in", () => {
    const src = flat(`${WALL}\n  ${STAIR()}\n  ${DOOR} head 2400`);
    expect(errorsOf(src)).toEqual([]);
    expect(doorOf(src).head).toBe(3484.615);
    expect(planToJson(src).json!.openings[0]!.head).toBe(2350);
  });

  it("completion offers the landings of the turning stairs here, and only them", () => {
    const at = (body: string) => {
      const src = flat(
        `${WALL}\n  ${STAIR()}\n  ${STAIR("down", "low")}\n  stair id=s2 at (0,0) size 1000x3000 dir up\n  ${body}`,
      );
      return completion(src, src.indexOf(body) + body.length).map((i) => i.label);
    };
    expect(at("door at (9430,150) width 1010 on ")).toEqual(["st6.landing"]);
    expect(at("door on n at 2430 on ")).toEqual(["st6.landing"]);
    for (const body of ["door on ", "door id=at on "]) expect(at(body)).toContain("n");
    expect(at("door on ")).not.toContain("st6.landing");
    expect(at("window at (9430,150) width 1010 on ")).toContain("n");
    // A second statement on the line starts afresh, whatever the first one is.
    const [door, window] = ["door at (9430,150) width 1010", "window at (7600,150) width 600"];
    for (const body of [`${door} door on `, `${door} window on `, `${door} opening id=o on `, `${door} ${window} on `])
      expect(at(body)).not.toContain("st6.landing");
    for (const body of [`${door} door on `, `${door} window on `, `${door} ${window} on `])
      expect(at(body)).toContain("n");
    for (const body of [`${window} ${door} on `, `${door} ${door} on `]) expect(at(body)).toEqual(["st6.landing"]);
    // A name is no statement: a room, a wall or a category called `window`.
    for (const body of [
      "door between r and window on ",
      "door at (9430,150) wall window on ",
      "door on window at 2430 on ",
      "door on opening at 2430 width 900 on ",
    ])
      expect(at(body)).toEqual(["st6.landing"]);
  });

  it("`describe --facts depends` lists the stair the door reads", () => {
    const s = describe(flat(`${WALL}\n  ${STAIR()}\n  ${DOOR}`), { facts: ["depends"] });
    expect(s.depends!.elements.find((e) => e.id === "front")!.on).toContain("st6");
  });
});

suite("a door on a stair landing: bounded", () => {
  // Per such door, one read of its group: the most a plan holds is MAX_ELEMENTS elements, half of them
  // doors, about n²/4 reads, each a step of `MAX_EVAL_STEPS`.
  it("the largest plan of them stops at the step budget", () => {
    const n = MAX_ELEMENTS - 10;
    const src = flat(`${WALL}\n  ${STAIR()}\n  for i in 1..${n} { door at (9430,150) width 1010 on st6.landing }`);
    const codes = new Set(errorsOf(src).map((d) => d.code));
    expect([...codes]).toEqual(["E_STEP_LIMIT"]);
  }, 30_000);
});
