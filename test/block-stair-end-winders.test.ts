/**
 * A block stair that ends on winders (card ST.4, ruling RM-D38, issue #532): `landing … winders <n>
 * turn left|right` as the last piece. The edge a person steps off by is the last winder's back edge.
 *
 * Expectations come from plain numbers. The hand plan: one flight 2800 mm long and a 1000 × 1000
 * landing of four winders. The drawing gives the flight round(2800 / 280) = 10 treads and 11 risers; the
 * landing has 3 lines inside it and the riser off its back edge: 15 risers. The fixture is the measured
 * house of issue #532 without its stand-in flight (`test/stair-end-fixtures/haus_winders_end.arch`).
 */

import { resolvePlan } from "../src/resolve-full.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, describe as describePlan, type Diagnostic, format, lint } from "../src/index.js";
import type { RStair } from "../src/ir.js";
import { geometryChange } from "../src/impact-geometry.js";
import { rename } from "../src/lsp.js";
import { flightEnd, isBlockStair, verticalsOf } from "../src/vertical.js";
import { entryEdges } from "../src/vertical-entry.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

type Side = "top" | "bottom" | "left" | "right";
type Turn = "left" | "right";
type Box = { x: number; y: number; w: number; h: number };
const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/** What a person climbing sees: `heading` is the side walked towards, and each turn's own side of it. */
const LEFT_OF: Record<Side, Side> = { top: "left", left: "bottom", bottom: "right", right: "top" };
const exitOf = (heading: Side, turn: Turn): Side => (turn === "left" ? LEFT_OF[heading] : OPPOSITE[LEFT_OF[heading]]);

/** A flight `run` long climbing towards `heading` into a 1000 × 1000 landing at (3000, 3000). */
function pieces(heading: Side, run = 2000): { flight: Box; landing: Box } {
  const landing = { x: 3000, y: 3000, w: 1000, h: 1000 };
  const flight = {
    top: { x: 3000, y: 4000, w: 1000, h: run },
    bottom: { x: 3000, y: 3000 - run, w: 1000, h: run },
    left: { x: 4000, y: 3000, w: run, h: 1000 },
    right: { x: 3000 - run, y: 3000, w: run, h: 1000 },
  }[heading];
  return { flight, landing };
}
const at = (b: Box): string => `at (${b.x},${b.y}) size ${b.w}x${b.h}`;
const stair = (heading: Side, clause: string, dir = "up", run = 2000): string => {
  const { flight, landing } = pieces(heading, run);
  return `stair id=s dir ${dir} width 1000 {\n      flight ${at(flight)}\n      landing ${at(landing)}${clause}\n    }`;
};
const plan = (body: string, head = ""): string =>
  `plan "End" {\n  units mm\n${head}  room id=r at (0,0) size 7000x7000 label "Hall" uses hall\n    ${body}\n}\n`;

const errors = (src: string): Diagnostic[] =>
  compile(src, { noCache: true }).diagnostics.filter((d) => d.severity === "error");
const stairOf = (src: string): RStair => {
  const v = verticalsOf(resolvePlan(src).ir!).find((e) => e.kind === "stair") as RStair;
  expect(v).toBeDefined();
  return v;
};
const facts = (src: string) => describePlan(src).verticals![0]!;
const lines = (src: string) =>
  compile(src, { noCache: true }).scene!.nodes.filter((n) => n.layerName === "A-FLOR-STRS");

/** The middle of side `e` of `b`. */
const mid = (b: Box, e: Side) => ({
  x: e === "left" ? b.x : e === "right" ? b.x + b.w : b.x + b.w / 2,
  y: e === "top" ? b.y : e === "bottom" ? b.y + b.h : b.y + b.h / 2,
});

const HEADINGS: Side[] = ["top", "bottom", "left", "right"];
const CASES = HEADINGS.flatMap((h) => (["left", "right"] as const).map((t) => [h, t] as const));

