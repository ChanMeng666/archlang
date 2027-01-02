/**
 * Card RM9.950: a long name or dimension text is moved or wrapped onto the page, at its own size, clear of every
 * other text and line; where nothing is clear the page grows and the warning quotes the text; and a plan whose
 * text all fits draws as before. The oracle reads each drawn line at the width Roboto's own file gives its glyphs
 * (a full-width character is one em), turned with its text, and tests boxes by their separating axes.
 */
import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { describe, expect, it } from "vitest";
import { compileDrawing } from "../src/compile-drawing.js";
import { northBearingDeg } from "../src/algebra/d4.js";
import { historicalNorth, northArrowInk } from "../src/chrome-layout.js";
import { compile, describe as summary, lint } from "../src/index.js";
import { KEEP_MEASURES } from "../src/keep-measure.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { drawnLeaders } from "../src/scene-drawn.js";
import { keepOnPage, MAX_EDGE_WORK, wrapped } from "../src/sheet-edge.js";
import { SHEET_RENDERERS } from "../src/sheet-renderers.js";
import { toDxf } from "../src/export/dxf.js";
import { toPdf } from "../src/export/pdf.js";
import { placedLines } from "../src/export/text-lines.js";
import { drawnDigest } from "./byte-identity-baseline.js";
import { exampleNames, walkFiles } from "./helpers/corpus.js";
import { allStoreysDigestWith } from "./helpers/byte-identity-digest.js";
import { sha256 } from "./helpers/digest.js";
import { dxfEntities, type DxfEntity } from "./helpers/dxf.js";
import { readPdf } from "./helpers/pdf-content.js";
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
/** What the page draws beside the plan: the title block, scale bar, tables and north arrow. */
function chromeBoxes(s: Scene): [string, { x: number; y: number; w: number; h: number }][] {
  const { titleBlock: t, scaleBar: b, tables, north } = s.chrome!;
  const n = north ?? historicalNorth(s.bounds, s.sizes.margin, s.sizes.refDim);
  return [
    ...(t ? [["title block", { x: t.x0, y: t.y0, w: t.w, h: t.h }] as const] : []),
    ["scale bar", { x: b.x0, y: b.y0, w: b.barLen, h: b.hgt }] as const,
    ...(tables
      ? [
          [
            "tables",
            { x: tables.left, y: tables.top, w: tables.right - tables.left, h: tables.bottom - tables.top },
          ] as const,
        ]
      : []),
    ["north arrow", northArrowInk(n.cx, n.cy, n.r, n.fs, northBearingDeg(s.north), "N")] as const,
  ].map(([name, box]) => [name, box]);
}
/** What the text printing `value` is drawn over: another text, a line, a wall, a ground's edge or the page's own marks. */
function over(s: Scene, value: string): string[] {
  const i = s.nodes.findIndex(({ prim }) => prim.t === "text" && prim.value === value);
  const mine = boxes(s.nodes[i]!.prim as Text).map((b) => b.box);
  const hits = (shape: Pt[]) => mine.some((b) => !apart(b, shape));
  const edges = (ring: readonly Pt[]) => ring.some((a, k) => hits([a, ring[(k + 1) % ring.length]!]));
  const out: string[] = [];
  s.nodes.forEach(({ prim, layer, paint }, k) => {
    if (k === i) return;
    if (prim.t === "text" && boxes(prim).some((b) => hits(b.box))) out.push(`text ${prim.value}`);
    if (
      prim.t === "line" &&
      layer !== "dims" &&
      layer !== "floor" &&
      s.nodes[i]!.layer === "labels" &&
      hits([prim.a, prim.b])
    )
      out.push("line");
    if (layer === "wallFace" && prim.t === "region" && prim.loops.some(edges)) out.push("wall");
    if (layer === "floor" && paint.stroke && prim.t === "polygon" && edges(prim.pts)) out.push("ground edge");
  });
  for (const [name, { x, y, w, h }] of chromeBoxes(s))
    if (
      hits([
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ])
    )
      out.push(name);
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

describe("a name moved off its own floor", () => {
  const within = (s: Scene, value: string, x: number, y: number, w: number, h: number): boolean =>
    boxes(text(s, value)).some((b) =>
      [
        { x, y },
        { x: x + w, y },
        { x: x + w, y: y + h },
        { x, y: y + h },
      ].reduce((hit, _, i, ring) => hit || (i === 0 && !apart(b.box, ring)), false),
    );
  it.each([
    ["the north arrow", ""],
    ["an arrow that points down", "north down"],
    ["a legend", "legend"],
    ["a title block", 'title { project "Harbour House" drawn_by "CM" date "2026-01-01" }'],
  ])("keeps off the page's own marks: %s", (_, more) => {
    for (let n = 76; n <= 130; n += 2) {
      const name = `${ZH}${ZH}`.slice(0, n);
      const { scene } = draw(
        a4(
          `room at (0,1500) size 17000x3000 label "大厅"
  outdoor deck at (15500,0) size 1500x1500 label "${name}"`,
          `paper A4\n  scale 1:100\n  ${more}`,
        ),
      );
      expect(cut(scene)).toEqual([]);
      expect(over(scene, name), `${n} characters`).toEqual([]);
    }
  });

  const STORE = `${ZH}${ZH}`.slice(0, 130);
  const master = a4(
    `room id=master at (0,0) size 9000x6000 label "主卧"
  room id=store at (600,600) size 900x900 label "${STORE}"
  wall exterior thickness 200 { (0,0) (9000,0) (9000,6000) (0,6000) close }
  wall partition thickness 100 { (600,600) (1500,600) (1500,1500) (600,1500) close }`,
    "paper A4\n  scale 1:50",
  );
  it("stands on open paper, never on the room round it, and is led from its own floor", () => {
    const { scene } = draw(master);
    expect(cut(scene)).toEqual([]);
    expect(over(scene, STORE)).toEqual([]);
    expect(within(scene, STORE, 0, 0, 9000, 6000)).toBe(false);
    const [led, ...rest] = drawnLeaders(scene)!;
    expect(rest).toEqual([]);
    expect(led!.room).toBe("store");
    expect(led!.b.x > 600 && led!.b.x < 1500 && led!.b.y > 600 && led!.b.y < 1500).toBe(true);
    expect(scene.nodes.some(({ prim }) => prim.t === "line" && prim.a.x === led!.a.x && prim.b.x === led!.b.x)).toBe(
      true,
    );
  });

  const lawn = a4(`outdoor lawn at (0,0) size 18000x12000 label "Lawn"
  room id=store at (200,4000) size 1500x1500 label "${ZH}"
  walls from rooms exterior 200 partition 100`);
  it("is led when it stands on the lawn round its room, and is not then reported off its floor", () => {
    const { scene } = draw(lawn);
    expect(within(scene, ZH, 0, 0, 18000, 12000)).toBe(true);
    expect(over(scene, ZH)).toEqual([]);
    expect(drawnLeaders(scene)!.map((l) => l.room)).toEqual(["store"]);
    for (const src of [lawn, master]) expect(lint(src).filter((d) => d.code === "W_ANNOTATION_OVERLAP")).toEqual([]);
  });

  it("needs no leader on open paper beside its own room", () => {
    expect(drawnLeaders(draw(store(ZH)).scene)).toEqual([]);
  });
});

describe("a name moved on its own ground", () => {
  const HAN = ZH.repeat(3);
  const notched = (gap: string, n = 150) =>
    a4(`outdoor lawn polygon (0,0) (9000,0) ${gap} (18000,0) (18000,6000) (0,6000) label "${HAN.slice(0, n)}"`);
  it.each([
    ["a slot", "(9000,5400) (9600,5400) (9600,0)"],
    ["a notch as narrow as a line", "(9000,5400) (9020,5400) (9020,0)"],
    ["a pointed one", "(9300,5400) (9600,0)"],
  ])("never crosses its own outline, nor %s in it", (_, gap) => {
    for (let n = 150; n <= 180; n += 5) {
      const { scene, warned } = draw(notched(gap, n));
      expect(cut(scene)).toEqual([]);
      expect(warned).toEqual([]);
      expect(over(scene, HAN.slice(0, n)), `${n} characters`).toEqual([]);
      expect(text(scene, HAN.slice(0, n)).block!.lines.length).toBeGreaterThan(1);
    }
  });

  it("keeps off a balcony's own railing and posts", () => {
    for (let n = 144; n <= 180; n += 4) {
      const name = HAN.slice(0, n);
      const { scene } = draw(
        a4(`room at (0,1500) size 17000x3000 label "大厅"
  outdoor balcony at (3000,0) size 9000x1500 label "${name}"`),
      );
      const i = scene.nodes.findIndex(({ prim }) => prim.t === "text" && prim.value === name);
      const mine = boxes(scene.nodes[i]!.prim as Text).map((b) => b.box);
      const rail = scene.nodes.filter(
        ({ prim, layer }) => prim.t === "line" && layer !== "labels" && mine.some((b) => !apart(b, [prim.a, prim.b])),
      );
      expect(cut(scene)).toEqual([]);
      if (!scene.nodes[i]!.marginInk) expect(rail.length, `${n} characters`).toBe(0);
    }
  });
});

describe("a dimension's text moved", () => {
  it("is measured from its outer edge when it is tall: a line close past that is beside it", () => {
    let kept = 0;
    const loose: number[] = [];
    for (let gap = 1500; gap <= 3500; gap += 25) {
      const six = "Mechanical ventilation plant and switchgear ".repeat(15).trim();
      const { scene } = draw(
        a4(`dim (0,0)->(0,900) offset 0 text "${six}"
  dim (0,-9000)->(0,9000) offset ${-gap} text "18000"
  dim (0,-9000)->(0,9000) offset ${gap} text "18000"`),
      );
      const { prim, marginInk } = scene.nodes.find((n) => n.prim.t === "text" && n.prim.value === six)!;
      if (marginInk) continue;
      const t = prim as Text;
      const outer = Math.max(...boxes(t).flatMap((b) => b.box.map((p) => Math.abs(p.x))));
      kept++;
      if (t.block!.lines.length > 4 && gap - outer < 4 * t.size - 0.15 * t.size) loose.push(gap);
    }
    expect(loose).toEqual([]);
    expect(kept).toBeGreaterThan(0);
  });
  const SAID = LONG.slice(0, 200).trim();
  const two = (at: number, other: number) =>
    a4(`room at (0,0) size 6000x3000 label "Hall"
  dim (0,3000)->(0,0) offset ${at} text "${SAID}"
  dim (0,8000)->(0,-5000) offset ${other} text "13000"`);
  it.each([
    [0, -900],
    [0, 900],
    [-800, -1700],
    [-800, -200],
    [800, 1400],
    [800, 200],
  ])("never stands between its own line at %i and another at %i, nor nearer that one", (own, other) => {
    const { scene, warned } = draw(two(own, other));
    expect(cut(scene)).toEqual([]);
    const t = text(scene, SAID);
    const near = boxes(t).reduce((m, { at }) => Math.min(m, Math.abs(at.x - own)), Infinity);
    // Where no such place is found it stays on its line, and is quoted.
    if (warned.some((d) => d.message.includes(SAID.slice(0, 40))))
      expect(t.at.x).toBe(text(draw(two(own, other).replace("paper A4", "paper A1")).scene, SAID).at.x);
    else
      for (const { at } of boxes(t)) {
        expect((at.x - own) * (at.x - other)).toBeGreaterThan(0);
        expect(near).toBeLessThan(Math.abs(at.x - other));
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
      `The page is larger than its paper, and no clear place was found on the sheet for "${WORD.slice(0, 60)}…" ` +
        "at its size. Shorten that text, or use a larger sheet.",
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

  it("is quoted where the drawing was past its paper already, and read against the paper", () => {
    const src = a4(
      `room id=hall at (0,0) size 3000x40000 label "${WORD.slice(0, 64)}" at (8000,1500)`,
      "paper A4 portrait\n  scale 1:100",
    );
    const { scene, warned } = draw(src);
    // The text made it no wider than the paper: the building is what is past it.
    expect(scene.sheet!.page.w).toBe(21000);
    expect(scene.sheet!.grown).toBe(true);
    expect(warned.map((d) => d.message)).toEqual([expect.stringContaining(`for "${WORD.slice(0, 60)}`)]);
    expect(compile(src).diagnostics.map((d) => d.code)).toContain("W_SCALE_OVERFLOW");
  });

  it("names three of many, and the storey", () => {
    const dims = [0, 1, 2, 3, 4].map((i) => `dim (0,${i * 900})->(900,${i * 900}) text "${i}${WORD}"`).join("\n  ");
    expect(draw(a4(dims)).warned.map((d) => d.message)).toEqual([
      expect.stringMatching(/"0Pneu.*"1Pneu.*"2Pneu.* and 2 more at its size/),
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

it.each([
  ["设备间（A区）", /（$/m],
  ["设备间(备用)", /\($/m],
  ["储藏「B」【C】室", /[「【]$/m],
])("keeps the opening bracket of %s with what it opens", (name, bad) => {
  let broke = 0;
  for (let n = 2; n < 9; n++) {
    const lines = wrapped(name, n);
    if (!lines) continue;
    broke++;
    expect(lines.join("")).toBe(name);
    expect(lines.join("\n")).not.toMatch(bad);
    expect(lines.join("\n")).not.toMatch(/^[）)」】]/m);
  }
  expect(broke).toBeGreaterThan(2);
});

it("never parts a syllable written in its letters, nor a mark from its character", () => {
  for (const name of ["기계환기설비실과소방펌프실".normalize("NFD"), "がぎぐげござじずぜぞ".normalize("NFD")]) {
    const whole = new Set(name.normalize("NFC"));
    for (let n = 2; n < 9; n++) {
      const lines = wrapped(name, n)!;
      expect(lines.join("")).toBe(name);
      for (const l of lines) for (const c of l.normalize("NFC")) expect(whole.has(c), l).toBe(true);
    }
  }
});

it("writes a wrapped text's lines in the DIMENSION entity too", () => {
  const { scene } = draw(upright(LONG));
  const [dim] = dxfEntities(toDxf(scene), "ENTITIES").filter((e) => e.type === "DIMENSION");
  expect(dim!.body.find(([c]) => c === 1)![1]).toBe(text(scene, LONG).block!.lines.join("\\P"));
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

it("finds another place for a leader the north arrow comes down on", () => {
  const src = a4(
    `room at (0,0) size 9000x6000 label "主卧"
  room id=closet at (4000,2500) size 900x900 label "${ZH.repeat(2)}"`,
    "paper A4\n  scale 1:50",
  );
  /** Draw it with the arrow, once the name has moved, standing where `at` says. */
  const led = (at?: Pt) => {
    let calls = 0;
    const moved: typeof keepOnPage = (input) =>
      keepOnPage({
        ...input,
        arrow: (l, texts) => (calls++ && at ? { x: at.x - 150, y: at.y - 150, w: 300, h: 300 } : input.arrow(l, texts)),
      });
    const renderers = { ...SHEET_RENDERERS, keepOnPage: moved };
    const { scene } = compileDrawing(src, { noCache: true }, undefined, undefined, KEEP_MEASURES, renderers);
    return drawnLeaders(scene!)!.find((l) => l.room === "closet")!;
  };
  const { a, b } = led();
  for (const t of [0.15, 0.3, 0.5]) {
    const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
    const now = led(at);
    const arrow = [-150, 150].flatMap((x) => [-150, 150].map((y) => ({ x: at.x + x, y: at.y + y })));
    expect(apart([arrow[0]!, arrow[1]!, arrow[3]!, arrow[2]!], [now.a, now.b]), `${t} along it`).toBe(true);
  }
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
  const fixtures = walkFiles("test/fixtures", (f) => f.endsWith(".arch"));
  it("has fixtures to read", () => expect(fixtures.length).toBeGreaterThan(30));
  it.each(fixtures)("%s never reaches the pass", { timeout: 60_000 }, (name) => {
    const src = readFileSync(name, "utf8");
    const from = worldFor(dirname(name));
    const drawn = compileDrawing(src, { noCache: true, world: from }, undefined, undefined, KEEP_MEASURES, closed);
    expect(drawn.svg).toBe(compile(src, { noCache: true, world: from }).svg);
  });
  // Measured on `main` before this card.
  it("writes the PDF and the DXF it wrote", { timeout: 60_000 }, async () => {
    const { scene } = compile(readFileSync("examples/studio.arch", "utf8"), { noCache: true, world });
    expect(sha256(toDxf(scene!))).toBe("1a9afa7ce95197ec6f9497fb1be3a311dd816d36021b908c851078acb80a5ef9");
    // The PDF by what its streams say, not their compressed bytes, which are the machine's zlib's.
    expect(sha256(JSON.stringify(readPdf(await toPdf(scene!)).streams))).toBe(
      "b1cfa465e615433b87d5a8bb4acbd81aa81c923fe08cd7370fb13f56e45a892e",
    );
  });
  // Rows measured before this card. `test/iso-byte-identity.test.ts` holds every example's drawing, describe() and
  // lint() to its own; these five print much text.
  it.each(["studio", "knob-flat", "furnished-flat", "bungalow", "sheet-notes"])(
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

describe("the count", () => {
  // Each has a clear place beside it, which the small plan finds and the large one's count does not reach.
  const fences = (n: number) =>
    store(ZH).replace(
      /\n\}\n$/,
      `\n${Array.from({ length: n }, (_, i) => `  fence { (${5000 + i * 2},9000) (${16000 + i * 2},4500) }`).join("\n")}\n}\n`,
    );
  const curve = (n: number) => {
    const at = (i: number) => {
      const t = (2 * Math.PI * i) / n;
      return `(${Math.round(3000 + 3000 * Math.cos(t))},${Math.round(3000 + 3000 * Math.sin(t))})`;
    };
    return a4(`outdoor lawn polygon ${Array.from({ length: n }, (_, i) => at(i)).join(" ")} label "${ZH}${ZH}"`);
  };
  it.each([
    ["the index of what is drawn, a long sloping line by the cells it crosses", fences, 800, 3200],
    ["a text's sides times those of each shape it is read against", curve, 48, 400],
  ])("holds %s", { timeout: 60_000 }, (_, plan, few, many) => {
    expect(draw(plan(few)).warned).toEqual([]);
    const { scene, warned } = draw(plan(many));
    expect(warned.length).toBe(1);
    expect(cut(scene)).toEqual([]);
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
