/**
 * Showcase card SR7.8: `W_SEAT_DRAWN_TWICE`, a separate chair or stool on a seat that another
 * piece's symbol already draws (a `dining_table`'s chairs, a `bar_counter`'s stools).
 *
 * Each finding is shown beside the same plan with its cause removed, so a test cannot pass because
 * the rule never ran; which pieces draw seats is read off the drawers' own seat layouts, never retyped.
 */
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { applyFixes, compile, type Diagnostic, ERROR_CATALOG, lint } from "../src/index.js";
import { CATALOG_CATEGORIES } from "../src/fixtures-catalog.js";
import { fixtureGlyph } from "../src/elements/fixtures-glyphs.js";
import {
  CANONICAL_FIXTURES,
  canonicalFixture,
  familySeats,
  seatDrawingFamilies,
} from "../src/elements/fixture-families.js";
import { type ChairSpot, drawChairs, glyphCtx } from "../src/elements/glyph-lib.js";
import { chairSeat } from "../src/elements/chair-seat.js";
import { barStools, drawBarCounter } from "../src/elements/glyphs-kitchen.js";
import { diningChairs, drawDiningTable } from "../src/elements/glyphs-living.js";
import {
  drawMeetingTable,
  drawReceptionDesk,
  drawWorkstation,
  meetingChairs,
  receptionChair,
  workstationChairs,
} from "../src/elements/glyphs-misc.js";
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

  it("the pieces it reads seats off are exactly those whose drawers place seats by a layout", () => {
    // Read from the source: a drawer places a chair only through a seat layout (`drawChairs` over a
    // layout function, or the bar's `barStools`); `chairAt` is called directly by the lone chair
    // alone. So a new drawer that draws its own seats cannot slip past `familySeats`.
    const drawerOf = new Map<string, string>();
    for (const m of readFileSync(resolve("src/elements/fixtures-glyphs.ts"), "utf8").matchAll(
      /^ {2}(\w+): \[(draw\w+), M\(/gm,
    ))
      drawerOf.set(m[2]!, m[1]!);
    expect([...drawerOf.values()]).toEqual(CANONICAL_FIXTURES);
    const direct: string[] = [];
    const viaLayout: string[] = [];
    for (const file of readdirSync(resolve("src/elements")).filter((f) => /^glyphs-.*\.ts$/.test(f))) {
      const text = readFileSync(resolve("src/elements", file), "utf8");
      const starts = [...text.matchAll(/^export function (draw\w+)\(/gm)].map((m) => ({ name: m[1]!, at: m.index! }));
      starts.forEach((s, k) => {
        const body = text.slice(s.at, k + 1 < starts.length ? starts[k + 1]!.at : text.length);
        if (body.includes("chairAt(")) direct.push(s.name);
        if (body.includes("drawChairs(") || body.includes("barStools(")) viaLayout.push(drawerOf.get(s.name) ?? s.name);
      });
    }
    expect(direct).toEqual(["drawChair"]);
    expect([...viaLayout].sort()).toEqual([...seatDrawingFamilies()].sort());
    // The families the catalogue entry and the spec name.
    expect([...seatDrawingFamilies()].sort()).toEqual([
      "bar_counter",
      "dining_table",
      "meeting_table",
      "reception_desk",
      "workstation",
    ]);
    for (const f of seatDrawingFamilies()) expect(ERROR_CATALOG[CODE]!.cause, f).toContain(`\`${f}\``);
    // The words the hint offers instead draw no seat of their own.
    for (const plain of ["table", "desk", "counter"]) {
      expect(CATALOG_CATEGORIES).toContain(plain);
      expect(familySeats(plain, { x: 0, y: 0, w: 2400, h: 1600 }), plain).toEqual([]);
    }
    expect(canonicalFixture("barstool")).toBe("stool");
  });

  it("keeps the distinct table caps and chair order when five chairs fit a long side", () => {
    // 220 mm band, 2560 mm of top, 484 mm pitch. The first chair sits half a pitch
    // of the evenly divided top in from its end, 77 mm outside the edge.
    const r = { x: 100, y: 200, w: 3000, h: 1000 };
    const dining = diningChairs(r);
    const meeting = meetingChairs(r);
    expect(dining).toHaveLength(10);
    expect(meeting).toHaveLength(12);
    expect(dining[0]).toMatchObject({ back: "top", off: { x: -960, y: -357 } });
    expect(meeting[0]).toMatchObject({ back: "top", off: { x: -1024, y: -357 } });
    expect(meeting[1]).toMatchObject({ back: "bottom", off: { x: -1024, y: 357 } });
    expect(meeting[10]).toMatchObject({ back: "left", off: { x: -1357, y: 0 } });
    expect(meeting[11]).toMatchObject({ back: "right", off: { x: 1357, y: 0 } });
  });

  it("the seats it reads are the chairs and stools the drawer draws, from one layout", () => {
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
    const ctx = () => glyphCtx(DEFAULT_THEME, sizes);
    const chairsOf = (spots: readonly ChairSpot[]) => {
      const g = ctx();
      drawChairs(g, spots);
      return g.nodes;
    };
    const r = { x: 100, y: 200, w: 1800, h: 1000 };
    // Each drawer's last nodes are its layout's chairs, drawn by `chairAt` (two nodes a chair).
    for (const [draw, layout] of [
      [drawDiningTable, diningChairs],
      [drawMeetingTable, meetingChairs],
      [drawWorkstation, workstationChairs],
      [drawReceptionDesk, (x: typeof r) => [receptionChair(x)]],
    ] as const) {
      const spots = layout(r);
      const nodes = draw(r, ctx());
      expect(nodes.slice(nodes.length - 2 * spots.length), draw.name).toEqual(chairsOf(spots));
    }
    const stools = barStools(r);
    const bar = drawBarCounter(r, ctx());
    const g = ctx();
    for (const st of stools) g.dot(st.c, st.r, g.basin, "thin");
    expect(bar.slice(bar.length - stools.length)).toEqual(g.nodes);
    // The dining table's eight (three a side and one at each end), each inside the footprint.
    const marks = familySeats("dining_table", r);
    expect(marks).toEqual(diningChairs(r).map(chairSeat));
    expect(marks).toHaveLength(8);
    for (const { rect } of marks) {
      expect(rect.x).toBeGreaterThanOrEqual(r.x);
      expect(rect.y).toBeGreaterThanOrEqual(r.y);
      expect(rect.x + rect.w).toBeLessThanOrEqual(r.x + r.w);
      expect(rect.y + rect.h).toBeLessThanOrEqual(r.y + r.h);
    }
    expect(fixtureGlyph("dining_table", r, DEFAULT_THEME, sizes)).toEqual(drawDiningTable(r, ctx()));
  });

  it("reads a mirrored reception desk's staff chair on the mirrored side", () => {
    // The staff chair sits inside the L, right of centre unmirrored and left of it mirrored.
    const desk = "  furniture reception_desk at (1500,1500) size 2400x900 in r";
    const mirrored = desk.replace(" in r", " mirror in r");
    const left = "  furniture office_chair at (2250,2450) size 450x450 in r";
    const right = "  furniture office_chair at (2850,2450) size 450x450 in r";
    expect(of(plan(ROOM, mirrored, left))).toHaveLength(1);
    expect(of(plan(ROOM, mirrored, right))).toEqual([]);
    expect(of(plan(ROOM, desk, right))).toHaveLength(1);
    expect(of(plan(ROOM, desk, left))).toEqual([]);
  });

  it("is off with `seatTableReachMm: null`, as W_SEAT_FACING_AWAY is", () => {
    const src = plan(ROOM, TABLE, "  furniture chair at (1700,1500) size 450x450 in r");
    expect(of(src)).toHaveLength(1);
    expect(lint(src, { ruleset: { seatTableReachMm: null } }).filter((d) => d.code === CODE)).toEqual([]);
  });

  it("is re-linted against a quoted defining-piece hint, so a pasted dining table never raises it", () => {
    // A dining room holding a chair where the table `W_ROOM_MISSING_DEFINING` would quote draws its
    // own chairs: the hint that would raise this code is not quoted (`readsFurniture`, PS2.17).
    const src = plan(
      '  room id=d at (0,0) size 5000x4500 label "Dining" uses dining',
      "  walls from rooms exterior 200 partition 100",
      "  door on d.bottom at 1500 from start width 900 swing inward",
      "  window on d.right width 1400",
      "  furniture chair at (2300,2000) size 450x450 in d",
    );
    const hint = lint(src).find((d) => d.code === "W_ROOM_MISSING_DEFINING")!.hints![0]!;
    const quoted = [...hint.matchAll(/`(furniture [^`]+)`/g)].map((m) => m[1]!);
    const pasted = src.replace(/\n}\n$/, `\n${quoted.map((q) => `  ${q}`).join("\n")}\n}\n`);
    expect(of(pasted)).toEqual([]);
  });

  it("does not renumber a later facing target when deleting a duplicate seat", () => {
    const seat = "  furniture chair at (1800,1050) size 450x450 in r";
    const target = "  furniture chair at (5150,3200) size 450x450 in r";
    const facing = "  furniture armchair at (5000,900) size 800x800 facing chair_3 in r";
    const src = plan(ROOM, TABLE, seat, target, facing);
    for (const s of [
      src,
      src.replace("5150", "5200"),
      src.replace("chair at (5150", "stool at (5150").replace("chair_3", "stool_3"),
    ]) {
      expect(compile(s).errors).toEqual([]);
      expect(compile(s.replace(seat, "")).diagnostics.map((d) => d.code)).toContain("E_FACING_TARGET");
      const [d] = of(s);
      expect(d!.fixes).toBeUndefined();
      expect(d!.hints![0]).toContain("`facing`");
      const plain = d!.hints![1]!.match(/as a `(\w+)`/)![1]!;
      const kept = s.replace("dining_table", plain);
      expect(compile(kept).errors).toEqual([]);
      expect(of(kept)).toEqual([]);
    }
    // An authored target or a target before the deletion keeps its identity.
    for (const safe of [
      src.replace(target, target.replace("furniture", "furniture id=guest")).replace("chair_3", "guest"),
      plan(ROOM, TABLE, target, seat, facing.replace("chair_3", "chair_2")),
    ]) {
      const [d] = of(safe);
      expect(d!.fixes).toHaveLength(1);
      const result = applyFixes(safe, d!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
      expect(compile(result).errors).toEqual([]);
      expect(of(result)).toEqual([]);
    }
  });

  it("does not shift an automatic id onto a later written id", () => {
    const seat = "  furniture stool at (1800,1050) size 450x450 in r";
    const chair = "  furniture chair at (5150,3200) size 450x450 in r";
    const named = "  furniture id=chair_2 armchair at (5000,900) size 800x800 in r";
    const src = plan(ROOM, TABLE, seat, chair, named);
    expect(compile(src).errors).toEqual([]);
    expect(compile(src.replace(seat, "")).diagnostics.map((d) => d.code)).toContain("E_DUP_ID");
    const [warning] = of(src);
    expect(warning!.fixes).toBeUndefined();
    expect(warning!.hints![0]).toContain("duplicate an id");
    // An earlier name makes the shifted automatic id gain an underscore.
    const suffix = plan(ROOM, TABLE.replace("id=t", "id=chair_2"), seat, chair, named.replace("chair_2", "chair_2_"));
    expect(compile(suffix).errors).toEqual([]);
    expect(compile(suffix.replace(seat, "")).diagnostics.map((d) => d.code)).toContain("E_DUP_ID");
    expect(of(suffix)[0]!.fixes).toBeUndefined();
    // Either edit alone is valid. Accepting both would move chair_4 onto chair_2.
    const second = seat.replace("1800", "2350");
    const both = plan(ROOM, TABLE, seat, second, chair, named);
    expect(compile(both).errors).toEqual([]);
    expect(compile(both.replace(seat, "")).errors).toEqual([]);
    expect(compile(both.replace(second, "")).errors).toEqual([]);
    const deleted = both.replace(seat, "").replace(second, "");
    expect(compile(deleted).diagnostics.map((d) => d.code)).toContain("E_DUP_ID");
    expect(of(both).map((d) => d.fixes)).toEqual([undefined, undefined]);
    for (const safe of [
      src.replace(chair, chair.replace("furniture", "furniture id=guest")),
      src.replace("chair_2", "guest"),
      src.replace("chair_2", "chair_2_"),
      plan(ROOM, named, seat, chair, TABLE),
    ]) {
      const [d] = of(safe);
      expect(d!.fixes).toHaveLength(1);
      const edited = applyFixes(safe, d!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
      expect(compile(edited).errors).toEqual([]);
      expect(of(edited)).toEqual([]);
    }
  });

  it("checks an open id even though its deriving statement comes first", () => {
    const seat = "  furniture stool at (1800,1050) size 450x450 in r";
    const src = plan(
      '  room id=r at (0,0) size 6000x5000 label "Dining" uses dining',
      "  room id=s right-of r size 3000x5000 uses office",
      "  walls from rooms exterior 200 partition 100 { open id=chair_2 between r and s }",
      TABLE,
      seat,
      "  furniture chair at (5150,3200) size 450x450 in r",
    );
    expect(compile(src).errors).toEqual([]);
    expect(compile(src.replace(seat, "")).diagnostics.map((d) => d.code)).toContain("E_DUP_ID");
    expect(of(src).map((d) => d.fixes)).toEqual([undefined]);
    expect(of(src)[0]!.hints![0]).toContain("duplicate an id");
    const safe = src.replace("furniture chair", "furniture id=guest chair");
    const [warning] = of(safe);
    expect(warning!.fixes).toHaveLength(1);
    const edited = applyFixes(safe, warning!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
    expect(compile(edited).errors).toEqual([]);
    expect(of(edited)).toEqual([]);
  });

  it.each([9664, 9665])("recompiles every suggested deletion with furniture and names from seed %i", (start) => {
    let seed = start;
    const pick = (n: number): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return Math.floor((seed / 2 ** 32) * n);
    };
    let applied = 0;
    for (let i = 0; i < 6; i++) {
      const seat = `  furniture ${pick(2) ? "chair" : "stool"} at (1800,1050) size 450x450 in r`;
      const count = 1 + pick(3);
      const category = ["armchair", "chair", "stool"][pick(3)]!;
      const suffix = count + 2;
      const id = `${category}_${i % 2 ? suffix + 2 + pick(10) : suffix}`;
      const src = plan(
        '  room id=r at (0,0) size 6000x5000 label "Dining" uses dining',
        "  room id=s right-of r size 3000x5000 uses office",
        `  walls from rooms exterior 200 partition 100 { open id=${id} between r and s }`,
        TABLE,
        seat,
        ...Array.from({ length: count }, (_, j) => `  furniture desk at (4000,${500 + j * 1000}) size 900x500 in r`),
        `  furniture ${category} at (5150,3200) size 450x450 in r`,
      );
      expect(compile(src).errors, src).toEqual([]);
      const deletable = compile(src.replace(seat, "")).errors.length === 0;
      const warnings = of(src);
      expect(warnings, src).toHaveLength(1);
      const edits = warnings[0]!.fixes ?? [];
      expect(edits, src).toHaveLength(deletable ? 1 : 0);
      for (const edit of edits) {
        const edited = applyFixes(src, [edit], { maxApplicability: "maybe-incorrect" }).output;
        expect(compile(edited).errors, edited).toEqual([]);
        expect(of(edited), edited).toEqual([]);
        applied++;
      }
    }
    expect(applied).toBe(3);
  });

  it("withholds a deletion that would give a chair the id of a column assigned later", () => {
    const seat = "  furniture stool at (1800,1050) size 450x450 in r";
    const column = "  column id=chair_4 at (100,100) size 200x200";
    const src = plan(
      ROOM,
      column,
      TABLE,
      seat,
      "  for i in 0..2 { furniture desk at (4000,500 + i * 1000) size 900x500 in r }",
      "  furniture chair at (5150,3200) size 450x450 in r",
    );
    expect(compile(src).errors).toEqual([]);
    expect(compile(src.replace(seat, "")).diagnostics.map((d) => d.code)).toContain("E_DUP_ID");
    expect(of(src).map((d) => d.fixes)).toEqual([undefined]);
    expect(of(src)[0]!.hints![0]).toContain("duplicate an id");
    for (const safe of [
      src.replace("chair_4", "chair_3"),
      src.replace(column, "").replace("id=t", "id=chair_4"),
      src.replace("furniture chair", "furniture id=guest chair"),
    ]) {
      const [warning] = of(safe);
      expect(warning!.fixes).toHaveLength(1);
      const edited = applyFixes(safe, warning!.fixes!, { maxApplicability: "maybe-incorrect" }).output;
      expect(compile(edited).errors).toEqual([]);
      expect(of(edited)).toEqual([]);
    }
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
    // A seat something can name is not deleted: an authored id, or an auto id a piece faces.
    const named = plan(ROOM, TABLE, "  furniture id=c chair at (1800,1050) size 450x450 in r");
    expect(of(named)[0]!.fixes).toBeUndefined();
    const faced = plan(
      ROOM,
      TABLE,
      "  furniture chair at (1800,1050) size 450x450 in r",
      "  furniture armchair at (5000,900) size 800x800 facing chair_2 in r",
    );
    expect(of(faced)).toHaveLength(1);
    expect(of(faced)[0]!.fixes).toBeUndefined();
  });
});
