/** ascii backend — golden text plans; ascii backend — determinism & invariants; ascii backend — degenerate scenes. */

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, renderAscii } from "../src/index.js";
import type { Scene } from "../src/index.js";

/**
 * ASCII text backend (`renderAscii` / `arch compile -f txt` / `arch preview --ascii`).
 *
 * Byte-asserted goldens (like the visual suite) guard the fixed mm→cell mapping and
 * glyph choices; the rest cover determinism, the cols/charset knobs, and degenerate
 * scenes. The text renderer uses the opt-in `annotate` metadata to place furniture
 * markers, so goldens compile with `{ annotate: true }` — the same options the CLI's
 * `txt` path uses.
 *
 * Update goldens intentionally with:  ASCII_UPDATE=1 vitest run test/ascii.test.ts
 */

const __dirname = dirname(fileURLToPath(import.meta.url));
const example = (name: string): string => readFileSync(join(__dirname, "..", "examples", name), "utf8");
const goldenDir = join(__dirname, "__ascii__");
const goldenPath = (name: string): string => join(goldenDir, `${name}.txt`);
const UPDATE = process.env.ASCII_UPDATE === "1";

/** Compile an example to the annotated Scene the txt backend consumes. */
function sceneOf(source: string): Scene {
  const { scene, errors } = compile(source, { annotate: true, noCache: true });
  expect(errors).toEqual([]);
  return scene!;
}

const EXAMPLES = ["studio.arch", "two-bed.arch"];

describe("ascii backend — golden text plans", () => {
  for (const name of EXAMPLES) {
    it(`${name} matches its golden`, () => {
      const actual = renderAscii(sceneOf(example(name)));
      if (UPDATE) {
        mkdirSync(goldenDir, { recursive: true });
        writeFileSync(goldenPath(name), actual);
        return;
      }
      expect(actual).toBe(readFileSync(goldenPath(name), "utf8"));
    });
  }
});

describe("ascii backend — determinism & invariants", () => {
  const scene = sceneOf(example("studio.arch"));

  it("renders byte-identically across runs", () => {
    expect(renderAscii(scene)).toBe(renderAscii(scene));
  });

  it("ends with a single trailing newline", () => {
    const out = renderAscii(scene);
    expect(out.endsWith("\n")).toBe(true);
    expect(out.endsWith("\n\n")).toBe(false);
  });

  it("honours --cols (no line exceeds the requested width)", () => {
    for (const cols of [40, 60, 100]) {
      const lines = renderAscii(scene, { cols }).split("\n");
      const widest = Math.max(...lines.map((l) => [...l].length));
      expect(widest).toBeLessThanOrEqual(cols);
    }
  });

  it("caps rows and preserves aspect for a wildly tall plan", () => {
    const tall = compile(`plan "Tall" { room at (0,0) size 1000x40000 label "Shaft" }`, {
      annotate: true,
      noCache: true,
    }).scene!;
    const rows = renderAscii(tall, { cols: 80 }).replace(/\n$/, "").split("\n").length;
    expect(rows).toBeLessThanOrEqual(48); // ROW_CAP
    expect(rows).toBeGreaterThan(1);
  });

  it("unicode charset uses box-drawing glyphs; ascii charset is 7-bit", () => {
    const uni = renderAscii(scene, { charset: "unicode" });
    const asc = renderAscii(scene, { charset: "ascii" });
    expect(/[─│┼·]/.test(uni)).toBe(true);
    expect(/[─│┼·]/.test(asc)).toBe(false);
    // Every ascii-charset code point is 7-bit ASCII (labels aside — studio's are ASCII).
    expect([...asc].every((ch) => ch.charCodeAt(0) < 128)).toBe(true);
    // The ascii wall/opening glyphs are present.
    expect(asc).toContain("|");
    expect(asc).toContain("-");
  });

  it("draws room labels, wall linework, doors and windows for studio", () => {
    const out = renderAscii(scene);
    for (const label of ["Living / Kitchen", "Bedroom", "Hall", "Bath"]) expect(out).toContain(label);
    expect(out).toContain("·"); // a door opening
    expect(out).toContain("="); // a window
    expect(out).toContain("┼"); // a wall crossing
  });
});

