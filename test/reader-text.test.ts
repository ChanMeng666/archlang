/** RM9.15: one drawing, from the agent's source references to the reader's words. */
import { describe as suite, expect, it } from "vitest";
import { compileDrawing } from "../src/compile-path.js";
import { compileWithWalks, playgroundCaptions } from "../src/describe-path.js";
import { captionsIn as plainCaptions } from "../src/describe/caption.js";
import { compile, describe, diagnosticOverprint, diagnosticToJson, lint } from "../src/index.js";
import { KEEP_MEASURES, SHEET_RENDERERS } from "../src/keep-measures-path.js";
import { descOf } from "./helpers/spoken-caption.js";

const dense = `plan "Checks" {
  units mm
  paper A4 landscape
  scale 1:50
  dims auto all
  room id=room_key at (0,0) size 4000x3000 label ""
  walls from rooms exterior 200 partition 100
  door id=door_key on room_key.top at 1000 from start width 900 swing in
  section CutKey (-700,1500)->(4700,1500) look north
  furniture id=desk_key desk at (600,200) size 1000x600
  keep fixed room_key.left at 100
}`;
const accessible = { accessible: true, annotate: true };
const words = playgroundCaptions();
const preview = (source: string) =>
  compileDrawing(source, accessible, undefined, words, KEEP_MEASURES, SHEET_RENDERERS);
const overlap = "W_ANNOTATION_OVERLAP";
const blocked = ["W_SWING_OBSTRUCTED", "W_DOORWAY_BLOCKED", "W_PATH_TOO_NARROW"];
const collisions = [overlap, overlap, overlap, overlap];
// Room and overall spans on two sides, plus three spans along the wall with the door.
const lengths = ["4000", "4200", "3000", "3200", "650", "900", "2650", "4000", "4200"];
const dimensions = (svg: string) =>
  [...svg.matchAll(/<text role="img" aria-label="([^"]*)"[^>]*>([^<]*)<\/text>/g)].map((m) => [m[1], m[2]]);

