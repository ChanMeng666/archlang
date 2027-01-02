/**
 * The sheet marks in a DXF (card RM9.941): the north arrow and the title block stand where the SVG
 * draws them, each on a layer of its own; a hidden mark adds nothing; the scale bar is never written;
 * and nothing that is measured in the model moves.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { compile, type Scene, toDxf } from "../src/index.js";
import {
  dxfDeclaredLayers,
  dxfEntities,
  type DxfRecord,
  dxfRecords,
  dxfSection,
  dxfStructureProblems,
  groupOf,
} from "./helpers/dxf.js";

const NORTH = "A-ANNO-NRTH";
const TITLE = "A-ANNO-TTLB";
const CAP = 0.716;

const plan = (head: string) => `plan "P" {
  units mm
  ${head}
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "Hall"
  door id=d on w at 1500 width 900
  window id=g on w at 8000 width 1200
  dims auto
}`;
const TITLED = 'title { project "Tower" drawn_by "ABC" date "2026-01-01" }';

const compiled = (src: string) => {
  const r = compile(src, { noCache: true });
  expect(r.errors).toEqual([]);
  return { svg: r.svg, scene: r.scene! };
};
const num = (r: DxfRecord, code: number) => Number(groupOf(r, code));
const on = (dxf: string, layer: string) =>
  dxfRecords(dxfSection(dxf, "ENTITIES")).filter((r) => groupOf(r, 8) === layer);
const texts = (dxf: string, layer: string) =>
  on(dxf, layer)
    .filter((r) => r.type === "TEXT")
    .map((r) => ({ v: groupOf(r, 1), x: num(r, 11), y: -num(r, 21), size: num(r, 40) / CAP, anchor: num(r, 72) }));
const marks = (dxf: string) => dxfDeclaredLayers(dxf).filter((l) => l === NORTH || l === TITLE);

/** The same Scene (its room shapes are kept by identity) with both marks switched off. */
const hideMarks = (scene: Scene): Scene => {
  scene.northHidden = true;
  scene.chrome = { ...scene.chrome!, titleBlock: null };
  return scene;
};

const attr = (tag: string, name: string) => new RegExp(` ${name}="([^"]*)"`).exec(tag)?.[1];
const ANCHORS = ["start", "middle", "end"];
const svgTexts = (svg: string) =>
  [...svg.matchAll(/<text [^>]*>([^<]*)<\/text>/g)].map(([tag, v]) => ({
    v,
    x: Number(attr(tag, "x")),
    y: Number(attr(tag, "y")),
    size: Number(attr(tag, "font-size")),
    anchor: ANCHORS.indexOf(attr(tag, "text-anchor") ?? "start"),
  }));
type Text = ReturnType<typeof svgTexts>[number];
const same = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y) < 0.02;

