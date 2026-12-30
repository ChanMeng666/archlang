import { CompletionContext, insertCompletionText } from "@codemirror/autocomplete";
import { EditorState, type TransactionSpec } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import * as core from "archlang";
import { COMPASS_DIRECTIONS, COMPLETION_KINDS, compile, completion, ROOM_EDGES } from "archlang";
import { describe, expect, it } from "vitest";
import { TextEdit } from "vscode-languageserver-protocol";
import { TextDocument } from "vscode-languageserver-textdocument";
import { createHandlers } from "../../editors/vscode/src/handlers.js";
import { archCompletion, archCompletionSource, KIND_TO_CM, ROOM_SIDES } from "../src/arch-completion.js";

const DOC = `plan "X" {\n  units mm\n  let width = 4000\n  room at (0,0) size 4000x3000 label "R"\n  ro\n}`;
const AFTER_RO = DOC.indexOf("\n  ro\n") + 5; // caret just past the "ro" prefix

/**
 * The smallest honest CompletionContext double.
 *
 * The stub has a single caret. The selection tests use CodeMirror's real state and insertion.
 * `matchBefore` reproduces CodeMirror's contract: match `re` against the current
 * line's text ending AT `pos`, and return `{from,to,text}` or null.
 */
function stubContext(opts: {
  doc?: string;
  pos?: number;
  explicit?: boolean;
  /** Make `state.doc.toString()` throw, to exercise the advisory catch. */
  docThrows?: boolean;
}): CompletionContext {
  const doc = opts.doc ?? DOC;
  const pos = opts.pos ?? AFTER_RO;
  return {
    pos,
    explicit: opts.explicit ?? false,
    state: {
      selection: { main: { empty: true } },
      doc: {
        toString: () => {
          if (opts.docThrows) throw new Error("doc unavailable");
          return doc;
        },
      },
    },
    matchBefore(re: RegExp) {
      const lineStart = doc.lastIndexOf("\n", pos - 1) + 1;
      const before = doc.slice(lineStart, pos);
      const m = before.match(new RegExp(`(?:${re.source})$`));
      return m ? { from: pos - m[0].length, to: pos, text: m[0] } : null;
    },
  } as unknown as CompletionContext;
}

describe("arch-completion KIND_TO_CM", () => {
  it("maps every completion kind the core can emit", () => {
    for (const kind of COMPLETION_KINDS) {
      expect(typeof KIND_TO_CM[kind]).toBe("string");
    }
  });

  it("has no stale keys the core no longer emits", () => {
    for (const key of Object.keys(KIND_TO_CM)) {
      expect(COMPLETION_KINDS).toContain(key);
    }
  });
});

