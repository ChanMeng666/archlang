/** codeActions. */

import { describe, expect, it } from "vitest";
import { TextDocument } from "vscode-languageserver-textdocument";
import { compile, lint } from "../src/index.js";
import { codeActions } from "../src/lsp.js";

/**
 * LSP quickfix core (T2e). `codeActions(source, range)` surfaces the diagnostic
 * fix producers as editor code actions: one per suggestion on a diagnostic that
 * overlaps the range, with `isPreferred` set only for a lone machine-applicable
 * fix. Pure — no editor types.
 */

const shell = (opening: string): string => `plan "P" {
  units mm
  grid 50
  wall id=w1 exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
  room id=r at (0,0) size 5000x4000 label "Room"
  ${opening}
}`;

describe("codeActions", () => {
  it("offers the off-wall attachment fix as a preferred quickfix at the diagnostic", () => {
    const src = shell("door id=d at (2500,9000) width 900 wall w1");
    const at = src.indexOf("door id=d");
    const actions = codeActions(src, { start: at, end: at });
    expect(actions).toHaveLength(1);
    expect(actions[0]!.kind).toBe("quickfix");
    expect(actions[0]!.isPreferred).toBe(true); // sole machine-applicable fix
    expect(actions[0]!.edits[0]!.newText).toContain("on w1 at");
    expect(actions[0]!.diagnostic.code).toBe("W_DOOR_OFF_WALL");
  });

  it("returns nothing when the range does not overlap a diagnostic", () => {
    const src = shell("door id=d at (2500,9000) width 900 wall w1");
    // Offset 0 is the `plan` keyword — far from the door's span.
    expect(codeActions(src, { start: 0, end: 1 })).toHaveLength(0);
  });

  it("surfaces a has-placeholders fix but does not mark it preferred", () => {
    const src = shell("door id=d at (2500,0) width 0 wall exterior");
    const at = src.indexOf("door id=d");
    const actions = codeActions(src, { start: at, end: at });
    const widthFix = actions.find((a) => a.diagnostic.code === "E_DOOR_WIDTH")!;
    expect(widthFix).toBeDefined();
    expect(widthFix.isPreferred).toBe(false);
  });
});

describe("codeActions with current lint diagnostics", () => {
  const powder = 'plan "P" {\nroom at (0,0) size 3000x3000 label "Powder"\n}';
  const marker = lint(powder).find((d) => d.code === "W_ALIAS_MATCH")!;

  it("includes both endpoints of the marker and applies the sole preferred fix exactly once", () => {
    const doc = TextDocument.create("file:///alias.arch", "arch", 1, powder);
    const whole = { start: 0, end: powder.length };
    expect(codeActions(powder, whole)).toEqual([]);
    expect(marker.span).toEqual({ start: 11, end: 54 });
    for (const at of [10, 55]) expect(codeActions(powder, { start: at, end: at }, [marker])).toEqual([]);
    for (const at of [11, 54]) {
      const actions = codeActions(powder, { start: at, end: at }, [marker]);
      expect(actions).toMatchObject([
        {
          diagnostic: { code: "W_ALIAS_MATCH", span: [11, 54] },
          edits: [{ span: { start: 54, end: 54 }, newText: " uses wc" }],
          isPreferred: true,
        },
      ]);
      const fixed = TextDocument.applyEdits(
        doc,
        actions[0]!.edits.map(({ span, newText }) => ({
          range: { start: doc.positionAt(span.start), end: doc.positionAt(span.end) },
          newText,
        })),
      );
      expect(fixed).toBe(powder.replace('"Powder"', '"Powder" uses wc'));
      expect(compile(fixed).diagnostics).toEqual([]);
      expect(lint(fixed).map((d) => d.code)).not.toContain("W_ALIAS_MATCH");
      expect(codeActions(fixed, { start: 0, end: fixed.length }, lint(fixed))).toEqual([]);
    }
  });

  it("counts compiler and lint fixes together, after filtering to the requested range", () => {
    const src = shell("door id=d at (2500,9000) width 900 wall w1").replace('"Room"', '"Powder"');
    const findings = lint(src);
    const both = codeActions(src, { start: 0, end: src.length }, findings);
    expect(both.map((a) => [a.diagnostic.code, a.isPreferred])).toEqual([
      ["W_DOOR_OFF_WALL", false],
      ["W_ALIAS_MATCH", false],
    ]);
    const start = src.indexOf("door id=d");
    expect(codeActions(src, { start, end: start }, findings)).toMatchObject([
      { diagnostic: { code: "W_DOOR_OFF_WALL" }, isPreferred: true },
    ]);
  });

  it("rejects a foreign finding, foreign choice or invalid edit without elevating a partial set", () => {
    const fix = marker.fixes![0]!;
    const invalid = { span: { start: 0, end: powder.length + 1 }, newText: "" };
    expect(
      codeActions(powder, { start: 0, end: powder.length }, [
        { ...marker, file: "other.arch" },
        { ...marker, fixes: [fix, { ...fix, file: "other.arch" }] },
        { ...marker, fixes: [{ ...fix, edits: [...fix.edits, invalid] }] },
      ]),
    ).toEqual([]);
  });
});
