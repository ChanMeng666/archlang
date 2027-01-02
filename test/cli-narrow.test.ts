/** DESCRIBE_KEYS — no drift vs the real describe() result; describe --facts; describe --select; describe --room; lint/validate --code, --severity — display filters… */

import { describe as suite, expect, it } from "vitest";
import { DESCRIBE_FACTS, describe } from "../src/index.js";
import { DESCRIBE_KEYS } from "../src/cli/commands-analyze.js";
import { runArch } from "./helpers/cli.js";

/**
 * Bounded output — the narrowing filters.
 *
 * `describe --room/--select` and `lint`/`validate` `--code/--severity` exist so an agent
 * can read one room, or one diagnostic class, without pulling a whole building into its
 * context. The load-bearing property, pinned below, is that they narrow only what is
 * READ: `ok` and the exit code are always computed from the UNFILTERED diagnostic set, so
 * `lint --code W_X` on a plan whose real problem is `E_Y` still fails.
 */

interface Run {
  status: number | null;
  stdout: string;
  stderr: string;
}

function run(args: string[], input?: string): Promise<Run> {
  return runArch(args, { input });
}

/** Two rooms joined by an interior door, plus an entrance door and a window on `liv`. */
const TWO_ROOM = `plan "T" {
  units mm
  room id=liv at (0,0) size 4000x3000 label "Living"
  room id=bed at (4000,0) size 3000x3000 label "Bedroom"
  door id=d_entry at (0,1500) width 900
  door id=d_mid at (4000,1500) width 800
  window id=w_liv at (2000,0) width 1200
  window id=w_bed at (5500,0) width 1200
  furniture sofa at (500,500) size 1800x800 in liv
  furniture wardrobe at (4500,500) size 1400x600 in bed
}`;

/**
 * Compiles clean; lints with TWO warnings and no error — a doorless bedroom is both
 * `W_ROOM_DISCONNECTED` and `W_BEDROOM_NO_WINDOW`. Two distinct codes is the point: it
 * lets a `--code` filter be a strict subset, which is what the subset assertions check.
 */
const WARNS = 'plan "W" { units mm room at (0,0) size 4000x3000 label "Bedroom" }';
/** One of WARNS' two codes — the one the filters below keep. */
const WARN_CODE = "W_ROOM_DISCONNECTED";

/** A hard ERROR (zero-size room) — the gating fixture. Its code is E_*, never W_*. */
const HAS_ERROR = 'plan "B" { units mm room at (0,0) size 0x3000 }';

