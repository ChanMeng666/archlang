/**
 * Product roadmap RM9.6, coverage class CV14: `W_STAIR_NO_VOID`, a flight that climbs from the
 * storey below to a storey whose floor covers it at its head: no `void` across the head of the flight,
 * over its whole width (the coordinator's ruling on #1004), where that storey's footprint stands.
 *
 * Each finding is shown beside the same plan with its cause removed, so a test cannot pass because
 * the rule never ran.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import type { RStair } from "../src/ir.js";
import { type Diagnostic, ERROR_CATALOG, lint, resolvePlan } from "../src/index.js";
import { LINT_RULES, lintWork } from "../src/lint.js";
import { buildLintContext } from "../src/lint/context.js";
import { DEFAULT_RULESET } from "../src/lint/ruleset.js";
import { stairNoVoid } from "../src/lint/rules/stairs.js";
import { storeyStairs } from "../src/lint/stair-facts.js";
import { redrawReader } from "../src/lint/stair-redraw.js";
import { lintStoreys } from "../src/lint/storeys.js";
import { D4_ELEMENTS, EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";

const CODE = "W_STAIR_NO_VOID";
const of = (src: string): Diagnostic[] => lint(src).filter((d) => d.code === CODE);
const codes = (src: string): string[] => lint(src).map((d) => d.code ?? "");
const plan = (...lines: string[]): string => `plan "t" {\n  units mm\n  grid 50\n${lines.join("\n")}\n}\n`;
/** The same plan on a 1 mm grid, for a void a few millimetres across. */
const fine = (src: string): string => src.replace("  grid 50\n", "  grid 1\n");
const shell = (label: string, uses: string): string =>
  [
    "    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }",
    `    room id=hall at (0,0) size 6000x5000 label "${label}" uses ${uses}`,
  ].join("\n");
const level = (n: number, label: string, ...lines: string[]): string =>
  [`  level ${n} "L${n}" {`, shell(label, n === 1 ? "hall" : "circulation hall"), ...lines, "  }"].join("\n");
const DOOR = "    door id=d at (3000,5000) width 900 wall shell";
// Entered at its south end on level 1 (y 3600), so its head is its north edge, y 1000, x 500-1400.
const UP = "    stair id=s at (500,1000) size 900x2600 dir up";
const DOWN = "    stair id=s at (500,1000) size 900x2600 dir down";
const WELL = "    void id=well at (500,1000) size 900x2600";
const twoStorey = (...upper: string[]): string => plan(level(1, "Hall", DOOR, UP), level(2, "Landing", DOWN, ...upper));
const MESSAGE =
  'No void opens across the head of the flight that climbs from level 1 to the stair in "Landing" on level 2: this storey\'s floor covers it there, so a person climbing it meets the floor.';

/** A turning stair (flight, landing, flight), its box (1500,1000)-(4000,3600) holding a notch of floor. */
const block = (dir: "up" | "down"): string =>
  [
    `    stair id=s dir ${dir} width 1000 {`,
    "      flight at (3000,2000) size 1000x1600",
    "      landing at (3000,1000) size 1000x1000",
    "      flight at (1500,1000) size 1500x1000",
    "    }",
  ].join("\n");
/** The turning stair's stairwell over its three pieces, the notch left out. */
const WELL_L = "    void id=v polygon (1500,1000) (4000,1000) (4000,3600) (3000,3600) (3000,2000) (1500,2000)";
const turning = (...upper: string[]): string =>
  plan(level(1, "Hall", DOOR, block("up")), level(2, "Landing", block("down"), ...upper));

