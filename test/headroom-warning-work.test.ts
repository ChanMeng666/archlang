/** RM9.457. Count reads of the peers a warning ranks, even when the public diagnostic list is capped. */
import { expect, it, vi } from "vitest";
import { resolvePlan } from "../src/analyze.js";
import { MAX_DIAGNOSTICS } from "../src/diagnostics.js";
import * as naming from "../src/naming.js";
import { headroomLayer } from "../src/overlays/headroom.js";

// The distant room puts every other room in the same third of the storey, forcing a rank.
function rooms(n: number): string {
  return `plan "Ties" {
  units mm
  roof polygon (3000,6100) (5000,6100) (5000,7600) (3000,7600) rise up pitch 10 eaves 2400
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
    const { diagnostics } = headroomLayer([{ ir: ir! }], undefined);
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
