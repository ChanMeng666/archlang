/** Furnish checks the walk and the solid floor and explains each use it leaves out (RM9.709–710). */
import { expect, it } from "vitest";
import { compile, describe, finish, lint } from "../src/index.js";

const plan = (...lines: string[]) => ['plan "P" {', ...lines, "}"].join("\n");
const room = (size: string, uses: string) => `room id=r at (0,0) size ${size} uses ${uses}`;
const walls = "walls from rooms exterior 200 partition 100";
const furnish = (source: string) => {
  expect(compile(source).errors).toEqual([]);
  return finish(source, { only: "furnish" });
};

const path = (width: number) =>
  plan(
    room(`${width}x6000`, "dining"),
    `room id=s below r size ${width}x2000 uses hall`,
    walls,
    "door on r.top at center width 900 swing outward",
    "door between r and s at center width 750 swing into s",
  );

it("keeps a narrow walk to the hall passable even when its warning count would stay the same", () => {
  const source = path(1700);
  const sealed = source.slice(0, -1) + "furniture dining_table in r anchor center size 1500x1800 rotate 90\n}";
  for (const s of [source, sealed]) {
    expect(compile(s).errors).toEqual([]);
    expect(lint(s).filter((d) => d.code === "W_PATH_TOO_NARROW")).toHaveLength(1);
  }
  expect(describe(source)?.circulation?.rooms.find((r) => r.roomId === "s")?.bottleneckClearWidthMm).toBe(690);
  expect(describe(sealed)?.circulation?.blocked).toContainEqual({ roomId: "s", widestWayInMm: 0 });
  const result = furnish(source);
  expect(result.source).toBe(source);
  expect(result.unresolved.find((n) => n.room === "r")?.codes).toContain("W_PATH_TOO_NARROW");
});

it("allows a table that leaves the same narrow doorway usable", () => {
  const result = furnish(path(5000));
  expect(result.source).toContain("furniture dining_table");
  expect(describe(result.source)?.circulation?.rooms.find((r) => r.roomId === "s")?.bottleneckClearWidthMm).toBe(690);
});
