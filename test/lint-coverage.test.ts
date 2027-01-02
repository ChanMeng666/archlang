/** lint coverage: beside lint(), never inside it; lint coverage: the seam; lint coverage: the skips rules declare; lint coverage: review round 1 (the reviewer's re… */

import { exampleNames } from "./helpers/corpus.js";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  diagnosticToJson,
  LINT_CODE_LAYERS,
  LINT_PROFILE_NAMES,
  lint,
  lintForValidation,
  lintCoverage,
  lintWithCoverage,
  type LintCoverage,
} from "../src/index.js";
import { LINT_RULES } from "../src/lint.js";
import { coverageLine, FAMILY_NOUN, SKIP_WHY } from "../src/lint/coverage.js";
import { storeyAllowance } from "../src/lint/storey-allowance.js";
import { runArch } from "./helpers/cli.js";

/**
 * The lint coverage report (plan-soundness PS2.13, `src/lint/coverage.ts`).
 *
 * The report is ADDITIVE: it is returned beside `lint()`'s diagnostics by `lintWithCoverage()`
 * and appended after `diagnostics` by `arch lint --json`, so nothing that reads diagnostics can
 * see it. That choice is pinned here, together with the typed seam rules declare skips through.
 */

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const EXAMPLES = exampleNames().sort();
const read = (p: string): string => readFileSync(p, "utf8");
const example = (f: string): string => read(join(ROOT, "examples", f));

const family = (c: LintCoverage | null, f: string) => c?.families.find((x) => x.family === f);

const PLAN = (body: string): string => `plan "t" {
  units mm
  grid 50
${body}
}`;
const SHELL = `  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=w_mid partition thickness 100 { (4000,0) (4000,4000) }
  door id=d_entry at (2000,4000) width 900 wall shell
  door id=d_mid at (4000,2000) width 800 wall w_mid
  window at (2000,0) width 1200 wall shell
  window at (6000,2000) width 1000 wall shell`;

describe("lint coverage: beside lint(), never inside it", () => {
  // `lint()` is `lintWithCoverage().diagnostics`, so comparing the two here would prove
  // nothing. That its output did not move is pinned by the byte-identity digest tables
  // (`test/byte-identity-baseline.ts`), which hash `lint()` over the whole corpus.
  it("is null, with no diagnostics, on a plan that does not resolve", () => {
    // `layers` is the static code → layer map (ADR 0032), returned whether or not the plan resolves.
    expect(lintWithCoverage(`plan "x" { room id=a at (0,0) size 1x }`)).toEqual({
      diagnostics: [],
      coverage: null,
      layers: LINT_CODE_LAYERS,
    });
    expect(lintCoverage(`plan "x" { room id=a at (0,0) size 1x }`)).toBeNull();
  });
});

describe("lint coverage: the seam", () => {
  it("every rule declares a family, and every family has a rule and words", () => {
    const used = new Set(LINT_RULES.map((r) => r.family));
    expect([...used].sort()).toEqual(Object.keys(FAMILY_NOUN).sort());
  });

  it("lists every family once, in the order its first rule runs", () => {
    const c = lintCoverage(example("two-bed.arch"))!;
    expect(c.families.map((f) => f.family)).toEqual([...new Set(LINT_RULES.map((r) => r.family))]);
  });

  it("gives every reason its words", () => {
    for (const [reason, why] of Object.entries(SKIP_WHY)) expect(why.length, reason).toBeGreaterThan(0);
  });

  it("is deterministic", () => {
    for (const f of EXAMPLES) expect(lintCoverage(example(f)), f).toEqual(lintCoverage(example(f)));
  }, 60_000);
});

