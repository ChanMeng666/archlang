/**
 * RM9.869: a message says `a` or `an` by the word it stands before, read from the plan: a wall's or
 * a piece's category, an element's kind, a label, a size. One helper chooses (`src/article.ts`), each
 * sentence is reproduced from a plan where one reaches it, and a scan of the sources refuses a
 * message that types the article itself before a word nobody has shown to start with a consonant.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe as suite, expect, it } from "vitest";
import { an } from "../src/article.js";
import { compile, impact, lint, planFromJson, renameOutcome, taste } from "../src/index.js";

import { pluginShapeMessage } from "../src/plugin-shape-check.js";

/** Every message and hint of a plan, from compile and lint. */
function said(body: string): string {
  const source = `plan "P" {\n${body}\n}`;
  return [...compile(source).diagnostics, ...lint(source)].flatMap((d) => [d.message, ...(d.hints ?? [])]).join("\n");
}

const SHELL = `room id=r at (0,0) size 6000x4000 label "Room"
wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
`;

suite("the article goes by the sound of the word", () => {
  const AN =
    "exterior interior armchair island office_chair umbrella upright opening escalator ottoman 8 80 800 8000 8.5 11 18 18.5 11000 18000 11000.5 uninsulated unintended uneven hour hourglass L-shaped l_sofa S onerous";
  const A =
    "partition room bed urinal utility_sink unit used european one one-seater one_seater unit uniform U-shaped u_sofa U WC SOFA Hängesessel 1 110 180 1100 1800 110000 1100.5 900 沙发".split(
      " ",
    );
  it("takes `an` before a vowel sound and `a` before any other", () => {
    for (const w of AN.split(" ")) expect(an(w)).toBe(`an ${w}`);
    for (const w of A) expect(an(w)).toBe(`a ${w}`);
  });
  it("opens a sentence, and reads past a quote or a backtick", () => {
    expect([an("island", "A"), an("bed", "A"), an("`opening`"), an('"ofice_chair"'), an("`door`"), an("")]).toEqual([
      "An island",
      "A bed",
      "an `opening`",
      'an "ofice_chair"',
      "a `door`",
      "a ",
    ]);
  });
});

