/**
 * Card RM9.950: a long name or dimension text is moved or wrapped onto the page, at its own size, clear of every
 * other text and line; where nothing is clear the page grows and the warning quotes the text; and a plan whose
 * text all fits draws as before. The oracle reads each drawn line at the width Roboto's own file gives its glyphs
 * (a full-width character is one em), turned with its text, and tests boxes by their separating axes.
 */
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { compileDrawing } from "../src/compile-drawing.js";
import { compile, describe as summary, lint } from "../src/index.js";
import { KEEP_MEASURES } from "../src/keep-measure.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { type keepOnPage, MAX_EDGE_WORK, wrapped } from "../src/sheet-edge.js";
import { SHEET_RENDERERS } from "../src/sheet-renderers.js";
import { toDxf } from "../src/export/dxf.js";
import { placedLines } from "../src/export/text-lines.js";
import { drawnDigest } from "./byte-identity-baseline.js";
import { exampleNames } from "./helpers/corpus.js";
import { allStoreysDigestWith } from "./helpers/byte-identity-digest.js";
import { dxfEntities, type DxfEntity } from "./helpers/dxf.js";
import { robotoWidth } from "./helpers/roboto.js";
import { worldFor } from "./helpers/world.js";

type Text = Extract<SceneNode["prim"], { t: "text" }>;
type Pt = { x: number; y: number };

const draw = (src: string) => {
  const out = compile(src, { noCache: true });
  expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return { scene: out.scene!, pages: out.pages, svg: out.svg, warned: out.diagnostics.filter(overflow) };
};
const overflow = (d: { code?: string }) => d.code === "W_DRAWING_OVERFLOW";

const width = (line: string, size: number): number =>
  [...line].reduce((w, c) => w + (c > "\u2e7f" ? size : robotoWidth(c, size)), 0);
/** Each drawn line's box on the sheet, its middle `i` pitches down the text before the text is turned. */
function boxes(t: Text): { line: string; at: Pt; box: Pt[] }[] {
  const th = ((t.rotate ?? 0) * Math.PI) / 180;
  const on = (a: number, b: number): Pt => ({
    x: t.at.x + Math.cos(th) * a - Math.sin(th) * b,
    y: t.at.y + Math.sin(th) * a + Math.cos(th) * b,
  });
  const lines = t.block?.lines ?? [t.value];
  return lines.map((line, i) => {
    const y = (i - (lines.length - 1) / 2) * (t.block?.pitch ?? 0);
    const w = width(line, t.size);
    const from = t.anchor === "start" ? 0 : t.anchor === "end" ? -w : -w / 2;
    const h = 0.36 * t.size;
    return { line, at: on(0, y), box: [on(from, y - h), on(from + w, y - h), on(from + w, y + h), on(from, y + h)] };
  });
}
const apart = (p: Pt[], q: Pt[]): boolean =>
  [p, q].some((r) =>
    r.some((a, i) => {
      const b = r[(i + 1) % r.length]!;
      const along = (z: Pt): number => z.x * (b.y - a.y) - z.y * (b.x - a.x);
      const [s, t] = [p.map(along), q.map(along)];
      return Math.max(...s) <= Math.min(...t) || Math.max(...t) <= Math.min(...s);
    }),
  );
const pageOf = (s: Scene) =>
  s.sheet?.page ?? {
    x: s.bounds.minX - s.chrome!.margin.left,
    y: s.bounds.minY - s.chrome!.margin.top,
    w: s.width,
    h: s.height,
  };
