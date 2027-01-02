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

/** The bath with another room beside it on its storey, written before it or after it. Its doorway is wide and some of
 *  its floor is shut in by four pieces, so it takes more steps to read than the bath. */
const beside = (other: "before" | "after"): string => {
  const big = `
  wall id=far exterior thickness 100 { (4000,0) (13000,0) (13000,6000) (4000,6000) close }
  room id=big polygon (4000,0) (12000,0) (13000,1000) (13000,6000) (4000,6000) uses living
  opening on far at 4500 width 7000
  furniture widget at (7000,2000) size 2000x200
  furniture widget at (7000,3800) size 2000x200
  furniture widget at (7000,2200) size 200x1600
  furniture widget at (8800,2200) size 200x1600`;
  return other === "before"
    ? SHUT.replace("  room id=r0", `${big}\n  room id=r0`)
    : SHUT.replace(/}\s*$/, `${big}\n}\n`);
};
const said = (source: string): string =>
  repair(source)
    .unresolved.map((u) => u.reason)
    .join();

it("still guards a room it reads where another of the storey is too much to read", { timeout: 60_000 }, () => {
  for (const other of ["before", "after"] as const) {
    const source = beside(other);
    given.steps = 60;
    const r = repair(source);
    expect(shut(source)).toBe(false);
    expect(shut(r.source), other).toBe(false);
    expect(r.unresolved.map((u) => u.reason).join(), other).toContain('seal "r0" off at its door');
    expect(r.unresolved.map((u) => u.reason).join(), other).not.toContain("too much to read");
  }
});

it("asks nothing of a room it could not read as it was written, and throws nothing", { timeout: 60_000 }, () => {
  given.steps = 0;
  expect(said(SHUT)).not.toMatch(/too much to read|off at its door/);
  expect(repair(SHUT).changes.length).toBeGreaterThan(0);
});

it("moves a piece in one room where another has become too much to read", { timeout: 60_000 }, () => {
  // The bed stands across the partition of a room that takes few steps to read; the living room takes most of them.
  const source = `plan "P" {
  wall id=shell exterior thickness 100 { (0,0) (3500,0) (3500,4000) (0,4000) close }
  room id=small at (0,0) size 3500x4000 uses bedroom
  door on shell at 9000 width 900
  furniture bed id=b at (-300,1000) size 1500x2000
  wall id=far exterior thickness 100 { (5000,0) (14000,0) (14000,6000) (5000,6000) close }
  room id=big polygon (5000,0) (13000,0) (14000,1000) (14000,6000) (5000,6000) uses living
  opening on far at 4500 width 7000
  furniture widget at (8000,2000) size 2000x200
  furniture widget at (8000,3800) size 2000x200
  furniture widget at (8000,2200) size 200x1600
  furniture widget at (9800,2200) size 200x1600
}
`;
  // Enough to read both rooms as they were written, and of the next arrangement only the small one.
  given.steps = 1000;
  const r = repair(source);
  expect(r.changes.map((c) => c.id)).toEqual(["b"]);
  expect(r.unresolved).toEqual([]);
});
