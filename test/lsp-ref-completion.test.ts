/**
 * RM9.53 step 2 — completion offers this file's room and wall ids where a reference goes.
 *
 * `door between ▸`, `window on ▸`, `swing into ▸`, `furniture … in ▸`, `against wall ▸` and the
 * like name a room or a wall the file declares, so the list there is those ids (and, after
 * `against`, the `wall` keyword), not the context-free statement list. The source is the one
 * being TYPED, so it does not parse: the ids are read off the tokens, never the AST.
 */
import { describe, expect, it } from "vitest";
import { completion } from "../src/index.js";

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

  it("`door between living and ` offers the room ids again", () => {
    expect(labelsAfter("  door between living and ")).toEqual(ROOMS);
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

  it("`door … wall ` (the host clause) offers the wall ids", () => {
    expect(labelsAfter("  door at (100, 6000) width 800 wall ")).toEqual(["w_south"]);
  });

  it("`furniture … in ` offers the room ids; `against ` adds `wall`; `against wall ` the wall ids", () => {
    expect(labelsAfter("  furniture bed in ")).toEqual(ROOMS);
    expect(labelsAfter("  furniture sofa against ")).toEqual(["wall", ...ROOMS]);
    expect(labelsAfter("  furniture sofa against wall ")).toEqual(["w_south"]);
  });

  it("`wall between `, `walls from rooms … open between ` and a relational room offer room ids", () => {
    expect(labelsAfter("  wall partition thickness 100 between ")).toEqual(ROOMS);
    expect(labelsAfter("  walls from rooms exterior 200 partition 100 { open between ")).toEqual(ROOMS);
    // The room being declared is not offered as its own neighbour.
    expect(labelsAfter("  room id=study right-of ")).toEqual(ROOMS);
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
