/**
 * RM9.538: the check behind a shared `W_DIM_OVERLAP` fix reads a statement's dimensions moved to one
 * offset at most. When every placement asked for its own, one moved copy per placement and offset was
 * kept, so a plan under the element limit could exhaust the memory. Counted, never timed: a band is
 * measured by one `textWidth` call.
 */
import { expect, it, vi } from "vitest";
import { lint } from "../src/index.js";

const work = vi.hoisted(() => ({ calls: 0 }));
vi.mock("../src/text-metrics.js", async (original) => {
  const real = await original<typeof import("../src/text-metrics.js")>();
  return {
    ...real,
    textWidth: (...args: Parameters<typeof real.textWidth>) => {
      work.calls++;
      return real.textWidth(...args);
    },
  };
});

const N = 300;
/** One long dimension, and `N` placements of a component that draws one over it, at `offset(i)`. */
const plan = (offset: (i: number) => number): string =>
  `plan "P" {
  units mm
  dim (0,0)->(1000000,0) offset 20000
  component D(o) { dim (0,0)->(1000000,0) offset o }
  ${Array.from({ length: N }, (_, i) => `place D(${offset(i)}) as p${i} at (0,0)`).join("\n  ")}
}
`;

it.each([
  ["each its own offset", (i: number) => 20001 + i, 0],
  ["all the same offset", () => 20001, 1],
])(
  "%s: the bands measured grow with the placements, not with their square",
  (_name, offset, fixes) => {
    work.calls = 0;
    const ds = lint(plan(offset)).filter((d) => d.code === "W_DIM_OVERLAP");
    expect(ds).toHaveLength(N);
    expect(ds.filter((d) => d.fixes)).toHaveLength(fixes);
    expect(work.calls).toBeGreaterThanOrEqual(N);
    expect(work.calls).toBeLessThan(10 * N);
  },
  30_000,
);