suite("a section mark across two dimensions and a desk in a doorway", () => {
  it("names the dimensions and their units, retaining the section id and action for the editor", () => {
    const ds = lint(dense);
    expect(ds.map((d) => d.code)).toEqual([...blocked, ...collisions]);
    expect(ds.map((d) => d.message).join("\n")).not.toMatch(/_key|dims auto/);
    const marks = ds.slice(blocked.length);
    expect(marks.map((d) => d.message)).toEqual([
      'The figure 3000 mm is printed over the mark of section "CutKey".',
      'The figure 3200 mm is printed over the mark of section "CutKey".',
      'The dimension line for 3000 mm runs through the mark of section "CutKey".',
      'The dimension line for 3200 mm runs through the mark of section "CutKey".',
    ]);
    expect(describe(dense).sections?.map((s) => s.id)).toEqual(["CutKey"]);
    for (const [i, d] of marks.entries()) {
      expect(d.span).toEqual({ start: 250, end: 300 });
      const json = diagnosticToJson(dense, d, { overprint: diagnosticOverprint });
      expect(json.span).toEqual([250, 300]);
      expect(json.fix).toContain("lengthen the section");
      expect(json.hints?.[0]).toContain("Lengthen section CutKey");
      expect(json.fixes).toBeUndefined();
      expect(json.overprint).toEqual({
        subject: { kind: i < 2 ? "dim-chain" : "dim-line", text: i % 2 ? "3200" : "3000" },
        over: [{ kind: "section-mark", id: "CutKey" }],
      });
    }
  });

  it("quotes both printed section names under the same numbers and lines", () => {
    const two = dense.replace("  furniture", "  section B (-700,1500)->(4700,1500) look north\n  furniture");
    expect(compile(two).errors).toEqual([]);
    const marks = lint(two).filter((d) => d.code === overlap);
    const names = 'the mark of section "CutKey" and the mark of section "B"';
    expect(marks.map((d) => d.message)).toEqual([
      `The figure 3000 mm is printed over ${names}.`,
      `The figure 3200 mm is printed over ${names}.`,
      `The dimension line for 3000 mm runs through ${names}.`,
      `The dimension line for 3200 mm runs through ${names}.`,
    ]);
    for (const d of marks) {
      expect(diagnosticOverprint(d)?.over).toEqual([
        { kind: "section-mark", id: "CutKey" },
        { kind: "section-mark", id: "B" },
      ]);
    }
  });

  it("reports an unavailable measurement without implying that the keep was checked", () => {
    // Its `dims auto` needs the sheet renderers (RM9.713); what measures the keep stays out.
    const c = compileDrawing(dense, {}, undefined, undefined, undefined, SHEET_RENDERERS);
    expect(c.errors).toEqual([]);
    expect(c.diagnostics.map((d) => [d.code, d.message])).toEqual([
      [
        "W_KEEP_VIOLATED",
        "This keep was not checked: what measures it is not loaded here, so nothing is known of it. Nothing in the plan was moved.",
      ],
    ]);
    expect(c.svg).toBe(compile(dense).svg);
  });

  it("states what failed and leaves the wall where it was drawn", () => {
    const c = compile(dense);
    expect(c.errors).toEqual([]);
    expect(c.diagnostics).toMatchObject([
      { code: "W_KEEP_VIOLATED", span: { start: 359, end: 390 }, severity: "warning" },
    ]);
    expect(c.diagnostics[0]!.message).toBe(
      "This keep holds the left edge of the room at x 100; it is at x 0, 100 mm left of that. Nothing in the plan was moved.",
    );
    expect(c.diagnostics[0]!.hints?.[0]).toContain("room_key.left");
    const holding = compile(dense.replace("left at 100", "left at 0"));
    expect(holding.diagnostics).toEqual([]);
    expect(holding.svg).toBe(c.svg);
  });

  it("keeps every dimension while each edit clears only its own warnings", () => {
    for (const [west, x, codes] of [
      [-700, 600, [...blocked, ...collisions]],
      [-1800, 600, blocked],
      [-700, 2600, collisions],
      [-1800, 2600, []],
    ] as const) {
      const src = dense.replace("-700", String(west)).replace("600,200", `${x},200`);
      const c = preview(src);
      expect(c.errors).toEqual([]);
      expect(c.diagnostics.map((d) => d.code)).toEqual(["W_KEEP_VIOLATED"]);
      const ds = lint(src);
      expect(ds.map((d) => d.code)).toEqual(codes);
      expect(ds.map((d) => d.message).join("\n")).not.toMatch(/_key|dims auto/);
      expect(dimensions(c.svg)).toEqual(lengths.map((n) => [`Dimension ${n} millimetres`, n]));
    }
  });

  it("separates the agent caption, the pending preview and the spoken drawing in the memo", () => {
    const summary = describe(dense, { captionAreaBasis: true });
    expect(summary.caption).toContain("room_key (10.64 m² net)");
    expect(summary.access.entrances).toEqual(["door_key"]);
    expect(summary.caption).toContain("entrance via door_key.");
    const plain = () => compileDrawing(dense, accessible, undefined, plainCaptions(), KEEP_MEASURES, SHEET_RENDERERS);
    expect(descOf(plain().svg)).toBe(summary.caption);
    expect(descOf(compileDrawing(dense, accessible, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS).svg)).toBe(
      "",
    );
    for (const c of [preview(dense), compileWithWalks(dense, { ...accessible, overlays: ["circulation"] })]) {
      expect(c.errors).toEqual([]);
      expect(descOf(c.svg)).toBe(
        '"Checks" — a 1-room floor plan, 12 m² to wall centrelines total: Room 1 (10.64 m² net); 1 door, entrance via the door to Room 1.',
      );
      expect(dimensions(c.svg)).toEqual(lengths.map((n) => [`Dimension ${n} millimetres`, n]));
    }
    expect(descOf(plain().svg)).toBe(summary.caption);
    const off = compileDrawing(dense, { annotate: true }, undefined, words, KEEP_MEASURES, SHEET_RENDERERS);
    expect(off.svg).not.toMatch(/<desc|aria-label=/);
    expect(off.scene!.nodes.filter((n) => n.spoken).map((n) => n.spoken)).toEqual(
      lengths.map((n) => `Dimension ${n} millimetres`),
    );
    const pending = compileDrawing(dense, { annotate: true }, undefined, undefined, KEEP_MEASURES, SHEET_RENDERERS);
    expect(pending.scene!.nodes.some((n) => n.spoken !== undefined)).toBe(false);
    expect(pending.svg).toBe(off.svg);
    expect(
      dimensions(compileDrawing(dense, { accessible: true }, undefined, words, KEEP_MEASURES, SHEET_RENDERERS).svg),
    ).toEqual([]);
  });
});