describe("DXF sheet marks", () => {
  it.each(["up", "right", "30", "217"])("draws the north arrow the SVG draws, north %s", (north) => {
    const { svg, scene } = compiled(plan(`north ${north}`));
    const tag = /<polygon [^>]*transform="rotate[^>]*>/.exec(svg)![0];
    const [deg, cx, cy] = attr(tag, "transform")!
      .match(/-?[\d.]+/g)!
      .map(Number) as [number, number, number];
    const turn = (deg * Math.PI) / 180;
    const want = attr(tag, "points")!
      .split(" ")
      .map((p) => p.split(",").map(Number) as [number, number])
      .map(([x, y]) => ({
        x: cx + (x - cx) * Math.cos(turn) - (y - cy) * Math.sin(turn),
        y: cy + (x - cx) * Math.sin(turn) + (y - cy) * Math.cos(turn),
      }));
    const dxf = toDxf(scene);
    const got = on(dxf, NORTH)
      .filter((r) => r.type === "LINE")
      .map((r) => ({ x: num(r, 10), y: -num(r, 20) }));
    expect(got).toHaveLength(4);
    for (const [i, p] of want.entries()) expect(same(p, got[i]!), `${i}`).toBe(true);
    const word = texts(dxf, NORTH);
    expect(word.map((t) => t.v)).toEqual(["N"]);
    expect(svgTexts(svg).some((t) => t.v === "N" && t.anchor === 1 && same(t, word[0]!))).toBe(true);
    expect(dxfStructureProblems(dxf)).toEqual([]);
  });

  it("sets a wide north word where the SVG sets it, past the tip", () => {
    const { svg, scene } = compiled(plan('north right\n  sheet text { north "NORDEN" }'));
    const word = texts(toDxf(scene), NORTH);
    expect(word.map((t) => t.v)).toEqual(["NORDEN"]);
    expect(svgTexts(svg).some((t) => t.v === "NORDEN" && same(t, word[0]!))).toBe(true);
  });

  it("writes a title a CAD program would read codes in as it was typed", () => {
    const title = "20%%d ^J 厨房";
    const { scene } = compiled(plan(`title { project "${title}" }`));
    expect(scene.chrome!.titleBlock!.rows[0]!.v).toBe(title);
    const dxf = toDxf(scene);
    // `%%%` is the code for one percent sign, `^ ` for a caret and `\U+XXXX` for a character, so a
    // reader shows the title: ezdxf reads this back as `20%%d ^J 厨房`.
    expect(texts(dxf, TITLE).map((t) => t.v)).toEqual(["PROJECT", "20%%%%%%d ^ J \\U+53A8\\U+623F"]);
    expect(dxfStructureProblems(dxf)).toEqual([]);
  });

  it("draws the title block's frame, rules and words where the SVG does, a stacked row included", () => {
    const long = 'title { project "MMMMWWWWMMMMWWWWMMMM" drawn_by "ABC" }';
    for (const head of [TITLED, long, `paper a3 landscape\n  scale 1:50\n  ${TITLED}`]) {
      const { svg, scene } = compiled(plan(head));
      const dxf = toDxf(scene);
      const tb = scene.chrome!.titleBlock!;
      const got = texts(dxf, TITLE) as Text[];
      expect(got).toHaveLength(tb.rows.length * 2);
      const drawn = svgTexts(svg);
      for (const t of got) {
        const twin = drawn.find((s) => s.v === t.v && s.anchor === t.anchor && same(s, t));
        expect(twin, `${t.v} in ${head}`).toBeDefined();
        expect(Math.abs(twin!.size - t.size)).toBeLessThan(0.02);
      }
      const lines = on(dxf, TITLE).filter((r) => r.type === "LINE");
      expect(lines).toHaveLength(4 + tb.rows.length - 1);
      const xs = lines.flatMap((r) => [num(r, 10), num(r, 11)]);
      const ys = lines.flatMap((r) => [-num(r, 20), -num(r, 21)]);
      const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
      for (const [i, v] of [tb.x0, tb.y0, tb.x0 + tb.w, tb.y0 + tb.h].entries()) expect(box[i]).toBeCloseTo(v, 3);
    }
    expect(compiled(plan(long)).scene.chrome!.titleBlock!.rows.some((r) => r.stacked)).toBe(true);
  });

  it("gives each mark its own layer, and a hidden one none", () => {
    const layersOf = (head: string) => marks(toDxf(compiled(plan(head)).scene));
    expect(layersOf(TITLED)).toEqual([NORTH, TITLE]);
    expect(layersOf("north up")).toEqual([NORTH]);
    expect(layersOf(`north hidden\n  ${TITLED}`)).toEqual([TITLE]);
    expect(layersOf(`title hidden\n  ${TITLED}`)).toEqual([NORTH]);
    expect(layersOf(`north hidden\n  title hidden\n  ${TITLED}`)).toEqual([]);
  });

  it("writes neither on an axonometric view, a Scene with no chrome, or a plan that draws nothing", () => {
    const view = compile(plan(TITLED), { noCache: true, view: "iso" }).scene!;
    expect(marks(toDxf(view))).toEqual([]);
    const { chrome, ...bare } = compiled(plan(TITLED)).scene;
    expect(chrome).toBeDefined();
    expect(marks(toDxf(bare as Scene))).toEqual([]);
    expect(marks(toDxf(compiled('plan "P" { units mm }').scene))).toEqual([]);
  });

  it("never writes the scale bar", () => {
    const { svg, scene } = compiled(plan(TITLED));
    const bar = scene.chrome!.scaleBar;
    const figures = svgTexts(svg).filter((t) => Math.abs(t.y - (bar.y0 + bar.hgt + bar.fs)) < 0.02);
    expect(figures.length).toBeGreaterThanOrEqual(2);
    // The room-area note stands in this band; nothing else does.
    const inBand = dxfEntities(toDxf(scene)).filter((e) => {
      const at = (code: number) => Number(e.body.find(([c]) => c === code)?.[1]);
      return -at(20) >= bar.y0 - 0.02 && -at(20) <= bar.y0 + bar.hgt + 2 * bar.fs && at(10) <= bar.x0 + bar.barLen + 1;
    });
    const words = (e: (typeof inBand)[number]) => e.body.find(([c]) => c === 1)?.[1] ?? e.type;
    expect(inBand.map(words).filter((w) => !w.startsWith("Room areas "))).toEqual([]);
  });

  it("moves nothing that is measured: every other entity, block and handle is what it is without the marks", {
    timeout: 60_000,
  }, () => {
    const dir = join(__dirname, "..", "examples");
    let compared = 0;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".arch"))) {
      const r = compile(readFileSync(join(dir, f), "utf8"), {
        noCache: true,
        world: {
          read: (p) => {
            try {
              return readFileSync(join(dir, p), "utf8");
            } catch {
              return null;
            }
          },
          now: () => new Date(0),
        },
      });
      for (const scene of r.pages ? r.pages.map((p) => p.scene) : [r.scene!]) {
        const withMarks = toDxf(scene, { roomAreas: true });
        expect(marks(withMarks).length, f).toBeGreaterThan(0);
        const without = toDxf(hideMarks(scene), { roomAreas: true });
        expect(marks(without)).toEqual([]);
        expect(dxfSection(withMarks, "BLOCKS"), f).toEqual(dxfSection(without, "BLOCKS"));
        // The room-area note may give way to a mark, and it and the area loops are numbered after them.
        const noNote = (d: DxfRecord) => !(groupOf(d, 1) ?? "").startsWith("Room areas ");
        const plain = (dxf: string) =>
          dxfRecords(dxfSection(dxf, "ENTITIES"))
            .filter((d) => groupOf(d, 8) !== NORTH && groupOf(d, 8) !== TITLE && noNote(d))
            .map((d) => (groupOf(d, 8) === "A-AREA" ? { ...d, pairs: d.pairs.filter(([c]) => c !== 5) } : d));
        expect(plain(withMarks), f).toEqual(plain(without));
        compared++;
      }
    }
    expect(compared).toBeGreaterThan(20);
  });

  it("keeps the room-area note off the title block", () => {
    const { scene } = compiled(`plan "P" {
      units mm
      ${TITLED}
      wall id=w exterior thickness 200 { (0,0) (2500,0) (2500,3000) (0,3000) close }
      room id=r at (0,0) size 2500x3000 label "Hall"
    }`);
    const dxf = toDxf(scene);
    const note = texts(dxf, "A-ANNO-TEXT").find((t) => t.v!.startsWith("Room areas "))!;
    expect(note).toBeDefined();
    const tb = scene.chrome!.titleBlock!;
    const clear = note.y + note.size / 2 <= tb.y0 || note.y - note.size / 2 >= tb.y0 + tb.h;
    const width = note.v!.length * note.size * 0.4; // an underestimate, so a pass beside the block is real
    expect(clear || note.x + width <= tb.x0 || note.x >= tb.x0 + tb.w).toBe(true);
  });
});
