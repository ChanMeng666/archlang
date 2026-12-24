/**
 * A `wall <name>` clause on an opening that `on <wall>` or `between <A> and <B>` already placed
 * (card RM9.470 (3)): the error names the extra clause, not the `wall` statement it could have begun.
 */

import { describe, expect, it } from "vitest";
import { compile, parse } from "../src/index.js";

const shell = `wall id=w1 exterior thickness 200 { (0,0) (8000,0) (8000,3000) (0,3000) close }
  room id=a at (0,0) size 4000x3000
  room id=b at (4000,0) size 4000x3000
  wall partition thickness 100 { (4000,0) (4000,3000) }`;
const plan = (body: string): string => `plan "p" {\n  ${shell}\n  ${body}\n}\n`;
const errors = (src: string) =>
  compile(src).diagnostics.flatMap((d) =>
    d.severity === "error" ? [{ code: d.code, message: d.message, at: src.slice(d.span!.start, d.span!.end) }] : [],
  );

describe("a `wall` clause on an opening whose placement names the wall", () => {
  it.each([
    ["door on w1 at 10% width 800 wall w1", "door", "on w1", "wall w1"],
    ["door on w1 at 10% width 800 wall w2 hinge left", "door", "on w1", "wall w2"],
    ["door on w1 at 10% wall w1 width 800", "door", "on w1", "wall w1"],
    ["door on w1 at 10% width 800 wall w1 sliding", "door", "on w1", "wall w1"],
    ["window on w1 at 10% width 800 wall w1 casement", "window", "on w1", "wall w1"],
    ["window on w1 at 10% width 800 wall w1", "window", "on w1", "wall w1"],
    ["window on w1 at 10% width 800 wall w1 sill 900", "window", "on w1", "wall w1"],
    ["opening on w1 at 10% width 800 wall exterior", "opening", "on w1", "wall exterior"],
    ["door between a and b at center width 800 wall w1", "door", "between a and b", "wall w1"],
  ])("%s", (body, what, by, at) => {
    const [first, ...rest] = errors(plan(body));
    expect(first).toEqual({
      code: "E_PARSE",
      message: `\`${by}\` already says which wall this ${what} stands in, so it takes no \`wall\` clause: delete \`${at}\` (\`wall <id>\` goes with \`at (x,y)\`)`,
      at,
    });
    expect(rest).toEqual([]);
    // Following it leaves a plan with no parse error.
    expect(errors(plan(body.replace(` ${at}`, ""))).filter((e) => e.code === "E_PARSE")).toEqual([]);
  });

  it("beside a door's `on <stair>.landing`, says what to write, and the plan then compiles", () => {
    const at = (door: string): string => `plan "L" {
  height 2350
  wall id=w1 exterior thickness 300 { (7000,150) (11000,150) }
  room id=r at (7000,300) size 4000x6000
  stair id=st6 dir up width 1000 {
    flight at (8300,2000) size 1000x1300
    landing at (8300,300) size 2260x1700
    flight at (9560,2000) size 1000x1560
  }
  ${door}
}
`;
    const fixed = "door on w1 at 2430 width 1010 on st6.landing swing inward";
    expect(errors(at(fixed))).toEqual([]);
    // The landing in the wall's place: the wall goes there, the landing after the width.
    const [first, ...rest] = errors(at("door on st6.landing at 2430 width 1010 wall w1 swing inward"));
    expect(first).toEqual({
      code: "E_PARSE",
      message:
        "`on st6.landing` names no wall: write `on w1` in its place, `on st6.landing` after `width`, and delete `wall w1`",
      at: "wall w1",
    });
    expect(rest.map((e) => e.code)).toEqual(["E_ATTACH_WALL_REF"]);
    // The landing where it belongs, on either side of the extra clause: that clause is what to delete.
    for (const door of [
      "door on w1 at 2430 width 1010 on st6.landing wall w1 swing inward",
      "door on w1 at 2430 width 1010 wall w1 on st6.landing swing inward",
    ]) {
      expect(errors(at(door)).map((e) => e.message)).toEqual([
        "`on w1` already says which wall this door stands in, so it takes no `wall` clause: delete `wall w1` (`wall <id>` goes with `at (x,y)`)",
      ]);
      expect(door.replace(" wall w1", "")).toBe(fixed);
    }
  });

  it("leaves a `wall` statement after the opening a statement, sound or not", () => {
    const door = "door on w1 at 10% width 800";
    const stub = "wall id=s partition thickness 100 { (4000,0) (4000,3000) }";
    for (const gap of [" ", "\n  "]) {
      expect(
        parse(plan(`${door}${gap}${stub}`))
          .plan!.body.slice(-2)
          .map((s) => s.kind),
      ).toEqual(["door", "wall"]);
      expect(errors(plan(`${door}${gap}wall partition { (4000,0) (4000,3000) }`))[0]!.message).toBe(
        'Expected "thickness" but found "{"',
      );
    }
    // On a line of its own it is a wall statement still being written.
    expect(errors(plan(`${door}\n  wall partition`))[0]!.message).toContain('Expected "thickness"');
    expect(errors(plan("door at (2000,0) width 800 wall w1"))).toEqual([]);
  });
});
