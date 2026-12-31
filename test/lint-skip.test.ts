/**
 * `lint(source, { skip })`: the caller leaves out lint codes it does not use (issue #2771).
 *
 * A rule whose every code is skipped is not run; one with some codes skipped runs, and those findings
 * are left out. The law: every other finding stays. Its hints and fixes stay too, but where they took
 * account of a change a skipped rule offers, or of a limit the rules share. `coverage` names what
 * was left out, an `expect` for a skipped code is not judged, and an unknown code is refused as an
 * unknown `profile` is. Library callers only: neither the CLI nor the MCP server takes it.
 */

import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG, lint, lintCoverage, lintReport, lintWithCoverage, suggestTopology } from "../src/index.js";
import { LINT_CODE_LAYERS, LINT_RULES, lintWork } from "../src/lint.js";
import { yieldToEventLoop } from "./helpers/event-loop.js";

const read = (name: string): string => readFileSync(`examples/${name}.arch`, "utf8");
const CODES = Object.keys(LINT_CODE_LAYERS);
/** A value only a JavaScript caller can pass (the types refuse it). */
const loose = (v: unknown): string[] => v as string[];
const codes = (src: string, skip?: readonly string[]): string[] => lint(src, { skip }).map((d) => d.code!);

/** A living kitchen with a counter and a hob, but no sink, and no worktop on the hob's free side. */
const kitchen = (before = ""): string => `plan "Flat" {
  units mm
  wall id=o exterior thickness 300 { (0,0) (7000,0) (7000,8000) (0,8000) close }
  ${before}
  room id=k at (0,0) size 7000x8000 label "Living" uses living kitchen dining
  window id=n on o at 10% width 1200
  door id=d on o at 90% width 1000
  furniture id=c counter at (200,7250) size 2500x600 rotate 180 in k
  furniture id=h hob at (2700,7250) size 600x600 rotate 180 in k
}`;
const SINK = "W_ROOM_MISSING_DEFINING";
const HOB = "W_HOB_NO_LANDING";

