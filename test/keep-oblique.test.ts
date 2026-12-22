/**
 * `keep align` and `keep offset` on oblique walls (RM9.426, issue #2059; ADR 0033 §2 as amended
 * 2026-12-23): read on the wall's normal, compared only when exactly parallel on the 0.001 mm
 * lattice, the same from either end and under every D4 frame; nothing else a keep reads moves.
 */

import { describe as suite, expect, it } from "vitest";
import { applyVec, fromSpelling } from "../src/algebra/d4.js";
import { compile, describe, lint } from "../src/index.js";
import { blankKeeps } from "./helpers/keep-harness.js";

type P = readonly [number, number];
const wall = (id: string, a: P, b: P): string =>
  `  wall id=${id} partition thickness 100 { (${a.join(",")}) (${b.join(",")}) }`;
const plan = (...lines: string[]): string => `plan "K" {\n  units mm\n${lines.join("\n")}\n}\n`;
const keepsOf = (src: string) => describe(src).keeps ?? [];
const errorsOf = (src: string) => compile(src).diagnostics.filter((d) => d.severity === "error");
/** The one keep of a plan, which must have been accepted. */
function one(src: string): { holds: boolean; residual_mm: number } {
  expect(errorsOf(src)).toEqual([]);
  const rows = keepsOf(src);
  expect(rows.length).toBe(1);
  return { holds: rows[0]!.holds, residual_mm: rows[0]!.residual_mm };
}
/** Both ways round of one wall. */
const either = (id: string, a: P, b: P): string[] => [wall(id, a, b), wall(id, b, a)];

