/** circulation lint. */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { describe as describePlan, lint } from "../src/index.js";

/**
 * Circulation lint (ADR 0008): W_PATH_TOO_NARROW (a walk squeezes below a passable
 * width) and W_CIRCUITOUS_PATH (a room reached by a roundabout route). Advisory,
 * calibrated so the flagship studio.arch stays clean at the default profile.
 */

const STUDIO = readFileSync(new URL("../examples/studio.arch", import.meta.url), "utf8");
// TODO(EH3.4): differs from test/helpers/diag.ts in that it reads lint(), takes options, keeps an undefined code as `undefined`.
const codes = (src: string, opts?: Parameters<typeof lint>[1]) => lint(src, opts).map((d) => d.code);

describe("circulation lint", () => {
  it("keeps the flagship studio.arch clean of circulation warnings at the default profile", () => {
    const c = codes(STUDIO);
    expect(c).not.toContain("W_PATH_TOO_NARROW");
    expect(c).not.toContain("W_CIRCUITOUS_PATH");
  });

  it("trips W_PATH_TOO_NARROW on a connector narrower than the minimum", () => {
    // The graded half of the rule: a modelled clear width below the threshold. A door's
    // own width is stamped on its threshold cells, so this is where a fractional reading
    // comes from — and, at the default 300 mm body radius, the only place it can. Any
    // FURNITURE pinch that a body still fits through is by construction at least
    // 2 x 300 mm wide, which is why the case below reports a seal instead of a number.
    const src = `plan "Narrow Door" {
  units mm
  grid 100
  wall exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0)    size 4000x4000 label "Living" uses living
  room id=b at (4000,0) size 4000x4000 label "Kitchen" uses kitchen
  door id=entry at (0,2000)  width 1000 wall exterior hinge left swing in
  door id=thru  at (4000,2000) width 600 wall partition hinge left swing in
  furniture kitchen_sink at (4300,300) size 800x600 label "sink"
}`;
    const warns = lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
    expect(warns.length).toBeGreaterThanOrEqual(1);
    // Measured value, then the measured shortfall against the threshold.
    expect(warns[0]!.message).toMatch(/squeezes to \d+ mm \(\d+ mm below the 700 mm minimum\)/);
  });

  it("reports the MEASURED way in when furniture closes the only way through", () => {
    // The limit case for a furnished route: two cabinets leaving a
    // 500 mm gap no body fits through. The room drops out of `circulation.rooms[]`, which
    // is exactly how this used to go silent — a plan got CLEANER as the obstacle grew.
    // The number it reports is the 500 mm gap that is really there, measured by asking
    // which smaller body reaches the room, NOT a fabricated 0: printing a width nothing
    // in the plan has is the complaint 5.8 was filed over, and 0 is one of those.
    const src = `plan "Sealed" {
  units mm
  grid 100
  wall exterior thickness 200 { (0,0) (8000,0) (8000,4000) (0,4000) close }
  wall partition thickness 100 { (4000,0) (4000,4000) }
  room id=a at (0,0)    size 4000x4000 label "Living" uses living
  room id=b at (4000,0) size 4000x4000 label "Kitchen" uses kitchen
  door id=entry at (0,2000)  width 2000 wall exterior hinge left swing in
  opening id=gap at (4000,2000) width 2000 wall partition
  furniture cabinet at (3600,300)  size 700x1200 label "c1"
  furniture cabinet at (3600,2000) size 700x1200 label "c2"
}`;
    const warns = lint(src).filter((d) => d.code === "W_PATH_TOO_NARROW");
    expect(warns).toHaveLength(1);
    expect(warns[0]!.message).toMatch(
      /to "Kitchen" squeezes to (400|500) mm and stops there — no way in is wider, so no route reaches the room \(\d+ mm below the 700 mm minimum\)/,
    );
    // "Blocked", and the 0 mm that goes with it, is reserved for a room with no gap at
    // all — the wording must not be reachable while a real dimension exists.
    expect(warns[0]!.message).not.toContain("is blocked");
  });

  it("flags studio under the accessibility profile (wheelchair passage) that default does not", () => {
    expect(codes(STUDIO)).not.toContain("W_PATH_TOO_NARROW");
    expect(codes(STUDIO, { profile: "accessibility-advisory" })).toContain("W_PATH_TOO_NARROW");
  });

  it("honours a ruleset override for minPathClearWidthMm", () => {
    // studio's tightest room walk is ~700 mm — clean at the 700 default, flagged at 900.
    expect(codes(STUDIO, { ruleset: { minPathClearWidthMm: 900 } })).toContain("W_PATH_TOO_NARROW");
  });

  it("trips W_CIRCUITOUS_PATH only below the detour ratio (studio's bath is ~2.7×)", () => {
    expect(codes(STUDIO)).not.toContain("W_CIRCUITOUS_PATH");
    expect(codes(STUDIO, { ruleset: { maxDetourRatio: 2.0 } })).toContain("W_CIRCUITOUS_PATH");
  });

  it("names the entrance a W_CIRCUITOUS_PATH ratio is taken from (backlog C.3: one record, one route)", () => {
    // The ratio is the walk from the room's NEAREST entrance by walk over the straight line
    // from that same entrance, so the message says which door that is — on a plan with one
    // entrance (the model's header) and on one with several (the room's own `entranceId`).
    const MUSEUM = readFileSync(new URL("../examples/museum.arch", import.meta.url), "utf8");
    for (const src of [STUDIO, MUSEUM]) {
      const circ = describePlan(src).circulation!;
      const warns = lint(src, { ruleset: { maxDetourRatio: 2.0 } }).filter((d) => d.code === "W_CIRCUITOUS_PATH");
      expect(warns.length).toBeGreaterThan(0);
      const over = circ.rooms.filter((r) => r.detourRatio > 2.0);
      expect(warns.length).toBe(over.length);
      over.forEach((r, i) => {
        // The message names the entrance by the rooms it joins; the id it is measured from is in the hint.
        expect(warns[i]!.message).toMatch(/^The walk from the entrance \((the .+)\) to /);
        expect(warns[i]!.message).not.toContain(`"${r.entranceId ?? circ.entranceId}"`);
        expect(warns[i]!.hints!.join(" ")).toContain(`\`${r.entranceId ?? circ.entranceId}\``);
        expect(warns[i]!.message).toContain(`${r.detourRatio}×`);
      });
    }
    // Not vacuous: the museum has several entrances, and its circuitous rooms name one each.
    expect(describePlan(MUSEUM).access.entrances.length).toBeGreaterThan(1);
  });

  // RM-D488. By the drawing the Staff WC is 8200 mm on foot and 2800 in a straight line from the delivery door:
  // 2.93. The walk starts 125 mm in from the wall, and without them it read 3.07.
  it.each([
    "plans/plan-soundness/audits/first-contact-plans/4-cafe.arch",
    "main-entrance-fixtures/p4-cafe-delivery1100.arch",
  ])("a WC 2.93 times as far on foot is not called a detour over 3: %s", (file) => {
    const src = readFileSync(new URL(file, import.meta.url), "utf8");
    expect(describePlan(src).circulation!.rooms.find((r) => r.roomId === "r_swc")!.detourRatio).toBe(2.98);
    expect(codes(src)).not.toContain("W_CIRCUITOUS_PATH");
  });

  it("a detour reads the same wherever the plan stands on the page", () => {
    const body = `component flat() {
  wall id=s exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=p partition thickness 100 { (4000,0) (4000,4500) }
  room id=a at (0,0) size 4000x6000 label "Living" uses living
  room id=b at (4000,0) size 4000x6000 label "Bed" uses bedroom
  door id=d at (2000,0) width 1000 wall s
  opening id=o at (4000,5250) width 1100 wall p
}`;
    const ratios = (at: string) =>
      describePlan(
        `plan "P" {\n  units mm\n  ${body.replaceAll("\n", "\n  ")}\n  place flat() as f at ${at}\n}`,
      ).circulation!.rooms.map((r) => r.detourRatio);
    const home = ratios("(0,0)");
    expect(home).toHaveLength(2);
    expect(home[1]).toBeGreaterThan(1.5);
    for (const at of ["(7013,0)", "(0,4327)", "(-9000,-31000)"]) expect(ratios(at), at).toEqual(home);
  });

  it("emits no circulation warnings when the plan has no entrance", () => {
    const c = codes(`plan "Sealed" {
  units mm
  grid 100
  wall partition thickness 100 { (3000,0) (3000,3000) }
  room id=a at (0,0)    size 3000x3000 label "A"
  room id=b at (3000,0) size 3000x3000 label "B"
  door id=mid at (3000,1500) width 800 wall partition hinge left swing in
}`);
    expect(c).not.toContain("W_PATH_TOO_NARROW");
    expect(c).not.toContain("W_CIRCUITOUS_PATH");
  });
});
