/**
 * `impact()` and `arch impact` (plan-soundness PS4.2): what changed and why, what held, what
 * broke or healed, when one number changes.
 *
 * The widening drill (§7 row 4's acceptance: "the widening drill's `impact` names every moved,
 * held and broken item correctly") is pinned in full below, human report and JSON, with every
 * line's reasoning from the source written next to it. The unit cases pin the `why` chain, the
 * `held` definition and the `--set` refusal; the broke/healed case is the drill read backwards.
 */

import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import {
  applyLetOverride,
  describe,
  diffPlans,
  ERROR_CATALOG,
  impact,
  MAX_WHY_DEPTH,
  type ImpactReport,
} from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { WHOLE_PLAN, withoutCoverage } from "./helpers/impact-coverage.js";
import { withoutImpactAreas, withoutImpactRoofs } from "./helpers/keep-weak-law.js";

const REPRO = "test/plans/plan-soundness/repro";
const read = (p: string): string => readFileSync(p, "utf8");
const plan = (body: string): string => `plan "t" {\n  units mm\n  grid 50\n${body}\n}\n`;

/** `impact` of `src` against itself with `NAME` set to `value` (what `--set` runs). */
function setImpact(src: string, name: string, value: string): ImpactReport {
  const o = applyLetOverride(src, name, value);
  if (!o.ok) throw new Error(JSON.stringify(o.diagnostics));
  return impact(src, o.source);
}
const changed = (r: ImpactReport, name: string) => r.changed.find((c) => c.name === name);

// ---------------------------------------------------------------------------------------
// The widening drill: repro/widen-before.arch → repro/widen-after.arch (`let AW` 4000 → 4500)

const W_BOUNDARY =
  '"Living" and "Bed" have no wall between them: they meet along 4800 mm on the line x 4500, y 100–4900 with no wall, door or opening anywhere on it, wider than a 900 mm doorway. Through that boundary they are one space that anyone walks through, but no door or opening joins them in the plan, so routes, privacy and enclosure are read as if it were walled.';
const W_DISCONNECTED = 'Room "Bed" has no door or opening — it can\'t be entered.';
const W_OUTSIDE =
  'Room "Bed" has 2 m² of its floor outside the building\'s walls, up to 400 mm past their outer face. A room drawn past the outside wall has floor no wall encloses, usually a room resized or moved while its walls stayed put.';

suite("stair changes on the lowest storey", () => {
  const stair = "stair id=s at (1000,1000) size 900x3000 dir up";
  const a = plan(`  ${stair} rail left`);

  it("reports the resolved rail sides even though the plan diff has no stair section", () => {
    const b = a.replace("rail left", "rail right");
    expect(diffPlans(a, b)).toMatchObject({ ok: true, summary: [] });
    const r = impact(a, b, { lock: ["s"] });
    expect(r.changed).toMatchObject([{ id: "s", change: "changed", detail: "rail left → right" }]);
    expect(r.lock?.violations).toMatchObject([{ id: "s", detail: "rail left → right" }]);
    expect(impact(a, plan(`  ${stair}`)).changed[0]?.detail).toBe("rail left → unspecified");
    expect(impact(a, a.replace("left", "none")).changed[0]?.detail).toBe("rail left → none");
    expect(impact(a, a.replace("left", "left left")).changed).toEqual([]);
  });

  it("keeps a direction change visible when the stair rail changes too", () => {
    const b = a.replace("dir up rail left", "dir down rail right");
    const r = impact(a, b, { lock: ["s"] });
    const change = { id: "s", change: "changed", detail: "changed; rail left → right" };
    expect(r.changed).toMatchObject([change]);
    expect(r.lock?.violations).toMatchObject([change]);
    expect(impact(a, a.replace("dir up", "dir down")).changed[0]?.detail).toBe("changed");
  });

  it("keeps move and resize classifications and reads placed rails in plan coordinates", () => {
    expect(impact(a, a.replace("(1000,", "(1500,")).changed[0]?.change).toBe("moved");
    expect(impact(a, a.replace("900x", "950x")).changed[0]?.change).toBe("resized");
    const both = a.replace("(1000,", "(1500,").replace("left", "right");
    expect(impact(a, both).changed).toMatchObject([
      { change: "moved", detail: "moved 500 mm right; rail left → right" },
    ]);
    const turn = (how: string) =>
      plan(`  component c() { ${stair} rail left }\n  place c() as p at (5000,5000) ${how}`);
    for (const [how, detail] of [
      ["rotate 90", "rail top → bottom"],
      ["mirror x", "rail right → left"],
    ] as const) {
      const src = turn(how);
      expect(impact(src, src.replace("left", "right")).changed).toMatchObject([{ id: "p.s", detail }]);
    }
  });
});

suite("PS4.2 — the widening drill (§7 row 4 acceptance)", () => {
  const before = read(`${REPRO}/widen-before.arch`);
  const after = read(`${REPRO}/widen-after.arch`);

  it("`--set AW=4500` on widen-before is exactly widen-after", () => {
    const o = applyLetOverride(before, "AW", "4500");
    expect(o).toEqual({ ok: true, source: after, name: "AW", before: "4000", after: "4500" });
  });

  it("names every moved, held and broken item: the human report", () => {
    // Reasoning from the source, line by line:
    // - `let AW = 4000` → 4500 is the one edit.
    // - Room a is `at (0,0) size AW x 5000`: pinned at the origin, it reads AW, so it grows by
    //   500 mm on its right edge (20 m² → 22.5 m²). Its why is the let it reads.
    // - Room b is `right-of a align top gap 0`: its depends row is `on: [a]`, so it moves
    //   500 mm right with a's right edge. Its why runs b → a → AW.
    // - door_2 is `door on p at 2500` on the absolute partition p (x 4000), which did not
    //   move, so the door did not move either; but a now covers x 0–4500 and b starts at
    //   4500, so the doorway at x 4000 stands inside a and joins no two rooms (`diffPlans`:
    //   joins a and b → nothing). Its host is unchanged, so its why is the `joins` edge: a,
    //   whose growth swallowed it, → AW.
    // - Held: the two walls written at fixed coordinates that lay ON a room edge that moved
    //   (PS4.5 contacts, read on the before side). p (x 4000, y 0–5000) lay on a.right and
    //   b.left, both now at x 4500: two 500 mm gaps. The shell lay on six edges (a.top, a.left,
    //   a.bottom, b.top, b.right, b.bottom); only b.right's line moved (x 8000 → 8500), since
    //   the top and bottom edges grew or slid along y 0 and y 5000 without leaving them. Every
    //   other element that depends on something that changed did change (b on a, door_2 by
    //   joins); door_1, window_1 and the bed (`against wall shell … side left in b`, whose
    //   explicit side keeps b out of its `on`, and whose back is on the shell's face at y 100,
    //   not on b.top at y 0) depend only on the shell, which did not change.
    // - Broke (all lint, all raised on b's statement): W_BOUNDARY_NO_WALL (a and b now meet
    //   along x 4500 where no wall stands: p is at 4000); W_ROOM_DISCONNECTED (b's only door,
    //   door_2, no longer joins it); W_ROOM_OUTSIDE_SHELL (b spans x 4500–8500, 500 mm past the
    //   shell's centreline at 8000, i.e. 400 mm past its outer face; 0.4 m × 5 m = 2 m²).
    // - Healed: none. Unchanged: 1 (W_HABITABLE_NO_WINDOW on a, before and after: the window
    //   is on b's side of the shell).
    expect(impact(before, after).summary).toEqual([
      "Lets (1):",
      "  AW: 4000 → 4500",
      "Changed (3):",
      "  room a resized (20 m² → 22.5 m²; right edge +500 mm)",
      "    why: reads AW (4000 → 4500)",
      "  room b moved 500 mm right",
      "    why: on a (resized) ← reads AW (4000 → 4500)",
      "  door door_2 re-hosted: joins a and b → nothing",
      "    why: joins a (resized) ← reads AW (4000 → 4500)",
      "Held (2):",
      "  wall p stayed at x 4000 while a.right / b.left moved to x 4500 (500 mm)",
      "  wall shell stayed at x 8000 while b.right moved to x 8500 (500 mm)",
      "Broke (3):",
      `  W_BOUNDARY_NO_WALL on b: ${W_BOUNDARY}`,
      `  W_ROOM_DISCONNECTED on b: ${W_DISCONNECTED}`,
      `  W_ROOM_OUTSIDE_SHELL on b: ${W_OUTSIDE}`,
      "Healed (0): none",
      "Unchanged diagnostics: 2", // RM9.347 adds the same bed at a window on both sides.
    ]);
  });

  it("the JSON report, field for field", () => {
    const { summary: _s, ...json } = impact(before, after);
    expect(json).toEqual({
      ok: true,
      coverage: WHOLE_PLAN,
      lets: [{ name: "AW", before: "4000", after: "4500" }],
      changed: [
        {
          name: "a",
          id: "a",
          kind: "room",
          change: "resized",
          detail: "resized (20 m² → 22.5 m²; right edge +500 mm)",
          why: [{ via: "param", name: "AW", change: "4000 → 4500" }],
          root: "let",
          // RM9.46: `describe()`'s area and net area on each side.
          area_m2: { before: 20, after: 22.5, delta: 2.5 },
          net_area_m2: { before: 18.48, after: 20.64, delta: 2.16 },
        },
        {
          name: "b",
          id: "b",
          kind: "room",
          change: "moved",
          detail: "moved 500 mm right",
          why: [
            { via: "on", name: "a", change: "resized" },
            { via: "param", name: "AW", change: "4000 → 4500" },
          ],
          root: "let",
          // A move keeps the gross area; the net one reads the walls it now meets.
          area_m2: { before: 20, after: 20, delta: 0 },
          net_area_m2: { before: 18.48, after: 18.32, delta: -0.16 },
        },
        {
          name: "door_2",
          id: "door_2",
          kind: "door",
          change: "rehosted",
          detail: "re-hosted: joins a and b → nothing",
          why: [
            { via: "joins", name: "a", change: "resized" },
            { via: "param", name: "AW", change: "4000 → 4500" },
          ],
          root: "let",
        },
      ],
      held: [
        {
          name: "p",
          id: "p",
          kind: "wall",
          because: [
            {
              via: "contact",
              name: "a.right",
              change: "moved 500 mm right",
              contact: { room: "a", edge: "right", axis: "x", stayed_mm: 4000, moved_to_mm: 4500, gap_mm: 500 },
            },
            {
              via: "contact",
              name: "b.left",
              change: "moved 500 mm right",
              contact: { room: "b", edge: "left", axis: "x", stayed_mm: 4000, moved_to_mm: 4500, gap_mm: 500 },
            },
          ],
        },
        {
          name: "shell",
          id: "shell",
          kind: "wall",
          because: [
            {
              via: "contact",
              name: "b.right",
              change: "moved 500 mm right",
              contact: { room: "b", edge: "right", axis: "x", stayed_mm: 8000, moved_to_mm: 8500, gap_mm: 500 },
            },
          ],
        },
      ],
      diagnostics: {
        broke: [
          { code: "W_BOUNDARY_NO_WALL", severity: "warning", element: "b", message: W_BOUNDARY, channel: "lint" },
          { code: "W_ROOM_DISCONNECTED", severity: "warning", element: "b", message: W_DISCONNECTED, channel: "lint" },
          { code: "W_ROOM_OUTSIDE_SHELL", severity: "warning", element: "b", message: W_OUTSIDE, channel: "lint" },
        ],
        healed: [],
        unchanged_count: 2,
      },
      totals: {
        area_m2: { before: 40, after: 42.5, delta: 2.5 },
        net_area_m2: { before: 36.96, after: 38.96, delta: 2 },
      },
    });
  });

  it("broke/healed: the drill read backwards heals exactly what it broke", () => {
    // Narrowing a back to 4000 removes the three warnings the widening introduced (a change
    // that removes a W_ code) and adds none; the unchanged count is the same one warning.
    const back = impact(after, before);
    expect(back.diagnostics.broke).toEqual([]);
    expect(back.diagnostics.healed.map((d) => `${d.code} ${d.element}`)).toEqual([
      "W_BOUNDARY_NO_WALL b",
      "W_ROOM_DISCONNECTED b",
      "W_ROOM_OUTSIDE_SHELL b",
    ]);
    expect(back.diagnostics.unchanged_count).toBe(2);
    expect(back.changed.map((c) => `${c.name} ${c.change}`)).toEqual(["a resized", "b moved", "door_2 rehosted"]);
  });
});

