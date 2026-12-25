/** Count the peers ranked for headroom warnings past the diagnostic cap (RM9.457). */
import { resolvePlan } from "../src/resolve-full.js";
import { expect, it, vi } from "vitest";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";
import { compile } from "../src/index.js";
import * as naming from "../src/naming.js";
import { headroomLayer } from "../src/overlays/headroom.js";

const ROOF = "roof polygon (3000,6100) (5000,6100) (5000,7600) (3000,7600) rise up pitch 10 eaves 2400";

// The distant room puts every other room in the same third of the storey, forcing a rank.
function rooms(n: number): string {
  return `plan "Ties" {
  units mm
  ${ROOF}
  for i in 0..${n} { room at (i*1500,0) size 1000x1000 }
  room at (30000000,0) size 1000x1000
}`;
}

it("doubling unlabelled rooms past the diagnostic cap costs at most twice the peer reads", () => {
  const make = naming.makeNaming;
  let reads = 0;
  const spy = vi.spyOn(naming, "makeNaming").mockImplementation((peers, level) =>
    make(
      peers.map((peer) => ({
        ...peer,
        get id() {
          reads++;
          return peer.id;
        },
      })),
      level,
    ),
  );
  function count(n: number): number {
    const { ir } = resolvePlan(rooms(n));
    reads = 0;
    const storeys = [
      { ir: ir!, level: 1 },
      { ir: ir!, level: 2 },
    ];
    const { diagnostics } = headroomLayer(storeys, undefined);
    expect(diagnostics).toHaveLength(MAX_DIAGNOSTICS + 1);
    expect(diagnostics.at(-1)?.level).toBe(1);
    expect(diagnostics[0]?.message).toContain(`(1 of ${n})`);
    expect(diagnostics[MAX_DIAGNOSTICS - 1]?.message).toContain(`(${MAX_DIAGNOSTICS} of ${n})`);
    return reads;
  }
  try {
    const one = count(600);
    expect(one).toBeGreaterThan(600 * MAX_DIAGNOSTICS);
    expect(count(1200)).toBeLessThanOrEqual(2 * one);
  } finally {
    spy.mockRestore();
  }
}, 30_000);

it("counts only qualifying warnings across storeys and keeps the limit notice at the public boundary", () => {
  const body = (n: number) => `  ${ROOF}
  room at (0,9000) size 1000x1000 label "Garden"
  for i in 0..${n} { room at (i*1500,0) size 1000x1000 label "Inside" }`;
  const plan = (n: number) => `plan "Floors" {
  units mm
  level 1 { ${body(MAX_DIAGNOSTICS - 1)} }
  level 2 { ${body(n)} }
}`;
  const warnings = (src: string) => compile(src, { overlays: ["headroom"], noCache: true }).diagnostics;
  const exact = warnings(plan(1));
  expect(exact).toHaveLength(MAX_DIAGNOSTICS);
  expect(exact.every((d) => d.code === "W_HEADROOM_NOT_DRAWN" && d.message.includes('"Inside"'))).toBe(true);
  expect(exact.at(-1)?.level).toBe(2);
  const over = warnings(plan(3));
  expect(over.slice(0, MAX_DIAGNOSTICS)).toEqual(exact);
  expect(over).toHaveLength(MAX_DIAGNOSTICS + 1);
  expect(over.at(-1)).toMatchObject({ code: "W_DIAGNOSTIC_LIMIT", span: { start: exact.at(-1)!.span!.end } });
  const prior = warnings(plan(3).replace("units mm", 'units mm\n  accTitle "a"\n  accTitle "b"'));
  expect(prior[0]?.code).toBe("W_DUP_ACC_METADATA");
  expect(prior[MAX_DIAGNOSTICS - 1]?.level).toBe(1);
  expect(prior.at(-1)).toMatchObject({
    code: "W_DIAGNOSTIC_LIMIT",
    span: { start: prior[MAX_DIAGNOSTICS - 1]!.span!.end },
  });
}, 30_000);
