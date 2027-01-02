/**
 * RM9.931: what the editor offers and explains follows the statement the cursor stands in. A door that ends
 * in `swing in` names no room, so the line after it keeps its ids; the body of a function being typed
 * sees its parameters; `around [a ▸]` and `except a ▸` take another room; a block offers only what the parser
 * begins a statement with there; every statement word has a text; and the `x` of `1500x` is a sign.
 */
import { describe, expect, it } from "vitest";
import { compile, completion, definition, hover } from "../src/index.js";
import { BUILTIN_REGISTRY, createRegistry, type ElementDef, type Registry } from "../src/registry.js";
import { STATEMENT_STARTS, TITLE_FIELDS } from "../src/grammar/tokens.js";
import { parse } from "../src/parser.js";
import { sheetTextKeys } from "../src/sheet-text.js";
import { STYLE_KEYS, themeKeys } from "../src/theme.js";

/** The source without its `|`, and where that stood. */
const at = (marked: string): [src: string, offset: number] => [marked.replaceAll("|", ""), marked.indexOf("|")];
const labels = (marked: string): string[] => completion(...at(marked)).map((i) => i.label);
const ids = (marked: string): string[] =>
  completion(...at(marked))
    .filter((i) => i.kind === "variable")
    .map((i) => i.label);
const errors = (src: string): string[] =>
  compile(src)
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);

const TURNS: [name: string, map: (x: number, y: number) => [number, number]][] = [
  ["as drawn", (x, y) => [x, y]],
  ["turned 90°", (x, y) => [20000 - y, x]],
  ["turned 180°", (x, y) => [20000 - x, 20000 - y]],
  ["turned 270°", (x, y) => [y, 20000 - x]],
  ["mirrored left to right", (x, y) => [20000 - x, y]],
  ["mirrored top to bottom", (x, y) => [x, 20000 - y]],
  ["mirrored on one diagonal", (x, y) => [y, x]],
  ["mirrored on the other", (x, y) => [20000 - y, 20000 - x]],
];
const CORNERS: [number, number][] = [
  [0, 0],
  [6000, 0],
  [6000, 6000],
  [0, 6000],
];
const shell = (map = TURNS[0]![1], backwards = false): string => {
  const points = CORNERS.map(([x, y]) => `(${map(x, y).join(",")})`);
  const corner = CORNERS.map(([x, y]) => map(x, y)).sort((p, q) => p[0] + p[1] - q[0] - q[1])[0]!;
  return [
    'plan "P" {',
    `wall id=w1 exterior thickness 200 { ${(backwards ? points.reverse() : points).join(" ")} close }`,
    `room id=a at (${corner.join(",")}) size 6000x6000`,
    "",
  ].join("\n");
};
const DOOR = "door on w1 at 1000 from start width 900 swing in";

describe("the statement after `swing in` keeps its ids", () => {
  const SLOTS: [slot: string, offered: string[]][] = [
    ["window on |w1 at 3000 from start width 900", ["w1", "a"]],
    ["opening on |w1 at 3000 from start width 900", ["w1", "a"]],
    ["door on |w1 at 3000 from start width 900", ["w1", "a"]],
    ["furniture bed in |a centered", ["a"]],
    ["room id=b right-of |a size 2000x2000", ["a"]],
  ];
  for (const [name, map] of TURNS)
    for (const backwards of [false, true])
      it(`${name}${backwards ? ", wall written backwards" : ""}`, () => {
        for (const [slot, offered] of SLOTS)
          for (const between of ["\n", "  ", "\n\n", " # a note\n", "\r\n"]) {
            const marked = `${shell(map, backwards)}${DOOR}${between}${slot}\n}`;
            expect([slot, between, ids(marked)]).toEqual([slot, between, offered]);
          }
      });

  it("a component after it keeps its ids to itself", () => {
    const body = "component c() { room id=inner at (0,0) size 1000x1000 }";
    expect(ids(`${shell()}${DOOR}\n${body}\nfurniture bed in |a centered\n}`)).toEqual(["a"]);
  });

  it("a name `swing` before a real `in` still names what follows", () => {
    expect(ids(`${shell()}furniture swing in |a at (100,100) size 500x500\n}`)).toEqual(["a"]);
    expect(ids(`${shell()}furniture id=swing bed in |a centered\n}`)).toEqual(["a"]);
    const loop = `${shell()}let door = [1, 2]\nfor swing in door { furniture bed in |a centered }\n}`;
    expect(ids(loop)).toEqual(["a"]);
  });
});

