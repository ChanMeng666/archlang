/**
 * `archlang3d` (card A4), light half: the manifest (plan §7.4) is the CLI. Every listed command
 * dispatches, every listed flag parses and no other does, `view`'s hand parser names every flag the
 * manifest lists for it, examples start with `archlang3d <verb>`, and usage errors exit 3. Commands
 * that build, validate or launch a browser are exercised in `e2e/glb.e2e.ts` (`npm run check:3d`);
 * `section` and `elevation` need neither and are run here.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { sha256 } from "../../../test/helpers/digest.js";
import { parseFlags } from "../src/cli/commands.js";
import { buildManifest, COMMANDS } from "../src/cli/manifest.js";
import { main, VIEW_USAGE } from "../src/cli/run.js";
import { readGlbNodes } from "../src/glb/write.js";
import { WebIO } from "@gltf-transform/core";

async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = "";
  let err = "";
  const o = vi.spyOn(process.stdout, "write").mockImplementation((s) => {
    out += String(s);
    return true;
  });
  const e = vi.spyOn(process.stderr, "write").mockImplementation((s) => {
    err += String(s);
    return true;
  });
  try {
    return { code: await main(argv), out, err };
  } finally {
    o.mockRestore();
    e.mockRestore();
  }
}

/** The help's exit codes say what the manifest's do, `build --strict`'s exit 2 on a warning among them. */
function expectExitCodes(help: string): void {
  const line = /^exit codes: (.+)$/m.exec(help)?.[1];
  const codes = Object.fromEntries((line ?? "").split(" · ").map((s) => [s[0], s.slice(2)]));
  expect(codes).toEqual(buildManifest().exitCodes);
  expect(codes["2"]).toContain("--strict");
}

