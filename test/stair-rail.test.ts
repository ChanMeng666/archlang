/**
 * `stair … rail <sides>` (card RM9.421, issue #2066, design
 * `docs/plans/product-roadmap/design/stair-rail.md`): what the clause accepts, reports and refuses.
 * No drawing reads it. The law for plans without it is `test/stair-rail-byte-identity.test.ts`.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint } from "../src/index.js";

const plan = (body: string): string =>
  `plan "S" {\n  units mm\n  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n  room id=a at (0,0) size 6000x5000 label "Hall" uses hall\n  door id=d on s at 3000 width 900\n${body}\n}\n`;
const UPRIGHT = "stair id=t at (2500,1500) size 700x1700 dir up width 700";
const LYING = "stair id=t at (2000,1500) size 1700x700 dir up";
const U = (rail: string): string =>
  `  stair id=u dir up width 900${rail} {\n    flight at (3000,1900) size 900x2000\n    landing at (2000,1000) size 1900x900\n    flight at (2000,1900) size 900x2000\n  }`;

const errorsOf = (src: string) => compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const railOf = (src: string): unknown => describe(src).verticals?.[0]?.rail;

suite("stair rail: accepted and reported", () => {
  it.each([
    ["left", ["left"]],
    ["right left", ["left", "right"]],
    ["left, right", ["left", "right"]],
    ["all", ["top", "bottom", "left", "right"]],
    ["none", []],
    ["left none", []],
  ])("`rail %s` on a straight stair", (words, sides) => {
    const src = plan(`  ${UPRIGHT} rail ${words}`);
    expect(errorsOf(src)).toEqual([]);
    expect(railOf(src)).toEqual(sides);
  });

  it("has no `rail` key when it is not written", () => {
    expect(describe(plan(`  ${UPRIGHT}`)).verticals![0]).not.toHaveProperty("rail");
    expect(describe(plan(U(""))).verticals![0]).not.toHaveProperty("rail");
  });

  it("names the long sides of a stair that runs across the page", () => {
    expect(railOf(plan(`  ${LYING} rail top`))).toEqual(["top"]);
    expect(errorsOf(plan(`  ${LYING} rail left`)).map((d) => d.code)).toEqual(["E_STAIR_RAIL"]);
  });

  it("takes any side on a turning stair", () => {
    const src = plan(U(" rail top left"));
    expect(errorsOf(src)).toEqual([]);
    expect(railOf(src)).toEqual(["top", "left"]);
  });

  it("moves neither the drawing nor a lint finding", () => {
    for (const [bare, railed] of [
      [plan(`  ${UPRIGHT}`), plan(`  ${UPRIGHT} rail none`)],
      [plan(U("")), plan(U(" rail left"))],
    ] as const) {
      expect(compile(railed, { noCache: true }).svg).toBe(compile(bare, { noCache: true }).svg);
      expect(lint(railed).map((d) => [d.code, d.message])).toEqual(lint(bare).map((d) => [d.code, d.message]));
    }
  });
});

suite("stair rail: refused", () => {
  it("a side the flight is entered or left by, at the clause", () => {
    const src = plan(`  ${UPRIGHT} rail left top`);
    const [d, ...rest] = errorsOf(src);
    expect(rest).toEqual([]);
    expect(d!.code).toBe("E_STAIR_RAIL");
    expect(d!.message).toBe(
      'Stair "t" is entered or left across its top side, so `rail` can name only `left` and `right`',
    );
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("rail left top");
  });

  it.each(["", " 0 2", " near"])("`rail%s` names no side", (words) => {
    const [d] = errorsOf(plan(`  ${UPRIGHT} rail${words}`));
    expect(d!.code).toBe("E_PARSE");
    expect(d!.message).toContain("A `rail` clause needs at least one side (top|bottom|left|right|all|none)");
  });
});

suite("stair rail: a clause only on the stair's own line", () => {
  it("leaves a component and a binding called `rail` on the next line alone", () => {
    const comp = `  component rail(w) { column at (0,0) size w x w }\n  ${UPRIGHT}\n  rail(200)`;
    expect(errorsOf(plan(comp))).toEqual([]);
    expect(railOf(plan(comp))).toBeUndefined();
    const bind = `  let rail = 3\n  ${UPRIGHT}\n  rail = 5\n  column at (500,500) size 200x200`;
    expect(railOf(plan(bind))).toBeUndefined();
  });

  it("does not take a side word from the next line", () => {
    const src = plan(`  let right = 1\n  ${UPRIGHT} rail left\n  right = 2`);
    expect(errorsOf(src)).toEqual([]);
    expect(railOf(src)).toEqual(["left"]);
  });
});

suite("stair rail: frames and round trips", () => {
  const placed = (how: string): unknown =>
    railOf(
      plan(
        `  component c() { stair id=t at (0,0) size 700x1700 dir up rail left }\n  place c() as p at (2000,1500) ${how}`,
      ),
    );

  it.each([
    ["", ["left"]],
    ["rotate 90", ["top"]],
    ["rotate 180", ["right"]],
    ["rotate 270", ["bottom"]],
    ["mirror x", ["right"]],
    ["mirror y", ["left"]],
  ])("`place … %s` turns the side", (how, sides) => {
    expect(placed(how)).toEqual(sides);
  });

  it.each([`  ${UPRIGHT} rail left right`, `  ${UPRIGHT} rail none`, U(" rail all")])(
    "formats back to itself",
    (body) => {
      const once = format(plan(body));
      expect(once).toContain(" rail ");
      expect(format(once)).toBe(once);
      expect(railOf(once)).toEqual(railOf(plan(body)));
    },
  );
});
