/**
 * RM9.53 step 3: go to definition and rename for room and wall ids, through the resolver's
 * reference index (`src/lsp-ids.ts`). One case per reference form, per scope rule and per refusal.
 * The corpus law is `test/id-rename-law.test.ts`.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  compile,
  createRegistry,
  definition,
  describe as describePlan,
  hover,
  lint,
  registerElement,
  rename,
  renameOutcome,
  type ElementDef,
  type ParseCtx,
  type ResolveCtx,
} from "../src/index.js";
import { noteIdUse, type IdScope } from "../src/id-spans.js";
import { idSymbols, symbolsOf } from "../src/lsp-ids.js";

/** `source` with `edits` applied. */
function apply(source: string, edits: { span: { start: number; end: number }; newText: string }[]): string {
  let out = source;
  for (const e of [...edits].sort((a, b) => b.span.start - a.span.start))
    out = out.slice(0, e.span.start) + e.newText + out.slice(e.span.end);
  return out;
}

/** Rename the name at the first `needle` (its first character) and return the new text, or the refusal. */
function renamed(source: string, needle: string, to: string, registry?: ReturnType<typeof createRegistry>): string {
  const at = source.indexOf(needle);
  expect(at, `"${needle}" is in the source`).toBeGreaterThanOrEqual(0);
  const out = renameOutcome(source, at, to, registry);
  if (!out) return "NOT A NAME";
  return "edits" in out ? apply(source, out.edits) : `REFUSED: ${out.refused}`;
}

/** Why the rename at the first `needle` is refused; `""` when it is given. */
function reason(source: string, needle: string, to: string, registry?: ReturnType<typeof createRegistry>): string {
  const out = renameOutcome(source, source.indexOf(needle), to, registry);
  return !out ? "NOT A NAME" : "edits" in out ? "" : out.refused;
}

const errorsOf = (source: string): string[] =>
  compile(source, { noCache: true })
    .diagnostics.filter((d) => d.severity === "error")
    .map((d) => `${d.code} ${d.message}`);

/**
 * Every form that names a room (`A`, `B`, `C`) or a wall (`W`) by id, once. The label, the comment
 * and the fixture word `bed` hold the same letters and are never a reference.
 */
const forms = (A: string, B: string, C: string, W: string): string => `plan "a b c w" {
  units mm
  grid 100
  room id=${A} at (0,0) size 4000x3000 label "a hall, b and w"
  room id=${B} right-of ${A} align top gap 0 size 3000x3000 label "B"
  room id=${C} below ${A} align left gap 0 size 4000x2000 label "C"
  walls from rooms exterior 300 partition 100 { open between ${A} and ${C} width 1000 between ${A} and ${B} thickness 200 }
  wall id=${W} partition thickness 100 { (1000,0) (1000,1500) }
  door id=d1 between ${A} and ${B} at 900 from ${A}.top width 800 swing into ${B}
  window on ${A}.top at 2500 from ${A}.left width 900
  door at (1000,700) width 600 wall ${W} swing into ${A}
  opening on ${W} at 50% width 300
  furniture id=bed1 bed in ${A} anchor top-right size 1400x1900
  furniture sofa at (${A}.cx, ${A}.bottom - 900) size 1800x800 facing bed1 in ${A}
  furniture desk against wall ${W} offset 400 side left size 600x300 in ${A}
  furniture wardrobe against ${C}.bottom offset ${C}.cx - ${C}.left size 1200x600
  dim (${A}.left, ${A}.top - 600) -> (${A}.right, ${A}.top - 600)
  keep align ${A}.left ${C}.left
  keep min clear ${A} 1000
  # a comment about a, b, c and w
}`;
const FORMS = forms("a", "b", "c", "w");

