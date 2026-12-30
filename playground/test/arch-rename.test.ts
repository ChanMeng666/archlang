import { EditorState } from "@codemirror/state";
import { compile, rename } from "archlang";
import { expect, it } from "vitest";

// Apply the core's spans to the same LF-normalized document that supplies the caret.
function renamed(source: string, at: string, newName: string) {
  const doc = EditorState.create({ doc: source }).doc;
  const text = doc.toString();
  const state = EditorState.create({ doc, selection: { anchor: text.indexOf(at) } });
  const edits = rename(text, state.selection.main.head, newName);
  if (!edits) return null;
  const changes = edits.map(({ span, newText }) => ({ from: span.start, to: span.end, insert: newText }));
  return state.update({ changes }).state.doc.toString();
}

it("renames a component read only on the calling storey and refuses a partial rename", () => {
  const source = `plan "家" {
  component unit() { room at (0,0) size span x 3000 label "" }
  level 0 { let span = 2000 room at (0,0) size span x 3000 }
  level 1 { let span = 4000 place unit() as a at (0,0) place unit() as b at (6000,0) rotate 90 }
}`;
  const expected = source.replace("size span", "size upstairs").replace("span = 4000", "upstairs = 4000");
  expect(compile(source).errors).toEqual([]);
  expect(renamed(source.replaceAll("\n", "\r\n"), "span x", "upstairs")).toBe(expected);
  expect(renamed(source, "span = 4000", "upstairs")).toBe(expected);
  expect(compile(expected).errors).toEqual([]);
  const unfinished = source.replace("span x 3000 }", "span x 3000 unit( }");
  expect(renamed(unfinished, "span x", "upstairs")).toBeNull();
});

it("renames the room id in a resolved label expression, leaving the datum and literal text intact", () => {
  const source = `plan "家" {
  room id=bay at (0,0) size 3000x3000 label "客厅"
  furniture chair against bay.top size 400x400 label "bay {bay.right}"
}`;
  const expected = source.replace("id=bay", "id=den").replace("bay.top", "den.top").replace("{bay.", "{den.");
  expect(compile(source).errors).toEqual([]);
  expect(renamed(source, "bay.right", "den")).toBe(expected);
  expect(renamed(source, "right", "den")).toBeNull();
  expect(compile(expected).errors).toEqual([]);
});
