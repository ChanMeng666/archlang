/**
 * The no-fork recipes (`tools/extend-without-fork/`, cards AF38 and RM9.191, docs-site `extend.md`):
 * a room statistics program, a per-call drawing element and a layout engine's facts reader, all
 * importing only the package root. Held
 * here: the committed report is what the program prints and agrees with `describe()`; a bad plan
 * comes back as diagnostics with spans, never thrown; the plugin draws only in the call that passes
 * it, and a later call without it neither knows its word nor draws differently; and no recipe
 * reaches past `@chanmeng666/archlang` (vitest aliases that name to `src/index.ts`, so the deep
 * paths a recipe must not use would not resolve here either). With a build, the room report also
 * runs as a process against `dist/` (the package's own self-reference). The engine reader's committed
 * JSON is what it prints, each fact joins back to `describe()` and `resolvePlan()`, and every row of the
 * README's facts table names a public read path or says it is a gap.
 */
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";
import { afterAll, beforeAll, describe as suite, expect, it } from "vitest";
import { compile, describe, impact, lint, registerElement, resolvePlan, toScene } from "../src/index.js";
import { MAX_DRAW_UNITS } from "../src/draw-budget.js";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { formatStats, main as roomStatsMain, roomStats } from "../tools/extend-without-fork/room_stats.mjs";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { engineFacts, main as engineMain } from "../tools/extend-without-fork/engine_facts.mjs";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { deskpad, exitCode, inspect, loadHost, workshopPlan } from "../tools/extend-without-fork/installed_proof.mjs";
// @ts-expect-error a plain .mjs recipe, outside the TypeScript program on purpose
import { compileWithMarkers, main as markerMain, surveyMarker } from "../tools/extend-without-fork/survey_marker.mjs";
import { packedList } from "./helpers/npm-pack.js";
import { mkTmp, withTmpDir } from "./helpers/tmp.js";

const dir = new URL("../tools/extend-without-fork/", import.meta.url);
const read = (f: string): string => readFileSync(new URL(f, dir), "utf8");
const flat = read("example/flat.arch");
const markers = read("example/markers.arch");
const engine = read("example/engine.arch");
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