describe("the back edge of the last winder", () => {
  it.each(CASES)("climbing towards the %s and turning %s", (heading, turn) => {
    const exit = exitOf(heading, turn);
    for (const dir of ["up", "down"]) {
      const src = plan(stair(heading, ` winders 4 turn ${turn}`, dir));
      expect(errors(src)).toEqual([]);
      const v = stairOf(src);
      expect(v.landings!.at(-1)!.exit).toBe(exit);
      // Boarded across the foot going up and across the back edge of the last winder going down.
      expect(entryEdges(v)).toEqual([dir === "up" ? OPPOSITE[heading] : exit]);
      if (!isBlockStair(v)) throw new Error("not a block");
      const head = flightEnd(v, true);
      expect(head.edge).toBe(exit);
      expect({ ...head.flight.at, ...head.flight.size }).toEqual(pieces(heading).landing);
      const f = facts(src);
      expect(f.landings![0]).toMatchObject({ turn, winders: 4, exit });
      expect(f.turn).toBe(turn);
    }
  });

  it.each(CASES)("is the edge a flight after the winders would start on: %s, %s", (heading, turn) => {
    const exit = exitOf(heading, turn);
    const next = {
      top: { x: 3000, y: 2000, w: 1000, h: 1000 },
      bottom: { x: 3000, y: 4000, w: 1000, h: 1000 },
      left: { x: 2000, y: 3000, w: 1000, h: 1000 },
      right: { x: 4000, y: 3000, w: 1000, h: 1000 },
    }[exit];
    const src = plan(stair(heading, " winders 4").replace(/\n {4}\}$/, `\n      flight ${at(next)}\n    }`));
    expect(errors(src)).toEqual([]);
    expect(facts(src).landings![0]!.turn).toBe(turn);
    expect(stairOf(src).flights![1]!.tail).toBe(OPPOSITE[exit]);
    expect(facts(src).landings![0]).not.toHaveProperty("exit");
  });

  it.each([
    ["mirror x", "left", "left"],
    ["mirror y", "left", "right"],
    ["rotate 90", "right", "bottom"],
    ["rotate 180", "right", "left"],
    ["rotate 270", "right", "top"],
  ] as const)(
    "a stair written `turn right`, placed %s: it is drawn turning %s, off the %s side",
    (frame, turn, exit) => {
      // Written climbing north and leaving by the right side.
      for (const dir of ["up", "down"]) {
        const src = `plan "P" {\n  units mm\n  component c() {\n    ${stair("top", " winders 4 turn right", dir)}\n  }\n  place c() as a at (0,0) ${frame}\n}\n`;
        expect(errors(src)).toEqual([]);
        expect(facts(src).landings![0]).toMatchObject({ turn, exit });
      }
    },
  );

  it("the symmetry fact reads the way off: a stair and its mirrored copy match, turned otherwise they do not", () => {
    const pair = (turn: Turn): string => `plan "S" {
  units mm
  component c() {
    stair id=s dir up width 1000 {
      flight at (0,1000) size 1000x2000
      landing at (0,0) size 1000x1000 winders 4 turn right
    }
  }
  component m() {
    stair id=s dir up width 1000 {
      flight at (0,1000) size 1000x2000
      landing at (0,0) size 1000x1000 winders 4 turn ${turn}
    }
  }
  place c() as a at (0,0)
  place m() as b at (6000,0) mirror x
}
`;
    const full = (src: string) => {
      expect(errors(src)).toEqual([]);
      return describePlan(src, { facts: ["symmetry"] }).symmetry!.layers.full!.group;
    };
    // Written alike, the mirrored copy turns the other way, as a mirror image does.
    expect(full(pair("right"))).toBe("D1");
    expect(full(pair("left"))).toBe("C1");
  });
});

