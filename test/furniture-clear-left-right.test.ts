/**
 * One clear side of a piece (ADR 0029 §4, #2731): `clear left|right <mm> [allow <kind> [within <mm>]]…`.
 *
 * - **Whose left.** The piece's own, at every turn, `mirror` and `place` frame.
 * - **One side only.** The other side is not read, and each side keeps its own depth and `allow`.
 * - **`sides` states both**, so it is refused beside either of them.
 * - **Every reader** of a clear zone takes the two words: lint, `describe()`, Plan JSON, `fmt`, `impact`.
 */

import { describe as suite, expect, it } from "vitest";
import { copyFurnitureRows, furnitureSummaries } from "../src/describe/furniture.js";
import {
  compile,
  describe as describePlan,
  format,
  lint,
  planJsonToArch,
  planToJson,
  resolvePlan,
} from "../src/index.js";

const room = (body: string): string => `plan "Bedroom" {
  units mm
  wall id=w exterior thickness 300 { (0,0) (6000,0) (6000,5000) (0,5000) close }
  room id=r at (0,0) size 6000x5000 label "Bedroom"
  door at (5000,5000) width 900 wall w hinge left swing in
${body}
}
`;
/** A single bed in the top left corner of the room: its left is against the wall. */
const bed = (clear: string): string => `  furniture id=b bed at (150,150) size 900x1900 in r ${clear}`;
const piece = (id: string, kind: string, x: number, y: number, w = 400, h = 400): string =>
  `  furniture id=${id} ${kind} at (${x},${y}) size ${w}x${h} in r`;
const TABLE = piece("t", "bedside_table", 1050, 150);
const WARDROBE = piece("robe", "wardrobe", 1450, 900, 600, 600);

const diagnostics = (src: string) => compile(src, { noCache: true }).diagnostics;
const errors = (src: string) => diagnostics(src).filter((d) => d.severity === "error");
const sideWarnings = (src: string) => lint(src).filter((d) => d.code === "W_FURN_CLEAR_SIDES");
type Facts = Record<string, { declared: number; measured: number; allowed?: string[] }>;
function facts(src: string, id = "b"): Facts {
  expect(errors(src)).toEqual([]);
  return describePlan(src)!.furniture.find((f) => f.id === id)!.clear as never;
}