suite("DESCRIBE_KEYS — no drift vs the real describe() result", () => {
  it("names every top-level key describe() actually emits", () => {
    // `scale`/`accTitle`/`accDescr` are optional, so a fixture that declares them too.
    const s = describe(`plan "K" {
      units mm
      scale 1:50
      accTitle "T"
      accDescr "D"
      room id=r at (0,0) size 4000x3000 label "R"
      door at (0,1500) width 900
    }`);
    expect(s.ok).toBe(true);
    for (const k of Object.keys(s)) {
      expect(DESCRIBE_KEYS, `describe() emits "${k}" but --select would reject it`).toContain(k);
    }
  });

  /**
   * …and the same claim as SET EQUALITY, over fixtures chosen to emit every conditional
   * key between them.
   *
   * The check above is one-directional and only walks the keys one minimal plan happens
   * to produce, so more than half of `DESCRIBE_KEYS` was never reached by it. That gap is
   * not hypothetical: `voids` shipped absent from the list and this suite stayed green,
   * because a plan with no `void` emits no `voids` key — and `arch describe --select
   * voids` was therefore a usage error, which is exactly the failure `DESCRIBE_KEYS`' own
   * doc comment promises cannot happen ("a new summary field cannot silently become
   * unselectable").
   *
   * Equality bites in BOTH directions, which is the point: a new summary key with no
   * fixture goes red (it would be unselectable), and a `DESCRIBE_KEYS` entry no plan can
   * produce goes red too (it is a key `--select` accepts and `describe()` never emits).
   * A single-storey plan and a multi-storey one are both needed — `levels`/`vertical`
   * exist only on the latter, and `axes`/`site`/`schedule`/`zones`/`instances` are
   * plan-level settings the multi-storey shape puts elsewhere.
   */
  it("DESCRIBE_KEYS is EXACTLY the set of keys describe() can emit", () => {
    const single = describe(
      `plan "S" {
      units mm
      paper A3 landscape
      accTitle "T"
      accDescr "D"
      height 2700
      site { street north }
      axes { x at 0 y at 0 }
      schedule rooms
      schedule outdoor
      schedule fixtures
      component unit() { room id=main at (0,0) size 3000x3000 }
      place unit() as west at (12000,0)
      section A (4000,-1000)->(4000,7000) look east
      route id=trench service (0,7000) (8000,7000)
      outdoor id=lawn lawn at (9000,0) size 2000x2000
      fence id=edge { (9000,3000) (11000,3000) }
      zone core "Core" {
        wall id=shell exterior thickness 200 status existing retaining left { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=r1 at (0,0) size 8000x6000 label "Hall" uses hall
        door id=front on shell at 4000 width 900
        stair id=s at (500,500) size 900x2600 dir up
        void id=well at (5000,1000) size 1200x1200
        walls from rooms exterior 200 partition 100
        roof overhang 600 ridge x pitch 30
        roof_window id=rw at (2000,1500) width 780 length 1180
      }
      keep fixed r1.left at 0
    }`,
      { facts: DESCRIBE_FACTS, sources: true },
    );
    const multi = describe(`plan "M" {
      units mm
      level 1 "Ground" {
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=r1 at (0,0) size 8000x6000 label "Hall" uses hall
        door id=front on shell at 4000 width 900
        stair id=s at (500,500) size 900x2600 dir up
        void id=well at (5000,1000) size 1200x1200
      }
      level 2 "First" {
        wall id=shell exterior thickness 200 { (0,0) (8000,0) (8000,6000) (0,6000) close }
        room id=r2 at (0,0) size 8000x6000 label "Landing" uses circulation
        stair id=s at (500,500) size 900x2600 dir down
      }
    }`);
    // The fixtures are only evidence if they really produced the conditional keys.
    // `heights` joins this list for the reason the comment above gives: it is
    // conditional on the SOURCE having written a height clause, so a fixture that writes
    // none would let it ship unselectable with this whole suite green — the `voids` failure
    // exactly. The `height 2700` line above is what makes the claim non-vacuous.
    // `symmetry`/`syntax` are opt-in (`facts`), so the single fixture asks for them.
    for (const k of [
      "sheet",
      "site",
      "axes",
      "schedule",
      // The `schedule outdoor` line above (RM9.80).
      "schedule_outdoor",
      "schedule_outdoor_totals",
      "schedule_fixtures",
      "zones",
      "instances",
      "verticals",
      "voids",
      "heights",
      // `walls from rooms` above: its ring lies under `shell`, which takes it over, and the
      // drop is reported, so `derived_walls` is emitted (ADR 0028 §6).
      "derived_walls",
      // The `section A` line above (RM6.1).
      "sections",
      // The `route id=trench` line above (RM9.79).
      "routes",
      // The `roof_window id=rw` line above (RM9.146).
      "roof_windows",
      // The `outdoor id=lawn` and `fence id=edge` lines above (RM3.1).
      "outdoor",
      "fences",
      // `status existing` and `retaining left` on `shell` (B3a, BW15.4).
      "wall_status",
      "retaining",
      // The `keep` line above (ADR 0033).
      "keeps",
      "symmetry",
      "syntax",
    ]) {
      expect(Object.keys(single), `the single-storey fixture stopped emitting "${k}"`).toContain(k);
    }
    for (const k of ["levels", "vertical"]) {
      expect(Object.keys(multi), `the multi-storey fixture stopped emitting "${k}"`).toContain(k);
    }
    // `lot` is the lot of a `site` with no `street` (RM-D144), which has no `site` key: a plan of
    // its own, since one plan writes one `site`.
    const lot = describe(`plan "L" {
      units mm
      site { boundary (-1000,-1000) (9000,-1000) (9000,7000) (-1000,7000) }
      room id=r at (0,0) size 4000x3000 label "R"
    }`);
    expect(Object.keys(lot), 'the street-less site fixture stopped emitting "lot"').toContain("lot");
    const emitted = new Set([...Object.keys(single), ...Object.keys(multi), ...Object.keys(lot)]);
    expect(
      [...emitted].sort(),
      "DESCRIBE_KEYS and the keys describe() can actually emit have diverged. A key on the " +
        "left only is UNSELECTABLE (`--select <it>` is a usage error); a key on the right " +
        "only is one `--select` accepts and describe() never produces.",
    ).toEqual([...DESCRIBE_KEYS].sort());
  });
});

