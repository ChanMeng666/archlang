/** A partition outside the shell and an opening wider than its host (RM9.42). */
import { describe, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

const shell = "wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }";
const plan = (body: string) => `plan "Wall extents" { units mm\n${body}\n}`;
const partition = (x: number) => `wall partition id=divider thickness 100 { (${x},0) (${x},8000) }`;
const probe = (x: number, width: number, kind = "door", y = 4000) =>
  plan(`${shell}
${partition(x)}
room id=bed at (0,0) size 4500x8000 label "Bedroom"
room id=living at (4500,0) size 7500x8000 label "Living"
${kind} at (${x},${y}) width ${width} wall partition
window at (12000,4000) width 1200 wall exterior`);

const wallCode = "W_WALL_OUTSIDE_SHELL";
const openingCode = "W_OPENING_LONGER_THAN_WALL";
function warnings(src: string, code: string) {
  expect(compile(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return lint(src).filter((d) => d.code === code);
}

describe("wall and opening extents", () => {
  it("P3 measures the partition centreline from the shell's outer face and locates the wall", () => {
    const src = probe(-4000, 900);
    const ds = warnings(src, wallCode);
    expect(ds).toHaveLength(1);
    const [d] = ds;
    expect(d!.message).toContain("3900 mm");
    expect(d!.hints?.some((h) => h.includes("door") && h.includes("outside the shell"))).toBe(true);
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(partition(-4000));
    expect(d!.fixes).toBeUndefined();
    expect(warnings(probe(4500, 900), wallCode)).toEqual([]);
  });

  it.each([
    ["door", 7600],
    ["window", 7600],
    ["opening", 7800],
  ] as const)("P2 measures the %s at its centre, including its jambs and the flush cased exception", (kind, widest) => {
    const src = probe(4500, 20000, kind);
    const ds = warnings(src, openingCode);
    expect(ds).toHaveLength(1);
    const d = ds[0]!;
    for (const mm of [20000, 8000, widest]) expect(d.message).toContain(`${mm} mm`);
    expect(src.slice(d.span!.start, d.span!.end)).toBe(`${kind} at (4500,4000) width 20000 wall partition`);
    expect(d.fixes).toBeUndefined();
    expect(lint(probe(4500, widest, kind)).map((w) => w.code)).not.toContain("W_OPENING_AT_JUNCTION");
    expect(warnings(probe(4500, 8000, kind), openingCode)).toEqual([]);
  });

  it("keeps an off-centre opening in place when quoting a width", () => {
    expect(warnings(probe(4500, 20000, "door", 1000), openingCode)[0]!.message).toContain("1600 mm");
  });

  it.each([
    ["door", 7600],
    ["opening", 7800],
  ] as const)("the relational %s accepts the quoted maximum and refuses one more millimetre", (kind, max) => {
    const src = probe(4500, 20000, kind);
    const relational = (width: number) =>
      src.replace(
        `${kind} at (4500,4000) width 20000 wall partition`,
        `${kind} between bed and living at center width ${width}`,
      );
    expect(warnings(src, openingCode)[0]!.hints![0]).toContain(`width ${max}`);
    expect(compile(relational(max)).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(compile(relational(max + 1)).diagnostics.map((d) => d.code)).toContain("E_OPENING_NIB");
  });

  it("uses a single arc segment's run length, including a width longer than its chord", () => {
    const arc = "wall id=curve partition thickness 100 { (0,0) arc (6000,0) radius 3000 }";
    const draw = (width: number) => plan(`${arc}\nwindow on curve at 50% width ${width}`);
    expect(warnings(draw(8000), openingCode)).toEqual([]);
    expect(warnings(draw(12000), openingCode)[0]!.message).toContain("9424.778 mm host wall segment");
  });

  it("reports no width at a crossing, and leaves off-host openings to the placement diagnostic", () => {
    const tee = plan(`${partition(4500)}
wall partition thickness 100 { (0,4000) (6000,4000) }
opening on divider at 4000 width 20000`);
    expect(warnings(tee, openingCode)[0]!.message).toContain("No positive width fits");
    expect(warnings(plan(`${partition(4500)}\ndoor at (4500,14000) width 20000 wall divider`), openingCode)).toEqual(
      [],
    );
  });

  it("rounds a width inward on the plan grid and checks the cased flush exemption after snapping", () => {
    const src = plan(`grid 250\n${shell}\n${partition(4500)}\nopening on divider at 4000 width 20000`);
    const d = warnings(src, openingCode)[0]!;
    const quoted = /Use width ([\d.]+)/.exec(d.hints![0]!)![1]!;
    const ds = lint(src.replace("width 20000", `width ${quoted}`));
    expect(ds.map((w) => w.code)).not.toContain("W_OPENING_AT_JUNCTION");
    expect(ds.map((w) => w.code)).not.toContain(openingCode);
    expect(Number(quoted) % 250).toBe(0);
  });

  it.each([
    "outdoor lawn at (-5000,0) size 2000x2000",
    'outdoor paving at (-5000,0) size 2000x2000 label "Terrace"',
    "outdoor deck at (-5000,0) size 2000x2000",
    "fence panel { (-5000,0) (-5000,8000) }",
    "site { street north boundary (-5000,-1000) (13000,-1000) (13000,9000) (-5000,9000) }",
    "wall garden thickness 200 { (-5000,0) (-5000,8000) }",
    "wall exterior thickness 200 { (-5000,0) (-5000,8000) }",
  ])("leaves deliberate exterior work alone: %s", (outside) => {
    expect(warnings(plan(`${shell}\n${outside}`), wallCode)).toEqual([]);
  });

  it("recognises a partition edging a deck and a screen completing a mixed-wall annex", () => {
    const edge = "wall partition thickness 100 { (-3000,1000) (-3000,4000) }";
    expect(warnings(plan(`${shell}\n${edge}\noutdoor deck at (-3000,1000) size 3000x3000`), wallCode)).toEqual([]);
    const annex = `${shell}\n${edge}\nroom at (-3000,1000) size 3000x3000 label "Porch"`;
    expect(warnings(plan(annex), wallCode)).toHaveLength(1);
    expect(
      warnings(
        plan(`${annex}
wall exterior thickness 200 { (-3000,1000) (0,1000) }
wall exterior thickness 200 { (-3000,4000) (0,4000) }`),
        wallCode,
      ),
    ).toEqual([]);
  });

  it("a partition can meet the outer face of a curved shell within its own thickness", () => {
    const arc = "wall exterior thickness 200 { (0,0) arc (6000,0) radius 3000 arc (0,0) radius 3000 }";
    expect(warnings(plan(`${arc}\nwall partition thickness 100 { (3000,0) (3000,3120) }`), wallCode)).toEqual([]);
    expect(warnings(plan(`${arc}\nwall partition thickness 100 { (3000,0) (3000,3500) }`), wallCode)).toHaveLength(1);
  });

  it("checks every building on the storey and measures the inside of a courtyard as outdoors", () => {
    const court = "wall exterior thickness 200 { (3000,2000) (9000,2000) (9000,6000) (3000,6000) close }";
    const second = "wall exterior thickness 200 { (15000,0) (20000,0) (20000,8000) (15000,8000) close }";
    const src = plan(
      `${shell}\n${court}\n${second}\n${partition(17500)}\nwall interior thickness 100 { (6000,3000) (6000,5000) }`,
    );
    const ds = warnings(src, wallCode);
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toContain("1900 mm");
  });

  it("needs a closed shell, and judges a crossing of a concave recess even with both ends inside", () => {
    expect(warnings(plan(shell.replace(" close", "") + "\n" + partition(-4000)), wallCode)).toEqual([]);
    const recess =
      "wall exterior thickness 200 { (0,0) (8000,0) (8000,6000) (5000,6000) (5000,2000) (3000,2000) (3000,6000) (0,6000) close }";
    expect(
      warnings(plan(recess + "\nwall partition thickness 100 { (1000,4000) (7000,4000) }"), wallCode)[0]!.message,
    ).toContain("900 mm");
  });
});
