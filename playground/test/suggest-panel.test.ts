/** RM9.752: a partial suggestion search is never an all-clear. */
import { expect, it } from "vitest";
import { renderSuggest, suggestionActions } from "../src/suggest-panel.js";

it("shows budget stops with or without completed choices and clears the notice on the next search", () => {
  const panel = { hidden: true, innerHTML: "" } as HTMLElement;
  renderSuggest(panel, { suggestions: [], incomplete: true });
  expect(panel.hidden).toBe(false);
  expect(panel.innerHTML).toContain("Search incomplete");
  expect(panel.innerHTML).not.toContain("No suitable opening was found");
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
  expect(panel.innerHTML).not.toContain("Adds ");
  expect(panel.innerHTML).not.toContain("now reads");
  const warnings = [{ code: "W_GRID_SNAPPED", message: "a <b>" }];
  const standingWarnings = [{ code: "W_CIRCUITOUS_PATH", message: "2 > 1", level: 1 }];
  renderSuggest(panel, {
    suggestions: [
      {
        problem: "No way in.",
        code: "W_NO_ENTRANCE",
        roomId: "hall",
        candidates: [{ insertText, rationale: "Entry", warnings, standingWarnings }],
      },
    ],
    incomplete: false,
  });
  expect(panel.innerHTML).toContain("Adds <code>W_GRID_SNAPPED</code>: a &lt;b&gt;");
  expect(panel.innerHTML).toContain("Standing <code>W_CIRCUITOUS_PATH</code> (level 1) now reads: 2 &gt; 1");
  renderSuggest(panel, { suggestions: [], incomplete: false });
  expect(panel.innerHTML).toContain("No suitable opening was found.");
  expect(panel.innerHTML).not.toContain("Search incomplete");
});

it("looks up suggestions once on each click and preserves comments and line endings", async () => {
  const src = 'plan "P" {\r\n} # }';
  const insertText = "door on shell at 50% width 900";
  const searches: string[] = [],
    edits: string[] = [];
  let failing = false;
  const actions = suggestionActions(
    async (source) => {
      searches.push(source);
      if (failing) return;
      return {
        incomplete: false,
        suggestions: [
          {
            code: "W_NO_ENTRANCE",
            roomId: "a",
            problem: "Missing entrance",
            insertAt: source.indexOf("} #"),
            candidates: [{ insertText, rationale: "Entry" }],
          },
        ],
      };
    },
    () => {},
    (s) => edits.push(s),
  );
  await actions.refresh(src);
  expect(searches).toEqual([src]);
  expect(await actions.insert(src, insertText)).toBe(true);
  const edited = 'plan "P" {\r\n\r\n' + insertText + "\r\n} # }";
  expect(edits).toEqual([edited]);
  expect(searches).toEqual([src, edited]);
  const changed = src + " changed";
  expect(await actions.insert(changed, insertText)).toBe(false);
  expect(edits).toEqual([edited]);
  expect(searches).toEqual([src, edited, changed]);
  // A search that cannot run neither edits the plan nor makes the old buttons current.
  failing = true;
  expect(await actions.insert(src, insertText)).toBeUndefined();
  expect(edits).toEqual([edited]);
});
