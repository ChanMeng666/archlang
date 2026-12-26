/**
 * Product roadmap RM9.6, coverage class CV11: `W_HOB_NO_LANDING`, a cooking surface without the
 * worktop NKBA Kitchen Planning Guidelines guideline 17 asks beside it (12 in, 305 mm, on one side and
 * 15 in, 381 mm, on the other). A side's landing is the run of `counter`/`worktop` pieces abutting the
 * hob's side face with no gap.
 *
 * Each finding is shown beside the same plan with its cause removed, so a test cannot pass because
 * the rule never ran; the hint's quoted counters are pasted and must clear the hob and raise nothing.
 */
import { snapToGrid } from "../src/num-format.js";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe as suite, expect, it } from "vitest";
import { compile, type Diagnostic, ERROR_CATALOG, lint, lintCoverage, lintWithCoverage } from "../src/index.js";
import { LINT_PROFILE_NAMES } from "../src/lint/ruleset.js";
import { ruleRefOf } from "../src/lint/rule-ref.js";
import type { LintContext } from "../src/lint/context.js";
import { pasteFailureWhy } from "../src/lint/rules/per-room.js";
import { EXAMPLE_FILES, EXAMPLES_WORLD } from "./helpers/d4-oracle.js";
import { settleWorkerRpc, yieldToEventLoop } from "./helpers/event-loop.js";

const CODE = "W_HOB_NO_LANDING";
const ROOT = join(__dirname, "..");
const read = (rel: string): string => readFileSync(join(ROOT, rel), "utf8");
const of = (src: string, opts: Parameters<typeof lint>[1] = {}): Diagnostic[] =>
  lint(src, opts).filter((d) => d.code === CODE);