describe("RM9.53: a room or wall id is renamed at its declaration and every reference", () => {
  it("the fixture compiles without an error", () => {
    expect(errorsOf(FORMS)).toEqual([]);
  });

  it("each id of the fixture: only its references change, never a label, a comment or another word", () => {
    expect(renamed(FORMS, "a at", "hall")).toBe(forms("hall", "b", "c", "w"));
    expect(renamed(FORMS, "b right-of", "bed")).toBe(forms("a", "bed", "c", "w"));
    expect(renamed(FORMS, "c below", "store")).toBe(forms("a", "b", "store", "w"));
    expect(renamed(FORMS, "w partition", "w_stub")).toBe(forms("a", "b", "c", "w_stub"));
  });

  it.each([
    ["\n", "", ""],
    ["\r\n", "let bay = 1500\r\n", " offset bay"],
    ["\n", "", " offset bay.cx"],
  ])("edits the edge token past a comment (%j, %j, %j)", (eol, binding, offset) => {
    const plan = (name: string) =>
      [
        'plan "P" {',
        `${binding}room id=${name} at (0,0) size 3000x3000`,
        "furniture chair against # bay",
        ` ${name}.top${offset.replace("bay.cx", `${name}.cx`)} size 400x400`,
        "}",
      ].join(eol);
    const src = plan("bay");
    const out = renamed(src, "bay.top", "pod");
    expect(out).toBe(plan("pod"));
    expect(renamed(src, "bay at", "pod")).toBe(out);
    expect(renameOutcome(src, src.indexOf("# bay") + 2, "pod")).toBeNull();
    expect(errorsOf(src)).toEqual([]);
    expect(errorsOf(out)).toEqual([]);
    const relation = offset ? " offset 1500" : "";
    expect(describePlan(src).furniture[0]).toMatchObject({ room: "bay", relation: `against bay.top${relation}` });
    expect(describePlan(out).furniture[0]).toMatchObject({ room: "pod", relation: `against pod.top${relation}` });
    expect(describePlan(out).rooms).toEqual([{ ...describePlan(src).rooms[0], id: "pod" }]);
  });

  it.each([
    [
      "bay",
      "bay.top",
      [
        "room id=bay at (0,0) size 3000x3000",
        "wall id=shell exterior thickness 200 around [bay]",
        "furniture desk against wall shell segment containing # bay",
        " bay.top offset 1500 side right size 1200x600",
      ],
    ],
    [
      "shell",
      "shell #",
      [
        "wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,3000) close }",
        "keep fixed shell # shell",
        " segment 0 at 0",
      ],
    ],
  ] as const)("ignores a comment repeating %s inside a segment reference", (name, ref, lines) => {
    const partial = ['plan "P" {', ...lines].join("\r\n");
    expect(reason(partial, ref, "pod")).toContain("the plan has an error");
    const src = `${partial}\r\n}`;
    const out = renamed(src, ref, "pod");
    expect(out).toBe(src.replaceAll(name, "pod").replace("# pod", `# ${name}`));
    expect(renamed(src, name, "pod")).toBe(out);
    expect(renameOutcome(src, src.indexOf("# ") + 2, "pod")).toBeNull();
    expect(errorsOf(src)).toEqual([]);
    expect(errorsOf(out)).toEqual([]);
    expect(JSON.stringify(describePlan(out))).toBe(JSON.stringify(describePlan(src)).replaceAll(name, "pod"));
  });

  it("the same rename from any reference, and back again, gives the same text", () => {
    const want = forms("hall", "b", "c", "w");
    const sym = idSymbols(FORMS).find((s) => s.name === "a")!;
    expect(sym.uses.length).toBe(20);
    for (const u of sym.uses) {
      const out = renameOutcome(FORMS, u.start, "hall");
      expect(out && "edits" in out ? apply(FORMS, out.edits) : out).toBe(want);
    }
    expect(renamed(want, "hall at", "a")).toBe(FORMS);
  });

  it("go to definition: every reference lands on the `id=<name>` name, and so does the name itself", () => {
    for (const s of idSymbols(FORMS)) {
      expect(FORMS.slice(s.decl.start, s.decl.end)).toBe(s.name);
      expect(FORMS.slice(s.decl.start - 3, s.decl.start)).toBe("id=");
      expect(definition(FORMS, s.decl.start)).toEqual(s.decl);
      for (const u of s.uses) {
        expect(FORMS.slice(u.start, u.end)).toBe(s.name);
        expect(definition(FORMS, u.start)).toEqual(s.decl);
        expect(definition(FORMS, u.end)).toEqual(s.decl);
      }
    }
    // The datum word, the label and the comment are not the id.
    expect(definition(FORMS, FORMS.indexOf("a.top") + 2)).toBeNull();
    expect(definition(FORMS, FORMS.indexOf("a hall"))).toBeNull();
    expect(definition(FORMS, FORMS.indexOf("about a,") + 6)).toBeNull();
  });

  it("the remaining forms: `dim radius|diameter`, `segment containing`, `facing`, a `wall` clause, a polygon's `between`, `around`, `except`", () => {
    const more = (R: string, K: string, W: string, S: string, P = "ell"): string => `plan "More" {
  units mm
  room id=${R} circle at (3000,3000) radius 2000 label "Drum"
  room id=${K} at (6000,0) size 3000x3000 label "Box"
  room id=spare at (20000,0) size 2000x3000 label "Spare"
  room id=${P} polygon (9000,0) (12000,0) (12000,3000) (10500,3000) (10500,1500) (9000,1500) label "Ell"
  wall id=${W} partition thickness 200 { (1000,3000) arc (5000,3000) radius 2000 }
  wall id=${S} exterior thickness 200 around [${K}]
  walls from rooms exterior 300 partition 100 { except ${R} ${K} ${P} }
  furniture desk against wall ${S} segment containing ${K}.top offset 1500 size 1200x600 in ${K}
  furniture chair at (9700,500) size 500x500 facing ${K} in ${P}
  door between ${K} and ${P} at center width 800
  window at (7500,0) width 900 wall ${S}
  opening at (7500,3000) width 900 wall ${S}
  roof overhang 300 wall ${S}
  dim radius ${W} segment 0
  dim diameter ${R}
}`;
    const src = more("drum", "box", "w_arc", "w_box");
    expect(errorsOf(src)).toEqual([]);
    expect(renamed(src, "drum circle", "rotunda")).toBe(more("rotunda", "box", "w_arc", "w_box"));
    expect(renamed(src, "box at", "cube")).toBe(more("drum", "cube", "w_arc", "w_box"));
    expect(renamed(src, "w_arc partition", "w_curve")).toBe(more("drum", "box", "w_curve", "w_box"));
    expect(renamed(src, "w_box exterior", "w_ring")).toBe(more("drum", "box", "w_arc", "w_ring"));
    expect(renamed(src, "ell polygon", "wing")).toBe(more("drum", "box", "w_arc", "w_box", "wing"));
  });
});

