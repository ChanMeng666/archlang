/** @vitest-environment jsdom */
import { completionStatus, currentCompletions } from "@codemirror/autocomplete";
import { defaultKeymap } from "@codemirror/commands";
import { EditorView, keymap } from "@codemirror/view";
import { expect, it, onTestFinished, vi } from "vitest";
import { archCompletion } from "../src/arch-completion.js";

const plan = (text: string) => `plan "P" {
room id=bay at (0,0) size 3000x3000
room id=bed1 at (4000,0) size 3000x3000
wall id=n exterior thickness 200 { (0,0) (3000,0) }
${text}
}`;

function editorAt(line: string) {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  // jsdom has no text range geometry. Only advance the completion timers, leaving layout pending.
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  const from = plan(line).indexOf("|");
  const view = new EditorView({
    parent: document.body,
    doc: plan(line.replaceAll("|", "")),
    selection: { anchor: from },
    extensions: [keymap.of(defaultKeymap), archCompletion()],
  });
  onTestFinished(() => {
    view.destroy();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });
  view.focus();
  return view;
}

function type(view: EditorView, text: string) {
  for (const insert of text) {
    const from = view.state.selection.main.head;
    view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length }, userEvent: "input.type" });
  }
}

function enter(view: EditorView) {
  view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
}

it.each([
  ["furniture bed against bed1.lef|", "t", [], "furniture bed against bed1.left\n"],
  ["door on bay.to|", "p", [], "door on bay.top\n"],
  ["door on b|.top", "a", ["bay"], "door on bay.top"],
  ["door on b|x.top", "a", ["bay"], "door on bay.top"],
  ["door on |x.top", "n", ["n"], "door on n"],
] as const)("handles Enter after typing in %s", async (line, insert, labels, expected) => {
  const view = editorAt(line);
  type(view, insert);
  expect(completionStatus(view.state)).toBe("pending");
  // Let the automatic query finish and pass CodeMirror's interaction delay.
  await vi.advanceTimersByTimeAsync(300);
  const visible = currentCompletions(view.state).map((item) => item.label);
  enter(view);
  expect(view.state.doc.toString()).toBe(plan(expected));
  expect(visible).toEqual(labels);
});

it.each([
  ["furniture bed against |", "bed1.left", "furniture bed against bed1.left"],
  ["furniture bed against bed1.le|", "ft", "furniture bed against bed1.left"],
  ["door on |", "bay.top", "door on bay.top"],
  ["door on bay.to|", "p", "door on bay.top"],
])("leaves Enter free after Ctrl+Space at %s and typing %s", async (line, text, expected) => {
  const view = editorAt(line);
  view.contentDOM.dispatchEvent(
    new KeyboardEvent("keydown", { key: " ", code: "Space", ctrlKey: true, bubbles: true, cancelable: true }),
  );
  await vi.advanceTimersByTimeAsync(300);
  expect(completionStatus(view.state)).toBe("active");
  type(view, text);
  await vi.advanceTimersByTimeAsync(300);
  const status = completionStatus(view.state);
  enter(view);
  expect(view.state.doc.toString(), line).toBe(plan(expected + "\n"));
  expect(status).toBeNull();
});
