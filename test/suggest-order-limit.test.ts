/** The first choices of `suggest` where its work limit stops the search: kept apart before other choices are looked
 *  for, and honest about what was not read (RM9.822). */
import { beforeEach, expect, it, vi } from "vitest";

const limit = vi.hoisted(() => ({ proof: undefined as number | undefined }));
vi.mock("../src/reroll.js", async (load) => {
  const real = await load<typeof import("../src/reroll.js")>();
  return {
    ...real,
    get MAX_REROLL_PROOF_STEPS() {
      return limit.proof ?? real.MAX_REROLL_PROOF_STEPS;
    },
  };
});

const { compile, lint } = await import("../src/index.js");
const { resolvePlan } = await import("../src/resolve-full.js");
const { suggestResolved } = await import("../src/suggest.js");

beforeEach(() => {
  limit.proof = undefined;
});

/** Bedrooms in a row, each with no door and no window. */
const row = (n: number, width: number) =>
  `plan "Row" {\n${Array.from({ length: n }, (_, i) => `  room id=r${i} at (${i * width},0) size ${width}x3200 uses bedroom`).join("\n")}\n  walls from rooms exterior 200 partition 100\n}\n`;
/** One wall with room for a door or a window, not both. */
const NARROW = `plan "P" {
  wall id=w exterior thickness 200 { (0,0) (2400,0) }
  room id=a at (0,0) size 2400x3000 uses bedroom
}
`;

const ask = (source: string, proof?: number) => {
  limit.proof = proof;
  const work = { trials: 0, evaluation: 0, drawing: 0, analysis: 0, charged: 0 };
  const answer = suggestResolved(source, resolvePlan(source), {}, work);
  limit.proof = undefined;
  const firsts = answer.suggestions.map((s) => s.candidates[0]!);
  const at = source.lastIndexOf("}");
  const both = `${source.slice(0, at)}${firsts.map((c) => c.insertText).join("\n")}\n}`;
  expect(compile(both).errors, both).toEqual([]);
  return {
    ...answer,
    work,
    others: answer.suggestions.reduce((n, s) => n + s.candidates.length - 1, 0),
    met: lint(both).filter((d) => d.code === "W_OPENING_OVERLAP").length,
    notes: firsts.map((c) => c.rationale).filter((r) => r.includes("pasted together")),
  };
};

it("keeps the first choices apart before it looks for others, and owns up where it was stopped sooner", () => {
  const source = row(3, 4200);
  const whole = ask(source);
  expect(whole).toMatchObject({ met: 0, notes: [] });
  expect(whole.incomplete).toBeUndefined();
  const seen = { apart: 0, stopped: 0 };
  for (let i = 1; i < 12; i++) {
    const part = ask(source, Math.round((whole.work.charged * i) / 12));
    // Wherever the limit falls, no overlap goes unsaid, and no place nobody read is said not to be there.
    expect(part.notes.length, `${i}`).toBeGreaterThanOrEqual(part.met);
    for (const n of part.notes) expect(n).toContain("The search stopped before another place beside the ");
    if (part.met > 0) seen.stopped++;
    if (
      part.incomplete &&
      part.suggestions.length === whole.suggestions.length &&
      part.met === 0 &&
      part.others < whole.others
    )
      seen.apart++;
  }
  expect(seen.apart).toBeGreaterThan(0);
  expect(seen.stopped).toBeGreaterThan(0);
});

it("says no place is as good only where every place was read", () => {
  const whole = ask(NARROW);
  expect(whole.met).toBe(1);
  expect(whole.notes).toHaveLength(1);
  expect(whole.notes[0]).toContain("No place as good is left for it beside the door suggested first as the entrance");
});