describe("RM9.53: an id is renamed in its own scope only", () => {
  const scopes = (MAIN: string, RING: string, HALL0: string, HALL1: string, NOOK: string): string => `plan "Scopes" {
  units mm
  component wing(w) {
    room id=${MAIN} at (0,0) size w x 3000 label "main"
    room id=side right-of ${MAIN} align top gap 0 size 2000x3000 label "Side"
    wall id=${RING} exterior thickness 200 around [${MAIN} side]
    door on ${RING} at 10% width 800 swing into ${MAIN}
  }
  component bay() {
    room id=${NOOK} at (20000,0) size 1000x1000 label "Nook"
  }
  level 0 "Ground" {
    room id=${HALL0} at (0,0) size 4000x3000 label "hall"
    place wing(3000) as west at (6000,0)
    place wing(4000) as east at (14000,0)
    furniture desk in west.${MAIN} centered size 1200x600
    furniture desk at (east.${MAIN}.cx, east.${MAIN}.cy) size 1200x600 in east.${MAIN}
    window on west.${RING} at 60% width 900
    bay()
    furniture chair in ${NOOK} centered size 400x400
    furniture sofa in ${HALL0} centered size 1800x800
  }
  level 1 "First" {
    room id=${HALL1} at (0,0) size 4000x3000 label "Upper hall"
    furniture bed in ${HALL1} centered size 1400x1900
  }
}`;
  const SRC = scopes("main", "ring", "hall", "hall", "nook");

  it("the fixture compiles without an error", () => {
    expect(errorsOf(SRC)).toEqual([]);
  });

  it("a level's `hall` leaves another level's `hall` alone, from the declaration or a reference", () => {
    expect(renamed(SRC, 'hall at (0,0) size 4000x3000 label "hall"', "lobby")).toBe(
      scopes("main", "ring", "lobby", "hall", "nook"),
    );
    expect(renamed(SRC, "hall centered size 1400", "landing")).toBe(scopes("main", "ring", "hall", "landing", "nook"));
    // The other storey may already hold the new name: it is another scope.
    const one = scopes("main", "ring", "lobby", "hall", "nook");
    expect(renamed(one, "lobby at", "hall")).toBe(SRC);
  });

  it("`main` in a component body rewrites `west.main` and `east.main` in the plan that places it", () => {
    const want = scopes("core", "ring", "hall", "hall", "nook");
    expect(renamed(SRC, "main at", "core")).toBe(want);
    expect(renamed(SRC, "main centered", "core")).toBe(want);
    expect(renamed(SRC, "main.cx", "core")).toBe(want);
    expect(renamed(SRC, "ring exterior", "shell")).toBe(scopes("main", "shell", "hall", "hall", "nook"));
    // On the instance's name, not the id: nothing here renames a `place`.
    expect(renameOutcome(SRC, SRC.indexOf("west.main"), "core")).toBeNull();
  });

  it("an id declared in an inline macro's body is renamed there and in the caller's id space", () => {
    expect(renamed(SRC, "nook at", "cove")).toBe(scopes("main", "ring", "hall", "hall", "cove"));
    expect(renamed(SRC, "nook centered", "cove")).toBe(scopes("main", "ring", "hall", "hall", "cove"));
    // The macro's ids live in the caller's space, so the caller's names are taken there.
    expect(renamed(SRC, "nook at", "hall")).toMatch(/^REFUSED: "hall" is already declared in the same scope/);
    // A component placed as an instance is its own space: the plan's `hall` is free in it.
    expect(renamed(SRC, "main at", "hall")).toBe(scopes("hall", "ring", "hall", "hall", "nook"));
  });
});

