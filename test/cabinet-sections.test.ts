/**
 * `furniture tall_cabinet … sections height <mm> { <section> height <mm> … }`: what the block reads and refuses, what the
 * plan and the checks make of the cabinet, and how the block is written back. The design, whose example this is, is
 * `docs/plans/product-roadmap/design/stacked-appliances.md`. What is built from it is in
 * `packages/archlang-3d/test/sectioned-cabinet.test.ts`.
 */
import { describe as suite, expect, it } from "vitest";
import {
  compile,
  describe as describePlan,
  format,
  impact,
  lint,
  planFromJson,
  planToJson,
  type Diagnostic,
} from "../src/index.js";
import { SECTION_KINDS } from "../src/ast.js";
import { MAX_SECTIONS } from "../src/cabinet-limits.js";
import { kitchen, plan, STACK, STOREYS } from "./tables/cabinet-sections-plans.js";

const errorsOf = (src: string): Diagnostic[] => compile(src).diagnostics.filter((d) => d.severity === "error");
/** Each error as its code, its message and the source it points at. */
const said = (src: string) => errorsOf(src).map((d) => [d.code, d.message, src.slice(d.span!.start, d.span!.end)]);
const cabinet = (block: string, kind = "tall_cabinet") => plan(`furniture ${kind} id=c at (0,0) size 600x600 ${block}`);
const row = (src: string, id = "tall") => {
  const out = describePlan(src);
  expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return out.furniture.find((f) => f.id === id)!;
};
const stack = (...heights: (string | number)[]) =>
  heights.map((h, i) => `${SECTION_KINDS[i % 4]} height ${h}`).join(" ");

const SECTIONS = [
  { kind: "drawer", base_mm: 0, height_mm: 300 },
  { kind: "oven", base_mm: 300, height_mm: 600 },
  { kind: "microwave", base_mm: 900, height_mm: 450 },
  { kind: "cabinet", base_mm: 1350, height_mm: 1050 },
];

