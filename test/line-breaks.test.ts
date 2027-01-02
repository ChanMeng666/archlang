/**
 * Where a statement's line may break (RM9.1111). Every statement below holds its clauses on one line; a line break is
 * put before each word in turn, and the tree must stay that of the one line. The breaks that do not read are listed
 * beside the statement, and "Line breaks inside a statement" in `docs/language-reference.md` names each of them.
 */

import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, format, lint } from "../src/index.js";
import { lex } from "../src/lexer.js";
import { parse } from "../src/parser.js";
import { BUILTIN_DEFS } from "../src/elements/defs.js";
import { createRegistry, type ElementDef } from "../src/registry.js";

const plan = (body: string): string => `plan "T" {\n${body}\n}\n`;

const STATEMENTS: readonly (readonly [name: string, source: string])[] = [
  [
    "room",
    'room id=a at (0,0) size 4000x3000 label "A" at (1,1) uses living dining floor boards 150x2000 joint 3 along x origin (0,0) floor_offset -150',
  ],
  ["room floor first", 'room id=a at (0,0) size 4000x3000 floor tile floor_offset 20 label "A"'],
  ["room rel", "room id=b right-of a align top gap 100 size 4000x3000"],
  ["room clear", 'room id=b right-of a clear 4000x3000 faces left exterior faces right partition label "x"'],
  ["room polygon", 'room id=b polygon (0,0) (1,0) (1,1) label "x" floor tile'],
  ["room circle", 'room id=b circle at (0,0) radius 900 label "x" floor tile floor_offset 5'],
  ["room walls", 'room id=b from walls at (0,0) label "x" floor tile'],
  [
    "strip",
    'strip right at (0,0) gap 0 height 3000 { room id=a size 3000 label "A" uses living floor boards 150x2000 joint 3 along 45 origin (0,0) floor_offset -10 }',
  ],
  [
    "wall",
    "wall id=w exterior thickness 200 material brick scale 2 angle 5 height 2400 status new retaining left load_bearing { (0,0) arc (1,1) radius 9 cw major (5,5) close }",
  ],
  ["wall face", "wall id=w exterior thickness 200 status new face left { (0,0) (5,5) }"],
  ["wall between", "wall partition thickness 100 status new load_bearing between a and b"],
  ["wall around", "wall partition thickness 100 around [ a b ]"],
  [
    "walls",
    "walls from rooms exterior 200 partition 100 status new { except a b open id=q between a and b width 900 between a and c thickness 90 }",
  ],
  ["door", "door id=d hinged at (0,0) width 900 wall w hinge near start swing into a open 0.5 lift high 30 head 2100"],
  ["door kind late", "door id=d on a.top at center width 900 sliding slide left"],
  ["door sizes", "door id=d on w at 50% width 900 leaf 826 clear opening 765 swing in"],
  ["door lift", "door id=d on w at 50% width 900 lift standard"],
  ["door landing", "door id=d on w at 50% width 900 on st.landing 2"],
  ["door from", "door id=d on w at 900 from face start to jamb width 900 hinge left swing in"],
  ["window", "window id=q on w at 50% width 900 casement hinge left sill 900 head 2100 reveal outside 100 frame 70"],
  ["window free", "window id=q at (0,0) width 900 wall w"],
  ["opening", "opening id=o between a and b at 50% width 900 head 2100"],
  [
    "furniture",
    'furniture sofa id=f at (0,0) size 2000x900 label "S" mirror rotate 90 clear front 600 allow table within 50 clear corners allow chair in a',
  ],
  ["furniture facing", "furniture sofa id=f at (0,0) facing t mirror"],
  ["furniture against", "furniture sofa against wall w segment north offset 9 side left size 900x900 mirror"],
  ["furniture in", "furniture sofa in a anchor top-left flush inset 5 size 900x900"],
  [
    "furniture seating",
    "furniture island at (0,0) size 900x900 seating top stools 3 overhang 300 clear behind 900 sections height 900 { drawer height 200 oven height 600 }",
  ],
  [
    "furniture poly",
    'furniture counter polygon (0,0) (1,0) (1,1) label "S" seating edge from (0,0) to (1,0) stools 2 overhang 300 in a',
  ],
  [
    "furniture back",
    'furniture worktop id=k back (0,0) (900,0) (900,900) depth 600 side left label "x" clear front 900 allow chair in a',
  ],
  ["dim", 'dim clear (0,0) -> (100,0) offset 300 text "x"'],
  ["dim radius", 'dim radius w segment north offset 300 text "x"'],
  ["column", "column id=c at (0,0) size 300x300"],
  ["stair", "stair id=s at (0,0) size 1000x3000 dir up width 900 rail left right"],
  [
    "stair block",
    "stair id=s dir up width 900 rail left { flight at (0,0) size 900x3000 risers 9 landing at (0,3000) size 900x900 winders 3 turn left flight at (900,3000) size 2000x900 risers 8 }",
  ],
  ["elevator", "elevator id=e at (0,0) size 1000x1000"],
  ["escalator", "escalator id=e at (0,0) size 1000x1000 dir up"],
  ["roof overhang", "roof overhang 300 verge 500 wall w status new"],
  ["roof overhang list", "roof overhang 300 wall (a, b)"],
  [
    "roof ridge",
    "roof polygon (0,0) (9,0) (9,9) (0,9) ridge x pitch 30 eaves 2400 ceiling 2100 slope 3/4 flat 2400 up pitch 30 eaves 2400 ceiling 2100 down eaves 2000 dormer up 1000 900 eaves 2000 pitch 30 ceiling 2000 status new",
  ],
  ["roof edges", "roof polygon (0,0) (9,0) (9,9) edges eave verge wall pitch 30 eaves 2400 status new"],
  ["roof rise", "roof polygon (0,0) (9,0) (9,9) (0,9) rise up pitch 30 eaves 2400"],
  ["roof level", "roof polygon (0,0) (9,0) (9,9) (0,9) eaves 2400 status new"],
  ["roof_window", "roof_window id=r at (0,0) width 900 length 900 roof m status new"],
  ["void", "void id=v at (0,0) size 900x900 rail left, right"],
  ["void poly", "void id=v polygon (0,0) (1,0) (1,1) (0,1) rail 1 2"],
  [
    "outdoor",
    'outdoor deck id=o at (0,0) size 900x900 label "D" rail top left steps down top risers 3 going 300 drop 450',
  ],
  ["outdoor poly", 'outdoor deck id=o polygon (0,0) (1,0) (1,1) label "D" rail top'],
  ["fence", "fence id=f picket { (0,0) (1,1) close }"],
  ["route", 'route id=r ped (0,0) (1,1) label "x"'],
  ["section", "section A (0,0) -> (1,1) look north"],
  ["place", "place c(1) as p at (0,0) rotate 90 mirror x"],
  ["zone", 'zone z "Z" fill "#aabbcc" { }'],
  ["level", 'level 1 "L" height 3000 slab 200 clear 2600 { }'],
  ["north", "north up hidden"],
  ["scale", "scale 1:100 hidden"],
  ["paper", "paper A3 landscape"],
  ["height", "height 3000 clear 2500"],
  ["dims", "dims auto rooms clear"],
  ["schedule", "schedule rooms net"],
  ["schedule2", "schedule openings sizes"],
  ["legend", "legend all"],
  ["notes", 'notes "a" "b"'],
  ["show", "show route ped"],
  ["datum", 'datum level 0 level 0 "G" { }'],
  ["sheet text", 'sheet text { decimal "," deck "P" }'],
  ["theme", 'theme { font "x" }'],
  ["style", 'style wall { stroke: "#1f2a24" }'],
  ["axes", "axes { x at 0, 500 y at 0, 50 }"],
  ["site", "site { street south hemisphere north boundary (0,0) (1,0) (1,1) ground 0 }"],
  ["title fields", 'title { project "x" date "y" }'],
  ["component", "component c(n) { column at (0,0) size n x 200 }"],
  ["for", "for i in 0..2 { column at (i,0) size 200x200 }"],
  ["if", "if 1 > 2 { column at (0,0) size 2x2 } else { column at (0,0) size 3x3 }"],
  ["title", "title hidden"],
  ["keep", "keep offset a.left from b.left 900 soft"],
  ["keep equal", "keep equal width a b hard"],
  ["keep min", "keep min clear a 900"],
  ["keep stacked", "keep stacked a on levels 0 1 soft"],
  ["keep site", "keep site setback front 5m side 3m rear 2m soft"],
  ["keep fixed", "keep fixed a at 900"],
  ["keep align", "keep align a.left b.left"],
  ["keep cov", "keep site coverage max 40 %"],
  ["import", 'import "x.arch": a as b, c'],
  ["set", "set door(width: 900)"],
  ["let", "let a = 3 + 4"],
];