describe("RM9.53: a rename that cannot be proved is refused with its reason", () => {
  const BASE = `plan "R" {
  units mm
  room id=a at (0,0) size 4000x3000 label "A"
  room id=b right-of a align top gap 0 size 3000x3000 label "B"
  wall id=w exterior thickness 200 { (0,0) (7000,0) }
  wall id=p partition thickness 100 { (4000,0) (4000,3000) }
  door id=d1 on p at 50% width 800 swing into a
  furniture id=sofa1 sofa in a centered size 1800x800
}`;
  const refusal = (source: string, needle: string, to: string, registry?: ReturnType<typeof createRegistry>): string =>
    renamed(source, needle, to, registry).replace(/^REFUSED: /, "");

  it("the fixture compiles without an error and renames", () => {
    expect(errorsOf(BASE)).toEqual([]);
    expect(renamed(BASE, "a at", "hall")).toBe(BASE.replace(/\ba\b/g, "hall"));
  });

  it("every refusal leaves `rename()` with no edit", () => {
    expect(rename(BASE, BASE.indexOf("a at"), "b")).toBeNull();
    expect(rename(BASE, BASE.indexOf("a at"), "hall")?.length).toBe(4);
  });

  it("a name already declared in the same scope, by any kind of element", () => {
    expect(refusal(BASE, "a at", "b")).toBe('"b" is already declared in the same scope');
    expect(refusal(BASE, "a at", "w")).toBe('"w" is already declared in the same scope');
    expect(refusal(BASE, "a at", "d1")).toBe('"d1" is already declared in the same scope');
    expect(refusal(BASE, "w exterior", "sofa1")).toBe('"sofa1" is already declared in the same scope');
    // An id the compiler assigned is taken too.
    const auto = BASE.replace("door id=d1 on", "door on");
    expect(refusal(auto, "a at", "door_1")).toBe('"door_1" is already declared in the same scope');
  });

  it("its own name, and a name `id=` cannot declare", () => {
    expect(refusal(BASE, "a at", "a")).toBe('"a" is already its name');
    for (const bad of ["", "a b", "west.a", "2a", "a}", 'a"'])
      expect(refusal(BASE, "a at", bad)).toBe(`"${bad}" is not a name an \`id=\` can declare`);
  });

  it("a word the language reads another way where the id is written", () => {
    // A keep's target may not be the word `room`, so the plan that keeps `a` cannot name it that.
    expect(refusal(FORMS, "a at", "room")).toMatch(/^"room" cannot be used here: Expected a keep target/);
    // A word that reads as a name everywhere the id is written is a name: `id=size` is legal.
    expect(renamed(BASE, "a at", "size")).toBe(BASE.replace(/\ba\b/g, "size"));
    expect(errorsOf(BASE.replace(/\ba\b/g, "size"))).toEqual([]);
  });

  it("a plan with an error: a reference may not have resolved", () => {
    const broken = BASE.replace("swing into a", "swing into a\n  door on nowhere at 50% width 800");
    expect(refusal(broken, "a at", "hall")).toMatch(
      /^the plan has an error, so a reference to "a" may not have resolved: /,
    );
    // A missing definition: the reference names nothing, so there is nothing to rename from it.
    const missing = BASE.replace("swing into a", "swing into ghost");
    expect(renameOutcome(missing, missing.indexOf("ghost"), "hall")).toBeNull();
    expect(definition(missing, missing.indexOf("ghost"))).toBeNull();
    const parse = BASE.replace('label "B"', 'label "B" size');
    expect(refusal(parse, "a at", "hall")).toMatch(/^the plan has an error/);
  });

  it("a plan with an `import`, used or not", () => {
    const imp = BASE.replace("  units mm", '  units mm\n  import "lib.arch": wing');
    expect(refusal(imp, "a at", "hall")).toBe(
      "the plan has an `import`, which the editor does not read, so a reference may be out of sight",
    );
    // Go to definition still answers from what resolved.
    expect(definition(BASE, BASE.indexOf("into a") + 5)).toEqual(definition(BASE, BASE.indexOf("a at")));
  });

  it("a wall id that is, or would become, a wall category", () => {
    expect(refusal(BASE, "w exterior", "partition")).toBe(
      '"partition" is also a wall category here, and a reference may mean either',
    );
    const named = BASE.replace("wall id=w exterior", "wall id=exterior exterior");
    expect(refusal(named, "exterior exterior", "shell")).toBe(
      '"exterior" is also a wall category here, and a reference may mean either',
    );
    // A room is never named by a category, so it may take the word.
    expect(renamed(BASE, "a at", "partition")).toBe(BASE.replace(/\ba\b/g, "partition"));
  });

  it("the id of any other element: out of scope here", () => {
    expect(refusal(BASE, "d1 on", "front")).toBe(
      "only the id of a room, of a wall or of an opening that another is measured from can be renamed, and this is the id of a `door`",
    );
    expect(refusal(BASE, "sofa1 sofa", "couch")).toBe(
      "only the id of a room, of a wall or of an opening that another is measured from can be renamed, and this is the id of a `furniture`",
    );
  });

  it("a `stacked` keep names one id on several storeys: renaming one storey's is refused", () => {
    const stacked = `plan "S" {
  units mm
  keep stacked core on levels 0 1
  level 0 { room id=core at (0,0) size 3000x3000 label "Core" }
  level 1 { room id=core at (0,0) size 3000x3000 label "Core" }
}`;
    expect(errorsOf(stacked)).toEqual([]);
    expect(refusal(stacked, "core at", "shaft")).toBe(
      '"core" is named by the `keep stacked` on line 3, which reads that id on each of its storeys, so one storey\'s cannot be renamed alone',
    );
  });

  // ---- what no statement of the built-in language produces: a plugin, or the index fed by hand ----

  const mark = (over: Partial<ElementDef>): ReturnType<typeof createRegistry> =>
    createRegistry([
      registerElement({
        kind: "mark",
        keyword: "mark",
        parse(ctx: ParseCtx) {
          const kw = ctx.eatKeyword("mark");
          return { kind: "mark", id: "", name: ctx.eatIdent().value, line: kw.line } as never;
        },
        idPrefix: () => "mark",
        resolve: (node: { span?: unknown }, ctx: ResolveCtx) =>
          ({ kind: "mark", id: ctx.id, span: node.span }) as never,
        bounds: () => [],
        render: () => [],
        ...over,
      } as ElementDef),
    ]);
  const MARKED = BASE.replace("  furniture id=sofa1", "  mark a\n  furniture id=sofa1");

  it("the name written in a plugin statement whose references are unknown", () => {
    const opaque = mark({});
    expect(refusal(MARKED, "a at", "hall", opaque)).toBe(
      '"a" is written in text that is not read: a statement that does not parse, a setting a later one overrides, or a plugin statement whose references are unknown',
    );
    expect(refusal(MARKED, "b right-of", "a2", opaque)).not.toMatch(/plugin statement/);
    expect(renamed(MARKED.replace("mark a", "mark hall"), "b right-of", "hall", opaque)).toMatch(/plugin statement/);
  });

  it("an id a plugin statement declares it reads (`reads().ids`), as the old name or the new one", () => {
    const reading = mark({ reads: (node: { name: string }) => ({ exprs: [], ids: [node.name] }) } as never);
    expect(reason(MARKED, "a at", "hall", reading)).toBe(
      'the plugin statement `mark` reads the id "a", and where it writes it is not known',
    );
    expect(reason(MARKED, "b right-of", "a2", reading)).toBe("");
    expect(reason(MARKED.replace("mark a", "mark b"), "a at", "b2", reading)).toBe("");
    const two = MARKED.replace("mark a", "mark b");
    expect(reason(two, "b right-of", "bee", reading)).toMatch(/^the plugin statement `mark` reads the id "b"/);
  });

  it("a lookup with no position: the id it names is not renamed", () => {
    const spanless = mark({
      reads: () => ({ exprs: [] }),
      resolve: (node: { span?: unknown; name: string }, ctx: ResolveCtx) => {
        noteIdUse("room", node.name, undefined);
        return { kind: "mark", id: ctx.id, span: node.span } as never;
      },
    } as Partial<ElementDef>);
    expect(refusal(MARKED, "a at", "hall", spanless)).toBe('a reference to "a" has no position that can be edited');
    expect(renamed(MARKED, "b right-of", "bee", spanless)).toBe(MARKED.replace(/\bb\b/g, "bee"));
  });

  it("a rename that leaves no error but moves a diagnostic changes what the plan means", () => {
    const watching = mark({
      reads: () => ({ exprs: [] }),
      resolve: (node: { span?: unknown }, ctx: ResolveCtx) => {
        if (ctx.rooms.some((r) => r.id === "magic"))
          ctx.diag({ severity: "warning", code: "W_ROOM_OVERLAP", message: "magic", span: node.span as never });
        return { kind: "mark", id: ctx.id, span: node.span } as never;
      },
    } as Partial<ElementDef>);
    const src = MARKED.replace("mark a", "mark zz");
    expect(refusal(src, "a at", "magic", watching)).toBe(
      '"magic" would change what another reference in the plan means',
    );
    expect(renamed(src, "a at", "plain", watching)).toBe(src.replace(/\ba\b/g, "plain"));
  });

  it("the index refuses a use or a declaration in an imported file, and one reference of two declarations", () => {
    const text = "room id=a\nswing into a\nroom id=a";
    const first = { start: 8, end: 9 };
    const second = { start: 31, end: 32 };
    const use = { start: 21, end: 22 };
    const scope = (decl: IdScope["decls"] extends ReadonlyMap<string, infer D> ? D : never, uses: IdScope["uses"]) =>
      ({ decls: new Map([["a", decl]]), uses }) satisfies IdScope;
    const room = { kind: "room", local: "a" };
    const plain = symbolsOf(text, [scope({ ...room, span: first }, [{ kind: "room", ref: "a", span: use }])]);
    expect(plain.map((s) => [s.name, s.uses, s.blocked])).toEqual([["a", [use], undefined]]);
    const foreignUse = symbolsOf(text, [
      scope({ ...room, span: first }, [{ kind: "room", ref: "a", span: use, file: "lib.arch" }]),
    ]);
    expect(foreignUse[0]!.blocked).toBe('"a" is referenced from the imported file "lib.arch"');
    const foreignDecl = symbolsOf(text, [scope({ ...room, span: first, file: "lib.arch" }, [])]);
    expect(foreignDecl[0]!.blocked).toBe('"a" is declared in the imported file "lib.arch"');
    const two = symbolsOf(text, [
      scope({ ...room, span: first }, [{ kind: "room", ref: "a", span: use }]),
      scope({ ...room, span: second }, [{ kind: "room", ref: "a", span: use }]),
    ]);
    expect(two.map((s) => s.blocked)).toEqual([
      'one reference names "a" of two different declarations',
      'one reference names "a" of two different declarations',
    ]);
    // A lookup of another kind is not a use: `wall a` never names the room `a`.
    const wrongKind = symbolsOf(text, [scope({ ...room, span: first }, [{ kind: "wall", ref: "a", span: use }])]);
    expect(wrongKind[0]!.uses).toEqual([]);
    // A clause that writes the name twice is editable only where each place is itself a reference.
    const clause = "room id=a\non a.top from a.left";
    const whole = { start: 10, end: 30 };
    const twice = symbolsOf(clause, [scope({ ...room, span: first }, [{ kind: "room", ref: "a", span: whole }])]);
    expect(twice[0]!.blocked).toBe('a reference to "a" has no position that can be edited');
    const each = symbolsOf(clause, [
      scope({ ...room, span: first }, [
        { kind: "room", ref: "a", span: whole },
        { kind: "room", ref: "a", span: { start: 13, end: 18 } },
        { kind: "room", ref: "a", span: { start: 24, end: 30 } },
      ]),
    ]);
    expect(each[0]!.blocked).toBeUndefined();
    expect(each[0]!.uses).toEqual([
      { start: 13, end: 14 },
      { start: 24, end: 25 },
    ]);
  });
});

