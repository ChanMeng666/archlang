/** A plan DXF read by named layers and blocks, and a survey mesh held against its record (AF149). */
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { compile, describe, lint } from "../src/index.js";
// @ts-expect-error plain Node example outside the TypeScript program
import * as tool from "../tools/editor-host/interchange/cad-window.mjs";
// @ts-expect-error plain Node example outside the TypeScript program
import { compareInput } from "../tools/editor-host/interchange/compare-input.mjs";

const { readCad, main } = tool;
type Json = any;
type P = [number, number];
const dir = "tools/editor-host/interchange/";
const text = (name: string) => readFileSync(name, "utf8").replaceAll("\r\n", "\n");
const names: Json = JSON.parse(text(`${dir}cad-layers.json`));
const named = (more: Json) => ({ ...names, ...more });
/** The same known length where one unit of the file is `1 / k` mm. */
const scaled = (k: number) => named({ known: { from: [0, 0], to: [6200 * k, 0], mm: 6200 } });

// ---- Small drawings written out by hand ----

let handle = 0;
const tags = (type: string, layer: string, ...rest: [number, string | number][]) =>
  [[0, type], [5, (++handle + 256).toString(16).toUpperCase()], [8, layer], ...rest]
    .map(([code, value]) => `${code}\n${value}\n`)
    .join("");
const line = (layer: string, a: P, b: P, ...more: [number, string | number][]) =>
  tags("LINE", layer, [10, a[0]], [20, a[1]], [11, b[0]], [21, b[1]], ...more);
const poly = (layer: string, points: P[], flag = 1, bulge = 0) =>
  tags(
    "LWPOLYLINE",
    layer,
    [70, flag],
    ...points.flatMap(([x, y], i): [number, number][] => [
      [10, x],
      [20, y],
      ...(bulge && i === 0 ? [[42, bulge] as [number, number]] : []),
    ]),
  );
const insert = (name: string, at: P, ...more: [number, string | number][]) =>
  tags("INSERT", "A-GLAZ", [2, name], [10, at[0]], [20, at[1]], ...more);
const block = (name: string, body: string, base: P = [0, 0], flag = 0) =>
  tags("BLOCK", "0", [2, name], [70, flag], [10, base[0]], [20, base[1]]) + body + tags("ENDBLK", "0");
const file = (entities: string, blocks = "", unit: number | null = 4, tables = "") =>
  `0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n${unit === null ? "" : `9\n$INSUNITS\n70\n${unit}\n`}0\nENDSEC\n` +
  `${tables}0\nSECTION\n2\nBLOCKS\n${blocks}0\nENDSEC\n0\nSECTION\n2\nENTITIES\n${entities}0\nENDSEC\n0\nEOF\n`;

/** The outside is 6200 × 4200 and every wall 200, so the axes are 6000 × 4000. `k` is the size of the unit. */
const outer = (k = 1): P[] => [
  [0, 0],
  [6200 * k, 0],
  [6200 * k, 4200 * k],
  [0, 4200 * k],
]; // prettier-ignore
const inner = (k = 1): P[] => [
  [200 * k, 200 * k],
  [6000 * k, 200 * k],
  [6000 * k, 4000 * k],
  [200 * k, 4000 * k],
]; // prettier-ignore
const shell = (k = 1) => poly("A-WALL", outer(k)) + poly("A-WALL", inner(k));
/** Glass lines 1200 long over the wall's 200, from the left jamb on the inner face, moved by `d`. */
const panes = (k = 1, d: P = [0, 0], layer = "A-GLAZ") =>
  [0, 100, 200].map((y) => line(layer, [d[0] * k, (d[1] + y) * k], [(d[0] + 1200) * k, (d[1] + y) * k])).join("");
const win = (k = 1) => block("WIN-12", panes(k));
const good = () => file(shell() + insert("WIN-12", [1700, 4000]), win());

const plan = (body: string) => body.split("\n").filter((l) => /^ {2}(wall|window) /.test(l));
const four = [
  "  wall id=side_1 exterior thickness 200 { (100,-4100) (6100,-4100) }",
  "  wall id=side_2 exterior thickness 200 { (6100,-4100) (6100,-100) }",
  "  wall id=side_3 exterior thickness 200 { (6100,-100) (100,-100) }",
  "  wall id=side_4 exterior thickness 200 { (100,-100) (100,-4100) }",
];
/** From the left jamb at 1700 and 1200 wide, the middle is at 2300, on the axis of the upper wall. */
const glass = "  window id=glass_1 at (2300,-4100) width 1200 wall side_1";
/** Nothing is added and nothing passes as settled. */
const held = (dxf: string, why: string, layers: Json = names) => {
  const report = readCad(dxf, layers);
  expect(report.settled, why).toBe(false);
  expect(JSON.stringify([report.open, report.candidates])).toContain(why);
  return report;
};
const noWindow = (report: Json) => {
  expect(report.windows).toEqual([]);
  if (report.source) expect(plan(report.source)).toEqual(four);
};

