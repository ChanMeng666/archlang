/**
 * `level … slab <mm>`, `level … clear <mm>` and `height <mm> clear <mm>` (RM6.1: MF-D1, RM-D17): what
 * each storey's `describe().heights` reports, the refusals and the warning, the words as names, the
 * printer, and Plan JSON's `dropped` rows. The byte-identity law is `test/slab-clear-byte-identity.test.ts`.
 */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, format, lint } from "../src/index.js";
import { planToJson } from "../src/plan-json.js";
import { ROOT } from "./helpers/rectilinear-rooms-law.js";

const SHELL = `    wall id=s exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    room id=a at (0,0) size 6000x4000 label "Hall" uses hall`;
const plan = (body: string): string => `plan "P" {\n  units mm\n${body}\n}\n`;
const level = (head: string): string => `  level ${head} {\n${SHELL}\n  }`;

type Heights = Record<string, unknown>;
/** Each storey's `heights` block without its walls, lowest storey first. */
const heightsOf = (src: string): Heights[] => {
  const d = describe(src) as unknown as { heights?: Heights; levels?: { heights?: Heights }[] };
  const blocks = d.levels ? d.levels.map((l) => l.heights) : [d.heights];
  return blocks.map((h) => {
    const { walls: _walls, ...rest } = h ?? {};
    return rest;
  });
};
const codesOf = (src: string): string[] => compile(src, { noCache: true }).diagnostics.map((d) => d.code ?? "");

suite("slab and clear: the heights each storey reports", () => {
  it("the fixture: derived below each written slab, authored on the top storey", () => {
    const src = readFileSync(join(ROOT, "test/fixtures/slab-clear/levels.arch"), "utf8");
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([
      { storey_height: 2510, elevation: 0, clear_height: 2190, clear_height_source: "derived" },
      { storey_height: 2750, elevation: 2510, slab: 320, clear_height: 2430, clear_height_source: "derived" },
      { storey_height: 2750, elevation: 5260, slab: 320, clear_height: 2340, clear_height_source: "authored" },
    ]);
  });

  it("a single-storey plan reports its `clear` as written, and none without one", () => {
    const src = readFileSync(join(ROOT, "test/fixtures/slab-clear/single.arch"), "utf8");
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([
      { storey_height: 2600, elevation: 0, clear_height: 2340, clear_height_source: "authored" },
    ]);
    // Without the clause the plan writes neither form: no clear-height key at all.
    expect(heightsOf(src.replace("height 2600 clear 2340", "height 2600"))).toEqual([
      { storey_height: 2600, elevation: 0 },
    ]);
  });

  it("every omitted reason, never a guess", () => {
    const src = plan(
      [
        level("1 height 3000"), // the storey above writes no slab
        level("2"), // its own height is the default 3000
        level("3 slab 300"), // the top storey writes no clear
      ].join("\n"),
    );
    expect(heightsOf(src).map((h) => h.clear_height_omitted)).toEqual([
      "no-slab-above",
      "default-storey-height",
      "top-storey",
    ]);
    expect(heightsOf(src).map((h) => h.slab)).toEqual([undefined, undefined, 300]);
    const thick = plan([level("1 height 3000"), level("2 slab 3000")].join("\n"));
    expect(heightsOf(thick)[0]!.clear_height_omitted).toBe("slab-above-too-thick");
    expect(heightsOf(plan(`  height 2700\n${SHELL}`))).toEqual([{ storey_height: 2700, elevation: 0 }]);
  });

  it("a plan-level binding feeds every clause, and nothing is drawn", () => {
    const src = plan(`  let s = 300\n  let h = 3000\n${level("1 height h clear h - s")}\n${level("2 slab s")}`);
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)[0]).toMatchObject({ clear_height: 2700, clear_height_source: "authored" });
    const bare = plan(`  let s = 300\n  let h = 3000\n${level("1 height h")}\n${level("2")}`);
    const a = compile(src, { noCache: true });
    const b = compile(bare, { noCache: true });
    expect(a.pages!.map((p) => p.svg)).toEqual(b.pages!.map((p) => p.svg));
  });
});