suite("keep · oblique: the measure", () => {
  // 3-4-5: (0,0)–(3000,4000) has the normal (4,-3)/5, so 5000 along x is 4000 across.
  const a = wall("a", [0, 0], [3000, 4000]);
  const b = wall("b", [5000, 0], [8000, 4000]);

  it("offset: the distance between two parallel walls; + is right of the line", () => {
    expect(one(plan(a, b, "  keep offset b from a 4000"))).toEqual({ holds: true, residual_mm: 0 });
    expect(one(plan(a, b, "  keep offset a from b -4000"))).toEqual({ holds: true, residual_mm: 0 });
    expect(one(plan(a, b, "  keep offset b from a 3900"))).toEqual({ holds: false, residual_mm: 100 });
    expect(one(plan(a, b, "  keep offset b from a 4000.001"))).toEqual({ holds: false, residual_mm: -0.001 });
  });

  it("offset: an irrational distance is rounded once, to 0.001 mm", () => {
    const u = wall("u", [0, 0], [3000, 3000]);
    const v = wall("v", [1000, 0], [4000, 3000]);
    // 1000/√2 = 707.10678…
    expect(one(plan(u, v, "  keep offset v from u 707.107"))).toEqual({ holds: true, residual_mm: 0 });
    expect(one(plan(u, v, "  keep offset v from u 707.106"))).toEqual({ holds: false, residual_mm: 0.001 });
  });

  it("align: walls in line hold whatever their lengths; the largest residual is reported", () => {
    const far = wall("far", [6000, 8000], [7500, 10000]);
    expect(one(plan(a, far, "  keep align a far"))).toEqual({ holds: true, residual_mm: 0 });
    const row = keepsOf(plan(a, far, b, "  keep align a far b"))[0]!;
    expect(row.holds).toBe(false);
    expect(row.residual_mm).toBe(4000);
    expect(row.at).toEqual({ target: "b" });
    expect(row.residuals?.map((r) => r.residual_mm)).toEqual([0, 4000]);
  });

  it("one segment of a longer wall", () => {
    const ring = "  wall id=w exterior thickness 200 { (0,0) (3000,4000) (3000,9000) (0,9000) close }";
    expect(one(plan(ring, b, "  keep offset b from w segment 0 4000")).holds).toBe(true);
  });

  it("a door and a piece of furniture are read at their centres", () => {
    const door = "  door id=d on a at center width 800";
    expect(one(plan(a, b, door, "  keep offset d from a 0"))).toEqual({ holds: true, residual_mm: 0 });
    expect(one(plan(a, b, door, "  keep offset d from b -4000"))).toEqual({ holds: true, residual_mm: 0 });
    // Centre (3000,1500): (4·3000 − 3·1500)/5 = 1500.
    const desk = "  furniture id=f desk at (2500,1000) size 1000x1000";
    expect(one(plan(a, desk, "  keep offset f from a 1500"))).toEqual({ holds: true, residual_mm: 0 });
    expect(one(plan(a, desk, "  keep offset f from a 1000"))).toEqual({ holds: false, residual_mm: 500 });
  });

  it("a broken keep says how far, which way and on which normal, without an id in the message", () => {
    const d = compile(plan(a, b, "  keep offset b from a 3900")).diagnostics.find((x) => x.code === "W_KEEP_VIOLATED")!;
    expect(d.message).toContain("3900 mm right of");
    expect(d.message).toContain("100 mm further right");
    expect(d.message).not.toMatch(/`/);
    expect(d.hints![0]).toContain("residual 100 mm on n(4,-3) (+ is right)");
    expect(d.hints![0]).toContain("`b` at 4000, `a` at 0");
  });
});

suite("keep · oblique: the same from either end", () => {
  it("PS4.9's counterexample, (8000.00049,3999.99951), reads one way in all four spellings", () => {
    for (const a of either("a", [0, 0], [3000, 4000]))
      for (const b of either("b", [5000, 0], [8000.00049, 3999.99951]))
        expect(one(plan(a, b, "  keep offset b from a 4000"))).toEqual({ holds: true, residual_mm: 0 });
  });

  it("over a spread of directions, lengths and off-lattice ends", () => {
    let held = 0;
    for (let i = 1; i <= 24; i++) {
      const v: P = [(i * 137.317) % 2900, 4000 - i * 311.0007];
      const p: P = [i * 10.123, i * 7.5];
      const q: P = [p[0] + 1200 + i, p[1] + 3 * i];
      const seen = new Set<string>();
      for (const a of either("a", p, [p[0] + v[0], p[1] + v[1]]))
        for (const b of either("b", q, [q[0] + v[0], q[1] + v[1]])) {
          const src = plan(a, b, "  furniture id=f desk at (333.25,77) size 501x700", "  keep offset b from a 1000");
          seen.add(JSON.stringify([keepsOf(src).map((k) => k.residual_mm), errorsOf(src).map((d) => d.message)]));
          seen.add(
            JSON.stringify([keepsOf(src.replace("offset b from a", "offset f from a")).map((k) => k.residual_mm), "f"]),
          );
        }
      expect(seen.size, `case ${i}`).toBe(2);
      if ([...seen].some((s) => s.startsWith("[[") && !s.startsWith("[[]") && !s.endsWith('"f"]'))) held++;
    }
    expect(held).toBeGreaterThan(12);
  });
});

suite("keep · oblique: parallel is exact", () => {
  const a = wall("a", [0, 0], [3000, 4000]);

  it("0.001 mm off the direction is refused, by align and offset, from either end", () => {
    for (const b of either("b", [5000, 0], [8000.001, 4000]))
      for (const k of ["offset b from a 4000", "offset a from b -4000", "align a b"]) {
        const errors = errorsOf(plan(a, b, `  keep ${k}`));
        expect(errors.map((d) => d.code)).toEqual(["E_KEEP_MEASURE"]);
        expect(errors[0]!.message).toContain("not parallel");
        expect(errors[0]!.message).not.toMatch(/`/);
        expect(errors[0]!.hints![0]).toContain("n(4,-3)");
        expect(errors[0]!.hints![0]).toContain("n(4000000,-3000001)");
      }
  });

  it("a slanted wall against a room edge, an upright wall or its own mirror image is refused", () => {
    const other = [
      "  room id=r at (9000,0) size 3000x3000",
      wall("up", [6000, 0], [6000, 4000]),
      wall("m", [8000, 0], [5000, 4000]),
    ];
    for (const x of ["r.left", "r.top", "r.cx", "up", "m"])
      for (const k of [`align a ${x}`, `align ${x} a`, `offset a from ${x} 0`, `offset ${x} from a 0`])
        expect(
          errorsOf(plan(a, ...other, `  keep ${k}`)).map((d) => d.code),
          k,
        ).toEqual(["E_KEEP_MEASURE"]);
  });

  it("a slant below the lattice is the upright line it is there; `fixed` still refuses it", () => {
    const up = wall("up", [6000, 0], [6000, 4000]);
    for (const w of either("w", [5000, 0], [5000.0003, 4000])) {
      expect(one(plan(w, up, "  keep offset up from w 1000"))).toEqual({ holds: true, residual_mm: 0 });
      expect(errorsOf(plan(w, "  keep fixed w at 5000")).map((d) => d.code)).toEqual(["E_KEEP_MEASURE"]);
    }
  });

  it("`fixed` and `on axis` refuse an oblique wall with the message they had", () => {
    const axes = "  axes { x at 0 }";
    for (const k of ["fixed a at 0", "on axis 1 a"]) {
      const errors = errorsOf(plan(axes, a, `  keep ${k}`));
      expect(errors.map((d) => d.message)).toEqual([
        "An oblique wall segment has no vertical or horizontal line to measure",
      ]);
      expect(errors[0]!.code).toBe("E_KEEP_MEASURE");
    }
  });
});