suite("the messages", () => {
  const cases: [name: string, body: string, message: string][] = [
    [
      "a wall that is not exterior, on a room's edge",
      `room id=r at (0,0) size 4000x3000
wall interior thickness 100 { (0,0) (4000,0) }
window on r.top at center width 900`,
      'the wall there is wall "interior_1", an interior: the edge',
    ],
    [
      "an opening in a demolished wall",
      `wall id=w exterior thickness 100 status demolish { (0,0) (4000,0) }
opening at (1000,0) width 900 wall w`,
      "An opening stands in the exterior wall at y 0",
    ],
    [
      "a clear span of an opening",
      `${SHELL}opening id=o at (3000,0) width 900 wall w\nkeep min clear o 900`,
      "An opening has no clear span",
    ],
    [
      "an edge of an opening",
      `${SHELL}opening id=o at (3000,0) width 900 wall w\nkeep align o.left r.left`,
      "An opening has no left edge to measure",
    ],
    [
      "the hint of that refusal",
      `${SHELL}opening id=o at (3000,0) width 900 wall w\nkeep align o.left r.left`,
      "`o.left` in `align o.left r.left` names an opening",
    ],
    [
      "the width of an escalator",
      `${SHELL}escalator id=e at (100,100) size 1000x3800 dir up\nkeep equal width e r`,
      "An escalator has no width `keep equal` compares",
    ],
    [
      "a piece that faces an escalator",
      `${SHELL}escalator id=e at (100,100) size 1000x3500 dir up
furniture id=s sofa at (3000,1000) size 2000x900 facing e`,
      'faces "e", which is an escalator, not a piece',
    ],
    [
      "a piece with no front",
      `${SHELL}furniture ottoman at (1000,1000) size 500x500 facing r`,
      "An ottoman has no front",
    ],
    [
      "a misspelt kind",
      `${SHELL}furniture id=c ofice_chair at (2000,2000) size 600x600`,
      'Furniture "c" is an "ofice_chair", which is not',
    ],
    ["an arc's chord of 18 m", "wall exterior thickness 100 { (0,0) arc (18000,0) radius 1000 }", "an 18000 mm chord"],
    [
      "a wall of the author's own category",
      `room id=r at (0,0) size 4000x3000
wall uninsulated thickness 100 { (0,0) (4000,0) }
window on r.top at center width 900`,
      "an uninsulated: the edge",
    ],
    [
      "a retaining wall drawn around a room",
      `${SHELL}wall partition thickness 200 retaining left around r`,
      "`retaining` cannot mark an `around` wall",
    ],
    ["a roof's eaves out of range", `${SHELL}roof overhang 400 eaves 200000`, "has an `eaves` of 200000 mm"],
    ["an arc's chord", "wall exterior thickness 100 { (0,0) arc (8000,0) radius 1000 }", "spanning an 8000 mm chord"],
    [
      "an area as a coordinate",
      `let w = 2000mm\n${SHELL}opening at (w*w/1000mm*2mm,0) width 900`,
      "a coordinate of an `opening` reads it",
    ],
    [
      "a tall unit at a window",
      `${SHELL}window at (3000,0) width 800 wall w sill 900
furniture wardrobe at (2600,100) size 800x600`,
      "in front of 800 mm of an 800 mm window",
    ],
    [
      "a hob at a window",
      `${SHELL}window at (3000,0) width 800 wall w sill 900
furniture hob at (3000,100) size 600x600`,
      "under 400 mm of an 800 mm window",
    ],
    [
      "a bed's head at a window",
      `${SHELL}window at (3000,0) width 800 wall w sill 400
furniture bed at (2200,100) size 1600x2000`,
      "800 mm of an 800 mm window",
    ],
    [
      "a pier between two windows",
      `${SHELL}window at (1000,0) width 900 wall w\nwindow at (1918,0) width 900 wall w`,
      "leaving an 18 mm pier",
    ],
  ];
  it.each(cases)("%s", (_, body, message) => {
    expect(said(body)).toContain(message);
  });

  it("a subject named by a label takes the article its sound asks for", () => {
    const at = (label: string) => `room id=r at (0,0) size 6000x4000
${SHELL.split("\n")[1]}
window at (3000,0) width 1200 sill 900 wall w
furniture wardrobe at (2600,100) size 800x600 label "${label}"`;
    expect(said(at("Utility press"))).toContain("A Utility press stands in front");
    expect(said(at("One-door robe"))).toContain("A One-door robe stands in front");
    expect(said(at("Oak robe"))).toContain("An Oak robe stands in front");
    expect(said(at("衣柜"))).toContain("A 衣柜 stands in front");
    expect(said(at(""))).toContain("A wardrobe stands in front");
  });

  it("taste names a piece by its category", () => {
    const r6 = (kind: string, uses: string) =>
      taste(`plan "P" {
room id=k at (0,0) size 4000x4000 uses ${uses}
room id=b at (4000,0) size 4000x4000 uses bedroom
furniture bed at (4100,2000) size 1500x2000
furniture ${kind} at (${uses === "kitchen" ? 4100 : 100},100) size 600x600
}`).criteria.find((c) => c.id === "R6")!.message;
    expect(r6("oven", "kitchen")).toContain("An oven stands in");
    expect(r6("urinal", "kitchen")).toContain("A urinal stands in");
  });

  it("Plan JSON names a door's clause", () => {
    const doc = {
      plan: "p",
      rooms: [],
      furniture: [],
      walls: [
        {
          points: [
            { x: 0, y: 0 },
            { x: 4000, y: 0 },
          ],
        },
      ],
      openings: [{ kind: "door", door_kind: "hinged", x: 2000, y: 0, width: 900, open: 0.5 }],
    };
    const all = planFromJson(doc).diagnostics.map((d) => d.message);
    expect(all.join("\n")).toContain("has an `open` clause");
  });

  it("a lock, a plugin's shape and a rename name an opening", () => {
    const plan = `plan "P" {\n${SHELL}opening at (3000,0) width 900 wall w\n}`;
    const { refused } = impact(plan, plan, { lock: ["opening_1"] }).lock!;
    expect(refused[0]!.message).toContain("names an opening whose id was assigned");
    expect(pluginShapeMessage("opening", [{ field: "at", wants: "a point" }] as never)).toContain(
      "to an `opening` without",
    );
    const named = plan.replace("opening at", "opening id=gap at");
    expect(renameOutcome(named, named.indexOf("gap"), "way")).toEqual({
      refused: expect.stringContaining("this is the id of an `opening`"),
    });
  });
});

