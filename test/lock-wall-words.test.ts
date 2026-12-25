/**
 * What a lock reads of a wall besides its place, and which rows of a comparison pair openings by a number
 * that says nothing (card RM9.491).
 */
import { describe as suite, expect, it } from "vitest";
import { impact } from "../src/index.js";

const plan = (...lines: string[]) => `plan "R" {\n  units mm\n  ${lines.join("\n  ")}\n}\n`;
const ROOM = "room id=g at (0,0) size 12000x5000";
const NORTH = "wall id=w exterior thickness 200 { (0,0) (12000,0) }";
const wall = (head: string) => plan(ROOM, NORTH, `wall id=k ${head} { (4000,0) (4000,5000) }`);

suite("a locked wall's own words (RM9.491)", () => {
  const PART = "partition thickness 100";
  const OUT = "exterior thickness 200";
  it.each([
    [PART, "interior thickness 100", "category partition → interior"],
    [PART, `${PART} status new`, "status existing → new"],
    [`${PART} status new`, PART, "status new → existing"],
    [`${OUT} retaining left`, `${OUT} retaining right`, "retaining left → right"],
    [OUT, `${OUT} retaining left`, "retaining none → left"],
    [`${OUT} retaining left`, OUT, "retaining left → none"],
  ])("%s to %s", (a, b, detail) => {
    const { lock } = impact(wall(a), wall(b), { lock: ["k"] });
    expect(lock!.ok).toBe(false);
    expect(lock!.violations).toMatchObject([{ id: "k", change: "changed" }]);
    expect(lock!.violations[0]!.detail).toContain(detail);
  });

  it("holds when they say the same thing another way, or another wall changed", () => {
    expect(impact(wall(PART), wall(`${PART} status existing`), { lock: ["k"] }).lock!.ok).toBe(true);
    expect(impact(wall(PART), wall(PART), { lock: ["k"] }).lock!.ok).toBe(true);
    expect(impact(wall(PART), wall(`${PART} status new`), { lock: ["w"] }).lock!.ok).toBe(true);
  });
});

suite("openings paired by a number that shifted (RM9.491)", () => {
  const door = (x: number, id = "") => `door ${id}on w at ${x} width 900`;
  const rows = (a: string[], b: string[]) =>
    impact(plan(ROOM, NORTH, ...a), plan(ROOM, NORTH, ...b))
      .changed.filter((c) => c.kind === "door")
      .map((c) => [c.id, c.change, c.by_number]);

  it("marks no row where the places tell them apart: the one put in, or taken out, is the row (RM9.509)", () => {
    const [two, three] = [
      [door(4000), door(8000)],
      [door(2000), door(4000), door(8000)],
    ];
    expect(rows(two, three)).toEqual([["door_1", "added", undefined]]);
    expect(rows(three, two)).toEqual([["door_1", "removed", undefined]]);
    expect(impact(plan(ROOM, NORTH, ...two), plan(ROOM, NORTH, ...three)).summary.join("\n")).not.toContain(
      "write id= on them",
    );
  });

  it("marks every row of the doors when one was put in before them, or taken out, and another moved", () => {
    const [two, three] = [
      [door(4000), door(8000)],
      [door(2000), door(4000), door(8500)],
    ];
    for (const [a, b] of [
      [two, three],
      [three, two],
    ] as const) {
      const all = rows(a, b);
      expect(all.length).toBeGreaterThan(1);
      expect(all.every((r) => r[2] === true)).toBe(true);
    }
    expect(impact(plan(ROOM, NORTH, ...two), plan(ROOM, NORTH, ...three)).summary.join("\n")).toContain(
      "write id= on them",
    );
  });

  it("marks them on another storey, and says so once", () => {
    const storeys = (upper: string[], lower: string[] = []) =>
      plan(`level 1 { ${[ROOM, NORTH, ...lower].join("\n")} }`, `level 2 { ${[ROOM, NORTH, ...upper].join("\n")} }`);
    const told = impact(storeys([door(4000), door(8000)]), storeys([door(2000), door(4000), door(8000)]));
    expect(told.other_storeys![0]!.changed.map((c) => [c.id, c.change, c.by_number])).toEqual([
      ["door_1", "added", undefined],
    ]);
    expect(told.summary.filter((l) => l.includes("write id= on them"))).toHaveLength(0);
    const r = impact(storeys([door(4000), door(8000)]), storeys([door(2000), door(4000), door(8500)]));
    expect(r.changed).toEqual([]);
    expect(r.other_storeys!.map((s) => s.level)).toEqual([2]);
    const doors = r.other_storeys![0]!.changed.filter((c) => c.kind === "door");
    expect(doors.map((c) => c.by_number)).toEqual([true, true, true]);
    expect(r.summary.filter((l) => l.includes("write id= on them"))).toHaveLength(1);
    // Written ids, or numbers that did not shift: nothing is marked.
    const still = impact(storeys([door(4000)]), storeys([door(4500)]));
    expect(still.other_storeys![0]!.changed.some((c) => c.by_number)).toBe(false);
  });

  it("marks none where the numbers did not shift, or the ids are written", () => {
    // One moved, and one put in after the others.
    expect(rows([door(4000), door(8000)], [door(4000), door(9000)])).toEqual([["door_2", "moved", undefined]]);
    expect(rows([door(4000)], [door(4000), door(8000)])).toEqual([["door_2", "added", undefined]]);
    const named = rows(
      [door(4000, "id=a "), door(8000, "id=b ")],
      [door(2000, "id=c "), door(4000, "id=a "), door(8000, "id=b ")],
    );
    expect(named).toEqual([["c", "added", undefined]]);
  });
});
