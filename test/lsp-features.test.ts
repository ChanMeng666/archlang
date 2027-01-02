/**
 * T5.3 — full LSP feature core (pure functions over source + offset).
 *
 * Exercises hover, completion, go-to-definition, rename, and signature help on a
 * controlled source that uses values, a function, a component, params, and
 * element keywords.
 */

import { describe, expect, it } from "vitest";
import { compile, completion, definition, hover, rename, signatureHelp } from "../src/index.js";
import { FIXTURE_CATEGORIES } from "../src/elements/fixtures-glyphs.js";
import { defaultFootprint } from "../src/fixtures-catalog.js";

const SRC = [
  'plan "T" {',
  "  units mm",
  "  let W = 4000",
  "  let aream2(w, h) = w * h",
  "  component bed(x, y) {",
  "    furniture bed at (x, y) size 1500x2000",
  "  }",
  "  wall exterior thickness 200 { (0, 0) (W, 0) (W, 4000) close }",
  '  room at (0, 0) size W x 3000 label "Room"',
  "  let area = aream2(W, 3000)",
  "  bed(300, 300)",
  "}",
].join("\n");

/** Offset just inside the first occurrence of `needle` (optionally past `plus`). */
const at = (needle: string, plus = 1): number => SRC.indexOf(needle) + plus;

describe("T5.3 — hover", () => {
  it("documents plan height and storeys, and distinguishes room placement from iteration", () => {
    const src = `plan "P" {
height 3000
level 1 {
room id=bay at (0,0) size 3000x3000
furniture chair in bay centered size 400x400
for i in 0..2 { furniture chair at (500+i*1000,500) size 400x400 in bay }
}
}`;
    expect(compile(src).errors).toEqual([]);
    const items = completion(src, src.indexOf("height"));
    for (const [word, doc] of [
      ["height", "default floor-to-floor"],
      ["level", "One storey"],
    ] as const) {
      expect(hover(src, src.indexOf(word))?.contents).toContain(doc);
      expect(items.find((i) => i.label === word)).toMatchObject({ kind: "keyword", doc: expect.stringContaining(doc) });
      expect(completion(src, src.indexOf("room id")).some((i) => i.label === word)).toBe(false);
    }
    expect(hover(src, src.indexOf("in bay"))?.contents).toContain("positions and owns");
    const partial = src.slice(0, src.indexOf(" centered"));
    expect(hover(partial, partial.indexOf("in bay"))?.contents).toContain("positions and owns");
    expect(hover(src, src.lastIndexOf("in bay"))?.contents).toContain("owns the fixture");
    expect(hover(src, src.indexOf("in 0"))?.contents).toContain("loop variable");
    const wall = 'plan "P" { wall id=level exterior thickness 200 height 900 { (0,0) (4000,0) } }';
    expect(compile(wall).errors).toEqual([]);
    expect(hover(wall, wall.indexOf("level"))).toBeNull();
    expect(hover(wall, wall.indexOf("height"))).toBeNull();
  });

  it.each(["wall id=w exterior thickness 200", "strip right at (0,0) gap 0", "level 1"])(
    "does not describe a partial %s height as the plan default",
    (prefix) => {
      const start = `plan "P" {\r\n${prefix} height`;
      for (const src of [start, `${start} # typing\r\n}`]) expect(hover(src, start.length)).toBeNull();
      const setting = 'plan "P" {\r\nheight';
      expect(hover(setting, setting.length)?.contents).toContain("default floor-to-floor");
    },
  );

  it.each(["chair at (0,0)", "id=desk chair against bay.top", "chair id=c against wall shell"])(
    "describes ownership after an unfinished furniture %s",
    (placed) => {
      const start = `plan "P" { level 1 { furniture ${placed} size 400x400 in`;
      for (const src of [start, `${start} bay } }`, `${start} # bay\r\n}`]) {
        const doc = hover(src, start.length)?.contents;
        expect(doc).toContain("declares the room that owns the fixture");
        expect(doc).not.toMatch(/centered|anchor|loop/);
      }
    },
  );

  it("recovers the meaning of in inside an indented zone missing its id", () => {
    const zone = 'plan "P" {\r\nzone "West wing" {\r\n  ';
    for (const [prefix, meaning] of [
      ["furniture chair", "positions and owns"],
      ["furniture id=seat chair at (500,500) size 400x400", "declares the room"],
      ["furniture chair against bay.top\r\n    ", "declares the room"],
      ["furniture chair in bay centered size 400x400\r\n  for i", "loop variable"],
    ] as const) {
      const start = `${zone}${prefix} in`;
      for (const src of [start, `${start} bay\r\n}\r\n}`])
        expect(hover(src, start.length)?.contents).toContain(meaning);
    }
  });

  it("does not take an id for a placement keyword", () => {
    for (const fixture of ["id=at chair", "chair id=against"]) {
      const src = `plan "P" { furniture ${fixture} in`;
      expect(hover(src, src.length)?.contents).toContain("positions and owns");
    }
  });

  it("shows an element signature + docs for a keyword", () => {
    const h = hover(SRC, at("room at"));
    expect(h).not.toBeNull();
    expect(h!.contents).toContain("room");
    expect(h!.contents).toContain("size WxH");
    expect(h!.contents.toLowerCase()).toContain("filled rectangle");
  });

  it("shows the definition of an in-scope value reference", () => {
    const h = hover(SRC, at("(W, 0)") + 1); // the `W` inside the wall
    expect(h!.contents).toContain("let W");
  });

  it("shows a function's signature on its name", () => {
    const h = hover(SRC, at("aream2(w"));
    expect(h!.contents).toContain("aream2(w, h)");
  });

  it("shows a parameter binding inside a component body", () => {
    // the `x` in `furniture bed at (x, y)`
    const h = hover(SRC, SRC.indexOf("at (x, y)") + 4);
    expect(h!.contents).toContain("parameter x of bed");
  });
});

