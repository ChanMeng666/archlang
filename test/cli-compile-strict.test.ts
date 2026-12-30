/** Strict compile withholds every artifact on warnings and preserves clean output byte for byte. */
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { EXPORT_FORMATS } from "../src/manifest.js";
import { runArch } from "./helpers/cli.js";

// RM9.42 P3: the partition is 3900 mm beyond the outer face of the 12 × 8 m shell.
const p3 = `wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
wall partition id=divider thickness 100 { (-4000,0) (-4000,8000) }
room id=bed at (0,0) size 4500x8000 label "Bedroom"
room id=living at (4500,0) size 7500x8000 label "Living"
door at (-4000,4000) width 900 wall partition
window at (12000,4000) width 1200 wall exterior`;
const clean = "wall id=w partition thickness 100 { (0,0) (4000,0) }";

function workspace() {
  const dir = mkdtempSync(join(tmpdir(), "arch-strict-"));
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

it.each(EXPORT_FORMATS)("compile --strict checks P3 before writing any $id output", async ({ id }) => {
  const cwd = workspace();
  writeFileSync(join(cwd, "single.arch"), `plan "P3" { ${p3} }`);
  writeFileSync(join(cwd, "multi.arch"), `plan "P3" { level 1 { ${clean} } level 2 { ${p3} } }`);
  const sentinel = `existing.${id}`;
  writeFileSync(join(cwd, sentinel), "prior output");
  for (const [input, ...flags] of [
    ["single.arch"], // default sibling
    ["single.arch", "-o", "-"], // artifact stream
    ["single.arch", "-o", sentinel, "--json"], // preserve an existing file
    ["single.arch", "-o", `new/file.${id}`], // do not even create the directory
    ["multi.arch"], // default fan-out
    ["multi.arch", "-o", `sheet.${id}`],
    ["multi.arch", "-o", `sheet-{level}.${id}`],
    ["multi.arch", "--level", "1", "-o", `sheet-{level}.${id}`], // warning on the other level
  ]) {
    const r = await runArch(["compile", input!, "--strict", "-f", id, ...flags], { cwd });
    expect(r.status).toBe(2);
    if (flags.includes("--json")) {
      const result = JSON.parse(r.stdout);
      expect(result).toMatchObject({
        ok: false,
        strict: true,
        diagnostics: expect.arrayContaining([
          expect.objectContaining({ code: "W_WALL_OUTSIDE_SHELL", message: expect.stringContaining("3900 mm") }),
        ]),
      });
      expect(result).not.toHaveProperty("output");
    } else {
      expect(r.stdout).toBe("");
      expect(r.stderr).toContain("W_WALL_OUTSIDE_SHELL");
    }
    expect(readdirSync(cwd).sort()).toEqual([sentinel, "multi.arch", "single.arch"]);
    expect(readFileSync(join(cwd, sentinel), "utf8")).toBe("prior output");
  }
});

it("exits 2 under --strict for a boolean name alone and accepts the renamed declaration", async () => {
  const cwd = workspace();
  const input = `plan "Names" { let true = 1\n${clean} }`;
  const args = ["compile", "-", "-o", "plan.svg", "--json"];
  const strict = await runArch([...args, "--strict"], { input, cwd });
  expect(strict.status).toBe(2);
  expect(JSON.parse(strict.stdout)).toMatchObject({
    ok: false,
    strict: true,
    diagnostics: [{ severity: "warning", code: "W_BOOLEAN_NAME_DEPRECATED" }],
  });
  expect(readdirSync(cwd)).toEqual([]);
  expect((await runArch(args, { input, cwd })).status).toBe(0);
  const renamed = await runArch([...args, "--strict"], { input: input.replace("true", "flag"), cwd });
  expect(renamed.status).toBe(0);
  expect(JSON.parse(renamed.stdout).diagnostics).toEqual([]);
});

it("reports bad storey usage before strict warnings", async () => {
  const cwd = workspace();
  const input = `plan "Usage" { level 1 { ${clean} } level 2 { ${p3} } }`;
  for (const [flags, message] of [
    [["--level", "9"], "unknown --level 9"],
    [["-o", "-"], "streams a single drawing"],
  ] as const) {
    const r = await runArch(["compile", "-", "--strict", ...flags], { cwd, input });
    expect(r.status).toBe(3);
    expect(r.stdout).toBe("");
    expect(r.stderr).toContain(message);
    expect(readdirSync(cwd)).toEqual([]);
  }
});

it("includes the same lint rule provenance as validate on strict failure", async () => {
  const input = `plan "P3" { ${p3} }`;
  const rule = async (command: string) => {
    const result = await runArch([command, "-", "--strict", "--json"], { input });
    expect(result.status).toBe(2);
    return JSON.parse(result.stdout).diagnostics.find((d: { code: string }) => d.code === "W_BOUNDARY_NO_WALL").rule;
  };
  const expected = await rule("validate");
  expect(expected).toMatchObject({ key: "maxBoundaryGapMm", units: "mm", from: "default" });
  expect(await rule("compile")).toEqual(expected);
});

it.each(EXPORT_FORMATS)("a clean $id has identical bytes with and without --strict", async ({ id }) => {
  const cwd = workspace();
  const input = `plan "Clean" { ${clean} }`;
  for (const [out, ...flags] of [["default"], ["strict", "--strict"]]) {
    const r = await runArch(["compile", "-", "-f", id, "-o", out!, ...flags], { input, cwd });
    expect(r.status, r.stderr).toBe(0);
  }
  const bytes = readFileSync(join(cwd, "default"));
  expect(bytes.length).toBeGreaterThan(0);
  expect(readFileSync(join(cwd, "strict")).equals(bytes)).toBe(true);
});

it("streams only the drawing to stdout and keeps ordinary warnings on stderr", async () => {
  const input = 'plan "Empty" {}';
  const draw = await runArch(["compile", "-", "-o", "-"], { input });
  expect(draw.status).toBe(0);
  expect(draw.stdout).toContain("<svg");
  expect(draw.stdout).not.toContain("W_EMPTY_PLAN");
  expect(draw.stderr.match(/W_EMPTY_PLAN/g)).toHaveLength(1);
  const quiet = await runArch(["compile", "-", "-o", "-", "--quiet"], { input });
  expect(quiet).toEqual({ status: 0, stdout: draw.stdout, stderr: "" });
});

it("the default still draws P3, and strict refuses even a compile-only warning", async () => {
  const draw = await runArch(["compile", "-", "-o", "-"], { input: `plan "P3" { ${p3} }` });
  expect(draw.status).toBe(0);
  expect(draw.stdout).toContain("<svg");
  const empty = await runArch(["compile", "-", "--fail-on-warning", "-o", "-", "--error-svg"], {
    input: 'plan "Empty" {}',
  });
  expect(empty.status).toBe(2);
  expect(empty.stderr).toContain("W_EMPTY_PLAN");
  expect(empty.stdout).toBe("");
});

it.each(["pdf", "png"])(
  "a late %s glyph warning withholds every storey",
  async (format) => {
    const cwd = workspace();
    const rooms = (label: string) => `wall exterior thickness 200 { (0,0) (5000,0) (5000,4000) (0,4000) close }
room id=r at (0,0) size 5000x4000 label "${label}" uses living
door at (2000,4000) width 900 wall exterior hinge left swing in
window at (0,2000) width 1200 wall exterior`;
    const input = `plan "Glyph" { level 1 { ${clean} } level 2 { ${rooms("ห้องครัว")} } }`;
    const r = await runArch(["compile", "-", "-o", `storey-{level}.${format}`, "--strict", "--json"], { input, cwd });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).diagnostics.map((d: { code: string }) => d.code)).toEqual(["W_GLYPH_UNSUPPORTED"]);
    expect(readdirSync(cwd)).toEqual([]);
    const selected = await runArch(["compile", "-", "-f", format, "--level", "1", "--strict", "--json"], {
      input,
      cwd,
    });
    expect(selected.status).toBe(0);
    expect(JSON.parse(selected.stdout)).toMatchObject({ written: false, diagnostics: [] });
  },
  30_000,
);

