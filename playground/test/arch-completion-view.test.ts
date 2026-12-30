/** @vitest-environment jsdom */
import { completionStatus, currentCompletions } from "@codemirror/autocomplete";
import { defaultKeymap } from "@codemirror/commands";
import { EditorView, keymap } from "@codemirror/view";
import { afterEach, expect, it, vi } from "vitest";
import { archCompletion } from "../src/arch-completion.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each([
  ["furniture bed against bed1.lef|", "t", [], "furniture bed against bed1.left\n"],
  ["door on bay.to|", "p", [], "door on bay.top\n"],
  ["door on b|.top", "a", ["bay"], "door on bay.top"],
  ["door on b|x.top", "a", ["bay"], "door on bay.top"],
  ["door on |x.top", "n", ["n"], "door on n"],
] as const)("handles Enter after typing in %s", async (line, insert, labels, expected) => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  // jsdom has no text range geometry. Only advance the completion timers, leaving layout pending.
  vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
  const plan = (text: string) => `plan "P" {
room id=bay at (0,0) size 3000x3000
wall id=n exterior thickness 200 { (0,0) (3000,0) }
${text}
}`;
  const from = plan(line).indexOf("|");
  const view = new EditorView({
    parent: document.body,
    doc: plan(line.replaceAll("|", "")),
    selection: { anchor: from },
    extensions: [keymap.of(defaultKeymap), archCompletion()],
  });
  try {
    view.focus();
    view.dispatch({ changes: { from, insert }, selection: { anchor: from + insert.length }, userEvent: "input.type" });
    expect(completionStatus(view.state)).toBe("pending");
    // Let the automatic query finish and pass CodeMirror's interaction delay.
    await vi.advanceTimersByTimeAsync(300);
    const visible = currentCompletions(view.state).map((item) => item.label);
    view.contentDOM.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }));
    expect(view.state.doc.toString()).toBe(plan(expected));
    expect(visible).toEqual(labels);
  } finally {
    view.destroy();
  }
});
