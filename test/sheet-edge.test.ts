/**
 * Card RM9.715: the paper's edge cuts nothing, the scale bar and the title block stand apart, and
 * the overflow warnings say so. The oracle reads the laid-out Scene: every drawn text at the width
 * Roboto's own file gives it (`test/helpers/roboto.ts`), turned with the text, lies on the page.
 */
import { describe, expect, it } from "vitest";
import { northArrowInk, northWordAt, scaleBarLabel } from "../src/chrome-layout.js";
import { compile, describe as facts, lint } from "../src/index.js";
import type { Scene } from "../src/scene.js";
import { inkWidth } from "../src/text-metrics.js";
import { robotoWidth } from "./helpers/roboto.js";

const compiled = (src: string) => {
  const out = compile(src, { noCache: true });
  expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return { scene: out.scene!, codes: out.diagnostics.map((d) => d.code), svg: out.svg!, diagnostics: out.diagnostics };
};

const pageOf = (s: Scene) =>
  s.sheet?.page ?? {
    x: s.bounds.minX - s.chrome!.margin.left,
    y: s.bounds.minY - s.chrome!.margin.top,
    w: s.width,
    h: s.height,
  };

/** What the page's edge cuts, or the bar and the title block print over each other; and the texts read. */
function cut(s: Scene): { read: number; out: string[] } {
  const p = pageOf(s);
  const eps = 1e-6 * s.sizes.refDim;
  const inside = (x: number, y: number): boolean =>
    x >= p.x - eps && x <= p.x + p.w + eps && y >= p.y - eps && y <= p.y + p.h + eps;
  const out: string[] = [];
  let read = 0;
  for (const { prim: t } of s.nodes) {
    if (t.t !== "text") continue;
    read++;
    for (const line of t.block?.lines ?? [t.value]) {
      const w = robotoWidth(line, t.size);
      const turn = ((t.rotate ?? 0) * Math.PI) / 180;
      const from = t.anchor === "start" ? 0 : t.anchor === "end" ? -w : -w / 2;
      for (const d of [from, from + w])
        if (!inside(t.at.x + Math.cos(turn) * d, t.at.y + Math.sin(turn) * d)) out.push(line);
    }
  }
  const { scaleBar: bar, titleBlock: title } = s.chrome!;
  const end = bar.x0 + bar.barLen + robotoWidth(scaleBarLabel(bar), bar.fs) / 2;
  if (!bar.hidden && (!inside(bar.x0, bar.y0) || !inside(end, bar.y0))) out.push("scale bar");
  if (title && (!inside(title.x0, title.y0) || !inside(title.x0 + title.w, title.y0))) out.push("title block");
  if (title && !bar.hidden && end > title.x0 && bar.x0 < title.x0 + title.w) out.push("bar over title");
  return { read, out };
}

const LONG = "会议室".repeat(56);
const room = (label: string, size = "4000x3000") => `room id=r at (0,0) size ${size} label "${label}"`;
const a4 = (body: string, scale = "scale 1:100", paper = "paper A4") =>
  `plan "A" {\n  ${paper}\n  ${scale}\n  ${body}\n}\n`;

describe("the scale bar and the title block (F06, F09)", () => {
  const wall = "wall exterior thickness 10 { (0,0) (120,0) }";
  const PLANS: Record<string, string> = {
    "an enlargement": a4(wall, "scale 1:1"),
    "twice the size": a4(wall, "scale 2:1"),
    "1:2": a4(wall, "scale 1:2"),
    "an enlargement with no title block": a4(`title hidden\n${wall}`, "scale 1:1"),
    "a small drawing with no paper": `plan "A" { ${wall} }`,
    "a tall plan whose band cannot move down": a4("room id=r at (0,0) size 4000x17700"),
    "a slender plan with no paper": `plan "A" { room id=r at (0,0) size 1000x10000 title { project "A" } }`,
    "the same, its scale bar hidden": `plan "A" { scale 1:100 hidden room id=r at (0,0) size 1000x10000 title { project "A" } }`,
    "a comma for the decimal point": a4(`sheet text { decimal "," }\n${wall}`, "scale 1:1"),
  };
  for (const [name, src] of Object.entries(PLANS)) it(name, () => expect(cut(compiled(src).scene).out).toEqual([]));

  it("a shorter bar is labelled the length it draws, in the plan's decimal mark", () => {
    for (const [scale, text, label] of [
      ["scale 1:1", "", "0.02 m"],
      ["scale 1:2", "", "0.05 m"],
      ["scale 1:1", 'sheet text { decimal "," }', "0,02 m"],
    ] as const) {
      const bar = compiled(a4(`${text}\n${wall}`, scale)).scene.chrome!.scaleBar;
      expect(scaleBarLabel(bar)).toBe(label);
      expect(Number.parseFloat(label.replace(",", ".")) * 1000).toBe(bar.barLen);
    }
  });

  it("a bar that stood clear keeps its length and its place", () => {
    const { scene } = compiled(a4(room("Room")));
    expect(scene.chrome!.scaleBar.barLen).toBe(2000);
    expect(compiled(a4(wall, "scale 1:5")).scene.chrome!.scaleBar.barLen).toBe(500);
  });
});