describe("zone fill completion", () => {
  it.each([
    ["zone west |", "#b9d9fa"],
    ["units mm zone\nwest f|", "#b9d9fa"],
    ['zone\nwest "西区" fi| "#A01b23"', "#A01b23"],
    ["let between = 1\n  let span = between\nzone west |", "#b9d9fa"],
    ['zone west "" f|', "#b9d9fa"],
    ['zone west "西区" fi|ll', "#b9d9fa"],
    ['zone fill fi| "#A01b23"', "#A01b23"],
    ['zone west "West" fi| "#123456"', "#123456"],
    ["zone schedule |", "#b9d9fa"],
    ["zone east {} zone west |", "#b9d9fa"],
    ["let zone = 1000\n  let span = zone # comment\n  zone west |", "#b9d9fa"],
  ])("inserts one usable colour at %s", (header, colour) => {
    const marked = `plan "P" {\n  ${header} { outdoor lawn at (0,0) size 1000x2000 }\n}`;
    const caret = marked.indexOf("|");
    const src = marked.slice(0, caret) + marked.slice(caret + 1);
    let from = caret;
    let to = caret;
    const items = completion(src, caret, undefined, (start, end) => {
      from = start;
      to = end;
    });
    expect(items).toMatchObject([{ label: "fill", kind: "keyword" }]);
    const item = items[0]!;
    expect(item.doc).toMatch(/six hex digits.*fill "#b9d9fa".*innermost.*outdoor.*place/);
    const fixed = src.slice(0, from) + (item.insertText ?? item.label) + src.slice(to);
    expect(fixed).toContain(`fill "${colour}" {`);
    const result = compile(fixed);
    expect(result.diagnostics).toEqual([]);
    expect(result.svg).toContain(`fill="${colour.toLowerCase()}"`);
  });

  it("offers fill at the first token even without a plan wrapper", () => {
    const header = "zone west ";
    expect(completion(header, header.length).map((i) => i.label)).toEqual(["fill"]);
  });

  it.each([
    ["\n    ", true],
    [" ", false],
  ])("uses the line boundary inside a malformed level with gap %j", (gap, expected) => {
    const prefix = `plan "P" {
  level one {
    room id=a at (0,0) size 3000x3000${gap}zone west `;
    const items = completion(prefix + "\n  }\n}", prefix.length);
    expect(items.some((i) => i.label === "fill")).toBe(expected);
  });

  const rooms = `plan "P" {
  wall partition thickness 100 { (3000,0) (3000,3000) }
  room id=zone at (0,0) size 3000x3000
  room id=west at (3000,0) size 3000x3000
  `;

  it.each([
    ["same line", " ", "\n"],
    ["line break", "\n", "\n"],
    ["comment", " # west wing\r\n", "\r\n"],
    ["CR", "\r", "\r"],
  ])("keeps only west after door between zone and | (%s)", (_, gap, eol) => {
    const prefix = rooms.replaceAll("\n", eol) + `door between${gap}zone and `;
    const rest = ` at center width 900${eol}}`;
    const labels = completion(prefix + rest, prefix.length).map((i) => i.label);
    expect(labels).toEqual(["west"]);
    expect(compile(prefix + labels[0] + rest).diagnostics).toEqual([]);
  });

  it("keeps only zone at the selector before a wrapped zone width clause", () => {
    const prefix = rooms + "door between west and ";
    const labels = completion(prefix + "\nzone width \n}", prefix.length).map((i) => i.label);
    expect(labels).toEqual(["zone"]);
    expect(compile(prefix + "\n" + labels[0] + " at center width 900\n}").diagnostics).toEqual([]);
  });

  it.each([
    "door between west and zone width |",
    "door between west and\nzone width |",
    "level one {\n    door between west and\n    zone width |",
    "room id=next below\nzone gap |",
    "door between west and zone width 900 swing into\nzone hinge |",
    "room id=next below zone gap |",
    "door between west and zone width 900 swing into zone hinge |",
    "let zone = 900\n  wall id=w1 exterior thickness 200 { (0,0) (4000,0) }\n  door on w1 at 50% width zone hinge |",
    "set zone west |",
  ])("keeps ordinary completions at %s", (body) => {
    const prefix = rooms + body.slice(0, -1);
    const labels = completion(prefix + "\n}", prefix.length).map((i) => i.label);
    expect(labels).not.toContain("fill");
    expect(labels).toContain("units");
    if (body.startsWith("let ")) expect(labels).toContain("zone");
  });

  it.each([
    "zone |",
    "zone west|",
    "zone west {|",
    "zone west { |",
    "zone west fill |",
    "zone zone fill |",
    'zone west fill "#b9d9fa" |',
    'zone west | fill "#b9d9fa"',
    'zone west | "Label"',
    'zone west "西|区"',
    "zone west # fi|",
    "zone west\n fi|",
    'zone west "Y"\r fi|',
    "zone a.b |",
    "place wing() as zone at |",
    "room id=zone label |",
    "let zone = 1\n fi|",
    'room at (0,0) size 1000x2000 label "zone west |"',
  ])("does not offer a fill clause at %s", (body) => {
    const src = `plan "P" {\n  ${body}\n}`.replaceAll("\n", body.includes("\r") ? "\r" : "\n");
    const caret = src.indexOf("|");
    expect(completion(src.slice(0, caret) + src.slice(caret + 1), caret).map((i) => i.label)).not.toContain("fill");
  });
});

describe("T5.3 — completion", () => {
  it("offers element keywords, control keywords, and in-scope bindings", () => {
    const items = completion(SRC, at("bed(300")); // plan scope
    const labels = items.map((i) => i.label);
    expect(labels).toContain("room");
    expect(labels).toContain("wall");
    expect(labels).toContain("for");
    expect(labels).toContain("W");
    expect(labels).toContain("aream2");
    expect(labels).toContain("bed");
  });

  it("does not leak component params into plan scope", () => {
    const labels = completion(SRC, at("bed(300")).map((i) => i.label);
    expect(labels).not.toContain("x"); // `x` is a param local to `component bed`
  });
});

