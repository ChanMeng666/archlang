/**
 * The diagnostics drawer as a person meets it (card RM9.232): each row opens on the compiler's own
 * message, then its buttons ("Undo my last change" on the first error when a source without errors
 * came before, "Apply fix" where a machine-applicable fix exists), and keeps the parts written for
 * a tool (the code, line:col, the remedy, cause and example) behind a closed "Details". The
 * diagnostics themselves are compile()'s, unchanged: only this markup is the person's.
 */
import { applyFixes, compile, makeVirtualWorld, type Diagnostic } from "archlang";
import { ERROR_CATALOG } from "archlang/error-catalog";
import { JSDOM } from "jsdom";
import { describe, expect, it } from "vitest";
import {
  applicableFix,
  diagnosticRows,
  diagnosticsHtml,
  renderDiagnostics,
  UNDO_LABEL,
} from "../src/diagnostics-panel.js";
import { renderIntent } from "../src/intent-panel.js";
import { loadLint, runCompileJob } from "../src/compile-worker.js";
import "../src/keep-measures-core.js";
import { renderLint } from "../src/lint-panel.js";
import { proseHtml, prosePlain } from "../src/prose.js";

/** No circle of radius 100 passes through two points 4000 mm apart: one E_ARC_RADIUS, one machine fix. */
const ARC = `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) arc (4000,0) radius 100 }\n}`;
/** Two rooms on one spot: a warning (W_ROOM_OVERLAP), no error. */
const OVERLAP = `plan "E2E" {\n  units mm\n  wall exterior thickness 150 { (0,0) (6000,0) (6000,4000) (0,4000) close }\n  room id=a at (0,0) size 3000x3000 label "A"\n  room id=b at (0,0) size 3000x3000 label "B"\n}`;

const rowsOf = (src: string) => diagnosticRows(compile(src, { noCache: true }).diagnostics);
it("carries an expected warning through the compile job and renders the reason as text", async () => {
  const reason = "Stor\u202eage\u2069 \u001b<i>only</i>";
  const source = `plan "P" { expect W_ROOM_TOO_SMALL reason "${reason}" room at (0,0) size 1500x2000 }`;
  await loadLint(new URL("../src/lint-core.ts", import.meta.url).href);
  const { lint } = runCompileJob({ source, seq: 1, theme: "", accessible: false, paths: false, lintProfile: "" });
  const el = new JSDOM().window.document.createElement("div");
  expect(lint!.find((d) => d.expectation)?.expectation?.reason).toBe(reason);
  renderLint(el, structuredClone(lint!), true);
  expect(el.querySelectorAll(".lintrow").length).toBeGreaterThan(1);
  expect(el.querySelectorAll("strong")).toHaveLength(1);
  expect(el.textContent).toContain("Expected (Storage <i>only</i>)");
  expect(el.querySelector("i")).toBeNull();
});

const ROW = '<div class="diagrow';
/** The markup of row `i` (split at the rows' own start tag, never a lazy match over the markup). */
const rowAt = (html: string, i: number): string => ROW + (html.split(ROW)[i + 1] ?? "");
/** A row's part before its Details: what a person sees with the row closed. */
const shown = (row: string): string => row.slice(0, row.indexOf("<details"));