describe("long text at the paper's edge (F07, F08)", () => {
  const PLANS: Record<string, string> = {
    "a written dimension": `dim (0,0)->(3000,0) text "${"測".repeat(140)}"`,
    "a vertical one": `dim (0,0)->(0,3000) text "${"測".repeat(140)}"`,
    "one on a slope": `dim (0,0)->(3000,3000) text "${"測".repeat(200)}"`,
    "an outdoor name": `outdoor id=y lawn at (0,0) size 4000x3000 label "${LONG}"`,
    "a room's name": `${room(LONG, "3000x3000")}\nwalls from rooms exterior 200 partition 100`,
  };
  for (const [name, body] of Object.entries(PLANS)) {
    it(`${name} is whole on a page that grew, and the fit says so`, () => {
      const src = a4(body);
      const { scene, codes, diagnostics } = compiled(src);
      const { read, out } = cut(scene);
      expect(out).toEqual([]);
      expect(read).toBeGreaterThan(0);
      expect(scene.sheet!.grown).toBe(true);
      expect(codes).toContain("W_DRAWING_OVERFLOW");
      expect(facts(src).sheet).toMatchObject({ fits: true, drawing_fits: false });
      expect(diagnostics.find((d) => d.code === "W_DRAWING_OVERFLOW")!.message).toContain("Shorten the name");
    });

    it(`${name}: each remedy the warning names clears it`, () => {
      const shorter = body.replace(/"[^"]{100,}"/, (s) => `${s.slice(0, 41)}"`);
      for (const src of [a4(shorter), a4(body, "scale 1:100", "paper A2")]) {
        const { scene, codes } = compiled(src);
        expect(codes).not.toContain("W_DRAWING_OVERFLOW");
        expect(scene.sheet!.grown).toBe(false);
        expect(cut(scene).out).toEqual([]);
      }
    });
  }

  it("holds in a turned and a mirrored `place`, on an upper storey and with no paper", () => {
    const body = `component c() { outdoor id=y lawn at (0,0) size 4000x3000 label "${LONG}" }`;
    for (const turn of ["rotate 90", "mirror x"]) {
      const { scene, codes } = compiled(a4(`${body}\nplace c() as p at (0,0) ${turn}`));
      expect(cut(scene).out).toEqual([]);
      expect(codes).toContain("W_DRAWING_OVERFLOW");
    }
    const storeys = compile(
      a4(
        `level 0 { ${room("Room")} }\nlevel 1 { ${room("Room")} outdoor id=y lawn at (0,4000) size 4000x3000 label "${LONG}" }`,
      ),
    );
    expect(storeys.diagnostics.map((d) => d.code)).toContain("W_DRAWING_OVERFLOW");
    for (const p of storeys.pages!) expect(cut(p.scene).out).toEqual([]);
    expect(cut(compiled(`plan "A" { ${PLANS["a written dimension"]} }`).scene).out).toEqual([]);
  });

  it("text that reaches past the margin but not off the paper moves nothing and warns nothing", () => {
    const short = compiled(a4(`outdoor id=y lawn at (0,0) size 4000x3000 label "${"会".repeat(120)}"`));
    expect(short.codes).toEqual([]);
    expect(short.scene.chrome!.margin.left).toBe(1500);
    expect(short.scene.sheet!.grown).toBe(false);
  });

  it("a room's long name of short words wraps on its floor and warns nothing", () => {
    const { codes } = compiled(
      a4(
        `${room("Meeting room and ".repeat(8).trim(), "4000x16000")}\nwalls from rooms exterior 200 partition 100`,
        "scale 1:100",
        "paper A4 portrait",
      ),
    );
    expect(codes).not.toContain("W_DRAWING_OVERFLOW");
  });
});

describe("W_TITLE_OVERFLOW (F10, F11)", () => {
  const titles = (src: string) => lint(src).filter((d) => d.code === "W_TITLE_OVERFLOW");
  const storeys = (name: string, rest = "") =>
    a4(`${rest}\nlevel 0 { ${room("Room")} }\nlevel 1 "${name}" { ${room("Room")} }`);

  for (const name of ["上层办公室".repeat(5), "W".repeat(30), "Mezzanine and plant rooms over the hall"])
    it(`a storey called ${name.slice(0, 12)}… is reported at its level, and the hint clears it`, () => {
      const src = storeys(name);
      const [d, ...rest] = titles(src);
      expect(rest).toEqual([]);
      expect(d!.level).toBe(1);
      expect(src.slice(d!.span!.start, d!.span!.end)).toMatch(/^level 1 /);
      const most = Number(/ to (\d+) characters or fewer/.exec(d!.hints![0]!)![1]);
      expect(most).toBeGreaterThan(5);
      expect(titles(storeys(name.slice(0, most)))).toEqual([]);
      expect(titles(storeys(name.slice(0, most - 1)))).toEqual([]);
    });

  it("is silent for an ordinary storey and with the title block hidden, and once for a long title", () => {
    expect(titles(storeys("Ground floor"))).toEqual([]);
    expect(titles(storeys("上层办公室".repeat(5), "title hidden"))).toEqual([]);
    expect(titles(storeys("First", `title { project "${"a".repeat(40)}" }`))).toHaveLength(1);
  });

  it("a project in capitals that leaves the frame is reported, and the hint clears it", () => {
    const src = (v: string) => a4(`title { project "${v}" }\n${room("Room")}`);
    const [d] = titles(src("W".repeat(22)));
    expect(d!.message).toContain("out of the block's frame");
    const most = Number(/ to (\d+) characters or fewer/.exec(d!.hints![0]!)![1]);
    for (const n of [most, most - 1]) expect(titles(src("W".repeat(n)))).toEqual([]);
    expect(titles(src("W".repeat(most + 1)))).toHaveLength(1);
    expect(titles(src("a".repeat(25)))).toEqual([]);
  });

  it("the words for a scale with no paper are judged where `sheet text` writes them", () => {
    const src = `plan "A" {\n scale 1:50\n sheet text { not_to_scale "${"比".repeat(30)}" }\n ${room("Room")}\n}\n`;
    const [d] = titles(src);
    expect(src.slice(d!.span!.start, d!.span!.end)).toContain("not_to_scale");
  });
});

describe("the north arrow's word (F12)", () => {
  it("never covers the arrow's tip, and N stands where it stood", () => {
    const [r, fs] = [450, 260];
    for (let deg = 0; deg < 360; deg++) {
      const turn = (deg * Math.PI) / 180;
      const tip = { x: Math.sin(turn) * r, y: -Math.cos(turn) * r };
      for (const word of ["North", "正北方向", "WWWWWW", "N", "北"]) {
        const at = northWordAt(0, 0, r, fs, deg, word);
        const clear = Math.abs(at.x - tip.x) >= inkWidth(word, fs) / 2 || Math.abs(at.y - tip.y) >= fs / 2;
        expect(clear, `${word} at ${deg}`).toBe(true);
      }
      const n = northWordAt(0, 0, r, fs, deg, "N");
      expect(n.x).toBe(Math.sin(turn) * (r + fs * 0.8));
      expect(n.y).toBe(-Math.cos(turn) * (r + fs * 0.8));
    }
  });

  it("stays on the page", () => {
    for (const north of ["right", "left", "up", "down", "45"])
      for (const [paper, size] of [
        ["", "4000x3000"],
        ["", "100x10000"],
        ["paper A4 scale 1:100", "4000x3000"],
        ["paper A4 scale 1:100", "26700x3000"],
      ] as const) {
        const { scene } = compiled(
          `plan "A" { ${paper}\n sheet text { north "WWWWWW" }\n north ${north}\n ${room("Room", size)} }`,
        );
        const { cx, cy, r, fs } = scene.chrome!.north ?? {
          cx: scene.bounds.maxX - scene.sizes.refDim * 0.045,
          cy: scene.bounds.minY - scene.sizes.margin * 0.55,
          r: scene.sizes.refDim * 0.045,
          fs: scene.sizes.refDim * 0.026,
        };
        const bearing = { right: 90, left: 270, up: 0, down: 180, "45": 45 }[north]!;
        const ink = northArrowInk(cx, cy, r, fs, bearing, "WWWWWW");
        const p = pageOf(scene);
        expect(ink.x, `${north} ${size}`).toBeGreaterThanOrEqual(p.x - 1e-6 * p.w);
        expect(ink.x + ink.w, `${north} ${size}`).toBeLessThanOrEqual(p.x + p.w * (1 + 1e-6));
      }
  });
});