// ---------------------------------------------------------------------------
// The fixture category slot: the core's first POSITION-SENSITIVE completion.
//
// `completion()` was context-free — every setting keyword, control keyword, registry element,
// builtin and in-scope binding, wherever the cursor was. These cases pin the one exception and,
// more importantly, pin that it IS an exception:
//
//   - PRESENCE, bound to the source of truth by SET EQUALITY against `FIXTURE_CATEGORIES`, so a
//     family added with no completion goes red with no edit here;
//   - ABSENCE everywhere else, stated two ways — no fixture WORD leaks into a plan-scope list,
//     and no item of the `enum` KIND exists outside the slot (the fixture branch is that kind's
//     only producer, so this is the same claim made structurally);
//   - an every-offset SWEEP whose expected ranges are derived by hand from the source text
//     rather than from the detector — the only shape of expectation that can catch the detector
//     and its test being wrong together.
//
// A one-directional test would pass if every fixture word were simply added everywhere, which is
// exactly the change that would make the feature worse than nothing.
// ---------------------------------------------------------------------------

/** Two `furniture` statements (bare and `id=`-prefixed), plus the two places the word
 *  `furniture` appears WITHOUT opening a slot: inside a string literal and inside a comment. */
const FSRC = [
  'plan "F" {',
  "  units mm",
  "  furniture bed at (0,0) size 1500x2000",
  "  furniture id=b2 sofa at (0,3000) size 2000x900",
  '  room at (0,0) size 4000x4000 label "furniture bed"',
  "  # furniture bed",
  "}",
].join("\n");

const labelsAt = (src: string, off: number): string[] => completion(src, off).map((i) => i.label);
/** The slot branch is the only producer of `enum`, so this IS "the fixture list is showing". */
const showsFixtures = (src: string, off: number): boolean => completion(src, off).some((i) => i.kind === "enum");

// The two category words, located by hand in the source text.
const BED = FSRC.indexOf("furniture bed at") + "furniture ".length;
const SOFA = FSRC.indexOf("furniture id=b2 sofa") + "furniture id=b2 ".length;
const ID = FSRC.indexOf("id=b2");
/** Inclusive offset ranges the cursor is in a category slot for — hand-derived: from the first
 *  offset past the prefix (which is the start of the category word) through the word's END, so
 *  `furniture bed|` can still be extended to `bedside_table`.
 *
 *  The `id` of `furniture id=b2 …` is the third range, and it is CORRECT that it is one: while
 *  the cursor is still inside that word there is nothing to distinguish `furniture id…` from a
 *  category being typed — the `=` that settles it has not been written yet. Suppressing the
 *  list on those two characters would mean the popup blinking out for anyone whose category
 *  happens to start `id`. From the `=` onward (and through `b2`) the slot is shut again, which
 *  is the part that had to be got right. */
const SLOT_RANGES: ReadonlyArray<readonly [number, number]> = [
  [BED, BED + "bed".length],
  [ID, ID + "id".length],
  [SOFA, SOFA + "sofa".length],
];
const inSlotRange = (off: number): boolean => SLOT_RANGES.some(([a, b]) => off >= a && off <= b);

describe("G.7 — presence: the category slot offers the fixture vocabulary", () => {
  it("offers EXACTLY the catalogued categories — set equality against FIXTURE_CATEGORIES", () => {
    const items = completion(FSRC, BED);
    expect(new Set(items.map((i) => i.label))).toEqual(new Set(FIXTURE_CATEGORIES));
    // No duplicates: the slot list is that table flattened, and the table has none.
    expect(items.length).toBe(FIXTURE_CATEGORIES.length);
    // …and nothing from the context-free list rode along.
    for (const kw of ["room", "wall", "for", "units", "min"]) expect(items.map((i) => i.label)).not.toContain(kw);
  });

  it("opens after the `id=` prefix too, since `parseIdOpt` runs before the category", () => {
    expect(new Set(labelsAt(FSRC, SOFA))).toEqual(new Set(FIXTURE_CATEGORIES));
  });

  it("returns the FULL set mid-word — both shipped clients filter by the typed prefix", () => {
    // `furniture so|fa`, two characters in. Narrowing here would fight VS Code's and
    // CodeMirror's own prefix filtering, so the set must not shrink.
    expect(new Set(labelsAt(FSRC, SOFA + 2))).toEqual(new Set(FIXTURE_CATEGORIES));
  });

  it("kinds are all `enum` — reused rather than a new COMPLETION_KINDS member", () => {
    expect(new Set(completion(FSRC, BED).map((i) => i.kind))).toEqual(new Set(["enum"]));
  });
});