describe("the drawing", () => {
  it.each(CASES)("one walking line, its arc and arrowhead at the back edge: %s, %s", (heading, turn) => {
    const exit = exitOf(heading, turn);
    const off = mid(pieces(heading).landing, exit);
    const near = (p: { x: number; y: number }) => Math.hypot(p.x - off.x, p.y - off.y) < 1e-6;
    for (const dir of ["up", "down"]) {
      const nodes = lines(plan(stair(heading, ` winders 4 turn ${turn}`, dir)));
      const arcs = nodes.flatMap((n) => (n.prim.t === "arc" ? [n.prim] : []));
      expect(arcs).toHaveLength(1);
      expect(arcs[0]!.r).toBe(500);
      const barbs = nodes.filter((n) => n.prim.t === "line" && near(n.prim.a));
      if (dir === "up") {
        expect(near(arcs[0]!.end)).toBe(true);
        expect(barbs).toHaveLength(2);
      } else {
        // It comes in past the word, on the same arc, and runs into the flight's head.
        expect(near(arcs[0]!.start)).toBe(false);
        for (const p of [arcs[0]!.start, arcs[0]!.end])
          expect(Math.hypot(p.x - arcs[0]!.center.x, p.y - arcs[0]!.center.y)).toBeCloseTo(500, 6);
        expect(arcs[0]!.end).toEqual(mid(pieces(heading).landing, OPPOSITE[heading]));
      }
    }
  });

  /** The walking line of `src`, its strokes end to end from the boarded edge: `[start, end]`, with an arc's sense. */
  const walkOf = (src: string): { from: string; to: string; arc?: number }[] =>
    lines(src)
      .filter((n) => n.prim.t === "arc" || (n.prim.t === "line" && n.paint.stroke !== undefined))
      .flatMap((n) => {
        const key = (p: { x: number; y: number }) => `${p.x},${p.y}`;
        if (n.prim.t === "arc") return [{ from: key(n.prim.start), to: key(n.prim.end), arc: n.prim.sweep }];
        return n.prim.t === "line" ? [{ from: key(n.prim.a), to: key(n.prim.b) }] : [];
      });
  const QUARTER = (dir: string) =>
    plan(
      `stair id=s dir ${dir} width 1000 {\n flight at (3000,4000) size 1000x2000\n landing at (3000,3000) size 1000x1000\n flight at (4000,3000) size 1000x1000\n landing at (5000,3000) size 1000x1000 winders 3 turn right\n }`,
    );
  const DOG_LEG = (dir: string) =>
    plan(
      `stair id=s dir ${dir} width 1000 {\n flight at (3000,4000) size 1000x2000\n landing at (3000,2800) size 2000x1200\n flight at (4000,4000) size 1000x1000\n landing at (4000,5000) size 1000x1000 winders 3 turn left\n }`,
    );
  // The level landing's way, worked by hand: through its middle at right angles, never an arc.
  it.each([
    ["a quarter turn", QUARTER, ["3500,4000", "3500,3500", "4000,3500"]],
    ["a dog-leg", DOG_LEG, ["3500,4000", "3500,3400", "4500,3400", "4500,4000"]],
  ] as const)("%s in the middle: down is the way up reversed", (_, src, way) => {
    const legs = way.slice(1).map((to, i) => ({ from: way[i]!, to }));
    const [up, down] = [walkOf(src("up")), walkOf(src("down"))];
    for (const l of legs) {
      expect(up).toContainEqual(l);
      expect(down).toContainEqual({ from: l.to, to: l.from });
    }
    // One arc each: the winders' at the end, in opposite senses.
    const arcs = [up, down].map((w) => w.filter((l) => l.arc !== undefined));
    expect(arcs.map((a) => a.length)).toEqual([1, 1]);
    expect(arcs[0]![0]!.from).toBe(arcs[1]![0]!.to);
    expect(arcs[0]![0]!.arc).toBe(1 - arcs[1]![0]!.arc!);
  });

  it("the winder lines are the ones a following flight gives", () => {
    const fan = (src: string) =>
      lines(src).flatMap((n) => {
        if (n.prim.t !== "line") return [];
        const { a, b } = n.prim;
        // From the inner corner of a stair climbing north and turning right: (4000, 4000).
        return a.x === 4000 && a.y === 4000 && b.x !== a.x && b.y !== a.y ? [[b.x, b.y]] : [];
      });
    const ended = fan(plan(stair("top", " winders 4 turn right")));
    expect(ended).toHaveLength(3);
    expect(
      fan(plan(stair("top", " winders 4").replace(/\n {4}\}$/, "\n      flight at (4000,3000) size 1000x1000\n    }"))),
    ).toEqual(ended);
  });
});