describe("the diagnostics drawer, for a person", () => {
  it("opens each row on the compiler's own message, and folds the code, place and remedy into a closed Details", () => {
    const rows = rowsOf(ARC);
    expect(rows.map((d) => d.code)).toEqual(["E_ARC_RADIUS"]);
    const r = rowAt(diagnosticsHtml(rows, ARC), 0);
    // The first line: the message, in plain type, and nothing written for a tool.
    expect(r).toMatch(/^<div class="diagrow diag-error" data-i="0" data-offset="\d+"><div class="diag-head">/);
    const head = r.slice(0, r.indexOf("</div>") + "</div>".length);
    expect(head).toMatch(
      /<div class="diag-head"><button class="diag-msg" type="button" aria-expanded="false">[^<]+<\/button><\/div>$/,
    );
    // The code, the line:col and the remedy: in Details, which opens closed.
    const fold = r.slice(r.indexOf("<details"));
    expect(fold).toMatch(/^<details class="diag-more"><summary>Details<\/summary>/);
    expect(fold).toContain("<code>E_ARC_RADIUS</code>");
    expect(fold).toMatch(
      /<button class="diag-loc" type="button" aria-label="Go to (\d+:\d+) in the source">\1<\/button>/,
    );
    expect(fold).toContain(`<div class="diag-fix"><b>Fix</b> `);
    for (const tool of ["<code>", "diag-loc", "diag-fix", "diag-detail"]) expect(shown(r), tool).not.toContain(tool);
    // Apply fix stays a button beside the message, titled with the fix `arch fix` would take.
    expect(shown(r)).toMatch(/<button class="diag-apply" type="button" data-i="0" title="[^"]+">Apply fix<\/button>/);
  });

  it("offers Undo my last change once, on the first error, and only when a source without errors came before", () => {
    const rows = rowsOf(ARC);
    expect(UNDO_LABEL).toBe("Undo my last change");
    const html = diagnosticsHtml(rows, ARC, { undo: true });
    expect(html.split('class="diag-undo"').length - 1).toBe(1);
    expect(shown(rowAt(html, 0))).toContain(`<button class="diag-undo" type="button">${UNDO_LABEL}</button>`);
    // Nothing to go back to: no button at all.
    expect(diagnosticsHtml(rows, ARC)).not.toContain("diag-undo");
    expect(diagnosticsHtml(rows, ARC, { undo: false })).not.toContain("diag-undo");
  });

  it("offers no Undo for warnings alone (the plan compiled), and still folds their code", () => {
    const rows = rowsOf(OVERLAP);
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((d) => d.severity === "warning")).toBe(true);
    const html = diagnosticsHtml(rows, OVERLAP, { undo: true });
    expect(html).not.toContain("diag-undo");
    expect(shown(rowAt(html, 0))).not.toContain("<code>");
    expect(rowAt(html, 0)).toContain(`<code>${rows[0]!.code}</code>`);
  });
});

describe("the language's words in backticks (card RM9.522)", () => {
  const d = (message: string, hint: string): Diagnostic => ({ severity: "error", message, hints: [hint] });
  it("sets them in the source's type, escaped, and prints no backtick", () => {
    const html = diagnosticsHtml([d("Give `width` a <b>", 'Write `size 3000x"4"`, or `at (0,0)`.')], "");
    expect(html).not.toContain("`");
    expect(html).toContain('Give <span class="lang-word">width</span> a &lt;b&gt;');
    expect(html).toContain('Write <span class="lang-word">size 3000x&quot;4&quot;</span>, or');
    // In a row a <code> is the diagnostic's code, so the words are not one.
    expect(html.split("<code>")).toHaveLength(2);
  });
  it("leaves a text whose backticks do not pair as written", () => {
    expect(proseHtml("Room `A <x> is `large`")).toBe("Room `A &lt;x&gt; is `large`");
    expect(prosePlain("Room `A is `large`")).toBe("Room `A is `large`");
    expect(proseHtml("a `` b")).toBe("a `` b");
    expect(prosePlain("hang it (`hinge left`)")).toBe("hang it (hinge left)");
  });
  it("in every catalogued fix and cause, and in the Lint section's hint and tooltip", () => {
    for (const [code, entry] of Object.entries(ERROR_CATALOG))
      for (const text of [entry.cause, entry.fix]) expect(proseHtml(text ?? ""), code).not.toContain("`");
    const el = new JSDOM("<div></div>").window.document.querySelector("div")!;
    renderLint(
      el,
      [
        {
          ...d("`uses` is missing", "Add `uses bath`."),
          code: "W_ALIAS_MATCH",
          fixes: [{ title: "add `uses bath`", applicability: "machine-applicable", edits: [] }],
        },
      ],
      true,
    );
    expect(el.innerHTML).not.toContain("`");
    expect(el.querySelector(".hint")!.innerHTML).toBe('Add <span class="lang-word">uses bath</span>.');
    expect(el.querySelector(".diag-apply")!.getAttribute("title")).toBe("add uses bath");
  });
});

describe("the brief's correction prompts (card RM9.522)", () => {
  it("name the language's words in the source's type, with no backtick", () => {
    const el = new JSDOM("<div></div>").window.document.querySelector("div")!;
    const source = 'plan "P" {\n  room id=a at (0,0) size 3000x3000 label "Living"\n}\n';
    renderIntent(el, source, JSON.stringify({ roomsInclude: [{ concept: "bath" }] }));
    expect(el.querySelector(".intent-list .lang-word")).not.toBeNull();
    expect(el.textContent).toContain("room whose label, uses");
    expect(el.textContent).not.toContain("`");
  });
});