describe("archCompletionSource", () => {
  it("replaces the whole zone clause word and keeps an existing colour", () => {
    for (const tail of ["", ' "#ABC123"']) {
      const doc = `plan "P" { zone west "西" fill${tail} { outdoor lawn at (0,0) size 1000x1000 } }`;
      const pos = doc.indexOf(" fill") + 3;
      const result = archCompletionSource(stubContext({ doc, pos }))!;
      const item = result.options.find((o) => o.label === "fill")!;
      expect(item.info).toContain("outdoor");
      const fixed = doc.slice(0, result.from) + item.apply + doc.slice(result.to ?? pos);
      expect(fixed).toContain(`"西" fill${tail || ' "#b9d9fa"'} {`);
      expect(compile(fixed).diagnostics).toEqual([]);
    }
  });

  it("offers the core's in-scope items at the cursor", () => {
    const result = archCompletionSource(stubContext({}))!;
    expect(result).not.toBeNull();
    expect(result.options.length).toBe(completion(DOC, AFTER_RO).length);
    expect(result.options.map((o) => o.label)).toContain("room");
  });

  it("anchors `from` at the START of the word being typed, not the caret", () => {
    // Otherwise accepting a completion would append to the prefix ("roroom").
    const result = archCompletionSource(stubContext({}))!;
    expect(result.from).toBe(AFTER_RO - 2); // the "ro" already typed
    expect(DOC.slice(result.from, AFTER_RO)).toBe("ro");
  });

  it("completes the subtrahend without replacing the left operand or offering later lets", () => {
    const doc = `plan "家" {
      let width = 4000
      let inset = 100
      let usable = width-ins
      let later = 500
      room at (0,0) size usable x 3000 label ""
    }`;
    const pos = doc.indexOf("ins\n") + 3;
    const result = archCompletionSource(stubContext({ doc, pos }))!;
    expect(doc.slice(result.from, pos)).toBe("ins");
    expect((result.validFor as RegExp).test("width-ins")).toBe(false);
    const labels = result.options.map((o) => o.label);
    expect(labels).toContain("inset");
    expect(labels).not.toContain("usable");
    expect(labels).not.toContain("later");
    const accepted = doc.slice(0, result.from) + "inset" + doc.slice(result.to ?? pos);
    expect(accepted).toContain("let usable = width-inset");
    expect(compile(accepted).diagnostics).toEqual([]);
  });

  it("replaces just the right operand inside a label expression", () => {
    const doc = `plan "家" {
      let width = 4000
      let inset = 150
      room at (0,0) size width x 3000 label "净宽 {width-ins}"
      let later = 200
    }`;
    const pos = doc.indexOf("ins}") + 3;
    const result = archCompletionSource(stubContext({ doc, pos }))!;
    expect(doc.slice(result.from, pos)).toBe("ins");
    const labels = result.options.map((o) => o.label);
    expect(labels).toContain("inset");
    expect(labels).not.toContain("later");
    const accepted = doc.slice(0, result.from) + "inset" + doc.slice(result.to ?? pos);
    expect(compile(accepted).diagnostics).toEqual([]);
  });

  it.each([
    ["w-", ""],
    ["-wi", "wi"],
    ["w-i-wi", "wi"],
    ["w-right-of", "right-of"],
    ["right-ofx", "ofx"],
    ["top-left", "top-left"],
    ["w-s1.l", "s1.l"],
  ])("uses the lexer's final token for %s", (typed, prefix) => {
    const doc = `plan "T" { let value = ${typed} }`;
    const pos = doc.indexOf(typed, doc.indexOf("=")) + typed.length;
    const result = archCompletionSource(stubContext({ doc, pos, explicit: true }))!;
    expect(doc.slice(result.from, pos)).toBe(prefix);
  });

  it("includes hyphenated identifiers in the matched word", () => {
    // `right-of`, `left-of`, `drawn_by` — an ArchLang identifier is not \w+.
    const doc = `plan "X" {\n  room right-of\n}`;
    const pos = doc.indexOf("right-of") + "right-of".length;
    const result = archCompletionSource(stubContext({ doc, pos }))!;
    expect(doc.slice(result.from, pos)).toBe("right-of");
  });

  it.each(["on s1.l", "on s1.", "on s1"])("replaces a dotted name whole: `%s` (RM9.561)", (typed) => {
    // The core offers `s1.landing`; replacing only what follows the dot wrote `s1.s1.landing`.
    const stair = "stair id=s1 at (0,0) size 1000x3000 dir up\n  landing at (0,0) size 1000x1000";
    const doc = `plan "X" {\n  ${stair}\n  door id=d at (0,0) width 900 ${typed}\n}`;
    const pos = doc.indexOf(typed) + typed.length;
    const result = archCompletionSource(stubContext({ doc, pos }))!;
    expect(doc.slice(result.from, pos)).toBe(typed.slice(3));
    expect(result.options.map((o) => o.label)).toEqual(["s1.landing"]);
    for (const text of ["s1", "s1.", "s1.lan"]) expect((result.validFor as RegExp).test(text)).toBe(true);
  });

  it.each(["s1.l|anding", "s1|.landing", "s1.landing|", "s1.|"])(
    "replaces what follows the caret too: `%s`",
    (typed) => {
      const stair = "stair id=s1 at (0,0) size 1000x3000 dir up\n  landing at (0,0) size 1000x1000";
      const text = `plan "X" {\n  ${stair}\n  door id=d at (0,0) width 900 on ${typed}\n}`;
      const doc = text.replaceAll("|", "");
      const state = EditorState.create({ doc, selection: { anchor: text.indexOf("|") } });
      expect(accept(state, "s1.landing", false)).toBe(doc.replace(typed.replaceAll("|", ""), "s1.landing"));
    },
  );

  it.each([
    ['plan "A" {\n  ro|om id=a at (0,0) size 3000x2000\n}', "room"],
    ['plan "X" {\n  let width = 3000\n  room at (0,0) size wi|dth x 3000\n}', "width"],
    ['plan "家" { let gap = 50 room at (0,0) size 3000-ga|p x 2000 label "" }', "gap"],
  ])("replaces the whole word at the caret in %s", (text, word) => {
    const doc = text.replaceAll("|", "");
    const pos = text.indexOf("|");
    const result = archCompletionSource(stubContext({ doc, pos, explicit: true }))!;
    const item = result.options.find((o) => o.label === word)!;
    expect(result.from).toBe(doc.lastIndexOf(word, pos));
    expect(result.to).toBe(result.from + word.length);
    const accepted = doc.slice(0, result.from) + (item.apply ?? item.label) + doc.slice(result.to ?? pos);
    expect(accepted).toBe(doc);
    expect(compile(accepted).diagnostics).toEqual([]);
  });

  // CodeMirror requests completions at selection.from, even for a backwards selection.
  function accept(state: EditorState, label: string, explicit = true) {
    const pos = state.selection.main.from;
    const result = archCompletionSource(new CompletionContext(state, pos, explicit))!;
    const item = result.options.find((o) => o.label === label)!;
    const to = result.to ?? pos;
    if (typeof item.apply === "function") {
      const view = {
        state,
        dispatch(spec: TransactionSpec) {
          this.state = this.state.update(spec).state;
        },
      };
      item.apply(view as EditorView, item, result.from, to);
      return view.state.doc.toString();
    }
    return state.update(insertCompletionText(state, item.apply ?? item.label, result.from, to)).state.doc.toString();
  }

  // Only tests can cross the workspace boundary. Run the same edits through
  // both adapters and compare each completed document with the intended text.
  const handlers = createHandlers(core);
  function expectBoth(state: EditorState, label: string, expected: string) {
    expect(accept(state, label)).toBe(expected);
    const doc = TextDocument.create("file:///edges.arch", "arch", 1, state.doc.toString());
    const pos = doc.positionAt(state.selection.main.from);
    const edit = handlers.completion(doc, pos).find((item) => item.label === label)?.textEdit;
    if (!TextEdit.is(edit)) throw new Error(`Expected a VS Code text edit for ${label}`);
    expect(TextDocument.applyEdits(doc, [edit])).toBe(expected);
  }

  it.each([
    ["furniture chair against # west\n  # on\n  ", "size 400x400"],
    ["door on ", "at center width 800"],
  ])("keeps the room edge across the dot after %s", (lead, tail) => {
    const doc = `plan "家" {
      room id=bay at (0,0) size 3000x3000 label "#1"
      wall id=n exterior thickness 200 { (0,0) (3000,0) }
      ${lead}bax.top ${tail}
    }`;
    const start = doc.indexOf("bax.top");
    for (const delta of [0, 2, 3, 4, 5, 7]) {
      const pos = start + delta;
      const state = EditorState.create({ doc, selection: { anchor: pos } });
      const result = archCompletionSource(new CompletionContext(state, pos, true))!;
      const fixed = doc.replace("bax.top", "bay.top");
      expectBoth(state, "bay", fixed);
      expect(compile(fixed).diagnostics).toEqual([]);
      expect(doc.slice(result.from, result.to)).toBe(delta <= 3 ? "bax" : "bax.top");
      expect(result.validFor).toBeUndefined();
      if (lead === "door on ") {
        const wall = doc.replace("bax.top", "n");
        expectBoth(state, "n", wall);
        expect(compile(wall).diagnostics).toEqual([]);
      }
    }
  });

  it.each(["furniture bed against bay.top", "door on bay.top", "furniture bed against bay."])(
    "leaves Enter alone after the dot in %s",
    (line) => {
      const doc = `plan "P" { room id=bay at (0,0) size 3000x3000 ${line}
}`;
      const pos = doc.indexOf("\n");
      expect(archCompletionSource(stubContext({ doc, pos, explicit: false }))).toBeNull();
      expect(archCompletionSource(stubContext({ doc, pos, explicit: true }))?.options.map((o) => o.label)).toContain(
        "bay",
      );
    },
  );

  it("derives exactly the core room edges from the outer axis alignments", () => {
    // The axes are listed vertically first, the core edges horizontally first.
    expect([...ROOM_SIDES].sort()).toEqual([...ROOM_EDGES].sort());
  });

  it("keeps only real sides of an upper-storey room", () => {
    const plan = (ref: string) => `plan "P" {
      level 0 { room id=bay at (0,0) size 2000x2000 }
      level 1 {
        room id=bay at (0,0) size 3000x3000
        furniture chair against ${ref} size 400x400
      }
    }`;
    const start = plan("bax").indexOf("bax");
    const state = (ref: string) => EditorState.create({ doc: plan(ref), selection: { anchor: start + 2 } });
    for (const side of [...ROOM_EDGES, ...COMPASS_DIRECTIONS]) {
      const fixed = plan(`bay.${side}`);
      expectBoth(state(`bax.${side}`), "bay", fixed);
      expect(compile(fixed).errors).toEqual([]);
    }
    for (const stale of ["topper", "cx", "center", "middle", "landing", "x".repeat(60_000)]) {
      expectBoth(state(`bax.${stale}`), "bay", plan("bay"));
    }
  });

  it("filters an open list through a dot without treating a range as one word", () => {
    const result = archCompletionSource(stubContext({ explicit: true }))!;
    const pattern = result.validFor as RegExp;
    expect(pattern.test("ba.")).toBe(true);
    expect(pattern.test("ba.top")).toBe(true);
    expect(pattern.test("ba..top")).toBe(false);
  });

  it("replaces a dotted expression inside a label without keeping the edge", () => {
    const doc = 'plan "P" { let n = 1 room id=bay at (0,0) size 3000x3000 label "房 {n-bay.top}" }';
    const start = doc.indexOf("bay.top");
    for (const delta of [2, 3, 4, 7]) {
      const state = EditorState.create({ doc, selection: { anchor: start + delta } });
      const fixed = doc.replace("bay.top", "n");
      expectBoth(state, "n", fixed);
      expect(compile(fixed).errors).toEqual([]);
    }
  });

  it("replaces an unfinished dotted name after the dot inside a label", () => {
    const doc = 'plan "P" { let n = 1 room id=bay at (0,0) size 3000x3000 label "房 {bay.}" }';
    const pos = doc.indexOf(".}") + 1;
    const state = EditorState.create({ doc, selection: { anchor: pos } });
    const fixed = doc.replace("{bay.}", "{n}");
    expectBoth(state, "n", fixed);
    expect(compile(fixed).diagnostics).toEqual([]);
    expect(archCompletionSource(new CompletionContext(state, pos, false))).toBeNull();
  });

  it("inserts after a range without consuming its lower bound", () => {
    const doc = 'plan "P" { let n = 1 for i in n.. { room at (0,0) size 3000x3000 } }';
    const state = EditorState.create({ doc, selection: { anchor: doc.indexOf("..") + 2 } });
    const fixed = accept(state, "n");
    expect(fixed).toBe(doc.replace("n..", "n..n"));
    expect(compile(fixed).errors).toEqual([]);
  });

  it("drops an edge in a room-only slot even when the comment ends in on", () => {
    const doc = `plan "P" {
      room id=a at (0,0) size 3000x3000
      room id=b right-of a size 3000x3000
      walls from rooms exterior 200 partition 100
      door between a and # on
        b.top at center width 900
    }`;
    const state = EditorState.create({ doc, selection: { anchor: doc.indexOf("b.top") } });
    const fixed = doc.replace("b.top", "b");
    expectBoth(state, "b", fixed);
    expect(compile(fixed).errors).toEqual([]);
  });

  it.each([
    ['plan "A" {\n  |room id=a at (0,0) size 3000x2000\n}', "let"],
    ['plan "A" { let width = 3000 room at (0,0) size |width x 3000 }', "round"],
    ['plan "A" { let width = 3000 room at (0,0) size 3000x2000 label "{|width}" }', "round"],
  ])("inserts before an untouched word in %s", (text, label) => {
    const state = EditorState.create({ doc: text.replaceAll("|", ""), selection: { anchor: text.indexOf("|") } });
    expect(accept(state, label)).toBe(text.replaceAll("|", label));
  });

  it.each([
    [
      'plan "A" { stair id=s1 at (0,0) size 1000x3000 dir up landing at (0,0) size 1000x1000 door id=d at (0,0) width 900 on |s1.landing }',
      "s1.landing",
    ],
    ['plan "A" { zone west "西" |fill "#ABC123" { outdoor lawn at (0,0) size 1000x1000 } }', "fill"],
  ])("keeps whole-token completion at the start of %s", (text, label) => {
    const doc = text.replaceAll("|", "");
    const state = EditorState.create({ doc, selection: { anchor: text.indexOf("|") } });
    expect(accept(state, label)).toBe(doc);
  });

  it.each([0, 2])("replaces the full selection starting %i characters into width", (offset) => {
    const doc = 'plan "A" { let width = 3000 let wide = 4000 room at (0,0) size width x 3000 }';
    const start = doc.indexOf("width x 3000");
    const end = start + "width x 3000".length;
    const selection = offset ? { anchor: end, head: start + offset } : { anchor: start, head: end };
    const state = EditorState.create({ doc, selection });
    expect(accept(state, "wide")).toBe(doc.replace("width x 3000", "wide"));
  });

  it("a range's end is a word of its own (`0..wi`)", () => {
    const doc = `plan "X" {\n  let width = 3\n  for i in 0..wi\n  for j in a..wi\n}`;
    for (const at of [doc.indexOf("0..wi") + 5, doc.indexOf("a..wi") + 5]) {
      const result = archCompletionSource(stubContext({ doc, pos: at }))!;
      expect(doc.slice(result.from, at)).toBe("wi");
    }
  });

  it("no popup in a comment or a label's own words (RM9.561)", () => {
    const doc = `plan "X" {\n  # ro\n  room at (0,0) size 4000x3000 label "ro {ro}"\n}`;
    expect(archCompletionSource(stubContext({ doc, pos: doc.indexOf("# ro") + 4, explicit: true }))).toBeNull();
    expect(archCompletionSource(stubContext({ doc, pos: doc.indexOf('"ro') + 3, explicit: true }))).toBeNull();
    const inside = archCompletionSource(stubContext({ doc, pos: doc.indexOf("{ro") + 3 }))!;
    expect(inside.options.map((o) => o.label)).toContain("round");
  });

  it("returns null with no word under an unprompted cursor", () => {
    // Caret sits after a space: nothing typed, no explicit request → no popup.
    const doc = `plan "X" {\n  units mm\n  \n}`;
    const pos = doc.indexOf("\n  \n") + 3;
    expect(archCompletionSource(stubContext({ doc, pos, explicit: false }))).toBeNull();
  });

  it("DOES offer items with no word when the user asked explicitly (Ctrl-Space)", () => {
    const doc = `plan "X" {\n  units mm\n  \n}`;
    const pos = doc.indexOf("\n  \n") + 3;
    const result = archCompletionSource(stubContext({ doc, pos, explicit: true }))!;
    expect(result).not.toBeNull();
    expect(result.from).toBe(pos); // no word to replace — insert at the caret
    expect(result.options.length).toBeGreaterThan(0);
  });

  it("returns null instead of throwing when the core blows up — completion is advisory", () => {
    expect(archCompletionSource(stubContext({ docThrows: true }))).toBeNull();
  });

  it("maps every core kind through KIND_TO_CM (never a raw core kind)", () => {
    const result = archCompletionSource(stubContext({}))!;
    const cmTypes = new Set(Object.values(KIND_TO_CM));
    for (const o of result.options) expect(cmTypes.has(o.type as string)).toBe(true);
  });

  it("carries the core's detail/doc through to the popup", () => {
    const items = completion(DOC, AFTER_RO);
    const withDoc = items.find((i) => i.doc);
    const result = archCompletionSource(stubContext({}))!;
    const mapped = result.options.find((o) => o.label === withDoc!.label)!;
    expect(mapped.info).toBe(withDoc!.doc);
    expect(mapped.detail).toBe(withDoc!.detail);
  });

  it("keeps the popup open while a hyphenated word is being typed (validFor)", () => {
    const { validFor } = archCompletionSource(stubContext({}))!;
    expect((validFor as RegExp).test("right-of")).toBe(true);
    expect((validFor as RegExp).test("")).toBe(true);
    expect((validFor as RegExp).test("has space")).toBe(false);
  });

  it("offers a user-declared `let` variable, not just keywords", () => {
    const result = archCompletionSource(stubContext({}))!;
    expect(result.options.map((o) => o.label)).toContain("width");
  });
});

describe("archCompletion", () => {
  it("builds a CodeMirror extension", () => {
    const ext = archCompletion();
    expect(ext).toBeDefined();
    // `autocompletion()` returns an extension (array/facet value) — assert it is
    // something CodeMirror can consume rather than poking at its internals.
    expect(typeof ext === "object" || typeof ext === "function").toBe(true);
  });
});
