import { expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

function clean(source: string) {
  expect(compile(source).errors).toEqual([]);
  expect(lint(source)).toEqual([]);
}

it("measures the nearest drop and names both voids in either order", () => {
  const landing = (holes: string) => `plan "Landing" {
    stair id=s at (0,1500) size 1000x4200 dir down
    ${holes}
  }`;
  const far = "void id=far at (0,500) size 1000x200";
  const near = "void id=near at (0,1200) size 1000x300";
  for (const holes of [
    [far, near],
    [near, far],
  ]) {
    const [warning] = lint(landing(holes.join("\n")));
    expect(warning?.code).toBe("W_STAIR_HEAD_VOID");
    expect(warning?.message).toContain("ends 0 mm past");
    expect(warning?.hints?.[0]).toMatch(/`near`.*`far`/);
  }
  expect(lint(landing(far))[0]?.message).toContain("ends 800 mm past");
  clean(landing([near, far].join("\n").replaceAll("(0,", "(1000,")));
});
