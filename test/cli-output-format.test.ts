/**
 * `compile -o plan.<ext>` with no `-f` writes what the extension says. It used to write SVG under
 * any name and report success, so a `.pdf` that no viewer opened passed for an export.
 */
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { isStdoutTarget } from "../src/cli/artifact.js";
import { formatOfOutput } from "../src/cli/io.js";
import { renderPng } from "../src/index.js";
import { runArch } from "./helpers/cli.js";

// Fail the first renderer call only. No package manager runs, even if the test fails.
const installer = vi.hoisted(() => vi.fn());
vi.mock("node:child_process", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:child_process")>()),
  spawnSync: installer,
}));
vi.mock("../src/index.js", async (importOriginal) => {
  const core = await importOriginal<typeof import("../src/index.js")>();
  return { ...core, renderPng: vi.fn(core.renderPng) };
});

const PLAN = `plan "T" {\n  units mm\n  room id=a at (0,0) size 4000x3000 label "A"\n}\n`;

async function compileTo(name: string, ...flags: string[]): Promise<{ status: number | null; head: string }> {
  const dir = mkdtempSync(join(tmpdir(), "arch-out-"));
  const input = join(dir, "plan.arch");
  const out = join(dir, name);
  writeFileSync(input, PLAN);
  const r = await runArch(["compile", input, "-o", out, ...flags]);
  return { status: r.status, head: r.status === 0 ? readFileSync(out).subarray(0, 64).toString("latin1") : "" };
}

describe("compile output format", () => {
  it("reserves stdout for JSON, including the exact named aliases", async () => {
    for (const path of ["/dev/stdout", "/dev/fd/1"]) {
      for (const cmd of ["compile", "preview", "md"]) {
        const r = await runArch([cmd, "missing.file", cmd === "compile" ? "--json=brief" : "--json", "-o", path]);
        expect(r.status).toBe(3);
        expect(r.stdout).toBe("");
        expect(r.stderr).toContain(path);
        expect(r.stderr).toContain(`usage: archlang ${cmd} `);
      }
    }
    for (const path of ["/dev/stderr", "/dev/fd/2", "/dev/fd/12", "dev/stdout", "/dev/stdout/"]) {
      expect(isStdoutTarget(path)).toBe(false);
    }
  });

  it.each([0, 1])("routes installer stdout and stderr to fd 2 or silences both (status %i)", async (status) => {
    for (const quiet of [false, true]) {
      installer.mockClear().mockReturnValueOnce({ status });
      vi.mocked(renderPng).mockRejectedValueOnce(new Error("missing optional dependency @resvg/resvg-js"));
      const banner = vi.spyOn(process.stderr, "write").mockReturnValue(true);
      try {
        const r = await runArch(
          ["compile", "-", "-f", "png", "-w", "160", "--install", "--json=brief", ...(quiet ? ["-q"] : [])],
          { input: PLAN },
        );
        expect(installer).toHaveBeenCalledTimes(1);
        expect(installer.mock.calls[0]![2].stdio).toEqual(quiet ? "ignore" : ["inherit", 2, 2]);
        expect(banner).toHaveBeenCalledTimes(quiet ? 0 : 1);
        expect(r.stderr).toBe("");
        expect(r.status).toBe(status);
        const reply = JSON.parse(r.stdout);
        if (status) expect(reply).toMatchObject({ ok: false, error_kind: "environment" });
        else {
          expect(reply).toMatchObject({ ok: true, written: false });
          expect(reply.bytes).toBeGreaterThan(0);
        }
      } finally {
        banner.mockRestore();
      }
    }
  });

  it("reports whether the plan has a physical scale on single- and multi-page output", async () => {
    for (const body of [
      "room at (0,0) size 4000x3000",
      "level 1 { room at (0,0) size 4000x3000 }\nlevel 2 { room at (0,0) size 4000x3000 }",
    ]) {
      for (const settings of ["", "scale 1:50", "paper A3", "paper A3\nscale 1:50"]) {
        const input = `plan "T" {\n${settings}\n${body}\n}`;
        const result = await runArch(["compile", "-", "--json"], { input });
        expect(result.status).toBe(0);
        const { summary } = JSON.parse(result.stdout);
        expect(summary.scale_true).toBe(settings.includes("paper"));
        if (settings.includes("1:50")) expect(summary.scale).toBe("1:50");
      }
    }
  });

  it("reads the format off the output path", () => {
    expect(formatOfOutput("plan.pdf")).toBe("pdf");
    expect(formatOfOutput("a.b/PLAN.PNG")).toBe("png");
    expect(formatOfOutput("plan.json")).toBe("json");
    expect(formatOfOutput("plan.md")).toBeUndefined();
    expect(formatOfOutput("plan")).toBeUndefined();
    expect(formatOfOutput("-")).toBeUndefined();
    expect(formatOfOutput(undefined)).toBeUndefined();
  });

  it("writes a real PDF, DXF and text plan from the extension alone", async () => {
    expect((await compileTo("a.pdf")).head).toMatch(/^%PDF-/);
    expect((await compileTo("a.dxf")).head).toMatch(/SECTION/);
    expect((await compileTo("a.txt")).head).not.toMatch(/^<svg/);
  }, 60_000);

  it("lets -f win, and keeps SVG for an extension that names no format", async () => {
    expect((await compileTo("a.pdf", "-f", "svg")).head).toMatch(/^<svg/);
    expect((await compileTo("a.out")).head).toMatch(/^<svg/);
  }, 60_000);
});