it("reads the example into a plan that compiles and passes the comparison with the printed sheet", () => {
  const out: string[] = [];
  const files = ["cad-plan.dxf", "cad-layers.json", "cad-survey.json"].map((f) => dir + f);
  expect(main(files, (s: string) => out.push(s))).toBe(0);
  const report = JSON.parse(out[0]!);
  expect(plan(report.source)).toEqual([...four, glass]);
  expect(report).toMatchObject({ settled: true, candidates: [], unit: { header: 4, mmPerUnit: 1, confirmedBy: 1 } });
  expect(report.comparison.coverage).toMatchObject({
    complete: true,
    agreed: 5,
    properties: { asked: 10, checked: 10 },
  });
  expect(compile(report.source).diagnostics).toEqual([]);
  expect(lint(report.source)).toEqual([]);
});

it("leaves it to the comparison to say that the file itself is wrong", () => {
  const survey = JSON.parse(text(`${dir}cad-survey.json`));
  const example = text(`${dir}cad-plan.dxf`);
  expect(example.split("\n10\n1700\n")).toHaveLength(2);
  const moved = readCad(example.replace("\n10\n1700\n", "\n10\n2000\n"), names);
  expect(moved.settled).toBe(true);
  const row = (report: Json) => compareInput(survey, report.source).objects.at(-1).properties[0];
  expect(row(moved)).toMatchObject({ property: "centre", status: "changed", offMm: 300 });
  const gone = readCad(file(shell()), names);
  expect(row(gone)).toMatchObject({ status: "not expressed", reason: "not in the draft" });
});

it("gives the same plan for millimetres, centimetres and metres, and for any insertion point", () => {
  const expected = readCad(good(), names).source;
  expect(plan(expected)).toEqual([...four, glass]);
  for (const [unit, k] of [
    [5, 0.1],
    [6, 0.001],
  ] as const) // prettier-ignore
    expect(readCad(file(shell(k) + insert("WIN-12", [1700 * k, 4000 * k]), win(k), unit), scaled(k)).source).toBe(
      expected,
    );
  // The base point of the block, and lines drawn away from it, move the window only if the insert moves.
  for (const base of [
    [600, 100],
    [1200, 0],
    [-5000, 321],
  ] as P[]) {
    const other = block("WIN-12", panes(), base);
    expect(readCad(file(shell() + insert("WIN-12", [1700 + base[0], 4000 + base[1]]), other), names).source).toBe(
      expected,
    ); // prettier-ignore
  }
  expect(readCad(good().replaceAll("\n", "\r\n"), names).source).toBe(expected);
});

it("follows nested, mirrored and turned blocks", () => {
  // The window 1700 from the left of its set. Mirrored about x = 3100 its middle goes from 2300 to 3900.
  const set = win() + block("SET", insert("WIN-12", [1700, 4000]));
  const mirrored = readCad(file(shell() + insert("SET", [6200, 0], [41, -1]), set), names);
  expect(plan(mirrored.source)).toEqual([...four, glass.replace("2300", "3900")]);
  // Upside down it is in the lower wall, which runs from right to left.
  const below = readCad(file(shell() + insert("SET", [0, 4200], [42, -1]), set), names);
  expect(plan(below.source).at(-1)).toBe("  window id=glass_1 at (2300,-100) width 1200 wall side_3");
  // All of it, turned a quarter to the left: a point (x, y) of the file goes to (-y, x).
  const house = win() + block("HOUSE", shell() + insert("WIN-12", [1700, 4000]));
  const turned = readCad(file(insert("HOUSE", [0, 0], [50, 90]), house), names);
  expect(plan(turned.source)).toEqual([
    "  wall id=side_1 exterior thickness 200 { (-4100,-6100) (-100,-6100) }",
    "  wall id=side_2 exterior thickness 200 { (-100,-6100) (-100,-100) }",
    "  wall id=side_3 exterior thickness 200 { (-100,-100) (-4100,-100) }",
    "  wall id=side_4 exterior thickness 200 { (-4100,-100) (-4100,-6100) }",
    "  window id=glass_1 at (-4100,-2300) width 1200 wall side_4",
  ]);
});