describe("a function's parameters while its body is typed", () => {
  it.each(["|", "w * |", "w * 2 + |", "(w + |", "(w + |)", "max(w, |)", "if w > 1 { |", "-|"])(
    "`let f(w, h) = %s`",
    (body) => {
      for (const end of ["\n}", "", "\nroom at (0,0) size 3000x3000\n}"])
        expect(ids(`plan "P" {\nlet f(w, h) = ${body}${end}`)).toEqual(expect.arrayContaining(["w", "h"]));
    },
  );

  it("the nearest `w` wins, and it ends with its statement", () => {
    const items = completion(...at('plan "P" {\nlet w = 1\nlet f(w) = |\n}'));
    expect(items.filter((i) => i.label === "w").map((i) => i.detail)).toEqual(["parameter w of f"]);
    expect(ids('plan "P" {\nlet f(w, h) = w * 2\n|\n}')).not.toContain("w");
    expect(ids('plan "P" {\nlet f(w, h) = w * 2\nroom at (0,0) size |\n}')).not.toContain("h");
    expect(ids('plan "P" {\nlet f(w, h) = 1 room at (0,0) size |\n}')).not.toContain("h");
    expect(ids('plan "P" {\nlet g = |\n}')).toEqual([]);
  });

  it("a whole body ends at a word that cannot go on with it", () => {
    for (const next of ["bed(|", "bed(1, |)", "x = |", "x = 1 + |", "for i in 0..|"])
      for (const between of ["\n", " ", " # a note\n"]) {
        const items = completion(...at(`plan "P" {\nlet w = 5\nlet f(w) = w * 2${between}${next}\n}`));
        expect([next, items.find((i) => i.label === "w")?.detail]).toEqual([next, "let w = …"]);
      }
  });

  it("and goes on over a line break, or past a bound name that is a keyword elsewhere", () => {
    for (const body of [
      "w *\n|",
      "w * 2\n+ |",
      "(w\n+ |",
      "w + grid * |",
      "grid + room + |",
      "if w > grid { w } else { |",
    ])
      expect([body, ids(`plan "P" {\nlet grid = 500\nlet room = 5\nlet f(w) = ${body}\n}`)]).toEqual([
        body,
        expect.arrayContaining(["w"]),
      ]);
  });
});

describe("a list of rooms takes another room", () => {
  const ROOMS =
    'plan "P" {\nroom id=a at (0,0) size 3000x3000\nroom id=b right-of a size 3000x3000\nroom id=c right-of b size 3000x3000\n';
  const derived = (body: string) => `walls from rooms exterior 200 partition 100 { ${body} }`;
  it.each([
    ["wall exterior thickness 200 around [|a b]", ["a", "b", "c"]],
    ["wall exterior thickness 200 around [ | ]", ["a", "b", "c"]],
    ["wall exterior thickness 200 around [a |b]", ["b", "c"]],
    ["wall exterior thickness 200 around [b |]", ["a", "c"]],
    ["wall exterior thickness 200 around [a\n  b |]", ["c"]],
    [derived("except |a"), ["a", "b", "c"]],
    [derived("except a |b"), ["b", "c"]],
    [derived("except c b |"), ["a"]],
    [derived("except a open between |b and c"), ["a", "b", "c"]],
  ])("%s", (line, offered) => {
    expect(ids(`${ROOMS}${line}\n}`)).toEqual(offered);
  });

  it("no other bracket is one", () => {
    expect(labels(`${ROOMS}let n = [a |]\n}`)).toContain("min");
    expect(labels(`${ROOMS}${derived("except a open |")}\n}`)).not.toEqual(["b", "c"]);
  });
});