describe("G.7 — absence: everywhere else is exactly what it was", () => {
  it("LAW: a plan-scope completion is the context-free list, with no fixture word in it", () => {
    const items = completion(FSRC, FSRC.indexOf("  units mm") + 2);
    // Stated by NAME …
    for (const word of FIXTURE_CATEGORIES) expect(items.map((i) => i.label)).not.toContain(word);
    // … and structurally: `enum` has exactly one producer, so its absence is the list's absence.
    expect(items.some((i) => i.kind === "enum")).toBe(false);
    // The pre-existing surface is still whole.
    for (const kw of ["room", "wall", "furniture", "for", "units", "min"])
      expect(items.map((i) => i.label)).toContain(kw);
  });

  it("does not open on the word `furniture` itself, or once the category is past", () => {
    const kw = FSRC.indexOf("furniture bed at");
    expect(showsFixtures(FSRC, kw)).toBe(false); // `|furniture`
    expect(showsFixtures(FSRC, kw + "furniture".length)).toBe(false); // `furniture|` — still typing it
    expect(showsFixtures(FSRC, FSRC.indexOf("bed at") + "bed ".length)).toBe(false); // `furniture bed |at`
  });

  it("is not fooled by the word inside a string literal or a comment", () => {
    // Both are why detection reads TOKENS: the lexer has already classified them out.
    expect(showsFixtures(FSRC, FSRC.indexOf('"furniture bed"') + '"furniture '.length)).toBe(false);
    expect(showsFixtures(FSRC, FSRC.indexOf("# furniture bed") + "# furniture ".length)).toBe(false);
  });

  it("does not open on `set furniture(…)`, where the word names an element kind", () => {
    const src = 'plan "S" {\n  units mm\n  set furniture(rotate: 90)\n}';
    expect(showsFixtures(src, src.indexOf("set furniture") + "set furniture".length + 1)).toBe(false);
  });

  it("SWEEP: across every offset in the source, the slot is open exactly where it should be", () => {
    const wrong: string[] = [];
    for (let off = 0; off <= FSRC.length; off++) {
      if (showsFixtures(FSRC, off) !== inSlotRange(off))
        wrong.push(`${off}: …${JSON.stringify(FSRC.slice(Math.max(0, off - 14), off))}|`);
    }
    expect(wrong).toEqual([]);
  });
});

describe("G.7 — the item payload is derived from the catalogue", () => {
  const items = completion(FSRC, BED);
  const item = (label: string) => items.find((i) => i.label === label)!;

  it("names the family an alias belongs to, so `tub` and `bathtub` read as one piece", () => {
    expect(item("tub").detail).toContain("= bathtub");
    expect(item("tub").doc).toContain("another name for `bathtub`");
    expect(item("bathtub").detail).not.toContain("="); // a canonical name claims no such thing
  });

  it("carries each family's own default footprint, read from the catalogue not retyped", () => {
    for (const word of ["bathtub", "wc", "treadmill", "bed"]) {
      const fp = defaultFootprint(word)!;
      expect(item(word).detail).toContain(`${fp.along} × ${fp.depth} mm`);
    }
    // `oven` and `sofa` are catalogued with no footprint, so they claim none — and a canonical
    // name with nothing to say carries no `detail` at all rather than an empty string.
    for (const word of ["oven", "sofa"]) {
      expect(defaultFootprint(word)).toBeNull();
      expect(item(word).detail).toBeUndefined();
    }
    // Every catalogued footprint reaches its own item, so the detail line cannot go stale for
    // one family while staying right for the rest.
    for (const word of FIXTURE_CATEGORIES) {
      const fp = defaultFootprint(word);
      if (fp) expect(item(word).detail).toContain(`${fp.along} × ${fp.depth} mm`);
    }
  });

  it("surfaces the flags that change how a piece may be written or placed", () => {
    expect(item("wc").doc).toContain("needs a wall behind it"); // requiresWall — services only
    expect(item("bed").doc).toContain("has a back worth turning to a wall"); // directional
    expect(item("reception_desk").doc).toContain("visitors come to along its back"); // servedAtBack
    expect(item("rug").doc).toContain("walked over rather than round"); // underlay
    expect(item("range_hood").doc).toContain("above the plan's cut plane"); // overhead
    // A sofa is arranged, not installed: none of the three.
    expect(item("sofa").doc).not.toContain("needs a wall behind it");
    expect(item("sofa").doc).not.toContain("has a back worth turning to a wall");
  });

  it("says the slot is NOT closed — an uncatalogued word is legal and draws a rectangle", () => {
    for (const i of items) expect(i.doc).toContain("Any word is legal here");
  });

  it("every catalogued word gets a doc naming itself, so none ships blank", () => {
    for (const word of FIXTURE_CATEGORIES) expect(item(word).doc).toContain(`**${word}**`);
  });
});

describe("T5.3 — go to definition", () => {
  it("jumps from a reference to its `let`", () => {
    const def = definition(SRC, at("(W, 0)") + 1);
    expect(def).not.toBeNull();
    expect(SRC.slice(def!.start, def!.end)).toBe("W");
    // The definition is the `W` in `let W = 4000`, not a later use.
    expect(def!.start).toBe(SRC.indexOf("let W = ") + 4);
  });
});