suite("one clear side", () => {
  it("reports the two unmeasured sides separately, including the copy for the lowest storey", () => {
    const src = `plan "P" {
      for i in 0..150 {
        furniture bed at (i*3000,0) size 900x1900 clear left 620 clear right 750
      }
    }`;
    const { ir, diagnostics } = resolvePlan(src);
    expect(diagnostics).toEqual([]);
    const pieces = ir!.elements.filter((e) => e.kind === "furniture");
    const rows = furnitureSummaries(pieces, [], [], [], { left: 0 });
    expect(rows[0]!.clear).toEqual({
      left: { declared: 620, measured: 620 },
      right: { declared: 750, measured: 750 },
    });
    const omitted = {
      left_omitted: { declared: 620, reason: "plan-budget" },
      right_omitted: { declared: 750, reason: "plan-budget" },
    };
    expect(rows.at(-1)!.clear).toEqual(omitted);
    expect(copyFurnitureRows(rows).at(-1)!.clear).toEqual(omitted);
  });

  it.each([
    ["clear right 750", "furniture chair at (1649.7,100) size 400x400", 1, 0, 1],
    ["clear sides 750.2", "furniture chair at (1599.9,1500) size 400x400 rotate 90", 1, 0, 52, 51],
    ["clear left 30in", "furniture chair at (-1111.7,900) size 400x400", -1, 0, 51],
    ["rotate 90 mirror clear left 30in", "column at (160.5,2650.9) size 200x200", 0, 1, 12],
    ["clear right 750", "wall partition thickness 100 { (1650,0) (2650,1000) }", 1, 0, 36],
    ["clear right 750", "furniture chair at (1600,100) size 400x400", 1, 0, 50],
  ] as const)("one move clears %s beside %s", (clause, obstacle, dx, dy, expected, minimum: number = expected) => {
    const move = (by: number) => {
      const src = `plan "P" { units mm
        furniture id=b bed at (${-dx * by},${-dy * by}) size 900x1900 ${clause}
        ${obstacle}
      }`;
      expect(errors(src)).toEqual([]);
      return sideWarnings(src);
    };
    const [warning] = move(0);
    expect(warning!.message).toContain(`(${expected} mm short)`);
    const by = Number(/ (\d+) mm (?:apart|further)/.exec(warning!.hints![0]!)![1]);
    expect(by).toBe(expected);
    expect(move(minimum - 1)).toHaveLength(1);
    if (minimum !== by) expect(move(minimum)).toEqual([]);
    expect(move(by)).toEqual([]);
  });

  it.each([
    ["right", 750, 0, 1599.7, 100, 750, 699, 51],
    ["right", 750, 0.1, 1600.1, 100, 750, 700, 50],
    ["sides", 750.2, 0, 1599.9, 1500, 751, 699, 52],
    ["front", 500, 0, 100, 2399.7, 500, 499, 1],
  ] as const)("keeps the three measurements consistent for %s %s at x=%s", (zone, depth, x, cx, cy, need, have, by) => {
    const move = (distance: number) => {
      const src = `plan "P" { units mm
        furniture id=b bed at (${x},0) size 900x1900 clear ${zone} ${depth}
        furniture id=c chair at (${zone === "front" ? cx : cx + distance},${zone === "front" ? cy + distance : cy}) size 400x400
      }`;
      expect(errors(src)).toEqual([]);
      return lint(src).filter((d) => d.code === (zone === "front" ? "W_FURN_CLEAR_FRONT" : "W_FURN_CLEAR_SIDES"));
    };
    const [warning] = move(0);
    expect(warning!.message).toContain(`needs ${need} mm clear`);
    expect(warning!.message).toContain(`leaves ${have} mm (${need - have} mm short)`);
    const distance = Number(/ (\d+) mm apart/.exec(warning!.hints![0]!)![1]);
    expect(distance).toBe(by);
    expect(move(distance)).toEqual([]);
  });

  it.each([
    [50, 720, 20, 50],
    [50, 750, 50, 50],
    [12.5, 710, 10, 12.5],
  ])("distinguishes the shortfall from a move on grid %s for clear right %s", (grid, depth, short, by) => {
    const move = (distance: number) => {
      const src = `plan "P" { units mm
        grid ${grid}
        furniture id=b bed at (0,0) size 900x1900 clear right ${depth}
        furniture id=c chair at (${1600 + distance},100) size 400x400
      }`;
      expect(errors(src)).toEqual([]);
      return sideWarnings(src);
    };
    const [warning] = move(0);
    expect(warning!.message).toContain(`leaves 700 mm (${short} mm short)`);
    const distance = Number(/ ([\d.]+) mm apart/.exec(warning!.hints![0]!)![1]);
    expect(distance).toBe(by);
    if (grid === 50 && short === 20) expect(move(short)).toHaveLength(1);
    expect(move(distance)).toEqual([]);
  });

  it("a bed against a wall is asked for its open side only", () => {
    expect(sideWarnings(room(bed("clear sides 750")))).toHaveLength(1);
    expect(sideWarnings(room(bed("clear right 750")))).toEqual([]);
    expect(facts(room(bed("clear right 750")))).toEqual({ right: { declared: 750, measured: 750 } });
    expect(facts(room(bed("clear left 750")))).toEqual({ left: { declared: 750, measured: 0 } });
  });

  it("names the side in the message and the clause in the hint", () => {
    const [d, ...rest] = sideWarnings(room(`${bed("clear right 750")}\n${WARDROBE}`));
    expect(rest).toEqual([]);
    expect(d!.message).toContain("needs 750 mm clear on its right, but the");
    expect(d!.message).toContain("leaves 400 mm (350 mm short)");
    expect(d!.hints).toHaveLength(1);
    expect(d!.hints![0]).toContain('lower `clear right` on "b"');
    expect(sideWarnings(room(bed("clear left 750")))[0]!.message).toContain("clear on its left");
  });

  it.each([
    ["rotate 90 clear left 500", "top"],
    ["rotate 180 clear left 500", "right"],
    ["rotate 270 clear left 500", "bottom"],
    ["mirror clear left 500", "right"],
    ["rotate 90 mirror clear right 500", "top"],
    ["rotate 180 mirror clear left 500", undefined],
  ])("on a turned or mirrored piece says which edge of the page it is: %s", (clauses, edge) => {
    // A piece hemmed in on all four sides, so any side is short.
    const at = [
      [2000, 1500, 1000, 400],
      [2000, 3000, 1000, 400],
      [1500, 2000, 400, 900],
      [3100, 2000, 400, 900],
    ].map(([x, y, w, h], i) => piece(`o${i}`, "chest", x!, y!, w, h));
    const src = room(
      `  furniture id=b bed at (2000,2000) size 1000x900 ${clauses.replace(/ clear.*/, "")} ${/clear.*/.exec(clauses)![0]} in r\n${at.join("\n")}`,
    );
    const [d] = sideWarnings(src);
    const side = /clear (\w+)/.exec(clauses)![1];
    const note = d!.hints!.filter((h) => h.includes("on the page"));
    expect(note).toEqual(edge ? [`The ${side} of "b" is its ${edge} edge on the page.`] : []);
  });

  it("each side keeps its own depth and its own `allow`", () => {
    const src = room(
      `  furniture id=b bed at (2000,150) size 900x1900 in r clear left 750 allow bedside_table clear right 500
${piece("t1", "bedside_table", 1600, 150)}
${piece("t2", "bedside_table", 2900, 150)}`,
    );
    expect(facts(src)).toEqual({
      left: { declared: 750, measured: 750, allowed: ["t1"] },
      right: { declared: 500, measured: 0 },
    });
    expect(sideWarnings(src).map((d) => d.message)).toEqual([expect.stringContaining("on its right")]);
  });

  it("`allow … within` works on one side as on both", () => {
    const at = (within: number) => room(`${bed(`clear right 750 allow bedside_table within ${within}`)}\n${TABLE}`);
    expect(facts(at(400))).toEqual({ right: { declared: 750, measured: 750, allowed: ["t"] } });
    expect(sideWarnings(at(400))).toEqual([]);
    const [d] = sideWarnings(at(399));
    expect(d!.message).toContain("this one reaches past `within 399`");
    expect(d!.hints!.join("\n")).toContain("`allow bedside_table within 400`");
  });

  it("stands beside `clear front`, and both sides together measure what `sides` does", () => {
    const with_ = (clear: string) => facts(room(`${bed(clear)}\n${WARDROBE}`));
    expect(with_("clear front 600 clear right 750")).toEqual({
      front: { declared: 600, measured: 600 },
      right: { declared: 750, measured: 400 },
    });
    const { left, right } = with_("clear left 750 clear right 750");
    expect(Math.min(left!.measured, right!.measured)).toBe(with_("clear sides 750").sides!.measured);
  });

  it("a door's swing in the clear side counts", () => {
    const src = (side: string) =>
      room(`  furniture id=b bed at (3500,2950) size 900x1900 rotate 180 in r clear ${side} 750`);
    // The bed's back is to the bottom wall, so its own left is on the page's right, where the door swings.
    expect(facts(src("left")).left!.measured).toBeLessThan(750);
    expect(facts(src("right")).right!.measured).toBe(750);
  });
});