// ---------------------------------------------------------------------------------------
// The studio drill: examples/studio.arch with r_living widened by 500 mm. Studio has no `let`
// (every number is written in place), so the drill compares two sources (`--against`).

suite("PS4.2 — the studio widening drill (`--against`)", () => {
  const before = read("examples/studio.arch");
  const after = before.replace("size 4000x6000", "size 4500x6000");

  it("has no `let` to set, so --set refuses and names the alternative", () => {
    const o = applyLetOverride(before, "W", "4500");
    expect(o.ok).toBe(false);
    if (o.ok) return;
    expect(o.diagnostics.map((d) => d.code)).toEqual(["E_SET_OVERRIDE"]);
    expect(o.diagnostics[0]!.hints).toEqual([
      "This plan has no top-level `let`; compare two files with `--against old.arch` instead.",
    ]);
  });

  it("the human report", () => {
    // Reasoning from the source:
    // - r_living `at (0,0) size 4000x6000` → 4500x6000: its own statement was edited; it grows
    //   500 mm on its right edge (24 m² → 27 m²).
    // - o_living `at (4000,3700) … wall partition`: the partition and the opening are written
    //   absolutely and did not move, but x 4000 is now inside r_living (0–4500), so the opening
    //   joins only r_hall (was r_living and r_hall). It records no dependency on r_living, so
    //   the chain is the `joins` edge to r_living, whose statement was edited.
    // - Held: the x 4000 partition (`partition_2`, written at fixed coordinates), which lay on
    //   r_living's right edge (PS4.5 contacts) and stayed at x 4000 while that edge moved to
    //   4500. Nothing in studio depends on r_living by name (only the WC reads r_bath). The
    //   rest that should have followed (r_bed, r_hall, r_bath, the d_bath door) does not lie on
    //   an edge that moved (r_bed.left and the rest are where they were), so its breakage is
    //   under Broke. The shell lay on r_living's top, left and bottom edges, whose lines did not
    //   move; the kitchen run's backs are at y 250, off r_living.top.
    // - Broke: W_ROOM_OVERLAP on r_bed, r_hall and r_bath (r_living now covers x 4000–4500 of
    //   each; raised by the resolver, `compile` channel, on the second room's statement);
    //   the rest by lint: W_ROOM_UNREACHABLE on the same three (the
    //   living↔hall opening no longer joins living, and the entrance d_main opens into
    //   living); W_CONNECTOR_AMBIGUOUS on o_living (one side spans living and hall) and on
    //   d_bath (at x 4600 ± 400 its 4200–4500 stretch now borders living on both faces).
    // - Healed: none. Both versions declare a scale without paper.
    const r = impact(before, after);
    const msg = (code: string, el: string) =>
      r.diagnostics.broke.find((d) => d.code === code && d.element === el)?.message;
    expect(r.summary).toEqual([
      "Changed (2):",
      "  opening o_living re-hosted: joins r_living and r_hall → r_hall",
      "    why: joins r_living (resized); that statement was edited",
      "  room r_living resized (24 m² → 27 m²; right edge +500 mm)",
      "    why: its own statement was edited",
      "Held (1):",
      "  wall partition_2 stayed at x 4000 while r_living.right moved to x 4500 (500 mm)",
      "Broke (8):",
      `  W_CONNECTOR_AMBIGUOUS on d_bath: ${msg("W_CONNECTOR_AMBIGUOUS", "d_bath")}`,
      `  W_CONNECTOR_AMBIGUOUS on o_living: ${msg("W_CONNECTOR_AMBIGUOUS", "o_living")}`,
      '  W_ROOM_OVERLAP on r_bath: Rooms "Living / Kitchen" and "Bath" overlap',
      '  W_ROOM_UNREACHABLE on r_bath: Room "Bath" can\'t be reached from the entrance.',
      '  W_ROOM_OVERLAP on r_bed: Rooms "Living / Kitchen" and "Bedroom" overlap',
      '  W_ROOM_UNREACHABLE on r_bed: Room "Bedroom" can\'t be reached from the entrance.',
      '  W_ROOM_OVERLAP on r_hall: Rooms "Living / Kitchen" and "Hall" overlap',
      '  W_ROOM_UNREACHABLE on r_hall: Room "Hall" can\'t be reached from the entrance.',
      "Healed (0): none",
      "Unchanged diagnostics: 1",
    ]);
    expect(msg("W_CONNECTOR_AMBIGUOUS", "d_bath")).toContain('one side spans "Living / Kitchen" (250 mm) and "Hall"');
    expect(msg("W_CONNECTOR_AMBIGUOUS", "o_living")).toContain('the other side opens into "Living / Kitchen"');
  });

  it("the JSON report", () => {
    const { summary: _s, diagnostics, ...json } = impact(before, after);
    expect(json).toEqual({
      ok: true,
      coverage: WHOLE_PLAN,
      lets: [],
      changed: [
        {
          name: "o_living",
          id: "o_living",
          kind: "opening",
          change: "rehosted",
          detail: "re-hosted: joins r_living and r_hall → r_hall",
          why: [{ via: "joins", name: "r_living", change: "resized" }],
          root: "edited",
        },
        {
          name: "r_living",
          id: "r_living",
          kind: "room",
          change: "resized",
          detail: "resized (24 m² → 27 m²; right edge +500 mm)",
          why: [],
          root: "edited",
          area_m2: { before: 24, after: 27, delta: 3 },
          net_area_m2: { before: 22.33, after: 24.85, delta: 2.52 },
        },
      ],
      held: [
        {
          name: "partition_2",
          id: "partition_2",
          kind: "wall",
          because: [
            {
              via: "contact",
              name: "r_living.right",
              change: "moved 500 mm right",
              contact: { room: "r_living", edge: "right", axis: "x", stayed_mm: 4000, moved_to_mm: 4500, gap_mm: 500 },
            },
          ],
        },
      ],
      totals: {
        // The widened strip overlaps the three neighbouring rooms inside the same shell.
        area_m2: { before: 42, after: 42, delta: 0 },
        net_area_m2: { before: 38.29, after: 38.29, delta: 0 },
      },
    });
    expect(diagnostics.healed).toEqual([]);
    expect(diagnostics.unchanged_count).toBe(1);
    expect(diagnostics.broke.map((d) => [d.code, d.element, d.severity, d.channel])).toEqual([
      ["W_CONNECTOR_AMBIGUOUS", "d_bath", "warning", "lint"],
      ["W_CONNECTOR_AMBIGUOUS", "o_living", "warning", "lint"],
      ["W_ROOM_OVERLAP", "r_bath", "warning", "compile"],
      ["W_ROOM_UNREACHABLE", "r_bath", "warning", "lint"],
      ["W_ROOM_OVERLAP", "r_bed", "warning", "compile"],
      ["W_ROOM_UNREACHABLE", "r_bed", "warning", "lint"],
      ["W_ROOM_OVERLAP", "r_hall", "warning", "compile"],
      ["W_ROOM_UNREACHABLE", "r_hall", "warning", "lint"],
    ]);
  });
});