const textsOf = (s: Scene): Text[] => s.nodes.flatMap(({ prim }) => (prim.t === "text" ? [prim] : []));
/** The lines the page's edge cuts. */
function cut(s: Scene): string[] {
  const p = pageOf(s);
  const inside = ({ x, y }: Pt) => x >= p.x - 1 && x <= p.x + p.w + 1 && y >= p.y - 1 && y <= p.y + p.h + 1;
  return textsOf(s).flatMap((t) => boxes(t).flatMap(({ line, box }) => (box.every(inside) ? [] : [line])));
}
/** What the text printing `value` is drawn over: another text, a wall, a ground's edge or the title block. */
function over(s: Scene, value: string): string[] {
  const i = s.nodes.findIndex(({ prim }) => prim.t === "text" && prim.value === value);
  const mine = boxes(s.nodes[i]!.prim as Text).map((b) => b.box);
  const hits = (shape: Pt[]) => mine.some((b) => !apart(b, shape));
  const edges = (ring: readonly Pt[]) => ring.some((a, k) => hits([a, ring[(k + 1) % ring.length]!]));
  const out: string[] = [];
  s.nodes.forEach(({ prim, layer, paint }, k) => {
    if (k === i) return;
    if (prim.t === "text" && boxes(prim).some((b) => hits(b.box))) out.push(`text ${prim.value}`);
    if (layer === "wallFace" && prim.t === "region" && prim.loops.some(edges)) out.push("wall");
    if (layer === "floor" && paint.stroke && prim.t === "polygon" && edges(prim.pts)) out.push("ground edge");
  });
  const t = s.chrome!.titleBlock;
  if (t) {
    const [x, y] = [t.x0 + t.w, t.y0 + t.h];
    if (
      hits([
        { x: t.x0, y: t.y0 },
        { x, y: t.y0 },
        { x, y },
        { x: t.x0, y },
      ])
    )
      out.push("title block");
  }
  return out;
}
const text = (s: Scene, value: string): Text => textsOf(s).find((t) => t.value === value)!;

const a4 = (body: string, head = "paper A4\n  scale 1:100") => `plan "A" {\n  ${head}\n  ${body}\n}\n`;
const ZH = "地下二层机械通风设备与消防水泵联合控制室（含备用电源间）及附属储藏间、工具间与检修通道".repeat(2);
const SIGN = "Mechanical ventilation plant and switchgear room with standby generator and fuel store ";
const LONG = SIGN.repeat(3).trim();
const WORD = "Pneumono".repeat(40);
const GATE =
  "Service yard gate, clear width between the brick piers, measured at 1200 above the finished paving level, with the gate standing fully open against the wall";
const TITLE = 'paper A4\n  scale 1:100\n  title { project "Harbour House" drawn_by "CM" date "2026-01-01" }';

const store = (label: string, more = "") =>
  a4(`room id=hall at (0,0) size 17000x3000 label "大厅"
  room id=store at (0,3000) size 1500x1500 label "${label}"${more}
  walls from rooms exterior 200 partition 100`);
const upright = (label: string) =>
  a4(`room id=hall at (0,0) size 6000x3000 label "Hall"\n  dim (0,3000)->(0,0) offset 800 text "${label}"`);
const gate = (label: string) =>
  a4(
    `room id=hall at (0,0) size 18000x12000 label "Hall"\n  dim (18000,12000)->(15500,12000) offset -900 text "${label}"`,
    TITLE,
  );

