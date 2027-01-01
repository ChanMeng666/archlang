/**
 * `W_SETTING_REPEATED` (card BW20, ruling RM-D145): a single-value setting written twice is flagged
 * on the later statement, which still wins, with the earlier one in `relatedSpans`.
 *
 * The classification is `test/tables/setting-repeats.ts`; this suite holds it to the parser's own
 * words, so a setting cannot be added unclassified: every statement word of the `parsePlan` switch
 * (and the two contextual starts, `sheet text` and `datum level`), every `SITE_FIELDS` and every
 * `TITLE_FIELDS` word has a row, and the slots the rows name are exactly `REPEATED_SETTING_SLOTS`.
 * Then every row runs: a slot warns once, on the later text, naming the earlier, and the plan draws
 * as with the earlier statement deleted (last wins, unchanged); a non-repeat raises no
 * `W_SETTING_REPEATED` (only the codes it already raised: `W_DUP_ACC_METADATA`, `E_SITE_DUP`, …).
 */

import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe as suite, expect, it } from "vitest";
import { compile, describe as describePlan, lint } from "../src/index.js";
import { SITE_FIELDS } from "../src/ast.js";
import { REPEATED_SETTING_SLOTS } from "../src/setting-slots.js";
import { TITLE_FIELDS } from "../src/grammar/tokens.js";
import { parse } from "../src/parser.js";
import { BUILTIN_REGISTRY } from "../src/registry.js";
import { ROOM, type RepeatRow, SETTING_REPEATS } from "./tables/setting-repeats.js";

// Its own root, not the corpus helpers' (they read `examples/`, which this suite does not).
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");

const planOf = (row: RepeatRow, settings: string): string =>
  `plan "P" {\n  units mm\n${settings ? `  ${settings}\n` : ""}${row.body ?? ROOM}}\n`;
const repeatsOf = (src: string) =>
  parse(src, BUILTIN_REGISTRY).diagnostics.filter((d) => d.code === "W_SETTING_REPEATED");

/** The statement words of `parsePlan`'s switch, read off the parser source (a slice, no regex over the file). */
function planSwitchWords(): string[] {
  const src = readFileSync(join(ROOT, "src/parser.ts"), "utf8");
  const at = src.indexOf("if (this.#atDatum()) {");
  const from = src.indexOf("switch (t.value) {", at);
  const to = src.indexOf("default:", from);
  expect(at > 0 && from > at && to > from, "the parsePlan switch moved: re-anchor this slice").toBe(true);
  return [...src.slice(from, to).matchAll(/case "([^"]+)":/g)].map((m) => m[1]!);
}

suite("W_SETTING_REPEATED — the table is the parser's", () => {
  it("every plan-level statement word, site field and title field has a row", () => {
    const words = planSwitchWords();
    expect(words.length).toBeGreaterThan(15);
    const rows = (where: RepeatRow["where"]) =>
      new Set(SETTING_REPEATS.filter((r) => r.where === where).map((r) => r.word));
    // `sheet text` and `datum level` are contextual starts, read before the switch.
    expect([...words, "sheet", "datum"].filter((w) => !rows("plan").has(w))).toEqual([]);
    expect(SITE_FIELDS.filter((w) => !rows("site").has(w))).toEqual([]);
    expect(TITLE_FIELDS.filter((w) => !rows("title").has(w))).toEqual([]);
  });

  it("the slots the rows name are exactly REPEATED_SETTING_SLOTS", () => {
    const slots = new Set(SETTING_REPEATS.flatMap((r) => (r.slot ? [r.slot] : [])));
    expect([...slots].sort()).toEqual([...REPEATED_SETTING_SLOTS].sort());
    // Each row is one or the other.
    for (const r of SETTING_REPEATS)
      expect(`${r.word}: ${r.slot === undefined}`).toBe(`${r.word}: ${r.notRepeat !== undefined}`);
  });
});