// The report's plan: 400 mm between the bed and the exterior wall, 600 mm short of its clear side.
// The hint offers two edits, so each goes back into the plan, turned and mirrored too.
suite("W_FURN_CLEAR_SIDES beside an exterior wall", () => {
  const ring = "(0,0) (6000,0) (6000,4200) (0,4200)";
  const back = "(0,4200) (6000,4200) (6000,0) (0,0)";
  const room = (x: number, clear: number, points: string) => `room id=guest at (0,0) size 6000x4200 label "Guest"
wall id=w exterior thickness 200 { ${points} close }
furniture id=b bed at (${x},1100) size 1500x2000 clear sides ${clear}`;
  const turns = ["", "rotate 90", "rotate 180", "rotate 270", "mirror x", "mirror y"];
  const plans = (x: number, clear: number): string[] =>
    [ring, back].flatMap((points) => [
      room(x, clear, points),
      ...turns.map((t) => `component c() {\n${room(x, clear, points)}\n}\nplace c() as p at (20000,20000) ${t}`),
    ]);
  const short = (body: string) =>
    lint(`plan "P" {\n${body}\n}`).filter((d) => d.code === "W_FURN_CLEAR_SIDES" || d.severity === "error");

  it("says `an exterior wall`, and either edit of its hint settles it, in every frame", () => {
    for (const body of plans(4000, 1000)) {
      const found = short(body);
      expect(found.map((d) => d.message)).toEqual([
        "The bed in Guest needs 1000 mm clear at each side, but an exterior wall leaves 400 mm (600 mm short).",
      ]);
      expect(found[0]!.hints![0]).toMatch(/^Move wall "(p\.)?w" or "(p\.)?b" 600 mm apart, or lower `clear sides`/);
    }
    for (const body of [...plans(3400, 1000), ...plans(4000, 400)]) expect(short(body)).toEqual([]);
    // One millimetre less than either edit still warns.
    for (const body of [...plans(3401, 1000), ...plans(4000, 401)]) expect(short(body)).toHaveLength(1);
  });
});

/**
 * The words left after a typed `a`, each from a closed set no member of which starts with a vowel
 * sound. A new row needs that shown; otherwise call {@link an}.
 */