describe("RM9.53: a name written where the plan does not run is never passed over", () => {
  const NOT_RUN = /^"\w+" is written on line \d+, in a statement the plan does not run as it stands/;
  const NOT_EVALUATED = /^"\w+" is written on line \d+, in an expression that was not evaluated/;
  const plan = (body: string): string =>
    `plan "D" {\n  units mm\n  let show = false\n  room id=a at (0,0) size 4000x3000 label "A"\n  room id=b at (4000,0) size 3000x3000 label "B"\n${body}\n}`;

  it.each([
    ["an `if` not taken", "  if show { furniture sofa in a centered size 1800x800 }"],
    [
      "the `else` of an `if` that is taken",
      "  if !show { let k = 1 } else { furniture sofa in a centered size 1800x800 }",
    ],
    ["a `for` of no turns", "  for i in 0..0 { furniture sofa in a centered size 1800x800 }"],
    ["a dotted name in it", "  if show { furniture sofa at (a.left + 500, 500) size 1800x800 }"],
    [
      "a component nobody places",
      "  component spare() {\n    furniture sofa at (a.left + 500, 500) size 1800x800\n  }",
    ],
  ])("the old name in %s", (_what, body) => {
    const src = plan(body);
    expect(errorsOf(src)).toEqual([]);
    expect(reason(src, "a at", "hall")).toMatch(NOT_RUN);
    expect(rename(src, src.indexOf("a at"), "hall")).toBeNull();
    // The room the statement does not name is renamed, and the text not run is left as written.
    expect(renamed(src, "b at", "bee")).toBe(src.replace("id=b", "id=bee"));
  });

  it("the new name declared only in a statement that is not run", () => {
    const src = plan('  if show { room id=hall at (9000,0) size 1000x1000 label "H" }');
    expect(errorsOf(src)).toEqual([]);
    expect(reason(src, "a at", "hall")).toMatch(NOT_RUN);
    expect(reason(src, "a at", "lobby")).toBe("");
  });

  it("the id of a statement that is not run: refused on the declaration, never a silent null", () => {
    const src = plan(
      '  component wing() {\n    room id=main at (0,0) size 3000x3000 label "M"\n  }\n  if show { room id=c at (9000,0) size 1000x1000 label "C" }',
    );
    expect(errorsOf(src)).toEqual([]);
    for (const needle of ["main at", "c at"]) {
      expect(reason(src, needle, "core")).toBe(
        "this statement is not run as the plan stands (an `if` not taken, a loop of no turns, or a component never placed), so its references cannot be found",
      );
      // Its own definition all the same.
      const at = src.indexOf(needle);
      expect(definition(src, at)?.start).toBe(at);
    }
    // And a name such a statement declares is not free for another room to take.
    expect(reason(src, "a at", "main")).toMatch(NOT_RUN);
  });

  it.each([
    ["the arm of an `if` expression that was not taken", "  let t = if show { a.left } else { 0 }"],
    ["the right of an `||` that stopped at its left", "  let t = !show || a.left > 0"],
    ["the right of an `&&` that stopped at its left", "  let t = show && a.left > 0"],
  ])("the old name in %s", (_what, body) => {
    const src = plan(body);
    expect(errorsOf(src)).toEqual([]);
    expect(reason(src, "a at", "hall")).toMatch(NOT_EVALUATED);
    expect(renamed(src, "b at", "bee")).toBe(src.replace("id=b", "id=bee"));
  });

  it("the same expressions, evaluated, are renamed", () => {
    const src = plan(
      "  furniture sofa at (if !show { a.left + 500 } else { 0 }, 500) size 1800x800\n  furniture bed at (500, if show || a.top >= 0 { 1500 } else { 0 }) size 900x900\n  furniture desk at (if !show && a.right > 0 { 2500 } else { 0 }, 500) size 900x600",
    );
    expect(errorsOf(src)).toEqual([]);
    expect(renamed(src, "a at", "hall")).toBe(
      src
        .replace("id=a", "id=hall")
        .replace("a.left", "hall.left")
        .replace("a.top", "hall.top")
        .replace("a.right", "hall.right"),
    );
  });

  it("row-houses with one house fewer: `r_living` stands in a gable `if` no house takes", () => {
    const src = readFileSync("examples/showcase/row-houses.arch", "utf8").replace("let HOUSES = 5", "let HOUSES = 4");
    expect(src).toContain("let HOUSES = 4");
    expect(errorsOf(src)).toEqual([]);
    expect(reason(src, "r_living polygon", "lounge")).toMatch(
      /^"r_living" is written on line 65, in a statement the plan does not run/,
    );
  });
});