describe("a block offers the statements the parser begins there", () => {
  const WHOLE: Record<string, string> = {
    units: "units mm",
    grid: "grid 50",
    paper: "paper A4 landscape",
    scale: "scale 1:50",
    north: "north up",
    title: 'title { project "x" }',
    dims: "dims auto all",
    axes: "axes { x at 0 }",
    accTitle: 'accTitle "x"',
    accDescr: 'accDescr "x"',
    schedule: "schedule rooms",
    legend: "legend",
    site: "site { street north }",
    notes: 'notes "x"',
    sheet: 'sheet text { total "S" }',
    theme: "theme blueprint",
    style: 'style room { fill "#ffffff" }',
    component: "component d() { }",
    import: 'import "x.arch": d',
    height: "height 2800",
    level: "level 1 { }",
    strip: "strip right at (9000,0) gap 0 height 3000 { room size 3000 }",
  };
  const BODIES: [name: string, open: string, close: string][] = [
    ["component", "component c() {\n", "\n}\nc()"],
    ["for", "for i in 0..1 {\n", "\n}"],
    ["if", "if true {\n", "\n}"],
    ["level", "level 0 {\n", "\n}"],
  ];
  for (const [name, open, close] of BODIES)
    it(name, () => {
      for (const typed of ["", "ro", "gr"]) {
        const offered = labels(`plan "P" {\n${open}${typed}|${close}\n}`);
        for (const word of ["room", "let", "for", "zone", "keep", "wall"]) expect(offered).toContain(word);
        expect(offered.filter((w) => w in WHOLE)).toEqual([]);
      }
      // Each of them is a statement the parser reads at plan level and refuses there.
      for (const [word, line] of Object.entries(WHOLE)) {
        const parse = (src: string) => errors(src).filter((e) => !/^E_(IMPORT|LEVEL_MIX)/.test(e));
        expect([word, parse(`plan "P" {\n${line}\n}`)]).toEqual([word, []]);
        expect([word, parse(`plan "P" {\n${open}${line}${close}\n}`).length > 0]).toEqual([word, true]);
      }
    });

  /** One whole statement for each element of the registry, and for a plugin's contextual one. */
  const ELEMENTS: Record<string, string> = {
    wall: "wall exterior thickness 200 { (0,0) (6000,0) }",
    room: "room at (0,0) size 3000x3000",
    door: "door at (1000,0) width 900",
    window: "window at (1000,0) width 900",
    opening: "opening at (1000,0) width 900",
    furniture: "furniture bed at (0,0) size 1400x2000",
    dim: "dim (0,0)->(6000,0) offset 400",
    column: "column at (0,0) size 200x200",
    stair: "stair at (0,0) size 900x2500 dir up",
    elevator: "elevator at (0,0) size 1500x1500",
    escalator: "escalator at (0,0) size 1000x5000 dir up",
    roof: "roof overhang 300",
    roof_window: "roof_window at (1000,1000) width 800 length 1200",
    void: "void at (0,0) size 1000x1000",
    outdoor: "outdoor lawn at (0,0) size 3000x3000",
    fence: "fence { (0,0) (6000,0) }",
    walls: "walls from rooms exterior 200 partition 100",
    section: "section A (0,0)->(6000,0) look north",
    route: "route ped (0,0) (6000,0)",
    beacon: "beacon at (0,0)",
  };
  const beacon = {
    ...BUILTIN_REGISTRY.byKeyword.get("column")!,
    keyword: "beacon",
    kind: "beacon",
    contextual: (ctx) => ctx.isKeyword("at", 1),
    parse: (ctx) => {
      ctx.eatKeyword("beacon");
      ctx.eatKeyword("at");
      const point = ctx.parsePoint();
      return { kind: "beacon", at: point } as never;
    },
  } as ElementDef;
  const registry: Registry = createRegistry([beacon]);

  it("names every element there is", () => {
    expect(Object.keys(ELEMENTS).sort()).toEqual([...registry.byKeyword.keys()].sort());
  });

  it.each([
    ...BODIES,
    ["else", "if false { } else {\n", "\n}"] as const,
    ["zone", 'zone z "Z" {\n', "\n}"] as const,
    ["a loop in a component", "component c() { for i in 0..1 {\n", "\n} }"] as const,
    ["a zone in a storey", 'level 0 { zone z "Z" {\n', "\n} }"] as const,
    ["strip", "strip right at (0,0) gap 0 height 3000 {\n", "\n}"] as const,
    ["the plan", "", ""] as const,
  ])("offers in %s exactly the elements it reads there", (name, open, close) => {
    const src = `plan "P" {\n${open}|${close}\n}`;
    const offered = completion(...at(src), registry).map((i) => i.label);
    for (const [word, line] of Object.entries(ELEMENTS)) {
      const statement = name === "strip" && word === "room" ? "room size 3000" : line;
      const read = parse(src.replaceAll("|", statement), registry).diagnostics.every((d) => d.severity !== "error");
      expect([word, offered.includes(word)]).toEqual([word, read]);
    }
  });

  it("a strip takes rooms alone", () => {
    const offered = completion(...at('plan "P" {\nstrip right at (0,0) gap 0 height 3000 {\n|\n}\n}'));
    expect(offered.filter((i) => i.kind === "element").map((i) => i.label)).toEqual(["room"]);
    expect(offered.filter((i) => STATEMENT_STARTS.includes(i.label))).toEqual([]);
  });

  it("the plan itself takes them all, and a zone what stands around it", () => {
    for (const word of STATEMENT_STARTS) expect(labels('plan "P" {\n|\n}')).toContain(word);
    expect(labels('plan "P" {\nzone z "Z" {\n|\n}\n}')).toContain("room");
    expect(labels('plan "P" {\nzone z "Z" {\n|\n}\n}')).not.toContain("grid");
  });
});

