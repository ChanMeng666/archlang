/**
 * The hosted wording of the catalogue's shell fixes (`src/hosted-fixes.ts`): the table keeps to the
 * catalogue's exact text, covers every fix that names `npx`, and leaves the CLI and the stdio
 * server on the catalogue's own bytes.
 */
import { ERROR_CATALOG } from "../../../src/index.js";
import { describe, expect, it } from "vitest";
import { runArch } from "../../../test/helpers/cli.js";
import { HOSTED_REFUSAL_FIXES, hostedDiagnostic, hostedEntry, hostedFix } from "../src/hosted-fixes.js";
import { call, connect } from "../../mcp/test/helpers.js";
import { replyText } from "../../mcp/src/wording.js";

/** What the CLI answers, in the words this server says it. */
const inToolWords = <T>(reply: T): T => JSON.parse(replyText(reply)) as T;

describe("hosted fix wording", () => {
  it("covers exactly the catalogue fixes that require a shell, including every npx fix", () => {
    const shellFixes = Object.entries(ERROR_CATALOG)
      .filter(([, e]) => /\bnpx\b|`npm\b|--import-root/.test(e.fix))
      .map(([code]) => code)
      .sort();
    expect(Object.keys(HOSTED_REFUSAL_FIXES).sort()).toEqual(shellFixes);
    for (const [code, { cli, hosted }] of Object.entries(HOSTED_REFUSAL_FIXES)) {
      expect(ERROR_CATALOG[code]!.fix, code).toBe(cli);
      expect(hosted, code).not.toMatch(/\bnpx\b|`npm\b|--install|--import-root/);
    }
  });

  it("maps a row, passes every other fix through, and falls back to the catalogue's text when it moved", () => {
    const row = HOSTED_REFUSAL_FIXES.E_RATE_LIMITED!;
    expect(hostedFix("E_RATE_LIMITED", row.cli)).toBe(row.hosted);
    expect(hostedFix("E_ROOM_SIZE", "anything")).toBe("anything");
    expect(hostedFix(undefined, "anything")).toBe("anything");
    expect(hostedFix("E_RATE_LIMITED", row.cli + " (edited)")).toBe(row.cli + " (edited)");
    const d = { code: "E_RATE_LIMITED", fix: row.cli, message: "m" };
    expect(hostedDiagnostic(d)).toEqual({ ...d, fix: row.hosted });
    expect(d.fix).toBe(row.cli); // never mutated
    const plain = { code: "E_ROOM_SIZE", fix: "x" };
    expect(hostedEntry(plain)).toBe(plain);
    const noFix = { code: "E_RATE_LIMITED" };
    expect(hostedDiagnostic(noFix)).toBe(noFix);
  });

  it("leaves the CLI's `explain` on the catalogue's bytes", async () => {
    for (const code of Object.keys(HOSTED_REFUSAL_FIXES)) {
      const r = await runArch(["explain", code, "--json"]);
      expect(r.status).toBe(0);
      expect(r.stdout).toBe(JSON.stringify({ ok: true, code, entry: ERROR_CATALOG[code] }, null, 2) + "\n");
      expect(JSON.parse(r.stdout).entry.fix, code).toBe(ERROR_CATALOG[code]!.fix);
      expect(JSON.parse(r.stdout).entry.fix, code).toBe(HOSTED_REFUSAL_FIXES[code]!.cli);
    }
  }, 30000);

  it("leaves the stdio server's explain on the catalogue, where the caller has a shell", async () => {
    for (const code of Object.keys(HOSTED_REFUSAL_FIXES)) {
      const out = await call(await connect(), "explain", { code });
      expect(out.entry).toEqual(inToolWords(ERROR_CATALOG[code]));
    }
  });
});