it("keeps the window on the wall at any angle, mirrored or not", () => {
  const house = win() + block("HOUSE", shell() + insert("WIN-12", [1700, 4000]));
  for (const deg of [0.01, 1, 30, 44.9, 45, 45.1, 137, 200, 359.99])
    for (const mirror of [1, -1]) {
      const [cos, sin] = [Math.cos((deg * Math.PI) / 180), Math.sin((deg * Math.PI) / 180)];
      const report = readCad(file(insert("HOUSE", [0, 0], [41, mirror], [50, deg]), house), names);
      expect(report.settled, `${deg} ${mirror}`).toBe(true);
      const at = ([x, y]: P): P => [x * mirror * cos - y * sin, -(x * mirror * sin + y * cos)];
      const [w] = report.windows;
      const want = at([2300, 4100]);
      expect(Math.hypot(w.centreMm[0] - want[0], w.centreMm[1] - want[1]), `${deg} ${mirror}`).toBeLessThan(0.002);
      expect(w.widthMm).toBeCloseTo(1200, 2);
      expect(compile(report.source).diagnostics).toEqual([]);
    }
});

it("tells two inserts of one block apart, and holds back what one name cannot settle", () => {
  const narrow = insert("WIN-12", [5000, 0], [41, 0.5]);
  const two = readCad(file(shell() + insert("WIN-12", [1700, 4000]) + narrow, win()), names);
  expect(plan(two.source).slice(4)).toEqual([glass, "  window id=glass_2 at (5300,-100) width 600 wall side_3"]);
  // Side by side without a gap they are still two.
  const row = readCad(file(shell() + [1700, 2900].map((x) => insert("WIN-12", [x, 4000])).join(""), win()), names);
  expect(row.windows.map((w: Json) => w.centreMm[0])).toEqual([2300, 3500]);
  const copy = insert("WIN-12", [1700, 4000]);
  const twice = held(file(shell() + copy + copy, win()), "another window stands in the same place");
  noWindow(twice);
  expect(twice.candidates).toHaveLength(2);
  expect(twice.candidates[0]).toMatchObject({ on: "side_1", centreMm: [2300, -4100], widthMm: 1200 });
  // Names compare without case, so these are two definitions of one block.
  const double = win() + block("win-12", panes(0.5));
  noWindow(held(file(shell() + copy, double), "defines the block WIN-12 twice"));
});

it("draws nothing while the unit is unknown or contradicted", () => {
  const body = shell() + insert("WIN-12", [1700, 4000]);
  for (const [unit, why] of [
    [null, "$INSUNITS is null"],
    [0, "$INSUNITS is 0"],
    [14, "a unit that is not read here"],
  ] as const) {
    const report = held(file(body, win(), unit), why);
    expect(report.source).toBeNull();
    expect(report.candidates.map((c: Json) => c.what)).toEqual(["wall", "window"]);
    expect(report.candidates[1]).toMatchObject({ boxInFile: [1700, 4000, 2900, 4200], blocks: ["WIN-12"] });
  }
  expect(plan(readCad(file(body, win(), 0), named({ unit: "mm" })).source)).toEqual([...four, glass]);
  expect(held(good(), "the header says mm and the layers file says m", named({ unit: "m" })).source).toBeNull();
  // A header left at the value of a template.
  const unsure = named({ known: null });
  expect(held(file(body, win(), 6), "the known length of 6200 mm is 6200000 mm in the file").source).toBeNull();
  expect(held(file(body, win(), 6), "200000 mm thick", unsure).source).toBeNull();
  // Centimetres under a header in inches: the walls come out 508 mm thick, which is no reason to stop.
  const inches = file(shell(0.1) + insert("WIN-12", [170, 400]), win(0.1), 1);
  expect(held(inches, "no known length confirms the unit", unsure).source).toContain("thickness 508");
  expect(held(inches, "the known length of 6200 mm is 15748 mm", scaled(0.1)).source).toBeNull();
  held(good(), "no known length confirms the unit", unsure);
  const { known: _, ...without } = names;
  held(good(), "no known length confirms the unit", without);
  const k = 0.001;
  const metres = (unit: number, printed: string) =>
    file(
      shell(k) +
        insert("WIN-12", [1.7, 4]) +
        tags("DIMENSION", "A-DIMS", [70, 0], [1, printed], [13, 0], [23, 0], [14, 6.2], [24, 0]), // prettier-ignore
      win(k),
      unit,
    );
  expect(readCad(metres(6, "6200"), unsure)).toMatchObject({ settled: true, unit: { confirmedBy: 1 } });
  // 6.20 is right in any unit, so it confirms none.
  expect(held(metres(6, "6.20"), "no known length confirms the unit", unsure).unit.confirmedBy).toBe(0);
  expect(held(metres(6, "6500"), "prints 6500 over 6200 mm", unsure).source).toBeNull();
  expect(held(metres(4, "6.20"), "0.2 mm thick", unsure).source).toBeNull();
});

