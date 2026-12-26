/** exported readers (RM9.590) — `toIso` and `takeoffCsv` answer a source that cannot be drawn, and `preview --ascii` says what went wrong. */

import { describe, expect, it, vi } from "vitest";
import { compile, describe as describePlan, resolvePlan, takeoffCsv, takeoffSummary, toIso } from "../src/index.js";
import { renderSvg } from "../src/backends/svg.js";
import { runArch } from "./helpers/cli.js";

const broken = vi.hoisted(() => ({ text: undefined as string | undefined }));
vi.mock("../src/backends/ascii.js", async (load) => {
  const real = await load<typeof import("../src/backends/ascii.js")>();
  return {
    ...real,
    renderAscii: (...a: Parameters<typeof real.renderAscii>) => {
      if (broken.text !== undefined) throw new Error(broken.text);
      return real.renderAscii(...a);
    },
  };
});

const BROKEN = 'plan "B" { room at (0,0) size 0x3000 }';
const PLAN = `plan "P" {
  room id=a at (0,0) size 3000x3000 label "A"
  walls from rooms exterior 200 partition 100
}
`;
const HEADER = "level,section,item,width_mm,field,value\n";

describe("toIso with no storey", () => {
  it("is an empty Scene with finite sizes, and serializes", () => {
    for (const view of ["iso", "axon"] as const)
      for (const accessible of [false, true]) {
        const scene = toIso([], view, { accessible });
        expect(scene.nodes).toEqual([]);
        expect(JSON.stringify(scene)).not.toMatch(/"(width|height|refDim|margin)":null/);
        expect(scene.width).toBeGreaterThan(0);
        expect(renderSvg(scene)).toMatch(/^<svg[\s\S]*<\/svg>\s*$/);
        expect(renderSvg(scene)).not.toMatch(/undefined|NaN/);
      }
  });

  it("a plan that draws is what `compile` draws", () => {
    const { ir } = resolvePlan(PLAN);
    expect(renderSvg(toIso([ir!], "iso"))).toBe(compile(PLAN, { view: "iso", noCache: true }).svg);
  });
});

describe("takeoffCsv with no quantities", () => {
  it("gives the header row alone for a source that cannot be drawn, or a summary read without the fact", () => {
    expect(takeoffCsv(takeoffSummary(BROKEN))).toBe(HEADER);
    expect(takeoffCsv(takeoffSummary("plan {"))).toBe(HEADER);
    expect(takeoffCsv(describePlan(PLAN))).toBe(HEADER);
    const storeys = `plan "S" {\n  level 1 { room id=a at (0,0) size 3000x3000 }\n  level 2 { room id=b at (0,0) size 3000x3000 }\n}\n`;
    expect(takeoffCsv(describePlan(storeys))).toBe(HEADER);
    expect(takeoffCsv(takeoffSummary(PLAN)).split("\n").length).toBeGreaterThan(5);
  });
});

describe("preview --ascii when the text renderer fails", () => {
  it("prints the failure and exits 1, not `compilation failed` and 2", async () => {
    broken.text = "no room for the text";
    try {
      const human = await runArch(["preview", "-", "--ascii"], { input: PLAN });
      expect(human).toMatchObject({ status: 1, stdout: "", stderr: "error: no room for the text\n" });
      const json = await runArch(["preview", "-", "--ascii", "--json"], { input: PLAN });
      expect(json.status).toBe(1);
      expect(JSON.parse(json.stdout)).toEqual({
        ok: false,
        format: "txt",
        error: "no room for the text",
        error_kind: "internal",
      });
    } finally {
      broken.text = undefined;
    }
    const fine = await runArch(["preview", "-", "--ascii"], { input: PLAN });
    expect(fine.status).toBe(0);
    expect((await runArch(["preview", "-", "--ascii"], { input: BROKEN })).status).toBe(2);
  });
});
