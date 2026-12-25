/**
 * `W_ROOF_WORD_PLACED` (card RM9.136 (2), owner ruling RM-D438): on a roof's line `eaves (2400)` is a call,
 * so with a component named `eaves` in the plan it was placed, and the roof had no eaves height, without a
 * word. A warning only: no language form is added and nothing else about the plan moves.
 */

import { describe, expect, it } from "vitest";
import { compile } from "../src/index.js";
import type { World } from "../src/world.js";

const WORDS = ["eaves", "ceiling", "slope", "flat", "verge"];
const COMPONENTS = [...WORDS, "ridge2"]
  .map((w, i) => `  component ${w}(h) { column at (${500 + i * 800},300) size 300x300 }`)
  .join("\n");
const ROOF = "roof overhang 300 ridge x pitch 35";
const plan = (line: string, head = COMPONENTS): string => `plan "R" {
  units mm
${head}
  level 0 "G" { room at (0,0) size 6000x4000 }
  level 1 "A" {
    room at (0,0) size 6000x4000
    wall exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    ${line}
  }
}
`;
const all = (src: string, world?: World) => compile(src, { noCache: true, ...(world ? { world } : {}) }).diagnostics;
const raised = (src: string, world?: World) => all(src, world).filter((d) => d.code === "W_ROOF_WORD_PLACED");

describe("W_ROOF_WORD_PLACED", () => {
  it("names what was placed, spans the call and gives the clause without parentheses", () => {
    const src = plan(`${ROOF} eaves (1200 + 300)`);
    const [d, ...rest] = raised(src);
    expect(rest).toEqual([]);
    expect(d).toMatchObject({
      severity: "warning",
      message: '`eaves (…)` after a roof places the component "eaves"; the roof has no `eaves` from it',
      hints: [
        "for the roof's clause, write the value without parentheses: `eaves 1200 + 300`",
        "to place the component, call it on a line of its own",
      ],
    });
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("eaves (1200 + 300)");
  });

  it("reports every clause word whose value a roof takes, and each of several on the line", () => {
    for (const w of WORDS) expect(raised(plan(`${ROOF} ${w} (400)`)), w).toHaveLength(1);
    const src = plan(`${ROOF} eaves (1200) ceiling (1400) flat (2000)`);
    expect(raised(src).map((d) => d.message.split(" ")[0])).toEqual(["`eaves", "`ceiling", "`flat"]);
    expect(raised(src)[2]!.hints![0]).toContain("`flat 2000`, after a `ceiling <mm>`");
  });

  it("following each hint clears it: the clauses written as quoted, or the calls on lines of their own", () => {
    const src = plan(`${ROOF} eaves (1200 + 300) ceiling (1400) flat (2000)`);
    let fixed = src;
    for (const d of raised(src).reverse())
      fixed = fixed.slice(0, d.span!.start) + /`([^`]+)`/.exec(d.hints![0]!)![1]! + fixed.slice(d.span!.end);
    expect(fixed).toContain("eaves 1200 + 300 ceiling 1400 flat 2000");
    expect(all(fixed).map((d) => d.code)).toEqual([]);
    expect(all(plan(`${ROOF}\n    eaves (1200)\n    ceiling (1400)`)).map((d) => d.code)).toEqual([]);
  });

  it("says nothing of a call off the roof's line, before the roof, after another statement or with another count of values", () => {
    for (const line of [
      `${ROOF}\n    eaves(1)`,
      `${ROOF}\n    eaves(1) ceiling(2)`,
      `eaves(1) ${ROOF}`,
      `${ROOF} column at (0,0) size 300x300 eaves(1)`,
      `${ROOF} ridge2(1)`,
      `${ROOF} eaves 1200`,
      "column at (0,0) size 300x300 eaves(1)",
    ])
      expect(raised(plan(line)), line).toEqual([]);
    const two = "  component eaves(a, b) { column at (500,300) size 300x300 }";
    expect(all(plan(`${ROOF} eaves(1, 2)`, two)).map((d) => d.code)).toEqual([]);
  });

  it("reports a call written once, once, whatever runs it: a loop or a component placed twice", () => {
    expect(raised(plan(`for i in 0..3 { ${ROOF} eaves (1000 + i) }`))).toHaveLength(1);
    const wing = `${COMPONENTS}\n  component wing() { room at (0,0) size 6000x4000\n    ${ROOF} eaves (1000) }`;
    expect(
      raised(plan("place wing() as a at (0,9000)\n    place wing() as b at (9000,9000) mirror x", wing)),
    ).toHaveLength(1);
  });

  it("reads an imported component of that name, and leaves an unknown one to E_UNKNOWN_COMPONENT", () => {
    const lib = 'plan "L" { units mm\n component eaves(h) { column at (500,300) size 300x300 } }';
    const world: World = { read: (p) => (p.endsWith("lib.arch") ? lib : null) };
    const src = plan(`${ROOF} eaves (1200)`, '  import "lib.arch": eaves');
    expect(all(src, world).filter((d) => d.severity === "error")).toEqual([]);
    expect(raised(src, world)).toHaveLength(1);
    expect(all(plan(`${ROOF} eaves (1200)`, "")).map((d) => d.code)).toEqual(["E_UNKNOWN_COMPONENT"]);
  });

  it("changes nothing but the warning: the drawing is the one the call on its own line gives", () => {
    const on = compile(plan(`${ROOF} eaves (1200)`), { noCache: true });
    const own = compile(plan(`${ROOF}\n    eaves (1200)`), { noCache: true });
    expect(on.svg).not.toBe("");
    expect(on.svg).toBe(own.svg);
  });
});