describe("RM9.53: a room of a `strip` is a room like any other", () => {
  const src = `plan "S" {
  units mm
  let w = 4000
  strip right at (0,0) gap 0 height 3000 {
    room id=w size w label "W"
    room id=k size 2000 label "K"
  }
  furniture sofa at (w.left + 500, 500) size 1800x800 in w
}`;

  it("the fixture compiles without an error", () => {
    expect(errorsOf(src)).toEqual([]);
  });

  it("go to definition from a reference, and on the `id=` name itself", () => {
    const decl = src.indexOf("id=w") + 3;
    for (const at of [decl, src.indexOf("w.left"), src.indexOf("in w") + 3])
      expect(definition(src, at)).toEqual({ start: decl, end: decl + 1 });
  });

  it("renamed with its references; the `let` of the same name is another name", () => {
    const want = src.replace("id=w", "id=den").replace("w.left", "den.left").replace("in w", "in den");
    expect(renamed(src, "w size", "den")).toBe(want);
    expect(renamed(src, "w.left", "den")).toBe(want);
    expect(renamed(src, "w = 4000", "width")).toBe(src.replace("let w", "let width").replace("size w ", "size width "));
    expect(reason(src, "w size", "k")).toBe('"k" is already declared in the same scope');
  });

  it("hover on the `id=` name does not show the `let` of that name", () => {
    expect(hover(src, src.indexOf("id=w") + 3)).toBeNull();
    expect(hover(src, src.indexOf("w = 4000"))?.contents).toContain("let w");
  });

  it("attached.arch: `r_living` of its strip, from the declaration", () => {
    const text = readFileSync("examples/attached.arch", "utf8");
    const at = text.indexOf("id=r_living") + 3;
    expect(definition(text, at)).toEqual({ start: at, end: at + "r_living".length });
    const out = renameOutcome(text, at, "lounge");
    expect(out && "edits" in out && out.edits.length).toBe(text.split(/\br_living\b/).length - 1);
  });
});