describe("ascii backend — degenerate scenes", () => {
  it("a single room shows its label and no wall glyphs", () => {
    const scene = compile(`plan "One" { room at (0,0) size 4000x3000 label "Solo" }`, {
      annotate: true,
      noCache: true,
    }).scene!;
    const out = renderAscii(scene);
    expect(out).toContain("Solo");
    expect(out.endsWith("\n")).toBe(true);
    expect(/[─│┼]/.test(out)).toBe(false); // no walls in this plan
  });

  it("an element-free plan renders a blank grid without throwing", () => {
    const scene = compile(`plan "Empty" {}`, { annotate: true, noCache: true }).scene!;
    const out = renderAscii(scene);
    expect(typeof out).toBe("string");
    expect(out.endsWith("\n")).toBe(true);
    expect(out.trim()).toBe(""); // nothing to draw
  });
});

/**
 * Card RM9.526: a room's name is the one the drawing gave that room, written where the drawing wrote it.
 * It used to be the first name inside the room's bounding box, centred in that box, and a floor with an
 * arc edge had none.
 */
describe("ascii backend — each room has its own name, at its own place (card RM9.526)", () => {
  const render = (body: string, annotate = true): string =>
    renderAscii(compile(`plan "P" {\n${body}\n}`, { annotate, noCache: true }).scene!);
  const count = (txt: string, word: string): number => txt.split(word).length - 1;
  /** Row and column of the first cell of `word`. */
  const cell = (txt: string, word: string): [number, number] => {
    const rows = txt.split("\n");
    const row = rows.findIndex((l) => l.includes(word));
    return [row, rows[row]?.indexOf(word) ?? -1];
  };
  const L = `  room id=bath at (3000,0) size 3000x3000 label "Bath"
  room id=living polygon (0,0) (3000,0) (3000,3000) (6000,3000) (6000,6000) (0,6000) label "Living"`;

  it.each([
    ["an L-shaped room round another", L, ["Bath", "Living"]],
    [
      "a floor with an arc edge",
      `  room id=apse polygon (0,0) (4000,0) arc (4000,4000) radius 2500 (0,4000) label "Apse"`,
      ["Apse"],
    ],
    [
      "a circular room beside another",
      `  room id=d circle at (3000,3000) radius 3000 label "Drum"\n  room id=s at (6000,0) size 3000x6000 label "Side"`,
      ["Drum", "Side"],
    ],
    [
      "a room inside another, the outer written first",
      `  room id=h at (0,0) size 9000x9000 label "Great hall"\n  room id=c at (3000,3000) size 3000x3000 label "Core"`,
      ["Great hall", "Core"],
    ],
    [
      "a room inside another, the inner written first",
      `  room id=c at (3000,3000) size 3000x3000 label "Core"\n  room id=h at (0,0) size 9000x9000 label "Great hall"`,
      ["Great hall", "Core"],
    ],
    [
      "a floor in two parts on the row of its neighbour",
      `  room id=p at (3000,0) size 3000x3000 label "Pod"
  room id=r polygon (0,0) (3000,0) (3000,3000) (6000,3000) (6000,0) (9000,0) (9000,6000) (0,6000) label "Ring"`,
      ["Pod", "Ring"],
    ],
  ])("%s: each name once, with and without annotate", (_, body, names) => {
    const txt = render(body);
    for (const name of names) expect(count(txt, name), name).toBe(1);
    expect(render(body, false)).toBe(txt);
  });

  it.each([
    // Which quarter of the drawing Bath's floor becomes: [right, bottom]. The rest is Living's.
    ["", true, false],
    [" rotate 90", true, true],
    [" rotate 180", false, true],
    [" rotate 270", false, false],
    [" mirror x", false, false],
    [" mirror y", true, true],
  ])("writes both names on their own floors, the L placed with `%s`", (turn, right, bottom) => {
    const src = `plan "P" {\n  component c() {\n${L}\n  }\n  place c() as i at (0,0)${turn}\n}`;
    const { scene, errors } = compile(src, { annotate: true, noCache: true });
    expect(errors).toEqual([]);
    const { minX, maxX, minY, maxY } = scene!.bounds;
    const txt = renderAscii(scene!);
    const rows = Math.round((80 * (maxY - minY) * 0.5) / (maxX - minX));
    const inBath = (word: string): boolean[] => {
      const [row, col] = cell(txt, word);
      expect([row, count(txt, word)], word).toEqual([Math.max(row, 0), 1]);
      return Array.from(word, (_, k) => col + k >= 40 === right && row >= rows / 2 === bottom);
    };
    expect(inBath("Bath")).toEqual([true, true, true, true]);
    expect(inBath("Living").every((v) => !v)).toBe(true);
  });

  it("a name that does not fit is cut on its own floor, never over the neighbour", () => {
    const txt = render(
      `  room id=a at (0,0) size 9000x4000 label "Living"
  room id=b at (9000,0) size 700x4000 label "Broom cupboard"
  room id=c at (9700,0) size 5000x4000 label "Study"`,
    );
    expect(count(txt, "Living") + count(txt, "Study")).toBe(2);
    expect(txt).toMatch(/Living +Br… +Study/);
    const plain = renderAscii(
      compile(
        `plan "P" { room id=a at (0,0) size 9000x4000 label "A" room id=b at (9000,0) size 900x4000 label "Broom" room id=c at (9900,0) size 5000x4000 label "C" }`,
      ).scene!,
      { charset: "ascii" },
    );
    expect(plain).toMatch(/A +B[ro]*~ +C/);
  });

  it("a name too long for its own row goes where the floor is wide enough", () => {
    // An L whose label is pinned in the narrow leg, 1000 mm wide.
    const txt = render(
      `  room id=l polygon (0,0) (1000,0) (1000,3000) (6000,3000) (6000,6000) (0,6000) label "Main bedroom" at (500,1500)`,
    );
    expect(count(txt, "Main bedroom")).toBe(1);
  });

  it("a name too long for its row skips a wide point in a stem for the row that takes it", () => {
    // A T: its deepest point is where the bar meets the stem, and the label is pinned down the stem.
    const txt = render(
      `  room id=s polygon (0,0) (6000,0) (6000,1000) (3500,1000) (3500,9000) (2500,9000) (2500,1000) (0,1000) label "Main bedroom suite" at (3000,5000)`,
    );
    expect(count(txt, "Main bedroom suite")).toBe(1);
  });

  it("a name keeps off the walls of a corridor its own row would run through", () => {
    const walls = `  wall exterior thickness 200 { (0,0) (20000,0) (20000,10000) (0,10000) close }
  wall partition thickness 100 { (0,3940) (20000,3940) }
  wall partition thickness 100 { (0,5140) (20000,5140) }
`;
    const bare = render(walls).split("\n");
    for (const charset of ["unicode", "ascii"] as const) {
      const src = `plan "P" {\n${walls}  room id=h at (0,3940) size 20000x1200 label "Hall"\n}`;
      const txt = renderAscii(compile(src, { annotate: true, noCache: true }).scene!, { charset });
      expect(txt).toMatch(/^[|│] +Hall +[|│]$/m);
      // Nothing but the name differs from the same walls with no room.
      if (charset === "unicode") expect(txt.replace("Hall", "    ").split("\n")).toEqual(bare);
    }
  });

  it("a door or a window under a name is kept, and a floor with no clear cell still has its name", () => {
    const txt = render(
      `  wall exterior thickness 200 { (0,0) (20000,0) (20000,10000) (0,10000) close }
  wall id=p partition thickness 100 { (0,5000) (20000,5000) }
  opening id=o on p at 50% width 3000
  room id=h at (0,0) size 20000x10000 label "Hall" at (10000,5000)`,
    );
    expect(txt).toMatch(/·{8,}/);
    expect(count(txt, "Hall")).toBe(1);
    const thin = render(
      `  wall exterior thickness 200 { (0,0) (20000,0) (20000,10000) (0,10000) close }
  wall partition thickness 100 { (0,4950) (20000,4950) }
  wall partition thickness 100 { (0,5150) (20000,5150) }
  room id=h at (0,4950) size 20000x200 label "Duct"`,
    );
    expect(count(thin, "Duct")).toBe(1);
  });

  const OUTER = `  room id=g at (0,0) size 12000x12000 label "Exhibition gallery" at (1000,6000)`;
  const INNER = `  room id=c at (2000,2000) size 8000x8000 label "Core"`;
  const RING = `  wall partition thickness 100 { (2000,2000) (10000,2000) (10000,10000) (2000,10000) close }`;
  it.each([
    ["outer first, walls", [OUTER, INNER, RING]],
    ["inner first, walls", [INNER, OUTER, RING]],
    ["outer first, no walls", [OUTER, INNER]],
    ["inner first, no walls", [INNER, OUTER]],
  ])("a long name never goes into the room inside its own: %s", (_, body) => {
    const { scene, errors } = compile(`plan "P" {\n${body.join("\n")}\n}`, { annotate: true, noCache: true });
    expect(errors).toEqual([]);
    const txt = renderAscii(scene!);
    expect([count(txt, "Exhibition gallery"), count(txt, "Core")]).toEqual([1, 1]);
    const { minX, maxX, minY, maxY } = scene!.bounds;
    const lines = txt.split("\n");
    const rows = lines.length - 1;
    // Where a cell's middle lies, by the renderer's own scale: rows are capped at 48, two columns to a row.
    const cols = Math.round((rows * (maxX - minX) * 2) / (maxY - minY));
    const inCore = (word: string): boolean[] => {
      const [row, col] = cell(txt, word);
      return Array.from(word, (__, k) => {
        const x = minX + ((col + k + 0.5) * (maxX - minX)) / cols;
        const y = minY + ((row + 0.5) * (maxY - minY)) / rows;
        return x > 2000 && x < 10000 && y > 2000 && y < 10000;
      });
    };
    expect(inCore("Exhibition gallery")).toEqual(Array(18).fill(false));
    expect(inCore("Core")).toEqual([true, true, true, true]);
  });

  it("a name with no clear cell goes over walls, but over no other name", () => {
    const ducts = (y: number) => `  wall exterior thickness 200 { (0,0) (20000,0) (20000,10000) (0,10000) close }
  wall partition thickness 100 { (0,${y}) (20000,${y}) }
  wall partition thickness 100 { (0,${y + 200}) (20000,${y + 200}) }
  wall partition thickness 100 { (0,${y + 400}) (20000,${y + 400}) }
  room id=s at (0,${y}) size 20000x200 label "Supply"
  room id=r at (0,${y + 200}) size 20000x200 label "Return"`;
    // Wherever the two fall on the rows: both in one, or one each.
    for (const y of [4800, 4850, 4900, 4950, 5000, 5050]) {
      const txt = render(ducts(y));
      expect([y, count(txt, "Supply"), count(txt, "Return")]).toEqual([y, 1, 1]);
      expect(txt).not.toMatch(/SupplyReturn|ReturnSupply/);
    }
  });

  it("a label pinned with `label … at` is written there", () => {
    const [row, col] = cell(render(`  room id=a at (0,0) size 6000x4000 label "Bay" at (900,600)`), "Bay");
    expect(row).toBeLessThan(5);
    expect(col).toBeLessThan(20);
  });

  it("a label the drawing led off its floor comes back to it: there is no leader here", () => {
    const { scene } = compile(`plan "P" {\n${L}\n}`, { annotate: true, noCache: true });
    const led: Scene = {
      ...scene!,
      nodes: scene!.nodes.map((n) =>
        n.elementId === "bath" && n.prim.t === "text" ? { ...n, prim: { ...n.prim, at: { x: 1500, y: 4500 } } } : n,
      ),
    };
    const txt = renderAscii(led);
    // Bath is the top right quarter: its floor starts at half the grid.
    expect(cell(txt, "Bath")[1]).toBeGreaterThanOrEqual(40);
    expect(count(txt, "Living")).toBe(1);
  });

  it("a room with no label keeps its id, on its own floor", () => {
    const txt = render(
      `  room id=slot polygon (0,0) (6000,0) (6000,6000) (4000,6000) (4000,2000) (0,2000)
  room id=c at (0,2000) size 4000x4000 label "Study"`,
    );
    expect([count(txt, "slot"), count(txt, "Study")]).toEqual([1, 1]);
  });

  it("a Scene with no area figures (built by hand) still names each floor", () => {
    const { scene } = compile(`plan "P" {\n${L}\n}`, { noCache: true });
    const nodes = scene!.nodes.filter((n) => n.prim.t !== "text" || n.prim.weight !== undefined);
    const txt = renderAscii({ ...scene!, nodes });
    expect([count(txt, "Bath"), count(txt, "Living")]).toEqual([1, 1]);
  });
});