describe("lint({ skip })", () => {
  it("leaves out the code named, and nothing else", () => {
    const all = lint(kitchen());
    expect(all.map((d) => d.code)).toEqual([SINK, HOB]);
    expect(lint(kitchen(), { skip: [SINK] })).toEqual(all.filter((d) => d.code !== SINK));
    expect(codes(kitchen(), [HOB, SINK, HOB])).toEqual([]);
  });

  it("unset or empty, changes nothing, coverage included", () => {
    for (const name of ["studio", "townhouse"]) {
      const plain = lintWithCoverage(read(name));
      for (const skip of [undefined, []]) expect(lintWithCoverage(read(name), { skip })).toEqual(plain);
    }
  });

  it("does not run a rule whose every code is skipped", () => {
    const src = read("townhouse");
    const rule = LINT_RULES.find((r) => r.codes.includes("W_STAIR_NO_VOID"))!;
    expect(lintWork(src).stairVoidTests).toBeGreaterThan(0);
    expect(lintWork(src, { skip: rule.codes }).stairVoidTests).toBe(0);
  });

  it("runs a rule with only some of its codes skipped, and leaves those findings out", () => {
    const src = `plan "P" {
  room id=a at (0,0) size 1000x1000 label "Bedroom"
  room id=b at (1000,0) size 3000x4000 label "Bedroom 2"
}`;
    const rule = LINT_RULES.find((r) => r.codes.includes("W_ROOM_TOO_SMALL"))!;
    const own = lint(src).filter((d) => rule.codes.includes(d.code!));
    expect(new Set(own.map((d) => d.code)).size).toBeGreaterThan(1);
    const { diagnostics, coverage } = lintWithCoverage(src, { skip: ["W_ROOM_TOO_SMALL"] });
    expect(diagnostics).toEqual(lint(src).filter((d) => d.code !== "W_ROOM_TOO_SMALL"));
    const family = coverage!.families.find((f) => f.family === rule.family)!;
    expect(family.status).toBe("partial");
    expect(family.skipped!.find((s) => s.reason === "caller-skipped")!.codes).toEqual(["W_ROOM_TOO_SMALL"]);
  });

  it("the law: skipping any one code leaves every other finding as it was", { timeout: 60_000 }, async () => {
    for (const name of ["studio", "furnished-flat", "townhouse", "garden-loft"]) {
      const src = read(name);
      const all = lint(src);
      for (const code of CODES) {
        if (code === "W_EXPECT_UNFULFILLED") continue;
        expect(lint(src, { skip: [code] }), `${name} without ${code}`).toEqual(all.filter((d) => d.code !== code));
      }
      await yieldToEventLoop();
    }
  });

  it("a hint that took account of a skipped rule's offer may differ; its finding stays", () => {
    // The door rules share their offers: a pair of leaves for `t` does not go with the change offered for `b`.
    const src = `plan "T" {
  units mm
  room id=hall at (0,0) size 3400x1500 uses hall
  room id=up at (0,-3000) size 3400x3000 uses living
  room id=down at (0,1500) size 3400x3000 uses bedroom
  walls from rooms exterior 200 partition 100
  door id=b at (1150,1500) width 800 hinge left swing out
  door id=t at (2150,0) width 1250 hinge right swing in
  furniture box at (750,850) size 40x40
}`;
    const swing = "W_SWING_OBSTRUCTED";
    const bare = (skip?: string[]) => lint(src, { skip }).map(({ hints, fixes, ...finding }) => finding);
    expect(bare([swing])).toEqual(bare().filter((d) => d.code !== swing));
    const wide = (skip?: string[]) => lint(src, { skip }).find((d) => d.code === "W_LEAF_TOO_WIDE")!.hints!;
    expect(wide()[1]).toMatch(/^A pair of leaves would do for door "t" alone, but not together with/);
    expect(wide([swing])).toEqual([expect.stringMatching(/^Make door "t" a pair of leaves/)]);
  });

  it("past the plan's total of steps, the steps a skipped rule leaves let another judge more", {
    timeout: 60_000,
  }, () => {
    // `W_BOUNDARY_NO_WALL` spends the total on the lower storeys, so the top one's fixtures are not read.
    const storey = (k: number): string =>
      k < 5
        ? "for i in 0..300 { room at (i*10,0) size 3000x1000 }\n    for i in 0..300 { room at (i*10,1000) size 3000x1000 }"
        : "room at (0,0) size 100000x3000\n    for i in 0..100 {\n      furniture wc at (i*1000,100) size 400x700\n      furniture chair at (i*1000,1100) size 450x450\n    }";
    const src = `plan "P" {\n${Array.from({ length: 6 }, (_, k) => `  level ${k} {\n    ${storey(k)}\n  }`).join("\n")}\n}`;
    const all = lintWithCoverage(src);
    const got = lintWithCoverage(src, { skip: ["W_BOUNDARY_NO_WALL"] });
    const front = (r: typeof all) => r.diagnostics.filter((d) => d.code === "W_FURN_CLEARANCE").length;
    expect(front(all)).toBeLessThan(front(got));
    expect(front(got)).toBe(100);
    const unread = (r: typeof all) =>
      r.coverage!.families.flatMap((f) =>
        (f.skipped ?? []).filter((s) => s.reason === "plan-budget").flatMap((s) => s.codes!),
      );
    expect(unread(all)).toContain("W_FURN_CLEARANCE");
    expect(unread(got)).toEqual([]);
  });

  it("a finding one rule leaves to another stays left to it", () => {
    // W_ROOM_MISSING_DEFINING says the bed is missing, so W_LABEL_PIECE_MISSING, which reads it in the label, does not.
    const src = `plan "P" {
  units mm
  wall id=o exterior thickness 200 { (0,0) (4000,0) (4000,4000) (0,4000) close }
  room id=r at (0,0) size 4000x4000 label "Bed Room" uses bedroom
  window id=n on o at 10% width 1200
  door id=d on o at 90% width 900
  furniture id=w wardrobe at (100,3300) size 1200x600 rotate 180 in r
}`;
    expect(codes(src)).toContain(SINK);
    expect(codes(src, [SINK])).toEqual(codes(src).filter((c) => c !== SINK));
  });
});

