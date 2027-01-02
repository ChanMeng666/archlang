/**
 * Card RM9.714: what a sheet table draws stays in its cell. The oracle reads only the drawn
 * primitives: every text of a table, at the width Roboto's own file gives it
 * (`test/helpers/roboto.ts`), stands inside the table's frame, crosses no column rule and meets no
 * other text of its row. One rule may be crossed: a room name's into AREA (backlog N.6).
 */
import { describe, expect, it } from "vitest";
import { compile, describe as facts, lint } from "../src/index.js";
import type { Scene, SceneNode } from "../src/scene.js";
import { notesRowCount } from "../src/sheet-tables.js";
import { robotoWidth } from "./helpers/roboto.js";

const scene = (src: string): Scene => {
  const out = compile(src, { noCache: true });
  expect(out.diagnostics.filter((d) => d.severity === "error")).toEqual([]);
  return out.scene!;
};
type Text = Extract<SceneNode["prim"], { t: "text" }>;
const textsOf = (s: Scene): Text[] => s.nodes.flatMap(({ prim }) => (prim.t === "text" ? [prim] : []));
const names = (s: Scene): string[] => textsOf(s).map((t) => t.value);

/** Each drawn table text that leaves its frame or crosses a column rule, and how many were read. */
function crossings(s: Scene): { read: number; out: string[] } {
  const t = s.chrome!.tables!;
  const boxes = [t.schedule, t.openings, t.outdoor, t.fixtures, t.legend, t.notes].filter((b) => !!b);
  const lines = s.nodes.flatMap(({ prim }) => (prim.t === "line" && prim.a.x === prim.b.x ? [prim] : []));
  const out: string[] = [];
  const spans: { y: number; x0: number; x1: number; value: string }[] = [];
  const area = t.schedule && t.schedule.x0 + t.schedule.cols[0]!.w + t.schedule.cols[1]!.w;
  let read = 0;
  for (const text of textsOf(s)) {
    const { x, y } = text.at;
    const box = boxes.find((b) => x >= b.x0 && x <= b.x0 + b.w && y > b.y0 && y < b.y0 + b.h);
    if (!box) continue;
    read++;
    const w = robotoWidth(text.value, text.size);
    const left = x - (text.anchor === "end" ? w : text.anchor === "middle" ? w / 2 : 0);
    const rules = lines.filter((l) => Math.min(l.a.y, l.b.y) < y && Math.max(l.a.y, l.b.y) > y).map((l) => l.a.x);
    const inner = rules.filter((r) => r > box.x0 && r < box.x0 + box.w);
    const eps = 1e-6 * text.size;
    if (left < box.x0 - eps || left + w > box.x0 + box.w + eps) out.push(`frame: ${text.value}`);
    for (const o of spans)
      if (o.y === y && o.x0 < left + w - eps && left < o.x1 - eps) out.push(`meets ${o.value}: ${text.value}`);
    spans.push({ y, x0: left, x1: left + w, value: text.value });
    for (const r of inner)
      if (r === area && box === t.schedule && text.anchor === "start") continue;
      else if (r > left + eps && r < left + w - eps) out.push(`rule: ${text.value}`);
  }
  return { read, out };
}

const W = (n: number): string => "W".repeat(n);
const room = (label: string, size = "4000x3000") => `room id=r at (0,0) size ${size} label "${label}"`;
const sheet = (body: string, scale = "scale 1:100") => `plan "A" {\n  paper A3\n  ${scale}\n  ${body}\n}\n`;
const wall = "wall id=w exterior thickness 200 { (0,0) (3000,0) }";

/** The report's sheets (F04, F05, F13), and the same text where the other tables print it. */
const OVERFLOWS: Record<string, string> = {
  "room name": `schedule rooms\n${room("West Wing Meeting Room West Wing Meeting Room", "12000x3000")}`,
  "room name in capitals": `schedule rooms\n${room(W(30))}`,
  "room zone heading": `schedule rooms\nzone z "${W(80)}" { ${room("A")} }`,
  "opening's room": `schedule openings\n${room(W(22), "9000x3000")}\nwalls from rooms exterior 200 partition 100\nwindow on r.right at center width 1200`,
  "opening's two rooms": `schedule openings\n${room(W(9))}\nroom id=q at (4000,0) size 4000x3000 label "${W(9)}"\nwalls from rooms exterior 200 partition 100\ndoor between r and q at center width 900`,
  "opening width": `schedule openings sizes\n${wall}\nwindow on w at center width 1001.05`,
  "opening width with a comma": `schedule openings sizes\nsheet text { decimal "," }\n${wall}\ndoor on w at center width 1100.25`,
  "outdoor name": `schedule outdoor\noutdoor id=y lawn at (0,0) size 4000x3000 label "${W(15)}"`,
  "outdoor zone heading": `schedule outdoor\nzone z "${W(60)}" { outdoor id=y lawn at (0,0) size 4000x3000 label "Y" }`,
  "legend zone": `legend\nzone z "${W(80)}" fill "#aaccee" { outdoor id=y lawn at (0,0) size 4000x3000 }`,
  "legend floor word": `sheet text { floor "Decorative surface finish" }\nlegend\n${room("Room")} floor tile`,
  "note in capitals": `notes "${W(57)}"`,
  "note of wide words": `notes "${Array.from({ length: 30 }, () => W(7)).join(" ")}"`,
  "ten notes": `notes ${Array.from({ length: 10 }, () => `"${W(57)}"`).join(" ")}`,
  "a hundred notes": `notes ${Array.from({ length: 100 }, () => `"${W(40)}"`).join(" ")}`,
  "legend words of 40 wide characters": `sheet text { floor "${"床".repeat(40)}" tile "${"磚".repeat(40)}" }\nlegend\n${room("Room")} floor tile`,
  "notes caption": `sheet text { notes "${"说明".repeat(20)}" }\nnotes "A"`,
  "notes caption and ten notes": `sheet text { notes "${"说明".repeat(20)}" }\nnotes ${Array.from({ length: 10 }, () => '"A"').join(" ")}`,
  "the outside's own long word": `sheet text { exterior "${"外".repeat(40)}" }\nschedule openings\n${room(W(22))}\nwalls from rooms exterior 200 partition 100\ndoor on r.right at center width 900`,
};

