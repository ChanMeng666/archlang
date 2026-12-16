/**
 * The no-fork recipes (`tools/extend-without-fork/`, card AF38, docs-site `extend.md`): a room
 * statistics program and a per-call drawing element, both importing only the package root. Held
 * here: the committed report is what the program prints and agrees with `describe()`; a bad plan
 * comes back as diagnostics with spans, never thrown; the plugin draws only in the call that passes
 * it, and a later call without it neither knows its word nor draws differently; and no recipe
 * reaches past `@chanmeng666/archlang` (vitest aliases that name to `src/index.ts`, so the deep
 * paths a recipe must not use would not resolve here either). With a build, the room report also
 * runs as a process against `dist/` (the package's own self-reference).
 */
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { describe as suite, expect, it } from "vitest";
import { compile, describe, lint } from "../src/index.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { formatStats, main as roomStatsMain, roomStats } from "../tools/extend-without-fork/room_stats.mjs";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { compileWithMarkers, main as markerMain, surveyMarker } from "../tools/extend-without-fork/survey_marker.mjs";

const dir = new URL("../tools/extend-without-fork/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const flat = read("example/flat.arch");
const markers = read("example/markers.arch");
type Diag = { severity: string; code?: string; span?: unknown };
/** Run a recipe's command in process: its exit code and what it wrote to each stream. */
function run(main: (args: string[], out: (t: string) => void, err: (t: string) => void) => number, args: string[]) {
  let out = "";
  let err = "";
  const code = main(
    args,
    (t) => {
      out += t;
    },
    (t) => {
      err += t;
    },
  );
  return { code, out, err };
}
const recipe = (f: string): string => `tools/extend-without-fork/${f}`;

const errorsOf = (r: { diagnostics: Diag[] }): Diag[] => r.diagnostics.filter((d) => d.severity === "error");

suite("room_stats.mjs", () => {
  it("example/flat.txt is what it prints, and its totals are describe()'s", () => {
    const stats = roomStats(flat);
    expect(stats.ok).toBe(true);
    expect(formatStats(stats)).toBe(read("example/flat.txt"));
    const facts = describe(flat);
    expect(stats.rooms).toBe(facts.totals.rooms);
    expect(stats.floor_area_m2).toBe(facts.totals.floor_area_m2);
  });

  it("a plan with an error gives diagnostics with a code and a span, not a throw", () => {
    const stats = roomStats(flat.replace("opening between", "opening betwen"));
    expect(stats.ok).toBe(false);
    expect(stats.errors.length).toBeGreaterThan(0);
    for (const d of stats.errors) {
      expect(d.code).toMatch(/^E_/);
      expect(d.span).toBeDefined();
    }
  });

  it("counts every storey of a multi-storey plan", () => {
    const source = readFileSync("examples/garden-house.arch", "utf8");
    const facts = describe(source);
    const stats = roomStats(source);
    expect(facts.levels?.length).toBeGreaterThan(1);
    expect(stats.storeys).toBe(facts.levels?.length);
    expect(stats.rooms).toBe(facts.levels?.reduce((n, l) => n + l.rooms.length, 0));
    expect(stats.rooms).toBeGreaterThan(facts.rooms.length);
    expect(stats.floor_area_m2).toBe(facts.totals.floor_area_all_levels_m2);
  });

  it("the command prints the report, or the diagnostics and exits 1", () => {
    expect(run(roomStatsMain, [recipe("example/flat.arch")])).toEqual({
      code: 0,
      out: read("example/flat.txt"),
      err: "",
    });
    const bad = run(roomStatsMain, [recipe("example/markers.arch")]);
    expect(bad.code).toBe(1);
    expect(bad.out).toBe("");
    expect(bad.err).toMatch(/^error\[E_PARSE\]/);
  });

  it.skipIf(!existsSync("dist/index.js"))("runs as a process against the built package", () => {
    const r = spawnSync(
      process.execPath,
      ["tools/extend-without-fork/room_stats.mjs", "tools/extend-without-fork/example/flat.arch"],
      {
        encoding: "utf8",
      },
    );
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(read("example/flat.txt"));
  });
});

suite("survey_marker.mjs", () => {
  it("draws its markers in the call that passes it", () => {
    const r = compileWithMarkers(markers);
    expect(errorsOf(r)).toEqual([]);
    expect(r.svg.match(/#1565c0/g)?.length).toBe(6); // two markers, three strokes each
  });

  it("a call without the plugin refuses the word, before and after a call with it", () => {
    const before = compile(markers, { noCache: true });
    compileWithMarkers(markers);
    const after = compile(markers, { noCache: true });
    expect(errorsOf(before).map((d) => d.code)).toContain("E_PARSE");
    expect(after.diagnostics).toEqual(before.diagnostics);
    // The result memo, too: a cached plain compile after a plugin compile of the same source.
    compileWithMarkers(markers);
    expect(compile(markers).diagnostics).toEqual(before.diagnostics);
  });

  it("leaves a plain plan's drawing byte for byte as it was", () => {
    const before = compile(flat, { noCache: true }).svg;
    compileWithMarkers(markers);
    expect(compile(flat, { noCache: true }).svg).toBe(before);
  });

  it("a malformed or non-positive marker is a diagnostic with a span", () => {
    const noR = errorsOf(compileWithMarkers(markers.replace("r 250\n  marker", "250\n  marker")));
    expect(noR.map((d) => d.code)).toEqual(["E_PARSE"]);
    const zero = errorsOf(compileWithMarkers(markers.replace("r 250\n  marker", "r 0\n  marker")));
    expect(zero.map((d) => d.code)).toEqual(["MARKER_R"]);
    expect(zero[0]).toHaveProperty("span");
    const far = errorsOf(compileWithMarkers(markers.replace("r 250\n  marker", "r 1000000000000\n  marker")));
    expect(far.map((d) => d.code)).toEqual(["E_OUT_OF_RANGE"]);
  });

  it("is carried through a place, and describe() and lint() take it too", () => {
    const placed = `plan "C" {
  units mm
  grid 50
  component pin() { marker (0,0) r 200 }
  room id=main at (0,0) size 4000x3000 label "R" uses living
  walls from rooms exterior 200 partition 100
  place pin() as p1 at (1000,1000) rotate 90
}`;
    const r = compileWithMarkers(placed);
    expect(errorsOf(r)).toEqual([]);
    expect(r.svg).toContain("#1565c0");
    expect(describe(markers, { plugins: [surveyMarker] }).ok).toBe(true);
    const linted = lint(markers, { plugins: [surveyMarker] });
    expect(linted.length).toBeGreaterThan(0);
    expect(linted).toEqual(lint(markers.replace(/^ {2}marker .*\n/gm, "")));
  });

  it("lint() without the plugin reports nothing, because the plan does not resolve", () => {
    // The trap the page warns about: an empty list here is not a clean plan.
    expect(compile(markers, { noCache: true }).diagnostics.some((d) => d.severity === "error")).toBe(true);
    expect(lint(markers)).toEqual([]);
  });

  it("the command writes the SVG, or the diagnostics and exits 1", () => {
    const ok = run(markerMain, [recipe("example/markers.arch")]);
    expect(ok.code).toBe(0);
    expect(ok.out).toBe(compileWithMarkers(markers).svg);
    const bad = run(markerMain, [recipe("example/flat.arch").replace("flat.arch", "../README.md")]);
    expect(bad.code).toBe(1);
    expect(bad.err).toMatch(/^error\[E_PARSE\]/);
  });
});

suite("the recipes import only the package root and Node's modules", () => {
  for (const file of ["room_stats.mjs", "survey_marker.mjs"]) {
    it(file, () => {
      const text = read(file);
      const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
      expect(specifiers.length).toBeGreaterThan(0);
      // No other way in: no dynamic import, no re-export, no require.
      expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
      for (const s of specifiers) expect(s === "@chanmeng666/archlang" || s!.startsWith("node:"), s).toBe(true);
    });
  }
});