describe("archlang3d build --json", () => {
  it("counts the ground surfaces and the fences of each storey (card RM8.3b)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "a3d-counts-"));
    try {
      const file = join(dir, "yard.arch");
      writeFileSync(
        file,
        `plan "Yard" { units mm
          wall id=w exterior thickness 200 { (0,0) (4000,0) (4000,3000) (0,3000) close }
          room id=r at (0,0) size 4000x3000
          outdoor id=l lawn at (5000,0) size 3000x3000
          outdoor id=p paving at (5000,4000) size 3000x1000
          fence id=f picket { (5000,0) (8000,0) }
          site { terrain {
            tri (-1000,-1000,-300) (9000,-1000,-300) (9000,6000,-400)
            tri (-1000,-1000,-300) (9000,6000,-400) (-1000,6000,-400) } } }`,
      );
      const r = await cli(["build", file, "--json", "-f", "scene3d", "-o", join(dir, "yard.json")]);
      expect(r.code, r.err).toBe(0);
      expect(JSON.parse(r.out).scene.levels.map((l: { counts: object }) => l.counts)).toEqual([
        // The bare ground of the terrain is no surface the plan writes.
        { wall: 1, floor: 1, door: 0, window: 0, furniture: 0, column: 0, stair: 0, outdoor: 2, fence: 1 },
      ]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("archlang3d manifest", () => {
  it("has the core manifest's shape plus a d3 block", async () => {
    const r = await cli(["manifest", "--json"]);
    expect(r.code).toBe(0);
    const m = JSON.parse(r.out);
    expect(m).toEqual(JSON.parse(JSON.stringify(buildManifest())));
    expect(Object.keys(m)).toEqual([
      "name",
      "invoke",
      "version",
      "description",
      "exitCodes",
      "globalFlags",
      "commands",
      "d3",
    ]);
    expect(Object.keys(m.exitCodes)).toEqual(["0", "1", "2", "3"]);
    expect(m.commands.map((c: { name: string }) => c.name)).toEqual([
      "build",
      "check",
      "view",
      "section",
      "elevation",
      "roof-plan",
      "manifest",
      "schema",
      "doctor",
    ]);
  });

  it("every example starts with `archlang3d <its command>`", () => {
    for (const c of COMMANDS) {
      expect(c.examples.length, c.name).toBeGreaterThan(0);
      for (const ex of c.examples)
        expect(ex.cmd.startsWith(`archlang3d ${c.name} `) || ex.cmd === `archlang3d ${c.name}`).toBe(true);
    }
  });

  it("every listed flag parses for its command, and an unlisted one is a usage error", () => {
    for (const c of COMMANDS.filter((x) => x.name !== "view")) {
      for (const f of c.flags) {
        for (const spelling of [f.flag, ...(f.alias ? [f.alias] : [])]) {
          const p = parseFlags(c.name, [spelling, ...(f.arg ? ["v"] : [])]);
          expect(p.flags.get(f.flag), `${c.name} ${spelling}`).toBe(f.arg ? "v" : true);
        }
      }
      expect(() => parseFlags(c.name, ["--no-such-flag"])).toThrow(/unknown flag/);
    }
  });

  it("view's hand parser covers exactly the flags the manifest lists for it", () => {
    const view = COMMANDS.find((c) => c.name === "view");
    const listed = (view?.flags ?? []).map((f) => f.alias ?? f.flag).sort();
    const usage = [...VIEW_USAGE.matchAll(/(?<![\w-])(--?[a-z][\w-]*)/g)].map((m) => m[1] as string);
    expect([...new Set(usage)].sort()).toEqual(listed);
  });

  it("view takes --roof (card RM9.77)", async () => {
    // The parser reads it: the call fails on the missing -o, not on an unknown flag.
    const r = await cli(["view", "a.arch", "--replay", "--roof"]);
    expect(r.code).toBe(3);
    expect(r.err).toContain("-o <out.html> is required");
  });

  it("build and view advertise the same storey argument and reject malformed ordinals before reading", async () => {
    for (const cmd of ["build", "view"]) {
      const flag = COMMANDS.find((c) => c.name === cmd)?.flags.find((f) => f.flag === "--storey");
      expect(flag?.arg).toBe("<n|all>");
      expect(flag?.description).toContain("levels with visible nodes");
      expect(flag?.description).toContain("hidden roof");
      for (const value of [[], ["0"], ["-1"], ["1.5"], ["01"], ["alll"], ["9007199254740993"], ["9".repeat(400)]]) {
        const rest = cmd === "view" ? ["--replay", "-o", "never.html"] : [];
        const r = await cli([cmd, "missing.arch", ...rest, "--storey", ...value]);
        expect(r.code, value[0]).toBe(3);
        expect(r.err).toMatch(value.length ? "--storey takes a storey number" : /--storey takes|needs a value/);
      }
    }
    const scene = await cli(["build", "missing.arch", "-f", "scene3d", "--storey", "1"]);
    expect(scene.code).toBe(3);
    expect(scene.err).toContain("use -f glb");
  });

  it("build's --out states every default name, one storey's included", async () => {
    const out = COMMANDS.find((c) => c.name === "build")?.flags.find((f) => f.flag === "--out");
    expect(out?.description).toContain(
      "default: the input path with .glb, .storey-<n>.glb under --storey <n>, or .scene3d.json",
    );
  });

  it("bad usage exits 3: no command, an unknown one, a missing value, a second input", async () => {
    for (const argv of [
      [],
      ["nope"],
      ["build"],
      ["build", "a.arch", "b.arch"],
      ["build", "a.arch", "-o"],
      ["schema", "ifc"],
    ]) {
      const r = await cli(argv);
      expect(r.code, argv.join(" ")).toBe(3);
      expect(r.err).toMatch(/usage: archlang3d/);
    }
    // A Scene3D carries no pose (card A7, red-team round 1).
    const sc = await cli(["build", "a.arch", "-f", "scene3d", "--doors", "plan"]);
    expect(sc.code).toBe(3);
    expect(sc.err).toMatch(/a Scene3D carries no pose/);
    const r = await cli(["build", "a.arch", "-o", "-", "--json"]);
    expect(r.code).toBe(3);
    expect(r.err).toMatch(/both write stdout/);
  });

  it("--version (and -V) prints the package version alone, as the core CLI does (RM9.60)", async () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    for (const flag of ["--version", "-V"]) {
      const r = await cli([flag]);
      expect(r.code, flag).toBe(0);
      expect(r.out).toBe(`${pkg.version}\n`);
      expect(r.err).toBe("");
    }
    expect(buildManifest().version).toBe(pkg.version);
  });

  it("--help (and -h) prints the usage on stdout and exits 0, naming every command and flag (RM9.1042)", async () => {
    const r = await cli(["--help"]);
    expect([r.code, r.err]).toEqual([0, ""]);
    expect(await cli(["-h"])).toEqual(r);
    expect(r.out).toContain("usage: archlang3d <command> [input] [flags]\n");
    expect(r.out).toContain("npx archlang-3d <command>");
    expectExitCodes(r.out);
    const blocks = r.out
      .slice(r.out.indexOf("commands:"), r.out.indexOf("\nexamples:"))
      .split(/\n {2}(?=\S)/)
      .slice(1);
    expect(blocks.map((b) => b.split(/\s/)[0])).toEqual(COMMANDS.map((c) => c.name));
    for (const [i, c] of COMMANDS.entries()) {
      const words = blocks[i]!.split(/[\s,]+/);
      for (const f of c.flags) for (const w of [f.flag, f.alias]) if (w) expect(words, c.name).toContain(w);
    }
  });

  it("<command> --help (and -h) prints that command's flags and exits 0, before anything is read", async () => {
    for (const c of COMMANDS) {
      const r = await cli([c.name, "--help"]);
      expect([r.code, r.err], c.name).toEqual([0, ""]);
      expect(await cli([c.name, "no-such-plan.arch", "-o", "-h"])).toEqual(r);
      const flags = r.out.slice(r.out.indexOf("\nflags:"), r.out.indexOf("\noutput:"));
      expect(flags.match(/^ {2}-.*$/gm)?.map((l) => l.trim().split(/[\s,]/)[0])).toEqual(c.flags.map((f) => f.flag));
      for (const f of c.flags) expect(flags).toContain(`\n      ${f.description}\n`);
      expect(r.out).toContain(`usage: archlang3d ${c.name}`);
      expect(r.out).toContain(`npx archlang-3d ${c.name}`);
      expectExitCodes(r.out);
    }
    expect((await cli(["nope", "--help"])).code).toBe(3);
  });

  it("schema prints Scene3D's JSON Schema", async () => {
    const r = await cli(["schema", "scene3d"]);
    expect(r.code).toBe(0);
    const file = readFileSync(new URL("../src/scene3d/scene3d.schema.json", import.meta.url), "utf8");
    expect(JSON.parse(r.out)).toEqual(JSON.parse(file));
  });
});

describe("archlang3d section and elevation (card DS13)", () => {
  const PLAN = `plan "Room" {
  units mm
  MARKS
  wall id=w exterior thickness 200 { (0,0) (6000,0) (6000,4000) (0,4000) close }
  room id=r at (0,0) size 6000x4000 label "R"
}
`;
  const MARK = "section A (-1000,2000)->(7000,2000) look north";
  async function inDir(marks: string, run: (plan: string, dir: string) => Promise<void>): Promise<void> {
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-draw-"));
    try {
      const plan = join(dir, "plan.arch");
      writeFileSync(plan, PLAN.replace("MARKS", marks));
      await run(plan, dir);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("write one SVG beside the plan, and report it under --json", async () => {
    await inDir(MARK, async (plan, dir) => {
      for (const [argv, file, view] of [
        [["section", plan], "plan.section-A.svg", { kind: "section", mark: "A", look: "up" }],
        [
          ["elevation", plan, "--side", "south"],
          "plan.elevation-south.svg",
          { kind: "elevation", side: "south", look: "up" },
        ],
      ] as const) {
        const r = await cli([...argv, "--json"]);
        expect(r.code, r.err).toBe(0);
        const svg = readFileSync(join(dir, file), "utf8");
        const report = JSON.parse(r.out);
        expect(report.ok).toBe(true);
        expect(report.view).toEqual(view);
        expect(report.outputs).toEqual([
          {
            path: expect.stringContaining(file),
            format: "svg",
            bytes: Buffer.byteLength(svg),
            sha256: sha256(svg),
          },
        ]);
        expect(report.assumptions.length).toBeGreaterThan(0);
        // What the sheet says is missing or assumed is on stderr too.
        expect(report.notes.length).toBeGreaterThan(0);
        for (const n of report.notes) expect(r.err).toContain(n.en);
        const piped = await cli([...argv, "-o", "-"]);
        expect(piped.code).toBe(0);
        expect(piped.out).toBe(svg);
      }
    });
  });

  it("no mark is exit 2, with a line to paste; a wrong side or two outputs on stdout is exit 3", async () => {
    await inDir("", async (plan) => {
      const r = await cli(["section", plan, "--json"]);
      expect(r.code).toBe(2);
      expect(JSON.parse(r.out).refusal.code).toBe("E3D_NO_SECTION");
      expect(r.err).toContain("section A (-1100,2000)->(7100,2000) look north");
      for (const argv of [
        ["elevation", plan],
        ["elevation", plan, "--side", "front"],
        ["elevation", plan, "--side", "south", "-o", "-", "--json"],
        ["section", "-"],
      ])
        expect((await cli(argv)).code, argv.join(" ")).toBe(3);
      expect((await cli(["section", `${plan}.missing`])).code).toBe(1);
    });
  });

  it("a storey's name reaches stderr without its control characters", async () => {
    const storey = (n: number, name: string, wide: number, roof: string): string => `level ${n} "${name}" height 2600 {
      wall id=w${n} exterior thickness 200 { (0,0) (${wide},0) (${wide},4000) (0,4000) close }
      room id=r${n} at (0,0) size ${wide}x4000 label "R"
      ${roof}
    }`;
    // The sheet names the storey a part of which has no roof written over it.
    const low = storey(0, "Lo\u001b[31mw", 9000, "");
    const loft = storey(1, "Loft", 6000, "roof overhang 500 wall w1 ridge x pitch 45 eaves 100");
    const dir = mkdtempSync(join(tmpdir(), "archlang3d-draw-"));
    try {
      const plan = join(dir, "loft.arch");
      writeFileSync(plan, `plan "L" {\n  units mm\n  ${low}\n  ${loft}\n}\n`);
      const r = await cli(["elevation", plan, "--side", "south"]);
      expect(r.code, r.err).toBe(0);
      expect(r.err).toContain("[31mw");
      expect(r.err).not.toContain("\u001b");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("every refusal's code is in the manifest", () => {
    const codes = buildManifest().d3.diagnosticCodes;
    for (const c of [
      "E3D_NO_SECTION",
      "E3D_SECTION_CHOICE",
      "E3D_SIDE_NOT_SQUARE",
      "E3D_VIEW_TOO_LARGE",
      "E3D_VIEW_EMPTY",
    ])
      expect(codes).toContain(c);
  });
});

describe("archlang3d build GLB boundaries (RM9.644)", () => {
  async function build(source: string, code = 0) {
    const dir = mkdtempSync(join(tmpdir(), "a3d-boundary-"));
    try {
      const file = join(dir, "test.arch");
      const output = join(dir, "test.glb");
      writeFileSync(file, `plan "层" { ${source} }`);
      const r = await cli(["build", file, "--strict", "--json", "-o", output]);
      expect(r.code, r.err).toBe(code);
      const report = JSON.parse(r.out);
      expect(report).toMatchObject(code ? { ok: false, code: "E3D_STRICT" } : { ok: true, verify: { failed: 0 } });
      if (!code) {
        const facts = report.verify.results.find((check: { id: string }) => check.id === "V-GLTF-02").facts;
        expect(facts).not.toHaveProperty("float32LostFaces");
        expect(r.err).not.toContain("W3D_GLB_PRECISION");
      }
      if (code) {
        expect(r.err).toContain("E3D_STRICT W3D_FLOOR_OVERLAP");
        expect(() => readFileSync(output)).toThrow(/ENOENT/);
        return;
      }
      return new Uint8Array(readFileSync(output));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it("exports the rotated 10 × 8 m house 1 km away after the first local origin fails", async () => {
    // 53.9477°, with whole-mm authored coordinates.
    const bytes = await build(`
    wall id=w exterior thickness 200 { (800000,600000) (805885,608085) (799417,612793) (793532,604708) close }
    wall id=h partition thickness 100 { (796766,602354) (802651,610439) }
    wall id=v partition thickness 100 { (802943,604042) (799709,606396) }
    window on w at 2011 width 1000
    window on w at 14000 width 1200
    window on w at 22500 width 1000`);
    const { nodes } = await readGlbNodes(bytes!);
    expect(nodes.filter((n) => n.extras.kind === "wall").map((n) => n.name)).toEqual(["wall:h", "wall:v", "wall:w"]);
    expect(nodes.filter((n) => n.extras.kind === "window")).toHaveLength(6);
    for (const n of nodes) expect(n.extras).not.toHaveProperty("float32LostFaces");
  });

  it.each([false, true])("warns once about lost faces and refuses only under --strict (JSON %s)", async (json) => {
    const dir = mkdtempSync(join(tmpdir(), "a3d-precision-"));
    try {
      const file = join(dir, "long.arch");
      const output = join(dir, "long.glb");
      writeFileSync(
        file,
        `plan "Long" {
        wall id=w exterior thickness 200 { (-33000000,0) (33000000,0) }
        window on w at 501 width 1000
        window on w at 65999499 width 1000
      }`,
      );
      const args = ["build", file, "-o", output, ...(json ? ["--json"] : [])];
      const code = "W3D_GLB_PRECISION";
      expect(buildManifest().d3.diagnosticCodes).toContain(code);
      for (const strict of [true, false]) {
        const r = await cli(strict ? [...args, "--strict"] : args);
        expect(r.code, r.err).toBe(strict ? 2 : 0);
        expect(r.err.split(code)).toHaveLength(2);
        expect(r.err).toContain("flattened or reversed 12 faces");
        if (json) {
          const report = JSON.parse(r.out);
          expect(report.ok).toBe(!strict);
          expect(report.diagnostics).toEqual([
            { code, severity: "warning", message: expect.stringContaining("12 faces") },
          ]);
          expect(report.verify.results).toContainEqual(
            expect.objectContaining({ id: "V-GLTF-02", facts: expect.objectContaining({ float32LostFaces: 12 }) }),
          );
          if (strict) expect(report.code).toBe("E3D_STRICT");
          else expect(report.verify.warnings).toBe(1);
        } else expect(r.out).toBe("");
        if (strict) {
          expect(r.err).toContain("E3D_STRICT W3D_GLB_PRECISION");
          expect(() => readFileSync(output)).toThrow(/ENOENT/);
        } else {
          const { nodes } = await readGlbNodes(new Uint8Array(readFileSync(output)));
          expect(nodes.filter((n) => n.extras.float32LostFaces).map((n) => [n.key, n.extras.float32LostFaces])).toEqual(
            [["L1/wall:w", 12]],
          );
        }
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("exports decimal level groups and matching node keys including above 10²⁰", async () => {
    for (const level of ["100000000000000000000", "1000000000000000000000", "-1000000000000000000000"]) {
      const bytes = await build(`level ${level} { wall exterior thickness 150 { (0,0) (4000,0) } }`);
      const { levels, nodes } = await readGlbNodes(bytes!);
      expect(levels).toEqual([`level:L${level}`]);
      const keys = ["roof:roof", "slab:slab", "wall:exterior_1"].map((k) => `L${level}/${k}`);
      expect(nodes.map((n) => n.key)).toEqual(keys);
      expect(nodes.map((n) => n.extras.key)).toEqual(keys);
    }
  });

  it("refuses only the intersection above 100 mm² in strict mode", async () => {
    for (const [x, code] of [
      [1990.001, 0],
      [1990, 0],
      [1989.999, 2],
    ] as const) {
      const bytes = await build(
        `wall exterior thickness 100 { (0,0) (4000,0) }
        room id=a at (0,0) size 2000x2550
        room id=b at (${x},2540) size 3000x2000`,
        code,
      );
      if (!code) {
        const doc = await new WebIO().readBinary(bytes!);
        const floor = doc
          .getRoot()
          .listNodes()
          .find((n) => n.getName() === "floor:b")!;
        const p = floor.getMesh()!.listPrimitives()[0]!.getAttribute("POSITION")!;
        expect(p.getMin([])[1]! + floor.getTranslation()[1]).toBe(0);
        expect(p.getMax([])[1]! + floor.getTranslation()[1]).toBeCloseTo(0.005, 8);
      }
    }
  });

  it("exports a local position stream for the thin cap and distant jamb", async () => {
    for (const [source, name] of [
      [
        "wall exterior thickness 100 { (0,0) (4000,0) }\nroom polygon (5999,8002) (0,12000) (0,8000) (3000,8001)",
        "floor:room_1",
      ],
      ["wall id=w exterior thickness 100 { (33000000,0) (33004000,0) }\nwindow on w at 501 width 1000", "wall:w"],
    ] as const) {
      const doc = await new WebIO().readBinary((await build(source))!);
      const node = doc
        .getRoot()
        .listNodes()
        .find((n) => n.getName() === name)!;
      const pos = node.getMesh()!.listPrimitives()[0]!.getAttribute("POSITION")!;
      expect(node.getTranslation()).not.toEqual([0, 0, 0]);
      const axis = name === "wall:w" ? 0 : 2;
      const values = Array.from({ length: pos.getCount() }, (_, i) =>
        Math.round((pos.getElement(i, [])[axis]! + node.getTranslation()[axis]) * 1000),
      );
      expect([...new Set(values)].sort((a, b) => a - b)).toEqual(
        axis === 0 ? [33000000, 33000001, 33001001, 33004000] : [8000, 8001, 8002, 12000],
      );
    }
  });
});
