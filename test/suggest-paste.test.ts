/** Paste each suggestion separately, as a reader following the advice would. */
import { expect, it } from "vitest";
import { compile, describe, lint, suggestTopology, type World } from "../src/index.js";
import type { Suggestion } from "../src/suggest.js";

function paste(source: string, hint: Suggestion, text: string, world?: World) {
  const at = hint.insertAt ?? source.lastIndexOf("}");
  const edited = source.slice(0, at) + "\n" + text + "\n" + source.slice(at);
  expect(compile(edited, { world }).errors, edited).toEqual([]);
  expect(lint(edited, { world }).filter((d) => d.level === hint.level && d.code === hint.code), edited).toEqual([]);
  const summary = describe(edited, { world });
  expect(summary.ok, edited).toBe(true);
  return hint.level === undefined ? summary : summary.levels!.find((l) => l.level === hint.level)!;
}

const front = (height: number) => `plan "P" {
  wall id=w exterior thickness 200 height ${height} { (0,0) (4000,0) }
  room id=a at (0,0) size 4000x3000 uses bedroom
}`;

it.each([900, 900.0001, 1900, 2099.9999, 2100, 2200])(
  "fits the head to a %s mm host and leaves room above a window sill",
  (height) => {
    const source = front(height);
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(
      height > 900 ? ["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"] : ["W_NO_ENTRANCE"],
    );
    for (const hint of hints) {
      const text = hint.candidates[0]!.insertText;
      const result = paste(source, hint, text);
      expect(text.endsWith(` head ${height}`)).toBe(height < 2100);
      if (hint.code === "W_NO_ENTRANCE") expect(result.doors[0]!.between).toEqual(["exterior", "a"]);
      else expect(result.windows[0]!.room).toBe("a");
    }
  },
);

it("uses a unique category or coordinates when a wall id also names another wall's class", () => {
  for (const extra of ["", "wall exterior thickness 200 { (5000,0) (6000,0) }"]) {
    const source = `plan "P" {
      wall id=partition exterior thickness 200 { (0,0) (4000,0) }
      wall partition thickness 100 { (0,3000) (4000,3000) }
      ${extra}
      room id=a at (0,0) size 4000x3000 uses bedroom
    }`;
    const hints = suggestTopology(source);
    expect(hints.map((h) => h.code)).toEqual(["W_NO_ENTRANCE", "W_BEDROOM_NO_WINDOW"]);
    for (const hint of hints) {
      const text = hint.candidates[0]!.insertText;
      const result = paste(source, hint, text);
      expect(text).toContain(extra ? "at (2000, 0)" : "on exterior at 50%");
      if (hint.code === "W_NO_ENTRANCE") expect(result.doors[0]!.between).toEqual(["exterior", "a"]);
      else expect(result.windows[0]!.room).toBe("a");
    }
  }
});
