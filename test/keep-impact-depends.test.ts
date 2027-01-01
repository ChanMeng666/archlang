/**
 * Keep grades and evaluated limits in `archlang impact`, dependencies in `describe --facts depends`
 * and Plan JSON's note on the keeps it drops (ADR 0033, PS4.3b, PS4.11, RM9.748).
 *
 * - The widening drill's `impact --set AW=4500` reproduces design §9 exactly, human and JSON, and
 *   reports the broken hard keep once (under `keeps`, never also under `diagnostics`).
 * - Matching by storey, instance, text and limit: a `for`-generated keep, a keep an `if` adds or
 *   removes, and a level-2 keep held and broken (targets read on their own storey).
 * - `depends.keeps` for the drill, the implied/conflict/redundant cases of §5, and R5's snapping
 *   rule; then a soundness law: a keep the source alone implies always holds, and one the
 *   source alone contradicts never does.
 * - PS4.11: `compile -f json` says how many keeps it left out.
 */

import { readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { MAX_KEEP_PATHS } from "../src/analyze/keep-facts.js";
import { cmdImpact } from "../src/cli/commands-analyze.js";
import { cmdCompile } from "../src/cli/commands-render.js";
import { type CliIo, nodeIo, parseArgs } from "../src/cli/io.js";
import { applyLetOverride, compile, describe, impact, planToJson } from "../src/index.js";
import type { ImpactReport, KeepFact, KeepImpact } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { KEEP_CORPUS_DIR, keepCorpus } from "./helpers/keep-harness.js";

const read = (p: string): string => readFileSync(p, "utf8");
const plan = (body: string, grid = 50): string => `plan "t" {\n  units mm\n  grid ${grid}\n${body}\n}\n`;

/** Run a CLI command in-process: exit code, stdout and stderr. */
async function run(
  cmd: (a: ReturnType<typeof parseArgs>, io: CliIo) => number | Promise<number>,
  argv: string[],
): Promise<{ exit: number; stdout: string; stderr: string }> {
  let stdout = "";
  let stderr = "";
  const write = process.stdout.write.bind(process.stdout);
  const writeErr = process.stderr.write.bind(process.stderr);
  const sink =
    (to: "out" | "err") =>
    (chunk: string | Uint8Array): boolean => {
      const s = typeof chunk === "string" ? chunk : Buffer.from(chunk).toString("utf8");
      if (to === "out") stdout += s;
      else stderr += s;
      return true;
    };
  process.stdout.write = sink("out") as typeof process.stdout.write;
  process.stderr.write = sink("err") as typeof process.stderr.write;
  try {
    const exit = await cmd(parseArgs(argv), nodeIo());
    return { exit, stdout, stderr };
  } finally {
    process.stdout.write = write;
    process.stderr.write = writeErr;
  }
}

/** Rows without their spans (pinned once, on the drill). */
const noSpan = (ks: readonly KeepImpact[]): Omit<KeepImpact, "span">[] => ks.map(({ span: _span, ...k }) => k);

function setImpact(src: string, name: string, value: string): ImpactReport {
  const o = applyLetOverride(src, name, value);
  if (!o.ok) throw new Error(JSON.stringify(o.diagnostics));
  return impact(src, o.source);
}

// ---- the widening drill (design §9) ------------------------------------------------------

suite("keep · impact: the widening drill (design §9), through the CLI", () => {
  const file = `${KEEP_CORPUS_DIR}/widen-before.arch`;

  it("the human report: today's sections, then the keeps, exactly as §9 prints them", async () => {
    const r = await run(cmdImpact, [file, "--set", "AW=4500"]);
    expect(r.exit).toBe(0);
    const lines = r.stdout.trimEnd().split("\n");
    // Today's sections, unchanged but for the keep code, which is not among them. Held: the
    // walls written at fixed coordinates that lay on the edges that moved (PS4.5 contacts).
    expect(lines.slice(0, 16)).toEqual([
      "AW: 4000 → 4500",
      "Lets (1):",
      "  AW: 4000 → 4500",
      "Changed (3):",
      "  room a resized (20 m² → 22.5 m²; right edge +500 mm)",
      "    why: reads AW (4000 → 4500)",
      "  room b moved 500 mm right",
      "    why: on a (resized) ← reads AW (4000 → 4500)",
      "  door door_2 re-hosted: joins a and b → nothing",
      "    why: joins a (resized) ← reads AW (4000 → 4500)",
      // RM9.381: the drill has a second storey.
      "Storeys compared:",
      "  levels 1, 2: rooms, walls (line and thickness of those not demolished), openings, furniture and all other elements but roofs, held, floor area totals, roofs and roof windows (outline, planes, place and size of those not demolished), diagnostics, keeps, automatic ids",
      "  level 1 (NOT level 2): locks",
      "Held (2):",
      "  wall p stayed at x 4000 while a.right / b.left moved to x 4500 (500 mm)",
      "  wall shell stayed at x 8000 while b.right moved to x 8500 (500 mm)",
    ]);
    const broke = lines.slice(lines.indexOf("Broke (3):") + 1, lines.indexOf("Healed (0): none"));
    expect(broke.map((l) => l.split(":")[0])).toEqual([
      "  W_BOUNDARY_NO_WALL on b (level 1)",
      "  W_ROOM_DISCONNECTED on b (level 1)",
      "  W_ROOM_OUTSIDE_SHELL on b (level 1)",
    ]);
    expect(lines.slice(lines.indexOf("Healed (0): none"))).toEqual([
      "Healed (0): none",
      // RM9.347 adds the bed at a window alongside the stair without a void on both plans.
      "Unchanged diagnostics: 3",
      "Keeps broke (3):",
      "  keep align a.right b.left p (hard, level 1): residual 0 → -500 mm at p",
      "    changed: a, b",
      "  keep min clear b 3800 (soft, level 1): residual 50 → -400 mm",
      "    changed: b",
      "  keep stacked b on levels 1 2 (advisory): residual 0 → -500 mm at b, level 2, left edge",
      "    changed: b",
      "Keeps held (0): none",
      "Keeps healed (0): none",
    ]);
    expect(r.stdout).not.toContain("W_KEEP_VIOLATED");
  });

  it("the JSON: `keeps` after `diagnostics`, as §9 prints it (plus each row's occurrence and span); nothing double-reported", async () => {
    const r = await run(cmdImpact, [file, "--set", "AW=4500", "--json"]);
    const j = JSON.parse(r.stdout) as ImpactReport & { set: unknown };
    expect(Object.keys(j)).toEqual([
      "ok",
      "set",
      "lets",
      "changed",
      "held",
      "diagnostics",
      "keeps",
      "totals",
      "coverage",
      "summary",
    ]);
    expect(j.keeps).toEqual({
      broke: [
        {
          keep: "align a.right b.left p",
          grade: "hard",
          level: 1,
          occurrence: 1,
          residual_mm: { before: 0, after: -500 },
          at: { target: "p" },
          changed: ["a", "b"],
          span: [585, 612],
        },
        {
          keep: "min clear b 3800",
          grade: "soft",
          level: 1,
          occurrence: 1,
          residual_mm: { before: 50, after: -400 },
          changed: ["b"],
          span: [617, 643],
        },
        {
          keep: "stacked b on levels 1 2",
          grade: "advisory",
          occurrence: 1,
          residual_mm: { before: 0, after: -500 },
          at: { target: "b", level: 2, edge: "left" },
          changed: ["b"],
          span: [1059, 1096],
        },
      ],
      held: [],
      healed: [],
      added: [],
      removed: [],
      unchanged_count: 0,
    });
    const codes = [...j.diagnostics.broke, ...j.diagnostics.healed].map((d) => d.code);
    expect(codes).toEqual(["W_BOUNDARY_NO_WALL", "W_ROOM_DISCONNECTED", "W_ROOM_OUTSIDE_SHELL"]);
    // The after side does raise it: the keep row is the one report of it.
    const after = applyLetOverride(read(file), "AW", "4500");
    expect(after.ok).toBe(true);
  });

  it("read backwards (`--against` the wider plan), the three keeps heal", () => {
    const r = impact(read(`${KEEP_CORPUS_DIR}/widen-after.arch`), read(file));
    expect(r.keeps!.healed.map((k) => [k.keep, k.residual_mm])).toEqual([
      ["align a.right b.left p", { before: -500, after: 0 }],
      ["min clear b 3800", { before: -400, after: 50 }],
      ["stacked b on levels 1 2", { before: -500, after: 0 }],
    ]);
    expect(r.diagnostics.healed.map((d) => d.code)).not.toContain("W_KEEP_VIOLATED");
  });

  it("a fourth keep `align a.right b.left` is held: both targets moved, residual 0 → 0", () => {
    const src = read(file).replace(
      "    keep min clear b 3800 soft\n",
      "    keep min clear b 3800 soft\n    keep align a.right b.left\n",
    );
    const r = setImpact(src, "AW", "4500");
    expect(noSpan(r.keeps!.held)).toEqual([
      {
        keep: "align a.right b.left",
        grade: "hard",
        level: 1,
        occurrence: 1,
        residual_mm: { before: 0, after: 0 },
        changed: ["a", "b"],
      },
    ]);
  });

  it("a keep-free plan has no `keeps` key, and a plan whose keeps never move counts them unchanged", () => {
    expect("keeps" in impact(read("examples/studio.arch"), read("examples/studio.arch"))).toBe(false);
    const same = impact(read(file), read(file));
    expect(same.keeps).toEqual({ broke: [], held: [], healed: [], added: [], removed: [], unchanged_count: 3 });
  });

  it("a side that does not resolve: nothing compared, no `keeps`, and no warning, the keep code included (RM9.932)", () => {
    const broken = read(`${KEEP_CORPUS_DIR}/widen-after.arch`).replace("room id=b ", "room id=b at ");
    const r = impact(broken, read(`${KEEP_CORPUS_DIR}/widen-after.arch`));
    expect(r.ok).toBe(false);
    expect("keeps" in r).toBe(false);
    expect(compile(read(`${KEEP_CORPUS_DIR}/widen-after.arch`)).diagnostics.map((d) => d.code)).toContain(
      "W_KEEP_VIOLATED",
    );
    expect(r.diagnostics.broke).toEqual([]);
    expect([...new Set(r.diagnostics.healed.map((d) => d.severity))]).toEqual(["error"]);
  });
});

// ---- matching (R15) -----------------------------------------------------------------------

suite("keep · impact pairs repeated text within its storey and instance", () => {
  it("a `for`-generated keep: each pass is its own keep, told apart by order", () => {
    const src = plan(
      [
        "  let X = 0",
        "  room id=a at (X,0) size 4000x5000",
        "  for i in 0..2 {",
        "    keep fixed a.left at i * 1000 soft",
        "  }",
      ].join("\n"),
    );
    const r = setImpact(src, "X", "1000");
    // Pass 0 held a.left at 0 and now reads +1000; pass 1 read -1000 and now holds.
    const k = "fixed a.left at i * 1000";
    expect(noSpan(r.keeps!.broke)).toEqual([
      { keep: k, grade: "soft", occurrence: 1, residual_mm: { before: 0, after: 1000 }, changed: ["a"] },
    ]);
    expect(noSpan(r.keeps!.healed)).toEqual([
      { keep: k, grade: "soft", occurrence: 2, residual_mm: { before: -1000, after: 0 }, changed: ["a"] },
    ]);
    // Both passes share the statement's span; the occurrence tells them apart, in the human
    // report too (an occurrence past the first is named).
    expect(r.keeps!.broke[0]!.span).toEqual(r.keeps!.healed[0]!.span);
    expect(r.summary).toContain("  keep fixed a.left at i * 1000 (soft, occurrence 2): residual -1000 → 0 mm");
    // One more pass: the third occurrence is added; the first two still pair by order.
    const more = src.replace("for i in 0..2", "for i in 0..N").replace("  let X = 0", "  let X = 0\n  let N = 2");
    const r3 = setImpact(more, "N", "3");
    expect(noSpan(r3.keeps!.added)).toEqual([
      { keep: k, grade: "soft", occurrence: 3, residual_mm: { after: -2000 }, changed: [] },
    ]);
    expect(r3.keeps!.unchanged_count).toBe(2);
  });

  it("a keep an `if` adds is `added`; read backwards it is `removed`, with the one residual it has", () => {
    const src = plan(
      [
        "  let WIDE = 0",
        "  room id=a at (0,0) size 4000x5000",
        "  if WIDE > 0 {",
        "    keep min clear a 4500",
        "  }",
      ].join("\n"),
    );
    const o = applyLetOverride(src, "WIDE", "1");
    if (!o.ok) throw new Error("override");
    const added = impact(src, o.source);
    expect({ ...added.keeps, added: noSpan(added.keeps!.added) }).toEqual({
      broke: [],
      held: [],
      healed: [],
      added: [{ keep: "min clear a 4500", grade: "hard", occurrence: 1, residual_mm: { after: -500 }, changed: [] }],
      removed: [],
      unchanged_count: 0,
    });
    // The broken hard keep's warning is not a broke diagnostic: it is the added keep.
    expect(added.diagnostics.broke.map((d) => d.code)).not.toContain("W_KEEP_VIOLATED");
    expect(added.summary).toContain("Keeps added (1):");
    expect(added.summary).toContain("  keep min clear a 4500 (hard): added, residual -500 mm");
    const removed = impact(o.source, src);
    expect(noSpan(removed.keeps!.removed)).toEqual([
      { keep: "min clear a 4500", grade: "hard", occurrence: 1, residual_mm: { before: -500 }, changed: [] },
    ]);
    expect(removed.summary).toContain("  keep min clear a 4500 (hard): removed, residual was -500 mm");
  });

  it("a level-2 keep is held when its targets move together, and broke when one stays (per-storey targets)", () => {
    const src = plan(
      [
        "  let W2 = 4000",
        "  level 1 {",
        "    room id=g at (0,0) size 8000x5000",
        "  }",
        "  level 2 {",
        "    wall id=p partition thickness 100 { (4000,0) (4000,5000) }",
        "    room id=c at (0,0) size W2 x 5000",
        "    room id=d right-of c align top gap 0 size 4000x5000",
        "    keep align c.right d.left",
        "    keep align c.right p soft",
        "  }",
      ].join("\n"),
    );
    const r = setImpact(src, "W2", "4500");
    // `changed[]` compares the lowest storey's elements (PS4.6), so it lists nothing here; the
    // keeps read their own storey.
    expect(r.changed).toEqual([]);
    expect(noSpan(r.keeps!.held)).toEqual([
      {
        keep: "align c.right d.left",
        grade: "hard",
        level: 2,
        occurrence: 1,
        residual_mm: { before: 0, after: 0 },
        changed: ["c", "d"],
      },
    ]);
    expect(noSpan(r.keeps!.broke)).toEqual([
      {
        keep: "align c.right p",
        grade: "soft",
        level: 2,
        occurrence: 1,
        residual_mm: { before: 0, after: -500 },
        at: { target: "p" },
        changed: ["c"],
      },
    ]);
  });
});

suite("keep · impact distinguishes the requirement from the measurement", () => {
  const clear = (w: string, grade = "hard", width = 2800) =>
    plan(
      `  let w = ${w}
  room id=main at (0,0) size ${width}x4000 label ""
  keep min clear main w ${grade}`,
      0,
    );

  it("keeps a failed check under broke even when the warning goes away", () => {
    const hard = clear("2900");
    const soft = clear("2900", "soft");
    const warning = (src: string) => compile(src).diagnostics.filter((d) => d.code === "W_KEEP_VIOLATED");
    expect(warning(hard)).toHaveLength(1);
    expect(warning(soft)).toEqual([]);
    const r = impact(hard, soft);
    expect(r.ok).toBe(true);
    expect(noSpan(r.keeps!.broke)).toEqual([
      {
        keep: "min clear main w",
        grade: { before: "hard", after: "soft" },
        occurrence: 1,
        residual_mm: { before: -100, after: -100 },
        changed: [],
      },
    ]);
    expect(r.keeps!.healed).toEqual([]);
    expect(r.summary).toContain("  keep min clear main w (hard → soft): residual -100 → -100 mm");
    expect([...r.diagnostics.broke, ...r.diagnostics.healed].map((d) => d.code)).not.toContain("W_KEEP_VIOLATED");
    const fixed = impact(hard, clear("2900", "soft", 2900));
    expect(fixed.keeps!.healed).toMatchObject([{ grade: { before: "hard", after: "soft" }, changed: ["main"] }]);
  });

  it("shows a relaxed or tightened minimum, but no limit when the room alone gains 100 mm", () => {
    const src = clear("2900");
    const relaxed = setImpact(src, "w", "2800");
    expect(relaxed.keeps!.healed).toMatchObject([
      { residual_mm: { before: -100, after: 0 }, limit_mm: { before: 2900, after: 2800 }, changed: [] },
    ]);
    expect(relaxed.summary).toContain("  keep min clear main w (hard): residual -100 → 0 mm; limit 2900 → 2800 mm");
    const tighter = impact(clear("2800"), src);
    expect(tighter.keeps!.broke).toMatchObject([
      { residual_mm: { before: 0, after: -100 }, limit_mm: { before: 2800, after: 2900 }, changed: [] },
    ]);
    expect(tighter.summary).toContain("  keep min clear main w (hard): residual 0 → -100 mm; limit 2800 → 2900 mm");
    const wider = impact(src, clear("2.9m", "hard", 2900));
    expect(wider.keeps!.healed[0]).not.toHaveProperty("limit_mm");
    expect(wider.summary).toContain("  keep min clear main w (hard): residual -100 → 0 mm");
  });

  it("reports a lower minimum when a narrower room still misses by exactly 100 mm", () => {
    const r = impact(clear("2900"), clear("2800", "hard", 2700));
    expect(r.keeps).toMatchObject({
      broke: [
        { residual_mm: { before: -100, after: -100 }, limit_mm: { before: 2900, after: 2800 }, changed: ["main"] },
      ],
      healed: [],
      unchanged_count: 0,
    });
    expect(r.summary).toContain("  keep min clear main w (hard): residual -100 → -100 mm; limit 2900 → 2800 mm");
  });

  it("pairs equal limits first across a reordered loop and reports only the unmatched change", () => {
    const loop = (start: number, step: number, count = 3) =>
      plan(`  let start = ${start}
  let step = ${step}
  room id=main at (0,0) size 2800x4000
  for i in 0..${count} { keep min clear main start + i * step soft }`);
    const ascending = loop(2700, 100);
    const reversed = impact(ascending, loop(2900, -100));
    expect(reversed.keeps).toEqual({ broke: [], held: [], healed: [], added: [], removed: [], unchanged_count: 3 });

    // The first new pass needs a changed limit. Reserve the later exact matches before filling it.
    const changed = impact(ascending, loop(3000, -100));
    expect(changed.keeps).toMatchObject({
      broke: [{ occurrence: 1, limit_mm: { before: 2700, after: 3000 }, residual_mm: { before: 100, after: -200 } }],
      unchanged_count: 2,
    });
    const shorter = impact(loop(2700, 0), loop(2700, 0, 2));
    expect(shorter.keeps).toMatchObject({
      removed: [{ occurrence: 3, residual_mm: { before: 100 } }],
      unchanged_count: 2,
    });
    expect(shorter.keeps!.removed[0]).not.toHaveProperty("limit_mm");
  });

  it("--against prints the evaluated requirement of each for pass, in order", async () => {
    const file = `${KEEP_CORPUS_DIR}/loops.arch`;
    const input = read(file).replace("let W = 3000", "let W = 2900");
    const args = ["impact", "-", "--against", file];
    const text = await runArch(args, { input });
    expect(text.status).toBe(0);
    expect(text.stdout.split("\n").filter((l) => l.includes("keep fixed b1.left"))).toEqual([
      "  keep fixed b1.left at W * (i + 1) (soft): residual 0 → 100 mm; limit 3000 → 2900 mm",
      "  keep fixed b1.left at W * (i + 1) (soft, occurrence 2): residual -3000 → -2800 mm; limit 6000 → 5800 mm",
      "  keep fixed b1.left at W * (i + 1) (soft, occurrence 3): residual -6000 → -5700 mm; limit 9000 → 8700 mm",
    ]);
    const json = await runArch([...args, "--json"], { input });
    expect(json.status).toBe(0);
    expect(JSON.parse(json.stdout).keeps.broke).toMatchObject([
      { occurrence: 1, limit_mm: { before: 3000, after: 2900 } },
      { occurrence: 2, limit_mm: { before: 6000, after: 5800 } },
      { occurrence: 3, limit_mm: { before: 9000, after: 8700 } },
    ]);
  });

  it("uses the local binding on each level and never treats stacked levels as a limit", () => {
    const levels = (w: number, x: number) =>
      plan(`  level 1 {
    let w = 2800
    room id=main at (0,0) size 2800x4000
    keep min clear main w
  }
  level 2 {
    let w = ${w}
    room id=main at (${x},0) size 2800x4000
    keep min clear main w
  }
  keep stacked main on levels 1 2`);
    const r = impact(levels(2900, 100), levels(2800, 0));
    expect(r.keeps!.unchanged_count).toBe(1);
    expect(r.keeps!.healed).toMatchObject([
      { level: 2, limit_mm: { before: 2900, after: 2800 } },
      { keep: "stacked main on levels 1 2", residual_mm: { before: 100, after: 0 } },
    ]);
    expect(r.keeps!.healed[1]).not.toHaveProperty("limit_mm");
    expect(r.summary).toContain("  keep stacked main on levels 1 2 (hard): residual 100 → 0 mm");
  });

  it.each(["", " rotate 90", " mirror x", " rotate 270 mirror y"])(
    "reads each placed instance in its own frame%s",
    (frame) => {
      const placed = (w: number) =>
        plan(`  component bay(w) {
    room id=main at (0,0) size 2800x4000 label "卧室"
    keep min clear main w
  }
  place bay(${w}) as west at (0,0)${frame}
  place bay(${w} + 100) as east at (12000,0)${frame}`);
      const r = impact(placed(2900), placed(2800));
      expect(r.keeps!.healed).toMatchObject([{ instance: "west", limit_mm: { before: 2900, after: 2800 } }]);
      expect(r.keeps!.broke).toMatchObject([{ instance: "east", limit_mm: { before: 3000, after: 2900 } }]);
    },
  );

  it("preserves zero and the evaluated length before residual rounding", () => {
    const src = plan(
      `  let w = 0
  room id=main at (0,0) size 2800x4000
  keep fixed main.left at w
  keep offset main.right from main.left w + 2800`,
      0,
    );
    const r = setImpact(src, "w", "-0.0006");
    expect(r.keeps!.broke.map((k) => k.limit_mm)).toEqual([
      { before: 0, after: -0.0006 },
      { before: 2800, after: 2799.9994 },
    ]);
    expect(r.summary).toContain("  keep fixed main.left at w (hard): residual 0 → 0.001 mm; limit 0 → -0.0006 mm");
  });
});

// ---- depends.keeps (design §5, R5, R16) ---------------------------------------------------

const keepsOf = (src: string): KeepFact[] => describe(src, { facts: ["depends"] }).depends?.keeps ?? [];

suite("keep · describe --facts depends: depends.keeps[]", () => {
  it("the drill, as design §9 lists it (`by` a list: the statements on the path)", () => {
    const src = read(`${KEEP_CORPUS_DIR}/widen-before.arch`);
    const d = describe(src, { facts: ["depends"] });
    const rows = [
      {
        keep: "align a.right b.left p",
        level: 1,
        targets: ["a.right", "b.left", "p"],
        constrains: ["AW"],
        equations: 2,
        implied: [{ equation: ["a.right", "b.left"], by: ["room b right-of a"] }],
      },
      { keep: "min clear b 3800", level: 1, targets: ["b"], constrains: ["AW"], bounds: 1 },
      { keep: "stacked b on levels 1 2", targets: ["b"], constrains: ["AW"], equations: 4 },
    ];
    expect(d.depends!.keeps).toEqual(rows);
    // Per storey (R16): level 1 lists its own two; level 2 has none, so no key; `stacked` spans
    // storeys and sits on the plan-wide list only.
    expect(d.levels![0]!.depends!.keeps).toEqual(rows.slice(0, 2));
    expect("keeps" in d.levels![1]!.depends!).toBe(false);
    // Plain describe() and a keep-free plan's depends are what they were.
    expect("depends" in describe(src)).toBe(false);
    expect("keeps" in (describe(read("examples/studio.arch"), { facts: ["depends"] }).depends ?? {})).toBe(false);
  });

  it("oblique walls: offsets on one normal are equations on that normal, and conflict there", () => {
    const src = plan(
      [
        "  wall id=a partition thickness 100 { (0,0) (3000,4000) }",
        "  wall id=b partition thickness 100 { (5000,0) (8000,4000) }",
        "  wall id=c partition thickness 100 { (1000,0) (4000,4000) }",
        "  keep offset b from a 4000",
        "  keep offset c from a 800",
        "  keep offset b from c 3300",
      ].join("\n"),
    );
    const rows = keepsOf(src);
    expect(rows.map((r) => r.equations)).toEqual([1, 1, 1]);
    expect(rows[2]!.conflicts).toEqual([
      {
        equation: ["b", "c"],
        with: ["keep offset c from a 800", "keep offset b from a 4000"],
        axis: "n(4,-3)",
        gap_mm: 100,
      },
    ]);
  });

  it("oblique walls: distances rounded to 0.001 mm add up along a chain, so no conflict or redundancy is claimed from them", () => {
    // 45° walls 2000 / √2 = 1414.2136 mm apart, five in a row.
    const walls = [0, 1, 2, 3, 4].map(
      (i) => `  wall id=w${i} partition thickness 100 { (${i * 2000},0) (${3000 + i * 2000},3000) }`,
    );
    const rowsOf = (...keeps: string[]) => keepsOf(plan([...walls, ...keeps.map((k) => `  keep ${k}`)].join("\n")));
    const steps = [1, 2, 3, 4].map((i) => `offset w${i} from w${i - 1} 1414.214`);
    const chain = (last: string) => rowsOf(...steps, last).at(-1)!;
    const claims = (r: ReturnType<typeof chain>) => [r.implied, r.redundant, r.conflicts];
    const none = [undefined, undefined, undefined];
    // It holds (4 × 1414.2136 = 5656.854), though the four written distances add up to 5656.856.
    expect(claims(chain("offset w4 from w0 5656.854"))).toEqual(none);
    // The written distances add up to it exactly, and it is broken by 0.001 mm: not redundant.
    expect(claims(chain("offset w2 from w0 2828.428"))).toEqual(none);
    // Two `align`s that hold need not make a third hold either.
    expect(claims(rowsOf("align w0 w1", "align w1 w2", "align w0 w2").at(-1)!)).toEqual(none);
    // Five distances round by 0.0025 mm at most: a gap of 0.002 may be rounding, 0.004 cannot.
    expect(claims(chain("offset w4 from w0 5656.858"))).toEqual(none);
    expect(chain("offset w4 from w0 5656.86").conflicts).toEqual([
      {
        equation: ["w4", "w0"],
        with: steps.map((s) => `keep ${s}`),
        axis: "n(1,-1)",
        gap_mm: 0.004,
      },
    ]);
    // The same two walls compared again is the same reading: redundant.
    expect(chain("offset w0 from w1 -1414.214").redundant).toEqual({ by: ["keep offset w1 from w0 1414.214"] });
  });

  it("oblique walls: an equality left undecided spends none of the implied paths", () => {
    const body = [
      ...[0, 1, 2].map((i) => `  wall id=w${i} partition thickness 100 { (${i * 2000},0) (${3000 + i * 2000},3000) }`),
      "  wall id=u partition thickness 100 { (0,5000) (3000,5000) }",
      "  wall id=v partition thickness 100 { (4000,5000) (7000,5000) }",
      "  keep offset w1 from w0 1414.214",
      "  keep offset w2 from w1 1414.214",
      ...Array.from({ length: MAX_KEEP_PATHS }, () => "  keep offset w2 from w0 2828.428"),
      "  keep offset w1 from w0 1414.214",
      "  keep align u v",
      "  keep align u v",
    ];
    const rows = keepsOf(plan(body.join("\n")));
    expect(rows.at(-3)!.redundant).toEqual({ by: ["keep offset w1 from w0 1414.214"] });
    expect(rows.at(-1)!.redundant).toEqual({ by: ["keep align u v"] });
  });

  it("§5's conflict: `keep offset b.left from a.right 100` against `right-of a … gap 0`", () => {
    const src = read(`${KEEP_CORPUS_DIR}/widen-before.arch`).replace(
      "    keep min clear b 3800 soft\n",
      "    keep min clear b 3800 soft\n    keep offset b.left from a.right 100 soft\n",
    );
    const row = keepsOf(src).find((k) => k.keep.startsWith("offset"))!;
    expect(row.conflicts).toEqual([
      { equation: ["b.left", "a.right"], with: ["room b right-of a"], axis: "x", gap_mm: 100 },
    ]);
  });

  it("implied through a chain of statements; a wall written on a datum; redundant and conflicting keeps", () => {
    const src = plan(
      [
        "  let W = 4000",
        "  room id=a at (0,0) size W x 5000",
        "  room id=b left-of a gap 100 size 3000x5000",
        "  room id=c below a align right size 2000x3000",
        "  wall id=p partition thickness 100 { (a.right, 0) (a.right, 5000) }",
        "  wall id=q partition thickness 100 { (a.right + 100, 0) (a.right + 100, 5000) }",
        "  keep align a.right p",
        "  keep offset q from p 100",
        "  keep offset q from p 150",
        "  keep align b.right a.left",
        "  keep align c.right a.right",
        "  keep fixed a.left at 0",
        "  keep fixed a.left at 0",
        "  keep min clear a 3000",
        "  keep min clear a 3500",
      ].join("\n"),
    );
    const rows = keepsOf(src);
    const by = (k: string) => rows.filter((r) => r.keep === k);
    expect(by("align a.right p")[0]!.redundant).toEqual({ by: ["wall p at a.right"] });
    expect(by("offset q from p 100")[0]!.redundant).toEqual({ by: ["wall p at a.right", "wall q at a.right + 100"] });
    expect(by("offset q from p 150")[0]!.conflicts).toEqual([
      {
        equation: ["q", "p"],
        with: ["wall p at a.right", "wall q at a.right + 100"],
        axis: "x",
        gap_mm: 50,
      },
    ]);
    // `left-of a gap 100` with a literal width: a.left − b.right = 100, so aligning them conflicts.
    expect(by("align b.right a.left")[0]!.conflicts).toEqual([
      { equation: ["b.right", "a.left"], with: ["room b left-of a"], axis: "x", gap_mm: -100 },
    ]);
    expect(by("align c.right a.right")[0]!.redundant).toEqual({ by: ["room c below a align right"] });
    // The first `fixed` is new information; the second restates it.
    const fixed = by("fixed a.left at 0");
    expect(fixed[0]!.redundant).toBeUndefined();
    expect(fixed[1]!.redundant).toEqual({ by: ["keep fixed a.left at 0"] });
    // `min clear`: the weaker demand is redundant, whichever comes first.
    expect(by("min clear a 3000")[0]!.redundant).toEqual({ by: ["keep min clear a 3500"] });
    expect(by("min clear a 3500")[0]!.redundant).toBeUndefined();
    // constrains reads per element: a's row reads W (its size), so every keep on a reads W.
    expect(by("fixed a.left at 0")[0]!.constrains).toEqual(["W"]);
  });

  it("R5: a relation is implied only when it survives snapping (edges, grid-multiple literals)", () => {
    const rel = (clause: string, grid = 50) =>
      plan(
        [
          "  let G = 0",
          "  room id=a at (0,0) size 4000x5000",
          `  room id=b ${clause} size 3000x5000`,
          "  keep align a.right b.left",
          "  keep align a.cy b.cy",
        ].join("\n"),
        grid,
      );
    const implied = (src: string) => keepsOf(src).map((r) => r.redundant !== undefined);
    expect(implied(rel("right-of a gap 0"))).toEqual([true, false]);
    // A gap off the grid: the relation is measured, not excused.
    const off = rel("right-of a gap 25");
    expect(implied(off)).toEqual([false, false]);
    expect(keepsOf(off)[0]!.conflicts).toBeUndefined();
    // A centre is never implied, even when it is aligned by construction.
    expect(implied(rel("right-of a align middle gap 0"))).toEqual([true, false]);
    // A gap that reads a name is not a literal.
    expect(implied(rel("right-of a gap G"))).toEqual([false, false]);
    // No grid: integer literals.
    expect(implied(rel("right-of a gap 0", 0))).toEqual([true, false]);
  });

  it("locked: a keep whose targets read no name; its own value's names count in constrains", () => {
    const src = plan(
      [
        "  let G = 100",
        "  room id=a at (0,0) size 4000x5000",
        "  room id=b at (4000,0) size 4000x5000",
        "  keep align a.right b.left",
        "  keep offset b.left from a.left G * 40",
      ].join("\n"),
    );
    const [lock, valued] = keepsOf(src);
    expect(lock).toMatchObject({ constrains: [], locked: true });
    expect(valued).toMatchObject({ constrains: ["G"], equations: 1 });
    // A value that reads a name is not entered: no implied or conflict claim rides on it.
    expect(valued!.implied).toBeUndefined();
    expect(valued!.conflicts).toBeUndefined();
  });

  it("soundness: a keep the source alone implies always holds; one the source alone contradicts never does", () => {
    const extra = [
      plan(
        [
          "  let W = 4000",
          "  let H = 5000",
          "  room id=a at (100,0) size W x H",
          "  room id=b right-of a gap 200 size 3000x5000",
          "  room id=c below b align right size 2000x3000",
          "  room id=d above a gap 50 size 1000x1000",
          "  room id=e left-of a align bottom size 1000x2000",
          "  wall id=p partition thickness 100 { (b.left - 100, 0) (b.left - 100, 5000) }",
          "  keep align a.right p",
          "  keep offset p from a.right 100",
          "  keep offset b.left from a.right 200",
          "  keep align c.right b.right",
          "  keep offset a.top from d.bottom 50",
          "  keep align e.bottom a.bottom",
          "  keep align e.right a.left",
          "  keep align b.top a.top",
        ].join("\n"),
      ),
      // Red-team round 1: the lattice ties (each `let` is also set to half-lattice values
      // below), no grid, and a grid of 30 with a negative corner.
      plan(
        [
          "  let AW = 3",
          "  room id=a at (0,0) size AW x 5000",
          "  room id=b right-of a gap 200 size 3000x5000",
          "  room id=c below a gap 100 size 3000x5000",
          "  keep offset b.left from a.right 200",
          "  keep align c.left a.left",
          "  keep offset b.left from a.right 199.999",
        ].join("\n"),
        0,
      ),
      plan(
        [
          "  let AW = 150",
          "  room id=a at (-75,25) size AW x 5000",
          "  room id=b right-of a size 3000x5000",
          "  room id=c left-of a size 3000x5000",
          "  room id=e above a align right size 3000x3000",
          "  wall id=p partition thickness 100 { (a.right,0) (a.right,5000) }",
          "  wall id=q partition thickness 100 { (a.left - 300,0) (a.left - 300,5000) }",
          "  keep align a.right p",
          "  keep align a.right b.left",
          "  keep align c.right a.left",
          "  keep align e.right a.right",
          "  keep align e.bottom a.top",
          "  keep offset a.left from q 300",
        ].join("\n"),
        30,
      ),
    ];
    const sources = [...keepCorpus().map(([, s]) => s), ...extra];
    const values = ["0", "1", "37", "4025", "-75", "3.0025", "1000.0015", "0.0005", "0.15"];
    let checked = 0;
    for (const base of sources) {
      const lets = [...base.matchAll(/^ {2}let ([A-Za-z_]\w*) = (\d+)\s*$/gm)].map((m) => m[1]!);
      const variants = [
        base,
        ...lets.flatMap((n) =>
          values.map((v) => {
            const o = applyLetOverride(base, n, v);
            return o.ok ? o.source : base;
          }),
        ),
      ];
      for (const src of variants) {
        const d = describe(src, { facts: ["depends"] });
        if (!d.ok || !d.keeps) continue;
        const facts = d.depends?.keeps ?? [];
        facts.forEach((f, i) => {
          const fromSource = (xs: readonly string[]) => xs.length > 0 && xs.every((x) => !x.startsWith("keep "));
          if (f.redundant && fromSource(f.redundant.by ?? []) && f.keep !== undefined) {
            expect(d.keeps![i]!.holds, `${f.keep} in\n${src}`).toBe(true);
            checked++;
          }
          for (const c of f.conflicts ?? [])
            if (fromSource(c.with)) {
              expect(d.keeps![i]!.holds, `${f.keep} in\n${src}`).toBe(false);
              checked++;
            }
        });
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});

// ---- red-team round 1 on PR #275 ----------------------------------------------------------

suite("keep · red-team round 1: the static facts and impact's keeps", () => {
  const facts = (src: string) => {
    const d = describe(src, { facts: ["depends"] });
    return (d.depends?.keeps ?? []).map((f, i) => ({
      ...f,
      holds: d.keeps![i]!.holds,
      residual: d.keeps![i]!.residual_mm,
    }));
  };
  const rooms = (extra: string[]) =>
    plan(["  room id=a at (0,0) size 4000x5000", "  room id=b at (0,6000) size 3000x5000", ...extra].join("\n"), 0);

  it("blocker 1: rooms and walls with no `id=` imply nothing (they would share one node)", () => {
    // autoid2: a broken keep was called implied/redundant through two id-less rooms.
    const [aligned] = facts(
      rooms(["  room right-of a size 2000x5000", "  room right-of b size 2000x5000", "  keep align a.right b.right"]),
    );
    expect(aligned).toMatchObject({ holds: false, residual: -1000 });
    expect(aligned!.implied).toBeUndefined();
    expect(aligned!.redundant).toBeUndefined();
    // autoid: a false conflict through the same shared node.
    const [offset] = facts(
      rooms([
        "  room right-of a size 2000x5000",
        "  room right-of b size 2000x5000",
        "  keep offset b.right from a.right 1000",
      ]),
    );
    expect(offset!.conflicts).toBeUndefined();
    // autowall: two id-less walls written on two datums.
    const [walls] = facts(
      rooms([
        "  wall partition thickness 100 { (a.right,0) (a.right,5000) }",
        "  wall partition thickness 100 { (b.right,6000) (b.right,11000) }",
        "  keep align a.right b.right",
      ]),
    );
    expect(walls!.implied).toBeUndefined();
  });

  it("should-fix 2: a residual rounds the difference once; a one-lattice-unit gap is claimed neither way", () => {
    // lat: 3.0025 on no grid, a gap of 200: the keep holds, and the facts say so.
    const lat = facts(
      plan(
        [
          "  let AW = 3.0025",
          "  room id=a at (0,0) size AW x 5000",
          "  room id=b right-of a gap 200 size 3000x5000",
          "  room id=c below a gap 100 size 3000x5000",
          "  keep offset b.left from a.right 200",
          "  keep align c.left a.left",
        ].join("\n"),
        0,
      ),
    );
    expect(lat.map((f) => [f.holds, f.residual, f.redundant !== undefined])).toEqual([
      [true, 0, true],
      [true, 0, true],
    ]);
    // lat2: 199.999 against a gap of 200 on 1000.0015: broken by 0.001, and neither implied nor
    // a conflict in the facts.
    const [lat2] = facts(
      plan(
        [
          "  let AW = 1000.0015",
          "  room id=a at (0,0) size AW x 5000",
          "  room id=b right-of a gap 200 size 3000x5000",
          "  keep offset b.left from a.right 199.999",
        ].join("\n"),
        0,
      ),
    );
    expect(lat2).toMatchObject({ holds: false, residual: 0.001 });
    expect(lat2!.implied).toBeUndefined();
    expect(lat2!.conflicts).toBeUndefined();
  });

  it("should-fix 3: constrains read the conditions around a target and the keep, and follow `let` chains", () => {
    // lockif: `a` is placed in either branch of `if X == 0`, so `--set X=1` moves it.
    const lockif = plan(
      [
        "  let X = 0",
        "  if X == 0 {",
        "    room id=a at (0,0) size 4000x5000",
        "  } else {",
        "    room id=a at (500,0) size 4000x5000",
        "  }",
        "  keep fixed a.left at 0",
      ].join("\n"),
      0,
    );
    const [f] = facts(lockif);
    expect(f).toMatchObject({ constrains: ["X"] });
    expect(f!.locked).toBeUndefined();
    expect(setImpact(lockif, "X", "1").keeps!.broke.map((k) => k.keep)).toEqual(["fixed a.left at 0"]);
    // dep1: a target inside `if ON == 1`, and a size read through `let W = W0 + 50`.
    const dep = plan(
      [
        "  let W0 = 4000",
        "  let W = W0 + 50",
        "  let ON = 1",
        "  room id=b at (0,0) size 4000x5000",
        "  room id=c right-of b size W x 5000",
        "  if ON == 1 {",
        "    room id=e at (0,6000) size 3000x3000",
        "  }",
        "  keep fixed e.left at 0",
        "  keep fixed c.right at 8050",
        "  for i in 0..ON {",
        "    keep fixed b.left at 0",
        "  }",
      ].join("\n"),
      0,
    );
    expect(facts(dep).map((r) => r.constrains)).toEqual([["ON"], ["W", "W0"], ["ON"]]);
  });

  it("should-fix 4: a grade an edit flips is reported when either side is a broken hard keep", () => {
    const src = plan(
      [
        "  let F = 0",
        "  wall id=p partition thickness 100 { (4000,0) (4000,5000) }",
        "  if F == 1 {",
        "    keep fixed p at 3900 advisory",
        "  } else {",
        "    keep fixed p at 3900",
        "  }",
      ].join("\n"),
      0,
    );
    const toAdvisory = setImpact(src, "F", "1");
    expect(toAdvisory.keeps!.healed).toEqual([]);
    expect(noSpan(toAdvisory.keeps!.broke)).toEqual([
      {
        keep: "fixed p at 3900",
        grade: { before: "hard", after: "advisory" },
        occurrence: 1,
        residual_mm: { before: 100, after: 100 },
        changed: [],
      },
    ]);
    expect(toAdvisory.summary).toContain("  keep fixed p at 3900 (hard → advisory): residual 100 → 100 mm");
    const o = applyLetOverride(src, "F", "1");
    if (!o.ok) throw new Error("override");
    const toHard = impact(o.source, src);
    expect(toHard.keeps!.broke.map((k) => k.grade)).toEqual([{ before: "advisory", after: "hard" }]);
  });

  it("should-fix 5: `changed` reads only what the keep reads (a door sliding on its wall is not a change of the wall)", () => {
    const src = plan(
      [
        "  let D = 2000",
        "  room id=a at (0,0) size 4000x5000 uses bedroom",
        "  room id=b right-of a size 3000x5000",
        "  wall id=p partition thickness 100 { (4000,0) (4000,5000) }",
        "  door on p at D width 800",
        "  keep align a.right p",
      ].join("\n"),
      0,
    );
    const r = setImpact(src, "D", "2500");
    expect(r.keeps).toMatchObject({ held: [], broke: [], unchanged_count: 1 });
  });

  it("nit 6: past the path cap an implied entry has no `by`, and no row carries an empty `by`", () => {
    const loop = plan(
      [
        "  room id=a at (0,0) size 4000x5000",
        "  room id=b right-of a size 3000x5000",
        "  for i in 0..70 {",
        "    keep align a.right b.left",
        "    keep offset b.left from a.right 100",
        "  }",
      ].join("\n"),
      0,
    );
    const rows = keepsOf(loop);
    const last = rows.slice(-2);
    expect(last[0]).toMatchObject({
      implied: [{ equation: ["a.right", "b.left"] }],
      implied_truncated: true,
      redundant: { truncated: true },
    });
    expect(last[0]!.implied![0]!.by).toBeUndefined();
    expect(last[1]).toMatchObject({ conflicts_truncated: true });
    expect(last[1]!.conflicts).toBeUndefined();
    expect(JSON.stringify(rows)).not.toContain('"by":[]');
  });

  it("nit 10: a keep implied by a weaker one is `redundant_by_weaker`, never `redundant`", () => {
    const two = (first: string, second: string) =>
      keepsOf(
        plan(
          [
            "  room id=a at (0,0) size 4000x5000",
            "  room id=b at (4000,0) size 4000x5000",
            `  keep align a.right b.left ${first}`,
            `  keep align a.right b.left ${second}`,
            `  keep min clear a 3000 ${first}`,
            `  keep min clear a 2000 ${second}`,
          ].join("\n"),
          0,
        ),
      );
    const [, hardAfterAdvisory, , clearAfterAdvisory] = two("advisory", "hard");
    expect(hardAfterAdvisory!.redundant).toBeUndefined();
    expect(hardAfterAdvisory!.redundant_by_weaker).toEqual({ by: ["keep align a.right b.left"] });
    expect(hardAfterAdvisory!.implied![0]!.by_weaker).toBe(true);
    expect(clearAfterAdvisory!.redundant_by_weaker).toEqual({ by: ["keep min clear a 3000"] });
    const [, advisoryAfterHard, , clearAfterHard] = two("hard", "advisory");
    expect(advisoryAfterHard!.redundant).toEqual({ by: ["keep align a.right b.left"] });
    expect(clearAfterHard!.redundant).toEqual({ by: ["keep min clear a 3000"] });
  });

  it("nit 9: the Plan JSON note is printed only once the export succeeded", async () => {
    const r = await run(cmdCompile, [
      `${KEEP_CORPUS_DIR}/offset-fixed.arch`,
      "-f",
      "json",
      "-o",
      // A path under a FILE, where no directory can be made. (A missing directory is no
      // longer a failure: `-o` creates it, as `batch -o` does.)
      `${KEEP_CORPUS_DIR}/offset-fixed.arch/out.json`,
    ]);
    expect(r.exit).not.toBe(0);
    expect(r.stderr).not.toContain("note: Plan JSON");
  });
});

// ---- PS4.11: Plan JSON says it dropped keeps -----------------------------------------------

suite("keep · Plan JSON names the keeps it drops (PS4.11)", () => {
  it("planToJson counts those it cannot carry; a plan with none, or no keep, has no count", () => {
    expect(planToJson(read(`${KEEP_CORPUS_DIR}/on-axis.arch`)).droppedKeeps).toBe(6);
    expect("droppedKeeps" in planToJson(read(`${KEEP_CORPUS_DIR}/loops.arch`))).toBe(false);
    expect("droppedKeeps" in planToJson(read("examples/studio.arch"))).toBe(false);
  });

  it("`compile -f json` prints one note on stderr; --quiet and a keep-free plan print none", async () => {
    const withKeeps = await run(cmdCompile, [`${KEEP_CORPUS_DIR}/on-axis.arch`, "-f", "json", "-o", "-"]);
    expect(withKeeps.exit).toBe(0);
    expect(withKeeps.stderr).toContain(
      "note: Plan JSON carries no keep that reads an axis, another storey, the lot or a nested or imported instance; this export leaves out the plan's 6 keeps (the .arch source still holds them)\n",
    );
    expect(JSON.parse(withKeeps.stdout)).toEqual(planToJson(read(`${KEEP_CORPUS_DIR}/on-axis.arch`)).json);
    const quiet = await run(cmdCompile, [`${KEEP_CORPUS_DIR}/on-axis.arch`, "-f", "json", "-o", "-", "--quiet"]);
    expect(quiet.stderr).not.toContain("keeps");
    const plain = await run(cmdCompile, ["examples/studio.arch", "-f", "json", "-o", "-"]);
    expect(plain.stderr).not.toContain("keeps");
  });
});
