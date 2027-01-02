/**
 * RM9.945: what `compile()` places and prints by a thick wall's face goes by the lengths as written.
 *
 * The oracle is the same plan with each inch literal as its exact decimal millimetres, which never
 * rounds and so never needs the reading under test, and the answer worked out by hand beside it.
 */
import { describe as suite, expect, it } from "vitest";
import { clearCache, compile, describe, finish, lint, repair, registerElement, resolvePlan } from "../src/index.js";
import { countAnalysisSteps } from "../src/analysis-steps.js";
import { MAX_EVAL_STEPS } from "../src/expr.js";
import type { RRoom } from "../src/ir/types.js";
import { makeVirtualWorld } from "../src/world.js";

type Write = (inches: number) => string;
const inch: Write = (v) => `${v}in`;
const exact: Write = (v) => String((v * 254) / 10);

const wall = (m: Write, thick = 16, end = 8000) =>
  `wall id=w exterior thickness ${m(thick)} { (0,${m(96)}) (${end},${m(96)}) }`;
/** The wall drawn the other way, so each side is tried as left and as right. */
const back = (m: Write) => `wall id=w exterior thickness ${m(16)} { (8000,${m(96)}) (0,${m(96)}) }`;
const openings = (way = "") => `
door id=d on w at 30% width 900 ${way}
window id=n on w at 70% width 900`;

interface Facts {
  cells: string[];
  swing: (string | undefined)[];
  doors: unknown[];
  windows: unknown[];
  adjacent: unknown[];
  lint: string[];
  errors: string[];
}
function facts(src: string): Facts {
  const { svg, diagnostics } = compile(src);
  const d = describe(src);
  const found = resolvePlan(src).ir?.elements ?? [];
  return {
    cells: [...svg.matchAll(/<text[^>]*>([^<]*)<\/text>/g)]
      .map((t) => t[1]!)
      .filter((t) => /^(u\.\w+|exterior)( \/ (u\.\w+|exterior))*$/.test(t)),
    swing: found.flatMap((e) => (e.kind === "door" ? [e.swing] : [])),
    doors: d.doors.map((x) => x.between),
    windows: d.windows.map((x) => x.room),
    adjacent: d.rooms.map((r) => r.adjacent),
    lint: lint(src)
      .map((x) => x.code ?? "")
      .sort(),
    errors: diagnostics
      .filter((x) => x.severity === "error" || x.code === "W_SWING_ROOM_NOT_ADJACENT")
      .map((x) => x.code ?? ""),
  };
}
const POSES = ["", "rotate 90", "mirror x", "rotate 270 mirror y"];
const placed = (body: string, pose = "") => `plan "p" {
schedule openings
component K() {
${body}
}
place K() as u at (20000,20000) ${pose}
}`;