it("lists what is on paper, hidden or switched off and does not draw it", () => {
  const paper: [number, number] = [67, 1];
  const title = line("A-TTLB", [0, 0], [1, 0], paper);
  const fine = readCad(file(shell() + insert("WIN-12", [1700, 4000]) + title, win()), names);
  expect(fine.settled).toBe(true);
  expect(fine.leftOut.paperSpace.rows).toEqual([{ what: "LINE on A-TTLB", count: 1 }]);
  noWindow(held(file(shell() + insert("WIN-12", [1700, 4000], paper), win()), "in paper space"));
  // Other layouts keep their entities in a block.
  noWindow(held(file(shell(), win() + block("*Paper_Space0", insert("WIN-12", [1, 1]))), "in paper space"));
  const all = shell().replaceAll("\n8\nA-WALL\n", "\n67\n1\n8\nA-WALL\n");
  expect(held(file(all, win()), "nothing is drawn on the layer A-WALL").source).toBeNull();

  const hidden = held(file(shell() + insert("WIN-12", [1700, 4000], [60, 1]), win()), "blocks are hidden");
  noWindow(hidden);
  expect(hidden.leftOut.hidden.rows).toEqual([{ what: "INSERT on A-GLAZ", count: 1 }]);
  // Hidden with the block around it, or in part. Other hidden things do not matter.
  const set = win() + block("SET", insert("WIN-12", [1700, 4000])) + block("OUTER", insert("SET", [0, 0]));
  noWindow(held(file(shell() + insert("OUTER", [0, 0], [60, 1]), set), "1 entities of the named layers or blocks"));
  const part = block("WIN-12", panes() + line("0", [1200, 0], [1500, 0], [60, 1]));
  held(file(shell() + insert("WIN-12", [1700, 4000]), part), "blocks are hidden");
  expect(readCad(file(shell() + line("A-DOOR", [0, 0], [1, 0], [60, 1])), names).settled).toBe(true);
});

const table = (...off: string[]) =>
  `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n1\n${off.map((l) => tags("LAYER", "0", [2, l], [70, 1], [62, 7])).join("")}0\nENDTAB\n0\nENDSEC\n`;
const dark = (layer: string) =>
  `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n1\n${tags("LAYER", "0", [2, layer], [70, 0], [62, -7])}0\nENDTAB\n0\nENDSEC\n`;

it("looks at the layer of every insert on the way, not only at the layer of the glass", () => {
  const on = (layer: string, entity: string) => entity.replace("\n8\nA-GLAZ\n", `\n8\n${layer}\n`);
  const window = on("A-DEMO", insert("WIN-12", [1700, 4000]));
  const nobody = held(file(shell() + window, win()), "the layer A-DEMO, which nobody named");
  const ignore = named({ ignore: ["A-DEMO"] });
  const ignored = held(file(shell() + window, win()), "the layer A-DEMO, which does not matter here", ignore);
  const off = "the layer A-DEMO is switched off or frozen";
  const frozen = held(file(shell() + window, win(), 4, table("A-DEMO")), off, ignore);
  const switched = held(file(shell() + window, win(), 4, dark("A-DEMO")), off);
  // Two blocks further out.
  const set = win() + block("SET", insert("WIN-12", [1700, 4000])) + block("OUTER", insert("SET", [0, 0]));
  const outside = held(file(shell() + on("A-DEMO", insert("OUTER", [0, 0])), set), "which nobody named");
  for (const report of [nobody, ignored, frozen, switched, outside]) {
    noWindow(report);
    expect(report.candidates).toMatchObject([{ what: "window", boxInFile: [1700, 4000, 2900, 4200] }]);
    expect(report.open[0]).toMatch(/^3 entities of the named layers: /);
  }
  // Layer 0 is a layer like any other, and so it is for the walls.
  noWindow(held(file(shell() + on("0", insert("WIN-12", [1700, 4000])), win()), "the layer 0, which nobody named"));
  const old = on("A-DEMO", insert("OLD", [0, 0]));
  expect(held(file(old, block("OLD", shell())), "which nobody named").source).toBeNull();
  // Demolished walls do not spoil the standing ones, and are still listed.
  const both = held(file(shell() + old, block("OLD", shell())), "does not matter here", ignore);
  expect(plan(both.source)).toEqual(four);
  expect(both.candidates.map((c: Json) => c.what)).toEqual(["wall"]);
});

it("draws nothing that is on a layer switched off or frozen", () => {
  const body = shell() + insert("WIN-12", [1700, 4000]);
  for (const layers of [table("A-GLAZ"), dark("A-GLAZ")]) {
    const report = held(file(body, win(), 4, layers), "A-GLAZ is switched off or frozen");
    noWindow(report);
    expect(report.candidates).toMatchObject([{ what: "window", blocks: ["WIN-12"] }]);
  }
  expect(held(file(body, win(), 4, table("A-WALL")), "A-WALL is switched off").source).toBeNull();
});

