/** Execute both common-mistakes tables through the CLI and check the curve examples on the drawn sheets. */
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { checkRows, imperial, PAGE, pairs, revision, swing, swingOnly } from "../scripts/common-mistakes.js";
import { compile } from "../src/index.js";
import { runArch } from "./helpers/cli.js";
import { withTmpDir } from "./helpers/tmp.js";

const page = readFileSync(PAGE, "utf8").replaceAll("\r\n", "\n");

async function json(status: number, args: string[], input?: string) {
  const run = await runArch([...args, "--json"], { input, uncaught: "throw" });
  expect(run.status, `${args[0]}: ${run.stderr}`).toBe(status);
  const report = JSON.parse(run.stdout);
  expect(report.ok, args[0]).toBe(status === 0);
  return report;
}

// validate includes compiler diagnostics as well as lint findings. Strict mode makes
// even a warning fail, so a broken fix cannot pass by replacing one error with another.
const validate = (input: string, status: number) => json(status, ["validate", "-", "--strict"], input);

async function lock(code: string) {
  await withTmpDir(async (dir) => {
    const old = join(dir, "old.arch");
    const file = join(dir, "plan.arch");
    const args = ["impact", file, "--against", old, "--lock", "window_1"];
    writeFileSync(old, revision(4000));
    writeFileSync(file, revision(5000));
    // Lock a real automatic id. An unknown name gives the same code.
    expect((await json(0, ["describe", file])).windows).toMatchObject([{ id: "window_1" }]);
    expect((await json(2, args)).lock).toMatchObject({
      checked: true,
      refused: [{ id: "window_1", code }],
    });
    writeFileSync(old, revision(4000, true));
    writeFileSync(file, revision(5000, true));
    expect((await json(0, args)).lock).toMatchObject({
      checked: true,
      ok: true,
      locked: ["window_1"],
      refused: [],
    });
  });
}

async function override(code: string) {
  const input = revision(5000);
  const bad = await json(2, ["impact", "-", "--set", "D=6000"], input);
  expect(bad.diagnostics).toMatchObject([{ code, hints: expect.arrayContaining([expect.stringMatching(/\bW\b/)]) }]);
  const good = await json(0, ["impact", "-", "--set", "W=6000"], input);
  expect(good.set).toEqual({ name: "W", before: "5000", after: "6000" });
  expect(good.changed).toContainEqual(expect.objectContaining({ id: "front", kind: "wall", change: "resized" }));
}

async function stale(code: string) {
  await withTmpDir(async (dir) => {
    const file = join(dir, "plan.arch");
    const read = ["fix", file, "--dry-run"];
    writeFileSync(file, revision(4000));
    const before = (await json(0, read)).source_hash;
    writeFileSync(file, revision(5000));
    // repair --json returns the proposed source and has no --dry-run switch.
    const edits = [read, ["repair", file], ["finish", file, "--dry-run"]];
    for (const args of edits) {
      const refused = await json(4, [...args, "--expected-hash", before]);
      expect(refused, args[0]).toMatchObject({ code, expected_hash: before, diagnostics: [{ code }] });
    }
    expect(readFileSync(file, "utf8")).toBe(revision(5000));
    const after = (await json(0, read)).source_hash;
    expect(after).not.toBe(before);
    for (const args of edits) {
      const accepted = await json(0, [...args, "--expected-hash", after]);
      expect(accepted.source_hash, args[0]).toBe(after);
      expect(accepted.code, args[0]).not.toBe(code);
      expect(accepted.diagnostics ?? []).not.toContainEqual(expect.objectContaining({ code }));
    }
  });
}

const commands = [
  { mistake: "Locking an element that has no written id", code: "E_LOCK_UNNAMED", run: lock },
  { mistake: "`--set` with a name that is not a top-level `let`", code: "E_SET_OVERRIDE", run: override },
  { mistake: "Editing a file that changed since you read it", code: "E_STALE_SOURCE", run: stale },
];
const examples = [...pairs, ...commands.map(({ mistake, code }) => ({ mistake, codes: [code] }))];