describe("what coverage says of a skip", () => {
  it("names the codes under a reason of their own, once however many storeys", () => {
    const skip = ["W_STAIR_NO_VOID", "W_STAIR_TOO_STEEP"];
    const { coverage } = lintWithCoverage(read("townhouse"), { skip });
    const said = coverage!.families.flatMap((f) => (f.skipped ?? []).filter((s) => s.reason === "caller-skipped"));
    expect(said.flatMap((s) => s.codes!).sort()).toEqual([...skip].sort());
    for (const s of said) expect([s.levels, s.rooms, s.why]).toEqual([undefined, undefined, expect.any(String)]);
  });

  it("a family with every code skipped is `skipped`, and the others are as they were", () => {
    const family = "daylight";
    const skip = LINT_RULES.filter((r) => r.family === family).flatMap((r) => r.codes);
    const before = lintCoverage(kitchen())!;
    const after = lintCoverage(kitchen(), { skip })!;
    expect(after.families.find((f) => f.family === family)!.status).toBe("skipped");
    expect(after.families.filter((f) => f.family !== family)).toEqual(
      before.families.filter((f) => f.family !== family),
    );
    expect(after.unclassifiedRooms).toEqual(before.unclassifiedRooms);
  });

  it("every code skipped: no finding, and every family says so", () => {
    expect(codes(kitchen(), CODES)).toEqual([]);
    const coverage = lintCoverage(kitchen(), { skip: CODES });
    expect(coverage!.families.map((f) => f.status)).toEqual(coverage!.families.map(() => "skipped"));
    expect(coverage!.families.flatMap((f) => f.skipped!.flatMap((s) => s.codes ?? [])).sort()).toEqual(
      [...CODES].sort(),
    );
  });
});

describe("skip and expect", () => {
  const expected = kitchen(`expect ${SINK} reason "The sink comes later"`);
  const stale = kitchen('expect W_ROOM_TOO_SMALL reason "Small on purpose"');

  it("an `expect` for a skipped code is not judged: no miss, met or stale", () => {
    expect(lint(expected).find((d) => d.code === SINK)!.expectation).toBeDefined();
    expect(codes(expected, [SINK])).toEqual([HOB]);
    expect(codes(stale)).toContain("W_EXPECT_UNFULFILLED");
    const { diagnostics, coverage } = lintWithCoverage(stale, { skip: ["W_ROOM_TOO_SMALL"] });
    expect(diagnostics.map((d) => d.code)).toEqual([SINK, HOB]);
    const said = coverage!.families.flatMap((f) => f.skipped ?? []).filter((s) => s.codes);
    expect(said.map((s) => [s.reason, s.codes])).toEqual([["caller-skipped", ["W_ROOM_TOO_SMALL"]]]);
  });

  it("an `expect` for another code is judged as before", () => {
    expect(lint(expected, { skip: [HOB] })).toEqual(lint(expected).filter((d) => d.code !== HOB));
    expect(codes(stale, [SINK])).toEqual(codes(stale).filter((c) => c !== SINK));
  });

  it("two of one rule's codes expected, one skipped: the other is still judged", () => {
    // Judging the stale one tries the rule under each profile, where the skipped code speaks too.
    const small = "W_ROOM_TOO_SMALL";
    const rule = LINT_RULES.find((r) => r.codes.includes(small))!;
    const others = rule.codes.filter((c) => c !== small);
    const stale = others.filter((other) => {
      const src = `plan "P" {
  expect ${small} reason "Small on purpose"
  room id=a at (0,0) size 1000x1000 label "Bedroom"
  expect ${other} reason "Stale"
  room id=b at (1000,0) size 5000x4000 label "Bedroom 2"
}`;
      const all = lint(src);
      expect(all.find((d) => d.code === small)!.expectation).toBeDefined();
      expect(lint(src, { skip: [small] }), other).toEqual(all.filter((d) => d.code !== small));
      return all.some((d) => d.code === "W_EXPECT_UNFULFILLED");
    });
    expect(stale.length).toBeGreaterThan(0);
  });

  it("the miss itself can be skipped; a met `expect` keeps its mark", () => {
    expect(codes(stale, ["W_EXPECT_UNFULFILLED"])).toEqual([SINK, HOB]);
    expect(lint(expected, { skip: ["W_EXPECT_UNFULFILLED"] })).toEqual(lint(expected));
  });
});

