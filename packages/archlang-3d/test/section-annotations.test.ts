/** RM9.670. Compare the printed levels and notes with dimensions of the authored plan. */
import { readFileSync } from "node:fs";
import { makeVirtualWorld } from "@chanmeng666/archlang";
import { describe, expect, it } from "vitest";
import { type DrawOptions, drawView, type ViewAsk } from "../src/index.js";
import { levelMarks, readSheet, type Sheet } from "./drawing-oracle.js";

function draw(body: string, ask: ViewAsk, opts: DrawOptions = {}) {
  const result = drawView(
    `plan "图" { units mm
    ${body}
  }`,
    ask,
    opts,
  );
  if (!result.ok) throw new Error(result.refusal.message);
  return { ...result, page: readSheet(result.svg) };
}
function highest(page: Sheet, layer?: string) {
  const ground = page.lines.find((l) => l.layer === "ground");
  if (!ground) throw new Error("Missing ground line");
  const ink = page.lines.filter((l) => (layer ? l.name === layer : l.layer === "cut" || l.layer === "projection"));
  const y = ink.reduce((top, l) => Math.min(top, l.y0, l.y1), Infinity);
  return Math.round((ground.y0 - y) * page.denom);
}

const section = { kind: "section" } as const;
const north = { kind: "elevation", side: "north" } as const;
const shell = "wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }";
const below = (clause: string) => `level 0 height 3000 { ${shell}
    ${clause} }
  level 1 height 2800 slab 240 { ${shell} }`;
const losses = (body: string, ask: ViewAsk = north) =>
  draw(body, ask)
    .notes.filter((n) => n.en.startsWith("Doors, windows and openings"))
    .map((n) => n.zh);

describe.each([
  { name: "original", transform: "", west: "west", north: "north", mark: "(1000,2000)->(9000,2000)", end: "left" },
  {
    name: "mirror",
    transform: "mirror x",
    west: "east",
    north: "north",
    mark: "(-1000,2000)->(-9000,2000)",
    end: "right",
  },
  {
    name: "quarter turn",
    transform: "rotate 90",
    west: "north",
    north: "east",
    mark: "(-2000,1000)->(-2000,9000)",
    end: "left",
  },
] as const)("sheet annotations, $name", ({ transform, west, north: side, mark, end }) => {
  const place = (body: string) => `component part() { ${body} }
    place part() as a at (0,0) ${transform}`;
  const elevation = { kind: "elevation", side } as const;
  const wall = "wall id=t partition thickness 200 height 4000 { (500,3000) (3500,3000) }";
  const cut = (x: number) =>
    transform === "rotate 90"
      ? `section A (0,${x})->(-6000,${x}) look north`
      : `section A (${west === "east" ? -x : x},0)->(${west === "east" ? -x : x},6000) look ${west}`;

  it("keeps Top at the 4000 mm silhouette either side of the 1499.5 mm jamb", () => {
    // 500 + 1500 - 1001/2. The lining reaches the wall top, above the 3000 + 150 flat roof.
    for (const x of [1499, 1500]) {
      const { page } = draw(
        `height 3000
        ${place(`${wall} opening on t at 1500 width 1001`)}
        ${cut(x)}`,
        section,
      );
      expect(highest(page)).toBe(4000);
      expect(levelMarks(page)).toContainEqual(["+4.000 顶 Top", 4000]);
    }
  });

  it("reads the full height even end-on through the first 1000 mm of wall", () => {
    const { page } = draw(`height 3000 ${place(`${wall} opening on t at 500 width 1000`)}`, {
      kind: "elevation",
      side: west,
    });
    expect(highest(page)).toBe(4000);
    expect(levelMarks(page)).toContainEqual(["+4.000 顶 Top", 4000]);
  });

  it("reports a 3000 head clipped to 2760 in both the section and elevation", () => {
    const body = `component lower() { ${shell} window id=a on w at 2000 width 1000 sill 800 head 3000 }
      component upper() { ${shell} }
      level 0 height 3000 { place lower() as a at (0,0) ${transform} }
      level 1 height 2800 slab 240 { place upper() as b at (0,0) ${transform} }
      ${cut(2000)}`;
    for (const ask of [elevation, section]) {
      const d = draw(body, ask);
      const row = d.assumptions.filter((r) => r.rule === "head-at-slab-above");
      expect(row.map((r) => r.value)).toEqual([2760]);
      if (ask === elevation) expect(highest(d.page, "edge")).toBe(2760);
      expect(d.notes.filter((n) => n.en.includes("cut short or left out")).map((n) => n.zh)).toEqual([
        "坡屋面或上层楼板下截短或未画的门窗洞口：1 个。",
      ]);
    }
  });

  it("describes only stairs that clear the ground", () => {
    const body = `component lower() { stair id=s at (9000,200) size 1000x3000 dir up }
      component upper() { ${shell} }
      level -1 height 2800 { place lower() as a at (0,0) ${transform} }
      level 0 height 3000 { place upper() as b at (0,0) ${transform} }`;
    for (const buried of [false, true]) {
      const d = draw((buried ? "datum level 0\n" : "") + body, elevation);
      const xs = d.page.lines.filter((l) => l.layer === "projection").flatMap((l) => [l.x0, l.x1]);
      const width = (xs.reduce((a, b) => Math.max(a, b)) - xs.reduce((a, b) => Math.min(a, b))) * d.page.denom;
      if (buried) expect(width).toBeCloseTo(6200);
      else expect(width).toBeGreaterThan(9000);
      expect(d.notes.some((n) => n.en.includes("Stairs are drawn"))).toBe(!buried);
      expect(d.assumptions.some((r) => r.rule === "section-stair-waist-default")).toBe(!buried);
    }
  });

  it("measures the missed end of a shifted 8000 mm mark in sheet coordinates", () => {
    // The cut spans -100..6100. 1000 - (-100) = 1100 even though 8000 > 6200.
    const d = draw(`${place(shell)} section A ${mark} look ${side}`, section);
    expect(d.notes.map((n) => n.en)).toContain(
      `The building extends 1100 mm past the ${end} end of the section line. The cut spans the whole building.`,
    );
    expect(d.notes.some((n) => n.zh.includes(end === "left" ? "左端 1100 mm" : "右端 1100 mm"))).toBe(true);
    expect(d.assumptions.filter((a) => a.rule === "section-runs-past-its-mark")).toHaveLength(1);
  });
});

