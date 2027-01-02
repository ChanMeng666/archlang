/** `repair` holds a piece whose move may shut its room when the room can no longer be read. */
import { expect, it, vi } from "vitest";
import { lint, repair } from "../src/index.js";

/** The steps every allowance of its own starts with. */
const given = vi.hoisted(() => ({ steps: 0 }));
vi.mock("../src/analyze/column-parts.js", async (original) => ({
  ...(await original<typeof import("../src/analyze/column-parts.js")>()),
  ownAllowance: () => {
    let left = given.steps;
    return (steps: number) => {
      if (steps > left) return false;
      left -= steps;
      return true;
    };
  },
}));

/** A bath whose tidy arrangement shuts its own door. */
const SHUT = `plan "P" {
  wall id=shell exterior thickness 100 { (0,0) (2383,0) (2383,2425) (0,2425) close }
  room id=r0 at (0,0) size 2383x2425 uses bath
  door on shell at 1346 width 900 hinge left swing in
  furniture bathtub id=f0 at (445,84) size 700x1700 rotate 90
  furniture shower id=f1 at (271,928) size 900x900 rotate 90
  furniture shower id=f2 at (585,95) size 900x900 rotate 270
  furniture bathtub id=f3 at (1666,157) size 700x1700 rotate 270
}
`;
const shut = (source: string): boolean => lint(source).some((d) => d.code === "W_ROOM_NO_CLEAR_PATH");

it("never takes a room it cannot read for an open one", { timeout: 60_000 }, () => {
  expect(shut(SHUT)).toBe(false);
  // Enough to read the plan as it was written, and not every arrangement after it.
  for (const steps of [2, 6, 10]) {
    given.steps = steps;
    const r = repair(SHUT);
    expect(shut(r.source), `${steps} steps`).toBe(false);
    expect(r.unresolved.map((u) => u.reason).join(), `${steps} steps`).toContain("too much to read");
  }
  given.steps = 1000;
  expect(
    repair(SHUT)
      .unresolved.map((u) => u.reason)
      .join(),
  ).toContain("off at its door");
});
