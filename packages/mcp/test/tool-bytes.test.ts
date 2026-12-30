/**
 * The bytes both MCP servers send every session (instructions and `tools/list`) only go down.
 *
 * A host loads every tool's description and input schema into the model's context in each session,
 * before any tool runs, so their size is a cost paid on every conversation. Card AF44 step 1 measures
 * it (`packages/mcp/scripts/tool-bytes.ts` prints the per-tool report) and sets the baseline below
 * from the tree it merged. A total that grows past its number fails; one that shrinks by more than the
 * slack fails until its number follows it down, so the baseline stays a ratchet. Raising a number is
 * the owner's, like any budget or baseline (`docs/agents/cloud.md` § Owner-only); a new tool or
 * argument that needs the bytes asks for that in its PR. The entries include what the MCP SDK adds
 * to each tool (such as `execution`), since a host receives that too, so an SDK bump that changes it
 * moves the totals: re-measure in that PR and say why. The `.mcpb` bundle's `compile` description
 * (its png sentence) is a third variant this does not measure.
 */
import { describe, expect, it } from "vitest";
import { measureToolBytes, renderReport } from "../scripts/tool-bytes.js";

/** Measured on the AF44 tree; +180 each for `compile`'s `overlays` argument (RM9.203, owner-approved 2026-12-18); +13 each for the topic word `roof_window` (RM9.146, RM-D324); +2,112 each for the `edit` tool (AF13, RM-D414, owner-approved for it alone). Lower a number when a PR shrinks it; raising one is the owner's. */
// RM9.752 and RM9.771 shortened the suggest and fix descriptions on both servers.
const BASELINE = {
  stdio: { tools: 18, toolsTotal: 36554, instructions: 898 },
  hosted: { tools: 19, toolsTotal: 36680, instructions: 898 },
} as const;

/** How far a total may sit under its number before the number must follow it down. */
const SLACK = 256;

const measured = await measureToolBytes();

describe("MCP bytes per session: the ratchet", () => {
  it("measures both servers", () => {
    expect(measured.map((s) => s.server)).toEqual(["stdio", "hosted"]);
  });

  it.each(measured)("$server: tools/list and instructions stay at or under the baseline", (s) => {
    const base = BASELINE[s.server];
    expect(s.tools.length, "a tool was added or removed: re-measure and ask the owner for its bytes").toBe(base.tools);
    for (const key of ["toolsTotal", "instructions"] as const) {
      expect(s[key], `${s.server} ${key}: ${s[key]} > ${base[key]}; trim it, or ask the owner`).toBeLessThanOrEqual(
        base[key],
      );
      expect(base[key] - s[key], `${s.server} ${key} shrank to ${s[key]}: lower its baseline`).toBeLessThanOrEqual(
        SLACK,
      );
    }
  });

  it("the report names every tool of each server with its bytes", () => {
    const report = renderReport(measured);
    for (const s of measured) {
      expect(report).toContain(`## ${s.server}: ${s.tools.length} tools, ${s.toolsTotal} bytes of tools/list`);
      for (const t of s.tools) expect(report).toContain(`| \`${t.name}\` | ${t.description} |`);
      expect(s.toolsTotal).toBe(s.tools.reduce((n, t) => n + t.entry, 0));
    }
  });
});