describe("section distances on the outer faces", () => {
  const note = (d: ReturnType<typeof draw>) => d.notes.filter((n) => n.en.startsWith("The building extends"));
  const angled = (end: number) =>
    draw(
      `wall exterior thickness 200 { (0,0) (6000,1000) (5000,5000) (-1000,4000) close }
      section S (-1123,2000)->(${end},2000) look north`,
      section,
    );

  it("omits a mitred end rounding to zero, including when both ends do", () => {
    // Intersect x + 0.25 y = 6250 + 100 √(1 + 0.25²) with y = x/6 - 100 √(1 + 1/36).
    // The outside corners project to -1123.286 and 6123.286 mm.
    const both = angled(6123);
    expect(note(both)).toEqual([]);
    expect(both.assumptions.some((a) => a.rule === "section-runs-past-its-mark")).toBe(false);
    expect(note(angled(6122))).toEqual([
      {
        zh: "建筑超出剖切线右端 1 mm。本图剖切整栋建筑。",
        en: "The building extends 1 mm past the right end of the section line. The cut spans the whole building.",
      },
    ]);
  });

  it("rounds the difference, including half a millimetre", () => {
    // Outside x = -100 and 6100. Only the right end falls short by 0.5 mm.
    const d = draw(`${shell} section S (-99.501,2000)->(6099.5,2000) look north`, section);
    expect(note(d).map((n) => n.zh)).toEqual(["建筑超出剖切线右端 1 mm。本图剖切整栋建筑。"]);
  });

  const rounded = `wall id=w exterior thickness 200 {
    (0,0) (6000,0) arc (6000,4000) radius 2300 cw (0,4000) close
  }`;
  it.each([
    ["", "(-500,2000)->(6000,2000) look north", "right"],
    ["mirror x", "(500,2000)->(-6000,2000) look north", "left"],
    ["", "(6000,2000)->(-500,2000) look south", "left"],
    ["rotate 90", "(-2000,6000)->(-2000,-500) look west", "left"],
    ["rotate 90", "(-2000,-500)->(-2000,6000) look east", "right"],
  ])("measures the actual circular face regardless of chord tolerance (%s %s)", (move, line, end) => {
    // Centre x = 6000 - √(2300² - 2000²). Add the outside radius 2400 to get 7264.218 mm.
    const body = `component bay() { ${rounded} } place bay() as a at (0,0) ${move}
      section S ${line}`;
    for (const tol of [0.1, 2, 100]) {
      const d = draw(body, section, { curveTolMm: tol });
      expect(note(d).map((n) => n.en)).toEqual([
        `The building extends 1264 mm past the ${end} end of the section line. The cut spans the whole building.`,
      ]);
      expect(d.assumptions.find((a) => a.rule === "section-runs-past-its-mark")?.value).toMatchObject({
        building: end === "right" ? [-100, 7264.218] : [-7264.218, 100],
      });
    }
  });

  it("detects a missed extremum beyond the last chord and ignores the rest of the circle", () => {
    const at = (x: number) => draw(`${rounded} section A (-100,2000)->(${x},2000) look north`, section);
    expect(note(at(7263)).map((n) => n.zh)).toEqual(["建筑超出剖切线右端 1 mm。本图剖切整栋建筑。"]);
    expect(note(at(7264))).toEqual([]);
    // Neither vertical extremum of the full circle lies on the wall's arc.
    expect(note(draw(`${rounded} section B (3000,-100)->(3000,4100) look east`, section))).toEqual([]);
  });
});