describe("RM9.53: a room with no `label` is read by its id", () => {
  const why = (old: string, to: string): string =>
    `this room has no \`label\`, so its id is read for what the room is, and "${to}" reads differently from "${old}"; give the room a \`label\` first`;
  const two = (first: string): string =>
    `plan "U" {\n  units mm\n  ${first}\n  room id=k at (4000,0) size 3000x3000 label "Kitchen"\n}`;
  /** Every diagnostic code of compile and lint, sorted: what a rename must not move. */
  const codes = (src: string): string[] =>
    [...compile(src, { noCache: true }).diagnostics, ...lint(src)].map((d) => d.code ?? "").sort();
  /** The text with `old`'s `id=` rewritten by hand, as the rename would have. */
  const forced = (src: string, old: string, to: string): string => src.replace(`id=${old}`, `id=${to}`);

  it.each([
    ["its use (`roomUses`)", "room id=den at (0,0) size 4000x3000", "den", "kitchen"],
    ["its use, to none", "room id=den at (0,0) size 4000x3000", "den", "zq1"],
    ["a dwelling or not (`nonResidentialWord`)", "room id=cafe at (0,0) size 4000x3000", "cafe", "zone"],
    ["the same with `uses` written", "room id=cafe at (0,0) size 4000x3000 uses storage", "cafe", "zone"],
    ["and the other way", "room id=zone at (0,0) size 4000x3000", "zone", "cafe"],
    [
      "a circulation target (`matchesLivingDining`)",
      "room id=dining at (0,0) size 4000x3000 uses storage",
      "dining",
      "r1",
    ],
    ["the alias its use was read from", "room id=wc at (0,0) size 4000x3000", "wc", "powder"],
    ["open air (`namesOpenAir`)", "room id=deck at (0,0) size 4000x3000 uses storage", "deck", "r1"],
    ["daylight", "room id=light_well at (0,0) size 4000x3000", "light_well", "r1"],
  ])("refused when the new id changes %s", (_what, first, old, to) => {
    const src = two(first);
    expect(errorsOf(src)).toEqual([]);
    expect(reason(src, `${old} at`, to)).toBe(why(old, to));
    expect(rename(src, src.indexOf(`${old} at`), to)).toBeNull();
  });

  it("what the refusal prevents: the rename by hand moves a warning", () => {
    const src = two("room id=cafe at (0,0) size 4000x3000");
    expect(codes(src)).not.toContain("W_HABITABLE_NO_WINDOW");
    expect(codes(forced(src, "cafe", "zone"))).toContain("W_HABITABLE_NO_WINDOW");
    const wc = two("room id=wc at (0,0) size 4000x3000");
    expect(codes(wc)).not.toContain("W_ALIAS_MATCH");
    expect(codes(forced(wc, "wc", "powder"))).toContain("W_ALIAS_MATCH");
  });

  it.each(["", ' label ""'])("checks the full placed id in both directions with suffix %j", (suffix) => {
    const src = `plan "P" {
component c() { room id=kitchen at (0,0) size 3000x3000${suffix} }
place c() as west at (0,0)
}`;
    const changed = forced(src, "kitchen", "x_kitchen");
    expect(errorsOf(src)).toEqual([]);
    expect(errorsOf(changed)).toEqual([]);
    expect(describePlan(src).rooms[0]).toMatchObject({ id: "west.kitchen", uses: [] });
    expect(describePlan(changed).rooms[0]).toMatchObject({ id: "west.x_kitchen", uses: ["kitchen"] });
    const before = codes(src);
    expect(codes(changed).filter((c) => !before.includes(c))).toEqual(["W_HABITABLE_NO_WINDOW", "W_ROOM_NO_FIXTURE"]);
    expect(reason(src, "kitchen", "x_kitchen")).toContain('"west.x_kitchen" reads differently from "west.kitchen"');
    expect(reason(changed, "x_kitchen", "kitchen")).toContain('"west.kitchen" reads differently from "west.x_kitchen"');

    // Both full names read alike even though the local names alone differ.
    const out = renamed(src, "kitchen", "zq");
    expect(out).toBe(forced(src, "kitchen", "zq"));
    expect(errorsOf(out)).toEqual([]);
    expect(describePlan(out).rooms).toEqual([{ ...describePlan(src).rooms[0], id: "west.zq" }]);
  });

  it("checks a second placement on another storey and accepts a real label there", () => {
    const src = `plan "P" {
component c(n) { room id=kitchen at (0,0) size 3000x3000 label "{n}" }
level 0 { place c("茶室") as east at (9000,0) rotate 90 }
level 1 { place c("") as west at (0,0) mirror x }
}`;
    const rooms = (text: string) => describePlan(text).levels!.flatMap((l) => l.rooms);
    expect(errorsOf(src)).toEqual([]);
    expect(rooms(src).map((r) => [r.id, r.label, r.uses])).toEqual([
      ["east.kitchen", "茶室", []],
      ["west.kitchen", "", []],
    ]);
    expect(reason(src, "kitchen", "x_kitchen")).toContain('"west.x_kitchen" reads differently');
    const labelled = src.replace('c("")', 'c("Kitchen")');
    const out = renamed(labelled, "kitchen", "x_kitchen");
    expect(out).toBe(forced(labelled, "kitchen", "x_kitchen"));
    expect(errorsOf(labelled)).toEqual([]);
    expect(errorsOf(out)).toEqual([]);
    expect(rooms(out)).toEqual(rooms(labelled).map((r) => ({ ...r, id: r.id.replace(".kitchen", ".x_kitchen") })));
    expect(codes(out)).toEqual(codes(labelled));
  });

  it("checks the authored room when a replacement resolver returns no span", () => {
    const base = createRegistry().byKind.get("room")!;
    const plugin: ElementDef = {
      ...base,
      resolve(node, ctx) {
        const { span: _span, ...room } = base.resolve(node, ctx);
        return room;
      },
      reads: () => ({ exprs: [] }),
    };
    const registry = createRegistry([plugin]);
    const partial = 'plan "P" {\r\nroom id=bay at (0,0) size 3000x3000';
    expect(reason(partial, "bay", "kitchen", registry)).toContain("the plan has an error");
    expect(reason(`${partial} }`, "bay", "kitchen", registry)).toBe(why("bay", "kitchen"));
    expect(reason(`${partial} label "" }`, "bay", "kitchen", registry)).toContain("empty `label`");
    const src = `${partial} label "茶室" }`;
    const out = renamed(src, "bay", "kitchen", registry);
    expect(out).toBe(forced(src, "bay", "kitchen"));
    const opts = { plugins: [plugin] };
    expect(compile(src, opts).errors).toEqual([]);
    expect(compile(out, opts).errors).toEqual([]);
    expect(describePlan(out, opts).rooms).toEqual([{ ...describePlan(src, opts).rooms[0], id: "kitchen" }]);
  });

  it("an id that reads the same is renamed, and a labelled room's id is free", () => {
    const src = two("room id=r1 at (0,0) size 4000x3000");
    expect(renamed(src, "r1 at", "zq1")).toBe(forced(src, "r1", "zq1"));
    expect(codes(forced(src, "r1", "zq1"))).toEqual(codes(src));
    expect(renamed(src, "k at", "cafe")).toBe(forced(src, "k", "cafe"));
    expect(codes(forced(src, "k", "cafe"))).toEqual(codes(src));
  });
});