describe("a text the page's edge would cut", () => {
  it.each([
    ["a long Chinese name", store(ZH), ZH, 200],
    ["a vertical dimension", upright(LONG), LONG, 250],
    ["a dimension beside the title block", gate(GATE), GATE, 250],
    ["a sloping dimension", a4(`dim (0,0)->(3000,3000) text "${"测".repeat(200)}"`), "测".repeat(200), 250],
    [
      "a room on a lawn",
      a4(`outdoor lawn at (0,0) size 18000x12000 label "Lawn"
  room id=store at (200,4000) size 1500x1500 label "${ZH}及库房设备用品间"
  walls from rooms exterior 200 partition 100`),
      `${ZH}及库房设备用品间`,
      200,
    ],
  ])("%s is whole on the sheet, clear and as large as it was", (_, src, value, size) => {
    const { scene, warned } = draw(src);
    expect(cut(scene)).toEqual([]);
    expect(over(scene, value)).toEqual([]);
    expect(text(scene, value).size).toBe(size);
    expect(scene.sheet!.grown).toBe(false);
    expect(warned).toEqual([]);
  });

  it("takes its area figure along, and stays nearer its own room than any other", () => {
    const { scene } = draw(store(ZH));
    const name = text(scene, ZH);
    const area = textsOf(scene).find((t) => t.at.x === name.at.x && /m²/.test(t.value))!;
    expect(area.at.y).toBeGreaterThan(name.at.y);
    // Below the store (its outer face is at 4600), not on the hall.
    expect(name.at.y).toBeGreaterThan(4600);
  });

  it("keeps a vertical dimension's line beside its text, the further lines away from it", () => {
    const t = text(draw(upright(LONG)).scene, LONG);
    expect(t.rotate).toBe(-90);
    const ys = boxes(t).flatMap((b) => b.box.map((p) => p.y));
    expect(Math.min(...ys)).toBeLessThan(1500);
    expect(Math.max(...ys)).toBeGreaterThan(1500);
    for (const { at } of boxes(t)) expect(at.x).toBeGreaterThan(800);
  });

  it("only wraps a name its author pinned", () => {
    const src = a4(`room id=hall at (0,0) size 18000x3000 label "${(SIGN + SIGN).trim()}" at (2000,1500)`);
    const t = text(draw(src).scene, (SIGN + SIGN).trim());
    expect(t.at.x).toBe(2000);
    expect(t.block!.lines.length).toBeGreaterThan(1);
    expect(cut(draw(src).scene)).toEqual([]);
  });

  it("leaves a name pinned off the page where its author put it", () => {
    const src = a4(`room id=hall at (0,0) size 4000x3000 label "Hall" at (2000,20000)`);
    const { scene, warned } = draw(src);
    expect(text(scene, "Hall").at.x).toBe(2000);
    expect(scene.sheet!.grown).toBe(false);
    expect(warned).toEqual([]);
    expect(compile(src).diagnostics.map((d) => d.code)).toContain("W_ROOM_LABEL_OUTSIDE");
  });

  it("is whole on every storey, and on a page with no paper", () => {
    const floors = draw(
      `plan "L" {\n  paper A4\n  scale 1:100\n${[1, 2].map((n) => `  level ${n} {\n    room at (0,0) size 6000x3000 label "Hall"\n    dim (0,3000)->(0,0) offset 800 text "${LONG}"\n  }`).join("\n")}\n}`,
    );
    expect(floors.pages!.length).toBe(2);
    for (const p of floors.pages!) expect(cut(p.scene)).toEqual([]);
    for (const label of [LONG, WORD]) {
      const open = draw(`plan "A" { outdoor lawn at (0,0) size 4000x3000 label "${label}" }`);
      expect(cut(open.scene)).toEqual([]);
      expect(open.warned).toEqual([]);
    }
  });
});