describe("which opening loses height", () => {
  it.each(["opening", "door", "window"])("counts an explicit full-height %s", (kind) => {
    const body = below(`${kind} id=p on w at 2000 width 1000 head 3000`);
    expect(losses(body)).toEqual(["坡屋面或上层楼板下截短或未画的门窗洞口：1 个。"]);
  });

  it("keeps the documented nominal passage height when a gable raises its wall", () => {
    for (const height of [3000, 2800]) {
      const body = `${height === 3000 ? "" : `height ${height}`}
        wall exterior thickness 200 { (0,0) (7000,0) (7000,5000) (0,5000) close }
        opening at (0,2500) width 1000
        roof overhang 300 ridge x pitch 45 eaves 2300
        section A (-500,2500)->(7500,2500) look south`;
      for (const ask of [section, { kind: "elevation", side: "west" }] as const) {
        const { page } = draw(body, ask);
        expect(highest(page)).toBe(4900); // 2300 mm eaves + 2600 mm run at 45 degrees.
        const ground = page.lines.find((l) => l.layer === "ground")!;
        const [pen, width] = ask.kind === "section" ? ["cut", 200] : ["edge", 1000];
        const heads = page.lines.filter(
          (l) =>
            l.name === pen && l.y0 === l.y1 && l.y0 < ground.y0 && Math.round((l.x1 - l.x0) * page.denom) === width,
        );
        expect(heads.map((l) => Math.round((ground.y0 - l.y0) * page.denom))).toEqual([height]);
      }
    }
    const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
    const passage = readme.split("\n\n").find((p) => p.includes("A passage without a written `head`"));
    expect(passage).toMatch(/nominal\s+wall\s+height/);
  });

  it("exempts a headless passage and exact contact, and counts a 1 mm loss", () => {
    const src = below("opening id=p on w at 2000 width 1000");
    expect(losses(src)).toEqual([]);
    expect(losses(src.replace("width 1000", "width 1000 head 2760"))).toEqual([]);
    expect(losses(src.replace("width 1000", "width 1000 head 2761"))).toEqual([
      "坡屋面或上层楼板下截短或未画的门窗洞口：1 个。",
    ]);
  });

  it("keeps repeated ids on different storeys distinct", () => {
    const lower = `${shell} opening id=p on w at 2000 width 1000`;
    const body = `level 0 height 3000 { ${lower} }
      level 1 height 3000 { ${lower} head 3000 }
      level 2 height 3000 { ${shell} }`;
    expect(losses(body)).toEqual(["坡屋面或上层楼板下截短或未画的门窗洞口：1 个。"]);
  });
});