// ---------------------------------------------------------------------------------------
// why chains

suite("PS4.2 — why chains", () => {
  const twoRooms = (extra: string) =>
    plan(`  let W = 3000
  room id=a at (0,0) size W x 3000 label "A"
  room id=b right-of a align top gap 0 size 3000x3000 label "B"
${extra}`);

  it("a door `between A and B` whose room moved: why = [door → room → let]", () => {
    const r = setImpact(
      twoRooms(`  walls from rooms exterior 200 partition 100
  door id=d between a and b at 1000 from start width 800`),
      "W",
      "3500",
    );
    // d's row: on [a, b], host the derived a|b partition. a (resized) is the first changed
    // id in `on`, and a reads W.
    expect(changed(r, "d")).toMatchObject({
      change: "moved",
      detail: "moved 500 mm right",
      why: [
        { via: "on", name: "a", change: "resized" },
        { via: "param", name: "W", change: "3000 → 3500" },
      ],
      root: "let",
    });
    // The derived partition is named by its rooms, never `a|b`.
    expect(changed(r, 'the partition between "a" and "b"')).toMatchObject({ derived: true, change: "moved" });
    expect(JSON.stringify(r)).not.toContain("a|b");
  });

  it("a piece `against wall` on a derived wall whose room grew: why runs through the host", () => {
    const r = setImpact(
      twoRooms(`  walls from rooms exterior 200 partition 100 { open between a and b }
  furniture id=k counter against wall exterior segment 1 offset 1500 side right size 600x600 in b`),
      "W",
      "3500",
    );
    // `side right` is written, so `in b` does not enter k's `on`: its only dependency is the
    // ring it backs onto (hostWallId, a derived wall), whose row is on [a, b].
    expect(changed(r, "k")).toMatchObject({
      change: "moved",
      why: [
        { via: "host", name: "the exterior wall derived from the rooms", change: "resized" },
        { via: "on", name: "a", change: "resized" },
        { via: "param", name: "W", change: "3000 → 3500" },
      ],
      root: "let",
    });
    // The derived `open between` opening is named by its clause, never `a|b:open`.
    expect(changed(r, "opening between a and b")).toMatchObject({ derived: true, change: "moved" });
    expect(JSON.stringify(r)).not.toContain(":open");
  });

  it("a `let`-driven position, and a `let` read through another `let`", () => {
    const src = plan(`  let W = 3000
  let X = W + 500
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  room id=a at (0,0) size 3000x3000 label "A"
  furniture id=t table at (X, 4000) size 800x800`);
    const r = setImpact(src, "W", "3500");
    // X's text is unchanged, but it reads W, so it is a changed let too, and t's chain runs
    // t → X → W.
    expect(r.lets).toEqual([
      { name: "W", before: "3000", after: "3500" },
      { name: "X", before: "W + 500", after: "W + 500", reads: ["W"] },
    ]);
    expect(changed(r, "t")).toMatchObject({
      kind: "furniture",
      change: "moved",
      detail: "moved 500 mm right",
      why: [
        { via: "param", name: "X", change: "reads W" },
        { via: "param", name: "W", change: "3000 → 3500" },
      ],
      root: "let",
    });
  });

  it("a `let`-driven route point: why = [route → let], not an edit (its point spans are position, not content)", () => {
    const src = plan(`  let x = 1000
  room id=a at (0,0) size 4000x3000 label "A"
  route id=r ped (0,0) (x,0) (x,2000)`);
    // `--set x=20000` writes five digits for four, so every byte after it moves, the route's points too.
    expect(changed(setImpact(src, "x", "20000"), "r")).toMatchObject({
      kind: "route",
      why: [{ via: "param", name: "x", change: "1000 → 20000" }],
      root: "let",
    });
  });

  it("chains are bounded by a count and a cycle terminates", () => {
    expect(MAX_WHY_DEPTH).toBe(32);
    // A relational chain longer than the bound: r0 reads W; r(i) is right-of r(i-1).
    const n = MAX_WHY_DEPTH + 5;
    const rooms = Array.from({ length: n }, (_, i) =>
      i === 0
        ? "  room id=r0 at (0,0) size W x 1000"
        : `  room id=r${i} right-of r${i - 1} align top gap 0 size 1000x1000`,
    ).join("\n");
    const r = setImpact(plan(`  let W = 1000\n${rooms}`), "W", "1500");
    const last = changed(r, `r${n - 1}`)!;
    expect(last.why).toHaveLength(MAX_WHY_DEPTH);
    expect(last.truncated).toBe(true);
    expect(changed(r, "r1")!.why.map((s) => s.name)).toEqual(["r0", "W"]);
  });
});

// ---------------------------------------------------------------------------------------
// held

suite("PS4.2 — held", () => {
  const src = plan(`  let W = 3000
  wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
  wall id=w partition thickness 100 { (W,0) (W,3000) }
  room id=a at (0,0) size W x 3000 label "A"
  room id=c at (0,3000) size min(W, 3000) x 3000 label "C"
  door id=dw on w at 1000 width 800`);
  const r = setImpact(src, "W", "3500");

  it("a room that reads the changed let but is pinned `at (x,y)`: resized, not held", () => {
    expect(changed(r, "a")).toMatchObject({ change: "resized", root: "let" });
    expect(r.held.map((h) => h.name)).not.toContain("a");
  });

  it("a door `at <mm>` on a wall that moved: moved with it, not held", () => {
    // `door on w at 1000` measures from w's start, and w is `(W,0) (W,3000)`.
    expect(changed(r, "dw")).toMatchObject({
      change: "moved",
      detail: "moved 500 mm right",
      why: [
        { via: "host", name: "w", change: "moved 500 mm right" },
        { via: "param", name: "W", change: "3000 → 3500" },
      ],
    });
    expect(r.held.map((h) => h.name)).not.toContain("dw");
  });

  it("a genuine held element: a room whose read of W is absorbed by `min(W, 3000)`", () => {
    // c reads W, W went 3000 → 3500, and c did not change: min(3500, 3000) is still 3000. Its
    // dependency changed and it stayed, which is exactly the question `held` asks the author:
    // should c have followed a? (Here the clamp says no; a wall written to follow a room and
    // forgotten would say yes.)
    expect(r.held).toEqual([
      { name: "c", id: "c", kind: "room", because: [{ via: "param", name: "W", change: "3000 → 3500" }] },
    ]);
    expect(changed(r, "c")).toBeUndefined();
  });

  it("a door on an edge that did not move, of a room that did, is held", () => {
    // `door on a.left`: a grew to the right, its left edge stayed; the door depends on a and
    // on the derived ring, both changed, and it rightly stayed. Held is a question, not a fault.
    const s = plan(`  let W = 3000
  room id=a at (0,0) size W x 3000 label "A"
  room id=b right-of a align top gap 0 size 3000x3000 label "B"
  walls from rooms exterior 200 partition 100 { open between a and b }
  door id=e on a.left at 1500 from start width 900`);
    expect(setImpact(s, "W", "3500").held).toEqual([
      {
        name: "e",
        id: "e",
        kind: "door",
        because: [
          { via: "on", name: "a", change: "resized" },
          { via: "host", name: "the exterior wall derived from the rooms", change: "resized" },
        ],
      },
    ]);
  });

  it("a relabel does not make a dependant held", () => {
    const a = plan(`  room id=a at (0,0) size 3000x3000 label "A"
  room id=b right-of a align top gap 0 size 3000x3000 label "B"`);
    const r2 = impact(a, a.replace('label "A"', 'label "Alpha"'));
    expect(r2.changed.map((c) => `${c.name} ${c.change} ${c.root}`)).toEqual(["a relabeled edited"]);
    expect(r2.held).toEqual([]);
  });

  it.each([
    ["floor", " floor boards 150 x 1200"],
    ["uses", " uses kitchen"],
    ["label position", " at (1000,1000)"],
  ])("a relabel together with a new %s says so and holds what the other change alone holds (RM9.458)", (_, more) => {
    const src = (label: string, rest: string) =>
      plan(`  room id=a at (0,0) size 3000x3000 label "${label}"${rest}
  room id=b right-of a align top gap 0 size 3000x3000 label "B"
  furniture id=t table in a anchor top-left size 800x800`);
    const alone = impact(src("A", ""), src("A", more));
    const both = impact(src("A", ""), src("Alpha", more));
    const [row] = both.changed;
    expect(both.changed).toHaveLength(1);
    expect([row!.name, row!.change, row!.detail, row!.root]).toEqual([
      "a",
      "relabeled",
      'relabeled "Alpha"; its other fields changed',
      "edited",
    ]);
    expect(both.held.map((h) => h.name)).toEqual(["b", "t"]);
    expect(both.held).toEqual(alone.held);
  });

  it("a room relabeled together with another change is held against, never named as why a move happened", () => {
    const src = (label: string, x: number) =>
      plan(`  let X = ${x}
  room id=a at (0,0) size 3000x3000 label "${label}"${label === "A" ? "" : " floor tile"}
  dim (a.left, X) -> (a.right, X) offset 300`);
    const dim = impact(src("A", 4000), src("Alpha", 4500)).changed.find((c) => c.kind === "dim")!;
    expect([dim.why, dim.root]).toEqual([[{ via: "param", name: "X", change: "4000 → 4500" }], "let"]);
  });
});

