/**
 * `archlang3d manifest --json` (archlang-3d plan §7.4): the CLI as data, the same shape as the core's
 * `archlang manifest --json` (`name, invoke, version, description, exitCodes, globalFlags,
 * commands[{name, summary, flags, input, output, examples}]`) plus a `d3` block. This table is the
 * ONE source of the new commands' flags: `commands.ts` parses each command's argv from it, and
 * `test/cli.test.ts` holds `view`'s hand parser and every example to it.
 */
import { ARCHLANG_3D_VERSION } from "../scene3d/build.js";
import type { CheckId } from "../check/verify.js";
import { SIDES } from "../section/draw.js";

export interface Flag {
  flag: string;
  alias?: string;
  /** Placeholder for a flag that takes a value, else omitted. */
  arg?: string;
  description: string;
}

export interface Command {
  name: string;
  summary: string;
  flags: Flag[];
  input: string;
  output: string;
  /** `cmd` starts with `archlang3d ` and its verb is the command's name (a test holds both). */
  examples: Array<{ cmd: string; note: string }>;
}

const JSON_FLAG: Flag = { flag: "--json", description: "structured result on stdout, messages on stderr" };
const STOREY: Flag = {
  flag: "--storey",
  arg: "<n|all>",
  description:
    "one storey (number levels with visible nodes from 1, lowest first) or all combined (default). A level with just a hidden roof gets no number, even with --roof in view",
};
const CURVE_TOL: Flag = {
  flag: "--curve-tol",
  arg: "<mm>",
  description: "largest sagitta of an arc's chords, in mm (default 2)",
};
/** Shared by every command that builds the model, so a GLB, its check and its replay agree. */
const DOORS: Flag = {
  flag: "--doors",
  arg: "<closed|plan>",
  description:
    "closed (default): every leaf across its doorway; plan: each leaf as the plan draws it, swung or slid to its open (bifold and garage doors, and a glazed_sliding door with slide both, stay closed)",
};

const SVG_OUT: Flag = {
  flag: "--out",
  alias: "-o",
  arg: "<file|->",
  description:
    "output file, or '-' for stdout (default: the input path with .section-<mark>.svg, -2 after a mark that differs from an earlier one only in case, or .elevation-<side>.svg, the compass side where the plan has one)",
};
const SVG_OUTPUT =
  "an .svg file, or stdout with -o -; what the sheet leaves out is written on it, on stderr and in --json's notes and assumptions";

