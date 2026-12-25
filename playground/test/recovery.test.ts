/**
 * From a failed edit back to a drawing (card RM9.212): the drawer says which text the drawing is of,
 * offers only a fix it can make, gives steps when there is no code, and holds one line to copy that
 * carries catalogued codes, the version and the page's name, and nothing of the plan.
 */
import { compile, type Diagnostic } from "archlang";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  applicableFix,
  diagnosticRows,
  diagnosticsHtml,
  keepFocus,
  renderDiagnostics,
  renderFailure,
  UNDO_LABEL,
} from "../src/diagnostics-panel.js";
import { renderLint } from "../src/lint-panel.js";
import { drawnNoteHtml, drawnState, ISSUE_URL, recoveryHtml, reportLine } from "../src/recovery.js";

/** Names and words that must never reach the line to copy or the link. */
const plan = (body: string) =>
  `plan "Secret House" {\n  units mm\n  wall id=w_secret exterior thickness 150 { (0,0) (8000,0) (8000,4000) (0,4000) close }\n${body}\n}`;
const NO_EQUALS = plan(`  room id r_living at (0,0) size 4000x4000 label "Private Study"`);
const FIXED = plan(`  room id=r_living at (0,0) size 4000x4000 label "Private Study"`);
const NOT_ADJACENT = plan(
  `  room id=r_a at (0,0) size 3000x4000\n  room id=r_b at (5000,0) size 3000x4000\n  opening between r_a and r_b width 900`,
);
/** A thousand million turns, past the step budget. */
const OVER_BUDGET = plan(`  for i in 0..999 { for j in 0..999 { for k in 0..999 { let x = i } } }`);

const diagnosticsOf = (src: string) => compile(src, { noCache: true }).diagnostics;
const panel = () => new JSDOM('<div id="errors"></div>').window.document.getElementById("errors")!;
const uncoded = (message = "Private Study broke"): Diagnostic => ({ severity: "error", message });

describe("which text the drawing is of", () => {
  it("tells the last version without errors from an earlier plan, and from no drawing", () => {
    expect(drawnState(undefined, "now", undefined)).toBe("none");
    expect(drawnState("good", "now", "good")).toBe("last-good");
    expect(drawnState("other", "now", undefined)).toBe("last-drawn");
    expect(drawnState("other", "now", "good")).toBe("last-drawn");
    expect(drawnState("now", "now", "good")).toBeNull();
  });

  it("calls a drawing Undo cannot go back to neither this plan's nor another's", () => {
    // Apply fix then Ctrl+Z (no restore point), or a slow compile landed while typing (an older one).
    for (const last of [undefined, "older"]) {
      const note = drawnNoteHtml(drawnState("newest good", "broken", last)!);
      expect(note).toContain("still the last plan drawn without errors");
      expect(note).not.toMatch(/earlier|your/);
    }
  });

  it("is said over an error, never over the warnings of the plan that is drawn", () => {
    const el = panel();
    renderDiagnostics(el, diagnosticsOf(NO_EQUALS), NO_EQUALS, { undo: true, drawn: "last-good" });
    expect(el.firstElementChild?.className).toBe("diag-drawn");
    expect(el.querySelector(".diag-drawn")?.textContent).toMatch(/still your last version without errors/);
    const warning: Diagnostic = { ...uncoded(), severity: "warning", code: "W_ROOM_OVERLAP" };
    renderDiagnostics(el, [warning], FIXED, { undo: true, drawn: "last-good" });
    expect(el.querySelectorAll(".diagrow")).toHaveLength(1);
    expect(el.querySelector(".diag-drawn, .diag-recover")).toBeNull();
  });
});