describe(PAGE, () => {
  it("accounts for each row exactly once and checks all its codes", () => {
    checkRows(page, examples);
    expect(page).toContain("](../test/docs-common-mistakes.test.ts)");
    expect(page).toContain("](../scripts/common-mistakes.ts)");
  });

  it("names the row for each changed code, including the second code and both shared-wall cases", () => {
    const lines = page.split("\n");
    for (const example of examples) {
      const row = lines.find((s) => s.startsWith(`| ${example.mistake} |`))!;
      for (const code of example.codes) {
        const changed = page.replace(row, row.replace(code, "W_OTHER"));
        expect(() => checkRows(changed, examples)).toThrow(example.mistake);
      }
    }
  });

  it("rejects uncovered rows and a repeated row", () => {
    const row = page.split("\n").find((s) => s.includes("E_LOCK_UNNAMED"))!;
    for (const extra of [row, "| New mistake | No diagnostic | Fix |", "| New mistake | `E_LOCK_UNNAMED` | Fix |"]) {
      expect(() => checkRows(page.replace(row, `${row}\n${extra}`), examples)).toThrow(extra.split("|")[1]!.trim());
    }
  });

  it.each(pairs)("$mistake → $codes", async ({ wrong, right, codes }) => {
    const bad = await validate(wrong, 2);
    for (const code of codes) expect(bad.diagnostics).toContainEqual(expect.objectContaining({ code }));
    const good = await validate(right, 0);
    expect(good.diagnostics).toEqual([]);
    if (codes.includes("W_KEEP_VIOLATED")) {
      expect(bad.keeps).toMatchObject([{ holds: false, residual_mm: -100 }]);
      expect(good.keeps).toMatchObject([{ holds: true, residual_mm: 0 }]);
    }
  });

  it.each(commands)("$mistake → $code", ({ code, run }) => run(code));

  it("names both imperial coordinates in the first hint and accepts the room datum too", async () => {
    const bad = await validate(imperial("24ft"), 2);
    expect(bad.diagnostics[0].hints[0]).toMatch(/y 7316.*y 7315/);
    await validate(imperial("b.bottom"), 0);
  });

  it("clears a swing obstruction alone with either suggested change or a door without a swing", async () => {
    expect(page).toContain("If `W_SWING_OBSTRUCTED` is the only warning");
    const bad = await json(0, ["lint", "-"], swingOnly("hinge left swing out"));
    expect(bad.diagnostics).toMatchObject([
      {
        code: "W_SWING_OBSTRUCTED",
        hints: expect.arrayContaining([
          expect.stringContaining("`hinge right`"),
          expect.stringContaining("`swing in`"),
        ]),
      },
    ]);
    for (const kind of ["hinge right swing out", "hinge left swing in", "sliding", "pocket"]) {
      const fixed = await validate(swingOnly(kind), 0);
      expect(fixed.diagnostics, kind).toEqual([]);
    }
  });

  it("distinguishes a blocked approach from a blocked swing", async () => {
    expect(page).toContain("A sliding or pocket door still needs a clear approach.");
    for (const kind of ["sliding", "pocket"]) {
      const result = await validate(swing(1000, kind), 2);
      expect(result.diagnostics).toMatchObject([{ code: "W_DOORWAY_BLOCKED" }]);
    }
    const proposed = await json(0, ["repair", "-"], swing(1000));
    expect(proposed.changed).toBe(true);
    // The approach must be clear. The same move may also have cleared the swing.
    const checked = await json(0, ["validate", "-"], proposed.source);
    expect(checked.diagnostics).toBeInstanceOf(Array);
    expect(checked.diagnostics).not.toContainEqual(expect.objectContaining({ code: "W_DOORWAY_BLOCKED" }));
  });

  it("matches the exit codes for success, I/O, source, usage and the stale edit above", async () => {
    const exits = page.split("## Exit codes\n")[1]!.split("\n## ")[0]!;
    expect(exits.match(/`\d+` [^,.(\n]+/g)?.map((s) => s.trim())).toEqual([
      "`0` ok",
      "`1` internal or I/O error",
      "`2` an error in the source",
      "`3` bad usage",
      "`4` stale source",
    ]);
    await json(0, ["compile", "-"], imperial("2 * H"));
    await withTmpDir(async (dir) => {
      const missing = await json(1, ["lint", join(dir, "missing.arch")]);
      expect(missing.error_kind).toBe("environment");
    });
    expect((await json(2, ["compile", "-"], imperial("24ft"))).error_kind).toBe("source");
    // Usage errors print help on stderr even with --json.
    expect((await runArch(["impact", "-", "--json"], { input: revision(4000) })).status).toBe(3);
    expect(page).toContain("`E_STALE_SOURCE`, exit `4`");
  });
});

describe("Why two curve dimensions appear", () => {
  const circle = "room id=c circle at (0,0) radius 3000";
  const arc = "wall id=w exterior thickness 200 { (0,0) arc (6000,0) radius 3000.2 }";
  const drum = `component drum() { ${circle} dim diameter c } place drum() as a at (0,0)`;

  // The scene tells us which call-out survived and where its text actually landed.
  function sheets(body: string, auto = true) {
    const plan = `plan "Curves" { ${auto ? "dims auto overall" : ""} ${body} }`;
    const out = compile(plan, { annotate: true });
    expect(out.errors, plan).toEqual([]);
    return (out.pages ?? [out]).map((p) =>
      p.scene!.nodes.flatMap(({ layer, prim, elementKind }) =>
        layer === "dims" && prim.t === "text" && /^[Rφ]/.test(prim.value)
          ? [{ label: prim.value, by: elementKind ?? "auto", at: prim.at }]
          : [],
      ),
    );
  }

  const written = { label: "φ6000", by: "dim" };
  const automatic = { label: "φ6000", by: "auto" };
  const both = [written, automatic];

  it("takes the decimal mark and override from the page and shares the derived radius", () => {
    const section = page.split("### Why two curve dimensions appear\n")[1]!.split("\n## ")[0]!;
    const clauses = Array.from(section.matchAll(/`([^`]+)`/g), (m) => m[1]);
    expect(clauses).toEqual([
      "dim radius",
      "dim diameter",
      "dims auto",
      'sheet text { decimal "," }',
      "R3000,2",
      'text "R3000.2"',
    ]);
    const [, , , sheetText, , overrideText] = clauses;
    const body = `${sheetText} ${arc}`;
    const radius = `${body} dim radius w`;
    const auto = { label: "R3000,2", by: "auto" };
    const dim = { label: "R3000,2", by: "dim" };
    expect(sheets(body)).toMatchObject([[auto]]);
    expect(sheets(radius, false)).toMatchObject([[dim]]);
    expect(sheets(radius)).toMatchObject([[dim]]);
    expect(sheets(`${radius} ${overrideText}`)).toMatchObject([[{ label: "R3000.2", by: "dim" }, auto]]);
  });

  it("requires the same room or wall segment and zero offset", () => {
    expect(sheets(`${circle} dim diameter c`)).toMatchObject([[written]]);
    expect(sheets(`${circle} room id=d circle at (0,0) radius 3000 dim diameter c`)).toMatchObject([both]);
    expect(sheets(`${circle} dim diameter c offset 1`)).toMatchObject([both]);
    expect(sheets(`${circle} dim (-3000,0)->(3000,0) offset 0 text "φ6000"`)).toMatchObject([both]);
    const wall = "wall id=w exterior thickness 200 { (0,0) arc (6000,0) radius 3000 arc (0,0) radius 3000 }";
    const dim = { label: "R3000", by: "dim" };
    expect(sheets(`${wall} dim radius w segment 0`)).toMatchObject([[dim]]);
    expect(sheets(`${wall} dim radius w segment 1`)).toMatchObject([[dim, { label: "R3000", by: "auto" }]]);
  });

  it("matches on the same storey and inside the instance, including a second placement", () => {
    expect(sheets(`level 1 { ${circle} dim diameter c } level 2 { ${circle} }`)).toMatchObject([
      [written],
      [automatic],
    ]);
    expect(sheets(`${drum} place drum() as b at (8000,0)`)).toMatchObject([[written, written]]);
    expect(sheets(`component drum() { ${circle} } place drum() as a at (0,0) dim diameter a.c`)).toMatchObject([both]);
  });

  it("keeps different endpoints, reversed endpoints and both kinds of mirror", () => {
    expect(sheets(`${drum} rotate 90`)).toMatchObject([both]);
    expect(sheets(`${drum} rotate 180`)).toMatchObject([both]);
    expect(page.replaceAll("\n", " ")).toContain("opposite sides of the line or in the same place");
    const [across] = sheets(`${drum} mirror y`);
    expect(across).toMatchObject(both);
    expect(across![0]!.at.y * across![1]!.at.y).toBeLessThan(0);
    const [along] = sheets(`${drum} mirror x`);
    expect(along).toMatchObject(both);
    expect(along![0]!.at).toEqual(along![1]!.at);
  });
});