it("counts circles on any layer and leaves them open unless the layer does not matter", () => {
  // Names that do not begin with A-, as no reader of ours knows them.
  const own = { ...names, walls: "MUR", windows: { layer: "VITRAGE", blocks: ["WIN-12"] } };
  const rename = (s: string) => s.replaceAll("A-WALL", "MUR").replaceAll("A-GLAZ", "VITRAGE");
  const circle = (layer: string) => tags("CIRCLE", layer, [10, 3000], [20, 2000], [40, 150]);
  const body = rename(shell() + insert("WIN-12", [1700, 4000]));
  const blocks = rename(win());
  expect(readCad(file(body, blocks), own).settled).toBe(true);
  const column = held(file(body + circle("S-COLS"), blocks), "1 circles on the layer S-COLS are not read", own);
  expect(column.leftOut.circles.rows).toEqual([{ what: "CIRCLE on S-COLS", count: 1 }]);
  const quiet = readCad(file(body + circle("S-COLS"), blocks), { ...own, ignore: ["S-COLS"] });
  expect(quiet.settled).toBe(true);
  expect(quiet.leftOut.circles.rows).toEqual([{ what: "CIRCLE on S-COLS", count: 1 }]);
  held(file(body + circle("MUR"), blocks), "1 circles on the layer MUR", own);
  // In a block on layer 0 it is on the layer of the insert. In a window it may be part of the glass.
  const col = insert("COL", [0, 0]).replace("A-GLAZ", "S-COLS");
  held(file(body + col, blocks + block("COL", circle("0"))), "1 circles on the layer S-COLS", own);
  const round = held(file(body, block("WIN-12", rename(panes()) + circle("VITRAGE"))), "it may be longer", own);
  noWindow({ ...round, source: null });
  // On the layers the reader knows it is still said once.
  const known = held(file(shell() + circle("A-WALL")), "this kind of entity is not read");
  expect(known.open).toHaveLength(1);
  expect(known.leftOut.circles.rows).toHaveLength(1);
});

it("measures the glass of a window together with that of the blocks inside it", () => {
  const half = (from: number) => [0, 200].map((y) => line("A-GLAZ", [from, y], [from + 600, y])).join("");
  const sash = block("SASH", half(0));
  const split = block("WIN-12", half(0) + insert("SASH", [600, 0])) + sash;
  const at = insert("WIN-12", [1700, 4000]);
  expect(plan(readCad(file(shell() + at, split), names).source)).toEqual([...four, glass]);
  // All of it in blocks, and the window inserted twice, once mirrored: from 5100 back to 3900.
  const nested = block("WIN-12", insert("SASH", [0, 0]) + insert("SASH", [600, 0])) + sash;
  const two = readCad(file(shell() + at + insert("WIN-12", [5100, 4000], [41, -1]), nested), names);
  expect(two.settled).toBe(true);
  expect(two.windows.map((w: Json) => [w.centreMm[0], w.widthMm])).toEqual([
    [2300, 1200],
    [4500, 1200],
  ]); // prettier-ignore
  // A part that is not read leaves the whole window out.
  const cases: [string, string][] = [
    [block("WIN-12", half(0) + insert("SASH", [600, 0])), "its block is not in the file"],
    [block("WIN-12", half(0) + insert("SASH", [600, 0], [70, 2], [44, 300])) + sash, "it is an array"],
    [block("WIN-12", half(0) + insert("SASH", [600, 0], [230, -1])) + sash, "it is drawn from behind"],
    [block("WIN-12", half(0) + insert("SASH", [600, 0])) + block("SASH", "", [0, 0], 4), "the outside file behind"],
  ];
  for (const [blocks, why] of cases) noWindow(held(file(shell() + at, blocks), why));
  const text = block("WIN-12", tags("TEXT", "A-GLAZ", [1, "W1"]));
  noWindow(held(file(shell() + at, text), "an insert of the block WIN-12 draws no lines"));
});

it("offers loose lines as a candidate and never as a window or a wall", () => {
  const apart = held(file(shell() + panes(1, [1700, 4000])), "may be a window that was taken apart");
  noWindow(apart);
  expect(apart.candidates).toHaveLength(1);
  expect(apart.candidates[0]).toMatchObject({ on: "side_1", centreMm: [2300, -4100], widthMm: 1200 });
  const edges = (c: P[]) => c.map((p, i) => line("A-WALL", p, c[(i + 1) % 4]!)).join("");
  const lines = held(file(edges(outer()) + edges(inner()) + insert("WIN-12", [1700, 4000]), win()), "there are 0");
  expect(lines.source).toBeNull();
  expect(lines.windows).toEqual([]);
  expect(lines.candidates.map((c: Json) => c.what)).toEqual(["wall", "window"]);
  // Only one of the two faces, one of them not closed, and a third outline: which two are the walls?
  const face = poly("A-WALL", outer());
  for (const walls of [face, face + poly("A-WALL", inner(), 0), shell() + poly("A-WALL", inner(0.5))])
    expect(held(file(walls), "expected two closed outlines").source).toBeNull();
});

