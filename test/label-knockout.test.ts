/**
 * The knock-out of a floor or ground hatch under a label (card SR7.37) masks that hatch alone,
 * inside its own ring, and never strokes over a wall.
 *
 * A room's name and area on a `floor` pattern, and a ground surface's label on its hatch, are drawn
 * over a hatch drawn through a `<mask>` that is black round the text: the pattern stops short of
 * the letters. The first version painted a floor-coloured halo on the label pass, after the walls,
 * and a label set against a wall erased its face (review of #1135). These tests hold the shape
 * that replaced it: only a floor-pass hatch carries a mask, the mask's frame is that hatch's own
 * ring, nothing else in the drawing moves, and a surface with no hatch (a balcony) gets none. An
 * opening tag's circle or box is filled with the page colour.
 */

import { describe as suite, expect, it } from "vitest";
import { compile } from "../src/index.js";
import { DEFAULT_THEME, THEMES } from "../src/theme.js";

const plan = (body: string): string => `plan "K" {\n  units mm\n  ${body}\n}\n`;

/** A room whose label sits a few hundred mm from its left wall (a narrow room, a long name). */
const NARROW = (floor: string): string =>
  plan(
    `room id=a at (0,0) size 1600x3000 label "Women"${floor}\n  room id=b at (1600,0) size 3000x3000 label "Hall"\n  walls from rooms exterior 200 partition 100\n  door on a.bottom at 800 from start width 800`,
  );

/** Every `<mask …>…</mask>` of a drawing, sliced by `indexOf` (no lazy regex over compiler output). */
const masksOf = (svg: string): string[] => {
  const out: string[] = [];
  for (let at = svg.indexOf("<mask "); at >= 0; at = svg.indexOf("<mask ", at + 1)) {
    out.push(svg.slice(at, svg.indexOf("</mask>", at) + "</mask>".length));
  }
  return out;
};

/** Every element that is drawn through a mask. */
const maskedOf = (svg: string): string[] => svg.split("\n").filter((l) => l.includes(' mask="url(#'));

suite("a hatched room's label knocks its floor pattern out", () => {
  it("draws the room's hatch through a mask, and nothing else through one", () => {
    const { svg, errors } = compile(NARROW(" floor timber"), { noCache: true });
    expect(errors).toEqual([]);
    expect(masksOf(svg)).toHaveLength(1);
    const masked = maskedOf(svg);
    expect(masked).toHaveLength(1);
    expect(masked[0]).toContain('fill="url(#hatch-timber)"');
    expect(masked[0]).toContain('mask="url(#knockout-0)"');
    // The first version's stroke halo is gone: no text is painted with a stroke under its fill.
    expect(svg).not.toContain("paint-order");
    for (const t of svg.match(/<text [^>]*>/g) ?? []) expect(t).not.toContain("stroke=");
  });

  it("moves nothing else: without the pattern, its mask and the mask attribute, the plain plan is left", () => {
    const floored = compile(NARROW(" floor timber"), { noCache: true }).svg;
    const plain = compile(NARROW(""), { noCache: true }).svg;
    const at = floored.indexOf('<pattern id="hatch-timber"');
    const pattern = floored.slice(at, floored.indexOf("</pattern>", at) + "</pattern>".length);
    const stripped = masksOf(floored)
      .reduce((s, m) => s.replace(m, ""), floored.replace(pattern, ""))
      .split("\n")
      .filter((l) => !l.includes('"url(#hatch-timber)"'))
      .join("\n");
    // Every wall, door, fixture and label line is byte-identical: the knock-out drew over none.
    expect(stripped).toBe(plain);
  });

  it("never reaches past the room's ring: the mask is framed by it and acts on its hatch alone", () => {
    const { svg, scene } = compile(NARROW(" floor timber"), { noCache: true });
    const hatch = scene!.nodes.find((n) => n.layer === "floor" && n.prim.t === "hatch")!;
    if (hatch.prim.t !== "hatch") throw new Error("no hatch");
    const xs = hatch.prim.region.flat().map((p) => p.x);
    const ys = hatch.prim.region.flat().map((p) => p.y);
    const [mask] = masksOf(svg);
    const frame =
      /<mask id="knockout-0" maskUnits="userSpaceOnUse" x="([^"]*)" y="([^"]*)" width="([^"]*)" height="([^"]*)">/.exec(
        mask!,
      );
    expect(frame).not.toBeNull();
    expect(frame!.slice(1).map(Number)).toEqual([
      Math.min(...xs),
      Math.min(...ys),
      Math.max(...xs) - Math.min(...xs),
      Math.max(...ys) - Math.min(...ys),
    ]);
    // The element drawn through it is the room's own ring, filled with its pattern.
    const ring = hatch.prim.region[0]!.map((p) => `${p.x},${p.y}`).join(" L ");
    expect(maskedOf(svg)[0]).toContain(`d="M ${ring} Z"`);
  });

  it("knocks out only under the texts standing in the hatch: the plain neighbour's label adds no hole", () => {
    const { svg } = compile(NARROW(" floor timber"), { noCache: true });
    const holes = masksOf(svg)[0]!.match(/M [^Z]*Z/g) ?? [];
    // "Women" and its area figure: one box each.
    expect(holes).toHaveLength(2);
  });

  it("a plan with no floor pattern carries no mask", () => {
    expect(masksOf(compile(NARROW(""), { noCache: true }).svg)).toEqual([]);
  });
});

