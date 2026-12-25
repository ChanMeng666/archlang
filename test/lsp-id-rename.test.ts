/**
 * RM9.53 step 3: go to definition and rename for room and wall ids, through the resolver's
 * reference index (`src/lsp-ids.ts`). One case per reference form, per scope rule and per refusal.
 * The corpus law is `test/id-rename-law.test.ts`.
 */

import { describe, expect, it } from "vitest";
import {
  compile,
  createRegistry,
  definition,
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
      "only a room's or a wall's id can be renamed, and this is the id of a `door`",
    );
    expect(refusal(BASE, "sofa1 sofa", "couch")).toBe(
      "only a room's or a wall's id can be renamed, and this is the id of a `furniture`",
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
    expect(refusal(stacked, "core at", "shaft")).toMatch(/^"shaft" (cannot be used here|would change)/);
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
      '"a" or "hall" is written in a plugin statement whose references are unknown',
    );
    expect(refusal(MARKED, "b right-of", "a2", opaque)).not.toMatch(/plugin statement/);
    expect(renamed(MARKED.replace("mark a", "mark hall"), "b right-of", "hall", opaque)).toMatch(/plugin statement/);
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
