/**
 * `furniture <kind> back (x,y)… depth <mm> [side left|right]` (RM9.1115, #2836): the outline, what is refused, and what
 * reads and writes it. The numbers are those of `docs/plans/product-roadmap/design/worktop-back-line.md`.
 */
import { describe as group, expect, it } from "vitest";
import { scaleSource } from "../src/cli/transform.js";
import { compareScaled } from "../src/cli/transform-check.js";
import { compile, describe, format, impact, parse, planFromJson, planToJson } from "../src/index.js";
import type { FurnitureSummary } from "../src/describe.js";

const plan = (body: string, head = ""): string => `plan "P" {\n units mm\n ${head}\n ${body}\n}`;
const line = (rest: string, kind = "worktop"): string => `furniture ${kind} back ${rest}`;
const pieces = (source: string): FurnitureSummary[] => describe(source).furniture ?? [];
const only = (source: string): FurnitureSummary => {
  expect(compile(source).diagnostics).toEqual([]);
  const all = pieces(source);
  expect(all).toHaveLength(1);
  return all[0]!;
};
const text = (ps: readonly { x: number; y: number }[] | undefined): string =>
  (ps ?? []).map((p) => `(${p.x},${p.y})`).join(" ");
const fronts = (f: FurnitureSummary): string[] =>
  f.fronts!.map((r) => `${text([r.from, r.to])} ${r.facing.x},${r.facing.y}`);
const area = (ps: readonly { x: number; y: number }[]): number =>
  Math.abs(ps.reduce((n, p, i) => n + p.x * ps[(i + 1) % ps.length]!.y - p.y * ps[(i + 1) % ps.length]!.x, 0)) / 2e6;
const errors = (source: string): string[] =>
  compile(source).diagnostics.map((d) => [d.code, d.message, ...(d.hints ?? [])].join(" | "));
const drawing = (source: string): string => compile(source).svg;