describe("the fix that can be made now", () => {
  it("`room id r_living`: Apply fix, and what it writes compiles without errors", () => {
    const [d] = diagnosticRows(diagnosticsOf(NO_EQUALS));
    expect(d?.code).toBe("E_PARSE");
    const edit = applicableFix(d)!.edits[0]!;
    const fixed = NO_EQUALS.slice(0, edit.span.start) + edit.newText + NO_EQUALS.slice(edit.span.end);
    expect(diagnosticsOf(fixed).filter((x) => x.severity === "error")).toEqual([]);
    const html = diagnosticsHtml([d!], NO_EQUALS);
    expect(html).toContain('class="diag-apply"');
    expect(html).not.toContain("diag-next");
  });

  it("an opening between rooms that share no edge: no button, and the next step in the open row", () => {
    const [d] = diagnosticRows(diagnosticsOf(NOT_ADJACENT));
    expect(d?.code).toBe("E_WALL_BETWEEN_NOT_ADJACENT");
    const html = diagnosticsHtml([d!], NOT_ADJACENT);
    const open = html.slice(0, html.indexOf("<details"));
    expect(open).not.toContain("diag-apply");
    expect(open).toContain("<b>No automatic fix.</b> Name two rooms that meet along an edge");
  });

  it("offers no button for a fix `applyFixes` would refuse", () => {
    const [d] = diagnosticRows(diagnosticsOf(NO_EQUALS));
    const fix = d!.fixes![0]!;
    expect(applicableFix({ ...d!, fixes: [{ ...fix, applicability: "maybe-incorrect" }] })).toBeUndefined();
    expect(applicableFix({ ...d!, fixes: [{ ...fix, file: "lib/x.arch" }] })).toBeUndefined();
    expect(applicableFix({ ...d!, fixes: [] })).toBeUndefined();
    expect(applicableFix(undefined)).toBeUndefined();
  });

  it("the Lint section offers the same fixes, and no others", () => {
    const [d] = diagnosticRows(diagnosticsOf(NO_EQUALS));
    const el = panel();
    renderLint(el, [d!, { ...d!, fixes: [{ ...d!.fixes![0]!, applicability: "maybe-incorrect" }] }], true);
    expect([...el.querySelectorAll<HTMLElement>(".diag-apply")].map((b) => b.dataset.i)).toEqual(["0"]);
  });

  it("an error with neither fix nor hint still names a next step", () => {
    const html = (d: Diagnostic) => diagnosticsHtml([d], NO_EQUALS);
    expect(html({ ...uncoded(), code: "E_PARSE" })).toContain("Open Details");
    expect(html({ ...uncoded(), span: { start: 0, end: 4 } })).toContain("Click the message");
  });
});

