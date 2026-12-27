/** `dims auto` wall-thickness figures leave the room floor for one line of words outside the chains (card RM9.621). */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { primInkInside } from "../src/chrome-layout.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { drawnAutoDims } from "../src/scene-drawn.js";
import { textBox, textLines } from "../src/text-layout.js";
import { inkWidth } from "../src/text-metrics.js";
import { exampleNames } from "./helpers/corpus.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { worldFor } from "./helpers/world.js";
import type { World } from "../src/world.js";

type TextPrim = Extract<SceneNode["prim"], { t: "text" }>;

const SHELL = "wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }";
const PARTITION = "wall partition thickness 100 { (4500,0) (4500,6000) }";
const ROOMS = 'room at (0,0) size 4500x6000 label "Living"\n  room at (4500,0) size 4500x6000 label "Bed"';
const plan = (...lines: string[]): string => `plan "T" {\n  ${lines.join("\n  ")}\n}\n`;
const flat = (...more: string[]): string => plan("dims auto all", SHELL, PARTITION, ROOMS, ...more);

/** Every page's Scene; a plan that does not compile fails here. */
function pages(src: string, world?: World): Scene[] {
  const c = compile(src, { noCache: true, ...(world ? { world } : {}) });
  expect(c.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return (c.pages ?? [c]).map((p) => p.scene!);
}
const page = (src: string): Scene => pages(src)[0]!;
const lineOf = (s: Scene): (SceneNode & { prim: TextPrim }) | undefined =>
  s.nodes.find((n): n is SceneNode & { prim: TextPrim } => n.layer === "dims" && !!n.marginInk && n.prim.t === "text");
const rows = (s: Scene): string[] => {
  const line = lineOf(s);
  return line ? textLines(line.prim).map((l) => l.value) : [];
};
/** The thickness figures left: a `dims auto` number with no offset, its text plain digits. */
const figures = (s: Scene): string[] =>
  drawnAutoDims(s)!
    .dims.filter((d) => d.offset === 0 && /^\d/.test(d.text ?? ""))
    .map((d) => d.text!);
const codes = (src: string): string[] => [...compile(src).diagnostics, ...lint(src)].map((d) => d.code ?? "");
/** What {@link flat} keeps: the shell's figure, which reads from outside the facade that carries no chain. */
const OUTSIDE = ["200"];
/** The deepest overall chain below the building: the line under its number. */
const chainFoot = (s: Scene): number =>
  Math.max(...s.nodes.flatMap((n) => (n.layer === "dims" && n.prim.t === "line" ? [n.prim.a.y, n.prim.b.y] : [])));

const boxOf = (s: Scene) => textBox(lineOf(s)!.prim).box;

/** What the line's box touches of everything else the page draws, a floor's own fill aside: its stroked edge counts. */
function touched(s: Scene): string[] {
  const line = lineOf(s)!;
  const box = boxOf(s);
  const rect = { x: box.minX, y: box.minY, w: box.maxX - box.minX, h: box.maxY - box.minY };
  return s.nodes
    .filter((n) => n !== line && n.layer !== "wallFill" && n.layer !== "wallFace")
    .filter((n) => n.layer !== "floor" || (n.paint.stroke !== undefined && n.paint.stroke !== "none"))
    .filter(({ prim, layer }) =>
      prim.t === "polygon" && layer !== "furniture"
        ? prim.pts.some((a, i) => primInkInside({ t: "line", a, b: prim.pts[(i + 1) % prim.pts.length]! }, rect))
        : primInkInside(prim, rect),
    )
    .map((n) => `${n.layer}/${n.prim.t}`);
}

suite("the wall-thickness line of `dims auto` (RM9.621)", () => {
  it("replaces the figures on the floor, under the chains, from the building's corner", () => {
    const s = page(flat());
    expect(figures(s)).toEqual(OUTSIDE);
    expect(rows(s)).toEqual(["Wall thickness: exterior 200 · interior 100"]);
    const { at, size } = lineOf(s)!.prim;
    // From the building's outer face, clear of the overall row's tick there.
    expect(boxOf(s).minX).toBeCloseTo(-100 + 0.6 * size, 6);
    expect(at.y).toBeGreaterThan(chainFoot(s));
    expect(touched(s)).toEqual([]);
  });

  it("groups partition and interior under one translated heading only on the thickness line (#2544)", () => {
    const body = [
      "units mm",
      "wall exterior thickness 300 { (0,0) (9000,0) (9000,5000) (0,5000) close }",
      "wall partition thickness 120 { (3000,0) (3000,5000) }",
      "wall interior thickness 240 { (6000,0) (6000,5000) }",
      'room id=a at (0,0) size 3000x5000 label "A"',
      'room id=b at (3000,0) size 3000x5000 label "B"',
      'room id=c at (6000,0) size 3000x5000 label "C"',
      "dims auto all",
    ];
    const german = 'sheet text { wall_thickness "Wandstärke" exterior "außen" interior "innen" }';
    expect(rows(page(plan(...body)))).toEqual(["Wall thickness: exterior 300 · interior 120, 240"]);
    const src = plan(german, ...body);
    expect(rows(page(src))).toEqual(["Wandstärke: außen 300 · innen 120, 240"]);
    const facts = describePlan(src, { facts: ["walls", "quantities"] });
    expect(facts.walls?.map((w) => w.category)).toEqual(["exterior", "partition", "interior"]);
    expect(facts.quantities?.walls.map((w) => w.category)).toEqual(["exterior", "interior", "partition"]);
  });

  it("leaves a plan alone where no figure stands on a floor", () => {
    // Each partition reads on a walls chain, so no figure is drawn at all.
    const chained = page(plan("dims auto walls", SHELL, PARTITION, ROOMS));
    expect([figures(chained), rows(chained)]).toEqual([[], []]);
    // A wall no facade meets has its figure on the floor, so there the line stands under the one chain.
    const inner = "wall partition thickness 150 { (3000,2000) (3000,4000) }";
    const under = page(plan("dims auto walls", SHELL, inner, ROOMS));
    expect([figures(under), rows(under)]).toEqual([[], ["Wall thickness: exterior 200 · interior 150"]]);
    // Without `dims auto`, and with only the chains, there is nothing to move.
    for (const mode of ["", "dims auto rooms", "dims auto overall"])
      expect(rows(page(plan(mode, SHELL, PARTITION, ROOMS)))).toEqual([]);
  });

  it("keeps a figure that stands outside every room, beside the line", () => {
    const s = page(
      plan(
        "dims auto all",
        SHELL,
        "wall partition thickness 100 { (1500,3000) (3500,3000) }",
        "wall partition thickness 120 { (6000,2000) (6000,4000) }",
        'room at (0,0) size 4500x6000 label "Living"',
      ),
    );
    expect(figures(s)).toEqual(["120", "200"]);
    expect(rows(s)).toEqual(["Wall thickness: exterior 200 · interior 100, 120"]);
  });

  it("lists curved and slanted walls, never a demolished one or an open boundary", () => {
    const s = page(
      flat(
        "wall partition thickness 120 { (500,500) (2500,2500) }",
        "wall partition thickness 140 { (5500,1500) arc (7500,1500) radius 1500 }",
        "wall partition thickness 170 status demolish { (0,4500) (4500,4500) }",
      ),
    );
    expect(rows(s)).toEqual(["Wall thickness: exterior 200 · interior 100, 120, 140"]);
  });

  it("writes one line on each storey, of that storey's walls", () => {
    const storey = (n: number, t: number): string =>
      `level ${n} {\n  ${SHELL}\n  wall partition thickness ${t} { (4500,0) (4500,6000) }\n  ${ROOMS}\n  }`;
    const all = pages(plan("dims auto all", storey(1, 100), storey(2, 150)));
    expect(all.map(rows)).toEqual([
      ["Wall thickness: exterior 200 · interior 100"],
      ["Wall thickness: exterior 200 · interior 150"],
    ]);
    expect(all.map(figures)).toEqual([OUTSIDE, OUTSIDE]);
  });

  it("stands clear however the building is turned or mirrored", () => {
    // The shell's figure is written on its longest run, the one drawn first: outside only where that run
    // is turned to a facade with no chain (the top and the right).
    const outside: [string, string[]][] = [
      ["", OUTSIDE],
      ["rotate 90", OUTSIDE],
      ["rotate 180", []],
      ["rotate 270", []],
      ["mirror x", OUTSIDE],
      ["mirror y", []],
    ];
    for (const [how, kept] of outside) {
      const s = page(
        plan(
          `dims auto all`,
          `component flat() {\n${SHELL}\n${PARTITION}\n${ROOMS}\n}`,
          `place flat() as f at (0,0) ${how}`,
        ),
      );
      expect(rows(s), how).toEqual(["Wall thickness: exterior 200 · interior 100"]);
      expect(figures(s), how).toEqual(kept);
      expect(touched(s), how).toEqual([]);
    }
  });

  it("stands between the axis lines, breaks between groups there, and gives up where they are too dense", () => {
    const at = (xs: string): Scene => page(flat(`axes { x at ${xs} }`));
    const wide = at("0, 9000");
    expect(rows(wide)).toEqual(["Wall thickness: exterior 200 · interior 100"]);
    expect(boxOf(wide).minX).toBeGreaterThan(0);
    const narrow = at("0, 4500, 9000");
    expect(rows(narrow)).toEqual(["Wall thickness: exterior 200", "interior 100"]);
    for (const s of [wide, narrow]) expect(touched(s)).toEqual([]);
    const dense = at("0, 900, 1800, 2700, 3600, 4500, 5400, 6300, 7200, 8100, 9000");
    expect(rows(dense)).toEqual([]);
    expect(figures(dense)).toEqual(["100", "200"]);
  });

  it("wraps a long translated group only when no position fits it whole (RM9.658)", () => {
    const inner = Array.from({ length: 5 }, (_, i) => {
      const y = 700 + i * 700;
      return `wall partition thickness ${110 + i * 10} { (600,${y}) (2600,${y}) }`;
    });
    const s = page(
      flat('sheet text { interior "Internal non-load-bearing walls" }', "axes { x at 0, 4500, 9000 }", ...inner),
    );
    expect(rows(s)).toEqual([
      "Wall thickness: exterior 200",
      "Internal non-load-bearing walls 100",
      "110, 120, 130, 140, 150",
    ]);
    expect(figures(s)).toEqual(OUTSIDE);
    expect(touched(s)).toEqual([]);
    // The first bay could take a split group, but the second already took it whole.
    const whole = page(
      flat('sheet text { interior "Non-load-bearing walls" }', "axes { x at 3600, 9000 }", ...inner.slice(0, 4)),
    );
    expect(rows(whole)).toEqual(["Wall thickness: exterior 200", "Non-load-bearing walls 100, 110, 120, 130, 140"]);
    expect(boxOf(whole).minX).toBeGreaterThan(3600);
  });

  it("is never crossed by a `y` axis: it takes the overall row, or the figures stay", () => {
    // Card RM9.621, review round 1: the axis at 8000 ran through the words below the chains.
    const at = (width: number, axes: string): Scene =>
      page(
        plan(
          "paper A3 landscape",
          "scale 1:100",
          axes,
          "dims auto all",
          `wall exterior thickness 200 { (0,0) (${width},0) (${width},6000) (0,6000) close }`,
          PARTITION,
          'room at (0,0) size 4500x6000 label "Living"',
          `room at (4500,0) size ${width - 4500}x6000 label "Bed"`,
        ),
      );
    const words = ["Wall thickness: exterior 200 · interior 100"];
    const crossed = "axes { y at 0, 6000, 8000 }";
    // The control: with no axis there the line is where that axis would run.
    const free = at(16000, "axes { y at 0, 6000 }");
    expect(rows(free)).toEqual(words);
    expect([boxOf(free).minY < 8000, boxOf(free).maxY > 8000]).toEqual([true, true]);
    const long = at(16000, crossed);
    expect(rows(long)).toEqual(words);
    expect(boxOf(long).maxY).toBeLessThan(8000);
    expect(touched(long)).toEqual([]);
    // The overall row of a 9 m front has no room beside its own number.
    const short = at(9000, crossed);
    expect(rows(short)).toEqual([]);
    expect(figures(short)).toEqual(["100", "200"]);
  });

  it("keeps its rows out of the axis bubbles under them", () => {
    // Between axes 4.5 m apart the sixth name starts a sixth row, which reached the bubble: no line then.
    const inner = [..."abcdef"].map(
      (c, i) => `wall ${c.repeat(12)} thickness ${110 + i} { (600,${700 + i * 800}) (2600,${700 + i * 800}) }`,
    );
    const drawn = [0, 1, 2, 3, 4, 5, 6].map((n) => page(flat("axes { x at 0, 4500, 9000 }", ...inner.slice(0, n))));
    expect(drawn.map((s) => rows(s).length)).toEqual([2, 2, 3, 3, 4, 4, 0]);
    for (const s of drawn.slice(0, -1)) expect(touched(s)).toEqual([]);
    expect(figures(drawn[6]!)).toEqual(expect.arrayContaining(["100", "110", "115", "200"]));
  });

  it("is not under a name the label passes lay out", () => {
    // Card RM9.621, review round 1: on 16 of these lawns the name was printed over the words.
    let both = 0;
    const over: string[] = [];
    for (let x = -100; x <= 2900; x += 500)
      for (let w = 2000; w <= 9200; w += 1200)
        for (const h of [1500, 2000, 2600]) {
          const s = page(flat(`outdoor lawn at (${x},6100) size ${w}x${h} label "Garden"`));
          const name = s.nodes.find((n) => n.prim.t === "text" && n.prim.value === "Garden");
          if (!lineOf(s) || name?.prim.t !== "text") continue;
          both++;
          const [a, b] = [boxOf(s), textBox(name.prim).box];
          if (
            Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX) > 1 &&
            Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY) > 1
          )
            over.push(`${w}x${h} at ${x}`);
        }
    expect(both).toBeGreaterThan(100);
    expect(over).toEqual([]);
  }, 30_000);

  it("is not run through by the edge of a patio, a driveway or a turned lawn, and may stand on its fill", () => {
    // Card RM9.621, review round 2: a ground's edge was passed over with its fill.
    const words = ["Wall thickness: exterior 200 · interior 100"];
    const on = (ground: string): Scene => page(flat("paper A3 landscape", "scale 1:100", ground));
    // The control: with nothing outside, the words stand round y 8000.
    const free = boxOf(on(""));
    expect([free.minY < 8000, free.maxY > 8000, free.minX < 4000]).toEqual([true, true, true]);
    for (const [ground, foot] of [
      ["outdoor patio at (0,6100) size 4000x1900", 8000],
      ["outdoor driveway at (3000,6100) size 3000x9000", 15100],
      ["outdoor lawn polygon (0,6100) (4000,6100) (6000,8600)", 8600],
    ] as const) {
      const s = on(ground);
      expect(rows(s), ground).toEqual(words);
      expect(touched(s), ground).toEqual([]);
      expect(boxOf(s).minY, ground).toBeGreaterThan(foot);
    }
    // Whole within a lawn, its edge clear on every side, the words keep their place.
    const inside = on("outdoor lawn at (-3000,6100) size 15000x5000");
    expect(boxOf(inside)).toEqual(free);
    expect(touched(inside)).toEqual([]);
  });

  it("keeps a Chinese garden name and Chinese words apart at the width they draw", () => {
    // Read at the estimate, narrower than the ink, the area figure of the first two stood on the words' end.
    const words = 'sheet text { wall_thickness "墙体厚度说明一览" exterior "外围护墙体" interior "内部分隔墙体" }';
    const wide = ({ prim }: { prim: TextPrim }) =>
      textBox(prim, Math.max(...textLines(prim).map((l) => inkWidth(l.value, prim.size)))).box;
    for (const [x, w, h, label] of [
      [2000, 8000, 2500, "花园"],
      [4000, 3000, 2500, "花园"],
      [3000, 8000, 3500, "南侧花园草坪活动区"],
    ] as const) {
      const lawn = `outdoor lawn at (${x},6100) size ${w}x${h} label "${label}"`;
      const s = page(flat("paper A3 landscape", "scale 1:100", words, lawn));
      const a = wide(lineOf(s)!);
      const over = s.nodes.filter((n): n is SceneNode & { prim: TextPrim } => {
        if (n === lineOf(s) || n.prim.t !== "text") return false;
        const b = wide({ prim: n.prim });
        return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
      });
      expect(
        over.map((n) => n.prim.value),
        lawn,
      ).toEqual([]);
    }
  });

  it("goes under the drawing where the lot line takes its place below the chains", () => {
    const lot = "site { street south boundary (-3000,-3000) (12000,-3000) (12000,7450) (-3000,7450) }";
    const s = page(flat(lot));
    expect(rows(s)).toEqual(["Wall thickness: exterior 200 · interior 100"]);
    expect(lineOf(s)!.prim.at.y).toBeGreaterThan(7450);
    expect(touched(s)).toEqual([]);
  });

  it("never makes the page outgrow its paper: just short of the room it needs, it takes the overall row", () => {
    const on = (scale: string): string => flat("paper A4 landscape", `scale ${scale}`);
    const held = page(on("1:38.7"));
    const free = page(on("1:38.8"));
    for (const s of [held, free]) {
      expect(rows(s)).toEqual(["Wall thickness: exterior 200 · interior 100"]);
      expect(figures(s)).toEqual(OUTSIDE);
      expect(s.sheet!.grown).toBe(false);
      expect(touched(s)).toEqual([]);
    }
    expect(lineOf(held)!.prim.at.y - chainFoot(held)).toBeLessThan(lineOf(held)!.prim.size);
    expect(lineOf(free)!.prim.at.y - chainFoot(free)).toBeGreaterThan(lineOf(free)!.prim.size);
  });

  it("raises nothing and moves no fact at any scale", () => {
    // The scale the sheet picks, the overflow it reports and every measured fact read as they did
    // before the line existed: the codes are written out, not compared with another run.
    const quiet = [
      "W_ROOM_DISCONNECTED",
      "W_ROOM_DISCONNECTED",
      "W_BEDROOM_NO_WINDOW",
      "W_NO_ENTRANCE",
      "W_HABITABLE_NO_WINDOW",
    ];
    expect(codes(flat("paper A4 landscape", "scale 1:41"))).toEqual(quiet);
    expect(codes(flat("paper A4 landscape", "scale 1:40"))).toEqual(["W_SCALE_OVERFLOW", ...quiet]);
    expect(codes(flat("paper A4 landscape"))).toEqual(quiet);
    expect(page(flat("paper A4 landscape")).sheet!.denom).toBe(50);
    expect(JSON.stringify(describePlan(flat()))).not.toContain("Wall thickness");
  });

  it("measures Chinese words at the width they draw", () => {
    const words = 'sheet text { wall_thickness "墙体厚度尺寸说明" exterior "外部承重墙体" interior "内部分隔墙体" }';
    const s = page(flat(words, "axes { x at 0, 3800, 9000 }"));
    expect(rows(s)).toEqual(["墙体厚度尺寸说明: 外部承重墙体 200", "内部分隔墙体 100"]);
  });

  it("has a place on the shipped examples, clear of everything drawn, and grows no page past its paper", async () => {
    let written = 0;
    for (const name of exampleNames()) {
      await yieldToEventLoop();
      const src = readFileSync(`examples/${name}`, "utf8");
      if (!src.includes("dims auto")) continue;
      for (const s of pages(src, worldFor("examples"))) {
        if (rows(s).length === 0) continue;
        written++;
        expect(touched(s), name).toEqual([]);
        expect(s.sheet?.grown ?? false, name).toBe(false);
      }
    }
    expect(written).toBeGreaterThanOrEqual(15);
  }, 30_000);

  it("writes 1500 wall categories on one row, each measured once", () => {
    // One group more on a row was the whole row measured again: `test/thickness-note.test.ts` counts it.
    const walls = Array.from(
      { length: 1500 },
      (_, i) => `wall k${i} thickness 100 { (${i * 3000 + 600},1500) (${i * 3000 + 2400},1500) }`,
    );
    const room = 'room at (0,0) size 4500000x3000 label "Hall"';
    const [row, ...more] = rows(page(plan("paper A0 landscape", "scale 1:1", "dims auto all", ...walls, room)));
    expect(more).toEqual([]);
    expect(row!.split(" · ")).toHaveLength(1500);
    expect(row!.endsWith("k1499 100")).toBe(true);
  }, 30_000);

  it("answers a storey of 3000 wall categories, and leaves its figures where they were", () => {
    const walls = Array.from({ length: 3000 }, (_, i) => {
      const [x, y] = [(i % 55) * 3000 + 600, Math.floor(i / 55) * 3000 + 1500];
      return `wall k${i} thickness 100 { (${x},${y}) (${x + 1800},${y}) }`;
    });
    const size = 55 * 3000;
    const s = page(plan("dims auto all", ...walls, `room at (0,0) size ${size}x${size} label "Hall"`));
    expect(rows(s)).toEqual([]);
    expect(figures(s)).toEqual(["100"]);
  }, 30_000);
});
