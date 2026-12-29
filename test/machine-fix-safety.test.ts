/** Machine edits must be safe on their own, before the CLI's pass guard runs. */
import { describe, expect, it } from "vitest";
import { applyFixes, compile, lint } from "../src/index.js";

const plan = (body: string) => `plan "P" {\n${body}\n}`;
const wall = (height: number) => `wall id=w exterior thickness 200 height ${height} { (0,0) (4000,0) }`;
const errors = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
const machine = (src: string) =>
  [...compile(src).diagnostics, ...lint(src)]
    .flatMap((d) => d.fixes ?? [])
    .filter((f) => f.applicability === "machine-applicable");

describe("heights on a failed attachment", () => {
  it.each(["door", "window", "opening"])("moves a %s without shortening a valid head", (kind) => {
    for (const h of [3500, 4000]) {
      const src = plan(`${wall(h)}\n${kind} on w at 4200 width 800 head 3500`);
      expect(errors(src).map((d) => d.code)).toEqual(["E_ATTACH_POS_RANGE"]);
      const out = applyFixes(src, machine(src)).output;
      expect(out).toBe(src.replace("4200", "3600"));
      expect(errors(out)).toEqual([]);
    }
  });

  it("checks the default head before offering the position and uses the actual wall for a written head", () => {
    const src = plan(`${wall(1800)}\ndoor on w at 4200 width 800`);
    expect(errors(src).map((d) => d.code)).toEqual(["E_ATTACH_POS_RANGE", "E_OPENING_ABOVE_WALL"]);
    expect(machine(src)).toEqual([]);
    const written = src.replace("width 800", "width 800 head 2200");
    const lowered = applyFixes(written, machine(written)).output;
    expect(lowered).toBe(written.replace("2200", "1800"));
    expect(errors(applyFixes(lowered, machine(lowered)).output)).toEqual([]);
    const full = src.replace("door", "opening");
    expect(errors(applyFixes(full, machine(full)).output)).toEqual([]);
  });

  it("makes no wall-height claim for missing or ambiguous hosts", () => {
    for (const ref of ["missing", "exterior"]) {
      const src = plan(
        `${wall(2200)}\nwall exterior thickness 100 { (0,2000) (4000,2000) }\ndoor on ${ref} at 20% width 800 head 3500`,
      );
      expect(errors(src).map((d) => d.code)).toEqual(["E_ATTACH_WALL_REF"]);
      expect(machine(src)).toEqual([]);
    }
  });
});

describe("minimum radius", () => {
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (4000,0) radius 500 }";

  it.each(["sliding", "garage", "pocket"])("does not curve the track of a %s door", (kind) => {
    const src = plan(`${arc}\ndoor ${kind} on w at 50% width 800`);
    expect(errors(src).map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
    expect(errors(src.replace("500", "2000")).map((d) => d.code)).toEqual(["E_DOOR_KIND_CURVED"]);
    expect(machine(src)).toEqual([]);
  });

  it("keeps a valid fix with hinged leaves and a sliding door on another wall", () => {
    const src = plan(`${arc}
door double on w at 50% width 800
wall id=v partition thickness 100 { (0,5000) (4000,5000) }
door sliding on v at 50% width 800`);
    const out = applyFixes(src, machine(src)).output;
    expect(out).toBe(src.replace("radius 500", "radius 2000"));
    expect(errors(out)).toEqual([]);
  });
});