it("says which outside file or block is missing", () => {
  const body = shell() + insert("WIN-12", [1700, 4000]);
  noWindow(held(file(body, block("WIN-12", "", [0, 0], 4)), "the outside file behind the block WIN-12"));
  noWindow(held(file(body), "INSERT"));
  expect(held(file(body), "its block is not in the file").settled).toBe(false);
  noWindow(held(file(body, block("WIN-12", "")), "the block WIN-12 is empty"));
  expect(held(file(insert("PLAN", [0, 0]), block("PLAN", "", [0, 0], 4)), "behind the block PLAN").source).toBeNull();
});

it("adds no window to a plan that has none", () => {
  for (const layers of [names, named({ windows: { layer: "A-GLAZ", blocks: [] } })]) {
    const report = readCad(file(shell(), win()), layers);
    expect(report).toMatchObject({ settled: true, candidates: [] });
    expect(plan(report.source)).toEqual(four);
  }
});

it("holds back a window that the named layers, blocks and walls do not place", () => {
  const at = (...more: [number, string | number][]) => insert("WIN-12", [1700, 4000], ...more);
  const cases: [string, string, string][] = [
    [insert("WIN-12", [1700, 2000]), win(), "does not stand in one of the four walls"],
    [insert("WIN-12", [5000, 4000]), win(), "does not stand in one of the four walls"],
    [insert("WIN-12", [2400, 3500], [50, 90]), win(), "does not stand in one of the four walls"],
    [at(), block("WIN-12", panes() + tags("ARC", "A-GLAZ", [10, 0], [20, 0], [40, 600], [50, 0], [51, 90])), "an arc"],
    [at(), block("WIN-12", panes(1, [0, 0], "FRAME")), "draws nothing on the layer A-GLAZ"],
    [at(), block("WIN-12", panes() + tags("SPLINE", "A-GLAZ")), "it may be longer"],
    [at([70, 2], [44, 1500]), win(), "it is an array"],
    [at([230, -1]), win(), "drawn from behind"],
    [insert("OTHER", [1700, 4000]), block("OTHER", panes()), "nobody named this block"],
  ];
  for (const [body, blocks, why] of cases) noWindow(held(file(shell() + body, blocks), why));
  const both = named({ windows: { layer: "A-GLAZ", blocks: ["WIN-12", "SET"] } });
  noWindow(
    held(file(shell() + insert("SET", [0, 0]), win() + block("SET", at())), "one named block stands in another", both),
  );
});

it("reports a layer that nobody named until somebody says it does not matter", () => {
  const body = shell() + insert("WIN-12", [1700, 4000]) + line("A-DOOR", [0, 0], [900, 0]);
  const report = held(file(body, win()), "nobody said what the layer A-DOOR is. It draws 1 entities");
  expect(plan(report.source)).toEqual([...four, glass]);
  expect(report.source).toContain("1 things are not settled");
  expect(readCad(file(body, win()), named({ ignore: ["a-door"] })).settled).toBe(true);
  // A partition is left out of the draft, and said to be.
  const extra = held(file(shell() + line("A-WALL", [3000, 200], [3000, 4000])), "neither of the two outlines");
  expect(plan(extra.source)).toEqual(four);
});