suite("RM9.458 — rooms in a strip say why they changed", () => {
  const src = (b: string, gap = "100", more = "", x = 3000) =>
    plan(`  let X = ${x}
  strip right at (0,0) gap ${gap} height 3000 {
    room id=a size ${b}
    ${more}
    room id=b size 2000
    room id=c size 2000x2500
  }`);
  const rows = (before: string, after: string) => {
    const r = impact(before, after);
    expect(r.ok).toBe(true);
    return r.changed.map((c) => [c.name, c.change, c.why.map((w) => `${w.via} ${w.name}`), c.root]);
  };

  it("a parameter: the chain runs along the strip to the `let`", () => {
    expect(rows(src("X"), src("X", "100", "", 3500))).toEqual([
      ["a", "resized", ["param X"], "let"],
      ["b", "moved", ["on a", "param X"], "let"],
      ["c", "moved", ["on b", "on a", "param X"], "let"],
    ]);
  });

  it("a number: the room edited, and the rooms after it follow", () => {
    expect(rows(src("3000"), src("3500"))).toEqual([
      ["a", "resized", [], "edited"],
      ["b", "moved", ["on a"], "edited"],
      ["c", "moved", ["on b", "on a"], "edited"],
    ]);
  });

  it("the strip's own gap: every room after the first was edited", () => {
    expect(rows(src("3000"), src("3000", "200"))).toEqual([
      ["b", "moved", [], "edited"],
      ["c", "moved", [], "edited"],
    ]);
  });

  it("a room put between two others is what the next one moved for", () => {
    expect(rows(src("3000"), src("3000", "100", "room id=n size 1000"))).toEqual([
      ["b", "moved", [], "edited"],
      ["c", "moved", ["on b"], "edited"],
      ["n", "added", [], "edited"],
    ]);
  });

  it("a room that stays beside one that grew is held, as a relational room is", () => {
    const r = impact(src("3000"), src("3000x3500"));
    expect(r.changed.map((c) => c.name)).toEqual(["a"]);
    expect(r.held).toEqual([
      { name: "b", id: "b", kind: "room", because: [{ via: "on", name: "a", change: "resized" }] },
    ]);
  });
});

// ---------------------------------------------------------------------------------------
// --set refusals, and a side that does not resolve

suite("PS4.2 — `--set` refuses with E_SET_OVERRIDE", () => {
  const src = plan(`  let W = 3000
  let f(n) = n * 2
  let R = 1
  R = 2
  component c(Q) { let INNER = 1 room at (0,0) size Q x 1000 }
  room id=a at (0,0) size W x 3000`);
  const code = (name: string, value = "1") => {
    const o = applyLetOverride(src, name, value);
    return o.ok ? "ok" : o.diagnostics.map((d) => d.code).join(",");
  };

  it("the catalog example is executed and raises its code", () => {
    const example = ERROR_CATALOG.E_SET_OVERRIDE!.example;
    const o = applyLetOverride(plan(example), "D", "4500");
    expect(o.ok).toBe(false);
    if (!o.ok) {
      expect(o.diagnostics.map((d) => d.code)).toEqual(["E_SET_OVERRIDE"]);
      expect(o.diagnostics[0]!.message).toBe('`--set D=…`: "D" is not a top-level `let` of this plan');
    }
  });

  it("NAME absent (with a did-you-mean), a value-function, reassigned, or inside a component", () => {
    const o = applyLetOverride(src, "WW", "1");
    expect(o.ok ? [] : o.diagnostics[0]!.hints).toEqual(['Did you mean "W"?', "The top-level lets are: R, W, f."]);
    expect(code("f")).toBe("E_SET_OVERRIDE");
    expect(code("R")).toBe("E_SET_OVERRIDE");
    expect(code("INNER")).toBe("E_SET_OVERRIDE");
    expect(code("Q")).toBe("E_SET_OVERRIDE");
    expect(code("W")).toBe("ok");
  });

  it("a value that is not one numeric literal", () => {
    expect(code("W", "W*2")).toBe("E_SET_OVERRIDE");
    expect(code("W", "abc")).toBe("E_SET_OVERRIDE");
    expect(code("W", "1 2")).toBe("E_SET_OVERRIDE");
    for (const v of ["4500", "4.5m", "450cm", "-200"]) expect(code("W", v)).toBe("ok");
  });

  it("replaces only the expression text, unit as written", () => {
    const o = applyLetOverride(src, "W", "3.5m");
    expect(o.ok && o.source).toBe(src.replace("let W = 3000", "let W = 3.5m"));
  });

  it("a side that does not resolve: nothing compared, its errors under broke", () => {
    const good = plan("  room id=a at (0,0) size 3000x3000");
    const bad = plan("  room id=a at (0,0) size 0x3000");
    const r = impact(good, bad);
    expect(r.ok).toBe(false);
    expect(r.changed).toEqual([]);
    // An unresolved side has no elements to key by, so its errors carry no element.
    expect(r.diagnostics.broke.map((d) => [d.code, d.element, d.channel])).toEqual([
      ["E_ROOM_SIZE", undefined, "compile"],
    ]);
    expect(r.summary[0]).toMatch(/^Not compared/);
  });

  it("is deterministic: the same inputs give the same bytes", () => {
    const a = read(`${REPRO}/widen-before.arch`);
    const b = read(`${REPRO}/widen-after.arch`);
    expect(JSON.stringify(impact(a, b))).toBe(JSON.stringify(impact(a, b)));
  });
});

// ---------------------------------------------------------------------------------------
// The CLI

function run(args: string[]): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args);
}