suite("left is the piece's own", () => {
  it("in 96 arrangements a chair off one side is found there, and the other side is clear", () => {
    /** The page edge that is `left` at each turn; `mirror` swaps the pair. */
    const LEFT: Record<number, string> = { 0: "left", 90: "top", 180: "right", 270: "bottom" };
    const OTHER: Record<string, string> = { left: "right", right: "left", top: "bottom", bottom: "top" };
    let seen = 0;
    for (const rotate of [0, 90, 180, 270])
      for (const own of ["", " mirror"])
        for (const turn of [0, 90, 180, 270])
          for (const flip of ["", " mirror x", " mirror y"]) {
            const [w, h] = rotate % 180 ? [2000, 900] : [900, 2000];
            const left = own ? OTHER[LEFT[rotate]!]! : LEFT[rotate]!;
            const chair: Record<string, [number, number]> = {
              left: [3000 - 700, 3200],
              right: [3000 + w + 300, 3200],
              top: [3200, 3000 - 700],
              bottom: [3200, 3000 + h + 300],
            };
            const src = (edge: string): string => `plan "T" {
  units mm
  component c() {
    furniture id=b bed at (3000,3000) size ${w}x${h} rotate ${rotate}${own} clear left 500 clear right 500
    furniture id=c chair at (${chair[edge]!.join(",")}) size 400x400
  }
  place c() as p at (20000,20000)${turn ? ` rotate ${turn}` : ""}${flip}
}
`;
            const [near, free] = [
              { declared: 500, measured: 300 },
              { declared: 500, measured: 500 },
            ];
            expect(facts(src(left), "p.b")).toEqual({ left: near, right: free });
            expect(facts(src(OTHER[left]!), "p.b")).toEqual({ left: free, right: near });
            seen++;
          }
    expect(seen).toBe(96);
  });

  it("follows the turn that `against` and `facing` give", () => {
    // Backed onto the right wall, the bed is at `rotate 90`: its left is the top of the page.
    const src = (bedLine: string) => room(`${bedLine}\n${piece("c", "chair", 4500, 1100)}`);
    const lines = [
      "  furniture id=b bed against r.right offset 2300 size 900x1900 clear left 750 clear right 750",
      "  furniture id=b bed at (3950,1850) size 1900x900 in r facing s clear left 750 clear right 750\n  furniture id=s stool at (400,2100) size 400x400 in r",
    ];
    for (const line of lines) {
      const { left, right } = facts(src(line));
      expect(left!.measured).toBeLessThan(750);
      expect(right!.measured).toBe(750);
    }
  });
});