suite("W_SETTING_REPEATED — a slot written twice", () => {
  const slots = SETTING_REPEATS.filter((r) => r.slot !== undefined);
  it.each(slots.map((r) => [`${r.slot!}${r.survives ? " (a clause survives)" : ""}`, r] as const))(
    "%s: warns on the later, names the earlier, and the later value wins",
    (_name, row) => {
      const slot = row.slot!;
      const src = planOf(row, row.twice);
      const ds = repeatsOf(src);
      expect(ds).toHaveLength(1);
      const d = ds[0]!;
      expect(d.severity).toBe("warning");
      expect(d.message).toBe(
        `\`${slot}\` is written again${row.overrides ?? ": the earlier one's value is overridden by this one"}${row.survives ?? ""}`,
      );
      // The advice never deletes a line that carries a clause still in force.
      expect(d.hints![0]!.includes("delete")).toBe(row.survives === undefined);
      expect(src.slice(d.span!.start, d.span!.end)).toBe(row.later);
      expect(d.relatedSpans).toHaveLength(1);
      const rel = d.relatedSpans![0]!;
      expect(src.slice(rel.span.start, rel.span.end)).toBe(row.earlier);
      expect(rel.span.start).toBeLessThan(d.span!.start);
      // Last wins, as before: the same drawing, description and lint as the plan said once (any
      // surviving clause moved onto the later statement, as the warning advises).
      const once = planOf(row, row.once!);
      expect(repeatsOf(once)).toEqual([]);
      const a = compile(src, { noCache: true });
      const b = compile(once, { noCache: true });
      expect(a.svg).toBe(b.svg);
      const strip = (x: unknown) => JSON.stringify(x, (k, v) => (k === "span" || k === "diagnostics" ? undefined : v));
      expect(strip(describePlan(src))).toBe(strip(describePlan(once)));
      expect(lint(src).map((x) => x.code)).toEqual(lint(once).map((x) => x.code));
      // A surviving clause is real: deleting the earlier line (the later one alone) changes the plan.
      if (row.survives) {
        const deleted = planOf(row, row.later!);
        const c = compile(deleted, { noCache: true });
        expect(a.svg !== c.svg || strip(describePlan(src)) !== strip(describePlan(deleted))).toBe(true);
      }
    },
  );

  it("a surviving clause is named only when the later statement leaves it alone", () => {
    const src =
      'plan "P" {\n  units mm\n  height 2700 clear 2400\n  height 3000 clear 2500\n  room id=a at (0,0) size 4000x3000\n}\n';
    expect(repeatsOf(src).map((d) => d.message)).toEqual([
      "`height` is written again: the earlier one's value is overridden by this one",
    ]);
  });

  it("a refused value is not reported as a repeat: only its refusal is", () => {
    const src =
      'plan "P" {\n  units mm\n  site { street north ground -300 ground 99999999 }\n  room id=a at (0,0) size 4000x3000\n}\n';
    const r = parse(src, BUILTIN_REGISTRY);
    expect(r.diagnostics.map((d) => d.code)).toEqual(["E_GROUND_RANGE"]);
    expect(r.plan?.site?.ground).toBe(-300);
    // A `grid` past the modelling range is refused (E_OUT_OF_RANGE) too: no claim that it wins.
    const grid = 'plan "P" {\n  units mm\n  grid 50\n  grid 99999999999\n  room id=a at (0,0) size 4000x3000\n}\n';
    expect(parse(grid, BUILTIN_REGISTRY).diagnostics.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
    // …and a later in-range grid is still a repeat, of the last grid the plan took.
    const third = grid.replace("  room", "  grid 25\n  room");
    const ds = repeatsOf(third);
    expect(ds.map((d) => third.slice(d.relatedSpans![0]!.span.start, d.relatedSpans![0]!.span.end))).toEqual([
      "grid 50",
    ]);
  });

  it("a third statement warns again, against the one it overrides", () => {
    const src = 'plan "P" {\n  units mm\n  grid 100\n  grid 50\n  grid 25\n  room id=a at (0,0) size 4000x3000\n}\n';
    const ds = repeatsOf(src);
    expect(ds.map((d) => src.slice(d.span!.start, d.span!.end))).toEqual(["grid 50", "grid 25"]);
    expect(ds.map((d) => src.slice(d.relatedSpans![0]!.span.start, d.relatedSpans![0]!.span.end))).toEqual([
      "grid 100",
      "grid 50",
    ]);
  });

  it("a field is a repeat within one block only: across two blocks it is the block's repeat or E_SITE_DUP", () => {
    const ROOM_LINE = "  room id=a at (0,0) size 4000x3000\n";
    // Two `title` blocks, the same field in each: one `title` repeat, never `title … project`.
    const titles = `plan "P" {\n  units mm\n  title { project "A" }\n  title { project "B" }\n${ROOM_LINE}}\n`;
    expect(repeatsOf(titles).map((d) => d.message.split(" is written")[0])).toEqual(["`title`"]);
    // Two `site` blocks, the same field in each: E_SITE_DUP, and no repeat at all.
    const sites = `plan "P" {\n  units mm\n  site { street north }\n  site { street south }\n${ROOM_LINE}}\n`;
    expect(parse(sites, BUILTIN_REGISTRY).diagnostics.map((d) => d.code)).toEqual(["E_SITE_DUP"]);
  });

  it("is a parse warning: compile() reports it, lint() does not", () => {
    const row = SETTING_REPEATS.find((r) => r.slot === "grid")!;
    const src = planOf(row, row.twice);
    expect(compile(src, { noCache: true }).diagnostics.map((d) => d.code)).toContain("W_SETTING_REPEATED");
    expect(lint(src).map((d) => d.code)).not.toContain("W_SETTING_REPEATED");
  });
});

suite("W_SETTING_REPEATED — written twice, and not a repeat", () => {
  const rows = SETTING_REPEATS.filter((r) => r.notRepeat !== undefined && r.twice !== "");
  it.each(rows.map((r) => [`${r.word}: ${r.twice.split("\n")[0]}`, r] as const))("%s", (_name, row) => {
    const ds = parse(planOf(row, row.twice), BUILTIN_REGISTRY).diagnostics;
    expect(ds.map((d) => d.code)).not.toContain("W_SETTING_REPEATED");
    expect([...new Set(ds.map((d) => d.code))]).toEqual(row.codes ?? []);
  });
});