describe("where `skip` does not reach", () => {
  it("the strict report still fails on a code a JavaScript caller tries to skip", () => {
    const opts = { strict: true, skip: CODES };
    expect(lintReport(kitchen(), opts).ok).toBe(false);
    expect(lintReport(kitchen(), opts)).toEqual(lintReport(kitchen(), { strict: true }));
  });

  it("the check of each suggested edit still reads every code", () => {
    const src = readFileSync("test/keep-corpus/min-clear.arch", "utf8");
    const plain = suggestTopology(src);
    expect(plain.length).toBeGreaterThan(0);
    const opts: object = { skip: CODES }; // only plain JavaScript can pass it
    expect(suggestTopology(src, opts)).toEqual(plain);
  });
});

describe("E_UNKNOWN_LINT_CODE: a `skip` that names no lint code", () => {
  const refused = (skip: unknown) => lintWithCoverage(kitchen(), { skip: loose(skip) });

  it("is catalogued, as an error", () => {
    expect(ERROR_CATALOG.E_UNKNOWN_LINT_CODE?.severity).toBe("error");
  });

  it("is the one diagnostic, at offset 0, with a did-you-mean, and no rule runs", () => {
    const { diagnostics, coverage } = refused([HOB, "W_ROOM_MISING_DEFINING"]);
    expect(diagnostics).toEqual([
      {
        code: "E_UNKNOWN_LINT_CODE",
        severity: "error",
        message: 'Unknown lint code "W_ROOM_MISING_DEFINING" in `skip`, so no rule ran',
        span: { start: 0, end: 0 },
        hints: [`Did you mean "${SINK}"?`],
      },
    ]);
    expect(coverage).toBeNull();
  });

  it("counts the others, and refuses a name every object has, another case and a compile code", () => {
    expect(refused(["W_A", "W_B", "W_B", "W_C"]).diagnostics[0]!.message).toBe(
      'Unknown lint code "W_A" in `skip` (and 2 more), so no rule ran',
    );
    for (const code of ["constructor", "__proto__", HOB.toLowerCase(), "", "W_ROOM_OVERLAP", "E_PARSE"])
      expect(
        refused([code]).diagnostics.map((d) => d.code),
        code,
      ).toEqual(["E_UNKNOWN_LINT_CODE"]);
  });

  it("refuses the three compile warnings `lint()` repeats, which no lint rule declares", () => {
    const src = `plan "P" {
  units mm
  room id=r at (0,0) size 4000x3000 label "Study"
  walls from rooms exterior 200 partition 100
  door id=d at (2000,0) width 900 wall absent
}`;
    expect(codes(src)).toContain("W_DOOR_OFF_WALL");
    for (const code of ["W_DOOR_OFF_WALL", "W_WINDOW_OFF_WALL", "W_OPENING_OFF_WALL"]) {
      expect(CODES).not.toContain(code);
      expect(codes(src, [code])).toEqual(["E_UNKNOWN_LINT_CODE"]);
      expect(ERROR_CATALOG.E_UNKNOWN_LINT_CODE!.fix).toContain(code);
    }
  });

  it("a value of the wrong shape is refused, never thrown", () => {
    for (const v of [SINK, 3, {}, true, [3], [null], [undefined], [[SINK]], [Symbol("x")]])
      expect(refused(v).diagnostics.map((d) => d.code)).toEqual(["E_UNKNOWN_LINT_CODE"]);
    expect(refused(null).diagnostics).toEqual(lint(kitchen()));
  });

  it("a long name is cut to 64 characters and gets no did-you-mean", () => {
    const [d] = refused(["x".repeat(1_000_000)]).diagnostics;
    expect(d!.message).toContain(`"${"x".repeat(64)}"…`);
    expect(d!.message.length).toBeLessThan(200);
    expect(d!.hints).toBeUndefined();
  });

  it("is reported beside an unknown profile and a bad ruleset number", () => {
    const opts = { profile: "nope", skip: ["W_A"], ruleset: { tolMm: Number.NaN } };
    expect(lint(kitchen(), opts).map((d) => d.code)).toEqual([
      "E_UNKNOWN_PROFILE",
      "E_UNKNOWN_LINT_CODE",
      "E_RULESET_VALUE",
    ]);
  });
});