suite("slab and clear: refusals and the warning", () => {
  it("W_CLEAR_HEIGHT_MISMATCH when the written clear disagrees with the derived one; the written one stands", () => {
    const src = plan([level("1 height 3000 clear 2400"), level("2 slab 300")].join("\n"));
    const d = compile(src, { noCache: true }).diagnostics;
    expect(d.map((x) => [x.code, x.severity, x.level])).toEqual([["W_CLEAR_HEIGHT_MISMATCH", "warning", 1]]);
    expect(d[0]!.message).toContain("2700");
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("clear 2400");
    expect(heightsOf(src)[0]).toMatchObject({ clear_height: 2400, clear_height_source: "authored" });
    // Equal to the 0.001 mm the language prints: no warning.
    expect(codesOf(plan([level("1 height 3000 clear 2700.0002"), level("2 slab 300")].join("\n")))).toEqual([]);
  });

  /** `[code, level, the text its span covers]` of each diagnostic. */
  const found = (src: string): unknown[] =>
    compile(src, { noCache: true }).diagnostics.map((d) => [
      d.code,
      d.level,
      d.span && src.slice(d.span.start, d.span.end),
    ]);

  it("W_STOREY_TOO_LOW when the slab above is as deep as the storey, on that storey's height (RM6.1d)", () => {
    const at = (h: string, slab: string, clear = ""): string =>
      plan([level(`1 height ${h}${clear}`), level(`2 height 3000 slab ${slab}`)].join("\n"));
    expect(found(at("300", "320"))).toEqual([["W_STOREY_TOO_LOW", 1, "height 300"]]);
    // The bound: equal is reported (nothing is left), one step of the printed precision under is not.
    expect(found(at("300", "300"))).toEqual([["W_STOREY_TOO_LOW", 1, "height 300"]]);
    expect(found(at("300.0004", "300"))).toEqual([["W_STOREY_TOO_LOW", 1, "height 300.0004"]]);
    expect(found(at("300.001", "300"))).toEqual([]);
    // One warning for one storey: a written `clear` with no value to compare adds none.
    expect(found(at("300", "320", " clear 2400"))).toEqual([["W_STOREY_TOO_LOW", 1, "height 300"]]);
    // The remedy: raise the height, or thin the slab.
    expect(found(at("3000", "320"))).toEqual([]);
    expect(found(at("300", "200"))).toEqual([]);
    const text = compile(at("300", "320"), { noCache: true }).diagnostics[0]!;
    expect(text.message).toContain("`height 300`");
    expect(text.message).toContain("`slab 320`");
    // The plan's own `height` stands for a storey that writes none, and is what the span names: a
    // line of no storey, so the diagnostic has no `level` and the message says which storey it is.
    const shared = plan(`  height 300\n${level("1")}\n${level("2 height 3000 slab 320")}`);
    expect(found(shared)).toEqual([["W_STOREY_TOO_LOW", undefined, "height 300"]]);
    expect(compile(shared, { noCache: true }).diagnostics[0]!.message).toMatch(/^Level 1's /);
    // The lowest storey's own slab has no storey under it, and an unwritten height is no number to judge.
    expect(found(plan([level("1 height 300 slab 320"), level("2")].join("\n")))).toEqual([]);
    expect(found(plan([level("1"), level("2 slab 3200")].join("\n")))).toEqual([]);
    // Every storey between the first and the last is judged against the one above it.
    const three = plan([level("1 height 3000"), level("2 height 300 slab 200"), level("3 slab 400")].join("\n"));
    expect(found(three)).toEqual([["W_STOREY_TOO_LOW", 2, "height 300"]]);
  });

  it("W_STOREY_TOO_LOW when `clear` is more than its storey's written height (RM6.1d)", () => {
    const single = (h: string, c: string): string => plan(`  height ${h} clear ${c}\n${SHELL}`);
    expect(found(single("2600", "2700"))).toEqual([["W_STOREY_TOO_LOW", undefined, "clear 2700"]]);
    expect(found(single("2600", "2600"))).toEqual([]);
    expect(found(single("2600", "2600.0004"))).toEqual([]);
    expect(found(single("2800", "2700"))).toEqual([]);
    // The top storey, and one whose upper neighbour writes no slab: nothing to derive, so this says it.
    const top = plan([level("1 height 3000"), level("2 height 2600 slab 300 clear 2700")].join("\n"));
    expect(found(top)).toEqual([["W_STOREY_TOO_LOW", 2, "clear 2700"]]);
    const noSlab = plan([level("1 height 2600 clear 2700"), level("2")].join("\n"));
    expect(found(noSlab)).toEqual([["W_STOREY_TOO_LOW", 1, "clear 2700"]]);
    // With a slab above, the mismatch already quotes all three numbers: one warning, not two.
    const both = plan([level("1 height 2600 clear 2700"), level("2 slab 300")].join("\n"));
    expect(found(both)).toEqual([["W_CLEAR_HEIGHT_MISMATCH", 1, "clear 2700"]]);
    // A height nobody wrote is the 3000 default, no number of the author's to hold a `clear` against.
    expect(found(plan([level("1 clear 3200"), level("2")].join("\n")))).toEqual([]);
    // Nothing reported moves: the written value stands.
    expect(heightsOf(single("2600", "2700"))[0]).toMatchObject({ clear_height: 2700, clear_height_source: "authored" });
  });

  it("E_CLEAR_SCOPE on a multi-storey plan's height line", () => {
    const src = plan(`  height 3000 clear 2400\n${level("1")}`);
    const d = compile(src, { noCache: true }).diagnostics;
    expect(d.map((x) => x.code)).toEqual(["E_CLEAR_SCOPE"]);
    expect(src.slice(d[0]!.span!.start, d[0]!.span!.end)).toBe("clear 2400");
  });

  it("E_HEIGHT_RANGE on a slab or a clear of zero, below or above 100 m", () => {
    const src = plan([level("1 height 3000 slab 0 clear -5"), level("2 slab 200000")].join("\n"));
    expect(codesOf(src)).toEqual(["E_HEIGHT_RANGE", "E_HEIGHT_RANGE", "E_HEIGHT_RANGE"]);
    expect(codesOf(plan(`  height 2600 clear 0\n${SHELL}`))).toEqual(["E_HEIGHT_RANGE"]);
  });
});

suite("slab and clear: contextual words", () => {
  it("`slab`, `clear` and `look` stay names: bindings, ids, a reassignment and a macro after `height`", () => {
    const src = plan(
      `  let slab = 2800\n  let look = 1\n  component clear() {\n    room id=c at (6000,0) size 1000x1000\n  }\n` +
        `  height slab\n  clear()\n${SHELL}\n  room id=section at (7000,0) size 1000x1000`,
    );
    expect(codesOf(src)).toEqual([]);
    expect(heightsOf(src)).toEqual([{ storey_height: 2800, elevation: 0 }]);
  });

  it("`arch fmt` keeps the clauses in their order and is a fixed point", () => {
    const src = plan(`  height 2600 clear 2340\n${SHELL}`);
    const once = format(src);
    expect(once).toContain("height 2600 clear 2340");
    expect(format(once)).toBe(once);
    const multi = plan([level('1 "G" height 3000 slab 200 clear 2400'), level("2 slab 250")].join("\n"));
    const fm = format(multi);
    expect(fm).toContain('level 1 "G" height 3000 slab 200 clear 2400 {');
    expect(fm).toContain("level 2 slab 250 {");
    expect(format(fm)).toBe(fm);
  });
});

suite("slab and clear: Plan JSON says what it leaves out", () => {
  it("each `level` row carries its written clauses; a single storey's `clear` is its own row", () => {
    const src = plan([level('1 "G" height 3000 clear 2400'), level("2 slab 300")].join("\n"));
    expect(
      planToJson(src)
        .dropped?.filter((r) => r.clause === "level")
        .map((r) => r.text),
    ).toEqual(['level 1 "G" height 3000 clear 2400', "level 2 slab 300"]);
    // The whole header, as design §3.4 writes it, only on a plan that writes a `slab` or a `clear`.
    const plain = plan([level('1 "G" height 3000'), level("2")].join("\n"));
    expect(
      planToJson(plain)
        .dropped?.filter((r) => r.clause === "level")
        .map((r) => r.text),
    ).toEqual(['level 1 "G"', "level 2"]);
    const single = planToJson(plan(`  height 2600 clear 2340\n${SHELL}`)).dropped;
    expect(single).toEqual([{ clause: "clear height", count: 1, text: "clear 2340" }]);
    expect(planToJson(plan(`  height 2600\n${SHELL}`)).dropped).toBeUndefined();
  });
});

suite("slab and clear: each storey reads its own scope, and only describe() learns them", () => {
  it("the slab above is the number that storey resolved in its own scope (review S1)", () => {
    // Each storey binds its own `t`: the upper storey's `slab t` is 300 there, never the lower's 100.
    const src = plan(
      [
        `  level 1 height 2800 clear 2500 {\n    let t = 100\n${SHELL}\n  }`,
        `  level 2 height 3000 slab t {\n    let t = 300\n${SHELL}\n  }`,
      ].join("\n"),
    );
    expect(codesOf(src)).toEqual([]);
    const [lower, upper] = heightsOf(src);
    expect(upper).toMatchObject({ slab: 300 });
    expect(lower).toMatchObject({ clear_height: 2500, clear_height_source: "authored" });
    // Without the authored clear, the derived value is 2800 - 300, not 2800 - 100.
    expect(heightsOf(src.replace("height 2800 clear 2500", "height 2800"))[0]).toMatchObject({
      clear_height: 2500,
      clear_height_source: "derived",
    });
    // A written clear that disagrees with 2800 - 300 warns, quoting the upper storey's number.
    const off = compile(src.replace("clear 2500", "clear 2700"), { noCache: true }).diagnostics;
    expect(off.map((d) => d.code)).toEqual(["W_CLEAR_HEIGHT_MISMATCH"]);
    expect(off[0]!.message).toContain("`slab 300`");
  });

  it("a slab or a clear moves neither lint nor the Plan JSON document (review S2)", () => {
    // No `height` anywhere and a stair that is steep only against the 3000 default: the clauses must
    // not open the storey-height gate that lint, Plan JSON and the quantities read.
    const stair = "    stair id=st at (500,500) size 900x1500 dir up";
    const two = (head1: string, head2: string): string =>
      plan(`  level 1${head1} {\n${SHELL}\n${stair}\n  }\n  level 2${head2} {\n${SHELL}\n${stair}\n  }`);
    const base = two("", "");
    const doc = (src: string): string => {
      const j = planToJson(src);
      return JSON.stringify([j.json, j.pages]);
    };
    // The clause moves every later UTF-16 offset, so a finding is compared without its spans.
    const findings = (src: string): string => JSON.stringify(lint(src), (k, v) => (k === "span" ? undefined : v));
    expect(findings(base)).toContain("W_STAIR");
    for (const [h1, h2] of [
      ["", " slab 200"],
      [" clear 2400", ""],
    ] as const) {
      const src = two(h1, h2);
      expect(findings(src), `lint with "${h1}${h2}"`).toBe(findings(base));
      expect(doc(src), `Plan JSON with "${h1}${h2}"`).toBe(doc(base));
      // …and describe() does report them.
      expect(JSON.stringify(describe(src))).not.toBe(JSON.stringify(describe(base)));
    }
  });

  it("one precision, 0.001 mm: written values as written, a derived one from its operands at it", () => {
    // Review round 2, S-2. A derived clear is `height − slab` taken at 0.001 mm: no float tail, no
    // rounding to a whole millimetre that could print `0`.
    expect(heightsOf(plan([level("1 height 3000.4"), level("2 slab 300")].join("\n")))[0]).toMatchObject({
      clear_height: 2700.4,
      clear_height_source: "derived",
    });
    expect(heightsOf(plan([level("1 height 3000.4"), level("2 slab 3000")].join("\n")))[0]).toMatchObject({
      clear_height: 0.4,
      clear_height_source: "derived",
    });
    expect(heightsOf(plan([level("1 height 2750"), level("2 slab 320.1")].join("\n")))[0]!.clear_height).toBe(2429.9);
    // A slab above as deep as the storey, to the 0.001 mm, leaves no clear height.
    expect(heightsOf(plan([level("1 height 3000.0004"), level("2 slab 3000")].join("\n")))[0]).toMatchObject({
      clear_height_omitted: "slab-above-too-thick",
    });
    // An authored clear is reported as written, a single storey's too: never rounded to 0.
    const authored = plan([level("1 height 3000 clear 2700.4"), level("2 slab 300")].join("\n"));
    expect(heightsOf(authored)[0]).toMatchObject({ clear_height: 2700.4, clear_height_source: "authored" });
    expect(heightsOf(plan(`  height 3000 clear 0.4\n${SHELL}`))[0]).toMatchObject({ clear_height: 0.4 });
    // The mismatch compares at 0.001 mm, and its three operands add up.
    expect(codesOf(authored)).toEqual(["W_CLEAR_HEIGHT_MISMATCH"]);
    expect(codesOf(plan([level("1 height 3000 clear 2700.0004"), level("2 slab 300")].join("\n")))).toEqual([]);
    const off = compile(plan([level("1 height 3000.6 clear 2000"), level("2 slab 300.4")].join("\n")), {
      noCache: true,
    }).diagnostics;
    expect(off.map((d) => d.code)).toEqual(["W_CLEAR_HEIGHT_MISMATCH"]);
    expect(off[0]!.message).toContain("`height 3000.6` less the `slab 300.4` of the storey above is 2700.2 mm");
  });

  it("a slab or a clear leaves the openings' heights alone (review round 2, S-1)", () => {
    // No `height` anywhere: a door, a window and an opening report no `head`/`sill` with the slab or
    // without it; only the `heights` block appears.
    const openings = `    door id=d at (3000,4000) width 900 wall s\n    window id=w at (0,2000) width 1200 wall s\n    opening id=o at (6000,2000) width 900 wall s`;
    const two = (head2: string): string =>
      plan(`  level 1 {\n${SHELL}\n${openings}\n  }\n  level 2${head2} {\n${SHELL}\n  }`);
    const rows = (src: string): string => {
      const d = describe(src) as unknown as { levels: Record<string, unknown>[] };
      return JSON.stringify(d.levels.map((l) => [l.doors, l.windows, l.openings]));
    };
    expect(rows(two(" slab 300"))).toBe(rows(two("")));
    expect(rows(two(""))).not.toContain('"head"');
    expect(heightsOf(two(" slab 300"))[1]).toMatchObject({ slab: 300 });
  });

  it("a level row quotes only the height its own header wrote (review round 2, S-3)", () => {
    const src = plan(`  height 3200\n${level("1")}\n${level("2 slab 300")}`);
    expect(
      planToJson(src)
        .dropped?.filter((r) => r.clause === "level")
        .map((r) => r.text),
    ).toEqual(["level 1", "level 2 slab 300"]);
    // …while the plan's height still derives the clear height: it is the author's, not a default.
    expect(heightsOf(src)[0]).toMatchObject({ clear_height: 2900, clear_height_source: "derived" });
  });
});
