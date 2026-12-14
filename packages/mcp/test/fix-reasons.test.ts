/**
 * MCP `fix` explains a run that applied nothing from that run's own diagnostics (RM9.94 (4)).
 *
 * The reason for a fix `applyFixes` declined is keyed by the fix object, so it holds only if the
 * explanation reads the diagnostics the pass applied from. Here every `compile` returns fresh copies,
 * as a compile does once a memo has evicted the plan, and `applyFixes` declines every fix.
 */
import { describe, expect, it, vi } from "vitest";
import { call, connect } from "./helpers.js";

vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    compile: (...args: Parameters<typeof core.compile>) => structuredClone(core.compile(...args)),
    applyFixes: (source: string, suggestions: Parameters<typeof core.applyFixes>[1]) => ({
      output: source,
      applied: [],
      skipped: suggestions.map((suggestion) => ({ suggestion, reason: "declined by the test" })),
    }),
  };
});

/** A door equidistant from two walls: one compile warning, whose fix the mock declines. */
const TIE = `plan "Tie" {
  wall id=wa partition thickness 100 { (0,0) (4000,0) }
  wall id=wb partition thickness 100 { (0,2000) (4000,2000) }
  door id=d1 at (2000,1000) width 900
}
`;

describe("fix tool: a declined fix's reason", () => {
  it("survives a compile that returns new objects", async () => {
    const out = await call(await connect(), "fix", { source: TIE, unsafe: true });
    expect(out).toMatchObject({ passes: 0, applied: [] });
    expect(out.unfixedWarnings).toContainEqual(
      expect.objectContaining({ code: "W_DOOR_OFF_WALL", reason: "declined by the test" }),
    );
  });
});