describe("a text with no clear place", () => {
  const word = (label: string, head?: string) => a4(`outdoor lawn at (0,0) size 4000x3000 label "${label}"`, head);

  it("is quoted by the warning, and the page grows to hold it", () => {
    const { scene, warned } = draw(word(WORD));
    expect(cut(scene)).toEqual([]);
    expect(scene.sheet!.grown).toBe(true);
    expect(warned.map((d) => d.message)).toEqual([
      `The page grew past its paper to hold "${WORD.slice(0, 60)}…": no clear place for that text was found on the ` +
        "sheet at its size. Shorten it, or use a larger sheet.",
    ]);
    expect(word(WORD).slice(warned[0]!.span!.start, warned[0]!.span!.end)).toContain("paper A4");
  });

  it.each([
    ["a shorter text", word(WORD.slice(0, 80))],
    ["a much shorter one", word("Pneumono")],
    ["spaces to wrap at", word(WORD.replaceAll("Pneumono", "Pneumono ").trim())],
    ["a larger sheet", word(WORD, "paper A1\n  scale 1:100")],
  ])("%s clears it", (_, src) => {
    const { scene, warned } = draw(src);
    expect(warned).toEqual([]);
    expect(cut(scene)).toEqual([]);
  });

  it("names three of many, and the storey", () => {
    const dims = [0, 1, 2, 3, 4].map((i) => `dim (0,${i * 900})->(900,${i * 900}) text "${i}${WORD}"`).join("\n  ");
    expect(draw(a4(dims)).warned.map((d) => d.message)).toEqual([
      expect.stringMatching(/"0Pneu.*"1Pneu.*"2Pneu.* and 2 more: /),
    ]);
    const two = draw(
      `plan "L" {\n  paper A4\n  scale 1:100\n  level 1 { room at (0,0) size 6000x3000 label "Hall" }\n  level 2 {\n    room at (0,0) size 6000x3000 label "Hall"\n    dim (0,0)->(900,0) offset -900 text "${WORD}"\n  }\n}`,
    );
    expect(two.warned).toEqual([expect.objectContaining({ level: 2 })]);
  });
});

it("breaks beside a full-width character, never before closing punctuation or after an opening bracket", () => {
  for (let n = 2; n < 30; n++) {
    const lines = wrapped(ZH, n)!;
    expect(lines.join("")).toBe(ZH);
    expect(lines.length).toBe(n);
    for (const l of lines) expect(l).not.toMatch(/^[）、，。]|（$/);
  }
  expect(wrapped("Plant room", 2)).toEqual(["Plant", "room"]);
  expect(wrapped(WORD, 2)).toBeNull();
});

it("places each line of a turned text in the DXF and the PDF where the SVG does", () => {
  const { scene } = draw(upright(LONG));
  const t = text(scene, LONG);
  const want = boxes(t);
  expect(want.length).toBeGreaterThan(1);
  const val = (e: DxfEntity, code: number) => e.body.find(([c]) => c === code)?.[1];
  const dxf = toDxf(scene);
  const drawn = ["BLOCKS", "ENTITIES"].flatMap((s) => dxfEntities(dxf, s)).filter((e) => e.type === "TEXT");
  for (const { line, at } of want) {
    const near = drawn.filter(
      (e) =>
        val(e, 1) === line && Math.abs(Number(val(e, 11)) - at.x) < 0.1 && Math.abs(Number(val(e, 21)) + at.y) < 0.1,
    );
    expect(near.length, `${line} at ${at.x},${at.y}`).toBe(1);
  }
  // The PDF turns each line about the point it is handed.
  expect(placedLines(t).map((l) => l.value)).toEqual(want.map((b) => b.line));
  placedLines(t).forEach((l, i) => {
    expect(l.at.x).toBeCloseTo(want[i]!.at.x, 6);
    expect(l.at.y).toBeCloseTo(want[i]!.at.y, 6);
  });
});

describe("a plan whose text all fits", () => {
  const closed = {
    ...SHEET_RENDERERS,
    keepOnPage: (() => {
      throw new Error("the page cut a text");
    }) as unknown as typeof keepOnPage,
  };

  const names = exampleNames();
  const world = worldFor("examples");
  it("has examples to read", () => expect(names.length).toBeGreaterThan(30));
  // So no example can change: what draws when the pass is not reached is what drew before it.
  it.each(names)("%s never reaches the pass", (name) => {
    const src = readFileSync(`examples/${name}`, "utf8");
    const drawn = compileDrawing(src, { noCache: true, world }, undefined, undefined, KEEP_MEASURES, closed);
    expect(drawn.errors).toEqual([]);
  });
  // Rows measured before this card. `test/iso-byte-identity.test.ts` holds every example's drawing, describe() and
  // lint() to its own; these five print the most text.
  it.each(["studio", "knob-flat", "furnished-flat", "bungalow", "aquarium"])(
    "%s is byte for byte as it was",
    (name) => {
      const src = readFileSync(`examples/${name}.arch`, "utf8");
      expect(allStoreysDigestWith({ compile, describe: summary, lint }, src, { world })).toBe(drawnDigest(name));
    },
  );
  it("the check above can fail", () => {
    const drawn = (src: string) => compileDrawing(src, { noCache: true }, undefined, undefined, KEEP_MEASURES, closed);
    expect(() => drawn(upright(LONG))).toThrow("the page cut a text");
    expect(drawn(upright("Hall")).errors).toEqual([]);
  });
});

it("stops at its count, with every text still whole", () => {
  expect(MAX_EDGE_WORK).toBeLessThanOrEqual(600_000);
  const dims = Array.from({ length: 150 }, (_, i) => `dim (0,${i * 50})->(900,${i * 50}) text "${i} ${LONG}"`).join(
    "\n  ",
  );
  const { scene, warned } = draw(a4(dims));
  expect(cut(scene)).toEqual([]);
  expect(warned.length).toBe(1);
});