group("the outline", () => {
  it.each([
    [
      "an L worktop",
      "(100,2700) (100,100) (3700,100) depth 600",
      "(100,2700) (100,100) (3700,100) (3700,700) (700,700) (700,2700)",
      3.36,
      ["(700,2700) (700,700) 1,0", "(700,700) (3700,700) 0,1"],
    ],
    [
      "a corner sofa's shape",
      "(100,1700) (100,100) (2700,100) depth 900",
      "(100,1700) (100,100) (2700,100) (2700,1000) (1000,1000) (1000,1700)",
      2.97,
      ["(1000,1700) (1000,1000) 1,0", "(1000,1000) (2700,1000) 0,1"],
    ],
    [
      "a U-shaped kitchen",
      "(100,2500) (100,100) (3700,100) (3700,2500) depth 600",
      "(100,2500) (100,100) (3700,100) (3700,2500) (3100,2500) (3100,700) (700,700) (700,2500)",
      4.32,
      ["(700,2500) (700,700) 1,0", "(700,700) (3100,700) 0,1", "(3100,700) (3100,2500) -1,0"],
    ],
    [
      "the narrower U",
      "(100,2500) (100,100) (3100,100) (3100,2500) depth 600",
      "(100,2500) (100,100) (3100,100) (3100,2500) (2500,2500) (2500,700) (700,700) (700,2500)",
      3.96,
      ["(700,2500) (700,700) 1,0", "(700,700) (2500,700) 0,1", "(2500,700) (2500,2500) -1,0"],
    ],
    [
      // A Z bends inward at one end of its middle segment and outward at the other, so that front keeps its length.
      "a Z",
      "(100,100) (1700,100) (1700,1700) (3300,1700) depth 600",
      "(100,100) (1700,100) (1700,1700) (3300,1700) (3300,2300) (1100,2300) (1100,700) (100,700)",
      2.88,
      ["(100,700) (1100,700) 0,1", "(1100,700) (1100,2300) -1,0", "(1100,2300) (3300,2300) 0,1"],
    ],
  ])("%s", (_, written, outline, m2, edges) => {
    const f = only(plan(line(written, "hutch")));
    expect(text(f.polygon)).toBe(outline);
    expect(area(f.polygon!)).toBeCloseTo(m2, 9);
    expect(fronts(f)).toEqual(edges);
  });

  it("is the same floor and the same drawing from the other end with the other side", () => {
    const [a, b] = [
      "(100,2700) (100,100) (3700,100) depth 600",
      "(3700,100) (100,100) (100,2700) depth 600 side right",
    ].map((w) => plan(line(w)));
    const [f, g] = [only(a!), only(b!)];
    const sorted = (x: FurnitureSummary) => [...x.polygon!].sort((p, q) => p.x - q.x || p.y - q.y);
    expect(sorted(g)).toEqual(sorted(f));
    expect(g.fronts!.map(({ from, to, facing }) => ({ from: to, to: from, facing })).reverse()).toEqual(f.fronts);
    // The same lines, whichever end each is drawn from.
    const marks = (s: string): string[] =>
      [...s.matchAll(/<line x1="([^"]+)" y1="([^"]+)" x2="([^"]+)" y2="([^"]+)"/g)]
        .map(([, x1, y1, x2, y2]) => [`${x1},${y1}`, `${x2},${y2}`].sort().join(" "))
        .sort();
    expect(marks(drawing(a!)).length).toBeGreaterThan(8);
    expect(marks(drawing(b!))).toEqual(marks(drawing(a!)));
  });

  it("is no change, nor one a lock refuses, written from the other end with the other side", () => {
    const to = (before: string, after: string) => {
      const r = impact(
        ...([before, after].map((w) => plan(line(w).replace("worktop", "worktop id=u"))) as [string, string]),
        {
          lock: ["u"],
        },
      );
      return [r.changed.length, r.lock?.ok];
    };
    for (const [one, other, moved] of [
      [
        "(100,2700) (100,100) (3700,100) depth 600",
        "(3700,100) (100,100) (100,2700) depth 600 side right",
        "(3700,100) (100,100) (100,2800) depth 600 side right",
      ],
      [
        "(100,2500) (100,100) (3700,100) (3700,2500) depth 600",
        "(3700,2500) (3700,100) (100,100) (100,2500) depth 600 side right",
        "(3700,2500) (3700,100) (100,100) (100,2500) depth 650 side right",
      ],
    ] as const) {
      expect(to(one, other)).toEqual([0, true]);
      expect(to(other, one)).toEqual([0, true]);
      expect(to(one, moved)).toEqual([1, false]);
    }
    // The same line with the piece on its other side is another piece.
    expect(
      to("(900,2700) (900,900) (3700,900) depth 600", "(900,2700) (900,900) (3700,900) depth 600 side right"),
    ).toEqual([1, false]);
  });

  it.each([
    ["a depth with its unit", "", "worktop back (0,0) (2000,0) depth 8mm", "", []],
    ["a name bound to one", "let d = 8mm", "worktop back (0,0) (2000,0) depth d", "", []],
    ["metres", "", "worktop back (0,0) (2000,0) depth 0.6", "", ["If you meant metres, write `depth 600`."]],
    [
      "a name of metres",
      "let d = 0.6",
      "worktop back (0,0) (2000,0) depth d",
      "",
      ["If you meant metres, write millimetres where this value is set."],
    ],
    ["feet", "", "worktop back (0,0) (2000,0) depth 2", "units ft", ["If you meant feet, write `depth 2ft`."]],
    ["inches", "", "worktop back (0,0) (2000,0) depth 9", "units in", ["If you meant inches, write `depth 9in`."]],
  ])("reads %s as `width` and `size` are read", (_, head, piece, units, hints) => {
    const source = (p: string) => plan(`furniture ${p}`, head).replace("units mm", units || "units mm");
    const metres = (p: string) =>
      compile(source(p)).diagnostics.flatMap((d) => (d.code === "W_LENGTH_IN_METRES" ? (d.hints ?? []) : []));
    expect(metres(piece)).toEqual(hints);
    // Followed, the hint is not given again.
    const clause = /`(depth [^`]+)`/.exec(hints[0] ?? "")?.[1];
    if (clause) expect(metres(piece.replace(/depth \S+/, clause))).toEqual([]);
  });

  it.each([
    ["(700,100) (3700,100) depth 600", "at (700,100) size 3000x600"],
    ["(4000,700) (4000,3700) depth 600", "at (3400,700) size 600x3000 rotate 90"],
    ["(3700,4000) (700,4000) depth 600", "at (700,3400) size 3000x600 rotate 180"],
    ["(100,3700) (100,700) depth 600", "at (100,700) size 600x3000 rotate 270"],
    ["(3700,100) (700,100) depth 600 side right", "at (700,100) size 3000x600"],
  ])("one segment is the rectangle in its place: %s", (back, rectangle) => {
    for (const kind of ["worktop", "counter", "hutch"]) {
      const tail = 'label "A" clear front 900';
      const [a, b] = [plan(`${line(back, kind)} ${tail}`), plan(`furniture ${kind} ${rectangle} ${tail}`)];
      expect(drawing(a)).toBe(drawing(b));
      const { back: _b, fronts: edges, ...rest } = only(a);
      expect(rest).toEqual(only(b));
      expect(edges).toHaveLength(1);
    }
  });

  it("drops a point in the middle of a straight run, and one written twice", () => {
    const f = only(plan(line("(100,2700) (100,1500) (100,100) (100,100) (1900,100) (3700,100) depth 600")));
    expect(text(f.back!.points)).toBe("(100,2700) (100,100) (3700,100)");
    expect(f.polygon).toEqual(only(plan(line("(100,2700) (100,100) (3700,100) depth 600"))).polygon);
  });

  it("is its outline alone for a host that draws the furniture itself, from the first point of the line", () => {
    const source = plan(line("(100,2700) (100,100) (3700,100) depth 600"));
    const { svg, diagnostics } = compile(source, { plainFurniture: true });
    expect(diagnostics).toEqual([]);
    expect(svg.match(/<g id="A-FURN".*?<\/g>/s)![0].match(/<(?!g|\/)[^>]*>/g)).toEqual([
      expect.stringContaining('points="100,2700 100,100 3700,100 3700,700 700,700 700,2700"'),
    ]);
  });

  it("follows `grid` and reads feet and inches, sums and names", () => {
    const on = "(103,2703) (97,97) (3698,103) depth 600";
    expect(text(only(plan(line(on), "grid 50")).back!.points)).toBe("(100,2700) (100,100) (3700,100)");
    const source = plan(`let back = 100\n let depth = 2ft\n ${line("(back,8ft) (back,back) (12ft,back) depth depth")}`);
    const f = pieces(source)[0]!;
    // A length in feet is what it is in a `size` or an `at`.
    const r = planToJson(plan("furniture hutch at (12ft,8ft) size 2ft x 2ft")).json!.furniture![0]!;
    expect(f.back!.depth).toBe(r.width);
    expect(f.back!.depth).toBeCloseTo(609.6, -1);
    expect([f.back!.points[2]!.x, f.back!.points[0]!.y]).toEqual([r.x, r.y]);
  });

  it("repeats in a `for`, and moves with each of the eight turns of a component", () => {
    const loop = plan(`for i in 0..3 { ${line("(i*5000,2700) (i*5000,100) (i*5000+3600,100) depth 600")} }`);
    expect(pieces(loop).map((f) => f.polygon![0]!.x)).toEqual([0, 5000, 10000]);
    const own = "(100,2700) (100,100) (3700,100) depth 600 clear front 1000";
    const seen = new Set<string>();
    for (const turn of [0, 90, 180, 270])
      for (const mirror of ["", "mirror x"]) {
        const f = only(
          `plan "P" {\n units mm\n component k() { ${line(own)} }\n place k() as a at (9000,9000) ${turn ? `rotate ${turn}` : ""} ${mirror}\n}`,
        );
        expect(f.back!.side).toBe(mirror ? "right" : "left");
        expect(area(f.polygon!)).toBeCloseTo(3.36, 9);
        // Written out at the top of a plan, its own points and side give the same piece.
        const flat = only(plan(line(`${text(f.back!.points)} depth 600 side ${f.back!.side} clear front 1000`)));
        expect({ ...flat, id: f.id, component: "k", instance: "a" }).toEqual(f);
        seen.add(text(f.polygon));
      }
    expect(seen.size).toBe(8);
  });
});

group("what is refused", () => {
  it.each([
    [
      "(100,2500) (100,100) (3100,100) (3921,2355) depth 600",
      "E_FURN_BACK | The third segment of this back line leans by 20 degrees. For now each segment runs straight across or straight down the page. Write its last point as (3100,2355), or draw the piece with `polygon`.",
    ],
    [
      "(100,2500) (100,100) (1300,100) (1300,2500) depth 600",
      "E_FURN_BACK | The second segment is 1200 mm long. With a depth of 600 mm and a bend inward at both ends, it has to be longer than 1200 mm. | Make it longer, or write a `depth` under 600 mm.",
    ],
    [
      "(0,0) (1000,0) (400,0) depth 600",
      "E_FURN_BACK | The second segment of this back line turns straight back along the one before it. | Leave out the point it turns at, or move it so that the line bends at a right angle.",
    ],
    ["(0,0) (0,0) depth 600", "E_FURN_BACK | A back line needs two points that stand apart."],
    ["(0,0) (1000,0) depth 0", "E_FURN_BACK | `depth` has to be more than 0 mm."],
    [
      "(0,0) (3000,0) (3000,3000) (0,3000) (0,300) depth 200",
      undefined, // a ring all but closed is fine while its ends stand apart
    ],
    [
      "(0,0) (3000,0) (3000,3000) (0,3000) (0,100) depth 200",
      "E_FURN_BACK | The first and the fourth segment of this back line meet away from a shared corner, so the piece would lie over itself. | Leave more than 200 mm between them, or draw two pieces.",
    ],
    [
      "(0,0) (2000,0) (2000,2000) (4000,2000) (4000,4000) (6000,4000) (6000,6000) depth 300",
      "E_FURN_BACK | This back line has 6 segments. It can have 5 at most. | Draw it as two pieces that meet, or draw the piece with `polygon`.",
    ],
  ])("%s", (written, message) => {
    expect(errors(plan(line(written)))).toEqual(message === undefined ? [] : [message]);
  });

  it("says how far apart two parts that meet have to be, and that much is enough", () => {
    for (const [far, near, most, side = "", pair = ""] of [
      // The last segment faces the fourth: each reaches one depth into the gap between them.
      [(n: number) => `(0,0) (3000,0) (3000,3000) (1000,3000) (1000,${n}) (0,${n})`, 1200, 1210],
      // The last segment has its back to the first: only the first reaches out.
      [(n: number) => `(0,0) (3000,0) (3000,3000) (0,3000) (0,${n})`, 600, 610],
      // The same two arms from the other end, where the first pair that crosses is another one.
      [
        (n: number) => `(300,${n}) (1000,${n}) (1000,3000) (3000,3000) (3000,0) (0,0)`,
        1200,
        1210,
        " side right",
        "The first and the fifth segment",
      ],
    ] as const) {
      const met = errors(plan(line(`${far(near)} depth 600${side}`)))[0]!;
      const figure = Number(met.match(/Leave more than (\d+) mm/)?.[1]);
      expect(figure, met).toBe(near);
      expect(met).toContain(pair);
      expect(errors(plan(line(`${far(most)} depth 600${side}`)))).toEqual([]);
    }
  });

  it("takes a middle segment a little longer than twice the depth", () => {
    const f = only(plan(line("(100,2500) (100,100) (1350,100) (1350,2500) depth 600")));
    expect(fronts(f)[1]).toBe("(700,700) (750,700) 0,1");
  });

  it("gives points that compile, for each segment that leans", () => {
    for (const written of [
      "(100,2500) (100,100) (3100,100) (3921,2355)",
      "(100,2500) (300,100) (3100,100) (3100,2500)",
      "(0,0) (2000,150)",
    ]) {
      const [said] = errors(plan(line(`${written} depth 600`)));
      const whole = said!.match(/`(back \([^`]*)`/)?.[1];
      const last = said!.match(/last point as (\([^)]*\))/)?.[1];
      const again = whole ?? `back ${written.replace(/\([^)]*\)$/, last!)}`;
      expect(errors(plan(`furniture worktop ${again} depth 600`)), again).toEqual([]);
    }
  });

  it("refuses a sofa and every other catalogued kind, and says which work", () => {
    for (const kind of ["sofa", "couch", "sofa_l", "stove", "upper_cabinet", "bookshelf", "bed"]) {
      const [said, ...more] = errors(plan(line("(100,2700) (100,100) (3700,100) depth 600", kind)));
      expect(said, kind).toContain(`(\`${kind}\`) cannot be drawn from its back line yet`);
      expect(said, kind).toContain(
        "`back` works for `worktop` and `counter`, and for a word that is not a catalogued kind",
      );
      expect(more, kind).toEqual([]);
    }
    expect(errors(plan(line("(0,0) (900,0) depth 600", "sofa")))[0]).toContain("write `sofa_l at");
  });

  it("names a misspelt kind, with a fix only where the kind is drawn so", () => {
    const near = (kind: string) => compile(plan(line("(0,0) (900,0) depth 600", kind))).diagnostics[0]!;
    expect(near("worktap")).toMatchObject({
      code: "W_UNKNOWN_FURNITURE",
      fixes: [{ edits: [{ newText: "worktop" }] }],
    });
    expect(near("wardrob")).toMatchObject({ code: "W_UNKNOWN_FURNITURE" });
    expect(near("wardrob").fixes).toBeUndefined();
    expect(near("wardrob").hints![0]).toContain("`wardrobe` cannot be drawn from its back line yet");
  });

  it("refuses the clauses it takes the place of, once each, and reads the rest of the plan", () => {
    for (const [clause, word] of [
      ["size 900x600", "size"],
      ["rotate 90", "rotate"],
      ["facing t", "facing"],
      ["mirror", "mirror"],
      ["at (0,0)", "at"],
      ["polygon (0,0) (1,0) (1,1)", "polygon"],
      ["against wall w offset 30 side left", "against"],
      ["centered", "centered"],
      ["anchor top flush inset 20", "anchor"],
      ["seating top stools 2 overhang 300", "seating"],
      ["sections height 900 { drawer height 900 }", "sections"],
    ]) {
      const source = plan(
        `${line("(0,0) (900,0) depth 600")} ${clause}\n furniture table id=t at (0,2000) size 900x900`,
      );
      const found = compile(source).diagnostics.filter((d) => d.severity === "error");
      expect(
        found.map((d) => d.code),
        clause,
      ).toEqual(["E_FURN_BACK"]);
      expect(found[0]!.message, clause).toContain(`\`${word}\` cannot be written with \`back\``);
      const { start, end } = found[0]!.span!;
      const without = source.slice(0, start) + source.slice(end);
      expect(compile(without).diagnostics, clause).toEqual([]);
    }
  });

  it("names the open end a side clear is asked at", () => {
    const said = (rest: string): string => errors(plan(line(`(100,2700) (100,100) (3700,100) depth 600 ${rest}`)))[0]!;
    expect(said("clear left 600")).toContain("the open end at the first point");
    expect(said("clear right 600")).toContain("the open end at the last point");
    expect(said("side right clear left 600")).toContain("the open end at the last point");
    expect(said("clear sides 600")).toContain("E_FURN_CLEAR");
    expect(said("clear front 600 clear corners")).toContain("E_FURN_CLEAR");
  });

  it("returns a diagnostic for a point that is no place, and for a bad ending", () => {
    for (const rest of ["(1/0,0) (900,0) depth 600", "(0,0) (99999999999,0) depth 600", "(0,0) (900,0) depth 1/0"]) {
      const found = compile(plan(line(rest))).diagnostics;
      expect(found.length, rest).toBeGreaterThan(0);
      expect(JSON.stringify(found), rest).not.toMatch(/NaN|Infinity/);
    }
    expect(errors(plan(line("(0,0) (900,0)")))[0]).toContain("needs its depth after the points");
    expect(errors(plan(line("(0,0) (900,0) depth 600 side up")))[0]).toContain(
      "Expected `left` or `right` after `side`",
    );
  });
});