describe("what is refused, and how to write it", () => {
  const refused = (src: string): string => {
    const e = errors(src);
    expect(e.map((d) => d.code)).toEqual(["E_STAIR_PIECES"]);
    return e[0]!.message;
  };
  it("a last winder landing without `turn`: both spellings", () => {
    const m = refused(plan(stair("top", " winders 4")));
    expect(m).toContain("`winders <n> turn left`");
    expect(m).toContain("`winders <n> turn right`");
  });
  it("`turn` on a landing a flight follows", () => {
    const src = plan(
      stair("top", " winders 4 turn right").replace(/\n {4}\}$/, "\n      flight at (4000,3000) size 1000x1000\n    }"),
    );
    expect(refused(src)).toContain("Write `winders <n>` alone");
    expect(errors(src.replace(" turn right", ""))).toEqual([]);
  });
  it("`turn` without `winders`", () => {
    expect(refused(plan(stair("top", " turn left")))).toContain("`winders <n> turn left`");
  });
  it("a last level landing and a first landing, as before", () => {
    expect(refused(plan(stair("top", "")))).toContain("must end on a flight, not a landing");
    const first =
      "stair id=s dir up width 1000 {\n      landing at (3000,3000) size 1000x1000 winders 4\n      flight at (4000,3000) size 1000x1000\n    }";
    expect(refused(plan(first))).toContain("piece 1 is a landing");
  });
  it("a flight alone", () => {
    refused(plan("stair id=s dir up width 1000 {\n      flight at (3000,4000) size 1000x2000\n    }"));
  });
  it("a landing that is not the width square", () => {
    refused(
      plan(
        stair("top", " winders 4 turn left")
          .replace("size 1000x1000", "size 1000x1100")
          .replace("3000,3000", "3000,2900"),
      ),
    );
  });
});

describe("`turn` stays a name", () => {
  it.each([
    ["the count of the winders", " winders turn turn left"],
    ["inside the count", " winders turn + 1 turn left"],
  ])("%s", (_, clause) => {
    const src = plan(stair("top", clause), "  let turn = 4\n");
    expect(errors(src)).toEqual([]);
    expect(facts(src).landings![0]).toMatchObject({ turn: "left", exit: "left" });
  });
  it("a slip of it is offered nowhere outside a stair block", () => {
    const e = errors(plan("room id=q at (0,0) size 3000x3000 turnn 2"));
    expect(e.length).toBeGreaterThan(0);
    expect(JSON.stringify(e)).not.toContain("`turn`");
    expect(e.flatMap((d) => d.fixes ?? [])).toEqual([]);
  });
  it("the clause may start a line, and its side another (RM9.1111)", () => {
    const one = plan(stair("top", " winders 4 turn left"));
    for (const clause of [" winders 4\n      turn left", " winders 4\n      turn\n      left"]) {
      const wrapped = plan(stair("top", clause));
      expect(errors(wrapped)).toEqual([]);
      expect(facts(wrapped)).toEqual(facts(one));
    }
    // Where the line holds neither a piece nor the clause, the words that fit list all of them.
    const [e] = errors(plan(stair("top", " winders 4\n      turnn left")));
    expect(e!.code).toBe("E_PARSE");
    expect(e!.expected).toEqual(expect.arrayContaining(["flight", "landing", "turn"]));
  });
});

describe("the source tools", () => {
  const src = plan(
    stair("top", "   winders n   turn   right").replace("3000,3000", "q,3000"),
    "  let n = 4\n  let q = 3000\n",
  );
  it("format keeps the clause and is idempotent", () => {
    const out = format(src);
    expect(out).toContain("landing at (q, 3000) size 1000x1000 winders n turn right");
    expect(format(out)).toBe(out);
    expect(facts(out)).toEqual(facts(src));
  });
  it("rename moves a name of the landing and nothing of the clause", () => {
    const out = [...rename(src, src.indexOf("q = 3000"), "west")!]
      .sort((a, b) => b.span.start - a.span.start)
      .reduce((t, e) => t.slice(0, e.span.start) + e.newText + t.slice(e.span.end), src);
    expect(out).toBe(src.replace("let q", "let west").replace("(q,", "(west,"));
  });
  it("the lock's comparison sees a stair that turns the other way on the same pieces", () => {
    const [a, b] = ["left", "right"].map((t) => stairOf(plan(stair("top", ` winders 4 turn ${t}`))));
    expect(geometryChange(a!, b!)).toMatchObject({ change: "changed", detail: "arrival left → right" });
    expect(geometryChange(a!, a!)).toBeUndefined();
  });
});