/** The breaks that do not read: `before ⏎ after`. A statement that is not here breaks anywhere. */
const ONE_LINE: Readonly<Record<string, readonly string[]>> = {
  room: ["floor ⏎ boards"],
  "room floor first": ["floor ⏎ tile"],
  "room clear": [
    "a ⏎ clear",
    "clear ⏎ 4000x3000",
    "4000x3000 ⏎ faces",
    "faces ⏎ left",
    "left ⏎ exterior",
    "exterior ⏎ faces",
    "faces ⏎ right",
    "right ⏎ partition",
  ],
  "room polygon": ["floor ⏎ tile"],
  "room circle": ["floor ⏎ tile"],
  "room walls": ["floor ⏎ tile"],
  strip: ["floor ⏎ boards"],
  "wall face": ["new ⏎ face", "face ⏎ left"],
  door: ["0.5 ⏎ lift", "high ⏎ 30"],
  "door kind late": ["900 ⏎ sliding"],
  "door sizes": ["900 ⏎ leaf", "826 ⏎ clear"],
  "door lift": ["900 ⏎ lift"],
  "door landing": ["900 ⏎ on", "on ⏎ st.landing", "st.landing ⏎ 2"],
  window: ["900 ⏎ casement", "2100 ⏎ reveal", "reveal ⏎ outside", "outside ⏎ 100", "100 ⏎ frame", "frame ⏎ 70"],
  furniture: ["600 ⏎ allow", "allow ⏎ table", "table ⏎ within", "corners ⏎ allow", "allow ⏎ chair"],
  stair: ["900 ⏎ rail", "rail ⏎ left", "left ⏎ right"],
  "furniture back": ["900 ⏎ allow", "allow ⏎ chair"],
  "stair block": ["900 ⏎ rail", "rail ⏎ left"],
  "roof overhang": ["300 ⏎ verge", "w ⏎ status"],
  "roof ridge": [
    ") ⏎ ridge",
    "ridge ⏎ x",
    "x ⏎ pitch",
    "30 ⏎ eaves",
    "2400 ⏎ ceiling",
    "2100 ⏎ slope",
    "4 ⏎ flat",
    "2400 ⏎ up",
    "up ⏎ pitch",
    "30 ⏎ eaves",
    "2400 ⏎ ceiling",
    "2100 ⏎ down",
    "down ⏎ eaves",
    "2000 ⏎ dormer",
    "dormer ⏎ up",
    "up ⏎ 1000",
    "1000 ⏎ 900",
    "900 ⏎ eaves",
    "2000 ⏎ pitch",
    "30 ⏎ ceiling",
    "2000 ⏎ status",
  ],
  "roof edges": [
    ") ⏎ edges",
    "edges ⏎ eave",
    "eave ⏎ verge",
    "verge ⏎ wall",
    "wall ⏎ pitch",
    "30 ⏎ eaves",
    "2400 ⏎ status",
  ],
  "roof rise": [") ⏎ rise", "rise ⏎ up", "up ⏎ pitch", "30 ⏎ eaves"],
  "roof level": [") ⏎ eaves", "2400 ⏎ status"],
  roof_window: ["900 ⏎ roof", "m ⏎ status"],
  outdoor: ["left ⏎ steps", "steps ⏎ down", "down ⏎ top", "top ⏎ risers", "3 ⏎ going", "300 ⏎ drop"],
  zone: ['"Z" ⏎ fill'],
  north: ["up ⏎ hidden"],
  scale: ["100 ⏎ hidden"],
  height: ["3000 ⏎ clear"],
  dims: ["rooms ⏎ clear"],
  show: ["show ⏎ route"],
  title: ["title ⏎ hidden"],
  datum: ["datum ⏎ level", "level ⏎ 0"],
};