describe("a sheet table's text stays in its cell", () => {
  for (const [name, body] of Object.entries(OVERFLOWS))
    for (const scale of ["scale 1:100", "scale 1:75"])
      it(`${name}, ${scale}`, () => {
        const { read, out } = crossings(scene(sheet(body, scale)));
        expect(out).toEqual([]);
        expect(read).toBeGreaterThan(1);
      });

  it("holds on a page with no paper, turned and mirrored in a `place`", () => {
    const body = `component c() { ${room(W(22))} \n wall id=w exterior thickness 200 { (0,0) (4000,0) }\n window on w at center width 1001.05 }`;
    for (const turn of ["", "rotate 90", "mirror x", "rotate 180 mirror y"]) {
      const s = scene(
        `plan "A" {\n schedule rooms\n schedule openings\n ${body}\n place c() as p at (0,0) ${turn}\n}\n`,
      );
      expect(names(s)).toContain("1001.05");
      expect(crossings(s).out, turn).toEqual([]);
    }
  });
});

describe("what a cut keeps", () => {
  it("marks the cut, keeps the figures beside it and leaves `describe()` the whole name", () => {
    const label = "West Wing Meeting Room West Wing Meeting Room";
    const src = sheet(`schedule rooms\n${room(label, "12000x3000")}`);
    const name = scene(src).chrome!.tables!.schedule!.rows[0]!.name;
    expect(name).toMatch(/^West Wing Meeting Room.*\.\.\.$/);
    expect(label.startsWith(name.slice(0, -3))).toBe(true);
    expect(names(scene(src))).toContain("36.00");
    expect(facts(src).rooms![0]!.label).toBe(label);
  });

  it("a name a count of characters would cut, but that fits its cell, is not cut", () => {
    for (const label of [
      "Utility and little linen",
      "Kitchen / Living area",
      "Accessible WC / shower",
      "Kitchen / Dining / Living",
    ])
      expect(scene(sheet(`schedule rooms\n${room(label)}`)).chrome!.tables!.schedule!.rows[0]!.name).toBe(label);
  });

  it("never splits a cluster", () => {
    const s = scene(sheet(`schedule rooms\n${room("É".normalize("NFD").repeat(40))}`));
    expect(s.chrome!.tables!.schedule!.rows[0]!.name).toMatch(/^(?:E\u0301)+\.\.\.$/);
  });
});

describe("the WIDTH column", () => {
  const widthOf = (w: string, kind = "window", text = ""): { cell: string; facts: unknown } => {
    const src = sheet(`schedule openings sizes\n${text}\n${wall}\n${kind} on w at center width ${w}`);
    const d = facts(src) as { windows?: { width: number }[]; doors?: { width: number }[] };
    return {
      cell: scene(src).chrome!.tables!.openings!.rows[0]!.width,
      facts: (d.windows?.[0] ?? d.doors?.[0])!.width,
    };
  };
  it("never prints a positive width as 0", () => {
    for (const kind of ["window", "door"]) {
      expect(widthOf("0.004", kind)).toEqual({ cell: "<0.01", facts: 0.004 });
      expect(widthOf("0.005", kind).cell).toBe("0.01");
    }
    expect(widthOf("0.004", "window", 'sheet text { decimal "," }').cell).toBe("<0,01");
  });

  it("is as wide as it was for a figure that fits, and the sheet fit reads the same width", () => {
    const col = (w: string) => {
      const s = scene(sheet(`schedule openings\n${wall}\nwindow on w at center width ${w}`));
      return s.chrome!.tables!.openings!.cols[2]!.w / s.sizes.refDim;
    };
    expect(col("1200")).toBeCloseTo(0.07, 12);
    expect(col("900.5")).toBeCloseTo(0.07, 12);
    expect(col("1001.05")).toBeGreaterThan(0.07);
  });
});

describe("NOTES", () => {
  it("is no wider for two- and three-figure numbers, and its rows are the rows the fit counts", () => {
    const widths = new Set<string>();
    for (const n of [1, 9, 10, 99, 100]) {
      const notes = Array.from({ length: n }, () => W(50));
      const t = scene(sheet(`notes ${notes.map((x) => `"${x}"`).join(" ")}`, "scale 1:200")).chrome!.tables!.notes!;
      widths.add(t.w.toFixed(6));
      expect(t.lines.length + 1).toBe(notesRowCount(notes));
    }
    expect(widths.size).toBe(1);
  });

  it("breaks between words where it can, and drops no character", () => {
    const lines = (note: string) => scene(sheet(`notes "${note}"`)).chrome!.tables!.notes!.lines.map((l) => l.text);
    expect(lines(`${W(12)} ${W(12)} ${W(12)} ${W(12)}`)).toEqual([`${W(12)} ${W(12)} ${W(12)}`, W(12)]);
    expect(lines(W(100)).join("")).toBe(W(100));
  });

  it("warns nothing new: the sheet still fits", () => {
    expect(lint(sheet(`notes "${W(57)}"`)).map((d) => d.code)).toEqual([]);
  });
});