/** Each shape, and what its door's and its window's ROOM(S) cells read. */
const SHAPES: [string, (m: Write) => string, string[]][] = [
  ["a room", (m) => `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x3000${openings()}`, ["exterior / u.r", "u.r"]],
  [
    "a room shallower than half the wall",
    (m) => `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x${m(7)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["exterior / u.r"],
  ],
  [
    "the same, its wall drawn the other way",
    (m) => `${back(m)}\nroom id=r at (0,${m(104)}) size 8000x${m(7)}\ndoor id=d on w at 50% width 900 swing outward`,
    ["exterior / u.r"],
  ],
  [
    "a shallow polygon room named by the door",
    (m) =>
      `${wall(m)}\nroom id=r polygon (0,${m(104)}) (8000,${m(104)}) (8000,${m(111)}) (0,${m(111)})\ndoor id=d on w at 50% width 900 swing into r`,
    ["exterior / u.r"],
  ],
  [
    "a shallow polygon room 5 mm off the face, named by the door",
    (m) =>
      `${wall(m)}\nroom id=r polygon (0,${m(96)}+16*${m(0.5)}) (8000,${m(96)}+16*${m(0.5)}) (8000,${m(111)}) (0,${m(111)})\ndoor id=d on w at 50% width 900 swing into r`,
    ["exterior / u.r"],
  ],
  [
    "a room across the wall and short of its other face",
    (m) =>
      `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x3000\nroom id=q at (0,0) size 8000x${m(82)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["exterior / u.r"],
  ],
  [
    "a room on each face, only one of them drawn off it",
    (m) =>
      `${wall(m, 23, 6000)}\nroom id=r at (0,${m(107.5)}) size 6272x${m(6)}\nroom id=q at (1459,0) size 4000x${m(84.5)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["u.r / u.q"],
  ],
  [
    // Sixteen half inches round up by 5 mm: past the millimetre that the reading beside a wall still touches.
    "a shallow room drawn 5 mm off the face, which the door's swing alone cannot reach",
    (m) =>
      `${wall(m)}\nroom id=r at (0,${m(96)}+16*${m(0.5)}) size 8000x${m(7)}\ndoor id=d on w at 50% width 900 swing inward`,
    ["exterior / u.r"],
  ],
  [
    "an edge that runs on past the wall, shared with another room",
    (m) =>
      `${wall(m, 16, 4000)}\nroom id=r at (0,${m(104)}) size 6000x3000\nroom id=q at (4203,0) size 1797x${m(104)}${openings()}`,
    ["exterior / u.r", "u.r"],
  ],
  [
    "the inside of a quarter circle",
    (m) =>
      `wall id=w exterior thickness ${m(16)} { (${m(119)},0) arc (0,${m(119)}) radius ${m(119)} cw }\nroom id=r polygon (0,0) (${m(111)},0) arc (0,${m(111)}) radius ${m(111)} cw uses bedroom${openings("swing inward")}`,
    ["exterior / u.r", "u.r"],
  ],
  [
    "the straight side of a room with an arc",
    (m) =>
      `${wall(m, 16, 4000)}\nroom id=r polygon (0,${m(104)}) (4000,${m(104)}) (4000,6000) arc (0,6000) radius 2500 cw uses bedroom${openings("swing inward")}`,
    ["exterior / u.r", "u.r"],
  ],
];

suite("a room on a thick wall's face, in inches", () => {
  for (const [name, body, cells] of SHAPES)
    it(name, () => {
      for (const pose of POSES) {
        const got = facts(placed(body(inch), pose));
        expect(got.errors, pose).toEqual([]);
        expect(got.cells, pose).toEqual(cells);
        expect(got, pose).toEqual(facts(placed(body(exact), pose)));
      }
    });

  it("on an upper storey and in an imported file", () => {
    const body = (m: Write) => `${wall(m)}\nroom id=r at (0,${m(104)}) size 8000x3000${openings()}`;
    const storeys = (m: Write) =>
      `plan "p" {\nschedule openings\nlevel 1 { room id=g at (0,0) size 8000x9000 }\nlevel 2 {\n${body(m)}\n}\n}`;
    const upper = (m: Write) => compile(storeys(m)).pages!.find((p) => p.level === 2)!.svg;
    for (const m of [inch, exact]) expect(upper(m)).toContain(">exterior / r<");

    const world = makeVirtualWorld({ "k.arch": `plan "lib" {\ncomponent K() {\n${body(inch)}\n}\n}` });
    const { svg, diagnostics } = compile(
      `plan "p" {\nimport "k.arch": K\nschedule openings\nplace K() as u at (0,0)\nplace K() as v at (0,9000)\n}`,
      { world },
    );
    expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(svg).toContain(">exterior / u.r<");
    expect(svg).toContain(">exterior / v.r<");
  });
});

suite("an edit that reads `flush` back", () => {
  const src = (m: Write, pieces: string) => `plan "p" {
${wall(m, 26)}
wall exterior thickness 200 { (0,8000) (8000,8000) }
wall exterior thickness 200 { (0,${m(96)}) (0,8000) }
wall exterior thickness 200 { (8000,${m(96)}) (8000,8000) }
room id=r at (100,${m(109)}) size 7800x5131 uses bedroom
${pieces}
}`;
  const pieces = (out: string) => out.split("\n").filter((l) => l.trim().startsWith("furniture"));
  it("repair writes the inset from the face the piece is measured from", () => {
    const at = (inset: number) => `furniture wardrobe id=b in r anchor top flush inset ${inset} size 2000x900`;
    const bed = "furniture bed id=a in r anchor top flush inset 0 size 2000x900";
    for (const m of [inch, exact]) expect(pieces(repair(src(m, `${bed}\n${at(300)}`)).source)).toEqual([bed, at(900)]);
  });
  it("finish backs a piece onto the same wall as in exact millimetres", () => {
    const [a, b] = [inch, exact].map((m) => pieces(finish(src(m, "")).source));
    expect(b!.length).toBeGreaterThan(0);
    expect(a).toEqual(b);
  });
});

suite("two walls that overlap along a shared edge", () => {
  // Wall `a` is drawn 1 mm off the edge of `r` and `b` 4 mm: where both run, 2000 to 3000, the further one counts.
  const src = (pose: string) => `plan "p" {
component K() {
  wall id=a exterior thickness 16in { (0,8ft) (3000,8ft) }
  wall id=b exterior thickness 26in { (2000,8ft-10*0.5in) (6000,8ft-10*0.5in) }
  room id=r at (0,8ft8in) size 8000x3000
  room id=q at (7000,0) size 1000x8ft8in
}
place K() as u at (0,0) ${pose}
}`;
  const turns = ["rotate 0", "rotate 90", "rotate 180", "rotate 270"];
  const back: ((p: { x: number; y: number }) => number[])[] = [
    (p) => [p.x, p.y],
    (p) => [p.y, -p.x],
    (p) => [-p.x, -p.y],
    (p) => [-p.y, p.x],
  ];
  const ring = (pose: string, k: number, mirror: boolean) => {
    const r = resolvePlan(src(pose)).ir!.elements.find((e): e is RRoom => e.kind === "room" && e.id === "u.r")!;
    const own = r._contact!.poly!.map((p) => back[k]!(p)).map(([x, y]) => [mirror ? -x! : x!, y!]);
    return own.map(([x, y]) => `${Math.round(x!)},${Math.round(y!)}`).sort();
  };
  it("reads one floor in all eight poses", () => {
    const want = ["0,2641", "2000,2641", "2000,2638", "6000,2638", "6000,2642", "8000,2642", "8000,5642", "0,5642"];
    turns.forEach((turn, k) => {
      expect(ring(turn, k, false), turn).toEqual([...want].sort());
      expect(ring(`${turn} mirror x`, k, true), `${turn} mirror x`).toEqual([...want].sort());
    });
  });
});

suite("furniture on a 26in wall, in inches", () => {
  const piece = (src: string) => {
    const f = resolvePlan(src).ir!.elements.find((e) => e.kind === "furniture")!;
    return f.kind === "furniture" ? { at: f.at, rotate: f.rotate } : undefined;
  };
  const ring = (m: Write) => `polygon (0,${m(109)}) (8000,${m(109)}) (8000,9000) (4000,9000) (4000,6000) (0,6000)`;
  const rect = (m: Write) => `at (0,${m(109)}) size 8000x5000`;
  const plan = (m: Write, floor: (m: Write) => string, item: string) =>
    `plan "p" {\n${wall(m, 26)}\nroom id=r ${floor(m)}\n${item}\n}`;

  it("`flush` stands on the face, not on the room's edge", () => {
    for (const floor of [rect, ring]) {
      // The wall is drawn 660 mm thick on 2438: its face is at 2768, the room from 2769.
      const at = piece(plan(inch, floor, "furniture cabinet id=b in r anchor top flush size 900x600"))!.at;
      expect(at.y).toBe(2768);
    }
  });

  it("a fixture turns its back to the wall", () => {
    const left = (m: Write) =>
      `plan "p" {\nwall id=w exterior thickness ${m(26)} { (${m(96)},0) (${m(96)},8000) }\nroom id=r at (${m(109)},0) size 5000x8000\nfurniture wc id=b in r anchor left\n}`;
    expect(piece(left(inch))!.rotate).toBe(270);
    expect(piece(left(exact))!.rotate).toBe(270);
  });

  it("a room written off the face is measured from its own edge", () => {
    const off = plan(
      (v) => (v === 109 ? "109.0625in" : inch(v)),
      rect,
      "furniture cabinet id=b in r anchor top flush size 900x600",
    );
    expect(piece(off)!.at.y).toBe(2770);
  });
});

suite("a wall with floor on both faces, one of them drawn off it", () => {
  const src = (m: Write) => `plan "p" {
${wall(m)}
room id=r at (0,${m(96)}+16*${m(0.5)}) size 8000x3000
room id=q at (0,0) size 8000x${m(88)}
door id=d on w at 50% width 900 swing inward
}`;
  it("has no building side to swing to, as in exact millimetres", () => {
    for (const m of [inch, exact]) expect(compile(src(m)).diagnostics.map((d) => d.code)).toContain("E_SWING_SIDE");
  });
});

suite("an arc edge beside many walls", () => {
  // Twelve curves about one centre, thicker in turn, and a room whose edge is on the inner face of each.
  // Eight times 13.875in rounds down by 3.4 mm.
  const src = (m: Write, face: string) => {
    const on = (r: number, i: number) =>
      `(${[Math.cos, Math.sin].map((f) => (r * f((i * Math.PI) / 24)).toFixed(9)).join(",")})`;
    const walls = Array.from({ length: 12 }, (_, i) => {
      const [r, t] = i % 2 ? [3073.4, 20] : [3022.6, 16];
      return `wall exterior thickness ${m(t)} { ${on(r, i)} arc ${on(r, i + 1)} radius ${r} cw }`;
    });
    return `plan "p" {\n${walls.join("\n")}\nroom id=r polygon (0,0) (${face},0) arc (0,${face}) radius ${face} cw\n}`;
  };
  it("reads each of them, past the eighth too", () => {
    const r = resolvePlan(src(inch, "8*13.875in")).ir!.elements.find((e): e is RRoom => e.kind === "room")!;
    const radii = r._contact!.edges!.flatMap((e) => (e.t === "arc" ? [e.arc.r] : []));
    expect(radii).toHaveLength(12);
    for (const [i, radius] of radii.entries()) expect(radius).toBeCloseTo(i % 2 ? 2819.4 : 2819.6, 6);
  });
});

suite("bounded work", () => {
  const src = (heavy: string) => `plan "p" {
schedule openings
${wall(inch)}
room id=r at (0,8ft8in) size 8000x3000
door id=d on w at 50% width 900
${heavy}
}`;
  const loop = (turns: string) => `for i in 0..${turns} { for j in 0..1000 { let k = if i < j { i } else { j } } }`;
  const read = (s: string) => {
    clearCache();
    const { value, steps } = countAnalysisSteps(() => compile(s));
    return { cell: value.svg.includes(">exterior / r<"), between: describe(s).doors[0]!.between, steps };
  };

  it("every further reading is paid from what one budget has left, and past it the plan is read as drawn", {
    timeout: 60_000,
  }, () => {
    expect(read(src(loop("10")))).toMatchObject({ cell: true, between: ["exterior", "r"] });
    const metric = countAnalysisSteps(() => compile(src(loop("80")).replace("16in", "406")));
    expect(metric.value.errors).toEqual([]);
    for (const heavy of [
      loop("80"),
      // Cheap as it is drawn, at 2642, and dear by the lengths written, at 2641.6: past the budget in one
      // reading, and then within it in each of the three but not in all of them together.
      `let n = if 8ft8in < 2642 { 300 } else { 1 }\n${loop("n")}`,
      `let n = if 8ft8in < 2642 { 150 } else { 1 }\n${loop("n")}`,
      // Dear only half way, at 2641.8.
      `let n = if 8ft8in < 2642 { if 8ft8in > 2641.7 { 300 } else { 1 } } else { 1 }\n${loop("n")}`,
    ]) {
      const got = read(src(heavy));
      expect(got, heavy).toMatchObject({ cell: false, between: ["exterior"] });
      expect(got.steps, heavy).toBeLessThanOrEqual(MAX_EVAL_STEPS + 1000);
    }
  });

  it("repair's trials share the budget too, and accept the move the plan as drawn allows", { timeout: 60_000 }, () => {
    // As drawn the door has floor on one face. By the lengths written it has floor on both: `E_SWING_SIDE`.
    const plan = (turns: string, at: string) => `plan "p" {
${wall(inch)}
room id=r at (0,8ft+16*0.5in) size 8000x3000
room id=q at (0,0) size 8000x88in
door id=d on w at 50% width 900 swing inward
furniture wardrobe id=a at (200,4700) size 2000x900
furniture wardrobe id=b at ${at} size 2000x900
${loop(turns)}
}`;
    const heavy = plan("80", "(300,4600)");
    const codes = (s: string) => compile(s).diagnostics.map((d) => d.code);
    expect(codes(plan("1", "(300,4600)"))).toContain("E_SWING_SIDE");
    expect(compile(heavy).errors).toEqual([]);
    const fixed = repair(heavy);
    expect(fixed.unresolved).toEqual([]);
    expect(fixed.changes.map((c) => c.kind)).toEqual(["moved"]);
    expect(fixed.source).not.toBe(heavy);
    expect(compile(fixed.source).errors).toEqual([]);
  });
});

suite("a plugin that throws at lengths it was not drawn with", () => {
  const plan = (body: string) => `plan "p" {
schedule openings
${wall(inch)}
room id=r at (0,8ft8in) size 8000x3000
door id=d on w at 50% width 900
${body}
}`;
  const post = (throws: (mm: number, calls: number) => boolean, again = (_: number) => false) => {
    let calls = 0;
    const element = registerElement({
      kind: "post",
      keyword: "post",
      parse: (ctx) => {
        const { line } = ctx.eatKeyword("post");
        return { kind: "post", id: "", mm: ctx.parseExpr(), line } as never;
      },
      idPrefix: () => "post",
      resolve: (node, ctx) => {
        const { mm } = node as unknown as { mm: Parameters<typeof ctx.evaluate>[0] };
        const at = ctx.evaluate(mm);
        if (throws(at, ++calls)) throw new Error("no such post");
        if (again(at)) ctx.evaluate(mm);
        return { kind: "post", id: ctx.id, span: node.span } as never;
      },
      bounds: () => [],
      render: () => [],
    });
    return { plugins: [element], noCache: true };
  };
  it("is read as drawn, in every reading", () => {
    expect(
      compile(
        plan("post 8ft8in"),
        post(() => false),
      ).svg,
    ).toContain(">exterior / r<");
    // The exact reading, the one with its choices on the rounded lengths, and the one that places.
    const chosen = plan("if 8ft8in < 2642 { post 8ft8in }");
    for (const [src, opts] of [
      [plan("post 8ft8in"), post((mm) => mm !== 2642)],
      [chosen, post((mm) => mm === 2642)],
      [plan("post 8ft8in"), post((_, calls) => calls > 4)],
    ] as const) {
      const { svg, errors } = compile(src, opts);
      expect(errors).toEqual([]);
      expect(svg).toContain(">exterior<");
    }
  });
  it("is read as drawn where the exact reading made choices the plan as drawn never comes to", () => {
    const src = plan("post (if 1 < 2 { 8ft8in } else { 1 })");
    const never = () => false;
    expect(compile(src, post(never)).svg).toContain(">exterior / r<");
    expect(
      compile(
        src,
        post(never, (mm) => mm !== 2642),
      ).svg,
    ).toContain(">exterior<");
  });
});

suite("a choice is not rounding", () => {
  const cells = (src: string) => [...compile(src).svg.matchAll(/>(exterior[^<]*)</g)].map((m) => m[1]);
  const plan = (m: Write | ((v: number) => string), lines: string) => `plan "p" {
schedule openings
${wall(m, 16, 4000)}
${lines}
room id=r at (0,y) size 4000x3000
door id=d on w at 50% width 900
}`;
  const rounded = (v: number) => String(Math.round(v * 25.4));

  it("three branches whose middle one lands half way", () => {
    const pick = (m: Write) =>
      `let d = ${m(104)}-${m(96)}\nlet y = if d > 203.8 { 2642 } else { if d > 203.4 { 2641.6 } else { 2641.2 } }`;
    expect(cells(plan(exact, pick(exact)))).toEqual(["exterior / r"]);
    // Drawn, the first branch is taken, and it is off the face in either writing.
    for (const m of [inch, rounded]) {
      const src = plan(m, pick(m));
      expect(cells(src)).toEqual(["exterior"]);
      expect(describe(src).doors[0]!.between).toEqual(["exterior"]);
    }
  });

  it("a rounding, a remainder and an index are choices too", () => {
    const picks: ((m: Write) => string)[] = [
      (m) => `let y = floor(${m(104)}/2)*2+1.6`,
      (m) => `let y = 2642.6 - (${m(104)} % 2641.8) / 2641.6`,
      (m) => `let y = [2641.6, 2643][round(${m(104)} - 2641.3)]`,
    ];
    for (const pick of picks) {
      expect(cells(plan(exact, pick(exact))), pick(inch)).toEqual(["exterior / r"]);
      for (const m of [inch, rounded]) expect(cells(plan(m, pick(m))), pick(m)).toEqual(["exterior"]);
    }
  });

  it("a condition both readings answer alike hides nothing", () => {
    const pick = (m: Write) => `let d = ${m(104)}\nlet y = if d > 1000 { d } else { 0 }`;
    expect(cells(plan(inch, pick(inch)))).toEqual(["exterior / r"]);
  });
});