group("what reads and writes it", () => {
  const U = line(
    '(100,2500) (100,100) (3700,100) (3700,2500) depth 600 side left label "Cuisine 廚房" clear front 1000',
  );

  it("formats to itself, and keeps `side` only where it is written", () => {
    for (const written of [U, U.replace(" side left", "")]) {
      const once = format(plan(written));
      expect(format(once)).toBe(once);
      expect(describe(once)).toEqual(describe(plan(written)));
      expect(once.includes("side left")).toBe(written.includes("side left"));
    }
    expect(parse(plan(U)).diagnostics).toEqual([]);
  });

  it("goes to Plan JSON and back", () => {
    for (const written of [
      U,
      line("(3700,100) (700,100) depth 600 side right"),
      line("(0,900) (0,0) depth 600", "hutch"),
    ]) {
      const source = plan(written);
      const { json } = planToJson(source);
      const row = json!.furniture![0]!;
      expect(row.back).toEqual(pieces(source)[0]!.back!.points);
      expect(row).not.toHaveProperty("mirror");
      const back = planFromJson(json);
      expect(back.diagnostics).toEqual([]);
      expect(drawing(back.source!)).toBe(drawing(source));
      expect(planToJson(back.source!).json).toEqual(json);
    }
  });

  it("keeps the back line where an edited outline disagrees, and says so", () => {
    const { json } = planToJson(plan(U));
    const row = json!.furniture![0]!;
    row.polygon![0]!.y = 2600;
    const back = planFromJson(json);
    expect(back.diagnostics.map((d) => [d.severity, d.code])).toEqual([["warning", "W_JSON_IGNORED_FIELD"]]);
    expect(back.diagnostics[0]!.message).toContain("`back` draws another outline");
    expect(pieces(back.source!)[0]!.polygon).toEqual(pieces(plan(U))[0]!.polygon);
    row.polygon = undefined as never;
    delete row.polygon;
    row.back![0]!.y = row.back![3]!.y = 2600;
    for (const key of ["x", "y", "width", "height"] as const) delete row[key];
    const edited = planFromJson(json);
    expect(edited.diagnostics).toEqual([]);
    expect(pieces(edited.source!)[0]!.polygon![0]).toEqual({ x: 100, y: 2600 });
  });

  it("refuses in Plan JSON what the clause refuses", () => {
    const row = { category: "worktop", back: [{ x: 0, y: 0 }], depth: -1, side: "up", mirror: true };
    const paths = planFromJson({ furniture: [row] }).diagnostics.map((d) => d.message);
    for (const key of ["back", "depth", "side", "mirror"])
      expect(
        paths.some((m) => m.includes(`/furniture/0/${key}`)),
        key,
      ).toBe(true);
    const lone = { category: "worktop", x: 0, y: 0, width: 900, height: 600, depth: 600 };
    // `depth` beside no `back` is what it was before the form: a key nothing reads.
    const read = planFromJson({ furniture: [lone] });
    expect(read.diagnostics.map((d) => [d.code, d.severity])).toEqual([["W_JSON_UNKNOWN_KEY", "warning"]]);
    expect(read.source).toContain("size 900x600");
  });

  it("scales its points and leaves its depth", () => {
    const out = scaleSource(plan(line("(100,2700) (100,100) (3700,100) depth 600 side left")), "0.5");
    if (!("source" in out)) throw new Error(JSON.stringify(out));
    expect(out.source).toContain("back (50,1350) (50,50) (1850,50) depth 600 side left");
  });

  it("passes the check before a scaled plan is written, and only with its line scaled and its depth kept", () => {
    for (const [back, scale] of [
      ["(100,2700) (100,100) (3700,100) depth 600", 0.5],
      ["(100,2700) (100,100) (3700,100) depth 600", 2],
      ["(100,100) (1700,100) (1700,1700) (3300,1700) depth 600 side right", 0.5],
      ["(3700,4000) (700,4000) depth 600", 0.5],
      ["(100,3700) (100,700) depth 600", 1.5],
    ] as const) {
      const before = plan(line(back));
      const out = scaleSource(before, String(scale));
      if (!("source" in out)) throw new Error(JSON.stringify(out));
      expect(compareScaled(before, out.source, scale), back).toMatchObject({ ok: true, compared: 1 });
      const check = (from: RegExp | string, to: string) => compareScaled(before, out.source.replace(from, to), scale);
      expect(check("depth 600", "depth 500"), back).toMatchObject({ ok: false, reason: "fixed-changed" });
      expect(check(/back \((\d+),/, "back (1$1,"), back).toMatchObject({ ok: false });
    }
    const before = plan(line("(100,2700) (100,100) (3700,100) depth 600"));
    const moved = before.replace("(3700,100)", "(1900,50)").replace("(100,2700) (100,100)", "(50,1350) (50,50)");
    expect(compareScaled(before, moved, 0.5)).toMatchObject({ ok: false, reason: "not-uniform" });
  });

  it("still takes the word as a name, a kind and a variable", () => {
    const source = plan(
      "let back = 900\n furniture back at (0,0) size back x 600\n room id=back at (0,3000) size 4000x3000",
    );
    expect(compile(source).diagnostics.filter((d) => d.severity === "error")).toEqual([]);
    expect(format(format(source))).toBe(format(source));
  });
});