describe("`validate --strict --json` says which checks it did not make (RM9.998)", () => {
  const validate = async (src: string, ...flags: string[]) =>
    JSON.parse((await runArch(["validate", "-", "--json", ...flags], { input: src })).stdout);
  const plan = (site: string, label = "Living") =>
    PLAN(`${site}${SHELL}
  room id=r_liv at (0,0) size 4000x4000 label "${label}"
  room id=r_two at (4000,0) size 2000x4000 label "${label}"`);

  it("names each family that did not fully run, with its reasons once and no rooms", async () => {
    for (const src of [plan(""), plan("", "Zorp"), plan("  site { street south hemisphere north }\n")]) {
      const out = await validate(src, "--strict");
      const want = lintCoverage(src)!
        .families.filter((f) => f.status !== "ran")
        .map(({ family, status, skipped }) => ({
          family,
          status,
          skipped: skipped!.map(({ reason, why }) => ({ reason, why })),
        }));
      expect(out.skipped_checks).toEqual(want);
    }
    expect((await validate(plan(""), "--strict")).skipped_checks).toEqual([
      { family: "orientation", status: "skipped", skipped: [{ reason: "no-site", why: SKIP_WHY["no-site"] }] },
    ]);
    expect((await validate(plan("", "Zorp"), "--strict")).skipped_checks.length).toBeGreaterThan(3);
  });

  it("is an empty list when every family ran, and absent when none did", async () => {
    const all = plan("  site { street south hemisphere north }\n");
    expect((await validate(all, "--strict")).skipped_checks).toEqual([]);
    expect(await validate("plan {", "--strict")).not.toHaveProperty("skipped_checks");
  });

  it("only adds its field: the rest is what it was, and no other call has it", async () => {
    const plain = await validate(plan(""));
    expect(plain).not.toHaveProperty("skipped_checks");
    const { skipped_checks, ...rest } = await validate(plan(""), "--strict");
    expect(skipped_checks).toHaveLength(1);
    expect(Object.keys(rest)).toEqual(Object.keys(plain));
    const staged = await validate(plan(""), "--strict", "--stage", "rooms");
    expect(staged.skipped_checks).toEqual(skipped_checks);
  });

  it("lists what the named ruleset skipped, as `lint --json --profile` has it, under every ruleset", async () => {
    const bedroom = PLAN(`  site { street south hemisphere north }
  wall id=w exterior thickness 200 { (0,0) (3000,0) (3000,2900) (0,2900) close }
  room id=a at (0,0) size 3000x2900 label "Bedroom" uses bedroom
  door id=d at (1500,2900) width 900 wall w
  window at (1500,0) width 1200 wall w`);
    const storey = (n: number) => `  level ${n} {
  room id=a at (0,0) size 2700x5000 label "Bed ${n}" uses bedroom
  furniture bed at (100,100) size 1500x2000
  }`;
    const storeys = PLAN([1, 2].map(storey).join("\n"));
    const reasons = new Set<string>();
    let differs = 0;
    for (const src of [bedroom, storeys]) {
      const byDefault = (await validate(src, "--strict")).skipped_checks;
      for (const profile of LINT_PROFILE_NAMES) {
        const { families } = JSON.parse(
          (await runArch(["lint", "-", "--json", "--profile", profile], { input: src })).stdout,
        ).coverage as LintCoverage;
        const want = families
          .filter((f) => f.status !== "ran")
          .map(({ family, status, skipped }) => ({
            family,
            status,
            skipped: [...new Map(skipped!.map(({ reason, why }) => [reason + why, { reason, why }])).values()],
          }));
        const got = (await validate(src, "--strict", "--profile", profile)).skipped_checks;
        expect(got, profile).toEqual(want);
        // A taste profile in the same run is another ruleset: it must not leak in.
        expect(lintForValidation(src, { profile, taste: "generic" }).skippedChecks, profile).toEqual(want);
        for (const f of want) for (const s of f.skipped) reasons.add(s.reason);
        if (JSON.stringify(got) !== JSON.stringify(byDefault)) differs++;
      }
    }
    expect([...reasons]).toEqual(expect.arrayContaining(["no-bed", "no-dwelling"]));
    expect(differs).toBeGreaterThan(2);
  }, 30_000);

  it("names the net areas a residential ruleset could not measure", () => {
    /** `n` comb-shaped bedrooms of `t` teeth across the same 45 partitions, as `test/net-area-budget.test.ts` has them. */
    const combs = (n: number, t: number): string => {
      const w = 2000 + n * 4000;
      const walls = Array.from({ length: 45 }, (_, i) => 1000 + i * 300).map(
        (y) => `  wall partition thickness 20 { (500,${y}) (${w - 500},${y}) }`,
      );
      const rooms = Array.from({ length: n }, (_, k) => {
        const x = 1000 + k * 4000;
        const p = 3600 / t;
        const teeth = Array.from({ length: t }, (_, j) => {
          const [a, b] = [Math.round(x + 100 + j * p), Math.round(x + 100 + j * p + p / 2)];
          return `(${a},400) (${a},15000) (${b},15000) (${b},400)`;
        }).join(" ");
        return `  room polygon (${x},400) ${teeth} (${x + 3800},400) (${x + 3800},300) (${x},300) label "C${k}" uses bedroom`;
      });
      return `plan "combs" {\n${[...walls, ...rooms].join("\n")}\n}`;
    };
    for (const [src, reason] of [
      [combs(3, 60), "net-area-budget"],
      [combs(1, 200), "net-area-cap"],
    ] as const) {
      const has = (c?: { skipped?: { reason: string }[] }[]) =>
        c!.some((f) => f.skipped?.some((x) => x.reason === reason) === true);
      expect(has(lintForValidation(src).skippedChecks), reason).toBe(false);
      for (const country of ["cn", "uk", "us"]) {
        const profile = `${country}-residential-advisory`;
        expect(has(lintCoverage(src, { profile })?.families), `${reason} ${profile}`).toBe(true);
        expect(has(lintForValidation(src, { profile }).skippedChecks), `${reason} ${profile}`).toBe(true);
      }
    }
  }, 30_000);

  it("says of a named ruleset too that an expectation was not judged", () => {
    const code = "W_ROOM_MISSING_DEFINING";
    const src = PLAN(`expect ${code} reason "later" room id=a at (0,0) size 5000x4000 label "Bedroom" uses bedroom`);
    const rule = LINT_RULES.find((r) => r.codes.includes(code))!;
    const original = rule.check;
    const spy = vi.spyOn(rule, "check").mockImplementation((ctx) => {
      const budget = ctx.building.planSteps;
      if (budget) storeyAllowance(budget).take(budget.left);
      return original(ctx);
    });
    try {
      for (const profile of LINT_PROFILE_NAMES) {
        const skipped = lintForValidation(src, { profile }).skippedChecks!;
        const why = skipped.find((f) => f.family === "annotation")?.skipped.map((s) => s.why);
        expect(why, profile).toContainEqual(expect.stringContaining("expectations were not judged"));
      }
    } finally {
      spy.mockRestore();
    }
  });

  it("lists a reason once however many rooms or storeys it was filed for", async () => {
    const storey = (n: number) =>
      `  level ${n} {\n${Array.from({ length: 30 }, (_, i) => `    room at (${i * 3000},0) size 3000x3000 label "Zorp ${i}"`).join("\n")}\n  }`;
    const out = await validate(PLAN([1, 2].map(storey).join("\n")), "--strict");
    const rooms = out.skipped_checks.find((f: { family: string }) => f.family === "rooms");
    expect(rooms.skipped.filter((s: { reason: string }) => s.reason === "no-uses")).toHaveLength(1);
    expect(JSON.stringify(out.skipped_checks)).not.toContain("Zorp");
  });
});