describe("RM9.53: the reasons name what is in the way", () => {
  it("a component placed on two storeys, its `if` taken on one: the other storey's id is not renamed past it", () => {
    const src = `plan "L" {
  units mm
  component part(g) {
    room id=m at (5000,0) size 2000x2000 label "M"
    if g { furniture sofa in hall centered size 1800x800 }
  }
  level 0 {
    room id=hall at (0,0) size 4000x3000 label "Hall"
    part(true)
  }
  level 1 {
    room id=hall at (0,0) size 4000x3000 label "Hall"
    part(false)
  }
}`;
    expect(errorsOf(src)).toEqual([]);
    const notRun = /^"hall" is written on line 5, in a statement the plan does not run as it stands/;
    // Level 1 runs the component and not its `if`: `in hall` there would name level 1's room.
    expect(reason(src, "hall at", "lobby")).toMatch(notRun);
    const upper = renameOutcome(src, src.lastIndexOf("hall at"), "lobby");
    expect(upper && "refused" in upper && upper.refused).toMatch(notRun);
    // The component's own room is run on both, and renamed.
    expect(renamed(src, "m at", "mm")).toBe(src.replace("id=m", "id=mm"));
    // Taken on both storeys, the one `in hall` names each storey's room: still not one's to rename.
    const both = src.replace("part(false)", "part(true)");
    expect(reason(both, "hall at", "lobby")).toBe('one reference names "hall" of two different declarations');
  });

  it("a setting written twice: the name in the one that is overridden is text that is not read", () => {
    const src = `plan "T" {\n  units mm\n  title { project "{hall}" project "b" }\n  room id=hall at (0,0) size 4000x3000 label "H"\n}`;
    expect(errorsOf(src)).toEqual([]);
    expect(reason(src, "hall at", "lobby")).toBe(
      '"hall" is written in text that is not read: a statement that does not parse, a setting a later one overrides, or a plugin statement whose references are unknown',
    );
  });

  it("the cursor in a string's `{…}` on a word that names an id: said, not passed over", () => {
    const src = `plan "B" {\n  units mm\n  let n = 2\n  room id=hall at (0,0) size 4000x3000 label "H {n}"\n  room id=b at (4000,0) size 3000x3000 label "{hall.left}"\n}`;
    expect(reason(src, "hall.left", "lobby")).toBe(
      '"hall" inside a string\'s `{…}` is not followed to the element it names; rename the id at its `id=` or at a reference outside a string',
    );
    // A binding there is renamed as before.
    expect(renamed(src, "n}", "count")).toBe(src.replace("let n", "let count").replace("{n}", "{count}"));
  });
});

describe("RM9.53: names that are not ids keep their rename", () => {
  it("a `let` and a room of one name are two names", () => {
    const src = `plan "L" {
  units mm
  let w = 4000
  room id=w at (0,0) size w x 3000 label "W"
  furniture sofa at (w.left + 500, 500) size 1800x800 in w
}`;
    expect(errorsOf(src)).toEqual([]);
    // On the `let`: the binding and its use in `size w x`, not the room.
    expect(renamed(src, "w = 4000", "width")).toBe(
      src.replace("let w", "let width").replace("size w x", "size width x"),
    );
    // On the room: its declaration, the datum and `in w`, not the `let`.
    expect(renamed(src, "w at", "den")).toBe(
      src.replace("id=w", "id=den").replace("w.left", "den.left").replace("in w", "in den"),
    );
  });
});
