/**
 * The MCP `validate` tool's `strict:true` labels `W_ROOM_OVERLAP` an error through the core's
 * `strictDiagnostics`, the helper the CLI's `--strict` uses (card RM9.99 (2)), and a strict call
 * still scores `taste`: the taste gate reads the compile diagnostics as compiled, so a relabelled
 * overlap is no compile error. `next` ranks the overlap first either way, so the taste report is
 * read where the tool hands it to `nextDiagnostic`.
 */
import { lintReport } from "@chanmeng666/archlang";
import { describe, expect, it, vi } from "vitest";
import { call, connect } from "./helpers.js";

const seen = vi.hoisted(() => ({ inputs: [] as Array<{ taste?: unknown }>, lintCalls: 0 }));
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    lintReport: vi.fn(core.lintReport),
    lint: (...args: Parameters<typeof core.lint>) => {
      seen.lintCalls++;
      return core.lint(...args);
    },
    nextDiagnostic: (input: Parameters<typeof core.nextDiagnostic>[0]) => {
      seen.inputs.push(input);
      return core.nextDiagnostic(input);
    },
  };
});

it("preserves an error reported only by a lint rule on a resolving plan", async () => {
  const client = await connect();
  const source = 'plan "p" { room at (0,0) size 3000x4000 }';
  expect((await call(client, "compile", { source })).ok).toBe(true);
  // Isolate the tool projection without running a rule to its work limit in the test.
  const error = { code: "E_STEP_LIMIT", severity: "error", message: "Rule budget exhausted" } as const;
  vi.mocked(lintReport).mockReturnValueOnce({
    ok: false,
    error_kind: "source",
    strict: false,
    summary: "1 error in 1 code: E_STEP_LIMIT",
    diagnostics: [error],
  });
  const out = await call(client, "lint", { source });
  expect(out).toMatchObject({ ok: false, error_kind: "source", diagnostics: [error] });
  expect(out).not.toHaveProperty("summary");
});

const OVERLAP = `plan "Overlap" {
  wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
  room id=a at (0,0) size 7000x8000 label "Living"
  room id=b at (6000,0) size 6000x8000 label "Bedroom"
  door id=d at (3000,0) width 900 wall exterior hinge left swing in
}
`;

type Diag = { code?: string; severity: string };
const overlapSeverity = (out: Record<string, unknown>) =>
  (out.diagnostics as Diag[]).filter((d) => d.code === "W_ROOM_OVERLAP").map((d) => d.severity);

describe("validate strict:true and the room overlap", () => {
  it("reports the overlap as an error under strict:true, and as a warning without it", async () => {
    const client = await connect();
    const strict = await call(client, "validate", { source: OVERLAP, strict: true });
    expect(strict).toMatchObject({ ok: false, strict: true });
    expect(overlapSeverity(strict)).toEqual(["error"]);
    expect(strict.next).toMatchObject({ tier: "error", code: "W_ROOM_OVERLAP" });
    const plain = await call(client, "validate", { source: OVERLAP });
    expect(plain).toMatchObject({ ok: true, strict: false });
    expect(overlapSeverity(plain)).toEqual(["warning"]);
  });

  it("compile strict:true reports the overlap as an error too, as validate does (RM9.124 (6))", async () => {
    const client = await connect();
    const strict = await call(client, "compile", { source: OVERLAP, strict: true });
    expect(strict).toMatchObject({ ok: false, error_kind: "source" });
    expect(overlapSeverity(strict)).toEqual(["error"]);
    const plain = await call(client, "compile", { source: OVERLAP });
    expect(plain.ok).toBe(true);
    expect(overlapSeverity(plain)).toEqual(["warning"]);
  });

  it("labels overlaps on a failed compile without running lint", async () => {
    const client = await connect();
    const rooms = "room at (0,0) size 3000x3000 room at (1,1) size 3000x3000";
    const source = `plan "p" { ${rooms} room at (0,0) size 0x1 }`;
    seen.lintCalls = 0;
    for (const strict of [true, false]) {
      const out = await call(client, "compile", { source, strict });
      expect(out).toMatchObject({
        ok: false,
        error_kind: "source",
        diagnostics: [
          { code: "E_ROOM_SIZE", severity: "error" },
          { code: "W_ROOM_OVERLAP", severity: strict ? "error" : "warning" },
        ],
      });
    }
    expect(seen.lintCalls).toBe(0);
    const resolved = await call(client, "compile", { source: `plan "p" { ${rooms} }`, strict: true });
    expect(overlapSeverity(resolved)).toEqual(["error"]);
    expect(seen.lintCalls).toBe(1);
  });

  it("still scores taste under strict:true", async () => {
    const client = await connect();
    seen.inputs.length = 0;
    await call(client, "validate", { source: OVERLAP, strict: true, taste: "generic" });
    expect(seen.inputs).toHaveLength(1);
    expect(seen.inputs[0]!.taste).toMatchObject({ profile: "generic" });
  });
});
