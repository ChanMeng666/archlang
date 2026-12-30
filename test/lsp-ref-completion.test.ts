/**
 * RM9.53 step 2 — completion offers this file's room and wall ids where a reference goes.
 *
 * `door between ▸`, `window on ▸`, `swing into ▸`, `furniture … in ▸`, `against wall ▸` and the
 * like name a room or a wall the file declares, so the list there is those ids (and, after
 * `against`, the `wall` keyword), not the context-free statement list. The source is the one
 * being TYPED, so it does not parse: the ids are read off the tokens, never the AST.
 */
import { describe, expect, it } from "vitest";
import { compile, completion } from "../src/index.js";

const HEAD = [
  'plan "Ref" {',
  "  room id=living at (0,0) size 4000x3000",
  "  room id=hall at (4000,0) size 2000x3000",
  "  room id = bed at (0,3000) size 4000x3000",
  "  wall id=w_south exterior thickness 200 { (0,6000) (6000,6000) }",
].join("\n");

/** Completion labels with the cursor at the end of `HEAD` + `tail`. */
const labelsAfter = (tail: string, head = HEAD): string[] => {
  const src = `${head}\n${tail}`;
  return completion(src, src.length).map((i) => i.label);
};

const ROOMS = ["living", "hall", "bed"];

describe("RM9.53 — reference completion", () => {
  it("`door between ` offers exactly the file's room ids", () => {
    expect(labelsAfter("  door between ")).toEqual(ROOMS);
  });

  it("K04 excludes only the first room from the second slot of a pair", () => {
    expect(labelsAfter("  door between living and ")).toEqual(["hall", "bed"]);
    expect(labelsAfter("  wall partition thickness 100 between hall and ")).toEqual(["living", "bed"]);
    expect(labelsAfter("  door between unknown and ")).toEqual(ROOMS);
    expect(labelsAfter("  door between living and h")).toEqual(["hall", "bed"]);
  });

  it("mid-word, the slot list still stands (the client filters by the typed prefix)", () => {
    expect(labelsAfter("  door between liv")).toEqual(ROOMS);
  });

  it("`window on ` offers the wall ids, then the room ids (for `<room>.<edge>`)", () => {
    expect(labelsAfter("  window on ")).toEqual(["w_south", ...ROOMS]);
  });

  it("`door … swing into ` offers the room ids", () => {
    expect(labelsAfter("  door between living and hall at center width 800 swing into ")).toEqual(ROOMS);
  });

  it("`door … wall ` (the host clause) offers the wall ids, then the categories the file uses", () => {
    expect(labelsAfter("  door at (100, 6000) width 800 wall ")).toEqual(["w_south", "exterior"]);
    const derived = 'plan "D" {\n  room id=a at (0,0) size 3000x3000\n  walls from rooms exterior 200 partition 100';
    expect(labelsAfter("  door at (0, 0) width 800 wall ", derived)).toEqual(["exterior", "partition"]);
  });

  it("an id written after a wall's category is a wall id too", () => {
    const head =
      'plan "W" {\n  room id=a at (0,0) size 3000x3000\n  wall interior id=w1 thickness 100 { (0,0) (3000,0) }';
    expect(labelsAfter("  window on ", head)).toEqual(["w1", "a"]);
  });

  it("each level is its own id space, and a `{` on its own line still opens a component", () => {
    const levels = [
      'plan "L" {',
      "  level 0 {",
      "    room id=ground at (0,0) size 3000x3000",
      "  }",
      "  level 1 {",
      "    room id=upper at (0,0) size 3000x3000",
      "    door between ",
    ].join("\n");
    expect(completion(levels, levels.length).map((i) => i.label)).toEqual(["upper"]);
    const own =
      'plan "C" {\n  room id=outer at (0,0) size 1x1\n  component wing()\n  {\n    room id=inner at (0,0) size 1x1\n    door between ';
    expect(completion(own, own.length).map((i) => i.label)).toEqual(["inner"]);
  });

  it("statements sharing a line are each read; a signature split over lines still opens a component", () => {
    const one = 'plan "O" { room id=a at (0,0) size 3000x3000 room id=b at (3000,0) size 3000x3000 door between ';
    expect(completion(one, one.length).map((i) => i.label)).toEqual(["a", "b"]);
    const sig =
      'plan "S" {\n  room id=outer at (0,0) size 1x1\n  component x(\n    a,\n    b\n  ) {\n    room id=inner at (0,0) size 1x1\n    door between ';
    expect(completion(sig, sig.length).map((i) => i.label)).toEqual(["inner"]);
  });

  it.each([" { component c()", " {\ncomponent c()", " { component\nc(\n)\n"])(
    "keeps component ids private across %j with a complete or partial last statement",
    (header) => {
      const head = `plan "P"${header} { room id=lo at (0,0) size 3000x3000 }
room id=bay at (0,0) size 3000x3000`;
      const start = `${head}\nfurniture chair in `;
      const src = `${start}bay centered size 400x400\n}`;
      expect(compile(src).errors).toEqual([]);
      expect(completion(src, start.length).map((i) => i.label)).toEqual(["bay"]);
      expect(labelsAfter("furniture chair in ", head)).toEqual(["bay"]);
      expect(compile(src.replace("in bay", "in lo")).diagnostics.map((d) => d.code)).toContain("E_PLACE_REF");
      const inside = head.replace("3000x3000 }", "3000x3000\nfurniture chair in lo centered size 400x400 }");
      expect(completion(inside, inside.indexOf("lo centered")).map((i) => i.label)).toEqual(["lo"]);
    },
  );

  it.each(["hut", "hut)", "hut(w", "hut(\r\nw,"])("keeps ids private in an unfinished component %j", (header) => {
    const prefix = `plan "P" {\r\ncomponent ${header} { room id=lo at (0,0) size 3000x3000`;
    const inside = `${prefix} furniture chair in `;
    const outside = `${prefix} }\r\nroom id=bay at (0,0) size 3000x3000\r\nfurniture chair in `;
    for (const [start, name] of [
      [inside, "lo"],
      [outside, "bay"],
    ] as const) {
      for (const src of [start, `${start}${name} centered size 400x400 }`])
        expect(completion(src, start.length).map((i) => i.label)).toEqual([name]);
    }
  });

  it.each([
    "level 2",
    'level -2 "Lower" height (2800)',
    "level 2 height if true { 3000 } else { 2800 }",
    "level 2 height if true { 3000 } else { if false { 2900 } else { 2800 } }",
  ])("separates inline storeys and reads slots on the line of %s", (header) => {
    const head = `plan "P" { level 1 { room id=lo at (0,0) size 3000x3000 } ${header} { room id=hi at (0,0) size 3000x3000`;
    for (const slot of [" furniture chair in ", "\r\nfurniture chair in ", " window on ", " room id=next right-of "]) {
      const start = head + slot;
      for (const src of [start, `${start}hi } }`])
        expect(completion(src, start.length).map((i) => i.label)).toEqual(["hi"]);
    }
  });

  it("preserves the exact id lists of partial plans, including the cases already correct on main", () => {
    const lo = "room id=lo at (0,0) size 3000x3000";
    const hi = "room id=hi at (0,0) size 3000x3000";
    const bay = "room id=bay at (0,0) size 3000x3000";
    const slot = "furniture chair in ";
    const check = (body: string, expected: string[]) => {
      const start = `plan "P" {\r\n${body}`;
      for (const src of [start, `${start}${expected[0]} centered size 400x400 }`])
        expect(
          completion(src, start.length).map((c) => c.label),
          body,
        ).toEqual(expected);
    };
    for (const header of [
      "component",
      "component hut w",
      "component hut w)",
      "component hut",
      "component hut(w",
      "component hut)",
      "component hut(\r\nw,h\r\n)",
      "component room()",
      "component hut(room,level)",
    ]) {
      check(`${header} { ${lo} }\r\n${bay}\r\n${slot}`, ["bay"]);
      check(`${bay}\r\n${header} { ${lo}\r\n${slot}`, ["lo"]);
    }
    for (const separator of ["\r\n", " "]) {
      check(`level "Ground" { ${lo} }${separator}level "Upper" { ${hi}${separator}${slot}`, ["hi"]);
      check(`level 1 { ${lo} }${separator}level 2 { ${hi}${separator}${slot}`, ["hi"]);
    }
    check(`level 1\r\nif true { ${lo} }\r\ncomponent hut() { ${hi} }\r\n${slot}`, ["lo"]);
    check(`level 1 if true { ${lo} } component hut(w { ${hi} } ${slot}`, ["lo"]);
    check(`component hut(\r\nif true { ${lo} }\r\n${slot}`, ["lo"]);
    check(`let level = 2  if level - 1 > 0 { ${lo} }\r\n${slot}`, ["lo"]);
    check(`let component = 2 if component > 1 { ${lo} }\r\n${slot}`, ["lo"]);
    check(`datum level 1\r\nif true { ${lo} }\r\n${slot}`, ["lo"]);
  });

  it("looks through balanced expression braces to the enclosing reference slot", () => {
    const head =
      'plan "P" {\r\nlet a = true\r\nroom id=bay at (0,0) size 3000x3000\r\nwall id=w exterior thickness 200 { (0,0) (3000,0) }\r\n';
    for (const [slot, expected] of [
      ["furniture chair at (if true { 500 } else { 0 }, 500) size 400x400 in ", ["bay"]],
      ["door at (if a { 1000 } else { 2000 }, 0) width 900 wall ", ["w", "exterior"]],
      ["furniture chair at (if a { if true { 500 } else { 700 } }\r\n else { 0 }, 500) size 400x400 in ", ["bay"]],
    ] as const) {
      const start = head + slot;
      const full = `${start}${expected[0]} }`;
      expect(compile(full).errors).toEqual([]);
      for (const src of [start, full]) expect(completion(src, start.length).map((i) => i.label)).toEqual(expected);
    }
    // Only a matched group can be skipped. The opening or closing
    // parenthesis may still be missing when another clause is typed.
    for (const [partial, expected] of [
      ["furniture chair at (if true { 500 } else { 0 }, 500 size 400x400 in ", ["bay"]],
      ["furniture chair at 500,500) size 400x400 in ", ["bay"]],
      ["door at (1000,0 width 900 wall ", ["w", "exterior"]],
      ["room id=b size (200 x 3000 right-of ", ["bay"]],
    ] as const) {
      const src = head + partial;
      expect(completion(src, src.length).map((c) => c.label)).toEqual(expected);
    }
    // While moving size behind the direction, b is still its own declaration.
    const partial = `${head}room id=b size (if a { 1 } else { 2 }) x 3000 right-of `;
    expect(completion(partial, partial.length).map((i) => i.label)).toEqual(["bay"]);
    expect(compile(`${head}room id=b right-of bay size (if a { 3000 } else { 2000 }) x 3000 }`).errors).toEqual([]);
  });

  it("uses the current inline statement for furniture, openings and loops", () => {
    const head = 'plan "P" { component c() { room id=lo at (0,0) size 3000x3000 ';
    const labels = (tail: string) => completion(head + tail, head.length + tail.length).map((i) => i.label);
    expect(labels("furniture chair in ")).toEqual(["lo"]);
    expect(labels("furniture id=door chair against ")).toEqual(["wall", "lo"]);
    expect(labels("door id=room on ")).toEqual(["lo"]);
    for (const tail of [
      "furniture chair in lo centered for furniture in ",
      "door on lo.top at 10% width 800 keep on ",
    ]) {
      const items = labels(tail);
      expect(items).toContain("room");
      expect(items).not.toContain("lo");
    }
  });

  it("a half-typed `wall` reads no category from the next line", () => {
    const head = 'plan "H" {\n  wall\n  room id=a at (0,0) size 3000x3000';
    expect(labelsAfter("  door at (0,0) width 900 wall ", head)).toEqual([]);
  });

  it("a slot word that ended the line before is not a slot: a new statement starts here", () => {
    expect(labelsAfter("  door between\n  ")).toContain("room");
    expect(labelsAfter("  door between\n  ")).not.toContain("living");
  });

  it("`furniture … in ` offers the room ids; `against ` adds `wall`; `against wall ` the wall ids", () => {
    expect(labelsAfter("  furniture bed in ")).toEqual(ROOMS);
    expect(labelsAfter("  furniture sofa against ")).toEqual(["wall", ...ROOMS]);
    expect(labelsAfter("  furniture sofa against wall ")).toEqual(["w_south", "exterior"]);
  });

  it("`wall between `, `walls from rooms … open between ` and a relational room offer room ids", () => {
    expect(labelsAfter("  wall partition thickness 100 between ")).toEqual(ROOMS);
    expect(labelsAfter("  walls from rooms exterior 200 partition 100 { open between ")).toEqual(ROOMS);
    expect(labelsAfter("  wall exterior thickness 200 around ")).toEqual(ROOMS);
    // The room being declared is not offered as its own neighbour.
    expect(labelsAfter("  room id=study right-of ")).toEqual(ROOMS);
    // An id-less relational room declares no name to leave out: every room is offered.
    expect(labelsAfter("  room right-of ")).toEqual(ROOMS);
    expect(labelsAfter("  room size 3000x3000 right-of ")).toEqual(ROOMS);
    expect(labelsAfter("  room id=study right-of ", `${HEAD}\n  room id=study at (0,0) size 1x1`)).toEqual(ROOMS);
  });

  it("each id item says what it names and where it is declared", () => {
    const src = `${HEAD}\n  door between `;
    const hall = completion(src, src.length).find((i) => i.label === "hall");
    expect(hall).toMatchObject({ kind: "variable", detail: "room · line 3" });
    const wsrc = `${HEAD}\n  window on `;
    expect(completion(wsrc, wsrc.length)[0]).toMatchObject({ label: "w_south", detail: "wall · line 5" });
  });

  it("inside a component body the ids are that component's, outside it the plan's", () => {
    const head = [
      'plan "C" {',
      "  component wing() {",
      "    room id=inner at (0,0) size 3000x3000",
      "    door between ",
    ].join("\n");
    expect(completion(head, head.length).map((i) => i.label)).toEqual(["inner"]);
    const outside = `${head.slice(0, -"    door between ".length)}  }\n  room id=outer at (0,0) size 1x1\n  door between `;
    expect(completion(outside, outside.length).map((i) => i.label)).toEqual(["outer"]);
  });

  it("LAW: outside a reference slot the list is unchanged (no id leaks into a statement position)", () => {
    const labels = labelsAfter("  ");
    expect(labels).toContain("room");
    expect(labels).toContain("door");
    for (const id of [...ROOMS, "w_south"]) expect(labels).not.toContain(id);
    // `for x in` is a loop, not a furniture `in`; `keep … on axis` is not an opening's `on`.
    expect(labelsAfter("  for x in ")).toContain("room");
    expect(labelsAfter("  keep on ")).not.toContain("w_south");
  });
});