describe("T5.3 — rename", () => {
  it("renames a global binding at every use, scoped correctly", () => {
    const edits = rename(SRC, at("let W = ") + 4, "WIDTH");
    expect(edits).not.toBeNull();
    // def + (W,0) + (W,4000) + `size W` + the W in `aream2(W, 3000)`
    expect(edits!.length).toBe(5);
    for (const e of edits!) expect(SRC.slice(e.span.start, e.span.end)).toBe("W");
    for (const e of edits!) expect(e.newText).toBe("WIDTH");
  });

  it("renames a component parameter only within its component", () => {
    const edits = rename(SRC, SRC.indexOf("bed(x, y)") + 4, "px"); // the param `x`
    expect(edits).not.toBeNull();
    // the param decl + its single use `(x, y)` — nothing outside the component
    expect(edits!.length).toBe(2);
    for (const e of edits!) expect(e.span.start).toBeGreaterThan(SRC.indexOf("component bed"));
    for (const e of edits!) expect(e.span.end).toBeLessThan(SRC.indexOf("wall exterior"));
  });

  // `statementExprs` (`cursor.ts`) used to have no case for `opening`/`level`, and missed
  // a window/door's `sill`/`head`, a furniture `against`'s `segment`/`offset`, and a
  // `place`'s `inset` entirely — so a reference living ONLY in one of those clauses was
  // invisible to `eachExpr`, and renaming its `let` silently left that clause unrenamed
  // (a rewrite the author never asked for is what a `let` rename becomes when it misses a
  // use). Each case below binds a `let` used SOLELY inside the clause named, so a
  // regression shows up as `edits!.length` staying at 1 (the definition alone).
  const SRC2 = [
    'plan "M" {',
    "  units mm",
    "  let H = 900",
    "  let OFF = 500",
    "  let LVLH = 3000",
    "  level 0 height LVLH {",
    "    wall id=w1 exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }",
    "    window id=win on w1 at 50% width 900 sill H",
    "    furniture id=f chair against wall w1 segment 0 offset OFF size 500x500",
    "  }",
    "}",
  ].join("\n");
  const at2 = (needle: string, plus = 1): number => SRC2.indexOf(needle) + plus;

  it("renames a `let` used inside a window's `sill` clause", () => {
    const edits = rename(SRC2, at2("let H = ") + 4, "SILL_H");
    expect(edits).not.toBeNull();
    expect(edits!.length).toBe(2); // the def + the use in `sill H`
    for (const e of edits!) expect(SRC2.slice(e.span.start, e.span.end)).toBe("H");
    expect(edits!.some((e) => e.span.start === SRC2.indexOf("sill H") + "sill ".length)).toBe(true);
  });

  it("renames a `let` used inside a furniture `against … offset` clause", () => {
    const edits = rename(SRC2, at2("let OFF = ") + 4, "STANDOFF");
    expect(edits).not.toBeNull();
    expect(edits!.length).toBe(2); // the def + the use in `offset OFF`
    for (const e of edits!) expect(SRC2.slice(e.span.start, e.span.end)).toBe("OFF");
    expect(edits!.some((e) => e.span.start === SRC2.indexOf("offset OFF") + "offset ".length)).toBe(true);
  });

  it("renames a `let` used inside a `level … height` clause", () => {
    const edits = rename(SRC2, at2("let LVLH = ") + 4, "STOREY_H");
    expect(edits).not.toBeNull();
    expect(edits!.length).toBe(2); // the def + the use in `level 0 height LVLH`
    for (const e of edits!) expect(SRC2.slice(e.span.start, e.span.end)).toBe("LVLH");
    expect(edits!.some((e) => e.span.start === SRC2.indexOf("height LVLH") + "height ".length)).toBe(true);
  });

  // M.11: the name on the left of `NAME = expr` is a write to the binding, so a rename
  // must rewrite it too; before the fix it gave `let y = 1`, `x = y + 1` (target left).
  const SRC3 = [
    'plan "A" {',
    "  units mm",
    "  let x = 1000",
    "  x = x + 1000",
    "  room id=r at (x,0) size 3000x3000",
    "}",
  ].join("\n");

  it("renames the target of an assignment", () => {
    const edits = rename(SRC3, SRC3.indexOf("let x") + 4, "y");
    expect(edits).not.toBeNull();
    // def + assignment target + `x + 1000` + `(x,0)`
    expect(edits!.length).toBe(4);
    for (const e of edits!) expect(SRC3.slice(e.span.start, e.span.end)).toBe("x");
    expect(edits!.some((e) => e.span.start === SRC3.indexOf("  x = x") + 2)).toBe(true);
    // Renaming from the assignment target itself reaches the same sites.
    const fromTarget = rename(SRC3, SRC3.indexOf("  x = x") + 2, "y");
    expect(fromTarget!.map((e) => e.span.start).sort()).toEqual(edits!.map((e) => e.span.start).sort());
  });
});

describe("rename reaches a block stair's winders (RM9.458)", () => {
  // Already true since RM9.338 listed the field; before it only the `let` was renamed, and the
  // plan no longer compiled.
  it.each(["winders n flight at (100,100) size 1400x1000", "winders n turn left"])("%s", (rest) => {
    const src = `plan "A" {
  units mm
  let n = 4
  stair id=s dir up width 1000 { flight at (1500,1100) size 1000x1000 landing at (1500,100) size 1000x1000 ${rest} }
}`;
    const edits = rename(src, src.indexOf("let n") + 4, "m")!;
    expect(edits.map((e) => e.span.start)).toEqual([src.indexOf("n = 4"), src.indexOf("winders n") + 8]);
    let out = src;
    for (const e of [...edits].reverse()) out = out.slice(0, e.span.start) + e.newText + out.slice(e.span.end);
    expect(compile(out).errors).toEqual([]);
  });
});