it("takes the corners from the outline whatever its first point, its direction and its extra points", () => {
  const turn = <T>(list: T[], n: number) => [...list.slice(n), ...list.slice(0, n)];
  const more: P[] = [
    [0, 0],
    [2000, 0],
    [6200, 0],
    [6200, 0],
    [6200, 4200],
    [0, 4200],
    [0, 1000],
  ]; // prettier-ignore
  for (const out of [turn(outer(), 2), [...outer()].reverse(), more, turn(more, 1)])
    for (const inn of [inner(), turn([...inner()].reverse(), 3)])
      expect(plan(readCad(file(poly("A-WALL", out) + poly("A-WALL", inn)), names).source)).toEqual(four);
  // Closed by its last point and not by its flag.
  const back = [...outer(), outer()[0]!];
  expect(plan(readCad(file(poly("A-WALL", back, 0) + poly("A-WALL", inner())), names).source)).toEqual(four);
  const bad: [P[], number, string][] = [
    [
      [
        [0, 0],
        [6200, 0],
        [6200, 4200],
        [3000, 4200],
        [3000, 3900],
        [0, 4200],
      ],
      0,
      "there are 1",
    ], // prettier-ignore
    [
      [
        [0, 0],
        [6200, 4200],
        [6200, 0],
        [0, 4200],
      ],
      0,
      "there are 1",
    ], // prettier-ignore
    [outer(), 0.2, "there are 1"],
    [
      [
        [0, 0],
        [6200, 0],
        [6200, 4300],
        [0, 4200],
      ],
      0,
      "not the two faces",
    ], // prettier-ignore
    [inner().map(([x, y]): P => [x + 10_000, y]), 0, "not the two faces"],
    [inner().map(([x, y]): P => [x + 100, y + 50]), 0, "not the two faces"],
  ];
  for (const [out, bulge, why] of bad)
    expect(held(file(poly("A-WALL", out, 1, bulge) + poly("A-WALL", inner())), why).source, why).toBeNull();
  // Four walls of four thicknesses keep them.
  const uneven: P[] = [
    [100, 300],
    [5950, 300],
    [5950, 4000],
    [100, 4000],
  ]; // prettier-ignore
  const report = readCad(file(poly("A-WALL", outer()) + poly("A-WALL", uneven)), names);
  expect(plan(report.source).map((l) => Number(/thickness (\d+)/.exec(l)![1]))).toEqual([200, 250, 300, 100]);
});

it("keeps names and texts of the file out of the draft, and the report short", () => {
  const name = "X\u0007}import";
  const body = shell() + insert("WIN-12", [1700, 4000]) + line(name, [0, 0], [1, 1]);
  const report = held(file(body, win()), "the layer X?}IMPORT");
  expect(report.source).not.toContain("IMPORT");
  const many = Array.from({ length: 4000 }, (_, i) => line("A-GLAZ", [300 + i, 2000], [301 + i, 2001])).join("");
  const layers = Array.from({ length: 1000 }, (_, i) => line(`L${i}${"x".repeat(300)}`, [0, 0], [1, 1])).join("");
  const big = readCad(file(shell() + many + layers), names);
  expect(big.openLeftOut).toBeGreaterThan(900);
  expect(big.candidates[0].entitiesLeftOut).toBe(3980);
  expect(JSON.stringify(big).length).toBeLessThan(8000);
  const rows = Array.from({ length: 65 }, (_, i) => insert("WIN-12", [250 + i * 80, 4000], [41, 0.05])).join("");
  noWindow(held(file(shell() + rows, win()), "more than 64 windows"));
});

it("refuses what is no complete ASCII DXF, and a wrong command line", () => {
  const cases: [string, string][] = [
    ["AutoCAD Binary DXF\r\n\u001a\0", "binary DXF"],
    ["AC1032\0\0", "DWG"],
    [good().replace("0\nEOF\n", ""), "part of it is missing"],
    [good().replace("\n8\n", "\nx\n"), "no group code"],
    [good().replace("\n10\n1700\n", "\n10\nabc\n"), "not a number"],
    [file(""), "no ENTITIES"],
  ];
  for (const [dxf, why] of cases) expect(() => readCad(dxf, names), why).toThrow(why);
  for (const [layers, why] of [
    [named({ unit: "yd" }), "unit: expected"],
    [named({ ignore: ["a-wall"] }), "named twice"],
    [named({ more: 1 }), "unsupported field"],
  ] as const)
    expect(() => readCad(good(), layers), why).toThrow(why);
  const err = vi.fn();
  expect(main([], vi.fn(), err)).toBe(2);
  expect(main(["missing.dxf", `${dir}cad-layers.json`], vi.fn(), err)).toBe(2);
  expect(err).toHaveBeenCalledTimes(2);
});

it("stops at a file that draws too much or lies too far out", () => {
  const nest = Array.from({ length: 6 }, (_, i) =>
    block(`B${i}`, i < 5 ? insert(`B${i + 1}`, [0, 0]).repeat(20) : panes()),
  ).join("");
  expect(() => readCad(file(shell() + insert("B0", [0, 0]), nest), names)).toThrow("more than 100000 entities");
  // Few entities, many corners, and each insert draws them again.
  const long = Array.from({ length: 1100 }, (_, i): P => [i, i % 7]);
  const hundred = insert("LONG", [0, 0]).repeat(100);
  const corners = file(shell() + hundred, block("LONG", poly("A-WALL", long)));
  expect(() => readCad(corners, names)).toThrow("entities and corners");
  const away = (points: P[]) => points.map(([x, y]): P => [x + 691_228_400, y]);
  const far = file(poly("A-WALL", away(outer())) + poly("A-WALL", away(inner())));
  expect(held(far, "from the origin of the file").source).toBeNull();
});

