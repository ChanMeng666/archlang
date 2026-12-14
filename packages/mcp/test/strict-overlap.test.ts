/**
 * The MCP `validate` tool's `strict:true` labels `W_ROOM_OVERLAP` an error through the core's
 * `strictDiagnostics`, the helper the CLI's `--strict` uses (card RM9.99 (2)), and a strict call
 * still scores `taste`: the taste gate reads the compile diagnostics as compiled, so a relabelled
 * overlap is no compile error. `next` ranks the overlap first either way, so the taste report is
 * read where the tool hands it to `nextDiagnostic`.
 */
import { describe, expect, it, vi } from "vitest";
import { call, connect } from "./helpers.js";

const seen = vi.hoisted(() => ({ inputs: [] as Array<{ taste?: unknown }> }));
vi.mock("@chanmeng666/archlang", async (importOriginal) => {
  const core = await importOriginal<typeof import("@chanmeng666/archlang")>();
  return {
    ...core,
    nextDiagnostic: (input: Parameters<typeof core.nextDiagnostic>[0]) => {
      seen.inputs.push(input);
      return core.nextDiagnostic(input);
    },
  };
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

  it("still scores taste under strict:true", async () => {
    const client = await connect();
    seen.inputs.length = 0;
    await call(client, "validate", { source: OVERLAP, strict: true, taste: "generic" });
    expect(seen.inputs).toHaveLength(1);
    expect(seen.inputs[0]!.taste).toMatchObject({ profile: "generic" });
  });
});