describe("a re-render under an open row (card RM9.268)", () => {
  const panel = () => new JSDOM('<div id="errors"></div>').window.document.getElementById("errors")!;
  const openRows = (el: HTMLElement) =>
    [...el.querySelectorAll(".diagrow")].flatMap((r, i) => (r.querySelector(".diag-more[open]") ? [i] : []));
  /** Two findings with one message, told apart only by which one comes first. */
  const twice = (): ReturnType<typeof rowsOf> => {
    const [row] = rowsOf(ARC);
    return [row!, { ...row!, span: { start: 0, end: 4 } }];
  };

  it("keeps a row open when a late compile of the same plan draws the list again", () => {
    const el = panel();
    renderDiagnostics(el, rowsOf(ARC), ARC);
    expect(openRows(el)).toEqual([]);
    el.querySelector(".diag-more")!.setAttribute("open", "");
    renderDiagnostics(el, rowsOf(ARC), ARC, { undo: true });
    expect(openRows(el)).toEqual([0]);
    expect(el.querySelector(".diagrow")!.classList.contains("open")).toBe(true);
    // Still open when the finding has moved down the text.
    const moved = `# a note\n${ARC}`;
    renderDiagnostics(el, rowsOf(moved), moved);
    expect(openRows(el)).toEqual([0]);
  });

  it("opens only the row that was open, and forgets it once its finding is gone", () => {
    const el = panel();
    renderDiagnostics(el, twice(), ARC);
    el.querySelectorAll(".diag-more")[1]!.setAttribute("open", "");
    renderDiagnostics(el, twice(), ARC);
    expect(openRows(el)).toEqual([1]);
    // Two pieces, one message: the hint names the piece. Fixing the open one opens nothing else.
    const [row] = rowsOf(ARC);
    const [a, b] = ["sofa", "desk"].map((id) => ({ ...row!, hints: [id] }));
    renderDiagnostics(el, [a!, b!], ARC);
    el.querySelectorAll(".diag-more")[0]!.setAttribute("open", "");
    renderDiagnostics(el, [b!], ARC);
    expect(openRows(el)).toEqual([]);
    renderDiagnostics(el, rowsOf(OVERLAP), OVERLAP);
    expect(openRows(el)).toEqual([]);
    el.querySelector(".diag-more")!.setAttribute("open", "");
    renderDiagnostics(el, [], OVERLAP);
    expect(el.innerHTML).toBe("");
    renderDiagnostics(el, rowsOf(OVERLAP), OVERLAP);
    expect(openRows(el)).toEqual([]);
  });
});

it("Apply fix respects the sheet after a worker reply, including an imported room", async () => {
  await loadLint(new URL("../src/lint-core.ts", import.meta.url).href);
  const files = { "lib.arch": 'plan "L" { room at (0,0) size 5000x7000 }' };
  const world = makeVirtualWorld(files);
  const plan = `plan "P" {
  import "lib.arch" as unit
  paper A4 landscape
  scale 1:50
  schedule rooms
  title { project "P" }
  place unit() as u at (0,0)
  dim (0,0)->(5000,0) offset 1200
}`;
  for (const source of [plan, plan.replace("A4", "A3")]) {
    const reply = structuredClone(
      runCompileJob({ source, files, seq: 1, theme: "", accessible: false, paths: false, lintProfile: "" }),
    );
    expect(reply.errors).toEqual([]);
    expect(reply.fittedSheet).toBe(true);
    const row = reply.lint!.find((d) => d.code === "W_DIM_INSIDE");
    const best = applicableFix(row, reply.fittedSheet, world);
    expect(best).toBeDefined();
    const report = applyFixes(source, [best!]);
    if (source === plan) {
      expect(report.skipped[0]?.reason).toContain("W_DRAWING_OVERFLOW");
      expect(report.output).toBe(source);
    } else {
      expect(report.output).toBe(source.replace("(0,0)->(5000,0)", "(5000, 0)->(0, 0)"));
    }
  }
});