const CASE = read("test/defect-corpus/clearances/hob-no-landing.arch");
const TWIN = read("test/defect-corpus/clearances/hob-no-landing.clean.arch");
const STOVE = "  furniture stove against r_kitchen.top offset 2400 size 600x600\n";
/** The case with one line replaced (the line must be there, so a variant never tests the case itself). */
const edit = (from: string, to: string): string => {
  expect(CASE).toContain(from);
  return CASE.replace(from, to);
};
/** `src` with `stmts` written after the line `at` ends on. */
const pasteAfter = (src: string, at: number, stmts: readonly string[]): string => {
  const eol = src.indexOf("\n", at);
  return `${src.slice(0, eol + 1)}${stmts.map((s) => `  ${s}\n`).join("")}${src.slice(eol + 1)}`;
};
const quoted = (d: Diagnostic): string[] =>
  [...(d.hints?.[0] ?? "").matchAll(/`(furniture [^`]+)`/g)].map((m) => m[1]!);
const codes = (src: string, opts: Parameters<typeof lint>[1] = {}): Map<string, number> => {
  const m = new Map<string, number>();
  for (const d of [...compile(src, { noCache: true }).diagnostics, ...lint(src, opts)])
    m.set(d.code ?? "", (m.get(d.code ?? "") ?? 0) + 1);
  return m;
};

suite("W_HOB_NO_LANDING", () => {
  it("reports the public case once, at the stove, and quotes the counter that lands it", () => {
    const ds = of(CASE);
    expect(ds).toHaveLength(1);
    const d = ds[0]!;
    expect(d.severity).toBe("warning");
    expect(CASE.slice(d.span!.start, d.span!.end)).toBe(STOVE.trim());
    expect(d.message).toBe(
      "The stove in Kitchen has 0 mm of worktop on one side and 600 mm on the other; a cooking surface needs 305 mm of counter abutting one side and 381 mm the other to land a pan on.",
    );
    expect(d.hints).toEqual([
      'The stove in "Kitchen" lands on 0 mm and 600 mm of worktop (the ruleset\'s `hobLandingMm` is 305 mm and `hobLandingLongMm` 381 mm, NKBA guideline 17): add `furniture counter against r_kitchen.top offset 2875 size 350x600`, which abuts its run with no gap. A sink, a fridge or bare floor is not a landing.',
    ]);
  });

  it("the twin is the case with the hint's counter pasted, and lints clean", () => {
    const d = of(CASE)[0]!;
    const body = (s: string) => s.slice(s.indexOf("plan "));
    const pasted = CASE.replace(
      /\n}\s*$/,
      `\n${quoted(d)
        .map((s) => `  ${s}`)
        .join("\n")}\n}\n`,
    );
    expect(body(pasted).replace(/^plan "[^"]*"/, "")).toBe(body(TWIN).replace(/^plan "[^"]*"/, ""));
    expect(lint(TWIN)).toEqual([]);
  });

  it("counts only counters that abut the hob with no gap, each abutting the one before", () => {
    const right = "  furniture counter against r_kitchen.top offset 2900 size 400x600\n";
    expect(of(`${CASE.replace(/}\s*$/, "")}${right}}\n`)).toEqual([]);
    // 1 mm of floor between the hob and the counter: no landing that side.
    expect(
      of(`${CASE.replace(/}\s*$/, "")}  furniture counter against r_kitchen.top offset 2901 size 400x600\n}\n`),
    ).toHaveLength(1);
    // Two short counters in a run, each abutting the one before, land the pair (200 + 200 mm).
    const run =
      "  furniture counter against r_kitchen.top offset 2800 size 200x600\n  furniture counter against r_kitchen.top offset 3000 size 200x600\n";
    expect(of(`${CASE.replace(/}\s*$/, "")}${run}}\n`)).toEqual([]);
  });

  it("a sink, a dishwasher, an oven or a bar counter beside the hob lands nothing", () => {
    // Guideline 17 asks for landing area, the worktop a pan is set down on: a dishwasher or an oven
    // under the worktop beside the hob is drawn as its own piece, not as worktop, so it is not one
    // (the coordinator's reading of the source, PR #1092 round 2). A fridge is W_HOB_FRIDGE_GAP's.
    for (const piece of ["kitchen_sink", "dishwasher", "oven", "bar_counter"]) {
      const src = `${CASE.replace(/}\s*$/, "")}  furniture ${piece} against r_kitchen.top offset 2900 size 400x600\n}\n`;
      expect(of(src), piece).toHaveLength(1);
    }
  });

  it("a hob at the end of its run, its side walls leaving no room for the pair, is not judged (PS2.59)", () => {
    // The stove against the east wall's face (x 4300-4900), the counter on its west side.
    const src = edit(STOVE, "  furniture stove against r_kitchen.top offset 4600 size 600x600\n")
      .replace(
        "  furniture counter against r_kitchen.top offset 1800 size 600x600\n",
        "  furniture counter against r_kitchen.top offset 4000 size 600x600\n",
      )
      .replace("  furniture fridge against r_kitchen.top offset 4100 size 600x650\n", "");
    expect(of(src)).toEqual([]);
  });

  it("a hob W_HOB_FRIDGE_GAP reports is judged here too, so both come at once (RM9.572)", () => {
    const src = edit(
      "  furniture fridge against r_kitchen.top offset 4100 size 600x650\n",
      "  furniture fridge against r_kitchen.top offset 3100 size 600x650\n",
    );
    expect(lint(src).map((d) => d.code)).toContain("W_HOB_FRIDGE_GAP");
    expect(of(src)).toHaveLength(1);
    // Its other side has 600 mm already, so the fridge's side needs the lesser figure alone.
    const gap = (s: string) => lint(s).filter((d) => d.code === "W_HOB_FRIDGE_GAP");
    expect(gap(src)[0]!.hints![0]).toContain("205 mm further along the run and put a worktop in the gap");
    // With no worktop at all, one move answers both: 100 mm off, 281 mm more leaves the 381 mm.
    const bare = src.replace(/^ {2}furniture counter .*\n/gm, "").replace(/grid \d+/, "grid 1");
    expect(bare).not.toContain("furniture counter");
    expect(gap(bare)[0]!.hints![0]).toContain(
      "205 mm further along the run (281 mm leaves the 381 mm of worktop `W_HOB_NO_LANDING` asks for on one side)",
    );
    // Moved so (1 mm more, for a middle on a whole millimetre), and both counters stood.
    const stand = (at: number, w: number) => `  furniture counter against r_kitchen.top offset ${at} size ${w}x600\n`;
    const both = bare
      .replace("offset 3100 size 600x650", "offset 3382 size 600x650")
      .replace(STOVE, `${STOVE}${stand(2891, 382)}${stand(1947, 306)}`);
    expect([gap(both), of(both)]).toEqual([[], []]);
    // Moving the fridge away answers its own warning and leaves the worktop's as it was.
    expect(of(CASE)).toHaveLength(1);
    expect(lint(CASE).map((d) => d.code)).not.toContain("W_HOB_FRIDGE_GAP");
  });

  it("a plan that reads as non-residential is not judged and is declared; residential-basic judges it", () => {
    const cafe = CASE.replace('label "Kitchen" uses kitchen', 'label "Cafe Kitchen" uses kitchen').replace(
      'label "Living" uses living',
      'label "Cafe" uses dining',
    );
    expect(of(cafe)).toEqual([]);
    const furniture = lintCoverage(cafe)!.families.find((f) => f.family === "furniture")!;
    expect(furniture.skipped?.map((s) => s.reason)).toEqual(["non-dwelling"]);
    expect(of(cafe, { profile: "residential-basic" })).toHaveLength(1);
    // A home's coverage gains no skip from the rule.
    expect(lintCoverage(CASE)!.families.find((f) => f.family === "furniture")!.status).toBe("ran");
  });

  it("the longer side needs the 381 mm figure: 350 mm each side warns, 350 and 400 mm do not", () => {
    // The 305 mm counter on the hob's west side cut to 350 mm, and 350 mm abutting its east side.
    const west = edit(
      "  furniture counter against r_kitchen.top offset 1800 size 600x600\n",
      "  furniture counter against r_kitchen.top offset 1925 size 350x600\n",
    );
    const pair = (east: number): string =>
      west.replace(
        /}\s*$/,
        `  furniture counter against r_kitchen.top offset ${2700 + east / 2} size ${east}x600\n}\n`,
      );
    const ds = of(pair(350));
    expect(ds).toHaveLength(1);
    expect(ds[0]!.message).toBe(
      "The stove in Kitchen has 350 mm of worktop on one side and 350 mm on the other; a cooking surface needs 305 mm of counter abutting one side and 381 mm the other to land a pan on.",
    );
    // The shorter side clears `hobLandingMm`, so the figure cited is the longer side's.
    expect(ruleRefOf(ds[0]!)?.key).toBe("hobLandingLongMm");
    expect(of(pair(350), { ruleset: { hobLandingLongMm: null } })).toEqual([]);
    expect(of(pair(400))).toEqual([]);
  });

  it("each figure is the ruleset's: both null turn it off, one null drops that side's half", () => {
    expect(of(CASE, { ruleset: { hobLandingMm: null, hobLandingLongMm: null } })).toEqual([]);
    // 600 mm one side, 0 the other: with only the 381 mm figure, the 600 mm side lands it.
    expect(of(CASE, { ruleset: { hobLandingMm: null } })).toEqual([]);
    expect(of(CASE, { ruleset: { hobLandingLongMm: null } })).toHaveLength(1);
  });

  /**
   * The plans under examples/ that report it, by profile: none. Main's showcase plans added after the
   * rule's first round did (thirteen kitchens, PR #1092 round 2); the examples PR #1279 (RM-D73) gave
   * each hob a worktop either side, so the set is empty again and a plan that reports it is a finding.
   */
  const ALL = ["default", ...LINT_PROFILE_NAMES];
  const KITCHENS_SHORT_OF_A_LANDING: Readonly<Record<string, readonly string[]>> = {};

  it("is silent over every plan under examples/ under every profile", async () => {
    await settleWorkerRpc();
    const files = Object.entries(EXAMPLE_FILES);
    expect(files.length).toBeGreaterThan(40);
    const got: Record<string, string[]> = {};
    for (const [f, src] of files)
      for (const p of ALL) {
        const n = of(src, { world: EXAMPLES_WORLD, ...(p === "default" ? {} : { profile: p }) }).length;
        expect(n, `${f} ${p}`).toBeLessThanOrEqual(1);
        if (n) got[f] = [...(got[f] ?? []), p];
        await yieldToEventLoop();
      }
    expect(got).toEqual(KITCHENS_SHORT_OF_A_LANDING);
  }, 120_000);

  it("a defining-set hint with no landed set quoted says which check refused it (PR #1092 round 2)", () => {
    // Only the grid failure reads the context; these three never do.
    const ctx = {} as LintContext;
    const why = (["no-landing", "landing-refused", "landing-unverified"] as const).map((f) => pasteFailureWhy(ctx, f));
    expect(new Set(why).size).toBe(3);
    for (const w of why) expect(w).toContain("`W_HOB_NO_LANDING`");
    expect(why[0]).toContain("no run here stands a worktop each side of it");
    expect(why[1]).toContain("would raise another finding here or change a piece");
    // The landed set's check spends the clearance allowance, which files no `hint-budget` skip.
    expect(why[2]).toContain("as many landed sets as it may");
    expect(why[2]).not.toContain("hint-budget");
  });

  it("the catalogue's example reports it and its fixed form does not", () => {
    const e = ERROR_CATALOG[CODE]!;
    const wrap = (b: string) =>
      `plan "T" {\n  units mm\n${b
        .split("\n")
        .map((l) => `  ${l}`)
        .join("\n")}\n}\n`;
    expect(of(wrap(e.example!))).toHaveLength(1);
    expect(of(wrap(e.fixed!))).toEqual([]);
  });
});

/** Kitchens off a hall, a run of pieces along the north wall in a seeded order, widths and gaps. */
function* kitchens(seed0: number, n: number): Generator<string> {
  let seed = seed0;
  const rnd = (): number => {
    seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const pick = <T>(a: readonly T[]): T => a[Math.floor(rnd() * a.length)]!;
  for (let k = 0; k < n; k++) {
    const grid = pick([50, 100]);
    const g = (v: number) => snapToGrid(v, grid);
    const W = g(3000 + rnd() * 3000);
    const H = g(2400 + rnd() * 1600);
    let x = g(rnd() * 600);
    const lines: string[] = [];
    for (const word of ["kitchen_sink", "counter", "stove", "counter", "fridge"]) {
      if (word === "counter" && rnd() < 0.4) continue;
      const w = word === "counter" ? g(100 + rnd() * 700) : word === "kitchen_sink" ? 800 : 600;
      if (x + w > W - 100) break;
      lines.push(`  furniture ${word} against r_k.top offset ${x + w / 2} size ${w}x600`);
      x += w + (rnd() < 0.5 ? 0 : g(rnd() * 500));
    }
    yield `plan "K" {
  units mm
  grid ${grid}
  wall id=shell exterior thickness 200 { (0,0) (${W},0) (${W},${H + 3000}) (0,${H + 3000}) close }
  wall id=w_mid partition thickness 100 { (0,${H}) (${W},${H}) }
  room id=r_k at (0,0) size ${W}x${H} label "Kitchen" uses kitchen
  room id=r_h at (0,${H}) size ${W}x3000 label "Living" uses living
  door id=d_in at (${g(W / 2)},${H + 3000}) width 900 wall shell
  door id=d_k at (${g(W - 700)},${H}) width 800 wall w_mid swing into r_h
  window at (0,${g(H / 2)}) width 900 wall shell
  window at (${g(W / 3)},${H + 3000}) width 900 wall shell
${lines.join("\n")}
}
`;
  }
}

suite("the hint's quoted counters, pasted, land the hob and raise nothing", () => {
  it("over seeded kitchens and the tracked plans that report it, under each ruleset", () => {
    const tracked = [
      "test/defect-corpus/clearances/fridge-over-window-end.arch",
      "test/defect-corpus/clearances/hob-no-landing.arch",
      "eval/goldens/galley-kitchen.arch",
      "eval/goldens/accessible-bath.arch",
      "test/plans/plan-soundness/audits/first-contact-plans/2-house.arch",
      "test/taste-corpus/r20-bath-off-the-stack.arch",
    ].map(read);
    let pasted = 0;
    let reported = 0;
    for (const src of [...kitchens(1129, 90), ...tracked])
      for (const p of [undefined, "accessibility-advisory"]) {
        const opts = p ? { profile: p } : {};
        const before = codes(src, opts);
        for (const d of of(src, opts)) {
          reported++;
          const stmts = quoted(d);
          if (stmts.length === 0) continue;
          pasted++;
          const after = pasteAfter(src, d.span!.end, stmts);
          expect(
            of(after, opts).filter((x) => x.span!.start === d.span!.start),
            after,
          ).toEqual([]);
          const gained = [...codes(after, opts)].filter(([c, k]) => k > (before.get(c) ?? 0)).map(([c]) => c);
          expect(gained, after).toEqual([]);
        }
      }
    // Not vacuous: most reports quote a fix that pastes clean.
    expect(reported).toBeGreaterThan(40);
    expect(pasted).toBeGreaterThan(reported / 3);
  }, 120_000);
});

suite("quoting the counters is counted (RM9.581)", () => {
  /** One kitchen of `n` hobs 2 m apart on its top wall, and `m` short partitions standing clear of them. */
  const row = (n: number, m = 0): string => {
    const w = n * 2000 + 2000;
    const step = Math.floor((w - 1000) / Math.max(1, m));
    return `plan "Row" {
  units mm
  wall id=s exterior thickness 200 { (0,0) (${w},0) (${w},4000) (0,4000) close }
  room id=r at (0,0) size ${w}x4000 uses kitchen
  for i in 0..${n} { furniture hob at (1000 + i * 2000, 100) size 600x600 }
  for i in 0..${m} { wall partition thickness 100 { (500 + i * ${step}, 3000) (500 + i * ${step}, 3400) } }
}`;
  };
  const read = (src: string) => {
    const { diagnostics, coverage } = lintWithCoverage(src);
    const found = diagnostics.filter((d) => d.code === CODE);
    const short = (coverage!.families.find((f) => f.family === "furniture")!.skipped ?? []).map((s) => s.reason);
    return { found, quotes: found.filter((d) => quoted(d).length === 2).length, short };
  };

  it("a row of 1,200 hobs quotes every one", () => {
    const { found, quotes, short } = read(row(1200));
    expect([found.length, quotes]).toEqual([1200, 1200]);
    expect(short).not.toContain("hint-budget");
  }, 30_000);

  it("past the storey's steps each hob is still named, the hint says how much, and the report says so", () => {
    const { found, quotes, short } = read(row(1200, 1200));
    expect(found).toHaveLength(1200);
    expect(quotes).toBeGreaterThan(300);
    expect(quotes).toBeLessThan(1200);
    // In order: once it is short, nothing after is tried.
    expect(found.findIndex((d) => quoted(d).length === 0)).toBe(quotes);
    expect(found.at(-1)!.hints![0]).toMatch(
      /305 mm of counter against one side and 381 mm of counter against the other/,
    );
    expect(found.at(-1)!.message).toBe(found[0]!.message);
    expect(short).toContain("hint-budget");
  }, 30_000);

  it("checking other rooms' quoted sets takes nothing from it: a floor of 50 kitchens", () => {
    const rooms = Array.from({ length: 50 }, (_, i) => {
      const [x, y] = [(i % 10) * 4000, Math.floor(i / 10) * 3000];
      return `  room id=k${i} at (${x},${y}) size 4000x3000 uses kitchen
  furniture hob against k${i}.top offset 2000 size 600x600`;
    });
    const { found, quotes } = read(`plan "Flats" {
  units mm
${rooms.join("\n")}
  walls from rooms exterior 200 partition 100
}`);
    expect([found.length, quotes]).toEqual([50, 50]);
  }, 30_000);
});