suite("describe --facts", () => {
  it("adds only the named opt-in facts, and composes with --select", async () => {
    const plain = JSON.parse((await run(["describe", "-", "--json"], TWO_ROOM)).stdout);
    expect(plain.symmetry).toBeUndefined();
    expect(plain.syntax).toBeUndefined();
    const r = await run(
      ["describe", "-", "--facts", "symmetry,syntax", "--select", "symmetry,syntax", "--json"],
      TWO_ROOM,
    );
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    expect(Object.keys(o).sort()).toEqual(["diagnostics", "ok", "plan", "symmetry", "syntax", "units"]);
    expect(o.syntax.k).toBeGreaterThan(0);
  }, 30000);

  it("--select of an opt-in fact without --facts is a usage error naming the fix, never a silent absence", async () => {
    for (const k of DESCRIBE_FACTS) {
      const r = await run(["describe", "-", "--select", k, "--json"], TWO_ROOM);
      expect(r.status, k).toBe(3);
      expect(r.stderr).toContain(`add --facts ${k}`);
    }
  }, 30000);

  it("--facts without --json prints one compact line per fact", async () => {
    const r = await run(["describe", "-", "--facts", "symmetry,syntax"], TWO_ROOM);
    expect(r.status).toBe(0);
    const lines = r.stdout.trim().split("\n");
    expect(lines.at(-2)).toMatch(/^symmetry: shell \S.* · rooms \S.* · full \S.*; repeats \d+$/);
    expect(lines.at(-1)).toMatch(/^syntax: k=\d+ cycleRank=\d+$/);
    // …and nothing of the sort without --facts.
    expect((await run(["describe", "-"], TWO_ROOM)).stdout).not.toMatch(/^(symmetry|syntax):/m);
  }, 30000);

  it("an unknown fact name is a usage error (exit 3) with a did-you-mean", async () => {
    const r = await run(["describe", "-", "--facts", "symetry", "--json"], TWO_ROOM);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain('did you mean "symmetry"');
  }, 30000);
});