suite("W_STAIR_NO_VOID", () => {
  it("reports the upper stop of a flight with no void over its head, ids only in the hint", () => {
    const src = twoStorey();
    const [d, ...rest] = of(src);
    expect(rest).toEqual([]);
    expect(d!.severity).toBe("warning");
    expect(d!.message).toBe(MESSAGE);
    expect(d!.message).not.toContain("`");
    expect(d!.hints).toEqual([
      "Draw a `void` on this storey over the flight of `s` that climbs from level 1, across its whole width at its head (over its pieces, never the box round a turning stair), clear of the landing beyond its head.",
    ]);
    // At the upper storey's stair, never the lower one's.
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe(DOWN.trim());
    // The stairwell clears it, and raises no other stair warning.
    const fixed = twoStorey(WELL);
    expect(of(fixed)).toEqual([]);
    expect(codes(fixed).filter((c) => c.startsWith("W_STAIR"))).toEqual([]);
  });

  it("asks for a void across the flight's whole width at its head, not merely over some of it", () => {
    // A void elsewhere on the storey, and voids that touch the flight's side or its head end only.
    for (const v of [
      "    void id=v at (3000,1000) size 900x900",
      "    void id=v at (1400,1000) size 900x2600",
      "    void id=v at (500,0) size 900x1000",
      // Over the middle of the flight, not its head: the floor may cover a flight's low end, never its head.
      "    void id=v at (500,1500) size 900x500",
    ])
      expect(of(twoStorey(v)), v).toHaveLength(1);
    // A sliver at the head's corner (2 x 2 mm) and a 50 mm strip down one side leave the head floored.
    for (const v of ["    void id=v at (500,1000) size 2x2", "    void id=v at (500,1000) size 50x2600"])
      expect(of(fine(twoStorey(v))), v).toHaveLength(1);
    // Across the head band it clears, whole or in pieces that meet, and over more than the flight too.
    for (const v of [
      "    void id=v at (500,1000) size 900x1300",
      "    void id=v at (500,1000) size 450x500\n    void id=w at (950,1000) size 450x500",
      "    void id=v at (300,800) size 1300x700",
    ])
      expect(of(twoStorey(v)), v).toEqual([]);
    // Pieces that leave a gap across the head do not clear it.
    expect(
      of(twoStorey("    void id=v at (500,1000) size 400x500\n    void id=w at (1000,1000) size 400x500")),
    ).toHaveLength(1);
  });

  it("reads the floor where the head is open: the storey's footprint, never a box", () => {
    // No room and no exterior ring over the flight's head on level 2: there is no floor to meet
    // (test/fixtures/zones-levels.arch; W_STAIR_NO_LANDING says "there is no floor").
    const open = (room: string) =>
      plan(
        level(1, "Hall", DOOR, UP),
        `  level 2 "L2" {\n    room id=up at ${room} label "Upper" uses bedroom\n${DOWN}\n  }`,
      );
    expect(of(open("(2000,0) size 4000x5000"))).toEqual([]);
    const fixture = readFileSync("test/fixtures/zones-levels.arch", "utf8");
    expect(lint(fixture).filter((d) => d.code === CODE)).toEqual([]);
    expect(lint(fixture).some((d) => d.code === "W_STAIR_NO_LANDING" && /there is no floor/.test(d.message))).toBe(
      true,
    );
    // A room over part of the head is floor there.
    expect(of(open("(1000,0) size 5000x5000"))).toHaveLength(1);
    // Inside the closed exterior ring with no room there is floor too (the footprint W_EXTERIOR_DOOR_ONTO_ROOF reads).
    expect(
      of(
        plan(
          level(1, "Hall", DOOR, UP),
          `  level 2 "L2" {\n    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,5000) (0,5000) close }\n    room id=up at (2000,0) size 4000x5000 label "Upper" uses bedroom\n${DOWN}\n  }`,
        ),
      ),
    ).toHaveLength(1);
  });

  it("reads only a flight that climbs from the storey below", () => {
    // One storey: a stair coming down to an undrawn storey has no flight below to read.
    expect(of(plan(shell("Hall", "hall"), DOWN.replace("    ", "  ")))).toEqual([]);
    // The lower storey is never reported: its flight rises from its own floor.
    expect(of(twoStorey()).map((d) => d.level)).toEqual([2]);
    // A stop below that comes down (it does not climb to this storey) is not read.
    expect(of(plan(level(1, "Hall", DOOR, DOWN), level(2, "Landing", DOWN)))).toEqual([]);
  });

  it("names the storey once, whether the stair's room is labelled, unlabelled or absent", () => {
    // An unlabelled room's phrase already carries its storey ("the corridor on level 2"), so the
    // stair's own storey phrase is not added to it a second time; a label or a place gains it once.
    const upper = (room: string): string =>
      plan(
        level(1, "Hall", DOOR, UP),
        ['  level 2 "L2" {', shell("Landing", "circulation hall").split("\n")[0]!, room, DOWN, "  }"].join("\n"),
      );
    const head = (room: string): string => of(upper(room)).map((d) => d.message.split(":")[0])[0]!;
    const lead = "No void opens across the head of the flight that climbs from level 1 to the stair in";
    expect(head('    room id=hall at (0,0) size 6000x5000 label "Landing" uses circulation hall')).toBe(
      `${lead} "Landing" on level 2`,
    );
    expect(head("    room id=hall at (0,0) size 6000x5000 uses circulation hall")).toBe(
      `${lead} the corridor on level 2`,
    );
    // A stair in no room (inside the shell, so still floor) is placed on the storey, and its storey named once.
    expect(head("    room id=hall at (2000,0) size 4000x5000 uses circulation hall")).toBe(
      `${lead} the middle of the plan on level 2`,
    );
  });

  it("reads every storey a run continues through, on the flight that arrives there", () => {
    // townhouse's shape: one footprint on three storeys, rising from the first and the second.
    const three = (two: string[], top: string[]) =>
      plan(level(1, "Hall", DOOR, UP), level(2, "Landing", UP, ...two), level(3, "Top", DOWN, ...top));
    expect(of(three([], [])).map((d) => [d.level, d.message.split(":")[0]])).toEqual([
      [2, 'No void opens across the head of the flight that climbs from level 1 to the stair in "Landing" on level 2'],
      [3, 'No void opens across the head of the flight that climbs from level 2 to the stair in "Top" on level 3'],
    ]);
    expect(of(three([WELL], [])).map((d) => d.level)).toEqual([3]);
    // The middle storey's stairwell ends at the foot of the flight that rises from it: its landing
    // is floor (W_STAIR_NO_LANDING reads a void only touching the step as no part of it).
    const both = three([WELL], [WELL]);
    expect(of(both)).toEqual([]);
    expect(codes(both).filter((c) => c.startsWith("W_STAIR"))).toEqual([]);
  });

  it("reads a turning stair's last flight on its own footprint, never the box round its pieces", () => {
    expect(of(turning())).toHaveLength(1);
    // The notch is inside the box and holds no piece: a void there is over nothing of the stair.
    expect(of(turning("    void id=v at (1500,2000) size 1500x1600"))).toHaveLength(1);
    // Over the first flight only (where the climb starts) is not over the flight that reaches the storey.
    expect(of(turning("    void id=v at (3000,2000) size 1000x1600"))).toHaveLength(1);
    // Over the last flight it clears, and so does the stairwell drawn over every piece.
    expect(of(turning("    void id=v at (1500,1000) size 1500x1000"))).toEqual([]);
    const well = turning(WELL_L);
    expect(of(well)).toEqual([]);
    expect(codes(well).filter((c) => c.startsWith("W_STAIR"))).toEqual([]);
  });

  it("is invariant under the eight turns and mirrors of the plan (a witness on authored coordinates)", () => {
    // Every rectangle and point of the turning-stair plan carried through g in a 10 m frame.
    const S = 10_000;
    for (const g of D4_ELEMENTS) {
      const map = (x: number, y: number): [number, number] => {
        let [u, v] = g.mirror ? [S - x, y] : [x, y];
        for (let k = 0; k < g.rotate / 90; k++) [u, v] = [S - v, u];
        return [u, v];
      };
      const carry = (src: string): string =>
        src
          .replace(/at \((\d+),(\d+)\) size (\d+)x(\d+)/g, (_, x, y, w, h) => {
            const [a, b] = map(+x, +y);
            const [c, d] = map(+x + +w, +y + +h);
            return `at (${Math.min(a, c)},${Math.min(b, d)}) size ${Math.abs(c - a)}x${Math.abs(d - b)}`;
          })
          .replace(/\((\d+),(\d+)\)(?! size)/g, (_, x, y) => `(${map(+x, +y).join(",")})`)
          .replace(/door id=d at \(\d+,\d+\) width 900 wall shell/, "door id=d on hall.bottom at center width 900");
      for (const [src, want] of [
        [turning(), 1],
        [turning(WELL_L), 0],
        [twoStorey(), 1],
        [twoStorey(WELL), 0],
        [twoStorey("    void id=v at (500,1000) size 50x2600"), 1],
        // Over the last flight's head end only (x 1500-2200, where the climb arrives), and over its foot
        // end only (x 2300-3000): the head is what is read.
        [turning("    void id=v at (1500,1000) size 700x1000"), 0],
        [turning("    void id=v at (2300,1000) size 700x1000"), 1],
      ] as const)
        expect(of(carry(src)), `${g.name}: ${want}`).toHaveLength(want);
    }
  }, 60_000);

  it("reads a 1 mm gap at the head the same wherever the plan stands (float noise is no gap)", () => {
    // The void leaves 1 mm of the head band open (x 500-501): a touch, not an opening. Moved by an
    // offset that is not a power of two, the subtraction must not turn it into an opening.
    const witness = twoStorey("    void id=v at (501,1000) size 899x500").replace("  grid 50\n", "");
    const shift = (src: string, d: number): string =>
      src.replace(/\((\d+),(\d+)\)/g, (_, x, y) => `(${+x + d},${+y + d})`);
    for (const d of [0, 7381.3]) expect(of(shift(witness, d)), `offset ${d}`).toEqual([]);
  });

  suite("on a storey the climb passes, which does not draw it (card RM9.608)", () => {
    /** Levels 1 to n, each `h` high, the stair `up` on the first and coming down on the last; `mid` on those between. */
    const past = (up: string, down: string, mid: string[] = [], { n = 3, h = 2700 as number | null } = {}): string =>
      plan(
        ...Array.from({ length: n }, (_, i) => {
          const lines = i === 0 ? [DOOR, up] : i === n - 1 ? [down, topWell(down)] : mid;
          return level(i + 1, `R${i + 1}`, ...lines).replace(" {", h === null ? " {" : ` height ${h} {`);
        }),
      );
    /** The stairwell over a stop's pieces, so the last storey says nothing. */
    const topWell = (down: string): string =>
      [...down.matchAll(/at \((\d+),(\d+)\) size (\d+)x(\d+)/g)]
        .map(([at], i) => `    void id=top${i} ${at}`)
        .join("\n");
    // Ten treads of 200 mm up y 4800 to 2800 and a last riser, a landing, and 8 risers more: 19 up 5400 mm. Riser 10 is
    // the first over level 2's floor at 2700 (9.5 risers up), and stands at 9 treads, y 3000: the line read is y 3001.
    const long = (dir: string): string =>
      [
        `    stair id=s dir ${dir} width 900 {`,
        "      flight at (500,2800) size 900x2000 risers 11",
        "      landing at (500,1900) size 900x900",
        "      flight at (500,400) size 900x1500 risers 8",
        "    }",
      ].join("\n");
    const straight = (dir: string): string => `    stair id=s at (500,900) size 900x3600 dir ${dir}`;
    const found = (src: string): Array<number | undefined> => of(src).map((d) => d.level);
    const where = (d: Diagnostic, src: string): string => src.slice(d.span!.start, d.span!.end);

    it("reports it there, at the stair below, and a void where it goes through the floor clears it", () => {
      const src = past(straight("up"), straight("down"));
      const [d, ...rest] = of(src);
      expect(rest).toEqual([]);
      expect(d!.level).toBe(2);
      expect(where(d!, src)).toBe(straight("up").trim());
      expect(d!.message).toBe(
        "No void opens on level 2 over the flight that climbs past it from level 1 to level 3: this storey's floor covers the flight where it goes through, so a person climbing it meets the floor.",
      );
      expect(d!.hints).toEqual([
        "Draw a `void` on level 2 over `s` as level 1 draws it, across its whole width where it goes through the floor (over all its pieces, never the box round a turning stair).",
      ]);
      const fixed = past(straight("up"), straight("down"), ["    void id=v at (500,900) size 900x3600"]);
      expect(codes(fixed)).toEqual(codes(src).filter((c) => c !== CODE));
    });

    it("reads the riser that reaches the floor, to the millimetre", () => {
      // 13 treads of 3600 / 13 mm, 14 risers up 5400: riser 7 is level with 2700, six treads up, y 4500 - 1661.5.
      for (const [y, h, want] of [
        [2839, 100, []],
        [2840, 100, [2]],
        [2739, 100, [2]],
        [2740, 100, []],
        [900, 1900, [2]],
      ] as const) {
        const src = past(straight("up"), straight("down"), [`    void id=v at (500,${y}) size 900x${h}`]);
        expect(found(fine(src)), `${y}`).toEqual(want);
      }
      // Half its width is not enough, nor a strip that leaves 100 mm.
      for (const v of ["at (500,900) size 450x3600", "at (600,900) size 800x3600"])
        expect(found(past(straight("up"), straight("down"), [`    void id=v ${v}`])), v).toEqual([2]);
    });

    it("counts the risers a flight writes, and each storey's own height", () => {
      const [up, down] = [long("up"), long("down")];
      expect(found(past(up, down))).toEqual([2]);
      const read = (h: number, v: string): Array<number | undefined> => found(fine(past(up, down, [v], { h })));
      expect(read(2700, "    void id=v at (500,2990) size 900x20")).toEqual([]);
      expect(read(2700, "    void id=v at (500,2890) size 900x100")).toEqual([2]);
      // The same share of the climb whatever the height: the storeys are equal.
      expect(read(3300, "    void id=v at (500,2990) size 900x20")).toEqual([]);
      // Level 1 lower than level 2: 2300 of 5000 mm, 8.74 risers, so the ninth, y 3200.
      const uneven = (v: string): string => past(up, down, [v]).replace("height 2700", "height 2300");
      expect(found(fine(uneven("    void id=v at (500,3190) size 900x20")))).toEqual([]);
      expect(found(fine(uneven("    void id=v at (500,2990) size 900x20")))).toEqual([2]);
    });

    it("reports every storey a climb passes, each where it goes through that one", () => {
      const src = past(straight("up"), straight("down"), [], { n: 5 });
      expect(found(src)).toEqual([2, 3, 4]);
      expect(new Set(of(src).map((d) => d.message)).size).toBe(3);
      // Only the lower half is open on all three: the climb goes through level 2 there, and past it on 3 and 4.
      expect(
        found(past(straight("up"), straight("down"), ["    void id=v at (500,2900) size 900x1600"], { n: 5 })),
      ).toEqual([3, 4]);
    });

    it("reads a turning stair on the flight that goes through, and a winder landing as a whole", () => {
      // 1600 mm: 6 treads, 7 risers; the landing; 1500 mm: 5 treads, 6 risers. Of 13 up two storeys, the seventh, the
      // step onto the landing, is the first over level 2: the head of the first flight, y 2000.
      expect(found(past(block("up"), block("down")))).toEqual([2]);
      expect(found(past(block("up"), block("down"), ["    void id=v at (3000,2000) size 1000x300"]))).toEqual([]);
      expect(found(past(block("up"), block("down"), ["    void id=v at (1500,1000) size 1500x1000"]))).toEqual([2]);
      const wind = (dir: "up" | "down"): string => block(dir).replace("size 1000x1000", "size 1000x1000 winders 3");
      // Two lines more, 15 risers: the eighth is the first across the landing.
      expect(found(past(wind("up"), wind("down")))).toEqual([2]);
      // Any void on the landing leaves it unsaid; one beside it does not.
      expect(found(past(wind("up"), wind("down"), ["    void id=v at (3500,1000) size 500x500"]))).toEqual([]);
      expect(found(past(wind("up"), wind("down"), ["    void id=v at (3000,2000) size 1000x1600"]))).toEqual([2]);
    });

    it("with no height written, says it only where no void opens on the stair at all", () => {
      const read = (...mid: string[]) => found(past(straight("up"), straight("down"), mid, { h: null }));
      expect(read()).toEqual([2]);
      expect(read("    void id=v at (500,900) size 900x300")).toEqual([]);
      expect(read("    void id=v at (3000,900) size 900x300")).toEqual([2]);
    });

    it("says nothing where the storey has no floor there, or the climb does not pass it", () => {
      const open = past(straight("up"), straight("down")).replace(
        shell("R2", "circulation hall"),
        '    room id=hall at (2000,0) size 4000x5000 label "R2" uses hall',
      );
      expect(open).toContain("(2000,0)");
      expect(found(open)).toEqual([]);
      // A storey that draws the stair is arrived at; the storeys over the last stop are not passed.
      const drawn = past(straight("up"), straight("down"), [
        straight("up"),
        "    void id=v at (500,900) size 900x3600",
      ]);
      expect(found(drawn)).toEqual([]);
      // No climb: the lower stop comes down.
      expect(found(past(straight("down"), straight("down")))).toEqual([]);
    });

    it("reads the same turned and mirrored, and a component placed twice as two stairs", () => {
      const placed = (turn: string, v = ""): string =>
        plan(
          "  component up() {\n    stair id=s at (0,0) size 900x3600 dir up\n  }",
          "  component down() {\n    stair id=s at (0,0) size 900x3600 dir down\n    void id=w at (0,0) size 900x3600\n  }",
          "  component well() {\n    void id=v at (0,1800) size 900x200\n  }",
          ...[1, 2, 3].map(
            (n) =>
              `  level ${n} height 2700 {\n    room id=r at (-5000,-5000) size 20000x20000 uses hall\n${["a", "b"]
                .map((id, i) => {
                  const part = n === 1 ? "up" : n === 3 ? "down" : v;
                  return part ? `    place ${part}() as ${id} at (${1000 + 5000 * i},1000) ${turn}` : "";
                })
                .join("\n")}\n  }`,
          ),
        );
      for (const turn of ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"]) {
        expect(found(placed(turn)), turn).toEqual([2, 2]);
        expect(found(placed(turn, "well")), `${turn}, open`).toEqual([]);
      }
    });

    it("has one count of work for the whole plan, charged before it runs", () => {
      const src = past(straight("up"), straight("down"), [], { n: 5 });
      const run = (left?: number): { skips: string[]; found: number } => {
        const { ir, levels } = resolvePlan(src);
        const storeys = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm);
        const skips: string[] = [];
        let n = 0;
        if (left !== undefined) storeys[0]!.building!.passing!.left = left;
        for (const storey of storeys) {
          const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building);
          ctx.skip = (reason) => void skips.push(reason);
          n += stairNoVoid.check(ctx).length;
        }
        return { skips, found: n };
      };
      expect(run()).toEqual({ skips: [], found: 3 });
      expect(run(0)).toEqual({ skips: Array(5).fill("stair-budget"), found: 0 });
      // Storeys 1 and 2 ask about one climb each, and 2 reads its floor (a room and a wall): what is left stops 3.
      const paid = 2 + resolvePlan(src).levels[1]!.ir.elements.length + resolvePlan(src).levels[1]!.ir.walls.length;
      expect(run(paid)).toEqual({ skips: Array(3).fill("stair-budget"), found: 1 });
    });

    it("a redrawn stair read for a hint spends none of that count", () => {
      const other = "    stair id=t at (3000,900) size 900x3600 dir up";
      const { ir, levels } = resolvePlan(past(straight("up"), straight("down"), [other]));
      const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[1]!;
      const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building);
      const { passing } = storey.building!;
      const left = passing!.left;
      const v = ctx.verticals.find((x): x is RStair => x.kind === "stair" && x.id === "t")!;
      const to = { at: v.at, size: { w: v.size.w, h: v.size.h + 100 } };
      const read = redrawReader(ctx, [{ v, ctx }]).read([[{ from: { at: v.at, size: v.size }, to }]], false);
      expect(read).not.toBe("unread");
      expect(passing!.left).toBe(left);
      // The rule itself does spend it.
      stairNoVoid.check(ctx);
      expect(passing!.left).toBeLessThan(left);
    });
  });

  it("counts its work: per arriving flight, one test per void piece and one per element and wall read for floor", () => {
    // n stairs, each from level 1 to level 2, and m voids on level 2 (none over a flight). Each head
    // band is open, and its first point read is on the floor: one footprint read per flight.
    const dense = (n: number, m: number): string => {
      const ups: string[] = [];
      const downs: string[] = [];
      for (let i = 0; i < n; i++) {
        ups.push(`    stair id=s${i} at (${200 + i * 200},200) size 100x1000 dir up`);
        downs.push(`    stair id=s${i} at (${200 + i * 200},200) size 100x1000 dir down`);
      }
      const voids = Array.from({ length: m }, (_, j) => `    void id=v${j} at (${200 + j * 300},3000) size 200x200`);
      return plan(level(1, "Hall", DOOR, ...ups), level(2, "Landing", ...downs, ...voids));
    };
    for (const [n, m] of [
      [1, 0],
      [2, 3],
      [5, 10],
      [10, 15],
    ] as const) {
      const src = dense(n, m);
      const upper = resolvePlan(src).levels[1]!.ir;
      const read = upper.elements.length + upper.walls.length;
      expect(lintWork(src).stairVoidTests, `n = ${n}, m = ${m}`).toBe(n * (m + read));
      expect(of(src), `n = ${n}, m = ${m}`).toHaveLength(n);
    }
  });

  it("charges its work before it runs: past the stair budget it reports nothing and says so", () => {
    const src = twoStorey();
    const run = (left?: number): { skips: string[]; diags: Diagnostic[] } => {
      const { ir, levels } = resolvePlan(src);
      const storey = lintStoreys(ir!, levels, DEFAULT_RULESET.tolMm)[1]!;
      const ctx = buildLintContext(storey.ir, DEFAULT_RULESET, LINT_RULES, storey.building);
      const skips: string[] = [];
      ctx.skip = (reason) => void skips.push(reason);
      if (left !== undefined) storeyStairs(ctx)!.left = left;
      return { skips, diags: stairNoVoid.check(ctx) };
    };
    const within = run();
    expect([within.skips, within.diags.map((d) => d.code)]).toEqual([[], [CODE]]);
    expect(run(0)).toEqual({ skips: ["stair-budget"], diags: [] });
  });

  it("reports nothing over the shipped examples under the default ruleset (RM-D73: their stairwells were drawn first)", () => {
    const hits = Object.entries(EXAMPLE_FILES).flatMap(([name, src]) =>
      lint(src, { world: EXAMPLES_WORLD })
        .filter((d) => d.code === CODE)
        .map(() => name),
    );
    expect(Object.keys(EXAMPLE_FILES).length).toBeGreaterThan(40);
    expect(hits).toEqual([]);
  }, 60_000);

  it("has a catalogue entry whose example reports it and whose fixed form does not", () => {
    const e = ERROR_CATALOG[CODE]!;
    expect(e.severity).toBe("warning");
    expect(of(plan(e.example!))).toHaveLength(1);
    expect(of(plan(e.fixed!))).toEqual([]);
  });
});

