/**
 * Showcase card SR7.8: `W_SEAT_DRAWN_TWICE`, a separate chair or stool on a seat that another
 * piece's symbol already draws (a `dining_table`'s chairs, a `bar_counter`'s stools).
 *
 * Each finding is shown beside the same plan with its cause removed, so a test cannot pass because
 * the rule never ran; which pieces draw seats is read off the drawers here too, never retyped.
 */
import { describe as suite, expect, it } from "vitest";
import { applyFixes, type Diagnostic, ERROR_CATALOG, lint } from "../src/index.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { canonicalFixture, drawnFamilies, drawnSeats, fixtureGlyph } from "../src/elements/fixtures-glyphs.js";
import { glyphCtx, type SeatMark } from "../src/elements/glyph-lib.js";
import { drawDiningTable } from "../src/elements/glyphs-living.js";
import { seatDrawingFamilies } from "../src/lint/rules/furniture-relations.js";
import { DEFAULT_THEME } from "../src/theme.js";

const CODE = "W_SEAT_DRAWN_TWICE";
const of = (src: string): Diagnostic[] => lint(src).filter((d) => d.code === CODE);
const plan = (...lines: string[]): string => `plan "t" {\n  units mm\n  grid 50\n${lines.join("\n")}\n}\n`;
const ROOM = [
  '  room id=r at (0,0) size 6000x5000 label "Dining" uses dining',
  "  walls from rooms exterior 200 partition 100",
  "  door on r.bottom at 4800 from start width 900 swing inward",
  "  window on r.right width 1400",
].join("\n");
/** A 1800 x 1000 dining table: its symbol draws three chairs a side and one at each end. */
const TABLE = "  furniture id=t dining_table at (1500,1500) size 1800x1000 in r";