suite("describe --select", () => {
  it("selects only the requested storey's outdoor totals, including a zero on an empty table", async () => {
    const src = `plan "Courts" {
      schedule outdoor
      component yard() {
        outdoor patio polygon (0,0) (2500,0) (2500,3630) (1000,3630) (0,3630) label "庭院"
      }
      level 1 {
        zone court {
          place yard() as west at (0,0) rotate 90
          place yard() as east at (9000,0) mirror x
        }
      }
      level 2 { for i in 0..3 { outdoor deck at (0,0) size 1000x1000 label "Deck" } }
      level 3 { outdoor lawn at (0,0) size 1000x1000 }
    }`;
    const expected = [
      { groups: [{ path: "court", name: "court", count: 2, subtotal_m2: 18.16 }], total_m2: 18.16 },
      { groups: [], total_m2: 3 },
      { groups: [], total_m2: 0 },
    ];
    const all = describe(src);
    expect(all.ok).toBe(true);
    expect(all.schedule_outdoor_totals).toEqual(expected[0]);
    expect(all.levels?.map((l) => l.schedule_outdoor_totals)).toEqual(expected);
    for (const [i, totals] of expected.entries()) {
      const r = await run(
        ["describe", "-", "--level", String(i + 1), "--select", "schedule_outdoor_totals", "--json"],
        src,
      );
      expect(r.status, r.stderr).toBe(0);
      const result = JSON.parse(r.stdout);
      expect(result.schedule_outdoor_totals).toEqual(totals);
      expect(result).not.toHaveProperty("schedule_outdoor");
    }
  });

  it("emits only the envelope + the chosen keys", async () => {
    const r = await run(["describe", "-", "--select", "totals", "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    expect(Object.keys(o).sort()).toEqual(["diagnostics", "ok", "plan", "totals", "units"]);
    expect(o.totals.rooms).toBe(2);
  }, 30000);

  it("accepts several keys and keeps the summary's own key order", async () => {
    const r = await run(["describe", "-", "--select", "totals,rooms", "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const keys = Object.keys(JSON.parse(r.stdout));
    expect(keys).toContain("rooms");
    expect(keys).toContain("totals");
    expect(keys).not.toContain("circulation");
    // `rooms` precedes `totals` in SceneSummary — a subset, never a reshuffle.
    expect(keys.indexOf("rooms")).toBeLessThan(keys.indexOf("totals"));
  }, 30000);

  it("rejects an unknown key with a did-you-mean, exit 3", async () => {
    const r = await run(["describe", "-", "--select", "romes", "--json"], TWO_ROOM);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("error:");
    expect(r.stderr).toContain('unknown --select key "romes"');
    expect(r.stderr).toContain('did you mean "rooms"');
    expect(r.stdout).toBe("");
  }, 30000);
});

suite("describe --room", () => {
  it("keeps only the named room and the elements touching it", async () => {
    const r = await run(["describe", "-", "--room", "liv", "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);

    expect(o.rooms.map((x: { id: string }) => x.id)).toEqual(["liv"]);
    // d_entry (exterior↔liv) and d_mid (liv↔bed) both touch liv; nothing is dropped here
    // BECAUSE both touch it — the bed-only elements are what must go.
    expect(o.windows.map((x: { id: string }) => x.id)).toEqual(["w_liv"]);
    expect(o.furniture.map((x: { category: string }) => x.category)).toEqual(["sofa"]);
    expect(Object.keys(o.input_graph)).toEqual(["liv"]);
    expect(o.access.rooms.map((x: { id: string }) => x.id)).toEqual(["liv"]);
    // freedom counts are re-tallied over what survived, never the whole plan
    expect(o.freedom.rooms.total).toBe(1);
    expect(o.freedom.elements.every((e: { id: string }) => e.id !== "bed")).toBe(true);
    // and the result says it is narrowed
    expect(o.filtered).toBe(true);
    expect(o.selected_rooms).toEqual(["liv"]);
    // plan-level facts stay whole-plan on purpose (see describeRooms' doc comment)
    expect(o.totals.rooms).toBe(2);
  }, 30000);

  it("drops the doors that do not touch the kept room", async () => {
    const r = await run(["describe", "-", "--room", "bed", "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    const doors = o.doors.map((x: { id: string }) => x.id);
    // d_mid joins liv↔bed (kept); d_entry is on liv's exterior wall only (dropped).
    expect(doors).toContain("d_mid");
    expect(doors).not.toContain("d_entry");
    expect(o.windows.map((x: { id: string }) => x.id)).toEqual(["w_bed"]);
    expect(o.furniture.map((x: { category: string }) => x.category)).toEqual(["wardrobe"]);
  }, 30000);

  it("takes a comma list", async () => {
    const r = await run(["describe", "-", "--room", "liv,bed", "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    expect(o.rooms).toHaveLength(2);
    expect(o.doors).toHaveLength(2);
  }, 30000);

  it("rejects an unknown room id, listing the ids the plan has, exit 3", async () => {
    const r = await run(["describe", "-", "--room", "lvi", "--json"], TWO_ROOM);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("error:");
    expect(r.stderr).toContain('unknown room "lvi"');
    expect(r.stderr).toContain('did you mean "liv"');
    expect(r.stderr).toContain("plan has 2:");
    expect(r.stdout).toBe("");
  }, 30000);

  it("keeps the storey's count of derived walls, whose absence would say there are none (AF33)", async () => {
    const source = `plan "D" {
  room id=a at (0,0) size 3000x3000
  room id=b at (3000,0) size 3000x3000
  walls from rooms exterior 200 partition 100
}`;
    const whole = JSON.parse((await run(["describe", "-", "--json"], source)).stdout);
    const one = JSON.parse((await run(["describe", "-", "--room", "a", "--json"], source)).stdout);
    expect(whole.freedom.walls.derived).toBeGreaterThan(0);
    expect(one.freedom.walls).toEqual(whole.freedom.walls);
  }, 30000);

  it("narrows the human summary too", async () => {
    const r = await run(["describe", "-", "--room", "liv"], TWO_ROOM);
    expect(r.status).toBe(0);
    expect(r.stdout).toContain("(showing 1)");
    expect(r.stdout).toContain("liv");
    expect(r.stdout).not.toContain("Bedroom");
  }, 30000);

  it("composes with --select", async () => {
    const r = await run(["describe", "-", "--room", "liv", "--select", "rooms", "--json"], TWO_ROOM);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    expect(o.rooms).toHaveLength(1);
    expect(o.doors).toBeUndefined();
    // the markers ride outside --select, so a narrowed read always knows it is narrowed
    expect(o.filtered).toBe(true);
  }, 30000);
});

suite("lint/validate --code, --severity — display filters, never gates", () => {
  it("GATING: an unmatched --code still exits non-zero on a plan with a real error", async () => {
    // The plan's only diagnostic is an E_* error; we ask to SEE only a warning code.
    // Nothing is displayed — and the command still fails, because the exit code comes
    // from the unfiltered set. This is the property the whole feature hangs on.
    const r = await run(["lint", "-", "--code", WARN_CODE, "--json"], HAS_ERROR);
    expect(r.status).toBe(2);
    const o = JSON.parse(r.stdout);
    expect(o.ok).toBe(false);
    expect(o.diagnostics).toHaveLength(0);
    expect(o.filtered).toBe(true);
    expect(o.total_diagnostics).toBeGreaterThan(0);
  }, 30000);

  it("GATING: --severity warning does not hide an error from the exit code", async () => {
    const r = await run(["validate", "-", "--severity", "warning", "--json"], HAS_ERROR);
    expect(r.status).toBe(2);
    const o = JSON.parse(r.stdout);
    expect(o.ok).toBe(false);
    expect(o.diagnostics.every((d: { severity: string }) => d.severity === "warning")).toBe(true);
    expect(o.total_diagnostics).toBeGreaterThan(o.diagnostics.length);
  }, 30000);

  it("GATING: --strict + a filter that hides every warning still fails", async () => {
    const r = await run(["lint", "-", "--strict", "--severity", "error", "--json"], WARNS);
    expect(r.status).toBe(2); // warnings exist and --strict gates on them…
    const o = JSON.parse(r.stdout);
    expect(o.ok).toBe(false);
    expect(o.diagnostics).toHaveLength(0); // …even though none are displayed
    expect(o.total_diagnostics).toBeGreaterThan(0);
  }, 30000);

  it("keeps only the requested code", async () => {
    const r = await run(["lint", "-", "--code", WARN_CODE, "--json"], WARNS);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    expect(o.diagnostics.length).toBeGreaterThan(0);
    expect(o.diagnostics.every((d: { code: string }) => d.code === WARN_CODE)).toBe(true);
    expect(o.filtered).toBe(true);
    expect(o.total_diagnostics).toBeGreaterThan(o.diagnostics.length);
  }, 30000);

  it("an unfiltered run carries neither marker (the default JSON is unchanged)", async () => {
    const r = await run(["lint", "-", "--json"], WARNS);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout);
    expect(o).not.toHaveProperty("filtered");
    expect(o).not.toHaveProperty("total_diagnostics");
  }, 30000);

  it("rejects an unknown code with a did-you-mean, exit 3", async () => {
    const r = await run(["lint", "-", "--code", "W_ROOM_DISCONECTED", "--json"], WARNS);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("error:");
    expect(r.stderr).toContain('unknown diagnostic code "W_ROOM_DISCONECTED"');
    expect(r.stderr).toContain(`did you mean "${WARN_CODE}"`);
  }, 30000);

  it("rejects an unknown severity, exit 3", async () => {
    const r = await run(["lint", "-", "--severity", "fatal", "--json"], WARNS);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("error:");
    expect(r.stderr).toContain("available: error, warning");
  }, 30000);

  it("tells a human reader that what they see is a filtered subset", async () => {
    const r = await run(["lint", "-", "--code", WARN_CODE], WARNS);
    expect(r.status).toBe(0);
    expect(r.stderr).toContain("display filter: showing");
    expect(r.stdout).toContain("✓ ok"); // the verdict still counts every warning
  }, 30000);
});

suite("lint --profile", () => {
  it("an unknown profile is a usage error with the `error:` prefix and the real names", async () => {
    const r = await run(["lint", "-", "--profile", "bogus", "--json"], WARNS);
    expect(r.status).toBe(3);
    expect(r.stderr).toContain("error:");
    expect(r.stderr).toContain('unknown lint profile "bogus"');
    expect(r.stderr).toContain("available:");
    expect(r.stdout).toBe("");
  }, 30000);

  it("still accepts a real profile", async () => {
    const r = await run(["lint", "-", "--profile", "accessibility-advisory", "--json"], WARNS);
    expect(r.status).toBe(0);
    expect(() => JSON.parse(r.stdout)).not.toThrow();
  }, 30000);
});
