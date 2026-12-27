/**
 * The offline solver and host example (AF59) compared with independent measurements of a two-room job.
 * Change both the input and the delivered files, including a dimension reduced to graphics.
 */
import { spawnSync } from "node:child_process";
import { cpSync, symlinkSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { build } from "esbuild";
import { expect, it } from "vitest";
// @ts-expect-error plain Node example outside the TypeScript program
import { convert, exportFiles } from "../tools/solver-host/arch.mjs";
// @ts-expect-error plain Node example outside the TypeScript program
import { readDrawing } from "../tools/solver-host/drawing.mjs";
// @ts-expect-error plain Node example outside the TypeScript program
import { host, nativeReview, solve } from "../tools/solver-host/native.mjs";
// @ts-expect-error plain Node example outside the TypeScript program
import { existing, replay } from "../tools/solver-host/replay.mjs";
// @ts-expect-error plain Node example outside the TypeScript program
import { readPage } from "../tools/solver-host/review.mjs";
import { yieldToEventLoop } from "./helpers/event-loop.js";
import { withTmpDir } from "./helpers/tmp.js";

function linkSolver(dir: string, target = resolve("tools/solver-host")) {
  const link = join(dir, "solver host");
  symlinkSync(target, link, "junction");
  return link;
}

it("runs the native command through a directory link and rejects extra arguments", async () => {
  await withTmpDir(async (dir) => {
    const link = linkSolver(dir);
    const run = (...args: string[]) =>
      spawnSync(process.execPath, [join(link, "native.mjs"), ...args], { cwd: dir, encoding: "utf8", timeout: 30_000 });
    const ok = run();
    expect(ok.status, ok.stderr).toBe(0);
    const { script, native } = JSON.parse(ok.stdout);
    for (const rows of [script, native]) {
      expect(rows).toHaveLength(8);
      expect(rows).toContainEqual({ id: "link", kind: "door", wall: "divider", centre: [5000, 4000], width: 900 });
    }
    await yieldToEventLoop();
    const bad = run("--unknown");
    expect(bad.status).toBe(1);
    expect(bad.stdout).toBe("");
    expect(bad.stderr).toContain("usage: node native.mjs");
  });
}, 90_000);

it("runs the linked replay command without a repository build", async () => {
  await withTmpDir(async (dir) => {
    // Keep the scripts intact so Node exercises the real entry guard. Resolve their
    // package import to a single bundle of the source in this isolated directory.
    const sample = join(dir, "example");
    cpSync("tools/solver-host", sample, { recursive: true });
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "@chanmeng666/archlang", exports: "./core.mjs" }));
    await build({
      entryPoints: ["src/index.ts"],
      bundle: true,
      format: "esm",
      platform: "node",
      packages: "external",
      outfile: join(dir, "core.mjs"),
    });
    const entry = join(linkSolver(dir, sample), "replay.mjs");
    const result = spawnSync(process.execPath, [entry], { cwd: dir, encoding: "utf8", timeout: 30_000 });
    expect(result.error).toBeUndefined();
    expect(result.status, result.stderr).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({
      objectsChecked: { script: 8, source: 8, converted: 8, native: 8 },
      drawings: { source: { doorWidth: 900 }, converted: { dimension: 5000 } },
      refused: { deleted: "missing light" },
    });
  });
}, 90_000);

it("reopens both deliveries and checks all four inventories against hand measurements", async () => {
  const before = structuredClone(host);
  const { script, source, converted, native, refused } = await withTmpDir((dir) => replay(dir));
  expect(host).toEqual(before);
  for (const rows of [script, source.objects, converted.objects, native]) {
    expect(rows).toHaveLength(8);
    expect(rows).toContainEqual({ id: "link", kind: "door", wall: "divider", centre: [5000, 4000], width: 900 });
    expect(rows).toContainEqual({ id: "light", kind: "window", wall: "shell", centre: [12000, 3000], width: 1200 });
  }
  for (const delivery of [source, converted]) {
    expect(delivery.drawing).toMatchObject({
      facesX: [4940, 5060],
      jambsY: [3550, 4450],
      thickness: 120,
      doorWidth: 900,
      dimension: 5000,
    });
  }
  expect(refused).toEqual({
    deleted: "missing light",
    swapped: "link.width: expected 900, got 0.9",
    unsupported: "unsupported extra object",
    stale: "stale revision (expected Bay R7)",
    substituted: "link.width: expected 900, got 914.4",
  });
});

it("walks from the wall start to the centre for both metres and millimetres", () => {
  for (const model of [host, solve()]) {
    const source = convert(model);
    expect(source).toContain("level 1 {");
    expect(source).toContain("on divider at 4000 width 900");
    expect(source).toContain("on shell at 15000 width 1200");
    expect(source).toContain("partition thickness 120");
  }
  const wrong = convert(host).replace("at 4000", "at 3550");
  expect(() => readPage(exportFiles(wrong).page)).toThrow("link.centre: expected [5000,4000], got [5000,3550]");
});

it("keeps ids distinct from labels, floor numbers and list order", () => {
  const reordered = structuredClone(host);
  reordered.objects.reverse();
  expect(readPage(exportFiles(convert(reordered)).page)).toHaveLength(8);
  for (const label of ["", "客厅"]) {
    const source = existing.replaceAll("x8000\n", `x8000 label "${label}"\n`);
    expect(readPage(exportFiles(source).page)).toHaveLength(8);
  }
  expect(() => nativeReview({ ...host, level: 2 })).toThrow("expected level 1");
  expect(() => exportFiles(existing.replace("level 1", "level 2"))).toThrow("expected level 1");
  const duplicate = structuredClone(host);
  duplicate.objects[3].id = "west";
  expect(() => convert(duplicate)).toThrow("duplicate west");
});