suite("ground surfaces", () => {
  const ground = (kind: string): string =>
    plan(
      `room id=a at (0,0) size 4000x3000 label "Room"\n  walls from rooms exterior 200 partition 100\n  outdoor ${kind} at (0,3200) size 4000x2000 label "Out"`,
    );

  it("a hatched surface's label knocks its hatch out", () => {
    const { svg, errors } = compile(ground("lawn"), { noCache: true });
    expect(errors).toEqual([]);
    expect(masksOf(svg)).toHaveLength(1);
    expect(maskedOf(svg)).toHaveLength(1);
  });

  it("a surface with no hatch (a balcony) gets no knock-out", () => {
    const { svg, errors } = compile(ground("balcony"), { noCache: true });
    expect(errors).toEqual([]);
    expect(svg).toContain(">Out<");
    expect(masksOf(svg)).toEqual([]);
    expect(maskedOf(svg)).toEqual([]);
  });
});

suite("opening tags", () => {
  const tagged = plan(
    `room id=a at (0,0) size 4000x3000 label "A" floor timber\n  walls from rooms exterior 200 partition 100\n  door on a.bottom at 2000 from start width 900\n  window on a.top width 1200\n  schedule openings`,
  );

  it.each([
    ["the default theme", "", DEFAULT_THEME.bg],
    ["mono", "\n  theme mono", THEMES.mono!.bg!],
    ["dark", "\n  theme dark", THEMES.dark!.bg!],
  ])("%s: a tag's circle and box are filled with the page colour", (_, theme, bg) => {
    const { scene, errors } = compile(tagged.replace("schedule openings", `schedule openings${theme}`), {
      noCache: true,
    });
    expect(errors).toEqual([]);
    // Each tag is its ring, then its text (`openingTagNodes`): the circle or box just before a
    // `D01`/`W01` text (the schedule table's own `D01` cell follows a rule or another cell).
    const nodes = scene!.nodes;
    const rings = nodes.flatMap((n, i) => {
      const prev = nodes[i - 1];
      const tag = n.layer === "annotations" && n.prim.t === "text" && /^[DW]\d+$/.test(n.prim.value);
      return tag && prev && (prev.prim.t === "circle" || prev.prim.t === "polygon") ? [prev] : [];
    });
    expect(rings.map((r) => r.prim.t).sort()).toEqual(["circle", "polygon"]);
    for (const r of rings) expect(r.paint.fill).toBe(bg);
  });
});