suite("PS4.2 — `arch impact`", () => {
  const before = `${REPRO}/widen-before.arch`;

  it("--set prints the drill report and exits 0", async () => {
    const r = await run(["impact", before, "--set", "AW=4500"]);
    expect(r.status).toBe(0);
    const lines = r.stdout.trimEnd().split("\n");
    expect(lines[0]).toBe("AW: 4000 → 4500");
    expect(lines.slice(1)).toEqual(impact(read(before), read(`${REPRO}/widen-after.arch`)).summary);
  });

  it("prints the automatic id refusal and preserves a checked lock when rereading long place parameters", async () => {
    // The CLI has no plugin input. Reach the same refusal through 500 place
    // calls per draft whose two 2500-character names differ at the last letter.
    const dir = mkdtempSync(join(tmpdir(), "arch-impact-"));
    const file = join(dir, "main.arch");
    const bay = (last: string) => `component bay(${"p".repeat(2499)}${last}) { column at (0,0) size 200x200 }`;
    const calls = Array.from({ length: 500 }, (_, i) => `place bay(0) as p${i} at (0,0)`).join("\n");
    writeFileSync(
      join(dir, "kit.arch"),
      plan(`${bay("a")}\ncomponent row() {\n${calls}\n}\ncolumn at (500,0) size 200x200`),
    );
    writeFileSync(
      file,
      plan(`import "kit.arch": row
import "kit.arch" as kit
${bay("b")}
column id=post at (0,0) size 200x200
kit()`),
    );
    const args = ["impact", file, "--against", file, "--lock", "post"];
    const human = await run(args);
    expect(human.status).toBe(0);
    expect(human.stdout).toContain("Automatic ids undecided (comparison budget exhausted)");
    const json = await run([...args, "--json"]);
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout)).toMatchObject({
      ok: true,
      id_deltas: { status: "undecided", reason: "budget" },
      coverage: { id_deltas: { status: "not_compared", reason: "budget" } },
      lock: { ok: true, checked: true },
    });
  }, 30_000);

  it("--json carries the set and the whole report; --against gives the same sections", async () => {
    const j = JSON.parse((await run(["impact", before, "--set", "AW=4500", "--json"])).stdout);
    expect(j.ok).toBe(true);
    expect(j.set).toEqual({ name: "AW", before: "4000", after: "4500" });
    const dir = mkdtempSync(join(tmpdir(), "arch-impact-"));
    const old = join(dir, "old.arch");
    writeFileSync(old, read(before), "utf8");
    const k = JSON.parse((await run(["impact", `${REPRO}/widen-after.arch`, "--against", old, "--json"])).stdout);
    expect(k.set).toBeUndefined();
    const { set: _set, ...rest } = j;
    expect(k).toEqual(rest);
  });

  it("a refused --set exits 2 with E_SET_OVERRIDE; usage errors exit 3", async () => {
    const r = await run(["impact", before, "--set", "NOPE=1", "--json"]);
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).diagnostics[0].code).toBe("E_SET_OVERRIDE");
    expect((await run(["impact", before])).status).toBe(3);
    expect((await run(["impact", before, "--set", "AW=1", "--against", before])).status).toBe(3);
    expect((await run(["impact", before, "--set", "AW"])).status).toBe(3);
  });

  it("--against resolves each file's imports against its own directory (red team N4)", async () => {
    // old.arch sits in another directory and imports a sibling module that exists only there.
    // Resolved against the new file's directory it would fail to import, and nothing would be
    // compared; resolved against its own, both sides resolve.
    const lib = `plan "lib" {\n  units mm\n  component bed(x, y) {\n    furniture bed at (x, y) size 1500x2000\n  }\n}\n`;
    const body = (bedX: number) =>
      `plan "t" {\n  units mm\n  import "lib.arch": bed\n  wall id=s exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }\n  room id=r at (0,0) size 4000x4000 label "Bed"\n  door on s at 500 width 900\n  bed(${bedX}, 300)\n}\n`;
    const oldDir = mkdtempSync(join(tmpdir(), "arch-impact-old-"));
    const newDir = mkdtempSync(join(tmpdir(), "arch-impact-new-"));
    writeFileSync(join(oldDir, "lib.arch"), lib, "utf8");
    writeFileSync(join(newDir, "lib.arch"), lib.replace("1500x2000", "1600x2000"), "utf8");
    writeFileSync(join(oldDir, "old.arch"), body(300), "utf8");
    writeFileSync(join(newDir, "new.arch"), body(300), "utf8");
    const j = JSON.parse(
      (await run(["impact", join(newDir, "new.arch"), "--against", join(oldDir, "old.arch"), "--json"])).stdout,
    );
    expect(j.ok).toBe(true);
    // The only difference is the sibling module each file imports: the bed is 100 mm wider.
    expect(j.changed.map((c: { kind: string; change: string }) => `${c.kind} ${c.change}`)).toEqual([
      "furniture resized",
    ]);
  });
});

// ---------------------------------------------------------------------------------------
// Red team round 1, B1: a door's width is not its host wall's geometry