it("stops before conversion on unrepresented data or a missing measurement", () => {
  const change = (patch: object) => {
    const model = structuredClone(host);
    Object.assign(model.objects[1], patch);
    return () => convert(model);
  };
  expect(change({ kind: "arc" })).toThrow("unsupported object kind");
  expect(change({ radius: 9 })).toThrow("unsupported field on divider");
  expect(change({ thickness: undefined })).toThrow("divider.thickness missing");
  expect(change({ thickness: 0.119 })).toThrow("divider.thickness: expected 120, got 119");
  expect(change({ x: 4.5 })).toThrow("divider.axis");
  expect(() => convert({ ...host, units: "ft" })).toThrow("unsupported units");
});

it("checks the actual page even when the current revision and units are still printed", () => {
  const page = (source: string) => readPage(exportFiles(source).page);
  expect(() => page(existing.replace("R7", "R6"))).toThrow("stale revision");
  expect(() => page(existing.replace("width 900", "width 914.4"))).toThrow("link.width: expected 900, got 914.4");
  expect(() => page(existing.replace(" close", ""))).toThrow("shell.closed");
  expect(() => page(existing.replace("dim (0,0)->(5000,0) offset -600", ""))).toThrow("missing span");
  const delivered = JSON.parse(exportFiles(existing).page);
  const document = delivered.json;
  expect(() => readPage(JSON.stringify({ ...delivered, json: { ...document, units: "m" } }))).toThrow("expected mm");
  expect(() => readPage(JSON.stringify({ ...delivered, json: { ...document, columns: [{ id: "p" }] } }))).toThrow(
    "unsupported Plan JSON field",
  );
  delivered.json.openings.splice(1, 1);
  expect(() => readPage(JSON.stringify(delivered))).toThrow("missing light");
});

it("refuses a curved run, an extra level or an expanded object before exporting", () => {
  const add = (s: string) => existing.replace("offset -600", "offset -600\n    " + s);
  expect(() => exportFiles(existing.replace(" (5000,8000)", " arc (5000,8000) radius 9000"))).toThrow("curved wall");
  expect(() => exportFiles(existing.replace("level 1", "level 0 { room at (0,0) size 4000x4000 }\n  level 1"))).toThrow(
    "single explicit level",
  );
  expect(() => exportFiles(add("for i in 0..3 { column at (500+i*500,600) size 100x100 }"))).toThrow("extra object");
  const places = add(
    "place pin() as one at (500,500) rotate 90\n    place pin() as two at (1500,500) mirror x",
  ).replace("level 1", "component pin() { column id=p at (0,0) size 100x100 }\n  level 1");
  expect(() => exportFiles(places)).toThrow("extra object");
});

it("checks DXF units, the cut faces and dimension points independently of Plan JSON", () => {
  const { dxf } = exportFiles(existing);
  expect(() => readDrawing(dxf.replace("$INSUNITS\n70\n4", "$INSUNITS\n70\n6"))).toThrow("DXF units");
  expect(() => readDrawing(dxf.replaceAll("\n-3550\n", "\n-3551\n"))).toThrow("jambs");
  expect(() => readDrawing(dxf.replace("\n14\n5000\n24\n0\n", "\n14\n4999\n24\n0\n"))).toThrow("5000 mm");
});

it("rejects a displaced exterior face, extra wall cuts and extra opening inserts independently", () => {
  const { dxf } = exportFiles(existing);
  const insert = (record: string) => dxf.replace("2\nENTITIES\n", "2\nENTITIES\n" + record);
  const jamb = "0\nLINE\n8\nA-WALL-EXTR\n10\n8000\n20\n-7880\n11\n8000\n21\n-8120\n";
  const window = "0\nINSERT\n8\nA-GLAZ\n2\nWINDOW-1200\n10\n8000\n20\n-8000\n";
  expect(() => readDrawing(dxf.replaceAll("\n-8120\n", "\n-8100\n"))).toThrow("exterior outline");
  expect(() => readDrawing(insert(jamb))).toThrow("exterior outline");
  expect(() => readDrawing(insert(window))).toThrow("two door inserts and one window");
});

it("counts linework and text as a loss only the editing job must reject", () => {
  const { dxf } = exportFiles(existing.replace("dim (0,0)->(5000,0) offset -600", ""));
  const graphics =
    "0\nLINE\n8\nA-ANNO-DIMS\n10\n0\n20\n600\n11\n5000\n21\n600\n" +
    "0\nTEXT\n8\nA-ANNO-DIMS\n10\n2500\n20\n700\n40\n175\n1\n5000\n";
  const copy = dxf.replace("2\nENTITIES\n", "2\nENTITIES\n" + graphics);
  expect(() => readDrawing(copy)).toThrow("missing editable dimension (lines=1, labels=1)");
  expect(readDrawing(copy, false)).toMatchObject({
    dimension: null,
    lines: 1,
    labels: 1,
    losses: ["no editable dimension"],
  });
});

it("bounds the inventory, source and file readers", () => {
  expect(() => convert({ ...host, objects: Array(6000).fill(host.objects[0]) })).toThrow("extra object");
  expect(() => exportFiles(existing.replace("Bay", "a".repeat(60000)))).toThrow("source too large");
  expect(() => readPage(" ".repeat(8193))).toThrow("Plan JSON too large");
  const { dxf } = exportFiles(existing);
  const pairs = dxf.trimEnd().split(/\r?\n/).length / 2;
  const full = "999\nPadding\n".repeat(2048 - pairs) + dxf;
  expect(readDrawing(full).dimension).toBe(5000);
  expect(() => readDrawing("999\nOne more\n" + full)).toThrow("2048 DXF pairs");
});