describe("lint coverage: the skips rules declare", () => {
  it("no site: orientation is skipped; with a site it ran", () => {
    const rooms = `  room id=r_liv at (0,0) size 4000x4000 label "Living" uses living
  room id=r_bed at (4000,0) size 2000x4000 label "Bedroom" uses bedroom`;
    const off = lintCoverage(PLAN(`${SHELL}\n${rooms}`))!;
    expect(family(off, "orientation")).toEqual({
      family: "orientation",
      status: "skipped",
      skipped: [{ reason: "no-site", why: SKIP_WHY["no-site"] }],
    });
    const on = lintCoverage(PLAN(`  site { street south hemisphere north }\n${SHELL}\n${rooms}`))!;
    expect(family(on, "orientation")).toEqual({ family: "orientation", status: "ran" });
    expect(on.unclassifiedRooms).toEqual([]);
    expect(coverageLine(on)).toBeNull();
  });

  it("a room with no classified use: named by its label, its id only in the machine field", () => {
    const src = PLAN(`${SHELL}
  room id=r_snug at (0,0) size 4000x4000 label "Atelier"
  room id=r_bed at (4000,0) size 2000x4000 label "Bedroom" uses bedroom`);
    const c = lintCoverage(src)!;
    expect(c.unclassifiedRooms).toEqual([{ name: "Atelier", id: "r_snug" }]);
    for (const f of ["rooms", "privacy", "daylight", "contents"]) {
      expect(family(c, f), f).toEqual({
        family: f,
        status: "partial",
        skipped: [{ reason: "no-uses", why: SKIP_WHY["no-uses"], rooms: ["Atelier"], roomIds: ["r_snug"] }],
      });
    }
    const line = coverageLine(c)!;
    expect(line).toContain('"Atelier"');
    expect(line).not.toContain("r_snug");
  });

  it("an arc window the analysis gives to no room: daylight skips that room (PS2.8, PS0.12)", () => {
    // A bay closed off by a wall on its chord: the shape attributes its window to no room.
    const bay = (chordWall: boolean) => `plan "Bay" {
  units mm
  grid 50
  wall id=shell exterior thickness 200 { (0,0) (4800,0) (4800,6000) (4000,6000) arc (1400,6000) radius 2000 cw (0,6000) close }
${chordWall ? "  wall id=w_chord partition thickness 100 { (1400,6000) (4000,6000) }\n" : ""}  room id=r_living at (0,0) size 4800x6000 label "Living" uses living
  door id=d_garden at (700,6000) width 900 wall shell swing out
  window id=win_bay on shell at 13000 width 1200
}`;
    const skip = family(lintCoverage(bay(true)), "daylight")!.skipped!.find(
      (s) => s.reason === "arc-window-unattributed",
    );
    expect(skip).toEqual({
      reason: "arc-window-unattributed",
      why: SKIP_WHY["arc-window-unattributed"],
      rooms: ["Living"],
      roomIds: ["r_living"],
    });
    // Where the shape does attribute the window (the bay opens into the room through its chord),
    // nothing is skipped: hillside-villa's living-room bay is one.
    for (const src of [bay(false), example("hillside-villa.arch")])
      expect(JSON.stringify(family(lintCoverage(src), "daylight"))).not.toContain("arc-window-unattributed");
  });

  it("a stair on a one-storey plan: storey matching is skipped", () => {
    const src = PLAN(`${SHELL}
  room id=r_liv at (0,0) size 4000x4000 label "Living" uses living
  room id=r_bed at (4000,0) size 2000x4000 label "Bedroom" uses bedroom
  stair id=st at (500,500) size 900x2400 dir up`);
    expect(family(lintCoverage(src), "vertical")).toEqual({
      family: "vertical",
      status: "skipped",
      skipped: [{ reason: "single-storey", why: SKIP_WHY["single-storey"] }],
    });
    // Without a run, there is nothing to match: not a skip.
    expect(family(lintCoverage(example("two-bed.arch")), "vertical")!.status).toBe("ran");
  });

  it("no way in: the walk and reachability skip, while W_NO_ENTRANCE still runs (partial)", () => {
    const src = PLAN(`  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=w_mid partition thickness 100 { (4000,0) (4000,4000) }
  door id=d_mid at (4000,2000) width 800 wall w_mid
  room id=r_liv at (0,0) size 4000x4000 label "Living" uses living
  room id=r_bed at (4000,0) size 2000x4000 label "Bedroom" uses bedroom
  window at (2000,0) width 1200 wall shell
  window at (6000,2000) width 1000 wall shell`);
    expect(lint(src).map((d) => d.code)).toContain("W_NO_ENTRANCE");
    const c = lintCoverage(src)!;
    const noWay = [{ reason: "no-entrance", why: SKIP_WHY["no-entrance"] }];
    expect(family(c, "reachability")).toEqual({ family: "reachability", status: "partial", skipped: noWay });
    expect(family(c, "circulation")).toEqual({ family: "circulation", status: "partial", skipped: noWay });
  });

  it("a polygon garage: the garage width check declines it", () => {
    const src = PLAN(`  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,6000) (0,6000) close }
  room id=r_gar polygon (0,0) (6000,0) (6000,6000) (3000,6000) (3000,3000) (0,3000) label "Garage" uses garage
  room id=r_hall polygon (0,3000) (3000,3000) (3000,6000) (0,6000) label "Hall" uses hall
  door id=d_entry at (1500,6000) width 900 wall shell`);
    const skip = family(lintCoverage(src), "rooms")!.skipped!;
    expect(skip).toEqual([
      { reason: "non-rectangular-room", why: SKIP_WHY["non-rectangular-room"], rooms: ["Garage"], roomIds: ["r_gar"] },
    ]);
  });

  it("a plan-level skip on every storey is one entry; a family is skipped only when all its rules are", () => {
    const c = lintCoverage(example("townhouse.arch"))!;
    expect(family(c, "orientation")).toEqual({
      family: "orientation",
      status: "skipped",
      skipped: [{ reason: "no-site", why: SKIP_WHY["no-site"] }],
    });
  });
});

