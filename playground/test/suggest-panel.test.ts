/** RM9.752: a partial suggestion search is never an all-clear. */
import { expect, it } from "vitest";
import { renderSuggest } from "../src/suggest-panel.js";

it("shows budget stops with or without completed choices and clears the notice on the next search", () => {
  const panel = { hidden: true, innerHTML: "" } as HTMLElement;
  renderSuggest(panel, { suggestions: [], incomplete: true });
  expect(panel.hidden).toBe(false);
  expect(panel.innerHTML).toContain("Search incomplete");
  expect(panel.innerHTML).not.toContain("Nothing to suggest");
  const insertText = "door on shell at 50% width 900";
  renderSuggest(panel, {
    incomplete: true,
    suggestions: [
      {
        code: "W_NO_ENTRANCE",
        problem: "Missing entrance",
        roomId: "hall",
        candidates: [{ insertText, rationale: "Opens into the hall." }],
      },
    ],
  });
  expect(panel.innerHTML).toContain("Search incomplete");
  expect(panel.innerHTML).toContain(`data-stmt="${insertText}"`);
  renderSuggest(panel, { suggestions: [], incomplete: false });
  expect(panel.innerHTML).toContain("Nothing to suggest");
  expect(panel.innerHTML).not.toContain("Search incomplete");
});