describe("the line to copy, and the link", () => {
  it("carries catalogued codes, the version and the page, and nothing of the plan", () => {
    for (const [src, code] of [
      [NO_EQUALS, "E_PARSE"],
      [NOT_ADJACENT, "E_WALL_BETWEEN_NOT_ADJACENT"],
      [OVER_BUDGET, "E_STEP_LIMIT"],
    ] as const) {
      const codes = diagnosticsOf(src)
        .filter((d) => d.severity === "error")
        .map((d) => d.code);
      expect(reportLine(codes, "1.2.3"), code).toBe(`${code} · ArchLang 1.2.3 · playground editor`);
    }
  }, 30_000);

  it("drops a code the catalogue does not have, and says each one once", () => {
    const codes = ["E_PARSE", "E_PRIVATE_STUDY", "toString", undefined, "E_PARSE", "r_living"];
    expect(reportLine(codes, "1.2.3")).toBe("E_PARSE · ArchLang 1.2.3 · playground editor");
    expect(reportLine(["E_PRIVATE_STUDY", "constructor", undefined])).toBeUndefined();
  });

  it("in the drawer: the button copies the line shown, and the link is one fixed address", () => {
    const el = panel();
    renderDiagnostics(el, diagnosticsOf(NOT_ADJACENT), NOT_ADJACENT, { undo: true, drawn: "last-good" });
    const foot = el.querySelector(".diag-recover")!;
    expect(foot.querySelector(".diag-line")!.textContent).toBe(
      "E_WALL_BETWEEN_NOT_ADJACENT · ArchLang · playground editor",
    );
    expect(foot.querySelector("button.diag-copy")!.getAttribute("type")).toBe("button");
    const link = foot.querySelector("a")!;
    expect(link.getAttribute("href")).toBe(ISSUE_URL);
    expect(ISSUE_URL).not.toMatch(/[?#]/);
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    for (const secret of ["Secret", "Private", "r_a", "r_b", "w_secret", "opening", "edge"])
      expect(foot.outerHTML, secret).not.toContain(secret);
  });
});

describe("the keyboard's place when the list is drawn again", () => {
  const draw = (el: HTMLElement, src: string) => renderDiagnostics(el, diagnosticsOf(src), src, { undo: true });
  const active = (el: HTMLElement) => el.ownerDocument.activeElement as HTMLElement;

  it("stays on the message, Apply fix, Details, its place, Undo, Copy and the issue link", () => {
    for (const control of [
      ".diag-msg",
      ".diag-apply",
      "summary",
      ".diag-loc",
      ".diag-undo",
      ".diag-copy",
      ".diag-report",
    ]) {
      const el = panel();
      const rows = draw(el, NO_EQUALS);
      const old = el.querySelector<HTMLElement>(control)!;
      old.focus();
      const moved = `# a note\n${NO_EQUALS}`;
      expect(keepFocus(el, rows, () => draw(el, moved)).lost, control).toBe(false);
      expect(active(el), control).not.toBe(old);
      expect(active(el).matches(control), control).toBe(true);
    }
  });

  it("never moves to another finding's fix: that focus is lost, for the editor to take", () => {
    const el = panel();
    const rows = draw(el, NO_EQUALS);
    el.querySelector<HTMLElement>(".diag-apply")!.focus();
    const other = NO_EQUALS.replaceAll("r_living", "r_other");
    const now = keepFocus(el, rows, () => draw(el, other));
    expect(el.querySelector(".diag-apply")).not.toBeNull();
    expect(now.lost).toBe(true);
    expect(el.contains(active(el))).toBe(false);
  });

  it("is lost when the list empties, and is left alone when it was elsewhere", () => {
    const el = panel();
    const rows = draw(el, NO_EQUALS);
    expect(keepFocus(el, rows, () => draw(el, NO_EQUALS)).lost).toBe(false);
    expect(el.contains(active(el))).toBe(false);
    el.querySelector<HTMLElement>(".diag-copy")!.focus();
    expect(keepFocus(el, rows, () => renderDiagnostics(el, [], FIXED)).lost).toBe(true);
  });

  it("stays on a Lint row's fix", () => {
    const el = panel();
    const [d] = diagnosticRows(diagnosticsOf(NO_EQUALS));
    const rows = renderLint(el, [d!], true);
    el.querySelector<HTMLElement>(".diag-apply")!.focus();
    expect(keepFocus(el, rows, () => renderLint(el, [d!], true)).lost).toBe(false);
    expect(active(el).matches(".diag-apply")).toBe(true);
  });
});

describe("no code to go on", () => {
  it("gives the steps back in place of the line to copy, and keeps the issue link", () => {
    const el = panel();
    renderDiagnostics(el, [uncoded()], NO_EQUALS, { drawn: "none" });
    expect(el.querySelector(".diag-copy")).toBeNull();
    expect(el.querySelectorAll(".diag-steps li")).toHaveLength(2);
    expect(el.querySelector(".diag-steps")!.textContent).not.toContain(UNDO_LABEL);
    expect(el.querySelector(".diag-recover")!.textContent).not.toContain("Private");
    expect(el.querySelector(".diag-report")!.getAttribute("href")).toBe(ISSUE_URL);
    expect(recoveryHtml([], true)).toContain(UNDO_LABEL);
  });

  it("a compile that threw replaces the earlier text's rows, and the next good compile clears it", () => {
    const el = panel();
    renderDiagnostics(el, diagnosticsOf(NO_EQUALS), NO_EQUALS);
    renderFailure(el, { undo: true, drawn: "last-good" });
    expect(el.querySelectorAll(".diagrow")).toHaveLength(0);
    expect(el.querySelectorAll(".diag-undo")).toHaveLength(1);
    expect(el.querySelector(".diag-drawn")).not.toBeNull();
    expect(el.querySelectorAll(".diag-steps li")).toHaveLength(2);
    renderDiagnostics(el, [], FIXED, { undo: false, drawn: null });
    expect(el.classList.contains("show")).toBe(false);
    expect(el.innerHTML).toBe("");
  });
});