suite("keep · oblique: D4 equivariance", () => {
  /** A normal's sign convention: x positive, or y where x is 0 (an axis line). */
  const canon = (v: { x: number; y: number }): number => (v.x > 0 || (v.x === 0 && v.y > 0) ? 1 : -1);
  const CASES: { name: string; body: string; keep: (mm: number) => string; mm: number; n: P }[] = [
    {
      name: "offset, a wall",
      body: [wall("a", [0, 0], [3000, 4000]), wall("b", [5000, 0], [8000, 4000])].join("\n"),
      keep: (mm) => `keep offset t.b from t.a ${mm}`,
      mm: 3900,
      n: [4, -3],
    },
    {
      name: "offset, 45° and irrational",
      body: [wall("a", [0, 3000], [3000, 0]), wall("b", [1000, 3000], [4000, 0])].join("\n"),
      keep: (mm) => `keep offset t.b from t.a ${mm}`,
      mm: 700.25,
      n: [1, 1],
    },
    {
      name: "offset, a door",
      body: [
        wall("a", [0, 0], [3000, 4000]),
        wall("b", [5000, 0], [8000, 4000]),
        "  door id=d on b at center width 800",
      ].join("\n"),
      keep: (mm) => `keep offset t.d from t.a ${mm}`,
      mm: 4000,
      n: [4, -3],
    },
    {
      name: "align",
      body: [wall("a", [0, 0], [7000, 1000]), wall("b", [7003, 1000], [14003, 2000])].join("\n"),
      keep: () => "keep align t.a t.b",
      mm: 0,
      n: [1, -7],
    },
  ];
  for (const c of CASES)
    it(c.name, () => {
      const rows = ([0, 90, 180, 270] as const).flatMap((turn) =>
        [undefined, "x" as const].map((mirror) => {
          const s = canon(applyVec(fromSpelling(turn, mirror), { x: c.n[0], y: c.n[1] }));
          const src = `plan "D4" {\n  units mm\n  component body() {\n${c.body}\n  }\n  place body() as t at (50000, 50000)${turn ? ` rotate ${turn}` : ""}${mirror ? ` mirror ${mirror}` : ""}\n  ${c.keep(s * c.mm)}\n}\n`;
          const r = one(src);
          return { holds: r.holds, residual_mm: s * r.residual_mm || 0 };
        }),
      );
      expect(rows.length).toBe(8);
      for (const r of rows) expect(r).toEqual(rows[0]);
      expect(rows[0]!.holds).toBe(c.name === "offset, a door");
    });

  it("a wall a hair off parallel is refused in every frame", () => {
    for (const turn of [0, 90, 180, 270])
      for (const mirror of ["", " mirror x"]) {
        const src = `plan "D4" {\n  units mm\n  component body() {\n${wall("a", [0, 0], [3000, 4000])}\n${wall("b", [5000, 0], [8000, 4000.001])}\n  }\n  place body() as t at (50000, 50000)${turn ? ` rotate ${turn}` : ""}${mirror}\n  keep align t.a t.b\n}\n`;
        expect(errorsOf(src).map((d) => d.code)).toEqual(["E_KEEP_MEASURE"]);
      }
  });
});

suite("keep · oblique: checked, never solved", () => {
  const src = plan(
    wall("a", [0, 0], [3000, 4000]),
    wall("b", [5000, 0], [8000, 4000]),
    "  keep offset b from a 4000",
    "  keep offset b from a 3900",
    "  keep align a b soft",
  );

  it("the drawing, lint() and every element are the plan's without the keeps", () => {
    const bare = blankKeeps(src);
    expect(bare).not.toContain("keep");
    expect(compile(src).svg).toBe(compile(bare).svg);
    expect(lint(src)).toEqual(lint(bare));
    expect(compile(src).diagnostics.filter((d) => d.code !== "W_KEEP_VIOLATED")).toEqual(compile(bare).diagnostics);
  });

  it("static facts: the equations are on the normal, conflicts and redundancy with them", () => {
    const facts = describe(
      plan(
        wall("a", [0, 0], [3000, 4000]),
        wall("b", [5000, 0], [8000, 4000]),
        "  keep offset b from a 4000",
        "  keep offset a from b -4000",
        "  keep offset b from a 3900",
      ),
      { facts: ["depends"] },
    ).depends!.keeps!;
    expect(facts.map((f) => f.equations)).toEqual([1, 1, 1]);
    expect(facts[1]!.redundant).toEqual({ by: ["keep offset b from a 4000"] });
    expect(facts[2]!.conflicts).toEqual([
      { equation: ["b", "a"], with: ["keep offset b from a 4000"], axis: "n(4,-3)", gap_mm: -100 },
    ]);
  });
});
