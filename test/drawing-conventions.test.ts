/**
 * RM9.374: two invented office conventions read the same delivered sheet.
 * The sheet is measured once; each office interprets the same facts and neither touches the drawing.
 */
import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import {
  alderFinch,
  type Convention,
  type Finding,
  interpret,
  kestrelYard,
} from "../scripts/drawing-conventions/conventions.js";
import { receive, sheetNotes, source } from "../scripts/drawing-conventions/example.js";
import { type Facts, measure } from "../scripts/drawing-conventions/sheet.js";
import { sha256 } from "../scripts/dxf-receiver/receiver.js";
import { compile, describe, lint } from "../src/index.js";

const { svg, order } = sheetNotes();
const read = (text: string): Facts => {
  const facts = measure(text);
  if ("damaged" in facts) throw new Error(JSON.stringify(facts.damaged));
  return facts;
};
const facts = read(svg);
const finding = (f: Facts, c: Convention, rule: Finding["rule"], status?: Finding["status"]) =>
  interpret(f, c).findings.find((x) => x.rule === rule && (!status || x.status === status)) as
    | (Finding & { measured: Record<string, any> })
    | undefined;
const statuses = (f: Facts, c: Convention) => interpret(f, c).findings.map((x) => `${x.rule}: ${x.status}`);
/** Replace exactly one place, so a planted fault cannot silently miss the file. */
function plant(text: string, from: string | RegExp, to: string) {
  const out = text.replace(from, to);
  expect(out).not.toBe(text);
  return out;
}

