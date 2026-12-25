/**
 * RM9.458 (4): a long row of rooms, each `right-of` the last, cost `impact` and `edit` more than the
 * hosted server's CPU allowance and answered 4.6 MB. The work is counted, never timed: how often each
 * draft is drawn, and how many `why` steps the report lists.
 */
import { afterEach, beforeEach, describe as suite, expect, it, vi } from "vitest";
import { clearCache, compile, edit, impact, lint } from "../src/index.js";
import { type ImpactReport, MAX_WHY_DEPTH, MAX_WHY_STEPS, WHY_SHORT_STEPS } from "../src/impact.js";
import { compileUncached } from "../src/compile-uncached.js";
import { sceneMemoStats } from "../src/scene-memo-read.js";

vi.mock("../src/compile-uncached.js", async (original) => {
  const real = await original<typeof import("../src/compile-uncached.js")>();
  return { ...real, compileUncached: vi.fn(real.compileUncached) };
});
const compiled = vi.mocked(compileUncached);

const chain = (n: number, w = 3000) =>
  `plan "C" {\n  units mm\n  room id=r0 at (0,0) size ${w}x3000\n${Array.from(
    { length: n - 1 },
    (_, i) => `  room id=r${i + 1} right-of r${i} align top gap 0 size 1000x3000`,
  ).join("\n")}\n}\n`;
const listed = (r: ImpactReport) => r.changed.reduce((n, c) => n + c.why.length, 0);
/** The rooms' rows, in chain order. */
const rooms = (r: ImpactReport) =>
  r.changed.filter((c) => c.kind === "room").sort((a, b) => Number(a.id!.slice(1)) - Number(b.id!.slice(1)));

/** What `run` returns, how many compiles it made, and how many of them its lint took the drawing of. */
const counted = <T>(run: () => T): [T, compiles: number, reused: number] => {
  clearCache();
  compiled.mockClear();
  const before = sceneMemoStats().hits;
  const out = run();
  return [out, compiled.mock.calls.length, sceneMemoStats().hits - before];
};
beforeEach(() => clearCache());
afterEach(() => clearCache());

suite("each draft is drawn once", () => {
  const [p, q] = [chain(6), chain(6, 3200)];

  it("by `impact`, whose lint reads the compile's drawing", () => {
    expect(counted(() => impact(p, q)).slice(1)).toEqual([2, 2]);
  });

  it("by `edit`, which hands `impact` what it compiled, and gets the report `impact` gives", () => {
    const [out, ...work] = counted(() => edit(p, p, { room: "r0", set: "size.w=3200", old: "3000", lock: ["r3"] }));
    expect(work).toEqual([2, 2]);
    expect(out).toMatchObject({ ok: false, reason: "lock-changed" });
    expect((out as { impact: ImpactReport }).impact).toEqual(impact(p, q, { lock: ["r3"] }));
  });

  it("and the diagnostics are the two public calls' own", () => {
    const bad = `plan "D" { units mm\n room id=a at (0,0) size 4000x3000 label "A"\n room id=b at (3000,0) size 4000x3000 label "B"\n}\n`;
    const codes = [...compile(bad).diagnostics, ...lint(bad)].map((d) => d.code).sort();
    expect(codes.length).toBeGreaterThan(2);
    const { broke } = impact('plan "D" { units mm }\n', bad).diagnostics;
    expect(broke.map((d) => d.code).sort()).toEqual(expect.arrayContaining([...new Set(codes)]));
  });
});

suite("the `why` chains of a long row", () => {
  it("list every step while the report holds few", () => {
    const n = MAX_WHY_DEPTH + 4;
    const r = impact(chain(n), chain(n, 3200));
    expect(listed(r)).toBeLessThanOrEqual(MAX_WHY_STEPS);
    for (const [i, c] of rooms(r).entries()) {
      expect([c.id, c.why.length, c.root]).toEqual([`r${i}`, Math.min(i, MAX_WHY_DEPTH), "edited"]);
      // What was left out is said: how much, and what the chain ends on.
      if (i <= MAX_WHY_DEPTH) expect([c.truncated, c.omitted]).toEqual([undefined, undefined]);
      else {
        const last = { via: "on", name: "r0", change: "resized" };
        expect([c.truncated, c.omitted]).toEqual([true, { steps: i - MAX_WHY_DEPTH, last }]);
      }
    }
    expect(r.summary.join("\n")).toMatch(/← 2 more steps ← on r0 \(resized\); .* \(truncated\)/);
    expect(r.summary.join("\n")).not.toContain("long why chains list");
  });

  it(`list ${WHY_SHORT_STEPS} each once together they pass the total, and lose no row, root or first cause`, () => {
    const n = 200;
    const r = impact(chain(n), chain(n, 3200));
    const rows = rooms(r);
    expect(rows).toHaveLength(n);
    for (const [i, c] of rows.entries()) {
      expect([c.why.length, c.root, c.omitted?.steps ?? 0]).toEqual([
        Math.min(i, WHY_SHORT_STEPS),
        "edited",
        Math.max(0, i - WHY_SHORT_STEPS),
      ]);
      // The gap can be read across: the row of the last room listed goes on from there.
      if (i > WHY_SHORT_STEPS) {
        expect([c.why.at(-1)!.name, c.omitted!.last.name]).toEqual([`r${i - WHY_SHORT_STEPS}`, "r0"]);
      }
    }
    expect(r.summary.filter((l) => l.includes("long why chains list 4 steps and the last"))).toHaveLength(1);
  }, 30_000);

  it("add the same number of steps for each further room, however long the row", () => {
    const steps = (n: number) => listed(impact(chain(n), chain(n, 3200)));
    const [a, b, c] = [steps(200), steps(250), steps(300)];
    expect([b - a, c - b]).toEqual([50 * WHY_SHORT_STEPS, 50 * WHY_SHORT_STEPS]);
  }, 30_000);
});