it("promotes the room overlap in strict compile and validate before any write", async () => {
  const cwd = workspace();
  const input = `plan "Overlap" {
    wall exterior thickness 200 { (0,0) (12000,0) (12000,8000) (0,8000) close }
    room id=a at (0,0) size 7000x8000
    room id=b at (6000,0) size 6000x8000
  }`;
  for (const command of ["compile", "validate"]) {
    const r = await runArch([command, "-", "--strict", "--json", ...(command === "compile" ? ["-o", "out.svg"] : [])], {
      cwd,
      input,
    });
    expect(r.status).toBe(2);
    expect(JSON.parse(r.stdout).diagnostics).toContainEqual(
      expect.objectContaining({ code: "W_ROOM_OVERLAP", severity: "error" }),
    );
    expect(readdirSync(cwd)).toEqual([]);
  }
  const summary = await runArch(["describe", "-", "--json"], { cwd, input });
  expect(summary.status).toBe(0);
  expect(JSON.parse(summary.stdout).totals.floor_area_m2).toBe(96);
  const drawn = await runArch(["compile", "-", "--json"], { cwd, input });
  expect(drawn.status).toBe(0);
  expect(JSON.parse(drawn.stdout)).toMatchObject({
    summary: { totals: { floor_area_m2: 96, net_floor_area_m2: 92.04 } },
    diagnostics: expect.arrayContaining([expect.objectContaining({ code: "W_ROOM_OVERLAP", severity: "warning" })]),
  });
});

it("--strict on a broken plan still writes the --error-svg card and exits 2 (RM9.96)", async () => {
  const cwd = workspace();
  const input = 'plan "B" { units mm room at (0,0) size 0x3000 }';
  const r = await runArch(["compile", "-", "--strict", "--error-svg", "-o", "card.svg", "--json"], { input, cwd });
  expect(r.status).toBe(2);
  expect(readFileSync(join(cwd, "card.svg"), "utf8")).toContain("<svg");
  expect(JSON.parse(r.stdout)).toMatchObject({ ok: false, strict: true, output: join(cwd, "card.svg") });
  // Without --error-svg a strict failure still writes nothing.
  const plain = await runArch(["compile", "-", "--strict", "-o", "none.svg"], { input, cwd });
  expect(plain.status).toBe(2);
  expect(readdirSync(cwd)).toEqual(["card.svg"]);
});

it("--strict on warnings alone writes no --error-svg card: the drawing is not an error card", async () => {
  const cwd = workspace();
  const r = await runArch(["compile", "-", "--strict", "--error-svg", "-o", "w.svg"], {
    input: 'plan "Empty" {}',
    cwd,
  });
  expect(r.status).toBe(2);
  expect(readdirSync(cwd)).toEqual([]);
});
