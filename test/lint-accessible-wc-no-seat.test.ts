/**
 * `W_ACCESSIBLE_WC_NO_SEAT` (card RM9.1031, `src/lint/rules/clearances.ts`): a room labelled accessible
 * whose only WC is a squat pan. It reads which pieces the room holds and no distance.
 */
import { describe, expect, it } from "vitest";
import { compile, lint } from "../src/index.js";

const CODE = "W_ACCESSIBLE_WC_NO_SEAT";
const of = (src: string) => lint(src).filter((d) => d.code === CODE);

const room = (label: string, pieces: string): string => `plan "WC" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,2500) (0,2500) close }
  room id=r at (0,0) size 3000x2500 label "${label}" uses wc
  door at (2200,2500) width 1000 wall w swing into r
  ${pieces}
}`;
const PAN = "furniture squat_wc id=pan in r anchor top-left flush";

describe("an accessible room whose only WC is a squat pan", () => {
  it("is reported, by either word, however the label says accessible", () => {
    for (const label of ["Accessible WC", "Wheelchair toilet", "Disabled WC"])
      for (const pan of [PAN, PAN.replace("squat_wc", "squat_toilet")]) {
        const found = of(room(label, `${pan}\n  furniture basin in r anchor left flush`));
        expect(found, `${label}: ${pan}`).toHaveLength(1);
        expect(found[0]!.message).toBe(
          `${label} is labelled accessible but holds only a squat WC, which has no seat to transfer onto.`,
        );
      }
  });

  it("is reported once a room, however many pans it holds", () => {
    const pans = `${PAN}\n  for i in 1..3 { furniture squat_wc at (300 + i * 500,100) }`;
    expect(of(room("Accessible WC", pans))).toHaveLength(1);
  });

  it("says nothing once a seated WC stands there, wherever it is written", () => {
    const seat = "furniture toilet in r anchor top-right flush";
    expect(of(room("Accessible WC", `${PAN}\n  ${seat}`))).toEqual([]);
    expect(of(room("Accessible WC", `${seat}\n  ${PAN}`))).toEqual([]);
  });

  it("says nothing of any other room, or of one with no pan", () => {
    for (const label of ["WC", "Non-accessible WC", "卫生间", ""]) expect(of(room(label, PAN)), label).toEqual([]);
    expect(of(room("Accessible WC", "furniture basin in r anchor top flush"))).toEqual([]);
    expect(of(room("Accessible WC", "furniture urinal in r anchor top flush"))).toEqual([]);
  });

  it("is cleared by what its hint says", () => {
    const src = room("Accessible WC", PAN);
    expect(of(src)[0]!.hints).toEqual(['Add a seated `wc` to "r", or write `wc` in place of `squat_wc` for "pan".']);
    const followed = src.replace("squat_wc", "wc");
    expect(compile(followed).errors).toEqual([]);
    expect(of(followed)).toEqual([]);
  });

  it("reads each storey on its own: a seated WC on another floor is not this room's", () => {
    const level = (n: number, pieces: string) => `level ${n} "L${n}" {
    wall id=w${n} exterior thickness 200 { (0,0) (3000,0) (3000,2500) (0,2500) close }
    room id=r${n} at (0,0) size 3000x2500 label "Accessible WC" uses wc
    ${pieces}
  }`;
    const src = `plan "Two" {\n  units mm\n  ${level(1, "furniture wc in r1 anchor top-left flush")}\n  ${level(2, "furniture squat_wc in r2 anchor top-left flush")}\n}`;
    expect(compile(src).errors).toEqual([]);
    expect(of(src)).toHaveLength(1);
  });

  it("survives a turn and a mirror", () => {
    for (const turn of ["", " mirror x", " rotate 90", " rotate 180 mirror y"]) {
      const src = `plan "P" {
  units mm
  component cell() {
    wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,2500) (0,2500) close }
    room id=r at (0,0) size 3000x2500 label "Accessible WC" uses wc
    furniture squat_wc in r anchor top-left flush
  }
  place cell() as a at (4000,4000)${turn}
  place cell() as b at (12000,4000)${turn}
}`;
      expect(compile(src).errors, turn).toEqual([]);
      expect(of(src), turn).toHaveLength(2);
    }
  });
});