suite("engine_facts.mjs", () => {
  // A loose shape for the recipe's JSON: the recipe is plain JavaScript.
  type Facts = {
    ok: boolean;
    errors: Diag[];
    storeys: Array<Record<string, Array<Record<string, any>>> & { level: number }>;
  };
  const facts = (source: string): Facts => engineFacts(source);

  it("example/engine.json is what it prints, and the plan is lint-clean", () => {
    const f = facts(engine);
    expect(f.ok).toBe(true);
    expect(`${JSON.stringify(f, null, 2)}\n`).toBe(read("example/engine.json"));
    expect(lint(engine)).toEqual([]);
  });

  it("each fact joins back to describe() and resolvePlan()", () => {
    const storey = facts(engine).storeys[0]!;
    const summary = describe(engine);
    const ir = resolvePlan(engine).ir!;
    expect(storey.rooms!.map((r) => r.id)).toEqual(summary.rooms.map((r) => r.id));
    expect(storey.walls!.map((w) => [w.id, w.category, w.thickness])).toEqual(
      ir.walls.map((w) => [w.id, w.category, w.thickness]),
    );
    // `walls from rooms` walls are there, not only authored ones.
    expect(storey.walls!.map((w) => w.category).sort()).toEqual([
      "exterior",
      "partition",
      "partition",
      "partition",
      "partition",
    ]);
    // Each leaf is the door's width long and sweeps into the room its `swing into` names: d_front
    // into the hall (north of its wall at y 6000), d_bath and d_bed east of their walls at x 5000.
    const into: Record<string, (p: { x: number; y: number }) => boolean> = {
      d_front: (p) => p.y < 6000,
      d_bath: (p) => p.x > 5000,
      d_bed: (p) => p.x > 5000,
    };
    for (const d of storey.doors!) {
      expect(d.between).toEqual(summary.doors.find((x) => x.id === d.id)!.between);
      expect(d.leaves, d.id).toHaveLength(1);
      const leaf = d.leaves[0];
      expect(Math.hypot(leaf.leaf_end.x - leaf.hinge.x, leaf.leaf_end.y - leaf.hinge.y), d.id).toBeCloseTo(d.width, 6);
      expect(Math.hypot(leaf.far_jamb.x - leaf.hinge.x, leaf.far_jamb.y - leaf.hinge.y), d.id).toBeCloseTo(d.width, 6);
      expect(into[d.id]!(leaf.leaf_end), d.id).toBe(true);
    }
    // One sill as written (600) and one left to the default (900).
    expect(storey.windows!.map((w) => [w.id, w.sill])).toEqual([
      ["w_living", 600],
      ["w_bed", 900],
    ]);
    // The footprint is the drawn rectangle in plan axes, rotated pieces included (wardrobe1 and
    // fire1 are turned 270, wc1 180): every point the furniture layer draws lies in some footprint,
    // and every footprint holds a drawn point.
    const drawn: Array<{ x: number; y: number }> = [];
    const collect = (v: unknown, key = ""): void => {
      if (Array.isArray(v)) for (const x of v) collect(x);
      else if (v && typeof v === "object") {
        const o = v as Record<string, unknown>;
        if (key !== "center" && typeof o.x === "number" && typeof o.y === "number") drawn.push({ x: o.x, y: o.y });
        for (const [k, x] of Object.entries(o)) collect(x, k);
      }
    };
    for (const n of toScene(ir).nodes) if (n.layer === "furniture") collect(n.prim);
    expect(drawn.length).toBeGreaterThan(0);
    const inside = (p: { x: number; y: number }, r: { x: number; y: number; w: number; h: number }) =>
      p.x >= r.x - 1 && p.x <= r.x + r.w + 1 && p.y >= r.y - 1 && p.y <= r.y + r.h + 1;
    // The same layer draws the voids and columns, so their rectangles count too.
    const footprints = [
      ...storey.furniture!.map((f) => f.footprint),
      ...[...storey.voids!, ...storey.columns!].map((v) => ({ x: v.at.x, y: v.at.y, w: v.size.w, h: v.size.h })),
    ];
    for (const p of drawn)
      expect(
        footprints.some((r) => inside(p, r)),
        JSON.stringify(p),
      ).toBe(true);
    for (const f of storey.furniture!)
      expect(
        drawn.some((p) => inside(p, f.footprint)),
        f.id,
      ).toBe(true);
    expect(storey.furniture!.find((f) => f.id === "wardrobe1")!.footprint).toMatchObject({ w: 600, h: 1800 });
    // Not too large either: what each piece draws spans most of its footprint both ways (a glyph may
    // stand a little in from its box, as a WC's bowl does; a box twice too big would fail).
    for (const f of storey.furniture!) {
      const r = f.footprint;
      const xs = drawn.filter((p) => inside(p, r)).map((p) => p.x);
      const ys = drawn.filter((p) => inside(p, r)).map((p) => p.y);
      expect(Math.max(...xs) - Math.min(...xs), f.id).toBeGreaterThanOrEqual(0.8 * r.w);
      expect(Math.max(...ys) - Math.min(...ys), f.id).toBeGreaterThanOrEqual(0.8 * r.h);
    }
    expect(storey.furniture!.find((f) => f.id === "bed1")!.clear).toEqual({ front: { declared: 700, measured: 700 } });
    expect(storey.voids!.map((v) => v.id)).toEqual(["duct"]);
    expect(storey.columns!.map((c) => c.id)).toEqual(["c1"]);
  });

  it("reads every storey of a multi-storey plan, joined by level number", () => {
    const source = readFileSync("examples/garden-house.arch", "utf8");
    const summary = describe(source);
    const f = facts(source);
    expect(f.storeys.map((s) => s.level)).toEqual(summary.levels!.map((l) => l.level));
    f.storeys.forEach((s, i) => {
      expect(s.rooms!.map((r) => r.id)).toEqual(summary.levels![i]!.rooms.map((r) => r.id));
      expect(s.walls!.length).toBe(resolvePlan(source).levels[i]!.ir.walls.length);
    });
    expect(f.storeys.every((s) => s.verticals!.some((v) => v.id === "st"))).toBe(true);
  });

  it("reads an imported plan through the world it is given", () => {
    const main = readFileSync("examples/imports.arch", "utf8");
    const world = {
      read: (p: string) => (existsSync(`examples/${p}`) ? readFileSync(`examples/${p}`, "utf8") : null),
    };
    expect(engineFacts(main).ok).toBe(false);
    const f = engineFacts(main, { world });
    expect(f.ok, JSON.stringify(f.errors)).toBe(true);
  });

  it("a plan with an error gives diagnostics with a code and a span, not a throw", () => {
    const f = facts(engine.replace("opening id=o_hall between", "opening id=o_hall betwen"));
    expect(f.ok).toBe(false);
    expect(f.errors.length).toBeGreaterThan(0);
    for (const d of f.errors) {
      expect(d.code).toMatch(/^E_/);
      expect(d.span).toBeDefined();
    }
  });

  it("the command prints the JSON, or the diagnostics and exits 1", () => {
    expect(run(engineMain, [recipe("example/engine.arch")])).toEqual({
      code: 0,
      out: read("example/engine.json"),
      err: "",
    });
    const bad = run(engineMain, [recipe("example/markers.arch")]);
    expect(bad.code).toBe(1);
    expect(bad.err).toMatch(/^error\[E_PARSE\]/);
  });

  it("reads no internal field, and prints none", () => {
    // `_`-prefixed IR fields are not part of the public promise (ADR 0031).
    expect(read("engine_facts.mjs")).not.toMatch(/\.\s*_[a-zA-Z]|\[\s*["'`]_|\{\s*_|\.\.\.\s*(?:d|w|o|f|c|ir|r)\b/);
    for (const plan of [
      engine,
      readFileSync("examples/turning-stair.arch", "utf8"),
      readFileSync("examples/aquarium.arch", "utf8"),
    ])
      expect(JSON.stringify(facts(plan))).not.toMatch(/"_/);
  }, 60_000);

  it("reports curved and stepped shapes, not only their boxes", () => {
    // A round room has an empty ring and its circle; a curved wall its arcs.
    const aquarium = facts(readFileSync("examples/aquarium.arch", "utf8")).storeys[0]!;
    const round = aquarium.rooms!.find((r) => r.id === "rotunda_r")!;
    expect(round.floor_polygon).toEqual([]);
    expect(round.floor_circle).toEqual({ cx: 30000, cy: 14000, r: 8000 });
    expect(aquarium.walls!.some((w) => (w.arcs ?? []).some((a: unknown) => a !== null))).toBe(true);
    // One arcs entry per segment, `null` where straight (the core's own list is sparse).
    for (const w of aquarium.walls!.filter((x) => x.arcs))
      expect(w.arcs, w.id).toHaveLength(w.closed ? w.points.length : w.points.length - 1);
    for (const w of aquarium.walls!)
      for (const a of w.arcs ?? []) expect(a === null || typeof a.r === "number").toBe(true);
    // A polygon room with an arc edge keeps its authored vertices and lists the arc.
    const bay = facts(readFileSync("test/floor-unassigned/bay-bungalow-arc-living.arch", "utf8")).storeys[0]!;
    expect(bay.rooms!.find((r) => r.id === "r_living")!.floor_arcs).toHaveLength(1);
    // A polygon void gives its ring; a turning stair its flights and landing.
    const stair = facts(readFileSync("examples/turning-stair.arch", "utf8"));
    const upper = stair.storeys[1]!;
    expect(upper.voids!.find((v) => v.id === "well")!.polygon.length).toBeGreaterThan(4);
    const s = upper.verticals!.find((v) => v.id === "s")!;
    expect(s.flights).toHaveLength(2);
    expect(s.landings).toHaveLength(1);
  }, 60_000);

  it.skipIf(!existsSync("dist/index.js"))("runs as a process against the built package", () => {
    const r = spawnSync(process.execPath, [recipe("engine_facts.mjs"), recipe("example/engine.arch")], {
      encoding: "utf8",
    });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe(read("example/engine.json"));
  });
});

suite("the README's facts table for a layout engine", () => {
  const readme = read("README.md");
  const section = readme.slice(
    readme.indexOf("## Facts for a layout engine"),
    readme.indexOf("## What this does not do"),
  );
  const rows = section
    .split("\n")
    .filter((l) => l.startsWith("| ") && !l.startsWith("| Fact |") && !l.startsWith("|---"));

  it("has its rows", () => {
    expect(rows.length).toBeGreaterThanOrEqual(15);
  });

  it("says `describe --facts walls` is there, and what it gives (RM9.1035)", () => {
    expect(section).not.toContain("until it lands");
    expect(section).toContain('facts: ["walls"]');
    const source = `plan "W" {
      room id=a at (0,0) size 3000x3000
      room id=b at (3000,0) size 3000x3000
      walls from rooms exterior 200 partition 100
    }`;
    const walls = describe(source, { facts: ["walls"] }).walls!;
    expect(walls.map((w) => [w.category, w.thickness])).toEqual([
      ["exterior", 200],
      ["partition", 100],
    ]);
    for (const w of walls) expect(w.points.length).toBeGreaterThan(1);
  });

  it("every row names a read path, or says no output has it and is a gap", () => {
    for (const row of rows) {
      const [, fact, where, status] = row.split(/(?<!\\)\|/).map((c) => c.trim());
      expect(status, fact).toBeTruthy();
      if (status!.startsWith("gap")) expect(where, fact).toMatch(/^none\b/);
      else expect(where, fact).toMatch(/`[^`]*(describe|resolvePlan|ir\.|joinWallSet|doorLeaves)[^`]*`|`fireplace`/);
    }
  });

  it("each named describe() key is one describe() returns for the worked example or garden-house", () => {
    const keys = new Set([
      ...Object.keys(describe(engine, { facts: ["clearances", "quantities"] })),
      ...Object.keys(describe(readFileSync("examples/garden-house.arch", "utf8"))),
    ]);
    for (const m of section.matchAll(/describe\([^)]*\)\.([a-z_]+)/g)) expect(keys.has(m[1]!), m[0]).toBe(true);
  });
});

suite("the recipes import only the package root and Node's modules", () => {
  for (const file of ["room_stats.mjs", "survey_marker.mjs", "engine_facts.mjs"]) {
    it(file, () => {
      const text = read(file);
      const specifiers = [...text.matchAll(/^import[^"]*"([^"]+)"/gm)].map((m) => m[1]);
      expect(specifiers.length).toBeGreaterThan(0);
      // No other way in: no dynamic import, no re-export, no require.
      expect(text).not.toMatch(/\bimport\s*\(|^export[^\n]*\bfrom\b|\brequire\s*\(/m);
      for (const s of specifiers) expect(s === "@chanmeng666/archlang" || s!.startsWith("node:"), s).toBe(true);
    });
  }

  // Every program in the folder, the strict TypeScript ones included, static and dynamic imports both.
  // The one other way in is the sibling a program is copied with.
  const SIBLINGS: Readonly<Record<string, readonly string[]>> = {
    "author_check.mjs": ["./installed_proof.mjs"],
    "symbol_cases.mjs": ["./author_check.mjs", "./installed_proof.mjs", "./survey_marker.mjs"],
    "preview.mjs": ["./survey_marker.mjs"],
    // What `tsc` makes of `author/desk.mts`, in the receiver's folder.
    "strict/receiver/draw.mts": ["./desk.mjs"],
  };
  const outside = (file: string, raw: string): string[] => {
    // `receiver_install.mjs` writes its own programs, and names the package in them by its constant.
    const text = raw.includes('const host = "@chanmeng666/archlang";')
      ? raw.replaceAll(/\$\{host\}/g, "@chanmeng666/archlang")
      : raw;
    const found = ts.preProcessFile(text, true, true).importedFiles.map((f) => f.fileName);
    // A dynamic import or a resolve whose name is not written out could reach anywhere.
    for (const m of text.matchAll(/\bimport(?:\.meta\.resolve)?\s*\(\s*([^)]*)/g))
      if (!/^["`]/.test(m[1]!)) found.push(m[0]);
    for (const m of text.matchAll(/\bimport\.meta\.resolve\("([^"]+)"/g)) found.push(m[1]!);
    return found.filter(
      (s) => s !== "@chanmeng666/archlang" && !s.startsWith("node:") && !(SIBLINGS[file] ?? []).includes(s),
    );
  };
  const programs = readdirSync(dir, { recursive: true, encoding: "utf8" })
    .map((f) => f.replace(/\\/g, "/"))
    .filter((f) => /\.m[jt]s$/.test(f))
    .sort();

  it("holds for every program in the folder, `preview.mjs` and `strict/` included", () => {
    expect(programs).toEqual(
      expect.arrayContaining([
        "preview.mjs",
        "author_check.mjs",
        "symbol_cases.mjs",
        "receiver_install.mjs",
        "strict/direct.mts",
        "strict/author/desk.mts",
        "strict/receiver/draw.mts",
      ]),
    );
    for (const file of programs) expect(outside(file, read(file)), file).toEqual([]);
  });

  it("the check sees a path inside the package, however it is imported", () => {
    const deep = "@chanmeng666/archlang/dist/index.js";
    for (const line of [
      `import { compile } from "${deep}";`,
      `import type { ElementDef } from "${deep}";`,
      `export { compile } from "${deep}";`,
      `const host = await import("${deep}");`,
      `const where = import.meta.resolve("${deep}");`,
    ])
      expect(outside("strict/author/desk.mts", line), line).toContain(deep);
    expect(outside("preview.mjs", "const host = await import(name);")).toHaveLength(1);
  });

  it("the install lines make a package.json first, so npm stays in the new folder", () => {
    const strict = read("strict/README.md");
    expect(strict).toContain("```sh\nnpm init -y\nnpm install ");
    expect(read("README.md")).toContain("In a new folder run `npm init -y` first");
  });
});

// CI's unit shards have no dist. In that case stage the package inputs and bundle just the
// public JS entry in scratch *before* asking npm what ships. Never patch the consumer's install.
async function packRoot(root: string) {
  if (existsSync("dist/index.js")) return resolve(".");
  const stage = join(root, "package");
  mkdirSync(stage);
  const { files } = JSON.parse(readFileSync("package.json", "utf8")) as { files: string[] };
  for (const file of ["package.json", ...files]) {
    if (file !== "dist" && !file.startsWith("!")) cpSync(file, join(stage, file), { recursive: true });
  }
  const { build } = await import("esbuild");
  await build({
    entryPoints: ["src/index.ts"],
    bundle: true,
    format: "esm",
    platform: "node",
    packages: "external",
    outfile: join(stage, "dist/index.js"),
  });
  return stage;
}

suite("the extension page programs in an empty project with only the offline package", () => {
  let root: string;
  let cwd: string;
  let readme: string;
  let offline: string;
  const page = readFileSync("docs-site/extend.md", "utf8");

  beforeAll(async () => {
    root = mkTmp();
    cwd = join(root, "author");
    const pkg = join(cwd, "node_modules", "@chanmeng666", "archlang");
    const from = await packRoot(root);
    const pack = spawnSync("npm", ["pack", "--offline", "--dry-run", "--ignore-scripts", "--json"], {
      cwd: from,
      shell: process.platform === "win32",
      encoding: "utf8",
      timeout: 30000,
    });
    expect(pack.status, pack.stderr).toBe(0);
    const packs = packedList<{ files: Array<{ path: string }> }>(pack.stdout);
    expect(packs).toHaveLength(1);
    const { files } = packs[0]!;
    for (const { path } of files) {
      mkdirSync(dirname(join(pkg, path)), { recursive: true });
      copyFileSync(join(from, path), join(pkg, path));
    }
    readme = readFileSync(join(pkg, "README.md"), "utf8");
    offline = readFileSync(join(pkg, "examples/write-an-extension.md"), "utf8");
  }, 45_000);
  afterAll(() => rmSync(root, { recursive: true, force: true }));

  it("points both readers to the extension start", () => {
    const address = "https://archlang.uk/extend#without-a-fork";
    expect(readme).toContain(address);
    expect(readFileSync("llms.txt", "utf8")).toContain(address);
    expect(readme).toContain("](examples/write-an-extension.md)");
  });

  function program(name: string) {
    const extract = (text: string) => {
      const marker = "Save as `" + name + "`";
      const block = text.split(marker)[1]?.split("```js\n")[1]?.split("```")[0];
      if (!block) throw new Error(`Missing program for ${name}`);
      return block;
    };
    const source = extract(offline);
    expect(source).toBe(extract(page));
    return source;
  }

  function execute(name: string, source = program(name)) {
    writeFileSync(join(cwd, name), source);
    return spawnSync(process.execPath, [name], { cwd, encoding: "utf8", timeout: 5000 });
  }

  it("runs the copied symbol cases against the offline host with machine-readable verdicts", () => {
    const script = "symbol_cases.mjs";
    for (const name of [script, "author_check.mjs", "installed_proof.mjs", "survey_marker.mjs"])
      copyFileSync(recipe(name), join(cwd, name));
    function run(args: string[], expected: number) {
      const result = spawnSync(process.execPath, [script, ...args], { cwd, encoding: "utf8", timeout: 10000 });
      expect(result.status, result.stderr || result.stdout).toBe(expected);
      return JSON.parse(result.stdout);
    }
    const pkg = join(cwd, "node_modules", "@chanmeng666", "archlang");
    expect(run([], 0)).toMatchObject({
      version: JSON.parse(readFileSync(join(pkg, "package.json"), "utf8")).version,
      resolved: realpathSync.native(join(pkg, "dist", "index.js")),
      ok: true,
      results: [
        { name: "survey", ok: true },
        { name: "width", ok: true },
      ],
    });
    const report = run(["--negative"], 1);
    expect(report.ok).toBe(false);
    expect(report.results.map((c: { name: string; ok: boolean }) => [c.name, c.ok])).toEqual([
      ["survey", true],
      ["width", true],
      ["undeclared", false],
      ["omitted", false],
      ["malformed", false],
    ]);
    const mixed = execute(
      "mixed.mjs",
      `
      import * as host from "@chanmeng666/archlang";
      import { marker, rectangle, runCases } from "./symbol_cases.mjs";
      const report = runCases(host, [marker, { ...marker, name: "broken", points: [42] }, rectangle]);
      console.log(JSON.stringify(report));
      process.exitCode = report.ok ? 0 : 1;
    `,
    );
    expect(mixed.status, mixed.stderr).toBe(1);
    expect(JSON.parse(mixed.stdout)).toMatchObject({
      ok: false,
      results: [
        { name: "survey", ok: true },
        { name: "broken", ok: false },
        { name: "width", ok: true },
      ],
    });
    expect(report.results[3].rows).toContainEqual(
      expect.objectContaining({
        check: "reads",
        declared: true,
        actual: [],
        expected: ["P"],
        status: "failed",
      }),
    );
  }, 30000);

  it("checks the window against both minimum widths", () => {
    const source = program("window.mjs");
    expect(source).not.toContain("statement");
    const result = execute("window.mjs", source);
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe("light 1200 mm\n1000 pass\n1400 reject\n");
  }, 10_000);

  it("stops on a missing window or a source error before giving any verdict", () => {
    const source = program("window.mjs");
    const unknown = execute("unknown.mjs", source.replace("id=light", "id=other"));
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toBe("unknown\n");
    expect(unknown.stdout).toBe("");
    const bad = execute("broken.mjs", source.replace("window id=light", "typo id=light"));
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("E_PARSE");
    expect(bad.stdout).toBe("");
  }, 15_000);

  it("widens the desk, omits its definition and then removes the desk", () => {
    const result = execute("desk.mjs");
    expect(result.status, result.stderr).toBe(0);
    expect(result.stdout).toBe("desk.svg\nwider.svg\nE_PARSE\nplain.svg\n");
    const svg = (file: string) => readFileSync(join(cwd, file), "utf8");
    expect(svg("desk.svg")).toContain('<polygon points="600,800 2000,800 2000,1500 600,1500"');
    expect(svg("wider.svg")).toContain('<polygon points="600,800 2200,800 2200,1500 600,1500"');
    expect(svg("plain.svg")).not.toContain("#1565c0");
    expect(svg("plain.svg")).toContain("<svg");
    expect(svg("plain.svg")).toContain('<polygon points="0,0 4000,0 4000,3000 0,3000"');
    expect(svg("plain.svg")).not.toContain('<polygon points="600,800 ');
  }, 10_000);

  it("reports the plugin error after the edit in the instructions", () => {
    const invalid = program("desk.mjs").replace("wide 1400", "wide 0");
    const bad = execute("invalid.mjs", invalid);
    expect(bad.status).toBe(1);
    expect(bad.stderr).toContain("DESKPAD_SIZE");
  }, 10_000);
});

suite("installed_proof.mjs", () => {
  it("keeps the edit acceptance checks together on the published page", () => {
    const page = readFileSync("docs-site/extend.md", "utf8");
    const steps = page.split("### Can I accept an edit to a plugin plan?")[1]?.split("\n### ")[0];
    const text = steps?.split("For an edit on the lowest storey")[1]?.replace(/\s+/g, " ");
    expect(text).toContain("Pass `{ plugins }` to `resolvePlan()` for each source");
    expect(text).toContain("vertices against the intended edit");
    expect(text).toContain('Call `impact(before, after, { plugins, lock: ["mine"] })` once');
    expect(text).toContain("require no error in `diagnostics.broke`");
    expect(text).toContain("Run `compile(after, { plugins })` and require no errors there too");
    expect(text).toContain("Read `keeps.broke`");
    expect(text).toContain("require `lock.checked`, `mine` in `lock.locked` and `lock.ok`");
    expect(text).toContain("Keep any decision that needs dependency evidence pending while `unknown` lists the desk");
    expect(text).toContain("It cannot establish that the desk stayed");
    expect(text).toContain("`planToJson(source, { plugins }).dropped` for an `extension` row naming `mine`");
  });

  it("still has to compile the edit when both drafts resolve and neither introduces a new error", () => {
    const after = workshopPlan.replace("wide 1400", "wide 1600");
    expect(after).not.toBe(workshopPlan);
    // The estimate also includes the four vertices, putting each draft over the drawing budget.
    const plugins = [registerElement({ ...deskpad, drawCost: () => MAX_DRAW_UNITS })];
    const report = impact(workshopPlan, after, { plugins });
    expect(report.ok).toBe(true);
    expect(report.diagnostics.broke).toEqual([]);
    expect(compile(after, { plugins }).diagnostics.map((d) => d.code)).toEqual(["E_DRAWING_LIMIT"]);
    expect(compile(after, { plugins: [registerElement(deskpad)] }).errors).toEqual([]);
  });

  it("resolves and loads only the same package root", () => {
    const source = read("installed_proof.mjs");
    expect([...source.matchAll(/\bimport(?:\.meta\.resolve)?\(([^)]+)\)/g)].map((m) => m[1])).toEqual([
      '"@chanmeng666/archlang"',
      '"@chanmeng666/archlang"',
    ]);
    for (const m of source.matchAll(/^import[^"]*"([^"]+)"/gm)) expect(m[1]).toMatch(/^node:/);
  });

  it("checks the four edits against independent vertices and a lock on mine", async () => {
    const checks = inspect(await loadHost());
    expect(exitCode(checks)).toBe(0);
    expect(checks.error.actual).toMatchObject([{ code: "DESKPAD_SIZE", message: expect.stringContaining('"mine"') }]);
    expect(checks.missingDefinition.actual).toEqual([["E_PARSE", "deskpad"]]);
    expect(checks.depends.actual).toMatchObject([{ id: "mine", kind: "deskpad", reason: "reads-undeclared" }]);
    expect(checks.projection.actual).toEqual({
      sameDocument: true,
      dropped: [{ clause: "extension", text: "deskpad", count: 1, ids: ["mine"] }],
    });
    // x = 600 + 1400 (or 1600), y = 800 + 700. The other edit changes only the window.
    const original = [
      [
        [600, 800],
        [2000, 800],
        [2000, 1500],
        [600, 1500],
      ],
    ];
    const wide = [
      [
        [600, 800],
        [2200, 800],
        [2200, 1500],
        [600, 1500],
      ],
    ];
    for (const [edit, geometry, changed, violation, side] of [
      ["none", original, [], null, "after"],
      ["wider", wide, [["mine", "deskpad", "changed"]], "changed", "after"],
      ["window", original, [["light", "window", "resized"]], null, "after"],
      ["removed", [], [["mine", "deskpad", "removed"]], "vanished", "before"],
    ] as const) {
      expect(checks[`${edit}.geometry`].actual).toEqual(geometry);
      expect(checks[`${edit}.diff`].actual.summary).toEqual(
        edit === "window" ? ["window light width 1200 mm → 1400 mm"] : [],
      );
      expect(checks[`${edit}.impact`].actual).toEqual({ ok: true, changed });
      expect(checks[`${edit}.unknown`].actual).toMatchObject([
        { id: "mine", kind: "deskpad", reason: "reads-undeclared", side },
      ]);
      expect(checks[`${edit}.lock`].actual).toMatchObject({
        checked: true,
        locked: ["mine"],
        ok: violation === null,
        refused: [],
        violations: violation
          ? [{ id: "mine", kind: "deskpad", code: "E_LOCKED_ELEMENT_CHANGED", change: violation }]
          : [],
      });
    }
  }, 15000);

  it("keeps a throwing host separate from an omitted result and continues after the throw", async () => {
    const throwing = () => {
      throw new TypeError("handler is not a function");
    };
    const checks = inspect({ ...(await loadHost()), describe: throwing, impact: throwing });
    expect(exitCode(checks)).toBe(1);
    expect(checks.depends.status).toBe("failed");
    for (const edit of ["none", "wider", "window", "removed"]) {
      for (const part of ["impact", "unknown", "lock"]) {
        expect(checks[`${edit}.${part}`]).toEqual({ status: "failed", error: "TypeError: handler is not a function" });
      }
    }
    expect(checks["removed.geometry"].status).toBe("proved");
  }, 15000);

  it("rejects even one silent loss when everything else works", async () => {
    const host = await loadHost();
    const checks = inspect({
      ...host,
      planToJson(...args: unknown[]) {
        const result = host.planToJson(...args);
        return { json: result.json, diagnostics: result.diagnostics };
      },
    });
    expect(checks.projection).toEqual({ status: "not proved", actual: { sameDocument: true, dropped: null } });
    expect(exitCode(checks)).toBe(1);
    const omitted = inspect({
      ...host,
      resolvePlan: () => ({ ir: { elements: [] }, diagnostics: [] }),
      describe: () => ({ ok: true, depends: { unknown: [] } }),
      impact: () => ({
        ok: true,
        changed: [],
        lock: { checked: true, locked: ["mine"], ok: true, violations: [], refused: [] },
      }),
    });
    for (const key of [
      "depends",
      "none.geometry",
      "removed.geometry",
      "none.unknown",
      "none.lock",
      "wider.impact",
      "removed.impact",
      "wider.lock",
      "removed.lock",
    ]) {
      expect(omitted[key].status, key).toBe("not proved");
    }
    expect(exitCode(omitted)).toBe(1);
  }, 15000);

  it("refuses a package found above the author's directory before loading it", async () => {
    await withTmpDir((root) => {
      const cwd = join(root, "author");
      const pkg = join(root, "node_modules", "@chanmeng666", "archlang");
      mkdirSync(cwd);
      mkdirSync(pkg, { recursive: true });
      writeFileSync(join(pkg, "package.json"), JSON.stringify({ exports: "./index.mjs" }));
      writeFileSync(join(pkg, "index.mjs"), 'throw new Error("must not be loaded")');
      copyFileSync(recipe("installed_proof.mjs"), join(cwd, "installed_proof.mjs"));
      const run = spawnSync(process.execPath, ["installed_proof.mjs"], { cwd, encoding: "utf8" });
      expect(run.status, run.stderr).toBe(1);
      expect(JSON.parse(run.stdout)).toEqual({
        status: "not proved",
        resolved: join(pkg, "index.mjs"),
        expected: join(cwd, "node_modules", "@chanmeng666", "archlang"),
      });
    });
  }, 15000);

  it("keeps where the package was found in its JSON when reading it fails", async () => {
    await withTmpDir((root) => {
      const pkg = join(root, "node_modules", "@chanmeng666", "archlang");
      const script = join(root, "installed_proof.mjs");
      copyFileSync(recipe("installed_proof.mjs"), script);
      const run = () => {
        const r = spawnSync(process.execPath, [script], { cwd: root, encoding: "utf8", timeout: 5000 });
        expect(r.status, r.stderr).toBe(1);
        return JSON.parse(r.stdout);
      };
      // Nothing installed: there is no place to name.
      expect(run()).toMatchObject({ resolved: null, status: "failed", error: expect.stringContaining("archlang") });
      // Installed, but its entry file is missing.
      mkdirSync(pkg, { recursive: true });
      writeFileSync(join(pkg, "package.json"), JSON.stringify({ exports: "./index.mjs" }));
      expect(run()).toMatchObject({
        resolved: join(pkg, "index.mjs"),
        status: "failed",
        error: expect.stringContaining("ENOENT"),
      });
    });
  }, 15000);

  it("loads a package linked to the project's own store, and no link that leaves the project", async () => {
    await withTmpDir((root) => {
      const run = (name: string, store: string[]) => {
        const cwd = join(root, name);
        const pkg = join(root, ...store);
        const scope = join(cwd, "node_modules", "@chanmeng666");
        mkdirSync(scope, { recursive: true });
        mkdirSync(pkg, { recursive: true });
        writeFileSync(join(pkg, "package.json"), JSON.stringify({ version: "9.8.7", exports: "./index.mjs" }));
        writeFileSync(join(pkg, "index.mjs"), 'throw new Error("loaded")');
        symlinkSync(pkg, join(scope, "archlang"), "junction");
        copyFileSync(recipe("installed_proof.mjs"), join(cwd, "installed_proof.mjs"));
        const r = spawnSync(process.execPath, ["installed_proof.mjs"], { cwd, encoding: "utf8" });
        expect(r.status, r.stderr).toBe(1);
        return JSON.parse(r.stdout);
      };
      // The stand-in throws when it is loaded, so "loaded" shows that its place was accepted.
      expect(run("pnpm", ["pnpm", "node_modules", ".pnpm", "archlang"])).toMatchObject({
        status: "failed",
        version: "9.8.7",
        error: "Error: loaded",
      });
      expect(run("linked", ["elsewhere", "archlang"])).toMatchObject({ status: "not proved" });
    });
  }, 15000);

  it("refuses a junction for node_modules even when the main script path keeps its own junction", async () => {
    await withTmpDir((root) => {
      const cwd = join(root, "author");
      const alias = join(root, "alias");
      const outside = join(root, "outside");
      const pkg = join(outside, "@chanmeng666", "archlang");
      mkdirSync(cwd);
      mkdirSync(pkg, { recursive: true });
      writeFileSync(join(pkg, "package.json"), JSON.stringify({ exports: "./index.mjs" }));
      writeFileSync(join(pkg, "index.mjs"), 'throw new Error("must not be loaded")');
      symlinkSync(outside, join(cwd, "node_modules"), "junction");
      symlinkSync(cwd, alias, "junction");
      copyFileSync(recipe("installed_proof.mjs"), join(cwd, "installed_proof.mjs"));
      for (const args of [["--preserve-symlinks-main", join(alias, "installed_proof.mjs")], ["installed_proof.mjs"]]) {
        const r = spawnSync(process.execPath, args, { cwd, encoding: "utf8", timeout: 5000 });
        expect(r.status, r.stderr).toBe(1);
        expect(JSON.parse(r.stdout)).toEqual({
          status: "not proved",
          resolved: join(pkg, "index.mjs"),
          expected: join(cwd, "node_modules", "@chanmeng666", "archlang"),
        });
      }
    });
  }, 15000);

  it("does not accept a host that reports another object in place of mine", async () => {
    const host = await loadHost();
    const rename = (v: unknown) => JSON.parse(JSON.stringify(v).replaceAll('"mine"', '"other"'));
    const checks = inspect({
      ...host,
      describe: (...args: unknown[]) => rename(host.describe(...args)),
      impact: (...args: unknown[]) => rename(host.impact(...args)),
    });
    for (const key of ["depends", "none.unknown", "none.lock", "wider.impact", "wider.lock", "removed.impact"]) {
      expect(checks[key].status, key).toBe("not proved");
    }
    expect(exitCode(checks)).toBe(1);
  }, 15000);
});