// ---- The survey mesh ----

type Corner = [x: number, y: number, z: number];
const slope = text("test/terrain-fixtures/slope-1106.arch");
const meshOf = (source: string) =>
  source
    .split("\n")
    .filter((l) => l.trim().startsWith("tri "))
    .map((l) => {
      const n = l.match(/-?\d+/g)!.map(Number);
      expect(n).toHaveLength(9);
      return [n.slice(0, 3), n.slice(3, 6), n.slice(6)] as [Corner, Corner, Corner];
    });
/** Which corners are joined. The order of the faces, and of the corners in one, says nothing. */
const joined = (mesh: Corner[][]) => mesh.map((f) => f.map(String).sort().join(" ")).sort();
function counts(mesh: Corner[][]) {
  const edges = new Map<string, number>();
  for (const f of mesh)
    for (const [i, a] of f.entries()) {
      const edge = [String(a), String(f[(i + 1) % 3])].sort().join(" ");
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  const by = (n: number) => [...edges.values()].filter((e) => e === n).length;
  const corners = new Set(mesh.flat().map(String)).size;
  return { faces: mesh.length, corners, edges: edges.size, shared: by(2), rim: by(1) };
}
/** The ground of one face at a point, by areas. */
const groundAt = ([a, b, c]: Corner[], x: number, y: number) => {
  const area = (p: number[], q: number[], r: number[]) =>
    (q[0]! - p[0]!) * (r[1]! - p[1]!) - (q[1]! - p[1]!) * (r[0]! - p[0]!);
  const at = [x, y];
  const parts = [area(at, b!, c!), area(at, c!, a!), area(at, a!, b!)];
  const whole = parts.reduce((s, n) => s + n, 0);
  expect(parts.every((n) => n / whole >= -1e-9)).toBe(true);
  return parts.reduce((s, n, i) => s + (n / whole) * [a, b, c][i]![2], 0);
};

it("finds another connection between the same survey corners, which no count shows", () => {
  const mesh = meshOf(slope);
  const expected = { faces: 271, corners: 158, edges: 428, shared: 385, rim: 43 };
  expect(counts(mesh)).toEqual(expected);
  const heights = mesh.flat().map((c) => c[2]);
  expect([Math.min(...heights), Math.max(...heights)]).toEqual([-435, 7760]);
  // The quadrilateral of `cad-cases.md`, split the other way.
  const [a, b]: Corner[] = [
    [30786, 3788, -138],
    [30748, 5048, -128],
  ]; // prettier-ignore
  const [c, d]: Corner[] = [
    [27203, 2208, -160],
    [31114, 4604, 601],
  ]; // prettier-ignore
  const old = joined([
    [a!, b!, c!],
    [a!, b!, d!],
  ]); // prettier-ignore
  const keep = mesh.filter((f) => !old.includes(joined([f])[0]!));
  expect(keep).toHaveLength(269);
  const other = [...keep, [a!, c!, d!], [b!, c!, d!]];
  expect(counts(other)).toEqual(expected);
  expect(joined(other)).not.toEqual(joined(mesh));
  expect(joined([...mesh].reverse().map((f) => [f[2], f[0], f[1]]))).toEqual(joined(mesh));
  const at: [number, number] = [30_768, 4392];
  const ground = (faces: Corner[][]) =>
    faces.flatMap((f) => {
      try {
        return [groundAt(f, ...at)];
      } catch {
        return [];
      }
    });
  expect(
    ground([
      [a!, b!, c!],
      [a!, b!, d!],
    ]).map(Math.round),
  ).toEqual([-133]); // prettier-ignore
  expect(
    ground([
      [a!, c!, d!],
      [b!, c!, d!],
    ]).map(Math.round),
  ).toEqual([534]); // prettier-ignore
});

it("gives an absolute height only where somebody wrote the datum", () => {
  const cases = text(`${dir}cad-cases.md`);
  for (const figure of ["271", "158", "428", "385", "43", "90", "116", "680,960", "−133", "534", "688,720"])
    expect(cases, figure).toContain(figure);
  const bare = slope.replace('    datum 680960 "DHHN2016"\n', "");
  expect(bare).not.toBe(slope);
  // Without the line that a person wrote, nothing says how high ±0 is, and every relative height stays.
  const heights = (source: string) => describe(source).heights as Json;
  const { datum_absolute, datum_system, ...rest } = heights(slope);
  expect([datum_absolute, datum_system]).toEqual([680960, "DHHN2016"]);
  expect(heights(bare)).toEqual(rest);
  expect(rest.walls[0].ground_at).toEqual([1036.398, 5455.323, 5361.187, 786.353]);
});
