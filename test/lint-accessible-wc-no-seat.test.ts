/**
 * `W_ACCESSIBLE_WC_NO_SEAT` (card RM9.1031, `src/lint/rules/clearances.ts`): a room labelled accessible
 * whose only WC is a squat pan. It reads which pieces the room holds and no distance.
 */
import { describe, expect, it } from "vitest";
import { compile, lint, lintWithCoverage } from "../src/index.js";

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
    for (const label of ["Accessible WC", "Wheelchair toilet", "Disabled WC", "无障碍卫生间"])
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
    for (const label of ["WC", "Non-accessible WC", "WC (not wheelchair accessible)", "卫生间", "非无障碍卫生间", ""])
      expect(of(room(label, PAN)), label).toEqual([]);
    expect(of(room("Accessible WC", "furniture basin in r anchor top flush"))).toEqual([]);
    expect(of(room("Accessible WC", "furniture urinal in r anchor top flush"))).toEqual([]);
  });

  /** Every warning of `src` as code and message, this code's left out. */
  const others = (found: ReturnType<typeof lint>) =>
    found.filter((d) => d.code !== CODE).map((d) => `${d.code}|${d.message}`);

  /** `src` with its hint followed: the quoted statement added, and the pan's line taken out where the hint says so. */
  function followed(src: string, hint: string): { src: string; removes: boolean } {
    const stmt = /`(furniture wc [^`]+)`/.exec(hint)?.[1];
    expect(stmt, hint).toBeDefined();
    const removes = hint.startsWith("Remove ");
    const kept = removes ? src.replace(/^.*squat_wc.*\n/m, "") : src;
    return { src: kept.replace(/\n}$/, `\n  ${stmt}\n}`), removes };
  }

  it("is cleared by pasting what its hint quotes, with no other warning gained", () => {
    const sized = (w: number, h: number, pieces: string) => `plan "WC" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (${w},0) (${w},${h}) (0,${h}) close }
  room id=r at (0,0) size ${w}x${h} label "Accessible WC" uses wc
  door at (${w - 700},${h}) width 900 wall w swing out
  ${pieces}
}`;
    const seen = new Set<boolean>();
    for (const [w, h] of [
      [3000, 2500],
      [2400, 2200],
      [1500, 1900],
    ] as const)
      for (const pan of [
        "at (100,100)",
        "in r anchor top flush",
        "in r anchor left flush",
        "in r anchor top-right flush",
      ])
        for (const basin of ["", "furniture basin in r anchor left flush"]) {
          const src = sized(w, h, `furniture squat_wc id=pan ${pan}\n  ${basin}`);
          const before = lint(src);
          const hint = before.find((d) => d.code === CODE)?.hints?.[0];
          if (!hint?.includes("furniture wc ")) continue;
          const pasted = followed(src, hint);
          seen.add(pasted.removes);
          const what = `${w}x${h} ${pan} ${basin}`;
          expect(compile(pasted.src).errors, what).toEqual([]);
          const after = lint(pasted.src);
          expect(
            after.map((d) => d.code),
            what,
          ).not.toContain(CODE);
          const known = others(before);
          expect(
            others(after).filter((d) => !known.includes(d)),
            what,
          ).toEqual([]);
        }
    // Both ways out are exercised: beside the pan, and in its place.
    expect([...seen].sort()).toEqual([false, true]);
  });

  it("quotes nothing where a seated WC does not fit, and says its size and position are to be decided", () => {
    const src = `plan "WC" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (900,0) (900,800) (0,800) close }
  room id=r at (0,0) size 900x800 label "Accessible WC" uses wc
  furniture squat_wc id=pan in r anchor top flush
}`;
    const hint = of(src)[0]!.hints![0]!;
    expect(hint).not.toContain("furniture wc");
    expect(hint).toContain("400 mm along its wall, 700 deep");
    expect(hint).toContain("decide its size and position anew");
  });

  it("looks for a place in sixteen rooms of a storey, and says so of the others", () => {
    const rooms = (n: number) =>
      `plan "WCs" {\n  units mm\n${Array.from({ length: n }, (_, i) => {
        const x = i * 2400;
        return `  wall partition thickness 100 { (${x},0) (${x + 2400},0) (${x + 2400},2600) (${x},2600) close }
  room id=r${i} at (${x},0) size 2400x2600 label "Accessible WC ${i}" uses wc
  furniture squat_wc in r${i} anchor top flush`;
      }).join("\n")}\n}`;
    const quoted = (n: number) => of(rooms(n)).filter((d) => d.hints![0]!.includes("furniture wc ")).length;
    expect(of(rooms(18))).toHaveLength(18);
    expect(quoted(18)).toBe(16);
    expect(JSON.stringify(lintWithCoverage(rooms(18)).coverage)).toContain('"hint-budget"');
    expect(quoted(3)).toBe(3);
    expect(JSON.stringify(lintWithCoverage(rooms(3)).coverage)).not.toContain('"hint-budget"');
  });

  it("never asks to remove a pan whose line draws others, or that a piece faces", () => {
    const narrow = (pieces: string) => `plan "WC" {
  units mm
  wall id=w exterior thickness 200 { (0,0) (1300,0) (1300,2100) (0,2100) close }
  room id=r at (0,0) size 1300x2100 label "Accessible WC" uses wc
  ${pieces}
}`;
    const hint = (pieces: string) => {
      expect(compile(narrow(pieces)).errors, pieces).toEqual([]);
      return of(narrow(pieces))[0]!.hints![0]!;
    };
    const chair = "furniture office_chair at (400,1400) size 500x500";
    expect(hint(`furniture squat_wc id=pan at (400,100)\n  ${chair}`)).toMatch(/^Remove "pan"/);
    expect(hint(`furniture squat_wc id=pan at (400,100)\n  ${chair} facing pan`)).toMatch(/^No place/);
    expect(hint("for i in 0..2 { furniture squat_wc at (150 + i * 500,100) }")).not.toMatch(/^Remove/);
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