suite("W_SEAT_DRAWN_TWICE", () => {
  it("reports a chair pulled up to a dining table's long side, where its symbol draws one", () => {
    const src = plan(ROOM, TABLE, "  furniture chair at (1800,1050) size 450x450 in r");
    const [d, ...rest] = of(src);
    expect(rest).toEqual([]);
    expect(d!.message).toBe(
      "A chair in Dining stands on a seat the dining_table already draws: its symbol draws its own seats, so the plan shows two.",
    );
    expect(src.slice(d!.span!.start, d!.span!.end)).toBe("furniture chair at (1800,1050) size 450x450 in r");
    // The same chair with a table that draws no chair of its own: nothing.
    expect(of(src.replace("dining_table", "table"))).toEqual([]);
  });

  it("reports a chair on a drawn seat inside the footprint, and one behind an end chair", () => {
    // Inside the footprint, over the drawn chair at the top left.
    expect(of(plan(ROOM, TABLE, "  furniture chair at (1700,1500) size 450x450 in r"))).toHaveLength(1);
    // Beyond the left end, where the end chair is drawn, rotated to face the table.
    expect(of(plan(ROOM, TABLE, "  furniture chair at (1000,1775) size 450x450 rotate 90 in r"))).toHaveLength(1);
  });

  it("does not report a chair beyond the reach, or one in another room", () => {
    // 700 mm off the long side: past the 600 mm `seatTableReachMm` behind the drawn chair.
    expect(of(plan(ROOM, TABLE, "  furniture chair at (1800,200) size 450x450 in r"))).toEqual([]);
    const two = plan(
      '  room id=r at (0,0) size 4000x5000 label "Dining" uses dining',
      '  room id=s right-of r size 3000x5000 label "Study" uses office',
      "  walls from rooms exterior 200 partition 100",
      "  furniture id=t dining_table at (1900,1500) size 1800x1000 in r",
      // In the study, 250 mm past the table's right end, behind the partition.
      "  furniture chair at (4050,1775) size 450x450 rotate 270 in s",
    );
    expect(of(two)).toEqual([]);
  });

  it("reads where each symbol draws its seats: a bar's front, never its back; a desk pod's sides, never its ends", () => {
    const bar = "  furniture bar_counter at (1500,1500) size 1800x700 in r";
    // A bar draws its stools along its front (south at rotate 0).
    expect(of(plan(ROOM, bar, "  furniture barstool at (1700,2250) size 400x400 in r"))).toHaveLength(1);
    expect(of(plan(ROOM, bar, "  furniture barstool at (1700,1050) size 400x400 in r"))).toEqual([]);
    // Turned a half, its front is north: the stool behind it is now at the front.
    const turned = bar.replace(" in r", " rotate 180 in r");
    expect(of(plan(ROOM, turned, "  furniture barstool at (1700,1050) size 400x400 in r"))).toHaveLength(1);
    expect(of(plan(ROOM, turned, "  furniture barstool at (1700,2250) size 400x400 in r"))).toEqual([]);
    const pod = "  furniture workstation at (1500,1500) size 2400x1600 in r";
    expect(of(plan(ROOM, pod, "  furniture office_chair at (1800,1000) size 500x500 in r"))).toHaveLength(1);
    expect(of(plan(ROOM, pod, "  furniture office_chair at (950,2050) size 500x500 rotate 90 in r"))).toEqual([]);
  });

  it("the pieces it reads seats off are exactly those whose drawers record one", () => {
    const seats = new Set(["chair", "office_chair", "outdoor_chair", "stool"]);
    const hosts = drawnFamilies().filter(
      (f) => !seats.has(f) && drawnSeats(f, { x: 0, y: 0, w: 2400, h: 1600 }).length > 0,
    );
    // The families the catalogue entry and the spec name; a new drawer that records a seat lands here.
    expect([...hosts].sort()).toEqual([
      "bar_counter",
      "dining_table",
      "meeting_table",
      "reception_desk",
      "workstation",
    ]);
    expect(seatDrawingFamilies()).toEqual(hosts);
    for (const f of hosts) expect(ERROR_CATALOG[CODE]!.cause, f).toContain(`\`${f}\``);
    // The words the hint offers instead draw no seat of their own.
    for (const plain of ["table", "desk", "counter"]) {
      expect(CATALOG_CATEGORIES).toContain(plain);
      expect(drawnSeats(plain, { x: 0, y: 0, w: 2400, h: 1600 }), plain).toEqual([]);
    }
    expect(canonicalFixture("barstool")).toBe("stool");
  });

  it("recording the seats changes no node the symbol draws", () => {
    const r = { x: 100, y: 200, w: 1800, h: 1000 };
    const sizes = {
      refDim: 1,
      wallStroke: 1,
      thin: 1,
      roomFont: 1,
      areaFont: 1,
      dimFont: 1,
      furnFont: 1,
      margin: 1,
      hatchGap: 1,
    };
    const marks: SeatMark[] = [];
    const recorded = drawDiningTable(r, glyphCtx(DEFAULT_THEME, sizes, undefined, marks));
    expect(recorded).toEqual(drawDiningTable(r, glyphCtx(DEFAULT_THEME, sizes)));
    expect(marks).toHaveLength(8); // three a side and one at each end
    // Every recorded seat is inside the footprint, as every drawn chair is.
    for (const { rect } of marks) {
      expect(rect.x).toBeGreaterThanOrEqual(r.x);
      expect(rect.y).toBeGreaterThanOrEqual(r.y);
      expect(rect.x + rect.w).toBeLessThanOrEqual(r.x + r.w);
      expect(rect.y + rect.h).toBeLessThanOrEqual(r.y + r.h);
    }
    expect(fixtureGlyph("dining_table", r, DEFAULT_THEME, sizes)).toEqual(recorded);
  });

  it("offers a maybe-incorrect fix that deletes the seat when its statement places it alone", () => {
    const src = plan(ROOM, TABLE, "  furniture chair at (1800,1050) size 450x450 in r");
    const [d] = of(src);
    expect(d!.fixes).toHaveLength(1);
    expect(d!.fixes![0]!.applicability).toBe("maybe-incorrect");
    const out = applyFixes(src, d!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
    expect(out).not.toContain("furniture chair");
    expect(of(out)).toEqual([]);
    // A loop's statement places more than one piece: no fix, the hint only.
    const looped = plan(
      ROOM,
      TABLE,
      "  for i in 0..2 {\n    furniture chair at (1800 + i * 500,1050) size 450x450 in r\n  }",
    );
    const ds = of(looped);
    expect(ds).toHaveLength(2);
    for (const x of ds) expect(x.fixes).toBeUndefined();
  });
});
