/**
 * The figure of a `dims auto` dimension is read as a length (backlog A.1): under `annotate` and
 * `accessible` it carries `role="img"` and an `aria-label` in words (`Dimension 3400 millimetres`),
 * where a screen reader met a bare `3400`. It says the number is a dimension and its unit, not
 * which span it measures. Only those figures change, and no other output of any option moves.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { dimSpoken } from "../src/describe/spoken.js";
import { renderSvg } from "../src/backends/svg.js";
import { compile } from "../src/index.js";

const STAMP = / role="img" aria-label="[^"]*"/g;
const figures = (svg: string): [said: string, drawn: string][] =>
  [...svg.matchAll(/<text role="img" aria-label="([^"]*)"[^>]*>([^<]*)<\/text>/g)].map((m) => [m[1]!, m[2]!]);

const PLAN = (dims: string, extra = ""): string => `plan "D" {
  units mm
  ${dims}
  wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=p partition thickness 100 { (3000,0) (3000,4000) }
  room id=a at (0,0) size 3000x4000 label "Hall"
  room id=b at (3000,0) size 3000x4000 label "Bed"
  door id=front at (1500,4000) width 900 wall s hinge left swing in
${extra}}`;

describe("dimSpoken", () => {
  it.each([
    ["3400", "Dimension 3400 millimetres"],
    ["0", "Dimension 0 millimetres"],
    ["1200.25", "Dimension 1200.25 millimetres"],
    // The comma a sheet's `decimal` setting writes is said as a point: between digits a comma is
    // read as a thousands mark in English.
    ["4199,75", "Dimension 4199.75 millimetres"],
    ["R1250,5", "Radius 1250.5 millimetres"],
    ["R6000", "Radius 6000 millimetres"],
    ["φ12000", "Diameter 12000 millimetres"],
    // Anything else is said as drawn, with no unit claimed for it.
    ["3 units", "Dimension 3 units"],
    ["R", "Dimension R"],
    ["Rear", "Dimension Rear"],
    ["1.2.3", "Dimension 1.2.3"],
    [".5", "Dimension .5"],
    ["5,", "Dimension 5,"],
    ["", "Dimension "],
  ])("%s", (figure, said) => {
    expect(dimSpoken(figure)).toBe(said);
  });
});

describe("the figures of dims auto, read aloud", () => {
  it("each says its measurement, and is one image so the digits are not read again", () => {
    const { svg } = compile(PLAN("dims auto"), { noCache: true, annotate: true, accessible: true });
    const f = figures(svg);
    expect(f.length).toBeGreaterThan(4);
    for (const [said, drawn] of f) expect(said).toBe(`Dimension ${drawn} millimetres`);
    expect(f.map(([, drawn]) => drawn)).toContain("6200");
    // A wall thickness `dims auto walls` letters is one of them.
    const walls = figures(compile(PLAN("dims auto walls"), { noCache: true, annotate: true, accessible: true }).svg);
    expect(walls.map(([said]) => said)).toContain("Dimension 100 millimetres");
  });

  it("needs both options, and neither alone moves", () => {
    const src = PLAN("dims auto");
    const both = compile(src, { noCache: true, annotate: true, accessible: true }).svg;
    const annotated = compile(src, { noCache: true, annotate: true }).svg;
    const accessible = compile(src, { noCache: true, accessible: true }).svg;
    expect(annotated).not.toContain("aria-label");
    expect(annotated).not.toContain('role="img"');
    expect(accessible).not.toContain("aria-label=");
    // Taking the new attributes off gives the drawing the two options always made together.
    const stripped = both.replace(/<text role="img" aria-label="[^"]*"/g, "<text");
    expect(stripped).not.toBe(both);
    expect(stripped.match(STAMP)).toBeNull();
    // …and with them off, the whole drawing is the one the two options made before: the same
    // bytes as the same compile with no `dims auto` figure named (`spoken` dropped from the Scene).
    const scene = compile(src, { noCache: true, annotate: true, accessible: true }).scene!;
    expect(renderSvg(scene, { annotate: true, accessible: true })).toBe(both);
    const unnamed = { ...scene, nodes: scene.nodes.map(({ spoken: _spoken, ...n }) => n) };
    expect(scene.nodes.some((n) => n.spoken !== undefined)).toBe(true);
    expect(stripped).toBe(renderSvg(unnamed, { annotate: true, accessible: true }));
  });

  it("a plan without dims auto gains nothing", () => {
    const { svg } = compile(PLAN(""), { noCache: true, annotate: true, accessible: true });
    expect(figures(svg)).toEqual([]);
    expect(svg).not.toContain("millimetres");
  });

  it("an authored dim keeps its own treatment: its number hidden under its control", () => {
    const src = PLAN("", "  dim (0,0)->(6000,0) offset 800\n");
    const { svg } = compile(src, { noCache: true, annotate: true, accessible: true });
    expect(figures(svg)).toEqual([]);
    expect(svg).toMatch(/<text [^>]*data-arch-kind="dim" aria-hidden="true"[^>]*>6000<\/text>/);
    // With dims auto beside it, the authored number is still the hidden one.
    const mixed = compile(PLAN("dims auto", "  dim (0,0)->(6000,0) offset 2600\n"), {
      noCache: true,
      annotate: true,
      accessible: true,
    }).svg;
    expect(mixed).toMatch(/<text [^>]*data-arch-kind="dim" aria-hidden="true"[^>]*>6000<\/text>/);
    expect(figures(mixed).length).toBeGreaterThan(4);
  });

  it("a curved wall's radius and a round room's diameter are named as such", () => {
    const src = readFileSync(join(__dirname, "..", "examples", "aquarium.arch"), "utf8");
    const said = figures(compile(src, { noCache: true, annotate: true, accessible: true }).svg).map(([s]) => s);
    expect(said.some((s) => /^(Radius|Diameter) [\d.]+ millimetres$/.test(s))).toBe(true);
  });

  // The law over the corpus, on the Scene: every figure on the dimension layer that no element owns
  // is one `dims auto` drew, and each of those says something; nothing else is given words. The line of
  // wall thicknesses (card RM9.621) is the one text there with none: it is plain words, read as drawn.
  const dir = join(__dirname, "..", "examples");
  const files = readdirSync(dir)
    .filter((f) => f.endsWith(".arch"))
    .sort();
  it("over every example: every unowned dimension figure is named, and nothing else is", { timeout: 60_000 }, () => {
    let named = 0;
    const lines: string[] = [];
    for (const f of files) {
      const src = readFileSync(join(dir, f), "utf8");
      const c = compile(src, { noCache: true, annotate: true });
      const off = compile(src, { noCache: true });
      const scenes = c.pages ? c.pages.map((p) => p.scene) : c.scene ? [c.scene] : [];
      for (const [i, scene] of scenes.entries()) {
        const silent = scene.nodes.filter(
          (n) => n.prim.t === "text" && n.layer === "dims" && !n.elementId && !n.spoken,
        );
        for (const n of silent) lines.push(`${f} ${i + 1}: ${n.prim.t === "text" ? n.prim.value : ""}`);
        expect(silent.length, f).toBeLessThanOrEqual(1);
        for (const n of scene.nodes) {
          if (n === silent[0]) continue;
          const unowned = n.prim.t === "text" && n.layer === "dims" && n.elementId === undefined;
          expect(n.spoken !== undefined, `${f}: ${n.prim.t === "text" ? n.prim.value : n.prim.t}`).toBe(unowned);
          if (n.prim.t === "text" && n.spoken !== undefined) {
            named++;
            expect(n.spoken, f).toMatch(
              new RegExp(
                `^(Dimension|Radius|Diameter) ${n.prim.value.replace(/^[Rφ]/, "").replace(",", ".")} millimetres$`,
              ),
            );
          }
        }
      }
      // Without `annotate` no Scene node carries the words.
      for (const scene of off.pages ? off.pages.map((p) => p.scene) : off.scene ? [off.scene] : [])
        expect(
          scene.nodes.some((n) => n.spoken !== undefined),
          f,
        ).toBe(false);
    }
    expect(named).toBeGreaterThan(500);
    expect(lines).toEqual([
      "aquarium.arch 1: Wall thickness: exterior 300 · interior 200",
      "bungalow.arch 1: Wall thickness: exterior 200 · interior 100",
      "classroom-block.arch 1: Wall thickness: exterior 250 · interior 150",
      "clinic.arch 1: Wall thickness: exterior 200 · interior 100",
      "corner-cafe.arch 1: Wall thickness: exterior 200 · interior 100",
      "courtyard-house.arch 1: Wall thickness: exterior 300 · interior 100, 150, 200",
      "gallery-l.arch 1: Wall thickness: exterior 300 · interior 200",
      "garden-loft.arch 1: Wall thickness: exterior 200 · interior 100",
      "hillside-villa.arch 1: Wall thickness: exterior 200, 300 · interior 100, 200",
      "hillside-villa.arch 2: Wall thickness: exterior 300 · interior 100, 200",
      "knob-flat.arch 1: Wall thickness: exterior 200 · interior 100",
      "laneway-house.arch 1: Wall thickness: exterior 200 · interior 100",
      "library.arch 1: Wall thickness: exterior 300 · interior 200",
      "materials.arch 1: Wall thickness: exterior 200, 230, 300 · interior 100, 150",
      "museum-wing.arch 1: Wall thickness: exterior 300 · interior 200",
      "museum.arch 1: Wall thickness: exterior 300 · interior 200",
      "practice-office.arch 1: Wall thickness: exterior 200 · interior 100",
      "sheet-notes.arch 1: Wall thickness: exterior 200 · interior 100",
      "townhouse.arch 1: Wall thickness: exterior 300 · interior 100, 200",
      "townhouse.arch 2: Wall thickness: exterior 300 · interior 100, 200",
      "townhouse.arch 3: Wall thickness: exterior 300 · interior 100, 200",
      "transit-hall.arch 1: Wall thickness: exterior 400 interior 200, 300",
      "turning-stair.arch 1: Wall thickness: exterior 200 · interior 100",
      "turning-stair.arch 2: Wall thickness: exterior 200 · interior 100",
      "two-storey.arch 1: Wall thickness: exterior 200 · interior 100",
      "two-storey.arch 2: Wall thickness: exterior 200 · interior 100",
    ]);
  });
});