const CLOSED: Record<string, string> = {
  "src/backends/svg-drawing.ts": "fmt(e.r)|fmt(prim.r)", // SVG path data
  "src/export/pdf.ts": "e.r|prim.r", // SVG path data
  "src/cli/io.ts": "format", // pdf, png, dxf
  "src/elements/door.ts": "named", // DOOR_KINDS
  "src/fix-producers.ts": 'node.doorKind ?? "hinged"|kind', // DOOR_KINDS, WINDOW_KINDS
  "src/elements/window.ts": "n.windowKind", // WINDOW_KINDS
  "src/lint/rules/doors.ts": "leafless.kind", // DOOR_KINDS
  "src/elements/outdoor.ts": "n.surface", // OUTDOOR_KINDS
  "src/elements/outdoor-steps.ts": "n.surface", // OUTDOOR_KINDS
  "src/elements/stair.ts": "pieces[i]!.kind", // flight, landing
  "src/expr.ts": "expected|typeName(base)", // number, boolean; every type but an array
  "src/ir/expand.ts": 'it.t === "num" ? "number" : it.t', // every type but an array
  "src/furnish.ts": "useNoun(l.use)", // the uses with a defining piece
  "src/lint/rules/room-contents.ts": "useNoun(m.use)|useNoun(washUse!)|useNoun(u)", // the same
  "src/lint/rules/per-room.ts": "noun(r)", // bathroom, WC, kitchen
  "src/lint/rules/privacy.ts": 'kinds.join(" or ")|noun', // bedroom, bathroom, WC
  "src/lint/rules/doorway.ts": "mm(DOORWAY_WIDTH_MM)|need", // 1200
  "src/lint.ts": "name", // door, window, cased opening
  "src/lint/ruleset-values.ts": "t", // typeof, with object and undefined answered before
  "src/parser.ts": "field", // the fields of a site block
  "src/room-datums.ts": "why", // polygon, circle
  "src/wall-relation.ts": "why", // polygon, circle
};

/** Every expression a template or a `+` puts right after a typed `a` or `an`. */
function typed(file: string, text: string): string[] {
  const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false);
  const ends = (s: string) => /(?:^|[^A-Za-z0-9'])an? ["'`(]?$/i.test(s);
  const out: string[] = [];
  // A choice between literals answers for itself.
  const literal = (e: ts.Expression): boolean =>
    ts.isConditionalExpression(e)
      ? literal(e.whenTrue) && literal(e.whenFalse)
      : ts.isStringLiteralLike(e) && an(e.text).startsWith("a ");
  const see = (e: ts.Expression) => {
    if (!literal(e)) out.push(text.slice(e.pos, e.end).trim());
  };
  const last = (e: ts.Expression): string =>
    ts.isStringLiteralLike(e)
      ? e.text
      : ts.isTemplateExpression(e)
        ? e.templateSpans.at(-1)!.literal.text
        : ts.isBinaryExpression(e)
          ? last(e.right)
          : "";
  const visit = (n: ts.Node): void => {
    if (ts.isTemplateExpression(n)) {
      let before = n.head.text;
      for (const s of n.templateSpans) {
        if (ends(before)) see(s.expression);
        before = s.literal.text;
      }
    } else if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.PlusToken && ends(last(n.left)))
      if (!ts.isStringLiteralLike(n.right)) see(n.right);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return out;
}

suite("no message types the article before an open word", () => {
  it("the scan sees a template, a quote, a concatenation and a choice", () => {
    expect(typed("x.ts", "f(`a ${x} b`, `An \\`${y}\\``, 'is a ' + z, `is ${q} a ${w}`)")).toEqual([
      "x",
      "y",
      "z",
      "w",
    ]);
    expect(typed("x.ts", 'f(`a ${c ? "door" : "opening"}`, `a ${c ? "door" : "window"}`, `data ${x}`)')).toEqual([
      'c ? "door" : "opening"',
    ]);
  });

  it("in the core's sources", () => {
    const files = (readdirSync("src", { recursive: true }) as string[])
      .map((f) => join("src", f).replaceAll("\\", "/"))
      .filter((f) => f.endsWith(".ts"));
    expect(files.length).toBeGreaterThan(500);
    const found: Record<string, string[]> = {};
    for (const f of files) {
      const text = readFileSync(f, "utf8");
      // Only a file that could match is parsed.
      if (!/\ban? ["'`\\(]*(?:\$\{|["'`]\s*\+)/i.test(text)) continue;
      const hits = [...new Set(typed(f, text))];
      if (hits.length) found[f] = hits;
    }
    const rows = (r: Record<string, string[]>) => Object.entries(r).flatMap(([f, es]) => es.map((e) => `${f}: ${e}`));
    const allowed = Object.fromEntries(Object.entries(CLOSED).map(([f, es]) => [f, es.split("|")]));
    expect(rows(found).sort()).toEqual(rows(allowed).sort());
  });
});