/** The tree without its places in the source. */
const tree = (body: string): { errors: string[]; text: string } => {
  const { plan: node, diagnostics } = parse(plan(body));
  return {
    errors: diagnostics.filter((d) => d.severity === "error").map((d) => d.message),
    text: JSON.stringify(node, (k, v) =>
      v instanceof Map
        ? [...v]
        : /^(line|span|start|end|col|bodyStart|bodyEnd|comments)$|Spans?$/.test(k)
          ? undefined
          : v,
    ),
  };
};

suite("a line break before each word of a statement", () => {
  it.each(STATEMENTS)("%s", (name, source) => {
    const whole = tree(source);
    expect(whole.errors).toEqual([]);
    const tokens = lex(source).tokens.filter((t) => t.type !== "eof");
    expect(tokens.length).toBeGreaterThan(1);
    for (const gap of ["\n", "\r\n  ", " # note\n\n"]) {
      const refused: string[] = [];
      for (let i = 1; i < tokens.length; i++) {
        const [a, b] = [tokens[i - 1]!, tokens[i]!];
        const broken = tree(source.slice(0, b.start) + gap + source.slice(b.start));
        // A break either keeps the tree or is an error: it never changes what is read in silence.
        if (broken.errors.length) refused.push(`${source.slice(a.start, a.end)} ⏎ ${source.slice(b.start, b.end)}`);
        else expect(broken.text, `${name}: before ${source.slice(b.start)}`).toBe(whole.text);
      }
      expect(refused).toEqual(ONE_LINE[name] ?? []);
    }
  });
});

