/**
 * "Undo my last change" puts back only a text the document held and compiled without errors, and
 * never another plan's (card RM9.232, restore-point.ts). The sequences are the editor's: compiles
 * land with the document at that moment (`compiled(source, clean, doc)`); a plan loaded over the
 * text is `planReplaced()`.
 */
import { describe, expect, it } from "vitest";
import { restorePoint } from "../src/restore-point.js";

const A = 'plan "A" {\n  units mm\n}';
const A_KNOB = 'plan "A" {\n  units mm\n  grid 50\n}';
const A_TYPO = 'plan "A" {\n  units mm\n  romo\n}';
const B = 'plan "B" {\n  units mm\n}';

describe("the restore point", () => {
  it("is the last clean compile of the document, offered while the document is something else", () => {
    const r = restorePoint();
    expect(r.offer(A_TYPO), "nothing has compiled yet").toBeUndefined();
    r.compiled(A, true, A);
    expect(r.offer(A), "the document is the restore point already").toBeUndefined();
    r.compiled(A_TYPO, false, A_TYPO);
    expect(r.offer(A_TYPO)).toBe(A);
  });

  it("ignores a clean compile of a text the document does not hold (a knob mid-drag, a stale compile)", () => {
    const r = restorePoint();
    r.compiled(A, true, A);
    // The drag passes a clean value the document never takes (the value let go on failed and snapped back).
    r.compiled(A_KNOB, true, A);
    r.compiled(A_TYPO, false, A_TYPO);
    expect(r.offer(A_TYPO), "the user's own last version, not the drag's").toBe(A);
  });

  it("forgets the restore point when another plan is loaded, until that plan compiles clean", () => {
    const r = restorePoint();
    r.compiled(A, true, A);
    r.planReplaced(); // a gallery pick, a snapshot, the notice's Undo
    r.compiled(B, false, B);
    expect(r.offer(B), "never A over B").toBeUndefined();
    r.compiled(B, true, B);
    r.compiled(A_TYPO, false, A_TYPO);
    expect(r.offer(A_TYPO)).toBe(B);
  });

  it("forgets the restore point after Undo across a plan replacement (RM9.240 (1))", () => {
    // Gallery pick B (planReplaced, then B compiles clean), Ctrl+Z back to A (planReplaced again
    // from edit-mode's onSetByHistory): "Undo my last change" must not offer B over A.
    const r = restorePoint();
    r.compiled(A, true, A);
    r.planReplaced();
    r.compiled(B, true, B);
    r.planReplaced(); // history undo across the gallery replace
    expect(r.offer(A)).toBeUndefined();
    r.compiled(A, true, A);
    r.compiled(A_TYPO, false, A_TYPO);
    expect(r.offer(A_TYPO)).toBe(A);
  });
});