describe("T5.3 — signature help", () => {
  it("uses the callee's definition through shadowing, even just after a comma in a partial call", () => {
    const start = `plan "P" {
let f(a) = a
if true { let f(x,y) = x+y room at (0,0) size f(1000,`;
    const src = `${start}2000) x 3000 }
let width = f(1200)
}`;
    expect(compile(src).errors).toEqual([]);
    expect(definition(src, src.indexOf("f(1000"))?.start).toBe(src.indexOf("f(x,y)"));
    for (const text of [src, start, `${start} } }`])
      expect(signatureHelp(text, start.length)).toEqual({
        label: "let f(x, y)",
        params: ["x", "y"],
        activeParameter: 1,
      });
    expect(signatureHelp(src, src.indexOf("1200"))?.label).toBe("let f(a)");
  });

  it("distinguishes same-named component and function calls in both namespaces during recovery", () => {
    const head = `plan "P" {
component f(w) { column at (0,0) size w x w }
let f(x,y) = x+y
`;
    for (const [call, rest, label] of [
      ["let width = f(1000,", "2000)", "let f(x, y)"],
      ["f(", "200)", "component f(w)"],
      ["place f(", "200) as east at (0,0)", "component f(w)"],
    ]) {
      const partial = head + call;
      const src = `${partial}${rest}\n}`;
      expect(compile(src).errors).toEqual([]);
      expect(signatureHelp(src, partial.length)?.label).toBe(label);
      expect(signatureHelp(partial, partial.length)?.label).toBe(label);
    }
  });

  it("keeps the component signature in a zone missing its id", () => {
    const start = 'plan "P" { component hut(a,b) { column at (0,0) size a x b }\r\nzone "West wing" { hut(100,';
    for (const prefix of [start, start.replace("{ hut(100,", "{ hut(300,400) hut(100,")])
      for (const src of [prefix, `${prefix}200) } }`, `${prefix} # next\r\n}`])
        expect(signatureHelp(src, prefix.length)).toEqual({
          label: "component hut(a, b)",
          params: ["a", "b"],
          activeParameter: 1,
        });
  });

  it.each([
    ["hut", "let hut(n) = n", "let hut(n)"],
    ["floor", "", "floor(x) → number"],
  ])("keeps %s in the component namespace after a malformed zone header", (name, declaration, expression) => {
    const head = `plan "P" { component ${name}(w,h) {} ${declaration}\r\n`;
    const statement = `${head}zone "West wing" { ${name}(1,`;
    const value = `${head}let n = ${name}(1`;
    expect(signatureHelp(statement, statement.length)?.label).toBe(`component ${name}(w, h)`);
    expect(signatureHelp(value, value.length)?.label).toBe(expression);
  });

  it("distinguishes a second zone statement from a call inside its arguments", () => {
    const head = 'plan "P" { component hut(a,b) {} let hut(n) = n  zone "West wing" { hut(1,2)';
    for (const gap of [" ", " # hut(1,2)\r\n  "]) {
      const start = `${head}${gap}hut(3,`;
      for (const src of [start, `${start}4) } }`])
        expect(signatureHelp(src, start.length)).toEqual({
          label: "component hut(a, b)",
          params: ["a", "b"],
          activeParameter: 1,
        });
      const inner = `${start}hut(4`;
      expect(signatureHelp(inner, inner.length)?.label).toBe("let hut(n)");
    }
  });

  it("completes the nearest visible function before a partial or complete call", () => {
    const start = 'plan "P" { let f(a) = a\r\nif true { let f(x,y) = x+y room at (0,0) size ';
    const full = `${start}f(1000,2000) x 3000 } let n = f(5) }`;
    const details = (src: string, at: number) =>
      completion(src, at)
        .filter((c) => c.label === "f")
        .map((c) => c.detail);
    for (const src of [start, `${start}f(1000,`, full]) expect(details(src, start.length)).toEqual(["let f(x, y) = …"]);
    expect(details(full, full.indexOf("f(5)"))).toEqual(["let f(a) = …"]);
  });

  it("ignores sibling and later bindings in a partial expression", () => {
    const head = 'plan "P" { if true { let f(a) = a }\nlet width = f(';
    expect(signatureHelp(head, head.length)).toBeNull();
    const src = `${head}\nlet f(x,y) = x+y\n}`;
    expect(signatureHelp(src, head.length)).toBeNull();
  });

  it("describes a component call and tracks the active argument", () => {
    const sig0 = signatureHelp(SRC, SRC.indexOf("bed(300") + 4);
    expect(sig0!.label).toContain("bed(x, y)");
    expect(sig0!.params).toEqual(["x", "y"]);
    expect(sig0!.activeParameter).toBe(0);
    const sig1 = signatureHelp(SRC, SRC.indexOf("bed(300, 300") + 9); // after the comma
    expect(sig1!.activeParameter).toBe(1);
  });

  it("describes a value-function call", () => {
    const sig = signatureHelp(SRC, SRC.indexOf("= aream2(W, 3000") + 9);
    expect(sig).not.toBeNull();
    expect(sig!.params).toEqual(["w", "h"]);
  });
});

describe("completion offers nothing where nothing can be written (RM9.561)", () => {
  const TEXT = [
    'plan "T" { # furniture ',
    "  units mm",
    "  let W = 4000",
    "  let f(a) = a",
    '  room id=r at (0, 0) size W x 3000 label "door on \\{ {W + f(1)} m" # room W',
    "  # window on ",
    "}",
  ].join("\n");
  const labels = (needle: string, plus: number): string[] =>
    completion(TEXT, TEXT.indexOf(needle) + plus).map((i) => i.label);

  it("not in a comment, to the end of its line, nor in a string's own words", () => {
    expect(labels("# furniture ", "# furniture ".length)).toEqual([]);
    expect(labels("# window on ", 1)).toEqual([]);
    expect(labels("# window on ", "# window on ".length)).toEqual([]);
    expect(labels('"door on', 1)).toEqual([]);
    expect(labels('"door on', "door on ".length + 1)).toEqual([]);
    expect(labels("\\{ {W", 3)).toEqual([]); // past an escaped brace
    expect(labels('} m"', 4 - 1)).toEqual([]); // before the closing quote
  });

  it("in a string's `{…}` the words of an expression, and no statement", () => {
    const inside = completion(TEXT, TEXT.indexOf("{W + f") + 1);
    expect(inside.map((i) => i.label)).toEqual(expect.arrayContaining(["W", "f", "round"]));
    expect(new Set(inside.map((i) => i.kind))).toEqual(new Set(["function", "variable"]));
  });

  it("just before a comment and just after a string, what it always offered", () => {
    expect(labels("  # window on ", 2)).toContain("room");
    expect(labels('m" # room', 2)).toContain("room");
  });
});