suite("the cabinet of the request", () => {
  it("is one piece of furniture with its height and what it holds from the floor up", () => {
    const out = describePlan(kitchen());
    expect(out.furniture).toHaveLength(1);
    expect(out.furniture[0]).toMatchObject({ id: "tall", category: "tall_cabinet", height_mm: 2400 });
    expect(out.furniture[0]!.sections).toEqual(SECTIONS);
  });

  it("draws, lints, schedules and describes as the same cabinet without the block", () => {
    const [with_, without] = [kitchen(), kitchen("")];
    expect(compile(with_).diagnostics).toEqual(compile(without).diagnostics);
    expect(compile(with_).svg).toBe(compile(without).svg);
    expect(compile(with_).svg).toMatch(/Tall|tall|pantry/);
    expect(lint(with_)).toEqual(lint(without));
    const { height_mm: _, sections: __, ...bare } = row(with_);
    expect(bare).toEqual(row(without));
    const rest = (src: string) => ({ ...describePlan(src), furniture: [] });
    expect(rest(with_)).toEqual(rest(without));
  });

  it("measures the 900 mm in front of it once: solid at 900 mm is clear, at 899 mm it is not", () => {
    // The front faces left, from x = 4523.
    const front = (gap: number) =>
      lint(kitchen(STACK, `\n  furniture bookshelf at (${4523 - gap - 300},200) size 300x700 in k`)).filter(
        (d) => d.code === "W_FURN_CLEAR_FRONT",
      );
    expect(front(900)).toEqual([]);
    expect(front(899)).toHaveLength(1);
    expect(front(899)[0]!.message).toContain("899");
  });

  it("still stops a window behind it", () => {
    const behind = (block: string) =>
      lint(
        plan(
          `room id=k at (0,0) size 4000x3000 uses kitchen
  wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
  door on k.bottom at 2000 from start width 900
  window on k.top at 1000 from start width 900
  furniture tall_cabinet at (700,100) size 600x600 ${block}`,
        ),
      ).map((d) => d.code);
    expect(behind(STACK)).toContain("W_FURNITURE_OVER_WINDOW");
    expect(behind(STACK)).toEqual(behind(""));
  });

  it.each(["tall_cabinet", "pantry", "larder"])(
    "goes in a `%s`, in any order of kinds and with any repeated",
    (kind) => {
      const f = row(
        cabinet("sections height 2m { oven height 60cm oven height 600 drawer height 800 } clear front 900", kind),
        "c",
      );
      expect([f.height_mm, f.sections]).toEqual([
        2000,
        [
          { kind: "oven", base_mm: 0, height_mm: 600 },
          { kind: "oven", base_mm: 600, height_mm: 600 },
          { kind: "drawer", base_mm: 1200, height_mm: 800 },
        ],
      ]);
    },
  );

  it("stands the same twice, turned and mirrored, on two storeys", () => {
    const storeys = describePlan(STOREYS);
    expect(storeys.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    const rows = [storeys, ...(storeys.levels ?? [])].flatMap((l) => ("furniture" in l ? l.furniture : []));
    const held = rows.filter((f) => f.sections);
    expect(new Set(held.map((f) => f.id))).toEqual(new Set(["a.tall", "b.tall"]));
    for (const f of held) expect([f.height_mm, f.sections]).toEqual([2400, SECTIONS]);
  });

  it("reads names, loops and sums", () => {
    const src = plan(
      `let h = 600\n  for i in 0..3 { furniture tall_cabinet at (i * 700,0) size 600x600 label "高柜" sections height 1000 + i * h { oven height h drawer height 400 + (i - 0) * h } }`,
    );
    expect(describePlan(src).furniture.map((f) => [f.height_mm, f.sections!.map((s) => s.height_mm)])).toEqual([
      [1000, [600, 400]],
      [1600, [600, 1000]],
      [2200, [600, 1600]],
    ]);
  });

  it("adds up the heights as written, and rounds each boundary to a micrometre", () => {
    const of = (block: string) => {
      const src = cabinet(block);
      expect(said(src), block).toEqual([]);
      const { height_mm, sections } = row(src, "c");
      return [height_mm, sections!.map((s) => [s.base_mm, s.height_mm])];
    };
    expect(of("sections height 2000 { drawer height 2000/3 oven height 2000/3 cabinet height 2000/3 }")).toEqual([
      2000,
      [
        [0, 666.667],
        [666.667, 666.666],
        [1333.333, 666.667],
      ],
    ]);
    // Every list of equal parts makes up its whole, and each section starts where the one under it ends.
    for (let n = 1; n <= MAX_SECTIONS; n++)
      for (const whole of [1000, 2100, 2400.001]) {
        const [height, rows] = of(`sections height ${whole} { ${`drawer height ${whole}/${n} `.repeat(n)}}`) as [
          number,
          [number, number][],
        ];
        expect(height).toBe(whole);
        const um = rows.map((r) => r.map((v) => Math.round(v * 1000)) as [number, number]);
        expect(um.map(([base]) => base)).toEqual([0, ...um.slice(0, -1).map(([base, high]) => base + high)]);
        expect(um.at(-1)![0] + um.at(-1)![1]).toBe(Math.round(whole * 1000));
      }
    // A section too thin to have a height of its own is refused, and does not make the next one wrong too.
    expect(said(cabinet("sections height 600 { oven height 600 drawer height 0.0001 }"))[0]![0]).toBe("E_HEIGHT_RANGE");
    expect(said(cabinet("sections height 600 { drawer height 1/0 oven height 600 }")).map((d) => d[0])).not.toContain(
      "E_HEIGHT_RANGE",
    );
  });

  it("rounds each length in feet and inches by itself, as everywhere", () => {
    expect(said(cabinet("sections height 3ft { oven height 1ft oven height 1ft oven height 1ft }"))).toEqual([
      ["E_FURN_SECTIONS", "Sections total 915 mm. Cabinet height is 914 mm.", "sections height 3ft"],
    ]);
    expect(said(cabinet("sections height 3 * 1ft { oven height 1ft oven height 1ft oven height 1ft }"))).toEqual([]);
  });

  it("adds up to a micrometre", () => {
    expect(said(cabinet("sections height 0.9 { oven height 0.3 drawer height 0.1 + 0.2 oven height 0.3 }"))).toEqual(
      [],
    );
    expect(said(cabinet(`sections height 2100 { ${stack(700.001, 699.999, 700)} }`))).toEqual([]);
    expect(said(cabinet(`sections height 2100 { ${stack(700.001, 700, 700)} }`))).toEqual([
      ["E_FURN_SECTIONS", "Sections total 2100.001 mm. Cabinet height is 2100 mm.", "sections height 2100"],
    ]);
  });
});

suite("what it refuses, at the clause", () => {
  it.each([
    [1000, "Sections total 2350 mm. Cabinet height is 2400 mm.", "Add 50 mm", 1050],
    [1100, "Sections total 2450 mm. Cabinet height is 2400 mm.", "Take 50 mm off", 1050],
  ])("a stack whose top is %s: both totals, and either way out clears it", (top, message, move, right) => {
    const src = cabinet(`sections height 2400 { ${stack(300, 600, 450, top)} }`);
    expect(said(src)).toEqual([["E_FURN_SECTIONS", message, "sections height 2400"]]);
    const hint = errorsOf(src)[0]!.hints![0]!;
    expect(hint).toContain(move);
    expect(said(src.replace(`cabinet height ${top}`, `cabinet height ${right}`))).toEqual([]);
    expect(said(src.replace("sections height 2400", /`(.*)`/.exec(hint)![1]!))).toEqual([]);
  });

  it(`takes ${MAX_SECTIONS} sections, and one more is a diagnostic`, () => {
    const many = (n: number) => cabinet(`sections height ${n * 100} { ${"drawer height 100 ".repeat(n)}}`);
    expect(MAX_SECTIONS).toBe(24);
    expect(said(many(MAX_SECTIONS))).toEqual([]);
    expect(row(many(MAX_SECTIONS), "c").sections).toHaveLength(MAX_SECTIONS);
    expect(said(many(MAX_SECTIONS + 1))).toEqual([
      ["E_FURN_SECTIONS", "A cabinet takes at most 24 sections. This one has 25.", "drawer height 100"],
    ]);
    // None of a list that long is evaluated, so its size costs the reading alone.
    expect(said(many(5000))).toHaveLength(1);
  });

  it.each([
    ["an empty block", "sections height 600 { }", "E_FURN_SECTIONS", "sections height 600 { }"],
    ["a height of 0", "sections height 600 { oven height 600 drawer height 0 }", "E_HEIGHT_RANGE", "drawer height 0"],
    [
      "a height below 0",
      "sections height 600 { oven height 700 drawer height -100 }",
      "E_HEIGHT_RANGE",
      "drawer height -100",
    ],
    [
      "a cabinet over 100 m",
      "sections height 100001 { oven height 100001 }",
      "E_HEIGHT_RANGE",
      "sections height 100001",
    ],
    ["a height that is no number", 'sections height "a" { oven height 3 }', "E_TYPE", '"a"'],
    ["a division by zero", "sections height 3 { oven height 1/0 }", "E_DIV_ZERO", "1/0"],
    ["another kind", "sections height 600 { fridge height 600 }", "E_PARSE", "fridge"],
    ["a block in a section", "sections height 600 { oven height 600 { } }", "E_PARSE", "{"],
    ["a loop", "sections height 600 { for i in 0..1 { oven height 300 } }", "E_PARSE", "for"],
    ["no cabinet height", "sections { oven height 600 }", "E_PARSE", "{"],
    ["no section height", "sections height 600 { oven 600 }", "E_PARSE", "600"],
    ["no block", "sections height 600", "E_PARSE", "}"],
    ["a word in quotes", '"sections" height 600 { oven height 600 }', "E_PARSE", '"sections"'],
    [
      "a second block",
      "sections height 6 { oven height 6 } sections height 6 { oven height 6 }",
      "E_DUP_CLAUSE",
      "sections height 6 { oven height 6 }",
    ],
  ])("%s", (_, block, code, at) => {
    const errors = said(cabinet(block));
    expect(errors[0]?.[0]).toBe(code);
    expect(errors.map((e) => e[2])).toContain(at);
    expect(errors.filter((e) => e[0] === "E_FURN_SECTIONS")).toHaveLength(code === "E_FURN_SECTIONS" ? 1 : 0);
  });

  it("offers the kind a slip meant", () => {
    const [d] = errorsOf(cabinet("sections height 600 { ovn height 600 }"));
    expect(d!.hints).toEqual(["did you mean `oven`?"]);
  });

  it("another kind of furniture, or a cabinet drawn with `polygon`", () => {
    for (const kind of ["oven", "wardrobe", "base_cabinet", "fridge"])
      expect(said(cabinet(STACK, kind)).map((e) => [e[0], e[2]])).toEqual([["E_FURN_SECTIONS", STACK]]);
    const ring = plan(`furniture tall_cabinet polygon (0,0) (600,0) (600,600) (0,600) ${STACK}`);
    expect(errorsOf(ring).length).toBeGreaterThan(0);
    expect(describePlan(ring).furniture.filter((f) => f.sections)).toEqual([]);
  });

  it("leaves a statement after the cabinet alone, whatever it is named", () => {
    const src = plan(
      `component sections(n) { furniture stool at (n,1100) size 400x400 }\n  furniture larder at (0,0) size 600x600 ${STACK}\n  sections(300)`,
    );
    expect(said(src)).toEqual([]);
    expect(describePlan(src).furniture).toHaveLength(2);
  });
});

suite("written back", () => {
  it("formats once and for all, one section to a line, and keeps what it says", () => {
    const once = format(kitchen());
    expect(once).toContain(
      `in k\n    sections height 2400 {\n      drawer height 300\n      oven height 600\n      microwave height 450\n      cabinet height 1050\n    }\n`,
    );
    for (const src of [kitchen(), STOREYS]) {
      const out = format(src);
      expect(format(out)).toBe(out);
      expect(compile(out).svg).toBe(compile(src).svg);
      expect(describePlan(out).furniture).toEqual(describePlan(src).furniture);
    }
  });

  it("keeps every comment in the block, and where it stands", () => {
    const src = plan(
      `furniture larder at (0,0) size 600x600\n    sections height 900 {\n      # the one pulled out most\n      drawer height 300 # deep\n      oven height 600\n      # nothing above\n    }`,
    );
    const once = format(src);
    for (const said of [
      "# the one pulled out most\n      drawer height 300",
      "drawer height 300  # deep\n",
      "# nothing above\n    }",
    ])
      expect(once).toContain(said);
    expect(format(once)).toBe(once);
    // Anywhere else in the piece the whole statement stays as it was written.
    const odd = plan(
      `furniture larder at (0,0) size 600x600 # by the door\n    sections height 900 { drawer height # deep\n 300 oven height 600 }`,
    );
    for (const said of ["# by the door", "# deep"]) expect(format(odd)).toContain(said);
    expect(format(format(odd))).toBe(format(odd));
    expect(compile(format(odd)).errors).toEqual([]);
  });

  it.each(["", "rotate 90", "mirror x", "rotate 270 mirror x"])(
    "goes through Plan JSON and back, placed `%s`",
    (turn) => {
      const src = plan(
        `component kit() { furniture tall_cabinet id=tall at (0,0) size 915x650 clear front 900 ${STACK} }\n  place kit() as a at (9000,9000) ${turn}`,
      );
      const { json } = planToJson(src);
      expect(json!.furniture![0]!.sections).toEqual({
        height: 2400,
        items: SECTIONS.map(({ kind, height_mm }) => ({ kind, height: height_mm })),
      });
      const back = planFromJson(JSON.parse(JSON.stringify(json)));
      expect(back.diagnostics).toEqual([]);
      expect(compile(back.source!).svg).toBe(compile(src).svg);
      expect(describePlan(back.source!).furniture).toEqual(describePlan(src).furniture);
    },
  );

  it("checks a Plan JSON row before it prints one", () => {
    const paths = (sections: unknown, more: object = { x: 0, y: 0, width: 600, height: 600 }) =>
      planFromJson({
        version: 1,
        plan: "J",
        rooms: [],
        walls: [],
        openings: [],
        furniture: [{ category: "larder", ...more, sections }],
      } as never).diagnostics.map((d) => /\/furniture\/0(\S*?):? /.exec(d.message)?.[1]);
    const oven = { kind: "oven", height: 600 };
    expect(paths({ height: 600, items: [oven] })).toEqual([]);
    const ring = [0, 600].flatMap((y) => [
      { x: 0, y },
      { x: 600 - y, y },
    ]);
    for (const [sections, path, more] of [
      [[oven], "/sections"],
      [{ items: [oven] }, "/sections/height"],
      [{ height: 0, items: [oven] }, "/sections/height"],
      [{ height: 600 }, "/sections/items"],
      [{ height: 600, items: [] }, "/sections/items"],
      [{ height: 600, items: Array(25).fill(oven) }, "/sections/items"],
      [{ height: 600, items: ["oven"] }, "/sections/items/0"],
      [{ height: 600, items: [oven, { ...oven, kind: "oven height 9 }" }] }, "/sections/items/1/kind"],
      [{ height: 600, items: [{ ...oven, height: "600" }] }, "/sections/items/0/height"],
      [{ height: 600, items: [oven] }, "/sections", { polygon: ring }],
    ] as const)
      expect(paths(sections, more), JSON.stringify(sections)).toContain(path);
    // Whether the heights add up is the compiler's to say, of the plan it prints.
    const short = planFromJson({
      version: 1,
      plan: "J",
      rooms: [],
      walls: [],
      openings: [],
      furniture: [
        { category: "larder", x: 0, y: 0, width: 600, height: 600, sections: { height: 900, items: [oven] } },
      ],
    } as never);
    expect(said(short.source!).map((e) => e[0])).toEqual(["E_FURN_SECTIONS"]);
  });

  it("is named by `impact` when a height in it changes, or the whole block goes", () => {
    const changed = (to: string) => impact(kitchen(), to).changed.map((c) => c.detail);
    const swapped = kitchen(STACK.replace("drawer height 300 oven height 600", "drawer height 400 oven height 500"));
    const was = "2400 mm (drawer 300, oven 600, microwave 450, cabinet 1050)";
    expect(changed(swapped)).toEqual([`sections ${was} → 2400 mm (drawer 400, oven 500, microwave 450, cabinet 1050)`]);
    expect(changed(kitchen(""))).toEqual([`sections ${was} → none`]);
    // The same heights written as sums are no change.
    expect(changed(kitchen(STACK.replace("600", "600.1 - 0.1").replace("2400", "24 * 100")))).toEqual([]);
  });
});
