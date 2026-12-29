/** Wet-room walls cover their faces across the run, only as far as their ends along it. */

import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";

const plan = (body: string) => `plan "Bath" {
  ${body}
}`;

function gaps(src: string, tolMm?: number) {
  expect(compile(src).errors).toEqual([]);
  const diagnostics = lint(src, tolMm === undefined ? {} : { ruleset: { tolMm } });
  expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return diagnostics
    .filter((d) => d.code === "W_ROOM_NOT_ENCLOSED")
    .map((d) => d.message.match(/~\d+ mm/)?.[0]);
}

const BAY = "wall exterior thickness 300 { (0,0) arc (4000,0) radius 2000 cw (4000,3000) (0,3000) close }";
const RECT = "room id=a at (0,0) size 4000x3000 uses bath";
const FACE = "room at (300,300) size 3400x2400 uses bath";
const SHELL = "wall exterior thickness 600 { (0,0) (4000,0) (4000,3000) (0,3000) close }";

suite("wet-room enclosure at a chord or a wall face", () => {
  it.each([
    ["rectangle with an adjacent bay", `${RECT}\n  room id=b polygon (0,0) arc (4000,0) radius 2000 cw`],
    ["straight polygon", "room polygon (0,0) (4000,0) (4000,3000) (0,3000) uses bath"],
    ["arc with a straight return", "room polygon (0,0) arc (4000,0) radius 2000 cw uses bath"],
  ])("%s needs a straight partition across the chord", (_name, room) => {
    const body = `${BAY}\n  ${room}`;
    expect(gaps(plan(body))).toEqual(["~4000 mm"]);
    const partition = "wall partition thickness 100 { (0,0) (4000,0) }";
    expect(gaps(plan(`${body}\n  ${partition}`))).toEqual([]);
  });

  it("keeps the straight legs of a mixed wall and counts just the missing chord length", () => {
    const src = plan(`${BAY}
  wall partition thickness 100 { (0,0) (3500,0) }
  ${RECT}`);
    expect(gaps(src)).toEqual(["~500 mm"]);
  });

  it("counts a 600 mm wall at its face without changing the caption's area basis", () => {
    const src = plan(`${SHELL}\n  ${FACE}`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src, 0)).toEqual([]);
    expect(describe(src, { captionAreaBasis: true }).caption).toContain("8.16 m² on room outlines total");
    expect(gaps(src.replace("thickness 600", "thickness 598"))).toEqual(["~3400 mm"]);
  });

  it("keeps the centreline tolerance for thin walls and applies thickness per segment", () => {
    const src = plan(`wall exterior thickness 600 { (4000,0) (4000,3000) (0,3000) (0,0) }
  wall partition thickness 100 { (0,100) (4000,100) }
  ${FACE}`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src, 199)).toEqual(["~3400 mm"]);
  });

  it("sums two gaps on the face without extending either wall end or closing a 301 mm gap", () => {
    const src = plan(`wall exterior thickness 600 { (1000,0) (0,0) (0,3000) (4000,3000) (4000,0) (3000,0) }
  wall partition thickness 600 { (1150,0) (2850,0) }
  ${FACE}`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("2850", "2849"))).toEqual(["~301 mm"]);
  });

  it("measures a sloping wall perpendicular to its line, including the face", () => {
    // (180,-240) is a 300 mm normal to (4000,3000).
    const src = plan(`wall partition thickness 600 { (180,-240) (4180,2760) }
  wall partition thickness 100 { (4000,3000) (4000,6000) (0,3000) (0,0) }
  room polygon (0,0) (4000,3000) (4000,6000) (0,3000) uses wc`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("600 {", "598 {"))).toEqual(["~5000 mm"]);
  });

  it("keeps a real gap across a redundant first vertex, but measures different sides separately", () => {
    const side = "room polygon (2000,300) (3700,300) (3700,2700) (300,2700) (300,300) uses bath";
    const gap = "wall partition thickness 600 { (1750,0) (0,0) (0,3000) (4000,3000) (4000,0) (2250,0) }";
    expect(gaps(plan(`${gap}\n  ${side}`))).toEqual(["~500 mm"]);
    const curved = side.replace("(300,2700)", "arc (300,2700) radius 1700 cw");
    const arc = "wall partition thickness 100 { (3700,2700) arc (300,2700) radius 1700 cw }";
    expect(gaps(plan(`${gap}\n  ${arc}\n  ${curved}`))).toEqual(["~500 mm"]);
    const corner = "wall partition thickness 600 { (550,0) (4000,0) (4000,3000) (0,3000) (0,550) }";
    expect(gaps(plan(`${corner}\n  ${side}`))).toEqual([]);
  });

  it("checks both the curved face and the straight return of a half disc", () => {
    const src = plan(`wall exterior thickness 600 { (4300,0) arc (-300,0) radius 2300 ccw }
  wall partition thickness 600 { (0,300) (4000,300) }
  room polygon (0,0) arc (4000,0) radius 2000 cw uses bath`);
    expect(gaps(src)).toEqual([]);
    expect(gaps(src.replace("exterior thickness 600", "exterior thickness 598"))).toEqual(["~6283 mm"]);
    expect(gaps(src.replace("partition thickness 600", "partition thickness 598"))).toEqual(["~4000 mm"]);
    // Offset the arc's centre by 100 mm. At the crown the inner face is now 100 mm clear.
    expect(gaps(src.replace("(4300,0) arc (-300,0)", "(4300,-100) arc (-300,-100)"))).toEqual(["~6283 mm"]);
  });

  it("keeps the rotated and mirrored open edges on their own storey", () => {
    const src = plan(`component Bay() {
    ${BAY}
    ${RECT}
  }
  level 0 {
    place Bay() as a at (0,0) mirror x
    wall partition thickness 100 { (0,0) (-4000,0) }
  }
  level 1 { place Bay() as b at (0,0) rotate 90 }`);
    expect(gaps(src)).toEqual(["~4000 mm"]);
    expect(lint(src).find((d) => d.code === "W_ROOM_NOT_ENCLOSED")?.level).toBe(1);
  });
});