export const COMMANDS: readonly Command[] = [
  {
    name: "build",
    summary: "a plan to a GLB (or its Scene3D), checked before it is written",
    flags: [
      {
        flag: "--out",
        alias: "-o",
        arg: "<file|->",
        description:
          "output file, or '-' for stdout (default: the input path with .glb, .storey-<n>.glb under --storey <n>, or .scene3d.json)",
      },
      { flag: "--format", alias: "-f", arg: "<glb|scene3d>", description: "output format (default glb)" },
      { ...STOREY, description: `GLB only: ${STOREY.description}` },
      CURVE_TOL,
      DOORS,
      { flag: "--strict", description: "refuse a build with any W3D_* warning: E3D_STRICT, exit 2, nothing written" },
      JSON_FLAG,
    ],
    input: "<plan.arch|->",
    output: "a .glb (or .scene3d.json) file, or stdout with -o -",
    examples: [
      { cmd: "archlang3d build plan.arch -o plan.glb --json", note: "build, check and report the GLB" },
      {
        cmd: "archlang3d build plan.arch --storey 1 -o lowest.glb",
        note: "export the lowest level with visible nodes",
      },
      { cmd: "archlang3d build - -o - < plan.arch > plan.glb", note: "stdin to stdout" },
      { cmd: "archlang3d build plan.arch -f scene3d -o plan.scene3d.json", note: "the plan-aligned Scene3D" },
    ],
  },
  {
    name: "check",
    summary: "run the checks (V-SCH, V-GEO, V-GLTF) without writing a model",
    flags: [CURVE_TOL, DOORS, JSON_FLAG],
    input: "<plan.arch|model.glb|->",
    output: "a report (stdout with --json); exit 2 when a check fails",
    examples: [
      { cmd: "archlang3d check plan.arch --json", note: "build in memory and check the plan's model" },
      {
        cmd: "archlang3d check plan.glb --json",
        note: "a GLB by itself: its shells, nodes and names, and glTF-Validator",
      },
    ],
  },
  {
    name: "view",
    summary: "a replay of the plan as one offline HTML file, optionally an MP4 (Chromium, ffmpeg)",
    flags: [
      { flag: "--replay", description: "the replay view (required; the only view so far)" },
      { flag: "--out", alias: "-o", arg: "<out.html>", description: "the HTML file to write (required)" },
      {
        flag: "--video",
        arg: "<out.mp4>",
        description: "also render an MP4 (needs playwright-core, its Chromium and ffmpeg)",
      },
      { flag: "--seconds", arg: "<n>", description: "replay length (default 15)" },
      { flag: "--fps", arg: "<n>", description: "video frame rate (default 30)" },
      { flag: "--size", arg: "<W>x<H>", description: "canvas size (default 1920x1080)" },
      { flag: "--theme", arg: "<light|dark>", description: "light (default); dark for exports only" },
      STOREY,
      CURVE_TOL,
      DOORS,
      {
        flag: "--roof",
        description: "start with the roof shown (default: hidden; the page's Roof button shows or hides it)",
      },
      JSON_FLAG,
    ],
    input: "<plan.arch|->",
    output:
      "an HTML file (and an MP4 with --video). With no browser that starts and no --video, the HTML is still written, the exit is 0 and --json reports rendered: false without the frame fields",
    examples: [
      { cmd: "archlang3d view plan.arch --replay -o plan.html --json", note: "the replay and its key-frame hashes" },
      {
        cmd: "archlang3d view plan.arch --replay -o plan.html --doors plan",
        note: "doors open as the plan draws them",
      },
      { cmd: "archlang3d view plan.arch --replay -o plan.html --roof", note: "the replay with the roof shown" },
    ],
  },
  {
    name: "section",
    summary: "the section at one of the plan's section marks, as an SVG sheet",
    flags: [
      {
        flag: "--at",
        arg: "<mark>",
        description: "the section mark's id, as the plan writes it (may be left out when the plan has one)",
      },
      SVG_OUT,
      CURVE_TOL,
      JSON_FLAG,
    ],
    input: "<plan.arch|->",
    output: SVG_OUTPUT,
    examples: [
      { cmd: "archlang3d section plan.arch --at A -o plan.section-A.svg --json", note: "the section at mark A" },
      { cmd: "archlang3d section plan.arch", note: "the plan's only section, to plan.section-<mark>.svg" },
    ],
  },
  {
    name: "elevation",
    summary: "one side of the building, as an SVG sheet",
    flags: [
      {
        flag: "--side",
        arg: `<${SIDES.join("|")}>`,
        description:
          "the side shown (required). top, right, bottom and left are the plan sheet's sides, on every plan; a compass side needs a north on a whole quarter turn",
      },
      SVG_OUT,
      CURVE_TOL,
      JSON_FLAG,
    ],
    input: "<plan.arch|->",
    output: SVG_OUTPUT,
    examples: [
      { cmd: "archlang3d elevation plan.arch --side south -o plan.south.svg --json", note: "the south elevation" },
      { cmd: "archlang3d elevation plan.arch --side left -o -", note: "the side on the plan's left, to stdout" },
    ],
  },
  {
    name: "roof-plan",
    summary: "the declared roofs and visible roof window outlines seen from above, as an SVG sheet",
    flags: [
      {
        flag: "--out",
        alias: "-o",
        arg: "<file|->",
        description: "output file, or '-' for stdout (default: the input path with .roof-plan.svg)",
      },
      CURVE_TOL,
      JSON_FLAG,
    ],
    input: "<plan.arch|->",
    output: `${SVG_OUTPUT}; a plan that declares no roof planes is refused (E3D_NO_ROOF, exit 2) with a paste-in line when one can be verified`,
    examples: [
      { cmd: "archlang3d roof-plan plan.arch --json", note: "the roof plan, to plan.roof-plan.svg" },
      { cmd: "archlang3d roof-plan plan.arch -o -", note: "the roof plan, to stdout" },
    ],
  },
  {
    name: "manifest",
    summary: "this CLI as data",
    flags: [JSON_FLAG],
    input: "none",
    output: "JSON on stdout",
    examples: [{ cmd: "archlang3d manifest --json", note: "every command, flag and exit code" }],
  },
  {
    name: "schema",
    summary: "the JSON Schema of a document the package writes (scene3d)",
    flags: [JSON_FLAG],
    input: "[scene3d]",
    output: "JSON on stdout",
    examples: [{ cmd: "archlang3d schema scene3d", note: "Scene3D v1's JSON Schema" }],
  },
  {
    name: "doctor",
    summary: "check the environment: Node, the core, glTF-Validator, Chromium, ffmpeg",
    flags: [JSON_FLAG],
    input: "none",
    output: "a report; exit 1 when something build or check needs is missing",
    examples: [{ cmd: "archlang3d doctor --json", note: "what is installed and what each part is for" }],
  },
];

