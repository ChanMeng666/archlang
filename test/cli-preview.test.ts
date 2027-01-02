/** CLI — preview (PNG you can look at). */

import { mkdtempSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ERROR_CATALOG } from "../src/index.js";
import { nodeIo } from "../src/cli/io.js";
import { runCli } from "../src/cli/run.js";
import { runArch } from "./helpers/cli.js";

function run(args: string[], input?: string): Promise<{ status: number | null; stdout: string; stderr: string }> {
  return runArch(args, { input });
}

describe("CLI — preview (PNG you can look at)", () => {
  it("rejects --ascii --json -o - before dispatch and keeps JSON without -o", async () => {
    const input = 'plan "P" { room at (0,0) size 4000x3000 }';
    const args = ["preview", "-", "--ascii", "--json"];
    const bad = await run([...args, "-o", "-"], input);
    expect(bad.status).toBe(3);
    expect(bad.stdout).toBe("");
    expect(bad.stderr).toContain("usage: archlang preview ");
    const ok = await run(args, input);
    expect(ok.status).toBe(0);
    expect(ok.stderr).toBe("");
    expect(JSON.parse(ok.stdout).ascii.length).toBeGreaterThan(0);
  });

  it.each([false, true])("streams a clean PNG and warns on stderr (review: %s)", async (review) => {
    const input = 'plan "P" { paper A4 room at (0,0) size 4000x3000 label "🦉" }';
    const args = ["preview", "-", "-w", "320", "-o", "-", ...(review ? ["--review"] : [])];
    for (const quiet of [false, true]) {
      // Capture bytes before the test helper's UTF-8 decoding replaces the signature's 0x89.
      const out: Buffer[] = [];
      const err: Buffer[] = [];
      const status = await runCli([...args, ...(quiet ? ["--quiet"] : [])], {
        ...nodeIo(),
        readStdin: () => Buffer.from(input),
        stdout: { write: (s) => out.push(typeof s === "string" ? Buffer.from(s, "utf8") : Buffer.from(s)) },
        stderr: { write: (s) => err.push(typeof s === "string" ? Buffer.from(s, "utf8") : Buffer.from(s)) },
      });
      expect(status).toBe(0);
      const bytes = Buffer.concat(out);
      expect(bytes.subarray(0, 8).toString("hex")).toBe("89504e470d0a1a0a");
      expect(bytes.subarray(-8).toString("hex")).toBe("49454e44ae426082");
      const warning = Buffer.concat(err).toString();
      if (quiet) expect(warning).toBe("");
      else {
        expect(warning.match(/warning\[W_GLYPH_UNSUPPORTED\]/g)).toHaveLength(1);
        expect(warning).toContain("U+1F989");
      }
    }
  });

  it("a streamed PDF says on stderr that a wall material is past its limit", async () => {
    const input = 'plan "P" { wall exterior thickness 200 material brick scale 0.005 { (0,0) (4000,0) } }';
    const args = ["compile", "-", "-f", "pdf", "-o", "-"];
    const r = await run(args, input);
    expect(r.status).toBe(0);
    expect(r.stdout.slice(0, 5)).toBe("%PDF-");
    expect(r.stderr.match(/warning\[W_PDF_PATTERN_DENSE\]/g)).toHaveLength(1);
    expect((await run([...args, "--quiet"], input)).stderr).toBe("");
  }, 30_000);

  it("renders a PNG at the default scale, exit 0", async () => {
    const dir = mkdtempSync(join(tmpdir(), "arch-preview-"));
    const out = join(dir, "studio.png");
    const r = await run(["preview", "examples/studio.arch", "-o", out, "--json"]);
    expect(r.status).toBe(0);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(true);
    expect(j.format).toBe("png");
    expect(j.width).toBe(1600); // a viewable default size, not the multi-thousand-px native render
    expect(existsSync(out)).toBe(true);
    expect(j.bytes).toBeGreaterThan(0);
  }, 60000);

  it("a bad plan fails with a fix-carrying diagnostic, exit 2", async () => {
    const r = await run(["preview", "-", "--json"], 'plan "B" { units mm room at (0,0) size 0x3000 }');
    expect(r.status).toBe(2);
    const j = JSON.parse(r.stdout);
    expect(j.ok).toBe(false);
    expect(j.diagnostics[0].code).toBe("E_ROOM_SIZE");
  }, 60000);

  it("the missing-PNG-dependency failure is a catalogued, self-correcting code", () => {
    // The CLI maps a resvg/pdfkit load failure to E_PNG_DEPENDENCY (+ fix) in --json.
    const entry = ERROR_CATALOG.E_PNG_DEPENDENCY;
    expect(entry).toBeDefined();
    expect(entry!.fix).toContain("For PDF run `npm install pdfkit`");
    expect(entry!.fix).toMatch(/For PNG run `npm install @resvg\/resvg-js`/);
  });
});