suite("the clauses that may start a line (RM9.1111)", () => {
  const HOUSE = (gap: string): string =>
    plan(`  units mm
  room id=a at (0,0) size 6000x4000 label "A" uses living${gap}floor_offset${gap}-150
  room id=b right-of a size 4000x4000 uses bedroom floor boards${gap}150x2000${gap}along 45
  strip right at (0,4000) gap 0 height 3000 {
    room id=c size 3000 uses office floor boards${gap}150 x 2000${gap}floor_offset -150
  }
  walls from rooms exterior 200 partition 100
  furniture sofa_l at (500,500) size 2600x1600${gap}mirror${gap}rotate 90
  stair id=s dir up width 1000 {
    flight at (6000,500) size 2700x1000
    landing at (8700,500) size 1000x1000 winders 4${gap}turn${gap}right
  }`);

  it("draw, describe and lint as on one line, and print back to it", () => {
    const [one, broken] = [HOUSE(" "), HOUSE("\n    ")];
    const out = compile(one, { noCache: true });
    expect(out.errors).toEqual([]);
    expect(compile(broken, { noCache: true }).svg).toBe(out.svg);
    expect(describePlan(broken)).toEqual(describePlan(one));
    expect(lint(broken).map((d) => d.message)).toEqual(lint(one).map((d) => d.message));
    expect(format(broken)).toBe(format(one));
    expect(format(format(broken))).toBe(format(broken));
  });

  it("a name opens the boards' size on the next line only with an `x` or an operator after it", () => {
    const boards = (next: string, head = "let W = 150\n  ") =>
      plan(`  ${head}room id=a at (0,0) size 6000x4000 floor boards\n  ${next}`);
    for (const [size, same] of [
      ["W x 2000", "floor boards (W) x 2000"],
      ["W * 2 x 2000", "floor boards (W * 2) x 2000"],
      ["-W x 2000", "floor boards (-W) x 2000"],
    ])
      expect(format(boards(size!)), size).toContain(same);
    // Otherwise the line is the next statement, and `floor boards` the unknown word it always was.
    for (const next of ["W = 300", "c(1)", "column at (1000,1000) size 300x300", "label = 2"]) {
      const head = "let W = 150\n  let label = 1\n  component c(n) { column at (0,0) size 200x200 }\n  ";
      const { diagnostics } = compile(boards(next, head), { noCache: true });
      expect(
        diagnostics.filter((d) => d.severity === "error"),
        next,
      ).toEqual([]);
      expect(
        diagnostics.map((d) => d.code),
        next,
      ).toContain("W_UNKNOWN_MATERIAL");
    }
  });

  it("a contextual keyword on the next line is its statement, never the boards' size", () => {
    // None is a statement keyword (`let section = 1` parses), so the size has to leave each alone itself.
    for (const [next, kind] of [
      ["section x (0,2000) -> (6000,2000) look north", "section"],
      ["section 1 (0,2000) -> (6000,2000) look north", "section"],
      ["section id (0,2000) -> (6000,2000) look north", "section"],
      ["route ped (0,0) (1000,1000)", "route"],
      ["route id=x ped (0,0) (1000,1000)", "route"],
      ["roof_window at (1000,1000) width 900 length 900", "roof_window"],
      ["roof_window id=x at (1000,1000) width 900 length 900", "roof_window"],
      ["show route ped", undefined],
      ['sheet text { decimal "," }', undefined],
      ['datum level 0\n  level 0 "G" { }', "level"],
    ] as const) {
      const { plan: node, diagnostics } = parse(plan(`  room id=a at (0,0) size 6000x4000 floor boards\n  ${next}`));
      // A `level` beside a plan-level room is its own error, `E_LEVEL_MIX`: both are read.
      expect(
        diagnostics.map((d) => d.code),
        next,
      ).toEqual(kind === "level" ? ["E_LEVEL_MIX"] : []);
      expect(
        node!.body.map((s) => s.kind),
        next,
      ).toEqual(["room", ...(kind ? [kind] : [])]);
      expect(JSON.stringify(node!.body[0]), next).not.toContain('"boards":{');
    }
    const x = plan("  room id=a at (0,0) size 6000x4000 floor boards\n  section x (0,2000) -> (6000,2000) look north");
    const { errors, diagnostics } = compile(x, { noCache: true });
    expect(errors).toEqual([]);
    expect(diagnostics.map((d) => d.code)).toEqual(["W_UNKNOWN_MATERIAL"]);
  });

  it("a plugin's contextual `mirror` on the next line is its statement", () => {
    const plugin: ElementDef = {
      ...BUILTIN_DEFS.find((d) => d.kind === "column")!,
      kind: "mirror",
      keyword: "mirror",
      contextual: (ctx) => ctx.peek(1).value === "at",
      parse(ctx) {
        const kw = ctx.eatKeyword("mirror");
        ctx.eatKeyword("at");
        ctx.parsePoint();
        return { kind: "mirror", id: "", line: kw.line } as never;
      },
    };
    const src = plan("  furniture sofa at (0,0) size 2000x900\n  mirror at (5,5)");
    const { plan: node, diagnostics } = parse(src, createRegistry([plugin]));
    expect(diagnostics).toEqual([]);
    expect(node!.body.map((s) => s.kind)).toEqual(["furniture", "mirror"]);
  });

  it("another clause word before `=` or `(` on the next line is still the clause", () => {
    const sofa = "furniture sofa at (0,0) size 2000x900";
    expect(tree(`${sofa}\nrotate (90)`)).toEqual(tree(`${sofa} rotate (90)`));
    expect(tree(`let rotate = 1\n${sofa}\nrotate = 2`).errors).toHaveLength(1);
  });

  it("an assignment or a call of the clause's name on the next line stays that statement", () => {
    const room = "room id=a at (0,0) size 6000x4000 uses living";
    const sofa = "furniture sofa_l at (500,500) size 2600x1600";
    for (const [word, statement] of [
      ["floor_offset", room],
      ["mirror", sofa],
    ]) {
      const { plan: set } = parse(plan(`  let ${word} = 1\n  ${statement}\n  ${word} = 2`));
      expect(set!.body.map((s) => s.kind)).toEqual(["let", statement!.split(" ")[0], "assign"]);
      const { plan: call } = parse(plan(`  component ${word}(n) { ${sofa} }\n  ${statement}\n  ${word}(200)`));
      expect(call!.body.map((s) => s.kind)).toEqual([statement!.split(" ")[0], "instance"]);
    }
  });
});