describe("completion lists what the block binds (RM9.560)", () => {
  it.each(["", "let i = 2\n"])("binds the loop name in its body only, after %j", (outer) => {
    const src = `plan "P" {
${outer}let n = 2
for i in 0..n { column at (i*1000,0) size 200x200 }
}`;
    const variables = (at: number) =>
      completion(src, at)
        .filter((c) => c.kind === "variable")
        .map((c) => c.detail);
    expect(compile(src).errors).toEqual([]);
    const before = outer ? ["let i = …", "let n = …"] : ["let n = …"];
    expect(variables(src.indexOf("..n") + 2)).toEqual(before);
    expect(variables(src.indexOf("{ column"))).toEqual(before);
    expect(variables(src.indexOf("i*"))).toContain("for i in …");
    expect(variables(src.indexOf("}\n") + 1)).toEqual(before);
    const codes = compile(src.replace("..n", "..i")).diagnostics.map((d) => d.code);
    expect(codes).toEqual(outer ? [] : ["E_UNKNOWN_REF"]);
  });

  it.each([
    "strip right at (0,0) gap 0 height 3000 { room id=r size 3000 }",
    "level 1 {}",
    "section A (0,0)->(1000,0) look north",
    "show route exit",
    "sheet text {}",
  ])("keeps the parsed loop boundaries around a rejected %s", (rejected) => {
    const head = 'plan "P" { for i in 0..2 {';
    const partial = `${head} ${rejected}\r\n  `;
    const full = `${partial}column at (i,0) size 200x200 } }`;
    const has = (src: string, at: number) => completion(src, at).some((c) => c.detail === "for i in …");
    expect(has(full, full.indexOf("0..2"))).toBe(false);
    expect(has(full, head.length)).toBe(true);
    expect(has(full, full.indexOf("i,0"))).toBe(true);
    expect(has(full, full.lastIndexOf("}"))).toBe(false);
    expect(has(partial, partial.length)).toBe(true);
  });

  it("distinguishes braces in the iterable from an empty or unfinished loop body", () => {
    const head = 'plan "P" { for i in if true { [0,1] } else { [] } {';
    for (const src of [`${head} } }`, `${head}   `, `${head} if true {}   `]) {
      const has = (at: number) => completion(src, at).some((c) => c.detail === "for i in …");
      expect(has(src.indexOf("[0"))).toBe(false);
      expect(has(head.length)).toBe(true);
      expect(has(src.length)).toBe(!src.endsWith("}"));
    }
  });

  const room = "room id=r at (0,0) size 3000x3000";
  it.each([
    ["component", "component hut() { room at (0,0) size w| x 3000 }\nlet w = 3000\nhut()", "w", "variable"],
    ["storey", "level 1 { room at (0,0) size w| x 3000 }\nlet w = 3000", "w", "variable"],
    ["plan setting", `height h|\nlet h = 2800\n${room}`, "h", "variable"],
    ["storey header", `level 1 height h| { let h = 2800 ${room} }`, "h", "variable"],
    ["indexed height", `level 1 height h|s[0] { let hs = [2800] ${room} }`, "hs", "variable"],
    [
      "plan keep beside storeys",
      `keep stacked r on levels 1 upper|\nlet upper = 2\nlevel 1 { ${room} }\nlevel 2 { ${room} }`,
      "upper",
      "variable",
    ],
    [
      "storey calling a function",
      "level 1 { room at (0,0) size twice|(1500) x 3000 }\nlet twice(n) = n*2",
      "twice",
      "function",
    ],
    [
      "header calling a local function",
      `level 1 height twice|(1400) { let twice(n) = n*2 ${room} }`,
      "twice",
      "function",
    ],
  ])("offers a later declaration already evaluated for a %s", (_place, body, label, kind) => {
    const marked = `plan "T" {\n${body}\n}`;
    const src = marked.replaceAll("|", "");
    expect(compile(src).diagnostics).toEqual([]);
    expect(completion(src, marked.indexOf("|"))).toContainEqual(expect.objectContaining({ label, kind }));
  });

  const tail = `\n  let h = 2800\n  ${room}`;
  const levels = `level 1 { ${room} }\n  level 2 { ${room} }`;
  it.each([
    ["height", `height |${tail}`, "h"],
    ["sum", `let base = 100\n  height base + |${tail}`, "h"],
    ["tabs", `height \t |${tail}`, "h"],
    ["header before its block", "level 1 height |\n  let h = 2800", `h { ${room} }`],
    ["header with a block", `level 1 height | { ${room} }\n  let h = 2800`, "h"],
    ["stacked keep", `keep stacked r on levels 1 |\n  let h = 2\n  ${levels}`, "h"],
    ["axes", `axes { x at 0, | }${tail}`, "h"],
    ["site", `site { boundary (0,0) (|,0) (0,2800) }${tail}`, "h"],
  ])("offers the later plan let in an unfinished %s", (_place, body, insert) => {
    const marked = `plan "T" {\n  ${body}\n}`;
    const src = marked.replaceAll("|", "");
    expect(compile(src).diagnostics.map((d) => d.code)).toContain("E_PARSE");
    expect(completion(src, marked.indexOf("|"))).toContainEqual(
      expect.objectContaining({ label: "h", kind: "variable" }),
    );
    expect(compile(marked.replaceAll("|", insert)).errors).toEqual([]);
  });

  it("still offers a third level after the two that make a complete stacked keep", () => {
    const marked = `plan "T" {\n  keep stacked r on levels 1 2 |\n  let topLevel = 3\n  ${levels}\n  level 3 { ${room} }\n}`;
    const src = marked.replaceAll("|", "");
    expect(compile(src).errors).toEqual([]);
    expect(completion(src, marked.indexOf("|")).map((i) => i.label)).toContain("topLevel");
    expect(compile(marked.replaceAll("|", "topLevel")).errors).toEqual([]);
  });

  it.each([
    ["another line", `height\n  |${tail}`],
    ["an initializer", `let a = |${tail}`],
    ["a zone", `zone z "Z" {\n    height |\n    let h = 2800\n  }\n  ${room}`],
    ["a keep without levels", `keep stacked r on levels 1 |${tail}`],
    ["a storey keep", `level 1 {\n    ${room}\n    keep fixed r.bottom at |\n    let h = 2800\n  }`],
  ])("keeps source order during error recovery in %s", (_place, body) => {
    const marked = `plan "T" {\n  let before = 1\n  ${body}\n}`;
    const src = marked.replaceAll("|", "");
    const labels = completion(src, marked.indexOf("|")).map((i) => i.label);
    expect(labels).toContain("before");
    expect(labels).not.toContain("h");
  });

  it.each([
    ["component body", `component hut() { let a = 1| + 2 let later = 3 ${room} }\nhut()`],
    ["storey body", "level 1 { let w = 3000 room at (0,0) size w| x 3000 let later = 4 }"],
    ["storey keep", `level 1 { ${room}\nkeep fixed r.bottom at 3000|\nlet later = 3 }`],
    ["plan keep without storeys", `${room}\nkeep fixed r.bottom at 3000|\nlet later = 3`],
  ])("still hides the next local let in a %s", (_place, body) => {
    const marked = `plan "T" {\n${body}\n}`;
    const src = marked.replaceAll("|", "");
    expect(compile(src).diagnostics).toEqual([]);
    const items = completion(src, marked.indexOf("|"));
    expect(items.map((i) => i.label)).toContain("min");
    expect(items.map((i) => i.label)).not.toContain("later");
  });

  it.each(["", 'zone z "Z"', "level 1", "component hut()"])(
    "offers an earlier let on an unfinished size line inside %j",
    (wrapper) => {
      const line = "room at (0,0) size ";
      const body = wrapper ? `${wrapper} {\n    ${line}\n  }` : line;
      const src = `plan "P" {\n  units mm\n  let W = 4000\n  ${body}\n}`;
      const at = src.indexOf(line);
      expect(at).toBeGreaterThan(src.indexOf("let W"));
      expect(completion(src, at + line.length)).toContainEqual(
        expect.objectContaining({ label: "W", kind: "variable" }),
      );
      expect(completion(src, "plan".length).map((i) => i.label)).not.toContain("W");
    },
  );

  it.each(["sheet text {}", "level 1 {}", "show route exit"])(
    "uses the parsed if and else braces after a rejected %s",
    (rejected) => {
      const left = `plan "T" { if true { let leftName = 1 ${rejected}\r\n  `;
      const right = `${left}} else { let rightName = 2 ${rejected}\r\n  `;
      const full = `${right}} }`;
      const names = (src: string, offset: number) =>
        completion(src, offset)
          .filter((c) => c.kind === "variable")
          .map((c) => c.label);
      for (const src of [left, full]) expect(names(src, left.length)).toEqual(["leftName"]);
      for (const src of [right, full]) expect(names(src, right.length)).toEqual(["rightName"]);
      expect(names(full, left.length + 1)).toEqual([]);
      expect(names(full, right.length + 1)).toEqual([]);
    },
  );

  it("an `if` block's names are not its `else`'s", () => {
    const src =
      'plan "T" {\n  if true { let p = 1 column at (0,0) size p x p } else { let q = 2 column at (0,0) size q x q }\n}';
    const at = (needle: string) => completion(src, src.indexOf(needle)).map((i) => i.label);
    expect(at("p x p")).toContain("p");
    expect(at("p x p")).not.toContain("q");
    expect(at("q x q")).toContain("q");
    expect(at("q x q")).not.toContain("p");
  });
});