suite("two office conventions read one sheet (RM9.374)", () => {
  it("measures the sheet without knowing any convention", () => {
    expect(facts.sheet).toMatchObject({ width: [420, "mm"], height: [297, "mm"], denom: 50, reason: null });
    expect(facts.layers).toEqual(["A-FLOR", "A-WALL", "A-DOOR", "A-GLAZ", "A-ANNO-TEXT", "A-ANNO-DIMS", "A-ANNO"]);
    expect(facts.titleBlock).toEqual({
      PROJECT: "Sheet Notes Flat",
      "DRAWN BY": "ArchLang",
      DATE: "2026-10-13",
      "DRAWING NO.": "A-101",
      REVISION: "B",
      SCALE: "1:50",
    });
    // Every text node the compiler placed is one run in the file, title block included.
    expect(facts.texts.length).toBe(svg.match(/<text /g)!.length);
    expect(facts.texts.every((t) => t.size !== null)).toBe(true);
    expect(JSON.stringify(facts)).not.toMatch(/Alder|Kestrel|pass|note/);
  });

  it("passes the same text and pens for one office and notes them for the other", () => {
    expect(statuses(facts, alderFinch)).toEqual(["layers: pass", "pen: pass", "text: pass", "titleBlock: pass"]);
    expect(statuses(facts, kestrelYard)).toEqual([
      "layers: pass",
      "pen: note",
      "text: note",
      "titleBlock: missing field",
    ]);
    const a = finding(facts, alderFinch, "text")!;
    const b = finding(facts, kestrelYard, "text")!;
    // The same measurement under both readings: 76 model units at 1:50 are 1.52 mm on paper.
    expect(a.measured.smallestMm).toBe(1.52);
    expect(b.measured.smallestMm).toBe(1.52);
    expect(a.basis).toBe("§4 Smallest text on paper");
    expect(b.basis).toBe("Sheet habits 2.4");
    expect(b.measured.below).toHaveLength(15);
    const row = (b.measured.below as { value: string; line: number }[]).find((t) => t.value === "PROJECT")!;
    expect(row).toMatchObject({ layer: null, value: "PROJECT", size: 76, paperMm: 1.52 });
    expect(svg.split("\n")[row.line - 1]).toContain(">PROJECT<");
    expect(interpret(facts, kestrelYard).convention).toEqual({ name: kestrelYard.name, version: "4.1" });
    expect(interpret(facts, kestrelYard).drawing).toBe(order.svgSha256);
    expect(finding(facts, kestrelYard, "titleBlock")!.measured.absent).toEqual(["CHECKED BY"]);
  });

  it("treats a pen exactly at the limit as at the limit, and one micrometre under as under", () => {
    // 6.5 model units at 1:50 are 0.13 mm, Kestrel Yard's own limit.
    const below = finding(facts, kestrelYard, "pen")!.measured.below as { model: number; paperMm: number }[];
    expect(facts.pens.some((p) => p.model === 6.5)).toBe(true);
    expect([...new Set(below.map((p) => p.model))].sort()).toEqual([4.5, 6.3]);
    // A hatch line is a pen too. It is written once, inside the fill pattern that draws it.
    expect(facts.pens.find((p) => p.pattern === "poche")).toEqual({
      layer: null,
      pattern: "poche",
      model: 6.3,
      count: 1,
      line: 2,
    });
    expect(below.some((p) => (p as { pattern?: string }).pattern === "poche")).toBe(true);
    // Each pattern a sheet defines is listed, a floor finish beside the wall hatch.
    const tiled = read(compile(source.replace("uses living", "uses living floor tile")).svg!);
    expect(tiled.pens.flatMap((p) => (p.pattern === undefined ? [] : [[p.pattern, p.model]]))).toEqual([
      ["poche", 6.3],
      ["hatch-tile-floor", 5.4],
    ]);
    const tighter: Convention = { ...kestrelYard, pen: { ...kestrelYard.pen, minMm: 0.131 } };
    expect((finding(facts, tighter, "pen")!.measured.below as { model: number }[]).some((p) => p.model === 6.5)).toBe(
      true,
    );
    const atLimit: Convention = { ...alderFinch, text: { ...alderFinch.text, minMm: 1.52 } };
    expect(finding(facts, atLimit, "text")!.status).toBe("pass");
  });

  it("gives each office the same reading in either order, alone, and after the other was withdrawn", () => {
    const alone = JSON.stringify(interpret(facts, alderFinch));
    const before = JSON.stringify(facts);
    const both = receive(svg, order, [alderFinch, kestrelYard]);
    const swapped = receive(svg, order, [kestrelYard, alderFinch]);
    if (both.result !== "read" || swapped.result !== "read") throw new Error("unread");
    expect(JSON.stringify(both.readings[0])).toBe(alone);
    expect(JSON.stringify(swapped.readings[1])).toBe(alone);
    expect(swapped.readings[0]).toEqual(both.readings[1]);
    // A faulty delivery in between leaves nothing behind for the next call.
    receive(svg.slice(0, 900), order, [kestrelYard]);
    interpret(read(plant(svg, 'width="420mm"', 'width="420in"')), kestrelYard);
    const withdrawn = receive(svg, order, [alderFinch]);
    const none = receive(svg, order, []);
    if (withdrawn.result !== "read" || none.result !== "read") throw new Error("unread");
    expect(JSON.stringify(withdrawn.readings)).toBe(`[${alone}]`);
    expect(none.readings).toEqual([]);
    expect(JSON.stringify(none.facts)).toBe(before);
    expect(JSON.stringify(facts)).toBe(before);
    // A convention cannot be edited in place by a later caller.
    expect(() => (kestrelYard.layers.required as string[]).push("X")).toThrow(TypeError);
    expect(() => ((alderFinch.pen as { minMm: number }).minMm = 9)).toThrow(TypeError);
  });

  it("finds a wrong unit by the two axes disagreeing, and then measures no paper size", () => {
    const wrong = read(plant(svg, 'width="420mm"', 'width="420in"'));
    expect(wrong.sheet).toMatchObject({
      width: [420, "in"],
      denom: null,
      reason: "scale unconfirmed: the axes disagree",
    });
    expect(wrong.sheet.ratio![1]).toBe(50);
    expect(wrong.sheet.ratio![0]).toBeCloseTo(21000 / (420 * 25.4), 9);
    for (const office of [alderFinch, kestrelYard]) {
      expect(finding(wrong, office, "pen")).toMatchObject({
        status: "missing field",
        measured: { sheet: wrong.sheet.reason },
      });
      expect(finding(wrong, office, "text")!.status).toBe("missing field");
      // The layers and the title block do not depend on the unit and read as before.
      expect(finding(wrong, office, "layers")).toEqual(finding(facts, office, "layers"));
      expect(finding(wrong, office, "titleBlock")).toEqual(finding(facts, office, "titleBlock"));
    }
    // Both axes mislabelled the same way agree with each other. The printed scale does not agree with them.
    const both = read(plant(plant(svg, 'width="420mm"', 'width="420cm"'), 'height="297mm"', 'height="297cm"'));
    expect(both.sheet).toMatchObject({
      ratio: [5, 5],
      stated: 50,
      denom: null,
      reason: "scale unconfirmed: the sheet size gives 1:5, the title block prints 1:50",
    });
    for (const office of [alderFinch, kestrelYard]) {
      expect(finding(both, office, "pen")).toMatchObject({
        status: "missing field",
        measured: { sheet: both.sheet.reason },
      });
      expect(finding(both, office, "text")!.status).toBe("missing field");
    }
    expect(facts.sheet.stated).toBe(50);
    // A true centimetre size is the same sheet: nothing about it is missing.
    const cm = read(plant(plant(svg, 'width="420mm"', 'width="42cm"'), 'height="297mm"', 'height="29.7cm"'));
    expect(cm.sheet.denom).toBeCloseTo(50, 9);
    expect(statuses(cm, alderFinch)).toEqual(statuses(facts, alderFinch));
    const bare = read(plant(plant(svg, 'width="420mm"', 'width="420"'), 'height="297mm"', 'height="297"'));
    expect(bare.sheet.reason).toBe("no paper: the size carries no unit");
    expect(finding(bare, alderFinch, "text")!.status).toBe("missing field");
  });

  it("reports the one text that carries no height, apart from the ones it measured", () => {
    const bare = read(plant(svg, / font-size="125"([^>]*>D01<)/, "$1"));
    for (const office of [alderFinch, kestrelYard]) {
      const missing = finding(bare, office, "text", "missing field")!;
      expect(missing.measured.withoutHeight).toHaveLength(1);
      expect(missing.measured.withoutHeight[0]).toMatchObject({ layer: "A-ANNO", value: "D01", size: null });
      expect(svg.split("\n")[missing.measured.withoutHeight[0].line - 1]).toContain(">D01<");
      // The measured texts keep their own verdict, and no other rule moves.
      const measured = interpret(bare, office).findings.filter(
        (x) => x.status !== "missing field" || x.rule !== "text",
      );
      expect(measured.map((x) => `${x.rule}: ${x.status}`)).toEqual(statuses(facts, office));
    }
  });

  it("reports an absent layer by name, apart from the pens and texts that remain", () => {
    const start = svg.indexOf('<g id="A-GLAZ"');
    const end = svg.indexOf("</g>\n", start) + 5;
    const without = read(svg.slice(0, start) + svg.slice(end));
    expect(finding(without, alderFinch, "layers")).toMatchObject({
      status: "missing field",
      measured: { absent: ["A-GLAZ"], present: facts.layers.filter((id) => id !== "A-GLAZ") },
    });
    // Kestrel Yard never asked for the glazing layer, so the same file is complete for it.
    expect(finding(without, kestrelYard, "layers")!.status).toBe("pass");
    expect(statuses(without, alderFinch).slice(1)).toEqual(statuses(facts, alderFinch).slice(1));
    // A renamed layer is absent under its asked-for name and present under the new one.
    const renamed = read(plant(svg, '<g id="A-WALL"', '<g id="WALLS"'));
    expect(finding(renamed, kestrelYard, "layers")!.measured.absent).toEqual(["A-WALL"]);
    expect(renamed.layers).toContain("WALLS");
  });

  it("pairs a caption with its value when a long value is stacked under it", () => {
    const long = compile(source.replace('project "Sheet Notes Flat"', 'project "Community Health Centre B"'));
    expect(long.diagnostics).toEqual([]);
    const row = long.svg!.split("\n").find((l) => l.includes(">PROJECT<"))!;
    // Stacked: the caption and the value are written at different heights.
    const y = (word: string) => row.match(new RegExp(`y="([^"]+)"[^>]*>${word}<`))![1];
    expect(y("PROJECT")).not.toBe(y("Community Health Centre B"));
    const stacked = read(long.svg!);
    expect(stacked.titleBlock).toMatchObject({
      PROJECT: "Community Health Centre B",
      "DRAWN BY": "ArchLang",
      SCALE: "1:50",
    });
    expect(statuses(stacked, alderFinch)).toEqual(statuses(facts, alderFinch));
    // A row printed with nothing in it is reported as empty, not as absent.
    const blank = read(plant(svg, />Sheet Notes Flat<\/text>/, "> </text>"));
    expect(finding(blank, alderFinch, "titleBlock")).toMatchObject({
      status: "missing field",
      measured: { absent: [], empty: ["PROJECT"] },
    });
    // A title block that only stamps the scale is recognised by its outline, not by an English caption.
    const stamped = read(compile(source.replace(/\n\s*title \{[^}]*\}/, "")).svg!);
    expect(stamped.titleBlock).toEqual({ SCALE: "1:50" });
    expect(finding(stamped, alderFinch, "titleBlock")!.measured.absent).toEqual([
      "PROJECT",
      "DRAWING NO.",
      "REVISION",
      "DATE",
    ]);
  });

  it("finds the printed scale by its value when the row is renamed, and says when only the axes speak", () => {
    const renamed = compile(
      source.replace("paper A3 landscape", 'paper A3 landscape\n  sheet text { scale "MASSSTAB" }'),
    );
    expect(renamed.diagnostics).toEqual([]);
    expect(read(renamed.svg!).titleBlock).toMatchObject({ MASSSTAB: "1:50" });
    expect(read(renamed.svg!).sheet).toMatchObject({
      denom: 50,
      stated: 50,
      confirmedBy: "the two axes and the printed scale",
    });
    const both = read(plant(plant(renamed.svg!, 'width="420mm"', 'width="420cm"'), 'height="297mm"', 'height="297cm"'));
    expect(both.sheet).toMatchObject({
      denom: null,
      stated: 50,
      confirmedBy: null,
      reason: "scale unconfirmed: the sheet size gives 1:5, the title block prints 1:50",
    });
    expect(finding(both, kestrelYard, "pen")!.status).toBe("missing field");
    expect(finding(both, kestrelYard, "text")!.status).toBe("missing field");
    // With no value of the shape 1:n anywhere in the block, the answer says what the scale rests on.
    const silent = read(plant(svg, ">1:50</text>", ">as noted</text>"));
    expect(silent.sheet).toMatchObject({ denom: 50, stated: null, confirmedBy: "the two axes alone" });
    expect(finding(silent, kestrelYard, "pen")!.measured.scale).toBe("the two axes alone");
    expect(finding(silent, kestrelYard, "text")!.measured.scale).toBe("the two axes alone");
    expect(finding(facts, kestrelYard, "pen")!.measured.scale).toBe("the two axes and the printed scale");
  });

  it("reports a stroke that states no width, apart from the pens it measured", () => {
    const layerTag = '<g id="A-DOOR" inkscape:groupmode="layer" inkscape:label="A-DOOR">';
    const bare = read(plant(svg, layerTag, `${layerTag}\n<line x1="0" y1="0" x2="900" y2="0" stroke="#333333"/>`));
    const line = svg.split("\n").indexOf(layerTag) + 2;
    for (const office of [alderFinch, kestrelYard]) {
      expect(finding(bare, office, "pen", "missing field")).toMatchObject({
        measured: { withoutWidth: [{ layer: "A-DOOR", model: null, count: 1, line }] },
      });
      // The measured pens keep their verdict, and no other rule moves.
      const rest = interpret(bare, office).findings.filter((x) => !(x.rule === "pen" && x.status === "missing field"));
      expect(rest.map((x) => `${x.rule}: ${x.status}`)).toEqual(statuses(facts, office));
    }
    // A shape with no stroke at all draws no pen and is not listed.
    expect(facts.pens.every((p) => p.model !== null)).toBe(true);
  });

  it("calls a broken file damaged and lets no office read it", () => {
    const cases: [string, string, RegExp][] = [
      ["truncated", svg.slice(0, Math.floor(svg.length / 2)), /never closes|cut off/],
      ["cut tag", plant(svg, '<g id="A-DOOR" ', '<g id="A-DOOR" <'), /cut off/],
      ["unclosed group", plant(svg, '</g>\n<g id="A-DOOR"', '<g id="A-DOOR"'), /closes nothing|never closes/],
      ["bad pen", plant(svg, 'stroke-width="25"', 'stroke-width="2x5"'), /stroke-width "2x5"/],
      ["bad height", plant(svg, 'font-size="130"', 'font-size="NaN"'), /font-size "NaN"/],
      ["not a drawing", "PK\u0003\u0004 not an svg", /cut off|never closes|characters outside/],
      ["empty", "", /never closes/],
    ];
    for (const [name, text, what] of cases) {
      const receipt = receive(text, { ...order, svgSha256: sha256(text) }, [alderFinch, kestrelYard]);
      expect(receipt.result, name).toBe("file damaged");
      if (receipt.result !== "file damaged") continue;
      expect(receipt.damage.damaged.map((d) => d.what).join("; "), name).toMatch(what);
      expect(JSON.stringify(receipt), name).not.toMatch(/readings|findings/);
    }
  });

  it("refuses to read another drawing against this order, however sound that drawing is", () => {
    const other = compile(source.replace("scale 1:50", "scale 1:100")).svg!;
    const receipt = receive(other, order, [alderFinch]);
    expect(receipt).toEqual({ result: "different drawing", expected: order.svgSha256, received: sha256(other) });
    // Read on its own order: the compiler sizes text for the paper, so the model height doubles at
    // 1:100 and the paper height does not move. A reading in model units would have called it changed.
    const half = read(other);
    expect(half.sheet.denom).toBe(100);
    expect(half.texts.find((t) => t.value === "PROJECT")!.size).toBe(152);
    expect(finding(half, alderFinch, "text")).toMatchObject({ status: "pass", measured: { smallestMm: 1.52 } });
    expect(statuses(half, kestrelYard)).toEqual(statuses(facts, kestrelYard));
  });

  it("says a drawing with no paper cannot be measured on paper, and lists the title rows it lacks", () => {
    const loose = read(compile(source.replace("paper A3 landscape", "").replace(/\n\s*title \{[^}]*\}/, "")).svg!);
    expect(loose.sheet.denom).toBeNull();
    expect(loose.titleBlock).toEqual({ SCALE: "NOT TO SCALE" });
    expect(statuses(loose, alderFinch)).toEqual([
      "layers: pass",
      "pen: missing field",
      "text: missing field",
      "titleBlock: missing field",
    ]);
  });

  it("leaves the source, the drawing and the architectural checks as they were", () => {
    const state = () => sha256(JSON.stringify([source, compile(source).svg, describe(source), lint(source)]));
    const before = state();
    receive(svg, order, [alderFinch, kestrelYard]);
    receive(svg, order, [kestrelYard]);
    expect(state()).toBe(before);
    expect(compile(source).svg).toBe(svg);
    // A receipt carries findings about the sheet and never an architectural diagnostic code.
    expect(JSON.stringify(receive(svg, order, [alderFinch, kestrelYard]))).not.toMatch(/\b[EW]_[A-Z_]+\b|"severity"/);
  });

  it("documents the commands and the limits it keeps", () => {
    const readme = readFileSync("scripts/drawing-conventions/README.md", "utf8");
    expect(readme).toContain("node --import tsx scripts/drawing-conventions/example.ts");
    expect(readme).toContain("fictional");
    expect(readme).toMatch(/not a standard/);
    for (const office of [alderFinch, kestrelYard]) expect(readme).toContain(office.version);
  });
});