suite("the side of the riser and the interior of a polygon well (RM9.645)", () => {
  const levels = (src: string) => {
    expect(resolvePlan(src).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    return of(src).map((d) => d.level);
  };

  it.each([false, true])("reads the landing behind riser 8, mirrored %s", (mirror) => {
    const x = mirror ? -1680 : 1000;
    const stop = (dir: string) => `stair id=s dir ${dir} width 1000 {
      flight at (0,1000) size 1000x1680 risers 7
      landing at (0,0) size 1000x1000
      flight at (${x},0) size 1680x1000 risers 7
    }`;
    const read = (hole: string, height = 1500) =>
      levels(`plan "Split" {
  level -2 height ${height} { ${stop("up")} }
  level -1 height ${2800 - height} {
    room at (-2000,-2000) size 8000x8000
    void at ${hole}
  }
  level 0 { ${stop("down")} }
}`);
    // 1500 lies between risers 7 and 8. The line at x = 999 (mirrored, 1) is on the landing.
    expect(read(`(${x},0) size 1680x1000`)).toEqual([-1]);
    expect(read("(0,0) size 1000x1000")).toEqual([]);
    expect(read(`(${Math.min(x, 0)},0) size 2680x1000`)).toEqual([]);
    // Riser 1 of the first flight has no landing behind it. Probe 1 mm inside the foot.
    expect(read("(0,2678) size 1000x2", 100)).toEqual([]);
    expect(read("(0,2680) size 1000x2", 100)).toEqual([-1]);
  });

  it.each([false, true])("pairs only cells of one well on both floors, transposed %s", (swap) => {
    const point = (x: number, y: number) => (swap ? `(${y},${x})` : `(${x},${y})`);
    const size = (w: number, h: number) => (swap ? `${h}x${w}` : `${w}x${h}`);
    const rect = (x: number, y: number, w: number, h: number) => `at ${point(x, y)} size ${size(w, h)}`;
    const read = (hole: string, middle: boolean, y = 1000) => {
      const run = `stair id=s ${rect(1000, y, 1000, 2800)} dir`;
      const floor = `room at (0,0) size 6000x6000 label ""
    ${hole}`;
      return levels(`plan "Well" {
  level -1 height 1400 { ${run} up }
  ${middle ? `level 0 height 1400 { ${floor} }` : ""}
  level 1 {
    ${run} down
    ${middle ? "" : floor}
  }
}`);
    };
    for (const middle of [false, true]) {
      // Ten treads: riser 6 is 1400 mm from the foot. Both probes run 1 mm before a riser.
      const line = middle ? 2401 : 1001;
      const cut = (y: number, side = 2000) =>
        `void polygon (1000,1000) ${point(side, 1000)} ${point(side, y)} ${point(3000, y)} ${point(3000, 3800)} ${point(1000, 3800)}`;
      const hit = [middle ? 0 : 1];
      expect(read(cut(line), middle)).toEqual([]);
      expect(read(cut(line + 1), middle)).toEqual([]);
      // At arrival -3000 + 4001.1 is just under 1001.1, yet these two cells
      // belong to the same polygon. A real outside edge still closes the band.
      const seam = cut(line + 0.1)
        .replace("(1000,1000)", point(1000, -3000))
        .replace(point(2000, 1000), point(2000, -3000));
      expect(read(seam, middle, 1000.1)).toEqual([]);
      expect(read(`void ${rect(1000, line + 0.1 - 1e-7, 1000, 1000)}`, middle, 1000.1)).toEqual(hit);
      expect(read(`void ${rect(1000, line + 0.1 - 0.001, 1000, 1000)}`, middle, 1000.1)).toEqual([]);
      // The last 2 mm have a cell on one side only. A true outside edge is closed too.
      expect(read(cut(line, 1998), middle)).toEqual(hit);
      // A 2 mm notch right in the middle reaches beyond the line.
      const gap = `${point(1499, 1000)} ${point(1499, line + 1)} ${point(1501, line + 1)} ${point(1501, 1000)}`;
      expect(read(cut(line).replace("(1000,1000)", `(1000,1000) ${gap}`), middle)).toEqual(hit);
      expect(read(`void ${rect(1000, line, 1000, 1000)}`, middle)).toEqual(hit);
      const touching = `void ${rect(1000, line - 500, 1000, 500)}\n    void ${rect(1000, line, 1000, 500)}`;
      expect(read(touching, middle)).toEqual(hit);
    }
  });
});