suite("a clause that stays on the line says so where it does not", () => {
  const hints = (body: string) => parse(plan(body)).diagnostics[0]?.hints ?? [];
  const room = "room id=a at (0,0) size 6000x4000";

  it("`floor` and its pattern", () => {
    for (const word of ["tile", "stone", "boards"])
      for (const body of [
        `${room} floor\n  ${word} 150x2000`,
        `strip right at (0,0) gap 0 height 3000 { room size 3000 floor\n ${word} 150x2000 }`,
      ])
        expect(hints(body), body).toEqual([
          `\`floor\` and its pattern stand on one line: join the two lines, \`floor ${word}\``,
        ]);
    // A word that is no pattern, or the next statement, is not called one.
    for (const next of ["tile = 2", "tile(1)", "column at (0,0) size 1x1"])
      expect(hints(`${room} floor\n  ${next}`).join(), next).not.toContain("pattern");
  });

  it("every other clause, named with its statement, and joining the lines reads", () => {
    const rows: [line: string, word: string, rest: string][] = [
      ["door on w at 50% width 900", "lift", "standard"],
      ["door on w at 50% width 900", "on", "st.landing"],
      ["door on w at 50% width 900", "leaf", "826"],
      ["door on w at 50% width 900 leaf 826", "clear", "opening 765"],
      ["furniture sofa at (0,0) clear front 600 allow table", "within", "50"],
      ["outdoor deck at (0,0) size 900x900 steps down top risers 3 going 300", "drop", "450"],
      ["furniture sofa at (0,0) clear front 600", "allow", "table"],
      ["stair at (0,0) size 1000x3000 dir up", "rail", "left"],
      ["outdoor deck at (0,0) size 900x900", "steps", "down top risers 3 going 300"],
      ["roof_window at (0,0) width 900 length 900", "status", "new"],
      ["room right-of a clear 4000x3000", "faces", "left exterior"],
      ["scale 1:100", "hidden", ""],
      ["north up", "hidden", ""],
      ["height 3000", "clear", "2500"],
      ["dims auto rooms", "clear", ""],
    ];
    for (const [line, word, rest] of rows) {
      const lead = line.split(" ")[0];
      expect(hints(`${line}\n  ${word} ${rest}`).join(), line).toContain(
        `\`${word}\` belongs to the \`${lead}\` above it`,
      );
      expect(tree(`${line} ${word} ${rest}`).errors, line).toEqual([]);
    }
    // Where the joined lines would not read, nothing says to join them.
    for (const [line, rest] of [
      ["dims auto all", "clear"],
      ["dims auto rooms clear", "clear"],
      ["height 3000 clear 2500", "clear 2400"],
      ["north up hidden", "hidden"],
      ["furniture sofa at (0,0) size 1x1", "allow table"],
      ['furniture sofa at (0,0) clear front 600 label "x"', "allow table"],
      ["furniture sofa at (0,0) clear front 600", "within 50"],
      ["door on w at 50% width 900 on st.landing 1", "on st.landing 2"],
      ["outdoor deck at (0,0) size 900x900", "drop 450"],
      ["level 1 height 3000 { }", "clear 2500"],
    ]) {
      expect(tree(`${line} ${rest}`).errors.length, line).toBeGreaterThan(0);
      expect(hints(`${line}\n  ${rest}`).join(), line).not.toContain("join the two lines");
    }
    // A stair's block has closed: its railing goes before it, whether on the next line or this one.
    const flights = "{ flight at (0,0) size 900x3000 risers 9 }";
    for (const gap of ["\n", " "])
      expect(hints(`stair dir up width 900 ${flights}${gap}rail left`)).toEqual([
        "`rail` belongs to the `stair` above it: write it before the `{`, on the same line",
      ]);
    expect(hints(`stair dir up width 900 rail left ${flights}\nrail right`)).toEqual([]);
    expect(tree(`stair dir up width 900 rail left ${flights}`).errors).toEqual([]);
    // After another statement the word belongs to nothing above it.
    expect(hints("column at (0,0) size 1x1\n  lift standard")).toEqual([]);
  });
});