describe("the readers of the head", () => {
  const shell = (id: string): string =>
    `wall id=w${id} exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }\n    room id=r${id} at (0,0) size 6000x6000 label "Hall" uses hall`;
  const run = (dir: string, turn: Turn): string =>
    `stair id=s dir ${dir} width 1000 {\n      flight at (2000,1100) size 1000x2800\n      landing at (2000,100) size 1000x1000 winders 4 turn ${turn}\n    }`;
  const VOID = "void id=v polygon (2000,100) (3000,100) (3000,3900) (2000,3900)";
  const house = (o: { up?: string; turn?: Turn; above?: Turn; height?: number } = {}): string => `plan "House" {
  units mm
  level 0 "G" height ${o.height ?? 2600} {
    ${shell("0")}
    door id=d at (4500,6000) width 900 wall w0
    ${run("up", o.turn ?? "left")}
  }
  level 1 "U" height 2600 {
    ${shell("1")}
    ${run("down", o.above ?? o.turn ?? "left")}
    ${o.up ?? VOID}
  }
}
`;
  const stairCodes = (src: string): string[] =>
    lint(src)
      .flatMap((d) => d.code ?? [])
      .filter((c) => /STAIR|SHAFT|VOID/.test(c));
  const message = (src: string, code: string): string => lint(src).find((d) => d.code === code)?.message ?? "";

  it("a plain house reports nothing, turning either way", () => {
    expect(stairCodes(house())).toEqual([]);
    expect(stairCodes(house({ turn: "right" }))).toEqual([]);
  });

  it("the landing at the head is measured off the back edge", () => {
    // A left turn leaves by x 2000. A 100 mm partition on x 950 has its face on x 1000: 1000 mm, enough.
    const wall = (x: number) => `${VOID}\n    wall id=p partition thickness 100 { (${x},0) (${x},2500) }`;
    expect(stairCodes(house({ up: wall(950) }))).toEqual([]);
    // One millimetre nearer is one short; the hint's move clears it, as the row above.
    expect(message(house({ up: wall(951) }), "W_STAIR_NO_LANDING")).toContain("stands 999 mm past the top step");
    // The exit is square to the flight, so a shorter flight would not clear it: the hint says to move only.
    const hint = lint(house({ up: wall(951) })).find((d) => d.code === "W_STAIR_NO_LANDING")!.hints![0]!;
    expect(hint).toMatch(/^Move `s` or wall "p" so 1000 mm/);
    // On a right turn that wall stands behind the stair.
    expect(stairCodes(house({ up: wall(951), turn: "right" }))).toEqual([]);
  });

  it("the void is wanted over the winders, where the head is", () => {
    expect(stairCodes(house({ up: "" }))).toEqual(["W_STAIR_NO_VOID"]);
    expect(stairCodes(house({ up: "void id=v at (2000,1100) size 1000x2800" }))).toEqual(["W_STAIR_NO_VOID"]);
    expect(stairCodes(house({ up: "void id=v at (2000,100) size 1000x1000" }))).toEqual([]);
  });

  it("a stop that turns the other way does not stand over the run", () => {
    expect(message(house({ turn: "left", above: "right" }), "W_SHAFT_FOOTPRINT_MISMATCH")).toContain(
      "the winders it ends on turn left there and right here",
    );
  });

  it("the riser and the run are the ones the winders give", () => {
    // 15 risers: 3300 / 15 is 220 mm, the most; a millimetre more is above it.
    expect(stairCodes(house({ height: 3300 }))).toEqual([]);
    expect(message(house({ height: 3301 }), "W_STAIR_RISER_TOO_HIGH")).toContain(
      "on 15 risers (one per tread, one at each flight's head and 4 across its winders, the last onto the floor above)",
    );
    // The hint lengthens the flight at its foot, the one free end; written out, it clears the warning.
    const hint = lint(house({ height: 3301 })).find((d) => d.code === "W_STAIR_RISER_TOO_HIGH")!.hints![0]!;
    expect(hint).toContain("to `flight at (2000,1100) size 1000x2940`");
    const redrawn = house({ height: 3301 }).replaceAll("1000x2800", "1000x2940").replaceAll("3900", "4040");
    expect(stairCodes(redrawn)).toEqual([]);
    // 3600 / 220 is 17 risers, so 16 goings; three fit on the winders' arc (785 / 220): 13 × 220 = 2860.
    expect(message(house({ height: 3600 }), "W_STAIR_TOO_STEEP")).toContain("2860 mm of flights (60 mm short)");
    const longer = house({ height: 3600 }).replaceAll("2800", "2860").replaceAll("3900", "3960");
    expect(stairCodes(longer)).not.toContain("W_STAIR_TOO_STEEP");
  });

  it("the headroom at the head is read along the back edge", () => {
    // A 45° gable whose ridge runs along x at y 3000, eaves 1700 at the outer face, y -100. The floor above
    // is 2600 up, so the roof stands y + 100 + 1700 - 2600 = y - 800 over it. The stair climbs towards the
    // top and turns; its landing lies on y 1100 to 2100, so its back edge has 300 mm at the least and the
    // edge the flight ends on would have 1300.
    const roofed = (turn: Turn): string => `plan "Attic" {
  units mm
  level 0 "G" height 2600 {
    ${shell("0")}
    door id=d at (4500,6000) width 900 wall w0
    ${run("up", turn).replace("2000,1100", "2000,2100").replace("2000,100)", "2000,1100)").replace("2800", "1700")}
    roof overhang 400 wall w0 ridge x pitch 45 eaves 1700
  }
  level 1 "U" height 2400 {
    room id=r1 at (0,900) size 6000x4200 label "Attic" uses storage
    ${run("down", turn).replace("2000,1100", "2000,2100").replace("2000,100)", "2000,1100)").replace("2800", "1700")}
  }
}
`;
    for (const turn of ["left", "right"] as const) {
      const src = roofed(turn);
      expect(errors(src)).toEqual([]);
      const up = describePlan(src, { facts: ["stairs"] }).levels![1]!.stairs![0]!;
      expect(up.under_roof).toMatchObject({ head_at_most_mm: 300, flight_at_most_mm: 300 });
      expect(message(src, "W_STAIR_HEADROOM_LOW")).toContain("at most 300 mm of headroom at its head");
    }
  });
});