describe("a setting's own block offers its fields and no statement", () => {
  const SITE = ["street", "hemisphere", "boundary", "ground", "datum", "terrain"];
  it.each([
    ["title { | }", TITLE_FIELDS],
    ['title { project "x" | }', TITLE_FIELDS],
    ['title {\n  project "x"\n  da|\n}', TITLE_FIELDS],
    ["title { project | }", []],
    ["site { | }", SITE],
    ["site { street north | }", SITE],
    ["site { street | }", ["north", "south", "east", "west"]],
    ["site { terrain { | } }", ["tri"]],
    ["axes { | }", ["x", "y"]],
    ["axes { x at 0, 3000 | }", ["x", "y"]],
    ["axes { x | }", ["at"]],
    ["theme { | }", themeKeys()],
    ['theme blueprint { bg "#ffffff" | }', themeKeys()],
    ["style room { | }", Object.keys(STYLE_KEYS.room!)],
    ['style wall { stroke "#000000" | }', Object.keys(STYLE_KEYS.wall!)],
    ["style nothing { | }", []],
    ["sheet text { | }", [...sheetTextKeys()]],
    ['sheet text { total "S" | }', [...sheetTextKeys()]],
    ["sheet text { total | }", []],
  ])("%s", (block, fields) => {
    for (const end of ["\n}", ""]) expect(labels(`plan "P" {\n${block}${end}`)).toEqual([...new Set(fields)]);
  });

  it("a value there takes what an expression takes", () => {
    for (const block of ["axes { x at | }", "site { boundary (0,|) }"]) {
      const offered = labels(`plan "P" {\nlet n = 1\n${block}\n}`);
      expect(offered).toEqual(expect.arrayContaining(["n", "min"]));
      expect(offered.filter((w) => STATEMENT_STARTS.includes(w) || w === "room" || w === "route")).toEqual([]);
    }
  });

  it("an id or a zone of such a name opens no such block", () => {
    expect(labels('plan "P" {\nzone site "Site" {\n|\n}\n}')).toContain("room");
    expect(labels('plan "P" {\nlet site = true\nif site {\n|\n}\n}')).toContain("room");
  });
});

describe("every statement word is offered and explained", () => {
  it("from the grammar's own list", () => {
    const items = new Map(completion(...at('plan "P" {\n|\n}')).map((i) => [i.label, i]));
    for (const word of STATEMENT_STARTS) {
      expect([word, items.get(word)?.doc?.length ?? 0]).not.toEqual([word, 0]);
      const src = `plan "P" {\n${word} `;
      expect([word, hover(src, 12)?.contents ?? ""]).toEqual([word, expect.stringContaining(word)]);
    }
  });

  it("the examples in the new texts compile", () => {
    for (const word of ["paper", "site", "notes", "keep", "expect"]) {
      const doc = completion(...at('plan "P" {\n|\n}')).find((i) => i.label === word)!.doc!;
      const line = doc.split("`")[1]!;
      const src = `plan "P" {\nroom id=hall at (0,0) size 3000x3000\nroom id=bath right-of hall size 1000x3000\n${line}${word === "expect" ? " room at (0,9000) size 1000x1000" : ""}\n}`;
      expect([word, errors(src)]).toEqual([word, []]);
    }
  });

  it("but not where the word is an id or a value", () => {
    for (const word of ["legend", "site", "notes", "paper", "keep", "expect"]) {
      const src = `plan "P" {\nroom id=${word} at (0,0) size 3000x3000\nfurniture bed in ${word} centered\n}`;
      expect(errors(src)).toEqual([]);
      expect(hover(src, src.indexOf(word) + 1)).toBeNull();
      expect(hover(src, src.lastIndexOf(word) + 1)).toBeNull();
    }
  });

  it("nor in a list, a header or a clause, for every setting a name can be", () => {
    for (const word of ["legend", "site", "notes", "paper", "keep", "expect"])
      for (const line of [
        `wall exterior thickness 200 around [hall ${word}]`,
        `zone ${word} "Z" { }`,
        `furniture bed in ${word} centered`,
        `room id=c right-of ${word} size 2000x2000`,
      ])
        expect([line, hover(`${shell()}${line}\n}`, shell().length + line.indexOf(word) + 1)]).toEqual([line, null]);
    const keep = "keep site setback front 3000";
    expect(hover(`${shell()}${keep}\n}`, shell().length + 6)).toBeNull();
    expect(hover(`${shell()}${keep}\n}`, shell().length + 1)?.contents).toContain("**keep**");
  });

  it("a setting whose value opens with a parenthesis is still explained", () => {
    for (const line of ["height (2800 + 100)", "grid (50)", "height 2800", "if (1 > 0) { }", "for i in (0)..1 { }"])
      expect([line, hover(`${shell()}${line}\n}`, shell().length + 1)?.contents]).toEqual([
        line,
        expect.stringContaining(line.split(" ")[0]!),
      ]);
  });

  it("a setting after a line that ends in a clause word is still explained", () => {
    for (const before of ["dims auto rooms clear", `${DOOR}`, "units mm"])
      for (const word of ["north up", "legend", "site { street north }"]) {
        const src = `${shell()}${before}\n${word}\n}`;
        expect([before, word, hover(src, src.lastIndexOf(word) + 1)?.contents]).toEqual([
          before,
          word,
          expect.stringContaining(word.split(" ")[0]!),
        ]);
      }
  });
});