describe("lint coverage: review round 1 (the reviewer's repro shapes)", () => {
  it("W_BATH_VIA_BEDROOM's rule declares a room it cannot classify", () => {
    const plan = (label: string) =>
      PLAN(`  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  wall id=w_mid partition thickness 100 { (3000,0) (3000,4000) }
  room id=r_a at (0,0) size 3000x4000 label "${label}"
  room id=r_b at (3000,0) size 3000x4000 label "Bathroom" uses bath
  door id=d_front at (1500,4000) width 900 wall shell
  door id=d_ab at (3000,2000) width 800 wall w_mid
  window at (1500,0) width 1200 wall shell
  furniture double_bed at (200,200) size 1800x2000`);
    const skip = family(lintCoverage(plan("Room A")), "reachability");
    expect(skip).toEqual({
      family: "reachability",
      status: "partial",
      skipped: [{ reason: "no-uses", why: SKIP_WHY["no-uses"], rooms: ["Room A"], roomIds: ["r_a"] }],
    });
    // Classified, nothing is declared.
    expect(family(lintCoverage(plan("Bedroom")), "reachability")!.status).toBe("ran");
  });

  it("W_FIXTURE_BACK_TO_ROOM declares the polygon room it declines", () => {
    const src = PLAN(`  wall id=shell exterior thickness 200 { (0,0) (3000,0) (3000,3000) (0,3000) close }
  room id=r_bath polygon (0,0) (3000,0) (3000,3000) (0,3000) label "Bathroom" uses bath
  door id=d at (1500,3000) width 800 wall shell
  furniture wc at (1200,0) size 400x700 rotate 180`);
    expect(family(lintCoverage(src), "furniture")).toEqual({
      family: "furniture",
      status: "partial",
      skipped: [
        {
          reason: "non-rectangular-room",
          why: SKIP_WHY["non-rectangular-room"],
          rooms: ["Bathroom"],
          roomIds: ["r_bath"],
        },
      ],
    });
  });

  it("a storey whose only door out is a balcony door is not called 'no entrance'", () => {
    const src = read(join(ROOT, "test/defect-corpus/clearances/masked-route-balcony-door.arch")).replace(
      /^ {2}door id=d_front .*\n/m,
      "",
    );
    const privacy = family(lintCoverage(src), "privacy")!;
    expect(privacy.skipped).toContainEqual({
      reason: "balcony-only-entrance",
      why: "the only way in is a balcony or terrace door",
    });
    expect(privacy.skipped!.map((s) => s.reason)).not.toContain("no-entrance");
  });

  it("explains an unmeasured curved doorway even when a slanted straight wall was skipped first", () => {
    const arc = `wall id=w partition thickness 100 { (100,1200) arc (3700,1200) radius 3000 cw }
    opening at (1500,627) width 900`;
    const straight = `wall id=s partition thickness 100 { (5000,0) (7000,2000) }
    opening at (6000,1000) width 900`;
    for (const src of [arc, straight + "\n" + arc, arc + "\n" + straight]) {
      const doors = family(lintCoverage(PLAN(src))!, "doors")!;
      expect(doors.skipped?.find((s) => s.reason === "unsupported-host-geometry")?.why).toBe(
        "the wall at the door has no usable axis or the inside face is unclear",
      );
    }
  });

  it("no-site is declared only when the orientation rule had a habitable room with a window to judge", () => {
    const fragment = `plan "Fragment" { units mm wall id=w exterior thickness 200 { (0,0) (3000,0) } }`;
    expect(coverageLine(lintCoverage(fragment)!)).toBeNull();
    for (const f of ["lib/doors.arch", "lib/fixtures.arch", "lib/furniture.arch"])
      expect(coverageLine(lintCoverage(example(f))!), f).toBeNull();
    expect(family(lintCoverage(example("two-bed.arch")), "orientation")!.skipped).toEqual([
      { reason: "no-site", why: SKIP_WHY["no-site"] },
    ]);
  });

  it("a door on an angled wall: the doorway-landing check declares it", () => {
    const src = PLAN(`  wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,3000) (3000,6000) (0,6000) close }
  room id=r polygon (0,0) (6000,0) (6000,3000) (3000,6000) (0,6000) label "Cafe" uses dining
  door id=d on shell at 11100 width 900
  window on shell at 3000 width 1500`);
    expect(family(lintCoverage(src), "doors")!.skipped).toEqual([
      { reason: "unsupported-host-geometry", why: "the door's wall is angled or curved" },
    ]);
  });

  it("the human line counts what it names: same-label rooms on two storeys are named per storey", () => {
    const storey = (n: number) => `  level ${n} {
    wall id=shell exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
    wall id=w_mid partition thickness 100 { (3000,0) (3000,4000) }
    room id=r_store at (0,0) size 3000x4000 label "Box"
    room id=r_bed at (3000,0) size 3000x4000 label "Bedroom" uses bedroom
    door id=d_in at (4500,4000) width 900 wall shell
    door id=d_mid at (3000,2000) width 800 wall w_mid
    window at (4500,0) width 1200 wall shell
  }`;
    const c = lintCoverage(PLAN(`${storey(1)}\n${storey(2)}`))!;
    expect(c.unclassifiedRooms.map((r) => [r.name, r.level])).toEqual([
      ["Box", 1],
      ["Box", 2],
    ]);
    expect(coverageLine(c)).toContain('2 rooms with no classified use ("Box" on level 1 and "Box" on level 2)');
  });
});