describe("the measured house of issue #532", () => {
  const HAUS = readFileSync(join(ROOT, "test/stair-end-fixtures/haus_winders_end.arch"), "utf8");
  /** The source's own workaround: a 560 mm flight after the winders. */
  const STAND_IN = HAUS.replace(" winders 4 turn right", " winders 4\n      flight at (3895, 1140) size 1000x560");
  const fact = (src: string) => describePlan(src, { facts: ["stairs"] }).levels![1]!.stairs![0]!;
  const codes = (src: string): string[] =>
    [...new Set(lint(src).flatMap((d) => d.code ?? []))].filter((c) => /STAIR/.test(c)).sort();

  it("compiles, leaving by the edge of the floor above, y 1140", () => {
    expect(errors(HAUS)).toEqual([]);
    for (const l of describePlan(HAUS).levels!)
      expect(l.verticals![0]!.landings![0]).toMatchObject({ turn: "right", exit: "bottom", winders: 4 });
  });

  it("15 risers, as the house has; the stand-in flight drew two treads that are not there", () => {
    // 2700 / 280 is 10 treads: 11 + 3 + 1. With the stand-in: 11 + 3 + (2 + 1).
    expect(fact(HAUS)).toMatchObject({ treads: 10, risers: 15, riser_mm: 177.333 });
    expect(fact(STAND_IN)).toMatchObject({ treads: 12, risers: 17, riser_mm: 156.471 });
  });

  it("the head has its landing: the partition stands 1220 mm past it, 660 past the stand-in", () => {
    // The partition's centreline is y 2435 and its half-thickness 75: 2360 - 1140, and 2360 - 1700.
    // On the top storey the stair is `dir up` with nothing above it (RM9.568): one component draws all three.
    expect(codes(HAUS)).toEqual(["W_STAIR_DIR_MISMATCH", "W_STAIR_NO_VOID", "W_SWING_OVER_STAIR"].sort());
    expect(codes(STAND_IN)).toEqual(
      ["W_STAIR_DIR_MISMATCH", "W_STAIR_NO_LANDING", "W_STAIR_NO_VOID", "W_SWING_OVER_STAIR"].sort(),
    );
    expect(lint(STAND_IN).find((d) => d.code === "W_STAIR_NO_LANDING")!.message).toContain("stands 660 mm past");
    // The door's 800 mm leaf reaches y 1635: over the floor stepped off onto, and over the stand-in flight.
    const swing = (src: string) => lint(src).find((d) => d.code === "W_SWING_OVER_STAIR")!.message;
    expect(swing(HAUS)).toContain("sweeps the landing at the head of the flight");
    expect(swing(STAND_IN)).toContain("sweeps the flight itself");
  });
});