suite("what is refused", () => {
  it.each(["clear sides 750 clear left 600", "clear left 600 clear sides 750"])(
    "`sides` beside a side: %s",
    (clear) => {
      const src = room(bed(clear));
      const [d, ...rest] = errors(src);
      expect(rest).toEqual([]);
      expect(d).toMatchObject({ code: "E_FURN_CLEAR" });
      expect(d!.message).toContain("`clear sides` and `clear left`");
      // The clause written second is the one marked.
      expect(src.slice(d!.span!.start, d!.span!.end)).toBe(/clear \w+ \d+$/.exec(clear)![0]);
    },
  );

  it("`sides` beside both sides is one error", () => {
    expect(errors(room(bed("clear left 600 clear right 600 clear sides 750")))).toHaveLength(1);
  });

  it.each([
    ["clear left 600 clear left 700", "twice"],
    ["clear right 0", "`clear right` needs a positive depth"],
    ["clear left 600 allow door", "allow door"],
    ["clear left 600 allow chair within 0", "positive distance"],
    ["clear left 600 allow chair allow chair", "`clear left`"],
  ])("%s", (clear, says) => {
    const [d] = errors(room(bed(clear)));
    expect(d!.code).toBe("E_FURN_CLEAR");
    expect(d!.message).toContain(says);
  });

  it("another word after `clear` lists all four", () => {
    const [d] = errors(room(bed("clear back 600")));
    expect(d!.code).toBe("E_PARSE");
    for (const w of ["front", "sides", "left", "right"]) expect(d!.message).toContain(`\`${w}\``);
  });
});

suite("the other readers", () => {
  const src = room(
    `${bed("clear right 500 allow chair clear left 750 allow bedside_table within 600 clear front 700")}\n${TABLE}`,
  );

  it("`fmt` writes them in one order, and settles", () => {
    const once = format(src);
    expect(once).toContain(
      "clear front 700 clear left 750 allow bedside_table within 600 clear right 500 allow chair in r",
    );
    expect(format(once)).toBe(once);
    expect(facts(once)).toEqual(facts(src));
  });

  it("the drawing is the one without the clause", () => {
    expect(compile(src, { noCache: true }).svg).toBe(
      compile(src.replace(/in r clear [^\n]*/, "in r"), { noCache: true }).svg,
    );
  });

  it("Plan JSON round-trips", () => {
    const { json } = planToJson(src);
    expect(json!.furniture[0]).toMatchObject({
      clear_front: 700,
      clear_left: 750,
      clear_right: 500,
      clear_allow: { left: [{ kind: "bedside_table", within: 600 }], right: [{ kind: "chair" }] },
    });
    const back = planJsonToArch(json);
    expect(back.diagnostics).toEqual([]);
    expect(planToJson(back.source!).json).toEqual(json);
  });

  it("Plan JSON keeps the side through a turned and mirrored instance", () => {
    for (const kind of ["bed", "sofa_l"])
      for (const rotate of [0, 90])
        for (const own of ["", " mirror"])
          for (const turn of ["", " rotate 90", " rotate 180"])
            for (const flip of ["", " mirror x", " mirror y"]) {
              const placed = `plan "T" {
  units mm
  component c() {
    furniture id=b ${kind} at (3000,3000) size 2000x2000 rotate ${rotate}${own} clear left 500 clear right 700
    furniture id=c chair at (2300,3800) size 400x400
    furniture id=d chair at (3800,2300) size 400x400
  }
  place c() as p at (20000,20000)${turn}${flip}
}
`;
              const back = planJsonToArch(planToJson(placed).json);
              expect(back.diagnostics).toEqual([]);
              const clears = (text: string) => describePlan(text)!.furniture.map((f) => f.clear);
              expect(clears(back.source!)).toEqual(clears(placed));
              const { left, right } = clears(placed)[0]!;
              expect([left!.measured, right!.measured].filter((v) => v === 300)).toHaveLength(1);
            }
  });

  it.each([
    [{ clear_left: 0 }, "clear_left"],
    [{ clear_sides: 750, clear_left: 750 }, "clear_left"],
    [{ clear_sides: 750, clear_right: 750 }, "clear_right"],
    [{ clear_allow: { right: [{ kind: "chair" }] } }, "clear_allow/right"],
    [{ clear_left: 750, clear_allow: { left: [{ kind: "chair", within: 0 }] } }, "clear_allow/left/0/within"],
  ])("Plan JSON refuses %j", (fields, path) => {
    const { json } = planToJson(room(bed("")));
    Object.assign(json!.furniture[0]!, fields);
    const { diagnostics } = planJsonToArch(json);
    expect(diagnostics.map((d) => d.code)).toContain("E_JSON_SCHEMA");
    expect(diagnostics.some((d) => d.message.includes(`/furniture/0/${path}:`))).toBe(true);
  });
});