describe("lint coverage: the CLI appends it", () => {
  const cli = (args: string[]) => runArch(args, { cwd: ROOT });

  it("--json: `coverage` is the last key, and every key before it is the report without it", async () => {
    const r = await cli(["lint", "examples/hillside-villa.arch", "--json"]);
    expect(r.status).toBe(0);
    const o = JSON.parse(r.stdout) as Record<string, unknown>;
    expect(Object.keys(o)).toEqual(["summary", "ok", "strict", "diagnostics", "coverage"]);
    const src = example("hillside-villa.arch");
    expect(o.diagnostics).toEqual(lint(src).map((d) => diagnosticToJson(src, d)));
    expect(o.coverage).toEqual(lintCoverage(src));
    // The bytes before the appended key are the bytes the report had without it.
    const { coverage: _c, ...rest } = o;
    expect(r.stdout.startsWith(JSON.stringify(rest, null, 2).slice(0, -2))).toBe(true);
  });

  it("--json with a display filter: coverage still follows the filter fields", async () => {
    const r = await cli(["lint", "examples/hillside-villa.arch", "--json", "--code", "W_PATH_TOO_NARROW"]);
    expect(Object.keys(JSON.parse(r.stdout))).toEqual([
      "summary",
      "ok",
      "strict",
      "filtered",
      "total_diagnostics",
      "diagnostics",
      "coverage",
    ]);
  });

  it("human: exactly one stderr line when something was skipped, none when nothing was, stdout unchanged", async () => {
    const skipped = await cli(["lint", "examples/two-bed.arch"]);
    expect(skipped.stderr.split("\n").filter((l) => l.includes("lint coverage:"))).toEqual([
      "  lint coverage: skipped orientation (the plan declares no site).",
    ]);
    const none = await cli(["lint", "examples/bungalow.arch"]);
    expect(coverageLine(lintCoverage(example("bungalow.arch"))!)).toBeNull();
    expect(none.stderr).not.toContain("lint coverage");
    expect((await cli(["lint", "examples/two-bed.arch", "--quiet"])).stderr).not.toContain("lint coverage");
  });

  it("validate never prints it", async () => {
    const r = await cli(["validate", "examples/two-bed.arch", "--json"]);
    expect(Object.keys(JSON.parse(r.stdout))).not.toContain("coverage");
    expect((await cli(["validate", "examples/two-bed.arch"])).stderr).not.toContain("lint coverage");
  });
});