export const CHECKS: readonly CheckId[] = ["V-SCH-01", "V-GEO-02", "V-GLTF-01", "V-GLTF-02"];

/** Every diagnostic code the CLI can print. */
export const DIAGNOSTIC_CODES = [
  "E3D_CORE_TOO_OLD",
  "E3D_PLAN_ERRORS",
  "E3D_NO_WALLS",
  "E3D_VERIFY_FAILED",
  "E3D_STRICT",
  "E3D_NO_SECTION",
  "E3D_SECTION_CHOICE",
  "E3D_SIDE_NOT_SQUARE",
  "E3D_VIEW_TOO_LARGE",
  "E3D_VIEW_EMPTY",
  "E3D_NO_ROOF",
  "W3D_MIXED_HEIGHT_JOINT",
  "W3D_FLOOR_OVERLAP",
  "W3D_TERRAIN_TOO_LARGE",
  "W3D_TERRAIN_INCOMPLETE",
  "W3D_GLB_PRECISION",
] as const;

export function buildManifest() {
  return {
    name: "archlang3d",
    invoke: "archlang3d",
    version: ARCHLANG_3D_VERSION,
    description:
      "archlang-3d: 3D preview of an ArchLang plan, a separate package that reads the same .arch source. Builds a checked GLB and a replay from a .arch plan. ArchLang itself draws plans.",
    exitCodes: {
      "0": "ok",
      "1": "internal / IO / environment error (a missing playwright-core, Chromium or ffmpeg with view --video, a file that cannot be written)",
      "2": "the plan is refused, the section, elevation or roof plan asked for cannot be drawn, a check failed, or build --strict met a warning (E3D_STRICT); nothing is written (deterministic: fix it, don't blindly retry)",
      "3": "bad usage",
    },
    globalFlags: [JSON_FLAG],
    commands: COMMANDS,
    d3: {
      scene3dSchemaVersion: 1,
      formats: ["glb", "scene3d", "svg"],
      checks: CHECKS,
      diagnosticCodes: DIAGNOSTIC_CODES,
    },
  };
}

const flagOf = (f: Flag): string => `${f.flag}${f.alias ? `, ${f.alias}` : ""}${f.arg ? ` ${f.arg}` : ""}`;
/** The manifest's exit codes, as the core's help prints its own. */
const exitCodeLine = (): string =>
  `exit codes: ${Object.entries(buildManifest().exitCodes)
    .map(([code, meaning]) => `${code} ${meaning}`)
    .join(" · ")}`;
/** The npm package whose command someone without an install types: `npx archlang-3d …` (`short-names/`). */
const NPX = "npx archlang-3d";
const operand = (c: Command): string => (c.input === "none" ? "" : ` ${c.input}`);

/** `archlang3d <command> --help`: that command's entry in the manifest as text. */
export function renderCommandHelp(c: Command): string {
  return [
    `archlang3d ${c.name}: ${c.summary}`,
    "",
    `usage: archlang3d ${c.name}${operand(c)} [flags]`,
    `without an install: ${NPX} ${c.name}${operand(c)} [flags]`,
    "",
    "flags:",
    ...c.flags.flatMap((f) => [`  ${flagOf(f)}`, `      ${f.description}`]),
    "",
    `output: ${c.output}`,
    "",
    "examples:",
    ...c.examples.flatMap((e) => [`  ${e.cmd}`, `      ${e.note}`]),
    "",
    exitCodeLine(),
    "",
  ].join("\n");
}

/** `archlang3d --help`: the manifest as text, so it lists what the commands take. */
export function renderHelp(): string {
  const m = buildManifest();
  const commands = m.commands.flatMap((c) => [
    `  ${c.name}${operand(c)}`,
    `      ${c.summary}`,
    `      flags: ${c.flags.map(flagOf).join(" · ")}`,
  ]);
  return [
    `${m.name} ${m.version}`,
    m.description,
    "",
    `usage: ${m.invoke} <command> [input] [flags]`,
    `without an install: ${NPX} <command> [input] [flags]`,
    "",
    "commands:",
    ...commands,
    "",
    "examples:",
    ...m.commands.slice(0, 3).map((c) => `  ${c.examples[0]!.cmd}`),
    "",
    exitCodeLine(),
    `${m.invoke} <command> --help says what each flag does; ${m.invoke} --version | -V prints the version.`,
    "Documentation: https://archlang.uk/3d",
    "",
  ].join("\n");
}
