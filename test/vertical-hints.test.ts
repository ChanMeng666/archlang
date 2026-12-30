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

const machine = (dirs: string, front: number, label = "") =>
  `plan "Stops" {
    ${[-1, 2, 7]
      .map(
        (level, i) => `level ${level} {
      room id=r at (0,0) size 4000x7000 label "${label}"
      ${front === level ? "wall id=w exterior thickness 200 { (0,0) (4000,0) }\n door on w at 2000 width 1000" : ""}
      escalator id=e at (1500,1500) size 1000x4000 dir ${dirs[i] === "u" ? "up" : "down"}
    }`,
      )
      .join("\n")}
  }`;

function redirect(source: string, target: number, blocked: number) {
  const warning = lint(source).find((w) => w.code === "W_NO_ENTRANCE" && w.level === target);
  expect(warning?.message).not.toContain("nobody can walk to");
  const match = /stop on level (-?\d+) as `(dir (?:up|down))`/.exec(warning!.hints![0]!)!;
  expect(Number(match[1])).toBe(blocked);
  const index = source.indexOf(`level ${match[1]} {`);
  expect(index).toBeGreaterThan(0);
  return source.slice(0, index) + source.slice(index).replace(/dir (?:up|down)/, match[2]!);
}

it.each([
  ["udd", -1, 7, 2],
  ["ddu", -1, 7, -1],
  ["duu", 7, -1, 7],
] as const)("names the first blocked escalator leg in %s", (dirs, front, target, blocked) => {
  clean(redirect(machine(dirs, front), target, blocked));
});