describe("the `x` of an unfinished size is a sign", () => {
  const plan = (size: string) => `plan "P" {\ncomponent c(x, w) {\nroom at (x,0) size ${size}\n}\nc(0, 1)\n}`;
  it.each(["1500|x", "1500x|", "1500 |x", "w |x", "(w) |x", "x |x"])("size %s", (size) => {
    const [src, offset] = at(plan(size));
    expect(errors(src).length).toBeGreaterThan(0);
    const named = offset > 0 ? definition(src, offset) : null;
    expect(named).toBeNull();
    expect(hover(src, offset)?.contents ?? "").not.toContain("parameter x");
  });

  it("a parameter `x` is still found in text that does not parse", () => {
    for (const size of ["|x", "|x 2000", "1500 + |x"]) {
      const [src, offset] = at(plan(size));
      expect([size, hover(src, offset + 1)?.contents]).toEqual([size, expect.stringContaining("parameter x of c")]);
    }
  });
});

describe("the texts say what the compiler does", () => {
  const line = (word: string, param: string): string =>
    hover(`plan "P" {\n${word} `, 12)!
      .contents.split("\n")
      .find((l) => l.startsWith(`- \`${param}\``))!;

  it("`open` belongs to the doors that take it", () => {
    const open = (kind: string) =>
      errors(`${shell()}door ${kind} on w1 at 2000 from start width 900 open 0.5\n}`).map((e) => e.split(" ")[0]);
    expect(open("sliding")).toEqual([]);
    for (const kind of ["", "double"]) expect(open(kind)).toEqual(["E_DOOR_KIND_CLAUSE"]);
    expect(line("door", "open")).toContain("sliding family only");
  });

  it("a piece of furniture may leave out `at` and `size`", () => {
    for (const rest of ["at (1000,1000)", "in a centered", "in a centered size 1400x2000"])
      expect(errors(`${shell()}furniture bed ${rest}\n}`)).toEqual([]);
    const signature = hover('plan "P" {\nfurniture ', 12)!.contents.split("\n")[1];
    expect(signature).toBe(
      "furniture category <name> [at (x, y)] [size WxH] [back <(x,y) (x,y) … depth <mm> [side left|right], instead of at and size>] [label <string>] [seating <top|right|bottom|left|edge from (x,y) to (x,y)>] [sections <height>]",
    );
    // What it says of `back`: `depth` is needed, `side` is not, and neither `at` nor `size` stands beside it.
    const back = (rest: string) => errors(`${shell()}furniture worktop back (100,100) (2000,100)${rest}\n}`).length;
    expect([" depth 600", " depth 600 side left"].map(back)).toEqual([0, 0]);
    for (const rest of ["", " side left", " depth 600 size 1900x600", " depth 600 at (100,100)"])
      expect(back(rest), rest).toBeGreaterThan(0);
    // The line under it says what the clause goes on with.
    expect(line("furniture", "seating")).toContain("`stools <n> overhang <mm> [clear behind <mm>]`");
    expect(line("furniture", "sections")).toContain("`sections height <mm> { oven height <mm> … }`");
  });
});