describe("signature help counts arguments, not an array's items (RM9.561)", () => {
  const CALL = 'plan "T" {\n  let f(a, b, c) = b\n  let x = f([1, [2, 3], 4], 5, len([6, 7]))\n}';
  it.each([
    ["[1, ", 4, "f(a, b, c)", 0],
    [" 3]", 1, "f(a, b, c)", 0],
    [" 5,", 1, "f(a, b, c)", 1],
    ["len(", 0, "f(a, b, c)", 2],
    [" 7]", 1, "len(array)", 0],
  ] as const)("at %j", (needle, plus, label, active) => {
    const sig = signatureHelp(CALL, CALL.indexOf(needle) + plus)!;
    expect(sig.label).toContain(label);
    expect(sig.activeParameter).toBe(active);
  });
});

describe("review round 1 of RM9.561", () => {
  const at = (src: string, needle: string): string[] =>
    completion(src, src.indexOf(needle) + needle.length).map((i) => i.label);
  const kinds = (src: string, needle: string, label: string): string[] =>
    completion(src, src.indexOf(needle) + needle.length)
      .filter((i) => i.label === label)
      .map((i) => i.kind);

  it("a name spelt like a keyword is offered where only an expression goes", () => {
    const unit = 'plan "T" {\n  component unit(title) { room at (0,0) size 3000x3000 label "{ti" }\n}';
    expect(kinds(unit, '"{ti', "title")).toEqual(["variable"]);
    const lets = 'plan "T" {\n  let scale = 2\n  let grid = 3\n  room at (0,0) size 3000x3000 label "{s"\n}';
    expect(kinds(lets, '"{s', "scale")).toEqual(["variable"]);
    expect(kinds(lets, '"{s', "grid")).toEqual(["variable"]);
    const stair =
      'plan "T" {\n  let scale = 900\n  stair id=q dir up { flight at (0,0) size s x 2000 landing at (0,2000) size 900 x s } \n}';
    expect(kinds(stair, "(0,0) size s", "scale")).toEqual(["variable"]);
    expect(kinds(stair, "size 900 x s", "scale")).toEqual(["variable"]);
    // Where a statement goes, the keyword stands for both, as before.
    expect(kinds(lets, "size 3000x3000 ", "scale")).toEqual(["keyword"]);
  });

  it("a stray closing bracket or brace is not counted below none", () => {
    const call = 'plan "T" {\n  let f(a, b, c) = b\n  let x = f(1], 2, 3)\n}';
    expect(signatureHelp(call, call.indexOf("2, 3") + 3)?.activeParameter).toBe(2);
    const label = 'plan "T" {\n  let W = 1\n  room at (0,0) size 3000x3000 label "a} {W"\n}';
    expect(at(label, "a} {")).toContain("W");
    expect(at(label, '"a} ')).toEqual([]);
  });
});