describe("what the sheet actually shows", () => {
  it("shows the stair below grade in a cut, but not beyond an unexcavated plane", () => {
    const at = (x: number) =>
      draw(
        `datum level 0
      section A (${x},-1000)->(${x},6000) look west
      level -1 height 2800 { stair id=s at (9000,200) size 1000x3000 dir up }
      level 0 height 3000 { ${shell} }`,
        section,
      );
    // At x=9500 the flight is cut. At 10500 the viewer looks past 500 mm of earth.
    const cut = at(9500);
    expect(cut.page.lines.filter((l) => l.name === "cut").length).toBeGreaterThan(12);
    expect(cut.assumptions.map((a) => a.rule)).toContain("section-stair-waist-default");
    const beyond = at(10500);
    expect(beyond.page.lines.filter((l) => l.name === "cut")).toEqual([]);
    expect(beyond.notes.some((n) => /stair/i.test(n.en))).toBe(false);
    expect(beyond.assumptions.map((a) => a.rule)).not.toContain("section-stair-waist-default");
  });

  it("uses the ground for the pitched roof note as well", () => {
    // Ridge above the basement floor = 2000 + 2100 tan(5°), below the 2800 mm storey height.
    const basement = shell.replaceAll("(0,", "(8000,").replaceAll("(6000,", "(12000,");
    for (const ground of [0, -2800]) {
      const d = draw(
        `datum level 0 site { ground ${ground} }
        level -1 height 2800 { ${basement} roof overhang 200 wall w ridge x pitch 5 eaves 2000 }
        level 0 height 3000 { ${shell} }`,
        north,
      );
      expect(d.notes.some((n) => n.en.startsWith("Pitched roofs are drawn"))).toBe(ground === -2800);
      expect(d.assumptions.some((a) => a.rule === "section-roof-buildup-default")).toBe(ground === -2800);
    }
  });

  it("keeps an 1800 mm fence out of the building level and records omitted furniture", () => {
    const d = draw(
      `height 1100 ${shell}
      furniture sofa at (1000,1000) size 2000x900
      fence panel { (8000,-1000) (10000,-1000) }`,
      north,
    );
    expect(highest(d.page)).toBe(1800);
    expect(levelMarks(d.page)).toContainEqual(["+1.250 顶 Top", 1250]);
    expect(d.assumptions.find((a) => a.rule === "section-omits-furniture")?.value).toEqual({ omitted: 1 });
    expect(d.notes.some((n) => /fence|furniture/i.test(n.en))).toBe(false);
  });

  it("uses sheet left and right even if both endpoints are reversed, including exact contact", () => {
    const at = (end: number) => draw(`${shell} section S (${end},2000)->(-100,2000) look north`, section);
    expect(at(6100).assumptions.some((r) => r.rule === "section-runs-past-its-mark")).toBe(false);
    expect(at(6099).notes.map((n) => n.en)).toContain(
      "The building extends 1 mm past the right end of the section line. The cut spans the whole building.",
    );
  });

  const pair = "wall id=t partition thickness 100 { (0,0) (3000,0) } opening on t at 2000 width 1000 head 3000";
  it("counts each placed and repeated head once", () => {
    const body = `component part() { ${pair} }
      ${below(`place part() as one at (500,1000)
        place part() as two at (5000,2000) mirror x
        for i in 0..2 { opening on w at 1000+i*2000 width 900 head 3000 }`)}`;
    expect(losses(body)).toEqual(["坡屋面或上层楼板下截短或未画的门窗洞口：4 个。"]);
  });

  it("distinguishes identical span offsets from two imported components", () => {
    const file = `plan "Module" { units mm ${pair} }`;
    const world = makeVirtualWorld({
      "first.arch": file,
      "second.arch": file.replace(" head 3000", "").replace("width", "          width"),
    });
    const d = drawView(
      `plan "Imports" { units mm
      import "first.arch" as a
      import "second.arch" as b
      ${below("place a() as one at (500,1000) place b() as two at (500,2000)")}
    }`,
      north,
      { world },
    );
    if (!d.ok) throw new Error(d.refusal.message);
    expect(d.assumptions.filter((a) => a.rule === "head-at-slab-above")).toHaveLength(2);
    expect(d.notes.map((n) => n.zh)).toContain("坡屋面或上层楼板下截短或未画的门窗洞口：1 个。");
  });

  it("counts an explicit passage head at a low eave, but not the wall-height default", () => {
    const body = `height 3000 ${shell}
      roof overhang 200 wall w ridge x pitch 10 eaves 2600
      opening on w at 2000 width 1000`;
    expect(losses(body)).toEqual([]);
    expect(losses(`${body} head 3000`)).toEqual(["坡屋面或上层楼板下截短或未画的门窗洞口：1 个。"]);
  });
});