suite("PS4.2 — a wider door does not change its wall (red team B1)", () => {
  const src = read("examples/parametric.arch");

  it("`--set DOOR=1100`: the three doors widen because they read DOOR; no wall changes, nothing held", () => {
    // Each `door … width DOOR wall exterior` reads DOOR directly. The wall it stands in keeps its
    // points, arcs and thickness (its cut list is the door's business, not the wall's), so no
    // wall is changed, and the windows on those walls depend on nothing that changed.
    const r = setImpact(src, "DOOR", "1100");
    expect(r.summary).toEqual([
      "Lets (1):",
      "  DOOR: 900 → 1100",
      "Changed (3):",
      "  door door_1 width 900 mm → 1100 mm",
      "    why: reads DOOR (900 → 1100)",
      "  door door_2 width 900 mm → 1100 mm",
      "    why: reads DOOR (900 → 1100)",
      "  door door_3 width 900 mm → 1100 mm",
      "    why: reads DOOR (900 → 1100)",
      "Held (0): none",
      "Broke (0): none",
      "Healed (0): none",
      "Unchanged diagnostics: 0", // was 1: W_SCALE_WITHOUT_PAPER, gone since parametric declares `paper`
    ]);
  });

  it("`--set WIN=1800`: the windows widen; no door is held", () => {
    const r = setImpact(src, "WIN", "1800");
    expect(r.changed.map((c) => `${c.name} ${c.change} ${c.why.map((s) => s.name).join(">")} ${c.root}`)).toEqual([
      "window_1 resized WIN let",
      "window_2 resized WIN let",
      "window_3 resized WIN let",
    ]);
    expect(r.held).toEqual([]);
  });

  it("the chain prefers an edge that reaches a root over an earlier one that dead-ends", () => {
    // b is `right-of u.r` (on, first in order) and reads W (param). The edit is made with
    // `--against` so that u.r moves while its own statement and its place's `at` are
    // unchanged: the place `at (X, 0)` reads X, and X is the only edited `let`. Read through
    // the place, u.r's chain reaches X; b's first edge (on u.r) reaches it too. To make the
    // first edge dead-end, the place is edited to a literal, which no `let` explains, and u.r
    // has no statement of its own that changed: its chain ends `unexplained`, so b must take
    // its second edge, `reads W`.
    const src = plan(`  let W = 3000
  component unit() {
    room id=r at (0,0) size 3000x3000 label "R"
  }
  place unit() as u at (0, 0)
  room id=b right-of u.r align top gap 0 size W x 3000 label "B"`);
    const after = src.replace("at (0, 0)", "at (500, 0)").replace("let W = 3000", "let W = 3500");
    const r = impact(src, after);
    expect(changed(r, "u.r")).toMatchObject({ change: "moved", why: [], root: "unexplained" });
    expect(changed(r, "b")).toMatchObject({
      why: [{ via: "param", name: "W", change: "3000 → 3500" }],
      root: "let",
    });
  });

  it("an instance's elements follow its `place … at` (red team N1)", () => {
    const src = plan(`  let X = 0
  component unit() {
    room id=r at (0,0) size 3000x3000 label "R"
  }
  place unit() as u at (X, 0)`);
    expect(changed(setImpact(src, "X", "500"), "u.r")).toMatchObject({
      change: "moved",
      why: [{ via: "param", name: "X", change: "0 → 500" }],
      root: "let",
    });
  });

  it("a `place` argument reaches only the elements that read its parameter (red team B2)", () => {
    // terrace-row.arch: `place unit(W1, DEPTH, 1) as u1 …`, four times. DEPTH is the `d`
    // argument. Inside `unit`, the shell, the front door, the living-side windows and `FRONT`
    // (`d - BACK - HALLD`, read by the living room) read `d`; `room id=bed at (0,0) size BEDW x
    // BACK` reads only BEDW (`w - BATHW`) and BACK (4000), neither of which reads d, so the bed
    // room does not depend on DEPTH and must not be held by it.
    const r = setImpact(read("examples/terrace-row.arch"), "DEPTH", "9900");
    // CV11-examples (was 30): each unit's two new galley counters (`c_land_a`, `c_land_b`) are held
    // as its sink and stove are, through the living room and the shell they stand against.
    expect(r.held).toHaveLength(38);
    expect(r.held.map((h) => h.name)).not.toContain("u1.bed");
    expect(changed(r, "u1.bed")).toBeUndefined();
    expect(r.changed.filter((c) => c.root === "unexplained")).toEqual([]);
  });

  it("two instances of one component: an argument reaches only its own instance (red team B2)", () => {
    // p's `w` is A, q's is B. Setting A moves p.r and leaves q.r alone: q.r reads `w`, but its
    // `w` is B, which did not change, so it is neither changed nor held.
    const src = plan(`  let A = 3000
  let B = 3000
  component unit(w) {
    room id=r at (0,0) size w x 3000 label "R"
  }
  place unit(A) as p at (0, 0)
  place unit(B) as q at (10000, 0)`);
    const r = setImpact(src, "A", "3500");
    expect(changed(r, "p.r")).toMatchObject({
      change: "resized",
      why: [{ via: "param", name: "A", change: "3000 → 3500" }],
      root: "let",
    });
    expect(changed(r, "q.r")).toBeUndefined();
    expect(r.held).toEqual([]);
  });

  it("a loop-local `let` reading the changed one explains what reads it (red team N1)", () => {
    // parametric.arch: `for i in 0..COUNT { let x = i * W … furniture bed at (x + 300, 300) … }`.
    const r = setImpact(read("examples/parametric.arch"), "W", "4500");
    expect(changed(r, "bed_3")).toMatchObject({
      change: "moved",
      why: [
        { via: "param", name: "x", change: "reads W" },
        { via: "param", name: "W", change: "4000 → 4500" },
      ],
      root: "let",
    });
    expect(r.changed.filter((c) => c.root === "unexplained")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------------------
// RM9.46: a changed room's area and net area, before/after/delta, and the plan's totals, as data.

suite("RM9.46 — the areas behind `impact --json`", () => {
  // The P1 probe: the bedroom 36 → 48 m², the living room 60 → 56 m², the shell widened to fit.
  const box = (w: number) => `  wall id=shell exterior thickness 200 { (0,0) (${w},0) (${w},4000) (0,4000) close }`;
  const before = plan(
    [
      box(24000),
      '  room id=r_living at (0,0) size 15000x4000 label "Living" uses living',
      '  room id=r_bed right-of r_living size 9000x4000 label "Bedroom" uses bedroom',
    ].join("\n"),
  );
  const after = plan(
    [
      box(26000),
      '  room id=r_living at (0,0) size 14000x4000 label "Living" uses living',
      '  room id=r_bed right-of r_living size 12000x4000 label "Bedroom" uses bedroom',
    ].join("\n"),
  );

  it("each changed room carries area_m2 and net_area_m2 { before, after, delta }", () => {
    const r = impact(before, after);
    expect(changed(r, "r_bed")!.area_m2).toEqual({ before: 36, after: 48, delta: 12 });
    expect(changed(r, "r_living")!.area_m2).toEqual({ before: 60, after: 56, delta: -4 });
    // Net areas are `describe()`'s own on each side, never recomputed here.
    for (const id of ["r_bed", "r_living"]) {
      const net = changed(r, id)!.net_area_m2!;
      const [a, b] = [describe(before), describe(after)].map((s) => s.rooms.find((x) => x.id === id)!.net_area_m2);
      expect(net).toEqual({ before: a, after: b, delta: Math.round((b! - a!) * 100) / 100 });
    }
    // Only rooms: the shell changed too and carries neither.
    expect(changed(r, "shell")).not.toHaveProperty("area_m2");
    expect(changed(r, "shell")).not.toHaveProperty("net_area_m2");
  });

  it("totals: the plan's floor area and net floor area on each side", () => {
    const r = impact(before, after);
    const [a, b] = [describe(before).totals, describe(after).totals];
    expect(r.totals).toEqual({
      area_m2: { before: 96, after: 104, delta: 8 },
      net_area_m2: {
        before: a.net_floor_area_m2,
        after: b.net_floor_area_m2,
        delta: Math.round((b.net_floor_area_m2! - a.net_floor_area_m2!) * 100) / 100,
      },
    });
  });

  it("an added or removed room has the one side it is on, and delta from 0", () => {
    const one = plan([box(24000), "  room id=a at (0,0) size 15000x4000"].join("\n"));
    const two = plan(
      [box(24000), "  room id=a at (0,0) size 15000x4000", "  room id=b right-of a size 9000x4000"].join("\n"),
    );
    expect(changed(impact(one, two), "b")!.area_m2).toEqual({ after: 36, delta: 36 });
    expect(changed(impact(two, one), "b")!.area_m2).toEqual({ before: 36, delta: -36 });
  });

  it("appends: every earlier key keeps its place, and the text report is unchanged", async () => {
    const r = impact(before, after);
    expect(Object.keys(changed(r, "r_bed")!)).toEqual([
      "name",
      "id",
      "kind",
      "change",
      "detail",
      "why",
      "root",
      "area_m2",
      "net_area_m2",
    ]);
    expect(Object.keys(r)).toEqual(["ok", "lets", "changed", "held", "diagnostics", "totals", "coverage", "summary"]);
    expect(r.summary).toEqual([
      "Changed (3):",
      "  room r_bed resized (36 m² → 48 m²; left edge -1000 mm, right edge +2000 mm)",
      "    why: its own statement was edited",
      "  room r_living resized (60 m² → 56 m²; right edge -1000 mm)",
      "    why: its own statement was edited",
      "  wall shell resized (56000 mm → 60000 mm long)",
      "    why: its own statement was edited",
      "Held (0): none",
      "Broke (0): none",
      "Healed (0): none",
      "Unchanged diagnostics: 6",
    ]);
  });

  it("an assigned id that names another room after the edit never borrows that room's area (red team S1)", () => {
    // `room_1` is the Hall before and the Kitchen after: a removed room has no after, and each
    // figure is that room's own.
    const two = plan(
      [
        box(7000),
        '  room at (0,0) size 3000x3000 label "Hall"',
        '  room at (3000,0) size 4000x4000 label "Kitchen"',
      ].join("\n"),
    );
    const one = plan([box(7000), '  room at (3000,0) size 4000x4000 label "Kitchen"'].join("\n"));
    const rows = impact(two, one).changed.filter((c) => c.kind === "room");
    for (const c of rows.filter((x) => x.change === "removed")) expect(c.area_m2, c.name).not.toHaveProperty("after");
    for (const c of rows)
      for (const v of [c.area_m2?.before, c.area_m2?.after]) expect([undefined, 9, 16]).toContain(v);
  });

  it("a row the diff paired reads the two rooms its detail describes, however ids shifted (red team round 2)", () => {
    // A room inserted first shifts every assigned id: before `room_3` is the Study, after it is
    // the Kitchen, which the diff pairs with the Kitchen before (9 → 12 m²).
    const shell = "  wall id=shell exterior thickness 200 { (0,0) (20000,0) (20000,8000) (0,8000) close }";
    const hall = '  room at (0,0) size 3000x3000 label "Hall"';
    const study = '  room at (6000,0) size 5000x5000 label "Study"';
    const before = plan([shell, hall, '  room at (3000,0) size 3000x3000 label "Kitchen"', study].join("\n"));
    const bath = '  room at (15000,0) size 2000x2000 label "Bath"';
    const resized = plan([shell, bath, hall, '  room at (3000,0) size 3000x4000 label "Kitchen"', study].join("\n"));
    const kitchen = changed(impact(before, resized), "room_3")!;
    expect(kitchen.detail).toBe("resized (9 m² → 12 m²; bottom edge +1000 mm)");
    expect(kitchen.area_m2).toEqual({ before: 9, after: 12, delta: 3 });
    const moved = plan([shell, bath, hall, '  room at (3000,1000) size 3000x3000 label "Kitchen"', study].join("\n"));
    const m = changed(impact(before, moved), "room_3")!;
    expect(m.change).toBe("moved");
    expect(m.detail).toBe("moved 1000 mm down");
    expect(m.area_m2).toEqual({ before: 9, after: 9, delta: 0 });
  });

  it("totals read the lowest storey, as `changed[]` does: an upper storey's edit leaves them still", () => {
    const src = read("examples/two-storey.arch");
    const grown = src.replace(
      "room id=bed2 at (2200,3600) size 5800x3400",
      "room id=bed2 at (2200,3600) size 5800x5400",
    );
    expect(grown).not.toBe(src);
    const r = impact(src, grown);
    const lowest = describe(src).totals;
    expect(r.totals).toEqual({
      area_m2: { before: lowest.floor_area_m2, after: lowest.floor_area_m2, delta: 0 },
      net_area_m2: { before: lowest.net_floor_area_m2, after: lowest.net_floor_area_m2, delta: 0 },
    });
  });

  it("the keep law removes the roof lists and exactly the upper rows, preserving lower changes", () => {
    const roof = "roof polygon (0,0) (9000,0) (9000,8000) (0,8000) ridge x pitch 30 eaves 2500";
    const win = "roof_window at (2000,2000) width 780 length 1180";
    const src = plan(`  level 1 { ${roof} }\n  level 2 {\n    ${roof}\n    ${win}\n  }`);
    const r = impact(src, src.replaceAll("pitch 30", "pitch 35").replace("780", "940"));
    expect(r.changed).toMatchObject([{ kind: "roof", change: "changed" }]);
    const { roofs, roof_windows, summary, ...rest } = r;
    expect(roofs).toHaveLength(2);
    expect(roof_windows).toHaveLength(1);
    const i = summary.indexOf("Roofs on other storeys (2):");
    expect(i).toBeGreaterThan(0);
    const encode = (report: object) => `exit 0\n${JSON.stringify(report, null, 2)}\n`;
    const stripped = withoutImpactRoofs(encode(r));
    expect(stripped).toBe(encode({ ...rest, summary: [...summary.slice(0, i), ...summary.slice(i + 3)] }));
    for (const text of [stripped, "exit 0\n{}\n", "exit 3\ninvalid"]) expect(withoutImpactRoofs(text)).toBe(text);
  });

  it("the keep law's strip removes exactly the areas, and nothing when there are none", () => {
    // Less the coverage (RM9.381), whose parts are named after the report's keys, `totals` among them.
    const out = `exit 0\n${JSON.stringify(withoutCoverage(impact(before, after)), null, 2)}\n`;
    const stripped = withoutImpactAreas(out);
    expect(stripped).not.toBe(out);
    expect(stripped).not.toMatch(/area_m2|"totals"/);
    const j = JSON.parse(out.slice(out.indexOf("\n") + 1));
    delete j.totals;
    for (const c of j.changed) {
      delete c.area_m2;
      delete c.net_area_m2;
    }
    expect(stripped).toBe(`exit 0\n${JSON.stringify(j, null, 2)}\n`);
    expect(withoutImpactAreas(stripped)).toBe(stripped);
  });

  it("no totals when a side does not resolve", () => {
    const r = impact(before, plan("  room id=a right-of nowhere size 3000x3000"));
    expect(r.ok).toBe(false);
    expect(r).not.toHaveProperty("totals");
  });
});

suite("anonymous furniture across edits (RM9.56)", () => {
  const first = "  furniture chair at (0,0) size 500x500";
  const rest = `  furniture table at (1000,0) size 800x800
  furniture bed at (2000,0) size 1500x2000
  furniture sofa at (4000,0) size 2000x900`;
  const before = plan(`${first}\n${rest}`);
  const rows = (a: string, b: string) => impact(a, b).changed.filter((c) => c.kind === "furniture");

  it("removing one statement removes one piece despite three shifted ids", () => {
    expect(rows(before, plan(rest)).map((r) => r.change)).toEqual(["removed"]);
    expect(rows(plan(rest), before).map((r) => r.change)).toEqual(["added"]);
  });

  it("still finds a unique move after the deletion", () => {
    const changes = rows(before, plan(rest.replace("2000,0", "2100,0")));
    expect(changes.map((r) => r.change).sort()).toEqual(["moved", "removed"]);
    expect(changes.find((r) => r.change === "moved")?.detail).toContain("100 mm");
  });
});

it("never infers moves from the numbers of indistinguishable chairs", () => {
  const chairs = (x: number, y: number) =>
    plan([x, y].map((n) => `  furniture chair at (${n},0) size 500x500`).join("\n"));
  const old = chairs(0, 1000);
  expect(impact(old, chairs(1000, 0)).changed).toEqual([]);
  expect(impact(old, chairs(1000, 2000)).changed.map((r) => r.change)).toEqual(["moved"]);
  expect(
    impact(old, chairs(2000, 3000))
      .changed.map((r) => r.change)
      .sort(),
  ).toEqual(["added", "added", "removed", "removed"]);
});

suite("anonymous furniture follows the authored statement before positional coincidences", () => {
  it("a whole pitch moves every occurrence of the loop, with the correct id and why", () => {
    const source = plan(`let X = 0
    for i in 0..5 { furniture chair at (X + i*1000, 0) size 500x500 }`);
    const report = setImpact(source, "X", "1000");
    expect(report.ok).toBe(true);
    expect(report.held).toEqual([]);
    expect(report.changed.map((c) => c.id)).toEqual(["chair_1", "chair_2", "chair_3", "chair_4", "chair_5"]);
    for (const change of report.changed) {
      expect(change.change).toBe("moved");
      expect(change.detail).toBe("moved 1000 mm right");
      expect(change.root).toBe("let");
      expect(change.why.map((w) => w.name)).toEqual(["X"]);
    }
  });

  it("preserves multiple statements, vertical rows and grids when a parameter changes", () => {
    for (const [body, count] of [
      ["furniture chair at (0,Y) size 500x500\n furniture chair at (1000,Y) size 500x500", 2],
      ["for i in 0..3 { furniture chair at (0,Y+i*1000) size 500x500 }", 3],
      ["for j in 0..2 { for i in 0..2 { furniture chair at (j*1000,Y+i*1000) size 500x500 } }", 4],
    ] as const) {
      const report = setImpact(plan(`let Y = 0\n${body}`), "Y", "100");
      expect(report.changed.map((c) => c.change)).toEqual(Array(count).fill("moved"));
      expect(report.held).toEqual([]);
    }
  });

  it("identifies identical loop bodies by their enclosing ranges", () => {
    const source = plan(`let Y = 0
    for i in 0..2 { furniture chair at (i*1000,Y) size 500x500 }
    for i in 3..5 { furniture chair at (i*1000,Y) size 500x500 }`);
    const report = setImpact(source, "Y", "100");
    expect(report.changed).toHaveLength(4);
    for (const change of report.changed) {
      expect(change.change).toBe("moved");
      expect(change.why.map((w) => w.name)).toEqual(["Y"]);
    }
    expect(report.held).toEqual([]);
  });

  it("keeps the overlap on the second identical chair even when both ids shift", () => {
    const chair = "furniture chair at (0,0) size 500x500";
    const copies = `${chair}\n${chair}`;
    const same = plan(copies);
    for (const before of [same, plan(`furniture bed at (5000,0) size 1800x2000\n${copies}`)]) {
      expect(impact(before, same).diagnostics).toEqual({ broke: [], healed: [], unchanged_count: 1 });
    }
  });

  it("distinguishes swapped tables by their footprint or label", () => {
    for (const second of ["size 1400x800", 'size 800x800 label "Work"']) {
      const tables = (x: number, y: number) =>
        plan(`furniture table at (${x},0) size 800x800\n furniture table at (${y},0) ${second}`);
      const report = impact(tables(0, 2000), tables(2000, 0));
      expect(report.changed.map((c) => c.change)).toEqual(["moved", "moved"]);
    }
  });

  it("matches the same overlap after a deletion, retaining the real id on each side", () => {
    const first = "furniture bed at (5000,0) size 1800x2000\n";
    const rest = "furniture chair at (0,0) size 500x500\nfurniture table at (100,100) size 800x800";
    const old = plan(first + rest);
    const next = plan(rest);
    const healed = plan(rest.replace("(100,100)", "(1200,100)"));
    expect(impact(old, next).diagnostics).toEqual({ broke: [], healed: [], unchanged_count: 1 });
    expect(impact(old, healed).diagnostics.healed[0]?.element).toBe("table_3");
    expect(impact(healed, next).diagnostics.broke[0]?.element).toBe("table_2");
    expect(impact(old, next).changed.map((c) => c.id)).toEqual(["bed_1"]);
  });

  it("writing an existing automatic id leaves its piece unchanged", () => {
    const literal = plan("furniture bed at (0,0) size 1800x2000");
    const named = literal.replace("furniture bed", "furniture id=bed_1 bed");
    expect(impact(literal, named).changed).toEqual([]);
    expect(impact(named, literal).changed).toEqual([]);
  });
});

suite("anonymous furniture: evidence that conflicts, loops that change, ids that appear", () => {
  const changes = (a: string, b: string) =>
    impact(a, b)
      .changed.filter((c) => c.kind === "furniture")
      .map((c) => `${c.change} ${c.id} ${c.detail}`)
      .sort();
  const tables = (...xs: [number, string][]) =>
    plan(xs.map(([x, size]) => `  furniture table at (${x},0) size ${size}`).join("\n"));

  it("two pieces resized where they stand did not move, even when one takes the other's old size", () => {
    const old = tables([0, "800x800"], [5000, "1400x800"]);
    expect(changes(old, tables([0, "1400x800"], [5000, "1000x800"]))).toEqual([
      "resized table_1 resized (800 mm × 800 mm → 1400 mm × 800 mm)",
      "resized table_2 resized (1400 mm × 800 mm → 1000 mm × 800 mm)",
    ]);
    expect(changes(old, tables([0, "1400x800"]))).toEqual([
      "removed table_2 removed",
      "resized table_1 resized (800 mm × 800 mm → 1400 mm × 800 mm)",
    ]);
  });

  it("a loop that runs once more adds one piece, also when its row shifts by its own pitch", () => {
    const row = (from: number, n: number) =>
      plan(`  for i in 0..${n} { furniture chair at (${from} + i*1000, 0) size 500x500 }`);
    expect(changes(row(0, 4), row(0, 5))).toEqual(["added chair_5 added"]);
    expect(changes(row(0, 5), row(0, 4))).toEqual(["removed chair_5 removed"]);
    const shifted = (n: number) =>
      plan(`  let N = ${n}\n  for i in 0..N { furniture chair at (N*1000 + i*1000, 0) size 500x500 }`);
    expect(changes(shifted(3), shifted(4))).toEqual([
      "added chair_4 added",
      ...[1, 2, 3].map((i) => `moved chair_${i} moved 1000 mm right`),
    ]);
  });

  it("the same pieces listed in another order did not move", () => {
    const list = (xs: string) => plan(`  for x in [${xs}] { furniture chair at (x,0) size 500x500 }`);
    expect(changes(list("0, 5000"), list("5000, 0"))).toEqual([]);
  });

  it("a piece moved in the edit that writes its automatic id, or takes it off, is one move", () => {
    const bed = (id: string, x: number) => plan(`  furniture ${id}bed at (${x},0) size 1800x2000`);
    expect(changes(bed("", 0), bed("id=bed_1 ", 500))).toEqual(["moved bed_1 moved 500 mm right"]);
    expect(changes(bed("id=bed_1 ", 500), bed("", 0))).toEqual(["moved bed_1 moved 500 mm left"]);
  });

  it("an unchanged finding in a loop stays unchanged when the loop loses its first piece", () => {
    const src = plan(`  let S = 0
  furniture table at (3000,0) size 800x800
  for i in S..4 { furniture chair at (i*1000,0) size 500x500 }`);
    const r = setImpact(src, "S", "1");
    expect(r.diagnostics.broke).toEqual([]);
    expect(r.diagnostics.unchanged_count).toBeGreaterThan(0);
    expect(r.diagnostics.healed.filter((d) => d.code === "W_FURNITURE_OVERLAP")).toEqual([]);
  });

  const overlaps = (a: string, b: string) => {
    const d = impact(a, b).diagnostics;
    const of = (xs: typeof d.broke) => xs.filter((x) => x.code === "W_FURNITURE_OVERLAP").length;
    return { broke: of(d.broke), healed: of(d.healed), unchanged: d.unchanged_count };
  };
  const TABLE = "  furniture table at (3000,0) size 800x800\n";
  const chairs = (n: number, x: string) => `  for i in 0..${n} { furniture chair at (${x},0) size 500x500 }`;

  it("an unchanged finding follows its statement however the statement is rewritten", () => {
    const old = plan(TABLE + chairs(4, "i*1000"));
    expect(overlaps(old, plan(TABLE + chairs(3, "1000 + i*1000")))).toMatchObject({ broke: 0, healed: 0 });
    expect(overlaps(old, plan(TABLE + chairs(4, "3000 - i*1000")))).toMatchObject({ broke: 0, healed: 0 });
    const two = (x: number, id = "") =>
      plan(`  furniture chair at (0,0) size 500x500\n  furniture ${id}chair at (${x},0) size 500x500`);
    expect(overlaps(two(200), two(0))).toEqual({ broke: 0, healed: 0, unchanged: 1 });
    expect(overlaps(two(0), two(0, "id=chair_2 "))).toEqual({ broke: 0, healed: 0, unchanged: 1 });
  });

  it("a new finding on one statement is not hidden by an old one on a statement of the same words", () => {
    const rows = (x: number) =>
      plan(`  furniture table at (${x},0) size 800x800
  for x in [0, 1000] { furniture chair at (x,0) size 500x500 }
  for x in [5000, 6000] { furniture chair at (x,0) size 500x500 }`);
    expect(overlaps(rows(5000), rows(0))).toMatchObject({ broke: 1, healed: 1 });
  });

  it("the storey above keeps its findings when the same pieces leave the lowest one", () => {
    const pair = (x: number) =>
      `    furniture chair at (${x},0) size 500x500\n    furniture chair at (${x + 200},0) size 500x500\n`;
    const building = (low: string) =>
      plan(`  component bath() {
${pair(0)}  }
  level 1 {
    room id=a at (0,0) size 4000x4000
${low}  }
  level 2 {
    room id=b at (0,0) size 4000x4000
    place bath() as bath at (0,0)
  }`);
    const r = impact(building("    place bath() as bath at (0,0)\n"), building(""));
    expect(r.ok).toBe(true);
    const upper = [...r.diagnostics.broke, ...r.diagnostics.healed].filter((d) => d.level === 2);
    expect(upper).toEqual([]);
    expect(r.diagnostics.healed.filter((d) => d.code === "W_FURNITURE_OVERLAP" && d.level === 1)).toHaveLength(1);
  });

  it("a storey taken away below, or added, leaves the findings of the one above alone", () => {
    const upper = `  level 2 {
    room id=b at (0,0) size 4000x4000
    furniture chair at (0,0) size 500x500
    furniture chair at (200,0) size 500x500
  }`;
    const both = plan(`  level 1 {\n    room id=a at (0,0) size 4000x4000\n  }\n${upper}`);
    for (const [a, b] of [
      [both, plan(upper)],
      [plan(upper), both],
    ] as const)
      expect(overlaps(a, b)).toMatchObject({ broke: 0, healed: 0 });
  });
});

suite("anonymous furniture keeps distinct source identities (RM9.56)", () => {
  const room = "room id=chair_1 at (0,0) size 4000x3000";
  const chair = "furniture chair at (1000,1000) size 500x500";
  const old = plan(`${room}\n${chair}`);

  it("preserves the removed room and its area when a chair inherits its spelling", () => {
    const after = plan(chair);
    const report = impact(old, after);
    expect(report.ok).toBe(true);
    expect(report.changed).toMatchObject([
      { kind: "room", id: "chair_1", change: "removed", area_m2: { before: 12, delta: -12 } },
    ]);
    expect(impact(after, old).changed).toMatchObject([{ kind: "room", id: "chair_1", change: "added" }]);
    expect(
      impact(plan(room), after)
        .changed.map((c) => [c.kind, c.id, c.change])
        .sort(),
    ).toEqual([
      ["furniture", "chair_1", "added"],
      ["room", "chair_1", "removed"],
    ]);
    const moved = impact(old, plan(chair.replace("1000,1000", "1100,1000")));
    expect(moved.changed.find((c) => c.kind === "furniture")).toMatchObject({
      id: "chair_1",
      change: "moved",
      detail: "moved 100 mm right",
    });
  });

  it("reports just the changed chair after two identical loop bodies trade places", () => {
    const row = (xs: string) => `for x in [${xs}] { furniture chair at (x,0) size 500x500 }`;
    const before = plan(`${row("0,1000")}\n${row("2000,3000")}`);
    const after = plan(`${row("2000,3000")}\n${row("0,1100")}`);
    expect(impact(before, after).changed).toMatchObject([
      { id: "chair_4", change: "moved", detail: "moved 100 mm right" },
    ]);
    expect(impact(after, before).changed).toMatchObject([
      { id: "chair_2", change: "moved", detail: "moved 100 mm left" },
    ]);
  });
});

it("does not pair across distinct loops with the same header and different local bindings", () => {
  const row = (expr: string) => `for i in 0..2 {
    let X = ${expr}
    furniture chair at (X,0) size 500x500
  }`;
  const before = plan(`${row("i*1000")}\n${row("2000+i*1000")}`);
  const after = plan(`${row("2000+i*1000")}\n${row("i*1100")}`);
  expect(impact(before, after).changed).toMatchObject([
    { id: "chair_4", change: "moved", detail: "moved 100 mm right" },
  ]);
});

for (const shift of [1000, 100]) {
  it(`tracks both rows moving ${shift} mm when only their loop-local bindings distinguish them`, () => {
    for (const binding of ["let x", "x"]) {
      const row = (offset: string) => `for i in 0..3 {
        ${binding} = X + ${offset}i*1000
        furniture chair at (x,0) size 500x500
      }`;
      const src = plan(`let X = 0\n${binding === "x" ? "let x = 0\n" : ""}${row("")}\n${row("6000 + ")}`);
      const report = setImpact(src, "X", String(shift));
      expect(report.ok).toBe(true);
      expect(report.changed).toMatchObject(
        [1, 2, 3, 4, 5, 6].map((i) => ({
          id: `chair_${i}`,
          change: "moved",
          detail: `moved ${shift} mm right`,
        })),
      );
      expect(report.held).toEqual([]);
    }
  });
}

it("uses the remaining unique header when just one row's binding is edited", () => {
  const row = (offset: number) => `for i in 0..3 {
    let x = ${offset} + i*1000
    furniture chair at (x,0) size 500x500
  }`;
  const src = (offset: number) => plan(`${row(0)}\n${row(offset)}`);
  expect(impact(src(6000), src(7000)).changed).toMatchObject(
    [4, 5, 6].map((i) => ({ id: `chair_${i}`, change: "moved", detail: "moved 1000 mm right" })),
  );
});

it("retains geometry and room ids when the loop index exhausts its remaining steps", () => {
  const loop = `for i in [0,${" ".repeat(2_500_000)}1] {}`;
  const chair = "furniture chair at (1000,1000) size 500x500";
  const before = plan(`${loop}\nroom id=chair_1 at (0,0) size 4000x3000\n${chair}`);
  const after = plan(`${loop}\n${chair}`);
  expect(impact(before, after).changed).toMatchObject([
    { kind: "room", id: "chair_1", change: "removed", area_m2: { before: 12, delta: -12 } },
  ]);
}, 30_000);
